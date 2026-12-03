import { isPartialNumber, normalizeOnBlur } from '../lib/numeric';

interface Props {
  value: string;
  onChange: (text: string) => void;
  placeholder?: string;
  readOnly?: boolean;
  invalid?: boolean;
  allowNegative?: boolean;
  className?: string;
  ariaLabel?: string;
  onFocus?: () => void;
  onBlur?: () => void;
}

/**
 * Amount input that keeps the raw text while the user edits.
 * - type="text" + inputMode="decimal": no browser spinner/scroll surprises, numeric keypad on mobile.
 * - Empty stays empty (never snaps back to 0), "123.50" can be typed naturally.
 * - Rejects keystrokes that cannot become a number; tidies "0123" -> "123" on blur.
 */
export default function NumberInput({ value, onChange, placeholder, readOnly, invalid, allowNegative, className = '', ariaLabel, onFocus, onBlur }: Props) {
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={ariaLabel}
      className={`input ${invalid ? '!border-red-400' : ''} ${readOnly ? 'opacity-70' : ''} ${className}`}
      value={value}
      placeholder={placeholder}
      readOnly={readOnly}
      onFocus={onFocus}
      onChange={(e) => {
        const t = e.target.value;
        if (!allowNegative && t.trim().startsWith('-')) return;
        if (isPartialNumber(t)) onChange(t);
      }}
      onBlur={() => { const t = normalizeOnBlur(value); if (t !== value) onChange(t); onBlur?.(); }}
    />
  );
}
