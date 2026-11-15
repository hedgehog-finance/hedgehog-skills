# FFmpeg 短视频操作配方

以下是给 Agent 组合的命令示例，不是通吃所有素材的渲染器。先探测输入和能力，再替换路径、时间及参数。每条命令保持一行，可用于 Bash 或 PowerShell；含特殊字符的实际参数优先用进程 argv 调用，禁止把用户文案拼入 shell。

## 素材探测

```bash
ffprobe -v error -show_format -show_streams -of json "input.mp4"
```

读取 `codec_type`、`duration`、`width/height`、`sample_aspect_ratio`、`avg_frame_rate/r_frame_rate`、`sample_rate`、`channel_layout`、旋转 side data 和色彩标记。VFR 不能只看标称 fps；手机旋转元数据也会改变实际显示方向。输入无音轨时不使用要求音轨必定存在的滤镜。

## 精确截取及竖屏留边

示例取 2 秒起的 5 秒，转成 1080×1920，保留完整画面。默认 FFmpeg 自动旋转开启，先检查显示方向。下面适用于普通 SDR 素材，不是 HDR 转换配方。

```bash
ffmpeg -hide_banner -nostdin -n -i "input.mp4" -ss 2 -t 5 -map 0:v:0 -map "0:a:0?" -vf "scale=1080:1920:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30" -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -c:a aac -b:a 192k -ar 48000 -movflags +faststart "clip-01.mp4"
```

该示例假设源像素为方形；非 1:1 SAR 素材需按实际显示宽高比先转换为方形像素，再缩放，不能仅清除 SAR 标签。需要填满竖屏且主体可裁切时，把缩放/留边替换为 `scale=1080:1920:force_original_aspect_ratio=increase:force_divisible_by=2,crop=1080:1920,setsar=1,fps=30`，并逐镜检查构图。

`-c copy` 仅用于允许关键帧边界误差的裁切或兼容流的封装；需要精确切点、改变大小、字幕烧录或滤镜时必须重编码。

## 拼接与图片镜头

先统一各片段的画幅、帧率、像素格式、编码、时基及音轨布局。某段无音频而其他段有音频时，要先补匹配时长的静音音轨，或者在所有片段统一移除音轨、最后再加总配音。

在工作目录建立 UTF-8 `clips.ffconcat`（用文件写入工具创建），内容示例：

```text
ffconcat version 1.0
file 'clip-01.mp4'
file 'clip-02.mp4'
```

只引用受控工作目录内的简单相对文件名；源路径复杂时复制/映射到这些名字，避免 concat 自身的引号转义问题。流参数兼容时：

```bash
ffmpeg -hide_banner -nostdin -n -f concat -safe 1 -i "clips.ffconcat" -c copy -movflags +faststart "joined.mp4"
```

不兼容时先分别规范化，或使用 concat 滤镜重编码，不用 `-c copy` 硬接。需要转场时使用 `xfade`/`acrossfade` 并核算重叠长度、各输入 PTS 从零开始和时基一致；普通信息视频可用直接切换。

一张图片制成 4 秒无声镜头：

```bash
ffmpeg -hide_banner -nostdin -n -loop 1 -framerate 30 -i "photo.png" -t 4 -vf "scale=1080:1920:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1" -an -c:v libx264 -crf 20 -pix_fmt yuv420p -movflags +faststart "photo-clip.mp4"
```

## 字幕

生成 UTF-8 SRT/ASS，核对每条起止时间、文字与实际配音。字幕含用户正文时保存在文件里，不放进命令字符串。硬字幕需 `subtitles` 滤镜和中文字体；运行下例前把字幕及获准使用的字体置于工作目录的 `captions.srt` 与 `fonts/`，并选用实际存在的字体家族名。使用简单相对路径也避免 Windows 盘符在滤镜中的额外转义。

```bash
ffmpeg -hide_banner -nostdin -n -i "joined.mp4" -map 0:v:0 -map "0:a:0?" -vf "subtitles=filename=captions.srt:fontsdir=fonts" -c:v libx264 -crf 20 -pix_fmt yuv420p -c:a copy -movflags +faststart "captioned.mp4"
```

