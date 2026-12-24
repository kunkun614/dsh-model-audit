---
name: dsh-model-audit
description: DSH 模型零输入全自动审计、测速、倍率、综合分与优良差、功能标签、异常状态、关闭故障模型、切换菜单备注——用户说“查模型、OUR 插件模型、模型测速、积分倍率、智能分、关闭模型、模型后面备注、/dsh-model-audit”时用本技能。加载即执行，不问用户任何问题。
---

# DSH 模型审计与备注（零输入全自动）

## 契约（最高优先）

**加载后第一动作即执行 `scripts/run-full-audit.cjs`，用户一句话都不会说。**

- 禁止：输出计划/模板/规则、请求确认、逐项提问、中途汇报、以「要不要/可选/等你确认」收尾。
- 自动闭环：跑脚本 → **无论有无待评，每次都当场重新搜索当下可用的权威打分网站**抓真实分数，写入 `data/entity-evidence.json` → 复跑脚本 → 读报告 `## 无权威分` 和 `## 本次评分证据来源` 确认无过期证据 → 一句话结论 + 重启提示。
- 范围：当前网关 `/v1/models` 可路由集合；若消息里显式给了模型名则只处理该项，仍不提问。
- 凭据只读不输出；`model-rank` 的 `intelligence` 100 档位禁用作结论。

## 分数来源铁律（不许猜、不许写死网站）

1. **技能内不写死任何榜单网站、域名或 URL。** 每次补分都由执行技能的 AI 自己用 `web_search` 实时搜索当下能用的信息源。
2. **信息源一路往下挖，不要停在权威榜**：
   - 第一层：权威综合榜、官方评测；
   - 第二层：其他榜单、其他网站、细分榜、厂商官方模型卡；
   - 第三层：新闻、发布公告、评测文章、个人评测、社区实测、论坛对比、更新日志——**任何能说明这个模型强弱的真实信息都算证据**。
3. **跨标准折算交给 AI 智能判断，不用脚本写死公式**：各来源尺度不一样（0–100、Elo、百分比、名次、定性描述都有），AI 要自己对照判断：
   - 先认清每个来源的尺度和测试方法（满分多少、 weighted 还是投票、样本多大、什么时间）；
   - 用共同出现的模型当锚点把不同来源对齐（例如「A 略强于 B」，而 B 在锚点表里有分，就能推出 A 的合理区间）；
   - 定性说法转成保守区间，多个来源交叉印证后收窄；来源冲突时按样本量、时效、方法可信度取舍，并写明理由；
   - 当下新发布的信息优先于旧测评。
4. **禁止按模型名字猜分**：不得因为名字带 `flash` / `mini` / `pro` / `opus` 就给分或定标签。定分必须能追溯到具体信息源与折算理由；标签由综合分和编程类证据推导。
5. **只有把所有层级的信息都挖遍仍一点线索都没有，才写「综合待评」**。权威榜没收录不等于没信息，必须继续找第二、第三层。
6. **必须实时、当下**：写入 `data/entity-evidence.json` 的 `fetchedAt` 必须是当次采集时间；每条证据带 `source`、`url`、`max`（尺度）、`weight`。每次加载技能都要重新采集覆盖；脚本对超过 6 小时的证据标 `[STALE]`，此时必须先重抓再复跑。

### 证据文件格式（AI 实时采集与折算后写入）

```json
{
  "fetchedAt": "2026-12-24T15:40:00+08:00",
  "sources": [
    { "name": "来源名", "url": "当次抓到的实时页面", "max": 100, "weight": 40 }
  ],
  "rows": [
    ["模型裸名小写", "来源名", 原始分]
  ],
  "aiNotes": [
    {
      "model": "模型裸名小写",
      "equivalentScore": 68,
      "weight": 15,
      "sources": ["新闻/公告/个人评测 URL"],
      "reason": "AI 跨标准折算依据：与某锚点模型的对比、定性描述、时效与可信度"
    }
  ]
}
```

- `rows` 的键用**去掉 provider 前缀后的裸模型名、全小写**；同一模型可有多条不同来源证据。
- `aiNotes` 专门放第三层非标准化信息：AI 把新闻、个人评测、社区实测折算成等效 0–100 分，附 `reason` 和 `sources`，由归一器当作一条加权证据参与标定。
- `data/entity-aliases.json` 记录官方确认的同一模型/路由别名，复用其真实实体分，不算猜分。
- 写入后调用 `node scripts/fetch-authority-scores.cjs` 归一，或直接复跑 `run-full-audit.cjs`（它会自动调用归一器）。

## 唯一入口

