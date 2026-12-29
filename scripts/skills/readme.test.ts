import { describe, expect, it } from 'vitest'
import { syncReadme } from './readme'

const BASE = [
  '# Test',
  '',
  '## Skills',
  '',
  '### Productivity',
  '',
  '- [keep](skills/productivity/keep/SKILL.md) — Keep me.',
  '',
  '### Writing',
  '',
  '- [doc](skills/writing/doc/SKILL.md) — Docs.',
  '',
].join('\n')

describe('syncReadme', () => {
  it('inserts new entries at the end of the matching section', () => {
    const out = syncReadme(BASE, [{ name: 'demo', category: 'productivity', description: 'Demo skill.' }])
    expect(out).toContain('- [keep](skills/productivity/keep/SKILL.md) — Keep me.\n- [demo](skills/productivity/demo/SKILL.md) — Demo skill.\n\n### Writing')
    expect(syncReadme(out, [{ name: 'demo', category: 'productivity', description: 'Demo skill.' }])).toBe(out)
  })

  it('updates description and moves an entry to another section', () => {
    const out = syncReadme(BASE, [{ name: 'keep', category: 'writing', description: 'Moved.' }])
    expect(out).not.toContain('skills/productivity/keep/SKILL.md')
    expect(out).toContain('- [doc](skills/writing/doc/SKILL.md) — Docs.\n- [keep](skills/writing/keep/SKILL.md) — Moved.')
  })

  it('removes entries by name', () => {
    const out = syncReadme(BASE, [], ['keep'])
    expect(out).not.toContain('Keep me.')
    expect(out).toContain('- [doc](skills/writing/doc/SKILL.md) — Docs.')
  })

  it('creates a missing section', () => {
    const out = syncReadme(BASE, [{ name: 'demo', category: 'design', description: 'Demo.' }])
    expect(out.endsWith('\n### Design\n\n- [demo](skills/design/demo/SKILL.md) — Demo.\n')).toBe(true)
  })

  it('leaves unrelated entries untouched', () => {
    const out = syncReadme(BASE, [{ name: 'demo', category: 'productivity', description: 'Demo.' }])
    expect(out).toContain('- [keep](skills/productivity/keep/SKILL.md) — Keep me.')
    expect(out).toContain('- [doc](skills/writing/doc/SKILL.md) — Docs.')
  })
})
