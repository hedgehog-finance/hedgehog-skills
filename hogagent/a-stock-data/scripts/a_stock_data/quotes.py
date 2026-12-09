# Adapted from Simon 林 / a-stock-data (Apache-2.0). See UPSTREAM.md.
"""行情、K 线与逐笔成交。"""

import io
import json
import math
import re
import struct
import time
import urllib.request
import zipfile
import zlib
from datetime import date, datetime, timedelta

import requests

from .common import (
    RETRY_SESSION,
    date_string,
    optional_number,
    parse_json,
    request_source,
    require_fields,
    required_number,
    source_date,
    source_frame,
)
from .tickers import get_prefix, norm_ticker


def tencent_quote(codes: list[str]) -> dict[str, dict]:
    """
    批量拉取腾讯财经实时行情。
    codes: ["688017", "300476", "002463"]
    也支持指数: ["sh000001", "sh000300", "sz399006"]
    也支持ETF: ["510050", "510300"]
    返回: {code: {name, price, pe_ttm, pb, mcap, ...}}
    """
    keys_by_symbol = {}
    for c in codes:
        p = get_prefix(c) + norm_ticker(c)
        keys_by_symbol.setdefault(p, []).append(c)

    url = "https://qt.gtimg.cn/q=" + ",".join(keys_by_symbol)
    req = urllib.request.Request(url)
    req.add_header("User-Agent", "Mozilla/5.0")
    resp = urllib.request.urlopen(req, timeout=10)
    data = resp.read().decode("gbk")

    result = {}
    for line in data.strip().split(";"):
        if not line.strip() or "=" not in line or '"' not in line:
            continue
        key = line.split("=")[0].split("_")[-1]
        vals = line.split('"')[1].split("~")
        if len(vals) < 53:
            continue
        if key not in keys_by_symbol:
            continue
        q = {
            "quote_time": vals[30],
            "name": vals[1],
            "price": float(vals[3]) if vals[3] else 0,
            "last_close": float(vals[4]) if vals[4] else 0,
            "open": float(vals[5]) if vals[5] else 0,
            "change_amt": float(vals[31]) if vals[31] else 0,
            "change_pct": float(vals[32]) if vals[32] else 0,
            "high": float(vals[33]) if vals[33] else 0,
            "low": float(vals[34]) if vals[34] else 0,
            "amount_wan": float(vals[37]) if vals[37] else 0,
            "turnover_pct": float(vals[38]) if vals[38] else 0,
            "pe_ttm": float(vals[39]) if vals[39] else 0,
            "amplitude_pct": float(vals[43]) if vals[43] else 0,
            # ⚠️ 44=流通市值、45=总市值（曾标反）。总股本≠流通股本时差数倍
            "float_mcap_yi": float(vals[44]) if vals[44] else 0,
            "mcap_yi": float(vals[45]) if vals[45] else 0,
            "pb": float(vals[46]) if vals[46] else 0,
            "limit_up": float(vals[47]) if vals[47] else 0,
            "limit_down": float(vals[48]) if vals[48] else 0,
            "vol_ratio": float(vals[49]) if vals[49] else 0,
            "pe_static": float(vals[52]) if vals[52] else 0,
        }
        # 停牌或北交所已迁移代码可能返回最后一次成交时的报价。
        q["is_stale"] = q["amount_wan"] == 0 and q["price"] == q["last_close"] and q["price"] > 0
        if q["is_stale"] and key[2:4] in ("43", "83", "87"):
            q["stale_reason"] = "北交所老号段，多数已迁至 920xxx，请按名称反查现行代码"
        elif q["is_stale"]:
            q["stale_reason"] = "成交量为 0（停牌 / 未开盘 / 废码），报价非当日真实成交"
        for code in keys_by_symbol[key]:
            result[code] = q.copy()
    return result


TENCENT_KLINE_HOSTS = [
    "https://web.ifzq.gtimg.cn",
    "https://proxy.finance.qq.com/ifzqgtimg",
    "https://ifzq.gtimg.cn",
]

_TENCENT_HOST_COOLDOWN = 120  # 某入口失败后暂停使用的秒数

_tencent_host_down_until = {}

_TENCENT_MINUTES = ("m1", "m5", "m15", "m30", "m60")

_TENCENT_SPAN_DAYS = {"day": 700, "week": 3650, "month": 18250}  # 每段 < 640 根


def _tencent_kline_call(path, param):
    """按顺序尝试三个入口；空响应或异常视为该入口被限流，冷却后换下一个。返回 (data, 实际成功的入口)。"""
    errors = []
    for host in TENCENT_KLINE_HOSTS:
        if _tencent_host_down_until.get(host, 0) > time.time():
            continue
        try:
            response = request_source(
                host + path,
                params={"param": param},
                headers={"Referer": "https://gu.qq.com/"},
                timeout=(8, 20),
            )
            payload = parse_json(response) if response.text.strip() else {}
        except RuntimeError as exc:
            errors.append(f"{host}: {type(exc.__cause__ or exc).__name__}")
            _tencent_host_down_until[host] = time.time() + _TENCENT_HOST_COOLDOWN
            continue
        if not isinstance(payload, dict):  # 顶层变成数组 / 字符串：当作这个入口坏了，换下一个
            errors.append(f"{host}: 顶层是 {type(payload).__name__}，不是对象")
            _tencent_host_down_until[host] = time.time() + _TENCENT_HOST_COOLDOWN
            continue
        if payload.get("msg") == "param error":
            raise ValueError(f"腾讯 K 线参数错误（区间过长或代码不存在）: {param}")
        if isinstance(payload.get("data"), dict) and payload["data"]:
            return payload["data"], host
        errors.append(f"{host}: 空响应")
        _tencent_host_down_until[host] = time.time() + _TENCENT_HOST_COOLDOWN
    raise RuntimeError("腾讯 K 线三个入口均不可用（可能被限流，稍后重试）: " + "; ".join(errors))


