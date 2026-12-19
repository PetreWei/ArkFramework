// Read-only verification of completed local runs. No host or game connection.
import assert from "node:assert/strict"
import {readFileSync, readdirSync, statSync} from "node:fs"
import {basename, join, resolve} from "node:path"
import {setTimeout as delay} from "node:timers/promises"
import {parseArgs} from "node:util"
import {total, healing, rate} from "../../ui/src/live/metrics.ts"

function files(dir, pattern) {
  try { return readdirSync(dir).filter(name => pattern.test(name)) }
  catch (e) { if (e.code === "ENOENT") return []; throw e }
}

function buckets(points, elapsed) {
  const result = new Map()
  for (const [second, amount] of points) {
    assert(Number.isInteger(second) && second >= 0 && second <= elapsed && !result.has(second),
      "Invalid timeline second")
    assert(Number.isFinite(amount) && amount >= 0, "Invalid timeline value")
    result.set(second, amount)
  }
  return result
}

function checkSeries(run, field, team, operators, actors) {
  const combined = new Map()
  for (const id of Object.keys(operators)) assert(actors.has(id), "Unknown actor in timeline")
  for (const row of run.rows) {
    let sum = 0
    for (const [t, amount] of buckets(operators[row.id] ?? [], run.elapsed)) {
      combined.set(t, (combined.get(t) ?? 0) + amount)
      sum += amount
    }
    assert(Number.isFinite(row[field]) && Math.abs(sum - row[field]) <= 1e-5,
      row.id + ": inconsistent " + field + " total")
  }
  const expected = buckets(team, run.elapsed)
  assert(combined.size === expected.size, "Inconsistent " + field + " timeline")
  for (const [t, amount] of combined)
    assert(Math.abs(amount - expected.get(t)) <= 1e-5, "Timeline mismatch at second " + t)
}

// The native exporter emits one text field followed by a stable ID and numbers.
// Read from the right so commas in the localized name cannot shift the values.
function checkCsv(path, run, damage) {
  const [header, ...lines] = readFileSync(path, "utf8").replace(/^\uFEFF/, "").trimEnd().split(/\r?\n/)
  const keys = header.split(",")
  const id = keys.indexOf("Operator ID")
  assert(id >= 0 && lines.length === run.rows.length, "CSV roster mismatch")
  const actors = new Map(lines.map(line => {
    const fields = line.split(",").slice(id - keys.length)
    return [fields[0], fields]
  }))
  for (const row of run.rows) {
    const fields = actors.get(row.id)
    assert(fields, "CSV roster mismatch")
    const expected = {"Actual HP loss": row.actual, "Effective healing": row.healing,
      "Actual DPS": rate(row.actual, run.elapsed), "Actual share": damage ? row.actual / damage : 0}
    for (const [key, value] of Object.entries(expected)) {
      const text = fields[keys.indexOf(key) - id]
      assert(text?.trim() && Math.abs(Number(text) - value) <= 0.000051, row.id + ": " + key + " mismatch")
    }
  }
}

export async function verify(runtime, {stage, csv, watch} = {}) {
  const history = join(runtime, "trial-history"), exports = join(runtime, "exports")
  const records = () => files(history, /^\d+\.json$/)
  const reports = () => files(exports, /^damage-\d+-\d+(?:-\d+)?\.csv$/)
  const excluded = new Set()
  let names = records()
  if (watch !== undefined) {
    assert(Number.isFinite(watch) && watch > 0, "Specify a positive timeout")
    const previous = new Set(names)
    for (const name of reports()) excluded.add(name)
    const deadline = performance.now() + watch * 1000
    do {
      await delay(Math.min(250, deadline - performance.now()))
      names = records().filter(name => !previous.has(name))
    } while (!names.length && performance.now() < deadline)
    assert(names.length === 1, names.length ? "Multiple new records" : "No new record before timeout")
  }
  assert(names.length, "No battle history")
  const name = names.sort((a,b) => Number(basename(b, ".json")) - Number(basename(a, ".json")))[0]
  const run = JSON.parse(readFileSync(join(history, name), "utf8"))
  assert(run.time + ".json" === name && Number.isSafeInteger(run.battle), "Invalid history identity")
  assert(!stage || [run.stage, run.code].includes(stage), "Unexpected stage")
  assert(run.available && run.ended && !run.partial && !run.timelineTruncated, "Incomplete meter data")
  assert(Number.isFinite(run.elapsed) && run.elapsed > 0, "Invalid duration")
  const actors = new Set(run.rows.map(row => row.id))
  assert(actors.size && actors.size === run.rows.length, "Missing or duplicate meter rows")
  checkSeries(run, "actual", run.series, run.operatorSeries, actors)
  checkSeries(run, "healing", run.healingSeries, run.operatorHealingSeries, actors)
  const damage = total(run)
  if (csv) checkCsv(csv, run, damage)
  else {
    let matches = 0, reason = ""
    for (const file of reports()) {
      if (excluded.has(file) || parseInt(file.split("-")[2], 10) !== run.battle) continue
      const path = join(exports, file)
      if (Math.abs(statSync(path).mtimeMs - run.time) > 120000) continue
      try { checkCsv(path, run, damage); matches++ }
      catch (e) { if (e.code !== "ERR_ASSERTION") throw e; reason = e.message }
    }
    assert(matches, "No matching CSV. " + reason)
    assert(matches === 1, "Ambiguous CSV match. Specify --csv.")
  }
  return {stage:run.stage, elapsed:+run.elapsed.toFixed(2), damage,
    dps:+rate(damage,run.elapsed).toFixed(2), healing:healing(run), actors:actors.size}
}

if (resolve(process.argv[1]) === import.meta.filename) {
  try {
    const {values} = parseArgs({options:{latest:{type:"boolean"}, watch:{type:"string"},
      stage:{type:"string"}, csv:{type:"string"}}})
    assert(!!values.latest !== (values.watch !== undefined), "Specify --latest or --watch SECONDS")
    if (values.watch !== undefined) values.watch = Number(values.watch)
    console.log(JSON.stringify(await verify(resolve(import.meta.dirname, "../../runtime"), values)))
  } catch (e) {
    console.error("FAIL:", e.message)
    process.exitCode = 1
  }
}
