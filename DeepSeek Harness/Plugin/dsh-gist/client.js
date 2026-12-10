/**
 * Browser half of the "dsh-gist-sync" bundle.
 *
 * Registers one `settings.section` page. Everything it does goes through the same-origin
 * routes the Host half serves under `/dsh-gist-sync`; the browser never sees the token.
 */
window.__ModuleLoader__.load({
  id: 'dsh-gist-sync',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'dsh-gist-sync'
    const ROUTE = '/dsh-gist-sync'

    // ---------------------------------------------------------------------
    // Localized copy
    // ---------------------------------------------------------------------
    const LOCALES = {
      zh: {
        'nav': 'Gist 同步',
        'intro':
          '把当前 profile 装了哪些插件、每个插件的配置，备份到一个私有 GitHub Gist；换机器时一键还原。凭据不会进入备份。',
        'section.token': 'GitHub token',
        'section.tokenHint':
          '需要一个带 gist 权限的 token（classic 勾选 gist，或 fine-grained 勾选 Gists 读写）。保存在 DSH 凭据存储里，只由 Host 使用。',
        'section.tokenAbsent': '未保存',
        'section.tokenPlaceholder': 'ghp_… 或 github_pat_…',
        'section.tokenKeep': '留空则保持当前 token 不变',
        'section.clearToken': '清除 token',
        'section.test': '测试连通性',
        'section.testing': '正在测试…',
        'section.testOk': '连通性正常。',
        'section.testFailed': '连通性有问题。',
        'test.title': '测试结果',
        'test.usedDraft': '本次测试用的是输入框里尚未保存的 token（未写入存储）。',
        'test.usedEnvironment': '本次测试用的是环境变量里的 token。',
        'section.gist': 'Gist',
        'section.gistHint': '留空会在第一次上传时自动新建一个私有 gist，并把 id 记下来。',
        'section.gistPlaceholder': '例如 b43c30045381ec093ce081b2ce46cf92',
        'section.device': '设备名',
        'section.deviceHint': '写进备份里，用来分辨是哪台机器上传的。',
        'section.includePatch': '同时备份 cordis.patch.yml 原文',
        'section.includePatchHint':
          '原文保留注释和 !!js 表达式，便于人工比对；但整体覆盖会丢弃本机独有的行，所以还原时它只是独立按钮。',
        'section.auto': '定时自动上传',
        'section.autoHint': '开启后每 {hours} 小时检查一次，到期就在后台备份一次。关闭时不做任何自动操作。',
        'section.autoHours': '间隔（小时）',
        'section.save': '保存设置',
        'section.saving': '正在保存…',
        'section.saved': '设置已保存。',
        'section.cleared': '已清除 token。',
        'upload.title': '上传备份',
        'upload.preview': '查看这次会备份什么',
        'upload.previewing': '正在读取…',
        'upload.previewHide': '收起预览',
        'upload.run': '上传到 gist',
        'upload.running': '正在上传…',
        'upload.ok': '已上传 {bytes} 字节。',
        'upload.last': '上次上传：{time}',
        'upload.never': '尚未上传',
        'upload.open': '打开 gist',
        'preview.counts': '依赖包 {packages} · bundle {bundles} · 有配置的行 {rows}',
        'preview.ready': '预览完成：{rows} 行配置、{packages} 个依赖包。',
        'preview.files': '文件',
        'preview.rows': '将被备份的插件行',
        'preview.rowsEmpty': '这个 profile 没有显式的插件配置覆盖。',
        'preview.sourceEditor': '配置来源：Host 的 configEditor（权威）',
        'preview.sourcePatch': '配置来源：直接解析 patch 文件',
        'preview.sourceUnavailable': '配置来源不可用：Host 没有 configEditor，也读不到可解析的 patch。',
        'restore.title': '从 gist 还原',
        'restore.check': '读取 gist 内容并比对',
        'restore.hide': '收起比对结果',
        'restore.checking': '正在读取…',
        'restore.read': '已读取远端备份（生成于 {time}）。',
        'restore.done': '还原完成：写回 {rows} 行，{failed} 处失败。',
        'restore.checked': '远端备份生成于 {time}（{device}）。',
        'restore.missing': '本机缺少的包（{count}）',
        'restore.outdated': '版本不同的包（{count}）',
        'restore.rows': '可还原的插件行（{count}）',
        'restore.unavailable': '本机没有的插件行（{count}）',
        'restore.enablement': '启用状态会变化的插件（{count}）',
        'restore.none': '无',
        'restore.optionRows': '写回插件配置',
        'restore.optionEnabled': '同步插件启用状态',
        'restore.optionPackages': '安装本机缺少的包（会调用 pnpm，较慢）',
        'restore.run': '执行还原',
        'restore.running': '正在还原…',
        'restore.doneRows': '已写回配置的行：{count}',
        'restore.doneFailedRows': '失败的行：{count}',
        'restore.donePlugins': '已同步启用状态：{count}',
        'restore.doneInstalled': '已安装的包：{count}',
        'restore.doneInstallFailed': '安装失败的包：{count}',
        'restore.restart': '有改动需要重启 DSH 才生效。',
        'restore.patch': '用备份的 cordis.patch.yml 整体覆盖（会先留 .bak 备份）',
        'restore.patchWarn': '这是最后手段：它会用远端文件替换本机的 patch，丢掉本机独有的行。',
        'restore.patchRun': '覆盖 patch 文件',
        'restore.patchDone': '已覆盖；原文件备份在 {backup}。重启 DSH 后生效。',
        'status.title': '当前状态',
        'status.profile': 'profile',
        'status.dir': 'profile 目录',
        'status.caps': '可用能力',
        'status.capEditor': 'configEditor',
        'status.capManager': 'pluginManager',
        'status.capCredentials': '凭据存储',
        'status.yes': '有',
        'status.no': '无',
        'status.loading': '正在读取状态…',
        'status.loadFailed': '读取状态失败：{message}',
        'error.notConfigured': '先保存 token 并填写 gist id。',
      },
      en: {
        'nav': 'Gist sync',
        'intro':
          'Back up which plugins this profile has and how each row is configured to a private GitHub Gist, then restore it on another machine. Credentials never enter the backup.',
        'section.token': 'GitHub token',
        'section.tokenHint':
          'Needs a token with gist scope: classic with `gist`, or fine-grained with Gists read and write. It is stored in the DSH credential store and used only by the Host.',
        'section.tokenAbsent': 'Not set',
        'section.tokenPlaceholder': 'ghp_… or github_pat_…',
        'section.tokenKeep': 'Leave empty to keep the current token',
        'section.clearToken': 'Clear token',
        'section.test': 'Test connection',
        'section.testing': 'Testing…',
        'section.testOk': 'Everything checks out.',
        'section.testFailed': 'Something is wrong.',
        'test.title': 'Test results',
        'test.usedDraft': 'Checked the token typed in the field; it was not saved.',
        'test.usedEnvironment': 'Checked the token from the environment.',
        'section.gist': 'Gist',
        'section.gistHint': 'Leave empty and the first upload creates a private gist and remembers its id.',
        'section.gistPlaceholder': 'e.g. b43c30045381ec093ce081b2ce46cf92',
        'section.device': 'Device name',
        'section.deviceHint': 'Written into the backup so you can tell which machine uploaded it.',
        'section.includePatch': 'Also back up the raw cordis.patch.yml',
        'section.includePatchHint':
          'The raw text keeps comments and !!js expressions for manual comparison, but overwriting with it drops rows unique to this machine, so restore offers it as a separate action.',
        'section.auto': 'Scheduled automatic upload',
        'section.autoHint': 'When on, checks every {hours} hours and uploads in the background when due. Nothing happens automatically while it is off.',
        'section.autoHours': 'Interval (hours)',
        'section.save': 'Save settings',
        'section.saving': 'Saving…',
        'section.saved': 'Settings saved.',
        'section.cleared': 'Token cleared.',
        'upload.title': 'Upload a backup',
        'upload.preview': 'Preview what would be backed up',
        'upload.previewing': 'Reading…',
        'upload.previewHide': 'Hide preview',
        'upload.run': 'Upload to gist',
        'upload.running': 'Uploading…',
        'upload.ok': 'Uploaded {bytes} bytes.',
        'upload.last': 'Last upload: {time}',
        'upload.never': 'Never uploaded',
        'upload.open': 'Open gist',
        'preview.counts': 'Packages {packages} · bundles {bundles} · configured rows {rows}',
        'preview.ready': 'Preview ready: {rows} configured rows, {packages} packages.',
        'preview.files': 'Files',
        'preview.rows': 'Plugin rows to back up',
        'preview.rowsEmpty': 'This profile has no explicit plugin configuration overrides.',
        'preview.sourceEditor': 'Source: the Host configEditor (authoritative)',
        'preview.sourcePatch': 'Source: the patch file, parsed directly',
        'preview.sourceUnavailable': 'Source unavailable: no configEditor, and the patch could not be parsed.',
        'restore.title': 'Restore from the gist',
        'restore.check': 'Read the gist and compare',
        'restore.hide': 'Hide the comparison',
        'restore.checking': 'Reading…',
        'restore.read': 'Read the remote backup (created {time}).',
        'restore.done': 'Restore finished: {rows} rows written, {failed} failures.',
        'restore.checked': 'Remote backup created {time} ({device}).',
        'restore.missing': 'Packages missing here ({count})',
        'restore.outdated': 'Packages at a different version ({count})',
        'restore.rows': 'Restorable plugin rows ({count})',
        'restore.unavailable': 'Plugin rows absent here ({count})',
        'restore.enablement': 'Plugins whose enablement changes ({count})',
        'restore.none': 'None',
        'restore.optionRows': 'Write plugin configuration',
        'restore.optionEnabled': 'Sync plugin enablement',
        'restore.optionPackages': 'Install packages missing here (runs pnpm; slow)',
        'restore.run': 'Restore',
        'restore.running': 'Restoring…',
        'restore.doneRows': 'Rows written: {count}',
        'restore.doneFailedRows': 'Rows failed: {count}',
        'restore.donePlugins': 'Enablement synced: {count}',
        'restore.doneInstalled': 'Packages installed: {count}',
        'restore.doneInstallFailed': 'Package installs failed: {count}',
        'restore.restart': 'Some changes need a DSH restart to take effect.',
        'restore.patch': 'Overwrite with the backed-up cordis.patch.yml (keeps a .bak first)',
        'restore.patchWarn': 'Last resort: this replaces the local patch with the remote file and loses rows unique to this machine.',
        'restore.patchRun': 'Overwrite the patch file',
        'restore.patchDone': 'Overwritten; the previous file is at {backup}. Restart DSH to apply it.',
        'status.title': 'Current state',
        'status.profile': 'profile',
        'status.dir': 'Profile directory',
        'status.caps': 'Available capabilities',
        'status.capEditor': 'configEditor',
        'status.capManager': 'pluginManager',
        'status.capCredentials': 'Credential store',
        'status.yes': 'yes',
        'status.no': 'no',
        'status.loading': 'Reading state…',
        'status.loadFailed': 'Could not read state: {message}',
        'error.notConfigured': 'Save a token and a gist id first.',
      },
    }

    const LOCALE_IDS = ['zh', 'zh-TW', 'en']

    /** Active locale id, read defensively because a Host may expose only `getLocale`. */
    function activeLocale(locale) {
      try {
        const snapshot = typeof locale.getSnapshot === 'function' ? locale.getSnapshot() : locale.getLocale?.()
        return snapshot ? snapshot.active : undefined
      } catch {
        return undefined
      }
    }

    function resolveLocale(active) {
      const tag = String(active || '').toLowerCase().replace(/_/g, '-')
      if (!tag) return 'en'
      if (tag.startsWith('zh')) {
        if (tag.includes('hant') || tag.includes('tw') || tag.includes('hk') || tag.includes('mo')) return 'zh'
        return 'zh'
      }
      return 'en'
    }

    function translate(activeLocale) {
      const dict = LOCALES[resolveLocale(activeLocale)] || LOCALES.en
      return (key, params) => {
        const template = dict[key] ?? LOCALES.en[key] ?? key
        if (!params) return template
        return template.replace(/\{(\w+)\}/g, (whole, name) => (params[name] === undefined ? whole : String(params[name])))
      }
    }

    // ---------------------------------------------------------------------
    // HTTP helpers
    // ---------------------------------------------------------------------
    function apiUrl(path) {
      const origin = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : ''
      return `${origin}${ROUTE}${path}`
    }

    async function call(action, body) {
      const response = await fetch(apiUrl(`/${action}`), {
        method: body === undefined ? 'GET' : 'POST',
        credentials: 'same-origin',
        headers: body === undefined ? {} : { 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      const text = await response.text()
      let payload = null
      if (text !== '') {
        try {
          payload = JSON.parse(text)
        } catch {
          payload = null
        }
      }
      if (!response.ok || payload?.ok !== true) {
        throw new Error(payload?.error ?? `HTTP ${response.status}`)
      }
      return payload
    }

    // ---------------------------------------------------------------------
    // Styling
    // ---------------------------------------------------------------------
    const CSS = `
.gsync-root { display: flex; flex-direction: column; gap: 18px; max-width: 760px; }
.gsync-intro { margin: 0; color: var(--dsw-alias-label-secondary); line-height: 1.6; }
.gsync-card { border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 14px 16px; background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 12px; }
.gsync-card > h3 { margin: 0; font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.gsync-field { display: flex; flex-direction: column; gap: 5px; }
.gsync-field > label { font-size: 13px; color: var(--dsw-alias-label-primary); }
.gsync-field > small, .gsync-hint { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; }
.gsync-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.gsync-input { min-width: 0; padding: 6px 9px; font: inherit; font-size: 13px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; }
/* Only a horizontal row gives an input a width basis. Inside the column-flex field the
   same declaration would size its HEIGHT, which stretches a text box to 240px tall. */
.gsync-row > .gsync-input { flex: 1 1 240px; }
.gsync-row > .gsync-input[type="number"], .gsync-field > .gsync-input[type="number"] { flex: 0 0 auto; width: 96px; }
/* A saved token shown in the field reads as a value, not as the grey "type here" hint. */
.gsync-input[data-saved="true"]::placeholder { color: var(--dsw-alias-state-success-primary); opacity: 1; }
.gsync-input[data-saved="true"] { font-variant-ligatures: none; }
.gsync-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.gsync-btn { padding: 6px 12px; font: inherit; font-size: 13px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; cursor: pointer; }
/* The hover tint must never replace a filled button's own background: several themes map
   bg-layer-2 to plain white in light mode, which paints white text on white and makes the
   control look empty. Only unfilled variants take the hover tint. */
.gsync-btn:not(.primary):hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.gsync-btn.primary:hover:not(:disabled) { filter: brightness(1.08); }
/* Only the control that is actually working dims. Dimming every button on the page made
   the whole form flash on each click, and nothing here needs a page-wide disabled state:
   the run helper already refuses a second action while one is in flight. */
.gsync-btn[aria-busy="true"] { opacity: .65; cursor: default; }
.gsync-btn:disabled { cursor: default; }
.gsync-btn:disabled:not([aria-busy="true"]) { opacity: 1; }
.gsync-btn.primary { color: #fff; background: var(--dsw-alias-brand-primary); border-color: transparent; }
/* A brand colour is not guaranteed to be dark enough for white text: several themes
   publish a light orange, where #fff sits at the 3:1 edge. A thin dark outline keeps
   the label legible on a light fill without changing the fill itself. */
.gsync-btn.primary { text-shadow: 0 1px 1px rgba(0, 0, 0, .28); }
.gsync-btn.danger { color: var(--dsw-alias-state-error-primary); }
.gsync-check { display: flex; gap: 8px; align-items: flex-start; font-size: 13px; color: var(--dsw-alias-label-primary); cursor: pointer; }
.gsync-check > input { margin: 3px 0 0; }
.gsync-check > span { display: flex; flex-direction: column; gap: 2px; }
.gsync-status { font-size: 12px; line-height: 1.5; }
.gsync-status[data-tone="ok"] { color: var(--dsw-alias-state-success-primary); }
.gsync-status[data-tone="warn"] { color: var(--dsw-alias-state-warn-primary); }
.gsync-status[data-tone="error"] { color: var(--dsw-alias-state-error-primary); }
.gsync-status[data-tone="muted"] { color: var(--dsw-alias-label-secondary); }
/* One result line is always reserved, so showing a result never pushes the content below
   it down. Without this the whole page shifts the moment a button reports back. */
.gsync-notice-slot { min-height: 18px; }
/* Every label a button can show is laid out in the same grid cell, so its width is the
   widest label and swapping text never resizes the control. Inactive labels keep their box
   (visibility, not display) so they still contribute that width. */
.gsync-btn-labels { display: inline-grid; }
.gsync-btn-labels > span { grid-area: 1 / 1; }
.gsync-btn-labels > span[data-hidden="true"] { visibility: hidden; }
.gsync-list { margin: 0; padding-left: 18px; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary); max-height: 190px; overflow: auto; }
.gsync-list code { font-size: 12px; }
.gsync-kv { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; font-size: 12px; }
.gsync-kv > dt { color: var(--dsw-alias-label-secondary); }
.gsync-kv > dd { margin: 0; color: var(--dsw-alias-label-primary); word-break: break-all; }
.gsync-sub { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.gsync-test { display: flex; flex-direction: column; gap: 4px; }
.gsync-test-row { display: flex; gap: 8px; align-items: baseline; }
.gsync-test-glyph { flex: none; width: 12px; font-size: 12px; line-height: 1.5; text-align: center; color: var(--dsw-alias-label-secondary); }
.gsync-test-row[data-state="ok"] > .gsync-test-glyph { color: var(--dsw-alias-state-success-primary); }
.gsync-test-row[data-state="failed"] > .gsync-test-glyph,
.gsync-test-row[data-state="invalid"] > .gsync-test-glyph { color: var(--dsw-alias-state-error-primary); }
.gsync-test-row[data-state="missing"] > .gsync-test-glyph { color: var(--dsw-alias-state-warn-primary); }
.gsync-sep { height: 1px; background: var(--dsw-alias-border-l1); }
`

    // ---------------------------------------------------------------------
    // Small controls
    // ---------------------------------------------------------------------
    /**
     * A button whose width is set by every label it can ever show, not just the current one.
     * `labels` holds all candidates; the active one is visible and the rest are hidden but
     * still laid out, so pressing a button cannot resize it or reflow the row around it.
     *
     * `busy` marks the one control that is working right now. It is the only thing that
     * dims; other controls keep their appearance while an action is in flight.
     */
    function Button({ labels, onClick, disabled, busy, variant, title }) {
      const all = Array.isArray(labels) ? labels : [labels]
      return h(
        'button',
        {
          type: 'button',
          className: `gsync-btn${variant === 'primary' ? ' primary' : variant === 'danger' ? ' danger' : ''}`,
          onClick,
          disabled: disabled === true,
          'aria-busy': busy === true ? 'true' : undefined,
          ...(title ? { title } : {}),
        },
        h(
          'span',
          { className: 'gsync-btn-labels' },
          ...all.map((label, index) =>
            h('span', { key: index, 'data-hidden': label.active === true ? 'false' : 'true' }, label.text),
          ),
        ),
      )
    }

    function Field({ label, hint, children }) {
      return h('div', { className: 'gsync-field' }, h('label', null, label), children, hint ? h('small', null, hint) : null)
    }

    function Check({ checked, onChange, label, hint }) {
      return h(
        'label',
        { className: 'gsync-check' },
        h('input', { type: 'checkbox', checked: checked === true, onChange: (event) => onChange(event.target.checked) }),
        h('span', null, h('span', null, label), hint ? h('small', { className: 'gsync-hint' }, hint) : null),
      )
    }

    function Status({ tone, children }) {
      if (!children) return null
      return h('div', { className: 'gsync-status', 'data-tone': tone ?? 'muted', role: tone === 'error' ? 'alert' : 'status' }, children)
    }

    /**
     * The reserved line under a section's buttons. It keeps its height whether or not there
     * is anything to say, so a result appearing never shifts the content below it.
     */
    function NoticeSlot({ notice }) {
      return h('div', { className: 'gsync-notice-slot' }, notice ? h(Status, { tone: notice.tone }, notice.text) : null)
    }

    /**
     * One row per check, so a failure names the step that failed instead of reporting one
     * opaque error. The glyph carries the state as well as the colour, for the same reason
     * the token mask uses a shape: colour alone is not readable for everyone.
     */
    function TestReport({ result, t }) {
      const glyph = { ok: '✓', failed: '✕', invalid: '✕', missing: '!', skipped: '–' }
      const tone = { ok: 'ok', failed: 'error', invalid: 'error', missing: 'warn', skipped: 'muted' }
      const rows = Array.isArray(result.steps) ? result.steps : []
      // Say which token was checked: a draft result says nothing about the saved one.
      const sourceNote =
        result.tokenSource === 'draft'
          ? t('test.usedDraft')
          : result.tokenSource === 'environment'
            ? t('test.usedEnvironment')
            : null
      return h(
        'div',
        { className: 'gsync-test', 'data-ok': result.ok === true ? 'true' : 'false' },
        h('div', { className: 'gsync-sub' }, t('test.title')),
        sourceNote ? h('div', { className: 'gsync-hint' }, sourceNote) : null,
        ...rows.map((step) =>
          h(
            'div',
            { key: step.id, className: 'gsync-test-row', 'data-state': step.status },
            h('span', { className: 'gsync-test-glyph', 'aria-hidden': 'true' }, glyph[step.status] ?? '·'),
            h(
              'span',
              { className: 'gsync-status', 'data-tone': tone[step.status] ?? 'muted', role: step.status === 'ok' ? 'status' : 'alert' },
              step.detail,
            ),
          ),
        ),
      )
    }

    function formatTime(t, value) {
      if (typeof value !== 'string' || value === '') return '—'
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return value
      return date.toLocaleString()
    }

    // ---------------------------------------------------------------------
    // Settings page
    // ---------------------------------------------------------------------
    function GistSyncSettings(props) {
      const localeRuntime = props.localeRuntime
      // Re-render when the host switches language so the copy follows immediately.
      const [revision, setRevision] = React.useState(0)
      React.useEffect(() => {
        if (!localeRuntime || typeof localeRuntime.subscribe !== 'function') return undefined
        return localeRuntime.subscribe(() => setRevision((value) => value + 1))
      }, [localeRuntime])

      const active = activeLocale(localeRuntime) ?? (typeof document !== 'undefined' ? document.documentElement.lang : 'en')
      const t = translate(active)

      const [state, setState] = React.useState(null)
      const [loadError, setLoadError] = React.useState('')
      const [busy, setBusy] = React.useState('')
      const [tokenDraft, setTokenDraft] = React.useState('')
      const [gistDraft, setGistDraft] = React.useState('')
      const [deviceDraft, setDeviceDraft] = React.useState('')
      const [hoursDraft, setHoursDraft] = React.useState('24')
      const [includePatch, setIncludePatch] = React.useState(true)
      const [autoUpload, setAutoUpload] = React.useState(false)
      // One notice per section, rendered directly under that section's buttons. A single
      // page-bottom notice was easy to miss: the click looked like it did nothing.
      const [notices, setNotices] = React.useState({})
      const [preview, setPreview] = React.useState(null)
      const [remote, setRemote] = React.useState(null)
      const [restoreOptions, setRestoreOptions] = React.useState({ rows: true, enabled: true, packages: false })
      const [restoreResult, setRestoreResult] = React.useState(null)
      const [testResult, setTestResult] = React.useState(null)
      const mounted = React.useRef(true)

      React.useEffect(() => {
        mounted.current = true
        return () => {
          mounted.current = false
        }
      }, [])

      const applyStatus = React.useCallback((payload) => {
        if (!mounted.current) return
        setState(payload)
        setGistDraft(payload.gistId ?? '')
        setDeviceDraft(payload.deviceName ?? '')
        setHoursDraft(String(payload.autoUploadHours ?? 24))
        setIncludePatch(payload.includePatchFile !== false)
        setAutoUpload(payload.autoUpload === true)
        setRestoreOptions({
          rows: payload.defaults?.rows !== false,
          enabled: payload.defaults?.enabled !== false,
          packages: payload.defaults?.packages === true,
        })
      }, [])

      const reload = React.useCallback(async () => {
        try {
          const payload = await call('status')
          applyStatus(payload)
          setLoadError('')
        } catch (error) {
          if (mounted.current) setLoadError(error?.message ?? String(error))
        }
      }, [applyStatus])

      React.useEffect(() => {
        void reload()
      }, [reload])

      /** Show a result under one section; `null` clears that section's line. */
      const notify = React.useCallback((section, tone, text) => {
        if (!mounted.current) return
        setNotices((current) => ({ ...current, [section]: tone === null ? null : { tone, text } }))
      }, [])

      const run = async (name, section, operation) => {
        if (busy !== '') return
        setBusy(name)
        notify(section, null)
        try {
          await operation()
        } catch (error) {
          notify(section, 'error', error?.message ?? String(error))
        } finally {
          if (mounted.current) setBusy('')
        }
      }

      const saveSettings = () =>
        run('save', 'settings', async () => {
          const payload = await call('saveSettings', {
            gistId: gistDraft,
            deviceName: deviceDraft,
            autoUpload,
            autoUploadHours: Number(hoursDraft),
            includePatchFile: includePatch,
            restoreRows: restoreOptions.rows,
            restoreEnabled: restoreOptions.enabled,
            restorePackages: restoreOptions.packages,
            ...(tokenDraft.trim() === '' ? {} : { token: tokenDraft.trim() }),
          })
          setTokenDraft('')
          applyStatus(payload)
          notify('settings', 'ok', t('section.saved'))
        })

      const clearToken = () =>
        run('clear', 'token', async () => {
          const payload = await call('saveSettings', { clearToken: true })
          applyStatus(payload)
          setTestResult(null)
          notify('token', 'ok', t('section.cleared'))
        })

      // The preview is a disclosure: pressing the button again collapses it instead of
      // re-fetching and leaving the panel stuck open.
      const runTest = () =>
        run('test', 'token', async () => {
          // Pass a typed-but-unsaved token so the check can run before saving. The Host uses
          // it for this one request and does not store it.
          const draft = tokenDraft.trim()
          const payload = await call('test', draft === '' ? {} : { token: draft })
          if (!mounted.current) return
          setTestResult(payload)
          notify('token', payload.ok ? 'ok' : 'error', payload.ok ? t('section.testOk') : t('section.testFailed'))
        })

      const doPreview = () => {
        if (preview !== null) {
          setPreview(null)
          notify('upload', null)
          return
        }
        return run('preview', 'upload', async () => {
          const payload = await call('preview', {})
          if (!mounted.current) return
          setPreview(payload)
          notify('upload', 'ok', t('preview.ready', { rows: payload.rows.length, packages: payload.packages }))
        })
      }

      const doUpload = () =>
        run('upload', 'upload', async () => {
          const payload = await call('upload', {})
          if (!mounted.current) return
          notify('upload', 'ok', t('upload.ok', { bytes: payload.bytes }))
          await reload()
        })

      // Same disclosure rule as the preview: a second press collapses the comparison
      // instead of re-reading the gist and leaving the panel stuck open.
      const doRemote = () => {
        if (remote !== null) {
          setRemote(null)
          setRestoreResult(null)
          notify('restore', null)
          return
        }
        return run('remote', 'restore', async () => {
          const payload = await call('remote', {})
          if (!mounted.current) return
          setRemote(payload)
          setRestoreResult(null)
          notify('restore', 'ok', t('restore.read', { time: formatTime(t, payload.plan?.createdAt) }))
        })
      }

      const doRestore = () =>
        run('restore', 'restore', async () => {
          const payload = await call('restore', {
            rows: restoreOptions.rows,
            enabled: restoreOptions.enabled,
            packages: restoreOptions.packages,
          })
          if (!mounted.current) return
          setRestoreResult(payload)
          const failed = payload.rowsFailed.length + payload.installFailed.length
          notify('restore', failed === 0 ? 'ok' : 'warn', t('restore.done', {
            rows: payload.rowsApplied.length,
            failed,
          }))
          await reload()
        })

      const doPatch = () =>
        run('patch', 'restore', async () => {
          const payload = await call('patchBackup', {})
          notify('restore', 'warn', t('restore.patchDone', { backup: payload.backup }))
        })

      if (state === null && loadError === '') {
        return h('div', { className: 'gsync-root' }, h('style', null, CSS), h(Status, { tone: 'muted' }, t('status.loading')))
      }
      if (state === null) {
        return h(
          'div',
          { className: 'gsync-root' },
          h('style', null, CSS),
          h(Status, { tone: 'error' }, t('status.loadFailed', { message: loadError })),
        )
      }

      const remotePlan = remote?.plan

      return h(
        'div',
        { className: 'gsync-root' },
        h('style', null, CSS),
        h('p', { className: 'gsync-intro' }, t('intro')),

        // ---- Credentials and target ----
        h(
          'section',
          { className: 'gsync-card' },
          h('h3', null, t('section.token')),
          h(
            'div',
            { className: 'gsync-row' },
            h('input', {
              className: 'gsync-input',
              type: 'password',
              autoComplete: 'new-password',
              spellCheck: false,
              // The saved token is shown as the placeholder, not as the value: the field
              // stays empty, so typing replaces the hint instead of appending to a mask,
              // and the mask can never be submitted as if it were the token.
              placeholder: state.hasToken ? state.maskedToken : t('section.tokenPlaceholder'),
              value: tokenDraft,
              onChange: (event) => setTokenDraft(event.target.value),
              'aria-label': t('section.token'),
              ...(state.hasToken ? { 'data-saved': 'true' } : {}),
            }),
            h(Button, { labels: [{ text: t('section.clearToken'), active: true }], onClick: clearToken, disabled: busy !== '' || !state.hasToken, busy: busy === 'clear', variant: 'danger' }),
            h(Button, {
              labels: [
                { text: t('section.test'), active: busy !== 'test' },
                { text: t('section.testing'), active: busy === 'test' },
              ],
              onClick: runTest,
              // Testable with either a saved token or one still sitting in the field, so a
              // token can be verified before it is saved.
              disabled: busy !== '' || (!state.hasToken && tokenDraft.trim() === ''),
              busy: busy === 'test',
            }),
          ),
          // "未保存" is about the stored token, so it must not sit above a passing result for
          // a draft: that reads as a contradiction. Once a draft has been checked, the report
          // below says everything this line would.
          state.hasToken || testResult !== null
            ? null
            : h(Status, { tone: 'muted' }, t('section.tokenAbsent')),
          // The connectivity result belongs directly under the token row it is about, not at
          // the bottom of the card where it was easy to miss and looked unrelated.
          h(NoticeSlot, { notice: notices.token }),
          testResult ? h(TestReport, { result: testResult, t }) : null,
          h('small', { className: 'gsync-hint' }, t('section.tokenHint')),
          h('small', { className: 'gsync-hint' }, t('section.tokenKeep')),

          h('div', { className: 'gsync-sep' }),
          h(
            Field,
            { label: t('section.gist'), hint: t('section.gistHint') },
            h('input', {
              className: 'gsync-input',
              type: 'text',
              spellCheck: false,
              placeholder: t('section.gistPlaceholder'),
              value: gistDraft,
              onChange: (event) => setGistDraft(event.target.value),
            }),
          ),
          h(
            Field,
            { label: t('section.device'), hint: t('section.deviceHint') },
            h('input', {
              className: 'gsync-input',
              type: 'text',
              value: deviceDraft,
              onChange: (event) => setDeviceDraft(event.target.value),
            }),
          ),

          h('div', { className: 'gsync-sep' }),
          h(Check, {
            checked: includePatch,
            onChange: setIncludePatch,
            label: t('section.includePatch'),
            hint: t('section.includePatchHint'),
          }),
          h(Check, {
            checked: autoUpload,
            onChange: setAutoUpload,
            label: t('section.auto'),
            hint: t('section.autoHint', { hours: hoursDraft || '24' }),
          }),
          h(
            Field,
            { label: t('section.autoHours') },
            h('input', {
              className: 'gsync-input',
              type: 'number',
              min: 1,
              max: 720,
              step: 1,
              value: hoursDraft,
              onChange: (event) => setHoursDraft(event.target.value),
            }),
          ),
          h(
            'div',
            { className: 'gsync-row' },
            h(Button, {
              onClick: saveSettings,
              disabled: busy !== '',
              busy: busy === 'save',
              variant: 'primary',
              labels: [
                { text: t('section.save'), active: busy !== 'save' },
                { text: t('section.saving'), active: busy === 'save' },
              ],
            }),
          ),
          h(NoticeSlot, { notice: notices.settings }),
        ),

        // ---- Upload ----
        h(
          'section',
          { className: 'gsync-card' },
          h('h3', null, t('upload.title')),
          h(
            'div',
            { className: 'gsync-row' },
            h(Button, {
              onClick: doPreview,
              disabled: busy !== '',
              busy: busy === 'preview',
              labels: [
                { text: t('upload.preview'), active: busy !== 'preview' && preview === null },
                { text: t('upload.previewing'), active: busy === 'preview' },
                { text: t('upload.previewHide'), active: busy !== 'preview' && preview !== null },
              ],
            }),
            h(Button, {
              onClick: doUpload,
              disabled: busy !== '' || !state.hasToken,
              busy: busy === 'upload',
              variant: 'primary',
              labels: [
                { text: t('upload.run'), active: busy !== 'upload' },
                { text: t('upload.running'), active: busy === 'upload' },
              ],
            }),
            state.gistUrl ? h(Button, { labels: [{ text: t('upload.open'), active: true }], onClick: () => window.open(state.gistUrl, '_blank', 'noopener,noreferrer') }) : null,
          ),
          h(NoticeSlot, { notice: notices.upload }),
          h(
            Status,
            { tone: 'muted' },
            state.lastUploadAt ? t('upload.last', { time: formatTime(t, state.lastUploadAt) }) : t('upload.never'),
          ),
          state.lastUploadStatus && String(state.lastUploadStatus).startsWith('failed') && !notices.upload
            ? h(Status, { tone: 'warn' }, String(state.lastUploadStatus))
            : null,
          preview
            ? h(
                'div',
                null,
                h('div', { className: 'gsync-sub' }, t('preview.counts', preview.counts)),
                h(
                  'div',
                  { className: 'gsync-kv' },
                  h('dt', null, t('preview.files')),
                  h('dd', null, preview.files.map((file) => `${file.name} (${file.bytes}B)`).join(' · ')),
                ),
                h(
                  'small',
                  { className: 'gsync-hint' },
                  preview.rowsSource === 'configEditor'
                    ? t('preview.sourceEditor')
                    : preview.rowsSource === 'patch'
                      ? t('preview.sourcePatch')
                      : t('preview.sourceUnavailable'),
                ),
                h('div', { className: 'gsync-sub' }, t('preview.rows')),
                preview.rows.length === 0
                  ? h('small', { className: 'gsync-hint' }, t('preview.rowsEmpty'))
                  : h(
                      'ul',
                      { className: 'gsync-list' },
                      ...preview.rows.map((id) => h('li', { key: id }, h('code', null, id))),
                    ),
              )
            : null,
        ),

        // ---- Restore ----
        h(
          'section',
          { className: 'gsync-card' },
          h('h3', null, t('restore.title')),
          h(
            'div',
            { className: 'gsync-row' },
            h(Button, {
              onClick: doRemote,
              disabled: busy !== '' || !state.hasToken || !state.gistId,
              busy: busy === 'remote',
              labels: [
                { text: t('restore.check'), active: busy !== 'remote' && remote === null },
                { text: t('restore.checking'), active: busy === 'remote' },
                { text: t('restore.hide'), active: busy !== 'remote' && remote !== null },
              ],
            }),
          ),
          !state.gistId ? h(Status, { tone: 'muted' }, t('error.notConfigured')) : null,
          h(NoticeSlot, { notice: notices.restore }),
          remotePlan
            ? h(
                'div',
                null,
                h(Status, { tone: 'muted' }, t('restore.checked', { time: formatTime(t, remotePlan.createdAt), device: remotePlan.device || '—' })),
                h(
                  'div',
                  { className: 'gsync-kv' },
                  h('dt', null, t('restore.missing', { count: remotePlan.missingPackages.length })),
                  h(
                    'dd',
                    null,
                    remotePlan.missingPackages.length === 0
                      ? t('restore.none')
                      : remotePlan.missingPackages.map((item) => item.name).join(', '),
                  ),
                  h('dt', null, t('restore.outdated', { count: remotePlan.outdatedPackages.length })),
                  h(
                    'dd',
                    null,
                    remotePlan.outdatedPackages.length === 0
                      ? t('restore.none')
                      : remotePlan.outdatedPackages.map((item) => `${item.name} (${item.local} → ${item.remote})`).join(', '),
                  ),
                  h('dt', null, t('restore.rows', { count: remotePlan.restorableRows.length })),
                  h(
                    'dd',
                    null,
                    remotePlan.restorableRows.length === 0 ? t('restore.none') : remotePlan.restorableRows.join(', '),
                  ),
                  h('dt', null, t('restore.unavailable', { count: remotePlan.unavailableRows.length })),
                  h(
                    'dd',
                    null,
                    remotePlan.unavailableRows.length === 0 ? t('restore.none') : remotePlan.unavailableRows.join(', '),
                  ),
                  h('dt', null, t('restore.enablement', { count: remotePlan.enablementChanges.length })),
                  h(
                    'dd',
                    null,
                    remotePlan.enablementChanges.length === 0
                      ? t('restore.none')
                      : remotePlan.enablementChanges.map((item) => `${item.moduleName} → ${item.enabled ? 'on' : 'off'}`).join(', '),
                  ),
                ),
                h(Check, {
                  checked: restoreOptions.rows,
                  onChange: (value) => setRestoreOptions((current) => ({ ...current, rows: value })),
                  label: t('restore.optionRows'),
                }),
                h(Check, {
                  checked: restoreOptions.enabled,
                  onChange: (value) => setRestoreOptions((current) => ({ ...current, enabled: value })),
                  label: t('restore.optionEnabled'),
                }),
                h(Check, {
                  checked: restoreOptions.packages,
                  onChange: (value) => setRestoreOptions((current) => ({ ...current, packages: value })),
                  label: t('restore.optionPackages'),
                }),
                h(
                  'div',
                  { className: 'gsync-row' },
                  h(Button, {
                    onClick: doRestore,
                    disabled: busy !== '',
                    busy: busy === 'restore',
                    variant: 'primary',
                    labels: [
                      { text: t('restore.run'), active: busy !== 'restore' },
                      { text: t('restore.running'), active: busy === 'restore' },
                    ],
                  }),
                ),
                remote.hasPatchFile
                  ? h(
                      'div',
                      null,
                      h('div', { className: 'gsync-sep' }),
                      h('div', { className: 'gsync-sub' }, t('restore.patch')),
                      h('small', { className: 'gsync-hint' }, t('restore.patchWarn')),
                      h(
                        'div',
                        { className: 'gsync-row' },
                        h(Button, { labels: [{ text: t('restore.patchRun'), active: true }], onClick: doPatch, disabled: busy !== '', busy: busy === 'patch', variant: 'danger' }),
                      ),
                    )
                  : null,
              )
            : null,
          restoreResult
            ? h(
                'div',
                null,
                h(Status, { tone: restoreResult.rowsFailed.length > 0 || restoreResult.installFailed.length > 0 ? 'warn' : 'ok' }, t('restore.doneRows', { count: restoreResult.rowsApplied.length })),
                h(Status, { tone: 'muted' }, t('restore.doneFailedRows', { count: restoreResult.rowsFailed.length })),
                h(Status, { tone: 'muted' }, t('restore.donePlugins', { count: restoreResult.pluginsEnabled.length })),
                h(Status, { tone: 'muted' }, t('restore.doneInstalled', { count: restoreResult.installed.length })),
                h(Status, { tone: 'muted' }, t('restore.doneInstallFailed', { count: restoreResult.installFailed.length })),
                restoreResult.restartRequired ? h(Status, { tone: 'warn' }, t('restore.restart')) : null,
                restoreResult.rowsFailed.length > 0
                  ? h(
                      'ul',
                      { className: 'gsync-list' },
                      ...restoreResult.rowsFailed.map((item) => h('li', { key: item.id }, `${item.id}：${item.reason}`)),
                    )
                  : null,
                restoreResult.installFailed.length > 0
                  ? h(
                      'ul',
                      { className: 'gsync-list' },
                      ...restoreResult.installFailed.map((item) => h('li', { key: item.name }, `${item.name}：${item.reason}`)),
                    )
                  : null,
              )
            : null,
        ),

        // ---- Status ----
        h(
          'section',
          { className: 'gsync-card' },
          h('h3', null, t('status.title')),
          h(
            'dl',
            { className: 'gsync-kv' },
            h('dt', null, t('status.profile')),
            h('dd', null, state.profile || '—'),
            h('dt', null, t('status.dir')),
            h('dd', null, state.profileDir || '—'),
            h('dt', null, t('status.caps')),
            h(
              'dd',
              null,
              [
                `${t('status.capEditor')} ${state.capabilities.configEditor ? t('status.yes') : t('status.no')}`,
                `${t('status.capManager')} ${state.capabilities.pluginManager ? t('status.yes') : t('status.no')}`,
                `${t('status.capCredentials')} ${state.capabilities.credentials ? t('status.yes') : t('status.no')}`,
              ].join(' · '),
            ),
          ),
        ),
      )
    }

    // ---------------------------------------------------------------------
    // Client plugin
    // ---------------------------------------------------------------------
    const inject = ['slots', 'locale']

    function apply(ctx) {
      const locale = ctx.locale
      ctx.effect(() => {
        const disposers = []
        for (const id of LOCALE_IDS) {
          const dict = id === 'zh-TW' ? LOCALES.zh : LOCALES[id]
          if (!dict) continue
          try {
            disposers.push(locale.register(NS, id, dict))
          } catch (error) {
            console.warn('[dsh-gist-sync] locale register failed for', id, error)
          }
        }
        return () => {
          for (const dispose of disposers) dispose()
        }
      }, 'dsh-gist-sync: dictionaries')

      const activeId = () => activeLocale(locale)

      const label = () => {
        const dictionary = LOCALES[resolveLocale(activeId())] ?? LOCALES.en
        return dictionary['nav']
      }

      ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          {
            name: 'settings.section',
            id: 'dsh-gist-sync',
            order: 60,
            label,
            locale: NS,
            inject: () => ({ localeRuntime: locale }),
          },
          GistSyncSettings,
        ),
      )
    }

    return { inject, apply }
  },
})
