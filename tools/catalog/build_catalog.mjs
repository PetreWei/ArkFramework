import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { args, atomic, cn, fresh, locales, write } from './data.mjs'
import { generate as sequence } from './build_stage_order.mjs'
import { generate as training } from './build_training_grounds.mjs'
import { generate as index } from './build_resource_index.mjs'
import { generate as languages } from './build_languages.mjs'
import { build as presets } from './build_preset_training.mjs'
import { build as previews } from './build_previews.mjs'
import { generate as tactics } from './build_tactics.mjs'
import { audit } from './audit_catalog.mjs'
import { verify } from '../../tests/resources/check_previews.mjs'
const {
  data,
  resources,
  locales: langs,
  output,
} = args({ data: cn, resources: '../ArknightsGameResource/levels.json', locales, output: undefined })
fresh(output)
const ui = join(output, 'ui'),
  out = join(output, 'data')
mkdirSync(ui)
mkdirSync(out)
const order = join(ui, 'stageSequence.ts'),
  tsv = join(out, 'resource-index.tsv'),
  pack = join(out, 'previews-v1')
sequence(data, order)
training(data, langs, join(ui, 'trainingGrounds.ts'))
index(data, tsv)
languages(langs, join(out, 'i18n'))
mkdirSync(join(out, 'presets-v1'))
write(join(out, 'presets-v1/metadata.json'), presets(data))
previews(data, pack, resources, langs)
tactics(data, langs, pack, join(out, 'tactics-v1'))
const report = audit(data, tsv, pack, order)
const file = join(output, 'audit.json')
atomic(file, JSON.stringify(report, null, 2))
if (Object.keys(report.errors).length) throw Error('Catalog failed validation. See ' + file)
verify(pack)
console.log('Validated catalog at', output)
