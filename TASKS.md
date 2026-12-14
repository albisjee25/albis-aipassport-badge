# TASKS：赛博工牌 V1.2 收尾迭代（插件 v1.3.0 + 固件 V1.2）

- 关联产品与技术文档：`PRD.md` · `TechStack.md` · `AGENTS.md`
- Advisor 节点 (a) 审校状态：已审（吸收 #6 建议：移除 T05 超纲 `.publish/`、明确固件仓因既有 worktree 结构不跑 `workflow.mjs precommit`、T04 补全双主题自检）

## 执行期假设登记表（ASM-xx）
> 执行期查不到文档或接口细节时，不向人提问，在此如实记录未知点与采纳的推荐方案，供 Phase 5 统一复核。

| 编号 | 关联任务 | 未知点 / 模糊处 | 采纳的推荐方案 | 影响范围 |
| :--- | :--- | :--- | :--- | :--- |
| ASM-01 | T01, T02 | 本机网络下载 GitHub Release `actionlint` 持续超时，`./tools/validate.sh --static` 第 22 行阻塞；本次收尾未改动 `.github/workflows/*.yml` | 跳过仅校验 workflow YAML 的 `actionlint` 下载，不伪造假二进制，改为完整实跑 `python3 tools/check_repo.py` + 全部 C11 主机单测 + 全部 `tests/test_*.py`（T02 照常实跑 `--firmware`） | 固件仓静态门禁 |

## 串行任务清单

状态说明：`[ ]` 待执行 · `[x]` 已过审并本地提交 · `[!]` 第 5 轮审查仍未过，已熔断记录并本地提交

### 阶段 1：固件端彻底删除答案之书并保持 1996 字节 NVS 兼容（对应 PRD 3.1 / 6 节）
- [x] **T01**：在固件仓 `../ai-passport-badge` 彻底删除「答案之书」源码、测试与全部引用，保留 `cb_profile_t` 1996 字节兼容布局
  - 对应 AC：`AC-01`, `AC-08`
  - 涉及仓库与模块（`TechStack.md`）：`../ai-passport-badge/` 下删除 `main/cb_answers.h`、`main/cb_answers.c`、`tests/test_cb_answers.c`；更新 `main/cb_model.h`、`main/cb_model.c`、`main/CMakeLists.txt`、`main/cb_ui.h`、`main/cb_ui.c`、`main/cb_net.c`、`main/main.c`、`tools/validate.sh`、`tools/ui_preview/CMakeLists.txt`、`tests/test_cb_font_coverage.py`、`tests/test_cb_model.c`
  - 要点：将 `cb_profile_t` 尾部 `cards[8][40]` + `card_count` 替换为 `uint8_t _reserved_legacy[321]` 并在 `test_cb_model.c` 强断言 `sizeof(cb_profile_t) == 1996`；不重构 `cb_ui.c` 无关代码；过审后清理 `ai-passport-badge/.workflow-tmp/`、跑通 `./tools/validate.sh --static` 并本地 `git commit`（同步勾选本 `TASKS.md`）。
  - 验证命令：`cd /Users/DoubleA/Desktop/CC/AIpassport/ai-passport-badge && ./tools/validate.sh --static`
  - 审查记录 / 未决问题：Round 1 PASS（#9）；`ASM-01` 跳过 actionlint 联网下载，已实跑 `check_repo.py` 与全部 C11/Python 主机单测。

### 阶段 2：固件端 6 页面自由开关与闪念本地收音质检 + ESP-IDF 完整构建（对应 PRD 3.2 / 3.4 / 6 节）
- [x] **T02**：在固件仓 `../ai-passport-badge` 实现 6 页面 `page_mask` 持久化/动态翻页、闪念本地收音质检与 ESP-IDF 5.5.3 完整编译校验
  - 对应 AC：`AC-02`, `AC-07`, `AC-08`
  - 涉及仓库与模块（`TechStack.md`）：`../ai-passport-badge/` 下 `main/cb_model.h`、`main/cb_model.c`、`main/cb_store.h`、`main/cb_store.c`、`main/cb_net.h`、`main/cb_net.c`、`main/cb_capsule_codec.h`、`main/cb_capsule_codec.c`、`main/cb_capsule.h`、`main/cb_capsule.c`、`main/main.c`、`tests/test_cb_model.c`、`tests/test_cb_capsule_codec.c`
  - 要点：`CB_PAGE_MASK_HOME=0x01u` / `CB_PAGE_MASK_ALL=0x3Fu`，`cb_store_page_mask()` NVS 缺键默认返回 `0x3F`，`cb_nav_step` 全边界单测，`apply_new_profile()` 纳入 `pages_changed`（关闭当前普通页安全退池/回首页），`03 潮流通行证` 关闭名片码时 `UP` 回退切配色，仅首页时 `OK`/`DOWN` 不重绘不发声；`cb_audio_qc_t` 在预热后、首帧淡入前统计有效人声帧与削波帧，静音/过吵照常存 Flash 返回 `CB_CAP_RES_SAVED_WARN` 并弹 2000ms Toast「声音偏小或过吵，建议重录」；`main.c` 与 `cb_net.c` 均保持 `<= 1000` 行；跑通 `--static` 与 `--firmware`（因固件仓为既有 worktree 结构且 `cb_ui.c` 存量超千行，不对其跑 `workflow.mjs precommit`，以 `./tools/validate.sh` + 人工核查行数作门禁）。
  - 验证命令：`cd /Users/DoubleA/Desktop/CC/AIpassport/ai-passport-badge && ./tools/validate.sh --static && source /Users/DoubleA/esp/esp-idf-v5.5.3/export.sh && ./tools/validate.sh --firmware`
  - 审查记录 / 未决问题：Round 1 PASS（#11）；`ASM-01` 跳过 actionlint 联网下载，已实跑 `check_repo.py`、全部 C11/Python 主机单测及 ESP-IDF 5.5.3 `--firmware` 完整构建（7092928 bytes）。

