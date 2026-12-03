import type { Metadata } from 'next';

import Link from 'next/link';
import { BookOpen, Download, Palette } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { exigerActeur } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { adressePhoto } from '@/components/avatar-utilisateur';
import { EnTeteProfil } from './en-tete-profil';
import { FormulairesProfil } from './formulaires-profil';
import { ReglagesMailsAutomatiques } from './reglages-mails';

const LIBELLE_ROLE = {
  SUPER_ADMIN: 'Super administrateur',
  ADMIN: 'Administrateur',
  POINT_FOCAL: 'Point focal',
} as const;

export const metadata: Metadata = {
  title: 'Mon profil — DIFFUSIO',
};

export default async function PageProfil() {
  const acteur = await exigerActeur();

  const utilisateur = await prisma.utilisateur.findUniqueOrThrow({
    where: { id: acteur.id },
    select: {
      id: true,
      photoMimeType: true,
      photoMajAt: true,
      nom: true,
      prenoms: true,
      email: true,
      telephone: true,
      fonction: true,
      emailSuperieur: true,
      emailReception: true,
      role: true,
      derniereConnexion: true,
      structure: { select: { nom: true, sigle: true } },
    },
  });

  const reglagesMails =
    acteur.role === 'SUPER_ADMIN'
      ? await prisma.organisation.findUniqueOrThrow({
          where: { id: acteur.organisationId },
          select: {
            mailsRappelsActifs: true,
            mailsRetardsActifs: true,
            mailsMiseEnLigneActifs: true,
            mailsJoursOuvres: true,
            joursRappel: true,
            frequenceRelanceRetardJours: true,
          },
        })
      : null;

  return (
    <div className="mx-auto max-w-4xl">
      <EnTeteProfil
        photo={adressePhoto(utilisateur)}
        nomComplet={`${utilisateur.prenoms} ${utilisateur.nom}`}
        role={LIBELLE_ROLE[utilisateur.role]}
        fonction={utilisateur.fonction}
        email={utilisateur.email}
        structure={utilisateur.structure ? `${utilisateur.structure.nom} (${utilisateur.structure.sigle})` : null}
        derniereConnexion={utilisateur.derniereConnexion?.toISOString() ?? null}
      />

      {/* La documentation, pour tous : en ligne ou en PDF. */}
      <Card data-carte-documentation className="mb-6 overflow-hidden">
        <CardContent className="flex flex-wrap items-center gap-4 py-1">
          <span
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-[var(--elevation-2)]"
            style={{ backgroundImage: 'var(--gradient-primaire)' }}
            aria-hidden
          >
            <BookOpen className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">Documentation de la plateforme</p>
            <p className="text-sm text-muted-foreground">
              Le guide complet, rubrique par rubrique, avec des captures annotées étape par étape.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <a href={`/api/documentation/pdf?role=${acteur.role}`} download>
                <Download aria-hidden />
                PDF
              </a>
            </Button>
            <Button asChild>
              <Link href="/documentation">Consulter</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* The theme belongs to the organisation, so only its main administrator
          sets it — from here, where they look for their own settings. */}
      {acteur.role === 'SUPER_ADMIN' && (
        <Card className="mb-6 overflow-hidden">
          <CardContent className="flex flex-wrap items-center gap-4 py-1">
            <span
              className="flex size-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-[var(--elevation-2)]"
              style={{ backgroundImage: 'var(--gradient-primaire)' }}
              aria-hidden
            >
              <Palette className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">Thème et couleurs du site</p>
              <p className="text-sm text-muted-foreground">
                Couleurs dominantes, logo, police et style. Le site, les e-mails
                et les rapports PDF et Excel suivent ce choix.
              </p>
              <div className="mt-2 flex gap-1.5" aria-hidden>
                {['--couleur-primaire', '--couleur-secondaire', '--couleur-accent'].map((variable) => (
                  <span key={variable} className="size-5 rounded-full ring-2 ring-card shadow" style={{ background: `var(${variable})` }} />
                ))}
              </div>
            </div>
            <Button asChild>
              <Link href="/apparence">Personnaliser</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {reglagesMails && <ReglagesMailsAutomatiques initial={reglagesMails} />}

      <FormulairesProfil
        utilisateur={{
          ...utilisateur,
          structure: utilisateur.structure
            ? `${utilisateur.structure.nom} (${utilisateur.structure.sigle})`
            : null,
          derniereConnexion:
            utilisateur.derniereConnexion?.toISOString() ?? null,
        }}
      />
    </div>
  );
}
