// Test the real listener over loopback. Only disposable fixtures may be edited.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, mkdirSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { put } from '../temp.mjs'
import { detail } from '../../tools/catalog/build_offline_catalog.mjs'

const png = Buffer.from('89504e470d0a1a0a', 'hex')
function fixture(root, offline) {
  mkdirSync(join(root, 'config'))
  put(
    root,
    'data/resource-index.tsv',
    'ark-resources-v1\t1\t1\nS\tmain\tTest\t0-1\tMAIN\t0\nC\tchar_test\tTest unit\tT1\tMEDIC\t2\n',
  )
  for (const file of [
    'ArknightsGameResource/avatar/char_test',
    'ArknightsGameResource/portrait/char_promoted_2',
    'ArknightsGameResource/enemy/enemy_fixture',
    'data/branch-icons/charger',
    'data/class-icons/pioneer',
    'data/module-icons/soc-x',
  ])
    put(root, file + '.png', Buffer.concat([png, Buffer.alloc(16, 120)]))
  if (!offline) return
  const action = { actionType: 'SPAWN', key: 'unit', count: 2, routeIndex: 0, preDelay: 1, interval: 2 }
  const point = { row: 0, col: 0 }
  const doc = detail(
    'main',
    {
      mapData: { tiles: [{ tileKey: 'tile_start', buildableType: 'NONE' }], map: [[0]] },
      routes: [{ startPosition: point, endPosition: point }, null],
      waves: [{ preDelay: 3, fragments: [{ actions: [action] }] }],
      branches: { trigger: { phases: [{ actions: [{ ...action, key: 'unknown' }] }] } },
      enemyDbRefs: [{ id: 'unit', level: 1 }],
    },
    {
      unit: [
        { level: 0, enemyData: { attributes: { maxHp: { m_defined: true, m_value: 50 } } } },
        { level: 1, enemyData: { attributes: {} } },
      ],
    },
  )
  assert.equal(doc.enemies[0].hp, '50')
  assert.equal(doc.enemies[1].name, 'unknown')
  assert.equal(doc.branchCount, 2)
  assert.equal(doc.conditional, 2)
  assert.deepEqual(
    doc.events.map((e) => e.route),
    [0, -1],
  )
  put(root, 'data/catalog-v1/metadata.json', '{"ops":{},"filters":{}}')
  for (const name of ['main', 'unindexed'])
    put(root, 'data/catalog-v1/stage-' + name + '.json', JSON.stringify(doc))
}

function listener(url) {
  const auth = { Authorization: 'Bearer ' + url.hash.slice(1) }
  const form = { ...auth, Origin: url.origin, 'Content-Type': 'text/plain' }
  function open(name, expected = 200, headers = auth, method = 'GET', body) {
    const path = name.startsWith('/') ? name : '/api/v1/' + name
    return new Promise((resolve, reject) => {
      const req = request(url.origin + path, { method, headers, agent: false }, (res) => {
        if (res.statusCode === expected) return resolve(res)
        res.destroy()
        reject(Error(method + ' ' + path + ' returned ' + res.statusCode + ', expected ' + expected))
      })
      req.on('error', reject).setTimeout(8000, () => req.destroy(Error('Timeout ' + path)))
      req.end(body)
    })
  }
  async function get(...args) {
    const res = await open(...args),
      chunks = []
    for await (const chunk of res) chunks.push(chunk)
    return { body: Buffer.concat(chunks), ...res.headers }
  }
  const read = async (name) => JSON.parse((await get(name)).body)
  const post = (name, expected, headers = form, body = '') => get(name, expected, headers, 'POST', body)
  return { auth, form, open, get, read, post }
}

