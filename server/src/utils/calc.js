// Central trip calculations — mirror of client/src/lib/calc.ts. Keep in sync.
// Formulas derived from the client's SMT TRIP workbook + new two-freight business rules.
const n = (v) => (typeof v === 'number' && !Number.isNaN(v) ? v : Number(v) || 0);
const BATA_RATE = 0.12; // Driver pata = Vehicle Freight * 12%  (workbook: V = Q*12%)

export function computeTrip(t) {
  const partyFreight = n(t.partyFreight);
  const vehicleFreight = n(t.vehicleFreight);

  // Loading + unloading roll up to the workbook's single "EXP" (M) column.
  const loadUnload = n(t.loadingExp) + n(t.unloadingExp);

  // Driver bata (workbook V = Q*12%). Allow manual override if provided.
  const driverBata = t.driverBataOverride != null ? n(t.driverBataOverride) : Math.round(vehicleFreight * BATA_RATE);

  // Party side — money owed by the customer (workbook P = K+O-L-M-N).
  const partyBalance = partyFreight + n(t.halting) - n(t.advanceReceived) - loadUnload - n(t.rBalance);

  // Trip expense (workbook Y = M+T+U+V+W+X).
  const tripExpense =
    loadUnload + n(t.fuelAmount) + n(t.toll) + driverBata + n(t.vehicleExpense) + n(t.otherExpense);

  // Vehicle P&L (workbook Z = Q - Y).
  const vehicleBalance = vehicleFreight - tripExpense;

  // Driver ledger (workbook AA = R+V+W ; AC = AA - AB).
  const driverExp = n(t.driverHalting) + driverBata + n(t.vehicleExpense);
  const driverBalance = driverExp - n(t.driverAdvance);

  // KM + mileage (workbook AG = AE-AF ; AH = AG/S).
  const totalKM = n(t.kmAfter) - n(t.kmBefore);
  const mileage = n(t.fuelLitres) > 0 ? totalKM / n(t.fuelLitres) : 0;

  // Service / repair for this trip (Stage 3).
  const serviceCost = n(t.repairCost);

  // Company brokerage margin.
  const brokerage = partyFreight - vehicleFreight;

  // Profit (operating) = Party Freight - Vehicle Freight - Trip Expenses.
  const profit = partyFreight - vehicleFreight - tripExpense;

  // Net Profit (spec #13) = Revenue - (Vehicle Freight + Trip Expenses + Service Expenses).
  const netProfit = profit - serviceCost;

  // Remaining/pending to collect from the party.
  const pendingBalance = Math.max(0, partyBalance - n(t.remainingReceived));

  return {
    driverBata: round(driverBata),
    partyBalance: round(partyBalance),
    tripExpense: round(tripExpense),
    vehicleBalance: round(vehicleBalance),
    driverExp: round(driverExp),
    driverBalance: round(driverBalance),
    totalKM: round(totalKM),
    mileage: round(mileage, 2),
    brokerage: round(brokerage),
    profit: round(profit),
    netProfit: round(netProfit),
    pendingBalance: round(pendingBalance),
  };
}

function round(v, d = 0) {
  const f = 10 ** d;
  return Math.round((n(v) + Number.EPSILON) * f) / f;
}

export { BATA_RATE };
