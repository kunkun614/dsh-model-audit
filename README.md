<div align="center">

# dsh-model-audit

<p>
  <img src="https://img.shields.io/badge/DSH-skill-3B8276?style=flat-square" alt="DSH Skill" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-6E9B90?style=flat-square" alt="Node.js >=18" />
  <img src="https://img.shields.io/badge/platform-Windows-547DAE?style=flat-square" alt="Windows" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-7889B6?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <strong>把 DSH 下拉列表里那堆模型，挨个真打一遍。<br />能用的留下、挂掉的关门、限额的放一马，菜单后面直接挂上倍率、综合分和等级。</strong>
</p>

<p>
  <a href="#-为什么写它">为什么写它</a> ·
  <a href="#-它能替你省掉什么">能省掉什么</a> ·
  <a href="#-3-步上手">3 步上手</a> ·
  <a href="#-它到底动了哪些文件">动了哪些文件</a> ·
  <a href="#-分数怎么来">分数怎么来</a> ·
  <a href="#-顺手带的三个脚本">附带脚本</a> ·
  <a href="#-换机怎么改路径">换机改路径</a>
</p>

</div>

---

## 💡 为什么写它

模型一多，菜单就成了盲盒。名字看不出贵不贵、强不强、还能不能连；点下去转半天圈，最后弹一个 502。一个一个手动试太烦，只看榜单又跟本机网关的实际路由对不上。

这东西是我自己天天对着 DSH 那几十个模型折腾出来的，不猜、不按名字估分，直接拿你本机网关的真实模型清单开打。

| 平时碰到的烦心事 | 它怎么处理 |
|---|---|
| 列表里混着 502、TLS 断连、HTML 错误页，点一次卡一次 | 并发实测，持续故障的写进两处 `disabledModels`，只加不删，先备份 |
| 429 / 4011 / 限流 / 解禁其实过一阵就好了，误关很亏 | 按错误文案分流，这类一律保留，只给菜单挂个 `-限流` / `-解禁` |
| 倍率、强弱、擅长什么都得另外翻记录 | 真实实体分数归一后写进三处显示，倍率 + 综合分 + 优良差 + 主标签 |
| 新接入的模型没分数，很多工具干脆按名字蒙一个 | 不蒙。让 AI 当场自己找当下能查到分数的网站，抓真实分数；实在查不到写「综合待评」 |
| 故障状态变来变去，手动改备注迟早对不上 | 后缀由当次实测生成，模型恢复连通后自动去掉，不留脏尾巴 |
| 改配置怕把 DSH 改崩 | 每次动文件先留 `.bak-*` 备份，写完跑 `node --check` 和 JSON/YAML 解析 |

## 🔥 它能替你省掉什么

### 1. 一条命令，87 个模型真打一遍

从 `GET /v1/models` 取出当前网关能路由的模型，对每个发一次真实对话请求（`Reply with OK only.`，`max_tokens=16`，`temperature=0`）。12 并发、15 秒超时、最多 3 次，任意一次 HTTP 200 就算连通。不是 ping 端口，不是读配置文件，是真让它回一句话。

本机最近一次跑完的数字：目标 87 / 连通 57 / 关闭持续故障 11 / 保留限流 19，全程约 1 分钟。

### 2. 关掉坏门，但手别伸向限额的模型

`502`、`TLS`、连接重置、超时、返回 HTML 这种没救的，写进 `settings-legacy.yaml` 和 `channel-pack/state.json` 两处禁用清单，两边保持一模一样。

`限流`、`解禁`、`429`、`4011`、`rate limit`、`quota` 这类只是暂时不给过，不动禁用清单，只标状态。等它缓过来再跑一次，标记自己就消失了。

### 3. 三个地方同时挂上人能看懂的备注

| 显示位置 | 对应文件 | 改的内容 |
|---|---|---|
| 模型下拉列表、当前模型按钮 | `dsh-api-settings-controller/lib/index.js` | `MODEL_INTELLIGENCE_NOTES`、`MODEL_RATE_NOTES`、`MODEL_ERROR_NOTES` |
| OUR 插件设置页 | `channel-pack/pack.js` | `MODEL_COMPOSITE_NOTES`、`MODEL_RATE_NOTES`、`MODEL_ERROR_NOTES` |

备注长这样：

```text
模型名 · x倍率 · 综合NN-优/良/差-适合标签
模型名 · x倍率 · 综合NN-优/良/差-适合标签-限流
模型名 · 默认 · 综合待评-差-适合办公
```

连通的模型末尾干干净净，只有出问题的才追加状态。状态后缀按 `-解禁 > -限流 > -超时 > -连接失败 > -502 > -503 > -错误` 的优先级挑一个，不会堆叠。重复运行不会把备注一遍遍追加。

### 4. 分数不靠名字猜，靠当场挖到的真实信息

技能里**没有写死任何评测网站、域名或 URL**。每次接入新模型或需要补分，执行技能的 AI 自己搜当下能用的信息源，一路往下挖：

