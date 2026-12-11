# VISFURN 全站 AI 图片清理与实拍替换核验台账 · 2026-12-12

- **任务编号**：`OPS-20261212-001`（`HCJJY123/six-sites-ops`）
- **基线提交**：`10543d9bd1c81347084e2fa891944998d8af074e`（`main`，PR #222 合并后生产基线）
- **生产映射**：`HCJJY123/visfurn-wood-door-main` → Vercel `mike123-s-projects/visfurn-wood-door-site`（`https://www.visfurn.com/`）
- **执行人 / 复核人**：AG（技术实施 Draft PR） / CG（独立复核）
- **发布说明**：2026-12-12 六站日发布配额已由 InflatCraft PR #134 占用；本 PR 保持 Draft，待 CG 独立复核及所有者后续排期批准。

## 1. 本轮执行范围与核心结论

1. **首页顶部轮播 Banner（2 处 `<picture>`）原样保留**：
   - `index.html` Section 1（`visfurn-home-hero-showroom-*` 与 `visfurn-eco-wood-door-hero-*` / `visfurn-home-hero-mobile-walnut-panel-door-*`）经与 `HEAD:index.html` 逐字节比对 **100% 一致**，原图、尺寸、`<picture>` 响应式断点与移动端 AVIF 首屏优化均未改动。
2. **取消非首页所有 Banner 保护例外（96 → 2 保留 + 94 重审清理）**：
   - 详见 `banner-reclassification.csv`：原 `docs/image-review-body-20261210/protected-scan.csv` 中 96 处保护 Banner 仅保留首页顶部轮播 2 处；`/about` 首页主图经核实本就是无极工厂实拍（`visfurn-wuji-door-designs-1440.webp`）；其余 93 处非首页 AI Banner（含首页下区 6 张场景图、`/contact` 3 张 AI 精修横幅、产品分类 Banner、国家/多语言页 Hero、Blog/Case 封面）全部替换为已核实实拍照片。
3. **原台账 87 处已溯源 AI 图位 + 全站其余 AI 图位全面归零**：
   - 除原 `ai-provenance.csv` 87 处剩余图位外，本轮进一步扫描全部 182 个 HTML、所有 CSS 样式表（`assets/css/market-pages.css`、`assets/styles-v3-pdp-fix.css`）及图库 JS（`assets/charcoal-panel-gallery.js`），清理 C2PA/AIGC 溯源图片及无元数据但经视觉/历史文档确认为 AI 的图片，共记录 **645 条**替换/清理台账（`replacement-ledger.csv`）。
4. **24 个无同款实拍的产品详情页：撤下 AI 图位，改为规格展示与询价模块**：
   - 详见 `sku-spec-modules.csv`：绝不用其他型号照片冒充；撤下 24 个未匹配型号的 AI 主图库、AI 细节图及 `Product` JSON-LD 中的 AI 图片链接，在原图库位替换为基于该页既有参数生成的**规格摘要 + 实拍/样品询价模块**（保留既有带产品归因参数的 `/contact?...#quote-form` 链接、H1、Canonical、FAQ 与表单追踪）。
   - 分类页中指向这 24 个未匹配型号的产品卡片同步撤下 AI 缩略图，改为统一规格卡视觉头。
   - 已核实为真实商业钢门实拍的 `/products/fire-security-doors/architectural-steel-security-entrance-door` 完整保留，并通过 `scripts/check-steel-entry.py` 全部断言。
5. **社交分享图与结构化数据同步清理**：
   - 全站 182 页 `og:image`、`twitter:image`、`JSON-LD image` 与 `primaryImageOfPage` 全部清除 AI 图片 URL，同步指向对应已核实实拍或品牌资产。

## 2. 已核实真实素材来源（零新增未授权来源）

- 无极工厂与成品实拍（8 组，`assets/images/about/wuji/*`，详见 `docs/about-factory-evidence-20261109.md`）
- PR #222 已审核产品与细节实拍（43 组去重原图，`assets/content-photos/*`，详见 `docs/image-review-body-20261210/source-files.csv`）
- 仓库既有已核实供应商钢门/医院门/目录实拍（`assets/images/products/fire-security-doors/architectural-steel-entry/*`、`visfurn-hospital-door-corridor-640.webp`、`visfurn-fire-security-door-installation-640.webp`、`modern-pvc-wooden-door/detail-03-colors-720.webp`）

## 3. 台账文件清单

| 文件 | 用途 |
|---|---|
| `replacement-ledger.csv` | 全站 645 条逐页/逐位替换与清理明细 |
| `sku-spec-modules.csv` | 24 个无同款实拍产品详情页改规格与询价模块明细 |
| `banner-reclassification.csv` | 原 96 处受保护 Banner 的逐条重新分类与验收状态 |
| `zero-ai-verification.json` | 182 页 + CSS + JS 零 AI 残留自动化核验报告 |

## 4. 回退方案

原有 `assets/images/` 历史文件保留在磁盘中（未物理删除，兼容既有 CI 资源可达校验），回退只需直接 Revert 本 PR 提交即可瞬间恢复基线 `10543d9bd1c81347084e2fa891944998d8af074e`。
