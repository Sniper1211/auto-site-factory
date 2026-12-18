# 运维手册

## 备份与恢复

- **托管 Postgres**（Supabase/Neon）：开启每日自动备份/PITR（Supabase Pro 或 Neon branch 保留策略）。
  手工备份：`pg_dump "$DATABASE_URL" -Fc -f asf-$(date +%F).dump`；恢复：`pg_restore --clean --if-exists -d "$TARGET" asf-...dump`。
- **本地 PGlite**：`.data/` 目录整体打包即可（先停 worker/admin 进程，保证无写入）。
- **关键产物**：`docs/demo-run.json`、`audits.report` JSONB、`sites/<slug>/`（已提交到 git）；
  如需长期保留审计报告建议再加对象存储（未实现，PRD 要求 90 天）。
- **恢复演练（最少每季度）**：
  1. 在隔离 DB 执行 `createdb restore_test && pg_restore ...` 或 PGlite 目录复制；
  2. `DATABASE_URL=... npm run db:migrate`（应全部 skipped）；
  3. 启动 admin 指向恢复库，`npm run smoke:admin`；
  4. 抽查 `projects.status`、最新 audits、jobs 数与源库一致；
  5. 记录日期、RPO/RTO、问题与改进。

## Migration 与回滚

- 迁移：`npm run db:migrate` → 读 `packages/db/migrations/*.sql`，按文件名顺序执行，写入
  `schema_migrations(id, checksum, applied_at)`；重复执行安全；已应用文件被修改则报 checksum mismatch（阻止漂移）。
- 每个 migration 有对应 `.down.sql`：`psql "$DATABASE_URL" -f packages/db/migrations/0001_init.down.sql`（破坏性，先备份）。
- 0002_rls 无 down：回滚即 `ALTER TABLE ... DISABLE ROW LEVEL SECURITY` 并撤销 service_role 权限（通常不需要）。
- 变更流程：备份 → 在 Preview/测试分支演练 → 应用 → 验证 `tests/integration/rls.test.ts` → 记录。
- 禁止线上手工改 schema 后不写 migration。

## 故障排查

| 现象 | 排查顺序 |
|---|---|
| 页面 401 | 是否过了登录？Cookie `asf_session` 是否过期（7d）？`AUTH_SECRET` 是否变动？`curl -i /api/v1/health` 是否 200 |
| 管理员登录失败 | `.env.local` / Vercel env 的 ADMIN_EMAIL/ADMIN_PASSWORD；变量是否在 build 时被内联（不会，服务端读）；空密码不会 fallback |
| 任务一直 queued | worker 是否在跑（`npm run worker:dev`）；`SELECT status,locked_by,locked_until,attempts FROM jobs ORDER BY created_at DESC LIMIT 10`；lease 是否被占（`locked_until`） |
| 任务 failed | 看 `error_code/error_message`；常见：`OPERATOR_REQUIRED`（convert 未给 operator 且 env 为空）、`GITHUB_NOT_CONFIGURED`、`INVALID_STATE`、`BUILD_FAILED`/`UNIT_TESTS_FAILED`、`E2E_FAILED`；修复后 `POST /jobs/:id/retry` 或 UI「重试」 |
| 卡在 generating/auditing | worker 崩溃后 90s lease 到期会被 `reapExpiredJobs` 回收；确认 worker 循环在跑；可手工 retry 对应 job |
| build 卡/失败 | 查看 `projects.brief.build.build.output` 最后 1500 字符；本地复现 `cd sites/<slug> && npm run test && SITE_URL=... npm run build` |
| Preview E2E 失败 | `projects.brief.e2e.detail`；本地 `cd sites/<slug> && E2E_BASE_URL=http://127.0.0.1:<port> npx playwright test --reporter=line`（先起静态服务）；确认 `npx playwright install chromium` |
| 审计 blocked | 项目详情的 blocker 列表 / `audits.report.checks`（fail + severity high/critical）；修复后「重新审计」或重新 build |
| release 409 GATE_BLOCKED | `GET /api/v1/projects/:id` 的 gate.checks；常见：无 preview deployment 记录、E2E 未过、缺审计、有 high/critical 失败、缺人工审批（风险≥medium） |
| release failed GITHUB_NOT_CONFIGURED | worker env 设置 `GITHUB_TOKEN`（fine-grained: Contents+PR write）与 `GITHUB_REPOSITORY`、可选 `GITHUB_BASE_BRANCH` |
| CSV 导入 400 | 看 details 的 field/issue；数字列非法带行号；缺 keyword 列直接拒绝；重复词 skipped 不计错 |
| 线上 canonical 指向 localhost | Vercel 构建 env `SITE_URL` 是否覆盖了 auto detect；`vercel env ls`；确认 `VERCEL_PROJECT_PRODUCTION_URL` 存在 |
| Vercel admin 构建 `@tailwindcss/postcss not found` | admin package.json 的 dependencies 必须有 tailwindcss + @tailwindcss/postcss（已在仓库修） |
| Vercel admin “Root Directory apps/admin does not exist” | 从仓库根 deploy（不要从 apps/admin 目录上传），`.vercel` 链接在根目录；rootDirectory 已设 apps/admin |

## 健康检查 / 监控

- `GET /api/v1/health` → `{status:"ok",database:"up"}`；可用于 uptime 探针。
- `GET /api/v1/jobs?status=failed`；`automation` 页面集中展示。
- DB 级：`SELECT count(*) FILTER (WHERE status='failed') AS failed, count(*) FILTER (WHERE status='running' AND locked_until < now()) AS expired FROM jobs;`
- `metrics` 表 + `health_check` job 骨架已存在，GSC/Bing 连接器未实现（M6）。

## 回滚演练（MVP 演练记录）

单元/集成已覆盖状态机与 gate；逻辑回滚 handler `handleRollbackProject`：
- 前置：至少两条 `deployments(environment=production,status=ready)`（默认取最近一条与最新 commit 不同的记录）。
- 触发：`POST /api/v1/projects/:id/rollback {"reason":"..."}` → job `rollback_project`。
- 结果：新增一条 deployment 记录（append-only，指向旧 commit/URL），更新 `projects.production_url`，
  写 `deployment.rolled_back` 事件。
- 真实演练（生产站）：先记录当前 production deployment → 执行 rollback → 验证 URL/SHA → 再用同样流程
  指回最新健康版本。**当前 Demo 站点只经 Vercel CLI 部署，未写入 deployments 生产记录**，
  因此真实生产回滚演练尚未执行（待 M5 的 Vercel Git Integration 接入后补）。

## 定期清理

- `api_idempotency` 可以保留 30 天之后清理；`agent_runs`/`audits` 保留用于审计。
- `.data/` 本地 PGlite 重建：删目录后 `npm run db:migrate && npm run db:seed`。
- Playwright 产物：`sites/*/test-results`、`playwright-report` 已 gitignore。

## 联系 / 事件响应

- 如果生成站点出现错误法律/隐私表述：`POST /projects/:id/pause` → 修复模板 → 重新 build/audit → release。
- 密钥泄露：按 SECURITY.md 轮换清单逐项执行，检查 audits/logs，记录 event。
