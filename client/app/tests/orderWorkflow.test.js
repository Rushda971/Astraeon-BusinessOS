import test from 'node:test';
import assert from 'node:assert/strict';
import { nextOrderStatus } from '../src/utils/orderWorkflow.js';

test('front-of-house roles can confirm pending orders only', () => {
  assert.equal(nextOrderStatus('PENDING', 'STAFF', ['orders:confirm']), 'CONFIRMED');
  assert.equal(nextOrderStatus('CONFIRMED', 'STAFF', ['orders:confirm']), undefined);
  assert.equal(nextOrderStatus('PENDING', 'CASHIER', ['orders:confirm']), 'CONFIRMED');
});

test('kitchen staff use dish controls and do not get forbidden order status actions', () => {
  assert.equal(nextOrderStatus('CONFIRMED', 'CHEF', ['orders:prepare']), undefined);
  assert.equal(nextOrderStatus('PROCESSING', 'HEAD_CHEF', ['orders:prepare']), undefined);
});

test('owner and manager can advance the overall order lifecycle', () => {
  assert.equal(nextOrderStatus('READY', 'OWNER', []), 'COMPLETED');
  assert.equal(nextOrderStatus('CONFIRMED', 'MANAGER', []), 'PROCESSING');
});
