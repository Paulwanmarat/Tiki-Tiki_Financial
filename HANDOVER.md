# Tiki-Tiki Financial — Complete Project Handover Overview

**Project Name:** Tiki-Tiki Financial (`SPR App` / `SPR Money Studio` / `Student Pecuniary Routine`)  
**Incoming Owner & Faculty Lead:** Anthony Jose Ferrer (`ferreranthonyjose@gmail.com`) & Next Student Development Team  
**Institutional Home:** Saipanyarangsit School · Mini English Program (MEP)

---

## 1. What Tiki-Tiki Financial Does

Tiki-Tiki Financial (**Student Pecuniary Routine — SPR**) is a full-stack student financial literacy, allowance budgeting, and campus mutual-aid platform empowering students to:
1. Track daily income and expenses in real time across 18+ selectable currencies (base ledger unit Thai Baht `฿ THB`).
2. Simulate upcoming purchases before spending to visualize impact on remaining allowance and savings goals.
3. Build savings discipline with **Piggy Vault / Piggy Pockets** goals and goal-specific Gemini AI mentoring.
4. Scan cafeteria menus and Thai bank/PromptPay transfer slips using **Gemini Vision OCR**.
5. Participate in campus community modules:
   - **SPR Marketplace:** Peer-to-peer campus secondhand trading with direct local image attachment (`expo-image-picker`) and moderation reporting.
   - **SPR Projects:** Free and pilot-unlockable STEM blueprints paired with an embedded AI Project Mentor.
   - **TRYLAND (Plant Trees):** Student tree-planting initiatives tracked by verified transfers and CO₂ offset metrics.
   - **RK (Random Kindness):** Peer student bill-relief requests reviewed by verified administrators and funded via PromptPay slips.
   - **SPR Donate:** Administrator-curated campus fundraising drives (including the **Thinkpad T14 Gen14 X1 Carbon Aura Edition** hardware drive).
   - **Live Impact Totals & Hero Community Stats:** Real-time public PostgreSQL metrics (`/api/impact/stats`, `/api/impact/live-totals`) rendered on the bilingual (EN/TH) web landing page (`WebLanding.tsx`).

---

## 2. Verified Technology Stack

| Component | Technologies & Versions (Verified from `package.json` & `server/package.json`) |
|---|---|
| **Universal Frontend (Web, Android, iOS)** | Expo SDK `~57.0.22`, Expo Router `~57.0.21` (static web export & typed routes), React `19.2.3`, React DOM `19.2.3`, React Native `0.86.3`, React Native Web `~0.21.0`, React Compiler (`reactCompiler: true`), Reanimated `4.5.1`, `@expo/vector-icons`, `expo-secure-store`, `expo-image-picker`, `expo-camera`, `react-native-gifted-charts`, TypeScript `~6.0.3` |
| **Backend REST API** | Node.js, Express `^4.21.2`, TypeScript `^5.7.2`, Helmet `^8.3.0`, CORS `^2.8.5`, `express-rate-limit ^8.7.0`, `bcryptjs ^3.0.3`, `jsonwebtoken ^9.0.3`, `multer ^2.4.0`, `dotenv ^16.4.7` |
| **Database** | PostgreSQL via `pg ^8.23.0` (`Pool`) |
| **AI & Vision OCR** | `@google/generative-ai ^0.24.1` (Gemini model cascade) |
| **Email Service** | `resend ^6.28.1` (Email verification & password reset links) |
| **Media Storage** | `cloudinary ^2.11.0` (Profile avatar image uploads) |

---

## 3. Repository Structure

```text
Tiki-Tiki_Financial/
├── src/
│   ├── app/                        # Expo Router file-based screens (Web + Mobile)
│   │   ├── _layout.tsx             # Root providers (Theme, Language, Currency, Auth, FinancialData) & AuthGuard
│   │   ├── index.tsx               # Public web landing vs native dashboard router
│   │   ├── (auth)/                 # login, register, forgot-password, reset-password
│   │   ├── auth-callback.tsx       # Google OAuth callback handler
│   │   ├── verify-email.tsx        # Backend-confirmed email verification screen
│   │   ├── app/                    # Authenticated application shell & tabs
│   │   ├── admin/payments.tsx      # Admin Payment Verification Center & Owner Role Manager
│   │   ├── donate/                 # SPR Donate campaign list, detail, create
│   │   ├── marketplace/            # Secondhand student marketplace
│   │   ├── projects/               # STEM project blueprints & AI mentor
│   │   ├── rk/                     # RK (Random Kindness) student bill sponsorship
│   │   ├── tryland/                # TRYLAND tree initiatives & green impact
│   │   ├── transaction/ & goal/    # CRUD forms & detail views
│   │   └── impact.tsx, scanner.tsx, simulator.tsx, profile.tsx, settings.tsx, feedback.tsx
│   ├── components/                 # WebLanding.tsx, SurveyResults.tsx, GoogleSignInButton.tsx, DesktopSidebar.tsx, ui/
│   ├── context/                    # AuthContext, FinancialDataContext, LanguageContext, ThemeContext, CurrencyContext
│   ├── hooks/                      # useDashboard, useGoals, useTransactions
│   ├── services/                   # ai/, database/, ocr/
│   ├── types/                      # Domain TypeScript types
│   ├── utils/                      # roles.ts, financeEngine.ts, formatters.ts, storage.ts, validators.ts, confirm.ts
│   └── constants/                  # theme, categories, assets, surveyData.json
├── server/
│   ├── index.ts                    # Express server entrypoint, CORS, Helmet, health checks, router mounting
│   ├── services/
│   │   ├── db.ts                   # PostgreSQL pool, non-destructive idempotent schema migrations, safe seeding
│   │   └── email.ts                # Resend transactional emails
│   ├── routes/                     # 15 Express API modules (auth, adminUsers, adminPayments, tryland, profile, donate, etc.)
│   ├── scripts/
│   │   └── transfer-ownership.ts   # Audited one-time CLI for PostgreSQL ownership transfer
│   └── tests/                      # Automated security, RBAC, regression, and payment tests
├── scripts/
│   └── inject-title.js             # Post-export HTML title injection & SPA static route fallbacks
├── tests/                          # Shared finance calculation & data-sync tests
├── assets/ & src/assets/           # Logos, icons, portraits, PromptPay QR (payment-qr.jpg)
├── .env.example & server/.env.example
├── app.json, eas.json, render.yaml, metro.config.js, tsconfig.json
└── deploy.ps1 & deploy.bat         # Windows static web build + deploy helpers
```

