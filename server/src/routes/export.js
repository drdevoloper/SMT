import { Router } from 'express';
import Trip from '../models/Trip.js';
import Service from '../models/Service.js';
import { requireAuth } from '../middleware/auth.js';
import { buildTripWorkbook, buildDriverStatement, buildPartyWorkbook, buildRegister, buildExpenseWorkbook, groupBy } from '../utils/excel.js';
import { fyRange, fyStartYear, workbookName, fyLabel } from '../utils/fy.js';
import { tripFilter } from './trips.js';
import { audit } from '../utils/audit.js';

const router = Router();
router.use(requireAuth);

// Content-Disposition with a safe ASCII fallback + RFC 5987 UTF-8 name.
function send(res, wb, filename) {
  const ascii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
  return wb.xlsx.write(res).then(() => res.end());
}
const getFY = (req) => (req.query.fy ? parseInt(req.query.fy) : fyStartYear(new Date()));
const fileSafe = (s) => String(s).replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

// Trips of a financial year, excluding deleted and cancelled trips.
async function fyTrips(fy, extra = {}) {
  const filter = { ...tripFilter({ fy: String(fy), ...extra }), status: { $ne: 'Cancelled' } };
  return Trip.find(filter).sort({ date: 1, createdAt: 1 }).lean();
}

// 1) FULL TRIP REGISTER — "SMT TRIP YYYY-YY.xlsx", 12 sheets APR..MAR, workbook layout + formulas.
router.get('/trips', async (req, res, next) => {
  try {
    const fy = getFY(req);
    const trips = await fyTrips(fy);
    const wb = await buildTripWorkbook(fy, trips);
    await audit(req, 'EXPORT_TRIPS', 'Trip', null, { fy, count: trips.length });
    await send(res, wb, workbookName(fy));
  } catch (e) { next(e); }
});

// 2) PARTY-WISE REGISTER — ?name=<party> for one party, otherwise one sheet per party.
router.get('/party', async (req, res, next) => {
  try {
    const fy = getFY(req);
    const name = String(req.query.name || '').trim();
    const trips = await fyTrips(fy, name ? { partyExact: name } : {});
    const parties = groupBy(trips, 'partyName');
    const wb = await buildPartyWorkbook(fy, parties);
    await audit(req, 'EXPORT_PARTY', 'Trip', null, { fy, party: name || 'ALL', count: trips.length });
    await send(res, wb, name ? `Party Statement - ${fileSafe(name)} ${fyLabel(fy)}.xlsx` : `Party-wise Trips ${fyLabel(fy)}.xlsx`);
  } catch (e) { next(e); }
});

// 3) DRIVER STATEMENT — ?name=<driver> for one driver, otherwise one sheet per driver.
//    Uses VEHICLE freight only; party freight is never included.
router.get('/drivers', async (req, res, next) => {
  try {
    const fy = getFY(req);
    const name = String(req.query.name || '').trim();
    const trips = await fyTrips(fy, name ? { driverExact: name } : {});
    // Strip customer-side money before it reaches the workbook builder at all.
    const safe = trips.map(({ partyFreight, advanceReceived, rBalance, halting, partyBalance, pendingBalance, remainingReceived, brokerage, profit, netProfit, ...t }) => t);
    const drivers = groupBy(safe, 'driverName');
    const wb = await buildDriverStatement(drivers);
    await audit(req, 'EXPORT_DRIVERS', 'Trip', null, { fy, driver: name || 'ALL', count: trips.length });
    await send(res, wb, name ? `Driver Statement - ${fileSafe(name)} ${fyLabel(fy)}.xlsx` : `Driver Statement ${fyLabel(fy)}.xlsx`);
  } catch (e) { next(e); }
});

// 4) VEHICLE SERVICE REGISTER — repair ledger only (vehicle, date, type, amount). Unchanged behaviour.
router.get('/service-register', async (req, res, next) => {
  try {
    const fy = getFY(req);
    const { start, end } = fyRange(fy);
    const rows = (await Service.find({ isDeleted: false, date: { $gte: start, $lt: end } })
      .sort({ vehicleNo: 1, date: 1 }).lean()).filter((r) => (r.category || 'Vehicle') === 'Vehicle');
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

// 5) EXPENSE REGISTER — every category (Vehicle, Office, Salary, Home, Other), with per-category totals.
router.get('/expenses', async (req, res, next) => {
  try {
    const fy = getFY(req);
    const { start, end } = fyRange(fy);
    const cat = String(req.query.category || '');
    const rows = (await Service.find({ isDeleted: false, date: { $gte: start, $lt: end } }).sort({ date: 1 }).lean())
      .map((r) => ({ ...r, category: r.category || 'Vehicle' }))
      .filter((r) => !cat || r.category === cat);
    const wb = await buildExpenseWorkbook(fyLabel(fy), rows);
    await audit(req, 'EXPORT_EXPENSES', 'Service', null, { fy, category: cat || 'ALL', count: rows.length });
    await send(res, wb, `Expenses ${cat ? cat + ' ' : ''}${fyLabel(fy)}.xlsx`);
  } catch (e) { next(e); }
});

export default router;
