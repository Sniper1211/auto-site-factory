# Auto Site Factory — MVP 交付报告

基准：`Auto_Site_Factory_Technical_PRD.md` v1.0.0（2026-12-18）。交付范围：M0–M5 闭环。
生成时间：2026-12-18（Asia/Shanghai）。

## 1. 一句话结果

关键词 CSV → 机会评分 75.60 → shortlist → 转项目 → SiteSpec（18 页：英文 9 + 中文 9）→ 生成受控 Astro 站点 →
19 个计算器单测 + Astro build → SEO/GEO/compliance 审计均 100 分 → Preview HTTP 冒烟 +
Playwright desktop/mobile 24 用例 → `release_ready` → 发布门禁 `allowed:true`。
**双语是默认能力**：英文为主（根路径），中文在 `/zh`；hreflang/x-default、语言切换、双语 sitemap/FAQ/JSON-LD。
站点已真实部署到 Vercel：<https://percentage-calculator-three-steel.vercel.app>；
Admin 已上线：<https://auto-site-factory-admin.vercel.app>（Neon Postgres，浏览器实测登录与 API 200）；
SEO Playbook（本地同构建）33 PASS / 7 WARN / **0 FAIL**，86/100；生产版本用真实浏览器逐页验证 18 个 URL 均 200 且 canonical/h1/lang 正确（见 `docs/SEO_AUDIT.md`）。

## 2. 里程碑完成情况

| 里程碑 | 状态 | 证据 |
|---|---|---|
| M0 工程底座 | ✅ | monorepo（npm workspaces，TS strict，ESLint，Vitest，CI）；`npm ci` / lint / typecheck / build / tests 全绿；Node 26.15.1（`.nvmrc` 26） |
| M1 数据库与控制台 | ✅ | 15 张业务表 + `schema_migrations`；Drizzle schema；SQL migration 0001/0002 + down；RLS/GRANT 测试 5 项；Next.js Admin（总览/机会/项目/内容/SEO/自动化）9 个路由、登录、API 全端点 |
| M2 任务队列与 Agent Runtime | ✅ | `FOR UPDATE SKIP LOCKED` claim；90s lease、20s heartbeat、reclaim、retry/backoff、cancel/retry；`agent_runs` 逐次留痕；Zod 结构化校验 + 最多 2 次重试；prompt registry（8 个 v1.0.0 + sha256）；mock / OpenAI-compatible provider |
| M3 机会研究与项目架构 | ✅ | CSV 导入（去重、严格数值、provider/metrics_as_of）；mock rubric 评分子分加权；缺数据 insufficient_data；risk flag；Site Architect → SiteSpec；demo 6 词 → shortlist×4 / hold×1 / insufficient_data×1 |
| M4 自动建站 | ✅ | 受控 `percentage-calculator` kit：**双语 18 页**（EN 9 + `/zh` ZH 9，home/tool/2 guides/about/contact/privacy/terms/changelog）+ 404 + sitemap/robots/llms.txt；三模式真实计算器（中英文 UI）；19 单测；24 E2E；生成器只写 sites/<slug> |
| M5 审核与发布 | ✅（部分） | SEO/GEO/compliance 三审计真实运行；blocker 阻断 + 重审路径；release gate 纯函数 + DB 评估；build→audit→preview→E2E→ready 闭环；GitHub PR adapter；rollback handler；pause/resume；审计/部署/事件可追溯。**未做**：Vercel Git Integration 预览自动化和真实生产回滚演练（见 §5） |
| M6 运营监控 | 🟡 部分 | 上线后指标导入 + 结果卡 + 增长看板已做；自动拉取连接器/定时采集未做 |
| M7 多站点规模化 | ⏳ 未开始 | 全部设计预留 workspace_id；无自动 DNS/Vercel project 创建/计费 |

## 3. 实际验收数据

### 3.1 Demo（`npm run demo`）

- `docs/demo-run.json`：`project.status = release_ready`，`gate.allowed = true`，
  `gate.blockers = []`；`audits.{seo,geo,compliance}.decision = pass`、`score = 100.00`。
