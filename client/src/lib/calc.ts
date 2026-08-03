// Mirror of server/src/utils/calc.js — live preview in the trip form.
const n = (v: unknown) => (typeof v === 'number' && !Number.isNaN(v) ? v : Number(v) || 0);

export interface CalcInput {
  freight?: number; halting?: number; advanceReceived?: number; driverAdvance?: number;
  dieselLitres?: number; dieselAmount?: number; toll?: number; driverBata?: number;
  vehicleExpense?: number; otherExpense?: number; adblueAmount?: number;
  startKM?: number; endKM?: number;
}

export function computeTrip(t: CalcInput) {
  const totalKM = n(t.endKM) - n(t.startKM);
  const totalExpense =
    n(t.dieselAmount) + n(t.toll) + n(t.driverBata) + n(t.vehicleExpense) + n(t.otherExpense) + n(t.adblueAmount);
  const mileage = n(t.dieselLitres) > 0 ? totalKM / n(t.dieselLitres) : 0;
  const driverBalance = n(t.driverBata) + n(t.vehicleExpense) - n(t.driverAdvance);
  const remainingBalance = n(t.freight) + n(t.halting) - n(t.advanceReceived) - totalExpense;
  const profit = n(t.freight) + n(t.halting) - totalExpense;
  return {
    totalKM: Math.round(totalKM),
    mileage: Math.round(mileage * 100) / 100,
    totalExpense: Math.round(totalExpense),
    driverBalance: Math.round(driverBalance),
    remainingBalance: Math.round(remainingBalance),
    profit: Math.round(profit),
  };
}
