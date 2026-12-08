(() => {
  const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
  const SOURCE_LABELS = {
    settings: '本页配置',
    config: '插件设置',
    credentials: 'Harness 凭据',
    none: '未配置',
  }

  function renderInlineMd(mdText) {
    return esc(mdText)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  }

  function parseDayMarkdown(md) {
    const lines = String(md || '').split('\n')
    const entries = []
    for (const ln of lines) {
      const m = /^- \*\*(\d{2}:\d{2})\*\*\s+(.+)$/.exec(ln.trim())
      if (m) entries.push({ time: m[1], text: m[2] })
    }
    return entries
  }

  function formatDayHeader(dateStr) {
    const dayNum = dateStr.slice(8, 10)
    const d = new Date(`${dateStr}T12:00:00`)
    const wd = Number.isNaN(d.getTime()) ? '' : ` · 周${WEEKDAYS[d.getDay()]}`
    return { dayNum, monthLabel: `${dateStr.slice(0, 4)}.${dateStr.slice(5, 7)}${wd}` }
  }

  function fmtRecStamp(tsSec, durationMs) {
    const d = new Date((Number(tsSec) || 0) * 1000)
    const p = (n) => String(n).padStart(2, '0')
    const sec = Math.max(0, Math.round((Number(durationMs) || 0) / 1000))
    return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())} · 00:${p(sec)}`
  }

  function cutMemoDual(str) {
    let out = ''
    let c = 0
    let b = 0
    const enc = new TextEncoder()
    for (const ch of String(str || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()) {
      const w = charCols(ch)
      const nb = enc.encode(ch).length
      if (c + w > 40 || b + nb > 71) break
      out += ch
      c += w
      b += nb
    }
    return out.trim()
  }

  function playIconSvg(isPlaying) {
    return isPlaying
      ? '<svg viewBox="0 0 12 12" width="11" height="11" fill="currentColor" aria-hidden="true"><rect x="2" y="2" width="3" height="8" rx="1"/><rect x="7" y="2" width="3" height="8" rx="1"/></svg>'
      : '<svg viewBox="0 0 12 12" width="11" height="11" fill="currentColor" aria-hidden="true"><polygon points="3,2 10,6 3,10"/></svg>'
  }

  function applyCapsulesResponse(d) {
    if (!d) return
    if (Array.isArray(d.capsules)) state.capsules = d.capsules
    if (typeof d.markdown === 'string') state.capsuleMarkdown = d.markdown
    if (Array.isArray(d.days)) state.capsuleDays = d.days
    if (d.devicePending !== undefined) state.capsulePending = d.devicePending
    if (d.pulling !== undefined) state.capsulePulling = Boolean(d.pulling)
    if (d.storageDir) state.capsuleDir = d.storageDir
    if (d.apiKeyStatus) state.apiKeyStatus = d.apiKeyStatus
  }

  function renderNotesCard() {
    const days = state.capsuleDays || []
    const byId = new Map((state.capsules || []).map((it) => [it.id, it]))
    const exportBtn = $('exportMdBtn')
    exportBtn.disabled = !state.capsuleMarkdown

    if (state.editingCapId && byId.has(state.editingCapId) && document.querySelector(`[data-edit-input="${CSS.escape(state.editingCapId)}"]`)) {
      return
    }

    const view = $('renderedView')
    if (!days.length) {
      view.innerHTML = '<div class="note-empty">暂无闪念清单，在工牌录音同步后会自动转写整理</div>'
      return
    }

    view.innerHTML = days.map((day) => {
      const { dayNum, monthLabel } = formatDayHeader(day.date)
      const mdEntries = parseDayMarkdown(day.markdown)
      const rows = (day.itemIds || []).map((id, idx) => {
        const it = byId.get(id)
        if (!it) return ''
        const parsed = mdEntries[idx] || { time: '00:00', text: it.text }
        const isEdit = state.editingCapId === it.id
        return `<li class="entry-row ${isEdit ? 'is-editing' : ''}">
          <div class="entry-top">
            <div class="entry-meta-left">
              <span class="entry-time">${esc(parsed.time)}</span>
              ${it.syncedToMemo ? '<span class="entry-synced-tag">✓ 已加入待办</span>' : ''}
            </div>
            ${isEdit ? '' : `<div class="entry-hover-ops">
              ${it.syncedToMemo ? '' : `<button type="button" class="op-pill op-pill--memo" data-to-memo="${esc(it.id)}">同步到待办</button>`}
              <button type="button" class="op-pill" data-edit="${esc(it.id)}">编辑</button>
              <button type="button" class="op-pill op-pill--danger" data-del="${esc(it.id)}">删除</button>
            </div>`}
          </div>
          ${isEdit
            ? `<div class="edit-box">
                <textarea class="edit-textarea" data-edit-input="${esc(it.id)}">${esc(it.text)}</textarea>
                <div class="edit-actions">
                  <button type="button" class="mm-btn mm-btn--sm mm-btn--ghost" data-edit-cancel>取消</button>
                  <button type="button" class="mm-btn mm-btn--sm mm-btn--primary" data-edit-save="${esc(it.id)}">保存修改</button>
                </div>
              </div>`
            : `<p class="entry-prose" data-prose-edit="${esc(it.id)}" title="点击即可手动修改">${renderInlineMd(parsed.text)}</p>`}
        </li>`
      }).join('')

      return `<section class="day-chapter">
        <div class="day-rail">
          <span class="day-num">${esc(dayNum)}</span>
          <span class="day-sub">${esc(monthLabel)}</span>
        </div>
        <ul class="entry-list">${rows}</ul>
      </section>`
    }).join('')
  }

  function renderSyncAndKeyTile() {
    const list = state.capsules || []
    const readyCount = list.filter((x) => x.status === 'ready').length
    $('kpiOrganized').textContent = String(readyCount)
    $('kpiDevicePending').textContent = String(state.capsulePending || 0)

    const pullBtn = $('pullBtn')
    pullBtn.disabled = Boolean(state.capsulePulling)
    pullBtn.textContent = state.capsulePulling ? '拉取中…' : '立即拉取'

    const ks = state.apiKeyStatus || { configured: false, source: 'none', masked: '' }
    $('keyDot').className = `cap-dot ${ks.configured ? '' : 'cap-dot--warn'}`
    const showKey = state.showKeyBox || !ks.configured
    $('keyBox').classList.toggle('hidden', !showKey)
    $('keyBoxTitle').textContent = ks.configured ? 'DeepSeek API Key' : '填写你自己的 API Key'
    $('keyBoxStatus').textContent = ks.configured
      ? `${ks.masked} · ${SOURCE_LABELS[ks.source] || ks.source}`
      : '未配置'
    $('clearKeyBtn').classList.toggle('hidden', !(ks.configured && ks.source === 'settings'))
  }

  function describePendingRec(it) {
    if (it.status === 'transcribing') return { badge: '转写中', isErr: false, msg: '正在转写原话…', canRetry: false }
    if (it.status === 'organizing') {
      return {
        badge: '整理中',
        isErr: false,
        msg: it.rawText ? `正在整理文案…（${it.rawText}）` : '正在整理文案…',
        canRetry: false,
      }
    }
    if (it.status === 'empty') return { badge: '无语音', isErr: false, msg: '未识别到人声，可播放原声核对或重试', canRetry: true }
    if (it.status === 'failed') {
      const baseErr = it.error || '处理失败，可播放原声核对或重试'
      return {
        badge: it.errorStage === 'organize' ? '整理失败' : '转写失败',
        isErr: true,
        msg: it.rawText ? `${baseErr}｜原话：${it.rawText}` : baseErr,
        canRetry: true,
      }
    }
    return { badge: '待处理', isErr: false, msg: '等待转写整理…', canRetry: true }
  }

  function renderRecordingsTile() {
    const list = state.capsules || []
    const pendingList = list.filter((x) => x.status !== 'ready')
    const doneList = list.filter((x) => x.status === 'ready')

    const badge = $('recBadge')
    badge.textContent = pendingList.length ? `${pendingList.length} 条待处理` : `${doneList.length} 条已整理`
    badge.className = `rec-count-badge ${pendingList.some((r) => r.status === 'failed') ? 'rec-count-badge--alert' : ''}`

    const pendingEl = $('recPendingList')
    pendingEl.classList.toggle('hidden', !pendingList.length)
    pendingEl.innerHTML = pendingList.map((it) => {
      const info = describePendingRec(it)
      const isPlaying = state.playingCapId === it.id
      const pct = isPlaying ? Math.min(100, Math.max(0, Math.round(state.playingProgress * 100))) : 0
      return `<div class="rec-item ${info.isErr ? 'rec-item--err' : ''}" data-rec-row="${esc(it.id)}">
        <div class="rec-item-top">
          <button type="button" class="play-btn" data-play="${esc(it.id)}" aria-label="${isPlaying ? '暂停' : '播放原声'}">${playIconSvg(isPlaying)}</button>
          <span class="rec-stamp">${esc(fmtRecStamp(it.ts, it.durationMs))}</span>
          <span class="rec-tag ${info.isErr ? 'rec-tag--err' : 'rec-tag--busy'}">${esc(info.badge)}</span>
        </div>
        <p class="rec-raw">${esc(info.msg)}</p>
        <div class="rec-foot-bar">
          <div class="rec-track" data-rec-seek="${esc(it.id)}"><div class="rec-track-fill" style="width:${pct}%"></div></div>
          ${info.canRetry ? `<button type="button" class="op-pill op-pill--memo" data-retry="${esc(it.id)}">重试</button>` : ''}
          <a class="op-pill" href="/api/capsules/${encodeURIComponent(it.id)}.wav?download=1" download="${esc(it.filename)}">导出 WAV</a>
          <button type="button" class="op-pill op-pill--danger" data-del-rec="${esc(it.id)}">删除</button>
        </div>
      </div>`
    }).join('')

    $('recCleanNote').classList.toggle('hidden', pendingList.length > 0 || list.length === 0)

    const toggleBtn = $('toggleDoneRecs')
    toggleBtn.classList.toggle('hidden', doneList.length === 0)
    toggleBtn.textContent = state.showDoneRecordings
      ? `收起已整理录音（${doneList.length} 条）▴`
      : `展开已整理录音（${doneList.length} 条）▾`

    const doneWrap = $('recDoneWrap')
    doneWrap.classList.toggle('hidden', !(state.showDoneRecordings && doneList.length > 0))
    doneWrap.innerHTML = (state.showDoneRecordings && doneList.length > 0) ? doneList.map((it) => {
      const isPlaying = state.playingCapId === it.id
      const pct = isPlaying ? Math.min(100, Math.max(0, Math.round(state.playingProgress * 100))) : 0
      return `<div class="rec-item" data-rec-row="${esc(it.id)}">
        <div class="rec-item-top">
          <button type="button" class="play-btn" data-play="${esc(it.id)}" aria-label="${isPlaying ? '暂停' : '播放原声'}">${playIconSvg(isPlaying)}</button>
          <span class="rec-stamp">${esc(fmtRecStamp(it.ts, it.durationMs))}</span>
          <span class="rec-tag rec-tag--ok">已整理</span>
        </div>
        <p class="rec-raw">${esc(it.rawText || it.text)}</p>
        <div class="rec-foot-bar">
          <div class="rec-track" data-rec-seek="${esc(it.id)}"><div class="rec-track-fill" style="width:${pct}%"></div></div>
          <button type="button" class="op-pill" data-retry="${esc(it.id)}">重整理</button>
          <a class="op-pill" href="/api/capsules/${encodeURIComponent(it.id)}.wav?download=1" download="${esc(it.filename)}">导出 WAV</a>
        </div>
      </div>`
    }).join('') : ''
  }

  function renderCapsules() {
    renderNotesCard()
    renderSyncAndKeyTile()
    renderRecordingsTile()
  }

  let busyPollTimer = null
  function ensureBusyPolling() {
    const hasBusy = (state.capsules || []).some((x) => x.status === 'pending' || x.status === 'transcribing' || x.status === 'organizing')
    if (hasBusy && !busyPollTimer && state.tab === 'capsules') {
      busyPollTimer = setInterval(refreshCapsules, 1000)
    } else if ((!hasBusy || state.tab !== 'capsules') && busyPollTimer) {
      clearInterval(busyPollTimer)
      busyPollTimer = null
    }
  }

  async function refreshCapsules() {
    try {
      const r = await fetch('/api/capsules')
      if (!r.ok) {
        const errBody = await r.json().catch((err) => ({ detail: err.message }))
        throw new Error(errBody.detail || `HTTP ${r.status}`)
      }
      const d = await r.json()
      applyCapsulesResponse(d)
      renderCapsules()
      ensureBusyPolling()
    } catch (err) {
      console.warn('刷新闪念列表失败', err)
    }
  }

  function updateModalCounter() {
    const val = $('modalInput').value.trim()
    const c = cols(val)
    const b = utf8Bytes(val)
    const over = !val || c > 40 || b > 71
    const el = $('modalCounter')
    el.textContent = (c <= 40 && b > 71) ? `${Math.ceil(c / 2)} / 20 字（超 71 字节）` : `${Math.ceil(c / 2)} / 20 字`
    el.classList.toggle('modal-counter--over', over)
    $('modalConfirm').disabled = over
  }

  function openMemoModal(item, { prefillText, fullWarn = false, replaceDone = false } = {}) {
    state.memoModalCapId = item.id
    state.memoReplaceDone = Boolean(replaceDone)
    $('modalOrigin').textContent = item.text
    $('modalInput').value = prefillText ?? (item.todoDraft || cutMemoDual(item.text))
    $('modalWarn').classList.toggle('hidden', !fullWarn)
    $('modalConfirm').textContent = fullWarn ? '确认替换并同步' : '确认同步'
    updateModalCounter()
    $('memoModal').classList.remove('hidden')
    $('modalInput').focus()
  }

  async function submitToMemo(id, { text, replaceDone = false } = {}) {
    const r = await fetch(`/api/capsules/${encodeURIComponent(id)}/to-memo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...(text !== undefined ? { text } : {}), replaceDone }),
    })
    const d = await r.json().catch((err) => ({ detail: err.message }))
    if (r.status === 409) {
      const it = (state.capsules || []).find((x) => x.id === id)
      if (d.code === 'MEMO_FULL_HAS_DONE' && it) {
        openMemoModal(it, {
          prefillText: text !== undefined ? text : cutMemoDual(it.text),
          fullWarn: true,
          replaceDone: true,
        })
        return false
      }
      throw new Error(d.detail || '工牌待办已满 10 条且均未完成，请先清理后再同步')
    }
    if (!r.ok) throw new Error(d.detail || '同步待办失败')
    if (d.profile) {
      state.profile = d.profile
      state.profile.memos = sortMemos(state.profile.memos || [])
    }
    if (d.entry) {
      const idx = state.capsules.findIndex((x) => x.id === id)
      if (idx >= 0) state.capsules[idx] = d.entry
    }
    $('memoModal').classList.add('hidden')
    renderEditors()
    showToast('已同步到工牌待办')
    return true
  }

  async function deleteCapsule(id) {
    const r = await fetch(`/api/capsules/${encodeURIComponent(id)}`, { method: 'DELETE' })
    const d = await r.json().catch((err) => ({ detail: err.message }))
    if (!r.ok) throw new Error(d.detail || '删除失败')
    const capAudio = $('capAudio')
    if (state.playingCapId === id) {
      capAudio.pause()
      capAudio.removeAttribute('src')
      state.playingCapId = null
      state.playingProgress = 0
    }
    if (state.editingCapId === id) state.editingCapId = null
    applyCapsulesResponse(d)
    renderCapsules()
    showToast('已删除闪念')
  }

  // ---- Events ----
  $('exportMdBtn').addEventListener('click', () => {
    if (!state.capsuleMarkdown) return
    const a = document.createElement('a')
    a.href = '/api/capsules/markdown?download=1'
    a.download = 'capsules.md'
    document.body.appendChild(a)
    a.click()
    a.remove()
  })

  $('keyToggleBtn').addEventListener('click', () => {
    state.showKeyBox = !state.showKeyBox
    renderSyncAndKeyTile()
    if (state.showKeyBox) $('keyInput').focus()
  })

  $('saveKeyBtn').addEventListener('click', async () => {
    const apiKey = $('keyInput').value.trim()
    if (!apiKey) return showToast('请输入 DeepSeek API Key', true)
    $('saveKeyBtn').disabled = true
    try {
      const r = await fetch('/api/capsules/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-CB-Local': '1' },
        body: JSON.stringify({ apiKey }),
      })
      const d = await r.json().catch((err) => ({ detail: err.message }))
      if (!r.ok) throw new Error(d.detail || '保存失败')
      applyCapsulesResponse(d)
      $('keyInput').value = ''
      state.showKeyBox = false
      renderSyncAndKeyTile()
      showToast('语音 Key 已保存')
    } catch (err) {
      showToast(err.message || '保存失败', true)
    } finally {
      $('saveKeyBtn').disabled = false
    }
  })

  $('clearKeyBtn').addEventListener('click', async () => {
    $('clearKeyBtn').disabled = true
    try {
      const r = await fetch('/api/capsules/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-CB-Local': '1' },
        body: JSON.stringify({ apiKey: '' }),
      })
      const d = await r.json().catch((err) => ({ detail: err.message }))
      if (!r.ok) throw new Error(d.detail || '清除失败')
      applyCapsulesResponse(d)
      state.showKeyBox = true
      renderSyncAndKeyTile()
      showToast('已清除语音 Key')
    } catch (err) {
      showToast(err.message || '清除失败', true)
    } finally {
      $('clearKeyBtn').disabled = false
    }
  })

  let pullPollTimer = null
  $('pullBtn').addEventListener('click', async () => {
    try {
      const r = await fetch('/api/capsules/pull', { method: 'POST' })
      const d = await r.json().catch((err) => ({ detail: err.message }))
      if (!r.ok) throw new Error(d.detail || '拉取失败')
      state.capsulePulling = true
      renderSyncAndKeyTile()
      showToast('已通知工牌上传闪念录音')
      if (pullPollTimer) clearInterval(pullPollTimer)
      let ticks = 0
      pullPollTimer = setInterval(async () => {
        ticks++
        await refreshCapsules()
        if (!state.capsulePulling || ticks >= 15) {
          clearInterval(pullPollTimer)
          pullPollTimer = null
        }
      }, 1000)
    } catch (err) {
      showToast(err.message || '拉取失败', true)
    }
  })

  $('toggleDoneRecs').addEventListener('click', () => {
    state.showDoneRecordings = !state.showDoneRecordings
    renderRecordingsTile()
  })

  $('renderedView').addEventListener('click', async (e) => {
    const prose = e.target.closest('[data-prose-edit]')
    if (prose) {
      state.editingCapId = prose.dataset.proseEdit
      renderNotesCard()
      document.querySelector(`[data-edit-input="${CSS.escape(state.editingCapId)}"]`)?.focus()
      return
    }
    const btn = e.target.closest('button')
    if (!btn) return
    if (btn.dataset.edit) {
      state.editingCapId = btn.dataset.edit
      renderNotesCard()
      document.querySelector(`[data-edit-input="${CSS.escape(state.editingCapId)}"]`)?.focus()
      return
    }
    if (btn.dataset.editCancel !== undefined) {
      state.editingCapId = null
      renderNotesCard()
      return
    }
    if (btn.dataset.editSave) {
      const id = btn.dataset.editSave
      const input = document.querySelector(`[data-edit-input="${CSS.escape(id)}"]`)
      const text = input ? input.value.trim() : ''
      if (!text) return showToast('闪念正文不能为空', true)
      btn.disabled = true
      try {
        const r = await fetch(`/api/capsules/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        })
        const d = await r.json().catch((err) => ({ detail: err.message }))
        if (!r.ok) throw new Error(d.detail || '保存修改失败')
        if (d.entry) {
          const idx = state.capsules.findIndex((x) => x.id === id)
          if (idx >= 0) state.capsules[idx] = d.entry
        }
        applyCapsulesResponse(d)
        state.editingCapId = null
        renderCapsules()
        showToast('已保存修改')
      } catch (err) {
        showToast(err.message || '保存修改失败', true)
      } finally {
        btn.disabled = false
      }
      return
    }
    if (btn.dataset.toMemo) {
      const id = btn.dataset.toMemo
      const it = (state.capsules || []).find((x) => x.id === id)
      if (!it) return
      if (cols(it.text) <= 40 && utf8Bytes(it.text) <= 71) {
        btn.disabled = true
        try {
          await submitToMemo(id, {})
        } catch (err) {
          showToast(err.message || '同步待办失败', true)
        } finally {
          btn.disabled = false
        }
      } else {
        openMemoModal(it)
      }
      return
    }
    if (btn.dataset.del) {
      btn.disabled = true
      try {
        await deleteCapsule(btn.dataset.del)
      } catch (err) {
        showToast(err.message || '删除失败', true)
        btn.disabled = false
      }
    }
  })

  const capAudio = $('capAudio')
  document.querySelector('.rec-tile').addEventListener('click', async (e) => {
    const seekBar = e.target.closest('[data-rec-seek]')
    if (seekBar && capAudio.duration > 0 && state.playingCapId === seekBar.dataset.recSeek) {
      const rect = seekBar.getBoundingClientRect()
      const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
      capAudio.currentTime = frac * capAudio.duration
      return
    }
    const btn = e.target.closest('button')
    if (!btn) return
    if (btn.dataset.play) {
      const id = btn.dataset.play
      if (state.playingCapId === id) {
        if (capAudio.paused) {
          capAudio.play().catch((err) => showToast(err?.message || '无法播放', true))
        } else {
          capAudio.pause()
          state.playingCapId = null
          state.playingProgress = 0
          renderRecordingsTile()
        }
        return
      }
      state.playingCapId = id
      state.playingProgress = 0
      capAudio.src = `/api/capsules/${encodeURIComponent(id)}.wav`
      renderRecordingsTile()
      capAudio.play().catch((err) => showToast(err?.message || '无法播放', true))
      return
    }
    if (btn.dataset.retry) {
      const id = btn.dataset.retry
      btn.disabled = true
      try {
        const r = await fetch(`/api/capsules/${encodeURIComponent(id)}/retry`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        })
        const d = await r.json().catch((err) => ({ detail: err.message }))
        if (!r.ok) throw new Error(d.detail || '重试失败')
        await refreshCapsules()
        showToast('已重新发起转写整理')
      } catch (err) {
        showToast(err.message || '重试失败', true)
        btn.disabled = false
      }
      return
    }
    if (btn.dataset.delRec) {
      btn.disabled = true
      try {
        await deleteCapsule(btn.dataset.delRec)
      } catch (err) {
        showToast(err.message || '删除失败', true)
        btn.disabled = false
      }
    }
  })

  capAudio.addEventListener('timeupdate', () => {
    if (!state.playingCapId || !capAudio.duration) return
    state.playingProgress = capAudio.currentTime / capAudio.duration
    const row = document.querySelector(`[data-rec-row="${CSS.escape(state.playingCapId)}"] .rec-track-fill`)
    if (row) row.style.width = `${Math.min(100, Math.round(state.playingProgress * 100))}%`
  })
  capAudio.addEventListener('ended', () => {
    state.playingCapId = null
    state.playingProgress = 0
    renderRecordingsTile()
  })

  $('modalInput').addEventListener('input', updateModalCounter)
  $('modalCancel').addEventListener('click', () => $('memoModal').classList.add('hidden'))
  $('memoModal').addEventListener('click', (e) => {
    if (e.target === $('memoModal')) $('memoModal').classList.add('hidden')
  })
  $('modalConfirm').addEventListener('click', async () => {
    const id = state.memoModalCapId
    const val = $('modalInput').value.trim()
    if (!id || !val) return
    $('modalConfirm').disabled = true
    try {
      await submitToMemo(id, { text: val, replaceDone: Boolean(state.memoReplaceDone) })
    } catch (err) {
      showToast(err.message || '同步待办失败', true)
      updateModalCounter()
    }
  })

  window.renderCapsules = renderCapsules
  window.refreshCapsules = refreshCapsules
  if (state.meta) renderCapsules()
})()
