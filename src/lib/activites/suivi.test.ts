import { describe, expect, it } from 'vitest';

import {
  accorderSuivi,
  avancementAttendu,
  livrablesParMois,
  placerSemaine,
  santeActivite,
  semainesDuMois,
  statistiquesSuivi,
  type ActiviteSuivie,
} from './suivi';

const act = (s: Partial<ActiviteSuivie> = {}): ActiviteSuivie => ({
  statut: 'EN_COURS',
  avancement: 50,
  dateDebut: '2026-01-01',
  dateFin: '2026-01-10',
  livrables: [],
  ...s,
});

describe('accord du statut et de l’avancement', () => {
  const avant = { statut: 'NON_DEMARREE', avancement: 0 };

  it('démarre l’activité au premier pourcentage', () => {
    expect(accorderSuivi(avant, { avancement: 10 }, 1)).toEqual({ statut: 'EN_COURS', avancement: 10 });
  });

  it('ne termine à 100 % que si tous les livrables sont remis', () => {
    expect(accorderSuivi(avant, { avancement: 100 }, 1).statut).toBe('EN_COURS');
    expect(accorderSuivi(avant, { avancement: 100 }, 0).statut).toBe('TERMINEE');
  });

  it('suit le statut choisi et rouvre une activité terminée', () => {
    expect(accorderSuivi({ statut: 'EN_COURS', avancement: 40 }, { statut: 'TERMINEE' }, 0).avancement).toBe(100);
    expect(accorderSuivi({ statut: 'TERMINEE', avancement: 100 }, { avancement: 80 }, 0).statut).toBe('EN_COURS');
  });

  it('respecte une suspension et borne les valeurs', () => {
    expect(accorderSuivi({ statut: 'SUSPENDUE', avancement: 20 }, { avancement: 30 }, 0).statut).toBe('SUSPENDUE');
    expect(accorderSuivi(avant, { avancement: 250 }, 0).avancement).toBe(100);
  });
});

describe('santé', () => {
  it('calcule l’avancement attendu', () => {
    expect(avancementAttendu('2026-01-01', '2026-01-10', '2025-12-31')).toBe(0);
    expect(avancementAttendu('2026-01-01', '2026-01-10', '2026-01-05')).toBe(50);
    expect(avancementAttendu('2026-01-01', '2026-01-10', '2026-01-10')).toBe(100);
  });

  it('classe les activités', () => {
    expect(santeActivite(act(), '2026-01-05')).toBe('DANS_LES_TEMPS');
    expect(santeActivite(act({ avancement: 20 }), '2026-01-05')).toBe('A_SURVEILLER');
    expect(santeActivite(act(), '2026-01-11')).toBe('RETARD');
    expect(santeActivite(act({ livrables: [{ datePrevue: '2026-01-03', dateLivraison: null }] }), '2026-01-05')).toBe('RETARD');
    expect(santeActivite(act({ statut: 'NON_DEMARREE', avancement: 0 }), '2025-12-01')).toBe('A_VENIR');
    expect(santeActivite(act({ statut: 'TERMINEE' }), '2026-02-01')).toBe('TERMINEE');
  });
});

describe('statistiques', () => {
  it('écarte les annulées et mesure le respect des dates', () => {
    const s = statistiquesSuivi(
      [
        act({ statut: 'TERMINEE', avancement: 100, livrables: [{ datePrevue: '2026-01-05', dateLivraison: '2026-01-05' }] }),
        act({ avancement: 50, livrables: [{ datePrevue: '2026-01-05', dateLivraison: '2026-01-07' }] }),
        act({ statut: 'ANNULEE', avancement: 0 }),
      ],
      '2026-01-05',
    );
    expect(s).toMatchObject({ total: 2, avancementMoyen: 75, tauxRealisation: 50, livrablesRemis: 2, remisATemps: 50 });
    expect(statistiquesSuivi([], '2026-01-05').avancementMoyen).toBeNull();
  });

  it('répartit les livrables par mois', () => {
    const mois = livrablesParMois([act({ livrables: [{ datePrevue: '2026-01-31', dateLivraison: '2026-02-02' }] })], 2026);
    expect(mois[0]).toEqual({ prevus: 1, remis: 0 });
    expect(mois[1]).toEqual({ prevus: 0, remis: 1 });
  });
});

describe('calendrier', () => {
  it('découpe le mois en semaines commençant le lundi', () => {
    expect(semainesDuMois('2026-12')).toEqual(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
    expect(semainesDuMois('2027-02')).toHaveLength(4);
  });

  it('place les périodes sans chevauchement', () => {
    const s = placerSemaine(
      [
        { id: 'a', debut: '2026-12-01', fin: '2026-12-09' },
        { id: 'b', debut: '2026-12-08', fin: '2026-12-20' },
        { id: 'c', debut: '2026-12-10', fin: '2026-12-10' },
        { id: 'd', debut: '2026-12-15', fin: '2026-12-16' },
      ],
      '2026-12-07',
    );
    expect(s.map((x) => [x.element.id, x.colonne, x.duree, x.ligne])).toEqual([
      ['a', 0, 3, 0],
      ['b', 1, 6, 1],
      ['c', 3, 1, 0],
    ]);
    expect(s[0].debute).toBe(false);
    expect(s[1].finit).toBe(false);
  });

  it('met les échéances en haut', () => {
    const s = placerSemaine(
      [
        { id: 'a', debut: '2026-12-07', fin: '2026-12-13' },
        { id: 'b', debut: '2026-12-07', fin: '2026-12-08' },
        { id: 'l', debut: '2026-12-10', fin: '2026-12-10', prioritaire: true },
      ],
      '2026-12-07',
    );
    expect(s.map((x) => [x.element.id, x.ligne])).toEqual([
      ['l', 0],
      ['a', 1],
      ['b', 0],
    ]);
  });
});
