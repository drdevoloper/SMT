import { Router } from 'express';
import Service from '../models/Service.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { serviceSchema } from '../utils/validators.js';
import { fyRange } from '../utils/fy.js';
import { audit } from '../utils/audit.js';

const router = Router();
router.use(requireAuth);
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/', async (req, res, next) => {
  try {
    const { vehicleNo, serviceType, fy, category, q } = req.query;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 50));
    const filter = { isDeleted: false };
    if (vehicleNo) filter.vehicleNo = new RegExp(esc(vehicleNo), 'i');
    if (serviceType) filter.serviceType = serviceType;
    // Old records have no category field: they are Vehicle expenses.
    if (category === 'Vehicle') filter.$or = [{ category: 'Vehicle' }, { category: { $exists: false } }, { category: null }];
    else if (category) filter.category = category;
    if (q) {
      const r = new RegExp(esc(q), 'i');
      filter.$and = [{ $or: [{ description: r }, { serviceType: r }, { vehicleNo: r }, { remarks: r }] }];
    }
    if (fy) { const { start, end } = fyRange(parseInt(fy)); filter.date = { $gte: start, $lt: end }; }
    const [items, total] = await Promise.all([
      Service.find(filter).sort({ date: -1 }).skip((page - 1) * limit).limit(limit),
      Service.countDocuments(filter),
    ]);
    // Totals per category for the whole filter (not just this page).
    const all = await Service.find(filter).select('amount category').lean();
    const byCategory = {};
    for (const x of all) { const c = x.category || 'Vehicle'; byCategory[c] = Math.round(((byCategory[c] || 0) + (x.amount || 0)) * 100) / 100; }
    const sum = Math.round(all.reduce((a, x) => a + (x.amount || 0), 0) * 100) / 100;
    res.json({ items, total, page, pages: Math.ceil(total / limit), sum, byCategory });
  } catch (e) { next(e); }
});

router.post('/', validate(serviceSchema), async (req, res, next) => {
  try {
    const service = await Service.create({ ...req.body, createdBy: req.user.id, updatedBy: req.user.id });
    await audit(req, 'CREATE_SERVICE', 'Service', service._id, { category: service.category, vehicleNo: service.vehicleNo, amount: service.amount });
    res.status(201).json({ service });
  } catch (e) { next(e); }
});

router.put('/:id', validate(serviceSchema), async (req, res, next) => {
  try {
    const service = await Service.findOneAndUpdate({ _id: req.params.id, isDeleted: false }, { ...req.body, updatedBy: req.user.id }, { new: true, runValidators: true });
    if (!service) return res.status(404).json({ error: 'Service not found' });
    await audit(req, 'UPDATE_SERVICE', 'Service', service._id);
    res.json({ service });
  } catch (e) { next(e); }
});

router.delete('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const service = await Service.findOneAndUpdate({ _id: req.params.id, isDeleted: false }, { isDeleted: true, updatedBy: req.user.id }, { new: true });
    if (!service) return res.status(404).json({ error: 'Service not found' });
    await audit(req, 'DELETE_SERVICE', 'Service', service._id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default router;
