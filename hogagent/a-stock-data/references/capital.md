# 两融、股东、筹码与 ETF 份额

从 `a_stock_data.capital` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/capital.py)

| 调用 | 数据 |
|---|---|
| `margin_trading(code, page_size=30)` | 东财个股融资融券明细 |
| `block_trade(code, page_size=20)` | 大宗交易及营业部 |
| `holder_num_change(code, page_size=10)` | 股东户数及变化 |
| `dividend_history(code, page_size=20)` | 分红送转 |
| `stock_fund_flow_120d(code)` | 最近 120 个交易日个股资金流 |
| `chip_distribution(df, grid_size=300, decay=1.0)` | 根据日线和换手率估算筹码分布 |
| `etf_shares(date, exchange='SH')` | 沪深 ETF 份额（万份） |

```python
from a_stock_data.capital import margin_trading

records = margin_trading("600519", page_size=10)
```

筹码估算输入需要按时间从早到晚排列的 `high/low/close/turn`，换手率按百分数传入（0.31 表示 0.31%）。先过滤停牌日。上交所 ETF 份额支持指定历史日，深交所返回当前快照并校验日期。指定交易所的官方两融明细见[备用来源](alternatives.md)。
