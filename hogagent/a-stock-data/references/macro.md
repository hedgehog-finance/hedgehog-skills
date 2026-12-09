# 社融、PMI、利率与宏观日历

从 `a_stock_data.macro` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/macro.py)

| 调用 | 数据 |
|---|---|
| `pboc_social_financing(year=None)` | 人民银行社融增量（月度，亿元） |
| `nbs_pmi()` | 统计局 PMI |
| `chinabond_yield_curve(start, end=None, curve='all')` | 中债收益率曲线 |
| `repo_fixing_rates(kind='FR')` | 银行间回购定盘利率 |
| `lpr_history()` | 贷款市场报价利率 |
| `macro_calendar(start, end=None, country=None, min_importance=1)` | 华尔街见闻宏观事件日历 |

```python
from a_stock_data.macro import repo_fixing_rates

rates = repo_fixing_rates("FR")
```

`chinabond_yield_curve` 可选 `treasury/bank_aaa/mtn_aaa/all`；`repo_fixing_rates` 可选 `FR/FDR`。宏观日历的起止日均计入，最多 92 天；`min_importance=0` 包含来源未评级的条目。
