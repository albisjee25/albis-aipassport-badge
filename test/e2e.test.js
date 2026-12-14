// V1.0 (v2.5) 端到端测试：配对 → 数据下发 → 照片拉取 → 状态上报 → Web 后台 → 对话工具（含 3 星上限）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CapsuleAI, createApiKeyResolver } from '../lib/capsule-ai.js'
import { CapsuleStore } from '../lib/capsules.js'
import { Pairing } from '../lib/pairing.js'
import { startServer } from '../lib/server.js'
import { SettingsStore } from '../lib/settings.js'
import { Store } from '../lib/store.js'
import { registerTools } from '../lib/tools.js'

const quiet = { info() {}, warn() {}, error() {} }

async function boot({ fetchImpl } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cb-e2e-'))
  const store = new Store({ dir })
  const capsules = new CapsuleStore({ dir, log: quiet })
  const settings = new SettingsStore({ dir, log: quiet })
  const keyResolver = createApiKeyResolver({ settings, log: quiet })
  const capsuleAi = new CapsuleAI({ capsules, keyResolver, fetchImpl, log: quiet })
  const pairing = new Pairing({ file: join(dir, 'devices.json'), log: quiet })
  const server = await startServer({ store, pairing, capsules, settings, capsuleAi, keyResolver, port: 0, host: '127.0.0.1', log: quiet })
  const port = server.address().port
  const base = `http://127.0.0.1:${port}`
  const call = async (path, { method = 'GET', body, headers = {} } = {}) => {
    const r = await fetch(base + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
    return { status: r.status, headers: r.headers, json: await r.json().catch(() => null) }
  }
  const tools = {}
  registerTools({ tools: { register: (def) => { tools[def.name] = def } } }, { store, capsules, port })
  return { store, capsules, settings, capsuleAi, pairing, server, port, base, call, tools, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r) }) }
}

async function pair(app) {
  const nonce = 'n'.repeat(24)
  assert.equal((await app.call('/api/pair/request', { method: 'POST', body: { code: '4821', nonce } })).status, 200)
  assert.equal((await app.call('/api/pair/poll', { method: 'POST', body: { nonce } })).json.status, 'waiting')
  const ok = await app.call('/api/pair/approve', { method: 'POST', body: { code: '4821' }, headers: { 'X-CB-Local': '1' } })
  assert.equal(ok.json.ok, true)
  const got = await app.call('/api/pair/poll', { method: 'POST', body: { nonce } })
  assert.equal(got.json.status, 'approved')
  return got.json.token
}

test('工牌没有令牌拿不到资料和照片，且无远程息屏接口', async () => {
  const app = await boot()
  try {
    assert.equal((await app.call('/api/device/profile')).status, 401)
    assert.equal((await app.call('/api/device/photo')).status, 401)
    assert.equal((await app.call('/api/device/sleep', { method: 'POST' })).status, 401)
  } finally { await app.close() }
})

