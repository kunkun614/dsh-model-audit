---
name: dsh-model-audit
description: DSH 模型审计、当前模型切换菜单模型核对、模型数量与倍率、模型测速、连接成功检查、智能分/综合分、关闭未连通模型、切换模型菜单备注倍率与智能分——用户说“查模型、OUR 插件模型、模型测速、积分倍率、智能分、关闭模型、模型后面备注”时用本技能。
---

# DSH 模型审计与备注技能

## Iron Law

1. **目标模型优先来自用户显式指定；未指定时取当前模型切换菜单里的全部模型。本地网关 `/v1/models` 与插件目录只作诊断对照。**
2. **model-rank 的 `intelligence` 字段是插件正则档位，不是客观智能分；禁止把一片 100 当结论。**
3. **模型切换菜单只渲染 `name`；要让倍率和智能分显示出来，必须把备注拼进模型名。**
4. **备注显示范围固定为 D：下拉列表每一行、当前选中模型按钮、插件设置页都要显示。**
5. **智能分统一记为 `综合NN`；只有明确权威榜交叉命中时才用权威分，其他模型用多榜外推，未知模型记 `综合待评`。分数表按当前模型集合动态重算，历史表只作参考样本。**
6. **任何凭据只读不输出；终端回复、日志、报告里出现 access token 都算失败。**

## 默认执行边界

用户触发本技能后，默认执行到 **完整执行**：

1. 锁定目标模型：优先取用户显式指定的模型；未指定时取当前模型切换菜单里的全部模型。
2. 查倍率、测连接、算多榜综合分。
3. 关闭未连通模型。
4. 给三个位置写入 `x倍率 · 综合NN` 备注：下拉列表每一行、当前选中模型按钮、插件设置页。
5. 备份被改文件，做语法与配置校验。
6. 明确提示：重启 DSH 后，当前进程缓存更新，菜单显示最终结果。

用户临时给出更窄范围时，以当次要求为准。

## 显式模型调用语法

用户可以用下面任一形式指定目标模型：

```text
技能/某某模型
技能/trae/kimi-k3
技能/kimi-k3,glm-5.4,deepseek-v4.1-flash
```

解析规则：

- `技能/<模型名>`：按模型名解析，命中当前菜单、Host catalog、插件目录、远端渠道目录中的同名模型。
- `技能/<provider>/<模型名>`：直接锁定 provider + model id。
- 多个模型用逗号分隔，逐个走完整流程。
- 显式模型优先于当前菜单集合；显式指定后，不再默认处理菜单里的其他模型。
- 显式模型是新模型时，按当前 catalog 与远端渠道目录重新解析倍率、连接、综合分；历史 41 项只作为外推参考。
- 模型进入 DSH catalog 后，三处显示备注生效。

## 适用场景

- 用户说“当前有哪些模型”“按已有模型处理”“切换菜单里的模型测一下”。
- 用户写 `技能/<模型名>`、`技能/<provider>/<模型名>`，指定单个或多个模型走完整审计流程。
- 用户要测模型连接、查积分倍率、查智能情况。
- 用户要关闭未连通模型。
- 用户要在切换模型时，模型名后面显示 `x倍率 · 综合分`。
- 用户质疑“权威未收录太多”“分数全是 100”“用野鸡榜”。
- 用户要求本技能不限定某一次抓到的模型清单，按触发时的当前菜单动态处理。

## 核心路径

| 用途 | 路径 |
|---|---|
| DSH 实现目录 | `D:\dw\ai2\resources\app\dsh\` |
| 当前 profile | `C:\Users\Administrator\.dsh\profiles\desktop\` |
| OUR 插件目录 | `C:\Users\Administrator\.dsh\profiles\desktop\node_modules\dsh-our-free-model\` |
| OUR channel-pack bundle | `C:\Users\Administrator\.dsh\profiles\desktop\node_modules\dsh-our-free-model\vendor\channel-pack\pack.js` |
| 插件账号状态 | `C:\Users\Administrator\.dsh\channel-pack\state.json` |
| legacy 设置 | `C:\Users\Administrator\.dsh\settings-legacy.yaml` |
| 本地 OpenAI key | `C:\Users\Administrator\.dsh\openai-gateway\api-key` |
| 本地网关 | `http://127.0.0.1:8326/v1` |
| 模型目录构建函数 | `D:\dw\ai2\resources\app\dsh\node_modules\@deepseek-ai\dsh-api-settings-controller\lib\index.js` 的 `buildModelCatalog()` |
| TRAE 展示名函数 | OUR `pack.js` 的 `traeDisplayName()` |

