import test from 'node:test';
import assert from 'node:assert/strict';
import { permissionsForRole, roleHasPermission } from '../src/utils/permissions.js';

test('all defined roles have explicit least-privilege permissions', () => {
  const roles = ['OWNER', 'MANAGER', 'HEAD_CHEF', 'CHEF', 'CASHIER', 'INVENTORY_MANAGER', 'ACCOUNTANT', 'STAFF'];
  for (const role of roles) assert.ok(permissionsForRole(role).length > 0, `${role} has permissions`);
  for (const role of ['MANAGER', 'HEAD_CHEF', 'CHEF', 'CASHIER', 'INVENTORY_MANAGER', 'ACCOUNTANT', 'STAFF']) {
    assert.equal(roleHasPermission(role, 'employees:salary:read'), false, `${role} cannot read salaries`);
    assert.equal(roleHasPermission(role, 'users:manage'), false, `${role} cannot manage roles`);
  }
  assert.equal(roleHasPermission('CHEF', 'orders:prepare'), true);
  assert.equal(roleHasPermission('CHEF', 'recipes:read'), true);
  assert.equal(roleHasPermission('CHEF', 'recipes:manage'), false);
  assert.equal(roleHasPermission('CHEF', 'food-safety:complete'), true);
  assert.equal(roleHasPermission('HEAD_CHEF', 'recipes:manage'), true);
  assert.equal(roleHasPermission('CHEF', 'sales:read'), false);
  assert.equal(roleHasPermission('CASHIER', 'sales:create'), true);
  assert.equal(roleHasPermission('CASHIER', 'inventory:adjust'), false);
  assert.equal(roleHasPermission('INVENTORY_MANAGER', 'inventory:adjust'), true);
  assert.equal(roleHasPermission('ACCOUNTANT', 'sales:read'), true);
  assert.equal(roleHasPermission('ACCOUNTANT', 'orders:prepare'), false);
  assert.equal(roleHasPermission('ACCOUNTANT', 'inventory:read'), false);
  assert.equal(roleHasPermission('CASHIER', 'dining:read'), true);
  assert.equal(roleHasPermission('CASHIER', 'dining:manage'), true);
  assert.equal(roleHasPermission('STAFF', 'dining:manage'), true);
  assert.equal(roleHasPermission('CHEF', 'dining:read'), false);
  assert.equal(roleHasPermission('INVENTORY_MANAGER', 'dining:manage'), false);
  assert.equal(roleHasPermission('INVENTORY_MANAGER', 'reports:inventory:read'), true);
  assert.equal(roleHasPermission('INVENTORY_MANAGER', 'reports:sales:read'), false);
  assert.deepEqual(permissionsForRole('INVALID_ROLE'), []);
});
