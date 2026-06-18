-- CreateEnum
CREATE TYPE "DeadAirState" AS ENUM ('OPEN', 'RESOLVED');

-- AlterTable
ALTER TABLE "ResponseMetric" ADD COLUMN     "businessHoursMs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "withinBusinessHours" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "DeadAirIncident" (
    "id" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "remoteJid" TEXT NOT NULL,
    "lastInboundAt" TIMESTAMP(3) NOT NULL,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "businessHoursElapsedMs" INTEGER NOT NULL,
    "state" "DeadAirState" NOT NULL DEFAULT 'OPEN',

    CONSTRAINT "DeadAirIncident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BotPerformanceSnapshot" (
    "id" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "metricCount" INTEGER NOT NULL,
    "breaches" INTEGER NOT NULL,
    "medianMs" INTEGER NOT NULL,
    "p95Ms" INTEGER NOT NULL,
    "compliancePct" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BotPerformanceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeadAirIncident_botId_detectedAt_idx" ON "DeadAirIncident"("botId", "detectedAt");

-- CreateIndex
CREATE INDEX "DeadAirIncident_state_idx" ON "DeadAirIncident"("state");

-- CreateIndex
CREATE UNIQUE INDEX "DeadAirIncident_conversationId_lastInboundAt_key" ON "DeadAirIncident"("conversationId", "lastInboundAt");

-- CreateIndex
CREATE INDEX "BotPerformanceSnapshot_botId_date_idx" ON "BotPerformanceSnapshot"("botId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "BotPerformanceSnapshot_botId_date_key" ON "BotPerformanceSnapshot"("botId", "date");
