import prisma from '../config/prisma.js';
import { resolveReportDateRange } from '../utils/report-date-range.js';

export const getSalesReport = async (req, res, next) => {
  try {
    const { from, to, fromText, toText } = resolveReportDateRange(req.query);

    const [daily, statusGroups] = await Promise.all([
      prisma.$queryRaw`
        SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day,
          COUNT(*)::integer AS "salesCount",
          COUNT(*) FILTER (WHERE "status" = 'COMPLETED')::integer AS "completedSales",
          COUNT(*) FILTER (WHERE "status" = 'COMPLETED' AND "paymentStatus" <> 'PAID')::integer AS "pendingPayments",
          COALESCE(SUM(CASE WHEN "status" = 'COMPLETED' THEN "totalAmount" ELSE 0 END), 0)::double precision AS "salesValue",
          COALESCE(SUM(CASE WHEN "status" = 'COMPLETED' AND "paymentAmountKnown" THEN (SELECT COALESCE(SUM(CASE WHEN p."direction" = 'RECEIPT' THEN p."amount" ELSE -p."amount" END), 0) FROM "payments" p WHERE p."saleId" = "sales"."id") ELSE 0 END), 0)::double precision AS "collectedRevenue",
          COALESCE(SUM(CASE WHEN "status" = 'COMPLETED' AND "paymentAmountKnown" THEN GREATEST("totalAmount" - (SELECT COALESCE(SUM(CASE WHEN p."direction" = 'RECEIPT' THEN p."amount" ELSE -p."amount" END), 0) FROM "payments" p WHERE p."saleId" = "sales"."id"), 0) ELSE 0 END), 0)::double precision AS "pendingCollection",
          COALESCE(SUM(CASE WHEN "status" = 'COMPLETED' AND "paymentStatus" = 'PARTIAL' THEN "totalAmount" ELSE 0 END), 0)::double precision AS "partialPaymentSalesValue"
        FROM "sales"
        WHERE "restaurantId" = ${req.user.restaurantId} AND "createdAt" >= ${from} AND "createdAt" <= ${to}
        GROUP BY date_trunc('day', "createdAt")
        ORDER BY date_trunc('day', "createdAt")
      `,
      prisma.$queryRaw`
        SELECT "status",
          COUNT(*)::integer AS "count",
          COALESCE(SUM("totalAmount"), 0)::double precision AS "totalAmount"
        FROM "sales"
        WHERE "restaurantId" = ${req.user.restaurantId}
          AND "createdAt" >= ${from} AND "createdAt" <= ${to}
        GROUP BY "status"
      `,
    ]);
    const summary = daily.reduce((result, row) => ({
      totalSales: result.totalSales + Number(row.salesCount),
      completedSales: result.completedSales + Number(row.completedSales),
      pendingPayments: result.pendingPayments + Number(row.pendingPayments),
      totalRevenue: result.totalRevenue + Number(row.salesValue),
      collectedRevenue: result.collectedRevenue + Number(row.collectedRevenue),
      pendingCollection: result.pendingCollection + Number(row.pendingCollection),
      partialPaymentSalesValue: result.partialPaymentSalesValue + Number(row.partialPaymentSalesValue),
    }), { totalSales: 0, completedSales: 0, pendingPayments: 0, totalRevenue: 0, collectedRevenue: 0, pendingCollection: 0, partialPaymentSalesValue: 0 });
    summary.averageSaleValue = summary.completedSales ? summary.totalRevenue / summary.completedSales : 0;
    return res.status(200).json({ success: true, data: { range: { from: fromText, to: toText }, summary, statusGroups: statusGroups.map((item) => ({ status: item.status, count: Number(item.count), totalAmount: Number(item.totalAmount) })), daily: daily.map((item) => ({ ...item, salesCount: Number(item.salesCount), completedSales: Number(item.completedSales), pendingPayments: Number(item.pendingPayments), revenue: Number(item.salesValue), collectedRevenue: Number(item.collectedRevenue), pendingCollection: Number(item.pendingCollection), partialPaymentSalesValue: Number(item.partialPaymentSalesValue) })) } });
  } catch (error) { return next(error); }
};
