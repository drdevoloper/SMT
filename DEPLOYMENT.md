# Deployment Guide — Netlify (frontend) + Railway (backend) + MongoDB Atlas

## 1. MongoDB Atlas
1. Create a free **M0** cluster at https://cloud.mongodb.com.
2. **Database Access →** add a user (username + password).
3. **Network Access →** allow `0.0.0.0/0` (or Railway's egress IPs).
4. Copy the connection string, e.g.
   `mongodb+srv://user:pass@cluster0.xxxxx.mongodb.net/tms?retryWrites=true&w=majority`.

## 2. Backend on Railway
1. Push this repo to GitHub. In Railway, **New Project → Deploy from GitHub repo**.
2. Set **Root Directory** to `server`.
3. Railway auto-detects Node (Nixpacks). Start command is `npm start` (see `railway.json`).
4. Add **Variables**:
   ```
   NODE_ENV=production
   MONGO_URI=<your Atlas string>
   JWT_SECRET=<openssl rand -hex 32>
   JWT_EXPIRES_IN=7d
   COOKIE_NAME=tms_token
   CLIENT_ORIGIN=https://<your-site>.netlify.app
   ADMIN_NAME=Administrator
   ADMIN_USERNAME=admin
   ADMIN_PASSWORD=<strong password>
   ```
5. Deploy. Note the public URL, e.g. `https://tms-server-production.up.railway.app`.
6. **Seed the admin once** — Railway shell (or locally against Atlas):
   ```bash
   npm run seed
   ```

> Cookies are `Secure` + `SameSite=None` in production so the Netlify frontend and Railway
> backend (different domains) can share the session. Both run over HTTPS automatically.

## 3. Frontend on Netlify
1. **Add new site → Import from GitHub.**
2. Build settings (also in `client/netlify.toml`):
   - **Base directory:** `client`
   - **Build command:** `npm run build`
   - **Publish directory:** `client/dist`
3. **Environment variable:**
   ```
   VITE_API_URL=https://<your-railway-app>.up.railway.app
   ```
4. Deploy. The `netlify.toml` adds the SPA redirect and security headers.

## 3b. Upgrading an existing deployment (billing release)
No new environment variables are required. Before deploying:
1. **Back up Atlas** (Atlas → cluster → Backup → take snapshot, or `mongodump --uri "$MONGO_URI" --out backup-YYYYMMDD`).
2. Deploy the backend, then the frontend. New collections (`invoices`, `invoicepayments`,
   `companysettings`, `counters`) and new indexes are created automatically; existing
   collections (`trips`, `services`, `users`, `drivers`, `vehicles`, `auditlogs`) are not modified.
3. Optional, read-only check of earlier Excel imports: `node src/migrate.js "SMT TRIP 26-27.xlsx" --verify`.
4. Optional: refresh stored computed columns with the corrected formulas:
   `npm run recalc` (dry run) then `npm run recalc -- --apply`.
5. Log in → **Settings → Invoice details**: enter company, GSTIN/PAN, bank details, logo and
   the next bill number.

## 4. Final wiring
- Set Railway `CLIENT_ORIGIN` to the exact Netlify URL (comma-separate multiple origins).
- Redeploy the backend so CORS trusts the frontend.
- Log in with your seeded admin and **change the password**.

## Performance notes (Netlify Free / Lighthouse)
- Pages are lazy-loaded via dynamic `import()`; heavy libs (charts, table, motion) are split
  into separate chunks in `vite.config.ts`.
- No image assets are shipped — the highway/lorries are CSS + emoji, so there is nothing to
  convert to WebP/AVIF. If you add real images later, store them as WebP/AVIF under `client/src`.
- Tree-shaking and CSS minification are on by default in the Vite production build.

## Troubleshooting
- **401 after login:** `CLIENT_ORIGIN` must match the frontend origin exactly and `NODE_ENV`
  must be `production` (enables secure cross-site cookies).
- **CORS error:** add the frontend origin to `CLIENT_ORIGIN`.
- **Cannot connect to DB:** check Atlas Network Access and the `MONGO_URI` password encoding.

---

## v2 notes
- **Import historical data** after the backend + Atlas are connected (once):
  ```bash
  npm run migrate -- "SMT TRIP 26-27.xlsx"
  ```
  Run it locally against the production `MONGO_URI`, or from the Railway/Render shell.
- **Vercel** (frontend alternative to Netlify): Framework = Vite, Root = `client`,
  Build = `npm run build`, Output = `dist`, env `VITE_API_URL=<backend URL>`. Add a
  `client/vercel.json` SPA rewrite if deep links 404:
  ```json
  { "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
  ```
- **Render** (backend alternative to Railway): New Web Service → Root `server`,
  Build `npm install`, Start `npm start`, add the same env vars as the Railway list.
