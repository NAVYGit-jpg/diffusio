import { exigerSuiviCatalogue, filtreTypesLignes, suiviDe } from '@/lib/auth/suivi';
import { CalendarDays } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { perimetreStructures } from '@/lib/auth/permissions';
import { exigerActeur } from '@/lib/auth/session';
import { traducteurActeur } from '@/lib/langue/serveur';
import { nombreDeLignes } from '@/lib/calendrier/moteur';
import { prisma } from '@/lib/prisma';
import { avecDescendants } from '@/lib/structures/descendance';
import { StructuresRattachees } from './structures-rattachees';
import { VueCalendrier } from './vue-calendrier';

export const metadata: Metadata = {
  title: 'Calendrier de diffusion — DIFFUSIO',
};

const ANNEE_PAR_DEFAUT = 2026;

export default async function PageCalendrier({
  searchParams,
}: {
  searchParams: Promise<{ structure?: string; annee?: string }>;
}) {
  const acteur = await exigerActeur();
  exigerSuiviCatalogue(acteur);
  const t = await traducteurActeur();
  const parametres = await searchParams;
  const perimetre = perimetreStructures(acteur);

  const structures = await prisma.structure.findMany({
    where: {
      organisationId: acteur.organisationId,
      deletedAt: null,
      actif: true,
      ...(perimetre === null ? {} : { id: { in: perimetre } }),
    },
    select: { id: true, nom: true, sigle: true },
    orderBy: { nom: 'asc' },
  });

  const structureId = parametres.structure ?? structures[0]?.id ?? '';
  const annee = Number(parametres.annee) || ANNEE_PAR_DEFAUT;

  if (structures.length === 0) {
    // The message has to match who is reading it: telling a super admin to
    // "contact their administrator" sends them looking for somebody who does
    // not exist, and reads like a failure rather than a next step.
    const peutCreerDesStructures = acteur.role === 'SUPER_ADMIN';

    return (
      <div className="mx-auto max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight">{t('nav.calendrier')}</h1>

        <div className="mt-6 rounded-lg border border-dashed p-10 text-center">
          <CalendarDays
            className="mx-auto size-8 text-muted-foreground"
            aria-hidden
          />
          <h2 className="mt-4 font-medium">
            {peutCreerDesStructures
              ? 'Commencez par déclarer une structure'
              : 'Aucune structure ne vous est rattachée'}
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
            {peutCreerDesStructures
              ? 'Un calendrier de diffusion appartient à une structure. Créez la première, puis renseignez ses publications avant de générer son calendrier.'
              : 'Votre compte n’est rattaché à aucune structure active. Demandez à votre administrateur de vous en affecter une.'}
          </p>

          {peutCreerDesStructures && (
            <Button asChild className="mt-6">
              <Link href="/structures">Créer une structure</Link>
            </Button>
          )}
        </div>
      </div>
    );
  }

  // Children of the structure on screen, within the perimeter: their
  // calendars are shown under this one, each in its own panel.
  const rattachees = (await avecDescendants(acteur.organisationId, [structureId])).filter(
    (id) => id !== structureId && structures.some((structure) => structure.id === id),
  );

  const suivi = suiviDe(acteur);
  const [publications, indicateurs, calendrier] = await Promise.all([
    !suivi.publications ? [] : prisma.publication.findMany({
      where: {
        organisationId: acteur.organisationId,
        structureId,
        deletedAt: null,
        actif: true,
      },
      select: {
        id: true,
        nom: true,
        periodicite: true,
        nombreAnneesPeriodicite: true,
        delaiJours: true,
        delaiType: true,
        domaine: { select: { nom: true } },
      },
      orderBy: { nom: 'asc' },
    }),
    !suivi.indicateurs ? [] : prisma.indicateur.findMany({
      where: {
        organisationId: acteur.organisationId,
        structureId,
        deletedAt: null,
        actif: true,
        // §5.1 — only unaffiliated indicators get a line of their own.
        publicationId: null,
      },
      select: {
        id: true,
        nom: true,
        periodicite: true,
        nombreAnneesPeriodicite: true,
        delaiJours: true,
        delaiType: true,
        domaine: { select: { nom: true } },
      },
      orderBy: { nom: 'asc' },
    }),
    prisma.calendrier.findUnique({
      where: { structureId_annee: { structureId, annee } },
      include: {
        lignes: {
          // A cancelled line leaves the calendar: it only shows under
          // « État du calendrier ».
          where: { statut: { not: 'ANNULE' }, ...filtreTypesLignes(acteur) },
          orderBy: { dateDiffusionPrevue: 'asc' },
          include: {
            publication: {
              select: {
                nom: true,
                indicateursAffilies: {
                  where: { deletedAt: null, actif: true },
                  select: { id: true, nom: true, unite: true },
                },
              },
            },
            indicateur: { select: { id: true, nom: true, unite: true } },
            fichiers: {
              where: { deletedAt: null },
              orderBy: [{ type: 'asc' }, { version: 'desc' }],
            },
            valeurs: true,
          },
        },
      },
    }),
  ]);

  const decorer = (element: (typeof publications)[number]) => ({
    id: element.id,
    nom: element.nom,
    periodicite: element.periodicite,
    delaiJours: element.delaiJours,
    delaiType: element.delaiType,
    domaine: element.domaine?.nom ?? '',
    lignesAttendues: nombreDeLignes(
      element.periodicite,
      element.nombreAnneesPeriodicite,
      annee,
    ),
  });

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">{t('nav.calendrier')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Les dates sont calculées à partir de la périodicité et du délai saisis
          dans le catalogue. Rien n&apos;est enregistré avant votre confirmation.
        </p>
      </header>

      <VueCalendrier
        structures={structures}
        structureId={structureId}
        annee={annee}
        role={acteur.role}
        publications={publications.map(decorer)}
        indicateurs={indicateurs.map(decorer)}
        calendrier={
          calendrier
            ? {
                id: calendrier.id,
                statut: calendrier.statut,
                commentaireValidation: calendrier.commentaireValidation,
                demandeDeblocage: calendrier.demandeDeblocage,
                demandeDeblocageMotif: calendrier.demandeDeblocageMotif,
                lignes: calendrier.lignes.map((ligne) => ({
                  id: ligne.id,
                  nomElement:
                    ligne.publication?.nom ?? ligne.indicateur?.nom ?? 'Élément',
                  elementType: ligne.elementType,
                  libellePeriode: ligne.libellePeriode,
                  dateDebutCouverture: ligne.dateDebutCouverture.toISOString(),
                  dateFinCouverture: ligne.dateFinCouverture.toISOString(),
                  dateDiffusionPrevue: ligne.dateDiffusionPrevue.toISOString(),
                  statut: ligne.statut,
                  modifieManuellement: ligne.modifieManuellement,
                  commentaire: ligne.commentaire,
                  annulationDemandee: ligne.annulationDemandee,
                  motifAnnulation: ligne.motifAnnulation,
                  lienPublication: ligne.lienPublication,
                  fichiers: ligne.fichiers.map((fichier) => ({
                    id: fichier.id,
                    type: fichier.type,
                    nomOriginal: fichier.nomOriginal,
                    version: fichier.version,
                    tailleOctets: fichier.tailleOctets,
                    televerseAt: fichier.televerseAt.toISOString(),
                  })),
                  valeurs: ligne.valeurs.map((valeur) => ({
                    indicateurId: valeur.indicateurId,
                    valeur: valeur.valeur?.toString() ?? null,
                    valeurTexte: valeur.valeurTexte,
                    commentaire: valeur.commentaire,
                    nonDisponible: valeur.nonDisponible,
                  })),
                  // Une publication fait saisir ses indicateurs affilies ; un
                  // indicateur autonome fait saisir sa propre valeur.
                  indicateursASaisir: ligne.publication
                    ? ligne.publication.indicateursAffilies
                    : ligne.indicateur
                      ? [ligne.indicateur]
                      : [],
                })),
              }
            : null
        }
      />

      <StructuresRattachees
        types={filtreTypesLignes(acteur)}
        organisationId={acteur.organisationId}
        structureIds={rattachees}
        annee={annee}
      />
    </div>
  );
}
