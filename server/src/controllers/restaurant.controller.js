import prisma from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';
import { validateRestaurantName } from '../utils/validation.js';
import { auditRequest } from '../utils/audit.js';

export const getRestaurant = async (req, res, next) => {
  try {
    const restaurant = await prisma.restaurant.findUnique({ where: { id: req.user.restaurantId }, select: { id: true, name: true, createdAt: true, updatedAt: true } });
    if (!restaurant) throw new AppError('Restaurant workspace not found.', 404);
    return res.status(200).json({ success: true, data: { restaurant } });
  } catch (error) { return next(error); }
};

export const updateRestaurant = async (req, res, next) => {
  try {
    if (req.user.role !== 'OWNER') throw new AppError('Only the restaurant owner can update workspace settings.', 403);
    const name = validateRestaurantName(req.body);
    const restaurant = await prisma.restaurant.update({ where: { id: req.user.restaurantId }, data: { name }, select: { id: true, name: true, createdAt: true, updatedAt: true } });
    await auditRequest(req, { action: 'RESTAURANT_SETTINGS_CHANGED', resourceType: 'RESTAURANT', resourceId: restaurant.id }).catch(() => undefined);
    return res.status(200).json({ success: true, message: 'Restaurant settings updated.', data: { restaurant } });
  } catch (error) { return next(error); }
};
