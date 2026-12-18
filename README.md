# Auto Site Factory

面向**单一运营者**的多网站自动化研究、构建、审核、发布与运营平台。
输入关键词/市场机会 → 机会评分 → SiteSpec → 受控 Astro 站点 → SEO/GEO/合规审计 →
Preview E2E → 发布门禁 → GitHub PR → Vercel → 记录可追溯的部署与审计。

> 当前交付：**MVP（M0–M5 闭环）**。详细交付证据、已知缺口见 [docs/MVP_REPORT.md](docs/MVP_REPORT.md)。
> SEO 复核卡见 [docs/SEO_AUDIT.md](docs/SEO_AUDIT.md)。
> **双语默认（2026-12-18 第二轮）**：每个生成的站点都是**英文为主**（根路径）+ **自带简体中文版**（`/zh`，9 个中文页）。
> 含语言切换、`hreflang` / `x-default`、双语 sitemap 与本地化的计算器 UI、FAQ、JSON-LD。

## 当前可验证的结果

| 项 | 结果 |
|---|---|
| 端到端 demo（离线、确定性 mock LLM + 合成样例关键词） | `docs/demo-run.json`，SiteSpec 18 页（9 EN + 9 ZH），最终 `release_ready`，发布门禁 `allowed:true` |
| 审计 | 最新 SEO / GEO / compliance 均 `decision=pass`、`score=100` |
| 站点单测 | site-kit 计算逻辑 `19 passed`；根目录 unit `147 passed` |
| 集成测试 | `25 passed`（queue lease、状态机、RLS、全链路 pipeline、metrics/生命周期/同词冲突） |
| 站点 E2E | Playwright 桌面+移动 `24 passed`（12 用例，含中文语言切换、zh 计算器、hreflang、404、TDK、FAQ JSON-LD） |
| 已上线 Demo 站点 | <https://percentage-calculator-three-steel.vercel.app> |
| 已上线 Admin 控制台 | <https://auto-site-factory-admin.vercel.app>（Neon Postgres；浏览器实测登录 → 总览 200；Vercel 机器人校验对 curl 返回 403，真实浏览器可通过） |
| 上线后数据闭环 | `POST /projects/:id/metrics` + `GET /projects/:id/outcome` + Admin `/growth` 页面；无数据显式「未接入」，不造数（单测/集成/本地 API 冒烟已验证） |
| SEO 体检（双语版） | 本地同构建 Playbook：`33 PASS / 7 WARN / 0 FAIL`，86/100；生产浏览器逐页复验 18 URL（9 EN + 9 ZH）均 200、canonical/语言正确（见 SEO 复核卡） |
| CI | GitHub Actions `validate`（lint/typecheck/unit/build）；PR 触发 `e2e` |

> 注意：demo 的关键词指标来自 `tests/fixtures/keywords.csv` 的 **sample-fixture 合成数据**；
> 无 LLM Key 时 `LLM_PROVIDER=mock`，所有 `agent_runs.model_provider` 会如实写 `mock`
> 或 `internal-blueprint`，不会伪装成真实模型输出。

## 快速开始（Node 26）

```bash
nvm use                 # .nvmrc → 26
npm ci
cp .env.example .env.local     # 本机已生成 .env.local（git 忽略）
# 按需设置 ADMIN_EMAIL / ADMIN_PASSWORD / AUTH_SECRET / OPERATOR_*
npm run db:migrate            # 幂等：PGlite 路径由 PGLITE_DATA_DIR 决定
npm run db:seed               # 创建默认 workspace
npm run demo                  # 全新 PGlite + mock LLM：导入→评分→建站→审计→E2E→release_ready
npm run demo:verify           # 对 docs/demo-run.json 做验收断言

npm run dev                   # Admin: http://localhost:3000 （登录页 /login）
npm run worker:dev            # 另开终端：独立 Worker（轮询 jobs）
```

- Admin 登录凭证在 `.env.local` 的 `ADMIN_EMAIL` / `ADMIN_PASSWORD`（本机文件，不在 git）。
- 不配置 `DATABASE_URL` 时使用 PGlite 文件库（默认 `.data/pglite`；本机 demo 用 `.data/demo-pglite`）。
  生产环境设置 `DATABASE_URL` 即可切到 PostgreSQL / Supabase（SQL migration 完全兼容）。
- `npm run demo` 会重置 `.data/demo-pglite` 并写入演示数据；随后 Admin 直接看到该 demo 数据。
- 想连接已有 PostgreSQL 跑同一套 demo：`DEMO_USE_DATABASE_URL=1 npx tsx scripts/demo.ts`
  （需先 `DATABASE_URL=... npm run db:migrate`；会向该库写入数据，勿在生产库随意执行）。

