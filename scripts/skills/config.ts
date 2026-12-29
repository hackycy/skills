import type { OpenaiOption, OpenaiOverrides } from './openai-meta'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export interface CollectedSkill {
  source: string
  path: string
  ref?: string
  category: string
  unlicensed?: boolean
  openai?: OpenaiOption
}

export interface SkillsSourcesConfig {
  skills: Record<string, CollectedSkill>
}

export interface LoadedManifest {
  config: SkillsSourcesConfig
  file: string
}

const MANIFEST_FILES = ['skills-sources.ts', 'skills-sources.json'] as const
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const ALLOWED_FIELDS = new Set(['source', 'path', 'ref', 'category', 'unlicensed', 'openai'])
const OPENAI_FIELDS = new Set(['displayName', 'shortDescription', 'defaultPrompt', 'allowImplicitInvocation'])

export function defineConfig(config: SkillsSourcesConfig): SkillsSourcesConfig {
  return config
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeRepoPath(name: string, value: string): string {
  if (value.startsWith('/'))
    throw new Error(`条目 "${name}" 的 path 必须是仓库内相对路径：${value}`)
  const parts = value.split('/')
  if (parts.includes('..'))
    throw new Error(`条目 "${name}" 的 path 不能包含 ".."：${value}`)
  const cleaned = parts.filter(part => part !== '' && part !== '.')
  return cleaned.length ? cleaned.join('/') : '.'
}

function validateOpenai(name: string, value: unknown): OpenaiOption {
  if (typeof value === 'boolean')
    return value
  if (!isRecord(value))
    throw new Error(`条目 "${name}" 的 openai 必须是布尔值或覆盖对象`)

  const unknown = Object.keys(value).filter(key => !OPENAI_FIELDS.has(key))
  if (unknown.length)
    throw new Error(`条目 "${name}" 的 openai 包含不支持的字段：${unknown.join('、')}`)

  const result: OpenaiOverrides = {}
  for (const key of ['displayName', 'shortDescription', 'defaultPrompt'] as const) {
    const field = value[key]
    if (field === undefined)
      continue
    if (typeof field !== 'string' || !field.trim())
      throw new Error(`条目 "${name}" 的 openai.${key} 必须是非空字符串`)
    const limit = key === 'displayName' ? 64 : 1024
    if ([...field].length > limit)
      throw new Error(`条目 "${name}" 的 openai.${key} 超过 ${limit} 个字符`)
    result[key] = field
  }
  if (value.allowImplicitInvocation !== undefined) {
    if (typeof value.allowImplicitInvocation !== 'boolean')
      throw new Error(`条目 "${name}" 的 openai.allowImplicitInvocation 必须是布尔值`)
    result.allowImplicitInvocation = value.allowImplicitInvocation
  }
  return result
}

function validateEntry(root: string, name: string, raw: unknown, managedNames: ReadonlySet<string>): CollectedSkill {
  if (!NAME_RE.test(name) || name.length > 64)
    throw new Error(`目标名 "${name}" 必须为 kebab-case 且不超过 64 个字符`)
  if (!isRecord(raw))
    throw new Error(`条目 "${name}" 必须是对象`)

  const unknown = Object.keys(raw).filter(key => !ALLOWED_FIELDS.has(key))
  if (unknown.length)
    throw new Error(`条目 "${name}" 包含不支持的字段：${unknown.join('、')}`)

  const { source, path, ref, category, unlicensed, openai } = raw
  if (typeof source !== 'string' || !source.trim())
    throw new Error(`条目 "${name}" 的 source 必须是非空字符串`)
  if (typeof path !== 'string' || !path.trim())
    throw new Error(`条目 "${name}" 的 path 必须是非空字符串`)
  if (typeof category !== 'string' || !category.trim())
    throw new Error(`条目 "${name}" 的 category 必须是非空字符串`)
  if (ref !== undefined && (typeof ref !== 'string' || !ref.trim()))
    throw new Error(`条目 "${name}" 的 ref 必须是非空字符串`)
  if (unlicensed !== undefined && typeof unlicensed !== 'boolean')
    throw new Error(`条目 "${name}" 的 unlicensed 必须是布尔值`)

  const normalizedPath = normalizeRepoPath(name, path.trim())
  const normalizedCategory = category.trim()
  const categoryDir = join(root, 'skills', normalizedCategory)
  if (!existsSync(categoryDir) || !statSync(categoryDir).isDirectory())
    throw new Error(`条目 "${name}" 的 category "${normalizedCategory}" 不是 skills/ 下的目录`)

  const target = join(categoryDir, name)
  if (!managedNames.has(name) && existsSync(target))
    throw new Error(`条目 "${name}" 的目标目录 skills/${normalizedCategory}/${name} 已存在，且不归清单管理`)

  return {
    source: source.trim(),
    path: normalizedPath,
    ...(ref === undefined ? {} : { ref: ref.trim() }),
    category: normalizedCategory,
    ...(unlicensed === undefined ? {} : { unlicensed }),
    ...(openai === undefined ? {} : { openai: validateOpenai(name, openai) }),
  }
}

export function validateConfig(root: string, raw: unknown, managedNames: ReadonlySet<string> = new Set()): SkillsSourcesConfig {
  if (!isRecord(raw))
    throw new Error('清单必须导出对象')
  const unknownRoot = Object.keys(raw).filter(key => key !== 'skills')
  if (unknownRoot.length)
    throw new Error(`清单包含不支持的顶层字段：${unknownRoot.join('、')}`)
  if (!isRecord(raw.skills))
    throw new Error('清单必须包含 skills 对象')

  const skills: Record<string, CollectedSkill> = {}
  for (const [name, entry] of Object.entries(raw.skills))
    skills[name] = validateEntry(root, name, entry, managedNames)
  return { skills }
}

export async function loadManifest(root: string, managedNames: ReadonlySet<string> = new Set()): Promise<LoadedManifest> {
  const found = MANIFEST_FILES.filter(file => existsSync(join(root, file)))
  if (!found.length)
    throw new Error(`未找到清单：请在仓库根目录创建 ${MANIFEST_FILES[0]}`)
  if (found.length > 1)
    throw new Error(`${MANIFEST_FILES.join(' 与 ')} 只能存在一个`)

  const file = join(root, found[0])
  let raw: unknown
  if (file.endsWith('.json')) {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  }
  else {
    const mod = await import(pathToFileURL(file).href) as { default?: unknown }
    raw = mod.default
  }
  return { config: validateConfig(root, raw, managedNames), file }
}
