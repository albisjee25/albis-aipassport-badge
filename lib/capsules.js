// 闪念胶囊原声存储、IMA-ADPCM 解码、元数据管理与 capsules.md 编译。
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const INDEX_TABLE = [-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8]
const STEP_TABLE = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17,
  19, 21, 23, 25, 28, 31, 34, 37, 41, 45,
  50, 55, 60, 66, 73, 80, 88, 97, 107, 118,
  130, 143, 157, 173, 190, 209, 230, 253, 279, 307,
  337, 371, 408, 449, 494, 544, 598, 658, 724, 796,
  876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066,
  2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358,
  5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899,
  15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
]

const VALID_STATUSES = new Set(['pending', 'transcribing', 'organizing', 'ready', 'empty', 'failed'])

export function decodeImaAdpcm(adpcmBuf) {
  const bytes = Buffer.isBuffer(adpcmBuf) ? adpcmBuf : Buffer.from(adpcmBuf ?? [])
  const pcm = Buffer.allocUnsafe(bytes.length * 4) // 2 samples * 2 bytes/sample
  let prev = 0
  let stepIdx = 0

  const stepOne = (nibble) => {
    const n = nibble & 0x0f
    const step = STEP_TABLE[stepIdx]
    let delta = step >> 3
    if (n & 4) delta += step
    if (n & 2) delta += step >> 1
    if (n & 1) delta += step >> 2
    prev += (n & 8) ? -delta : delta
    if (prev > 32767) prev = 32767
    else if (prev < -32768) prev = -32768
    stepIdx += INDEX_TABLE[n]
    if (stepIdx < 0) stepIdx = 0
    else if (stepIdx > 88) stepIdx = 88
    return prev
  }

  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]
    pcm.writeInt16LE(stepOne(b & 0x0f), i * 4)
    pcm.writeInt16LE(stepOne((b >> 4) & 0x0f), i * 4 + 2)
  }
  return pcm
}

export function buildWavBuffer(pcmBuf, sampleRate = 16000) {
  const payload = Buffer.isBuffer(pcmBuf) ? pcmBuf : Buffer.from(pcmBuf ?? [])
  const hdr = Buffer.alloc(44)
  hdr.write('RIFF', 0, 'ascii')
  hdr.writeUInt32LE(36 + payload.length, 4)
  hdr.write('WAVE', 8, 'ascii')
  hdr.write('fmt ', 12, 'ascii')
  hdr.writeUInt32LE(16, 16)          // PCM subchunk size
  hdr.writeUInt16LE(1, 20)           // PCM format
  hdr.writeUInt16LE(1, 22)           // Mono
  hdr.writeUInt32LE(sampleRate, 24)
  hdr.writeUInt32LE(sampleRate * 2, 28) // byteRate
  hdr.writeUInt16LE(2, 32)           // blockAlign
  hdr.writeUInt16LE(16, 34)          // bitsPerSample
  hdr.write('data', 36, 'ascii')
  hdr.writeUInt32LE(payload.length, 40)
  return Buffer.concat([hdr, payload])
}

const pad2 = (n) => String(n).padStart(2, '0')

function formatFileStamp(tsSec) {
  const d = new Date(tsSec * 1000)
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`
}

function localDateKey(tsSec) {
  const d = new Date((Number(tsSec) || 0) * 1000)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function localTimeText(tsSec) {
  const d = new Date((Number(tsSec) || 0) * 1000)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function cleanLineText(text) {
  return String(text ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
}

export function buildDays(items = []) {
  const ready = items
    .filter((it) => it && it.status === 'ready' && typeof it.text === 'string' && cleanLineText(it.text).length > 0)
    .sort((a, b) => (b.ts - a.ts) || (b.seq - a.seq))

  const groups = new Map()
  for (const it of ready) {
    const date = localDateKey(it.ts)
    if (!groups.has(date)) groups.set(date, [])
    groups.get(date).push(it)
  }

  const dates = [...groups.keys()].sort((a, b) => b.localeCompare(a))
  return dates.map((date) => {
    const list = groups.get(date)
    const lines = list.map((it) => `- **${localTimeText(it.ts)}** ${cleanLineText(it.text)}`)
    return {
      date,
      count: list.length,
      markdown: `## ${date}\n\n${lines.join('\n')}`,
      itemIds: list.map((it) => it.id),
    }
  })
}

export function buildMarkdown(items = [], { date } = {}) {
  const days = buildDays(items)
  if (date) {
    const hit = days.find((d) => d.date === date)
    return hit ? hit.markdown : ''
  }
  if (!days.length) return ''
  return `# 闪念清单\n\n${days.map((d) => d.markdown).join('\n\n')}\n`
}

