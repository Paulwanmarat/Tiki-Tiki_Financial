# Ownership Migration & External Infrastructure Handover Guide

**Retiring Original Developer:** Phanyawat Wanmarat (`paulwanmarat@gmail.com`)  
**Designated Successor & New Owner:** Anthony Jose Ferrer (`ferreranthonyjose@gmail.com`) & Next Student Development Team

> **HONEST ACCOUNT STATUS NOTE:** Source code, RBAC hardening, and migration tooling have been completed locally. **No live production database rows, Render deployments, Expo hosting projects, DNS records, or external cloud accounts were altered automatically**, because third-party cloud dashboards require direct account-owner authentication. Follow this runbook together during cutover.

---

## 1. Post-Remediation Ownership & Role Architecture

### Role Hierarchy
| Role | Database Value | Privileges & Guard Middleware |
|---|---|---|
| **Root Owner** | `'owner'` (and/or normalized match with `process.env.OWNER_EMAIL`) | Full Admin powers **plus** promoting/revoking Admins (`POST /api/admin/users/assign-role`) and reading security audit logs (`GET /api/admin/users/audit-logs`) via `requireOwner` (`server/routes/auth.ts`). |
| **Administrator** | `'admin'` | Verifying/rejecting PromptPay payment slips (`/api/admin/payments/:type/:id/verify`), moderating RK/TRYLAND bill requests (`/api/tryland/:id/verify`), creating/removing SPR Donate campaigns & Projects via `requireAdmin`. |
| **Student / User** | `'user'` | Personal transactions, goals, simulator, AI chat, menu/slip OCR, marketplace listings, donating/sponsoring causes, and submitting own bill requests. |

### Zero Legacy Developer Operational Dependencies in Code
1. **`server/routes/auth.ts`:**
   - `OWNER_EMAIL` reads strictly from `process.env.OWNER_EMAIL` (empty string fallback if unset — **never** silently promotes `paulwanmarat@gmail.com` or any hardcoded email).
   - `isUserAdmin(user)` strictly checks `isUserOwner(user) || user.role === 'admin'`. All hardcoded email bypasses (`admin@spr.app`, `.startsWith('admin@')`, legacy owner literals) are removed.
2. **`server/services/db.ts`:**
   - `initDb()` promotes `LOWER(email) = $1` **only** when `process.env.OWNER_EMAIL` is explicitly configured; if unset, DB `role = 'owner'` records remain authoritative.
3. **`server/routes/adminUsers.ts`:**
   - All queries parameterize `getConfiguredOwnerEmail()` via `$1` bindings and protect any `role = 'owner'` row from accidental downgrade via HTTP.
4. **`src/utils/roles.ts`:**
   - UI visibility uses server-returned `user.role` (`'owner' | 'admin' | 'user'`) and optional `process.env.EXPO_PUBLIC_OWNER_EMAIL` (configured cleanly to `ferreranthonyjose@gmail.com` in `.env.example`).

---

## 2. Verified Current Production Account State (Read-Only Check)

Read-only inspection of the active PostgreSQL database confirmed the following state prior to cutover (**zero user accounts or financial rows deleted**):
- **Total Existing Records:** `109` users, `96` transactions, `6` savings goals, `1` donate campaign (`camp_thinkpad_t14_x1_carbon_aura`), `1` TRYLAND bill request, `4` STEM projects, `13` marketplace listings, `1` audit log entry.
- **Successor Account Status (`ferreranthonyjose@gmail.com`):**
  - Already registered (`id: 98889d1e-37b0-43da-97a2-17686a42854e`, username `AnthonyJoseFerrer`)
  - Already email-verified (`email_verified: true`, Google OAuth linked)
  - Already holds **`role: 'admin'`** (appointed via audit log `log_mw92coiiavij8`)
- **Outgoing Developer Account (`paulwanmarat@gmail.com`):**
  - Currently holds `role: 'owner'` (`id: b9a98c32-064d-4edc-9998-1ebc904f8e7d`, username `PhanyawatWt`).

