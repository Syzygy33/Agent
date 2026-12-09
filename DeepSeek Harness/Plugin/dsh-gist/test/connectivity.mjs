/**
 * Connectivity test and token mask.
 *
 * The Host's `testConnection` distinguishes four independent problems — no network, a bad
 * token, a missing gist scope, and a gist id that does not resolve — because each needs a
 * different fix. The mask uses solid circles so the hidden middle reads as redaction rather
 * than a typographic ellipsis that looks like a shortened value.
 */
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const failures = []
function check(name, condition, detail) {
  if (condition) console.log(`ok   ${name}`)
  else {
    failures.push(`${name}${detail === undefined ? '' : `: ${detail}`}`)
    console.log(`FAIL ${name}${detail === undefined ? '' : `: ${detail}`}`)
  }
}

const home = await mkdtemp(join(tmpdir(), 'gsync-home-'))
const profile = await mkdtemp(join(tmpdir(), 'gsync-profile-'))
process.env.DSH_HOME = home
process.env.DSH_PROFILE_DIR = profile
delete process.env.DSH_GIST_SYNC_TOKEN

await writeFile(join(profile, 'package.json'), JSON.stringify({ name: 'p', dependencies: {}, dsh: { profile: { bundles: [] } } }))
await writeFile(join(profile, 'cordis.patch.yml'), '')

// --- fake Host ---------------------------------------------------------------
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

// --- fake GitHub --------------------------------------------------------------
let respond = () => ({ status: 200, body: {} })
const seen = []
globalThis.fetch = async (url, init) => {
  seen.push({ url: String(url), headers: init?.headers ?? {} })
  const { status, body } = respond(String(url), init)
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) }
}

const module = await import('../index.js')
module.apply(ctx)
const route = routes[0]

function post(action, body) {
  return new Promise((resolve) => {
    const listeners = new Map()
    const req = {
      method: 'POST',
      url: `/dsh-gist-sync/${action}`,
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
      listeners.get('data')?.(Buffer.from(JSON.stringify(body ?? {})))
      listeners.get('end')?.()
    })
  })
}

function get(path) {
  return new Promise((resolve) => {
    const req = {
      method: 'GET',
      url: path,
      headers: { host: '127.0.0.1:1557', 'sec-fetch-site': 'same-origin' },
      socket: { remoteAddress: '127.0.0.1' },
      on() { return req },
    }
    let status = 0
    let payload = ''
    const res = {
      headersSent: false,
      writeHead(code) { status = code; res.headersSent = true; return res },
      end(chunk) { if (chunk) payload += chunk.toString(); resolve({ status, payload: payload === '' ? null : JSON.parse(payload) }) },
    }
    void route.handler(req, res, undefined)
  })
}

// --- 1. no token at all ---------------------------------------------------------
const noToken = await post('test', {})
check('reports a missing token', noToken.status === 200 && noToken.payload.steps.some((s) => s.id === 'token' && s.status === 'missing'), JSON.stringify(noToken.payload))
check('a missing token is not ok', noToken.payload.ok === false)

// --- 2. token present, everything healthy ---------------------------------------
// This stub Host has no credential service, so the environment fallback carries the token —
// the same path a user gets when the store is unavailable.
process.env.DSH_GIST_SYNC_TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
await post('saveSettings', { gistId: 'abc123' })
respond = (url) => {
  if (url.endsWith('/user')) return { status: 200, body: { login: 'octocat' } }
  if (url.includes('/gists/abc123')) {
    return {
      status: 200,
      body: { html_url: 'https://gist.github.com/abc123', updated_at: '2026-12-09T10:00:00Z', files: { 'dsh-profile-sync.json': { size: 10 }, 'README.md': { size: 5 } } },
    }
  }
  return { status: 404, body: { message: 'unexpected' } }
}
const healthy = await post('test', {})
check('reports ok when everything works', healthy.payload.ok === true, JSON.stringify(healthy.payload))
check('checks the network first', healthy.payload.steps[0].id === 'network' && healthy.payload.steps[0].status === 'ok')
check('names the logged-in account', /octocat/.test(healthy.payload.steps[1].detail), healthy.payload.steps[1].detail)
check('reports the gist as readable', healthy.payload.steps[2].status === 'ok' && healthy.payload.steps[2].hasManifest === true)
check('reports the file list', Array.isArray(healthy.payload.steps[2].files) && healthy.payload.steps[2].files.length === 2)
check('measures latency', Number.isFinite(healthy.payload.steps[0].latencyMs))
check('sends the token as a bearer header', seen.some((call) => String(call.headers.authorization).startsWith('Bearer ghp_')))

