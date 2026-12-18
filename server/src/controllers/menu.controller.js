import prisma from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';
import { sendSuccess } from '../utils/response.js';
import { availableBatchQuantity } from '../services/inventory-batches.service.js';

const id = (value, label = 'ID') => { const parsed = Number(value); if (!Number.isInteger(parsed) || parsed < 1) throw new AppError(`Invalid ${label}.`, 400); return parsed; };
const string = (value, label, { required = false, max = 500 } = {}) => { const result = typeof value === 'string' ? value.trim() : ''; if (required && !result) throw new AppError(`${label} is required.`, 400); if (result.length > max) throw new AppError(`${label} must not exceed ${max} characters.`, 400); return result || null; };
const price = (value) => { const result = Number(value); if (!Number.isFinite(result) || result < 0) throw new AppError('Price must be a non-negative number.', 400); return Math.round((result + Number.EPSILON) * 100) / 100; };
const stockQuantity = (value) => { const result = Number(value); if (!Number.isFinite(result) || result <= 0 || result > 100000) throw new AppError('Stock quantity per product must be a positive number no greater than 100000.', 400); return result; };
const prepTime = (value) => { const result = Number(value); if (!Number.isInteger(result) || result < 1 || result > 240) throw new AppError('Prep time must be a whole number between 1 and 240 minutes.', 400); return result; };
const boolean = (value, label) => { if (typeof value !== 'boolean') throw new AppError(`${label} must be true or false.`, 400); return value; };
const categoryInclude = { _count: { select: { products: true } } }; const productInclude = { category: { select: { id: true, name: true, isActive: true } }, stockItem: { select: { id: true, name: true, sku: true, unit: true, currentStock: true, batches: { select: { remainingQuantity: true, expiresAt: true } } } } };
const availableStock = (item) => {
  if (!item) return 0;
  return availableBatchQuantity(item.batches) ?? Number(item.currentStock || 0);
};

