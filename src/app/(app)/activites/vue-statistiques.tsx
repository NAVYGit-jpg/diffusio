'use client';

import { useState } from 'react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  SANTE,
  SANTES,
  avancementAttendu,
  livrablesParMois,
  santeActivite,
  statistiquesSuivi,
} from '@/lib/activites/suivi';
import { cn } from '@/lib/utils';
import { dateFr } from './fiche-activite';
import { Jauge, PastilleSante } from './point-suivi';
import type { ActiviteVue, GroupeVue, StructureVue } from './types';

const MOIS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
const pourcent = (v: number | null) => (v === null ? '—' : `${v} %`);

/** Une ligne par structure ou par responsable : volume, avancement, retards. */
function TableauSuivi({
  titre,
  description,
  colonne,
  lignes,
  aujourdhui,
}: {
  titre: string;
  description: string;
  colonne: string;
  lignes: { cle: string; nom: string; activites: ActiviteVue[] }[];
  aujourdhui: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{titre}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3 font-medium">{colonne}</th>
              <th className="px-2 text-right font-medium">Activités</th>
              <th className="w-44 px-2 font-medium">Avancement moyen</th>
              <th className="px-2 text-right font-medium">Terminées</th>
              <th className="px-2 text-right font-medium">En retard</th>
              <th className="pl-2 text-right font-medium">Livrables à temps</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map(({ cle, nom, activites }) => {
              const s = statistiquesSuivi(activites, aujourdhui);
              return (
                <tr key={cle} className="border-b last:border-b-0">
                  <td className="py-2 pr-3 font-medium">{nom}</td>
                  <td className="px-2 text-right tabular-nums">{s.total}</td>
                  <td className="px-2">
                    <span className="flex items-center gap-2">
                      <Jauge valeur={s.avancementMoyen ?? 0} attendu={s.avancementAttendu ?? undefined} className="flex-1" />
                      <span className="w-10 text-right text-xs tabular-nums">{pourcent(s.avancementMoyen)}</span>
                    </span>
                  </td>
                  <td className="px-2 text-right tabular-nums">{s.terminees}</td>
                  <td className={cn('px-2 text-right tabular-nums', s.sante.RETARD > 0 && 'font-semibold text-red-700 dark:text-red-300')}>
                    {s.sante.RETARD}
                  </td>
                  <td className="pl-2 text-right tabular-nums">{pourcent(s.remisATemps)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

/** Statistiques de suivi, calculées sur les activités affichées : elles suivent les filtres. */
export function VueStatistiques({
  activites,
  groupes,
  structures,
  aujourdhui,
  ouvrir,
}: {
  activites: ActiviteVue[];
  groupes: GroupeVue[];
  structures: StructureVue[];
  aujourdhui: string;
  ouvrir: (id: string) => void;
}) {
  const [annee, setAnnee] = useState(Number(aujourdhui.slice(0, 4)));
  const s = statistiquesSuivi(activites, aujourdhui);

  const parId = new Map(groupes.map((g) => [g.id, g]));
  const racineDe = (id: string) => {
    let g = parId.get(id);
    while (g?.parentId && parId.has(g.parentId)) g = parId.get(g.parentId);
    return g?.id;
  };
  const parGroupe = groupes
    .filter((g) => !g.parentId)
    .map((g) => ({ g, stats: statistiquesSuivi(activites.filter((a) => racineDe(a.groupeId) === g.id), aujourdhui) }))
    .filter((x) => x.stats.total > 0)
    .sort((a, b) => a.g.code.localeCompare(b.g.code, 'fr', { numeric: true }));

  const parStructure = structures
    .map((st) => ({ cle: st.id, nom: st.sigle || st.nom, activites: activites.filter((a) => a.structureId === st.id) }))
    .filter((x) => x.activites.length > 0);

  const noms = new Map<string, string>();
  for (const a of activites) {
    const libelles = a.responsable?.split(', ') ?? [];
    a.responsableIds.forEach((id, i) => noms.set(id, libelles[i] ?? ''));
  }
  const parResponsable = [
    ...[...noms].map(([id, nom]) => ({ cle: id, nom, activites: activites.filter((a) => a.responsableIds.includes(id)) })),
    { cle: 'aucun', nom: 'Sans responsable', activites: activites.filter((a) => a.responsableIds.length === 0) },
  ]
    .filter((x) => x.activites.length > 0)
    .sort((a, b) => b.activites.length - a.activites.length);

  const mois = livrablesParMois(activites, annee);
  const maxMois = Math.max(1, ...mois.flatMap((m) => [m.prevus, m.remis]));

  const urgentes = activites
    .filter((a) => ['RETARD', 'A_SURVEILLER'].includes(santeActivite(a, aujourdhui)))
    .sort(
      (a, b) =>
        Number(santeActivite(b, aujourdhui) === 'RETARD') - Number(santeActivite(a, aujourdhui) === 'RETARD') ||
        a.dateFin.localeCompare(b.dateFin),
    );

  const chiffres = [
    { libelle: 'Avancement moyen', valeur: pourcent(s.avancementMoyen), precision: `attendu à ce jour : ${pourcent(s.avancementAttendu)}` },
    { libelle: 'Taux de réalisation', valeur: pourcent(s.tauxRealisation), precision: `${s.terminees} terminée(s) sur ${s.total}` },
    { libelle: 'Livrables remis à temps', valeur: pourcent(s.remisATemps), precision: `${s.livrablesRemis} remis sur ${s.livrables} attendus` },
    { libelle: 'À traiter', valeur: urgentes.length, precision: `${s.sante.RETARD} en retard, ${s.sante.A_SURVEILLER} à surveiller` },
  ];

  if (activites.length === 0) {
    return <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">Aucune activité à analyser avec ces filtres.</p>;
  }

  return (
    <div className="space-y-4">
      <dl className="grid gap-px overflow-hidden rounded-2xl border bg-border shadow-[var(--elevation-1)] sm:grid-cols-2 lg:grid-cols-4">
        {chiffres.map((c) => (
          <div key={c.libelle} className="bg-card p-5">
            <dt className="text-sm text-muted-foreground">{c.libelle}</dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums">{c.valeur}</dd>
            <dd className="mt-1 text-xs text-muted-foreground">{c.precision}</dd>
          </div>
        ))}
      </dl>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Santé des activités</CardTitle>
          <CardDescription>« À surveiller » : l’avancement a plus de 15 points de retard sur le temps écoulé.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-4 gap-0.5 overflow-hidden rounded-full" aria-hidden>
            {SANTES.filter((x) => s.sante[x] > 0).map((x) => (
              <span key={x} style={{ flexGrow: s.sante[x], background: SANTE[x].couleur }} title={`${SANTE[x].libelle} : ${s.sante[x]}`} />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
            {SANTES.filter((x) => s.sante[x] > 0).map((x) => (
              <li key={x} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full" style={{ background: SANTE[x].couleur }} />
                {SANTE[x].libelle} <span className="font-semibold tabular-nums">{s.sante[x]}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Avancement par groupe</CardTitle>
            <CardDescription>Le trait vertical indique l’avancement attendu à ce jour.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-4">
              {parGroupe.map(({ g, stats }) => (
                <li key={g.id}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">
                      <span className="font-mono text-xs font-semibold text-primary">{g.code}</span> {g.titre}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">{pourcent(stats.avancementMoyen)}</span>
                  </div>
                  <Jauge valeur={stats.avancementMoyen ?? 0} attendu={stats.avancementAttendu ?? undefined} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base">Livrables par mois</CardTitle>
              <div className="flex items-center gap-1 text-sm">
                <button type="button" onClick={() => setAnnee(annee - 1)} aria-label="Année précédente" className="rounded-md px-2 py-1 hover:bg-muted">
                  ‹
                </button>
                <span className="tabular-nums">{annee}</span>
                <button type="button" onClick={() => setAnnee(annee + 1)} aria-label="Année suivante" className="rounded-md px-2 py-1 hover:bg-muted">
                  ›
                </button>
              </div>
            </div>
            <CardDescription>Prévus dans le mois (gris) et remis dans le mois (vert).</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex h-44 items-end gap-1.5">
              {mois.map((m, i) => (
                <li key={MOIS[i]} className="flex h-full flex-1 flex-col justify-end" title={`${MOIS[i]} : ${m.prevus} prévu(s), ${m.remis} remis`}>
                  <div className="flex flex-1 items-end justify-center gap-0.5">
                    {[
                      { n: m.prevus, c: '#94a3b8' },
                      { n: m.remis, c: '#10b981' },
                    ].map(({ n, c }) => (
                      <span key={c} className="flex h-full w-1/2 max-w-4 flex-col justify-end text-center text-[10px] tabular-nums">
                        {n > 0 && n}
                        <span className="rounded-t-sm" style={{ height: `${(n / maxMois) * 82}%`, background: c }} />
                      </span>
                    ))}
                  </div>
                  <span className="mt-1 border-t pt-1 text-center text-[10px] text-muted-foreground">{MOIS[i]}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {parStructure.length > 1 && (
        <TableauSuivi
          titre="Par structure"
          description="Où en est chaque structure, hors activités annulées."
          colonne="Structure"
          lignes={parStructure}
          aujourdhui={aujourdhui}
        />
      )}
      <TableauSuivi
        titre="Par responsable"
        description="Une activité confiée à plusieurs personnes compte pour chacune."
        colonne="Responsable"
        lignes={parResponsable}
        aujourdhui={aujourdhui}
      />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">À traiter en priorité</CardTitle>
          <CardDescription>Les activités en retard, puis celles qui avancent moins vite que prévu.</CardDescription>
        </CardHeader>
        <CardContent>
          {urgentes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Rien à signaler : toutes les activités avancent comme prévu.</p>
          ) : (
            <ul className="divide-y">
              {urgentes.slice(0, 15).map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => ouvrir(a.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-left text-sm hover:bg-muted/50">
                    <span className="font-mono text-xs font-semibold text-muted-foreground">{a.code}</span>
                    <span className="min-w-40 flex-1 truncate font-medium">{a.nom}</span>
                    <span className="text-xs text-muted-foreground">Fin {dateFr(a.dateFin)}</span>
                    <span className="text-xs tabular-nums">
                      {a.avancement} % / {avancementAttendu(a.dateDebut, a.dateFin, aujourdhui)} % attendu
                    </span>
                    <PastilleSante activite={a} aujourdhui={aujourdhui} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {urgentes.length > 15 && <p className="mt-2 text-xs text-muted-foreground">Et {urgentes.length - 15} autre(s).</p>}
        </CardContent>
      </Card>
    </div>
  );
}
