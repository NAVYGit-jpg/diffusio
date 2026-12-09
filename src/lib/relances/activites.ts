import 'server-only';

import { codeActivite, codeGroupe } from '@/lib/activites/codes';
import { ecartJours } from '@/lib/activites/etat';
import { formaterJJMMAAAA } from '@/lib/calendrier/dates';
import { envoyerEmail } from '@/lib/email/envoyer';
import { modeleLivrableActivite } from '@/lib/email/modeles';
import { prisma } from '@/lib/prisma';

/**
 * Rappels et relances des livrables d'activités, sur le modèle des
 * publications : rappel aux jours choisis avant l'échéance, puis relance à la
 * fréquence réglée tant que le livrable n'est pas remis. Mêmes réglages que le
 * reste (types suspendus, jours ouvrés), même garantie anti-doublon (une
 * entrée de journal par livrable, type et jour).
 */
export async function relancerLivrablesActivites(params: {
  organisation: {
    id: string;
    nom: string;
    sigle: string;
    couleurPrimaire: string;
    couleurSecondaire: string;
    logoUrl: string | null;
    logoMimeType: string | null;
    joursRappel: number[];
    frequenceRelanceRetardJours: number;
    mailsRappelsActifs: boolean;
    mailsRetardsActifs: boolean;
  };
  aujourdhui: Date;
  envoisSuspendus: boolean;
  rattrapage: number[];
  base: string;
}): Promise<{ rappels: number; relances: number; doublons: number; erreurs: string[] }> {
  const { organisation, aujourdhui, envoisSuspendus, rattrapage, base } = params;
  const bilan = { rappels: 0, relances: 0, doublons: 0, erreurs: [] as string[] };

  if (envoisSuspendus || (!organisation.mailsRappelsActifs && !organisation.mailsRetardsActifs)) {
    return bilan;
  }

  const livrables = await prisma.livrableActivite.findMany({
    where: {
      deletedAt: null,
      dateLivraison: null,
      activite: {
        organisationId: organisation.id,
        deletedAt: null,
        statut: { notIn: ['TERMINEE', 'ANNULEE', 'SUSPENDUE'] },
        groupe: { deletedAt: null },
      },
    },
    include: {
      activite: {
        select: {
          id: true,
          nom: true,
          numero: true,
          groupeId: true,
          structureId: true,
          createdById: true,
          responsable: { select: { email: true, nom: true, prenoms: true, actif: true, deletedAt: true } },
        },
      },
    },
  });

  if (livrables.length === 0) {
    return bilan;
  }

  const groupes = await prisma.groupeActivite.findMany({
    where: { organisationId: organisation.id },
    select: { id: true, parentId: true, numero: true, prefixeCode: true },
  });
  const parId = new Map(groupes.map((g) => [g.id, g]));

  const jours = [...new Set(organisation.joursRappel)].filter((j) => j > 0);

  for (const livrable of livrables) {
    const activite = livrable.activite;
    const groupe = parId.get(activite.groupeId);
    const code = groupe ? codeActivite(codeGroupe(groupe, parId), activite.numero) : '';

    // Destinataire : le responsable, à défaut la personne qui a créé l'activité.
    let destinataire = activite.responsable && activite.responsable.actif && !activite.responsable.deletedAt
      ? activite.responsable
      : null;
    if (!destinataire && activite.createdById) {
      destinataire = await prisma.utilisateur.findFirst({
        where: { id: activite.createdById, actif: true, deletedAt: null },
        select: { email: true, nom: true, prenoms: true, actif: true, deletedAt: true },
      });
    }
    if (!destinataire) continue;

    // Les superviseurs de la structure en copie.
    const superviseurs = await prisma.utilisateur.findMany({
      where: {
        organisationId: organisation.id,
        role: 'ADMIN',
        actif: true,
        deletedAt: null,
        suitActivites: true,
        adminStructures: { some: { structureId: activite.structureId } },
      },
      select: { email: true },
    });
    const copie = superviseurs.map((s) => s.email).filter((e) => e !== destinataire!.email);

    const restant = ecartJours(aujourdhui, livrable.datePrevue);
    const lien = `${base}/activites?activite=${activite.id}`;
    const nomResponsable = `${destinataire.prenoms} ${destinataire.nom}`;

    // ------------------------------------------------------------ rappel
    const rappelDu = rattrapage.some((decalage) => jours.includes(restant + decalage)) && restant > 0;

    if (rappelDu && organisation.mailsRappelsActifs) {
      const envoi = await envoyerEmail(
        {
          destinataires: [destinataire.email],
          copie,
          typeEnvoi: 'RAPPEL_ACTIVITE',
          livrableActiviteId: livrable.id,
          notification: {
            titre: `Livrable attendu : ${code} ${activite.nom}`,
            message: `« ${livrable.titre} » — attendu le ${formaterJJMMAAAA(livrable.datePrevue)}.`,
            lien: `/activites?activite=${activite.id}`,
          },
          ...modeleLivrableActivite({
            organisation,
            enRetard: false,
            code,
            nomActivite: activite.nom,
            titreLivrable: livrable.titre,
            nomResponsable,
            datePrevue: formaterJJMMAAAA(livrable.datePrevue),
            jours: restant,
            lien,
          }),
        },
        aujourdhui,
      );
      if (envoi.doublon) bilan.doublons += 1;
      else if (envoi.envoye) bilan.rappels += 1;
      else bilan.erreurs.push(`Rappel activité « ${activite.nom} » : ${envoi.erreur}`);
    }

    // ----------------------------------------------------------- relance
    const retard = -restant;
    const relanceDue =
      retard > 0 &&
      (!livrable.derniereRelanceAt ||
        ecartJours(livrable.derniereRelanceAt, aujourdhui) >= organisation.frequenceRelanceRetardJours);

    if (relanceDue && organisation.mailsRetardsActifs) {
      const envoi = await envoyerEmail(
        {
          destinataires: [destinataire.email],
          copie,
          typeEnvoi: 'RELANCE_ACTIVITE',
          livrableActiviteId: livrable.id,
          notification: {
            titre: `Livrable en retard : ${code} ${activite.nom}`,
            message: `« ${livrable.titre} » — attendu le ${formaterJJMMAAAA(livrable.datePrevue)}, ${retard} jour(s) de retard.`,
            lien: `/activites?activite=${activite.id}`,
          },
          ...modeleLivrableActivite({
            organisation,
            enRetard: true,
            code,
            nomActivite: activite.nom,
            titreLivrable: livrable.titre,
            nomResponsable,
            datePrevue: formaterJJMMAAAA(livrable.datePrevue),
            jours: retard,
            lien,
          }),
        },
        aujourdhui,
      );
      if (envoi.doublon) bilan.doublons += 1;
      else if (!envoi.envoye) bilan.erreurs.push(`Relance activité « ${activite.nom} » : ${envoi.erreur}`);
      else {
        bilan.relances += 1;
        await prisma.livrableActivite.update({
          where: { id: livrable.id },
          data: { derniereRelanceAt: aujourdhui, nombreRelances: { increment: 1 } },
        });
      }
    }
  }

  return bilan;
}
