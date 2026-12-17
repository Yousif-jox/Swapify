# Traceability — requirement → backend → page → database

Every functional requirement from the proposal and PM1 is implemented. Use this table when grading the
bonus and when recording the demo video: pick a row, open the page, and the behaviour is observable.

Legend: **Page** = hash route in the running app · **API** = endpoint in `backend/` · **Table** = SQLite
table that stores the change · **Owner** = the team member who owns the requirement.

---

## FR1 — Manage Authentication (Ahmed)

| Req | Behaviour in the product | Page | API | Table |
|---|---|---|---|---|
| 1.1 | Register with university email + password | `#/register` | `POST /api/auth/register` | `users` |
| 1.2 | Reject any email outside `@aiu.edu.eg` (server-side, not just a UI hint) | `#/register` | same | — |
| 1.3 | 6-digit code, valid 10 minutes, resend supported | `#/verify` | `POST /api/auth/verify`, `/api/auth/resend` | `verification_codes`, `email_outbox` |
| 1.4 | Login with email + password | `#/login` | `POST /api/auth/login` | `auth_tokens` |
| 1.5 | Password reset through an emailed link | `#/forgot`, `#/reset` | `POST /api/auth/forgot`, `/api/auth/reset` | `reset_tokens` |
| 1.6 | 15-minute lock after 5 consecutive failed attempts | `#/login` | `POST /api/auth/login` (`locked_until`) | `users.failed_attempts / locked_until` |

## FR2 — Manage Profile (Ahmed)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 2.1 | Profile: name, faculty, year, bio, avatar colour | `#/settings` | `PATCH /api/me/profile` | `users` |
| 2.2 | Edit any field at any time | `#/settings` | same | `users` |
| 2.3 | Profile shows offered skills, average rating, completed sessions | `#/profile/:id` | `GET /api/users/{id}` | `skills`, `ratings`, `sessions` |

## FR3 — Manage Offered Skills (Ahmed)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 3.1 | Add skills with name, category, level, description, credit cost | `#/my-skills` | `POST /api/skills` | `skills` |
| 3.2 | Edit an offered skill | `#/my-skills` | `PATCH /api/skills/{id}` | `skills` |
| 3.3 | Delete only when no pending session exists (otherwise 400 with a reason) | `#/my-skills` | `DELETE /api/skills/{id}` | `skills`, `sessions` |
| 3.4 | Weekly availability slots per skill | `#/my-skills` (7-day grid) | `POST /api/skills/{id}/slots`, `DELETE /api/slots/{id}` | `availability` |

## FR4 — Manage Learning Interests (Ahmed)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 4.1 | Add a skill I want to learn | `#/interests` | `POST /api/interests` | `interests` |
| 4.2 | Remove an interest | `#/interests` | `DELETE /api/interests/{id}` | `interests` |
| 4.3 | Interests are the input of the matcher (response reports how many teachers match) | `#/interests` | `POST /api/interests` → `find_matches()` | `interests` |

## FR5 — Search Skills (Nader)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 5.1 | Partial, case-insensitive search over title, description and category | `#/search` | `GET /api/search?q=` | `skills`, `users`, `categories` |
| 5.2 | Filters: category, minimum rating, available day | `#/search` (filter bar) | `GET /api/search?category=&min_rating=&day=` | `skills`, `availability`, `users` |
| 5.3 | Each result shows teacher, rating, credit cost, profile link | `#/search` (cards) | same | `users`, `ratings` |
| 5.4 | "No results" message plus related skills | `#/search` empty state | same (`related` array) | `skills` |

## FR6 — Match Students (Nader)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 6.1 | Match interests to teachers whose offered skills match | `#/matching` | `GET /api/matches` | `interests`, `skills` |
| 6.2 | Rank by rating first, then availability overlap | `#/matching` (score badge) | `find_matches()` in `routes_skills.py` | `users.reputation`, `availability` |
| 6.3 | Up to 10 recommendations | `#/matching` | `GET /api/matches` (`limit=10`) | — |
| 6.4 | Dismiss a match permanently | `#/matching` (Dismiss) | `POST /api/matches/{id}/dismiss` | `dismissed_matches` |