@require_fields
def tencent_kline(code, period="day", adjust=None, start=None, end=None, count=320):
    """腾讯 K 线 — 日/周/月（默认前复权）与 1/5/15/30/60 分钟（不复权）。

    period: day / week / month / m1 / m5 / m15 / m30 / m60
    adjust: None=日周月默认 qfq、分钟默认不复权；可显式传 'qfq' / 'hfq' / ''（不复权）
    start/end: 仅日周月可用，'YYYY-MM-DD'；给了 start 会自动按段分页（单次最多 640 根）
    count: 不给 start 时取最近 count 根；日周月 ≤ 640，分钟 ≤ 320
    成交量单位：科创板（688/689）是股，其余是手；科创板以外，最近一个交易日的分钟量是整手、下一个交易日才回填成精确股数。
    本接口**没有成交额**，需要成交额用 通达信盘后包。
    不支持北交所：腾讯对北交所只返回最新 1 根日线，区间与分钟线为空（2026-09-20 实测），直接抛 ValueError。
    """
    period = str(period).lower()
    if get_prefix(code) == "bj":
        raise ValueError(
            "腾讯 K 线不支持北交所（只返回最新 1 根日线、分钟线为空）；"
            "北交所日线请用 tdx_daily_package(date) 按交易日取"
        )
    symbol = get_prefix(code) + norm_ticker(code)
    if period in _TENCENT_MINUTES:
        if adjust not in (None, ""):
            raise ValueError("分钟线只有不复权数据，adjust 请留空")
        if start or end:
            raise ValueError("分钟线只能取最近 count 根，不支持 start/end")
        if not 1 <= int(count) <= 320:
            raise ValueError("分钟线 count 范围 1–320")
        data, host = _tencent_kline_call("/appstock/app/kline/mkline", f"{symbol},{period},,{int(count)}")
        node = data.get(symbol)
        if not isinstance(node, dict) or not isinstance(node.get(period), list):
            raise RuntimeError(f"腾讯分钟线 {symbol} 的返回里没有 {period} 列表，格式可能已变")
        rows, seen = [], set()
        try:
            for item in node[period]:
                stamp = datetime.strptime(item[0], "%Y%m%d%H%M")
                if stamp in seen:
                    raise RuntimeError(f"腾讯分钟线 {symbol} 同一时刻 {stamp} 出现两次，结果不可信")
                seen.add(stamp)
                rows.append(
                    {
                        "datetime": stamp.strftime("%Y-%m-%d %H:%M"),
                        "open": required_number(item[1], "open"),
                        "high": required_number(item[3], "high"),
                        "low": required_number(item[4], "low"),
                        "close": required_number(item[2], "close"),
                        "volume": required_number(item[5], "volume"),
                        # 第 8 个字段是换手率「基点」，÷100 才是百分数；它不是成交额。
                        "turnover_rate_pct": optional_number(item[7]) / 100
                        if len(item) > 7 and optional_number(item[7]) is not None
                        else None,
                    }
                )
        except (
            ValueError,
            TypeError,
            IndexError,
            KeyError,
        ) as exc:  # 源格式变了（行变短 / 变成对象），不是参数错
            raise RuntimeError(f"腾讯分钟线 {symbol} 行格式改变: {exc}") from exc
        if not rows:
            raise RuntimeError(f"腾讯分钟线 {symbol} {period} 返回 0 根")
        frame = source_frame(rows, "tencent", host + "/appstock/app/kline/mkline")
        frame.insert(0, "code", symbol)
        return frame

    if period not in _TENCENT_SPAN_DAYS:
        raise ValueError("period 只能是 day/week/month 或 m1/m5/m15/m30/m60")
    adjust = "qfq" if adjust is None else adjust
    if adjust not in ("qfq", "hfq", ""):
        raise ValueError("adjust 只能是 'qfq' / 'hfq' / ''")
    if start:
        first = datetime.strptime(date_string(start), "%Y-%m-%d").date()
        last = datetime.strptime(date_string(end), "%Y-%m-%d").date() if end else date.today()
        if first > last:
            raise ValueError("start 不能晚于 end")
        windows, cursor = [], first
        while cursor <= last:
            stop = min(cursor + timedelta(days=_TENCENT_SPAN_DAYS[period] - 1), last)
            windows.append((cursor.isoformat(), stop.isoformat(), 640))
            cursor = stop + timedelta(days=1)
    else:
        if end:
            raise ValueError("只给 end 时请同时给 start")
        if not 1 <= int(count) <= 640:
            raise ValueError("日周月 count 范围 1–640")
        windows = [("", "", int(count))]

    by_date, used_hosts = {}, []
    for s, e, n in windows:
        data, host = _tencent_kline_call(
            "/appstock/app/fqkline/get", f"{symbol},{period},{s},{e},{n},{adjust}"
        )
        if host not in used_hosts:
            used_hosts.append(host)
        node = data.get(symbol)
        # 有除权的标的返回 qfqday / hfqweek…；从未除权的标的（以及指数）只返回 day/week/month，
        # 此时复权价与原始价相同。只认其中一个 key 会静默丢掉另一类标的（#52 补充）。
        # 复权 key 在就只用它：它为空而 day 有数据时，拿 day 顶上就是把原始价标成复权价，直接抛错。
        # 空列表是正常的（上市前、长期停牌的区间，实测 688981 在 2019 年返回 day=[]）；
        # 连这两个 key 都没有说明返回格式变了，不能把这一段当成 0 根跳过。
        key = adjust + period
        if not isinstance(node, dict) or not isinstance(node.get(key, node.get(period)), list):
            raise RuntimeError(
                f"腾讯 K 线 {symbol} {s or '最近'}~{e or ''} 的返回里没有 {key} / {period}，格式可能已变"
            )
        items = node.get(key, node.get(period))
        if key != period and key in node and not items and node.get(period):
            raise RuntimeError(
                f"腾讯 K 线 {symbol} {s}~{e} 的 {key} 为空、{period} 却有数据，不能拿原始价冒充复权价"
            )
        try:
            for item in items:
                day = source_date(item[0])
                # 每段只接受段内日期（实测腾讯按 K 线日期过滤，周 / 月线也不越界）；
                # 越界说明拿到的是别的请求或缓存页，只按总区间过滤会把缺掉的几段静默吞掉
                if s and not s <= day <= e:
                    raise RuntimeError(f"腾讯 K 线 {symbol} 请求 {s}~{e} 却返回了 {day}，结果不可信")
                if day in by_date:  # 各段互不重叠，同一天出现两次只能是源数据有问题
                    raise RuntimeError(f"腾讯 K 线 {symbol} 日期 {day} 出现两次，结果不可信")
                # 必填数值走 required_number：float() 会把 true 读成 1.0、把 'nan' 放进结果
                by_date[day] = {
                    "date": day,
                    "open": required_number(item[1], "open"),
                    "high": required_number(item[3], "high"),
                    "low": required_number(item[4], "low"),
                    "close": required_number(item[2], "close"),
                    "volume": required_number(item[5], "volume"),
                }
        except (
            ValueError,
            TypeError,
            IndexError,
            KeyError,
        ) as exc:  # 源格式变了（行变短 / 变成对象），不是参数错
            raise RuntimeError(f"腾讯 K 线 {symbol} 行格式改变: {exc}") from exc
    rows = [by_date[k] for k in sorted(by_date)]
    if start:
        rows = [r for r in rows if windows[0][0] <= r["date"] <= windows[-1][1]]
    if not rows:
        raise RuntimeError(f"腾讯 K 线 {symbol} {period} 在所给区间内 0 根（未上市/停牌区间/代码有误）")
    # 腾讯 qfq 是「逐次减去每股分红」的等差口径（茅台 2020-01-02：原始 1130.00，qfq 870.741，
    # 差额 259.259 正是此后累计分红），高分红股的早年价格会被减成负数（茅台 2015 年 -117.6）。
    # 负价不能拿去算收益率，直接拒绝；个股长区间请用 adjust='' 再按新浪因子复权；基金长区间请用新浪 hfq。
    if any(min(r["open"], r["high"], r["low"], r["close"]) <= 0 for r in rows):
        raise RuntimeError(
            f"腾讯 {adjust or '原始'} 价格出现 ≤0（等差复权口径的副作用）；"
            "个股请改用 adjust='' 取不复权价，再用 sina_adjust_factor + apply_adjust 比例复权；基金长区间请用 hfq"
        )
    # 分段请求可能落在不同入口，source_url 列出实际用到的全部入口
    frame = source_frame(rows, "tencent", " | ".join(h + "/appstock/app/fqkline/get" for h in used_hosts))
    frame.insert(0, "code", symbol)
    frame.insert(1, "adjust", adjust or "none")
    return frame


