# TechStack：赛博工牌 DeepSeek Harness 插件 · 闪念模块迭代

- 版本：v1.0
- 状态：已定稿
- 对应产品文档：[PRD.md](./PRD.md)
- 关联定稿原型：[prototype/workbench.html](./prototype/workbench.html)
- 代码仓库根目录：`badge-harness-plugin/`

## 1. 技术栈与核心依赖选型

- **运行时与语言**：Node.js >= 22（ESM `"type": "module"`），原生 `node:http` / `node:fs` / `node:dgram` / `node:crypto` / `node:test` / 全局 `fetch`、`FormData`、`Blob`。
- **依赖边界**：不引入任何第三方 ASR / LLM / 前端构建库；仅在 `package.json` `dependencies` 中补充 Harness 插件设置表单必需的 `"@deepseek-ai/schemastery": "^3.18.1"`（对齐同工作区 `homework-harness-plugin/package.json`，确保商店安装与本地 `link:` 安装时 Harness 设置页均稳定渲染带锁 `apiKey` 字段）。
- **AI 服务与用户自主 Key 接入（严禁读取本机环境变量）**：
  - **Key 解析顺序（绝不读取 `process.env.DEEPSEEK_API_KEY`）**：
    1. 插件本地设置文件 `~/.dsh/cyber-badge/settings.json` 中的 `apiKey`（用户在 Web 后台「闪念」Tab 即时填写，文件权限 `0600`，改完免重启立刻生效，清空即回退下一顺位）；
    2. DeepSeek Harness 插件设置页 `config.apiKey`（`index.js` `Config` 中声明 `role('secret')` 带锁字段）；
    3. DeepSeek Harness 凭据服务 `await ctx.credentials.resolve('DEEPSEEK_API_KEY')`（60s 缓存，401/403 立即失效）。
  - **云端 ASR**：`POST https://api.deepseek.com/v1/tools/asr`（`multipart/form-data`，字段名 `file`，16kHz 16bit PCM WAV，Bearer 用户自己的 Key），与同工作区 `homework-harness-plugin/lib/asr-deepseek.js` 协议一致。
  - **文本整理与待办短句提炼**：
    - 优先走 Harness 内置 `ctx.llm.prepareCall` + `call.stream`（复用用户在 DeepSeek Harness 里的登录态，非思考快速模式；默认路由 `{ provider: 'deepseek-account', model: 'deepseek-flash' }`，并通过 `ctx.llm.listProviders?.()` 动态回退至可用 DeepSeek provider 或首个可用 provider）。
    - 当脱离 Harness 独立运行（如 `scripts/dev-server.mjs` 或单测）且无 `ctx.llm` 时，使用同一份用户已填 Key 走 `POST https://api.deepseek.com/chat/completions`（模型 `deepseek-chat`，JSON 输出）。
- **数据存储**：本地文件系统（默认 `~/.dsh/cyber-badge/`）：
  - `settings.json`（权限 `0600`）：用户通过后台页面保存的 `apiKey`；
  - `capsules/capsule-*.wav`：16kHz 16bit 单声道原声 WAV；
  - `capsules/index.json`：结构化闪念元数据、转写/整理文本与同步状态（原子临时文件 `renameSync` 写入）；
  - `capsules/capsules.md`：由 `index.json` 确定性编译产出的纯干净 Markdown 清单（原子写入，供页面渲染、下载与外部工具读取）。
- **前端样式与设计规范**：
  - 严格沿用既有 **`modern-macaron-design` v1.2.0**（单源 `assets/tokens.css`，`lagoon` 晴空蓝主色，支持 `Daylight / Twilight` 双主题）；
  - 原生 HTML + CSS + Vanilla JS，零前端构建步骤；内置极简安全 Markdown 渲染器（白名单解析 `#`/`##`/`- `/**加粗**/`` `code` ``，默认全量 HTML 转义防 XSS）；
  - **编码期不启用 `gemini-frontend-design`**，严格按 Phase 3 定稿的 Artideck 原型与 `tokens.css` 落地。

## 2. 目录结构与模块边界

