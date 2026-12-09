/**
 * Transport checks for dsh-gist-sync with `fetch` stubbed: request shape for create,
 * update and read, truncation handling, and error mapping. No network and no real token.
 */
const failures = []
function check(name, condition, detail) {
  if (condition) console.log(`ok   ${name}`)
  else {
    failures.push(`${name}${detail === undefined ? '' : `: ${detail}`}`)
    console.log(`FAIL ${name}${detail === undefined ? '' : `: ${detail}`}`)
  }
}

const calls = []
let respond = () => ({ status: 200, body: {} })

globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), init })
  const { status, body, text } = respond(String(url), init)
  const payload = text ?? JSON.stringify(body)
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => payload,
  }
}

const module = await import('../index.js')

// The route handler is the only exported surface, so drive it through a fake Host.
const { mkdtemp, writeFile, rm, mkdir, symlink } = await import('node:fs/promises')
const { tmpdir } = await import('node:os')
const { join } = await import('node:path')

const home = await mkdtemp(join(tmpdir(), 'gsync-home-'))
const profile = await mkdtemp(join(tmpdir(), 'gsync-profile-'))
process.env.DSH_HOME = home
process.env.DSH_PROFILE_DIR = profile
delete process.env.DSH_GIST_SYNC_TOKEN

await writeFile(join(profile, 'package.json'), JSON.stringify({
  name: 'dsh-profile-test',
  dependencies: { 'dsh-cost-meter': '1.9.106' },
  dsh: { profile: { bundles: ['dsh-cost-meter'] } },
}))
await writeFile(join(profile, 'cordis.patch.yml'), '- id: ui-theme\n  config:\n    preference: dark\n')

// The patch fallback resolves `yaml` through the profile's node_modules, as it does once
// this bundle is installed; without the link the source is reported unavailable.
const realModules = process.env.GSYNC_TEST_MODULES
if (typeof realModules !== 'string' || realModules === '') {
  console.error('Set GSYNC_TEST_MODULES to a profile node_modules directory (for example $DSH_HOME/profiles/desktop/node_modules).')
  process.exit(2)
}
await symlink(realModules, join(profile, 'node_modules'), 'junction')

const routes = []
const ctx = {
  webServer: { register: (route) => { routes.push(route); return () => {} } },
  get(name) {
    if (name === 'dshHomePath') return () => home
    if (name === 'profileContext') return { dir: profile, name: 'test' }
    return undefined
  },
  effect(callback) { const dispose = callback(); return () => { if (typeof dispose === 'function') dispose() } },
  logger: { info() {}, warn() {} },
}
module.apply(ctx)
const route = routes[0]

function exchange(method, path, body) {
  return new Promise((resolve) => {
    const listeners = new Map()
    const req = {
      method,
      url: path,
      headers: { host: '127.0.0.1:1557', 'sec-fetch-site': 'same-origin' },
      socket: { remoteAddress: '127.0.0.1' },
      on(event, listener) { listeners.set(event, listener); return req },
    }
    let status = 0
    let payload = ''
    const res = {
      headersSent: false,
      writeHead(code) { status = code; res.headersSent = true; return res },
      end(chunk) { if (chunk) payload += chunk.toString(); resolve({ status, payload: payload === '' ? null : JSON.parse(payload) }) },
    }
    void route.handler(req, res, undefined)
    queueMicrotask(() => {
      if (body !== undefined) listeners.get('data')?.(Buffer.from(JSON.stringify(body)))
      listeners.get('end')?.()
    })
  })
}

// --- a token saved into the credential store is used, never echoed -------------
// This fake Host has no credential service, so the environment fallback carries the token.
process.env.DSH_GIST_SYNC_TOKEN = 'ghp_testtoken'

const status = await exchange('GET', '/dsh-gist-sync/status')
check('reports a token from the environment', status.payload.hasToken === true, JSON.stringify(status.payload))
check('masks the token with solid circles', /^ghp_te\u25CF+oken$/.test(status.payload.maskedToken), status.payload.maskedToken)

// --- create path ---------------------------------------------------------------
respond = (url) => {
  if (url.endsWith('/gists')) return { status: 201, body: { id: 'newgist123', html_url: 'https://gist.github.com/newgist123' } }
  return { status: 404, body: { message: 'unexpected' } }
}
const created = await exchange('POST', '/dsh-gist-sync/upload', {})
check('creates a gist when none is configured', created.status === 200 && created.payload.gistId === 'newgist123', JSON.stringify(created.payload))
check('posts to the gists endpoint', calls[0]?.url === 'https://api.github.com/gists', calls[0]?.url)
check('sends a bearer token', calls[0]?.init.headers.authorization === 'Bearer ghp_testtoken')
check('sends the three files', (() => {
  const files = JSON.parse(calls[0].init.body).files
  return Object.keys(files).sort().join(',') === 'README.md,cordis.patch.yml,dsh-profile-sync.json'
})(), calls[0]?.init.body.slice(0, 120))
check('marks the gist private', JSON.parse(calls[0].init.body).public === false)
check('remembers the created gist id', (await exchange('GET', '/dsh-gist-sync/status')).payload.gistId === 'newgist123')

