# Final Security & Ownership Transfer Review — Tiki-Tiki Financial

**Review Type:** Independent Pre-Handover Security, Database, & Migration Audit (Review-Only)  
**Target Recipient:** Anthony Jose Ferrer (`ferreranthonyjose@gmail.com`) & Next Student Development Team  
**Review Date:** 2026-12-07  
**Overall Cutover Verdict:** **NO-GO for Immediate Production Transfer** (Code fixes & ZIP packaging verified clean for codebase inspection, **but 4 unresolved security/consistency defects and un-deployed local patches must be addressed before transferring live production ownership**).

---

## 1. Confirmed Findings (Verified Directly in Source & Git Diff)

Comparing the working tree against `HEAD` (`dc05379`) confirms the following security improvements were implemented locally:

1. **Google Demo Login Arbitrary Email Impersonation Blocked (`server/routes/auth.ts:896-911`):**
   - `isDevDemo` now rejects `demoEmail` values outside `{'student.google@gmail.com', 'demo.student@gmail.com'}` and blocks `OWNER_EMAIL` impersonation with HTTP `403`.
   - Respects `ALLOW_DEMO_LOGIN === 'false'`.
   - *Gap noted below:* Defaults to **enabled** in production when `ALLOW_DEMO_LOGIN` is unset, and changes are not yet deployed to Render.

2. **Destructive Startup Wipe Removed from `initDb()` (`server/services/db.ts:380-418`):**
   - Unconditional startup `DELETE FROM donations;`, `DELETE FROM donate_campaigns;`, `UPDATE tryland_requests SET amount_funded = 0 ...;`, `DELETE FROM tryland_sponsorships WHERE amount = 300;`, and `UPDATE users SET email_verified = true` were removed.
   - `seedCampaigns(client)` now runs only when `donate_campaigns` has `0` rows (`campCount === 0`) and safely falls back to `'system_organizer'` (`users` row inserted idempotently on line 381) instead of nonexistent `'phanyawat_wt'`.

3. **Wildcard `admin@` Prefix Privilege Escalation Removed (`server/routes/auth.ts:138-143`, `src/utils/roles.ts:26-31`):**
   - `.startsWith('admin@')` was removed from `isUserAdmin` across backend and all 11 frontend UI screens (`src/app/admin/payments.tsx`, `src/components/navigation/DesktopSidebar.tsx`, `src/app/app/(tabs)/more.tsx`, `donate/*`, `marketplace/*`, `projects/*`, `rk/index.tsx`).
   - Verified by newly added regression test in `server/tests/admin-roles.test.mjs:275-279` (`admin@attacker.com` returns `false`).

4. **Unauthenticated Email Verification Bypass Patched on Backend (`server/routes/auth.ts:348-457`):**
   - `POST /api/auth/instant-verify` and `POST /api/auth/resend-verification` no longer accept unauthenticated `req.body.email`; both now strictly require a valid Bearer JWT (`req.user.id`).
   - `/resend-verification` now returns `email_verified: autoVerified` instead of unconditionally returning `true`.

5. **Parameterized Owner SQL & Configurable `OWNER_EMAIL` / `BACKEND_URL`:**
   - `server/routes/adminUsers.ts:18-53` replaced string-interpolated `'${OWNER_EMAIL}'` SQL fragments with parameterized `$1` bindings.
   - `server/services/email.ts:15` reads `process.env.BACKEND_URL || process.env.PUBLIC_API_URL` before falling back to Render.
   - `server/index.ts:26-31` resolves `server/.env` reliably regardless of working directory.
   - `.gitignore` preserves `!.env.example` and `!server/.env.example` while ignoring `.env`, `server/.env`, `*.db`, `*.sqlite`, and handover ZIP artifacts.
   - Exposed HS256 JWT literal in `server/test-feedback.js` and hardcoded personal email/password in `server/test-register.js` / `server/test-email-diagnostic.js` / `server/test-ai-leak.js` / `server/test-public-api.ts` were removed/guarded.

---

## 2. Security Issues & Consistency Bugs Still Unresolved

Independent source inspection identified **6 unresolved issues** (none edited during this review-only pass):

