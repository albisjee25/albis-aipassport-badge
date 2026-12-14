# TechStack：赛博工牌 V1.2 收尾迭代（插件 v1.3.0 + 固件 V1.2）

- 版本：v1.2
- 状态：已定稿（已通过 Phase 2 Advisor 跨文档交叉校验）
- 对应产品文档：[PRD.md](./PRD.md)
- 关联原型：[prototype/workbench.html](./prototype/workbench.html)
- 涉及代码仓库：
  - 插件主仓（`ai-dev-workflow` 事实源根）：`/Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin`
  - 固件协仓（分支 `feature/cyber-badge`）：`/Users/DoubleA/Desktop/CC/AIpassport/ai-passport-badge`

## 1. 技术栈与核心依赖选型

- **插件端（`badge-harness-plugin`）**：Node.js >= 22（ESM `"type": "module"`），原生 `node:http` / `node:fs` / `node:test`，`@deepseek-ai/schemastery`（既有依赖，无新增第三方库）。
- **前端样式与设计规范**：沿用既有 `modern-macaron-design` v1.2.0（`assets/tokens.css`，固定 `lagoon` 晴空蓝，`Daylight / Twilight` 双主题，纯扁平卡片、零渐变、零 3px 底唇，单 Tab 仅 1 处 `.mm-marker`）；原生 HTML/CSS/Vanilla JS，编码期不启用 `gemini-frontend-design`。
- **固件端（`ai-passport-badge`）**：C11（主机单测 `cc -std=c11 -Wall -Wextra -Werror`）+ ESP-IDF 5.5.3（`/Users/DoubleA/esp/esp-idf-v5.5.3`，目标 `esp32c3`，8 MB Flash，无 PSRAM，LVGL 9，NVS 命名空间 `"badge"`）。
- **仓库布局红线**：固件仓 `tools/check_repo.py` 的 `ROOT_MARKDOWN_ALLOWLIST` 严格禁止在 `ai-passport-badge/` 根目录新增 `PRD.md`/`TechStack.md`/`TASKS.md`，因此所有 `ai-dev-workflow` 文档与 `TASKS.md` 均保存在 `badge-harness-plugin/`。

## 2. 目录结构与模块边界

