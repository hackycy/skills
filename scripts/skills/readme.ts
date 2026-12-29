export interface ReadmeEntry {
  name: string
  category: string
  description: string
}

const ENTRY_RE = /^- \[[^\]]+\]\(skills\/[^/]+\/([^/]+)\/SKILL\.md\) — .*$/
const HEADING_RE = /^###[ \t]+(\S.*)$/
const SECTION_END_RE = /^#{2,3}\s/

function headingFor(category: string): string {
  return category
    .split('-')
    .map(part => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join('-')
}

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function readmeEntryLine(entry: ReadmeEntry): string {
  return `- [${entry.name}](skills/${entry.category}/${entry.name}/SKILL.md) — ${collapse(entry.description)}`
}

function findSection(lines: string[], category: string): { headingIndex: number, endIndex: number } | null {
  const target = headingFor(category).toLowerCase()
  for (let index = 0; index < lines.length; index++) {
    const match = HEADING_RE.exec(lines[index])
    if (!match || match[1].trim().toLowerCase() !== target)
      continue
    let endIndex = index + 1
    while (endIndex < lines.length && !SECTION_END_RE.test(lines[endIndex]))
      endIndex++
    return { headingIndex: index, endIndex }
  }
  return null
}

export function syncReadme(text: string, entries: ReadmeEntry[], removed: string[] = []): string {
  const managed = new Set([...entries.map(entry => entry.name), ...removed])
  let lines = text.split('\n')
  while (lines.length && lines[lines.length - 1] === '')
    lines.pop()
  if (managed.size) {
    lines = lines.filter((line) => {
      const match = ENTRY_RE.exec(line)
      return !(match && managed.has(match[1]))
    })
  }
  for (const entry of entries) {
    const line = readmeEntryLine(entry)
    const section = findSection(lines, entry.category)
    if (!section) {
      lines.push('', `### ${headingFor(entry.category)}`, '', line)
      continue
    }
    let lastContent = section.headingIndex
    for (let index = section.headingIndex + 1; index < section.endIndex; index++) {
      if (lines[index].trim() !== '')
        lastContent = index
    }
    if (lastContent === section.headingIndex) {
      const replacement = section.endIndex < lines.length ? ['', line, ''] : ['', line]
      lines.splice(section.headingIndex + 1, section.endIndex - section.headingIndex - 1, ...replacement)
    }
    else {
      lines.splice(lastContent + 1, 0, line)
    }
  }
  return `${lines.join('\n')}\n`
}
