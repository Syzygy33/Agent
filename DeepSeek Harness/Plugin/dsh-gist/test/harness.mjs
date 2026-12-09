/**
 * Shared stub harness for the browser half of dsh-gist-sync.
 *
 * Loads client.js exactly as the DSH module loader does, supplies a minimal React
 * stand-in with persistent hook slots, and stubs the plugin's own Host routes. Tests use
 * it to drive real clicks and inspect the rendered tree instead of guessing from source.
 */
import { readFile } from 'node:fs/promises'

/** The reply shape `statusPayload()` produces; a partial stub would crash a real render. */
export const STATUS_REPLY = {
  ok: true, configured: true, hasToken: true, maskedToken: 'ghp_YV\u25CF\u25CF\u25CF\u25CF\u25CF\u25CF\u25CF\u25CF\u25CF\u25CF\u25CF\u25CFDFWU',
  gistId: 'b43c3004', gistUrl: 'https://gist.github.com/b43c3004',
  deviceName: 'DESKTOP-8PFLHBC', profile: 'desktop', profileDir: 'D:\\p',
  includePatchFile: true, autoUpload: false, autoUploadHours: 72,
  lastUploadAt: null, lastUploadStatus: null, lastRestoreAt: null,
  defaults: { rows: true, enabled: true, packages: false },
  capabilities: { configEditor: true, pluginManager: true, credentials: true },
}

/**
 * Minimal React stand-in. Hook slots persist across renders by call order, the way React
 * does it; without that every render would re-initialise `useState(null)` and the form
 * would never leave its loading view.
 */
export function createRuntime() {
  let dirty = false
  let slots = []
  let cursor = 0
  let effectQueue = []

  const runtime = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    Fragment: 'Fragment',
    useState(initial) {
      const index = cursor
      cursor += 1
      if (slots[index] === undefined) slots[index] = { value: typeof initial === 'function' ? initial() : initial }
      const slot = slots[index]
      return [
        slot.value,
        (next) => {
          const value = typeof next === 'function' ? next(slot.value) : next
          if (value !== slot.value) {
            slot.value = value
            dirty = true
          }
        },
      ]
    },
    useEffect(effect, deps) {
      // React runs an effect only when its dependency array changes. Without this, every
      // re-render would re-run the mount effect and the test would hammer the Host with
      // repeated `status` reads that a real page never makes.
      const index = cursor
      cursor += 1
      const previous = slots[index]
      const changed =
        previous === undefined ||
        deps === undefined ||
        !Array.isArray(previous.deps) ||
        deps.length !== previous.deps.length ||
        deps.some((value, at) => !Object.is(value, previous.deps[at]))
      if (changed) {
        slots[index] = { deps: Array.isArray(deps) ? [...deps] : undefined }
        effectQueue.push(effect)
      }
    },
    useRef(initial) {
      const index = cursor
      cursor += 1
      if (slots[index] === undefined) slots[index] = { current: initial }
      return slots[index]
    },
    useCallback(fn, deps) {
      const index = cursor
      cursor += 1
      const previous = slots[index]
      const changed =
        previous === undefined ||
        deps === undefined ||
        !Array.isArray(previous.deps) ||
        deps.length !== previous.deps.length ||
        deps.some((value, at) => !Object.is(value, previous.deps[at]))
      if (changed) slots[index] = { fn, deps: Array.isArray(deps) ? [...deps] : undefined }
      return slots[index].fn
    },
    useMemo(fn, deps) {
      const index = cursor
      cursor += 1
      const previous = slots[index]
      const changed =
        previous === undefined ||
        deps === undefined ||
        !Array.isArray(previous.deps) ||
        deps.length !== previous.deps.length ||
        deps.some((value, at) => !Object.is(value, previous.deps[at]))
      if (changed) slots[index] = { value: fn(), deps: Array.isArray(deps) ? [...deps] : undefined }
      return slots[index].value
    },
    begin() {
      cursor = 0
      effectQueue = []
      dirty = false
    },
    runEffects() {
      const queue = effectQueue
      effectQueue = []
      for (const effect of queue) effect()
    },
    isDirty: () => dirty,
  }
  return runtime
}