```text
badge-harness-plugin/
├── package.json              # version 1.2.0 -> 1.3.0
├── admin.html                # 左侧 .preview-col 壳体正下方整合「显示页面」.page-dock（不加 .mm-marker）
├── client.js                 # 侧边栏：状态条加闪念计数、6 张对称 AI 快捷卡、完整 6 页按键说明
├── assets/
│   ├── admin.css             # .page-dock 与 2×3 紧凑整格开关芯片样式（保持 <= 1000 行）
│   └── admin.js              # 渲染 6 页面紧凑开关、交互切换 state.profile.page_mask 与 dirty 状态（<= 1000 行）
├── lib/
│   ├── themes.js             # 新增导出 PAGE_ITEMS（6 页元数据）
│   ├── profile.js            # 移除 answers/cards；新增 PAGE_MASK_HOME/ALL、sanitizePageMask、page_mask 同步
│   ├── server.js             # /api/meta 增返回 pages: PAGE_ITEMS
│   └── tools.js              # describe() 展示已开启页面；badge_update 增可选 pages 对象参数
└── test/
    ├── profile.test.js       # 校验 page_mask、移除 answers/cards、1:1 对齐 cb_model.h 宏
    ├── client.test.js        # 校验闪念计数、6 张快捷卡、6 页按键说明与零阅读标点红线
    └── e2e.test.js           # 校验 /api/meta pages、/api/device/profile page_mask 与 badge_update pages

ai-passport-badge/
├── main/
│   ├── cb_answers.h / .c     # [物理删除]
│   ├── CMakeLists.txt        # 移除 cb_answers.c
│   ├── cb_model.h / .c       # _reserved_legacy[321] 保 sizeof==1996；新增 CB_PAGE_MASK_* / cb_page_mask_sanitize / cb_nav_step
│   ├── cb_store.h / .c       # 新增 cb_store_page_mask()（缺省 0x3F）/ cb_store_set_page_mask()
│   ├── cb_net.h / .c         # 移除 cards 解析；解析 page_mask 并提供 cb_net_take_page_mask()（<= 1000 行）
│   ├── cb_ui.h / .c          # 移除 CB_PAGE_ANSWER、cb_ui_answer_* 及答案之书构建与定时器（不重构无关样式）
│   ├── cb_capsule_codec.h/.c # 新增纯 C 音频质检 cb_audio_qc_t / cb_preproc_process_qc / cb_audio_qc_bad
│   ├── cb_capsule.h / .c     # 新增 CB_CAP_RES_SAVED_WARN；异常时仍照常保存 Flash 槽位
│   └── main.c                # 移除答案之书分支；接入 s_page_mask 动态翻页与风格 03 回退；接入闪念质检 Toast（<= 1000 行）
├── tests/
│   ├── test_cb_answers.c     # [物理删除]
│   ├── test_cb_model.c       # 断言 sizeof(cb_profile_t)==1996；覆盖 page_mask 与 cb_nav_step 全边界
│   ├── test_cb_capsule_codec.c # 覆盖静音、正常语音、短促说话+长停顿、削波爆音 4 类质检用例
│   └── test_cb_font_coverage.py # 移除扫描 main/cb_answers.c
└── tools/
    ├── validate.sh           # 移除 test_cb_answers 编译运行
    └── ui_preview/CMakeLists.txt # 移除 cb_answers.c
```

- **单文件行数与存量文件说明**：`badge-harness-plugin/` 全部代码文件必须严格 `<= 1000` 行；`ai-passport-badge/main/main.c` 与 `main/cb_net.c` 须保持 `<= 1000` 行；存量 `ai-passport-badge/main/cb_ui.c` 原为 3205 行（删除答案之书后约 3120 行），严禁为凑行数重构无关样式代码，固件仓以 `./tools/validate.sh` 作为最终硬门禁。

## 3. 核心数据模型与持久化 Schema

### 3.1 `cb_profile_t` 1996 字节兼容布局（`ai-passport-badge/main/cb_model.h`）
- 原结构体偏移 `1672` 处为 `char cards[8][40]; uint8_t card_count;`（321 字节 + 3 字节尾对齐 = 324 字节，总长 `1996` 字节）。
- 替换为 `uint8_t _reserved_legacy[321];`，确保 `sizeof(cb_profile_t) == 1996` 不变，`cb_store_load_profile()` 的 `len == sizeof *p` 校验对存量设备 100% 向前兼容。

### 3.2 `page_mask` 6 页面位掩码协议（双端 1:1 对齐）
| Bit | 掩码值 | 固件枚举 (`cb_page_t`) | 插件 Key (`PAGE_ITEMS`) | 显示名 | 约束 |
| :---: | :---: | :--- | :--- | :--- | :--- |
| 0 | `0x01` | `CB_PAGE_ID` (0) | `home` | 工牌首页 | 常驻锁定恒为 1 |
| 1 | `0x02` | `CB_PAGE_QR` (1) | `qr` | 名片码 | 默认开 |
| 2 | `0x04` | `CB_PAGE_MEMO` (2) | `memo` | 待办便签 | 默认开 |
| 3 | `0x08` | `CB_PAGE_CAPSULE` (3) | `capsule` | 闪念录音罐 | 默认开 |
| 4 | `0x10` | `CB_PAGE_PRESENTER` (4) | `presenter` | 翻页器 | 默认开 |
| 5 | `0x20` | `CB_PAGE_POND` (5) | `pond` | 摸鱼池 | 默认开 |

