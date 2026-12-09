-- MAISON DAMAS baseline for Prisma 6.12 / PostgreSQL 17.
-- Review and back up the target database before running migrations in production.
CREATE TYPE "Role" AS ENUM ('CUSTOMER', 'PROVIDER', 'ADMIN');
CREATE TYPE "Gender" AS ENUM ('WOMEN', 'MEN', 'UNISEX');
CREATE TYPE "Fulfillment" AS ENUM ('READY_TO_SHIP', 'ON_DEMAND_IMPORT', 'BESPOKE_TAILORED');
CREATE TYPE "GarmentCategory" AS ENUM ('COATS', 'SUITS', 'EVENING', 'ABAYAS', 'BLAZERS', 'DRESSES', 'ACCESSORIES', 'SHIRTS', 'OTHER');
CREATE TYPE "RequestStatus" AS ENUM ('SUBMITTED', 'QUOTED', 'AWAITING_DEPOSIT', 'IN_PROGRESS', 'QC_PENDING', 'SHIPPED', 'DELIVERED', 'DISPUTED', 'CANCELLED');
CREATE TYPE "QuoteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');
CREATE TYPE "TopupStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');
CREATE TYPE "EscrowStatus" AS ENUM ('HELD', 'RELEASED', 'REFUNDED');
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'REFUNDED', 'RELEASED');
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'DONE', 'FAILED');

