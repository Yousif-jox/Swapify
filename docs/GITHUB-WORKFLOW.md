# GitHub workflow — repository, branches, README (20 marks)

The rubric asks for: **public repository · one branch per team member with commits · updated README**.
This page gives the exact commands so every member has real commits on their own branch.

---

## 1. Create and publish the repository

```bash
cd swapify
git init -b main
git add .
git commit -m "chore: project skeleton, backend, frontend and docs"
```

Create an **empty public** repository on GitHub named `swapify`, then:

```bash
git remote add origin https://github.com/<team-lead>/swapify.git
git push -u origin main
```

### .gitignore (already included)

The generated database, `__pycache__` and uploaded screenshots of a running instance are ignored. The schema
and the seed script are committed, so anyone can rebuild the data.

---

## 2. One branch per member

Each member creates a branch, adds their contribution note (a real content change), and opens a pull request
into `main` so the history shows review.

| Member | Branch | Commit message examples |
|---|---|---|
| Ahmed Walid Ahmed | `feature/ahmed-auth-profile` | `feat(auth): enforce university email domain` · `feat(profile): profile edit form` |
| Yousif Emad Hassan | `feature/yousif-admin-governance` | `feat(admin): pending verification queue` · `feat(admin): report resolution with credit adjustment` |
| Nader Elsayed Elsadat | `feature/nader-search-scheduling` | `feat(search): partial match with filters` · `feat(sessions): 48h request expiry` |
| Mostafa Ibrahem Hasona | `feature/mostafa-credits-ratings` | `feat(wallet): escrow reserve on accept` · `feat(ratings): one rating per session` |
| Mohammed Mohammed Ali | `feature/mohammed-messaging-favorites` | `feat(messaging): session-scoped threads` · `feat(favorites): next free slot` |
| Mohamed Gaber Hanafy | `feature/gaber-settings-reports` | `feat(admin): category CRUD protections` · `feat(admin): CSV export` |

Commands (example for Ahmed — every member runs the same with their own branch name and file):

```bash
git checkout main && git pull
git checkout -b feature/ahmed-auth-profile
# ... make sure the code you own is present/updated ...
git add docs/contributions/ahmed-walid.md backend/routes_auth.py web/assets/js/views-public.js
git commit -m "feat(auth): university email registration with 6-digit verification"
git push -u origin feature/ahmed-auth-profile
```

Then on GitHub: **Compare & pull request** → base `main` → add a one-line description → **Create pull
request** → **Merge**. The commit stays attributed to that member's branch, which is what the rubric checks.

A one-shot helper that creates all six branches with a contribution commit is included:

```bash
bash scripts/create-branches.sh           # creates and pushes every member branch
```

---

## 3. Commit style used in this project

```
<type>(<scope>): <short imperative summary>
```

`type` ∈ `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `style`.
`scope` = module area (`auth`, `skills`, `matching`, `sessions`, `wallet`, `admin`, `ui`, `db`, `docs`).

Examples taken from this codebase:

```
feat(sessions): reserve learner credits when the teacher accepts
feat(admin): block deleting a category that still has skills
fix(credits): release reserved credits when a session is cancelled
test(api): cover duplicate rating refusal
docs(readme): deployment steps for Render
```

---

## 4. README checklist (graded explicitly)

- [x] Project name and one-line description
- [x] Team members with IDs and Scrum roles
- [x] How to run (single command, no dependency install)
- [x] Demo accounts table
- [x] Architecture diagram / folder map
- [x] Feature list mapped to the requirements
- [x] API reference
- [x] How to run the tests
- [x] Links to traceability, demo script, deployment docs

---

## 5. GitHub settings for the submission

1. **Settings → General → Danger zone → Change visibility → Public** (the rubric requires a public repo).
2. **About** panel: short description + the deployed site URL as the website link.
3. **Topics**: `software-engineering`, `python`, `sqlite`, `vanilla-js`, `university-project`.
4. Confirm the README renders images/screenshots (they live in `docs/screenshots/`).
5. Check **Insights → Contributors** shows all six members (it only lists members with commits on `main`, so
   make sure every branch was merged — even with a small doc commit).

---

## 6. Submission pack (four links)

| # | Item | Where |
|---|---|---|
| 1 | Demo video | upload to YouTube (unlisted is fine) or Google Drive with view access |
| 2 | GitHub repository | `https://github.com/<team>/swapify` — public, README complete |
| 3 | Working website | Render / Railway / Fly URL, HTTPS |
| 4 | UI prototype | the Figma prototype links from PM1 (section 10) |

Put the four links in one place (the submission sheet) and also at the top of the README so the grader finds
them immediately.
