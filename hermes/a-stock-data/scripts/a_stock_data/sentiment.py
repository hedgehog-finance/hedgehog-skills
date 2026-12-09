# Adapted from Simon 林 / a-stock-data (Apache-2.0). See UPSTREAM.md.
"""投资者互动与热榜。"""

import datetime as _dt
import html as _html
import re
from datetime import datetime

import requests

from .common import UA, parse_json, request_source, require_fields, source_frame
from .tickers import get_prefix, norm_ticker


def cninfo_irm(code: str, page_size: int = 30, page_num: int = 1) -> list[dict]:
    """互动易问答（巨潮，深市公司）。code: 6位代码。沪市公司实测返回 0 条，请用 sse_e_interaction()。
    返回每条: code/company/question(投资者提问)/answer(公司回复,None=未回复)/
    answerer(回答方)/ask_time。"""
    try:
        r1 = requests.post(
            "https://irm.cninfo.com.cn/newircs/index/queryKeyboardInfo",
            data={"keyWord": code},
            headers={"User-Agent": UA},
            timeout=10,
        )
        d1 = r1.json().get("data") or []
        if not d1:
            return []
        org_id = d1[0].get("secid")
        # ⚠️ 第二步参数必须放 query string（POST 但 body 空），否则 HTTP 400
        params = {
            "_t": 1,
            "stockcode": code,
            "orgId": org_id,
            "pageSize": page_size,
            "pageNum": page_num,
            "keyWord": "",
            "startDay": "",
            "endDay": "",
        }
        r2 = requests.post(
            "https://irm.cninfo.com.cn/newircs/company/question",
            params=params,
            headers={"User-Agent": UA},
            timeout=10,
        )
        rows = r2.json().get("rows") or []
    except Exception as e:
        print(f"[WARN] 互动易请求失败: {e}")
        return []
    out = []
    for it in rows:
        pd = it.get("pubDate")
        out.append(
            {
                "code": it.get("stockCode"),
                "company": it.get("companyShortName"),
                "question": it.get("mainContent"),
                "answer": it.get("attachedContent"),
                "answerer": it.get("attachedAuthor"),
                "ask_time": datetime.fromtimestamp(pd / 1000).strftime("%Y-%m-%d %H:%M") if pd else "",
            }
        )
    return out


EM_HOT_BODY = {"appId": "appId01", "globalId": "786e4c21-70dc-435a-93bb-38"}


def ths_hot_list(period: str = "hour") -> list[dict]:
    """同花顺热榜（单接口拿名称+人气+概念标签+排名变化）。period: hour/day。
    返回每只: rank/code/name/heat(人气值)/pct/rank_chg(排名变化)/concepts(概念标签)/tag。"""
    try:
        r = requests.get(
            "https://dq.10jqka.com.cn/fuyao/hot_list_data/out/hot_list/v1/stock",
            params={"stock_type": "a", "type": period, "list_type": "normal"},
            headers={"User-Agent": UA},
            timeout=10,
        )
        lst = (r.json().get("data") or {}).get("stock_list") or []
    except Exception as e:
        print(f"[WARN] 同花顺热榜失败: {e}")
        return []
    out = []
    for it in lst:
        tag = it.get("tag") or {}
        out.append(
            {
                "rank": it.get("order"),
                "code": it.get("code"),
                "name": it.get("name"),
                "heat": it.get("rate"),
                "pct": it.get("rise_and_fall"),
                "rank_chg": it.get("hot_rank_chg"),
                "concepts": tag.get("concept_tag") or [],
                "tag": tag.get("popularity_tag", ""),
            }
        )
    return out


def em_hot_rank(top: int = 50) -> list[dict]:
    """东财人气榜（排名 + 排名变化 + 名称/价格）。返回 rank/code/name/price/pct/rank_chg。"""
    try:
        r = requests.post(
            "https://emappdata.eastmoney.com/stockrank/getAllCurrentList",
            json={**EM_HOT_BODY, "marketType": "", "pageNo": 1, "pageSize": top},
            headers={"User-Agent": UA},
            timeout=10,
        )
        data = r.json().get("data") or []
        if not data:
            return []
        # 人气榜只给带前缀代码，用 push2 ulist.np 批量补名称/价格
        secids = [("0." if it["sc"].startswith("SZ") else "1.") + it["sc"][2:] for it in data]
        u = requests.get(
            "https://push2.eastmoney.com/api/qt/ulist.np/get",
            params={
                "ut": "f057cbcbce2a86e2866ab8877db1d059",
                "fltt": 2,
                "invt": 2,
                "fields": "f14,f3,f12,f2",
                "secids": ",".join(secids),
            },
            headers={"User-Agent": UA, "Referer": "https://quote.eastmoney.com/"},
            timeout=10,
        )
        diff = (u.json().get("data") or {}).get("diff") or []
        if isinstance(diff, dict):  # push2 的 diff 有时是 dict
            diff = list(diff.values())
        nm = {x["f12"]: (x.get("f14"), x.get("f2"), x.get("f3")) for x in diff}
    except Exception as e:
        print(f"[WARN] 东财人气榜失败: {e}")
        return []
    out = []
    for it in data:
        code = it["sc"][2:]
        name, price, pct = nm.get(code, ("", None, None))
        out.append(
            {
                "rank": it["rk"],
                "code": code,
                "name": name,
                "price": price,
                "pct": pct,
                "rank_chg": it.get("hisRc"),
            }
        )
    return out


