// Inspect PE32+ imports and delay imports without loading the binaries.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'

function imports(file) {
  const data = readFileSync(file)
  const word = (offset) => data.readUInt16LE(offset)
  const dword = (offset) => data.readUInt32LE(offset)
  const pe = dword(0x3c),
    opt = pe + 24,
    table = opt + word(pe + 20)
  assert(dword(pe) === 0x4550 && word(opt) === 0x20b, file)
  function offset(rva) {
    for (let i = 0; i < word(pe + 6); i++) {
      const section = table + 40 * i,
        delta = rva - dword(section + 12)
      if (delta >= 0 && delta < dword(section + 16)) return dword(section + 20) + delta
    }
    throw Error(file + ' unmapped RVA ' + rva)
  }
  const libs = new Set()
  for (const [index, stride, name] of [
    [1, 20, 12],
    [13, 32, 4],
  ]) {
    if (index >= dword(opt + 108)) continue
    const rva = dword(opt + 112 + index * 8)
    if (!rva) continue
    for (let row = offset(rva); dword(row + name); row += stride) {
      const start = offset(dword(row + name)),
        end = data.indexOf(0, start)
      assert(end > start)
      libs.add(data.toString('ascii', start, end).toLowerCase())
    }
  }
  return libs
}

const root = process.argv[2]
const runtime = existsSync(join(root, 'runtime')) ? join(root, 'runtime') : root
const optional = [
  join(root, 'ArkWorkspace.dll'),
  ...['ArkAnalytics.dll', 'ArkOperation.dll'].map((n) => join(runtime, 'plugins', n)),
]
for (const file of [
  join(root, 'ArkFramework.exe'),
  join(runtime, 'ArkFramework.dll'),
  join(runtime, 'ArkBootstrap.dll'),
  ...optional.filter(existsSync),
]) {
  const libs = imports(file)
  for (const lib of libs) assert(!/^(msvcp1|vcruntime1)/.test(lib), file + ' requires ' + lib)
  if (basename(file) === 'ArkFramework.exe') assert(!libs.has('arkworkspace.dll'))
  assert(libs.size && !libs.has('arkimgui.dll') && !libs.has('workspace.dll'), file)
  console.log(basename(file), libs.size, 'dependencies checked')
}
for (const name of ['ArkImGui.dll', 'plugins/workspace.dll']) assert(!existsSync(join(runtime, name)))
