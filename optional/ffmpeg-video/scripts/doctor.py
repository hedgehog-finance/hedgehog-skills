#!/usr/bin/env python3
"""Read-only FFmpeg capability checks; Python standard library only."""

import argparse
import json
import os
import platform
import re
import shutil
import subprocess
import sys


def run(binary, *args):
    try:
        result = subprocess.run(
            [binary, *args], stdin=subprocess.DEVNULL, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=15, check=False,
        )
        return result.returncode == 0, result.stdout + "\n" + result.stderr
    except (OSError, subprocess.TimeoutExpired) as exc:
        return False, str(exc)


def inspect_binary(name):
    variable = name.upper() + "_BIN"
    overridden = variable in os.environ
    candidate = os.environ.get(variable, name)
    # Explicit paths must retain permission/architecture errors instead of being
    # discarded by which(), which only returns executable files.
    explicit_path = bool(os.path.dirname(candidate))
    path = os.path.abspath(candidate) if explicit_path and os.path.isfile(candidate) else None
    if path is None and candidate:
        path = shutil.which(candidate) or shutil.which(candidate, mode=os.F_OK)
    if not path:
        if overridden:
            return {"status": "invalid_config", "path": None, "requested": candidate,
                    "error": variable + " does not identify an existing executable; correct or unset it."}
        return {"status": "missing", "path": None, "requested": candidate}
    path = os.path.abspath(path)
    ok, output = run(path, "-version")
    version_line = next((line.strip() for line in output.splitlines()
                         if re.match(r"^" + re.escape(name) + r" version \S+", line.strip())), None)
    if ok and version_line is None:
        ok = False
        output = "Unexpected version response: " + output
    result = {"status": "ok" if ok else "unusable", "path": path}
    if ok:
        result["version"] = version_line
    else:
        result["error"] = output[:2000]
    return result


def component_names(output, kind):
    # Require the expected table, not arbitrary diagnostic text or legend rows.
    header = "Filters:" if kind == "filter" else "Encoders:"
    # Older filter tables include a third command-support column; newer builds
    # omit it. Keep both layouts without accepting arbitrary warning prefixes.
    flags = r"[T.][S.][C.]?" if kind == "filter" else r"[VAS][F.][S.][X.][B.][D.]"
    row = re.compile(r"^\s*" + flags + r"\s+([A-Za-z0-9_]+)\s+\S")
    names = set()
    in_table = False
    for line in output.splitlines():
        if line.strip() == header:
            in_table = True
        match = row.match(line) if in_table else None
        if match:
            names.add(match.group(1))
    if not in_table or not names:
        raise ValueError("Unrecognized or empty FFmpeg " + kind + " table")
    return names


def install_hint(system):
    if system == "Darwin":
        return "macOS：已有 Homebrew 时运行 brew install ffmpeg；否则参阅 https://ffmpeg.org/download.html。"
    if system == "Windows":
        return "Windows：从 https://ffmpeg.org/download.html 选择 Windows 构建，解压并将包含 ffmpeg.exe 和 ffprobe.exe 的 bin 目录加入 PATH。"
    if system == "Linux":
        return "Linux：Debian/Ubuntu 使用 sudo apt update 后 sudo apt install ffmpeg；其他发行版参阅 https://ffmpeg.org/download.html。"
    return "按当前系统从 https://ffmpeg.org/download.html 安装包含 ffmpeg 和 ffprobe 的构建。"


def diagnose(filters=(), encoders=()):
    system = platform.system()
    binaries = {name: inspect_binary(name) for name in ("ffmpeg", "ffprobe")}
    base_available = all(value["status"] == "ok" for value in binaries.values())
    checks = []
    for kind, required in (("filter", filters), ("encoder", encoders)):
        if not required:
            continue
        if binaries["ffmpeg"]["status"] != "ok":
            checks.extend({"kind": kind, "name": name, "status": "not_checked"}
                          for name in sorted(set(required)))
            continue
        ok, output = run(binaries["ffmpeg"]["path"], "-hide_banner", "-" + kind + "s")
        available = set()
        if ok:
            try:
                available = component_names(output, kind)
            except ValueError as exc:
                ok, output = False, str(exc)
        for name in sorted(set(required)):
            check = {"kind": kind, "name": name,
                     "status": ("ok" if name in available else "missing") if ok else "error"}
            if not ok:
                check["error"] = output[:2000]
            checks.append(check)
    ready = base_available and all(check["status"] == "ok" for check in checks)
    messages = []
    for name, binary in binaries.items():
        if binary["status"] == "invalid_config":
            messages.append(name.upper() + "_BIN 配置无效，请修正或取消该变量后重新检查；尚不能据此判断系统是否已安装。")
    if binaries["ffmpeg"]["status"] == "missing":
        messages.append("当前执行环境未找到 FFmpeg，请先安装 FFmpeg（包含 ffprobe）并加入 PATH；安装后重新检查，再继续渲染。")
    elif binaries["ffmpeg"]["status"] == "unusable":
        messages.append("FFmpeg 已找到但无法正常运行，请检查错误、权限、架构及动态库。")
    if binaries["ffprobe"]["status"] == "missing":
        messages.append("当前执行环境未找到 ffprobe，请检查完整 FFmpeg 安装及 PATH。")
    elif binaries["ffprobe"]["status"] == "unusable":
        messages.append("ffprobe 已找到但无法正常运行，请检查错误、权限、架构及动态库。")
    if any(binary["status"] == "missing" for binary in binaries.values()):
        messages.append(install_hint(system))
    if any(check["status"] != "ok" for check in checks):
        messages.append("所需能力未通过检查，详见 checks；缺少字幕滤镜时需带 libass 的构建，中文字体需另行验证。")
    return {"system": system, "scope": "current_execution_environment",
            "base_available": base_available, "ready": ready,
            "binaries": binaries, "checks": checks, "messages": messages,
            "installation_guide": "references/installation.md"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--require-filter", action="append", default=[])
    parser.add_argument("--require-encoder", action="append", default=[])
    args = parser.parse_args()
    result = diagnose(args.require_filter, args.require_encoder)
    # Escaped Unicode keeps JSON readable by parsers even on legacy Windows consoles.
    print(json.dumps(result, ensure_ascii=True, indent=2))
    return 0 if result["ready"] else 1


if __name__ == "__main__":
    sys.exit(main())
