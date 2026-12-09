'use client';

import {
  CalendarRange,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Hash,
  Link2,
  LoaderCircle,
  Pencil,
  Plus,
  Sigma,
  Target,
  Trash2,
  Undo2,
  Upload,
  UserRound,
} from 'lucide-react';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  annulerLivraisonAction,
  enregistrerLivrableAction,
  livrerLivrableAction,
  supprimerActiviteAction,
  supprimerLivrableAction,
} from '@/lib/actions/activites';
import { ecartJours } from '@/lib/activites/etat';
import {
  LIBELLE_TYPE_ACTIVITE,
  LIBELLE_TYPE_LIVRABLE,
  PRIORITE,
  STATUT,
  TYPES_LIVRABLE,
  type TypeActivite,
  type TypeLivrable,
} from '@/lib/activites/referentiel';
import { cn } from '@/lib/utils';
import type { ActiviteVue, LivrableVue } from './types';

const ICONE_LIVRABLE = { DOCUMENT: FileText, LIEN: Link2, VALEUR: Sigma } as const;

export const dateFr = (iso: string) => iso.split('-').reverse().join('/');

/** « dans 3 j », « aujourd’hui », « 5 j de retard ». */
export function Echeance({ iso, aujourdhui, livre }: { iso: string; aujourdhui: string; livre?: boolean }) {
  if (livre) return null;
  const ecart = ecartJours(new Date(`${aujourdhui}T00:00:00Z`), new Date(`${iso}T00:00:00Z`));
  const [texte, classe] =
    ecart < 0
      ? [`${-ecart} j de retard`, 'bg-red-500/12 text-red-700 dark:text-red-300']
      : ecart === 0
        ? ['aujourd’hui', 'bg-amber-500/15 text-amber-700 dark:text-amber-300']
        : ecart <= 7
          ? [`dans ${ecart} j`, 'bg-amber-500/10 text-amber-700 dark:text-amber-300']
          : [`dans ${ecart} j`, 'bg-muted text-muted-foreground'];
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap', classe)}>{texte}</span>;
}

function FormulaireRemise({ livrable, aujourdhui, fermer }: { livrable: LivrableVue; aujourdhui: string; fermer: () => void }) {
  const [enCours, demarrer] = useTransition();
  const [fichier, setFichier] = useState<File | null>(null);

  function remettre(donnees: FormData) {
    donnees.set('livrableId', livrable.id);
    if (fichier) donnees.set('fichier', fichier);
    demarrer(async () => {
      const resultat = await livrerLivrableAction(donnees);
      if (resultat.erreur) {
        toast.error(resultat.erreur);
        return;
      }
      toast.success('Livrable remis.');
      fermer();
    });
  }

  return (
    <form action={remettre} className="mt-3 space-y-3 rounded-xl border border-primary/30 bg-primary/[0.03] p-3">
      {livrable.type === 'DOCUMENT' && (
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files[0];
            if (f) setFichier(f);
          }}
          className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed bg-card px-4 py-5 text-center text-sm transition-colors hover:border-primary/50"
        >
          <Upload className="size-5 text-primary" />
          {fichier ? (
            <span className="font-medium">{fichier.name}</span>
          ) : (
            <span>
              Glissez le document ici ou <span className="text-primary underline">parcourez</span>
            </span>
          )}
          <span className="text-[11px] text-muted-foreground">PDF, Word, Excel, PowerPoint, CSV, images, ZIP — 20 Mo</span>
          <input type="file" className="sr-only" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} />
        </label>
      )}
      {livrable.type === 'LIEN' && (
        <div className="space-y-1.5">
          <Label htmlFor={`lien-${livrable.id}`}>Adresse du livrable</Label>
          <Input id={`lien-${livrable.id}`} name="lien" type="url" placeholder="https://…" required />
        </div>
      )}
      {livrable.type === 'VALEUR' && (
        <div className="grid grid-cols-[1fr_8rem] gap-2">
          <div className="space-y-1.5">
            <Label htmlFor={`valeur-${livrable.id}`}>Valeur obtenue</Label>
            <Input id={`valeur-${livrable.id}`} name="valeur" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`unite-${livrable.id}`}>Unité</Label>
            <Input id={`unite-${livrable.id}`} name="unite" placeholder="%, FCFA…" />
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor={`date-${livrable.id}`}>Date de remise</Label>
          <Input id={`date-${livrable.id}`} name="dateLivraison" type="date" defaultValue={aujourdhui} required className="w-44" />
        </div>
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={fermer}>
            Annuler
          </Button>
          <Button type="submit" size="sm" disabled={enCours || (livrable.type === 'DOCUMENT' && !fichier && !livrable.aFichier)}>
            {enCours ? <LoaderCircle className="animate-spin" /> : <CheckCircle2 />}
            Remettre
          </Button>
        </div>
      </div>
    </form>
  );
}