- 宏与常量：`CB_PAGE_MASK_HOME = 0x01u`，`CB_PAGE_MASK_ALL = 0x3Fu`（63）。
- 归一化规则：`(mask & 0x3F) | 0x01`。插件 `sanitizePageMask(v, fallback = 0x3F)` 须区分数值 `0`（归一化为 `0x01`，严禁用 `Number(v) || 0x3F`）与 `undefined`/`null`/`NaN`（回退 `fallback`）。
- Web 后台 `assets/admin.css` 为 `.page-dock` 内紧凑 2×3 `.page-chip` 与微开关轨 `.page-chip__track > .page-chip__thumb` 使用纯扁平 `tokens.css` 变量（仅用 `transform` / `background-color` / `border-color` 过渡，禁止裸 hex 与 `transition: width/height/left`）。
- 固件 NVS 存储：独立键 `"pages"`（`u8`）存于 `"badge"` 命名空间；读取时若键不存在（`nvs_get_u8 != ESP_OK`）必须返回默认值 `CB_PAGE_MASK_ALL`（`0x3F`），不改 `cb_profile_t` 结构。

### 3.3 闪念本地收音质检算法（`cb_capsule_codec.h/.c`）
- 结构体 `cb_audio_qc_t` 包含已提交统计字段（`committed_frames`、`active_frames`、`loud_frames`、`peak_mean`）与 `CB_QC_TAIL_FRAMES = 8`（160ms）尾部环形缓冲（缓存最近 8 帧的 `mean` / `is_active` / `is_loud`）。
- 在预热 10 帧（200ms）丢弃后、首帧 20ms 淡入前，对每帧 320 样本（20ms @ 16kHz）计算：
  - 去直流前原始 ADC 轨削波计数 `raw_clip = count(|x| >= 28000)`；
  - 一阶高通去直流后计算 `mean = abs_sum / sample_count` 与 `post_clip = count(|y| >= 26000)`；
  - `is_active = (mean >= 300u)`；`is_loud = (raw_clip >= 12u || post_clip >= 12u || mean >= 6200u)`（对齐 `cb_sound.c` 实机 `BLOW_LEVEL = 5200` 吹麦量程）；
  - 新帧写入 8 槽环形队列，队列满时将最老帧提交进 `committed_frames / active_frames / loud_frames / peak_mean`。
- 结束提交 `cb_audio_qc_finish(cb_audio_qc_t *qc, bool manual_stop)`：
  - 15 秒自动结束（`manual_stop == false`）：将尾部环形缓冲剩余全部帧刷入统计；
  - 按键手动结束（`manual_stop == true`）：丢弃末尾 4–8 帧（80–160ms，仅当 `committed_frames < 12` 时从最早缓冲帧补齐至最多 12 帧），彻底消除按 `UP` 停止键的微动咔哒与手指触壳声污染。
- `cb_audio_qc_bad(qc)` 判定（`committed_frames > 0`）：满足以下任一即返回 `true`：
  - 过小：`active_frames < 6u`（有效人声累计不足 `120ms`）或 `(committed_frames >= 50u && active_frames * 20u < committed_frames && peak_mean < 450u)`；
  - 过吵：`loud_frames >= 8u`（累计 `>= 160ms` 吹麦/硬削波，即使吹麦后停顿再按停止键仍可检出）或 `loud_frames * 5u >= committed_frames`。
- 录音结束处理：`rec_ms >= CB_CAP_MIN_MS` 时无论 `cb_audio_qc_bad` 真假都**照常写 Flash 槽位**；为真返回 `CB_CAP_RES_SAVED_WARN`，否则返回 `CB_CAP_RES_SAVED`，日志打印 `frames/active/loud/peak/manual/qc_warn` 便于核验。

## 4. 接口契约、外部协议实查与 AC 映射表

