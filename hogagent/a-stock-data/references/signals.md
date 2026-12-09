# 热点、龙虎榜、解禁与板块资金

从 `a_stock_data.signals` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/signals.py)

| 调用 | 数据 |
|---|---|
| `ths_hot_reason(date=None)` | 同花顺强势股和题材归因 |
| `hsgt_realtime()` | 沪深股通当日分钟序列 |
| `save_northbound_snapshot(date, hgt, sgt, path)` | 把收盘流量按日期写入指定 CSV |
| `load_northbound_history(path, n=20)` | 读取已积累的本地历史 |
| `eastmoney_concept_blocks(code)` | 个股所属行业与概念 |
| `eastmoney_fund_flow_minute(code)` | 个股当日分钟资金流 |
| `dragon_tiger_board(code, trade_date, look_back=30)` | 个股龙虎榜记录与席位 |
| `lockup_expiry(code, trade_date, forward_days=90)` | 历史及未来限售解禁 |
| `industry_comparison(top_n=20)` | 行业涨跌幅排名 |
| `board_fund_flow(board_type='industry', period='today', top_n=20)` | 行业、概念或地域板块资金流 |
| `daily_dragon_tiger(trade_date=None, min_net_buy=None)` | 交易日全市场龙虎榜 |

```python
from a_stock_data.signals import board_fund_flow

ranking = board_fund_flow("industry", "today", top_n=10)
```

北向接口提供盘中分钟值；深股通字段可有缺失。需要历史收盘值时，传任务目录中的 CSV 路径给 `save_northbound_snapshot`。`load_northbound_history` 只能读取已经保存的日期。`board_type` 可选 `industry/concept/region`，`period` 见函数说明。