> **CRITICAL SEQUENCE WARNING:** Live production Render currently runs commit `dc05379`, whose startup code still sets `paulwanmarat@gmail.com` back to `'owner'` and runs legacy startup resets. **Deploy the remediated backend first (and take a backup first) BEFORE running the ownership transfer CLI on production!** See [`DEPLOYMENT_GUIDE.md`](DEPLOYMENT_GUIDE.md).

---

## 3. Database Ownership Transfer Procedure (`server/scripts/transfer-ownership.ts`)

Run this **after** taking a `pg_dump` backup and deploying the remediated backend (Step 7 in [`DEPLOYMENT_GUIDE.md`](DEPLOYMENT_GUIDE.md)):

```bash
# 1. Build latest server TypeScript into server/dist/
npm --prefix server run build

# 2. Preview migration operations cleanly (Safe Dry-Run — zero database changes)
npm --prefix server run transfer-ownership -- --from=paulwanmarat@gmail.com --to=ferreranthonyjose@gmail.com

# 3. Execute atomic PostgreSQL transaction preserving ALL users, transactions, goals, donations & history
npm --prefix server run transfer-ownership -- --from=paulwanmarat@gmail.com --to=ferreranthonyjose@gmail.com --retire-role=user --confirm
```

What the transaction safely performs:
1. Locks and verifies both `ferreranthonyjose@gmail.com` (`--to`) and `paulwanmarat@gmail.com` (`--from`) inside `BEGIN ... COMMIT`.
2. Sets `role = 'owner', email_verified = true` on `ferreranthonyjose@gmail.com`.
3. Sets `role = 'user'` (or `'admin'` if `--retire-role=admin` temporarily requested) on `paulwanmarat@gmail.com` **without deleting their user row, authored records, or audit history**.
4. Appends an immutable `OWNERSHIP_TRANSFERRED` entry to `admin_audit_logs`.
5. Automatically runs `ROLLBACK` if any validation or DB error occurs.

After running the script:
1. Set `OWNER_EMAIL=ferreranthonyjose@gmail.com` on your production backend environment (Render).
2. Rotate `JWT_SECRET` on Render so all historical 7-day tokens expire immediately, then trigger a backend redeploy.
3. Update root `.env` `EXPO_PUBLIC_OWNER_EMAIL=ferreranthonyjose@gmail.com` and redeploy frontend (`npm run deploy`).

---

## 4. Complete Infrastructure Handover Matrix (9 Platforms)

For each external platform below, choose either **Direct Transfer / Invite** (if both accounts are present together) OR **Clean Replacement Setup** under Anthony's own accounts (`ferreranthonyjose@gmail.com`).

### 1) GitHub Repository
- **Current State:** `https://github.com/Paulwanmarat/Tiki-Tiki_Financial.git` (contains older commits with `Survey.csv` & an old pre-audit test script JWT).
- **Recommended Clean Setup (Zero Legacy History & Zero Developer Ties):**
  1. Anthony creates a fresh private repository under his own GitHub account/organization (e.g., `github.com/<anthony-or-school>/Tiki-Tiki_Financial`).
  2. Extract `Tiki-Tiki_Financial_FINAL_HANDOVER.zip` cleanly into a local folder.
  3. Push clean initial commit:
     ```bash
     cd Tiki-Tiki_Financial
     git init
     git add .
     git commit -m "chore(init): clean successor baseline for Tiki-Tiki Financial"
     git branch -M main
     git remote add origin https://github.com/<NEW_ORG_OR_USER>/Tiki-Tiki_Financial.git
     git push -u origin main
     ```
- **Alternative (Direct Transfer):** Original owner goes to GitHub -> **Settings -> Danger Zone -> Transfer ownership** -> enter successor username/org. If transferring existing repo history, **rotate `JWT_SECRET` immediately**!

### 2) Expo / EAS (`expo.dev`)
- **Current State:** Linked to original owner's Expo account (`paul.pywt` / `projectId: 5c0b056a-583f-49a7-8b50-bbf240d3c1c3` in `app.json`, web URL `https://spr-app.expo.app`).
- **Clean Replacement Setup (Recommended — Personal Free Expo Accounts Often Limit Cross-Account Hosting Transfer):**
  1. Remove `"eas": { "projectId": "..." }` from [`app.json`](app.json) (the entire `extra.eas` block).
  2. Log in with Anthony's own Expo account (`npx eas logout` then `npx eas login` using `ferreranthonyjose@gmail.com`).
  3. Run `npx eas init` to bind a fresh `projectId` in `app.json`.
  4. Update `EXPO_PUBLIC_API_URL` in root `.env` and deploy (`npm run deploy` -> assigns your new `*.expo.app` URL).
  5. Update backend `FRONTEND_URL`, `ALLOWED_ORIGINS`, and Google OAuth Authorized JavaScript Origins with the new `*.expo.app` URL.