| 模块 / 接口 | 输入 / 参数 | 输出 / 副作用 | 错误暴露策略（禁止吞错） | 对应 AC |
| :--- | :--- | :--- | :--- | :--- |
| 固件 `cb_profile_t` & 清理答案之书 | NVS `"profile"` blob | 删除 `cb_answers.*`/`CB_PAGE_ANSWER`，`_reserved_legacy[321]` 保 `sizeof==1996` | `test_cb_model.c` 强断言 `sizeof == 1996`；`validate.sh --static` 拦截缺字与死引用 | AC-01, AC-08 |
| 固件 `cb_page_mask_sanitize` / `cb_nav_step` / `cb_store_page_mask` | `cur_page`, `step`, `page_mask` | 归一化掩码、NVS `"pages"` 缺省 `0x3F`、动态跳页、关闭当前页回首页、03 风格无名片页回退切配色 | Host 单测覆盖全开/仅首页/子集/禁用页边界 | AC-02, AC-08 |
| `lib/profile.js` + `GET /api/meta` + `GET /api/device/profile` | `profile.page_mask` 或 `pages` 对象 | 下发 `page_mask`（1..63），移除 `cards`/`answers`；`/api/meta` 增加 `pages: PAGE_ITEMS` | 非法数值回退 `base.page_mask ?? 0x3F`；`profile.test.js` 校验与 `cb_model.h` 宏 1:1 一致 | AC-01, AC-03 |
| `lib/tools.js` `badge_get` / `badge_update` | `pages?: { qr?, memo?, capsule?, presenter?, pond? }` | `describe()` 展示已开启页面；`badge_update` 合并布尔开关更新 `page_mask` 并递增版本 | 仅接受已知 5 个副页 key，绝不关闭 bit 0 首页 | AC-03 |
| Web 后台 `admin.html` / `assets/admin.js` / `assets/admin.css` | 点击副页 `.mm-switch` → 点击「同步到工牌」 | 更新 `state.profile.page_mask`、`pageCountMeta`、`setDirty(true)`，经既有 `PUT /api/profile` 保存下发 | `PUT /api/profile` 失败展示错误 Toast，不吞错 | AC-04, AC-08 |
| Harness 侧边栏 `client.js` | `GET /api/info`（含既有 `capsules: { total, devicePending }`） | 渲染闪念状态摘要、6 张对称 AI 快捷卡（`badge_capsules` + `badge_update`）、3 组 6 页按键说明 | 缺失 `capsules` 字段安全降级隐藏该项；`client.test.js` 校验零阅读标点 | AC-05, AC-06 |
| 固件 `cb_audio_qc_*` + `cb_capsule.c` + `main.c` | 16kHz 16bit PCM 20ms 帧序列 | 录音 ≥0.4s 照常落盘 Flash，质检异常返回 `CB_CAP_RES_SAVED_WARN` 并弹 Toast `声音偏小或过吵，建议重录` | Flash 写失败返回 `CB_CAP_RES_ERR` 弹 `录音失败`；`test_cb_font_coverage.py` 校验字形全覆盖 | AC-07, AC-08 |

### 4.1 外部宿主 / 硬件协议真实核实表

