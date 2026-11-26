# Optional Skills

Optional extension skills that are not part of the core platform bundles. Contains 5 skill modules.

## Skill List

| Skill | Version | Description |
|------|------|------|
| `epochal-skill` | 1.0.0 | Timestamp-grounded forecasting with Epochal Time Portal historical search and fetch |
| `ffmpeg-video` | 1.0.2 | Local short-video production with copywriting, storyboards, subtitles, audio and FFmpeg installation checks |
| `gen-rich-ppt` | 1.1.3 | Rich image-based PPT/PPTX generation with built-in or OpenAI-compatible image models |
| `hog-finnhub` | 1.1.2 | Global stock data via Finnhub API (excludes China A-shares) |
| `hog-openbb` | 1.1.3 | Global financial data via OpenBB Platform (excludes China A-shares) |

## Directory Structure

Standard structure for each skill module:

```
<skill-name>/
├── SKILL.md        # Skill definition file (Agent instructions & tool descriptions)
├── package.json    # Metadata & dependency declarations
├── references/     # (Optional) API endpoint reference docs
└── scripts/        # (Optional) Invocation scripts
```

## License

The optional collection uses [GPL-3.0](../LICENSE). `gen-rich-ppt` retains the upstream MIT license in its own [`LICENSE`](gen-rich-ppt/LICENSE) file.
