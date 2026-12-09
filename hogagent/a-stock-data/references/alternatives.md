# 备用来源与口径

从 `a_stock_data.alternatives` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/alternatives.py)

| 调用 | 数据 |
|---|---|
| `margin_trading_backup(trade_date, exchange, code=None)` | 沪或深交易所两融明细 |
| `bse_quote_backup(trade_date, code=None)` | 北交所当前行情及五档快照 |
| `dragon_tiger_backup(trade_date)` | 沪深交易所龙虎榜 |
| `fund_flow_backup(code, days=60)` | 新浪个股日资金流 |
| `announcements_backup(code, page_size=20)` | 深交所或东财公告及 PDF 链接 |

```python
from a_stock_data.alternatives import margin_trading_backup

rows = margin_trading_backup("2026-09-03", "SH", code="600519")
```

按实际失败的来源切换，并标明切换后的数据期间和粒度。北交所行情日期必须与当前快照相符。沪深两融分所查询；上交所融券余额金额可缺失。新浪资金流为日频，只能替代日度查询。

研报列表可从东财切到新浪，快讯可在财联社、东财、见闻之间核对。沪深分笔只有腾讯最近一个交易日；期权、公司互动、事件驱动和可转债缺少同口径独立备用接口。

部分备用来源提供原始接口，适合交叉核对：

| 需求 | 来源与范围 |
|---|---|
| 沪深快照 | 上交所 `yunhq.sse.com.cn:32041/v1/sh1/snap/{code}`；深交所 `www.szse.cn/api/market/ssjjhq/getTimeData?marketId=1&code={code}`。 |
| 历史 K 线 | 同花顺 `d.10jqka.com.cn/v6/line/hs_{code}/01/last.js` 提供 JSONP 日线；周线用 `11`、月线用 `21`。查询 1/5/15 分钟线仍使用腾讯。 |
| 财务三表 | 同花顺 `basic.10jqka.com.cn/api/stock/finance/{code}_debt.json` 提供资产负债表；利润表、现金流量表分别使用 `_benefit.json`、`_cash.json`。 |
| 个股新闻、北向成交 | 新浪 `zhibo.sina.com.cn/api/zhibo/feed` 可按关联股票筛选快讯；港交所 `www.hkex.com.hk/chi/csm/DailyStat/data_tab_daily_{YYYYMMDD}c.js` 可核对沪深股通日度成交与活跃股。 |
