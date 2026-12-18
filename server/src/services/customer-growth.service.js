import { AppError } from '../utils/app-error.js';

export const normalizeCustomerEmail = (value) => typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : null;
export const normalizePromotionCode = (value) => typeof value === 'string' ? value.trim().toUpperCase() : '';
export const roundCurrency = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export async function upsertCustomerProfile(tx, { restaurantId, name, email, phone }) {
  const emailNormalized = normalizeCustomerEmail(email);
  if (!emailNormalized) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalized)) throw new AppError('Enter a valid customer email address.', 400);
  const safeName = typeof name === 'string' ? name.trim().slice(0, 120) : '';
  const safePhone = typeof phone === 'string' ? phone.trim().slice(0, 40) || null : null;
  return tx.customerProfile.upsert({
    where: { restaurantId_emailNormalized: { restaurantId, emailNormalized } },
    create: { restaurantId, name: safeName || emailNormalized, email: emailNormalized, emailNormalized, phone: safePhone },
    update: { ...(safeName ? { name: safeName } : {}), ...(safePhone ? { phone: safePhone } : {}) },
  });
}

export async function reservePromotion(tx, { code, subtotal, now = new Date() }) {
  const normalizedCode = normalizePromotionCode(code);
  if (!normalizedCode) return { promotion: null, discount: 0 };
  const promotion = await tx.promotionCampaign.findFirst({ where: {
    code: normalizedCode,
    isActive: true,
    startsAt: { lte: now },
    endsAt: { gte: now },
  } });
  // Enforce the cap after reading, then claim it with an atomic guarded update.
  if (!promotion) {
    const inactiveOrUnknown = await tx.promotionCampaign.findFirst({ where: { code: normalizedCode } });
    if (inactiveOrUnknown) throw new AppError('This promotion is inactive, expired, or has reached its redemption limit.', 409);
    throw new AppError('Promotion code was not found.', 404);
  }
  if (promotion.maxRedemptions !== null && promotion.redemptions >= promotion.maxRedemptions) throw new AppError('This promotion has reached its redemption limit.', 409);
  const amount = Number(subtotal);
  if (amount < Number(promotion.minimumSpend)) throw new AppError(`This promotion requires a minimum spend of ${Number(promotion.minimumSpend).toFixed(2)}.`, 400);
  const discount = promotion.discountType === 'PERCENT'
    ? roundCurrency(amount * Number(promotion.value) / 100)
    : Math.min(amount, roundCurrency(Number(promotion.value)));
  if (discount <= 0) throw new AppError('This promotion does not produce a valid discount.', 400);
  const where = { id: promotion.id, isActive: true, ...(promotion.maxRedemptions === null ? {} : { redemptions: { lt: promotion.maxRedemptions } }) };
  const claimed = await tx.promotionCampaign.updateMany({ where, data: { redemptions: { increment: 1 } } });
  if (claimed.count !== 1) throw new AppError('This promotion was redeemed by another sale. Try again or choose another code.', 409);
  return { promotion, discount };
}

export async function releasePromotion(tx, promotionId) {
  if (!promotionId) return;
  await tx.promotionCampaign.updateMany({ where: { id: promotionId, redemptions: { gt: 0 } }, data: { redemptions: { decrement: 1 } } });
}

export async function awardLoyaltyPoints(tx, { customerId, saleId, eligibleAmount }) {
  if (!customerId) return 0;
  const points = Math.floor(Math.max(0, Number(eligibleAmount)) / 100);
  if (!points) return 0;
  await tx.customerLoyaltyEntry.create({ data: { customerId, saleId, type: 'EARN', points, reason: 'Earned 1 point for each ₹100 of eligible sale value.' } });
  await tx.customerProfile.update({ where: { id: customerId }, data: { loyaltyPoints: { increment: points } } });
  return points;
}

export async function reverseLoyaltyPoints(tx, saleId) {
  const earned = await tx.customerLoyaltyEntry.findFirst({ where: { saleId, type: 'EARN' } });
  if (!earned || earned.points <= 0) return 0;
  await tx.customerLoyaltyEntry.create({ data: { customerId: earned.customerId, saleId, type: 'REVERSAL', points: -earned.points, reason: 'Reversed because the sale was cancelled.' } });
  await tx.customerProfile.update({ where: { id: earned.customerId }, data: { loyaltyPoints: { decrement: earned.points } } });
  return earned.points;
}