| 宿主 / 硬件接口 | 实查精确签名与结构 | 核实来源 | 风险等级 |
| :--- | :--- | :--- | :--- |
| DeepSeek Harness 侧边栏模块协议 | `window.__ModuleLoader__.load({ id: 'albis-aipassport-badge', factory(require) { ... return { inject: ['slots'], apply(ctx) { ... } } } })`；会话拉起 `ctx.get('uiWorkspace')?.startSession(undefined, { prompt, whenDraftExists: 'append' })` | 本地实查 `badge-harness-plugin/client.js` & `test/client.test.js` | 已核实 |
| 插件 `/api/info` 响应结构 | 已内置 `capsules: { total: capsules.list().length, devicePending: store.device.capsules ?? 0 }` | 本地实查 `badge-harness-plugin/lib/server.js:241` | 已核实 |
| 固件 NVS `cb_profile_t` 尺寸与 `muted` 同步模式 | `sizeof(cb_profile_t) == 1996`（`cards` 偏移 `1672` 占 321 字节）；`cb_store_load_profile` 强校 `len == sizeof *p`；独立配置项走 NVS `u8` + `cb_net_take_*` | 本地实查 `ai-passport-badge/main/cb_model.h`、`cb_store.c`、`cb_net.c` + 主机 `cc` 实测 | 已核实 |
| 固件 Toast 字体与单行宽度 | `s_toast_label` 使用 `cb_font_14`，宽度 `W - 64 = 176px`；`"声音偏小或过吵，建议重录"` 为 12 汉字 = `168px <= 176px`，`cb_font_14` / `cb_font_18` 缺失字形 0 个 | 本地实查 `ai-passport-badge/main/cb_ui.c:2934` + `test_cb_font_coverage.py` 实测 | 已核实 |
| 机身背面 NTAG213 NFC | 纯被动射频标签，无任何引脚接入 ESP32-C3，无 BSP API | 本地实查 `ai-passport-badge/docs/hardware-design/AI_HARDWARE_DEVELOPMENT_GUIDE.zh_CN.md:89` & `components/bsp/include/bsp_pins.h` | 已核实（不做 NFC） |

## 5. 错误处理与关键路径日志规范

- 固件 `cb_capsule.c` 在保存触发质检告警的录音时输出 `ESP_LOGI(TAG, "saved capsule #%lu slot=%d (%lu ms, %lu B, qc_warn=1)", ...)`，便于串口日志追溯。
- 插件端写操作失败严格读取响应 `detail` 并展示错误 Toast，严禁空 `catch {}`。

## 6. 外部工具、环境变量与密钥文件清单

- **必需本地 CLI 工具**：`node` (>=22)、`git`、`cc` (clang/gcc)、`python3`、ESP-IDF 5.5.3（`/Users/DoubleA/esp/esp-idf-v5.5.3/export.sh`）。
- **密钥文件**：本迭代不新增密钥或环境变量依赖；既有 `.gitignore` 已忽略 `.env`、`.env.*`、`SECRETS.local.md`、`*.pem`、`*.key`、`.workflow-tmp/`。

## 7. 构建、测试与自验证命令

- **插件全量测试**：
  ```bash
  cd /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin && npm test
  ```
- **插件 CSS Token、设计系统与提交前校验**：
  ```bash
  node /Users/DoubleA/.gemini/config/plugins/ai-dev-workflow/skills/ai-dev-workflow/scripts/workflow.mjs check-tokens /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/admin.html /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/assets/admin.css /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/assets/capsules.css
  node /Users/DoubleA/.gemini/config/skills/modern-macaron-design/scripts/validate.mjs /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/admin.html /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/assets/admin.css /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/assets/capsules.css
  node /Users/DoubleA/.gemini/config/plugins/ai-dev-workflow/skills/ai-dev-workflow/scripts/workflow.mjs precommit /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin
  ```
- **固件静态检查与主机单测**：
  ```bash
  cd /Users/DoubleA/Desktop/CC/AIpassport/ai-passport-badge && ./tools/validate.sh --static
  ```
- **固件 ESP-IDF 5.5.3 完整编译与镜像校验**：
  ```bash
  source /Users/DoubleA/esp/esp-idf-v5.5.3/export.sh && cd /Users/DoubleA/Desktop/CC/AIpassport/ai-passport-badge && ./tools/validate.sh --firmware
  ```
- **Web 后台本地启动与双视口真实渲染检查**：
  ```bash
  cd /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin && node scripts/dev-server.mjs 8799
  ```
  在桌面（`1280×800`）与移动（`390×844`）、`Daylight` / `Twilight` 双主题下核查「工牌」Tab 底部「显示页面」卡片交互与「闪念」Tab 零回归。
