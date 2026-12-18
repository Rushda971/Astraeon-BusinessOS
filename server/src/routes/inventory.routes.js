import { Router } from 'express';

import {
  adjustInventoryItem,
  createInventoryItem,
  createInventoryCategory,
  createSupplier,
  deleteInventoryItem,
  getInventory,
  getInventoryCategories,
  getInventoryItem,
  getInventoryLowStock,
  getInventoryMovements,
  getInventoryReorderSuggestions,
  getInventorySummary,
  getSuppliers,
  stockInInventoryItem,
  stockOutInventoryItem,
  updateInventoryItem,
  updateSupplier,
  wasteInventoryItem,
} from '../controllers/inventory.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizeInventoryRead, authorizeInventoryWrite } from '../middleware/authorizeInventory.middleware.js';
import { requirePermission } from '../middleware/rbac.middleware.js';
import { cancelPurchaseOrder, createPurchaseOrder, createReorderDrafts, getInventoryBatches, getPurchaseOrders, receivePurchaseOrder, sendPurchaseOrder, wasteInventoryBatch } from '../controllers/purchasing.controller.js';

const router = Router();

router.use(authenticate);
router.use(authorizeInventoryRead);

router.get('/categories', getInventoryCategories);
router.post('/categories', authorizeInventoryWrite, createInventoryCategory);
router.get('/suppliers', requirePermission('inventory:suppliers:read'), getSuppliers);
router.post('/suppliers', authorizeInventoryWrite, createSupplier);
router.patch('/suppliers/:id', authorizeInventoryWrite, updateSupplier);
router.get('/movements', requirePermission('inventory:manage'), getInventoryMovements);
router.get('/low-stock', getInventoryLowStock);
router.get('/summary', authorizeInventoryWrite, getInventorySummary);
router.get('/reorder-suggestions', authorizeInventoryWrite, getInventoryReorderSuggestions);
router.get('/batches', requirePermission('inventory:manage'), getInventoryBatches);
router.post('/batches/:id/waste', requirePermission('inventory:stock:write'), wasteInventoryBatch);
router.get('/purchase-orders', requirePermission('inventory:manage'), getPurchaseOrders);
router.post('/purchase-orders', requirePermission('inventory:manage'), createPurchaseOrder);
router.post('/purchase-orders/reorder-drafts', requirePermission('inventory:manage'), createReorderDrafts);
router.post('/purchase-orders/:id/send', requirePermission('inventory:purchase:approve'), sendPurchaseOrder);
router.post('/purchase-orders/:id/receive', requirePermission('inventory:stock:write'), receivePurchaseOrder);
router.post('/purchase-orders/:id/cancel', requirePermission('inventory:manage'), cancelPurchaseOrder);
router.route('/').get(getInventory).post(authorizeInventoryWrite, createInventoryItem);
router.route('/:id').get(getInventoryItem).patch(authorizeInventoryWrite, updateInventoryItem).delete(authorizeInventoryWrite, deleteInventoryItem);
router.post('/:id/stock-in', requirePermission('inventory:stock:write'), stockInInventoryItem);
router.post('/:id/stock-out', requirePermission('inventory:stock:write'), stockOutInventoryItem);
router.post('/:id/adjust', requirePermission('inventory:adjust'), adjustInventoryItem);
router.post('/:id/waste', requirePermission('inventory:stock:write'), wasteInventoryItem);

export default router;
