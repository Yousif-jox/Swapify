"""
Swapify - HTTP server.

Zero third-party dependencies: Python standard library + SQLite only.
Static frontend is served from ../web, the JSON API lives under /api.

    python3 backend/server.py            # http://localhost:8000
    PORT=3000 python3 backend/server.py
"""
import json
import mimetypes
import os
import re
import sys
import traceback
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import core  # noqa: E402
import db  # noqa: E402
import routes_admin  # noqa: E402
import routes_auth  # noqa: E402
import routes_public  # noqa: E402
import routes_sessions  # noqa: E402
import routes_skills  # noqa: E402

WEB_DIR = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web"))
PORT = int(os.environ.get("PORT", "8000"))

# --------------------------------------------------------------- route table
ROUTES = []
for module in (routes_auth, routes_skills, routes_sessions, routes_admin, routes_public):
    for method, pattern, handler in module.ROUTES:
        regex = "^" + re.sub(r"\{(\w+)\}", r"(?P<\1>[^/]+)", pattern) + "$"
        ROUTES.append((method, re.compile(regex), handler, pattern))


class Ctx:
    """Everything a route handler needs for one request."""

    def __init__(self, conn, user, body, query, params, token):
        self.conn = conn
        self.user = user
        self.body = body or {}
        self.query = query
        self.params = params
        self.token = token

    def cookie(self, name, value, max_age=None):
        parts = [f"{name}={value}", "Path=/", "SameSite=Lax", "HttpOnly"]
        if max_age is not None:
            parts.append(f"Max-Age={max_age}")
        if not value:
            parts.append("Expires=Thu, 01 Jan 1970 00:00:00 GMT")
        return "; ".join(parts)


class Handler(BaseHTTPRequestHandler):
    server_version = "Swapify/1.0"
    protocol_version = "HTTP/1.1"

    # ------------------------------------------------------------- utilities
    def log_message(self, fmt, *args):
        if os.environ.get("SWAPIFY_QUIET") != "1":
            sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def _json(self, status, payload, headers=None):
        raw = json.dumps(payload, default=str).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        for key, value in (headers or {}).items():
            self.send_header(key.lower() if key.lower() == "set-cookie" else key, value)
        self.end_headers()
        self.wfile.write(raw)

    def _cookies(self):
        raw = self.headers.get("Cookie") or ""
        out = {}
        for chunk in raw.split(";"):
            if "=" in chunk:
                k, v = chunk.split("=", 1)
                out[k.strip()] = v.strip()
        return out

    def _body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            return {}
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            raise core.ApiError(400, "Invalid JSON body.")

    # ------------------------------------------------------------------- verbs
    def do_GET(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def do_PATCH(self):
        self._dispatch("PATCH")

    def do_PUT(self):
        self._dispatch("PUT")

    def do_DELETE(self):
        self._dispatch("DELETE")

    # -------------------------------------------------------------- dispatch
    def _dispatch(self, method):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        if not path.startswith("/api"):
            return self._static(path)

        match = None
        allowed = set()
        for verb, regex, handler, pattern in ROUTES:
            m = regex.match(path)
            if m:
                if verb == method:
                    match = (handler, m.groupdict())
                    break
                allowed.add(verb)
        if not match:
            if allowed:
                return self._json(405, {"error": f"Method {method} not allowed on {path}.",
                                        "allowed": sorted(allowed)})
            return self._json(404, {"error": f"No API endpoint at {path}."})

        handler, params = match
        conn = db.connect()
        try:
            token = self._cookies().get("sid")
            user = core.resolve_token(conn, token)
            query = {k: v[0] for k, v in parse_qs(parsed.query).items()}
            body = self._body() if method in ("POST", "PATCH", "PUT", "DELETE") else {}
            ctx = Ctx(conn, user, body, query, params, token)
            result = handler(ctx)
            status, payload = result[0], result[1]
            headers = result[2] if len(result) > 2 else None
            if isinstance(payload, dict) and "_csv" in payload:
                return self._csv(payload["_csv"], payload.get("_filename", "report.csv"))
            return self._json(status, payload, headers)
        except core.ApiError as exc:
            conn.rollback()
            body = {"error": exc.message}
            body.update(exc.extra)
            return self._json(exc.status, body)
        except Exception:
            conn.rollback()
            traceback.print_exc()
            return self._json(500, {"error": "Unexpected server error. Please try again."})
        finally:
            conn.close()

    def _csv(self, content, filename):
        raw = content.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/csv; charset=utf-8")
        self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _static(self, path):
        if path in ("/", ""):
            path = "/index.html"
        target = os.path.abspath(os.path.join(WEB_DIR, path.lstrip("/")))
        if not target.startswith(WEB_DIR) or not os.path.isfile(target):
            # SPA fallback so /search or /admin also open the app
            target = os.path.join(WEB_DIR, "index.html")
            if not os.path.isfile(target):
                return self._json(404, {"error": "Frontend not found."})
        ctype = mimetypes.guess_type(target)[0] or "application/octet-stream"
        with open(target, "rb") as fh:
            data = fh.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype + ("; charset=utf-8" if ctype.startswith("text/") or "javascript" in ctype or "json" in ctype else ""))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)


def main():
    db.init_db()
    if "--seed" in sys.argv:
        import seed
        seed.run()
    if os.environ.get("SWAPIFY_QUIET") != "1":
        print("=" * 62)
        print("  Swapify - Student Skill Exchange Platform")
        print(f"  Running on http://localhost:{PORT}")
        print(f"  Database: {db.DB_PATH}")
        print("=" * 62)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()


if __name__ == "__main__":
    main()
