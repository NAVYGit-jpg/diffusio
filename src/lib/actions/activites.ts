'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { canAccessStructure } from '@/lib/auth/permissions';
import { exigerActeur } from '@/lib/auth/session';
import { normaliserPrefixe, suggererPrefixe } from '@/lib/activites/codes';
import { accorderSuivi } from '@/lib/activites/suivi';
import { PRIORITES, STATUTS, TYPES_ACTIVITE, TYPES_LIVRABLE } from '@/lib/activites/referentiel';
import { supprimer, televerser } from '@/lib/livrables/stockage';
import { encadrementDe, notifier } from '@/lib/notifications/destinataires';
import { prisma } from '@/lib/prisma';

/**
 * Activités : groupes (titre et axes imbriqués), activités et livrables.
 *
 * Règle d'accès, vérifiée à chaque appel côté serveur : le compte doit suivre
 * les activités (case cochée sur son compte, toujours vraie pour le super
 * administrateur) et la structure doit être dans son périmètre.
 */

export type ResultatActivite = { succes?: boolean; erreur?: string; id?: string };

type Acteur = Awaited<ReturnType<typeof exigerActeur>>;

function peutAgir(acteur: Acteur, structureId: string): boolean {
  return acteur.suivi.activites && canAccessStructure(acteur, structureId);
}

const REFUS = "Vous n'êtes pas autorisé à gérer les activités de cette structure.";

const texte = (max: number) => z.string().trim().max(max);
const texteOptionnel = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide.')
  .transform((v) => new Date(`${v}T00:00:00Z`));

function revalider() {
  revalidatePath('/activites');
}

async function journaliser(acteur: Acteur, action: string, entite: string, entiteId: string, apres?: object) {
  await prisma.journalAudit
    .create({
      data: { organisationId: acteur.organisationId, utilisateurId: acteur.id, action, entite, entiteId, apres },
    })
    .catch(() => undefined);
}

type EtatSuivi = { statut: string; avancement: number };

/**
 * Garde la trace d'un point de suivi (avancement, statut, commentaire) dans le
 * journal, d'où la fiche tire son historique. Rien si rien n'a bougé.
 */
async function tracerSuivi(acteur: Acteur, id: string, avant: EtatSuivi, apres: EtatSuivi, commentaire?: string | null) {
  if (avant.statut === apres.statut && avant.avancement === apres.avancement && !commentaire) return;
  await prisma.journalAudit.create({
    data: {
      organisationId: acteur.organisationId,
      utilisateurId: acteur.id,
      action: 'SUIVI_ACTIVITE',
      entite: 'Activite',
      entiteId: id,
      avant: { statut: avant.statut, avancement: avant.avancement },
      apres: { statut: apres.statut, avancement: apres.avancement, commentaire: commentaire ?? null },
    },
  });
}

const livrablesRestants = (activiteId: string) =>
  prisma.livrableActivite.count({ where: { activiteId, deletedAt: null, dateLivraison: null } });

// ---------------------------------------------------------------- groupes

const groupeSchema = z.object({
  id: z.string().optional(),
  structureId: z.string().min(1, 'Choisissez une structure.'),
  parentId: z.string().optional().nullable(),
  titre: texte(200).min(2, 'Donnez un titre (2 caractères au moins).'),
  description: texteOptionnel(1000),
  prefixeCode: z.string().optional(),
});

