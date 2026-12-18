import { AppError } from './app-error.js';

export const parseReportDate = (value, field, endOfDay = false) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new AppError(`${field} must use YYYY-MM-DD format.`, 400);
  const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new AppError(`${field} is not a valid date.`, 400);
  return date;
};

export const resolveReportDateRange = (query = {}, now = new Date()) => {
  const defaultTo = now.toISOString().slice(0, 10);
  const startDefault = new Date(now);
  startDefault.setUTCDate(startDefault.getUTCDate() - 29);
  const fromText = query.from || startDefault.toISOString().slice(0, 10);
  const toText = query.to || defaultTo;
  const from = parseReportDate(fromText, 'Start date');
  const to = parseReportDate(toText, 'End date', true);
  if (from > to) throw new AppError('Start date must be on or before end date.', 400);
  if (to.getTime() - from.getTime() > 366 * 24 * 60 * 60 * 1000) throw new AppError('Sales reports are limited to a 367-day range.', 400);
  return { from, to, fromText, toText };
};