目标集合优先级：

1. **用户显式指定模型**：`技能/<模型名>`、`技能/<provider>/<模型名>`、逗号分隔多模型。
2. **当前模型切换菜单里的全部模型**：用户未指定模型时的默认集合。
3. **当次消息里另给的筛选条件**：例如“只测 byte 渠道”“只查失败模型”。

- 当前菜单可见、可选择的模型进入审计范围。
- 已关闭、隐藏、只在插件设置页出现的模型不自动进入范围。
- 网关里可路由但菜单里没有的模型不自动进入范围。
- 某次抓到的 41 个模型只是历史样本，不能当作技能边界。

## 标准流程

### 1. 先锁定目标模型集合

目标集合按优先级解析：

- 有显式模型：解析显式模型，不扩展到菜单全集。
- 无显式模型：读取当前模型切换菜单。

- 读取切换菜单的 provider 分组与每个 `model.id`。
- 记录 `provider + model.id`，后续关闭、测速、备注都按这两个值定位。
- 如果菜单无法直接读取，从 Host `models/catalog` / `buildModelCatalog()` 取同一份 catalog。
- 网关 `/v1/models` 只用于交叉核对，不决定范围。

历史口径说明：

```powershell
$key=(Get-Content -Raw 'C:\Users\Administrator\.dsh\openai-gateway\api-key').Trim()
$j=Invoke-RestMethod -Uri 'http://127.0.0.1:8326/v1/models' -Headers @{Authorization="Bearer $key"} -TimeoutSec 10
$j.data | Group-Object owned_by | Sort-Object Count -Descending | Select-Object Count,Name
```

- 某次会话中 OUR 插件目录有 41 个 TRAE 模型，网关可路由 36 个。
- 这只说明插件目录与网关口径不同，不能作为后续固定模型数。

### 2. 按需拉取渠道完整目录（例：TRAE）

远端接口：

```text
POST https://trae-api-cn.mchost.guru/api/ide/v1/batch_get_detail_param
```

要点：

- 从 `.credentials.yaml` 读取 `TRAE_ACCOUNT_*`。
- 优先用 refreshable 且未过期的账号；本会话中 `TRAE_ACCOUNT_C522B222` 返回 401，`TRAE_ACCOUNT_03381211` 成功。
- 走代理 `http://127.0.0.1:7897`。
- 不要打印 token。
- `X-Machine-Id` / `X-Device-Id` 按 UID 派生，不能直接用 32 位原始值冒充 64 位/15 位格式。
- 请求体包含 22 个 `functions`，`show_custom_model: true`。

解析规则以 `pack.js` 为准：

- `config_name` 是模型 id。
- `display_config.display_name` 是基础展示名。
- `display_contact_config.consumption_rate.data.rate` 是倍率。
- `activity_discount` 给出原价倍率和折扣结束时间。
- `usage === "chat_completion"`、`config_switch !== false`、`is_invisible_to_user !== true` 才保留。
- 跨 function 重复 id 时按 context window、reasoning options、channel priority 去重。

这个步骤只在目标集合包含对应渠道、且需要倍率元数据时执行：

```powershell
node C:\Users\Administrator\.dsh\skills\dsh-model-audit\scripts\parse-trae-catalog.cjs <catalog.json>
```

输出行数以远端当时下发的目录为准；41 是历史样本数字。

### 3. 批量实测连接

用 `scripts/probe-models.ps1`，模型清单来自步骤 1：

```powershell
powershell -File C:\Users\Administrator\.dsh\skills\dsh-model-audit\scripts\probe-models.ps1 -ModelsFile .\switcher-models.json
```

- `-ModelsFile` 接收步骤 1 导出的当前菜单模型。
- 文件可以是字符串数组，也可以是含 `provider` / `id` 的对象数组。
- 读取本地 key。
- 对每个模型 POST `/v1/chat/completions`。
- prompt 固定 `Reply with OK only.`
- `max_tokens = 16`，`temperature = 0`。
- 输出 `id / ok / status / ms / content / error`。

