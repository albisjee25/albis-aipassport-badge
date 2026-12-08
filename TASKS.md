# TASKS：赛博工牌 DeepSeek Harness 插件 · 闪念模块迭代

- 关联产品与技术文档：`PRD.md` · `TechStack.md` · `prototype/workbench.html`
- Advisor 节点 (a) 审校状态：已审（通过，已吸收 T03/T04 装配归并、T05/T06 过渡与 e2e 旧断言同步、锁定文案「导出 WAV」及 `ctx.llm` 签名校准）

## 执行期假设登记表（ASM-xx）
> 执行期查不到文档或接口细节时，不向人提问，在此如实记录未知点与采纳的推荐方案，供 Phase 5 统一复核。

| 编号 | 关联任务 | 未知点 / 模糊处 | 采纳的推荐方案 | 影响范围 |
| :--- | :--- | :--- | :--- | :--- |
| ASM-01 | T03 | `ctx.llm.prepareCall` 与 `call.stream` 在宿主中的具体入参与 chunk 字段结构 | 按 `TechStack.md` 与 Advisor 节点(a)校准：优先调用 `await ctx.llm.prepareCall({ provider, model, maxTokens: 1000 }, signal)`（默认 `{ provider: 'deepseek-account', model: 'deepseek-flash' }`，并通过 `ctx.llm.listProviders?.()` 回退可用 provider），随后 `call.stream({ ...call.config, system, messages: [{ role: 'user', content }], signal })`；兼容 `chunk.type === 'text-delta' ? chunk.text : ''` 及单测 mock 简写 `{ text }` / `{ delta }` / `{ content }` / 字符串 chunk，异常显式写入 `entry.error` | `lib/capsule-ai.js` |
| ASM-02 | T06 | 待办短句弹窗计数器在「列宽 ≤40 但 UTF-8 字节 >71」（如多枚 4 字节 Emoji）时的显示文案 | 正常显示 `${Math.ceil(cols / 2)} / 20 字`（对齐原型）；若 `cols > 40 || bytes > 71` 均标红 `.modal-counter--over` 并禁用确认按钮，超字节时附带 `（超 71 字节）` 提示 | `assets/capsules-ui.js` |

## 串行任务清单

状态说明：`[ ]` 待执行 · `[x]` 已过审并本地提交 · `[!]` 第 5 轮审查仍未过，已熔断记录并本地提交

### 阶段 1：配置存储与依赖边界（对应 PRD 第 3.1 / 6 节）
- [x] **T01**：新增 `lib/settings.js` 并补充 `@deepseek-ai/schemastery` 依赖声明
  - 对应 AC：`AC-10`, `AC-12`
  - 涉及模块（`TechStack.md`）：`package.json`、`lib/settings.js`、`test/settings.test.js`
  - 要点：`package.json` 仅补充 `"@deepseek-ai/schemastery": "^3.18.1"`；实现 `SettingsStore` 原子写入 `0600` 权限 `settings.json`（`.tmp` + `chmodSync(0o600)` + `renameSync`）、空串清除、读取容错与 `maskKey()` 脱敏展示（严禁读取 `process.env.DEEPSEEK_API_KEY`）。
  - 验证命令：`node --test test/settings.test.js && npm test`
  - 审查记录 / 未决问题：无

### 阶段 2：闪念持久化与 Markdown 编译器（对应 PRD 第 3.2 / 3.3 节）
- [x] **T02**：扩展 `lib/capsules.js` 元数据模型、孤儿恢复、删除竞态防护与 `capsules.md` 编译
  - 对应 AC：`AC-03`, `AC-04`, `AC-05`, `AC-06`, `AC-12`
  - 涉及模块（`TechStack.md`）：`lib/capsules.js`、`test/capsules.test.js`
  - 要点：兼容旧 `index.json`（缺失 `status` 补 `pending`）；启动时将遗留 `transcribing`/`organizing` 孤儿重置为 `failed`（保留 `rawText`）；`updateEntry()` 校验 ID 仍存在防删除复活竞态；实现 `updateText(id, text)`、`markSyncedToMemo(id, memoText)`、`buildMarkdown(items, { date })`、`buildDays(items)` 并同步原子写入 `capsules.md`；消除既有空 `catch {}`。
  - 验证命令：`node --test test/capsules.test.js && npm test`
  - 审查记录 / 未决问题：无

