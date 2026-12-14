const state = {
  meta: null,
  profile: null,
  hasPhoto: false,
  photoNonce: 0,
  pairing: [],
  capsules: [],
  capsuleMarkdown: '',
  capsuleDays: [],
  capsulePending: 0,
  capsulePulling: false,
  capsuleDir: '~/.dsh/cyber-badge/capsules/',
  apiKeyStatus: { configured: false, source: 'none', masked: '' },
  showKeyBox: false,
  showDoneRecordings: false,
  editingCapId: null,
  memoModalCapId: null,
  playingCapId: null,
  playingProgress: 0,
  tab: 'badge',    // 'badge' | 'sub' | 'capsules'
  pvTab: 'qr',     // 'qr' | 'memo'
  avTab: 'preset', // 'preset' | 'upload'
  editStatuses: false,
  openQrSel: -1,
  dirty: false,
}

const $ = (id) => document.getElementById(id)
let toastTimer = null
function showToast(msg, err = false) {
  const el = $('toast')
  el.textContent = msg
  el.className = 'toast show' + (err ? ' err' : '')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200)
}

function setDirty(v) {
  state.dirty = v
  const el = $('syncState')
  el.textContent = v ? '有未同步修改' : '已同步'
  el.className = 'sync-state' + (v ? ' dirty' : '')
}

function avatarSrc() {
  const p = state.profile
  if (p.avatar_mode === 2 && state.hasPhoto) return `/api/photo.png?v=${p.photo_ver}_${state.photoNonce}`
  const av = state.meta.builtinAvatars[p.avatar_preset] || state.meta.builtinAvatars[0]
  return av.src
}