// --- update path ---------------------------------------------------------------
calls.length = 0
respond = (url) => {
  if (url.endsWith('/gists/newgist123')) return { status: 200, body: { id: 'newgist123', html_url: 'https://gist.github.com/newgist123' } }
  return { status: 404, body: { message: 'unexpected' } }
}
const updated = await exchange('POST', '/dsh-gist-sync/upload', {})
check('updates the existing gist', updated.status === 200 && calls[0]?.init.method === 'PATCH', `${updated.status} ${calls[0]?.init.method}`)
check('patches the configured gist', calls[0]?.url === 'https://api.github.com/gists/newgist123', calls[0]?.url)

// --- auth failure mapping ------------------------------------------------------
respond = () => ({ status: 401, body: { message: 'Bad credentials' } })
const denied = await exchange('POST', '/dsh-gist-sync/upload', {})
check('maps 401 to a readable failure', denied.status === 502 && /401/.test(denied.payload.error), JSON.stringify(denied.payload))

// --- read path with an inline manifest -----------------------------------------
const manifest = {
  schema: 'dsh-gist-sync/v1',
  createdAt: '2026-12-09T10:00:00.000Z',
  device: 'OtherBox',
  profile: 'desktop',
  counts: { packages: 2, bundles: 1, rows: 1 },
  dependencies: { 'dsh-cost-meter': '1.9.106', 'dsh-mnemon': '0.5.63' },
  bundles: ['dsh-cost-meter', 'dsh-mnemon'],
  plugins: [{ moduleName: 'dsh-cost-meter', enabled: true }],
  rows: [
    { id: 'ui-theme', config: { preference: 'dark' } },
    { id: 'not-installed-row', config: { a: 1 } },
  ],
}
calls.length = 0
respond = (url) => {
  if (url.endsWith('/gists/newgist123')) {
    return {
      status: 200,
      body: {
        description: 'DSH 配置备份',
        updated_at: '2026-12-09T10:00:05Z',
        html_url: 'https://gist.github.com/newgist123',
        files: {
          'dsh-profile-sync.json': { content: JSON.stringify(manifest), truncated: false },
          'cordis.patch.yml': { content: '- id: ui-theme\n  config:\n    preference: dark\n', truncated: false },
        },
      },
    }
  }
  return { status: 404, body: { message: 'unexpected' } }
}
const remote = await exchange('POST', '/dsh-gist-sync/remote', {})
check('reads the remote plan', remote.status === 200 && remote.payload.ok === true, JSON.stringify(remote.payload).slice(0, 200))
check('reports the remote device', remote.payload.plan.device === 'OtherBox')
check('finds the package missing here', remote.payload.plan.missingPackages.length === 1 && remote.payload.plan.missingPackages[0].name === 'dsh-mnemon', JSON.stringify(remote.payload.plan.missingPackages))
check('finds the restorable row', remote.payload.plan.restorableRows.length === 1 && remote.payload.plan.restorableRows[0] === 'ui-theme', JSON.stringify(remote.payload.plan.restorableRows))
check('lists the row absent here', remote.payload.plan.unavailableRows[0] === 'not-installed-row', JSON.stringify(remote.payload.plan.unavailableRows))
check('sees the patch backup', remote.payload.hasPatchFile === true)

// --- read path following a truncated file --------------------------------------
calls.length = 0
respond = (url) => {
  if (url === 'https://gist.githubusercontent.com/raw/abc') {
    return { status: 200, text: JSON.stringify(manifest) }
  }
  if (url.endsWith('/gists/newgist123')) {
    return {
      status: 200,
      body: {
        files: {
          'dsh-profile-sync.json': { content: '', truncated: true, raw_url: 'https://gist.githubusercontent.com/raw/abc' },
        },
      },
    }
  }
  return { status: 404, body: { message: 'unexpected' } }
}
const truncatedRead = await exchange('POST', '/dsh-gist-sync/remote', {})
check('follows raw_url when truncated', truncatedRead.status === 200 && truncatedRead.payload.plan.device === 'OtherBox', JSON.stringify(truncatedRead.payload).slice(0, 200))

// --- a gist without our manifest ------------------------------------------------
respond = (url) => {
  if (url.endsWith('/gists/newgist123')) return { status: 200, body: { files: { 'other.txt': { content: 'hi', truncated: false } } } }
  return { status: 404, body: { message: 'unexpected' } }
}
const foreign = await exchange('POST', '/dsh-gist-sync/remote', {})
check('rejects a gist without the manifest', foreign.status === 502 && /dsh-profile-sync\.json/.test(foreign.payload.error), JSON.stringify(foreign.payload))

// --- network failure -------------------------------------------------------------
globalThis.fetch = async () => { throw new Error('getaddrinfo ENOTFOUND api.github.com') }
const offline = await exchange('POST', '/dsh-gist-sync/upload', {})
check('reports an unreachable GitHub', offline.status === 502 && /无法连接 GitHub/.test(offline.payload.error), JSON.stringify(offline.payload))

await rm(home, { recursive: true, force: true })
await rm(profile, { recursive: true, force: true })

console.log(failures.length === 0 ? '\nALL TRANSPORT CHECKS PASSED' : `\n${failures.length} CHECK(S) FAILED`)
if (failures.length > 0) process.exitCode = 1
