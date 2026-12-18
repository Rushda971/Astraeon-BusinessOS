import prisma from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';
import { sendSuccess } from '../utils/response.js';
import { calculateInventoryStatus } from '../services/inventory.service.js';
import { auditRequest } from '../utils/audit.js';
import { availableInventoryQuantities, consumeInventoryBatches, linkBatchMovements, restoreInventoryBatches } from '../services/inventory-batches.service.js';
import { createLowStockDrafts } from '../services/purchasing.service.js';
import { awardLoyaltyPoints, releasePromotion, reservePromotion, reverseLoyaltyPoints, upsertCustomerProfile } from '../services/customer-growth.service.js';
import { calculateOutstandingAmount } from '../utils/sales-accounting.js';

const include = { items: { include: { inventoryItem: { select: { id: true, name: true, sku: true, unit: true } }, menuProduct: { select: { id: true, name: true, imageUrl: true } } } }, payments: { include: { createdBy: { select: { id: true, fullName: true } } }, orderBy: { receivedAt: 'desc' } }, user: { select: { id: true, fullName: true } } };
const serializeSale = (sale, role) => {
  if (!sale) return sale;
  const payments = sale.payments || [];
  const paidAmount = payments.filter((payment) => payment.direction === 'RECEIPT').reduce((sum, payment) => sum + Number(payment.amount), 0);
  const refundedAmount = payments.filter((payment) => payment.direction === 'REFUND').reduce((sum, payment) => sum + Number(payment.amount), 0);
  return {
    ...sale,
    paidAmount,
    refundedAmount,
    outstandingAmount: calculateOutstandingAmount(sale, paidAmount),
    items: (sale.items || []).map((line) => {
      const safe = { ...line };
      delete safe.consumptionSnapshot;
      if (role === 'CASHIER') { delete safe.costOfGoods; delete safe.costOfGoodsEstimated; }
      return safe;
    }),
  };
};
const lineUsage = (line) => Array.isArray(line.consumptionSnapshot) && line.consumptionSnapshot.length
  ? line.consumptionSnapshot.map((entry) => ({ inventoryItemId: Number(entry.inventoryItemId), quantity: Number(entry.quantity) }))
  : [{ inventoryItemId: line.inventoryItemId, quantity: Number(line.stockQuantity || 1) }];
