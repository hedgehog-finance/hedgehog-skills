# Optional Skills

Optional extension skills that are not part of the core platform bundles. Contains 8 skill modules.

## Skill List

| Skill | Version | Description |
|------|------|------|
| `a-stock-data` | 3.10.6 | Complete A-share public-data recipes: quotes, ticks, research, financials, macro, futures and convertibles |
| `epochal-skill` | 1.0.0 | Timestamp-grounded forecasting with Epochal Time Portal historical search and fetch |
| `ffmpeg-video` | 1.0.2 | Local short-video production with copywriting, storyboards, subtitles, audio and FFmpeg installation checks |
| `gen-rich-ppt` | 1.1.3 | Rich image-based PPT/PPTX generation with built-in or OpenAI-compatible image models |
| `global-stock-data` | 2.3.1 | Complete US, Hong Kong and global data recipes, including SEC, FINRA, central banks, Taiwan, energy and US macro |
| `hog-finnhub` | 1.1.2 | Global stock data via Finnhub API (excludes China A-shares) |
| `hog-openbb` | 1.1.3 | Global financial data via OpenBB Platform (excludes China A-shares) |
| `tushare-data` | 1.1.17 | Tushare data retrieval, cleaning, comparison and export with account-based access |

## Financial data integration

Respect an explicitly requested source. Otherwise keep using configured core Hedgehog skills, Finnhub or OpenBB when they cover the request. These additions supply missing coverage, alternative sources and independent checks:

| Skill | Runtime / configuration | Use |
|---|---|---|
| `tushare-data` | Python 3.7+, `TUSHARE_TOKEN` | Tushare-specific interfaces and account entitlements |
| `a-stock-data` | Python 3.9+; `IWENCAI_API_KEY` only for iwencai semantic research search | A-share public data and related markets |
| `global-stock-data` | Python 3.9+; a real `SEC_CONTACT` for SEC/BLS requests | Global public and official-source data |

Each new skill declares its Python dependencies in `requirements.txt`. Install them in the target Agent's environment with `python -m pip install -r "<skill_path>/requirements.txt"`; `package.json` is collection metadata, not an npm runtime. Global-stock's entrypoint explains how to inject `SEC_CONTACT` into generated code; the upstream snapshot retains its original placeholders. Python environments and credentials are not bundled.

All upstream capabilities are retained. Each concise `SKILL.md` points to a section index and the complete, unmodified `references/upstream/` snapshot. For A-stock and global-stock this includes the entire repository except `.git`, including any supplied tests, fixtures, assets, README and changelog; for Tushare it includes the complete requested `tushare-data/` directory. `upstream-files.json` records every original file's SHA-256. These are embedded-code recipes, not newly invented uniform CLIs; load the selected code and all its helper dependencies as documented.

The local patch versions above distinguish repository integration from upstream releases (Tushare 1.1.16, A-stock 3.10.5, global-stock 2.3.0). Each `UPSTREAM.md` and `package.json` records the source URL, pinned commit and integration changes. Install or sync the entire skill directory so references remain available. These optional skills are not added to the three core platform bundles or automatically registered in the current Codex session.

## Directory Structure

Standard structure for each skill module:

```
<skill-name>/
├── SKILL.md        # Skill definition file (Agent instructions & tool descriptions)
├── package.json    # Metadata & dependency declarations
├── references/     # (Optional) API docs and complete upstream snapshots
└── scripts/        # (Optional) Invocation scripts
```

## License

The optional collection uses [GPL-3.0](../LICENSE), subject to imported material's own terms. `gen-rich-ppt` retains its upstream [MIT license](gen-rich-ppt/LICENSE). `a-stock-data` and `global-stock-data` retain their upstream [Apache-2.0](a-stock-data/LICENSE) [licenses](global-stock-data/LICENSE). No explicit license was found for the imported Tushare snapshot; it is marked `UNLICENSED` (see [provenance](tushare-data/UPSTREAM.md)), not relicensed under this collection's GPL.
