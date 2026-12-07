// 闪念胶囊原声存储与 DVI/IMA 4-bit ADPCM -> 16kHz PCM WAV 解码（仅原声回放与导出）。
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

export class CapsuleStore {
  constructor({ dir = null, now = () => new Date() } = {}) {
    this.capDir = dir ? join(dir, 'capsules') : null
    this.indexFile = this.capDir ? join(this.capDir, 'index.json') : null
    this.displayDir = dir ? '~/.dsh/cyber-badge/capsules/' : '(memory)'
    this.now = now
    this.seq = 1
    this.items = []
    this.memWavs = new Map()

    if (this.indexFile && existsSync(this.indexFile)) {
      try {
        const raw = JSON.parse(readFileSync(this.indexFile, 'utf8'))
        const list = Array.isArray(raw?.items) ? raw.items : []
        this.items = list.filter((it) => it && it.id && it.filename && existsSync(join(this.capDir, it.filename)))
        this.seq = Number.isInteger(raw?.seq) && raw.seq > 0 ? raw.seq : (this.items.reduce((m, it) => Math.max(m, Number(it.seq) || 0), 0) + 1)
      } catch {
        this.items = []
      }
    }
  }

  _saveIndex() {
    if (!this.indexFile) return
    mkdirSync(this.capDir, { recursive: true })
    const tmp = `${this.indexFile}.tmp`
    writeFileSync(tmp, JSON.stringify({ seq: this.seq, items: this.items }, null, 1))
    renameSync(tmp, this.indexFile)
  }

  list() {
    return [...this.items].sort((a, b) => (b.ts - a.ts) || (b.seq - a.seq))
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
      if (dup) return { duplicate: true, entry: dup }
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
    }
    this.items.push(entry)
    this._saveIndex()
    return { duplicate: false, entry }
  }

  getWav(id) {
    const entry = this.items.find((it) => it.id === id)
    if (!entry) return null
    if (this.capDir) {
      const wavPath = join(this.capDir, entry.filename)
      if (!existsSync(wavPath)) return null
      return { entry, wavBuf: readFileSync(wavPath) }
    }
    const wavBuf = this.memWavs.get(id)
    return wavBuf ? { entry, wavBuf } : null
  }

  remove(id) {
    const idx = this.items.findIndex((it) => it.id === id)
    if (idx < 0) return false
    const [entry] = this.items.splice(idx, 1)
    if (this.capDir) {
      const wavPath = join(this.capDir, entry.filename)
      try { if (existsSync(wavPath)) unlinkSync(wavPath) } catch {}
    } else {
      this.memWavs.delete(id)
    }
    this._saveIndex()
    return true
  }
}
