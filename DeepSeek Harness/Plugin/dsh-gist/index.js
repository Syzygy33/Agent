/**
 * Host half of the "dsh-gist-sync" bundle.
 *
 * Owns three things:
 * 1. The gist credentials and this plugin's own settings file (outside the profile patch,
 *    because a sync tool must not edit the very file it synchronizes as configuration).
 * 2. Snapshot building: the profile's dependencies, its selected bundles, every explicit
 *    per-row configuration override, and the raw `cordis.patch.yml` text as a backup.
 * 3. The GitHub Gist transport plus restore, which re-applies configuration through the
 *    Host's own `configEditor` and installs missing packages through `pluginManager`
 *    instead of hand-editing profile files.
 *
 * The browser half only calls the same-origin routes registered here.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir, hostname, platform } from 'node:os'
import { dirname, join } from 'node:path'

/** Services this plugin needs to serve the browser half. */
export const inject = ['webServer']

const ROUTE_BASE = '/dsh-gist-sync'
const PACKAGE_NAME = 'dsh-gist-sync'
const SETTINGS_DIRNAME = 'gist-sync'
const SETTINGS_FILENAME = 'settings.json'
const TOKEN_KEY = 'dsh-gist-sync/gist-token'
const TOKEN_ENV_REF = 'DSH_GIST_SYNC_TOKEN'
const MANIFEST_FILE = 'dsh-profile-sync.json'
const PATCH_FILE = 'cordis.patch.yml'
const README_FILE = 'README.md'
const SCHEMA = 'dsh-gist-sync/v1'
const MAX_BODY_BYTES = 512 * 1024
const API_BASE = 'https://api.github.com'
const REQUEST_TIMEOUT_MS = 30_000
/** Bounds on the automatic upload loop so a stuck timer cannot pile up requests. */
const AUTO_TICK_MS = 60_000

const DEFAULT_SETTINGS = Object.freeze({
  gistId: '',
  /** Also publish the raw `cordis.patch.yml` text beside the machine-readable manifest. */
  includePatchFile: true,
  /** Restore defaults applied by the page. */
  restoreRows: true,
  restoreEnabled: true,
  restorePackages: false,
  /** Automatic upload, off until the user turns it on. */
  autoUpload: false,
  autoUploadHours: 24,
  lastUploadAt: null,
  lastUploadStatus: null,
  lastRestoreAt: null,
  deviceName: '',
})

// ---------------------------------------------------------------------------
// Locations
// ---------------------------------------------------------------------------

function harnessHome(ctx) {
  const resolve = ctx?.get?.('dshHomePath')
  if (typeof resolve === 'function') {
    try {
      const value = resolve()
      if (typeof value === 'string' && value !== '') return value
    } catch {
      // Fall through to the environment.
    }
  }
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv !== '') return fromEnv
  return join(homedir(), '.dsh')
}

function settingsPath(ctx) {
  return join(harnessHome(ctx), SETTINGS_DIRNAME, SETTINGS_FILENAME)
}

/**
 * The active profile directory.
 *
 * `profileContext` is the launcher-owned fact; the environment pair is the fallback for a
 * Host booted without a profile, where `DSH_PROFILE_DIR` still names the mounting profile.
 */
function profileDir(ctx) {
  const context = ctx?.get?.('profileContext')
  if (context && typeof context.dir === 'string' && context.dir !== '') return context.dir
  const fromEnv = process.env.DSH_PROFILE_DIR
  if (typeof fromEnv === 'string' && fromEnv !== '') return fromEnv
  const name = process.env.DSH_PROFILE
  if (typeof name === 'string' && name !== '') return join(harnessHome(ctx), 'profiles', name)
  return undefined
}

function profileName(ctx) {
  const context = ctx?.get?.('profileContext')
  if (context && typeof context.name === 'string' && context.name !== '') return context.name
  return process.env.DSH_PROFILE ?? ''
}

// ---------------------------------------------------------------------------
// Settings and token storage
// ---------------------------------------------------------------------------

