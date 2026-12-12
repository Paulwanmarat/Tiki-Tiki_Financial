# Production Transition & Deployment Guide — Tiki-Tiki Financial

This guide covers both the **exact 8-Step Production Transition Sequence** for transferring live operations to the successor team (`ferreranthonyjose@gmail.com`) and routine day-to-day deployments thereafter.

---

## PART A — 8-Step Prioritized Production Transition Sequence

Execute in this **exact order** to guarantee zero data loss, zero security exposure, and uninterrupted ownership transition:

### Step 1: Database Backup (MANDATORY FIRST STEP)
Before deploying backend changes or migrating ownership, capture **both** a logical dump and a Neon point-in-time branch snapshot:
```bash
# 1. Full custom-format backup using direct unpooled URI (never commit .dump files!)
pg_dump "$DATABASE_URL_UNPOOLED" -F c -f "spr_pre_takeover_$(date +%Y%m%d_%H%M).dump"

# 2. Verify archive integrity without touching production
pg_restore --list "spr_pre_takeover_YYYYMMDD_HHMM.dump" | head -n 30

# 3. Create instant snapshot in Neon Console -> Branches -> Create Branch ("pre-takeover-snapshot")
```

### Step 2: Verify Local Security Fixes & Builds
Run offline checks on the clean handover code (`Tiki-Tiki_Financial_FINAL_HANDOVER.zip` or clean Git repo):
```bash
npm --prefix server run build
npm run typecheck
npm test
# Confirm all 83/83 security, RBAC, finance, sync, and ownership-migration tests pass
```
Push clean commits to your target GitHub repository (`main`).

### Step 3: Deploy Backend (`Render`)
Set up or update your Render Web Service (`rootDir: server`, `render.yaml`):
1. Ensure Render Environment Variables include:
   - `NODE_ENV=production`
   - `ALLOW_DEMO_LOGIN=false` (backend also enforces fail-closed in production)
   - `DATABASE_URL` (your Neon pooled URL)
   - `JWT_SECRET` (new 64+ hex secret if transitioning immediately, or rotate in Step 7)
   - `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
   - `OWNER_EMAIL=paulwanmarat@gmail.com` **briefly during initial boot** OR wait until Step 7 to run `transfer-ownership` BEFORE switching `OWNER_EMAIL=ferreranthonyjose@gmail.com`!
     - *Best Practice:* Leave `OWNER_EMAIL` unset during initial boot of the patched backend (relying cleanly on existing DB `role = 'owner'`), deploy so the patched `initDb()` (without legacy wipes) and `POST /api/tryland/:id/verify` `requireAdmin` fix go live immediately!
   - `FRONTEND_URL`, `BACKEND_URL`, `ALLOWED_ORIGINS`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `CLOUDINARY_URL`
2. Trigger deploy and wait for Render logs:
   ```text
   Database initialized successfully
   Server is running on port 3000
   ```
3. Verify `/health` (`HTTP 200`), `/` (`HTTP 200`), `/api/impact/stats`, `/api/donate`, and `/api/auth/google/config` (`demoLoginEnabled: false`).

### Step 4: Deploy Frontend Website & Web App (`Expo EAS Hosting` / Static)
1. Configure root `.env`:
   - `EXPO_PUBLIC_API_URL=https://<your-render-backend>.onrender.com`
   - `EXPO_PUBLIC_GOOGLE_CLIENT_ID=<your-web-client-id>`
   - `EXPO_PUBLIC_OWNER_EMAIL=ferreranthonyjose@gmail.com`
   - `EXPO_PUBLIC_ALLOW_DEMO_LOGIN=false`
2. Verify Expo account (`npx eas whoami`). If deploying under Anthony's fresh Expo account, clear `extra.eas.projectId` in `app.json` and run `npx eas init` first!
3. Build & deploy (`expo export -p web` + `inject-title.js` + `eas deploy --prod`):
   ```bash
   npm run deploy
   ```
4. Verify `/`, `/login`, `/app`, `/donate`, and `/impact` return HTTP `200`.

### Step 5: Authentication Verification
Test live in browser (with `Ctrl+Shift+R` cache clear):
1. Verify **Quick Demo Sign-In** button does **NOT** render on `/login` and `POST /api/auth/google` with `{ isDevDemo: true }` returns **HTTP `403`**.
2. Sign in with an existing email/password account (including mixed-case input like `FerrerAnthonyJose@Gmail.com`) and verify JWT login works.
3. Test **Continue with Google** OAuth flow (`/api/auth/google` -> Google consent -> `/auth-callback`).
4. Confirm editing profile username or avatar keeps `user.role` intact (`GET /api/profile` & `PUT /api/profile`).

