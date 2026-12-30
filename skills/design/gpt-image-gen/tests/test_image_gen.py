import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))
import config_store as store


class ImageProvider(BaseHTTPRequestHandler):
    def do_POST(self):
        raw = self.rfile.read(int(self.headers["Content-Length"]))
        self.server.calls.append((self.path, self.headers, raw))
        self.send_response(self.server.code)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        if self.server.code == 200:
            self.wfile.write(b'{"data":[{"b64_json":"aW1hZ2U="}]}')
        else:
            self.wfile.write(b'{"error":{"message":"invalid dummy-local-key"}}')

    def log_message(self, *args):
        pass


class ImageTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.home = root / "profile"
        self.project = root / "project"
        self.project.mkdir()
        self.env = dict(os.environ, HOME=str(root / "home"), USERPROFILE=str(self.home),
                        XDG_DATA_HOME=str(root / "xdg"), LOCALAPPDATA=str(root / "local"),
                        NO_PROXY="127.0.0.1", OPENAI_API_KEY="dummy-old",
                        OPENAI_BASE_URL="http://127.0.0.1:1", OPENAI_ORG_ID="old",
                        OPENAI_PROJECT_ID="old", OPENAI_CUSTOM_HEADERS="X-Old: ignored")
        data = {"darwin": self.home / "Library/Application Support",
                "win32": root / "local"}.get(sys.platform, root / "xdg")
        cfg = self.home / ".hackycy/skills/gpt-image-gen/config.json"
        master = data / "hackycy/skills/gpt-image-gen/master.key"
        patcher = patch.multiple(store, CONFIG_PATH=cfg, MASTER_KEY_PATH=master)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.jobs = self.project / "jobs.jsonl"
        self.jobs.write_text('{"prompt":"test","model":"gpt-image-2","size":"2048x2048"}\n')
        self.batch = ["generate-batch", "--input", "jobs.jsonl", "--out-dir", "batch"]

    def cli(self, *args, offline=False, ok=True):
        cmd = [sys.executable, "-B"]
        if offline:
            cmd.append("-S")  # Exclude site packages, including the SDK and cryptography.
        result = subprocess.run(cmd + [str(SCRIPTS / "image_gen.py"), *args], env=self.env,
                                cwd=self.project, text=True, capture_output=True, timeout=15)
        self.assertEqual(result.returncode == 0, ok, result.stderr)
        secrets = ["dummy-local-key", "dummy-old"]
        if store.MASTER_KEY_PATH.exists():
            secrets.append(store.MASTER_KEY_PATH.read_bytes().hex())
        for key in secrets:
            self.assertNotIn(key, result.stdout + result.stderr)
        return result

    def configure(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), ImageProvider)
        server.calls = []
        server.code = 200
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        store.save(dict(name="local", base_url=f"http://127.0.0.1:{server.server_port}/custom/v1",
                        api_key="dummy-local-key", model="gpt-image-1.5"))
        return server

    def test_no_env_fallback_and_offline(self):
        result = self.cli("config", "status", "--json", ok=False)
        self.assertEqual(json.loads(result.stdout)["status"], "unconfigured")
        self.assertEqual(json.loads(result.stdout)["message"], "No image service is configured.")
        self.assertIn("config open", self.cli("generate", "--prompt", "test", ok=False).stderr)
        result = self.cli("generate", "--prompt", "test", "--dry-run", offline=True)
        self.assertEqual(json.loads(result.stdout)["model"], "gpt-image-2")
        self.configure()
        result = self.cli("generate", "--prompt", "test", "--dry-run", offline=True)
        self.assertEqual(json.loads(result.stdout)["model"], "gpt-image-1.5")
        self.cli("generate", "--prompt", "test", "--dry-run", "--background", "transparent",
                 "--model", "gpt-image-2", ok=False)
        self.cli(*self.batch, "--dry-run", "--size", "2048x2048", offline=True)
        result = self.cli("config", "status", "--json", offline=True, ok=False)
        self.assertEqual(json.loads(result.stdout)["status"], "missing_dependency")
        self.assertIn("Run 'uv pip install cryptography'", json.loads(result.stdout)["message"])

    def test_first_setup_creates_profile_and_master_key(self):
        result = self.cli("config", "status", "--json", ok=False)
        self.assertEqual(json.loads(result.stdout)["status"], "unconfigured")
        self.cli("generate", "--prompt", "test", "--dry-run", offline=True)
        self.assertFalse(store.CONFIG_PATH.parent.exists())
        self.assertFalse(store.MASTER_KEY_PATH.parent.exists())

        self.configure()
        self.assertTrue(store.CONFIG_PATH.is_file())
        self.assertTrue(store.MASTER_KEY_PATH.is_file())
        result = self.cli("config", "status", "--json")
        self.assertEqual(json.loads(result.stdout)["active_profile"]["name"], "local")
        self.assertFalse((self.project / ".hackycy").exists())

    def test_missing_master_blocks_live_requests(self):
        server = self.configure()
        store.MASTER_KEY_PATH.unlink()
        result = self.cli("config", "status", "--json", ok=False)
        self.assertEqual(json.loads(result.stdout)["status"], "invalid_config")
        result = self.cli("generate", "--prompt", "test", "--dry-run", offline=True)
        self.assertEqual(json.loads(result.stdout)["model"], "gpt-image-1.5")
        self.cli("generate", "--prompt", "test", ok=False)
        self.assertFalse(server.calls)
        self.assertFalse(store.MASTER_KEY_PATH.exists())
        store.rebuild_master_key()
        profile_id = store.load()["active_profile_id"]
        store.save(dict(name="local", base_url=store.active(store.load())["base_url"],
                        model="gpt-image-2", api_key="dummy-local-key"), profile_id)
        self.cli("config", "status", "--json")

    def test_edit_preview_with_damaged_config(self):
        store.CONFIG_PATH.parent.mkdir(parents=True)
        store.CONFIG_PATH.write_text("{")
        result = self.cli("edit", "--image", str(SCRIPTS.parent / "assets/imagegen.png"),
                          "--prompt", "test", "--model", "gpt-image-1.5", "--dry-run",
                          "--background", "transparent", offline=True)
        self.assertEqual(json.loads(result.stdout)["model"], "gpt-image-1.5")
        self.assertEqual(store.CONFIG_PATH.read_text(), "{")

    def test_real_sdk_against_local_provider(self):
        server = self.configure()
        self.cli("generate", "--prompt", "test", "--out", "a.png")
        self.cli("edit", "--image", "a.png", "--prompt", "edit", "--out", "b.png",
                 "--model", "gpt-image-1-mini")
        self.cli(*self.batch, "--model", "gpt-image-1")
        self.assertEqual(len(server.calls), 3)
        for path, headers, raw in server.calls:
            self.assertEqual(headers["Authorization"], "Bearer dummy-local-key")
            for name in ("X-Old", "OpenAI-Organization", "OpenAI-Project"):
                self.assertNotIn(name, headers)
            self.assertTrue(path.startswith("/custom/v1/images/"))
        self.assertEqual(json.loads(server.calls[0][2])["model"], "gpt-image-1.5")
        self.assertIn(b"gpt-image-1-mini", server.calls[1][2])
        self.assertEqual(json.loads(server.calls[2][2])["model"], "gpt-image-2")
        self.assertEqual((self.project / "b.png").read_bytes(), b"image")
        self.assertEqual(len(list((self.project / "batch").glob("*.png"))), 1)

    def test_auth_failure_is_redacted(self):
        server = self.configure()
        server.code = 401
        for args in (["generate", "--prompt", "test"], self.batch):
            result = self.cli(*args, ok=False)
            self.assertIn("HTTP 401", result.stderr)
            self.assertIn("config open", result.stderr)
