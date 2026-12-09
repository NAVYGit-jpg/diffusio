/**
 * État dérivé d'une activité : retard et progression. Le retard n'est jamais
 * stocké, il se déduit des dates, comme pour le calendrier de diffusion.
 */

export type LivrablePourEtat = { datePrevue: Date; dateLivraison: Date | null };

export type ActivitePourEtat = {
  statut: string;
  dateFin: Date;
  livrables: LivrablePourEtat[];
};

function debutDuJour(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function estClose(statut: string): boolean {
  return statut === 'TERMINEE' || statut === 'ANNULEE';
}

/** Un livrable attendu dont la date prévue est passée, sans livraison. */
export function livrableEnRetard(livrable: LivrablePourEtat, aujourdhui: Date): boolean {
  return livrable.dateLivraison === null && debutDuJour(livrable.datePrevue) < debutDuJour(aujourdhui);
}

/**
 * En retard : non close, et soit la date de fin est passée, soit un livrable
 * attendu n'a pas été remis à sa date.
 */
export function activiteEnRetard(activite: ActivitePourEtat, aujourdhui: Date): boolean {
  if (estClose(activite.statut)) {
    return false;
  }

  return (
    debutDuJour(activite.dateFin) < debutDuJour(aujourdhui) ||
    activite.livrables.some((livrable) => livrableEnRetard(livrable, aujourdhui))
  );
}

/** Part des livrables remis, de 0 à 100 (null sans livrable). */
export function tauxLivraison(livrables: LivrablePourEtat[]): number | null {
  if (livrables.length === 0) {
    return null;
  }

  return Math.round((livrables.filter((l) => l.dateLivraison !== null).length / livrables.length) * 100);
}

/** Nombre de jours entre deux dates, au jour près (positif si `jusqua` est après). */
export function ecartJours(depuis: Date, jusqua: Date): number {
  return Math.round((debutDuJour(jusqua) - debutDuJour(depuis)) / 86_400_000);
}
