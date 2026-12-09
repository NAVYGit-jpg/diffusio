'use client';

import { FolderTree, Hash, LoaderCircle } from 'lucide-react';
import { useEffect, useState, useTransition } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { enregistrerGroupeAction } from '@/lib/actions/activites';
import { normaliserPrefixe, suggererPrefixe } from '@/lib/activites/codes';
import type { GroupeVue, StructureVue } from './types';

export type DemandeGroupe =
  | { mode: 'creation'; parent: GroupeVue | null; structureId: string | null }
  | { mode: 'edition'; groupe: GroupeVue };

export function FormulaireGroupe({
  demande,
  fermer,
  structures,
}: {
  demande: DemandeGroupe | null;
  fermer: () => void;
  structures: StructureVue[];
}) {
  const [titre, setTitre] = useState('');
  const [description, setDescription] = useState('');
  const [prefixe, setPrefixe] = useState('');
  const [prefixeTouche, setPrefixeTouche] = useState(false);
  const [structureId, setStructureId] = useState('');
  const [enCours, demarrer] = useTransition();

  const groupe = demande?.mode === 'edition' ? demande.groupe : null;
  const parent = demande?.mode === 'creation' ? demande.parent : null;
  const estRacine = groupe ? groupe.parentId === null : parent === null;

  useEffect(() => {
    if (!demande) return;
    if (demande.mode === 'edition') {
      setTitre(demande.groupe.titre);
      setDescription(demande.groupe.description ?? '');
      setPrefixe(demande.groupe.prefixeCode ?? '');
      setPrefixeTouche(true);
      setStructureId(demande.groupe.structureId);
    } else {
      setTitre('');
      setDescription('');
      setPrefixe('');
      setPrefixeTouche(false);
      setStructureId(demande.parent?.structureId ?? demande.structureId ?? structures[0]?.id ?? '');
    }
  }, [demande, structures]);

  const prefixeEffectif = normaliserPrefixe(prefixeTouche ? prefixe : suggererPrefixe(titre || 'Activités'));
  const apercu = estRacine
    ? [`${prefixeEffectif}-01`, `${prefixeEffectif}.1-01`, `${prefixeEffectif}.1.1-01`]
    : null;

  function valider(e: React.FormEvent) {
    e.preventDefault();
    demarrer(async () => {
      const resultat = await enregistrerGroupeAction({
        id: groupe?.id,
        structureId: groupe?.structureId ?? structureId,
        parentId: parent?.id ?? groupe?.parentId ?? null,
        titre,
        description,
        prefixeCode: estRacine ? prefixeEffectif : undefined,
      });
      if (resultat.erreur) {
        toast.error(resultat.erreur);
        return;
      }
      toast.success(groupe ? 'Groupe mis à jour.' : estRacine ? 'Groupe d’activités créé.' : 'Axe ajouté.');
      fermer();
    });
  }

  return (
    <Dialog open={demande !== null} onOpenChange={(o) => !o && fermer()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={valider} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FolderTree className="size-5 text-primary" />
              {groupe ? 'Modifier le groupe' : estRacine ? 'Nouveau groupe d’activités' : 'Nouvel axe'}
            </DialogTitle>
            <DialogDescription>
              {estRacine
                ? 'Le titre du groupe et son préfixe de code. Vous ajouterez ensuite des axes (sous-groupes) ou directement des activités.'
                : `Sous-groupe de « ${parent?.code ?? ''} ${parent?.titre ?? groupe?.titre ?? ''} ». Il peut lui-même contenir d’autres axes.`}
            </DialogDescription>
          </DialogHeader>

          {estRacine && !groupe && structures.length > 1 && (
            <div className="space-y-2">
              <Label htmlFor="structureGroupe">Structure</Label>
              <Select value={structureId} onValueChange={setStructureId}>
                <SelectTrigger id="structureGroupe" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {structures.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.nom} ({s.sigle})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="titreGroupe">{estRacine ? 'Titre du groupe' : 'Titre de l’axe'}</Label>
            <Input
              id="titreGroupe"
              value={titre}
              onChange={(e) => setTitre(e.target.value)}
              placeholder={estRacine ? 'Ex. : Plan de travail annuel 2026' : 'Ex. : Axe 1 — Production statistique'}
              required
              autoFocus
            />
          </div>

          {estRacine && (
            <div className="space-y-2 rounded-xl border bg-muted/30 p-3">
              <Label htmlFor="prefixe" className="flex items-center gap-1.5">
                <Hash className="size-3.5" /> Préfixe des codes
              </Label>
              <Input
                id="prefixe"
                value={prefixeTouche ? prefixe : prefixeEffectif}
                onChange={(e) => {
                  setPrefixeTouche(true);
                  setPrefixe(normaliserPrefixe(e.target.value));
                }}
                className="font-mono uppercase"
                maxLength={12}
              />
              <p className="text-xs text-muted-foreground">
                Proposé à partir du titre, modifiable. Tous les codes du groupe en découlent automatiquement, par
                exemple <span className="font-mono text-foreground">{apercu?.join(' · ')}</span>. Modifier le préfixe
                plus tard met à jour tous les codes.
              </p>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="descriptionGroupe">Description (facultatif)</Label>
            <Textarea
              id="descriptionGroupe"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={fermer}>
              Annuler
            </Button>
            <Button type="submit" disabled={enCours || titre.trim().length < 2}>
              {enCours && <LoaderCircle className="animate-spin" />}
              {groupe ? 'Enregistrer' : 'Créer'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
