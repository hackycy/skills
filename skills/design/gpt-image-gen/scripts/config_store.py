"""Per-user GPT Image connections. Only the API key is encrypted."""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import stat
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path, PurePosixPath, PureWindowsPath
from urllib.parse import urlsplit
from uuid import uuid4

DEFAULT_MODEL = "gpt-image-2"
MISSING_KEY = ("The local master key is missing. Restore it from a backup. If no backup is "
               "available, confirm a rebuild in the editor and re-enter each API key.")
INVALID_KEY = ("The local master key is invalid. Check the format, permissions and fingerprint "
               "of master.key. Back up the file before moving it aside.")


def _system_home():
    # Path.home() can resolve an empty HOME or USERPROFILE to the root or current directory.
    if os.name == "nt":
        import ctypes

        profile = ctypes.create_unicode_buffer(260)
        csidl_profile = 0x0028
        if ctypes.windll.shell32.SHGetFolderPathW(None, csidl_profile, None, 0, profile) != 0:
            raise RuntimeError("Cannot determine the user's home directory.")
        return profile.value

    import pwd

    return pwd.getpwuid(os.getuid()).pw_dir


def _storage_paths(platform, env):
    path = PureWindowsPath if platform == "win32" else PurePosixPath
    home = path(env.get("USERPROFILE") or env.get("HOME") or _system_home())
    if platform == "darwin":
        data = home / "Library" / "Application Support"
    elif platform == "win32":
        data = path(env.get("LOCALAPPDATA", ""))
        if not data.is_absolute():
            data = home / "AppData" / "Local"
    else:
        data = path(env.get("XDG_DATA_HOME", ""))
        if not data.is_absolute():
            data = home / ".local" / "share"

    skill = path("skills", "gpt-image-gen")
    return (home / ".hackycy" / skill / "config.json",
            data / "hackycy" / skill / "master.key")


CONFIG_PATH, MASTER_KEY_PATH = map(Path, _storage_paths(sys.platform, os.environ))


class ConfigError(Exception):
    def __init__(self, message, status="invalid_config", *, code=None):
        super().__init__(message)
        self.status = status
        self.code = code or status


def require_crypto():
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError:
        raise ConfigError("Run 'uv pip install cryptography' in the active Python environment.",
                          "missing_dependency") from None
    return AESGCM


def _key_id(master):
    return hashlib.sha256(master).hexdigest()


def _read_master(config):
    try:
        directory = MASTER_KEY_PATH.parent.lstat()
        if (not stat.S_ISDIR(directory.st_mode)
                or (os.name == "posix" and stat.S_IMODE(directory.st_mode) != 0o700)):
            raise ConfigError(INVALID_KEY, code="invalid_master_key")
        info = MASTER_KEY_PATH.lstat()
        if (not stat.S_ISREG(info.st_mode) or info.st_size != 32
                or (os.name == "posix" and stat.S_IMODE(info.st_mode) != 0o600)):
            raise ConfigError(INVALID_KEY, code="invalid_master_key")
        master = MASTER_KEY_PATH.read_bytes()
    except FileNotFoundError:
        return None
    except OSError:
        raise ConfigError(INVALID_KEY, code="invalid_master_key") from None
    if len(master) != 32 or (config["profiles"] and _key_id(master) != config["master_key_id"]):
        raise ConfigError(INVALID_KEY, code="invalid_master_key")
    return master


def _master(config):
    master = _read_master(config)
    if master is None:
        raise ConfigError(MISSING_KEY, code="missing_master_key")
    return master


def _aad(profile):
    return (profile["id"] + "\n" + profile["base_url"]).encode()


def _encrypt(profile, key, master):
    nonce = os.urandom(12)
    cipher = require_crypto()(master)
    ciphertext = cipher.encrypt(nonce, key.encode(), _aad(profile))
    return {"key_id": _key_id(master), "nonce": base64.b64encode(nonce).decode(),
            "ciphertext": base64.b64encode(ciphertext).decode()}


def _decrypt(profile, master):
    cipher = require_crypto()(master)
    from cryptography.exceptions import InvalidTag

    try:
        data = profile["api_key_encrypted"]
        if data["key_id"] != _key_id(master):
            raise ValueError
        nonce = base64.b64decode(data["nonce"], validate=True)
        if len(nonce) != 12:
            raise ValueError
        ciphertext = base64.b64decode(data["ciphertext"], validate=True)
        key = cipher.decrypt(nonce, ciphertext, _aad(profile)).decode()
        if not key:
            raise ValueError
        return key
    except (InvalidTag, KeyError, TypeError, ValueError):
        raise ConfigError("Cannot decrypt the API key. Edit the profile and re-enter the key.",
                          code="decryption_failed") from None