async function test(root, real, offline) {
  const start = performance.now(),
    exe = process.argv[2]
  const proc = spawn(exe, [root], { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] })
  const done = new Promise((resolve, reject) => {
    proc.once('close', resolve)
    proc.once('error', reject)
  })
  const streams = []
  try {
    const url = new URL((await createInterface({ input: proc.stdout })[Symbol.asyncIterator]().next()).value)
    assert(url.hostname === '127.0.0.1' && url.hash.length === 65)
    const { auth, form, open, get, read, post } = listener(url)
    const status = await read('status')
    const ready = performance.now() - start
    assert(status.loaded)
    const page = await get('/', 200, {})
    assert(
      !page.body.includes('@RELEASE@') &&
        page.body.includes('ArkFramework') &&
        !page.body.includes(url.hash.slice(1)),
    )
    assert(page['content-security-policy'].includes("frame-ancestors 'none'"))
    await post('draft', 413, { ...form, 'Content-Type': 'application/json' }, 'x'.repeat(16385))
    for (const name of [
      'status',
      'system',
      'logs',
      'draft',
      'catalog',
      'squads',
      'history',
      'training',
      'battle',
      'images/enemy_fixture',
    ])
      await get(name, 401, {})
    const foreign = { ...auth, Origin: 'https://example.org' }
    await get('status', 403, { ...auth, Host: 'localhost' })
    await get('status', 403, foreign)
    const logs = async () => (await get('logs')).body.toString()
    assert((await get('logs')).body.length <= 96 * 1024)
    if (!real) {
      const line = 'x'.repeat(96 * 1024 - 1) + '\n'
      for (const [text, want] of [
        ['older\n' + line, line],
        ['older' + line + 'next\n', 'next\n'],
        ['x'.repeat(96 * 1024 + 1), ''],
      ]) {
        put(root, 'logs/ArkFramework.log', text)
        assert.equal(await logs(), want)
      }
    }
    const settings = await read('system')
    assert.equal(settings.pid, proc.pid)
    assert.deepEqual(
      settings.plugins.map((p) => [p.id, p.name]),
      [
        [1, 'ArkOperation.dll'],
        [2, 'ArkAnalytics.dll'],
      ],
    )
    for (const h of [auth, { ...form, ...foreign }]) await post('system', 403, h, 'english=1')
    for (const value of [
      'plugin:214748365:1:1',
      'plugin:03:1:1',
      'plugin:3x:1:1',
      'plugin:0:8:1',
      'plugin:../x.dll',
      'english=2',
      'path=1',
      'locale=../../test',
      'locale=xx',
    ])
      await post('system', 400, form, value)
    await post('system', 503, form, 'connect')
    await post('draft', 403, auth, '{}')
    if (!real) {
      assert.deepEqual(settings.missingFiles, ['ArkFramework.dll', 'ArkBootstrap.dll'])
      for (const v of ['browser=0', 'browser=1', 'plugin:0:1:1']) await post('system', 400, form, v)
      await post('system', 503, form, 'plugin:1:1:1')
      await post('system', 204, form, 'english=1')
      assert.equal((await read('system')).english, 1)
      for (const locale of ['en', 'zh-TW', 'zh-CN', 'ja', 'ko']) {
        await post('system', 204, form, 'locale=' + locale)
        assert.equal((await read('system')).locale, locale)
      }
      const initial = await get('draft')
      assert.equal(JSON.parse(initial.body), null)
      const edit = { ...form, 'Content-Type': 'application/json', 'If-Match': initial.etag }
      const body = '{"version":1,"stage":"main","team":[],"recent":[],"starred":[]}'
      await post('draft', 400, edit, '{}')
      await post('draft', 403, { ...edit, ...foreign }, body)
      assert.notEqual((await post('draft', 204, edit, body)).etag, initial.etag)
      await post('draft', 412, edit, body.replace('main', 'stale'))
      const plans = 'plans/' + 'a'.repeat(64),
        payload = '{"version":1,"stage":"main","layouts":[]}'
      await get(plans + 'b', 404)
      for (const path of [plans, 'runs/123-456-7']) {
        await get(path, 401, {})
        await post(path, 204, edit, payload)
        await post(path, 412, path === plans ? edit : { ...edit, 'If-Match': '"1"' }, payload)
        assert.deepEqual(await read(path), JSON.parse(payload))
      }
      assert.equal(await read('plans/' + 'b'.repeat(64)), null)
      assert.deepEqual(await read('draft'), JSON.parse(body))
      assert.equal(readFileSync(join(root, 'config/web-draft.json'), 'utf8'), body)
      assert(!readdirSync(root, { recursive: true }).some((f) => /web-draft-.*\.tmp$/.test(f)))
    }
    for (const name of ['catalog', 'history', 'status']) await post(name, 405, auth)
    for (const name of ['battle', 'squads', 'stop']) await post(name, 401, {})
    await post('battle', 403, foreign)
    await get('battle', 403, { ...auth, 'Sec-Fetch-Site': 'cross-site' })
    if (status.details) {
      await post('squads', 403, auth)
      await post('battle', 403, auth)
      await post('battle', 403, { ...auth, Origin: url.origin })
    } else {
      assert.equal(status.catalog, offline || existsSync(join(root, 'data/catalog-v1/metadata.json')))
      if (!status.catalog) await get('catalog', 404)
      if (offline) {
        assert.deepEqual(await read('catalog'), { ops: {}, filters: {} })
        const stage = await get('stages/main')
        assert.equal(JSON.parse(stage.body).total, 2)
        await get('stages/main', 304, { ...auth, 'If-None-Match': stage.etag })
        await get('stages/unindexed', 404)
        put(root, 'data/catalog-v1/stage-main.json', 'x'.repeat(1048577))
        await get('stages/main', 404)
      }
      for (const name of ['squads', 'battle', 'training', 'history']) await get(name, 404)
    }
    for (const path of ['stop', 'avatars/unknown', 'images/missing', '/not-an-api']) await get(path, 404)
    async function image(path) {
      const response = await get(path)
      assert(response.body.subarray(0, png.length).equals(png))
      return response
    }
    if (!real) {
      for (const key of ['branch_charger', 'class_pioneer', 'module_soc-x', 'char_promoted'])
        await image('images/' + key)
      for (const key of ['branch_unknown', 'class_unknown', 'module_soc-y']) await get('images/' + key, 404)
      const enemy = await image('images/enemy_fixture')
      assert.equal(enemy['content-type'], 'image/png')
      await get('images/enemy_fixture', 304, { ...auth, 'If-None-Match': enemy.etag })
    }
    const rows = await get('stages')
    assert.equal(JSON.parse(rows.body).length, status.stages)
    await get('stages', 304, { ...auth, 'If-None-Match': rows.etag })
    const operators = await read('operators')
    assert.equal(operators.length, status.operators)
    execFileSync(process.execPath, ['--experimental-strip-types', join(import.meta.dirname, 'web_contract.mjs')], {
      input: JSON.stringify([status, JSON.parse(rows.body), operators]),
      timeout: 10000,
      windowsHide: true,
    })
    assert.equal((await image('avatars/' + (real ? 'char_286_cast3' : 'char_test')))['content-type'], 'image/png')
    if (real && status.catalog) {
      const catalog = await get('catalog')
      await get('catalog', 304, { ...auth, 'If-None-Match': catalog.etag })
      const { filters, ops } = JSON.parse(catalog.body)
      if (status.details) {
        await get('training', 404)
        assert.equal((await read('squads')).length, 26)
        assert(Array.isArray(await read('history')))
      }
      assert.equal(filters['main_00-01'].zone, 'main_0')
      const expected = {
        'main_00-01': ['MAIN', '序章 黑暗时代·上'],
        'sub_02-01': ['MAIN', '第二章 异卵同生'],
        'main_15-01': ['MAIN', '第十五章 离解复合'],
        act9d0_01: ['INTERMEZZI', '生于黑夜'],
        a001_01: ['SIDE', '骑兵与猎人'],
        act6d5_01: ['VIGNETTE', '洪炉示岁'],
      }
      for (const [key, value] of Object.entries(expected))
        assert.deepEqual([filters[key].category, filters[key].area], value)
      assert.equal(filters.act9d0_01.zone, filters['act9d0_ex01#f#'].zone)
      assert.equal(filters.lt_01_01.area, '钢铁萝卜矿场')
      assert.equal(filters.camp_02.area, '炎国龙门')
      const labels = new Map()
      for (const { area, zone } of Object.values(filters)) {
        assert(area && (!labels.has(zone) || labels.get(zone) === area))
        labels.set(zone, area)
      }
      assert.equal(filters['main_01-07#f#'].variant, '突袭')
      const op = ops.char_222_bpipe
      assert(op.position === 'MELEE' && op.branch === '冲锋手' && op.factions.includes('维多利亚'))
      assert.deepEqual(op.levels, [50, 80, 90])
      assert.equal(op.skills.length, 3)
      const mod = op.modules.find((m) => m.id === 'uniequip_002_bpipe')
      assert.deepEqual([mod.code, mod.gate, mod.max], ['CHG-X', [2, 60], 3])
      const first = await read('stages/main_00-01'),
        rock = await read('stages/main_01-07')
      assert.equal((await read('stages/main_01-07%23f%23')).id, 'main_01-07#f#')
      assert(first.total === 11 && first.enemies[0].hp !== '--')
      assert.deepEqual([rock.total, rock.routes.length, rock.cells.length, rock.cells[0].length], [41, 27, 7, 11])
    }
    async function measure(name, n, query) {
      const samples = []
      for (let i = 0; i < n; i++) {
        const t = performance.now()
        await query()
        samples.push(performance.now() - t)
      }
      samples.sort((a, b) => a - b)
      console.log(
        name,
        'p50',
        ((samples[n / 2 - 1] + samples[n / 2]) / 2).toFixed(2),
        'p95',
        samples[Math.ceil(n * 0.95) - 1].toFixed(2),
        'ms',
      )
    }
    if (real)
      for (const key of ['stages', 'operators', ...(status.catalog ? ['catalog'] : [])]) {
        const { etag, body } = await get(key)
        await measure(key + ' ' + body.length + ' bytes 304', 60, async () => {
          const response = await get(key, 304, { ...auth, 'If-None-Match': etag })
          assert(!response.body.length && response.etag === etag)
        })
      }
    for (let i = 0; i < 2; i++) {
      const res = await open('events')
      streams.push(res)
      const lines = createInterface({ input: res })[Symbol.asyncIterator]()
      res.line = async () => (await lines.next()).value
      assert.equal(await res.line(), 'event: status')
      assert.deepEqual(JSON.parse((await res.line()).slice(6)), status)
    }
    await get('events', 429)
    await get('events?fallback=1', 401, {})
    assert.deepEqual(await read('events?fallback=1'), { changed: false })
    if (!real) {
      appendFileSync(join(root, 'data/resource-index.tsv'), '\n')
      assert.deepEqual(await read('events?fallback=1'), { changed: true })
      assert.equal(await streams[0].line(), '')
      assert.equal(await streams[0].line(), 'event: index-changed')
    }
    await measure('status', 50, () => read('status'))
    const usage = () =>
      JSON.parse(execFileSync(exe, ['--usage', String(proc.pid)], { windowsHide: true, timeout: 6000 }))
    const [memory, cpu] = usage(),
      begin = performance.now()
    await sleep(2000)
    console.log(
      'ready',
      Math.round(ready),
      'ms, working set',
      Math.round(memory / 1048576),
      'MiB, idle',
      ((usage()[1] - cpu) / 100 / (performance.now() - begin)).toFixed(2),
      '% of one core',
    )
    await post('stop', 204, auth)
    const timer = setTimeout(() => proc.kill(), 6000)
    try {
      assert.equal(await done, 0)
    } finally {
      clearTimeout(timer)
    }
  } finally {
    for (const stream of streams) stream.destroy()
    if (proc.exitCode === null) proc.kill()
    await done
  }
}

const offline = process.argv[3] === '--offline'
if (process.argv[3] && !offline) await test(process.argv[3], true, false)
else {
  const root = mkdtempSync(join(tmpdir(), 'ark-host-'))
  try {
    fixture(root, offline)
    await test(root, false, offline)
    if (offline) assert(!existsSync(join(root, 'workspace.db')))
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 6 })
  }
}