## FR7 — Schedule Sessions (Nader)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 7.1 | Request a session by choosing a free slot | `#/skills/:id` → "Request this session" | `POST /api/sessions` | `sessions` |
| 7.2 | Accept/decline; auto-expire after 48 hours | `#/sessions?tab=requests`, `#/sessions/:id` | `POST /api/sessions/{id}/accept`, `/decline`; `expire_stale_requests()` | `sessions.status / responded_at` |
| 7.3 | Two sessions cannot book the same slot | `#/skills/:id` (slot disappears after booking) | `POST /api/sessions` (clash check → 409) | `sessions` |
| 7.4 | Either side can cancel ≥ 12 hours before the start | `#/sessions/:id` (Cancel) | `POST /api/sessions/{id}/cancel` | `sessions`, `credit_tx` |

## FR8 — Send Notifications (Nader)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 8.1 | Notification on request, accept, decline, cancel | `#/notifications`, bell badge | `notify()` in `core.py` | `notifications` |
| 8.2 | Reminder 24 hours before a session | `#/notifications` | `_reminders()` on `GET /api/notifications` | `notifications` |
| 8.3 | In-app list with read/unread state | `#/notifications` | `GET /api/notifications`, `POST /api/notifications/read` | `notifications.is_read` |

## FR9 — Manage Credits (Mostafa)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 9.1 | Starting credits (policy value, default 3) on approval | `#/wallet` | `POST /api/admin/accounts/{id}/review` → `grant_starting_credits()` | `users.credits_available`, `credit_tx` |
| 9.2 | Reserve the cost when the teacher accepts | `#/sessions/:id` | `POST /api/sessions/{id}/accept` → `reserve_credits()` | `users.credits_reserved`, `credit_tx` |
| 9.3 | Transfer reserved credits on completion | `#/sessions/:id` | `POST /api/sessions/{id}/confirm` → `transfer_credits()` | `credit_tx`, `users` |
| 9.4 | Block a booking when the balance is too low | `#/skills/:id` (inline error) | `POST /api/sessions` → 400 | — |

## FR10 — Track Credit History (Mostafa)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 10.1 | Show available and reserved credits | `#/wallet` | `GET /api/wallet` | `users` |
| 10.2 | Transaction history (date, session, amount, sign) | `#/wallet` | `GET /api/wallet` | `credit_tx` |
| 10.3 | Refund on cancellation or reported no-show | `#/sessions/:id` | `cancel`, `no-show` → `refund_credits()` | `credit_tx`, `users` |

## FR11 — Complete Sessions (Mostafa)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 11.1 | Both confirm after the scheduled end time | `#/sessions/:id` | `POST /api/sessions/{id}/confirm` | `sessions.learner_confirmed / teacher_confirmed` |
| 11.2 | Learner reports a no-show within 24 hours | `#/sessions/:id` | `POST /api/sessions/{id}/no-show` | `sessions.status = no_show` |
| 11.3 | Upcoming and past sessions with status | `#/sessions` (3 tabs) | `GET /api/sessions?scope=` | `sessions` |

## FR12 — Rate Users (Mostafa)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 12.1 | 1–5 stars after a completed session | `#/sessions/:id` | `POST /api/sessions/{id}/rate` | `ratings` |
| 12.2 | Optional review, maximum 300 characters (enforced server-side) | same | same | `ratings.review` |
| 12.3 | Only one rating per session | same (widget disappears after submit) | same → 400 | `ratings.session_id UNIQUE` |

## FR13 — Verify Student Accounts (Yousif)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 13.1 | Admin sees the pending queue | `#/admin/accounts` | `GET /api/admin/users?status=pending_approval` | `users.status` |
| 13.2 | Approve, or reject with a mandatory reason | `#/admin/accounts` (Approve/Reject) | `POST /api/admin/accounts/{id}/review` | `users.status / rejection_reason` |
| 13.3 | Unverified users are restricted (login blocked with a specific message) | `#/login` | `POST /api/auth/login` → 403 | `users.status` |

