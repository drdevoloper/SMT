// Indian financial year: 1 April -> 31 March.
// fyStartYear(2026-05-10) = 2026 ; label "2026-27" ; workbook "SMT TRIP 2026-27.xlsx".
export function fyStartYear(date) {
  const d = new Date(date);
  return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; // Jan-Mar belong to previous FY
}

export function fyLabel(startYear) {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

export function fyRange(startYear) {
  return { start: new Date(startYear, 3, 1), end: new Date(startYear + 1, 3, 1) }; // [Apr 1, next Apr 1)
}

export function workbookName(startYear) {
  return `SMT TRIP ${fyLabel(startYear)}.xlsx`;
}

// Month order for a FY: APR..MAR
export const FY_MONTHS = [
  { key: 'APR', m: 3 }, { key: 'MAY', m: 4 }, { key: 'JUN', m: 5 }, { key: 'JUL', m: 6 },
  { key: 'AUG', m: 7 }, { key: 'SEP', m: 8 }, { key: 'OCT', m: 9 }, { key: 'NOV', m: 10 },
  { key: 'DEC', m: 11 }, { key: 'JAN', m: 0 }, { key: 'FEB', m: 1 }, { key: 'MAR', m: 2 },
];

// Sheet suffix year: Jan/Feb/Mar use startYear+1.
export function sheetName(monthIndex, startYear) {
  const meta = FY_MONTHS.find((x) => x.m === monthIndex);
  const yy = monthIndex <= 2 ? (startYear + 1) % 100 : startYear % 100;
  return `${meta.key}-${String(yy).padStart(2, '0')}`;
}
