import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { serviceSchema } from '../src/utils/validators.js';
import { buildExpenseWorkbook } from '../src/utils/excel.js';
import { categoryOf, BUSINESS_CATEGORIES } from '../src/models/Service.js';

test('vehicle expense needs a vehicle number; home/office/salary/other do not', () => {
  const base = { date: '2026-11-01', serviceType: 'Rent', amount: '15000' };
  assert.equal(serviceSchema.safeParse({ ...base, category: 'Vehicle', serviceType: 'Tyre' }).success, false);
  assert.equal(serviceSchema.safeParse({ ...base, category: 'Vehicle', serviceType: 'Tyre', vehicleNo: 'TN88K6979' }).success, true);
  for (const c of ['Office', 'Salary', 'Home', 'Other']) assert.equal(serviceSchema.safeParse({ ...base, category: c }).success, true, c);
  assert.equal(serviceSchema.safeParse({ ...base, category: 'Party' }).success, false);
});

test('old records without a category are treated as Vehicle', () => {
  assert.equal(categoryOf({ amount: 1 }), 'Vehicle');
  assert.equal(serviceSchema.parse({ date: '2026-11-01', serviceType: 'Tyre', vehicleNo: 'TN88K6979', amount: 1 }).category, 'Vehicle');
});

test('home is NOT a business category (kept out of Net Profit)', () => {
  assert.deepEqual(BUSINESS_CATEGORIES, ['Vehicle', 'Office', 'Salary', 'Other']);
});

test('expense workbook: All sheet with category summary + one sheet per category', async () => {
  const rows = [
    { date: new Date('2026-11-01'), category: 'Vehicle', serviceType: 'Tyre', vehicleNo: 'TN88K6979', amount: 12000 },
    { date: new Date('2026-11-02'), category: 'Home', serviceType: 'Groceries', amount: 3500.5 },
    { date: new Date('2026-11-03'), category: 'Office', serviceType: 'Rent', amount: 15000 },
  ];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await (await buildExpenseWorkbook('2026-27', rows)).xlsx.writeBuffer());
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['All', 'Vehicle', 'Office', 'Home']);
  const all = wb.getWorksheet('All');
  let total;
  all.eachRow((r) => { if (r.getCell('G').value === 'TOTAL') total = r.getCell('H').value.result; });
  assert.equal(total, 30500.5);
});
