import { Router } from 'express';
import Trip from '../models/Trip.js';
import Service from '../models/Service.js';
import { requireAuth } from '../middleware/auth.js';
import { buildTripWorkbook, buildDriverStatement, buildRegister } from '../utils/excel.js';
import { fyRange, fyStartYear, workbookName, fyLabel } from '../utils/fy.js';
import { audit } from '../utils/audit.js';

const router = Router();
router.use(requireAuth);

function send(res, wb, filename) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return wb.xlsx.write(res).then(() => res.end());
}
const getFY = (req) => (req.query.fy ? parseInt(req.query.fy) : fyStartYear(new Date()));

// 1) FULL TRIP REGISTER — financial-year workbook (SMT TRIP YYYY-YY.xlsx), sheets APR..MAR.
router.get('/trips', async (req, res, next) => {
  try {
    const fy = getFY(req);
    const { start, end } = fyRange(fy);
    const [trips, services] = await Promise.all([
      Trip.find({ isDeleted: false, date: { $gte: start, $lt: end } }).sort({ date: 1 }).lean(),
      Service.find({ isDeleted: false, date: { $gte: start, $lt: end } }).sort({ date: 1 }).lean(),
    ]);
    const wb = await buildTripWorkbook(fy, trips, services);
    await audit(req, 'EXPORT_TRIPS', 'Trip', null, { fy, count: trips.length });
    await send(res, wb, workbookName(fy));
  } catch (e) { next(e); }
});

// 2) DRIVER STATEMENT — one sheet per driver (or ?name= for one). Mirrors d.muniyasame.
router.get('/drivers', async (req, res, next) => {
  try {
    const fy = getFY(req);
    const { start, end } = fyRange(fy);
    const q = { isDeleted: false, date: { $gte: start, $lt: end }, driverName: { $nin: ['', null] } };
    if (req.query.name) q.driverName = new RegExp('^' + req.query.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
    const trips = await Trip.find(q).sort({ date: 1 }).lean();
    const byDriver = new Map();
    for (const t of trips) {
      const key = t.driverName || 'Unassigned';
      if (!byDriver.has(key)) byDriver.set(key, { name: key, vehicleNo: t.vehicleNo, trips: [] });
      byDriver.get(key).trips.push(t);
    }
    const wb = await buildDriverStatement([...byDriver.values()]);
    await audit(req, 'EXPORT_DRIVERS', 'Driver', null, { fy });
    await send(res, wb, req.query.name ? `Driver Statement - ${req.query.name}.xlsx` : `Driver Statement ${fyLabel(fy)}.xlsx`);
  } catch (e) { next(e); }
});

// 3) VEHICLE SERVICE REGISTER — repair ledger only (vehicle, date, type, amount). No trip data.
router.get('/service-register', async (req, res, next) => {
  try {
    const fy = getFY(req);
    const { start, end } = fyRange(fy);
    const rows = await Service.find({ isDeleted: false, date: { $gte: start, $lt: end } })
      .sort({ vehicleNo: 1, date: 1 }).lean();
    const cols = [
      { header: 'Vehicle No', key: 'vehicleNo', width: 16 },
      { header: 'Date', key: 'date', date: true, width: 12 },
      { header: 'Repair / Type', key: 'serviceType', width: 16 },
      { header: 'Description', key: 'description', width: 30 },
      { header: 'Amount', key: 'amount', money: true, width: 14 },
    ];
    await audit(req, 'EXPORT_SERVICE_REGISTER', 'Service', null, { fy, count: rows.length });
    await send(res, await buildRegister('Vehicle Service Register', cols, rows), `Vehicle Service Register ${fyLabel(fy)}.xlsx`);
  } catch (e) { next(e); }
});

export default router;
