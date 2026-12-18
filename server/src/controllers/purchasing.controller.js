import prisma from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';
import { sendAuthEmail } from '../utils/mail.js';
import { auditRequest } from '../utils/audit.js';
import { sendSuccess } from '../utils/response.js';
import { calculateInventoryStatus, ensurePositiveQuantity } from '../services/inventory.service.js';
import { createInventoryBatch, linkBatchMovements, lockInventoryItem } from '../services/inventory-batches.service.js';
import { createLowStockDrafts } from '../services/purchasing.service.js';

const id = (value, label = 'ID') => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new AppError(`Invalid ${label}.`, 400);
  return parsed;
};
const text = (value, label, max = 160, required = false) => {
  const result = typeof value === 'string' ? value.trim() : '';
  if (required && !result) throw new AppError(`${label} is required.`, 400);
  if (result.length > max) throw new AppError(`${label} must not exceed ${max} characters.`, 400);
  return result || null;
};
const numberOrNull = (value, label) => {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) throw new AppError(`${label} must be a non-negative number.`, 400);
  return parsed;
};
const poInclude = { supplier: true, restaurant: { select: { name: true } }, createdBy: { select: { id: true, fullName: true } }, approvedBy: { select: { id: true, fullName: true } }, lines: { include: { inventoryItem: { select: { id: true, name: true, sku: true, unit: true, costPerUnit: true } } }, orderBy: { id: 'asc' } } };
export const hasDuplicateReceiptLines = (lines) => new Set(lines.map((line) => line.lineId)).size !== lines.length;
const purchaseOrderNumber = () => `PO-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

export const getInventoryBatches = async (req, res, next) => {
  try {
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);
    const today = new Date();
    const through = new Date(today.getTime() + days * 86_400_000);
    const batches = await prisma.inventoryBatch.findMany({
      where: { remainingQuantity: { gt: 0 }, expiresAt: { lte: through } },
      include: { inventoryItem: { select: { id: true, name: true, sku: true, unit: true, costPerUnit: true } }, supplier: { select: { id: true, name: true } } },
      orderBy: [{ expiresAt: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }],
    });
    const expiredCount = batches.filter((batch) => batch.expiresAt && batch.expiresAt < today).length;
    const soonCount = batches.filter((batch) => batch.expiresAt && batch.expiresAt >= today).length;
    return sendSuccess(res, 200, 'Inventory lots retrieved successfully.', { batches, summary: { expiredCount, expiringCount: soonCount, days } });
  } catch (error) { return next(error); }
};

export const wasteInventoryBatch = async (req, res, next) => {
  try {
    const batchId = id(req.params.id, 'batch ID');
    const quantity = ensurePositiveQuantity(req.body?.quantity, 'Quantity');
    const reason = text(req.body?.reason || 'Expired stock', 'Reason', 120, true);
    const notes = text(req.body?.notes, 'Notes', 400);
    const result = await prisma.$transaction(async (tx) => {
      const batch = await tx.inventoryBatch.findUnique({ where: { id: batchId }, include: { inventoryItem: true } });
      if (!batch) throw new AppError('Inventory lot not found.', 404);
      if (Number(batch.remainingQuantity) < quantity) throw new AppError('Quantity exceeds the lot quantity still on hand.', 409);
      const batchChange = await tx.inventoryBatch.updateMany({ where: { id: batch.id, remainingQuantity: { gte: quantity } }, data: { remainingQuantity: { decrement: quantity } } });
      const stockChange = await tx.inventoryItem.updateMany({ where: { id: batch.inventoryItemId, currentStock: { gte: quantity } }, data: { currentStock: { decrement: quantity } } });
      if (batchChange.count !== 1 || stockChange.count !== 1) throw new AppError('Inventory changed during this request. Refresh and try again.', 409);
      const item = await tx.inventoryItem.findUnique({ where: { id: batch.inventoryItemId } });
      const newStock = Number(item.currentStock);
      await tx.inventoryItem.update({ where: { id: item.id }, data: { status: calculateInventoryStatus(newStock, item.minimumStock) } });
      const estimatedCost = quantity * Number(batch.unitCost ?? item.costPerUnit ?? 0);
      const waste = await tx.wasteRecord.create({ data: { itemId: item.id, userId: req.user.id, quantity, reason, estimatedCost, notes } });
      const movement = await tx.stockMovement.create({ data: { itemId: item.id, userId: req.user.id, supplierId: batch.supplierId, type: 'WASTE', quantity, previousStock: newStock + quantity, newStock, unitCost: batch.unitCost ?? item.costPerUnit, reason, notes } });
      await linkBatchMovements(tx, movement.id, [{ batchId: batch.id, quantity }], 'OUT');
      await createLowStockDrafts(tx, req.user.id, [item.id]);
      return { item, batch: { ...batch, remainingQuantity: Number(batch.remainingQuantity) - quantity }, waste, movement };
    });
    await auditRequest(req, { action: 'INVENTORY_BATCH_WASTE_RECORDED', resourceType: 'INVENTORY_BATCH', resourceId: batchId, metadata: { quantity, reason } }).catch(() => undefined);
    return sendSuccess(res, 200, 'Lot waste recorded and on-hand stock updated.', result);
  } catch (error) { return next(error); }
};

export const getPurchaseOrders = async (_req, res, next) => {
  try {
    const orders = await prisma.purchaseOrder.findMany({ include: poInclude, orderBy: { createdAt: 'desc' }, take: 100 });
    return sendSuccess(res, 200, 'Purchase orders retrieved successfully.', { orders });
  } catch (error) { return next(error); }
};

export const createPurchaseOrder = async (req, res, next) => {
  try {
    const supplierId = id(req.body?.supplierId, 'supplier ID');
    if (!Array.isArray(req.body?.lines) || req.body.lines.length < 1 || req.body.lines.length > 100) throw new AppError('Add between 1 and 100 purchase lines.', 400);
    const lines = req.body.lines.map((line) => ({ inventoryItemId: id(line?.inventoryItemId, 'inventory item ID'), requestedQuantity: ensurePositiveQuantity(line?.quantity, 'Order quantity'), unitCost: numberOrNull(line?.unitCost, 'Unit cost') }));
    if (new Set(lines.map((line) => line.inventoryItemId)).size !== lines.length) throw new AppError('Each item may appear only once in a purchase order.', 400);
    const [supplier, items] = await Promise.all([
      prisma.supplier.findUnique({ where: { id: supplierId } }),
      prisma.inventoryItem.findMany({ where: { id: { in: lines.map((line) => line.inventoryItemId) } }, select: { id: true } }),
    ]);
    if (!supplier?.isActive) throw new AppError('Active supplier not found.', 404);
    if (items.length !== lines.length) throw new AppError('One or more inventory items were not found.', 404);
    const order = await prisma.purchaseOrder.create({
      data: { restaurantId: req.user.restaurantId, supplierId, createdById: req.user.id, orderNumber: purchaseOrderNumber(), notes: text(req.body?.notes, 'Notes', 1000), lines: { create: lines } },
      include: poInclude,
    });
    await auditRequest(req, { action: 'PURCHASE_ORDER_CREATED', resourceType: 'PURCHASE_ORDER', resourceId: order.id, metadata: { supplierId, lineCount: lines.length } }).catch(() => undefined);
    return sendSuccess(res, 201, 'Draft purchase order created.', { order });
  } catch (error) { return next(error); }
};

export const createReorderDrafts = async (req, res, next) => {
  try {
    const candidates = await prisma.inventoryItem.findMany({ where: { supplierId: { not: null } }, select: { id: true } });
    const created = await prisma.$transaction((tx) => createLowStockDrafts(tx, req.user.id, candidates.map((item) => item.id)));
    const orders = created.length ? await prisma.purchaseOrder.findMany({ where: { id: { in: created.map((order) => order.id) } }, include: poInclude, orderBy: { createdAt: 'desc' } }) : [];
    await auditRequest(req, { action: 'REORDER_DRAFTS_GENERATED', resourceType: 'PURCHASE_ORDER', metadata: { count: orders.length } }).catch(() => undefined);
    return sendSuccess(res, 201, `${orders.length} draft purchase order${orders.length === 1 ? '' : 's'} created.`, { orders });
  } catch (error) { return next(error); }
};

export const sendPurchaseOrder = async (req, res, next) => {
  try {
    const orderId = id(req.params.id, 'purchase order ID');
    const order = await prisma.purchaseOrder.findUnique({ where: { id: orderId }, include: poInclude });
    if (!order) throw new AppError('Purchase order not found.', 404);
    if (!['DRAFT', 'APPROVED'].includes(order.status)) throw new AppError('Only a draft or approved purchase order can be sent.', 409);
    if (!order.supplier.email) throw new AppError('Add an email address to this supplier before sending the purchase order.', 400);
    if (order.status === 'DRAFT') {
      const approved = await prisma.purchaseOrder.updateMany({ where: { id: order.id, status: 'DRAFT' }, data: { status: 'APPROVED', approvedById: req.user.id } });
      if (approved.count !== 1) throw new AppError('Purchase order changed while it was being approved. Refresh and try again.', 409);
    }
    const lines = order.lines.map((line) => `• ${line.inventoryItem.name} (${line.inventoryItem.sku}): ${line.requestedQuantity} ${line.inventoryItem.unit} at ${line.unitCost ?? line.inventoryItem.costPerUnit ?? 'quoted'} per unit`).join('\n');
    await sendAuthEmail({ to: order.supplier.email, subject: `Purchase order ${order.orderNumber}`, text: `Hello ${order.supplier.contactPerson || order.supplier.name},\n\nPlease supply the following items for ${order.restaurant.name}:\n\n${lines}\n\n${order.notes || ''}\n\nPurchase order: ${order.orderNumber}` });
    const sent = await prisma.purchaseOrder.update({ where: { id: order.id }, data: { status: 'SENT', sentAt: new Date() }, include: poInclude });
    await auditRequest(req, { action: 'PURCHASE_ORDER_SENT', resourceType: 'PURCHASE_ORDER', resourceId: order.id, metadata: { supplierId: order.supplierId } }).catch(() => undefined);
    return sendSuccess(res, 200, 'Supplier email sent. The purchase order is now awaiting receipt.', { order: sent });
  } catch (error) { return next(error); }
};

export const receivePurchaseOrder = async (req, res, next) => {
  try {
    const orderId = id(req.params.id, 'purchase order ID');
    if (!Array.isArray(req.body?.lines) || !req.body.lines.length) throw new AppError('Add at least one received purchase line.', 400);
    const received = req.body.lines.map((line) => ({
      lineId: id(line?.lineId, 'purchase line ID'),
      quantity: ensurePositiveQuantity(line?.quantity, 'Received quantity'),
      lotCode: text(line?.lotCode, 'Lot code', 100, true),
      expiresAt: line?.expiresAt ? new Date(line.expiresAt) : null,
      unitCost: numberOrNull(line?.unitCost, 'Unit cost'),
    }));
    if (hasDuplicateReceiptLines(received)) throw new AppError('A purchase order line may only appear once per receipt.', 400);
    if (received.some((line) => line.expiresAt && (Number.isNaN(line.expiresAt.getTime()) || line.expiresAt <= new Date()))) throw new AppError('Expiry dates must be valid and in the future.', 400);
    const order = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "purchase_orders" WHERE "id" = ${orderId} AND "restaurantId" = ${req.user.restaurantId} FOR UPDATE`;
      const current = await tx.purchaseOrder.findUnique({ where: { id: orderId }, include: { lines: { include: { inventoryItem: true } } } });
      if (!current) throw new AppError('Purchase order not found.', 404);
      if (!['SENT', 'PARTIALLY_RECEIVED'].includes(current.status)) throw new AppError('Only sent purchase orders can be received.', 409);
      const itemIds = [...new Set(received.map((receipt) => current.lines.find((line) => line.id === receipt.lineId)?.inventoryItemId).filter(Boolean))].sort((a, b) => a - b);
      for (const itemId of itemIds) await lockInventoryItem(tx, itemId, req.user.restaurantId);
      for (const receipt of received) {
        const line = current.lines.find((entry) => entry.id === receipt.lineId);
        if (!line) throw new AppError('A purchase line does not belong to this order.', 400);
        const outstanding = Number(line.requestedQuantity) - Number(line.receivedQuantity);
        if (receipt.quantity > outstanding) throw new AppError(`Received quantity exceeds the outstanding amount for ${line.inventoryItem.name}.`, 400);
        const item = await tx.inventoryItem.findUnique({ where: { id: line.inventoryItemId } });
        if (!item) throw new AppError('The inventory item for this purchase line was not found.', 409);
        const previousStock = Number(item.currentStock);
        const newStock = previousStock + receipt.quantity;
        const unitCost = receipt.unitCost ?? Number(line.unitCost ?? item.costPerUnit ?? 0);
        const updatedItem = await tx.inventoryItem.update({ where: { id: item.id }, data: { currentStock: newStock, costPerUnit: unitCost, status: calculateInventoryStatus(newStock, item.minimumStock) } });
        const nextReceived = Number(line.receivedQuantity) + receipt.quantity;
        await tx.purchaseOrderLine.update({ where: { id: line.id }, data: { receivedQuantity: nextReceived, unitCost } });
        const batch = await createInventoryBatch(tx, { inventoryItemId: item.id, supplierId: current.supplierId, purchaseOrderLineId: line.id, lotCode: receipt.lotCode, quantity: receipt.quantity, expiresAt: receipt.expiresAt, unitCost });
        const movement = await tx.stockMovement.create({ data: { itemId: item.id, userId: req.user.id, supplierId: current.supplierId, type: 'IN', quantity: receipt.quantity, previousStock, newStock, unitCost, reason: `Purchase order ${current.orderNumber} received`, notes: `Lot ${receipt.lotCode}` } });
        await linkBatchMovements(tx, movement.id, [{ batchId: batch.id, quantity: receipt.quantity }], 'IN');
        void updatedItem;
      }
      const updatedLines = await tx.purchaseOrderLine.findMany({ where: { purchaseOrderId: current.id } });
      const fullyReceived = updatedLines.every((line) => Number(line.receivedQuantity) >= Number(line.requestedQuantity));
      return tx.purchaseOrder.update({ where: { id: current.id }, data: { status: fullyReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED', receivedAt: fullyReceived ? new Date() : null }, include: poInclude });
    });
    await auditRequest(req, { action: 'PURCHASE_ORDER_RECEIVED', resourceType: 'PURCHASE_ORDER', resourceId: orderId, metadata: { lines: received.length } }).catch(() => undefined);
    return sendSuccess(res, 200, 'Receipt saved. On-hand stock and lot balances have been updated.', { order });
  } catch (error) { return next(error); }
};

export const cancelPurchaseOrder = async (req, res, next) => {
  try {
    const orderId = id(req.params.id, 'purchase order ID');
    const changed = await prisma.purchaseOrder.updateMany({ where: { id: orderId, status: 'DRAFT' }, data: { status: 'CANCELLED' } });
    if (!changed.count) throw new AppError('Only a draft purchase order can be cancelled.', 409);
    await auditRequest(req, { action: 'PURCHASE_ORDER_CANCELLED', resourceType: 'PURCHASE_ORDER', resourceId: orderId }).catch(() => undefined);
    return sendSuccess(res, 200, 'Draft purchase order cancelled.');
  } catch (error) { return next(error); }
};
