-- Robustness scheduler scoring:
-- 1) status terminal SKIPPED untuk transkrip yang tak bisa dinilai (mis. < 2 turn)
-- 2) kolom attempts untuk cap retry FAILED (cegah retry tak terbatas di scheduler)

ALTER TYPE "ScoreStatus" ADD VALUE IF NOT EXISTS 'SKIPPED';

ALTER TABLE "TranscriptScore" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
