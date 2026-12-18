import { Router } from 'express';
import { createCustomer, createPromotionCampaign, getCustomers, getGrowthOverview, updatePromotionCampaign } from '../controllers/customers.controller.js';
import { getAiGrowthInsights } from '../controllers/ai.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/rbac.middleware.js';

const router = Router();
router.use(authenticate, requirePermission('customers:read'));
router.get('/', getCustomers);
router.get('/growth', requirePermission('growth:read'), getGrowthOverview);
router.post('/growth/ai-insights', requirePermission('growth:read'), getAiGrowthInsights);
router.post('/', requirePermission('customers:manage'), createCustomer);
router.post('/campaigns', requirePermission('promotions:manage'), createPromotionCampaign);
router.patch('/campaigns/:id', requirePermission('promotions:manage'), updatePromotionCampaign);
export default router;
