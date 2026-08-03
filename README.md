# SMT — Transport Management System

A production-ready web app that replaces the SMT lorry-trip Excel workbook while keeping the
same two-stage, one-row-per-trip workflow. Built for a small fleet (3 lorries, single admin,
optional staff).

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Framer Motion, GSAP, React Query,
  TanStack Table, Recharts. Deploys to **Netlify**.
- **Backend:** Node.js, Express, MongoDB Atlas (Mongoose), JWT httpOnly-cookie auth. Deploys to **Railway**.
- **Excel:** ExcelJS export — 12 monthly sheets (JAN–DEC) reproducing the original `SMT TRIP` layout.

---

## Workflow (matches the Excel process)

A trip lives in **one record** and is filled in two stages — it is **never duplicated**.

1. **Stage 1 — create as RUNNING:** Date, Vehicle No, Driver, Party, From, To, Container, Weight,
   Freight, Advance Received, Load Expense, Halting, Driver Advance.
2. **Stage 2 — edit the same record → COMPLETED:** Diesel Litres, Diesel Amount, AdBlue, Toll,
   Driver Bata, Vehicle Expense, Other Expense, Start/End KM, Final Payment, Remarks.

### Auto calculations
| Field | Formula |
|---|---|
| Total KM | `End KM − Start KM` |
| Mileage | `Total KM ÷ Diesel Litres` |
| Total Expense | `Diesel + Toll + Driver Bata + Vehicle Expense + Other Expense (+ AdBlue)` |
| Driver Balance | `Driver Bata + Vehicle Expense − Driver Advance` |
| Remaining Balance | `Freight + Halting − Advance − Total Expense` |
| Profit | `Freight + Halting − Total Expense` |

Dashboard **profit includes vehicle-repair costs** (repairs are subtracted fleet-wide).

---

## Features
- **Dashboard:** cards (Revenue, Expense, Profit, Pending Balance, Running, Completed), charts
  (Revenue vs Expense, Profit Trend, Expense Breakdown) and recent trips.
- **Smart trip form:** last-trip panel for the selected vehicle (previous diesel, mileage, freight,
  route), **Copy Previous Trip**, party & vehicle autocomplete, live calculation summary.
- **Search** by vehicle, driver, party, route, date and container.
- **Vehicle Repairs** page (Date, Vehicle, Type, Description, Amount, Remarks).
- **Excel export** — full-year workbook, 12 monthly sheets, running trips exported with the
  Stage-2 columns left blank; completed trips fill the same row.

---

## Security
Helmet, global + login rate limiting, Zod input validation, XSS sanitisation, NoSQL-injection
prevention (`express-mongo-sanitize`), secure httpOnly SameSite cookies, bcrypt password hashing
(cost 12), role-based access (admin/staff), audit logs, soft delete, environment-variable config,
HTTPS-ready cookies, and centralised graceful error handling.

---

## Project structure
```
smt/
├── client/                 # React + Vite frontend (Netlify)
│   ├── src/
│   │   ├── lib/            # api, auth, types, calc, format
│   │   ├── components/     # Layout, Highway bg, ui
│   │   └── pages/          # Login, Dashboard, Trips, TripForm, Repairs
│   ├── netlify.toml
│   └── .env.example
└── server/                 # Express API (Railway)
    ├── src/
    │   ├── models/        # User, Trip, Repair, AuditLog
    │   ├── middleware/    # auth, validate, sanitize, error
    │   ├── routes/        # auth, trips, repairs, dashboard, export
    │   ├── utils/         # calc, excel, token, audit, validators
    │   ├── seed.js
    │   └── index.js
    ├── railway.json
    └── .env.example
```

---

## Local development

### 1. Backend
```bash
cd server
cp .env.example .env        # set MONGO_URI + JWT_SECRET
npm install
npm run seed                # creates admin + sample trips
npm run dev                 # http://localhost:5000
```

### 2. Frontend
```bash
cd client
cp .env.example .env        # leave VITE_API_URL empty for local (Vite proxies /api)
npm install
npm run dev                 # http://localhost:5173
```

Default login (from `.env`): **admin / Admin@12345** — change immediately in production.

---

## API summary
| Method | Route | Notes |
|---|---|---|
| POST | `/api/auth/login` | Sets httpOnly cookie |
| POST | `/api/auth/logout` | Clears cookie |
| GET | `/api/auth/me` | Current user |
| POST | `/api/auth/users` | Create staff/admin (admin only) |
| GET | `/api/trips` | Search/filter/paginate (`q, vehicleNo, driver, party, route, container, status, from, to, page`) |
| GET | `/api/trips/last?vehicleNo=` | Smart panel + copy-previous |
| GET | `/api/trips/parties` · `/vehicles` | Autocomplete |
| POST | `/api/trips` | Stage 1 (RUNNING) |
| PUT | `/api/trips/:id` | Stage 2 / edit same record |
| PATCH | `/api/trips/:id/complete` | Mark COMPLETED |
| DELETE | `/api/trips/:id` | Soft delete (admin) |
| GET/POST/PUT/DELETE | `/api/repairs` | Vehicle repairs |
| GET | `/api/dashboard?year=` | Cards, charts, recent |
| GET | `/api/export/xlsx?year=` | Download workbook |

See **DEPLOYMENT.md** for Netlify + Railway + MongoDB Atlas setup.
