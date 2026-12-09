# 财经新闻与快讯

从 `a_stock_data.news` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/news.py)

| 调用 | 数据 |
|---|---|
| `eastmoney_stock_news(code, page_size=20)` | 东财个股新闻 |
| `cls_telegraph(page_size=50)` | 财联社电报 |
| `eastmoney_global_news(page_size=50)` | 东财全球资讯 |
| `wallstreetcn_lives(channel='global-channel', limit=50, cursor=None)` | 华尔街见闻快讯，支持频道和游标 |
| `cctv_news(date, with_content=True)` | 央视新闻联播目录及文字稿 |

```python
from a_stock_data.news import wallstreetcn_lives

page = wallstreetcn_lives("global-channel", limit=20)
```

见闻下一页使用 `page.attrs["next_cursor"]`。`cctv_news(date, with_content=False)` 只取节目目录；需要文字稿再取正文。新闻发布时间和采集时间分别保留。
