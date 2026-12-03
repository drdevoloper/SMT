# SMT TMS — December 2026 update (workbook alignment + billing)

## 1. Bugs found and fixed

| # | Where | Bug | Fix |
|---|-------|-----|-----|
| 1 | `TripForm.tsx` | `Number(v)` on every keystroke: an empty box became `0`, the default zero could not be cleared, `0123` behaviour | Amounts are kept as typed text (`lib/numeric.ts`, `NumberInput`), converted only for calculation/saving; blank = `null` |
| 2 | `Services.tsx` | Same `Number(v)` bug on Amount / Odometer | Same fix |
| 3 | `validators.js` | `z.coerce.number()` turned `''` into `0`, so blanks were stored as zeros; service amount `''` passed as 0 | Strict parser: `''`→`null`, invalid text → 400, never NaN/Infinity |
| 4 | `calc.js` / `calc.ts` | Profit = Party Freight − Vehicle Freight − Total subtracted the vehicle freight **and** the cash costs (an own-truck trip with 20,000/20,000 showed −3,950) | Profit = Party Freight − Total (Z); Net = Profit − repairs (see §3) |
| 5 | `dashboard.js` | Expenses included Driver Advance, excluded v.exp; `$add` over missing fields returned `null` and silently dropped older trips from the totals; cancelled trips counted | Dashboard uses the same `calc.js` (Σ Z), cancelled trips excluded |
| 6 | `calc.js` | Bata rounded to whole rupees (Excel does not); pending balance clamped at 0 (credits hidden) | 2-decimal rounding like Excel; negative balances kept |
| 7 | `excel.js` | Register used the old 34-column layout (no **Bill No**, no **P.balance**); Driver pata always `=Q*12%` even when overridden; stage-2 columns hidden unless status was "done"; a services block was appended under the trips | Exact 36-column OCT-26 layout, typed overrides preserved, all stored data exported, sheets identical to the workbook |
| 8 | `migrate.js` | Fixed column positions: every OCT/NOV row (Bill No in column C) was read one column off (bill number stored as the vehicle number) | Columns located by header name; `--verify` (read-only) reports suspicious numeric vehicle numbers |
| 9 | `migrate.js` | Dates created in the PC's local time (IST) are 18:30 UTC of the previous day → wrong month on a UTC server | All calendar logic in IST (`fy.js`), month filters use `Asia/Kolkata` |
| 10 | `format.ts` | `inputDate` used `toISOString()` → editing an IST-midnight trip showed the previous day | IST-aware |
| 11 | `seed.js` | Used `Driver` without importing it (crash) and inserted sample trips | Admin-only seed, no demo data |
| 12 | `index.js` | CORS did not expose `Content-Disposition` → every download was called `export.xlsx` cross-origin | `exposedHeaders` set |
| 13 | `trips.js` | `q` and `route` both wrote `$or` (one overwrote the other); date-range filter missed IST-stored days; status patch accepted any value | Combined with `$and`; IST day ranges; status validated |
| 14 | Workbook | MAY-26 `AA8 = R7+V8+W8`, `AA9 = R8+V9+W9` point at the previous row's D.HALTING | CRM uses the same-row formula (driver exp row 8 = 11,340 not 10,540; row 9 = 5,800 not 6,600). **Please correct the sheet.** |
| 15 | Workbook | SEP-26 rows 10–11 are dated `09.08.26` | Kept as entered → exported to AUG-26. Check whether they should be `09.09.26`. |
| 16 | Workbook | JUN-26 row 32, AUG-26 row 28, SEP-26 row 26 (FC WORK) have no date | Importer skips and lists them (no dates invented) |

## 2. Removed
Driver Master / Vehicle Registry pages and their API routes (`/api/drivers`, `/api/vehicles`,
`_crud.js`, `utils/masters.js`). Drivers and vehicles are typed on each trip (suggestions come
from existing trips). The `drivers` and `vehicles` collections and models are left untouched.

## 3. Final formulas (column letters = current workbook layout)