- 6 个样例词的 decision：75.60 shortlist / 74.60 shortlist / 72.45 shortlist / 70.40 shortlist /
  70.15 hold（mortgage → needs_review 风险标志）/ 27.70 insufficient_data（unit converter 缺指标）。
- Jobs：score×6 → architect → build → preview，全部 `succeeded`；无 failed。
- Agent runs：6× opportunity-scoring（provider=mock）+ 1× site-architect（provider=internal-blueprint）；
  全部 `output_valid=true`。
- 估算 LLM 成本：$0（mock provider，非真实调用）。

### 3.2 测试

| 套件 | 结果 |
|---|---|
| `npm run test:unit` | 11 files / **147 passed**：
  opportunity 权重/门槛/硬拒绝、状态机、shared（脱敏/SSRF/URL/时间）、CSV、audit gate/robots、
  contracts + prompt registry、providers（mock + HTTP retry）、site-kit、site calc 19 tests |
| `npm run test:integration` | 5 files / **25 passed**：队列 lease/heartbeat/reclaim/attempts/backoff/idempotency/
  active-singleton；状态机 DB 不变式；RLS 15 表 + GRANT + SET ROLE 拒绝 + workspace 隔离；
  全链路 pipeline (CSV→release_ready) + compliance block gate 翻红 |
| `npm run test:e2e`（站点） | Playwright 桌面 + Pixel 7：**24 passed**（12 用例），覆盖三计算器、
  边界错误（除 0）、空值校验、404+noindex、footer 链接、canonical/TDK/FAQ JSON-LD，
  以及中文语言切换/`lang=zh-CN`/hreflang/中文计算器结果 |
| `npm run lint` / `typecheck` | 通过（ESLint 0 problems；tsc 含 admin 与 `astro check` 0 errors） |
| `npm run build` | Next 16 build 成功（所有动态路由 ƒ）；Astro build 10 pages 成功 |
| GitHub Actions CI | validate（lint/typecheck/unit/build）成功；PR 时 e2e job（integration + site E2E） |

### 3.3 线上 SEO 体检（Playbook `seo_audit.py`）

- 双语版（18 页）本地同构建 Playbook：**33 PASS / 7 WARN / 0 FAIL，86/100**。
  WARN 是 localhost 无法验证的 http→https/www→apex/大小写/尾斜杠/HSTS/nosniff + 6 个非需求页 thin。
- 生产（重新部署后）用 Playwright 逐页打开 sitemap 的 18 个 URL：18×200、18×1 个 H1、canonical 自指一致、
  9 页 `lang="zh-CN"` / 9 页 `lang="en"`；sitemap 18 loc 带 en×18 + zh-CN×18 hreflang。
  （生产对 curl 触发 Vercel Security Checkpoint 403，因此全量 Playbook 用本地同构建；浏览器 200 已验证。）
- 词数：EN 523/724/519/531、ZH 796/1099/746/750；中文 desc 74–90（CJK 60–110 区间），英文 137–154（120–160）；
  18 title 唯一；hreflang/x-default 通过；JSON-LD 合法（中文工具页 FAQPage inLanguage zh-CN）。
- 详见 `docs/SEO_AUDIT.md`（固定格式复核卡）。

## 3.4 第二轮：所有生成站英文为主 + 自带中文（用户反馈后加的默认能力）

- `percentage-calculator` blueprint 默认 `primaryLocale='en'`, `supportedLocales=['en','zh-CN']`；
  每页都有一条 `locale='zh-CN'` 的 PageSpec，中文 slug 为 `/zh` 前缀（共 9 条）。
- 中文为人工撰写（不是机器占位）：9 页正文/标题/meta/H1 + 4 条中文 FAQ + 中文计算器标签/错误/结果文案；
  中文页内链全部指向中文页，不把读者送回英文。
- 模板：语言切换按钮（`hreflang` + `lang`）、每页 `<link rel=alternate hreflang=en/zh-CN/x-default>`、
  sitemap 带 `<xhtml:link ... hreflang>` 互链、`html lang` 按页面、JSON-LD `inLanguage` 按页面。