function renderEditors() {
  const p = state.profile
  const meta = state.meta
  const st = meta.styles[p.style]

  const isCaps = state.tab === 'capsules'
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === state.tab))
  $('panelBadge').classList.toggle('hidden', state.tab !== 'badge')
  $('panelSub').classList.toggle('hidden', state.tab !== 'sub')
  $('panelCapsules').classList.toggle('hidden', !isCaps)
  $('pvSwitch').classList.toggle('hidden', state.tab !== 'sub')
  document.querySelector('.preview-col').classList.toggle('hidden', isCaps)
  document.querySelector('.workspace').classList.toggle('workspace--capsules', isCaps)
  document.querySelectorAll('#pvSwitch button').forEach((b) => b.classList.toggle('is-active', b.dataset.pv === state.pvTab))

  if (state.pairing.length) {
    $('pairBar').classList.add('show')
    $('pairText').textContent = `新工牌配对码 ${state.pairing[0].code}`
  } else {
    $('pairBar').classList.remove('show')
  }

  $('styleGrid').innerHTML = meta.styles.map((s) => `
    <button type="button" class="style-btn ${s.id === p.style ? 'on' : ''}" data-style="${s.id}">
      <div class="style-thumb" style="background:${s.thumbBg}">
        <span style="width:14px;height:14px;border-radius:4px;background:${s.thumbA}"></span>
        <span style="width:24px;height:8px;border-radius:3px;background:${s.thumbB}"></span>
      </div>
      <span class="style-name">${esc(s.name)}</span>
    </button>
  `).join('')

  if (st.palettes.length > 1) {
    $('palRow').classList.remove('hidden')
    $('palRow').innerHTML = `<span class="pal-lbl">配色</span>` + st.palettes.map((pl, i) => `
      <button type="button" class="pal-btn ${i === p.palette_idx ? 'on' : ''}" data-pal="${i}">
        <span class="swatch" style="background:${pl.swatch}"></span>
        <span>${esc(pl.name)}</span>
      </button>
    `).join('')
  } else {
    $('palRow').classList.add('hidden')
  }

  const isPxStyle = p.style === 3
  const isCrtStyle = p.style === 4
  const crtPal = st.palettes[p.palette_idx] || st.palettes[0]
  $('avTabPreset').classList.toggle('is-active', state.avTab === 'preset')
  $('avTabUpload').classList.toggle('is-active', state.avTab === 'upload')
  $('avPresetBox').classList.toggle('hidden', state.avTab !== 'preset')
  $('avUploadBox').classList.toggle('hidden', state.avTab !== 'upload')
  if (state.avTab === 'preset') {
    if (isPxStyle) {
      $('avPresetBox').innerHTML = `<div class="px-grid">` + meta.pixelSprites.map((sp) => `
        <button type="button" class="av-btn ${p.avatar_mode === 0 && p.pixel_preset === sp.id ? 'on' : ''}" data-px="${sp.id}">
          <div class="av-stage av-stage--px"><svg viewBox="0 0 24 24" width="54" height="54" shape-rendering="crispEdges">${PIXEL_SVG[sp.id]}</svg></div>
          <span class="av-name">${esc(sp.name)}</span>
        </button>
      `).join('') + `</div>`
    } else {
      const crtFilter = isCrtStyle ? (crtPal?.filter || '') : ''
      const stageCls = isCrtStyle ? 'av-stage av-stage--crt' : 'av-stage'
      const stageStyle = isCrtStyle ? `background:${crtPal.bg}` : 'background:var(--surface-sunken)'
      $('avPresetBox').innerHTML = `<div class="av-grid">` + meta.builtinAvatars.map((av) => `
        <button type="button" class="av-btn ${p.avatar_mode === 0 && p.avatar_preset === av.id ? 'on' : ''}" data-av="${av.id}">
          <div class="${stageCls}" data-allow-hex style="${stageStyle}"><img src="${av.src}" alt="${esc(av.name)}" style="filter:${crtFilter}"></div>
          <span class="av-name">${esc(av.name)}</span>
        </button>
      `).join('') + `</div>`
    }
  } else {
    const prev = $('uploadPrevImg')
    const prevWrap = prev.parentElement
    const rawSrc = avatarSrc()
    const pxSrc = (isPxStyle && p.avatar_mode === 2 && state.hasPhoto) ? (ensurePixelPhoto(rawSrc) || rawSrc) : rawSrc
    prev.src = pxSrc
    prev.style.imageRendering = (isPxStyle && p.avatar_mode === 2 && state.hasPhoto) ? 'pixelated' : 'auto'
    prev.style.filter = isCrtStyle ? (crtPal?.filter || '') : ''
    prevWrap.classList.toggle('upload-prev--crt', isCrtStyle)
    prevWrap.classList.toggle('upload-prev--px', isPxStyle)
    prevWrap.style.backgroundColor = isCrtStyle ? crtPal.bg : ''
  }

  const setVal = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v ?? '' }
  setVal('inName', p.name)
  setVal('inHandle', p.handle)
  setVal('inTitle', p.title)
  setVal('inTagline', p.tagline)
  setVal('inEmp', p.emp_id)
  setVal('inPassTag', p.pass_tag)
  $('cntName').textContent = `${Math.ceil(cols(p.name)/2)}/4`
  $('cntHandle').textContent = `${p.handle.length}/10`
  $('cntTitle').textContent = `${Math.ceil(cols(p.title)/2)}/6`
  $('cntTagline').textContent = `${Math.ceil(cols(p.tagline)/2)}/9`
  $('mbtiVal').textContent = p.mbti || '不展示'
  $('mbtiMenu').querySelectorAll('[data-mbti-val]').forEach((opt) => {
    opt.classList.toggle('is-selected', opt.dataset.mbtiVal === (p.mbti || ''))
  })
  $('soundSwitch').setAttribute('aria-checked', p.muted ? 'false' : 'true')
  $('soundLabel').textContent = '提示音'
  $('fieldEmp').classList.toggle('hidden', p.style === 1)
  $('fieldPassTag').classList.toggle('hidden', p.style !== 2)

  const editBox = $('statusEditBox')
  if (st.hasStatus) {
    $('statusMoodRow').classList.remove('hidden')
    const colors = meta.statusColors
    $('statusMoodRow').innerHTML = `<span class="pal-lbl">状态</span>` + p.statuses.map((s, i) => `
      <button type="button" class="chip ${i === p.status ? 'on' : ''}" data-status="${i}">
        <span class="chip-dot" style="background:${colors[i % colors.length]}"></span><span class="chip-txt">${esc(s)}</span>
      </button>
    `).join('') + `<button type="button" id="toggleStatusEdit" class="btn-inline">${state.editStatuses ? '完成' : '编辑文案'}</button>`
    if (state.editStatuses) {
      editBox.classList.remove('hidden')
      if (editBox.dataset.built !== '1') {
        editBox.innerHTML = `<div class="status-edit-head"><span>每项最多 4 字</span><button type="button" id="resetStatusesBtn" class="btn-inline" style="height:26px">恢复默认</button></div><div class="status-edit-grid">` +
          p.statuses.map((s, i) => `<label class="status-edit-item"><span class="chip-dot" style="background:${colors[i % colors.length]}"></span><input data-st-edit="${i}" value="${esc(s)}" maxlength="8" aria-label="状态${i + 1}"></label>`).join('') +
          `</div>`
        editBox.dataset.built = '1'
      } else {
        editBox.querySelectorAll('[data-st-edit]').forEach((inp) => {
          const idx = Number(inp.dataset.stEdit)
          if (document.activeElement !== inp) inp.value = p.statuses[idx] || ''
        })
      }
    } else {
      editBox.classList.add('hidden')
      editBox.dataset.built = ''
    }
  } else if (st.hasMood) {
    state.editStatuses = false
    editBox.classList.add('hidden')
    editBox.dataset.built = ''
    $('statusMoodRow').classList.remove('hidden')
    $('statusMoodRow').innerHTML = `<span class="pal-lbl">心情</span>` + meta.moods.map((m) => `
      <button type="button" class="chip ${m.id === p.mood_idx ? 'on' : ''}" data-mood="${m.id}">
        <span class="chip-dot" style="background:${m.bg}"></span>${esc(m.text)}
      </button>
    `).join('')
  } else {
    state.editStatuses = false
    editBox.classList.add('hidden')
    editBox.dataset.built = ''
    $('statusMoodRow').classList.add('hidden')
  }

  const pages = meta.pages || []
  const pageMask = Number.isFinite(Number(p.page_mask)) ? ((Math.trunc(Number(p.page_mask)) & 0x3F) | 0x01) : 0x3F
  const enabledPages = pages.filter((it) => (pageMask & it.mask) !== 0).length
  $('pageCountMeta').textContent = `${enabledPages} / ${pages.length} 已开启`
  $('pageToggleList').innerHTML = pages.map((it) => {
    const on = (pageMask & it.mask) !== 0
    return `<div class="page-toggle-row ${on ? 'is-on' : ''}">
      <div class="page-toggle-meta">
        <span class="page-toggle-name">${esc(it.name)}</span>
        ${it.locked ? '<span class="page-toggle-lock">常驻</span>' : ''}
      </div>
      <button type="button" class="mm-switch" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="${esc(it.name)}" data-page-mask="${it.mask}"${it.locked ? ' disabled' : ''}>
        <span class="mm-switch__knob"></span>
      </button>
    </div>`
  }).join('')

  $('sceneWork').classList.toggle('is-active', p.sub_scene === 0)
  $('sceneStu').classList.toggle('is-active', p.sub_scene === 1)
  $('qrRound').classList.toggle('is-active', Boolean(p.qr_rounded))
  $('qrSharp').classList.toggle('is-active', !p.qr_rounded)

  const qrs = p.qrs || []
  $('qrList').innerHTML = qrs.map((q, i) => {
    const ch = meta.qrChannels[q.channel] || meta.qrChannels[5]
    const chId = ch.id ?? 5
    const isOpen = state.openQrSel === i
    const opts = meta.qrChannels.map((c) => {
      const sel = c.id === q.channel
      return `<button type="button" class="mm-sel__opt ${sel ? 'is-selected' : ''}" role="option" aria-selected="${sel}" data-qr-ch-opt="${i}:${c.id}"><span>${esc(c.name)}</span>${sel ? '<span class="mm-sel__chk" aria-hidden="true">✓</span>' : ''}</button>`
    }).join('')
    return `<div class="qr-row ${i === p.qr_idx ? 'on' : ''}" data-qr-pick="${i}">
      <span class="qr-badge" style="background:${QR_ICON_BG[chId] || ch.spot}" title="${esc(ch.name)}">${qrIconHtml(chId, 20)}</span>
      <div class="mm-sel qr-sel-wrap" data-qr-sel="${i}">
        <button type="button" class="mm-sel__btn mm-sel__btn--sm" data-qr-sel-btn="${i}" aria-haspopup="listbox" aria-expanded="${isOpen}">
          <span class="mm-sel__val">${esc(ch.name)}</span>
          <svg class="mm-sel__chev" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>
        </button>
        <div class="mm-sel__menu ${isOpen ? '' : 'hidden'}" role="listbox" aria-label="名片渠道">${opts}</div>
      </div>
      <input class="mm-input" data-qr-lbl="${i}" value="${esc(q.label)}" maxlength="16" aria-label="底部展示名称">
      <span class="qr-url" title="${esc(q.url)}">${esc(q.url)}</span>
      <button type="button" class="qr-del" data-qr-del="${i}" aria-label="删除">×</button>
    </div>`
  }).join('')
  if (state.openQrSel >= 0) {
    const btn = $('qrList').querySelector(`[data-qr-sel-btn="${state.openQrSel}"]`)
    const menu = btn?.nextElementSibling
    if (btn && menu) positionMenu(btn, menu)
  }

  const memos = p.memos || []
  const starCnt = memos.filter((m) => m.star).length
  const starFull = starCnt >= 3
  const firstUndone = memos.findIndex((m) => !m.done)
  $('memoCount').textContent = `${memos.length}/10`
  $('memoStarCount').textContent = `${starCnt}/3`
  $('memoList').innerHTML = memos.map((m, i) => `
    <div class="memo-row ${i === firstUndone ? 'focus' : ''}">
      <button type="button" class="memo-chk ${m.done ? 'done' : ''}" data-m-done="${i}">${m.done ? '✓' : ''}</button>
      <span class="memo-txt ${m.done ? 'done' : ''}">${esc(m.text)}</span>
      <button type="button" class="memo-mv" data-m-up="${i}" title="上移">↑</button>
      <button type="button" class="memo-mv" data-m-dn="${i}" title="下移">↓</button>
      <button type="button" class="memo-star ${m.star ? 'on' : (starFull ? 'full' : '')}" data-m-star="${i}" aria-label="重要星标">★</button>
      <button type="button" class="memo-del" data-m-del="${i}" aria-label="删除">×</button>
    </div>
  `).join('')

  window.renderCapsules?.()
  renderScreen()
}