TDX_PACKAGE_URL = "https://www.tdx.com.cn/products/data/data/g4day/{ymd}.zip"

TDX_BJ_FIRST_DAY = "20220506"

TDX_MIN_PRICED = {"sh": 10000, "sz": 3000, "bj": 50}


def _tdx_parse_package(content, ymd):
    """解析通达信每日增量包：每个市场一对 .cod（代码表，150 字节/条）+ .md1（行情块，512 字节/块）。
    布局参考 jing2uo/tdx2db（MIT）的 tdx/merge.go，已用 600519/000001/920000 与腾讯收盘价对拍。"""
    archive = zipfile.ZipFile(io.BytesIO(content))
    names = set(archive.namelist())
    rows = []
    for market in ("sh", "sz", "bj"):
        cod_name, md1_name = f"{market}{ymd[2:]}.cod", f"{market}{ymd[2:]}.md1"
        if market == "bj" and ymd < TDX_BJ_FIRST_DAY and cod_name not in names and md1_name not in names:
            continue  # 这天之前的包还没有北交所文件；之后缺文件按格式改变报错
        if cod_name not in names or md1_name not in names:
            raise RuntimeError(f"通达信盘后包缺少 {cod_name}/{md1_name}，格式可能已变")
        cod, md1 = archive.read(cod_name), archive.read(md1_name)
        if len(cod) % 150 or len(md1) % 512:
            raise RuntimeError(f"{market} 代码表或行情块长度不是整块，文件可能被截断")
        if len(cod) // 150 != len(md1) // 512:
            raise RuntimeError(f"{market} 代码表 {len(cod) // 150} 条、行情块 {len(md1) // 512} 块，对不上")
        before, codes, seqs = len(rows), set(), set()
        for offset in range(0, len(cod), 150):
            record = cod[offset : offset + 150]
            # 11 个真实包（2021-08 ~ 2026-09）的代码全是 6 位 ASCII 数字；用 replace 解码会把坏字节变成 '\ufffd00000' 放行
            code = record[0:6].rstrip(b"\x00 ").decode("ascii", "replace")
            seq = struct.unpack("<H", record[32:34])[0]
            if not re.fullmatch(r"[0-9]{6}", code):
                raise RuntimeError(
                    f"通达信盘后包 {market} 代码表出现非 6 位数字代码 {code!r}，格式可能已变"
                )
            if code in codes or seq in seqs:
                raise RuntimeError(
                    f"通达信盘后包 {market} 代码表有重复的代码 / 行情块序号（{code!r}, seq={seq}）"
                )
            codes.add(code)
            seqs.add(seq)
            block = md1[seq * 512 : (seq + 1) * 512]
            if len(block) != 512:
                raise RuntimeError(f"{market}{code} 行情块越界（seq={seq}）")
            prev_close = struct.unpack("<d", block[4:12])[0]
            open_, high, low, close = struct.unpack("<4d", block[12:44])
            amount = struct.unpack("<d", block[72:80])[0]
            # NaN 能绕过 close <= 0 被当成有价记录计入下限；11 个真实包里没有一个非有限值
            if not all(math.isfinite(v) for v in (prev_close, open_, high, low, close, amount)):
                raise RuntimeError(f"通达信盘后包 {market}{code} 行情块出现非有限数值，文件可能已损坏")
            if close <= 0:
                continue  # 880/881 等通达信自编板块指数当日无价，整块为 0，不是证券
            volume = struct.unpack("<Q", block[56:64])[0]
            raw_name = record[40:72].split(b"\x00")[0]
            try:  # replace 会把坏字节变成「�」当成正常名称返回（11 个真实包实测零替换字符）
                name = raw_name.decode("gbk").strip()
            except UnicodeDecodeError as exc:
                raise RuntimeError(f"通达信盘后包 {market}{code} 的名称不是 GBK，文件可能已损坏") from exc
            if not name:
                raise RuntimeError(f"通达信盘后包 {market}{code} 有价格却没有名称，文件可能已损坏")
            rows.append(
                {
                    "date": f"{ymd[:4]}-{ymd[4:6]}-{ymd[6:]}",
                    "market": market,
                    "code": code,
                    "name": name,
                    "prev_close": round(prev_close, 4),
                    "open": round(open_, 4),
                    "high": round(high, 4),
                    "low": round(low, 4),
                    "close": round(close, 4),
                    "volume": volume,
                    "amount": round(amount, 2),
                }
            )
        # 逐市场核对下限：只检查总行数会让沪深撑过门槛、北交所静默缺失
        if len(rows) - before < TDX_MIN_PRICED[market]:
            raise RuntimeError(
                f"通达信盘后包 {market} 市场只有 {len(rows) - before} 条有价记录"
                f"（实测下限 {TDX_MIN_PRICED[market]}），文件可能残缺或格式已变"
            )
    return rows