为遵守单文件 ≤1000 行工程红线（当前存量 `admin.html` 为 2935 行），将 `admin.html` 内联样式与脚本按职责拆分至已包含在 `package.json` `"files": ["assets"]` 中的 `assets/` 目录：

```text
badge-harness-plugin/
├── index.js                 # 插件入口：inject = { required: ['tools'], optional: ['llm', 'credentials'] }，Config 增 apiKey(secret)，装配 Settings + CapsuleStore + CapsuleAI
├── client.js                # 保持不变（本次不迭代侧边栏）
├── admin.html               # 纯 HTML 骨架（~240 行），加载 tokens.css / admin.css / capsules.css 与拆分后 JS
├── assets/
│   ├── tokens.css           # 既有 modern-macaron-design v1.2.0 变量（不改）
│   ├── admin.css            # 抽离既有工牌/名片/便签/全局顶栏样式（~890 行）
│   ├── capsules.css         # 闪念 Bento 双栏工作台、瑞士手记卡（含行内编辑）、右上状态/Key 卡、右下录音收件箱与同步待办弹窗样式（~290 行）
│   ├── preview.js           # 抽离既有纯 JS QR 编码器与 5 风格/副页 1:1 硬件预览渲染（~650 行）
│   ├── admin.js             # 抽离既有主状态、工牌/名片/便签编辑器与通用工具函数（~810 行）
│   └── capsules-ui.js       # 闪念 Bento 工作台 UI、安全 Markdown 渲染器、点击正文/按钮原地编辑、整体导出 .md、语音 Key 配置、待办弹窗（~480 行）
├── lib/
│   ├── settings.js          # SettingsStore：读写 0600 权限 settings.json，提供脱敏展示与原子更新（~60 行）
│   ├── capsules.js          # CapsuleStore：ADPCM→WAV、扩展元数据、崩溃孤儿恢复、删除竞态防护、buildMarkdown() 同步写 capsules.md
│   ├── capsule-ai.js        # CapsuleAI：用户 Key 解析（不含 process.env）、DeepSeek ASR、ctx.llm/Chat 整理与待办短句提炼、串行队列
│   ├── server.js            # 扩展闪念与语音 Key REST API、/assets/*.css|js 白名单静态路由
│   ├── tools.js             # 新增 badge_capsules 只读对话工具
│   ├── profile.js           # 复用 LIMITS / cutCols / displayCols（不改协议）
│   ├── store.js             # 复用 Store.update（不改协议）
│   └── ...                  # avatars.js / pairing.js / themes.js / vision.js（不改）
├── scripts/
│   └── dev-server.mjs       # 接入持久化 SettingsStore、CapsuleStore 与 CapsuleAI，支持本地无 Harness 联调
└── test/
    ├── capsules.test.js     # 覆盖元数据持久化、向后兼容旧 index.json、崩溃孤儿恢复、删除竞态、Markdown 编译与编辑删除
    ├── capsule-ai.test.js   # 覆盖 Key 解析（严格不读 process.env）、ASR+LLM 管道、错误保留 rawText、静音空文本与重试
    ├── e2e.test.js          # 覆盖完整 HTTP 链路、语音 Key 脱敏读写、Markdown 导出、同步待办（直达/超长/满10条）与 badge_capsules
    └── client.test.js       # 保持全绿零回归
```

- **复用与同步边界**：
  - 直接复用 `lib/capsules.js` 既有 `decodeImaAdpcm` / `buildWavBuffer` 与去重逻辑；
  - 直接复用 `lib/profile.js` 的 `LIMITS.memos`（10）、`LIMITS.memoCols`（40）、`LIMITS.memo`（71）、`displayCols`、`cutCols`，绝不另写一套字数统计；
  - 复用 `lib/server.js` 既有 `localOnly`、`originOk`、`nudgeDevice`、`HttpError` 与 Range 音频流逻辑；
  - `index.js` 在 `@deepseek-ai/schemastery` 加载失败时记录 `logger.warn`（消除静默空 `catch`）；
  - 拆分 `admin.html` 内联脚本至 `assets/*.js` 时同步消除存量空 `catch {}`（改为显式错误提示或 `console.warn`），避免触发 `workflow.mjs precommit` 拦截；
  - `index.js` 与 `test/e2e.test.js` 均改为 `registerTools(ctx, { store, capsules })`，并同步更新 `test/e2e.test.js` 中旧闪念标题断言以对齐新锁定文案。

