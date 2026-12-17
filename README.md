# Swapify — Student Skill Exchange

CSE251 Software Engineering — Bonus Project, Team 6, Alamein International University.

Swapify is a credit-based skill exchange for AIU students. A student offers a skill they know (Python, Calculus, IELTS Writing, Guitar...), another student books an hour with credits, and the teacher earns those credits to spend on learning something new. No money is involved.

This repository contains the full working web app: a landing page, the student portal, the admin panel, and a Node.js backend with a real SQLite database.

## Team members

- Ahmed Walid Ahmed
- Yousif Emad Hassan
- Nader Elsayed Elsadat
- Mostafa Ibrahem Hasona
- Mohammed Mohammed Ali
- Mohamed Gaber Hanafy

## Team branches

`main` has the complete app. Each member also has a branch with their commits:

| Branch | Member | What is on the branch |
|---|---|---|
| `ahmed-walid` | Ahmed Walid Ahmed | S1 account routes (`src/routes/account.js`) and auth pages (`public/js/auth.js`), S2 skill routes (`src/routes/skills.js`) |
| `yousif-emad` | Yousif Emad Hassan | Project setup, database, shared backend and frontend core, landing page, S7/S10 admin routes (`src/routes/admin.js`), README |
| `nader-elsayed` | Nader Elsayed Elsadat | S4 session routes (`src/routes/sessions.js`), S3/S11 discovery routes (`src/routes/discovery.js`), S9 notification routes (`src/routes/notifications.js`) |
| `mostafa-ibrahem` | Mostafa Ibrahem Hasona | S5 credit routes (`src/routes/credits.js`), S6/S8 engagement routes (`src/routes/engagement.js`) |
| `mohammed-ali` | Mohammed Mohammed Ali | Student portal pages (`public/js/student.js`) |
| `mohamed-gaber` | Mohamed Gaber Hanafy | Admin panel pages (`public/js/admin.js`) |

## Live deployment

- Site: <https://swapify-puce.vercel.app>
- Student portal: <https://swapify-puce.vercel.app/app>
- Admin panel: <https://swapify-puce.vercel.app/app#/app/admin> (sign in with `admin@aiu.edu.eg` / `Admin@1234`)

Hosted on Vercel. `public/` is served from the CDN and every `/api/*` request goes to the
single Node function in `api/index.js`. Vercel has no writable disk apart from `/tmp`, so the
SQLite file lives there and is restored from Supabase on a cold start, then saved back to
Supabase after every change (see "Supabase" below). Run locally for a persistent database.

The live database starts empty: only the admin account `admin@aiu.edu.eg` / `Admin@1234`,
the 8 skill categories and the default credit policy are there. New students register with
their `@aiu.edu.eg` e-mail and the admin approves them from the Verification queue.

## How to run

Requirements: **Node.js 22.5 or newer** (the backend uses the built-in `node:sqlite` module). There are no external packages, so no `npm install` is needed.

```bash
cd Swapify
npm start
```

- Landing page: <http://localhost:3000>
- Web app: <http://localhost:3000/app>

The first start creates `data/swapify.db` and fills it with demo data automatically.
To go back to the clean demo data at any time: stop the server, run `npm run reset`, then `npm start` again.

To use another port: `PORT=4000 npm start` (on Windows PowerShell: `$env:PORT=4000; npm start`).

## Demo accounts

These accounts come from the seed script (`src/seed.js`). They are created on a fresh local database and again after `npm run reset`, for testing on your machine; the live site has none of them (see "Live deployment"). Log in with the e-mail and password in the table.

| Name | Role | E-mail | Password | What you can try |
|---|---|---|---|---|
| Omar Hassan | Student (teaches and learns) | omar@aiu.edu.eg | Student@123 | Teaches Python Programming and Data Structures; has a request from Hana to answer and an accepted session tomorrow |
| Hana Mostafa | Student | hana@aiu.edu.eg | Student@123 | Teaches CV & LinkedIn Review and Public Speaking; her request to Omar is waiting for an answer |
| Salma Younis | Student | salma@aiu.edu.eg | Student@123 | Has a pending request from Karim to accept or decline; she reported Karim (open report) |
| Karim Sami | Student | karim@aiu.edu.eg | Student@123 | Requested a session from Salma; has completed sessions and ratings |
| Tarek Adel | Student | tarek@aiu.edu.eg | Student@123 | Teaches Java OOP and SQL Basics |
| Mariam Fouad | Student, waiting for approval | mariam@aiu.edu.eg | Student@123 | Shows the "waiting for admin approval" page. Approve her as admin, then log in again |
| Sara Adel | Rejected student | sara@aiu.edu.eg | Student@123 | Rejected verification page → submits an appeal → admin accepts or rejects it |
| Mona Khalil | Admin | admin@aiu.edu.eg | Admin@1234 | Verification queue, users & credits, reports, appeals, categories, credit policy, analytics and CSV export, audit log |

