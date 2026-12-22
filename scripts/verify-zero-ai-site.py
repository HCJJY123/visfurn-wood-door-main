#!/usr/bin/env python3
"""Audit current public HTML, shared assets and optional dist against the image register.

The 2026 cleanup remains a regression baseline. Its frozen homepage carousel
is a historical exception only. Digest matches prove identity, not authenticity.
Run after npm run build with --require-dist for release verification.
"""
from datetime import datetime, timezone, timedelta
import hashlib, os
import argparse, csv, json, pathlib, re, subprocess, sys
try:
    from PIL import Image
except ImportError:
    Image = None

REPO = pathlib.Path(__file__).resolve().parents[1]
AUDIT_OLD = REPO / "docs/image-review-body-20261210"
AUDIT_NEW = REPO / "out/image-review"
REGISTER = json.loads((REPO / "scripts/image-digests.json").read_text(encoding="utf-8"))

def public_html(root):
    # Follow performance/build-media.cjs and .vercelignore, never the archived CSV.
    skip = {"node_modules", "dist", "_media", "screenshots", "deliveries",
            "docs", "scripts", "performance", "src"}
    pages = []
    for folder, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if not d.startswith(".") and d not in skip
                   and not (pathlib.Path(folder) == root and d == "source")]
        pages.extend((pathlib.Path(folder) / f).relative_to(root).as_posix()
                     for f in files if not f.startswith(".") and f.lower().endswith(".html"))
    return sorted(pages)


# Strict allowlist of verified real / brand / technical assets
REAL_HOME_ALLOWED = (
    "/assets/images/home/categories/visfurn-hospital-door-corridor",
    "/assets/images/home/categories/visfurn-fire-security-door-installation",
    "/assets/images/home/categories/visfurn-exterior-wooden-door-set",
    "/assets/images/home/featured/visfurn-interior-door-collection",
    "/assets/images/home/featured/visfurn-solid-wood-entrance-door-collection",
    "/assets/images/home/featured/visfurn-interior-door-lifestyle-collection",
)

LEGACY_HOME_BANNER = (
    "visfurn-home-hero-showroom",
    "visfurn-eco-wood-door-hero",
    "visfurn-home-hero-mobile-walnut-panel-door",
)

def is_allowed_source_url(u: str, rel_file: str) -> bool:
    u = u.replace("https://www.visfurn.com", "").replace("http://www.visfurn.com", "")
    if ".." in pathlib.PurePosixPath(u).parts:
        return False
    if u.endswith(".svg"):
        return True
    if u.startswith(("/factory-media/", "/assets/door-buying/")):
        return u in REGISTER  # exact files only, including #239, #240 and #242
    if u.startswith("/assets/brand/"):
        return True
    if u.startswith("/assets/content-photos/"):
        return True
    if u.startswith("/assets/images/about/wuji/"):
        return True
    if u == "/assets/about/visfurn-wood-door-poster.jpg":
        return True
    if u.startswith("/assets/images/products/fire-security-doors/architectural-steel-entry/"):
        return True
    if "/images/products/interior-doors/modern-pvc-wooden-door/detail-03-colors" in u:
        return True
    if any(u.startswith(p) for p in REAL_HOME_ALLOWED):
        return True
    if u.startswith("/assets/images/hero/") and any(k in u for k in LEGACY_HOME_BANNER):
        return rel_file == "index.html"
    return False

def is_generated_hero(u: str, rel_file: str, digest: str) -> bool:
    # performance/hero-density.cjs names each generated rendition by its own
    # encoded bytes. Never permit a generated filename in the source register.
    if rel_file != "index.html":
        return False
    m = re.fullmatch(r"/assets/images/hero/([a-z-]+)-([0-9a-f]{12})-(\d+)\.(webp|avif|jpg)", u)
    if not m or m[1] not in LEGACY_HOME_BANNER or m[2] != digest[:12]:
        return False
    mobile = m[1] == "visfurn-home-hero-mobile-walnut-panel-door"
    if mobile:
        return m[3] in {"1024", "1344"}
    return m[3] in {"2440", "3200"} and m[4] in {"webp", "avif"}

