import contextlib
import http.client
import io
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import config_server as web


class ServerTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        home = Path(tmp.name)
        patcher = patch.multiple(web.store, CONFIG_PATH=home / "settings/config.json",
                                 MASTER_KEY_PATH=home / "private/master.key")
        patcher.start()
        self.addCleanup(patcher.stop)
        self.server = web.SettingsServer()
        self.thread = threading.Thread(target=self.server.run)
        self.thread.start()

    def tearDown(self):
        self.server.finished = True
        self.thread.join(2)
        self.server.server_close()

    def request(self, method="GET", path="/api/profiles", data=None, headers=None, status=200):
        client = http.client.HTTPConnection(*self.server.server_address, timeout=2)
        auth = {"X-Session-Token": self.server.token, "Origin": self.server.origin,
                "Content-Type": "application/json"}
        auth.update(headers or {})
        client.request(method, path, json.dumps(data or {}), auth)
        response = client.getresponse()
        payload = response.read().decode()
        client.close()
        self.assertEqual(response.status, status, payload)
        self.assertEqual(response.getheader("Cache-Control"), "no-store")
        self.assertNotIn("dummy-browser-key", payload)
        self.assertNotIn("ciphertext", payload)
        if web.store.MASTER_KEY_PATH.exists():
            self.assertNotIn(web.store.MASTER_KEY_PATH.read_bytes().hex(), payload)
        return json.loads(payload) if path.startswith("/api/") else payload

    def test_local_session(self):
        for path in web.STATIC:
            self.assertTrue(self.request(path=path))
        for headers in ({"X-Session-Token": ""}, {"Origin": "https://example.org"},
                        {"Host": "example.org"}):
            self.request("POST", headers=headers, status=403)
        self.request(headers={"X-Session-Token": "invalid"}, status=403)
        self.request("POST", headers={"Content-Type": "text/plain"}, status=400)
        self.request(path="/../scripts/image_gen.py", status=404)
        self.assertFalse(self.request()["profiles"])
        self.assertFalse(web.store.MASTER_KEY_PATH.exists())

    def test_timeout_and_browser_fallback(self):
        output = io.StringIO()
        with patch.object(web, "IDLE_SECONDS", 0), patch.object(
            web.webbrowser, "open", return_value=False
        ) as launch, contextlib.redirect_stdout(output), self.assertRaises(SystemExit) as exit_code:
            web.serve()
        self.assertEqual(exit_code.exception.code, 1)
        self.assertIn(launch.call_args.args[0], output.getvalue())
        self.assertIn("The settings session timed out.", output.getvalue())

    def test_editor_errors_include_codes_and_english_messages(self):
        error = self.request(headers={"X-Session-Token": "invalid"}, status=403)
        self.assertEqual(error["code"], "invalid_session")
        self.assertIn("Reopen the settings page", error["error"])

        profile = dict(name="test", base_url="https://example.org/v1", model="gpt-image-2")
        error = self.request("POST", data=profile, status=400)
        self.assertEqual(error["code"], "api_key_required")
        self.assertIn("Enter an API key", error["error"])
        profile["api_key"] = "dummy-browser-key"
        self.request("POST", data=profile)
        error = self.request("POST", data=profile, status=400)
        self.assertEqual(error["code"], "duplicate_name")
        self.assertIn("already in use", error["error"])

    def test_unreadable_file_prevents_launch(self):
        path = web.store.CONFIG_PATH
        path.parent.mkdir()
        path.write_text("{", encoding="utf-8")
        with patch.object(web.webbrowser, "open") as launch, self.assertRaises(web.store.ConfigError):
            web.serve()
        launch.assert_not_called()
        self.assertEqual(path.read_text(encoding="utf-8"), "{")

    def test_management(self):
        profile = dict(name="test", base_url="https://example.org/v1", model="gpt-image-2",
                       api_key="dummy-browser-key")
        data = self.request("POST", data=profile)
        path = "/api/profiles/" + data["active_profile_id"]
        self.request("PUT", path, dict(profile, name="edited", api_key=""))
        self.assertEqual(self.request()["profiles"][0]["name"], "edited")
        self.request("POST", path + "/activate")
        self.assertEqual(self.request("DELETE", path)["profiles"], [])
        self.request("POST", "/api/finish")
        self.thread.join(2)
        self.assertFalse(self.thread.is_alive())

    def test_rebuild_requires_missing_key_and_confirmation(self):
        path = "/api/master-key/rebuild"
        confirmation = {"confirm": True}
        self.request("POST", path, confirmation, status=400)
        profile = dict(name="test", base_url="https://example.org/v1", model="gpt-image-2",
                       api_key="dummy-browser-key")
        saved = self.request("POST", data=profile)
        self.assertEqual(saved["master_key_status"], "ready")
        self.request("POST", path, confirmation, status=400)
        web.store.MASTER_KEY_PATH.unlink()
        self.assertEqual(self.request()["master_key_status"], "missing")
        self.request("POST", path, confirmation, headers={"X-Session-Token": ""}, status=403)
        self.request("POST", path, confirmation, headers={"Origin": "https://example.org"}, status=403)
        for data in ({}, {"confirm": False}, {"confirm": 1}):
            self.request("POST", path, data, status=400)
        self.assertFalse(web.store.MASTER_KEY_PATH.exists())
        rebuilt = self.request("POST", path, confirmation)
        self.assertFalse(rebuilt["profiles"][0]["key_valid"])
        self.request("POST", path, confirmation, status=400)
        restored = self.request("PUT", "/api/profiles/" + saved["active_profile_id"], profile)
        self.assertTrue(restored["profiles"][0]["key_valid"])
