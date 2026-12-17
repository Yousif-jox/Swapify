# Deployment — free hosting (20 marks)

The app is one Python process with no third-party packages, so it runs anywhere Python 3.9+ exists.
Three free options, from easiest to most flexible.

> **Important for any host:** SQLite writes to a file. On hosts with an *ephemeral* filesystem
> (Render free web services, Railway without a volume) the database resets on every redeploy or restart.
> For a graded demo that is usually fine — the app re-seeds on first boot — but if you want persistence add
> a disk/volume as described below.

---

## Option A — Render (recommended, free, HTTPS included)

1. Push the project to GitHub (see `GITHUB-WORKFLOW.md`).
2. On [render.com](https://render.com) → **New → Web Service** → connect the repository.
3. Settings:
   - **Runtime**: Python 3
   - **Build command**: `pip install -r requirements.txt` (the file is empty on purpose — no dependencies)
   - **Start command**: `python backend/server.py`
   - **Environment variable**: `PORT` is injected by Render automatically; the server already reads it.
4. Deploy. First boot creates and seeds `backend/swapify.db`.
5. Optional persistence: **Disks → Add Disk**, mount path `/opt/render/project/src/swapify/backend`,
   size 1 GB. Set the environment variable `SWAPIFY_DB=/opt/render/project/src/swapify/backend/swapify.db`.

Free tier note: the instance sleeps after inactivity; the first request after sleep takes ~30 s. Open the
site once before the demo video.

## Option B — Railway

1. **New Project → Deploy from GitHub repo**.
2. Railway detects Python; set **Start command** to `python backend/server.py`.
3. **Variables**: `PORT` is provided automatically.
4. Add a **Volume** mounted at `/app/swapify/backend` and set `SWAPIFY_DB=/app/swapify/backend/swapify.db` for
   persistence.
5. **Settings → Networking → Generate domain** to get the public HTTPS URL.

## Option C — PythonAnywhere (always-on free tier)

1. Upload the project (Files → Upload a zip, then `unzip swapify.zip` in a Bash console).
2. **Web → Add a new web app → Manual configuration → Python 3.10**.
3. Edit the WSGI file so the whole app is served by one callable — add this to `flask_app.py`-style WSGI:

```python
import sys
sys.path.insert(0, '/home/<user>/swapify/backend')
import db, seed, os
if not os.path.exists(db.DB_PATH):
    db.init_db(); seed.run()
from server import Handler            # reuse the same handler
from http.server import BaseHTTPRequestHandler

# PythonAnywhere serves WSGI, so expose a tiny shim that replays the request
# through our handler is overkill: easier to run the app as a "manual" server.
```

PythonAnywhere's free tier does not give you a raw port, so the simplest reliable route there is to run the
server in a **Bash console** and expose it through `python3 backend/server.py` for the demo, or use Option A/B
for the graded link. (If your instructor requires PythonAnywhere specifically, ask for the Always-on task
feature and start `python3 backend/server.py` from a task.)

---

## Option D — Docker (any host: Fly.io, Koyeb, your own VPS)

`Dockerfile` is included:

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY . /app
ENV PORT=8000 SWAPIFY_DB=/data/swapify.db
VOLUME ["/data"]
EXPOSE 8000
CMD ["python", "backend/server.py"]
```

```bash
docker build -t swapify .
docker run -p 8000:8000 -v swapify-data:/data swapify
```

Fly.io free allowance works well:

```bash
fly launch --no-deploy      # accept the generated fly.toml, set internal_port = 8000
fly volumes create swapify_data --size 1
fly deploy
```

---

## Before you submit the link

- [ ] The hosted URL opens the landing page over **HTTPS**
- [ ] `https://your-app/api/health` returns `{"status": "ok", ...}`
- [ ] You can sign in with all three demo accounts
- [ ] One booking can be made end to end (some hosts block outbound mail — the code is shown on screen anyway)
- [ ] The link in the submission sheet is the **public** URL, not the dashboard URL
- [ ] Keep the free instance warm for 10 minutes before recording the demo video

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Address already in use` | another process on the port | `PORT=8080 python3 backend/server.py` |
| Blank page, 404 on `/assets/…` | server started from the wrong directory | always run from the project root (`./run.sh`) |
| `no such table: users` | database file missing | `python3 backend/seed.py --reset` |
| Data resets after redeploy | ephemeral filesystem | add a disk/volume and set `SWAPIFY_DB` |
| Login says "waiting for admin approval" | fresh database, account not approved yet | sign in as admin and approve, or use a seeded active account |
