-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'OPERATOR');

-- CreateEnum
CREATE TYPE "AccessScope" AS ENUM ('GLOBAL', 'PER_BOT');

-- AlterTable
ALTER TABLE "Bot" ADD COLUMN     "groupMentionEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "workingHours" JSONB;

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "lastGreetedAt" TIMESTAMP(3),
ADD COLUMN     "memoryResetAt" TIMESTAMP(3),
ADD COLUMN     "takenOver" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "unreadCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "editedAt" TIMESTAMP(3),
ADD COLUMN     "revoked" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "allBotsAccess" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "allowedBots" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "allowedPages" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "displayName" TEXT,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "lastLoginAt" TIMESTAMP(3),
ADD COLUMN     "role" "UserRole" NOT NULL DEFAULT 'OPERATOR';

-- CreateTable
CREATE TABLE "AccessControl" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "scope" "AccessScope" NOT NULL DEFAULT 'GLOBAL',
    "botId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessControl_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlaConfig" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "warningMs" INTEGER NOT NULL DEFAULT 180000,
    "breachMs" INTEGER NOT NULL DEFAULT 300000,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlaConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlaExclusion" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "scope" "AccessScope" NOT NULL DEFAULT 'GLOBAL',
    "botId" TEXT,
    "label" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SlaExclusion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageClassification" (
    "id" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "intent" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "needsHuman" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL,
    "model" TEXT,
    "latencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageClassification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppContact" (
    "botId" TEXT NOT NULL,
    "jid" TEXT NOT NULL,
    "lid" TEXT,
    "phoneNumber" TEXT,
    "name" TEXT,
    "notify" TEXT,
    "verifiedName" TEXT,
    "imgUrl" TEXT,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppContact_pkey" PRIMARY KEY ("botId","jid")
);

-- CreateTable
CREATE TABLE "KnowledgeChunk" (
    "id" TEXT NOT NULL,
    "botId" TEXT,
    "source" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResponseMetric" (
    "id" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "inboundAt" TIMESTAMP(3) NOT NULL,
    "replyAt" TIMESTAMP(3) NOT NULL,
    "responseMs" INTEGER NOT NULL,
    "breached" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResponseMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TranscriptScore" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "scores" JSONB NOT NULL,
    "reasoning" TEXT,
    "messageCount" INTEGER NOT NULL,
    "scoredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TranscriptScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccessControl_scope_botId_idx" ON "AccessControl"("scope", "botId");

-- CreateIndex
CREATE INDEX "AccessControl_identifier_idx" ON "AccessControl"("identifier");

-- CreateIndex
CREATE INDEX "SlaExclusion_scope_botId_idx" ON "SlaExclusion"("scope", "botId");

-- CreateIndex
CREATE INDEX "SlaExclusion_identifier_idx" ON "SlaExclusion"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "MessageClassification_messageId_key" ON "MessageClassification"("messageId");

-- CreateIndex
CREATE INDEX "MessageClassification_botId_createdAt_idx" ON "MessageClassification"("botId", "createdAt");

-- CreateIndex
CREATE INDEX "WhatsAppContact_botId_phoneNumber_idx" ON "WhatsAppContact"("botId", "phoneNumber");

-- CreateIndex
CREATE INDEX "KnowledgeChunk_botId_idx" ON "KnowledgeChunk"("botId");

-- CreateIndex
CREATE INDEX "ResponseMetric_botId_createdAt_idx" ON "ResponseMetric"("botId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TranscriptScore_conversationId_key" ON "TranscriptScore"("conversationId");

-- CreateIndex
CREATE INDEX "TranscriptScore_botId_scoredAt_idx" ON "TranscriptScore"("botId", "scoredAt");
