# Repository Guidelines

## Project Structure & Module Organization

This repository contains agent skills and TypeScript CLI packages. Each standalone skill is self-contained in
`skills/<category>/<skill-name>/`: `SKILL.md` is the entry point, `agents/openai.yaml`
contains agent metadata when needed, and `references/` or `rules/` holds
supporting material. Keep a skill's documentation and its supporting files in
that directory. CLI packages live in `packages/`; `packages/agent-notes/`
contains the Notes CLI, stable document contracts, runtime and installable skill
assets. Install those assets through the CLI. Root configuration lives in
`package.json`, `pnpm-workspace.yaml`, `tsconfig.json`, and `eslint.config.js`.

When maintaining Agent Notes, read [its package guidelines](packages/agent-notes/AGENTS.md)
for the product constraints, contract references and change-specific validation.

Use lowercase kebab-case for skill directories and related files, for example
`skills/design/product-interface-design/`. Keep Markdown links relative to the
file that owns them.

## Skill Categories

Every skill lives in one category directory under `skills/`:

- `design/` — interface design and visual asset generation.
- `engineering/` — planning and executing code work.
- `productivity/` — thinking, clarification and memory workflows.
- `writing/` — technical documentation and contributor guides.

Place each new skill in one category. Use `in-progress/` and `deprecated/` only
when a skill actually needs that lifecycle state; do not create empty lifecycle
directories.

## Skill 收录

外部 skill 通过根目录清单 `skills-sources.ts`（或同结构的 `skills-sources.json`，二者只能存在一个）收录进 `skills/<category>/<name>/`。清单由人维护，脚本只读不写；`.agents/skills` 与 `skills-lock.json` 属于本地安装层，不受影响。

- `pnpm skills sync [name] [--force]`：按清单收敛——收录新条目（解析 ref、复制目录、生成 `UPSTREAM.md`、复制上游 LICENSE、生成 `agents/openai.yaml`）、清理清单已删除的条目、移动改分类的目录、按锁定 commit 恢复缺失文件、刷新 README 条目。不推进上游 commit，不覆盖本地改写；`--force` 丢弃本地改写并重置到锁定版本。
- `pnpm skills update [name] [--accept]`：解析 ref 最新提交；未改写文件直接 fast-forward，本地改写文件用 `git merge-file` 三方合并；有冲突时写入冲突标记且不推进锁定，人工解决后运行 `pnpm skills update <name> --accept`。
- `pnpm skills check`：离线校验清单、`skills-sources.lock.json`、目录、frontmatter、`UPSTREAM.md`、许可证、`agents/openai.yaml` 与 README 索引；本地改写只提示，不算失败。

清单条目字段：`source`（`owner/repo`、git URL 或本地 git 仓库路径）、`path`（上游 skill 目录）、`ref`（缺省为上游默认分支）、`category`（`skills/` 下已有目录）、`unlicensed`（确认无许可证时显式设为 `true`）、`openai`（`false` 关闭生成与校验，或覆盖对象 `{ displayName?, shortDescription?, defaultPrompt?, allowImplicitInvocation? }`）。frontmatter 要求 `name` 等于目录名且为 kebab-case（≤64 字符）、`description` 非空（≤1024 字符）；上游 `name` 与目标名不同时只重写 `name` 字段。`skills-sources.lock.json` 记录 `source`、`path`、`ref`、`commit` 与上游文件的基线 hash，需提交进 git。脚本在 `scripts/skills/`，测试用 `pnpm test:skills`。

`agents/openai.yaml` 是派生文件：上游没有时由 `sync`/`update` 按本地 `SKILL.md` 派生（`display_name` = 目标名 Title Case，`short_description` = description 第一句；`disable-model-invocation: true` 映射为 `policy.allow_implicit_invocation: false`，否则不写 `policy`；`default_prompt` 只在 `openai.defaultPrompt` 提供时写入），每次刷新，勿手改，不入锁定。上游自带该文件时视为上游文件（进锁定、不生成不覆盖）。`check` 对未关闭的收录 skill 要求文件存在、schema 合法（`display_name` ≤64、`short_description`/`default_prompt` ≤1024）且与 `SKILL.md` 派生结果一致。

## Install, Lint, and Type-Check

- `pnpm install` installs dependencies using the package manager pinned in `package.json`.
- `pnpm lint` runs ESLint across the repository. It intentionally ignores
  `skills/**`, so validate changed Markdown and YAML links manually.
- `pnpm exec tsc --noEmit` type-checks TypeScript with the repository's strict
  compiler settings. Run it when changing TypeScript or its configuration.
- `pnpm test` runs package tests with Vitest.
- `pnpm --filter @hackycy/agent-notes build` builds the standalone Notes CLI.

The pre-commit hook verifies the frozen lockfile and runs lint-staged with ESLint.
Do not rely on it to check documentation changes.

## Coding and Documentation Style

Write TypeScript as strict ESM and follow the Antfu ESLint configuration. Match
the existing two-space indentation, single quotes, and no-semicolon style.
Prefer focused edits over unrelated formatting changes.

For skills, begin `SKILL.md` with YAML frontmatter containing a stable `name`
and precise `description`, then use concise Markdown headings. Put optional,
on-demand detail in `references/` rather than duplicating it in the entry point.

## Testing Guidelines

Use `pnpm lint` for all changes and run the TypeScript check and relevant Vitest
tests for code changes. Manually verify skill links, referenced paths, and
examples. For Notes distribution changes, pack the actual package and run
`pnpm --filter @hackycy/agent-notes test:bundle <absolute-cli-path>` against its
extracted CLI outside the checkout; the test accepts an optional Node executable
and another version's CLI for upgrade/downgrade checks. No coverage threshold is
configured.

## CLI Releases

Release only when explicitly requested. Run locally from a clean working tree
with npm publish access and Git push access to `origin`. Each CLI versions
independently; the root stays private. The entry point discovers public packages
with `bin` under `packages/` and releases only the selected CLI.

```sh
pnpm release
pnpm release --package @hackycy/agent-notes
pnpm release --package @hackycy/agent-notes --version 0.2.0 --yes
```

Omitted package names prompt for a CLI, or select the only candidate. Omitted
versions use bumpp's native prompt; `--yes` skips its confirmation. CI and
non-terminal callers must supply `--package`, `--version`, and `--yes`.

Before any version prompt, the entry point runs `npm whoami` in the selected
package against its publish registry (`publishConfig.registry`, else npm's
default) and exits with code 1 when not logged in, leaving the working tree
untouched.

bumpp updates only the selected manifest, then runs `npm publish` in that
package using its existing publish configuration and `prepack` build. After
npm returns success, bumpp creates `chore(release): <name>@<version>` and the
`<name>@<version>` tag. The entry point atomically pushes the current branch and
that tag to `origin`. CHANGELOG history is left as-is; GitHub Releases are not
created. Lint, type checking and tests remain development checks rather than
release gates; run `pnpm test:release` when changing release behavior.

If npm fails, preserve the version edit and investigate before retrying. If Git
fails after npm returns success, finish the reported Git step manually rather
than rerunning publication. The script preserves the current state without
automatic rollback or recovery.

## Commits and Pull Requests

Follow the established Conventional Commit style: `feat: add ...`,
`docs(skill-name): update ...`, or `chore(skills): remove ...`. Use an optional
scope for the affected skill or area and write an imperative summary.

Pull requests should state the user-facing effect, list validation performed,
and link the relevant issue when one exists. Include screenshots only when a
change affects rendered UI or visual assets. Keep generated files, local skill
installations, and secrets out of commits.