def em_hot_concept(code: str) -> list[dict]:
    """东财个股热门概念命中（这只票当下被市场归到哪些概念在炒）。
    返回 [{concept, bk, hit(命中热度)}, ...]，按热度降序。"""
    try:
        prefix = get_prefix(code).upper()  # #46；emappdata 用大写 SH/SZ/BJ
        r = requests.post(
            "https://emappdata.eastmoney.com/stockrank/getHotStockRankList",
            json={**EM_HOT_BODY, "srcSecurityCode": prefix + code},
            headers={"User-Agent": UA},
            timeout=10,
        )
        data = r.json().get("data") or []
    except Exception as e:
        print(f"[WARN] 东财个股概念失败: {e}")
        return []
    return [
        {"concept": x.get("conceptName"), "bk": x.get("conceptId"), "hit": x.get("hitCount")} for x in data
    ]


SSE_E_BASE = "https://sns.sseinfo.com"

_SSE_CN_TZ = _dt.timezone(_dt.timedelta(hours=8))  # 「昨天 18:22」按北京时间换算，海外服务器也不跑偏

_sse_uid_cache = {}  # 证券代码 → 上证e互动公司 uid

_sse_company_pages = {}  # 页码 → [(code, uid)]，二分查找时复用

_SSE_COMPANY_END = "没有任何上市公司的信息"

_SSE_EMPTY_NOTE = re.compile(r'class="m_feed_note"[^>]*>[^<]*(暂无|暂时没有)[^<]*<')


def _sse_company_page(page):
    if page not in _sse_company_pages:
        response = request_source(
            SSE_E_BASE + "/allcompany.do",
            method="POST",
            data={"code": "0", "order": "2", "areaId": "0", "page": page},
            headers={"Referer": SSE_E_BASE + "/"},
        )
        payload = parse_json(response)
        content = payload.get("content") if isinstance(payload, dict) else None
        if not isinstance(content, str):  # 末页之后也返回字符串（2026-09-20 实测），缺 content 是格式变了
            raise RuntimeError(f"上证e互动公司列表第 {page} 页的返回结构变了（没有 content 字符串）")
        pairs = [
            (code, uid)
            for uid, code in re.findall(
                r"uid=['\"]?(\d+)['\"]?[^>]*>\s*<img[^>]*company/(\d{6})\.png", content
            )
        ]
        # 末页之后固定返回「没有任何上市公司的信息」（2026-09-20 实测第 74 页起）。
        # 第 1 页为空、或者别的页既解析不出公司又没有这句话，只能是页面格式变了，不能说成「公司不存在」
        if not pairs and (page == 1 or _SSE_COMPANY_END not in content):
            raise RuntimeError(f"上证e互动公司列表第 {page} 页解析出 0 家公司，页面格式可能已变")
        _sse_company_pages[page] = pairs
        for code, uid in pairs:
            _sse_uid_cache[code] = uid
    return _sse_company_pages[page]


def _sse_company_uid(code):
    """上证e互动按公司 uid 查询；公司列表按代码升序分页（每页 32 家），倍增 + 二分定位。"""
    if code in _sse_uid_cache:
        return _sse_uid_cache[code]
    low, high = 1, 1
    while _sse_company_page(high):  # 先倍增找到末页之后的空页
        if _sse_company_page(high)[-1][0] >= code:
            break
        low, high = high, high * 2
    while low <= high:
        mid = (low + high) // 2
        pairs = _sse_company_page(mid)
        if not pairs or code < pairs[0][0]:
            high = mid - 1
        elif code > pairs[-1][0]:
            low = mid + 1
        else:
            break
    if code not in _sse_uid_cache:
        raise ValueError(f"上证e互动没有 {code}（公司不在上交所，或已退市）")
    return _sse_uid_cache[code]


