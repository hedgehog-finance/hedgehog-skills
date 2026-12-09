"""读取 HogAgent 技能配置面板保存的问财设置。"""

import json
import os
import stat
from pathlib import Path


def _skill_entry():
    directory = os.environ.get("HOGAGENT_SYSTEM_DIR") or Path.home() / ".hogagent"
    path = Path(directory) / "skills_config.json"
    try:
        info = path.stat()
        if not stat.S_ISREG(info.st_mode) or info.st_size > 1024 * 1024:
            raise ValueError("skills_config.json 必须是 1 MiB 以内的普通文件")
        settings = json.loads(path.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return {}
    except (UnicodeError, json.JSONDecodeError):
        raise ValueError("skills_config.json 需要有效的 UTF-8 JSON") from None
    if not isinstance(settings, dict) or not isinstance(settings.get("a-stock-data", {}), dict):
        raise ValueError("skills_config.json 根节点及 a-stock-data 配置项必须为对象")
    return settings.get("a-stock-data", {})


def iwencai_settings():
    entry = _skill_entry()

    def setting(field, alias, env_name):
        for value in (entry.get(field), entry.get(alias), os.environ.get(env_name)):
            if value is not None and value != "":
                return value
        return None

    return setting("api-key", "apiKey", "IWENCAI_API_KEY"), setting(
        "base-url", "baseUrl", "IWENCAI_BASE_URL"
    )