function mutate(fn) {
  fn(state.profile)
  setDirty(true)
  renderEditors()
}

async function syncToBadge() {
  const btn = $('syncBtn')
  btn.disabled = true
  try {
    const r = await fetch('/api/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state.profile),
    })
    const d = await r.json()
    if (!r.ok) throw new Error(d.detail || '同步失败')
    state.profile = d.profile
    state.hasPhoto = d.hasPhoto
    state.pairing = d.pairing || []
    setDirty(false)
    renderEditors()
    showToast('已同步到工牌')
  } catch (e) {
    showToast(e.message, true)
  } finally {
    btn.disabled = false
  }
}

async function handlePhotoFile(file) {
  if (!file) return
  $('photoDropText').textContent = '抠图中'
  const reader = new FileReader()
  reader.onload = async () => {
    try {
      const r = await fetch('/api/photo/cutout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: reader.result }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.detail || '图片处理失败')
      state.profile.avatar_mode = 2
      state.profile.photo_ver = d.profile.photo_ver
      state.hasPhoto = d.hasPhoto
      state.photoNonce++
      setDirty(true)
      renderEditors()
      showToast('抠图完成')
    } catch (e) {
      showToast(e.message, true)
    } finally {
      $('photoDropText').textContent = '拖入图片'
    }
  }
  reader.readAsDataURL(file)
}

async function handleQrFile(file) {
  if (!file) return
  if (state.profile.qrs.length >= 3) return showToast('最多支持 3 张名片码', true)
  const reader = new FileReader()
  reader.onload = async () => {
    try {
      const r = await fetch('/api/qr/decode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: reader.result }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.detail || '二维码识别失败')
      const url = d.url
      const chIdx = url.includes('work.weixin') ? 0 : (url.includes('wechat.com') ? 1 : (url.includes('xhs') ? 2 : 3))
      const ch = state.meta.qrChannels[chIdx]
      mutate((p) => {
        p.qrs.push({ url, channel: chIdx, label: ch.caption })
        p.qr_idx = p.qrs.length - 1
      })
      state.pvTab = 'qr'
      renderEditors()
      showToast('已识别二维码')
    } catch (e) {
      showToast(e.message, true)
    }
  }
  reader.readAsDataURL(file)
}

function sortMemos(list) {
  return [
    ...list.filter((x) => !x.done && x.star),
    ...list.filter((x) => !x.done && !x.star),
    ...list.filter((x) => x.done),
  ]
}

function addMemoFromInput() {
  const inp = $('memoInput')
  const t = inp.value.trim()
  if (!t) return
  if (state.profile.memos.length >= 10) return showToast('最多保存 10 条待办', true)
  mutate((p) => { p.memos = sortMemos([...p.memos, { text: t, done: false, star: false }]) })
  inp.value = ''
  state.pvTab = 'memo'
  renderEditors()
}

// ---- Events ----
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  state.tab = b.dataset.tab
  if (state.tab === 'capsules') window.refreshCapsules?.()
  renderEditors()
}))

