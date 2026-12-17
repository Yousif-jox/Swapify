# Demo video script (20 marks)

The rubric asks the video to explain **website functionality, backend code, database changes live, and
every user type**. This script is ordered exactly like the rubric, so the grader can tick each item.

**Preparation (5 minutes before recording)**

1. `python3 backend/seed.py --reset` → clean demo data.
2. Open three browser windows side by side:
   - Window A: the app (`http://localhost:8000`)
   - Window B: a terminal in `swapify/`
   - Window C: a database viewer — easiest is the terminal command below, or DB Browser for SQLite.

```bash
# watch the sessions table live while you click in the UI
watch -n 1 "sqlite3 backend/swapify.db \
  'select id,status,learner_id,teacher_id,starts_at,credit_cost from sessions order by id desc limit 6;'"
```

3. Have the demo accounts ready (copy/paste):
   - learner `mohammed.abdelhamid.2025@aiu.edu.eg` / `Student@123`
   - teacher `mostafa.hasona@aiu.edu.eg` / `Student@123`
   - admin `admin@aiu.edu.eg` / `Admin@123`
4. Keep the terminal font large enough to read on video (16–18 pt).

Total target length: **7–9 minutes**.

---

## 0:00 – 0:40 · Intro and architecture (20 s of slides, 20 s of file tree)

> "This is Swapify, the student skill exchange platform from our PM1. Students earn credits by teaching and
> spend them learning. The implementation has three layers: a vanilla JS single-page frontend, a Python
> HTTP API with 60 endpoints, and a SQLite database with 18 tables."

Show: `swapify/` tree → `backend/` modules → `web/assets/js/` → `tests/`.

## 0:40 – 1:40 · Landing page and every page is real

- Scroll the landing page: live statistics loaded from `GET /api/public/landing` (students, skills, sessions,
  average rating), categories, top teachers, reviews, FAQ accordion.
- Say: "Every number here is a SQL aggregate, not hardcoded."
- Click **Join for free**.

## 1:40 – 3:00 · User type 1: the student (registration → approval)

1. Register with a real-looking email: `demo.student2025@aiu.edu.eg`, password `Passw0rd1`.
2. Show the "code sent" screen — point at the **demo code box** and explain: "there is no SMTP on a student
   server, so the code is displayed and written to `email_outbox`; with credentials it would be emailed."
3. Type the code → **email verified** modal.
4. Try to sign in → red banner: *"waiting for admin approval"* (FR13.3).
5. Switch window: sign in as **admin** → `Accounts` → the new account is at the top of the queue → **Approve**.
6. Switch back, sign in as the student → dashboard.

**Database moment (rubric: "run an action and show the change live")**

```bash
sqlite3 backend/swapify.db "select email,status,credits_available from users where email like 'demo.%';"
sqlite3 backend/swapify.db "select type,amount,note from credit_tx order by id desc limit 3;"
```
> "Approval flipped `status` to `active` and inserted a `grant` of 3 credits — the same row the wallet shows."

## 3:00 – 5:00 · Features of the student experience

1. **Search**: type `py` → partial, case-insensitive; change category and rating filters; type `zzz` → "no
   results" plus related skills (FR5.4).
2. **Skill page**: open *Python from Zero*, point at price in credits, teacher rating, reviews, free slots.
3. **Booking**: pick a slot, write a topic, **Request this session** → session page shows *Awaiting reply*.
4. **Teacher window**: sign in as `mostafa.hasona@aiu.edu.eg` → `Sessions → Requests to answer` → **Accept**.
5. Back to the learner: **Wallet** → 3 credits now **reserved**, transaction row `reserve -3`.
6. **Messaging**: send a message on the session page; the teacher sees the unread badge and replies.
7. **Teacher adds the meeting link** → learner refreshes and sees it (FR20).
8. **Rating**: open a completed session that still awaits a rating → 5 stars + review → toast, then the
   rating appears on the teacher's profile and moves their average (FR12, FR16).

```bash
sqlite3 backend/swapify.db "select session_id,stars,review from ratings order by id desc limit 2;"
sqlite3 backend/swapify.db "select full_name,reputation,rating_count from users where id=(select ratee_id from ratings order by id desc limit 1);"
```
> "One insert into `ratings` and the reputation columns were recalculated in the same transaction."

## 5:00 – 5:40 · User type 2: the teacher

- `My skills` → add a skill (show the policy rejection: type `99` credits → validation error, FR22.2),
  then add availability on a day → the slot appears in the grid and immediately becomes bookable.
- Show the 7-day availability grid and delete a slot.

## 5:40 – 7:00 · User type 3: the admin

- **Overview**: students, pending approvals, sessions, completion rate, average rating, 7-day activity chart,
  flagged users.
- **Accounts**: suspend a student → that student's login is refused; reactivate.
- **Reports**: open a complaint, resolve it with a resolution note and a credit adjustment of `+1` → the
  reporter receives a notification and the adjustment appears in the target's wallet history.
- **Platform settings**: add a category, try to delete a category that is in use (blocked), change the
  starting credits from 3 to 4 → explain it only affects new accounts (FR22.3).
- **Summary report**: date range → numbers by category → **Export CSV** → open the file in Excel.

```bash
sqlite3 backend/swapify.db "select action,detail,created_at from activity_log order by id desc limit 5;"
```
> "Every admin decision is written to `activity_log`, which is what the audit trail page reads."

## 7:00 – 8:00 · Backend code walkthrough

Open the files in this order and point at the 10-line block each time:

| File | Say this |
|---|---|
| `backend/server.py` | "One router table, one dispatcher. Each request opens its own SQLite connection, resolves the session cookie, calls the handler and serialises JSON. Errors are caught centrally." |
| `backend/routes_auth.py` | "Registration validates the domain against the `settings` table, hashes the password with PBKDF2 and 120k iterations, and issues a 10-minute code." |
| `backend/routes_sessions.py` → `accept` | "This is the escrow: check the learner's balance, subtract from available, add to reserved, write a `reserve` ledger row — all inside one transaction." |
| `backend/routes_sessions.py` → `confirm_completion` | "Both sides must confirm; only then do reserved credits move to the teacher and the badge engine runs." |
| `backend/core.py` → `recalc_reputation` | "Reputation is a recalculated column, never a cached client value." |
| `backend/routes_admin.py` → `export_csv` | "The CSV is generated server-side with the standard library and served as a download." |

## 8:00 – 8:30 · Tests and closing

```bash
python3 tests/test_api.py
```

> "82 assertions run against the live server: domain rejection, lockout, escrow, refunds, duplicate-rating
> refusal, suspension, CSV export and the delete-account guard. All green."

Close with the four submission links on screen: repository, deployed site, prototype, this repository's
`README.md`.

---

## Checklist used while editing the video

- [ ] Every page of the app appears at least once
- [ ] All three user types log in and show their own pages
- [ ] One database change shown **live** next to the UI action
- [ ] Backend code explained with the file and the logic, not just "this is the backend"
- [ ] Landing page shown (it is part of the frontend mark)
- [ ] Video length under 10 minutes, sound audible, no cut-off text
- [ ] Link to the video added to the submission sheet / README
