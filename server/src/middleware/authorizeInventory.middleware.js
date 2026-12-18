import { requirePermission } from './rbac.middleware.js';

export const authorizeInventoryRead = requirePermission('inventory:read');
export const authorizeInventoryWrite = requirePermission('inventory:manage');
