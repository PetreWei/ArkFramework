import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {parseIndex} from "../../ui/src/api/apiContract.ts"

const [status, stages, operators] = JSON.parse(readFileSync(0, "utf8"))
const index = parseIndex(status, stages, operators)
assert.equal(typeof index, "object", "Web client rejected the host index: " + String(index))
assert.equal(index.stages.length, status.stages)
assert.equal(index.ops.length, status.operators)
