/**
 * Interaction check for the settings form's per-section feedback.
 *
 * Renders the real component from client.js against a stubbed Host (a fake `fetch` that
 * answers the plugin's own routes), then drives clicks and asserts where each result line
 * appears. This is the behaviour a person sees: press Save, and the confirmation shows up
 * right under that button — without shifting anything else on the page.
 */
import {
  createHarness,
  sections,
  findButtons,
  buttonByText,
  visibleTextOf,
  statusLines,
  STATUS_REPLY,
} from './harness.mjs'

const failures = []
function check(name, condition, detail) {
  if (condition) console.log(`ok   ${name}`)
  else {
    failures.push(`${name}${detail === undefined ? '' : `: ${detail}`}`)
    console.log(`FAIL ${name}${detail === undefined ? '' : `: ${detail}`}`)
  }
}

const harness = await createHarness()
const { calls } = harness
let tree = await harness.settle()

/** Buttons the user can actually press, by their readable label. */
const labels = () => findButtons(tree).map((node) => visibleTextOf(node).trim()).filter(Boolean)

// --- initial state -----------------------------------------------------------------
const cards = sections(tree)
check('renders four sections', cards.length === 4, String(cards.length))

// The settings card always shows where the token stands, and the upload card always shows
// when it last ran; those are standing state, not the result of a click. Feedback lines are
// the ones added by `notify`, so count only those.
const standing = new Set(['已保存：', '未保存', '尚未上传', '上次上传：', '未配置'])
const actionLines = (card) => statusLines(card).filter((line) => ![...standing].some((prefix) => line.text.startsWith(prefix)))
check('no action result before any click', cards.every((card) => actionLines(card).length === 0), JSON.stringify(cards.map(actionLines)))
check('settings card shows the standing token state', (() => {
  // With a token saved the field itself shows the mask; the old "已保存：…" line is gone.
  const field = (() => {
    let found
    const visit = (node) => {
      if (!node || typeof node !== 'object') return
      if (Array.isArray(node)) { node.forEach(visit); return }
      if (node.type === 'input' && node.props?.['data-saved'] === 'true') found = node
      ;(node.children ?? []).forEach(visit)
    }
    visit(tree)
    return found
  })()
  return field !== undefined && /ghp_YV\u25CF+DFWU/.test(String(field.props.placeholder))
})(), 'the saved token is not shown in the field')

// The mask is a placeholder, never a value: the field must stay empty so a submitted
// payload cannot carry the mask back to the Host as if it were a real token.
const tokenField = (() => {
  let found
  const visit = (node) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(visit); return }
    if (node.type === 'input' && node.props?.['aria-label'] === 'GitHub token') found = node
    ;(node.children ?? []).forEach(visit)
  }
  visit(tree)
  return found
})()
check('the token field renders', tokenField !== undefined)
check('the token field value stays empty', tokenField?.props.value === '', JSON.stringify(tokenField?.props.value))
check('the saved token is a placeholder, not a value', /^ghp_YV\u25CF+DFWU$/.test(String(tokenField?.props.placeholder)), String(tokenField?.props.placeholder))
check('the duplicate saved line is gone', !statusLines(cards[0]).some((line) => /已保存：/.test(line.text)), JSON.stringify(statusLines(cards[0])))

// --- press Save ---------------------------------------------------------------------
const save = buttonByText(tree, '保存设置')
check('finds the save button', save !== undefined, JSON.stringify(labels()))
await save.props.onClick()
tree = await harness.settle()
let after = sections(tree)
check('settings section shows the save confirmation', actionLines(after[0]).some((line) => /设置已保存/.test(line.text)), JSON.stringify(actionLines(after[0])))
check('save confirmation is a success tone', actionLines(after[0]).some((line) => line.tone === 'ok'))
check('other sections stay quiet after saving', actionLines(after[1]).length === 0 && actionLines(after[2]).length === 0, JSON.stringify([actionLines(after[1]), actionLines(after[2])]))

// Saving with an untouched field must not send the mask (or any token) back to the Host.
const saveCalls = calls.filter((item) => item.path === '/dsh-gist-sync/saveSettings')
const lastSave = saveCalls[saveCalls.length - 1]
const sentBody = String(lastSave?.body ?? '')
check('saving sends no token when the field is untouched', !/"token"/.test(sentBody), sentBody.slice(0, 200))
check('saving never sends the mask as a token', !sentBody.includes('\u25CF'), sentBody.slice(0, 200))

// The result line lives in a reserved slot, so its appearance must not change the height of
// the card or of anything below it. That is what made the page "jump" on save.
const slotHeights = (root) => {
  const heights = []
  const visit = (node) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(visit); return }
    if (node.props?.className === 'gsync-notice-slot') heights.push(true)
    ;(node.children ?? []).forEach(visit)
  }
  visit(root)
  return heights.length
}
check('every acting section reserves a notice slot', slotHeights(tree) >= 3, String(slotHeights(tree)))