async function readSettings(ctx) {
  const target = settingsPath(ctx)
  try {
    const text = await readFile(target, 'utf8')
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SETTINGS }
    return { ...DEFAULT_SETTINGS, ...parsed }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

async function writeSettings(ctx, next) {
  const target = settingsPath(ctx)
  await mkdir(dirname(target), { recursive: true, mode: 0o700 })
  const scratch = `${target}.${process.pid}.${Date.now()}.tmp`
  await writeFile(scratch, `${JSON.stringify(next, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  await rename(scratch, target)
  return next
}

function credentialService(ctx) {
  const service = ctx?.get?.('credentials')
  if (!service) return undefined
  if (typeof service.modifyRecord !== 'function' || typeof service.readRecord !== 'function') return undefined
  return service
}

/** @returns {Promise<string>} the stored token, or an empty string. */
async function readToken(ctx) {
  const service = credentialService(ctx)
  if (service) {
    try {
      const record = await service.readRecord(TOKEN_KEY)
      if (record && record.kind === 'api-key' && typeof record.key === 'string') return record.key
    } catch {
      // Fall through to the environment.
    }
  }
  const fromEnv = process.env[TOKEN_ENV_REF]
  return typeof fromEnv === 'string' ? fromEnv.trim() : ''
}

/** @returns {Promise<boolean>} whether the write is now durable. */
async function writeToken(ctx, value) {
  const service = credentialService(ctx)
  if (!service) return false
  const trimmed = String(value ?? '').trim()
  if (trimmed === '') {
    // `modifyRecord` returning undefined leaves the entry untouched, so removal is explicit.
    if (typeof service.deleteRecord === 'function') await service.deleteRecord(TOKEN_KEY)
    return true
  }
  await service.modifyRecord(TOKEN_KEY, async () => ({ kind: 'api-key', key: trimmed }))
  return true
}

/**
 * Mask a token for display: the first few characters, then solid dots, then the last few.
 *
 * The dots are U+25CF BLACK CIRCLE rather than a font's ellipsis character, so the masked
 * middle always reads as a fixed-width redaction instead of a typographic "…" that looks
 * like the value was simply shortened.
 */
function maskToken(token) {
  if (!token) return ''
  const dots = '\u25CF'
  if (token.length <= 8) return dots.repeat(8)
  const head = token.slice(0, 6)
  const tail = token.slice(-4)
  const hidden = Math.max(4, Math.min(12, token.length - head.length - tail.length))
  return `${head}${dots.repeat(hidden)}${tail}`
}

// ---------------------------------------------------------------------------
// GitHub transport
// ---------------------------------------------------------------------------

class GistError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'GistError'
    this.status = status
  }
}

let proxyAgentPromise

/**
 * Node's fetch ignores `HTTPS_PROXY` unless the launcher opted in, so a machine behind a
 * proxy needs an explicit dispatcher. undici ships with the runtime; when it is absent the
 * direct attempt is the only one available.
 */
async function proxyDispatcher() {
  if (proxyAgentPromise === undefined) {
    proxyAgentPromise = (async () => {
      const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy ?? process.env.HTTP_PROXY ?? process.env.http_proxy
      if (typeof proxy !== 'string' || proxy.trim() === '') return null
      try {
        const { ProxyAgent } = await import('undici')
        return new ProxyAgent(proxy.trim())
      } catch {
        return null
      }
    })()
  }
  return proxyAgentPromise
}

async function githubRequest(path, { method = 'GET', token, body } = {}) {
  const headers = {
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': `${PACKAGE_NAME}/1.0.0`,
  }
  if (token) headers.authorization = `Bearer ${token}`
  if (body !== undefined) headers['content-type'] = 'application/json'

  const attempt = async (dispatcher) => {
    const init = {
      method,
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ...(dispatcher ? { dispatcher } : {}),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }
    return await fetch(`${API_BASE}${path}`, init)
  }

  let response
  try {
    response = await attempt(undefined)
  } catch (directError) {
    const dispatcher = await proxyDispatcher()
    if (!dispatcher) {
      throw new GistError(`无法连接 GitHub：${directError?.message ?? String(directError)}`, 0)
    }
    try {
      response = await attempt(dispatcher)
    } catch (proxyError) {
      throw new GistError(`无法连接 GitHub：${proxyError?.message ?? String(proxyError)}`, 0)
    }
  }

  const text = await response.text()
  let payload = null
  if (text !== '') {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = null
    }
  }
  if (!response.ok) {
    const detail = payload?.message ?? text.slice(0, 200)
    const hint = response.status === 401 ? '（token 无效或已过期）' : response.status === 404 ? '（gist 不存在或 token 无权访问）' : ''
    throw new GistError(`GitHub ${response.status}：${detail}${hint}`, response.status)
  }
  return payload
}

async function createGist(token, files, description) {
  const payload = await githubRequest('/gists', {
    method: 'POST',
    token,
    body: {
      description,
      public: false,
      files: Object.fromEntries(Object.entries(files).map(([name, content]) => [name, { content }])),
    },
  })
  return { id: payload?.id ?? '', url: payload?.html_url ?? '' }
}

async function updateGist(token, gistId, files, description) {
  const payload = await githubRequest(`/gists/${encodeURIComponent(gistId)}`, {
    method: 'PATCH',
    token,
    body: {
      description,
      files: Object.fromEntries(Object.entries(files).map(([name, content]) => [name, { content }])),
    },
  })
  return { id: payload?.id ?? gistId, url: payload?.html_url ?? '' }
}

/** Read one file's text, following `raw_url` when GitHub truncates the inline content. */
async function gistFileText(token, file) {
  if (!file) return ''
  if (file.truncated === true && typeof file.raw_url === 'string' && file.raw_url !== '') {
    const response = await fetch(file.raw_url, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!response.ok) throw new GistError(`读取 gist 文件失败：HTTP ${response.status}`, response.status)
    return await response.text()
  }
  return typeof file.content === 'string' ? file.content : ''
}

async function readGist(token, gistId) {
  const payload = await githubRequest(`/gists/${encodeURIComponent(gistId)}`, { token })
  const files = payload?.files ?? {}
  const manifestText = await gistFileText(token, files[MANIFEST_FILE])
  if (manifestText === '') {
    throw new GistError(`这个 gist 里没有 ${MANIFEST_FILE}，不是本插件写入的备份。`, 0)
  }
  let manifest
  try {
    manifest = JSON.parse(manifestText)
  } catch (error) {
    throw new GistError(`${MANIFEST_FILE} 不是有效 JSON：${error?.message ?? String(error)}`, 0)
  }
  const patchText = files[PATCH_FILE] ? await gistFileText(token, files[PATCH_FILE]) : ''
  return {
    manifest,
    patchText,
    description: typeof payload?.description === 'string' ? payload.description : '',
    updatedAt: typeof payload?.updated_at === 'string' ? payload.updated_at : null,
    htmlUrl: typeof payload?.html_url === 'string' ? payload.html_url : '',
  }
}

// ---------------------------------------------------------------------------
// Snapshot
// ---------------------------------------------------------------------------

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

/** Rows the profile explicitly overrides, read through the sanctioned editor. */
function rowsFromEditor(editor) {
  if (!editor || typeof editor.configuration !== 'function') return []
  const rows = []
  for (const item of editor.configuration()) {
    const id = item?.entry?.options?.id
    if (typeof id !== 'string' || id === '') continue
    const override = item.override
    const hasOverride = override && typeof override === 'object' && Object.keys(override).length > 0
    if (!hasOverride) continue
    const name = item?.entry?.options?.name
    rows.push({
      id,
      name: typeof name === 'string' ? name : undefined,
      config: override,
    })
  }
  rows.sort((left, right) => left.id.localeCompare(right.id))
  return rows
}

/**
 * Load a YAML parser for the patch fallback.
 *
 * `yaml` ships with the profile's dependency tree, not with this package, so a plain
 * `import('yaml')` only resolves once the bundle is installed into a profile. Resolving
 * through the profile directory first makes the fallback work in both places.
 */
async function loadYaml(profileDirectory) {
  if (profileDirectory !== undefined) {
    try {
      const { createRequire } = await import('node:module')
      const require = createRequire(join(profileDirectory, 'package.json'))
      return require('yaml')
    } catch {
      // Fall through to the plain specifier.
    }
  }
  try {
    return await import('yaml')
  } catch {
    return undefined
  }
}

/**
 * Fallback row extraction when the Host has no `configEditor` mounted.
 *
 * `yaml` refuses unknown tags and a real user patch may carry `!!js` expressions, so a
 * parse failure reports "no rows" and the caller marks the source unavailable rather than
 * silently uploading an empty row list as if the profile had none.
 */
function rowsFromPatchText(text, yaml) {
  if (typeof text !== 'string' || text.trim() === '' || !yaml) return []
  try {
    const rows = yaml.parse(text, { logLevel: 'silent' })
    if (!Array.isArray(rows)) return []
    return rows
      .filter((row) => row && typeof row === 'object' && typeof row.id === 'string')
      .filter((row) => row.config && typeof row.config === 'object' && Object.keys(row.config).length > 0)
      .map((row) => ({ id: row.id, name: typeof row.name === 'string' ? row.name : undefined, config: row.config }))
  } catch {
    return []
  }
}

/** `listPlugins()` is async on the Host service; a missing manager yields no rows. */
async function pluginStates(manager) {
  if (!manager || typeof manager.listPlugins !== 'function') return []
  let list
  try {
    list = await manager.listPlugins()
  } catch {
    return []
  }
  if (!Array.isArray(list)) return []
  return list.map((info) => ({
    moduleName: typeof info?.moduleName === 'string' ? info.moduleName : '',
    enabled: info?.enabled !== false,
  }))
}

/**
 * Local rows with their provenance.
 *
 * The `configEditor` is authoritative because it composes layers and evaluates `!!js`.
 * Without it the patch file is parsed directly, which is close enough for planning but is
 * reported as `patch` so the page never implies the authoritative read happened.
 */
async function readLocalRows(ctx, dir, patchText) {
  const editor = ctx?.get?.('configEditor')
  if (editor !== undefined) {
    return { rows: rowsFromEditor(editor), source: 'configEditor' }
  }
  const yaml = await loadYaml(dir)
  return { rows: rowsFromPatchText(patchText, yaml), source: yaml ? 'patch' : 'unavailable' }
}

async function buildSnapshot(ctx, settings) {
  const dir = profileDir(ctx)
  if (dir === undefined) {
    throw new GistError('当前 Host 不在 profile 下运行，读不到插件清单。', 0)
  }
  const pkg = await readJson(join(dir, 'package.json'))
  if (pkg === null) {
    throw new GistError(`读不到 profile 的 package.json：${join(dir, 'package.json')}`, 0)
  }
  let patchText = ''
  try {
    patchText = await readFile(join(dir, PATCH_FILE), 'utf8')
  } catch {
    patchText = ''
  }

  const { rows, source: rowsSource } = await readLocalRows(ctx, dir, patchText)

  const manager = ctx?.get?.('pluginManager')
  const dependencies = pkg.dependencies && typeof pkg.dependencies === 'object' ? { ...pkg.dependencies } : {}
  const bundles = Array.isArray(pkg?.dsh?.profile?.bundles) ? [...pkg.dsh.profile.bundles] : []
  const plugins = await pluginStates(manager)

  const manifest = {
    schema: SCHEMA,
    createdAt: new Date().toISOString(),
    device: settings.deviceName || hostname(),
    hostname: hostname(),
    platform: platform(),
    profile: profileName(ctx),
    dshVersion: process.env.DSH_VERSION ?? null,
    rowsSource,
    counts: {
      packages: Object.keys(dependencies).length,
      bundles: bundles.length,
      rows: rows.length,
      plugins: plugins.length,
    },
    dependencies,
    bundles,
    plugins,
    rows,
  }
  return { manifest, patchText, profileDir: dir }
}

function snapshotFiles(snapshot, settings) {
  const files = {
    [MANIFEST_FILE]: `${JSON.stringify(snapshot.manifest, null, 2)}\n`,
  }
  if (settings.includePatchFile && snapshot.patchText !== '') {
    files[PATCH_FILE] = snapshot.patchText
  }
  files[README_FILE] = gistReadme(snapshot.manifest)
  return files
}

function gistReadme(manifest) {
  const counts = manifest.counts ?? {}
  return [
    '# DSH 配置备份',
    '',
    `由 dsh-gist-sync 写入，最后更新：${manifest.createdAt ?? '未知'}`,
    '',
    `- 设备：${manifest.device ?? '未知'}`,
    `- profile：${manifest.profile || '未知'}`,
    `- 依赖包：${counts.packages ?? 0}`,
    `- 已选 bundle：${counts.bundles ?? 0}`,
    `- 有配置覆盖的插件行：${counts.rows ?? 0}`,
    '',
    '## 文件',
    '',
    `- \`${MANIFEST_FILE}\`：机器可读的清单，安装 dsh-gist-sync 后可一键还原。`,
    `- \`${PATCH_FILE}\`：profile 的 \`cordis.patch.yml\` 原始备份，仅用于人工比对或整体恢复。`,
    '',
    '> 这个 gist 里没有凭据。API key 等机密由 DSH 的凭据存储单独保管，不会随本备份上传。',
    '',
  ].join('\n')
}

// ---------------------------------------------------------------------------
// Restore
// ---------------------------------------------------------------------------

function specFor(name, spec) {
  const value = typeof spec === 'string' ? spec.trim() : ''
  if (value === '') return name
  // A bare or ranged version belongs to the package; anything else is a complete spec
  // (a tarball URL, a git address, or a local path) and is installed as written.
  if (/^[\^~]?\d/.test(value)) return `${name}@${value}`
  return value
}

/**
 * Compare a remote manifest with the local profile without changing anything.
 * @returns a plan the page shows before the user commits to it.
 */
async function planRestore(ctx, manifest) {
  const dir = profileDir(ctx)
  if (dir === undefined) throw new GistError('当前 Host 不在 profile 下运行，无法还原。', 0)
  const pkg = await readJson(join(dir, 'package.json')) ?? {}
  const localDeps = pkg.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {}
  const remoteDeps = manifest.dependencies && typeof manifest.dependencies === 'object' ? manifest.dependencies : {}

  const missingPackages = []
  const outdatedPackages = []
  for (const [name, spec] of Object.entries(remoteDeps)) {
    if (!Object.hasOwn(localDeps, name)) missingPackages.push({ name, spec: String(spec) })
    else if (String(localDeps[name]) !== String(spec)) outdatedPackages.push({ name, local: String(localDeps[name]), remote: String(spec) })
  }

  let patchText = ''
  try {
    patchText = await readFile(join(dir, PATCH_FILE), 'utf8')
  } catch {
    patchText = ''
  }
  const { rows: localRows, source: rowsSource } = await readLocalRows(ctx, dir, patchText)
  const localRowIds = new Set(localRows.map((row) => row.id))
  const rows = Array.isArray(manifest.rows) ? manifest.rows : []
  const restorableRows = rows.filter((row) => localRowIds.has(row.id)).map((row) => row.id)
  const unavailableRows = rows.filter((row) => !localRowIds.has(row.id)).map((row) => row.id)

  const manager = ctx?.get?.('pluginManager')
  const localPlugins = await pluginStates(manager)
  const localByName = new Map(localPlugins.map((item) => [item.moduleName, item.enabled]))
  const remotePlugins = Array.isArray(manifest.plugins) ? manifest.plugins : []
  const enablementChanges = remotePlugins
    .filter((item) => typeof item?.moduleName === 'string' && localByName.has(item.moduleName) && localByName.get(item.moduleName) !== item.enabled)
    .map((item) => ({ moduleName: item.moduleName, enabled: item.enabled }))

  return {
    device: manifest.device ?? '',
    createdAt: manifest.createdAt ?? null,
    profile: manifest.profile ?? '',
    counts: manifest.counts ?? {},
    missingPackages,
    outdatedPackages,
    restorableRows,
    unavailableRows,
    enablementChanges,
    rowsSource,
    hasPatchFile: typeof manifest.hasPatchFile === 'boolean' ? manifest.hasPatchFile : undefined,
  }
}

async function applyRestore(ctx, manifest, options) {
  const result = {
    rowsApplied: [],
    rowsFailed: [],
    pluginsEnabled: [],
    pluginsFailed: [],
    installed: [],
    installFailed: [],
    restartRequired: false,
  }
  const editor = ctx?.get?.('configEditor')
  const manager = ctx?.get?.('pluginManager')

  if (options.packages === true) {
    const dir = profileDir(ctx)
    const pkg = dir === undefined ? null : await readJson(join(dir, 'package.json'))
    const localDeps = pkg?.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {}
    const remoteDeps = manifest.dependencies && typeof manifest.dependencies === 'object' ? manifest.dependencies : {}
    const bundles = new Set(Array.isArray(manifest.bundles) ? manifest.bundles : [])
    for (const [name, spec] of Object.entries(remoteDeps)) {
      if (Object.hasOwn(localDeps, name)) continue
      if (!manager || typeof manager.installBundle !== 'function') {
        result.installFailed.push({ name, reason: '当前 Host 没有 pluginManager，无法安装。' })
        continue
      }
      try {
        const change = await manager.installBundle(specFor(name, spec), { enabled: bundles.has(name) })
        if (change?.application === 'failed' || change?.application === 'cancelled') {
          result.installFailed.push({ name, reason: change?.error?.code ?? change?.application })
        } else {
          result.installed.push({ name, spec: specFor(name, spec), application: change?.application ?? 'unknown' })
          if (change?.application === 'restart-required') result.restartRequired = true
        }
      } catch (error) {
        result.installFailed.push({ name, reason: error?.message ?? String(error) })
      }
    }
  }

  if (options.rows !== false && editor && typeof editor.edit === 'function') {
    const entries = typeof editor.entries === 'function' ? editor.entries() : []
    const byId = new Map()
    for (const entry of entries) {
      const id = entry?.options?.id
      if (typeof id === 'string' && !byId.has(id)) byId.set(id, entry)
    }
    for (const row of Array.isArray(manifest.rows) ? manifest.rows : []) {
      const entry = byId.get(row.id)
      if (entry === undefined) {
        result.rowsFailed.push({ id: row.id, reason: '当前 profile 没有这一行，先安装对应插件。' })
        continue
      }
      try {
        const config = row.config && typeof row.config === 'object' ? row.config : {}
        await editor.edit(entry, () => config)
        result.rowsApplied.push(row.id)
      } catch (error) {
        result.rowsFailed.push({ id: row.id, reason: error?.message ?? String(error) })
      }
    }
  }

  if (options.enabled === true && manager && typeof manager.setPluginEnabled === 'function') {
    const localPlugins = typeof manager.listPlugins === 'function' ? await manager.listPlugins() : []
    const byModule = new Map()
    for (const info of Array.isArray(localPlugins) ? localPlugins : []) {
      const name = info?.moduleName
      if (typeof name === 'string' && info?.entryId !== undefined && !byModule.has(name)) byModule.set(name, info)
    }
    for (const item of Array.isArray(manifest.plugins) ? manifest.plugins : []) {
      const local = byModule.get(item.moduleName)
      if (local === undefined) continue
      const desired = item.enabled !== false
      // Only touch a plugin whose state actually differs; a redundant write would remount
      // the plugin for nothing.
      if (local.enabled === desired) continue
      try {
        const change = await manager.setPluginEnabled(local.entryId, desired)
        if (change?.application === 'failed') {
          result.pluginsFailed.push({ moduleName: item.moduleName, reason: change?.error?.code ?? 'failed' })
        } else {
          result.pluginsEnabled.push({ moduleName: item.moduleName, enabled: desired })
          if (change?.application === 'restart-required') result.restartRequired = true
        }
      } catch (error) {
        result.pluginsFailed.push({ moduleName: item.moduleName, reason: error?.message ?? String(error) })
      }
    }
  }

  return result
}

// ---------------------------------------------------------------------------
// Connectivity test
// ---------------------------------------------------------------------------

/** Where the token in play came from, so the page can explain a missing one. */
function tokenSource(ctx) {
  if (credentialService(ctx) !== undefined) return 'credential'
  return process.env[TOKEN_ENV_REF] ? 'environment' : 'none'
}

/**
 * Check the three things that can independently be wrong, in the order a person needs to
 * fix them: whether GitHub is reachable, whether the token authenticates, and whether the
 * configured gist is readable with that token.
 *
 * Each step reports its own outcome instead of failing the whole check, because "token is
 * fine but the gist id is wrong" needs a different fix from "no network".
 */
/**
 * Check the three things that can independently be wrong, in the order a person needs to
 * fix them: whether GitHub is reachable, whether the token authenticates, and whether the
 * configured gist is readable with that token.
 *
 * Each step reports its own outcome instead of failing the whole check, because "token is
 * fine but the gist id is wrong" needs a different fix from "no network".
 *
 * @param options.draftToken a token typed into the field but not saved yet. It is used for
 *   this check only and never persisted, so a person can verify a token before committing
 *   it — and can see that a wrong one is wrong without overwriting a working one.
 */
async function testConnection(ctx, options = {}) {
  const settings = await readSettings(ctx)
  const draft = typeof options.draftToken === 'string' ? options.draftToken.trim() : ''
  const savedToken = await readToken(ctx)
  const token = draft !== '' ? draft : savedToken
  const source = draft !== '' ? 'draft' : tokenSource(ctx)
  const steps = []

  // 1. Reachability and token validity in one call: `/user` answers 401 for a bad token,
  //    and any transport failure is reported before authentication is even attempted.
  if (token === '') {
    steps.push({ id: 'token', status: 'missing', detail: '还没有 GitHub token：先填一个，或保存后再测试。' })
    return { ok: false, steps, gistId: settings.gistId, tokenSource: 'none' }
  }

  let user
  const startedAt = Date.now()
  try {
    user = await githubRequest('/user', { token })
  } catch (error) {
    const status = error instanceof GistError ? error.status : 0
    if (status === 0) {
      steps.push({ id: 'network', status: 'failed', detail: error?.message ?? String(error) })
    } else if (status === 401) {
      steps.push({ id: 'token', status: 'invalid', detail: 'token 无效或已过期。' })
    } else {
      steps.push({ id: 'token', status: 'failed', detail: error?.message ?? String(error) })
    }
    return { ok: false, steps, gistId: settings.gistId, tokenSource: source }
  }
  const latencyMs = Date.now() - startedAt
  steps.push({
    id: 'network',
    status: 'ok',
    detail: `已连接 GitHub（${latencyMs} ms）。`,
    latencyMs,
  })
  steps.push({
    id: 'token',
    status: 'ok',
    detail: `token 有效，登录为 ${user?.login ?? '未知用户'}。`,
    login: typeof user?.login === 'string' ? user.login : undefined,
  })

  // 2. The gist itself. Without an id there is nothing to check yet, which is not a failure.
  if (settings.gistId === '') {
    steps.push({ id: 'gist', status: 'skipped', detail: '还没有填写 gist id；第一次上传时会自动新建。' })
    return { ok: true, steps, gistId: '', tokenSource: source }
  }

  try {
    const gist = await githubRequest(`/gists/${encodeURIComponent(settings.gistId)}`, { token })
    const files = gist?.files && typeof gist.files === 'object' ? Object.keys(gist.files) : []
    const hasManifest = files.includes(MANIFEST_FILE)
    steps.push({
      id: 'gist',
      status: 'ok',
      detail: hasManifest
        ? `gist 可读写，已含本插件备份（${files.length} 个文件）。`
        : `gist 可读写，但还没有本插件的备份（${files.length} 个文件）。`,
      files,
      hasManifest,
      url: typeof gist?.html_url === 'string' ? gist.html_url : '',
      updatedAt: typeof gist?.updated_at === 'string' ? gist.updated_at : null,
    })
    return { ok: true, steps, gistId: settings.gistId, tokenSource: source }
  } catch (error) {
    const status = error instanceof GistError ? error.status : 0
    const detail =
      status === 404
        ? '这个 gist id 不存在，或 token 无权访问它（gist 权限）。'
        : status === 403
          ? 'token 权限不足：需要 gist 范围。'
          : error?.message ?? String(error)
    steps.push({ id: 'gist', status: 'failed', detail })
    return { ok: false, steps, gistId: settings.gistId, tokenSource: source }
  }
}

// ---------------------------------------------------------------------------
// Automatic upload
// ---------------------------------------------------------------------------

function autoUploadDue(settings, now = Date.now()) {
  if (settings.autoUpload !== true) return false
  const hours = Number(settings.autoUploadHours)
  if (!Number.isFinite(hours) || hours <= 0) return false
  const last = typeof settings.lastUploadAt === 'string' ? Date.parse(settings.lastUploadAt) : Number.NaN
  if (!Number.isFinite(last)) return true
  return now - last >= hours * 3_600_000
}

async function uploadSnapshot(ctx) {
  const settings = await readSettings(ctx)
  const token = await readToken(ctx)
  if (token === '') throw new HttpError(400, '还没有保存 GitHub token。')
  const snapshot = await buildSnapshot(ctx, settings)
  const files = snapshotFiles(snapshot, settings)
  const description = `DSH 配置备份 · ${snapshot.manifest.device} · ${snapshot.manifest.profile || 'profile'}`
  const written = settings.gistId !== ''
    ? await updateGist(token, settings.gistId, files, description)
    : await createGist(token, files, description)
  const bytes = Object.values(files).reduce((sum, text) => sum + Buffer.byteLength(text, 'utf8'), 0)
  const next = await writeSettings(ctx, {
    ...settings,
    gistId: written.id || settings.gistId,
    lastUploadAt: new Date().toISOString(),
    lastUploadStatus: 'ok',
  })
  return { ...written, bytes, manifest: snapshot.manifest, settings: next }
}

// ---------------------------------------------------------------------------
// HTTP plumbing
// ---------------------------------------------------------------------------

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function isLoopback(address) {
  if (typeof address !== 'string' || address === '') return false
  const plain = address.startsWith('::ffff:') ? address.slice('::ffff:'.length) : address
  return plain === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(plain)
}

/** Same-origin loopback fence, mirroring the Host's own route policy. */
function refused(req, peer) {
  if (peer !== undefined) {
    if (peer === null || typeof peer !== 'object') return 403
    return peer.principal?.kind === 'owner' ? undefined : 403
  }
  if (!isLoopback(req.socket?.remoteAddress)) return 403
  const host = req.headers.host
  if (typeof host !== 'string' || host === '' || /[@/?#\\\s]/.test(host)) return 403
  const site = req.headers['sec-fetch-site']
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return 403
  const origin = req.headers.origin
  if (typeof origin !== 'string') return undefined
  try {
    return new URL(origin).host === host ? undefined : 403
  } catch {
    return 403
  }
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload))
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.byteLength),
    'cache-control': 'no-store',
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let settled = false
    req.on('data', (chunk) => {
      if (settled) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        settled = true
        reject(new HttpError(413, '请求体过大。'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      settled = true
      const text = Buffer.concat(chunks).toString('utf8')
      if (text.trim() === '') {
        resolve({})
        return
      }
      try {
        const parsed = JSON.parse(text)
        resolve(parsed && typeof parsed === 'object' ? parsed : {})
      } catch (error) {
        reject(new HttpError(400, `请求体不是有效 JSON：${error?.message ?? String(error)}`))
      }
    })
    req.on('error', (error) => {
      if (settled) return
      settled = true
      reject(error)
    })
  })
}

