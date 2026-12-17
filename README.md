# Swapify — Student Skill Exchange Platform

> CSE251 Software Engineering — Project Bonus (full implementation)
> Alamein International University, Faculty of Computer Science and Engineering

Swapify is a credit-based skill exchange for verified university students. Students **earn credits by
teaching** a skill they already know and **spend credits to learn** something new from a classmate.
There is no money involved: the platform handles verification, discovery, scheduling, escrow, reputation
and administration.

**This repository is the complete working product, not a mockup**: a real frontend, a real backend and a
real SQLite database. Every screen is clickable, every button calls a live endpoint, and every number you
see in the interface comes from the database.

---

## 1. Team

| Student ID | Name | Scrum role | Module ownership (FRs) |
|---|---|---|---|
| 24100497 | Ahmed Walid Ahmed (Team Leader) | Scrum Master | FR1–FR4 · authentication, profile, offered skills, interests · `S1` |
| 24100676 | Yousif Emad Hassan | Product Owner | FR13–FR16 · verification, monitoring, reports, reputation · `S10` |
| 24102666 | Nader Elsayed Elsadat | Developer | FR5–FR8 · search, matching, scheduling, notifications · `S3` |
| 20100257 | Mostafa Ibrahem Hasona | Developer | FR9–FR12 · credits, history, completion, ratings · `S6` |
| 24100440 | Mohammed Mohammed Ali | Developer | FR17–FR20 · messaging, favourites, settings, session details · `S8` |
| 24100432 | Mohamed Gaber Hanafy | Developer | FR21–FR24 · categories, credit policy, reports, achievements · `S9` |

Full requirement → code → page traceability: [`docs/TRACEABILITY.md`](docs/TRACEABILITY.md).

---

## 2. How to run (30 seconds)

Requirements: **Python 3.9+** only. No pip install, no Node, no Docker — the backend uses the Python
standard library and the built-in `sqlite3` module.

```bash
cd swapify
./run.sh                # macOS / Linux  (or: bash run.sh)
```

On Windows:

```powershell
cd swapify
python backend\seed.py --reset
python backend\server.py
```

Then open **http://localhost:8000**.

The first run creates `backend/swapify.db` and seeds it with demo data (13 students, 8 categories,
22 skills, sessions in every state, a credit ledger, ratings and complaints).

To rebuild the database from scratch at any time:

```bash
python3 backend/seed.py --reset
```

To run on another port: `PORT=3000 ./run.sh`.

### Demo accounts

| Role | Email | Password | What you see |
|---|---|---|---|
| Student (learner + teacher) | `mohammed.abdelhamid.2025@aiu.edu.eg` | `Student@123` | Bookings, messages, ratings, wallet history |
| Student (busy teacher) | `ahmed.fayad.2025@aiu.edu.eg` | `Student@123` | 3 pending requests, Python skills, availability |
| Administrator | `admin@aiu.edu.eg` | `Admin@123` | Verification queue, reports, categories, policy, CSV export |

The landing page also has three **demo role cards** that sign you in with one click.

> Email is not configured on the demo server (there is no SMTP in a student deployment), so the 6-digit
> verification code and the password-reset link are shown on screen and stored in the `email_outbox`
> table — exactly what a real mail server would have received.

---

## 3. Screenshots

Captured from the running app (not mockups):

| Landing page | Student dashboard |
|---|---|
| ![Landing page](docs/screenshots/landing-hero.png) | ![Dashboard](docs/screenshots/home.png) |

| Skill search | Skill detail and booking |
|---|---|
| ![Search](docs/screenshots/search.png) | ![Skill detail](docs/screenshots/skill-detail.png) |

| Session detail (actions, chat, credits) | Wallet and credit history |
|---|---|
| ![Session](docs/screenshots/session-detail.png) | ![Wallet](docs/screenshots/wallet.png) |

| Admin overview | Admin summary report |
|---|---|
| ![Admin](docs/screenshots/admin.png) | ![Summary](docs/screenshots/admin-summary.png) |

The complete set (all 26 pages, desktop + mobile) is in [`docs/screenshots/`](docs/screenshots).

---

## 4. Architecture

```
Browser (HTML + CSS + vanilla JS SPA)
        │  fetch() JSON  /api/...
        ▼
Python 3 HTTP server  (backend/server.py, zero dependencies)
        │  router → route modules → domain helpers
        ▼
SQLite database  (backend/swapify.db, 18 tables)
```

| Layer | Implementation | Where |
|---|---|---|
| Frontend | Single-page app, hash router, no framework, hand-written design system | `web/` |
| Backend | `ThreadingHTTPServer` + hand-rolled router, 60 REST endpoints | `backend/` |
| Database | SQLite, 18 normalised tables, salted PBKDF2 password hashes | `backend/db.py` |
| Auth | HttpOnly session cookie, 30-minute idle expiry, 5-attempt lockout | `backend/core.py` |

```
swapify/
├── backend/
│   ├── server.py           HTTP server, router, static files, JSON envelope
│   ├── db.py               schema (18 tables) + settings
│   ├── core.py             auth, credits, reputation, badges, matching helpers
│   ├── routes_auth.py      FR1, FR2, FR19          (register, login, profile, settings)
│   ├── routes_skills.py    FR3, FR4, FR5, FR6      (skills, availability, search, matching)
│   ├── routes_sessions.py  FR7-FR12, FR15-FR18, FR20, FR24
│   ├── routes_admin.py     FR13, FR14, FR15, FR21, FR22, FR23
│   ├── routes_public.py    landing-page statistics
│   └── seed.py             demo data generator
├── web/
│   ├── index.html
│   └── assets/
│       ├── css/styles.css  design system + landing page + app shell
│       └── js/             api.js · ui.js · views-public.js · views-app.js · views-admin.js · app.js
├── tests/test_api.py       82 end-to-end API assertions
├── docs/                   traceability, demo script, deployment, GitHub workflow
└── run.sh
```

