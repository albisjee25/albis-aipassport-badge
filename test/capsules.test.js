import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CapsuleStore, buildDays, buildMarkdown, buildWavBuffer, decodeImaAdpcm } from '../lib/capsules.js'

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

test('向后兼容旧 index.json、崩溃孤儿恢复与删除竞态防护', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-cap-compat-'))
  const adpcm = Buffer.alloc(400, 0x11)
  const s0 = new CapsuleStore({ dir })
  const a = s0.addFromAdpcm({ deviceCapId: 1, ts: 1750000100, durationMs: 500, adpcmBuf: adpcm }).entry
  const b = s0.addFromAdpcm({ deviceCapId: 2, ts: 1750000200, durationMs: 500, adpcmBuf: adpcm }).entry

  const idxPath = join(dir, 'capsules', 'index.json')
  const raw = JSON.parse(readFileSync(idxPath, 'utf8'))
  // 模拟升级前老条目（缺少 status）+ 进程中断遗留 organizing 孤儿（已有 rawText）
  delete raw.items[0].status
  delete raw.items[0].rawText
  raw.items[1].status = 'organizing'
  raw.items[1].rawText = '保留下来的原话'
  writeFileSync(idxPath, JSON.stringify(raw))

  const s1 = new CapsuleStore({ dir })
  const gotA = s1.get(a.id)
  const gotB = s1.get(b.id)
  assert.equal(gotA.status, 'pending')
  assert.equal(gotA.syncedToMemo, false)
  assert.equal(gotB.status, 'failed')
  assert.equal(gotB.error, '处理中断，请重试')
  assert.equal(gotB.errorStage, 'organize')
  assert.equal(gotB.rawText, '保留下来的原话')

  // 删除竞态防护：已删除条目回写直接丢弃不复活
  assert.equal(s1.remove(a.id), true)
  assert.equal(s1.updateEntry(a.id, { status: 'ready', text: '不应复活' }), null)
  assert.equal(s1.get(a.id), null)
  assert.equal(s1.list().length, 1)
})

test('Markdown 确定性编译、单日片段、手动编辑与删除清空 capsules.md', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cb-cap-md-'))
  const adpcm = Buffer.alloc(400, 0x11)
  const store = new CapsuleStore({ dir })

  const t1 = Math.floor(new Date(2026, 11, 8, 9, 5, 0).getTime() / 1000)
  const t2 = Math.floor(new Date(2026, 11, 8, 15, 4, 0).getTime() / 1000)
  const t3 = Math.floor(new Date(2026, 11, 7, 18, 35, 0).getTime() / 1000)

  const e1 = store.addFromAdpcm({ deviceCapId: 1, ts: t1, adpcmBuf: adpcm }).entry
  const e2 = store.addFromAdpcm({ deviceCapId: 2, ts: t2, adpcmBuf: adpcm }).entry
  const e3 = store.addFromAdpcm({ deviceCapId: 3, ts: t3, adpcmBuf: adpcm }).entry
  const e4 = store.addFromAdpcm({ deviceCapId: 4, ts: t2 + 60, adpcmBuf: adpcm }).entry
  const e5 = store.addFromAdpcm({ deviceCapId: 5, ts: t2 + 120, adpcmBuf: adpcm }).entry

  store.updateEntry(e1.id, { status: 'ready', text: '早间站会\n同步优先级' })
  store.updateEntry(e2.id, { status: 'ready', text: '下午三点评审闪念原型' })
  store.updateEntry(e3.id, { status: 'ready', text: '整理蓝牙配网反馈' })
  store.updateEntry(e4.id, { status: 'empty', text: '' })

  const mdPath = join(dir, 'capsules', 'capsules.md')
  assert.equal(existsSync(mdPath), true)
  const md = readFileSync(mdPath, 'utf8')
  assert.equal(
    md,
    '# 闪念清单\n\n## 2026-12-08\n\n- **15:04** 下午三点评审闪念原型\n- **09:05** 早间站会 同步优先级\n\n## 2026-12-07\n\n- **18:35** 整理蓝牙配网反馈\n',
  )
  assert.equal(md.includes(e4.id), false)

  assert.equal(
    store.getMarkdown({ date: '2026-12-08' }),
    '## 2026-12-08\n\n- **15:04** 下午三点评审闪念原型\n- **09:05** 早间站会 同步优先级',
  )
  assert.equal(store.getMarkdown({ date: '2026-12-01' }), '')

  const days = store.getDays()
  assert.equal(days.length, 2)
  assert.deepEqual(days[0].itemIds, [e2.id, e1.id])
  assert.equal(days[0].count, 2)

  // 手动编辑 + 人工补录 empty 条目 + pending 不转 ready + 空内容拦截
  assert.throws(() => store.updateText(e1.id, '   \n  '))
  store.updateText(e1.id, '早间站会已确认上线排期')
  store.updateText(e4.id, '人工补录的一条闪念')
  assert.equal(store.get(e4.id).status, 'ready')
  store.updateText(e5.id, '待处理中的预写内容')
  assert.equal(store.get(e5.id).status, 'pending')
  assert.ok(readFileSync(mdPath, 'utf8').includes('早间站会已确认上线排期'))
  assert.ok(readFileSync(mdPath, 'utf8').includes('人工补录的一条闪念'))

  // 删除全部条目后 capsules.md 同步清空
  for (const id of [e1.id, e2.id, e3.id, e4.id, e5.id]) store.remove(id)
  assert.equal(readFileSync(mdPath, 'utf8'), '')
  assert.equal(buildMarkdown([]), '')
  assert.deepEqual(buildDays([]), [])
})
