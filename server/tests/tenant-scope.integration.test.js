import test from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/config/prisma.js';
import { runWithRestaurant } from '../src/utils/tenant-context.js';

test('Prisma scopes business reads to the active restaurant workspace', async () => {
  const tenantId = 2_000_000_000;
  const knownUser = await prisma.user.findFirst({ select: { id: true } });
  assert.ok(knownUser, 'legacy workspace retains at least one migrated account');
  const [users, employees, inventory, hiddenUser] = await runWithRestaurant(tenantId, () => Promise.all([
    prisma.user.count(),
    prisma.employee.findMany(),
    prisma.inventoryItem.findMany(),
    prisma.user.findUnique({ where: { id: knownUser.id } }),
  ]));
  const transactionUsers = await runWithRestaurant(tenantId, () => prisma.$transaction((tx) => tx.user.count(), { maxWait: 10_000, timeout: 20_000 }));
  assert.equal(users, 0);
  assert.deepEqual(employees, []);
  assert.deepEqual(inventory, []);
  assert.equal(hiddenUser, null);
  assert.equal(transactionUsers, 0);
});
