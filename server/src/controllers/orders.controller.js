import prisma from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';
import { sendSuccess } from '../utils/response.js';
import { calculateInventoryStatus } from '../services/inventory.service.js';
import { auditRequest } from '../utils/audit.js';
import { availableInventoryQuantities, consumeInventoryBatches, linkBatchMovements, restoreInventoryBatches } from '../services/inventory-batches.service.js';
import { createLowStockDrafts } from '../services/purchasing.service.js';
import { awardLoyaltyPoints, releasePromotion, reservePromotion, upsertCustomerProfile } from '../services/customer-growth.service.js';
import { serializeOrderResponse } from '../utils/order-response.js';

const statuses = ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY', 'COMPLETED', 'CANCELLED'];
const transitions = { PENDING: ['CONFIRMED', 'CANCELLED'], CONFIRMED: ['PROCESSING', 'CANCELLED'], PROCESSING: ['READY', 'CANCELLED'], READY: ['COMPLETED', 'CANCELLED'] };
const include = { items: { include: { inventoryItem: { select: { id: true, name: true, sku: true, unit: true } }, menuProduct: { select: { id: true, name: true, imageUrl: true, prepTimeMinutes: true } } } }, user: { select: { id: true, fullName: true } }, sale: { select: { id: true, saleNumber: true, paymentStatus: true } }, diningTable: { select: { id: true, tableNumber: true, area: true } }, reservation: { select: { id: true, customerName: true, partySize: true } } };
const kitchenRoles = new Set(['HEAD_CHEF', 'CHEF']);
const serializeOrder = serializeOrderResponse;
const id = (value) => { const parsed = Number(value); if (!Number.isInteger(parsed) || parsed < 1) throw new AppError('Invalid order ID.', 400); return parsed; };
const number = (value, label, allowZero = true) => { const parsed = Number(value ?? 0); if (!Number.isFinite(parsed) || parsed < 0 || (!allowZero && parsed === 0)) throw new AppError(`${label} must be a ${allowZero ? 'non-negative' : 'positive'} number.`, 400); return parsed; };
const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const lineCostOfGoods = (consumption, quantity, inventoryById) => {
  const ingredients = consumption.map((usage) => ({ usage, item: inventoryById.get(usage.inventoryItemId) }));
  if (ingredients.some(({ item }) => !item || item.costPerUnit === null || item.costPerUnit === undefined)) return null;
  return roundMoney(ingredients.reduce((sum, { usage, item }) => sum + Number(item.costPerUnit) * Number(usage.quantity), 0) * quantity);
};
const text = (value, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) || null : null;
const orderNumber = () => `ORD-${Date.now().toString().slice(-8)}-${Math.floor(Math.random() * 900 + 100)}`;
const saleNumber = () => `SAL-${Date.now().toString().slice(-8)}-${Math.floor(Math.random() * 900 + 100)}`;

function requestedItems(body) {
  if (!Array.isArray(body?.items) || !body.items.length) throw new AppError('At least one order item is required.', 400);
  const items = body.items.map((item) => {
    const inventoryItemId = item.inventoryItemId ? id(item.inventoryItemId) : null;
    const menuProductId = item.menuProductId ? id(item.menuProductId) : null;
    if (Boolean(inventoryItemId) === Boolean(menuProductId)) throw new AppError('Each order line must identify one inventory item or menu product.', 400);
    return { inventoryItemId, menuProductId, quantity: number(item.quantity, 'Quantity', false) };
  });
  const keys = items.map((item) => item.menuProductId ? `menu:${item.menuProductId}` : `inventory:${item.inventoryItemId}`);
  if (new Set(keys).size !== items.length) throw new AppError('Each inventory item or menu product may only appear once.', 400);
  return items;
}

