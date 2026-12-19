// Run the same source files embedded by CMake without a browser or a game.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({
  sessionStorage: { removeItem(key) { delete this[key]; } }, document: {hidden: false}, setTimeout() {},
  captureRun: () => undefined,
  $: () => null, flash() {}, render() {}, status() {}, esc: String,
});
const run = (code) => vm.runInContext(code, context);
const ts = require("../../ui/node_modules/typescript");
const model = fs.readFileSync(path.join(__dirname,"../../ui/src/app/operationTypes.ts"),"utf8");
context.exports = {};
run(ts.transpile(model,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}));
const workspace = {};
for (const [factory, create] of Object.entries(context.exports)) {
  const store = Object.seal(create());
  context[factory.replace(/State$/, "")] = store;
  // Test fixtures can still set multiple domains, but each controller sees only its own keys.
  for (const key of Object.keys(store)) {
    assert.ok(!Object.hasOwn(workspace,key), "Duplicate store key: " + key);
    Object.defineProperty(workspace,key,{
      enumerable:true, get:()=>store[key], set:value=>{store[key]=value}
    });
  }
}
// The VM below merges controllers, so check real module dependencies separately.
const visited = new Set();
function visit(name, stack = []) {
  assert.ok(!stack.includes(name), "Controller cycle: " + [...stack, name].join(" -> "));
  if (visited.has(name)) return;
  visited.add(name);
  const file = path.join(__dirname, "../../ui/src", name + ".ts");
  const source = ts.transpile(fs.readFileSync(file,"utf8"), {module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022});
  for (const dep of ts.preProcessFile(source).importedFiles) {
    if (dep.fileName.startsWith(".") && !dep.fileName.endsWith(".vue"))
      visit(path.posix.join(path.posix.dirname(name),dep.fileName).replace(/\.ts$/, ""), [...stack,name]);
  }
}
visit("app/workbench");
context.ArkUI = {};
for (const name of Object.keys(workspace)) Object.defineProperty(context,name,{
  get:()=>workspace[name], set:value=>{workspace[name]=value}
});
// Load controller bodies in one isolated VM. Network and UI adapters are test doubles.
for (const name of ["operation/squad/capacity", "operation/stage/stageSequence", "operation/stage/stageCatalog", "i18n/i18n", "operation/stage/rules", "app/startup", "operation/draft", "operation/squad/training", "operation/squad/squads", "system/runtime", "operation/battle", "operation/intelligence/analysis"]) {
  const file = path.join(__dirname, "../../ui/src", name + ".ts");
  const source = fs.readFileSync(file, "utf8").replace(/^import .*$/gm,"").replace(/^export /gm,"");
  vm.runInContext(ts.transpile(source, {target:ts.ScriptTarget.ES2022}), context, {filename:file});
}

