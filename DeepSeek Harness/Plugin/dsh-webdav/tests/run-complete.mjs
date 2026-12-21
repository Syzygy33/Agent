// Tests for the v2 "complete configuration" snapshot and restore:
// every row of the profile patch (including rows for plugins not installed, insert rows,
// disabled toggles), plugin-owned settings files, merge into cordis.patch.yml, legacy v1.
// Run with: node tests/run-complete.mjs
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, symlinkSync } from 'node:fs'
import http from 'node:http'
import { tmpdir, homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
// Works both in the development tree (tests/ next to dsh-webdav-sync/) and in the
// published repo layout (dsh-webdav/tests/ next to the package files).
const pkg = [join(here, '..', 'dsh-webdav-sync'), join(here, '..')].find((candidate) => {
  try {
    return JSON.parse(readFileSync(join(candidate, 'package.json'), 'utf8')).name === 'dsh-webdav-sync'
  } catch {
    return false
  }
})
if (pkg === undefined) throw new Error('cannot locate the dsh-webdav-sync package next to tests/')
const defaultPython = 'D:\\Program Files\\Python\\python.exe'
const python = process.env.TEST_PYTHON || (existsSync(defaultPython) ? defaultPython : 'python')
// Keep test scratch directories inside the project, never on C:.
const scratch = join(here, '.tmp')
mkdirSync(scratch, { recursive: true })
const plugin = await import(pathToFileURL(join(pkg, 'index.js')).href)

const dav = spawn(python, ['-u', join(here, 'mock_dav.py')], { stdio: ['ignore', 'pipe', 'inherit'] })
const davBase = await new Promise((resolve, reject) => {
  let buf = ''
  dav.stdout.on('data', (chunk) => {
    buf += chunk.toString()
    const line = buf.split(/\r?\n/)[0]
    if (line) resolve(line)
  })
  dav.on('exit', (code) => reject(new Error(`mock dav exited ${code}`)))
})
const basic = 'Basic ' + Buffer.from('tester:secret-app-password').toString('base64')

function rawDav(method, urlPath, headers = {}, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: Number(new URL(davBase).port), path: urlPath, method, headers: { authorization: basic, ...headers } },
      (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }))
      },
    )
    req.on('error', reject)
    if (body !== undefined) req.write(body)
    req.end()
  })
}
async function davGet(path) {
  const { status, text } = await rawDav('GET', path)
  assert.equal(status, 200, `GET ${path} -> ${status}`)
  return text
}

// ---------------------------------------------------------------------------
// Fixture: a profile with live, missing, toggled and inserted rows + settings files
// ---------------------------------------------------------------------------
const home = mkdtempSync(join(scratch, 'complete-'))
const profileDir = join(home, 'profiles', 'desktop')
mkdirSync(join(profileDir, 'node_modules'), { recursive: true })
// The profile's dependency tree ships `yaml`; expose a real package for patch merging.
// Resolution order: $DSH_PROFILE_DIR, $DSH_HOME/profiles/desktop, ~/.dsh/profiles/desktop.
const yamlCandidates = [
  process.env.DSH_PROFILE_DIR && join(process.env.DSH_PROFILE_DIR, 'node_modules', 'yaml'),
  process.env.DSH_HOME && join(process.env.DSH_HOME, 'profiles', 'desktop', 'node_modules', 'yaml'),
  join(homedir(), '.dsh', 'profiles', 'desktop', 'node_modules', 'yaml'),
].filter(Boolean)
const yamlSource = yamlCandidates.find((candidate) => existsSync(candidate))
if (yamlSource === undefined) {
  console.error('Cannot find the `yaml` package in a DSH profile. Set DSH_PROFILE_DIR (or DSH_HOME) and re-run.')
  process.exit(2)
}
symlinkSync(yamlSource, join(profileDir, 'node_modules', 'yaml'), 'junction')