### Critical / High Priority (Must Fix Before Production Cutover)
1. **HIGH — Missing Admin Authorization on `POST /api/tryland/:id/verify` (`server/routes/tryland.ts:464-499`):**
   - `router.post('/:id/verify', requireAuth, ...)` verifies only `req.user?.id` and `reqData.user_id !== userId` (anti-self-approval). It **does NOT check `requireAdmin` or `isUserAdmin(...)`**.
   - **Impact:** Any regular student account (`role: 'user'`) can approve or reject another student's pending RK / TRYLAND bill request (`status = 'open'` / `'rejected'`). Two collaborating students could approve each other's requests without faculty/admin review.
2. **HIGH — Production Security Fixes Are Not Deployed Yet (`origin/main` vs Local Workspace):**
   - Live production Render (`https://tiki-tiki-financial.onrender.com`) currently runs commit `dc05379` (pre-audit code). That means **live production currently still has**: (a) unpatched arbitrary-email `isDevDemo` owner/user takeover, (b) wildcard `admin@` auto-admin, and (c) `initDb()` `DELETE FROM donations; DELETE FROM donate_campaigns;` on restart.
3. **HIGH — `ALLOW_DEMO_LOGIN` Defaults to Active in Production (`server/routes/auth.ts:897`, `src/app/(auth)/login.tsx:245`, `src/components/GoogleSignInButton.tsx:134`):**
   - Backend checks `if (process.env.ALLOW_DEMO_LOGIN === 'false')`, leaving sandbox login (`student.google@gmail.com`) **enabled in production whenever unset**, and `login.tsx` / `GoogleSignInButton.tsx` expose a live 1-click Demo button allowing anyone on the internet into the shared `student.google@gmail.com` account.

### Medium Priority (Should Fix Before / During Handover)
4. **MEDIUM — `GET/PUT /api/profile` Drops `user.role`, Breaking Frontend Admin UI (`server/routes/profile.ts:31,77,85,140,158` & `src/context/AuthContext.tsx:105`):**
   - Updating a username or uploading an avatar calls `refreshUserProfile()` -> `GET /api/profile` -> `setUser(data.user)`. Because `profile.ts` queries omit `"role"`, `user.role` becomes `undefined` in React state, making Owner/Admin navigation disappear until full browser refresh (unless `admin@spr.app` or `EXPO_PUBLIC_OWNER_EMAIL` matches).
5. **MEDIUM — Silent Legacy Owner Fallback & `transfer-ownership.ts` Order-of-Operations Hazard (`server/routes/auth.ts:133`, `server/services/db.ts:298`, `server/scripts/transfer-ownership.ts:42,70`):**
   - Both `auth.ts` and `db.ts` fall back to `'paulwanmarat@gmail.com'` when `process.env.OWNER_EMAIL` is unset. If the successor ever boots a restored DB with an incomplete `.env`, `paulwanmarat@gmail.com` is automatically re-promoted to `'owner'`.
   - `transfer-ownership.ts` line 70 calls `initDb()` before `BEGIN` (mutating `OWNER_EMAIL` prior to transaction), and line 42 sets `fromEmail = process.env.OWNER_EMAIL || 'paulwanmarat@gmail.com'`. If an operator sets `OWNER_EMAIL=ferreranthonyjose@gmail.com` *before* running `transfer-ownership --to=ferreranthonyjose@gmail.com --confirm` (without `--from=paulwanmarat@gmail.com`), the script errors out (`--to email matches --from email`).
   - Also `server/routes/auth.ts:189` checks `email.trim().toLowerCase() === OWNER_EMAIL` (forgetting `.toLowerCase()` on `OWNER_EMAIL`), and `server/routes/auth.ts:171,245,506` performs case-sensitive `WHERE email = $1` checks rather than `LOWER(email) = LOWER($1)`.
