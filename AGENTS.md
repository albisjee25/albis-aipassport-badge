# 项目级 Agent 协作规则（badge-harness-plugin）

本仓库是赛博工牌（FoloToy AI Passport）的 DeepSeek Harness 插件（`albis-aipassport-badge`），并与相邻固件仓库 `../ai-passport-badge` 配套协作。

## 唯一事实源
- 当前迭代产品需求与锁定文案：[PRD.md](./PRD.md)（全量产品与历史决策台账位于 `../docs/02-prd/PRD-cyber-badge-v2.md` 与 `../docs/DECISIONS.md`）
- 当前迭代技术架构与接口契约：[TechStack.md](./TechStack.md)

## 工程红线
1. **极简依赖与用户自主密钥**：不引入第三方 ASR/LLM/前端构建库（仅保留 `@deepseek-ai/schemastery`）；云端转写 API Key 严禁读取本机 `process.env.DEEPSEEK_API_KEY`，仅按「页面 `settings.json`（`0600`） → Harness 插件设置 `Config.apiKey` → Harness 凭据 `ctx.credentials`」解析且绝不向接口回显明文。
2. **双端协议与硬件约束**：
   - 待办便签（`profile.memos`）严格受限：最多 10 条、星标最多 3 个、单条 `displayCols <= 40` 且 UTF-8 `<= 71` 字节；写入后必须归一化为 `[!done && star, !done && !star, done]` 顺序。
   - 6 页面自由开关位掩码 `page_mask` 恒满足 `(mask & 0x3F) | 0x01`（默认 `0x3F`，bit 0 工牌首页常驻不可关闭），与固件 `cb_model.h` 宏 1:1 兼容；答案之书已从设备端与同步协议彻底移除（固件 `cb_profile_t` 须保持 `1996` 字节以兼容旧 NVS 存档）。
   - 设备端上传 `POST /api/device/capsules` 必须落盘 WAV 后立即返回 200，严禁同步阻塞等待云端 ASR/LLM。
3. **前端设计规范与侧边栏文案纪律**：
   - Web 后台严格沿用 `assets/tokens.css`（`modern-macaron-design` v1.2.0 `lagoon` 主色 + `Daylight / Twilight` 双主题），纯扁平卡片、零渐变、零 3px 立体底唇，单 Tab 仅 1 处 `.mm-marker`。
   - `client.js` 所有可见渲染文案严禁出现阅读类标点符号（`/[·：（）“”、；，。…≤]/`）。
4. **代码卫生与验证**：
   - 本仓库所有代码文件单文件不超过 1000 行；禁止空 `catch {}` 静默吞错；禁止硬编码密钥。
   - 改动完成后必须运行 `npm test`、`validate.mjs` 与界面真实渲染检查；固件改动须通过 `./tools/validate.sh`；严禁自动执行 `git push` 或未经确认的 USB 烧录。