### Step 6: Database Integrity Verification
Run a read-only SQL check comparing table counts against your pre-transition snapshot (`Step 1`):
```sql
SELECT
  (SELECT COUNT(*) FROM users) AS users,
  (SELECT COUNT(*) FROM transactions) AS transactions,
  (SELECT COUNT(*) FROM goals) AS goals,
  (SELECT COUNT(*) FROM donate_campaigns) AS donate_campaigns,
  (SELECT COUNT(*) FROM donations) AS donations,
  (SELECT COUNT(*) FROM tryland_requests) AS tryland_requests,
  (SELECT COUNT(*) FROM tryland_sponsorships) AS tryland_sponsorships,
  (SELECT COUNT(*) FROM projects) AS projects,
  (SELECT COUNT(*) FROM marketplace_listings) AS marketplace_listings;
```
Confirm **0 lost users** and **0 lost transactions/campaigns/goals**.

### Step 7: Execute Ownership Cutover & Verify Owner Permissions
1. Run the audited CLI transfer (from local workspace with `server/.env` pointing to target `DATABASE_URL`):
   ```bash
   npm --prefix server run transfer-ownership -- --from=paulwanmarat@gmail.com --to=ferreranthonyjose@gmail.com --retire-role=user
   # Review dry-run output, then execute:
   npm --prefix server run transfer-ownership -- --from=paulwanmarat@gmail.com --to=ferreranthonyjose@gmail.com --retire-role=user --confirm
   ```
2. Immediately on Render Dashboard -> Environment:
   - Set `OWNER_EMAIL=ferreranthonyjose@gmail.com`.
   - Generate and set a brand-new `JWT_SECRET` (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   - Rotate `GEMINI_API_KEY`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `CLOUDINARY_URL` if moving external accounts cleanly, then redeploy Render.
3. **Verify Owner Privileges:**
   - Anthony (`ferreranthonyjose@gmail.com`) signs in -> visits `/admin/payments` -> **Manage Admins** tab -> confirms `👑 Root Owner (ferreranthonyjose@gmail.com)` and sees `OWNERSHIP_TRANSFERRED` in Security Audit Logs.
   - Regular student test account attempting `POST /api/tryland/:id/verify` or `/api/admin/*` receives **HTTP `403 Forbidden`**.
   - Retired account (`paulwanmarat@gmail.com`) shows `USER` role and receives **HTTP `403`** on `assign-role`.
   - Revoke outgoing developer's access on GitHub, Expo, Render, Neon, Google Cloud, Resend, and Cloudinary.

### Step 8: Full Application End-to-End Smoke Test
1. Create/edit/delete a test transaction & goal; verify live recalculation across Dashboard and Sidebar.
2. Test AI Fin-Advisor (`/app/assistant`) and Menu OCR (`/scanner`).
3. Browse **TRYLAND / RK**, **SPR Donate**, **Projects**, and **Marketplace**.
4. Test PromptPay slip modal + Admin payment review (`/admin/payments`).

---

## PART B — Confirmed Current vs. Successor Clean Configuration

### Currently Active Infrastructure (Pre-Transfer Developer Accounts)
- **GitHub Origin:** `https://github.com/Paulwanmarat/Tiki-Tiki_Financial.git`
- **Render Backend:** `spr-app-backend` -> `https://tiki-tiki-financial.onrender.com`
- **Neon PostgreSQL:** Project `long-waterfall-97636491`, branch `production` (`.neon`)
- **Expo EAS Hosting:** Project ID `5c0b056a-583f-49a7-8b50-bbf240d3c1c3` (`app.json`) -> `https://spr-app.expo.app`
- **Mobile Builds (`eas.json`):** `development`, `preview`, `production` (`com.spr.sprapp`)

### Successor Independent Clean Setup Notes
- **Staging Setup Recommendation:** Currently there is no staging backend (`render.yaml` declares production only). Creating a `staging` branch in Neon + a secondary Render service with `APP_ENV=staging` allows safe testing before pushing to `main`.
- **Custom Domain & Mobile Builds:** For Android/iOS distribution (`npx eas build --platform android --profile production` / `ios`), verify you are signed in to Anthony's Expo organization (`npx eas whoami`) and have `EXPO_PUBLIC_API_URL` pointed to your HTTPS backend before building.

---

## PART C — Rollback Procedures

- **Code Rollback:** `git revert <commit-sha> && git push origin main`
- **Render Rollback:** Render Dashboard -> `spr-app-backend` -> **Events** -> click **Rollback to this deploy** on the previous healthy build.
- **EAS Hosting Rollback:** Visit your EAS project Dashboard -> **Hosting -> Deployments** -> promote the previous deployment (or run `npx eas deploy:rollback`).
- **Database Rollback:** Restore only to a Neon recovery branch first via `pg_restore --no-owner --clean --if-exists -d "$RECOVERY_DB_URL" spr_pre_takeover_YYYYMMDD_HHMM.dump`, verify data, then swap `DATABASE_URL` or promote the recovery branch in Neon Console.
