# Environment Variables Reference — Tiki-Tiki Financial

> **CRITICAL SECURITY RULES**
> 1. Never commit `.env` or `server/.env` to Git or include them inside ZIP handover archives.
> 2. **Expo `EXPO_PUBLIC_*` Rule (Expo SDK 57):** Every variable prefixed with `EXPO_PUBLIC_` is embedded directly in plaintext inside the compiled JavaScript bundle shipped to browsers and mobile apps. **Never** place API keys, database URLs, `JWT_SECRET`, or OAuth `client_secret` in root `.env` variables starting with `EXPO_PUBLIC_`.
> 3. Access frontend env vars strictly via static dot notation (`process.env.EXPO_PUBLIC_API_URL`) so Expo Metro can statically inline them per https://docs.expo.dev/versions/v57.0.0/.

---

## 1. Frontend Variables (Root `.env` & EAS Build Environment)

Template file: [`.env.example`](.env.example)

| Variable Name | Component | Mandatory? | Purpose | Where to Obtain / Example Value |
|---|---|---|---|---|
| `EXPO_PUBLIC_API_URL` | Frontend (`src/services/ai/client.ts`) | Recommended (`http://localhost:3000` fallback on web localhost) | Base HTTP URL for the Express backend API (no trailing slash) | Local: `http://localhost:3000` (or `http://<LAN_IP>:3000` on physical device). Production: Render backend URL |
| `EXPO_PUBLIC_GOOGLE_CLIENT_ID` | Frontend (`.env`) | Optional | Public OAuth 2.0 Web Client ID for Google sign-in | Google Cloud Console -> **APIs & Services -> Credentials** |
| `EXPO_PUBLIC_OWNER_EMAIL` | Frontend (`src/utils/roles.ts`) | Optional | Optional client-side fallback email check for Admin Center Owner UI badge (authoritative `role` arrives from backend JWT/DB) | Designated successor owner email: `ferreranthonyjose@gmail.com` |
| `EXPO_PUBLIC_ALLOW_DEMO_LOGIN` | Frontend (`src/utils/roles.ts`) | Optional (`false` by default) | Controls demo Quick Student button visibility locally/staging ONLY (`true` is ignored in production static web builds) | Keep `false` in production |
| `EXPO_PUBLIC_APP_ENV` | Frontend (`src/utils/roles.ts`) | Optional | Set to `staging` only on dedicated staging web previews where demo button testing is explicitly wanted | Omit or `production` |

---

## 2. Backend Variables (`server/.env` & Render Environment)

Template file: [`server/.env.example`](server/.env.example)

