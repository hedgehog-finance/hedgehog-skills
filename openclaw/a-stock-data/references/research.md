# 研报、PDF 与一致预期

从 `a_stock_data.research` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/research.py)

| 调用 | 数据 |
|---|---|
| `eastmoney_reports(code, max_pages=5)` | 个股研报、机构评级与 EPS |
| `download_pdf(record, target_dir='./reports')` | 下载研报 PDF，返回本地路径或 None |
| `eastmoney_industry_reports(industry_code='*', max_pages=5, begin='')` | 行业研报，* 为全部行业 |
| `ths_eps_forecast(code)` | 同花顺预测表，含年度、预测机构数、均值 |
| `iwencai_search(query, channel='report', size=50)` | 问财研报、公告或新闻语义搜索 |
| `iwencai_query(query, page=1, limit=50)` | 问财结构化选股查询 |
| `dedup_articles(articles)` | 跨次搜索按文章去重 |
| `sina_research_reports(code=None, page=1)` | 新浪研报列表，含机构和研究员 |

```python
from a_stock_data.research import eastmoney_reports

records = eastmoney_reports("600519", max_pages=1)
```

用东财记录的 `infoCode` 下载原文，例 `download_pdf(records[0], target_dir="reports")`，先检查列表有数据。新浪可补充日期、标题、机构和研究员，缺少评级。使用一致预期时取“均值”列并同时报告预测机构数。问财需要入口所列密钥。
