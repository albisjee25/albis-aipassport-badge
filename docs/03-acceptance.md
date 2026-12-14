# 交付与验收报告：赛博工牌 V1.2 收尾迭代（插件 v1.3.0 + 固件 V1.2）

- 日期：2026-12-14
- 关联文档：[PRD.md](../PRD.md) · [TechStack.md](../TechStack.md) · [TASKS.md](../TASKS.md) · [../../docs/02-prd/PRD-cyber-badge-v2.md](../../docs/02-prd/PRD-cyber-badge-v2.md) · [../../docs/DECISIONS.md](../../docs/DECISIONS.md)
- 最新本地 Commit：
  - `docs`（`main`）：`8530fb3 docs(v1.2): finalize V1.2 closure scope, Book of Answers removal, and NFC boundary`
  - `ai-passport-badge`（`feature/cyber-badge`）：`2e89d89`（含 `efa4e1c` T01 删除答案之书 + `2e89d89` T02 6 页面开关与闪念本地收音质检）
  - `badge-harness-plugin`（`main`）：`53ebe5e`（含 `ad73878` 事实源基线、`e0bd38b` / `c78e7a3` / `9ac9789` / `f49cc54` / `53ebe5e` T01–T05）
- 远端推送状态：未推送（等待人类黑盒验收后确认 `git push`）
- 真机烧录状态：未烧录（已产出 `ai-passport-badge/build/FoloToy-AI-Passport-full.bin`，等待用户授权 USB 烧录）

## 1. 验收标准逐条核对表（对照 `PRD.md`）

| AC 编号 | 验收条件摘要 | 实现状态 | 验证级别 | 自验证方式与证据 |
| :--- | :--- | :---: | :--- | :--- |
| AC-01 | 固件物理删除 `cb_answers.{h,c}` 与 `test_cb_answers.c` 且零残余；`sizeof(cb_profile_t)==1996`；插件移除 `answers`/`cards` 并忽略旧配置残余 | 通过 | 真环境实测（Host 编译/单测 + 插件单测） | `ls` / `git grep` 零残余；`test_cb_model` 强断言 `sizeof==1996`；`npm test`（`profile.test.js`）全绿 |
| AC-02 | 固件 `cb_page_mask_sanitize`、`cb_nav_step`、NVS `"pages"` 缺省 `0x3F`、关闭当前页回首页、风格 03 无名片页回退切配色、仅首页不闪烁静音 | 通过 | Host 单测 + 固件编译（待真机实测） | `test_cb_model` 全边界通过；ESP-IDF 5.5.3 `./tools/validate.sh --firmware` 产出 `7,092,928` 字节镜像 |
| AC-03 | 插件 `page_mask=0x3F`、区分 `0` 与 `undefined`、`cb_model.h` 宏 1:1 对齐、`/api/meta` 返 6 项 `pages`、`badge_get`/`badge_update` `pages`、版本 `1.3.0` | 通过 | 真环境实测（本地 HTTP + 单测） | `npm test` 45/45 全绿；8799 临时服务实测 `GET /api/meta`、`PUT /api/profile`、`GET /api/device/profile` 闭环 |
| AC-04 | Web 后台「工牌」Tab 底部「显示页面」卡片、`N / 6 已开启`、`工牌首页 常驻` 锁定开启、单 `.mm-marker`、双视口双主题渲染正常 | 通过 | 真环境实测（无头 Chrome 截屏 + 交互） | `check-tokens`（98 token）、`validate.mjs`（R1–R11）全绿；无头 Chrome `1280×800` & `390×844`、Daylight/Twilight 截图目检零溢出，开关→同步→刷新持久保留 |
| AC-05 | Harness 侧边栏 `client.js` 顶部状态条展示 `闪念` 计数、「让 AI 帮你折腾」扩为对称 6 卡（含 `看看最近的闪念` 与 `开关工牌页面`） | 通过 | 仅 Mock（虚拟 React VM 单测；待重启 Harness 目检） | `test/client.test.js` 全覆盖通过，待重启 DeepSeek Harness 后在侧边栏目检 |
| AC-06 | Harness 侧边栏 `client.js` 「工牌怎么按」升级为 `日常页面 / 翻页器 / 摸鱼池` 3 组 6 页说明，不含旧禁用词且 100% 零阅读标点 | 通过 | 仅 Mock（虚拟 React VM 单测；待重启 Harness 目检） | `test/client.test.js` 全部状态通过 `/[·：（）“”、；，。…≤]/` 零阅读标点校验 |
| AC-07 | 固件 `cb_audio_qc_t` 静音/爆音检出、短促说话+长停顿不误报；异常仍照常保存 Flash 返回 `CB_CAP_RES_SAVED_WARN` 并弹单行 Toast「声音偏小或过吵，建议重录」 | 通过 | Host 单测 + 字形校验 + 固件编译（待真机实测） | `test_cb_capsule_codec` 5 组用例通过；`test_cb_font_coverage.py` 零缺字；固件编译通过，现场麦体感待真机实测 |
| AC-08 | 双仓测试、行数红线（`<=1000` 行）、`check-tokens`、`validate.mjs`、`postflight` 与 ESP-IDF 5.5.3 完整固件构建全部通过 | 通过 | 真环境实测（`actionlint` 见 `ASM-01`） | `npm test` 45/45、`postflight`（5/5 任务、8/8 AC）、`check_repo.py`（414 文件）、C11/Python Host 单测及 `--firmware` 全绿 |