### 阶段 3：插件后端模型、协议与对话工具升级（对应 PRD 3.1 / 3.2 / 6 节）
- [x] **T03**：在插件仓实现 `page_mask` 数据模型、移除 `answers`/`cards`、扩展 `/api/meta` 与 `badge_get`/`badge_update`，版本号升至 `1.3.0`
  - 对应 AC：`AC-01`, `AC-03`, `AC-08`
  - 涉及模块（`TechStack.md`）：`package.json`、`lib/themes.js`、`lib/profile.js`、`lib/server.js`、`lib/tools.js`、`test/profile.test.js`、`test/e2e.test.js`
  - 要点：`PAGE_ITEMS` 导出并在 `/api/meta` 返回 `pages`；`sanitizePageMask` 区分 `0 -> 0x01` 与 `undefined/null/NaN -> fallback`；`devicePayload` 下发 `page_mask` 且移除 `cards`；`badge_get` 展示已开启页面，`badge_update` 支持 `pages` 布尔对象；`profile.test.js` 校验与 `../ai-passport-badge/main/cb_model.h` 宏 1:1 对齐。
  - 验证命令：`cd /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin && npm test`
  - 审查记录 / 未决问题：Round 1 PASS（#13）；`npm test` 44/44 全绿，与固件 `cb_model.h` 宏 1:1 对齐。

### 阶段 4：Web 后台「显示页面」开关卡片（对应 PRD 3.2 / 4 / 5 / 6 节）
- [x] **T04**：在 Web 后台「工牌」Tab 底部新增「显示页面」纯扁平开关卡片并完成真实双视口自验证
  - 对应 AC：`AC-04`, `AC-08`
  - 涉及模块（`TechStack.md`）：`admin.html`、`assets/admin.css`、`assets/admin.js`、`test/e2e.test.js`
  - 要点：`#panelBadge` 末尾新增「显示页面」`.mm-card`（不加 `.mm-marker`）与 `N / 6 已开启` 计数，`工牌首页` 标「常驻」且 `.mm-switch[disabled]` 锁定开启，5 个副页开关切换更新 `state.profile.page_mask` 与未同步态；`admin.css` 与 `admin.js` 均 `<= 1000` 行，零裸 hex、零重排 `transition`，通过 `check-tokens`、`validate.mjs`、`npm test` 及双视口（1280×800 / 390×844）、双主题（`Daylight` / `Twilight`）真实渲染检查。
  - 验证命令：`node /Users/DoubleA/.gemini/config/plugins/ai-dev-workflow/skills/ai-dev-workflow/scripts/workflow.mjs check-tokens /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/admin.html /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/assets/admin.css /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/assets/capsules.css && node /Users/DoubleA/.gemini/config/skills/modern-macaron-design/scripts/validate.mjs /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/admin.html /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/assets/admin.css /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/assets/capsules.css && cd /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin && npm test`
  - 审查记录 / 未决问题：Round 1 PASS（#15）；`check-tokens`、`validate.mjs`、`npm test` 全绿，已完成桌面 1280×800 与移动 390×844、Daylight/Twilight 双主题真实渲染截图与交互目检。

### 阶段 5：DeepSeek Harness 侧边栏同步升级与全链路收口（对应 PRD 3.3 / 5 / 6 节）
- [x] **T05**：升级 `client.js`（闪念状态摘要、对称 6 张 AI 快捷卡、完整 6 页按键说明）与 `test/client.test.js`
  - 对应 AC：`AC-05`, `AC-06`, `AC-08`
  - 涉及模块（`TechStack.md`）：`client.js`、`test/client.test.js`
  - 要点：顶部状态条接入 `info.capsules` 闪念计数；「让 AI 帮你折腾」扩为对称 6 卡（含 `看看最近的闪念` 与 `开关工牌页面`）；「工牌怎么按」升级为 `日常页面`、`翻页器`、`摸鱼池` 完整 6 页按键说明；所有可见渲染文案严格通过 `/[·：（）“”、；，。…≤]/` 零阅读标点校验；完成后跑 `workflow.mjs postflight` 并请 `@advisor` 节点 (d) 全局终审。
  - 验证命令：`cd /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin && npm test && node /Users/DoubleA/.gemini/config/plugins/ai-dev-workflow/skills/ai-dev-workflow/scripts/workflow.mjs postflight /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin`
  - 审查记录 / 未决问题：Round 1 PASS（#17）；`client.js` 518 行，`npm test` 45/45 全绿，可见文案零阅读标点校验通过。

