ALTER TABLE "menu_products"
  ADD COLUMN "stockItemId" INTEGER,
  ADD COLUMN "stockQuantity" DECIMAL(16,3) NOT NULL DEFAULT 1;

ALTER TABLE "order_items"
  ADD COLUMN "menuProductId" INTEGER,
  ADD COLUMN "stockQuantity" DECIMAL(16,3) NOT NULL DEFAULT 1;

ALTER TABLE "sale_items"
  ADD COLUMN "menuProductId" INTEGER,
  ADD COLUMN "stockQuantity" DECIMAL(16,3) NOT NULL DEFAULT 1;

CREATE INDEX "menu_products_stockItemId_idx" ON "menu_products"("stockItemId");
CREATE INDEX "order_items_menuProductId_idx" ON "order_items"("menuProductId");
CREATE INDEX "sale_items_menuProductId_idx" ON "sale_items"("menuProductId");

ALTER TABLE "menu_products" ADD CONSTRAINT "menu_products_stockItemId_fkey"
  FOREIGN KEY ("stockItemId") REFERENCES "inventory_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_menuProductId_fkey"
  FOREIGN KEY ("menuProductId") REFERENCES "menu_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_menuProductId_fkey"
  FOREIGN KEY ("menuProductId") REFERENCES "menu_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