test('配对 → 拿资料 → 后台同步下发新字段 → 拉取照片', async () => {
  const app = await boot()
  try {
    const token = await pair(app)
    const h = { 'X-Device-Token': token }
    const first = await app.call('/api/device/profile?since=0', { headers: h })
    assert.equal(first.json.changed, true)
    assert.equal(first.json.profile.name, '刘杰')
    assert.equal(first.json.profile.muted, 0)
    assert.equal(first.json.profile.page_mask, 0x3F)
    assert.equal('cards' in first.json.profile, false)
    assert.ok(Number.isInteger(first.json.epoch) && first.json.epoch > 1700000000)
    assert.ok(Number.isInteger(first.json.tz_off))

    const put = await app.call('/api/profile', {
      method: 'PUT',
      body: {
        name: '高鸣',
        style: 1,
        palette_idx: 2,
        sub_scene: 1,
        mood_idx: 3,
        muted: true,
        page_mask: 0x0B,
        qrs: [{ label: '微信好友', url: 'https://u.wechat.com/M1234', channel: 1 }],
        memos: [
          { text: '任务1', done: false, star: true },
          { text: '任务2', done: false, star: true },
          { text: '任务3', done: false, star: true },
          { text: '任务4', done: false, star: true }, // 第 4 颗星应被拦截
        ],
      },
    })
    assert.equal(put.json.profile.name, '高鸣')
    assert.equal(put.json.profile.sub_scene, 1)
    assert.equal(put.json.profile.mood_idx, 3)
    assert.equal(put.json.profile.muted, true)
    assert.equal(put.json.profile.page_mask, 0x0B)
    assert.equal(put.json.profile.memos.filter((m) => m.star).length, 3)

    const next = await app.call(`/api/device/profile?since=${first.json.version}`, { headers: h })
    assert.equal(next.json.changed, true)
    assert.equal(next.json.profile.sub_scene, 1)
    assert.equal(next.json.profile.mood_idx, 3)
    assert.equal(next.json.profile.muted, 1)
    assert.equal(next.json.profile.page_mask, 0x0B)
    assert.equal('cards' in next.json.profile, false)
    assert.equal(next.json.profile.memo_star, 0b0111)
    assert.deepEqual(next.json.profile.qrs, [{ label: '微信好友', url: 'https://u.wechat.com/M1234', channel: 1 }])

    const stResp = await app.call('/api/device/state', { method: 'POST', headers: h, body: { touches: 3 } })
    assert.equal(stResp.status, 200)
    assert.ok(Number.isInteger(stResp.json.epoch) && stResp.json.epoch > 1700000000)
    assert.ok(Number.isInteger(stResp.json.tz_off))

    app.store.savePhoto({ png: Buffer.from([137, 80, 78, 71]), rgb565a8: Buffer.alloc(62208, 0x55) })
    const ph = await fetch(`${app.base}/api/device/photo`, { headers: h })
    assert.equal(ph.status, 200)
    assert.equal((await ph.arrayBuffer()).byteLength, 62208)
  } finally { await app.close() }
})

test('Web 后台、7 内置头像静态资源与 /api/meta 均正常返回', async () => {
  const app = await boot()
  try {
    const html = await (await fetch(`${app.base}/`)).text()
    assert.ok(html.includes('同步到工牌'))
    assert.ok(html.includes('/assets/tokens.css'))
    assert.ok(html.includes('显示页面'))
    assert.ok(html.includes('class="page-dock"'))
    assert.ok(html.includes('id="pageToggleList"'))
    assert.ok(html.includes('id="pageCountMeta"'))
    const previewCol = html.slice(html.indexOf('class="preview-col"'), html.indexOf('</aside>'))
    assert.ok(previewCol.includes('class="page-dock"'))
    const badgePanel = html.slice(html.indexOf('id="panelBadge"'), html.indexOf('id="panelSub"'))
    assert.equal(badgePanel.includes('pageToggleList'), false)
    assert.equal((badgePanel.match(/mm-marker/g) || []).length, 1)
    assert.equal(html.includes('远程息屏'), false)
    assert.equal(html.includes('工牌在线'), false)

    const tokensRes = await fetch(`${app.base}/assets/tokens.css`)
    assert.equal(tokensRes.status, 200)
    const tokensText = await tokensRes.text()
    assert.ok(tokensText.includes('--tint-lagoon'))

    const info = (await app.call('/api/info')).json
    assert.equal(info.ok, true)
    assert.equal(typeof info.profile.style_id, 'number')
    assert.ok(info.profile.avatar_src && info.profile.avatar_src.startsWith('/assets/avatars/'))

    const meta = (await app.call('/api/meta')).json
    assert.equal(meta.styles.length, 5)
    assert.equal(meta.builtinAvatars.length, 7)
    assert.equal(meta.pixelSprites.length, 6)
    assert.equal(meta.pages.length, 6)
    assert.equal(meta.pages[0].key, 'home')
    assert.equal(meta.pages[0].locked, true)

    for (const av of meta.builtinAvatars) {
      const r = await fetch(`${app.base}${av.src}`)
      assert.equal(r.status, 200, av.src)
    }
  } finally { await app.close() }
})

