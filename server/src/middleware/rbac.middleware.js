import { AppError } from '../utils/app-error.js';
import { requirePermission } from '../utils/permissions.js';

export { requirePermission };

export const onlyFields = (...allowedFields) => (req, _res, next) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const forbidden = Object.keys(body).filter((key) => !allowedFields.includes(key));
  if (forbidden.length) return next(new AppError(`Unsupported fields: ${forbidden.join(', ')}.`, 403));
  return next();
};

export const authorizeEmployeeWrite = (req, _res, next) => {
  if (req.user.role !== 'OWNER') {
    if (req.method === 'POST') req.employeeData.salary = 0;
    else delete req.employeeData.salary;
  }
  return next();
};

export const authorizeOrderStatus = (req, _res, next) => {
  const status = String(req.body?.status || '').toUpperCase();
  const allowed = req.user.role === 'OWNER' || req.user.role === 'MANAGER'
    ? ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY', 'COMPLETED', 'CANCELLED']
    : ['CASHIER', 'STAFF'].includes(req.user.role)
      ? ['CONFIRMED']
      : [];
  if (!allowed.includes(status)) return next(new AppError('You cannot set this order status.', 403));
  if (Object.keys(req.body || {}).some((key) => key !== 'status')) return next(new AppError('Only the order status may be changed here.', 400));
  return next();
};

export const authorizeSaleUpdate = (req, _res, next) => {
  const role = req.user.role;
  const fields = Object.keys(req.body || {});
  if (role === 'CASHIER') {
    return next(new AppError('Cashiers must record a payment amount through the payment action.', 403));
  }
  if (fields.length !== 1 || fields[0] !== 'status') {
    return next(new AppError('Only sale status may be changed here.', 400));
  }
  return next();
};

export const authorizeCashierPricing = (req, _res, next) => {
  if (['CASHIER', 'STAFF'].includes(req.user.role) && (Number(req.body?.discount || 0) !== 0 || Number(req.body?.tax || 0) !== 0)) {
    return next(new AppError('Cashiers and service staff cannot change discounts or tax.', 403));
  }
  return next();
};
