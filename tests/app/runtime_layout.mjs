import { copyFileSync, mkdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { put, run, temporary } from '../temp.mjs'

temporary((base) => {
  const exe = join(base, 'ArkFramework.exe')
  copyFileSync(process.argv[2], exe)
  const check = (expected) => run(exe, ['--check'], { expected, cwd: base, timeout: 10000 })
  function populate(root) {
    mkdirSync(join(root, 'plugins'), { recursive: true })
    for (const name of ['ArkFramework.dll', 'ArkBootstrap.dll']) put(root, name)
  }
  populate(join(base, '.tools/live-workspace'))
  check(2)
  populate(base)
  check(0)
  const runtime = join(base, 'runtime')
  mkdirSync(runtime)
  check(2)
  populate(runtime)
  unlinkSync(join(base, 'ArkFramework.dll'))
  check(0)
})