/**
 * Expand function components so the tree holds host elements only. `h(Button, ...)`
 * leaves a function as `type`; a real renderer would call it, so tests do too.
 */
export function expand(node, depth = 0) {
  if (node === null || node === undefined || depth > 40) return node
  if (Array.isArray(node)) return node.map((child) => expand(child, depth))
  if (typeof node !== 'object') return node
  if (typeof node.type === 'function') {
    const props = { ...node.props, children: node.children.length === 1 ? node.children[0] : node.children }
    return expand(node.type(props), depth + 1)
  }
  return { ...node, children: (node.children ?? []).map((child) => expand(child, depth)) }
}

/** All text under a node, however deeply the component tree nests it. */
export function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.children)
}

/**
 * Only the text a person can actually read.
 *
 * Buttons lay every candidate label in one grid cell and hide the inactive ones with
 * `visibility`, so `textOf` would report "查看这次会备份什么收起预览" for one button. A test
 * that matched on that would treat both states as present at once.
 */
export function visibleTextOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(visibleTextOf).join('')
  if (node.props?.['data-hidden'] === true || node.props?.['data-hidden'] === 'true') return ''
  return visibleTextOf(node.children)
}

export function walk(node, visit, ancestors = []) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit, ancestors)
    return
  }
  visit(node, ancestors)
  for (const child of node.children ?? []) walk(child, visit, [...ancestors, node])
}

export function findButtons(root) {
  const found = []
  walk(root, (node) => {
    if (node.type === 'button' && node.props?.onClick) found.push(node)
  })
  return found
}

export function buttonByText(root, label) {
  return findButtons(root).find((node) => visibleTextOf(node).includes(label))
}

/** Sections in render order, so a status line can be attributed to its card. */
export function sections(root) {
  const found = []
  walk(root, (node) => {
    if (node.type === 'section' && node.props?.className === 'gsync-card') found.push(node)
  })
  return found
}

export function statusLines(section) {
  const lines = []
  walk(section, (node) => {
    if (node.type === 'div' && node.props?.className === 'gsync-status') {
      lines.push({ tone: node.props['data-tone'], text: (node.children ?? []).flat().join('') })
    }
  })
  return lines
}

// --- HTML serialization, for measuring real layout in a browser -------------------
const VOID_ELEMENTS = new Set(['input', 'br', 'img', 'hr'])
const ATTR_MAP = { className: 'class', htmlFor: 'for' }
const KEPT_ATTRS = new Set(['className', 'id', 'type', 'value', 'placeholder', 'role', 'checked', 'disabled'])

/** Keep every `data-*` and `aria-*` attribute: the stylesheet keys off `data-hidden`, and
 *  `aria-busy` is what marks the one working control. Dropping either silently changes what
 *  the browser renders. */
function keepAttribute(name) {
  return KEPT_ATTRS.has(name) || name.startsWith('data-') || name.startsWith('aria-')
}

function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function toHtml(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return escapeHtml(String(node))
  if (Array.isArray(node)) return node.map(toHtml).join('')
  if (typeof node.type !== 'string') return ''
  const attrs = []
  for (const [key, value] of Object.entries(node.props ?? {})) {
    if (value === undefined || value === null || typeof value === 'function') continue
    if (!keepAttribute(key)) continue
    const name = ATTR_MAP[key] ?? key
    if (value === true) attrs.push(name)
    else if (value === false) continue
    else attrs.push(`${name}="${escapeHtml(String(value))}"`)
  }
  const open = `<${node.type}${attrs.length ? ` ${attrs.join(' ')}` : ''}>`
  if (VOID_ELEMENTS.has(node.type)) return open
  return `${open}${toHtml(node.children)}</${node.type}>`
}