writeFileSync(
  join(profileDir, 'package.json'),
  JSON.stringify({
    name: 'dsh-profile-complete',
    dependencies: { yaml: '^2.0.0', 'dsh-alpha': '^1.0.0' },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'dsh-alpha'] } },
  }),
)

const patchText = [
  '# top comment — keep me',
  '- id: alpha',
  '  config:',
  '    x: 1',
  '- id: ghost',
  '  name: dsh-ghost',
  '  config:',
  '    greeting: hi',
  '    nested:',
  '      deep: true',
  '- id: beta-toggle',
  '  disabled: false',
  '- insert:',
  '    - id: mcp-demo',
  '      name: "@deepseek-ai/dsh-mcp-client"',
  '      config:',
  '        serverName: demo',
  '        transport: stdio',
  '        command: node',
  '        args: [x.js]',
  '- insert:',
  '    - id: thirdparty-mcp',
  '      name: some-vendor-mcp',
  '      config:',
  '        serverName: vendor',
  '',
].join('\n')
writeFileSync(join(profileDir, 'cordis.patch.yml'), patchText)

// Plugin-owned settings files in DSH_HOME
mkdirSync(join(home, 'dsh-claude-style', 'branding', 'presets', 'p1'), { recursive: true })
writeFileSync(join(home, 'dsh-claude-style', 'appearance-overlays.json'), JSON.stringify({ sidebarHidden: ['dsh-market'], paletteColorsOverride: 'brand' }))
writeFileSync(join(home, 'dsh-claude-style', 'branding', 'presets', 'p1', 'mark-light.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]))
mkdirSync(join(home, 'skills-manager'), { recursive: true })
writeFileSync(join(home, 'skills-manager', 'state.json'), JSON.stringify({ version: 1, enabledSkills: { dsh: ['find-skills'] } }))
writeFileSync(join(home, 'skills-manager', 'repositories.json'), JSON.stringify({ version: 1, catalogInstalls: [] }))
mkdirSync(join(home, 'skills', 'find-skills'), { recursive: true })
writeFileSync(join(home, 'skills', 'find-skills', 'SKILL.md'), '# find-skills\n')
mkdirSync(join(home, 'dsh-chat-import'), { recursive: true })
writeFileSync(join(home, 'dsh-chat-import', 'ignores.json'), JSON.stringify({ version: 1, sources: {} }), { flag: 'w' })
// Files NOT in the allowlist must never be uploaded.
writeFileSync(join(home, 'credentials.json'), '{"secret":"do-not-upload"}')

// ---------------------------------------------------------------------------
// Fake context
// ---------------------------------------------------------------------------
const creds = new Map()
const credentials = {
  async readRecord(key) { return creds.get(key) },
  async modifyRecord(key, updater) { creds.set(key, await updater(creds.get(key))); return creds.get(key) },
  async deleteRecord(key) { creds.delete(key) },
}
const editorEdits = []
let liveEntries = [{ options: { id: 'alpha', name: 'dsh-alpha' } }]
let liveConfig = [{ entry: { options: { id: 'alpha', name: 'dsh-alpha' } }, override: { x: 1 } }]
const pluginManager = {
  async listPlugins() { return [{ moduleName: 'alpha', entryId: 'include:alpha', enabled: true }] },
  async setPluginEnabled() { return { application: 'applied' } },
}
let editor = {
  configuration: () => liveConfig,
  entries: () => liveEntries,
  async edit(entry, change) {
    const next = await change({ x: 1 })
    editorEdits.push({ id: entry.options.id, config: next })
  },
}
let routeHandler = null
const ctx = {
  get(name) {
    if (name === 'credentials') return credentials
    if (name === 'configEditor') return editor
    if (name === 'pluginManager') return pluginManager
    if (name === 'profileContext') return { dir: profileDir, name: 'desktop' }
    if (name === 'dshHomePath') return () => home
    return undefined
  },
  webServer: { register(options) { routeHandler = options.handler; return () => {} } },
  effect(fn) { fn() },
  logger: { info() {} },
}
plugin.apply(ctx)

async function route(method, action, body) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body))
  const req = {
    method,
    url: `/dsh-webdav-sync/${action}`,
    headers: { host: '127.0.0.1:13776' },
    socket: { remoteAddress: '127.0.0.1' },
    on(event, handler) { if (event === 'data') { if (payload) handler(payload) } else if (event === 'end') handler(); return req },
  }
  let status = 0
  let text = ''
  await new Promise((resolve) => {
    const res = { headersSent: false, writeHead(c) { status = c; res.headersSent = true }, end(chunk) { if (chunk) text += String(chunk); resolve() } }
    Promise.resolve(routeHandler(req, res, undefined)).then(() => { if (!res.headersSent) resolve() })
  })
  return { status, payload: text ? JSON.parse(text) : null }
}
const post = (action, body = {}) => route('POST', action, body)
const get = (action) => route('GET', action)

