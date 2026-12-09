-- CreateEnum
CREATE TYPE "TypeActivite" AS ENUM ('ENQUETE', 'COLLECTE', 'TRAITEMENT', 'ANALYSE', 'PRODUCTION', 'DIFFUSION', 'FORMATION', 'ATELIER', 'REUNION', 'MISSION', 'ETUDE', 'ADMINISTRATIF', 'AUTRE');

-- CreateEnum
CREATE TYPE "PrioriteActivite" AS ENUM ('BASSE', 'NORMALE', 'HAUTE', 'CRITIQUE');

-- CreateEnum
CREATE TYPE "StatutActivite" AS ENUM ('NON_DEMARREE', 'EN_COURS', 'SUSPENDUE', 'TERMINEE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "TypeLivrable" AS ENUM ('DOCUMENT', 'LIEN', 'VALEUR');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TypeEnvoiEmail" ADD VALUE 'RAPPEL_ACTIVITE';
ALTER TYPE "TypeEnvoiEmail" ADD VALUE 'RELANCE_ACTIVITE';

-- AlterTable
ALTER TABLE "utilisateurs" ADD COLUMN     "suitActivites" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "suitIndicateurs" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "suitPublications" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "journal_email" ADD COLUMN     "livrableActiviteId" TEXT;

-- CreateTable
CREATE TABLE "groupes_activites" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "structureId" TEXT NOT NULL,
    "parentId" TEXT,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "prefixeCode" TEXT,
    "numero" INTEGER NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "groupes_activites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activites" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "structureId" TEXT NOT NULL,
    "groupeId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "nom" TEXT NOT NULL,
    "objectif" TEXT,
    "description" TEXT,
    "type" "TypeActivite" NOT NULL DEFAULT 'AUTRE',
    "priorite" "PrioriteActivite" NOT NULL DEFAULT 'NORMALE',
    "statut" "StatutActivite" NOT NULL DEFAULT 'NON_DEMARREE',
    "avancement" INTEGER NOT NULL DEFAULT 0,
    "dateDebut" DATE NOT NULL,
    "dateFin" DATE NOT NULL,
    "dateLivrable" DATE NOT NULL,
    "responsableId" TEXT,
    "commentaire" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "activites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "livrables_activites" (
    "id" TEXT NOT NULL,
    "activiteId" TEXT NOT NULL,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "type" "TypeLivrable" NOT NULL,
    "datePrevue" DATE NOT NULL,
    "dateLivraison" DATE,
    "lien" TEXT,
    "valeur" TEXT,
    "unite" TEXT,
    "cheminFichier" TEXT,
    "nomFichier" TEXT,
    "mimeFichier" TEXT,
    "tailleFichier" INTEGER,
    "livreParId" TEXT,
    "livreAt" TIMESTAMP(3),
    "derniereRelanceAt" TIMESTAMP(3),
    "nombreRelances" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "livrables_activites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "groupes_activites_organisationId_structureId_idx" ON "groupes_activites"("organisationId", "structureId");

-- CreateIndex
CREATE INDEX "groupes_activites_parentId_idx" ON "groupes_activites"("parentId");

-- CreateIndex
CREATE INDEX "activites_organisationId_structureId_idx" ON "activites"("organisationId", "structureId");

-- CreateIndex
CREATE INDEX "activites_groupeId_idx" ON "activites"("groupeId");

-- CreateIndex
CREATE INDEX "livrables_activites_activiteId_idx" ON "livrables_activites"("activiteId");

-- CreateIndex
CREATE INDEX "livrables_activites_datePrevue_idx" ON "livrables_activites"("datePrevue");

-- CreateIndex
CREATE UNIQUE INDEX "journal_email_livrableActiviteId_typeEnvoi_jourEnvoi_key" ON "journal_email"("livrableActiviteId", "typeEnvoi", "jourEnvoi");

-- AddForeignKey
ALTER TABLE "journal_email" ADD CONSTRAINT "journal_email_livrableActiviteId_fkey" FOREIGN KEY ("livrableActiviteId") REFERENCES "livrables_activites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "groupes_activites" ADD CONSTRAINT "groupes_activites_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "groupes_activites" ADD CONSTRAINT "groupes_activites_structureId_fkey" FOREIGN KEY ("structureId") REFERENCES "structures"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "groupes_activites" ADD CONSTRAINT "groupes_activites_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "groupes_activites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activites" ADD CONSTRAINT "activites_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activites" ADD CONSTRAINT "activites_structureId_fkey" FOREIGN KEY ("structureId") REFERENCES "structures"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activites" ADD CONSTRAINT "activites_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "groupes_activites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activites" ADD CONSTRAINT "activites_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "livrables_activites" ADD CONSTRAINT "livrables_activites_activiteId_fkey" FOREIGN KEY ("activiteId") REFERENCES "activites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