There is also a second pending account, Ali Tawfik (`ali@aiu.edu.eg` / `Student@123`), so the verification queue has more than one student.

## Pages

**Landing page (`/`)** — what Swapify is, how it works, the services, FAQ, and links to log in or create an account.

**Account pages** — login, register (`@aiu.edu.eg` only), e-mail verification with a 6-digit code, waiting-for-approval, appeal page for rejected or suspended accounts, forgot password.

**Student portal (`/app`)** — Dashboard (what needs your attention, upcoming sessions, stats), Explore skills (search and filters), Matches (ranked from your learning interests), Interests, Sessions (all / needs action / upcoming / completed / closed), Session details (accept, decline, reschedule, confirm, cancel, rate, no-show report, chat with the other student), Favourites, My skills (add, edit, archive, weekly slots), Wallet (balance and full credit ledger), Notifications, My profile, Settings (password, e-mail change, blocked users, data download, account deletion), and public profiles of other students.

**Admin panel (`/app/admin`)** — Overview, Verification queue (approve / reject with reason), Users (search, adjust credits, suspend, reactivate), Reports (resolve and optionally suspend), Appeals (accept / reject with note), Categories (add, rename, activate, deactivate), Credit policy (publish new version, history), Analytics & export (CSV link valid 15 minutes), Audit log.

**Font, theme and language** — the whole app and the landing page use the Cairo font. The small dock in the bottom corner has two buttons: the sun/moon button switches between light and dark mode, and the `EN` / `ع` button switches the language between English and Arabic (right-to-left layout). Both choices are saved in the browser and apply to the landing page and the app.

## Services from the project design

| Service | What it does in the app | Main files |
|---|---|---|
| S1 User & Account | Register, verify e-mail, login/logout, password reset, profile edit, change password/e-mail, delete account, export personal data | `src/routes/account.js`, `public/js/auth.js`, `public/js/student.js` |
| S2 Skill Management | Create/edit/archive skills, price per hour, level, format, weekly availability slots | `src/routes/skills.js`, `public/js/student.js` |
| S3 Search Service | Text search, category, weekday, max price, minimum rating, sorting | `src/routes/discovery.js`, `public/js/student.js` |
| S4 Session Management | Booking, 24 h request expiry, accept/decline, reschedule, cancel window, both-sides confirmation, 72 h auto-complete, no-show | `src/routes/sessions.js`, `public/js/student.js` |
| S5 Credit System | Append-only ledger, reserve on accept, refunds, transfer on completion, starter credits, admin adjustments | `src/routes/credits.js`, `src/util.js` |
| S6 Rating & Reputation | 1–5 star rating with review after a completed session, Bayesian reputation score | `src/routes/engagement.js`, `src/util.js` |
| S7 Verification & Moderation | Admin approval of new accounts, reports, suspensions, one-time appeals, audit log | `src/routes/admin.js`, `public/js/admin.js` |
| S8 Communication & Engagement | Chat inside each session, favourites, badges (1, 5, 10, 25 sessions taught), blocked users | `src/routes/engagement.js`, `src/routes/sessions.js` |
| S9 Notification Service | Notifications with kinds and mute settings, session reminders, 24 h expiry sweep / 72 h auto-complete | `src/routes/notifications.js`, `src/util.js` |
| S10 Configuration & Reporting | Categories, versioned credit policy, analytics, CSV export, audit log | `src/routes/admin.js`, `public/js/admin.js` |
| S11 Matching Service | Ranks teachers by your interests, category, rating and shared free slot; dismiss a suggestion | `src/routes/discovery.js`, `public/js/student.js` |

## Main rules