document.querySelectorAll('#pvSwitch button').forEach((b) => b.addEventListener('click', () => {
  state.pvTab = b.dataset.pv
  renderEditors()
}))
$('syncBtn').addEventListener('click', syncToBadge)

$('pairApprove').addEventListener('click', async () => {
  if (!state.pairing.length) return
  try {
    const r = await fetch('/api/pair/approve', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CB-Local': '1' }, body: JSON.stringify({ code: state.pairing[0].code }) })
    if (!r.ok) throw new Error('允许配对失败')
    state.pairing = []
    renderEditors()
    showToast('已允许工牌配对')
  } catch (err) {
    showToast(err.message || '允许配对失败', true)
  }
})
$('pairDeny').addEventListener('click', async () => {
  if (!state.pairing.length) return
  try {
    const r = await fetch('/api/pair/deny', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CB-Local': '1' }, body: JSON.stringify({ code: state.pairing[0].code }) })
    if (!r.ok) throw new Error('忽略配对失败')
    state.pairing = []
    renderEditors()
  } catch (err) {
    showToast(err.message || '忽略配对失败', true)
  }
})

$('styleGrid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-style]')
  if (!b) return
  const id = Number(b.dataset.style)
  mutate((p) => {
    p.style = id
    p.palette_idx = 0
    p.sub_scene = (id === 1 || id === 2) ? 1 : 0
  })
})
$('palRow').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pal]')
  if (!b) return
  mutate((p) => { p.palette_idx = Number(b.dataset.pal) })
})
$('avTabPreset').addEventListener('click', () => { state.avTab = 'preset'; renderEditors() })
$('avTabUpload').addEventListener('click', () => { state.avTab = 'upload'; renderEditors() })
$('avPresetBox').addEventListener('click', (e) => {
  const av = e.target.closest('[data-av]')
  if (av) return mutate((p) => { p.avatar_mode = 0; p.avatar_preset = Number(av.dataset.av) })
  const px = e.target.closest('[data-px]')
  if (px) return mutate((p) => { p.avatar_mode = 0; p.pixel_preset = Number(px.dataset.px) })
})

