import Link from 'next/link';
import { AlertTriangle, CheckCircle2, ListTodo, PackageCheck } from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { codeActivite, codeGroupe } from '@/lib/activites/codes';
import { activiteEnRetard, ecartJours } from '@/lib/activites/etat';
import { PRIORITE, PRIORITES, STATUT, STATUTS } from '@/lib/activites/referentiel';
import { SANTE, SANTES, statistiquesSuivi } from '@/lib/activites/suivi';
import { prisma } from '@/lib/prisma';
import { cn } from '@/lib/utils';
import { CarteIndicateur } from './cartes';

const COULEUR_STATUT: Record<string, string> = {
  NON_DEMARREE: '#94a3b8',
  EN_COURS: '#0ea5e9',
  SUSPENDUE: '#8b5cf6',
  TERMINEE: '#10b981',
  ANNULEE: '#a1a1aa',
};

const COULEUR_PRIORITE: Record<string, string> = {
  BASSE: '#94a3b8',
  NORMALE: '#0ea5e9',
  HAUTE: '#f59e0b',
  CRITIQUE: '#ef4444',
};

function Barres({ parts }: { parts: { libelle: string; nombre: number; couleur: string }[] }) {
  const max = Math.max(1, ...parts.map((p) => p.nombre));
  return (
    <ul className="space-y-2.5">
      {parts.map((p) => (
        <li key={p.libelle} className="grid grid-cols-[minmax(0,8rem)_1fr_2rem] items-center gap-3 text-sm">
          <span className="truncate text-muted-foreground">{p.libelle}</span>
          <span className="h-2 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full" style={{ width: `${(p.nombre / max) * 100}%`, background: p.couleur }} />
          </span>
          <span className="text-right font-medium tabular-nums">{p.nombre}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Section « Activités » du tableau de bord, selon les mêmes filtres : structure
 * (avec ses rattachées) et année (activités dont la période touche l'année ;
 * les mois retenus restreignent encore à leur chevauchement).
 */
export async function ActivitesTableauDeBord({
  organisationId,
  structureIds,
  annee,
  mois,
}: {
  organisationId: string;
  /** null : toutes les structures du périmètre déjà incluses par l'appelant. */
  structureIds: string[] | null;
  annee: number;
  mois: number[];
}) {
  const debut = new Date(Date.UTC(annee, mois.length ? Math.min(...mois) - 1 : 0, 1));
  const fin = new Date(Date.UTC(annee, mois.length ? Math.max(...mois) : 12, 0));

  const activites = await prisma.activite.findMany({
    where: {
      organisationId,
      deletedAt: null,
      groupe: { deletedAt: null },
      ...(structureIds ? { structureId: { in: structureIds } } : {}),
      dateDebut: { lte: fin },
      dateFin: { gte: debut },
    },
    select: {
      id: true,
      nom: true,
      numero: true,
      groupeId: true,
      statut: true,
      priorite: true,
      dateDebut: true,
      dateFin: true,
      avancement: true,
      livrables: { where: { deletedAt: null }, select: { titre: true, datePrevue: true, dateLivraison: true } },
    },
  });

  const aujourdhui = new Date();
  const livrables = activites.flatMap((a) => a.livrables);
  const remis = livrables.filter((l) => l.dateLivraison).length;
  const terminees = activites.filter((a) => a.statut === 'TERMINEE').length;
  const enCours = activites.filter((a) => a.statut === 'EN_COURS').length;
  const enRetard = activites.filter((a) => activiteEnRetard(a, aujourdhui)).length;
  const actives = activites.filter((a) => a.statut !== 'ANNULEE').length;

  const jour = (d: Date) => d.toISOString().slice(0, 10);
  const suivi = statistiquesSuivi(
    activites.map((a) => ({
      statut: a.statut,
      avancement: a.avancement,
      dateDebut: jour(a.dateDebut),
      dateFin: jour(a.dateFin),
      livrables: a.livrables.map((l) => ({
        datePrevue: jour(l.datePrevue),
        dateLivraison: l.dateLivraison ? jour(l.dateLivraison) : null,
      })),
    })),
    jour(aujourdhui),
  );

  // Codes pour la liste des prochaines échéances.
  const groupes = await prisma.groupeActivite.findMany({
    where: { organisationId },
    select: { id: true, parentId: true, numero: true, prefixeCode: true },
  });
  const parId = new Map(groupes.map((g) => [g.id, g]));

  const prochains = activites
    .filter((a) => a.statut !== 'ANNULEE' && a.statut !== 'TERMINEE')
    .flatMap((a) =>
      a.livrables
        .filter((l) => !l.dateLivraison)
        .map((l) => ({
          id: a.id,
          code: parId.has(a.groupeId) ? codeActivite(codeGroupe(parId.get(a.groupeId)!, parId), a.numero) : '',
          activite: a.nom,
          livrable: l.titre,
          ecart: ecartJours(aujourdhui, l.datePrevue),
          date: l.datePrevue,
        })),
    )
    .sort((x, y) => x.date.getTime() - y.date.getTime())
    .slice(0, 6);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Activités</h2>
          <p className="text-sm text-muted-foreground">
            Activités dont la période touche la période filtrée, et leurs livrables.
          </p>
        </div>
        <Link href="/activites" className="text-sm font-medium text-primary hover:underline">
          Ouvrir les activités →
        </Link>
      </div>

      {activites.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Aucune activité sur cette période et ce périmètre.
        </p>
      ) : (
        <>
          <section aria-label="Activités en chiffres" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <CarteIndicateur
              misEnAvant
              libelle="Activités"
              valeur={activites.length}
              precision={`${enCours} en cours`}
              icone={ListTodo}
              lien="/activites"
            />
            <CarteIndicateur
              libelle="Terminées"
              valeur={actives ? Math.round((terminees / actives) * 100) : null}
              unite="%"
              precision={`${terminees} sur ${actives} (hors annulées)`}
              icone={CheckCircle2}
              ton={terminees > 0 ? 'positif' : 'neutre'}
            />
            <CarteIndicateur
              libelle="En retard"
              valeur={enRetard}
              precision="Fin dépassée ou livrable non remis"
              icone={AlertTriangle}
              ton={enRetard > 0 ? 'alerte' : 'neutre'}
              lien="/activites"
            />
            <CarteIndicateur
              libelle="Livrables remis"
              valeur={livrables.length ? Math.round((remis / livrables.length) * 100) : null}
              unite="%"
              precision={`${remis} sur ${livrables.length}`}
              icone={PackageCheck}
            />
          </section>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <CardTitle className="text-base">Avancement moyen : {suivi.avancementMoyen ?? 0} %</CardTitle>
                <Link href="/activites?vue=statistiques" className="text-sm font-medium text-primary hover:underline">
                  Statistiques détaillées →
                </Link>
              </div>
              <CardDescription>
                Attendu à ce jour : {suivi.avancementAttendu ?? 0} %
                {suivi.remisATemps !== null && ` · ${suivi.remisATemps} % des livrables remis l’ont été à temps`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>
                {SANTES.filter((x) => suivi.sante[x] > 0).map((x) => (
                  <span key={x} style={{ flexGrow: suivi.sante[x], background: SANTE[x].couleur }} />
                ))}
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
                {SANTES.filter((x) => suivi.sante[x] > 0).map((x) => (
                  <li key={x} className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full" style={{ background: SANTE[x].couleur }} />
                    {SANTE[x].libelle} <span className="font-semibold tabular-nums">{suivi.sante[x]}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Par statut</CardTitle>
              </CardHeader>
              <CardContent>
                <Barres
                  parts={STATUTS.map((s) => ({
                    libelle: STATUT[s].libelle,
                    nombre: activites.filter((a) => a.statut === s).length,
                    couleur: COULEUR_STATUT[s],
                  }))}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Par priorité</CardTitle>
              </CardHeader>
              <CardContent>
                <Barres
                  parts={PRIORITES.map((p) => ({
                    libelle: PRIORITE[p].libelle,
                    nombre: activites.filter((a) => a.priorite === p).length,
                    couleur: COULEUR_PRIORITE[p],
                  }))}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Prochains livrables</CardTitle>
                <CardDescription>Les échéances non remises les plus proches.</CardDescription>
              </CardHeader>
              <CardContent>
                {prochains.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Tous les livrables sont remis.</p>
                ) : (
                  <ul className="space-y-2">
                    {prochains.map((p, i) => (
                      <li key={`${p.id}-${i}`}>
                        <Link href={`/activites?activite=${p.id}`} className="block rounded-lg p-1.5 hover:bg-muted">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-medium">{p.livrable}</span>
                            <span
                              className={cn(
                                'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
                                p.ecart < 0
                                  ? 'bg-red-500/12 text-red-700'
                                  : p.ecart <= 7
                                    ? 'bg-amber-500/12 text-amber-700'
                                    : 'bg-muted text-muted-foreground',
                              )}
                            >
                              {p.ecart < 0 ? `${-p.ecart} j de retard` : p.ecart === 0 ? 'aujourd’hui' : `dans ${p.ecart} j`}
                            </span>
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            <span className="font-mono">{p.code}</span> · {p.activite}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