6. **MEDIUM — Client Verification Fallback & Unchecked JWT Revocation (`src/app/verify-email.tsx:64-73`, `server/routes/auth.ts:21-42`):**
   - `handleInstantVerify` in `verify-email.tsx` calls `markEmailVerified()` and routes to `/app` even when `/api/auth/instant-verify` returns HTTP `401`/`500` or fails over network.
   - `requireAuth` validates JWT signature only; rotated roles (`owner` -> `user`) remain cached inside previously issued 7-day JWTs until `JWT_SECRET` is rotated or tokens expire (`requireAdmin` and `requireOwner` DO correctly re-query PostgreSQL `SELECT role, email FROM users WHERE id = $1`).
   - Legacy `'admin@spr.app'` email bypass remains in `isUserAdmin`; verify whether `admin@spr.app` is reserved/owned in production DB or remove once DB `'admin'` role is exclusively used.
   - Historical Git commits in `Paulwanmarat/Tiki-Tiki_Financial` still hold old `server/test-feedback.js` (historical signed JWT) and `Survey.csv`, requiring `JWT_SECRET` rotation or publishing from clean history.
   - `npm run lint` (`expo lint`) reports 225 pre-existing React Compiler / React Hooks / unescaped-entity issues across older UI components (`0` errors in new `src/utils/roles.ts`).

---

## 3. Ownership Migration Script Safety Assessment (`server/scripts/transfer-ownership.ts`)

| Safety Criterion | Status | Verified Details |
|---|---|---|
| Requires existing legitimate recipient | **PASS** | `SELECT ... FROM users WHERE LOWER(email) = $1 FOR UPDATE` aborts with error and rolls back if recipient is not registered. |
| Validates recipient email | **PASS** | Regex validation rejects malformed emails (`--to=invalid-email` verified exit `1`) and rejects self-transfer (`--to` === `--from` verified exit `1`). |
| Preserves existing users & transactions | **PASS** | Only updates `role` / `email_verified` on `users` and appends one `OWNERSHIP_TRANSFERRED` row to `admin_audit_logs`; zero `DELETE` statements. |
| Atomic transaction & error rollback | **PASS** | Wraps updates in `BEGIN ... COMMIT` with `ROLLBACK` in `catch` (verified with offline 3/3 mocked DB transaction tests). |
| Cannot be triggered by unauthorized user | **PASS** | Offline CLI script only (`server/dist/scripts/transfer-ownership.js`), not mounted on Express HTTP routes. |
| Requires explicit `--confirm` | **PASS** | Dry-run test without `--confirm` aborted cleanly with exit `1`. |
| **Operational Caveat** | **CAUTION** | Must run **before** updating `OWNER_EMAIL` to `ferreranthonyjose@gmail.com` in `server/.env` (or pass `--from=paulwanmarat@gmail.com` explicitly), and `OWNER_EMAIL` on Render **must** be updated before Render restarts so `initDb()` does not re-promote the previous email. |

---

## 4. Database Safety & Backup / Restoration Assessment (`server/services/db.ts`)

- **Startup Deletion Check:** Safe locally — all unconditional `DELETE FROM donations`, `DELETE FROM donate_campaigns`, and sponsorship reset queries were removed (`server/services/db.ts:392-393`).
- **Idempotency & Fresh DB Boot:** Safe — tables/indexes use `IF NOT EXISTS`, column migrations use `ADD COLUMN IF NOT EXISTS`, constraint replacement uses `DROP CONSTRAINT IF EXISTS`, `'system_organizer'` is inserted `ON CONFLICT (id) DO NOTHING`, and all 4 seeders (`seedProjects`, `seedTrylandRequests`, `seedTreeInitiatives`, `seedCampaigns`) check `COUNT(*) === 0` before inserting and satisfy foreign keys cleanly on an empty database.
- **Note on Line 723 (`seedTrylandRequests`):** Dead fallback `'student_seed_user'` cannot violate FK while `'system_organizer'` exists in `users`, though explicitly falling back to `'system_organizer'` is recommended in a future polish pass.

### Recommended Backup & Restoration Procedure (Run Before Any Production Migration)
```bash
# 1. Export full custom-format backup from Neon using DATABASE_URL_UNPOOLED (non-pooled direct connection)
pg_dump "$DATABASE_URL_UNPOOLED" -F c -f "spr_pre_handover_$(date +%Y%m%d_%H%M).dump"

# 2. Verify backup archive readability without modifying production
pg_restore --list "spr_pre_handover_YYYYMMDD_HHMM.dump" | head -n 30

# 3. Also create an instant Neon Branch snapshot in Neon Console -> Branches -> Create Branch ("pre-handover-backup")

# 4. Restore ONLY to an isolated staging/recovery database (NEVER run --clean against live production without review):
pg_restore --no-owner --clean --if-exists -d "$TARGET_RESTORE_DATABASE_URL" "spr_pre_handover_YYYYMMDD_HHMM.dump"
```