| Field | Formula | Excel |
|---|---|---|
| Party Balance | Party Freight + Party Halting − Party Advance − (Loading+Unloading) − R.Balance | `Q = L+P-M-N-O` |
| Driver Bata | Vehicle Freight × 12 % (editable; typed value kept) | `W = R*12%` |
| Total Trip Expense | EXP + Fuel + Toll + Bata + v.exp + Other | `Z = N+U+V+W+X+Y` |
| Vehicle Balance | Vehicle Freight − Total | `AA = R-Z` |
| Driver Expense | D.Halting + Bata + v.exp (editable) | `AB = S+W+X` |
| Driver Balance | Driver Expense − Driver Advance | `AD = AB-AC` |
| Total KM | After − Before | `AH = AF-AG` |
| Mileage | Total KM ÷ Diesel litres (0 when litres = 0) | `AI = AH/T` |
| Brokerage (P.balance) | Party Freight − Vehicle Freight | `AJ = L-R` |
| **Profit** (company) | Party Freight − Total Trip Expense | `L − Z` |
| **Net Profit** | Profit − Repair/Service cost | |
| Dashboard Income | Σ Party Freight (1st FERIGHT) | |
| Dashboard Net Profit | Income − Σ Total − Σ Service register − Σ trip repairs | |

Vehicle Freight (2nd FERIGHT) is used only for the driver/vehicle accounts. Advances and invoice
payments are cash movements and are never counted as expenses or extra revenue.

Validation: all 1,400+ formula results of the 206 workbook rows are reproduced
(`server/test/calc.test.js`), the exported register was recalculated in a spreadsheet engine
(1,430 formula cells, 0 differences), and the client mirror (`calc.ts`) is checked against the server.

## 4. Excel exports
1. **Full FY register** `SMT TRIP 2026-27.xlsx` — 12 sheets `APR-26 … MAR-27`, the exact 36
   OCT-26 headers (including "condainer no", "PARTY  NAME", "Befour.k.m", "AVRAGE", "P.balance"),
   workbook formulas on every row with cached results, typed overrides written as values,
   blanks stay blank, cancelled/deleted trips excluded, trips placed by their date.
2. **Party-wise** — one party or one sheet per party; customer side only (no vehicle freight,
   no driver columns), BALANCE/Received/Pending + SUM totals.
3. **Driver statement** — layout of the existing driver file; FERIGHT = vehicle freight only;
   party freight is stripped before the workbook is built; totals + FINAL AMOUNT.
4. **Vehicle Service Register** — unchanged.

## 5. Billing
Collections: `invoices`, `invoicepayments`, `companysettings`, `counters`; audit entries in the
existing `auditlogs` (entity `Invoice`).

**Invoice** — `status` Draft/Issued/Cancelled, `invoiceNo` (unique index), `invoiceSeq`,
`invoiceDate`, `paymentTermsDays`, `dueDate`, `partyName`, `billTo{name,address,gstin,stateName,phone}`,
`from,to,sName,refNo,remarks,paymentInstructions`, `lines[{tripId,tripDate,description,vehicleNo,containerNo,size,weight,from,to,rate,qty,amount}]`,
`charges[{label,amount}]`, `discount`, `tax{mode none|cgst_sgst|igst, rate, reverseCharge}`, `roundToRupee`,
`totals{lines,charges,discount,taxable,cgst,sgst,igst,taxTotal,roundOff,total}`, `amountPaid`,
`issuedAt/By`, `issuedSnapshot` (everything printed, incl. company details), `cancelledAt/By/Reason`,
`revisionOf`, `revisedBy`, `version`, `clientRequestId` (unique, idempotent create).

**InvoicePayment** — `invoiceId, date, amount, method, reference, notes, clientRequestId (unique),
isVoided, voidReason, voidedAt/By`.

**Amount rules** — line = rate × qty (rate defaults to the trip's Party Freight; party halting is
added as a charge); taxable = lines + charges − discount; GST none / CGST+SGST (rate split) / IGST;
reverse charge shows tax without adding it; total rounded to the rupee (optional). All maths in
paise on the server; the server recalculates on every save and at issue.

**Numbering** — the **Bill No typed on the trip** is used as the invoice number (shown on the draft, editable in the editor as "Invoice / Bill No"; each number can belong to only one invoice). If it is left blank, the number continues the workbook's Bill No series: the counter starts after the highest
numeric Bill No on any trip or invoice (changeable in Settings, optional prefix). Assigned only at
issue, inside a transaction; numbers already typed on trips are skipped; unique index as the final
guard. The number is written into the trips' Bill No.

