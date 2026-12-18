import prisma from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';
import { auditRequest } from '../utils/audit.js';
import { sendSuccess } from '../utils/response.js';
import { normalizeCustomerEmail } from '../services/customer-growth.service.js';

export const getCustomers = async (req, res, next) => {
  try {
    const customers = await prisma.$queryRaw`
      WITH activity AS (
        SELECT lower(trim(COALESCE(NULLIF(trim("customerEmail"), ''), "customerName"))) AS identity,
          NULLIF(trim("customerName"), '') AS name, NULLIF(trim("customerEmail"), '') AS email,
          1::bigint AS order_count, 0::double precision AS spend, COALESCE("updatedAt", "createdAt") AS last_activity
        FROM "orders" WHERE "restaurantId" = ${req.user.restaurantId} AND (NULLIF(trim("customerName"), '') IS NOT NULL OR NULLIF(trim("customerEmail"), '') IS NOT NULL)
        UNION ALL
        SELECT lower(trim(COALESCE(NULLIF(trim("customerEmail"), ''), "customerName"))) AS identity,
          NULLIF(trim("customerName"), '') AS name, NULLIF(trim("customerEmail"), '') AS email,
          0::bigint AS order_count, CASE WHEN "status" = 'COMPLETED' THEN "totalAmount" ELSE 0 END AS spend,
          COALESCE("updatedAt", "createdAt") AS last_activity
        FROM "sales" WHERE "restaurantId" = ${req.user.restaurantId} AND (NULLIF(trim("customerName"), '') IS NOT NULL OR NULLIF(trim("customerEmail"), '') IS NOT NULL)
      ), rollup AS (
        SELECT identity, COALESCE(MAX(name), MAX(email)) AS name, MAX(email) AS email,
          SUM(order_count)::integer AS orders, SUM(spend)::double precision AS spend, MAX(last_activity) AS last_activity
        FROM activity GROUP BY identity
      )
      SELECT cp.id::text AS id, COALESCE(cp.name, r.name, cp.email) AS name, cp.email, cp.phone,
        cp."loyaltyPoints", COALESCE(r.orders, 0)::integer AS orders, COALESCE(r.spend, 0)::double precision AS spend,
        r.last_activity AS "lastActivity"
      FROM "customer_profiles" cp LEFT JOIN rollup r ON r.identity = cp."emailNormalized"
      WHERE cp."restaurantId" = ${req.user.restaurantId}
      UNION ALL
      SELECT r.identity AS id, COALESCE(r.name, r.email) AS name, r.email, NULL::text AS phone,
        0::integer AS "loyaltyPoints", r.orders, r.spend, r.last_activity AS "lastActivity"
      FROM rollup r LEFT JOIN "customer_profiles" cp ON cp."restaurantId" = ${req.user.restaurantId} AND cp."emailNormalized" = r.identity
      WHERE cp.id IS NULL
      ORDER BY orders DESC, name ASC
    `;
    return sendSuccess(res, 200, 'Customers retrieved.', { customers });
  } catch (error) { return next(error); }
};

export const createCustomer = async (req, res, next) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = normalizeCustomerEmail(req.body?.email);
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : null;
    if (!name || name.length > 120) throw new AppError('Customer name is required and must not exceed 120 characters.', 400);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError('Enter a valid customer email address.', 400);
    if (phone && phone.length > 40) throw new AppError('Phone must not exceed 40 characters.', 400);
    const customer = await prisma.customerProfile.upsert({
      where: { restaurantId_emailNormalized: { restaurantId: req.user.restaurantId, emailNormalized: email } },
      create: { restaurantId: req.user.restaurantId, name, email, emailNormalized: email, phone },
      update: { name, ...(phone ? { phone } : {}) },
    });
    await auditRequest(req, { action: 'CUSTOMER_PROFILE_CREATED_OR_UPDATED', resourceType: 'CUSTOMER', resourceId: customer.id }).catch(() => undefined);
    return sendSuccess(res, 201, 'Customer profile saved.', { customer });
  } catch (error) { return next(error); }
};

