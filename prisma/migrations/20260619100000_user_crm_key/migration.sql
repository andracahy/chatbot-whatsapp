-- CRM SmartJMP API key per-user (terenkripsi)
ALTER TABLE "User" ADD COLUMN "crmApiKey" TEXT;
ALTER TABLE "User" ADD COLUMN "crmApiKeyUpdatedAt" TIMESTAMP(3);
