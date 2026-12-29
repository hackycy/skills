import type { SkillsSourcesConfig } from './config'
import type { LockFile } from './lock'
import type { ReadmeEntry } from './readme'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import process from 'node:process'
import { confirm, isCancel, isCI } from '@clack/prompts'
import { loadManifest } from './config'
import { parseFrontmatter } from './frontmatter'
import { UpstreamClient } from './git'
import { findCollectedDirs, listAllFiles, skillDir } from './layout'
import { readLock, sha256, writeLock } from './lock'
import { OPENAI_FILE } from './openai-meta'
import { UPSTREAM_FILE } from './provenance'
import { syncReadme } from './readme'
import { applySnapshot, prepareSnapshot, writeDerived, writeFileAt } from './snapshot'

export interface SyncOptions {
  name?: string
  force?: boolean
}

export function collectReadmeEntries(root: string, config: SkillsSourcesConfig, lock: LockFile): ReadmeEntry[] {
  const entries: ReadmeEntry[] = []
  for (const [name, entry] of Object.entries(config.skills)) {
    if (!lock.skills[name])
      continue
    const skillFile = join(skillDir(root, entry.category, name), 'SKILL.md')
    let description = ''
    if (existsSync(skillFile)) {
      const frontmatter = parseFrontmatter(readFileSync(skillFile, 'utf8'))
      if (typeof frontmatter?.description === 'string')
        description = frontmatter.description
    }
    entries.push({ name, category: entry.category, description })
  }
  return entries
}

export function refreshReadme(root: string, config: SkillsSourcesConfig, lock: LockFile, removed: string[] = []): void {
  const readmeFile = join(root, 'README.md')
  const entries = collectReadmeEntries(root, config, lock)
  if (!existsSync(readmeFile) && !entries.length)
    return
  const before = existsSync(readmeFile) ? readFileSync(readmeFile, 'utf8') : ''
  const after = syncReadme(before, entries, removed)
  if (after !== before)
    writeFileSync(readmeFile, after)
}

export function ensureTargetDir(root: string, name: string, category: string): string {
  const dirs = findCollectedDirs(root, name)
  if (dirs.length > 1)
    throw new Error(`发现多个同名收录目录：${dirs.map(dir => relative(root, dir)).join('、')}`)
  const target = skillDir(root, category, name)
  if (!dirs.length) {
    mkdirSync(target, { recursive: true })
    return target
  }
  if (dirs[0] === target)
    return target
  if (existsSync(target))
    throw new Error(`目标目录 skills/${category}/${name} 已存在`)
  mkdirSync(dirname(target), { recursive: true })
  renameSync(dirs[0], target)
  console.log(`→ 移动 ${name} 到 skills/${category}/`)
  return target
}

export async function sync(root: string, options: SyncOptions = {}): Promise<void> {
  const interactive = !isCI() && !!process.stdin.isTTY && !!process.stdout.isTTY
  const lock = readLock(root)
  const { config } = await loadManifest(root, new Set(Object.keys(lock.skills)))
  const manifestNames = new Set(Object.keys(config.skills))
  if (options.name && !manifestNames.has(options.name) && !lock.skills[options.name])
    throw new Error(`清单与锁定中都不存在 "${options.name}"`)
  const inScope = (name: string) => !options.name || name === options.name
  const removed = Object.keys(lock.skills).filter(name => !manifestNames.has(name) && inScope(name))
  const added = Object.keys(config.skills).filter(name => !lock.skills[name] && inScope(name))
  const existing = Object.keys(config.skills).filter(name => lock.skills[name] && inScope(name))

  if (removed.length) {
    if (interactive) {
      const ok = await confirm({ message: `将移除以下收录（目录、锁定条目与 README 条目）：${removed.join('、')}。继续？` })
      if (isCancel(ok) || !ok)
        throw new Error('已取消')
    }
    for (const name of removed) {
      for (const dir of findCollectedDirs(root, name))
        rmSync(dir, { recursive: true, force: true })
      delete lock.skills[name]
      console.log(`- 移除 ${name}`)
    }
  }

  const client = new UpstreamClient(root)
  let lockChanged = removed.length > 0
  try {
    for (const name of added) {
      const entry = config.skills[name]
      const dir = skillDir(root, entry.category, name)
      if (existsSync(dir))
        throw new Error(`目标目录 skills/${entry.category}/${name} 已存在`)
      const resolved = client.resolveRef(entry.source, entry.ref)
      const snapshot = prepareSnapshot(client, name, entry.source, resolved.commit, entry.path, entry.unlicensed ?? false)
      const meta = { source: entry.source, path: entry.path, ref: resolved.ref, commit: resolved.commit }
      applySnapshot(dir, name, meta, snapshot, entry.openai)
      lock.skills[name] = { ...meta, files: snapshot.hashes }
      lockChanged = true
      console.log(`+ 收录 ${name} ← ${entry.source}@${resolved.commit.slice(0, 7)}（${entry.path}）`)
    }

    for (const name of existing) {
      const entry = config.skills[name]
      const lockEntry = lock.skills[name]
      const dir = ensureTargetDir(root, name, entry.category)
      const snapshot = prepareSnapshot(client, name, lockEntry.source, lockEntry.commit, lockEntry.path, entry.unlicensed ?? false)
      for (const [rel, hash] of Object.entries(lockEntry.files)) {
        if (snapshot.hashes[rel] !== hash)
          throw new Error(`条目 "${name}" 的基线 hash 与上游内容不一致（${rel}）；可运行 pnpm skills update ${name} 重新对齐`)
      }
      const meta = { source: lockEntry.source, path: lockEntry.path, ref: lockEntry.ref, commit: lockEntry.commit }
      if (options.force) {
        const allowed = new Set([
          ...Object.keys(lockEntry.files),
          UPSTREAM_FILE,
          ...(snapshot.files.has(OPENAI_FILE) || entry.openai === false ? [] : [OPENAI_FILE]),
          ...(snapshot.license.from === 'ancestor' ? snapshot.license.files.map(file => file.name) : []),
        ])
        for (const [rel, content] of snapshot.files)
          writeFileAt(dir, rel, content)
        for (const rel of listAllFiles(dir)) {
          if (!allowed.has(rel))
            rmSync(join(dir, rel))
        }
        writeDerived(dir, name, meta, snapshot.license, snapshot.files, entry.openai)
        console.log(`↺ ${name} 已重置到锁定版本`)
        continue
      }
      const modified: string[] = []
      for (const [rel, hash] of Object.entries(lockEntry.files)) {
        const target = join(dir, rel)
        if (!existsSync(target)) {
          writeFileAt(dir, rel, snapshot.files.get(rel)!)
          console.log(`↺ 恢复 ${name}/${rel}`)
          continue
        }
        if (sha256(readFileSync(target)) !== hash)
          modified.push(rel)
      }
      writeDerived(dir, name, meta, snapshot.license, snapshot.files, entry.openai)
      if (modified.length)
        console.log(`· ${name} 有本地改写（保留）：${modified.join('、')}`)
      else
        console.log(`= ${name} 已与锁定一致`)
    }
  }
  finally {
    client.close()
  }

  refreshReadme(root, config, lock, removed)
  if (lockChanged)
    writeLock(root, lock)
}
