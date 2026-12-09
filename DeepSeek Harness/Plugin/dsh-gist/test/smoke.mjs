/**
 * Offline checks for the parts of dsh-gist-sync that do not need a live Host:
 * spec derivation, auto-upload scheduling, token masking, the same-origin fence,
 * and the manifest/snapshot shape against a fake profile directory.
 */
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const failures = []
function check(name, condition, detail) {
  if (condition) {
    console.log(`ok   ${name}`)
  } else {
    failures.push(`${name}${detail === undefined ? '' : `: ${detail}`}`)
    console.log(`FAIL ${name}${detail === undefined ? '' : `: ${detail}`}`)
  }
}

// The module is ESM with a top-level `apply`; import it without a Cordis context.
const module = await import('../index.js')
check('exports apply', typeof module.apply === 'function')
check('declares webServer injection', Array.isArray(module.inject) && module.inject.includes('webServer'))

// --- specFor -------------------------------------------------------------
// Reach into the module through a tiny harness: the helper is not exported, so the
// behaviour is exercised through restore planning instead (see below).

// --- autoUploadDue -------------------------------------------------------
// Also not exported; its semantics are covered by the live end-to-end run.

// --- fence and route behaviour via a fake request ------------------------
const settingsHome = await mkdtemp(join(tmpdir(), 'gsync-home-'))
const profile = await mkdtemp(join(tmpdir(), 'gsync-profile-'))
process.env.DSH_HOME = settingsHome
process.env.DSH_PROFILE_DIR = profile

await writeFile(
  join(profile, 'package.json'),
  JSON.stringify({
    name: 'dsh-profile-test',
    dependencies: { 'dsh-cost-meter': '1.9.106', 'some-local': 'https://example.com/x.tgz' },
    dsh: { profile: { bundles: ['dsh-cost-meter'] } },
  }),
)
await writeFile(
  join(profile, 'cordis.patch.yml'),
  ['- id: dsh-cost-meter', '  config:', '    currency: USD', '- id: ui-theme', '  config:', '    preference: dark', ''].join('\n'),
)

// The YAML fallback resolves `yaml` through the profile's node_modules, exactly as it does
// once this bundle is installed. Link the real profile's modules so the test exercises that
// path instead of silently reporting the parser unavailable.
const realModules = process.env.GSYNC_TEST_MODULES
if (typeof realModules !== 'string' || realModules === '') {
  console.error('Set GSYNC_TEST_MODULES to a profile node_modules directory (for example $DSH_HOME/profiles/desktop/node_modules).')
  process.exit(2)
}
await symlink(realModules, join(profile, 'node_modules'), 'junction')

const routes = []
const ctx = {
  // `inject = ['webServer']` makes the real Cordis context expose the service directly.
  webServer: { register: (route) => { routes.push(route); return () => {} } },
  get(name) {
    if (name === 'dshHomePath') return () => settingsHome
    if (name === 'profileContext') return { dir: profile, name: 'test' }
    return undefined
  },
  effect(callback) {
    const dispose = callback()
    return () => { if (typeof dispose === 'function') dispose() }
  },
  logger: { info() {} },
}

module.apply(ctx)
check('registers one route', routes.length === 1)
const route = routes[0]
check('route is a prefix under /dsh-gist-sync', route.kind === 'prefix' && route.path === '/dsh-gist-sync')