// --- preview is a disclosure that must also collapse --------------------------------
await buttonByText(tree, '查看这次会备份什么').props.onClick()
tree = await harness.settle()
after = sections(tree)
check('upload section reports the preview', actionLines(after[1]).some((line) => /预览完成/.test(line.text)), JSON.stringify(actionLines(after[1])))
check('the button offers to collapse', buttonByText(tree, '收起预览') !== undefined, JSON.stringify(labels()))

const beforeCollapse = calls.filter((item) => item.path === '/dsh-gist-sync/preview').length
await buttonByText(tree, '收起预览').props.onClick()
tree = await harness.settle()
after = sections(tree)
check('collapsing removes the preview result line', !actionLines(after[1]).some((line) => /预览完成/.test(line.text)), JSON.stringify(actionLines(after[1])))
check('the button offers to expand again', buttonByText(tree, '查看这次会备份什么') !== undefined, JSON.stringify(labels()))
check('collapsing makes no request', calls.filter((item) => item.path === '/dsh-gist-sync/preview').length === beforeCollapse)

await buttonByText(tree, '查看这次会备份什么').props.onClick()
tree = await harness.settle()
check('preview can be reopened', /预览完成/.test(JSON.stringify(sections(tree)[1])))

// --- upload --------------------------------------------------------------------------
await buttonByText(tree, '上传到 gist').props.onClick()
tree = await harness.settle()
after = sections(tree)
check('upload section reports the upload', actionLines(after[1]).some((line) => /已上传 150263 字节/.test(line.text)), JSON.stringify(actionLines(after[1])))
check('settings line survived the upload', actionLines(after[0]).some((line) => /设置已保存/.test(line.text)), JSON.stringify(actionLines(after[0])))

// --- read the gist, then restore ------------------------------------------------------
await buttonByText(tree, '读取 gist 内容并比对').props.onClick()
tree = await harness.settle()
after = sections(tree)
check('restore section reports the read', actionLines(after[2]).some((line) => /已读取远端备份/.test(line.text)), JSON.stringify(actionLines(after[2])))
check('the comparison is shown', buttonByText(tree, '执行还原') !== undefined, JSON.stringify(labels()))
check('the read button offers to collapse', buttonByText(tree, '收起比对结果') !== undefined, JSON.stringify(labels()))

const readsBefore = calls.filter((item) => item.path === '/dsh-gist-sync/remote').length
await buttonByText(tree, '收起比对结果').props.onClick()
tree = await harness.settle()
after = sections(tree)
check('collapsing hides the restore action', buttonByText(tree, '执行还原') === undefined, JSON.stringify(labels()))
check('collapsing hides the patch overwrite', buttonByText(tree, '覆盖 patch 文件') === undefined, JSON.stringify(labels()))
check('collapsing clears the read result line', !actionLines(after[2]).some((line) => /已读取远端备份/.test(line.text)), JSON.stringify(actionLines(after[2])))
check('collapsing makes no read request', calls.filter((item) => item.path === '/dsh-gist-sync/remote').length === readsBefore)
check('the read button offers to expand again', buttonByText(tree, '读取 gist 内容并比对') !== undefined)

await buttonByText(tree, '读取 gist 内容并比对').props.onClick()
tree = await harness.settle()
check('the comparison can be reopened', buttonByText(tree, '执行还原') !== undefined)

await buttonByText(tree, '执行还原').props.onClick()
tree = await harness.settle()
after = sections(tree)
check('restore section reports the result', actionLines(after[2]).some((line) => /还原完成：写回 1 行/.test(line.text)), JSON.stringify(actionLines(after[2])))

// --- a failing action surfaces its error in its own section ----------------------------
harness.setHandler((path) => {
  if (path === '/dsh-gist-sync/upload') {
    return { ok: false, status: 502, text: async () => JSON.stringify({ ok: false, error: 'GitHub 401：Bad credentials（token 无效或已过期）' }) }
  }
  if (path === '/dsh-gist-sync/status') {
    return { ok: true, status: 200, text: async () => JSON.stringify(STATUS_REPLY) }
  }
  return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) }
})
await buttonByText(tree, '上传到 gist').props.onClick()
tree = await harness.settle()
after = sections(tree)
const failLines = actionLines(after[1])
check('a failure shows in the acting section', failLines.some((line) => /Bad credentials/.test(line.text)), JSON.stringify(failLines))
check('a failure uses the error tone', failLines.some((line) => line.tone === 'error'), JSON.stringify(failLines))