async function resolveOrderLines(tx, requested) {
  const productsWanted = requested.filter((line) => line.menuProductId).map((line) => line.menuProductId);
  const products = productsWanted.length ? await tx.menuProduct.findMany({ where: { id: { in: productsWanted }, isActive: true, isAvailable: true }, include: { stockItem: true, recipeIngredients: { include: { inventoryItem: true } } } }) : [];
  const productsById = new Map(products.map((product) => [product.id, product]));
  const productIds = new Set(productsWanted);
  if (productsById.size !== productIds.size) throw new AppError('One or more menu products are unavailable.', 409);
  const inventoryIds = requested.flatMap((line) => {
    if (line.inventoryItemId) return [line.inventoryItemId];
    const product = productsById.get(line.menuProductId);
    return product?.recipeIngredients.length ? product.recipeIngredients.map((ingredient) => ingredient.inventoryItemId) : [product?.stockItemId].filter(Boolean);
  });
  const inventory = await tx.inventoryItem.findMany({ where: { id: { in: [...new Set(inventoryIds)] } } });
  const inventoryById = new Map(inventory.map((item) => [item.id, item]));
  const resolved = requested.map((line) => {
    const product = line.menuProductId ? productsById.get(line.menuProductId) : null;
    const consumption = product?.recipeIngredients.length
      ? product.recipeIngredients.map((ingredient) => ({ inventoryItemId: ingredient.inventoryItemId, quantity: Number(ingredient.quantity) }))
      : [{ inventoryItemId: product ? product.stockItemId : line.inventoryItemId, quantity: product ? Number(product.stockQuantity) : 1 }];
    if (!consumption.length || consumption.some((ingredient) => !ingredient.inventoryItemId || !inventoryById.has(ingredient.inventoryItemId))) throw new AppError(product ? `${product.name} needs recipe ingredients or a linked inventory item before it can be ordered.` : 'One or more inventory items were not found.', product ? 409 : 404);
    const legacyItem = inventoryById.get(consumption[0].inventoryItemId);
    const unitPrice = Number(product?.price ?? legacyItem?.sellingPrice ?? legacyItem?.costPerUnit ?? 0);
    const stockQuantity = product?.recipeIngredients.length ? 1 : consumption[0].quantity;
    return { inventoryItemId: consumption[0].inventoryItemId, menuProductId: product?.id || null, quantity: line.quantity, stockQuantity, consumptionSnapshot: consumption, prepTimeMinutes: product?.prepTimeMinutes || 15, unitPrice, totalPrice: unitPrice * line.quantity, costOfGoods: lineCostOfGoods(consumption, line.quantity, inventoryById), costOfGoodsEstimated: true };
  });
  const requestedByInventory = new Map();
  for (const line of resolved) for (const usage of line.consumptionSnapshot) requestedByInventory.set(usage.inventoryItemId, (requestedByInventory.get(usage.inventoryItemId) || 0) + line.quantity * usage.quantity);
  const availableStock = await availableInventoryQuantities(tx, [...requestedByInventory.keys()]);
  for (const [inventoryItemId, needed] of requestedByInventory) {
    const item = inventoryById.get(inventoryItemId);
    if (Number(availableStock.get(inventoryItemId) || 0) < needed) throw new AppError(`Insufficient unexpired stock for ${item.name}.`, 400);
  }
  return resolved;
}

const confirmationMovementReason = (order) => `Order ${order.orderNumber} confirmed`;
const placedMovementReason = (order) => `Order ${order.orderNumber} placed`;
const lineUsage = (line) => Array.isArray(line.consumptionSnapshot) && line.consumptionSnapshot.length
  ? line.consumptionSnapshot.map((entry) => ({ inventoryItemId: Number(entry.inventoryItemId), quantity: Number(entry.quantity) }))
  : [{ inventoryItemId: line.inventoryItemId, quantity: Number(line.stockQuantity || 1) }];
const orderUsage = (order) => {
  const totals = new Map();
  for (const line of order.items) for (const entry of lineUsage(line)) totals.set(entry.inventoryItemId, (totals.get(entry.inventoryItemId) || 0) + Number(line.quantity) * entry.quantity);
  return [...totals].map(([inventoryItemId, quantity]) => ({ inventoryItemId, quantity })).sort((a, b) => a.inventoryItemId - b.inventoryItemId);
};

