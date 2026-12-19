import assert from "node:assert/strict"
import {mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {test} from "node:test"
import {verify} from "../../tools/audit/verify-battle.mjs"

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "ark-meter-"))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  mkdirSync(join(root, "exports"))
  mkdirSync(join(root, "trial-history"))
  const run = {time:1700000000000, stage:"test", code:"T-1", battle:7, available:true,
    ended:true, partial:false, elapsed:3, rows:[{id:"a", actual:5, healing:0},{id:"b", actual:0, healing:8}],
    series:[[1,5]], operatorSeries:{a:[[1,5]]}, healingSeries:[[2,8]], operatorHealingSeries:{b:[[2,8]]}}
  const save = () => writeFileSync(join(root, "trial-history", run.time + ".json"), JSON.stringify(run))
  function report(suffix="", dps="1.6667", healing=8) {
    const path = join(root, "exports", "damage-42-7" + suffix + ".csv")
    writeFileSync(path, "\uFEFFOperator,Operator ID,Actual HP loss,Actual DPS,Actual share,Effective healing\r\n" +
      '"A, B",a,5,' + dps + ",1,0\r\nB,b,0,0,0," + healing + "\r\n")
    utimesSync(path, run.time / 1000, run.time / 1000)
    return path
  }
  save()
  return {root, run, save, report}
}

test("damage, healing and rounded rates", async t => {
  const {root,report} = fixture(t)
  report()
  assert.deepEqual(await verify(root,{stage:"T-1"}),{stage:"test",elapsed:3,damage:5,dps:1.67,healing:8,actors:2})
  await assert.rejects(verify(root,{stage:"other"}), /Unexpected stage/)
})

test("invalid exports", async t => {
  const {root,report} = fixture(t)
  for (const [dps,healing] of [["1",8],["NaN",8],["1.6667",7]]) {
    report("",dps,healing)
    await assert.rejects(verify(root), /mismatch/)
  }
})

test("incomplete or inconsistent history", async t => {
  const {root,run,save,report} = fixture(t)
  report()
  for (const [key,value] of Object.entries({partial:true, ended:false, timelineTruncated:true,
    elapsed:0, series:[[0,5]], operatorHealingSeries:{}})) {
    const old = run[key]
    run[key] = value
    save()
    await assert.rejects(verify(root), /Incomplete|Invalid|mismatch|inconsistent/)
    run[key] = old
  }
})

test("reused counters, explicit selection and stale CSVs", async t => {
  const {root,report} = fixture(t)
  const first = report(), second = report("-1")
  await assert.rejects(verify(root), /Ambiguous/)
  assert.equal((await verify(root,{csv:first})).actors, 2)
  utimesSync(first, 1, 1)
  assert.equal((await verify(root)).actors, 2)
  rmSync(second)
  await assert.rejects(verify(root), /No matching CSV/)
})

test("watch ignores existing history and CSVs", async t => {
  const {root,run,save,report} = fixture(t)
  report()
  const next = verify(root,{watch:3})
  run.time += 1000
  run.stage = "new"
  report("-1")
  save()
  assert.equal((await next).stage, "new")
})

test("watch times out without a new result", async t => {
  const {root} = fixture(t)
  await assert.rejects(verify(root,{watch:0.02}), /timeout/)
})