**Duplicate billing** — trips on a draft/issued invoice are reserved (`trip.invoiceId`) with a
conditional update inside the transaction; trips that already carry a Bill No (billed outside the
CRM) are hidden from the picker unless "Show trips that already have a Bill No" is ticked.

**Status** — Paid when received ≥ total; Overdue when a balance remains and the due date (invoice
date + terms) is before today (India time); Partially Paid when something was received; otherwise
Issued. With 0 terms there is no due date.

**Corrections** — issued invoices are locked. *Revise* cancels the original (kept with its frozen
snapshot/PDF) and opens a new draft that gets a new number when issued. *Cancel* requires a reason
and no un-voided payments. Payments can be voided with a reason (never deleted).

**API** (all admin-only, JWT cookie):
`GET /api/invoices`, `GET /api/invoices/eligible-trips`, `GET /api/invoices/:id`, `POST /api/invoices`,
`PUT /api/invoices/:id`, `POST /api/invoices/:id/issue`, `POST /api/invoices/:id/cancel`,
`POST /api/invoices/:id/revise`, `DELETE /api/invoices/:id` (draft), `POST /api/invoices/:id/payments`,
`POST /api/invoices/:id/payments/:pid/void`, `GET /api/invoices/:id/pdf[?download=1]`,
`GET|PUT /api/settings/company`, `GET /api/export/party`.

## 5a. Bill 2864 layout — advance, balance, movement date, charge rows
- **Advance received** on the invoice: filled automatically with the party advance of the trips
  you add (editable). Printed as `Advance | Received | … | (-) 46000` inside the table.
  TOTAL AMOUNT stays the bill value (81,500, also in words); **BALANCE AMOUNT** = total − advance
  (35,500). The advance counts as already received: outstanding = total − advance − payments,
  and the invoice is Paid when advance + payments reach the total.
- **Charge rows** print inside the item table: Label | Detail | | `rate /unit` | `rate X qty` | amount
  (e.g. Halting | 25.11.2026 – 01.12.2026 | | 3500 /day | 3500 X 7 | 24500). With a rate the
  amount is rate × qty; without one, the typed amount is used.
- **Movement date** printed under the invoice date (defaults to the first trip's date).
- PDF and live preview share one row builder (`invoiceRows`), tested against bill 2864.

## 5b. Expenses (Vehicle, Office, Salary, Home, Other)
The Service Expenses page is now **Expenses** with five categories. Records stay in the existing
`services` collection; old records have no category and count as **Vehicle**.
- Vehicle number is required only for Vehicle expenses.
- Dashboard: **Other Expenses** = Vehicle + Office + Salary + Other + trip repairs, and
  **Net Profit** = Income − Trip expenses − Other expenses. **Home** expenses are personal and are
  shown separately with **Net after Home** = Net Profit − Home.
- Exports: *Vehicle Service Register* (vehicle only, unchanged) and new *All Expenses*
  (`GET /api/export/expenses?fy=&category=`): an All sheet with category totals + one sheet per category.
- `GET /api/services?category=&q=&fy=` also returns `sum` and `byCategory`.

## 6. Data safety
- No collection is dropped or rewritten. Trips get optional new fields only (`billNo`, `invoiceId`,
  `driverExpOverride`, `vehicleBalanceOverride`); old documents stay readable.
- `npm run recalc` (dry run by default) refreshes stored computed fields only; idempotent.
- `migrate.js` only inserts missing rows; `--verify` is read-only.

**Backup / rollback**
1. Before deploying: Atlas snapshot or `mongodump --uri "$MONGO_URI" --out backup-YYYYMMDD`.
2. Roll back code: redeploy the previous commit on Railway/Netlify — the old code ignores the new
   collections and fields.
3. Roll back data (only if needed): `mongorestore --uri "$MONGO_URI" --nsInclude 'tms.trips' --drop backup-YYYYMMDD/`
   (restore just the affected collection), or restore the Atlas snapshot into a new cluster first and compare.

## 7. Tests
- `npm test` (server): calc vs every workbook row, client/server mirrors, validators, numeric input
  keystrokes, Excel exports (layout, formulas on all rows, values vs source, party/driver isolation),
  invoice maths/status/words/PDF, HTTP access control (401/403). No database needed.
- `npm run test:integration` with `MONGO_URI_TEST` (staging DB): draft → edit → issue → PDF →
  partial/full/duplicate payments, double-billing, concurrent numbering, revise.