async function hasOrderInventoryMovement(tx, order) {
  if (!order.items.length) return false;
  const inventoryIds = orderUsage(order).map((usage) => usage.inventoryItemId);
  return Boolean(await tx.stockMovement.findFirst({
    where: {
      itemId: { in: inventoryIds },
      type: 'OUT',
      reason: { in: [placedMovementReason(order), confirmationMovementReason(order), `Order ${order.orderNumber} completed`] },
    },
    select: { id: true },
  }));
}

async function deductOrderInventory(tx, order, userId, reason) {
  if (await hasOrderInventoryMovement(tx, order)) return;
  const usage = orderUsage(order);
  const inventory = await tx.inventoryItem.findMany({ where: { id: { in: usage.map((line) => line.inventoryItemId) } } });
  const byId = new Map(inventory.map((item) => [item.id, item]));
  for (const line of usage) {
    const item = byId.get(line.inventoryItemId);
    if (!item) throw new AppError('An order inventory item could not be found.', 409);
    const quantity = line.quantity;
    const changed = await tx.inventoryItem.updateMany({
      where: { id: item.id, currentStock: { gte: quantity } },
      data: { currentStock: { decrement: quantity } },
    });
    if (changed.count !== 1) throw new AppError(`Insufficient stock for ${item.name}.`, 400);
    const allocations = await consumeInventoryBatches(tx, item.id, quantity);
    const updatedItem = await tx.inventoryItem.findUnique({ where: { id: item.id } });
    const newStock = Number(updatedItem.currentStock);
    const previousStock = newStock + quantity;
    await tx.inventoryItem.update({ where: { id: item.id }, data: { status: calculateInventoryStatus(newStock, item.minimumStock) } });
    const movement = await tx.stockMovement.create({ data: { itemId: item.id, userId, supplierId: item.supplierId, type: 'OUT', quantity, previousStock, newStock, unitCost: item.costPerUnit, reason, notes: null } });
    await linkBatchMovements(tx, movement.id, allocations, 'OUT');
  }
  await createLowStockDrafts(tx, userId, usage.map((line) => line.inventoryItemId));
}

async function restoreOrderInventory(tx, order, userId) {
  if (!await hasOrderInventoryMovement(tx, order)) return;
  for (const line of orderUsage(order)) {
    const item = await tx.inventoryItem.findUnique({ where: { id: line.inventoryItemId } });
    if (!item) throw new AppError('An order inventory item could not be found while cancelling.', 409);
    const quantity = line.quantity;
    const updatedItem = await tx.inventoryItem.update({
      where: { id: item.id },
      data: { currentStock: { increment: quantity } },
    });
    const previousStock = Number(updatedItem.currentStock) - quantity;
    const newStock = Number(updatedItem.currentStock);
    await tx.inventoryItem.update({ where: { id: item.id }, data: { status: calculateInventoryStatus(newStock, item.minimumStock) } });
    const reversal = await tx.stockMovement.create({ data: { itemId: item.id, userId, supplierId: item.supplierId, type: 'IN', quantity, previousStock, newStock, unitCost: item.costPerUnit, reason: `Order ${order.orderNumber} cancelled`, notes: null } });
    const original = await tx.stockMovement.findFirst({ where: { itemId: item.id, type: 'OUT', reason: { in: [placedMovementReason(order), confirmationMovementReason(order), `Order ${order.orderNumber} completed`] } }, orderBy: { createdAt: 'desc' } });
    if (original) await restoreInventoryBatches(tx, original, reversal);
  }
}

async function cancelOrderInTransaction(tx, order, userId) {
  if (order.status === 'COMPLETED') throw new AppError('Completed orders cannot be cancelled because they have a linked sale.', 400);
  if (order.status === 'CANCELLED') throw new AppError('Order is already cancelled.', 400);
  const claimed = await tx.order.updateMany({ where: { id: order.id, status: order.status }, data: { status: 'CANCELLED' } });
  if (claimed.count !== 1) throw new AppError('Order was updated by another request. Refresh and try again.', 409);
  await restoreOrderInventory(tx, order, userId);
  await releasePromotion(tx, order.promotionId);
  return tx.order.findUnique({ where: { id: order.id }, include });
}

