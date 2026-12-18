import { AppError } from '../utils/app-error.js';

const now = () => new Date();
export function availableBatchQuantity(batches, at = now()) {
  if (!Array.isArray(batches) || !batches.length) return null;
  const timestamp = new Date(at).getTime();
  return batches.reduce((sum, batch) => sum + (batch.expiresAt && new Date(batch.expiresAt).getTime() <= timestamp ? 0 : Number(batch.remainingQuantity || 0)), 0);
}

// Serialize all stock mutations for one inventory item. Call inside the same
// transaction before reading currentStock or consuming/creating its batches.
export async function lockInventoryItem(tx, inventoryItemId, restaurantId) {
  await tx.$queryRaw`SELECT "id" FROM "inventory_items" WHERE "id" = ${Number(inventoryItemId)} AND "restaurantId" = ${Number(restaurantId)} FOR UPDATE`;
}

export async function availableInventoryQuantities(tx, inventoryItemIds) {
  const ids = [...new Set(inventoryItemIds.map(Number))];
  const quantities = new Map(ids.map((id) => [id, 0]));
  if (!ids.length) return quantities;
  const batches = await tx.inventoryBatch.findMany({
    where: { inventoryItemId: { in: ids }, remainingQuantity: { gt: 0 }, OR: [{ expiresAt: null }, { expiresAt: { gt: now() } }] },
    select: { inventoryItemId: true, remainingQuantity: true },
  });
  for (const batch of batches) quantities.set(batch.inventoryItemId, (quantities.get(batch.inventoryItemId) || 0) + Number(batch.remainingQuantity));
  return quantities;
}

export async function createInventoryBatch(tx, {
  restaurantId,
  inventoryItemId,
  supplierId = null,
  purchaseOrderLineId = null,
  lotCode,
  quantity,
  expiresAt = null,
  unitCost = null,
  receivedAt = now(),
}) {
  let ownerRestaurantId = restaurantId;
  if (!ownerRestaurantId) {
    const owner = await tx.inventoryItem.findUnique({ where: { id: inventoryItemId }, select: { restaurantId: true } });
    ownerRestaurantId = owner?.restaurantId;
  }
  if (!ownerRestaurantId) throw new AppError('Inventory item restaurant could not be resolved for this lot.', 409);
  return tx.inventoryBatch.create({
    data: {
      restaurantId: ownerRestaurantId,
      inventoryItemId,
      supplierId,
      purchaseOrderLineId,
      lotCode,
      receivedQuantity: quantity,
      remainingQuantity: quantity,
      expiresAt,
      unitCost,
      receivedAt,
    },
  });
}

export async function consumeInventoryBatches(tx, inventoryItemId, quantity, { allowExpired = false } = {}) {
  const where = { inventoryItemId, remainingQuantity: { gt: 0 } };
  if (!allowExpired) where.OR = [{ expiresAt: null }, { expiresAt: { gt: now() } }];
  const batches = await tx.inventoryBatch.findMany({
    where,
    orderBy: [{ expiresAt: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }, { id: 'asc' }],
  });
  let remaining = quantity;
  const allocations = [];
  for (const batch of batches) {
    if (remaining <= 0.0000001) break;
    const take = Math.min(Number(batch.remainingQuantity), remaining);
    if (!take) continue;
    const changed = await tx.inventoryBatch.updateMany({
      where: { id: batch.id, remainingQuantity: { gte: take } },
      data: { remainingQuantity: { decrement: take } },
    });
    if (changed.count !== 1) throw new AppError('Inventory batches changed during this transaction. Please retry.', 409);
    allocations.push({ batchId: batch.id, quantity: take });
    remaining -= take;
  }
  if (remaining > 0.0000001) {
    throw new AppError(allowExpired ? 'Insufficient batch quantity.' : 'Insufficient unexpired stock. Check expired lots before confirming this transaction.', 409);
  }
  return allocations;
}

export async function linkBatchMovements(tx, movementId, allocations, direction) {
  if (!allocations.length) return;
  await tx.inventoryBatchMovement.createMany({
    data: allocations.map(({ batchId, quantity }) => ({ movementId, batchId, direction, quantity })),
  });
}

export async function restoreInventoryBatches(tx, originalMovement, reversalMovement) {
  const allocations = await tx.inventoryBatchMovement.findMany({
    where: { movementId: originalMovement.id, direction: 'OUT' },
    select: { batchId: true, quantity: true },
  });
  if (!allocations.length && Number(originalMovement.quantity) > 0) {
    const batch = await createInventoryBatch(tx, {
      restaurantId: originalMovement.restaurantId,
      inventoryItemId: originalMovement.itemId,
      supplierId: originalMovement.supplierId,
      lotCode: `RETURN-${originalMovement.id}`,
      quantity: Number(originalMovement.quantity),
      unitCost: originalMovement.unitCost,
    });
    await linkBatchMovements(tx, reversalMovement.id, [{ batchId: batch.id, quantity: Number(originalMovement.quantity) }], 'IN');
    return;
  }
  for (const allocation of allocations) {
    await tx.inventoryBatch.update({ where: { id: allocation.batchId }, data: { remainingQuantity: { increment: allocation.quantity } } });
  }
  await linkBatchMovements(tx, reversalMovement.id, allocations, 'IN');
}
