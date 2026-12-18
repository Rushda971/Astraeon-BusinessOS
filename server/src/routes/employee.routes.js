import { Router } from 'express';
import { createEmployee, deleteEmployee, getEmployee, getEmployees, getEmployeeSummary, updateEmployee, updateEmployeeStatus } from '../controllers/employee.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorizeEmployeeWrite, requirePermission } from '../middleware/rbac.middleware.js';
import { validateCreateEmployee, validateEmployeeStatus, validateUpdateEmployee } from '../middleware/validateEmployee.middleware.js';

const router = Router();
router.use(authenticate);
router.get('/summary', requirePermission('employees:read'), getEmployeeSummary);
router.route('/').get(requirePermission('employees:read'), getEmployees).post(requirePermission('employees:manage'), validateCreateEmployee, authorizeEmployeeWrite, createEmployee);
router.route('/:id').get(requirePermission('employees:read'), getEmployee).put(requirePermission('employees:manage'), validateUpdateEmployee, authorizeEmployeeWrite, updateEmployee).delete(requirePermission('employees:manage'), deleteEmployee);
router.patch('/:id/status', requirePermission('employees:manage'), validateEmployeeStatus, updateEmployeeStatus);
export default router;