export async function enregistrerGroupeAction(entree: z.input<typeof groupeSchema>): Promise<ResultatActivite> {
  const acteur = await exigerActeur();
  const analyse = groupeSchema.safeParse(entree);

  if (!analyse.success) {
    return { erreur: analyse.error.issues[0]?.message ?? 'Saisie invalide.' };
  }

  const v = analyse.data;

  if (v.id) {
    const existant = await prisma.groupeActivite.findFirst({
      where: { id: v.id, organisationId: acteur.organisationId, deletedAt: null },
      select: { id: true, structureId: true, parentId: true },
    });

    if (!existant || !peutAgir(acteur, existant.structureId)) {
      return { erreur: REFUS };
    }

    await prisma.groupeActivite.update({
      where: { id: existant.id },
      data: {
        titre: v.titre,
        description: v.description,
        ...(existant.parentId === null
          ? { prefixeCode: normaliserPrefixe(v.prefixeCode ?? '') || suggererPrefixe(v.titre) }
          : {}),
      },
    });

    revalider();
    return { succes: true, id: existant.id };
  }

  let structureId = v.structureId;

  if (v.parentId) {
    const parent = await prisma.groupeActivite.findFirst({
      where: { id: v.parentId, organisationId: acteur.organisationId, deletedAt: null },
      select: { structureId: true },
    });

    if (!parent) {
      return { erreur: 'Le groupe parent n’existe plus.' };
    }

    structureId = parent.structureId;
  }

  if (!peutAgir(acteur, structureId)) {
    return { erreur: REFUS };
  }

  const dernier = await prisma.groupeActivite.aggregate({
    where: { structureId, parentId: v.parentId ?? null, deletedAt: null },
    _max: { numero: true },
  });

  const cree = await prisma.groupeActivite.create({
    data: {
      organisationId: acteur.organisationId,
      structureId,
      parentId: v.parentId ?? null,
      titre: v.titre,
      description: v.description,
      numero: (dernier._max.numero ?? 0) + 1,
      prefixeCode: v.parentId ? null : normaliserPrefixe(v.prefixeCode ?? '') || suggererPrefixe(v.titre),
      createdById: acteur.id,
    },
    select: { id: true },
  });

  await journaliser(acteur, 'CREATION_GROUPE_ACTIVITES', 'GroupeActivite', cree.id, { titre: v.titre });
  revalider();
  return { succes: true, id: cree.id };
}

/** Supprime un groupe et ses axes, à condition qu'aucune activité n'y soit rangée. */
export async function supprimerGroupeAction(id: string): Promise<ResultatActivite> {
  const acteur = await exigerActeur();
  const groupe = await prisma.groupeActivite.findFirst({
    where: { id, organisationId: acteur.organisationId, deletedAt: null },
    select: { id: true, structureId: true },
  });

  if (!groupe || !peutAgir(acteur, groupe.structureId)) {
    return { erreur: REFUS };
  }

  const tous = await prisma.groupeActivite.findMany({
    where: { structureId: groupe.structureId, deletedAt: null },
    select: { id: true, parentId: true },
  });
  const famille = new Set([groupe.id]);
  let ajoute = true;
  while (ajoute) {
    ajoute = false;
    for (const g of tous) {
      if (g.parentId && famille.has(g.parentId) && !famille.has(g.id)) {
        famille.add(g.id);
        ajoute = true;
      }
    }
  }

  const activites = await prisma.activite.count({ where: { groupeId: { in: [...famille] }, deletedAt: null } });

  if (activites > 0) {
    return {
      erreur: `Ce groupe contient encore ${activites} activité(s). Déplacez-les ou supprimez-les d'abord.`,
    };
  }

  await prisma.groupeActivite.updateMany({ where: { id: { in: [...famille] } }, data: { deletedAt: new Date() } });
  await journaliser(acteur, 'SUPPRESSION_GROUPE_ACTIVITES', 'GroupeActivite', groupe.id);
  revalider();
  return { succes: true };
}

// --------------------------------------------------------------- activités

const activiteSchema = z
  .object({
    id: z.string().optional(),
    groupeId: z.string().min(1, 'Choisissez le groupe de l’activité.'),
    nom: texte(250).min(2, 'Donnez un nom à l’activité.'),
    objectif: texteOptionnel(2000),
    description: texteOptionnel(4000),
    type: z.enum(TYPES_ACTIVITE),
    typePrecision: texteOptionnel(150),
    priorite: z.enum(PRIORITES),
    statut: z.enum(STATUTS),
    avancement: z.coerce.number().int().min(0).max(100),
    dateDebut: date,
    dateFin: date,
    dateLivrable: date,
    responsableIds: z.array(z.string()).max(20).default([]),
    commentaire: texteOptionnel(4000),
    // À la création : le livrable principal, facultatif.
    livrable: z
      .object({
        titre: texte(250).min(2, 'Donnez un titre au livrable.'),
        type: z.enum(TYPES_LIVRABLE),
        description: texteOptionnel(2000),
      })
      .optional()
      .nullable(),
  })
  .refine((v) => v.type !== 'AUTRE' || (v.typePrecision?.length ?? 0) >= 2, {
    message: 'Précisez le type d’activité (« Autre »).',
    path: ['typePrecision'],
  })
  .refine((v) => v.dateFin >= v.dateDebut, { message: 'La date de fin précède la date de début.', path: ['dateFin'] })
  .refine((v) => v.dateLivrable >= v.dateDebut, {
    message: 'La date du livrable précède la date de début.',
    path: ['dateLivrable'],
  });