- Only `@aiu.edu.eg` e-mails can register. A new account must verify its e-mail and then be approved by an admin.
- New accounts start with the policy's starting credits (5 at launch). Prices are 1–3 credits per hour (policy version 1).
- When a teacher accepts a request, the learner's credits are reserved. Declining, cancelling at least 12 hours before the session, or a confirmed no-show gives the learner a refund.
- When both sides confirm the session is done, the credits move to the teacher and both sides can rate each other. A session auto-completes 72 hours after it ends if nobody confirms.
- A request the teacher does not answer within 24 hours expires and the reserved credits go back to the learner.
- Teacher reputation = (5 × 3.5 + sum of stars) / (5 + number of ratings), so a new teacher starts at 3.5.
- Every credit movement is a permanent row in the ledger. Admin actions are permanent rows in the audit log.
- Each suspended or rejected student can appeal once. Accepting the appeal reactivates the account.

## Project structure

```
Swapify-App/
├── server.js               HTTP server: static files + /api router + 60 s sweep timer
├── package.json            npm start / npm run reset, no dependencies
├── public/
│   ├── index.html          landing page
│   ├── app.html            the web app shell (single page app)
│   ├── css/site.css        landing styles
│   ├── css/app.css         app styles
│   └── js/
│       ├── core.js         router, api helper, ui helpers (icons, modals, toasts, formatting)
│       ├── auth.js         login, register, verify, pending, appeal, forgot password
│       ├── student.js      all student pages
│       ├── admin.js        all admin pages
│       ├── i18n.js         Arabic / English translation, right-to-left layout, light / dark theme
│       └── boot.js         app start (hash routing)
├── src/
│   ├── db.js               schema + connection (node:sqlite), restores the Supabase snapshot on start
│   ├── supabase.js         keeps a copy of the SQLite file in Supabase Storage (optional)
│   ├── pgmirror.js         copies the tables into Supabase Postgres so they show in Table Editor
│   ├── seed.js             demo data
│   ├── reset.js            deletes and re-creates the database
│   ├── router.js           tiny JSON router with auth checks
│   ├── util.js             shared rules: sweep, reputation, badges, notifications, audit
│   └── routes/
│       ├── account.js      S1  auth & profile
│       ├── skills.js       S2  skill listings & slots
│       ├── discovery.js    S3/S11 search, matches, interests, favourites, reviews, blocks, reports, appeals
│       ├── sessions.js     S4  booking, lifecycle, chat
│       ├── credits.js      S5  wallet & ledger
│       ├── engagement.js   S6/S8 ratings, badges
│       ├── admin.js        S7/S10 admin actions, analytics, export, audit
│       └── notifications.js S9 notifications & mute settings
├── supabase/
│   └── schema.sql          Postgres tables for Supabase Table Editor (run once in SQL Editor)
└── data/
    └── swapify.db          created on first start (SQLite, WAL mode)
```

## Database tables

`users`, `verification_codes`, `auth_tokens`, `revoked_tokens`, `categories`, `policy_versions`, `skills`, `availability`, `interests`, `favourites`, `match_dismissals`, `sessions`, `ledger`, `ratings`, `messages`, `notifications`, `notification_mutes`, `reports`, `appeals`, `audit_log`, `badges`, `blocks`, `exports`, `reminders`.

## Notes about the demo

- E-mail is not sent for real. Verification and password-reset codes are shown on the page in a "Demo e-mail preview" box, which is the only stand-in for an SMTP server.
- The admin CSV export link is a private random link stored in the database. It works for 15 minutes without logging in, and it is listed in the audit log.
- Passwords are stored as salted scrypt hashes (`node:crypto`). Login tokens are signed with HMAC-SHA256 (secret from `SWAPIFY_SECRET`, or a demo default) and expire after 7 days. Changing the password returns a fresh token for the current session; a password reset and logout put the old tokens in `revoked_tokens` until they expire.

## Deployment

The app is one Node process with no build step and no dependencies. The host's `PORT` variable is used automatically.

### Render (Blueprint)

The repo contains `render.yaml`, so Render can create the service, the disk and the environment variables in one step:

1. Push the repo to GitHub (public).
2. On <https://dashboard.render.com> choose **New → Blueprint** and pick this repository.
3. Render reads `render.yaml` and asks for approval. Click **Apply**.

What `render.yaml` sets up:

- Web service `swapify`, runtime Node 24.24.0, start command `npm start`.
- Persistent disk `swapify-data` (1 GB) mounted at `/var/data`.
- `SWAPIFY_DB=/var/data/swapify.db`, so the SQLite file lives on the disk and survives deploys and restarts.

