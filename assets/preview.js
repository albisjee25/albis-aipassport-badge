// ---- Compact Pure-JS ISO/IEC 18004 QR Encoder (V1..V6, ECC-M, Byte mode; mirrors firmware cb_qrcode.c) ----
const QR = (() => {
  const VER = [
    { data: 16, ec: 10, blk: 1, al: 0 },
    { data: 28, ec: 16, blk: 1, al: 18 },
    { data: 44, ec: 26, blk: 1, al: 22 },
    { data: 64, ec: 18, blk: 2, al: 26 },
    { data: 86, ec: 24, blk: 2, al: 30 },
    { data: 108, ec: 16, blk: 4, al: 34 },
  ]
  const FMT = [0x5412, 0x5125, 0x5E7C, 0x5B4B, 0x45F9, 0x40CE, 0x4F97, 0x4AA0]
  const gfMul = (a, b) => {
    let r = 0
    for (let i = 0; i < 8; i++) {
      if (b & 1) r ^= a
      const hi = a & 0x80
      a = (a << 1) & 0xFF
      if (hi) a ^= 0x1D
      b >>= 1
    }
    return r
  }
  const rs = (data, ecLen) => {
    const gen = new Uint8Array(ecLen)
    gen[ecLen - 1] = 1
    let root = 1
    for (let i = 0; i < ecLen; i++) {
      for (let j = 0; j < ecLen; j++) gen[j] = gfMul(gen[j], root) ^ (j + 1 < ecLen ? gen[j + 1] : 0)
      root = gfMul(root, 2)
    }
    const ec = new Uint8Array(ecLen)
    for (let i = 0; i < data.length; i++) {
      const f = data[i] ^ ec[0]
      ec.copyWithin(0, 1)
      ec[ecLen - 1] = 0
      for (let j = 0; j < ecLen; j++) ec[j] ^= gfMul(gen[j], f)
    }
    return ec
  }
  function encode(text) {
    const bytes = new TextEncoder().encode(text)
    if (!bytes.length || bytes.length > 106) return null
    let ver = 0
    for (let v = 1; v <= 6; v++) { if (bytes.length <= VER[v - 1].data - 2) { ver = v; break } }
    if (!ver) return null
    const vi = VER[ver - 1]
    const sz = 17 + 4 * ver
    const bits = []
    const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1) }
    push(0x4, 4); push(bytes.length, 8)
    for (const b of bytes) push(b, 8)
    const cap = vi.data * 8
    for (let i = 0; i < Math.min(4, cap - bits.length); i++) bits.push(0)
    while (bits.length & 7) bits.push(0)
    const data = new Uint8Array(vi.data)
    for (let i = 0; i < bits.length; i++) if (bits[i]) data[i >> 3] |= 1 << (7 - (i & 7))
    const pads = [0xEC, 0x11]
    for (let i = bits.length >> 3, p = 0; i < vi.data; i++, p++) data[i] = pads[p & 1]
    const bd = vi.data / vi.blk
    const ecs = []
    for (let b = 0; b < vi.blk; b++) ecs.push(rs(data.subarray(b * bd, (b + 1) * bd), vi.ec))
    const cw = []
    for (let i = 0; i < bd; i++) for (let b = 0; b < vi.blk; b++) cw.push(data[b * bd + i])
    for (let i = 0; i < vi.ec; i++) for (let b = 0; b < vi.blk; b++) cw.push(ecs[b][i])
    const mod = new Uint8Array(sz * sz)
    const isFn = new Uint8Array(sz * sz)
    const setFn = (x, y, d) => { if (x >= 0 && y >= 0 && x < sz && y < sz) { mod[y * sz + x] = d ? 1 : 0; isFn[y * sz + x] = 1 } }
    for (let i = 0; i < sz; i++) { setFn(6, i, (i & 1) === 0); setFn(i, 6, (i & 1) === 0) }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy))
        setFn(cx + dx, cy + dy, d !== 2 && d !== 4)
      }
    }
    finder(3, 3); finder(sz - 4, 3); finder(3, sz - 4)
    if (vi.al) {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFn(vi.al + dx, vi.al + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
    }
    const drawFmt = (arr, m) => {
      const b = FMT[m]
      const put = (x, y, v) => { arr[y * sz + x] = v ? 1 : 0; isFn[y * sz + x] = 1 }
      for (let i = 0; i <= 5; i++) put(8, i, (b >> i) & 1)
      put(8, 7, (b >> 6) & 1); put(8, 8, (b >> 7) & 1); put(7, 8, (b >> 8) & 1)
      for (let i = 9; i < 15; i++) put(14 - i, 8, (b >> i) & 1)
      for (let i = 0; i < 8; i++) put(sz - 1 - i, 8, (b >> i) & 1)
      for (let i = 8; i < 15; i++) put(8, sz - 15 + i, (b >> i) & 1)
      put(8, sz - 8, 1)
    }
    drawFmt(mod, 0)
    let bi = 0
    for (let r = sz - 1; r >= 1; r -= 2) {
      if (r === 6) r = 5
      for (let v = 0; v < sz; v++) {
        const y = (((r + 1) & 2) === 0) ? (sz - 1 - v) : v
        for (let j = 0; j < 2; j++) {
          const x = r - j
          if (!isFn[y * sz + x]) {
            mod[y * sz + x] = (bi < cw.length * 8) ? ((cw[bi >> 3] >> (7 - (bi & 7))) & 1) : 0
            bi++
          }
        }
      }
    }
    const mfn = [
      (x, y) => ((x + y) & 1) === 0, (x, y) => (y & 1) === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (((y >> 1) + Math.floor(x / 3)) & 1) === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
      (x, y) => (((x * y) % 2 + (x * y) % 3) & 1) === 0, (x, y) => (((x + y) % 2 + (x * y) % 3) & 1) === 0,
    ]
    let best = null, bestSc = 1e9
    for (let m = 0; m < 8; m++) {
      const c = mod.slice()
      for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) if (!isFn[y * sz + x] && mfn[m](x, y)) c[y * sz + x] ^= 1
      drawFmt(c, m)
      let sc = 0, dark = 0
      for (let y = 0; y < sz; y++) {
        let run = 1
        for (let x = 0; x < sz; x++) {
          if (c[y * sz + x]) dark++
          if (x > 0) { if (c[y * sz + x] === c[y * sz + x - 1]) run++; else { if (run >= 5) sc += run - 2; run = 1 } }
        }
        if (run >= 5) sc += run - 2
      }
      sc += Math.floor(Math.abs((dark * 100) / (sz * sz) - 50) / 5) * 10
      if (sc < bestSc) { bestSc = sc; best = c }
    }
    return { size: sz, modules: best }
  }
  return { encode }
})()

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]))
const charCols = (ch) => {
  const cp = ch.codePointAt(0) || 0
  return (cp >= 0x1100 && (cp <= 0x115F || (cp >= 0x2E80 && cp <= 0xA4CF) || (cp >= 0xAC00 && cp <= 0xD7A3) ||
    (cp >= 0xF900 && cp <= 0xFAFF) || (cp >= 0xFE10 && cp <= 0xFE6F) || (cp >= 0xFF00 && cp <= 0xFF60) ||
    (cp >= 0xFFE0 && cp <= 0xFFE6) || cp >= 0x1F300)) ? 2 : 1
}
const cols = (s) => { let n = 0; for (const c of String(s || '')) n += charCols(c); return n }
const cutCols = (s, maxCols) => {
  let out = '', n = 0
  for (const c of String(s || '').trim()) {
    const w = charCols(c)
    if (n + w > maxCols) break
    out += c; n += w
  }
  return out
}
const utf8Bytes = (s) => new TextEncoder().encode(String(s || '')).length
const DEFAULT_STATUSES = ['在线', '来聊天', '摸鱼中', '开会中', '专注勿扰', '下班了']