---

## 5. Production Deployment Readiness & Execution Order

- **Staging Environment Check:** **NONE CONFIGURED.** `render.yaml` declares a single production web service (`spr-app-backend`, `NODE_ENV: production`), `.neon` points to `branch: production`, and `eas.json` defines mobile build profiles (`development`, `preview`, `production`) without a separate staging backend URL. *(Recommendation: create a Neon `staging` branch + secondary Render free/staging web service before migrating live users.)*
- **Components Requiring Deployment (Workspace Changes Not Yet Live):**
  1. **Render Backend (`server/`):** Security fixes in `server/routes/auth.ts`, `adminUsers.ts`, `services/db.ts`, `services/email.ts`, `index.ts`, plus `server/scripts/transfer-ownership.ts`.
  2. **Expo EAS Hosting (`src/`):** Centralized UI role checks (`src/utils/roles.ts` across 11 screens) + dynamic Owner email display in `src/app/admin/payments.tsx`.
  3. **External Platform Reconfiguration:** Render env vars (`OWNER_EMAIL`, `ALLOW_DEMO_LOGIN`, `BACKEND_URL`, rotated `JWT_SECRET` & API keys), Google Cloud OAuth origins/redirect URIs (only if URLs change), Neon DB access/dump.
- **Required Deployment Order:**
  1. Resolve the 2–3 remaining security/role bugs (`tryland.ts` `requireAdmin` on `/:id/verify`, `profile.ts` returning `role`, removing legacy hardcoded `paulwanmarat@gmail.com` fallback or requiring `OWNER_EMAIL`, and `verify-email.tsx` fallback).
  2. Create Neon DB backup (`pg_dump` + Neon branch snapshot).
  3. Deploy updated backend to Render first (`ALLOW_DEMO_LOGIN=false`, `OWNER_EMAIL=paulwanmarat@gmail.com` initially so service boots cleanly).
  4. Verify `ferreranthonyjose@gmail.com` has an account in `users`, run `transfer-ownership --to=ferreranthonyjose@gmail.com --from=paulwanmarat@gmail.com --confirm`, immediately set `OWNER_EMAIL=ferreranthonyjose@gmail.com` + new `JWT_SECRET` on Render, and redeploy Render.
  5. Update `.env` (`EXPO_PUBLIC_API_URL`, optional `EXPO_PUBLIC_OWNER_EMAIL=ferreranthonyjose@gmail.com`) and run `npm run deploy` (`expo export -p web && node scripts/inject-title.js && eas deploy --prod`).

---

## 6. GitHub Handover Readiness

- **Source & Docs Present:** All 8 documentation guides (`README.md`, `HANDOVER.md`, `SETUP_GUIDE.md`, `ENVIRONMENT_VARIABLES.md`, `DEPLOYMENT_GUIDE.md`, `OWNERSHIP_MIGRATION.md`, `MAINTENANCE_GUIDE.md`, `HANDOVER_CHECKLIST.md`) and sanitized templates (`.env.example`, `server/.env.example`) exist and `.gitignore` excludes `.env`, `server/.env`, `*.db`, and handover ZIPs.
- **Uncommitted Changes:** All handover fixes currently sit in the local workspace (`git status` shows modified & untracked handover files—not yet committed or pushed).
- **Important Git History Warning:** Existing Git commit history on `Paulwanmarat/Tiki-Tiki_Financial` still contains old revisions of `server/test-feedback.js` (with an older HS256 JWT) and `Survey.csv`. **Either** rotate `JWT_SECRET` on handover if transferring the existing GitHub repository, **or** initialize a fresh Git repository from `Tiki-Tiki_Financial_HANDOVER.zip` so zero legacy commit history transfers.

---

## 7. Final ZIP Verification Results (`Tiki-Tiki_Financial_HANDOVER.zip`)

