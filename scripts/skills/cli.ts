import process from 'node:process'
import { parseArgs } from 'node:util'
import { checkRepo } from './check'
import { sync } from './sync'
import { update } from './update'

const help = `管理收录的外部 skill（清单是根目录的 skills-sources.ts，脚本只读不写）：
  pnpm skills sync [name] [--force]     按清单收敛：新增、移除、恢复缺失文件、刷新 UPSTREAM.md 与 README
  pnpm skills update [name] [--accept]  跟随上游新提交；本地改写做三方合并；--accept 在人工解决冲突后推进锁定
  pnpm skills check                     离线校验清单、锁定、目录、frontmatter 与 README 索引
说明：
  sync 不推进上游 commit，也不覆盖本地改写；--force 丢弃本地改写、重置到锁定版本。
  update 有冲突时写冲突标记并保留旧锁定，解决后运行 pnpm skills update <name> --accept。
`

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      force: { type: 'boolean' },
      accept: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help || !positionals.length) {
    console.log(help)
    return
  }
  if (positionals.length > 2)
    throw new Error(`多余的参数：${positionals.slice(2).join(' ')}`)
  const [command, name] = positionals
  const root = process.cwd()

  if (command === 'sync') {
    await sync(root, { name, force: values.force })
    return
  }
  if (command === 'update') {
    const result = await update(root, { name, accept: values.accept })
    if (result.conflicts.length)
      process.exitCode = 1
    return
  }
  if (command === 'check') {
    const result = await checkRepo(root)
    for (const notice of result.notices)
      console.log(`· ${notice}`)
    for (const error of result.errors)
      console.error(`✗ ${error}`)
    if (result.errors.length) {
      console.error(`检查未通过：${result.errors.length} 个错误`)
      process.exitCode = 1
      return
    }
    console.log('检查通过')
    return
  }
  throw new Error(`未知命令：${command}\n${help}`)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