## FR14 — Monitor User Activity (Yousif)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 14.1 | Dashboard: users, sessions, average rating | `#/admin` | `GET /api/admin/overview` | aggregate queries |
| 14.2 | Log of key actions (login, booking, credit transfer, admin decisions) | `#/admin/activity` | `GET /api/admin/activity`, `/audit` | `activity_log` |
| 14.3 | Suspend and reactivate accounts | `#/admin/accounts` | `POST /api/admin/users/{id}/suspend` | `users.status`, `auth_tokens` |

## FR15 — Manage Reports and Complaints (Yousif)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 15.1 | Report a user or a session with a reason | `#/report` | `POST /api/reports` | `reports` |
| 15.2 | Admin marks resolved or dismissed | `#/admin/reports` | `POST /api/admin/reports/{id}/resolve` | `reports.status` |
| 15.3 | Admin adjusts credits while resolving | same modal ("Credit adjustment") | same → `adjust_credits()` | `credit_tx`, `reports.credit_delta` |
| 15.4 | Reporter is notified of the outcome | `#/notifications` | `notify()` inside resolve | `notifications` |

## FR16 — Manage Reputation Score (Yousif)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 16.1 | Reputation recalculated after every rating | `#/profile/:id` | `recalc_reputation()` | `users.reputation / rating_count` |
| 16.2 | Score shown on the profile and in search results | `#/search`, `#/profile/:id` | `GET /api/search`, `GET /api/users/{id}` | `users` |
| 16.3 | Users below 2.5 after ≥ 5 ratings are flagged to the admin | `#/admin` ("Flagged users") | `GET /api/admin/overview` | `users`, `notifications` |

## FR17 — Manage Messaging (Mohammed)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 17.1 | Message exchange between users sharing a requested/accepted/completed session | `#/messages`, `#/sessions/:id` | `GET|POST /api/messages/{sessionId}` | `messages` |
| 17.2 | Unread message count in the sidebar and top bar | shell badge | `GET /api/messages/threads` | `messages.is_read` |
| 17.3 | Block a user so their messages are not delivered | `#/sessions/:id` (block button) | `POST|DELETE /api/users/{id}/block` | `blocks` |

## FR18 — Manage Favorites (Mohammed)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 18.1 | Save a teacher | `#/profile/:id`, skill page | `POST /api/favorites/{id}` | `favorites` |
| 18.2 | Remove a teacher | `#/favorites` | `DELETE /api/favorites/{id}` | `favorites` |
| 18.3 | Favourites list shows rating and next free slot | `#/favorites` | `GET /api/favorites` | `favorites`, `users`, `availability` |

## FR19 — Manage Account Settings (Mohammed)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 19.1 | Change password after entering the current one | `#/settings` | `POST /api/me/password` | `users.password_hash` |
| 19.2 | Turn email notifications on/off | `#/settings` (switch) | `PATCH /api/me/settings` | `users.email_notifications` |
| 19.3 | Delete account only when no pending sessions | `#/settings` (danger zone) | `DELETE /api/me` | `users` (cascade) |

## FR20 — Manage Session Details (Mohammed)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 20.1 | Teacher adds a meeting link or location | `#/sessions/:id` (Edit) | `PATCH /api/sessions/{id}/details` | `sessions.meeting_link / location` |
| 20.2 | Both participants see it on the session page | `#/sessions/:id` | `GET /api/sessions/{id}` | same |
| 20.3 | Learner adds the topic before the session | `#/sessions/:id` (topic form) | `PATCH /api/sessions/{id}/details` | `sessions.topic` |

## FR21 — Manage Skill Categories (Gaber)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 21.1 | Add a category | `#/admin/settings` | `POST /api/admin/categories` | `categories` |
| 21.2 | Rename, or delete only when unused | `#/admin/settings` | `PATCH|DELETE /api/admin/categories/{id}` | `categories`, `skills` |
| 21.3 | Every skill must belong to a valid category | `#/my-skills` (add/edit form) | `POST|PATCH /api/skills` → 400 | `skills.category_id` |

