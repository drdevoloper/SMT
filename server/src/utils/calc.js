// Central trip calculations. Mirror of client/src/lib/calc.ts — keep in sync.
const n = (v) => (typeof v === 'number' && !Number.isNaN(v) ? v : 0);

export function computeTrip(t) {
  const totalKM = n(t.endKM) - n(t.startKM);
  const totalExpense =
    n(t.dieselAmount) +
    n(t.toll) +
    n(t.driverBata) +
    n(t.vehicleExpense) +
    n(t.otherExpense) +
    n(t.adblueAmount);
  const mileage = n(t.dieselLitres) > 0 ? totalKM / n(t.dieselLitres) : 0;
  const driverBalance = n(t.driverBata) + n(t.vehicleExpense) - n(t.driverAdvance);
  const remainingBalance =
    n(t.freight) + n(t.halting) - n(t.advanceReceived) - totalExpense;
  const profit = n(t.freight) + n(t.halting) - totalExpense;

  return {
    totalKM: round(totalKM),
    mileage: round(mileage, 2),
    totalExpense: round(totalExpense),
    driverBalance: round(driverBalance),
    remainingBalance: round(remainingBalance),
    profit: round(profit),
  };
}

function round(v, d = 0) {
  const f = 10 ** d;
  return Math.round((n(v) + Number.EPSILON) * f) / f;
}
