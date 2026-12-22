"""Per-user GPT Image connections. Only the API key is encrypted."""

from __future__ import annotations

import base64
import json
import os
import re
import tempfile
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

DEFAULT_MODEL = "gpt-image-2"
CONFIG_PATH = Path.home() / ".config" / "gpt-image-gen" / "config.json"
# Public, stable across installations. Prevents casual plaintext exposure only.
_FILE_KEY = bytes.fromhex("8bf5e9aff73ee02e65cf692e2aefeba501f5d8099019f857e8e7a32373771014")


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
    return AESGCM(_FILE_KEY)


def _aad(profile):
    return (profile["id"] + "\n" + profile["base_url"]).encode()


def _encrypt(profile, key):
    nonce = os.urandom(12)
    ciphertext = require_crypto().encrypt(nonce, key.encode(), _aad(profile))
    return {"nonce": base64.b64encode(nonce).decode(),
            "ciphertext": base64.b64encode(ciphertext).decode()}


def _decrypt(profile):
    cipher = require_crypto()
    from cryptography.exceptions import InvalidTag

    try:
        data = profile["api_key_encrypted"]
        nonce = base64.b64decode(data["nonce"], validate=True)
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
        config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        if (not isinstance(config, dict) or config.get("version") != 1
                or not isinstance(config["profiles"], list)):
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
        return {"version": 1, "active_profile_id": None, "profiles": []}
    except (OSError, KeyError, TypeError, ValueError, ConfigError, RecursionError):
        raise ConfigError(f"配置无法读取或版本不受支持，请先备份并检查 {CONFIG_PATH}") from None


def _write(config):
    directory = CONFIG_PATH.parent
    tmp = None
    try:
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        if os.name == "posix":
            directory.chmod(0o700)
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


def connection():
    profile = active(load())
    return {**_metadata(profile), "api_key": _decrypt(profile)}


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
        profile = active(config)
        _decrypt(profile)
        result.update(status="ready", active_profile=_metadata(profile))
    except ConfigError as exc:
        result.update(status=exc.status, message=str(exc))
    return result


def listing():
    config = load()
    profiles = []
    for profile in config["profiles"]:
        try:
            _decrypt(profile)
            valid = True
        except ConfigError as exc:
            if exc.status == "missing_dependency":
                raise
            valid = False
        profiles.append({**_metadata(profile), "id": profile["id"], "key_valid": valid})
    return {"active_profile_id": config["active_profile_id"], "profiles": profiles}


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
    if key:
        if not key.isascii() or not key.isprintable() or " " in key:
            raise ConfigError("请检查 API Key 是否包含空格或无效字符。")
        profile["api_key_encrypted"] = _encrypt(profile, key)
    elif old and old["base_url"] == profile["base_url"]:
        _decrypt(old)
        profile["api_key_encrypted"] = old["api_key_encrypted"]
    else:
        raise ConfigError("新增配置或更改 Base URL 时必须填写 API Key。")
    if not profiles or data.get("activate"):
        config["active_profile_id"] = profile["id"]
    if old:
        profiles[profiles.index(old)] = profile
    else:
        profiles.append(profile)
    _write(config)


def activate(profile_id):
    config = load()
    _decrypt(_find(config, profile_id))
    config["active_profile_id"] = profile_id
    _write(config)


def delete(profile_id):
    config = load()
    config["profiles"].remove(_find(config, profile_id))
    if config["active_profile_id"] == profile_id:
        config["active_profile_id"] = None
    _write(config)
