import type { Buffer } from 'node:buffer'
import type { UpstreamClient } from './git'
import { isGithubShorthand } from './git'

export const UPSTREAM_FILE = 'UPSTREAM.md'

export interface LicenseFile {
  name: string
  content: Buffer
}

export interface LicenseInfo {
  files: LicenseFile[]
  name: string | null
  copyright: string | null
  from: 'skill' | 'ancestor' | 'none'
}

export interface UpstreamMeta {
  source: string
  path: string
  ref: string
  commit: string
}

const LICENSE_NAME_RE = /^(?:LICENSE|LICENCE|COPYING|NOTICE)(?:\.(?:md|txt|markdown))?$/i

export function isLicenseFileName(name: string): boolean {
  return LICENSE_NAME_RE.test(name)
}

function detectLicenseName(content: string): string | null {
  if (/MIT License|Permission is hereby granted, free of charge/i.test(content))
    return 'MIT'
  if (/Apache License/i.test(content) && /Version 2\.0/i.test(content))
    return 'Apache-2.0'
  if (/ISC License|Permission to use, copy, modify, and\/or distribute/i.test(content))
    return 'ISC'
  if (/Mozilla Public License/i.test(content))
    return 'MPL-2.0'
  if (/GNU GENERAL PUBLIC LICENSE/i.test(content)) {
    if (/Version 3/i.test(content))
      return 'GPL-3.0'
    if (/Version 2/i.test(content))
      return 'GPL-2.0'
  }
  if (/Redistribution and use in source and binary forms/i.test(content))
    return 'BSD'
  return null
}

function detectCopyright(content: string): string | null {
  const line = content.split(/\r?\n/).map(text => text.trim()).find(text => /copyright/i.test(text))
  return line ?? null
}

function buildLicense(files: LicenseFile[], from: LicenseInfo['from']): LicenseInfo {
  const texts = files.map(file => file.content.toString('utf8'))
  return {
    files,
    name: texts.length ? detectLicenseName(texts[0]) : null,
    copyright: texts.map(detectCopyright).find(Boolean) ?? null,
    from,
  }
}

export function resolveLicense(client: UpstreamClient, source: string, commit: string, skillPath: string, skillFiles: Map<string, Buffer>): LicenseInfo {
  const own = [...skillFiles.keys()].filter(rel => !rel.includes('/') && isLicenseFileName(rel)).sort()
  if (own.length)
    return buildLicense(own.map(name => ({ name, content: skillFiles.get(name)! })), 'skill')

  const repoFiles = client.listTree(source, commit, '.')
  const parts = skillPath === '.' ? [] : skillPath.split('/')
  for (let depth = parts.length - 1; depth >= 0; depth--) {
    const dir = parts.slice(0, depth).join('/')
    const matches = repoFiles.filter((file) => {
      const slash = file.lastIndexOf('/')
      const parent = slash === -1 ? '' : file.slice(0, slash)
      return parent === dir && isLicenseFileName(file.slice(slash + 1))
    })
    if (matches.length) {
      const files = matches.map((file) => {
        const name = file.slice(file.lastIndexOf('/') + 1)
        return { name, content: client.readFile(source, commit, file) }
      })
      return buildLicense(files, 'ancestor')
    }
  }
  return { files: [], name: null, copyright: null, from: 'none' }
}

export function displaySource(source: string): string {
  return isGithubShorthand(source) ? `https://github.com/${source}` : source
}

function renderLicense(license: LicenseInfo): string {
  if (license.from === 'none')
    return '未声明（清单标注 unlicensed）'
  const detail = [
    ...license.files.map(file => `\`${file.name}\``),
    ...(license.copyright ? [license.copyright] : []),
  ].join('；')
  return `${license.name ?? '未识别许可证'}（${detail}）`
}

export function renderUpstreamMd(meta: UpstreamMeta, license: LicenseInfo): string {
  const lines = [
    '# 上游来源',
    '',
    '本文件由 `pnpm skills sync` 自动生成，请勿手改。',
    '',
    `- 上游: ${displaySource(meta.source)}`,
    `- 路径: \`${meta.path}\``,
    `- Ref: \`${meta.ref}\``,
    `- Commit: \`${meta.commit}\``,
    `- 许可证: ${renderLicense(license)}`,
  ]
  return `${lines.join('\n')}\n`
}
