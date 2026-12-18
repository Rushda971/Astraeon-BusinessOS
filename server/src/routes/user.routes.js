import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/rbac.middleware.js';
import { changeUserRole, changeUserStatus, inviteUser, linkEmployeeAccount, listAuditEvents, listEmployeeLinkOptions, listUsers } from '../controllers/user.controller.js';

const router = Router();
router.use(authenticate);
router.get('/', requirePermission('users:manage'), listUsers);
router.get('/employee-link-options', requirePermission('users:manage'), listEmployeeLinkOptions);
router.post('/', requirePermission('users:manage'), inviteUser);
router.patch('/:id/employee', requirePermission('users:manage'), linkEmployeeAccount);
router.patch('/:id/role', requirePermission('users:manage'), changeUserRole);
router.patch('/:id/status', requirePermission('users:manage'), changeUserStatus);
router.get('/audit-events', requirePermission('audit:read'), listAuditEvents);

export default router;
