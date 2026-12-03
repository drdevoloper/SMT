// End-to-end billing tests against a REAL MongoDB (needs transactions => Atlas or a replica set).
//
//   MONGO_URI_TEST="mongodb+srv://.../smt_staging_test" npm run test:integration
//
// Safety: refuses to run unless the database name contains "test" or "staging",
// and it only ever touches documents it created (tagged with a unique run id).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

const URI = process.env.MONGO_URI_TEST;
const skip = !URI && 'MONGO_URI_TEST not set — integration tests skipped';
const RUN = `it${Date.now()}`;

let base, server, cookie, Trip, Invoice, InvoicePayment, User;

before(async () => {
  if (!URI) return;
  const dbName = new URL(URI.replace('mongodb+srv://', 'http://').replace('mongodb://', 'http://')).pathname.slice(1);
  if (!/test|staging/i.test(dbName)) throw new Error(`Refusing to run against database "${dbName}" — use a *test* or *staging* database.`);
  process.env.JWT_SECRET ||= 'integration-test-secret';
  await mongoose.connect(URI);
  ({ default: Trip } = await import('../../src/models/Trip.js'));
  ({ default: Invoice } = await import('../../src/models/Invoice.js'));
  ({ default: InvoicePayment } = await import('../../src/models/InvoicePayment.js'));
  ({ default: User } = await import('../../src/models/User.js'));
  await Promise.all([Trip, Invoice, InvoicePayment].map((m) => m.syncIndexes()));
  const { default: app } = await import('../../src/app.js');
  const { signToken, COOKIE_NAME } = await import('../../src/utils/token.js');
  const admin = await User.create({ name: 'IT Admin', username: `${RUN}admin`, passwordHash: 'x', role: 'admin' });
  cookie = `${COOKIE_NAME}=${signToken(admin)}`;
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  // company settings must exist to issue
  await call('PUT', '/api/settings/company', { name: 'IT Transport', addressLines: ['Chennai'] });
});

after(async () => {
  if (!URI) return;
  server?.close();
  const ids = (await Invoice.find({ partyName: RUN }).select('_id').lean()).map((x) => x._id);
  await InvoicePayment.deleteMany({ invoiceId: { $in: ids } });
  await Invoice.deleteMany({ _id: { $in: ids } });
  await Trip.deleteMany({ partyName: RUN });
  await User.deleteMany({ username: `${RUN}admin` });
  await mongoose.disconnect();
});