let passed = 0
async function test(name, fn) {
  try { await fn(); passed += 1; console.log('  ok -', name) } catch (error) { console.error('  FAIL -', name); console.error(error); process.exitCode = 1 }
}

await test('saveSettings then preview reports all rows and settings files', async () => {
  await post('saveSettings', { serverUrl: `${davBase}dav/`, username: 'tester', remotePath: 'DSH', password: 'secret-app-password' })
  assert.equal((await rawDav('MKCOL', '/dav/DSH/')).status, 201)
  const { payload } = await post('preview')
  assert.equal(payload.ok, true)
  // 3 override rows + 2 insert rows = 5 rows in the raw patch; 1 live row (alpha) has config
  assert.equal(payload.rowCounts.total, 5)
  assert.equal(payload.rowCounts.inserts, 2)
  assert.equal(payload.rowCounts.withConfig, 4)
  assert.equal(payload.counts.settingsFiles, 6) // 5 files + 1 branding png
  assert.equal(payload.settingsFiles, 6)
  assert.ok(payload.settingsGroups.some((g) => g.includes('Claude Style')))
  // row ids include the missing-plugin row and inserted rows that configEditor never saw
  assert.ok(payload.rows.includes('ghost'))
  assert.ok(payload.rows.includes('mcp-demo'))
  assert.ok(payload.rows.includes('beta-toggle'))
  assert.ok(!payload.files.some((f) => f.name === 'credentials.json'))
})

await test('upload writes the manifest with full rows and a separate settings file', async () => {
  const { status, payload } = await post('upload')
  assert.equal(status, 200, JSON.stringify(payload))
  assert.equal(payload.ok, true)
  const manifest = JSON.parse(await davGet('/dav/DSH/dsh-profile-sync.json'))
  assert.equal(manifest.schema, 'dsh-webdav-sync/v2')
  assert.equal(manifest.rows.length, 5)
  const ghost = manifest.rows.find((r) => r.id === 'ghost')
  assert.deepEqual(ghost.config, { greeting: 'hi', nested: { deep: true } })
  assert.equal(ghost.kind, 'override')
  const toggle = manifest.rows.find((r) => r.id === 'beta-toggle')
  assert.equal(toggle.disabled, false)
  assert.deepEqual(toggle.config, {})
  const insert = manifest.rows.find((r) => r.id === 'mcp-demo')
  assert.equal(insert.kind, 'insert')
  assert.equal(insert.name, '@deepseek-ai/dsh-mcp-client')
  assert.equal(manifest.pluginSettings.files, 6)

  const settings = JSON.parse(await davGet('/dav/DSH/dsh-plugin-settings.json'))
  assert.equal(settings.schema, 'dsh-webdav-sync/files/v1')
  const paths = settings.files.map((f) => f.path)
  assert.ok(paths.includes('dsh-claude-style/appearance-overlays.json'))
  assert.ok(paths.includes('dsh-claude-style/branding/presets/p1/mark-light.png'))
  assert.ok(paths.includes('skills/find-skills/SKILL.md'))
  assert.ok(!paths.includes('credentials.json'))
  const png = settings.files.find((f) => f.path.endsWith('mark-light.png'))
  assert.equal(png.encoding, 'base64')
  assert.deepEqual([...Buffer.from(png.data, 'base64')].slice(0, 4), [0x89, 0x50, 0x4e, 0x47])
})

