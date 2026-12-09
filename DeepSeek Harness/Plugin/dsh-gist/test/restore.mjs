/**
 * Restore semantics for dsh-gist-sync against a stub Host that mirrors the real
 * `configEditor` and `pluginManager` contracts. Verifies row write-back, skipping rows
 * that do not exist locally, per-row failure reporting, enablement sync, and that package
 * installation only runs when the user asked for it.
 */
const failures = []
function check(name, condition, detail) {
  if (condition) console.log(`ok   ${name}`)
  else {
    failures.push(`${name}${detail === undefined ? '' : `: ${detail}`}`)
    console.log(`FAIL ${name}${detail === undefined ? '' : `: ${detail}`}`)
  }
}

const { mkdtemp, writeFile, rm } = await import('node:fs/promises')
const { tmpdir } = await import('node:os')
const { join } = await import('node:path')

const home = await mkdtemp(join(tmpdir(), 'gsync-home-'))
const profile = await mkdtemp(join(tmpdir(), 'gsync-profile-'))
process.env.DSH_HOME = home
process.env.DSH_PROFILE_DIR = profile
process.env.DSH_GIST_SYNC_TOKEN = 'ghp_stub'

await writeFile(
  join(profile, 'package.json'),
  JSON.stringify({
    name: 'dsh-profile-test',
    dependencies: { 'dsh-cost-meter': '1.9.106' },
    dsh: { profile: { bundles: ['dsh-cost-meter'] } },
  }),
)
await writeFile(join(profile, 'cordis.patch.yml'), '- id: ui-theme\n  config:\n    preference: light\n')

// --- stub Host services ---------------------------------------------------------
const edits = []
const editor = {
  entries() {
    return [
      { options: { id: 'ui-theme', name: '@deepseek-ai/dsh-client-ui-theme' } },
      { options: { id: 'broken-row', name: 'broken-row' } },
    ]
  },
  configuration() {
    return [
      { entry: { options: { id: 'ui-theme', name: '@deepseek-ai/dsh-client-ui-theme' } }, inherited: {}, override: { preference: 'light' } },
    ]
  },
  async edit(entry, change) {
    const id = entry.options.id
    if (id === 'broken-row') throw new Error('schema validation failed')
    const next = change({ preference: 'light' }, {})
    edits.push({ id, config: next })
  },
}

const enableCalls = []
const manager = {
  async listPlugins() {
    return [
      { entryId: 'include:dsh-cost-meter', moduleName: 'dsh-cost-meter', enabled: true },
      { entryId: 'include:ui-theme', moduleName: '@deepseek-ai/dsh-client-ui-theme', enabled: true },
    ]
  },
  async setPluginEnabled(entryId, enabled) {
    enableCalls.push({ entryId, enabled })
    return { changed: true, application: 'applied', stage: 'enable', target: entryId }
  },
  async installBundle(spec, options) {
    throw new Error(`installBundle must not run: ${spec} ${JSON.stringify(options)}`)
  },
}

const routes = []
const ctx = {
  webServer: { register: (route) => { routes.push(route); return () => {} } },
  get(name) {
    if (name === 'dshHomePath') return () => home
    if (name === 'profileContext') return { dir: profile, name: 'test' }
    if (name === 'configEditor') return editor
    if (name === 'pluginManager') return manager
    return undefined
  },
  effect(callback) { const dispose = callback(); return () => { if (typeof dispose === 'function') dispose() } },
  logger: { info() {}, warn() {} },
}

const manifest = {
  schema: 'dsh-gist-sync/v1',
  createdAt: '2026-12-09T10:00:00.000Z',
  device: 'OtherBox',
  profile: 'desktop',
  counts: { packages: 2, bundles: 2, rows: 3 },
  dependencies: { 'dsh-cost-meter': '1.9.106', 'dsh-mnemon': '0.5.63' },
  bundles: ['dsh-cost-meter', 'dsh-mnemon'],
  plugins: [
    { moduleName: 'dsh-cost-meter', enabled: false },
    { moduleName: '@deepseek-ai/dsh-client-ui-theme', enabled: true },
    { moduleName: 'not-installed-plugin', enabled: true },
  ],
  rows: [
    { id: 'ui-theme', config: { preference: 'dark' } },
    { id: 'broken-row', config: { x: 1 } },
    { id: 'absent-row', config: { y: 2 } },
  ],
}