## 3. 核心数据模型与持久化 Schema

### 3.1 `settings.json`（权限 `0600`）
```json
{
  "apiKey": "sk-..."
}
```
- 写入采用 `.tmp` + `chmodSync(0o600)` + `renameSync`；接口层永不返回明文 `apiKey`，只返回 `{ configured: boolean, source: 'settings' | 'config' | 'credentials' | 'none', masked: string }`（如 `sk-••••1234`）。

### 3.2 `index.json` 单条闪念结构（向下兼容既有字段）
```json
{
  "id": "cap_1750000100_1",
  "seq": 1,
  "deviceCapId": 7,
  "ts": 1750000100,
  "durationMs": 6400,
  "adpcmBytes": 25600,
  "wavBytes": 102444,
  "filename": "capsule-20261208-150400-1.wav",
  "status": "ready",
  "rawText": "嗯那个下午三点记得找设计过一下闪念原型确认一下复制按钮",
  "text": "下午三点与设计评审闪念原型，确认 Markdown 复制交互",
  "todoDraft": "三点与设计评审闪念原型",
  "error": "",
  "errorStage": "",
  "updatedAt": 1750000105,
  "syncedToMemo": false,
  "syncedMemoText": ""
}
```
- **旧数据兼容与崩溃恢复**：
  - 加载历史 `index.json` 时，缺失 `status` 的老条目自动规范化为 `status: 'pending'`（其余新字段补默认空值/false），在前端待处理区可见并可一键转写整理，不丢旧录音。
  - 若进程在处理途中中断，下次启动加载 `index.json` 时将遗留的 `transcribing` / `organizing` 孤儿状态自动重置为 `failed`（`error: '处理中断，请重试'`，保留已有 `rawText`），防止永久卡死。
  - **删除竞态防护**：`CapsuleStore` 更新单条处理结果/状态前必须校验该 `id` 仍存在于 `this.items` 中；若处理期间用户已删除该条目，直接丢弃回写结果，绝不复活已删记录。
- **状态流转**：
  - `pending` → `transcribing` → `organizing` → `ready`
  - `transcribing` 得到空字符串 → `empty`（不写入 `capsules.md`）
  - `transcribing` 异常 → `failed`（`errorStage: 'asr'`, `error: <原因>`）
  - `organizing` 异常 → `failed`（保留已转写的 `rawText`，`errorStage: 'organize'`, `error: <原因>`）
  - 手动触发重试：`/retry` 的 `409` 并发冲突仅依据内存活跃处理队列判定；若 `rawText` 已存在且未传 `forceAsr: true`，直接进入 `organizing`，否则从 `transcribing` 重跑。

### 3.3 `capsules.md` 编译规则（`buildMarkdown(items, { date })`）
- 过滤条件：`item.status === 'ready'` 且 `item.text.trim().length > 0`。
- 按本地时区日期 `YYYY-MM-DD` 倒序分组，组内按 `(ts desc, seq desc)` 排序；多行文本中的换行符归一为空格防破坏列表缩进。
- 生成格式：
  ```markdown
  # 闪念清单

  ## 2026-12-08

  - **15:04** 下午三点与设计评审闪念原型，确认 Markdown 复制交互
  ```
- 按日导出（指定 `date`）时返回该日片段（`## YYYY-MM-DD\n\n- **HH:MM** ...`）；无可用条目时返回空字符串 `""`，文件落盘同步清空。

## 4. 接口契约与 AC 映射表