def _sse_text(fragment):
    return _html.unescape(re.sub(r"<[^>]+>", "", fragment)).strip()


_SSE_ABS_TIME = re.compile(r"(\d{4})\s*[年\-/]\s*(\d{1,2})\s*[月\-/]\s*(\d{1,2})\s*日?\s*(\d{1,2}):(\d{2})")

_SSE_DAY_WORD_TIME = re.compile(r"^(今天|昨天|前天)\s*(\d{1,2}):(\d{2})$")

_SSE_MONTH_DAY_TIME = re.compile(r"^(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})$")

_SSE_AGO_TIME = re.compile(r"^(\d+)\s*(秒|分钟|小时|天)前$")

_SSE_CLOCK_TIME = re.compile(r"^(\d{1,2}):(\d{2})$")

_SSE_DAY_WORD = {"今天": 0, "昨天": 1, "前天": 2}

_SSE_AGO_UNIT = {"秒": "seconds", "分钟": "minutes", "小时": "hours", "天": "days"}


def _sse_time(text, now=None):
    """把站点的时间文案换算成「YYYY-MM-DD HH:MM」；认不出返回 None，由调用方决定是否报错。

    相对写法按北京时间算；now 可注入，便于离线测试固定日期。
    """
    text = (text or "").strip()
    now = (now or _dt.datetime.now(_SSE_CN_TZ)).replace(tzinfo=None)
    match = _SSE_ABS_TIME.search(text)
    if match:
        year, month, day, hour, minute = (int(group) for group in match.groups())
        try:
            return _dt.datetime(year, month, day, hour, minute).strftime("%Y-%m-%d %H:%M")
        except ValueError:  # 2 月 30 日这类不存在的日期算认不出，不抛 ValueError 给上层
            return None
    match = _SSE_DAY_WORD_TIME.match(text)
    if match:
        when = now - _dt.timedelta(days=_SSE_DAY_WORD[match.group(1)])
        try:
            return when.replace(
                hour=int(match.group(2)), minute=int(match.group(3)), second=0, microsecond=0
            ).strftime("%Y-%m-%d %H:%M")
        except ValueError:  # 非法时分算认不出
            return None
    match = _SSE_MONTH_DAY_TIME.match(text)
    if match:
        month, day, hour, minute = (int(group) for group in match.groups())
        try:
            when = _dt.datetime(now.year, month, day, hour, minute)
        except ValueError:
            return None
        if when - now > _dt.timedelta(days=1):  # 跨年：1 月里看到「12-31」是去年的
            try:
                when = when.replace(year=now.year - 1)
            except ValueError:  # 去年可能没有 2 月 29 日
                return None
        return when.strftime("%Y-%m-%d %H:%M")
    match = _SSE_AGO_TIME.match(text)
    if match:
        try:
            delta = _dt.timedelta(**{_SSE_AGO_UNIT[match.group(2)]: int(match.group(1))})
            return (now - delta).strftime("%Y-%m-%d %H:%M")
        except (OverflowError, ValueError):  # N 过大算认不出
            return None
    if text in ("刚刚", "刚才"):
        return now.strftime("%Y-%m-%d %H:%M")
    match = _SSE_CLOCK_TIME.match(text)  # 只有时分 = 今天
    if match:
        try:
            return now.replace(
                hour=int(match.group(1)), minute=int(match.group(2)), second=0, microsecond=0
            ).strftime("%Y-%m-%d %H:%M")
        except ValueError:  # 非法时分算认不出
            return None
    return None


def _sse_required_time(item_id, text):
    """问答时间必须解析出来：认不出还照常返回，就是把「时间格式变了」变成了一列 None。"""
    when = _sse_time(text)
    if when is None:
        raise RuntimeError(f"上证e互动第 {item_id} 条的提问时间认不出: {text!r}")
    return when


