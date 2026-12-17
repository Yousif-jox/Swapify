# Mostafa Ibrahem Hasona — Developer

**Owns:** FR9–FR12 (credits, history, completion, ratings) · subsystem S6

## Implemented

- `backend/core.py` — credit primitives: `reserve_credits`, `refund_credits`, `transfer_credits`,
  `grant_starting_credits`, `adjust_credits`, plus the ledger writer `add_tx`.
- `backend/routes_sessions.py` — accept (escrow reservation), dual confirmation, credit transfer on
  completion, no-show refund, rating submission with duplicate protection, wallet endpoint.
- `backend/core.py` — `evaluate_badges()` (1 / 5 / 10 completed sessions).
- `web/assets/js/views-app.js` — wallet page with transaction history, the rating widget on the session page.

## Pages
`#/wallet` · `#/sessions/:id` (credits card, confirm, no-show, rating)

## Verification
`tests/test_api.py` sections 7, 10, 11, 17 (reserve, refund release, rating rules, balance guard).
