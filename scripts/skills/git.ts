import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import process from 'node:process'

const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0' }
const GITHUB_SHORTHAND_RE = /^[\w.-]+\/[\w.-]+$/

export interface ResolvedRef {
  ref: string
  commit: string
}

interface GitResult {
  ok: boolean
  stdout: Buffer
  stderr: string
}

function runGit(args: string[], cwd?: string): Buffer {
  return execFileSync('git', cwd ? ['-C', cwd, ...args] : args, {
    env: GIT_ENV,
    maxBuffer: 512 * 1024 * 1024,
  })
}

function tryGit(args: string[], cwd?: string): GitResult {
  try {
    return { ok: true, stdout: runGit(args, cwd), stderr: '' }
  }
  catch (error) {
    const failed = error as { stdout?: Buffer, stderr?: Buffer }
    return {
      ok: false,
      stdout: failed.stdout ?? Buffer.alloc(0),
      stderr: (failed.stderr ?? Buffer.alloc(0)).toString('utf8'),
    }
  }
}

export function isGithubShorthand(source: string): boolean {
  return GITHUB_SHORTHAND_RE.test(source) && !source.startsWith('.')
}

export class UpstreamClient {
  private repos = new Map<string, string>()
  private temps: string[] = []

  constructor(private root: string) {}

  normalizeSource(source: string): string {
    if (isGithubShorthand(source))
      return `https://github.com/${source}.git`
    if (isAbsolute(source) || source.startsWith('./') || source.startsWith('../'))
      return resolve(this.root, source)
    return source
  }

  resolveRef(source: string, ref?: string): ResolvedRef {
    const url = this.normalizeSource(source)
    if (ref === undefined) {
      const out = runGit(['ls-remote', '--symref', url, 'HEAD']).toString('utf8')
      const lines = out.split('\n').filter(Boolean)
      const head = lines.find(line => !line.startsWith('ref:') && line.endsWith('\tHEAD'))
      const symref = lines.find(line => line.startsWith('ref:'))
      if (!head)
        throw new Error(`无法解析 ${source} 的默认分支`)
      const commit = head.split('\t')[0]
      const branch = symref?.split('\t')[0].replace(/^ref:\s*/, '').replace(/^refs\/heads\//, '')
      if (!branch)
        throw new Error(`无法解析 ${source} 的默认分支名，请在清单中显式填写 ref`)
      return { ref: branch, commit }
    }

    const out = runGit(['ls-remote', url, `refs/heads/${ref}`, `refs/tags/${ref}`]).toString('utf8')
    const refs = new Map<string, string>()
    for (const line of out.split('\n').filter(Boolean)) {
      const [commit, name] = line.split('\t')
      refs.set(name, commit)
    }
    const commit = refs.get(`refs/heads/${ref}`)
      ?? refs.get(`refs/tags/${ref}^{}`)
      ?? refs.get(`refs/tags/${ref}`)
    if (commit)
      return { ref, commit }
    if (/^[0-9a-f]{40}$/.test(ref))
      return { ref, commit: ref }
    throw new Error(`无法解析 ${source} 的 ref "${ref}"`)
  }

  private repoOf(source: string): string {
    const url = this.normalizeSource(source)
    const cached = this.repos.get(url)
    if (cached)
      return cached
    const dir = mkdtempSync(join(tmpdir(), 'skills-upstream-'))
    this.temps.push(dir)
    const result = tryGit(['clone', '--no-checkout', '--quiet', url, dir])
    if (!result.ok)
      throw new Error(`克隆上游失败：${source}\n${result.stderr.trim()}`)
    this.repos.set(url, dir)
    return dir
  }

  private ensureCommit(source: string, commit: string): string {
    const dir = this.repoOf(source)
    if (tryGit(['cat-file', '-e', `${commit}^{commit}`], dir).ok)
      return dir
    tryGit(['fetch', '--quiet', 'origin', commit], dir)
    if (tryGit(['cat-file', '-e', `${commit}^{commit}`], dir).ok)
      return dir
    throw new Error(`上游 ${source} 中找不到 commit ${commit}`)
  }

  listTree(source: string, commit: string, path: string): string[] {
    const dir = this.ensureCommit(source, commit)
    if (path !== '.') {
      const type = tryGit(['cat-file', '-t', `${commit}:${path}`], dir)
      if (!type.ok)
        throw new Error(`上游 ${source}@${commit} 中不存在路径 ${path}`)
      if (type.stdout.toString('utf8').trim() !== 'tree')
        throw new Error(`上游 ${source}@${commit} 的 ${path} 不是目录`)
    }
    const args = path === '.'
      ? ['ls-tree', '-r', '-z', '--name-only', commit]
      : ['ls-tree', '-r', '-z', '--name-only', commit, '--', path]
    const all = runGit(args, dir).toString('utf8').split('\0').filter(Boolean)
    if (path === '.')
      return all
    const prefix = `${path}/`
    return all.map(file => file.slice(prefix.length))
  }

  readFile(source: string, commit: string, filePath: string): Buffer {
    const dir = this.ensureCommit(source, commit)
    return runGit(['cat-file', 'blob', `${commit}:${filePath}`], dir)
  }

  close(): void {
    for (const dir of this.temps)
      rmSync(dir, { recursive: true, force: true })
    this.temps = []
    this.repos.clear()
  }
}
