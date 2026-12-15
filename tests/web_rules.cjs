// Run the same source files embedded by CMake without a browser or a game.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({
  sessionStorage: {}, document: {hidden: false}, setTimeout() {},
  $: () => null, flash() {}, render() {}, esc: String,
});
const run = (code) => vm.runInContext(code, context);
for (const name of ["state", "i18n", "rules", "training", "battle", "analysis"]) {
  const file = path.join(__dirname, "../src/web", name + ".js");
  vm.runInContext(fs.readFileSync(file, "utf8"), context, {filename: file});
}

async function test() {
  run(`
    current = {code:"0-2", zone:"a", category:"MAIN", id:"stage"};
    stages = ["0-10", "0-1"].map(code => ({...current, code}));
    stages.push(current, {...current, code:"0-3", zone:"b"}, {...current, code:"0-4", variant:"突袭"});
    training = { a: {
      branch:"charger", position:"MELEE", factions:["nation","team"],
      levels:[50,80,90], skills:[{gate:[0,1], ranks:Array(9).fill([2,1])}],
      modules:[{id:"x", code:"CHG-X", gate:[2,60], max:3}]
    }, b:{levels:[30], skills:[], modules:[]} };
    team = ["a","b"];
    presets = [null];
    builds = checked(team.map(id => promote(defaults(id),true)), team);
    live = {instance:"first",connected:true,ready:true,training:[]};
  `);
  assert.equal(run('neighbours(stages,current).map(x => x.code).join()'), "0-1,0-10");
  assert.ok(run('matchMeta(training.a, {branch:"charger",position:"MELEE",factions:"team"})'));
  assert.ok(!run('matchMeta(training.a, {position:"RANGED"})'));
  assert.equal(run('Object.values(builds.a).join()'), "a,2,90,6,1,10,x,3");
  assert.equal(run('Object.values(builds.b).join()'), "b,0,30,6,0,1,,0");
  assert.equal(run('promote(builds.a,true,"3","none").moduleLevel'), 0);
  assert.throws(() => run('checked([{...builds.a,level:1}],["a"])'));
  const draft = run('JSON.stringify(snapshot())');
  context.json = async () => ({connected:false});
  await run("pollBattle()");
  assert.ok(run("launchBlock()"));
  context.json = async () => ({connected:true,instance:"new",ready:true,training:[]});
  await run("pollBattle()");
  assert.equal(run("launchBlock()"), "");
  assert.equal(run("JSON.stringify(snapshot())"),draft);

  let resolvePoll, resolveStart, sent = 0;
  context.json = () => new Promise(resolve => { resolvePoll = resolve; });
  context.postBattle = payload => {
    assert.equal(payload.instance, "new");
    sent++;
    return new Promise(resolve => { resolveStart = resolve; });
  };
  const poll = run("pollBattle()");
  const launch = run('sendBattle("start")');
  await run('sendBattle("start")');
  assert.equal(sent,1);
  resolveStart({connected:true,instance:"new",queued:true});
  await launch;
  resolvePoll({connected:false});
  await poll;
  assert.ok(run("canReturn(live) && launchBlock()"));
  assert.ok(!run("canReturn({connected:true,owned:true,phase:3})"));

  run('d = {total:11}');
  const html = run('analysisHtml({battle:1,stage:"stage",hud:{remaining:8,kills:0},elapsed:30,rows:[]})');
  assert.match(html, /3 \/ 11/);
  assert.doesNotMatch(html, /击杀/);
  console.log("Web rules, reconnect and dispatch checks passed");
}
test().catch(error => { console.error(error); process.exitCode = 1; });