async function completeOrder(tx, order, userId) {
  if (order.saleId) return order;
  const claimed = await tx.order.updateMany({ where: { id: order.id, status: order.status, saleId: null }, data: { status: 'COMPLETED' } });
  if (claimed.count !== 1) throw new AppError('Order was updated by another request. Refresh and try again.', 409);
  // Orders placed in the current flow already have an OUT movement. Older orders
  // may not, so deduct their stock when they complete.
  if (!await hasOrderInventoryMovement(tx, order)) {
    await deductOrderInventory(tx, order, userId, `Order ${order.orderNumber} completed`);
  }
  const missingCostLines = order.items.filter((line) => line.costOfGoods === null || line.costOfGoods === undefined);
  const missingCosts = missingCostLines.length ? await tx.inventoryItem.findMany({ where: { id: { in: [...new Set(missingCostLines.flatMap(lineUsage).map((entry) => entry.inventoryItemId))] } }, select: { id: true, costPerUnit: true } }) : [];
  const currentCosts = new Map(missingCosts.map((item) => [item.id, item]));
  const saleItems = order.items.map((line) => {
    const estimatedCost = line.costOfGoods === null || line.costOfGoods === undefined
      ? lineCostOfGoods(lineUsage(line), Number(line.quantity), currentCosts)
      : Number(line.costOfGoods);
    return { inventoryItemId: line.inventoryItemId, menuProductId: line.menuProductId, quantity: line.quantity, stockQuantity: line.stockQuantity, consumptionSnapshot: line.consumptionSnapshot, unitPrice: line.unitPrice, totalPrice: line.totalPrice, costOfGoods: estimatedCost, costOfGoodsEstimated: line.costOfGoodsEstimated || (line.costOfGoods === null || line.costOfGoods === undefined) };
  });
  const sale = await tx.sale.create({ data: { saleNumber: saleNumber(), customerName: order.customerName, customerEmail: order.customerEmail, customerId: order.customerId, promotionId: order.promotionId, status: 'COMPLETED', paymentStatus: 'PENDING', subtotal: order.subtotal, discount: order.discount, tax: order.tax, totalAmount: order.totalAmount, userId, items: { create: saleItems } } });
  await awardLoyaltyPoints(tx, { customerId: order.customerId, saleId: sale.id, eligibleAmount: Number(order.subtotal) - Number(order.discount) });
  return tx.order.update({ where: { id: order.id }, data: { status: 'COMPLETED', saleId: sale.id }, include });
}

async function syncKitchenItemsForOrderTransition(tx, order, target) {
  const now = new Date();
  if (target === 'PROCESSING') {
    await tx.orderItem.updateMany({ where: { orderId: order.id, kitchenStatus: 'QUEUED' }, data: { kitchenStatus: 'PREPARING', startedAt: now } });
  }
  if (target === 'READY') {
    const items = await tx.orderItem.findMany({ where: { orderId: order.id, kitchenStatus: { not: 'READY' } }, select: { id: true, startedAt: true } });
    for (const item of items) {
      await tx.orderItem.update({ where: { id: item.id }, data: { kitchenStatus: 'READY', startedAt: item.startedAt || order.confirmedAt || now, readyAt: now } });
    }
  }
}

export const getOrders = async (req, res, next) => {
  try {
    const { search = '', status = '', from, to, sortBy = 'createdAt', sortOrder = 'desc', page = 1, limit = 20 } = req.query;
    const where = {}; const value = String(status).toUpperCase();
    if (value) { if (!statuses.includes(value)) throw new AppError('Invalid order status.', 400); where.status = value; }
    if (search) where.OR = [{ orderNumber: { contains: String(search) } }, { customerName: { contains: String(search) } }, { customerEmail: { contains: String(search) } }];
    if (from || to) { where.createdAt = {}; if (from) where.createdAt.gte = new Date(String(from)); if (to) where.createdAt.lte = new Date(`${to}T23:59:59.999Z`); }
    const take = Math.min(Math.max(Number(limit) || 20, 1), 100); const currentPage = Math.max(Number(page) || 1, 1); const orderBy = ['createdAt', 'totalAmount', 'orderNumber', 'status'].includes(sortBy) ? { [sortBy]: String(sortOrder).toLowerCase() === 'asc' ? 'asc' : 'desc' } : { createdAt: 'desc' };
    const [orders, total] = await Promise.all([prisma.order.findMany({ where, include, orderBy, skip: (currentPage - 1) * take, take }), prisma.order.count({ where })]);
    return sendSuccess(res, 200, 'Orders retrieved successfully.', { orders: orders.map((order) => serializeOrder(order, req.user.role)), pagination: { page: currentPage, limit: take, total, totalPages: Math.ceil(total / take) } });
  } catch (error) { return next(error); }
};

