import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeCashierPricing, authorizeEmployeeWrite, authorizeOrderStatus, authorizeSaleUpdate, requirePermission } from '../src/middleware/rbac.middleware.js';

const run = (middleware, user, body = {}) => {
  const req = { user, body, method: 'PATCH' };
  let error;
  middleware(req, {}, (nextError) => { error = nextError; });
  return error;
};

test('permission middleware denies sensitive module access by role', () => {
  assert.equal(run(requirePermission('employees:salary:read'), { role: 'CHEF' })?.statusCode, 403);
  assert.equal(run(requirePermission('users:manage'), { role: 'CASHIER' })?.statusCode, 403);
  assert.equal(run(requirePermission('sales:payment:write'), { role: 'INVENTORY_MANAGER' })?.statusCode, 403);
  assert.equal(run(requirePermission('orders:prepare'), { role: 'CHEF' }), undefined);
});

test('non-owner employee writes cannot set compensation fields', () => {
  const createReq = { user: { role: 'MANAGER' }, method: 'POST', employeeData: { firstName: 'Asha', salary: 80000 } };
  authorizeEmployeeWrite(createReq, {}, () => {});
  assert.equal(createReq.employeeData.salary, 0);
  const updateReq = { user: { role: 'MANAGER' }, method: 'PUT', employeeData: { designation: 'Lead', salary: 90000 } };
  authorizeEmployeeWrite(updateReq, {}, () => {});
  assert.equal(Object.hasOwn(updateReq.employeeData, 'salary'), false);
  const ownerReq = { user: { role: 'OWNER' }, method: 'PUT', employeeData: { salary: 95000 } };
  authorizeEmployeeWrite(ownerReq, {}, () => {});
  assert.equal(ownerReq.employeeData.salary, 95000);
});

test('cashiers cannot set discounts, taxes, sale status, or refund-like payment states', () => {
  assert.equal(run(authorizeCashierPricing, { role: 'CASHIER' }, { discount: 5 }).statusCode, 403);
  assert.equal(run(authorizeCashierPricing, { role: 'CASHIER' }, { tax: 2 }).statusCode, 403);
  assert.equal(run(authorizeCashierPricing, { role: 'STAFF' }, { discount: 5 }).statusCode, 403);
  assert.equal(run(authorizeCashierPricing, { role: 'CASHIER' }, { discount: 0, tax: 0 }), undefined);
  assert.equal(run(authorizeSaleUpdate, { role: 'CASHIER' }, { status: 'CANCELLED' }).statusCode, 403);
  assert.equal(run(authorizeSaleUpdate, { role: 'CASHIER' }, { paymentStatus: 'PAID' }).statusCode, 403);
  assert.equal(run(authorizeSaleUpdate, { role: 'CASHIER' }, { paymentStatus: 'REFUNDED' }).statusCode, 403);
});

test('front-of-house roles confirm orders while kitchen roles manage dish prep', () => {
  assert.equal(run(authorizeOrderStatus, { role: 'CHEF' }, { status: 'READY' }).statusCode, 403);
  assert.equal(run(authorizeOrderStatus, { role: 'CHEF' }, { status: 'PROCESSING' }).statusCode, 403);
  assert.equal(run(authorizeOrderStatus, { role: 'HEAD_CHEF' }, { status: 'CONFIRMED' }).statusCode, 403);
  assert.equal(run(authorizeOrderStatus, { role: 'HEAD_CHEF' }, { status: 'PROCESSING' }).statusCode, 403);
  assert.equal(run(authorizeOrderStatus, { role: 'MANAGER' }, { status: 'PROCESSING' }), undefined);
  assert.equal(run(authorizeOrderStatus, { role: 'CASHIER' }, { status: 'CONFIRMED' }), undefined);
  assert.equal(run(authorizeOrderStatus, { role: 'STAFF' }, { status: 'CONFIRMED' }), undefined);
  assert.equal(run(authorizeOrderStatus, { role: 'STAFF' }, { status: 'COMPLETED' }).statusCode, 403);
  assert.equal(run(authorizeOrderStatus, { role: 'HEAD_CHEF' }, { status: 'CANCELLED' }).statusCode, 403);
  assert.equal(run(requirePermission('orders:confirm'), { role: 'CASHIER' }), undefined);
  assert.equal(run(requirePermission('orders:confirm'), { role: 'STAFF' }), undefined);
  assert.equal(run(requirePermission('orders:confirm'), { role: 'CHEF' }).statusCode, 403);
});
