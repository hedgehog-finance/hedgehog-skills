# 期货、商品期权与现货

从 `a_stock_data.futures` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/futures.py)

| 调用 | 数据 |
|---|---|
| `futures_daily(date, exchange)` | 交易所期货日行情 |
| `options_daily(date, exchange)` | 交易所期权日行情 |
| `futures_position_rank(date, exchange, symbol=None)` | 期货会员成交和持仓排名 |
| `futures_realtime(symbols)` | 新浪实时期货行情 |
| `futures_kline(symbol, start=None, end=None)` | 新浪单合约或主力连续日 K |
| `a50_futures()` | 新浪富时中国 A50 期指 |
| `sge_spot(instrument='Au99.99')` | 上金所现货日线 |

```python
from a_stock_data.futures import futures_kline

bars = futures_kline("M0", start="2026-09-01", end="2026-09-18")
```

交易所日表支持 `SHFE/INE/CZCE/CFFEX/GFEX`，排名覆盖前四所。大商所品种用新浪 `futures_kline` 或 `futures_realtime`；`M0` 表示豆粕主力连续。中金所期权表缺少 Delta 与 IV。
