# Ahmed Walid Ahmed — Scrum Master

**Owns:** FR1–FR4 (authentication, profile, offered skills, learning interests) · subsystem S1

## Implemented

- `backend/routes_auth.py` — registration restricted to `@aiu.edu.eg`, 6-digit email code with 10-minute
  TTL, login with a 15-minute lockout after 5 failures, password reset by token, profile editing,
  account settings and guarded account deletion.
- `backend/routes_skills.py` (skills + interests half) — create/edit/delete an offered skill with policy
  validation, weekly availability slots, learning interests feeding the matcher.
- `web/assets/js/views-public.js` — landing page, login, 3-step registration, code entry, forgot/reset pages.
- `web/assets/js/views-app.js` — My skills page with the 7-day availability grid, interests page, settings page.

## Pages
`#/` · `#/login` · `#/register` · `#/verify` · `#/forgot` · `#/reset` · `#/my-skills` · `#/interests` · `#/settings`

## Verification
`python3 tests/test_api.py` sections 2 and 4 (domain rejection, code verification, lockout) plus the
skill/policy checks in section 5.
