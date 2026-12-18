import prisma from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';
import { auditRequest } from '../utils/audit.js';
import { resolveReportDateRange } from '../utils/report-date-range.js';
import { sendSuccess } from '../utils/response.js';

const expenseCategories = ['FOOD', 'BEVERAGE', 'RENT', 'UTILITIES', 'PAYROLL', 'SUPPLIES', 'MAINTENANCE', 'DELIVERY_FEES', 'MARKETING', 'TAX', 'OTHER'];
const paymentMethods = ['CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'OTHER'];
const expenseInclude = { createdBy: { select: { id: true, fullName: true } }, voidedBy: { select: { id: true, fullName: true } } };
const text = (value, field, max, required = false) => {
  const result = typeof value === 'string' ? value.trim() : '';
  if (required && !result) throw new AppError(`${field} is required.`, 400);
  if (result.length > max) throw new AppError(`${field} must not exceed ${max} characters.`, 400);
  return result || null;
};
const positiveAmount = (value) => {
  const raw = typeof value === 'number' ? String(value) : String(value ?? '').trim();
  if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(raw) || Number(raw) <= 0) throw new AppError('Amount must be positive and use no more than two decimal places.', 400);
  return Number(raw).toFixed(2);
};
const parseExpenseDate = (value) => {
  if (value === undefined || value === null || value === '') return new Date();
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new AppError('Expense date must be valid.', 400);
  return parsed;
};

