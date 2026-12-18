# SEO 复核卡 · Percent Calc（https://percentage-calculator-three-steel.vercel.app）

> 体检工具：`/Users/lxx/coding/SEO-Playbook/05_工具脚本/seo_audit.py --url <prod> --check-links --dup --csv 页面清单.csv --out /tmp/asf-seo-prod`
> 运行时间：2026-12-18 13:18（Asia/Shanghai）。完整报告：`/tmp/asf-seo-prod.md`（本地生成，不入库）。

## SEO 复核卡 · Percent Calc（https://percentage-calculator-three-steel.vercel.app）

**结论**：✅ 可上线（0 FAIL；3 个 P1 WARN）
**评分**：94/100（37 PASS / 3 WARN / 0 FAIL）　**页数**：9 个可索引页

| 层 | 检查 | 结果 | 证据 |
|---|---|---|---|
| 结构 | 可索引页可被 `<a href>` 从首页到达、无孤儿页 | ✅ | 0 orphan；入度中位 9 / 最小 9；`broken-links` 0 死链 |
| 结构 | URL 规范：小写、无结尾斜杠 | ✅ | sitemap 9 个 URL，`sitemap-slash` PASS；大写变体返回 404 |
| TDK | title 唯一、≤60 字符 | ✅ | 9/9 唯一，最长 51 字符；`title-len` PASS |
| TDK | description 唯一、120–160 字符 | ✅ | 9/9 唯一，`desc-len` / `desc-short` PASS |
| TDK | 每页恰好 1 个 H1，与 title 不同 | ✅ | `h1` PASS，`title-h1` PASS |
| TDK | canonical 自指且为绝对 URL | ✅ | `canonical` / `canonical-missing` PASS；canonical = Vercel 生产域名 |
| 内容 | 需求页 ≥500 词 | ✅ | 首页 523、工具页 724、两篇 guide 519 / 531 词 |
| 内容 | 页面间 8-gram 相似度 ≤0.30 | ✅ | `duplication` PASS（自研审计 maxSimilarity 0.008） |
| 内容 | 每页有独立价值段落 | ✅ | 9 页各有独立 userIntent / uniqueValue；工具页为三模式可交互计算器 |
| 技术 | 404 真 404 + noindex | ✅ | `404-status` PASS，`404-noindex` PASS（随机路径 HTTP 404） |
| 技术 | robots 正确；sitemap 仅含可索引页 | ✅ | robots.txt 可取且声明 Sitemap；sitemap 9 URL 无 noindex 混入；`noindex-in-sitemap` PASS |
| 技术 | 正文在初始 HTML（非 CSR） | ✅ | Astro 静态输出；正文/计算器表单均在 HTML；HTML 体积正常 |
| 技术 | JSON-LD 合法且与可见内容一致 | ✅ | `jsonld` / `jsonld-syntax` PASS；类型：WebSite、WebPage、Article、WebApplication、FAQPage、Offer |
| 技术 | `<html lang>` 合法 | ✅ | `lang-missing` / `lang-valid` PASS，`lang="en"` |
| 技术 | HSTS / nosniff / 压缩 | ✅ | 生产响应头：`strict-transport-security`、`x-content-type-options: nosniff`、gzip |
| 性能 | LCP ≤2.5s | 未验证 | 未跑 Lighthouse；无第三方脚本、无外部字体、静态资源本地化 |
| 性能 | 每页独立 og:image（1200×630） | ⚠️ P1 | 仅有 og:title/description/url，无独立 OG 图 |
| 内容 | 每页 3 个专属段落（人工判定） | 未验证 | 已人工核对 9 页结构；非自动化可量化项 |

**P0 未解决**：无（`seo_audit.py` 退出码 0，0 FAIL）
**已按方案修掉**：
- 初期 9 个页面用 trailing slash → `sitemap-slash` FAIL、404 回退 Astro 默认页缺 noindex；
  已统一为**无结尾斜杠**（Astro `trailingSlash: 'never'`、canonical、sitemap、页面清单 CSV 同步），
  复跑后 `sitemap-slash` / `404-noindex` 均 PASS，`sitemap` 9 URL。
- 线上加 `vercel.json` 响应头（HSTS / nosniff / Referrer-Policy / Permissions-Policy）：
  本地 8 WARN → 生产 3 WARN。
- 需求页词数补足（what-is-a-percentage 469 → 531）。

**P1 建议下一步**：
1. 3 个 WARN：`url-www→apex`（尚未配置 www 域名）、`url-结尾斜杠(真实页)`（`/about/` 也返回 200 —— Vercel 默认同时接受；
   需要平台 `trailingSlash` 规则或在域名层 301，非 P0）、`thin` 5 页 <300 词（about 243、contact 158、privacy 236、terms 273、changelog 69）。
2. 每页独立 1200×630 og:image（尚未做）。
3. 上线后提交 Search Console / Bing sitemap（未接账号）；`/llms.txt`、`/changelog` 已存在。
4. 自定义域名与 301 矩阵（http→https 由 Vercel 完成；www→apex 待配）。

**本次未验证**：Lighthouse/Core Web Vitals 未跑；AI 搜索引用不可测（系统不承诺任何排名或引用）；
Search Console 收录未验证（无账号接入）。
