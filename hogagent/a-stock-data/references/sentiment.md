# 投资者互动与人气榜

从 `a_stock_data.sentiment` 导入所需函数。[实现与返回字段](../scripts/a_stock_data/sentiment.py)

| 调用 | 数据 |
|---|---|
| `cninfo_irm(code, page_size=30, page_num=1)` | 深市互动易问答 |
| `ths_hot_list(period='hour')` | 同花顺热榜与概念 |
| `em_hot_rank(top=50)` | 东财个股人气榜 |
| `em_hot_concept(code)` | 个股热门概念 |
| `sse_e_interaction(code=None, kind='answered', page=1, page_size=10)` | 沪市上证 e 互动问答 |

```python
from a_stock_data.sentiment import sse_e_interaction

answers = sse_e_interaction("600519", kind="answered", page_size=10)
```

沪市问答用上证 e 互动，深市用互动易。`kind="questions"` 可取提问，`kind="answered"` 取已有回复。回复日期采用北京时间。热榜按来源和抓取时间解读。