function normalizeEntry(raw, nowSec) {
  const rawText = typeof raw.rawText === 'string' ? raw.rawText : ''
  const text = typeof raw.text === 'string' ? raw.text : ''
  let status = VALID_STATUSES.has(raw.status) ? raw.status : 'pending'
  let error = typeof raw.error === 'string' ? raw.error : ''
  let errorStage = typeof raw.errorStage === 'string' ? raw.errorStage : ''
  let recovered = false

  if (status === 'transcribing' || status === 'organizing') {
    status = 'failed'
    error = '处理中断，请重试'
    errorStage = rawText ? 'organize' : 'asr'
    recovered = true
  }

  return {
    recovered,
    entry: {
      id: raw.id,
      seq: Number(raw.seq) || 0,
      deviceCapId: Number(raw.deviceCapId) || 0,
      ts: Number(raw.ts) || nowSec,
      durationMs: Number(raw.durationMs) || 0,
      adpcmBytes: Number(raw.adpcmBytes) || 0,
      wavBytes: Number(raw.wavBytes) || 0,
      filename: raw.filename,
      status,
      rawText,
      text,
      todoDraft: typeof raw.todoDraft === 'string' ? raw.todoDraft : '',
      error,
      errorStage,
      updatedAt: Number(raw.updatedAt) || Number(raw.ts) || nowSec,
      syncedToMemo: Boolean(raw.syncedToMemo),
      syncedMemoText: typeof raw.syncedMemoText === 'string' ? raw.syncedMemoText : '',
    },
  }
}

export class CapsuleStore {
  constructor({ dir = null, now = () => new Date(), log = console } = {}) {
    this.capDir = dir ? join(dir, 'capsules') : null
    this.indexFile = this.capDir ? join(this.capDir, 'index.json') : null
    this.markdownFile = this.capDir ? join(this.capDir, 'capsules.md') : null
    this.displayDir = dir ? '~/.dsh/cyber-badge/capsules/' : '(memory)'
    this.now = now
    this.log = log
    this.seq = 1
    this.items = []
    this.memWavs = new Map()

    let needsSave = false
    if (this.indexFile && existsSync(this.indexFile)) {
      try {
        const raw = JSON.parse(readFileSync(this.indexFile, 'utf8'))
        const list = Array.isArray(raw?.items) ? raw.items : []
        const nowSec = Math.floor(this.now().getTime() / 1000)
        for (const it of list) {
          if (!it || !it.id || !it.filename || !existsSync(join(this.capDir, it.filename))) continue
          const norm = normalizeEntry(it, nowSec)
          if (norm.recovered) needsSave = true
          this.items.push(norm.entry)
        }
        this.seq = Number.isInteger(raw?.seq) && raw.seq > 0
          ? raw.seq
          : (this.items.reduce((m, it) => Math.max(m, Number(it.seq) || 0), 0) + 1)
      } catch (err) {
        this.log?.warn?.(`[badge][capsule] 读取 index.json 失败：${err.message}`)
        this.items = []
      }
    }

    if (needsSave) this._saveIndex()
    if (this.markdownFile && (this.items.length > 0 || existsSync(this.markdownFile))) {
      this._saveMarkdown()
    }
  }

  _saveIndex() {
    if (!this.indexFile) return
    mkdirSync(this.capDir, { recursive: true })
    const tmp = `${this.indexFile}.tmp`
    writeFileSync(tmp, JSON.stringify({ seq: this.seq, items: this.items }, null, 1))
    renameSync(tmp, this.indexFile)
  }

  _saveMarkdown() {
    if (!this.markdownFile) return
    mkdirSync(this.capDir, { recursive: true })
    const tmp = `${this.markdownFile}.tmp`
    writeFileSync(tmp, this.getMarkdown(), 'utf8')
    renameSync(tmp, this.markdownFile)
  }

  getMarkdown(opts = {}) {
    return buildMarkdown(this.items, opts)
  }

  getDays() {
    return buildDays(this.items)
  }

  get(id) {
    const found = this.items.find((it) => it.id === id)
    return found ? { ...found } : null
  }

  list() {
    return [...this.items].sort((a, b) => (b.ts - a.ts) || (b.seq - a.seq)).map((it) => ({ ...it }))
  }

