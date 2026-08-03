import { Router } from 'express';
import Trip from '../models/Trip.js';
import Service from '../models/Service.js';
import { requireAuth } from '../middleware/auth.js';
import { fyRange, fyStartYear, FY_MONTHS, fyLabel } from '../utils/fy.js';

const router = Router();
router.use(requireAuth);

// Dashboard Trip-Expense definition (client spec):
// Diesel + Toll + Loading + Unloading + Driver Bata + Driver Advance + Other Trip Expenses
const TRIP_EXP = {
  $add: ['$fuelAmount', '$toll', '$loadingExp', '$unloadingExp', '$driverBata', '$driverAdvance', '$otherExpense'],
};

router.get('/', async (req, res, next) => {
  try {
    const startYear = req.query.fy ? parseInt(req.query.fy) : fyStartYear(new Date());
    const { start, end } = fyRange(startYear);
    const match = { isDeleted: false, date: { $gte: start, $lt: end } };
    if (req.query.month !== undefined && req.query.month !== '') {
      match.$expr = { $eq: [{ $month: '$date' }, parseInt(req.query.month) + 1] };
    }

    const [agg] = await Trip.aggregate([
      { $match: match },
      { $group: { _id: null, income: { $sum: '$partyFreight' }, tripExpenses: { $sum: TRIP_EXP }, tripRepair: { $sum: '$repairCost' }, trips: { $sum: 1 } } },
    ]);
    const [svcAgg] = await Service.aggregate([
      { $match: { isDeleted: false, date: { $gte: start, $lt: end } } },
      { $group: { _id: null, service: { $sum: '$amount' } } },
    ]);

    const income = agg?.income || 0;
    const tripExpenses = agg?.tripExpenses || 0;
    const serviceExpenses = (svcAgg?.service || 0) + (agg?.tripRepair || 0);
    const netProfit = income - tripExpenses - serviceExpenses;

    // Monthly series for the single line chart.
    const monthly = await Trip.aggregate([
      { $match: { isDeleted: false, date: { $gte: start, $lt: end } } },
      { $group: { _id: { $month: '$date' }, income: { $sum: '$partyFreight' }, tripExpenses: { $sum: TRIP_EXP } } },
    ]);
    const svcMonthly = await Service.aggregate([
      { $match: { isDeleted: false, date: { $gte: start, $lt: end } } },
      { $group: { _id: { $month: '$date' }, service: { $sum: '$amount' } } },
    ]);
    const mMap = new Map(monthly.map((m) => [m._id, m]));
    const sMap = new Map(svcMonthly.map((s) => [s._id, s.service]));
    const series = FY_MONTHS.map(({ key, m }) => {
      const mm = mMap.get(m + 1) || {};
      const svc = sMap.get(m + 1) || 0;
      const inc = mm.income || 0; const tx = mm.tripExpenses || 0;
      return { month: key, income: inc, expense: tx + svc, netProfit: inc - tx - svc };
    });

    // Vehicle utilization.
    const vehicleUtil = await Trip.aggregate([
      { $match: { isDeleted: false, date: { $gte: start, $lt: end } } },
      { $group: { _id: '$vehicleNo', trips: { $sum: 1 }, income: { $sum: '$partyFreight' } } },
      { $sort: { trips: -1 } }, { $limit: 12 },
      { $project: { _id: 0, vehicleNo: '$_id', trips: 1, income: 1 } },
    ]);

    // Driver ranking (by trips, with earnings).
    const driverRanking = await Trip.aggregate([
      { $match: { isDeleted: false, date: { $gte: start, $lt: end }, driverName: { $nin: ['', null] } } },
      { $group: { _id: '$driverName', trips: { $sum: 1 }, earning: { $sum: '$driverExp' } } },
      { $sort: { trips: -1 } }, { $limit: 10 },
      { $project: { _id: 0, name: '$_id', trips: 1, earning: 1 } },
    ]);

    const recent = await Trip.find({ isDeleted: false, date: { $gte: start, $lt: end } }).sort({ date: -1, createdAt: -1 }).limit(8);

    res.json({
      fy: { startYear, label: fyLabel(startYear) },
      cards: { income, tripExpenses, serviceExpenses, netProfit },
      series, vehicleUtil, driverRanking, recent,
    });
  } catch (e) { next(e); }
});

export default router;