@require_fields
def tdx_daily_package(date):
    """通达信官网每日盘后包 — 某一交易日沪深北全部证券的日线（含成交额）。

    走 HTTP 下载（约 2.7MB），与 #52 失效的 TCP 行情命令是两条路。
    个股 volume 单位是「股」、amount 单位是「元」；指数等特殊代码的 volume 为通达信原值。
    非交易日或当日包尚未发布时官网返回 404，本函数抛 ValueError，不返回空表。
    历史包实测 2022-01-04、2023-01-03 可取，2021-01-04 已 404，未逐日验证；
    2022-05-06 之前的包没有北交所文件，只返回沪深，之后缺北交所文件会报错。
    某个市场有价记录少于 TDX_MIN_PRICED 的实测下限、代码不是 6 位数字或重复、行情块序号重复、
    代码表与行情块条数对不上、价格 / 成交额不是有限数，
    都按文件残缺抛 RuntimeError，不把部分市场当全市场返回。
    """
    ymd = date_string(date).replace("-", "")
    url = TDX_PACKAGE_URL.format(ymd=ymd)
    response = request_source(url, timeout=(10, 90), allow_status=(404,))
    if response.status_code == 404:
        raise ValueError(
            f"{date} 没有通达信盘后包：非交易日、当日包尚未发布（通常收盘后数小时），或早于官网保留范围（实测 2021-01-04 已没有）"
        )
    if not response.content.startswith(b"PK"):
        raise RuntimeError("通达信盘后包不是 zip 文件，可能是错误页")
    try:
        rows = _tdx_parse_package(response.content, ymd)
    except (zipfile.BadZipFile, zlib.error, EOFError) as exc:  # 以 PK 开头但压缩包坏了 / 下载被截断
        raise RuntimeError(f"通达信盘后包 {url} 无法解压: {type(exc).__name__}: {exc}") from exc
    return source_frame(rows, "tdx", url)


TENCENT_TICK_URL = "https://web.ifzq.gtimg.cn/appstock/app/dealinfo/getMingxiV2"

TENCENT_QT_URL = "https://qt.gtimg.cn/q="

_TICK_BATCH = 100  # 一次最多给 100 笔（limit 填再大也是 100）

_TICK_OVERLAP = 20  # 每批的编号上限 = 接头区后面那一笔的编号再加 20（几份明细的编号实测差 3–8 笔）

_TICK_ANCHOR = 5  # 接头区：已取到的第一个整秒分界起至少 5 笔、按整秒截断，逐笔按序号以外的字段在新一批里比

_TICK_RETRIES = 5  # 新一批接不上（落到另一份明细、这一段几份分笔不同，或那一份前面缺了）时重取几次

_TICK_MAX_CALLS = 400  # 11-27 的明细实测最活跃的票全天约 4900 笔，一批新增约 75 笔，实测 6 只是 60–70 次

_TICK_SESSION_END = (
    "15:00:59"  # 连续竞价 + 收盘集合竞价到此为止（科创板收盘那笔在 15:00:02），之后是盘后定价
)


def _tencent_qt_snapshot(symbol):
    """腾讯行情快照 → (交易日 'YYYY-MM-DD', 时刻 'HHMMSS', 当日成交额 元, 盘后定价成交额 元)。代码不存在抛 ValueError。
    盘后定价成交额是下标 58 的字段（万元、4 位小数）；字段没有或认不出时为 None，只是不做盘后核对。"""
    response = request_source(TENCENT_QT_URL + symbol, timeout=(5, 15), session=RETRY_SESSION)
    text = response.content.decode("gbk", "replace")
    if "v_pv_none_match" in text:
        raise ValueError(f"腾讯没有 {symbol} 这个代码")
    match = re.search(rf'v_{symbol}="([^"]*)"', text)
    if not match:
        raise RuntimeError(f"腾讯行情快照 {symbol} 的返回里没有 v_{symbol} 变量，格式可能已变")
    fields = match.group(1).split("~")
    if len(fields) < 36 or not re.fullmatch(r"[0-9]{14}", fields[30]):
        raise RuntimeError(f"腾讯行情快照 {symbol} 字段数 {len(fields)} 或时间字段不对，格式可能已变")
    parts = fields[35].split(
        "/"
    )  # 「最新价/成交量/成交额(元)」；科创板的成交量是股、其余是手，所以只用成交额
    if len(parts) != 3:
        raise RuntimeError(f"腾讯行情快照 {symbol} 的价/量/额字段是 {fields[35]!r}，格式可能已变")
    after_hours = fields[58] if len(fields) > 58 else ""
    after_hours = round(float(after_hours) * 1e4, 2) if re.fullmatch(r"\d+(\.\d+)?", after_hours) else None
    return source_date(fields[30][:8]), fields[30][8:], required_number(parts[2], "成交额"), after_hours


