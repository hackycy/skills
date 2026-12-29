import { describe, expect, it } from 'vitest'
import { deriveOpenaiMeta, firstSentence, renderOpenaiYaml, titleCaseName, validateOpenaiYaml } from './openai-meta'

const SKILL_MD = `---\nname: demo\ndescription: First sentence here. Use for /demo.\n---\n\n# demo\n`

describe('openai meta', () => {
  it('title-cases hyphenated names', () => {
    expect(titleCaseName('reframe')).toBe('Reframe')
    expect(titleCaseName('gpt-image-gen')).toBe('Gpt Image Gen')
    expect(titleCaseName('grill-with-docs')).toBe('Grill With Docs')
  })

  it('extracts the first sentence', () => {
    expect(firstSentence('Make a task deeper, not bigger. Use for /sharpen.')).toBe('Make a task deeper, not bigger')
    expect(firstSentence('把说不清的念头磨成可动手。第二句。')).toBe('把说不清的念头磨成可动手')
    expect(firstSentence('Hi! Next')).toBe('Hi')
    expect(firstSentence('No punctuation at all')).toBe('No punctuation at all')
    expect(firstSentence('  multiple   spaces \n here.  next')).toBe('multiple spaces here')
  })

  it('derives defaults from SKILL.md', () => {
    expect(deriveOpenaiMeta('demo', SKILL_MD)).toEqual({
      displayName: 'Demo',
      shortDescription: 'First sentence here',
    })
    expect(deriveOpenaiMeta('demo', SKILL_MD, true)).toEqual(deriveOpenaiMeta('demo', SKILL_MD))
  })

  it('maps disable-model-invocation to allow_implicit_invocation false', () => {
    const skill = `---\nname: demo\ndescription: Demo.\ndisable-model-invocation: true\n---\n`
    expect(deriveOpenaiMeta('demo', skill)).toEqual({
      displayName: 'Demo',
      shortDescription: 'Demo',
      allowImplicitInvocation: false,
    })
  })

  it('applies overrides and lets them win over SKILL.md', () => {
    const skill = `---\nname: demo\ndescription: Demo.\ndisable-model-invocation: true\n---\n`
    expect(deriveOpenaiMeta('demo', skill, {
      displayName: '演示',
      shortDescription: '自定义简介',
      defaultPrompt: '使用 $demo 做演示',
      allowImplicitInvocation: true,
    })).toEqual({
      displayName: '演示',
      shortDescription: '自定义简介',
      defaultPrompt: '使用 $demo 做演示',
      allowImplicitInvocation: true,
    })
  })

  it('returns null when openai is disabled', () => {
    expect(deriveOpenaiMeta('demo', SKILL_MD, false)).toBeNull()
  })

  it('renders deterministic YAML', () => {
    expect(renderOpenaiYaml({ displayName: 'Demo', shortDescription: 'Demo skill', allowImplicitInvocation: false })).toBe([
      '# 由 pnpm skills sync 根据 SKILL.md 生成，请勿手改。',
      'interface:',
      '  display_name: "Demo"',
      '  short_description: "Demo skill"',
      'policy:',
      '  allow_implicit_invocation: false',
      '',
    ].join('\n'))
    expect(renderOpenaiYaml({ displayName: 'Demo', shortDescription: 'Demo', defaultPrompt: 'Use $demo.' })).toBe([
      '# 由 pnpm skills sync 根据 SKILL.md 生成，请勿手改。',
      'interface:',
      '  display_name: "Demo"',
      '  short_description: "Demo"',
      '  default_prompt: "Use $demo."',
      '',
    ].join('\n'))
  })

  it('validates generated YAML', () => {
    expect(validateOpenaiYaml(renderOpenaiYaml({ displayName: 'Demo', shortDescription: 'Demo' }))).toEqual([])

    const valid = renderOpenaiYaml({ displayName: 'Demo', shortDescription: 'Demo', defaultPrompt: 'Use $demo.' })
    expect(validateOpenaiYaml(`${valid}policy:\n  allow_implicit_invocation: false\n`)).toEqual([])

    expect(validateOpenaiYaml('interface:\n  display_name: ""\n  short_description: "x"\n').join()).toContain('display_name')
    expect(validateOpenaiYaml(`interface:\n  display_name: "${'x'.repeat(65)}"\n  short_description: "x"\n`).join()).toContain('64')
    expect(validateOpenaiYaml(`interface:\n  display_name: "x"\n  short_description: "${'x'.repeat(1025)}"\n`).join()).toContain('1024')
    expect(validateOpenaiYaml('interface:\n  display_name: "x"\n  short_description: "x"\n  default_prompt: 3\n').join()).toContain('default_prompt')
    expect(validateOpenaiYaml('interface:\n  display_name: "x"\n  short_description: "x"\npolicy:\n  allow_implicit_invocation: "yes"\n').join()).toContain('allow_implicit_invocation')
    expect(validateOpenaiYaml('interface: "'.concat('x')).join()).toContain('YAML')
    expect(validateOpenaiYaml('- a\n- b\n').join()).toContain('映射')
  })
})