export const getOrder = async (req, res, next) => { try { const order = await prisma.order.findUnique({ where: { id: id(req.params.id) }, include }); if (!order) throw new AppError('Order not found.', 404); return sendSuccess(res, 200, 'Order retrieved successfully.', { order: serializeOrder(order, req.user.role) }); } catch (error) { return next(error); } };

export const getKitchenBoard = async (req, res, next) => {
  try {
    const orders = await prisma.order.findMany({
      where: { status: { in: ['CONFIRMED', 'PROCESSING', 'READY'] } },
      include,
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    return sendSuccess(res, 200, 'Kitchen board retrieved successfully.', { orders: orders.map((order) => serializeOrder(order, req.user.role)) });
  } catch (error) { return next(error); }
};

export const updateKitchenItemStatus = async (req, res, next) => {
  try {
    const orderId = id(req.params.id);
    const itemId = id(req.params.itemId);
    const target = String(req.body?.status || '').toUpperCase();
    if (!['PREPARING', 'READY'].includes(target)) throw new AppError('Choose Preparing or Ready for a dish.', 400);
    const order = await prisma.$transaction(async (tx) => {
      const current = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
      if (!current) throw new AppError('Order not found.', 404);
      if (!['CONFIRMED', 'PROCESSING'].includes(current.status)) throw new AppError('Only confirmed or processing orders can be updated on the kitchen board.', 409);
      const line = current.items.find((item) => item.id === itemId);
      if (!line) throw new AppError('Dish was not found on this order.', 404);
      if (target === 'PREPARING') {
        if (line.kitchenStatus !== 'QUEUED') throw new AppError('This dish has already started or is ready.', 409);
        const startedAt = new Date();
        const claimed = await tx.orderItem.updateMany({ where: { id: line.id, orderId, kitchenStatus: 'QUEUED' }, data: { kitchenStatus: 'PREPARING', startedAt } });
        if (claimed.count !== 1) throw new AppError('Dish status changed. Refresh the kitchen board.', 409);
        if (current.status === 'CONFIRMED') {
          const orderClaimed = await tx.order.updateMany({ where: { id: orderId, status: 'CONFIRMED' }, data: { status: 'PROCESSING' } });
          if (orderClaimed.count !== 1) throw new AppError('Order status changed. Refresh the kitchen board.', 409);
        }
      } else {
        if (line.kitchenStatus !== 'PREPARING' || !line.startedAt) throw new AppError('Start preparing this dish before marking it ready.', 409);
        const readyAt = new Date();
        const claimed = await tx.orderItem.updateMany({ where: { id: line.id, orderId, kitchenStatus: 'PREPARING' }, data: { kitchenStatus: 'READY', readyAt } });
        if (claimed.count !== 1) throw new AppError('Dish status changed. Refresh the kitchen board.', 409);
        const remaining = await tx.orderItem.count({ where: { orderId, kitchenStatus: { not: 'READY' } } });
        if (remaining === 0) await tx.order.updateMany({ where: { id: orderId, status: { in: ['CONFIRMED', 'PROCESSING'] } }, data: { status: 'READY' } });
      }
      return tx.order.findUnique({ where: { id: orderId }, include });
    }, { isolationLevel: 'Serializable' });
    await auditRequest(req, { action: 'KITCHEN_DISH_STATUS_CHANGED', resourceType: 'ORDER', resourceId: order.id, metadata: { itemId, status: target } }).catch(() => undefined);
    return sendSuccess(res, 200, 'Kitchen dish status updated successfully.', { order: serializeOrder(order, req.user.role) });
  } catch (error) { return next(error.code === 'P2034' ? new AppError('The kitchen board changed at the same time. Refresh and try again.', 409) : error); }
};

export const createOrder = async (req, res, next) => {
  try {
    const requested = requestedItems(req.body); const requestedDiscount = roundMoney(number(req.body?.discount, 'Discount')); const tax = roundMoney(number(req.body?.tax, 'Tax'));
    let diningTableId = req.body?.diningTableId ? id(req.body.diningTableId) : null;
    let customerName = req.body?.customerName;
    let customerEmail = req.body?.customerEmail;
    const reservationId = req.body?.reservationId ? id(req.body.reservationId) : null;
    const order = await prisma.$transaction(async (tx) => {
      if (reservationId) {
        const reservation = await tx.reservation.findFirst({ where: { id: reservationId, status: 'SEATED' }, select: { id: true, tableId: true, customerName: true, email: true } });
        if (!reservation || !reservation.tableId) throw new AppError('The linked reservation must be seated at a table before ordering.', 409);
        if (diningTableId && diningTableId !== reservation.tableId) throw new AppError('The selected table does not match this reservation.', 400);
        diningTableId = reservation.tableId;
        if (!customerName) customerName = reservation.customerName;
        if (!customerEmail) customerEmail = reservation.email;
      }
      if (diningTableId) {
        const table = await tx.diningTable.findUnique({ where: { id: diningTableId } });
        if (!table) throw new AppError('Dining table not found.', 404);
        if (reservationId) {
          if (table.status !== 'OCCUPIED') throw new AppError('The reservation table is no longer occupied by this party.', 409);
        } else if (table.status !== 'AVAILABLE') throw new AppError('Choose an available dining table or a seated reservation.', 409);
      }
      const lines = await resolveOrderLines(tx, requested);
      let subtotal = roundMoney(lines.reduce((sum, line) => sum + roundMoney(line.totalPrice), 0));
      for (const line of lines) line.totalPrice = roundMoney(line.totalPrice);
      subtotal = roundMoney(subtotal);
      if (req.body?.promotionCode && typeof req.body.promotionCode !== 'string') throw new AppError('Promotion code must be text.', 400);
      const promotionResult = await reservePromotion(tx, { code: req.body?.promotionCode, subtotal });
      const discount = roundMoney(requestedDiscount + promotionResult.discount);
      if (discount > subtotal) throw new AppError('Discount cannot exceed the order subtotal.', 400);
      const customerProfile = await upsertCustomerProfile(tx, { restaurantId: req.user.restaurantId, name: customerName, email: customerEmail, phone: req.body?.customerPhone });
      const created = await tx.order.create({ data: { orderNumber: orderNumber(), customerName: text(customerName), customerEmail: text(customerEmail), notes: text(req.body?.notes, 500), subtotal, discount, tax, totalAmount: roundMoney(Math.max(subtotal - discount + tax, 0)), userId: req.user.id, diningTableId, reservationId, customerId: customerProfile?.id || null, promotionId: promotionResult.promotion?.id || null, items: { create: lines } }, include: { items: true } });
      if (diningTableId && !reservationId) {
        const occupied = await tx.diningTable.updateMany({ where: { id: diningTableId, status: 'AVAILABLE' }, data: { status: 'OCCUPIED' } });
        if (occupied.count !== 1) throw new AppError('The table was just assigned to another party. Refresh and choose another table.', 409);
      }
      await deductOrderInventory(tx, created, req.user.id, placedMovementReason(created));
      return tx.order.findUnique({ where: { id: created.id }, include });
    });
    await auditRequest(req, { action: 'ORDER_CREATED', resourceType: 'ORDER', resourceId: order.id, metadata: { status: order.status, itemCount: order.items.length } }).catch(() => undefined);
    return sendSuccess(res, 201, 'Order created successfully.', { order: serializeOrder(order, req.user.role) });
  } catch (error) { return next(error); }
};

export const updateOrder = async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({ where: { id: id(req.params.id) } }); if (!order) throw new AppError('Order not found.', 404); if (order.status !== 'PENDING') throw new AppError('Only pending orders can be edited.', 400);
    const data = {}; if (Object.hasOwn(req.body, 'customerName')) data.customerName = text(req.body.customerName); if (Object.hasOwn(req.body, 'customerEmail')) data.customerEmail = text(req.body.customerEmail); if (Object.hasOwn(req.body, 'notes')) data.notes = text(req.body.notes, 500);
    const updated = await prisma.order.update({ where: { id: order.id }, data, include }); return sendSuccess(res, 200, 'Order updated successfully.', { order: serializeOrder(updated, req.user.role) });
  } catch (error) { return next(error); }
};

