ALTER TABLE "menu_products"
  ADD COLUMN "allergens" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "recipeInstructions" TEXT;

ALTER TABLE "order_items" ADD COLUMN "consumptionSnapshot" JSONB;
ALTER TABLE "sale_items" ADD COLUMN "consumptionSnapshot" JSONB;

CREATE TABLE "recipe_ingredients" (
  "id" SERIAL NOT NULL,
  "restaurantId" INTEGER NOT NULL DEFAULT 1,
  "menuProductId" INTEGER NOT NULL,
  "inventoryItemId" INTEGER NOT NULL,
  "quantity" DECIMAL(16,3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "recipe_ingredients_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "food_safety_tasks" (
  "id" SERIAL NOT NULL,
  "restaurantId" INTEGER NOT NULL DEFAULT 1,
  "title" TEXT NOT NULL,
  "area" TEXT NOT NULL,
  "instructions" TEXT,
  "intervalHours" INTEGER NOT NULL DEFAULT 24,
  "nextDueAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "food_safety_tasks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "food_safety_logs" (
  "id" SERIAL NOT NULL,
  "restaurantId" INTEGER NOT NULL DEFAULT 1,
  "taskId" INTEGER NOT NULL,
  "userId" INTEGER NOT NULL,
  "note" TEXT,
  "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "food_safety_logs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "recipe_ingredients_menuProductId_inventoryItemId_key"
  ON "recipe_ingredients"("menuProductId", "inventoryItemId");
CREATE INDEX "recipe_ingredients_restaurantId_menuProductId_idx"
  ON "recipe_ingredients"("restaurantId", "menuProductId");
CREATE INDEX "recipe_ingredients_inventoryItemId_idx"
  ON "recipe_ingredients"("inventoryItemId");
CREATE INDEX "food_safety_tasks_restaurantId_isActive_nextDueAt_idx"
  ON "food_safety_tasks"("restaurantId", "isActive", "nextDueAt");
CREATE INDEX "food_safety_logs_restaurantId_completedAt_idx"
  ON "food_safety_logs"("restaurantId", "completedAt");
CREATE INDEX "food_safety_logs_taskId_completedAt_idx"
  ON "food_safety_logs"("taskId", "completedAt");

ALTER TABLE "recipe_ingredients"
  ADD CONSTRAINT "recipe_ingredients_restaurantId_fkey"
  FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "recipe_ingredients_menuProductId_fkey"
  FOREIGN KEY ("menuProductId") REFERENCES "menu_products"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "recipe_ingredients_inventoryItemId_fkey"
  FOREIGN KEY ("inventoryItemId") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "food_safety_tasks"
  ADD CONSTRAINT "food_safety_tasks_restaurantId_fkey"
  FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "food_safety_logs"
  ADD CONSTRAINT "food_safety_logs_restaurantId_fkey"
  FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "food_safety_logs_taskId_fkey"
  FOREIGN KEY ("taskId") REFERENCES "food_safety_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "food_safety_logs_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
