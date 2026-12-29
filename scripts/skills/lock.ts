import type { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const LOCK_FILE = 'skills-sources.lock.json'

export interface LockEntry {
  source: string
  path: string
  ref: string
  commit: string
  files: Record<string, string>
}

export interface LockFile {
  skills: Record<string, LockEntry>
}

export function lockPath(root: string): string {
  return join(root, LOCK_FILE)
}

export function readLock(root: string): LockFile {
  const file = lockPath(root)
  if (!existsSync(file))
    return { skills: {} }
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<LockFile>
  if (!parsed || typeof parsed !== 'object' || typeof parsed.skills !== 'object' || parsed.skills === null)
    throw new Error(`${LOCK_FILE} 格式无效`)
  return { skills: parsed.skills }
}

export function serializeLock(lock: LockFile): string {
  const skills: Record<string, LockEntry> = {}
  for (const name of Object.keys(lock.skills).sort()) {
    const entry = lock.skills[name]
    const files: Record<string, string> = {}
    for (const key of Object.keys(entry.files).sort())
      files[key] = entry.files[key]
    skills[name] = {
      source: entry.source,
      path: entry.path,
      ref: entry.ref,
      commit: entry.commit,
      files,
    }
  }
  return `${JSON.stringify({ skills }, null, 2)}\n`
}

export function writeLock(root: string, lock: LockFile): void {
  writeFileSync(lockPath(root), serializeLock(lock))
}

export function sha256(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex')
}

export function hashFiles(files: Map<string, Buffer>): Record<string, string> {
  const hashes: Record<string, string> = {}
  for (const key of [...files.keys()].sort())
    hashes[key] = sha256(files.get(key)!)
  return hashes
}
