---
name: tushare-data
description: 使用 Tushare 获取 A 股、指数、基金、财务、估值、资金流和宏观数据，支持清洗、比较及导出。适用于用户指定 Tushare 或需要其接口覆盖且已配置 Token 的数据研究任务。
version: 1.1.17
metadata:
  upstream-version: "1.1.16"
---

# Tushare 数据研究

将自然语言数据需求转成可复现的 Tushare 查询、整理与导出。完整上游技能、全部接口索引和示例均保留，入口整理不减少功能。

## 运行准备

需要 Python 3.7+、`tushare` 和 `pandas`。用目标 Agent 的 Python 环境安装依赖：

```bash
python -m pip install -r "<skill_path>/requirements.txt"
```

`<skill_path>` 替换为本 SKILL.md 所在目录的绝对路径。Token 由运行环境的 `TUSHARE_TOKEN` 提供；不要将其写入脚本、命令参数或输出。SDK 初始化须显式读取环境变量：

```python
import os
import tushare as ts

token = os.environ.get("TUSHARE_TOKEN", "").strip()
if not token:
    raise RuntimeError("请在运行环境配置 TUSHARE_TOKEN")
pro = ts.pro_api(token)
```

权限和频率受 Tushare 账户及接口限制。缺少 Token 时说明缺少的配置；不要把鉴权失败当成无数据。原始演示脚本使用 `ts.pro_api()`，没有显式读取环境变量，复用时应改用上述初始化；原文和示例保留不改。

## 按需读取完整能力

- 先看 [章节索引](references/index.md)，定位 [完整上游技能](references/upstream/SKILL.md) 的意图分类、标的解析、参数规范及所需工作流。
- 查询接口时读 [完整数据接口索引](references/upstream/references/数据接口.md)，再按其中链接核对目标接口参数、字段、权限和限频。
- [股票示例](references/upstream/scripts/stock_data_demo.py) 与 [基金示例](references/upstream/scripts/fund_data_demo.py) 是原始参考代码。复用前核对当下接口文档与字段，处理空表，不要直接运行全部示例。
- 财务、资金、板块、新闻、宏观、导出和综合研究模板全部保留在上游原文中，按任务读取相关章节。

## 查询与交付

明确证券及市场、日期范围、交易频率、复权和单位；`000001` 等歧义代码不可盲猜。长区间分段取数，合并去重并保留失败分段。参数和权限错误不盲重试；瞬时网络错误采用有限重试。

财报按公告日和报告期区分，历史研究避免未来信息。区分空数据、限频、权限不足与请求失败。输出注明来源、接口、取数时间、数据期间、单位、复权、缺失情况；文件写入当前任务输出目录，不写回技能快照。

## 与现有技能协作

用户指定数据源时遵从指定。未指定且现有 `hedgehog-company-index-data`、`hedgehog-macro-industry-data` 或 `hedgehog-news-reports` 已满足需求时沿用；需要 Tushare 特有接口、用户账户权限或交叉核验时使用本技能。公共 A 股来源可由已安装的 `a-stock-data` 补充，但更换来源要说明口径差异。其他技能不是本技能的运行依赖。

来源、固定提交、原始版本与许可状态见 [UPSTREAM.md](UPSTREAM.md)；本地版本为集成版本。
