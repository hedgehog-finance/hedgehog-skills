# 跟随上游升级 a-stock-data

从 [OpenClaw 的 package.json](../openclaw/a-stock-data/package.json) 取上次集成的上游提交，以 OpenClaw 为工作副本移植差异，再同步到 HogAgent 和 Hermes。三个目录都独立分发；本指南只维护在仓库中。

## 1. 固定比较的两个提交

从本仓库根目录运行以下 Bash 命令。它们把上游历史取到临时目录。默认检查 main；如需跟随指定标签，将 `target_ref` 改为对应的 `refs/tags/<tag>`。

```bash
set -euo pipefail
previous=$(node -p 'require("./openclaw/a-stock-data/package.json").upstream.commit')
expected_sha=$(node -p 'require("./openclaw/a-stock-data/package.json").upstream.skillSha256')
repository=$(node -p 'require("./openclaw/a-stock-data/package.json").upstream.repository')
target_ref=refs/heads/main
upstream_dir=$(mktemp -d)
git -C "$upstream_dir" init -q
git -C "$upstream_dir" fetch --no-tags "$repository" "$target_ref"
target=$(git -C "$upstream_dir" rev-parse 'FETCH_HEAD^{commit}')

skill_sha() {
  git -C "$upstream_dir" show "$1:SKILL.md" |
    python3 -c 'import hashlib, sys; print(hashlib.sha256(sys.stdin.buffer.read()).hexdigest())'
}
test "$(skill_sha "$previous")" = "$expected_sha"
printf 'previous=%s\ntarget=%s\ntarget SKILL.md SHA-256=%s\n' "$previous" "$target" "$(skill_sha "$target")"
git -C "$upstream_dir" diff --stat "$previous" "$target"
```

两个提交相同即可结束。若校验基线失败，先核对旧提交及该提交中的原始文件路径。后续从同一个终端使用 `$target`；这样即使 main 再前进，代码、测试和来源记录也对应同一版。

## 2. 按功能移植差异

```bash
git -C "$upstream_dir" log --oneline "$previous..$target"
git -C "$upstream_dir" diff "$previous" "$target" -- SKILL.md tests/ LICENSE
git -C "$upstream_dir" show "$target:SKILL.md" | sed -n '1,/^---$/p'
```

先看完整文件清单，再细读发生变化的端点、公共函数和测试。如果上游把实现移到独立脚本，也对相应路径执行 `git diff`。可用 `rg -n 'def 函数名\(' openclaw/a-stock-data/scripts/a_stock_data` 找到本地对应实现。

| 上游变动 | 本地落点与处理 |
|---|---|
| 端点、分页、字段或数据修复 | 修改 [scripts/a_stock_data](../openclaw/a-stock-data/scripts/a_stock_data/) 中对应主题模块。把必需的导入和辅助函数一起带入，示例调用留在文档；导入模块时不发起请求。 |
| HTTP、代码解析、交易所数据 | 分别检查 `common.py`、`tickers.py`、`indices.py` 及受影响的调用方。保留东财限流、证书校验和来源实际支持的市场。 |
| 参数、数据覆盖或新能力 | 更新对应的[主题参考](../openclaw/a-stock-data/references/)和可运行示例。新增主题才在 `SKILL.md` 增加入口，删除已失效的说明。 |
| 依赖、凭证、授权或许可 | 更新 `requirements.txt` 和三个入口的依赖说明。问财只在调用时取配置；其他来源可免密使用。核对上游 `LICENSE` 和署名。 |
| 回归用例或样本 | 将有意义的用例和样本移到 [tests/a_stock_data](../tests/a_stock_data/)，直接导入实际模块。保留原用例检查的字段、边界条件及失败行为。 |

### 升级时核对两边的字段

| 核对哪一侧 | 以什么为准 |
|---|---|
| `a-stock-data` 公共数据源 | 检查改动端点实际使用的代码、返回字段和单位。腾讯 K 线与通达信盘后包分别核对。[行情实现](../openclaw/a-stock-data/scripts/a_stock_data/quotes.py) |
| `hedgehog-company-index-data` 刺猬接口 | 股票字段和日线、分钟线单位查[股票接口](../openclaw/hedgehog-company-index-data/references/stock-company-api.md)。指数代码与别名查[指数接口](../openclaw/hedgehog-company-index-data/references/index-api.md)。 |

任何一侧有变化，同步更新三份技能入口的[证券代码和行情对照表](../openclaw/a-stock-data/SKILL.md#证券代码)。核对腾讯 `sz000001` 对应刺猬股票 `000001.SZ`，腾讯 `sh000001` 对应刺猬指数 `000001.SH`，确保合并时仍是两条记录。

## 3. 同步分发与版本

- 共享的 Python 实现、主题文档、依赖、许可和来源记录同步至 [HogAgent](../hogagent/a-stock-data/)、[OpenClaw](../openclaw/a-stock-data/) 和 [Hermes](../hermes/a-stock-data/)。若有文件更名或删除，三处一并处理。`optional/` 不分发本技能。
- 分别合并各平台的 `SKILL.md` 和 `scripts/a_stock_data/platform_config.py`。HogAgent 优先读技能配置面板的 `api-key/base-url`；OpenClaw 通过 `primaryEnv` 与技能 `env` 注入；Hermes 使用 `required_environment_variables` 透传密钥并保留 `HERMES_SKILL_DIR` 的调用路径。测试覆盖公开查询、密钥缺失以及各配置来源的优先级。
- 三份 `package.json` 的 `upstream` 记录本次 ref、完整 commit、上游版本、**上游原始** `SKILL.md` 的 SHA-256 和集成日期。三份 `UPSTREAM.md` 放固定提交链接、上游版本及本地改动摘要。上游版本从目标文件的 frontmatter 读取。
- 本地集成版本按当前本地版本递增。一起更新三个 `package.json` 的顶层 `version`、三个 `SKILL.md` 的顶层 `version`、三个平台的 `version.json`、根及三个平台的 README 版本表，以及[版本一致性测试](../tests/skill-version-consistency.test.mjs)中的 `EXPECTED["a-stock-data"]`。

## 4. 验证升级结果

在装有本次依赖的 Python 环境中运行。完整依赖清单见 [requirements.txt](../openclaw/a-stock-data/requirements.txt)，可用 `python3 -m pip install -r openclaw/a-stock-data/requirements.txt` 安装到测试虚拟环境。以下命令在仓库根目录执行。

```bash
python3 -m unittest discover -s tests/a_stock_data
node --test --test-name-pattern='a-stock-data' tests/skill-version-consistency.test.mjs
node --test tests/skill-script-audit.test.mjs
git diff --check
```

离线测试默认跳过真实数据源。若本次改动涉及在线请求，选一个受影响端点核对来源、交易日、字段和单位；记录实际验证范围。最后检查 `git status --short`，确认新增模块、参考文件与测试样本都进入交付范围。
