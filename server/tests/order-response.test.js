import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeOrderResponse } from '../src/utils/order-response.js';

const order = {
  customerName: 'Asha', customerEmail: 'asha@example.com', subtotal: 900, discount: 50, tax: 40,
  totalAmount: 890, sale: { id: 2 },
  items: [{ unitPrice: 300, totalPrice: 600, quantity: 2, consumptionSnapshot: [{ inventoryItemId: 3 }] }],
};

test('staff order responses omit customer email and sales financial fields', () => {
  const result = serializeOrderResponse(order, 'STAFF');
  for (const field of ['customerEmail', 'subtotal', 'discount', 'tax', 'totalAmount', 'sale']) assert.equal(field in result, false);
  for (const field of ['unitPrice', 'totalPrice', 'consumptionSnapshot']) assert.equal(field in result.items[0], false);
  assert.equal(result.customerName, 'Asha');
});

test('owner order responses retain permitted financial fields', () => {
  const result = serializeOrderResponse(order, 'OWNER');
  assert.equal(result.customerEmail, 'asha@example.com');
  assert.equal(result.totalAmount, 890);
  assert.equal(result.items[0].unitPrice, 300);
  assert.equal('consumptionSnapshot' in result.items[0], false);
});
