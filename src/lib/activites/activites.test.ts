import { describe, expect, it } from 'vitest';

import { codeActivite, codeGroupe, normaliserPrefixe, suggererPrefixe, type GroupePourCode } from './codes';
import { activiteEnRetard, ecartJours, livrableEnRetard, tauxLivraison } from './etat';

const g = (id: string, parentId: string | null, numero: number, prefixeCode: string | null = null): GroupePourCode => ({
  id,
  parentId,
  numero,
  prefixeCode,
});

describe('codes des activités', () => {
  const groupes = [g('r', null, 1, 'PTA'), g('a', 'r', 1), g('b', 'r', 2), g('b1', 'b', 3)];
  const parId = new Map(groupes.map((x) => [x.id, x]));

  it('donne le préfixe à la racine et les rangs aux axes', () => {
    expect(codeGroupe(groupes[0], parId)).toBe('PTA');
    expect(codeGroupe(groupes[1], parId)).toBe('PTA.1');
    expect(codeGroupe(groupes[3], parId)).toBe('PTA.2.3');
  });

  it('numérote les activités sur deux chiffres', () => {
    expect(codeActivite('PTA.2.3', 4)).toBe('PTA.2.3-04');
    expect(codeActivite('PTA', 12)).toBe('PTA-12');
  });

  it('répercute un changement de préfixe sur tout le groupe', () => {
    const autres = groupes.map((x) => (x.id === 'r' ? { ...x, prefixeCode: 'PAA' } : x));
    const carte = new Map(autres.map((x) => [x.id, x]));
    expect(codeGroupe(autres[3], carte)).toBe('PAA.2.3');
  });

  it('propose et nettoie un préfixe', () => {
    expect(suggererPrefixe("Plan de travail annuel 2026")).toBe('PTA26');
    expect(suggererPrefixe('Formation')).toBe('FOR');
    expect(normaliserPrefixe(' pta-é 26 ')).toBe('PTA-E26');
  });
});

describe('état des activités', () => {
  const jour = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const aujourdhui = jour('2026-12-09');

  it('repère un livrable non remis après sa date', () => {
    expect(livrableEnRetard({ datePrevue: jour('2026-12-08'), dateLivraison: null }, aujourdhui)).toBe(true);
    expect(livrableEnRetard({ datePrevue: jour('2026-12-09'), dateLivraison: null }, aujourdhui)).toBe(false);
    expect(livrableEnRetard({ datePrevue: jour('2026-12-01'), dateLivraison: jour('2026-12-05') }, aujourdhui)).toBe(false);
  });

  it("ne met jamais en retard une activité terminée ou annulée", () => {
    const base = { dateFin: jour('2026-11-30'), livrables: [] };
    expect(activiteEnRetard({ ...base, statut: 'EN_COURS' }, aujourdhui)).toBe(true);
    expect(activiteEnRetard({ ...base, statut: 'TERMINEE' }, aujourdhui)).toBe(false);
    expect(activiteEnRetard({ ...base, statut: 'ANNULEE' }, aujourdhui)).toBe(false);
  });

  it('calcule le taux de livraison et les écarts', () => {
    expect(tauxLivraison([])).toBeNull();
    expect(
      tauxLivraison([
        { datePrevue: aujourdhui, dateLivraison: aujourdhui },
        { datePrevue: aujourdhui, dateLivraison: null },
      ]),
    ).toBe(50);
    expect(ecartJours(aujourdhui, jour('2026-12-14'))).toBe(5);
  });
});
