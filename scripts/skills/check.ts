import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadManifest } from './config'
import { validateFrontmatter } from './frontmatter'
import { skillDir } from './layout'
import { readLock, sha256 } from './lock'
import { deriveOpenaiMeta, OPENAI_FILE, renderOpenaiYaml, validateOpenaiYaml } from './openai-meta'
import { isLicenseFileName, UPSTREAM_FILE } from './provenance'
import { syncReadme } from './readme'
import { collectReadmeEntries } from './sync'

export interface CheckResult {
  errors: string[]
  notices: string[]
}

export async function checkRepo(root: string): Promise<CheckResult> {
  const errors: string[] = []
  const notices: string[] = []
  const lock = readLock(root)
  const { config } = await loadManifest(root, new Set(Object.keys(lock.skills)))
  const manifestNames = new Set(Object.keys(config.skills))

  for (const name of Object.keys(lock.skills)) {
    if (!manifestNames.has(name))
      errors.push(`锁定中存在清单外的条目 "${name}"，运行 pnpm skills sync 清理`)
  }

  for (const [name, entry] of Object.entries(config.skills)) {
    const lockEntry = lock.skills[name]
    if (!lockEntry) {
      errors.push(`清单条目 "${name}" 尚未收录，运行 pnpm skills sync`)
      continue
    }
    if (lockEntry.source !== entry.source
      || lockEntry.path !== entry.path
      || (entry.ref !== undefined && entry.ref !== lockEntry.ref)) {
      errors.push(`条目 "${name}" 的清单与锁定不一致（source/path/ref），运行 pnpm skills update ${name}`)
    }

    const dir = skillDir(root, entry.category, name)
    if (!existsSync(dir)) {
      errors.push(`条目 "${name}" 缺少收录目录 skills/${entry.category}/${name}`)
      continue
    }

    for (const [rel, hash] of Object.entries(lockEntry.files)) {
      const file = join(dir, rel)
      if (!existsSync(file)) {
        errors.push(`${name}: 缺少文件 ${rel}`)
        continue
      }
      if (sha256(readFileSync(file)) !== hash)
        notices.push(`${name}: 本地改写 ${rel}`)
    }

    const skillFile = join(dir, 'SKILL.md')
    if (existsSync(skillFile)) {
      for (const error of validateFrontmatter(readFileSync(skillFile, 'utf8'), name))
        errors.push(`${name}: ${error}`)
    }

    if (!existsSync(join(dir, UPSTREAM_FILE)))
      errors.push(`${name}: 缺少 ${UPSTREAM_FILE}`)

    if (!entry.unlicensed) {
      const hasLicense = readdirSync(dir).some(file => isLicenseFileName(file))
      if (!hasLicense)
        errors.push(`${name}: 缺少上游许可证文件`)
    }

    const openaiPath = join(dir, OPENAI_FILE)
    if (Object.hasOwn(lockEntry.files, OPENAI_FILE)) {
      if (existsSync(openaiPath)) {
        for (const error of validateOpenaiYaml(readFileSync(openaiPath, 'utf8')))
          errors.push(`${name}: ${error}`)
      }
    }
    else if (entry.openai !== false) {
      if (!existsSync(openaiPath)) {
        errors.push(`${name}: 缺少 ${OPENAI_FILE}，运行 pnpm skills sync`)
      }
      else {
        const content = readFileSync(openaiPath, 'utf8')
        for (const error of validateOpenaiYaml(content))
          errors.push(`${name}: ${error}`)
        if (existsSync(skillFile)) {
          try {
            const expected = renderOpenaiYaml(deriveOpenaiMeta(name, readFileSync(skillFile, 'utf8'), entry.openai)!)
            if (content !== expected)
              errors.push(`${name}: ${OPENAI_FILE} 与 SKILL.md 不一致，运行 pnpm skills sync`)
          }
          catch {
            // SKILL.md 自身的问题已由 frontmatter 校验报告
          }
        }
      }
    }
  }

  const readmeFile = join(root, 'README.md')
  const readmeText = existsSync(readmeFile) ? readFileSync(readmeFile, 'utf8') : ''
  const entries = collectReadmeEntries(root, config, lock)
  if (syncReadme(readmeText, entries, []) !== readmeText)
    errors.push('README 索引与清单不一致，运行 pnpm skills sync')

  return { errors, notices }
}