def is_allowed_dist_url(u: str, rel_file: str) -> bool:
    u_clean = u.replace("https://www.visfurn.com", "").replace("http://www.visfurn.com", "")
    if u_clean.startswith("/_media/v1/"):
        return True  # verified via build-media hash allowlist below
    return is_allowed_source_url(u_clean, rel_file)

IMG_ABS_RE = re.compile(r'(?:https?://www\.visfurn\.com)?(/(?:assets|factory-media|images|_media/v1)/[^\s"\'<>(),]+?\.(?:webp|avif|png|jpe?g|gif))', re.I)
IMG_REL_RE = re.compile(r'["\'(]((?:assets|factory-media|images)/[^\s"\'<>(),]+?\.(?:webp|avif|png|jpe?g|gif))', re.I)

def extract_urls(text: str) -> set:
    return set(IMG_ABS_RE.findall(text)) | {"/" + x for x in IMG_REL_RE.findall(text)}

def git_show_safe(sha: str, rel_path: str):
    res = subprocess.run(["git", "-C", str(REPO), "show", f"{sha}:{rel_path}"], capture_output=True, text=True)
    return res.stdout if res.returncode == 0 else None

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-sha", default="10543d9bd1c81347084e2fa891944998d8af074e")
    ap.add_argument("--write-reports", action="store_true")
    ap.add_argument("--require-dist", action="store_true")
    ap.add_argument("--task-id", default=os.getenv("OPS_TASK_ID"))
    args = ap.parse_args()
    if args.require_dist and not (REPO / "dist").is_dir():
        ap.error("Missing dist. Run npm run build first.")

    with open(AUDIT_OLD / "page-scope.csv", newline="", encoding="utf-8-sig") as f:
        historical_pages = {r["源码文件"] for r in csv.DictReader(f)}
    scope_htmls = public_html(REPO)
    if "index.html" not in scope_htmls:
        ap.error("Missing source homepage")

    # 1. Source scan (current HTML + all CSS/JS under assets/)
    src_residuals = []
    missing_rows = []
    jsonld_errors = []
    src_existing_rasters = set()

    for rel in scope_htmls:
        p = REPO / rel
        txt = p.read_text(encoding="utf-8", errors="ignore")
        urls = extract_urls(txt)
        for u in sorted(urls):
            if not is_allowed_source_url(u, rel):
                src_residuals.append((rel, u))
            fp = REPO / u.lstrip("/")
            if fp.exists():
                src_existing_rasters.add(u)
            else:
                base_txt = git_show_safe(args.base_sha, rel)
                in_base = bool(base_txt and u in base_txt)
                dist_fp = REPO / "dist" / u.lstrip("/")
                in_dist = dist_fp.exists()
                classification = "PRE_EXISTING_IN_BASELINE" if in_base else "NEWLY_INTRODUCED_MISSING"
                context = "json_ld_publisher_logo" if "visfurn-logo-door-v2-720" in u else "other_reference"
                missing_rows.append({
                    "page": rel,
                    "asset_url": u,
                    "context": context,
                    "present_in_baseline": in_base,
                    "exists_in_head_tree": False,
                    "exists_in_dist": in_dist,
                    "classification": classification,
                })
        for m in re.finditer(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', txt, re.I | re.S):
            try:
                json.loads(m.group(1))
            except Exception as e:
                jsonld_errors.append((rel, str(e)))

    for ext in ("*.css", "*.js"):
        for f in sorted((REPO / "assets").rglob(ext)):
            rel = str(f.relative_to(REPO))
            txt = f.read_text(encoding="utf-8", errors="ignore")
            for u in sorted(extract_urls(txt)):
                if not is_allowed_source_url(u, rel):
                    src_residuals.append((rel, u))
                fp = REPO / u.lstrip("/")
                if fp.exists():
                    src_existing_rasters.add(u)
                else:
                    missing_rows.append({
                        "page": rel,
                        "asset_url": u,
                        "context": "css_or_js",
                        "present_in_baseline": False,
                        "exists_in_head_tree": False,
                        "exists_in_dist": (REPO / "dist" / u.lstrip("/")).exists(),
                        "classification": "NEWLY_INTRODUCED_MISSING",
                    })

    # 2. Decode every referenced local raster asset in source tree
    def verify_raster(fp: pathlib.Path, u: str):
        raw = fp.read_bytes()
        if len(raw) < 32:
            return "file_too_small"
        if u.endswith(".avif"):
            return None if b"avif" in raw[:64] else "invalid_avif_header"
        if Image is not None:
            try:
                with Image.open(fp) as im:
                    im.verify()
                return None
            except Exception as e:
                return str(e)
        # Fallback magic-byte validation when Pillow is not installed (e.g. bare CI runner)
        if u.endswith(".webp"):
            return None if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP" else "invalid_webp_header"
        if u.endswith(".png"):
            return None if raw[:8] == b"\x89PNG\r\n\x1a\n" else "invalid_png_header"
        if u.endswith((".jpg", ".jpeg")):
            return None if raw[:2] == b"\xff\xd8" else "invalid_jpeg_header"
        return None

    digest_failures = []
    src_decode_failures = []
    for u in sorted(src_existing_rasters):
        if hashlib.sha256((REPO / u.lstrip("/")).read_bytes()).hexdigest() != REGISTER.get(u):
            digest_failures.append(("source", u))
        err = verify_raster(REPO / u.lstrip("/"), u)
        if err:
            src_decode_failures.append((u, err))

    # 3. Verify built dist/ output (all current HTML + CSS + JS + /_media/v1/ mapping)
    dist_dir = REPO / "dist"
    dist_checked = dist_dir.exists()
    dist_residuals = []
    dist_missing_new = []
    dist_media_decode_failures = []
    dist_media_checked = 0

    if dist_checked:
        # Compute allowed /_media/v1/<key>-<hash>-<w>.webp keys from allowed source files
        allowed_media_keys = {}
        for u in src_existing_rasters:
            fp = REPO / u.lstrip("/")
            if fp.exists():
                h = hashlib.sha256(fp.read_bytes()).hexdigest()[:12]
                allowed_media_keys.setdefault(h, set()).add(u)

        referenced_dist_media = set()
        public_files = set(scope_htmls) | set(public_html(dist_dir))
        public_files.update(f.relative_to(dist_dir).as_posix() for f in (dist_dir / "assets").rglob("*")
                            if f.suffix.lower() in {".js", ".css"})
        checked_raw = set()
        for rel in sorted(public_files):
            dp = dist_dir / rel
            if not dp.exists():
                dist_missing_new.append((rel, "HTML_MISSING_IN_DIST"))
                continue
            txt = dp.read_text(encoding="utf-8", errors="ignore")
            for u in sorted(extract_urls(txt)):
                if u.startswith("/_media/v1/"):
                    referenced_dist_media.add(u)
                    m_hash = re.search(r'-([0-9a-f]{12})-\d+\.webp$', u)
                    if not m_hash or not any(is_allowed_source_url(src, rel)
                                              for src in allowed_media_keys.get(m_hash.group(1), ())):
                        dist_residuals.append((rel, u))
                    if not (dist_dir / u.lstrip("/")).exists():
                        dist_missing_new.append((rel, u))
                else:
                    if not is_allowed_dist_url(u, rel):
                        dist_residuals.append((rel, u))
                    if not (dist_dir / u.lstrip("/")).exists():
                        if not any(r["page"] == rel and r["asset_url"] == u and r["present_in_baseline"]
                                   and r["context"] == "json_ld_publisher_logo" for r in missing_rows):
                            dist_missing_new.append((rel, u))
                    elif u not in checked_raw:
                        checked_raw.add(u)
                        digest = hashlib.sha256((dist_dir / u.lstrip("/")).read_bytes()).hexdigest()
                        if digest != REGISTER.get(u) and not is_generated_hero(u, rel, digest):
                            digest_failures.append(("dist", u))

        for u in sorted(referenced_dist_media):
            fp = dist_dir / u.lstrip("/")
            if fp.exists():
                dist_media_checked += 1
                err = verify_raster(fp, u)
                if err:
                    dist_media_decode_failures.append((u, err))

    # 4. Homepage Section 1 is byte-for-byte frozen except the owner's exact Dec23
    # approved public label change. Media, image counts, attributes and all other
    # markup must remain byte-for-byte identical to the registered baseline.
    orig_idx = git_show_safe(args.base_sha, "index.html")
    curr_idx = (REPO / "index.html").read_text(encoding="utf-8")
    sec_re = re.compile(r'(<section\b[^>]*class="[^"]*hero[^"]*"[^>]*>.*?</section>)', re.S | re.I)
    m1 = sec_re.search(orig_idx or "")
    m2 = sec_re.search(curr_idx)
    sec1_identical = bool(m1 and m2 and m1.group(1) == m2.group(1))
    old_label = '<p class="illustrative-visual-label">Illustrative planning visual</p>'
    new_label = '<p class="illustrative-visual-label">Door design inspiration</p>'
    expected_hero = ""
    if m1:
        baseline_hero = m1.group(1)
        if baseline_hero.count(old_label) == 1 and new_label not in baseline_hero:
            expected_hero = baseline_hero.replace(old_label, new_label, 1)
        elif baseline_hero.count(new_label) == 1 and old_label not in baseline_hero:
            expected_hero = baseline_hero
    sec1_protected_markup_identical = bool(
        m2 and expected_hero and m2.group(1) == expected_hero
        and old_label not in curr_idx
    )

    # No new uses of historical images, even elsewhere on the homepage.
    if orig_idx:
        for u in src_existing_rasters:
            if any(k in u for k in LEGACY_HOME_BANNER) and curr_idx.count(u) != orig_idx.count(u):
                src_residuals.append(("index.html", u))

    # 5. Original 87 ai-provenance.csv remaining rows & 94 non-home protected-scan.csv banner rows
    with open(AUDIT_OLD / "ai-provenance.csv", newline="", encoding="utf-8-sig") as f:
        ai_87 = [r for r in csv.DictReader(f) if r["state"] != "replaced"]
    ai_87_hits = []
    for r in ai_87:
        pg = r["page"].strip("/")
        cands = [REPO / (pg + ".html"), REPO / pg / "index.html"] if pg else [REPO / "index.html"]
        for c in cands:
            if c.exists() and r["old_src"] in c.read_text(encoding="utf-8", errors="ignore"):
                ai_87_hits.append((r["page"], r["old_src"]))

    with open(AUDIT_OLD / "protected-scan.csv", newline="", encoding="utf-8-sig") as f:
        prot_96 = [r for r in csv.DictReader(f) if r["独立扫描分类"] == "保护横幅/首图"]
    prot_94_hits = []
    for r in prot_96:
        pg = r["页面路径"]
        first_img = "/" + r["基线图片路径（含规格）"].splitlines()[0].lstrip("/")
        if pg == "/" and any(k in first_img for k in ("visfurn-home-hero-showroom", "visfurn-eco-wood-door-hero")):
            continue
        if first_img.startswith("/assets/images/about/wuji/"):
            continue
        pg_clean = pg.strip("/")
        cands = [REPO / (pg_clean + ".html"), REPO / pg_clean / "index.html"] if pg_clean else [REPO / "index.html"]
        for c in cands:
            if c.exists() and first_img in c.read_text(encoding="utf-8", errors="ignore"):
                prot_94_hits.append((pg, first_img))

    # 6. Verify all 24 unmatched SKU pages render a real body .vf-spec-card-panel and ZERO empty gallery stages
    sku_pages = sorted(
        p for p in (REPO / "products").rglob("*.html")
        if str(p.relative_to(REPO)).count("/") >= 2
        and "architectural-steel-security-entrance-door" not in str(p.relative_to(REPO))
    )
    unmatched_sku_failures = []
    empty_gallery_re = re.compile(r'<div[^>]+class="[^"]*(?:pdp-gallery-layout|pdp-main-stage|pdp-media)[^"]*"[^>]*>\s*(?:<div[^>]*>\s*</div>\s*)?</div>', re.I)
    for sp in sku_pages:
        rel_sp = str(sp.relative_to(REPO))
        raw_sp = sp.read_text(encoding="utf-8", errors="ignore")
        body_sp = raw_sp.split("<body", 1)[1] if "<body" in raw_sp else raw_sp
        if 'data-spec-module="true"' not in body_sp or 'class="vf-spec-card-panel"' not in body_sp:
            unmatched_sku_failures.append((rel_sp, "MISSING_BODY_SPEC_CARD_PANEL"))
        if empty_gallery_re.search(body_sp):
            unmatched_sku_failures.append((rel_sp, "EMPTY_GALLERY_CONTAINER"))

    new_missing = [r for r in missing_rows if r["classification"] != "PRE_EXISTING_IN_BASELINE"]
    preexisting_missing = [r for r in missing_rows if r["classification"] == "PRE_EXISTING_IN_BASELINE"]

    summary = {
        "dateBeijing": datetime.now(timezone(timedelta(hours=8))).date().isoformat(),
        "taskId": args.task_id,
        "baseSha": args.base_sha,
        "pagesScanned": len(scope_htmls),
        "outsideHistoricScope": sorted(set(scope_htmls) - historical_pages),
        "historicalPagesAbsent": sorted(historical_pages - set(scope_htmls)),
        "unregisteredOrChangedImages": len(digest_failures),
        "legacyHeroOnly": True,
        "homeTopBannerByteIdentical": sec1_identical,
        "homeTopBannerProtectedMarkupIdentical": sec1_protected_markup_identical,
        "original87AiProvenanceResiduals": len(ai_87_hits),
        "formerlyProtected94NonHomeBannerResiduals": len(prot_94_hits),
        "sourceTreeAiResiduals": len(src_residuals),
        "distBuildChecked": dist_checked,
        "distBuildAiResiduals": len(dist_residuals),
        "distMediaVariantsDecoded": dist_media_checked,
        "sourceRasterDecodeFailures": len(src_decode_failures),
        "distMediaDecodeFailures": len(dist_media_decode_failures),
        "newlyIntroducedMissingAssets": len(new_missing),
        "preExistingBaselineMissingAssets": len(preexisting_missing),
        "preExistingMissingUniquePaths": sorted(set(r["asset_url"] for r in preexisting_missing)),
        "distMissingAssetsExclPreExisting": len(dist_missing_new),
        "jsonLdParseErrors": len(jsonld_errors),
        "unmatchedSkuPagesChecked": len(sku_pages),
        "unmatchedSkuSpecModuleFailures": len(unmatched_sku_failures),
    }

    if args.write_reports:
        AUDIT_NEW.mkdir(parents=True, exist_ok=True)
        (AUDIT_NEW / "zero-ai-verification.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
        with open(AUDIT_NEW / "missing-assets-audit.csv", "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=["page", "asset_url", "context", "present_in_baseline", "exists_in_head_tree", "exists_in_dist", "classification"])
            w.writeheader()
            w.writerows(missing_rows)

    print(json.dumps(summary, indent=2))
    ok = (
        sec1_protected_markup_identical
        and not digest_failures
        and len(ai_87_hits) == 0
        and len(prot_94_hits) == 0
        and len(src_residuals) == 0
        and (not dist_checked or (len(dist_residuals) == 0 and len(dist_missing_new) == 0 and len(dist_media_decode_failures) == 0))
        and len(src_decode_failures) == 0
        and len(new_missing) == 0
        and len(jsonld_errors) == 0
        and len(sku_pages) == 24
        and len(unmatched_sku_failures) == 0
    )
    if not ok:
        print("FAIL DETAILS:", {"digest_failures": digest_failures[:10], "dist_missing": dist_missing_new[:10], "jsonld_errors": jsonld_errors[:10], "src_residuals": src_residuals[:10], "dist_residuals": dist_residuals[:10], "new_missing": new_missing[:10], "decode_fail": src_decode_failures[:10] + dist_media_decode_failures[:10], "unmatched_sku_failures": unmatched_sku_failures}, file=sys.stderr)
        sys.exit(1)
    print("PASS:", "source + dist" if dist_checked else "source only (dist not checked)",
          "image register, historical carousel, missing assets, JSON-LD and 24 SKU checks.")

if __name__ == "__main__":
    main()