### 常用命令

| 命令 | 作用 |
|---|---|
| `npm run lint` / `npm run typecheck` | ESLint / 全 workspace tsc（含 `astro check`、next typegen） |
| `npm run test:unit` | 147 个单元测试（Vitest） |
| `npm run test:integration` | 25 个集成测试（PGlite / 真 SQL / 全链路） |
| `npm run test:e2e` | 站点 Playwright（desktop + mobile） |
| `npm run build` | Admin Next build + 站点 Astro build |
| `npm run worker:once` | 清一轮队列（可重复） |
| `npm run smoke:admin` | 对运行中的 Admin 做 HTTP/登录/API 冒烟 |
| `npm run demo` / `demo:verify` | 一键闭环演示 / 验收断言 |

## 仓库结构

```text
auto-site-factory/
├── apps/admin/            Next.js 16 控制台 + /api/v1/*（单管理员会话）
├── workers/orchestrator/  独立 Node Worker（lease/heartbeat 轮询）
├── packages/
│   ├── contracts/         Zod 契约 + 评分公式 + Release gate 纯函数
│   ├── shared/            logger/脱敏/SSRF/时间/文本工具
│   ├── db/                Drizzle schema + SQL migrations + queue + 状态机
│   ├── providers/         LLM mock/OpenAI-compatible、CSV/HTTP keyword provider
│   ├── agents/            Prompt registry + 结构化 Agent runner
│   ├── audit/             SEO / GEO / compliance 确定性审计
│   ├── site-kits/         受控 percentage-calculator Astro 模板 + 生成器
│   └── workflow/          建站/审计/预览/发布/回滚 job handlers
├── sites/percentage-calculator/   由生成器产出的真实站点（已部署 Demo）
├── prompts/                       带版本/创建日期的提示词（v1.0.0，immutable）
├── scripts/                       demo、迁移、seed、worker、冒烟
├── tests/{unit,integration,fixtures}
├── docs/                         架构 / 部署 / 安全 / 运维 / MVP 报告 / SEO 复核卡
└── .github/workflows/ci.yml       validate + e2e
```

## 核心机制（与 PRD 对应）

- **状态机**（PRD §2.3）：`packages/db/src/state-machine.ts` 只允许服务端 `transitionProject`；
  每次写 `project_events`。`blocked` 必须带 `blockers[]`，且**不能直接**跳到 `release_ready`；
  `deployed` 必须有成功 production deployment（commit SHA + URL）。
- **队列**（PRD §10）：PostgreSQL `FOR UPDATE SKIP LOCKED` + 90s lease + 20s heartbeat；
  lease 到期自动回收，超过 `max_attempts` 进 `failed`；每项目同类任务最多 1 个 active（部分唯一索引）。
- **双语站点**：SiteSpec 中每个英文页都有对应 `/zh...` 中文页（9+9=18 页）；中文为首版人工撰写，`lang="zh-CN"`、hreflang 互链 x-default、语言切换、本地化 Calculator UI/FAQ/JSON-LD 与双语 sitemap。
- **结构化 Agent**（PRD §7）：系统提示词强制拼接安全前缀；输出必须 Zod 校验（失败重试最多 2 次）；
  每次尝试写 `agent_runs`（provider/model/prompt 版本/input hash/token/成本/耗时/校验结果）。
- **机会评分**（PRD §5）：权重 20/20/25/20/10/5；缺核心数据 → `insufficient_data`；
  hard-reject 风险 → `reject`；服务端 convert 时重新核验，不信任客户端。
- **审计**（PRD §13）：SEO 35+ 项（HTTP/canonical/H1/TDK/sitemap/robots/JSON-LD/8-gram 相似度/404…），
  GEO 内部质量诊断（按 25/25/25/15/10 分组），compliance（运营主体/隐私/数据清单/许可/secret scan…）。
- **发布门禁**（PRD 附录 B）：`canRelease()` 纯函数。任何 high/critical 失败、secret、缺审计、
  未验证 preview、风险不匹配缺人工批准 → 阻断。`POST /projects/:id/release` 会重新跑门禁。
- **上线后闭环**（Phase 2）：`metrics` 指标导入（GSC/analytics/crawler_logs/manual）→ `OutcomeSummary` 上线结果卡（收录/搜索/访问/爬虫/AI 来源）；无数据显示「未接入」；关键词时效窗口 + `freshness`、同关键词冲突 409、关键词语言 ↔ 主语言审计 SEO-026。
- **安全**：日志/错误/输出全链路脱敏；外部 URL SSRF 防护（含 DNS 解析与重定向）；RLS 15 张表
  默认拒绝 + GRANT 审查；唯一 Admin session（HttpOnly HMAC cookie，可选 Supabase HS256 JWT）；
  未授权 API 401；Idempotency-Key（`api_idempotency` 表）；1MB 请求体上限；内存限流。

