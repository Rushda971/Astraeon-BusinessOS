import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateOutstandingAmount } from '../src/utils/sales-accounting.js';

test('cancelled sales do not report an accounts-receivable balance', () => {
  assert.equal(calculateOutstandingAmount({ status: 'CANCELLED', totalAmount: 900 }, 400), 0);
});

test('active sale balance is capped at zero and reflects receipts', () => {
  assert.equal(calculateOutstandingAmount({ status: 'COMPLETED', totalAmount: 900 }, 300), 600);
  assert.equal(calculateOutstandingAmount({ status: 'COMPLETED', totalAmount: 900 }, 1000), 0);
});
