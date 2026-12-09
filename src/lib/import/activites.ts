import { codeActivite, codeGroupe, normaliserPrefixe, suggererPrefixe } from '@/lib/activites/codes';
import {
  LIBELLE_TYPE_ACTIVITE,
  LIBELLE_TYPE_LIVRABLE,
  PRIORITE,
  PRIORITES,
  TYPES_ACTIVITE,
  TYPES_LIVRABLE,
  type Priorite,
  type TypeActivite,
  type TypeLivrable,
} from '@/lib/activites/referentiel';
import { analyserGrille, normaliserEntete, type ColonneAttendue, type ErreurLigne } from './analyse';

/**
 * Import des activités depuis Excel : une ligne par activité.
 *
 * Le groupe (obligatoire) et les axes sont désignés par leur titre ; ceux qui
 * n'existent pas encore sont créés, les autres réutilisés. Les codes sont
 * calculés comme à l'écran. L'import est « tout ou rien » : une seule erreur
 * bloque le fichier entier, pour ne jamais laisser un plan à moitié chargé.
 */

export const COLONNES_ACTIVITES: ColonneAttendue[] = [
  { cle: 'structure', entetes: ['Structure (sigle)', 'Structure', 'Sigle'], obligatoire: false },
  { cle: 'groupe', entetes: ['Groupe', "Groupe d'activités", 'Titre du groupe'], obligatoire: true },
  { cle: 'prefixe', entetes: ['Préfixe du code', 'Préfixe'], obligatoire: false },
  { cle: 'axe', entetes: ['Axe'], obligatoire: false },
  { cle: 'sousAxe', entetes: ['Sous-axe', 'Sous axe'], obligatoire: false },
  { cle: 'nom', entetes: ["Nom de l'activité", 'Activité', 'Nom'], obligatoire: true },
  { cle: 'objectif', entetes: ['Objectif'], obligatoire: false },
  { cle: 'description', entetes: ['Description'], obligatoire: false },
  { cle: 'type', entetes: ["Type d'activité", 'Type'], obligatoire: true },
  { cle: 'typePrecision', entetes: ['Précision si Autre', 'Précision du type'], obligatoire: false },
  { cle: 'priorite', entetes: ['Priorité'], obligatoire: false },
  { cle: 'dateDebut', entetes: ['Date de début', 'Début'], obligatoire: true },
  { cle: 'dateFin', entetes: ['Date de fin', 'Fin'], obligatoire: true },
  { cle: 'dateLivrable', entetes: ['Date du livrable', 'Livrable attendu le'], obligatoire: true },
  { cle: 'responsables', entetes: ['Responsables (e-mails)', 'Responsables'], obligatoire: false },
  { cle: 'livrableTitre', entetes: ['Livrable : titre', 'Titre du livrable'], obligatoire: false },
  { cle: 'livrableType', entetes: ['Livrable : type', 'Type de livrable'], obligatoire: false },
  { cle: 'commentaire', entetes: ['Autres informations', 'Commentaire'], obligatoire: false },
];

export type LigneActiviteImportee = {
  ligne: number;
  structureId: string;
  structureSigle: string;
  groupe: string;
  prefixe: string | null;
  /** Axes du plus haut au plus bas niveau (« Sous-axe » accepte « A > B »). */
  axes: string[];
  nom: string;
  objectif: string | null;
  description: string | null;
  type: TypeActivite;
  typePrecision: string | null;
  priorite: Priorite;
  dateDebut: string;
  dateFin: string;
  dateLivrable: string;
  responsableIds: string[];
  livrable: { titre: string; type: TypeLivrable } | null;
  commentaire: string | null;
};

export type ContexteImportActivites = {
  /** Structures où le compte peut importer. */
  structures: { id: string; sigle: string; nom: string }[];
  /** Comptes pouvant être responsables : points focaux qui suivent les activités. */
  responsables: { id: string; email: string; structureId: string }[];
};

const MAX_LIGNES = 2000;

function cle(valeur: string): string {
  return normaliserEntete(valeur);
}

/** Reconnaît une valeur de liste par son libellé ou son code, sans tenir compte des accents. */
function reconnaitre<T extends string>(saisie: string, valeurs: readonly T[], libelle: (v: T) => string): T | null {
  const s = cle(saisie);
  if (!s) return null;
  return valeurs.find((v) => cle(v) === s || cle(libelle(v)) === s) ?? null;
}

/**
 * Date d'une cellule : date Excel (lue en ISO), JJ/MM/AAAA, AAAA-MM-JJ ou
 * numéro de série Excel. Rend AAAA-MM-JJ, ou null si illisible.
 */
export function lireDate(valeur: string): string | null {
  const v = valeur.trim();
  if (!v) return null;

  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return valide(Number(m[1]), Number(m[2]), Number(m[3]));

  m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return valide(Number(m[3]), Number(m[2]), Number(m[1]));

  if (/^\d{5}(\.\d+)?$/.test(v)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 86_400_000);
    return date.toISOString().slice(0, 10);
  }

  return null;
}