判定：

- 已确定口径：**可用模式 + 重试模式并行**。
- HTTP 200 即算连通，正文 `OK` 只作记录，不作为通过条件。
- 首次失败后继续尝试，默认再试 2 次；共 3 次。
- 任一尝试返回 HTTP 200：立即判定连通。
- 3 次都非 200：进入未连通清单。
- 默认关闭清单来自“3 次都非 200”的模型。
- `429` / `502` 只作为失败原因记录，不再单独采用严格模式语义。

### 4. 关闭未连通模型

关闭写入两个位置，缺一不可；provider 来自步骤 1 的切换菜单分组：

- `settings-legacy.yaml` → `channel-pack.disabledModels.<provider>`
- `channel-pack/state.json` → `disabledModels.<provider>`

用脚本：

```powershell
node C:\Users\Administrator\.dsh\skills\dsh-model-audit\scripts\disable-models.cjs --provider trae --models glm-5,qwen-3.6-plus
```

脚本会：

- 自动备份两个文件。
- 写入 `true`。
- 校验 JSON / YAML。
- 输出关闭数量。

注意：当前进程仍持有启动时的内存副本；重载插件或重启 DSH 后菜单才反映关闭状态。

### 5. 智能分口径

禁止使用 model-rank `intelligence` 的 100 档位分。

已确定口径：**A. 多榜加权**。

计算规则：

1. 把每个来源归一到 0–100。
2. 权重：
   - Artificial Analysis / UnifyBench：40%
   - LiveBench 2.0 overall：25%
   - Text Arena / Arena rating：15%
   - BenchLeader / SWE-bench / Toolathlon / GPQA / 厂商官方评测：20%
3. OpenRouter usage 只用于热度辅助和异常检查，不进入分数。
4. 同代/同系列外推只用于缺席模型，标签仍为 `综合NN`。
5. 资料不足时写 `综合待评`。
6. 结果取整，名称统一为：`综合NN`。
7. 历史样本表只作为外推参考，后续按当前模型集合重算。

参考来源：

- Artificial Analysis Intelligence Index v5: `https://artificialanalysis.ai/articles/artificial-analysis-intelligence-index-v5`
- LiveBench 2.0: `https://livebench.ai/`
- Text Arena: `https://arena.ai/leaderboard/text`
- OpenRouter Rankings: `https://openrouter.ai/rankings/`
- BenchLeader Kimi K2.6: `https://www.benchleader.com/compare/claude-opus-5-5-vs-kimi-k2-6`
- SWE-bench: `https://www.swebench.com/`
- ByteDance Seed2.1: `https://seed.bytedance.com/en/seed2_1`
- LLMBoard Toolathlon: `https://www.llmboard.ai/benchmarks/toolathlon-verified-771`
- AI/TLDR GPQA: `https://ai-tldr.dev/models/best/open-source-reasoning`

本会话历史样本表（仅作外推参考，后续按当前模型集合重算）：

| 模型 | 综合分 |
|---|---:|
| kimi-k3 | 综合76 |
| kimi-k3.1-pro | 综合76 |
| kimi-k3.1-pro-highspeed | 综合74 |
| deepseek-v4.1-flash-1214 | 综合72 |
| deepseek-v4.1-flash | 综合72 |
| minimax-m4 | 综合70 |
| minimax-m4-highspeed | 综合70 |
| qwen4-max | 综合69 |
| qwen3.8-max | 综合69 |
| deepseek-v4-flash | 综合68 |
| glm-5.4 | 综合66 |
| glm-5.3 | 综合66 |
| qwen3.8-flash | 综合65 |
| deepseek-v4-pro | 综合65 |
| deepseek-v4-pro-official | 综合65 |
| doubao-seed-2.1-pro | 综合64 |
| glm-5.3-flashx | 综合64 |
| glm-5.3-flash | 综合63 |
| doubao-seed-2.2-turbo | 综合62 |
| glm-5.1 | 综合62 |
| glm-5 | 综合62 |
| mimo-v2.6-pro | 综合62 |
| doubao-seed-2.1-turbo | 综合61 |
| minimax-m3.1-flash | 综合61 |
| glm-5v-turbo | 综合60 |
| step-5-preview | 综合60 |
| minimax-m3 | 综合60 |
| mimo-v2.6-flash | 综合60 |
| qwen-3.6-plus | 综合60 |
| doubao-seed-code | 综合59 |
| doubao-seed-2.0-code | 综合59 |
| glm-4.7 | 综合58 |
| kimi-k2.6 | 综合58 |
| kimi-k2.5 | 综合58 |
| multimodal_image_kimi-k2.5 | 综合58 |
| deepseek-v3.1 | 综合58 |
| qwen-3.5 | 综合58 |
| minimax-m2.7 | 综合57 |
| doubao-2.0-mini | 综合56 |
| deepseek-v3 | 综合55 |
| code-review-judge | 综合55 |

