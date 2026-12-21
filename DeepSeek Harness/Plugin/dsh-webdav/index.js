/**
 * Host half of the "dsh-webdav-sync" bundle.
 *
 * Owns three things:
 * 1. The WebDAV settings and credentials of this plugin (its own settings file, kept
 *    outside the profile patch because a sync tool must not edit the very file it
 *    synchronizes as configuration).
 * 2. Snapshot building: the profile's dependencies, its selected bundles, every row of the
 *    profile patch (complete configuration overrides and inserted rows, including rows
 *    whose plugin is not currently installed), plugin enablement, plugin-owned settings
 *    files kept outside the patch, and the raw `cordis.patch.yml` text as a backup.
 * 3. The WebDAV transport (PROPFIND / GET / PUT) plus restore, which re-applies
 *    configuration through the Host's own `configEditor`, merges rows the editor cannot
 *    address back into `cordis.patch.yml`, restores plugin-owned settings files, and
 *    installs missing packages through `pluginManager` instead of hand-editing profile files.
 *
 * The browser half only calls the same-origin routes registered here.
 */
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { homedir, hostname, platform } from 'node:os'
import { dirname, join } from 'node:path'

/** Services this plugin needs to serve the browser half. */
export const inject = ['webServer']

const ROUTE_BASE = '/dsh-webdav-sync'
const PACKAGE_NAME = 'dsh-webdav-sync'
const SETTINGS_DIRNAME = 'webdav-sync'
const SETTINGS_FILENAME = 'settings.json'
const PASSWORD_KEY = 'dsh-webdav-sync/password'
const PASSWORD_ENV_REF = 'DSH_WEBDAV_SYNC_PASSWORD'
const MANIFEST_FILE = 'dsh-profile-sync.json'
const SETTINGS_FILE = 'dsh-plugin-settings.json'
const PATCH_FILE = 'cordis.patch.yml'
const README_FILE = 'README.md'
const SCHEMA = 'dsh-webdav-sync/v2'
const SETTINGS_SCHEMA = 'dsh-webdav-sync/files/v1'
const MAX_BODY_BYTES = 512 * 1024
const REQUEST_TIMEOUT_MS = 30_000
/** Bounds on the automatic upload loop so a stuck timer cannot pile up requests. */
const AUTO_TICK_MS = 60_000
/** Upper bounds for one plugin settings file and for the whole settings payload. */
const MAX_SETTINGS_FILE_BYTES = 8 * 1024 * 1024
const MAX_SETTINGS_TOTAL_BYTES = 32 * 1024 * 1024

/**
 * Plugin-owned settings that live in DSH_HOME rather than in `cordis.patch.yml`.
 * Only these paths are ever read for backup and written on restore. Credential-bearing
 * stores (DSH credential store, `.env`, MCP OAuth grants, the market's WebDAV password)
 * and runtime caches or usage statistics are deliberately absent.
 */
const SETTINGS_ENTRIES = Object.freeze([
  { type: 'file', path: 'dsh-claude-style/appearance-overlays.json', label: 'Claude Style 外观覆盖（隐藏面板、调色板与品牌覆盖）' },
  { type: 'dir', path: 'dsh-claude-style/branding', label: 'Claude Style 自定义品牌素材' },
  { type: 'file', path: 'skills-manager/state.json', label: '技能管理设定（启用的技能、分类、备注）' },
  { type: 'file', path: 'skills-manager/repositories.json', label: '技能管理已安装记录' },
  { type: 'dir', path: 'skills', label: '已安装的技能文件' },
  { type: 'file', path: 'dsh-chat-import/ignores.json', label: '会话导入忽略规则' },
])

