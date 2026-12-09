-- Precision libre du type « Autre »
ALTER TABLE "activites" ADD COLUMN "typePrecision" TEXT;

-- Plusieurs responsables par activite
CREATE TABLE "activites_responsables" (
    "activiteId" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    CONSTRAINT "activites_responsables_pkey" PRIMARY KEY ("activiteId","utilisateurId")
);
CREATE INDEX "activites_responsables_utilisateurId_idx" ON "activites_responsables"("utilisateurId");
ALTER TABLE "activites_responsables" ADD CONSTRAINT "activites_responsables_activiteId_fkey" FOREIGN KEY ("activiteId") REFERENCES "activites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "activites_responsables" ADD CONSTRAINT "activites_responsables_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reprise du responsable unique deja saisi
INSERT INTO "activites_responsables" ("activiteId", "utilisateurId")
SELECT "id", "responsableId" FROM "activites" WHERE "responsableId" IS NOT NULL
ON CONFLICT DO NOTHING;
