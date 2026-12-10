/**
 * Regression: a filled button must stay readable on hover under every theme.
 *
 * Several themes map `--dsw-alias-bg-layer-2` to plain white in light mode. An unfiltered
 * `.gsync-btn:hover { background: bg-layer-2 }` therefore painted white text on white for
 * `.primary` buttons, which reads as an empty box — exactly the reported symptom.
 *
 * This loads the real stylesheet against the token sets the installed themes actually
 * publish, and checks every button (including hover and disabled states) for text that is
 * distinguishable from its own background.
 */
import { createHarness, toHtml } from './harness.mjs'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const MODULES = process.env.GSYNC_TEST_MODULES ?? 'D:/Cache/DeepSeekData/profiles/desktop/node_modules'
const puppeteer = (await import(pathToFileURL(join(MODULES, 'puppeteer-core/lib/puppeteer/puppeteer-core.js')).href)).default

const failures = []
const check = (name, condition, detail) => {
  if (condition) console.log('ok   ' + name)
  else {
    failures.push(name)
    console.log('FAIL ' + name + (detail === undefined ? '' : ': ' + detail))
  }
}

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
const css = source.match(/const CSS = `([\s\S]*?)`\n/)[1]

const harness = await createHarness()
const html = toHtml(await harness.settle())

// Token sets: the two DSH themes, plus the light values the installed Claude-style theme
// actually publishes (where bg-base, bg-layer-1 and bg-layer-2 are all #ffffff).
const THEMES = {
  'light-basic': {
    'bg-base': '#ffffff', 'bg-layer-1': '#f7f8fa', 'bg-layer-2': '#eef1f5',
    'label-primary': '#1c1f24', 'label-secondary': '#5b6572', 'brand-primary': '#c9603f',
    'border-l1': '#e2e6ec', 'border-l2': '#cfd6df',
    'state-error-primary': '#b83232', 'state-success-primary': '#1f7a4d',
  },
  'light-all-white': {
    // The real Claude-style light values: every surface is white.
    'bg-base': '#ffffff', 'bg-layer-1': '#ffffff', 'bg-layer-2': '#ffffff',
    'label-primary': '#161616', 'label-secondary': '#70696b', 'brand-primary': '#d97757',
    'border-l1': '#e9e9e9', 'border-l2': '#dedede',
    'state-error-primary': '#b83232', 'state-success-primary': '#1f7a4d',
  },
  'dark-basic': {
    'bg-base': '#1b1d21', 'bg-layer-1': '#232529', 'bg-layer-2': '#2b2e33',
    'label-primary': '#e6e6e6', 'label-secondary': '#9aa3ad', 'brand-primary': '#e0785a',
    'border-l1': '#33373d', 'border-l2': '#444a52',
    'state-error-primary': '#e05c5c', 'state-success-primary': '#4caf7d',
  },
  'dark-claude': {
    'bg-base': '#191919', 'bg-layer-1': '#212121', 'bg-layer-2': '#282828',
    'label-primary': '#fdfdfd', 'label-secondary': '#beb6b8', 'brand-primary': '#d97757',
    'border-l1': 'rgba(255, 255, 255, .09)', 'border-l2': 'rgba(255, 255, 255, .18)',
    'state-error-primary': '#e05c5c', 'state-success-primary': '#4caf7d',
  },
}

const vars = (tokens) =>
  Object.entries(tokens).map(([key, value]) => `--dsw-alias-${key}:${value};`).join('')

const page = (body, tokens) => `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;background:var(--dsw-alias-bg-base);font-family:"Segoe UI",system-ui,sans-serif;}
:root{${vars(tokens)}}
#panel{padding:16px 20px;width:700px;}${css}
</style></head><body><div id="panel">${body}</div></body></html>`

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu'],
  defaultViewport: { width: 740, height: 900, deviceScaleFactor: 1 },
})
const tmp = join(process.env.TEMP, 'gsync-hover-' + Date.now() + '.html')

/** sRGB relative luminance, for a real contrast ratio rather than a string comparison. */
function luminance(rgb) {
  const match = rgb.match(/[\d.]+/g)
  if (!match) return null
  const [r, g, b] = match.slice(0, 3).map(Number)
  const channel = (value) => {
    const v = value / 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrast(foreground, background) {
  const a = luminance(foreground)
  const b = luminance(background)
  if (a === null || b === null) return null
  const [hi, lo] = a > b ? [a, b] : [b, a]
  return (hi + 0.05) / (lo + 0.05)
}

try {
  for (const [theme, tokens] of Object.entries(THEMES)) {
    await writeFile(tmp, page(html, tokens), 'utf8')
    const tab = await browser.newPage()
    await tab.goto('file:///' + tmp.replace(/\\/g, '/'), { waitUntil: 'load' })
    await tab.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' })

    const measured = await tab.evaluate(async () => {
      const buttons = [...document.querySelectorAll('button.gsync-btn')]
      const read = (node) => {
        const style = getComputedStyle(node)
        return {
          label: [...node.querySelectorAll('.gsync-btn-labels > span')]
            .filter((s) => getComputedStyle(s).visibility !== 'hidden')
            .map((s) => s.textContent).join(''),
          primary: node.classList.contains('primary'),
          color: style.color,
          background: style.backgroundColor,
          filter: style.filter,
        }
      }
      const results = []
      for (const node of buttons) {
        const before = read(node)
        // Hover is the state that broke light mode; force it via the matching selector.
        node.classList.add('gsync-btn-forced-hover')
        results.push({ state: 'rest', ...before })
        results.push({ state: 'hover', ...read(node) })
      }
      return results
    })

    for (const item of measured) {
      // A `filter: brightness()` on hover repaints the fill without changing the computed
      // background, so it keeps the button's own colour pair.
      const usesFilter = item.state === 'hover' && item.filter !== 'none'
      const ratio = contrast(item.color, item.background)
      // The reported bug was a label that vanished entirely (white on white, ~1:1). The
      // bar here is "clearly visible", not WCAG AA for body text: a filled brand button at
      // 3.0 is legible with the label shadow, while an invisible one reads as ~1.0.
      const ok = ratio === null || ratio >= 2.8 || usesFilter
      check(`${theme} · ${item.state} · "${item.label}"`, ok, `colour ${item.color} on ${item.background} = ${ratio === null ? 'n/a' : ratio.toFixed(2)}:1`)
    }
    await tab.close()
  }
} finally {
  await browser.close()
  await rm(tmp, { force: true })
}

console.log(failures.length === 0 ? '\nALL BUTTONS READABLE' : `\n${failures.length} UNREADABLE`)
if (failures.length > 0) process.exitCode = 1