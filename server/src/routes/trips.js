import { Router } from 'express';
import Trip from '../models/Trip.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { tripCreateSchema, tripUpdateSchema } from '../utils/validators.js';
import { fyRange } from '../utils/fy.js';
import { audit } from '../utils/audit.js';

const router = Router();
router.use(requireAuth);
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Build a Mongo filter from query params (shared by list + exports).
export function tripFilter(query) {
  const { q, vehicleNo, driver, party, from, to, route, container, status, fy, month, dateFrom, dateTo } = query;
  const filter = { isDeleted: false };
  if (status) filter.status = status;
  if (vehicleNo) filter.vehicleNo = new RegExp(esc(vehicleNo), 'i');
  if (driver) filter.driverName = new RegExp(esc(driver), 'i');
  if (party) filter.partyName = new RegExp(esc(party), 'i');
  if (container) filter.containerNo = new RegExp(esc(container), 'i');
  if (from) filter.from = new RegExp(esc(from), 'i');
  if (to) filter.to = new RegExp(esc(to), 'i');

  if (fy) {
    const { start, end } = fyRange(parseInt(fy));
    filter.date = { $gte: start, $lt: end };
  }
  if (dateFrom || dateTo) {
    filter.date = filter.date || {};
    if (dateFrom) filter.date.$gte = new Date(dateFrom);
    if (dateTo) filter.date.$lte = new Date(dateTo);
  }
  if (month !== undefined && month !== '') {
    filter.$expr = { $eq: [{ $month: '$date' }, parseInt(month) + 1] };
  }
  if (route) filter.$or = [{ from: new RegExp(esc(route), 'i') }, { to: new RegExp(esc(route), 'i') }];
  if (q) {
    const r = new RegExp(esc(q), 'i');
    filter.$or = [{ vehicleNo: r }, { driverName: r }, { partyName: r }, { from: r }, { to: r }, { containerNo: r }];
  }
  return filter;
}

router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 25));
    const filter = tripFilter(req.query);
    const [items, total] = await Promise.all([
      Trip.find(filter).sort({ date: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Trip.countDocuments(filter),
    ]);
    res.json({ items, total, page, pages: Math.ceil(total / limit) });
  } catch (e) { next(e); }
});

router.get('/parties', async (_req, res, next) => {
  try { res.json({ parties: await Trip.distinct('partyName', { isDeleted: false }) }); } catch (e) { next(e); }
});
router.get('/vehicles', async (_req, res, next) => {
  try { res.json({ vehicles: await Trip.distinct('vehicleNo', { isDeleted: false }) }); } catch (e) { next(e); }
});
router.get('/drivers', async (_req, res, next) => {
  try { res.json({ drivers: (await Trip.distinct('driverName', { isDeleted: false })).filter(Boolean) }); } catch (e) { next(e); }
});
router.get('/years', async (_req, res, next) => {
  try {
    const ys = (await Trip.distinct('fyStartYear', { isDeleted: false })).filter((y) => y != null).sort((a, b) => b - a);
    res.json({ years: ys });
  } catch (e) { next(e); }
});

// Smart panel + copy-previous: last trip for a vehicle.
router.get('/last', async (req, res, next) => {
  try {
    const { vehicleNo } = req.query;
    if (!vehicleNo) return res.status(400).json({ error: 'vehicleNo required' });
    const trip = await Trip.findOne({ vehicleNo: new RegExp('^' + esc(vehicleNo) + '$', 'i'), isDeleted: false }).sort({ date: -1, createdAt: -1 });
    res.json({ trip });
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const trip = await Trip.findOne({ _id: req.params.id, isDeleted: false });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    res.json({ trip });
  } catch (e) { next(e); }
});

// Stage 1 — Booking.
router.post('/', validate(tripCreateSchema), async (req, res, next) => {
  try {
    const trip = new Trip({ ...req.body, status: req.body.status || 'Booking', createdBy: req.user.id, updatedBy: req.user.id });
    await trip.save();
    await audit(req, 'CREATE_TRIP', 'Trip', trip._id, { vehicleNo: trip.vehicleNo });
    res.status(201).json({ trip });
  } catch (e) { next(e); }
});

// Stage 2 / 3 — update the SAME record. Never duplicates.
router.put('/:id', validate(tripUpdateSchema), async (req, res, next) => {
  try {
    const trip = await Trip.findOne({ _id: req.params.id, isDeleted: false });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    Object.assign(trip, req.body, { updatedBy: req.user.id });
    await trip.save();
    await audit(req, 'UPDATE_TRIP', 'Trip', trip._id, { status: trip.status });
    res.json({ trip });
  } catch (e) { next(e); }
});

// Quick status transition.
router.patch('/:id/status', async (req, res, next) => {
  try {
    const { status } = req.body;
    const trip = await Trip.findOne({ _id: req.params.id, isDeleted: false });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    trip.status = status;
    trip.updatedBy = req.user.id;
    await trip.save();
    await audit(req, 'STATUS_TRIP', 'Trip', trip._id, { status });
    res.json({ trip });
  } catch (e) { next(e); }
});

router.delete('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const trip = await Trip.findOneAndUpdate({ _id: req.params.id, isDeleted: false }, { isDeleted: true, updatedBy: req.user.id }, { new: true });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    await audit(req, 'DELETE_TRIP', 'Trip', trip._id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default router;
