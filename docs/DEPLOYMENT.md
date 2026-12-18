# 部署

## 0. 当前实际部署状态（2026-12-18）

| 组件 | 状态 | 地址 |
|---|---|---|
| Demo 站点（Vercel，root = sites/percentage-calculator） | ✅ 已上线 | https://percentage-calculator-three-steel.vercel.app |
| Admin（Vercel，root = apps/admin） | ✅ 已上线；Neon Postgres + 环境变量；Playwright 真实浏览器登录 → 总览 → `/api/v1/projects` 200 已验 | https://auto-site-factory-admin.vercel.app |
| Neon PostgreSQL（Vercel Marketplace，free） | ✅ 已建：`asf-db`，连接 `auto-site-factory-admin`；migration 已应用，demo pipeline 已跑通 | — |
| GitHub 主仓库 | ✅ https://github.com/Sniper1211/auto-site-factory（public） | CI 见 Actions |
| Worker | 本地 Node 进程，无常驻托管 | — |
| Cloudflare DNS | 未配置（M7） | — |

> 说明：Admin 在 Vercel 的 rootDirectory 设为 `apps/admin`，并开启
> `sourceFilesOutsideRootDirectory`（workspace 包在仓库根）。从仓库根部署（`vercel deploy`）；
> 从 `apps/admin` 目录直接 deploy 只会上传该子目录，会报 root directory 不存在。

## 1. 本地开发

见 README「快速开始」。要点：

```bash
nvm use && npm ci
cp .env.example .env.local
npm run db:migrate && npm run db:seed
npm run demo && npm run demo:verify
npm run dev            # http://127.0.0.1:3000
npm run worker:dev     # 独立进程
```

- Next 自动加载 `apps/admin/.env.local`；本机放置的是 → `../../.env.local` 的软链接（git 忽略）。
- 脚本用 `scripts/env.ts` 的 `loadLocalEnv()`（Node `process.loadEnvFile`）读根目录 `.env.local`。
- PGlite 是本机/测试用：数据目录 `.data/demo-pglite`（demo）或 `.data/pglite`（db:* 默认）。
- Playwright 浏览器需安装一次：`npx playwright install chromium`。

## 2. 生产数据库（Supabase PostgreSQL）

1. Supabase 新建项目，取 **Session pooler / direct** 连接串 → `DATABASE_URL`（server-only）。
   如用 transaction pooler 需确认 `prepare` 支持；推荐 session/direct for migration 与 worker。
2. `DATABASE_URL=postgresql://... npm run db:migrate` — 依次应用 `packages/db/migrations/0001_init.sql`、
   `0002_rls.sql`；`schema_migrations` 记录 checksum，重复执行会跳过且 checksum 变化会报错。
3. 确认 `service_role` 存在且 BYPASSRLS；`anon` / `authenticated` 无表权限。
   `tests/integration/rls.test.ts` 用 PGlite 同口径验证（15 张表、GRANT、default deny、SET ROLE anon 拒绝）。
4. `SUPABASE_SERVICE_ROLE_KEY` 仅给 Admin/Worker 服务端 env；**不要** `NEXT_PUBLIC_`。
5. 可选：`SUPABASE_JWT_SECRET` 启用 Supabase HS256 JWT admin Bearer 校验；
   否则使用本地 session cookie + `ADMIN_API_TOKEN`。
6. Admin 的 DB 连接用 `pg` Pool（`DATABASE_URL`）；Worker 用同一 DB。
   `PGLITE_DATA_DIR` 只在未设 DATABASE_URL 时生效。

**Neon（本次实际使用）**：Vercel Marketplace `neon` integration 已安装并为 admin 项目提供
`DATABASE_URL` 等 env。migration 已在该库执行成功；`DEMO_USE_DATABASE_URL=1 ... demo` 已跑通
（1 workspace / 6 词 / 1 project → release_ready）。要清空重来：用 Neon 控制台重置分支后重跑 migration + demo。

## 3. Admin（Vercel）

项目：`auto-site-factory-admin`，rootDirectory `apps/admin`，`sourceFilesOutsideRootDirectory=true`。
生产必需环境变量（Vercel → Settings → Environment Variables，勾 Production）：

```
DATABASE_URL
ADMIN_EMAIL, ADMIN_PASSWORD, AUTH_SECRET, ADMIN_API_TOKEN
OPERATOR_NAME, OPERATOR_CONTACT_URL
ASF_SITE_BASE_URL=https://percentage-calculator-three-steel.vercel.app
LLM_PROVIDER=mock
```

部署（在仓库根）：

```bash
cp -r apps/admin/.vercel ./.vercel   # 或 vercel link 在根目录指到该 project
npx vercel deploy --prod --yes
```

- 根目录有 `.vercelignore`，避免把 `.data` / `.next` / `node_modules` / 站点构建产物传上去。
- `next build` 依赖 admin package.json 中的 `tailwindcss` 与 `@tailwindcss/postcss`（已列为 dependency，
  否则 Vercel 上出现 `Cannot find module '@tailwindcss/postcss'`）。
