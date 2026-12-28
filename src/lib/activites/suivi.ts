/**
 * Suivi des activités : avancement attendu, santé et statistiques.
 *
 * Fonctions pures sur des dates AAAA-MM-JJ, partagées par l'écran Activités,
 * le tableau de bord et l'export.
 */

const JOUR = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export const ajouterJours = (iso: string, n: number) => new Date(ms(iso) + n * JOUR).toISOString().slice(0, 10);
export const joursEntre = (de: string, a: string) => Math.round((ms(a) - ms(de)) / JOUR);

export type ActiviteSuivie = {
  statut: string;
  avancement: number;
  dateDebut: string;
  dateFin: string;
  livrables: { datePrevue: string; dateLivraison: string | null }[];
};

// ------------------------------------------------------------ règles de saisie

/**
 * Accorde statut et avancement après une mise à jour : une activité à 40 % ne
 * peut pas rester « non démarrée », ni une activité rouverte « terminée ».
 * Atteindre 100 % ne termine l'activité que si tous ses livrables sont remis.
 */
export function accorderSuivi(
  avant: { statut: string; avancement: number },
  demande: { statut?: string; avancement?: number },
  livrablesRestants: number,
): { statut: string; avancement: number } {
  let statut = demande.statut ?? avant.statut;
  let avancement = Math.min(100, Math.max(0, Math.round(demande.avancement ?? avant.avancement)));
  const statutChoisi = demande.statut !== undefined && demande.statut !== avant.statut;

  if (statutChoisi) {
    if (statut === 'TERMINEE') avancement = 100;
    if (statut === 'NON_DEMARREE') avancement = 0;
    return { statut, avancement };
  }

  if (demande.avancement !== undefined && statut !== 'SUSPENDUE' && statut !== 'ANNULEE') {
    if (avancement === 100) statut = livrablesRestants === 0 ? 'TERMINEE' : 'EN_COURS';
    else if (avancement > 0) statut = 'EN_COURS';
    else if (statut === 'TERMINEE') statut = 'NON_DEMARREE';
  }

  return { statut, avancement };
}

// ------------------------------------------------------------------- santé

/** Part de la durée écoulée, de 0 à 100 : ce que l'avancement devrait être. */
export function avancementAttendu(dateDebut: string, dateFin: string, aujourdhui: string): number {
  if (aujourdhui < dateDebut) return 0;
  if (aujourdhui >= dateFin) return 100;
  return Math.round(((joursEntre(dateDebut, aujourdhui) + 1) / (joursEntre(dateDebut, dateFin) + 1)) * 100);
}

export const SANTES = ['RETARD', 'A_SURVEILLER', 'DANS_LES_TEMPS', 'A_VENIR', 'SUSPENDUE', 'TERMINEE', 'ANNULEE'] as const;
export type Sante = (typeof SANTES)[number];

