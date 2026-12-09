import ExcelJS from 'exceljs';

import { LIBELLE_TYPE_ACTIVITE, LIBELLE_TYPE_LIVRABLE, PRIORITE, PRIORITES, TYPES_ACTIVITE, TYPES_LIVRABLE } from '@/lib/activites/referentiel';
import { perimetreStructures } from '@/lib/auth/permissions';
import { exigerActeur } from '@/lib/auth/session';
import { appliquerPolice, couleursClasseur } from '@/lib/exports/police';
import { prisma } from '@/lib/prisma';

/**
 * Modèle Excel d'import des activités, pensé pour limiter les erreurs :
 * listes déroulantes pour toutes les valeurs prédéfinies, contrôle des dates,
 * une note sur chaque en-tête, un mode d'emploi et une feuille d'exemple.
 * La feuille à remplir est la première : c'est elle que l'import lit.
 */

const GRIS_EN_TETE = 'FFE4E4E7';
const LIGNES = 1000;

type Colonne = { entete: string; largeur: number; obligatoire: boolean; aide: string; exemple: string };

export async function GET(): Promise<Response> {
  const acteur = await exigerActeur();

  if (!acteur.suivi.activites) {
    return new Response('Accès refusé', { status: 403 });
  }

  const perimetre = perimetreStructures(acteur);
  const [structures, responsables, groupes] = await Promise.all([
    prisma.structure.findMany({
      where: { organisationId: acteur.organisationId, deletedAt: null, actif: true, ...(perimetre === null ? {} : { id: { in: perimetre } }) },
      select: { id: true, sigle: true, nom: true },
      orderBy: { sigle: 'asc' },
    }),
    prisma.utilisateur.findMany({
      where: {
        organisationId: acteur.organisationId,
        deletedAt: null,
        actif: true,
        role: 'POINT_FOCAL',
        suitActivites: true,
        structureId: perimetre === null ? { not: null } : { in: perimetre },
      },
      select: { email: true, nom: true, prenoms: true, structure: { select: { sigle: true } } },
      orderBy: [{ structureId: 'asc' }, { nom: 'asc' }],
    }),
    prisma.groupeActivite.findMany({
      where: { organisationId: acteur.organisationId, deletedAt: null, parentId: null, ...(perimetre === null ? {} : { structureId: { in: perimetre } }) },
      select: { titre: true, prefixeCode: true, structure: { select: { sigle: true } } },
      orderBy: { titre: 'asc' },
    }),
  ]);

  const sigleParDefaut = structures[0]?.sigle ?? 'DSECE';
  const uneSeuleStructure = structures.length === 1;

  const colonnes: Colonne[] = [
    {
      entete: 'Structure (sigle)',
      largeur: 16,
      obligatoire: !uneSeuleStructure,
      aide: uneSeuleStructure
        ? `Laissez vide : vos activités vont dans ${sigleParDefaut}.`
        : 'Choisissez le sigle dans la liste. Les responsables doivent appartenir à cette structure.',
      exemple: sigleParDefaut,
    },
    {
      entete: 'Groupe',
      largeur: 30,
      obligatoire: true,
      aide: 'Titre du groupe d’activités. Écrivez-le exactement pareil sur toutes ses lignes. S’il existe déjà dans DIFFUSIO, il est réutilisé ; sinon il est créé.',
      exemple: 'Plan de travail annuel 2026',
    },
    {
      entete: 'Préfixe du code',
      largeur: 14,
      obligatoire: false,
      aide: 'Uniquement pour un NOUVEAU groupe, et une seule valeur par groupe (ex. PTA26). Vide : proposé automatiquement. Les codes ne se saisissent jamais.',
      exemple: 'PTA26',
    },
    { entete: 'Axe', largeur: 26, obligatoire: false, aide: 'Sous-groupe facultatif. Vide : l’activité est rangée directement dans le groupe.', exemple: 'Axe 1 — Production statistique' },
    {
      entete: 'Sous-axe',
      largeur: 26,
      obligatoire: false,
      aide: 'Facultatif, sous l’axe. Pour plus de niveaux, séparez par « > » (ex. Enquêtes > Entreprises).',
      exemple: 'Enquêtes conjoncturelles',
    },
    { entete: "Nom de l'activité", largeur: 40, obligatoire: true, aide: 'Une activité par ligne.', exemple: 'Enquête trimestrielle auprès des entreprises' },
    { entete: 'Objectif', largeur: 34, obligatoire: false, aide: 'Ce que l’activité doit permettre d’obtenir.', exemple: 'Mesurer l’activité des entreprises chaque trimestre' },
    { entete: 'Description', largeur: 34, obligatoire: false, aide: 'Texte libre.', exemple: '' },
    { entete: "Type d'activité", largeur: 26, obligatoire: true, aide: 'Choisissez dans la liste déroulante.', exemple: LIBELLE_TYPE_ACTIVITE.ENQUETE },
    { entete: 'Précision si Autre', largeur: 24, obligatoire: false, aide: 'Obligatoire seulement si le type est « Autre ».', exemple: '' },
    { entete: 'Priorité', largeur: 12, obligatoire: false, aide: 'Basse, Normale, Haute ou Critique. Vide : Normale.', exemple: PRIORITE.HAUTE.libelle },
    { entete: 'Date de début', largeur: 14, obligatoire: true, aide: 'Format JJ/MM/AAAA.', exemple: '15/01/2026' },
    { entete: 'Date de fin', largeur: 14, obligatoire: true, aide: 'JJ/MM/AAAA, au plus tôt la date de début.', exemple: '31/03/2026' },
    { entete: 'Date du livrable', largeur: 16, obligatoire: true, aide: 'Date à laquelle le livrable est attendu (rappels automatiques).', exemple: '15/04/2026' },
    {
      entete: 'Responsables (e-mails)',
      largeur: 34,
      obligatoire: false,
      aide: 'Adresses e-mail séparées par « ; ». Uniquement des membres de la structure qui suivent les activités : voir la feuille « Listes ».',
      exemple: responsables[0]?.email ?? 'prenom.nom@exemple.ci',
    },
    { entete: 'Livrable : titre', largeur: 28, obligatoire: false, aide: 'Facultatif. Rempli : le livrable principal est créé.', exemple: 'Rapport trimestriel' },
    { entete: 'Livrable : type', largeur: 16, obligatoire: false, aide: 'Document, Lien ou Valeur. Vide : Document.', exemple: LIBELLE_TYPE_LIVRABLE.DOCUMENT.libelle },
    { entete: 'Autres informations', largeur: 30, obligatoire: false, aide: 'Partenaires, budget, risques… (texte libre).', exemple: '' },
  ];

  const classeur = new ExcelJS.Workbook();
  classeur.creator = 'DIFFUSIO';
  classeur.created = new Date();

  // ------------------------------------------------------------ Activités
  const feuille = classeur.addWorksheet('Activités', { views: [{ state: 'frozen', ySplit: 1 }] });
  feuille.columns = colonnes.map((c) => ({ header: c.obligatoire ? `${c.entete} *` : c.entete, width: c.largeur }));
  feuille.getRow(1).height = 30;
  colonnes.forEach((c, i) => {
    const cellule = feuille.getCell(1, i + 1);
    cellule.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GRIS_EN_TETE } };
    cellule.alignment = { vertical: 'middle', wrapText: true };
    cellule.note = { texts: [{ text: `${c.obligatoire ? 'OBLIGATOIRE — ' : 'Facultatif — '}${c.aide}` }] };
  });

  // ---------------------------------------------------------------- Listes
  const listes = classeur.addWorksheet('Listes');
  listes.columns = [
    { header: 'Structures', width: 14 },
    { header: "Types d'activité", width: 28 },
    { header: 'Priorités', width: 12 },
    { header: 'Types de livrable', width: 16 },
    { header: 'Responsables possibles (e-mail)', width: 34 },
    { header: 'Nom', width: 28 },
    { header: 'Structure', width: 12 },
    { header: 'Groupes existants', width: 34 },
    { header: 'Préfixe', width: 10 },
    { header: 'Structure du groupe', width: 14 },
  ];
  const colonneListe = (index: number, valeurs: string[]) => valeurs.forEach((v, i) => (listes.getCell(i + 2, index).value = v));
  colonneListe(1, structures.map((s) => s.sigle));
  colonneListe(2, TYPES_ACTIVITE.map((t) => LIBELLE_TYPE_ACTIVITE[t]));
  colonneListe(3, PRIORITES.map((p) => PRIORITE[p].libelle));
  colonneListe(4, TYPES_LIVRABLE.map((t) => LIBELLE_TYPE_LIVRABLE[t].libelle));
  colonneListe(5, responsables.map((r) => r.email));
  colonneListe(6, responsables.map((r) => `${r.prenoms} ${r.nom}`));
  colonneListe(7, responsables.map((r) => r.structure?.sigle ?? ''));
  colonneListe(8, groupes.map((g) => g.titre));
  colonneListe(9, groupes.map((g) => g.prefixeCode ?? ''));
  colonneListe(10, groupes.map((g) => g.structure.sigle));
  for (let i = 1; i <= 10; i++) {
    listes.getCell(1, i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GRIS_EN_TETE } };
  }

  const plage = (colonne: string, nombre: number) => `Listes!$${colonne}$2:$${colonne}$${Math.max(2, nombre + 1)}`;
  const liste = (colonne: number, source: string, titre: string) => {
    for (let ligne = 2; ligne <= LIGNES + 1; ligne++) {
      feuille.getCell(ligne, colonne).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [source],
        showErrorMessage: true,
        errorStyle: 'stop',
        errorTitle: titre,
        error: 'Choisissez une valeur dans la liste déroulante.',
      };
    }
  };
  liste(1, plage('A', structures.length), 'Structure');
  liste(9, plage('B', TYPES_ACTIVITE.length), "Type d'activité");
  liste(11, plage('C', PRIORITES.length), 'Priorité');
  liste(17, plage('D', TYPES_LIVRABLE.length), 'Type de livrable');

  for (const colonne of [12, 13, 14]) {
    feuille.getColumn(colonne).numFmt = 'dd/mm/yyyy';
    for (let ligne = 2; ligne <= LIGNES + 1; ligne++) {
      feuille.getCell(ligne, colonne).dataValidation = {
        type: 'date',
        operator: 'between',
        allowBlank: true,
        formulae: [new Date(Date.UTC(2000, 0, 1)), new Date(Date.UTC(2100, 11, 31))],
        showErrorMessage: true,
        errorStyle: 'stop',
        errorTitle: 'Date',
        error: 'Saisissez une date au format JJ/MM/AAAA.',
      };
    }
  }

  // --------------------------------------------------------- Mode d'emploi
  const aide = classeur.addWorksheet("Mode d'emploi");
  aide.getColumn(1).width = 4;
  aide.getColumn(2).width = 28;
  aide.getColumn(3).width = 14;
  aide.getColumn(4).width = 70;
  aide.getColumn(5).width = 32;
  aide.getCell('B1').value = 'Importer des activités dans DIFFUSIO';
  aide.getCell('B1').font = { size: 16, bold: true };
  const regles = [
    'Remplissez la feuille « Activités » (la première) : une ligne par activité. Ne renommez pas ses colonnes.',
    'Les colonnes marquées * sont obligatoires. Survolez un en-tête pour lire sa note.',
    'Le groupe est le titre des activités. Axe et sous-axe sont facultatifs : vides, l’activité va directement dans le groupe.',
    'Un groupe ou un axe déjà présent dans DIFFUSIO (même titre) est réutilisé ; sinon il est créé. Écrivez les titres toujours de la même façon.',
    'Les codes (PTA26-01, PTA26.1-03…) sont attribués automatiquement : ne les saisissez pas.',
    'Utilisez les listes déroulantes (structure, type, priorité, type de livrable) et des dates JJ/MM/AAAA.',
    'Responsables : adresses e-mail séparées par « ; », choisies dans la feuille « Listes ».',
    'Déposez le fichier dans DIFFUSIO › Activités › Importer depuis Excel : un aperçu s’affiche, rien n’est enregistré avant votre confirmation.',
    'Tout ou rien : s’il reste une erreur, aucune ligne n’est importée. L’aperçu indique la ligne et la colonne à corriger.',
    'Chaque import AJOUTE des activités : ne réimportez pas un fichier déjà chargé, vous créeriez des doublons.',
  ];
  regles.forEach((r, i) => {
    aide.getCell(3 + i, 2).value = `${i + 1}.`;
    aide.mergeCells(3 + i, 2, 3 + i, 5);
    aide.getCell(3 + i, 2).value = `${i + 1}. ${r}`;
    aide.getCell(3 + i, 2).alignment = { wrapText: true, vertical: 'top' };
    aide.getRow(3 + i).height = 30;
  });
  const debut = 4 + regles.length;
  ['Colonne', 'Obligatoire', 'Ce qu’il faut mettre', 'Exemple'].forEach((t, i) => {
    const c = aide.getCell(debut, i + 2);
    c.value = t;
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GRIS_EN_TETE } };
  });
  colonnes.forEach((c, i) => {
    const ligne = aide.getRow(debut + 1 + i);
    ligne.getCell(2).value = c.entete;
    ligne.getCell(3).value = c.obligatoire ? 'Oui' : 'Non';
    ligne.getCell(4).value = c.aide;
    ligne.getCell(4).alignment = { wrapText: true, vertical: 'top' };
    ligne.getCell(5).value = c.exemple;
  });

  // --------------------------------------------------------------- Exemple
  const exemple = classeur.addWorksheet('Exemple (ne pas importer)');
  exemple.columns = colonnes.map((c) => ({ header: c.obligatoire ? `${c.entete} *` : c.entete, width: c.largeur }));
  colonnes.forEach((_, i) => (exemple.getCell(1, i + 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GRIS_EN_TETE } }));
  const email = responsables[0]?.email ?? '';
  const lignesExemple: string[][] = [
    [sigleParDefaut, 'Plan de travail annuel 2026', 'PTA26', '', '', 'Revue annuelle du programme', '', '', LIBELLE_TYPE_ACTIVITE.REUNION, '', 'Normale', '10/01/2026', '10/01/2026', '17/01/2026', email, 'Compte rendu', 'Document', ''],
    [sigleParDefaut, 'Plan de travail annuel 2026', '', 'Axe 1 — Production statistique', 'Enquêtes conjoncturelles', 'Enquête trimestrielle auprès des entreprises', 'Mesurer l’activité', '', LIBELLE_TYPE_ACTIVITE.ENQUETE, '', 'Haute', '15/01/2026', '31/03/2026', '15/04/2026', email, 'Rapport trimestriel', 'Document', ''],
    [sigleParDefaut, 'Plan de travail annuel 2026', '', 'Axe 1 — Production statistique', '', 'Calcul de l’indice de production', '', '', LIBELLE_TYPE_ACTIVITE.PRODUCTION, '', 'Critique', '01/02/2026', '28/02/2026', '05/03/2026', email, 'Valeur de l’indice', 'Valeur', ''],
    [sigleParDefaut, 'Plan de travail annuel 2026', '', 'Axe 2 — Diffusion', '', 'Mise en ligne du tableau de bord', '', '', 'Autre', 'Développement web', 'Normale', '01/03/2026', '30/06/2026', '30/06/2026', '', 'Adresse du tableau de bord', 'Lien', 'Partenaire : service informatique'],
  ];
  lignesExemple.forEach((l) => exemple.addRow(l));

  appliquerPolice(classeur, await couleursClasseur(acteur.organisationId));

  const tampon = await classeur.xlsx.writeBuffer();
  return new Response(tampon as ArrayBuffer, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': 'attachment; filename="modele-import-activites.xlsx"',
      'cache-control': 'no-store',
    },
  });
}
