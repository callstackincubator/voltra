const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

const MODULE_BUILD = path.join(__dirname, '../build/module')

// React Native's default Babel preset rejects `export * as ns from`.
test('the module build has no export-namespace-from syntax', () => {
  const files = fs.readdirSync(MODULE_BUILD, { recursive: true }).filter((file) => file.endsWith('.js'))
  assert.ok(files.length > 0)
  for (const file of files) {
    assert.doesNotMatch(fs.readFileSync(path.join(MODULE_BUILD, file), 'utf8'), /export\s+\*\s+as\s/, file)
  }
})
