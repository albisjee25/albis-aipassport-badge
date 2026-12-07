import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CapsuleStore, buildWavBuffer, decodeImaAdpcm } from '../lib/capsules.js'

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

function encodeAdpcm(samples) {
  const out = Buffer.alloc(samples.length / 2)
  let prev = 0
  let stepIdx = 0
  const encOne = (s) => {
    let diff = s - prev
    let nibble = 0
    if (diff < 0) { nibble = 8; diff = -diff }
    let step = STEP_TABLE[stepIdx]
    let delta = step >> 3
    if (diff >= step) { nibble |= 4; diff -= step; delta += step }
    step >>= 1
    if (diff >= step) { nibble |= 2; diff -= step; delta += step }
    step >>= 1
    if (diff >= step) { nibble |= 1; delta += step }
    prev += (nibble & 8) ? -delta : delta
    if (prev > 32767) prev = 32767
    else if (prev < -32768) prev = -32768
    stepIdx = Math.max(0, Math.min(88, stepIdx + INDEX_TABLE[nibble]))
    return nibble & 0x0f
  }
  for (let i = 0; i < samples.length; i += 2) {
    out[i >> 1] = encOne(samples[i]) | (encOne(samples[i + 1]) << 4)
  }
  return out
}

test('IMA-ADPCM 解码与 16kHz RIFF WAV 头格式正确', () => {
  const samples = Int16Array.from({ length: 320 }, (_, i) => Math.round(12000 * Math.sin(2 * Math.PI * 500 * i / 16000)))
  const adpcm = encodeAdpcm(samples)
  const pcm = decodeImaAdpcm(adpcm)
  assert.equal(pcm.length, samples.length * 2)

  let sig = 0
  let err = 0
  for (let i = 16; i < samples.length; i++) {
    const d = samples[i] - pcm.readInt16LE(i * 2)
    sig += samples[i] * samples[i]
    err += d * d
  }
  const snr = 10 * Math.log10(sig / (err + 1))
  assert.ok(snr > 20, `expected SNR > 20dB, got ${snr}`)

  const wav = buildWavBuffer(pcm, 16000)
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE')
  assert.equal(wav.readUInt32LE(24), 16000)
  assert.equal(wav.readUInt16LE(34), 16)
  assert.equal(wav.readUInt32LE(40), pcm.length)
})

test('CapsuleStore 落盘、幂等去重、重开读取与删除正常', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-cap-'))
  const adpcm = Buffer.alloc(1600, 0x22)
  const store1 = new CapsuleStore({ dir, now: () => new Date(1750000000000) })

  const r1 = store1.addFromAdpcm({ deviceCapId: 7, ts: 1750000100, durationMs: 2000, adpcmBuf: adpcm })
  assert.equal(r1.duplicate, false)
  assert.equal(store1.list().length, 1)

  const dup = store1.addFromAdpcm({ deviceCapId: 7, ts: 1750000100, durationMs: 2000, adpcmBuf: adpcm })
  assert.equal(dup.duplicate, true)
  assert.equal(store1.list().length, 1)

  const store2 = new CapsuleStore({ dir })
  assert.equal(store2.list().length, 1)
  const got = store2.getWav(r1.entry.id)
  assert.ok(got && got.wavBuf.toString('ascii', 0, 4) === 'RIFF')
  assert.equal(got.wavBuf.length, 44 + adpcm.length * 4)

  assert.equal(store2.remove(r1.entry.id), true)
  assert.equal(store2.list().length, 0)
  assert.equal(store2.getWav(r1.entry.id), null)
})