---

## 4. Security Hardening Completed Prior to Takeover

All findings from [`FINAL_SECURITY_REVIEW.md`](FINAL_SECURITY_REVIEW.md) have been resolved in code and verified offline (`83 / 83` automated tests passing):
1. **Tryland Request Verification Guard (`server/routes/tryland.ts`):** `POST /api/tryland/:id/verify` now strictly requires `requireAuth + requireAdmin`, validates actions (`'approve' | 'reject'`), handles nonexistent IDs safely (`404`), and keeps anti-self-approval (`403`).
2. **Profile Role Preservation (`server/routes/profile.ts`, `src/context/AuthContext.tsx`):** All `/api/profile` responses (`GET`, `PUT`, `POST /avatar`, `DELETE /avatar`) consistently return the resolved database `role` (`'owner' | 'admin' | 'user'`), ignore injected privilege escalation fields, and `mergeAuthUser()` prevents partial responses from dropping `role`.
3. **Email Normalization & Removal of Legacy Hardcoded Owner (`server/routes/auth.ts`, `server/services/db.ts`, `server/routes/adminUsers.ts`, `src/utils/roles.ts`):**
   - Removed the hardcoded original developer auto-owner fallback from backend/frontend code (`OWNER_EMAIL` is fail-closed empty unless explicitly set via `OWNER_EMAIL` env).
   - Removed hardcoded `'admin@spr.app'` and wildcard `admin@` email escalation bypasses from `isUserAdmin` / `isAdminUser` (authorizes strictly via DB `role` or `isUserOwner`).
   - Normalized all email inputs and database lookups case-insensitively (`LOWER(email)`).
4. **Email Verification Frontend Correctness (`src/app/verify-email.tsx`):** Removed client-side silent `markEmailVerified()` fallbacks on HTTP `401`/`500`/network failures; account activation now proceeds only upon confirmed backend HTTP `200` + `email_verified: true`.
5. **Fail-Closed Demo Login Restrictions (`server/routes/auth.ts`, `src/app/(auth)/login.tsx`, `src/components/GoogleSignInButton.tsx`):**
   - Demo login is disabled by default and permanently blocked whenever `NODE_ENV=production` (except explicit `APP_ENV=staging && ALLOW_DEMO_LOGIN=true`).
   - Production web builds omit the demo login button (`isDemoUiEnabled()`) and do not silently fall back to demo sign-in when Google OAuth is unavailable.
6. **Atomic Ownership Migration Safety (`server/scripts/transfer-ownership.ts`):** Requires explicit `--from` and `--to`, validates & normalizes emails, defaults to dry-run (`--confirm` required), runs without calling `initDb()`, preserves all users/transactions/donations, and rolls back cleanly on error.
7. **Startup Data Safety (`server/services/db.ts`):** Legacy startup `DELETE FROM donations` / `DELETE FROM donate_campaigns` / mass reset statements are completely removed; seeders execute only on empty tables.

---

## 5. Remaining Actions Before Full Independent Production Control

Code fixes and handover documentation are complete locally. Because external platform logins (`GitHub`, `Expo EAS`, `Render`, `Neon Console`, `Google Cloud`, `Resend`, `Cloudinary`) belong to individual accounts, the outgoing owner and incoming lead (`ferreranthonyjose@gmail.com`) must execute the coordinated production transition documented in [`DEPLOYMENT_GUIDE.md`](DEPLOYMENT_GUIDE.md) and [`OWNERSHIP_MIGRATION.md`](OWNERSHIP_MIGRATION.md):
1. Back up the live Neon PostgreSQL database (`pg_dump` + Neon branch snapshot).
2. Publish the clean codebase to the successor's GitHub repository and deploy backend (`Render`) + frontend (`Expo EAS` / static web).
3. Run `npm --prefix server run transfer-ownership -- --from=paulwanmarat@gmail.com --to=ferreranthonyjose@gmail.com --confirm` and set `OWNER_EMAIL=ferreranthonyjose@gmail.com`.
4. Rotate `JWT_SECRET` and issue fresh external service credentials (`GEMINI_API_KEY`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `CLOUDINARY_URL`, DB password) under the successor's accounts before removing the original developer's collaborator access.
