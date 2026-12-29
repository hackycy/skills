import type { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadManifest } from './config'
import { UpstreamClient } from './git'
import { readLock, sha256, writeLock } from './lock'
import { deriveOpenaiMeta, OPENAI_FILE, renderOpenaiYaml } from './openai-meta'
import { prepareSnapshot, writeDerived, writeFileAt } from './snapshot'
import { ensureTargetDir, refreshReadme } from './sync'

export interface UpdateOptions {
  name?: string
  accept?: boolean
}

export interface UpdateResult {
  conflicts: string[]
}

interface MergeResult {
  content: Buffer
  conflicts: number
  binary: boolean
}

function mergeFile(ours: Buffer, base: Buffer, theirs: Buffer): MergeResult {
  if (ours.includes(0) || base.includes(0) || theirs.includes(0))
    return { content: ours, conflicts: 1, binary: true }
  const dir = mkdtempSync(join(tmpdir(), 'skills-merge-'))
  try {
    const oursPath = join(dir, 'ours')
    const basePath = join(dir, 'base')
    const theirsPath = join(dir, 'theirs')
    writeFileSync(oursPath, ours)
    writeFileSync(basePath, base)
    writeFileSync(theirsPath, theirs)
    try {
      const content = execFileSync('git', ['merge-file', '-p', oursPath, basePath, theirsPath], {
        maxBuffer: 512 * 1024 * 1024,
      })
      return { content, conflicts: 0, binary: false }
    }
    catch (error) {
      const failed = error as { status?: number, stdout?: Buffer }
      if (typeof failed.status === 'number' && failed.status > 0 && failed.stdout)
        return { content: failed.stdout, conflicts: failed.status, binary: false }
      throw error
    }
  }
  finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function applyChange(
  dir: string,
  rel: string,
  oldContent: Buffer | undefined,
  newContent: Buffer | undefined,
  baselineHash: string | undefined,
): { kind: 'changed' | 'conflict' | 'none', message?: string } {
  const localPath = join(dir, rel)
  const local = existsSync(localPath) ? readFileSync(localPath) : null

  if (!newContent) {
    if (!local)
      return { kind: 'none' }
    const clean = oldContent !== undefined && baselineHash !== undefined && sha256(local) === baselineHash
    if (clean) {
      rmSync(localPath)
      return { kind: 'changed', message: `D ${rel}` }
    }
    return { kind: 'conflict', message: `${rel}（上游已删除，本地有改写，保留本地）` }
  }

  if (!local) {
    writeFileAt(dir, rel, newContent)
    return { kind: 'changed', message: `${oldContent ? 'M' : 'A'} ${rel}` }
  }

  if (!oldContent) {
    if (local.equals(newContent))
      return { kind: 'none' }
    return { kind: 'conflict', message: `${rel}（上游新增文件与本地文件冲突，保留本地）` }
  }

  const clean = baselineHash !== undefined && sha256(local) === baselineHash
  if (clean) {
    writeFileAt(dir, rel, newContent)
    return { kind: 'changed', message: `M ${rel}` }
  }

  const merged = mergeFile(local, oldContent, newContent)
  writeFileAt(dir, rel, merged.content)
  if (merged.conflicts > 0)
    return { kind: 'conflict', message: `${rel}（${merged.binary ? '二进制文件，' : ''}合并冲突）` }
  return { kind: 'changed', message: `M ${rel}（三方合并）` }
}

export async function update(root: string, options: UpdateOptions = {}): Promise<UpdateResult> {
  if (options.accept && !options.name)
    throw new Error('--accept 需要指定条目名：pnpm skills update <name> --accept')
  const lock = readLock(root)
  const { config } = await loadManifest(root, new Set(Object.keys(lock.skills)))
  if (options.name && !config.skills[options.name])
    throw new Error(`清单中不存在 "${options.name}"`)
  const names = options.name ? [options.name] : Object.keys(config.skills)
  const client = new UpstreamClient(root)
  const conflicts: string[] = []
  let lockChanged = false

  try {
    for (const name of names) {
      const entry = config.skills[name]
      const lockEntry = lock.skills[name]
      if (!lockEntry) {
        console.log(`! ${name} 尚未收录，先运行 pnpm skills sync`)
        continue
      }
      const resolved = client.resolveRef(entry.source, entry.ref)
      const dir = ensureTargetDir(root, name, entry.category)
      const meta = { source: entry.source, path: entry.path, ref: resolved.ref, commit: resolved.commit }
      const newSnapshot = prepareSnapshot(client, name, entry.source, resolved.commit, entry.path, entry.unlicensed ?? false)

      if (options.accept) {
        lock.skills[name] = { ...meta, files: newSnapshot.hashes }
        writeDerived(dir, name, meta, newSnapshot.license, newSnapshot.files, entry.openai)
        lockChanged = true
        console.log(`✓ ${name} 已接纳上游 ${resolved.commit.slice(0, 7)}（保留本地改写）`)
        continue
      }

      const manifestChanged = entry.source !== lockEntry.source
        || entry.path !== lockEntry.path
        || resolved.ref !== lockEntry.ref
      if (!manifestChanged && resolved.commit === lockEntry.commit) {
        console.log(`✓ ${name} 已是最新（${lockEntry.commit.slice(0, 7)}）`)
        continue
      }

      const oldSnapshot = prepareSnapshot(client, name, lockEntry.source, lockEntry.commit, lockEntry.path, entry.unlicensed ?? false)
      let previousOpenai: string | null = null
      if (!oldSnapshot.files.has(OPENAI_FILE) && entry.openai !== false) {
        const localSkill = join(dir, 'SKILL.md')
        if (existsSync(localSkill)) {
          try {
            const derived = deriveOpenaiMeta(name, readFileSync(localSkill, 'utf8'), entry.openai)
            previousOpenai = derived ? renderOpenaiYaml(derived) : null
          }
          catch {
            previousOpenai = null
          }
        }
      }
      const rels = [...new Set([...oldSnapshot.files.keys(), ...newSnapshot.files.keys()])].sort()
      const changes: string[] = []
      const targetConflicts: string[] = []
      for (const rel of rels) {
        const oldContent = oldSnapshot.files.get(rel)
        const newContent = newSnapshot.files.get(rel)
        if (oldContent && newContent && oldContent.equals(newContent))
          continue
        if (rel === OPENAI_FILE && !oldContent && newContent && previousOpenai !== null) {
          const localPath = join(dir, OPENAI_FILE)
          if (existsSync(localPath) && readFileSync(localPath, 'utf8') === previousOpenai) {
            writeFileAt(dir, rel, newContent)
            changes.push(`A ${rel}`)
            continue
          }
        }
        const result = applyChange(dir, rel, oldContent, newContent, lockEntry.files[rel])
        if (result.kind === 'changed' && result.message)
          changes.push(result.message)
        else if (result.kind === 'conflict' && result.message)
          targetConflicts.push(result.message)
      }

      if (changes.length) {
        console.log(`~ ${name} ${lockEntry.commit.slice(0, 7)} → ${resolved.commit.slice(0, 7)}`)
        for (const change of changes)
          console.log(`  ${change}`)
      }
      if (targetConflicts.length) {
        console.log(`! ${name} 存在冲突，锁定未推进：`)
        for (const conflict of targetConflicts)
          console.log(`  - ${conflict}`)
        console.log(`  解决后运行 pnpm skills update ${name} --accept`)
        conflicts.push(name)
        continue
      }

      lock.skills[name] = { ...meta, files: newSnapshot.hashes }
      writeDerived(dir, name, meta, newSnapshot.license, newSnapshot.files, entry.openai)
      lockChanged = true
      if (!changes.length)
        console.log(`✓ ${name} 更新到 ${resolved.commit.slice(0, 7)}`)
    }
  }
  finally {
    client.close()
  }

  if (lockChanged)
    writeLock(root, lock)
  refreshReadme(root, config, lock)
  return { conflicts }
}
