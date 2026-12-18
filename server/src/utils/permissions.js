import { AppError } from './app-error.js';

export const ROLES = Object.freeze({
  OWNER: 'OWNER',
  MANAGER: 'MANAGER',
  HEAD_CHEF: 'HEAD_CHEF',
  CHEF: 'CHEF',
  CASHIER: 'CASHIER',
  INVENTORY_MANAGER: 'INVENTORY_MANAGER',
  ACCOUNTANT: 'ACCOUNTANT',
  STAFF: 'STAFF',
});

const allPermissions = [
  'dashboard:read', 'employees:read', 'employees:manage', 'employees:salary:read',
  'inventory:read', 'inventory:manage', 'inventory:suppliers:read', 'inventory:stock:write', 'inventory:adjust', 'inventory:purchase:approve',
  'menu:read', 'menu:manage', 'menu:availability:write',
  'recipes:read', 'recipes:manage',
  'food-safety:read', 'food-safety:manage', 'food-safety:complete',
  'orders:read', 'orders:create', 'orders:edit', 'orders:confirm', 'orders:prepare', 'orders:cancel',
  'sales:read', 'sales:create', 'sales:payment:write', 'sales:status:write',
  'reports:read', 'reports:sales:read', 'reports:inventory:read', 'reports:employees:read',
  'finance:read', 'finance:expenses:manage',
  'dining:read', 'dining:manage',
  'customers:read', 'customers:manage', 'growth:read', 'promotions:manage', 'users:manage', 'audit:read', 'settings:manage',
];

const permissionsByRole = {
  OWNER: allPermissions,
  MANAGER: allPermissions.filter((permission) => !['employees:salary:read', 'users:manage', 'settings:manage'].includes(permission)),
  HEAD_CHEF: ['dashboard:read', 'inventory:read', 'menu:read', 'menu:availability:write', 'orders:read', 'orders:prepare', 'recipes:read', 'recipes:manage', 'food-safety:read', 'food-safety:manage', 'food-safety:complete'],
  CHEF: ['dashboard:read', 'inventory:read', 'menu:read', 'orders:read', 'orders:prepare', 'recipes:read', 'food-safety:read', 'food-safety:complete'],
  CASHIER: ['dashboard:read', 'inventory:read', 'menu:read', 'orders:read', 'orders:create', 'orders:edit', 'orders:confirm', 'sales:read', 'sales:create', 'sales:payment:write', 'dining:read', 'dining:manage'],
  INVENTORY_MANAGER: ['dashboard:read', 'inventory:read', 'inventory:manage', 'inventory:suppliers:read', 'inventory:stock:write', 'inventory:adjust', 'menu:read', 'reports:inventory:read'],
  ACCOUNTANT: ['dashboard:read', 'sales:read', 'customers:read', 'growth:read', 'reports:sales:read', 'finance:read'],
  // Service staff can enter and confirm orders but cannot prepare dishes or
  // edit financial values; chefs handle preparation on the kitchen board.
  STAFF: ['dashboard:read', 'inventory:read', 'menu:read', 'orders:read', 'orders:create', 'orders:edit', 'orders:confirm', 'dining:read', 'dining:manage'],
};

export const permissionsForRole = (role) => [...(permissionsByRole[role] || [])];
export const roleHasPermission = (role, permission) => permissionsForRole(role).includes(permission);

export const requirePermission = (permission) => (req, _res, next) => {
  if (!req.user || !roleHasPermission(req.user.role, permission)) {
    return next(new AppError('You do not have permission to perform this action.', 403));
  }
  return next();
};

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new AppError('You do not have permission to perform this action.', 403));
  }
  return next();
};

