/**
 * Regression check: a click must not flash the form.
 *
 * Two things made the page "flash" before this check existed:
 *   1. A result line inserted without a reserved slot grew the card by 30px.
 *   2. Every button dimmed (opacity 1 → .5) because each one was disabled during any
 *      action, so the whole form faded and came back on every click.
 *
 * Geometry is covered by layout-stability.mjs. This file covers appearance: pressing a
 * button may dim that one control, and must leave every other control alone.
 */
import { createHarness, buttonByText, toHtml, STATUS_REPLY } from './harness.mjs'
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

// The shipped stylesheet must not dim a disabled control unless it is the busy one.
check('a disabled control keeps full opacity', /\.gsync-btn:disabled:not\(\[aria-busy="true"\]\) \{ opacity: 1; \}/.test(css))
check('only the busy control dims', /\.gsync-btn\[aria-busy="true"\] \{ opacity: \.65;/.test(css))

const page = (body) => `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
  html,body{margin:0;padding:0;background:#1b1d21;font-family:"Segoe UI",system-ui,sans-serif;}
  :root{--dsw-alias-bg-base:#1b1d21;--dsw-alias-bg-layer-1:#232529;--dsw-alias-bg-layer-2:#2b2e33;
    --dsw-alias-border-l1:#33373d;--dsw-alias-border-l2:#444a52;--dsw-alias-label-primary:#e6e6e6;
    --dsw-alias-label-secondary:#9aa3ad;--dsw-alias-brand-primary:#e0785a;
    --dsw-alias-state-success-primary:#4caf7d;--dsw-alias-state-warn-primary:#e0a33e;--dsw-alias-state-error-primary:#e05c5c;}
  #panel{padding:16px 20px;}
  ${css}
</style></head><body><div id="panel">${body}</div></body></html>`

/** Capture idle → busy → done markup for one action, holding the reply for a real busy frame. */
async function capture(pressLabel) {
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
    if (path === '/dsh-gist-sync/upload') return reply({ ok: true, gistId: 'g', gistUrl: 'u', bytes: 150263, manifest: { counts: {} } })
    if (path === '/dsh-gist-sync/preview') return reply({ ok: true, counts: {}, rowsSource: 'configEditor', rows: [], files: [], packages: 0, bundles: 0 })
    if (path === '/dsh-gist-sync/remote') return reply({ ok: true, hasPatchFile: false, plan: { device: 'X', createdAt: null, missingPackages: [], outdatedPackages: [], restorableRows: [], unavailableRows: [], enablementChanges: [], counts: {} } })
    return reply({ ok: true, rowsApplied: [], rowsFailed: [], pluginsEnabled: [], pluginsFailed: [], installed: [], installFailed: [], restartRequired: false })
  })

  const pending = button.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  const busy = toHtml(await harness.settle())
  release()
  await pending
  const done = toHtml(await harness.settle())
  return { idle, busy, done, label: pressLabel }
}

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu'],
  defaultViewport: { width: 760, height: 640, deviceScaleFactor: 1 },
})
const tmp = join(process.env.TEMP ?? '.', `gsync-flash-${Date.now()}.html`)

/** Opacity per button, in DOM order. */
async function opacities(html) {
  await writeFile(tmp, page(html), 'utf8')
  const tab = await browser.newPage()
  await tab.goto(`file:///${tmp.replace(/\\/g, '/')}`, { waitUntil: 'load' })
  const result = await tab.evaluate(() =>
    [...document.querySelectorAll('button')].map((node) => ({
      // The visible label is the one not marked hidden.
      label: [...node.querySelectorAll('.gsync-btn-labels > span')]
        .filter((span) => span.dataset.hidden !== 'true')
        .map((span) => span.textContent)
        .join(''),
      opacity: getComputedStyle(node).opacity,
      busy: node.getAttribute('aria-busy') === 'true',
    })),
  )
  await tab.close()
  return result
}

try {
  for (const label of ['保存设置', '上传到 gist', '读取 gist 内容并比对']) {
    const states = await capture(label)
    const idle = await opacities(states.idle)
    const busy = await opacities(states.busy)
    const done = await opacities(states.done)

    const pressed = busy.findIndex((node) => node.busy)
    check(`${label}: exactly one control is marked busy`, pressed >= 0 && busy.filter((n) => n.busy).length === 1, JSON.stringify(busy.filter((n) => n.busy).map((n) => n.label)))

    // Every other control keeps its exact appearance while the action runs.
    const othersChanged = busy
      .map((node, index) => ({ node, before: idle[index] }))
      .filter(({ node, before }, index) => index !== pressed && before && node.opacity !== before.opacity)
    check(`${label}: no other control dims while busy`, othersChanged.length === 0, JSON.stringify(othersChanged.map(({ node }) => `${node.label} ${node.opacity}`)))

    // After the action settles, everything is back to full strength.
    const afterChanged = done.filter((node, index) => idle[index] && node.opacity !== idle[index].opacity)
    check(`${label}: every control is opaque again when done`, afterChanged.length === 0, JSON.stringify(afterChanged.map((n) => `${n.label} ${n.opacity}`)))
  }
} finally {
  await browser.close()
  await rm(tmp, { force: true })
}

console.log(failures.length === 0 ? '\nNO VISUAL FLASH' : `\n${failures.length} FLASH(ES) DETECTED`)
if (failures.length > 0) process.exitCode = 1
