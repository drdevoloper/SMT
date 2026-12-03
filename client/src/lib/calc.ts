// Mirror of server/src/utils/calc.js — used for the live preview in the trip form.
// The server recalculates and stores the authoritative values on every save.
// server/test/calc.test.js runs this file and the server file against the same
// workbook rows, so the two cannot drift apart unnoticed.

export const BATA_RATE = 0.12; // workbook: W = R*12%

export const n = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (v === null || v === undefined || v === '') return 0;
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

export const hasValue = (v: unknown): boolean =>
  v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

export function round(v: unknown, d = 2): number {
  const f = 10 ** d;
  return Math.round((n(v) + Number.EPSILON) * f) / f;
}

export const defaultBata = (vehicleFreight: unknown) => round(n(vehicleFreight) * BATA_RATE);

/** Mirror of server bataFromMode: auto | percent | perDay | fixed. */
export function bataFromMode(t: { bataMode?: string; vehicleFreight?: unknown; bataPercent?: unknown; bataPerDay?: unknown; bataDays?: unknown; driverBataOverride?: unknown }): number | null {
  switch (t.bataMode) {
    case 'auto': return null;
    case 'percent': return round(n(t.vehicleFreight) * n(t.bataPercent) / 100);
    case 'perDay': return round(n(t.bataPerDay) * n(t.bataDays));
    default: return hasValue(t.driverBataOverride) ? n(t.driverBataOverride) : null;
  }
}

type V = number | string | null | undefined;
export interface CalcInput {
  partyFreight?: V; vehicleFreight?: V; advanceReceived?: V; driverAdvance?: V;
  loadingExp?: V; unloadingExp?: V; rBalance?: V; halting?: V;
  fuelLitres?: V; fuelAmount?: V; toll?: V; vehicleExpense?: V; otherExpense?: V;
  driverHalting?: V; driverBataOverride?: V; driverExpOverride?: V; vehicleBalanceOverride?: V;
  kmBefore?: V; kmAfter?: V; remainingReceived?: V; repairCost?: V;
}

export function computeTrip(t: CalcInput) {
  const partyFreight = n(t.partyFreight);
  const vehicleFreight = n(t.vehicleFreight);
  const loadUnload = n(t.loadingExp) + n(t.unloadingExp);
  const partyBalance = partyFreight + n(t.halting) - n(t.advanceReceived) - loadUnload - n(t.rBalance);
  const driverBata = hasValue(t.driverBataOverride) ? n(t.driverBataOverride) : vehicleFreight * BATA_RATE;
  const tripExpense = loadUnload + n(t.fuelAmount) + n(t.toll) + driverBata + n(t.vehicleExpense) + n(t.otherExpense);
  const vehicleBalance = hasValue(t.vehicleBalanceOverride) ? n(t.vehicleBalanceOverride) : vehicleFreight - tripExpense;
  const driverExp = hasValue(t.driverExpOverride) ? n(t.driverExpOverride) : n(t.driverHalting) + driverBata + n(t.vehicleExpense);
  const driverBalance = driverExp - n(t.driverAdvance);
  const totalKM = n(t.kmAfter) - n(t.kmBefore);
  const litres = n(t.fuelLitres);
  const mileage = litres > 0 ? totalKM / litres : 0;
  const brokerage = partyFreight - vehicleFreight;
  const profit = partyFreight - tripExpense;
  const netProfit = profit - n(t.repairCost);
  const pendingBalance = partyBalance - n(t.remainingReceived);
  return {
    driverBata: round(driverBata), partyBalance: round(partyBalance), tripExpense: round(tripExpense),
    vehicleBalance: round(vehicleBalance), driverExp: round(driverExp), driverBalance: round(driverBalance),
    totalKM: round(totalKM), mileage: round(mileage), brokerage: round(brokerage), profit: round(profit),
    netProfit: round(netProfit), pendingBalance: round(pendingBalance),
  };
}