function NouveauLivrable({ activite, fermer }: { activite: ActiviteVue; fermer: () => void }) {
  const [enCours, demarrer] = useTransition();
  const [type, setType] = useState<TypeLivrable>('DOCUMENT');

  function ajouter(donnees: FormData) {
    demarrer(async () => {
      const resultat = await enregistrerLivrableAction({
        activiteId: activite.id,
        titre: String(donnees.get('titre') ?? ''),
        description: String(donnees.get('description') ?? ''),
        type,
        datePrevue: String(donnees.get('datePrevue') ?? ''),
      });
      if (resultat.erreur) {
        toast.error(resultat.erreur);
        return;
      }
      toast.success('Livrable ajouté.');
      fermer();
    });
  }

  return (
    <form action={ajouter} className="space-y-3 rounded-xl border border-dashed p-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_11rem]">
        <Input name="titre" placeholder="Titre du livrable" required autoFocus />
        <Input name="datePrevue" type="date" defaultValue={activite.dateLivrable} required />
      </div>
      <Input name="description" placeholder="Description (facultatif)" />
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border bg-muted/40 p-0.5">
          {TYPES_LIVRABLE.map((t) => {
            const Icone = ICONE_LIVRABLE[t];
            return (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium',
                  type === t ? 'bg-background shadow-sm' : 'text-muted-foreground',
                )}
              >
                <Icone className="size-3.5" />
                {LIBELLE_TYPE_LIVRABLE[t].libelle}
              </button>
            );
          })}
        </div>
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={fermer}>
            Annuler
          </Button>
          <Button type="submit" size="sm" disabled={enCours}>
            {enCours && <LoaderCircle className="animate-spin" />}
            Ajouter
          </Button>
        </div>
      </div>
    </form>
  );
}