// --- harness ----------------------------------------------------------------------
/** Default Host routes, mirroring the plugin's own reply shapes. */
export function defaultHandler(path) {
  const reply = (payload, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(payload) })
  if (path === '/dsh-gist-sync/status') return reply(STATUS_REPLY)
  if (path === '/dsh-gist-sync/saveSettings') return reply({ ...STATUS_REPLY })
  if (path === '/dsh-gist-sync/preview') {
    return reply({ ok: true, counts: { packages: 16, bundles: 19, rows: 14 }, rowsSource: 'configEditor', rows: ['a', 'b'], files: [], packages: 16, bundles: 19 })
  }
  if (path === '/dsh-gist-sync/upload') return reply({ ok: true, gistId: 'b43c3004', gistUrl: 'u', bytes: 150263, manifest: { counts: {} } })
  if (path === '/dsh-gist-sync/remote') {
    return reply({ ok: true, hasPatchFile: true, plan: { device: 'X', createdAt: '2026-12-09T10:00:00Z', missingPackages: [], outdatedPackages: [], restorableRows: ['a'], unavailableRows: [], enablementChanges: [], counts: {} } })
  }
  if (path === '/dsh-gist-sync/restore') {
    return reply({ ok: true, rowsApplied: ['a'], rowsFailed: [], pluginsEnabled: [], pluginsFailed: [], installed: [], installFailed: [], restartRequired: false })
  }
  if (path === '/dsh-gist-sync/test') {
    return reply({
      ok: true,
      gistId: 'b43c3004',
      tokenSource: 'credential',
      steps: [
        { id: 'network', status: 'ok', detail: '已连接 GitHub（120 ms）。', latencyMs: 120 },
        { id: 'token', status: 'ok', detail: 'token 有效，登录为 octocat。', login: 'octocat' },
        { id: 'gist', status: 'ok', detail: 'gist 可读写，已含本插件备份（4 个文件）。', files: ['a', 'b', 'c', 'd'], hasManifest: true },
      ],
    })
  }
  return reply({ ok: false, error: 'not found' }, 404)
}

/** Load client.js with the browser globals it expects and return a driven harness. */
export async function createHarness({ handler = defaultHandler, locale = 'zh-CN' } = {}) {
  const runtime = createRuntime()

  globalThis.window = { __ModuleLoader__: { load: (value) => { globalThis.__descriptor = value } } }
  globalThis.location = { origin: 'http://127.0.0.1:1557' }
  globalThis.document = { documentElement: { lang: locale } }

  const calls = []
  let current = handler

  // Each harness owns its fetch. `activate()` installs it as the global, so two harnesses
  // can coexist: without this the second one silently intercepts the first one's requests.
  const fetchImpl = async (url, init) => {
    const path = String(url).replace('http://127.0.0.1:1557', '')
    calls.push({ path, method: init?.method ?? 'GET', body: init?.body })
    return current(path, init)
  }
  const activate = () => {
    globalThis.fetch = fetchImpl
  }
  activate()

  const code = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  new Function('window', 'document', 'location', code)(globalThis.window, globalThis.document, globalThis.location)

  const descriptor = globalThis.__descriptor
  const clientModule = descriptor.factory((specifier) => {
    if (specifier === 'react') return runtime
    throw new Error(`unexpected require: ${specifier}`)
  })

  const registrations = []
  const localeService = {
    register: () => () => {},
    bind: () => (key) => key,
    getSnapshot: () => ({ active: locale, revision: 1 }),
  }
  const ctx = {
    locale: localeService,
    slots: {
      inject: (key, callback) => callback(),
      register: (options, component) => {
        registrations.push({ options, component })
        return () => {}
      },
    },
    effect: (callback) => {
      const dispose = callback()
      return () => { if (typeof dispose === 'function') dispose() }
    },
  }
  clientModule.apply(ctx)

  const component = registrations[0].component
  const props = { localeRuntime: localeService }

  /** Render, run pending effects, and re-render while state changed. */
  async function settle() {
    let tree
    for (let index = 0; index < 20; index += 1) {
      runtime.begin()
      tree = component(props)
      runtime.runEffects()
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (!runtime.isDirty()) break
    }
    return expand(tree)
  }

  return { component, props, calls, runtime, settle, activate, setHandler: (next) => { current = next }, registrations, clientModule, descriptor }
}