export type EntreeActivite = z.input<typeof activiteSchema>;

export async function enregistrerActiviteAction(entree: EntreeActivite): Promise<ResultatActivite> {
  const acteur = await exigerActeur();
  const analyse = activiteSchema.safeParse(entree);

  if (!analyse.success) {
    return { erreur: analyse.error.issues[0]?.message ?? 'Saisie invalide.' };
  }

  const v = analyse.data;
  const groupe = await prisma.groupeActivite.findFirst({
    where: { id: v.groupeId, organisationId: acteur.organisationId, deletedAt: null },
    select: { id: true, structureId: true },
  });

  if (!groupe || !peutAgir(acteur, groupe.structureId)) {
    return { erreur: REFUS };
  }

  // Responsables : uniquement des membres de la structure qui suivent les activités.
  const responsableIds = [...new Set(v.responsableIds)];
  if (responsableIds.length > 0) {
    const valides = await prisma.utilisateur.count({
      where: {
        id: { in: responsableIds },
        organisationId: acteur.organisationId,
        structureId: groupe.structureId,
        role: 'POINT_FOCAL',
        suitActivites: true,
        actif: true,
        deletedAt: null,
      },
    });
    if (valides !== responsableIds.length) {
      return { erreur: 'Les responsables doivent être des membres de la structure qui suivent les activités.' };
    }
  }

  // Une activité terminée l'est entièrement.
  const avancement = v.statut === 'TERMINEE' ? 100 : v.avancement;

  const champs = {
    nom: v.nom,
    objectif: v.objectif,
    description: v.description,
    type: v.type,
    typePrecision: v.type === 'AUTRE' ? v.typePrecision : null,
    priorite: v.priorite,
    statut: v.statut,
    avancement,
    dateDebut: v.dateDebut,
    dateFin: v.dateFin,
    dateLivrable: v.dateLivrable,
    commentaire: v.commentaire,
  };

  if (v.id) {
    const existante = await prisma.activite.findFirst({
      where: { id: v.id, organisationId: acteur.organisationId, deletedAt: null },
      select: { id: true, structureId: true, groupeId: true, statut: true, avancement: true },
    });

    if (!existante || !peutAgir(acteur, existante.structureId)) {
      return { erreur: REFUS };
    }

    const suivi = accorderSuivi(
      existante,
      { statut: v.statut === existante.statut ? undefined : v.statut, avancement: v.avancement },
      await livrablesRestants(existante.id),
    ) as { statut: (typeof STATUTS)[number]; avancement: number };

    // Changer de groupe donne un nouveau numéro, donc un nouveau code.
    let numero: number | undefined;
    if (existante.groupeId !== groupe.id) {
      const dernier = await prisma.activite.aggregate({
        where: { groupeId: groupe.id, deletedAt: null },
        _max: { numero: true },
      });
      numero = (dernier._max.numero ?? 0) + 1;
    }

    await prisma.activite.update({
      where: { id: existante.id },
      data: {
        ...champs,
        ...suivi,
        groupeId: groupe.id,
        structureId: groupe.structureId,
        ...(numero ? { numero } : {}),
        responsables: {
          deleteMany: {},
          create: responsableIds.map((utilisateurId) => ({ utilisateurId })),
        },
      },
    });

    await journaliser(acteur, 'MODIFICATION_ACTIVITE', 'Activite', existante.id, champs);
    await tracerSuivi(acteur, existante.id, existante, suivi);
    revalider();
    return { succes: true, id: existante.id };
  }

  const dernier = await prisma.activite.aggregate({
    where: { groupeId: groupe.id, deletedAt: null },
    _max: { numero: true },
  });

  const creee = await prisma.activite.create({
    data: {
      ...champs,
      organisationId: acteur.organisationId,
      structureId: groupe.structureId,
      groupeId: groupe.id,
      numero: (dernier._max.numero ?? 0) + 1,
      createdById: acteur.id,
      responsables: { create: responsableIds.map((utilisateurId) => ({ utilisateurId })) },
      ...(v.livrable
        ? {
            livrables: {
              create: {
                titre: v.livrable.titre,
                type: v.livrable.type,
                description: v.livrable.description,
                datePrevue: v.dateLivrable,
              },
            },
          }
        : {}),
    },
    select: { id: true },
  });

  await journaliser(acteur, 'CREATION_ACTIVITE', 'Activite', creee.id, { nom: v.nom });
  revalider();
  return { succes: true, id: creee.id };
}

