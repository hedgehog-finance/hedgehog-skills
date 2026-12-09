"""Exercise documented imports and lookups that previously lived in Markdown snippets."""

import ast
import importlib
import inspect
import os
import re
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from skill_modules import quotes, research


class InstallationTests(unittest.TestCase):
    def test_documented_calls_match_installed_modules(self):
        skill = Path(quotes.__file__).resolve().parents[2]
        for page in (skill / "references").glob("*.md"):
            module = importlib.import_module("a_stock_data." + page.stem)
            for signature in re.findall(r"^\| `(\w+\([^\n`]*\))` \|", page.read_text(encoding="utf-8"), re.M):
                with self.subTest(page=page.stem, signature=signature):
                    call = ast.parse("def " + signature + ": pass").body[0]
                    actual = inspect.signature(getattr(module, call.name))
                    self.assertEqual([a.arg for a in call.args.args], list(actual.parameters))
                    self.assertEqual([ast.literal_eval(v) for v in call.args.defaults], [
                        p.default for p in actual.parameters.values() if p.default is not inspect.Parameter.empty
                    ])

    def test_quote_aliases_preserve_market_and_caller_keys(self):
        records = []
        for symbol, name in (("sh000001", "上证指数"), ("sz000001", "平安银行")):
            fields = ["0"] * 53
            fields[1], fields[3], fields[30] = name, "10", "20260918150000"
            records.append(f'v_{symbol}="{"~".join(fields)}";')
        response = BytesIO("\n".join(records).encode("gbk"))
        with patch("urllib.request.urlopen", return_value=response) as request:
            result = quotes.tencent_quote(["000001.XSHG", "sh000001", "sz000001"])
        self.assertTrue(request.call_args.args[0].full_url.endswith("q=sh000001,sz000001"))
        self.assertEqual(result["000001.XSHG"], result["sh000001"])
        self.assertEqual(result["sz000001"]["name"], "平安银行")
        self.assertEqual(result["sh000001"]["quote_time"], "20260918150000")

    def test_iwencai_requires_its_key_only_at_call_time(self):
        with patch.dict(os.environ, {"IWENCAI_API_KEY": ""}), patch("requests.post") as post:
            with self.assertRaisesRegex(ValueError, "IWENCAI_API_KEY"):
                research.iwencai_search("行业研报")
            post.assert_not_called()
