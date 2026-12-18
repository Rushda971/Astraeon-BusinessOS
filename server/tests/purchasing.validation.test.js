import test from 'node:test';
import assert from 'node:assert/strict';
import { hasDuplicateReceiptLines } from '../src/controllers/purchasing.controller.js';

test('purchase receipt rejects duplicate purchase order line IDs', () => {
  assert.equal(hasDuplicateReceiptLines([{ lineId: 1 }, { lineId: 1 }]), true);
  assert.equal(hasDuplicateReceiptLines([{ lineId: 1 }, { lineId: 2 }]), false);
  assert.equal(hasDuplicateReceiptLines([]), false);
});
