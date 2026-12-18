# 架构

## 总览

```text
浏览器（单管理员）
   │ HttpOnly signed session cookie / Bearer ADMIN_API_TOKEN / optional Supabase HS256 JWT
   ▼
apps/admin  Next.js 16 App Router (page server components + /api/v1/[...route])
   │ 仅服务器端 database handle（DATABASE_URL PostgreSQL / 本地 PGlite）
   ▼
PostgreSQL（Supabase 兼容 SQL；本地 PGlite；已实测 Neon）
   ├─ projects / pages / audits / deployments / project_events / agent_runs …
   ├─ jobs（FOR UPDATE SKIP LOCKED + lease + heartbeat + partial unique active singleton）
   └─ api_idempotency / page_versions
   ▲
workers/orchestrator  独立 Node 进程，tsx main.ts（轮询 + heartbeat 20s + lease 90s）
   └─ @asf/workflow job handlers
        ├─ discover/score → @asf/agents（LLMProvider mock / OpenAI-compatible）+ prompt registry
        ├─ architect → SiteSpec（mock 用受控 blueprint；真实 provider 走 Site Architect prompt）
        ├─ build → @asf/site-kits 生成 sites/<slug> → npm test → astro build
        ├─ audit → @asf/audit SEO / GEO / compliance（真实 dist HTML + HTTP probe）
        ├─ preview → local static server → probe → Playwright E2E
        └─ release → 重新跑 canRelease() → 创建 GitHub PR（不自动 merge）
   ▼
GitHub 仓库 → Actions CI；Vercel（站点 / Admin）；Cloudflare DNS（后续阶段）
```

## 包依赖（单向）

- `shared`：无内部依赖。日志脱敏、SSRF、时间（Asia/Taipei 展示）、文本、repo root。
- `contracts`：依赖 zod。所有 Agent/API/Job/Config 的 Zod schema，Opportunity 权重与决策、Gate 纯函数。
- `db`：contracts + shared + drizzle-orm + pg + pglite。schema、migrations、queue、state machine。
- `providers`：contracts + shared。LLM adapter（mock / OpenAI-compatible）、CSV/HTTP keyword provider。
- `site-kits`：contracts + shared。受控 `percentage-calculator` SiteSpec blueprint、内容、模板与生成器。
- `agents`：contracts + db + providers + shared + site-kits。Prompt registry + 结构化 runner + 三类 Agent。
- `audit`：contracts + shared + cheerio。SEO/GEO/compliance 确定性审计 + gate wrapper。
- `workflow`：全部上层。handlers（discover/score/architect/build/audit/preview/release/rollback）、GitHub PR adapter、worker loop。
- `apps/admin` → workflow（只调用 service / gate；不直接跑 job）。
- `workers/orchestrator` → workflow。
- `sites/percentage-calculator` → 独立 Astro 站点，不依赖管理后台代码或任何 secret。

## 状态机（PRD §2.3）

`draft → researching → scored → shortlisted → spec_ready → generating → auditing → preview_ready → release_ready → deployed → monitoring → maintenance`
异常：`blocked | failed | paused | archived`。

- 唯一入口 `transitionProject()`（`packages/db/src/state-machine.ts`）在事务内 `SELECT ... FOR UPDATE`、
  校验 `ALLOWED_TRANSITIONS`、写 `projects.status` + `project_events`（from/to/actor/job/message/metadata）。
- `auditing → blocked`：必须传非空 `blockers[]`，写入 `projects.brief.blockers`；离开 blocked 清空。
- `blocked` **没有**到 `release_ready` 的边（只能 `auditing` 或 `generating` 重跑）。
- `→ deployed` 要求存在 `environment=production, status=ready, commit_sha, deployment_url` 的 deployment，
  成功后写 `projects.production_url`。
- `→ paused` 记录 `brief.paused_from`；`paused` 不允许创建新的 build/preview/release job（API 与 worker 双重检查）。
- 客户端 API 从不接受 status 字段。

## 队列（PRD §10）

- `jobs` 表 + `enqueueJob`（`ON CONFLICT DO NOTHING`：幂等 key + 活动单例索引）；`claimJob` 使用
  `FOR UPDATE SKIP LOCKED` CTE，一次性 `UPDATE ... RETURNING`，lease 90 秒，attempts+1。
- Worker：`reapExpiredJobs()` 将过期 `running` 退回 `retry_wait`（attempts 已满则 failed + LEASE_EXPIRED）；
  运行中每 20 秒 `heartbeatJob` 续租；`completeJob` / `failJob` 都校验 `locked_by` 所有权。
- 重试：网络/未知错误重试最多 3 次（指数退避 + jitter，尊重 Retry-After）；`WorkflowError` 4xx 与
  `AgentRunError` 视为不可重试；cancel/retry 手工端点。
- 同一项目 `build|audit|preview|release` 同一时刻最多一个 active job：`jobs_active_singleton_uq` 部分唯一索引。
- Job 拓扑：`build_project` 成功入队 `preview_project`（幂等键 `preview:<projectId>:<jobId>`）；
  `audit_project` 是人工重审入口；`release_project` 只创建 PR，不合并。

## 机会研究

- 导入：CSV/JSON → `parseKeywordCsv`（RFC4180、列别名、严格数字、缺失保留 null）→ `importKeywords`
  （规范化去重；provider / provider_record_id / metrics_as_of 全留痕）。
