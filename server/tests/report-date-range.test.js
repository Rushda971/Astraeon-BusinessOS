import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveReportDateRange } from '../src/utils/report-date-range.js';

test('sales report defaults to the latest 30 UTC calendar dates', () => {
  const range = resolveReportDateRange({}, new Date('2026-10-23T12:00:00.000Z'));
  assert.equal(range.fromText, '2026-09-24');
  assert.equal(range.toText, '2026-10-23');
  assert.equal(range.to.toISOString(), '2026-10-23T23:59:59.999Z');
});

test('sales report rejects invalid, reversed, and oversized date ranges', () => {
  assert.throws(() => resolveReportDateRange({ from: '2026-02-30', to: '2026-03-01' }), { statusCode: 400 });
  assert.throws(() => resolveReportDateRange({ from: '2026-03-02', to: '2026-03-01' }), { statusCode: 400 });
  assert.throws(() => resolveReportDateRange({ from: '2024-01-01', to: '2025-01-02' }), { statusCode: 400 });
});
