import { describe, expect, it } from 'vitest'
import { parseFrontmatter, rewriteName, skillDescription, validateFrontmatter } from './frontmatter'

const VALID = `---\nname: demo\ndescription: Demo skill.\n---\n\n# demo\n`

describe('frontmatter', () => {
  it('parses fields', () => {
    expect(parseFrontmatter(VALID)).toMatchObject({ name: 'demo', description: 'Demo skill.' })
  })

  it('validates a valid skill', () => {
    expect(validateFrontmatter(VALID, 'demo')).toEqual([])
  })

  it('reports name mismatch, missing fields, and missing frontmatter', () => {
    expect(validateFrontmatter(VALID, 'other').join()).toContain('不一致')
    expect(validateFrontmatter('---\nname: demo\n---\n', 'demo').join()).toContain('description')
    expect(validateFrontmatter('no frontmatter', 'demo').join()).toContain('frontmatter')
  })

  it('rejects overlong description and non-kebab name', () => {
    const long = VALID.replace('Demo skill.', 'x'.repeat(1025))
    expect(validateFrontmatter(long, 'demo').join()).toContain('1024')
    const bad = VALID.replace('name: demo', 'name: Demo_Skill')
    expect(validateFrontmatter(bad, 'demo').join()).toContain('kebab-case')
  })

  it('rewrites only the name field', () => {
    const original = `---\nname: "demo"\ndescription: "Keep: as is."\n---\n\nBody with name: demo.\n`
    const rewritten = rewriteName(original, 'renamed')
    expect(rewritten).toBe(`---\nname: renamed\ndescription: "Keep: as is."\n---\n\nBody with name: demo.\n`)
    expect(rewriteName(rewritten, 'renamed')).toBe(rewritten)
  })

  it('reads description', () => {
    expect(skillDescription(VALID)).toBe('Demo skill.')
  })
})