export const updateOrderStatus = async (req, res, next) => {
  try {
    const target = String(req.body?.status || '').toUpperCase(); if (!statuses.includes(target)) throw new AppError('A valid order status is required.', 400);
    const updated = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: id(req.params.id) }, include: { items: true } }); if (!order) throw new AppError('Order not found.', 404);
      if (!transitions[order.status]?.includes(target)) throw new AppError(`Cannot move an order from ${order.status} to ${target}.`, 400);
      if (target === 'COMPLETED') return completeOrder(tx, order, req.user.id);
      if (target === 'CONFIRMED') {
        const claimed = await tx.order.updateMany({ where: { id: order.id, status: order.status }, data: { status: target, confirmedAt: new Date() } });
        if (claimed.count !== 1) throw new AppError('Order was updated by another request. Refresh and try again.', 409);
        await deductOrderInventory(tx, order, req.user.id, confirmationMovementReason(order));
        return tx.order.findUnique({ where: { id: order.id }, include });
      }
      if (target === 'CANCELLED') return cancelOrderInTransaction(tx, order, req.user.id);
      const claimed = await tx.order.updateMany({ where: { id: order.id, status: order.status }, data: { status: target } });
      if (claimed.count !== 1) throw new AppError('Order was updated by another request. Refresh and try again.', 409);
      if (target === 'PROCESSING' || target === 'READY') await syncKitchenItemsForOrderTransition(tx, order, target);
      return tx.order.findUnique({ where: { id: order.id }, include });
    });
    await auditRequest(req, { action: 'ORDER_STATUS_CHANGED', resourceType: 'ORDER', resourceId: updated.id, metadata: { status: updated.status } }).catch(() => undefined);
    return sendSuccess(res, 200, 'Order status updated successfully.', { order: serializeOrder(updated, req.user.role) });
  } catch (error) { return next(error); }
};