- 审计同步支持：CJK description 60–110、CJK shingle 分词、按页面 locale 校验 lang、hreflang 检查 SEO-025；
  GEO 对中英文 About/Contact 都检查 operator/contactUrl；compliance 对两者隐私/条款/联系页检查。
- 全链路 demo 重新跑通：18 页、3 审计 100、E2E 24 passed、`release_ready`、gate allowed。
- 线上站点已重新部署双语版并逐页验证；管理后台所用的 Neon 数据库也已重置并重跑双语版 demo（18 页页面清单）。

## 3.5 第三轮：上线后真实数据闭环（Research P0）

- `POST /api/v1/projects/:id/metrics`：JSON/CSV 指标导入（`metric_source, metric_name, metric_date, value, unit, dimension`），
  唯一键 upsert；无数据不造数。
- `computeProjectOutcome`：indexed URLs / search clicks·impressions·CTR / visits / AI referral visits / crawler hits per bot /
  signals / warnings；`GET /projects/:id/outcome`、`GET /growth`、`GET /freshness`、`GET /keyword-clusters`。
- Admin 新增 **增长** 页（`/growth`）：汇总卡、时效窗口、项目上线结果卡、手工指标 CSV 导入、同关键词项目；
  项目详情页嵌入 Live Outcome 卡。
- 关键词生命周期：`window_start / window_expire_at / seasonality / event_name / keyword_cluster / originality_notes`
  （migration 0003，optional）；`computeFreshness` 五态；过期/临期 warning。
- 同关键词闸门：第二次 convert 同 `primary_keyword` 默认 409 `DUPLICATE_KEYWORD`；显式 `allow_duplicate_keyword:true` 才放行；
  brief 写 `keyword_cluster`。
- 新审计 **SEO-026**：关键词 locale 基础语言 == `spec.primaryLocale` 基础语言（英文词+中文主站会阻断）。
- 语言切换按钮：导航末尾的轻量 **EN / 中文** 文本切换（当前语言加粗、无胶囊/边框），模板级修改；
  E2E/hreflang 选择器保持兼容。
- 测试：unit **147**、integration **25**（新增 metrics/freshness/生命周期/同词冲突），E2E **24**，admin build 通过。

## 4. PRD §19.1 Definition of Done 对照

| # | 条目 | 状态 | 备注 |
|---|---|---|---|
| 1 | Monorepo 干净环境安装启动 | ✅ | npm ci / scripts；Node 26；CI |
| 2 | migration 可重复 + 回滚说明 | ✅ | checksum 表 + down.sql + OPERATIONS |
| 3 | 所有业务表 RLS + 权限测试 | ✅ | 15 表 + 5 tests（PGlite 真 SQL） |
| 4 | 管理员登录；未授权 401/403 | ✅ | localStorage-free signed HttpOnly cookie；smoke 实测 401 |
| 5 | CSV 导入、重复去重 | ✅ | demo 6 导入 / 0 skip；单测覆盖 |
| 6 | 评分权重、缺数据、风险 | ✅ | 147 单测中 opportunity/score 15 项 |
| 7 | 70+ 且完整才可转项目 | ✅ | schema superRefine + convert 服务端复核 |
| 8 | 生成有效 SiteSpec | ✅ | Zod parse；9 pages；claims/evidences |
| 9 | Astro 模板：首页 + 真实工具 | ✅ | 三模式计算器上线 |
| 10 | 工具单测 + 移动 E2E | ✅ | 19 unit / 24 E2E（含双语用例） |
| 11 | 内容可记录事实主张与来源 | ✅ | claims + evidences 表同步；页面 evidenceIds |
| 12 | 三种审计结构化报告 | ✅ | audits.report JSONB + decision/score/ruleset |
| 13 | high/critical blocker 阻止 release | ✅ | gate 单测 + pipeline 篡改 audit 后 gate 翻红 |
| 14 | Builder 不能改 CI/部署/secrets | ✅ | 受控模板生成器，无 LLM 生成代码/命令；仅写 sites/<slug> |
| 15 | PR 自动 CI；Preview 可访问 | ⚠️ 部分 | CI 已跑（push + PR workflow）；GitHub PR adapter 已实现；**未**在真实 PR 上完成 Preview 流程 |
| 16 | 合并 main 触发生产部署 | ⚠️ 未验证 | 未连接 Vercel Git Integration；站点已用 CLI 真部署 |
| 17 | 部署记录 commit SHA + provider ID | ⚠️ 部分 | local-static preview 记录有 commitSha（git HEAD / content hash）；Vercel CLI 部署未写入 deployments 表（无 provider id） |
| 18 | robots/sitemap/canonical 按策略并被检查 | ✅ | 按 robots_policy 生成；SEO 审计 100 分 |
| 19 | 可暂停、失败可重试、生产可回滚 | ⚠️ 部分 | pause/resume/retry 单测+API；rollback handler/pipeline 设计完成但**未做真实生产回滚演练** |
| 20 | Job/AgentRun/Audit/Deployment 可追溯 | ✅ | 每张表都有 project/job 关联；admin 自动化页 |
| 21 | 部署/备份/密钥轮换/排障文档 | ✅ | DEPLOYMENT / SECURITY / OPERATIONS |

