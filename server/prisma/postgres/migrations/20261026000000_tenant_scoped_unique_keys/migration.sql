-- These business identifiers belong to a restaurant workspace, not the whole SaaS.
DROP INDEX IF EXISTS "employees_employeeCode_key";
DROP INDEX IF EXISTS "employees_email_key";
DROP INDEX IF EXISTS "inventory_categories_name_key";
DROP INDEX IF EXISTS "inventory_categories_slug_key";
DROP INDEX IF EXISTS "inventory_items_sku_key";
DROP INDEX IF EXISTS "menu_categories_name_key";

CREATE UNIQUE INDEX "employees_restaurantId_employeeCode_key"
  ON "employees"("restaurantId", "employeeCode");
CREATE UNIQUE INDEX "employees_restaurantId_email_key"
  ON "employees"("restaurantId", "email");
CREATE UNIQUE INDEX "inventory_categories_restaurantId_name_key"
  ON "inventory_categories"("restaurantId", "name");
CREATE UNIQUE INDEX "inventory_categories_restaurantId_slug_key"
  ON "inventory_categories"("restaurantId", "slug");
CREATE UNIQUE INDEX "inventory_items_restaurantId_sku_key"
  ON "inventory_items"("restaurantId", "sku");
CREATE UNIQUE INDEX "menu_categories_restaurantId_name_key"
  ON "menu_categories"("restaurantId", "name");