def _tencent_tick_batch(symbol, cursor):
    """序号不超过 cursor 的最近 100 笔（cursor 为 None 取最新的 100 笔）→ (交易日 'YYYY-MM-DD' 或 None, 记录列表，按时间先后)。
    序号是这一批所在那份明细的编号；一批里序号必须递增、时间不倒退，跳号照实带出，由调用方处理。"""
    params = {"code": symbol, "limit": _TICK_BATCH, "direction": 1}
    if cursor is not None:
        params["id"] = cursor
    payload = parse_json(
        request_source(TENCENT_TICK_URL, params=params, timeout=(5, 15), session=RETRY_SESSION)
    )
    if (
        not isinstance(payload, dict)
        or type(payload.get("code")) is not int
        or payload["code"] != 0
        or not isinstance(payload.get("data"), dict)
    ):  # False == 0，只认整数 0
        raise RuntimeError(f"腾讯逐笔 {symbol} 返回错误或不是预期格式: {str(payload)[:120]}")
    data = payload["data"]
    items = data.get("data")
    if not isinstance(items, list) or not all(isinstance(item, str) for item in items):
        raise RuntimeError(
            f"腾讯逐笔 {symbol} 的 data.data 不是字符串列表，格式可能已变: {str(payload)[:120]}"
        )
    records = []
    try:
        for item in reversed(items):  # 接口按序号从大到小给
            seq, clock, price, change, volume, amount, side = item.split("/")
            if (
                not re.fullmatch(r"[0-9]+", seq)
                or not re.fullmatch(r"([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]", clock)
                or side not in ("B", "S", "M")
            ):
                raise ValueError(item)
            records.append(
                {
                    "seq": int(seq),
                    "time": clock,
                    "price": required_number(price, "price"),
                    "change": required_number(change, "change"),
                    "volume": required_number(volume, "volume"),
                    "amount": required_number(amount, "amount"),
                    "side": side,
                }
            )
    except ValueError as exc:  # 字段数不对 / 序号不是整数 / 方向认不出：源格式变了，不是参数错
        raise RuntimeError(f"腾讯逐笔 {symbol} 记录格式改变: {exc}") from exc
    for a, b in zip(records, records[1:]):
        if b["seq"] <= a["seq"] or b["time"] < a["time"]:
            raise RuntimeError(
                f"腾讯逐笔 {symbol} 一批里序号或时间倒退（{a['seq']} {a['time']} → {b['seq']} {b['time']}），结果不可信"
            )
    if cursor is not None and records and records[-1]["seq"] > cursor:
        raise RuntimeError(
            f"腾讯逐笔 {symbol} 要序号不超过 {cursor} 的明细，却给了 {records[-1]['seq']}，接口可能已变"
        )
    return (source_date(data.get("date")) if records else None), records


def _tick_key(record):
    return (
        record["time"],
        record["price"],
        record["change"],
        record["volume"],
        record["amount"],
        record["side"],
    )


def _tick_boundary(rows):
    """rows 里第一个整秒分界 k：rows[k] 是它那一秒的第一笔（前一笔早一秒以上）。全在同一秒里返回 None。"""
    return next((k for k in range(1, len(rows)) if rows[k]["time"] > rows[k - 1]["time"]), None)


def _tick_anchor_end(rows, k):
    """接头区 rows[k:e] 的结尾 e：从整秒分界 k 起至少 _TICK_ANCHOR 笔，再延到下一个整秒分界（rows[e] 比 rows[e-1] 晚一秒以上）。
    rows 里凑不出（k 之后的笔数不够，或都挤在一两秒里）返回 None。"""
    return next(
        (e for e in range(k + _TICK_ANCHOR, len(rows)) if rows[e]["time"] > rows[e - 1]["time"]), None
    )


def _tick_junction(rows, batch):
    """更早的一批 batch 怎么接到 rows 前面 → (k, j, n)：拼出来是 batch[:j + n] + rows[k + n:]；接不上返回 None，由调用方重取。
    只在整秒分界处接：rows[k]、batch[j] 都是各自那一秒的第一笔。接头区是从这一秒起的几个整秒、至少 _TICK_ANCHOR 笔，
    两份在接头区里按序号以外的字段逐笔一模一样，而且 batch 在接头区后面还有更晚一秒的成交（接头区最后一秒在两份里都是完整的）。
    腾讯几份明细会把一笔成交拆到相邻两个时刻（#66 实测 09:30:12 那笔，另一份拆成 09:30:09 和 09:30:12 两笔），同一秒里几笔的次序也未必一样；
    分界那一秒在两份里完整相同，就没有哪笔成交被两份分到这个分界的两边，分界之前的成交合计两份一样。
    rows 在 k 之前那几笔（和 rows[0] 同一秒）换成 batch 那一份的，接头区也用 batch 那一份，下一批的编号上限就只按 batch 这一份的序号算。
    batch 里第一笔不早于这一秒的位置只有一个，不会接错地方。"""
    k = _tick_boundary(rows)
    e = _tick_anchor_end(rows, k) if k is not None else None
    if e is None:
        return None
    n = e - k
    j = next((i for i, r in enumerate(batch) if r["time"] >= rows[k]["time"]), None)
    if not j or len(batch) <= j + n or batch[j + n]["time"] <= rows[e - 1]["time"]:
        return None
    if [_tick_key(r) for r in batch[j : j + n]] != [_tick_key(r) for r in rows[k:e]]:
        return None
    return k, j, n


