import { describe, expect, it } from 'vitest';

import { analyserImportActivites, lireDate, planifierImport } from './activites';

const ENTETE = [
  'Structure (sigle)',
  'Groupe *',
  'Préfixe du code',
  'Axe',
  'Sous-axe',
  "Nom de l'activité *",
  'Objectif',
  'Description',
  "Type d'activité *",
  'Précision si Autre',
  'Priorité',
  'Date de début *',
  'Date de fin *',
  'Date du livrable *',
  'Responsables (e-mails)',
  'Livrable : titre',
  'Livrable : type',
  'Autres informations',
];

const CONTEXTE = {
  structures: [
    { id: 's1', sigle: 'DSECE', nom: 'Direction des statistiques des entreprises' },
    { id: 's2', sigle: 'DCN', nom: 'Direction de la comptabilité nationale' },
  ],
  responsables: [
    { id: 'u1', email: 'awa@stat.ci', structureId: 's1' },
    { id: 'u2', email: 'ali@stat.ci', structureId: 's2' },
  ],
};

const ligne = (surcharges: Record<number, string> = {}) => {
  const base = [
    'DSECE',
    'Plan de travail 2026',
    'PTA',
    'Axe 1',
    '',
    'Enquête trimestrielle',
    '',
    '',
    'Enquête',
    '',
    'Haute',
    '15/01/2026',
    '2026-03-31T00:00:00.000Z',
    '31/03/2026',
    'awa@stat.ci',
    'Rapport',
    'Document',
    '',
  ];
  for (const [i, v] of Object.entries(surcharges)) base[Number(i)] = v;
  return base;
};

describe('lecture des dates', () => {
  it('accepte les formats courants', () => {
    expect(lireDate('15/01/2026')).toBe('2026-01-15');
    expect(lireDate('2026-01-15T00:00:00.000Z')).toBe('2026-01-15');
    expect(lireDate('46037')).toBe('2026-01-15');
    expect(lireDate('31/02/2026')).toBeNull();
    expect(lireDate('demain')).toBeNull();
  });
});

describe('analyse du fichier', () => {
  it('accepte une ligne complète, libellés et accents compris', () => {
    const r = analyserImportActivites([ENTETE, ligne({ 8: 'enquete', 10: 'HAUTE' })], CONTEXTE);
    expect(r.erreurs).toEqual([]);
    expect(r.aCreer[0]).toMatchObject({ type: 'ENQUETE', priorite: 'HAUTE', dateFin: '2026-03-31', responsableIds: ['u1'] });
  });

  it('signale toutes les erreurs d’une ligne', () => {
    const r = analyserImportActivites(
      [ENTETE, ligne({ 0: 'XYZ', 8: 'Autre', 12: '01/01/2026', 14: 'inconnu@stat.ci' })],
      CONTEXTE,
    );
    const colonnes = r.erreurs.map((e) => e.colonne);
    expect(colonnes).toContain('Structure (sigle)');
    expect(colonnes).toContain('Précision si Autre');
    expect(colonnes).toContain('Date de fin');
    expect(colonnes).toContain('Responsables (e-mails)');
  });

  it('refuse un responsable d’une autre structure', () => {
    const r = analyserImportActivites([ENTETE, ligne({ 14: 'ali@stat.ci' })], CONTEXTE);
    expect(r.erreurs[0].message).toMatch(/pas membre de la structure DSECE/);
  });

  it('refuse deux préfixes pour un même groupe', () => {
    const r = analyserImportActivites([ENTETE, ligne(), ligne({ 2: 'AUTRE' })], CONTEXTE);
    expect(r.erreurs.some((e) => e.colonne === 'Préfixe du code')).toBe(true);
  });
});

describe('plan d’import', () => {
  it('réutilise les groupes existants et crée le reste avec les bons codes', () => {
    const r = analyserImportActivites(
      [ENTETE, ligne(), ligne({ 5: 'Deuxième' }), ligne({ 3: 'Axe 2', 4: 'Sous A > Sous B', 5: 'Profonde' })],
      CONTEXTE,
    );
    const plan = planifierImport(
      r.aCreer,
      [{ id: 'g1', parentId: null, structureId: 's1', titre: 'plan de travail 2026', numero: 1, prefixeCode: 'PTA' }],
      new Map(),
    );
    expect(plan.groupesReutilises).toBe(1);
    expect(plan.groupesACreer.map((g) => g.titre)).toEqual(['Axe 1', 'Axe 2', 'Sous A', 'Sous B']);
    expect(plan.activites.map((a) => a.code)).toEqual(['PTA.1-01', 'PTA.1-02', 'PTA.2.1.1-01']);
  });
});

describe('fichier Excel réel', () => {
  it('lit les vraies cellules date et les listes', async () => {
    const ExcelJS = (await import('exceljs')).default;
    const { lireGrilleExcel } = await import('./lecture-excel');
    const classeur = new ExcelJS.Workbook();
    const feuille = classeur.addWorksheet('Activités');
    feuille.addRow(ENTETE);
    const l = ligne();
    feuille.addRow([
      ...l.slice(0, 11),
      new Date(Date.UTC(2026, 0, 15)),
      new Date(Date.UTC(2026, 2, 31)),
      new Date(Date.UTC(2026, 3, 15)),
      ...l.slice(14),
    ]);
    const tampon = await classeur.xlsx.writeBuffer();
    const grille = await lireGrilleExcel(tampon as ArrayBuffer);
    const r = analyserImportActivites(grille, CONTEXTE);
    expect(r.erreurs).toEqual([]);
    expect(r.aCreer[0]).toMatchObject({ dateDebut: '2026-01-15', dateFin: '2026-03-31', dateLivrable: '2026-04-15' });
  });
});
