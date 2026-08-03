import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { audit } from '../utils/audit.js';

// Minimal soft-delete CRUD router shared by Driver + Vehicle modules.
export function crudRouter(Model, schema, name, { sort = { createdAt: -1 } } = {}) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (_req, res, next) => {
    try { res.json({ items: await Model.find({ isDeleted: false }).sort(sort) }); } catch (e) { next(e); }
  });
  router.get('/:id', async (req, res, next) => {
    try {
      const item = await Model.findOne({ _id: req.params.id, isDeleted: false });
      if (!item) return res.status(404).json({ error: `${name} not found` });
      res.json({ item });
    } catch (e) { next(e); }
  });
  router.post('/', validate(schema), async (req, res, next) => {
    try {
      const item = await Model.create({ ...req.body, createdBy: req.user.id, updatedBy: req.user.id });
      await audit(req, `CREATE_${name.toUpperCase()}`, name, item._id);
      res.status(201).json({ item });
    } catch (e) { next(e); }
  });
  router.put('/:id', validate(schema), async (req, res, next) => {
    try {
      const item = await Model.findOneAndUpdate({ _id: req.params.id, isDeleted: false }, { ...req.body, updatedBy: req.user.id }, { new: true, runValidators: true });
      if (!item) return res.status(404).json({ error: `${name} not found` });
      await audit(req, `UPDATE_${name.toUpperCase()}`, name, item._id);
      res.json({ item });
    } catch (e) { next(e); }
  });
  router.delete('/:id', requireRole('admin'), async (req, res, next) => {
    try {
      const item = await Model.findOneAndUpdate({ _id: req.params.id, isDeleted: false }, { isDeleted: true, updatedBy: req.user.id }, { new: true });
      if (!item) return res.status(404).json({ error: `${name} not found` });
      await audit(req, `DELETE_${name.toUpperCase()}`, name, item._id);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
  return router;
}
