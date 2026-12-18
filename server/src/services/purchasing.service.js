import { availableInventoryQuantities } from './inventory-batches.service.js';

const draftOrderNumber = () => `PO-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
const openStatuses = ['DRAFT', 'APPROVED', 'SENT', 'PARTIALLY_RECEIVED'];

export async function createLowStockDrafts(tx, createdById, inventoryItemIds) {
  const ids = [...new Set(inventoryItemIds.map(Number))].sort((a, b) => a - b);
  if (!ids.length) return [];
  const items = await tx.inventoryItem.findMany({
    where: { id: { in: ids }, supplierId: { not: null }, supplier: { isActive: true } },
    include: { supplier: { select: { id: true, isActive: true } } },
  });
  if (!items.length) return [];
  const restaurantId = items[0].restaurantId;
  for (const item of items) {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${restaurantId}::integer, ${item.id}::integer)`;
  }
  const [available, openLines] = await Promise.all([
    availableInventoryQuantities(tx, items.map((item) => item.id)),
    tx.purchaseOrderLine.findMany({ where: { inventoryItemId: { in: items.map((item) => item.id) }, purchaseOrder: { status: { in: openStatuses } } }, select: { inventoryItemId: true, requestedQuantity: true, receivedQuantity: true } }),
  ]);
  const alreadyOrdered = new Map();
  for (const line of openLines) alreadyOrdered.set(line.inventoryItemId, (alreadyOrdered.get(line.inventoryItemId) || 0) + Math.max(0, Number(line.requestedQuantity) - Number(line.receivedQuantity)));
  const groups = new Map();
  for (const item of items) {
    const onHand = Number(available.get(item.id) || 0);
    if (onHand > Number(item.minimumStock)) continue;
    const target = item.maximumStock !== null ? Number(item.maximumStock) : Number(item.reorderLevel ?? Number(item.minimumStock) * 2);
    const quantity = Math.max(0, target - onHand - (alreadyOrdered.get(item.id) || 0));
    if (!quantity) continue;
    const lines = groups.get(item.supplierId) || [];
    lines.push({ inventoryItemId: item.id, requestedQuantity: quantity, unitCost: item.costPerUnit });
    groups.set(item.supplierId, lines);
  }
  const orders = [];
  for (const [supplierId, lines] of groups) {
    const order = await tx.purchaseOrder.create({
      data: { restaurantId, supplierId, createdById, orderNumber: draftOrderNumber(), notes: 'Automatically created when unexpired stock reached its reorder threshold.', lines: { create: lines } },
      select: { id: true, orderNumber: true },
    });
    await tx.auditEvent.create({ data: { restaurantId, actorId: createdById, action: 'LOW_STOCK_PURCHASE_DRAFT_CREATED', resourceType: 'PURCHASE_ORDER', resourceId: String(order.id), metadata: { orderNumber: order.orderNumber, supplierId, inventoryItemIds: lines.map((line) => line.inventoryItemId) } } });
    orders.push(order);
  }
  return orders;
}
