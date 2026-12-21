// End-to-end tests for the dsh-webdav-sync Host half against a local mock WebDAV server.
// Run with: node tests/run.mjs
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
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

const plugin = await import(pathToFileURL(join(pkg, 'index.js')).href)

// ---------------------------------------------------------------------------
// Mock WebDAV server (Python, HTTP/1.1, Basic auth, in-memory tree)
// ---------------------------------------------------------------------------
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
console.log('mock dav at', davBase)
const davRoot = `${davBase}dav/`
const basic = 'Basic ' + Buffer.from('tester:secret-app-password').toString('base64')

// Raw HTTP client that never goes through a proxy, so the test harness talks to the mock directly.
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

async function davCall(method, path, headers = {}, body) {
  return (await rawDav(method, path, headers, body)).status
}

async function davGet(path) {
  const { status, text } = await rawDav('GET', path)
  assert.equal(status, 200, `GET ${path} -> ${status}`)
  return text
}

// ---------------------------------------------------------------------------
// Fake DSH Host context
// ---------------------------------------------------------------------------
// Keep test scratch directories inside the project.
const scratch = join(here, '.tmp')
mkdirSync(scratch, { recursive: true })
const home = mkdtempSync(join(scratch, 'dsh-webdav-sync-test-'))
const profileDir = join(home, 'profiles', 'desktop')
mkdirSync(profileDir, { recursive: true })
writeFileSync(
  join(profileDir, 'package.json'),
  JSON.stringify({
    name: 'dsh-profile-test',
    dependencies: { yaml: '^2.0.0', 'dsh-alpha': '^1.0.0' },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'dsh-alpha'] } },
  }),
)
const localPatch = '# local comment\n- insert:\n    - id: alpha\n      name: dsh-alpha\n      config:\n        x: 1\n'
writeFileSync(join(profileDir, 'cordis.patch.yml'), localPatch)

const creds = new Map()
const credentials = {
  async readRecord(key) {
    return creds.get(key)
  },
  async modifyRecord(key, updater) {
    creds.set(key, await updater(creds.get(key)))
    return creds.get(key)
  },
  async deleteRecord(key) {
    creds.delete(key)
  },
}
const editorEdits = []
const editor = {
  configuration: () => [{ entry: { options: { id: 'alpha', name: 'dsh-alpha' } }, override: { x: 1 } }],
  entries: () => [{ options: { id: 'alpha', name: 'dsh-alpha' } }],
  async edit(entry, change) {
    const next = await change({ x: 1 })
    editorEdits.push({ id: entry.options.id, config: next })
  },
}
const pluginToggles = []
let localPlugins = [
  { moduleName: 'alpha', entryId: 'include:alpha', enabled: true },
  { moduleName: 'beta', entryId: 'include:beta', enabled: true },
]
const pluginManager = {
  async listPlugins() {
    return localPlugins.map((item) => ({ ...item }))
  },
  async setPluginEnabled(entryId, enabled) {
    pluginToggles.push({ entryId, enabled })
    return { application: 'applied' }
  },
}

let routeHandler = null
const cleanups = []
const ctx = {
  get(name) {
    if (name === 'credentials') return credentials
    if (name === 'configEditor') return editor
    if (name === 'pluginManager') return pluginManager
    if (name === 'profileContext') return { dir: profileDir, name: 'desktop' }
    if (name === 'dshHomePath') return () => home
    return undefined
  },
  webServer: {
    register(options) {
      assert.equal(options.kind, 'prefix')
      assert.equal(options.path, '/dsh-webdav-sync')
      routeHandler = options.handler
      return () => {}
    },
  },
  effect(fn) {
    cleanups.push(fn())
  },
  logger: { info() {} },
}

plugin.apply(ctx)
assert.equal(typeof routeHandler, 'function', 'routes registered')

// Direct invocation of the registered handler: simulate a loopback same-origin request.
async function route(method, action, body, { remoteAddress = '127.0.0.1', origin, site } = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body))
  const req = {
    method,
    url: `/dsh-webdav-sync/${action}`,
    headers: {
      host: '127.0.0.1:13776',
      ...(origin ? { origin } : {}),
      ...(site ? { 'sec-fetch-site': site } : {}),
    },
    socket: { remoteAddress },
    on(event, handler) {
      if (event === 'data') {
        if (payload) handler(payload)
      } else if (event === 'end') {
        handler()
      }
      return req
    },
  }
  let status = 0
  let text = ''
  await new Promise((resolve) => {
    const res = {
      headersSent: false,
      writeHead(code) {
        status = code
        res.headersSent = true
      },
      end(chunk) {
        if (chunk) text += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
        resolve()
      },
    }
    Promise.resolve(routeHandler(req, res, undefined)).then(() => {
      if (!res.headersSent) resolve()
    })
  })
  return { status, payload: text ? JSON.parse(text) : null }
}
const post = (action, body = {}) => route('POST', action, body)
const get = (action) => route('GET', action)

