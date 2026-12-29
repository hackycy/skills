import { parse as parseYaml } from 'yaml'

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/
const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function parseFrontmatter(content: string): Record<string, unknown> | null {
  const match = FRONTMATTER_RE.exec(content)
  if (!match)
    return null
  try {
    const value = parseYaml(match[1])
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null
  }
  catch {
    return null
  }
}

export function validateFrontmatter(content: string, expectedName: string): string[] {
  const frontmatter = parseFrontmatter(content)
  if (!frontmatter)
    return ['缺少有效的 YAML frontmatter']

  const errors: string[] = []
  const name = frontmatter.name
  if (typeof name !== 'string' || !name) {
    errors.push('frontmatter 缺少 name')
  }
  else {
    if (name !== expectedName)
      errors.push(`frontmatter name "${name}" 与目标名 "${expectedName}" 不一致`)
    if (!SKILL_NAME_RE.test(name) || name.length > 64)
      errors.push(`frontmatter name "${name}" 必须为 kebab-case 且不超过 64 个字符`)
  }
  const description = frontmatter.description
  if (typeof description !== 'string' || !description.trim())
    errors.push('frontmatter 缺少 description')
  else if (description.length > 1024)
    errors.push('frontmatter description 超过 1024 个字符')
  return errors
}

export function skillDescription(content: string): string {
  const description = parseFrontmatter(content)?.description
  return typeof description === 'string' ? description : ''
}

/**
 * 只重写 frontmatter 里的 name 值，其余字节保持原样。
 */
export function rewriteName(content: string, name: string): string {
  const frontmatter = parseFrontmatter(content)
  if (!frontmatter || frontmatter.name === name)
    return content
  const match = FRONTMATTER_RE.exec(content)
  if (!match)
    return content
  const body = match[1]
  const bodyStart = match[0].indexOf('\n') + 1
  const nameLine = /^name[ \t]*:[^\r\n]*/m.exec(body)
  if (!nameLine)
    return content
  const start = bodyStart + nameLine.index
  const end = start + nameLine[0].length
  return `${content.slice(0, start)}name: ${name}${content.slice(end)}`
}
