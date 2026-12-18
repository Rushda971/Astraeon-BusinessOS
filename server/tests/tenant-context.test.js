import test from 'node:test';
import assert from 'node:assert/strict';
import { scopePrismaArgs } from '../src/utils/tenant-context.js';

test('tenant scope is added to business reads and cannot be overwritten', () => {
  const args = scopePrismaArgs('Employee', 'findMany', { where: { status: 'ACTIVE', restaurantId: 99 } }, 4);
  assert.deepEqual(args.where, { status: 'ACTIVE', restaurantId: 4 });
});

test('tenant scope is injected into creates and bulk creates', () => {
  assert.deepEqual(scopePrismaArgs('InventoryItem', 'create', { data: { name: 'Rice' } }, 4).data, { name: 'Rice', restaurantId: 4 });
  assert.deepEqual(scopePrismaArgs('RecipeIngredient', 'create', { data: { menuProductId: 7, inventoryItemId: 8 } }, 4).data, { menuProductId: 7, inventoryItemId: 8, restaurantId: 4 });
  assert.deepEqual(scopePrismaArgs('FoodSafetyLog', 'findMany', {}, 6).where, { restaurantId: 6 });
  assert.deepEqual(scopePrismaArgs('Sale', 'createMany', { data: [{ saleNumber: 'A' }, { saleNumber: 'B', restaurantId: 99 }] }, 4).data, [
    { saleNumber: 'A', restaurantId: 4 }, { saleNumber: 'B', restaurantId: 4 },
  ]);
});

test('child rows are scoped through their owning order or sale', () => {
  assert.deepEqual(scopePrismaArgs('OrderItem', 'findMany', { where: { orderId: 10 } }, 4).where, { orderId: 10, order: { restaurantId: 4 } });
  assert.deepEqual(scopePrismaArgs('SaleItem', 'deleteMany', {}, 6).where, { sale: { restaurantId: 6 } });
});

test('shared rate-limit buckets are not tenant-scoped', () => {
  const args = { where: { id: 'bucket' } };
  assert.equal(scopePrismaArgs('ApiRateLimitBucket', 'findUnique', args, 4), args);
});