def _sse_parse_feed(text):
    """「最新回复」与「最新提问」两种列表的标记不同（问题框有没有 id），
    所以不靠 id 区分问答，而是以回复块 class="m_feed_detail m_qa" 为界切成问题段和回复段。"""
    rows = []
    for chunk in re.split(r'<div class="m_feed_item[^"]*" id="item-', text)[1:]:
        numbered = re.match(r"(\d+)", chunk)
        if not numbered:
            raise RuntimeError(f"上证e互动条目 id 不是数字，页面结构可能已变: {chunk[:60]}")
        item_id = numbered.group(1)
        # 注意全市场列表的问题块 class 是 "m_feed_detail m_qa_detail"，只能按完整 class 值切
        ask_part, _, answer_part = chunk.partition('class="m_feed_detail m_qa"')
        question = re.search(
            r'<div class="m_feed_txt"[^>]*>\s*<a[^>]*>:(.*?)\((\d{6})\)</a>(.*?)</div>', ask_part, re.S
        )
        asker = re.search(r'rel="face"[^>]*?title="([^"]*)"', ask_part, re.S)
        ask_time = re.search(r'<div class="m_feed_from"[^>]*>\s*<span>([^<]+)</span>', ask_part)
        if not question or not ask_time:
            raise RuntimeError(f"上证e互动第 {item_id} 条结构改变，无法解析问题或时间")
        answer = answer_time = None
        if answer_part:
            body = re.search(r'<div class="m_feed_txt"[^>]*>(.*?)</div>', answer_part, re.S)
            when = re.search(r'<div class="m_feed_from"[^>]*>\s*<span>([^<]+)</span>', answer_part)
            if not body or not when:
                raise RuntimeError(f"上证e互动第 {item_id} 条有回复块但解析不出回复内容或回复时间")
            answer, answer_time = _sse_text(body.group(1)), _sse_time(when.group(1))
            if answer_time is None:  # 实测 500 条问答（含 250 条回复）时间字段无一缺失
                raise RuntimeError(f"上证e互动第 {item_id} 条的回复时间认不出: {when.group(1)!r}")
        rows.append(
            {
                "id": item_id,
                "code": question.group(2),
                "name": _sse_text(question.group(1)),
                "asker": asker.group(1) if asker else None,
                "question": _sse_text(question.group(3)),
                "question_time": _sse_required_time(item_id, ask_time.group(1)),
                "answer": answer,
                "answer_time": answer_time,
            }
        )
    return rows


_SSE_KIND = {"answered": 11, "questions": 10}


@require_fields
def sse_e_interaction(code=None, kind="answered", page=1, page_size=10):
    """上证e互动 — 投资者提问与沪市上市公司回复（上交所官方平台）。

    code=None 看全市场，给沪市代码（60/68/900 开头）只看该公司。
    kind='answered'：最新已回复问答；kind='questions'：最新提问（含未回复，answer 为 None）。
    平台只开放近期问答：公司维度实测约近 1 个月，更早的翻页为空。
    巨潮互动易实测对沪市返回 0 条（2026-09-20，600519/600000/688981），沪市问答只能走本函数。
    首次查某家公司要先在公司列表里定位 uid（倍增 + 二分，约 10–13 次请求），之后走缓存。
    """
    if kind not in _SSE_KIND:
        raise ValueError("kind 只能是 'answered' 或 'questions'")
    if int(page) < 1 or not 1 <= int(page_size) <= 50:
        raise ValueError("page 从 1 开始，page_size 范围 1–50")
    if code is None:
        response = request_source(
            SSE_E_BASE + "/ajax/feeds.do",
            params={
                "type": _SSE_KIND[kind],
                "pageSize": int(page_size),
                "lastid": -1,
                "show": 1,
                "page": int(page),
            },
            headers={"Referer": SSE_E_BASE + "/"},
        )
    else:
        digits = norm_ticker(code, stock_only=True)
        if get_prefix(code) != "sh":
            raise ValueError(f"{code} 不是沪市证券；深市互动问答请用 cninfo_irm")  # 北交所两处都没有
        response = request_source(
            SSE_E_BASE + "/ajax/userfeeds.do",
            method="POST",
            data={
                "typeCode": "company",
                "type": _SSE_KIND[kind],
                "pageSize": int(page_size),
                "uid": _sse_company_uid(digits),
                "page": int(page),
            },
            headers={"Referer": SSE_E_BASE + "/"},
        )
    text = response.content.decode("utf-8", "replace")
    rows = _sse_parse_feed(text)
    # 只有带明确的「暂无 / 暂时没有」提示才算真没有问答；解析出 0 条又没有这句提示，是页面结构变了
    if not rows and not _SSE_EMPTY_NOTE.search(text):
        raise RuntimeError("上证e互动返回的页面既没有问答也没有「暂无」提示，结构可能已变")
    if code is not None and any(r["code"] != digits for r in rows):
        raise RuntimeError("上证e互动返回了其他公司的问答，uid 映射可能已变")
    return source_frame(
        rows,
        "sse_e",
        response.url,
        ["id", "code", "name", "asker", "question", "question_time", "answer", "answer_time"],
    )