function statusPayload(ctx, settings, token) {
  const dir = profileDir(ctx)
  return {
    ok: true,
    configured: token !== '' && settings.gistId !== '',
    hasToken: token !== '',
    maskedToken: maskToken(token),
    gistId: settings.gistId,
    gistUrl: settings.gistId === '' ? '' : `https://gist.github.com/${settings.gistId}`,
    deviceName: settings.deviceName || hostname(),
    profile: profileName(ctx),
    profileDir: dir ?? '',
    includePatchFile: settings.includePatchFile !== false,
    autoUpload: settings.autoUpload === true,
    autoUploadHours: Number(settings.autoUploadHours) || 24,
    lastUploadAt: settings.lastUploadAt ?? null,
    lastUploadStatus: settings.lastUploadStatus ?? null,
    lastRestoreAt: settings.lastRestoreAt ?? null,
    defaults: {
      rows: settings.restoreRows !== false,
      enabled: settings.restoreEnabled !== false,
      packages: settings.restorePackages === true,
    },
    capabilities: {
      configEditor: ctx?.get?.('configEditor') !== undefined,
      pluginManager: ctx?.get?.('pluginManager') !== undefined,
      credentials: credentialService(ctx) !== undefined,
    },
  }
}

async function handle(ctx, action, body) {
  switch (action) {
    case 'status': {
      const settings = await readSettings(ctx)
      return statusPayload(ctx, settings, await readToken(ctx))
    }
    case 'saveSettings': {
      const current = await readSettings(ctx)
      const next = { ...current }
      if (typeof body.gistId === 'string') next.gistId = body.gistId.trim()
      if (typeof body.includePatchFile === 'boolean') next.includePatchFile = body.includePatchFile
      if (typeof body.autoUpload === 'boolean') next.autoUpload = body.autoUpload
      if (body.autoUploadHours !== undefined) {
        const hours = Number(body.autoUploadHours)
        next.autoUploadHours = Number.isFinite(hours) && hours >= 1 && hours <= 24 * 30 ? Math.round(hours) : 24
      }
      if (typeof body.restoreRows === 'boolean') next.restoreRows = body.restoreRows
      if (typeof body.restoreEnabled === 'boolean') next.restoreEnabled = body.restoreEnabled
      if (typeof body.restorePackages === 'boolean') next.restorePackages = body.restorePackages
      if (typeof body.deviceName === 'string' && body.deviceName.trim() !== '') next.deviceName = body.deviceName.trim()
      if (typeof body.token === 'string' && body.token.trim() !== '') {
        const saved = await writeToken(ctx, body.token)
        if (!saved) throw new HttpError(500, '当前 Host 没有可写的凭据存储，token 无法保存。')
      }
      if (body.clearToken === true) await writeToken(ctx, '')
      const written = await writeSettings(ctx, next)
      return statusPayload(ctx, written, await readToken(ctx))
    }
    case 'preview': {
      const settings = await readSettings(ctx)
      const snapshot = await buildSnapshot(ctx, settings)
      const files = snapshotFiles(snapshot, settings)
      return {
        ok: true,
        counts: snapshot.manifest.counts,
        rowsSource: snapshot.manifest.rowsSource,
        files: Object.keys(files).map((name) => ({ name, bytes: Buffer.byteLength(files[name], 'utf8') })),
        rows: snapshot.manifest.rows.map((row) => row.id),
        packages: Object.keys(snapshot.manifest.dependencies).length,
        bundles: snapshot.manifest.bundles.length,
      }
    }
    case 'test': {
      // A draft token is accepted here and only here: the check never persists it, so a
      // person can validate a token before saving and cannot overwrite a good one by mistake.
      const result = await testConnection(ctx, { draftToken: body.token })
      return { ok: true, ...result }
    }
    case 'upload': {
      const result = await uploadSnapshot(ctx)
      return { ok: true, gistId: result.id, gistUrl: result.url, bytes: result.bytes, manifest: result.manifest }
    }
    case 'remote': {
      const settings = await readSettings(ctx)
      const token = await readToken(ctx)
      if (token === '') throw new HttpError(400, '还没有保存 GitHub token。')
      if (settings.gistId === '') throw new HttpError(400, '还没有填写 gist id。')
      const remote = await readGist(token, settings.gistId)
      const plan = await planRestore(ctx, remote.manifest)
      return {
        ok: true,
        updatedAt: remote.updatedAt,
        description: remote.description,
        htmlUrl: remote.htmlUrl,
        hasPatchFile: remote.patchText !== '',
        plan,
      }
    }
    case 'restore': {
      const settings = await readSettings(ctx)
      const token = await readToken(ctx)
      if (token === '') throw new HttpError(400, '还没有保存 GitHub token。')
      if (settings.gistId === '') throw new HttpError(400, '还没有填写 gist id。')
      const remote = await readGist(token, settings.gistId)
      const result = await applyRestore(ctx, remote.manifest, {
        rows: body.rows !== false,
        enabled: body.enabled === true,
        packages: body.packages === true,
      })
      const next = await writeSettings(ctx, { ...settings, lastRestoreAt: new Date().toISOString() })
      return { ok: true, ...result, lastRestoreAt: next.lastRestoreAt }
    }
    case 'patchBackup': {
      const settings = await readSettings(ctx)
      const token = await readToken(ctx)
      if (token === '') throw new HttpError(400, '还没有保存 GitHub token。')
      if (settings.gistId === '') throw new HttpError(400, '还没有填写 gist id。')
      const remote = await readGist(token, settings.gistId)
      if (remote.patchText === '') throw new HttpError(404, '这个 gist 里没有 cordis.patch.yml 备份。')
      const dir = profileDir(ctx)
      if (dir === undefined) throw new HttpError(400, '当前 Host 不在 profile 下运行。')
      const target = join(dir, PATCH_FILE)
      const backup = `${target}.bak-${Date.now()}`
      try {
        await rename(target, backup)
      } catch {
        // A profile without a patch file has nothing to back up.
      }
      await writeFile(target, remote.patchText, 'utf8')
      return { ok: true, backup, restartRequired: true }
    }
    default:
      throw new HttpError(404, `未知操作：${action}`)
  }
}

