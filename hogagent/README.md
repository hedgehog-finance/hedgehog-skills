# HogAgent Skills

A collection of A-share investment research skills adapted for the HogAgent platform, containing 6 skill modules.

## Skill List

| Skill | Version | Description |
|-------|---------|-------------|
| `hedgehog-company-index-data` | 1.12.0 | Query A-share company profiles, daily/minute quotes and financials, domestic/global index quotes and weights, Shenwan industry data, and trading calendars |
| `hedgehog-financial-report-analysis` | 1.3.1 | Financial report interpretation with context-aware anomaly analysis, audit-note checks, cash flow and risk |
| `hog-gateway-tools` | 3.9.20 | Authenticated Gateway MCP CLI: historical data preparation, quant discovery/research/backtests/simulation, Work/Task, Knowledge, Memory, file delivery, watchlists and allowlisted HTTP fallback |
| `hedgehog-macro-industry-data` | 1.8.3 | Query China-US macro data: Shibor, LPR, CPI, PPI, PMI, M0/M1/M2, social financing, US Treasury yields |
| `hedgehog-news-reports` | 1.9.3 | Unified search and analysis across financial news, A-share research reports, and listed company announcements |
| `hedgehog-stock-research` | 2.4.0 | Four workflows: fundamentals, sentiment, technicals, and CIO research (existing-report integration or full research); focused data sub-agents, main-agent analysis and batch calculation, sectional writing |

## Authentication

For `hedgehog-company-index-data`, `hedgehog-macro-industry-data`, and `hedgehog-news-reports`, HogAgent prefers skill-specific keys in `~/.hogagent/skills_config.json`, followed by the shared `hedgehog-ciweiai` key. `CIWEIAI_API_KEY` and `API_KEY` remain cross-Agent fallbacks.

## Directory Structure

Standard structure for each skill module:

```
<skill-name>/
├── SKILL.md        # Skill definition file (Agent instructions & tool descriptions)
├── package.json    # Metadata & dependency declarations
├── references/     # (Optional) Reference documents
└── scripts/        # (Optional) Invocation scripts
```

## License

[GPL-3.0](../LICENSE)

## Gateway HTTP API fallback

`hog-gateway-tools` 3.9.20 uses named MCP commands for normal work. Read its [API category index](hog-gateway-tools/references/gateway-api.md) and only the relevant category/common flow for optional offline preview, direct allowlisted requests without extra confirmation, automatic current-Gateway login authentication (no Skill token configuration) and errors. The method/path allowlist permits functional operations and diagnostics only; LLM/Agent execution, Work/Task writes, scheduling mutations and generic proxies are rejected even after user confirmation. No generic WS fallback is provided.

## Quant research and backtests

Use the existing CLI through the [quant workflow](hog-gateway-tools/references/quant-workflow.md): discover available operations, write JSON arguments, submit via MCP, and inspect the actual run and report. No replacement client script is needed. Financial/information import and analytics have linked references; engine installation and capability enablement are separate user settings.
