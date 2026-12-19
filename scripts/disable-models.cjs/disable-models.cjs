const fs = require('fs')
const YAML = require('C:/Users/Administrator/.dsh/profiles/desktop/node_modules/yaml/dist/index.js')

const args = process.argv.slice(2)
function arg(name, fallback) {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const provider = arg('provider', '')
const models = arg('models', '').split(',').map(x => x.trim()).filter(Boolean)
if (!provider || models.length === 0) {
  console.error('Usage: node disable-models.cjs --provider <provider> --models id1,id2,...')
  process.exit(2)
}
const stateFile = arg('state', 'C:/Users/Administrator/.dsh/channel-pack/state.json')
const yamlFile = arg('yaml', 'C:/Users/Administrator/.dsh/settings-legacy.yaml')
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-')

function backup(file) {
  const dest = `${file}.bak-disable-models-${stamp}`
  fs.copyFileSync(file, dest)
  return dest
}

const stateBack = backup(stateFile)
const yamlBack = backup(yamlFile)

const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
state.disabledModels = state.disabledModels || {}
state.disabledModels[provider] = state.disabledModels[provider] || {}
for (const id of models) state.disabledModels[provider][id] = true
fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), 'utf8')

const doc = YAML.parse(fs.readFileSync(yamlFile, 'utf8'))
doc['channel-pack'] = doc['channel-pack'] || {}
doc['channel-pack'].disabledModels = doc['channel-pack'].disabledModels || {}
doc['channel-pack'].disabledModels[provider] = doc['channel-pack'].disabledModels[provider] || {}
for (const id of models) doc['channel-pack'].disabledModels[provider][id] = true
fs.writeFileSync(yamlFile, YAML.stringify(doc), 'utf8')

JSON.parse(fs.readFileSync(stateFile, 'utf8'))
YAML.parse(fs.readFileSync(yamlFile, 'utf8'))
console.log(JSON.stringify({
  provider,
  models,
  stateFile,
  yamlFile,
  backups: [stateBack, yamlBack],
  disabledCount: Object.keys(state.disabledModels[provider]).length
}, null, 2))
