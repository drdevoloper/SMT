// Indian financial year: 1 April -> 31 March.
// fyStartYear(2026-05-10) = 2026 ; label "2026-27" ; workbook "SMT TRIP 2026-27.xlsx".
//
// All calendar logic is done in India Standard Time (UTC+05:30). Trip dates reach
// the database in two shapes: "YYYY-MM-DD" from the web form (stored as UTC midnight)
// and dates created on an IST machine by the Excel importer (stored as IST midnight,
// i.e. 18:30 UTC of the previous day). Reading both in IST gives the right calendar
// day for each, independent of the server's own time zone (Railway/Render run in UTC).

export const IST_OFFSET_MIN = 330;
export const TZ = 'Asia/Kolkata';

/** Calendar parts of a date as seen in IST. month is 0-based. */
export function istParts(date) {
  const d = new Date(new Date(date).getTime() + IST_OFFSET_MIN * 60000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
}

/** IST midnight of a calendar day as an absolute instant. */
export function istMidnight(y, m, d = 1) {
  return new Date(Date.UTC(y, m, d) - IST_OFFSET_MIN * 60000);
}

export function fyStartYear(date) {
  const { y, m } = istParts(date);
  return m >= 3 ? y : y - 1; // Jan-Mar belong to the previous FY
}

export function fyLabel(startYear) {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

/** [start, end) of a financial year: IST midnight 1 April -> IST midnight next 1 April. */
export function fyRange(startYear) {
  return { start: istMidnight(startYear, 3, 1), end: istMidnight(startYear + 1, 3, 1) };
}

export function workbookName(startYear) {
  return `SMT TRIP ${fyLabel(startYear)}.xlsx`;
}

/** "DD.MM.YY" — the date format used in the workbook. */
export function fmtWorkbookDate(date) {
  if (!date) return '';
  const { y, m, d } = istParts(date);
  return `${String(d).padStart(2, '0')}.${String(m + 1).padStart(2, '0')}.${String(y % 100).padStart(2, '0')}`;
}

/** "DD.MM.YYYY" — used on invoices. */
export function fmtLongDate(date) {
  if (!date) return '';
  const { y, m, d } = istParts(date);
  return `${String(d).padStart(2, '0')}.${String(m + 1).padStart(2, '0')}.${y}`;
}

// Month order for a FY: APR..MAR
export const FY_MONTHS = [
  { key: 'APR', m: 3 }, { key: 'MAY', m: 4 }, { key: 'JUN', m: 5 }, { key: 'JUL', m: 6 },
  { key: 'AUG', m: 7 }, { key: 'SEP', m: 8 }, { key: 'OCT', m: 9 }, { key: 'NOV', m: 10 },
  { key: 'DEC', m: 11 }, { key: 'JAN', m: 0 }, { key: 'FEB', m: 1 }, { key: 'MAR', m: 2 },
];

// Sheet name as in the workbook: "APR-26" ... "MAR-27" (Jan/Feb/Mar use startYear+1).
export function sheetName(monthIndex, startYear) {
  const meta = FY_MONTHS.find((x) => x.m === monthIndex);
  const yy = monthIndex <= 2 ? (startYear + 1) % 100 : startYear % 100;
  return `${meta.key}-${String(yy).padStart(2, '0')}`;
}
