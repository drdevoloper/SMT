// Numeric form-input helpers.
//
// The old form ran Number(e.target.value) on every keystroke, so an empty box
// immediately became 0 and the user could not clear the default zero and type a
// new amount. Amounts are now kept as the exact text the user typed while editing
// and are only converted when calculating (calc.ts treats '' as 0) or saving.

/** Text the user is allowed to have in an amount box while typing. */
const PARTIAL = /^-?\d*(\.\d*)?$/;

/** Accept a keystroke? Allows '', '-', '12.', '.5', '1,23,456.50'. */
export function isPartialNumber(text: string): boolean {
  return PARTIAL.test(text.replace(/,/g, ''));
}

/** Stored value (number | null) -> text for the input box. null/undefined -> ''. */
export function toInput(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  const x = Number(v);
  return Number.isFinite(x) ? String(x) : '';
}

/**
 * Text -> value to save.
 *   ''            -> null   (blank optional field)
 *   '0123'        -> 123
 *   '123.50'      -> 123.5
 *   '1,23,456'    -> 123456
 *   'abc' / '-'   -> undefined (invalid — caller must block the save)
 */
export function parseAmount(text: unknown): number | null | undefined {
  if (text === null || text === undefined) return null;
  if (typeof text === 'number') return Number.isFinite(text) ? text : undefined;
  const s = String(text).trim().replace(/,/g, '');
  if (s === '') return null;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return undefined;
  const x = Number(s);
  return Number.isFinite(x) ? x : undefined;
}

/** Tidy the text when the box loses focus: '0123' -> '123', '12.' -> '12', '.5' -> '0.5'. */
export function normalizeOnBlur(text: string): string {
  const v = parseAmount(text);
  return v === null || v === undefined ? text.trim() : String(v);
}
