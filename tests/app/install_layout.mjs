import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { files, run, temporary } from '../temp.mjs'

const [cmake, build, config, analytics] = process.argv.slice(2)
const web = ['ArkFramework.exe', 'LICENSE', 'licenses/VUE-LICENSE.txt', 'licenses/cpp-httplib.txt']
const full = [...web, 'licenses/MinHook.txt', 'runtime/ArkBootstrap.dll', 'runtime/ArkFramework.dll']
if (analytics === '1') full.push('runtime/plugins/ArkAnalytics.dll')

for (const component of ['Web', ''])
  temporary((root) => {
    const args = ['--install', build, '--prefix', root]
    if (config) args.push('--config', config)
    if (component) args.push('--component', component)
    run(cmake, args)
    assert.deepEqual(files(root), (component ? web : full).sort())
    if (!component)
      for (const folder of ['config', 'logs', 'cache', 'data'])
        assert.deepEqual(readdirSync(join(root, 'runtime', folder)), [])
  })