export async function supprimerActiviteAction(id: string): Promise<ResultatActivite> {
  const acteur = await exigerActeur();
  const activite = await prisma.activite.findFirst({
    where: { id, organisationId: acteur.organisationId, deletedAt: null },
    select: { id: true, structureId: true, nom: true },
  });

  if (!activite || !peutAgir(acteur, activite.structureId)) {
    return { erreur: REFUS };
  }

  await prisma.activite.update({ where: { id }, data: { deletedAt: new Date() } });
  await journaliser(acteur, 'SUPPRESSION_ACTIVITE', 'Activite', id, { nom: activite.nom });
  revalider();
  return { succes: true };
}

const suiviSchema = z.object({
  id: z.string().min(1),
  statut: z.enum(STATUTS).optional(),
  avancement: z.number().int().min(0).max(100).optional(),
  commentaire: texteOptionnel(1000),
});

/**
 * Point de suivi : avancement, statut et commentaire. Sert à la fiche, à la
 * liste et au tableau par statut. Rend l'état retenu et les livrables restants.
 */
export async function mettreAJourSuiviAction(
  entree: z.input<typeof suiviSchema>,
): Promise<ResultatActivite & { statut?: string; avancement?: number; restants?: number }> {
  const acteur = await exigerActeur();
  const analyse = suiviSchema.safeParse(entree);

  if (!analyse.success) {
    return { erreur: analyse.error.issues[0]?.message ?? 'Saisie invalide.' };
  }

  const v = analyse.data;
  const activite = await activiteAccessible(acteur, v.id);

  if (!activite) {
    return { erreur: REFUS };
  }

  const restants = await livrablesRestants(activite.id);
  const apres = accorderSuivi(activite, v, restants) as { statut: (typeof STATUTS)[number]; avancement: number };

  await prisma.activite.update({ where: { id: activite.id }, data: apres });
  await tracerSuivi(acteur, activite.id, activite, apres, v.commentaire);

  revalider();
  return { succes: true, ...apres, restants };
}

export type PointSuivi = {
  id: string;
  date: string;
  auteur: string;
  statut: string;
  avancement: number;
  avancementPrecedent: number;
  commentaire: string | null;
};

