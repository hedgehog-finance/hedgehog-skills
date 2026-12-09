# 行情、K 线与分笔成交

从 `a_stock_data.quotes` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/quotes.py)

| 调用 | 数据 |
|---|---|
| `tencent_quote(codes)` | 腾讯实时价、估值及行情时间（quote_time，北京时间） |
| `tencent_kline(code, period='day', adjust=None, start=None, end=None, count=320)` | 沪深日周月线及 1/5/15/30/60 分钟线 |
| `tdx_daily_package(date)` | 通达信盘后包，指定日期全市场不复权日线及成交额 |
| `tencent_ticks(code)` | 沪深个股及 ETF 最近一个交易日的分笔成交 |
| `baidu_kline_with_ma(code, start_time='')` | 百度日 K 与 MA5/10/20 |
| `sina_adjust_factor(code, kind='qfq')` | 新浪前、后复权因子 |
| `apply_adjust(bars, factors, kind='qfq', price_keys=('open', 'high', 'low', 'close'))` | 将指定方向的因子应用于不复权行情 |

```python
from a_stock_data.quotes import tencent_kline

bars = tencent_kline("sh000001", period="day", adjust="", count=20)
```

腾讯 K 线的 `volume` 在科创板股票（688/689）以股计，其余按手计。沪深股票和 ETF 通常每手 100 股或份，可转债每手 10 张。分钟线只提供近期最多 320 根不复权数据，`turnover_rate_pct` 是换手率。需要日线成交额时用 `tdx_daily_package`；其成交量按股或份记录。

腾讯快照 `tencent_quote` 返回 `is_stale=True` 时，表示该价格可能来自上一次成交。遇到北交所旧码，按名称在刺猬 `getStockBasic` 核实现行代码，再比较同一交易日的行情。

腾讯逐笔为约三秒聚合的成交明细，`volume` 为手、`amount` 为元；不提供历史逐笔、北交所或交易所 Level-2 委托。`seq` 仅在本次取数内有效。收盘后查看 `frame.attrs["complete"]` 和 `missing_seq`：`False` 表示检测到缺笔，`None` 表示尚无法核对。

腾讯前复权采用等差口径，高分红标的长区间可能出现非正价。长区间可取不复权行情，再按同一方向调用 `sina_adjust_factor` 和 `apply_adjust`。个股前复权用除法、后复权用乘法；基金须同时应用拆分和分红。北交所日线走盘后包。
