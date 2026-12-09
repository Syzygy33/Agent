/**
 * Regression check: pressing a button must not move the page.
 *
 * Renders the real component's states through the shared harness, loads each into a
 * scrollable panel in a real browser, and asserts that pressing an action button changes
 * neither the scroll offset nor the height of anything above the result it reports.
 *
 * Growth caused by content the user explicitly asked to see (a preview list, a comparison
 * table) is expected; growth caused by a one-line result is not, because that is what makes
 * the page jump under the cursor.
 */
import { createHarness, findButtons, buttonByText, visibleTextOf, toHtml, STATUS_REPLY } from './harness.mjs'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const PROFILE_MODULES = process.env.GSYNC_TEST_MODULES ?? 'D:/Cache/DeepSeekData/profiles/desktop/node_modules'
const puppeteer = (await import(pathToFileURL(join(PROFILE_MODULES, 'puppeteer-core/lib/puppeteer/puppeteer-core.js')).href)).default

const failures = []
function check(name, condition, detail) {
  if (condition) console.log(`ok   ${name}`)
  else {
    failures.push(`${name}${detail === undefined ? '' : `: ${detail}`}`)
    console.log(`FAIL ${name}${detail === undefined ? '' : `: ${detail}`}`)
  }
}

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
const css = source.match(/const CSS = `([\s\S]*?)`\n/)[1]

function pageFor(bodyHtml) {
  return `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
    html,body{margin:0;padding:0;background:#1b1d21;font-family:"Segoe UI",system-ui,sans-serif;}
    :root{
      --dsw-alias-bg-base:#1b1d21;--dsw-alias-bg-layer-1:#232529;--dsw-alias-bg-layer-2:#2b2e33;
      --dsw-alias-border-l1:#33373d;--dsw-alias-border-l2:#444a52;
      --dsw-alias-label-primary:#e6e6e6;--dsw-alias-label-secondary:#9aa3ad;
      --dsw-alias-brand-primary:#e0785a;--dsw-alias-state-success-primary:#4caf7d;
      --dsw-alias-state-warn-primary:#e0a33e;--dsw-alias-state-error-primary:#e05c5c;
    }
    /* Mirrors the DSH settings panel: a fixed viewport with its own scrollbar. */
    #panel{height:300px;overflow-y:auto;padding:16px 20px;box-sizing:border-box;}
    ${css}
  </style></head><body><div id="panel">${bodyHtml}</div></body></html>`
}

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu'],
  defaultViewport: { width: 760, height: 520, deviceScaleFactor: 1 },
})
const htmlPath = join(process.env.TEMP ?? '.', `gsync-stable-${Date.now()}.html`)

async function measure(html, scrollTo, selector) {
  await writeFile(htmlPath, pageFor(html), 'utf8')
  const page = await browser.newPage()
  await page.goto(`file:///${htmlPath.replace(/\\/g, '/')}`, { waitUntil: 'load' })
  const result = await page.evaluate(({ scrollTarget, sel }) => {
    const panel = document.getElementById('panel')
    if (scrollTarget !== null) panel.scrollTop = scrollTarget
    const box = (node) => {
      if (!node) return null
      const rect = node.getBoundingClientRect()
      return { top: Math.round(rect.top), height: Math.round(rect.height), width: Math.round(rect.width) }
    }
    const cards = [...panel.querySelectorAll('section.gsync-card')]
    return {
      scrollTop: Math.round(panel.scrollTop),
      scrollHeight: Math.round(panel.scrollHeight),
      action: box(sel ? panel.querySelector(sel) : null),
      cards: cards.map((card) => box(card)),
    }
  }, { scrollTarget: scrollTo, sel: selector })
  await page.close()
  return result
}

/** Capture idle → busy → done for one action, holding the reply so busy is a real frame. */
async function captureStates(pressLabel) {
  const harness = await createHarness()
  let tree = await harness.settle()
  const idle = toHtml(tree)
  const button = buttonByText(tree, pressLabel)
  if (!button) throw new Error(`button not found: ${pressLabel}`)

  let release
  const held = new Promise((resolve) => { release = resolve })
  harness.setHandler(async (path) => {
    await held
    const reply = (payload) => ({ ok: true, status: 200, text: async () => JSON.stringify(payload) })
    if (path === '/dsh-gist-sync/status') return reply(STATUS_REPLY)
    if (path === '/dsh-gist-sync/saveSettings') return reply(STATUS_REPLY)
    if (path === '/dsh-gist-sync/preview') return reply({ ok: true, counts: { packages: 16, bundles: 19, rows: 14 }, rowsSource: 'configEditor', rows: ['a', 'b'], files: [], packages: 16, bundles: 19 })
    if (path === '/dsh-gist-sync/upload') return reply({ ok: true, gistId: 'g', gistUrl: 'u', bytes: 150263, manifest: { counts: {} } })
    if (path === '/dsh-gist-sync/remote') return reply({ ok: true, hasPatchFile: true, plan: { device: 'X', createdAt: '2026-12-09T10:00:00Z', missingPackages: [], outdatedPackages: [], restorableRows: ['a'], unavailableRows: [], enablementChanges: [], counts: {} } })
    return reply({ ok: true, rowsApplied: ['a'], rowsFailed: [], pluginsEnabled: [], pluginsFailed: [], installed: [], installFailed: [], restartRequired: false })
  })

  const pending = button.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  const busy = toHtml(await harness.settle())
  release()
  await pending
  const done = toHtml(await harness.settle())
  return { idle, busy, done }
}

try {
  // `inline` actions report one line and must not move anything.
  // `expanding` actions open a panel, so their own growth is expected.
  const cases = [
    { label: '保存设置', selector: 'button.primary', inline: true },
    { label: '上传到 gist', selector: 'button.primary', inline: true },
    { label: '查看这次会备份什么', selector: 'button.gsync-btn:not(.primary)', inline: false },
    { label: '读取 gist 内容并比对', selector: 'button.gsync-btn:not(.primary)', inline: false },
  ]

  for (const item of cases) {
    const states = await captureStates(item.label)
    const probe = await measure(states.idle, 0, item.selector)
    const target = Math.max(0, (probe.action?.top ?? 0) - 40)
    const idle = await measure(states.idle, target, item.selector)
    const busy = await measure(states.busy, target, item.selector)
    const done = await measure(states.done, target, item.selector)

    const tag = item.label
    // The pressed control itself must never move or resize, in either phase.
    for (const [phase, state] of [['busy', busy], ['done', done]]) {
      if (state.action && idle.action) {
        check(`${tag}: button stays put when ${phase}`, state.action.top === idle.action.top, `${idle.action.top} -> ${state.action.top}`)
        check(`${tag}: button keeps its width when ${phase}`, state.action.width === idle.action.width, `${idle.action.width} -> ${state.action.width}`)
      }
      check(`${tag}: scroll offset holds when ${phase}`, state.scrollTop === idle.scrollTop, `${idle.scrollTop} -> ${state.scrollTop}`)
    }

    if (item.inline) {
      check(`${tag}: a one-line result adds no height`, done.scrollHeight === idle.scrollHeight, `${idle.scrollHeight} -> ${done.scrollHeight}`)
      check(`${tag}: nothing above the result moves`, done.cards[0]?.top === idle.cards[0]?.top, `${idle.cards[0]?.top} -> ${done.cards[0]?.top}`)
    }
  }
} finally {
  await browser.close()
  await rm(htmlPath, { force: true })
}

console.log(failures.length === 0 ? '\nNO LAYOUT SHIFT' : `\n${failures.length} SHIFT(S) DETECTED`)
if (failures.length > 0) process.exitCode = 1
