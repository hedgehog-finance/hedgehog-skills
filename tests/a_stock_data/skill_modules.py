"""Resolve the standalone skill as a consumer would from an arbitrary working directory."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "openclaw/a-stock-data/scripts"))
from a_stock_data import (
                          alternatives,
                          capital,
                          common,
                          convertibles,
                          events,
                          fundamentals,
                          futures,
                          indices,
                          macro,
                          news,
                          quotes,
                          research,
                          sentiment,
                          tdx,
                          tickers,
                          valuation,
)

__all__ = [
    "alternatives", "capital", "common", "convertibles", "events", "fundamentals", "futures",
    "indices", "macro", "news", "quotes", "research", "sentiment", "tdx", "tickers", "valuation",
]