const DEFAULT_SETTINGS = Object.freeze({
  serverUrl: '',
  username: '',
  /** Sub-directory below the server URL that holds this backup. Empty means the URL itself. */
  remotePath: '',
  includePatchFile: true,
  restoreRows: true,
  restoreEnabled: true,
  restorePackages: true,
  restoreFiles: true,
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
// Settings and credential storage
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

/** @returns {Promise<string>} the stored WebDAV password, or an empty string. */
async function readPassword(ctx) {
  const service = credentialService(ctx)
  if (service) {
    try {
      const record = await service.readRecord(PASSWORD_KEY)
      if (record && record.kind === 'api-key' && typeof record.key === 'string') return record.key
    } catch {
      // Fall through to the environment.
    }
  }
  const fromEnv = process.env[PASSWORD_ENV_REF]
  return typeof fromEnv === 'string' ? fromEnv.trim() : ''
}

/** @returns {Promise<boolean>} whether the write is now durable. */
async function writePassword(ctx, value) {
  const service = credentialService(ctx)
  if (!service) return false
  const trimmed = String(value ?? '').trim()
  if (trimmed === '') {
    // `modifyRecord` returning undefined leaves the entry untouched, so removal is explicit.
    if (typeof service.deleteRecord === 'function') await service.deleteRecord(PASSWORD_KEY)
    return true
  }
  await service.modifyRecord(PASSWORD_KEY, async () => ({ kind: 'api-key', key: trimmed }))
  return true
}

/**
 * Mask a saved secret for display: the first few characters, then solid dots, then the
 * last few. Short values are fully masked so a short password is not mostly revealed.
 */
function maskSecret(secret) {
  if (!secret) return ''
  const dots = '\u25CF'
  if (secret.length <= 8) return dots.repeat(8)
  const head = secret.slice(0, 2)
  const tail = secret.slice(-2)
  const hidden = Math.max(4, Math.min(12, secret.length - head.length - tail.length))
  return `${head}${dots.repeat(hidden)}${tail}`
}

// ---------------------------------------------------------------------------
// WebDAV transport
// ---------------------------------------------------------------------------

class DavError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'DavError'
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

/**
 * Normalise and validate the user's server URL. Only http(s) is accepted; credentials
 * embedded in the URL are rejected because the password belongs in the credential store.
 */
function normalizeServerUrl(input) {
  const text = String(input ?? '').trim()
  if (text === '') return ''
  let url
  try {
    url = new URL(text)
  } catch {
    throw new DavError('服务器地址不是有效的 URL，例如 https://dav.example.com/dav/。', 0)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new DavError('服务器地址必须以 https:// 或 http:// 开头。', 0)
  }
  if (url.username !== '' || url.password !== '') {
    throw new DavError('请不要把用户名或密码写进服务器地址；用户名和密码填在单独的输入框里。', 0)
  }
  if (url.search !== '' || url.hash !== '') {
    throw new DavError('服务器地址不能带查询参数或 # 片段。', 0)
  }
  return url.toString()
}

/** Normalise the remote sub-directory into path segments, rejecting `..` traversal. */
function normalizeRemotePath(input) {
  const raw = String(input ?? '').trim()
  if (raw === '' || raw === '/') return []
  const segments = raw.split(/[\\/]+/).filter((part) => part !== '' && part !== '.')
  if (segments.some((part) => part === '..')) {
    throw new DavError('远端目录不能包含 .. 上级路径。', 0)
  }
  return segments
}

/**
 * The WebDAV endpoint for this backup: the server URL plus the configured sub-directory.
 * Each segment is percent-encoded; slashes inside the base path are kept.
 */
function davBaseUrl(settings) {
  const server = normalizeServerUrl(settings.serverUrl)
  if (server === '') return ''
  const segments = normalizeRemotePath(settings.remotePath)
  const url = new URL(server)
  const basePath = url.pathname.replace(/\/+$/, '')
  // WebDAV collections are addressed with a trailing slash; keep it even when the user
  // typed the bare host or a folder without one.
  url.pathname = segments.length === 0 ? `${basePath}/` : `${basePath}/${segments.map(encodeURIComponent).join('/')}/`
  return url.toString()
}

function davFileUrl(settings, name) {
  const base = davBaseUrl(settings)
  if (base === '') return ''
  return `${base}${encodeURIComponent(name)}`
}

/** Basic auth header value. Kept out of error messages and never logged. */
function authHeader(settings, password) {
  if (!settings.username && !password) return undefined
  return `Basic ${Buffer.from(`${settings.username}:${password}`, 'utf8').toString('base64')}`
}

/** Turn a WebDAV/HTTP status into a message that names the likely cause. */
function describeStatus(status, context) {
  if (status === 401) return '认证失败（401）：用户名或密码不对。部分服务（如坚果云）需要使用应用专用密码。'
  if (status === 403) return '没有权限（403）：账号无权访问这个目录，或服务器拒绝了该操作。'
  if (status === 404) return context === 'read' ? '远端还没有这份备份（404）。先上传一次，或检查服务器地址与远端目录。' : '远端路径不存在（404）。请确认服务器地址正确，且目标目录已存在（或允许自动创建）。'
  if (status === 405) return '服务器不允许这个方法（405）：它可能不是可写的 WebDAV 目录。'
  if (status === 409) return '父目录不存在（409）。请先在 WebDAV 服务里创建目标目录，或让远端目录留空使用根目录。'
  if (status === 412) return '远端文件已被其他程序修改（412）。请稍后重试。'
  if (status === 413) return '备份文件超过服务器允许的大小（413）。'
  if (status === 423) return '远端文件被锁定（423）。请稍后重试。'
  if (status === 507) return 'WebDAV 服务器存储空间不足（507）。'
  if (status >= 500) return `WebDAV 服务器内部错误（${status}）。`
  return `WebDAV 请求失败（HTTP ${status}）。`
}

async function davRequest(settings, password, { url, method = 'GET', headers = {}, body } = {}) {
  const finalHeaders = {
    'user-agent': `${PACKAGE_NAME}/1.0.0`,
    ...headers,
  }
  const authorization = authHeader(settings, password)
  if (authorization) finalHeaders.authorization = authorization
  if (body !== undefined && finalHeaders['content-type'] === undefined) finalHeaders['content-type'] = 'application/octet-stream'

  const attempt = async (dispatcher) => {
    const init = {
      method,
      headers: finalHeaders,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ...(dispatcher ? { dispatcher } : {}),
      ...(body !== undefined ? { body } : {}),
      redirect: 'manual',
    }
    return await fetch(url, init)
  }

  let response
  try {
    response = await attempt(undefined)
  } catch (directError) {
    const dispatcher = await proxyDispatcher()
    if (!dispatcher) {
      throw new DavError(`无法连接 WebDAV 服务器：${directError?.message ?? String(directError)}`, 0)
    }
    try {
      response = await attempt(dispatcher)
    } catch (proxyError) {
      throw new DavError(`无法连接 WebDAV 服务器：${proxyError?.message ?? String(proxyError)}`, 0)
    }
  }
  return response
}

/** Small XML entity decoder for the handful of entities DAV servers put in href values. */
function decodeXmlEntities(text) {
  return String(text)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function decodePathname(href) {
  try {
    return decodeURIComponent(href)
  } catch {
    return href
  }
}

/**
 * Parse a PROPFIND multistatus body into `{ href, isCollection }` entries. Both the D:
 * namespace prefix and the default namespace are accepted; only the local name matters.
 * Missing status on a propstat is treated as 200.
 */
function parseMultistatus(xml) {
  const entries = []
  const responseRe = /<(?:[\w.-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?response>/gi
  let match
  while ((match = responseRe.exec(xml)) !== null) {
    const block = match[1]
    const hrefMatch = /<(?:[\w.-]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?href>/i.exec(block)
    if (!hrefMatch) continue
    const href = decodeXmlEntities(hrefMatch[1].trim())
    const isCollection = /<(?:[\w.-]+:)?collection\b[^>]*\/?>/i.test(block)
    entries.push({ href, isCollection })
  }
  return entries
}

/** Whether a PROPFIND response lists exactly `name` as a child of `baseUrl`. */
function multistatusHasChild(xml, baseUrl, name) {
  const entries = parseMultistatus(xml)
  const basePath = decodePathname(new URL(baseUrl).pathname).replace(/\/+$/, '')
  const wanted = `${basePath}/${name}`.replace(/\/{2,}/g, '/')
  for (const entry of entries) {
    let pathname = entry.href
    if (/^https?:\/\//i.test(pathname)) {
      try {
        pathname = new URL(pathname).pathname
      } catch {
        continue
      }
    }
    const decoded = decodePathname(pathname).replace(/\/+$/, '')
    if (decoded === wanted && !entry.isCollection) return true
  }
  return false
}

/** PROPFIND Depth: 1 on the backup directory; returns the response body text. */
async function propfindDirectory(settings, password) {
  const base = davBaseUrl(settings)
  const response = await davRequest(settings, password, {
    url: base,
    method: 'PROPFIND',
    headers: { depth: '1', 'content-type': 'application/xml; charset=utf-8' },
    body: '<?xml version="1.0" encoding="utf-8"?><D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/><D:getetag/><D:getlastmodified/></D:prop></D:propfind>',
  })
  const text = await response.text()
  return { response, text }
}

/** PUT one file into the backup directory. */
async function putFile(settings, password, name, content) {
  const response = await davRequest(settings, password, {
    url: davFileUrl(settings, name),
    method: 'PUT',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: content,
  })
  if (!response.ok) {
    // Drain the body so the connection can be reused/closed cleanly.
    await response.arrayBuffer().catch(() => {})
    throw new DavError(describeStatus(response.status, 'write'), response.status)
  }
  return response.status
}

/** GET one file from the backup directory. Returns null when it does not exist (404). */
async function getFile(settings, password, name) {
  const response = await davRequest(settings, password, { url: davFileUrl(settings, name), method: 'GET' })
  if (response.status === 404) return null
  if (!response.ok) {
    await response.arrayBuffer().catch(() => {})
    throw new DavError(describeStatus(response.status, 'read'), response.status)
  }
  return await response.text()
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
 * Custom YAML tags a real profile patch may carry. `!!js` keeps its source text so a value
 * is never evaluated here; a plain parse without this would reject the whole document.
 */
function yamlTags(yaml) {
  return [{ tag: 'tag:yaml.org,2002:js', resolve: (value) => String(value) }]
}

/**
 * Every row declared in the profile patch, in file order.
 *
 * Unlike `configEditor.configuration()` this does not depend on the plugin being loaded:
 * it returns overrides for installed and missing plugins alike, inserted rows (MCP clients,
 * for example), and rows that only switch a plugin off. `configEditor` stays the
 * authoritative reader for live rows; this is the complete raw picture used to back up
 * rows the editor cannot see.
 */
function rowsFromPatchDocument(text, yaml) {
  if (typeof text !== 'string' || text.trim() === '' || !yaml) return []
  let items
  try {
    items = yaml.parse(text, { logLevel: 'silent', customTags: yamlTags(yaml) })
  } catch {
    return []
  }
  if (!Array.isArray(items)) return []
  const rows = []
  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    if (Array.isArray(item.insert)) {
      for (const inserted of item.insert) {
        if (!inserted || typeof inserted.id !== 'string' || inserted.id === '') continue
        rows.push({
          id: inserted.id,
          name: typeof inserted.name === 'string' ? inserted.name : undefined,
          kind: 'insert',
          config: inserted.config && typeof inserted.config === 'object' ? inserted.config : {},
          ...(typeof inserted.disabled === 'boolean' ? { disabled: inserted.disabled } : {}),
        })
      }
    } else if (typeof item.id === 'string' && item.id !== '') {
      rows.push({
        id: item.id,
        name: typeof item.name === 'string' ? item.name : undefined,
        kind: 'override',
        config: item.config && typeof item.config === 'object' ? item.config : {},
        ...(typeof item.disabled === 'boolean' ? { disabled: item.disabled } : {}),
      })
    }
  }
  return rows
}

/**
 * Merge the raw patch rows with the live rows from `configEditor`.
 *
 * The editor evaluates `!!js` and composes layers, so a row it returns wins over the raw
 * parse. Rows the editor never mentions (plugin not installed, inserted client, disabled
 * row) are kept from the raw parse so nothing in the patch is silently dropped.
 */
function mergeRows(liveRows, rawRows) {
  const merged = new Map()
  for (const row of rawRows) merged.set(row.id, { ...row })
  for (const row of liveRows) {
    const existing = merged.get(row.id)
    merged.set(row.id, {
      ...row,
      kind: existing?.kind ?? row.kind ?? 'override',
      ...(existing && existing.disabled !== undefined ? { disabled: existing.disabled } : {}),
    })
  }
  return [...merged.values()]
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
    ...(typeof info?.entryId === 'string' ? { entryId: info.entryId } : {}),
    enabled: info?.enabled !== false,
  }))
}

/**
 * Local rows with their provenance.
 *
 * The `configEditor` is authoritative because it composes layers and evaluates `!!js`.
 * The raw patch is always parsed too, so rows the editor does not expose (plugins not
 * installed, inserted clients, disabled rows) are still part of the snapshot. Without the
 * editor the raw parse is all there is and the source says so.
 */
async function readLocalRows(ctx, dir, patchText) {
  const editor = ctx?.get?.('configEditor')
  const yaml = await loadYaml(dir)
  const rawRows = rowsFromPatchDocument(patchText, yaml)
  if (editor !== undefined) {
    return { rows: mergeRows(rowsFromEditor(editor), rawRows), source: 'configEditor' }
  }
  return { rows: rawRows, source: yaml ? 'patch' : 'unavailable' }
}

/**
 * Read the plugin-owned settings files listed in SETTINGS_ENTRIES from DSH_HOME.
 * Returns `{ files: [{ path, encoding, data, bytes }], skipped: [{ path, reason }] }`.
 * Paths are relative to DSH_HOME and use `/`.
 */
async function readPluginSettings(home) {
  const files = []
  const skipped = []
  let total = 0

  const addFile = async (relPath) => {
    const absolute = join(home, ...relPath.split('/'))
    let info
    try {
      info = await stat(absolute)
    } catch {
      return
    }
    if (!info.isFile()) return
    if (info.size > MAX_SETTINGS_FILE_BYTES) {
      skipped.push({ path: relPath, reason: `超过单文件上限 ${MAX_SETTINGS_FILE_BYTES} 字节` })
      return
    }
    if (total + info.size > MAX_SETTINGS_TOTAL_BYTES) {
      skipped.push({ path: relPath, reason: `超过插件设定总上限 ${MAX_SETTINGS_TOTAL_BYTES} 字节` })
      return
    }
    const data = await readFile(absolute)
    total += data.length
    files.push({ path: relPath, encoding: 'base64', data: data.toString('base64'), bytes: data.length })
  }

  const walkDir = async (relDir) => {
    const absolute = join(home, ...relDir.split('/'))
    let entries
    try {
      entries = await readdir(absolute, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      const rel = `${relDir}/${entry.name}`
      if (entry.isDirectory()) await walkDir(rel)
      else if (entry.isFile()) await addFile(rel)
    }
  }

  for (const entry of SETTINGS_ENTRIES) {
    if (entry.type === 'file') await addFile(entry.path)
    else await walkDir(entry.path)
  }
  return { files, skipped, bytes: total }
}

/** Human-readable group label for a plugin-owned settings path. */
function settingsLabel(relPath) {
  for (const entry of SETTINGS_ENTRIES) {
    if (relPath === entry.path || relPath.startsWith(`${entry.path}/`)) return entry.label
  }
  return relPath
}

async function buildSnapshot(ctx, settings) {
  const dir = profileDir(ctx)
  if (dir === undefined) {
    throw new DavError('当前 Host 不在 profile 下运行，读不到插件清单。', 0)
  }
  const pkg = await readJson(join(dir, 'package.json'))
  if (pkg === null) {
    throw new DavError(`读不到 profile 的 package.json：${join(dir, 'package.json')}`, 0)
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
  const pluginSettings = await readPluginSettings(harnessHome(ctx))
  const rowCounts = {
    total: rows.length,
    overrides: rows.filter((row) => row.kind !== 'insert').length,
    inserts: rows.filter((row) => row.kind === 'insert').length,
    withConfig: rows.filter((row) => row.config && Object.keys(row.config).length > 0).length,
  }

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
      rowsWithConfig: rowCounts.withConfig,
      inserts: rowCounts.inserts,
      plugins: plugins.length,
      settingsFiles: pluginSettings.files.length,
    },
    rowCounts,
    dependencies,
    bundles,
    plugins,
    rows,
    pluginSettings: {
      file: SETTINGS_FILE,
      files: pluginSettings.files.length,
      bytes: pluginSettings.bytes,
      skipped: pluginSettings.skipped,
      groups: [...new Set(pluginSettings.files.map((file) => settingsLabel(file.path)))],
    },
  }
  return { manifest, patchText, pluginSettings, profileDir: dir }
}

function snapshotFiles(snapshot, settings) {
  const files = {
    [MANIFEST_FILE]: `${JSON.stringify(snapshot.manifest, null, 2)}\n`,
  }
  if (snapshot.pluginSettings && snapshot.pluginSettings.files.length > 0) {
    const payload = {
      schema: SETTINGS_SCHEMA,
      createdAt: snapshot.manifest.createdAt,
      device: snapshot.manifest.device,
      files: snapshot.pluginSettings.files,
    }
    files[SETTINGS_FILE] = `${JSON.stringify(payload)}\n`
  }
  if (settings.includePatchFile && snapshot.patchText !== '') {
    files[PATCH_FILE] = snapshot.patchText
  }
  files[README_FILE] = backupReadme(snapshot.manifest)
  return files
}

function backupReadme(manifest) {
  const counts = manifest.counts ?? {}
  const settingsInfo = manifest.pluginSettings ?? {}
  return [
    '# DSH 配置备份',
    '',
    `由 dsh-webdav-sync 写入，最后更新：${manifest.createdAt ?? '未知'}`,
    '',
    `- 设备：${manifest.device ?? '未知'}`,
    `- profile：${manifest.profile || '未知'}`,
    `- 依赖包：${counts.packages ?? 0}`,
    `- 已选 bundle：${counts.bundles ?? 0}`,
    `- 插件配置行：${counts.rows ?? 0}（其中有配置的 ${counts.rowsWithConfig ?? 0} 行，插入行 ${counts.inserts ?? 0} 行）`,
    `- 插件设定文件：${counts.settingsFiles ?? 0} 个（${settingsInfo.bytes ?? 0} 字节）`,
    '',
    '## 文件',
    '',
    `- \`${MANIFEST_FILE}\`：机器可读的清单（依赖、bundle、每一行配置、启用状态），安装 dsh-webdav-sync 后可一键还原。`,
    `- \`${SETTINGS_FILE}\`：不写在 patch 里的插件设定文件（外观覆盖、品牌素材、技能与技能管理设定等）。`,
    `- \`${PATCH_FILE}\`：profile 的 \`cordis.patch.yml\` 原始备份，用于人工比对或整体恢复。`,
    '',
    '> 这个目录里没有凭据。WebDAV 密码存在 DSH 凭据存储里，各插件的 API key 也各留本地，不会随本备份上传。',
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
 * Merge rows that `configEditor` cannot address back into the raw profile patch.
 *
 * The editor only edits live, uniquely addressed entries. Rows for plugins that are not
 * installed (or that failed to start), inserted rows such as MCP clients, and rows that
 * only flip `disabled` are invisible to it, yet they are part of the configuration. This
 * works on the YAML document itself so comments, `!!js` tags and every other row survive.
 *
 * @param patchText current patch file text
 * @param rows rows from the backup to add or update in the raw patch
 * @param yaml the `yaml` package resolved from the profile
 * @returns `{ text, changed, added, updated }`
 */
function mergeRowsIntoPatchText(patchText, rows, yaml) {
  const empty = patchText.trim() === '' ? '[]\n' : patchText
  const doc = yaml.parseDocument(empty, { customTags: yamlTags(yaml) })
  if (doc.errors.length > 0) {
    throw new Error(`当前 cordis.patch.yml 无法解析：${doc.errors[0].message}`)
  }
  if (!yaml.isSeq(doc.contents)) {
    throw new Error('当前 cordis.patch.yml 不是顶层的列表，无法按行合并。')
  }
  const items = doc.contents
  const added = []
  const updated = []
  let changed = false

  /** Locate the node for a row id: a top-level override item or an item inside any `insert` list. */
  const findRow = (id) => {
    for (const item of items.items) {
      if (!yaml.isMap(item)) continue
      if (item.get('id') === id && !item.has('insert')) return { kind: 'override', node: item }
      const list = item.get('insert')
      if (yaml.isSeq(list)) {
        for (const node of list.items) {
          if (yaml.isMap(node) && node.get('id') === id) return { kind: 'insert', node, list }
        }
      }
    }
    return undefined
  }

  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || row.id === '') continue
    const existing = findRow(row.id)
    if (!existing) {
      const config = row.config && typeof row.config === 'object' ? row.config : {}
      if (row.kind === 'insert') {
        // Only add an inserted row when its module is a built-in plugin the Host resolves;
        // unknown third-party modules cannot start on a fresh machine and would leave a
        // broken row behind. (Built-in ids start with "@deepseek-ai/".)
        if (typeof row.name !== 'string' || !row.name.startsWith('@deepseek-ai/')) {
          added.push({ id: row.id, skipped: true })
          continue
        }
        const node = doc.createNode({
          id: row.id,
          name: row.name,
          config,
          ...(typeof row.disabled === 'boolean' ? { disabled: row.disabled } : {}),
        })
        // Inserted rows live inside an `insert` list; reuse the last top-level insert item
        // when it exists so the file keeps its shape.
        const last = items.items.at(-1)
        const list = yaml.isMap(last) && !last.has('id') ? last.get('insert') : undefined
        if (yaml.isSeq(list)) list.add(node)
        else items.add(doc.createNode({ insert: [node] }))
        added.push({ id: row.id, name: row.name })
        changed = true
        continue
      }
      // An override row whose plugin is not installed yet: keep the id-targeted override in
      // the patch so it applies the moment the bundle that declares the row is installed.
      if (Object.keys(config).length === 0 && typeof row.disabled !== 'boolean') continue
      const node = {
        id: row.id,
        ...(typeof row.name === 'string' && row.name !== '' ? { name: row.name } : {}),
        ...(Object.keys(config).length > 0 ? { config } : {}),
        ...(typeof row.disabled === 'boolean' ? { disabled: row.disabled } : {}),
      }
      items.add(doc.createNode(node))
      added.push({ id: row.id, name: row.name })
      changed = true
      continue
    }
    const config = row.config && typeof row.config === 'object' ? row.config : {}
    const current = existing.node.get('config')
    const sameConfig = JSON.stringify(current?.toJSON?.() ?? current) === JSON.stringify(config)
    const hasConfig = Object.keys(config).length > 0
    if (hasConfig && !sameConfig) {
      existing.node.set('config', doc.createNode(config))
      updated.push(row.id)
      changed = true
    }
    if (typeof row.disabled === 'boolean' && existing.node.get('disabled') !== row.disabled) {
      existing.node.set('disabled', row.disabled)
      if (!updated.includes(row.id)) updated.push(row.id)
      changed = true
    }
    if (row.kind === 'insert' && typeof row.name === 'string' && row.name !== '' && existing.node.get('name') !== row.name) {
      existing.node.set('name', row.name)
      if (!updated.includes(row.id)) updated.push(row.id)
      changed = true
    }
  }
  return { text: changed ? String(doc) : patchText, changed, added: added.filter((a) => !a.skipped).map((a) => a.id), updated }
}

/**
 * Restore plugin-owned settings files from the backup payload into DSH_HOME.
 * Only paths that are listed in SETTINGS_ENTRIES are written; everything else is refused.
 * Existing files are kept as `.bak-<timestamp>` siblings before being replaced.
 */
async function restorePluginSettings(home, payload, options = {}) {
  const result = { filesWritten: [], filesFailed: [], bytes: 0, skipped: [] }
  if (!payload || !Array.isArray(payload.files)) return result
  const stamp = Date.now()
  const allowedFile = (rel) => SETTINGS_ENTRIES.some((entry) => entry.type === 'file' && rel === entry.path)
  const allowedDir = (rel) => SETTINGS_ENTRIES.some((entry) => entry.type === 'dir' && (rel === entry.path || rel.startsWith(`${entry.path}/`)))
  for (const file of payload.files) {
    const rel = typeof file?.path === 'string' ? file.path : ''
    if (rel === '' || rel.includes('..') || rel.startsWith('/') || rel.includes('\\')) {
      result.filesFailed.push({ path: rel || '(unknown)', reason: '路径不合法，已跳过。' })
      continue
    }
    if (!allowedFile(rel) && !allowedDir(rel)) {
      result.filesFailed.push({ path: rel, reason: '不在允许恢复的插件设定范围内，已跳过。' })
      continue
    }
    if (options.files === false) continue
    try {
      const target = join(home, ...rel.split('/'))
      await mkdir(dirname(target), { recursive: true })
      let data
      if (file.encoding === 'base64') data = Buffer.from(String(file.data ?? ''), 'base64')
      else data = Buffer.from(String(file.data ?? ''), 'utf8')
      // Keep a backup of a file that differs from the backup before replacing it.
      let differs = true
      try {
        const existing = await readFile(target)
        differs = !existing.equals(data)
      } catch {
        differs = true
      }
      if (!differs) continue
      let backup = null
      try {
        await stat(target)
        backup = `${target}.bak-${stamp}`
        await rename(target, backup)
      } catch {
        backup = null
      }
      await writeFile(target, data)
      result.filesWritten.push({ path: rel, bytes: data.length, backup })
      result.bytes += data.length
    } catch (error) {
      result.filesFailed.push({ path: rel, reason: error?.message ?? String(error) })
    }
  }
  return result
}

/**
 * Compare a remote manifest with the local profile without changing anything.
 * @returns a plan the page shows before the user commits to it.
 */
async function planRestore(ctx, manifest, pluginSettings = null) {
  const dir = profileDir(ctx)
  if (dir === undefined) throw new DavError('当前 Host 不在 profile 下运行，无法还原。', 0)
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
  const newRows = unavailableRows.filter((id) => {
    const row = rows.find((item) => item.id === id)
    return row?.kind === 'insert' && typeof row.name === 'string' && row.name.startsWith('@deepseek-ai/')
  })

  const manager = ctx?.get?.('pluginManager')
  const localPlugins = await pluginStates(manager)
  // Same matching rule as applyRestore: entryId first, moduleName only for legacy manifests
  // that predate entryId. Comparing only by moduleName would miss a duplicated module's
  // second row and could even report a change that restore would never make.
  const localByEntry = new Map(localPlugins.filter((item) => item.entryId !== undefined).map((item) => [item.entryId, item.enabled]))
  const localByName = new Map()
  for (const item of localPlugins) if (!localByName.has(item.moduleName)) localByName.set(item.moduleName, item.enabled)
  const remotePlugins = Array.isArray(manifest.plugins) ? manifest.plugins : []
  const enablementChanges = []
  const seenChanges = new Set()
  for (const item of remotePlugins) {
    if (typeof item?.moduleName !== 'string') continue
    let local
    let key
    if (typeof item.entryId === 'string') {
      if (!localByEntry.has(item.entryId)) continue
      local = localByEntry.get(item.entryId)
      key = `entry:${item.entryId}`
    } else {
      if (!localByName.has(item.moduleName)) continue
      local = localByName.get(item.moduleName)
      key = `module:${item.moduleName}`
    }
    if (local !== item.enabled && !seenChanges.has(key)) {
      seenChanges.add(key)
      enablementChanges.push({ moduleName: item.moduleName, enabled: item.enabled })
    }
  }

  // Plugin-owned settings: list which files the backup carries and which differ locally.
  const remoteFiles = Array.isArray(pluginSettings?.files) ? pluginSettings.files : []
  const settingsGroups = [...new Set(remoteFiles.map((file) => settingsLabel(file.path)))]
  const localSettings = await readPluginSettings(harnessHome(ctx))
  const localByPath = new Map(localSettings.files.map((file) => [file.path, file.data]))
  const settingsChanged = remoteFiles.filter((file) => localByPath.get(file.path) !== file.data).map((file) => file.path)

  return {
    device: manifest.device ?? '',
    createdAt: manifest.createdAt ?? null,
    profile: manifest.profile ?? '',
    counts: manifest.counts ?? {},
    schema: manifest.schema ?? 'dsh-webdav-sync/v1',
    missingPackages,
    outdatedPackages,
    restorableRows,
    unavailableRows,
    newRows,
    enablementChanges,
    rowsSource,
    hasPatchFile: typeof manifest.hasPatchFile === 'boolean' ? manifest.hasPatchFile : undefined,
    pluginSettings: {
      files: remoteFiles.length,
      bytes: remoteFiles.reduce((sum, file) => sum + Number(file.bytes || 0), 0),
      groups: settingsGroups,
      changed: settingsChanged,
    },
  }
}

async function applyRestore(ctx, manifest, options, pluginSettings = null) {
  const result = {
    rowsApplied: [],
    rowsFailed: [],
    unaddressable: [],
    rowsMerged: [],
    mergedUpdated: [],
    pluginsEnabled: [],
    pluginsFailed: [],
    installed: [],
    installFailed: [],
    settingsWritten: [],
    settingsFailed: [],
    restartRequired: false,
  }
  const editor = ctx?.get?.('configEditor')
  const manager = ctx?.get?.('pluginManager')
  const dir = profileDir(ctx)
  // Rows the editor cannot address are merged into the raw patch AFTER the editor has
  // written the live rows: editing a live row reconciles the profile and could otherwise
  // observe (and react to) a half-merged patch file.
  const pendingMerge = []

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
      const config = row.config && typeof row.config === 'object' ? row.config : {}
      const entry = byId.get(row.id)
      if (entry === undefined || Object.keys(config).length === 0) {
        // Not addressable through the editor: the plugin is not installed (or did not
        // start), this is an inserted row such as an MCP client, or the row only carries a
        // `disabled` toggle. Those are merged into the raw patch below so they are not
        // lost and wait for their package instead of being reported as failures.
        result.unaddressable.push(row.id)
        pendingMerge.push(row)
        continue
      }
      try {
        await editor.edit(entry, () => config)
        result.rowsApplied.push(row.id)
      } catch (error) {
        // The plugin is live and rejected the configuration: keep its own diagnostic and do
        // not bypass validation by writing the raw patch.
        result.rowsFailed.push({ id: row.id, reason: error?.message ?? String(error) })
      }
    }
  }

  // Merge rows the editor cannot address (or all rows when there is no editor) into the
  // raw patch, preserving comments and `!!js` tags. Only insert rows for built-in plugins
  // are added from scratch; third-party inserts need their package installed first.
  if (dir !== undefined && (options.rows !== false || !editor)) {
    const patchPath = join(dir, PATCH_FILE)
    let patchText = ''
    try {
      patchText = await readFile(patchPath, 'utf8')
    } catch {
      patchText = ''
    }
    const yaml = await loadYaml(dir)
    const rowsToMerge = (!editor || typeof editor.edit !== 'function')
      ? (Array.isArray(manifest.rows) ? manifest.rows : []).filter((row) => row && typeof row.id === 'string')
      : pendingMerge
    if (rowsToMerge.length > 0 && yaml) {
      try {
        const merged = mergeRowsIntoPatchText(patchText, rowsToMerge, yaml)
        if (merged.changed) {
          let backup = null
          try {
            await stat(patchPath)
            backup = `${patchPath}.bak-${Date.now()}`
            await rename(patchPath, backup)
          } catch {
            backup = null
          }
          await writeFile(patchPath, merged.text, 'utf8')
          result.rowsMerged = merged.added
          result.mergedUpdated = merged.updated
          result.restartRequired = true
        }
        // Rows that could not be merged (third-party inserts) are reported explicitly.
        for (const row of rowsToMerge) {
          if (row.kind === 'insert' && !(typeof row.name === 'string' && row.name.startsWith('@deepseek-ai/'))) {
            result.rowsFailed.push({ id: row.id, reason: '第三方插入行需要先安装对应插件包，已跳过。' })
          }
        }
      } catch (error) {
        result.rowsFailed.push({ id: '(patch)', reason: `合并到 cordis.patch.yml 失败：${error?.message ?? String(error)}` })
      }
    }
  }

  if (options.enabled === true && manager && typeof manager.setPluginEnabled === 'function') {
    const localPlugins = typeof manager.listPlugins === 'function' ? await manager.listPlugins() : []
    const all = Array.isArray(localPlugins) ? localPlugins : []
    // Match by entryId first: several rows can share one moduleName (an inserted client and
    // its override, or several instances of the same bundle), and each has its own state.
    const byEntry = new Map()
    const byModule = new Map()
    for (const info of all) {
      if (typeof info?.entryId === 'string' && !byEntry.has(info.entryId)) byEntry.set(info.entryId, info)
      const name = info?.moduleName
      if (typeof name === 'string' && info?.entryId !== undefined && !byModule.has(name)) byModule.set(name, info)
    }
    for (const item of Array.isArray(manifest.plugins) ? manifest.plugins : []) {
      const local = (typeof item?.entryId === 'string' && byEntry.get(item.entryId)) || byModule.get(item.moduleName)
      if (local === undefined) continue
      const desired = item.enabled !== false
      // Only touch a plugin whose state actually differs; a redundant write would remount
      // the plugin for nothing.
      if ((local.enabled !== false) === desired) continue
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

  // Plugin-owned settings files (appearance overlays, branding assets, skills state).
  if (options.files !== false && pluginSettings && Array.isArray(pluginSettings.files) && pluginSettings.files.length > 0) {
    const restored = await restorePluginSettings(harnessHome(ctx), pluginSettings, { files: true })
    result.settingsWritten = restored.filesWritten
    result.settingsFailed = restored.filesFailed
  }

  return result
}

/** Where the password in play came from, so the page can explain a missing one. */
async function passwordSource(ctx, password) {
  if (password === '') return 'none'
  const service = credentialService(ctx)
  if (service) {
    try {
      const record = await service.readRecord(PASSWORD_KEY)
      if (record && record.kind === 'api-key' && typeof record.key === 'string' && record.key !== '') return 'credential'
    } catch {
      // Fall through to the environment check.
    }
  }
  return process.env[PASSWORD_ENV_REF] ? 'environment' : 'none'
}

/**
 * Check three things independently: whether the WebDAV server is reachable and accepts
 * the credentials, whether the backup directory exists and is writable, and whether a
 * previous backup is already there. Each step reports its own outcome because each has a
 * different fix.
 *
 * @param options.draftPassword a password typed into the field but not saved yet. It is
 *   used for this check only and never persisted.
 */
async function testConnection(ctx, options = {}) {
  const settings = await readSettings(ctx)
  const draft = typeof options.draftPassword === 'string' ? options.draftPassword.trim() : ''
  const savedPassword = await readPassword(ctx)
  const password = draft !== '' ? draft : savedPassword
  const source = draft !== '' ? 'draft' : await passwordSource(ctx, password)
  const steps = []

  if (settings.serverUrl === '') {
    steps.push({ id: 'server', status: 'missing', detail: '还没有填写 WebDAV 服务器地址。' })
    return { ok: false, steps, passwordSource: source }
  }

  let base
  try {
    base = davBaseUrl(settings)
  } catch (error) {
    steps.push({ id: 'server', status: 'invalid', detail: error?.message ?? String(error) })
    return { ok: false, steps, passwordSource: source }
  }

  let response
  let xml
  try {
    const result = await propfindDirectory(settings, password)
    response = result.response
    xml = result.text
  } catch (error) {
    steps.push({ id: 'network', status: 'failed', detail: error?.message ?? String(error) })
    return { ok: false, steps, passwordSource: source }
  }

  if (response.status === 401 || response.status === 403) {
    steps.push({ id: 'auth', status: 'invalid', detail: describeStatus(response.status, 'write') })
    return { ok: false, steps, passwordSource: source }
  }
  if (response.status === 404) {
    steps.push({ id: 'server', status: 'ok', detail: '服务器可以连接，但远端目录还不存在。' })
    steps.push({ id: 'directory', status: 'missing', detail: '远端目录不存在（404）。请先在 WebDAV 服务里创建它，或把远端目录留空使用根目录。' })
    return { ok: false, steps, passwordSource: source }
  }
  if (response.status !== 207 && !response.ok) {
    steps.push({ id: 'server', status: 'failed', detail: `服务器有响应，但 PROPFIND 返回 ${response.status}。它可能不是 WebDAV 服务，或地址不是 WebDAV 入口。` })
    return { ok: false, steps, passwordSource: source }
  }
  if (response.status === 200 && !/<(?:[\w.-]+:)?multistatus\b/i.test(xml)) {
    steps.push({ id: 'server', status: 'failed', detail: '服务器有响应，但返回的不是 WebDAV 的 multistatus 内容。请检查地址是否为 WebDAV 入口。' })
    return { ok: false, steps, passwordSource: source }
  }
  steps.push({ id: 'server', status: 'ok', detail: '已连接 WebDAV 服务器，目录可访问。' })
  steps.push({ id: 'auth', status: 'ok', detail: settings.username ? `认证通过（用户 ${settings.username}）。` : '认证通过。' })

  let hasBackup
  try {
    hasBackup = multistatusHasChild(xml, base, MANIFEST_FILE)
  } catch {
    hasBackup = false
  }
  if (hasBackup) {
    steps.push({ id: 'backup', status: 'ok', detail: '目录里已有本插件的备份，可以直接读取或覆盖。' })
  } else {
    steps.push({ id: 'backup', status: 'skipped', detail: '目录里还没有本插件的备份；第一次上传会写入。' })
  }
  return { ok: true, steps, passwordSource: source }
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
  const password = await readPassword(ctx)
  if (settings.serverUrl === '') throw new DavError('还没有填写 WebDAV 服务器地址。', 0)
  const base = davBaseUrl(settings)
  if (base === '') throw new DavError('还没有填写 WebDAV 服务器地址。', 0)
  const snapshot = await buildSnapshot(ctx, settings)
  const files = snapshotFiles(snapshot, settings)
  const description = `DSH 配置备份 · ${snapshot.manifest.device} · ${snapshot.manifest.profile || 'profile'}`

  // Verify the directory exists before writing so a wrong path fails clearly instead of
  // relying on each server's PUT behaviour (some return 409, some auto-create).
  const { response: probe, text: probeXml } = await propfindDirectory(settings, password)
  if (probe.status === 404) throw new DavError(describeStatus(404, 'write'), 404)
  if (probe.status === 401 || probe.status === 403 || probe.status === 405) throw new DavError(describeStatus(probe.status, 'write'), probe.status)
  if (probe.status !== 207 && !probe.ok) throw new DavError(`目录检查失败（HTTP ${probe.status}）。`, probe.status)
  if (probe.status === 200 && !/<(?:[\w.-]+:)?multistatus\b/i.test(probeXml)) {
    throw new DavError('服务器返回的不是 WebDAV 目录内容，请检查地址是否为 WebDAV 入口。', 0)
  }

  let bytes = 0
  // Write the manifest last: it is the commit point that tells readers which settings file
  // and rows belong together. An interrupted upload then leaves the previous manifest
  // pointing at its own (already complete) files instead of a half-new set.
  const names = Object.keys(files).sort((a, b) => (a === MANIFEST_FILE ? 1 : b === MANIFEST_FILE ? -1 : 0))
  for (const name of names) {
    const content = files[name]
    bytes += Buffer.byteLength(content, 'utf8')
    await putFile(settings, password, name, content)
  }
  const next = await writeSettings(ctx, {
    ...settings,
    lastUploadAt: new Date().toISOString(),
    lastUploadStatus: 'ok',
  })
  return { id: '', url: base, description, bytes, manifest: snapshot.manifest, settings: next }
}

/** Read the backup directory into `{ manifest, patchText, pluginSettings, updatedAt, description, htmlUrl }`. */
async function readBackup(settings, password) {
  const manifestText = await getFile(settings, password, MANIFEST_FILE)
  if (manifestText === null) {
    throw new DavError('远端目录里没有 dsh-profile-sync.json，不是本插件写入的备份。', 0)
  }
  let manifest
  try {
    manifest = JSON.parse(manifestText)
  } catch (error) {
    throw new DavError(`dsh-profile-sync.json 不是有效 JSON：${error?.message ?? String(error)}`, 0)
  }
  const patchText = (await getFile(settings, password, PATCH_FILE)) ?? ''
  // Plugin-owned settings are optional: v1 backups and backups without any such files have none.
  let pluginSettings = null
  if (manifest?.pluginSettings && Number(manifest.pluginSettings.files) > 0) {
    const settingsText = await getFile(settings, password, SETTINGS_FILE)
    if (settingsText !== null) {
      try {
        pluginSettings = JSON.parse(settingsText)
      } catch (error) {
        throw new DavError(`${SETTINGS_FILE} 不是有效 JSON：${error?.message ?? String(error)}`, 0)
      }
      if (!Array.isArray(pluginSettings?.files)) pluginSettings = null
    }
  }
  return {
    manifest,
    patchText,
    pluginSettings,
    description: '',
    updatedAt: typeof manifest?.createdAt === 'string' ? manifest.createdAt : null,
    htmlUrl: davBaseUrl(settings),
  }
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

function statusPayload(ctx, settings, password) {
  const dir = profileDir(ctx)
  let davUrl = ''
  try {
    davUrl = davBaseUrl(settings)
  } catch {
    davUrl = ''
  }
  return {
    ok: true,
    configured: settings.serverUrl !== '' && password !== '',
    hasPassword: password !== '',
    maskedPassword: maskSecret(password),
    serverUrl: settings.serverUrl ?? '',
    username: settings.username ?? '',
    remotePath: settings.remotePath ?? '',
    davUrl,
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
      packages: settings.restorePackages !== false,
      files: settings.restoreFiles !== false,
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
      return statusPayload(ctx, settings, await readPassword(ctx))
    }
    case 'saveSettings': {
      const current = await readSettings(ctx)
      const next = { ...current }
      try {
        if (typeof body.serverUrl === 'string') next.serverUrl = normalizeServerUrl(body.serverUrl)
        if (typeof body.username === 'string') next.username = body.username.trim()
        if (typeof body.remotePath === 'string') {
          next.remotePath = normalizeRemotePath(body.remotePath).join('/')
        }
      } catch (error) {
        throw new HttpError(400, error?.message ?? String(error))
      }
      if (typeof body.includePatchFile === 'boolean') next.includePatchFile = body.includePatchFile
      if (typeof body.autoUpload === 'boolean') next.autoUpload = body.autoUpload
      if (body.autoUploadHours !== undefined) {
        const hours = Number(body.autoUploadHours)
        next.autoUploadHours = Number.isFinite(hours) && hours >= 1 && hours <= 24 * 30 ? Math.round(hours) : 24
      }
      if (typeof body.restoreRows === 'boolean') next.restoreRows = body.restoreRows
      if (typeof body.restoreEnabled === 'boolean') next.restoreEnabled = body.restoreEnabled
      if (typeof body.restorePackages === 'boolean') next.restorePackages = body.restorePackages
      if (typeof body.restoreFiles === 'boolean') next.restoreFiles = body.restoreFiles
      if (typeof body.deviceName === 'string' && body.deviceName.trim() !== '') next.deviceName = body.deviceName.trim()
      if (typeof body.password === 'string' && body.password.trim() !== '') {
        const saved = await writePassword(ctx, body.password)
        if (!saved) throw new HttpError(500, '当前 Host 没有可写的凭据存储，密码无法保存。')
      }
      if (body.clearPassword === true) await writePassword(ctx, '')
      const written = await writeSettings(ctx, next)
      return statusPayload(ctx, written, await readPassword(ctx))
    }
    case 'preview': {
      const settings = await readSettings(ctx)
      const snapshot = await buildSnapshot(ctx, settings)
      const files = snapshotFiles(snapshot, settings)
      return {
        ok: true,
        counts: snapshot.manifest.counts,
        rowCounts: snapshot.manifest.rowCounts,
        rowsSource: snapshot.manifest.rowsSource,
        files: Object.keys(files).map((name) => ({ name, bytes: Buffer.byteLength(files[name], 'utf8') })),
        rows: snapshot.manifest.rows.map((row) => row.id),
        packages: Object.keys(snapshot.manifest.dependencies).length,
        bundles: snapshot.manifest.bundles.length,
        settingsGroups: snapshot.manifest.pluginSettings.groups,
        settingsFiles: snapshot.manifest.pluginSettings.files,
        settingsSkipped: snapshot.manifest.pluginSettings.skipped,
      }
    }
    case 'test': {
      // A draft password is accepted here and only here: the check never persists it, so a
      // password can be verified before saving and cannot overwrite a good one by mistake.
      const result = await testConnection(ctx, { draftPassword: body.password })
      return { ok: true, ...result }
    }
    case 'upload': {
      const result = await uploadSnapshot(ctx)
      return { ok: true, bytes: result.bytes, remoteUrl: result.url, manifest: result.manifest }
    }
    case 'remote': {
      const settings = await readSettings(ctx)
      const password = await readPassword(ctx)
      if (settings.serverUrl === '') throw new HttpError(400, '还没有填写 WebDAV 服务器地址。')
      const remote = await readBackup(settings, password)
      const plan = await planRestore(ctx, remote.manifest, remote.pluginSettings)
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
      const password = await readPassword(ctx)
      if (settings.serverUrl === '') throw new HttpError(400, '还没有填写 WebDAV 服务器地址。')
      const remote = await readBackup(settings, password)
      const result = await applyRestore(ctx, remote.manifest, {
        rows: body.rows !== false,
        enabled: body.enabled !== false,
        packages: body.packages !== false,
        files: body.files !== false,
      }, remote.pluginSettings)
      const next = await writeSettings(ctx, { ...settings, lastRestoreAt: new Date().toISOString() })
      return { ok: true, ...result, lastRestoreAt: next.lastRestoreAt }
    }
    case 'patchBackup': {
      const settings = await readSettings(ctx)
      const password = await readPassword(ctx)
      if (settings.serverUrl === '') throw new HttpError(400, '还没有填写 WebDAV 服务器地址。')
      const remote = await readBackup(settings, password)
      if (remote.patchText === '') throw new HttpError(404, '远端备份里没有 cordis.patch.yml。')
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
      // of the WebDAV round trip is a 502.
      const status = error instanceof HttpError ? error.status : error instanceof DavError ? 502 : 500
      if (!(error instanceof HttpError) && !(error instanceof DavError)) {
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
      if (settings.serverUrl === '') return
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
