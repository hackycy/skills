import { afterEach, describe, expect, it } from 'vitest'
import { cleanupFixtures, createFixture } from './fixture'

afterEach(cleanupFixtures)

describe('manifest', () => {
  it('loads a JSON manifest', () => {
    const fx = createFixture()
    fx.writeManifest({ demo: fx.defaultEntry() })
    const result = fx.run('check')
    expect(result.stderr).toContain('尚未收录')
  })

  it('loads a TS manifest', () => {
    const fx = createFixture()
    fx.writeManifest({ demo: fx.defaultEntry() }, 'ts')
    const result = fx.run('check')
    expect(result.stderr).toContain('尚未收录')
  })

  it('rejects both manifest files at once', () => {
    const fx = createFixture()
    fx.writeManifest({ demo: fx.defaultEntry() })
    fx.writeManifest({ demo: fx.defaultEntry() }, 'ts')
    const result = fx.run('check')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('只能存在一个')
  })

  it('reports a missing manifest', () => {
    const fx = createFixture()
    const result = fx.run('check')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('未找到清单')
  })

  it('rejects unknown fields, bad names, bad paths, and missing categories', () => {
    const fx = createFixture()
    const entry = fx.defaultEntry()

    fx.writeSources({ skills: { demo: { ...entry, extra: 1 } } })
    expect(fx.run('check').stderr).toContain('不支持的字段')

    fx.writeSources({ skills: { Bad_Name: entry } })
    expect(fx.run('check').stderr).toContain('kebab-case')

    fx.writeSources({ skills: { demo: { ...entry, category: 'nope' } } })
    expect(fx.run('check').stderr).toContain('不是 skills/ 下的目录')

    fx.writeSources({ skills: { demo: { ...entry, path: 'a/../b' } } })
    expect(fx.run('check').stderr).toContain('不能包含 ".."')

    fx.writeSources({ skills: { demo: { ...entry, ref: '   ' } } })
    expect(fx.run('check').stderr).toContain('ref 必须是非空字符串')
  })

  it('validates the openai field', () => {
    const fx = createFixture()
    const entry = fx.defaultEntry()

    fx.writeSources({ skills: { demo: { ...entry, openai: false } } })
    expect(fx.run('check').stderr).toContain('尚未收录')

    fx.writeSources({ skills: { demo: { ...entry, openai: true } } })
    expect(fx.run('check').stderr).toContain('尚未收录')

    fx.writeSources({ skills: { demo: { ...entry, openai: { displayName: '演示', shortDescription: '简介' } } } })
    expect(fx.run('check').stderr).toContain('尚未收录')

    fx.writeSources({ skills: { demo: { ...entry, openai: { unknown: 1 } } } })
    expect(fx.run('check').stderr).toContain('openai 包含不支持的字段')

    fx.writeSources({ skills: { demo: { ...entry, openai: { displayName: 'x'.repeat(65) } } } })
    expect(fx.run('check').stderr).toContain('超过 64')

    fx.writeSources({ skills: { demo: { ...entry, openai: { shortDescription: '   ' } } } })
    expect(fx.run('check').stderr).toContain('openai.shortDescription 必须是非空字符串')

    fx.writeSources({ skills: { demo: { ...entry, openai: { allowImplicitInvocation: 'no' } } } })
    expect(fx.run('check').stderr).toContain('allowImplicitInvocation 必须是布尔值')

    fx.writeSources({ skills: { demo: { ...entry, openai: 'yes' } } })
    expect(fx.run('check').stderr).toContain('必须是布尔值或覆盖对象')
  })

  it('rejects a target directory that already exists and is unmanaged', () => {
    const fx = createFixture()
    fx.writeRepo('skills/productivity/demo/SKILL.md', '# manual skill\n')
    fx.writeManifest({ demo: fx.defaultEntry() })
    const result = fx.run('check')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('已存在，且不归清单管理')
  })
})
