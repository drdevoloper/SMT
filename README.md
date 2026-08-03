# SMT — Transport Management System

A production web app that replaces the SMT lorry-trip Excel workflow while still generating Excel
files that match the client's accounting format. Financial-year books, two-freight economics,
three-stage trip lifecycle, driver & vehicle modules, and separated trip vs. service expenses.

- **Frontend:** React 19, TypeScript, Vite, Tailwind, Framer Motion, GSAP, React Query, TanStack Table, Recharts. Glassmorphism UI, dark/light mode, animated road + maritime-port hero. Deploys to **Netlify/Vercel**.
- **Backend:** Node.js, Express, MongoDB Atlas (Mongoose), JWT httpOnly-cookie auth. Deploys to **Railway/Render**.
- **Excel:** ExcelJS — financial-year trip register (`SMT TRIP 2026-27.xlsx`, sheets APR→MAR) reproducing the 34-column source layout **with its original formulas**, plus a Driver Statement matching `d.muniyasame`.

---

## Two-freight model
| Field | Meaning |
|---|---|
| **Party Freight** (K) | Amount received from the customer — company **income** |
| **Vehicle Freight** (Q) | Amount agreed for the vehicle owner — transport **cost** |

### Calculations (mirrors the workbook cell formulas)
| Field | Formula | Workbook |
|---|---|---|
| Driver Bata | `Vehicle Freight × 12%` | `V = Q*12%` |
| Party Balance | `Party Freight + Halting − Advance − Load/Unload − R.Balance` | `P = K+O−L−M−N` |
| Trip Expense | `Load/Unload + Fuel + Toll + Bata + Vehicle Exp + Other` | `Y = M+T+U+V+W+X` |
| Vehicle Balance | `Vehicle Freight − Trip Expense` | `Z = Q−Y` |
| Driver Exp | `Driver Halting + Bata + Vehicle Exp` | `AA = R+V+W` |
| Driver Balance | `Driver Exp − Driver Advance` | `AC = AA−AB` |
| Total KM | `KM After − KM Before` | `AG = AE−AF` |
| Mileage | `Total KM ÷ Diesel Litres` | `AH = AG/S` |
| Brokerage | `Party Freight − Vehicle Freight` | — |
| **Profit** | `Party Freight − Vehicle Freight − Trip Expense` | — |
| **Net Profit** | `Profit − Service Expense` (spec #13) | — |

> **Note on Profit (please confirm):** per spec #13, `Expenses = Vehicle Freight + Trip Expenses +
> Service Expenses`, so Profit subtracts **both** the vehicle freight and the trip expenses. For
> owned vehicles this can read low/negative on individual rows. The UI also surfaces **Brokerage**
> (`Party − Vehicle Freight`) and **Vehicle Balance** (`Vehicle Freight − Trip Expense`, the
> workbook's `Z`) so all interpretations are visible. Change the definition in one place —
> `server/src/utils/calc.js` (mirrored in `client/src/lib/calc.ts`) — if you want a different rule.

---

## Three-stage trip lifecycle (one row, never duplicated)
1. **Booking** — date, vehicle, driver, container, party, route, weight, size, IM/EX, party & vehicle freight, advance, driver advance, remarks.
2. **Vehicle Started / In Transit** — diesel, fuel rate/amount, driver halting, toll, loading, unloading, vehicle & other expense, KM before/after (→ total KM, mileage).
3. **Completed** — remaining received, pending balance, repair cost (→ profit, net profit).

Statuses: `Booking · Vehicle Started · In Transit · Delivered · Completed · Cancelled`.

---

## Financial years
Books run **1 April → 31 March**. Each FY is its own workbook, auto-named
`SMT TRIP 2026-27.xlsx`, `SMT TRIP 2027-28.xlsx`, … forever, each with 12 sheets APR→MAR. Exports
target the selected FY. Logic lives in `server/src/utils/fy.js`.

---

## Modules
- **Dashboard** — deliberately minimal: **four cards only** — Income (Party Freight), Trip Expenses (Diesel + Toll + Loading + Unloading + Driver Bata + Driver Advance + Other), Service Expenses (Tyre/Engine/Oil/Battery/Insurance/Permit/FC/Workshop/Repairs/Maintenance), and **Net Profit = Income − Trip Expenses − Service Expenses**. No charts. FY/month filter + export menu retained.
- **Trips** — single-row multi-stage workflow. Vehicle is a strict **dropdown** (registered vehicles only, no typing); Driver is a **searchable dropdown** from the Driver Master. Full filters, two-freight columns.
- **Driver Master** — simple CRUD (Add / Edit / Delete). Fields: **Driver Name** + **Assigned Vehicle** (dropdown). No phone/address/license/etc. Drivers are no longer auto-created from trips. Per-driver Statement download.
- **Service Expenses** — Tyre, Engine, Oil, Insurance, FC, Permit, Road Tax, Battery, Maintenance, Repairs, Workshop. Kept separate from trip expenses.
- **Settings** — account, theme, change password, (admin) user management, and the **Vehicle Registry** (add/remove the registered vehicles that feed every dropdown).

> **Vehicle registry:** seeded with the recurring owned trucks (`TN88K6979`, `AP26TF4797`, `AP26TF4877`);
> add or remove vehicles under Settings → Vehicle Registry and every dropdown updates automatically.

## Excel exports (exactly three)
1. **Full Trip Register** — `GET /api/export/trips?fy=` → `SMT TRIP 2026-27.xlsx`, 12 sheets APR→MAR, 34 columns with the original formulas.
2. **Driver Statement** — `GET /api/export/drivers?fy=` (or `&name=`) → one sheet per driver, mirroring `d.muniyasame` (Vehicle No, Party, Route, Vehicle Freight, D.Halting, Bata, Driver Expense, Advance, Balance, Final Amount total).
3. **Vehicle Service Register** — `GET /api/export/service-register?fy=` → repair ledger only (Vehicle No, Date, Repair/Type, Description, Amount). No trip details.

## Importing the existing workbooks → MongoDB
```bash
cd server
cp .env.example .env        # set MONGO_URI + JWT_SECRET
npm install
npm run seed                # admin user
npm run migrate -- "SMT TRIP 26-27.xlsx"            # imports every trip row (APR..MAR sheets)
npm run migrate -- "d.muniyasame (MAY-JUN26).xlsx" --driver   # optional: driver-statement file
npm run migrate -- "SMT TRIP 26-27.xlsx" --dry      # parse only, no writes
```
Re-running is safe — rows de-duplicate on (date, vehicle, party, vehicle freight). Historical
values, dates, balances and driver advances are preserved.

---

## Security
Helmet, global + login rate limiting, Zod validation, XSS sanitisation, NoSQL-injection prevention
(`express-mongo-sanitize`), secure httpOnly SameSite cookies, bcrypt (cost 12), role-based access,
audit logs, soft delete, env config, HTTPS-ready cookies, graceful error handling.

---

## Local development
```bash
# backend
cd server && cp .env.example .env && npm install && npm run seed && npm run dev   # :5000
# frontend
cd client && cp .env.example .env && npm install && npm run dev                   # :5173
```
Default login: **admin / Admin@12345** — change immediately in production.

### Real photo hero (optional)
The hero uses a lightweight vector port scene at `client/public/port.svg`. To use a real photo,
drop an optimized `client/public/port.webp` and change the one line in `client/src/components/Hero.tsx`
(`url('/port.svg')` → `url('/port.webp')`).

See **DEPLOYMENT.md** for Netlify/Vercel + Railway/Render + MongoDB Atlas.