- 权威综合榜、官方评测 → 其他榜单、其他网站、细分榜、厂商官方模型卡 → 新闻、发布公告、评测文章、个人评测、社区实测、论坛对比。
- 各来源标准不一样（0–100、Elo、名次、定性说法），**不套脚本公式**，由 AI 找共同锚点模型对齐、把定性描述转成保守区间、交叉印证并写明折算理由，写进 `aiNotes`。
- 脚本把榜分与 AI 折算分一起归一加权、按锚点标定到 0–100。
- 所有层级都挖遍仍一点线索都没有，才写 `综合待评`。绝不因为名字里带 `flash` 或 `opus` 瞎给分。
- 证据带 `fetchedAt` 和来源 URL，报告里原样列出来。超过 6 小时标 `[STALE]`，必须先重抓再复跑。

### 5. 一份能对着排查的报告

跑完在 `Downloads\model-audit-auto-report.md` 落一份 Markdown：连通模型评分（带实测延迟）、异常标记、已关闭清单（含每次尝试的状态码和报错原文）、保留限流清单、无分清单、本次评分证据来源、AI 跨源折算依据、所有备份文件路径。哪条模型为什么被关、分数怎么折算出来的，翻报告就知道。

### 6. 不碰你的密钥

`api-key` 只读来拼 `Authorization` 头，不打印、不写报告、不进备份。凭据文件和 token 永远不会出现在输出里。

## 🚀 3 步上手

### 第 1 步：放进技能目录

把整个仓库（或解压后的文件夹）放到 DSH 的技能目录，目录名保持 `dsh-model-audit`：

```text
C:\Users\Administrator\.dsh\skills\dsh-model-audit\
├── SKILL.md
├── README.md
├── LICENSE
├── data\
│   ├── model-scores.json
│   ├── entity-evidence.json
│   └── entity-aliases.json
└── scripts\
    ├── run-full-audit.cjs
    ├── fetch-authority-scores.cjs
    ├── disable-models.cjs
    ├── parse-trae-catalog.cjs
    └── probe-models.ps1
```

DSH 会自动识别新技能，不用重启来加载技能本身。

### 第 2 步：跑

最省事的办法，在 DSH 里直接输入：

```text
/dsh-model-audit
```

加载即执行，一句多余的话都不问。命令行里单跑也行：

```powershell
node C:\Users\Administrator\.dsh\skills\dsh-model-audit\scripts\run-full-audit.cjs
```

正常输出长这样：

```text
[1/6] 目标模型 = 87
evidence=99 sources=10 anchors=8 calibration k=0.5423 b=34.6939
scored = 50 / 74; other-site = 39; no-score = 24
[2/6] 连通 = 57 / 未连通 = 30
[3/6] 关闭持续故障 = 11，保留限流/解禁 = 19
[4/6] 三处显示备注已写入，评分键 = 74，异常标记 = 30，无权威实体分 = 19
[5/6] 报告 = C:\Users\Administrator\Downloads\model-audit-auto-report.md
[6/6] DONE — 重启 DSH 后生效；凭据未输出
```

跑之前确认本机网关在 `http://127.0.0.1:8326/v1` 上活着，且 `C:\Users\Administrator\.dsh\openai-gateway\api-key` 存在。

### 第 3 步：重启 DSH

当前进程把旧 catalog 缓在内存里了，重启之后下拉列表、当前按钮、设置页三处备注一起生效。不重启的话文件已经改好，但界面还显示旧的。

## 🔍 它到底动了哪些文件

脚本只改下面 4 个文件，每个在改动前都会生成带时间戳的 `.bak-audit-*` 副本：

| 文件 | 用途 | 改什么 |
|---|---|---|
| `C:\Users\Administrator\.dsh\channel-pack\state.json` | OUR 运行状态 | `disabledModels.<provider>`，只增 |
| `C:\Users\Administrator\.dsh\settings-legacy.yaml` | 旧版设置 | `channel-pack.disabledModels.<provider>`，只增 |
| `D:\dw\ai2\resources\app\dsh\node_modules\@deepseek-ai\dsh-api-settings-controller\lib\index.js` | 宿主模型目录 | 三张备注表（`buildModelCatalog()` 附近） |
| `C:\Users\Administrator\.dsh\profiles\desktop\node_modules\dsh-our-free-model\vendor\channel-pack\pack.js` | OUR 设置页 | 三张备注表（`withModelNote()` 附近） |

另外 `data/model-scores.json` 与 `data/authority-scores.json` 会写入当次归一结果，`data/entity-evidence.json` 由执行技能的 AI 在补分时更新。

写完之后脚本会做三件事：`JSON.parse` 校验 state、`YAML.parse` 校验 yaml、对两个 `.js` 跑 `node --check`。任何一步不过就报错退出，不静默留半截文件。

想回退的话，拿报告末尾列出的备份路径直接覆盖回去，再重启 DSH。

## 📊 分数怎么来