export const cancelOrder = async (req, res, next) => {
  try {
    const cancelled = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: id(req.params.id) }, include: { items: true } });
      if (!order) throw new AppError('Order not found.', 404);
      return cancelOrderInTransaction(tx, order, req.user.id);
    });
    await auditRequest(req, { action: 'ORDER_CANCELLED', resourceType: 'ORDER', resourceId: cancelled.id }).catch(() => undefined);
    return sendSuccess(res, 200, 'Order cancelled successfully.', { order: serializeOrder(cancelled, req.user.role) });
  } catch (error) { return next(error); }
};

export const getOrdersSummary = async (_req, res, next) => {
  try {
    const [groups, recentActivity] = await Promise.all([
      prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.order.findMany({ select: { id: true, orderNumber: true, status: true, totalAmount: true, customerName: true, createdAt: true, updatedAt: true }, orderBy: { updatedAt: 'desc' }, take: 6 }),
    ]);
    const count = (status) => groups.find((group) => group.status === status)?._count._all || 0;
    const summary = { totalOrders: groups.reduce((total, group) => total + group._count._all, 0), pendingOrders: count('PENDING'), processingOrders: count('PROCESSING'), completedOrders: count('COMPLETED'), cancelledOrders: count('CANCELLED'), statusDistribution: statuses.map((status) => ({ status, count: count(status) })), recentActivity };
    if (kitchenRoles.has(_req.user.role) || ['CASHIER', 'STAFF'].includes(_req.user.role)) {
      summary.recentActivity = summary.recentActivity.map(({ id: orderId, orderNumber, status, customerName, createdAt, updatedAt }) => ({ id: orderId, orderNumber, status, customerName, createdAt, updatedAt }));
    }
    return sendSuccess(res, 200, 'Orders summary retrieved successfully.', { summary });
  } catch (error) { return next(error); }
};