export const getCategories = async (_req, res, next) => { try { const categories = await prisma.menuCategory.findMany({ include: categoryInclude, orderBy: { name: 'asc' } }); return sendSuccess(res, 200, 'Menu categories retrieved successfully.', { categories }); } catch (error) { return next(error); } };
export const createCategory = async (req, res, next) => { try { const category = await prisma.menuCategory.create({ data: { name: string(req.body?.name, 'Category name', { required: true, max: 100 }), description: string(req.body?.description, 'Description'), imageUrl: string(req.body?.imageUrl, 'Image URL'), ...(req.body?.isActive !== undefined ? { isActive: boolean(req.body.isActive, 'Active status') } : {}) }, include: categoryInclude }); return sendSuccess(res, 201, 'Menu category created successfully.', { category }); } catch (error) { return next(error); } };
export const updateCategory = async (req, res, next) => { try { const data = {}; if (Object.hasOwn(req.body, 'name')) data.name = string(req.body.name, 'Category name', { required: true, max: 100 }); if (Object.hasOwn(req.body, 'description')) data.description = string(req.body.description, 'Description'); if (Object.hasOwn(req.body, 'imageUrl')) data.imageUrl = string(req.body.imageUrl, 'Image URL'); if (Object.hasOwn(req.body, 'isActive')) data.isActive = boolean(req.body.isActive, 'Active status'); const category = await prisma.menuCategory.update({ where: { id: id(req.params.id, 'category ID') }, data, include: categoryInclude }); return sendSuccess(res, 200, 'Menu category updated successfully.', { category }); } catch (error) { return next(error); } };
export const deleteCategory = async (req, res, next) => { try { const categoryId = id(req.params.id, 'category ID'); const count = await prisma.menuProduct.count({ where: { categoryId } }); if (count) throw new AppError('This category cannot be deleted while products are linked to it.', 400); await prisma.menuCategory.delete({ where: { id: categoryId } }); return sendSuccess(res, 200, 'Menu category deleted successfully.'); } catch (error) { return next(error); } };
export const getProducts = async (req, res, next) => {
  try {
    const { search = '', categoryId = '', availability = '', page = 1, limit = 20, sortBy = 'updatedAt', sortOrder = 'desc' } = req.query;
    const where = { isActive: true };
    if (search) where.name = { contains: String(search) };
    if (categoryId) where.categoryId = id(categoryId, 'category ID');
    if (availability !== '') {
      if (!['true', 'false'].includes(String(availability).toLowerCase())) throw new AppError('Availability must be true or false.', 400);
      where.isAvailable = String(availability).toLowerCase() === 'true';
    }
    const take = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const currentPage = Math.max(Number(page) || 1, 1);
    const allowed = ['name', 'price', 'createdAt', 'updatedAt'];
    const orderBy = { [allowed.includes(String(sortBy)) ? sortBy : 'updatedAt']: String(sortOrder).toLowerCase() === 'asc' ? 'asc' : 'desc' };
    const [rows, total] = await Promise.all([
      prisma.menuProduct.findMany({
        where,
        include: { ...productInclude, recipeIngredients: { select: { quantity: true, inventoryItem: { select: { currentStock: true, batches: { select: { remainingQuantity: true, expiresAt: true } } } } } } },
        orderBy,
        skip: (currentPage - 1) * take,
        take,
      }),
      prisma.menuProduct.count({ where }),
    ]);
    const products = rows.map(({ recipeIngredients, ...product }) => {
      const availablePortions = recipeIngredients.length
        ? Math.min(...recipeIngredients.map((line) => Math.floor(availableStock(line.inventoryItem) / Number(line.quantity))))
        : product.stockItem ? Math.floor(availableStock(product.stockItem) / Number(product.stockQuantity)) : 0;
      return { ...product, availablePortions: Math.max(0, availablePortions) };
    });
    return sendSuccess(res, 200, 'Menu products retrieved successfully.', { products, pagination: { page: currentPage, limit: take, total, totalPages: Math.ceil(total / take) } });
  } catch (error) { return next(error); }
};
export const getProduct = async (req, res, next) => { try { const product = await prisma.menuProduct.findUnique({ where: { id: id(req.params.id, 'product ID') }, include: productInclude }); if (!product) throw new AppError('Menu product not found.', 404); return sendSuccess(res, 200, 'Menu product retrieved successfully.', { product }); } catch (error) { return next(error); } };
function productData(body, partial = false) { const data = {}; const has = (key) => Object.hasOwn(body || {}, key); if (!partial || has('name')) data.name = string(body?.name, 'Product name', { required: true, max: 150 }); if (!partial || has('description')) data.description = string(body?.description, 'Description'); if (!partial || has('price')) data.price = price(body?.price); if (!partial || has('categoryId')) data.categoryId = id(body?.categoryId, 'category ID'); if (!partial || has('imageUrl')) data.imageUrl = string(body?.imageUrl, 'Image URL'); if (has('stockItemId')) data.stockItemId = body.stockItemId === null || body.stockItemId === '' ? null : id(body.stockItemId, 'inventory item ID'); if (has('stockQuantity')) data.stockQuantity = stockQuantity(body.stockQuantity); if (!partial || has('prepTimeMinutes')) data.prepTimeMinutes = prepTime(body?.prepTimeMinutes); if (has('isAvailable')) data.isAvailable = boolean(body.isAvailable, 'Availability'); return data; }
const ensureStockItem = async (stockItemId) => { if (stockItemId === null || stockItemId === undefined) return; const item = await prisma.inventoryItem.findUnique({ where: { id: stockItemId }, select: { id: true } }); if (!item) throw new AppError('Select an inventory item from this restaurant.', 400); };
export const createProduct = async (req, res, next) => { try { const data = productData(req.body); const category = await prisma.menuCategory.findUnique({ where: { id: data.categoryId } }); if (!category || !category.isActive) throw new AppError('Select an active menu category.', 400); await ensureStockItem(data.stockItemId); const product = await prisma.menuProduct.create({ data, include: productInclude }); return sendSuccess(res, 201, 'Menu product created successfully.', { product }); } catch (error) { return next(error); } };
export const updateProduct = async (req, res, next) => { try { const data = productData(req.body, true); if (data.categoryId) { const category = await prisma.menuCategory.findUnique({ where: { id: data.categoryId } }); if (!category || !category.isActive) throw new AppError('Select an active menu category.', 400); } await ensureStockItem(data.stockItemId); const product = await prisma.menuProduct.update({ where: { id: id(req.params.id, 'product ID') }, data, include: productInclude }); return sendSuccess(res, 200, 'Menu product updated successfully.', { product }); } catch (error) { return next(error); } };
export const updateAvailability = async (req, res, next) => { try { const product = await prisma.menuProduct.update({ where: { id: id(req.params.id, 'product ID') }, data: { isAvailable: boolean(req.body?.isAvailable, 'Availability') }, include: productInclude }); return sendSuccess(res, 200, 'Product availability updated successfully.', { product }); } catch (error) { return next(error); } };
export const deleteProduct = async (req, res, next) => { try { const product = await prisma.menuProduct.update({ where: { id: id(req.params.id, 'product ID') }, data: { isActive: false, isAvailable: false }, include: productInclude }); return sendSuccess(res, 200, 'Menu product deactivated successfully.', { product }); } catch (error) { return next(error); } };
export const getMenuSummary = async (_req, res, next) => { try { const [totalProducts, availableProducts, totalCategories] = await Promise.all([prisma.menuProduct.count({ where: { isActive: true } }), prisma.menuProduct.count({ where: { isActive: true, isAvailable: true } }), prisma.menuCategory.count({ where: { isActive: true } })]); return sendSuccess(res, 200, 'Menu summary retrieved successfully.', { summary: { totalProducts, availableProducts, unavailableProducts: totalProducts - availableProducts, totalCategories } }); } catch (error) { return next(error); } };
