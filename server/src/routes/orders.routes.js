import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizeCashierPricing, authorizeOrderStatus, requirePermission } from '../middleware/rbac.middleware.js';
import { cancelOrder, createOrder, getKitchenBoard, getOrder, getOrders, getOrdersSummary, updateKitchenItemStatus, updateOrder, updateOrderStatus } from '../controllers/orders.controller.js';

const router = Router();
router.use(authenticate);
router.get('/summary', requirePermission('orders:read'), getOrdersSummary);
router.get('/kitchen-board', requirePermission('orders:prepare'), getKitchenBoard);
router.get('/', requirePermission('orders:read'), getOrders);
router.post('/', requirePermission('orders:create'), authorizeCashierPricing, createOrder);
router.get('/:id', requirePermission('orders:read'), getOrder);
router.patch('/:id/items/:itemId/kitchen-status', requirePermission('orders:prepare'), updateKitchenItemStatus);
router.patch('/:id', requirePermission('orders:edit'), updateOrder);
router.patch('/:id/status', requirePermission('orders:confirm'), authorizeOrderStatus, updateOrderStatus);
router.post('/:id/cancel', requirePermission('orders:cancel'), cancelOrder);
export default router;