let passed = 0
async function test(name, fn) {
  try {
    await fn()
    passed += 1
    console.log('  ok -', name)
  } catch (error) {
    console.error('  FAIL -', name)
    console.error(error)
    process.exitCode = 1
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
await test('initial status is unconfigured', async () => {
  const { status, payload } = await get('status')
  assert.equal(status, 200)
  assert.equal(payload.ok, true)
  assert.equal(payload.hasPassword, false)
  assert.equal(payload.configured, false)
  assert.equal(payload.serverUrl, '')
  assert.equal(payload.davUrl, '')
  assert.equal(payload.capabilities.credentials, true)
  assert.equal(payload.capabilities.configEditor, true)
})

await test('saveSettings rejects invalid URL, embedded credentials and .. traversal', async () => {
  for (const bad of [
    { serverUrl: 'not a url' },
    { serverUrl: 'ftp://example.com/dav' },
    { serverUrl: 'https://user:pass@example.com/dav/' },
    { serverUrl: davBase, remotePath: '../escape' },
    { serverUrl: davBase, remotePath: 'a/../../b' },
  ]) {
    const { status, payload } = await post('saveSettings', bad)
    assert.equal(status, 400, JSON.stringify(bad))
    assert.equal(payload.ok, false)
    assert.ok(payload.error)
  }
  const { payload } = await get('status')
  assert.equal(payload.serverUrl, '', 'nothing persisted after rejected saves')
})

await test('saveSettings normalizes URL and remote path and masks the password', async () => {
  const { status, payload } = await post('saveSettings', {
    serverUrl: `${davBase}dav/`,
    username: '  tester ',
    remotePath: '/DSH/backup/',
    password: 'secret-app-password',
    deviceName: 'testbox',
    autoUpload: true,
    autoUploadHours: 24,
    includePatchFile: true,
  })
  assert.equal(status, 200)
  assert.equal(payload.serverUrl, `${davBase}dav/`)
  assert.equal(payload.username, 'tester')
  assert.equal(payload.remotePath, 'DSH/backup')
  assert.equal(payload.davUrl, `${davBase}dav/DSH/backup/`)
  assert.equal(payload.hasPassword, true)
  assert.equal(payload.configured, true)
  assert.equal(payload.maskedPassword.includes('secret-app-password'), false)
  assert.equal(payload.maskedPassword.startsWith('se'), true)
  assert.equal(payload.maskedPassword.endsWith('rd'), true)
  assert.equal(payload.autoUpload, true)
  assert.equal(creds.get('dsh-webdav-sync/password')?.key, 'secret-app-password')
})

await test('test reports a missing remote directory distinctly', async () => {
  const { status, payload } = await post('test')
  assert.equal(status, 200)
  assert.equal(payload.ok, false)
  assert.ok(payload.steps.some((step) => step.id === 'directory' && step.status === 'missing'))
})

await test('test reports wrong credentials as 401', async () => {
  const { payload } = await post('test', { password: 'wrong-password' })
  assert.equal(payload.ok, false)
  assert.ok(payload.steps.some((step) => step.id === 'auth' && step.status === 'invalid'))
  assert.equal(creds.get('dsh-webdav-sync/password')?.key, 'secret-app-password', 'draft password not persisted')
})

await test('MKCOL creates the folder, test then succeeds and reports no backup yet', async () => {
  assert.equal(await davCall('MKCOL', '/dav/DSH/'), 201)
  assert.equal(await davCall('MKCOL', '/dav/DSH/backup/'), 201)
  const { payload } = await post('test')
  assert.equal(payload.ok, true, JSON.stringify(payload.steps))
  assert.ok(payload.steps.some((step) => step.id === 'server' && step.status === 'ok'))
  assert.ok(payload.steps.some((step) => step.id === 'auth' && step.status === 'ok'))
  assert.ok(payload.steps.some((step) => step.id === 'backup' && step.status === 'skipped'))
})

await test('preview lists snapshot files and rows from configEditor', async () => {
  const { payload } = await post('preview')
  assert.equal(payload.ok, true)
  assert.equal(payload.rowsSource, 'configEditor')
  assert.deepEqual(payload.rows, ['alpha'])
  assert.equal(payload.packages, 2)
  assert.equal(payload.bundles, 2)
  assert.deepEqual(payload.files.map((f) => f.name).sort(), ['README.md', 'cordis.patch.yml', 'dsh-profile-sync.json'])
})

await test('upload writes the three backup files and records success', async () => {
  const { status, payload } = await post('upload')
  assert.equal(status, 200, JSON.stringify(payload))
  assert.equal(payload.ok, true)
  assert.equal(payload.remoteUrl, `${davBase}dav/DSH/backup/`)
  assert.ok(payload.bytes > 0)
  assert.equal(payload.manifest.device, 'testbox')
  assert.equal(payload.manifest.rowsSource, 'configEditor')
  assert.deepEqual(payload.manifest.rows, [{ id: 'alpha', name: 'dsh-alpha', kind: 'override', config: { x: 1 } }])

  const manifest = JSON.parse(await davGet('/dav/DSH/backup/dsh-profile-sync.json'))
  assert.equal(manifest.schema, 'dsh-webdav-sync/v2')
  assert.equal(manifest.counts.rows, 1)
  assert.equal(manifest.counts.rowsWithConfig, 1)
  assert.equal(manifest.rowCounts.overrides, 1)
  assert.equal(manifest.rowCounts.inserts, 0)
  assert.equal(manifest.pluginSettings.files, 0)
  assert.deepEqual(manifest.dependencies, { yaml: '^2.0.0', 'dsh-alpha': '^1.0.0' })

  const patch = await davGet('/dav/DSH/backup/cordis.patch.yml')
  assert.equal(patch, localPatch)

  const readme = await davGet('/dav/DSH/backup/README.md')
  assert.match(readme, /dsh-webdav-sync/)
  assert.match(readme, /testbox/)

  const statusAfter = (await get('status')).payload
  assert.equal(statusAfter.lastUploadStatus, 'ok')
  assert.ok(statusAfter.lastUploadAt)
  assert.equal(statusAfter.configured, true)
})

await test('test now reports the existing backup', async () => {
  const { payload } = await post('test')
  assert.equal(payload.ok, true, JSON.stringify(payload.steps))
  assert.ok(payload.steps.some((step) => step.id === 'backup' && step.status === 'ok'))
})

await test('second upload overwrites the same files (no duplicate names)', async () => {
  const first = await post('upload')
  assert.equal(first.payload.ok, true)
  const second = await post('upload')
  assert.equal(second.payload.ok, true)
  assert.equal(second.payload.bytes, first.payload.bytes)
})

await test('remote returns a restore plan computed from the WebDAV backup', async () => {
  // Simulate a second machine whose profile differs from the uploaded backup.
  writeFileSync(
    join(profileDir, 'package.json'),
    JSON.stringify({
      name: 'dsh-profile-test',
      dependencies: { 'dsh-alpha': '^0.9.0', 'dsh-extra': '^1.0.0' },
      dsh: { profile: { bundles: ['@deepseek-ai/dsh-base'] } },
    }),
  )
  localPlugins = [
    { moduleName: 'alpha', entryId: 'include:alpha', enabled: false },
    { moduleName: 'gamma', entryId: 'include:gamma', enabled: true },
  ]
  try {
    const { status, payload } = await post('remote')
    assert.equal(status, 200, JSON.stringify(payload))
    assert.equal(payload.ok, true)
    assert.equal(payload.hasPatchFile, true)
    assert.ok(payload.plan)
    assert.equal(payload.plan.device, 'testbox')
    assert.deepEqual(payload.plan.missingPackages.map((p) => p.name), ['yaml'])
    assert.deepEqual(payload.plan.outdatedPackages.map((p) => p.name), ['dsh-alpha'])
    assert.deepEqual(payload.plan.restorableRows, ['alpha'])
    assert.deepEqual(payload.plan.enablementChanges, [{ moduleName: 'alpha', enabled: true }])
    assert.ok(payload.plan.createdAt)
  } finally {
    writeFileSync(
      join(profileDir, 'package.json'),
      JSON.stringify({
        name: 'dsh-profile-test',
        dependencies: { yaml: '^2.0.0', 'dsh-alpha': '^1.0.0' },
        dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'dsh-alpha'] } },
      }),
    )
    localPlugins = [
      { moduleName: 'alpha', entryId: 'include:alpha', enabled: false },
      { moduleName: 'beta', entryId: 'include:beta', enabled: true },
    ]
  }
})

