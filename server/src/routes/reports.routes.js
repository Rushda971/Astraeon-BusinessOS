import { Router } from 'express';
import { getSalesReport } from '../controllers/reports.controller.js';
import { getFinanceReport } from '../controllers/finance.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/rbac.middleware.js';

const router = Router();
router.use(authenticate);
router.get('/sales', requirePermission('reports:sales:read'), getSalesReport);
router.get('/finance', requirePermission('finance:read'), getFinanceReport);
export default router;
