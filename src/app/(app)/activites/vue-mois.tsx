'use client';

import { ChevronLeft, ChevronRight, PackageCheck } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { SANTE, SANTES, ajouterJours, placerSemaine, santeActivite, semainesDuMois } from '@/lib/activites/suivi';
import { cn } from '@/lib/utils';
import type { ActiviteVue } from './types';

const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const LIGNES_VISIBLES = 5;

type Element = { cle: string; id: string; debut: string; fin: string; libelle: string; detail: string; couleur: string; prioritaire: boolean };

function decalerMois(mois: string, n: number) {
  return new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
}

/** Calendrier mensuel : les activités en barres, les livrables à leur date. */
export function VueMois({ activites, aujourdhui, ouvrir }: { activites: ActiviteVue[]; aujourdhui: string; ouvrir: (id: string) => void }) {
  const [mois, setMois] = useState(aujourdhui.slice(0, 7));
  const [montrer, setMontrer] = useState({ activites: true, livrables: true });
  const [depliees, setDepliees] = useState<string[]>([]);

  const elements: Element[] = activites
    .filter((a) => a.statut !== 'ANNULEE')
    .flatMap((a) => {
      const sante = santeActivite(a, aujourdhui);
      return [
        ...(montrer.activites
          ? [
              {
                cle: a.id,
                id: a.id,
                debut: a.dateDebut,
                fin: a.dateFin,
                libelle: `${a.code} ${a.nom}`,
                detail: `${a.nom} — ${a.avancement} %, ${SANTE[sante].libelle.toLowerCase()}`,
                couleur: SANTE[sante].couleur,
                prioritaire: false,
              },
            ]
          : []),
        ...(montrer.livrables
          ? a.livrables.map((l) => ({
              cle: l.id,
              id: a.id,
              debut: l.dateLivraison ?? l.datePrevue,
              fin: l.dateLivraison ?? l.datePrevue,
              libelle: l.titre,
              detail: `Livrable « ${l.titre} » (${a.code}) — ${l.dateLivraison ? 'remis' : l.datePrevue < aujourdhui ? 'en retard' : 'attendu'}`,
              couleur: SANTE[l.dateLivraison ? 'TERMINEE' : l.datePrevue < aujourdhui ? 'RETARD' : 'DANS_LES_TEMPS'].couleur,
              prioritaire: true,
            }))
          : []),
      ];
    });

  const titre = new Date(`${mois}-01T00:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-[var(--elevation-1)]">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h2 className="min-w-44 text-lg font-semibold first-letter:uppercase">{titre}</h2>
        <Button size="icon" variant="outline" className="size-8" onClick={() => setMois(decalerMois(mois, -1))} aria-label="Mois précédent">
          <ChevronLeft />
        </Button>
        <Button size="icon" variant="outline" className="size-8" onClick={() => setMois(decalerMois(mois, 1))} aria-label="Mois suivant">
          <ChevronRight />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setMois(aujourdhui.slice(0, 7))} disabled={mois === aujourdhui.slice(0, 7)}>
          Aujourd’hui
        </Button>
        <div className="ml-auto flex gap-4 text-sm">
          {(['activites', 'livrables'] as const).map((c) => (
            <label key={c} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={montrer[c]}
                onChange={(e) => setMontrer((v) => ({ ...v, [c]: e.target.checked }))}
                className="size-4 accent-[var(--color-primary)]"
              />
              {c === 'activites' ? 'Activités' : 'Livrables'}
            </label>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[44rem]">
          <div className="grid grid-cols-7 border-b bg-muted/40 text-xs font-medium text-muted-foreground">
            {JOURS.map((j) => (
              <span key={j} className="px-2 py-1.5">
                {j}
              </span>
            ))}
          </div>

          {semainesDuMois(mois).map((lundi) => {
            const segments = placerSemaine(elements, lundi);
            const depliee = depliees.includes(lundi);
            const visibles = segments.filter((s) => depliee || s.ligne < LIGNES_VISIBLES);
            const caches = segments.length - visibles.length;
            const hauteur = Math.max(2, ...visibles.map((s) => s.ligne + 1));

            return (
              <div key={lundi} className="relative border-b last:border-b-0">
                {/* Fond : les sept jours */}
                <div className="absolute inset-0 grid grid-cols-7" aria-hidden>
                  {JOURS.map((j, i) => {
                    const jour = ajouterJours(lundi, i);
                    return <span key={j} className={cn('border-r last:border-r-0', jour.slice(0, 7) !== mois ? 'bg-muted/40' : i > 4 && 'bg-muted/20')} />;
                  })}
                </div>

                <div className="relative grid grid-cols-7">
                  {JOURS.map((j, i) => {
                    const jour = ajouterJours(lundi, i);
                    return (
                      <span key={j} className="px-2 pt-1.5 text-xs">
                        <span
                          className={cn(
                            'inline-flex size-6 items-center justify-center rounded-full tabular-nums',
                            jour === aujourdhui && 'bg-primary font-semibold text-primary-foreground',
                            jour.slice(0, 7) !== mois && 'text-muted-foreground/60',
                          )}
                        >
                          {Number(jour.slice(8))}
                        </span>
                      </span>
                    );
                  })}
                </div>

                <div
                  className="relative grid grid-cols-7 gap-y-1 py-1.5"
                  style={{ gridTemplateRows: `repeat(${hauteur}, 1.375rem)` }}
                >
                  {visibles.map((s) => (
                    <button
                      key={s.element.cle}
                      type="button"
                      onClick={() => ouvrir(s.element.id)}
                      title={s.element.detail}
                      style={{
                        gridColumn: `${s.colonne + 1} / span ${s.duree}`,
                        gridRow: s.ligne + 1,
                        backgroundColor: s.element.prioritaire ? undefined : `color-mix(in oklab, ${s.element.couleur} 20%, var(--color-card))`,
                        borderColor: s.element.couleur,
                      }}
                      className={cn(
                        'mx-0.5 flex min-w-0 items-center gap-1 px-1.5 text-left text-[11px] font-medium transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                        s.element.prioritaire ? 'rounded-full border bg-card' : cn(s.debute && 'rounded-l-md', s.finit && 'rounded-r-md'),
                      )}
                    >
                      {s.element.prioritaire && <PackageCheck className="size-3 shrink-0" style={{ color: s.element.couleur }} />}
                      <span className="truncate">{s.element.libelle}</span>
                    </button>
                  ))}
                </div>

                {(caches > 0 || depliee) && (
                  <button
                    type="button"
                    onClick={() => setDepliees((v) => (depliee ? v.filter((x) => x !== lundi) : [...v, lundi]))}
                    className="relative w-full px-2 pb-1.5 text-left text-xs font-medium text-primary hover:underline"
                  >
                    {depliee ? 'Réduire cette semaine' : `Afficher ${caches} élément(s) de plus`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <LegendeSante />
    </div>
  );
}

export function LegendeSante() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t px-4 py-2.5 text-xs text-muted-foreground">
      {SANTES.filter((s) => s !== 'ANNULEE').map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: SANTE[s].couleur }} />
          {SANTE[s].libelle}
        </li>
      ))}
    </ul>
  );
}
