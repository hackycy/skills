import { parse as parseYaml } from 'yaml'
import { parseFrontmatter } from './frontmatter'

export const OPENAI_FILE = 'agents/openai.yaml'

export interface OpenaiOverrides {
  displayName?: string
  shortDescription?: string
  defaultPrompt?: string
  allowImplicitInvocation?: boolean
}

export type OpenaiOption = boolean | OpenaiOverrides

export interface OpenaiMeta {
  displayName: string
  shortDescription: string
  defaultPrompt?: string
  allowImplicitInvocation?: boolean
}

const DISPLAY_NAME_MAX = 64
const TEXT_MAX = 1024

export function titleCaseName(name: string): string {
  return name
    .split('-')
    .filter(Boolean)
    .map(part => part[0].toUpperCase() + part.slice(1))
    .join(' ')
}

export function firstSentence(description: string): string {
  const text = description.replace(/\s+/g, ' ').trim()
  const match = /[。！？!?]|\.(?=\s|$)/.exec(text)
  const sentence = match ? text.slice(0, match.index) : text
  return sentence.replace(/[.。！？!?]+$/u, '').trim() || text
}

export function deriveOpenaiMeta(name: string, skillMd: string, option?: OpenaiOption): OpenaiMeta | null {
  if (option === false)
    return null
  const overrides: OpenaiOverrides = typeof option === 'object' ? option : {}
  const frontmatter = parseFrontmatter(skillMd)
  const description = frontmatter?.description
  if (!frontmatter || typeof description !== 'string' || !description.trim())
    throw new Error(`SKILL.md 缺少 description，无法派生 ${OPENAI_FILE}`)
  const allowImplicitInvocation = overrides.allowImplicitInvocation
    ?? (frontmatter['disable-model-invocation'] === true ? false : undefined)
  return {
    displayName: overrides.displayName ?? titleCaseName(name),
    shortDescription: overrides.shortDescription ?? firstSentence(description),
    ...(overrides.defaultPrompt === undefined ? {} : { defaultPrompt: overrides.defaultPrompt }),
    ...(allowImplicitInvocation === undefined ? {} : { allowImplicitInvocation }),
  }
}

export function renderOpenaiYaml(meta: OpenaiMeta): string {
  const lines = [
    '# 由 pnpm skills sync 根据 SKILL.md 生成，请勿手改。',
    'interface:',
    `  display_name: ${JSON.stringify(meta.displayName)}`,
    `  short_description: ${JSON.stringify(meta.shortDescription)}`,
  ]
  if (meta.defaultPrompt !== undefined)
    lines.push(`  default_prompt: ${JSON.stringify(meta.defaultPrompt)}`)
  if (meta.allowImplicitInvocation !== undefined) {
    lines.push('policy:')
    lines.push(`  allow_implicit_invocation: ${meta.allowImplicitInvocation}`)
  }
  return `${lines.join('\n')}\n`
}

function charLength(value: string): number {
  return [...value].length
}

export function validateOpenaiYaml(content: string): string[] {
  let parsed: unknown
  try {
    parsed = parseYaml(content)
  }
  catch {
    return [`${OPENAI_FILE} 不是有效的 YAML`]
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    return [`${OPENAI_FILE} 顶层必须是映射`]

  const root = parsed as Record<string, unknown>
  const errors: string[] = []
  const iface = root.interface
  if (typeof iface !== 'object' || iface === null || Array.isArray(iface)) {
    errors.push('缺少 interface 映射')
  }
  else {
    const { display_name: displayName, short_description: shortDescription, default_prompt: defaultPrompt } = iface as Record<string, unknown>
    if (typeof displayName !== 'string' || !displayName.trim())
      errors.push('interface.display_name 必须是非空字符串')
    else if (charLength(displayName) > DISPLAY_NAME_MAX)
      errors.push(`interface.display_name 超过 ${DISPLAY_NAME_MAX} 个字符`)
    if (typeof shortDescription !== 'string' || !shortDescription.trim())
      errors.push('interface.short_description 必须是非空字符串')
    else if (charLength(shortDescription) > TEXT_MAX)
      errors.push(`interface.short_description 超过 ${TEXT_MAX} 个字符`)
    if (defaultPrompt !== undefined) {
      if (typeof defaultPrompt !== 'string' || !defaultPrompt.trim())
        errors.push('interface.default_prompt 必须是非空字符串')
      else if (charLength(defaultPrompt) > TEXT_MAX)
        errors.push(`interface.default_prompt 超过 ${TEXT_MAX} 个字符`)
    }
  }
  if (root.policy !== undefined) {
    const policy = root.policy
    if (typeof policy !== 'object' || policy === null || Array.isArray(policy)) {
      errors.push('policy 必须是映射')
    }
    else {
      const allow = (policy as Record<string, unknown>).allow_implicit_invocation
      if (allow !== undefined && typeof allow !== 'boolean')
        errors.push('policy.allow_implicit_invocation 必须是布尔值')
    }
  }
  return errors
}
