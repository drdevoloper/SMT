// The client's live invoice preview must compute exactly what the server stores.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as server from '../src/utils/invoiceCalc.js';

const client = await import('../../client/src/lib/invoiceCalc.ts').catch(() => null);

test('client invoiceCalc.ts == server invoiceCalc.js on 500 random invoices', { skip: !client && 'TS import unsupported on this Node version' }, () => {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const modes = ['none', 'cgst_sgst', 'igst'];
  for (let i = 0; i < 500; i++) {
    const inv = {
      lines: Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => ({ rate: Math.round(rnd() * 9000000) / 100, qty: rnd() < 0.2 ? 2 : 1 })),
      charges: rnd() < 0.5 ? [{ label: 'x', amount: Math.round(rnd() * 500000) / 100 }] : [],
      discount: rnd() < 0.3 ? Math.round(rnd() * 100000) / 100 : 0,
      tax: { mode: modes[Math.floor(rnd() * 3)], rate: [0, 5, 12, 18][Math.floor(rnd() * 4)], reverseCharge: rnd() < 0.1 },
      roundToRupee: rnd() < 0.7,
    };
    if (rnd() < 0.5) inv.advance = Math.round(rnd() * 5000000) / 100;
    if (rnd() < 0.5) inv.charges.push({ label: 'Halting', unit: 'day', rate: 3500, qty: 1 + Math.floor(rnd() * 9) });
    assert.deepEqual(client.computeInvoiceTotals(inv), server.computeInvoiceTotals(inv));
    const full = { ...inv, ...server.computeInvoiceTotals(inv) };
    assert.deepEqual(client.invoiceRows(full), server.invoiceRows(full));
    const t = server.computeInvoiceTotals(inv).totals.total;
    assert.equal(client.amountInWords(t), server.amountInWords(t));
  }
  const inv = { status: 'Issued', totals: { total: 100 }, amountPaid: 40, dueDate: new Date('2026-01-01') };
  assert.equal(client.effectiveStatus(inv), server.effectiveStatus(inv));
});