def normalize_url(value):
    try:
        url = urlsplit(value)
        local = url.hostname in ("localhost", "127.0.0.1", "::1")
        if (url.hostname and url.port != 0 and url.username is None
                and (url.scheme == "https" or (url.scheme == "http" and local))
                and not re.search(r"[\s\\?#\x00-\x1f\x7f]", value)):
            return value.rstrip("/")
    except ValueError:
        pass
    raise ConfigError("Enter an HTTPS base URL without credentials, a query or a fragment. "
                      "HTTP is allowed only for loopback addresses.", code="invalid_url")


def valid_model(model):
    return isinstance(model, str) and bool(re.fullmatch(r"gpt-image-[\w.-]+", model))


def _metadata(data):
    fields = ("name", "base_url", "model")
    if not all(isinstance(data.get(k), str) and data[k].strip() for k in fields):
        raise ConfigError("Enter a profile name, base URL and default model.", code="missing_fields")
    name, url, model = (data[k].strip() for k in fields)
    if not valid_model(model):
        raise ConfigError("Enter a model name that starts with gpt-image-.", code="invalid_model")
    return {"name": name, "base_url": normalize_url(url), "model": model}


def load():
    try:
        if CONFIG_PATH.parent.is_symlink() or CONFIG_PATH.is_symlink():
            raise ValueError
        config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        if (not isinstance(config, dict) or config.get("version") != 2
                or not isinstance(config["profiles"], list)):
            raise ValueError
        if config["profiles"] and not re.fullmatch(r"[a-f0-9]{64}", config["master_key_id"]):
            raise ValueError
        ids = set()
        for profile in config["profiles"]:
            if (not isinstance(profile, dict) or not isinstance(profile["id"], str)
                    or not re.fullmatch(r"[a-f0-9-]{36}", profile["id"])
                    or profile["id"] in ids):
                raise ValueError
            profile.update(_metadata(profile))
            ids.add(profile["id"])
        active = config["active_profile_id"]
        if active is not None and active not in ids:
            raise ValueError
        return config
    except FileNotFoundError:
        return {"version": 2, "active_profile_id": None, "profiles": []}
    except (OSError, KeyError, TypeError, ValueError, ConfigError, RecursionError):
        raise ConfigError(f"Cannot read or parse the configuration. Back up and check {CONFIG_PATH}.",
                          code="unreadable_config") from None


@contextmanager
def _write_lock():
    """Serialize read-modify-write across separate editor processes."""
    directory = CONFIG_PATH.parent
    try:
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        if directory.is_symlink():
            raise ConfigError("The configuration directory cannot be a symbolic link.",
                              code="symlink_directory")
        if os.name == "posix":
            fd = os.open(directory, os.O_RDONLY)
        else:
            fd = os.open(directory / ".lock", os.O_RDWR | os.O_CREAT, 0o600)
        try:
            if os.name == "posix":
                import fcntl
                fcntl.flock(fd, fcntl.LOCK_EX)
                os.fchmod(fd, 0o700)
            else:
                import msvcrt
                msvcrt.locking(fd, msvcrt.LK_LOCK, 1)
            yield
        finally:
            os.close(fd)
    except OSError:
        raise ConfigError("Cannot update settings. Check file permissions, available disk space "
                          "and other open settings windows.", code="update_failed") from None


def _write(config):
    directory = CONFIG_PATH.parent
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=directory,
                                         delete=False) as handle:
            tmp = Path(handle.name)
            json.dump(config, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        os.replace(tmp, CONFIG_PATH)
    except (OSError, UnicodeError):
        raise ConfigError("Cannot save settings. Check directory permissions and disk space.",
                          code="save_failed") from None
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)


def _write_with_new_master(config, master):
    """Publish a complete key without overwriting any existing file."""
    directory = MASTER_KEY_PATH.parent
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(dir=directory, delete=False) as handle:
            tmp = Path(handle.name)
            handle.write(master)
        os.link(tmp, MASTER_KEY_PATH)
        try:
            _write(config)
        except ConfigError:
            if tmp.samefile(MASTER_KEY_PATH):
                MASTER_KEY_PATH.unlink()
            raise
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)


