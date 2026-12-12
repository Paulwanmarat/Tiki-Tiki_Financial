# Maintenance & Operations Guide — Tiki-Tiki Financial (SPR Money Studio)

Independent operational handbook for **Anthony Jose Ferrer (`ferreranthonyjose@gmail.com`)** and future generations of student maintainers.

---

## 1. Managing Administrators & Users

### Appointing / Revoking Administrators
1. Sign in as the **Root Owner** (`role = 'owner'`).
2. Open **Admin Center** (`/admin/payments`) and select the **Manage Admins** tab.
3. Enter a registered user's email and choose **Promote to Admin** (`role = 'admin'`) or **Revoke to User** (`role = 'user'`).
4. Backend route `POST /api/admin/users/assign-role` (`server/routes/adminUsers.ts`):
   - Enforces `requireAuth + requireOwner` (regular admins and students receive `403`).
   - Blocks downgrading the active owner via HTTP API.
   - Logs every role change with timestamp & actor into `admin_audit_logs`.

### Moderating Payments, Bills & Marketplace Listings
- **PromptPay Payments:** All donations (`donations`), bill sponsorships (`tryland_sponsorships`), and tree contributions (`tryland_tree_donations`) enter as `'pending'`. Only Admins (`requireAdmin`) can approve or reject slips via `/admin/payments`.
- **RK / TRYLAND Bill Requests:** `POST /api/tryland/:id/verify` requires BOTH `requireAdmin` AND anti-self-approval (`reqData.user_id !== req.user.id`).
- **Marketplace Moderation:** Student reports go to `marketplace_reports`. Admins can remove violating listings cleanly.

### User Data Privacy & GDPR Deletion
- Any authenticated user can delete their own account permanently in **Profile & Account (`/profile`)**, which executes an atomic `DELETE` across `transactions`, `goals`, `settings`, `ai_history`, `feedback`, and `users` (`DELETE /api/profile`).

---

## 2. Architecture & Extending Features Safely

### Frontend Conventions (Expo SDK 57 + React Native Web)
- **Routing (`src/app/`):** Public pages live in `isPublicRoute` (`src/app/_layout.tsx`); authenticated routes enforce AuthGuard and email verification (`src/app/verify-email.tsx`).
- **Bilingual Support (`src/context/LanguageContext.tsx`):** Use `const { t, language } = useLanguage();`. Brand/feature names (`SPR Money Studio`, `SPR App`, `TRYLAND`, `RK (Random Kindness)`, `SPR Donate`, `Piggy Vault`, `Piggy Pockets`, `Student Pecuniary Routine (SPR)`, `MEP`, `Saipanyarangsit`, `Mr. Anthony Jose B. Ferrer`) remain in English even in Thai mode (`language === 'th'`).
- **Reactive State (`FinancialDataContext`):** Always read/mutate transactions & goals through `useTransactions()` / `useGoals()` so Dashboard, Tabs, and `DesktopSidebar` stay synchronized.
- **Role Helpers (`src/utils/roles.ts`):** Import `isAdminUser(user)` / `isOwnerUser(user)` instead of hardcoding emails anywhere in UI screens.
- **Expo Rule:** Consult exact docs at https://docs.expo.dev/versions/v57.0.0/ and install Expo libraries via `npx expo install <pkg>` (keeping React `19.2.3` and React Native `0.86.3` aligned).

### Backend Conventions (`server/`)
- **Adding New Routes:** Create `server/routes/myFeature.ts` using `requireAuth` (or `requireAdmin` / `requireOwner` from `./auth`), filter private user records strictly by `req.user.id`, and mount in `server/index.ts`.
- **Never Leak Secrets/Errors:** Log internal error objects server-side only; return sanitized JSON error messages to clients (`500`).
- **After Backend Edits:** Always run `npm --prefix server run build && npm test` to ensure compiled `server/dist/` and all 83+ tests stay green.

---

## 3. Maintaining the PostgreSQL Database

