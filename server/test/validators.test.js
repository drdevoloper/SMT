import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tripCreateSchema, tripUpdateSchema, serviceSchema } from '../src/utils/validators.js';

const base = { date: '2026-10-02', vehicleNo: 'TN88K7504' };

test('only date and vehicle number are required', () => {
  const r = tripCreateSchema.safeParse(base);
  assert.equal(r.success, true);
  assert.equal(tripCreateSchema.safeParse({ date: '2026-10-02' }).success, false);
  assert.equal(tripCreateSchema.safeParse({ vehicleNo: 'X' }).success, false);
});

test('numeric strings from the form: "", "123", "123.50", "1,23,456"', () => {
  const r = tripCreateSchema.parse({ ...base, partyFreight: '123', vehicleFreight: '123.50', toll: '', fuelAmount: '1,23,456', otherExpense: null });
  assert.equal(r.partyFreight, 123);
  assert.equal(r.vehicleFreight, 123.5);
  assert.equal(r.toll, null);           // blank stays blank — not silently 0
  assert.equal(r.fuelAmount, 123456);
  assert.equal(r.otherExpense, null);
});

test('invalid numbers are rejected, never stored as NaN', () => {
  for (const bad of ['abc', '12abc', 'NaN', 'Infinity', NaN, Infinity]) {
    assert.equal(tripCreateSchema.safeParse({ ...base, partyFreight: bad }).success, false, String(bad));
  }
});

test('update: absent keys stay absent, blank clears, 0 is kept', () => {
  const r = tripUpdateSchema.parse({ toll: '', driverBataOverride: '0' });
  assert.deepEqual(Object.keys(r).sort(), ['driverBataOverride', 'toll']);
  assert.equal(r.toll, null);
  assert.equal(r.driverBataOverride, 0);
});

test('unknown fields are stripped (cannot set computed fields or invoiceId)', () => {
  const r = tripUpdateSchema.parse({ profit: 1, invoiceId: 'x', tripExpense: 5, partyFreight: '10' });
  assert.deepEqual(r, { partyFreight: 10 });
});

test('service amount is required and numeric', () => {
  const s = { date: '2026-10-01', vehicleNo: 'TN88K6979', serviceType: 'Tyre' };
  assert.equal(serviceSchema.safeParse({ ...s, amount: '' }).success, false);
  assert.equal(serviceSchema.safeParse({ ...s, amount: 'x' }).success, false);
  assert.equal(serviceSchema.parse({ ...s, amount: '1500.50' }).amount, 1500.5);
});