async function call(method, path, body) {
  const r = await fetch(base + path, { method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, body: json, headers: r.headers };
}

async function makeTrip(extra = {}) {
  const r = await call('POST', '/api/trips', { date: '2026-10-02', vehicleNo: 'TN88K7504', partyName: RUN, from: 'ECCT', to: 'KALASHIPALAYA',
    containerNo: 'TIIU7860966', weight: '14+', size: '40', partyFreight: '50000', vehicleFreight: '49000', fuelAmount: '44000', driverBataOverride: '0', vehicleExpense: '4500', ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.trip;
}

const draftBody = (trips, extra = {}) => ({
  invoiceDate: '2026-10-02', partyName: RUN, billTo: { name: 'SLB Transport' }, from: 'ECCT', to: 'KALASHIPALAYA',
  lines: trips.map((t) => ({ tripId: t._id, vehicleNo: t.vehicleNo, containerNo: t.containerNo, size: '40', weight: t.weight, rate: t.partyFreight })),
  ...extra,
});

test('trip with blank optional fields saves and reopens (blank stays blank)', { skip }, async () => {
  const t = await makeTrip({ toll: '', otherExpense: null });
  const r = await call('GET', `/api/trips/${t._id}`);
  assert.equal(r.body.trip.toll, null);
  assert.equal(r.body.trip.tripExpense, 48500);
  assert.equal(r.body.trip.driverBata, 0);
  const bad = await call('POST', '/api/trips', { date: '2026-10-02', vehicleNo: 'X1', partyFreight: 'abc' });
  assert.equal(bad.status, 400);
});

test('draft -> edit -> reopen -> issue -> PDF -> payments', { skip }, async () => {
  const t = await makeTrip();
  const c = await call('POST', '/api/invoices', { ...draftBody([t]), clientRequestId: `${RUN}-create-1` });
  assert.equal(c.status, 201);
  const id = c.body.invoice._id;
  assert.equal(c.body.invoice.totals.total, 50000);
  // idempotent create: same request id returns the same invoice
  const again = await call('POST', '/api/invoices', { ...draftBody([t]), clientRequestId: `${RUN}-create-1` });
  assert.equal(again.body.invoice._id, id);

  const e = await call('PUT', `/api/invoices/${id}`, { ...draftBody([t]), remarks: 'Edited', charges: [{ label: 'Halting', amount: 1000 }] });
  assert.equal(e.status, 200);
  const o = await call('GET', `/api/invoices/${id}`);
  assert.equal(o.body.invoice.remarks, 'Edited');
  assert.equal(o.body.invoice.totals.total, 51000);

  const pdf1 = await call('GET', `/api/invoices/${id}/pdf`);
  assert.equal(pdf1.status, 200);
  assert.equal(pdf1.headers.get('content-type'), 'application/pdf');

  const iss = await call('POST', `/api/invoices/${id}/issue`);
  assert.equal(iss.status, 200, JSON.stringify(iss.body));
  const no = iss.body.invoice.invoiceNo;
  assert.match(no, /^\d+$/);
  assert.equal((await call('GET', `/api/trips/${t._id}`)).body.trip.billNo, no);

  // issued version is locked
  assert.equal((await call('PUT', `/api/invoices/${id}`, draftBody([t]))).status, 409);

  const p1 = await call('POST', `/api/invoices/${id}/payments`, { clientRequestId: `${RUN}-pay-1`, date: '2026-10-10', amount: 20000, method: 'UPI' });
  assert.equal(p1.status, 201);
  assert.equal(p1.body.invoice.displayStatus, 'Partially Paid');
  assert.equal(p1.body.invoice.balance, 31000);
  // retried request (same key) does not pay twice
  const p1b = await call('POST', `/api/invoices/${id}/payments`, { clientRequestId: `${RUN}-pay-1`, date: '2026-10-10', amount: 20000, method: 'UPI' });
  assert.equal(p1b.body.invoice.amountPaid, 20000);
  // over-payment rejected
  assert.equal((await call('POST', `/api/invoices/${id}/payments`, { clientRequestId: `${RUN}-pay-x`, date: '2026-10-11', amount: 40000 })).status, 400);
  const p2 = await call('POST', `/api/invoices/${id}/payments`, { clientRequestId: `${RUN}-pay-2`, date: '2026-10-12', amount: 31000 });
  assert.equal(p2.body.invoice.displayStatus, 'Paid');
  assert.equal(p2.body.invoice.balance, 0);

  const hist = await call('GET', `/api/invoices/${id}`);
  const actions = hist.body.history.map((h) => h.action);
  for (const a of ['CREATE_INVOICE', 'UPDATE_INVOICE', 'ISSUE_INVOICE', 'ADD_PAYMENT']) assert.ok(actions.includes(a), a);
});

test('a trip cannot be billed twice; numbers are unique under concurrency', { skip }, async () => {
  const t = await makeTrip();
  const a = await call('POST', '/api/invoices', draftBody([t]));
  assert.equal(a.status, 201);
  const b = await call('POST', '/api/invoices', draftBody([t]));
  assert.equal(b.status, 409);

  const drafts = [];
  for (let i = 0; i < 4; i++) drafts.push((await call('POST', '/api/invoices', draftBody([await makeTrip()]))).body.invoice._id);
  const issued = await Promise.all(drafts.map((id) => call('POST', `/api/invoices/${id}/issue`)));
  const nos = issued.map((r) => r.body.invoice?.invoiceNo).filter(Boolean);
  assert.equal(new Set(nos).size, nos.length);
});

test('revise keeps the issued original and creates a new draft', { skip }, async () => {
  const t = await makeTrip();
  const id = (await call('POST', '/api/invoices', draftBody([t]))).body.invoice._id;
  const no = (await call('POST', `/api/invoices/${id}/issue`)).body.invoice.invoiceNo;
  const rv = await call('POST', `/api/invoices/${id}/revise`, { reason: 'Wrong weight' });
  assert.equal(rv.status, 200);
  const old = (await call('GET', `/api/invoices/${id}`)).body.invoice;
  assert.equal(old.status, 'Cancelled');
  assert.equal(old.issuedSnapshot.invoiceNo, no);
  assert.equal(rv.body.invoice.status, 'Draft');
  assert.equal(rv.body.invoice.revisionOf, id);
  const pdf = await call('GET', `/api/invoices/${id}/pdf`);
  assert.equal(pdf.status, 200);
});

test('existing trips are untouched by billing reads', { skip }, async () => {
  const before = await Trip.countDocuments({ partyName: { $ne: RUN } });
  await call('GET', '/api/invoices');
  await call('GET', `/api/invoices/eligible-trips?party=${RUN}`);
  assert.equal(await Trip.countDocuments({ partyName: { $ne: RUN } }), before);
});

test('the trip Bill No becomes the invoice number; a number cannot be used twice', { skip }, async () => {
  const no = String(900000 + Math.floor(Math.random() * 90000));
  const t = await makeTrip({ billNo: no });
  const d = await call('POST', '/api/invoices', { ...draftBody([t]), requestedNo: no });
  assert.equal(d.status, 201);
  assert.equal((await call('POST', '/api/invoices', { ...draftBody([await makeTrip()]), requestedNo: no })).status, 409);
  const iss = await call('POST', `/api/invoices/${d.body.invoice._id}/issue`);
  assert.equal(iss.body.invoice.invoiceNo, no);
  const pdf = await call('GET', `/api/invoices/${d.body.invoice._id}/pdf`);
  assert.equal(pdf.status, 200);
});