  addFromAdpcm({ deviceCapId = 0, ts = 0, durationMs = 0, adpcmBuf }) {
    const adpcm = Buffer.isBuffer(adpcmBuf) ? adpcmBuf : Buffer.from(adpcmBuf ?? [])
    if (!adpcm.length) throw new Error('empty audio payload')

    const cleanDevId = Number.isFinite(Number(deviceCapId)) && Number(deviceCapId) > 0 ? Math.floor(Number(deviceCapId)) : 0
    const nowSec = Math.floor(this.now().getTime() / 1000)
    const cleanTs = Number.isFinite(Number(ts)) && Number(ts) >= 1700000000 ? Math.floor(Number(ts)) : nowSec
    const computedMs = Math.round((adpcm.length * 2 * 1000) / 16000)
    const cleanDur = Number.isFinite(Number(durationMs)) && Number(durationMs) > 0 ? Math.floor(Number(durationMs)) : computedMs

    if (cleanDevId > 0) {
      const dup = this.items.find((it) => it.deviceCapId === cleanDevId && it.durationMs === cleanDur && it.adpcmBytes === adpcm.length)
      if (dup) return { duplicate: true, entry: { ...dup } }
    }

    const pcm = decodeImaAdpcm(adpcm)
    const wav = buildWavBuffer(pcm, 16000)
    const seq = this.seq++
    const id = `cap_${cleanTs}_${seq}`
    const filename = `capsule-${formatFileStamp(cleanTs)}-${seq}.wav`

    if (this.capDir) {
      mkdirSync(this.capDir, { recursive: true })
      const wavPath = join(this.capDir, filename)
      const tmp = `${wavPath}.tmp`
      writeFileSync(tmp, wav)
      renameSync(tmp, wavPath)
    } else {
      this.memWavs.set(id, wav)
    }

    const entry = {
      id,
      seq,
      deviceCapId: cleanDevId,
      ts: cleanTs,
      durationMs: cleanDur,
      adpcmBytes: adpcm.length,
      wavBytes: wav.length,
      filename,
      status: 'pending',
      rawText: '',
      text: '',
      todoDraft: '',
      error: '',
      errorStage: '',
      updatedAt: nowSec,
      syncedToMemo: false,
      syncedMemoText: '',
    }
    this.items.push(entry)
    this._saveIndex()
    return { duplicate: false, entry: { ...entry } }
  }

  updateEntry(id, patch = {}) {
    const entry = this.items.find((it) => it.id === id)
    if (!entry) return null

    const allowed = ['status', 'rawText', 'text', 'todoDraft', 'error', 'errorStage', 'syncedToMemo', 'syncedMemoText']
    for (const k of allowed) {
      if (patch[k] !== undefined) entry[k] = patch[k]
    }
    entry.updatedAt = Math.floor(this.now().getTime() / 1000)
    this._saveIndex()
    this._saveMarkdown()
    return { ...entry }
  }

  updateText(id, nextText) {
    const entry = this.items.find((it) => it.id === id)
    if (!entry) return null
    const clean = cleanLineText(nextText)
    if (!clean) throw new Error('闪念正文不能为空')

    entry.text = clean
    if (entry.status === 'empty' || entry.status === 'failed') {
      entry.status = 'ready'
      entry.error = ''
      entry.errorStage = ''
    }
    entry.updatedAt = Math.floor(this.now().getTime() / 1000)
    this._saveIndex()
    this._saveMarkdown()
    return { ...entry }
  }

  markSyncedToMemo(id, memoText) {
    const entry = this.items.find((it) => it.id === id)
    if (!entry) return null
    entry.syncedToMemo = true
    entry.syncedMemoText = String(memoText ?? '')
    entry.updatedAt = Math.floor(this.now().getTime() / 1000)
    this._saveIndex()
    return { ...entry }
  }

  getWav(id) {
    const entry = this.items.find((it) => it.id === id)
    if (!entry) return null
    if (this.capDir) {
      const wavPath = join(this.capDir, entry.filename)
      if (!existsSync(wavPath)) return null
      return { entry: { ...entry }, wavBuf: readFileSync(wavPath) }
    }
    const wavBuf = this.memWavs.get(id)
    return wavBuf ? { entry: { ...entry }, wavBuf } : null
  }

  remove(id) {
    const idx = this.items.findIndex((it) => it.id === id)
    if (idx < 0) return false
    const [entry] = this.items.splice(idx, 1)
    if (this.capDir) {
      const wavPath = join(this.capDir, entry.filename)
      try {
        if (existsSync(wavPath)) unlinkSync(wavPath)
      } catch (err) {
        this.log?.warn?.(`[badge][capsule] 删除 WAV 失败 ${entry.filename}：${err.message}`)
      }
    } else {
      this.memWavs.delete(id)
    }
    this._saveIndex()
    this._saveMarkdown()
    return true
  }
}
