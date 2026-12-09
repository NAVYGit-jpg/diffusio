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
  priorite: 'BASSE' | 'NORMALE' | 'HAUTE' | 'CRITIQUE';
  statut: 'NON_DEMARREE' | 'EN_COURS' | 'SUSPENDUE' | 'TERMINEE' | 'ANNULEE';
  avancement: number;
  dateDebut: string;
  dateFin: string;
  dateLivrable: string;
  responsableId: string | null;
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

export type PersonneVue = { id: string; nom: string; structureIds: string[] };