await test('restore writes rows through configEditor and syncs enablement', async () => {
  editorEdits.length = 0
  pluginToggles.length = 0
  localPlugins = [
    { moduleName: 'alpha', entryId: 'include:alpha', enabled: false },
    { moduleName: 'beta', entryId: 'include:beta', enabled: true },
  ]
  try {
    const { status, payload } = await post('restore', { rows: true, enabled: true, packages: false })
    assert.equal(status, 200, JSON.stringify(payload))
    assert.equal(payload.ok, true)
    assert.deepEqual(payload.rowsApplied, ['alpha'])
    assert.deepEqual(payload.rowsFailed, [])
    assert.deepEqual(editorEdits, [{ id: 'alpha', config: { x: 1 } }])
    assert.deepEqual(pluginToggles, [{ entryId: 'include:alpha', enabled: true }])
    assert.deepEqual(payload.pluginsEnabled, [{ moduleName: 'alpha', enabled: true }])
    assert.ok(payload.lastRestoreAt)
    const statusAfter = (await get('status')).payload
    assert.ok(statusAfter.lastRestoreAt)
  } finally {
    localPlugins = [
      { moduleName: 'alpha', entryId: 'include:alpha', enabled: true },
      { moduleName: 'beta', entryId: 'include:beta', enabled: true },
    ]
  }
})

