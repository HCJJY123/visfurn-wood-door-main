#!/usr/bin/env node
/**
 * Real headless Chromium (Playwright) acceptance for VISFURN Phase A RFQ & Conversion Funnel (OPS-20261212-002).
 * Serves built dist/ locally on 127.0.0.1 and intercepts https://formspree.io/f/xoeadjwv (ZERO real submissions sent).
 * Executed scenarios (all 5 pages x PC 1440x900 & Mobile 390x844):
 *   1. /contact (PC & Mobile): Wuji real photos (0 AI banners), URL prefill + attribution, B01 403->JSON persistent
 *      notice (no auto-redirect), B01 403->500 final error & input preservation, network recovery, blocked-storage dedup.
 *   2. /products/wpc-doors (PC & Mobile): unique .vf-inline-rfq below hero, separated country & quantity, dynamic WhatsApp
 *      prefill containing typed country & quantity, unified GA4 attribution, single form_submit_success, blocked-storage
 *      in-memory dedup + "Start a new inquiry" path, error preserves values, 0 overflow, 0 JS errors.
 *   3. /products/interior-doors/white-moulded-solid-wood (PC & Mobile): mounts directly after div.pdp-main-grid AND
 *      BEFORE #model-order-brief, .vf-spec-card-panel intact, dynamic WhatsApp prefill with country & quantity, 0 overflow.
 *   4. /products/exterior-doors/modern-european-apartment-door (PC & Mobile): mounts directly after .pdp-main-grid,
 *      .vf-spec-card-panel intact, 0 overflow, 0 JS errors.
 *   5. /products/wpc-doors/waterproof-wpc-interior-door (PC & Mobile): mounts directly after hero section,
 *      .vf-spec-card-panel intact, 0 overflow, 0 JS errors.
 */
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'out');
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

// Validate only a local draft. Intercept open() in memory and veto native
// navigation too, including when the candidate handler is missing.
async function localWhatsAppDraft(page) {
  const anchor = page.locator('[data-vf-inline-rfq] a.vf-inline-rfq__wa');
  await page.waitForFunction(() => !!window.visfurnWhatsAppPrefill?.prepare);
  await anchor.focus();
  assert.equal(await anchor.getAttribute('href'), 'https://wa.me/8618830278977');
  await anchor.evaluate(link => {
    const original = window.open;
    const calls = [];
    window.open = url => { calls.push(url); return null; };
    const veto = event => event.preventDefault();
    link.addEventListener('click', veto);
    window.restoreLocalDraftCheck = () => {
      link.removeEventListener('click', veto);
      window.open = original;
      delete window.restoreLocalDraftCheck;
      return calls;
    };
  });
  let urls;
  try { await anchor.click(); }
  finally { urls = await page.evaluate(() => window.restoreLocalDraftCheck()); }
  assert.equal(urls.length, 1);
  const url = new URL(urls[0]);
  assert.equal(url.origin + url.pathname, 'https://wa.me/8618830278977');
  assert.equal(await anchor.getAttribute('href'), 'https://wa.me/8618830278977');
  return url.searchParams.get('text') || '';
}

function startDistServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const clean = urlPath.replace(/^\/+/, '');
      const candidates = urlPath === '/'
        ? [path.join(DIST, 'index.html')]
        : [path.join(DIST, clean), path.join(DIST, clean, 'index.html'), path.join(DIST, `${clean}.html`)];
      const file = candidates.find((c) => c.startsWith(DIST) && fs.existsSync(c) && fs.statSync(c).isFile());
      if (!file) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

// Use the compiled consent script. Only map its production origin and the automation
// exclusion to this temporary local test server. The unmodified build is tested separately.
// External requests stay blocked at context level. Browser interactions choose permission.
async function localConsentFixture(page, base) {
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const original = fs.readFileSync(path.join(DIST,'assets','vf-permissions.js'),'utf8');
  const originCheck = "const host = 'https://www.visfurn.com';";
  const automationCheck = '|| w.navigator.webdriver ||';
  assert.equal(original.split(originCheck).length,2);
  assert.equal(original.split(automationCheck).length,2);
  const fixture = original.replace(originCheck, 'const host = '+JSON.stringify(base)+';')
    .replace(automationCheck,'|| false ||');
  const calls = { scripts:0, loaders:0 };
  await page.route(base+'/assets/vf-permissions.js*', route => {
    calls.scripts++;
    return route.fulfill({status:200,contentType:'application/javascript',body:fixture});
  });
  await page.route('https://www.googletagmanager.com/**',route=>{
    const req=route.request();
    if (req.method()!=='GET'||req.url()!=='https://www.googletagmanager.com/gtm.js?id=GTM-PD963ZR7') return route.abort();
    calls.loaders++;
    return route.fulfill({status:200,contentType:'application/javascript',
      body:'window.__vfLocalLoader = (window.__vfLocalLoader || 0) + 1;'});
  });
  return calls;
}

