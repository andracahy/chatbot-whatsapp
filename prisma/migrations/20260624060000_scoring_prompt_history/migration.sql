-- Riwayat versi prompt penilaian (rollback + audit).
CREATE TABLE "ScoringPromptVersion" (
    "id" TEXT NOT NULL,
    "role" "BotRole" NOT NULL,
    "version" INTEGER NOT NULL,
    "systemPrompt" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScoringPromptVersion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ScoringPromptVersion_role_version_key" ON "ScoringPromptVersion"("role", "version");
CREATE INDEX "ScoringPromptVersion_role_createdAt_idx" ON "ScoringPromptVersion"("role", "createdAt");

-- Seed: prompt AKTIF yang sudah ada masuk ke riwayat sebagai versi pertamanya,
-- supaya daftar versi tak kosong saat fitur baru menyala.
INSERT INTO "ScoringPromptVersion" ("id", "role", "version", "systemPrompt", "updatedBy", "createdAt")
SELECT gen_random_uuid()::text, "role", "version", "systemPrompt", "updatedBy", "updatedAt"
FROM "ScoringPrompt";
