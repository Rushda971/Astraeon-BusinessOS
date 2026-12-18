import prisma from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';
import { auditRequest } from '../utils/audit.js';
import { sendSuccess } from '../utils/response.js';
import { resolveReportDateRange } from '../utils/report-date-range.js';
import { ACTIVE_RESERVATION_STATUSES, canTransitionReservation, reservationOverlaps, tableCanSeatParty, tableStatusAfterReservationClosure } from '../utils/dining-rules.js';

const tableStatuses = ['AVAILABLE', 'RESERVED', 'OCCUPIED', 'CLEANING', 'INACTIVE'];
const reservationStatuses = ['BOOKED', 'CONFIRMED', 'CHECKED_IN', 'SEATED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'WAITLISTED'];
const tableInclude = { reservations: { where: { status: { in: ACTIVE_RESERVATION_STATUSES } }, select: { id: true, customerName: true, partySize: true, startsAt: true, status: true }, orderBy: { startsAt: 'asc' }, take: 4 } };
const reservationInclude = { table: { select: { id: true, tableNumber: true, area: true, seats: true, status: true } }, createdBy: { select: { id: true, fullName: true } } };
const text = (value, field, max, required = false) => { const result = typeof value === 'string' ? value.trim() : ''; if (required && !result) throw new AppError(`${field} is required.`, 400); if (result.length > max) throw new AppError(`${field} must not exceed ${max} characters.`, 400); return result || null; };
const positiveInt = (value, field, max = 100) => { const result = Number(value); if (!Number.isInteger(result) || result < 1 || result > max) throw new AppError(`${field} must be a whole number between 1 and ${max}.`, 400); return result; };
const dateTime = (value, field) => { const result = new Date(value); if (!value || Number.isNaN(result.getTime())) throw new AppError(`${field} must be a valid date and time.`, 400); return result; };
const idParam = (value, label) => positiveInt(value, label, 2147483647);
const mapDbError = (error) => error?.code === 'P2002' ? new AppError('That table number is already used in this restaurant.', 409) : error?.code === 'P2034' ? new AppError('Dining availability changed at the same time. Refresh and try again.', 409) : error;

export const getDiningTables = async (_req, res, next) => {
  try {
    const tables = await prisma.diningTable.findMany({ include: tableInclude, orderBy: [{ area: 'asc' }, { tableNumber: 'asc' }] });
    return sendSuccess(res, 200, 'Dining tables retrieved.', { tables });
  } catch (error) { return next(error); }
};

export const createDiningTable = async (req, res, next) => {
  try {
    const tableNumber = text(req.body?.tableNumber, 'Table number', 24, true);
    const seats = positiveInt(req.body?.seats ?? 2, 'Seats', 40);
    const table = await prisma.diningTable.create({ data: { restaurantId: req.user.restaurantId, tableNumber, seats, area: text(req.body?.area, 'Area', 80), notes: text(req.body?.notes, 'Notes', 300) } });
    await auditRequest(req, { action: 'DINING_TABLE_CREATED', resourceType: 'DINING_TABLE', resourceId: table.id, metadata: { tableNumber, seats } }).catch(() => undefined);
    return sendSuccess(res, 201, 'Dining table created.', { table });
  } catch (error) { return next(mapDbError(error)); }
};

export const updateDiningTable = async (req, res, next) => {
  try {
    const tableId = idParam(req.params.id, 'Table ID');
    const data = {};
    if (Object.hasOwn(req.body || {}, 'tableNumber')) data.tableNumber = text(req.body.tableNumber, 'Table number', 24, true);
    if (Object.hasOwn(req.body || {}, 'area')) data.area = text(req.body.area, 'Area', 80);
    if (Object.hasOwn(req.body || {}, 'notes')) data.notes = text(req.body.notes, 'Notes', 300);
    if (Object.hasOwn(req.body || {}, 'seats')) data.seats = positiveInt(req.body.seats, 'Seats', 40);
    if (Object.hasOwn(req.body || {}, 'status')) {
      const status = String(req.body.status).toUpperCase();
      if (!tableStatuses.includes(status)) throw new AppError('Choose a valid table status.', 400);
      if (status === 'RESERVED') {
        const assigned = await prisma.reservation.count({ where: { tableId, status: { in: ACTIVE_RESERVATION_STATUSES } } });
        if (!assigned) throw new AppError('Create or assign a reservation before marking this table reserved.', 409);
      }
      if (status === 'AVAILABLE') {
        const active = await prisma.reservation.count({ where: { tableId: tableId, status: { in: ACTIVE_RESERVATION_STATUSES }, startsAt: { gte: new Date(Date.now() - 3 * 60 * 60 * 1000) } } });
        if (active) throw new AppError('This table still has an active reservation. Complete or move it before marking the table available.', 409);
      }
      data.status = status;
    }
    if (!Object.keys(data).length) throw new AppError('Provide at least one table field to update.', 400);
    const changed = await prisma.diningTable.updateMany({ where: { id: tableId }, data });
    if (!changed.count) throw new AppError('Dining table not found.', 404);
    const table = await prisma.diningTable.findUnique({ where: { id: tableId }, include: tableInclude });
    await auditRequest(req, { action: 'DINING_TABLE_UPDATED', resourceType: 'DINING_TABLE', resourceId: table.id, metadata: data }).catch(() => undefined);
    return sendSuccess(res, 200, 'Dining table updated.', { table });
  } catch (error) { return next(mapDbError(error)); }
};

export const getReservations = async (req, res, next) => {
  try {
    const { from, to, fromText, toText } = resolveReportDateRange(req.query);
    const [reservations, waitlist] = await Promise.all([
      prisma.reservation.findMany({ where: { startsAt: { gte: from, lte: to }, status: { not: 'WAITLISTED' } }, include: reservationInclude, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: 500 }),
      prisma.reservation.findMany({ where: { status: 'WAITLISTED' }, include: reservationInclude, orderBy: [{ waitlistPosition: 'asc' }, { createdAt: 'asc' }], take: 250 }),
    ]);
    return sendSuccess(res, 200, 'Reservations retrieved.', { range: { from: fromText, to: toText }, reservations, waitlist });
  } catch (error) { return next(error); }
};

export const createReservation = async (req, res, next) => {
  try {
    const body = req.body || {};
    const isWaitlist = body.type === 'WAITLISTED' || body.status === 'WAITLISTED';
    const customerName = text(body.customerName, 'Customer name', 120, true);
    const partySize = positiveInt(body.partySize, 'Party size', 40);
    const startsAt = isWaitlist ? new Date() : dateTime(body.startsAt, 'Reservation time');
    if (!isWaitlist && startsAt.getTime() < Date.now() - 5 * 60 * 1000) throw new AppError('Reservation time cannot be in the past. Add the party to the waitlist instead.', 400);
    const durationMinutes = positiveInt(body.durationMinutes ?? 90, 'Duration', 720);
    const reservation = await prisma.$transaction(async (tx) => {
      let tableId = body.tableId ? idParam(body.tableId, 'Table ID') : null;
      if (isWaitlist && tableId) throw new AppError('Waitlist parties receive a table when seated.', 400);
      if (tableId) {
        const table = await tx.diningTable.findUnique({ where: { id: tableId } });
        if (!table) throw new AppError('Dining table not found.', 404);
        if (!tableCanSeatParty(table, partySize)) throw new AppError('That table is not available or does not have enough seats for this party.', 409);
        const endAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
        const assigned = await tx.reservation.findMany({ where: { tableId, status: { in: ACTIVE_RESERVATION_STATUSES }, startsAt: { lt: endAt } }, select: { startsAt: true, durationMinutes: true } });
        if (assigned.some((other) => reservationOverlaps(startsAt, durationMinutes, other.startsAt, other.durationMinutes))) throw new AppError('That table already has an overlapping reservation.', 409);
      }
      const lastWaitlistEntry = isWaitlist ? await tx.reservation.findFirst({ where: { status: 'WAITLISTED' }, orderBy: { waitlistPosition: 'desc' }, select: { waitlistPosition: true } }) : null;
      const waitlistPosition = isWaitlist ? Number(lastWaitlistEntry?.waitlistPosition || 0) + 1 : null;
      const created = await tx.reservation.create({ data: {
        restaurantId: req.user.restaurantId,
        createdById: req.user.id,
        tableId,
        customerName,
        phone: text(body.phone, 'Phone', 40),
        email: text(body.email, 'Email', 254),
        partySize,
        startsAt,
        durationMinutes,
        status: isWaitlist ? 'WAITLISTED' : 'BOOKED',
        specialRequests: text(body.specialRequests, 'Special requests', 500),
        waitlistPosition,
        quotedWaitMinutes: isWaitlist && body.quotedWaitMinutes ? positiveInt(body.quotedWaitMinutes, 'Quoted wait time', 720) : null,
      }, include: reservationInclude });
      if (tableId && !isWaitlist) await tx.diningTable.update({ where: { id: tableId }, data: { status: 'RESERVED' } });
      return created;
    }, { isolationLevel: 'Serializable' });
    await auditRequest(req, { action: isWaitlist ? 'WAITLIST_ENTRY_CREATED' : 'RESERVATION_CREATED', resourceType: 'RESERVATION', resourceId: reservation.id, metadata: { partySize, startsAt, tableId: reservation.tableId } }).catch(() => undefined);
    return sendSuccess(res, 201, isWaitlist ? 'Party added to the waitlist.' : 'Reservation created.', { reservation });
  } catch (error) { return next(mapDbError(error)); }
};

export const updateReservation = async (req, res, next) => {
  try {
    const reservationId = idParam(req.params.id, 'Reservation ID');
    const reservation = await prisma.$transaction(async (tx) => {
      const current = await tx.reservation.findUnique({ where: { id: reservationId }, include: reservationInclude });
      if (!current) throw new AppError('Reservation not found.', 404);
      if (!['BOOKED', 'CONFIRMED'].includes(current.status)) throw new AppError('Only upcoming reservations can be edited. Use the waitlist to add a walk-in.', 409);
      const data = {};
      if (Object.hasOwn(req.body || {}, 'customerName')) data.customerName = text(req.body.customerName, 'Customer name', 120, true);
      if (Object.hasOwn(req.body || {}, 'phone')) data.phone = text(req.body.phone, 'Phone', 40);
      if (Object.hasOwn(req.body || {}, 'email')) data.email = text(req.body.email, 'Email', 254);
      if (Object.hasOwn(req.body || {}, 'specialRequests')) data.specialRequests = text(req.body.specialRequests, 'Special requests', 500);
      const partySize = Object.hasOwn(req.body || {}, 'partySize') ? positiveInt(req.body.partySize, 'Party size', 40) : current.partySize;
      const startsAt = Object.hasOwn(req.body || {}, 'startsAt') ? dateTime(req.body.startsAt, 'Reservation time') : current.startsAt;
      const durationMinutes = Object.hasOwn(req.body || {}, 'durationMinutes') ? positiveInt(req.body.durationMinutes, 'Duration', 720) : current.durationMinutes;
      const tableId = Object.hasOwn(req.body || {}, 'tableId') ? (req.body.tableId ? idParam(req.body.tableId, 'Table ID') : null) : current.tableId;
      if (startsAt.getTime() < Date.now() - 5 * 60 * 1000) throw new AppError('Reservation time cannot be in the past.', 400);
      data.partySize = partySize; data.startsAt = startsAt; data.durationMinutes = durationMinutes; data.tableId = tableId;
      if (tableId) {
        const table = await tx.diningTable.findUnique({ where: { id: tableId } });
        if (!tableCanSeatParty(table, partySize)) throw new AppError('The assigned table is unavailable or does not have enough seats.', 409);
        const assigned = await tx.reservation.findMany({ where: { id: { not: current.id }, tableId, status: { in: ACTIVE_RESERVATION_STATUSES }, startsAt: { lt: new Date(startsAt.getTime() + durationMinutes * 60_000) } }, select: { startsAt: true, durationMinutes: true } });
        if (assigned.some((other) => reservationOverlaps(startsAt, durationMinutes, other.startsAt, other.durationMinutes))) throw new AppError('That table already has an overlapping reservation.', 409);
      }
      if (current.tableId && current.tableId !== tableId) {
        const remaining = await tx.reservation.count({ where: { id: { not: current.id }, tableId: current.tableId, status: { in: ACTIVE_RESERVATION_STATUSES } } });
        await tx.diningTable.updateMany({ where: { id: current.tableId, status: 'RESERVED' }, data: { status: remaining ? 'RESERVED' : 'AVAILABLE' } });
      }
      if (tableId) await tx.diningTable.updateMany({ where: { id: tableId, status: 'AVAILABLE' }, data: { status: 'RESERVED' } });
      return tx.reservation.update({ where: { id: current.id }, data, include: reservationInclude });
    }, { isolationLevel: 'Serializable' });
    await auditRequest(req, { action: 'RESERVATION_UPDATED', resourceType: 'RESERVATION', resourceId: reservation.id, metadata: { partySize: reservation.partySize, startsAt: reservation.startsAt, tableId: reservation.tableId } }).catch(() => undefined);
    return sendSuccess(res, 200, 'Reservation updated.', { reservation });
  } catch (error) { return next(mapDbError(error)); }
};

export const updateReservationStatus = async (req, res, next) => {
  try {
    const reservationId = idParam(req.params.id, 'Reservation ID');
    const target = String(req.body?.status || '').toUpperCase();
    if (!reservationStatuses.includes(target)) throw new AppError('Choose a valid reservation status.', 400);
    const reservation = await prisma.$transaction(async (tx) => {
      const current = await tx.reservation.findUnique({ where: { id: reservationId }, include: reservationInclude });
      if (!current) throw new AppError('Reservation not found.', 404);
      if (['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(current.status)) throw new AppError('This reservation is already closed.', 409);
      if (!canTransitionReservation(current.status, target)) throw new AppError(`Cannot move this party from ${current.status} to ${target}.`, 409);
      if (target === 'CANCELLED' || target === 'NO_SHOW' || target === 'COMPLETED') {
        const activeOrder = await tx.order.findFirst({ where: { reservationId: current.id, status: { notIn: ['COMPLETED', 'CANCELLED'] } }, select: { id: true } });
        if (activeOrder) throw new AppError(target === 'COMPLETED' ? 'Complete or cancel the linked order before finishing this reservation.' : 'Cancel the linked active order before closing this reservation.', 409);
      }
      const data = { status: target };
      if (current.status === 'WAITLISTED') data.waitlistPosition = null;
      if (target === 'CHECKED_IN') data.checkedInAt = new Date();
      if (target === 'COMPLETED') data.completedAt = new Date();
      if (target === 'CANCELLED' || target === 'NO_SHOW') data.cancelledAt = new Date();
      if (target === 'SEATED') {
        const tableId = req.body?.tableId ? idParam(req.body.tableId, 'Table ID') : current.tableId;
        if (!tableId) throw new AppError('Choose a table before seating this party.', 400);
        const table = await tx.diningTable.findUnique({ where: { id: tableId } });
        if (!tableCanSeatParty(table, current.partySize)) throw new AppError('That table is not currently available or does not have enough seats.', 409);
        const candidates = await tx.reservation.findMany({ where: { id: { not: current.id }, tableId, status: { in: ACTIVE_RESERVATION_STATUSES }, startsAt: { lt: new Date(Date.now() + current.durationMinutes * 60_000) } }, select: { startsAt: true, durationMinutes: true } });
        if (candidates.some((other) => reservationOverlaps(new Date(), current.durationMinutes, other.startsAt, other.durationMinutes))) throw new AppError('That table is assigned to another active reservation.', 409);
        data.tableId = tableId;
        data.seatedAt = new Date();
        await tx.diningTable.update({ where: { id: tableId }, data: { status: 'OCCUPIED' } });
      } else if ((target === 'CANCELLED' || target === 'NO_SHOW' || target === 'COMPLETED') && current.tableId) {
        const needsCleaning = target === 'COMPLETED' || current.status === 'SEATED';
        const anotherReservation = !needsCleaning && await tx.reservation.count({
          where: { id: { not: current.id }, tableId: current.tableId, status: { in: ACTIVE_RESERVATION_STATUSES } },
        });
        const nextTableStatus = tableStatusAfterReservationClosure(target, current.status, Number(anotherReservation || 0));
        await tx.diningTable.updateMany({
          where: { id: current.tableId, status: { in: target === 'COMPLETED' || current.status === 'SEATED' ? ['RESERVED', 'OCCUPIED'] : ['RESERVED'] } },
          data: { status: nextTableStatus },
        });
      }
      return tx.reservation.update({ where: { id: current.id }, data, include: reservationInclude });
    }, { isolationLevel: 'Serializable' });
    await auditRequest(req, { action: 'RESERVATION_STATUS_CHANGED', resourceType: 'RESERVATION', resourceId: reservation.id, metadata: { status: target, tableId: reservation.tableId } }).catch(() => undefined);
    return sendSuccess(res, 200, 'Reservation status updated.', { reservation });
  } catch (error) { return next(mapDbError(error)); }
};