async function test() {
  const initialLocale = run("preferences.locale");
  run("preferences.locale='en'");
  for (const [state, expected] of [
    ["closed","Game closed"], ["gameFirst","Game running · Offline"],
    ["waiting","Waiting for game"], ["restart","Waiting for next launch"],
    ["loading","Loading"], ["failed","Connection failed"], ["core","Core online"],
  ]) {
    assert.equal(run(`connectionNotice({connected:false},{connection:{state:"${state}"}})`), expected);
  }
  assert.equal(run("connectionNotice({connected:true,suspended:true})"), "Minimized");
  assert.equal(run("connectionNotice({connected:true})"), "");
  context.preferences.locale = initialLocale;
  run(`
    current = {code:"0-2", zone:"a", category:"MAIN", id:"stage"};
    stages = ["0-10", "0-1"].map(code => ({...current, code}));
    stages.push(current, {...current, code:"0-3", zone:"b"}, {...current, code:"0-4", variant:"突袭"});
    stages.push({...current,code:"TR-1"},{...current,code:"TR-2",zone:"b"});
    training = { a: {
      branch:"charger", position:"MELEE", factions:["nation","team"],
      levels:[50,80,90], skills:[{gate:[0,1], ranks:Array(9).fill([2,1])}],
      modules:[{id:"x", code:"CHG-X", gate:[2,60], max:3}]
    }, b:{levels:[30], skills:[], modules:[]} };
    team = ["a","b"];
    catalogReady = true; presets = [];
    builds = checked(team.map(id => promote(defaults(id),true)), team);
    live = {instance:"first",connected:true,ready:true,training:[]};
  `);
  run('training.multi={...training.a,skills:Array(3).fill(training.a.skills[0]),modules:[...training.a.modules,{id:"y",gate:[2,1],max:2}]}');
  assert.deepEqual(JSON.parse(run('JSON.stringify(defaults("multi"))')), {
    id:"multi",elite:2,level:90,potential:6,trust:200,skill:3,skillLevel:10,module:"x",moduleLevel:3
  });
  assert.deepEqual(JSON.parse(run('JSON.stringify(defaults("b"))')), {
    id:"b",elite:0,level:30,potential:6,trust:200,skill:0,skillLevel:1,module:"",moduleLevel:0
  });
  assert.equal(run('neighbours(stages,current).map(x => x.code).join()'), "0-1,0-10");
  assert.equal(run('neighbours(stages,stages[0])[1].code'),"0-3");
  assert.equal(run('neighbours(stages,stages[3])[0].code'),"0-10");
  assert.equal(run('neighbours(stages,stages[4])[1]'),undefined);
  assert.ok(run('matchMeta(training.a, {branch:"charger",position:"MELEE",factions:"team"})'));
  assert.ok(!run('matchMeta(training.a, {position:"RANGED"})'));
  assert.equal(run('Object.values(builds.a).join()'), "a,2,90,6,200,1,10,x,3");
  assert.equal(run('Object.values(builds.b).join()'), "b,0,30,6,200,0,1,,0");
  assert.equal(run('promote(builds.a,true,"3","none").moduleLevel'), 0);
  assert.throws(() => run('checked([{...builds.a,level:1}],["a"])'));
  assert.equal(run('checked([{...defaults("multi"),skill:0,skillLevel:1}],["multi"]).multi.skill'),3);
  assert.equal(run('checked([defaults("b")],["b"]).b.skill'),0);
  assert.equal(run('checked([{...defaults("b"),trust:undefined}],["b"]).b.trust'),200);
  assert.equal(run('checked([{...defaults("b"),trust:0}],["b"]).b.trust'),0);
  assert.throws(()=>run('checked([{...defaults("b"),trust:201}],["b"])'));
  context.ArkUI = {updateRoster(view) { context.view = view; }};
  context.image = () => {};
  run('ops = [{id:"a",code:"A"},{id:"b",code:"B"},{id:"c",code:"R001"},{id:"d",code:"R001"}]; roster()');
  assert.equal(context.view.member.id, "a");
  assert.equal(run('valid(["c","d"])'), false);
  assert.equal(run('valid(["a","a"])'), false);
  context.view.move("a", 1);
  assert.equal(run('team.join()'), "b,a");
  assert.equal(context.view.member.moduleLevel, 3);
  context.view.updateBuild("level","59");
  assert.equal(context.view.member.module, "");
  assert.equal(context.view.member.moduleLevel, 0);
  context.view.applyTraining("member","","X");
  assert.equal(context.view.member.moduleLevel, 3);
  assert.ok(context.view.canUndo);
  context.view.applyTraining("undo","","");
  assert.equal(context.view.member.level, 59);
  assert.equal(context.view.canUndo, false);
  assert.ok(context.view.canRedo);
  context.view.applyTraining("redo","","");
  assert.ok(context.view.canUndo);
  context.view.applyTraining("undo","","");
  context.view.applyTraining("potential","","",2);
  assert.equal(run("builds.a.potential+builds.b.potential"),4);
  context.view.applyTraining("undo","","");
  context.view.applyTraining("equipment","3","X");
  assert.equal(context.view.member.level,59);
  assert.equal(context.view.member.module,"");
  assert.equal(run("builds.b.skill"),0);
  context.view.applyTraining("all","","X");
  context.view.edit(context.view.team[1]);
  context.view.edit(context.view.team[0]);
  assert.equal(run('team.join()'), "b,a");
  assert.equal(context.view.member.id, "b");
  context.view.move("a", 0);
  assert.equal(run('team.join()'), "a,b");
  assert.equal(context.view.member.id, "a");
  assert.equal(context.view.canUndo, false);
  assert.equal(run("JSON.parse(sessionStorage.training)[0].module"), "x");
  const draft = run('JSON.stringify(snapshot())');
  context.json = async () => ({connected:false});
  await run("pollBattle()");
  assert.ok(run("launchBlock()"));
  context.json = async () => ({connected:true,instance:"new",ready:true,training:[]});
  await run("pollBattle()");
  assert.equal(run("launchBlock()"), "");
  assert.equal(run("JSON.stringify(snapshot())"),draft);

  run('current.trainingCamp=true');
  assert.ok(run('launchBlock()'));
  run('live.trainingGrounds=[current.id]');
  assert.equal(run('launchBlock()'),"");
  run('delete current.trainingCamp;delete live.trainingGrounds');
  run('current.presetRoster=["a"];current.preset=true');
  assert.ok(run("launchBlock()"));
  run("live.presetFormations=true");
  assert.equal(run("launchBlock()"),"");
  run("current.presetRoster=[]");
  assert.equal(run("launchBlock()"),"");
  run('current.preview="level"');
  assert.ok(run("launchBlock()"));
  run("delete current.preview");
  run('current.category="DUEL"');
  assert.ok(run("launchBlock()"));
  run("delete current.category");
  run("delete current.presetRoster;delete current.preset;delete live.presetFormations");
  run("live.trialOptions=true; live.enemyRules=true; session.overrides[current.id]={teamLimit:32,initialCost:42,atk:125,max_hp:150,def:80}")
  run('lookup(squad.team[0]).category="PIONEER"')
  assert.ok(run("squadRestriction({banned:1})"))
  assert.equal(run("squadRestriction({teamLimit:32})"),"")
  let resolvePoll, resolveStart, sent = 0;
  context.json = () => new Promise(resolve => { resolvePoll = resolve; });
  context.postBattle = payload => {
    assert.equal(payload.instance, "new");
    assert.deepEqual({...payload.trialOptions},{initialCost:42,atk:125,max_hp:150,def:80});
    assert.equal(payload.training[0].trust,37);
    sent++;
    return new Promise(resolve => { resolveStart = resolve; });
  };
  await run('sendBattle("start")');
  assert.equal(sent,0);
  run('live.trialTrust=true;squad.builds[squad.team[0]]={...snapshot().members[0],trust:37}');
  const poll = run("pollBattle()");
  const launch = run('sendBattle("start")');
  await run('sendBattle("start")');
  assert.equal(sent,1);
  assert.equal(context.exports.sessionState().uncertain,true);
  run("session.overrides={}")
  resolveStart({connected:true,instance:"new",queued:true});
  await launch;
  assert.equal(context.exports.sessionState().uncertain,false);
  resolvePoll({connected:false});
  await poll;
  assert.ok(run("canReturn(live) && launchBlock()"));
  context.json = async () => ({connected:true, suspended:true, ready:false});
  run("live.damage={battle:17}");
  await run("pollBattle()");
  assert.equal(run("live.damage.battle"),17);
  await run('sendBattle("end")');
  assert.equal(sent,1);
  assert.ok(run("!canReturn(live) && launchBlock()"));
  context.json = async () => ({connected:true, instance:"new", ready:true});
  await run("pollBattle()");
  assert.ok(run("live.ready && !live.suspended && !live.damage"));
  assert.ok(!run("canReturn({connected:true,owned:true,phase:3})"));
  assert.equal(run("runtimePhase({connected:true,queued:true,phase:3})"), "returning");
  assert.equal(run("runtimePhase({connected:true,ready:true,phase:1})"), "starting");
  assert.equal(run("runtimePhase({connected:true,suspended:true,owned:true})"), "suspended");
  run("live.training=[];live.trialTrust=true");
  context.postBattle = async () => { sent++; return {error:"unconfirmed"}; };
  await run('sendBattle("start")');
  assert.ok(run('uncertain && sessionStorage.unconfirmed === "1"'));
  await run("pollBattle()");
  assert.ok(run("live.ready && uncertain && launchBlock()"));
  await run('sendBattle("start")');
  run("live.owned=true; live.phase=2");
  await run('sendBattle("end")');
  assert.equal(sent,2);
  run("live.suspended=true; acknowledge()");
  assert.ok(run("uncertain"));
  run("live.suspended=false; acknowledge()");
  assert.ok(run("!uncertain && !sessionStorage.unconfirmed"));
  assert.equal(sent,2);

  run('live={connected:true,owned:true,phase:2,instance:"new",runId:"other",tick:10}');
  assert.ok(run("canReturn(live)"));
  await run('sendBattle("end",true)');
  assert.equal(sent,2,"A stale retry must never fall through to end");
  for(const patch of ['instance:"old"','runId:"old"','tick:9']){
    assert.equal(run(`applySnapshot({...live,${patch}},"stream")`),false);
  }
  assert.ok(run('applySnapshot({...live,tick:11},"stream") && live.tick===11'));
  assert.ok(run('applySnapshot({connected:true,suspended:true,instance:"other"}) && !live.owned && !live.runId'));

  context.ArkUI.analysisPage = (view) => { context.analysis = view; };
  run('d = {total:11}; mode="live"; live={connected:true,damage:{battle:1,stage:"stage"}}; analysisPage()');
  assert.equal(context.analysis.count, 11);
  run('d.conditional=true; analysisPage()');
  assert.equal(context.analysis.count, undefined);
  run('live.queued=true; analysisPage()');
  assert.equal(context.analysis.meter, undefined);
  run(`info = {details:true}; mode = "stage"; presets = [null];
    applyDraft({version:1, stage:"stage", team:["a"], training:[defaults("a")],
      mode:"team", panel:true, starred:["stage","gone"], recent:["gone","stage","stage"]})`);
  run('presets=[]; applyDraft({version:1,stage:"stage",team:["a"],training:[defaults("a")],mode:"team",panel:true,starred:["stage"],recent:["stage"]})');
  assert.equal(run("builds.a.id"),"a");
  run("presets=[null]");
  assert.equal(run("team.join() + ':' + mode + ':' + sessionStorage.stage"), "a:stage:stage");
  assert.ok(run("squadPanel && starred.size===1 && starred.has('stage') && recentStages.join()==='stage'"));
  run('sessionStorage.page="history"; sessionStorage.panel="false"; restoreNavigation("team",true)');
  assert.ok(run('mode==="history" && !squadPanel'));
  assert.throws(() => run('applyDraft({version:1, team:["a","a"], starred:[], recent:[]})'));
  assert.throws(() => run('applyDraft({version:1, team:["a"], training:[{}], starred:[], recent:[]})'));
  assert.equal(run("team.join()"), "a");
  assert.equal(run("defaultSquadName(0)+defaultSquadName(25)"),"AZ");
  run("presets=Array(26).fill({members:[]});slotIndex=0;unsaved=false");
  assert.equal(await run("newSlot()"),false);
  run("presets=[null]");
  let release;
  const blocked = new Promise(resolve=>{release=resolve});
  const writes=[];
  context.saveSlot = async request=>{
    assert.equal(request.expected,writes.at(-1) ?? null);
    writes.push(request.squad);
    if(writes.length===1)await blocked;
    return [request.squad];
  };
  run("slotIndex=0; autosave()");
  await Promise.resolve();
  run('team=[];autosave();team=["a","b"];autosave()');
  const settled=run("flushSquad()");
  release();
  assert.equal(await settled,true);
  assert.deepEqual(writes.map(p=>p.members.length),[1,2]);
  run('team=["a"];presets=[null]');
  context.confirm = () => true;
  for(const op of ["newSlot()", "renameSlot(0,'renamed')", "deleteSlot(0)", "view.clear()"]){
    run('team=["a"];presets=unpackSlots([snapshot(),false,null]);activate(0);roster()');
    let resume, entered;
    const gate=new Promise(resolve=>resume=resolve);
    const started=new Promise(resolve=>entered=resolve);
    const ids=[];
    context.saveSlot=async request=>{
      ids.push(request.slot);
      if(ids.length===1){entered();await gate}
      return [workspace.presets[0],false,workspace.presets[2]].with(request.slot-1,request.squad);
    };
    const change=run(op);
    await started;
    run('team=["a","b"];autosave()');
    await Promise.resolve();
    resume();
    await change;
    assert.equal(await run("flushSquad()"),true,op);
    assert.deepEqual(ids,op==="newSlot()"?[3,1]:[1,1],op);
    assert.equal(run("slotIndex"),0,op);
    assert.equal(run("presets[0].members.length"),2,op);
    if(op.startsWith("rename"))assert.equal(run("presets[0].name"),"renamed");
  }
  run('team=["a"];presets=unpackSlots([null])');
  context.confirm = () => false;
  context.saveSlot = async request => {
    assert.equal(request.expected, null);
    return {error:"slot-conflict",slots:[{stage:"other",members:[]}]};
  };
  await run("slotIndex=0; autosave();flushSquad()");
  assert.equal(run("unsaved"),true);
  assert.equal(await run("selectSlot(0)"),false);
  assert.equal(run("presets[0].stage"),"other");
  assert.equal(run("team.join()"),"a");
  await startupChecks();
  console.log("Web rules, reconnect and dispatch checks passed");
}
test().catch(error => { console.error(error); process.exitCode = 1; });