### 6. 给三个显示位置加备注

已确定显示范围：**D. 三处都显示**。

- 下拉列表每一行：来自 Host catalog 的 `model.name`。
- 当前选中模型按钮：同样读取当前选中项的 `model.name`。
- 插件设置页：OUR 插件用 `traeDisplayName()`；其他 provider 按各自 display name 函数补同样后缀。

实现入口：

1. Host catalog：`buildModelCatalog()` 中给 `name` 追加 `综合NN`。
2. OUR channel-pack：`traeDisplayName()` 只在目标集合包含 TRAE 渠道时同步追加 `综合NN`。
3. 其他 provider 设置页：若当前模型集合含该 provider，定位其 display name 函数，按同样规则追加 `综合NN`。

补丁原则：

- map 的 key 用 `String(model.id).toLowerCase()`。
- 如果 `name` 已经含 `综合` / `权威` / `智能`，跳过追加，避免重复。
- 倍率必须保留在原模型名中；综合分追加在倍率之后。
- 未命中 map 时写 `综合待评`。
- 分数 map 随当前模型集合动态增删，历史 41 项只是初始种子。
- 修改前备份。
- 修改后跑 `node --check`。

本会话备份：

- `index.js.bak-composite-score-20261220-025048`
- `pack.js.bak-composite-score-20261220-025048`

修改后必须重启 DSH；当前进程会继续读旧 catalog。

## 验证清单

- [ ] `/v1/models` 可读，key 未出现在输出。
- [ ] 目标模型集合已按优先级解析：显式模型优先，未指定时取当前菜单全集。
- [ ] 目标模型 provider + id 完整。
- [ ] 目标模型逐个实测，有 OK / 502 / 429 结果。
- [ ] 失败模型按 provider 写入两个 disabledModels 文件。
- [ ] JSON `ConvertFrom-Json` 成功。
- [ ] YAML 用 `yaml` 包解析成功，目标 provider 禁用项数量与关闭清单一致。
- [ ] 两个 JS 文件 `node --check` 成功。
- [ ] 重启 DSH 后，下拉列表、当前按钮、插件设置页都显示 `模型 · x倍率 · 综合NN`。

## 故障处理

| 现象 | 处理 |
|---|---|
| `HOST_INPUT_DENIED` | 不点击 DSH host 窗口；改配置文件或用本地 API。 |
| 浏览器打开 DSH 地址被策略拒绝 | 用 PowerShell / Invoke-WebRequest 直接访问本地 API。 |
| TRAE batch 401 | 换 refreshable 账号；核对派生 machine/device；走 `127.0.0.1:7897` 代理。 |
| 网关清单与切换菜单不一致 | 以切换菜单为准；网关只作路由诊断。 |
| 智能分全是 100 | 停用 model-rank `intelligence`，改用多榜综合。 |
| 改完菜单没变化 | 当前进程缓存旧 catalog；重启 DSH。 |
| 倍率重复或者智能分重复 | 在追加前检查 `name` 是否已有 `综合` / `权威` / `智能`。 |

## 交付话术

输出时直接给结论：

```text
你要的是：下拉列表、当前按钮、插件设置页里，模型名后面同时显示倍率和可区分的智能备注。

已完成：
- 目标模型集合已核对
- 未连通模型已在插件层关闭
- 智能备注改为多榜综合分，显示格式：模型 · x倍率 · 综合NN
- 已备份并校验语法
- 重启 DSH 后三个位置同时生效
```

避免输出凭据、token、完整 `.credentials.yaml` 内容。
