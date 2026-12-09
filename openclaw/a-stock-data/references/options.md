# ETF 期权合约、报价与希腊字母

从 `a_stock_data.options` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/options.py)

| 调用 | 数据 |
|---|---|
| `sina_option_codes(underlying='510050', call=True)` | 按到期月列出认购或认沽合约 |
| `sina_option_tquote(code)` | 单份合约 T 型报价 |
| `sina_option_greeks(code)` | 单份合约希腊字母与隐含波动率 |

```python
from a_stock_data.options import sina_option_codes

contracts = sina_option_codes("510050", call=True)
```

标的可选 `510050、510300、588000、510500`。清单的键是月份，值是合约代码列表；将其中一个合约代码传给报价或 Greeks 函数。`iv` 以小数表示。