Verified directly against [`d:\Tiki-Hackathon\Tiki-Tiki_Financial_HANDOVER.zip`](file:///d:/Tiki-Hackathon/Tiki-Tiki_Financial_HANDOVER.zip) (`4,210,240 bytes`) by CRC check, full extraction, file-list inspection, and regex secret scanning:

- **CRC Structural Integrity (`zipfile.testzip()`):** **PASS** (`0` corrupt entries across all `194` entries).
- **Cross-Platform Paths:** **PASS** (`0` backslashes, `0` Windows drive letters/absolute paths; root directory `Tiki-Tiki_Financial/`).
- **Required Source, Assets, Docs, Tests & Templates:** **PASS** (`0` missing required files—includes all frontend `src/`, `WebLanding.tsx`, `server/`, `server/scripts/transfer-ownership.ts`, `scripts/inject-title.js`, `assets/images/payment-qr.jpg`, `src/constants/surveyData.json`, `.env.example`, `server/.env.example`, all 7+ handover guides, and all offline `.test.mjs` suites).
- **Forbidden Files Check (`.env`, `server/.env`, `.neon`, `*.db`, `Survey.csv`, `parse_survey_debug.js`, `node_modules/`, `dist/`, `.expo/`, `.git/`, `scratch/`, `scripts/reset-project.js`, `server/test-*.js/ts`):** **PASS** (`0` forbidden entries found).
- **Secret Regex Scan (`AIza...`, `GOCSPX-...`, `re_...`, `npg_...`, HS256 JWTs, GitHub PATs):** **PASS** (`0` secrets detected inside any extracted file).
- **Email Literals Audit Inside ZIP:** Only test fixtures (`@example.com`, `@uni.edu`, etc.), Resend default `onboarding@resend.dev`, system placeholders (`guest@spr.app`, `system@spr.app`, `admin@spr.app`), demo sandbox accounts (`student.google@gmail.com`, `demo.student@gmail.com`), and documented handover contacts (`paulwanmarat@gmail.com`, `ferreranthonyjose@gmail.com`) exist—zero unintended user emails.
- *(Note: `Tiki-Tiki_Financial_HANDOVER.zip` currently reflects pre-review local source files and does not include this `FINAL_SECURITY_REVIEW.md` or fixes for the 6 unresolved items in Section 2 yet.)*

---

## 8. Exact Remaining Actions & Final GO / NO-GO Decision

### Verdict: **NO-GO for Immediate Production Transfer — Fix Blockers & Deploy First**

Before transferring production ownership to **Anthony Jose Ferrer (`ferreranthonyjose@gmail.com`)**, complete these exact steps in order:

1. **[Code Fix Needed Before Deploy]** Add `requireAdmin` to `POST /api/tryland/:id/verify` (`server/routes/tryland.ts:464`).
2. **[Code Fix Needed Before Deploy]** Include `role` in `GET /api/profile`, `PUT /api/profile`, `POST /api/profile/avatar`, `DELETE /api/profile/avatar` (`server/routes/profile.ts`) so `refreshUserProfile()` preserves Admin/Owner state in the UI.
3. **[Code Fix Needed Before Deploy]** Fix case-insensitive email handling (`WHERE LOWER(email) = LOWER($1)` and `OWNER_EMAIL.toLowerCase()` in `server/routes/auth.ts`), remove client-side silent verification bypass fallback in `src/app/verify-email.tsx:66-72`, fix `transfer-ownership.ts` avoiding `initDb()` mutation before `BEGIN`, and remove hardcoded `'paulwanmarat@gmail.com'` auto-owner fallback in production once `OWNER_EMAIL` is required/set.
4. **[Security Config]** Set `ALLOW_DEMO_LOGIN=false` on Render (and optionally hide/guard the Quick Demo button in production builds), verify whether `admin@spr.app` should remain hardcoded, rebuild `Tiki-Tiki_Financial_HANDOVER.zip`, and commit/push clean code.
5. **[Production Pre-Cutover]** Take a `pg_dump` backup + Neon branch snapshot -> deploy backend to Render -> deploy frontend to EAS Hosting.
6. **[Ownership Cutover]** Verify `ferreranthonyjose@gmail.com` is registered -> run `npm --prefix server run transfer-ownership -- --to=ferreranthonyjose@gmail.com --from=paulwanmarat@gmail.com --confirm` -> set `OWNER_EMAIL=ferreranthonyjose@gmail.com` on Render -> rotate `JWT_SECRET` and all external keys (`DATABASE_URL` password, `GEMINI_API_KEY`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `CLOUDINARY_URL`) -> invite Anthony & revoke outgoing owner access across GitHub, Render, Neon, Expo, Google Cloud, Resend, and Cloudinary.
