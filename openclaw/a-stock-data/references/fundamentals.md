# 财务三表、证券资料与 ST

从 `a_stock_data.fundamentals` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/fundamentals.py)

| 调用 | 数据 |
|---|---|
| `eastmoney_stock_info(code)` | 东财个股基本面 |
| `sina_financial_report(code, report_type='lrb', num=8)` | 新浪财报三表 |
| `bs_session()` | 管理 baostock 登录会话 |
| `baostock_valuation_history(code, start_date, end_date)` | 市盈率等历史估值、换手、停牌和 ST 标记 |
| `baostock_stock_basic(code)` | 上市、退市日期与状态 |
| `sw_industry_history()` | 申万行业归属变迁表 |
| `sw_industry_as_of(df, code, as_of)` | 查询指定日期有效的申万行业 |
| `st_stock_list()` | 全市场 ST 名单 |

```python
from a_stock_data.fundamentals import sina_financial_report

report = sina_financial_report("600519", report_type="lrb", num=4)
```

新浪 `lrb/fzb/llb` 分别取利润表、资产负债表和现金流量表。保留报告期和披露日。baostock 仅覆盖沪深；ST 备用源的实际范围见 `frame.attrs["coverage"]`。回测行业暴露时使用 `sw_industry_as_of` 取当时归属。

通达信 TCP 财务快照与 F10 使用独立模块。先调用 `from a_stock_data.tdx import tdx_client`，再调用 `client = tdx_client(check="finance")`。`client.finance(symbol="600519")` 取最近一期季报快照，`client.F10C(symbol="600519")` 列出可用栏目，`client.F10(symbol="600519", name="最新提示")` 取文本。
