-- Round legacy binary floating-point amounts to cents when converting them to
-- fixed-precision decimal storage. Values outside the target range fail rather
-- than being truncated silently.
ALTER TABLE "employees" ALTER COLUMN "salary" TYPE DECIMAL(16,2) USING ROUND("salary"::numeric, 2);
ALTER TABLE "inventory_items" ALTER COLUMN "costPerUnit" TYPE DECIMAL(16,2) USING ROUND("costPerUnit"::numeric, 2);
ALTER TABLE "inventory_items" ALTER COLUMN "sellingPrice" TYPE DECIMAL(16,2) USING ROUND("sellingPrice"::numeric, 2);
ALTER TABLE "sales" ALTER COLUMN "subtotal" TYPE DECIMAL(16,2) USING ROUND("subtotal"::numeric, 2);
ALTER TABLE "sales" ALTER COLUMN "discount" DROP DEFAULT;
ALTER TABLE "sales" ALTER COLUMN "discount" TYPE DECIMAL(16,2) USING ROUND("discount"::numeric, 2);
ALTER TABLE "sales" ALTER COLUMN "discount" SET DEFAULT 0.00;
ALTER TABLE "sales" ALTER COLUMN "tax" TYPE DECIMAL(16,2) USING ROUND("tax"::numeric, 2);
ALTER TABLE "sales" ALTER COLUMN "totalAmount" TYPE DECIMAL(16,2) USING ROUND("totalAmount"::numeric, 2);
ALTER TABLE "orders" ALTER COLUMN "subtotal" TYPE DECIMAL(16,2) USING ROUND("subtotal"::numeric, 2);
ALTER TABLE "orders" ALTER COLUMN "discount" DROP DEFAULT;
ALTER TABLE "orders" ALTER COLUMN "discount" TYPE DECIMAL(16,2) USING ROUND("discount"::numeric, 2);
ALTER TABLE "orders" ALTER COLUMN "discount" SET DEFAULT 0.00;
ALTER TABLE "orders" ALTER COLUMN "tax" TYPE DECIMAL(16,2) USING ROUND("tax"::numeric, 2);
ALTER TABLE "orders" ALTER COLUMN "totalAmount" TYPE DECIMAL(16,2) USING ROUND("totalAmount"::numeric, 2);
ALTER TABLE "order_items" ALTER COLUMN "unitPrice" TYPE DECIMAL(16,2) USING ROUND("unitPrice"::numeric, 2);
ALTER TABLE "order_items" ALTER COLUMN "totalPrice" TYPE DECIMAL(16,2) USING ROUND("totalPrice"::numeric, 2);
ALTER TABLE "sale_items" ALTER COLUMN "unitPrice" TYPE DECIMAL(16,2) USING ROUND("unitPrice"::numeric, 2);
ALTER TABLE "sale_items" ALTER COLUMN "totalPrice" TYPE DECIMAL(16,2) USING ROUND("totalPrice"::numeric, 2);
ALTER TABLE "stock_movements" ALTER COLUMN "unitCost" TYPE DECIMAL(16,2) USING ROUND("unitCost"::numeric, 2);
ALTER TABLE "waste_records" ALTER COLUMN "estimatedCost" TYPE DECIMAL(16,2) USING ROUND("estimatedCost"::numeric, 2);
ALTER TABLE "menu_products" ALTER COLUMN "price" TYPE DECIMAL(16,2) USING ROUND("price"::numeric, 2);
