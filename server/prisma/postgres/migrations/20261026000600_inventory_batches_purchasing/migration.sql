CREATE TYPE "InventoryBatchMovementDirection" AS ENUM ('IN', 'OUT');
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'APPROVED', 'SENT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

CREATE TABLE "purchase_orders" (
  "id" SERIAL NOT NULL,
  "restaurantId" INTEGER NOT NULL DEFAULT 1,
  "supplierId" INTEGER NOT NULL,
  "createdById" INTEGER NOT NULL,
  "approvedById" INTEGER,
  "orderNumber" TEXT NOT NULL,
  "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
  "notes" TEXT,
  "sentAt" TIMESTAMP(3),
  "receivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "purchase_order_lines" (
  "id" SERIAL NOT NULL,
  "purchaseOrderId" INTEGER NOT NULL,
  "inventoryItemId" INTEGER NOT NULL,
  "requestedQuantity" DOUBLE PRECISION NOT NULL,
  "receivedQuantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "unitCost" DECIMAL(16,2),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "inventory_batches" (
  "id" SERIAL NOT NULL,
  "restaurantId" INTEGER NOT NULL DEFAULT 1,
  "inventoryItemId" INTEGER NOT NULL,
  "supplierId" INTEGER,
  "purchaseOrderLineId" INTEGER,
  "lotCode" TEXT NOT NULL,
  "receivedQuantity" DOUBLE PRECISION NOT NULL,
  "remainingQuantity" DOUBLE PRECISION NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3),
  "unitCost" DECIMAL(16,2),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "inventory_batches_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "inventory_batch_movements" (
  "id" SERIAL NOT NULL,
  "batchId" INTEGER NOT NULL,
  "movementId" INTEGER NOT NULL,
  "direction" "InventoryBatchMovementDirection" NOT NULL,
  "quantity" DOUBLE PRECISION NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inventory_batch_movements_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "purchase_orders_restaurantId_orderNumber_key" ON "purchase_orders"("restaurantId", "orderNumber");
CREATE INDEX "purchase_orders_restaurantId_status_createdAt_idx" ON "purchase_orders"("restaurantId", "status", "createdAt");
CREATE INDEX "purchase_orders_supplierId_status_idx" ON "purchase_orders"("supplierId", "status");
CREATE UNIQUE INDEX "purchase_order_lines_purchaseOrderId_inventoryItemId_key" ON "purchase_order_lines"("purchaseOrderId", "inventoryItemId");
CREATE INDEX "purchase_order_lines_inventoryItemId_idx" ON "purchase_order_lines"("inventoryItemId");
CREATE UNIQUE INDEX "inventory_batches_restaurantId_inventoryItemId_lotCode_key" ON "inventory_batches"("restaurantId", "inventoryItemId", "lotCode");
CREATE INDEX "inventory_batches_restaurantId_expiresAt_remainingQuantity_idx" ON "inventory_batches"("restaurantId", "expiresAt", "remainingQuantity");
CREATE INDEX "inventory_batches_inventoryItemId_expiresAt_receivedAt_idx" ON "inventory_batches"("inventoryItemId", "expiresAt", "receivedAt");
CREATE INDEX "inventory_batch_movements_batchId_createdAt_idx" ON "inventory_batch_movements"("batchId", "createdAt");
CREATE INDEX "inventory_batch_movements_movementId_idx" ON "inventory_batch_movements"("movementId");

ALTER TABLE "purchase_orders"
  ADD CONSTRAINT "purchase_orders_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "purchase_orders_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "purchase_orders_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "purchase_orders_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "purchase_order_lines"
  ADD CONSTRAINT "purchase_order_lines_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "purchase_order_lines_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inventory_batches"
  ADD CONSTRAINT "inventory_batches_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "inventory_batches_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "inventory_batches_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "inventory_batches_purchaseOrderLineId_fkey" FOREIGN KEY ("purchaseOrderLineId") REFERENCES "purchase_order_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "inventory_batch_movements"
  ADD CONSTRAINT "inventory_batch_movements_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "inventory_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "inventory_batch_movements_movementId_fkey" FOREIGN KEY ("movementId") REFERENCES "stock_movements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Bring existing on-hand stock into the batch ledger as non-expiring opening stock.
INSERT INTO "inventory_batches" ("restaurantId", "inventoryItemId", "lotCode", "receivedQuantity", "remainingQuantity", "receivedAt", "unitCost", "createdAt", "updatedAt")
SELECT "restaurantId", "id", 'OPENING-' || "id", "currentStock", "currentStock", "createdAt", "costPerUnit", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "inventory_items" WHERE "currentStock" > 0;

-- Existing historic stock movements remain unchanged; new transactions are batch-linked.
