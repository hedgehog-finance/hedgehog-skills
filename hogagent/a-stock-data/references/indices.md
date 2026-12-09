# 指数成分、权重、估值与交易日历

从 `a_stock_data.indices` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/indices.py)

| 调用 | 数据 |
|---|---|
| `index_constituents(index_code, provider='csi')` | 最近公布的沪深北指数成分 |
| `index_weights(index_code, provider='csi')` | 最近公布的指数权重（百分数） |
| `index_valuation(index_code)` | 中证指数 PE 和股息率 |
| `trading_calendar(year, month)` | 深交所整月交易日历 |

```python
from a_stock_data.indices import index_weights

weights = index_weights("000300", provider="csi")
```

`provider="csi"` 访问中证，`"cni"` 访问国证。使用返回表的实际日期，权重 5 表示 5%。指数成分和权重是最近披露的快照。`trading_calendar(year, month)` 返回所有自然日及交易标志。