test('对话工具 badge_get / badge_update / badge_memo（含页面开关与 3 星上限）工作正常', async () => {
  const app = await boot()
  try {
    const initialGet = await app.tools.badge_get.execute()
    assert.ok(initialGet.includes('显示页面（6/6）'))
    assert.ok(initialGet.includes('摸鱼池'))

    await app.tools.badge_update.execute({
      style: '心情贴纸',
      sub_scene: '手账潮玩',
      mood_idx: 2,
      pages: { home: false, presenter: false, pond: false },
    })
    assert.equal(app.store.profile.style, 1)
    assert.equal(app.store.profile.sub_scene, 1)
    assert.equal(app.store.profile.mood_idx, 2)
    assert.equal(app.store.profile.page_mask, 0x0F)

    const updatedGet = await app.tools.badge_get.execute()
    assert.ok(updatedGet.includes('显示页面（4/6）'))
    assert.equal(updatedGet.includes('翻页器'), false)
    assert.equal(updatedGet.includes('摸鱼池'), false)

    for (let i = 1; i <= 4; i++) await app.tools.badge_memo.execute({ action: 'add', text: `事项${i}` })
    await app.tools.badge_memo.execute({ action: 'star', index: 1 })
    await app.tools.badge_memo.execute({ action: 'star', index: 2 })
    await app.tools.badge_memo.execute({ action: 'star', index: 3 })
    const fourth = await app.tools.badge_memo.execute({ action: 'star', index: 4 })
    assert.ok(fourth.includes('最多允许标记 3 条'))
  } finally { await app.close() }
})

test('闪念胶囊上传 ADPCM → 转存 WAV → 拉取列表与播放 → 删除', async () => {
  const app = await boot()
  try {
    assert.equal((await app.call('/api/device/capsules', { method: 'POST' })).status, 401)

    const token = await pair(app)
    const pullReq = await app.call('/api/capsules/pull', { method: 'POST' })
    assert.equal(pullReq.status, 200)
    assert.equal(pullReq.json.pulling, true)
    const pollWithPull = await app.call('/api/device/profile?since=0', { headers: { 'X-Device-Token': token } })
    assert.equal(pollWithPull.json.pull_capsules, true)

    const adpcm = Buffer.alloc(1600, 0x33) // 200 ms @ 16 kHz ADPCM
    const up = await fetch(`${app.base}/api/device/capsules`, {
      method: 'POST',
      headers: {
        'X-Device-Token': token,
        'Content-Type': 'application/octet-stream',
        'X-Capsule-Id': '12',
        'X-Capsule-Ts': '1750000200',
        'X-Capsule-Duration-Ms': '2400',
      },
      body: adpcm,
    })
    assert.equal(up.status, 200)
    const upJson = await up.json()
    assert.equal(upJson.ok, true)
    assert.equal(upJson.count, 1)

    await app.call('/api/device/state', { method: 'POST', headers: { 'X-Device-Token': token }, body: { capsules: 0 } })
    const list = await app.call('/api/capsules')
    assert.equal(list.status, 200)
    assert.equal(list.json.pulling, false)
    assert.equal(list.json.capsules.length, 1)
    const id = list.json.capsules[0].id

    const wavRes = await fetch(`${app.base}/api/capsules/${encodeURIComponent(id)}.wav`, {
      headers: { Range: 'bytes=0-43' },
    })
    assert.equal(wavRes.status, 206)
    const hdr = Buffer.from(await wavRes.arrayBuffer())
    assert.equal(hdr.toString('ascii', 0, 4), 'RIFF')
    assert.equal(hdr.readUInt32LE(24), 16000)

    const dl = await fetch(`${app.base}/api/capsules/${encodeURIComponent(id)}.wav?download=1`)
    assert.equal(dl.status, 200)
    assert.ok((dl.headers.get('content-disposition') || '').includes('attachment'))
    assert.equal((await dl.arrayBuffer()).byteLength, 44 + adpcm.length * 4)

    const del = await app.call(`/api/capsules/${encodeURIComponent(id)}`, { method: 'DELETE' })
    assert.equal(del.status, 200)
    assert.equal(del.json.capsules.length, 0)

    const html = await (await fetch(`${app.base}/`)).text()
    assert.ok(html.includes('闪念清单'))
    assert.ok(html.includes('录音与原话转写'))
    assert.ok(html.includes('导出 .md'))
    assert.ok(html.includes('/assets/capsules-ui.js'))

    for (const asset of ['/assets/admin.css', '/assets/capsules.css', '/assets/preview.js', '/assets/admin.js', '/assets/capsules-ui.js']) {
      const r = await fetch(`${app.base}${asset}`)
      assert.equal(r.status, 200, asset)
    }
    assert.equal((await fetch(`${app.base}/assets/../package.json`)).status, 404)
    assert.equal((await fetch(`${app.base}/assets/unknown.js`)).status, 404)
  } finally { await app.close() }
})

