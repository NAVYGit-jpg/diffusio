'use client';

import { FileText, Hash, Link2, ListTodo, LoaderCircle, Sigma } from 'lucide-react';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { enregistrerActiviteAction } from '@/lib/actions/activites';
import { codeActivite } from '@/lib/activites/codes';
import {
  LIBELLE_TYPE_ACTIVITE,
  LIBELLE_TYPE_LIVRABLE,
  PRIORITE,
  PRIORITES,
  STATUT,
  STATUTS,
  TYPES_ACTIVITE,
  TYPES_LIVRABLE,
  type Priorite,
  type Statut,
  type TypeLivrable,
} from '@/lib/activites/referentiel';
import { cn } from '@/lib/utils';
import type { ActiviteVue, GroupeVue, PersonneVue } from './types';

export type DemandeActivite = { mode: 'creation'; groupeId: string } | { mode: 'edition'; activite: ActiviteVue };

const ICONE_LIVRABLE = { DOCUMENT: FileText, LIEN: Link2, VALEUR: Sigma } as const;

function plusJours(iso: string, jours: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}

export function FormulaireActivite({
  demande,
  fermer,
  groupes,
  activites,
  personnes,
  aujourdhui,
}: {
  demande: DemandeActivite | null;
  fermer: () => void;
  groupes: GroupeVue[];
  activites: ActiviteVue[];
  personnes: PersonneVue[];
  aujourdhui: string;
}) {
  const edition = demande?.mode === 'edition' ? demande.activite : null;
  const [enCours, demarrer] = useTransition();
  const [f, setF] = useState({
    groupeId: '',
    nom: '',
    objectif: '',
    description: '',
    type: '' as string,
    typePrecision: '',
    priorite: 'NORMALE' as Priorite,
    statut: 'NON_DEMARREE' as Statut,
    avancement: 0,
    dateDebut: aujourdhui,
    dateFin: plusJours(aujourdhui, 30),
    dateLivrable: plusJours(aujourdhui, 30),
    responsableIds: [] as string[],
    commentaire: '',
    livrableTitre: '',
    livrableType: 'DOCUMENT' as TypeLivrable,
    avecLivrable: true,
  });
  const maj = (champ: Partial<typeof f>) => setF((v) => ({ ...v, ...champ }));

  useEffect(() => {
    if (!demande) return;
    if (demande.mode === 'edition') {
      const a = demande.activite;
      setF((v) => ({
        ...v,
        groupeId: a.groupeId,
        nom: a.nom,
        objectif: a.objectif ?? '',
        description: a.description ?? '',
        type: a.type,
        typePrecision: a.typePrecision ?? '',
        priorite: a.priorite,
        statut: a.statut,
        avancement: a.avancement,
        dateDebut: a.dateDebut,
        dateFin: a.dateFin,
        dateLivrable: a.dateLivrable,
        responsableIds: a.responsableIds,
        commentaire: a.commentaire ?? '',
        avecLivrable: false,
      }));
    } else {
      setF((v) => ({
        ...v,
        groupeId: demande.groupeId,
        nom: '',
        objectif: '',
        description: '',
        type: '',
        typePrecision: '',
        priorite: 'NORMALE',
        statut: 'NON_DEMARREE',
        avancement: 0,
        dateDebut: aujourdhui,
        dateFin: plusJours(aujourdhui, 30),
        dateLivrable: plusJours(aujourdhui, 30),
        responsableIds: [],
        commentaire: '',
        livrableTitre: '',
        livrableType: 'DOCUMENT',
        avecLivrable: true,
      }));
    }
  }, [demande, aujourdhui]);

  const groupe = groupes.find((g) => g.id === f.groupeId);
  const groupesDeLaStructure = groupes.filter((g) => !groupe || g.structureId === groupe.structureId);
  // Seuls les membres de la structure de l'activité qui suivent les activités.
  const responsables = groupe ? personnes.filter((p) => p.structureId === groupe.structureId) : [];
  const basculerResponsable = (id: string) =>
    maj({
      responsableIds: f.responsableIds.includes(id)
        ? f.responsableIds.filter((x) => x !== id)
        : [...f.responsableIds, id],
    });

  const codePrevu = useMemo(() => {
    if (!groupe) return '';
    if (edition && edition.groupeId === groupe.id) return edition.code;
    const max = Math.max(0, ...activites.filter((a) => a.groupeId === groupe.id).map((a) => a.numero));
    return codeActivite(groupe.code, max + 1);
  }, [groupe, edition, activites]);

  // Profondeur d'un groupe, pour l'indentation de la liste.
  const profondeur = (g: GroupeVue) => g.code.split('.').length - 1;

  function valider(e: React.FormEvent) {
    e.preventDefault();
    demarrer(async () => {
      const resultat = await enregistrerActiviteAction({
        id: edition?.id,
        groupeId: f.groupeId,
        nom: f.nom,
        objectif: f.objectif,
        description: f.description,
        type: f.type as (typeof TYPES_ACTIVITE)[number],
        typePrecision: f.type === 'AUTRE' ? f.typePrecision : '',
        priorite: f.priorite,
        statut: f.statut,
        avancement: f.avancement,
        dateDebut: f.dateDebut,
        dateFin: f.dateFin,
        dateLivrable: f.dateLivrable,
        responsableIds: f.responsableIds.filter((id) => responsables.some((p) => p.id === id)),
        commentaire: f.commentaire,
        livrable:
          !edition && f.avecLivrable
            ? { titre: f.livrableTitre.trim() || `Livrable — ${f.nom}`, type: f.livrableType, description: '' }
            : null,
      });
      if (resultat.erreur) {
        toast.error(resultat.erreur);
        return;
      }
      toast.success(edition ? 'Activité mise à jour.' : `Activité ${codePrevu} créée.`);
      fermer();
    });
  }

  const section = 'space-y-3 rounded-xl border p-4';
  const titreSection = 'text-xs font-semibold uppercase tracking-wider text-muted-foreground';

  return (
    <Dialog open={demande !== null} onOpenChange={(o) => !o && fermer()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={valider} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ListTodo className="size-5 text-primary" />
              {edition ? 'Modifier l’activité' : 'Nouvelle activité'}
            </DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-2">
              Code attribué automatiquement :
              <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                <Hash className="size-3" />
                {codePrevu || '—'}
              </span>
            </DialogDescription>
          </DialogHeader>

          <div className={section}>
            <p className={titreSection}>L’activité</p>
            <div className="space-y-2">
              <Label htmlFor="groupeActivite">Groupe / axe</Label>
              <Select value={f.groupeId} onValueChange={(groupeId) => maj({ groupeId })}>
                <SelectTrigger id="groupeActivite" className="w-full">
                  <SelectValue placeholder="Choisir" />
                </SelectTrigger>
                <SelectContent>
                  {groupesDeLaStructure.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      <span style={{ paddingLeft: `${profondeur(g) * 0.9}rem` }}>
                        <span className="font-mono text-xs text-muted-foreground">{g.code}</span> {g.titre}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="nomActivite">Nom de l’activité</Label>
              <Input id="nomActivite" value={f.nom} onChange={(e) => maj({ nom: e.target.value })} required autoFocus />
            </div>
            <div className="space-y-2">
              <Label htmlFor="objectifActivite">Objectif</Label>
              <Textarea
                id="objectifActivite"
                value={f.objectif}
                onChange={(e) => maj({ objectif: e.target.value })}
                rows={2}
                placeholder="Ce que l’activité doit permettre d’obtenir"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="descriptionActivite">Description</Label>
              <Textarea
                id="descriptionActivite"
                value={f.description}
                onChange={(e) => maj({ description: e.target.value })}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="typeActivite">Type d’activité</Label>
              <Select value={f.type} onValueChange={(type) => maj({ type })}>
                <SelectTrigger id="typeActivite" className="w-full">
                  <SelectValue placeholder="Choisir un type" />
                </SelectTrigger>
                <SelectContent>
                  {TYPES_ACTIVITE.map((t) => (
                    <SelectItem key={t} value={t}>
                      {LIBELLE_TYPE_ACTIVITE[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {f.type === 'AUTRE' && (
                <Input
                  id="typePrecision"
                  value={f.typePrecision}
                  onChange={(e) => maj({ typePrecision: e.target.value })}
                  placeholder="Précisez le type d’activité"
                  aria-label="Précisez le type d’activité"
                  maxLength={150}
                  className="surgir"
                  autoFocus
                />
              )}
            </div>

            <fieldset className="space-y-2">
              <legend className="flex w-full items-center justify-between text-sm font-medium">
                Responsables
                {f.responsableIds.length > 0 && (
                  <span className="text-xs font-normal text-muted-foreground">{f.responsableIds.length} sélectionné(s)</span>
                )}
              </legend>
              {responsables.length === 0 ? (
                <p className="rounded-xl border border-dashed p-3 text-xs text-muted-foreground">
                  Aucun membre de cette structure ne suit les activités. Cochez « Activités » dans leur compte
                  (écran Utilisateurs) pour pouvoir les désigner.
                </p>
              ) : (
                <div className="grid max-h-44 gap-1.5 overflow-y-auto sm:grid-cols-2">
                  {responsables.map((p) => (
                    <label
                      key={p.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 text-sm transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                    >
                      <input
                        type="checkbox"
                        checked={f.responsableIds.includes(p.id)}
                        onChange={() => basculerResponsable(p.id)}
                        className="size-4 accent-[var(--color-primary)]"
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{p.nom}</span>
                        {p.fonction && <span className="block truncate text-xs text-muted-foreground">{p.fonction}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Seuls les membres de la structure de l’activité qui suivent les activités sont proposés.
              </p>
            </fieldset>
            <div className="space-y-2">
              <Label>Priorité</Label>
              <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Priorité">
                {PRIORITES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={f.priorite === p}
                    onClick={() => maj({ priorite: p })}
                    className={cn(
                      'flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium transition-all',
                      f.priorite === p ? 'border-primary bg-primary/10 text-foreground shadow-sm' : 'text-muted-foreground hover:border-primary/40',
                    )}
                  >
                    <span className={cn('size-2 rounded-full', PRIORITE[p].point)} />
                    {PRIORITE[p].libelle}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className={section}>
            <p className={titreSection}>Calendrier</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="dateDebut">Début</Label>
                <Input id="dateDebut" type="date" value={f.dateDebut} onChange={(e) => maj({ dateDebut: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dateFin">Fin</Label>
                <Input id="dateFin" type="date" value={f.dateFin} min={f.dateDebut} onChange={(e) => maj({ dateFin: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dateLivrable">Livrable attendu le</Label>
                <Input
                  id="dateLivrable"
                  type="date"
                  value={f.dateLivrable}
                  min={f.dateDebut}
                  onChange={(e) => maj({ dateLivrable: e.target.value })}
                  required
                />
              </div>
            </div>
            {edition && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="statutActivite">Statut</Label>
                  <Select value={f.statut} onValueChange={(v) => maj({ statut: v as Statut })}>
                    <SelectTrigger id="statutActivite" className="w-full">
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
                <div className="space-y-2">
                  <Label htmlFor="avancement">Avancement : {f.statut === 'TERMINEE' ? 100 : f.avancement} %</Label>
                  <input
                    id="avancement"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={f.statut === 'TERMINEE' ? 100 : f.avancement}
                    disabled={f.statut === 'TERMINEE'}
                    onChange={(e) => maj({ avancement: Number(e.target.value) })}
                    className="h-9 w-full accent-[var(--color-primary)]"
                  />
                </div>
              </div>
            )}
          </div>

          {!edition && (
            <div className={section}>
              <div className="flex items-center justify-between">
                <p className={titreSection}>Livrable principal</p>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={f.avecLivrable} onChange={(e) => maj({ avecLivrable: e.target.checked })} />
                  Créer le livrable maintenant
                </label>
              </div>
              {f.avecLivrable && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="livrableTitre">Titre du livrable</Label>
                    <Input
                      id="livrableTitre"
                      value={f.livrableTitre}
                      onChange={(e) => maj({ livrableTitre: e.target.value })}
                      placeholder={f.nom ? `Livrable — ${f.nom}` : 'Ex. : Rapport final de l’enquête'}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Type de livrable">
                    {TYPES_LIVRABLE.map((t) => {
                      const Icone = ICONE_LIVRABLE[t];
                      return (
                        <button
                          key={t}
                          type="button"
                          role="radio"
                          aria-checked={f.livrableType === t}
                          onClick={() => maj({ livrableType: t })}
                          className={cn(
                            'rounded-xl border p-3 text-left transition-all',
                            f.livrableType === t ? 'border-primary bg-primary/5 shadow-sm' : 'hover:border-primary/40',
                          )}
                        >
                          <Icone className={cn('size-4', f.livrableType === t ? 'text-primary' : 'text-muted-foreground')} />
                          <p className="mt-1 text-sm font-medium">{LIBELLE_TYPE_LIVRABLE[t].libelle}</p>
                          <p className="text-[11px] leading-snug text-muted-foreground">{LIBELLE_TYPE_LIVRABLE[t].aide}</p>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Attendu le {f.dateLivrable.split('-').reverse().join('/')}. D’autres livrables peuvent être ajoutés ensuite.
                  </p>
                </>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="commentaire">Autres informations / commentaire</Label>
            <Textarea
              id="commentaire"
              value={f.commentaire}
              onChange={(e) => maj({ commentaire: e.target.value })}
              rows={2}
              placeholder="Partenaires, budget, risques, remarques…"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={fermer}>
              Annuler
            </Button>
            <Button type="submit" disabled={
                enCours ||
                !f.groupeId ||
                !f.type ||
                f.nom.trim().length < 2 ||
                (f.type === 'AUTRE' && f.typePrecision.trim().length < 2)
              }>
              {enCours && <LoaderCircle className="animate-spin" />}
              {edition ? 'Enregistrer' : 'Créer l’activité'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