- **Alternative (Organization Transfer):** Create an Expo Organization on `expo.dev`, invite `ferreranthonyjose@gmail.com` as **Owner**, transfer project, and remove original owner from the org.

### 3) Render Backend (`render.yaml`)
- **Current State:** Node Web Service `spr-app-backend` (`https://tiki-tiki-financial.onrender.com`) on original developer's personal account. Render personal free-tier services generally **cannot** transfer billing/ownership directly between unrelated personal accounts.
- **Clean Replacement Setup (Recommended):**
  1. Log in to [Render](https://dashboard.render.com/) under Anthony's account (`ferreranthonyjose@gmail.com`).
  2. Click **New + -> Blueprint** (or **New Web Service**) and connect Anthony's new GitHub repository.
  3. [`render.yaml`](render.yaml) pre-configures `rootDir: server`, `buildCommand: npm install && npm run build`, `startCommand: npm start`, `healthCheckPath: /health`, `NODE_ENV=production`, `OWNER_EMAIL=ferreranthonyjose@gmail.com`, and `ALLOW_DEMO_LOGIN=false`.
  4. Populate the secret environment variables (`DATABASE_URL`, fresh `JWT_SECRET`, `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `CLOUDINARY_URL`, `BACKEND_URL`, `FRONTEND_URL`, `ALLOWED_ORIGINS`, `GOOGLE_REDIRECT_URI`).
  5. Once live and verified (`/health` returns `200`), delete/suspend the old Render service under `paulwanmarat@gmail.com`.

### 4) PostgreSQL Database (Neon)
- **Current State:** Neon project `long-waterfall-97636491` (referenced in `.neon`).
- **Option A — Invite Collaborator (Shared Neon Team):** Neon Console -> **Project Settings -> Collaborators -> Invite `ferreranthonyjose@gmail.com`** (or create Neon Organization and transfer).
- **Option B — Clean Replacement Neon Project (Zero Data Loss, Zero Original Account Access):**
  1. Create a fresh PostgreSQL project under Anthony's Neon account (`console.neon.tech`).
  2. Export full production snapshot from existing `DATABASE_URL_UNPOOLED`:
     ```bash
     pg_dump "$OLD_DATABASE_URL_UNPOOLED" -F c -f spr_backup.dump
     ```
  3. Restore into Anthony's new Neon database (`$NEW_DATABASE_URL_UNPOOLED`):
     ```bash
     pg_restore --no-owner --no-acl -d "$NEW_DATABASE_URL_UNPOOLED" spr_backup.dump
     ```
  4. Verify row counts (`SELECT COUNT(*) FROM users`, `transactions`, `donate_campaigns`).
  5. Update `.neon` (`orgId`, `projectId`) and Render `DATABASE_URL` to point exclusively to Anthony's new Neon project!

### 5) Google OAuth 2.0 (Google Cloud Console)
- **Current State:** Web OAuth Client (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `EXPO_PUBLIC_GOOGLE_CLIENT_ID`).
- **Transfer OR Clean Setup:**
  - **IAM Transfer:** Google Cloud Console -> **IAM & Admin -> IAM -> Grant Access** -> add `ferreranthonyjose@gmail.com` with role **Owner** -> verify acceptance -> remove outgoing owner.
  - **OR Clean OAuth Setup (Recommended if retiring legacy GCP project):**
    1. Create a new project in [Google Cloud Console](https://console.cloud.google.com/) under Anthony's Google account.
    2. Configure **Google Auth Platform / OAuth Consent Screen** (External, add school/app branding & test/publish users).
    3. Create **Credentials -> Create Credentials -> OAuth client ID -> Web application**:
       - **Authorized JavaScript origins:** `https://<your-web-domain>`, `http://localhost:8081`
       - **Authorized redirect URIs:** `https://<your-render-backend>/api/auth/google/callback`, `http://localhost:3000/api/auth/google/callback`
    4. Put new `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` on Render and `EXPO_PUBLIC_GOOGLE_CLIENT_ID` in root `.env` -> rebuild frontend & restart backend.

### 6) Gemini API (Google AI Studio / GCP)
- **Purpose:** Powers AI Financial Advisor (`/api/ai/ask`), Menu Scanner (`/api/ocr/scan`), Bank Slip OCR (`/api/ocr/scan-slip`), and Project Mentor (`/api/projects/:id/ai-ask`).
- **Action:** Keys cannot be transferred cleanly without transferring the whole GCP project; Anthony generates his own `GEMINI_API_KEY` at https://aistudio.google.com/app/apikey -> updates Render `GEMINI_API_KEY` -> original developer revokes old key.

### 7) Resend Email (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`)
- **Purpose:** Sends verification links (`/api/auth/verify-email`) & password resets (`/api/auth/forgot-password`).
- **Action:** Create a new Resend account (free tier) at https://resend.com/ under `ferreranthonyjose@gmail.com` or school email -> generate new `RESEND_API_KEY`.
- **Important Improvement:** Add a verified school/project domain in **Resend -> Domains** (`SPF`/`DKIM` DNS records) and set `RESEND_FROM_EMAIL="SPR App <noreply@yourdomain.com>"`. Without a verified domain, Resend's default `onboarding@resend.dev` only delivers to the Resend account owner's email address!

### 8) Cloudinary (`CLOUDINARY_URL`)
- **Purpose:** Stores uploaded student avatar images (`POST /api/profile/avatar`). Optional if not actively uploading new avatars.
- **Action:** Either invite `ferreranthonyjose@gmail.com` as **Master Admin** under Cloudinary **Settings -> Users** and rotate API Secret, OR create a new free Cloudinary account and replace `CLOUDINARY_URL` on Render (`cloudinary://API_KEY:API_SECRET@CLOUD_NAME`). Existing avatar URLs already saved in PostgreSQL continue loading normally.

### 9) Domain, DNS & PromptPay Payment QR (If Applicable)
- **Domains/DNS:** No custom paid domain is currently active (`*.expo.app` and `*.onrender.com` manage TLS automatically). If adding a school custom domain later (e.g., `spr.saipanyarangsit.ac.th` and `api.spr.saipanyarangsit.ac.th`):
  1. Point web `CNAME` to Expo EAS Hosting target & API `CNAME` to Render custom domain target in your DNS registrar.
  2. Wait for automatic Let's Encrypt HTTPS certificate provisioning on both hosts.
  3. Update `FRONTEND_URL`, `BACKEND_URL`, `ALLOWED_ORIGINS`, `GOOGLE_REDIRECT_URI`, Google OAuth origins, and `EXPO_PUBLIC_API_URL`.
- **PromptPay QR Asset:** [`assets/images/payment-qr.jpg`](assets/images/payment-qr.jpg) & [`src/assets/images/payment-qr.jpg`](src/assets/images/payment-qr.jpg) already display `MR. ANTHONY JOSE BANDONG FERRER` (`XXX-XXX-8678`). Update **both** copies together if moving collections to a dedicated club account.

---

## 5. Mandatory Secret Rotation & Legacy Access Removal

Do **NOT** delete legacy keys before the successor deployment passes authentication & database verification. Once live under Anthony's control:
1. **Rotate `JWT_SECRET`** on Render (invalidates all old user/admin tokens including any historical tokens).
2. **Rotate Database Password** on Neon (or switch completely to successor's Neon database and delete legacy connection string).
3. **Rotate `GEMINI_API_KEY`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `CLOUDINARY_URL`** under successor accounts and revoke original keys.
4. **Revoke Original Developer Platform Access:** Remove `paulwanmarat@gmail.com` from GitHub, Expo EAS, Render, Neon, Google Cloud Console, Resend, and Cloudinary, and confirm `paulwanmarat@gmail.com` in app DB has `role = 'user'` (`403` on `/api/admin/*`).