$('pickPhotoBtn').addEventListener('click', () => $('photoFile').click())
$('photoFile').addEventListener('change', (e) => { handlePhotoFile(e.target.files[0]); e.target.value = '' })
$('photoDrop').addEventListener('dragover', (e) => { e.preventDefault(); $('photoDrop').classList.add('drag') })
$('photoDrop').addEventListener('dragleave', () => $('photoDrop').classList.remove('drag'))
$('photoDrop').addEventListener('drop', (e) => { e.preventDefault(); $('photoDrop').classList.remove('drag'); handlePhotoFile(e.dataTransfer.files[0]) })

function positionMenu(btn, menu) {
  menu.classList.remove('mm-sel__menu--right', 'mm-sel__menu--up')
  const br = btn.getBoundingClientRect()
  const mw = menu.offsetWidth || 160
  const mh = menu.offsetHeight || 200
  if (br.left + mw > window.innerWidth - 16) menu.classList.add('mm-sel__menu--right')
  if (br.bottom + mh + 12 > window.innerHeight && br.top > mh + 12) menu.classList.add('mm-sel__menu--up')
}

function closeAllMenus() {
  const mm = $('mbtiMenu')
  if (mm && !mm.classList.contains('hidden')) {
    mm.classList.add('hidden')
    $('mbtiBtn')?.setAttribute('aria-expanded', 'false')
  }
  if (state.openQrSel >= 0) {
    state.openQrSel = -1
    $('qrList')?.querySelectorAll('[data-qr-sel-btn]').forEach((b) => {
      b.setAttribute('aria-expanded', 'false')
      b.nextElementSibling?.classList.add('hidden')
    })
  }
}

