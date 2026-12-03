import { Router } from 'express';
import Trip from '../models/Trip.js';
import Service, { categoryOf } from '../models/Service.js';
import { requireAuth } from '../middleware/auth.js';
import { fyRange, fyStartYear, FY_MONTHS, fyLabel, istParts } from '../utils/fy.js';
import { summarizeTrips, computeTrip, n, round } from '../utils/calc.js';

const router = Router();
router.use(requireAuth);

// Dashboard definitions (single source: utils/calc.js — same formulas as the workbook):
//   Income            = Σ Party Freight (1st FERIGHT, column L)
//   Trip Expenses     = Σ Total (column Z = EXP + Rs + Toll + Driver pata + v.exp + Other exp)
//   Other Expenses    = Σ business expenses (Vehicle service, Office, Salary, Other) + Σ per-trip Repair Cost
//   Net Profit        = Income − Trip Expenses − Other Expenses
//   Home Expenses     = Σ Home category (personal) — shown separately:
//   Net after Home    = Net Profit − Home Expenses
// Vehicle Freight (2nd FERIGHT) is used only for driver/vehicle accounts and the
// brokerage figure; advances and payments are cash movements, never expenses.
// Cancelled trips are excluded from every figure.
router.get('/', async (req, res, next) => {
  try {
    const startYear = req.query.fy ? parseInt(req.query.fy) : fyStartYear(new Date());
    const { start, end } = fyRange(startYear);
    const month = req.query.month !== undefined && req.query.month !== '' ? parseInt(req.query.month) : null;

    const [allTrips, allServices] = await Promise.all([
      Trip.find({ isDeleted: false, status: { $ne: 'Cancelled' }, date: { $gte: start, $lt: end } }).sort({ date: 1 }).lean(),
      Service.find({ isDeleted: false, date: { $gte: start, $lt: end } }).lean(),
    ]);
    const inMonth = (d) => month === null || istParts(d).m === month;
    const trips = allTrips.filter((t) => inMonth(t.date));
    const services = allServices.filter((s) => inMonth(s.date));

    const s = summarizeTrips(trips);
    const sumCat = (list, pred) => round(list.filter((x) => pred(categoryOf(x))).reduce((a, x) => a + n(x.amount), 0));
    const expenseByCategory = {};
    for (const x of services) expenseByCategory[categoryOf(x)] = round((expenseByCategory[categoryOf(x)] || 0) + n(x.amount));
    const businessExpenses = sumCat(services, (c) => c !== 'Home');
    const homeExpenses = sumCat(services, (c) => c === 'Home');
    const serviceExpenses = round(businessExpenses + s.repairCost); // "Other Expenses" card
    const income = s.partyFreight;
    const tripExpenses = s.tripExpense;
    const netProfit = round(income - tripExpenses - serviceExpenses);
    const netAfterHome = round(netProfit - homeExpenses);
    const outstanding = round(trips.reduce((a, t) => a + Math.max(0, computeTrip(t).pendingBalance), 0));

    // Monthly series (whole FY, ignores the month filter so the chart keeps its shape).
    const series = FY_MONTHS.map(({ key, m }) => {
      const mt = allTrips.filter((t) => istParts(t.date).m === m);
      const ms = summarizeTrips(mt);
      const svc = allServices.filter((x) => istParts(x.date).m === m && categoryOf(x) !== 'Home').reduce((a, x) => a + n(x.amount), 0) + ms.repairCost;
      return { month: key, income: ms.partyFreight, expense: round(ms.tripExpense + svc), netProfit: round(ms.partyFreight - ms.tripExpense - svc), trips: ms.trips };
    });

    const group = (keyFn) => {
      const map = new Map();
      for (const t of trips) {
        const raw = (keyFn(t) || '').trim();
        if (!raw) continue;
        const k = raw.toUpperCase().replace(/\s+/g, '');
        if (!map.has(k)) map.set(k, { label: raw, list: [] });
        map.get(k).list.push(t);
      }
      return [...map.values()];
    };

    const vehicleUtil = group((t) => t.vehicleNo)
      .map(({ label, list }) => ({ vehicleNo: label, trips: list.length, income: summarizeTrips(list).partyFreight }))
      .sort((a, b) => b.trips - a.trips).slice(0, 12);

    const driverRanking = group((t) => t.driverName)
      .map(({ label, list }) => ({ name: label, trips: list.length, earning: summarizeTrips(list).driverExp }))
      .sort((a, b) => b.trips - a.trips).slice(0, 10);

    const recent = await Trip.find({ isDeleted: false, date: { $gte: start, $lt: end } }).sort({ date: -1, createdAt: -1 }).limit(8);

    res.json({
      fy: { startYear, label: fyLabel(startYear) },
      cards: { income, tripExpenses, serviceExpenses, netProfit, homeExpenses, netAfterHome, brokerage: s.brokerage, outstanding, trips: s.trips },
      expenseByCategory: { ...expenseByCategory, 'Trip repairs': s.repairCost },
      series, vehicleUtil, driverRanking, recent,
    });
  } catch (e) { next(e); }
});

export default router;
