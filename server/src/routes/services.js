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
    const { vehicleNo, serviceType, fy } = req.query;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 50));
    const filter = { isDeleted: false };
    if (vehicleNo) filter.vehicleNo = new RegExp(esc(vehicleNo), 'i');
    if (serviceType) filter.serviceType = serviceType;
    if (fy) { const { start, end } = fyRange(parseInt(fy)); filter.date = { $gte: start, $lt: end }; }
    const [items, total] = await Promise.all([
      Service.find(filter).sort({ date: -1 }).skip((page - 1) * limit).limit(limit),
      Service.countDocuments(filter),
    ]);
    res.json({ items, total, page, pages: Math.ceil(total / limit) });
  } catch (e) { next(e); }
});

router.post('/', validate(serviceSchema), async (req, res, next) => {
  try {
    const service = await Service.create({ ...req.body, createdBy: req.user.id, updatedBy: req.user.id });
    await audit(req, 'CREATE_SERVICE', 'Service', service._id, { vehicleNo: service.vehicleNo, amount: service.amount });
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
