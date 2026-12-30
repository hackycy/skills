"""Loopback-only, short-lived profile editor."""

import json
import re
import secrets
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import config_store as store

ASSETS = Path(__file__).resolve().parents[1] / "assets" / "config-ui"
STATIC = {"/": ("index.html", "text/html"), "/style.css": ("style.css", "text/css"),
          "/messages.js": ("messages.js", "text/javascript"),
          "/app.js": ("app.js", "text/javascript")}
IDLE_SECONDS = 600


class SettingsServer(ThreadingHTTPServer):
    def __init__(self):
        super().__init__(("127.0.0.1", 0), Handler)
        self.origin = f"http://127.0.0.1:{self.server_port}"
        self.token = secrets.token_urlsafe(32)
        self.lock = threading.Lock()
        self.last_active = time.monotonic()
        self.finished = False
        self.timeout = 0.25

    def run(self):
        while not self.finished and time.monotonic() - self.last_active < IDLE_SECONDS:
            self.handle_request()


class Handler(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, *args):
        pass

    def _send(self, code, payload, mime="application/json"):
        if not isinstance(payload, bytes):
            payload = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(payload)

    def _error(self, status, code, message):
        self._send(status, {"code": code, "error": message})

    def _handle(self):
        server = self.server
        if self.headers.get("Host") != server.origin[7:]:
            return self._error(403, "invalid_host", "Invalid host address.")
        if self.command == "GET" and self.path in STATIC:
            name, mime = STATIC[self.path]
            return self._send(200, (ASSETS / name).read_bytes(), mime)

        token = self.headers.get("X-Session-Token", "")
        origin = self.headers.get("Origin")
        if (not token.isascii() or not secrets.compare_digest(token, server.token)
                or (origin != server.origin and (origin or self.command != "GET"))):
            return self._error(403, "invalid_session", "Invalid session. Reopen the settings page.")
        try:
            data = {}
            if self.command != "GET":
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 65536 or self.headers.get_content_type() != "application/json":
                    raise ValueError
                data = json.loads(self.rfile.read(length))
                if not isinstance(data, dict):
                    raise ValueError

            with server.lock:
                if server.finished:
                    return self._error(410, "session_ended", "The settings session has ended.")
                server.last_active = time.monotonic()
                if self.command == "POST" and self.path == "/api/finish":
                    self._send(200, {"finished": True})
                    server.finished = True
                    return
                match = re.fullmatch(r"/api/profiles/([a-f0-9-]{36})(/activate)?", self.path)
                if self.path == "/api/master-key/rebuild" and self.command == "POST":
                    if data.get("confirm") is not True:
                        return self._error(400, "confirmation_required",
                                           "Confirm that you want to rebuild the local master key.")
                    store.rebuild_master_key()
                elif self.path == "/api/profiles" and self.command == "POST":
                    store.save(data)
                elif match and match[2] and self.command == "POST":
                    store.activate(match[1])
                elif match and not match[2] and self.command == "PUT":
                    store.save(data, match[1])
                elif match and not match[2] and self.command == "DELETE":
                    store.delete(match[1])
                elif self.path != "/api/profiles" or self.command != "GET":
                    return self._error(404, "not_found", "Endpoint not found.")
                self._send(200, store.listing())
        except store.ConfigError as exc:
            self._error(400, exc.code, str(exc))
        except (ValueError, RecursionError):
            self._error(400, "invalid_request", "Invalid request format.")

    do_GET = do_POST = do_PUT = do_DELETE = _handle


def serve(open_browser=True):
    store.require_crypto()
    store.load()  # Report unreadable files before opening an unusable editor.
    with SettingsServer() as server:
        url = f"{server.origin}/#{server.token}"
        opened = False
        if open_browser:
            try:
                opened = webbrowser.open(url)
            except (OSError, webbrowser.Error):
                pass
        if not opened:
            print(url, flush=True)
        print("Local settings server started. It stops after 10 minutes of inactivity.", flush=True)
        server.run()
        if not server.finished:
            print("The settings session timed out.")
            raise SystemExit(1)
        print("The settings session has ended.")