Note: on Render a persistent disk needs a paid instance type (`plan: starter`). If you want the free instance type, delete the `disk:` block and the `SWAPIFY_DB` variable and set `plan: free`; the service then works, but the database is recreated from the seed data every time the service restarts or spins down after inactivity.

Manual setup without the Blueprint: **New → Web Service** → pick the repo → Runtime Node, Build Command empty, Start Command `npm start` → add a Disk with mount path `/var/data` → add env var `SWAPIFY_DB` = `/var/data/swapify.db` → Create.

### Railway

1. Create a project from the GitHub repo. Railway detects Node and runs `npm start`.
2. Add a Volume to the service and mount it at `/var/data`.
3. Add the variable `SWAPIFY_DB` = `/var/data/swapify.db`.

Without the variable and the volume, the database is created inside the ephemeral container filesystem and is lost on every redeploy.

### Vercel

The repo contains `vercel.json` and `api/index.js`, so Vercel can deploy it directly:

1. On <https://vercel.com/new> import the GitHub repo.
2. Keep the default settings and click **Deploy**. There is no build step. Environment variables are optional (only for the Supabase connection below).

What happens on Vercel:

- `public/` is served as static files, `/app` is rewritten to `app.html`, and every `/api/*` request runs `api/index.js` as a serverless function.
- Vercel has no persistent disk. Functions can only write inside `/tmp`, so when the `VERCEL` variable is set the app puts the database at `/tmp/swapify.db` instead of `data/`. The database starts again from the seed data on every cold start or new instance, so changes (new accounts, bookings) do not survive there.
- Login tokens are signed (HMAC-SHA256) instead of looked up in the database, so a login works on every instance. Every change to data (a new account, a booking, an admin action) still lives on one instance only, so on Vercel it can be missing on the next request. Logging out revokes the token on the instance that handled the request.
- If the data must stay between restarts, use Render with a disk or Railway with a volume, or connect Supabase (next section).

### Supabase

The app keeps its data in a SQLite file, so the Supabase connection saves a complete copy of that
file in a private Supabase Storage bucket and loads it again on start. It is off until the two
environment variables are set, so local runs work exactly the same without them.

1. Create a project on <https://supabase.com> (the free plan is enough).
2. In the dashboard open **Project Settings → API keys** and copy the **service_role** key (not the anon key).
3. Add these environment variables on the host (on Vercel: **Project → Settings → Environment Variables**, then redeploy):

| Variable | Value |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_SERVICE_KEY` | the `service_role` key |
| `SUPABASE_BUCKET` (optional) | bucket name, default `swapify` |

4. The first time the app saves, it creates the bucket `swapify` by itself if it does not exist.

What happens after that:

- On start (cold start on Vercel) the app downloads `swapify.db` from the bucket before it opens the database.
- After every successful change request (register, booking, admin action, …) it writes a fresh snapshot of the SQLite file to the bucket before answering the request. Normal page loads do not upload anything.

Tables in Supabase (Table Editor): the snapshot is a single file, so the Table Editor stays empty
until the tables are created once. Open **SQL Editor** in Supabase, paste the contents of
`supabase/schema.sql` and click **Run**. That creates the same 24 tables as Postgres tables with
row level security on. From then on, after every change the app also copies all its tables into
Postgres through the REST API (`src/pgmirror.js`), so the rows are visible and queryable in Table
Editor. The SQLite snapshot is still the copy the app loads on start.

Limits to know about: SQLite inside a serverless function is still one file per instance, so two warm
Vercel instances can overwrite each other's changes, and the newest upload wins. The app remains
good for the demo and the data now survives restarts and redeploys, but it is not a replacement for
moving the tables to Supabase Postgres (that would mean rewriting every query in `src/routes/`).

## Demo video checklist

1. Landing page, then register a new account → verify with the code → waiting page → approve it as admin → log in.
2. Student pages: dashboard, explore and filters, book a session, matches and interests, wallet ledger, my skills and slots, notifications, profile, settings.
3. Session lifecycle with two accounts: request → accept (credits reserved) → chat → both confirm (credits transferred) → rating.
4. Admin pages: verification, reports, appeals, users and credit adjustment, categories, credit policy, analytics, CSV export, audit log.
5. Log in as each demo type: active student, pending student, rejected student (appeal), admin.
