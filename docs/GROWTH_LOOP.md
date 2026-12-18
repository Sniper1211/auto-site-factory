# 上线后真实数据闭环（Phase 2）

依据 `docs/RESEARCH_SITE_HACKATHON_4TH.md` 的 P0 清单落地。截止 2026-12-19。

## 1. 指标导入

- 端点：`POST /api/v1/projects/:id/metrics`
  - JSON：`{ "format":"json", "rows":[{ "metric_source":"gsc", "metric_name":"search_clicks", "metric_date":"2026-12-18", "value":42, "unit":"clicks", "dimension":{} }] }`
  - CSV：`{ "format":"csv", "csv":"metric_source,metric_name,metric_date,value,unit,dimension\n..." }`
  - CSV 必需列：`metric_source,metric_name,metric_date,value`；可选 `unit`、`dimension`
  - `dimension` 可以写 JSON（`{"bot":"Googlebot"}`）或 `key=value;key2=value2`
- 幂等唯一键：`(project_id, metric_source, metric_name, dimension, metric_date)`；重复导入会 upsert 覆盖 value，不会产生重复行。
- 指标名（统一小写 snake，业务约定；其他自定义名也会保存）：
  - `indexed_urls`：已收录 URL 数
  - `search_clicks` / `search_impressions`：GSC 点击 / 曝光
  - `visits`：分析工具访问
  - `ai_referral_visits`：来自 AI 来源的访问
  - `crawler_hits` + `dimension.bot`：爬虫命中（Googlebot / Bingbot / OAI-SearchBot / GPTBot …）
  - `conversions`：可选
- 来源一律由操作者声明：`gsc`、`analytics`、`crawler_logs`、`manual`。**没有数据就显示「未接入」；绝不自动补 0 或编造。**

其他只读端点：

| 端点 | 返回 |
|---|---|
| `GET /api/v1/projects/:id/metrics?source=` | 最近 500 条指标 |
| `GET /api/v1/projects/:id/outcome` | 该项目上线结果汇总（OutcomeSummary） |
| `GET /api/v1/growth` | 所有项目的 outcome 列表 |
| `GET /api/v1/freshness` | 带时间窗的关键词及其状态（upcoming/active/expiring/expired） |
| `GET /api/v1/keyword-clusters` | 按 primary_keyword 分组的项目 |

## 2. 上线结果卡（OutcomeSummary）

`packages/workflow/src/metrics.ts::computeOutcome` 纯函数（单测覆盖），API 与 Admin 共用。

字段：`hasData`、`latestMetricDate`、`sources`、`index.indexedUrls`、`search.clicks/impressions/ctr`、
`traffic.visits/aiReferrals`、`crawlers.totalHits/bots[]`、`signals{...}`、`freshness`、`warnings`。

- 没有任何指标 → `hasData:false` + `NO_METRICS` 警告，所有数值显示“未接入”，不是 0 成功。
- 缺搜索/爬虫/收录数据时分别给 `NO_SEARCH_DATA` / `NO_CRAWLER_DATA` / `NO_INDEX_DATA`（只提示，不阻断）。
- 页面：Admin 新增 **增长** 页（`/growth`）：全站汇总卡、时效窗口、每个项目的上线结果卡、
  手工指标 CSV 导入面板、同关键词项目列表。
- 项目详情页也嵌入「上线结果（Live Outcome）」卡。
- 指标导入有意做成“操作者填真实数据”；后续自动连接 GSC / 分析 / 日志仍属未完成项（见 §6）。

## 3. 生命周期 / 时效窗口

关键词 CSV 新增可选列（`parseKeywordCsv`、`importKeywords`、Drizzle schema 与 migration 0003）：

```
window_start, window_expire_at, seasonality, event_name, keyword_cluster, originality_notes
```

- 已存到 `keywords` 表；`computeFreshness()` 得出状态：
  - `unknown`（无时间窗）/ `upcoming` / `active` / `expiring`（≤7 天）/ `expired`
- `GET /api/v1/freshness` 只列出有时间窗的关键词；Growth 页显示状态与剩余天数。
- outcome 的 warnings 会带 `WINDOW_EXPIRED` / `WINDOW_EXPIRING`（仅提示，不自动下架）。
- migration：`packages/db/migrations/0003_lifecycle_metrics.sql`（全部 nullable、可重复执行）。

## 4. 同关键词冲突闸门

