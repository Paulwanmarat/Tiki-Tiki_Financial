# Local Development Setup Guide — Tiki-Tiki Financial (SPR Money Studio)

Follow these exact steps to run the complete backend, PostgreSQL database, website, and mobile application independently without relying on the original developer.

---

## 1. Prerequisites

Install these tools on your development workstation:

1. **Node.js (LTS v20 or v22+)** and **npm**: https://nodejs.org/
2. **Git**: https://git-scm.com/
3. **PostgreSQL Database** (choose one):
   - **Recommended for Teams:** A free development branch or fresh project on [Neon](https://neon.tech/) (isolated from production data).
   - **Offline Local Option:** Local PostgreSQL 15+ via https://www.postgresql.org/download/ or Docker.
4. **Mobile Testing (Optional):**
   - **Expo Go** app installed on iOS or Android, **or** Android Studio (Android Emulator) / Xcode (iOS Simulator on macOS).
5. **Visual Studio Code (Recommended):** Install the recommended `expo.vscode-expo-tools` extension (`.vscode/extensions.json`).

Verify installations:
```bash
node -v
npm -v
git --version
```

---

## 2. Create Your Clean Repository & Install Dependencies

From the extracted **`Tiki-Tiki_Financial_FINAL_HANDOVER.zip`** folder (`Tiki-Tiki_Financial/`), or after cloning the successor repository:

```bash
cd Tiki-Tiki_Financial
```

> **Clean Git History Note:** Initializing your GitHub repository directly from the extracted `Tiki-Tiki_Financial_FINAL_HANDOVER.zip` folder guarantees zero legacy commit history (`Survey.csv` or old pre-handover test files).

Install both dependency trees (**frontend root** + **`server/` backend**):

```bash
# 1. Install frontend (Expo SDK 57 / React Native) dependencies
npm install

# 2. Install backend (Express / PostgreSQL / Gemini) dependencies
npm --prefix server install
```

---

## 3. Configure Sanitized Environment Variables

Never reuse production credentials on student development laptops unless performing an approved staging/cutover operation.

### A. Backend Configuration (`server/.env`)
```bash
cp server/.env.example server/.env
```
Open `server/.env` and set the required local variables:
- `NODE_ENV=development`
- `PORT=3000`
- `DATABASE_URL`: Point this to your **development** PostgreSQL database (never production during feature testing).
- `JWT_SECRET`: Generate a strong local random secret:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- `GEMINI_API_KEY`: Your team/developer key from [Google AI Studio](https://aistudio.google.com/).
- `OWNER_EMAIL`: Set to `ferreranthonyjose@gmail.com` (or your test owner email in dev) so that account receives Root Owner privileges once registered.
- `ALLOW_DEMO_LOGIN`: Disabled (`false`) by default. Set to `true` ONLY in non-production `NODE_ENV=development` if local demo button testing is desired.

### B. Frontend Configuration (`.env`)
```bash
cp .env.example .env
```
Verify root `.env`:
- `EXPO_PUBLIC_API_URL=http://localhost:3000` (for local Web or iOS Simulator).
- If testing on a **physical phone with Expo Go** on the same Wi-Fi network, set `EXPO_PUBLIC_API_URL=http://<YOUR_COMPUTER_LAN_IP>:3000` (for example `http://192.168.1.45:3000`).
- If testing on **Android Emulator**, leave `EXPO_PUBLIC_API_URL` blank (defaults to `http://10.0.2.2:3000`) or set `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000`.
- Keep `EXPO_PUBLIC_OWNER_EMAIL=ferreranthonyjose@gmail.com` and `EXPO_PUBLIC_ALLOW_DEMO_LOGIN=false` (unless deliberately testing staging demo UI in dev).

> See [`ENVIRONMENT_VARIABLES.md`](ENVIRONMENT_VARIABLES.md) for every variable reference.

---

## 4. Initialize Development Database

When you boot the Express server (`server/index.ts`), `initDb()` (`server/services/db.ts`) runs automatically and safely:
1. Connects via `DATABASE_URL`.
2. Creates all 19 PostgreSQL tables & indexes idempotently (`CREATE TABLE IF NOT EXISTS ...`).
3. Seeds starter STEM projects, TRYLAND requests, tree-planting initiatives, and the initial Thinkpad Donate campaign **only when tables are empty**.
4. Promotes `LOWER(email) = LOWER(process.env.OWNER_EMAIL)` to `role = 'owner'` **only when `OWNER_EMAIL` is explicitly set**.

---

## 5. Start the Backend Server

From the repository root:

```bash
# Development server with live TypeScript reload
npm --prefix server run dev
```

Or compile and run production-style JS:
```bash
npm --prefix server run build
npm --prefix server start
```

Verify the server responds:
```bash
curl http://localhost:3000/health
# Expected: {"status":"ok","message":"SPR App Server is running"}
```

---

## 6. Start the Frontend (Website & Mobile App)

Open a **second terminal** in the repository root while the backend stays running:

### Website & Web App (`http://localhost:8081`)
```bash
npm run web
```
Routes:
- `http://localhost:8081/` -> Public Marketing Landing Page (`WebLanding.tsx`)
- `http://localhost:8081/login` -> Sign In / Sign Up screen
- `http://localhost:8081/app` -> Dashboard & full Studio App

### Mobile App (Expo Go / Simulators)
```bash
npm start
# or directly:
npm run android
npm run ios
```

> **Expo SDK 57 Reminder:** After changing any `EXPO_PUBLIC_*` variable in `.env`, restart Metro with cleared cache (`npx expo start -c`) so updated variables are inlined cleanly. Refer to https://docs.expo.dev/versions/v57.0.0/ before changing Expo packages.

---

## 7. Run Automated Verification Locally

All unit and security tests run offline in Node (`node --test`) without touching any production database:

```bash
# Build backend TypeScript (required before server tests)
npm --prefix server run build

# Run all 83 automated security, RBAC, finance, sync, and migration tests
npm test

# Verify frontend TypeScript compilation
npm run typecheck

# Verify static web export + SPA route aliases
npm run build:web

# Run ESLint check
npm run lint
```
