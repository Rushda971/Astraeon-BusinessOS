CREATE TABLE "restaurants" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "restaurants_pkey" PRIMARY KEY ("id")
);

INSERT INTO "restaurants" ("id", "name", "createdAt", "updatedAt")
VALUES (1, 'Legacy workspace', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
SELECT setval(pg_get_serial_sequence('restaurants', 'id'), 1, true);

ALTER TABLE "users" ADD COLUMN "restaurantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "employees" ADD COLUMN "restaurantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "inventory_categories" ADD COLUMN "restaurantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "suppliers" ADD COLUMN "restaurantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "inventory_items" ADD COLUMN "restaurantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "sales" ADD COLUMN "restaurantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "orders" ADD COLUMN "restaurantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "stock_movements" ADD COLUMN "restaurantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "stock_adjustments" ADD COLUMN "restaurantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "waste_records" ADD COLUMN "restaurantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "menu_categories" ADD COLUMN "restaurantId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "menu_products" ADD COLUMN "restaurantId" INTEGER NOT NULL DEFAULT 1;

CREATE INDEX "users_restaurantId_idx" ON "users"("restaurantId");
CREATE INDEX "employees_restaurantId_idx" ON "employees"("restaurantId");
CREATE INDEX "inventory_categories_restaurantId_idx" ON "inventory_categories"("restaurantId");
CREATE INDEX "suppliers_restaurantId_idx" ON "suppliers"("restaurantId");
CREATE INDEX "inventory_items_restaurantId_idx" ON "inventory_items"("restaurantId");
CREATE INDEX "sales_restaurantId_createdAt_idx" ON "sales"("restaurantId", "createdAt");
CREATE INDEX "orders_restaurantId_createdAt_idx" ON "orders"("restaurantId", "createdAt");
CREATE INDEX "stock_movements_restaurantId_createdAt_idx" ON "stock_movements"("restaurantId", "createdAt");
CREATE INDEX "stock_adjustments_restaurantId_createdAt_idx" ON "stock_adjustments"("restaurantId", "createdAt");
CREATE INDEX "waste_records_restaurantId_createdAt_idx" ON "waste_records"("restaurantId", "createdAt");
CREATE INDEX "menu_categories_restaurantId_idx" ON "menu_categories"("restaurantId");
CREATE INDEX "menu_products_restaurantId_idx" ON "menu_products"("restaurantId");

ALTER TABLE "users" ADD CONSTRAINT "users_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employees" ADD CONSTRAINT "employees_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sales" ADD CONSTRAINT "sales_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "waste_records" ADD CONSTRAINT "waste_records_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "menu_categories" ADD CONSTRAINT "menu_categories_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "menu_products" ADD CONSTRAINT "menu_products_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
