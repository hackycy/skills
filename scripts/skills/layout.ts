import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export function skillDir(root: string, category: string, name: string): string {
  return join(root, 'skills', category, name)
}

export function findCollectedDirs(root: string, name: string): string[] {
  const skillsRoot = join(root, 'skills')
  if (!existsSync(skillsRoot))
    return []
  const dirs: string[] = []
  for (const category of readdirSync(skillsRoot, { withFileTypes: true })) {
    if (!category.isDirectory())
      continue
    const dir = join(skillsRoot, category.name, name)
    if (existsSync(dir))
      dirs.push(dir)
  }
  return dirs
}

export function joinRepoPath(dir: string, rel: string): string {
  return dir === '.' ? rel : `${dir}/${rel}`
}

export function listAllFiles(dir: string, prefix = ''): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory())
      results.push(...listAllFiles(join(dir, entry.name), rel))
    else
      results.push(rel)
  }
  return results
}
