import prisma from '../config/prisma.js';
import { randomBytes } from 'node:crypto';
import { PDFDocument } from 'pdfkit';
import { AppError } from '../utils/app-error.js';
import { auditRequest } from '../utils/audit.js';
import { sendSuccess } from '../utils/response.js';

const getId = (value, label = 'ID') => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new AppError(`Invalid ${label}.`, 400);
  return parsed;
};
const recipeInclude = { recipeIngredients: { include: { inventoryItem: { select: { id: true, name: true, sku: true, unit: true } } }, orderBy: { id: 'asc' } } };
const normalizeRecipe = (body = {}) => {
  const instructions = typeof body.instructions === 'string' ? body.instructions.trim() : '';
  if (instructions.length > 5000) throw new AppError('Cooking standard must not exceed 5000 characters.', 400);
  if (!Array.isArray(body.ingredients) || body.ingredients.length > 100) throw new AppError('Add up to 100 recipe ingredients.', 400);
  const ingredients = body.ingredients.map((line) => {
    const inventoryItemId = getId(line?.inventoryItemId, 'inventory item ID');
    const quantity = Number(line?.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100000) throw new AppError('Each ingredient quantity must be greater than zero.', 400);
    return { inventoryItemId, quantity };
  });
  if (new Set(ingredients.map((line) => line.inventoryItemId)).size !== ingredients.length) throw new AppError('Each ingredient may only appear once in a recipe.', 400);
  const sourceAllergens = body.allergens ?? [];
  if (!Array.isArray(sourceAllergens) || sourceAllergens.length > 30) throw new AppError('Choose up to 30 allergens.', 400);
  const allergens = [...new Set(sourceAllergens.map((item) => String(item).trim()).filter(Boolean))];
  if (allergens.some((item) => item.length > 80)) throw new AppError('Allergen names must not exceed 80 characters.', 400);
  return { instructions: instructions || null, allergens, ingredients };
};

export const getRecipeProducts = async (_req, res, next) => {
  try {
    const products = await prisma.menuProduct.findMany({
      where: { isActive: true },
      include: recipeInclude,
      orderBy: { name: 'asc' },
    });
    return sendSuccess(res, 200, 'Recipe standards retrieved successfully.', { products });
  } catch (error) { return next(error); }
};

export const getRecipeInventory = async (_req, res, next) => {
  try {
    const items = await prisma.inventoryItem.findMany({ select: { id: true, name: true, sku: true, unit: true }, orderBy: { name: 'asc' } });
    return sendSuccess(res, 200, 'Recipe ingredient options retrieved successfully.', { items });
  } catch (error) { return next(error); }
};

export const downloadRecipePdf = async (req, res, next) => {
  try {
    const productId = getId(req.params.productId, 'menu product ID');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const passwordBytes = Buffer.byteLength(password, 'utf8');
    if (passwordBytes < 8 || passwordBytes > 127) throw new AppError('PDF password must be between 8 and 127 UTF-8 bytes.', 400);
    const product = await prisma.menuProduct.findFirst({ where: { id: productId, isActive: true }, include: recipeInclude });
    if (!product) throw new AppError('Menu product not found.', 404);

    const document = new PDFDocument({
      size: 'A4',
      margin: 54,
      pdfVersion: '1.7ext3',
      userPassword: password,
      ownerPassword: randomBytes(32).toString('hex'),
      permissions: { printing: 'highResolution', copying: false, modifying: false, annotating: false, contentAccessibility: true },
      info: { Title: `Recipe standard - ${product.name}`, Author: 'Astraeon BusinessOS' },
    });
    const chunks = [];
    const pdfBuffer = new Promise((resolve, reject) => {
      document.on('data', (chunk) => chunks.push(chunk));
      document.on('end', () => resolve(Buffer.concat(chunks)));
      document.on('error', reject);
    });
    document.fontSize(10).fillColor('#9b372e').text('ASTRAEON BUSINESSOS · KITCHEN STANDARD');
    document.moveDown(0.6).fontSize(24).fillColor('#2e2524').text(product.name);
    document.moveDown(0.25).fontSize(11).fillColor('#6f625d').text(`Target preparation time: ${product.prepTimeMinutes} minutes`);
    document.moveDown().fontSize(14).fillColor('#2e2524').text('Ingredients per serving');
    if (product.recipeIngredients.length) {
      for (const line of product.recipeIngredients) document.fontSize(11).fillColor('#2e2524').text(`•  ${line.inventoryItem.name} — ${Number(line.quantity).toFixed(3)} ${line.inventoryItem.unit}`);
    } else if (product.stockItemId) {
      const stockItem = await prisma.inventoryItem.findUnique({ where: { id: product.stockItemId }, select: { name: true, unit: true } });
      if (stockItem) document.fontSize(11).fillColor('#2e2524').text(`•  ${stockItem.name} — ${Number(product.stockQuantity).toFixed(3)} ${stockItem.unit}`);
    } else {
      document.fontSize(11).fillColor('#6f625d').text('No ingredients are linked yet.');
    }
    document.moveDown().fontSize(14).fillColor('#2e2524').text('Allergen information');
    document.moveDown(0.2).fontSize(11).fillColor('#2e2524').text(product.allergens.length ? product.allergens.join(', ') : 'No allergens recorded.');
    document.moveDown().fontSize(14).fillColor('#2e2524').text('Preparation standard');
    document.moveDown(0.2).fontSize(11).fillColor('#2e2524').text(product.recipeInstructions || 'No preparation steps have been recorded.');
    document.moveDown().fontSize(9).fillColor('#6f625d').text(`Generated ${new Date().toLocaleString()} · Keep this document with authorized kitchen staff.`);
    document.end();
    const buffer = await pdfBuffer;
    const safeName = product.name.normalize('NFKD').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || `recipe-${productId}`;
    res.status(200).set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${safeName}-recipe.pdf"`, 'Content-Length': buffer.length, 'Cache-Control': 'no-store' }).send(buffer);
  } catch (error) { return next(error); }
};

export const updateRecipe = async (req, res, next) => {
  try {
    const productId = getId(req.params.productId, 'menu product ID');
    const recipe = normalizeRecipe(req.body);
    const product = await prisma.menuProduct.findFirst({ where: { id: productId, isActive: true }, select: { id: true, name: true } });
    if (!product) throw new AppError('Menu product not found.', 404);
    const inventoryIds = recipe.ingredients.map((line) => line.inventoryItemId);
    const inventory = inventoryIds.length ? await prisma.inventoryItem.findMany({ where: { id: { in: inventoryIds } }, select: { id: true } }) : [];
    if (inventory.length !== inventoryIds.length) throw new AppError('One or more ingredients do not belong to this restaurant.', 400);
    const updated = await prisma.$transaction(async (tx) => {
      await tx.recipeIngredient.deleteMany({ where: { menuProductId: productId } });
      if (recipe.ingredients.length) {
        await tx.recipeIngredient.createMany({ data: recipe.ingredients.map((ingredient) => ({ menuProductId: productId, ...ingredient })) });
      }
      return tx.menuProduct.update({ where: { id: productId }, data: { allergens: recipe.allergens, recipeInstructions: recipe.instructions }, include: recipeInclude });
    });
    await auditRequest(req, { action: 'RECIPE_STANDARD_UPDATED', resourceType: 'MENU_PRODUCT', resourceId: productId, metadata: { ingredientCount: recipe.ingredients.length, allergens: recipe.allergens } }).catch(() => undefined);
    return sendSuccess(res, 200, 'Recipe standard saved. New orders and sales will use these ingredient quantities.', { product: updated });
  } catch (error) { return next(error); }
};
