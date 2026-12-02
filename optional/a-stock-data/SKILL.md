---
name: a-stock-data
description: 编写 Python 获取 A 股及相关市场真实数据，涵盖行情逐笔、研报、资金、财务公告、ETF 期权、宏观利率、期货大宗和可转债。适用于需要公共数据源或现有接口未覆盖的数据查询；iwencai 语义搜索另需 Key。
version: 3.10.6
license: Apache-2.0
metadata:
  upstream-version: "3.10.5"
---

# A 股全栈数据

完整保留上游十五层、87 个能力入口及其内嵌 Python 实现，以及文档、测试、资源与历史记录。本入口负责定位和项目集成，完整内容见 [上游技能原文](references/upstream/SKILL.md)。

## 运行准备

使用 Python 3.9+。全部上游依赖列于 `requirements.txt`；安装到目标 Agent 的 Python 环境：

```bash
python -m pip install -r "<skill_path>/requirements.txt"
```

`<skill_path>` 是本 SKILL.md 所在目录的绝对路径。多数接口无需 Key；仅 iwencai 语义研报搜索需要环境变量 `IWENCAI_API_KEY`，可选 `IWENCAI_BASE_URL`。不要将凭证写进代码或结果。

这是包含完整代码的技能文档，不是已封装的 Python 包或统一 CLI。从原文复制当前任务所需函数及其依赖到任务脚本，再运行选定查询；不要整篇执行示例。

## 按需加载，不减少能力

先读 [章节索引](references/index.md)，再局部读取原文的“端点路由速查”“数据源优先级”“Prerequisites”及目标层。原文提供以下全部能力：

| 数据需求 | 原文章节 |
|---|---|
| 实时行情、复权 K 线、盘后包、当日逐笔 | Layer 1 |
| 研报、一致预期、语义搜索 | Layer 2 |
| 热点、北向、龙虎榜、解禁、板块资金 | Layer 3 |
| 融资融券、大宗、股东、分红、筹码、ETF 份额 | Layer 4 |
| 财经新闻 | Layer 5 |
| 财务三表、F10、估值历史、ST、行业变迁 | Layer 6 |
| 公司公告 | Layer 7 |
| 涨停、连板、炸板、监控与异动 | Layer 8 |
| ETF 期权 | Layer 9 |
| 舆情互动 | Layer 10 |
| 社融、PMI、利率、宏观日历 | Layer 11 |
| 指数成分、权重、估值、交易日历 | Layer 12 |
| 期货、大宗商品、商品与股指期权 | Layer 13 |
| 业绩预告、机构调研、增减持、回购、质押、新股 | Layer 14 |
| 可转债 | Layer 15 |

复制接口时同时带入其公共 helper、导入和常量；V3.9/3.10 新入口尤其依赖 V3.9 共用 helper。通过函数名回查定义，不能只拷贝入口函数。原文“备用源速查 & 降级策略”保留所有备用源。

## 执行口径

- 先确认标的市场并按原文 `norm_ticker()` 归一化；保留 `sh000001` 与 `sz000001` 的歧义区别。北交所迁移旧代码可能返回陈旧行情，检查时间戳与 `is_stale`。
- 优先采用目标接口支持的腾讯或交易所来源；东财请求复用 `em_get()` 的会话和限流。失败时报告原因并按原文备用源切换，不将请求失败伪装成空数据。
- mootdx 行情命令在本快照中已标为失效留档；使用原文当前推荐入口。baostock 不支持北交所；逐笔能力仅覆盖文档说明的最近交易日和市场。
- 核对成交量单位、复权、交易时区、财报公告日与报告期；科创板和其他市场的量单位可能不同。跨来源对比必须先统一口径。
- 输出带来源、获取时间、数据期间、复权和单位，报告缺段和延迟。原文历史实测记录不代表当前在线接口已验证。生成的脚本、缓存和数据写入任务目录。

## 与现有技能协作

遵从用户指定来源。已有刺猬核心技能满足请求时沿用；本技能补充公共数据、交叉验证及未覆盖接口。需要 Tushare 账户接口时使用已安装的 `tushare-data`；全球市场数据使用已安装的 `global-stock-data`、`hog-finnhub` 或 `hog-openbb`。缺少其他技能不影响本技能独立使用；更换来源时注明差异。

完整 [上游 README](references/upstream/README.md)、[更新记录](references/upstream/CHANGELOG.md) 和 [来源及文件校验信息](UPSTREAM.md) 均保留。上游测试位于 `references/upstream/tests/`，以该上游目录作为测试根目录运行；在线测试仅在实际需要时启用。
