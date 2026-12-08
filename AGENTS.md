# 项目级 Agent 协作规则（badge-harness-plugin）

本仓库是赛博工牌（FoloToy AI Passport）的 DeepSeek Harness 插件（`albis-aipassport-badge`）。

## 唯一事实源
- 产品需求与锁定文案：[PRD.md](./PRD.md)（历史全量工牌文档位于 `../docs/02-prd/PRD-cyber-badge-v2.md` 与 `../docs/DECISIONS.md`）
- 技术架构与接口契约：[TechStack.md](./TechStack.md)

## 工程红线
1. **极简依赖与用户自主密钥**：不引入第三方 ASR/LLM/前端构建库（仅允许 Harness 表单必需的 `@deepseek-ai/schemastery`）；云端转写 API Key 严禁读取本机 `process.env.DEEPSEEK_API_KEY`，仅按「页面 `settings.json`（`0600`） → Harness 插件设置 `Config.apiKey` → Harness 凭据 `ctx.credentials`」解析且绝不向接口回显明文。
2. **协议与硬件约束**：
   - 待办便签（`profile.memos`）严格受限：最多 10 条、星标最多 3 个、单条 `displayCols <= 40` 且 UTF-8 `<= 71` 字节；写入后必须归一化为 `[!done && star, !done && !star, done]` 顺序。
   - 设备端上传 `POST /api/device/capsules` 必须落盘 WAV 后立即返回 200，严禁同步阻塞等待云端 ASR/LLM。
   - 保持 `lib/profile.js` 与固件 `cb_model.h` 的字段、长度及位掩码协议 1:1 兼容。
3. **前端设计规范**：
   - Web 后台严格沿用 `assets/tokens.css`（`modern-macaron-design` v1.2.0 `lagoon` 主色 + `Daylight / Twilight` 双主题），纯扁平卡片、零渐变、零 3px 立体底唇，单 Tab 仅 1 处 `.mm-marker`。
   - 本次迭代不改动 `client.js`（侧边栏后续统一迭代）。
4. **代码卫生与验证**：
   - 所有代码文件单文件不超过 1000 行；禁止空 `catch {}` 静默吞错；禁止硬编码密钥。
   - 改动完成后必须运行 `node --test test/*.test.js` 与界面真实渲染检查；严禁自动执行 `git push`。
