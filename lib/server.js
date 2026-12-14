// 本机 HTTP 服务（V1.0 v2.5）：
//   /、/api/*                 本机 Web 后台（纯展示预览 + 数据下发、本地 Vision 抠图、名片码解码）
//   /api/device/*             工牌拉取配置与照片资产（必须带 X-Device-Token；无远程遥控）
//   /api/pair/request|poll    新工牌配对
import { createSocket } from 'node:dgram'
import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PRESETS } from './avatars.js'
import { CapsuleStore } from './capsules.js'
import { LIMITS, cutCols, devicePayload, displayCols, sanitizeUrl } from './profile.js'
import {
  BUILTIN_AVATARS, MBTI_OPTIONS, MOODS, PAGE_ITEMS, PIXEL_SPRITES, QR_CHANNELS,
  STATUS_COLORS, STYLES, SUB_SCENES, THEMES,
} from './themes.js'
import { cutoutPortrait, decodeQrFromImage } from './vision.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const LOCAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const AVATAR_FILES = new Set(BUILTIN_AVATARS.map((a) => `${a.key}.png`))
const ASSET_FILES = new Map([
  ['/assets/tokens.css', ['tokens.css', 'text/css; charset=utf-8']],
  ['/assets/admin.css', ['admin.css', 'text/css; charset=utf-8']],
  ['/assets/capsules.css', ['capsules.css', 'text/css; charset=utf-8']],
  ['/assets/preview.js', ['preview.js', 'text/javascript; charset=utf-8']],
  ['/assets/admin.js', ['admin.js', 'text/javascript; charset=utf-8']],
  ['/assets/capsules-ui.js', ['capsules-ui.js', 'text/javascript; charset=utf-8']],
])

class HttpError extends Error {
  constructor(status, detail, code = undefined) {
    super(detail)
    this.status = status
    this.code = code
  }
}

const timeFields = () => ({
  epoch: Math.floor(Date.now() / 1000),
  tz_off: -new Date().getTimezoneOffset() * 60,
})

const send = (res, status, body, headers = {}) => {
  const data = Buffer.from(JSON.stringify(body))
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': data.length, ...headers })
  res.end(data)
}

async function readBody(req, maxBytes = 256 * 1024) {
  const chunks = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > maxBytes) throw new HttpError(413, '文件过大')
    chunks.push(c)
  }
  return Buffer.concat(chunks)
}

async function readJson(req, maxBytes = 256 * 1024) {
  const buf = await readBody(req, maxBytes)
  if (!buf.length) return {}
  try { return JSON.parse(buf.toString('utf8')) } catch { throw new HttpError(400, '请求内容不是 JSON') }
}

function parseDataUrlOrBase64(str) {
  const s = String(str ?? '').trim()
  const idx = s.indexOf('base64,')
  const raw = idx >= 0 ? s.slice(idx + 7) : s
  const buf = Buffer.from(raw, 'base64')
  if (!buf.length) throw new HttpError(400, '未收到有效图片')
  return buf
}

export function lanAddresses() {
  const out = []
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) out.push(a.address)
  }
  return out
}

export function snapshot(store, pairing) {
  return {
    version: store.version,
    profile: store.profile,
    hasPhoto: store.hasPhoto(),
    pairing: pairing ? pairing.list() : [],
  }
}

