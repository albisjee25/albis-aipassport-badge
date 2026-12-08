# 交付与验收报告：赛博工牌插件 · 闪念模块迭代

- 日期：2026-12-08
- 关联文档：[PRD.md](../PRD.md) · [TechStack.md](../TechStack.md) · [TASKS.md](../TASKS.md) · [prototype/workbench.html](../prototype/workbench.html)
- 最新本地 Commit：`9f42e77 test(e2e): complete full capsules E2E coverage and UI verification (T07)`（共 7 个串行任务本地 commit：`341f619..9f42e77`）
- 远端推送状态：未推送（等待人类黑盒验收后确认 `git push`）

## 1. 验收标准逐条核对表（对照 `PRD.md`）

| AC 编号 | 验收条件摘要 | 实现状态 | 自验证方式与证据 |
| :--- | :--- | :---: | :--- |
| AC-01 | 切到「闪念」Tab 隐藏左侧硬件预览，呈现非对称双栏 Bento；切回其他 Tab 恢复预览 | 通过 | `dev-server.mjs` + Chrome 1280×800 / 390×844 双视口实测通过，零横向溢出 |
| AC-02 | 设备上传 ADPCM 落盘即返 200；后台异步 ASR + LLM 整理并刷新 `capsules.md` | 通过 | `npm test`（`test/capsule-ai.test.js` + `test/e2e.test.js` 全绿） |
| AC-03 | 左栏独立「闪念清单」手记卡纯净展示整理正文；右下独立「录音与原话转写」默认仅露待处理/失败，已整理折叠收起 | 通过 | Chrome 实测 + `validate.mjs` R1–R11 PASS |
| AC-04 | 点击正文或「编辑」原地修改保存，或删除条目，同步持久化至 `index.json` 与 `capsules.md` | 通过 | `test/capsules.test.js` + `test/e2e.test.js` + Chrome 交互实测 |
| AC-05 | 磁盘 `capsules.md` 与 `GET /api/capsules/markdown?download=1` 严格为干净格式；顶眉仅留「导出 .md」（无源码切换/复制按钮/路径底栏），防 XSS | 通过 | `test/capsules.test.js` + `test/e2e.test.js` + Chrome 实测 |
| AC-06 | 缺 Key、ASR 失败、LLM 失败、静音空语音显式暴露中文原因不丢 WAV；整理失败保留 `rawText`；支持「重试」恢复且活跃队列返回 409 | 通过 | `test/capsule-ai.test.js` + `test/e2e.test.js` |
| AC-07 | ≤40 列且 ≤71 字节闪念点击「同步到待办」直达写入并按 `[星标未完成, 普通未完成, 已完成]` 排序、`nudgeDevice()`、标记「✓ 已加入待办」 | 通过 | `test/e2e.test.js` + Chrome 跨 Tab 联动实测 |
| AC-08 | 超长闪念点击「同步到待办」弹出确认框预填 `todoDraft`、双边界实时校验并同步工牌 | 通过 | `test/e2e.test.js` + Chrome 实测 |
| AC-09 | 待办满 10 条时含已完成返回 `409 MEMO_FULL_HAS_DONE` 确认后替换；10 条全未完成返回 `409 MEMO_FULL_ALL_OPEN` 零覆盖 | 通过 | `test/e2e.test.js` 覆盖双分支断言 |
| AC-10 | 严禁读取 `process.env.DEEPSEEK_API_KEY`；按 `settings.json (0600)` → `Config.apiKey (secret)` → `ctx.credentials` 解析；仅返脱敏态；`package.json` 仅增 `@deepseek-ai/schemastery` | 通过 | `settings.json`、`Config.apiKey` 与 `ctx.credentials`（字符串及 `{ value }` 对象形态）均通过单测与 E2E；`index.js` `inject` 已改为 Cordis v4 数组声明 |
| AC-11 | `badge_capsules` 对话工具支持按日期/条数返回整理后的 Markdown；`client.js` 零改动 | 通过 | `test/e2e.test.js` + `test/client.test.js` 8/8 全绿 |
| AC-12 | `npm test` 42/42 全绿；`validate.mjs` R1–R11 PASS；单文件最大 889 行（≤1000）；`precommit` / `postflight` 全绿 | 通过 | Coordinator 亲手复跑 `npm test`（42/42）、`validate.mjs` 与 `workflow.mjs postflight` 全部 PASS |

