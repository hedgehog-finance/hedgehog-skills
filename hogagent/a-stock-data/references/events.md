# 预告、调研、增减持、回购、质押与新股

从 `a_stock_data.events` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/events.py)

| 调用 | 数据 |
|---|---|
| `earnings_forecast(code=None, report_date=None, limit=500)` | 上市公司业绩预告 |
| `institution_survey(code=None, start=None, end=None, detail=False, limit=500)` | 机构调研记录 |
| `holder_trades(code=None, direction=None, start=None, end=None, limit=500)` | 股东增减持 |
| `share_buyback(code=None, progress=None, limit=500)` | 回购方案与执行进度 |
| `equity_pledge(code=None, date=None, limit=5000)` | 中国结算质押比例 |
| `ipo_calendar(limit=100)` | 新股申购日历 |

```python
from a_stock_data.events import institution_survey

visits = institution_survey("600519", detail=False, limit=20)
```

东财机构调研的 `detail=False` 是一次调研一行，`True` 为逐机构明细；股东减持数量为负，单位万股。股权质押为沪深周度统计。保留公告日、对应报告期和数据单位。
