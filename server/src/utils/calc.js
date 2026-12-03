// ============================================================================
// Central trip calculations — the ONLY place these formulas live on the server.
// client/src/lib/calc.ts is a line-for-line mirror for the live form preview;
// test/calc.test.js runs BOTH against every row of the SMT TRIP 26-27 workbook.
//
// Column letters below are the current workbook layout (OCT-26 / NOV-26 sheets,
// 36 columns A..AJ, "Bill No" in column C):
//
//   L  FERIGHT (1st)    partyFreight        – customer freight (company income)
//   M  ADVANCE          advanceReceived     – advance received from the party
//   N  EXP              loadingExp + unloadingExp
//   O  R.Balance        rBalance
//   P  Halting          halting             – party halting
//   Q  BALANCE          = L+P-M-N-O         – party balance
//   R  FERIGHT (2nd)    vehicleFreight      – basis for driver / vehicle accounts
//   S  D.HALTING        driverHalting
//   T  D .LITER         fuelLitres
//   U  Rs               fuelAmount
//   V  Toll Exp         toll
//   W  Driver pata      = R*12%             – editable (driverBataOverride)
//   X  v.exp            vehicleExpense
//   Y  Other exp        otherExpense
//   Z  Total            = N+U+V+W+X+Y       – total trip expense
//   AA Balance          = R-Z               – vehicle balance
//   AB driver exp       = S+W+X             – driver expense
//   AC driver advance   driverAdvance
//   AD balance          = AB-AC             – driver balance
//   AF After K.M / AG Befour.k.m / AH total K.M = AF-AG / AI AVRAGE = AH/T
//   AJ P.balance        = L-R               – brokerage
//
// Company accounting (agreed rule, see docs/CHANGES.md):
//   Income      = Party Freight (L, the 1st freight)
//   Trip profit = Party Freight − Total trip expense (Z)
//   Net profit  = Trip profit − service/repair expenses
// Vehicle Freight (R, the 2nd freight) is NOT a company cost; it only drives the
// driver bata and the driver / vehicle accounts. Advances and payments are cash
// movements, never expenses, so they are not added to any expense total.
// ============================================================================

export const BATA_RATE = 0.12; // workbook: W = R*12%

/** Finite number or 0. Blank, null, undefined, NaN, Infinity and junk all become 0. */
export const n = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (v === null || v === undefined || v === '') return 0;
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

/** True when an override field actually holds a value (0 is a valid override). */
export const hasValue = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

export function round(v, d = 2) {
  const f = 10 ** d;
  return Math.round((n(v) + Number.EPSILON) * f) / f;
}

/**
 * Driver bata from the trip form's bata calculator (stored in driverBataOverride):
 *   auto    -> null  (formula R*12%)
 *   percent -> Vehicle Freight × bataPercent / 100
 *   perDay  -> bataPerDay × bataDays
 *   fixed   -> the amount typed (driverBataOverride as entered)
 */
export function bataFromMode(t) {
  switch (t.bataMode) {
    case 'auto': return null;
    case 'percent': return round(n(t.vehicleFreight) * n(t.bataPercent) / 100);
    case 'perDay': return round(n(t.bataPerDay) * n(t.bataDays));
    default: return hasValue(t.driverBataOverride) ? n(t.driverBataOverride) : null;
  }
}

export function defaultBata(vehicleFreight) {
  return round(n(vehicleFreight) * BATA_RATE);
}

export function computeTrip(t = {}) {
  const partyFreight = n(t.partyFreight);       // L
  const vehicleFreight = n(t.vehicleFreight);   // R
  const loadUnload = n(t.loadingExp) + n(t.unloadingExp); // N

  // Q  BALANCE = L+P-M-N-O
  const partyBalance = partyFreight + n(t.halting) - n(t.advanceReceived) - loadUnload - n(t.rBalance);

  // W  Driver pata = R*12% unless manually overridden (0 is a valid override)
  const driverBata = hasValue(t.driverBataOverride) ? n(t.driverBataOverride) : vehicleFreight * BATA_RATE;

  // Z  Total = N+U+V+W+X+Y
  const tripExpense = loadUnload + n(t.fuelAmount) + n(t.toll) + driverBata + n(t.vehicleExpense) + n(t.otherExpense);

  // AA Balance = R-Z (historical rows sometimes hold a typed value instead)
  const vehicleBalance = hasValue(t.vehicleBalanceOverride) ? n(t.vehicleBalanceOverride) : vehicleFreight - tripExpense;

  // AB driver exp = S+W+X (editable for rows where the workbook holds a typed value)
  const driverExp = hasValue(t.driverExpOverride) ? n(t.driverExpOverride) : n(t.driverHalting) + driverBata + n(t.vehicleExpense);

  // AD balance = AB-AC
  const driverBalance = driverExp - n(t.driverAdvance);

  // AH total K.M = AF-AG ; AI AVRAGE = AH/T (0 when litres missing — never Infinity/NaN)
  const totalKM = n(t.kmAfter) - n(t.kmBefore);
  const litres = n(t.fuelLitres);
  const mileage = litres > 0 ? totalKM / litres : 0;

  // AJ P.balance = L-R (brokerage — not profit)
  const brokerage = partyFreight - vehicleFreight;

  const profit = partyFreight - tripExpense;          // company trip profit
  const netProfit = profit - n(t.repairCost);         // minus per-trip repair/service

  // Amount still due from the party after the balance payment. Negative = overpaid/credit.
  const pendingBalance = partyBalance - n(t.remainingReceived);

  return {
    driverBata: round(driverBata),
    partyBalance: round(partyBalance),
    tripExpense: round(tripExpense),
    vehicleBalance: round(vehicleBalance),
    driverExp: round(driverExp),
    driverBalance: round(driverBalance),
    totalKM: round(totalKM),
    mileage: round(mileage),
    brokerage: round(brokerage),
    profit: round(profit),
    netProfit: round(netProfit),
    pendingBalance: round(pendingBalance),
  };
}

/** Sum a list of trips for dashboards / totals rows using the same formulas. */
export function summarizeTrips(trips = []) {
  const s = { trips: 0, partyFreight: 0, vehicleFreight: 0, advanceReceived: 0, tripExpense: 0, brokerage: 0,
    profit: 0, repairCost: 0, netProfit: 0, partyBalance: 0, pendingBalance: 0, driverExp: 0, driverAdvance: 0,
    driverBalance: 0, fuelAmount: 0, toll: 0, driverBata: 0, loadUnload: 0, vehicleExpense: 0, otherExpense: 0 };
  for (const t of trips) {
    const c = computeTrip(t);
    s.trips += 1;
    s.partyFreight += n(t.partyFreight);
    s.vehicleFreight += n(t.vehicleFreight);
    s.advanceReceived += n(t.advanceReceived);
    s.repairCost += n(t.repairCost);
    s.fuelAmount += n(t.fuelAmount);
    s.toll += n(t.toll);
    s.loadUnload += n(t.loadingExp) + n(t.unloadingExp);
    s.vehicleExpense += n(t.vehicleExpense);
    s.otherExpense += n(t.otherExpense);
    s.driverAdvance += n(t.driverAdvance);
    for (const k of ['tripExpense', 'brokerage', 'profit', 'netProfit', 'partyBalance', 'pendingBalance', 'driverExp', 'driverBalance', 'driverBata']) s[k] += c[k];
  }
  for (const k of Object.keys(s)) if (k !== 'trips') s[k] = round(s[k]);
  return s;
}
