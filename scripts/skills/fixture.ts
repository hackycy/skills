import type { CollectedSkill, SkillsSourcesConfig } from './config'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('./cli.ts', import.meta.url))
const argv = [process.execPath, '--import', import.meta.resolve('tsx'), cli]

const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }

const MIT_LICENSE = `MIT License

Copyright (c) 2026 Demo Author

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction.
`

export const DEMO_DESCRIPTION = 'Demo skill for tests.'

export function skillMd(name: string, overrides: { description?: string, body?: string, disableModelInvocation?: boolean } = {}): string {
  return [
    '---',
    `name: ${name}`,
    `description: ${overrides.description ?? DEMO_DESCRIPTION}`,
    ...(overrides.disableModelInvocation ? ['disable-model-invocation: true'] : []),
    '---',
    '',
    `# ${name}`,
    '',
    overrides.body ?? 'Line one.\nLine two.\nLine three.',
    '',
  ].join('\n')
}

const roots: string[] = []

export function cleanupFixtures(): void {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true })
}

export interface RunResult {
  status: number | null
  stdout: string
  stderr: string
}

export interface Fixture {
  base: string
  repo: string
  upstream: string
  writeRepo: (rel: string, content: string) => void
  readRepo: (rel: string) => string
  existsRepo: (rel: string) => boolean
  removeRepo: (rel: string) => void
  writeUpstream: (rel: string, content: string) => void
  removeUpstream: (rel: string) => void
  commitUpstream: (message: string) => string
  headUpstream: () => string
  writeManifest: (entries: Record<string, CollectedSkill>, kind?: 'json' | 'ts') => void
  writeSources: (config: SkillsSourcesConfig | unknown, kind?: 'json' | 'ts') => void
  readLock: () => { skills: Record<string, { source: string, path: string, ref: string, commit: string, files: Record<string, string> }> }
  defaultEntry: () => CollectedSkill
  run: (...args: string[]) => RunResult
}

export function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    env: gitEnv,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

export function createFixture(): Fixture {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'skills-cli-')))
  roots.push(base)
  const repo = join(base, 'repo')
  const upstream = join(base, 'upstream')

  for (const category of ['design', 'engineering', 'productivity', 'writing'])
    mkdirSync(join(repo, 'skills', category), { recursive: true })
  writeFileSync(join(repo, 'README.md'), [
    '# Test Skills',
    '',
    '## Skills',
    '',
    '### Design',
    '',
    '### Engineering',
    '',
    '### Productivity',
    '',
    '### Writing',
    '',
    '## License',
    '',
    'MIT',
    '',
  ].join('\n'))

  mkdirSync(join(upstream, 'pstack', 'skills', 'demo', 'references'), { recursive: true })
  writeFileSync(join(upstream, 'pstack', 'LICENSE'), MIT_LICENSE)
  writeFileSync(join(upstream, 'pstack', 'skills', 'demo', 'SKILL.md'), skillMd('demo'))
  writeFileSync(join(upstream, 'pstack', 'skills', 'demo', 'references', 'notes.md'), 'Notes.\n')
  git(upstream, 'init', '--initial-branch=main')
  git(upstream, 'config', 'user.name', 'Skill Test')
  git(upstream, 'config', 'user.email', 'skill@example.com')
  git(upstream, 'config', 'commit.gpgSign', 'false')
  git(upstream, 'add', '-A')
  git(upstream, 'commit', '-m', 'feat: initial skill')

  const writeRepo = (rel: string, content: string): void => {
    const file = join(repo, rel)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, content)
  }

  const writeSources = (config: SkillsSourcesConfig | unknown, kind: 'json' | 'ts' = 'json'): void => {
    if (kind === 'json') {
      writeRepo('skills-sources.json', `${JSON.stringify(config, null, 2)}\n`)
    }
    else {
      writeRepo('skills-sources.ts', `export default ${JSON.stringify(config, null, 2)}\n`)
    }
  }

  const writeManifest = (entries: Record<string, CollectedSkill>, kind: 'json' | 'ts' = 'json'): void => {
    writeSources({ skills: entries }, kind)
  }

  return {
    base,
    repo,
    upstream,
    writeRepo,
    readRepo: rel => readFileSync(join(repo, rel), 'utf8'),
    existsRepo: rel => existsSync(join(repo, rel)),
    removeRepo: (rel) => {
      rmSync(join(repo, rel), { recursive: true, force: true })
    },
    writeUpstream: (rel, content) => {
      const file = join(upstream, rel)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, content)
    },
    removeUpstream: (rel) => {
      rmSync(join(upstream, rel), { force: true })
    },
    commitUpstream: (message) => {
      git(upstream, 'add', '-A')
      git(upstream, 'commit', '-m', message)
      return git(upstream, 'rev-parse', 'HEAD')
    },
    headUpstream: () => git(upstream, 'rev-parse', 'HEAD'),
    writeManifest,
    writeSources,
    readLock: () => JSON.parse(readFileSync(join(repo, 'skills-sources.lock.json'), 'utf8')),
    defaultEntry: () => ({
      source: upstream,
      path: 'pstack/skills/demo',
      category: 'productivity',
    }),
    run: (...args) => {
      const result = spawnSync(argv[0], [...argv.slice(1), ...args], {
        cwd: repo,
        env: { ...gitEnv, CI: '1' },
        encoding: 'utf8',
        timeout: 60_000,
      })
      return { status: result.status, stdout: result.stdout, stderr: result.stderr }
    },
  }
}
