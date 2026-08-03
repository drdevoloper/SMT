import { Router } from 'express';
import Driver from '../models/Driver.js';
import Trip from '../models/Trip.js';
import { requireAuth } from '../middleware/auth.js';
import { driverSchema } from '../utils/validators.js';
import { fyRange } from '../utils/fy.js';
import { crudRouter } from './_crud.js';

// Driver Master — manual Add / Edit / Delete (name + assigned vehicle only).
const router = crudRouter(Driver, driverSchema, 'Driver', { sort: { name: 1 } });

// Driver statement (grouped trips) — powers the Driver Excel + ledger view.
const stmt = Router();
stmt.use(requireAuth);
stmt.get('/statement/:name', async (req, res, next) => {
  try {
    const q = { isDeleted: false, driverName: new RegExp('^' + req.params.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') };
    if (req.query.fy) { const { start, end } = fyRange(parseInt(req.query.fy)); q.date = { $gte: start, $lt: end }; }
    const trips = await Trip.find(q).sort({ date: 1 });
    const totals = trips.reduce((a, t) => ({
      vehicleFreight: a.vehicleFreight + (t.vehicleFreight || 0),
      driverHalting: a.driverHalting + (t.driverHalting || 0),
      driverBata: a.driverBata + (t.driverBata || 0),
      vehicleExpense: a.vehicleExpense + (t.vehicleExpense || 0),
      driverExp: a.driverExp + (t.driverExp || 0),
      advance: a.advance + (t.driverAdvance || 0),
      balance: a.balance + (t.driverBalance || 0),
    }), { vehicleFreight: 0, driverHalting: 0, driverBata: 0, vehicleExpense: 0, driverExp: 0, advance: 0, balance: 0 });
    res.json({ name: req.params.name, vehicleNo: trips[0]?.vehicleNo || '', trips, totals });
  } catch (e) { next(e); }
});
router.use(stmt);

export default router;
