"""Per-user GPT Image connections. Only the API key is encrypted."""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import stat
import tempfile
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

DEFAULT_MODEL = "gpt-image-2"
CONFIG_PATH = Path.home() / ".hackycy" / "skills" / "gpt-image-gen" / "config.json"
MASTER_KEY_PATH = Path.home() / ".local/share/hackycy/skills/gpt-image-gen-v2" / "master.key"
MISSING_KEY = "本机密钥缺失。请优先还原备份，或在配置页确认重建后逐项填写 API Key。"
INVALID_KEY = "本机密钥格式、权限或指纹异常。请检查 master.key，必要时备份并移走异常文件。"


class ConfigError(Exception):
    def __init__(self, message, status="invalid_config"):
        super().__init__(message)
        self.status = status


def require_crypto():
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError:
        raise ConfigError("请先在当前 Python 环境运行 uv pip install cryptography",
                          "missing_dependency") from None
    return AESGCM


def _key_id(master):
    return hashlib.sha256(master).hexdigest()


def _read_master(config):
    try:
        directory = MASTER_KEY_PATH.parent.lstat()
        if (not stat.S_ISDIR(directory.st_mode)
                or (os.name == "posix" and stat.S_IMODE(directory.st_mode) != 0o700)):
            raise ConfigError(INVALID_KEY)
        info = MASTER_KEY_PATH.lstat()
        if (not stat.S_ISREG(info.st_mode) or info.st_size != 32
                or (os.name == "posix" and stat.S_IMODE(info.st_mode) != 0o600)):
            raise ConfigError(INVALID_KEY)
        master = MASTER_KEY_PATH.read_bytes()
    except FileNotFoundError:
        return None
    except OSError:
        raise ConfigError(INVALID_KEY) from None
    if len(master) != 32 or (config["profiles"] and _key_id(master) != config["master_key_id"]):
        raise ConfigError(INVALID_KEY)
    return master


def _master(config):
    master = _read_master(config)
    if master is None:
        raise ConfigError(MISSING_KEY)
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
        raise ConfigError("无法解密 API Key，请编辑配置并重新填写。") from None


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
    raise ConfigError("请输入 HTTPS API 根地址，不含账号、查询参数或片段。仅本机允许 HTTP。")


def valid_model(model):
    return isinstance(model, str) and bool(re.fullmatch(r"gpt-image-[\w.-]+", model))


def _metadata(data):
    fields = ("name", "base_url", "model")
    if not all(isinstance(data.get(k), str) and data[k].strip() for k in fields):
        raise ConfigError("请填写配置名称、Base URL 和默认模型。")
    name, url, model = (data[k].strip() for k in fields)
    if not valid_model(model):
        raise ConfigError("请输入 gpt-image- 开头的模型名称。")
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
        raise ConfigError(f"配置无法读取或格式无效，请先备份并检查 {CONFIG_PATH}") from None


@contextmanager
def _write_lock():
    """Serialize read-modify-write across separate editor processes."""
    directory = CONFIG_PATH.parent
    try:
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        if directory.is_symlink():
            raise ConfigError("配置目录不能是符号链接。")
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
        raise ConfigError("无法更新配置，请检查文件权限、磁盘空间及其他配置窗口。") from None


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
        raise ConfigError("无法保存配置，请检查目录权限和磁盘空间。") from None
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
        raise ConfigError("仅在已有配置且本机密钥缺失时可以重建。")
    master = require_crypto().generate_key(bit_length=256)
    # All profile fingerprints may still point to the lost key until the first repair.
    config["master_key_id"] = _key_id(master)
    _write_with_new_master(config, master)


def _find(config, profile_id):
    for profile in config["profiles"]:
        if profile["id"] == profile_id:
            return profile
    raise ConfigError("找不到配置，请刷新页面。")


def active(config):
    if not config["profiles"]:
        raise ConfigError("尚未配置图片服务。", "unconfigured")
    if not config["active_profile_id"]:
        raise ConfigError("请选择并启用一套配置。", "no_active_profile")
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
        raise ConfigError("配置名称已存在，请换一个名称。")
    key = data.get("api_key", "")
    if not isinstance(key, str) or not isinstance(data.get("activate", False), bool):
        raise ConfigError("配置格式错误。")
    key = key.strip()
    master = _master(config) if profiles else _read_master(config)
    create = master is None
    if key:
        if not key.isascii() or not key.isprintable() or " " in key:
            raise ConfigError("请检查 API Key 是否包含空格或无效字符。")
        if create:
            master = require_crypto().generate_key(bit_length=256)
        config["master_key_id"] = _key_id(master)
        profile["api_key_encrypted"] = _encrypt(profile, key, master)
    elif old and old["base_url"] == profile["base_url"]:
        _decrypt(old, master)
        profile["api_key_encrypted"] = old["api_key_encrypted"]
    else:
        raise ConfigError("新增配置或更改 Base URL 时必须填写 API Key。")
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