const aggregateUsage = (lines) => {
  const totals = new Map();
  for (const line of lines) for (const entry of lineUsage(line)) totals.set(entry.inventoryItemId, (totals.get(entry.inventoryItemId) || 0) + Number(line.quantity) * entry.quantity);
  return [...totals].map(([inventoryItemId, quantity]) => ({ inventoryItemId, quantity })).sort((a, b) => a.inventoryItemId - b.inventoryItemId);
};
const positive = (value, label) => { const number = Number(value); if (!Number.isFinite(number) || number <= 0) throw new AppError(label + ' must be a positive number.', 400); return number; };
const text = (value, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) || null : null;
const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const nonNegative = (value, label) => { const number = Number(value || 0); if (!Number.isFinite(number) || number < 0) throw new AppError(label + ' must be a non-negative number.', 400); return roundMoney(number); };
const statuses = ['COMPLETED', 'PENDING', 'CANCELLED'];
const paymentStatuses = ['PAID', 'PENDING', 'PARTIAL'];
const getId = (value) => { const id = Number(value); if (!Number.isInteger(id) || id < 1) throw new AppError('Invalid sale ID.', 400); return id; };
const lockSale = async (tx, saleId, restaurantId) => {
  await tx.$queryRaw`SELECT "id" FROM "sales" WHERE "id" = ${Number(saleId)} AND "restaurantId" = ${Number(restaurantId)} FOR UPDATE`;
};
const validPaymentMethods = ['CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'OTHER'];
const derivePaymentStatus = (paid, total) => paid <= 0 ? 'PENDING' : paid + 0.005 >= total ? 'PAID' : 'PARTIAL';
const lineCostOfGoods = (consumption, quantity, inventoryById) => {
  const ingredients = consumption.map((usage) => ({ usage, item: inventoryById.get(usage.inventoryItemId) }));
  if (ingredients.some(({ item }) => !item || item.costPerUnit === null || item.costPerUnit === undefined)) return null;
  return roundMoney(ingredients.reduce((sum, { usage, item }) => sum + Number(item.costPerUnit) * Number(usage.quantity), 0) * quantity);
};

export const getSales = async (req, res, next) => {
  try {
    const { search = '', status = '', paymentStatus = '', page = 1, limit = 20 } = req.query;
    const currentPage = Math.max(Number(page) || 1, 1); const take = Math.min(Math.max(Number(limit) || 20, 1), 100); const where = req.user.role === 'CASHIER' ? { userId: req.user.id } : {};
    if (search) where.OR = [{ saleNumber: { contains: String(search) } }, { customerName: { contains: String(search) } }, { customerEmail: { contains: String(search) } }];
    if (status) { const value = String(status).toUpperCase(); if (!statuses.includes(value)) throw new AppError('Invalid sale status.', 400); where.status = value; }
    if (paymentStatus) { const value = String(paymentStatus).toUpperCase(); if (!paymentStatuses.includes(value)) throw new AppError('Invalid payment status.', 400); where.paymentStatus = value; }
    const [sales, total] = await Promise.all([prisma.sale.findMany({ where, include, orderBy: { createdAt: 'desc' }, skip: (currentPage - 1) * take, take }), prisma.sale.count({ where })]);
    return sendSuccess(res, 200, 'Sales retrieved successfully.', { sales: sales.map((sale) => serializeSale(sale, req.user.role)), pagination: { page: currentPage, limit: take, total, totalPages: Math.ceil(total / take) } });
  } catch (error) { return next(error); }
};
export const getSale = async (req, res, next) => { try { const sale = await prisma.sale.findFirst({ where: { id: getId(req.params.id), ...(req.user.role === 'CASHIER' ? { userId: req.user.id } : {}) }, include }); if (!sale) throw new AppError('Sale not found.', 404); return sendSuccess(res, 200, 'Sale retrieved successfully.', { sale: serializeSale(sale, req.user.role) }); } catch (error) { return next(error); } };
export const createSale = async (req, res, next) => {
  try {
    const body = req.body || {}; if (!Array.isArray(body.items) || !body.items.length) throw new AppError('At least one sale item is required.', 400);
    const requested = body.items.map((item) => {
      const inventoryItemId = item.inventoryItemId ? getId(item.inventoryItemId) : null;
      const menuProductId = item.menuProductId ? getId(item.menuProductId) : null;
      if (Boolean(inventoryItemId) === Boolean(menuProductId)) throw new AppError('Each sale line must identify one inventory item or menu product.', 400);
      return { inventoryItemId, menuProductId, quantity: positive(item.quantity, 'Quantity') };
    });
    const itemKeys = requested.map((item) => item.menuProductId ? `menu:${item.menuProductId}` : `inventory:${item.inventoryItemId}`);
    if (new Set(itemKeys).size !== requested.length) throw new AppError('Each inventory item or menu product may only appear once.', 400);
    const requestedDiscount = nonNegative(body.discount, 'Discount'); const tax = nonNegative(body.tax, 'Tax');
    const sale = await prisma.$transaction(async (tx) => {
      const menuIds = requested.filter((item) => item.menuProductId).map((item) => item.menuProductId);
      const menuProducts = menuIds.length ? await tx.menuProduct.findMany({ where: { id: { in: menuIds }, isActive: true, isAvailable: true }, include: { stockItem: true, recipeIngredients: { include: { inventoryItem: true } } } }) : [];
      const productById = new Map(menuProducts.map((product) => [product.id, product]));
      if (productById.size !== new Set(menuIds).size) throw new AppError('One or more menu products are unavailable.', 409);
      const inventoryIds = requested.flatMap((line) => {
        if (line.inventoryItemId) return [line.inventoryItemId];
        const product = productById.get(line.menuProductId);
        return product?.recipeIngredients.length ? product.recipeIngredients.map((ingredient) => ingredient.inventoryItemId) : [product?.stockItemId].filter(Boolean);
      });
      const stock = await tx.inventoryItem.findMany({ where: { id: { in: [...new Set(inventoryIds)] } } });
      const byId = new Map(stock.map((item) => [item.id, item]));
      const items = requested.map((requestedItem) => {
        const product = requestedItem.menuProductId ? productById.get(requestedItem.menuProductId) : null;
        const consumptionSnapshot = product?.recipeIngredients.length
          ? product.recipeIngredients.map((ingredient) => ({ inventoryItemId: ingredient.inventoryItemId, quantity: Number(ingredient.quantity) }))
          : [{ inventoryItemId: product ? product.stockItemId : requestedItem.inventoryItemId, quantity: product ? Number(product.stockQuantity) : 1 }];
        if (consumptionSnapshot.some((ingredient) => !ingredient.inventoryItemId || !byId.has(ingredient.inventoryItemId))) throw new AppError(product ? `${product.name} needs recipe ingredients or a linked inventory item before it can be sold.` : 'One or more inventory items were not found.', product ? 409 : 404);
        const inventoryItemId = consumptionSnapshot[0].inventoryItemId;
        const item = byId.get(inventoryItemId);
        const stockQuantity = product?.recipeIngredients.length ? 1 : consumptionSnapshot[0].quantity;
        const unitPrice = Number(product?.price ?? item.sellingPrice ?? item.costPerUnit ?? 0);
        const totalPrice = roundMoney(unitPrice * requestedItem.quantity);
        return { ...requestedItem, inventoryItemId, menuProductId: product?.id || null, stockQuantity, consumptionSnapshot, unitPrice, totalPrice, costOfGoods: lineCostOfGoods(consumptionSnapshot, requestedItem.quantity, byId), item };
      });
      const required = aggregateUsage(items);
      const availableStock = await availableInventoryQuantities(tx, required.map((line) => line.inventoryItemId));
      for (const line of required) {
        const item = byId.get(line.inventoryItemId);
        if (Number(availableStock.get(line.inventoryItemId) || 0) < line.quantity) throw new AppError(`Insufficient unexpired stock for ${item.name}.`, 400);
      }
      const subtotal = roundMoney(items.reduce((sum, item) => sum + item.totalPrice, 0));
      if (body.promotionCode && typeof body.promotionCode !== 'string') throw new AppError('Promotion code must be text.', 400);
      const promotionResult = await reservePromotion(tx, { code: body.promotionCode, subtotal });
      const discount = roundMoney(requestedDiscount + promotionResult.discount);
      if (discount > subtotal) throw new AppError('Discount cannot exceed the sale subtotal.', 400);
      const now = new Date(); const saleNumber = 'SAL-' + now.getTime().toString().slice(-8) + '-' + Math.floor(Math.random() * 900 + 100);
      const totalAmount = roundMoney(Math.max(subtotal - discount + tax, 0));
      const requestedStatus = String(body.paymentStatus || '').toUpperCase();
      if (body.paidAmount === undefined && requestedStatus === 'PARTIAL') throw new AppError('Enter the exact amount received for a partial payment.', 400);
      const paidAmount = body.paidAmount === undefined ? (requestedStatus === 'PAID' ? totalAmount : 0) : nonNegative(body.paidAmount, 'Amount received');
      if (paidAmount > totalAmount) throw new AppError('Amount received cannot exceed the sale total.', 400);
      const method = String(body.paymentMethod || 'CASH').toUpperCase();
      if (!validPaymentMethods.includes(method)) throw new AppError('Choose a valid payment method.', 400);
      const paymentStatus = derivePaymentStatus(paidAmount, totalAmount);
      const customerProfile = await upsertCustomerProfile(tx, { restaurantId: req.user.restaurantId, name: body.customerName, email: body.customerEmail, phone: body.customerPhone });
      const created = await tx.sale.create({ data: {
        saleNumber,
        customerName: typeof body.customerName === 'string' ? body.customerName.trim() || null : null,
        customerEmail: typeof body.customerEmail === 'string' ? body.customerEmail.trim() || null : null,
        status: 'COMPLETED', paymentStatus, paymentAmountKnown: true, subtotal, discount, tax, totalAmount, userId: req.user.id,
        customerId: customerProfile?.id || null, promotionId: promotionResult.promotion?.id || null,
        items: { create: items.map((item) => ({ inventoryItemId: item.inventoryItemId, menuProductId: item.menuProductId, quantity: item.quantity, stockQuantity: item.stockQuantity, consumptionSnapshot: item.consumptionSnapshot, unitPrice: item.unitPrice, totalPrice: item.totalPrice, costOfGoods: item.costOfGoods, costOfGoodsEstimated: item.costOfGoods !== null })) },
        ...(paidAmount > 0 ? { payments: { create: { createdById: req.user.id, direction: 'RECEIPT', amount: paidAmount, method, reference: text(body.paymentReference, 160), receivedAt: now } } } : {}),
      }, include });
      await awardLoyaltyPoints(tx, { customerId: customerProfile?.id, saleId: created.id, eligibleAmount: subtotal - discount });
      for (const usage of required) {
        const item = byId.get(usage.inventoryItemId);
        const stockUsed = usage.quantity;
        const changed = await tx.inventoryItem.updateMany({
          where: { id: item.id, currentStock: { gte: stockUsed } },
          data: { currentStock: { decrement: stockUsed } },
        });
        if (changed.count !== 1) throw new AppError('Insufficient stock for ' + item.name + '.', 400);
        const allocations = await consumeInventoryBatches(tx, item.id, stockUsed);
        const updatedItem = await tx.inventoryItem.findUnique({ where: { id: item.id } });
        const newStock = Number(updatedItem.currentStock);
        const previousStock = newStock + stockUsed;
        await tx.inventoryItem.update({ where: { id: item.id }, data: { status: calculateInventoryStatus(newStock, item.minimumStock) } });
        const movement = await tx.stockMovement.create({ data: { itemId: item.id, userId: req.user.id, supplierId: item.supplierId, type: 'OUT', quantity: stockUsed, previousStock, newStock, unitCost: item.costPerUnit, reason: 'Sale ' + saleNumber, notes: null } });
        await linkBatchMovements(tx, movement.id, allocations, 'OUT');
      }
      await createLowStockDrafts(tx, req.user.id, required.map((line) => line.inventoryItemId));
      return created;
    });
    await auditRequest(req, { action: 'SALE_CREATED', resourceType: 'SALE', resourceId: sale.id, metadata: { totalAmount: sale.totalAmount, paymentStatus: sale.paymentStatus } }).catch(() => undefined);
    return sendSuccess(res, 201, 'Sale created successfully.', { sale: serializeSale(sale, req.user.role) });
  } catch (error) { return next(error); }
};
export const updateSaleStatus = async (req, res, next) => {
  try {
    const status = String(req.body?.status || '').toUpperCase();
    if (!statuses.includes(status)) throw new AppError('A valid sale status is required.', 400);
    const sale = await prisma.$transaction(async (tx) => {
      const current = await tx.sale.findFirst({ where: { id: getId(req.params.id), ...(req.user.role === 'CASHIER' ? { userId: req.user.id } : {}) }, include: { items: true } });
      if (!current) throw new AppError('Sale not found.', 404);
      if (current.status === 'CANCELLED' && status && status !== 'CANCELLED') throw new AppError('Cancelled sales cannot be reopened.', 400);
      if (status === 'CANCELLED' && current.status !== 'CANCELLED') {
        // Claim the transition first so concurrent cancellation requests cannot restore stock twice.
        const claimed = await tx.sale.updateMany({ where: { id: current.id, status: current.status }, data: { status: 'CANCELLED' } });
        if (claimed.count !== 1) throw new AppError('Sale was updated by another request. Refresh and try again.', 409);
        const usage = aggregateUsage(current.items);
        const inventory = await tx.inventoryItem.findMany({ where: { id: { in: usage.map((line) => line.inventoryItemId) } } });
        const byId = new Map(inventory.map((item) => [item.id, item]));
        for (const line of usage) {
          const item = byId.get(line.inventoryItemId);
          if (!item) throw new AppError('Inventory history is incomplete for this sale.', 409);
          const stockReturned = line.quantity;
          const updatedItem = await tx.inventoryItem.update({ where: { id: item.id }, data: { currentStock: { increment: stockReturned } } });
          const newStock = Number(updatedItem.currentStock);
          const previousStock = newStock - stockReturned;
          await tx.inventoryItem.update({ where: { id: item.id }, data: { status: calculateInventoryStatus(newStock, item.minimumStock) } });
          const reversal = await tx.stockMovement.create({ data: { itemId: item.id, userId: req.user.id, supplierId: item.supplierId, type: 'IN', quantity: stockReturned, previousStock, newStock, unitCost: item.costPerUnit, reason: `Sale ${current.saleNumber} cancelled`, notes: null } });
          const original = await tx.stockMovement.findFirst({ where: { itemId: item.id, type: 'OUT', reason: `Sale ${current.saleNumber}` }, orderBy: { createdAt: 'desc' } });
          if (original) await restoreInventoryBatches(tx, original, reversal);
        }
        await tx.order.updateMany({ where: { saleId: current.id, status: 'COMPLETED' }, data: { status: 'CANCELLED' } });
        await releasePromotion(tx, current.promotionId);
        await reverseLoyaltyPoints(tx, current.id);
      }
      return tx.sale.update({ where: { id: current.id }, data: { status }, include });
    });
    await auditRequest(req, { action: status === 'CANCELLED' ? 'SALE_VOIDED' : 'SALE_STATUS_UPDATED', resourceType: 'SALE', resourceId: sale.id, metadata: { status: sale.status } }).catch(() => undefined);
    return sendSuccess(res, 200, 'Sale status updated successfully.', { sale: serializeSale(sale, req.user.role) });
  } catch (error) { return next(error); }
};

export const recordSalePayment = async (req, res, next) => {
  try {
    const saleId = getId(req.params.id);
    const amount = positive(req.body?.amount, 'Payment amount');
    const method = String(req.body?.method || '').toUpperCase();
    if (!validPaymentMethods.includes(method)) throw new AppError('Choose a valid payment method.', 400);
    const payment = await prisma.$transaction(async (tx) => {
      await lockSale(tx, saleId, req.user.restaurantId);
      const sale = await tx.sale.findFirst({ where: { id: saleId, ...(req.user.role === 'CASHIER' ? { userId: req.user.id } : {}) } });
      if (!sale) throw new AppError('Sale not found.', 404);
      if (sale.status === 'CANCELLED') throw new AppError('Cancelled sales cannot receive payments.', 409);
      if (!sale.paymentAmountKnown) throw new AppError('Reconcile this historical partial payment before adding another payment.', 409);
      const totals = await tx.payment.groupBy({ by: ['direction'], where: { saleId }, _sum: { amount: true } });
      const received = Number(totals.find((entry) => entry.direction === 'RECEIPT')?._sum.amount || 0);
      const balance = Math.max(0, Number(sale.totalAmount) - received);
      if (amount > balance + 0.005) throw new AppError('Payment amount cannot exceed the outstanding balance.', 400);
      const created = await tx.payment.create({ data: { saleId, createdById: req.user.id, direction: 'RECEIPT', amount: roundMoney(amount), method, reference: text(req.body?.reference, 160), notes: text(req.body?.notes, 500) } });
      await tx.sale.update({ where: { id: saleId }, data: { paymentStatus: derivePaymentStatus(received + amount, Number(sale.totalAmount)), paymentAmountKnown: true } });
      return created;
    });
    const sale = await prisma.sale.findFirst({ where: { id: saleId }, include });
    await auditRequest(req, { action: 'SALE_PAYMENT_RECORDED', resourceType: 'SALE', resourceId: saleId, metadata: { paymentId: payment.id, amount: payment.amount, method: payment.method } }).catch(() => undefined);
    return sendSuccess(res, 201, 'Payment recorded.', { sale: serializeSale(sale, req.user.role) });
  } catch (error) { return next(error); }
};

export const recordSaleRefund = async (req, res, next) => {
  try {
    const saleId = getId(req.params.id);
    const amount = positive(req.body?.amount, 'Refund amount');
    const method = String(req.body?.method || '').toUpperCase();
    if (!validPaymentMethods.includes(method)) throw new AppError('Choose a valid refund method.', 400);
    const payment = await prisma.$transaction(async (tx) => {
      await lockSale(tx, saleId, req.user.restaurantId);
      const sale = await tx.sale.findUnique({ where: { id: saleId } });
      if (!sale) throw new AppError('Sale not found.', 404);
      if (sale.status !== 'CANCELLED') throw new AppError('Void the sale before recording a refund.', 409);
      if (!sale.paymentAmountKnown) throw new AppError('Reconcile this historical payment before recording a refund.', 409);
      const totals = await tx.payment.groupBy({ by: ['direction'], where: { saleId }, _sum: { amount: true } });
      const received = Number(totals.find((entry) => entry.direction === 'RECEIPT')?._sum.amount || 0);
      const refunded = Number(totals.find((entry) => entry.direction === 'REFUND')?._sum.amount || 0);
      if (amount > received - refunded + 0.005) throw new AppError('Refund cannot exceed the amount actually received.', 400);
      return tx.payment.create({ data: { saleId, createdById: req.user.id, direction: 'REFUND', amount: roundMoney(amount), method, reference: text(req.body?.reference, 160), notes: text(req.body?.notes, 500) } });
    });
    const sale = await prisma.sale.findUnique({ where: { id: saleId }, include });
    await auditRequest(req, { action: 'SALE_REFUND_RECORDED', resourceType: 'SALE', resourceId: saleId, metadata: { paymentId: payment.id, amount: payment.amount, method: payment.method } }).catch(() => undefined);
    return sendSuccess(res, 201, 'Refund recorded.', { sale: serializeSale(sale, req.user.role) });
  } catch (error) { return next(error); }
};

export const reconcileSalePayment = async (req, res, next) => {
  try {
    const saleId = getId(req.params.id);
    const amount = nonNegative(req.body?.amount, 'Amount already received');
    const sale = await prisma.$transaction(async (tx) => {
      await lockSale(tx, saleId, req.user.restaurantId);
      const current = await tx.sale.findUnique({ where: { id: saleId } });
      if (!current) throw new AppError('Sale not found.', 404);
      if (current.paymentAmountKnown) throw new AppError('This sale payment amount is already known.', 409);
      if (current.status === 'CANCELLED') throw new AppError('Reconcile the sale before cancelling it.', 409);
      if (amount > Number(current.totalAmount)) throw new AppError('Amount received cannot exceed the sale total.', 400);
      if (amount > 0) await tx.payment.create({ data: { saleId, createdById: req.user.id, direction: 'RECEIPT', amount, method: 'OTHER', reference: text(req.body?.reference, 160), notes: 'Historical payment amount reconciled by an authorized manager.', receivedAt: current.createdAt } });
      return tx.sale.update({ where: { id: saleId }, data: { paymentAmountKnown: true, paymentStatus: derivePaymentStatus(amount, Number(current.totalAmount)) }, include });
    });
    await auditRequest(req, { action: 'SALE_LEGACY_PAYMENT_RECONCILED', resourceType: 'SALE', resourceId: saleId, metadata: { amount } }).catch(() => undefined);
    return sendSuccess(res, 200, 'Historical payment balance reconciled.', { sale: serializeSale(sale, req.user.role) });
  } catch (error) { return next(error); }
};

export const getSalesSummary = async (req, res, next) => {
  try {
    const where = req.user.role === 'CASHIER' ? { userId: req.user.id } : {};
    const [groups, paymentGroups, completedTotals, completedReceipts, unknownPaymentCount] = await Promise.all([
      prisma.sale.groupBy({ by: ['status', 'paymentStatus'], where, _count: { _all: true }, _sum: { totalAmount: true } }),
      prisma.payment.groupBy({ by: ['direction'], where: req.user.role === 'CASHIER' ? { sale: { userId: req.user.id } } : {}, _sum: { amount: true } }),
      req.user.role === 'CASHIER' ? Promise.resolve({ _sum: { totalAmount: 0 } }) : prisma.sale.aggregate({ where: { ...where, status: 'COMPLETED' }, _sum: { totalAmount: true } }),
      req.user.role === 'CASHIER' ? Promise.resolve({ _sum: { amount: 0 } }) : prisma.payment.aggregate({ where: { direction: 'RECEIPT', sale: { status: 'COMPLETED' } }, _sum: { amount: true } }),
      req.user.role === 'CASHIER' ? Promise.resolve(0) : prisma.sale.count({ where: { status: 'COMPLETED', paymentAmountKnown: false } }),
    ]);
    const select = (status, paymentStatus) => groups.filter((group) => group.status === status && (!paymentStatus || group.paymentStatus === paymentStatus));
    const count = (rows) => rows.reduce((sum, row) => sum + row._count._all, 0);
    const amount = (rows) => rows.reduce((sum, row) => sum + Number(row._sum.totalAmount || 0), 0);
    const completed = select('COMPLETED');
    const salesValue = amount(completed);
    const summary = {
      totalSales: count(groups),
      completedSales: count(completed),
      pendingPayments: count(completed.filter((group) => group.paymentStatus !== 'PAID')),
    };
    if (req.user.role !== 'CASHIER') {
      summary.totalRevenue = salesValue;
      const receipts = Number(paymentGroups.find((entry) => entry.direction === 'RECEIPT')?._sum.amount || 0);
      const refunds = Number(paymentGroups.find((entry) => entry.direction === 'REFUND')?._sum.amount || 0);
      summary.collectedAmount = receipts - refunds;
      summary.pendingCollection = Math.max(0, Number(completedTotals._sum.totalAmount || 0) - Number(completedReceipts._sum.amount || 0));
      summary.paymentAmountUnknownCount = unknownPaymentCount;
      summary.partialPaymentSalesValue = amount(select('COMPLETED', 'PARTIAL'));
      summary.averageSaleValue = summary.completedSales ? salesValue / summary.completedSales : 0;
    }
    return sendSuccess(res, 200, 'Sales summary retrieved successfully.', { summary });
  } catch (error) { return next(error); }
};
