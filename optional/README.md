# Optional Skills

Eight extension skills for financial research, forecasting and media production.

## Skill List

| Skill | Version | Description |
|------|------|------|
| `epochal-skill` | 1.0.0 | Timestamp-grounded forecasting with Epochal Time Portal historical search and fetch |
| `ffmpeg-video` | 1.0.2 | Local short-video production with copywriting, storyboards, subtitles, audio and FFmpeg installation checks |
| `gen-rich-ppt` | 1.1.3 | Rich image-based PPT/PPTX generation with built-in or OpenAI-compatible image models |
| `global-stock-data` | 2.3.1 | Complete US, Hong Kong and global data recipes, including SEC, FINRA, central banks, Taiwan, energy and US macro |
| `hog-finnhub` | 1.1.2 | Global stock data via Finnhub API (excludes China A-shares) |
| `hog-openbb` | 1.1.3 | Global financial data via OpenBB Platform (excludes China A-shares) |
| `ThsFinancial` | 1.0.1 | [同花顺金融数据](ThsFinancial/SKILL.md) via the official Financial-API, including market-wide Parquet exports |
| `tushare-data` | 1.1.17 | Tushare data retrieval, cleaning, comparison and export with account-based access |

## Financial data integration

Respect an explicitly requested source. Otherwise keep using configured core Hedgehog skills, Finnhub or OpenBB when they cover the request. These additions supply missing coverage, alternative sources and independent checks:

| Skill | Runtime / configuration | Use |
|---|---|---|
| `tushare-data` | Python 3.7+, `TUSHARE_TOKEN` | Tushare-specific interfaces and account entitlements |
| `global-stock-data` | Python 3.9+; a real `SEC_CONTACT` for SEC/BLS requests | Global public and official-source data |
| `ThsFinancial` | Node.js 18+, HogAgent skill key or `HITHINK_FINANCE_API_KEY` | A-shares, indices, funds, futures, options, Hong Kong IPOs, news and announcements |

For [ThsFinancial](ThsFinancial/SKILL.md), install the complete folder. Obtain a Key from the [同花顺 API Key console](https://fuyao.aicubes.cn/admin/) and save it in the HogAgent skill settings or the Agent's `HITHINK_FINANCE_API_KEY` secret. From the skill directory, run `node scripts/call_api.mjs --check` offline, then `node scripts/call_api.mjs --verify` for a single authenticated lookup. No npm install is needed.

Tushare and global-stock declare their Python dependencies in `requirements.txt`. Install them in the target Agent's environment with `python -m pip install -r "<skill_path>/requirements.txt"`. Their `package.json` files supply collection metadata. Global-stock's entrypoint explains how to inject `SEC_CONTACT` into generated code. Python environments and credentials are not bundled.

Tushare and global-stock retain their complete pinned upstream snapshots under `references/upstream/`. Their entrypoints index the embedded code, and `upstream-files.json` records its SHA-256 hashes. These two skills are optional. Install each complete skill directory to include the references.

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

The optional collection uses [GPL-3.0](../LICENSE), subject to imported material's own terms. `gen-rich-ppt` retains its upstream [MIT license](gen-rich-ppt/LICENSE). `global-stock-data` retains its upstream [Apache-2.0 license](global-stock-data/LICENSE). No explicit license was found for the imported Tushare snapshot; it is marked `UNLICENSED` (see [provenance](tushare-data/UPSTREAM.md)), not relicensed under this collection's GPL.