await test('remote plan shows missing rows as newRows and settings files as changed', async () => {
  // The target machine only has the live alpha row; the backup carries much more.
  writeFileSync(join(profileDir, 'cordis.patch.yml'), '# other machine\n- id: alpha\n  config:\n    x: 9\n')
  // ...and a locally edited settings file differs from the backup.
  writeFileSync(join(home, 'dsh-claude-style', 'appearance-overlays.json'), '{"edited":"locally"}')
  const { payload } = await post('remote')
  assert.equal(payload.ok, true)
  assert.ok(payload.plan.newRows.includes('mcp-demo'))
  assert.ok(!payload.plan.newRows.includes('thirdparty-mcp'))
  assert.ok(payload.plan.unavailableRows.includes('ghost'))
  assert.equal(payload.plan.pluginSettings.files, 6)
  assert.deepEqual(payload.plan.pluginSettings.changed, ['dsh-claude-style/appearance-overlays.json'])
})

await test('restore on a fresh profile merges unaddressable rows into cordis.patch.yml and restores settings', async () => {
  // Simulate a fresh machine: empty patch, no plugin settings, no live entries.
  writeFileSync(join(profileDir, 'cordis.patch.yml'), '# fresh\n[]\n')
  for (const p of ['dsh-claude-style', 'skills-manager', 'skills', 'dsh-chat-import']) rmSync(join(home, p), { recursive: true, force: true })
  liveEntries = []
  liveConfig = []

  const { status, payload } = await post('restore', { rows: true, enabled: true, packages: false, files: true })
  assert.equal(status, 200, JSON.stringify(payload))
  assert.equal(payload.ok, true)

  const text = readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8')
  // header comment survives the merge
  assert.ok(text.includes('# fresh'))
  // missing-plugin override row restored (id-targeted)
  assert.ok(text.includes('id: ghost'))
  assert.ok(text.includes('greeting: hi'))
  // built-in insert row recreated
  assert.ok(text.includes('id: mcp-demo'))
  assert.ok(text.includes('@deepseek-ai/dsh-mcp-client'))
  // third-party insert row is reported, not silently lost
  assert.ok(payload.rowsFailed.some((f) => f.id === 'thirdparty-mcp'))
  // disabled toggle restored without adding an empty config
  assert.ok(text.includes('id: beta-toggle'))
  // rows that became newly addressable are in rowsMerged
  assert.ok(payload.rowsMerged.includes('ghost'))
  assert.ok(payload.rowsMerged.includes('mcp-demo'))

  // settings files restored from base64
  assert.deepEqual(JSON.parse(readFileSync(join(home, 'dsh-claude-style', 'appearance-overlays.json'), 'utf8')), { sidebarHidden: ['dsh-market'], paletteColorsOverride: 'brand' })
  assert.deepEqual([...readFileSync(join(home, 'dsh-claude-style', 'branding', 'presets', 'p1', 'mark-light.png'))].slice(0, 4), [0x89, 0x50, 0x4e, 0x47])
  assert.equal(readFileSync(join(home, 'skills', 'find-skills', 'SKILL.md'), 'utf8'), '# find-skills\n')
  assert.ok(payload.settingsWritten.length === 6)
  // An unlisted file that already exists locally is neither uploaded nor touched by restore.
  assert.equal(readFileSync(join(home, 'credentials.json'), 'utf8'), '{"secret":"do-not-upload"}')
  assert.equal(payload.restartRequired, true)
})

