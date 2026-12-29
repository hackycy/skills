import { afterEach, describe, expect, it } from 'vitest'
import { cleanupFixtures, createFixture } from './fixture'

afterEach(cleanupFixtures)

function setup() {
  const fx = createFixture()
  fx.writeManifest({ demo: fx.defaultEntry() })
  const result = fx.run('sync')
  expect(result.status, result.stderr).toBe(0)
  return fx
}

describe('check', () => {
  it('passes on a clean collection', () => {
    const fx = setup()
    const result = fx.run('check')
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('检查通过')
    expect(result.stdout).not.toContain('openai.yaml')
  })

  it('fails when the generated agents/openai.yaml is missing or stale', () => {
    let fx = setup()
    fx.removeRepo('skills/productivity/demo/agents/openai.yaml')
    let result = fx.run('check')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('缺少 agents/openai.yaml')

    fx = setup()
    const file = 'skills/productivity/demo/agents/openai.yaml'
    fx.writeRepo(file, `${fx.readRepo(file)}policy:\n  allow_implicit_invocation: true\n`)
    result = fx.run('check')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('与 SKILL.md 不一致')
  })

  it('skips the openai.yaml requirement when openai is false', () => {
    const fx = createFixture()
    fx.writeManifest({ demo: { ...fx.defaultEntry(), openai: false } })
    expect(fx.run('sync').status).toBe(0)
    expect(fx.existsRepo('skills/productivity/demo/agents/openai.yaml')).toBe(false)
    const result = fx.run('check')
    expect(result.status, result.stderr).toBe(0)
  })

  it('validates an upstream-provided agents/openai.yaml without drift checks', () => {
    const fx = createFixture()
    fx.writeUpstream('pstack/skills/demo/agents/openai.yaml', 'interface:\n  display_name: ""\n  short_description: ""\n')
    fx.commitUpstream('feat: add openai metadata')
    fx.writeManifest({ demo: fx.defaultEntry() })
    expect(fx.run('sync').status).toBe(0)
    const result = fx.run('check')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('display_name')
    expect(result.stderr).toContain('short_description')
  })

  it('reports local modifications as notices without failing', () => {
    const fx = setup()
    fx.writeRepo('skills/productivity/demo/SKILL.md', `${fx.readRepo('skills/productivity/demo/SKILL.md')}Local.\n`)
    const result = fx.run('check')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('本地改写 SKILL.md')
    expect(result.stdout).toContain('检查通过')
  })

  it('fails on README drift', () => {
    const fx = setup()
    fx.writeRepo('README.md', fx.readRepo('README.md').replace('Demo skill for tests.', 'Changed.'))
    const result = fx.run('check')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('README')
  })

  it('fails on invalid frontmatter, missing UPSTREAM.md, missing license, and missing files', () => {
    let fx = setup()
    fx.writeRepo('skills/productivity/demo/SKILL.md', fx.readRepo('skills/productivity/demo/SKILL.md').replace('name: demo', 'name: other'))
    expect(fx.run('check').stderr).toContain('frontmatter name')

    fx = setup()
    fx.removeRepo('skills/productivity/demo/UPSTREAM.md')
    expect(fx.run('check').stderr).toContain('UPSTREAM.md')

    fx = setup()
    fx.removeRepo('skills/productivity/demo/LICENSE')
    expect(fx.run('check').stderr).toContain('许可证')

    fx = setup()
    fx.removeRepo('skills/productivity/demo/references/notes.md')
    expect(fx.run('check').stderr).toContain('缺少文件 references/notes.md')
  })

  it('reports unsynced entries and stale lock entries', () => {
    let fx = setup()
    fx.writeManifest({ demo: fx.defaultEntry(), extra: fx.defaultEntry() })
    expect(fx.run('check').stderr).toContain('尚未收录')

    fx = setup()
    fx.writeManifest({})
    expect(fx.run('check').stderr).toContain('清单外的条目')
  })

  it('reports manifest and lock mismatches', () => {
    const fx = setup()
    fx.writeManifest({ demo: { ...fx.defaultEntry(), ref: 'v9' } })
    const result = fx.run('check')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('不一致')
  })
})
