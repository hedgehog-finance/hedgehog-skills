# 可转债条款与转股溢价

从 `a_stock_data.convertibles` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/convertibles.py)

| 调用 | 数据 |
|---|---|
| `convertible_bonds(include_delisted=False)` | 东财可转债条款、状态、价格、转股价值与溢价率 |

```python
from a_stock_data.convertibles import convertible_bonds

bonds = convertible_bonds(include_delisted=False)
```

`status` 区分 `upcoming/listed/delisted/unknown`。默认排除已摘牌转债。停牌或尚未上市时价格可以为空；筛选溢价率时同时检查状态和报价。
