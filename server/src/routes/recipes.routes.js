import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/rbac.middleware.js';
import { downloadRecipePdf, getRecipeInventory, getRecipeProducts, updateRecipe } from '../controllers/recipes.controller.js';

const router = Router();
router.use(authenticate, requirePermission('recipes:read'));
router.get('/', getRecipeProducts);
router.get('/inventory-options', getRecipeInventory);
router.post('/:productId/pdf', downloadRecipePdf);
router.put('/:productId', requirePermission('recipes:manage'), updateRecipe);
export default router;
