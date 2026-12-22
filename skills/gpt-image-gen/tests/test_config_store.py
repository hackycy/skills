import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import config_store as store

PROFILE = dict(name="test", base_url="https://example.com/v1/", model="gpt-image-2",
               api_key="dummy-test-key")


class StoreTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        patcher = patch.object(store, "CONFIG_PATH", Path(temp.name) / "settings/config.json")
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_persistence_and_activation(self):
        self.assertEqual(store.status()["status"], "unconfigured")
        store.save(PROFILE)
        first = store.active(store.load())
        store.save(dict(PROFILE, name="second", model="gpt-image-1.5"))
        self.assertEqual(store.connection()["name"], "test")
        second = store.load()["profiles"][1]
        self.assertNotEqual(first["api_key_encrypted"], second["api_key_encrypted"])
        store.activate(second["id"])
        self.assertEqual(store.connection()["model"], "gpt-image-1.5")
        store.delete(second["id"])
        self.assertEqual(store.status()["status"], "no_active_profile")
        store.delete(first["id"])
        self.assertEqual(store.status()["status"], "unconfigured")

    def test_key_protection_and_repair(self):
        store.save(PROFILE)
        path = store.CONFIG_PATH
        if os.name == "posix":
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assertEqual(path.parent.stat().st_mode & 0o777, 0o700)
        for output in (path.read_text(), str(store.listing()), str(store.status())):
            self.assertNotIn(PROFILE["api_key"], output)
        config = store.load()
        profile = store.active(config)
        stored_id = profile["id"]
        store.save(dict(PROFILE, api_key="", name="renamed"), stored_id)
        self.assertEqual(store.connection()["api_key"], PROFILE["api_key"])
        with self.assertRaises(store.ConfigError):
            store.save(dict(PROFILE, api_key="", base_url="https://other.example"), stored_id)
        profile["base_url"] = "https://other.example"
        path.write_text(json.dumps(config))
        self.assertEqual(store.status()["status"], "invalid_config")
        self.assertFalse(store.listing()["profiles"][0]["key_valid"])
        store.save(dict(PROFILE, api_key="replacement"), stored_id)
        self.assertEqual(store.connection()["api_key"], "replacement")

    def test_invalid_input_and_damaged_file(self):
        for url in ("http://example.com", "https://user@example.com", "https://a/?q=1",
                    "https://a/#fragment", "https://a:70000", "https://a\\b"):
            with self.subTest(url=url), self.assertRaises(store.ConfigError):
                store.save(dict(PROFILE, base_url=url))
        for fields in ({"model": "wrong"}, {"api_key": ""}, {"name": " "}):
            with self.assertRaises(store.ConfigError):
                store.save(dict(PROFILE, **fields))
        store.save(PROFILE)
        with self.assertRaises(store.ConfigError):
            store.save(PROFILE)
        for raw in ("oops", '{"version": 2}', '{"version":1,"profiles":[null]}'):
            store.CONFIG_PATH.write_text(raw)
            self.assertEqual(store.status()["status"], "invalid_config")
            with self.assertRaises(store.ConfigError):
                store.save(PROFILE)
            self.assertEqual(store.CONFIG_PATH.read_text(), raw)

    def test_atomic_write(self):
        store.save(PROFILE)
        with patch.object(os, "replace", side_effect=OSError), self.assertRaises(store.ConfigError):
            store.save(dict(PROFILE, name="other"))
        self.assertEqual(store.status()["profile_count"], 1)
        self.assertEqual(list(store.CONFIG_PATH.parent.iterdir()), [store.CONFIG_PATH])