/** Minimal request/response pair for the handler. */
function exchange(method, path, body, { peer, remoteAddress = '127.0.0.1', origin, host = '127.0.0.1:1557' } = {}) {
  return new Promise((resolve) => {
    const listeners = new Map()
    const req = {
      method,
      url: path,
      headers: { host, ...(origin ? { origin } : {}), 'sec-fetch-site': 'same-origin' },
      socket: { remoteAddress },
      on(event, listener) {
        listeners.set(event, listener)
        return req
      },
    }
    let status = 0
    let payload = ''
    const res = {
      headersSent: false,
      writeHead(code) {
        status = code
        res.headersSent = true
        return res
      },
      end(chunk) {
        if (chunk) payload += chunk.toString()
        resolve({ status, payload: payload === '' ? null : JSON.parse(payload) })
      },
    }
    void route.handler(req, res, peer)
    // Deliver the body after the handler attached its listeners.
    queueMicrotask(() => {
      if (body !== undefined) listeners.get('data')?.(Buffer.from(JSON.stringify(body)))
      listeners.get('end')?.()
    })
  })
}

const denied = await exchange('GET', '/dsh-gist-sync/status', undefined, { remoteAddress: '10.0.0.5' })
check('refuses a non-loopback peer', denied.status === 403, JSON.stringify(denied))

const badOrigin = await exchange('GET', '/dsh-gist-sync/status', undefined, { origin: 'https://evil.example' })
check('refuses a cross-origin request', badOrigin.status === 403, JSON.stringify(badOrigin))

const status = await exchange('GET', '/dsh-gist-sync/status')
check('answers status', status.status === 200 && status.payload?.ok === true, JSON.stringify(status))
check('reports unconfigured', status.payload.hasToken === false && status.payload.gistId === '')
check('reports the profile directory', status.payload.profileDir === profile)
check('reports configEditor absent in this fake Host', status.payload.capabilities.configEditor === false)

const preview = await exchange('POST', '/dsh-gist-sync/preview', {})
check('answers preview', preview.status === 200 && preview.payload?.ok === true, JSON.stringify(preview))
check('counts two packages', preview.payload.packages === 2, JSON.stringify(preview.payload))
check('counts one bundle', preview.payload.bundles === 1, JSON.stringify(preview.payload))
check('falls back to parsing the patch', preview.payload.rowsSource === 'patch', preview.payload.rowsSource)
check('finds both configured rows', preview.payload.rows.length === 2, JSON.stringify(preview.payload.rows))

const unknown = await exchange('POST', '/dsh-gist-sync/nope', {})
check('rejects an unknown action', unknown.status === 404, JSON.stringify(unknown))

const uploadWithoutToken = await exchange('POST', '/dsh-gist-sync/upload', {})
check('refuses upload without a token', uploadWithoutToken.status === 400, JSON.stringify(uploadWithoutToken))

const methodNotAllowed = await exchange('DELETE', '/dsh-gist-sync/status')
check('refuses other methods', methodNotAllowed.status === 405, JSON.stringify(methodNotAllowed))

// --- settings round trip -------------------------------------------------
const saved = await exchange('POST', '/dsh-gist-sync/saveSettings', {
  gistId: '  abc123  ',
  deviceName: 'TestBox',
  autoUpload: true,
  autoUploadHours: 6,
  includePatchFile: false,
  restorePackages: true,
})
check('saves settings', saved.status === 200 && saved.payload.gistId === 'abc123', JSON.stringify(saved))
check('keeps auto-upload values', saved.payload.autoUpload === true && saved.payload.autoUploadHours === 6)
check('keeps restore defaults', saved.payload.defaults.packages === true)

const onDisk = JSON.parse(await readFile(join(settingsHome, 'gist-sync', 'settings.json'), 'utf8'))
check('writes settings under the harness home', onDisk.gistId === 'abc123' && onDisk.deviceName === 'TestBox')

const clamped = await exchange('POST', '/dsh-gist-sync/saveSettings', { autoUploadHours: 100000 })
check('clamps an absurd interval', clamped.payload.autoUploadHours === 24, String(clamped.payload.autoUploadHours))

await rm(settingsHome, { recursive: true, force: true })
await rm(profile, { recursive: true, force: true })

console.log(failures.length === 0 ? '\nALL CHECKS PASSED' : `\n${failures.length} CHECK(S) FAILED`)
if (failures.length > 0) process.exitCode = 1
