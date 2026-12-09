# 公司公告

从 `a_stock_data.filings` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/filings.py)

| 调用 | 数据 |
|---|---|
| `cninfo_announcements(code, page_size=30)` | 巨潮公告标题、类型、日期与公告详情链接 |

```python
from a_stock_data.filings import cninfo_announcements

rows = cninfo_announcements("600519", page_size=10)
```

正式公告按披露日检索，返回字典中的 `url` 指向详情页。需要深圳或上海公告的 PDF 地址时可用[备用来源](alternatives.md)的 `announcements_backup`；只需通达信 F10 最新提示可走[财务资料](fundamentals.md)。
