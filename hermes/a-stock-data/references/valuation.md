# 前向 PE、PEG 与消化年数

从 `a_stock_data.valuation` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/valuation.py)

| 调用 | 数据 |
|---|---|
| `forward_pe(price, eps_forecast)` | 前向 PE |
| `pe_digestion(current_pe, cagr, target_pe=30)` | 按增长率估算达到目标 PE 的年数 |
| `calc_peg(pe, cagr)` | 前向 PE 与盈利增长率之比 |
| `full_valuation(code)` | 合并腾讯实时行情和同花顺一致预期 |

```python
from a_stock_data.valuation import pe_digestion

years = pe_digestion(45, 0.20, target_pe=30)
```

增长率按小数输入。30 倍是 `pe_digestion` 的默认目标，可传其他值。`full_valuation` 同时给出机构覆盖数；当年 EPS 缺失或非正、或高于目标 PE 且无法得到正增长时，`digest_years` 为空。

按股票比较估值时，对每个代码分别调用综合估值，保留当年和次年 EPS、覆盖机构数及无法估算的行。研究同一主题时，先用[研报检索](research.md)按文章去重，再以文章中的股票代码补充评级和原文。
