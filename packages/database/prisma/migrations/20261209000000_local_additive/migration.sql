ALTER TABLE "User" ADD COLUMN "externalSubject" TEXT;
ALTER TABLE "User" ADD COLUMN "externalCompanyId" TEXT;
ALTER TABLE "User" ADD COLUMN "disabledAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "User_externalSubject_key" ON "User"("externalSubject");
ALTER TABLE "OutboxEvent" ADD COLUMN "lockedBy" TEXT;
CREATE TABLE "ProductDraft" (
  "id" TEXT NOT NULL, "ownerId" TEXT NOT NULL, "companyId" TEXT,
  "legacyProductId" TEXT, "version" INTEGER NOT NULL DEFAULT 1, "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "spec" JSONB NOT NULL, "aiSource" TEXT NOT NULL,
  "reviewedAt" TIMESTAMP(3), "reviewedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductDraft_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductDraft_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ProductDraft_state_check" CHECK ("status" IN ('DRAFT','REVIEWED','PUBLISHING','PUBLISHED'))
);
CREATE INDEX "ProductDraft_ownerId_createdAt_idx" ON "ProductDraft"("ownerId","createdAt");
CREATE TABLE "MediaAsset" (
  "id" TEXT NOT NULL, "ownerId" TEXT NOT NULL, "key" TEXT NOT NULL,
  "uploadKey" TEXT NOT NULL, "expectedSize" INTEGER NOT NULL,
  "expectedMime" TEXT NOT NULL, "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MediaAsset_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "MediaAsset_size_check" CHECK ("expectedSize" > 0 AND "expectedSize" <= 8000000)
);
CREATE UNIQUE INDEX "MediaAsset_key_key" ON "MediaAsset"("key");
CREATE UNIQUE INDEX "MediaAsset_uploadKey_key" ON "MediaAsset"("uploadKey");
CREATE INDEX "MediaAsset_ownerId_createdAt_idx" ON "MediaAsset"("ownerId","createdAt");

ALTER TABLE "Request" ADD COLUMN "countryCode" TEXT NOT NULL DEFAULT 'SY';
ALTER TABLE "Request" ADD COLUMN "shareForQuotes" BOOLEAN NOT NULL DEFAULT false;