// --- 3. an invalid token ---------------------------------------------------------
respond = () => ({ status: 401, body: { message: 'Bad credentials' } })
const badToken = await post('test', {})
check('reports an invalid token', badToken.payload.ok === false && badToken.payload.steps.some((s) => s.id === 'token' && s.status === 'invalid'), JSON.stringify(badToken.payload))
check('an invalid token is not blamed on the network', !badToken.payload.steps.some((s) => s.id === 'network'))

// --- 4. no network ---------------------------------------------------------------
globalThis.fetch = async () => { throw new Error('getaddrinfo ENOTFOUND api.github.com') }
const offline = await post('test', {})
check('reports an unreachable network', offline.payload.steps.some((s) => s.id === 'network' && s.status === 'failed'), JSON.stringify(offline.payload))
check('an offline check is not ok', offline.payload.ok === false)

// --- 5. gist id that does not resolve --------------------------------------------
globalThis.fetch = async (url) => {
  const target = String(url)
  if (target.endsWith('/user')) return { ok: true, status: 200, text: async () => JSON.stringify({ login: 'octocat' }) }
  return { ok: false, status: 404, text: async () => JSON.stringify({ message: 'Not Found' }) }
}
const noGist = await post('test', {})
check('reports a missing gist', noGist.payload.ok === false && noGist.payload.steps.some((s) => s.id === 'gist' && s.status === 'failed'), JSON.stringify(noGist.payload))
check('the gist failure mentions access', /不存在|无权/.test(noGist.payload.steps.find((s) => s.id === 'gist').detail))
check('a bad gist id still validates the token', noGist.payload.steps.some((s) => s.id === 'token' && s.status === 'ok'))

// --- 6. no gist id yet is not a failure -------------------------------------------
await post('saveSettings', { gistId: '' })
globalThis.fetch = async (url) => {
  if (String(url).endsWith('/user')) return { ok: true, status: 200, text: async () => JSON.stringify({ login: 'octocat' }) }
  return { ok: false, status: 404, text: async () => JSON.stringify({ message: 'unexpected' }) }
}
const noId = await post('test', {})
check('an empty gist id is skipped, not failed', noId.payload.ok === true && noId.payload.steps.some((s) => s.id === 'gist' && s.status === 'skipped'), JSON.stringify(noId.payload))

// --- 6b. a draft token can be tested before it is saved ----------------------------
// This is the point of accepting a draft: verify a token without committing it first.
process.env.DSH_GIST_SYNC_TOKEN = ''
const draftToken = 'ghp_drafttoken000000000000000000000000000'
let sawDraft = null
globalThis.fetch = async (url, init) => {
  const auth = String(init?.headers?.authorization ?? '')
  if (auth === `Bearer ${draftToken}`) sawDraft = true
  if (String(url).endsWith('/user')) {
    return auth === `Bearer ${draftToken}`
      ? { ok: true, status: 200, text: async () => JSON.stringify({ login: 'draftuser' }) }
      : { ok: false, status: 401, text: async () => JSON.stringify({ message: 'Bad credentials' }) }
  }
  return { ok: false, status: 404, text: async () => JSON.stringify({ message: 'Not Found' }) }
}
await post('saveSettings', { gistId: '' })
const draft = await post('test', { token: draftToken })
check('a draft token is used for the check', sawDraft === true)
check('a draft token authenticates', draft.payload.steps.some((s) => s.id === 'token' && s.status === 'ok' && /draftuser/.test(s.detail)), JSON.stringify(draft.payload))
check('the result says a draft was used', draft.payload.tokenSource === 'draft', draft.payload.tokenSource)

