// 侧边栏页面（client.js）：用假 React 把整页渲染一遍，确认注册了入口和页面、各种状态下渲染不抛错。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const SRC = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

function load(state) {
  let mod
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
    // 第一个 useState 是 useInfo 的状态：直接塞进要测的状态
    useState: (init) => [init && typeof init === 'object' && init.status === 'checking' && state ? state : init, () => {}],
    useMemo: (fn) => fn(), useEffect: () => {}, useRef: () => ({ current: null }),
  }
  const window = { __ModuleLoader__: { load: (m) => { mod = m } }, localStorage: { getItem: () => null } }
  vm.runInNewContext(SRC, { window, fetch: () => Promise.reject(new Error('offline')), setInterval, clearInterval })
  const api = mod.factory((name) => { assert.equal(name, 'react'); return React })
  const registered = []
  api.apply({ slots: { inject: (_o, fn) => fn(), register: (opts, comp) => registered.push({ opts, comp }) } })
  return { mod, api, registered }
}

function textOf(node, out = []) {
  if (node === null || node === undefined || node === false) return out
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
  if (Array.isArray(node)) { node.forEach((n) => textOf(n, out)); return out }
  if (typeof node.type === 'function') return textOf(node.type({ ...node.props, children: node.children }), out)
  node.children.forEach((c) => textOf(c, out))
  return out
}
const pageText = (state) => { const { registered } = load(state); return textOf(registered.find((r) => r.opts.name === 'main').comp()).join(' ') }

const info = (over = {}) => ({ ok: true, port: 8797, pairing: [],
  device: { online: true, last_seen_s: 3, battery: 87, touches: 163, lucky: 4, today: 36, days: [] },
  profile: { name: '高鸣', handle: 'ALBIS', title: '产品经理', status: '开会中', theme: 'ACID', avatar: '1'.repeat(256), palette: Array(16).fill('#C8FF3D') },
  memos: { total: 4, left: 3 }, ...over })

test('id 与包名一致，注册侧边栏入口和主页面', () => {
  const { mod, api, registered } = load()
  assert.equal(mod.id, 'albis-aipassport-badge')
  assert.equal(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).name, mod.id)
  assert.deepEqual(Array.from(api.inject), ['slots'])
  const main = registered.find((r) => r.opts.name === 'main')
  const nav = registered.find((r) => r.opts.name === 'sidebar.panellist')
  assert.equal(main.opts.key, nav.opts.id)
  assert.equal(nav.opts.label, '赛博工牌')
  assert.ok(nav.comp({ size: 18 }))
})

test('服务在线：显示工牌资料、状态和战绩', () => {
  const t = pageText({ status: 'up', info: info() })
  for (const s of ['高鸣', 'ALBIS', '产品经理', '在线', '电量', '87%', '状态', '开会中', '风格', 'ACID', '待办', '剩 3 条', '编辑我的工牌', '163', '36']) assert.ok(t.includes(s), s)
  assert.ok(!t.includes('请求连接'))
})

test('有工牌请求配对：页面最上面出现配对码和按钮', () => {
  const t = pageText({ status: 'up', info: info({ pairing: [{ code: '4821', ip: '192.168.1.9', age_s: 2 }] }) })
  assert.ok(t.indexOf('4821') < t.indexOf('编辑我的工牌'))
  assert.ok(t.includes('允许') && t.includes('拒绝'))
})

test('工牌从没连过：展示三步配网指引', () => {
  const t = pageText({ status: 'up', info: info({ device: { online: false, last_seen_s: null, battery: -1, touches: 0, lucky: 0, today: 0, days: [] } }) })
  for (const s of ['未连接', '蓝牙配网', '01', '02', '03']) assert.ok(t.includes(s), s)
})

test('服务没起来：说明原因，不抛错', () => {
  assert.ok(pageText({ status: 'down' }).includes('工牌服务未运行'))
  assert.ok(pageText({ status: 'checking' }).includes('检查服务中'))
})

test('按键说明和固件一致：四张卡片和摸鱼池的按法都在', () => {
  const t = pageText({ status: 'up', info: info() })
  for (const s of ['切换状态或心情', '切换名片码', '标记完成', '息屏或唤醒', '自动返回工牌页', '撒鱼食', '水面起风', '上岸']) assert.ok(t.includes(s), s)
  assert.ok(!t.includes('NFC') && !t.includes('答案之书'))
  assert.ok(!t.includes('16×16'))
})

test('界面可见文案不包含阅读类标点符号', () => {
  const visibleText = (state) => {
    const walk = (n, out = []) => {
      if (n === null || n === undefined || n === false) return out
      if (typeof n === 'string' || typeof n === 'number') { out.push(String(n)); return out }
      if (Array.isArray(n)) { n.forEach((c) => walk(c, out)); return out }
      if (typeof n.type === 'function') return walk(n.type({ ...n.props, children: n.children }), out)
      if (n.type === 'style') return out
      n.children.forEach((c) => walk(c, out))
      return out
    }
    const { registered } = load(state)
    return walk(registered.find((r) => r.opts.name === 'main').comp()).join(' ')
  }
  const badPunct = /[·：（）“”、；，。…≤]/
  for (const st of [
    { status: 'up', info: info({ pairing: [{ code: '4821', ip: '192.168.1.9', age_s: 2 }] }) },
    { status: 'up', info: info({ device: { online: false, last_seen_s: null, battery: -1, touches: 0, lucky: 0, today: 0, days: [] } }) },
    { status: 'down' },
    { status: 'checking' },
  ]) {
    const txt = visibleText(st)
    const hit = txt.match(badPunct)
    assert.equal(hit, null, `意外标点: ${hit?.[0]} in ${txt}`)
  }
})

function expandTree(node) {
  if (node === null || node === undefined || typeof node !== 'object') return node
  if (Array.isArray(node)) return node.map(expandTree)
  if (typeof node.type === 'function') return expandTree(node.type({ ...node.props, children: node.children }))
  return { ...node, children: (node.children || []).map(expandTree) }
}

test('提供真实头像或像素精灵时正确渲染对应视图', () => {
  const withImg = load({
    status: 'up',
    info: info({ profile: { ...info().profile, style_id: 0, avatar_src: '/assets/avatars/shiba.png' } }),
  })
  const treeImg = JSON.stringify(expandTree(withImg.registered.find((r) => r.opts.name === 'main').comp()))
  assert.ok(treeImg.includes('http://127.0.0.1:8797/assets/avatars/shiba.png'))

  const withPx = load({
    status: 'up',
    info: info({ profile: { ...info().profile, style_id: 3, pixel_preset: 1, avatar_src: null } }),
  })
  const treePx = JSON.stringify(expandTree(withPx.registered.find((r) => r.opts.name === 'main').comp()))
  assert.ok(treePx.includes('工牌上的像素精灵'))
})
