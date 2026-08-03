import { Router } from 'express';
import Trip from '../models/Trip.js';
import Repair from '../models/Repair.js';
import { requireAuth } from '../middleware/auth.js';
import { buildWorkbook } from '../utils/excel.js';
import { audit } from '../utils/audit.js';

const router = Router();
router.use(requireAuth);

// GET /api/export/xlsx?year=2022 — full-year workbook, 12 monthly sheets (JAN..DEC)
router.get('/xlsx', async (req, res, next) => {
  try {
    const year = parseInt(req.query.year) || new Date().getFullYear();
    const range = { $gte: new Date(year, 0, 1), $lt: new Date(year + 1, 0, 1) };
    const [trips, repairs] = await Promise.all([
      Trip.find({ isDeleted: false, date: range }).sort({ date: 1 }).lean(),
      Repair.find({ isDeleted: false, date: range }).sort({ date: 1 }).lean(),
    ]);

    const wb = await buildWorkbook(year, trips, repairs);
    await audit(req, 'EXPORT_XLSX', 'Trip', null, { year, trips: trips.length });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="SMT-TRIP-${year}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  } catch (e) {
    next(e);
  }
});

export default router;