排版需要精确控制时用 ASS，设定 `PlayResX/PlayResY` 与成片尺寸一致，定义字体、大小、描边、边距和对齐。不要在未经预览的 SRT 默认样式上承诺可读性。上例直接复制音频只适用于输入音频与 MP4 兼容的情况，否则编码为 AAC。

若用户要可关闭字幕，可封装软字幕；平台可能不保留该轨，需说明并交付 SRT：

```bash
ffmpeg -hide_banner -nostdin -n -i "joined.mp4" -i "captions.srt" -map 0:v:0 -map "0:a:0?" -map 1:0 -c:v copy -c:a copy -c:s mov_text -metadata:s:s:0 language=zho -movflags +faststart "soft-subtitles.mp4"
```

## 配音、配乐与响度

示例以实际配音长度为主，循环配乐，先把配乐降低，再混音。`0.12` 只是起点，需要试听调整；这里不用侧链自动闪避。

```bash
ffmpeg -hide_banner -nostdin -n -i "voice.wav" -stream_loop -1 -i "music.mp3" -filter_complex "[0:a]aresample=48000,aformat=channel_layouts=stereo[v];[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=0.12[m];[v][m]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]" -map "[a]" -c:a pcm_f32le "mix.wav"
```

按真实片长加配乐淡入淡出，必要时使用 `sidechaincompress` 对配乐闪避。不要把整体压低到听不清，也不要用 `-shortest` 掩盖音画时长错误。

需要响度控制时可把约 −16 LUFS、真峰值不超过 −1.5 dBTP 作为普通口播的制作起点，并根据平台或用户要求修改。两遍 `loudnorm`：第一遍 `ffmpeg -i "mix.wav" -af "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json" -f null -`，读取 stderr 的测量值；第二遍传入对应 `measured_I`、`measured_TP`、`measured_LRA`、`measured_thresh` 和 `offset`，导出 48 kHz 音频。静音等导致非有限测量值时不能照搬参数。编码后再次测量，报告实测值而非目标值。

上面的浮点混音保留超过 0 dBFS 的样本，不能直接当作已完成峰值控制的音频送入 AAC。先做两遍响度处理，或使用下例的一遍 `loudnorm` 动态处理；已完成两遍处理的音频应移除 `loudnorm`、保留有结束时间的 `apad` 和 `-t`，避免重复处理。编码后仍需测量真峰值并试听。

确认音频与视频预期结束时间一致后替换音轨。先探测视频长度，再明确限定补静音和输出的终点；不要将无限 `apad` 与 `-shortest` 作为唯一停止条件，某些滤镜与视频流复制组合会持续处理而无法结束。下例以 10 秒视频为例，把 `whole_dur=10` 和 `-t 10` 同时替换为实际目标时长；运行前须确认不会截断长配音：

```bash
ffmpeg -hide_banner -nostdin -n -i "captioned.mp4" -i "mix.wav" -map 0:v:0 -map 1:a:0 -c:v copy -af "loudnorm=I=-16:TP=-1.5:LRA=11,apad=whole_dur=10" -t 10 -c:a aac -b:a 192k -ar 48000 -movflags +faststart "final.mp4"
```

## 成片检查

```bash
ffprobe -v error -show_format -show_streams -of json "final.mp4"
ffmpeg -hide_banner -nostdin -v error -xerror -i "final.mp4" -map 0:v:0 -map "0:a:0?" -f null -
ffmpeg -hide_banner -nostdin -n -ss 1 -i "final.mp4" -frames:v 1 "preview-01.png"
```

检查首尾和每个镜头代表帧；短于 1 秒的片段要改抽帧时点。打开图片看字幕和构图，试听音频。黑场/静音检测可以辅助定位问题，但片头黑场或有意停顿不自动算错误。输出编码、时长、尺寸和媒体内容都符合请求后才交付。

命令语义与特殊滤镜以 [FFmpeg 命令文档](https://ffmpeg.org/ffmpeg.html)、[滤镜文档](https://ffmpeg.org/ffmpeg-filters.html) 和本机 `ffmpeg -h filter=滤镜名` 为准。
