import assert from 'node:assert/strict'
import { familyId, eventCategory } from '../../tools/catalog/build_stage_order.mjs'
import { recordKind } from '../../tools/catalog/build_previews.mjs'
for (const [key, parent] of [
  ['main_00-01#f#', 'main_00-01'],
  ['main_15-01#s', 'main_15-01'],
  ['tough_10-01', 'main_10-01'],
  ['lt_05_01_ex', 'lt_05_01'],
  ['act1bossrush_fin04', 'act1bossrush_04'],
]) {
  assert.equal(familyId(key, new Set([parent, key])), parent)
  assert.equal(familyId(key, new Set([key])), key)
}
assert.equal(familyId('hard_17-04', new Set(['main_17-04'])), 'hard_17-04')
assert.equal(recordKind('AUTOCHESS', 'map_act1autochess_autochess_enemy_data', true), 'internal')
assert.equal(recordKind('COOP', 'map_act2multi_act2multi_raft_mid', true), 'asset')
assert.equal(recordKind('COOP', 'act2multi_raft', false), 'operation')
assert.equal(recordKind('CRISIS', 'map_rune_rune_02-02', true), 'layout')
assert.equal(recordKind('SANDBOX', 's2_tr01', false), 'layout')
assert.equal(eventCategory('act4d0', 'TYPE_ACT4D0', 'MINISTORY'), 'VIGNETTE')
assert.equal(eventCategory('act2autochess', 'DEFAULT', 'SIDESTORY'), 'AUTOCHESS')
assert.equal(eventCategory('act2multi', 'MULTIPLAY_V3', 'SIDESTORY'), 'COOP')