- 发现：`discover_keywords` job → Keyword Research Agent → `keywords`。
- 评分：`score_opportunity` job → Opportunity Scoring Agent（mock 是公开文档的确定性 rubric，仅使用已有指标）。
  权重 `Demand .20 / CompetitionEase .20 / Monetization .25 / Differentiation .20 / GEOPotential .10 / CostEfficiency .05`；
  `score>=70` 且 `missing_data=[]` → shortlist，55–70 → hold，<55 → reject，缺核心数据 → insufficient_data；
  hard-reject flags 覆盖高分。`OpportunityScoreOutputSchema.superRefine` 校验 score 与子分一致、decision 与门槛一致。
- 转换：`convertOpportunityToProject` 重新检查 decision/missing_data/已转换/slug 冲突，写 project + event + 排队 architect。

## 建站与审计

- `handleArchitectProject`：调用 Site Architect Agent → `SiteSpecSchema.parse` → 写 brief.spec → `spec_ready`。
  mock 模式下用受控 blueprint（site-kit），agent_runs 记为 `internal-blueprint`。
- `handleBuildProject`：generator 只写 `sites/<slug>`（要求非生成目录拒绝覆盖；slug 校验）；
  `npm run test` → `astro build`（SITE_URL=ctx.siteBaseUrl）→ 写 brief.build → generating→auditing →
  `runAuditsForProject` → 有 blocker 则 blocked；否则 preview_ready 并排队 preview。
- 审计数据源：读取真实 `dist/**/*.html`（cheerio）+ 用临时 local static server（随机端口）做 HTTP probe
  （所有页面 200、sitemap/robots 200、随机路径真 404 + noindex）。
  - SEO：HTTP 状态、TDK 长度/唯一、H1 唯一、canonical 自指绝对、robots meta、sitemap 集合、内部链接可达/死链、
    JSON-LD 语法+类型、图片 alt、viewport、8-gram Jaccard≤0.30、需求页≥500 词、404、robots 策略、
    llms.txt、OG、lang、段落。
  - GEO：直接回答/结构、证据链（fact claim→evidence id→正文 URL）、原创工具（form 数/input 数）、
    主体联系方式、日期、OAI-SearchBot/GPTBot 独立策略、无「保证 AI 引用」、FAQPage 数==可见 FAQ 数、无虚假评分。
    分项权重 25/25/25/15/10，分数是内部质量诊断（不是排名）。
  - Compliance：operator、隐私政策、terms/contact、dataInventory 与外部脚本一致、许可/外链图片、
    虚构社会证明、secret 扫描（dist+源码+env 值）、风险级别、变现披露、claim-evidence 覆盖、
    政策实质内容、第三方字体、高风险关键词。
  - 审计结果写 `audits`（type/decision/score/report JSON/ruleset_version）、同步 `pages` 的 TDK/质量分/audit_status。
- `handlePreviewProject`：local static server → 页面/sitemap/robots/404 检查 → `npx playwright test`
  （desktop + mobile 9×2 用例）→ 写 `brief.e2e` + `deployments`（provider=local-static，environment=preview，
  commitSha=git HEAD 或 content hash，auditId=最新 seo audit）→ preview_ready→release_ready。
- `evaluateProjectReleaseGate`（PRD 附录 B）：从 DB 读取最新三项审计、brief.build.success、brief.e2e.passed、
  secretsScan findings（compliance metrics）、preview deployment、risk profile、humanApproval → `canRelease`。
  `POST /projects/:id/release` 再跑一次；不通过返回 409 GATE_BLOCKED（details=blockers）。
- `handleReleaseProject`：重跑 gate → 若绿，`openReleasePullRequest()` 通过 GitHub Git Data API
  在 `asf/release/<slug>-<jobid>` 分支提交 `sites/<slug>` 全部文件并创建 PR（不合并）。
- `handleRollbackProject`：从历史 `production + ready` deployment 找目标 commit/sha，插入一条新的
  deployment 记录（append-only）并恢复 `projects.production_url` + `deployment.rolled_back` 事件。
- `handleAuditProject`：复审，通过后回 preview_ready 并重新排队 preview。

## 安全与隔离

- 站点目录隔离：生成器只写 `repoRoot/sites/<slug>`；拒绝覆盖无 `.asf-generated.json` 的目录。
- Builder 不执行 LLM 生成的任意 shell：MVP 站点由受控模板生成；需要执行的命令是固定的
  `npm run test`, `npm run build`, `npx playwright test`。CLI 参数不来自模型。
- 所有外部内容为不可信数据：系统提示词明确；JSON schema 严格校验后才落库；`output_valid=false` 不入流程。
- LLM API key 仅在 worker 环境读取（factory），不进 admin bundle、不进 prompt、日志全部脱敏。
- Auth：ADMIN_EMAIL/PASSWORD（常量时间比较）→ HMAC-SHA256 签名 session（HttpOnly, SameSite=Lax,
  7 天, 生产 Secure）。API Bearer：ADMIN_API_TOKEN 或可选 SUPABASE_JWT_SECRET HS256（role=admin）。
- RLS：15 张 public 业务表 `ENABLE ROW LEVEL SECURITY`，无 policy（default deny）；
  `REVOKE ALL ... FROM anon, authenticated`；默认权限 revoke；`GRANT ALL ... TO service_role`;
  所有权连接/服务端连接访问。测试见 `tests/integration/rls.test.ts`（含实际 `SET ROLE anon` 拒绝）。
- RLS 假设 Supabase 的 `service_role` 具备 BYPASSRLS（Supabase 默认）；本地/Neon 使用 owner 连接。
- SSRF：拒绝 localhost/私网/链路本地/云 metadata/非 HTTP(S)/非标准端口/URL 凭据；DNS 解析全部检查；
  safeFetch 手动跟随重定向并每跳复验；响应体上限 2MB。
