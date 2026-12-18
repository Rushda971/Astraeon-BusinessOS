import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/rbac.middleware.js';
import { createCategory, createProduct, deleteCategory, deleteProduct, getCategories, getMenuSummary, getProduct, getProducts, updateAvailability, updateCategory, updateProduct } from '../controllers/menu.controller.js';
const router = Router(); router.use(authenticate, requirePermission('menu:read'));
router.get('/summary', getMenuSummary); router.get('/categories', getCategories); router.post('/categories', requirePermission('menu:manage'), createCategory); router.patch('/categories/:id', requirePermission('menu:manage'), updateCategory); router.delete('/categories/:id', requirePermission('menu:manage'), deleteCategory);
router.get('/products', getProducts); router.post('/products', requirePermission('menu:manage'), createProduct); router.get('/products/:id', getProduct); router.patch('/products/:id', requirePermission('menu:manage'), updateProduct); router.patch('/products/:id/availability', requirePermission('menu:availability:write'), updateAvailability); router.delete('/products/:id', requirePermission('menu:manage'), deleteProduct);
export default router;