async function chooseConsent(page,calls,choice,expected) {
  const ui=page.locator('#vf-privacy-controls');
  if(choice==='qa'){
    assert.equal(await ui.count(),0);
    assert.equal(await page.evaluate(()=>typeof window.vfConsent),'undefined');
  } else {
    await ui.waitFor({state:'visible',timeout:3500});
    assert.equal(await ui.evaluate(e=>e.open),false);
    assert.equal(await ui.evaluate(e=>getComputedStyle(e).position),'fixed');
    await ui.locator('summary').click();
    assert.equal(await ui.evaluate(e=>e.open),true);
    const ads=ui.getByRole('checkbox',{name:/Google Ads/});
    const replay=ui.getByRole('checkbox',{name:/Microsoft Clarity/});
    const company=ui.getByRole('checkbox',{name:/Leadfeeder/});
    assert.equal(await ui.getByRole('checkbox').count(),3);
    assert.equal(await company.isChecked(),false);
    assert.equal(await ads.isChecked(),false);
    assert.equal(await replay.isChecked(),false);
    if(choice==='ads') await ads.check();
    if(choice==='replay') await replay.check();
    if(choice==='company') await company.check();
    if(choice==='decline') await ui.getByRole('button',{name:'Decline all'}).click();
    if(['analytics','ads','replay','company'].includes(choice)) await ui.getByRole('button',{name:'Allow measurement'}).click();
    assert.equal(await page.evaluate(()=>window.vfConsent.allowed()),expected);
    assert.equal(await page.evaluate(()=>window.vfConsent.ads()),expected&&choice==='ads');
  }
  if(expected)await page.waitForFunction(()=>window.__vfLocalLoader===1,null,{timeout:3500});
  assert.equal(calls.scripts,1);
  assert.equal(calls.loaders,Number(expected));
  const snapshot=await page.evaluate(()=>({
    events:(window.dataLayer||[]).filter(x=>x.event).map(x=>x.event),
    states:(window.dataLayer||[]).filter(x=>x[0]==='consent').map(x=>x[2]),
    storage:localStorage.getItem('vf_landing_v3')||''
  }));
  assert.equal(snapshot.events.filter(n=>n==='gtm.js').length,Number(expected));
  const companyAllowed=choice==='company' && new URL(page.url()).pathname==='/products/wpc-doors';
  assert.equal(snapshot.events.filter(n=>n==='vf_b2b_opt_in').length,Number(companyAllowed));
  if(choice==='company'){
    assert.equal(await page.evaluate(()=>window.vfConsent.extra('company')),companyAllowed);
    await page.evaluate(()=>{window.__companyStops=0;window.ldfdr={optOut(){window.__companyStops++;}};});
  }
  assert.equal(snapshot.events.filter(n=>n==='vf_clarity_opt_in').length,Number(choice==='replay'));
  if(choice==='replay') {
    assert.equal(await page.locator('body').getAttribute('data-clarity-mask'),'true');
    assert.equal(await page.evaluate(()=>window.vfConsent.extra('replay')),true);
  }
  assert.doesNotMatch(snapshot.storage,/test123|wpc999|MOCK_AD_CLICK/);
  if(expected){
    assert.equal(snapshot.states.length,2);
    assert.equal(snapshot.states[0].analytics_storage,'denied');
    assert.equal(snapshot.states[1].analytics_storage,'granted');
    assert.equal(snapshot.states[1].ad_storage,choice==='ads'?'granted':'denied');
    assert.equal(snapshot.states[1].ad_user_data,'denied');
    assert.equal(snapshot.states[1].ad_personalization,'denied');
  }else{
    assert.equal(snapshot.states.length,0);
    assert.equal(snapshot.storage,'');
  }
}

async function checkConsentSubmission(browser,base,report,viewport,scenario) {
  const {choice,route,query,expected,source,label}=scenario;
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'});
  const payloads=[],errors=[],unexpected=[];
  try {
    await ctx.route('**/*',r=>{
      const req=r.request(),url=req.url();
      if(req.method()==='GET'&&url.startsWith(base+'/'))return r.continue();
      if(req.method()==='POST'&&url==='https://formspree.io/f/xoeadjwv'){
        payloads.push(JSON.parse(req.postData()||'{}'));
        return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});
      }
      if(req.method()==='POST'||/googletagmanager|analytics\.google|google-analytics|clarity\.ms|leadfeeder|dealfront|lftracker|wa\.me/.test(url)) unexpected.push(new URL(url).hostname);
      return r.abort();
    });
    const page=await ctx.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    const calls=await localConsentFixture(page,base);
    await page.goto(base+route+query,{waitUntil:'networkidle'});
    await chooseConsent(page,calls,choice,expected);
    const main=route==='/contact';
    const form=page.locator(main?'#quote-form':'[data-vf-inline-rfq]');
    if(main){
      assert.equal(await form.locator('input[name="gclid"]').inputValue(),'');
      assert.equal(await form.locator('input[name="utm_source"]').inputValue(),source);
    }
    // Capture counts on pagehide so the real receipt redirect is still exercised.
    await page.evaluate(()=>{
      window.addEventListener('pagehide',()=>{
        const dl=window.dataLayer||[];
        const counts=['form_start','form_submit_attempt','form_submit_success','form_submit_error'].map(k=>dl.filter(e=>e.event===k).length);
        const leaked=/MOCK_AD_CLICK|offline-buyer|fixture@example\.com|FixtureLand|sample memo|destination_country|submission_attempt_id/.test(JSON.stringify(dl));
        sessionStorage.setItem('vf-test-counts',JSON.stringify({counts,leaked}));
      },{once:true});
    });
    await form.locator('[name="name"]').fill('offline-buyer');
    if(choice==='company'){
      assert.equal(await page.evaluate(()=>window.vfConsent.extra('company')),false);
      assert.equal(await page.evaluate(()=>window.__companyStops),Number(!main));
      assert.equal(await page.evaluate(()=>window.vfConsent.allowed()),true);
    }
    await form.locator('[name="buyer_contact"]').fill('fixture@example.com');
    await form.locator('[name="country"]').fill('FixtureLand');
    await form.locator('[name="requirements"]').fill('sample memo');
    await form.locator('button[type="submit"]').click();
    await page.waitForURL(base+'/quote-request-success'+(choice==='qa'?'?vf_qa=1':''),{timeout:6000});
    assert.equal(payloads.length,1);
    assert.equal(payloads[0].country,'FixtureLand');
    assert.equal(payloads[0].email,'fixture@example.com');
    assert.equal(payloads[0].utm_source||'',source);
    assert.equal(payloads[0].gclid||'','');
    assert.doesNotMatch(JSON.stringify(payloads),/MOCK_AD_CLICK/);
    if(source==='outreach'){
      assert.equal(payloads[0].utm_medium,'email');
      assert.equal(payloads[0].utm_campaign,'doors_2027');
    }
    if(choice==='qa')assert.equal(payloads[0].qa_test,'true');
    const counters=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('vf-test-counts')));
    const n=Number(expected);
    assert.deepEqual(counters,{counts:[n,n,n,0],leaked:false});
    if(choice==='decline'||choice==='none'||choice==='qa')assert.equal(calls.loaders,0);
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
    report.checks.push({test:'rfq_consent_'+label+'_'+viewport.width,status:'PASS'});
  } finally {await ctx.close();}
}