## FR22 — Configure Credit Policy (Gaber)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 22.1 | Set the starting credits for new users | `#/admin/settings` | `PUT /api/admin/policy` | `settings.starting_credits` |
| 22.2 | Set min/max cost per hour; skills outside the range are rejected | `#/admin/settings`, `#/my-skills` | `PUT /api/admin/policy`, `POST /api/skills` | `settings`, `skills` |
| 22.3 | Applies to new accounts/sessions only and is recorded in the log | `#/admin/activity` | `PUT /api/admin/policy` → `log_activity()` | `activity_log` |

## FR23 — Generate Admin Reports (Gaber)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 23.1 | Summary of registrations, sessions, credits exchanged | `#/admin/summary` | `GET /api/admin/summary` | aggregates |
| 23.2 | Filter by date range | `#/admin/summary` (From/To + Generate) | same (`?from=&to=`) | — |
| 23.3 | Export the summary as a CSV file | `#/admin/summary` → "Export CSV" | `GET /api/admin/export.csv` | — |

## FR24 — Manage Achievements (Gaber)

| Req | Behaviour | Page | API | Table |
|---|---|---|---|---|
| 24.1 | Badge after 1, 5 and 10 completed teaching sessions | `#/profile/:id`, `#/home` | `evaluate_badges()` on completion | `badges` |
| 24.2 | Badges displayed on the profile | `#/profile/:id` | `GET /api/users/{id}` | `badges` |
| 24.3 | Notification when a badge is earned | `#/notifications` | `notify()` in `evaluate_badges()` | `notifications` |

---

## Non-functional requirements

| NFR | Where it is implemented | How to verify in the demo |
|---|---|---|
| NFR1 Performance | Indexed queries (`db.py`), slot expansion limited to 14 days, `LIMIT` on every list | Pages render from a single API call; search returns instantly |
| NFR2 Security | `hash_password()` (PBKDF2-SHA256, 120k iterations, per-user salt), HttpOnly session cookie, 30-minute idle expiry, `require_role`, ownership checks, domain validation | Show the `users` table: no plaintext password. Try `/api/admin/overview` as a student → 403 |
| NFR3 Usability | Every empty state has a next action; inline validation; 6-box code input with paste support | Register → book → rate without instructions |
| NFR4 Reliability | Credits mutate only inside a transaction; balance can never go negative; reserved credits always released | Cancel a confirmed session → reserved credits return |

---

## User stories (sprint 1 snapshot from PM1)

| Story | Implemented in |
|---|---|
| US-01 register with university email | `#/register`, `POST /api/auth/register` |
| US-02 verify email code | `#/verify`, `POST /api/auth/verify` |
| US-03 login and reset password | `#/login`, `#/forgot`, `#/reset` |
| US-04 create and edit profile | `#/settings` |
| US-05 add/edit/delete skills | `#/my-skills` |
| US-06 weekly availability | `#/my-skills` day grid |
| US-07 learning interests | `#/interests` |
| US-08 search with filters | `#/search` |
| US-09 recommended teachers | `#/matching` |
| US-10 request a session | `#/skills/:id` → booking panel |
| US-11 accept/decline/cancel | `#/sessions/:id` |
| US-12 session notifications | `#/notifications` |
| US-13 starting credits and balance | `#/wallet` |
| US-14 automatic reserve/transfer | accept → confirm flow |
| US-15 credit history | `#/wallet` transactions |
| US-16 confirm completion / no-show | `#/sessions/:id` actions |
| US-17 rate the teacher | `#/sessions/:id` rating widget |
| US-18 reputation score | `#/profile/:id`, `#/search` |
| US-19 approve/reject accounts | `#/admin/accounts` |
| US-20 dashboard and activity log | `#/admin`, `#/admin/activity` |
| US-21 report a user or session | `#/report` |
| US-22 resolve reports, adjust credits | `#/admin/reports` |
| US-23 messaging with block | `#/messages`, `#/sessions/:id` |
| US-24 favourites | `#/favorites` |
| US-25 password and notification settings | `#/settings` |
| US-26 meeting link / topic | `#/sessions/:id` details |
| US-27 manage categories | `#/admin/settings` |
| US-28 starting credits and price limits | `#/admin/settings` policy form |
| US-29 exportable summary report | `#/admin/summary` + CSV |
| US-30 badges | profile + notifications |
| US-31 integration testing | `tests/test_api.py` (82 assertions) |
