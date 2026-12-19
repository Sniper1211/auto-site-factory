import Link from 'next/link';

export const dynamic = 'force-dynamic';

function Path({ children }: { children: string }) {
  return <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">{children}</code>;
}

export default function HelpPage() {
  return (
    <div className="space-y-5 text-sm leading-6">
      <div>
        <h1 className="text-2xl font-semibold">使用说明</h1>
        <p className="mt-1 text-slate-500">
          这是一个「关键词 → 网站」的流水线后台：导入关键词，给它打分；选中的机会变成项目，系统生成站点、审一遍、
          跑 E2E，通过了才能进入可发布。你只需要按下面四步走。
        </p>
      </div>

      <section className="card p-5">
        <h2 className="text-base font-semibold">先记住这条流水线</h2>
        <ol className="mt-2 grid gap-2 md:grid-cols-5">
          {[
            ['1', '关键词', '机会研究', '导入词、看指标'],
            ['2', '评分', '机会研究', '≥70 且数据完整 → 入选'],
            ['3', '项目', '网站项目', '转项目 → 生成 → 构建 → 审计 → 预览'],
            ['4', '可发布', '网站项目', '门禁通过后点发布'],
            ['5', '看结果', '增长', '导入真实数据看效果'],
          ].map(([n, title, where, what]) => (
            <li key={n} className="rounded-lg border border-slate-200 p-3">
              <div className="text-xs text-slate-400">{n}</div>
              <div className="font-semibold">{title}</div>
              <div className="text-xs text-slate-500">{where} · {what}</div>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-slate-600">
          一句话：<strong>机会研究里选词 → 网站项目里推进一个项目 → 发布 → 到增长页看数据。</strong>
        </p>
      </section>

      <section className="card p-5">
        <h2 className="text-base font-semibold">左侧菜单都是干什么的</h2>
        <table className="table-base mt-2">
          <thead>
            <tr><th>菜单</th><th>用途</th><th>你现在可以先做什么</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><Link className="text-teal-700 hover:underline" href="/">总览</Link></td>
              <td>看有几个项目、在什么状态、最近任务是否成功。</td>
              <td>新用户从总览的「四步走」开始。</td>
            </tr>
            <tr>
              <td><Link className="text-teal-700 hover:underline" href="/opportunities">机会研究</Link></td>
              <td>导入关键词（CSV）或种子词；看搜索量/难度/评分；点「评分」；入选点进去「转为项目」。</td>
              <td>先看现有 6 个样例词；想新增就粘 CSV 点「导入 CSV」。</td>
            </tr>
            <tr>
              <td><Link className="text-teal-700 hover:underline" href="/projects">网站项目</Link></td>
              <td>每个项目一个站。项目详情页里：开始构建 → 看审计 → Preview 冒烟 → 通过门禁后发布；也可暂停/恢复/回滚。</td>
              <td>打开 Percent Calc 看它现在到哪一步了。</td>
            </tr>
            <tr>
              <td><Link className="text-teal-700 hover:underline" href="/content">内容</Link></td>
              <td>看生成站点的所有页面 TDK、canonical、H1、证据、质量分。</td>
              <td>确认英文/中文 18 页都在。</td>
            </tr>
            <tr>
              <td><Link className="text-teal-700 hover:underline" href="/seo">SEO &amp; GEO</Link></td>
              <td>SEO / GEO / 合规三种审计的评分和失败项。</td>
              <td>看 100 分是怎么来的、有哪些警告。</td>
            </tr>
            <tr>
              <td><Link className="text-teal-700 hover:underline" href="/growth">增长</Link></td>
              <td><strong>上线之后</strong>：导入真实数据（GSC、分析、爬虫日志的 CSV）→ 上线结果卡；还有时效窗口、同词项目。</td>
              <td>没数据时会显示「未接入」，这不是坏了。</td>
            </tr>
            <tr>
              <td><Link className="text-teal-700 hover:underline" href="/automation">自动化</Link></td>
              <td>任务队列（queued / running / succeeded / failed）和 Agent 运行记录。</td>
              <td>按钮点了没动静时，来这里看任务是不是一直排队。</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="card p-5">
        <h2 className="text-base font-semibold">第一次完整做一遍：从关键词到可发布</h2>
        <ol className="mt-2 list-decimal space-y-3 pl-5">
          <li>
            <strong>去「机会研究」。</strong> 看表里已有的词。想加新词，在「导入关键词」框里粘 CSV，然后点「导入 CSV」。
            <details className="mt-1">
              <summary className="cursor-pointer text-xs text-slate-500">最小 CSV 表头是什么</summary>
              <pre className="mt-1 overflow-x-auto rounded bg-slate-50 p-2 text-xs">{`keyword,locale,country,intent,volume,cpc,difficulty,business_model,differentiation_notes
my keyword,en-US,US,transactional,1300,0.4,22,display_ads,"a concrete differentiator"`}</pre>
              <p className="mt-1 text-xs text-slate-500">
                没有 volume / difficulty / business_model 的词会被评为 <code>insufficient_data</code>，不会自动入选。
                还可加时间窗列：window_start, window_expire_at, seasonality, event_name。
              </p>
            </details>
          </li>
          <li>
            <strong>给词打分。</strong> 在关键词那一行点「评分」。几秒后（Worker 要开着，见下面）会出现
            <strong>分数 + 决定</strong>：<code>shortlist</code> 入选 / <code>hold</code> 候选 / <code>reject</code> 拒绝 /
            <code>insufficient_data</code> 数据不足。<strong>只有 shortlist 且数据完整才能转为项目。</strong>
          </li>
          <li>
            <strong>点关键词进去 → 转为项目。</strong> 页面下面有表单：project slug、类型、运营主体、公开联系 URL、审批理由 →
            点「通过门槛，转为项目」。系统会排队「生成 SiteSpec」任务。
          </li>
          <li>
            <strong>在「网站项目」里打开这个项目 → 点「开始构建」。</strong>
            构建会自动做：生成站点 → 单元测试 → Astro build → SEO/GEO/合规审计 → Preview 冒烟 + Playwright E2E。
            一切通过会自动变成 <code>release_ready</code>；任何一步失败变 <code>blocked</code>，页面会显示原因。
          </li>
          <li>
            <strong>发布。</strong> 状态变 <code>release_ready</code> 后，项目页会出现「通过门禁并创建 Release PR」按钮。
            这个功能需要配置 <code>GITHUB_TOKEN</code> + <code>GITHUB_REPOSITORY</code> 才能跑（目前未配，点了任务会失败，详情见下）。
          </li>
        </ol>
      </section>

      <section className="card border-amber-200 bg-amber-50 p-5">
        <h2 className="text-base font-semibold">⚠️ 最重要的两件事（按钮没反应先看这里）</h2>
        <p className="mt-2">
          <strong>1）这个系统有「前台」和「工人（Worker）」两部分。</strong>
          后台网页只负责<strong>排队</strong>任务，真正干活的是另一个长期运行的 Worker 进程。
          网页上的按钮点了以后，如果你看到「任务已入队」但状态一直不变，或者「自动化」页里任务一直是 <code>queued</code>，
          <strong>就是 Worker 没有在运行</strong>。
        </p>
        <p className="mt-2">
          在项目目录里开两个终端（或两条命令前后台）：
        </p>
        <pre className="mt-1 overflow-x-auto rounded bg-white p-2 text-xs">{`cd ~/coding/auto-site-factory
nvm use            # Node 26
npm run dev        # 终端 1：本地后台 http://localhost:3000
npm run worker:dev # 终端 2：Worker，负责真正执行任务`}</pre>
        <p className="mt-2 text-xs text-slate-600">
          本地登录账号/密码在根目录 <code>.env.local</code>（<code>ADMIN_EMAIL</code> / <code>ADMIN_PASSWORD</code>）。
          本地默认用 PGlite 文件库（<code>.data/demo-pglite</code>），和线上 Neon 数据库是两套数据。
        </p>
        <p className="mt-3">
          <strong>2）线上后台的 Worker 没有部署。</strong> 线上 <code>auto-site-factory-admin.vercel.app</code> 是
          Vercel Serverless + Neon 数据库，只能<strong>看</strong>数据、看审计、看增长卡；不能在这里点按钮就跑完整流水线
          （没有常驻 Worker、服务器文件系统也不允许写站目录）。<strong>要真正造一个新站，请用上面的本地双终端方式。</strong>
        </p>
      </section>

      <section className="card p-5">
        <h2 className="text-base font-semibold">状态和颜色怎么看</h2>
        <table className="table-base mt-2">
          <thead><tr><th>状态</th><th>意思</th></tr></thead>
          <tbody>
            {[
              ['spec_ready', 'SiteSpec 已生成，等你点「开始构建」'],
              ['generating / auditing', '构建流水线正在跑（Worker 正在处理）'],
              ['blocked', '某一步没过：页面会显示 blockers（失败检查 ID）'],
              ['preview_ready', '审计过了，等 Preview 冒烟'],
              ['release_ready', '全部通过，等发布'],
              ['deployed', '已有生产部署'],
              ['paused / failed / archived', '已暂停 / 失败（可重试）/ 归档'],
            ].map(([s, m]) => (
              <tr key={s}><td className="font-mono text-xs">{s}</td><td>{m}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-500">
          审计决定：<code>pass</code> 通过 / <code>pass_with_warnings</code> 有警告 / <code>needs_human_review</code> 需人审 /
          <code>block</code> 阻断。任何 high/critical 的失败都会让项目变 <code>blocked</code>。
        </p>
      </section>

      <section className="card p-5">
        <h2 className="text-base font-semibold">「增长」页怎么用</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>有真实数据后，在「增长」页的 CSV 框里粘数据 → 选项目 → 点「导入 / 更新指标」。</li>
          <li>CSV 列：<Path>metric_source,metric_name,metric_date,value,unit,dimension</Path>。</li>
          <li>常用 metric_name：<Path>search_clicks</Path>、<Path>search_impressions</Path>、<Path>indexed_urls</Path>、
            <Path>visits</Path>、<Path>ai_referral_visits</Path>、<Path>crawler_hits</Path>（dimension 写 bot 名）。</li>
          <li>没有数据就显示「未接入」——这是有意为之，不要填假数。</li>
        </ol>
      </section>

      <p className="text-xs text-slate-400">
        想看更细的：<a className="text-teal-700 hover:underline" href="https://github.com/Sniper1211/auto-site-factory" target="_blank" rel="noreferrer">GitHub 仓库 README</a>
        {' '}/ <code>docs/GROWTH_LOOP.md</code> / <code>docs/MVP_REPORT.md</code>。
        本页只是说明，不改变任何数据。
      </p>
    </div>
  );
}