def _tencent_tick_day(symbol):
    """从最新一笔往前翻到第 0 笔 → (明细自带的交易日 或 None, 记录列表)。每条记录的 seq 换成本次从 0 起的编号，
    另加 _gap：与上一笔之间跳过的编号个数（那一份明细本身缺笔），由调用方按连续竞价 / 盘后分别处理。"""
    day, rows = _tencent_tick_batch(symbol, None)
    for prev, r in zip(rows, rows[1:]):
        r["_step"] = r["seq"] - prev["seq"]
    calls = 1
    # rows[:edge] 的 seq 都是最近一批的编号；rows[edge] 起是更早拿到的那一批，edge_seq 是最近一批里同一位置那一笔的编号
    edge, edge_seq = len(rows), None
    while rows and rows[0]["seq"] > 0:  # rows[0]["seq"] 是它所在那一批的编号
        k = _tick_boundary(rows)
        e = _tick_anchor_end(rows, k) if k is not None else None
        if e is None:
            raise RuntimeError(
                f"腾讯逐笔 {symbol} 最早一笔（{rows[0]['time']}）的序号是 {rows[0]['seq']}、不是 0，"
                f"后面几笔凑不出 {_TICK_ANCHOR} 笔以上、按整秒截断的接头区，没法往前接"
            )
        # 新一批要盖住接头区和后面那一笔：按最近一批的编号往后多要 _TICK_OVERLAP 笔（中间跳号也够得着）
        cursor = (edge_seq if e == edge else rows[e]["seq"]) + _TICK_OVERLAP
        saw_earlier = False
        for attempt in range(_TICK_RETRIES + 1):
            if calls >= _TICK_MAX_CALLS:
                raise RuntimeError(f"腾讯逐笔 {symbol} 请求了 {_TICK_MAX_CALLS} 次仍未取完，格式可能已变")
            time.sleep(0.1 if attempt == 0 else 0.5)
            batch_day, batch = _tencent_tick_batch(symbol, cursor)
            calls += 1
            if batch and batch_day != day:
                raise RuntimeError(f"腾讯逐笔 {symbol} 取数期间交易日从 {day} 变成 {batch_day}，请重试")
            # 落到的那一份没有比 rows[0] 更早的成交（那一份前面缺了），换一份可能有：也算接不上，重取。
            # 只有一种例外：新一批从第 0 笔起、第 0 笔和 rows[0] 同一秒（开头那一秒有几笔），拼完就到头了
            earlier = bool(batch) and (
                batch[0]["time"] < rows[0]["time"]
                or (batch[0]["seq"] == 0 and batch[0]["time"] == rows[0]["time"])
            )
            saw_earlier = saw_earlier or earlier
            junction = _tick_junction(rows, batch) if earlier else None
            if junction:
                break
        else:
            if not saw_earlier:
                raise RuntimeError(
                    f"腾讯逐笔 {symbol} 最早一笔（{rows[0]['time']}）的序号是 {rows[0]['seq']}、不是 0，"
                    f"重取 {_TICK_RETRIES} 次也没有更早的明细，前面缺了，稍后重试"
                )
            raise RuntimeError(
                f"腾讯逐笔 {symbol} 在 {rows[0]['time']} 之前接不上（重取 {_TICK_RETRIES} 次，"
                "腾讯几份明细这一段分笔不同），稍后重试"
            )
        k, j, n = junction
        newer = batch[: j + n]  # 接头区之前整段 + 接头区，都用新一批那一份
        for prev, r in zip(newer, newer[1:]):
            r["_step"] = r["seq"] - prev["seq"]
        # rows[k + n] 的 _step 是它那一份里与接头区最后一笔的编号差，接头区内容两份一样，照用
        edge, edge_seq = j + n, batch[j + n]["seq"]
        rows = newer + rows[k + n :]
    for i, r in enumerate(rows):
        step = r.pop("_step", 1)
        r["_gap"] = step - 1
        r["seq"] = rows[i - 1]["seq"] + step if i else 0
    return day, rows


