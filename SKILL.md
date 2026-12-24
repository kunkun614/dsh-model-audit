---
name: dsh-model-audit
description: DSH 模型零输入全自动审计、测速、倍率、综合分与优良差、功能标签、异常状态、关闭故障模型、切换菜单备注——用户说“查模型、OUR 插件模型、模型测速、积分倍率、智能分、关闭模型、模型后面备注、/dsh-model-audit”时用本技能。加载即执行，不问用户任何问题。
---

# DSH 模型审计与备注（零输入全自动）

## 契约（最高优先）

**加载后第一动作即执行 `scripts/run-full-audit.cjs`，用户一句话都不会说。**

- 禁止：输出计划/模板/规则、请求确认、逐项提问、中途汇报、以「要不要/可选/等你确认」收尾。
- 自动闭环：跑脚本 → 读报告 `## 新增模型` → 若有，自动 `web_search` 查权威榜按锚点归一写入 `data/model-scores.json` → 复跑脚本 → 一句话结论 + 重启提示。
- 范围：当前网关 `/v1/models` 可路由集合；若消息里显式给了模型名则只处理该项，仍不提问。
- 凭据只读不输出；`model-rank` 的 `intelligence` 100 档位禁用作结论。

## 唯一入口

```powershell
node C:\Users\Administrator\.dsh\skills\dsh-model-audit\scripts\run-full-audit.cjs
```

脚本自动完成：

1. 锁定集合：`GET http://127.0.0.1:8326/v1/models`（Bearer 读 `C:\Users\Administrator\.dsh\openai-gateway\api-key`）。
2. 实测：POST `/v1/chat/completions`，`Reply with OK only.`，`max_tokens=16`，`temperature=0`；并发 12、超时 15s、最多 3 次，任一 HTTP 200 即连通。
3. 分流：含 `限流/解禁/429/4011/rate limit/quota` → 保留；其余（502/TLS/HTML/超时） → 写两处 `disabledModels`（`settings-legacy.yaml` 的 `channel-pack.disabledModels.<provider>` 与 `channel-pack/state.json` 的 `disabledModels.<provider>`），只增不删，备份并校验 JSON/YAML。
4. 评分倍率：读 `data/model-scores.json`（74 项，含 score/grade/tag/rate/note）；新模型按同系/命名规则模拟，列入报告 `## 新增模型`。
5. 写三处备注：`index.js` 的 `MODEL_INTELLIGENCE_NOTES` + `MODEL_RATE_NOTES` + `MODEL_ERROR_NOTES`（下拉列表与当前按钮）、`pack.js` 的 `MODEL_COMPOSITE_NOTES` + `MODEL_RATE_NOTES` + `MODEL_ERROR_NOTES`（设置页）；防重复追加；备份并 `node --check`。
6. 报告 `C:\Users\Administrator\Downloads\model-audit-auto-report.md`，完成后只提示重启 DSH 生效（当前进程缓存旧 catalog）。

## 已定稿口径

- **备注格式**：`模型名 · x倍率 · 综合NN-优/良/差-适合标签[-状态]`；连通模型末尾不写状态；异常模型按 `-解禁 > -限流 > -超时 > -连接失败 > -502 > -503 > -错误` 追加，恢复连通即自动去掉。
- **等级**：`优 ≥72`、`良 60–71`、`差 <60`。**标签**：`编程 / 推理 / 办公 / 轻量`，唯一主标签。
- **倍率**：官方目录 → 公开权威资料 → 查不到写 `默认`；免费路由写 `免费`。
- **智能分**：多榜加权 0–100（AA/UnifyBench 40%、LiveBench 2.0 25%、Text Arena 15%、BenchLeader/SWE-bench/Toolathlon/GPQA/官方评测 20%）。锚点：Opus 5.5 AA58→86、GPT-6 Astra 57→83、Gemini 4 Argon 50→72、Kimi K3.1 Pro 68.7/AA46→76、DeepSeek V4.1 Flash 1017 70.3/AA32→72、Kimi K3 65.0→76。

## 关键路径与验证

- `index.js`：`D:\dw\ai2\resources\app\dsh\node_modules\@deepseek-ai\dsh-api-settings-controller\lib\index.js`（`buildModelCatalog()`）
- `pack.js`：`C:\Users\Administrator\.dsh\profiles\desktop\node_modules\dsh-our-free-model\vendor\channel-pack\pack.js`（`withModelNote()`）
- 禁用两处：`C:\Users\Administrator\.dsh\settings-legacy.yaml`、`C:\Users\Administrator\.dsh\channel-pack\state.json`
- 脚本目录：`C:\Users\Administrator\.dsh\skills\dsh-model-audit\scripts\`（`run-full-audit.cjs` 主入口；另备 `probe-models.ps1`、`disable-models.cjs`、`parse-trae-catalog.cjs`）
- 验收：两处禁用清单一致、JS 语法通过、无 `综合待评`、无 `—` 倍率、凭据未输出，重启后三处显示生效。

## 交付话术

```text
已完成（全自动，零输入）：
- 目标模型 N 个已实测，连通 X / 关闭持续故障 Y / 保留限流 Z
- 备注：模型 · x倍率 · 综合NN-优/良/差-适合标签（异常末尾追加 -状态，连通不写）
- 已备份并校验；报告：C:\Users\Administrator\Downloads\model-audit-auto-report.md
- 重启 DSH 后生效
```

绝不输出凭据、token、完整 `.credentials.yaml`；绝不以任何问题结尾。
