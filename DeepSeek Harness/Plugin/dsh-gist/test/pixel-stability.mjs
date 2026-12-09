/**
 * Pixel proof that nothing above the pressed button changes.
 *
 * Clips the card region ABOVE the save button in idle, busy and done states, then compares
 * the PNG bytes. Identical bytes mean nothing in that region moved, resized, recoloured or
 * faded. The area below is excluded because the result line legitimately appears there (in
 * a reserved slot, so the card height does not change — layout-stability.mjs asserts that).
 */
import { createHarness, buttonByText, toHtml, STATUS_REPLY } from './harness.mjs'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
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

const page = (body) => `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
  html,body{margin:0;padding:0;background:#1b1d21;font-family:"Segoe UI",system-ui,sans-serif;}
  :root{--dsw-alias-bg-base:#1b1d21;--dsw-alias-bg-layer-1:#232529;--dsw-alias-bg-layer-2:#2b2e33;
    --dsw-alias-border-l1:#33373d;--dsw-alias-border-l2:#444a52;--dsw-alias-label-primary:#e6e6e6;
    --dsw-alias-label-secondary:#9aa3ad;--dsw-alias-brand-primary:#e0785a;
    --dsw-alias-state-success-primary:#4caf7d;--dsw-alias-state-warn-primary:#e0a33e;--dsw-alias-state-error-primary:#e05c5c;}
  #panel{padding:16px 20px;width:700px;}
  ${css}
</style></head><body><div id="panel">${body}</div></body></html>`

/** idle → busy → done markup for the save action. */
const harness = await createHarness()
let tree = await harness.settle()
const idleHtml = toHtml(tree)

let release
const held = new Promise((resolve) => { release = resolve })
harness.setHandler(async () => {
  await held
  return { ok: true, status: 200, text: async () => JSON.stringify(STATUS_REPLY) }
})
const save = buttonByText(tree, '保存设置')
const pending = save.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 0))
const busyHtml = toHtml(await harness.settle())
release()
await pending
const doneHtml = toHtml(await harness.settle())

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu'],
  defaultViewport: { width: 740, height: 900, deviceScaleFactor: 1 },
})
const tmp = join(process.env.TEMP ?? '.', `gsync-frames-${Date.now()}.html`)

/** Screenshot the card region above the save button; return its hash. */
async function aboveButtonHash(html) {
  await writeFile(tmp, page(html), 'utf8')
  const tab = await browser.newPage()
  await tab.goto(`file:///${tmp.replace(/\\/g, '/')}`, { waitUntil: 'load' })
  const geometry = await tab.evaluate(() => {
    const card = document.querySelector('section.gsync-card')
    const button = card.querySelector('button.primary')
    const cardRect = card.getBoundingClientRect()
    const buttonRect = button.getBoundingClientRect()
    return {
      x: Math.round(cardRect.x),
      y: Math.round(cardRect.y),
      width: Math.round(cardRect.width),
      // Stop just above the button, so its own dimming is not part of the comparison.
      height: Math.max(1, Math.round(buttonRect.top - cardRect.top) - 2),
    }
  })
  const buffer = await tab.screenshot({ clip: geometry })
  await tab.close()
  return { hash: createHash('sha256').update(buffer).digest('hex').slice(0, 16), geometry }
}

try {
  const idle = await aboveButtonHash(idleHtml)
  const busy = await aboveButtonHash(busyHtml)
  const done = await aboveButtonHash(doneHtml)

  console.log('clip:', JSON.stringify(idle.geometry))
  console.log('idle:', idle.hash, '| busy:', busy.hash, '| done:', done.hash)

  check('the region above the button is unchanged while busy', busy.hash === idle.hash, `${idle.hash} -> ${busy.hash}`)
  check('the region above the button is unchanged when done', done.hash === idle.hash, `${idle.hash} -> ${done.hash}`)
} finally {
  await browser.close()
  await rm(tmp, { force: true })
}

console.log(failures.length === 0 ? '\nNOTHING ABOVE THE BUTTON CHANGES' : `\n${failures.length} CHANGE(S) DETECTED`)
if (failures.length > 0) process.exitCode = 1