// 6 built-in 24x24 pixel sprites (exact SVG parity with P5-4 & P7-1)
const PIXEL_SVG = [
  '<rect x="6" y="21" width="12" height="2" fill="#182028" opacity="0.35"/><rect x="7" y="2" width="10" height="2" fill="#182028"/><rect x="5" y="4" width="14" height="4" fill="#182028"/><rect x="7" y="3" width="10" height="4" fill="#E52521"/><rect x="6" y="5" width="12" height="2" fill="#FF5247"/><rect x="5" y="8" width="14" height="7" fill="#182028"/><rect x="6" y="8" width="12" height="6" fill="#FFD6B0"/><rect x="7" y="10" width="4" height="3" fill="#182028"/><rect x="13" y="10" width="4" height="3" fill="#182028"/><rect x="11" y="11" width="2" height="1" fill="#182028"/><rect x="8" y="11" width="2" height="1" fill="#FFFFFF"/><rect x="14" y="11" width="2" height="1" fill="#FFFFFF"/><rect x="6" y="13" width="2" height="1" fill="#FF7B89"/><rect x="16" y="13" width="2" height="1" fill="#FF7B89"/><rect x="5" y="15" width="14" height="6" fill="#182028"/><rect x="6" y="15" width="12" height="5" fill="#2050E8"/><rect x="10" y="16" width="4" height="4" fill="#FFFFFF"/><rect x="11" y="17" width="2" height="2" fill="#E52521"/><rect x="18" y="15" width="4" height="5" fill="#182028"/><rect x="19" y="16" width="2" height="3" fill="#FFFFFF"/><rect x="19" y="17" width="2" height="1" fill="#FF9900"/>',
  '<rect x="6" y="21" width="12" height="2" fill="#182028" opacity="0.35"/><rect x="5" y="3" width="4" height="4" fill="#182028"/><rect x="15" y="3" width="4" height="4" fill="#182028"/><rect x="6" y="4" width="2" height="3" fill="#E68A2E"/><rect x="16" y="4" width="2" height="3" fill="#E68A2E"/><rect x="4" y="6" width="16" height="9" fill="#182028"/><rect x="5" y="7" width="14" height="7" fill="#E68A2E"/><rect x="5" y="11" width="14" height="3" fill="#FFF3D6"/><rect x="8" y="10" width="8" height="4" fill="#FFF3D6"/><rect x="7" y="8" width="2" height="1" fill="#FFF3D6"/><rect x="15" y="8" width="2" height="1" fill="#FFF3D6"/><rect x="7" y="10" width="2" height="2" fill="#182028"/><rect x="15" y="10" width="2" height="2" fill="#182028"/><rect x="11" y="11" width="2" height="1" fill="#182028"/><rect x="6" y="12" width="2" height="1" fill="#FF7B89"/><rect x="16" y="12" width="2" height="1" fill="#FF7B89"/><rect x="5" y="15" width="14" height="6" fill="#182028"/><rect x="6" y="15" width="12" height="5" fill="#2050E8"/><rect x="9" y="15" width="1" height="3" fill="#E52521"/><rect x="14" y="15" width="1" height="3" fill="#E52521"/><rect x="10" y="17" width="4" height="3" fill="#FFFFFF"/>',
  '<rect x="6" y="21" width="12" height="2" fill="#182028" opacity="0.35"/><rect x="5" y="3" width="4" height="4" fill="#182028"/><rect x="15" y="3" width="4" height="4" fill="#182028"/><rect x="6" y="4" width="2" height="2" fill="#FF7B89"/><rect x="16" y="4" width="2" height="2" fill="#FF7B89"/><rect x="4" y="6" width="16" height="9" fill="#182028"/><rect x="5" y="7" width="14" height="7" fill="#4B5775"/><rect x="4" y="9" width="16" height="4" fill="#182028"/><rect x="5" y="10" width="14" height="2" fill="#2EEBFF"/><rect x="7" y="10" width="2" height="1" fill="#182028"/><rect x="15" y="10" width="2" height="1" fill="#182028"/><rect x="10" y="13" width="4" height="1" fill="#FFFFFF"/><rect x="5" y="15" width="14" height="6" fill="#182028"/><rect x="6" y="15" width="12" height="5" fill="#323A52"/><rect x="8" y="15" width="8" height="1" fill="#E52521"/><rect x="11" y="16" width="2" height="2" fill="#FFE64D"/>',
  '<rect x="5" y="21" width="14" height="2" fill="#182028" opacity="0.35"/><rect x="10" y="2" width="2" height="3" fill="#88EEFF"/><rect x="8" y="2" width="2" height="1" fill="#FFFFFF"/><rect x="12" y="2" width="2" height="1" fill="#FFFFFF"/><rect x="6" y="5" width="10" height="2" fill="#182028"/><rect x="4" y="7" width="14" height="10" fill="#182028"/><rect x="5" y="17" width="12" height="4" fill="#182028"/><rect x="18" y="10" width="4" height="6" fill="#182028"/><rect x="19" y="8" width="4" height="4" fill="#182028"/><rect x="18" y="11" width="3" height="4" fill="#2B7BFF"/><rect x="20" y="9" width="2" height="3" fill="#5CA2FF"/><rect x="6" y="6" width="10" height="10" fill="#2B7BFF"/><rect x="5" y="8" width="12" height="8" fill="#2B7BFF"/><rect x="7" y="7" width="7" height="2" fill="#6BB2FF"/><rect x="5" y="15" width="11" height="5" fill="#FFFDF5"/><rect x="7" y="16" width="1" height="3" fill="#B8D4FF"/><rect x="10" y="16" width="1" height="3" fill="#B8D4FF"/><rect x="13" y="16" width="1" height="3" fill="#B8D4FF"/><rect x="6" y="11" width="2" height="2" fill="#182028"/><rect x="6" y="11" width="1" height="1" fill="#FFFFFF"/><rect x="12" y="11" width="2" height="2" fill="#182028"/><rect x="12" y="11" width="1" height="1" fill="#FFFFFF"/><rect x="5" y="13" width="2" height="1" fill="#FF7B89"/><rect x="14" y="13" width="2" height="1" fill="#FF7B89"/><rect x="9" y="13" width="2" height="1" fill="#182028"/>',
  '<rect x="6" y="21" width="12" height="2" fill="#182028" opacity="0.35"/><rect x="6" y="2" width="12" height="2" fill="#182028"/><rect x="4" y="4" width="16" height="12" fill="#182028"/><rect x="3" y="12" width="18" height="5" fill="#182028"/><rect x="6" y="3" width="12" height="4" fill="#F7EFC6"/><rect x="5" y="5" width="14" height="10" fill="#F7EFC6"/><rect x="4" y="13" width="16" height="3" fill="#E6D69C"/><rect x="8" y="4" width="6" height="1" fill="#FFFFFF"/><rect x="7" y="7" width="10" height="7" fill="#FFE6D4"/><rect x="7" y="7" width="4" height="2" fill="#F7EFC6"/><rect x="14" y="7" width="3" height="1" fill="#F7EFC6"/><rect x="8" y="10" width="2" height="2" fill="#2B5B84"/><rect x="8" y="11" width="2" height="1" fill="#6EC6FF"/><rect x="14" y="10" width="2" height="2" fill="#2B5B84"/><rect x="14" y="11" width="2" height="1" fill="#6EC6FF"/><rect x="7" y="12" width="2" height="1" fill="#FF8DA1"/><rect x="15" y="12" width="2" height="1" fill="#FF8DA1"/><rect x="11" y="12" width="2" height="1" fill="#D97A7A"/><rect x="5" y="15" width="14" height="6" fill="#182028"/><rect x="6" y="15" width="12" height="5" fill="#252B33"/><rect x="9" y="15" width="6" height="4" fill="#FFFFFF"/><rect x="11" y="15" width="2" height="5" fill="#116B3E"/><rect x="11" y="17" width="2" height="1" fill="#D8DEE9"/><rect x="7" y="17" width="2" height="2" fill="#116B3E"/>',
  '<rect x="6" y="21" width="12" height="2" fill="#182028" opacity="0.35"/><rect x="1" y="5" width="4" height="14" fill="#182028"/><rect x="19" y="5" width="4" height="14" fill="#182028"/><rect x="2" y="6" width="2" height="12" fill="#2EEBFF"/><rect x="20" y="6" width="2" height="12" fill="#2EEBFF"/><rect x="4" y="5" width="2" height="2" fill="#FF3D7F"/><rect x="18" y="5" width="2" height="2" fill="#FF3D7F"/><rect x="6" y="3" width="12" height="12" fill="#182028"/><rect x="7" y="4" width="10" height="5" fill="#2EEBFF"/><rect x="8" y="5" width="6" height="1" fill="#B8FBFF"/><rect x="7" y="8" width="10" height="6" fill="#FFE6D4"/><rect x="8" y="10" width="2" height="2" fill="#182028"/><rect x="8" y="11" width="1" height="1" fill="#2EEBFF"/><rect x="14" y="10" width="2" height="2" fill="#182028"/><rect x="14" y="11" width="1" height="1" fill="#2EEBFF"/><rect x="7" y="12" width="1" height="1" fill="#FF7B89"/><rect x="16" y="12" width="1" height="1" fill="#FF7B89"/><rect x="6" y="15" width="12" height="6" fill="#182028"/><rect x="7" y="15" width="10" height="5" fill="#2D3342"/><rect x="10" y="15" width="4" height="4" fill="#FFFFFF"/><rect x="11" y="16" width="2" height="4" fill="#2EEBFF"/>',
]

const MOOD_ICONS = [
  `<circle cx="7" cy="7" r="3.5" fill="#FFE64D"/><path d="M7 1V2.5M7 11.5V13M1 7H2.5M11.5 7H13" stroke="#FFE64D" stroke-width="1.6" stroke-linecap="round"/>`,
  `<rect x="2" y="5" width="7.5" height="6.5" rx="1.5" fill="#FFE64D"/><path d="M9.5 6.5H11C11.8 6.5 12.3 7 12.3 7.8C12.3 8.6 11.8 9.2 11 9.2H9.5" fill="none" stroke="#FFE64D" stroke-width="1.5"/>`,
  `<polygon points="8,1 3,8 6.8,8 5.8,13 11,6 7.2,6" fill="#FFE64D"/>`,
  `<path d="M2.5 8.5V7A4.5 4.5 0 0 1 11.5 7V8.5" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/><rect x="1.5" y="7.5" width="2.8" height="4.5" rx="1" fill="#FFE64D"/><rect x="9.7" y="7.5" width="2.8" height="4.5" rx="1" fill="#FFE64D"/>`,
  `<polygon points="7,1 8.8,5.2 13.2,5.6 9.8,8.5 10.9,13 7,10.6 3.1,13 4.2,8.5 0.8,5.6 5.2,5.2" fill="#FFE64D"/>`,
  `<path d="M3.5 10.5H10.5A2.5 2.5 0 0 0 10.7 5.5A3.4 3.4 0 0 0 4.3 4.6A2.6 2.6 0 0 0 3.5 10.5Z" fill="#FFFFFF"/>`,
]