| Variable Name | Component | Mandatory? | Purpose | Where to Obtain / Example Value |
|---|---|---|---|---|
| `DATABASE_URL` | Backend (`server/services/db.ts`) | **YES** (server exits on boot if missing) | PostgreSQL connection string used by `pg.Pool` | Neon Console -> **Connection Details** (pooled URL) or local Postgres URI |
| `JWT_SECRET` | Backend (`server/routes/auth.ts`, `feedback.ts`) | **YES** (server exits on boot if missing) | HMAC secret key for signing/verifying 7-day user session tokens (**MUST BE ROTATED ON HANDOVER**) | Generate fresh secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `GEMINI_API_KEY` | Backend (`server/routes/ai.ts`, `ocr.ts`, `projects.ts`) | **YES** (server exits on boot if missing) | Google Gemini API key powering financial chat, menu OCR, slip OCR, and project AI | [Google AI Studio](https://aistudio.google.com/app/apikey) or Google Cloud Console |
| `PORT` | Backend (`server/index.ts`) | Optional (defaults to `3000`) | HTTP port Express binds to on `0.0.0.0` | Local: `3000`. Render assigns `PORT` automatically |
| `NODE_ENV` | Backend (`server/index.ts`, `auth.ts`) | Mandatory in prod (`production`) | Enforces strict CORS whitelist & permanently disables demo login (`ALLOW_DEMO_LOGIN`) in production | `development` locally, `production` on Render |
| `APP_ENV` | Backend (`server/routes/auth.ts`) | Optional | Allows `ALLOW_DEMO_LOGIN=true` only when explicitly set to `staging` | Unset in production |
| `OWNER_EMAIL` | Backend (`server/routes/auth.ts`, `adminUsers.ts`, `services/db.ts`) | Strongly Recommended | Designated Application Owner email (empty by default in code so legacy accounts are never auto-promoted; set explicitly to `ferreranthonyjose@gmail.com` during/after cutover) | `ferreranthonyjose@gmail.com` |
| `ALLOW_DEMO_LOGIN` | Backend (`server/routes/auth.ts`) | Optional (`false` by default — **FAIL CLOSED**) | Must be `'true'` (with non-production `NODE_ENV` or `APP_ENV=staging`) to allow sandbox `isDevDemo` login | Set `false` in production (backend also rejects demo requests when `NODE_ENV=production`) |
| `GOOGLE_CLIENT_ID` | Backend (`server/routes/auth.ts`) | Optional (disables Google OAuth if unset) | OAuth 2.0 Web Client ID for Google sign-in | Google Cloud Console -> Credentials |
| `GOOGLE_CLIENT_SECRET` | Backend (`server/routes/auth.ts`) | Optional (required if `GOOGLE_CLIENT_ID` is set) | OAuth 2.0 Client Secret exchanged on callback | Google Cloud Console -> Credentials |
| `GOOGLE_REDIRECT_URI` | Backend (`server/routes/auth.ts`) | Optional (defaults to `${FRONTEND_URL}/auth-callback`) | Authorized callback URI registered in Google Cloud Console | e.g., `https://<your-render-service>.onrender.com/api/auth/google/callback` |
| `FRONTEND_URL` | Backend (`auth.ts`, `services/email.ts`) | Recommended | Redirect target for password resets & Google OAuth callback | Local: `http://localhost:8081`. Production: `https://<your-web-domain>` |
| `BACKEND_URL` / `PUBLIC_API_URL` | Backend (`server/services/email.ts`) | Recommended | Base API URL embedded into email verification links (`/api/auth/verify-email?token=...`) | Local: `http://localhost:3000`. Production: `https://<your-render-service>.onrender.com` |
| `ALLOWED_ORIGINS` | Backend (`server/index.ts`) | Recommended in production | Extra comma-separated CORS origins allowed in production | Example: `https://spr-app.expo.app,https://your-custom-domain.com` |
| `RESEND_API_KEY` | Backend (`server/services/email.ts`) | Optional (auto-verifies registration if mail delivery fails/is unconfigured) | API key for sending verification and password-reset emails via Resend | [Resend Dashboard](https://resend.com/api-keys) |
| `RESEND_FROM_EMAIL` | Backend (`server/services/email.ts`) | Optional (defaults to `SPR App <onboarding@resend.dev>`) | Verified sender email address shown in transactional emails | Verified domain sender in Resend, e.g., `SPR App <noreply@yourdomain.com>` |
| `CLOUDINARY_URL` | Backend (`server/routes/profile.ts`) | Optional (required for avatar upload) | Cloudinary SDK connection URI (`cloudinary://API_KEY:API_SECRET@CLOUD_NAME`) | Cloudinary Dashboard -> Programmable Media -> API Keys |
| `GEMINI_MODELS` | Backend (`server/routes/projects.ts`) | Optional | Comma-separated Gemini model fallback order for project mentoring | Default: `gemini-flash-lite-latest,gemini-2.0-flash,gemini-flash-latest,gemini-1.5-flash` |

---

## 3. Database CLI & Local Tooling Variables (Optional)

| Variable Name | Location | Purpose |
|---|---|---|
| `DATABASE_URL_UNPOOLED` | Root `.env` (optional) | Direct non-pooled Postgres URI used by Neon CLI / `pg_dump` backups |
| `NEON_BRANCH` | Root `.env` (optional) | Identifier for Neon CLI workflows (e.g., `production` or `dev`) |
| `TEST_API_URL`, `TEST_AUTH_TOKEN`, `TEST_RECIPIENT_EMAIL` | Ad-hoc diagnostics (`server/test-*.js`) | Runtime overrides for manual API diagnostics against a **local/staging** target |
