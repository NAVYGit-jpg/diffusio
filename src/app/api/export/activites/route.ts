import ExcelJS from 'exceljs';

import { codeActivite, codeGroupe } from '@/lib/activites/codes';
import { activiteEnRetard } from '@/lib/activites/etat';
import { LIBELLE_TYPE_ACTIVITE, LIBELLE_TYPE_LIVRABLE, PRIORITE, STATUT, type TypeActivite } from '@/lib/activites/referentiel';
import { SANTE, avancementAttendu, santeActivite, statistiquesSuivi } from '@/lib/activites/suivi';
import { perimetreStructures } from '@/lib/auth/permissions';
import { exigerActeur } from '@/lib/auth/session';
import { appliquerPolice, couleursClasseur } from '@/lib/exports/police';
import { prisma } from '@/lib/prisma';

/**
 * Export Excel des activités, réparties par structure : une synthèse, un
 * tableau de toutes les activités, puis une feuille par structure. Le super
 * administrateur exporte toute l'organisation ; les autres, leur périmètre.
 */

const GRIS_EN_TETE = 'FFE4E4E7';
const iso = (d: Date) => d.toISOString().slice(0, 10);
const jj = (d: Date | null) => (d ? d.toISOString().slice(0, 10).split('-').reverse().join('/') : '');

const COLONNES = [
  { header: 'Structure', key: 'structure', width: 12 },
  { header: 'Code', key: 'code', width: 14 },
  { header: 'Groupe', key: 'groupe', width: 28 },
  { header: 'Axe / sous-axes', key: 'axes', width: 30 },
  { header: "Nom de l'activité", key: 'nom', width: 42 },
  { header: "Type d'activité", key: 'type', width: 24 },
  { header: 'Priorité', key: 'priorite', width: 11 },
  { header: 'Statut', key: 'statut', width: 14 },
  { header: 'Avancement (%)', key: 'avancement', width: 14 },
  { header: 'Attendu à ce jour (%)', key: 'attendu', width: 18 },
  { header: 'Santé', key: 'sante', width: 16 },
  { header: 'En retard', key: 'retard', width: 10 },
  { header: 'Date de début', key: 'debut', width: 13 },
  { header: 'Date de fin', key: 'fin', width: 13 },
  { header: 'Date du livrable', key: 'dateLivrable', width: 15 },
  { header: 'Responsables', key: 'responsables', width: 34 },
  { header: 'Livrables remis', key: 'livrables', width: 14 },
  { header: 'Détail des livrables', key: 'detailLivrables', width: 50 },
  { header: 'Objectif', key: 'objectif', width: 36 },
  { header: 'Description', key: 'description', width: 36 },
  { header: 'Autres informations', key: 'commentaire', width: 30 },
];

function entete(feuille: ExcelJS.Worksheet) {
  const ligne = feuille.getRow(1);
  ligne.height = 24;
  ligne.eachCell((cellule) => {
    cellule.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GRIS_EN_TETE } };
    cellule.alignment = { vertical: 'middle', wrapText: true };
  });
  feuille.views = [{ state: 'frozen', ySplit: 1 }];
  feuille.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: feuille.columnCount } };
}