$('inName').addEventListener('input', (e) => mutate((p) => { p.name = e.target.value }))
$('inHandle').addEventListener('input', (e) => mutate((p) => { p.handle = e.target.value.replace(/^@+/, '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 10) }))
$('inTitle').addEventListener('input', (e) => mutate((p) => { p.title = e.target.value }))
$('mbtiBtn').addEventListener('click', (e) => {
  e.stopPropagation()
  const menu = $('mbtiMenu')
  const open = menu.classList.contains('hidden')
  closeAllMenus()
  if (open) {
    menu.classList.remove('hidden')
    $('mbtiBtn').setAttribute('aria-expanded', 'true')
    positionMenu($('mbtiBtn'), menu)
  }
})
$('mbtiMenu').addEventListener('click', (e) => {
  const opt = e.target.closest('[data-mbti-val]')
  if (!opt) return
  const val = opt.dataset.mbtiVal
  closeAllMenus()
  mutate((p) => { p.mbti = val })
})
document.addEventListener('click', (e) => {
  if (!e.target.closest('.mm-sel')) closeAllMenus()
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeAllMenus()
})
$('inTagline').addEventListener('input', (e) => mutate((p) => { p.tagline = e.target.value }))
$('inEmp').addEventListener('input', (e) => mutate((p) => { p.emp_id = e.target.value.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 6) }))
$('inPassTag').addEventListener('input', (e) => mutate((p) => { p.pass_tag = e.target.value.toUpperCase().replace(/[^A-Z0-9 /]/g, '').slice(0, 12) }))
$('soundSwitch').addEventListener('click', () => mutate((p) => { p.muted = !p.muted }))
$('pageToggleList').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-page-mask]')
  if (!btn || btn.disabled) return
  const bit = Number(btn.dataset.pageMask)
  if (!Number.isInteger(bit) || bit === 0x01) return
  mutate((p) => {
    const cur = Number.isFinite(Number(p.page_mask)) ? ((Math.trunc(Number(p.page_mask)) & 0x3F) | 0x01) : 0x3F
    p.page_mask = ((cur ^ bit) & 0x3F) | 0x01
  })
})

$('statusMoodRow').addEventListener('click', (e) => {
  if (e.target.closest('#toggleStatusEdit')) {
    state.editStatuses = !state.editStatuses
    return renderEditors()
  }
  const s = e.target.closest('[data-status]')
  if (s) return mutate((p) => { p.status = Number(s.dataset.status) })
  const m = e.target.closest('[data-mood]')
  if (m) return mutate((p) => { p.mood_idx = Number(m.dataset.mood) })
})
$('statusEditBox').addEventListener('click', (e) => {
  if (e.target.closest('#resetStatusesBtn')) {
    $('statusEditBox').dataset.built = ''
    mutate((p) => { p.statuses = [...DEFAULT_STATUSES] })
  }
})
$('statusEditBox').addEventListener('input', (e) => {
  const inp = e.target.closest('[data-st-edit]')
  if (!inp) return
  const idx = Number(inp.dataset.stEdit)
  const clean = cutCols(inp.value.replace(/\s/g, ''), 8)
  state.profile.statuses[idx] = clean || DEFAULT_STATUSES[idx] || '在线'
  const chipTxt = $('statusMoodRow').querySelector(`[data-status="${idx}"] .chip-txt`)
  if (chipTxt) chipTxt.textContent = state.profile.statuses[idx]
  setDirty(true)
  renderScreen()
})
$('statusEditBox').addEventListener('change', (e) => {
  const inp = e.target.closest('[data-st-edit]')
  if (!inp) return
  const idx = Number(inp.dataset.stEdit)
  const clean = cutCols(inp.value.replace(/\s/g, ''), 8) || DEFAULT_STATUSES[idx] || '在线'
  inp.value = clean
  state.profile.statuses[idx] = clean
  const chipTxt = $('statusMoodRow').querySelector(`[data-status="${idx}"] .chip-txt`)
  if (chipTxt) chipTxt.textContent = clean
  setDirty(true)
  renderScreen()
})

