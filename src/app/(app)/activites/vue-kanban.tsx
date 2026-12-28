'use client';

import { PackageCheck } from 'lucide-react';
import { useState } from 'react';

import { PRIORITE, STATUT, STATUTS, type Statut } from '@/lib/activites/referentiel';
import { SANTE, avancementAttendu, santeActivite } from '@/lib/activites/suivi';
import { cn } from '@/lib/utils';
import { dateFr } from './fiche-activite';
import { Jauge } from './point-suivi';
import type { ActiviteVue } from './types';

/**
 * Tableau par statut : on fait glisser une carte d'une colonne à l'autre. Au
 * clavier ou au doigt, la liste « Déplacer vers » de chaque carte fait de même.
 */
export function VueKanban({
  activites,
  aujourdhui,
  enCours,
  ouvrir,
  deplacer,
}: {
  activites: ActiviteVue[];
  aujourdhui: string;
  enCours: boolean;
  ouvrir: (id: string) => void;
  deplacer: (activite: ActiviteVue, statut: Statut) => void;
}) {
  const [tiree, setTiree] = useState<string | null>(null);
  const [survol, setSurvol] = useState<Statut | null>(null);

  return (
    <div className={cn('overflow-x-auto pb-3 transition-opacity', enCours && 'opacity-60')}>
      <div className="grid min-w-[68rem] grid-cols-5 gap-3">
        {STATUTS.map((statut) => {
          const cartes = activites
            .filter((a) => a.statut === statut)
            .sort((a, b) => a.dateFin.localeCompare(b.dateFin));
          return (
            <section
              key={statut}
              aria-label={STATUT[statut].libelle}
              onDragOver={(e) => {
                e.preventDefault();
                setSurvol(statut);
              }}
              onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setSurvol(null)}
              onDrop={(e) => {
                e.preventDefault();
                const activite = activites.find((a) => a.id === tiree);
                setSurvol(null);
                setTiree(null);
                if (activite && activite.statut !== statut) deplacer(activite, statut);
              }}
              className={cn(
                'flex min-h-48 flex-col gap-2 rounded-2xl bg-muted/50 p-2 transition-shadow',
                survol === statut && tiree && 'ring-2 ring-primary/50',
              )}
            >
              <header className="flex items-center justify-between px-1.5 py-1">
                <h3 className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUT[statut].classe)}>{STATUT[statut].libelle}</h3>
                <span className="text-xs text-muted-foreground tabular-nums">{cartes.length}</span>
              </header>

              {cartes.map((a) => {
                const sante = santeActivite(a, aujourdhui);
                const remis = a.livrables.filter((l) => l.dateLivraison).length;
                return (
                  <article
                    key={a.id}
                    draggable={!enCours}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', a.id);
                      setTiree(a.id);
                    }}
                    onDragEnd={() => {
                      setTiree(null);
                      setSurvol(null);
                    }}
                    className={cn(
                      'cursor-grab space-y-2 rounded-xl border bg-card p-3 shadow-[var(--elevation-1)] active:cursor-grabbing',
                      tiree === a.id && 'opacity-40',
                    )}
                  >
                    <button type="button" onClick={() => ouvrir(a.id)} className="block w-full text-left">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-muted-foreground">{a.code}</span>
                        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                          <span className={cn('size-2 rounded-full', PRIORITE[a.priorite].point)} />
                          {PRIORITE[a.priorite].libelle}
                        </span>
                      </span>
                      <span className="mt-1 line-clamp-3 text-sm font-medium hover:underline">{a.nom}</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <Jauge
                        valeur={a.avancement}
                        attendu={statut === 'EN_COURS' ? avancementAttendu(a.dateDebut, a.dateFin, aujourdhui) : undefined}
                        couleur={SANTE[sante].couleur}
                        className="flex-1"
                      />
                      <span className="text-[11px] tabular-nums">{a.avancement} %</span>
                    </div>

                    <p className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
                      <span className={cn(sante === 'RETARD' && 'font-medium text-red-700 dark:text-red-300')}>Fin {dateFr(a.dateFin)}</span>
                      {a.livrables.length > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <PackageCheck className="size-3" /> {remis}/{a.livrables.length}
                        </span>
                      )}
                    </p>
                    {a.responsable && <p className="truncate text-[11px] text-muted-foreground">{a.responsable}</p>}

                    <select
                      value=""
                      disabled={enCours}
                      onChange={(e) => e.target.value && deplacer(a, e.target.value as Statut)}
                      aria-label={`Déplacer ${a.code} vers un autre statut`}
                      className="h-7 w-full rounded-md border bg-transparent px-1.5 text-[11px] text-muted-foreground"
                    >
                      <option value="">Déplacer vers…</option>
                      {STATUTS.filter((s) => s !== statut).map((s) => (
                        <option key={s} value={s}>
                          {STATUT[s].libelle}
                        </option>
                      ))}
                    </select>
                  </article>
                );
              })}
              {cartes.length === 0 && <p className="px-2 py-6 text-center text-xs text-muted-foreground">Aucune activité</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
