'use client';

import { CircleAlert, CircleCheck, Download, FileSpreadsheet, LoaderCircle, Upload } from 'lucide-react';
import { startTransition, useActionState, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { importerActivitesAction, type EtatImportActivites } from '@/lib/actions/import-activites';
import { cn } from '@/lib/utils';

const ETAT_INITIAL: EtatImportActivites = {};

const ETAPES = ['Télécharger le modèle', 'Le remplir dans Excel', 'Contrôler le fichier', 'Confirmer'];

export function DialogueImportActivites() {
  const [ouvert, setOuvert] = useState(false);
  const [fichier, setFichier] = useState<File | null>(null);
  const [etat, action, enCours] = useActionState(importerActivitesAction, ETAT_INITIAL);

  useEffect(() => {
    if (etat.applique && etat.resume) {
      toast.success(
        `${etat.resume.activites} activité(s) importée(s)${etat.resume.groupesCrees ? `, ${etat.resume.groupesCrees} groupe(s) ou axe(s) créé(s)` : ''}.`,
      );
      setOuvert(false);
      setFichier(null);
    }
  }, [etat]);

  const envoyer = (confirmer: boolean) => {
    if (!fichier) return;
    const donnees = new FormData();
    donnees.set('fichier', fichier);
    if (confirmer) donnees.set('confirmer', '1');
    startTransition(() => action(donnees));
  };

  const rapport = etat.rapport;
  const controle = Boolean(rapport) && !etat.applique;
  const valide = controle && rapport!.colonnesManquantes.length === 0 && rapport!.erreurs.length === 0 && rapport!.total > 0;
  const etape = !fichier ? 1 : !controle ? 2 : valide ? 3 : 2;

  return (
    <>
      <Button variant="outline" onClick={() => setOuvert(true)}>
        <Upload /> Importer depuis Excel
      </Button>

      <Dialog
        open={ouvert}
        onOpenChange={(o) => {
          setOuvert(o);
          if (!o) setFichier(null);
        }}
      >
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="size-5 text-primary" /> Importer des activités
            </DialogTitle>
            <DialogDescription>
              Une ligne par activité. Groupes et axes absents sont créés, les codes attribués automatiquement. Rien
              n’est enregistré avant votre confirmation, et une seule erreur bloque tout le fichier.
            </DialogDescription>
          </DialogHeader>

          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ETAPES.map((libelle, i) => (
              <li
                key={libelle}
                className={cn(
                  'flex items-center gap-2 rounded-xl border px-3 py-2 text-xs',
                  i <= etape ? 'border-primary/40 bg-primary/5 text-foreground' : 'text-muted-foreground',
                )}
              >
                <span
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                    i < etape ? 'bg-primary text-primary-foreground' : 'bg-muted',
                  )}
                >
                  {i + 1}
                </span>
                {libelle}
              </li>
            ))}
          </ol>

          <a
            href="/api/modeles/activites"
            className="flex items-center gap-3 rounded-xl border bg-muted/30 p-3 text-sm transition-colors hover:border-primary/40"
          >
            <Download className="size-5 shrink-0 text-primary" />
            <span>
              <span className="font-medium">Télécharger le modèle Excel</span>
              <span className="block text-xs text-muted-foreground">
                Listes déroulantes, contrôle des dates, une note sur chaque colonne, un mode d’emploi, un exemple et la
                liste des responsables possibles.
              </span>
            </span>
          </a>

          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) setFichier(f);
            }}
            className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-center text-sm transition-colors hover:border-primary/50"
          >
            <Upload className="size-5 text-primary" />
            {fichier ? (
              <span className="font-medium">{fichier.name}</span>
            ) : (
              <span>
                Glissez le fichier rempli ici ou <span className="text-primary underline">parcourez</span>
              </span>
            )}
            <span className="text-[11px] text-muted-foreground">.xlsx — 5 Mo au plus</span>
            <input
              type="file"
              accept=".xlsx,.xlsm"
              className="sr-only"
              onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
            />
          </label>

          {etat.erreur && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertDescription>{etat.erreur}</AlertDescription>
            </Alert>
          )}

          {rapport && rapport.colonnesManquantes.length > 0 && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertDescription>
                Colonnes obligatoires absentes : <strong>{rapport.colonnesManquantes.join(', ')}</strong>. Partez du modèle et
                ne renommez pas ses colonnes.
              </AlertDescription>
            </Alert>
          )}

          {controle && rapport!.colonnesManquantes.length === 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ['Activités prêtes', rapport!.total, ''],
                ['Groupes / axes créés', etat.resume?.groupesCrees ?? 0, ''],
                ['Groupes réutilisés', etat.resume?.groupesReutilises ?? 0, ''],
                ['Erreurs', rapport!.erreurs.length, rapport!.erreurs.length ? 'text-destructive' : 'text-emerald-600'],
              ].map(([libelle, valeur, ton]) => (
                <div key={libelle as string} className="rounded-xl border p-3">
                  <p className={cn('text-xl font-semibold tabular-nums', ton as string)}>{valeur}</p>
                  <p className="text-xs text-muted-foreground">{libelle}</p>
                </div>
              ))}
            </div>
          )}

          {rapport && rapport.erreurs.length > 0 && (
            <div className="max-h-64 overflow-y-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-left text-xs">
                  <tr>
                    <th className="w-16 px-3 py-2">Ligne</th>
                    <th className="w-44 px-3 py-2">Colonne</th>
                    <th className="px-3 py-2">À corriger</th>
                  </tr>
                </thead>
                <tbody>
                  {rapport.erreurs.map((e, i) => (
                    <tr key={`${e.ligne}-${i}`} className="border-t align-top">
                      <td className="px-3 py-2 tabular-nums">{e.ligne}</td>
                      <td className="px-3 py-2 text-muted-foreground">{e.colonne ?? '—'}</td>
                      <td className="px-3 py-2">{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {valide && etat.apercu && (
            <>
              <Alert>
                <CircleCheck />
                <AlertDescription>
                  Fichier valide. Voici ce qui sera créé{rapport!.total > etat.apercu.length ? ` (${etat.apercu.length} premières lignes)` : ''} :
                </AlertDescription>
              </Alert>
              <div className="max-h-72 overflow-y-auto rounded-xl border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted text-left text-xs">
                    <tr>
                      <th className="px-3 py-2">Code</th>
                      <th className="px-3 py-2">Activité</th>
                      <th className="px-3 py-2">Rangement</th>
                      <th className="px-3 py-2">Période</th>
                    </tr>
                  </thead>
                  <tbody>
                    {etat.apercu.map((a) => (
                      <tr key={a.ligne} className="border-t align-top">
                        <td className="px-3 py-2 font-mono text-xs font-semibold text-primary">{a.code}</td>
                        <td className="px-3 py-2">{a.nom}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {a.structure} › {a.chemin}
                        </td>
                        <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground">{a.dates}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOuvert(false)}>
              Fermer
            </Button>
            <Button type="button" variant="secondary" disabled={!fichier || enCours} onClick={() => envoyer(false)}>
              {enCours && <LoaderCircle className="animate-spin" />}
              Contrôler le fichier
            </Button>
            <Button type="button" disabled={!valide || !fichier || enCours} onClick={() => envoyer(true)}>
              Confirmer l’import
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