export const getFinanceReport = async (req, res, next) => {
  try {
    const { from, to, fromText, toText } = resolveReportDateRange(req.query);
    const restaurantId = req.user.restaurantId;
    const [sales, cogs, payments, expenses, expenseCategoriesByAmount, waste, balances] = await Promise.all([
      prisma.$queryRaw`
        SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day,
          COUNT(*)::integer AS "salesCount",
          COALESCE(SUM("subtotal" - "discount"), 0)::double precision AS "netSales",
          COALESCE(SUM("tax"), 0)::double precision AS "salesTax"
        FROM "sales" WHERE "restaurantId" = ${restaurantId} AND "status" = 'COMPLETED' AND "createdAt" >= ${from} AND "createdAt" <= ${to}
        GROUP BY date_trunc('day', "createdAt") ORDER BY date_trunc('day', "createdAt")
      `,
      prisma.$queryRaw`
        SELECT to_char(date_trunc('day', s."createdAt"), 'YYYY-MM-DD') AS day,
          COALESCE(SUM(si."costOfGoods"), 0)::double precision AS "costOfGoods",
          COUNT(si."id")::integer AS "lineCount",
          COUNT(si."id") FILTER (WHERE si."costOfGoods" IS NOT NULL)::integer AS "costedLineCount",
          COUNT(si."id") FILTER (WHERE si."costOfGoodsEstimated")::integer AS "estimatedLineCount"
        FROM "sales" s LEFT JOIN "sale_items" si ON si."saleId" = s."id"
        WHERE s."restaurantId" = ${restaurantId} AND s."status" = 'COMPLETED' AND s."createdAt" >= ${from} AND s."createdAt" <= ${to}
        GROUP BY date_trunc('day', s."createdAt") ORDER BY date_trunc('day', s."createdAt")
      `,
      prisma.$queryRaw`
        SELECT to_char(date_trunc('day', p."receivedAt"), 'YYYY-MM-DD') AS day,
          COALESCE(SUM(p."amount") FILTER (WHERE p."direction" = 'RECEIPT'), 0)::double precision AS receipts,
          COALESCE(SUM(p."amount") FILTER (WHERE p."direction" = 'REFUND'), 0)::double precision AS refunds
        FROM "payments" p JOIN "sales" s ON s."id" = p."saleId"
        WHERE s."restaurantId" = ${restaurantId} AND p."receivedAt" >= ${from} AND p."receivedAt" <= ${to}
        GROUP BY date_trunc('day', p."receivedAt") ORDER BY date_trunc('day', p."receivedAt")
      `,
      prisma.$queryRaw`
        SELECT to_char(date_trunc('day', "incurredAt"), 'YYYY-MM-DD') AS day,
          COALESCE(SUM("amount") FILTER (WHERE "voidedAt" IS NULL), 0)::double precision AS amount,
          COUNT(*) FILTER (WHERE "voidedAt" IS NULL)::integer AS count
        FROM "expenses" WHERE "restaurantId" = ${restaurantId} AND "incurredAt" >= ${from} AND "incurredAt" <= ${to}
        GROUP BY date_trunc('day', "incurredAt") ORDER BY date_trunc('day', "incurredAt")
      `,
      prisma.expense.groupBy({ by: ['category'], where: { incurredAt: { gte: from, lte: to }, voidedAt: null }, _sum: { amount: true }, _count: { _all: true } }),
      prisma.$queryRaw`
        SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day,
          COALESCE(SUM("estimatedCost"), 0)::double precision AS amount,
          COUNT(*) FILTER (WHERE "estimatedCost" IS NULL)::integer AS "uncostedCount"
        FROM "waste_records" WHERE "restaurantId" = ${restaurantId} AND "createdAt" >= ${from} AND "createdAt" <= ${to}
        GROUP BY date_trunc('day', "createdAt") ORDER BY date_trunc('day', "createdAt")
      `,
      prisma.$queryRaw`
        SELECT COALESCE(SUM(CASE WHEN s."paymentAmountKnown" THEN GREATEST(s."totalAmount" - COALESCE(p.received, 0), 0) ELSE 0 END), 0)::double precision AS outstanding,
          COUNT(*) FILTER (WHERE NOT s."paymentAmountKnown")::integer AS "unknownBalanceCount"
        FROM "sales" s LEFT JOIN (
          SELECT "saleId", SUM("amount") FILTER (WHERE "direction" = 'RECEIPT') AS received
          FROM "payments" GROUP BY "saleId"
        ) p ON p."saleId" = s."id"
        WHERE s."restaurantId" = ${restaurantId} AND s."status" = 'COMPLETED' AND s."createdAt" >= ${from} AND s."createdAt" <= ${to}
      `,
    ]);

    const days = new Map();
    const getDay = (day) => {
      if (!days.has(day)) days.set(day, { day, salesCount: 0, netSales: 0, salesTax: 0, costOfGoods: 0, lineCount: 0, costedLineCount: 0, estimatedLineCount: 0, receipts: 0, refunds: 0, expenses: 0, expenseCount: 0, waste: 0, uncostedWasteCount: 0 });
      return days.get(day);
    };
    for (const row of sales) Object.assign(getDay(row.day), { salesCount: Number(row.salesCount), netSales: Number(row.netSales), salesTax: Number(row.salesTax) });
    for (const row of cogs) Object.assign(getDay(row.day), { costOfGoods: Number(row.costOfGoods), lineCount: Number(row.lineCount), costedLineCount: Number(row.costedLineCount), estimatedLineCount: Number(row.estimatedLineCount) });
    for (const row of payments) Object.assign(getDay(row.day), { receipts: Number(row.receipts), refunds: Number(row.refunds) });
    for (const row of expenses) Object.assign(getDay(row.day), { expenses: Number(row.amount), expenseCount: Number(row.count) });
    for (const row of waste) Object.assign(getDay(row.day), { waste: Number(row.amount), uncostedWasteCount: Number(row.uncostedCount) });

    const daily = [...days.values()].sort((a, b) => a.day.localeCompare(b.day)).map((row) => {
      const cogsComplete = row.lineCount === row.costedLineCount;
      const wasteComplete = row.uncostedWasteCount === 0;
      const grossProfit = cogsComplete ? row.netSales - row.costOfGoods : null;
      const operatingProfit = cogsComplete && wasteComplete ? grossProfit - row.expenses - row.waste : null;
      return { ...row, grossProfit, operatingProfit, netCashMovement: row.receipts - row.refunds };
    });
    const summarySales = daily.reduce((sum, row) => sum + row.netSales, 0);
    const summaryTax = daily.reduce((sum, row) => sum + row.salesTax, 0);
    const summaryCogs = daily.reduce((sum, row) => sum + row.costOfGoods, 0);
    const summaryExpenses = daily.reduce((sum, row) => sum + row.expenses, 0);
    const summaryWaste = daily.reduce((sum, row) => sum + row.waste, 0);
    const totalLines = daily.reduce((sum, row) => sum + row.lineCount, 0);
    const costedLines = daily.reduce((sum, row) => sum + row.costedLineCount, 0);
    const estimatedLines = daily.reduce((sum, row) => sum + row.estimatedLineCount, 0);
    const completeCogs = totalLines === costedLines;
    const wasteComplete = daily.every((row) => row.uncostedWasteCount === 0);
    const receipts = daily.reduce((sum, row) => sum + row.receipts, 0);
    const refunds = daily.reduce((sum, row) => sum + row.refunds, 0);
    const grossProfit = completeCogs ? summarySales - summaryCogs : null;
    const operatingProfit = completeCogs && wasteComplete ? grossProfit - summaryExpenses - summaryWaste : null;
    return sendSuccess(res, 200, 'Finance report retrieved successfully.', {
      range: { from: fromText, to: toText },
      summary: {
        netSales: summarySales,
        salesTax: summaryTax,
        costOfGoods: summaryCogs,
        grossProfit,
        grossMargin: completeCogs && summarySales > 0 ? grossProfit / summarySales * 100 : null,
        expenses: summaryExpenses,
        waste: summaryWaste,
        operatingProfit,
        operatingMargin: operatingProfit !== null && summarySales > 0 ? operatingProfit / summarySales * 100 : null,
        cashReceived: receipts,
        refunds,
        netCashMovement: receipts - refunds,
        outstandingCustomerBalance: Number(balances[0]?.outstanding || 0),
        unknownBalanceCount: Number(balances[0]?.unknownBalanceCount || 0),
        cogsCoverage: { costedLines, totalLines, estimatedLines, uncostedLines: totalLines - costedLines },
      },
      expenseCategories: expenseCategoriesByAmount.map((row) => ({ category: row.category, amount: Number(row._sum.amount || 0), count: row._count._all })),
      daily,
    });
  } catch (error) { return next(error); }
};

