---
name: epochal-skill
description: >
  使用 Epochal Time Portal，以给定时间戳为信息截止点检索历史网页并做预测。
  适用于按当时信息预测事件、历史时点研究与预测回测；区分信息截止时间与预测目标时间。
  不用于仅转换时间戳或查询当前行情。
version: 1.0.0
---

# Epochal 时间戳预测

Time Portal 提供历史证据，Agent 负责推断概率；不要将 Agent 的预测说成 Epochal API 返回的预测。

## 输入与时间边界

- 明确预测问题、信息截止点 `as_of`、目标事件/期限及可判定的结果标准。优先复用上下文，只询问真正缺少的输入。
- “给定时间戳”默认指信息截止点；如果用户实际上指目标日期，先补齐截止点。目标期限必须晚于截止点。
- 将带时区的时间转换成 UTC；Unix 时间戳必须明确秒或毫秒。日期只有年月日时，说明采用当日 UTC `23:59:59`；涉及用户本地日期时先按明确时区转换。不要猜测无时区时间或数字单位。
- 整次预测固定一个 `as_of`，不得为获得更多结果而向后移动它。Search/Fetch 要求时间不早于 Unix epoch 且严格早于当前时间；未来日期只能作为预测目标。

## 运行准备

需要 Node.js 18+，无第三方依赖。在 [Epochal 控制台](https://console.epochal.com/) 获取密钥，通过环境变量 `EPOCHAL_API_KEY` 提供；不要把密钥写入命令参数、预测报告或仓库。

以下命令中的 `<skill_path>` 替换为本技能绝对路径。POSIX 使用单引号，PowerShell 可使用双引号；不要依赖当前工作目录。

```bash
node '<skill_path>/scripts/time_portal.mjs' search --as-of '2024-10-06T00:00:00Z' --query 'Nobel chemistry prize candidates 2024' --num_results 5
node '<skill_path>/scripts/time_portal.mjs' fetch --as-of '2024-10-06T00:00:00Z' --url 'https://example.org/article' --max_characters 20000
node '<skill_path>/scripts/time_portal.mjs' search --as-of 1728172800 --timestamp-unit seconds --query 'Nobel chemistry prize candidates 2024'
```

Fetch 示例 URL 是占位示例，实际调用使用 Search 返回的 URL。脚本支持 `--help`。

复杂参数（数组、多行文本等）用文件输入：通过 Agent 文件写入能力创建 UTF-8 JSON，文件名采用唯一的 `tmp-epochal-skill-<id>.json`，不用 `.hedgehog/`；调用结束后删除不再需要的临时参数文件。

```json
{
  "as_of": "2024-10-06T00:00:00Z",
  "query": "Nobel chemistry prize candidates 2024",
  "num_results": 5,
  "domains": ["nobelprize.org"],
  "include_text": true
}
```

```bash
node '<skill_path>/scripts/time_portal.mjs' search --params-file '<workspace>/tmp-epochal-skill-<id>.json'
```

文件包含完整参数，不能与命名参数混用；`timestamp_unit` 对应 `--timestamp-unit`。脚本输出原始 JSON，保留审计元数据，失败时以非零状态退出。脚本不自动重试，不创建 Sandbox。

## 预测流程

1. 将问题拆成可检索的驱动因素和可比历史案例。用固定时间查询支持及反对证据，优先原始公告、数据和研究。
2. 重要 Search 命中继续通过本脚本 Fetch 阅读；普通浏览器、实时搜索或直接 HTTP 打开原始 URL 会引入当前版本，不能作为该次预测的证据。用户给出的材料同样检查是否在截止点前已可获得。
3. 检查响应的 `as_of`；脚本拒绝缺失或不匹配的截止点。Fetch 的 HTTP 200 不代表读取成功：`status: error` 是缺失历史页面。换同一截止点下的来源，不回退实时网页。`truncated: true` 时按需提高字符上限再读。
4. 从当时可得的基准率、驱动因素、反证和情景形成预测。二元事件给主观概率；互斥且完备的多结果概率合计 100%；数值预测注明单位、点估计、区间及区间含义。解释概率调整理由和主要未知，不制造统计置信度。
5. 输出问题与判定标准、截止时间及目标期限、预测、核心依据、反证和不确定性。来源附原始 URL、返回的 `published_at`（可能未知）、`request_id`，Fetch 有 `id` 时一并保留。`published_at` 是发布日期，`as_of` 是查询截止点，两者都不能冒充抓取时间。

没有历史证据时，明确标记证据不足，不伪造调用或引用。401 处理密钥、402 处理额度、400 修正参数；拒绝类错误不重复提交。429 按 `Retry-After` 等待，临时服务错误最多额外重试两次且保持原截止点。

## 回测边界

Time Portal 无法清除模型已学到的事件结果。不得将记忆中的事后结果用作当时证据，也不能承诺“完全无泄漏”。严格评估应选择模型训练截止点之后的事件，或使用训练截止点合适的模型。需要运行环境时间隔离时，另按官方 [Sandbox 文档](https://docs.epochal.com/docs/time-portal/sandbox)配置 `network: "time-portal"`；本脚本仅隔离外部检索。

用户要求回测时，先保存预测及证据，再单独读取实际结果评分；结果不能反向修改原预测。二元概率可计算 Brier 分数 `(p-y)^2`，同时报告样本数；单次命中不能证明模型校准或盈利能力。

## 官方接口依据

按 2026-11-26 官方文档实现。认证头为 `x-api-key`，时间头为 `Accept-Datetime`，POST JSON 到 `https://api.epochal.com/v1/time-portal/search` 或 `/fetch`。不存在本技能声称的独立“预测接口”。

- [Search 参数与响应](https://docs.epochal.com/docs/time-portal/search)：搜索字段、过滤与文本提取。
- [Fetch 参数与响应](https://docs.epochal.com/docs/time-portal/fetch)：本脚本仅使用 `structured` 格式。
- [时间边界](https://docs.epochal.com/docs/time-portal/how-the-instant-works)：时间格式、同一截止点和模型知识限制。
- [错误处理](https://docs.epochal.com/docs/resources/errors)：错误类型、配额与重试。

仅在核对接口变化时读取当前产品文档；这些文档不能充当历史预测的事件证据。
