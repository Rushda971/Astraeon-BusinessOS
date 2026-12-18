import prisma from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';
import { sendSuccess } from '../utils/response.js';

const model = process.env.OLLAMA_MODEL || 'llama3.2:3b';
const ollamaUrl = () => {
  const url = new URL(process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new AppError('For this free local AI setup, Ollama must run on this server. Remote AI hosts are disabled.', 503);
  return `${url.origin}/api/chat`;
};
const shortText = (value, max = 240) => typeof value === 'string' ? value.trim().slice(0, max) : '';

export const getAiGrowthInsights = async (req, res, next) => {
  try {
    const restaurantId = req.user.restaurantId;
    const [salesRows, products, customerRows, stockItems] = await Promise.all([
      prisma.$queryRaw`
        SELECT
          COUNT(*) FILTER (WHERE "createdAt" >= CURRENT_TIMESTAMP - INTERVAL '30 days')::integer AS sales_30d,
          COUNT(*) FILTER (WHERE "createdAt" >= CURRENT_TIMESTAMP - INTERVAL '60 days' AND "createdAt" < CURRENT_TIMESTAMP - INTERVAL '30 days')::integer AS sales_prior_30d,
          COALESCE(SUM("totalAmount") FILTER (WHERE "createdAt" >= CURRENT_TIMESTAMP - INTERVAL '30 days'), 0)::double precision AS revenue_30d,
          COALESCE(SUM("totalAmount") FILTER (WHERE "createdAt" >= CURRENT_TIMESTAMP - INTERVAL '60 days' AND "createdAt" < CURRENT_TIMESTAMP - INTERVAL '30 days'), 0)::double precision AS revenue_prior_30d
        FROM "sales" WHERE "restaurantId" = ${restaurantId} AND "status" = 'COMPLETED'
      `,
      prisma.$queryRaw`
        SELECT COALESCE(mp.name, ii.name, 'Removed menu item') AS name,
          SUM(si.quantity)::double precision AS units,
          SUM(si."totalPrice")::double precision AS revenue
        FROM "sale_items" si JOIN "sales" s ON s.id = si."saleId"
        LEFT JOIN "menu_products" mp ON mp.id = si."menuProductId"
        LEFT JOIN "inventory_items" ii ON ii.id = si."inventoryItemId"
        WHERE s."restaurantId" = ${restaurantId} AND s."status" = 'COMPLETED'
          AND s."createdAt" >= CURRENT_TIMESTAMP - INTERVAL '90 days'
        GROUP BY COALESCE(mp.name, ii.name, 'Removed menu item')
        ORDER BY units DESC, revenue DESC LIMIT 8
      `,
      prisma.$queryRaw`
        WITH visits AS (
          SELECT "customerId", COUNT(*) AS visit_count, MAX("createdAt") AS last_visit
          FROM "sales" WHERE "restaurantId" = ${restaurantId} AND "status" = 'COMPLETED' AND "customerId" IS NOT NULL
          GROUP BY "customerId"
        )
        SELECT COUNT(*)::integer AS tracked,
          COUNT(*) FILTER (WHERE visit_count >= 2)::integer AS repeat,
          COUNT(*) FILTER (WHERE last_visit < CURRENT_TIMESTAMP - INTERVAL '30 days')::integer AS lapsed
        FROM visits
      `,
      prisma.inventoryItem.findMany({
        where: { status: { in: ['LOW_STOCK', 'OUT_OF_STOCK'] } },
        select: { name: true, currentStock: true, minimumStock: true, reorderLevel: true, unit: true, status: true },
        orderBy: [{ status: 'desc' }, { name: 'asc' }],
        take: 12,
      }),
    ]);
    const sales = salesRows[0] || {};
    const customers = customerRows[0] || {};
    const businessData = {
      sales: {
        completedCountLast30Days: Number(sales.sales_30d || 0),
        completedCountPrior30Days: Number(sales.sales_prior_30d || 0),
        revenueLast30DaysINR: Number(sales.revenue_30d || 0),
        revenuePrior30DaysINR: Number(sales.revenue_prior_30d || 0),
      },
      topMenuItemsLast90Days: products.map((item) => ({ name: item.name, units: Number(item.units || 0), revenueINR: Number(item.revenue || 0) })),
      customerSegments: { trackedCustomers: Number(customers.tracked || 0), repeatCustomers: Number(customers.repeat || 0), lapsedCustomers30Days: Number(customers.lapsed || 0) },
      inventoryAlerts: stockItems.map((item) => ({ name: item.name, status: item.status, currentStock: Number(item.currentStock), reorderLevel: Number(item.reorderLevel ?? item.minimumStock), unit: item.unit })),
    };
    let response;
    try {
      response = await fetch(ollamaUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          format: 'json',
          options: { temperature: 0.2 },
          messages: [
            { role: 'system', content: 'You are a careful restaurant business analyst. Use only the supplied restaurant aggregates. Return JSON with an "insights" array of at most 4 objects, each with "title", "observation", "action", "area" (profit, demand, retention, or stock), and "confidence" (early-data, directional, or observed). Be concise and practical. Never invent numbers, claim causation, promise profit, or propose contacting customers automatically. If data is sparse, say so and suggest what to measure. Do not request or infer personal customer data.' },
            { role: 'user', content: JSON.stringify(businessData) },
          ],
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      if (error.name === 'TimeoutError' || error.name === 'AbortError') throw new AppError('The local AI model took too long to respond. Try again shortly.', 504);
      throw new AppError('Local AI is unavailable. Start Ollama and ensure the selected model is downloaded.', 503);
    }
    if (!response.ok) throw new AppError('Local AI could not generate recommendations. Check the Ollama model configuration.', 502);
    const result = await response.json();
    let parsed;
    try { parsed = JSON.parse(result.message?.content || '{}'); }
    catch { throw new AppError('Local AI returned an unreadable response. Try again shortly.', 502); }
    const insights = Array.isArray(parsed.insights) ? parsed.insights.slice(0, 4).map((item) => ({
      title: shortText(item.title, 90), observation: shortText(item.observation), action: shortText(item.action),
      area: ['profit', 'demand', 'retention', 'stock'].includes(item.area) ? item.area : 'demand',
      confidence: ['early-data', 'directional', 'observed'].includes(item.confidence) ? item.confidence : 'directional',
    })).filter((item) => item.title && item.observation && item.action) : [];
    if (!insights.length) throw new AppError('Local AI did not return usable recommendations. Try again shortly.', 502);
    return sendSuccess(res, 200, 'AI restaurant insights generated.', { insights, generatedAt: new Date().toISOString(), model });
  } catch (error) { return next(error); }
};