## API（Base：`/api/v1`）

实现 PRD §9.2 全部端点：`/opportunities/{discover,import,:id/score,:id/convert}`、
`/projects`（列表/详情/页面/审计/部署/事件）、`/projects/:id/{build,audit,preview,release,pause,resume,rollback}`、
`/jobs`（列表/详情/cancel/retry）、`/health`、`/auth/{login,logout,me}`；
以及上线后闭环：`POST/GET /projects/:id/metrics`、`GET /projects/:id/outcome`、`GET /growth`、
`GET /freshness`、`GET /keyword-clusters`。
写请求支持 `Idempotency-Key`；统一错误结构 `{error:{code,message,details,request_id}}`；
cursor 分页；长任务返回 `202 {job_id,status,poll_url}`。

## 环境变量

见 [.env.example](.env.example)。关键点：

- 服务端秘密：`DATABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`LLM_API_KEY`、`GITHUB_TOKEN`、`ADMIN_PASSWORD`、`AUTH_SECRET`、`ADMIN_API_TOKEN`
  —— 绝不加 `NEXT_PUBLIC_`，绝不提交进 git。
- `OPERATOR_NAME` / `OPERATOR_CONTACT_URL`：生成站点的运营主体（缺失时 architect job 明确失败）。
- `ASF_SITE_BASE_URL`：本地 Preview 与 canonical 的基准 URL；部署到 Vercel 时 `astro.config` 自动使用
  `VERCEL_PROJECT_PRODUCTION_URL`。
- `LLM_PROVIDER=mock`（默认）或 OpenAI-compatible（`LLM_BASE_URL` / `LLM_API_KEY` / `LLM_DEFAULT_MODEL`）。

## 已知限制（诚实记录）

- 没有真实 LLM Key / 付费关键词 provider 的联网运行记录：当前只有 `mock` 与经单测验证的
  OpenAI-compatible HTTP 代码，**没有**把它说成"已用真实模型跑通"。
- 没有运行 Supabase 托管实例；migration/RLS 在本地 PGlite 上真实执行并通过测试，
  已在 **Neon PostgreSQL** 上真实执行 migration 并跑通 demo（Vercel 管理后台使用）。
- Vercel Preview / Production 的 Git Integration 自动化（branch → PR → Preview → merge）未在
  Vercel Dashboard 配好；已实现并验证：GitHub 发布 PR 适配器代码（需 `GITHUB_TOKEN` +
  `GITHUB_REPOSITORY`）、本地静态预览冒烟 + Playwright E2E。GitHub 仓库已推送且 CI 通过。
- Cloudflare 自动写 DNS 未实现（PRD 的后续阶段）；域名目前无自定义域。
- Worker 以 Node 进程运行（`npm run worker:dev`）；容器镜像/自托管未部署。
- M6 **部分完成**：上线后指标导入（JSON/CSV）+ 上线结果卡 + 增长看板已做；GSC / Bing / 分析 / 爬虫日志的**自动拉取**连接器与定时采集仍未做（当前由操作者导入真实 CSV；没有就显示未接入）。M7 未开始。
- `page_versions` 表已建，内容编辑 UI 未实现；内容治理以 SiteSpec + 生成器为准。
- 限流为进程内 Map（MVP），多实例间不共享；生产建议放平台 WAF/KV。

详细现状与验收对照：[docs/MVP_REPORT.md](docs/MVP_REPORT.md)。

## 文档

- [docs/MVP_REPORT.md](docs/MVP_REPORT.md) — 里程碑交付、验收对照、测试数据、缺口
- [docs/SEO_AUDIT.md](docs/SEO_AUDIT.md) — 线上站点 SEO 复核卡
- [docs/GROWTH_LOOP.md](docs/GROWTH_LOOP.md) — 上线后真实数据闭环（metrics → outcome → 增长看板）
- [docs/RESEARCH_SITE_HACKATHON_4TH.md](docs/RESEARCH_SITE_HACKATHON_4TH.md) — Hackathon 复盘与能力清单
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — 架构与数据流
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — 本地/生产部署、Vercel、Neon/Supabase、Worker
- [docs/SECURITY.md](docs/SECURITY.md) — 威胁模型、密钥、RLS、SSRF、prompt injection
- [docs/OPERATIONS.md](docs/OPERATIONS.md) — 备份/恢复/迁移回滚/密钥轮换/排障/回滚演练