@_write_lock()
def rebuild_master_key():
    config = load()
    if not config["profiles"] or _read_master(config) is not None:
        raise ConfigError("Rebuilding requires an existing profile and a missing master key.",
                          code="rebuild_unavailable")
    master = require_crypto().generate_key(bit_length=256)
    # All profile fingerprints may still point to the lost key until the first repair.
    config["master_key_id"] = _key_id(master)
    _write_with_new_master(config, master)


def _find(config, profile_id):
    for profile in config["profiles"]:
        if profile["id"] == profile_id:
            return profile
    raise ConfigError("Profile not found. Reopen the editor.", code="profile_not_found")


def active(config):
    if not config["profiles"]:
        raise ConfigError("No image service is configured.", "unconfigured")
    if not config["active_profile_id"]:
        raise ConfigError("Select and activate a profile.", "no_active_profile")
    return _find(config, config["active_profile_id"])


def _active_credentials(config):
    master = _master(config) if config["profiles"] else None
    profile = active(config)
    return _metadata(profile), _decrypt(profile, master)


def connection():
    profile, key = _active_credentials(load())
    return {**profile, "api_key": key}


def preview_model():
    try:
        return active(load())["model"]
    except ConfigError:
        return DEFAULT_MODEL


def status():
    result = {"active_profile": None, "profile_count": 0}
    try:
        config = load()
        result["profile_count"] = len(config["profiles"])
        profile, _ = _active_credentials(config)
        result.update(status="ready", active_profile=profile)
    except ConfigError as exc:
        result.update(status=exc.status, message=str(exc))
    return result


def listing():
    config = load()
    try:
        master = _read_master(config)
        state = "ready" if master else ("missing" if config["profiles"] else "uninitialized")
    except ConfigError:
        master = None
        state = "invalid"
    profiles = []
    for profile in config["profiles"]:
        valid = False
        try:
            if master:
                _decrypt(profile, master)
                valid = True
        except ConfigError as exc:
            if exc.status == "missing_dependency":
                raise
        profiles.append({**_metadata(profile), "id": profile["id"], "key_valid": valid})
    return {"active_profile_id": config["active_profile_id"], "profiles": profiles,
            "master_key_status": state}


@_write_lock()
def save(data, profile_id=None):
    config = load()
    profiles = config["profiles"]
    old = _find(config, profile_id) if profile_id is not None else None
    profile = {**_metadata(data), "id": profile_id or str(uuid4())}
    if any(p["id"] != profile_id and p["name"].casefold() == profile["name"].casefold()
           for p in profiles):
        raise ConfigError("This profile name is already in use. Choose another name.",
                          code="duplicate_name")
    key = data.get("api_key", "")
    if not isinstance(key, str) or not isinstance(data.get("activate", False), bool):
        raise ConfigError("Invalid profile data.", code="invalid_profile")
    key = key.strip()
    master = _master(config) if profiles else _read_master(config)
    create = master is None
    if key:
        if not key.isascii() or not key.isprintable() or " " in key:
            raise ConfigError("The API key contains spaces or invalid characters.",
                              code="invalid_api_key")
        if create:
            master = require_crypto().generate_key(bit_length=256)
        config["master_key_id"] = _key_id(master)
        profile["api_key_encrypted"] = _encrypt(profile, key, master)
    elif old and old["base_url"] == profile["base_url"]:
        _decrypt(old, master)
        profile["api_key_encrypted"] = old["api_key_encrypted"]
    else:
        raise ConfigError("Enter an API key when adding a profile or changing the base URL.",
                          code="api_key_required")
    if not profiles or data.get("activate"):
        config["active_profile_id"] = profile["id"]
    if old:
        profiles[profiles.index(old)] = profile
    else:
        profiles.append(profile)
    if create:
        _write_with_new_master(config, master)
    else:
        _write(config)


@_write_lock()
def activate(profile_id):
    config = load()
    _decrypt(_find(config, profile_id), _master(config))
    config["active_profile_id"] = profile_id
    _write(config)


@_write_lock()
def delete(profile_id):
    config = load()
    config["profiles"].remove(_find(config, profile_id))
    if config["active_profile_id"] == profile_id:
        config["active_profile_id"] = None
    _write(config)
