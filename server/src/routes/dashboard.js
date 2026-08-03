import { Router } from 'express';
import Trip from '../models/Trip.js';
import Repair from '../models/Repair.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

// GET /api/dashboard?year=2022 (optional). Returns cards, charts, recent trips.
router.get('/', async (req, res, next) => {
  try {
    const match = { isDeleted: false };
    if (req.query.year) {
      const y = parseInt(req.query.year);
      match.date = { $gte: new Date(y, 0, 1), $lt: new Date(y + 1, 0, 1) };
    }

    const [tripAgg] = await Trip.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          revenue: { $sum: { $add: ['$freight', '$halting'] } },
          tripExpense: { $sum: '$totalExpense' },
          pendingBalance: {
            $sum: {
              $max: [
                0,
                { $subtract: [{ $add: ['$freight', '$halting'] }, { $add: ['$advanceReceived', '$finalPayment'] }] },
              ],
            },
          },
          running: { $sum: { $cond: [{ $eq: ['$status', 'RUNNING'] }, 1, 0] } },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
          diesel: { $sum: '$dieselAmount' },
          toll: { $sum: '$toll' },
          bata: { $sum: '$driverBata' },
          vehicleExp: { $sum: '$vehicleExpense' },
          otherExp: { $sum: { $add: ['$otherExpense', '$exp', '$adblueAmount'] } },
        },
      },
    ]);

    const [repairAgg] = await Repair.aggregate([
      { $match: match },
      { $group: { _id: null, repairTotal: { $sum: '$amount' } } },
    ]);

    const t = tripAgg || {};
    const revenue = t.revenue || 0;
    const repairTotal = repairAgg?.repairTotal || 0;
    const expense = (t.tripExpense || 0) + repairTotal;
    const profit = revenue - expense; // repair costs included per spec

    // Monthly series: Revenue vs Expense + Profit trend
    const monthly = await Trip.aggregate([
      { $match: match },
      {
        $group: {
          _id: { y: { $year: '$date' }, m: { $month: '$date' } },
          revenue: { $sum: { $add: ['$freight', '$halting'] } },
          expense: { $sum: '$totalExpense' },
        },
      },
      { $sort: { '_id.y': 1, '_id.m': 1 } },
    ]);

    const repairMonthly = await Repair.aggregate([
      { $match: match },
      { $group: { _id: { y: { $year: '$date' }, m: { $month: '$date' } }, repair: { $sum: '$amount' } } },
    ]);
    const repairMap = new Map(repairMonthly.map((r) => [`${r._id.y}-${r._id.m}`, r.repair]));

    const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const series = monthly.map((r) => {
      const rep = repairMap.get(`${r._id.y}-${r._id.m}`) || 0;
      const exp = r.expense + rep;
      return { month: `${MON[r._id.m - 1]} ${String(r._id.y).slice(2)}`, revenue: r.revenue, expense: exp, profit: r.revenue - exp };
    });

    const expenseBreakdown = [
      { name: 'Diesel', value: t.diesel || 0 },
      { name: 'Toll', value: t.toll || 0 },
      { name: 'Driver Bata', value: t.bata || 0 },
      { name: 'Vehicle Exp', value: t.vehicleExp || 0 },
      { name: 'Other', value: t.otherExp || 0 },
      { name: 'Repairs', value: repairTotal },
    ].filter((x) => x.value > 0);

    const recent = await Trip.find(match).sort({ date: -1, createdAt: -1 }).limit(8);

    res.json({
      cards: {
        revenue,
        expense,
        profit,
        pendingBalance: t.pendingBalance || 0,
        running: t.running || 0,
        completed: t.completed || 0,
      },
      series,
      expenseBreakdown,
      recent,
    });
  } catch (e) {
    next(e);
  }
});

export default router;
