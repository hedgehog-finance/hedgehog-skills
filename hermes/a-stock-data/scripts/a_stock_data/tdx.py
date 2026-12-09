# Adapted from Simon 林 / a-stock-data (Apache-2.0). See UPSTREAM.md.
"""通达信财务快照与 F10。"""

import socket

_TDX_SERVERS = [
    ("119.97.185.59", 7709),
    ("124.70.133.119", 7709),
    ("116.205.183.150", 7709),
    ("123.60.73.44", 7709),
    ("116.205.163.254", 7709),
    ("121.36.225.169", 7709),
    ("123.60.70.228", 7709),
    ("124.71.9.153", 7709),
    ("110.41.147.114", 7709),
    ("124.71.187.122", 7709),
]


def _probe(ip, port, timeout=2.0):
    """TCP 握手探测（快速粗筛）。注意：握手成功 ≠ 能取数，必须再经 _validate 验活。"""
    try:
        with socket.create_connection((ip, port), timeout=timeout):
            return True
    except Exception:
        return False


def _validate(client, market: str = "std", check: str = "bars") -> bool:
    """校验实际财务/F10 或行情响应；探测样本仅适用于标准市场。"""
    if market != "std":
        return True
    try:
        if check == "finance":
            cats = client.F10C(symbol="000001")
            if not any(isinstance(c, dict) and c.get("name") == "最新提示" for c in cats):
                return False
            text = client.F10(symbol="000001", name="最新提示")
            if not isinstance(text, str) or not text.strip():
                return False
            df = client.finance(symbol="000001")
        else:
            df = client.bars(symbol="000001", frequency=9, offset=1)
        return df is not None and not df.empty
    except Exception:
        return False


def tdx_client(market="std", check="bars"):
    """按请求类型校验候选服务器。财务与 F10 使用 check='finance'。"""
    if check not in ("bars", "finance"):
        raise ValueError("check 只能是 'bars' 或 'finance'")
    from mootdx.quotes import Quotes

    for ip, port in _TDX_SERVERS:
        if not _probe(ip, port):
            continue
        try:
            c = Quotes.factory(market=market, server=(ip, port))
            if _validate(c, market, check):
                return c
        except Exception:
            continue  # 握手过但取数崩 → 跳过下一台
    for kwargs in ({"bestip": True}, {}):  # fallback: bestip 测速 / 裸 factory
        try:
            c = Quotes.factory(market=market, **kwargs)
            if _validate(c, market, check):
                return c
        except Exception:
            continue
    hint = "海外网络通常全部超时（TCP 7709），请走国内代理或更新 _TDX_SERVERS 列表。"
    if check == "bars":
        hint += (
            "若国内网络也如此：2026-09 起通达信公开服务器的 K 线 / 盘口 / 逐笔命令普遍返回空（#52），"
            "K 线改用 tencent_kline()（日周月 + 1~60 分钟）或 tdx_daily_package()"
            "（全市场当日日线含成交额），逐笔改用 tencent_ticks()（当日）；"
            "财务与 F10 用 tdx_client(check='finance') 仍可取。"
        )
    raise RuntimeError("所有 mootdx 服务器均无法取到数据（TCP 可达但返回空 / 被 reset）。" + hint)
