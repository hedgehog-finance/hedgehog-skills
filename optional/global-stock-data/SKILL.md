---
name: global-stock-data
description: 编写 Python 获取美股、港股及全球市场数据，涵盖行情财报、期权、SEC 申报、做空、央行利率汇率、台股、能源与美国宏观。适用于公共数据或官方来源研究，按接口配置真实联系标识。
version: 2.3.1
license: Apache-2.0
metadata:
  upstream-version: "2.3.0"
---

# 全球市场数据

完整上游技能及所有内嵌 Python 实现、说明、更新记录和资源文件均保留在 [上游原文](references/upstream/SKILL.md) 所在目录。本入口只整理导航，不减少任何接口。

## 运行准备

使用 Python 3.9+ 和 `requests`；Windows 的时区支持另外需要 `tzdata`，依赖文件已按平台声明：

```bash
python -m pip install -r "<skill_path>/requirements.txt"
```

`<skill_path>` 是本 SKILL.md 所在目录的绝对路径。该技能提供代码配方，并非可直接导入的 Python 包；复制所需函数及公共依赖到任务脚本，按具体请求执行，不整篇运行所有示例。

SEC/BLS 入口使用真实机构或姓名及联系邮箱。生成任务脚本时将原文的 `SEC_CONTACT` 占位值替换为运行环境读取：

```python
import os
SEC_CONTACT = os.environ.get("SEC_CONTACT", "").strip()
if not SEC_CONTACT:
    raise RuntimeError("SEC/BLS 查询需要配置 SEC_CONTACT：真实姓名或机构及联系邮箱")
```

这是本地集成的配置约定，原始快照不会自动读取该变量。旧 Layer 7 的 `SEC_HEADERS` 也要改为同一真实标识，并复用官方请求出口的限流；不要发送原文示例邮箱。无需 SEC/BLS 的查询不要求此配置。

## 按需定位完整接口

读 [章节索引](references/index.md)，先查看原文“端点路由速查”“数据源合规分级”“市场代码规则”和目标接口依赖的公共 helper。逐层能力全部保留：

| 数据需求 | 原文章节 |
|---|---|
| 美股、港股行情和其他市场 K 线 | Layer 1–2 |
| MA、EMA、MACD、RSI、KDJ、布林带 | Layer 3 |
| 财报、估值、分析师预期、机构持仓 | Layer 4 |
| 资金流 | Layer 5 |
| 期权链、Greeks、IV、0DTE、VIX | Layer 6 |
| SEC Filing、XBRL 财务 | Layer 7 |
| 股票搜索、新闻、CIK 映射、市场列表 | Layer 8 |
| FINRA 空头成交量与做空余额 | Layer 9 |
| SEC 每日申报、全文检索、Form 4、13F | Layer 10 |
| SEC 全市场基本面横截面 | Layer 11 |
| 美债曲线、CFTC COT、财报日历 | Layer 12 |
| 央行利率、外汇、美国财政数据 | Layer 13 |
| 台湾交易所行情、估值、月营收等 | Layer 14 |
| 能源价格与库存 | Layer 15 |
| BLS 宏观、发布日程、失业金申领 | Layer 16 |

接口代码可能依赖其他层的函数，如 VIX 使用 Layer 13 日期检查。按函数名回查依赖定义并一起复制。保留 `official_get` 等公共出口的限流、错误区分和来源要求。

## 数据与来源处理

优先采用当前请求适用的官方来源。原文保留各源条款、署名要求及限制，取用相关源时读取对应部分；免 Key 不代表自动获得所有使用权限。遇到限制或不可用来源，说明该源状态并选择合适的已授权替代源。

明确美股、港股及其他市场代码与交易所时区。区分延迟与实时、成交量与空头余额、报告期与披露日；宏观历史值可能已修订，不能当成历史时点可得值。`DataNotAvailable`、配置错误、限流和网络失败分别处理；不吞掉失败伪装成无数据。

输出标注数据源、获取时间、覆盖期间、货币和单位、延迟与缺失；缓存及结果写入任务目录。上游原文中的实测日期是历史记录，不代表本次安装验证过实时接口。

## 与现有技能协作

遵从指定来源；已有 `hog-finnhub`/`hog-openbb` 已配置且满足请求时沿用。本技能用于用户需要官方或公共来源、SEC/FINRA/央行等特有数据、独立核验或可用备用源。A 股需求交给已安装的刺猬核心数据技能、`a-stock-data` 或 `tushare-data`；其他技能不是本技能的运行依赖。

完整 [上游 README](references/upstream/README.md)、[更新记录](references/upstream/CHANGELOG.md) 与 [来源及文件校验信息](UPSTREAM.md) 均可查阅。
