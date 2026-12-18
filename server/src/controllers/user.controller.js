import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import prisma from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';
import { sendSuccess } from '../utils/response.js';
import { permissionsForRole, ROLES } from '../utils/permissions.js';
import { buildOtpEmail } from '../utils/auth-email.js';
import { sendAuthEmail } from '../utils/mail.js';
import { generateOtp, hashOtp, OTP_TTL_MS } from '../utils/otp.js';

const validRoles = Object.values(ROLES);
const safeUserSelect = { id: true, fullName: true, email: true, role: true, status: true, emailVerified: true, createdAt: true, updatedAt: true, employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, status: true } } };
const parseTargetId = (value) => { const id = Number(value); if (!Number.isInteger(id) || id < 1) throw new AppError('User ID must be a positive integer.', 400); return id; };

export const listUsers = async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    const role = String(req.query.role || '').toUpperCase();
    const status = String(req.query.status || '').toUpperCase();
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    if (role && !validRoles.includes(role)) throw new AppError('Invalid role filter.', 400);
    if (status && !['ACTIVE', 'INACTIVE'].includes(status)) throw new AppError('Invalid account status filter.', 400);
    const where = {};
    if (role) where.role = role;
    if (status) where.status = status;
    if (search) where.OR = [{ fullName: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }];
    const [users, total] = await Promise.all([
      prisma.user.findMany({ where, select: safeUserSelect, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.user.count({ where }),
    ]);
    return sendSuccess(res, 200, 'Users retrieved successfully.', { users, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }, roles: validRoles });
  } catch (error) { return next(error); }
};

export const listEmployeeLinkOptions = async (req, res, next) => {
  try {
    const employees = await prisma.employee.findMany({
      where: { userId: null },
      select: { id: true, employeeCode: true, firstName: true, lastName: true, email: true, status: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: 200,
    });
    return sendSuccess(res, 200, 'Unlinked employee records retrieved successfully.', { employees });
  } catch (error) { return next(error); }
};

export const linkEmployeeAccount = async (req, res, next) => {
  try {
    const id = parseTargetId(req.params.id);
    if (Object.keys(req.body || {}).some((key) => key !== 'employeeId')) throw new AppError('Only employeeId may be changed here.', 400);
    const rawEmployeeId = req.body?.employeeId;
    const employeeId = rawEmployeeId === null ? null : parseTargetId(rawEmployeeId);
    const user = await prisma.$transaction(async (tx) => {
      const account = await tx.user.findFirst({ where: { id, restaurantId: req.user.restaurantId }, include: { employee: true } });
      if (!account) throw new AppError('User account not found.', 404);
      if (employeeId === null) {
        if (!account.employee) throw new AppError('This account is not linked to an employee record.', 400);
        await tx.employee.update({ where: { id: account.employee.id }, data: { userId: null } });
        await tx.auditEvent.create({ data: { restaurantId: req.user.restaurantId, actorId: req.user.id, action: 'EMPLOYEE_ACCOUNT_UNLINKED', resourceType: 'EMPLOYEE', resourceId: String(account.employee.id), metadata: { userId: id } } });
      } else {
        const employee = await tx.employee.findFirst({ where: { id: employeeId, restaurantId: req.user.restaurantId } });
        if (!employee) throw new AppError('Employee record not found in this restaurant.', 404);
        if (employee.userId && employee.userId !== id) throw new AppError('This employee record is already linked to another account.', 409);
        if (account.employee && account.employee.id !== employee.id) throw new AppError('This account is already linked to another employee. Unlink it first.', 409);
        // Linking requires an explicit Owner selection. If either side is inactive,
        // preserve the safer state and revoke any active login sessions.
        const employeeStatus = employee.status === 'ACTIVE' && account.status === 'INACTIVE' ? 'INACTIVE' : employee.status;
        const status = employeeStatus === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE';
        if (account.role === 'OWNER' && account.status === 'ACTIVE' && status === 'INACTIVE') {
          const owners = await tx.user.count({ where: { role: 'OWNER', status: 'ACTIVE' } });
          if (owners <= 1) throw new AppError('The restaurant must keep at least one active Owner.', 409);
        }
        await tx.employee.update({ where: { id: employee.id }, data: { userId: account.id, status: employeeStatus } });
        await tx.user.update({ where: { id: account.id }, data: { status } });
        if (status === 'INACTIVE') await tx.authSession.updateMany({ where: { userId: account.id, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.auditEvent.create({ data: { restaurantId: req.user.restaurantId, actorId: req.user.id, action: 'EMPLOYEE_ACCOUNT_LINKED', resourceType: 'EMPLOYEE', resourceId: String(employee.id), metadata: { userId: account.id, emailMatch: employee.email.toLowerCase() === account.email.toLowerCase() } } });
      }
      return tx.user.findFirst({ where: { id: account.id, restaurantId: req.user.restaurantId }, select: safeUserSelect });
    }, { isolationLevel: 'Serializable' });
    return sendSuccess(res, 200, employeeId === null ? 'Employee account unlinked.' : 'Employee account linked after Owner confirmation.', { user });
  } catch (error) { return next(['P2002', 'P2034'].includes(error.code) ? new AppError('The employee or account changed during linking. Refresh and try again.', 409) : error); }
};

export const inviteUser = async (req, res, next) => {
  try {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const role = String(req.body?.role || '').toUpperCase();
    if (Object.keys(req.body || {}).some((key) => !['fullName', 'email', 'role'].includes(key))) throw new AppError('Only name, email, and role are accepted.', 400);
    if (fullName.length < 2 || fullName.length > 120) throw new AppError('Name must be between 2 and 120 characters.', 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new AppError('Enter a valid email address.', 400);
    if (!validRoles.includes(role)) throw new AppError('Select a valid role.', 400);
    if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) throw new AppError('An account with this email already exists.', 409);

    const otp = generateOtp();
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: {
      fullName,
      email,
      // An unknown random password means the invited user must claim the account
      // through the existing email OTP reset flow before logging in.
      password: await bcrypt.hash(randomBytes(48).toString('base64url'), 12),
      role,
      emailVerified: true,
      resetOtpHash: hashOtp(otp),
      resetOtpExpiresAt: new Date(Date.now() + OTP_TTL_MS),
      resetOtpSentAt: new Date(),
      restaurantId: req.user.restaurantId,
      }, select: safeUserSelect });
      await tx.auditEvent.create({ data: { restaurantId: req.user.restaurantId, actorId: req.user.id, action: 'USER_INVITED', resourceType: 'USER', resourceId: String(created.id), metadata: { role } } });
      return created;
    });
    await sendAuthEmail({ to: email, ...buildOtpEmail(otp, 'reset') });
    return sendSuccess(res, 201, 'Invitation sent. The user must set a password using the emailed verification code.', { user });
  } catch (error) { return next(error); }
};

