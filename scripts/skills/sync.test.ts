import { afterEach, describe, expect, it } from 'vitest'
import { cleanupFixtures, createFixture, DEMO_DESCRIPTION, skillMd } from './fixture'
import { sha256 } from './lock'

afterEach(cleanupFixtures)

function setup() {
  const fx = createFixture()
  fx.writeManifest({ demo: fx.defaultEntry() })
  const result = fx.run('sync')
  expect(result.status, result.stderr).toBe(0)
  return fx
}

describe('sync', () => {
  it('collects a skill with provenance, license, lock, and README entry', () => {
    const fx = createFixture()
    fx.writeManifest({ demo: fx.defaultEntry() })
    const result = fx.run('sync')
    expect(result.status, result.stderr).toBe(0)

    const sha = fx.headUpstream()
    const skillFile = fx.readRepo('skills/productivity/demo/SKILL.md')
    expect(skillFile).toBe(skillMd('demo'))
    expect(fx.readRepo('skills/productivity/demo/references/notes.md')).toBe('Notes.\n')
    expect(fx.readRepo('skills/productivity/demo/LICENSE')).toContain('MIT License')

    const upstream = fx.readRepo('skills/productivity/demo/UPSTREAM.md')
    expect(upstream).toContain(`- Commit: \`${sha}\``)
    expect(upstream).toContain('- 路径: `pstack/skills/demo`')
    expect(upstream).toContain('- 许可证: MIT')
    expect(upstream).toContain('Copyright (c) 2026 Demo Author')

    const lock = fx.readLock()
    expect(lock.skills.demo.source).toBe(fx.upstream)
    expect(lock.skills.demo.ref).toBe('main')
    expect(lock.skills.demo.commit).toBe(sha)
    expect(lock.skills.demo.files['SKILL.md']).toBe(sha256(skillFile))
    expect(lock.skills.demo.files['references/notes.md']).toBe(sha256('Notes.\n'))
    expect(lock.skills.demo.files.LICENSE).toBeUndefined()

    expect(fx.readRepo('README.md')).toContain(`- [demo](skills/productivity/demo/SKILL.md) — ${DEMO_DESCRIPTION}`)
  })

  it('rewrites the frontmatter name to the target name', () => {
    const fx = createFixture()
    fx.writeManifest({ 'demo-collected': fx.defaultEntry() })
    const result = fx.run('sync')
    expect(result.status, result.stderr).toBe(0)

    const content = fx.readRepo('skills/productivity/demo-collected/SKILL.md')
    expect(content).toBe(skillMd('demo').replace('name: demo', 'name: demo-collected'))
    expect(content).toContain('# demo\n')
    expect(fx.readLock().skills['demo-collected'].files['SKILL.md']).toBe(sha256(content))

    const check = fx.run('check')
    expect(check.status, check.stderr).toBe(0)
  })

  it('refuses an unlicensed source unless the entry opts in', () => {
    const fx = createFixture()
    fx.removeUpstream('pstack/LICENSE')
    fx.commitUpstream('chore: remove license')
    fx.writeManifest({ demo: fx.defaultEntry() })

    let result = fx.run('sync')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('LICENSE')
    expect(fx.existsRepo('skills/productivity/demo')).toBe(false)

    fx.writeManifest({ demo: { ...fx.defaultEntry(), unlicensed: true } })
    result = fx.run('sync')
    expect(result.status, result.stderr).toBe(0)
    expect(fx.existsRepo('skills/productivity/demo/LICENSE')).toBe(false)
    expect(fx.readRepo('skills/productivity/demo/UPSTREAM.md')).toContain('未声明')
  })

  it('is idempotent', () => {
    const fx = setup()
    const lockBefore = fx.readRepo('skills-sources.lock.json')
    const readmeBefore = fx.readRepo('README.md')
    const result = fx.run('sync')
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('= demo 已与锁定一致')
    expect(fx.readRepo('skills-sources.lock.json')).toBe(lockBefore)
    expect(fx.readRepo('README.md')).toBe(readmeBefore)
  })

  it('preserves local modifications unless --force is passed', () => {
    const fx = setup()
    const skillPath = 'skills/productivity/demo/SKILL.md'
    fx.writeRepo(skillPath, `${fx.readRepo(skillPath)}Local note.\n`)
    fx.writeRepo('skills/productivity/demo/local-extra.md', 'keep?\n')

    let result = fx.run('sync')
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('本地改写（保留）：SKILL.md')
    expect(fx.readRepo(skillPath)).toContain('Local note.')

    result = fx.run('sync', 'demo', '--force')
    expect(result.status, result.stderr).toBe(0)
    expect(fx.readRepo(skillPath)).toBe(skillMd('demo'))
    expect(fx.existsRepo('skills/productivity/demo/local-extra.md')).toBe(false)
  })

  it('moves the skill directory and README entry when the category changes', () => {
    const fx = setup()
    fx.writeManifest({ demo: { ...fx.defaultEntry(), category: 'design' } })
    const result = fx.run('sync')
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('→ 移动 demo 到 skills/design/')
    expect(fx.existsRepo('skills/productivity/demo')).toBe(false)
    expect(fx.existsRepo('skills/design/demo/SKILL.md')).toBe(true)

    const readme = fx.readRepo('README.md')
    expect(readme).toContain(`### Design\n\n- [demo](skills/design/demo/SKILL.md) — ${DEMO_DESCRIPTION}`)
    expect(readme).not.toContain('skills/productivity/demo/SKILL.md')
  })

  it('removes skills deleted from the manifest', () => {
    const fx = setup()
    fx.writeManifest({})
    const result = fx.run('sync')
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('- 移除 demo')
    expect(fx.existsRepo('skills/productivity/demo')).toBe(false)
    expect(Object.keys(fx.readLock().skills)).toEqual([])
    expect(fx.readRepo('README.md')).not.toContain('skills/productivity/demo/SKILL.md')
  })

  it('restores missing files from the locked commit', () => {
    const fx = setup()
    fx.removeRepo('skills/productivity/demo')
    const result = fx.run('sync')
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('↺ 恢复 demo/SKILL.md')
    expect(fx.readRepo('skills/productivity/demo/SKILL.md')).toBe(skillMd('demo'))
    expect(fx.readRepo('skills/productivity/demo/LICENSE')).toContain('MIT License')
    expect(fx.readRepo('skills/productivity/demo/UPSTREAM.md')).toContain('上游来源')

    const check = fx.run('check')
    expect(check.status, check.stderr).toBe(0)
  })

  it('generates agents/openai.yaml from SKILL.md when upstream has none', () => {
    const fx = setup()
    expect(fx.readRepo('skills/productivity/demo/agents/openai.yaml')).toBe([
      '# 由 pnpm skills sync 根据 SKILL.md 生成，请勿手改。',
      'interface:',
      '  display_name: "Demo"',
      '  short_description: "Demo skill for tests"',
      '',
    ].join('\n'))
    expect(fx.readLock().skills.demo.files['agents/openai.yaml']).toBeUndefined()
    const check = fx.run('check')
    expect(check.status, check.stderr).toBe(0)
  })

  it('maps disable-model-invocation and uses the first description sentence', () => {
    const fx = createFixture()
    fx.writeUpstream('pstack/skills/demo/SKILL.md', skillMd('demo', { description: 'Short one. Use when needed.', disableModelInvocation: true }))
    fx.commitUpstream('feat: update frontmatter')
    fx.writeManifest({ demo: fx.defaultEntry() })
    expect(fx.run('sync').status).toBe(0)
    expect(fx.readRepo('skills/productivity/demo/agents/openai.yaml')).toBe([
      '# 由 pnpm skills sync 根据 SKILL.md 生成，请勿手改。',
      'interface:',
      '  display_name: "Demo"',
      '  short_description: "Short one"',
      'policy:',
      '  allow_implicit_invocation: false',
      '',
    ].join('\n'))
  })

  it('applies openai overrides from the manifest', () => {
    const fx = createFixture()
    fx.writeManifest({
      demo: {
        ...fx.defaultEntry(),
        openai: {
          displayName: '演示',
          shortDescription: '自定义简介',
          defaultPrompt: '使用 $demo 做演示',
          allowImplicitInvocation: true,
        },
      },
    })
    expect(fx.run('sync').status).toBe(0)
    expect(fx.readRepo('skills/productivity/demo/agents/openai.yaml')).toBe([
      '# 由 pnpm skills sync 根据 SKILL.md 生成，请勿手改。',
      'interface:',
      '  display_name: "演示"',
      '  short_description: "自定义简介"',
      '  default_prompt: "使用 $demo 做演示"',
      'policy:',
      '  allow_implicit_invocation: true',
      '',
    ].join('\n'))
    const check = fx.run('check')
    expect(check.status, check.stderr).toBe(0)
  })

  it('skips generating agents/openai.yaml when openai is false', () => {
    const fx = createFixture()
    fx.writeManifest({ demo: { ...fx.defaultEntry(), openai: false } })
    expect(fx.run('sync').status).toBe(0)
    expect(fx.existsRepo('skills/productivity/demo/agents/openai.yaml')).toBe(false)
  })

  it('keeps an upstream-provided agents/openai.yaml as an upstream file', () => {
    const fx = createFixture()
    const upstreamYaml = 'interface:\n  display_name: "Upstream Demo"\n  short_description: "Upstream provided"\n'
    fx.writeUpstream('pstack/skills/demo/agents/openai.yaml', upstreamYaml)
    fx.commitUpstream('feat: add openai metadata')
    fx.writeManifest({ demo: fx.defaultEntry() })
    expect(fx.run('sync').status).toBe(0)
    expect(fx.readRepo('skills/productivity/demo/agents/openai.yaml')).toBe(upstreamYaml)
    expect(fx.readLock().skills.demo.files['agents/openai.yaml']).toBe(sha256(upstreamYaml))
    const check = fx.run('check')
    expect(check.status, check.stderr).toBe(0)
  })

  it('regenerates a hand-edited generated agents/openai.yaml', () => {
    const fx = setup()
    const file = 'skills/productivity/demo/agents/openai.yaml'
    const original = fx.readRepo(file)
    fx.writeRepo(file, `${original}policy:\n  allow_implicit_invocation: true\n`)
    expect(fx.run('sync').status).toBe(0)
    expect(fx.readRepo(file)).toBe(original)
  })
})