### 阶段 3：云端转写与 AI 整理管道（对应 PRD 第 3.1 / 3.2 节）
- [ ] **T03**：新增 `lib/capsule-ai.js` 实现 Key 解析、云端 ASR 与 AI 整理队列
  - 对应 AC：`AC-02`, `AC-06`, `AC-10`, `AC-12`
  - 涉及模块（`TechStack.md`）：`lib/capsule-ai.js`、`test/capsule-ai.test.js`
  - 要点：实现 `createApiKeyResolver`（`settings.json` → `config.apiKey` → `ctx.credentials`，60s 缓存与 401/403 立即失效，严禁读 `process.env`）；实现 `CapsuleAI` 串行队列、DeepSeek `/v1/tools/asr` 转写（空文本标 `empty`）、`ctx.llm` 优先 / DeepSeek Chat 回退整理为 `text` + 双边界合法 `todoDraft`（整理失败保留 `rawText`）；通过单测完整覆盖。
  - 验证命令：`node --test test/capsule-ai.test.js && npm test`
  - 审查记录 / 未决问题：无

### 阶段 4：HTTP 接口契约、入口装配与对话工具（对应 PRD 第 3.2 / 3.3 / 3.4 / 3.5 节）
- [ ] **T04**：扩展 `lib/server.js` 与 `lib/tools.js`（`badge_capsules`），并完成 `index.js` 与 `scripts/dev-server.mjs` 装配
  - 对应 AC：`AC-02`, `AC-04`, `AC-05`, `AC-06`, `AC-07`, `AC-08`, `AC-09`, `AC-10`, `AC-11`, `AC-12`
  - 涉及模块（`TechStack.md`）：`lib/server.js`、`lib/tools.js`、`index.js`、`scripts/dev-server.mjs`、`test/e2e.test.js`
  - 要点：`POST /api/device/capsules` 落盘即返 200 后异步入队；`GET /api/capsules` 补全 `markdown`/`days`/`apiKeyStatus`；新增 `PUT /api/capsules/settings`、`GET /api/capsules/markdown`、`PATCH /api/capsules/:id`、`POST /api/capsules/:id/retry`（活跃队列判 409）、`POST /api/capsules/:id/to-memo`（双边界校验 + 10 条满 `MEMO_FULL_HAS_DONE`/`MEMO_FULL_ALL_OPEN` 409 冲突处理 + `nudgeDevice()`）；白名单路由 `/assets/*.css|js`；`lib/tools.js` 注册只读 `badge_capsules`；`index.js`（`inject`、`Config.apiKey` `role('secret')`、消除空 `catch`）与 `scripts/dev-server.mjs` 一次装配闭环；`client.js` 保持零改动。
  - 验证命令：`node --test test/e2e.test.js test/client.test.js && npm test`
  - 审查记录 / 未决问题：无