function createHandler(ctx) {
  return async (req, res, peer) => {
    const denied = refused(req, peer)
    if (denied !== undefined) {
      sendJson(res, denied, { ok: false, error: denied === 401 ? 'unauthorized' : 'forbidden' })
      return
    }
    const url = new URL(req.url ?? '/', 'http://local')
    const action = url.pathname.slice(ROUTE_BASE.length).replace(/^\//, '')
    if (req.method === 'GET') {
      if (action === 'status' || action === '') {
        try {
          sendJson(res, 200, await handle(ctx, 'status', {}))
        } catch (error) {
          sendJson(res, error instanceof HttpError ? error.status : 500, { ok: false, error: error?.message ?? String(error) })
        }
        return
      }
      sendJson(res, 404, { ok: false, error: 'not_found' })
      return
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { allow: 'GET, POST' })
      res.end()
      return
    }
    try {
      const body = await readBody(req)
      sendJson(res, 200, await handle(ctx, action, body))
    } catch (error) {
      // An explicit HTTP refusal from this plugin keeps its status; anything that came out
      // of the GitHub round trip, including a foreign gist or a dead network, is a 502.
      const status = error instanceof HttpError ? error.status : error instanceof GistError ? 502 : 500
      if (!(error instanceof HttpError) && !(error instanceof GistError)) {
        console.error(`[${PACKAGE_NAME}]`, error)
      }
      if (!res.headersSent) sendJson(res, status, { ok: false, error: error?.message ?? String(error) })
      else res.end()
    }
  }
}