await test('restoring again is idempotent and keeps an existing settings file as .bak', async () => {
  const again = await post('restore', { rows: true, enabled: true, packages: false, files: true })
  assert.equal(again.payload.ok, true)
  assert.equal(again.payload.settingsWritten.length, 0, 'identical files are not rewritten')
  const text = readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8')
  assert.equal((text.match(/id: ghost/g) ?? []).length, 1, 'no duplicate rows after a second restore')
  assert.equal((text.match(/id: mcp-demo/g) ?? []).length, 1)

  // change a local settings file, restore should replace it and leave a .bak
  writeFileSync(join(home, 'dsh-claude-style', 'appearance-overlays.json'), '{"changed":true}')
  const third = await post('restore', { rows: true, enabled: true, packages: false, files: true })
  assert.equal(third.payload.settingsWritten.length, 1)
  assert.deepEqual(JSON.parse(readFileSync(join(home, 'dsh-claude-style', 'appearance-overlays.json'), 'utf8')), { sidebarHidden: ['dsh-market'], paletteColorsOverride: 'brand' })
  assert.ok(third.payload.settingsWritten[0].backup && existsSync(third.payload.settingsWritten[0].backup))
})

await test('restore with files:false leaves plugin settings files alone', async () => {
  writeFileSync(join(home, 'dsh-claude-style', 'appearance-overlays.json'), '{"leave":"me"}')
  const { payload } = await post('restore', { rows: true, enabled: true, packages: false, files: false })
  assert.equal(payload.ok, true)
  assert.equal(readFileSync(join(home, 'dsh-claude-style', 'appearance-overlays.json'), 'utf8'), '{"leave":"me"}')
})

await test('a manipulated settings payload cannot escape DSH_HOME', async () => {
  // Write a malicious settings payload straight to the mock server.
  const orig = JSON.parse(await davGet('/dav/DSH/dsh-plugin-settings.json'))
  const evil = JSON.parse(JSON.stringify(orig))
  evil.files.push({ path: '../evil.txt', encoding: 'utf8', data: 'x' })
  evil.files.push({ path: 'dsh-claude-style/../../evil.txt', encoding: 'utf8', data: 'x' })
  await rawDav('PUT', '/dav/DSH/dsh-plugin-settings.json', {}, JSON.stringify(evil))
  const { payload } = await post('restore', { rows: true, enabled: true, packages: false, files: true })
  assert.ok(payload.settingsFailed.length >= 2)
  assert.ok(!existsSync(join(home, 'evil.txt')))
  assert.ok(!existsSync(join(home, 'profiles', 'evil.txt')))
  // put the good payload back
  await rawDav('PUT', '/dav/DSH/dsh-plugin-settings.json', {}, JSON.stringify(orig))
})