export const SANTE: Record<Sante, { libelle: string; couleur: string; classe: string }> = {
  RETARD: { libelle: 'En retard', couleur: '#ef4444', classe: 'bg-red-500/12 text-red-700 dark:text-red-300' },
  A_SURVEILLER: { libelle: 'À surveiller', couleur: '#f59e0b', classe: 'bg-amber-500/12 text-amber-700 dark:text-amber-300' },
  DANS_LES_TEMPS: { libelle: 'Dans les temps', couleur: '#0ea5e9', classe: 'bg-sky-500/12 text-sky-700 dark:text-sky-300' },
  A_VENIR: { libelle: 'À venir', couleur: '#94a3b8', classe: 'bg-muted text-muted-foreground' },
  SUSPENDUE: { libelle: 'Suspendue', couleur: '#8b5cf6', classe: 'bg-violet-500/12 text-violet-700 dark:text-violet-300' },
  TERMINEE: { libelle: 'Terminée', couleur: '#10b981', classe: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' },
  ANNULEE: { libelle: 'Annulée', couleur: '#a1a1aa', classe: 'bg-zinc-500/10 text-zinc-500' },
};

/** Écart toléré entre l'avancement réel et l'avancement attendu, en points. */
export const TOLERANCE = 15;

export function santeActivite(a: ActiviteSuivie, aujourdhui: string): Sante {
  if (a.statut === 'TERMINEE' || a.statut === 'ANNULEE') return a.statut;
  if (a.dateFin < aujourdhui || a.livrables.some((l) => !l.dateLivraison && l.datePrevue < aujourdhui)) return 'RETARD';
  if (a.statut === 'SUSPENDUE') return 'SUSPENDUE';
  if (aujourdhui < a.dateDebut && a.avancement === 0) return 'A_VENIR';
  return a.avancement < avancementAttendu(a.dateDebut, a.dateFin, aujourdhui) - TOLERANCE ? 'A_SURVEILLER' : 'DANS_LES_TEMPS';
}

// ------------------------------------------------------------- statistiques

const moyenne = (valeurs: number[]) =>
  valeurs.length ? Math.round(valeurs.reduce((s, v) => s + v, 0) / valeurs.length) : null;
const part = (n: number, total: number) => (total ? Math.round((n / total) * 100) : null);

/** Synthèse d'un ensemble d'activités. Les annulées ne comptent dans aucun taux. */
export function statistiquesSuivi(activites: readonly ActiviteSuivie[], aujourdhui: string) {
  const retenues = activites.filter((a) => a.statut !== 'ANNULEE');
  const sante = Object.fromEntries(SANTES.map((s) => [s, 0])) as Record<Sante, number>;
  for (const a of activites) sante[santeActivite(a, aujourdhui)] += 1;

  const livrables = retenues.flatMap((a) => a.livrables);
  const remis = livrables.filter((l) => l.dateLivraison);

  return {
    total: retenues.length,
    sante,
    avancementMoyen: moyenne(retenues.map((a) => a.avancement)),
    avancementAttendu: moyenne(retenues.map((a) => avancementAttendu(a.dateDebut, a.dateFin, aujourdhui))),
    terminees: sante.TERMINEE,
    tauxRealisation: part(sante.TERMINEE, retenues.length),
    livrables: livrables.length,
    livrablesRemis: remis.length,
    /** Parmi les livrables remis, ceux qui l'ont été à la date prévue ou avant. */
    remisATemps: part(remis.filter((l) => l.dateLivraison! <= l.datePrevue).length, remis.length),
  };
}

/** Livrables prévus et remis pour chaque mois d'une année. */
export function livrablesParMois(activites: readonly ActiviteSuivie[], annee: number) {
  const mois = Array.from({ length: 12 }, () => ({ prevus: 0, remis: 0 }));
  for (const l of activites.filter((a) => a.statut !== 'ANNULEE').flatMap((a) => a.livrables)) {
    if (l.datePrevue.startsWith(`${annee}-`)) mois[Number(l.datePrevue.slice(5, 7)) - 1].prevus += 1;
    if (l.dateLivraison?.startsWith(`${annee}-`)) mois[Number(l.dateLivraison.slice(5, 7)) - 1].remis += 1;
  }
  return mois;
}

// -------------------------------------------------------------- calendrier

/** Les semaines (lundis) qui couvrent un mois AAAA-MM. */
export function semainesDuMois(mois: string): string[] {
  const premier = `${mois}-01`;
  const dernier = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const decalage = (new Date(ms(premier)).getUTCDay() + 6) % 7;
  const lundis: string[] = [];
  for (let l = ajouterJours(premier, -decalage); l <= dernier; l = ajouterJours(l, 7)) lundis.push(l);
  return lundis;
}

export type Segment<T> = { element: T; colonne: number; duree: number; ligne: number; debute: boolean; finit: boolean };

/**
 * Place des périodes sur une semaine, sans chevauchement. Les éléments
 * `prioritaire` (les échéances) passent d'abord, donc en haut.
 */
export function placerSemaine<T extends { debut: string; fin: string; prioritaire?: boolean }>(elements: readonly T[], lundi: string): Segment<T>[] {
  const dimanche = ajouterJours(lundi, 6);
  const occupation: boolean[][] = [];

  return elements
    .filter((e) => e.debut <= dimanche && e.fin >= lundi)
    .sort(
      (a, b) =>
        Number(b.prioritaire ?? false) - Number(a.prioritaire ?? false) ||
        a.debut.localeCompare(b.debut) ||
        b.fin.localeCompare(a.fin),
    )
    .map((element) => {
      const colonne = Math.max(0, joursEntre(lundi, element.debut));
      const derniere = Math.min(6, joursEntre(lundi, element.fin));
      let ligne = occupation.findIndex((jours) => !jours.slice(colonne, derniere + 1).includes(true));
      if (ligne === -1) ligne = occupation.push(Array(7).fill(false)) - 1;
      occupation[ligne].fill(true, colonne, derniere + 1);
      return {
        element,
        colonne,
        duree: derniere - colonne + 1,
        ligne,
        debute: element.debut >= lundi,
        finit: element.fin <= dimanche,
      };
    });
}
