import test from 'node:test';
import assert from 'node:assert/strict';
import { getDashboardNotifications } from '../src/utils/dashboardNotifications.js';

test('dashboard stock alerts open the purchasing workflow', () => {
  const alerts = getDashboardNotifications([
    { id: 2, name: 'Milk', currentStock: 1, unit: 'L', minimumStock: 4 },
    { id: 3, name: 'Flour', currentStock: 0, unit: 'kg', minimumStock: 5 },
  ]);
  assert.deepEqual(alerts.map(({ id, href, tone }) => [id, href, tone]), [
    ['stock-2', '/purchasing', 'warning'],
    ['stock-3', '/purchasing', 'critical'],
  ]);
});

test('dashboard alerts include pending and processing orders, not completed orders', () => {
  const alerts = getDashboardNotifications([], [
    { id: 7, orderNumber: 'ORD-7', status: 'PENDING', customerName: null },
    { id: 8, orderNumber: 'ORD-8', status: 'PROCESSING', customerName: 'Asha' },
    { id: 9, orderNumber: 'ORD-9', status: 'COMPLETED', customerName: 'Ravi' },
  ]);
  assert.deepEqual(alerts.map(({ id, href }) => [id, href]), [
    ['order-7', '/orders'],
    ['order-8', '/orders'],
  ]);
  assert.match(alerts[0].detail, /Walk-in customer/);
});

test('dashboard notification inbox has a safe empty state', () => {
  assert.deepEqual(getDashboardNotifications(), []);
});
