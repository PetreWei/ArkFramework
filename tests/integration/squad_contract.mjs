import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repo } from '../temp.mjs'

function check(file, name, value) {
  const source = readFileSync(join(repo, file), 'utf8')
  const match = source.match(new RegExp('\\b' + name + '\\s*=\\s*(\\d+)'))
  assert.equal(Number(match?.[1]), value, file + ' ' + name)
}
const ui = 'ui/src/operation/squad/capacity.ts'
check(ui, 'squadLimit', 26)
check('../ArkOperation/provider/SquadRepository.h', 'slotLimit', 26)
check(ui, 'maxSquadMembers', 32)
check('../ArkOperation/src/Model.h', 'maxSquadMembers', 32)