const SUB_THEMES = {
  mint:     { wk:{ headBg:'#E3ECE8', headBd:'#B9CEC5', ink:'#14241E', muted:'#48665B', paper:'#F4F9F6', rule:'#D8E8E1', active:'#DFF5EC', spot:'#0F9F6E', barOff:'#C5D9D1', keyBg:'#D8EEE4', bracket:'#A9C2B8' }, stu:{ qrBg:'#3CD69A', qrInk:'#0E1C16', qrSub:'#14402E', badgeBg:'#FFE247', badgeInk:'#141414', dotOn:'#141414', dotOff:'#FFFFFF', paper:'#E0FFF4', grid:'rgba(11,138,92,0.16)', tape:'#3CD69A', note:'#FFE247', pillBg:'#0B8A5C', hl:'#FFE247', spot:'#0B8A5C', chk:'#7DF5C6', muted:'#1F4D3D' } },
  lavender: { wk:{ headBg:'#EAE6F5', headBd:'#C7BFE3', ink:'#1D182E', muted:'#594F7A', paper:'#F7F5FC', rule:'#E2DCF2', active:'#ECE6FF', spot:'#6D4EE0', barOff:'#D2CBE6', keyBg:'#E4DCFA', bracket:'#BCB2D9' }, stu:{ qrBg:'#6C80F2', qrInk:'#FFFFFF', qrSub:'#E2E7FF', badgeBg:'#FFE44D', badgeInk:'#141414', dotOn:'#FFE44D', dotOff:'#FFFFFF', paper:'#F4F6FF', grid:'rgba(108,128,242,0.18)', tape:'#6C80F2', note:'#FFE44D', pillBg:'#6C80F2', hl:'#FFE44D', spot:'#5B6EE8', chk:'#FFFFFF', muted:'#4E5680' } },
  cream:    { wk:{ headBg:'#E6EFF7', headBd:'#BFD1E3', ink:'#16202E', muted:'#4E627A', paper:'#F2F9FF', rule:'#D9E6F2', active:'#FFF5C4', spot:'#D99B00', barOff:'#C8D8E8', keyBg:'#FFE875', bracket:'#AFC3D6' }, stu:{ qrBg:'#FFF7DF', qrInk:'#141414', qrSub:'#544B38', badgeBg:'#E8432A', badgeInk:'#FFFFFF', dotOn:'#E8432A', dotOff:'#FFD84D', paper:'#FFF7DF', grid:'rgba(180,156,105,0.22)', tape:'#FFD84D', note:'#FFD84D', pillBg:'#E8432A', hl:'#FFE36E', spot:'#E8432A', chk:'#FFE36E', muted:'#544B38' } },
  terra:    { wk:{ headBg:'#EAE3D6', headBd:'#CFC5B4', ink:'#241C16', muted:'#69594C', paper:'#F7F3EA', rule:'#E5DDD0', active:'#F6E4D8', spot:'#C85A28', barOff:'#D6CCBC', keyBg:'#F0D8C8', bracket:'#BFB29E' }, stu:{ qrBg:'#FFE866', qrInk:'#141414', qrSub:'#4D3D08', badgeBg:'#D92B14', badgeInk:'#FFFFFF', dotOn:'#D92B14', dotOff:'#FFFFFF', paper:'#FFF2B2', grid:'rgba(180,130,30,0.2)', tape:'#FF7D5C', note:'#FF7D5C', pillBg:'#D92B14', hl:'#FFE24D', spot:'#D92B14', chk:'#FFE24D', muted:'#5C480A' } },
  sky:      { wk:{ headBg:'#E3F2FF', headBd:'#B5D7F7', ink:'#162436', muted:'#476A8F', paper:'#F6FBFF', rule:'#DAE9F7', active:'#FFF2CC', spot:'#E53935', barOff:'#C4DEF7', keyBg:'#FFE285', bracket:'#A4C8EB' }, stu:{ qrBg:'#7EC8FF', qrInk:'#0B1726', qrSub:'#1B3A5E', badgeBg:'#FFE44D', badgeInk:'#0B1726', dotOn:'#0B1726', dotOff:'#FFFFFF', paper:'#EDF8FF', grid:'rgba(56,152,236,0.18)', tape:'#7EC8FF', note:'#FFE44D', pillBg:'#0B1726', hl:'#BAE3FF', spot:'#0284C7', chk:'#7EC8FF', muted:'#1B3A5E' } },
  amber:    { wk:{ headBg:'#F7EFD9', headBd:'#D9C89A', ink:'#241B05', muted:'#6B5212', paper:'#FCF8ED', rule:'#EDE2C4', active:'#FFEBB3', spot:'#D97706', barOff:'#DFCFA4', keyBg:'#FFE28A', bracket:'#D1BC86' }, stu:{ qrBg:'#FFB81C', qrInk:'#14120C', qrSub:'#4A3604', badgeBg:'#14120C', badgeInk:'#FFFFFF', dotOn:'#14120C', dotOff:'#FFFFFF', paper:'#FFF7E0', grid:'rgba(196,134,12,0.18)', tape:'#FFB81C', note:'#FFB81C', pillBg:'#14120C', hl:'#FFD359', spot:'#D97706', chk:'#FFB81C', muted:'#594208' } },
  crt:      { wk:{ headBg:'#E2F5E8', headBd:'#B2DBBF', ink:'#0D2615', muted:'#3A6B49', paper:'#F4FBF6', rule:'#D5ECD9', active:'#DEF7E5', spot:'#15803D', barOff:'#BEE3C9', keyBg:'#D1F2DC', bracket:'#9EC9AC' }, stu:{ qrBg:'#3CD69A', qrInk:'#0E1C16', qrSub:'#14402E', badgeBg:'#FFE247', badgeInk:'#141414', dotOn:'#141414', dotOff:'#FFFFFF', paper:'#E0FFF4', grid:'rgba(11,138,92,0.16)', tape:'#3CD69A', note:'#FFE247', pillBg:'#0B8A5C', hl:'#FFE247', spot:'#0B8A5C', chk:'#7DF5C6', muted:'#1F4D3D' } },
}

function deriveSubTheme(style, pal) {
  if (style === 0) return [SUB_THEMES.mint, SUB_THEMES.lavender, SUB_THEMES.cream, SUB_THEMES.terra][pal] || SUB_THEMES.mint
  if (style === 1) return [SUB_THEMES.cream, SUB_THEMES.terra, SUB_THEMES.mint][pal] || SUB_THEMES.cream
  if (style === 2) return [SUB_THEMES.lavender, SUB_THEMES.mint, SUB_THEMES.amber, SUB_THEMES.sky][pal] || SUB_THEMES.lavender
  if (style === 3) return SUB_THEMES.sky
  return pal === 1 ? SUB_THEMES.amber : SUB_THEMES.crt
}

const QR_ICON_BG = ['#1368B8', '#07C160', '#FF2442', '#E84B2A', '#1E2430', '#0F9F6E']
function qrIconHtml(chId, sz = 20) {
  const s = Math.max(12, sz)
  const sm = Math.max(11, Math.round(sz * 0.9))
  if (chId === 0) return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" aria-hidden="true"><path d="M12 3.5C7.1 3.5 3.2 7 3.2 11.4c0 2.3 1.1 4.4 2.9 5.8L5.2 20.5l3.6-1.5c1 .3 2.1.5 3.2.5 4.9 0 8.8-3.5 8.8-7.9S16.9 3.5 12 3.5Z" fill="#FFFFFF"/><circle cx="12" cy="8.1" r="1.45" fill="#1368B8"/><circle cx="8.6" cy="10.4" r="1.45" fill="#1368B8"/><circle cx="15.4" cy="10.4" r="1.45" fill="#1368B8"/><circle cx="9.9" cy="14.2" r="1.45" fill="#1368B8"/><circle cx="14.1" cy="14.2" r="1.45" fill="#1368B8"/></svg>`
  if (chId === 1) return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" aria-hidden="true"><path d="M9.6 4.5C5.9 4.5 3 7 3 10.1c0 1.8 1 3.4 2.5 4.4l-.6 2.1 2.2-1.1c.8.2 1.6.4 2.5.4.3 0 .6 0 .9-.1-.2-.5-.3-1.1-.3-1.7 0-2.9 2.6-5.2 5.9-5.2.3 0 .6 0 .9.1C16.3 6.4 13.3 4.5 9.6 4.5Z" fill="#FFFFFF"/><circle cx="7.4" cy="8.8" r="1" fill="#07C160"/><circle cx="11.6" cy="8.8" r="1" fill="#07C160"/><path d="M15.8 10.2c-3 0-5.4 2-5.4 4.5s2.4 4.5 5.4 4.5c.7 0 1.4-.1 2-.3l1.8.9-.5-1.7c1.3-.8 2.1-2 2.1-3.4 0-2.5-2.4-4.5-5.4-4.5Z" fill="#FFFFFF"/><circle cx="14" cy="13.8" r="0.85" fill="#07C160"/><circle cx="17.5" cy="13.8" r="0.85" fill="#07C160"/></svg>`
  if (chId === 2) {
    const box = sz >= 18 ? 30 : 22
    return `<svg viewBox="0 0 30 30" width="${box}" height="${box}" aria-hidden="true"><text x="15" y="18.8" text-anchor="middle" fill="#FFFFFF" font-family="'PingFang SC','Hiragino Sans GB','Noto Sans SC',sans-serif" font-size="8.6" font-weight="900" letter-spacing="-0.4">小红书</text></svg>`
  }
  if (chId === 3) return `<svg viewBox="0 0 24 24" width="${sm}" height="${sm}" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="3.8" ry="8.5"/><path d="M4 9.2h16M4 14.8h16"/></svg>`
  if (chId === 4) return `<svg viewBox="0 0 24 24" width="${sm}" height="${sm}" fill="none" aria-hidden="true"><rect x="3.5" y="3.5" width="7.5" height="9.5" rx="2" fill="#FFFFFF"/><rect x="13" y="3.5" width="7.5" height="6" rx="2" fill="#FFFFFF" opacity="0.72"/><rect x="3.5" y="15" width="7.5" height="5.5" rx="2" fill="#FFFFFF" opacity="0.72"/><rect x="13" y="11.5" width="7.5" height="9" rx="2" fill="#FFFFFF"/></svg>`
  return `<svg viewBox="0 0 24 24" width="${sm}" height="${sm}" fill="none" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4.2 4.2 0 0 0 6 0l2.4-2.4a4.2 4.2 0 0 0-6-6L11 7"/><path d="M14 10a4.2 4.2 0 0 0-6 0L5.6 12.4a4.2 4.2 0 0 0 6 6L13 17"/></svg>`
}

function renderQrSvg(url, rounded, spot, chId) {
  const qr = QR.encode(url)
  if (!qr) return `<div data-allow-hex style="font-size:12px;color:#E8432A;text-align:center;padding-top:60px">链接过长</div>`
  const sz = qr.size
  const sc = Math.floor(150 / sz)
  const pad = Math.floor((150 - sz * sc) / 2)
  const inF = (x, y) => (x < 7 && y < 7) || (x >= sz - 7 && y < 7) || (x < 7 && y >= sz - 7)
  const lo = Math.floor(sz / 2) - 2, hi = Math.floor(sz / 2) + 2
  const eye = (ex, ey) => {
    const o = 7 * sc, i1 = 5 * sc, c = 3 * sc
    const ro = rounded ? 6 : 0, ri = rounded ? 3 : 0
    return `<rect x="${ex}" y="${ey}" width="${o}" height="${o}" rx="${ro}" fill="#000"/><rect x="${ex+sc}" y="${ey+sc}" width="${i1}" height="${i1}" rx="${ri}" fill="#FFF"/><rect x="${ex+2*sc}" y="${ey+2*sc}" width="${c}" height="${c}" rx="${ri}" fill="#000"/>`
  }
  let rects = eye(pad, pad) + eye(pad + (sz - 7) * sc, pad) + eye(pad, pad + (sz - 7) * sc)
  const dr = rounded && sc >= 6 ? 1 : 0
  for (let y = 0; y < sz; y++) {
    for (let x = 0; x < sz; x++) {
      if (!qr.modules[y * sz + x] || inF(x, y)) continue
      if (rounded && x >= lo && x <= hi && y >= lo && y <= hi) continue
      rects += `<rect x="${pad + x * sc}" y="${pad + y * sc}" width="${sc}" height="${sc}" rx="${dr}" fill="#000"/>`
    }
  }
  const midBg = QR_ICON_BG[chId] || spot
  const mid = rounded ? `<div data-allow-hex style="position:absolute;left:61px;top:61px;width:28px;height:28px;background:#FFF;border-radius:5px;display:flex;align-items:center;justify-content:center"><div style="width:22px;height:22px;border-radius:4px;background:${midBg};display:flex;align-items:center;justify-content:center;overflow:hidden">${qrIconHtml(chId, 16)}</div></div>` : ''
  return `<div data-allow-hex style="width:150px;height:150px;position:relative;background:#FFF"><svg viewBox="0 0 150 150" width="150" height="150" shape-rendering="crispEdges" style="display:block"><rect width="150" height="150" fill="#FFF"/>${rects}</svg>${mid}</div>`
}

