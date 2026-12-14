import assert from 'node:assert/strict';
import { begin, catalog } from './engine.mjs';

const team = [
  { id: 'char_311_mudrok', skill: 1 },
  { id: 'char_017_huang', skill: 1 },
];
const id = 'main_01-07';
assert(catalog.stages.some((s) => s.id === id && s.code === '1-7'));
await assert.rejects(begin('../unknown', team));
await assert.rejects(begin(id, [team[0], team[0]]));
const b = await begin(id, team);
const cmd = { type: 'deploy', op: b.initial.cards[1].op, row: 3, col: 1, dir: 0 };
assert.equal(b.initial.cost, 10);
assert.throws(() => b.advance(1, cmd), /费用不足/);
assert.throws(() => b.advance(1, { ...cmd, row: -1 }));
assert.equal(b.advance(0).frame, 0);
for (let i = 0; i < 6; i++) b.advance(60);
assert.throws(() => b.advance(1, { ...cmd, col: 0 }));
const before = b.advance(0);
let state = b.advance(1, cmd);
assert(state.units.some((u) => u.ally && u.key === cmd.op && u.x === 1 && u.y === 3));
assert.equal(state.cost, before.cost - b.initial.cards[1].cost);
assert.throws(() => b.advance(1, cmd));
while (state.result < 0 && state.frame < 12000) state = b.advance(60);
assert.equal(state.spawned, 41);
assert.equal(state.result, 1);
assert.equal(b.advance(10).frame, state.frame);
console.log({
  stages: catalog.stages.length,
  roster: catalog.roster.length,
  spawned: state.spawned,
  result: state.result,
  life: state.life,
  frame: state.frame,
});
const retry = await begin(id, team);
assert.equal(retry.initial.spawned, 0);
for (let i = 0; i < 15; i++) retry.advance(60);
const mudrock = retry.advance(1, { ...cmd, op: retry.initial.cards[0].op });
const unit = mudrock.units.find((u) => u.ally).id;
assert.equal(mudrock.cost, 6);
assert.equal(retry.advance(1, { type: 'retreat', unit }).deployed.length, 0);