export function startServer({
  store,
  pairing,
  capsules = new CapsuleStore(),
  settings = null,
  capsuleAi = null,
  keyResolver = null,
  port,
  host,
  log = console,
}) {
  const localOnly = (req) => {
    if (!LOCAL.has(req.socket.remoteAddress ?? '')) throw new HttpError(403, '这个页面只能在装了插件的电脑上打开')
  }
  const deviceOnly = (req) => {
    if (!pairing.isValidToken(req.headers['x-device-token'])) throw new HttpError(401, 'bad device token')
  }
  const READ_CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': '*' }
  const originOk = (o) => {
    if (!o || o === 'null') return true
    try { const u = new URL(o); return !/^https?:$/.test(u.protocol) || ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) } catch { return false }
  }
  const writeCors = (req) => {
    const o = req.headers.origin
    if (o && !originOk(o)) { log.warn?.(`[badge] 拒绝了来自 ${o} 的请求`); throw new HttpError(403, 'origin not allowed') }
    return o ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Allow-Methods': 'POST, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-CB-Local', Vary: 'Origin' } : {}
  }
  const sendBuf = (res, data, type, cache = 'no-store') => {
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length, 'Cache-Control': cache })
    res.end(data)
  }
  const file = (res, path, type) => {
    if (!existsSync(path)) throw new HttpError(404, 'not found')
    sendBuf(res, readFileSync(path), type, type.startsWith('font/') || type.startsWith('image/') ? 'max-age=86400' : 'no-store')
  }

  let lastDeviceIp = ''
  let capsulePullUntil = 0
  const isPullActive = () => Date.now() < capsulePullUntil
  const sendNudgeOnce = (payload = 'CBG_SYNC') => {
    try {
      const sock = createSocket('udp4')
      const closeSock = () => {
        try { sock.close() } catch (err) { log.warn?.(`[badge] udp close skipped: ${err?.message || err}`) }
      }
      sock.on('error', (err) => {
        log.warn?.(`[badge] udp nudge error: ${err?.message || err}`)
        closeSock()
      })
      sock.bind(0, () => {
        try { sock.setBroadcast(true) } catch (err) { log.warn?.(`[badge] udp broadcast skipped: ${err?.message || err}`) }
        const msg = Buffer.from(payload)
        const targets = new Set(['255.255.255.255'])
        if (lastDeviceIp) targets.add(lastDeviceIp)
        let pending = targets.size
        for (const ip of targets) {
          sock.send(msg, 8799, ip, () => {
            if (--pending <= 0) closeSock()
          })
        }
      })
    } catch (err) {
      log.warn?.(`[badge] udp nudge skipped: ${err?.message || err}`)
    }
  }
  const nudgeDevice = (payload = 'CBG_SYNC') => {
    sendNudgeOnce(payload)
    // Second nudge after ~1.2s guarantees wakeup under Wi-Fi listen_interval=10 (~1s beacon window)
    const t = setTimeout(() => sendNudgeOnce(payload), 1200)
    t.unref?.()
  }

  async function route(req, res, url) {
    const m = req.method
    const p = url.pathname

    // ---- 工牌端数据拉取与上报 ----
    if (p.startsWith('/api/device/')) {
      deviceOnly(req)
      const ra = String(req.socket.remoteAddress ?? '').replace(/^::ffff:/, '')
      if (ra && ra !== '127.0.0.1' && ra !== '::1') lastDeviceIp = ra
      if (m === 'GET' && p === '/api/device/profile') {
        store.seen()
        const pullFlag = isPullActive() ? { pull_capsules: true } : {}
        const since = url.searchParams.get('since')
        if (since !== null && Number(since) === store.version) return send(res, 200, { version: store.version, changed: false, ...timeFields(), ...pullFlag })
        return send(res, 200, { version: store.version, changed: true, ...timeFields(), ...pullFlag, profile: devicePayload(store.profile) })
      }
      if (m === 'GET' && p === '/api/device/photo') {
        store.seen()
        const raw = store.getPhotoRaw()
        if (!raw) throw new HttpError(404, 'no photo')
        return sendBuf(res, raw, 'application/octet-stream')
      }
      if (m === 'POST' && p === '/api/device/state') {
        const body = await readJson(req)
        const version = store.deviceState(body)
        if (Number.isFinite(Number(body.capsules)) && Number(body.capsules) === 0) capsulePullUntil = 0
        const pullFlag = isPullActive() ? { pull_capsules: true } : {}
        return send(res, 200, store.lastPowerAck ? { version, pwr_ack: store.lastPowerAck, ...timeFields(), ...pullFlag } : { version, ...timeFields(), ...pullFlag })
      }
      if (m === 'POST' && p === '/api/device/capsules') {
        const adpcmBuf = await readBody(req, 160 * 1024)
        if (!adpcmBuf.length) throw new HttpError(400, '未收到录音数据')
        const { duplicate, entry } = capsules.addFromAdpcm({
          deviceCapId: req.headers['x-capsule-id'],
          ts: req.headers['x-capsule-ts'],
          durationMs: req.headers['x-capsule-duration-ms'],
          adpcmBuf,
        })
        if (!duplicate && (store.device.capsules ?? 0) > 0) {
          store.device.capsules = Math.max(0, store.device.capsules - 1)
          if (store.device.capsules === 0) capsulePullUntil = 0
        }
        store.seen()
        if (!duplicate) {
          log.info?.(`[badge][capsule] received id=${entry.id} durationMs=${entry.durationMs}`)
          capsuleAi?.enqueue?.(entry.id)
        }
        return send(res, 200, { ok: true, duplicate, id: entry.id, count: capsules.list().length })
      }
      throw new HttpError(404, 'not found')
    }

    // ---- 配对 ----
    if (m === 'POST' && p === '/api/pair/request') {
      const b = await readJson(req)
      const r = pairing.request({ code: b.code, nonce: b.nonce, ip: req.socket.remoteAddress })
      return send(res, r.error ? 400 : 200, r.error ? { detail: r.error } : r)
    }
    if (m === 'POST' && p === '/api/pair/poll') return send(res, 200, pairing.poll((await readJson(req)).nonce))

    // ---- 本机 Web 后台 ----
    localOnly(req)
    if (p === '/api/info') {
      if (m === 'OPTIONS') { res.writeHead(204, READ_CORS); return res.end() }
      if (m === 'GET') {
        const pr = store.profile
        const st = STYLES[pr.style] ?? STYLES[0]
        const pal = st.palettes[pr.palette_idx] ?? st.palettes[0]
        const hasPhoto = store.hasPhoto()
        const builtinAv = BUILTIN_AVATARS[pr.avatar_preset] ?? BUILTIN_AVATARS[0]
        const avatarSrc = (pr.avatar_mode === 2 && hasPhoto)
          ? `/api/photo.png?v=${pr.photo_ver}`
          : (pr.style === 3 ? null : builtinAv.src)
        return send(res, 200, {
          ok: true, port, version: store.version, device: store.deviceInfo(), pairing: pairing.list(),
          profile: {
            name: pr.name, handle: pr.handle, title: pr.title, status: pr.statuses[pr.status],
            style: st.name, theme: st.name, avatar: pr.avatar, palette: pr.palette,
            style_id: pr.style, palette_idx: pr.palette_idx, palette_name: pal?.name ?? '',
            avatar_mode: pr.avatar_mode, avatar_preset: pr.avatar_preset, pixel_preset: pr.pixel_preset,
            has_photo: hasPhoto, avatar_src: avatarSrc,
          },
          memos: { total: pr.memos.length, left: pr.memos.filter((x) => !x.done).length },
          capsules: { total: capsules.list().length, devicePending: store.device.capsules ?? 0 },
          lan: lanAddresses(),
        }, READ_CORS)
      }
    }
    if (p === '/api/pair/approve' || p === '/api/pair/deny') {
      const cors = writeCors(req)
      if (m === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
      if (m === 'POST') {
        if (req.headers['x-cb-local'] !== '1') throw new HttpError(403, 'missing X-CB-Local')
        const code = (await readJson(req)).code
        return send(res, 200, { ok: p.endsWith('approve') ? pairing.approve(code) : pairing.deny(code) }, cors)
      }
    }

    if (m === 'GET' && p === '/') return file(res, join(HERE, '..', 'admin.html'), 'text/html; charset=utf-8')
    if (m === 'GET' && ASSET_FILES.has(p)) {
      const [assetName, mime] = ASSET_FILES.get(p)
      return file(res, join(HERE, '..', 'assets', assetName), mime)
    }
    if (m === 'GET' && p === '/assets/SmileySans-Oblique.woff2') return file(res, join(HERE, '..', 'assets', 'SmileySans-Oblique.woff2'), 'font/woff2')
    if (m === 'GET' && p.startsWith('/assets/avatars/')) {
      const name = p.slice('/assets/avatars/'.length)
      if (AVATAR_FILES.has(name)) return file(res, join(HERE, '..', 'assets', 'avatars', name), 'image/png')
      throw new HttpError(404, 'not found')
    }
    if (m === 'GET' && p === '/api/photo.png') {
      const png = store.getPhotoPng()
      if (!png) throw new HttpError(404, 'no photo')
      return sendBuf(res, png, 'image/png', 'no-store')
    }

    if (m === 'GET' && p === '/api/meta') {
      return send(res, 200, {
        styles: STYLES,
        subScenes: SUB_SCENES,
        moods: MOODS,
        qrChannels: QR_CHANNELS,
        builtinAvatars: BUILTIN_AVATARS,
        pixelSprites: PIXEL_SPRITES,
        mbtiOptions: MBTI_OPTIONS,
        themes: THEMES,
        statusColors: STATUS_COLORS,
        pages: PAGE_ITEMS,
        presets: PRESETS,
        limits: LIMITS,
      })
    }
    if (m === 'GET' && p === '/api/profile') return send(res, 200, snapshot(store, pairing))
    if (m === 'GET' && p === '/api/power') return send(res, 200, store.powerReport())

    if (m === 'GET' && p === '/api/capsules') {
      return send(res, 200, {
        ok: true,
        capsules: capsules.list(),
        markdown: capsules.getMarkdown(),
        days: capsules.getDays(),
        devicePending: store.device.capsules ?? 0,
        pulling: isPullActive(),
        storageDir: capsules.displayDir,
        apiKeyStatus: await keyResolver.getStatus(),
      })
    }
    if (m === 'PUT' && p === '/api/capsules/settings') {
      const o = req.headers.origin
      if (o && !originOk(o)) throw new HttpError(403, 'origin not allowed')
      if (req.headers['x-cb-local'] !== '1') throw new HttpError(403, 'missing X-CB-Local')
      if (!settings) throw new HttpError(500, 'settings store unavailable')
      const body = await readJson(req)
      if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.apiKey !== 'string') {
        throw new HttpError(400, '请提供有效的 apiKey 字符串')
      }
      settings.setApiKey(body.apiKey)
      keyResolver.invalidate()
      return send(res, 200, { ok: true, apiKeyStatus: await keyResolver.getStatus() })
    }
    if (m === 'GET' && p === '/api/capsules/markdown') {
      const date = url.searchParams.get('date')
      if (date !== null && date !== '') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
          throw new HttpError(400, '日期格式须为 YYYY-MM-DD')
        }
      }
      const md = capsules.getMarkdown(date ? { date } : {})
      const headers = { 'Cache-Control': 'no-store' }
      if (url.searchParams.get('download') === '1') {
        const fname = date ? `capsules-${date}.md` : 'capsules.md'
        headers['Content-Disposition'] = `attachment; filename="${fname}"`
      }
      const data = Buffer.from(md, 'utf8')
      res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Length': data.length, ...headers })
      return res.end(data)
    }
    if (m === 'POST' && p === '/api/capsules/pull') {
      const o = req.headers.origin
      if (o && !originOk(o)) throw new HttpError(403, 'origin not allowed')
      capsulePullUntil = Date.now() + 60_000
      nudgeDevice('CBG_PULL_CAP')
      return send(res, 200, { ok: true, pulling: true, devicePending: store.device.capsules ?? 0 })
    }
    if (m === 'POST' && p.startsWith('/api/capsules/') && p.endsWith('/retry')) {
      const o = req.headers.origin
      if (o && !originOk(o)) throw new HttpError(403, 'origin not allowed')
      const id = decodeURIComponent(p.slice('/api/capsules/'.length, -'/retry'.length))
      const entry = capsules.get(id)
      if (!entry) throw new HttpError(404, 'not found')
      if (!capsuleAi) throw new HttpError(500, '转写服务未初始化')
      if (capsuleAi.isActive(id)) throw new HttpError(409, '该条录音正在处理中，请稍候')
      const body = await readJson(req)
      capsuleAi.enqueue(id, { forceAsr: Boolean(body?.forceAsr) })
      return send(res, 200, { ok: true, entry: capsules.get(id) })
    }
    if (m === 'POST' && p.startsWith('/api/capsules/') && p.endsWith('/to-memo')) {
      const o = req.headers.origin
      if (o && !originOk(o)) throw new HttpError(403, 'origin not allowed')
      const id = decodeURIComponent(p.slice('/api/capsules/'.length, -'/to-memo'.length))
      const entry = capsules.get(id)
      if (!entry) throw new HttpError(404, 'not found')
      const body = await readJson(req)
      const cleanMemo = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
      let memoText = ''
      if (body?.text !== undefined) {
        memoText = cleanMemo(body.text)
        if (!memoText) throw new HttpError(400, '待办内容不能为空')
        if (displayCols(memoText) > LIMITS.memoCols || Buffer.byteLength(memoText, 'utf8') > LIMITS.memo) {
          throw new HttpError(400, '待办内容超过 40 显示列或 71 字节上限')
        }
      } else {
        memoText = cleanMemo(entry.text)
        if (!memoText) throw new HttpError(400, '闪念暂无可同步的正文')
        if (displayCols(memoText) > LIMITS.memoCols || Buffer.byteLength(memoText, 'utf8') > LIMITS.memo) {
          throw new HttpError(400, '闪念超过工牌待办长度限制，请确认待办短句')
        }
      }
      let memos = store.profile.memos.map((item) => ({ ...item }))
      let replacedDone = false
      if (memos.length >= LIMITS.memos) {
        const doneIdx = memos.findIndex((item) => item.done)
        if (doneIdx < 0) {
          throw new HttpError(409, '工牌待办已满 10 条且均未完成，请先清理后再同步', 'MEMO_FULL_ALL_OPEN')
        }
        if (!body?.replaceDone) {
          throw new HttpError(409, '工牌待办已满 10 条，是否替换最早一条已完成项？', 'MEMO_FULL_HAS_DONE')
        }
        memos.splice(doneIdx, 1)
        replacedDone = true
      }
      memos.push({ text: cutCols(memoText, LIMITS.memoCols, LIMITS.memo), done: false, star: false })
      memos = [
        ...memos.filter((x) => !x.done && x.star),
        ...memos.filter((x) => !x.done && !x.star),
        ...memos.filter((x) => x.done),
      ]
      store.update({ memos })
      nudgeDevice()
      const updated = capsules.markSyncedToMemo(id, memoText)
      log.info?.(`[badge][capsule] to-memo id=${id} replacedDone=${replacedDone}`)
      return send(res, 200, { ok: true, entry: updated, profile: store.profile, version: store.version })
    }
    if (m === 'PATCH' && p.startsWith('/api/capsules/')) {
      const o = req.headers.origin
      if (o && !originOk(o)) throw new HttpError(403, 'origin not allowed')
      const id = decodeURIComponent(p.slice('/api/capsules/'.length))
      const body = await readJson(req)
      if (!body || typeof body !== 'object' || typeof body.text !== 'string') {
        throw new HttpError(400, '请提供闪念正文')
      }
      let entry
      try {
        entry = capsules.updateText(id, body.text)
      } catch (err) {
        throw new HttpError(400, err.message)
      }
      if (!entry) throw new HttpError(404, 'not found')
      return send(res, 200, { ok: true, entry, markdown: capsules.getMarkdown(), days: capsules.getDays() })
    }
    if (m === 'GET' && p.startsWith('/api/capsules/') && p.endsWith('.wav')) {
      const id = decodeURIComponent(p.slice('/api/capsules/'.length, -'.wav'.length))
      const found = capsules.getWav(id)
      if (!found) throw new HttpError(404, 'not found')
      const { entry, wavBuf } = found
      const headers = {
        'Content-Type': 'audio/wav',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      }
      if (url.searchParams.get('download') === '1') {
        headers['Content-Disposition'] = `attachment; filename="${entry.filename}"`
      }
      const range = req.headers.range
      const rm = range && /^bytes=(\d*)-(\d*)$/.exec(String(range))
      if (rm) {
        const start = rm[1] ? Number(rm[1]) : 0
        const end = rm[2] ? Math.min(Number(rm[2]), wavBuf.length - 1) : (wavBuf.length - 1)
        if (start < 0 || end < start || start >= wavBuf.length) {
          res.writeHead(416, { 'Content-Range': `bytes */${wavBuf.length}` })
          return res.end()
        }
        const slice = wavBuf.subarray(start, end + 1)
        res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${wavBuf.length}`, 'Content-Length': slice.length })
        return res.end(slice)
      }
      res.writeHead(200, { ...headers, 'Content-Length': wavBuf.length })
      return res.end(wavBuf)
    }
    if (m === 'DELETE' && p.startsWith('/api/capsules/')) {
      const o = req.headers.origin
      if (o && !originOk(o)) throw new HttpError(403, 'origin not allowed')
      const id = decodeURIComponent(p.slice('/api/capsules/'.length))
      if (!capsules.remove(id)) throw new HttpError(404, 'not found')
      return send(res, 200, { ok: true, capsules: capsules.list(), markdown: capsules.getMarkdown(), days: capsules.getDays() })
    }

    if (m === 'PUT' && p === '/api/profile') {
      const o = req.headers.origin
      if (o && !originOk(o)) throw new HttpError(403, 'origin not allowed')
      const body = await readJson(req)
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, '资料格式不对')
      store.update(body)
      nudgeDevice()
      return send(res, 200, snapshot(store, pairing))
    }

    if (m === 'POST' && p === '/api/photo/cutout') {
      const o = req.headers.origin
      if (o && !originOk(o)) throw new HttpError(403, 'origin not allowed')
      const body = await readJson(req, 12 * 1024 * 1024)
      const buf = parseDataUrlOrBase64(body.image)
      const { png, rgb565a8 } = await cutoutPortrait(buf, { cacheDir: store.dir })
      store.savePhoto({ png, rgb565a8 })
      nudgeDevice()
      return send(res, 200, snapshot(store, pairing))
    }

    if (m === 'POST' && p === '/api/qr/decode') {
      const o = req.headers.origin
      if (o && !originOk(o)) throw new HttpError(403, 'origin not allowed')
      const body = await readJson(req, 8 * 1024 * 1024)
      const buf = parseDataUrlOrBase64(body.image)
      const rawUrl = await decodeQrFromImage(buf, { cacheDir: store.dir })
      if (Buffer.byteLength(rawUrl, 'utf8') > LIMITS.qrUrlMax) {
        throw new HttpError(400, `二维码内容过长（${Buffer.byteLength(rawUrl, 'utf8')} 字节），请使用微信/企微名片短链（≤${LIMITS.qrUrlMax} 字节）`)
      }
      const clean = sanitizeUrl(rawUrl)
      if (!clean) throw new HttpError(400, '提取到的二维码内容包含非标准链接字符')
      return send(res, 200, { ok: true, url: clean })
    }

    throw new HttpError(404, 'not found')
  }

  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://local')
    route(req, res, url).catch((e) => {
      if (res.headersSent) return res.destroy()
      if (e instanceof HttpError) return send(res, e.status, e.code ? { code: e.code, detail: e.message } : { detail: e.message })
      log.error?.(`[badge] ${req.method} ${url.pathname} 出错：${e.stack || e.message}`)
      send(res, 500, { detail: `服务出错：${e.message}` })
    })
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => resolve(server))
  })
}
