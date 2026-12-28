'use client';

import {
  AlertTriangle,
  CalendarDays,
  ChartGantt,
  ChartNoAxesColumn,
  CheckCircle2,
  ChevronRight,
  Download,
  FolderPlus,
  FolderTree,
  Gauge,
  Kanban,
  ListTodo,
  MoreHorizontal,
  PackageCheck,
  Pencil,
  Plus,
  Search,
  Timer,
  Trash2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { mettreAJourSuiviAction, supprimerGroupeAction } from '@/lib/actions/activites';
import {
  LIBELLE_TYPE_ACTIVITE,
  PRIORITE,
  PRIORITES,
  STATUT,
  STATUTS,
  type Statut,
  type TypeActivite,
} from '@/lib/activites/referentiel';
import { avancementAttendu, santeActivite, statistiquesSuivi } from '@/lib/activites/suivi';
import { cn } from '@/lib/utils';
import { DialogueImportActivites } from './dialogue-import';
import { Echeance, FicheActivite, dateFr } from './fiche-activite';
import { FormulaireActivite, type DemandeActivite } from './formulaire-activite';
import { FormulaireGroupe, type DemandeGroupe } from './formulaire-groupe';
import { Jauge, PastilleSante, annoncerSuivi } from './point-suivi';
import type { ActiviteVue, GroupeVue, PersonneVue, StructureVue } from './types';
import { VueKanban } from './vue-kanban';
import { VueMois } from './vue-mois';
import { VuePlanning } from './vue-planning';
import { VueStatistiques } from './vue-statistiques';

const VUES = [
  { cle: 'liste', libelle: 'Liste', icone: ListTodo },
  { cle: 'tableau', libelle: 'Tableau', icone: Kanban },
  { cle: 'calendrier', libelle: 'Calendrier', icone: CalendarDays },
  { cle: 'planning', libelle: 'Planning', icone: ChartGantt },
  { cle: 'statistiques', libelle: 'Statistiques', icone: ChartNoAxesColumn },
] as const;
type Vue = (typeof VUES)[number]['cle'];

const PALIERS = [0, 10, 25, 50, 75, 90, 100];

type Props = {
  structures: StructureVue[];
  groupes: GroupeVue[];
  activites: ActiviteVue[];
  personnes: PersonneVue[];
  aujourdhui: string;
  activiteOuverte: string | null;
  vueInitiale: string | null;
};

function normaliser(texte: string) {
  return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function VueActivites({ structures, groupes, activites, personnes, aujourdhui, activiteOuverte, vueInitiale }: Props) {
  const router = useRouter();
  const [vue, setVue] = useState<Vue>(VUES.find((v) => v.cle === vueInitiale)?.cle ?? 'liste');
  const [enCours, demarrer] = useTransition();
  const [recherche, setRecherche] = useState('');
  const [structureFiltre, setStructureFiltre] = useState('toutes');
  const [statutFiltre, setStatutFiltre] = useState('tous');
  const [prioriteFiltre, setPrioriteFiltre] = useState('toutes');
  const [retardSeul, setRetardSeul] = useState(false);
  const [responsableFiltre, setResponsableFiltre] = useState('tous');
  const [replies, setReplies] = useState<Set<string>>(new Set());
  const [demandeGroupe, setDemandeGroupe] = useState<DemandeGroupe | null>(null);
  const [demandeActivite, setDemandeActivite] = useState<DemandeActivite | null>(null);
  const [ficheId, setFicheId] = useState<string | null>(activiteOuverte);

  const fiche = activites.find((a) => a.id === ficheId) ?? null;
  const enfantsDe = (id: string | null) => groupes.filter((g) => g.parentId === id);

  const terme = normaliser(recherche.trim());
  const filtreActif = Boolean(terme) || statutFiltre !== 'tous' || prioriteFiltre !== 'toutes' || responsableFiltre !== 'tous' || retardSeul;

  const visible = (a: ActiviteVue) =>
    (structureFiltre === 'toutes' || a.structureId === structureFiltre) &&
    (statutFiltre === 'tous' || a.statut === statutFiltre) &&
    (prioriteFiltre === 'toutes' || a.priorite === prioriteFiltre) &&
    (responsableFiltre === 'tous' || a.responsableIds.includes(responsableFiltre)) &&
    (!retardSeul || a.enRetard) &&
    (!terme || normaliser(`${a.code} ${a.nom} ${a.objectif ?? ''} ${a.responsable ?? ''}`).includes(terme));

  const activitesVisibles = activites.filter(visible);

  // Un groupe s'affiche s'il contient (lui ou ses axes) une activité visible,
  // ou, sans filtre, toujours (pour pouvoir le remplir).
  const groupesUtiles = useMemo(() => {
    const ids = new Set<string>();
    for (const a of activitesVisibles) {
      let g: GroupeVue | undefined = groupes.find((x) => x.id === a.groupeId);
      while (g && !ids.has(g.id)) {
        ids.add(g.id);
        g = g.parentId ? groupes.find((x) => x.id === g!.parentId) : undefined;
      }
    }
    return ids;
  }, [activitesVisibles, groupes]);

  const racines = enfantsDe(null).filter(
    (g) =>
      (structureFiltre === 'toutes' || g.structureId === structureFiltre) &&
      (!filtreActif || groupesUtiles.has(g.id)),
  );

  const stats = {
    total: activitesVisibles.length,
    enCours: activitesVisibles.filter((a) => a.statut === 'EN_COURS').length,
    terminees: activitesVisibles.filter((a) => a.statut === 'TERMINEE').length,
    retard: activitesVisibles.filter((a) => a.enRetard).length,
    livrables: activitesVisibles.flatMap((a) => a.livrables),
  };
  const livres = stats.livrables.filter((l) => l.dateLivraison).length;
  const moyen = statistiquesSuivi(activitesVisibles, aujourdhui).avancementMoyen;

  const basculer = (id: string) =>
    setReplies((v) => {
      const n = new Set(v);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const mettreAJour = (a: ActiviteVue, changement: { statut?: Statut; avancement?: number }) =>
    demarrer(async () => {
      const r = await mettreAJourSuiviAction({ id: a.id, ...changement });
      if (r.erreur) toast.error(r.erreur);
      else annoncerSuivi(a.code, r);
    });

  // L'adresse garde la vue choisie : elle se partage et survit au rechargement.
  const adresse = (v: Vue) => (v === 'liste' ? '/activites' : `/activites?vue=${v}`);
  const changerVue = (v: Vue) => {
    setVue(v);
    window.history.replaceState(null, '', adresse(v));
  };

  const supprimerGroupe = (g: GroupeVue) =>
    confirm(`Supprimer « ${g.code} ${g.titre} » et ses axes ?`) &&
    demarrer(async () => {
      const r = await supprimerGroupeAction(g.id);
      if (r.erreur) toast.error(r.erreur);
      else toast.success('Groupe supprimé.');
    });

  const ouvrirFiche = (id: string | null) => {
    setFicheId(id);
    if (!id && activiteOuverte) router.replace(adresse(vue), { scroll: false });
  };

  // ------------------------------------------------------------- rendu

  function LigneActivite({ a }: { a: ActiviteVue }) {
    const nbLivres = a.livrables.filter((l) => l.dateLivraison).length;
    const prochain = a.livrables.find((l) => !l.dateLivraison);
    return (
      <li className="group/ligne">
        <div
          role="button"
          tabIndex={0}
          onClick={() => ouvrirFiche(a.id)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), ouvrirFiche(a.id))}
          className={cn(
            'grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-card px-3 py-2.5 transition-all hover:-translate-y-px hover:border-primary/30 hover:shadow-[var(--elevation-2)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            a.enRetard && 'border-red-500/30',
            a.statut === 'ANNULEE' && 'opacity-60',
          )}
        >
          <span className={cn('h-9 w-1 rounded-full', PRIORITE[a.priorite].point)} title={`Priorité ${PRIORITE[a.priorite].libelle}`} />
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground">{a.code}</span>
              <span className="truncate text-sm font-medium">{a.nom}</span>
              {a.enRetard && <AlertTriangle className="size-3.5 shrink-0 text-red-600" aria-label="En retard" />}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>{a.type === 'AUTRE' && a.typePrecision ? a.typePrecision : (LIBELLE_TYPE_ACTIVITE[a.type as TypeActivite] ?? a.type)}</span>
              <span>
                {dateFr(a.dateDebut)} → {dateFr(a.dateFin)}
              </span>
              {a.responsable && <span>{a.responsable}</span>}
              {a.livrables.length > 0 && (
                <span className="inline-flex items-center gap-1">
                  <PackageCheck className="size-3.5" />
                  {nbLivres}/{a.livrables.length}
                </span>
              )}
              {prochain && a.statut !== 'ANNULEE' && <Echeance iso={prochain.datePrevue} aujourdhui={aujourdhui} />}
            </p>
          </div>
          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            {santeActivite(a, aujourdhui) === 'A_SURVEILLER' && <PastilleSante activite={a} aujourdhui={aujourdhui} />}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  disabled={enCours}
                  title="Mettre à jour l’avancement"
                  aria-label={`Avancement ${a.avancement} %, modifier`}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted"
                >
                  <Jauge
                    valeur={a.avancement}
                    attendu={a.statut === 'EN_COURS' ? avancementAttendu(a.dateDebut, a.dateFin, aujourdhui) : undefined}
                    className="hidden w-20 sm:block"
                  />
                  <span className="w-9 text-right text-xs font-medium tabular-nums">{a.avancement} %</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {PALIERS.map((p) => (
                  <DropdownMenuItem key={p} onSelect={() => p !== a.avancement && mettreAJour(a, { avancement: p })}>
                    <span className={cn('size-2 rounded-full', p === a.avancement ? 'bg-primary' : 'bg-transparent')} />
                    {p} %
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => ouvrirFiche(a.id)}>Valeur précise et commentaire…</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  disabled={enCours}
                  className={cn('rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-shadow hover:ring-2 hover:ring-ring/30', STATUT[a.statut].classe)}
                >
                  {STATUT[a.statut].libelle}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {STATUTS.map((s) => (
                  <DropdownMenuItem key={s} onSelect={() => s !== a.statut && mettreAJour(a, { statut: s })}>
                    <span className={cn('size-2 rounded-full', s === a.statut ? 'bg-primary' : 'bg-transparent')} />
                    {STATUT[s].libelle}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </li>
    );
  }

  function Groupe({ g, niveau }: { g: GroupeVue; niveau: number }) {
    const ferme = replies.has(g.id);
    const sousGroupes = enfantsDe(g.id).filter((x) => !filtreActif || groupesUtiles.has(x.id));
    const propres = activitesVisibles.filter((a) => a.groupeId === g.id);
    const toutes = (id: string): ActiviteVue[] => [
      ...activitesVisibles.filter((a) => a.groupeId === id),
      ...enfantsDe(id).flatMap((x) => toutes(x.id)),
    ];
    const famille = toutes(g.id);
    const finies = famille.filter((a) => a.statut === 'TERMINEE').length;
    const suivi = statistiquesSuivi(famille, aujourdhui);
    const racine = niveau === 0;

    return (
      <section
        className={cn(
          racine ? 'surgir overflow-hidden rounded-2xl border bg-card shadow-[var(--elevation-1)]' : 'ml-3 border-l border-border pl-4 sm:ml-5',
        )}
      >
        <header className={cn('flex flex-wrap items-center gap-3', racine ? 'border-b bg-muted/30 px-4 py-3' : 'py-2')}>
          <button
            type="button"
            onClick={() => basculer(g.id)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
            aria-expanded={!ferme}
          >
            <ChevronRight className={cn('size-4 shrink-0 text-muted-foreground transition-transform', !ferme && 'rotate-90')} />
            <span
              className={cn(
                'shrink-0 rounded-md px-1.5 py-0.5 font-mono text-xs font-bold',
                racine ? 'text-white' : 'bg-primary/10 text-primary',
              )}
              style={racine ? { backgroundImage: 'var(--gradient-primaire)' } : undefined}
            >
              {g.code}
            </span>
            <span className={cn('min-w-0 truncate font-semibold', racine ? 'text-base' : 'text-sm')}>{g.titre}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {famille.length} activité{famille.length > 1 ? 's' : ''}
            </span>
          </button>
          {famille.length > 0 && (
            <div
              className="hidden w-32 items-center gap-2 sm:flex"
              title={`Avancement moyen ${suivi.avancementMoyen ?? 0} %, ${finies} terminée(s) sur ${famille.length}`}
            >
              <Jauge valeur={suivi.avancementMoyen ?? 0} attendu={suivi.avancementAttendu ?? undefined} className="flex-1" />
              <span className="text-[11px] text-muted-foreground tabular-nums">{suivi.avancementMoyen ?? 0} %</span>
            </div>
          )}
          <div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" onClick={() => setDemandeActivite({ mode: 'creation', groupeId: g.id })}>
              <Plus /> Activité
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDemandeGroupe({ mode: 'creation', parent: g, structureId: g.structureId })}>
              <FolderPlus /> Axe
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" className="size-8" aria-label="Plus d’actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setDemandeGroupe({ mode: 'edition', groupe: g })}>
                  <Pencil /> {racine ? 'Modifier le titre et le préfixe' : 'Renommer l’axe'}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive" onSelect={() => supprimerGroupe(g)}>
                  <Trash2 /> Supprimer
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {!ferme && (
          <div className={cn('space-y-3', racine ? 'p-4' : 'pb-2')}>
            {g.description && <p className="text-xs text-muted-foreground">{g.description}</p>}
            {propres.length > 0 && (
              <ul className="space-y-2">
                {propres.map((a) => (
                  <LigneActivite key={a.id} a={a} />
                ))}
              </ul>
            )}
            {sousGroupes.map((x) => (
              <Groupe key={x.id} g={x} niveau={niveau + 1} />
            ))}
            {propres.length === 0 && sousGroupes.length === 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
                Vide pour l’instant :
                <Button size="sm" variant="outline" onClick={() => setDemandeActivite({ mode: 'creation', groupeId: g.id })}>
                  <Plus /> Ajouter une activité
                </Button>
                ou
                <Button size="sm" variant="outline" onClick={() => setDemandeGroupe({ mode: 'creation', parent: g, structureId: g.structureId })}>
                  <FolderPlus /> un axe
                </Button>
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  const cartes = [
    { icone: ListTodo, valeur: stats.total, libelle: 'Activités', ton: 'text-primary' },
    { icone: Gauge, valeur: moyen === null ? '—' : `${moyen} %`, libelle: 'Avancement moyen', ton: 'text-primary' },
    { icone: Timer, valeur: stats.enCours, libelle: 'En cours', ton: 'text-sky-600' },
    { icone: CheckCircle2, valeur: stats.terminees, libelle: 'Terminées', ton: 'text-emerald-600' },
    { icone: AlertTriangle, valeur: stats.retard, libelle: 'En retard', ton: 'text-red-600' },
    {
      icone: PackageCheck,
      valeur: `${livres}/${stats.livrables.length}`,
      libelle: 'Livrables remis',
      ton: 'text-violet-600',
    },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Activités</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Organisez les activités, mettez à jour leur avancement et suivez-les en liste, en tableau, sur un
            calendrier ou un planning.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <a href="/api/export/activites" download>
              <Download /> Exporter (Excel)
            </a>
          </Button>
          <DialogueImportActivites />
          <Button onClick={() => setDemandeGroupe({ mode: 'creation', parent: null, structureId: structureFiltre === 'toutes' ? null : structureFiltre })}>
            <FolderTree /> Nouveau groupe d’activités
          </Button>
        </div>
      </header>

      <section aria-label="Synthèse des activités" className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {cartes.map(({ icone: Icone, valeur, libelle, ton }) => (
          <button
            key={libelle}
            type="button"
            onClick={() => libelle === 'En retard' && setRetardSeul((v) => !v)}
            className={cn(
              'flex items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-left shadow-[var(--elevation-1)] transition-all',
              libelle === 'En retard' && 'hover:border-red-500/40',
              libelle === 'En retard' && retardSeul && 'border-red-500/50 ring-2 ring-red-500/20',
              libelle !== 'En retard' && 'cursor-default',
            )}
          >
            <Icone className={cn('size-5 shrink-0', ton)} />
            <span>
              <span className="block text-xl font-semibold tabular-nums leading-none">{valeur}</span>
              <span className="text-xs text-muted-foreground">{libelle}</span>
            </span>
          </button>
        ))}
      </section>

      <div role="tablist" aria-label="Affichage des activités" className="mb-3 flex gap-1 overflow-x-auto border-b">
        {VUES.map(({ cle, libelle, icone: Icone }) => (
          <button
            key={cle}
            type="button"
            role="tab"
            aria-selected={vue === cle}
            onClick={() => changerVue(cle)}
            className={cn(
              'flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm transition-colors',
              vue === cle ? 'border-primary font-medium' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <Icone className="size-4" /> {libelle}
          </button>
        ))}
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-2 shadow-[var(--elevation-1)]">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Code, nom, objectif, responsable…"
            className="border-0 bg-transparent pl-8 shadow-none"
            aria-label="Rechercher une activité"
          />
        </div>
        {structures.length > 1 && (
          <Select
            value={structureFiltre}
            onValueChange={(v) => {
              setStructureFiltre(v);
              setResponsableFiltre('tous');
            }}
          >
            <SelectTrigger className="w-44" aria-label="Structure">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="toutes">Toutes les structures</SelectItem>
              {structures.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.sigle || s.nom}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {personnes.length > 1 && (
          <Select value={responsableFiltre} onValueChange={setResponsableFiltre}>
            <SelectTrigger className="w-44" aria-label="Responsable">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="tous">Tous les responsables</SelectItem>
              {personnes
                .filter((p) => structureFiltre === 'toutes' || p.structureId === structureFiltre)
                .map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.nom}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
        <Select value={statutFiltre} onValueChange={setStatutFiltre}>
          <SelectTrigger className="w-40" aria-label="Statut">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="tous">Tous les statuts</SelectItem>
            {STATUTS.map((s) => (
              <SelectItem key={s} value={s}>
                {STATUT[s].libelle}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={prioriteFiltre} onValueChange={setPrioriteFiltre}>
          <SelectTrigger className="w-40" aria-label="Priorité">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="toutes">Toutes priorités</SelectItem>
            {PRIORITES.map((p) => (
              <SelectItem key={p} value={p}>
                {PRIORITE[p].libelle}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {filtreActif && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setRecherche('');
              setStatutFiltre('tous');
              setPrioriteFiltre('toutes');
              setResponsableFiltre('tous');
              setRetardSeul(false);
            }}
          >
            Effacer les filtres
          </Button>
        )}
      </div>

      {groupes.length === 0 ? (
        <div className="rounded-3xl border border-dashed bg-card/60 p-10 text-center">
          <FolderTree className="mx-auto size-10 text-primary" />
          <h2 className="mt-3 text-lg font-semibold">Commencez par un groupe d’activités</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            Un groupe porte le titre (par exemple « Plan de travail annuel 2026 ») et le préfixe des codes. Vous y
            rangerez des activités, directement ou dans des axes.
          </p>
          <Button className="mt-4" onClick={() => setDemandeGroupe({ mode: 'creation', parent: null, structureId: null })}>
            <FolderTree /> Créer le premier groupe
          </Button>
        </div>
      ) : vue === 'tableau' ? (
        <VueKanban
          activites={activitesVisibles}
          aujourdhui={aujourdhui}
          enCours={enCours}
          ouvrir={ouvrirFiche}
          deplacer={(a, statut) => mettreAJour(a, { statut })}
        />
      ) : vue === 'calendrier' ? (
        <VueMois activites={activitesVisibles} aujourdhui={aujourdhui} ouvrir={ouvrirFiche} />
      ) : vue === 'planning' && activitesVisibles.some((a) => a.statut !== 'ANNULEE') ? (
        <VuePlanning activites={activitesVisibles} groupes={groupes} aujourdhui={aujourdhui} ouvrir={ouvrirFiche} />
      ) : vue === 'statistiques' ? (
        <VueStatistiques
          activites={activitesVisibles}
          groupes={groupes}
          structures={structures}
          aujourdhui={aujourdhui}
          ouvrir={ouvrirFiche}
        />
      ) : racines.length === 0 || vue === 'planning' ? (
        <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          Aucune activité ne correspond aux filtres.
        </p>
      ) : (
        <div className="space-y-4">
          {racines.map((g) => (
            <Groupe key={g.id} g={g} niveau={0} />
          ))}
        </div>
      )}

      <FormulaireGroupe demande={demandeGroupe} fermer={() => setDemandeGroupe(null)} structures={structures} />
      <FormulaireActivite
        demande={demandeActivite}
        fermer={() => setDemandeActivite(null)}
        groupes={groupes}
        activites={activites}
        personnes={personnes}
        aujourdhui={aujourdhui}
      />
      <FicheActivite
        activite={fiche}
        aujourdhui={aujourdhui}
        fermer={() => ouvrirFiche(null)}
        modifier={(a) => {
          setFicheId(null);
          setDemandeActivite({ mode: 'edition', activite: a });
        }}
      />
    </div>
  );
}