const gistBody = {
  description: 'DSH 配置备份 · OtherBox',
  updated_at: '2026-12-09T10:00:05Z',
  html_url: 'https://gist.github.com/stub',
  files: {
    'dsh-profile-sync.json': { content: JSON.stringify(manifest), truncated: false },
    'cordis.patch.yml': { content: '- id: ui-theme\n  config:\n    preference: dark\n', truncated: false },
  },
}

globalThis.fetch = async (url) => {
  const target = String(url)
  if (target.endsWith('/gists/stubgist')) return { ok: true, status: 200, text: async () => JSON.stringify(gistBody) }
  return { ok: false, status: 404, text: async () => JSON.stringify({ message: 'unexpected' }) }
}

const module = await import('../index.js')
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

await exchange('POST', '/dsh-gist-sync/saveSettings', { gistId: 'stubgist' })

// --- plan only ---------------------------------------------------------------
const plan = await exchange('POST', '/dsh-gist-sync/remote', {})
check('plans against the stub editor', plan.status === 200 && plan.payload.ok === true, JSON.stringify(plan.payload).slice(0, 160))
check('reads rows through the editor', plan.payload.plan.rowsSource === 'configEditor', plan.payload.plan.rowsSource)
check('marks the existing row restorable', plan.payload.plan.restorableRows.includes('ui-theme'), JSON.stringify(plan.payload.plan.restorableRows))
check('marks absent rows unavailable', plan.payload.plan.unavailableRows.length === 2, JSON.stringify(plan.payload.plan.unavailableRows))
check('finds the missing package', plan.payload.plan.missingPackages[0]?.name === 'dsh-mnemon')
check('finds the enablement change', plan.payload.plan.enablementChanges.some((item) => item.moduleName === 'dsh-cost-meter' && item.enabled === false), JSON.stringify(plan.payload.plan.enablementChanges))
check('planning writes nothing', edits.length === 0 && enableCalls.length === 0)

// --- rows only ---------------------------------------------------------------
const rowsOnly = await exchange('POST', '/dsh-gist-sync/restore', { rows: true, enabled: false, packages: false })
check('restores rows', rowsOnly.status === 200 && rowsOnly.payload.ok === true, JSON.stringify(rowsOnly.payload))
check('writes the remote config verbatim', JSON.stringify(edits) === JSON.stringify([{ id: 'ui-theme', config: { preference: 'dark' } }]), JSON.stringify(edits))
check('reports the failed row', rowsOnly.payload.rowsFailed.some((item) => item.id === 'broken-row'), JSON.stringify(rowsOnly.payload.rowsFailed))
check('reports the absent row', rowsOnly.payload.rowsFailed.some((item) => item.id === 'absent-row'), JSON.stringify(rowsOnly.payload.rowsFailed))
check('skips enablement when not requested', enableCalls.length === 0)
check('does not install packages when not requested', rowsOnly.payload.installed.length === 0)

// --- enablement only ---------------------------------------------------------
edits.length = 0
enableCalls.length = 0
const enabledOnly = await exchange('POST', '/dsh-gist-sync/restore', { rows: false, enabled: true, packages: false })
check('skips row writes when not requested', edits.length === 0, JSON.stringify(edits))
check('syncs only the changed plugin', enableCalls.length === 1 && enableCalls[0].entryId === 'include:dsh-cost-meter' && enableCalls[0].enabled === false, JSON.stringify(enableCalls))
check('reports the synced plugin', enabledOnly.payload.pluginsEnabled.length === 1, JSON.stringify(enabledOnly.payload.pluginsEnabled))
check('ignores a plugin absent here', enabledOnly.payload.pluginsFailed.length === 0, JSON.stringify(enabledOnly.payload.pluginsFailed))

// --- patch overwrite ---------------------------------------------------------
const patch = await exchange('POST', '/dsh-gist-sync/patchBackup', {})
check('overwrites the patch file', patch.status === 200 && patch.payload.ok === true, JSON.stringify(patch.payload))
const { readFile, readdir } = await import('node:fs/promises')
const written = await readFile(join(profile, 'cordis.patch.yml'), 'utf8')
check('writes the remote patch text', written.includes('preference: dark'), written)
const backups = (await readdir(profile)).filter((name) => name.includes('.bak-'))
check('keeps a backup of the previous patch', backups.length === 1, JSON.stringify(await readdir(profile)))
check('flags a restart', patch.payload.restartRequired === true)

await rm(home, { recursive: true, force: true })
await rm(profile, { recursive: true, force: true })

console.log(failures.length === 0 ? '\nALL RESTORE CHECKS PASSED' : `\n${failures.length} CHECK(S) FAILED`)
if (failures.length > 0) process.exitCode = 1
