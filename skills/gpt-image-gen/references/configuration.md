# Local image service settings

Run these commands from the skill folder or substitute the absolute path to the installed script. Use the same Python environment and OS account for setup and generation.

```bash
uv pip install openai cryptography
python scripts/image_gen.py config status --json
python scripts/image_gen.py config open
```

The editor needs only `cryptography`. For an isolated environment without an activated virtualenv, use `uv run --with cryptography --with openai python scripts/image_gen.py ...` with the same arguments. No frontend installation is needed.

## First use and upgrades

Existing environment settings are ignored. Create a profile in the editor once after upgrading. No old credentials are imported or removed. Never put the key in chat, shell arguments, prompt files or batch input.

1. Choose a unique name. Enter the trusted API root including its version path, such as `https://api.openai.com/v1`. Omit the image endpoint. HTTPS is required except for loopback HTTP. The selected provider receives the key, prompts and any uploaded images.
2. Enter the API key locally. For OpenAI, obtain one from [API keys](https://platform.openai.com/api-keys). Select a default `gpt-image-*` model. New profiles start with `gpt-image-2`.
3. Click **保存配置**. The first profile becomes active. Choose **保存后启用** to switch on a later save, or **启用** on a saved profile. Saving and checking status make no provider requests.
4. Choose **完成配置** to stop the server. Closing the tab alone leaves the service waiting until the 10-minute idle timeout. Ctrl+C cancels waiting. Saved changes persist either way.

The editor binds to a random port on `127.0.0.1`. If browser launch fails, open the printed URL on that computer. Use `config open --no-browser` to print the link directly. Keep the link private. The session token is held in page memory, so reopen the original link or start a new session after reloading the page.

Use **编辑** to rename, change models or replace a key. An empty key keeps the existing one only when the Base URL is unchanged. **删除** requires confirmation. Deleting the active profile leaves no active service. Changes affect the next command. A running batch keeps its original connection.

## Status and recovery

`config status --json` returns `status`, `profile_count` and `active_profile` (name, Base URL and model when ready). Exit code 0 means locally ready. Other states return 1 with a message. Read the JSON even on exit 1.

| State or error | Action |
| --- | --- |
| `ready` | Continue. The provider has not verified the key yet. |
| `unconfigured` / `no_active_profile` | Offer to open the editor to add or enable a profile. |
| `missing_dependency` | Install the indicated dependency in the active Python environment. |
| `invalid_config` | For a decryption failure, offer the editor to replace the key or delete the profile. For unreadable, malformed or unsupported files, preserve the original. Have the user check permissions or back up and move the file before starting fresh. |
| HTTP 401 or 403 | Check the selected Base URL, credential and model access. Offer to reopen settings. Avoid resubmitting completed batch jobs. |

## Storage and privacy

All projects under the same OS user share `~/.config/gpt-image-gen/config.json`. The file contains readable profile metadata and AES-256-GCM encrypted keys. The fixed encryption key ships with this skill. This prevents casual plaintext viewing. Anyone with the file and skill can recover the keys. Protect the file and backups as credentials. Never commit or share them.

See the [CLI reference](cli.md) for model precedence and image commands.
