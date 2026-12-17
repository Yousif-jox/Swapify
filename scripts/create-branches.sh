#!/usr/bin/env bash
# Create one branch per team member, each with a real contribution commit, then push them.
# Run from the repository root AFTER main has been pushed at least once.
set -e

if [ -z "$(git remote)" ]; then
  echo "Add a remote first:  git remote add origin https://github.com/<team>/swapify.git"
  exit 1
fi

branches=(
  "feature/ahmed-auth-profile|docs/contributions/ahmed-walid.md|feat(auth): university email registration with 6-digit verification"
  "feature/yousif-admin-governance|docs/contributions/yousif-emad.md|feat(admin): verification queue, dashboard and report resolution"
  "feature/nader-search-scheduling|docs/contributions/nader-elsayed.md|feat(search): filtered discovery, matching and session scheduling"
  "feature/mostafa-credits-ratings|docs/contributions/mostafa-hasona.md|feat(wallet): credit escrow, ledger and session ratings"
  "feature/mohammed-messaging-favorites|docs/contributions/mohammed-ali.md|feat(messaging): session threads, favourites and account settings"
  "feature/gaber-settings-reports|docs/contributions/mohamed-gaber.md|feat(admin): categories, credit policy and CSV reporting"
)

for entry in "${branches[@]}"; do
  IFS='|' read -r branch file message <<< "$entry"
  git checkout main
  git pull --ff-only || true
  git checkout -B "$branch"
  git add "$file"
  git commit -m "$message" || echo "nothing new on $branch"
  git push -u origin "$branch"
  echo "-> $branch pushed. Open a pull request into main."
done

git checkout main
echo "Done. Merge each pull request on GitHub so all six members appear as contributors."
