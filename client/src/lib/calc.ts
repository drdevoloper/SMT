// Mirror of server/src/utils/calc.js — live preview in the trip form.
const n = (v: unknown) => (typeof v === 'number' && !Number.isNaN(v) ? v : Number(v) || 0);
const BATA_RATE = 0.12;

export interface CalcInput {
  partyFreight?: number; vehicleFreight?: number; advanceReceived?: number; driverAdvance?: number;
  loadingExp?: number; unloadingExp?: number; rBalance?: number; halting?: number;
  fuelLitres?: number; fuelAmount?: number; toll?: number; vehicleExpense?: number; otherExpense?: number;
  driverHalting?: number; driverBataOverride?: number | null; kmBefore?: number; kmAfter?: number;
  remainingReceived?: number; repairCost?: number;
}

export function computeTrip(t: CalcInput) {
  const pf = n(t.partyFreight), vf = n(t.vehicleFreight);
  const loadUnload = n(t.loadingExp) + n(t.unloadingExp);
  const driverBata = t.driverBataOverride != null ? n(t.driverBataOverride) : Math.round(vf * BATA_RATE);
  const partyBalance = pf + n(t.halting) - n(t.advanceReceived) - loadUnload - n(t.rBalance);
  const tripExpense = loadUnload + n(t.fuelAmount) + n(t.toll) + driverBata + n(t.vehicleExpense) + n(t.otherExpense);
  const vehicleBalance = vf - tripExpense;
  const driverExp = n(t.driverHalting) + driverBata + n(t.vehicleExpense);
  const driverBalance = driverExp - n(t.driverAdvance);
  const totalKM = n(t.kmAfter) - n(t.kmBefore);
  const mileage = n(t.fuelLitres) > 0 ? totalKM / n(t.fuelLitres) : 0;
  const serviceCost = n(t.repairCost);
  const brokerage = pf - vf;
  const profit = pf - vf - tripExpense;
  const netProfit = profit - serviceCost;
  const pendingBalance = Math.max(0, partyBalance - n(t.remainingReceived));
  const r = (v: number, d = 0) => Math.round(v * 10 ** d) / 10 ** d;
  return {
    driverBata: r(driverBata), partyBalance: r(partyBalance), tripExpense: r(tripExpense),
    vehicleBalance: r(vehicleBalance), driverExp: r(driverExp), driverBalance: r(driverBalance),
    totalKM: r(totalKM), mileage: r(mileage, 2), brokerage: r(brokerage), profit: r(profit),
    netProfit: r(netProfit), pendingBalance: r(pendingBalance),
  };
}