export const getGrowthOverview = async (req, res, next) => {
  try {
    const restaurantId = req.user.restaurantId;
    const [customerStats, productDemand, campaigns] = await Promise.all([
      prisma.$queryRaw`
        WITH visits AS (
          SELECT "customerId", COUNT(*)::integer AS visits, MIN("createdAt") AS first_visit, MAX("createdAt") AS last_visit,
            SUM("subtotal" - "discount")::double precision AS revenue
          FROM "sales" WHERE "restaurantId" = ${restaurantId} AND "status" = 'COMPLETED' AND "customerId" IS NOT NULL GROUP BY "customerId"
        )
        SELECT COUNT(*)::integer AS tracked,
          COUNT(*) FILTER (WHERE visits >= 2)::integer AS repeat,
          COUNT(*) FILTER (WHERE last_visit < CURRENT_TIMESTAMP - INTERVAL '30 days')::integer AS lapsed,
          COUNT(*) FILTER (WHERE first_visit >= CURRENT_TIMESTAMP - INTERVAL '30 days')::integer AS new_last_30_days,
          COALESCE(SUM(revenue), 0)::double precision AS tracked_revenue
        FROM visits
      `,
      prisma.$queryRaw`
        SELECT COALESCE(mp.name, ii.name, 'Removed menu item') AS name,
          SUM(si.quantity)::double precision AS units,
          SUM(si."totalPrice")::double precision AS revenue
        FROM "sale_items" si JOIN "sales" s ON s.id = si."saleId"
        LEFT JOIN "menu_products" mp ON mp.id = si."menuProductId"
        LEFT JOIN "inventory_items" ii ON ii.id = si."inventoryItemId"
        WHERE s."restaurantId" = ${restaurantId} AND s."status" = 'COMPLETED' AND s."createdAt" >= CURRENT_TIMESTAMP - INTERVAL '90 days'
        GROUP BY COALESCE(mp.name, ii.name, 'Removed menu item') ORDER BY units DESC, revenue DESC LIMIT 8
      `,
      prisma.$queryRaw`
        SELECT pc.id, pc.name, pc.code, pc."discountType", pc.value::double precision AS value,
          pc."minimumSpend"::double precision AS "minimumSpend", pc."maxRedemptions", pc.redemptions,
          pc."startsAt", pc."endsAt", pc."isActive",
          COUNT(s.id)::integer AS completed_sales,
          COALESCE(SUM(s."subtotal" - s.discount), 0)::double precision AS attributed_revenue,
          COUNT(DISTINCT s."customerId")::integer AS customers
        FROM "promotion_campaigns" pc LEFT JOIN "sales" s ON s."promotionId" = pc.id AND s."status" = 'COMPLETED'
        WHERE pc."restaurantId" = ${restaurantId}
        GROUP BY pc.id ORDER BY pc."createdAt" DESC LIMIT 100
      `,
    ]);
    const stats = customerStats[0] || { tracked: 0, repeat: 0, lapsed: 0, new_last_30_days: 0, tracked_revenue: 0 };
    const tracked = Number(stats.tracked || 0); const repeat = Number(stats.repeat || 0); const lapsed = Number(stats.lapsed || 0);
    const recommendations = [];
    if (tracked < 10) recommendations.push({ title: 'Build a useful customer history', detail: 'Ask for an email with consent at checkout. Repeat-visit and acquisition patterns become more reliable as identified sales accumulate.', confidence: 'EARLY_DATA' });
    if (lapsed > 0) recommendations.push({ title: 'Invite lapsed customers back', detail: `${lapsed} identified customer(s) have no completed sale in the last 30 days. Create a return-visit offer and use an approved customer contact workflow.`, confidence: 'OBSERVED' });
    if (repeat < tracked && tracked >= 5) recommendations.push({ title: 'Encourage a second visit', detail: `${tracked - repeat} tracked customer(s) have only one completed visit. A first-return promotion can help convert them into repeat customers.`, confidence: 'OBSERVED' });
    const topProduct = productDemand[0];
    if (topProduct) recommendations.push({ title: 'Feature a proven seller', detail: `${topProduct.name} was the highest-volume item in the last 90 days (${Math.round(Number(topProduct.units))} sold). Test it in a promotion and compare the resulting margin in Finance.`, confidence: 'OBSERVED' });
    if (!recommendations.length) recommendations.push({ title: 'Keep measuring campaign lift', detail: 'No clear demand gap stands out in the current period. Run a small, time-limited offer and compare sales with the same weekday baseline.', confidence: 'OBSERVED' });
    return sendSuccess(res, 200, 'Customer growth overview retrieved.', { summary: { trackedCustomers: tracked, repeatCustomers: repeat, lapsedCustomers: lapsed, newCustomersLast30Days: Number(stats.new_last_30_days || 0), trackedRevenue: Number(stats.tracked_revenue || 0), repeatRate: tracked ? repeat / tracked * 100 : null }, topProducts: productDemand.map((row) => ({ name: row.name, units: Number(row.units), revenue: Number(row.revenue) })), campaigns: campaigns.map((row) => ({ id: row.id, name: row.name, code: row.code, discountType: row.discountType, value: Number(row.value), minimumSpend: Number(row.minimumSpend), maxRedemptions: row.maxRedemptions, redemptions: Number(row.redemptions), startsAt: row.startsAt, endsAt: row.endsAt, isActive: row.isActive, completedSales: Number(row.completed_sales), attributedRevenue: Number(row.attributed_revenue), customers: Number(row.customers) })), recommendations });
  } catch (error) { return next(error); }
};