| 模块 / 接口 | 输入 / 参数 | 输出 / 副作用 | 错误暴露策略（禁止吞错） | 对应 AC |
| :--- | :--- | :--- | :--- | :--- |
| `assets/admin.js` + `assets/capsules-ui.js` Tab 布局切换 | `state.tab === 'capsules'` | 隐藏 `.preview-col`，给 `.workspace` 加单栏居中修饰类；切回其他 Tab 立即恢复 | DOM 缺失直接抛错/控制台报错，不静默忽略 | AC-01, AC-12 |
| `POST /api/device/capsules` | 既有 `X-Device-Token`、`X-Capsule-*` 头与 ADPCM body | 立即解码落盘 WAV 并返回 `200 { ok, duplicate, id, count }`；非重复新条目异步调用 `capsuleAi.enqueue(entry.id)` | 空体返回 `400`；异步转写异常写入条目 `status='failed'` 与 `error` 并记日志 | AC-02, AC-06 |
| `CapsuleAI.process(id, { forceAsr })` | 条目 ID、可选强制重转写标志 | 依次执行 ASR（DeepSeek `/v1/tools/asr`）与 LLM 整理（`ctx.llm` 优先，回退 DeepSeek Chat），更新条目 `rawText`/`text`/`todoDraft`/`status` 并写盘 `capsules.md` | 缺 Key、HTTP 非 2xx、超时、返回非 JSON 均显式转为可读中文错误写入 `entry.error` 与 `errorStage`，并输出 `log.warn` | AC-02, AC-06, AC-10 |
| `GET /api/capsules` | 无（仅本机） | `200 { ok, capsules, markdown, days, devicePending, pulling, storageDir, apiKeyStatus }`；`days` 每项为 `{ date, count, markdown, itemIds }`，与该日 `markdown` 列表行按 `(ts desc, seq desc)` 严格 1:1 同序对应；`apiKeyStatus` 仅含 `{ configured, source, masked }` | 服务异常返回 `500 { detail }` | AC-03, AC-05, AC-10 |
| `PUT /api/capsules/settings` | `{ apiKey: string }`（仅本机 + `originOk` + `X-CB-Local: 1`） | 去首尾空白后写入 `0600` 权限 `settings.json`（空串代表清除），立即失效 Key 缓存并返回 `200 { ok, apiKeyStatus }`（仅脱敏信息） | 缺 `X-CB-Local: 1` 返回 `403`；非法 JSON 返回 `400`；写盘失败返回 `500 { detail }` | AC-10 |
| `GET /api/capsules/markdown` | `?date=YYYY-MM-DD`（可选）、`?download=1`（可选） | `200 text/markdown; charset=utf-8`；`download=1` 附 `Content-Disposition: attachment; filename="capsules.md"`（按日为 `capsules-YYYY-MM-DD.md`） | 非法日期格式返回 `400 { detail }`；无内容返回 `200` 空文本 | AC-05 |
| `PATCH /api/capsules/:id` | `{ text: string }`（仅本机 + `originOk`） | 校验非空并清理控制字符，更新 `entry.text`（若原为 `empty`/`failed` 允许人工补录并转 `ready`），重生成 `capsules.md`，返回 `200 { ok, entry, markdown, days }` | 不存在返回 `404`；空文本返回 `400 { detail }` | AC-04 |
| `DELETE /api/capsules/:id` | 路径 `:id`（仅本机 + `originOk`） | 删除 WAV、从 `index.json` 移除并重生成 `capsules.md`，返回 `200 { ok, capsules, markdown, days }` | 不存在返回 `404` | AC-04 |
| `POST /api/capsules/:id/retry` | 可选 `{ forceAsr?: boolean }`（仅本机 + `originOk`） | 重新入队执行转写/整理，返回 `200 { ok, entry }` | 不存在返回 `404`；条目在内存活跃队列中时返回 `409 { detail }` | AC-06 |
| `POST /api/capsules/:id/to-memo` | `{ text?: string, replaceDone?: boolean }`（仅本机 + `originOk`） | 未传 `text` 时若 `entry.text` 满足 `displayCols <= 40 && utf8Bytes <= 71` 直用，否则返回 `400` 需确认；校验 10 条上限，写入后按 `[!done && star, !done && !star, done]` 归一化排序、调用 `store.update({ memos })` + `nudgeDevice()`，标记 `syncedToMemo=true, syncedMemoText`，返回 `200 { ok, entry, profile, version }` | 空白返回 `400`；超 40 列或超 71 字节返回 `400 { detail }`；满 10 条含已完成且未传 `replaceDone` 返回 `409 { code: 'MEMO_FULL_HAS_DONE', detail }`；满 10 条全未完成返回 `409 { code: 'MEMO_FULL_ALL_OPEN', detail }` | AC-07, AC-08, AC-09 |
| `index.js` `Config` & `createApiKeyResolver` | `settings.json`、`config.apiKey`、`ctx.credentials`（严禁读 `process.env`） | 声明 `inject = { required: ['tools'], optional: ['llm', 'credentials'] }`；`Config.apiKey` 标 `role('secret')`；按「页面设置 → 插件设置 → Harness 凭据」解析 Key（60s 缓存，401/403 立即失效） | 凭据读取失败记录 `log.warn`；未配置时返回空字符串并由调用方显式报错 | AC-10 |
| `lib/tools.js` `badge_capsules` | `{ date?: string, limit?: integer }` | 返回整理后的 Markdown 清单与待处理条数汇总；`client.js` 零改动 | 无闪念返回清晰空态文案 | AC-11 |
| `GET /assets/*` 静态路由（`server.js`） | 白名单映射 `tokens.css` / `admin.css` / `capsules.css` / `preview.js` / `admin.js` / `capsules-ui.js` | 返回对应静态资源，禁止路径穿越 | 不在白名单返回 `404` | AC-12 |