$('sceneWork').addEventListener('click', () => mutate((p) => { p.sub_scene = 0 }))
$('sceneStu').addEventListener('click', () => mutate((p) => { p.sub_scene = 1 }))
$('qrRound').addEventListener('click', () => { state.pvTab = 'qr'; mutate((p) => { p.qr_rounded = true }) })
$('qrSharp').addEventListener('click', () => { state.pvTab = 'qr'; mutate((p) => { p.qr_rounded = false }) })
$('uploadQrBtn').addEventListener('click', () => $('qrFile').click())
$('qrFile').addEventListener('change', (e) => { handleQrFile(e.target.files[0]); e.target.value = '' })
$('addQrManual').addEventListener('click', () => {
  if (state.profile.qrs.length >= 3) return showToast('最多支持 3 张名片码', true)
  const url = prompt('粘贴名片短链 80 字符以内', 'https://u.wechat.com/')
  if (!url || !url.trim()) return
  const chIdx = url.includes('work.weixin') ? 0 : (url.includes('wechat.com') ? 1 : 3)
  const ch = state.meta.qrChannels[chIdx]
  state.pvTab = 'qr'
  mutate((p) => { p.qrs.push({ url: url.trim().slice(0, 80), channel: chIdx, label: ch.caption }); p.qr_idx = p.qrs.length - 1 })
})

$('qrList').addEventListener('click', (e) => {
  const del = e.target.closest('[data-qr-del]')
  if (del) {
    const i = Number(del.dataset.qrDel)
    state.openQrSel = -1
    return mutate((p) => { p.qrs.splice(i, 1); p.qr_idx = Math.max(0, Math.min(p.qr_idx, p.qrs.length - 1)) })
  }
  const selBtn = e.target.closest('[data-qr-sel-btn]')
  if (selBtn) {
    e.stopPropagation()
    const i = Number(selBtn.dataset.qrSelBtn)
    const next = state.openQrSel === i ? -1 : i
    closeAllMenus()
    state.openQrSel = next
    state.pvTab = 'qr'
    state.profile.qr_idx = i
    renderEditors()
    return
  }
  const chOpt = e.target.closest('[data-qr-ch-opt]')
  if (chOpt) {
    e.stopPropagation()
    const [iStr, chStr] = chOpt.dataset.qrChOpt.split(':')
    const i = Number(iStr), ch = Number(chStr)
    state.openQrSel = -1
    state.pvTab = 'qr'
    mutate((p) => {
      p.qr_idx = i
      p.qrs[i].channel = ch
      p.qrs[i].label = ch === 5 ? '' : state.meta.qrChannels[ch].caption
    })
    if (ch === 5) {
      const inp = $('qrList').querySelector(`[data-qr-lbl="${i}"]`)
      if (inp) inp.focus()
    }
    return
  }
  const row = e.target.closest('[data-qr-pick]')
  if (row && !e.target.closest('.mm-sel') && !e.target.matches('input')) {
    closeAllMenus()
    state.pvTab = 'qr'
    state.profile.qr_idx = Number(row.dataset.qrPick)
    renderEditors()
  }
})
$('qrList').addEventListener('focusin', (e) => {
  const row = e.target.closest('[data-qr-pick]')
  if (!row) return
  const idx = Number(row.dataset.qrPick)
  if (state.pvTab !== 'qr' || state.profile.qr_idx !== idx) {
    state.pvTab = 'qr'
    state.profile.qr_idx = idx
    $('qrList').querySelectorAll('[data-qr-pick]').forEach((el) => {
      el.classList.toggle('on', Number(el.dataset.qrPick) === idx)
    })
    document.querySelectorAll('#pvSwitch button').forEach((b) => b.classList.toggle('is-active', b.dataset.pv === 'qr'))
    renderScreen()
  }
})
$('qrList').addEventListener('input', (e) => {
  if (e.target.dataset.qrLbl !== undefined) {
    const i = Number(e.target.dataset.qrLbl)
    state.profile.qrs[i].label = e.target.value
    state.pvTab = 'qr'
    state.profile.qr_idx = i
    setDirty(true)
    renderScreen()
  }
})

