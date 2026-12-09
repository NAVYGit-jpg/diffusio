/**
 * Listes de référence des activités : libellés et teintes des listes
 * déroulantes. Sans dépendance serveur, partagé par les écrans et les e-mails.
 */

export const TYPES_ACTIVITE = [
  'ENQUETE',
  'COLLECTE',
  'TRAITEMENT',
  'ANALYSE',
  'PRODUCTION',
  'DIFFUSION',
  'FORMATION',
  'ATELIER',
  'REUNION',
  'MISSION',
  'ETUDE',
  'ADMINISTRATIF',
  'AUTRE',
] as const;
export type TypeActivite = (typeof TYPES_ACTIVITE)[number];

export const LIBELLE_TYPE_ACTIVITE: Record<TypeActivite, string> = {
  ENQUETE: 'Enquête',
  COLLECTE: 'Collecte de données',
  TRAITEMENT: 'Traitement et apurement',
  ANALYSE: 'Analyse',
  PRODUCTION: 'Production statistique',
  DIFFUSION: 'Diffusion et communication',
  FORMATION: 'Formation',
  ATELIER: 'Atelier / séminaire',
  REUNION: 'Réunion',
  MISSION: 'Mission',
  ETUDE: 'Étude',
  ADMINISTRATIF: 'Tâche administrative',
  AUTRE: 'Autre',
};

export const PRIORITES = ['BASSE', 'NORMALE', 'HAUTE', 'CRITIQUE'] as const;
export type Priorite = (typeof PRIORITES)[number];

export const PRIORITE: Record<Priorite, { libelle: string; classe: string; point: string }> = {
  BASSE: { libelle: 'Basse', classe: 'bg-slate-500/10 text-slate-600 dark:text-slate-300', point: 'bg-slate-400' },
  NORMALE: { libelle: 'Normale', classe: 'bg-sky-500/10 text-sky-700 dark:text-sky-300', point: 'bg-sky-500' },
  HAUTE: { libelle: 'Haute', classe: 'bg-amber-500/12 text-amber-700 dark:text-amber-300', point: 'bg-amber-500' },
  CRITIQUE: { libelle: 'Critique', classe: 'bg-red-500/12 text-red-700 dark:text-red-300', point: 'bg-red-500' },
};

export const STATUTS = ['NON_DEMARREE', 'EN_COURS', 'SUSPENDUE', 'TERMINEE', 'ANNULEE'] as const;
export type Statut = (typeof STATUTS)[number];

export const STATUT: Record<Statut, { libelle: string; classe: string }> = {
  NON_DEMARREE: { libelle: 'Non démarrée', classe: 'bg-muted text-muted-foreground' },
  EN_COURS: { libelle: 'En cours', classe: 'bg-sky-500/12 text-sky-700 dark:text-sky-300' },
  SUSPENDUE: { libelle: 'Suspendue', classe: 'bg-violet-500/12 text-violet-700 dark:text-violet-300' },
  TERMINEE: { libelle: 'Terminée', classe: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' },
  ANNULEE: { libelle: 'Annulée', classe: 'bg-zinc-500/10 text-zinc-500 line-through' },
};

export const TYPES_LIVRABLE = ['DOCUMENT', 'LIEN', 'VALEUR'] as const;
export type TypeLivrable = (typeof TYPES_LIVRABLE)[number];

export const LIBELLE_TYPE_LIVRABLE: Record<TypeLivrable, { libelle: string; aide: string }> = {
  DOCUMENT: { libelle: 'Document', aide: 'Un fichier déposé (PDF, Word, Excel…)' },
  LIEN: { libelle: 'Lien', aide: 'Une adresse web (page publiée, dossier partagé…)' },
  VALEUR: { libelle: 'Valeur', aide: 'Un chiffre ou un résultat saisi' },
};
