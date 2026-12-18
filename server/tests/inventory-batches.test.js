import test from 'node:test';
import assert from 'node:assert/strict';
import { availableBatchQuantity } from '../src/services/inventory-batches.service.js';

test('available inventory excludes expired lots and includes unexpired lots', () => {
  const now = new Date('2026-10-27T12:00:00.000Z');
  assert.equal(availableBatchQuantity([
    { remainingQuantity: 8, expiresAt: '2026-10-26T12:00:00.000Z' },
    { remainingQuantity: 3, expiresAt: '2026-10-28T12:00:00.000Z' },
    { remainingQuantity: 2, expiresAt: null },
  ], now), 5);
});

test('legacy inventory without a batch ledger signals fallback to current stock', () => {
  assert.equal(availableBatchQuantity([], new Date()), null);
});