export const createPromotionCampaign = async (req, res, next) => {
  try {
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    const discountType = String(body.discountType || '').toUpperCase();
    const value = Number(body.value); const minimumSpend = Number(body.minimumSpend || 0);
    const startsAt = new Date(body.startsAt); const endsAt = new Date(body.endsAt);
    if (!name || name.length > 120) throw new AppError('Campaign name is required and must not exceed 120 characters.', 400);
    if (!/^[A-Z0-9_-]{3,24}$/.test(code)) throw new AppError('Promotion code must be 3–24 letters, numbers, dashes, or underscores.', 400);
    if (!['PERCENT', 'FIXED'].includes(discountType)) throw new AppError('Choose a valid discount type.', 400);
    if (!Number.isFinite(value) || value <= 0 || !/^\d{1,8}(?:\.\d{1,2})?$/.test(String(body.value)) || (discountType === 'PERCENT' && value > 100)) throw new AppError('Discount must be positive, use at most two decimals, and not exceed 100 percent.', 400);
    if (!Number.isFinite(minimumSpend) || minimumSpend < 0 || !/^\d{1,12}(?:\.\d{1,2})?$/.test(String(body.minimumSpend || 0))) throw new AppError('Minimum spend must be a non-negative amount with at most two decimals.', 400);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) throw new AppError('Choose a valid campaign start and end time.', 400);
    const maxRedemptions = body.maxRedemptions === '' || body.maxRedemptions == null ? null : Number(body.maxRedemptions);
    if (maxRedemptions !== null && (!Number.isInteger(maxRedemptions) || maxRedemptions < 1 || maxRedemptions > 1000000)) throw new AppError('Redemption limit must be a positive whole number.', 400);
    const campaign = await prisma.promotionCampaign.create({ data: { restaurantId: req.user.restaurantId, createdById: req.user.id, name, code, discountType, value: value.toFixed(2), minimumSpend: minimumSpend.toFixed(2), maxRedemptions, startsAt, endsAt } });
    await auditRequest(req, { action: 'PROMOTION_CAMPAIGN_CREATED', resourceType: 'PROMOTION', resourceId: campaign.id, metadata: { code, discountType, value } }).catch(() => undefined);
    return sendSuccess(res, 201, 'Promotion campaign created.', { campaign });
  } catch (error) { return next(error.code === 'P2002' ? new AppError('A promotion already uses this code.', 409) : error); }
};

export const updatePromotionCampaign = async (req, res, next) => {
  try {
    const id = Number(req.params.id); if (!Number.isInteger(id) || id < 1) throw new AppError('Invalid campaign ID.', 400);
    if (typeof req.body?.isActive !== 'boolean') throw new AppError('Provide an active or paused campaign state.', 400);
    const changed = await prisma.promotionCampaign.updateMany({ where: { id }, data: { isActive: req.body.isActive } });
    if (!changed.count) throw new AppError('Promotion campaign not found.', 404);
    const campaign = await prisma.promotionCampaign.findUnique({ where: { id } });
    await auditRequest(req, { action: req.body.isActive ? 'PROMOTION_CAMPAIGN_ACTIVATED' : 'PROMOTION_CAMPAIGN_PAUSED', resourceType: 'PROMOTION', resourceId: id }).catch(() => undefined);
    return sendSuccess(res, 200, 'Promotion campaign updated.', { campaign });
  } catch (error) { return next(error); }
};