// --- a typed token can be tested before it is saved ----------------------------------
// The test button must work with a draft token alone, and the draft must be what the Host
// receives. This needs a fresh harness: the page has to mount with NO saved token, and an
// already-mounted component will not re-read status just because the handler changed.
{
  const draftHarness = await createHarness({
    handler: (path) => {
      if (path === '/dsh-gist-sync/status') {
        return { ok: true, status: 200, text: async () => JSON.stringify({ ...STATUS_REPLY, hasToken: false, maskedToken: '', gistId: '', gistUrl: '' }) }
      }
      if (path === '/dsh-gist-sync/test') {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            ok: true,
            tokenSource: 'draft',
            gistId: '',
            steps: [{ id: 'token', status: 'ok', detail: 'token 有效，登录为 draftuser。', login: 'draftuser' }],
          }),
        }
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) }
    },
  })
  let draftTree = await draftHarness.settle()

  const findField = (root) => {
    let found
    const visit = (node) => {
      if (!node || typeof node !== 'object') return
      if (Array.isArray(node)) { node.forEach(visit); return }
      if (node.type === 'input' && node.props?.['aria-label'] === 'GitHub token') found = node
      ;(node.children ?? []).forEach(visit)
    }
    visit(root)
    return found
  }
  const testButtonOf = (root) => findButtons(root).find((node) => visibleTextOf(node).includes('测试连通性'))

  const field = findField(draftTree)
  check('the token field is present with no saved token', field !== undefined)
  check('the test button is disabled with no token and no draft', testButtonOf(draftTree)?.props.disabled === true, JSON.stringify(testButtonOf(draftTree)?.props))

  // Type a draft token the way a person would, without saving.
  await field.props.onChange({ target: { value: 'ghp_draft000000000000000000000000000000' } })
  draftTree = await draftHarness.settle()
  check('typing a token enables the test button', testButtonOf(draftTree)?.props.disabled === false, JSON.stringify(testButtonOf(draftTree)?.props))

  const before = draftHarness.calls.filter((item) => item.path === '/dsh-gist-sync/test').length
  await testButtonOf(draftTree).props.onClick()
  draftTree = await draftHarness.settle()

  const testCalls = draftHarness.calls.filter((item) => item.path === '/dsh-gist-sync/test')
  check('pressing test issues a test request', testCalls.length === before + 1, `${before} -> ${testCalls.length}`)
  const sent = String(testCalls[testCalls.length - 1]?.body ?? '')
  check('the draft token is what gets tested', /ghp_draft0{2,}/.test(sent), sent.slice(0, 120))
  check('testing a draft saves nothing', !draftHarness.calls.some((item) => item.path === '/dsh-gist-sync/saveSettings'), JSON.stringify(draftHarness.calls.map((c) => c.path)))
  check('the report says a draft was tested', /尚未保存的 token/.test(JSON.stringify(draftTree)), 'no draft note rendered')

  // The report must sit directly under the token row it describes, above the token hints,
  // not at the bottom of the card where it read as unrelated.
  const order = (() => {
    const seen = []
    const visit = (node) => {
      if (!node || typeof node !== 'object') return
      if (Array.isArray(node)) { node.forEach(visit); return }
      if (node.type === 'input' && node.props?.['aria-label'] === 'GitHub token') seen.push('field')
      if (node.type === 'div' && node.props?.className === 'gsync-test') seen.push('report')
      if (node.type === 'small' && node.props?.className === 'gsync-hint') seen.push('hint')
      if (node.type === 'div' && node.props?.className === 'gsync-sep') seen.push('separator')
      ;(node.children ?? []).forEach(visit)
    }
    visit(draftTree)
    return seen
  })()
  check('the report renders below the token field', order.indexOf('report') > order.indexOf('field'), JSON.stringify(order))
  check('the report renders above the token hints', order.indexOf('report') < order.indexOf('hint'), JSON.stringify(order))
  check('the report renders above the separator', order.indexOf('report') < order.indexOf('separator'), JSON.stringify(order))

  // "未保存" describes the stored token, so it must not sit above a passing report for a
  // token that was just verified — that reads as "not saved" next to "all good".
  const statusTexts = []
  {
    const visit = (node) => {
      if (!node || typeof node !== 'object') return
      if (Array.isArray(node)) { node.forEach(visit); return }
      if (node.type === 'div' && node.props?.className === 'gsync-status') statusTexts.push((node.children ?? []).flat().join(''))
      ;(node.children ?? []).forEach(visit)
    }
    visit(draftTree)
  }
  check('no "未保存" line above a passing draft report', !statusTexts.includes('未保存'), JSON.stringify(statusTexts))
}

// Back to the original harness: the draft section installed its own fetch globally.
harness.activate()
// Every candidate label is laid out at once, so the control cannot resize when the text
// swaps to "正在保存…". A hidden label must not read as visible text either.
// `saveSettings` must answer with the full status shape: the component re-applies it, so a
// partial reply would corrupt the state and crash a render the real Host never triggers.
harness.setHandler((path) => {
  if (path === '/dsh-gist-sync/status') return { ok: true, status: 200, text: async () => JSON.stringify(STATUS_REPLY) }
  if (path === '/dsh-gist-sync/saveSettings') return new Promise(() => {}) // hold the busy state
  return { ok: true, status: 200, text: async () => JSON.stringify(STATUS_REPLY) }
})
void buttonByText(tree, '保存设置').props.onClick()
await new Promise((resolve) => setTimeout(resolve, 0))
tree = await harness.settle()
const busyLabels = labels()
check('the busy label is visible', busyLabels.includes('正在保存…'), JSON.stringify(busyLabels))
check('the idle label is hidden while busy', !busyLabels.includes('保存设置'), JSON.stringify(busyLabels))

console.log(failures.length === 0 ? '\nALL FEEDBACK CHECKS PASSED' : `\n${failures.length} CHECK(S) FAILED`)
if (failures.length > 0) process.exitCode = 1
