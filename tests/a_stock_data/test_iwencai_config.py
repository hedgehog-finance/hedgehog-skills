"""Verify the credential path of each independently installed skill, with a mocked service."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PROBE = """
from unittest.mock import Mock, patch
from a_stock_data.research import iwencai_query, iwencai_search
from a_stock_data.tickers import to_joinquant

assert to_joinquant("sh000001") == "000001.XSHG"
with patch("requests.post") as post:
    post.return_value = Mock(status_code=200)
    post.return_value.json.return_value = {"data": ["article"], "datas": ["stock"]}
    try:
        assert iwencai_search("行业") == ["article"]
        assert iwencai_query("ROE") == ["stock"]
    except ValueError as exc:
        post.assert_not_called()
        print(str(exc))
    else:
        for call in post.call_args_list:
            print(call.args[0], call.kwargs["headers"]["Authorization"])
"""


class IwencaiConfigTests(unittest.TestCase):
    def probe(self, platform, settings=None, **environment):
        with tempfile.TemporaryDirectory() as tmp:
            if settings is not None:
                Path(tmp, "skills_config.json").write_text(settings, encoding="utf-8-sig")
            env = {k: v for k, v in os.environ.items() if not k.startswith("IWENCAI_")}
            env.update(environment, PYTHONPATH=str(ROOT / platform / "a-stock-data/scripts"),
                       HOGAGENT_SYSTEM_DIR=tmp, PYTHONDONTWRITEBYTECODE="1")
            return subprocess.check_output([sys.executable, "-c", PROBE], cwd=tmp, env=env, text=True).strip()

    def assert_requests(self, output, base, key):
        self.assertEqual(output.splitlines(), [
            f"{base}/v1/comprehensive/search Bearer {key}",
            f"{base}/v1/query2data Bearer {key}",
        ])

    def test_hogagent_panel_overrides_environment_per_field(self):
        settings = json.dumps({"a-stock-data": {"api-key": " panel-value ", "apiKey": "legacy",
                                                  "base-url": "https://proxy.example/report/"}})
        self.assert_requests(self.probe("hogagent", settings, IWENCAI_API_KEY="env-value",
                                        IWENCAI_BASE_URL="https://env.example"),
                             "https://proxy.example/report", "panel-value")
        self.assert_requests(self.probe("hogagent", '{"a-stock-data":{"baseUrl":"https://legacy.example"}}',
                                        IWENCAI_API_KEY="env-value"), "https://legacy.example", "env-value")
        self.assert_requests(self.probe("hogagent", '{"a-stock-data":{"apiKey":"legacy"}}'),
                             "https://openapi.iwencai.com", "legacy")

    def test_injected_variables_and_default_url(self):
        for platform in ("hogagent", "openclaw", "hermes"):
            with self.subTest(platform=platform):
                self.assert_requests(self.probe(platform, IWENCAI_API_KEY="env-value"),
                                     "https://openapi.iwencai.com", "env-value")
        # A host using environment injection must never borrow a neighboring agent's key or URL.
        for platform in ("openclaw", "hermes"):
            with self.subTest(platform=platform):
                self.assert_requests(self.probe(platform, "invalid other-host settings", IWENCAI_API_KEY="host",
                                                IWENCAI_BASE_URL="https://custom.example/"),
                                     "https://custom.example", "host")

    def test_invalid_or_unrelated_settings_fail_before_request(self):
        for settings, field in [
            ("{", "JSON"),
            ('{"a-stock-data":[]}', "a-stock-data"),
            ('{"a-stock-data":{"api-key":123}}', "IWENCAI_API_KEY"),
            (json.dumps({"a-stock-data": {"api-key": "bad\nsecret-value"}}), "IWENCAI_API_KEY"),
            ('{"a-stock-data":{"api-key":"secret-value","base-url":"https://user:password@host"}}',
             "IWENCAI_BASE_URL"),
            ('{"hedgehog-ciweiai":{"api-key":"secret-value"}}', "IWENCAI_API_KEY"),
        ]:
            with self.subTest(field=field):
                result = self.probe("hogagent", settings, API_KEY="unrelated")
                self.assertIn(field, result)
                self.assertNotIn("secret-value", result)
                self.assertNotIn("password", result)