@require_fields
def tencent_ticks(code):
    """腾讯逐笔成交（分笔）— 最近一个交易日的全部成交明细，沪深个股与 ETF。

    一行一笔：date / code / time / seq（本次从 0 起的序号）/ price / change（较上一笔）/ volume（手）/ amount（元）/
    side（B 主动买 · S 主动卖 · M 中性）。约 3 秒一笔的分笔，不是 Level-2 逐笔。
    腾讯后台有几份明细、分笔略有不同，在整秒分界处按内容接头拼成一份，所以两次调用的笔数可能差几笔（#66）。
    北交所、指数、代码不存在、当日没有成交抛 ValueError。收盘后调用会用行情快照的当日成交额核对连续竞价段，
    对不上抛 RuntimeError；盘后定价段腾讯偶尔缺几笔：中间缺的序号在 frame.attrs["missing_seq"]，
    15:31 以后再用快照的盘后成交额核对，结果在 frame.attrs["complete"]（True 对上 / False 有缺 / None 没法核对；
    低价 ETF 一两手的小额缺笔可能看不出）。
    """
    prefix, ticker = get_prefix(code), norm_ticker(code)
    if prefix == "bj":
        raise ValueError("腾讯逐笔不支持北交所（返回空）；北交所日线见 tdx_daily_package")
    if (prefix, ticker[:3]) in (("sh", "000"), ("sz", "399")):
        raise ValueError(f"{prefix}{ticker} 是指数，没有逐笔成交")
    symbol = prefix + ticker
    day, clock, amount_before, after_hours_before = _tencent_qt_snapshot(symbol)
    if amount_before == 0:
        raise ValueError(f"{symbol} 在 {day} 没有成交（停牌、尚未开盘或集合竞价未撮合）")
    tick_day, rows = _tencent_tick_day(symbol)
    if not rows:
        if clock < "092500":
            raise ValueError(f"{symbol} 集合竞价尚未撮合（{clock}），还没有逐笔")
        raise RuntimeError(
            f"{symbol} 在 {day} 成交 {amount_before:.0f} 元，腾讯逐笔却为空："
            "开盘前腾讯可能已清空上一交易日的明细，否则是接口变了"
        )
    if tick_day != day:
        raise RuntimeError(f"腾讯逐笔 {symbol} 的交易日是 {tick_day}，行情快照是 {day}，稍后重试")
    missing = []
    for prev, r in zip(rows, rows[1:]):
        if r["time"] < prev["time"]:
            raise RuntimeError(
                f"腾讯逐笔 {symbol} 接头处时间倒退（{prev['time']} → {r['time']}），结果不可信"
            )
        if r["_gap"]:
            if r["time"] <= _TICK_SESSION_END:
                raise RuntimeError(
                    f"腾讯逐笔 {symbol} 缺序号 {prev['seq'] + 1}–{r['seq'] - 1}（{r['time']} 之前），"
                    "腾讯明细不完整，稍后重试"
                )
            missing.extend(range(prev["seq"] + 1, r["seq"]))
    for r in rows:
        del r["_gap"]
    day_after, clock_after, amount_after, after_hours_after = _tencent_qt_snapshot(symbol)
    if day_after != day:
        raise RuntimeError(f"取数期间交易日从 {day} 变成 {day_after}，请重试")
    session_amounts = [r["amount"] for r in rows if r["time"] <= _TICK_SESSION_END]
    session = sum(session_amounts)
    # 两次快照成交额相同说明取数期间没有新成交（收盘后 / 午休 / 停牌），此时连续竞价段逐笔合计应与当日成交额相符。
    # 每笔金额取整到元，差不超过笔数 + 1 元（11-27 实测 34 只：深市 ETF 每笔差 0.03–0.07 元，其余全天差 0–3 元）；
    # 成交额很小时用原来的 0.1% + 1000 元，取小的那个。接头哪里多算、少算一两笔，金额一般远超这个容差，会在这里报出来
    tolerance = min(len(session_amounts) + 1, amount_before * 0.001 + 1000)
    if amount_after == amount_before and abs(session - amount_before) > tolerance:
        raise RuntimeError(
            f"腾讯逐笔 {symbol} 连续竞价段成交额 {session:.0f} 元，与行情快照 {amount_before:.0f} 元对不上，"
            "逐笔可能不全"
        )
    # 盘后定价 15:30 结束（深市最后一笔可能正好在 15:30:00）。取数前的快照已在 15:31 以后、两次快照一致时，
    # 15:00:59 以后各笔成交额合计应等于快照的盘后成交额（每笔取整到元，差不超过笔数 + 1 元）；
    # 中间缺号、末尾缺笔都会对不上，但末尾缺的金额小于容差（低价 ETF 一两手）时看不出。盘中 / 15:31 前没法核对，记 None。
    after_hours = [r["amount"] for r in rows if r["time"] > _TICK_SESSION_END]
    complete = None
    if missing:
        complete = False
    elif (
        amount_after == amount_before
        and after_hours_before is not None
        and after_hours_after == after_hours_before
        and clock >= "153100"
    ):
        complete = abs(sum(after_hours) - after_hours_before) <= len(after_hours) + 1
    frame = source_frame(
        rows,
        "tencent",
        f"{TENCENT_TICK_URL}?code={symbol}",
        ["time", "seq", "price", "change", "volume", "amount", "side"],
    )
    frame.insert(0, "date", day)
    frame.insert(1, "code", symbol)
    frame.attrs["missing_seq"] = missing
    frame.attrs["complete"] = complete
    return frame


def baidu_kline_with_ma(code: str, start_time: str = "") -> dict:
    """百度股市通K线 — 独有能力: 返回时自带 ma5/ma10/ma20 均价"""
    url = "https://finance.pae.baidu.com/selfselect/getstockquotation"
    params = {
        "all": "1",
        "isIndex": "false",
        "isBk": "false",
        "isBlock": "false",
        "isFutures": "false",
        "isStock": "true",
        "newFormat": "1",
        "group": "quotation_kline_ab",
        "finClientType": "pc",
        "code": code,
        "start_time": start_time,
        "ktype": "1",
    }
    headers = {
        "User-Agent": "Mozilla/5.0",
        "Accept": "application/vnd.finance-web.v1+json",
        "Origin": "https://gushitong.baidu.com",
        "Referer": "https://gushitong.baidu.com/",
    }
    r = requests.get(url, params=params, headers=headers, timeout=10)
    d = r.json()
    result = d.get("Result", {})
    md = result.get("newMarketData", {})
    keys = md.get("keys", [])  # includes: ma5avgprice, ma10avgprice, ma20avgprice
    rows = md.get("marketData", "").split(";")
    return {"keys": keys, "rows": rows}


def sina_adjust_factor(code: str, kind: str = "qfq") -> list:
    """新浪复权因子序列 — kind='qfq'(前复权) | 'hfq'(后复权)，按日期倒序（最新在前）

    个股返回 date/factor；基金（ETF/LOF）另含 split/dividend，对应 s/u 等差+折算口径。
    """
    if kind not in ("qfq", "hfq"):
        raise ValueError(f"kind 只能是 'qfq' 或 'hfq'，收到 {kind!r}")
    symbol = get_prefix(code) + norm_ticker(code)
    url = f"https://finance.sina.com.cn/realstock/company/{symbol}/{kind}.js"
    r = requests.get(
        url, headers={"User-Agent": "Mozilla/5.0", "Referer": "https://finance.sina.com.cn/"}, timeout=10
    )
    r.raise_for_status()
    # 🔴 响应形如 `var sh600519qfq={...}` 且**末尾挂着 /* base64 */ 注释块**，
    #    不能用 $ 锚定正则。从第一个 { 起用 raw_decode，让解析器自己在 JSON 结束处停下。
    text = r.text
    brace = text.find("{")
    if brace < 0:
        raise RuntimeError(f"新浪复权因子响应无 JSON（{symbol}/{kind}）: {text[:120]}")
    try:
        data, _ = json.JSONDecoder().raw_decode(text[brace:])
    except json.JSONDecodeError as e:
        raise RuntimeError(f"新浪复权因子 JSON 解析失败（{symbol}/{kind}）: {e}") from e
    rows = []
    for it in data.get("data", []):
        row = {"date": it["d"], "factor": float(it["f"])}
        if "s" in it or "u" in it:
            try:
                row.update(split=float(it["s"]), dividend=float(it["u"]))
            except (KeyError, TypeError, ValueError) as e:
                raise RuntimeError(f"新浪基金复权因子 s/u 格式异常（{symbol}/{kind}）: {e}") from e
        rows.append(row)
    return rows