## 5. 已知缺口与下一步

1. **真实 LLM**：无 key，仅 mock 与 HTTP adapter 单测；未验证真实模型输出质量与成本。配置
   `LLM_PROVIDER/LLM_API_KEY/LLM_DEFAULT_MODEL` 后，keyword-research / opportunity-scoring / site-architect
   会走真实 prompt；仍需一次人工检查运行。
2. **付费关键词数据**：`HttpKeywordProvider` 为通用契约，未与特定供应商联调；没有 API key。
3. **Vercel Git Integration**：需要在 Vercel Dashboard 把 `percentage-calculator` 与 GitHub 仓库连接，
   Root Directory=`sites/percentage-calculator`、Production Branch=`main`；之后 `release` PR → Preview。
   当前站点通过 CLI 手动部署；每次重新生成会清掉 `.vercel` 链接目录（gitignore），需重 link。
4. **Admin 线上部署**：✅ 已上线 https://auto-site-factory-admin.vercel.app 。已修复 Vercel 构建的 3 个问题：
   Tailwind deps → 加 admin dependencies；TypeScript/@types → 加 admin dependencies；monorepo rootDirectory →
   设为 apps/admin 并从仓库根 deploy。真实浏览器登录 + 总览 + API 200 已验。
5. **Cloudflare DNS 自动写记录**、**M6 指标连接器**、**M7 多站点自动项目** 未实现。
6. 每站独立的 Vercel 项目自动化创建未实现；当前一个 demo 站。
7. Worker 容器化就绪度：仅 Node 进程启动；无 Dockerfile/健康探针（可补）。
8. 依赖漏洞扫描（npm audit / Dependabot）与安全 SAST 未接；PR 审查由人。
9. 内容编辑 UI / page_versions 版本 API 未接（表已建）。
10. Admin rate limiter 为进程内；没有公网 WAF 策略。
11. `metrics` 仅有 schema，GSC/Bing/AI 抽样监测未实现。
12. 网站 E2E 依赖 `npx playwright install chromium`，CI 已装；本地需手动一次。

## 6. 安全与合规声明

- 审计是工程控制，不是法律意见；不承诺搜索排名、收录或 AI 引用。
- 关键词测试数据是合成 fixture（provider=sample-fixture），不能用于市场决策。
- 产生的站点所有关键主张带 evidence（Math is Fun / Wikipedia，2026-12-18 访问并 curl 200 验证）；
  无外部脚本、无 Cookie、无广告、无表单收集；隐私页披露 Vercel 托管日志。
- Secret 不进入 repo；.env.local 未提交；Vercel 生产 env 通过 CLI 加密存储（Secret 类型）。
- RLS/默认拒绝已测试；Admin API 未授权 401 已实测。

> CI e2e 演练 PR：用于验证 pull_request 触发的 e2e job（integration + Playwright）。
