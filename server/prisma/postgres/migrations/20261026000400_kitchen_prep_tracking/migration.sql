CREATE TYPE "KitchenItemStatus" AS ENUM ('QUEUED', 'PREPARING', 'READY');

ALTER TABLE "menu_products"
  ADD COLUMN "prepTimeMinutes" INTEGER NOT NULL DEFAULT 15;

ALTER TABLE "orders"
  ADD COLUMN "confirmedAt" TIMESTAMP(3);

ALTER TABLE "order_items"
  ADD COLUMN "prepTimeMinutes" INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN "kitchenStatus" "KitchenItemStatus" NOT NULL DEFAULT 'QUEUED',
  ADD COLUMN "startedAt" TIMESTAMP(3),
  ADD COLUMN "readyAt" TIMESTAMP(3);

CREATE INDEX "orders_status_createdAt_idx" ON "orders"("status", "createdAt");
