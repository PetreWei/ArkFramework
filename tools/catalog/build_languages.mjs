import { join } from 'node:path'
import { Converter } from 'opencc-js'
import { atomic, characters, main, read, table } from './data.mjs'
import { regions } from './build_previews.mjs'

// Regional supplements for operators missing from local exports (Terra Wiki, wikiru and Namu Wiki).
const supplement = {
  en: { char_4245_alga: 'Olga', char_4244_tocka: 'Toska' },
  ja: {
    char_4217_makoto: '結城理',
    char_4219_yukari: '岳羽ゆかり',
    char_4220_kormr: 'コロマル',
    char_4218_aigis: 'アイギス',
    char_4234_pedro: 'ペドロ',
    char_393_toledo: 'デ・トレド',
  },
  ko: {
    char_4217_makoto: '유키 마코토',
    char_4219_yukari: '타케바 유카리',
    char_4220_kormr: '코로마루',
    char_4218_aigis: '아이기스',
  },
}
function names(rows, key = 'name') {
  return Object.fromEntries(
    Object.entries(rows)
      .filter(([, row]) => row?.[key])
      .map(([k, v]) => [k, v[key]]),
  )
}
function labels(dir, cn, icons, aliases, ids) {
  const skills = table(dir, 'skill'),
    skillNames = {}
  for (const [key, id] of Object.entries(ids)) {
    const name = skills[id]?.levels?.[0]?.name
    if (name) skillNames[key] = name
  }
  const stages = table(dir, 'stage').stages,
    equipment = table(dir, 'uniequip'),
    zones = table(dir, 'zone').zones
  const areas = {}
  for (const [k, v] of Object.entries(zones))
    areas[k] = [v.zoneNameFirst, v.zoneNameSecond].filter(Boolean).join(' ')
  for (const row of Object.values(stages))
    if (row.zoneId?.startsWith('camp_zone_') && row.code) areas[row.zoneId] = row.code
  Object.assign(areas, names(table(dir, 'activity').basicInfo), names(table(dir, 'retro').retroActList))
  for (const m of table(dir, 'medal').medalList) {
    if (m.template !== 'PassTower' || !m.unlockParam?.length) continue
    const title = m.getMethod?.match(/[【\[]([^】\]]+)[】\]]/)?.[1]
    if (title) areas[m.unlockParam[0]] ||= title.trim()
  }
  for (const [key, title] of Object.entries(names(table(dir, 'climb_tower').towers))) areas[key] = title.trim()
  Object.assign(areas, names(table(dir, 'roguelike_topic').topics))
  const heading = zones.main_14.zoneNameFirst
  for (const [i, numeral] of ['十五', '十六', '十七'].entries()) {
    const title = areas['act' + (i + 2) + 'mainss']?.trim()
    if (title) {
      const prefix = heading.replaceAll('14', String(i + 15)).replaceAll('十四', numeral)
      areas['main_' + (i + 15)] = title.startsWith(prefix) ? title : prefix + ' ' + title
    }
  }
  const local = {
    ...names(equipment.subProfDict, 'subProfessionName'),
    ...names(table(dir, 'handbook_team'), 'powerName'),
  }
  const filters = Object.fromEntries(Object.entries(local).map(([k, v]) => [cn[k] ?? k, v]))
  return {
    areas,
    stages: names(stages),
    codes: names(stages, 'code'),
    icons,
    skills: skillNames,
    ops: { ...aliases, ...names(characters(dir)) },
    modules: names(equipment.equipDict, 'uniEquipName'),
    enemies: names(table(dir, 'enemy_handbook').enemyData),
    filters: Object.assign(filters, local),
  }
}
const han = /[\u3400-\u9fff]/
function reclamation(dir, locale, { areas, stages, codes }, cn) {
  if (areas.act1sandbox) areas.act1sandbox = areas.act1sandbox.replace(/^.*?(?:\s+-\s+|[:：])/, '').trim()
  // Retired event translations from Kengxxiao/ArknightsGameData_YoStar@0d714c5426d7f3d947607122eab688fa72d5f4eb.
  const archive = read(join(import.meta.dirname, 'sandbox_archive.json'))[locale]
  const first = table(dir, 'sandbox').sandboxActTables.act1sandbox.stageDatas
  for (const [key, name] of Object.entries(names(first))) {
    const title = archive && han.test(name) ? archive[key] : name
    if (title && locale !== 'zh-TW') stages[key] = title
  }
  const sandbox = table(dir, 'sandbox_perm')
  Object.assign(areas, names(sandbox.basicInfo, 'topicName'))
  Object.assign(stages, names(sandbox.detail.SANDBOX_V2.sandbox_1.stageData))
  let anchor = sandbox.detail.SANDBOX_V3?.sandbox_2,
    parents = {}
  if (anchor) parents = names(anchor.stageData)
  else {
    anchor = table(cn, 'sandbox_perm').detail.SANDBOX_V3.sandbox_2
    const titles = [
      'Starting Point',
      'Full Load',
      'Unity',
      'Helping Hand',
      'Protection',
      'Beginning',
      'Differences',
      'Attempt',
      'Habit',
      'Celebration',
      'Depletion',
      'Concern',
      'Turning Point',
      'Renewal',
      'Reunion',
      'Sprint',
      'Reinforcements',
      'Reward',
      'The Final Result',
    ]
    titles.splice(
      19,
      0,
      ...Array(4),
      'Testing the Waters',
      'Contest',
      'Passion',
      'Undying',
      'Sharp Edge',
      'Resound',
    )
    if (locale === 'en')
      titles.forEach((name, i) => {
        if (name) parents['sandbox_2_' + String(i + 1).padStart(2, '0')] = name
      })
  }
  const fixed = new Set()
  for (const [key, row] of Object.entries(anchor.storyStageData)) {
    const ids = row.subStageIdList.filter(Boolean).sort()
    for (const [i, id] of ids.entries()) {
      fixed.add(id)
      if (parents[key]) {
        stages[id] = parents[key] + ' · ' + (i + 1)
        codes[id] = anchor.stageData[key].code
      }
    }
  }
  const label =
    { 'zh-CN': '随机区块', 'zh-TW': '隨機區塊', ja: 'ランダム区画', ko: '무작위 구역' }[locale] ?? 'Random layout'
  for (const pool of Object.values(anchor.randomMapPool))
    for (const id of Object.keys(pool.elements).sort())
      if (!fixed.has(id)) stages[id] ??= label + ' ' + id.split('_').at(-1)
}
function traditional(tw, cn) {
  // Preserve established spellings where the conversion dictionaries differ.
  const preferred = {
    恒远津梁限时登录: '恆遠津樑限時登錄',
    谷里升起太阳: '谷裡升起太陽',
    塔纳托斯的囚锁: '塔納託斯的囚鎖',
  }
  const convert = Converter({ from: 'cn', to: 'tw' })
  for (const group of ['ops', 'skills', 'modules', 'enemies', 'stages', 'codes', 'areas', 'filters']) {
    for (const [key, source] of Object.entries(cn[group])) {
      const current = tw[group][key]?.trim()
      if (source.trim() && (!current || (han.test(source) && !han.test(current))))
        tw[group][key] = Object.hasOwn(preferred, source) ? preferred[source] : convert(source)
    }
  }
}
function supplements(locale, { areas, stages, codes }, archives) {
  if (locale === 'en') {
    // Terra Wiki event, S.S.S. and Annihilation titles ahead of the regional exports.
    for (const [key, title] of Object.entries({
      act53side: 'Till the Lands Become an Orange',
      act54side: 'Sur le lac lune vivante',
      act52side: 'Yet Another Wave',
      act55side: "Vremya, v Put'!",
      act56side: "Stars Don't Sleep",
      act21mini: 'Bolívar Diagnosed',
    }))
      areas[key] ||= title
    for (const [key, a] of Object.entries(archives))
      if (key.startsWith('permanent_sidestory_') && !areas[key]) {
        const title = a.linkedActId.map((e) => areas[e]).find(Boolean)
        if (title) areas[key] = title
      }
    if (areas.act17d0) areas.act1r6sre = areas.act17d0
    if (areas.act24side) areas.act24sre = areas.act24side
    areas.tower_n_21 ||= 'Zhoanov Industrial Park'
    areas.rogue_6 ||= 'The Black Flow of the Drowning Seekers'
    stages.camp_r_33 ??= 'Capella Orationis Tacitae'
    stages.camp_r_34 ??= 'The Greystone Amphitheater'
  }
  if (locale === 'ko') stages.camp_r_34 ??= '그레이스톤 원형극장'
  if (['en', 'ja', 'ko'].includes(locale)) {
    areas.camp_zone_16 ??= { en: 'Minos', ja: 'ミノス', ko: '미노스' }[locale]
    if (areas.camp_zone_11) codes.camp_r_33 ??= areas.camp_zone_11
    if (areas.camp_zone_16) codes.camp_r_34 ??= areas.camp_zone_16
  }
}
export function generate(source, output) {
  const cn = join(source, 'cn/gamedata'),
    archives = table(cn, 'retro').retroActList
  const filters = {
    ...names(table(cn, 'uniequip').subProfDict, 'subProfessionName'),
    ...names(table(cn, 'handbook_team'), 'powerName'),
  }
  const chars = characters(cn),
    skills = table(cn, 'skill'),
    icons = {},
    ids = {},
    branchIds = {}
  for (const [key, op] of Object.entries(chars)) {
    if (key.startsWith('char_') && op.subProfessionId) branchIds[key] = op.subProfessionId
    for (const [i, s] of Object.values(op.skills ?? []).entries())
      if (s.skillId) {
        ids[key + '/' + (i + 1)] = s.skillId
        icons[key + '/' + (i + 1)] = 'skill_icon_' + (skills[s.skillId]?.iconId || s.skillId)
      }
  }
  let simplified
  for (const [locale, region] of Object.entries({ 'zh-CN': 'cn', ...regions })) {
    const dir = join(source, region, 'gamedata')
    const aliases = Object.assign(locale === 'en' ? names(chars, 'appellation') : {}, supplement[locale])
    const data = labels(dir, filters, icons, aliases, ids)
    reclamation(dir, locale, data, cn)
    data.branchIds = branchIds
    if (locale === 'zh-CN') simplified = data
    if (locale === 'zh-TW') traditional(data, simplified)
    supplements(locale, data, archives)
    atomic(join(output, locale + '.json'), JSON.stringify(data))
  }
}
if (main(import.meta.url)) generate(...process.argv.slice(2))