export function FicheActivite({
  activite,
  aujourdhui,
  fermer,
  modifier,
}: {
  activite: ActiviteVue | null;
  aujourdhui: string;
  fermer: () => void;
  modifier: (activite: ActiviteVue) => void;
}) {
  const [remise, setRemise] = useState<string | null>(null);
  const [ajout, setAjout] = useState(false);
  const [enCours, demarrer] = useTransition();

  const executer = (action: () => Promise<{ erreur?: string }>, succes: string, apres?: () => void) =>
    demarrer(async () => {
      const resultat = await action();
      if (resultat.erreur) toast.error(resultat.erreur);
      else {
        toast.success(succes);
        apres?.();
      }
    });

  const livres = activite?.livrables.filter((l) => l.dateLivraison).length ?? 0;

  return (
    <Dialog
      open={activite !== null}
      onOpenChange={(o) => {
        if (!o) {
          setRemise(null);
          setAjout(false);
          fermer();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        {activite && (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                  <Hash className="size-3" />
                  {activite.code}
                </span>
                <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', STATUT[activite.statut].classe)}>
                  {STATUT[activite.statut].libelle}
                </span>
                <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', PRIORITE[activite.priorite].classe)}>
                  Priorité {PRIORITE[activite.priorite].libelle.toLowerCase()}
                </span>
                {activite.enRetard && (
                  <span className="rounded-full bg-red-500/12 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-300">
                    En retard
                  </span>
                )}
              </div>
              <DialogTitle className="text-xl">{activite.nom}</DialogTitle>
              <DialogDescription>
                {LIBELLE_TYPE_ACTIVITE[activite.type as TypeActivite] ?? activite.type}
                {activite.type === 'AUTRE' && activite.typePrecision ? ` — ${activite.typePrecision}` : ''}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { icone: CalendarRange, libelle: 'Période', valeur: `${dateFr(activite.dateDebut)} → ${dateFr(activite.dateFin)}` },
                { icone: Clock, libelle: 'Livrable attendu', valeur: dateFr(activite.dateLivrable) },
                {
                  icone: UserRound,
                  libelle: activite.responsableIds.length > 1 ? 'Responsables' : 'Responsable',
                  valeur: activite.responsable ?? 'Non désigné',
                },
              ].map(({ icone: Icone, libelle, valeur }) => (
                <div key={libelle} className="rounded-xl border bg-muted/30 p-3">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <Icone className="size-3.5" /> {libelle}
                  </p>
                  <p className="mt-1 text-sm font-medium">{valeur}</p>
                </div>
              ))}
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                <span>Avancement</span>
                <span className="font-semibold text-foreground tabular-nums">{activite.avancement} %</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full transition-[width] duration-500"
                  style={{ width: `${activite.avancement}%`, backgroundImage: 'var(--gradient-primaire)' }}
                />
              </div>
            </div>

            {(activite.objectif || activite.description || activite.commentaire) && (
              <div className="space-y-3 text-sm">
                {activite.objectif && (
                  <p className="flex gap-2">
                    <Target className="mt-0.5 size-4 shrink-0 text-primary" />
                    <span>
                      <span className="font-medium">Objectif : </span>
                      {activite.objectif}
                    </span>
                  </p>
                )}
                {activite.description && <p className="whitespace-pre-line text-muted-foreground">{activite.description}</p>}
                {activite.commentaire && (
                  <p className="rounded-xl bg-muted/50 p-3 text-xs whitespace-pre-line text-muted-foreground">
                    <span className="font-semibold text-foreground">Autres informations : </span>
                    {activite.commentaire}
                  </p>
                )}
              </div>
            )}

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">
                  Livrables{' '}
                  <span className="font-normal text-muted-foreground">
                    ({livres}/{activite.livrables.length} remis)
                  </span>
                </h3>
                {!ajout && (
                  <Button size="sm" variant="outline" onClick={() => setAjout(true)}>
                    <Plus /> Ajouter un livrable
                  </Button>
                )}
              </div>

              {ajout && <NouveauLivrable activite={activite} fermer={() => setAjout(false)} />}

              {activite.livrables.length === 0 && !ajout && (
                <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                  Aucun livrable. Le livrable prouve que l’activité a été réalisée : ajoutez-en un.
                </p>
              )}

              <ul className="space-y-2">
                {activite.livrables.map((livrable) => {
                  const Icone = ICONE_LIVRABLE[livrable.type];
                  const livre = Boolean(livrable.dateLivraison);
                  return (
                    <li
                      key={livrable.id}
                      className={cn('rounded-xl border p-3 transition-colors', livre && 'border-emerald-500/30 bg-emerald-500/[0.04]')}
                    >
                      <div className="flex flex-wrap items-start gap-3">
                        <span
                          className={cn(
                            'flex size-9 shrink-0 items-center justify-center rounded-xl',
                            livre ? 'bg-emerald-500/15 text-emerald-700' : 'bg-primary/10 text-primary',
                          )}
                        >
                          {livre ? <CheckCircle2 className="size-4" /> : <Icone className="size-4" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                            {livrable.titre}
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">
                              {LIBELLE_TYPE_LIVRABLE[livrable.type].libelle}
                            </span>
                            <Echeance iso={livrable.datePrevue} aujourdhui={aujourdhui} livre={livre} />
                          </p>
                          {livrable.description && <p className="text-xs text-muted-foreground">{livrable.description}</p>}
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Prévu le {dateFr(livrable.datePrevue)}
                            {livre && (
                              <span className="font-medium text-emerald-700 dark:text-emerald-300">
                                {' '}
                                · remis le {dateFr(livrable.dateLivraison!)}
                              </span>
                            )}
                          </p>
                          {livre && livrable.type === 'VALEUR' && (
                            <p className="mt-1 text-sm font-semibold tabular-nums">
                              {livrable.valeur} {livrable.unite}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {livre && livrable.type === 'DOCUMENT' && livrable.aFichier && (
                            <Button asChild size="sm" variant="outline">
                              <a href={`/api/activites/livrables/${livrable.id}`} target="_blank" rel="noreferrer">
                                <Download /> {livrable.nomFichier ? 'Ouvrir' : 'Document'}
                              </a>
                            </Button>
                          )}
                          {livre && livrable.type === 'LIEN' && livrable.lien && (
                            <Button asChild size="sm" variant="outline">
                              <a href={livrable.lien} target="_blank" rel="noreferrer">
                                <ExternalLink /> Ouvrir
                              </a>
                            </Button>
                          )}
                          {!livre && remise !== livrable.id && (
                            <Button size="sm" onClick={() => setRemise(livrable.id)}>
                              <Upload /> Remettre
                            </Button>
                          )}
                          {livre && (
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Annuler la remise"
                              disabled={enCours}
                              onClick={() => executer(() => annulerLivraisonAction(livrable.id), 'Remise annulée.')}
                            >
                              <Undo2 />
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Supprimer le livrable"
                            disabled={enCours}
                            onClick={() =>
                              confirm(`Supprimer le livrable « ${livrable.titre} » ?`) &&
                              executer(() => supprimerLivrableAction(livrable.id), 'Livrable supprimé.')
                            }
                          >
                            <Trash2 className="text-destructive" />
                          </Button>
                        </div>
                      </div>
                      {remise === livrable.id && (
                        <FormulaireRemise livrable={livrable} aujourdhui={aujourdhui} fermer={() => setRemise(null)} />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            <div className="flex flex-wrap justify-between gap-2 border-t pt-4">
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive"
                disabled={enCours}
                onClick={() =>
                  confirm(`Supprimer l’activité ${activite.code} « ${activite.nom} » et ses livrables ?`) &&
                  executer(() => supprimerActiviteAction(activite.id), 'Activité supprimée.', fermer)
                }
              >
                <Trash2 /> Supprimer l’activité
              </Button>
              <Button onClick={() => modifier(activite)}>
                <Pencil /> Modifier
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