1. **采集与折算**：AI 自己搜当下能用的信息源（权威榜、其他榜单、新闻、公告、个人评测、社区实测），抓真实信息并按下面格式写进 `data/entity-evidence.json`。技能代码里不出现任何网站名或 URL。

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
      "reason": "跨标准折算依据：与某锚点模型的对比、定性描述、时效与可信度"
    }
  ]
}
```

`aiNotes` 放新闻、个人评测这类非标准化信息：AI 自己对照不同尺度、找共同锚点、交叉印证后给等效分和理由，写进报告备查。

2. **归一**：每条证据按 `原始分 / 当次尺度 × 100` 折算，再按权重加权。
3. **标定**：用锚点做单调线性标定，落到既定 0–100 尺度。

| 锚点 | 目标分 | 锚点 | 目标分 |
|---|---:|---|---:|
| claude-opus-5.5 | 86 | kimi-k3 | 76 |
| gpt-6.3-astra | 83 | glm-5.4 | 66 |
| gemini-4-argon | 72 | minimax-m4 | 70 |
| kimi-k3.1-pro | 76 | gemini-helium | 80 |
| deepseek-v4.1-flash-1214 | 72 | gemini-4-hydrogen | 78 |

- **等级**：优 ≥72，良 60–71，差 <60。
- **主标签**：`编程` / `推理` / `办公` / `轻量`，只给一个；新模型按综合分和编程类证据推导，不看名字。
- **倍率**：官方目录 → 公开权威资料 → 查不到写 `默认`；免费路由写 `免费`。
- `data/entity-aliases.json` 存官方确认的同一模型/路由别名，复用其真实实体分，不算猜分。

凑分时翻过的公开来源之类，不写死在技能里；每次跑完的报告会把当次实际用到的来源和 URL 列出来。

## 🧰 顺手带的三个脚本

主入口之外还有三个单独用的小工具，都在 `scripts\` 下。

**只测连通，不改任何文件：**

```powershell
powershell -File C:\Users\Administrator\.dsh\skills\dsh-model-audit\scripts\probe-models.ps1
powershell -File ...\probe-models.ps1 -Models "our-free-model/~recursive/flint-latest:free","gpt-6-astra" -Retries 1
powershell -File ...\probe-models.ps1 -ModelsFile C:\path\to\models.json -Base "http://127.0.0.1:8326/v1"
```

**手动关掉某个模型（两处清单同步写，自动备份）：**

```powershell
node C:\Users\Administrator\.dsh\skills\dsh-model-audit\scripts\disable-models.cjs --provider our-free-model --models "bad-model-a,bad-model-b"
```

可选参数 `--state <state.json 路径>`、`--yaml <settings-legacy.yaml 路径>`。

**把 Trae 目录 JSON 拆成可读清单：**

```powershell
node C:\Users\Administrator\.dsh\skills\dsh-model-audit\scripts\parse-trae-catalog.cjs C:\Users\Administrator\AppData\Local\Temp\trae-catalog-xxx.json
```

不传参数时用脚本里写死的默认路径。

## 🛠 换机怎么改路径

说句实在话：这套脚本是按我这台 Windows 机器写的，路径直接写在 `run-full-audit.cjs` 开头（第 18–28 行）。换机器不用重装什么依赖——全是 Node 内置模块——把那几行常量改成你自己的路径就能跑：

```js
const KEY_FILE = 'C:/Users/Administrator/.dsh/openai-gateway/api-key'
const BASE = 'http://127.0.0.1:8326/v1'
const HOST_FILE = 'D:/dw/ai2/resources/app/dsh/node_modules/@deepseek-ai/dsh-api-settings-controller/lib/index.js'
const PACK_FILE = 'C:/Users/Administrator/.dsh/profiles/desktop/node_modules/dsh-our-free-model/vendor/channel-pack/pack.js'
const STATE_FILE = 'C:/Users/Administrator/.dsh/channel-pack/state.json'
const YAML_FILE = 'C:/Users/Administrator/.dsh/settings-legacy.yaml'
const YAML_LIB = 'C:/Users/Administrator/.dsh/profiles/desktop/node_modules/yaml/dist/index.js'
const OUT_DIR = 'C:/Users/Administrator/Downloads'
```

`CONCURRENCY = 12`、`RETRIES = 2`（即总共最多 3 次）、`TIMEOUT_MS = 15000` 也在同一段，网络慢可以调小并发、放大超时。

另外两个前提别漏：`HOST_FILE` 里要有 `MODEL_INTELLIGENCE_NOTES` / `MODEL_RATE_NOTES` / `MODEL_ERROR_NOTES` 三张 `var ... = {...};` 表，`PACK_FILE` 里要有 `MODEL_COMPOSITE_NOTES` / `MODEL_RATE_NOTES` / `MODEL_ERROR_NOTES`。脚本靠正则定位这几张表，找不到会直接报 `map not found`，不会乱写。

## ✅ 跑完怎么验收

- 两处 `disabledModels` 内容一致，没有一边关了一边还开着
- `node --check` 对 `index.js` 和 `pack.js` 都通过
- 报告里没有按名字估的分；查不到真实分数的写 `综合待评`
- `entity-evidence.json` 的 `fetchedAt` 是当次采集时间，每条来源带 URL，报告里没有 `[STALE]`
- 报告和输出里看不到任何 key、token 或凭据文件内容
- 重启 DSH 后，下拉列表、当前按钮、设置页三处备注都能看到

## 📄 许可

MIT
