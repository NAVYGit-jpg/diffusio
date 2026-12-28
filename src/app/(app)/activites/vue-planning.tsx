'use client';

import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { SANTE, ajouterJours, joursEntre, santeActivite } from '@/lib/activites/suivi';
import { cn } from '@/lib/utils';
import { dateFr } from './fiche-activite';
import type { ActiviteVue, GroupeVue } from './types';
import { LegendeSante } from './vue-mois';

const ECHELLES = [
  { cle: 'mois', libelle: 'Mois', pixels: 14 },
  { cle: 'trimestre', libelle: 'Trimestre', pixels: 6 },
  { cle: 'annee', libelle: 'Année', pixels: 2.4 },
] as const;

const COLONNE = 260;

/**
 * Planning (diagramme de Gantt) : une barre par activité, remplie à hauteur de
 * l'avancement, un losange par livrable et un trait pour aujourd'hui.
 */
export function VuePlanning({
  activites,
  groupes,
  aujourdhui,
  ouvrir,
}: {
  activites: ActiviteVue[];
  groupes: GroupeVue[];
  aujourdhui: string;
  ouvrir: (id: string) => void;
}) {
  const [echelle, setEchelle] = useState<(typeof ECHELLES)[number]>(ECHELLES[1]);
  const cadre = useRef<HTMLDivElement>(null);
  const px = echelle.pixels;

  const retenues = activites.filter((a) => a.statut !== 'ANNULEE');
  const dates = retenues.flatMap((a) => [a.dateDebut, a.dateFin, ...a.livrables.map((l) => l.dateLivraison ?? l.datePrevue)]).sort();
  const debut = `${ajouterJours(dates[0] ?? aujourdhui, -10).slice(0, 7)}-01`;
  const fin = ajouterJours(dates[dates.length - 1] ?? aujourdhui, 20);
  const largeur = (joursEntre(debut, fin) + 1) * px;
  const x = (iso: string) => joursEntre(debut, iso) * px;

  // À l'ouverture et au changement d'échelle, aujourd'hui est à l'écran.
  const versAujourdhui = () => {
    if (cadre.current) cadre.current.scrollLeft = Math.max(0, x(aujourdhui) - 200);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(versAujourdhui, [px, debut]);

  const mois: { iso: string; jours: number }[] = [];
  for (let m = debut; m <= fin; ) {
    const suivant = `${ajouterJours(m, 32).slice(0, 7)}-01`;
    mois.push({ iso: m, jours: joursEntre(m, suivant) });
    m = suivant;
  }

  // Groupes et axes dans l'ordre de leurs codes, seulement ceux qui ont des activités.
  const sections = groupes
    .map((g) => ({
      g,
      lignes: retenues.filter((a) => a.groupeId === g.id).sort((a, b) => a.dateDebut.localeCompare(b.dateDebut)),
    }))
    .filter((s) => s.lignes.length > 0)
    .sort((a, b) => a.g.code.localeCompare(b.g.code, 'fr', { numeric: true }));

  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-[var(--elevation-1)]">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h2 className="text-lg font-semibold">Planning</h2>
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={versAujourdhui}>
            Aujourd’hui
          </Button>
          <div className="inline-flex rounded-lg border bg-muted/40 p-0.5" role="radiogroup" aria-label="Échelle du planning">
            {ECHELLES.map((e) => (
              <button
                key={e.cle}
                type="button"
                role="radio"
                aria-checked={echelle.cle === e.cle}
                onClick={() => setEchelle(e)}
                className={cn('rounded-md px-2.5 py-1 text-xs font-medium', echelle.cle === e.cle ? 'bg-background shadow-sm' : 'text-muted-foreground')}
              >
                {e.libelle}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div ref={cadre} className="max-h-[70vh] overflow-auto">
        <div className="relative" style={{ width: COLONNE + largeur }}>
          {/* Mois */}
          <div className="sticky top-0 z-20 flex border-b bg-card text-xs text-muted-foreground">
            <span className="sticky left-0 z-10 shrink-0 border-r bg-card px-3 py-2 font-medium" style={{ width: COLONNE }}>
              Activité
            </span>
            <div className="relative h-8 flex-1 overflow-hidden">
              {mois.map((m) => (
                <span key={m.iso} className="absolute inset-y-0 truncate border-l px-1.5 py-2" style={{ left: x(m.iso), width: m.jours * px }}>
                  {new Date(`${m.iso}T00:00:00Z`).toLocaleDateString('fr-FR', {
                    month: 'short',
                    year: m.jours * px > 90 || m.iso.slice(5, 7) === '01' ? '2-digit' : undefined,
                    timeZone: 'UTC',
                  })}
                </span>
              ))}
            </div>
          </div>

          {/* Repère d'aujourd'hui */}
          <span
            aria-hidden
            className="pointer-events-none absolute top-8 bottom-0 z-[5] w-px bg-red-500"
            style={{ left: COLONNE + x(aujourdhui) + px / 2 }}
          />

          {sections.map(({ g, lignes }) => (
            <div key={g.id}>
              <div className="flex border-b bg-muted/40 text-xs">
                <span className="sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r bg-muted px-3 py-1.5 font-semibold" style={{ width: COLONNE }}>
                  <span className="font-mono text-primary">{g.code}</span>
                  <span className="truncate">{g.titre}</span>
                </span>
              </div>
              {lignes.map((a) => {
                const { couleur, libelle } = SANTE[santeActivite(a, aujourdhui)];
                const large = Math.max(px, (joursEntre(a.dateDebut, a.dateFin) + 1) * px);
                return (
                  <div key={a.id} className="group/ligne flex h-10 border-b">
                    <button
                      type="button"
                      onClick={() => ouvrir(a.id)}
                      title={a.nom}
                      className="sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r bg-card px-3 text-left text-xs group-hover/ligne:bg-muted"
                      style={{ width: COLONNE }}
                    >
                      <span className="font-mono text-[11px] text-muted-foreground">{a.code}</span>
                      <span className="min-w-0 flex-1 truncate font-medium">{a.nom}</span>
                      <span className="tabular-nums">{a.avancement} %</span>
                    </button>
                    <div className="relative flex-1">
                      <button
                        type="button"
                        onClick={() => ouvrir(a.id)}
                        title={`${a.nom}\n${dateFr(a.dateDebut)} → ${dateFr(a.dateFin)}\n${a.avancement} % — ${libelle}`}
                        aria-label={`${a.code} ${a.nom}, ${a.avancement} %, ${libelle}`}
                        className="absolute top-2.5 h-5 overflow-hidden rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        style={{ left: x(a.dateDebut), width: large, background: `color-mix(in oklab, ${couleur} 28%, var(--color-card))` }}
                      >
                        <span className="absolute inset-y-0 left-0" style={{ width: `${a.avancement}%`, background: couleur }} />
                      </button>
                      {a.livrables.map((l) => {
                        const jour = l.dateLivraison ?? l.datePrevue;
                        const etat = l.dateLivraison ? 'remis' : jour < aujourdhui ? 'en retard' : 'attendu';
                        return (
                          <span
                            key={l.id}
                            title={`Livrable « ${l.titre} » : ${etat} (${dateFr(jour)})`}
                            className="absolute top-3.5 z-[6] size-3 rotate-45 rounded-[2px] border-2 border-card"
                            style={{
                              left: x(jour) + px / 2 - 6,
                              background: SANTE[etat === 'remis' ? 'TERMINEE' : etat === 'en retard' ? 'RETARD' : 'A_VENIR'].couleur,
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <LegendeSante />
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">
        La partie pleine d’une barre montre l’avancement, le losange un livrable, le trait rouge la date du jour.
      </p>
    </div>
  );
}