### Why the standard library?

The bonus is graded on working software, not on a framework. Using only the standard library means the
project runs on any machine with Python installed, has no dependency drift, and every line of the
request → handler → SQL path is code we can explain in the demo video.

---

## 5. Feature summary

**Student**
- Registration restricted to `@aiu.edu.eg`, 6-digit email code, admin approval, 15-minute lockout after 5 failures
- Profile with faculty, year, bio, offered skills, ratings and badges
- Own skills with credit price, level, description and weekly availability slots
- Learning interests that feed automatic matching (ranked by rating, then availability overlap, top 10, dismissible)
- Case-insensitive skill search with category / rating / day filters, related-skill fallback
- Booking with double-booking prevention and credit affordability check
- Session lifecycle: request → accept/decline (48h expiry) → cancel (≥12h) → dual completion → rating
- Credit escrow: reserve on accept, transfer on completion, refund on cancel or no-show
- Wallet with available/reserved balances and full transaction history
- In-app notifications with 24h reminders, unread counts
- Session-scoped messaging with blocking
- Favourites with next free slot
- Ratings (1–5 + 300-char review, one per session), reputation recalculation, badges at 1/5/10 sessions
- Account settings: password change, email notification toggle, guarded account deletion

**Admin**
- Dashboard: students, pending approvals, sessions, completion rate, average rating, 7-day activity chart
- Verification queue with approve/reject + reason (approval grants the configured starting credits)
- Suspend / reactivate accounts (suspension invalidates live sessions)
- Complaints queue with resolution note, credit adjustment and reporter notification
- Skill category CRUD with "in use" protection
- Credit policy (starting credits, min/max per hour) with validation and audit logging
- Date-filtered summary report with per-category breakdown and CSV export
- Full activity log and admin audit trail

---

## 6. API reference (60 endpoints)

| Group | Endpoints |
|---|---|
| Auth | `POST /api/auth/register` · `/verify` · `/resend` · `/login` · `/logout` · `/forgot` · `/reset` |
| Me | `GET /api/me` · `PATCH /api/me/profile` · `PATCH /api/me/settings` · `POST /api/me/password` · `DELETE /api/me` |
| Skills | `GET /api/categories` · `GET|POST /api/skills` · `GET|PATCH|DELETE /api/skills/{id}` · `GET /api/skills/mine` · `POST /api/skills/{id}/slots` · `DELETE /api/slots/{id}` |
| Discovery | `GET /api/search` · `GET /api/matches` · `POST /api/matches/{id}/dismiss` · `GET /api/users/{id}` · `GET|POST|DELETE /api/interests` |
| Sessions | `POST|GET /api/sessions` · `GET /api/sessions/{id}` · `accept` · `decline` · `cancel` · `confirm` · `no-show` · `details` · `rate` |
| Wallet | `GET /api/wallet` |
| Social | `GET|POST /api/notifications` · `GET /api/messages/threads` · `GET|POST /api/messages/{id}` · `POST|DELETE /api/users/{id}/block` · `GET /api/favorites` · `POST|DELETE /api/favorites/{id}` · `POST /api/reports` |
| Admin | `GET /api/admin/overview` · `/users` · `POST /api/admin/accounts/{id}/review` · `POST /api/admin/users/{id}/suspend` · `/activity` · `/audit` · `/reports` · `POST /api/admin/reports/{id}/resolve` · `/categories` (CRUD) · `/policy` (GET/PUT) · `/summary` · `/export.csv` |
| Public | `GET /api/public/landing` · `GET /api/health` |

---

## 7. Tests

```bash
# with the server running on :8000
python3 tests/test_api.py
```

82 assertions covering the full journeys: domain rejection, code verification, approval + starting
credits, lockout, skill/policy validation, matching + dismissal, booking + double-booking block,
escrow reserve/refund, messaging + blocking, favourites, ratings (and duplicate refusal), report
resolution with credit adjustment, category protections, policy validation, CSV export, suspension,
password reset and the delete-account guard. Expected output: `PASSED 82   FAILED 0`.

---

## 8. Documentation

| File | Contents |
|---|---|
| [`docs/TRACEABILITY.md`](docs/TRACEABILITY.md) | Every FR/US → endpoint → page → SQL table |
| [`docs/DEMO-VIDEO-SCRIPT.md`](docs/DEMO-VIDEO-SCRIPT.md) | Shot-by-shot script mapped to the 20-mark video rubric |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Free hosting (Render / Railway / PythonAnywhere) + Docker |
| [`docs/GITHUB-WORKFLOW.md`](docs/GITHUB-WORKFLOW.md) | Branch-per-member plan, commit conventions, README checklist |

---

## 9. Non-functional requirements

- **NFR2 Security** — only `@aiu.edu.eg` accounts; PBKDF2-SHA256 password hashes with per-user salt;
  HttpOnly + SameSite session cookie with 30-minute idle expiry; 5-attempt lockout; server-side
  authorisation on every endpoint (ownership and role checks).
- **NFR4 Reliability** — credits move inside SQLite transactions; balances can never go negative
  (checked before every mutation); a reserved credit is released by cancel, no-show or expiry.
- **NFR3 Usability** — a new student can register, verify, book a session and find their wallet without help;
  every empty state explains the next action.
- **NFR1 Performance** — indexed queries, no N+1 on list pages, page payloads under 100 KB.

---

*Built for CSE251 Software Engineering, 2025/2026.*
