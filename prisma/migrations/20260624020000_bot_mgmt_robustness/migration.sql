-- AlterEnum: status fatal untuk manajemen bot (conflict/forbidden/badSession)
ALTER TYPE "BotStatus" ADD VALUE 'ERROR';

-- AlterTable: observability koneksi bot
ALTER TABLE "Bot" ADD COLUMN     "lastConnectedAt" TIMESTAMP(3),
ADD COLUMN     "lastDisconnectReason" TEXT,
ADD COLUMN     "lastError" TEXT,
ADD COLUMN     "reconnectAttempts" INTEGER NOT NULL DEFAULT 0;

-- AlterTable: temperature tidak lagi per-bot (override per-intent di lib/ai/intent.ts)
ALTER TABLE "BotAiConfig" DROP COLUMN "temperature";
