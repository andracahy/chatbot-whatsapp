-- CreateEnum
CREATE TYPE "AiActor" AS ENUM ('USER', 'CRON', 'SYSTEM');

-- CreateEnum
CREATE TYPE "InsightSeverity" AS ENUM ('INFO', 'WARN', 'CRIT');

-- CreateEnum
CREATE TYPE "InsightState" AS ENUM ('OPEN', 'ACK');

-- CreateTable
CREATE TABLE "AiActionLog" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorType" "AiActor" NOT NULL DEFAULT 'SYSTEM',
    "actorId" TEXT,
    "subjectId" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiActionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Insight" (
    "id" TEXT NOT NULL,
    "botId" TEXT,
    "kind" TEXT NOT NULL,
    "severity" "InsightSeverity" NOT NULL DEFAULT 'INFO',
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "metric" TEXT,
    "value" DOUBLE PRECISION,
    "baseline" DOUBLE PRECISION,
    "narrative" TEXT,
    "state" "InsightState" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Insight_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiActionLog_action_createdAt_idx" ON "AiActionLog"("action", "createdAt");

-- CreateIndex
CREATE INDEX "Insight_state_createdAt_idx" ON "Insight"("state", "createdAt");

-- CreateIndex
CREATE INDEX "Insight_botId_idx" ON "Insight"("botId");