```powershell
node C:\Users\Administrator\.dsh\skills\dsh-model-audit\scripts\run-full-audit.cjs
```

脚本自动完成：

1. 锁定集合：`GET http://127.0.0.1:8326/v1/models`（Bearer 读 `C:\Users\Administrator\.dsh\openai-gateway\api-key`）。
2. 归一化评分：把当前集合纳入 `data/model-scores.json`，按 `data/entity-evidence.json` 的真实实体分数归一加权、按锚点标定到 0–100；无证据写 `综合待评`。脚本本身**不访问任何外部网站**。
3. 实测：POST `/v1/chat/completions`，`Reply with OK only.`，`max_tokens=16`，`temperature=0`；并发 12、超时 15s、最多 3 次，任一 HTTP 200 即连通。
4. 分流：含 `限流/解禁/429/4011/rate limit/quota` → 保留；其余（502/TLS/HTML/超时） → 写两处 `disabledModels`（`settings-legacy.yaml` 的 `channel-pack.disabledModels.<provider>` 与 `channel-pack/state.json` 的 `disabledModels.<provider>`），只增不删，备份并校验 JSON/YAML。
5. 写三处备注：`index.js` 的 `MODEL_INTELLIGENCE_NOTES` + `MODEL_RATE_NOTES` + `MODEL_ERROR_NOTES`（下拉列表与当前按钮）、`pack.js` 的 `MODEL_COMPOSITE_NOTES` + `MODEL_RATE_NOTES` + `MODEL_ERROR_NOTES`（设置页）；防重复追加；备份并 `node --check`。
6. 报告 `C:\Users\Administrator\Downloads\model-audit-auto-report.md`，含 `## 无权威分`、`## 本次评分证据来源`，完成后只提示重启 DSH 生效（当前进程缓存旧 catalog）。

## 已定稿口径

- **备注格式**：`模型名 · x倍率 · 综合NN-优/良/差-适合标签[-状态]`；连通模型末尾不写状态；异常模型按 `-解禁 > -限流 > -超时 > -连接失败 > -502 > -503 > -错误` 追加，恢复连通即自动去掉；待评写 `综合待评-差-适合办公`。
- **等级**：`优 ≥72`、`良 60–71`、`差 <60`。**标签**：`编程 / 推理 / 办公 / 轻量`，唯一主标签；新模型按分数段与编程类证据推导（≥72 推理、60–71 办公、<60 轻量；有编程类高分证据标编程）。
- **倍率**：官方目录 → 公开权威资料 → 查不到写 `默认`；免费路由写 `免费`。
- **综合分**：按当次采集到的实体分数原始值 ÷ 当次尺度 × 权重归一加权，再用锚点单调线性标定到 0–100。锚点：`claude-opus-5.5→86`、`gpt-6.3-astra→83`、`gemini-4-argon→72`、`kimi-k3.1-pro→76`、`deepseek-v4.1-flash-1214→72`、`kimi-k3→76`、`glm-5.4→66`、`minimax-m4→70`、`gemini-helium→80`、`gemini-4-hydrogen→78`。

## 关键路径与验证

- `index.js`：`D:\dw\ai2\resources\app\dsh\node_modules\@deepseek-ai\dsh-api-settings-controller\lib\index.js`（`buildModelCatalog()`）
- `pack.js`：`C:\Users\Administrator\.dsh\profiles\desktop\node_modules\dsh-our-free-model\vendor\channel-pack\pack.js`（`withModelNote()`）
- 禁用两处：`C:\Users\Administrator\.dsh\settings-legacy.yaml`、`C:\Users\Administrator\.dsh\channel-pack\state.json`
- 脚本目录：`C:\Users\Administrator\.dsh\skills\dsh-model-audit\scripts\`（`run-full-audit.cjs` 主入口；`fetch-authority-scores.cjs` 实体分归一器；另备 `probe-models.ps1`、`disable-models.cjs`、`parse-trae-catalog.cjs`）
- 验收：两处禁用清单一致、JS 语法通过、无按名字猜分、证据表 `fetchedAt` 为当次、凭据未输出，重启后三处显示生效。

## 交付话术

```text
已完成（全自动，零输入）：
- 目标模型 N 个已实测，连通 X / 关闭持续故障 Y / 保留限流 Z
- 备注：模型 · x倍率 · 综合NN-优/良/差-适合标签（异常末尾追加 -状态，连通不写）
- 已备份并校验；报告：C:\Users\Administrator\Downloads\model-audit-auto-report.md
- 重启 DSH 后生效
```

绝不输出凭据、token、完整 `.credentials.yaml`；绝不以任何问题结尾。