$('memoAddBtn').addEventListener('click', addMemoFromInput)
$('memoInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addMemoFromInput() })
$('memoList').addEventListener('click', (e) => {
  const done = e.target.closest('[data-m-done]')
  if (done) {
    const i = Number(done.dataset.mDone)
    state.pvTab = 'memo'
    return mutate((p) => {
      p.memos[i].done = !p.memos[i].done
      p.memos = sortMemos(p.memos)
    })
  }
  const star = e.target.closest('[data-m-star]')
  if (star) {
    const i = Number(star.dataset.mStar)
    const m = state.profile.memos[i]
    const cnt = state.profile.memos.filter((x) => x.star).length
    if (!m.star && cnt >= 3) return showToast('星标最多允许标 3 个', true)
    state.pvTab = 'memo'
    return mutate((p) => {
      p.memos[i].star = !p.memos[i].star
      p.memos = sortMemos(p.memos)
    })
  }
  const up = e.target.closest('[data-m-up]')
  if (up) {
    const i = Number(up.dataset.mUp)
    if (i > 0) mutate((p) => { [p.memos[i-1], p.memos[i]] = [p.memos[i], p.memos[i-1]] })
    return
  }
  const dn = e.target.closest('[data-m-dn]')
  if (dn) {
    const i = Number(dn.dataset.mDn)
    if (i < state.profile.memos.length - 1) mutate((p) => { [p.memos[i+1], p.memos[i]] = [p.memos[i], p.memos[i+1]] })
    return
  }
  const del = e.target.closest('[data-m-del]')
  if (del) {
    const i = Number(del.dataset.mDel)
    state.pvTab = 'memo'
    return mutate((p) => { p.memos.splice(i, 1) })
  }
})

// ---- Theme & Z2 Liquid Glass Lens ----
function initLiquidGlassLens() {
  const isChromium = /Chrome|Chromium|Edg/.test(navigator.userAgent) && !/Firefox/.test(navigator.userAgent)
  if (!isChromium) return
  const w = 240, h = 64
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) return
  const img = ctx.createImageData(w, h)
  const bevel = 16
  const r = h / 2
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const qx = Math.abs(x - w / 2) - (w / 2 - r)
      const qy = Math.abs(y - h / 2)
      const dx = Math.max(qx, 0)
      const dy = qy
      const distFromEdge = r - Math.hypot(dx, dy)
      let ox = 0, oy = 0
      if (distFromEdge >= 0 && distFromEdge < bevel) {
        const t = 1 - distFromEdge / bevel
        const mag = Math.pow(t, 2.4)
        const nx = qx > 0 ? Math.sign(x - w / 2) * (dx / (Math.hypot(dx, dy) || 1)) : 0
        const ny = Math.sign(y - h / 2) * (dy / (Math.hypot(dx, dy) || 1))
        ox = -nx * mag
        oy = -ny * mag
      }
      const i = (y * w + x) * 4
      img.data[i] = Math.round(128 + ox * 120)
      img.data[i + 1] = Math.round(128 + oy * 120)
      img.data[i + 2] = 128
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const feImg = $('mm-lens-map')
  if (feImg) {
    feImg.setAttribute('href', c.toDataURL('image/png'))
    document.querySelectorAll('.mm-glass').forEach((el) => el.classList.add('has-lens'))
  }
}

function applyTheme(next) {
  const theme = next === 'twilight' ? 'twilight' : 'daylight'
  document.documentElement.setAttribute('data-theme', theme)
  $('themeIcon').textContent = theme === 'twilight' ? '☾' : '☀'
  $('themeText').textContent = theme === 'twilight' ? '深色' : '浅色'
}

function initTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'daylight'
  applyTheme(current)

  $('themeToggle').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'twilight' ? 'daylight' : 'twilight'
    applyTheme(next)
    try { window.localStorage?.setItem('cyber-badge.theme', next) } catch (err) { console.warn('保存主题失败', err) }
  })
}

// ---- Init ----
initTheme()
initLiquidGlassLens()
async function init() {
  const [metaR, profR] = await Promise.all([fetch('/api/meta'), fetch('/api/profile')])
  state.meta = await metaR.json()
  const snap = await profR.json()
  state.profile = snap.profile
  state.profile.memos = sortMemos(state.profile.memos || [])
  state.hasPhoto = snap.hasPhoto
  state.pairing = snap.pairing || []
  state.avTab = state.profile.avatar_mode === 2 ? 'upload' : 'preset'

  $('mbtiMenu').innerHTML = `<button type="button" class="mm-sel__opt mm-sel__opt--full" role="option" data-mbti-val="">不展示</button>` +
    state.meta.mbtiOptions.map((m) => `<button type="button" class="mm-sel__opt mm-sel__opt--code" role="option" data-mbti-val="${m}">${m}</button>`).join('')
  setDirty(false)
  renderEditors()
  window.refreshCapsules?.()
  setInterval(() => {
    if (state.tab === 'capsules') window.refreshCapsules?.()
  }, 4000)
}
init()
