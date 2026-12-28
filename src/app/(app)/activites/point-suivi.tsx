'use client';

import { History, LoaderCircle, Save } from 'lucide-react';
import { useEffect, useState, useTransition } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { chargerHistoriqueSuiviAction, mettreAJourSuiviAction, type PointSuivi } from '@/lib/actions/activites';
import { STATUT, STATUTS, type Statut } from '@/lib/activites/referentiel';
import { SANTE, avancementAttendu, santeActivite } from '@/lib/activites/suivi';
import { cn } from '@/lib/utils';
import type { ActiviteVue } from './types';

/** Barre d'avancement avec un repère : là où l'on devrait en être aujourd'hui. */
export function Jauge({ valeur, attendu, couleur, className }: { valeur: number; attendu?: number; couleur?: string; className?: string }) {
  return (
    <div className={cn('relative h-2', className)}>
      <div className="h-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${valeur}%`, background: couleur ?? 'var(--gradient-primaire)' }}
        />
      </div>
      {attendu !== undefined && attendu > 0 && attendu < 100 && (
        <span
          className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-foreground/70"
          style={{ left: `${attendu}%` }}
          title={`Attendu à ce jour : ${attendu} %`}
        />
      )}
    </div>
  );
}

export function PastilleSante({ activite, aujourdhui }: { activite: ActiviteVue; aujourdhui: string }) {
  const sante = SANTE[santeActivite(activite, aujourdhui)];
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap', sante.classe)}>{sante.libelle}</span>;
}

/** Message après une mise à jour : signale les livrables encore attendus. */
export function annoncerSuivi(code: string, r: { statut?: string; avancement?: number; restants?: number }) {
  const texte = `${code} : ${r.avancement} %, ${STATUT[r.statut as Statut]?.libelle.toLowerCase()}.`;
  if (r.avancement === 100 && r.restants) {
    toast.warning(`${texte} Il reste ${r.restants} livrable(s) à remettre.`);
  } else {
    toast.success(texte);
  }
}

export function SuiviActivite({ activite, aujourdhui }: { activite: ActiviteVue; aujourdhui: string }) {
  const [avancement, setAvancement] = useState(activite.avancement);
  const [statut, setStatut] = useState<Statut>(activite.statut);
  const [commentaire, setCommentaire] = useState('');
  const [historique, setHistorique] = useState<PointSuivi[] | null>(null);
  const [enCours, demarrer] = useTransition();

  // Une remise de livrable change aussi l'avancement et le statut : la fiche suit.
  useEffect(() => {
    setAvancement(activite.avancement);
    setStatut(activite.statut);
    let actif = true;
    chargerHistoriqueSuiviAction(activite.id)
      .then((h) => actif && setHistorique(h))
      .catch(() => actif && setHistorique([]));
    return () => {
      actif = false;
    };
  }, [activite]);

  const attendu = avancementAttendu(activite.dateDebut, activite.dateFin, aujourdhui);
  const ecart = activite.avancement - attendu;
  const ouverte = activite.statut !== 'TERMINEE' && activite.statut !== 'ANNULEE';
  const inchange = avancement === activite.avancement && statut === activite.statut && !commentaire.trim();

  const enregistrer = () =>
    demarrer(async () => {
      const r = await mettreAJourSuiviAction({
        id: activite.id,
        statut: statut === activite.statut ? undefined : statut,
        avancement: avancement === activite.avancement ? undefined : avancement,
        commentaire,
      });
      if (r.erreur) {
        toast.error(r.erreur);
        return;
      }
      annoncerSuivi(activite.code, r);
      setCommentaire('');
    });

  return (
    <section className="space-y-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Suivi de l’avancement</h3>
        <PastilleSante activite={activite} aujourdhui={aujourdhui} />
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted-foreground">
          <span>
            <span className="text-2xl font-semibold text-foreground tabular-nums">{activite.avancement} %</span> réalisé
          </span>
          {ouverte && (
            <span>
              Attendu à ce jour : <span className="font-medium text-foreground tabular-nums">{attendu} %</span>
              {ecart !== 0 && ` (${ecart > 0 ? '+' : '−'}${Math.abs(ecart)} points)`}
            </span>
          )}
        </div>
        <Jauge valeur={activite.avancement} attendu={ouverte ? attendu : undefined} />
      </div>

      <div className="grid gap-4 border-t pt-4 sm:grid-cols-[1fr_12rem]">
        <div className="space-y-2">
          <Label htmlFor="suiviAvancement">
            Nouvel avancement : <span className="tabular-nums">{avancement} %</span>
          </Label>
          <input
            id="suiviAvancement"
            type="range"
            min={0}
            max={100}
            step={5}
            value={avancement}
            onChange={(e) => setAvancement(Number(e.target.value))}
            className="h-8 w-full accent-[var(--color-primary)]"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="suiviStatut">Statut</Label>
          <Select value={statut} onValueChange={(v) => setStatut(v as Statut)}>
            <SelectTrigger id="suiviStatut" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUTS.map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUT[s].libelle}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Textarea
          value={commentaire}
          onChange={(e) => setCommentaire(e.target.value)}
          rows={2}
          maxLength={1000}
          aria-label="Commentaire du point de suivi"
          placeholder="Ce qui a été fait, les difficultés, la suite…"
          className="sm:col-span-2"
        />
        <div className="flex justify-end sm:col-span-2">
          <Button size="sm" onClick={enregistrer} disabled={enCours || inchange}>
            {enCours ? <LoaderCircle className="animate-spin" /> : <Save />} Enregistrer le point de suivi
          </Button>
        </div>
      </div>

      <div className="border-t pt-4">
        <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <History className="size-3.5" /> Historique
        </h4>
        {historique === null ? (
          <p className="text-xs text-muted-foreground">Chargement…</p>
        ) : historique.length === 0 ? (
          <p className="text-xs text-muted-foreground">Aucun point de suivi pour l’instant.</p>
        ) : (
          <ol className="max-h-56 space-y-3 overflow-y-auto pr-1">
            {historique.map((p) => (
              <li key={p.id} className="flex gap-3 text-sm">
                <span className="w-12 shrink-0 font-semibold tabular-nums">{p.avancement} %</span>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    {new Date(p.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })} · {p.auteur} ·{' '}
                    {STATUT[p.statut as Statut]?.libelle ?? p.statut}
                    {p.avancement !== p.avancementPrecedent && ` (avant : ${p.avancementPrecedent} %)`}
                  </p>
                  {p.commentaire && <p className="whitespace-pre-line">{p.commentaire}</p>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