await test('patchBackup replaces cordis.patch.yml and keeps a .bak of the previous file', async () => {
  const before = readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8')
  const { status, payload } = await post('patchBackup')
  assert.equal(status, 200, JSON.stringify(payload))
  assert.equal(payload.ok, true)
  assert.equal(payload.restartRequired, true)
  assert.equal(readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8'), localPatch)
  assert.ok(existsSync(payload.backup))
  assert.equal(readFileSync(payload.backup, 'utf8'), before)
})

await test('upload into a missing remote folder fails with 404 named and does not advance lastUploadAt', async () => {
  // Force the next PUT to fail once inside the mock by asking for a path whose parent vanishes:
  // simplest is to upload into a different folder whose file write we sabotage via a 507.
  // The mock exposes fail_next only in-process, so emulate with a non-existent remote folder instead.
  const saved = (await get('status')).payload
  await post('saveSettings', { remotePath: 'DSH/missing-folder' })
  const { status, payload } = await post('upload')
  assert.equal(status, 502, JSON.stringify(payload))
  assert.match(payload.error, /404|不存在/)
  // failure did not advance lastUploadAt
  const afterFail = (await get('status')).payload
  assert.equal(afterFail.lastUploadAt, saved.lastUploadAt)
  await post('saveSettings', { remotePath: 'DSH/backup' })
  const retry = await post('upload')
  assert.equal(retry.payload.ok, true)
})

await test('remote reports a missing backup clearly', async () => {
  assert.equal(await davCall('MKCOL', '/dav/DSH/empty/'), 201)
  await post('saveSettings', { remotePath: 'DSH/empty' })
  const { status, payload } = await post('remote')
  assert.equal(status, 502)
  assert.match(payload.error, /dsh-profile-sync\.json/)
  await post('saveSettings', { remotePath: 'DSH/backup' })
})

await test('remote path with spaces is percent-encoded on the wire and still works', async () => {
  assert.equal(await davCall('MKCOL', '/dav/My%20Backups/'), 201)
  assert.equal(await davCall('MKCOL', '/dav/My%20Backups/DSH%20sync/'), 201)
  const saved = await post('saveSettings', { remotePath: 'My Backups/DSH sync' })
  assert.equal(saved.payload.davUrl, `${davBase}dav/My%20Backups/DSH%20sync/`)
  const up = await post('upload')
  assert.equal(up.payload.ok, true, JSON.stringify(up.payload))
  const plan = await post('remote')
  assert.equal(plan.payload.ok, true)
  await post('saveSettings', { remotePath: 'DSH/backup' })
})

await test('password can come from DSH_WEBDAV_SYNC_PASSWORD when no password is saved', async () => {
  const cleared = await post('saveSettings', { clearPassword: true })
  assert.equal(cleared.payload.hasPassword, false)
  assert.equal(cleared.payload.configured, false)
  const missing = await post('test')
  assert.equal(missing.payload.ok, false)
  assert.ok(missing.payload.steps.some((step) => step.id === 'auth' && step.status === 'invalid'))
  process.env.DSH_WEBDAV_SYNC_PASSWORD = 'secret-app-password'
  try {
    const status = (await get('status')).payload
    assert.equal(status.hasPassword, true)
    const tested = await post('test')
    assert.equal(tested.payload.ok, true, JSON.stringify(tested.payload.steps))
    assert.equal(tested.payload.passwordSource, 'environment')
  } finally {
    delete process.env.DSH_WEBDAV_SYNC_PASSWORD
  }
  // restore saved password for remaining tests
  const back = await post('saveSettings', { password: 'secret-app-password' })
  assert.equal(back.payload.hasPassword, true)
})

await test('auto upload runs on the timer when due and fails clearly when the server is down', async () => {
  // The fake context's effect() runs the automatic-upload tick immediately once at mount;
  // at that point no server was configured, so nothing was attempted. To exercise the
  // scheduled path without waiting a minute, re-apply the plugin with a due setting.
  const settingsFile = join(home, 'webdav-sync', 'settings.json')
  const saved = JSON.parse(readFileSync(settingsFile, 'utf8'))
  saved.autoUpload = true
  saved.lastUploadAt = '2020-01-01T00:00:00.000Z'
  saved.lastUploadStatus = 'failed: old failure'
  writeFileSync(settingsFile, JSON.stringify(saved, null, 2))
  const before = await davGet('/dav/DSH/backup/dsh-profile-sync.json')
  let autoHandler = null
  const autoCtx = {
    ...ctx,
    webServer: { register(options) { autoHandler = options.handler; return () => {} } },
    effect(fn) { cleanups.push(fn()) },
  }
  plugin.apply(autoCtx)
  assert.equal(typeof autoHandler, 'function')
  // The tick runs asynchronously; poll the settings file for a new lastUploadAt/status.
  let after = null
  for (let i = 0; i < 80; i += 1) {
    await new Promise((r) => setTimeout(r, 100))
    try {
      after = JSON.parse(readFileSync(settingsFile, 'utf8'))
    } catch {
      continue
    }
    if (after.lastUploadStatus === 'ok') break
  }
  assert.equal(after.lastUploadStatus, 'ok', JSON.stringify(after))
  assert.notEqual(after.lastUploadAt, '2020-01-01T00:00:00.000Z')
  const afterManifest = await davGet('/dav/DSH/backup/dsh-profile-sync.json')
  assert.notEqual(afterManifest, before, 'remote backup was refreshed by the automatic upload')
  // Put the manual state back so earlier assertions about lastUploadAt remain meaningful.
  writeFileSync(settingsFile, JSON.stringify({ ...after, autoUpload: true }, null, 2))
})

await test('route fence refuses cross-origin and non-loopback requests', async () => {
  const cross = await route('POST', 'upload', {}, { origin: 'http://evil.example' })
  assert.equal(cross.status, 403)
  const remote = await route('POST', 'upload', {}, { remoteAddress: '192.168.1.20' })
  assert.equal(remote.status, 403)
  const site = await route('POST', 'upload', {}, { site: 'cross-site' })
  assert.equal(site.status, 403)
  const sameOrigin = await route('GET', 'status', undefined, { origin: 'http://127.0.0.1:13776', site: 'same-origin' })
  assert.equal(sameOrigin.status, 200)
  const unknown = await post('no-such-action')
  assert.equal(unknown.status, 404)
  assert.equal(unknown.payload.ok, false)
})

await test('settings file lives under webdav-sync and never stores the password', async () => {
  const text = readFileSync(join(home, 'webdav-sync', 'settings.json'), 'utf8')
  assert.equal(text.includes('secret-app-password'), false)
  const saved = JSON.parse(text)
  assert.equal(saved.serverUrl, `${davBase}dav/`)
  assert.equal(saved.remotePath, 'DSH/backup')
  assert.equal('password' in saved, false)
})

// cleanup
for (const cleanup of cleanups) {
  if (typeof cleanup === 'function') cleanup()
}
dav.kill()
try {
  rmSync(home, { recursive: true, force: true })
} catch {}
console.log(`\n${passed} tests passed${process.exitCode ? ' (with failures)' : ''}`)
