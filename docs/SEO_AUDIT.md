# SEO 复核卡 · Percent Calc（https://percentage-calculator-three-steel.vercel.app）

> 本轮为**双语版**：英文为主（根路径），简体中文在 `/zh` 下；18 个可索引页。
> 体检命令（本地预览，同一次构建产物）：
> `python3 /Users/lxx/coding/SEO-Playbook/05_工具脚本/seo_audit.py --url http://127.0.0.1:4321 --check-links --dup --csv 页面清单.csv --out /tmp/asf-seo-bi2`
> 2026-12-18，退出码 0。生产环境已重新部署双语版，Playwright 逐页打开 sitemap 的 18 个 URL：
> 18×200、18×1 个 H1、canonical 与自身 URL 一致（9 页 `lang="zh-CN"`，9 页 `lang="en"`）。
> 说明：生产部署上的 Vercel Security Checkpoint 会对本机 curl 请求返回 403（浏览器正常 200），
> 因此完整 Playbook 脚本的数字取自本地同一构建；生产以真实浏览器逐页复验。

## SEO 复核卡 · Percent Calc（https://percentage-calculator-three-steel.vercel.app）

**结论**：✅ 可上线（0 FAIL；7 个 P1 WARN）
**评分**：86/100（33 PASS / 7 WARN / 0 FAIL）　**页数**：18 个可索引页（EN 9 + ZH 9）

| 层 | 检查 | 结果 | 证据 |
|---|---|---|---|
| 结构 | sitemap 完整、无死链、无孤儿、可从首页到达 | ✅ | `sitemap` 18 个 `<loc>`；`broken-links` PASS；BFS 覆盖 18/18；无 orphan |
| 结构 | URL 规范：小写、无结尾斜杠、中文统一 `/zh` 前缀 | ✅ | `sitemap-slash` PASS；大写变体 404；9 个中文页均为 `/zh...` |
| 多语言 | 每页 hreflang 互链 + x-default；语言切换可见 | ✅ | 自研审计 SEO-025 PASS：18/18 页含 `hreflang="en"`、`zh-CN`、`x-default`；头部 `.lang-switch` 对应译文；sitemap 带 18×hreflang en + 18×zh-CN |
| 多语言 | 每页 `<html lang>` 与页面语言一致 | ✅ | `/zh*` 9 页 `lang="zh-CN"`、其余 9 页 `lang="en"`；`lang-valid` PASS |
| TDK | title 唯一且 10–60 字符 | ✅ | 18/18 唯一；最长 51；中文标题 18–26 字符 |
| TDK | description 唯一，按语言计长 | ✅ | EN 137–154（区间 120–160）、ZH 74–90（区间 60–110）；18/18 唯一；`desc-len` PASS |
| 基础 | 每页恰好 1 个 H1，且与 title 不同 | ✅ | `h1` PASS；`title-h1` PASS（CJK 已按 Unicode 比较） |
| canonical | 自指、绝对 URL | ✅ | `canonical` / `canonical-missing` PASS；中文 canonical 为 `/zh/...` 自身 |
| 内容 | 需求页 ≥500 词 | ✅ | 英文 523 / 724 / 519 / 531；中文 796 / 1099 / 746 / 750 |
| 内容 | 8-gram 相似度 ≤0.30（含中文按 CJK 字符分词） | ✅ | `duplication` PASS（自研审计 maxSimilarity 0.008） |
| 技术 | 404 真 404 + noindex | ✅ | `404-status` PASS，`404-noindex` PASS；404 页双语，指向中英文首页 |
| 技术 | JSON-LD 合法且与页面语言/可见内容一致 | ✅ | `jsonld-syntax` PASS；中文工具页 WebApplication + FAQPage `inLanguage:"zh-CN"`；FAQ 数 = 可见 details 数 |
| 技术 | robots/sitemap 正确、sitemap 无 noindex | ✅ | `robots` / `robots-sitemap` / `noindex-in-sitemap` PASS |
| 技术 | SEO 必需内容在初始 HTML（非 CSR） | ✅ | Astro 静态输出；中文正文/计算器表单都在 HTML |
| 性能 | LCP ≤2.5s | 未验证 | 未跑 Lighthouse；无第三方脚本、无外部字体、静态资源本地化 |
| 性能 | 每页独立 og:image（1200×630） | ⚠️ P1 | 有 og:title/description/url/locale，无独立 OG 图 |
| 内容 | 6 个非需求页 <300 词 | ⚠️ P1 | 英文 about/contact/privacy/terms/changelog + 中文 changelog 共 6 页（中文 about/contact/privacy/terms 已 ≥300） |

**P0 未解决**：无（`seo_audit.py` 退出码 0；0 FAIL）
**已按方案修掉（本轮双语改造）**：
- 中文页 H1 与 title 的相似比较只保留 `a-z0-9` → 两边都是空串被误判「相同」；改为 Unicode 字母数字归一，`title-h1` 通过。
- 404 页的语言切换指向不存在的 `/zh/404` → 产生 1 个死链；404 改为不生成 hreflang/切换链接（`slug=""`），死链消失。
- 首版中文 description 120–133 字符触发了 Playbook 的 CJK 上限 110；把 9 条中文 description 缩到 74–90 字符，并把自研审计与单测改为「英文 120–160 / 中文 60–110」。
- 中文 8-gram 相似度此前被拉丁过滤器清空；`shingles` 增加 CJK 单字 token（不再让中文页跳过重复内容检查）。
- 补 9 条中文 meta、语言切换、hreflang/x-default、双语 sitemap alternate、中文 FAQ/JSON-LD、中文计算器 UI 与错误文案。

**P1 建议下一步**：
1. 7 个 WARN：`url-http→https`、`url-www→apex`、`url-结尾斜杠(真实页)`、`url-大小写(真实页)`、`hsts`、`nosniff`、`thin`（本地 http 预览无法验证前 6 项——生产 `vercel.json` 已配置 HSTS/nosniff 等，见早先 English 版生产实测）。
2. 每页独立 1200×630 og:image。
3. 上线后提交 Search Console / Bing sitemap（未接账号）；`/llms.txt`、`/changelog` 已存在。
4. 自定义域名与 301 矩阵（Vercel 已完成 http→https；www→apex 待配）。

**本次未验证**：生产服务器上的全量 Playbook 脚本（Vercel Security Checkpoint 对 curl 403，已用真实浏览器逐页验证 18 URL 均 200 且 canonical/h1/lang 正确）；Lighthouse/CWV；Search Console 收录；AI 搜索引用（系统不承诺）。