test('语音 Key 脱敏设置、异步转写整理、Markdown 导出、编辑、重试与 badge_capsules', async () => {
  let asrDelayResolve
  const fetchImpl = async (url) => {
    if (url.endsWith('/v1/tools/asr')) {
      if (asrDelayResolve) await new Promise((r) => { asrDelayResolve = r })
      return new Response(JSON.stringify({ text: '嗯下午三点找设计评审闪念原型' }), { status: 200 })
    }
    return new Response(JSON.stringify({
      choices: [{
        message: {
          content: JSON.stringify({
            text: '下午三点找设计评审闪念原型',
            todoDraft: '三点与设计评审闪念原型',
          }),
        },
      }],
    }), { status: 200 })
  }

  const app = await boot({ fetchImpl })
  try {
    // 缺少 X-CB-Local 头返回 403
    const noHdr = await app.call('/api/capsules/settings', { method: 'PUT', body: { apiKey: 'sk-test-123456' } })
    assert.equal(noHdr.status, 403)

    const putKey = await app.call('/api/capsules/settings', {
      method: 'PUT',
      headers: { 'X-CB-Local': '1' },
      body: { apiKey: 'sk-e2e-abc9876' },
    })
    assert.equal(putKey.status, 200)
    assert.equal(putKey.json.apiKeyStatus.configured, true)
    assert.equal(putKey.json.apiKeyStatus.source, 'settings')
    assert.equal(putKey.json.apiKeyStatus.masked, 'sk-••••9876')
    assert.equal(JSON.stringify(putKey.json).includes('abc9876'), false)

    // 空状态 badge_capsules 与 markdown 下载
    const emptyTool = await app.tools.badge_capsules.execute({})
    assert.ok(emptyTool.includes('暂无已整理的闪念清单'))

    const token = await pair(app)
    const ts = Math.floor(new Date(2026, 11, 8, 15, 4, 0).getTime() / 1000)
    const up = await fetch(`${app.base}/api/device/capsules`, {
      method: 'POST',
      headers: {
        'X-Device-Token': token,
        'Content-Type': 'application/octet-stream',
        'X-Capsule-Id': '31',
        'X-Capsule-Ts': String(ts),
        'X-Capsule-Duration-Ms': '3200',
      },
      body: Buffer.alloc(1600, 0x22),
    })
    assert.equal(up.status, 200)
    const upJson = await up.json()
    assert.equal(upJson.ok, true)

    // 等待异步转写整理完成
    let readyItem = null
    for (let i = 0; i < 40; i++) {
      const listRes = await app.call('/api/capsules')
      readyItem = listRes.json.capsules.find((c) => c.id === upJson.id)
      if (readyItem?.status === 'ready') break
      await new Promise((r) => setTimeout(r, 20))
    }
    assert.equal(readyItem?.status, 'ready')
    assert.equal(readyItem?.text, '下午三点找设计评审闪念原型')

    // Markdown 导出与非法日期 400
    const badDate = await app.call('/api/capsules/markdown?date=2026-13-99')
    assert.equal(badDate.status, 400)
    const mdRes = await fetch(`${app.base}/api/capsules/markdown?download=1`)
    assert.equal(mdRes.status, 200)
    assert.ok((mdRes.headers.get('content-disposition') || '').includes('capsules.md'))
    const mdText = await mdRes.text()
    assert.ok(mdText.includes('# 闪念清单'))
    assert.ok(mdText.includes('## 2026-12-08'))
    assert.ok(mdText.includes('- **15:04** 下午三点找设计评审闪念原型'))

    // 编辑保存与 badge_capsules 查询
    const patched = await app.call(`/api/capsules/${encodeURIComponent(upJson.id)}`, {
      method: 'PATCH',
      body: { text: '下午三点评审闪念原型（已改）' },
    })
    assert.equal(patched.status, 200)
    assert.equal(patched.json.entry.text, '下午三点评审闪念原型（已改）')
    assert.ok(patched.json.markdown.includes('下午三点评审闪念原型（已改）'))

    const toolRes = await app.tools.badge_capsules.execute({ date: '2026-12-08', limit: 5 })
    assert.ok(toolRes.includes('下午三点评审闪念原型（已改）'))

    // 按日导出、空正文 400、不存在 ID 404、清除 Key 脱敏回退
    const dayMd = await (await fetch(`${app.base}/api/capsules/markdown?date=2026-12-08`)).text()
    assert.ok(dayMd.startsWith('## 2026-12-08'))
    assert.equal(dayMd.includes('# 闪念清单'), false)
    assert.equal((await app.call(`/api/capsules/${encodeURIComponent(upJson.id)}`, { method: 'PATCH', body: { text: '  ' } })).status, 400)
    assert.equal((await app.call('/api/capsules/non_existent_id', { method: 'PATCH', body: { text: 'abc' } })).status, 404)

    const clearedKey = await app.call('/api/capsules/settings', {
      method: 'PUT',
      headers: { 'X-CB-Local': '1' },
      body: { apiKey: '' },
    })
    assert.equal(clearedKey.status, 200)
    assert.equal(clearedKey.json.apiKeyStatus.configured, false)
    assert.equal(clearedKey.json.apiKeyStatus.source, 'none')

    // 缺少 Key 上传失败保留原声，补 Key 后重试恢复 ready
    const upFail = await fetch(`${app.base}/api/device/capsules`, {
      method: 'POST',
      headers: { 'X-Device-Token': token, 'Content-Type': 'application/octet-stream', 'X-Capsule-Id': '33', 'X-Capsule-Ts': String(ts + 120) },
      body: Buffer.alloc(800, 0x44),
    })
    const failId = (await upFail.json()).id
    let failedItem = null
    for (let i = 0; i < 40; i++) {
      const listRes = await app.call('/api/capsules')
      failedItem = listRes.json.capsules.find((c) => c.id === failId)
      if (failedItem?.status === 'failed') break
      await new Promise((r) => setTimeout(r, 20))
    }
    assert.equal(failedItem?.status, 'failed')
    assert.ok(failedItem?.error.includes('未配置 DeepSeek API Key'))

    await app.call('/api/capsules/settings', { method: 'PUT', headers: { 'X-CB-Local': '1' }, body: { apiKey: 'sk-e2e-retry' } })
    const retryOk = await app.call(`/api/capsules/${encodeURIComponent(failId)}/retry`, { method: 'POST', body: {} })
    assert.equal(retryOk.status, 200)
    let recovered = null
    for (let i = 0; i < 40; i++) {
      const listRes = await app.call('/api/capsules')
      recovered = listRes.json.capsules.find((c) => c.id === failId)
      if (recovered?.status === 'ready') break
      await new Promise((r) => setTimeout(r, 20))
    }
    assert.equal(recovered?.status, 'ready')

    // /retry 测试：正常重入队 + 活跃中 409 冲突
    const retry1 = await app.call(`/api/capsules/${encodeURIComponent(upJson.id)}/retry`, {
      method: 'POST',
      body: { forceAsr: true },
    })
    assert.equal(retry1.status, 200)
    // ASR 挂起时第二条录音在活跃队列中，retry 应返回 409
    asrDelayResolve = true
    const up2 = await fetch(`${app.base}/api/device/capsules`, {
      method: 'POST',
      headers: {
        'X-Device-Token': token,
        'Content-Type': 'application/octet-stream',
        'X-Capsule-Id': '32',
        'X-Capsule-Ts': String(ts + 60),
      },
      body: Buffer.alloc(800, 0x33),
    })
    const id2 = (await up2.json()).id
    await new Promise((r) => setTimeout(r, 10))
    const conflict = await app.call(`/api/capsules/${encodeURIComponent(id2)}/retry`, { method: 'POST', body: {} })
    assert.equal(conflict.status, 409)
    if (typeof asrDelayResolve === 'function') asrDelayResolve()
    asrDelayResolve = null
  } finally { await app.close() }
})