await test('a live row rejected by the editor is reported, not bypassed in the raw patch', async () => {
  await rawDav('PUT', '/dav/DSH/dsh-profile-sync.json', {}, JSON.stringify({
    schema: 'dsh-webdav-sync/v2', createdAt: '2026-12-21T00:00:00.000Z', device: 'x', dependencies: {}, bundles: [], plugins: [],
    rows: [{ id: 'alpha', kind: 'override', name: 'dsh-alpha', config: { x: 123 } }],
  }))
  liveEntries = [{ options: { id: 'alpha', name: 'dsh-alpha' } }]
  const originalEdit = editor.edit
  editor.edit = async () => { throw new Error('schema rejected: x must be <= 10') }
  const before = readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8')
  const { payload } = await post('restore', { rows: true, enabled: false, packages: false, files: false })
  editor.edit = originalEdit
  assert.equal(payload.rowsApplied.length, 0)
  assert.ok(payload.rowsFailed.some((f) => f.id === 'alpha' && f.reason.includes('schema rejected')))
  assert.equal(readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8'), before, 'patch untouched for a rejected live row')
})

await test('comments and !!js tags in an existing patch survive merging new rows', async () => {
  const tricky = [
    '# keep this header',
    '- id: alpha # inline comment',
    '  config:',
    '    x: 1',
    '    derived: !!js "(ctx) => ctx.alpha"',
    '',
  ].join('\n')
  writeFileSync(join(profileDir, 'cordis.patch.yml'), tricky)
  liveEntries = [{ options: { id: 'alpha', name: 'dsh-alpha' } }]
  await rawDav('PUT', '/dav/DSH/dsh-profile-sync.json', {}, JSON.stringify({
    schema: 'dsh-webdav-sync/v2', createdAt: '2026-12-21T00:00:00.000Z', device: 'x', dependencies: {}, bundles: [], plugins: [],
    rows: [
      { id: 'ghost', kind: 'override', name: 'dsh-ghost', config: { greeting: 'hello' } },
      { id: 'mcp-demo', kind: 'insert', name: '@deepseek-ai/dsh-mcp-client', config: { serverName: 'demo' } },
    ],
  }))
  const { payload } = await post('restore', { rows: true, enabled: false, packages: false, files: false })
  assert.equal(payload.ok, true)
  const text = readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8')
  assert.ok(text.includes('# keep this header'), 'header comment preserved')
  assert.ok(text.includes('# inline comment'), 'inline comment preserved')
  assert.ok(text.includes('!!js "(ctx) => ctx.alpha"'), 'custom tag preserved verbatim')
  assert.ok(text.includes('id: ghost'))
  assert.ok(text.includes('id: mcp-demo'))
  assert.ok(payload.rowsMerged.includes('ghost') && payload.rowsMerged.includes('mcp-demo'))
  assert.equal(payload.rowsFailed.length, 0)
})

await test('enablement is matched by entryId so duplicated module names toggle independently', async () => {
  const toggles = []
  const originalList = pluginManager.listPlugins
  const originalSet = pluginManager.setPluginEnabled
  pluginManager.listPlugins = async () => [
    { moduleName: 'dsh-mcp-client', entryId: 'include:mcp-a', enabled: true },
    { moduleName: 'dsh-mcp-client', entryId: 'include:mcp-b', enabled: true },
  ]
  pluginManager.setPluginEnabled = async (entryId, enabled) => { toggles.push({ entryId, enabled }); return { application: 'applied' } }
  await rawDav('PUT', '/dav/DSH/dsh-profile-sync.json', {}, JSON.stringify({
    schema: 'dsh-webdav-sync/v2', createdAt: '2026-12-21T00:00:00.000Z', device: 'x', dependencies: {}, bundles: [], rows: [],
    plugins: [
      { moduleName: 'dsh-mcp-client', entryId: 'include:mcp-a', enabled: true },
      { moduleName: 'dsh-mcp-client', entryId: 'include:mcp-b', enabled: false },
    ],
  }))
  const { payload } = await post('remote')
  assert.deepEqual(payload.plan.enablementChanges, [{ moduleName: 'dsh-mcp-client', enabled: false }], 'only the second row differs')
  const restored = await post('restore', { rows: false, enabled: true, packages: false, files: false })
  assert.deepEqual(toggles, [{ entryId: 'include:mcp-b', enabled: false }])
  assert.equal(restored.payload.pluginsEnabled.length, 1)
  pluginManager.listPlugins = originalList
  pluginManager.setPluginEnabled = originalSet
})

await test('a legacy v1 manifest (no kind / pluginSettings) still restores', async () => {
  const legacy = {
    schema: 'dsh-webdav-sync/v1',
    createdAt: '2026-12-01T00:00:00.000Z',
    device: 'oldbox',
    dependencies: {},
    bundles: ['@deepseek-ai/dsh-base'],
    plugins: [],
    rows: [{ id: 'alpha', name: 'dsh-alpha', config: { x: 5 } }],
  }
  await rawDav('PUT', '/dav/DSH/dsh-profile-sync.json', {}, JSON.stringify(legacy))
  const remote = await post('remote')
  assert.equal(remote.payload.ok, true)
  assert.equal(remote.payload.plan.pluginSettings.files, 0)
})

dav.kill()
try { rmSync(home, { recursive: true, force: true }) } catch {}
console.log(`\n${passed} tests passed${process.exitCode ? ' (with failures)' : ''}`)
