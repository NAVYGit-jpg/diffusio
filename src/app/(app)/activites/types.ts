/** Données sérialisées passées de la page serveur aux composants clients. */

export type LivrableVue = {
  id: string;
  titre: string;
  description: string | null;
  type: 'DOCUMENT' | 'LIEN' | 'VALEUR';
  datePrevue: string;
  dateLivraison: string | null;
  lien: string | null;
  valeur: string | null;
  unite: string | null;
  nomFichier: string | null;
  aFichier: boolean;
};

export type ActiviteVue = {
  id: string;
  code: string;
  numero: number;
  groupeId: string;
  structureId: string;
  nom: string;
  objectif: string | null;
  description: string | null;
  type: string;
  typePrecision: string | null;
  priorite: 'BASSE' | 'NORMALE' | 'HAUTE' | 'CRITIQUE';
  statut: 'NON_DEMARREE' | 'EN_COURS' | 'SUSPENDUE' | 'TERMINEE' | 'ANNULEE';
  avancement: number;
  dateDebut: string;
  dateFin: string;
  dateLivrable: string;
  responsableIds: string[];
  /** Noms des responsables, séparés par des virgules (null s'il n'y en a pas). */
  responsable: string | null;
  commentaire: string | null;
  enRetard: boolean;
  livrables: LivrableVue[];
};

export type GroupeVue = {
  id: string;
  code: string;
  parentId: string | null;
  structureId: string;
  titre: string;
  description: string | null;
  prefixeCode: string | null;
  numero: number;
};

export type StructureVue = { id: string; nom: string; sigle: string };

/** Membre d'une structure qui suit les activités : seul responsable possible. */
export type PersonneVue = { id: string; nom: string; fonction: string | null; structureId: string };