### 阶段 6：Phase 5 真机与黑盒反馈回归修复（经人类验收拍板）
- [x] **T06**：修复固件闪念本地收音质检在按键手动结束录音时不触发的问题，并重新编译验证固件镜像
  - 对应 AC：`AC-07`, `AC-08`
  - 涉及仓库与模块（`TechStack.md`）：`../ai-passport-badge/` 下 `main/cb_capsule_codec.h`、`main/cb_capsule_codec.c`、`main/cb_capsule.c`、`tests/test_cb_capsule_codec.c`
  - 要点：在 `cb_audio_qc_t` 增加 8 帧（160ms）尾部环形缓冲与 `cb_audio_qc_finish(&qc, manual_stop)`，手动停止时滤除末尾按键微动敲击瞬态；`cb_audio_qc_bad` 改为 `active_frames < 6u`（120ms 人声下限，不再因单帧按键峰放行静音）且对齐 `cb_sound.c` ES8311 吹麦量程（`raw_clip>=12 || post_clip>=12 || mean>=6200u`，`loud_frames>=8u || loud_frames*5u>=committed_frames`）；日志打印 `qc` 统计；`test_cb_capsule_codec.c` 补齐「静音 + 末尾 120ms 按键脉冲 + `manual_stop=true`」「吹麦 200ms + 停顿 + `manual_stop=true`」「短说话 + 停顿 + `manual_stop=true`」单测；通过 `check_repo.py`、全部 C11/Python 主机单测与 ESP-IDF 5.5.3 `./tools/validate.sh --firmware`。
  - 验证命令：`cd /Users/DoubleA/Desktop/CC/AIpassport/ai-passport-badge && python3 tools/check_repo.py && source /Users/DoubleA/esp/esp-idf-v5.5.3/export.sh && ./tools/validate.sh --firmware`
  - 审查记录 / 未决问题：Round 1 PASS（#25）；`ASM-01` 跳过 actionlint 联网下载，已实跑 `check_repo.py`、全部 C11/Python 主机单测及 ESP-IDF 5.5.3 `--firmware`（7093296 bytes，归档 `ad3f27dae5dc510d62614886c844e484b5f0c9a2c62729a000685dd3f89002a0`）。

- [x] **T07**：将 Web 后台「显示页面」移入左侧硬件预览壳正下方为紧凑 2×3 开关坞，确保首屏一眼可见并完成双视口双主题渲染验证
  - 对应 AC：`AC-04`, `AC-08`
  - 涉及模块（`TechStack.md`）：`admin.html`、`assets/admin.css`、`assets/admin.js`、`test/e2e.test.js`
  - 要点：移除 `#panelBadge` 底部原大卡片，在 `<aside class="preview-col">` 的 `.shell` 正下方新增 `.page-dock`（与 `.shell` 同宽 324px/移动 312px 左右齐平，顶行 `显示页面` + `#pageCountMeta`，主体 2 列 × 3 行整格可点击 `.page-chip`：`工牌首页` 锁定带 `常驻` 标签，5 个副页带紧凑纯扁平微开关轨 `.page-chip__track > .page-chip__thumb`）；适当收紧 `.preview-col` 间距确保 `1280×800` 下「工牌」与「名片与便签」Tab 首屏完整不裁切、「闪念」Tab 自动隐藏；保持 `admin.css` / `admin.js <= 1000` 行，零裸 hex、零重排 `transition`，通过 `check-tokens`、`validate.mjs`、`npm test` 及无头 Chrome `1280×800` + `390×844`、Daylight/Twilight 截图自检。
  - 验证命令：`node /Users/DoubleA/.gemini/config/plugins/ai-dev-workflow/skills/ai-dev-workflow/scripts/workflow.mjs check-tokens /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/admin.html /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/assets/admin.css /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/assets/capsules.css && node /Users/DoubleA/.gemini/config/skills/modern-macaron-design/scripts/validate.mjs /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/admin.html /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/assets/admin.css /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin/assets/capsules.css && cd /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin && npm test`
  - 审查记录 / 未决问题：Round 1 PASS（#27）；`admin.css` 939 行、`admin.js` 763 行，`check-tokens`、`validate.mjs`、`npm test` 45/45 全绿；无头 Chrome 实测并目检 1280×800（工牌 Tab bottom 732 / 名片与便签 Tab bottom 784 <= 800）与 390×844、Daylight/Twilight 双主题截屏零裁切零溢出。