const pixelPhotoCache = { key: '', url: '', loading: '' }
function ensurePixelPhoto(srcUrl) {
  if (!srcUrl) return ''
  if (pixelPhotoCache.key === srcUrl && pixelPhotoCache.url) return pixelPhotoCache.url
  if (pixelPhotoCache.loading !== srcUrl) {
    pixelPhotoCache.loading = srcUrl
    const img = new Image()
    img.onload = () => {
      try {
        const c1 = document.createElement('canvas')
        c1.width = 144; c1.height = 144
        const ctx1 = c1.getContext('2d')
        ctx1.clearRect(0, 0, 144, 144)
        ctx1.drawImage(img, 0, 0, 144, 144)
        const d = ctx1.getImageData(0, 0, 144, 144).data
        const c2 = document.createElement('canvas')
        c2.width = 24; c2.height = 24
        const ctx2 = c2.getContext('2d')
        const out = ctx2.createImageData(24, 24)
        const quant5 = (v) => Math.min(255, Math.round(v / 64) * 64)
        for (let by = 0; by < 24; by++) {
          for (let bx = 0; bx < 24; bx++) {
            let aSum = 0, rSum = 0, gSum = 0, bSum = 0, fg = 0
            for (let dy = 0; dy < 6; dy++) {
              const sy = by * 6 + dy
              for (let dx = 0; dx < 6; dx++) {
                const sx = bx * 6 + dx
                const si = (sy * 144 + sx) * 4
                const a = d[si + 3]
                aSum += a
                if (a >= 64) {
                  rSum += d[si]
                  gSum += d[si + 1]
                  bSum += d[si + 2]
                  fg++
                }
              }
            }
            const di = (by * 24 + bx) * 4
            if (aSum / 36 >= 128 && fg > 0) {
              out.data[di] = quant5(rSum / fg)
              out.data[di + 1] = quant5(gSum / fg)
              out.data[di + 2] = quant5(bSum / fg)
              out.data[di + 3] = 255
            }
          }
        }
        ctx2.putImageData(out, 0, 0)
        pixelPhotoCache.key = srcUrl
        pixelPhotoCache.url = c2.toDataURL('image/png')
        pixelPhotoCache.loading = ''
        renderScreen()
        if (state.avTab === 'upload' && state.profile.style === 3) {
          const prev = $('uploadPrevImg')
          if (prev) {
            prev.src = pixelPhotoCache.url
            prev.style.imageRendering = 'pixelated'
          }
        }
      } catch (err) {
        console.warn('像素头像缩略图生成失败', err)
        pixelPhotoCache.loading = ''
      }
    }
    img.onerror = () => { pixelPhotoCache.loading = '' }
    img.src = srcUrl
  }
  return ''
}

function statusKind() {
  const s = state.profile.statuses[state.profile.status] || ''
  if (s.includes('下班') || s.includes('休')) return 5
  if (s.includes('专') || s.includes('勿') || s.includes('课')) return 4
  if (s.includes('会')) return 3
  if (s.includes('摸')) return 2
  if (s.includes('聊') || s.includes('答')) return 1
  if (s.includes('在')) return 0
  return state.profile.status % 6
}