/** Historique des points de suivi d'une activité, du plus récent au plus ancien. */
export async function chargerHistoriqueSuiviAction(activiteId: string): Promise<PointSuivi[]> {
  const acteur = await exigerActeur();

  if (!(await activiteAccessible(acteur, activiteId))) {
    return [];
  }

  const points = await prisma.journalAudit.findMany({
    where: { organisationId: acteur.organisationId, entite: 'Activite', entiteId: activiteId, action: 'SUIVI_ACTIVITE' },
    select: { id: true, createdAt: true, avant: true, apres: true, utilisateur: { select: { nom: true, prenoms: true } } },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return points.map((p) => {
    const avant = p.avant as { avancement?: number } | null;
    const apres = p.apres as { statut?: string; avancement?: number; commentaire?: string | null } | null;
    return {
      id: p.id,
      date: p.createdAt.toISOString(),
      auteur: p.utilisateur ? `${p.utilisateur.prenoms} ${p.utilisateur.nom}` : 'Compte supprimé',
      statut: apres?.statut ?? '',
      avancement: apres?.avancement ?? 0,
      avancementPrecedent: avant?.avancement ?? 0,
      commentaire: apres?.commentaire ?? null,
    };
  });
}

// --------------------------------------------------------------- livrables

const livrableSchema = z.object({
  id: z.string().optional(),
  activiteId: z.string().min(1),
  titre: texte(250).min(2, 'Donnez un titre au livrable.'),
  description: texteOptionnel(2000),
  type: z.enum(TYPES_LIVRABLE),
  datePrevue: date,
});

async function activiteAccessible(acteur: Acteur, activiteId: string) {
  const activite = await prisma.activite.findFirst({
    where: { id: activiteId, organisationId: acteur.organisationId, deletedAt: null },
    select: { id: true, structureId: true, nom: true, statut: true, avancement: true },
  });

  return activite && peutAgir(acteur, activite.structureId) ? activite : null;
}

export async function enregistrerLivrableAction(entree: z.input<typeof livrableSchema>): Promise<ResultatActivite> {
  const acteur = await exigerActeur();
  const analyse = livrableSchema.safeParse(entree);

  if (!analyse.success) {
    return { erreur: analyse.error.issues[0]?.message ?? 'Saisie invalide.' };
  }

  const v = analyse.data;

  if (!(await activiteAccessible(acteur, v.activiteId))) {
    return { erreur: REFUS };
  }

  const champs = { titre: v.titre, description: v.description, type: v.type, datePrevue: v.datePrevue };

  if (v.id) {
    await prisma.livrableActivite.updateMany({
      where: { id: v.id, activiteId: v.activiteId, deletedAt: null },
      data: champs,
    });
  } else {
    await prisma.livrableActivite.create({ data: { ...champs, activiteId: v.activiteId } });
  }

  revalider();
  return { succes: true };
}

export async function supprimerLivrableAction(id: string): Promise<ResultatActivite> {
  const acteur = await exigerActeur();
  const livrable = await prisma.livrableActivite.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, activiteId: true },
  });

  if (!livrable || !(await activiteAccessible(acteur, livrable.activiteId))) {
    return { erreur: REFUS };
  }

  await prisma.livrableActivite.update({ where: { id }, data: { deletedAt: new Date() } });
  revalider();
  return { succes: true };
}

const EXTENSIONS_DOCUMENT = /\.(pdf|docx?|xlsx?|xls|csv|pptx?|odt|ods|odp|txt|png|jpe?g|zip)$/i;

function tailleMax(): number {
  const brut = Number(process.env.UPLOAD_TAILLE_MAX_OCTETS);
  return Number.isFinite(brut) && brut > 0 ? brut : 20 * 1024 * 1024;
}

/**
 * Remet un livrable : fichier, lien ou valeur selon son type, avec la date de
 * remise. Le statut de l'activité suit : « En cours » au premier livrable,
 * « Terminée » quand tous sont remis.
 */
