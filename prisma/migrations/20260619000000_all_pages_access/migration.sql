-- AlterTable: flag akses semua halaman (mirror allBotsAccess)
ALTER TABLE "User" ADD COLUMN "allPagesAccess" BOOLEAN NOT NULL DEFAULT true;

-- Backfill: operator yang sudah punya daftar halaman spesifik bukan akses-semua.
UPDATE "User" SET "allPagesAccess" = false WHERE cardinality("allowedPages") > 0;
