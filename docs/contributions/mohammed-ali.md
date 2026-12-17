# Mohammed Mohammed Ali — Developer

**Owns:** FR17–FR20 (messaging, favourites, account settings, session details) · subsystem S8

## Implemented

- `backend/routes_sessions.py` (social half) — session-scoped messaging with unread counters, blocking,
  favourites with next free slot, report submission, public profile projection.
- `backend/routes_auth.py` — password change, email-notification toggle, delete-account guard.
- `web/assets/js/views-app.js` — messages page (thread list + conversation), favourites page, profile page,
  report form, the chat panel on the session page.

## Pages
`#/messages` · `#/favorites` · `#/profile/:id` · `#/report` · chat panel in `#/sessions/:id`

## Verification
`tests/test_api.py` section 8 (message send, thread list, block prevents delivery, unblock) and section 9.
