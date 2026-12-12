# VISFURN 全站 AI 图片清理与实拍替换核验台账 · 2026-12-12

- **任务编号**：`OPS-20261212-001`（`HCJJY123/six-sites-ops`，Issue #5）
- **基线提交**：`10543d9bd1c81347084e2fa891944998d8af074e`（`main`，PR #222 合并后生产基线）
- **生产映射**：`HCJJY123/visfurn-wood-door-main` → Vercel `mike123-s-projects/visfurn-wood-door-site`（`https://www.visfurn.com/`）
- **执行人 / 复核人**：AG（技术实施 Draft PR #223） / CG（独立复核）
- **发布说明**：2026-12-12 六站日发布配额已由 InflatCraft PR #134 占用；本 PR 保持 Draft，不合并、不发布，待 CG 复核通过及所有者另行批准具体 Head SHA 与发布日后再执行。

## 1. 本轮执行范围与核心结论（含 R01–R04 修复）

1. **首页顶部轮播 Banner（2 处 `<picture>`）原样保留**：
   - `index.html` Section 1（`visfurn-home-hero-showroom-*` 与 `visfurn-eco-wood-door-hero-*` / `visfurn-home-hero-mobile-walnut-panel-door-*`）经与 `10543d9bd1c81347084e2fa891944998d8af074e:index.html` 逐字节比对 **100% 一致**，原图、尺寸、`<picture>` 响应式断点与移动端 AVIF 首屏优化均未改动。
2. **取消非首页所有 Banner 保护例外（96 → 2 保留 + 94 重审清理）**：
   - 详见 `banner-reclassification.csv`：原 `docs/image-review-body-20261210/protected-scan.csv` 中 96 处保护 Banner 仅保留首页顶部轮播 2 处；`/about` 首图经核实本就是无极工厂实拍（`visfurn-wuji-door-designs-1440.webp`）；其余 93 处非首页 AI Banner（含首页下区 6 张场景图、`/contact` 3 张 AI 精修横幅、产品分类 Banner、国家/多语言页 Hero、Blog/Case 封面）全部替换为仓库内已核实实拍照片。
   - 同步替换 CSS 背景 AI 图：`assets/css/market-pages.css`（14 个国家落地页 Hero + CTA，15 处）与 `assets/styles-v3-pdp-fix.css`（解决方案卡片、展示区、页脚 CTA，10 处）。
3. **原台账 87 处已溯源 AI 图位 + 全站其余 AI 图位全面归零**：
   - 替换台账 `replacement-ledger.csv` 共记录 **646 条**逐页/逐位替换与清理操作（覆盖 144 个 HTML 页面、2 个 CSS 与 `assets/charcoal-panel-gallery.js`）。
4. **R01 图文证据语义逐项对齐（`r01-caption-alignment.csv`）**：
   - 逐图校对全部 185 处替换 `<figure>`：撤下 **15 处**原属采购桌面/测量/门表/测试报告等无对应实拍的孤立配图容器（如伊拉克案例中的测量确认与门表配图）；对齐 **171 处** `<figcaption>` 与 `alt` 并清理剩余 6 处过时 `Illustrative planning visual` 标签；升级 2 处精确主题实拍（伊拉克案例闭门器图换为真实闭门器特写 `steel-entry-detail-02-v2.webp`，法式玻璃双开门指南换为真实玻璃双开门实拍）。所有实拍图注均明确区分工厂/产品参考实拍，不将目录实拍表述为采购审核现场、已交付工程或防火检测证明。
5. **R02 24 个无同款实拍 SKU 规格/询价模块与文案/FAQ/JSON-LD 全面同步（`sku-spec-modules.csv`）**：
   - 撤下 24 个未匹配型号的 AI 主图库、细节图与 `Product.image` AI 链接，改为既有参数规格摘要 + 带原产品归因链接的实拍/样品询价模块，严禁用其他型号冒充；
   - 同步清理 `charcoal-panel-entrance-door`、`flush-woodgrain-wpc-bedroom-door`、`light-woodgrain-wpc-interior-door`、`taupe-woodgrain-wpc-interior-door`、`modern-grooved-wpc-interior-door`、`waterproof-wpc-interior-door`、`classic-french-raised-panel-wooden-interior-door`、`modern-laboratory-door` 的 Meta、正文、可见 FAQ 与 `FAQPage` / `Product` JSON-LD 过时图示指代（全站 24 SKU 过时图示引用清零，修改页 FAQ 与 Schema 100% 一致）；
   - 已核实为真实商业钢门实拍的 `/products/fire-security-doors/architectural-steel-security-entrance-door` 完整保留。