test('同步到工牌待办：直达、超长拦截与确认、满 10 条替换已完成与全未完成拒绝', async () => {
  const app = await boot()
  try {
    const ts = Math.floor(new Date(2026, 11, 8, 16, 0, 0).getTime() / 1000)
    const shortCap = app.capsules.addFromAdpcm({ deviceCapId: 41, ts, adpcmBuf: Buffer.alloc(400, 0x11) }).entry
    app.capsules.updateEntry(shortCap.id, { status: 'ready', text: '复核发版清单' })

    const longCap = app.capsules.addFromAdpcm({ deviceCapId: 42, ts: ts + 60, adpcmBuf: Buffer.alloc(400, 0x12) }).entry
    app.capsules.updateEntry(longCap.id, {
      status: 'ready',
      text: '这是一条明显超过二十个汉字长度限制的闪念整理正文需要通过弹窗短句确认后再同步到工牌待办',
      todoDraft: '确认超长闪念待办短句',
    })

    // ≤40 列且 ≤71 字节直达写入并按星标归一化
    app.store.update({ memos: [{ text: '普通待办', done: false, star: false }, { text: '星标待办', done: false, star: true }] })
    const direct = await app.call(`/api/capsules/${encodeURIComponent(shortCap.id)}/to-memo`, { method: 'POST', body: {} })
    assert.equal(direct.status, 200)
    assert.equal(direct.json.entry.syncedToMemo, true)
    assert.equal(direct.json.profile.memos[0].star, true)
    assert.ok(direct.json.profile.memos.some((m) => m.text === '复核发版清单'))

    // 超长不传 text 返回 400；传合法短句成功写入
    const over = await app.call(`/api/capsules/${encodeURIComponent(longCap.id)}/to-memo`, { method: 'POST', body: {} })
    assert.equal(over.status, 400)
    const confirmed = await app.call(`/api/capsules/${encodeURIComponent(longCap.id)}/to-memo`, {
      method: 'POST',
      body: { text: '确认超长闪念待办短句' },
    })
    assert.equal(confirmed.status, 200)
    assert.equal(confirmed.json.entry.syncedToMemo, true)

    // 填满 10 条（含 1 条已完成）-> 409 MEMO_FULL_HAS_DONE -> replaceDone: true 成功替换
    const tenWithDone = Array.from({ length: 9 }, (_, i) => ({ text: `未完成${i}`, done: false, star: false }))
    tenWithDone.push({ text: '已完成旧项', done: true, star: false })
    app.store.update({ memos: tenWithDone })

    const fullHasDone = await app.call(`/api/capsules/${encodeURIComponent(shortCap.id)}/to-memo`, {
      method: 'POST',
      body: { text: '新写入替换项' },
    })
    assert.equal(fullHasDone.status, 409)
    assert.equal(fullHasDone.json.code, 'MEMO_FULL_HAS_DONE')

    const replaced = await app.call(`/api/capsules/${encodeURIComponent(shortCap.id)}/to-memo`, {
      method: 'POST',
      body: { text: '新写入替换项', replaceDone: true },
    })
    assert.equal(replaced.status, 200)
    assert.equal(replaced.json.profile.memos.length, 10)
    assert.equal(replaced.json.profile.memos.some((m) => m.text === '已完成旧项'), false)
    assert.equal(replaced.json.profile.memos.some((m) => m.text === '新写入替换项'), true)

    // 10 条全未完成 -> 409 MEMO_FULL_ALL_OPEN，未完成零丢失
    const tenOpen = Array.from({ length: 10 }, (_, i) => ({ text: `阻塞项${i}`, done: false, star: false }))
    app.store.update({ memos: tenOpen })
    const allOpen = await app.call(`/api/capsules/${encodeURIComponent(shortCap.id)}/to-memo`, {
      method: 'POST',
      body: { text: '不应覆盖', replaceDone: true },
    })
    assert.equal(allOpen.status, 409)
    assert.equal(allOpen.json.code, 'MEMO_FULL_ALL_OPEN')
    assert.equal(app.store.profile.memos.length, 10)
  } finally { await app.close() }
})
