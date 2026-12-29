import { afterEach, describe, expect, it } from 'vitest'
import { cleanupFixtures, createFixture, git, skillMd } from './fixture'
import { sha256 } from './lock'

afterEach(cleanupFixtures)

function setup() {
  const fx = createFixture()
  fx.writeManifest({ demo: fx.defaultEntry() })
  const result = fx.run('sync')
  expect(result.status, result.stderr).toBe(0)
  return fx
}

describe('update', () => {
  it('fast-forwards clean files and removes files deleted upstream', () => {
    const fx = setup()
    const before = fx.headUpstream()
    const updated = skillMd('demo', { body: 'Line one updated.\nLine two.\nLine three.' })
    fx.writeUpstream('pstack/skills/demo/SKILL.md', updated)
    fx.removeUpstream('pstack/skills/demo/references/notes.md')
    const after = fx.commitUpstream('feat: update skill')

    const result = fx.run('update')
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain(`~ demo ${before.slice(0, 7)} → ${after.slice(0, 7)}`)
    expect(result.stdout).toContain('M SKILL.md')
    expect(result.stdout).toContain('D references/notes.md')
    expect(fx.readRepo('skills/productivity/demo/SKILL.md')).toBe(updated)
    expect(fx.existsRepo('skills/productivity/demo/references/notes.md')).toBe(false)

    const lock = fx.readLock()
    expect(lock.skills.demo.commit).toBe(after)
    expect(lock.skills.demo.files['SKILL.md']).toBe(sha256(updated))
    expect(lock.skills.demo.files['references/notes.md']).toBeUndefined()
    expect(fx.readRepo('skills/productivity/demo/UPSTREAM.md')).toContain(`- Commit: \`${after}\``)

    const again = fx.run('update')
    expect(again.status).toBe(0)
    expect(again.stdout).toContain('已是最新')
  })

  it('three-way merges locally modified files without conflicts', () => {
    const fx = setup()
    const localEdit = skillMd('demo', { body: 'Line one.\nLine two.\nLine three.\n\nLocal note.' })
    fx.writeRepo('skills/productivity/demo/SKILL.md', localEdit)
    const upstream = skillMd('demo', { body: 'Line one updated.\nLine two.\nLine three.' })
    fx.writeUpstream('pstack/skills/demo/SKILL.md', upstream)
    const after = fx.commitUpstream('feat: update line one')

    const result = fx.run('update')
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('M SKILL.md（三方合并）')
    const merged = fx.readRepo('skills/productivity/demo/SKILL.md')
    expect(merged).toContain('Line one updated.')
    expect(merged).toContain('Local note.')
    expect(merged).not.toContain('<<<<<<<')

    const lock = fx.readLock()
    expect(lock.skills.demo.commit).toBe(after)
    expect(lock.skills.demo.files['SKILL.md']).toBe(sha256(upstream))

    const check = fx.run('check')
    expect(check.status, check.stderr).toBe(0)
    expect(check.stdout).toContain('本地改写 SKILL.md')

    const syncResult = fx.run('sync')
    expect(syncResult.status, syncResult.stderr).toBe(0)
    expect(syncResult.stdout).toContain('本地改写（保留）')
    expect(fx.readRepo('skills/productivity/demo/SKILL.md')).toBe(merged)
  })

  it('writes conflict markers, keeps the lock, and accepts after resolution', () => {
    const fx = setup()
    const before = fx.headUpstream()
    fx.writeRepo('skills/productivity/demo/SKILL.md', skillMd('demo', { body: 'Local line one.\nLine two.\nLine three.' }))
    const upstream = skillMd('demo', { body: 'Upstream line one.\nLine two.\nLine three.' })
    fx.writeUpstream('pstack/skills/demo/SKILL.md', upstream)
    const after = fx.commitUpstream('feat: rewrite line one')

    const result = fx.run('update')
    expect(result.status).toBe(1)
    expect(result.stdout).toContain('存在冲突')
    expect(result.stdout).toContain('--accept')
    const conflicted = fx.readRepo('skills/productivity/demo/SKILL.md')
    expect(conflicted).toContain('<<<<<<<')
    expect(conflicted).toContain('=======')
    expect(conflicted).toContain('>>>>>>>')
    expect(fx.readLock().skills.demo.commit).toBe(before)

    const resolved = skillMd('demo', { body: 'Resolved line one.\nLine two.\nLine three.' })
    fx.writeRepo('skills/productivity/demo/SKILL.md', resolved)
    const accept = fx.run('update', 'demo', '--accept')
    expect(accept.status, accept.stderr).toBe(0)
    expect(accept.stdout).toContain('已接纳')

    const lock = fx.readLock()
    expect(lock.skills.demo.commit).toBe(after)
    expect(lock.skills.demo.files['SKILL.md']).toBe(sha256(upstream))
    expect(fx.readRepo('skills/productivity/demo/SKILL.md')).toBe(resolved)

    const check = fx.run('check')
    expect(check.status, check.stderr).toBe(0)
    expect(check.stdout).toContain('本地改写 SKILL.md')
  })

  it('adopts a ref changed in the manifest', () => {
    const fx = setup()
    git(fx.upstream, 'checkout', '-b', 'v1')
    fx.writeUpstream('pstack/skills/demo/SKILL.md', skillMd('demo', { body: 'On v1.\nLine two.\nLine three.' }))
    const v1Commit = fx.commitUpstream('feat: v1 content')
    git(fx.upstream, 'checkout', 'main')
    fx.writeManifest({ demo: { ...fx.defaultEntry(), ref: 'v1' } })

    const result = fx.run('update')
    expect(result.status, result.stderr).toBe(0)
    const lock = fx.readLock()
    expect(lock.skills.demo.ref).toBe('v1')
    expect(lock.skills.demo.commit).toBe(v1Commit)
    expect(fx.readRepo('skills/productivity/demo/SKILL.md')).toContain('On v1.')
  })

  it('requires a target name for --accept', () => {
    const fx = setup()
    const result = fx.run('update', '--accept')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('--accept')
  })

  it('refreshes derived agents/openai.yaml when the upstream description changes', () => {
    const fx = setup()
    fx.writeUpstream('pstack/skills/demo/SKILL.md', skillMd('demo', { description: 'Updated description. More details.' }))
    fx.commitUpstream('feat: update description')
    const result = fx.run('update')
    expect(result.status, result.stderr).toBe(0)
    expect(fx.readRepo('skills/productivity/demo/agents/openai.yaml')).toContain('short_description: "Updated description"')
    const check = fx.run('check')
    expect(check.status, check.stderr).toBe(0)
  })

  it('replaces a generated agents/openai.yaml with an upstream-provided one without conflict', () => {
    const fx = setup()
    const upstreamYaml = 'interface:\n  display_name: "Upstream Demo"\n  short_description: "Upstream provided"\n'
    fx.writeUpstream('pstack/skills/demo/agents/openai.yaml', upstreamYaml)
    fx.commitUpstream('feat: add openai metadata')
    const result = fx.run('update')
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('A agents/openai.yaml')
    expect(fx.readRepo('skills/productivity/demo/agents/openai.yaml')).toBe(upstreamYaml)
    const check = fx.run('check')
    expect(check.status, check.stderr).toBe(0)
  })
})