- Schema changes live in `initDb()` (`server/services/db.ts`).
- **Golden Rules:**
  1. Always use idempotent `CREATE TABLE IF NOT EXISTS` and additive `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`.
  2. Never put `DROP TABLE`, `TRUNCATE`, or startup `DELETE` statements into `initDb()`.
  3. Test migrations against a **Neon dev branch** or local PostgreSQL database first.
- **Backup & Restore:**
  ```bash
  pg_dump "$DATABASE_URL_UNPOOLED" -F c -f spr_backup_$(date +%Y%m%d).dump
  pg_restore --no-owner --clean --if-exists -d "$TARGET_TEST_DB_URL" spr_backup_YYYYMMDD.dump
  ```

---

## 4. Managing & Rotating API Credentials

| Credential | Rotation Frequency | Impact of Rotation |
|---|---|---|
| `JWT_SECRET` | Immediately at handover + annually or on compromise | Logs out active sessions safely (users simply sign in again for fresh JWTs). |
| `DATABASE_URL` | On team membership turnover / handover | Update Render env var immediately after resetting Neon role password. |
| `GEMINI_API_KEY` | On handover + if quota/exposure occurs | Immediate zero-downtime swap on Render Environment tab. |
| `GOOGLE_CLIENT_SECRET` | On handover + on GCP project change | Update Render env var cleanly. |
| `RESEND_API_KEY` | On handover / domain change | Update Render env var (`RESEND_FROM_EMAIL` if domain changes). |
| `CLOUDINARY_URL` | On handover / account migration | Existing uploaded avatar URLs continue loading; new uploads use the new cloud account. |

---

## 5. Updating Payment QR Code & Donate Campaigns

- **PromptPay QR Asset:** Replace **both** `assets/images/payment-qr.jpg` and `src/assets/images/payment-qr.jpg` with the identical updated bank QR JPEG (`npm test` verifies valid JPEG headers & minimum size).
- **Donate Campaigns / Projects:** Signed-in Owners & Admins can create/manage campaigns directly in `/donate/create` and `/projects` UI without editing source code.

---

## 6. Troubleshooting Common Errors

| Symptom | Likely Cause | Resolution |
|---|---|---|
| Frontend shows `"Connecting to cloud server..."` or times out locally | Local backend isn't running or phone `.env` points to `localhost` | Run `npm --prefix server run dev`; set `EXPO_PUBLIC_API_URL=http://<LAN_IP>:3000` in `.env` and restart Metro (`npx expo start -c`). |
| Render takes 30–60s on first load | Render free tier cold-start spin-up | Wait for health check; login UI shows wake-up status automatically, or upgrade Render plan to Starter (`$7/mo`). |
| Browser reports `CORS policy` error | Request origin not listed in `ALLOWED_ORIGINS` (`NODE_ENV=production`) | Set `NODE_ENV=development` locally, or add web origin to `ALLOWED_ORIGINS` on Render. |
| `POST /api/auth/google` Demo login returns `403` in production | Intended fail-closed security behavior | Demo login is permanently blocked in production; sign in via real Google OAuth or registered credentials. |
| Verification / Reset emails do not reach external student Gmail inboxes | Resend still using sandbox sender `onboarding@resend.dev` | Verify a custom domain in Resend DNS settings and set `RESEND_FROM_EMAIL`. |
| Avatar upload returns HTTP `500` `"Cloudinary is not configured"` | `CLOUDINARY_URL` missing on server | Configure valid `CLOUDINARY_URL` in Render / `server/.env`. |
| Direct URL `/app` or `/donate` refresh returns `404` on static host | Built without `scripts/inject-title.js` | Always build web via `npm run build:web` (or `npm run deploy`). |
| `403 Forbidden` when approving RK bill (`POST /api/tryland/:id/verify`) | Account holds `role = 'user'` OR admin is trying to approve their **own** request | Must be signed in as `admin`/`owner` and cannot verify your own submission. |
