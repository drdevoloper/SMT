import { Router } from 'express';
import Vehicle from '../models/Vehicle.js';
import Trip from '../models/Trip.js';
import Service from '../models/Service.js';
import { requireAuth } from '../middleware/auth.js';
import { vehicleSchema } from '../utils/validators.js';
import { crudRouter } from './_crud.js';

const router = crudRouter(Vehicle, vehicleSchema, 'Vehicle', { sort: { vehicleNo: 1 } });

const extra = Router();
extra.use(requireAuth);
extra.get('/history/:vehicleNo', async (req, res, next) => {
  try {
    const re = new RegExp('^' + req.params.vehicleNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
    const [trips, services] = await Promise.all([
      Trip.find({ vehicleNo: re, isDeleted: false }).sort({ date: -1 }).limit(200),
      Service.find({ vehicleNo: re, isDeleted: false }).sort({ date: -1 }).limit(200),
    ]);
    res.json({ trips, services });
  } catch (e) { next(e); }
});
router.use(extra);
export default router;
