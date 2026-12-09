import { redirect } from 'next/navigation';

import { prisma } from '@/lib/prisma';

/**
 * Ce qu'un compte suit, d'après les cases « Peut suivre » de son compte.
 * Le super administrateur suit tout ; les autres ne voient que ce qui est coché.
 */

export type SuiviActeur = { role: string; suivi?: { publications: boolean; indicateurs: boolean; activites: boolean } };

const TOUT = { publications: true, indicateurs: true, activites: true };

export function suiviDe(acteur: SuiviActeur) {
  return acteur.role === 'SUPER_ADMIN' ? TOUT : (acteur.suivi ?? TOUT);
}

/** Suit au moins les publications ou les indicateurs (catalogue et calendrier). */
export function suitCatalogue(acteur: SuiviActeur): boolean {
  const s = suiviDe(acteur);
  return s.publications || s.indicateurs;
}

/** Types de lignes du calendrier que le compte suit. */
export function typesSuivis(acteur: SuiviActeur): ('PUBLICATION' | 'INDICATEUR')[] {
  const s = suiviDe(acteur);
  return [...(s.publications ? (['PUBLICATION'] as const) : []), ...(s.indicateurs ? (['INDICATEUR'] as const) : [])];
}

/** Clause Prisma qui restreint des lignes du calendrier aux types suivis (vide s'il suit les deux). */
export function filtreTypesLignes(acteur: SuiviActeur): { elementType?: { in: ('PUBLICATION' | 'INDICATEUR')[] } } {
  const types = typesSuivis(acteur);
  return types.length === 2 ? {} : { elementType: { in: types } };
}

/** Pour les écrans du catalogue et du calendrier : renvoie ailleurs un compte qui ne les suit pas. */
export function exigerSuiviCatalogue(acteur: SuiviActeur): void {
  if (!suitCatalogue(acteur)) {
    redirect(suiviDe(acteur).activites ? '/activites' : '/tableau-de-bord');
  }
}

/** Pour les routes qui lisent la session sans passer par exigerActeur (exports). */
export async function chargerSuivi(utilisateurId: string, role: string): Promise<SuiviActeur> {
  if (role === 'SUPER_ADMIN') return { role, suivi: TOUT };
  const compte = await prisma.utilisateur.findUnique({
    where: { id: utilisateurId },
    select: { suitPublications: true, suitIndicateurs: true, suitActivites: true },
  });
  return {
    role,
    suivi: compte
      ? { publications: compte.suitPublications, indicateurs: compte.suitIndicateurs, activites: compte.suitActivites }
      : { publications: false, indicateurs: false, activites: false },
  };
}