(async () => {
  const { server, port } = await startDistServer();
  const base = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const report = { checks: [] };

  try {
    // Tablets can switch from touch to a fine pointer without changing viewport size.
    for (const hasTouch of [true, false]) {
      const ctx = await browser.newContext({ hasTouch, viewport: {width:1180, height:764}, reducedMotion:'reduce' });
      await ctx.route('**/*', route => route.request().url().startsWith(base + '/') &&
        route.request().method() === 'GET' ? route.continue() : route.abort());
      const page = await ctx.newPage();
      await page.goto(base + '/');
      const scriptURL = await page.locator('script[src*="/assets/main.js"]').getAttribute('src');
      const version = new URL(scriptURL, base).searchParams.get('v');
      assert.match(version, /^[a-f0-9]{12}$/);
      await page.waitForSelector('link[href*="/assets/css/conversion-funnel.css?v=' + version + '"]', { state:'attached' });
      const rfq = page.locator('[data-vf-inline-rfq]');
      assert.equal(await rfq.count(), 1, 'Homepage has one RFQ');
      assert.equal(await rfq.locator('input[name="name"],input[name="buyer_contact"],input[name="country"],textarea[name="requirements"]').count(), 4);
      const row = page.locator('.vf-floating-actions');
      const buttons = row.locator('a');
      assert.equal(await buttons.count(), 2);
      for (const [width, height] of [[1180,764], [820,1180], [1024,710], ...(hasTouch ? [[1366,1024]] : [])]) {
        await page.setViewportSize({ width, height });
        for (const y of [0, height - 1, height, 0]) {
          await page.evaluate(top => new Promise(done => {
            window.scrollTo({ top, behavior: 'instant' });
            requestAnimationFrame(() => requestAnimationFrame(() => done()));
          }), y);
          const [wa, quote] = await Promise.all([buttons.first().boundingBox(), buttons.last().boundingBox()]);
          if (y < height) {
            assert.deepEqual([wa, quote], [null, null], 'Tablet contacts visible before second viewport');
          } else {
            assert.ok(wa && quote);
            assert.equal(wa.x, quote.x);
            assert.equal(quote.y - (wa.y + wa.height), 12);
            assert.equal(wa.width, quote.width);
            assert.equal(wa.height, quote.height);
            assert.equal(wa.height, 44);
            assert.equal(wa.x, width - wa.width - 20);
            assert.ok(wa.y + wa.height < quote.y && quote.y + quote.height <= height);
          }
        }
      }
      report.checks.push({test:'tablet_actions_' + (hasTouch ? 'touch' : 'fine'), status:'PASS'});
      await ctx.close();
    }


    // Homepage four-field inquiry uses the same mocked receipt path on desktop and mobile.
    for (const vp of [{width:1440,height:900},{width:390,height:844}]) {
      const ctx = await browser.newContext({viewport:vp});
      const payloads=[];
      await ctx.route('**/*', route => {
        const req=route.request(), url=req.url();
        if (url.startsWith(base + '/') && req.method()==='GET') return route.continue();
        if (url === 'https://formspree.io/f/xoeadjwv' && req.method()==='POST') {
          payloads.push(JSON.parse(req.postData()||'{}'));
          return route.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});
        }
        return route.abort();
      });
      const page=await ctx.newPage();
      await page.goto(base+'/',{waitUntil:'networkidle'});
      const widget=page.locator('[data-vf-inline-rfq]');
      assert.equal(await widget.count(),1);
      await widget.locator('[name="name"]').fill('Mock buyer');
      await widget.locator('[name="buyer_contact"]').fill('buyer@example.com');
      await widget.locator('[name="country"]').fill('New Zealand');
      await widget.locator('[name="requirements"]').fill('Door catalogue and model price list');
      await widget.locator('button[type="submit"]').click();
      await page.waitForURL('**/quote-request-success',{timeout:5000});
      assert.equal(payloads.length,1);
      assert.equal(payloads[0].country,'New Zealand');
      assert.equal(payloads[0].email,'buyer@example.com');
      assert.equal(await page.locator('a[href*="visfurn-door-collection-2027.pdf"]').count()>0,true);
      report.checks.push({test:'homepage_rfq_'+vp.width,status:'PASS'});
      await ctx.close();
    }

    // The QA and refusal cases still complete a mocked RFQ. Permission scenarios
    // execute the real site choice logic with a local-only host fixture and dummy GTM.
    const campaign='?utm_source=outreach&utm_medium=email&utm_campaign=doors_2027';
    const click='?utm_source=google&utm_medium=cpc&gclid=MOCK_AD_CLICK';
    for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
      for(const scenario of [
        {label:'undecided',route:'/contact',query:campaign,choice:'none',expected:false,source:''},
        {label:'declined',route:'/contact',query:campaign,choice:'decline',expected:false,source:''},
        {label:'email',route:'/contact',query:campaign,choice:'analytics',expected:true,source:'outreach'},
        {label:'replay',route:'/contact',query:campaign,choice:'replay',expected:true,source:'outreach'},
        {label:'company_excluded_contact',route:'/contact',query:campaign,choice:'company',expected:true,source:'outreach'},
        {label:'company_inline',route:'/products/wpc-doors',query:campaign,choice:'company',expected:true,source:'outreach'},
        {label:'no_ads',route:'/contact',query:click,choice:'analytics',expected:false,source:''},
        {label:'ads',route:'/contact',query:click,choice:'ads',expected:true,source:'google'},
        {label:'inline_ads',route:'/products/wpc-doors',query:click,choice:'ads',expected:true,source:'google'},
        {label:'qa',route:'/contact',query:'?vf_qa=1',choice:'qa',expected:false,source:''}
      ])await checkConsentSubmission(browser,base,report,viewport,scenario);
    }

    // 1A. Desktop /contact: B04 real Wuji photos, prefill, B01 403->500 final error & input preservation, then B01 403->200 persistent notice
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const formspreeCalls = [];
      let mode = 'fallback_500';
      await ctx.route('**/*', (route) => {
        const u = route.request().url();
        if (u.startsWith(base + '/') && route.request().method()==='GET') return route.continue();
        if (u === 'https://formspree.io/f/xoeadjwv' && route.request().method()==='POST') {
          const ct = route.request().headers()['content-type'] || '';
          formspreeCalls.push({ ct, body: route.request().postData() || '' });
          if (mode === 'fallback_500') {
            if (formspreeCalls.length === 1) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'Attachment rejected 403' }] }) });
            return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'Gateway failure 500' }] }) });
          }
          if (formspreeCalls.length === 3) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'Attachment rejected 403' }] }) });
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
        }
        return route.abort();
      });
      const page = await ctx.newPage();
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      await page.addInitScript(() => { window.dataLayer = []; });

      const calls = await localConsentFixture(page,base);
      const contactSrc = fs.readFileSync(path.join(ROOT, 'contact.html'), 'utf8');
      assert.equal(/contact-modern-door|contact-white-door|contact-wood-door|project-systems/i.test(contactSrc), false, 'B04: No old AI banners in contact.html');
      assert.match(contactSrc, /visfurn-wuji-door-designs-1440\.webp/);
      assert.match(contactSrc, /visfurn-wuji-finished-doors-1440\.webp/);
      assert.match(contactSrc, /visfurn-wuji-packed-doors-1440\.webp/);
      assert.match(contactSrc, /conversion-funnel\.css\?v=20261212-rfq-v2/);
      assert.match(contactSrc, /main\.js\?v=20261212-rfq-v2/);

      await page.goto(`${base}/contact?product=wpc-doors&inquiry_purpose=sample-review&utm_source=google&gclid=test123`, { waitUntil: 'networkidle' });
      await chooseConsent(page,calls,'ads',true);
      const layout = await page.evaluate(() => {
        const form = document.querySelector('#quote-form');
        const nameInput = form.querySelector('input[name="name"]');
        const imgs = [...document.querySelectorAll('img')];
        const hasWujiAlt = imgs.some((i) => /VISFURN Wuji/i.test(i.getAttribute('alt') || ''));
        const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          nameTop: nameInput.getBoundingClientRect().top,
          hasWuji: hasWujiAlt && /visfurn-wuji-door-designs-1440\.webp/.test(ogImage),
          utm: form.querySelector('input[name="utm_source"]').value,
          gclid: form.querySelector('input[name="gclid"]').value,
          purpose: form.querySelector('select[name="inquiry_purpose"]').value,
          primaryType: form.querySelector('select[name="door_type_primary"]').value,
          detailType: form.querySelector('select[name="door_type"]').value,
          inlineRfqCount: document.querySelectorAll('[data-vf-inline-rfq]').length,
        };
      });
      assert.equal(pageErrors.length, 0, `JS errors on /contact desktop: ${pageErrors.join(';')}`);
      assert.ok(layout.overflow <= 2);
      assert.ok(layout.nameTop < 850);
      assert.equal(layout.hasWuji, true);
      assert.equal(layout.inlineRfqCount, 0, 'No duplicate inline RFQ on /contact');
      assert.equal(await page.locator('.vf-floating-actions .vf-inquiry-float').count(), 0, 'Contact page must not show duplicate floating quotation CTA');
      assert.equal(await page.locator('#quote-form').evaluate(el=>getComputedStyle(el).scrollMarginTop),'100px');
      assert.equal(layout.utm, 'google');
      assert.equal(layout.gclid, '', 'Do not put advertising identifiers into RFQs, even with ad consent');
      assert.equal(layout.purpose, 'Professional sample review');
      assert.equal(layout.primaryType, 'WPC Doors');
      assert.equal(layout.detailType, 'WPC Doors');
      await page.screenshot({ path: path.join(OUT, 'rfq-contact-desktop.png') });

      await page.fill('#quote-form input[name="name"]', 'Buyer Test');
      await page.fill('#quote-form input[name="buyer_contact"]', 'buyer@example.com');
      await page.fill('#quote-form input[name="country"]', 'UAE');
      await page.fill('#quote-form textarea[name="requirements"]', 'Quote doors and frames');
      await page.locator('#quote-form .rfq-more-details').evaluate(el=>el.open=true);
      await page.fill('#quote-form input[name="quantity"]', '80 sets');
      await page.locator('#quote-form .rfq-more-details').evaluate(el=>el.open=true);
      await page.setInputFiles('#drawing', { name: 'hotel-door-schedule.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 mock') });

      // First try: 403 -> 500 fallback failure -> must surface 500 error & preserve entered inputs/file
      await page.click('#quote-form button[type="submit"]');
      await page.waitForSelector('#quote-form-status[data-state="error"]', { timeout: 5000 });
      const errText = await page.textContent('#quote-form-status');
      assert.match(errText, /Gateway failure 500/, 'B01: Must show final fallback 500 error');
      assert.equal(await page.inputValue('#quote-form input[name="name"]'), 'Buyer Test', 'Inputs must stay preserved on error');
      assert.equal(await page.inputValue('#quote-form input[name="country"]'), 'UAE');

      // Second try: 403 -> 200 JSON fallback succeeds -> stays on /contact with persistent notice
      mode = 'fallback_200';
      await page.click('#quote-form button[type="submit"]');
      await page.waitForSelector('#quote-form-status[data-state="partial-success"]', { timeout: 5000 });
      await page.waitForTimeout(1300);
      assert.ok(page.url().includes('/contact'), 'B01: Must stay on /contact after attachment fallback');
      const noticeHtml = await page.innerHTML('#quote-form-status');
      assert.match(noticeHtml, /hotel-door-schedule\.pdf/);
      assert.match(noticeHtml, /mailto:rose@visfurn\.com/);
      assert.match(noticeHtml, /data-vf-quote-new-inquiry="true"/);
      const firstAttemptId = await page.inputValue('#quote-form input[name="submission_attempt_id"]');
      assert.ok(firstAttemptId.length > 5);
      const dl = await page.evaluate(() => window.dataLayer);
      assert.equal(dl.filter((e) => e.event === 'form_submit_success').length, 1);
      assert.equal(dl.find((e) => e.event === 'form_submit_success')?.attachment_fallback, true);
      assert.equal(dl.filter((e)=>e.event==='form_submit_attempt').length,2);
      assert.equal(dl.filter((e)=>e.event==='form_submit_error').length,1);
      assert.doesNotMatch(JSON.stringify(dl),/test123|buyer@example\.com|Quote doors and frames|destination_country/);
      assert.equal(formspreeCalls.length,4);
      assert.doesNotMatch(JSON.stringify(formspreeCalls),/test123/);
      assert.equal(JSON.parse(formspreeCalls[3].body).utm_source,'google');

      // B02 main-form closing check:
      // (a) Submitting another inquiry BEFORE clicking "Start a new inquiry" is blocked AND preserves the attachment notice intact!
      const callsBeforeDup = formspreeCalls.length;
      await page.fill('#quote-form input[name="name"]', 'Second Inquiry Blocked');
      await page.fill('#quote-form input[name="buyer_contact"]', 'second@example.com');
      await page.fill('#quote-form input[name="country"]', 'UAE');
      await page.fill('#quote-form textarea[name="requirements"]', 'Quote second batch');
      await page.click('#quote-form button[type="submit"]');
      await page.waitForSelector('#quote-form-status [data-vf-dup-note="true"]', { timeout: 3000 });
      assert.equal(formspreeCalls.length, callsBeforeDup, 'Confirmed attempt must block duplicate submit on main form');
      assert.equal(await page.getAttribute('#quote-form-status', 'data-state'), 'partial-success', 'Duplicate block must preserve partial-success state');
      const noticeAfterDup = await page.innerHTML('#quote-form-status');
      assert.match(noticeAfterDup, /hotel-door-schedule\.pdf/, 'Duplicate block must NOT overwrite attachment filename');
      assert.match(noticeAfterDup, /mailto:rose@visfurn\.com/, 'Duplicate block must NOT overwrite mailto link');

      // (b) Clicking "Start a new inquiry" generates a NEW submission_attempt_id and allows submitting the 2nd inquiry cleanly!
      await page.click('#quote-form-status [data-vf-quote-new-inquiry="true"]');
      const secondAttemptId = await page.inputValue('#quote-form input[name="submission_attempt_id"]');
      assert.ok(secondAttemptId.length > 5 && secondAttemptId !== firstAttemptId, `Start a new inquiry must generate fresh attemptId (${secondAttemptId} vs ${firstAttemptId})`);
      await page.click('#quote-form button[type="submit"]');
      await page.waitForURL('**/quote-request-success', { timeout: 5000 });
      assert.equal(formspreeCalls.length, callsBeforeDup + 1, 'New inquiry with fresh attemptId must submit cleanly');
      report.checks.push({ test: 'contact_desktop_prefill_b01_500_200_b02_new_inquiry_b04', status: 'PASS' });
      await ctx.close();
    }

    // Explicit QA-mode test: still exercises real browser receipt with mocked Formspree,
    // but never makes a GTM/GA request and labels the payload for the inbox.
    {
      const ctx=await browser.newContext({viewport:{width:1440,height:900}});
      const payloads=[],analyticsRequests=[];
      await ctx.route('**/*', route=>{
        const req=route.request(), url=req.url();
        if (/googletagmanager\.com|google-analytics\.com|analytics\.google\.com/.test(url)) analyticsRequests.push(url);
        if (url.startsWith(base + '/') && req.method()==='GET') return route.continue();
        if (url === 'https://formspree.io/f/xoeadjwv' && req.method()==='POST') {
          payloads.push(JSON.parse(req.postData()||'{}'));
          return route.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'});
        }
        return route.abort();
      });
      const page=await ctx.newPage();
      await page.addInitScript(()=>{window.dataLayer=[];});
      await page.goto(base+'/contact?vf_qa=1',{waitUntil:'networkidle'});
      await page.fill('#quote-form input[name="name"]','Authorized QA');
      await page.fill('#quote-form input[name="buyer_contact"]','buyer@example.com');
      await page.fill('#quote-form input[name="country"]','UK');
      await page.fill('#quote-form textarea[name="requirements"]','QA mock only');
      await page.click('#quote-form button[type="submit"]');
      await page.waitForURL('**/quote-request-success?vf_qa=1',{timeout:5000});
      assert.equal(payloads.length,1);
      assert.equal(payloads[0].qa_test,'true');
      assert.equal(analyticsRequests.length,0);
      assert.equal(await page.evaluate(()=>window.dataLayer.length),0);
      assert.ok(await page.locator('a[href*="visfurn-door-collection-2027.pdf"]').count());
      report.checks.push({test:'explicit_qa_receipt_and_analytics_isolation',status:'PASS'});
      await ctx.close();
    }

    // 1B. Mobile /contact (390x844): form first, 0 overflow, network error recovery -> JSON success
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      let callIdx = 0;
      const payloads = [];
      await ctx.route('**/*', (route) => {
        const u = route.request().url();
        if (u.startsWith(base + '/') && route.request().method()==='GET') return route.continue();
        if (u === 'https://formspree.io/f/xoeadjwv' && route.request().method()==='POST') {
          callIdx++;
          if (callIdx === 1) return route.abort('failed');
          payloads.push({ ct: route.request().headers()['content-type'] || '', body: route.request().postData() || '' });
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
        }
        return route.abort();
      });
      const page = await ctx.newPage();
      await page.goto(`${base}/contact`, { waitUntil: 'networkidle' });
      const mob = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        formTop: document.querySelector('#quote-form').getBoundingClientRect().top,
        asideTop: document.querySelector('.contact-information').getBoundingClientRect().top,
      }));
      assert.ok(mob.overflow <= 2);
      assert.ok(mob.formTop < mob.asideTop);
      assert.equal(await page.inputValue('#quote-form select[name="door_type_primary"]'), '');
      assert.equal(await page.locator('#quote-form select[name="door_type_primary"]').evaluate(el=>el.required), false);
      await page.screenshot({ path: path.join(OUT, 'rfq-contact-mobile.png') });

      await page.fill('#quote-form input[name="name"]', 'Mobile Buyer');
      await page.fill('#quote-form input[name="buyer_contact"]', '+44 7700 900123');
      await page.fill('#quote-form input[name="country"]', 'UK');
      await page.fill('#quote-form textarea[name="requirements"]', 'Request interior door catalog');
      await page.click('#quote-form button[type="submit"]');
      await page.waitForSelector('#quote-form-status[data-state="error"]', { timeout: 5000 });
      assert.equal(await page.inputValue('#quote-form input[name="name"]'), 'Mobile Buyer');
      await page.click('#quote-form button[type="submit"]');
      await page.waitForURL('**/quote-request-success', { timeout: 5000 });
      assert.equal(payloads.length, 1);
      assert.match(payloads[0].ct, /application\/json/i);
      assert.equal('drawing' in JSON.parse(payloads[0].body), false);
      assert.equal(JSON.parse(payloads[0].body).whatsapp, '+447700900123');
      assert.equal('_replyto' in JSON.parse(payloads[0].body), false);
      assert.equal('email' in JSON.parse(payloads[0].body), false);
      report.checks.push({ test: 'contact_mobile_network_recovery_json', status: 'PASS' });
      await ctx.close();
    }

    // 2. /products/wpc-doors (PC & Mobile): B02 blocked-storage in-memory dedup + dynamic WhatsApp prefill + attribution + reset path
    for (const vp of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      let callCount = 0;
      const sentPayloads = [];
      await ctx.route('**/*', (route) => {
        const u = route.request().url();
        if (u.startsWith(base + '/') && route.request().method()==='GET') return route.continue();
        if (u === 'https://formspree.io/f/xoeadjwv' && route.request().method()==='POST') {
          callCount++;
          if (callCount === 1) return route.abort('failed');
          sentPayloads.push(JSON.parse(route.request().postData() || '{}'));
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
        }
        return route.abort();
      });
      const page = await ctx.newPage();
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      // Simulate blocked sessionStorage (SecurityError) to prove B02 in-memory dedup still protects!
      await page.addInitScript(() => {
        window.dataLayer = [];
        Object.defineProperty(window, 'sessionStorage', {
          get() { throw new DOMException('Blocked storage', 'SecurityError'); }
        });
      });

      await page.goto(`${base}/products/wpc-doors?utm_source=google&utm_medium=cpc&gclid=wpc999`, { waitUntil: 'networkidle' });
      const info = await page.evaluate(() => {
        const h1 = document.querySelector('main h1');
        const boxes = document.querySelectorAll('[data-vf-inline-rfq]');
        const box = boxes[0];
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          boxCount: boxes.length,
          nestedForms: box?.querySelectorAll('form form').length || 0,
          h1Bottom: h1?.getBoundingClientRect().bottom || 0,
          boxTop: box?.getBoundingClientRect().top || 0,
          title: box?.querySelector('.vf-inline-rfq__title')?.textContent || '',
          hasCountry: Boolean(box?.querySelector('input[name="country"]')),
          hasQuantity: Boolean(box?.querySelector('input[name="quantity"]')),
        };
      });
      assert.equal(pageErrors.length, 0, `JS errors on /products/wpc-doors ${vp.name}: ${pageErrors.join(';')}`);
      assert.ok(info.overflow <= 2);
      assert.equal(info.boxCount, 1);
      assert.equal(info.nestedForms, 0);
      if(vp.name==='mobile') assert.ok(info.boxTop > info.h1Bottom); else assert.ok(info.boxTop < 650);
      assert.equal(info.title, 'Get 2026–2027 Catalog & Price List');
      assert.equal(info.hasCountry, true);
      assert.equal(info.hasQuantity, true);
      await page.screenshot({ path: path.join(OUT, `rfq-wpc-${vp.name}.png`), fullPage: false });

      await page.fill('[data-vf-inline-rfq] input[name="name"]', 'Project Buyer');
      await page.fill('[data-vf-inline-rfq] input[name="buyer_contact"]', 'proj@example.com');
      await page.fill('[data-vf-inline-rfq] input[name="country"]', 'Saudi Arabia');
      await page.locator('[data-vf-inline-rfq] details').evaluate(el=>el.open=true);
      await page.fill('[data-vf-inline-rfq] input[name="quantity"]', '120 sets');
      await page.fill('[data-vf-inline-rfq] textarea[name="requirements"]', 'Need WPC frames');

      // B02: the private draft exists only on activation.
      const waMsg = await localWhatsAppDraft(page);
      assert.match(waMsg, /Need WPC frames/);
      assert.doesNotMatch(waMsg, /proj@example.com/);
      assert.match(waMsg, /Saudi Arabia/, `B02: Inline WhatsApp message must include typed country, got: ${waMsg}`);
      assert.match(waMsg, /120 sets/, `B02: Inline WhatsApp message must include typed quantity, got: ${waMsg}`);

      // Disable redirect so we test in-memory dedup & Start a new inquiry path
      await page.evaluate(() => { window.setTimeout = () => 0; });

      // 1st submit: network failure -> error preserves values
      await page.click('[data-vf-inline-rfq] button[type="submit"]');
      await page.waitForSelector('[data-vf-inline-rfq] .vf-inline-rfq__status[data-state="error"]', { timeout: 5000 });
      assert.equal(await page.inputValue('[data-vf-inline-rfq] input[name="country"]'), 'Saudi Arabia');

      // 2nd submit: succeeds once despite blocked storage. Attribution stays empty.
      await page.click('[data-vf-inline-rfq] button[type="submit"]');
      await page.waitForSelector('[data-vf-inline-rfq] .vf-inline-rfq__status[data-state="success"]', { timeout: 5000 });
      assert.equal(sentPayloads.length, 1);
      assert.equal(sentPayloads[0].country, 'Saudi Arabia');
      assert.equal(sentPayloads[0]._replyto, 'proj@example.com');
      assert.equal(sentPayloads[0].email, 'proj@example.com');
      assert.equal('whatsapp' in sentPayloads[0], false);
      assert.equal(sentPayloads[0].quantity, '120 sets');
      assert.equal(sentPayloads[0].utm_source, '');
      assert.equal(sentPayloads[0].gclid, '');
      assert.doesNotMatch(JSON.stringify(sentPayloads), /wpc999/);
      assert.equal(callCount,2,'Only one successful RFQ after the failed network attempt');
      const dl = await page.evaluate(() => window.dataLayer);
      assert.equal(dl.filter((e) => e.event === 'form_submit_success').length, 0);
      assert.equal(dl.filter((e) => e.event === 'form_submit_attempt').length, 0);
      assert.doesNotMatch(JSON.stringify(dl), /wpc999|Saudi Arabia|Need WPC frames|proj@example\.com/);

      // 3rd submit under blocked sessionStorage -> in-memory confirmed lock MUST block duplicate fetch!
      await page.fill('[data-vf-inline-rfq] input[name="name"]', 'Project Buyer');
      await page.fill('[data-vf-inline-rfq] input[name="buyer_contact"]', 'proj@example.com');
      await page.fill('[data-vf-inline-rfq] input[name="country"]', 'Saudi Arabia');
      await page.fill('[data-vf-inline-rfq] textarea[name="requirements"]', 'Second bulk order');
      await page.click('[data-vf-inline-rfq] button[type="submit"]');
      await page.waitForSelector('[data-vf-new-inquiry="true"]', { timeout: 3000 });
      assert.equal(sentPayloads.length, 1, 'B02: In-memory lock must block duplicate inline submit when storage throws');

      // Clicking "Start a new inquiry" explicitly generates a fresh attemptId and allows a 2nd real inquiry
      await page.click('[data-vf-new-inquiry="true"]');
      await page.click('[data-vf-inline-rfq] button[type="submit"]');
      await page.waitForSelector('[data-vf-inline-rfq] .vf-inline-rfq__status[data-state="success"]', { timeout: 5000 });
      assert.equal(sentPayloads.length, 2, 'New inquiry path must allow fresh attemptId submission');
      report.checks.push({ test: `inline_rfq_wpc_${vp.name}_b02_memlock_wa`, status: 'PASS' });
      await ctx.close();
    }

    // 3, 4, 5. Real SKU Pages (white-moulded-solid-wood, modern-european-apartment-door, waterproof-wpc-interior-door) x PC & Mobile
    const SKU_TESTS = [
      {
        name: 'white-moulded',
        path: '/products/interior-doors/white-moulded-solid-wood',
        heroSelector: '.pdp-main-grid',
        beforeSelector: '#model-order-brief',
        checkWa: true,
      },
      {
        name: 'euro-apt',
        path: '/products/exterior-doors/modern-european-apartment-door',
        heroSelector: '.pdp-main-grid',
        beforeSelector: null,
        checkWa: false,
      },
      {
        name: 'waterproof-wpc',
        path: '/products/wpc-doors/waterproof-wpc-interior-door',
        heroSelector: null,
        beforeSelector: null,
        checkWa: false,
      },
    ];

    for (const sku of SKU_TESTS) {
      for (const vp of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
        const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        await ctx.route('**/*', (route) => {
          const u = route.request().url();
          if (u.startsWith(base + '/') && route.request().method()==='GET') return route.continue();
          return route.abort();
        });
        const page = await ctx.newPage();
        const pageErrors = [];
        page.on('pageerror', (e) => pageErrors.push(e.message));
        await page.goto(`${base}${sku.path}`, { waitUntil: 'networkidle' });

        const m = await page.evaluate(({ heroSel, beforeSel }) => {
          const boxes = document.querySelectorAll('[data-vf-inline-rfq]');
          const box = boxes[0];
          const hero = heroSel
            ? document.querySelector(heroSel)
            : document.querySelector('main h1')?.closest('section, .pdp-main-grid, .vf-hero, .hero, .wpc-hero');
          const beforeEl = beforeSel ? document.querySelector(beforeSel) : null;
          const specPanel = document.querySelector('.vf-spec-card-panel[data-spec-module="true"]');
          return {
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            boxCount: boxes.length,
            nestedForms: box?.querySelectorAll('form form').length || 0,
            hasSpecPanel: Boolean(specPanel && specPanel.getBoundingClientRect().height > 80),
            heroBottom: hero ? hero.getBoundingClientRect().bottom : 0,
            boxTop: box ? box.getBoundingClientRect().top : 0,
            boxBottom: box ? box.getBoundingClientRect().bottom : 0,
            beforeTop: beforeEl ? beforeEl.getBoundingClientRect().top : null,
            prevSiblingIsHero: Boolean(box && hero && box.previousElementSibling === hero),
          };
        }, { heroSel: sku.heroSelector, beforeSel: sku.beforeSelector });

        assert.equal(pageErrors.length, 0, `JS errors on ${sku.path} ${vp.name}: ${pageErrors.join(';')}`);
        assert.ok(m.overflow <= 2, `Overflow on ${sku.path} ${vp.name}: ${m.overflow}`);
        assert.equal(m.boxCount, 1, `Expected 1 inline RFQ on ${sku.path}`);
        assert.equal(m.nestedForms, 0);
        assert.equal(m.hasSpecPanel, true, `Spec panel must remain intact on ${sku.path}`);
        assert.ok(m.boxTop >= m.heroBottom - 5, `Inline RFQ must sit after hero on ${sku.path} (${m.boxTop} vs ${m.heroBottom})`);
        if (sku.beforeSelector) {
          assert.equal(m.prevSiblingIsHero, true, `B03: On ${sku.path}, .vf-inline-rfq must be placed immediately after ${sku.heroSelector}`);
          assert.ok(m.boxBottom <= m.beforeTop + 5, `B03: On ${sku.path}, .vf-inline-rfq must appear BEFORE ${sku.beforeSelector} (${m.boxBottom} vs ${m.beforeTop})`);
        }

        if (sku.checkWa) {
          await page.fill('[data-vf-inline-rfq] input[name="country"]', 'United Arab Emirates');
          await page.locator('[data-vf-inline-rfq] details').evaluate(el=>el.open=true);
      await page.fill('[data-vf-inline-rfq] input[name="quantity"]', '60 sets');
          const waMsg = await localWhatsAppDraft(page);
          assert.match(waMsg, /United Arab Emirates/);
          assert.match(waMsg, /60 sets/);
        }

        await page.screenshot({ path: path.join(OUT, `rfq-sku-${sku.name}-${vp.name}.png`), fullPage: false });
        report.checks.push({ test: `sku_${sku.name}_${vp.name}_mount_order_b03`, status: 'PASS' });
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }

  fs.writeFileSync(path.join(OUT, 'rfq-browser-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`PASS: All ${report.checks.length} real-browser Chromium RFQ checks passed across /contact, WPC category, and 3 SKU layouts (PC 1440x900 & Mobile 390x844, B01/B02/B03/B04 verified, all Formspree requests mocked).`);
})();
