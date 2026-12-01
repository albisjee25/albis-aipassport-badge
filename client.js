// 赛博工牌的 Harness 界面（Albis Design System v6 · 晴空马卡龙 Daylight）：
// 侧边栏入口 + 页面（配对审批、工牌展台、AI 快捷指令、摸鱼战绩、按键说明）。
// 约定（来自 Harness 侧边栏文档）：sidebar.panellist 注册图标，main 注册页面，两者用同一个 id 对应。
window.__ModuleLoader__.load({
  id: 'albis-aipassport-badge',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const ID = 'albis-aipassport-badge'
    const DEFAULT_PORT = 8797
    const portOf = () => Number(window.localStorage?.getItem('cyber-badge.port')) || DEFAULT_PORT

    let CTX = null
    const nav = () => { try { return CTX?.get?.('uiWorkspace') } catch { return undefined } }
    const canChat = () => typeof nav()?.startSession === 'function'
    function startChat(prompt) {
      const n = nav()
      if (typeof n?.startSession !== 'function') return
      n.startSession(undefined, { prompt, whenDraftExists: 'append' })
    }

    // 对话入口：改工牌内容是这个插件的日常用法，助手用 badge_get / badge_update / badge_set_status / badge_memo 完成
    const ideas = [
      { title: '记一条待办', sub: '“周五前交周报”，说一句就记到工牌待办页', prompt: '用 badge_memo 帮我在工牌上记一条待办：' },
      { title: '换一套工牌风格', sub: '解压键帽、心情贴纸、潮流通行证、像素冒险、复古终端', prompt: '先用 badge_get 看看我的赛博工牌，帮我挑一套合适的风格和配色用 badge_update 换上。我想要的风格感觉：' },
      { title: '画一个像素头像', sub: '描述你想要的样子，AI 画成 16×16 像素', prompt: '帮我给赛博工牌画一个 16×16 的像素头像，画好直接用 badge_update 换上，我看了工牌再告诉你怎么改。我想要的样子：' },
      { title: '换一条状态字', sub: '“开会中”“专注勿扰”，一句话换掉工牌状态', prompt: '用 badge_set_status 把我工牌的状态换成：' },
    ]
    const K = (t) => h('span', { className: 'cbg-key' }, t)
    const manual = [
      { title: '四张卡片', rows: [
        [[K('OK'), ' ', K('▼')], '下一页 / 上一页：工牌、名片、待办、摸鱼池'],
        [['工牌页按 ', K('▲')], '切换状态或心情贴纸；长按进入蓝牙配网'],
        [['名片页按 ', K('▲')], '切换下一张名片二维码（最多 3 张）'],
        [['待办页按 ', K('▲')], '短按向下移焦，长按标记完成（已完成自动沉底）'],
        [['长按 ', K('OK')], '一键息屏，按任意键唤醒回原页'],
        ['一分钟不按键', '从名片 / 待办自动回到工牌页，保护隐私'],
      ] },
      { title: '摸鱼池（不联网也能玩）', rows: [
        [['摸鱼池页按 ', K('▲')], '下水'],
        [[K('OK'), ' ', K('▼')], '摸下半池 / 上半池的鱼。摸到会“+1”，连着摸有连击'],
        [['按 ', K('▲')], '撒鱼食，鱼会游过来吃'],
        ['对着麦克风吹气', '水面起风'],
        ['金色锦鲤', '摸几十下会游出来一条，摸到它抽一句今日好运'],
        [['长按 ', K('OK')], '上岸'],
      ] },
    ]

    const css = `
.cbg-page{
  --ab-surface:#eef3f7;
  --ab-surface-raised:#f8fafc;
  --ab-surface-sunken:#e1e9f0;
  --ab-glass-lagoon:#d4eefa;
  --ab-rim-lagoon:#84c5e6;
  --ab-glass-apricot:#ffe3d3;
  --ab-rim-apricot:#f5a987;
  --ab-block-olive:#74b868;
  --ab-block-lagoon:#45b2e8;
  --ab-block-apricot:#ff8b60;
  --ab-ink:#16202a;
  --ab-ink-muted:#465464;
  --ab-border:#64768a;
  --ab-line:#cfdce8;
  --ab-accent-lagoon:#0b6e99;
  --ab-accent-olive:#2f7336;
  --ab-danger:#dc2626;
  --ab-shadow-card:inset 0 1.5px 0 rgba(255,255,255,0.88),0 1px 3px rgba(22,32,42,0.06),0 8px 20px rgba(22,32,42,0.05);
  --ab-shadow-debossed:inset 0 1px 2px rgba(22,32,42,0.10),0 1px 0 rgba(255,255,255,0.85);
  --ab-shadow-input:inset 0 1px 2px rgba(22,32,42,0.05);
  --ab-shadow-key-rest:inset 0 1.5px 0 rgba(255,255,255,0.42),0 3px 0 rgba(22,32,42,0.20),0 6px 14px rgba(22,32,42,0.10);
  --ab-shadow-key-pressed:inset 0 2px 4px rgba(22,32,42,0.24),0 1px 0 rgba(22,32,42,0.12);
  --ab-focus-ring:0 0 0 2px #f8fafc,0 0 0 4.5px #0b6e99;
  --ab-font-display:"Bricolage Grotesque","PingFang SC","Noto Sans SC",sans-serif;
  --ab-font-sans:"Plus Jakarta Sans","PingFang SC","Noto Sans SC",system-ui,sans-serif;
  height:100%;overflow:auto;box-sizing:border-box;padding:32px 32px 64px;
  background:var(--ab-surface);color:var(--ab-ink);
  font-family:var(--ab-font-sans);font-size:15px;line-height:24px;
  -webkit-font-smoothing:antialiased;
}
.cbg-page *{box-sizing:border-box}
.cbg-wrap{max-width:820px;margin:0 auto;display:flex;flex-direction:column;gap:24px}

/* Companion macaron tint (<=1 per screen): Pairing approval banner */
.cbg-pair{
  padding:16px 24px;border-radius:20px;
  background:var(--ab-glass-apricot);border:1px solid var(--ab-rim-apricot);
  box-shadow:var(--ab-shadow-card);
  display:flex;flex-direction:column;gap:8px;
}
.cbg-pair-row{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.cbg-pair-code{
  font-family:var(--ab-font-display);font-size:28px;line-height:1;font-weight:800;
  letter-spacing:0.14em;font-variant-numeric:tabular-nums;
  padding:10px 14px 10px 18px;border-radius:12px;
  background:#ffffff;border:1px solid var(--ab-rim-apricot);color:var(--ab-ink);
  box-shadow:var(--ab-shadow-input);
}
.cbg-pair-msg{flex:1;min-width:210px;display:flex;flex-direction:column;gap:2px}
.cbg-pair-msg b{font-size:15px;line-height:22px;font-weight:700;color:var(--ab-ink)}
.cbg-pair-msg small{font-size:13px;line-height:18px;font-weight:500;color:var(--ab-ink-muted)}
.cbg-pair-actions{display:flex;align-items:center;gap:8px}
.cbg-pair-err{margin:0;font-size:13px;line-height:18px;font-weight:600;color:var(--ab-danger)}

/* Tactile buttons (V6 Rule 02: 3px lip + 2px press) */
.cbg-btn{
  appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:8px;
  height:40px;padding:0 18px;border-radius:12px;border:1px solid var(--ab-line);
  font-family:var(--ab-font-sans);font-size:15px;line-height:20px;font-weight:700;letter-spacing:-0.01em;
  color:var(--ab-ink);text-decoration:none;cursor:pointer;white-space:nowrap;
  background:linear-gradient(180deg,#ffffff 0%,var(--ab-surface-raised) 100%);
  box-shadow:var(--ab-shadow-key-rest);
  transition:transform 90ms cubic-bezier(0.2,0,0,1),box-shadow 160ms cubic-bezier(0.22,1.32,0.36,1),filter 90ms cubic-bezier(0.2,0,0,1);
}
.cbg-btn:hover{transform:translateY(-1px)}
.cbg-btn:active{transform:translateY(2px);box-shadow:var(--ab-shadow-key-pressed);filter:brightness(0.95)}
.cbg-btn:focus-visible{outline:none;box-shadow:var(--ab-shadow-key-rest),var(--ab-focus-ring)}
.cbg-btn-lagoon{
  background:linear-gradient(180deg,color-mix(in srgb,var(--ab-accent-lagoon) 88%,#ffffff) 0%,var(--ab-accent-lagoon) 100%);
  color:#ffffff;border-color:color-mix(in srgb,var(--ab-accent-lagoon) 78%,var(--ab-ink));
}
.cbg-btn-olive{
  background:linear-gradient(180deg,color-mix(in srgb,var(--ab-accent-olive) 88%,#ffffff) 0%,var(--ab-accent-olive) 100%);
  color:#ffffff;border-color:color-mix(in srgb,var(--ab-accent-olive) 78%,var(--ab-ink));
}
.cbg-btn-quiet{
  background:transparent;border-color:color-mix(in srgb,var(--ab-border) 45%,var(--ab-line));
  box-shadow:none;color:var(--ab-ink-muted);
}
.cbg-btn-quiet:hover{background:#ffffff;color:var(--ab-ink);transform:none}
.cbg-btn.cbg-off{
  background:var(--ab-surface-sunken);color:var(--ab-ink-muted);border-color:var(--ab-line);
  box-shadow:none;pointer-events:none;
}

/* Lead Macaron Hero Card (ONE lead tint: glass-lagoon) */
.cbg-stage{
  display:flex;align-items:center;gap:24px;padding:24px;border-radius:20px;
  background:var(--ab-glass-lagoon);border:1px solid var(--ab-rim-lagoon);
  box-shadow:var(--ab-shadow-card);
}
/* Independent sunken hardware plinth (V6 Rule 05) */
.cbg-card{
  flex:none;width:132px;height:132px;padding:10px;border-radius:20px;
  background:var(--ab-surface-sunken);
  border:1px solid color-mix(in srgb,var(--ab-rim-lagoon) 55%,var(--ab-line));
  box-shadow:var(--ab-shadow-debossed);
  display:flex;align-items:center;justify-content:center;
}
.cbg-card canvas{
  display:block;width:100%;height:100%;padding:8px;border-radius:12px;
  background:#18202a;border:2px solid #ffffff;
  box-shadow:0 4px 12px rgba(22,32,42,0.16);
  image-rendering:pixelated;
}
.cbg-say{flex:1;min-width:0;display:flex;flex-direction:column;gap:12px}
.cbg-name-row{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.cbg-name{
  margin:0;font-family:var(--ab-font-display);font-size:28px;line-height:1.18;font-weight:800;
  letter-spacing:-0.02em;color:var(--ab-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.cbg-handle{font-family:var(--ab-font-display);font-size:15px;line-height:22px;font-weight:700;color:var(--ab-accent-lagoon)}
.cbg-sub{margin:2px 0 0;font-size:15px;line-height:22px;color:var(--ab-ink-muted)}
.cbg-meta-strip{
  display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;
  padding-top:10px;border-top:1px solid color-mix(in srgb,var(--ab-rim-lagoon) 55%,transparent);
  font-size:13px;line-height:18px;font-weight:600;color:var(--ab-ink);
  font-variant-numeric:tabular-nums;
}
.cbg-meta-item{display:inline-flex;align-items:center;gap:6px}
.cbg-dot{width:8px;height:8px;border-radius:999px;background:var(--ab-ink-muted);flex-shrink:0}
.cbg-dot.cbg-ok{background:var(--ab-block-olive)}
.cbg-dot.cbg-warn{background:var(--ab-block-apricot)}
.cbg-dot.cbg-bad{background:var(--ab-danger)}
.cbg-hero-foot{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.cbg-hint{margin:0;font-size:13px;line-height:18px;font-weight:600;color:var(--ab-ink-muted)}

/* Neutral lifted white panels (65%+ airy ground) */
.cbg-sec{
  padding:24px;border-radius:20px;
  background:var(--ab-surface-raised);border:1px solid var(--ab-line);
  box-shadow:var(--ab-shadow-card);
  display:flex;flex-direction:column;gap:16px;
}
.cbg-h2{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
.cbg-h2 b{font-size:20px;line-height:28px;font-weight:700;letter-spacing:-0.015em;color:var(--ab-ink)}
.cbg-h2 span{font-size:13px;line-height:18px;font-weight:600;color:var(--ab-ink-muted)}

/* AI quick ideas grid */
.cbg-ideas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.cbg-idea{
  appearance:none;display:flex;flex-direction:column;gap:4px;text-align:left;
  padding:16px;border-radius:12px;border:1px solid var(--ab-line);background:#ffffff;
  color:var(--ab-ink);font:inherit;cursor:pointer;
  box-shadow:inset 0 1px 0 rgba(255,255,255,0.9),0 2px 0 rgba(22,32,42,0.06),0 4px 10px rgba(22,32,42,0.04);
  transition:transform 90ms cubic-bezier(0.2,0,0,1),border-color 160ms cubic-bezier(0.2,0,0,1),box-shadow 160ms cubic-bezier(0.22,1.32,0.36,1);
}
.cbg-idea:hover:not(:disabled){
  transform:translateY(-1px);border-color:var(--ab-accent-lagoon);
  box-shadow:0 0 0 1px var(--ab-accent-lagoon),0 6px 14px rgba(11,110,153,0.10);
}
.cbg-idea:active:not(:disabled){transform:translateY(1px);box-shadow:var(--ab-shadow-key-pressed)}
.cbg-idea:focus-visible{outline:none;box-shadow:var(--ab-focus-ring)}
.cbg-idea:disabled{background:var(--ab-surface-sunken);opacity:0.65;box-shadow:none;cursor:not-allowed}
.cbg-idea b{font-size:15px;line-height:22px;font-weight:700;color:var(--ab-ink)}
.cbg-idea small{font-size:13px;line-height:19px;font-weight:500;color:var(--ab-ink-muted)}

/* Pond stats: 3 clean columns inside one card */
.cbg-nums{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:1px solid var(--ab-line);padding-top:16px}
.cbg-num{display:flex;flex-direction:column;gap:4px;padding:0 16px}
.cbg-num:first-child{padding-left:0}
.cbg-num + .cbg-num{border-left:1px solid var(--ab-line)}
.cbg-num b{
  font-family:var(--ab-font-display);font-size:36px;line-height:1.05;font-weight:800;
  letter-spacing:-0.03em;font-variant-numeric:tabular-nums;color:var(--ab-ink);
}
.cbg-num:first-child b{color:var(--ab-accent-lagoon)}
.cbg-num small{font-size:13px;line-height:18px;font-weight:600;color:var(--ab-ink-muted)}
.cbg-alert{
  padding:14px 16px;border-radius:12px;
  background:var(--ab-glass-apricot);border:1px solid var(--ab-rim-apricot);
  font-size:13px;line-height:20px;font-weight:600;color:var(--ab-ink);
}

/* Manual sections & keycaps */
.cbg-manual-group{display:flex;flex-direction:column;gap:8px;padding-top:12px;border-top:1px solid var(--ab-line)}
.cbg-manual-group:first-of-type{padding-top:4px;border-top:0}
.cbg-manual h3{margin:0;font-size:15px;line-height:22px;font-weight:700;color:var(--ab-ink)}
.cbg-table{width:100%;border-collapse:collapse}
.cbg-table td{padding:10px 0;border-top:1px solid var(--ab-line);vertical-align:middle;font-size:15px;line-height:22px;color:var(--ab-ink)}
.cbg-table tr:first-child td{border-top:0}
.cbg-table td:first-child{width:190px;padding-right:16px;white-space:nowrap;font-size:13px;font-weight:600;color:var(--ab-ink-muted)}
.cbg-key{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:26px;height:24px;padding:0 7px;border-radius:6px;
  background:#ffffff;border:1px solid color-mix(in srgb,var(--ab-border) 60%,var(--ab-line));
  box-shadow:0 2px 0 rgba(22,32,42,0.14);
  font-family:var(--ab-font-display);font-size:12px;line-height:1;font-weight:800;color:var(--ab-ink);
  margin:0 2px;vertical-align:baseline;
}

@media (max-width:640px){
  .cbg-page{padding:20px 16px 48px}
  .cbg-stage{flex-direction:column;align-items:flex-start}
  .cbg-ideas{grid-template-columns:minmax(0,1fr)}
  .cbg-nums{grid-template-columns:minmax(0,1fr);gap:12px}
  .cbg-num{padding:0;border-left:0 !important}
  .cbg-table td:first-child{width:136px;white-space:normal}
}
@media (prefers-reduced-motion:reduce){
  .cbg-btn,.cbg-idea{transition:none}
  .cbg-btn:hover,.cbg-btn:active,.cbg-idea:hover,.cbg-idea:active{transform:none}
}
`

    function useInfo() {
      const [state, setState] = React.useState({ status: 'checking' })
      const port = React.useMemo(portOf, [])
      const [tick, setTick] = React.useState(0)
      React.useEffect(() => {
        let stop = false
        const run = async () => {
          try {
            const r = await fetch(`http://127.0.0.1:${port}/api/info`)
            if (!r.ok) throw new Error(String(r.status))
            const info = await r.json()
            if (!stop) setState({ status: 'up', info })
          } catch { if (!stop) setState({ status: 'down' }) }
        }
        run()
        const t = setInterval(run, 2000)
        return () => { stop = true; clearInterval(t) }
      }, [port, tick])
      return { ...state, port, refresh: () => setTick((n) => n + 1) }
    }

    // 像素头像：16×16，每格一个调色板编号
    function Avatar({ avatar, palette }) {
      const ref = React.useRef ? React.useRef(null) : { current: null }
      React.useEffect(() => {
        const g = ref.current?.getContext?.('2d')
        if (!g || !avatar) return
        g.clearRect(0, 0, 16, 16)
        for (let i = 0; i < 256; i++) {
          const v = parseInt(avatar[i], 16)
          if (v) { g.fillStyle = palette[v]; g.fillRect(i % 16, i >> 4, 1, 1) }
        }
      }, [avatar, (palette || []).join()])
      return h('div', { className: 'cbg-card' }, h('canvas', { ref, width: 16, height: 16, role: 'img', 'aria-label': '工牌上的像素头像' }))
    }

    function BadgeIcon({ size = 20 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('rect', { x: 5, y: 5, width: 14, height: 16, rx: 3 }), h('path', { d: 'M10 3h4v3h-4z' }),
        h('rect', { x: 8.5, y: 9, width: 4, height: 4, rx: 0.8 }), h('path', { d: 'M8.5 16.5h7M15 10h1M15 12.5h1' }))
    }

    // ---- 新工牌请求连接：屏幕上的 4 位码和这里一致才点“允许” ----
    function PairCard({ info, port, refresh }) {
      const list = info?.pairing || []
      const [err, setErr] = React.useState('')
      if (!list.length) return null
      const act = async (kind, code) => {
        setErr('')
        try {
          const r = await fetch(`http://127.0.0.1:${port}/api/pair/${kind}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CB-Local': '1' }, body: JSON.stringify({ code }) })
          if (!r.ok) throw new Error(String(r.status))
          refresh?.()
        } catch { setErr('没能完成操作。重启一次 Harness 后再试。') }
      }
      return h('section', { className: 'cbg-pair', role: 'alert' }, list.map((p) =>
        h('div', { key: p.code, className: 'cbg-pair-row' },
          h('span', { className: 'cbg-pair-code' }, p.code),
          h('div', { className: 'cbg-pair-msg' }, h('b', null, '有一块工牌请求连接'),
            h('small', null, '看看工牌屏幕上的 4 位数字，和这里一样才点“允许”；不是你的工牌点“拒绝”。')),
          h('div', { className: 'cbg-pair-actions' },
            h('button', { type: 'button', className: 'cbg-btn cbg-btn-olive', onClick: () => act('approve', p.code) }, '允许'),
            h('button', { type: 'button', className: 'cbg-btn cbg-btn-quiet', onClick: () => act('deny', p.code) }, '拒绝')))),
        err ? h('p', { className: 'cbg-pair-err' }, err) : null)
    }

    // ---- 工牌现在的样子 + 打开编辑页 ----
    function Stage({ status, info, port }) {
      const up = status === 'up'
      const p = up ? info.profile : null
      const d = up ? info.device : null
      const dev = !up ? ['', status === 'checking' ? '检查中' : '服务没在运行']
        : d.online ? ['ok', `工牌在线${d.battery >= 0 ? ` · 电量 ${d.battery}%` : ''}`]
        : d.last_seen_s === null ? ['warn', '工牌还没连接过'] : ['bad', '工牌离线']
      return h('section', { className: 'cbg-stage' },
        h(Avatar, { avatar: p?.avatar, palette: p?.palette }),
        h('div', { className: 'cbg-say' },
          h('div', null,
            h('div', { className: 'cbg-name-row' },
              h('p', { className: 'cbg-name' }, p ? p.name : '赛博工牌'),
              p?.handle ? h('span', { className: 'cbg-handle' }, p.handle) : null),
            h('p', { className: 'cbg-sub' }, p ? (p.title || '还没填职位') : '在电脑上改，工牌几秒后跟着变')),
          h('div', { className: 'cbg-meta-strip' },
            h('span', { className: 'cbg-meta-item' }, h('i', { className: `cbg-dot${dev[0] ? ` cbg-${dev[0]}` : ''}`, 'aria-hidden': true }), dev[1]),
            p ? h('span', { className: 'cbg-meta-item' }, `大字：${p.status}`) : null,
            p ? h('span', { className: 'cbg-meta-item' }, `皮肤：${p.theme}`) : null,
            up && info.memos?.total ? h('span', { className: 'cbg-meta-item' }, info.memos.left ? `便签还剩 ${info.memos.left} 条` : '便签都搞定了') : null),
          h('div', { className: 'cbg-hero-foot' },
            h('a', { className: `cbg-btn cbg-btn-lagoon${up ? '' : ' cbg-off'}`, href: `http://127.0.0.1:${port}`, target: '_blank', rel: 'noreferrer' }, '编辑我的工牌', h('span', { 'aria-hidden': true }, '↗'))),
          up ? null : h('p', { className: 'cbg-hint' }, status === 'checking' ? '正在检查服务…' : '工牌服务没在运行，编辑页暂时打不开。到“插件”里确认赛博工牌已启用，再重启一次 Harness。')))
    }

    function Chat() {
      const ok = canChat()
      return h('section', { className: 'cbg-sec' },
        h('div', { className: 'cbg-h2' }, h('b', null, '让 AI 帮你折腾'), h('span', null, '在对话里说，改好自动同步到工牌')),
        h('div', { className: 'cbg-ideas' }, ideas.map((c) =>
          h('button', { key: c.title, type: 'button', className: 'cbg-idea', disabled: !ok, onClick: () => startChat(c.prompt) }, h('b', null, c.title), h('small', null, c.sub)))),
        ok ? null : h('p', { className: 'cbg-hint' }, '这个版本的 Harness 不支持从这里开对话。点左上角“新会话”，直接说“帮我改一下赛博工牌”。'))
    }

    function Pond({ status, info }) {
      const d = status === 'up' ? info.device : null
      const first = status === 'up' && d.last_seen_s === null
      return h('section', { className: 'cbg-sec' },
        h('div', { className: 'cbg-h2' }, h('b', null, '摸鱼战绩'), h('span', null, '工牌联网时自动记到这里')),
        h('div', { className: 'cbg-nums' },
          h('div', { className: 'cbg-num' }, h('b', null, d ? d.today : '—'), h('small', null, '今天摸鱼')),
          h('div', { className: 'cbg-num' }, h('b', null, d ? d.touches : '—'), h('small', null, '累计摸鱼')),
          h('div', { className: 'cbg-num' }, h('b', null, d ? d.lucky : '—'), h('small', null, '摸到锦鲤'))),
        first ? h('div', { className: 'cbg-alert' }, '工牌还没连过这台电脑。在工牌首页长按 ▲ 进入蓝牙配网，用微信小程序“蓝牙配网-FoloToy AI PASSPORT”连上和电脑相同的 2.4G Wi-Fi；连上后工牌屏幕会出现 4 位配对码，本页最上方会出现“允许”按钮。') : null)
    }

    function Manual() {
      return h('section', { className: 'cbg-sec cbg-manual' },
        h('div', { className: 'cbg-h2' }, h('b', null, '工牌怎么按'), h('span', null, '▲ ▼ 是上下键，OK 是中间的键')),
        manual.map((g) => h('div', { key: g.title, className: 'cbg-manual-group' }, h('h3', null, g.title),
          h('table', { className: 'cbg-table' }, h('tbody', null, g.rows.map(([a, b], i) => h('tr', { key: i }, h('td', null, a), h('td', null, b)))))))
      )
    }

    function Page() {
      const s = useInfo()
      return h('div', { className: 'cbg-page' }, h('style', null, css),
        h('div', { className: 'cbg-wrap' },
          h(PairCard, { info: s.info, port: s.port, refresh: s.refresh }),
          h(Stage, s), h(Chat), h(Pond, s), h(Manual)))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        CTX = ctx
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: ID }, Page))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
          { name: 'sidebar.panellist', id: ID, order: 31, label: '赛博工牌' },
          (props) => h(BadgeIcon, { size: typeof props?.size === 'number' ? props.size : 20 })))
      },
    }
  },
})
