---
name: ThsFinancial
description: >
  同花顺金融数据（ThsFinancial）。用户指定同花顺或 HiThink Financial-API 数据源，或需查询同花顺热榜、板块、龙虎榜、涨跌停池和集合竞价时使用。
  可检索标的，查询 A 股行情、财报与估值、指数、公募基金、期货期权、港股新股、快讯和公告，导出全市场 Parquet，指导配置及验证 API Key。
version: 1.0.1
---

# ThsFinancial · 同花顺金融数据

使用 [同花顺官方 REST API](https://github.com/Hithink-Tech-Org/Financial-API/tree/main/docs/api)。需要 Node.js 18+，无需安装 npm 包、Python 或 Gateway 插件。安装时保留整个 `ThsFinancial` 目录。命令中的 `<skill_path>` 换成技能绝对路径，`<workspace>` 换成工作目录。

## 配置 API Key

1. 登录[同花顺 API Key 管理页](https://fuyao.aicubes.cn/admin/)，复制已有可用 Key，或按提示创建一个。请用户在本机或宿主的密钥输入框操作。不要在对话中索取 Key，也不要写入命令行参数、项目文件、日志或报告。
2. 选择下列一种配置方式。脚本先读取 HogAgent 技能设置，再读取环境变量。Gateway 的 `hithink-finance` 插件凭据单独管理，本技能不会读取。刺猬 API Key 也不能用于同花顺。
3. 从实际运行技能的 Agent 环境执行检查。缺少 Key 时，给出管理页和配置方式，保留原查询条件，配置好后继续。

**HogAgent**　打开技能管理，选择 `ThsFinancial` 的配置，填写 API Key 并保存。手动配置时，把下面的条目合并至用户目录的 `~/.hogagent/skills_config.json`，替换占位符并保留其他技能。若设置了 `HOGAGENT_SYSTEM_DIR`，使用该目录下的同名文件。兼容旧字段 `apiKey`。

```json
{
  "ThsFinancial": { "api-key": "<在本机填入同花顺 Key>" }
}
```

**其他 Agent 或终端**　将 `HITHINK_FINANCE_API_KEY` 设为运行进程可读的密钥。桌面端、容器或后台服务需在各自的启动环境中设置并重新启动。以下临时配置只影响当前终端及其子进程，输入时隐藏 Key。

Bash / Zsh 下执行以下命令，粘贴 Key 后按回车。

```bash
read -rs HITHINK_FINANCE_API_KEY && export HITHINK_FINANCE_API_KEY
```

PowerShell

```powershell
$env:HITHINK_FINANCE_API_KEY = [System.Net.NetworkCredential]::new('', (Read-Host '同花顺 API Key' -AsSecureString)).Password
```

**配置检查与联网验证**

```bash
node "<skill_path>/scripts/call_api.mjs" --check
node "<skill_path>/scripts/call_api.mjs" --verify
```

`--check` 只确认本地凭据来源和格式。首次配置或换 Key 后，`--verify` 用 `meta.tickers.search` 检索 600519，最多返回一条，消耗一次请求。`verified: true` 说明检索请求通过，`matches` 表示命中数。其他接口的权限和数据覆盖以各自请求为准。日常取数直接执行目标查询即可。

## 选择接口

本地目录包含与 Hedgehog 同名的 115 个公开操作。无需 Key 即可按操作名片段或中文标题检索。`--describe` 返回必填项、参数类型、枚举、批量上限及对应官方文档链接。先核对接口字段和单位，再解读结果。

```bash
node "<skill_path>/scripts/call_api.mjs" --list 竞价
node "<skill_path>/scripts/call_api.mjs" --describe a-share.prices.historical-batch
```

| 接口 | 适用场景与选参 |
|---|---|
| `meta.tickers.search` | 先用名称或代码检索，核对资产类别、交易所和完整 `thscode`，保留前导零。 |
| `a-share.prices.snapshot` | 指定 `thscodes` 查快照，省略后按 `limit` 和 `offset` 翻页。涨幅 `price_change_ratio_pct` 已是百分数。 |
| `a-share.prices.historical` | 单标的日线。批量用 `historical-batch`，还支持 `1w`、`1mo`。显式选择 `none` 原价、`forward` 前复权或 `backward` 后复权。 |
| `a-share.financials.indicators` | `report` 如 `2025-4`。三张报表用 `--list a-share.financials` 查找，`period` 选 `annual` 或 `quarterly`，最近 N 期的 `limit` 与时间区间互斥。 |
| `a-share.special-data.hot-stock-list` | 热股日榜或小时榜。用 `--list special-data` 查龙虎榜、异动、涨跌停池、连板及竞价机会。 |
| `a-share-index.catalog.ths-index-list` | 先查板块代码，再查成分或指数行情。同花顺行业指数 `.TI` 与申万 `.SI` 分开。 |
| `fund.performance.nav` | 基金单位或复权净值。场内成交价用 `fund.market.snapshot`。收益和回撤接口从 `thscode`、`thscodes` 中选一项。 |
| `futures.contracts.list` | 先查期货合约，期权用 `options.contracts.list`。公开日 K 用 `day_1`，分时仅支持当前交易日。 |
| `hk-share.ipo.calendar-list` | 港股新股认购与待上市日历，详情用返回的 `issue_code`。 |
| `news.notice.list` | 公告详情传列表中的 `seq`，翻页保留 `next_ctime` 原值。快讯及异动解读用 `--list news`。 |
| `dump.market-dumps.daily-k.download-url` | 全市场约十年未复权日线。用 `--list dump` 查近十交易日增量和复权事件。脚本直接下载 Parquet。 |

公开范围不含 A 股分钟 K、逐笔、Level-2、端内主力资金流、港美股行情或研报原文。用户限定同花顺时明确说明缺口，不自行换源。

## 取数示例

```bash
node "<skill_path>/scripts/call_api.mjs" --api meta.tickers.search --q 贵州茅台 --limit 3
node "<skill_path>/scripts/call_api.mjs" --api a-share.prices.snapshot --thscodes 600519.SH
node "<skill_path>/scripts/call_api.mjs" --api a-share.prices.historical-batch --thscodes "600519.SH,000001.SZ" --interval 1d --adjust none --start 2025-01-02 --end 2025-01-10 --dir "<workspace>"
node "<skill_path>/scripts/call_api.mjs" --api a-share.financials.income-statements --thscode 600519.SH --period annual --limit 3
node "<skill_path>/scripts/call_api.mjs" --api dump.market-dumps.daily-k-10d.download-url --dir "<workspace>"
```

- 时间戳用 Unix 毫秒。`start`、`end`、`date_ms` 也可传 `YYYY-MM-DD`，脚本换算为上海当日零点。`start` 与 `end` 成对传入，最长 10 个自然年。指数日线从上海查询日向前滚动 5 年。ETF 日线跨度最多 5 年，较早区间可能为空，价格按前复权处理，即使 `adjust` 为 `null`。A 股交易日历仅近一年。
- `-batch` 每次最多 10 个完整代码，以英文逗号分隔，重复也计数。脚本检查分组、K 线周期和复权口径。回执 `missing` 列出未返回的代码，有分组但无记录的代码单独保留在数据中。核对数据时间、报告期和分页覆盖。保留 `null`，不要补零。
- 简单参数用命名选项。复杂值、游标或需保留原样的数字字符串，用 Agent 文件工具在工作区创建唯一的 UTF-8 JSON 参数文件 `tmp-ThsFinancial-<id>.json`，放入全部业务参数，不与命名业务参数混用。避开 `.hedgehog/`，用完删除。以下是 `fund.quota.list` 参数文件和调用方式。

```json
{ "tab": ["nazhi100"], "buy": true }
```

```bash
node "<skill_path>/scripts/call_api.mjs" --api fund.quota.list --params-file "<workspace>/tmp-ThsFinancial-<id>.json"
```

## 保存和交付

小结果在回执的 `data`。多代码、全市场快照、跨度超过 366 天或超过 256 KiB 的结果自动保存为 JSON。收集完整分页时逐页指定 `--dir`。可用 `--out` 指定新文件名，须保存在指定目录内。宿主提供业务根目录时附加 `--artifact-root` 登记来源。未指定目录时默认写入业务根目录或当前工作目录。

选择支持硬链接的本地目录。脚本先写私有临时文件，检查 Parquet 的文件头、页脚及可用的下载长度，完成后再创建最终文件名。已有文件不会被覆盖。文件结构检查无法验证所有数据页，分析前仍需用 Parquet 读取器核对字段与行数。

单次 JSON 响应上限 32 MiB，全市场 Parquet 上限 1 GiB。全市场历史优先用导出接口，临时签名链接只在进程内使用。交付大结果时给出回执中的文件路径、可核实的行数、时间范围和摘要。在结论附近标注“同花顺金融数据 API”，区分数据时间与请求时间 `observedAt`。

脚本只向 `https://fuyao.aicubes.cn/api/` 的目录内接口发送带 `X-api-key` 的 GET 请求。成功要求 HTTP 200 且业务码为 0。失败时保留安全的请求编号。1xxx 修正参数，2001/2003 检查 Key 和权限，2004 检查单项授权，3002/4040 等待数据就绪。串行取数，429/4001 按提示退避，日额度耗尽则当天停止。脚本不自动重试。
