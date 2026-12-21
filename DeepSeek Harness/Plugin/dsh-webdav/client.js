/**
 * Browser half of the "dsh-webdav-sync" bundle.
 *
 * Registers one `settings.section` page. Everything it does goes through the same-origin
 * routes the Host half serves under `/dsh-webdav-sync`; the browser never sees the password.
 */
window.__ModuleLoader__.load({
  id: 'dsh-webdav-sync',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'dsh-webdav-sync'
    const ROUTE = '/dsh-webdav-sync'

    // ---------------------------------------------------------------------
    // Localized copy
    // ---------------------------------------------------------------------
    const LOCALES = {
      zh: {
        'nav': 'WebDAV 同步',
        'intro':
          '把当前 profile 装了哪些插件、每个插件的配置，备份到你自己的 WebDAV 目录；换机器时一键还原。密码不会进入备份。',
        'section.connection': '连接设置',
        'section.server': 'WebDAV 服务器地址',
        'section.serverHint': '填 WebDAV 服务的入口地址（坚果云、Nextcloud、群晖、Alist 等都可以）。',
        'section.serverPlaceholder': 'https://dav.example.com/dav/',
        'section.username': '用户名',
        'section.usernameHint': 'WebDAV 登录用户名；坚果云填注册邮箱。',
        'section.usernamePlaceholder': '用户名或邮箱',
        'section.password': '密码 / 应用密码',
        'section.passwordHint':
          '保存在 DSH 凭据存储里，只由 Host 使用。坚果云等服务需要使用应用专用密码，而不是网页登录密码。',
        'section.passwordAbsent': '未保存',
        'section.passwordPlaceholder': 'WebDAV 密码或应用专用密码',
        'section.passwordKeep': '留空则保持当前密码不变',
        'section.clearPassword': '清除密码',
        'section.test': '测试连通性',
        'section.testing': '正在测试…',
        'section.testOk': '连通性正常。',
        'section.testFailed': '连通性有问题。',
        'test.title': '测试结果',
        'test.usedDraft': '本次测试用的是输入框里尚未保存的密码（未写入存储）。',
        'test.usedEnvironment': '本次测试用的是环境变量里的密码。',
        'section.remotePath': '远端目录',
        'section.remotePathHint':
          '服务器地址下的子目录，留空表示直接使用该地址。目录需已存在；插件会在其中写入 dsh-profile-sync.json、dsh-plugin-settings.json（有插件设定文件时）、cordis.patch.yml 和 README.md，不改动目录里的其他文件。',
        'section.remotePathPlaceholder': '例如 DSH/desktop-backup（可留空）',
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
        'section.cleared': '已清除密码。',
        'upload.title': '上传备份',
        'upload.preview': '查看这次会备份什么',
        'upload.previewing': '正在读取…',
        'upload.previewHide': '收起预览',
        'upload.run': '上传到 WebDAV',
        'upload.running': '正在上传…',
        'upload.ok': '已上传 {bytes} 字节。',
        'upload.last': '上次上传：{time}',
        'upload.never': '尚未上传',
        'upload.open': '打开远端目录',
        'preview.counts': '依赖包 {packages} · bundle {bundles} · 配置行 {rows}（含配置 {withConfig}）· 插件设定文件 {files}',
        'preview.ready': '预览完成：{rows} 行配置（含配置 {withConfig}）、{files} 个插件设定文件、{packages} 个依赖包。',
        'preview.files': '文件',
        'preview.rows': '将被备份的插件行（{count}）',
        'preview.settings': '不写在 patch 里的插件设定（{count} 个文件）',
        'preview.settingsNone': '没有发现额外的插件设定文件。',
        'preview.rowsEmpty': '这个 profile 没有显式的插件配置覆盖。',
        'preview.sourceEditor': '配置来源：Host 的 configEditor（权威）',
        'preview.sourcePatch': '配置来源：直接解析 patch 文件',
        'preview.sourceUnavailable': '配置来源不可用：Host 没有 configEditor，也读不到可解析的 patch。',
        'restore.title': '从 WebDAV 还原',
        'restore.check': '读取远端备份并比对',
        'restore.hide': '收起比对结果',
        'restore.checking': '正在读取…',
        'restore.read': '已读取远端备份（生成于 {time}）。',
        'restore.done': '还原完成：写回 {rows} 行，{failed} 处失败。',
        'restore.checked': '远端备份生成于 {time}（{device}）。',
        'restore.missing': '本机缺少的包（{count}）',
        'restore.outdated': '版本不同的包（{count}）',
        'restore.rows': '可还原的插件行（{count}）',
        'restore.unavailable': '本机没有的插件行（{count}）',
        'restore.newRows': '将写入 patch 等待插件的新增行（{count}）',
        'restore.enablement': '启用状态会变化的插件（{count}）',
        'restore.none': '无',
        'restore.optionRows': '写回插件配置（含本机缺少插件的行）',
        'restore.optionEnabled': '同步插件启用状态',
        'restore.optionPackages': '安装本机缺少的插件包（需要 pnpm，较慢）',
        'restore.optionFiles': '恢复插件设定文件（外观覆盖、品牌素材、技能等）',
        'restore.settingsTitle': '插件设定文件（{count} 个，{bytes} 字节）',
        'restore.settingsChanged': '与本机不同、会被写回的：{files}',
        'restore.settingsSame': '与本机一致，无需改动。',
        'restore.run': '执行还原',
        'restore.running': '正在还原…',
        'restore.doneRows': '已通过配置编辑器写回的行：{count}',
        'restore.doneMerged': '已合并进 patch 的行（缺包/插入行/禁用开关）：新增 {added}，更新 {updated}',
        'restore.doneSettings': '已恢复的插件设定文件：{count}',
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
        'error.notConfigured': '先填写服务器地址和密码。',
      },
      en: {
        'nav': 'WebDAV sync',
        'intro':
          'Back up which plugins this profile has and how each row is configured to your own WebDAV folder, then restore it on another machine. Passwords never enter the backup.',
        'section.connection': 'Connection settings',
        'section.server': 'WebDAV server URL',
        'section.serverHint': 'The WebDAV entry point of your service (Jianguoyun, Nextcloud, Synology, Alist and similar all work).',
        'section.serverPlaceholder': 'https://dav.example.com/dav/',
        'section.username': 'Username',
        'section.usernameHint': 'Your WebDAV login; Jianguoyun expects the registered email address.',
        'section.usernamePlaceholder': 'Username or email',
        'section.password': 'Password / app password',
        'section.passwordHint':
          'Stored in the DSH credential store and used only by the Host. Services such as Jianguoyun need an app-specific password rather than the web login password.',
        'section.passwordAbsent': 'Not set',
        'section.passwordPlaceholder': 'WebDAV password or app password',
        'section.passwordKeep': 'Leave empty to keep the current password',
        'section.clearPassword': 'Clear password',
        'section.test': 'Test connection',
        'section.testing': 'Testing…',
        'section.testOk': 'Everything checks out.',
        'section.testFailed': 'Something is wrong.',
        'test.title': 'Test results',
        'test.usedDraft': 'Checked the password typed in the field; it was not saved.',
        'test.usedEnvironment': 'Checked the password from the environment.',
        'section.remotePath': 'Remote folder',
        'section.remotePathHint':
          'A sub-folder below the server URL; leave empty to use that URL itself. The folder must exist. The plugin writes dsh-profile-sync.json, dsh-plugin-settings.json (when there are plugin settings files), cordis.patch.yml and README.md there and does not touch other files.',
        'section.remotePathPlaceholder': 'e.g. DSH/desktop-backup (optional)',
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
        'section.cleared': 'Password cleared.',
        'upload.title': 'Upload a backup',
        'upload.preview': 'Preview what would be backed up',
        'upload.previewing': 'Reading…',
        'upload.previewHide': 'Hide preview',
        'upload.run': 'Upload to WebDAV',
        'upload.running': 'Uploading…',
        'upload.ok': 'Uploaded {bytes} bytes.',
        'upload.last': 'Last upload: {time}',
        'upload.never': 'Never uploaded',
        'upload.open': 'Open remote folder',
        'preview.counts': 'Packages {packages} · bundles {bundles} · configured rows {rows} (with config {withConfig}) · settings files {files}',
        'preview.ready': 'Preview ready: {rows} rows (with config {withConfig}), {files} plugin settings files, {packages} packages.',
        'preview.files': 'Files',
        'preview.rows': 'Plugin rows to back up ({count})',
        'preview.settings': 'Plugin settings kept outside the patch ({count} files)',
        'preview.settingsNone': 'No extra plugin settings files found.',
        'preview.rowsEmpty': 'This profile has no explicit plugin configuration overrides.',
        'preview.sourceEditor': 'Source: the Host configEditor (authoritative)',
        'preview.sourcePatch': 'Source: the patch file, parsed directly',
        'preview.sourceUnavailable': 'Source unavailable: no configEditor, and the patch could not be parsed.',
        'restore.title': 'Restore from WebDAV',
        'restore.check': 'Read the remote backup and compare',
        'restore.hide': 'Hide the comparison',
        'restore.checking': 'Reading…',
        'restore.read': 'Read the remote backup (created {time}).',
        'restore.done': 'Restore finished: {rows} rows written, {failed} failures.',
        'restore.checked': 'Remote backup created {time} ({device}).',
        'restore.missing': 'Packages missing here ({count})',
        'restore.outdated': 'Packages at a different version ({count})',
        'restore.rows': 'Restorable plugin rows ({count})',
        'restore.unavailable': 'Plugin rows absent here ({count})',
        'restore.newRows': 'New rows written to the patch for missing plugins ({count})',
        'restore.enablement': 'Plugins whose enablement changes ({count})',
        'restore.none': 'None',
        'restore.optionRows': 'Write plugin configuration (including rows for plugins missing here)',
        'restore.optionEnabled': 'Sync plugin enablement',
        'restore.optionPackages': 'Install missing plugin packages (uses pnpm; slower)',
        'restore.optionFiles': 'Restore plugin settings files (appearance overlays, branding, skills, …)',
        'restore.settingsTitle': 'Plugin settings files ({count} files, {bytes} bytes)',
        'restore.settingsChanged': 'Different here and will be written: {files}',
        'restore.settingsSame': 'Already identical here; nothing to change.',
        'restore.run': 'Restore',
        'restore.running': 'Restoring…',
        'restore.doneRows': 'Rows written through the config editor: {count}',
        'restore.doneMerged': 'Rows merged into the patch (missing plugins / inserts / disabled toggles): {added} added, {updated} updated',
        'restore.doneSettings': 'Plugin settings files restored: {count}',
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
        'error.notConfigured': 'Fill in the server URL and password first.',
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
.wsync-root { display: flex; flex-direction: column; gap: 18px; max-width: 760px; }
.wsync-intro { margin: 0; color: var(--dsw-alias-label-secondary); line-height: 1.6; }
.wsync-card { border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 14px 16px; background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 12px; }
.wsync-card > h3 { margin: 0; font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.wsync-field { display: flex; flex-direction: column; gap: 5px; }
.wsync-field > label { font-size: 13px; color: var(--dsw-alias-label-primary); }
.wsync-field > small, .wsync-hint { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; }
.wsync-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.wsync-input { min-width: 0; padding: 6px 9px; font: inherit; font-size: 13px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; }
/* Only a horizontal row gives an input a width basis. Inside the column-flex field the
   same declaration would size its HEIGHT, which stretches a text box to 240px tall. */
.wsync-row > .wsync-input { flex: 1 1 240px; }
.wsync-row > .wsync-input[type="number"], .wsync-field > .wsync-input[type="number"] { flex: 0 0 auto; width: 96px; }
/* A saved password shown in the field reads as a value, not as the grey "type here" hint. */
.wsync-input[data-saved="true"]::placeholder { color: var(--dsw-alias-state-success-primary); opacity: 1; }
.wsync-input[data-saved="true"] { font-variant-ligatures: none; }
.wsync-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.wsync-btn { padding: 6px 12px; font: inherit; font-size: 13px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; cursor: pointer; }
/* The hover tint must never replace a filled button's own background: several themes map
   bg-layer-2 to plain white in light mode, which paints white text on white and makes the
   control look empty. Only unfilled variants take the hover tint. */
.wsync-btn:not(.primary):hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.wsync-btn.primary:hover:not(:disabled) { filter: brightness(1.08); }
/* Only the control that is actually working dims. Dimming every button on the page made
   the whole form flash on each click, and nothing here needs a page-wide disabled state:
   the run helper already refuses a second action while one is in flight. */
.wsync-btn[aria-busy="true"] { opacity: .65; cursor: default; }
.wsync-btn:disabled { cursor: default; }
.wsync-btn:disabled:not([aria-busy="true"]) { opacity: 1; }
.wsync-btn.primary { color: #fff; background: var(--dsw-alias-brand-primary); border-color: transparent; }
/* A brand colour is not guaranteed to be dark enough for white text: several themes
   publish a light orange, where #fff sits at the 3:1 edge. A thin dark outline keeps
   the label legible on a light fill without changing the fill itself. */
.wsync-btn.primary { text-shadow: 0 1px 1px rgba(0, 0, 0, .28); }
.wsync-btn.danger { color: var(--dsw-alias-state-error-primary); }
.wsync-check { display: flex; gap: 8px; align-items: flex-start; font-size: 13px; color: var(--dsw-alias-label-primary); cursor: pointer; }
.wsync-check > input { margin: 3px 0 0; }
.wsync-check > span { display: flex; flex-direction: column; gap: 2px; }
.wsync-status { font-size: 12px; line-height: 1.5; }
.wsync-status[data-tone="ok"] { color: var(--dsw-alias-state-success-primary); }
.wsync-status[data-tone="warn"] { color: var(--dsw-alias-state-warn-primary); }
.wsync-status[data-tone="error"] { color: var(--dsw-alias-state-error-primary); }
.wsync-status[data-tone="muted"] { color: var(--dsw-alias-label-secondary); }
/* One result line is always reserved, so showing a result never pushes the content below
   it down. Without this the whole page shifts the moment a button reports back. */
.wsync-notice-slot { min-height: 18px; }
/* Every label a button can show is laid out in the same grid cell, so its width is the
   widest label and swapping text never resizes the control. Inactive labels keep their box
   (visibility, not display) so they still contribute that width. */
.wsync-btn-labels { display: inline-grid; }
.wsync-btn-labels > span { grid-area: 1 / 1; }
.wsync-btn-labels > span[data-hidden="true"] { visibility: hidden; }
.wsync-list { margin: 0; padding-left: 18px; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary); max-height: 190px; overflow: auto; }
.wsync-list code { font-size: 12px; }
.wsync-kv { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; font-size: 12px; }
.wsync-kv > dt { color: var(--dsw-alias-label-secondary); }
.wsync-kv > dd { margin: 0; color: var(--dsw-alias-label-primary); word-break: break-all; }
.wsync-sub { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.wsync-test { display: flex; flex-direction: column; gap: 4px; }
.wsync-test-row { display: flex; gap: 8px; align-items: baseline; }
.wsync-test-glyph { flex: none; width: 12px; font-size: 12px; line-height: 1.5; text-align: center; color: var(--dsw-alias-label-secondary); }
.wsync-test-row[data-state="ok"] > .wsync-test-glyph { color: var(--dsw-alias-state-success-primary); }
.wsync-test-row[data-state="failed"] > .wsync-test-glyph,
.wsync-test-row[data-state="invalid"] > .wsync-test-glyph { color: var(--dsw-alias-state-error-primary); }
.wsync-test-row[data-state="missing"] > .wsync-test-glyph { color: var(--dsw-alias-state-warn-primary); }
.wsync-sep { height: 1px; background: var(--dsw-alias-border-l1); }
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
          className: `wsync-btn${variant === 'primary' ? ' primary' : variant === 'danger' ? ' danger' : ''}`,
          onClick,
          disabled: disabled === true,
          'aria-busy': busy === true ? 'true' : undefined,
          ...(title ? { title } : {}),
        },
        h(
          'span',
          { className: 'wsync-btn-labels' },
          ...all.map((label, index) =>
            h('span', { key: index, 'data-hidden': label.active === true ? 'false' : 'true' }, label.text),
          ),
        ),
      )
    }

    function Field({ label, hint, children }) {
      return h('div', { className: 'wsync-field' }, h('label', null, label), children, hint ? h('small', null, hint) : null)
    }

    function Check({ checked, onChange, label, hint }) {
      return h(
        'label',
        { className: 'wsync-check' },
        h('input', { type: 'checkbox', checked: checked === true, onChange: (event) => onChange(event.target.checked) }),
        h('span', null, h('span', null, label), hint ? h('small', { className: 'wsync-hint' }, hint) : null),
      )
    }

    function Status({ tone, children }) {
      if (!children) return null
      return h('div', { className: 'wsync-status', 'data-tone': tone ?? 'muted', role: tone === 'error' ? 'alert' : 'status' }, children)
    }

    /**
     * The reserved line under a section's buttons. It keeps its height whether or not there
     * is anything to say, so a result appearing never shifts the content below it.
     */
    function NoticeSlot({ notice }) {
      return h('div', { className: 'wsync-notice-slot' }, notice ? h(Status, { tone: notice.tone }, notice.text) : null)
    }

    /**
     * One row per check, so a failure names the step that failed instead of reporting one
     * opaque error. The glyph carries the state as well as the colour, for the same reason
     * the password mask uses a shape: colour alone is not readable for everyone.
     */
    function TestReport({ result, t }) {
      const glyph = { ok: '✓', failed: '✕', invalid: '✕', missing: '!', skipped: '–' }
      const tone = { ok: 'ok', failed: 'error', invalid: 'error', missing: 'warn', skipped: 'muted' }
      const rows = Array.isArray(result.steps) ? result.steps : []
      // Say which password was checked: a draft result says nothing about the saved one.
      const sourceNote =
        result.passwordSource === 'draft'
          ? t('test.usedDraft')
          : result.passwordSource === 'environment'
            ? t('test.usedEnvironment')
            : null
      return h(
        'div',
        { className: 'wsync-test', 'data-ok': result.ok === true ? 'true' : 'false' },
        h('div', { className: 'wsync-sub' }, t('test.title')),
        sourceNote ? h('div', { className: 'wsync-hint' }, sourceNote) : null,
        ...rows.map((step) =>
          h(
            'div',
            { key: step.id, className: 'wsync-test-row', 'data-state': step.status },
            h('span', { className: 'wsync-test-glyph', 'aria-hidden': 'true' }, glyph[step.status] ?? '·'),
            h(
              'span',
              { className: 'wsync-status', 'data-tone': tone[step.status] ?? 'muted', role: step.status === 'ok' ? 'status' : 'alert' },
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
    function WebDavSyncSettings(props) {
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
      const [passwordDraft, setPasswordDraft] = React.useState('')
      const [serverDraft, setServerDraft] = React.useState('')
      const [usernameDraft, setUsernameDraft] = React.useState('')
      const [remotePathDraft, setRemotePathDraft] = React.useState('')
      const [deviceDraft, setDeviceDraft] = React.useState('')
      const [hoursDraft, setHoursDraft] = React.useState('24')
      const [includePatch, setIncludePatch] = React.useState(true)
      const [autoUpload, setAutoUpload] = React.useState(false)
      // One notice per section, rendered directly under that section's buttons. A single
      // page-bottom notice was easy to miss: the click looked like it did nothing.
      const [notices, setNotices] = React.useState({})
      const [preview, setPreview] = React.useState(null)
      const [remote, setRemote] = React.useState(null)
      const [restoreOptions, setRestoreOptions] = React.useState({ rows: true, enabled: true, packages: true, files: true })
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
        setServerDraft(payload.serverUrl ?? '')
        setUsernameDraft(payload.username ?? '')
        setRemotePathDraft(payload.remotePath ?? '')
        setDeviceDraft(payload.deviceName ?? '')
        setHoursDraft(String(payload.autoUploadHours ?? 24))
        setIncludePatch(payload.includePatchFile !== false)
        setAutoUpload(payload.autoUpload === true)
        setRestoreOptions({
          rows: payload.defaults?.rows !== false,
          enabled: payload.defaults?.enabled !== false,
          packages: payload.defaults?.packages !== false,
          files: payload.defaults?.files !== false,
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
            serverUrl: serverDraft,
            username: usernameDraft,
            remotePath: remotePathDraft,
            deviceName: deviceDraft,
            autoUpload,
            autoUploadHours: Number(hoursDraft),
            includePatchFile: includePatch,
            restoreRows: restoreOptions.rows,
            restoreEnabled: restoreOptions.enabled,
            restorePackages: restoreOptions.packages,
            restoreFiles: restoreOptions.files,
            ...(passwordDraft.trim() === '' ? {} : { password: passwordDraft.trim() }),
          })
          setPasswordDraft('')
          applyStatus(payload)
          notify('settings', 'ok', t('section.saved'))
        })

      const clearPassword = () =>
        run('clear', 'password', async () => {
          const payload = await call('saveSettings', { clearPassword: true })
          applyStatus(payload)
          setTestResult(null)
          notify('password', 'ok', t('section.cleared'))
        })

      // The preview is a disclosure: pressing the button again collapses it instead of
      // re-fetching and leaving the panel stuck open.
      const runTest = () =>
        run('test', 'password', async () => {
          // Pass a typed-but-unsaved password so the check can run before saving. The Host uses
          // it for this one request and does not store it.
          const draft = passwordDraft.trim()
          const payload = await call('test', draft === '' ? {} : { password: draft })
          if (!mounted.current) return
          setTestResult(payload)
          notify('password', payload.ok ? 'ok' : 'error', payload.ok ? t('section.testOk') : t('section.testFailed'))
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
          notify('upload', 'ok', t('preview.ready', { rows: payload.rows.length, withConfig: payload.rowCounts?.withConfig ?? 0, files: payload.settingsFiles ?? 0, packages: payload.packages }))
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
      // instead of re-reading the remote backup and leaving the panel stuck open.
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
            files: restoreOptions.files,
          })
          if (!mounted.current) return
          setRestoreResult(payload)
          const failed = payload.rowsFailed.length + payload.installFailed.length + (payload.settingsFailed?.length ?? 0)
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
        return h('div', { className: 'wsync-root' }, h('style', null, CSS), h(Status, { tone: 'muted' }, t('status.loading')))
      }
      if (state === null) {
        return h(
          'div',
          { className: 'wsync-root' },
          h('style', null, CSS),
          h(Status, { tone: 'error' }, t('status.loadFailed', { message: loadError })),
        )
      }

      const remotePlan = remote?.plan
      const configured = state.hasPassword && state.serverUrl !== ''

      return h(
        'div',
        { className: 'wsync-root' },
        h('style', null, CSS),
        h('p', { className: 'wsync-intro' }, t('intro')),

        // ---- Credentials and target ----
        h(
          'section',
          { className: 'wsync-card' },
          h('h3', null, t('section.connection')),
          h(
            Field,
            { label: t('section.server'), hint: t('section.serverHint') },
            h('input', {
              className: 'wsync-input',
              type: 'url',
              spellCheck: false,
              placeholder: t('section.serverPlaceholder'),
              value: serverDraft,
              onChange: (event) => setServerDraft(event.target.value),
            }),
          ),
          // The remote folder belongs with the server URL it hangs off, so it sits directly below it.
          h(
            Field,
            { label: t('section.remotePath'), hint: t('section.remotePathHint') },
            h('input', {
              className: 'wsync-input',
              type: 'text',
              spellCheck: false,
              placeholder: t('section.remotePathPlaceholder'),
              value: remotePathDraft,
              onChange: (event) => setRemotePathDraft(event.target.value),
            }),
          ),
          h(
            Field,
            { label: t('section.username'), hint: t('section.usernameHint') },
            h('input', {
              className: 'wsync-input',
              type: 'text',
              autoComplete: 'username',
              spellCheck: false,
              placeholder: t('section.usernamePlaceholder'),
              value: usernameDraft,
              onChange: (event) => setUsernameDraft(event.target.value),
            }),
          ),
          // The password sits directly below the username it belongs to, with its own
          // clear and connectivity-test controls beside it.
          h(
            Field,
            { label: t('section.password') },
            h(
              'div',
              { className: 'wsync-row' },
              h('input', {
                className: 'wsync-input',
                type: 'password',
                autoComplete: 'new-password',
                spellCheck: false,
                // The saved password is shown as the placeholder, not as the value: the field
                // stays empty, so typing replaces the hint instead of appending to a mask,
                // and the mask can never be submitted as if it were the password.
                placeholder: state.hasPassword ? state.maskedPassword : t('section.passwordPlaceholder'),
                value: passwordDraft,
                onChange: (event) => setPasswordDraft(event.target.value),
                'aria-label': t('section.password'),
                ...(state.hasPassword ? { 'data-saved': 'true' } : {}),
              }),
              h(Button, { labels: [{ text: t('section.clearPassword'), active: true }], onClick: clearPassword, disabled: busy !== '' || !state.hasPassword, busy: busy === 'clear', variant: 'danger' }),
              h(Button, {
                labels: [
                  { text: t('section.test'), active: busy !== 'test' },
                  { text: t('section.testing'), active: busy === 'test' },
                ],
                onClick: runTest,
                // Testable with either a saved password or one still sitting in the field, so a
                // password can be verified before it is saved.
                disabled: busy !== '' || (!state.hasPassword && passwordDraft.trim() === ''),
                busy: busy === 'test',
              }),
            ),
          ),
          // "未保存" is about the stored password, so it must not sit above a passing result for
          // a draft: that reads as a contradiction. Once a draft has been checked, the report
          // below says everything this line would.
          state.hasPassword || testResult !== null
            ? null
            : h(Status, { tone: 'muted' }, t('section.passwordAbsent')),
          // The connectivity result belongs directly under the password row it is about, not at
          // the bottom of the card where it was easy to miss and looked unrelated.
          h(NoticeSlot, { notice: notices.password }),
          testResult ? h(TestReport, { result: testResult, t }) : null,
          h('small', { className: 'wsync-hint' }, t('section.passwordHint')),
          h('small', { className: 'wsync-hint' }, t('section.passwordKeep')),

          h('div', { className: 'wsync-sep' }),
          h(
            Field,
            { label: t('section.device'), hint: t('section.deviceHint') },
            h('input', {
              className: 'wsync-input',
              type: 'text',
              value: deviceDraft,
              onChange: (event) => setDeviceDraft(event.target.value),
            }),
          ),

          h('div', { className: 'wsync-sep' }),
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
              className: 'wsync-input',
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
            { className: 'wsync-row' },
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
          { className: 'wsync-card' },
          h('h3', null, t('upload.title')),
          h(
            'div',
            { className: 'wsync-row' },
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
              disabled: busy !== '' || !configured,
              busy: busy === 'upload',
              variant: 'primary',
              labels: [
                { text: t('upload.run'), active: busy !== 'upload' },
                { text: t('upload.running'), active: busy === 'upload' },
              ],
            }),
            state.davUrl ? h(Button, { labels: [{ text: t('upload.open'), active: true }], onClick: () => window.open(state.davUrl, '_blank', 'noopener,noreferrer') }) : null,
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
                h('div', { className: 'wsync-sub' }, t('preview.counts', { packages: preview.packages, bundles: preview.bundles, rows: preview.rows.length, withConfig: preview.rowCounts?.withConfig ?? 0, files: preview.settingsFiles ?? 0 })),
                h(
                  'div',
                  { className: 'wsync-kv' },
                  h('dt', null, t('preview.files')),
                  h('dd', null, preview.files.map((file) => `${file.name} (${file.bytes}B)`).join(' · ')),
                ),
                h(
                  'small',
                  { className: 'wsync-hint' },
                  preview.rowsSource === 'configEditor'
                    ? t('preview.sourceEditor')
                    : preview.rowsSource === 'patch'
                      ? t('preview.sourcePatch')
                      : t('preview.sourceUnavailable'),
                ),
                h('div', { className: 'wsync-sub' }, t('preview.rows', { count: preview.rows.length })),
                preview.rows.length === 0
                  ? h('small', { className: 'wsync-hint' }, t('preview.rowsEmpty'))
                  : h(
                      'ul',
                      { className: 'wsync-list' },
                      ...preview.rows.map((id) => h('li', { key: id }, h('code', null, id))),
                    ),
                h('div', { className: 'wsync-sub' }, t('preview.settings', { count: preview.settingsFiles ?? 0 })),
                (preview.settingsFiles ?? 0) === 0
                  ? h('small', { className: 'wsync-hint' }, t('preview.settingsNone'))
                  : h(
                      'ul',
                      { className: 'wsync-list' },
                      ...(preview.settingsGroups ?? []).map((label) => h('li', { key: label }, label)),
                    ),
                (preview.settingsSkipped ?? []).length > 0
                  ? h(Status, { tone: 'warn' }, preview.settingsSkipped.map((item) => `${item.path}：${item.reason}`).join('；'))
                  : null,
              )
            : null,
        ),

        // ---- Restore ----
        h(
          'section',
          { className: 'wsync-card' },
          h('h3', null, t('restore.title')),
          h(
            'div',
            { className: 'wsync-row' },
            h(Button, {
              onClick: doRemote,
              disabled: busy !== '' || !configured,
              busy: busy === 'remote',
              labels: [
                { text: t('restore.check'), active: busy !== 'remote' && remote === null },
                { text: t('restore.checking'), active: busy === 'remote' },
                { text: t('restore.hide'), active: busy !== 'remote' && remote !== null },
              ],
            }),
          ),
          !configured ? h(Status, { tone: 'muted' }, t('error.notConfigured')) : null,
          h(NoticeSlot, { notice: notices.restore }),
          remotePlan
            ? h(
                'div',
                null,
                h(Status, { tone: 'muted' }, t('restore.checked', { time: formatTime(t, remotePlan.createdAt), device: remotePlan.device || '—' })),
                h(
                  'div',
                  { className: 'wsync-kv' },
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
                  h('dt', null, t('restore.newRows', { count: remotePlan.newRows?.length ?? 0 })),
                  h(
                    'dd',
                    null,
                    (remotePlan.newRows?.length ?? 0) === 0 ? t('restore.none') : remotePlan.newRows.join(', '),
                  ),
                  h('dt', null, t('restore.enablement', { count: remotePlan.enablementChanges.length })),
                  h(
                    'dd',
                    null,
                    remotePlan.enablementChanges.length === 0
                      ? t('restore.none')
                      : remotePlan.enablementChanges.map((item) => `${item.moduleName} → ${item.enabled ? 'on' : 'off'}`).join(', '),
                  ),
                  ...(remotePlan.pluginSettings && remotePlan.pluginSettings.files > 0
                    ? [
                        h('dt', { key: 'settings-title' }, t('restore.settingsTitle', { count: remotePlan.pluginSettings.files, bytes: remotePlan.pluginSettings.bytes })),
                        h(
                          'dd',
                          { key: 'settings-body' },
                          h('div', null, remotePlan.pluginSettings.groups.join('、')),
                          remotePlan.pluginSettings.changed.length === 0
                            ? h('div', { className: 'wsync-hint' }, t('restore.settingsSame'))
                            : h('div', { className: 'wsync-hint' }, t('restore.settingsChanged', { files: remotePlan.pluginSettings.changed.slice(0, 8).join('、') + (remotePlan.pluginSettings.changed.length > 8 ? ` 等 ${remotePlan.pluginSettings.changed.length} 个` : '') })),
                        ),
                      ]
                    : []),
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
                h(Check, {
                  checked: restoreOptions.files,
                  onChange: (value) => setRestoreOptions((current) => ({ ...current, files: value })),
                  label: t('restore.optionFiles'),
                }),
                h(
                  'div',
                  { className: 'wsync-row' },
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
                      h('div', { className: 'wsync-sep' }),
                      h('div', { className: 'wsync-sub' }, t('restore.patch')),
                      h('small', { className: 'wsync-hint' }, t('restore.patchWarn')),
                      h(
                        'div',
                        { className: 'wsync-row' },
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
                h(Status, { tone: restoreResult.rowsFailed.length > 0 || restoreResult.installFailed.length > 0 || (restoreResult.settingsFailed?.length ?? 0) > 0 ? 'warn' : 'ok' }, t('restore.doneRows', { count: restoreResult.rowsApplied.length })),
                h(Status, { tone: 'muted' }, t('restore.doneMerged', { added: restoreResult.rowsMerged?.length ?? 0, updated: restoreResult.mergedUpdated?.length ?? 0 })),
                h(Status, { tone: 'muted' }, t('restore.doneSettings', { count: restoreResult.settingsWritten?.length ?? 0 })),
                h(Status, { tone: 'muted' }, t('restore.doneFailedRows', { count: restoreResult.rowsFailed.length })),
                h(Status, { tone: 'muted' }, t('restore.donePlugins', { count: restoreResult.pluginsEnabled.length })),
                h(Status, { tone: 'muted' }, t('restore.doneInstalled', { count: restoreResult.installed.length })),
                h(Status, { tone: 'muted' }, t('restore.doneInstallFailed', { count: restoreResult.installFailed.length })),
                restoreResult.restartRequired ? h(Status, { tone: 'warn' }, t('restore.restart')) : null,
                restoreResult.rowsFailed.length > 0
                  ? h(
                      'ul',
                      { className: 'wsync-list' },
                      ...restoreResult.rowsFailed.map((item) => h('li', { key: item.id }, `${item.id}：${item.reason}`)),
                    )
                  : null,
                restoreResult.installFailed.length > 0
                  ? h(
                      'ul',
                      { className: 'wsync-list' },
                      ...restoreResult.installFailed.map((item) => h('li', { key: item.name }, `${item.name}：${item.reason}`)),
                    )
                  : null,
                (restoreResult.settingsFailed?.length ?? 0) > 0
                  ? h(
                      'ul',
                      { className: 'wsync-list' },
                      ...restoreResult.settingsFailed.map((item) => h('li', { key: item.path }, `${item.path}：${item.reason}`)),
                    )
                  : null,
              )
            : null,
        ),

        // ---- Status ----
        h(
          'section',
          { className: 'wsync-card' },
          h('h3', null, t('status.title')),
          h(
            'dl',
            { className: 'wsync-kv' },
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
            console.warn('[dsh-webdav-sync] locale register failed for', id, error)
          }
        }
        return () => {
          for (const dispose of disposers) dispose()
        }
      }, 'dsh-webdav-sync: dictionaries')

      const activeId = () => activeLocale(locale)

      const label = () => {
        const dictionary = LOCALES[resolveLocale(activeId())] ?? LOCALES.en
        return dictionary['nav']
      }

      ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          {
            name: 'settings.section',
            id: 'dsh-webdav-sync',
            order: 60,
            label,
            locale: NS,
            inject: () => ({ localeRuntime: locale }),
          },
          WebDavSyncSettings,
        ),
      )
    }

    return { inject, apply }
  },
})
