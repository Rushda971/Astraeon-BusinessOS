CREATE TYPE "PaymentDirection" AS ENUM ('RECEIPT', 'REFUND');

ALTER TABLE "sales" ADD COLUMN "paymentAmountKnown" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "order_items" ADD COLUMN "costOfGoods" DECIMAL(16,2), ADD COLUMN "costOfGoodsEstimated" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "sale_items" ADD COLUMN "costOfGoods" DECIMAL(16,2), ADD COLUMN "costOfGoodsEstimated" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "payments" (
  "id" SERIAL NOT NULL,
  "saleId" INTEGER NOT NULL,
  "createdById" INTEGER NOT NULL,
  "direction" "PaymentDirection" NOT NULL DEFAULT 'RECEIPT',
  "amount" DECIMAL(16,2) NOT NULL,
  "method" TEXT NOT NULL,
  "reference" TEXT,
  "notes" TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "expenses" (
  "id" SERIAL NOT NULL,
  "restaurantId" INTEGER NOT NULL,
  "createdById" INTEGER NOT NULL,
  "voidedById" INTEGER,
  "category" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "vendor" TEXT,
  "amount" DECIMAL(16,2) NOT NULL,
  "paymentMethod" TEXT NOT NULL,
  "reference" TEXT,
  "notes" TEXT,
  "incurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "voidedAt" TIMESTAMP(3),
  "voidReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "payments_saleId_receivedAt_idx" ON "payments"("saleId", "receivedAt");
CREATE INDEX "payments_direction_receivedAt_idx" ON "payments"("direction", "receivedAt");
CREATE INDEX "expenses_restaurantId_incurredAt_idx" ON "expenses"("restaurantId", "incurredAt");
CREATE INDEX "expenses_restaurantId_category_incurredAt_idx" ON "expenses"("restaurantId", "category", "incurredAt");

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "payments_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "expenses_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "expenses_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Preserve cash receipts for existing sales marked paid. Historical partial amounts were never stored.
INSERT INTO "payments" ("saleId", "createdById", "direction", "amount", "method", "notes", "receivedAt", "createdAt")
SELECT "id", "userId", 'RECEIPT', "totalAmount", 'LEGACY', 'Backfilled from a sale previously marked paid.', "createdAt", "createdAt"
FROM "sales" WHERE "paymentStatus" = 'PAID';

UPDATE "sales" SET "paymentAmountKnown" = false WHERE "paymentStatus" = 'PARTIAL';

-- Estimate historical COGS using the latest available ingredient costs, and label those estimates.
UPDATE "order_items" oi
SET "costOfGoods" = (
  SELECT CASE WHEN COUNT(lines.ingredient) = COUNT(ii."costPerUnit")
    THEN ROUND(COALESCE(SUM((lines.ingredient->>'quantity')::numeric * ii."costPerUnit"), 0) * oi."quantity"::numeric, 2)
    ELSE NULL END AS amount
  FROM jsonb_array_elements(CASE
    WHEN jsonb_typeof(oi."consumptionSnapshot") = 'array' THEN oi."consumptionSnapshot"
    ELSE jsonb_build_array(jsonb_build_object('inventoryItemId', oi."inventoryItemId", 'quantity', oi."stockQuantity")) END
  ) AS lines(ingredient)
  LEFT JOIN "inventory_items" ii ON ii."id" = (lines.ingredient->>'inventoryItemId')::integer
), "costOfGoodsEstimated" = ("costOfGoods" IS NOT NULL);

UPDATE "sale_items" si
SET "costOfGoods" = (
  SELECT CASE WHEN COUNT(lines.ingredient) = COUNT(ii."costPerUnit")
    THEN ROUND(COALESCE(SUM((lines.ingredient->>'quantity')::numeric * ii."costPerUnit"), 0) * si."quantity"::numeric, 2)
    ELSE NULL END AS amount
  FROM jsonb_array_elements(CASE
    WHEN jsonb_typeof(si."consumptionSnapshot") = 'array' THEN si."consumptionSnapshot"
    ELSE jsonb_build_array(jsonb_build_object('inventoryItemId', si."inventoryItemId", 'quantity', si."stockQuantity")) END
  ) AS lines(ingredient)
  LEFT JOIN "inventory_items" ii ON ii."id" = (lines.ingredient->>'inventoryItemId')::integer
), "costOfGoodsEstimated" = ("costOfGoods" IS NOT NULL);
