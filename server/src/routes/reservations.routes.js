import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/rbac.middleware.js';
import { createDiningTable, createReservation, getDiningTables, getReservations, updateDiningTable, updateReservation, updateReservationStatus } from '../controllers/reservations.controller.js';

const router = Router();
router.use(authenticate);
router.get('/tables', requirePermission('dining:read'), getDiningTables);
router.post('/tables', requirePermission('dining:manage'), createDiningTable);
router.patch('/tables/:id', requirePermission('dining:manage'), updateDiningTable);
router.get('/', requirePermission('dining:read'), getReservations);
router.post('/', requirePermission('dining:manage'), createReservation);
router.patch('/:id', requirePermission('dining:manage'), updateReservation);
router.patch('/:id/status', requirePermission('dining:manage'), updateReservationStatus);
export default router;