// ---------------------------------------------------------------------------
// Mount
// ---------------------------------------------------------------------------

export function apply(ctx) {
  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'prefix',
      path: ROUTE_BASE,
      handler: createHandler(ctx),
    }),
    `${PACKAGE_NAME}: routes`,
  )

  // Automatic upload: one minute tick, guarded so overlapping uploads cannot stack.
  ctx.effect(() => {
    let running = false
    let disposed = false
    const tick = async () => {
      if (running || disposed) return
      let settings
      try {
        settings = await readSettings(ctx)
      } catch {
        return
      }
      if (!autoUploadDue(settings)) return
      if (settings.gistId === '' && (await readToken(ctx)) === '') return
      running = true
      try {
        await uploadSnapshot(ctx)
      } catch (error) {
        console.warn(`[${PACKAGE_NAME}] automatic upload failed:`, error?.message ?? error)
        try {
          await writeSettings(ctx, { ...(await readSettings(ctx)), lastUploadStatus: `failed: ${error?.message ?? String(error)}` })
        } catch {
          // Reporting the failure must not fail the timer.
        }
      } finally {
        running = false
      }
    }
    const timer = setInterval(() => void tick(), AUTO_TICK_MS)
    if (typeof timer.unref === 'function') timer.unref()
    void tick()
    return () => {
      disposed = true
      clearInterval(timer)
    }
  }, `${PACKAGE_NAME}: automatic upload`)

  ctx.logger?.info?.(`${PACKAGE_NAME}: routes mounted at ${ROUTE_BASE}`)
}
