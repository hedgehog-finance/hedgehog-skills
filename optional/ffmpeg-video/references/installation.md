# FFmpeg 安装与排障

安装 Skill 不会安装 FFmpeg。先检测 Agent 实际执行环境，再根据系统给用户对应步骤。安装完成后重开终端或重启持有旧 PATH 的 Agent，再复查。不要只为检查依赖而执行安装。

## 检测

macOS/Linux/Git Bash：

```bash
command -v ffmpeg
command -v ffprobe
ffmpeg -version
ffprobe -version
```

Windows PowerShell：

```powershell
Get-Command ffmpeg -ErrorAction SilentlyContinue
Get-Command ffprobe -ErrorAction SilentlyContinue
ffmpeg -version
ffprobe -version
```

也可运行本 Skill 的 `scripts/doctor.py`。它返回 JSON 和退出码：`0` 为本次请求的能力可用，`1` 为缺少/不可运行/能力检查失败，`2` 为参数错误；脚本只读取环境，不安装软件。默认只检查两个程序能否运行，所需能力按任务传入：

```bash
python3 "{skill_root}/scripts/doctor.py" --require-encoder libx264 --require-encoder aac --require-filter subtitles
```

只做无字幕视频时无需要求 `subtitles`。`base_available` 表示两程序正常，`ready` 表示本次指定能力也满足；`checks` 给出详细结果。版本号不代表已编入所有功能，滤镜列表存在也不能代替一次实际渲染检查。

若使用明确的可执行文件路径，可设置 `FFMPEG_BIN` 和 `FFPROBE_BIN`（仅路径，不附命令参数）。诊断会优先检查这些路径且不在失效时静默换程序；变量为空或目标不存在时返回 `invalid_config`，应修正或取消变量，不能据此判断系统未安装。路径存在但权限或架构有问题时返回 `unusable`。后续实际命令也要使用报告中的同一程序，FFmpeg 本身不会读取这些自定义变量。

## macOS

已安装 Homebrew：

```bash
brew install ffmpeg
```

没有 Homebrew 时，提供 [Homebrew 官网](https://brew.sh/) 安装说明或 [FFmpeg 官方下载入口](https://ffmpeg.org/download.html)，由用户选择。不要未经授权执行远程安装脚本。Apple Silicon 和 Intel 的安装路径可能不同，应以包管理器输出和实际程序路径为准。

官方 [Homebrew ffmpeg 配方](https://formulae.brew.sh/formula/ffmpeg) 列出了安装命令和构建依赖。不同构建可能不含 libass；先检查 `ffmpeg -filters`，需要烧字幕却没有 `subtitles` 时选择明确带 libass 的构建或按官方编译文档启用它。安装 Python 的 `ffmpeg`/`ffmpeg-python` 包不能修复此问题。

## Windows

通过 [FFmpeg 官方下载页](https://ffmpeg.org/download.html) 的 Windows 链接选择 Gyan 或 BtbN 构建，下载适合设备架构的压缩包，解压到用户有权限的固定目录。确认同一 `bin` 目录里包含 `ffmpeg.exe`、`ffprobe.exe`，把该目录加入用户 PATH，再重开 PowerShell 和 Agent。

已有 WinGet 时也可先检索，再安装检索结果中确认的包：

```powershell
winget search --name FFmpeg
```

使用返回的准确 ID 执行 `winget install --id <实际包ID> --exact`；不要猜测包名或把占位符当成已执行的命令。没有管理员权限可选择上述用户目录解压方式。

## Linux

Debian/Ubuntu：

```bash
sudo apt update
sudo apt install ffmpeg
```

Arch Linux 使用系统的正常完整升级安装方式：

```bash
sudo pacman -Syu ffmpeg
```

其他发行版按其官方仓库说明或 [FFmpeg 官方下载页](https://ffmpeg.org/download.html) 选择包；Fedora/RHEL 的编解码能力可能受仓库配置影响，不盲目添加第三方源。没有 sudo 权限时提示管理员安装，或使用官方页面链接的、架构匹配的用户目录构建，并验证来源与校验值。

WSL、Docker、远程主机需要在运行渲染的环境内安装。用户在 Windows/macOS 主机安装成功，不代表容器已具备工具。

## 失败如何处理

| 现象 | 下一步 |
|---|---|
| 两个程序都找不到 | 提醒安装 FFmpeg 完整构建，并检查 PATH |
| 找到 ffmpeg 但没有 ffprobe | 安装包含 ffprobe 的同一套构建，检查路径 |
| 程序存在却不能执行 | 检查权限、架构、损坏文件或动态库错误，保留真实报错 |
| Unknown encoder / No such filter | 检查 `ffmpeg -encoders` / `ffmpeg -filters`，换包含该能力的构建 |
| 字幕方框、缺字 | 确认可用中文字体，设置 `fontsdir` 和真实字体家族名，再抽帧检查 |
| 安装后仍提示缺失 | 重开终端/Agent；确认实际运行主机，比较检测到的绝对路径 |

缺依赖时的回复应说明缺什么、在哪个环境检测、该系统如何安装以及如何复查；同时报告已经完成的文案/分镜。不要以依赖缺失为由谎报成片，也不要无提示地跳过用户要求的配音或字幕。
