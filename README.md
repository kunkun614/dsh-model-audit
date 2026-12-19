# dsh-model-audit

面向 DeepSeek Harness / DSH 的模型审计技能。按当前模型切换菜单或用户显式指定的模型，核对模型数量、倍率、连接状态、多榜综合分，并把结果写到模型切换菜单、当前选中按钮和插件设置页。

## 解决什么问题

DSH 里同一个模型经常有多个口径：

- 模型切换菜单显示的是用户真正可选的模型。
- 本地网关 `/v1/models` 只显示当前可路由的模型。
- OUR 插件设置页可能显示更多渠道模型。
- model-rank 的 `intelligence` 字段是插件正则档位，大量模型都是 100，无法判断好坏。
- 切换菜单只渲染 `name`，备注必须拼进模型名才会显示。

这个技能把这些口径统一成一套流程：**目标模型优先由用户指定，未指定时取当前切换菜单全集；测速、算分、关闭、备注全部围绕目标模型执行。**

## 功能

- 按 `技能/<模型名>` 或 `技能/<provider>/<模型名>` 处理指定模型。
- 未指定模型时，处理当前模型切换菜单里的全部模型。
- 查模型数量、provider、model id、积分倍率。
- 通过本地 OpenAI 网关批量测连接。
- 可用模式 + 重试模式：HTTP 200 即算连通，失败后默认再试 2 次。
- 3 次都失败的模型进入关闭清单。
- 按 provider 写入插件级 `disabledModels`。
- 多榜综合分：Artificial Analysis、LiveBench、Arena、BenchLeader、SWE-bench、Toolathlon、GPQA、厂商官方评测。
- 综合分显示为 `综合NN`，资料不足显示 `综合待评`。
- 把 `x倍率 · 综合NN` 写到三个位置：
  - 下拉列表每一行
  - 当前选中模型按钮
  - 插件设置页

## 触发方式

```text
技能/kimi-k3
技能/trae/kimi-k3
技能/kimi-k3,glm-5.4,deepseek-v4.1-flash
技能/当前模型全部测一遍
```

显式模型优先于当前菜单集合。指定后只处理指定模型，不扩展到菜单全集。

## 安装

把整个 `dsh-model-audit` 目录放到 DSH skills 目录：

```text
~/.dsh/skills/dsh-model-audit/
  SKILL.md
  README.md
  LICENSE
  scripts/
    disable-models.cjs
    parse-trae-catalog.cjs
    probe-models.ps1
```

Windows 默认路径：

```text
C:\Users\Administrator\.dsh\skills\dsh-model-audit\
```

安装后 DSH 会自动识别技能。

## 文件说明

| 文件 | 作用 |
|---|---|
| `SKILL.md` | 技能主说明、Iron Law、标准流程、验证清单、故障处理 |
| `scripts/probe-models.ps1` | 批量测模型连接，支持 `-ModelsFile` 和显式模型列表 |
| `scripts/parse-trae-catalog.cjs` | 解析 TRAE 远端目录，提取 id、展示名、倍率、折扣 |
| `scripts/disable-models.cjs` | 按 provider 批量写入 `disabledModels`，自动备份并校验 |

## 目标模型口径

优先级：

1. 用户显式指定的模型。
2. 当前模型切换菜单里的全部模型。
3. 当次消息里另给的筛选条件。

网关 `/v1/models` 和插件目录只作诊断对照，不决定目标集合。

## 连接判定

已确定口径为 **可用模式 + 重试模式并行**：

- HTTP 200 即算连通。
- 返回正文 `OK` 只作记录，不作为通过条件。
- 首次失败后默认再试 2 次，共 3 次。
- 任一尝试返回 HTTP 200：立即判定连通。
- 3 次都非 200：进入未连通清单。
- `429` / `502` 只作为失败原因记录。

## 综合分口径

权重：

| 来源 | 权重 |
|---|---:|
| Artificial Analysis / UnifyBench | 40% |
| LiveBench 2.0 overall | 25% |
| Text Arena / Arena rating | 15% |
| BenchLeader / SWE-bench / Toolathlon / GPQA / 厂商官方评测 | 20% |

OpenRouter usage 只用于热度辅助和异常检查，不进入分数。

同代/同系列外推只用于缺席模型，标签仍为 `综合NN`。资料不足写 `综合待评`。

## 参考来源

- [Artificial Analysis Intelligence Index v5](https://artificialanalysis.ai/articles/artificial-analysis-intelligence-index-v5)
- [LiveBench 2.0](https://livebench.ai/)
- [Text Arena](https://arena.ai/leaderboard/text)
- [OpenRouter Rankings](https://openrouter.ai/rankings/)
- [BenchLeader Kimi K2.6](https://www.benchleader.com/compare/claude-opus-5-5-vs-kimi-k2-6)
- [SWE-bench](https://www.swebench.com/)
- [ByteDance Seed2.1](https://seed.bytedance.com/en/seed2_1)
- [LLMBoard Toolathlon](https://www.llmboard.ai/benchmarks/toolathlon-verified-771)
- [AI/TLDR GPQA](https://ai-tldr.dev/models/best/open-source-reasoning)

## 安全说明

- 凭据只读不输出。
- 终端回复、日志、报告里不出现 access token。
- 修改插件配置前自动备份。
- 修改 JS 后执行 `node --check`。
- 修改 YAML / JSON 后执行解析校验。
- 当前 DSH 进程持有旧缓存，重启 DSH 后菜单显示最终结果。

## License

MIT