CREATE TABLE "User" (
  "id" TEXT NOT NULL, "email" TEXT NOT NULL, "displayName" TEXT NOT NULL,
  "role" "Role" NOT NULL DEFAULT 'CUSTOMER', "phone" TEXT,
  "whatsappOptIn" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

CREATE TABLE "RefreshSession" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "lastUsedAt" TIMESTAMP(3),
  CONSTRAINT "RefreshSession_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RefreshSession_userId_revokedAt_idx" ON "RefreshSession"("userId", "revokedAt");
ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MeasurementProfile" (
  "userId" TEXT NOT NULL, "values" JSONB NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MeasurementProfile_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "MeasurementProfile" ADD CONSTRAINT "MeasurementProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "Product" (
  "id" TEXT NOT NULL, "slug" TEXT NOT NULL, "titleAr" TEXT NOT NULL,
  "subtitleAr" TEXT NOT NULL, "descriptionAr" TEXT NOT NULL, "brand" TEXT NOT NULL,
  "category" "GarmentCategory" NOT NULL, "gender" "Gender" NOT NULL,
  "fulfillment" "Fulfillment" NOT NULL, "fabric" TEXT NOT NULL,
  "careNotes" TEXT NOT NULL, "priceUsd" DECIMAL(12,2) NOT NULL,
  "depositPercent" INTEGER NOT NULL DEFAULT 30, "leadDaysMin" INTEGER NOT NULL,
  "leadDaysMax" INTEGER NOT NULL, "heroImageUrl" TEXT NOT NULL,
  "inStock" BOOLEAN NOT NULL DEFAULT true, "isPublished" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Product_slug_key" ON "Product"("slug");
CREATE INDEX "Product_gender_fulfillment_isPublished_idx" ON "Product"("gender", "fulfillment", "isPublished");
CREATE INDEX "Product_brand_category_idx" ON "Product"("brand", "category");

CREATE TABLE "Request" (
  "id" TEXT NOT NULL, "customerId" TEXT NOT NULL, "productId" TEXT,
  "title" TEXT NOT NULL, "description" TEXT NOT NULL, "imageKey" TEXT,
  "gender" "Gender" NOT NULL, "fulfillment" "Fulfillment" NOT NULL,
  "governorate" TEXT NOT NULL, "preferences" JSONB NOT NULL,
  "measurements" JSONB, "aiStructuredSpec" JSONB NOT NULL,
  "status" "RequestStatus" NOT NULL DEFAULT 'SUBMITTED', "acceptedQuoteId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Request_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Request_acceptedQuoteId_key" ON "Request"("acceptedQuoteId");
CREATE INDEX "Request_customerId_createdAt_idx" ON "Request"("customerId", "createdAt");
CREATE INDEX "Request_status_createdAt_idx" ON "Request"("status", "createdAt");
ALTER TABLE "Request" ADD CONSTRAINT "Request_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Request" ADD CONSTRAINT "Request_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "Quote" (
  "id" TEXT NOT NULL, "requestId" TEXT NOT NULL, "providerId" TEXT NOT NULL,
  "priceUsd" DECIMAL(12,2) NOT NULL, "depositPercent" INTEGER NOT NULL,
  "estimatedDays" INTEGER NOT NULL, "notes" TEXT NOT NULL,
  "status" "QuoteStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Quote_requestId_status_idx" ON "Quote"("requestId", "status");
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Wallet" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL,
  "availableUsd" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "escrowUsd" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Wallet_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Wallet_userId_key" ON "Wallet"("userId");
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "WalletTransaction" (
  "id" TEXT NOT NULL, "walletId" TEXT NOT NULL, "type" TEXT NOT NULL,
  "amountUsd" DECIMAL(12,2) NOT NULL, "availableAfter" DECIMAL(12,2) NOT NULL,
  "escrowAfter" DECIMAL(12,2) NOT NULL, "idempotencyKey" TEXT NOT NULL,
  "referenceId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WalletTransaction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WalletTransaction_idempotencyKey_key" ON "WalletTransaction"("idempotencyKey");
CREATE INDEX "WalletTransaction_walletId_createdAt_idx" ON "WalletTransaction"("walletId", "createdAt");
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "TopupRequest" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "amountUsd" DECIMAL(12,2) NOT NULL,
  "note" TEXT, "status" "TopupStatus" NOT NULL DEFAULT 'PENDING',
  "externalReference" TEXT, "reviewedById" TEXT, "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TopupRequest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TopupRequest_externalReference_key" ON "TopupRequest"("externalReference");
CREATE INDEX "TopupRequest_userId_createdAt_idx" ON "TopupRequest"("userId", "createdAt");
CREATE INDEX "TopupRequest_status_createdAt_idx" ON "TopupRequest"("status", "createdAt");
ALTER TABLE "TopupRequest" ADD CONSTRAINT "TopupRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "EscrowHold" (
  "id" TEXT NOT NULL, "requestId" TEXT NOT NULL, "customerId" TEXT NOT NULL,
  "providerId" TEXT NOT NULL, "amountUsd" DECIMAL(12,2) NOT NULL,
  "status" "EscrowStatus" NOT NULL DEFAULT 'HELD',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "settledAt" TIMESTAMP(3), CONSTRAINT "EscrowHold_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EscrowHold_requestId_key" ON "EscrowHold"("requestId");
ALTER TABLE "EscrowHold" ADD CONSTRAINT "EscrowHold_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Dispute" (
  "id" TEXT NOT NULL, "requestId" TEXT NOT NULL, "customerId" TEXT NOT NULL,
  "reason" TEXT NOT NULL, "resolution" TEXT,
  "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
  "resolvedById" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3), CONSTRAINT "Dispute_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Dispute_requestId_key" ON "Dispute"("requestId");
CREATE INDEX "Dispute_status_createdAt_idx" ON "Dispute"("status", "createdAt");
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "OutboxEvent" (
  "id" TEXT NOT NULL, "topic" TEXT NOT NULL, "aggregateId" TEXT NOT NULL,
  "payload" JSONB NOT NULL, "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedAt" TIMESTAMP(3), "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3), CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OutboxEvent_status_availableAt_idx" ON "OutboxEvent"("status", "availableAt");

CREATE TABLE "NotificationDelivery" (
  "id" TEXT NOT NULL, "eventId" TEXT NOT NULL, "channel" TEXT NOT NULL,
  "recipientId" TEXT NOT NULL, "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "sentAt" TIMESTAMP(3), "lastError" TEXT,
  CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "NotificationDelivery_eventId_channel_recipientId_key" ON "NotificationDelivery"("eventId", "channel", "recipientId");

CREATE TABLE "QualityInspection" (
  "id" TEXT NOT NULL, "requestId" TEXT NOT NULL, "inspectedById" TEXT NOT NULL,
  "specificationMatched" BOOLEAN NOT NULL,
  "authenticityChecked" BOOLEAN NOT NULL,
  "notes" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "QualityInspection_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "QualityInspection_requestId_key" ON "QualityInspection"("requestId");
ALTER TABLE "QualityInspection" ADD CONSTRAINT "QualityInspection_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Additional DB-level guards for financial integrity (Prisma schema does not model CHECK).
ALTER TABLE "Wallet" ADD CONSTRAINT "wallet_nonnegative" CHECK ("availableUsd" >= 0 AND "escrowUsd" >= 0);
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "wallet_transaction_positive" CHECK ("amountUsd" > 0);
ALTER TABLE "EscrowHold" ADD CONSTRAINT "escrow_amount_positive" CHECK ("amountUsd" > 0);
ALTER TABLE "TopupRequest" ADD CONSTRAINT "topup_amount_positive" CHECK ("amountUsd" > 0);
ALTER TABLE "Quote" ADD CONSTRAINT "quote_valid_amount" CHECK ("priceUsd" > 0 AND "depositPercent" BETWEEN 10 AND 100 AND "estimatedDays" > 0);