`convertOpportunityToProject()`：
- 转化前查找同 workspace 中 `primary_keyword` 相同且未 archived 的项目；
- 若存在且请求体没有显式 `allow_duplicate_keyword:true` → **409 DUPLICATE_KEYWORD**，details 给出已有项目。
- 这是为了避免 39 个 headbop 那类同词克隆；如确实要做同词对照，显式放行。
- 项目 brief 记录 `keyword_cluster`（来自关键词的 `keyword_cluster`，否则为 normalized keyword）。

## 5. 关键词语言 ↔ 页面主语言（SEO-026）

`runAuditsForProject` 会读取 `project.brief.keyword_id` 对应 keyword 的 `locale`，传给 `runSeoAudit({keywordLocale})`。
新审计 `SEO-026`（high）：`keyword locale` 的基础语言必须等于 `spec.primaryLocale` 的基础语言。
en-US 关键词 + 英文主站 + `/zh` 中文附页 → pass；若想主站中文配英文词 → block。
（这也自动防止“Voyage Log 中文页配英文词，需求分 40”的问题。）

## 6. 语言切换按钮样式（模板级）

- 旧样式：一个带边框的胶囊按钮，和导航的字重/节奏不一致。
- 新样式：导航末尾的轻量 **EN / 中文** 文本切换（当前语言加粗、另一语言为链接），
  用一条细分隔线与导航分隔；移动端自动去掉分隔线；无 `border-radius` 胶囊、无突兀底色。
- 分类 `a.lang-switch` 仍保留在跨语言链接上（E2E 与 hreflang 测试依赖不变）。
- 截图证据：`docs/evidence/lang-toggle-en.png`、`docs/evidence/lang-toggle-zh.png`（生产站 1280px 头部裁切）。
- 修改位于 `packages/site-kits/templates/percentage-calculator/src/components/SiteHeader.astro` 与
  `src/styles/global.css`，由生成器写进每个站点 → 属于整个建站系统，而不是手改某一个站。

## 7. 测试与验证

- 单测：`tests/unit/metrics.test.ts`（freshness 5 种状态、无数据不造数、聚合、CSV 解析/报错）、
  `tests/unit/csv.test.ts` 新增生命周期字段解析。**unit 147 passed**。
- 集成：`tests/integration/growth-metrics.test.ts`：
  - 指标 CSV → 幂等 upsert → outcome 聚合；无数据项目 `hasData:false`；
  - 生命周期字段入库；
  - 同关键词第二次转换 409 `DUPLICATE_KEYWORD`，显式放行后成功。
  - 其余既有测试（queue/state machine/RLS/pipeline）保持通过。**integration 25 passed**。
- 本地 API 冒烟（真实 Next server）：health→login→`GET outcome`（hasData=false）→POST 7 行 metrics
  （201）→ outcome 显示 clicks/impressions/ctr、indexed、visits、ai referral、crawler 75 → `/growth` 200。
  随后重跑 demo 清掉冒烟指标，恢复干净 demo 库。
- E2E：模板语言切换语义不变，24 passed（demo 的 preview job 已验证）。
- Admin build：新增 `/growth` 路由、`/api/v1` 路由与页面通过 `next build`、类型检查、ESLint。

## 8. 还没做（接在下一轮）

1. GSC / Bing / 分析 / Vercel·Cloudflare 日志的**自动拉取**（OAuth/账号、配额、缓存、限流）——现在先用 CSV 手工导入。
2. 定时 `collect_metrics` job、周报、email/通知。
3. 同词项目的并排评分（cluster compare）和自动 A/B。
4. `design` audit（首屏/完成度截图 rubric）与 blueprint 扩容（generator / simulator / quiz）。
5. 分享回流 / OG 图 / 原创性风险信号（研究笔记 P1）。
6. 后端把 `metrics` 接成 opportunity 评分反馈（目前只读，不改机会决定）。

## 9. CSV 例子

指标：

```csv
metric_source,metric_name,metric_date,value,unit,dimension
gsc,search_clicks,2026-12-18,42,clicks,
gsc,search_impressions,2026-12-18,1200,impressions,
gsc,indexed_urls,2026-12-18,18,urls,
analytics,visits,2026-12-18,95,visits,
analytics,ai_referral_visits,2026-12-18,3,visits,
crawler_logs,crawler_hits,2026-12-18,120,hits,"{""bot"":""Googlebot""}"
```

带时间窗的关键词 CSV 可加列：

```csv
keyword,locale,country,intent,volume,cpc,difficulty,window_start,window_expire_at,seasonality,event_name,keyword_cluster
new year bingo ideas,en-US,US,informational,1300,0.3,11.1,2026-12-20,2027-01-15,new-year,New Year 2027,new-year-bingo
```
