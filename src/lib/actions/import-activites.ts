'use server';

import { revalidatePath } from 'next/cache';

import { perimetreStructures } from '@/lib/auth/permissions';
import { exigerActeur } from '@/lib/auth/session';
import { analyserImportActivites, planifierImport, type RapportImportActivites } from '@/lib/import/activites';
import { lireGrilleExcel } from '@/lib/import/lecture-excel';
import { prisma } from '@/lib/prisma';

export type ApercuLigne = {
  ligne: number;
  code: string;
  structure: string;
  chemin: string;
  nom: string;
  dates: string;
};

export type EtatImportActivites = {
  rapport?: Pick<RapportImportActivites, 'erreurs' | 'colonnesManquantes' | 'lignesIgnorees'> & { total: number };
  apercu?: ApercuLigne[];
  resume?: { activites: number; groupesCrees: number; groupesReutilises: number; livrables: number };
  applique?: boolean;
  erreur?: string;
};

const TAILLE_MAX = 5 * 1024 * 1024;
const jj = (iso: string) => iso.split('-').reverse().join('/');

export async function importerActivitesAction(
  _precedent: EtatImportActivites,
  donnees: FormData,
): Promise<EtatImportActivites> {
  const acteur = await exigerActeur();

  if (!acteur.suivi.activites) {
    return { erreur: "Votre compte n'est pas habilité à suivre les activités." };
  }

  const fichier = donnees.get('fichier');
  if (!(fichier instanceof File) || fichier.size === 0) {
    return { erreur: 'Choisissez le fichier Excel rempli.' };
  }
  if (fichier.size > TAILLE_MAX) {
    return { erreur: 'Le fichier dépasse 5 Mo.' };
  }
  if (!/\.(xlsx|xlsm)$/i.test(fichier.name)) {
    return { erreur: 'Enregistrez le fichier au format Excel (.xlsx) avant de l’importer.' };
  }

  let grille: unknown[][];
  try {
    grille = await lireGrilleExcel(await fichier.arrayBuffer());
  } catch {
    return { erreur: "Le fichier n'a pas pu être lu. Vérifiez qu'il s'agit d'un classeur Excel non protégé." };
  }

  const perimetre = perimetreStructures(acteur);
  const dansPerimetre = perimetre === null ? {} : { id: { in: perimetre } };

  const [structures, responsables, groupes, numeros] = await Promise.all([
    prisma.structure.findMany({
      where: { organisationId: acteur.organisationId, deletedAt: null, actif: true, ...dansPerimetre },
      select: { id: true, sigle: true, nom: true },
    }),
    prisma.utilisateur.findMany({
      where: {
        organisationId: acteur.organisationId,
        deletedAt: null,
        actif: true,
        role: 'POINT_FOCAL',
        suitActivites: true,
        structureId: perimetre === null ? { not: null } : { in: perimetre },
      },
      select: { id: true, email: true, structureId: true },
    }),
    prisma.groupeActivite.findMany({
      where: {
        organisationId: acteur.organisationId,
        deletedAt: null,
        ...(perimetre === null ? {} : { structureId: { in: perimetre } }),
      },
      select: { id: true, parentId: true, structureId: true, titre: true, numero: true, prefixeCode: true },
    }),
    prisma.activite.groupBy({
      by: ['groupeId'],
      where: { organisationId: acteur.organisationId, deletedAt: null },
      _max: { numero: true },
    }),
  ]);

  const rapport = analyserImportActivites(grille, {
    structures,
    responsables: responsables.map((r) => ({ id: r.id, email: r.email, structureId: r.structureId! })),
  });

  const plan = planifierImport(
    rapport.aCreer,
    groupes,
    new Map(numeros.map((n) => [n.groupeId, n._max.numero ?? 0])),
  );

  const titres = new Map([...groupes, ...plan.groupesACreer].map((g) => [g.id, g]));
  const chemin = (groupeId: string) => {
    const parties: string[] = [];
    let g = titres.get(groupeId);
    while (g) {
      parties.unshift(g.titre);
      g = g.parentId ? titres.get(g.parentId) : undefined;
    }
    return parties.join(' › ');
  };

  const etat: EtatImportActivites = {
    rapport: {
      erreurs: rapport.erreurs.slice(0, 200),
      colonnesManquantes: rapport.colonnesManquantes,
      lignesIgnorees: rapport.lignesIgnorees,
      total: rapport.aCreer.length,
    },
    apercu: plan.activites.slice(0, 100).map((a) => ({
      ligne: a.ligne,
      code: a.code,
      structure: a.structureSigle,
      chemin: chemin(a.groupeId),
      nom: a.nom,
      dates: `${jj(a.dateDebut)} → ${jj(a.dateFin)}`,
    })),
    resume: {
      activites: plan.activites.length,
      groupesCrees: plan.groupesACreer.length,
      groupesReutilises: plan.groupesReutilises,
      livrables: plan.activites.filter((a) => a.livrable).length,
    },
  };

  if (donnees.get('confirmer') !== '1') {
    return etat;
  }

  if (rapport.colonnesManquantes.length > 0 || rapport.erreurs.length > 0 || plan.activites.length === 0) {
    return { ...etat, erreur: 'Corrigez les erreurs signalées : aucune activité n’a été importée.' };
  }

  const date = (iso: string) => new Date(`${iso}T00:00:00Z`);

  // Tout ou rien : une seule transaction pour les groupes et les activités.
  await prisma.$transaction(
    async (tx) => {
      const idsReels = new Map<string, string>();

      for (const g of plan.groupesACreer) {
        const cree = await tx.groupeActivite.create({
          data: {
            organisationId: acteur.organisationId,
            structureId: g.structureId,
            parentId: g.parentId ? (idsReels.get(g.parentId) ?? g.parentId) : null,
            titre: g.titre,
            numero: g.numero,
            prefixeCode: g.prefixeCode,
            createdById: acteur.id,
          },
          select: { id: true },
        });
        idsReels.set(g.id, cree.id);
      }

      for (const a of plan.activites) {
        await tx.activite.create({
          data: {
            organisationId: acteur.organisationId,
            structureId: a.structureId,
            groupeId: idsReels.get(a.groupeId) ?? a.groupeId,
            numero: a.numero,
            nom: a.nom,
            objectif: a.objectif,
            description: a.description,
            type: a.type,
            typePrecision: a.typePrecision,
            priorite: a.priorite,
            dateDebut: date(a.dateDebut),
            dateFin: date(a.dateFin),
            dateLivrable: date(a.dateLivrable),
            commentaire: a.commentaire,
            createdById: acteur.id,
            responsables: { create: a.responsableIds.map((utilisateurId) => ({ utilisateurId })) },
            ...(a.livrable
              ? { livrables: { create: { titre: a.livrable.titre, type: a.livrable.type, datePrevue: date(a.dateLivrable) } } }
              : {}),
          },
        });
      }
    },
    { timeout: 120_000, maxWait: 20_000 },
  );

  await prisma.journalAudit
    .create({
      data: {
        organisationId: acteur.organisationId,
        utilisateurId: acteur.id,
        action: 'IMPORT_ACTIVITES',
        entite: 'Activite',
        apres: { fichier: fichier.name, ...etat.resume },
      },
    })
    .catch(() => undefined);

  revalidatePath('/activites');
  revalidatePath('/tableau-de-bord');

  return { ...etat, applique: true };
}