## 2. 终审与回归修复状态
- Advisor 节点(d)原判定 `READY_WITH_RISKS`，随后已于 T08 回归修复两项宿主接入问题：
  1. `index.js` `inject` 从 `{ required, optional }` 对象改为 Cordis v4 数组 `['tools', 'llm', 'credentials']`，确保宿主正常调用 `apply()` 启动 `8797` 服务；
  2. `lib/capsule-ai.js` 第 3 顺位 `ctx.credentials.resolve('DEEPSEEK_API_KEY')` 兼容纯字符串与 `{ value: 'sk-...' }` 对象返回形态并补齐单测。
- 当前状态：**阻塞与第 3 顺位对象兼容风险已全部清零**，等待人类黑盒验收。

## 3. `[!]` 熔断遗留条目
无 `[!]` 遗留条目（7 条任务全部在 1–2 轮内通过 `reviewer` 审查）。

## 4. 执行期假设复核表（来自 `TASKS.md`）

| 编号 | 未知点 | AI 采纳的推荐方案 | 是否需要人工改拍板 |
| :--- | :--- | :--- | :---: |
| ASM-01 | DeepSeek Harness 宿主 `ctx.llm.prepareCall` / `call.stream` 参数与流式块格式 | 按同工作区 `homework-harness-plugin/lib/llm.js` 约定调用 `{ provider, model, maxTokens }` + `listProviders()` 回退，兼容 `text-delta` 与字符串分片；无 `ctx.llm` 时自动回退 DeepSeek Chat API | 否（真机接入 Harness 实测一次即可） |
| ASM-02 | 待办弹窗遇到 `displayCols <= 40` 但 UTF-8 超过 71 字节（如大量多字节 Emoji）时的计数显示 | 常规文本保持原型 `X / 20 字`；仅触发 71 字节红线时追加 `（超 71 字节）` 并禁用确认按钮，防止写入后被固件静默截断 | 否（低风险防截断保护） |

## 5. 人类小白视角黑盒实测指引

### 本地启动步骤
```bash
cd /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin
node scripts/dev-server.mjs 8797
```
打开浏览器访问：http://127.0.0.1:8797 （或重启 DeepSeek Harness 后从插件页进入）

### 推荐优先测试路径
1. **布局与视觉还原（`AC-01` / `AC-03`）**：
   - 点顶部「闪念」Tab，确认左侧工牌硬件预览壳消失，画面变为「左宽瑞士手记卡片 + 右上晴空蓝状态卡 + 右下录音与原话转写卡」；切浅色/深色主题观察质感；切回「工牌」「名片与便签」确认硬件预览正常恢复。
2. **用户自主填「语音 Key」与录音转写（`AC-02` / `AC-06` / `AC-10`）**：
   - 确认未填 Key 时右上晴空蓝卡片里露出「填写你自己的 API Key」输入框，填完自己的 DeepSeek API Key 点「保存」，核对变为脱敏 `sk-••••xxxx` 且立刻生效；
   - 在工牌录 1–2 条语音点「立即拉取」，观察右下录音卡先显示处理中，完成后自动进入左侧「闪念清单」手记卡，同时该条录音自动折叠进「展开已整理录音（N 条）▾」。
3. **原地修改整理内容、导出 `.md` 与核对原声（`AC-03` / `AC-04` / `AC-05`）**：
   - 直接点击左侧手记卡里任意一条整理正文改几个字并点「保存修改」，刷新网页确认保存生效；
   - 点右上角「导出 .md」打开下载的 `capsules.md`，检查格式干净无多余注释；
   - 点右下「展开已整理录音（N 条）▾」，试听原声、拖动进度条、点「重整理」与「导出 WAV」。
4. **同步到工牌待办的三类边界（`AC-07` / `AC-08` / `AC-09`）**：
   - 悬停到 ≤20 字闪念点「同步到待办」，确认直接标绿 `✓ 已加入待办` 且切到「名片与便签」立即可见；
   - 对超过 20 字的长闪念点「同步到待办」，确认弹出预填短句框与字数计数；
   - 待办凑满 10 条（先留 1 条已勾完成，再试全未完成），验证「替换最早已完成项」弹窗和「均未完成禁止覆盖」提示。
5. **Harness 对话助手联动（`AC-11`）**：
   - 在 DeepSeek Harness 聊天框问助手「帮我看看工牌最近的闪念清单」，验证 `badge_capsules` 正确返回整理后的 Markdown 清单。

## 6. 验收通过后的收尾确认
- [x] 已修复 `index.js` `inject` 数组声明与 `lib/capsule-ai.js` `ctx.credentials` 返回对象兼容（T08）
- [ ] 黑盒实测通过，无阻断体验问题
- [ ] 确认释放 Swarm Workers 并决定是否执行 `git push`
