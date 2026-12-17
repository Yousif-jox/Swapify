#!/usr/bin/env bash
# Swapify - start the app (frontend + backend + SQLite) on http://localhost:8000
set -e
cd "$(dirname "$0")"

PORT="${PORT:-8000}"

if [ ! -f backend/swapify.db ]; then
  echo "First run: creating and seeding the database..."
  python3 backend/seed.py --reset
fi

echo "Starting Swapify on http://localhost:$PORT"
PORT="$PORT" python3 backend/server.py