export const getExpenses = async (req, res, next) => {
  try {
    const { from, to } = resolveReportDateRange(req.query);
    const expenses = await prisma.expense.findMany({ where: { incurredAt: { gte: from, lte: to } }, include: expenseInclude, orderBy: [{ incurredAt: 'desc' }, { id: 'desc' }], take: 500 });
    const active = expenses.filter((expense) => !expense.voidedAt);
    return sendSuccess(res, 200, 'Expenses retrieved successfully.', { expenses, summary: { count: active.length, total: active.reduce((sum, expense) => sum + Number(expense.amount), 0) } });
  } catch (error) { return next(error); }
};

export const createExpense = async (req, res, next) => {
  try {
    const category = String(req.body?.category || '').trim().toUpperCase();
    if (!expenseCategories.includes(category)) throw new AppError('Choose a valid expense category.', 400);
    const paymentMethod = String(req.body?.paymentMethod || '').trim().toUpperCase();
    if (!paymentMethods.includes(paymentMethod)) throw new AppError('Choose a valid payment method.', 400);
    const expense = await prisma.expense.create({ data: {
      restaurantId: req.user.restaurantId,
      createdById: req.user.id,
      category,
      description: text(req.body?.description, 'Description', 240, true),
      vendor: text(req.body?.vendor, 'Vendor', 160),
      amount: positiveAmount(req.body?.amount),
      paymentMethod,
      reference: text(req.body?.reference, 'Reference', 120),
      notes: text(req.body?.notes, 'Notes', 1000),
      incurredAt: parseExpenseDate(req.body?.incurredAt),
    }, include: expenseInclude });
    await auditRequest(req, { action: 'FINANCE_EXPENSE_CREATED', resourceType: 'EXPENSE', resourceId: expense.id, metadata: { category, amount: expense.amount } }).catch(() => undefined);
    return sendSuccess(res, 201, 'Expense recorded.', { expense });
  } catch (error) { return next(error); }
};

export const voidExpense = async (req, res, next) => {
  try {
    const expenseId = Number(req.params.id);
    if (!Number.isInteger(expenseId) || expenseId < 1) throw new AppError('Invalid expense ID.', 400);
    const voidReason = text(req.body?.reason, 'Void reason', 300, true);
    const changed = await prisma.expense.updateMany({ where: { id: expenseId, voidedAt: null }, data: { voidedAt: new Date(), voidedById: req.user.id, voidReason } });
    if (changed.count !== 1) throw new AppError('Expense was not found or has already been voided.', 409);
    const expense = await prisma.expense.findUnique({ where: { id: expenseId }, include: expenseInclude });
    await auditRequest(req, { action: 'FINANCE_EXPENSE_VOIDED', resourceType: 'EXPENSE', resourceId: expenseId, metadata: { reason: voidReason } }).catch(() => undefined);
    return sendSuccess(res, 200, 'Expense voided. It remains in the audit history and is excluded from profit totals.', { expense });
  } catch (error) { return next(error); }
};
