# 涨跌停、连板与日内异动

从 `a_stock_data.limit_up` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/limit_up.py)

| 调用 | 数据 |
|---|---|
| `em_zt_pool(date)` | 当日涨停池 |
| `em_zb_pool(date)` | 当日炸板池 |
| `em_dt_pool(date)` | 当日跌停池 |
| `em_yzt_pool(date)` | 昨日涨停股今日表现 |
| `ths_limit_up_pool(date)` | 同花顺涨停原因与封板质量 |
| `limit_up_sentiment(date)` | 由各池计算炸板率、连板梯队等 |
| `cn_today()` | 北京时间当前日期 |
| `em_stock_monitor(only_active=True)` | 重点监控名单与有效期 |
| `em_price_anomaly(page_size=200, page_no=1)` | 交易异动明细 |
| `em_price_anomaly_count(page_size=50, page_no=1, sort_key='', sort_dir='')` | 按股票汇总的异动次数 |

```python
from a_stock_data.limit_up import limit_up_sentiment

summary = limit_up_sentiment("20260918")
```

涨跌停池及同花顺揭秘使用 `YYYYMMDD` 交易日。`em_stock_monitor(only_active=True)` 按北京时间筛选有效监控；异动明细和聚合接口分别分页。
