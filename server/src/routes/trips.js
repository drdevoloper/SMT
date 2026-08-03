import { Router } from 'express';
import Trip from '../models/Trip.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { tripCreateSchema, tripUpdateSchema } from '../utils/validators.js';
import { audit } from '../utils/audit.js';

const router = Router();
router.use(requireAuth);

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/trips — search, filter, paginate
router.get('/', async (req, res, next) => {
  try {
    const { q, vehicleNo, driver, party, route, container, status, from, to } = req.query;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit) || 25));

    const filter = { isDeleted: false };
    if (status) filter.status = status;
    if (vehicleNo) filter.vehicleNo = new RegExp(esc(vehicleNo), 'i');
    if (driver) filter.driverName = new RegExp(esc(driver), 'i');
    if (party) filter.partyName = new RegExp(esc(party), 'i');
    if (container) filter.containerNo = new RegExp(esc(container), 'i');
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) filter.date.$lte = new Date(to);
    }
    if (route) {
      const r = new RegExp(esc(route), 'i');
      filter.$or = [{ from: r }, { to: r }];
    }
    if (q) {
      const r = new RegExp(esc(q), 'i');
      filter.$or = [
        { vehicleNo: r }, { driverName: r }, { partyName: r },
        { from: r }, { to: r }, { containerNo: r },
      ];
    }

    const [items, total] = await Promise.all([
      Trip.find(filter).sort({ date: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Trip.countDocuments(filter),
    ]);
    res.json({ items, total, page, pages: Math.ceil(total / limit) });
  } catch (e) {
    next(e);
  }
});

// GET /api/trips/parties — distinct party names for autocomplete
router.get('/parties', async (_req, res, next) => {
  try {
    res.json({ parties: await Trip.distinct('partyName', { isDeleted: false }) });
  } catch (e) {
    next(e);
  }
});

// GET /api/trips/vehicles — distinct vehicle numbers
router.get('/vehicles', async (_req, res, next) => {
  try {
    res.json({ vehicles: await Trip.distinct('vehicleNo', { isDeleted: false }) });
  } catch (e) {
    next(e);
  }
});

// GET /api/trips/last?vehicleNo=XX — most recent trip for a vehicle (smart panel + copy-previous)
router.get('/last', async (req, res, next) => {
  try {
    const { vehicleNo } = req.query;
    if (!vehicleNo) return res.status(400).json({ error: 'vehicleNo required' });
    const trip = await Trip.findOne({
      vehicleNo: new RegExp('^' + esc(vehicleNo) + '$', 'i'),
      isDeleted: false,
    }).sort({ date: -1, createdAt: -1 });
    res.json({ trip });
  } catch (e) {
    next(e);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const trip = await Trip.findOne({ _id: req.params.id, isDeleted: false });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    res.json({ trip });
  } catch (e) {
    next(e);
  }
});

// POST /api/trips — Stage 1, always RUNNING
router.post('/', validate(tripCreateSchema), async (req, res, next) => {
  try {
    const trip = new Trip({ ...req.body, status: 'RUNNING', createdBy: req.user.id, updatedBy: req.user.id });
    await trip.save();
    await audit(req, 'CREATE_TRIP', 'Trip', trip._id, { vehicleNo: trip.vehicleNo });
    res.status(201).json({ trip });
  } catch (e) {
    next(e);
  }
});

// PUT /api/trips/:id — Stage 2, edit the SAME record (never duplicates)
router.put('/:id', validate(tripUpdateSchema), async (req, res, next) => {
  try {
    const trip = await Trip.findOne({ _id: req.params.id, isDeleted: false });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    Object.assign(trip, req.body, { updatedBy: req.user.id });
    await trip.save(); // pre-save recomputes derived fields
    await audit(req, 'UPDATE_TRIP', 'Trip', trip._id, { status: trip.status });
    res.json({ trip });
  } catch (e) {
    next(e);
  }
});

// PATCH /api/trips/:id/complete — convenience toggle to COMPLETED
router.patch('/:id/complete', async (req, res, next) => {
  try {
    const trip = await Trip.findOne({ _id: req.params.id, isDeleted: false });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    trip.status = 'COMPLETED';
    trip.updatedBy = req.user.id;
    await trip.save();
    await audit(req, 'COMPLETE_TRIP', 'Trip', trip._id);
    res.json({ trip });
  } catch (e) {
    next(e);
  }
});

// DELETE /api/trips/:id — soft delete (admin only)
router.delete('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const trip = await Trip.findOneAndUpdate(
      { _id: req.params.id, isDeleted: false },
      { isDeleted: true, updatedBy: req.user.id },
      { new: true }
    );
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    await audit(req, 'DELETE_TRIP', 'Trip', trip._id);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

export default router;
