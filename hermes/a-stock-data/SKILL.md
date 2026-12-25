---
name: a-stock-data
description: 从公共数据源查询 A 股及相关市场的行情、研报、资金、财务公告、宏观、期货和可转债。适用于指定来源、补充覆盖或跨源核对。
version: 3.10.9
license: Apache-2.0
compatibility: Requires Python 3.9+ in the Hermes terminal runtime.
prerequisites:
  commands: [python]
required_environment_variables:
  - name: IWENCAI_API_KEY
    prompt: 问财 API Key（仅语义搜索与选股需要）
    help: 可在当前 Hermes 配置档中设置 IWENCAI_API_KEY，只查公开数据时可跳过。
    required_for: 问财语义搜索与选股
---

# A 股公共数据

先按数据需求选下表中的一篇参考，从对应 Python 模块导入函数。用户指定来源时沿用该来源；已有刺猬数据接口能满足需求时，可用本技能补充数据或交叉核对。

## 运行与依赖

使用目标 Agent 的 Python 3.9+。在任务环境安装全部依赖可运行 `python -m pip install -r "${HERMES_SKILL_DIR}/requirements.txt"`，其中 `${HERMES_SKILL_DIR}` 为本文件所在目录的绝对路径。只用部分来源时可按表安装。

| 依赖 | 何时需要 |
|---|---|
| `requests`、`urllib3>=1.26`、`pandas` | 通用网络查询、连接重试、数据表处理。数据源需能从运行环境联网访问。 |
| `numpy` | 筹码分布数值计算，也是 pandas 的依赖。 |
| `lxml` | 解析同花顺一致预期 HTML 表格，单票综合估值也用到它。 |
| `xlrd>=2.0`、`openpyxl` | 分别读取 XLS 和 XLSX，用于申万行业历史、社融、指数文件及深交所两融明细。 |
| `baostock>=0.8` | TCP 查询沪深估值历史、证券信息，以及 ST 名单的备用来源。 |
| `mootdx>=0.10` | 通达信财务快照和 F10，需要 TCP 7709 连通，库在用户目录 `~/.mootdx` 保存配置。 |
| `IWENCAI_API_KEY` | 仅问财语义搜索与选股需要。`IWENCAI_BASE_URL` 可覆盖默认地址 `https://openapi.iwencai.com`。 |

在任务脚本中把技能的 `scripts` 加入导入路径，随后只导入需要的函数。以下例子可离线核对市场代码。

```python
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(os.environ["HERMES_SKILL_DIR"]) / "scripts"))
from a_stock_data.tickers import to_joinquant

print(to_joinquant("sh000001"))  # 000001.XSHG，上证指数
```

## 问财配置

本地 CLI 首次加载时可按安全提示填写 `IWENCAI_API_KEY`，也可通过 `hermes config set IWENCAI_API_KEY <问财密钥>` 配置。Hermes 将密钥保存在当前配置档的 `.env`，加载技能后透传到终端和远程沙箱。只查公开数据时可跳过提示。

如需自定义服务，在同一配置档的 `.env` 设置 `IWENCAI_BASE_URL`，并将该变量名加入 `config.yaml` 的 `terminal.env_passthrough`，供终端和远程沙箱使用。[Hermes 环境变量透传](https://hermes-agent.nousresearch.com/docs/user-guide/secrets)

## 按任务选择

| 需要的数据 | 调用说明 |
|---|---|
| 行情快照、复权、分钟线、全市场日线、当日逐笔 | [行情与成交](references/quotes.md) |
| 研报原文、评级、问财搜索、机构预期 | [研报](references/research.md) · [估值计算](references/valuation.md) |
| 热点、龙虎榜、解禁、北向和板块流向 | [市场信号](references/signals.md) |
| 两融、大宗交易、股东、筹码、ETF 份额 | [资金与持仓](references/capital.md) |
| 财经快讯、新闻联播、投资者问答、人气榜 | [新闻](references/news.md) · [投资者互动](references/sentiment.md) |
| 财报三表、F10、历史估值、行业归属、ST 或公司公告 | [财务与证券资料](references/fundamentals.md) · [公告](references/filings.md) |
| 涨跌停、封板质量、异动或 ETF 期权 | [涨跌停与异动](references/limit_up.md) · [ETF 期权](references/options.md) |
| 社融、PMI、利率、宏观日历、指数权重或交易日 | [宏观与利率](references/macro.md) · [指数与交易日历](references/indices.md) |
| 期货、商品期权、金交所现货 | [期货与大宗商品](references/futures.md) |
| 业绩预告、调研、回购、质押、新股或转债 | [公司事件](references/events.md) · [可转债](references/convertibles.md) |
| 主源中断、交易所两融、北交所盘口或交叉验证 | [备用来源与口径](references/alternatives.md) |

## 从 a-stock-data 对齐到 hedgehog-company-index-data

### 证券代码

| 证券 | `a-stock-data` 的腾讯行情代码 | `hedgehog-company-index-data` 的查询字段与值 |
|---|---|---|
| 平安银行（股票） | `sz000001` | `stock_code = "000001.SZ"` |
| 上证指数（指数） | `sh000001` | `index_code = "000001.SH"` |
| 沪深 300（指数） | `sh000300` 或 `sz399300` | `index_code = "000300.SH"` |

合并记录时使用刺猬完整代码，保留前导零及交易所后缀（`.SH`、`.SZ`、`.BJ`）。只有名称时，在刺猬用 `getStockBasic` 查股票、`queryIndexBasic` 查指数。指数别名按刺猬的指数代码对应表转换。

### 个股行情

| 对照项 | `a-stock-data` 的公共数据源 | `hedgehog-company-index-data` 的个股接口 |
|---|---|---|
| 日线日期 | 腾讯 K 线 `date` | `trade_date`（`YYYY-MM-DD`） |
| 分钟时间与周期 | 腾讯 K 线 `datetime`，例如 `m5` 周期 | `trade_time`（北京时间），对应 `freq=5MIN` |
| 成交量 | 腾讯 K 线 `volume`，科创板股票为股，其余股票为手 | `vol`，日线和分钟线均为手（刺猬行情 Skill 2.x） |
| 成交额 | 腾讯 K 线缺此字段，留空。通达信个股日线 `amount` 为元 | `amount`，日线和分钟线均为千元（刺猬行情 Skill 2.x） |

先匹配完整代码、交易时间和周期，再按来源用十进制换算单位。刺猬旧版分钟文件可能为股、元，需核实版本与单位，不能按数值大小猜测。例如通达信日线成交额 250,000 元，对应刺猬日线的 250 千元。腾讯日线默认前复权，比较收盘价前先核实刺猬价格的复权方式。[行情与成交](references/quotes.md)

## 使用与报告

报告中注明来源、实际数据日期、获取时间、单位与复权方式。批量东财查询串行执行并复用模块的限流会话。出现超时、来源报错或返回不完整时，注明缺口；切换备用源前核对其时间范围和粒度。