def apply_adjust(bars, factors: list, kind: str = "qfq", price_keys=("open", "high", "low", "close")):
    """把复权因子套到不复权 K 线上。

    `bars` 接受两种形态：
      - 带 datetime 列的 DataFrame（日期列名是 `datetime`）或 `tencent_kline(adjust='')` 的 DataFrame（`date` 列）→ 返回 DataFrame
      - list[dict]（需含 `date` 键）→ 返回 list[dict]

    🔴 **qfq 与 hfq 的运算方向相反，必须传对 kind**：
      - `qfq`（前复权）因子是**除数**：`前复权价 = 不复权价 ÷ factor`
      - `hfq`（后复权）因子是**乘数**：`后复权价 = 不复权价 × factor`
    传错方向不会报错，只会把历史价格放大/缩小几倍。

    基金（ETF/LOF）每行带 split/dividend，走 s/u 等差+折算口径：
      - qfq：`v / split - dividend`；hfq：`(v + dividend) * split`
    输出保留 4 位小数，另记 adj_split/adj_dividend；基金 qfq 舍入后非正价抛错，长区间改用 hfq。

    因子表是「生效日 → 因子」的阶梯，每根 K 线取**不晚于它**的最近一个因子。
    """
    if kind not in ("qfq", "hfq"):
        raise ValueError(f"kind 只能是 'qfq' 或 'hfq'，收到 {kind!r}")
    # 🔴 因子为空时绝不能「原样返回」—— 那会把不复权价当成复权价交出去，
    #    调用方拿到的数字看着正常却是错的（新浪对不支持的标的就返回空 data）。
    if not factors:
        raise ValueError(
            "复权因子列表为空，无法复权。请先确认 sina_adjust_factor() 是否取到数据"
            "（新浪对不支持的标的会返回空 data），不要用未复权价继续计算。"
        )

    fund_mode = all("split" in f and "dividend" in f for f in factors)
    if not fund_mode and any("split" in f or "dividend" in f for f in factors):
        raise RuntimeError("复权因子表口径混杂：基金每行必须同时含 split/dividend")
    if fund_mode:
        for f in factors:
            if f["split"] <= 0 or f["factor"] != 1:
                raise RuntimeError("基金复权因子异常：split 必须 >0，factor 必须为 1")

    is_df = hasattr(bars, "columns") and hasattr(bars, "to_dict")
    if is_df:
        # mootdx bars() 的日期列叫 datetime，且可能带时分秒，统一截成 YYYY-MM-DD
        date_col = next((c for c in ("date", "datetime") if c in bars.columns), None)
        if date_col is None:
            raise ValueError(f"DataFrame 需含 date 或 datetime 列，实际列={list(bars.columns)}")
        rows = bars.to_dict("records")
        for r in rows:
            r["date"] = str(r[date_col])[:10]
    else:
        rows = [dict(b) for b in bars]
        for r in rows:
            if "date" not in r:
                raise ValueError(f"每根 K 线需含 'date' 键，实际键={sorted(r)}")
            r["date"] = str(r["date"])[:10]

    fac = sorted(factors, key=lambda x: x["date"])
    out, i, cur = [], 0, None
    for bar in sorted(rows, key=lambda b: b["date"]):
        while i < len(fac) and fac[i]["date"] <= bar["date"]:
            cur = fac[i] if fund_mode else fac[i]["factor"]
            i += 1
        # 🔴 早于最早因子日的 K 线不能原样放行 —— 那会让一份结果里混着「已复权」和
        #    「未复权」两种价格且无从分辨。新浪的因子表通常带 1900-01-01 哨兵
        #    （实测 600519/000001/300750/688981/000004/601398 六只均是），
        #    真出现未覆盖行，说明因子表异常，必须显式失败。
        if cur is None:
            raise RuntimeError(
                f"K 线日期 {bar['date']} 早于因子序列最早日 {fac[0]['date']}，"
                "无法复权；不返回未复权价以免与已复权行混淆。"
            )
        factor = cur["factor"] if fund_mode else cur
        if factor == 0:
            raise RuntimeError(f"复权因子为 0（{bar['date']}），无法换算")
        nb = dict(bar)
        for k in price_keys:
            if k in nb and nb[k] is not None:
                v = float(nb[k])
                if fund_mode:
                    v = (
                        v / cur["split"] - cur["dividend"]
                        if kind == "qfq"
                        else (v + cur["dividend"]) * cur["split"]
                    )
                    nb[k] = round(v, 4)
                    if kind == "qfq" and nb[k] <= 0:
                        raise RuntimeError(f"基金前复权价格 ≤0（{bar['date']}/{k}），长区间请改用 hfq")
                else:
                    nb[k] = round(v / factor if kind == "qfq" else v * factor, 4)
        nb["adj_factor"] = factor
        if fund_mode:
            nb.update(adj_split=cur["split"], adj_dividend=cur["dividend"])
        out.append(nb)
    if is_df:
        import pandas as pd

        res = pd.DataFrame(out)
        # mootdx 的 bars() 带 DatetimeIndex，重建 DataFrame 会退化成 RangeIndex，
        # 下游按时间切片 / resample / 时间对齐 join 都会失效。按排序后的顺序还原索引。
        if getattr(bars, "index", None) is not None and not isinstance(bars.index, pd.RangeIndex):
            order = sorted(range(len(bars)), key=lambda n: str(bars.iloc[n][date_col])[:10])
            res.index = bars.index[order]
            res.index.name = bars.index.name
        return res
    return out
