import dotenv from 'dotenv';
import { PrismaClient as SqlitePrismaClient } from '@prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient as PostgresPrismaClient } from '../src/generated/postgres-client-tenant/index.js';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

const sqliteUrl = 'file:./dev.db';
const source = new SqlitePrismaClient({ adapter: new PrismaBetterSqlite3({ url: sqliteUrl }) });
const target = new PostgresPrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const tables = [
  { table: 'users', model: 'user' },
  { table: 'employees', model: 'employee' },
  { table: 'inventory_categories', model: 'inventoryCategory' },
  { table: 'suppliers', model: 'supplier' },
  { table: 'inventory_items', model: 'inventoryItem' },
  { table: 'sales', model: 'sale' },
  { table: 'orders', model: 'order' },
  { table: 'menu_categories', model: 'menuCategory' },
  { table: 'menu_products', model: 'menuProduct' },
  { table: 'order_items', model: 'orderItem' },
  { table: 'sale_items', model: 'saleItem' },
  { table: 'stock_movements', model: 'stockMovement' },
  { table: 'stock_adjustments', model: 'stockAdjustment' },
  { table: 'waste_records', model: 'wasteRecord' },
];

try {
  const sourceRows = new Map();
  for (const { model } of tables) sourceRows.set(model, await source[model].findMany());

  const targetCounts = await Promise.all(tables.map(({ model }) => target[model].count()));
  const populated = tables.filter((_, index) => targetCounts[index] !== 0);
  if (populated.length) {
    throw new Error(`PostgreSQL already contains records in: ${populated.map(({ table }) => table).join(', ')}. No records were copied.`);
  }

  const copied = await target.$transaction(async (tx) => {
    const results = [];
    for (const { table, model } of tables) {
      const rows = sourceRows.get(model);
      if (rows.length) await tx[model].createMany({ data: rows });
      results.push({ table, count: rows.length });
    }

    for (const { table } of tables) {
      await tx.$queryRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('"public"."${table}"', 'id'), COALESCE((SELECT MAX("id") FROM "${table}"), 1), EXISTS(SELECT 1 FROM "${table}"))`,
      );
    }
    return results;
  }, { maxWait: 15000, timeout: 120000 });

  for (const { table, count } of copied) console.log(`${table}: ${count} copied`);
  console.log('SQLite data transfer completed. The SQLite database was left unchanged.');
} finally {
  await Promise.all([source.$disconnect(), target.$disconnect()]);
}