- 部署后验证（真实浏览器，不是 curl）：Playwright 打开 `/login` → 填 `ADMIN_EMAIL`/`ADMIN_PASSWORD` → 进入 `/` 看到「总览」与「网站项目」；
  页面内 `fetch('/api/v1/projects')` → 200 且 `status=release_ready`。
  注意：Vercel 的 **Security Checkpoint** 对 curl 返回 403 challenge HTML（浏览器会通过）；
  `Deployment protection`（Vercel Authentication）已关闭，改由应用自己的 admin 登录保护。
  若用 curl 验证 API，可用 `vercel curl <url> ...` 或加 `x-vercel-protection-bypass`（本项目已生成 automation bypass secret）。
- 函数运行在 Node.js runtime（`export const runtime='nodejs'`）。
- 若不配 Vercel Marketplace DB，也可用自建/其它托管 PostgreSQL，只要 `DATABASE_URL` 可达。

> 迁移到自建 DB 后请勿把 Neon 的 DATABASE_URL 留在 Vercel 环境里。

## 4. Worker（独立容器/Node 进程）

```bash
# 只需要：DATABASE_URL、LLM_*、ADMIN/Operators 相关（operator 从 project.config 来，可不需要）、
# GITHUB_TOKEN / GITHUB_REPOSITORY（release 步骤）
npm ci
npm run db:migrate
npm run worker:dev       # tsx src/main.ts；SIGINT/SIGTERM 退出
```

- 至少 1 个实例、自动重启；`WORKER_POLL_INTERVAL_MS`（默认 3000）。
- Worker 需要写 `sites/<slug>`（生成器）+ 运行站点 npm/astro/playwright。
  托管时挂持久卷并把 repoRoot 的 sites 目录放在卷上；不要把生产 secrets 写进站点目录。
- lease 90s，heartbeat 每 20s。一个实例崩溃后 lease 过期即由其他实例 re-claim。
- 如需最小权限：DB 用一个非 owner 的 worker 角色（需补 GRANT/RLS policy 设计），当前 MVP 复用服务器连接。

## 5. 站点（每站一个 Vercel Project）

- Root Directory = `sites/<slug>`；Framework = Astro；Build `npm run build`，Output `dist`。
- `astro.config.mjs` 的 `site`：`SITE_URL` → `VERCEL_PROJECT_PRODUCTION_URL` → `VERCEL_URL` → 本地 default。
  所以 Vercel 构建会自动生成正确 canonical/sitemap/robots/llms.txt 域名。
- `vercel.json`（生成器写入）带 HSTS、nosniff、Referrer-Policy、Permissions-Policy。
- 当前 Demo 站点：`percentage-calculator` → https://percentage-calculator-three-steel.vercel.app
  （`npx vercel link --yes --project percentage-calculator` 后 `npx vercel deploy --prod --yes`）。
- **每次重新生成站点会清空 `sites/<slug>`**（含 `.vercel`）；重新部署前需要再次 `vercel link` 或改由
  Git Integration / CI 管理。
- GitHub ↔ Vercel Git Integration（PR Preview → main Production）尚未在 Dashboard 连接；PR 代码路径见
  workflow `release.ts` + GitHub API adapter。

## 6. GitHub Actions / 分支保护

`.github/workflows/ci.yml`：
- `validate`：checkout → Node 26 → `npm ci` → lint → typecheck → unit → build（push main & PR）
- `e2e`（仅 PR）：安装 Playwright chromium → `npm run test:integration` → `npm run test:e2e` → 上传报告

`main` 分支保护（仓库 Settings → Branches，需手动配一次）：
Require PR before merging；Required status checks: `validate`, `e2e`；Require conversation resolution；
禁止 force push；将管理员 merge 作为默认；Production 仅允许 main。
（MVP 发布：`POST /projects/:id/release` 只创建 PR，管理员在 GitHub 合并。）

## 7. DNS / 自定义域名（Cloudflare，后续）

MVP 未实现 Cloudflare API 自动写 DNS；流程：
1. Vercel 项目 → Domains 添加 hostname，得到验证记录。
2. Cloudflare DNS 手动添加 CNAME（`cname.vercel-dns.com`）或 A `76.76.21.21`。
3. 等 Vercel 验证 + TLS 签发；把状态回写 `domains` 表（`verification_status/tls_status`）。
4. Cloudflare token 后续需限 Zone + DNS:Edit，严禁 Global API Key；变更前 dry-run/记录/回滚。

## 8. 发布与回滚

- `release_project`（需 `GITHUB_TOKEN` + `GITHUB_REPOSITORY`）→ GitHub PR (branch `asf/release/<slug>-<jobid>`)。
- `POST /projects/:id/rollback`（需 reason）→ worker 选择历史 `production+ready` deployment（或显式
  `to_deployment_id`/`to_commit_sha`）→ 新增一条 production deployment 记录 + 恢复 production_url + event。
- 目前需要至少两条 production deployment 记录才有默认回滚目标；如只有 Vercel 侧部署请按 Vercel
  `vercel rollback`/`vercel promote` 操作并同时补一条 deployment 记录。
