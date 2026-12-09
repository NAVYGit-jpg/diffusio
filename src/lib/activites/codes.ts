/**
 * Codes des activités, toujours calculés, jamais saisis.
 *
 * Le groupe racine porte un préfixe choisi une fois (ex. « PTA »). Chaque
 * sous-groupe (axe) prend le numéro de son rang : « PTA.1 », « PTA.1.2 ».
 * Chaque activité ajoute son propre numéro sur deux chiffres : « PTA.1-03 ».
 * Changer le préfixe change donc tous les codes du groupe d'un seul geste.
 */

export type GroupePourCode = {
  id: string;
  parentId: string | null;
  numero: number;
  prefixeCode: string | null;
};

/** Préfixe proposé à partir du titre : initiales en majuscules, 2 à 6 lettres. */
export function suggererPrefixe(titre: string): string {
  const mots = titre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((mot) => mot.length > 2 || /\d/.test(mot));

  const initiales = mots.map((mot) => (/^\d+$/.test(mot) ? mot.slice(-2) : mot[0])).join('');

  if (initiales.length >= 2) {
    return initiales.slice(0, 6);
  }

  const compact = titre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  return (compact.slice(0, 3) || 'ACT').padEnd(2, 'X');
}

/** Normalise un préfixe saisi : lettres, chiffres et tirets, en majuscules. */
export function normaliserPrefixe(prefixe: string): string {
  return prefixe
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 12);
}

/** Code d'un groupe : préfixe de la racine suivi des numéros de rang. */
export function codeGroupe(groupe: GroupePourCode, parId: ReadonlyMap<string, GroupePourCode>): string {
  const chemin: GroupePourCode[] = [];
  let courant: GroupePourCode | undefined = groupe;
  const vus = new Set<string>();

  while (courant && !vus.has(courant.id)) {
    vus.add(courant.id);
    chemin.unshift(courant);
    courant = courant.parentId ? parId.get(courant.parentId) : undefined;
  }

  const [racine, ...suite] = chemin;
  const prefixe = racine?.prefixeCode || 'ACT';

  return [prefixe, ...suite.map((g) => String(g.numero))].join('.');
}

/** Code d'une activité : code de son groupe et son numéro sur deux chiffres. */
export function codeActivite(codeDuGroupe: string, numero: number): string {
  return `${codeDuGroupe}-${String(numero).padStart(2, '0')}`;
}