// The draft must not be persisted: nothing else may now report it as the saved token.
const afterDraft = await get('/dsh-gist-sync/status')
check('a tested draft is not saved', afterDraft.payload.hasToken === false, JSON.stringify(afterDraft.payload.maskedToken))
const settingsOnDisk = JSON.parse(await readFile(join(home, 'gist-sync', 'settings.json'), 'utf8'))
check('the draft never reaches settings.json', !JSON.stringify(settingsOnDisk).includes(draftToken), JSON.stringify(settingsOnDisk).slice(0, 120))

// A bad draft reports a bad token, and must not clobber a token that is already saved.
process.env.DSH_GIST_SYNC_TOKEN = 'ghp_savedgoodtoken0000000000000000000000'
globalThis.fetch = async (url, init) => {
  const auth = String(init?.headers?.authorization ?? '')
  if (String(url).endsWith('/user')) {
    return auth === 'Bearer ghp_savedgoodtoken0000000000000000000000'
      ? { ok: true, status: 200, text: async () => JSON.stringify({ login: 'saveduser' }) }
      : { ok: false, status: 401, text: async () => JSON.stringify({ message: 'Bad credentials' }) }
  }
  return { ok: false, status: 404, text: async () => JSON.stringify({ message: 'Not Found' }) }
}
const badDraft = await post('test', { token: 'ghp_thisoneiswrong' })
check('a bad draft reports an invalid token', badDraft.payload.steps.some((s) => s.id === 'token' && s.status === 'invalid'), JSON.stringify(badDraft.payload))
const stillSaved = await get('/dsh-gist-sync/status')
check('a bad draft does not disturb the saved token', stillSaved.payload.hasToken === true && /savedgoodtoken/.test(stillSaved.payload.maskedToken.replace(/\u25CF/g, '')) === false, stillSaved.payload.maskedToken)
check('the saved token still works after a bad draft test', (() => {
  return stillSaved.payload.maskedToken.startsWith('ghp_sa') && stillSaved.payload.maskedToken.endsWith('0000')
})(), stillSaved.payload.maskedToken)

// --- 7. the token mask -------------------------------------------------------------
// Set a known token so the mask assertions do not depend on an earlier section.
process.env.DSH_GIST_SYNC_TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
const status = await get('/dsh-gist-sync/status')
const masked = status.payload.maskedToken
check('the mask uses solid circles', masked.includes('\u25CF'), JSON.stringify(masked))
check('the mask contains no ellipsis character', !masked.includes('\u2026'), JSON.stringify(masked))
check('the mask hides the middle', /^ghp_ab\u25CF+/.test(masked) && masked.endsWith('6789'), JSON.stringify(masked))
check('the mask never contains the full token', !masked.includes('ghp_abcdefghijklmnopqrstuvwxyz0123456789'))
check('the mask keeps a fixed dot count', /^ghp_ab\u25CF{12}6789$/.test(masked), JSON.stringify(masked))
// A very short token must not leak through the head/tail slices.
process.env.DSH_GIST_SYNC_TOKEN = 'abc'
const shortStatus = await get('/dsh-gist-sync/status')
check('a short token is fully masked', !shortStatus.payload.maskedToken.includes('abc'), shortStatus.payload.maskedToken)
check('a short token still shows circles', shortStatus.payload.maskedToken === '\u25CF'.repeat(8), shortStatus.payload.maskedToken)

await rm(home, { recursive: true, force: true })
await rm(profile, { recursive: true, force: true })

console.log(failures.length === 0 ? '\nALL CONNECTIVITY CHECKS PASSED' : `\n${failures.length} CHECK(S) FAILED`)
if (failures.length > 0) process.exitCode = 1
