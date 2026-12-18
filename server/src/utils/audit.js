import prisma from '../config/prisma.js';

export function recordAuditEvent({ restaurantId, actorId = null, action, resourceType, resourceId = null, outcome = 'SUCCESS', metadata }) {
  return prisma.auditEvent.create({ data: {
    restaurantId: Number(restaurantId),
    actorId: actorId ? Number(actorId) : null,
    action,
    resourceType,
    resourceId: resourceId === null ? null : String(resourceId),
    outcome,
    ...(metadata ? { metadata } : {}),
  } });
}

export const auditRequest = (req, event) => recordAuditEvent({
  restaurantId: req.user.restaurantId,
  actorId: req.user.id,
  ...event,
});
