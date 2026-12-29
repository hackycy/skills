import type { UpstreamClient } from './git'
import type { OpenaiOption } from './openai-meta'
import type { LicenseInfo, UpstreamMeta } from './provenance'
import { Buffer } from 'node:buffer'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { rewriteName, validateFrontmatter } from './frontmatter'
import { joinRepoPath } from './layout'
import { hashFiles } from './lock'
import { deriveOpenaiMeta, OPENAI_FILE, renderOpenaiYaml } from './openai-meta'
import { renderUpstreamMd, resolveLicense, UPSTREAM_FILE } from './provenance'

export interface Snapshot {
  files: Map<string, Buffer>
  license: LicenseInfo
  hashes: Record<string, string>
}

export function writeFileAt(dir: string, rel: string, content: Buffer | string): void {
  const target = join(dir, rel)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
}

export function prepareSnapshot(
  client: UpstreamClient,
  name: string,
  source: string,
  commit: string,
  skillPath: string,
  unlicensed: boolean,
): Snapshot {
  const rels = client.listTree(source, commit, skillPath)
  if (!rels.includes('SKILL.md'))
    throw new Error(`上游 ${source}@${commit} 的 ${skillPath} 中没有 SKILL.md`)
  if (rels.includes(UPSTREAM_FILE))
    throw new Error(`上游 ${skillPath} 已包含 ${UPSTREAM_FILE}，与生成的来源文件冲突`)

  const files = new Map<string, Buffer>()
  for (const rel of rels) {
    const content = client.readFile(source, commit, joinRepoPath(skillPath, rel))
    if (rel !== 'SKILL.md') {
      files.set(rel, content)
      continue
    }
    const rewritten = rewriteName(content.toString('utf8'), name)
    const errors = validateFrontmatter(rewritten, name)
    if (errors.length)
      throw new Error(`上游 ${source}@${commit} 的 ${joinRepoPath(skillPath, 'SKILL.md')} 未通过校验：${errors.join('；')}`)
    files.set(rel, Buffer.from(rewritten, 'utf8'))
  }

  const license = resolveLicense(client, source, commit, skillPath, files)
  if (license.from === 'none' && !unlicensed)
    throw new Error(`上游 ${source} 在 ${skillPath} 及其上级目录未找到 LICENSE/NOTICE；如确认可收录，请在清单中为该条目设置 unlicensed: true`)
  return { files, license, hashes: hashFiles(files) }
}

export function writeDerived(
  dir: string,
  name: string,
  meta: UpstreamMeta,
  license: LicenseInfo,
  upstreamFiles: ReadonlyMap<string, Buffer>,
  openai: OpenaiOption | undefined,
): void {
  writeFileAt(dir, UPSTREAM_FILE, renderUpstreamMd(meta, license))
  if (license.from === 'ancestor') {
    for (const file of license.files)
      writeFileAt(dir, file.name, file.content)
  }
  if (upstreamFiles.has(OPENAI_FILE))
    return
  if (openai === false) {
    rmSync(join(dir, OPENAI_FILE), { force: true })
    return
  }
  const skillMd = readFileSync(join(dir, 'SKILL.md'), 'utf8')
  const derived = deriveOpenaiMeta(name, skillMd, openai)
  if (derived)
    writeFileAt(dir, OPENAI_FILE, renderOpenaiYaml(derived))
}

export function applySnapshot(dir: string, name: string, meta: UpstreamMeta, snapshot: Snapshot, openai: OpenaiOption | undefined): void {
  for (const [rel, content] of snapshot.files)
    writeFileAt(dir, rel, content)
  writeDerived(dir, name, meta, snapshot.license, snapshot.files, openai)
}