export const changeUserRole = async (req, res, next) => {
  try {
    const id = parseTargetId(req.params.id);
    const role = String(req.body?.role || '').toUpperCase();
    if (Object.keys(req.body || {}).some((key) => key !== 'role')) throw new AppError('Only role may be changed here.', 400);
    if (id === req.user.id) throw new AppError('You cannot change your own role.', 403);
    if (!validRoles.includes(role)) throw new AppError('Select a valid role.', 400);
    const { user, updated } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id }, select: safeUserSelect });
      if (!user) throw new AppError('User not found.', 404);
      if (user.role === 'OWNER' && role !== 'OWNER' && user.status === 'ACTIVE') {
        const owners = await tx.user.count({ where: { role: 'OWNER', status: 'ACTIVE' } });
        if (owners <= 1) throw new AppError('The restaurant must keep at least one active Owner.', 409);
      }
      const updated = await tx.user.update({ where: { id }, data: { role }, select: safeUserSelect });
      await tx.auditEvent.create({ data: { restaurantId: req.user.restaurantId, actorId: req.user.id, action: 'ROLE_CHANGED', resourceType: 'USER', resourceId: String(id), metadata: { previousRole: user.role, role } } });
      return { user, updated };
    }, { isolationLevel: 'Serializable' });
    return sendSuccess(res, 200, 'User role updated successfully.', { user: updated, permissions: permissionsForRole(updated.role) });
  } catch (error) { return next(error.code === 'P2034' ? new AppError('Another owner change happened at the same time. Review active Owners and retry.', 409) : error); }
};

export const changeUserStatus = async (req, res, next) => {
  try {
    const id = parseTargetId(req.params.id);
    const status = String(req.body?.status || '').toUpperCase();
    if (Object.keys(req.body || {}).some((key) => key !== 'status')) throw new AppError('Only account status may be changed here.', 400);
    if (id === req.user.id) throw new AppError('You cannot deactivate your own account.', 403);
    if (!['ACTIVE', 'INACTIVE'].includes(status)) throw new AppError('Status must be ACTIVE or INACTIVE.', 400);
    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id }, select: safeUserSelect });
      if (!user) throw new AppError('User not found.', 404);
      if (user.role === 'OWNER' && user.status === 'ACTIVE' && status === 'INACTIVE') {
        const owners = await tx.user.count({ where: { role: 'OWNER', status: 'ACTIVE' } });
        if (owners <= 1) throw new AppError('The restaurant must keep at least one active Owner.', 409);
      }
      const updated = await tx.user.update({ where: { id }, data: { status }, select: safeUserSelect });
      if (user.employee) {
        const employeeStatus = status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE';
        await tx.employee.update({ where: { id: user.employee.id }, data: { status: employeeStatus } });
        await tx.auditEvent.create({ data: { restaurantId: req.user.restaurantId, actorId: req.user.id, action: 'EMPLOYEE_ACCOUNT_STATUS_SYNCED', resourceType: 'EMPLOYEE', resourceId: String(user.employee.id), metadata: { userId: id, status: employeeStatus } } });
      }
      if (status === 'INACTIVE') await tx.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditEvent.create({ data: { restaurantId: req.user.restaurantId, actorId: req.user.id, action: status === 'ACTIVE' ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', resourceType: 'USER', resourceId: String(id), metadata: { linkedEmployeeId: user.employee?.id ?? null } } });
      return updated;
    }, { isolationLevel: 'Serializable' });
    return sendSuccess(res, 200, `User ${status === 'ACTIVE' ? 'activated' : 'deactivated'} successfully.`, { user: updated });
  } catch (error) { return next(error.code === 'P2034' ? new AppError('Another owner change happened at the same time. Review active Owners and retry.', 409) : error); }
};

export const listAuditEvents = async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const where = req.user.role === 'OWNER' ? {} : { resourceType: { notIn: ['USER', 'AUTH', 'SECURITY', 'EMPLOYEE'] } };
    const [events, total] = await Promise.all([
      prisma.auditEvent.findMany({ where, include: { actor: { select: { id: true, fullName: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.auditEvent.count({ where }),
    ]);
    return sendSuccess(res, 200, 'Audit events retrieved successfully.', { events, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (error) { return next(error); }
};
