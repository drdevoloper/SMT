// Tests for the trip-form amount input logic (client/src/lib/numeric.ts).
// Simulates what the user types, keystroke by keystroke, through the same
// accept/normalise functions NumberInput uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const m = await import('../../client/src/lib/numeric.ts').catch(() => null);
const opts = { skip: !m && 'TypeScript import not supported on this Node version' };

// Mimic <NumberInput>: each keystroke is accepted only if isPartialNumber(text).
function type(start, keys) {
  let text = start;
  for (const k of keys) {
    const next = k === '\b' ? text.slice(0, -1) : text + k;
    if (m.isPartialNumber(next)) text = next;
  }
  return text;
}

test('delete the default zero, then type 123', opts, () => {
  const t = type('0', ['\b', '1', '2', '3']);
  assert.equal(t, '123');
  assert.equal(m.parseAmount(t), 123);
});

test('select-all + type replaces the value (no leading 0 restored)', opts, () => {
  // select-all then typing = starting from ''
  assert.equal(type('', ['1', '2', '3']), '123');
});

test('typing after an existing 0 gives 0123 while editing, 123 after blur', opts, () => {
  const t = type('0', ['1', '2', '3']);
  assert.equal(t, '0123');
  assert.equal(m.normalizeOnBlur(t), '123');
  assert.equal(m.parseAmount(t), 123);
});

test('decimals: 123.50', opts, () => {
  const t = type('', ['1', '2', '3', '.', '5', '0']);
  assert.equal(t, '123.50');
  assert.equal(m.parseAmount(t), 123.5);
  assert.equal(m.normalizeOnBlur('12.'), '12');
  assert.equal(m.normalizeOnBlur('.5'), '0.5');
});

test('clearing the field leaves it empty and saves as null (not 0)', opts, () => {
  const t = type('4500', ['\b', '\b', '\b', '\b']);
  assert.equal(t, '');
  assert.equal(m.parseAmount(t), null);
});

test('letters and second decimal points are refused', opts, () => {
  assert.equal(type('12', ['a', '.', '.', '5']), '12.5');
  assert.equal(m.isPartialNumber('1e5'), false);
});

test('invalid text is reported as undefined so the form blocks the save', opts, () => {
  for (const bad of ['-', '.', 'abc', '1.2.3']) assert.equal(m.parseAmount(bad), undefined, bad);
});

test('reopening a saved trip: stored values back to text', opts, () => {
  assert.equal(m.toInput(null), '');
  assert.equal(m.toInput(0), '0');
  assert.equal(m.toInput(27329.7), '27329.7');
  assert.equal(m.toInput(undefined), '');
});

test('Indian grouping commas are accepted', opts, () => {
  assert.equal(m.parseAmount('1,23,456.50'), 123456.5);
});
