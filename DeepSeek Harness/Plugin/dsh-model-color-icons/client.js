/* Full-colour vendor marks and hold-to-sort rows for the dsh-claude-style model picker.
 * Does not modify dsh-claude-style files. Both features are registered with ctx.effect
 * and tear down cleanly when the bundle is disabled or removed. */
window.__ModuleLoader__.load({
  id: 'dsh-model-color-icons',
  factory() {
    const STYLE_ID = 'dsh-model-color-icons-style'
    const ORDER_STORAGE_KEY = 'dsh-model-color-icons:model-order:v1'
    const ROW_SELECTOR = '.dsh-claude-model-option'
    const HOLD_MS = 220
    const START_MOVE_PX = 5
    const OFFICIAL_GROUP_ID = 'deepseek-official'
    const ACCOUNT_GROUP_ID = 'deepseek-account'

    const CSS = [
      // Colour layers (stock 0.25.0 hides these on dark canvases).
      'body[data-dsh-claude-style] .dsh-claude-model-combine .dsh-combine-mark-color:not(.dsh-combine-mark-mono){display:block!important}',
      'body[data-dsh-claude-style] .dsh-claude-model-combine .dsh-combine-mark-mono:not(.dsh-combine-mark-color){display:none!important}',
      // A little breathing room between the inline brand mark and the model name.
      'body[data-dsh-claude-style] .dsh-claude-model-name .dsh-claude-model-combine{margin-right:4px!important}',
      // Context usage ring: force the button box itself to an exact square
      // with border-radius:50% so its own background + box-shadow form a true circle.
      'body[data-dsh-claude-style] [data-dsh-claude-meter-ring][data-dsh-claude-meter-ring]>button,body[data-dsh-claude-style] [data-dsh-claude-meter-ring][data-dsh-claude-meter-ring]>button:hover,body[data-dsh-claude-style] [data-dsh-claude-meter-ring][data-dsh-claude-meter-ring]>button[aria-expanded="true"]{width:24px!important;min-width:24px!important;max-width:24px!important;height:24px!important;min-height:24px!important;max-height:24px!important;padding:0!important;margin:0!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;box-sizing:border-box!important;border-radius:50%!important;corner-shape:round!important;overflow:visible!important;transition:background-color 120ms ease,box-shadow 120ms ease}',
      'body[data-dsh-claude-style] [data-dsh-claude-meter-ring][data-dsh-claude-meter-ring]>button{background:transparent!important;box-shadow:none!important}',
      'body[data-dsh-claude-style] [data-dsh-claude-meter-ring][data-dsh-claude-meter-ring]>button:hover:not([aria-expanded="true"]){background:var(--dsh-claude-hover-bg,rgba(0,0,0,.08))!important;box-shadow:0 1px 1.5px rgba(0,0,0,.16),0 0 0 0.5px var(--dsw-alias-border-l2,rgba(0,0,0,.1))!important}',
      'body[data-dsh-claude-style] [data-dsh-claude-meter-ring][data-dsh-claude-meter-ring]>button[aria-expanded="true"],body[data-dsh-claude-style] [data-dsh-claude-meter-ring][data-dsh-claude-meter-ring]>button[aria-expanded="true"]:hover{background:transparent!important;box-shadow:none!important}',
      'body[data-dsh-claude-style] [data-dsh-claude-meter-ring][data-dsh-claude-meter-ring]>button>svg{flex:none;margin:0}',
      // Hold-to-sort affordances. The original row itself stays at its layout slot
      // and is translated to follow the pointer, so it keeps its exact DOM context,
      // fonts, icon metrics and spacing. Siblings glide to their preview slots.
      'body[data-dsh-claude-style] .dsh-claude-model-option.dsh-mci-sort-dragging{position:relative;z-index:20;cursor:grabbing;outline:1.5px solid var(--dsw-alias-brand-primary,#d97757)!important;outline-offset:-1.5px;border-radius:6px;box-shadow:0 8px 24px rgba(0,0,0,.28),0 2px 6px rgba(0,0,0,.18)!important;transition:none!important}',
      'body[data-dsh-claude-style] .dsh-claude-model-option.dsh-mci-sort-shift{transition:transform 160ms cubic-bezier(.2,.8,.2,1)}',
      'body.dsh-mci-sort-active,body.dsh-mci-sort-active *{cursor:grabbing!important;user-select:none!important;-webkit-user-select:none!important}',
      // Brand mark borrowed from the model list and placed on the picker trigger button.
      'body[data-dsh-claude-style] .dsh-claude-model-btn>.dsh-mci-seat-icon{display:block;flex:none;width:1.05em;height:1cap;margin-right:4px;overflow:visible}',
      'body[data-dsh-claude-style] .dsh-claude-model-btn>.dsh-mci-seat-icon svg{display:block;height:100%;width:auto;overflow:visible}',
    ].join('\n')

    function isOption(el) {
      return el instanceof Element && el.matches(ROW_SELECTOR)
    }

    function readSavedOrder() {
      try {
        const raw = localStorage.getItem(ORDER_STORAGE_KEY)
        if (!raw) return []
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return []
        return parsed.filter(item => typeof item === 'string' && item.length > 0 && item.length < 400)
      } catch {
        return []
      }
    }

    function writeSavedOrder(order) {
      try {
        localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(order))
      } catch {
        // Storage may be disabled; ordering still applies for this page lifetime.
      }
    }

    function modelKey(providerId, modelId) {
      return String(providerId) + '\n' + String(modelId)
    }

    // Splits direct children into contiguous runs of model option rows so rows never
    // jump across provider headers, dividers, or the "more models" entry cell.
    function siblingRuns(parent) {
      const runs = []
      let current = []
      for (const child of Array.from(parent.children)) {
        if (isOption(child)) {
          current.push(child)
        } else if (current.length > 0) {
          runs.push(current)
          current = []
        }
      }
      if (current.length > 0) runs.push(current)
      return runs
    }

    function moveRunOrder(parent, orderedEls, originalRun) {
      if (originalRun.length < 2) return
      const present = originalRun.filter(el => el.parentNode === parent)
      if (present.length < 2) return
      const last = present[present.length - 1]
      const marker = document.createComment('dsh-mci-order')
      parent.insertBefore(marker, last.nextSibling)
      for (const el of orderedEls) {
        if (el.parentNode === parent) parent.insertBefore(el, marker)
      }
      marker.remove()
    }

    function installModelSort(ctx) {
      let disposed = false
      let savedOrder = readSavedOrder()
      let lookupSnapshot = null
      let lookupGroups = []
      let applyQueued = false
      let pending = null
      let drag = null
      let suppressClickUntil = 0
      let suppressContextUntil = 0

      function getSnapshot() {
        try {
          const dirs = ctx.get('modelDirectories')
          const uiSession = ctx.get('uiSession')
          const sessionKey = uiSession && uiSession.current && uiSession.current.value
            ? uiSession.current.value.key
            : null
          let directory = null
          if (dirs && typeof dirs.directoryFor === 'function' && sessionKey) {
            directory = dirs.directoryFor(sessionKey)
          } else if (dirs && dirs.store) {
            directory = dirs
          }
          const snap = directory && directory.store && typeof directory.store.getSnapshot === 'function'
            ? directory.store.getSnapshot()
            : null
          return snap && Array.isArray(snap.groups) ? snap : null
        } catch {
          return null
        }
      }

      function getLookup() {
        const snap = getSnapshot()
        if (snap === lookupSnapshot && snap !== null) return lookupGroups
        lookupSnapshot = snap
        lookupGroups = []
        if (!snap) return lookupGroups
        for (const group of snap.groups) {
          if (!group || typeof group.id !== 'string' || !Array.isArray(group.models)) continue
          const headerCandidates = group.id === ACCOUNT_GROUP_ID
            ? ['DeepSeek 账号', 'DeepSeek Account', group.name || group.id, group.id]
            : [group.name || group.id, group.id]
          const models = group.models
            .filter(m => m && typeof m.id === 'string')
            .map(m => ({ id: m.id, label: String(m.name || m.id) }))
          lookupGroups.push({ id: group.id, headerCandidates, models })
        }
        return lookupGroups
      }

      function matchGroupByHeader(groups, headerText) {
        for (const group of groups) {
          if (group.headerCandidates.some(c => c && String(c).trim() === headerText)) return group
        }
        return null
      }

      function pickModelFromGroup(group, label, used) {
        if (!group) return null
        for (const m of group.models) {
          if (m.label === label && !used.has(modelKey(group.id, m.id))) return m
        }
        for (const m of group.models) {
          if (m.id === label && !used.has(modelKey(group.id, m.id))) return m
        }
        return null
      }

      function resolveRowsInRoot(root) {
        const groups = getLookup()
        const keys = new Map()
        if (!groups.length) return keys
        const rows = Array.from(root.querySelectorAll(ROW_SELECTOR))
        // Per group container scope so repeated model names across providers stay distinct.
        const byParent = new Map()
        for (const row of rows) {
          const parent = row.parentElement
          if (!parent) continue
          if (!byParent.has(parent)) byParent.set(parent, [])
          byParent.get(parent).push(row)
        }
        for (const containerRows of byParent.values()) {
          const used = new Set()
          for (const row of containerRows) {
            const label = String(
              row.getAttribute('aria-label')
              || (row.querySelector('.dsh-claude-model-name') || {}).textContent
              || '',
            ).trim()
            const section = row.closest('.dsh-claude-model-group-section')
            let key = null
            if (section && section.contains(row)) {
              const rule = section.querySelector(':scope > .dsh-claude-model-rule')
              const nameEl = rule ? rule.querySelector('.dsh-claude-model-rule-name') : null
              const headerText = nameEl ? nameEl.textContent.trim() : ''
              let group = headerText ? matchGroupByHeader(groups, headerText) : null
              if (!group && !headerText) group = groups.find(g => g.id === OFFICIAL_GROUP_ID) || null
              const picked = pickModelFromGroup(group, label, used)
              if (picked && group) key = modelKey(group.id, picked.id)
            }
            if (!key) {
              const official = groups.find(g => g.id === OFFICIAL_GROUP_ID)
              const fromOfficial = pickModelFromGroup(official, label, used)
              if (fromOfficial && official) {
                key = modelKey(official.id, fromOfficial.id)
              } else {
                for (const group of groups) {
                  const picked = pickModelFromGroup(group, label, used)
                  if (picked) {
                    key = modelKey(group.id, picked.id)
                    break
                  }
                }
              }
            }
            if (key) {
              used.add(key)
              keys.set(row, key)
            }
          }
        }
        return keys
      }

      function applyOrderToRoot(root) {
        const keys = resolveRowsInRoot(root)
        if (keys.size < 2) return
        const rank = new Map()
        savedOrder.forEach((key, index) => { if (!rank.has(key)) rank.set(key, index) })
        const parents = new Set()
        for (const row of root.querySelectorAll(ROW_SELECTOR)) {
          if (row.parentElement) parents.add(row.parentElement)
        }
        for (const parent of parents) {
          for (const run of siblingRuns(parent)) {
            if (run.length < 2) continue
            let rankedCount = 0
            for (const el of run) if (rank.has(keys.get(el))) rankedCount += 1
            if (rankedCount < 2) continue
            const sorted = run.slice().sort((a, b) => {
              const ra = rank.has(keys.get(a)) ? rank.get(keys.get(a)) : Number.MAX_SAFE_INTEGER
              const rb = rank.has(keys.get(b)) ? rank.get(keys.get(b)) : Number.MAX_SAFE_INTEGER
              if (ra !== rb) return ra - rb
              return run.indexOf(a) - run.indexOf(b)
            })
            if (sorted.some((el, i) => el !== run[i])) {
              moveRunOrder(parent, sorted, run)
            }
          }
        }
      }

      function findPopoverRoots() {
        const nodes = document.querySelectorAll('.dsh-claude-model-popover, .dsh-claude-model-sub-body')
        const roots = []
        for (const node of Array.from(nodes)) {
          // Skip a root nested inside another matched popover root; its rows are already covered.
          if (node.parentElement && node.parentElement.closest('.dsh-claude-model-popover')) continue
          roots.push(node)
        }
        return roots
      }

      function applyAll() {
        if (disposed || drag || !savedOrder.length) return
        const roots = findPopoverRoots()
        if (!roots.length) return
        if (observer) observer.disconnect()
        try {
          for (const root of roots) applyOrderToRoot(root)
        } finally {
          observeBody()
        }
      }

      function scheduleApply() {
        if (disposed || applyQueued || drag) return
        applyQueued = true
        queueMicrotask(() => {
          applyQueued = false
          if (disposed || drag) return
          if (document.querySelector(ROW_SELECTOR)) applyAll()
        })
      }

      const observer = typeof MutationObserver === 'function' ? new MutationObserver(scheduleApply) : null
      function observeBody() {
        if (observer && document.body) {
          observer.observe(document.body, { childList: true, subtree: true })
        }
      }
      observeBody()

      function cancelPending() {
        if (!pending) return
        clearTimeout(pending.timer)
        pending = null
      }

      function findScrollParent(el) {
        let cur = el.parentElement
        while (cur) {
          if (cur.scrollHeight > cur.clientHeight + 4) {
            const style = getComputedStyle(cur)
            if (/(auto|scroll|overlay)/.test(style.overflowY)) return cur
          }
          cur = cur.parentElement
        }
        return null
      }

      function viewportTopOf(el) {
        const entry = drag && drag.layout.find(item => item.el === el)
        if (!entry) return el.getBoundingClientRect().top
        const scrolled = drag.scrollEl ? drag.scrollEl.scrollTop - drag.scrollTopStart : 0
        return entry.top - scrolled
      }

      function clampRowDelta(dy) {
        if (!drag.scrollEl) return dy
        const rect = drag.scrollEl.getBoundingClientRect()
        const entry = drag.layout.find(item => item.el === drag.row)
        if (!entry) return dy
        const scrolled = drag.scrollEl.scrollTop - drag.scrollTopStart
        const rowTop = entry.top - scrolled
        const minDy = rect.top + 2 - rowTop
        const maxDy = rect.bottom - 2 - entry.height - rowTop
        return Math.min(Math.max(dy, minDy), Math.max(dy, Math.max(minDy, maxDy)))
      }

      function updateDragTransform() {
        if (!drag) return
        // Integer CSS pixel offsets keep glyph baselines off fractional pixels,
        // avoiding subpixel anti-aliasing shimmer while the pointer moves slowly.
        const dy = Math.round(clampRowDelta(drag.lastY - drag.startY))
        const transform = dy !== 0 ? `translate3d(0, ${dy}px, 0)` : ''
        if (drag.row.style.transform !== transform) drag.row.style.transform = transform
      }

      function renderDragFrame() {
        if (!drag) return
        drag.renderRaf = 0
        updateDragPosition()
        updateDragTransform()
      }

      function scheduleRenderDrag() {
        if (!drag || drag.renderRaf) return
        drag.renderRaf = requestAnimationFrame(renderDragFrame)
      }

      function autoScrollTick() {
        if (!drag) return
        const { scrollEl } = drag
        if (scrollEl && scrollEl.isConnected) {
          const rect = scrollEl.getBoundingClientRect()
          const edge = 48
          let speed = 0
          if (drag.lastY < rect.top + edge) {
            speed = -Math.min(16, Math.max(2, (rect.top + edge - drag.lastY) / edge * 16))
          } else if (drag.lastY > rect.bottom - edge) {
            speed = Math.min(16, Math.max(2, (drag.lastY - (rect.bottom - edge)) / edge * 16))
          }
          if (speed !== 0) {
            const before = scrollEl.scrollTop
            scrollEl.scrollTop = before + speed
            if (scrollEl.scrollTop !== before) scheduleRenderDrag()
          }
        }
        drag.scrollRaf = requestAnimationFrame(autoScrollTick)
      }

      function beginDrag() {
        if (!pending || disposed) return
        const { row, pointerId, startX, startY } = pending
        const lastX = pending.lastX
        const lastY = pending.lastY
        clearTimeout(pending.timer)
        pending = null
        if (!row.isConnected || !row.parentElement) return
        const parent = row.parentElement
        const run = siblingRuns(parent).find(r => r.includes(row))
        if (!run || run.length < 2) return
        const rect = row.getBoundingClientRect()
        const scrollEl = findScrollParent(row)
        const layout = run.map(el => {
          const r = el.getBoundingClientRect()
          return { el, top: r.top, height: r.height }
        })
        const prevBg = row.style.getPropertyValue('background-color')
        const prevBgPriority = row.style.getPropertyPriority('background-color')
        const card = row.closest('.dsh-claude-popover-card')
        let bg = card ? getComputedStyle(card).backgroundColor : ''
        if (!bg || bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') bg = '#2b2b2b'
        row.style.setProperty('background-color', bg, 'important')

        drag = {
          pointerId,
          row,
          parent,
          initialRun: run.slice(),
          layout,
          startX,
          startY,
          lastX,
          lastY,
          prevBg,
          prevBgPriority,
          desiredOrder: run.slice(),
          scrollEl,
          scrollTopStart: scrollEl ? scrollEl.scrollTop : 0,
          scrollRaf: 0,
          renderRaf: 0,
          prevOverflowAnchor: '',
        }
        if (scrollEl) {
          drag.prevOverflowAnchor = scrollEl.style.getPropertyValue('overflow-anchor')
          scrollEl.style.setProperty('overflow-anchor', 'none')
        }
        row.classList.add('dsh-mci-sort-dragging')
        for (const el of run) if (el !== row) el.classList.add('dsh-mci-sort-shift')
        document.body.classList.add('dsh-mci-sort-active')
        // Do not setPointerCapture: capture boundary events make the skin popover
        // fire mouseleave and run its 150ms auto-close timer. Window listeners below
        // already receive every pointermove/pointerup for this pointer.
        drag.scrollRaf = requestAnimationFrame(autoScrollTick)
        updateDragPosition()
        updateDragTransform()
      }

      function findRunContaining(parent, row) {
        return siblingRuns(parent).find(r => r.includes(row)) || null
      }

      function updateDragPosition() {
        if (!drag) return
        const { row, parent } = drag
        if (!row.isConnected || row.parentElement !== parent) {
          endDrag(false)
          return
        }
        const run = drag.initialRun.filter(el => el.isConnected && el.parentElement === parent)
        if (run.length < 2) return
        const others = run.filter(el => el !== row)
        const pointerY = drag.lastY
        let targetIndex = 0
        for (const el of others) {
          const entry = drag.layout.find(item => item.el === el)
          const height = entry ? entry.height : el.getBoundingClientRect().height
          if (pointerY > viewportTopOf(el) + height / 2) targetIndex += 1
        }
        const desired = others.slice()
        desired.splice(targetIndex, 0, row)
        drag.desiredOrder = desired
        // Preview the insertion gap: every sibling glides to the slot it would take
        // if the dragged row were dropped at targetIndex. The dragged row keeps its
        // own layout slot until drop, so no DOM reorder happens mid-drag.
        const scrolled = drag.scrollEl ? drag.scrollEl.scrollTop - drag.scrollTopStart : 0
        const first = drag.layout[0]
        const baseTop = first ? first.top - scrolled : 0
        let offset = 0
        const slotTops = drag.layout.map(entry => {
          const top = baseTop + offset
          offset += entry.height
          return top
        })
        desired.forEach((el, index) => {
          if (el === row) return
          const dy = Math.round((slotTops[index] - viewportTopOf(el)) * 10) / 10
          const transform = Math.abs(dy) > 0.5 ? `translate3d(0, ${dy}px, 0)` : ''
          if (el.style.transform !== transform) el.style.transform = transform
        })
      }

      function persistVisibleOrder(keys) {
        const list = keys.filter(k => typeof k === 'string' && k.length > 0)
        if (!list.length) return
        const own = new Set(list)
        savedOrder = savedOrder.filter(k => !own.has(k)).concat(list)
        writeSavedOrder(savedOrder)
      }

      function endDrag(commit) {
        if (!drag) return
        const current = drag
        cancelAnimationFrame(current.scrollRaf)
        cancelAnimationFrame(current.renderRaf)
        if (current.scrollEl && current.scrollEl.isConnected) {
          if (current.prevOverflowAnchor) current.scrollEl.style.setProperty('overflow-anchor', current.prevOverflowAnchor)
          else current.scrollEl.style.removeProperty('overflow-anchor')
        }
        const { row, parent, initialRun } = current
        row.style.transform = ''
        if (current.prevBg) row.style.setProperty('background-color', current.prevBg, current.prevBgPriority)
        else row.style.removeProperty('background-color')
        for (const el of initialRun) {
          if (el === row) continue
          el.classList.remove('dsh-mci-sort-shift')
          el.style.transform = ''
        }
        row.classList.remove('dsh-mci-sort-dragging')
        document.body.classList.remove('dsh-mci-sort-active')
        drag = null
        if (commit && row.isConnected && row.parentElement === parent) {
          const run = findRunContaining(parent, row) || []
          const desired = current.desiredOrder.filter(el => run.includes(el))
          for (const el of run) if (!desired.includes(el)) desired.push(el)
          if (desired.some((el, i) => el !== run[i])) moveRunOrder(parent, desired, run)
          const keysByEl = resolveRowsInRoot(parent.closest('.dsh-claude-model-popover, .dsh-claude-model-sub-body') || document)
          persistVisibleOrder(desired.map(el => keysByEl.get(el)).filter(Boolean))
        }
        suppressClickUntil = performance.now() + 180
        suppressContextUntil = performance.now() + 600
        scheduleApply()
      }

      function onPointerDown(ev) {
        if (disposed || ev.button !== 0 || pending || drag) return
        if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return
        const target = ev.target instanceof Element ? ev.target : null
        if (!target) return
        const row = target.closest(ROW_SELECTOR)
        if (!row || !row.closest('.dsh-claude-model-popover, .dsh-claude-model-sub-body, .dsh-claude-popover-body')) return
        const innerInteractive = target.closest('button, a, input, select, textarea, [role="button"]')
        if (innerInteractive && innerInteractive !== row) return
        const item = {
          pointerId: ev.pointerId,
          pointerType: ev.pointerType || 'mouse',
          row,
          startX: ev.clientX,
          startY: ev.clientY,
          lastX: ev.clientX,
          lastY: ev.clientY,
          timer: 0,
        }
        item.timer = window.setTimeout(beginDrag, HOLD_MS)
        pending = item
      }

      function onPointerMove(ev) {
        if (pending && ev.pointerId === pending.pointerId && !drag) {
          pending.lastX = ev.clientX
          pending.lastY = ev.clientY
          if (Math.hypot(ev.clientX - pending.startX, ev.clientY - pending.startY) > START_MOVE_PX) {
            // Mouse/pen: moving straight away starts the drag at once, so the row
            // follows the pointer without waiting out the hold delay. Touch keeps
            // the hold delay so a finger swipe still scrolls the list.
            if (pending.pointerType === 'mouse' || pending.pointerType === 'pen') beginDrag()
            else cancelPending()
          }
          return
        }
        if (!drag || ev.pointerId !== drag.pointerId) return
        drag.lastX = ev.clientX
        drag.lastY = ev.clientY
        if (ev.cancelable) ev.preventDefault()
        ev.stopImmediatePropagation()
        scheduleRenderDrag()
      }

      function onPointerUp(ev) {
        if (pending && ev.pointerId === pending.pointerId && !drag) {
          cancelPending()
          return
        }
        if (!drag || ev.pointerId !== drag.pointerId) return
        if (ev.cancelable) ev.preventDefault()
        ev.stopImmediatePropagation()
        endDrag(ev.type === 'pointerup')
      }

      function onWindowHoverEvent(ev) {
        if (drag) ev.stopImmediatePropagation()
      }

      function onClickCapture(ev) {
        if (suppressClickUntil && performance.now() < suppressClickUntil) {
          suppressClickUntil = 0
          ev.preventDefault()
          ev.stopImmediatePropagation()
        }
      }

      function onContextMenu(ev) {
        if (drag || (suppressContextUntil && performance.now() < suppressContextUntil)) {
          const target = ev.target instanceof Element ? ev.target : null
          if (drag || (target && target.closest(ROW_SELECTOR))) {
            ev.preventDefault()
            ev.stopImmediatePropagation()
          }
        }
      }

      function onKeyDown(ev) {
        if (ev.key !== 'Escape') return
        if (drag) {
          ev.preventDefault()
          ev.stopImmediatePropagation()
          endDrag(false)
        } else if (pending) {
          cancelPending()
        }
      }

      document.addEventListener('pointerdown', onPointerDown, true)
      window.addEventListener('pointermove', onPointerMove, { capture: true, passive: false })
      window.addEventListener('pointerup', onPointerUp, { capture: true, passive: false })
      window.addEventListener('pointercancel', onPointerUp, { capture: true, passive: false })
      window.addEventListener('pointerover', onWindowHoverEvent, true)
      window.addEventListener('pointerout', onWindowHoverEvent, true)
      window.addEventListener('mouseover', onWindowHoverEvent, true)
      window.addEventListener('mouseout', onWindowHoverEvent, true)
      window.addEventListener('click', onClickCapture, true)
      window.addEventListener('contextmenu', onContextMenu, true)
      window.addEventListener('keydown', onKeyDown, true)

      scheduleApply()

      return () => {
        disposed = true
        cancelPending()
        if (drag) endDrag(false)
        if (observer) observer.disconnect()
        document.removeEventListener('pointerdown', onPointerDown, true)
        window.removeEventListener('pointermove', onPointerMove, { capture: true })
        window.removeEventListener('pointerup', onPointerUp, { capture: true })
        window.removeEventListener('pointercancel', onPointerUp, { capture: true })
        window.removeEventListener('pointerover', onWindowHoverEvent, true)
        window.removeEventListener('pointerout', onWindowHoverEvent, true)
        window.removeEventListener('mouseover', onWindowHoverEvent, true)
        window.removeEventListener('mouseout', onWindowHoverEvent, true)
        window.removeEventListener('click', onClickCapture, true)
        window.removeEventListener('contextmenu', onContextMenu, true)
        window.removeEventListener('keydown', onKeyDown, true)
        document.querySelectorAll('.dsh-mci-sort-ghost').forEach(el => el.remove())
        document.querySelectorAll('.dsh-mci-sort-shift').forEach(el => {
          el.classList.remove('dsh-mci-sort-shift')
          el.style.transform = ''
        })
        document.querySelectorAll('.dsh-mci-sort-dragging').forEach(el => {
          el.classList.remove('dsh-mci-sort-dragging')
          el.style.transform = ''
          el.style.removeProperty('background-color')
        })
        document.body?.classList.remove('dsh-mci-sort-active')
      }
    }

    function hashString(str) {
      let h = 5381
      for (let i = 0; i < str.length; i++) h = ((h << 5) + h) ^ str.charCodeAt(i)
      return (h >>> 0).toString(36) + ':' + str.length
    }

    // Copies the brand mark from the matching row of the skin's model list onto the
    // picker trigger button (.dsh-claude-model-btn). Never touches skin files and
    // stays clear of the label's own child nodes so the text swap animation is intact.
    function installTriggerIconSync() {
      let disposed = false
      let queued = false

      function rowLabel(row) {
        const nameEl = row.querySelector('.dsh-claude-model-name')
        return String(row.getAttribute('aria-label') || (nameEl ? nameEl.textContent : '') || '').trim()
      }

      function findSourceRow(label) {
        const rows = Array.from(document.querySelectorAll(ROW_SELECTOR))
        if (!rows.length) return null
        for (const row of rows) {
          if (row.getAttribute('aria-checked') === 'true' && label && rowLabel(row) === label) return row
        }
        for (const row of rows) {
          if (label && rowLabel(row) === label) return row
        }
        if (!label) {
          const checked = rows.filter(r => r.getAttribute('aria-checked') === 'true')
          if (checked.length === 1) return checked[0]
        }
        return null
      }

      function sync() {
        if (disposed) return
        for (const btn of Array.from(document.querySelectorAll('.dsh-claude-model-btn'))) {
          if (!(btn instanceof HTMLElement)) continue
          const labelEl = btn.querySelector('.dsh-claude-model-btn-label')
          const label = String(
            (labelEl && labelEl.dataset && labelEl.dataset.text) || (labelEl ? labelEl.textContent : '') || '',
          ).trim()
          const row = findSourceRow(label)
          if (!row) continue
          const mark = row.querySelector('.dsh-claude-model-combine')
          const sig = (mark ? hashString(mark.outerHTML) : 'no-mark') + '|' + label
          const existing = btn.querySelector(':scope > .dsh-mci-seat-icon')
          if (!mark) {
            if (existing) existing.remove()
            if (btn.dataset.mciIconSig !== sig) btn.dataset.mciIconSig = sig
            continue
          }
          if (existing && btn.dataset.mciIconSig === sig) continue
          const clone = mark.cloneNode(true)
          clone.classList.add('dsh-mci-seat-icon')
          clone.setAttribute('aria-hidden', 'true')
          clone.removeAttribute('id')
          if (existing) existing.replaceWith(clone)
          else btn.insertBefore(clone, btn.firstChild)
          btn.dataset.mciIconSig = sig
        }
      }

      function schedule() {
        if (disposed || queued) return
        queued = true
        queueMicrotask(() => {
          queued = false
          sync()
        })
      }

      function isOwnIconNode(node) {
        return node instanceof Element && node.classList.contains('dsh-mci-seat-icon')
      }

      const observer = typeof MutationObserver === 'function'
        ? new MutationObserver(records => {
            for (const r of records) {
              if (r.type === 'childList' && r.target instanceof HTMLElement && r.target.classList.contains('dsh-claude-model-btn')) {
                const added = Array.from(r.addedNodes)
                const removed = Array.from(r.removedNodes)
                const onlyIconOps = (added.length === 0 || added.every(isOwnIconNode))
                  && (removed.length === 0 || removed.every(isOwnIconNode))
                if (onlyIconOps && (added.length > 0 || removed.length > 0)) continue
              }
              schedule()
              break
            }
          })
        : null
      if (observer && document.body) {
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['data-text', 'aria-checked'],
        })
      }
      schedule()

      return () => {
        disposed = true
        if (observer) observer.disconnect()
        document.querySelectorAll('.dsh-claude-model-btn > .dsh-mci-seat-icon').forEach(el => el.remove())
      }
    }

    return {
      apply(ctx) {
        ctx.effect(() => {
          const style = document.createElement('style')
          style.id = STYLE_ID
          style.dataset.plugin = 'dsh-model-color-icons'
          style.dataset.pluginCss = 'dsh-model-color-icons/style.css'
          style.textContent = CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'dsh-model-color-icons: colour marks and sort stylesheet')

        ctx.effect(() => installModelSort(ctx), 'dsh-model-color-icons: model picker hold-to-sort')
        ctx.effect(() => installTriggerIconSync(), 'dsh-model-color-icons: model button brand icon from list')
      },
    }
  },
})