async function startupChecks() {
  const index = [{id:"main", category:"MAIN"}];
  const profile = {levels:[50], skills:[], modules:[]};
  const metadata = {ops:{a:profile}, filters:{main:{id:"other", area:"Chapter"}}};
  const slots = Array(26).fill(null);
  const reads = [];
  context.expired = e => [401,403].includes(e.status);
  context.sessionStorage = {removeItem(key) { delete this[key] }};
  async function start(data, saved, details=true, catalog=true) {
    Object.assign(workspace, context.exports.catalogState(), context.exports.squadState(),
      {stages:index, ops:[{id:"a",code:"A"}]});
    reads.length = 0;
    context.json = async path => {
      reads.push(path);
      const value = path === "catalog" ? data : saved;
      if (value instanceof Error) throw value;
      return value;
    };
    await context.restoreEditor({catalog,details});
  }
  await start(metadata, slots, false, false);
  assert.deepEqual(reads, []);
  await start(metadata, slots, false);
  assert.deepEqual(reads, ["catalog"]);
  assert.equal(workspace.stages[0].id, "main");
  assert.equal(workspace.stages[0].area, "Chapter");
  assert.equal(index[0].area, undefined);
  assert.ok(workspace.catalogReady && !workspace.storageIssue);
  await start({...metadata, filters:{main:{area:12}}}, slots);
  assert.ok(!workspace.catalogReady && workspace.presets.length === 26);
  await start({...metadata, ops:{a:{...profile, skills:[{}]}}}, slots);
  assert.ok(!workspace.catalogReady);
  await start(metadata, slots.slice(1));
  assert.ok(workspace.storageIssue);
  await start(metadata, [...slots.slice(1),{}]);
  assert.ok(workspace.catalogReady && workspace.storageIssue && !workspace.presets.length);
  await start(Error("offline"), slots);
  assert.ok(!workspace.catalogReady && !workspace.storageIssue);
  const auth = status => Object.assign(Error(), {status});
  await assert.rejects(start(auth(401), slots), {status:401});
  await assert.rejects(start(metadata, auth(403)), {status:403});
  assert.ok(!workspace.catalogReady && !workspace.storageIssue);
  context.sessionStorage.squad = '["removed"]';
  await start(metadata, slots);
  assert.equal(workspace.team.length, 0);
  assert.equal(context.sessionStorage.stage, undefined);

}
