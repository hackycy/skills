import base64
import hashlib
import json
import os
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path, PurePosixPath, PureWindowsPath
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import config_store as store

PROFILE = dict(name="test", base_url="https://example.com/v1/", model="gpt-image-2",
               api_key="dummy-test-key")


class StoragePathTests(unittest.TestCase):
    def test_home_precedence_and_macos_data_directory(self):
        for env, expected in [
            ({"USERPROFILE": "/profile", "HOME": "/home"}, "/profile"),
            ({"USERPROFILE": "", "HOME": "/home"}, "/home"),
            ({"HOME": "/home"}, "/home"),
            ({"USERPROFILE": "", "HOME": ""}, "/system"),
            ({}, "/system"),
        ]:
            with self.subTest(env=env), patch.object(store, "_system_home", return_value="/system"):
                env.update(XDG_DATA_HOME="/xdg", LOCALAPPDATA="/local")
                config, master = store._storage_paths("darwin", env)
                home = PurePosixPath(expected)
                self.assertEqual(config, home / ".hackycy/skills/gpt-image-gen/config.json")
                self.assertEqual(master, home / "Library/Application Support/hackycy/skills/gpt-image-gen/master.key")

    @unittest.skipUnless(os.name == "posix", "POSIX account lookup")
    def test_empty_home_uses_system_account_directory(self):
        with patch.dict(os.environ, {}, clear=True):
            expected = Path.home()
            os.environ.update(HOME="", USERPROFILE="")
            config, _ = store._storage_paths(sys.platform, os.environ)
            self.assertEqual(config, expected / ".hackycy/skills/gpt-image-gen/config.json")

    def test_linux_data_directory(self):
        for value in (None, "", "data", "~/data", "/srv/data"):
            with self.subTest(value=value):
                env = {"HOME": "/home/test", "LOCALAPPDATA": "/unused"}
                if value is not None:
                    env["XDG_DATA_HOME"] = value
                _, master = store._storage_paths("linux", env)
                root = PurePosixPath("/srv/data" if value == "/srv/data" else "/home/test/.local/share")
                self.assertEqual(master, root / "hackycy/skills/gpt-image-gen/master.key")

    def test_windows_data_directory(self):
        home = PureWindowsPath(r"C:\Users\test")
        for value in (None, "", "data", r"C:data", r"\data", r"D:\data", r"\\server\share\data"):
            with self.subTest(value=value):
                env = {"USERPROFILE": str(home), "XDG_DATA_HOME": r"D:\unused"}
                if value is not None:
                    env["LOCALAPPDATA"] = value
                config, master = store._storage_paths("win32", env)
                root = (PureWindowsPath(value) if value in (r"D:\data", r"\\server\share\data")
                        else home / "AppData/Local")
                self.assertEqual(config, home / ".hackycy/skills/gpt-image-gen/config.json")
                self.assertEqual(master, root / "hackycy/skills/gpt-image-gen/master.key")


class StoreTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        home = Path(temp.name)
        patcher = patch.multiple(store, CONFIG_PATH=home / "settings/config.json",
                                 MASTER_KEY_PATH=home / "private/master.key")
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
        master = store.MASTER_KEY_PATH.read_bytes()
        self.assertEqual(len(master), 32)
        if os.name == "posix":
            for file in (path, store.MASTER_KEY_PATH):
                self.assertEqual(file.stat().st_mode & 0o777, 0o600)
                self.assertEqual(file.parent.stat().st_mode & 0o777, 0o700)
        for output in (path.read_text(), str(store.listing()), str(store.status())):
            self.assertNotIn(PROFILE["api_key"], output)
            self.assertNotIn(master.hex(), output)
            self.assertNotIn(base64.b64encode(master).decode(), output)
        config = store.load()
        self.assertEqual(config["version"], 2)
        profile = store.active(config)
        self.assertEqual(profile["api_key_encrypted"]["key_id"], hashlib.sha256(master).hexdigest())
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
        self.assertEqual(master, store.MASTER_KEY_PATH.read_bytes())

    def test_read_only_and_rejected_first_save(self):
        self.assertEqual(store.listing()["master_key_status"], "uninitialized")
        self.assertEqual(store.status()["status"], "unconfigured")
        self.assertEqual(store.preview_model(), store.DEFAULT_MODEL)
        self.assertFalse(store.CONFIG_PATH.parent.exists())
        self.assertFalse(store.MASTER_KEY_PATH.parent.exists())
        with self.assertRaises(store.ConfigError):
            store.save(dict(PROFILE, api_key="two words"))
        with self.assertRaises(store.ConfigError):
            store.rebuild_master_key()
        self.assertFalse(store.CONFIG_PATH.exists())
        self.assertFalse(store.MASTER_KEY_PATH.parent.exists())

    def test_copying_settings_between_users_does_not_transfer_access(self):
        store.save(PROFILE)
        source = store.CONFIG_PATH.read_bytes()
        source_master = store.MASTER_KEY_PATH.read_bytes()
        with tempfile.TemporaryDirectory() as other, patch.multiple(
            store, CONFIG_PATH=Path(other) / "settings/config.json",
            MASTER_KEY_PATH=Path(other) / "private/master.key",
        ):
            store.save(PROFILE)
            other_master = store.MASTER_KEY_PATH.read_bytes()
            self.assertNotEqual(source_master, other_master)
            store.CONFIG_PATH.write_bytes(source)
            self.assertEqual(store.listing()["master_key_status"], "invalid")
            with self.assertRaises(store.ConfigError):
                store.connection()
            self.assertEqual(store.MASTER_KEY_PATH.read_bytes(), other_master)
        self.assertEqual(store.connection()["api_key"], PROFILE["api_key"])

    def test_missing_master_and_profile_recovery(self):
        store.save(PROFILE)
        store.save(dict(PROFILE, name="second"))
        before = store.load()
        first, second = before["profiles"]
        original = store.MASTER_KEY_PATH.read_bytes()
        store.MASTER_KEY_PATH.unlink()
        self.assertEqual(store.status()["status"], "invalid_config")
        self.assertEqual(store.listing()["master_key_status"], "missing")
        self.assertEqual(store.preview_model(), PROFILE["model"])
        for action in (store.connection, lambda: store.save(PROFILE, first["id"]),
                       lambda: store.save(dict(PROFILE, name="third"))):
            with self.assertRaises(store.ConfigError):
                action()
        self.assertFalse(store.MASTER_KEY_PATH.exists())
        self.assertEqual(store.load(), before)

        store.rebuild_master_key()
        self.assertNotEqual(store.MASTER_KEY_PATH.read_bytes(), original)
        self.assertEqual(store.load()["profiles"], before["profiles"])
        self.assertEqual(store.listing()["master_key_status"], "ready")
        self.assertFalse(any(p["key_valid"] for p in store.listing()["profiles"]))
        self.assertEqual(store.status()["status"], "invalid_config")
        with self.assertRaises(store.ConfigError):
            store.activate(second["id"])
        with self.assertRaises(store.ConfigError):
            store.save(dict(PROFILE, api_key=""), first["id"])
        store.save(dict(PROFILE, api_key="new"), first["id"])
        self.assertEqual(store.connection()["api_key"], "new")
        self.assertEqual(store.load()["profiles"][1], second)
        self.assertEqual([p["key_valid"] for p in store.listing()["profiles"]], [True, False])
        store.save(dict(PROFILE, name="second", api_key="other"), second["id"])
        store.activate(second["id"])
        self.assertEqual(store.connection()["api_key"], "other")

    def test_missing_master_takes_priority_over_profile_selection(self):
        store.save(PROFILE)
        store.save(dict(PROFILE, name="other"))
        store.delete(store.load()["active_profile_id"])
        self.assertEqual(store.status()["status"], "no_active_profile")
        store.MASTER_KEY_PATH.unlink()
        self.assertEqual(store.status()["status"], "invalid_config")
        with self.assertRaisesRegex(store.ConfigError, "local master key is missing"):
            store.connection()

    def test_wrong_or_damaged_master_is_never_replaced(self):
        store.save(PROFILE)
        path = store.MASTER_KEY_PATH
        before = store.load()
        original = path.read_bytes()
        for bad in (b"truncated", os.urandom(32)):
            path.write_bytes(bad)
            self.assertEqual(store.status()["status"], "invalid_config")
            self.assertEqual(store.listing()["master_key_status"], "invalid")
            for action in (store.connection, store.rebuild_master_key,
                           lambda: store.save(PROFILE, before["active_profile_id"])):
                with self.assertRaises(store.ConfigError):
                    action()
            self.assertEqual(path.read_bytes(), bad)
            self.assertEqual(store.load(), before)
        path.write_bytes(original)
        if os.name == "posix":
            path.chmod(0o644)
            self.assertEqual(store.listing()["master_key_status"], "invalid")
            with self.assertRaises(store.ConfigError):
                store.connection()
            path.chmod(0o600)
        self.assertEqual(store.connection()["api_key"], PROFILE["api_key"])

    def test_concurrent_first_save(self):
        def save(index):
            store.save(dict(PROFILE, name=str(index)))
            return store.MASTER_KEY_PATH.read_bytes()

        with ThreadPoolExecutor(max_workers=4) as pool:
            keys = list(pool.map(save, range(4)))
        self.assertEqual(set(keys), {store.MASTER_KEY_PATH.read_bytes()})
        self.assertEqual(len(store.load()["profiles"]), 4)
        self.assertTrue(all(p["key_valid"] for p in store.listing()["profiles"]))

    def test_failed_initial_write_and_rebuild_leave_no_new_key(self):
        with patch.object(os, "replace", side_effect=OSError), self.assertRaises(store.ConfigError):
            store.save(PROFILE)
        self.assertFalse(store.CONFIG_PATH.exists())
        self.assertEqual(list(store.MASTER_KEY_PATH.parent.iterdir()), [])
        store.save(PROFILE)
        original = store.CONFIG_PATH.read_bytes()
        store.MASTER_KEY_PATH.unlink()
        with patch.object(os, "replace", side_effect=OSError), self.assertRaises(store.ConfigError):
            store.rebuild_master_key()
        self.assertEqual(store.CONFIG_PATH.read_bytes(), original)
        self.assertEqual(list(store.MASTER_KEY_PATH.parent.iterdir()), [])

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
        for raw in ("oops", '{"version":2}', '{"version":2,"profiles":[null]}',
                    '{"version":null,"active_profile_id":null,"profiles":[]}'):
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
        files = [p for p in store.CONFIG_PATH.parent.iterdir() if p.name != ".lock"]
        self.assertEqual(files, [store.CONFIG_PATH])
