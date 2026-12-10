/**
 * Load the browser half exactly as the DSH module loader does: a stubbed
 * `window.__ModuleLoader__.load` captures the descriptor, then the factory runs with a
 * stubbed `require` and a stubbed Client context. Verifies the registration the real page
 * would make, without a browser.
 */
const failures = []
function check(name, condition, detail) {
  if (condition) console.log(`ok   ${name}`)
  else {
    failures.push(`${name}${detail === undefined ? '' : `: ${detail}`}`)
    console.log(`FAIL ${name}${detail === undefined ? '' : `: ${detail}`}`)
  }
}

const { readFile } = await import('node:fs/promises')

// --- stub the browser globals the module touches --------------------------------
let descriptor
globalThis.window = {
  __ModuleLoader__: {
    load(value) {
      descriptor = value
    },
  },
}
globalThis.location = { origin: 'http://127.0.0.1:1557' }
globalThis.document = { documentElement: { lang: 'zh-CN' } }

const React = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useRef: (initial) => ({ current: initial }),
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  Fragment: 'Fragment',
}
const code = await readFile(new URL('../client.js', import.meta.url), 'utf8')
// The bundle is a plain script, not an ES module; evaluate it with the stubs in scope.
new Function('window', 'document', 'location', code)(globalThis.window, globalThis.document, globalThis.location)

check('registers a loader descriptor', descriptor !== undefined)
check('uses the package name as the loader id', descriptor?.id === 'dsh-gist-sync', descriptor?.id)

const clientModule = descriptor.factory((specifier) => {
  if (specifier === 'react') return React
  throw new Error(`unexpected require: ${specifier}`)
})
check('exports inject and apply', Array.isArray(clientModule.inject) && typeof clientModule.apply === 'function')
check('injects slots and locale', JSON.stringify(clientModule.inject) === JSON.stringify(['slots', 'locale']), JSON.stringify(clientModule.inject))

// --- stub the Client context -----------------------------------------------------
const registrations = []
const injections = []
const localeDicts = []
const effects = []

const locale = {
  register(namespace, id, dict) {
    localeDicts.push({ namespace, id, keys: Object.keys(dict).length })
    return () => {}
  },
  bind: () => (key) => key,
  getSnapshot: () => ({ active: 'zh-CN', revision: 1 }),
}

const slots = {
  inject(key, callback) {
    injections.push(key)
    return callback()
  },
  register(options, component) {
    registrations.push({ options, component })
    return () => {}
  },
}

const ctx = {
  locale,
  slots,
  effect(callback, label) {
    effects.push(label)
    const dispose = callback()
    return () => { if (typeof dispose === 'function') dispose() }
  },
}

clientModule.apply(ctx)

check('registers the three locale dictionaries', localeDicts.length === 3, JSON.stringify(localeDicts))
check('registers zh and en namespaces', localeDicts.every((item) => item.namespace === 'dsh-gist-sync'))
check('injects the settings section slot', injections.includes('settings.section'), JSON.stringify(injections))
check('registers one settings section', registrations.length === 1, String(registrations.length))

const registration = registrations[0]
check('registers under settings.section', registration?.options?.name === 'settings.section')
check('uses a fresh id', registration?.options?.id === 'dsh-gist-sync', registration?.options?.id)
check('places the section after Prompt Refine', registration?.options?.order === 60, String(registration?.options?.order))
check('localizes the tab label', typeof registration?.options?.label === 'function' && registration.options.label() === 'Gist 同步', String(registration?.options?.label?.()))
check('declares a locale namespace', registration?.options?.locale === 'dsh-gist-sync')
check('injects the locale runtime', typeof registration?.options?.inject === 'function' && typeof registration.options.inject().localeRuntime === 'object')
check('registers a component', typeof registration?.component === 'function')

// --- the component renders without a Host response -------------------------------
const tree = registration.component({ localeRuntime: locale })
check('renders a tree before the Host answers', tree !== undefined && tree !== null)
const text = JSON.stringify(tree)
check('shows a loading line first', /正在读取状态/.test(text), text.slice(0, 200))
check('renders a style element', /gsync-root/.test(text))

// --- per-section feedback -------------------------------------------------------
// A single page-bottom notice was easy to miss, so each section renders its own line. The
// line sits in a fixed-height slot, so showing a result never shifts the page.
// The only `notice ? h(Status…)` left is inside NoticeSlot itself, which is correct.
check('no bare page-bottom notice remains', !/^\s+notice \? h\(Status/m.test(code))
check('settings section carries a notice slot', /h\(NoticeSlot, \{ notice: notices\.settings \}\)/.test(code))
check('upload section carries a notice slot', /h\(NoticeSlot, \{ notice: notices\.upload \}\)/.test(code))
check('restore section carries a notice slot', /h\(NoticeSlot, \{ notice: notices\.restore \}\)/.test(code))
check('the notice slot reserves its height', /\.gsync-notice-slot \{ min-height: 18px; \}/.test(code))
// A button's width must not follow its label, or pressing it reflows the row around it.
check('button labels are stacked in one cell', /\.gsync-btn-labels \{ display: inline-grid; \}/.test(code))
check('inactive labels keep their box', /span\[data-hidden="true"\] \{ visibility: hidden; \}/.test(code))
// A filled button must keep its own fill on hover: themes that map bg-layer-2 to white
// would otherwise paint white text on white and the control would look empty.
check('the hover tint skips filled buttons', /\.gsync-btn:not\(\.primary\):hover/.test(code))
check('filled buttons do not take the surface tint on hover', !/\.gsync-btn:hover:not\(:disabled\) \{ background: var\(--dsw-alias-bg-layer-2\); \}/.test(code))

for (const key of ['section.saved', 'section.cleared', 'upload.ok', 'preview.ready', 'restore.read', 'restore.done']) {
  const zhHit = new RegExp(`'${key.replace(/\./g, '\\.')}':`).test(code)
  check(`dictionary defines ${key}`, zhHit)
}

// Both dictionaries must define the same key set, or one language silently shows a raw key.
const zhBlock = code.slice(code.indexOf('zh: {'), code.indexOf('en: {'))
const enBlock = code.slice(code.indexOf('en: {'), code.indexOf('const LOCALE_IDS'))
const keysOf = (block) => [...block.matchAll(/'([a-zA-Z][\w.]*)':/g)].map((m) => m[1]).sort()
const zhKeys = keysOf(zhBlock)
const enKeys = keysOf(enBlock)
const missingInEn = zhKeys.filter((key) => !enKeys.includes(key))
const missingInZh = enKeys.filter((key) => !zhKeys.includes(key))
check('en defines every zh key', missingInEn.length === 0, JSON.stringify(missingInEn))
check('zh defines every en key', missingInZh.length === 0, JSON.stringify(missingInZh))

// --- English label ---------------------------------------------------------------
const enLocale = { ...locale, getSnapshot: () => ({ active: 'en', revision: 1 }) }
const enCtx = { ...ctx, locale: enLocale, slots: { inject: (key, cb) => cb(), register: (options) => { registrations.push({ options, component: null }); return () => {} } } }
registrations.length = 0
clientModule.apply(enCtx)
check('localizes the tab label in English', registrations[0]?.options?.label?.() === 'Gist sync', String(registrations[0]?.options?.label?.()))

console.log(failures.length === 0 ? '\nALL CLIENT CHECKS PASSED' : `\n${failures.length} CHECK(S) FAILED`)
if (failures.length > 0) process.exitCode = 1
