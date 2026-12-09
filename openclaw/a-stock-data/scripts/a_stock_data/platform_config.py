"""问财配置由宿主注入当前进程。"""

import os


def iwencai_settings():
    return os.environ.get("IWENCAI_API_KEY"), os.environ.get("IWENCAI_BASE_URL")
