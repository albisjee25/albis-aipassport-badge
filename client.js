// 赛博工牌的 Harness 界面（modern-macaron-design v1.2.0 · Daylight / Twilight 双主题）：
// 侧边栏入口 + Bento 总览页（配对审批、工牌主角卡、摸鱼战绩卡、AI 快捷指令、按键说明）。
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

    // 对话入口：改工牌内容、查闪念与调页面是这个插件的日常用法，助手用 badge_* 工具完成
    const ideas = [
      { title: '记一条待办', sub: '添加并同步至待办页', prompt: '用 badge_memo 帮我在工牌上记一条待办：' },
      { title: '换一套工牌风格', sub: '5 套风格 14 组配色', prompt: '先用 badge_get 看看我的赛博工牌，帮我挑一套合适的风格和配色用 badge_update 换上。我想要的风格感觉：' },
      { title: '换一套日常状态词', sub: '自定义 6 个状态词', prompt: '先用 badge_get 看看我当前的状态词，帮我按我的工作场景重新定制 6 个状态词（每个不超过 4 个字）并用 badge_update 更新。我的日常状态：' },
      { title: '换一条状态字', sub: '快速切换当前状态', prompt: '用 badge_set_status 把我工牌的状态换成：' },
      { title: '看看最近的闪念', sub: '汇总已整理的闪念清单', prompt: '用 badge_capsules 帮我读取并汇总最近整理的闪念清单，按主题提炼重点。' },
      { title: '开关工牌页面', sub: '自由裁剪要显示的副页', prompt: '先用 badge_get 查看我工牌当前开启的显示页面，再按我的需求用 badge_update 的 pages 参数调整要保留的副页。我想调整：' },
    ]

    // 6 款内置 24×24 像素精灵（与 admin.html / 固件保持 1:1 一致）
    const PIXEL_RECTS = [
      [[6,21,12,2,'#182028',0.35],[7,2,10,2,'#182028'],[5,4,14,4,'#182028'],[7,3,10,4,'#E52521'],[6,5,12,2,'#FF5247'],[5,8,14,7,'#182028'],[6,8,12,6,'#FFD6B0'],[7,10,4,3,'#182028'],[13,10,4,3,'#182028'],[11,11,2,1,'#182028'],[8,11,2,1,'#FFFFFF'],[14,11,2,1,'#FFFFFF'],[6,13,2,1,'#FF7B89'],[16,13,2,1,'#FF7B89'],[5,15,14,6,'#182028'],[6,15,12,5,'#2050E8'],[10,16,4,4,'#FFFFFF'],[11,17,2,2,'#E52521'],[18,15,4,5,'#182028'],[19,16,2,3,'#FFFFFF'],[19,17,2,1,'#FF9900']],
      [[6,21,12,2,'#182028',0.35],[5,3,4,4,'#182028'],[15,3,4,4,'#182028'],[6,4,2,3,'#E68A2E'],[16,4,2,3,'#E68A2E'],[4,6,16,9,'#182028'],[5,7,14,7,'#E68A2E'],[5,11,14,3,'#FFF3D6'],[8,10,8,4,'#FFF3D6'],[7,8,2,1,'#FFF3D6'],[15,8,2,1,'#FFF3D6'],[7,10,2,2,'#182028'],[15,10,2,2,'#182028'],[11,11,2,1,'#182028'],[6,12,2,1,'#FF7B89'],[16,12,2,1,'#FF7B89'],[5,15,14,6,'#182028'],[6,15,12,5,'#2050E8'],[9,15,1,3,'#E52521'],[14,15,1,3,'#E52521'],[10,17,4,3,'#FFFFFF']],
      [[6,21,12,2,'#182028',0.35],[5,3,4,4,'#182028'],[15,3,4,4,'#182028'],[6,4,2,2,'#FF7B89'],[16,4,2,2,'#FF7B89'],[4,6,16,9,'#182028'],[5,7,14,7,'#4B5775'],[4,9,16,4,'#182028'],[5,10,14,2,'#2EEBFF'],[7,10,2,1,'#182028'],[15,10,2,1,'#182028'],[10,13,4,1,'#FFFFFF'],[5,15,14,6,'#182028'],[6,15,12,5,'#323A52'],[8,15,8,1,'#E52521'],[11,16,2,2,'#FFE64D']],
      [[5,21,14,2,'#182028',0.35],[10,2,2,3,'#88EEFF'],[8,2,2,1,'#FFFFFF'],[12,2,2,1,'#FFFFFF'],[6,5,10,2,'#182028'],[4,7,14,10,'#182028'],[5,17,12,4,'#182028'],[18,10,4,6,'#182028'],[19,8,4,4,'#182028'],[18,11,3,4,'#2B7BFF'],[20,9,2,3,'#5CA2FF'],[6,6,10,10,'#2B7BFF'],[5,8,12,8,'#2B7BFF'],[7,7,7,2,'#6BB2FF'],[5,15,11,5,'#FFFDF5'],[7,16,1,3,'#B8D4FF'],[10,16,1,3,'#B8D4FF'],[13,16,1,3,'#B8D4FF'],[6,11,2,2,'#182028'],[6,11,1,1,'#FFFFFF'],[12,11,2,2,'#182028'],[12,11,1,1,'#FFFFFF'],[5,13,2,1,'#FF7B89'],[14,13,2,1,'#FF7B89'],[9,13,2,1,'#182028']],
      [[6,21,12,2,'#182028',0.35],[6,2,12,2,'#182028'],[4,4,16,12,'#182028'],[3,12,18,5,'#182028'],[6,3,12,4,'#F7EFC6'],[5,5,14,10,'#F7EFC6'],[4,13,16,3,'#E6D69C'],[8,4,6,1,'#FFFFFF'],[7,7,10,7,'#FFE6D4'],[7,7,4,2,'#F7EFC6'],[14,7,3,1,'#F7EFC6'],[8,10,2,2,'#2B5B84'],[8,11,2,1,'#6EC6FF'],[14,10,2,2,'#2B5B84'],[14,11,2,1,'#6EC6FF'],[7,12,2,1,'#FF8DA1'],[15,12,2,1,'#FF8DA1'],[11,12,2,1,'#D97A7A'],[5,15,14,6,'#182028'],[6,15,12,5,'#252B33'],[9,15,6,4,'#FFFFFF'],[11,15,2,5,'#116B3E'],[11,17,2,1,'#D8DEE9'],[7,17,2,2,'#116B3E']],
      [[6,21,12,2,'#182028',0.35],[1,5,4,14,'#182028'],[19,5,4,14,'#182028'],[2,6,2,12,'#2EEBFF'],[20,6,2,12,'#2EEBFF'],[4,5,2,2,'#FF3D7F'],[18,5,2,2,'#FF3D7F'],[6,3,12,12,'#182028'],[7,4,10,5,'#2EEBFF'],[8,5,6,1,'#B8FBFF'],[7,8,10,6,'#FFE6D4'],[8,10,2,2,'#182028'],[8,11,1,1,'#2EEBFF'],[14,10,2,2,'#182028'],[14,11,1,1,'#2EEBFF'],[7,12,1,1,'#FF7B89'],[16,12,1,1,'#FF7B89'],[6,15,12,6,'#182028'],[7,15,10,5,'#2D3342'],[10,15,4,4,'#FFFFFF'],[11,16,2,4,'#2EEBFF']],
    ]

    const K = (t) => h('span', { className: 'cbg-key' }, t)
    const manual = [
      { title: '日常页面', rows: [
        [[K('OK'), ' ', K('▼')], '切换已开启页面'],
        [['工牌页 ', K('▲')], '切换状态或心情'],
        [['工牌页 长按 ', K('▲')], '蓝牙配网'],
        [['名片页 ', K('▲')], '切换名片码'],
        [['待办页 ', K('▲')], '切换选中项'],
        [['待办页 长按 ', K('▲')], '标记完成'],
        [['闪念录音罐 ', K('▲')], '点按开始或停止录音'],
        [['长按 ', K('OK')], '息屏或唤醒'],
        ['静置 1 分钟', '自动返回工牌页'],
      ] },
      { title: '翻页器', rows: [
        [['正立 ', K('▲')], '切换计时档位'],
        [['正立 长按 ', K('▲')], '进入 180° 倒拿控场'],
        [['倒拿 ', K('OK')], '下一页'],
        [['倒拿 ', K('▼')], '上一页'],
        [['倒拿 ', K('▲')], '暂停或继续计时'],
        [['倒拿 长按 ', K('▲')], '重置计时'],
        [['倒拿 长按 ', K('OK')], '退出翻页器'],
      ] },
      { title: '摸鱼池', rows: [
        [['摸鱼池页 ', K('▲')], '下水'],
        [[K('OK'), ' ', K('▼')], '摸上下半池的鱼'],
        [[K('▲')], '撒鱼食'],
        ['麦克风吹气', '水面起风'],
        [['长按 ', K('OK')], '上岸'],
      ] },
    ]

    const LIGHT_VARS = `
  --ab-surface:#EEF3F7;
  --ab-surface-raised:#FFFFFF;
  --ab-surface-sunken:#E2E9F0;
  --ab-ink:#121B24;
  --ab-ink-muted:#475569;
  --ab-line:#D1DCE6;
  --ab-border:#607285;
  --ab-danger:#C81E1E;
  --ab-on-danger:#FFFFFF;
  --ab-tint-lead:#D8F0FC;
  --ab-rim-lead:#88C9E8;
  --ab-vivid-lead:#38B2EC;
  --ab-accent-lead:#0A6B94;
  --ab-on-accent-lead:#FFFFFF;
  --ab-marker-lead:rgba(56,178,236,0.34);
  --ab-marker-pool-lead:rgba(56,178,236,0.54);
  --ab-tint-olive:#DFF2DC;
  --ab-rim-olive:#92CE8A;
  --ab-vivid-olive:#68BC60;
  --ab-accent-olive:#2A6E31;
  --ab-on-accent-olive:#FFFFFF;
  --ab-tint-apricot:#FFE5D6;
  --ab-rim-apricot:#F4AC89;
  --ab-vivid-apricot:#FF8657;
  --ab-shadow-flat:0 1px 2px rgba(18,27,36,0.04);
  --ab-shadow-flat-hover:0 6px 20px rgba(18,27,36,0.06);
  --ab-focus-ring:0 0 0 2px #FFFFFF,0 0 0 4px #0A6B94;`

    const DARK_VARS = `
  --ab-surface:#101624;
  --ab-surface-raised:#192236;
  --ab-surface-sunken:#0B101B;
  --ab-ink:#F1F5FA;
  --ab-ink-muted:#9FB0C7;
  --ab-line:#25324B;
  --ab-border:#7A8FA8;
  --ab-danger:#F87171;
  --ab-on-danger:#101624;
  --ab-tint-lead:#132D42;
  --ab-rim-lead:#275E82;
  --ab-vivid-lead:#38BDF8;
  --ab-accent-lead:#4CC9FF;
  --ab-on-accent-lead:#0B101B;
  --ab-marker-lead:rgba(56,189,248,0.24);
  --ab-marker-pool-lead:rgba(56,189,248,0.40);
  --ab-tint-olive:#163326;
  --ab-rim-olive:#2C664A;
  --ab-vivid-olive:#4ADE80;
  --ab-accent-olive:#5AE68E;
  --ab-on-accent-olive:#0B101B;
  --ab-tint-apricot:#3A201B;
  --ab-rim-apricot:#7A4236;
  --ab-vivid-apricot:#FB923C;
  --ab-shadow-flat:0 1px 3px rgba(0,0,0,0.24);
  --ab-shadow-flat-hover:0 8px 24px rgba(0,0,0,0.36);
  --ab-focus-ring:0 0 0 2px #101624,0 0 0 4px #4CC9FF;`

    const css = `
.cbg-page{
  ${LIGHT_VARS}
  --ab-font-display:"Bricolage Grotesque","PingFang SC","Noto Sans SC",sans-serif;
  --ab-font-sans:"Plus Jakarta Sans","PingFang SC","Noto Sans SC",system-ui,sans-serif;
  --ab-font-mono:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
  height:100%;overflow:auto;box-sizing:border-box;padding:24px 24px 56px;
  background:var(--ab-surface);color:var(--ab-ink);
  font-family:var(--ab-font-sans);font-size:15px;line-height:1.6;text-align:left;
  -webkit-font-smoothing:antialiased;
}
@media (prefers-color-scheme:dark){
  .cbg-page{${DARK_VARS}}
}
.light .cbg-page,[data-theme="light"] .cbg-page,[data-theme="daylight"] .cbg-page{${LIGHT_VARS}}
.dark .cbg-page,[data-theme="dark"] .cbg-page,[data-theme="twilight"] .cbg-page{${DARK_VARS}}
.cbg-page *{box-sizing:border-box}
.cbg-wrap{max-width:960px;margin:0 auto;display:flex;flex-direction:column;gap:20px}

/* Pairing alert banner (companion apricot tint) */
.cbg-pair{
  padding:20px;border-radius:24px;
  background:var(--ab-tint-apricot);border:1px solid var(--ab-rim-apricot);
  box-shadow:var(--ab-shadow-flat);
  display:flex;flex-direction:column;gap:10px;
}
.cbg-pair-row{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.cbg-pair-code{
  font-family:var(--ab-font-mono);font-size:28px;line-height:1;font-weight:800;
  letter-spacing:0.14em;font-variant-numeric:tabular-nums;
  padding:10px 14px 10px 18px;border-radius:14px;
  background:var(--ab-surface-raised);border:1px solid var(--ab-rim-apricot);color:var(--ab-ink);
}
.cbg-pair-msg{flex:1;min-width:210px;display:flex;flex-direction:column;gap:2px}
.cbg-pair-msg b{font-size:15px;line-height:1.4;font-weight:700;color:var(--ab-ink)}
.cbg-pair-msg small{font-size:13px;line-height:1.45;font-weight:500;color:var(--ab-ink-muted)}
.cbg-pair-actions{display:flex;align-items:center;gap:8px}
.cbg-pair-err{margin:0;font-size:13px;line-height:1.4;font-weight:600;color:var(--ab-danger)}

/* Pure Flat Buttons (Z1: zero gradients, zero 3px bottom lip) */
.cbg-btn{
  appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:8px;
  height:40px;padding:0 16px;border-radius:14px;border:1px solid var(--ab-border);
  font-family:var(--ab-font-sans);font-size:14px;line-height:1.2;font-weight:700;letter-spacing:-0.005em;
  color:var(--ab-ink);background:var(--ab-surface-raised);text-decoration:none;cursor:pointer;white-space:nowrap;
  transition:transform 90ms cubic-bezier(0.2,0,0,1),background-color 150ms cubic-bezier(0.2,0,0,1),border-color 150ms cubic-bezier(0.2,0,0,1);
}
.cbg-btn:hover{background:var(--ab-surface-sunken)}
.cbg-btn:active{transform:scale(0.97)}
.cbg-btn:focus-visible{outline:none;box-shadow:var(--ab-focus-ring)}
.cbg-btn-lagoon{background:var(--ab-accent-lead);border-color:var(--ab-accent-lead);color:var(--ab-on-accent-lead)}
.cbg-btn-lagoon:hover{filter:brightness(1.06);background:var(--ab-accent-lead)}
.cbg-btn-olive{background:var(--ab-accent-olive);border-color:var(--ab-accent-olive);color:var(--ab-on-accent-olive)}
.cbg-btn-olive:hover{filter:brightness(1.06);background:var(--ab-accent-olive)}
.cbg-btn-quiet{background:transparent;border-color:transparent;color:var(--ab-ink-muted)}
.cbg-btn-quiet:hover{background:var(--ab-surface-sunken);color:var(--ab-ink)}
.cbg-btn.cbg-off{
  background:var(--ab-surface-sunken);color:var(--ab-ink-muted);border-color:var(--ab-line);
  opacity:0.65;pointer-events:none;
}

/* L0 Bento Top Row: Hero Stage + Pond KPI */
.cbg-bento-top{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:20px;align-items:stretch}

/* Lead Macaron Hero Card */
.cbg-stage{
  display:flex;align-items:center;gap:20px;padding:20px;border-radius:24px;
  background:var(--ab-tint-lead);border:1px solid var(--ab-rim-lead);
  box-shadow:var(--ab-shadow-flat);
}
.cbg-card{
  flex:none;width:124px;height:124px;padding:10px;border-radius:14px;
  background:var(--ab-surface-sunken);border:1px solid var(--ab-rim-lead);
  display:flex;align-items:center;justify-content:center;overflow:hidden;
}
.cbg-card img{width:100%;height:100%;object-fit:contain;display:block}
.cbg-card svg{display:block;width:100%;height:100%}
.cbg-card canvas{display:block;width:100%;height:100%;image-rendering:pixelated;border-radius:8px;background:#182028}
.cbg-say{flex:1;min-width:0;display:flex;flex-direction:column;gap:12px}
.cbg-name-row{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.cbg-name{
  margin:0;font-family:var(--ab-font-display);font-size:32px;line-height:1.12;font-weight:800;
  letter-spacing:-0.03em;color:var(--ab-ink);
}
.cbg-marker{position:relative;display:inline-block;z-index:0;padding:0 0.12em;margin:0 -0.04em}
.cbg-marker::before{
  content:"";position:absolute;left:-0.04em;right:-0.06em;bottom:0.04em;height:0.46em;z-index:-1;
  border-radius:3px 5px 4px 2px;
  background:linear-gradient(94deg,var(--ab-marker-pool-lead) 0%,var(--ab-marker-lead) 14%,var(--ab-marker-lead) 82%,var(--ab-marker-pool-lead) 100%);
  transform:skewX(-14deg) rotate(-0.8deg);pointer-events:none;
}
.cbg-marker-line{position:relative;display:inline-block;z-index:0}
.cbg-marker-line::after{
  content:"";position:absolute;left:-2px;right:-3px;bottom:-2px;height:6px;z-index:-1;
  border-radius:2px 4px 3px 2px;
  background:linear-gradient(92deg,var(--ab-marker-pool-lead) 0%,var(--ab-marker-lead) 18%,var(--ab-marker-lead) 84%,var(--ab-marker-pool-lead) 100%);
  transform:skewX(-16deg) rotate(-0.6deg);pointer-events:none;
}
.cbg-handle{font-family:var(--ab-font-mono);font-size:13px;line-height:1.4;font-weight:700;color:var(--ab-accent-lead)}
.cbg-sub{margin:4px 0 0;font-size:15px;line-height:1.5;color:var(--ab-ink-muted)}
.cbg-meta-strip{
  overflow:hidden;
  padding-top:10px;border-top:1px solid var(--ab-rim-lead);
  font-size:13px;line-height:1.4;font-weight:600;color:var(--ab-ink);
  font-variant-numeric:tabular-nums;
}
.cbg-meta-row{display:flex;flex-wrap:wrap;align-items:center;row-gap:6px;margin-left:-17px}
.cbg-meta-item{display:inline-flex;align-items:center;gap:5px;margin-left:8px;padding-left:8px;border-left:1px solid var(--ab-rim-lead)}
.cbg-meta-k{color:var(--ab-ink-muted);font-weight:500}
.cbg-dot{width:8px;height:8px;border-radius:999px;background:var(--ab-ink-muted);flex-shrink:0}
.cbg-dot.cbg-ok{background:var(--ab-vivid-olive)}
.cbg-dot.cbg-warn{background:var(--ab-vivid-apricot)}
.cbg-dot.cbg-bad{background:var(--ab-danger)}
.cbg-hero-foot{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.cbg-hint{margin:0;font-size:13px;line-height:1.45;font-weight:600;color:var(--ab-ink-muted)}

/* Neutral raised white Bento cards */
.cbg-sec{
  padding:20px;border-radius:24px;
  background:var(--ab-surface-raised);border:1px solid var(--ab-line);
  box-shadow:var(--ab-shadow-flat);
  display:flex;flex-direction:column;gap:16px;
}
.cbg-pond{justify-content:space-between}
.cbg-h2{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap}
.cbg-h2 b{font-family:var(--ab-font-display);font-size:20px;line-height:1.25;font-weight:700;letter-spacing:-0.02em;color:var(--ab-ink)}
.cbg-h2 span{font-size:13px;line-height:1.4;font-weight:600;color:var(--ab-ink-muted)}

/* Pond Bento KPI */
.cbg-pond-hero{display:flex;flex-direction:column;gap:4px}
.cbg-pond-hero b{
  font-family:var(--ab-font-display);font-size:44px;line-height:1.05;font-weight:800;
  letter-spacing:-0.035em;font-variant-numeric:tabular-nums;color:var(--ab-ink);
}
.cbg-pond-hero small{font-size:13px;line-height:1.4;font-weight:700;color:var(--ab-ink-muted)}
.cbg-nums{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border-top:1px solid var(--ab-line);padding-top:12px;gap:12px}
.cbg-num{display:flex;flex-direction:column;gap:2px}
.cbg-num + .cbg-num{padding-left:12px;border-left:1px solid var(--ab-line)}
.cbg-num b{
  font-family:var(--ab-font-display);font-size:24px;line-height:1.1;font-weight:800;
  letter-spacing:-0.025em;font-variant-numeric:tabular-nums;color:var(--ab-ink);
}
.cbg-num small{font-size:13px;line-height:1.4;font-weight:600;color:var(--ab-ink-muted)}
.cbg-steps{
  margin:0;padding:12px 14px;border-radius:14px;list-style:none;
  background:var(--ab-tint-apricot);border:1px solid var(--ab-rim-apricot);
  display:flex;flex-direction:column;gap:8px;
  font-size:13px;line-height:1.45;font-weight:600;color:var(--ab-ink);
}
.cbg-step{display:flex;align-items:baseline;gap:10px}
.cbg-step-num{font-family:var(--ab-font-mono);font-size:12px;font-weight:700;color:var(--ab-ink-muted);flex-shrink:0}

/* AI quick ideas grid */
.cbg-ideas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.cbg-idea{
  appearance:none;display:flex;flex-direction:column;gap:4px;text-align:left;
  padding:16px;border-radius:14px;border:1px solid var(--ab-line);background:var(--ab-surface-raised);
  color:var(--ab-ink);font:inherit;cursor:pointer;box-shadow:var(--ab-shadow-flat);
  transition:transform 150ms cubic-bezier(0.16,1,0.3,1),border-color 150ms cubic-bezier(0.2,0,0,1),box-shadow 150ms cubic-bezier(0.16,1,0.3,1);
}
.cbg-idea:hover:not(:disabled){
  transform:translateY(-2px);border-color:var(--ab-accent-lead);
  box-shadow:var(--ab-shadow-flat-hover);
}
.cbg-idea:active:not(:disabled){transform:scale(0.98)}
.cbg-idea:focus-visible{outline:none;box-shadow:var(--ab-focus-ring)}
.cbg-idea:disabled{background:var(--ab-surface-sunken);opacity:0.65;box-shadow:none;cursor:not-allowed}
.cbg-idea b{font-size:15px;line-height:1.4;font-weight:700;color:var(--ab-ink)}
.cbg-idea small{font-size:13px;line-height:1.45;font-weight:500;color:var(--ab-ink-muted)}

/* Manual sections & flat keycaps */
.cbg-manual-group{display:flex;flex-direction:column;gap:8px;padding-top:12px;border-top:1px solid var(--ab-line)}
.cbg-manual-group:first-of-type{padding-top:2px;border-top:0}
.cbg-manual h3{margin:0;font-size:15px;line-height:1.4;font-weight:700;color:var(--ab-ink)}
.cbg-table{width:100%;border-collapse:collapse}
.cbg-table td{padding:10px 0;border-top:1px solid var(--ab-line);vertical-align:middle;font-size:15px;line-height:1.45;color:var(--ab-ink)}
.cbg-table tr:first-child td{border-top:0}
.cbg-table td:first-child{width:190px;padding-right:16px;white-space:nowrap;font-size:13px;font-weight:600;color:var(--ab-ink-muted)}
.cbg-key{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:26px;height:24px;padding:0 7px;border-radius:6px;
  background:var(--ab-surface-sunken);border:1px solid var(--ab-line);
  font-family:var(--ab-font-mono);font-size:12px;line-height:1;font-weight:700;color:var(--ab-ink);
  margin:0 2px;vertical-align:baseline;
}

@media (max-width:760px){
  .cbg-bento-top{grid-template-columns:1fr}
}
@media (max-width:640px){
  .cbg-page{padding:16px 12px 48px}
  .cbg-wrap{gap:12px}
  .cbg-stage{flex-direction:column;align-items:flex-start}
  .cbg-ideas{grid-template-columns:minmax(0,1fr)}
  .cbg-table td:first-child{width:136px;white-space:normal}
}
@media (prefers-reduced-motion:reduce){
  .cbg-btn,.cbg-idea{transition:none}
  .cbg-btn:active,.cbg-idea:hover,.cbg-idea:active{transform:none}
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

    // 真实头像展示：优先内置插画/抠图照片 → 24×24 像素精灵 → 旧版 16×16 像素画兜底 → 扁平几何双色图标
    function Avatar({ profile, port }) {
      const ref = React.useRef ? React.useRef(null) : { current: null }
      const avatar = profile?.avatar
      const palette = profile?.palette
      const paletteKey = (palette || []).join()

      React.useEffect(() => {
        if (profile?.avatar_src || profile?.style_id === 3) return
        const g = ref.current?.getContext?.('2d')
        if (!g || !avatar) return
        g.clearRect(0, 0, 16, 16)
        for (let i = 0; i < 256; i++) {
          const v = parseInt(avatar[i], 16)
          if (v) { g.fillStyle = palette[v]; g.fillRect(i % 16, i >> 4, 1, 1) }
        }
      }, [avatar, paletteKey, profile?.avatar_src, profile?.style_id])

      if (profile?.avatar_src) {
        return h('div', { className: 'cbg-card' },
          h('img', { src: `http://127.0.0.1:${port}${profile.avatar_src}`, alt: '工牌头像' }))
      }
      if (profile?.style_id === 3) {
        const rects = PIXEL_RECTS[profile.pixel_preset || 0] || PIXEL_RECTS[0]
        return h('div', { className: 'cbg-card', style: { background: '#264882' } },
          h('svg', { viewBox: '0 0 24 24', shapeRendering: 'crispEdges', role: 'img', 'aria-label': '工牌上的像素精灵' },
            rects.map(([x, y, w, ht, fill, op], i) =>
              h('rect', { key: i, x, y, width: w, height: ht, fill, opacity: op }))))
      }
      if (avatar) {
        return h('div', { className: 'cbg-card' }, h('canvas', { ref, width: 16, height: 16, role: 'img', 'aria-label': '工牌上的像素头像' }))
      }
      return h('div', { className: 'cbg-card' }, h(BadgeIcon, { size: 56 }))
    }

    function BadgeIcon({ size = 20 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
        h('rect', { x: 4, y: 5, width: 16, height: 16, rx: 4, fill: 'currentColor', fillOpacity: 0.18 }),
        h('rect', { x: 9, y: 2.5, width: 6, height: 3.5, rx: 1.5, fill: 'currentColor' }),
        h('circle', { cx: 12, cy: 11.5, r: 2.8, fill: 'currentColor' }),
        h('rect', { x: 8, y: 16, width: 8, height: 2.2, rx: 1.1, fill: 'currentColor', fillOpacity: 0.72 }))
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
        } catch { setErr('操作失败 请重启 Harness 后重试') }
      }
      return h('section', { className: 'cbg-pair', role: 'alert' }, list.map((p) =>
        h('div', { key: p.code, className: 'cbg-pair-row' },
          h('span', { className: 'cbg-pair-code' }, p.code),
          h('div', { className: 'cbg-pair-msg' }, h('b', null, '新工牌请求连接'),
            h('small', null, '核对工牌屏幕 4 位数字一致后允许')),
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
      const dev = !up ? ['', status === 'checking' ? '检查中' : '服务未运行']
        : d.online ? ['ok', '在线']
        : d.last_seen_s === null ? ['warn', '未连接'] : ['bad', '离线']
      const themeTxt = p ? (p.palette_name ? `${p.theme} ${p.palette_name}` : p.theme) : ''
      const capTotal = Number(info?.capsules?.total) || 0
      const capPending = Number(info?.capsules?.devicePending) || 0
      const capTxt = capTotal > 0 && capPending > 0
        ? `${capTotal} 条 待传 ${capPending}`
        : (capTotal > 0 ? `${capTotal} 条` : (capPending > 0 ? `待传 ${capPending} 条` : ''))
      return h('section', { className: 'cbg-stage' },
        h(Avatar, { profile: p, port }),
        h('div', { className: 'cbg-say' },
          h('div', null,
            h('div', { className: 'cbg-name-row' },
              h('h1', { className: 'cbg-name' }, h('span', { className: 'cbg-marker' }, p ? p.name : '赛博工牌')),
              p?.handle ? h('span', { className: 'cbg-handle' }, p.handle) : null),
            h('p', { className: 'cbg-sub' }, p ? (p.title || '未填写职位') : '电脑编辑 同步到工牌')),
          h('div', { className: 'cbg-meta-strip' },
            h('div', { className: 'cbg-meta-row' },
              h('span', { className: 'cbg-meta-item' }, h('i', { className: `cbg-dot${dev[0] ? ` cbg-${dev[0]}` : ''}`, 'aria-hidden': true }), dev[1]),
              up && d.online && d.battery >= 0 ? h('span', { className: 'cbg-meta-item' }, h('span', { className: 'cbg-meta-k' }, '电量'), `${d.battery}%`) : null,
              p ? h('span', { className: 'cbg-meta-item' }, h('span', { className: 'cbg-meta-k' }, '状态'), p.status) : null,
              p ? h('span', { className: 'cbg-meta-item' }, h('span', { className: 'cbg-meta-k' }, '风格'), themeTxt) : null,
              up && info.memos?.total ? h('span', { className: 'cbg-meta-item' }, h('span', { className: 'cbg-meta-k' }, '待办'), info.memos.left ? `剩 ${info.memos.left} 条` : '已清空') : null,
              up && capTxt ? h('span', { className: 'cbg-meta-item' }, h('span', { className: 'cbg-meta-k' }, '闪念'), capTxt) : null)),
          h('div', { className: 'cbg-hero-foot' },
            h('a', { className: `cbg-btn cbg-btn-lagoon${up ? '' : ' cbg-off'}`, href: `http://127.0.0.1:${port}`, target: '_blank', rel: 'noreferrer' }, '编辑我的工牌', h('span', { 'aria-hidden': true }, '↗'))),
          up ? null : h('p', { className: 'cbg-hint' }, status === 'checking' ? '检查服务中' : '工牌服务未运行 请确认插件已启用并重启 Harness')))
    }

    function Pond({ status, info }) {
      const d = status === 'up' ? info.device : null
      const first = status === 'up' && d.last_seen_s === null
      const steps = [
        ['01', '首页长按 ▲ 进入蓝牙配网'],
        ['02', '微信搜索蓝牙配网连接同网络 2.4G Wi-Fi'],
        ['03', '核对顶部 4 位配对码并允许'],
      ]
      return h('section', { className: 'cbg-sec cbg-pond' },
        h('div', { className: 'cbg-h2' }, h('b', null, '摸鱼战绩')),
        h('div', { className: 'cbg-pond-hero' },
          h('b', null, h('span', { className: 'cbg-marker-line' }, d ? d.today : '—')),
          h('small', null, '今天摸鱼')),
        h('div', { className: 'cbg-nums' },
          h('div', { className: 'cbg-num' }, h('b', null, d ? d.touches : '—'), h('small', null, '累计摸鱼')),
          h('div', { className: 'cbg-num' }, h('b', null, d ? d.lucky : '—'), h('small', null, '摸到锦鲤'))),
        first ? h('ol', { className: 'cbg-steps' }, steps.map(([n, txt]) =>
          h('li', { key: n, className: 'cbg-step' },
            h('span', { className: 'cbg-step-num' }, n),
            h('span', null, txt)))) : null)
    }

    function Chat() {
      const ok = canChat()
      return h('section', { className: 'cbg-sec' },
        h('div', { className: 'cbg-h2' }, h('b', null, '让 AI 帮你折腾')),
        h('div', { className: 'cbg-ideas' }, ideas.map((c) =>
          h('button', { key: c.title, type: 'button', className: 'cbg-idea', disabled: !ok, onClick: () => startChat(c.prompt) }, h('b', null, c.title), h('small', null, c.sub)))),
        ok ? null : h('p', { className: 'cbg-hint' }, '当前 Harness 版本不支持快捷发起 请在左上角新建会话'))
    }

    function Manual() {
      return h('section', { className: 'cbg-sec cbg-manual' },
        h('div', { className: 'cbg-h2' }, h('b', null, '工牌怎么按')),
        manual.map((g) => h('div', { key: g.title, className: 'cbg-manual-group' }, h('h3', null, g.title),
          h('table', { className: 'cbg-table' }, h('tbody', null, g.rows.map(([a, b], i) => h('tr', { key: i }, h('td', null, a), h('td', null, b)))))))
      )
    }

    function Page() {
      const s = useInfo()
      return h('div', { className: 'cbg-page' }, h('style', null, css),
        h('div', { className: 'cbg-wrap' },
          h(PairCard, { info: s.info, port: s.port, refresh: s.refresh }),
          h('div', { className: 'cbg-bento-top' },
            h(Stage, s),
            h(Pond, s)),
          h(Chat),
          h(Manual)))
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
