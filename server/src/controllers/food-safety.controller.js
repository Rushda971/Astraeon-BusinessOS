import prisma from '../config/prisma.js';
import { AppError } from '../utils/app-error.js';
import { auditRequest } from '../utils/audit.js';
import { sendSuccess } from '../utils/response.js';

const taskId = (value) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new AppError('Invalid food safety task ID.', 400);
  return parsed;
};
const taskInclude = { logs: { take: 5, orderBy: { completedAt: 'desc' }, include: { user: { select: { id: true, fullName: true } } } } };
const readTaskData = (body, partial = false) => {
  const data = {};
  if (!partial || Object.hasOwn(body, 'title')) {
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 120) throw new AppError('Task title is required and must be no longer than 120 characters.', 400);
    data.title = title;
  }
  if (!partial || Object.hasOwn(body, 'area')) {
    const area = typeof body?.area === 'string' ? body.area.trim() : '';
    if (!area || area.length > 80) throw new AppError('Task area is required and must be no longer than 80 characters.', 400);
    data.area = area;
  }
  if (!partial || Object.hasOwn(body, 'instructions')) {
    const instructions = typeof body?.instructions === 'string' ? body.instructions.trim() : '';
    if (instructions.length > 1000) throw new AppError('Task instructions must not exceed 1000 characters.', 400);
    data.instructions = instructions || null;
  }
  if (!partial || Object.hasOwn(body, 'intervalHours')) {
    const intervalHours = Number(body?.intervalHours ?? 24);
    if (!Number.isInteger(intervalHours) || intervalHours < 1 || intervalHours > 8760) throw new AppError('Repeat interval must be between 1 hour and 1 year.', 400);
    data.intervalHours = intervalHours;
  }
  if (Object.hasOwn(body || {}, 'isActive')) {
    if (typeof body.isActive !== 'boolean') throw new AppError('Active status must be true or false.', 400);
    data.isActive = body.isActive;
  }
  return data;
};

export const getFoodSafetyTasks = async (_req, res, next) => {
  try {
    const tasks = await prisma.foodSafetyTask.findMany({ include: taskInclude, orderBy: [{ isActive: 'desc' }, { nextDueAt: 'asc' }] });
    return sendSuccess(res, 200, 'Food safety tasks retrieved successfully.', { tasks });
  } catch (error) { return next(error); }
};

export const createFoodSafetyTask = async (req, res, next) => {
  try {
    const data = readTaskData(req.body);
    const task = await prisma.foodSafetyTask.create({ data: { ...data, nextDueAt: new Date() }, include: taskInclude });
    await auditRequest(req, { action: 'FOOD_SAFETY_TASK_CREATED', resourceType: 'FOOD_SAFETY_TASK', resourceId: task.id }).catch(() => undefined);
    return sendSuccess(res, 201, 'Food safety reminder created.', { task });
  } catch (error) { return next(error); }
};

export const updateFoodSafetyTask = async (req, res, next) => {
  try {
    const id = taskId(req.params.id);
    const data = readTaskData(req.body, true);
    if (!Object.keys(data).length) throw new AppError('Provide at least one task field to update.', 400);
    const task = await prisma.foodSafetyTask.update({ where: { id }, data, include: taskInclude });
    await auditRequest(req, { action: 'FOOD_SAFETY_TASK_UPDATED', resourceType: 'FOOD_SAFETY_TASK', resourceId: id }).catch(() => undefined);
    return sendSuccess(res, 200, 'Food safety reminder updated.', { task });
  } catch (error) { return next(error); }
};

export const completeFoodSafetyTask = async (req, res, next) => {
  try {
    const id = taskId(req.params.id);
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    if (note.length > 500) throw new AppError('Completion note must not exceed 500 characters.', 400);
    const task = await prisma.$transaction(async (tx) => {
      const current = await tx.foodSafetyTask.findFirst({ where: { id, isActive: true } });
      if (!current) throw new AppError('Active food safety task not found.', 404);
      const completedAt = new Date();
      await tx.foodSafetyLog.create({ data: { taskId: id, userId: req.user.id, note: note || null, completedAt } });
      return tx.foodSafetyTask.update({ where: { id }, data: { nextDueAt: new Date(completedAt.getTime() + current.intervalHours * 60 * 60 * 1000) }, include: taskInclude });
    });
    await auditRequest(req, { action: 'FOOD_SAFETY_TASK_COMPLETED', resourceType: 'FOOD_SAFETY_TASK', resourceId: id, metadata: { nextDueAt: task.nextDueAt } }).catch(() => undefined);
    return sendSuccess(res, 200, 'Food safety check recorded.', { task });
  } catch (error) { return next(error); }
};
