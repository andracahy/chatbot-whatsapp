-- CreateEnum
CREATE TYPE "ScoreStatus" AS ENUM ('PENDING', 'SCORING', 'SCORED', 'FAILED');

-- AlterTable
ALTER TABLE "TranscriptScore" ADD COLUMN     "error" TEXT,
ADD COLUMN     "status" "ScoreStatus" NOT NULL DEFAULT 'SCORED';

-- CreateTable
CREATE TABLE "ScoringPrompt" (
    "role" "BotRole" NOT NULL,
    "systemPrompt" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScoringPrompt_pkey" PRIMARY KEY ("role")
);

-- CreateIndex
CREATE INDEX "TranscriptScore_status_idx" ON "TranscriptScore"("status");