function valide(annee: number, mois: number, jour: number): string | null {
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  if (date.getUTCFullYear() !== annee || date.getUTCMonth() !== mois - 1 || date.getUTCDate() !== jour) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

export type RapportImportActivites = {
  aCreer: LigneActiviteImportee[];
  erreurs: ErreurLigne[];
  colonnesManquantes: string[];
  lignesIgnorees: number;
};

export function analyserImportActivites(
  grille: readonly (readonly unknown[])[],
  contexte: ContexteImportActivites,
): RapportImportActivites {
  const structureUnique = contexte.structures.length === 1 ? contexte.structures[0] : null;
  const parSigle = new Map(contexte.structures.map((s) => [cle(s.sigle), s]));
  const parNom = new Map(contexte.structures.map((s) => [cle(s.nom), s]));
  const parEmail = new Map(contexte.responsables.map((r) => [r.email.toLowerCase(), r]));

  const resultat = analyserGrille<LigneActiviteImportee>(grille, COLONNES_ACTIVITES, (v, ligne) => {
    const erreurs: Omit<ErreurLigne, 'ligne'>[] = [];
    const erreur = (colonne: string, message: string) => erreurs.push({ colonne, message });

    // Structure
    let structure = structureUnique;
    if (v.structure) {
      structure = parSigle.get(cle(v.structure)) ?? parNom.get(cle(v.structure)) ?? null;
      if (!structure) erreur('Structure (sigle)', `« ${v.structure} » n’est pas une structure de votre périmètre.`);
    } else if (!structure) {
      erreur('Structure (sigle)', 'Indiquez le sigle de la structure.');
    }

    if (!v.groupe) erreur('Groupe', 'Le groupe est obligatoire.');
    if (v.nom.length < 2) erreur("Nom de l'activité", 'Le nom de l’activité est obligatoire.');

    const type = reconnaitre(v.type, TYPES_ACTIVITE, (t) => LIBELLE_TYPE_ACTIVITE[t]);
    if (!type) erreur("Type d'activité", v.type ? `Type inconnu : « ${v.type} ». Choisissez dans la liste.` : 'Le type est obligatoire.');
    if (type === 'AUTRE' && v.typePrecision.length < 2) erreur('Précision si Autre', 'Précisez le type quand vous choisissez « Autre ».');

    const priorite = v.priorite ? reconnaitre(v.priorite, PRIORITES, (p) => PRIORITE[p].libelle) : 'NORMALE';
    if (!priorite) erreur('Priorité', `Priorité inconnue : « ${v.priorite} » (Basse, Normale, Haute ou Critique).`);

    const dateDebut = lireDate(v.dateDebut);
    const dateFin = lireDate(v.dateFin);
    const dateLivrable = lireDate(v.dateLivrable);
    if (!dateDebut) erreur('Date de début', v.dateDebut ? `Date illisible : « ${v.dateDebut} » (JJ/MM/AAAA).` : 'Obligatoire.');
    if (!dateFin) erreur('Date de fin', v.dateFin ? `Date illisible : « ${v.dateFin} » (JJ/MM/AAAA).` : 'Obligatoire.');
    if (!dateLivrable) erreur('Date du livrable', v.dateLivrable ? `Date illisible : « ${v.dateLivrable} » (JJ/MM/AAAA).` : 'Obligatoire.');
    if (dateDebut && dateFin && dateFin < dateDebut) erreur('Date de fin', 'La date de fin précède la date de début.');
    if (dateDebut && dateLivrable && dateLivrable < dateDebut) erreur('Date du livrable', 'La date du livrable précède la date de début.');

    // Responsables : e-mails séparés par ; , ou retour à la ligne.
    const responsableIds: string[] = [];
    for (const email of v.responsables.split(/[;,\n]+/).map((e) => e.trim().toLowerCase()).filter(Boolean)) {
      const compte = parEmail.get(email);
      if (!compte) {
        erreur('Responsables (e-mails)', `« ${email} » ne suit pas les activités ou n’a pas de compte point focal.`);
      } else if (structure && compte.structureId !== structure.id) {
        erreur('Responsables (e-mails)', `« ${email} » n’est pas membre de la structure ${structure.sigle}.`);
      } else if (!responsableIds.includes(compte.id)) {
        responsableIds.push(compte.id);
      }
    }

    let livrable: LigneActiviteImportee['livrable'] = null;
    if (v.livrableTitre || v.livrableType) {
      const typeLivrable = v.livrableType
        ? reconnaitre(v.livrableType, TYPES_LIVRABLE, (t) => LIBELLE_TYPE_LIVRABLE[t].libelle)
        : 'DOCUMENT';
      if (!typeLivrable) erreur('Livrable : type', `Type de livrable inconnu : « ${v.livrableType} » (Document, Lien ou Valeur).`);
      else livrable = { titre: v.livrableTitre || `Livrable — ${v.nom}`, type: typeLivrable };
    }

    if (erreurs.length > 0 || !structure || !type || !priorite || !dateDebut || !dateFin || !dateLivrable) {
      return { ok: false, erreurs };
    }

    const axes = [v.axe, ...v.sousAxe.split('>')].map((a) => a.trim()).filter(Boolean);

    return {
      ok: true,
      valeur: {
        ligne,
        structureId: structure.id,
        structureSigle: structure.sigle,
        groupe: v.groupe,
        prefixe: v.prefixe ? normaliserPrefixe(v.prefixe) || null : null,
        axes,
        nom: v.nom.slice(0, 250),
        objectif: v.objectif || null,
        description: v.description || null,
        type,
        typePrecision: type === 'AUTRE' ? v.typePrecision.slice(0, 150) : null,
        priorite,
        dateDebut,
        dateFin,
        dateLivrable,
        responsableIds,
        livrable,
        commentaire: v.commentaire || null,
      },
    };
  });

  const erreurs = [...resultat.erreurs];

  if (resultat.valides.length + erreurs.length > MAX_LIGNES) {
    erreurs.push({ ligne: 1, message: `Le fichier dépasse ${MAX_LIGNES} activités : découpez-le en plusieurs imports.` });
  }

  // Un même nouveau groupe ne peut pas recevoir deux préfixes différents.
  const prefixes = new Map<string, { prefixe: string; ligne: number }>();
  for (const l of resultat.valides) {
    if (!l.prefixe) continue;
    const k = `${l.structureId}|${cle(l.groupe)}`;
    const deja = prefixes.get(k);
    if (deja && deja.prefixe !== l.prefixe) {
      erreurs.push({
        ligne: l.ligne,
        colonne: 'Préfixe du code',
        message: `Le groupe « ${l.groupe} » a déjà le préfixe ${deja.prefixe} (ligne ${deja.ligne}).`,
      });
    } else if (!deja) {
      prefixes.set(k, { prefixe: l.prefixe, ligne: l.ligne });
    }
  }

  return {
    aCreer: resultat.valides,
    erreurs: erreurs.sort((a, b) => a.ligne - b.ligne),
    colonnesManquantes: resultat.colonnesManquantes,
    lignesIgnorees: resultat.lignesIgnorees,
  };
}

// ------------------------------------------------------------------ plan

export type GroupeExistant = {
  id: string;
  parentId: string | null;
  structureId: string;
  titre: string;
  numero: number;
  prefixeCode: string | null;
};

export type PlanImport = {
  /** Groupes à créer, dans l'ordre (un parent avant ses enfants). `id` provisoire. */
  groupesACreer: (GroupeExistant & { provisoire: true })[];
  activites: (LigneActiviteImportee & { groupeId: string; numero: number; code: string })[];
  groupesReutilises: number;
};

/**
 * Range chaque ligne dans son groupe et ses axes, en réutilisant ce qui existe
 * (même titre, sans tenir compte des majuscules ni des accents) et en créant le
 * reste. Rend aussi le code que chaque activité recevra.
 */
export function planifierImport(
  lignes: readonly LigneActiviteImportee[],
  existants: readonly GroupeExistant[],
  numerosMax: ReadonlyMap<string, number>,
): PlanImport {
  const tous: GroupeExistant[] = [...existants];
  const crees: PlanImport['groupesACreer'] = [];
  const reutilises = new Set<string>();
  const numeros = new Map(numerosMax);
  let compteur = 0;

  const trouverOuCreer = (structureId: string, parentId: string | null, titre: string, prefixe: string | null) => {
    const existant = tous.find(
      (g) => g.structureId === structureId && g.parentId === parentId && cle(g.titre) === cle(titre),
    );
    if (existant) {
      if (!existant.id.startsWith('nouveau-')) reutilises.add(existant.id);
      return existant;
    }
    const freres = tous.filter((g) => g.structureId === structureId && g.parentId === parentId);
    const nouveau = {
      id: `nouveau-${++compteur}`,
      parentId,
      structureId,
      titre: titre.slice(0, 200),
      numero: Math.max(0, ...freres.map((g) => g.numero)) + 1,
      prefixeCode: parentId ? null : prefixe || suggererPrefixe(titre),
      provisoire: true as const,
    };
    tous.push(nouveau);
    crees.push(nouveau);
    return nouveau;
  };

  const activites: PlanImport['activites'] = [];

  for (const l of lignes) {
    let groupe = trouverOuCreer(l.structureId, null, l.groupe, l.prefixe);
    for (const axe of l.axes) {
      groupe = trouverOuCreer(l.structureId, groupe.id, axe, null);
    }
    const numero = (numeros.get(groupe.id) ?? 0) + 1;
    numeros.set(groupe.id, numero);
    activites.push({ ...l, groupeId: groupe.id, numero, code: '' });
  }

  const parId = new Map(tous.map((g) => [g.id, g]));
  for (const a of activites) {
    a.code = codeActivite(codeGroupe(parId.get(a.groupeId)!, parId), a.numero);
  }

  return { groupesACreer: crees, activites, groupesReutilises: reutilises.size };
}