## 5. 错误处理与关键路径日志规范

- **严禁静默吞错**：
  - 所有网络/AI 请求失败必须将具体错误码与人话原因写入 `entry.error`、`entry.errorStage` 并通过 `log.warn` 输出 `[badge][capsule]` 结构化前缀日志（含 `id`、`stage`、`status`、`message`），**绝不记录完整 API Key 明文**。
  - 前端所有 `fetch` 写操作失败必须读取服务端 `detail` 并展示红色 Toast 或行内报错，不允许空 `catch {}` 或假成功。
- **关键路径日志节点**：
  - `[badge][capsule] received id=... durationMs=...`
  - `[badge][capsule] asr ok/fail id=... chars=... err=...`
  - `[badge][capsule] organize ok/fail id=... via=ctx.llm|deepseek-chat err=...`
  - `[badge][capsule] to-memo id=... replacedDone=true|false`

## 6. 外部工具、环境变量与密钥文件清单

- **必需本地 CLI 工具**：`node`（>=22）、`git`、`npm`（仅在安装 `@deepseek-ai/schemastery` 时需要，单测离线无依赖亦可通过降级兼容）。
- **用户密钥存储（不依赖环境变量）**：
  - 运行时密钥由用户自己在 DeepSeek Harness 内填写（存 `~/.dsh/cyber-badge/settings.json` 权限 `0600`，或 Harness 插件设置 / 凭据库），**绝不读取 `process.env.DEEPSEEK_API_KEY`**，亦不在仓库内保存任何密钥文件。
  - `.gitignore` 已忽略 `.env`、`.env.*`、`SECRETS.local.md`、`*.pem`、`*.key`、`.workflow-tmp/`。

## 7. 构建、测试与自验证命令

- **单元测试与集成测试命令**：
  ```bash
  node --test test/*.test.js
  ```
- **单文件行数与规则校验命令**：
  ```bash
  node /Users/DoubleA/.gemini/config/plugins/ai-dev-workflow/skills/ai-dev-workflow/scripts/workflow.mjs precommit .
  ```
- **本地启动与 UI 真实渲染自验证**：
  ```bash
  node scripts/dev-server.mjs 8797
  ```
  浏览器打开 `http://127.0.0.1:8797`，切换至「闪念」Tab，在桌面（1280×800）与移动（390×844）视口、Daylight / Twilight 双主题下实测：隐藏硬件壳、语音 Key 填写/脱敏/清除、整理清单渲染、展开原声与原话、编辑正文、Markdown 源码切换与复制导出、≤40 列/71 字节直达与超长确认同步待办、满 10 条边界提示，以及切回「工牌」「名片与便签」Tab 零回归。
