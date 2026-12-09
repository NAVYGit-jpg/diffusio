import { canAccessStructure } from '@/lib/auth/permissions';
import { exigerActeur } from '@/lib/auth/session';
import { urlSignee } from '@/lib/livrables/stockage';
import { prisma } from '@/lib/prisma';

/**
 * Téléchargement du document d'un livrable d'activité : vérifie le périmètre,
 * puis redirige vers un lien signé de courte durée.
 */
export async function GET(_requete: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const acteur = await exigerActeur();
  const { id } = await params;

  const livrable = await prisma.livrableActivite.findFirst({
    where: { id, deletedAt: null, activite: { organisationId: acteur.organisationId, deletedAt: null } },
    select: { cheminFichier: true, activite: { select: { structureId: true } } },
  });

  if (!livrable?.cheminFichier || !canAccessStructure(acteur, livrable.activite.structureId)) {
    return new Response('Document introuvable.', { status: 404 });
  }

  const url = await urlSignee(livrable.cheminFichier);

  return url ? Response.redirect(url, 302) : new Response('Lien indisponible.', { status: 502 });
}
