import type { Metadata } from 'next';
import { Lock } from 'lucide-react';

import { activiteEnRetard } from '@/lib/activites/etat';
import { codeActivite, codeGroupe } from '@/lib/activites/codes';
import { perimetreStructures } from '@/lib/auth/permissions';
import { exigerActeur } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import type { ActiviteVue, GroupeVue, PersonneVue, StructureVue } from './types';
import { VueActivites } from './vue-activites';

export const metadata: Metadata = {
  title: 'Activités — DIFFUSIO',
};

const jour = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Suivi des activités : groupes (titre et axes imbriqués), activités codées
 * automatiquement, livrables et échéances. Périmètre habituel : toute
 * l'organisation pour le super administrateur, les structures supervisées pour
 * un administrateur, sa structure pour un point focal.
 */
export default async function PageActivites({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const acteur = await exigerActeur();
  const parametres = await searchParams;

  if (!acteur.suivi.activites) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border bg-card p-10 text-center shadow-[var(--elevation-1)]">
        <Lock className="mx-auto size-8 text-muted-foreground" />
        <h1 className="mt-3 text-lg font-semibold">Suivi des activités non ouvert</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Votre compte n’est pas habilité à suivre les activités. Demandez à votre administrateur de cocher
          « Activités » dans votre compte.
        </p>
      </div>
    );
  }

  const perimetre = perimetreStructures(acteur);
  const dansPerimetre = perimetre === null ? {} : { structureId: { in: perimetre } };

  const [structures, groupes, activites, personnes] = await Promise.all([
    prisma.structure.findMany({
      where: {
        organisationId: acteur.organisationId,
        deletedAt: null,
        actif: true,
        ...(perimetre === null ? {} : { id: { in: perimetre } }),
      },
      select: { id: true, nom: true, sigle: true },
      orderBy: { nom: 'asc' },
    }),
    prisma.groupeActivite.findMany({
      where: { organisationId: acteur.organisationId, deletedAt: null, ...dansPerimetre },
      select: {
        id: true,
        parentId: true,
        structureId: true,
        titre: true,
        description: true,
        prefixeCode: true,
        numero: true,
      },
      orderBy: [{ numero: 'asc' }],
    }),
    prisma.activite.findMany({
      where: { organisationId: acteur.organisationId, deletedAt: null, groupe: { deletedAt: null }, ...dansPerimetre },
      include: {
        responsables: {
          select: { utilisateur: { select: { id: true, nom: true, prenoms: true } } },
          orderBy: { utilisateur: { nom: 'asc' } },
        },
        livrables: { where: { deletedAt: null }, orderBy: { datePrevue: 'asc' } },
      },
      orderBy: [{ numero: 'asc' }],
    }),
    prisma.utilisateur.findMany({
      where: {
        organisationId: acteur.organisationId,
        deletedAt: null,
        actif: true,
        suitActivites: true,
        role: 'POINT_FOCAL',
        structureId: { not: null },
        ...(perimetre === null ? {} : { structureId: { in: perimetre } }),
      },
      select: {
        id: true,
        nom: true,
        prenoms: true,
        fonction: true,
        structureId: true,
      },
      orderBy: { nom: 'asc' },
    }),
  ]);

  const parId = new Map(groupes.map((groupe) => [groupe.id, groupe]));
  const codes = new Map(groupes.map((groupe) => [groupe.id, codeGroupe(groupe, parId)]));
  const aujourdhui = new Date();

  const groupesVue: GroupeVue[] = groupes.map((groupe) => ({ ...groupe, code: codes.get(groupe.id)! }));

  const activitesVue: ActiviteVue[] = activites
    .filter((activite) => codes.has(activite.groupeId))
    .map((activite) => ({
      id: activite.id,
      code: codeActivite(codes.get(activite.groupeId)!, activite.numero),
      numero: activite.numero,
      groupeId: activite.groupeId,
      structureId: activite.structureId,
      nom: activite.nom,
      objectif: activite.objectif,
      description: activite.description,
      type: activite.type,
      typePrecision: activite.typePrecision,
      priorite: activite.priorite,
      statut: activite.statut,
      avancement: activite.avancement,
      dateDebut: jour(activite.dateDebut),
      dateFin: jour(activite.dateFin),
      dateLivrable: jour(activite.dateLivrable),
      responsableIds: activite.responsables.map((r) => r.utilisateur.id),
      responsable:
        activite.responsables.map((r) => `${r.utilisateur.prenoms} ${r.utilisateur.nom}`).join(', ') || null,
      commentaire: activite.commentaire,
      enRetard: activiteEnRetard(activite, aujourdhui),
      livrables: activite.livrables.map((livrable) => ({
        id: livrable.id,
        titre: livrable.titre,
        description: livrable.description,
        type: livrable.type,
        datePrevue: jour(livrable.datePrevue),
        dateLivraison: livrable.dateLivraison ? jour(livrable.dateLivraison) : null,
        lien: livrable.lien,
        valeur: livrable.valeur,
        unite: livrable.unite,
        nomFichier: livrable.nomFichier,
        aFichier: Boolean(livrable.cheminFichier),
      })),
    }));

  const structuresVue: StructureVue[] = structures;
  const personnesVue: PersonneVue[] = personnes.map((personne) => ({
    id: personne.id,
    nom: `${personne.prenoms} ${personne.nom}`,
    fonction: personne.fonction,
    structureId: personne.structureId!,
  }));

  return (
    <VueActivites
      structures={structuresVue}
      groupes={groupesVue}
      activites={activitesVue}
      personnes={personnesVue}
      aujourdhui={jour(aujourdhui)}
      activiteOuverte={typeof parametres.activite === 'string' ? parametres.activite : null}
      vueInitiale={typeof parametres.vue === 'string' ? parametres.vue : null}
    />
  );
}
