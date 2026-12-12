# Tiki-Tiki Financial (SPR Money Studio)

**Student Pecuniary Routine (SPR App / SPR Money Studio)** is a universal web, Android, and iOS financial literacy and daily allowance management platform created at **Saipanyarangsit School (Mini English Program — MEP)** and handed over to **Mr. Anthony Jose Ferrer (`ferreranthonyjose@gmail.com`)** and the next generation of student developers.

---

## Documentation Index

Start with these guides to understand, run, configure, transfer, maintain, and deploy the project:

| Document | Purpose |
|---|---|
| [`SUCCESSOR_TAKEOVER_REPORT.md`](SUCCESSOR_TAKEOVER_REPORT.md) | Final takeover readiness report: what was completed, pending owner actions, launch & maintenance steps |
| [`FINAL_SECURITY_REVIEW.md`](FINAL_SECURITY_REVIEW.md) | Independent pre-handover security & migration audit record (findings now remediated in code) |
| [`HANDOVER.md`](HANDOVER.md) | System overview, features, verified tech stack, architecture, repository map, and current status |
| [`SETUP_GUIDE.md`](SETUP_GUIDE.md) | Step-by-step local installation, database setup, and running web/mobile/backend locally |
| [`ENVIRONMENT_VARIABLES.md`](ENVIRONMENT_VARIABLES.md) | Complete reference of all frontend and backend environment variables and where to obtain them |
| [`DEPLOYMENT_GUIDE.md`](DEPLOYMENT_GUIDE.md) | Prioritized 8-step production transition sequence + Web, Mobile, Backend & Neon deployment |
| [`OWNERSHIP_MIGRATION.md`](OWNERSHIP_MIGRATION.md) | Secure database/code ownership transfer procedure + 9-platform infrastructure transition guide |
| [`MAINTENANCE_GUIDE.md`](MAINTENANCE_GUIDE.md) | Independent operations: managing admins/users, DB maintenance, credential rotation, troubleshooting |
| [`HANDOVER_CHECKLIST.md`](HANDOVER_CHECKLIST.md) | Practical sign-off checklist for the outgoing developer and incoming team |

---

## Quick Local Start

```bash
# 1. Install dependencies (root Expo app + backend Express server)
npm install
npm --prefix server install

# 2. Configure sanitized environment files
cp .env.example .env
cp server/.env.example server/.env
# Fill in DATABASE_URL, JWT_SECRET, and GEMINI_API_KEY in server/.env

# 3. Start backend server (port 3000)
npm --prefix server run dev

# 4. In a new terminal, start Expo Web / Mobile dev server
npm run web
# or `npm start` for Expo Go / iOS / Android
```

Run offline verification checks anytime:

```bash
npm test
npm run typecheck
npm --prefix server run build
```

---

## Credits

- **Institutional Program:** Saipanyarangsit School · Mini English Program (MEP)
- **Founding Student Team (Piggy Pockets):** Witchayaporn Boriraj, Pimnara Boonyawatputthi, Wachrawit Jindawong, Phanyawat Wanmarat
- **Project Advisor & Handover Recipient:** Mr. Anthony Jose B. Ferrer (`ferreranthonyjose@gmail.com`)
