import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizeCashierPricing, authorizeSaleUpdate, requirePermission } from '../middleware/rbac.middleware.js';
import { createSale, getSale, getSales, getSalesSummary, reconcileSalePayment, recordSalePayment, recordSaleRefund, updateSaleStatus } from '../controllers/sales.controller.js';

const router = Router();
router.use(authenticate);
router.get('/summary', requirePermission('sales:read'), getSalesSummary);
router.get('/', requirePermission('sales:read'), getSales);
router.post('/', requirePermission('sales:create'), authorizeCashierPricing, createSale);
router.post('/:id/payments', requirePermission('sales:payment:write'), recordSalePayment);
router.post('/:id/payments/reconcile', requirePermission('sales:status:write'), reconcileSalePayment);
router.post('/:id/refunds', requirePermission('sales:status:write'), recordSaleRefund);
router.get('/:id', requirePermission('sales:read'), getSale);
router.patch('/:id/status', authorizeSaleUpdate, requirePermission('sales:status:write'), updateSaleStatus);
export default router;