function renderScreen() {
  const p = state.profile
  const st = state.meta.styles[p.style]
  const pal = st.palettes[p.palette_idx] || st.palettes[0]
  const sub = deriveSubTheme(p.style, p.palette_idx)
  const scr = $('screen')
  if (!scr) return

  if (state.tab === 'badge') {
    const src = avatarSrc()
    const sk = statusKind()
    const stText = p.statuses[p.status] || '在线'

    if (p.style === 0) {
      const leds = ['#2EE86C', '#00D8F5', '#FFB800', '#FF453A', '#FF2D55', '#4F5754']
      const codes = ['ON', 'CHAT', 'AFK', 'MTG', 'DND', 'OFF']
      const chars = [...stText]
      const stHtml = chars.length === 4
        ? `<span>${esc(chars.slice(0,2).join(''))}</span><span>${esc(chars.slice(2).join(''))}</span>`
        : (chars.length === 2 ? `<span>${esc(chars[0])} ${esc(chars[1])}</span>` : `<span>${esc(stText)}</span>`)
      const nameFs = cols(p.name) > 6 ? 24 : 32
      scr.innerHTML = `<div style="width:240px;height:320px;background:${pal.bg};color:${pal.ink};padding:16px 16px 17px;display:flex;flex-direction:column;justify-content:space-between">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:0 4px">
          <span style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:${pal.muted}">@${esc(p.handle)}</span>
          ${p.mbti ? `<span style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:${pal.bg};background:${pal.ink};padding:1px 6px;border-radius:3px">${esc(p.mbti)}</span>` : ''}
        </div>
        <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px">
          <div style="width:100%;display:flex;align-items:center;justify-content:space-between;padding:0 2px">
            <span style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:${pal.muted}">VIBE // KEY</span>
            <span style="font-size:14px;font-weight:600;color:${pal.muted}">${esc(p.title)}</span>
          </div>
          <div style="width:208px;background:${pal.caseBg};border:2px solid ${pal.caseBorder};border-radius:15px;padding:6px;box-shadow:inset 0 2px 0 rgba(255,255,255,0.85),0 4px 0 ${pal.caseShadow}">
            <div style="background:${pal.wellBg};border-radius:10px;padding:3px;display:flex;gap:3px">
              <div style="width:92px;height:96px;position:relative;flex-shrink:0">
                <svg viewBox="0 0 92 96" width="92" height="96" style="position:absolute;inset:0">
                  <defs><clipPath id="adm-kc-l"><rect x="2" y="3" width="88" height="91" rx="8"/></clipPath></defs>
                  <rect x="0" y="1" width="92" height="95" rx="10" fill="${pal.keyLine}"/>
                  <g clip-path="url(#adm-kc-l)">
                    <rect x="2" y="3" width="88" height="91" fill="${pal.aBot}"/>
                    <polygon points="2,3 90,3 82,9 10,9" fill="#FFFFFF"/>
                    <polygon points="2,3 10,9 10,76 2,94" fill="${pal.aLeft}"/>
                    <polygon points="90,3 82,9 82,76 90,94" fill="${pal.aRight}"/>
                  </g>
                  <rect x="9" y="8" width="74" height="69" rx="9" fill="#FFFFFF" stroke="${pal.aStroke}" stroke-width="1.5"/>
                  <line x1="18" y1="11" x2="74" y2="11" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>
                </svg>
                <div style="position:absolute;left:12px;top:10px;width:68px;height:65px;border-radius:7px;overflow:hidden;display:flex;align-items:flex-end;justify-content:center">
                  <img src="${src}" style="width:63px;height:63px;object-fit:contain;display:block">
                </div>
              </div>
              <div style="width:92px;height:96px;position:relative;flex-shrink:0">
                <svg viewBox="0 0 92 96" width="92" height="96" style="position:absolute;inset:0">
                  <defs><clipPath id="adm-kc-r"><rect x="2" y="3" width="88" height="91" rx="8"/></clipPath></defs>
                  <rect x="0" y="1" width="92" height="95" rx="10" fill="${pal.keyLine}"/>
                  <g clip-path="url(#adm-kc-r)">
                    <rect x="2" y="3" width="88" height="91" fill="${pal.mBot}"/>
                    <polygon points="2,3 90,3 82,9 10,9" fill="${pal.mHi}"/>
                    <polygon points="2,3 10,9 10,76 2,94" fill="${pal.mLeft}"/>
                    <polygon points="90,3 82,9 82,76 90,94" fill="${pal.mRight}"/>
                  </g>
                  <rect x="9" y="8" width="74" height="69" rx="9" fill="${pal.mTop}" stroke="${pal.mHi}" stroke-width="1.5"/>
                  <rect x="15" y="13" width="28" height="8" rx="4" fill="#181D20"/>
                  <rect x="17.5" y="15" width="23" height="4" rx="2" fill="${leds[sk]}"/>
                </svg>
                <div style="position:absolute;left:9px;top:8px;width:74px;height:69px;padding:17px 3px 5px;display:flex;flex-direction:column;align-items:center;justify-content:space-between">
                  <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:18px;font-weight:600;line-height:20px;color:${pal.mInk}">${stHtml}</div>
                  <div style="width:100%;display:flex;justify-content:flex-end;padding-right:4px"><span style="font-family:Menlo,monospace;font-size:11px;font-weight:700;line-height:11px;color:${pal.mSub}">${codes[sk]}</span></div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div style="border-top:2px solid ${pal.ink};padding-top:9px;display:flex;flex-direction:column;gap:4px">
          <div style="display:flex;align-items:baseline;justify-content:space-between;gap:6px">
            <span style="font-size:${nameFs}px;font-weight:600;line-height:32px;letter-spacing:-0.5px">${esc(p.name)}</span>
            ${p.emp_id ? `<span style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:${pal.muted}">NO.${esc(p.emp_id)}</span>` : ''}
          </div>
          ${p.tagline ? `<span style="font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.tagline)}</span>` : ''}
        </div>
      </div>`
      return
    }

    if (p.style === 1) {
      const mood = state.meta.moods[p.mood_idx] || state.meta.moods[0]
      const nameFs = cols(p.name) > 6 ? 24 : 32
      scr.innerHTML = `<div data-allow-hex style="width:240px;height:320px;background:${pal.bg};color:#141414;padding:16px 18px 17px;display:flex;flex-direction:column;justify-content:space-between">
        <div style="display:flex;justify-content:space-between;font-family:Menlo,monospace;font-size:11px;font-weight:700">
          <span style="color:${pal.spot}">@${esc(p.handle)}</span>
          <span style="color:${pal.muted}">MOOD // DAY</span>
        </div>
        <div style="flex:1;display:flex;align-items:center;justify-content:center;position:relative;margin:2px 0">
          <div data-allow-hex style="width:138px;height:150px;background:#FFF;border:2px solid #141414;border-radius:12px;padding:7px 7px 14px;box-shadow:4px 4px 0 #141414;transform:rotate(-2.5deg) translate(-5px,4px);display:flex">
            <div data-allow-hex style="flex:1;border-radius:7px;background:${pal.photoBg};border:1.5px solid #141414;overflow:hidden;display:flex;align-items:flex-end;justify-content:center">
              <img src="${src}" style="width:118px;height:118px;object-fit:contain">
            </div>
          </div>
          <div data-allow-hex style="position:absolute;right:-4px;top:8px;transform:rotate(5deg);background:${mood.bg};color:${mood.ink};border:2px solid #141414;border-radius:8px;padding:3px 7px;display:flex;align-items:center;gap:4px;box-shadow:2px 3px 0 #141414">
            <svg viewBox="0 0 14 14" width="14" height="14">${MOOD_ICONS[p.mood_idx] || MOOD_ICONS[0]}</svg>
            <span style="font-size:14px;font-weight:600;white-space:nowrap">${esc(mood.text)}</span>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;align-items:center;gap:4px">
          <div style="display:flex;align-items:center;gap:7px">
            <span style="font-size:${nameFs}px;font-weight:600;line-height:32px">${esc(p.name)}</span>
            ${p.mbti ? `<span data-allow-hex style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:#FFF;background:${pal.spot};padding:2px 6px;border-radius:4px">${esc(p.mbti)}</span>` : ''}
          </div>
          ${p.tagline ? `<div style="font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">${esc(p.tagline)}</div>` : ''}
          ${p.title ? `<div style="font-size:14px;font-weight:600;color:${pal.muted}">${esc(p.title)}</div>` : ''}
        </div>
      </div>`
      return
    }

    if (p.style === 2) {
      const up = (p.handle || 'PASSPORT').toUpperCase()
      const spFs = up.length <= 6 ? 56 : (up.length <= 8 ? 42 : 34)
      const nameFs = cols(p.name) > 6 ? 24 : 32
      scr.innerHTML = `<div style="width:240px;height:320px;background:${pal.bg};color:${pal.ink};padding:16px 14px 17px 10px;display:flex">
        <div style="width:66px;border-right:2px solid ${pal.rule};display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0">
          <span style="transform:rotate(90deg);font-size:${spFs}px;font-weight:900;letter-spacing:-2px;color:${pal.spine};white-space:nowrap">${esc(up)}</span>
        </div>
        <div style="flex:1;padding-left:12px;display:flex;flex-direction:column;justify-content:space-between;min-width:0">
          <div style="display:flex;justify-content:space-between;align-items:center;padding-right:4px;font-family:Menlo,monospace;font-size:11px;font-weight:700">
            <span style="color:${pal.muted}">${esc(p.pass_tag || 'CREATOR PASS')}</span>
            ${p.emp_id ? `<span style="color:${pal.muted}">#${esc(p.emp_id)}</span>` : `<svg viewBox="0 0 12 12" width="12" height="12"><path d="M6 1V11M1 6H11" stroke="${pal.spine}" stroke-width="2"/></svg>`}
          </div>
          <div style="display:flex;justify-content:flex-start;margin:4px 0 2px">
            <div data-allow-hex style="width:120px;height:120px;border-radius:50%;background:${pal.avatarBg || '#FFF8E0'};border:2.5px solid ${pal.ink};overflow:hidden;display:flex;align-items:flex-end;justify-content:center">
              <img src="${src}" style="width:108px;height:108px;object-fit:contain">
            </div>
          </div>
          <div style="border-top:2px solid ${pal.rule};padding-top:8px;display:flex;flex-direction:column;gap:4px">
            <div style="display:flex;align-items:baseline;justify-content:space-between;gap:4px">
              <span style="font-size:${nameFs}px;font-weight:600;line-height:32px">${esc(p.name)}</span>
              ${p.mbti ? `<span style="font-family:Menlo,monospace;font-size:11px;font-weight:700;padding:2px 5px;background:${pal.badgeBg};color:${pal.badgeInk}">${esc(p.mbti)}</span>` : ''}
            </div>
            ${p.title ? `<span style="font-size:14px;font-weight:600;color:${pal.muted}">${esc(p.title)}</span>` : ''}
            ${p.tagline ? `<div style="font-size:14px;font-weight:600;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.tagline)}</div>` : ''}
          </div>
        </div>
      </div>`
      return
    }

    if (p.style === 3) {
      const night = sk === 5
      const busy = sk === 3 || sk === 4
      const sc = night
        ? { sky:'#0C1438', hill:'#134A45', hillDot:'#0A2B29', brick:'#246E82', brickHi:'#52B2C9', deep:'#184A59', pipe:'#007A48', pipeHi:'#3CD68C', pipeDk:'#004A2B' }
        : { sky:'#5C94FC', hill:'#00A800', hillDot:'#006800', brick:'#C84C0C', brickHi:'#FC9838', deep:'#9E3808', pipe:'#00A800', pipeHi:'#80F850', pipeDk:'#006800' }
      const chars = [...stText].slice(0, 4)
      const leftBrick = chars.length <= 3
        ? `<svg viewBox="0 0 16 16" width="32" height="32" shape-rendering="crispEdges" style="flex-shrink:0;display:block"><rect x="0" y="0" width="16" height="16" fill="#182028"/><rect x="1" y="1" width="14" height="14" fill="${sc.brick}"/><rect x="1" y="1" width="14" height="2" fill="${sc.brickHi}"/><rect x="1" y="5" width="14" height="1" fill="#182028"/><rect x="1" y="10" width="14" height="1" fill="#182028"/><rect x="7" y="1" width="1" height="4" fill="#182028"/><rect x="4" y="6" width="1" height="4" fill="#182028"/><rect x="11" y="6" width="1" height="4" fill="#182028"/><rect x="7" y="11" width="1" height="4" fill="#182028"/></svg>`
        : ''
      const rivets = `<span data-allow-hex style="position:absolute;left:2px;top:2px;width:2px;height:2px;background:#7A3E08"></span><span data-allow-hex style="position:absolute;right:2px;top:2px;width:2px;height:2px;background:#7A3E08"></span><span data-allow-hex style="position:absolute;left:2px;bottom:2px;width:2px;height:2px;background:#7A3E08"></span><span data-allow-hex style="position:absolute;right:2px;bottom:2px;width:2px;height:2px;background:#7A3E08"></span>`
      const ITEM_SVGS = [
        `<rect x="3" y="0" width="6" height="1" fill="#182028"/><rect x="1" y="1" width="10" height="2" fill="#182028"/><rect x="0" y="3" width="12" height="4" fill="#182028"/><rect x="2" y="7" width="8" height="4" fill="#182028"/><rect x="3" y="11" width="6" height="1" fill="#182028"/><rect x="3" y="1" width="6" height="5" fill="#E52521"/><rect x="1" y="3" width="10" height="3" fill="#E52521"/><rect x="4" y="2" width="4" height="2" fill="#FFFFFF"/><rect x="1" y="4" width="2" height="2" fill="#FFFFFF"/><rect x="9" y="4" width="2" height="2" fill="#FFFFFF"/><rect x="3" y="7" width="6" height="4" fill="#FFE6C2"/><rect x="4" y="8" width="1" height="2" fill="#182028"/><rect x="7" y="8" width="1" height="2" fill="#182028"/>`,
        `<rect x="3" y="0" width="6" height="1" fill="#182028"/><rect x="1" y="1" width="10" height="2" fill="#182028"/><rect x="0" y="3" width="12" height="4" fill="#182028"/><rect x="2" y="7" width="8" height="4" fill="#182028"/><rect x="3" y="11" width="6" height="1" fill="#182028"/><rect x="3" y="1" width="6" height="5" fill="#00A800"/><rect x="1" y="3" width="10" height="3" fill="#00A800"/><rect x="4" y="2" width="4" height="2" fill="#FFFFFF"/><rect x="1" y="4" width="2" height="2" fill="#FFFFFF"/><rect x="9" y="4" width="2" height="2" fill="#FFFFFF"/><rect x="3" y="7" width="6" height="4" fill="#FFE6C2"/><rect x="4" y="8" width="1" height="2" fill="#182028"/><rect x="7" y="8" width="1" height="2" fill="#182028"/>`,
        `<rect x="4" y="2" width="6" height="2" fill="#7A3E08"/><rect x="8" y="4" width="2" height="2" fill="#7A3E08"/><rect x="6" y="6" width="3" height="2" fill="#7A3E08"/><rect x="6" y="9" width="2" height="2" fill="#7A3E08"/><rect x="3" y="1" width="6" height="2" fill="#FFFFFF"/><rect x="2" y="2" width="2" height="2" fill="#FFFFFF"/><rect x="7" y="2" width="2" height="3" fill="#FFFFFF"/><rect x="5" y="5" width="3" height="2" fill="#FFFFFF"/><rect x="5" y="8" width="2" height="2" fill="#FFFFFF"/>`,
        `<rect x="2" y="0" width="8" height="12" fill="#182028"/><rect x="3" y="1" width="6" height="10" fill="#E52521"/><rect x="5" y="2" width="2" height="5" fill="#FFFFFF"/><rect x="5" y="8" width="2" height="2" fill="#FFFFFF"/>`,
        `<rect x="2" y="0" width="8" height="7" fill="#182028"/><rect x="1" y="1" width="10" height="5" fill="#182028"/><rect x="2" y="1" width="8" height="5" fill="#E52521"/><rect x="3" y="2" width="6" height="3" fill="#FFFFFF"/><rect x="4" y="3" width="1" height="2" fill="#182028"/><rect x="7" y="3" width="1" height="2" fill="#182028"/><rect x="5" y="7" width="2" height="5" fill="#182028"/><rect x="5" y="7" width="2" height="4" fill="#00A800"/><rect x="2" y="8" width="3" height="3" fill="#00A800"/><rect x="7" y="8" width="3" height="3" fill="#00A800"/>`,
        `<rect x="8" y="0" width="3" height="3" fill="#182028"/><rect x="9" y="1" width="1" height="1" fill="#58D854"/><rect x="8" y="3" width="3" height="9" fill="#182028"/><rect x="9" y="3" width="1" height="8" fill="#FFFFFF"/><rect x="1" y="2" width="7" height="6" fill="#182028"/><rect x="2" y="3" width="6" height="4" fill="#E52521"/><rect x="1" y="4" width="2" height="2" fill="#E52521"/><rect x="4" y="4" width="2" height="2" fill="#FFFFFF"/>`,
      ]
      const charBricks = chars.map((c) => `<div data-allow-hex style="width:32px;height:32px;background:#FCDC5C;border:2px solid #182028;border-left:0;box-shadow:inset 2px 2px 0 #FFF4B8,inset -2px -2px 0 #E08B28;position:relative;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:600;line-height:20px;color:#182028;flex-shrink:0">${rivets}${esc(c)}</div>`).join('')
      const spSizes = [104, 88, 68, 88, 104, 68]
      const spSz = spSizes[sk % 6]
      const skyDecor = night
        ? `<svg viewBox="0 0 120 88" width="240" height="176" shape-rendering="crispEdges" style="position:absolute;left:0;top:0;pointer-events:none"><rect x="102" y="28" width="6" height="2" fill="#FFE666"/><rect x="100" y="30" width="4" height="2" fill="#FFE666"/><rect x="99" y="32" width="4" height="5" fill="#FFE666"/><rect x="100" y="37" width="4" height="2" fill="#FFE666"/><rect x="102" y="39" width="6" height="2" fill="#FFE666"/><rect x="12" y="32" width="2" height="2" fill="#FFFDF5"/><rect x="22" y="42" width="2" height="2" fill="#FFE666"/><rect x="9" y="52" width="2" height="2" fill="#9EE6FF"/><rect x="88" y="44" width="2" height="2" fill="#FFFDF5"/><rect x="34" y="76" width="2" height="2" fill="#88FF9E"/><rect x="84" y="78" width="2" height="2" fill="#FFE64D"/></svg>`
        : `<svg viewBox="0 0 120 60" width="240" height="120" shape-rendering="crispEdges" style="position:absolute;left:0;top:0;pointer-events:none"><rect x="5" y="38" width="18" height="6" fill="#FFFFFF"/><rect x="8" y="35" width="12" height="3" fill="#FFFFFF"/><rect x="6" y="43" width="16" height="1" fill="#BCE0FF"/><rect x="11" y="38" width="1" height="2" fill="#182028"/><rect x="15" y="38" width="1" height="2" fill="#182028"/><rect x="97" y="28" width="18" height="6" fill="#FFFFFF"/><rect x="100" y="25" width="12" height="3" fill="#FFFFFF"/><rect x="98" y="33" width="16" height="1" fill="#BCE0FF"/><rect x="103" y="28" width="1" height="2" fill="#182028"/><rect x="107" y="28" width="1" height="2" fill="#182028"/></svg>`
      const piranha = busy
        ? `<svg viewBox="0 0 16 22" width="32" height="44" shape-rendering="crispEdges" style="position:absolute;left:189px;top:84px;pointer-events:none;z-index:2"><rect x="3" y="0" width="2" height="1" fill="#182028"/><rect x="11" y="0" width="2" height="1" fill="#182028"/><rect x="2" y="1" width="4" height="1" fill="#182028"/><rect x="10" y="1" width="4" height="1" fill="#182028"/><rect x="1" y="2" width="6" height="2" fill="#182028"/><rect x="9" y="2" width="6" height="2" fill="#182028"/><rect x="1" y="4" width="14" height="6" fill="#182028"/><rect x="2" y="10" width="12" height="2" fill="#182028"/><rect x="4" y="12" width="8" height="1" fill="#182028"/><rect x="2" y="2" width="3" height="8" fill="#E52521"/><rect x="11" y="2" width="3" height="8" fill="#E52521"/><rect x="4" y="6" width="8" height="5" fill="#E52521"/><rect x="5" y="11" width="6" height="1" fill="#E52521"/><rect x="4" y="1" width="1" height="2" fill="#FFFFFF"/><rect x="5" y="2" width="1" height="3" fill="#FFFFFF"/><rect x="6" y="4" width="1" height="2" fill="#FFFFFF"/><rect x="11" y="1" width="1" height="2" fill="#FFFFFF"/><rect x="10" y="2" width="1" height="3" fill="#FFFFFF"/><rect x="9" y="4" width="1" height="2" fill="#FFFFFF"/><rect x="7" y="5" width="2" height="2" fill="#FFFFFF"/><rect x="6" y="2" width="1" height="2" fill="#182028"/><rect x="9" y="2" width="1" height="2" fill="#182028"/><rect x="7" y="3" width="2" height="2" fill="#182028"/><rect x="3" y="5" width="2" height="2" fill="#FFFFFF"/><rect x="11" y="5" width="2" height="2" fill="#FFFFFF"/><rect x="7" y="8" width="2" height="2" fill="#FFFFFF"/><rect x="6" y="13" width="4" height="9" fill="#182028"/><rect x="7" y="13" width="2" height="9" fill="#00A800"/><rect x="7" y="13" width="1" height="9" fill="#58D854"/><rect x="1" y="14" width="4" height="2" fill="#182028"/><rect x="2" y="16" width="5" height="3" fill="#182028"/><rect x="2" y="15" width="3" height="2" fill="#58D854"/><rect x="3" y="16" width="3" height="2" fill="#00A800"/><rect x="11" y="14" width="4" height="2" fill="#182028"/><rect x="9" y="16" width="5" height="3" fill="#182028"/><rect x="11" y="15" width="3" height="2" fill="#58D854"/><rect x="10" y="16" width="3" height="2" fill="#00A800"/></svg>`
        : ''
      scr.innerHTML = `<div style="width:240px;height:320px;background:${sc.sky};display:flex;flex-direction:column;position:relative;overflow:hidden;image-rendering:pixelated">
        <div style="height:196px;position:relative;flex-shrink:0">
          <svg viewBox="0 0 120 98" width="240" height="196" shape-rendering="crispEdges" style="position:absolute;left:0;top:0;pointer-events:none">
            <rect x="0" y="79" width="36" height="9" fill="${sc.hill}"/><rect x="4" y="75" width="28" height="4" fill="${sc.hill}"/><rect x="9" y="71" width="18" height="4" fill="${sc.hill}"/><rect x="14" y="68" width="8" height="3" fill="${sc.hill}"/><rect x="13" y="75" width="2" height="3" fill="${sc.hillDot}"/><rect x="21" y="78" width="2" height="3" fill="${sc.hillDot}"/>
            <rect x="91" y="64" width="23" height="8" fill="#182028"/><rect x="92" y="65" width="21" height="6" fill="${sc.pipe}"/><rect x="94" y="65" width="3" height="6" fill="${sc.pipeHi}"/><rect x="99" y="65" width="1" height="6" fill="${sc.pipeHi}"/><rect x="108" y="65" width="5" height="6" fill="${sc.pipeDk}"/><rect x="93" y="72" width="19" height="16" fill="#182028"/><rect x="94" y="72" width="17" height="16" fill="${sc.pipe}"/><rect x="96" y="72" width="3" height="16" fill="${sc.pipeHi}"/><rect x="100" y="72" width="1" height="16" fill="${sc.pipeHi}"/><rect x="107" y="72" width="4" height="16" fill="${sc.pipeDk}"/>
            <rect x="0" y="88" width="120" height="10" fill="${sc.brick}"/><rect x="0" y="88" width="120" height="1" fill="${sc.brickHi}"/><rect x="0" y="93" width="120" height="1" fill="#182028"/><rect x="12" y="88" width="1" height="5" fill="#182028"/><rect x="28" y="88" width="1" height="5" fill="#182028"/><rect x="44" y="88" width="1" height="5" fill="#182028"/><rect x="60" y="88" width="1" height="5" fill="#182028"/><rect x="76" y="88" width="1" height="5" fill="#182028"/><rect x="92" y="88" width="1" height="5" fill="#182028"/><rect x="108" y="88" width="1" height="5" fill="#182028"/><rect x="6" y="94" width="1" height="4" fill="#182028"/><rect x="22" y="94" width="1" height="4" fill="#182028"/><rect x="38" y="94" width="1" height="4" fill="#182028"/><rect x="54" y="94" width="1" height="4" fill="#182028"/><rect x="70" y="94" width="1" height="4" fill="#182028"/><rect x="86" y="94" width="1" height="4" fill="#182028"/><rect x="102" y="94" width="1" height="4" fill="#182028"/>
          </svg>
          ${skyDecor}
          ${piranha}
          <div style="position:absolute;left:50%;top:18px;transform:translateX(-50%);display:flex;align-items:stretch;z-index:4;box-shadow:3px 3px 0 rgba(24,32,40,0.32)">
            ${leftBrick}
            <div data-allow-hex style="width:32px;height:32px;background:#FCDC5C;border:2px solid #182028;${chars.length<=3?'border-left:0;':''}box-shadow:inset 2px 2px 0 #FFF4B8,inset -2px -2px 0 #E08B28;position:relative;display:flex;align-items:center;justify-content:center;flex-shrink:0">${rivets}<svg viewBox="0 0 12 12" width="22" height="22" shape-rendering="crispEdges">${ITEM_SVGS[sk % 6]}</svg></div>
            ${charBricks}
          </div>
          ${(p.avatar_mode === 2 && state.hasPhoto)
            ? (() => {
                const pxUrl = ensurePixelPhoto(src) || src
                return `<img src="${pxUrl}" width="${spSz}" height="${spSz}" alt="" style="position:absolute;left:${120-spSz/2}px;bottom:18px;z-index:3;image-rendering:pixelated">`
              })()
            : `<svg viewBox="0 0 24 24" width="${spSz}" height="${spSz}" shape-rendering="crispEdges" style="position:absolute;left:${120-spSz/2}px;bottom:18px;z-index:3">${PIXEL_SVG[p.pixel_preset] || PIXEL_SVG[0]}</svg>`}
        </div>
        <div style="flex:1;background:${sc.deep};padding:6px 13px 16px;display:flex;flex-direction:column;justify-content:center;position:relative;z-index:2">
          <div data-allow-hex style="background:#FFFDF5;border:3px solid #182028;box-shadow:inset 0 0 0 2px #E4DEC8;padding:8px 10px;display:flex;flex-direction:column;gap:5px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:4px">
              <span data-allow-hex style="font-size:24px;font-weight:600;line-height:24px;color:#182028">${esc(p.name)}</span>
              <div style="display:flex;align-items:center;gap:4px;font-family:Menlo,monospace">
                ${p.mbti ? `<span data-allow-hex style="font-size:11px;font-weight:700;color:#FFF;background:#E52521;padding:2px 5px">${esc(p.mbti)}</span>` : ''}
                ${p.emp_id ? `<span data-allow-hex style="font-size:11px;font-weight:700;color:#4C5866">#${esc(p.emp_id)}</span>` : ''}
              </div>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between">
              <span data-allow-hex style="font-size:14px;font-weight:600;color:#4C5866">${esc(p.title)}</span>
              <span data-allow-hex style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:#2050E8">@${esc(p.handle)}</span>
            </div>
            <div data-allow-hex style="border-top:2px solid #D8D2BE;padding-top:5px;display:flex;align-items:center;justify-content:space-between;gap:4px">
              <span data-allow-hex style="font-size:14px;font-weight:600;color:#182028;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.tagline ? `「${esc(p.tagline)}」` : ''}</span>
              <svg viewBox="0 0 8 6" width="10" height="8" shape-rendering="crispEdges" style="flex-shrink:0"><rect x="0" y="0" width="8" height="2" fill="#E52521"/><rect x="2" y="2" width="4" height="2" fill="#E52521"/><rect x="3" y="4" width="2" height="2" fill="#E52521"/></svg>
            </div>
          </div>
        </div>
      </div>`
      return
    }

    const activeTab = sk === 2 ? 1 : (sk === 5 ? 2 : 0)
    const isMtg = sk === 3, isOff = sk === 5, isSlk = sk === 2
    const radCol = isMtg ? '#FF3B30' : pal.fg
    const hdrs = ['CND', 'CHA', 'AID', 'RADS', 'VATS', 'OFF']
    const buffs = ['SIGNAL:OPEN', 'SPEECH 100%', 'NUKA AP+35', 'RADS +12/s', 'V.A.T.S 95%', 'VAULT SHUT']
    const barCnts = [5, 5, 3, 2, 5, 0]
    const notchSvg = activeTab === 0 ? `<polyline points="0,9 0,7 6,7 6,1 42,1 42,7 214,7" fill="none" stroke="${pal.fg}" stroke-width="2"/>`
      : activeTab === 1 ? `<polyline points="0,7 68,7 68,1 98,1 98,7 214,7" fill="none" stroke="${pal.fg}" stroke-width="2"/>`
      : `<polyline points="0,7 122,7 122,1 158,1 158,7 214,7" fill="none" stroke="${pal.fg}" stroke-width="2"/>`
    const bars = [0,1,2,3,4].map((i) => {
      const c = isMtg && i >= 2 ? '#FF3B30' : (i < barCnts[sk] ? pal.fg : pal.dark)
      return `<div data-allow-hex style="flex:1;height:6px;background:${c};border:1px solid ${isMtg && i >= 2 ? '#FF3B30' : pal.fg}"></div>`
    }).join('')
    const egg = sk === 1 ? `<div style="position:absolute;top:8px;left:50%;transform:translateX(-50%);background:${pal.fg};color:${pal.bg};padding:1px 5px;font-family:Menlo,monospace;font-size:11px;font-weight:700;white-space:nowrap">CHA 100%</div>`
      : isMtg ? `<div data-allow-hex style="position:absolute;top:8px;left:50%;transform:translateX(-50%);background:#FF3B30;color:#FFF;padding:1px 5px;font-family:Menlo,monospace;font-size:11px;font-weight:700;white-space:nowrap">+12 RAD/s</div>`
      : sk === 4 ? `<svg viewBox="0 0 98 108" width="98" height="108" style="position:absolute;inset:0;pointer-events:none"><circle cx="49" cy="54" r="24" fill="none" stroke="${pal.fg}" stroke-width="1.5" stroke-dasharray="5 3"/><line x1="49" y1="22" x2="49" y2="34" stroke="${pal.fg}" stroke-width="2"/><line x1="49" y1="74" x2="49" y2="86" stroke="${pal.fg}" stroke-width="2"/><line x1="17" y1="54" x2="29" y2="54" stroke="${pal.fg}" stroke-width="2"/><line x1="69" y1="54" x2="81" y2="54" stroke="${pal.fg}" stroke-width="2"/></svg><div style="position:absolute;top:8px;right:6px;background:${pal.fg};color:${pal.bg};padding:1px 4px;font-family:Menlo,monospace;font-size:11px;font-weight:700">95%</div>`
      : isOff ? `<div style="position:absolute;left:4px;right:4px;top:43px;background:${pal.bg};border-top:2px solid ${pal.fg};border-bottom:2px solid ${pal.fg};padding:3px 0;text-align:center;font-family:Menlo,monospace;font-size:11px;font-weight:700">SEALED</div>` : ''
    const radIcon = isSlk
      ? `<svg viewBox="0 0 10 14" width="10" height="14" shape-rendering="crispEdges"><rect x="3" y="0" width="4" height="2" fill="${pal.fg}"/><rect x="4" y="2" width="2" height="3" fill="${pal.fg}"/><rect x="2" y="5" width="6" height="8" fill="${pal.fg}"/><rect x="3" y="7" width="4" height="3" fill="${pal.bg}"/></svg>`
      : `<svg viewBox="0 0 14 14" width="13" height="13"><circle cx="7" cy="7" r="1.6" fill="${radCol}"/><path d="M7 5.2 L4.4 1.2 A6.2 6.2 0 0 1 9.6 1.2 Z" fill="${radCol}"/><path d="M8.6 7.9 L12.9 7.9 A6.2 6.2 0 0 1 10.2 12.2 Z" fill="${radCol}"/><path d="M5.4 7.9 L3.8 12.2 A6.2 6.2 0 0 1 1.1 7.9 Z" fill="${radCol}"/></svg>`
    const limb = isOff ? pal.dim : pal.fg
    scr.innerHTML = `<div style="width:240px;height:320px;position:relative;overflow:hidden;background:${pal.bg};color:${pal.fg};padding:14px 13px 16px;display:flex;flex-direction:column;justify-content:space-between">
      <div aria-hidden="true" style="position:absolute;inset:0;pointer-events:none;z-index:6;background-image:repeating-linear-gradient(0deg,rgba(0,0,0,0.34) 0px,rgba(0,0,0,0.34) 1px,transparent 1px,transparent 3px)"></div>
      <div style="display:flex;flex-direction:column;gap:2px;position:relative;z-index:2;font-family:Menlo,monospace;font-size:11px;font-weight:700">
        <div style="display:flex;justify-content:space-between;padding:0 8px">
          <span style="color:${activeTab===0?pal.fg:pal.dim}">STAT</span>
          <span style="color:${activeTab===1?pal.fg:pal.dim}">INV</span>
          <span style="color:${activeTab===2?pal.fg:pal.dim}">DATA</span>
          <span style="color:${pal.dim}">MAP</span>
        </div>
        <svg viewBox="0 0 214 10" width="214" height="10">${notchSvg}</svg>
      </div>
      <div style="display:flex;align-items:center;gap:9px;margin:2px 0;position:relative;z-index:2">
        <div style="width:98px;height:108px;position:relative;display:flex;align-items:center;justify-content:center;flex-shrink:0">
          <svg viewBox="0 0 98 108" width="98" height="108" style="position:absolute;inset:0">
            <rect x="35" y="1" width="28" height="4" fill="${limb}"/><rect x="35" y="103" width="28" height="4" fill="${limb}"/>
            <rect x="1" y="42" width="4" height="24" fill="${limb}"/><rect x="93" y="42" width="4" height="24" fill="${limb}"/>
            <polyline points="10,20 10,11 20,11" fill="none" stroke="${pal.fg}" stroke-width="2"/>
            <polyline points="78,11 88,11 88,20" fill="none" stroke="${pal.fg}" stroke-width="2"/>
            <polyline points="10,88 10,97 20,97" fill="none" stroke="${pal.fg}" stroke-width="2"/>
            <polyline points="78,97 88,97 88,88" fill="none" stroke="${pal.fg}" stroke-width="2"/>
          </svg>
          <div style="width:72px;height:78px;background:${pal.dark};overflow:hidden;display:flex;align-items:flex-end;justify-content:center;opacity:${isOff?0.42:1}">
            <img src="${src}" style="width:70px;height:70px;object-fit:contain;filter:${pal.filter}">
          </div>
          ${egg}
        </div>
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1.5px solid ${pal.fg};padding-bottom:3px;font-family:Menlo,monospace;font-size:11px;font-weight:700">
            <div style="display:flex;align-items:center;gap:4px">${radIcon}<span style="color:${radCol}">${hdrs[sk]}</span></div>
            ${p.emp_id ? `<span>V-${esc(p.emp_id)}</span>` : ''}
          </div>
          <div data-allow-hex style="background:${isMtg?'#FF3B30':(isOff?pal.dark:pal.fg)};color:${isMtg?'#FFF':(isOff?pal.fg:pal.bg)};padding:6px 4px;text-align:center;font-size:18px;font-weight:600;line-height:20px">${esc(stText)}</div>
          <div style="display:flex;gap:3px">${bars}</div>
          <div style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:${radCol};white-space:nowrap">${buffs[sk]}</div>
        </div>
      </div>
      <div style="border-top:2px solid ${pal.fg};padding-top:7px;display:flex;flex-direction:column;gap:6px;position:relative;z-index:2">
        <div style="display:flex;align-items:baseline;justify-content:space-between">
          <div style="display:flex;align-items:baseline;gap:6px"><span style="font-size:${cols(p.name)>6?24:32}px;font-weight:600;line-height:32px">${esc(p.name)}</span><span style="font-size:14px;font-weight:600;opacity:.88">${esc(p.title)}</span></div>
          <span style="font-family:Menlo,monospace;font-size:11px;font-weight:700">@${esc(p.handle)}</span>
        </div>
        <div style="display:flex;gap:4px">
          ${p.mbti ? `<span style="background:${pal.dark};border:1.5px solid ${pal.fg};padding:4px 6px;font-family:Menlo,monospace;font-size:11px;font-weight:700">${esc(p.mbti)}</span>` : ''}
          ${p.tagline ? `<span style="flex:1;background:${pal.dark};border:1.5px solid ${pal.fg};padding:4px 7px;font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">▶ ${esc(p.tagline)}</span>` : ''}
        </div>
      </div>
    </div>`
    return
  }

  if (state.tab === 'capsules') return

  const isWork = p.sub_scene === 0
  if (state.pvTab === 'qr') {
    const qrs = p.qrs || []
    const idx = qrs.length ? Math.min(p.qr_idx || 0, qrs.length - 1) : 0
    const cur = qrs[idx]
    const ch = state.meta.qrChannels[cur ? cur.channel : (isWork ? 0 : 1)] || state.meta.qrChannels[5]

    if (isWork) {
      const wk = sub.wk
      const chId = ch.id ?? 5
      const chSpot = QR_ICON_BG[chId] || ch.spot
      const body = cur
        ? `<div data-allow-hex style="flex:1;background:#FFF;display:flex;align-items:center;justify-content:center;position:relative">${renderQrSvg(cur.url, p.qr_rounded, chSpot, chId)}</div>`
        : `<div data-allow-hex style="flex:1;background:#FFF;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center"><div data-allow-hex style="width:88px;height:88px;border:2px dashed #C4CBD4;border-radius:12px;display:flex;align-items:center;justify-content:center;font-family:Menlo,monospace;font-size:11px;color:#8A94A3">NO QR</div><span data-allow-hex style="font-size:16px;font-weight:600;color:#16191E">尚未添加名片码</span></div>`
      const pager = qrs.map((_, i) => `<div data-allow-hex style="width:${i===idx?16:5}px;height:4px;border-radius:2px;background:${i===idx?chSpot:'#CBD2DC'}"></div>`).join('')
      const qrCap = cur ? (cur.label || ch.name) : '最多 3 张名片码'
      scr.innerHTML = `<div data-allow-hex style="width:240px;height:320px;background:#FFF;display:flex;flex-direction:column;justify-content:space-between">
        <div style="height:52px;background:${wk.headBg};border-bottom:1.5px solid ${wk.headBd};padding:14px 20px 8px;display:flex;align-items:baseline;justify-content:space-between;gap:8px">
          <div style="display:flex;align-items:baseline;gap:7px;min-width:0"><span style="font-size:18px;font-weight:600;line-height:20px;color:${wk.ink};white-space:nowrap">${esc(p.name)}</span><span style="font-size:14px;font-weight:600;line-height:16px;color:${wk.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.title)}</span></div>
          <span style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:${wk.muted};flex-shrink:0">0${cur?idx+1:0}/0${qrs.length}</span>
        </div>
        ${body}
        <div style="height:54px;border-top:1.5px solid ${wk.rule};background:${wk.paper};padding:8px 20px 14px;display:flex;align-items:center;justify-content:space-between">
          <div style="display:flex;align-items:center;gap:8px;min-width:0"><span data-allow-hex style="width:10px;height:10px;border-radius:3px;background:${cur?chSpot:'#9CA3AF'};flex-shrink:0"></span><span style="font-size:${cur?18:14}px;font-weight:600;color:${wk.ink};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(qrCap)}</span></div>
          <div style="display:flex;gap:3px;flex-shrink:0">${pager}</div>
        </div>
      </div>`
    } else {
      const stu = sub.stu
      const chId = ch.id ?? 5
      const chSpot = QR_ICON_BG[chId] || ch.spot
      const body = cur ? renderQrSvg(cur.url, p.qr_rounded, chSpot, chId) : `<div style="text-align:center"><div data-allow-hex style="font-size:18px;font-weight:600;color:#141414">还没贴社交码</div></div>`
      const pager = qrs.map((_, i) => `<div data-allow-hex style="width:${i===idx?14:6}px;height:6px;border-radius:99px;background:${i===idx?stu.dotOn:stu.dotOff};border:1.2px solid #141414"></div>`).join('')
      const qrCap = cur ? (cur.label || ch.name) : '最多 3 张社交码'
      scr.innerHTML = `<div style="width:240px;height:320px;background:${stu.qrBg};color:${stu.qrInk};padding:14px 16px 15px;display:flex;flex-direction:column;align-items:center;justify-content:space-between">
        <div style="width:100%;padding:2px 4px 0;display:flex;align-items:baseline;justify-content:space-between;gap:6px">
          <div style="display:flex;align-items:baseline;gap:7px;min-width:0"><span style="font-size:18px;font-weight:600;line-height:20px;white-space:nowrap">${esc(p.name)}</span><span style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:${stu.qrSub}">@${esc(p.handle)}</span></div>
          ${p.mbti ? `<span data-allow-hex style="padding:2px 6px;border-radius:5px;background:${stu.badgeBg};color:${stu.badgeInk};border:1.5px solid #141414;font-family:Menlo,monospace;font-size:11px;font-weight:700;flex-shrink:0">${esc(p.mbti)}</span>` : ''}
        </div>
        <div data-allow-hex style="width:208px;height:196px;border-radius:14px;background:#FFF;border:2.5px solid #141414;box-shadow:3px 3px 0 #141414;display:flex;align-items:center;justify-content:center">${body}</div>
        <div style="width:100%;padding:0 4px;display:flex;align-items:center;justify-content:space-between;gap:6px">
          ${cur ? `<span data-allow-hex style="padding:3px 10px;border-radius:99px;background:${chSpot};color:#FFF;border:1.8px solid #141414;box-shadow:2px 2px 0 #141414;font-size:14px;font-weight:600;white-space:nowrap">${esc(qrCap)}</span>` : `<span style="font-size:14px;font-weight:600">${esc(qrCap)}</span>`}
          <div style="display:flex;gap:4px;flex-shrink:0">${pager}</div>
        </div>
      </div>`
    }
    return
  }

  const rawMemos = p.memos || []
  const memos = [
    ...rawMemos.filter((m) => !m.done && m.star),
    ...rawMemos.filter((m) => !m.done && !m.star),
    ...rawMemos.filter((m) => m.done),
  ]
  const total = memos.length
  const doneCount = memos.filter((m) => m.done).length
  const firstUndone = memos.findIndex((m) => !m.done)
  const vis = memos.slice(0, 4)
  const hiddenMore = memos.slice(vis.length).filter((m) => !m.done).length
  const allDone = total > 0 && doneCount >= total
  const foot = allDone ? (isWork ? '今日全部清空' : 'MEMO') : (hiddenMore > 0 ? `↓ 还有 ${hiddenMore} 条` : '短按切换')
  const now = new Date()
  const mmdd = `${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`
  const starSvg = (done) => `<svg viewBox="0 0 14 14" width="13" height="13" style="display:inline-block;vertical-align:-2px;margin-right:3px"><path d="M7 1 L8.8 4.8 L12.9 5.3 L9.8 8.1 L10.6 12.2 L7 10.2 L3.4 12.2 L4.2 8.1 L1.1 5.3 L5.2 4.8 Z" fill="${done?'#C99E8C':'#F04E23'}"/></svg>`

  if (isWork) {
    const wk = sub.wk
    const pct = total ? Math.round((doneCount / total) * 100) : 0
    const rows = vis.map((m, li) => {
      const next = li === firstUndone
      return `<div style="height:54px;padding:6px 14px;border-bottom:1px solid ${wk.rule};background:${next?wk.active:'transparent'};display:flex;align-items:center;gap:8px;position:relative">
        ${next?`<div style="position:absolute;left:0;top:5px;bottom:5px;width:4px;background:${wk.spot};border-radius:0 2px 2px 0"></div>`:''}
        <div data-allow-hex style="width:16px;height:16px;border-radius:4px;border:1.8px solid ${m.done||next?wk.spot:'#698C7E'};background:${m.done?wk.spot:'#FFF'};display:flex;align-items:center;justify-content:center;flex-shrink:0;color:#FFF;font-size:11px;font-weight:900">${m.done?'✓':''}</div>
        <span data-allow-hex style="flex:1;font-size:14px;font-weight:600;line-height:18px;color:${m.done?'#7E9A8F':wk.ink};text-decoration:${m.done?'line-through':'none'};text-decoration-color:${wk.spot};text-decoration-thickness:2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${m.star?starSvg(m.done):''}${esc(m.text)}</span>
      </div>`
    }).join('')
    scr.innerHTML = `<div style="width:240px;height:320px;background:${wk.paper};color:${wk.ink};display:flex;flex-direction:column">
      <div style="height:54px;background:${wk.headBg};border-bottom:1.5px solid ${wk.headBd};padding:15px 20px 8px;display:flex;align-items:center;justify-content:space-between">
        <div style="display:flex;align-items:center;gap:6px"><span style="width:6px;height:16px;border-radius:3px;background:${wk.spot}"></span><span style="font-size:18px;font-weight:600">待办</span><span style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:${wk.muted}">${mmdd}</span></div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px"><span style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:${wk.spot}">${doneCount}/${total}</span><div style="width:48px;height:4px;border-radius:99px;background:${wk.barOff};overflow:hidden"><div style="width:${pct}%;height:100%;background:${wk.spot}"></div></div></div>
      </div>
      ${total ? `<div style="flex:1;display:flex;flex-direction:column;padding-bottom:14px">${rows}<div style="margin-top:auto;padding:6px 20px 2px;display:flex;justify-content:space-between;align-items:center"><span style="font-size:14px;font-weight:600;color:${wk.muted}">${foot}</span><span style="padding:2px 7px;background:${wk.keyBg};border-radius:99px;font-size:11px;font-weight:700;color:${wk.spot}">${allDone?'ALL DONE':'长按 ✓'}</span></div></div>`
        : `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px"><span style="font-size:18px;font-weight:600">今日暂无待办</span></div>`}
    </div>`
  } else {
    const stu = sub.stu
    const rows = vis.map((m, li) => {
      const next = li === firstUndone
      return `<div data-allow-hex style="height:49px;padding:5px 8px;border-radius:10px;background:${next?stu.hl:(m.done?'rgba(255,255,255,0.45)':'rgba(255,255,255,0.9)')};border:${next?'2px solid #141414':'1.5px solid rgba(20,20,20,0.22)'};box-shadow:${next?'2px 2px 0 #141414':'none'};display:flex;align-items:center;gap:8px">
        <div data-allow-hex style="width:17px;height:17px;border-radius:50%;border:2px solid #141414;background:${m.done?'#141414':'#FFF'};color:${stu.chk};font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;flex-shrink:0">${m.done?'✓':''}</div>
        <span data-allow-hex style="flex:1;font-size:14px;font-weight:600;line-height:18px;color:${m.done?'#8B8370':'#141414'};text-decoration:${m.done?'line-through':'none'};text-decoration-color:${stu.spot};text-decoration-thickness:2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${m.star?starSvg(m.done):''}${esc(m.text)}</span>
      </div>`
    }).join('')
    scr.innerHTML = `<div data-allow-hex style="width:240px;height:320px;background-color:${stu.paper};background-image:linear-gradient(to right,${stu.grid} 1px,transparent 1px),linear-gradient(to bottom,${stu.grid} 1px,transparent 1px);background-size:16px 16px;padding:14px 14px 15px;display:flex;flex-direction:column;position:relative;color:#141414">
      <div data-allow-hex style="position:absolute;left:76px;top:6px;width:88px;height:12px;background:${stu.tape};border:1.5px solid #141414;transform:rotate(-1.5deg)"></div>
      <div data-allow-hex style="margin-top:8px;padding:0 4px 8px;border-bottom:2px solid #141414;display:flex;align-items:center;justify-content:space-between">
        <div style="display:flex;align-items:center;gap:6px">
          <svg viewBox="0 0 16 16" width="16" height="16"><path d="M2.5 2 H13.5 V10.5 L10 14 H2.5 Z" fill="${stu.note}" stroke="#141414" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 14 V10.5 H13.5" fill="none" stroke="#141414" stroke-width="1.5"/><line x1="5" y1="5.5" x2="11" y2="5.5" stroke="#141414" stroke-width="1.5"/><line x1="5" y1="8.5" x2="9" y2="8.5" stroke="#141414" stroke-width="1.5"/></svg>
          <span style="font-size:18px;font-weight:600">今日清单</span>
          <span style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:${stu.muted}">${mmdd}</span>
        </div>
        <div data-allow-hex style="background:${stu.pillBg};color:#FFF;border:1.8px solid #141414;border-radius:99px;padding:2px 8px;box-shadow:2px 2px 0 #141414;font-family:Menlo,monospace;font-size:11px;font-weight:700">${doneCount}/${total}</div>
      </div>
      ${total ? `<div style="flex:1;display:flex;flex-direction:column;gap:5px;padding:8px 0 4px">${rows}</div>
        <div style="margin-top:auto;padding:3px 6px 0;display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:${allDone?11:13}px;font-weight:${allDone?700:600};color:${stu.muted}">${foot}</span>
          <span data-allow-hex style="background:${allDone?stu.spot:stu.hl};color:${allDone?'#FFF':'#141414'};border:1.5px solid #141414;border-radius:6px;padding:1px 7px;font-size:12px;font-weight:700">${allDone?'搞定啦 ✓':'长按 ✓'}</span>
        </div>`
        : `<div style="flex:1;display:flex;align-items:center;justify-content:center"><span data-allow-hex style="background:${stu.hl};border:2px solid #141414;border-radius:12px;padding:8px 14px;box-shadow:3px 3px 0 #141414;font-size:18px;font-weight:600">今天空空的</span></div>`}
    </div>`
  }
}
