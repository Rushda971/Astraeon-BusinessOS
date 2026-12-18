import test from 'node:test';
import assert from 'node:assert/strict';
import { getCustomers } from '../src/controllers/customers.controller.js';
import { getSalesReport } from '../src/controllers/reports.controller.js';
import { runWithRestaurant } from '../src/utils/tenant-context.js';

const invoke = async (controller, req) => {
  let response;
  let failure;
  await controller(req, { status() { return this; }, json(body) { response = body; return body; } }, (error) => { failure = error; });
  if (failure) throw failure;
  return response;
};

test('customer and sales reports only return records for the active restaurant', async () => {
  const restaurantId = 2_000_000_000;
  const results = await runWithRestaurant(restaurantId, async () => Promise.all([
    invoke(getCustomers, { user: { restaurantId } }),
    invoke(getSalesReport, { user: { restaurantId }, query: { from: '2026-01-01', to: '2026-01-31' } }),
  ]));
  assert.deepEqual(results[0].data.customers, []);
  assert.equal(results[1].data.summary.totalSales, 0);
  assert.equal(results[1].data.summary.totalRevenue, 0);
  assert.deepEqual(results[1].data.daily, []);
});
