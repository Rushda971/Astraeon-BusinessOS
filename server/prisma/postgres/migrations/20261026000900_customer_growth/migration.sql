CREATE TYPE "PromotionDiscountType" AS ENUM ('PERCENT', 'FIXED');
CREATE TYPE "LoyaltyEntryType" AS ENUM ('EARN', 'REVERSAL');

CREATE TABLE "customer_profiles" (
  "id" SERIAL NOT NULL,
  "restaurantId" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "emailNormalized" TEXT NOT NULL,
  "phone" TEXT,
  "loyaltyPoints" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "promotion_campaigns" (
  "id" SERIAL NOT NULL,
  "restaurantId" INTEGER NOT NULL,
  "createdById" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "discountType" "PromotionDiscountType" NOT NULL,
  "value" DECIMAL(10,2) NOT NULL,
  "minimumSpend" DECIMAL(16,2) NOT NULL DEFAULT 0,
  "maxRedemptions" INTEGER,
  "redemptions" INTEGER NOT NULL DEFAULT 0,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "promotion_campaigns_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "customer_loyalty_entries" (
  "id" SERIAL NOT NULL,
  "customerId" INTEGER NOT NULL,
  "saleId" INTEGER NOT NULL,
  "type" "LoyaltyEntryType" NOT NULL,
  "points" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_loyalty_entries_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "sales" ADD COLUMN "customerId" INTEGER, ADD COLUMN "promotionId" INTEGER;
ALTER TABLE "orders" ADD COLUMN "customerId" INTEGER, ADD COLUMN "promotionId" INTEGER;

CREATE UNIQUE INDEX "customer_profiles_restaurantId_emailNormalized_key" ON "customer_profiles"("restaurantId", "emailNormalized");
CREATE INDEX "customer_profiles_restaurantId_loyaltyPoints_idx" ON "customer_profiles"("restaurantId", "loyaltyPoints");
CREATE UNIQUE INDEX "promotion_campaigns_restaurantId_code_key" ON "promotion_campaigns"("restaurantId", "code");
CREATE INDEX "promotion_campaigns_restaurantId_isActive_startsAt_endsAt_idx" ON "promotion_campaigns"("restaurantId", "isActive", "startsAt", "endsAt");
CREATE UNIQUE INDEX "customer_loyalty_entries_saleId_type_key" ON "customer_loyalty_entries"("saleId", "type");
CREATE INDEX "customer_loyalty_entries_customerId_createdAt_idx" ON "customer_loyalty_entries"("customerId", "createdAt");
CREATE INDEX "sales_customerId_createdAt_idx" ON "sales"("customerId", "createdAt");
CREATE INDEX "sales_promotionId_createdAt_idx" ON "sales"("promotionId", "createdAt");
CREATE INDEX "orders_customerId_createdAt_idx" ON "orders"("customerId", "createdAt");
CREATE INDEX "orders_promotionId_createdAt_idx" ON "orders"("promotionId", "createdAt");

ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "promotion_campaigns"
  ADD CONSTRAINT "promotion_campaigns_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "promotion_campaigns_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "customer_loyalty_entries"
  ADD CONSTRAINT "customer_loyalty_entries_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_loyalty_entries_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Create email-identified customer profiles from existing order and sale history.
INSERT INTO "customer_profiles" ("restaurantId", "name", "email", "emailNormalized", "createdAt", "updatedAt")
SELECT grouped."restaurantId", COALESCE(MAX(grouped."name"), grouped."emailNormalized"), MAX(grouped."email"), grouped."emailNormalized", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (
  SELECT "restaurantId", LOWER(TRIM("customerEmail")) AS "emailNormalized", MAX(TRIM("customerEmail")) AS "email", MAX(NULLIF(TRIM("customerName"), '')) AS "name"
  FROM "sales" WHERE NULLIF(TRIM("customerEmail"), '') IS NOT NULL GROUP BY "restaurantId", LOWER(TRIM("customerEmail"))
  UNION ALL
  SELECT "restaurantId", LOWER(TRIM("customerEmail")) AS "emailNormalized", MAX(TRIM("customerEmail")) AS "email", MAX(NULLIF(TRIM("customerName"), '')) AS "name"
  FROM "orders" WHERE NULLIF(TRIM("customerEmail"), '') IS NOT NULL GROUP BY "restaurantId", LOWER(TRIM("customerEmail"))
) grouped
GROUP BY grouped."restaurantId", grouped."emailNormalized"
ON CONFLICT ("restaurantId", "emailNormalized") DO NOTHING;

UPDATE "sales" s SET "customerId" = cp."id"
FROM "customer_profiles" cp
WHERE cp."restaurantId" = s."restaurantId" AND cp."emailNormalized" = LOWER(TRIM(s."customerEmail"));
UPDATE "orders" o SET "customerId" = cp."id"
FROM "customer_profiles" cp
WHERE cp."restaurantId" = o."restaurantId" AND cp."emailNormalized" = LOWER(TRIM(o."customerEmail"));

ALTER TABLE "sales"
  ADD CONSTRAINT "sales_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "sales_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "promotion_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "orders_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "promotion_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;