export async function livrerLivrableAction(donnees: FormData): Promise<ResultatActivite> {
  const acteur = await exigerActeur();
  const id = String(donnees.get('livrableId') ?? '');
  const livrable = await prisma.livrableActivite.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, type: true, titre: true, activiteId: true, cheminFichier: true },
  });

  const activite = livrable ? await activiteAccessible(acteur, livrable.activiteId) : null;

  if (!livrable || !activite) {
    return { erreur: REFUS };
  }

  const dateSaisie = date.safeParse(String(donnees.get('dateLivraison') ?? ''));
  if (!dateSaisie.success) {
    return { erreur: 'Indiquez la date de remise du livrable.' };
  }

  const maj: {
    lien?: string | null;
    valeur?: string | null;
    unite?: string | null;
    cheminFichier?: string;
    nomFichier?: string;
    mimeFichier?: string;
    tailleFichier?: number;
  } = {};

  if (livrable.type === 'LIEN') {
    const lien = String(donnees.get('lien') ?? '').trim();
    try {
      const url = new URL(lien);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
    } catch {
      return { erreur: 'Saisissez une adresse web complète, commençant par https://' };
    }
    maj.lien = lien;
  } else if (livrable.type === 'VALEUR') {
    const valeur = String(donnees.get('valeur') ?? '').trim();
    if (!valeur) {
      return { erreur: 'Saisissez la valeur obtenue.' };
    }
    maj.valeur = valeur.slice(0, 500);
    maj.unite = String(donnees.get('unite') ?? '').trim().slice(0, 50) || null;
  } else {
    const fichier = donnees.get('fichier');
    if (!(fichier instanceof File) || fichier.size === 0) {
      if (!livrable.cheminFichier) {
        return { erreur: 'Choisissez le fichier à déposer.' };
      }
    } else {
      if (fichier.size > tailleMax()) {
        return { erreur: `Le fichier dépasse ${Math.round(tailleMax() / 1024 / 1024)} Mo.` };
      }
      if (!EXTENSIONS_DOCUMENT.test(fichier.name)) {
        return { erreur: 'Format non accepté : PDF, Word, Excel, PowerPoint, CSV, images ou ZIP.' };
      }
      const nomPropre = fichier.name.normalize('NFD').replace(/[^\w.-]+/g, '_').slice(-80);
      const chemin = `activites/${acteur.organisationId}/${activite.id}/${livrable.id}-${Date.now()}-${nomPropre}`;
      const resultat = await televerser(chemin, await fichier.arrayBuffer(), fichier.type || 'application/octet-stream');
      if (!resultat.ok) {
        return { erreur: resultat.erreur };
      }
      if (livrable.cheminFichier) {
        await supprimer(livrable.cheminFichier).catch(() => undefined);
      }
      Object.assign(maj, {
        cheminFichier: chemin,
        nomFichier: fichier.name,
        mimeFichier: fichier.type || 'application/octet-stream',
        tailleFichier: fichier.size,
      });
    }
  }

  await prisma.livrableActivite.update({
    where: { id: livrable.id },
    data: { ...maj, dateLivraison: dateSaisie.data, livreParId: acteur.id, livreAt: new Date() },
  });

  // Le statut suit les livrables, sauf décision contraire déjà prise.
  const restants = await livrablesRestants(activite.id);
  if (activite.statut !== 'ANNULEE' && activite.statut !== 'SUSPENDUE') {
    const apres =
      restants === 0
        ? { statut: 'TERMINEE' as const, avancement: 100 }
        : {
            statut: activite.statut === 'NON_DEMARREE' ? ('EN_COURS' as const) : activite.statut,
            avancement: activite.avancement,
          };
    await prisma.activite.update({ where: { id: activite.id }, data: apres });
    await tracerSuivi(acteur, activite.id, activite, apres, `Livrable remis : ${livrable.titre}`);
  }

  await notifier(
    await encadrementDe(acteur.organisationId, activite.structureId),
    {
      type: 'LIVRABLE_ACTIVITE',
      titre: `Livrable remis : ${livrable.titre}`,
      message: `${activite.nom}${restants === 0 ? ' — tous les livrables sont remis.' : ''}`,
      lien: `/activites?activite=${activite.id}`,
    },
    acteur.id,
  );

  await journaliser(acteur, 'LIVRAISON_ACTIVITE', 'LivrableActivite', livrable.id, { titre: livrable.titre });
  revalider();
  return { succes: true };
}

/** Annule une remise faite par erreur : le livrable redevient attendu. */
export async function annulerLivraisonAction(id: string): Promise<ResultatActivite> {
  const acteur = await exigerActeur();
  const livrable = await prisma.livrableActivite.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, activiteId: true },
  });
  const activite = livrable ? await activiteAccessible(acteur, livrable.activiteId) : null;

  if (!livrable || !activite) {
    return { erreur: REFUS };
  }

  await prisma.livrableActivite.update({
    where: { id },
    data: { dateLivraison: null, livreAt: null, livreParId: null },
  });
  if (activite.statut === 'TERMINEE') {
    await prisma.activite.update({ where: { id: activite.id }, data: { statut: 'EN_COURS' } });
    await tracerSuivi(acteur, activite.id, activite, { statut: 'EN_COURS', avancement: activite.avancement }, 'Remise d’un livrable annulée');
  }
  revalider();
  return { succes: true };
}