6. **R03 63 处 `missingLocalAssetFiles` 逐项台账与可复跑源码+`dist/` 双层零 AI 核验脚本（`missing-assets-audit.csv` & `scripts/verify-zero-ai-site.py`）**：
   - 经逐行对照基线 `10543d9`、当前 HEAD 与构建输出 `dist/`：全部 63 项缺失路径 **100% 为同一条基线既有 JSON-LD 品牌 logo URL `/assets/brand/visfurn-logo-door-v2-720.webp`**（63 个页面在基线即引用该 URL，仓库 `assets/brand/` 实际提供 `-360/-240/-180.webp`）。
   - 本 PR **新增缺失资产为 0**、`dist/` 除上述既有 logo 外缺失资产为 **0**、全部引用源码光栅图与 120 个 `dist/_media/v1/` 衍生图解码失败均为 **0**、源码 182 页与构建后 `dist/` 182 页非首页 Banner AI 残留均为 **0**。
   - 任何复核方均可独立复跑：`npm run build && python3 scripts/verify-zero-ai-site.py`。
7. **R04 CI 绿灯与 Mike 团队 Vercel Preview 映射核验**：
   - 通过 GitHub Deployments API 核实：PR #223 触发了 `mike123-s-projects/visfurn-wood-door-site` 的精确 Head SHA 预览构建并达到 `state: success`（前次 commit `f96b969` 对应 Deployment `8477887939` → `https://visfurn-wood-door-site-401qsamh1-mike123-s-projects.vercel.app`），同时历史遗留的 `danny-4173s-projects` 同名项目在 2 分钟后回写了同名 status 覆盖了 PR 面板展示；`preview-acceptance.yml` 因 Mike 项目启用 Standard Protection 且未改动/未暴露 bypass 凭据而出现 302 SSO（严格保持 Standard Protection 不关闭）。
   - 在纯 PR 验收 workflow `.github/workflows/steel-entry-acceptance.yml` 中补齐既有缺失的 `npm install --no-audit --no-fund`，并串联 `scripts/verify-zero-ai-site.py` 与 Playwright `scripts/check-cleanup-browser.cjs`（针对实际构建输出 `dist/`，覆盖 11 个关键页面 × PC `1440×900` & Mobile `390×844` 共 22 组实机渲染检查：HTTP 200、0 破图、0 局部 404、0 JS 报错、0 横向溢出），在云端 GitHub Actions 提供独立可复跑的绿灯证据。

## 2. 台账与核验脚本清单

| 文件 | 用途 |
|---|---|
| `scripts/verify-zero-ai-site.py` | 源码 182 页 + CSS + JS + 构建后 `dist/` 双层全站零 AI 与解码核验脚本 |
| `scripts/check-cleanup-browser.cjs` | Playwright PC `1440×900` / Mobile `390×844` `dist/` 实机渲染与零破图/零溢出验收脚本 |
| `docs/image-review-full-20261212/replacement-ledger.csv` | 全站 **646 条**逐页/逐位替换与清理明细 |
| `docs/image-review-full-20261212/r01-caption-alignment.csv` | R01 186 条图注对齐与 15 处不匹配过程图撤除记录 |
| `docs/image-review-full-20261212/sku-spec-modules.csv` | 24 个无同款实拍产品详情页改规格与询价模块明细 |
| `docs/image-review-full-20261212/banner-reclassification.csv` | 原 96 处受保护 Banner 重新分类与验收状态 |
| `docs/image-review-full-20261212/missing-assets-audit.csv` | R03 63 处基线既有缺失路径逐页对照台账（新增缺失 0） |
| `docs/image-review-full-20261212/zero-ai-verification.json` | 源码 + `dist/` 双层零 AI 残留自动化核验报告 |

## 3. 回退方案

原有 `assets/images/` 历史文件完整保留在磁盘中（兼容既有 CI 资源可达校验），回退只需直接 Revert 本 PR 即可恢复基线 `10543d9bd1c81347084e2fa891944998d8af074e`。