### 阶段 5：既有 Web 后台静态拆分（对应 PRD 第 3.1 / 全局红线）
- [ ] **T05**：将 `admin.html` 既有样式与脚本拆分为 `assets/admin.css`、`assets/preview.js`、`assets/admin.js`
  - 对应 AC：`AC-01`, `AC-12`
  - 涉及模块（`TechStack.md`）：`admin.html`、`assets/admin.css`、`assets/preview.js`、`assets/admin.js`
  - 要点：按职责拆分使每个文件均 `<= 1000` 行，消除存量空 `catch {}`；抽离 `assets/admin.css` 时剔除旧 `.cap-*` 样式（尤其 `.cap-fill` 的 `transition: width` 以过审 `validate.mjs` R10），`assets/admin.js` 对闪念渲染钩子采用可选调用（`window.renderCapsules?.()` / `window.refreshCapsules?.()`），`admin.html` 暂留旧 `#panelCapsules` 过渡节点保 T05 `test/e2e.test.js` 全绿；确保「工牌」「名片与便签」两个既有 Tab 逻辑与 1:1 预览表现完全零回归，并通过 `validate.mjs` 合规校验。
  - 验证命令：`node /Users/DoubleA/.gemini/config/skills/modern-macaron-design/scripts/validate.mjs admin.html assets/admin.css && npm test`
  - 审查记录 / 未决问题：无

### 阶段 6：闪念 Bento 工作台 UI 实现（对应 PRD 第 3.1 / 3.3 / 3.4 / 4 / 5 节）
- [ ] **T06**：实现非对称双栏 Bento 闪念工作台（`assets/capsules.css`、`assets/capsules-ui.js`、`admin.html`）并同步 `e2e.test.js` 文案断言
  - 对应 AC：`AC-01`, `AC-03`, `AC-04`, `AC-05`, `AC-06`, `AC-07`, `AC-08`, `AC-09`, `AC-10`, `AC-12`
  - 涉及模块（`TechStack.md`）：`admin.html`、`assets/capsules.css`、`assets/capsules-ui.js`、`assets/admin.js`、`test/e2e.test.js`
  - 要点：1:1 还原 `prototype/workbench.html` 与 `PRD.md` 第 5 节锁定文案（统一使用 `导出 WAV`、`立即拉取`、`语音 Key`、`导出 .md`、`同步到待办`、`已加入待办`；`.rec-track-fill` 不加 `transition: width`）：切「闪念」隐藏 `.preview-col` 居中展开 Bento 双栏，切回即恢复；左栏瑞士手记风「闪念清单」卡（唯一 `.mm-marker`、顶眉仅留「导出 .md」、安全 Markdown 渲染、点击正文或「编辑」原地多行修改保存、同步到待办、删除）；右上晴空蓝收音 KPI 与语音 Key 卡（即时保存/脱敏/清除）；右下独立「录音与原话转写」卡（默认只露未处理/处理中/失败/无语音，已整理默认折叠收起并支持展开回听/导出 WAV/重整理）；同步待办弹窗（双边界计数 + 满 10 条替换确认）与 `state.profile.memos` 实时联动；同步更新 `test/e2e.test.js:210-211` 旧文案断言。
  - 验证命令：`node /Users/DoubleA/.gemini/config/skills/modern-macaron-design/scripts/validate.mjs admin.html assets/admin.css assets/capsules.css && npm test`
  - 审查记录 / 未决问题：无

### 阶段 7：全链路 E2E 补齐与真实渲染交互自验证（对应 PRD 第 6 节）
- [ ] **T07**：补齐闪念全链路 E2E 测试并启动 `scripts/dev-server.mjs` 完成真实视口渲染与交互自检
  - 对应 AC：`AC-01` ~ `AC-12`
  - 涉及模块（`TechStack.md`）：`test/e2e.test.js`、`scripts/dev-server.mjs`
  - 要点：在 `test/e2e.test.js` 覆盖完整异步转写整理、语音 Key 脱敏读写、Markdown 导出/编辑/删除、待办直达/超长/满 10 条替换与拦截、`badge_capsules`、`assets` 路由及 `client.test.js` 零回归；实启 `dev-server.mjs` 在桌面（1280×800）与移动（390×844）视口、Daylight/Twilight 双主题下验证全部 UI 与交互链路。
  - 验证命令：`npm test && node /Users/DoubleA/.gemini/config/skills/modern-macaron-design/scripts/validate.mjs admin.html assets/admin.css assets/capsules.css`
  - 审查记录 / 未决问题：无
