import { Router } from 'express';
import Repair from '../models/Repair.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { repairSchema } from '../utils/validators.js';
import { audit } from '../utils/audit.js';

const router = Router();
router.use(requireAuth);

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/', async (req, res, next) => {
  try {
    const { vehicleNo, from, to } = req.query;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit) || 25));
    const filter = { isDeleted: false };
    if (vehicleNo) filter.vehicleNo = new RegExp(esc(vehicleNo), 'i');
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) filter.date.$lte = new Date(to);
    }
    const [items, total] = await Promise.all([
      Repair.find(filter).sort({ date: -1 }).skip((page - 1) * limit).limit(limit),
      Repair.countDocuments(filter),
    ]);
    res.json({ items, total, page, pages: Math.ceil(total / limit) });
  } catch (e) {
    next(e);
  }
});

router.post('/', validate(repairSchema), async (req, res, next) => {
  try {
    const repair = await Repair.create({ ...req.body, createdBy: req.user.id, updatedBy: req.user.id });
    await audit(req, 'CREATE_REPAIR', 'Repair', repair._id, { vehicleNo: repair.vehicleNo, amount: repair.amount });
    res.status(201).json({ repair });
  } catch (e) {
    next(e);
  }
});

router.put('/:id', validate(repairSchema), async (req, res, next) => {
  try {
    const repair = await Repair.findOneAndUpdate(
      { _id: req.params.id, isDeleted: false },
      { ...req.body, updatedBy: req.user.id },
      { new: true, runValidators: true }
    );
    if (!repair) return res.status(404).json({ error: 'Repair not found' });
    await audit(req, 'UPDATE_REPAIR', 'Repair', repair._id);
    res.json({ repair });
  } catch (e) {
    next(e);
  }
});

router.delete('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const repair = await Repair.findOneAndUpdate(
      { _id: req.params.id, isDeleted: false },
      { isDeleted: true, updatedBy: req.user.id },
      { new: true }
    );
    if (!repair) return res.status(404).json({ error: 'Repair not found' });
    await audit(req, 'DELETE_REPAIR', 'Repair', repair._id);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

export default router;
