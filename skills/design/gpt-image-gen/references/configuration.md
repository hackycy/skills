# Local image service settings

Run these commands from the skill folder or substitute the absolute path to the installed script. Use the same Python environment and OS account for setup and generation.

```bash
uv pip install openai cryptography
python scripts/image_gen.py config status --json
python scripts/image_gen.py config open
```

The editor needs only `cryptography`. For an isolated environment without an activated virtualenv, use `uv run --with cryptography --with openai python scripts/image_gen.py ...` with the same arguments. No frontend installation is needed.

## First use

The editor opens in Simplified Chinese for Chinese browser locales and in English otherwise. Use the language button in the sidebar to switch languages without losing unsaved input. The browser remembers your choice. This guide uses the English button labels. CLI messages are always in English.

Set up each service in the local editor. The CLI uses credentials from the saved profiles. Never put a key in chat, shell arguments, prompt files or batch input.

1. Choose a unique name. Enter the trusted API root including its version path, such as `https://api.openai.com/v1`. Omit the image endpoint. HTTPS is required except for loopback HTTP. The selected provider receives the key, prompts and any uploaded images.
2. Enter the API key locally. For OpenAI, obtain one from [API keys](https://platform.openai.com/api-keys). Select a default `gpt-image-*` model. New profiles start with `gpt-image-2`.
3. Click **Save profile**. The first save activates the profile and creates a random local master key if needed. Future commands can run unattended, even after a restart. Choose **Activate on save** to switch on a later save, or **Activate** on a saved profile. Saving and checking status make no provider requests.
4. Choose **Finish** to stop the server. Closing the tab alone leaves the service waiting until the 10-minute idle timeout. Ctrl+C cancels waiting. Saved changes persist either way.

The editor binds to a random port on `127.0.0.1`. If browser launch fails, open the printed URL on that computer. Use `config open --no-browser` to print the link directly. Keep the link private. The session token is held in page memory, so reopen the original link or start a new session after reloading the page.

Use **Edit** to rename, change models or replace one service's API key. Leave it empty to keep a readable key when the Base URL is unchanged. **Delete** requires confirmation. Deleting the active profile leaves no active service. Changes affect the next command. A running batch keeps its original connection.

## Status and recovery

`config status --json` returns `status`, `profile_count` and `active_profile` (name, Base URL and model when ready). Exit code 0 means locally ready. Other states return 1 with a message. Read the JSON even on exit 1.

| State or error | Action |
| --- | --- |
| `ready` | Continue. The provider has not verified the key yet. |
| `unconfigured` / `no_active_profile` | Offer to open the editor to add or enable a profile. |
| `missing_dependency` | Install the indicated dependency in the active Python environment. |
| `invalid_config` | Follow the recovery steps below. Check the file's format and permissions. Back up the original before moving it to start fresh. |
| HTTP 401 or 403 | Check the selected Base URL, credential and model access. Offer to reopen settings. Avoid resubmitting completed batch jobs. |

### Recovering access

Ask `$gpt-image-gen` for the master key path on your system.

- **One API key fails.** In `config open`, choose **Edit**, verify the service address, then enter a replacement key. You can also enable another working profile.
- **The master key is missing.** Restore the matching `master.key` from backup first and click **Check again**. If you have no backup, choose **Rebuild master key** and confirm. The new master key cannot decrypt old entries. Profile details and ciphertext stay in place until you replace each API key individually. Only repaired services can be used.
- **The master key is invalid.** Check the path, permissions and matching backup. The editor refuses to overwrite an existing key. If recovery is impossible, back up the files, move the invalid key aside, then click **Check again** to access the rebuild option.

## Storage and privacy

All projects for the same OS user share one configuration and one master key. The CLI resolves `~` using the first nonempty value of `USERPROFILE` and `HOME`, in that order. If both are missing or empty, it asks the operating system for the user's home directory.

The configuration at `~/.hackycy/skills/gpt-image-gen/config.json` stores readable profile names, service URLs, models and key fingerprints. Each API key is encrypted with AES-256-GCM and bound to its profile ID and Base URL.

The random 32-byte master key is stored separately. No system keychain or password prompt is required.

| Platform | Master key path |
| --- | --- |
| macOS | `~/Library/Application Support/hackycy/skills/gpt-image-gen/master.key` |
| Linux | `$XDG_DATA_HOME/hackycy/skills/gpt-image-gen/master.key` |
| Windows | `%LOCALAPPDATA%\hackycy\skills\gpt-image-gen\master.key` |

Linux and Windows use the data directory variable only when it contains an absolute path. If it is missing, empty or relative, Linux uses `~/.local/share` and Windows uses `~\AppData\Local`.

On POSIX systems the two dedicated directories use mode `0700` and the files use `0600`. Opening the editor, checking status and previewing with `--dry-run` never create or replace either file.

Copying the configuration directory alone does not provide the master key. Anyone who can read both files, including software running as your user or someone with a full home-directory backup, can recover the API keys. Keep backups separate and private. Never commit or share either file.

See the [CLI reference](cli.md) for model precedence and image commands.