## 2. Advisor 终审与 Tester 合龙验证结论
- **Advisor 全局终审（节点 d · `#19`）**：`READY_FOR_QA`（`T01`–`T05` 全部 Round 1 过审，0 项阻断与熔断遗留，`ASM-01` 评级低风险）。
- **Tester 集成黑盒验证（Phase 4.5 · `#22`）**：`QA_VERDICT: PASS`（真实 HTTP 与无头 Chrome 双视口双主题渲染目检通过，0 报错，临时进程与 `.workflow-tmp/` 已清理干净）。
- **常驻端口 / 旧进程残留核查**：**检测到旧进程 PID `33014`（`/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness`）正在占用端口 `8797`**，黑盒验收前请先完全退出并重启 DeepSeek Harness，确保加载新的 v1.3.0 插件与侧边栏代码。

## 3. `[!]` 熔断遗留条目
无 `[!]` 遗留条目（T01–T05 全部在 Round 1 通过 `@reviewer` 审查）。

## 4. 执行期假设复核表（来自 `TASKS.md`）

| 编号 | 未知点 | AI 采纳的推荐方案 | 是否需要人工改拍板 |
| :--- | :--- | :--- | :---: |
| ASM-01 | 本机访问 GitHub Release 下载 `actionlint` 持续超时（25 秒 0 字节） | 本次未改动 `.github/workflows/*.yml`，绝不伪造假二进制；跳过 `actionlint` 联网下载，完整直跑 `check_repo.py`、全部 C11/Python 主机单测与 ESP-IDF `--firmware` 校验 | 否（无运行时影响） |

## 5. 人类小白视角黑盒实测指引

### 本地启动步骤
1. **首要步骤（避开端口 `8797` 旧进程残留）**：先完全退出当前运行中的 **DeepSeek Harness**（PID `33014`），重新打开 DeepSeek Harness，让新版本 `badge-harness-plugin`（`v1.3.0`）自动加载到 `http://127.0.0.1:8797`。
2. 如需单独预览 Web 后台也可在终端运行（无需关 Harness 时可换端口如 `8799`）：
   ```bash
   cd /Users/DoubleA/Desktop/CC/AIpassport/badge-harness-plugin && node scripts/dev-server.mjs 8799
   ```
   浏览器访问：`http://127.0.0.1:8797`（重启 Harness 后）或 `http://127.0.0.1:8799`。

### 推荐优先测试路径
1. **Web 后台「显示页面」开关与双主题渲染（`AC-03` / `AC-04`）**：
   - 打开「工牌」Tab 滑到最底部「显示页面」卡片，确认「工牌首页」标「常驻」且开关锁定不可关；
   - 关闭「摸鱼池」「名片码」，观察右上变为 `4 / 6 已开启`、顶栏亮起「有未同步修改」，点「同步到工牌」后刷新页面确认状态保留，并切换浅色/深色主题检查排版无溢出。
2. **DeepSeek Harness 侧边栏升级（`AC-05` / `AC-06`）**：
   - 在 Harness 左侧栏打开「赛博工牌」，检查顶部主角卡状态条是否展示「闪念」计数、底部按键说明是否为「日常页面 / 翻页器 / 摸鱼池」三组完整 6 页说明；
   - 点击「看看最近的闪念」和「开关工牌页面」快捷卡，确认能拉起对话让助手读取闪念清单或调整工牌页面。
3. **真机固件升级旧存档兼容与动态翻页（`AC-01` / `AC-02`，需先确认 USB 烧录）**：
   - 刷入新固件开机，确认原有姓名、风格、名片码和待办便签零丢失且已彻底没有「答案之书」；
   - 后台关闭部分或全部 5 个副页同步后，按 `OK` / `▼` 只在开启页面间循环（仅首页时按翻页键不闪烁不响切页音；`03 潮流通行证` 关闭名片码页时首页短按 `▲` 自动改为切配色；在摸鱼池下水态时后台关闭摸鱼池同步，设备自动退池回首页）。
4. **真机闪念录音罐本地收音质检（`AC-07`，需先确认 USB 烧录）**：
   - 切到工牌「闪念录音罐」按 `▲` 录 ≥0.4 秒：正常说话应无告警；全程不说话静音或贴麦吹气爆音应弹出单行提示「声音偏小或过吵，建议重录」，同时录音槽位计数照常 +1、不丢录音。

## 6. 验收通过后的收尾确认
- [ ] 是否现在将新编译的 V1.2 固件刷写到工牌真机测试？
- [ ] 黑盒实测通过，无阻断体验问题
- [ ] 确认释放 Swarm Workers 并决定是否执行 `git push`