export async function GET(): Promise<Response> {
  const acteur = await exigerActeur();

  if (!acteur.suivi.activites) {
    return new Response('Accès refusé', { status: 403 });
  }

  const perimetre = perimetreStructures(acteur);
  const dansPerimetre = perimetre === null ? {} : { structureId: { in: perimetre } };

  const [structures, groupes, activites] = await Promise.all([
    prisma.structure.findMany({
      where: { organisationId: acteur.organisationId, deletedAt: null, ...(perimetre === null ? {} : { id: { in: perimetre } }) },
      select: { id: true, sigle: true, nom: true },
      orderBy: { sigle: 'asc' },
    }),
    prisma.groupeActivite.findMany({
      where: { organisationId: acteur.organisationId, deletedAt: null, ...dansPerimetre },
      select: { id: true, parentId: true, numero: true, prefixeCode: true, titre: true },
    }),
    prisma.activite.findMany({
      where: { organisationId: acteur.organisationId, deletedAt: null, groupe: { deletedAt: null }, ...dansPerimetre },
      include: {
        responsables: { select: { utilisateur: { select: { nom: true, prenoms: true, email: true } } } },
        livrables: { where: { deletedAt: null }, orderBy: { datePrevue: 'asc' } },
      },
      orderBy: [{ numero: 'asc' }],
    }),
  ]);

  const parId = new Map(groupes.map((g) => [g.id, g]));
  const aujourdhui = new Date();

  const lignes = activites
    .filter((a) => parId.has(a.groupeId))
    .map((a) => {
      const chemin: string[] = [];
      let g = parId.get(a.groupeId);
      while (g) {
        chemin.unshift(g.titre);
        g = g.parentId ? parId.get(g.parentId) : undefined;
      }
      const structure = structures.find((s) => s.id === a.structureId);
      const remis = a.livrables.filter((l) => l.dateLivraison).length;
      const suivie = {
        statut: a.statut,
        avancement: a.avancement,
        dateDebut: iso(a.dateDebut),
        dateFin: iso(a.dateFin),
        livrables: a.livrables.map((l) => ({
          datePrevue: iso(l.datePrevue),
          dateLivraison: l.dateLivraison ? iso(l.dateLivraison) : null,
        })),
      };
      return {
        structureId: a.structureId,
        structure: structure?.sigle ?? '',
        code: codeActivite(codeGroupe(parId.get(a.groupeId)!, parId), a.numero),
        groupe: chemin[0] ?? '',
        axes: chemin.slice(1).join(' › '),
        nom: a.nom,
        type: a.type === 'AUTRE' && a.typePrecision ? `Autre — ${a.typePrecision}` : LIBELLE_TYPE_ACTIVITE[a.type as TypeActivite],
        priorite: PRIORITE[a.priorite].libelle,
        statut: STATUT[a.statut].libelle,
        avancement: a.avancement,
        attendu: avancementAttendu(iso(a.dateDebut), iso(a.dateFin), iso(aujourdhui)),
        sante: SANTE[santeActivite(suivie, iso(aujourdhui))].libelle,
        retard: activiteEnRetard(a, aujourdhui) ? 'Oui' : '',
        debut: jj(a.dateDebut),
        fin: jj(a.dateFin),
        dateLivrable: jj(a.dateLivrable),
        responsables: a.responsables.map((r) => `${r.utilisateur.prenoms} ${r.utilisateur.nom} (${r.utilisateur.email})`).join('; '),
        livrables: a.livrables.length ? `${remis}/${a.livrables.length}` : '',
        detailLivrables: a.livrables
          .map(
            (l) =>
              `${l.titre} [${LIBELLE_TYPE_LIVRABLE[l.type].libelle}] prévu ${jj(l.datePrevue)}${l.dateLivraison ? `, remis ${jj(l.dateLivraison)}` : ''}${l.valeur ? ` = ${l.valeur}${l.unite ? ` ${l.unite}` : ''}` : ''}${l.lien ? ` → ${l.lien}` : ''}`,
          )
          .join(' | '),
        objectif: a.objectif ?? '',
        description: a.description ?? '',
        commentaire: a.commentaire ?? '',
        _enRetard: activiteEnRetard(a, aujourdhui),
        _statut: a.statut,
        _suivie: suivie,
        _remis: remis,
        _livrables: a.livrables.length,
      };
    })
    .sort((x, y) => x.structure.localeCompare(y.structure) || x.code.localeCompare(y.code, 'fr', { numeric: true }));

  const classeur = new ExcelJS.Workbook();
  classeur.creator = 'DIFFUSIO';
  classeur.created = aujourdhui;

  // -------------------------------------------------------------- Synthèse
  const synthese = classeur.addWorksheet('Synthèse');
  synthese.columns = [
    { header: 'Structure', key: 'structure', width: 14 },
    { header: 'Nom de la structure', key: 'nom', width: 44 },
    { header: 'Activités', key: 'total', width: 11 },
    { header: 'En cours', key: 'enCours', width: 11 },
    { header: 'Terminées', key: 'terminees', width: 11 },
    { header: 'Avancement moyen (%)', key: 'moyen', width: 20 },
    { header: 'En retard', key: 'retard', width: 11 },
    { header: 'Livrables remis', key: 'remis', width: 15 },
    { header: 'Taux de livraison (%)', key: 'taux', width: 20 },
  ];
  for (const s of structures) {
    const siennes = lignes.filter((l) => l.structureId === s.id);
    if (siennes.length === 0) continue;
    const prevus = siennes.reduce((n, l) => n + l._livrables, 0);
    const remis = siennes.reduce((n, l) => n + l._remis, 0);
    synthese.addRow({
      structure: s.sigle,
      nom: s.nom,
      total: siennes.length,
      enCours: siennes.filter((l) => l._statut === 'EN_COURS').length,
      terminees: siennes.filter((l) => l._statut === 'TERMINEE').length,
      moyen: statistiquesSuivi(siennes.map((l) => l._suivie), iso(aujourdhui)).avancementMoyen ?? '',
      retard: siennes.filter((l) => l._enRetard).length,
      remis: prevus ? `${remis}/${prevus}` : '',
      taux: prevus ? Math.round((remis / prevus) * 100) : '',
    });
  }
  synthese.addRow({});
  synthese.addRow({ structure: 'Total', total: lignes.length, retard: lignes.filter((l) => l._enRetard).length }).font = { bold: true };
  entete(synthese);

  // ----------------------------------------------- Toutes les activités
  const toutes = classeur.addWorksheet('Toutes les activités');
  toutes.columns = COLONNES;
  lignes.forEach((l) => toutes.addRow(l));
  entete(toutes);

  // ---------------------------------------------- Une feuille par structure
  const nomsPris = new Set(['synthèse', 'toutes les activités']);
  for (const s of structures) {
    const siennes = lignes.filter((l) => l.structureId === s.id);
    if (siennes.length === 0) continue;
    let nom = (s.sigle || s.nom).replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || 'Structure';
    while (nomsPris.has(nom.toLowerCase())) nom = `${nom.slice(0, 26)}_${nomsPris.size}`;
    nomsPris.add(nom.toLowerCase());
    const feuille = classeur.addWorksheet(nom);
    feuille.columns = COLONNES.filter((c) => c.key !== 'structure');
    siennes.forEach((l) => feuille.addRow(l));
    entete(feuille);
  }

  appliquerPolice(classeur, await couleursClasseur(acteur.organisationId));

  const tampon = await classeur.xlsx.writeBuffer();
  const date = aujourdhui.toISOString().slice(0, 10);
  return new Response(tampon as ArrayBuffer, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="activites-${date}.xlsx"`,
      'cache-control': 'no-store',
    },
  });
}
