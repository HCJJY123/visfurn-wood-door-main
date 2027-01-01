// VISFURN only. Separate unchecked choices for replay and company identification. GTM owns the provider loader.
(() => {
  'use strict';
  const w = window, d = document, loc = w.location;
  const FEATURES = { replay: true, company: true };
  const key = 'vf_measurement_20261231_v1', veto = key+'_blocked';
  const host = 'https://www.visfurn.com';
  if (w.vfConsent || w.top !== w.self || loc.origin !== host || w.navigator.webdriver ||
      /^\/(?:_vercel|qa|test|preview|admin|api|login|account)(?:\/|$)/i.test(loc.pathname) ||
      /(^|[?&])(?:_?qa|vf_qa|preview|gtm_[^=&#]*|_?debug[^=&#]*|vercel[^=&#]*)(?:[=&]|$)/i.test(loc.search) ||
      /^https:\/\/tagassistant\.google\.com(?:\/|$)/i.test(d.referrer || '')) return;
  let mounted=false;
  let state = '', running = false, stopped = false, blocked = false, dirty = false, draw = () => {};
  const active = new Set();
  // A failed withdrawal must survive a new tab where sessionStorage is empty.
  // Only write a host-only refusal cookie on failure. It never grants permission.
  const refusal='__Host-vf_measurement_blocked';
  const muted=()=> (d.cookie || '').split(';').some(part=>part.trim()===refusal+'=1');
  const geoOpen=()=> (d.cookie || '').split(';').some(part=>part.trim()==='vf_geo_mode=open');
  const probe=key+'_probe_'+Math.random().toString(36).slice(2);
  function canPersist() {
    // Never probe with the actual consent key: another tab may be withdrawing.
    try {
      const value=w.localStorage.getItem(probe)==='1'?'0':'1';
      w.localStorage.setItem(probe,value);
      if (w.localStorage.getItem(probe)!==value) return false;
      w.localStorage.removeItem(probe);
      return w.localStorage.getItem(probe)==null;
    } catch (_) { return false; }
  }
  function read() {
    if (blocked || stopped) return 'no';
    try {
      if (w.sessionStorage.getItem(veto)==='1' || muted()) {
        blocked=true;
        return 'no';
      }
      const choice = w.localStorage.getItem(key);
      if (/^(?:no|yes(?:-ads)?(?:-replay)?(?:-company)?)$/.test(choice || '')) return choice;
      return geoOpen() ? 'yes-replay-company' : '';
    } catch (_) { blocked=true; return 'no'; }
  }
  // Public paths, anchors and RFQ options from the reviewed build. Unknown values fail closed.
  const paths=new Set(["/", "/us/shaker-prehung-vs-kd-doors", "/latam/kit-porta-branca-atacado", "/door-schedule-quote", "/africa-middle-east/wpc-steel-door-container", "/about", "/applications/apartment-door-package-supplier", "/ar/home", "/ar/wpc-doors", "/blog", "/blog/35mm-vs-45mm-interior-door-thickness-core-construction-guide", "/blog/acoustic-door-specification-apartment-hotel-projects", "/blog/apartment-interior-door-selection-guide-door-leaf-frame-jamb-hardware-packing", "/blog/bathroom-utility-room-door-material-guide", "/blog/can-you-paint-or-laminate-wpc-interior-doors", "/blog/carbon-crystal-wooden-doors-explained", "/blog/child-safe-accessible-door-hardware-guide", "/blog/choosing-wooden-wpc-composite-doors-by-project-area", "/blog/commercial-interior-door-closer-coordination", "/blog/commercial-interior-wood-doors-core-edge-banding-factory-qc-guide", "/blog/compare-door-supplier-quotes-bulk-projects", "/blog/container-loading-door-cost", "/blog/custom-ral-pantone-door-color-finish-specification", "/blog/custom-wooden-door-lead-time-from-china", "/blog/door-certifications-by-market", "/blog/door-frame-jamb-width-architrave-specification-bulk-orders", "/blog/door-handing-swing-direction-hardware-prep-project-schedules", "/blog/door-hardware-preparation-checklist-bulk-orders", "/blog/door-leaf-rough-opening-jamb-depth-bulk-projects", "/blog/door-packaging-labels-installation-room-schedule", "/blog/door-sample-approval-checklist-before-mass-production", "/blog/door-schedule-project-rfq-guide", "/blog/door-schedule-takeoff-checklist-for-bulk-orders", "/blog/door-size-standards-imperial-metric-guide", "/blog/door-submittal-package-checklist-project-approval", "/blog/door-undercut-finished-floor-clearance-guide", "/blog/door-vision-panel-glazing-specification-hospital-school", "/blog/fire-rated-doors-and-safety-solutions", "/blog/fire-rated-steel-door-supplier-verification", "/blog/first-door-container-from-china-process", "/blog/french-doors-glazed-double-door-specification", "/blog/hospital-door-protection-plates-edge-guards-rfq", "/blog/hospital-door-rfq-checklist-hygiene-hardware-vision-panels", "/blog/hospital-sliding-vs-swing-door-project-selection", "/blog/hotel-apartment-door-design-room-type-sizes", "/blog/hotel-door-package-checklist-guestroom-bathroom-fire-hardware", "/blog/hotel-door-renovation-existing-frame-hardware-compatibility-checklist", "/blog/hotel-door-renovation-rfq-template-existing-frames-hardware-phasing", "/blog/hotel-door-replacement-phasing-room-by-room-packing-guide", "/blog/hotel-door-schedule-fire-rated-guestroom-quote-guide", "/blog/how-many-doors-fit-in-a-container", "/blog/how-to-send-door-sizes", "/blog/interior-door-clear-opening-width-accessibility-projects", "/blog/interior-door-delivery-storage-site-readiness-checklist", "/blog/interior-door-jamb-vs-door-frame-wall-thickness-buying-guide", "/blog/interior-door-trial-order-for-distributors-contractors", "/blog/interior-doors-sticking-rubbing-project-inspection", "/blog/international-logistics-cost-optimization", "/blog/louvered-ventilated-door-utility-plant-room-guide", "/blog/modern-wpc-door-design-finish-groove-project-guide", "/blog/pivot-swing-sliding-door-opening-style-guide", "/blog/pre-shipment-video-inspection-door-orders", "/blog/prehung-interior-doors-rough-opening-jamb-hardware-prep", "/blog/prehung-vs-knock-down-wpc-doors-freight", "/blog/project-door-handover-spares-maintenance-records", "/blog/pvc-laminated-wooden-doors-vs-painted-wooden-doors", "/blog/rebated-vs-unrebated-interior-door-edge-frame-guide", "/blog/selecting-durable-apartment-entrance-doors", "/blog/shaker-flush-panel-door-style-guide", "/blog/slab-vs-prehung-vs-full-door-set-specification", "/blog/smart-fingerprint-lock-compatible-doors", "/blog/sourcing-fire-rated-hotel-guestroom-doors-vision-2030-riyadh", "/blog/stc-rated-hotel-interior-doors-guide", "/blog/steel-security-vs-fire-rated-entrance-door-rfq", "/blog/swing-door-design-quality-control", "/blog/trade-assurance-deposit-payment-terms-first-door-order", "/blog/tsca-title-vi-carb-phase-2-imported-doors", "/blog/us-import-duty-wooden-doors-china-hs-code", "/blog/white-primed-vs-white-finished-interior-doors", "/blog/wholesale-wpc-interior-doors-customization-hardware-export-packing-guide", "/blog/wood-veneer-door-delamination-project-inspection", "/blog/wood-veneer-door-grain-matching-book-slip-projects", "/blog/wooden-door-customized-production-management", "/blog/wpc-bathroom-door-hardware-hinges-locks-threshold-guide", "/blog/wpc-door-frame-threshold-details-bathroom-projects", "/blog/wpc-door-price-per-set-frame-hardware-scope", "/blog/wpc-door-sample-approval-bulk-orders", "/blog/wpc-door-suppliers-in-china", "/blog/wpc-doors-commercial-sourcing-guide-2026", "/blog/wpc-doors-vs-pvc-laminated-wooden-doors-humid-areas", "/blog/wpc-doors-vs-wooden-doors", "/blog/wpc-interior-door-cleaning-maintenance-bulk-buyers", "/blog/wpc-skin-vs-hollow-door-construction-comparison", "/blog/wpc-vs-mdf-vs-solid-wood-vs-melamine-doors", "/br/home", "/br/portas-internas-de-madeira-sob-medida", "/case-study/australia-queensland-acoustic-interior-doors", "/case-study/berlin-office-acoustic-timber-doors", "/case-study/bulgaria-apartment-wpc-xps-core-dual-wall-jamb-doors", "/case-study/canada-multifamily-interior-door-package-imperial-sizes", "/case-study/colombia-distributor-40hq-mixed-wood-pvc-door-program", "/case-study/commercial-project-door-package", "/case-study/ghana-accra-wpc-steel-security-doors", "/case-study/hospital-door-package-specification-planning", "/case-study/india-500-doors-20ft-container", "/case-study/international-logistics-optimization", "/case-study/iraq-residential-rebuild-glazed-double-swing-doors", "/case-study/italy-private-label-white-primed-flush-doors", "/case-study/jamaica-residential-wpc-full-door-sets-drywall-jamb", "/case-study/liberia-commercial-wooden-door-project", "/case-study/liberia-monrovia-family-home-door-container-consolidation", "/case-study/maldives-resort-door-package", "/case-study/master-slave-door-system-customization", "/case-study/mauritius-cost-competitive-full-door-set-import", "/case-study/mexico-boutique-hotel-moisture-resistant-bathroom-doors", "/case-study/multifamily-interior-door-package-staged-delivery", "/case-study/new-zealand-student-housing-wpc-bathroom-doors", "/case-study/philippines-apartment-interior-wpc-door-package-humid-project", "/case-study/philippines-condominium-interior-doors", "/case-study/saudi-arabia-villa-cast-aluminium-entry-doors", "/case-study/togo-lome-apartment-building-repeat-door-order", "/case-study/us-multifamily-interior-doors-container", "/contact", "/es/home", "/es/puertas-interiores", "/es/puertas-para-proyectos", "/factory-videos/automated-door-transfer", "/factory-videos/carton-sealing", "/factory-videos/door-leaf-machining", "/factory-videos/door-protection", "/factory-videos/door-stacking", "/faq", "/fr/blocs-portes-interieures", "/fr/home", "/guides/custom-interior-door-sizes-us-canada", "/guides/door-jamb-depth-wall-thickness", "/guides/prehung-vs-slab-doors-for-projects", "/guides/rough-opening-vs-door-leaf-size", "/guides/solid-wood-vs-engineered-wood-vs-mdf-doors", "/guides/standard-door-sizes-and-rough-opening-chart", "/markets", "/markets/australia", "/markets/canada", "/markets/canada/custom-interior-wood-doors", "/markets/denmark", "/markets/france", "/markets/germany", "/markets/ireland", "/markets/kuwait", "/markets/new-zealand", "/markets/norway", "/markets/qatar", "/markets/saudi-arabia", "/markets/sweden", "/markets/uae", "/markets/united-kingdom", "/markets/united-states", "/markets/united-states/custom-interior-wood-doors", "/mn", "/mn/home", "/privacy", "/products", "/products/cleanroom-doors", "/products/entrance-doors", "/products/exterior-doors", "/products/exterior-doors/charcoal-panel-entrance-door", "/products/exterior-doors/modern-european-apartment-door", "/products/exterior-doors/smart-steel-entrance-door", "/products/fire-security-doors", "/products/fire-security-doors/architectural-steel-security-entrance-door", "/products/fire-security-doors/fire-rated-steel-security-door", "/products/fire-security-doors/steel-fire-door-for-house", "/products/hospital-doors", "/products/hospital-doors/automatic-hermetic-sliding-door", "/products/hospital-doors/modern-laboratory-door", "/products/hotel-doors", "/products/hotel-doors/french-style-glazed-suite-door", "/products/hotel-doors/hotel-guestroom-door", "/products/hotel-doors/modern-finished-hotel-interior-door", "/products/interior-doors", "/products/interior-doors/modern-pvc-wooden-door", "/products/interior-doors/white-moulded-solid-wood", "/products/school-doors", "/products/school-doors/custom-color-classroom-door", "/products/school-doors/galvanized-steel-school-door", "/products/slab-doors", "/products/wooden-doors", "/products/wooden-doors/classic-french-raised-panel-wooden-interior-door", "/products/wooden-doors/paint-free-brown-wooden-interior-door", "/products/wooden-doors/soundproof-composite-entry-door", "/products/wpc-doors", "/products/wpc-doors/flush-woodgrain-wpc-bedroom-door", "/products/wpc-doors/light-woodgrain-wpc-interior-door", "/products/wpc-doors/modern-grooved-wpc-interior-door", "/products/wpc-doors/modern-prehung-wpc-interior-door", "/products/wpc-doors/moulded-panel-wpc-interior-door", "/products/wpc-doors/taupe-woodgrain-wpc-interior-door", "/products/wpc-doors/waterproof-wpc-interior-door", "/projects", "/quote-request-success", "/resources/door-product-catalog", "/resources/standards-documentation", "/ru/home", "/ru/mezhkomnatnye-dveri", "/solutions/custom-interior-wood-door-projects", "/solutions/door-schedule-quotation", "/solutions/interior-door-supply-packages", "/solutions/saudi-arabia-hotel-apartment-doors", "/us/home", "/us/prehung-interior-door-sets"]);
  const fields={"anchor": ["all-articles", "sku-catalog", "shelf-quote-form", "factory-qc", "engineering-specs", "container-loading", "cbm-estimator", "answer", "applications", "approval", "assembly", "buyer-checklist", "buyer-questions", "catalogs", "certification", "classroom-door-dimensions", "company-profile", "compare", "compliance", "construction", "core-door-lines", "design", "details", "documentation-review-title", "door-range", "doors", "exterior-doors", "factory", "factory-films", "faq", "faq-exterior-doors", "faq-hospital-doors", "faq-hotel-doors", "faq-interior-doors", "faq-school-doors", "faq-steel-security-doors", "faq-wooden-doors", "faq-wpc-doors", "finish", "finished-wall-record", "frames-hardware-scope", "galvanized-steel-school-door", "general-purchasing", "hardware", "hardware-preparation", "hospital-doors", "hospital-doors-buyer-answer", "hospital-entrance-scope", "hospital-product-options", "hotel-door-quote-scope", "hotel-doors", "hotel-product-options", "hotel-supply-scope", "interior-door-edge-banding", "interior-doors", "interior-doors-buyer-answer", "interior-product-options", "logistics", "main", "manufacturing-process", "market-regions", "materials-door-selection", "materials-stock", "mirrored-apartments", "oem-odm", "opening-check", "options", "ordering", "ordering-production", "overview", "package-options", "packing", "packing-cbm-shipping", "planning", "posters", "project-fit", "project-guide", "project-orders", "quality", "quality-control", "quality-documentation", "quotation", "quote-form", "safety", "sample-trial", "school-door-dimension-inputs", "school-doors", "school-front-door-selection", "scope", "selection", "shipping", "size-frame-wall-thickness", "smart-lock-options", "specification", "specifications", "white-door-finishes", "wooden-doors", "wooden-doors-buyer-answer", "wooden-product-options", "wpc-doors", "wpc-doors-buyer-answer", "wpc-product-options"], "product": ["architectural-steel-security-entrance-door", "charcoal-panel-entrance-door", "classic-french-raised-panel-wooden-interior-door", "commercial-solid-core-wood-doors", "custom-color-classroom-door", "entrance-doors", "exterior-doors", "fire-security-doors", "flush-woodgrain-wpc-bedroom-door", "hospital-doors", "hotel-apartment-door-package", "hotel-doors", "interior-doors", "light-woodgrain-wpc-interior-door", "modern-european-apartment-door", "modern-finished-hotel-interior-door", "modern-grooved-wpc-interior-door", "modern-laboratory-door", "modern-prehung-wpc-interior-door", "modern-pvc-wooden-door", "moulded-panel-wpc-interior-door", "paint-free-brown-wooden-interior-door", "school-doors", "soundproof-composite-entry-door", "steel-fire-door-for-house", "taupe-woodgrain-wpc-interior-door", "waterproof-wpc-interior-door", "white-moulded-solid-wood", "wholesale-interior-doors-with-frame", "wooden-doors", "wpc-doors"], "inquiry_purpose": ["bulk-order", "commercial-trial", "sample-review", "specification-review"], "supply_scope": ["hardware-package", "help-me-choose", "leaf-frame-trim", "slab-only"], "market_country": ["Australia", "Canada", "Germany", "Kuwait", "Qatar", "Saudi Arabia", "United Arab Emirates", "United Kingdom", "United States"], "finish_state": ["white-finished", "white-primed"], "market_page": ["es-419-puertas-para-proyectos"], "content_cluster": ["latam-project-doors"]};
  const campaigns={
    utm_source:['outreach','google','bing','linkedin','newsletter','chatgpt.com'],
    utm_medium:['email','cpc','organic','referral','paid','social'],
    utm_campaign:['doors_2027','doors-2027'],
    utm_content:['rfq','door_schedule','doors','quote','catalog','specifications']
  };
  const publicPath=path=>paths.has(path.replace(/(?:\/index\.html|\.html|\/)$/,'')||'/');
  const ads=()=>state.split('-').includes('ads');
  function suitable(strict=false, url=loc) {
    if (!publicPath(url.pathname) || (url.hash && !fields.anchor.includes(url.hash.slice(1)))) return false;
    const seen=new Set();
    return [...new URLSearchParams(url.search)].every(([k,v])=>{
      if (seen.has(k) || !v || k==='anchor') return false;
      seen.add(k);
      if (k==='source_page'||k==='product_page') return publicPath(v);
      if (Object.hasOwn(fields,k)) return fields[k].includes(v);
      if (Object.hasOwn(campaigns,k) && campaigns[k].includes(v)) return true;
      if (strict || !ads()) return false;
      if (/^(?:gclid|gbraid|wbraid|msclkid|fbclid)$/.test(k)) return /^[a-zA-Z0-9_-]{1,240}$/.test(v);
      if (k==='gad_source') return /^\d{1,3}$/.test(v);
      if (/^(?:gad_campaignid|utm_campaign|utm_content)$/.test(k)) return /^\d{1,20}$/.test(v);
      return false;
    });
  }
  function cleanReferrer() {
    if (!d.referrer) return true;
    try {
      const u=new URL(d.referrer);
      return u.protocol==='https:' && !u.search && !u.hash && !u.username && !u.password &&
        (u.origin===host?publicPath(u.pathname):u.pathname==='/');
    } catch (_) { return false; }
  }
  // GTM can inspect document.referrer before any custom event fires. Reject
  // unknown paths and free text even when replay and company tags are off.
  function eligible() {
    if (!suitable()) return false;
    if (cleanReferrer()) return true;
    try {
      const ref=new URL(d.referrer);
      // Preserve known internal RFQ links and campaign enums, never pass on click IDs.
      return ref.origin===host && !ref.username && !ref.password && !ref.hash && suitable(true,ref);
    } catch (_) { return false; }
  }
  function allowed() {
    return running && !stopped && !blocked && state===read() && state.startsWith('yes') && eligible();
  }
  function optionalPage() {
    return language==='en' && suitable(true) && cleanReferrer() &&
      !/\/(?:quote-request-success|thank-you|receipt|privacy)(?:$|[/.])/i.test(loc.pathname);
  }
  // No form answers, link targets, free text or advertising IDs in this gate.
  const companyLabels={
    en:'Also allow Leadfeeder cookies and use of my IP address and pages viewed to identify my organisation for business follow-up',
    ar:'أسمح أيضًا لـ Leadfeeder باستخدام ملفات تعريف الارتباط وعنوان IP والصفحات التي أزورها لتحديد مؤسستي بهدف المتابعة التجارية',
    es:'Permitir también que Leadfeeder use cookies, mi dirección IP y las páginas visitadas para identificar a mi organización con fines de seguimiento comercial',
    fr:'Autoriser aussi Leadfeeder à utiliser des cookies, mon adresse IP et les pages consultées pour identifier mon entreprise à des fins de suivi commercial',
    pt:'Permitir também que o Leadfeeder use cookies, meu endereço IP e as páginas visitadas para identificar minha empresa para contato comercial',
    ru:'Также разрешаю Leadfeeder использовать файлы cookie, мой IP-адрес и сведения о просмотренных страницах для определения моей организации и деловой связи с ней',
    mn:'Leadfeeder-д күүки, миний IP хаяг болон үзсэн хуудсуудыг ашиглан байгууллагыг минь тодорхойлж, бизнесийн зорилгоор холбоо барихыг мөн зөвшөөрч байна'
  };
  let companyPaused=false;
  const privatePath=/\/(?:contact|quote-request-success|thank-you|receipt|privacy)(?:$|[/.])/i;
  function companyPage() {
    try {
      return !companyPaused && Object.hasOwn(companyLabels,language) && loc.origin===host &&
        !loc.username && !loc.password && suitable(true) && cleanReferrer() &&
        !privatePath.test(loc.pathname) && (!d.referrer || !privatePath.test(new URL(d.referrer).pathname)) &&
        (!loc.hash || !/quote|rfq|contact|inquiry|form|attachment/i.test(loc.hash)) &&
        [...new URLSearchParams(loc.search).keys()].every(k=>Object.hasOwn(campaigns,k)) &&
        !/(?:^|;\s*)(?:__TAG_ASSISTANT|gtm_preview|gtm_debug)=/i.test(d.cookie || '') &&
        !d.querySelector('#quote-form,[data-attachment-fallback-notice],form:not(.vf-inline-rfq__form)');
    } catch (_) { return false; }
  }
  function pauseCompany() {
    companyPaused=true;
    if (!active.delete('company')) return;
    try { w.ldfdr?.optOut?.(); } catch (_) { /* Never interrupt the quote. */ }
    push({event:'vf_b2b_opt_out'});
  }
  // The inline RFQ is inserted dynamically. Deny even a delayed GTM callback
  // before the first interaction, without inspecting fields or reloading.
  function guardQuote(e) {
    if (e.target?.form || e.target?.closest?.('form,[data-vf-inline-rfq]')) pauseCompany();
  }
  for (const event of ['focusin','pointerdown','beforeinput','change','submit','drop','paste']) {
    d.addEventListener(event,guardQuote,true);
  }
  function extra(name) {
    return !!FEATURES[name] && allowed() &&
      (name==='company' ? companyPage() : optionalPage()) && state.split('-').includes(name) &&
      !d.prerendering && d.visibilityState==='visible';
  }
  function push(event) {
    try { w.dataLayer.push(event); } catch (_) { /* Never interrupt site navigation or a form. */ }
  }
  function consent(command, yes) {
    const setting = yes ? 'granted':'denied';
    (function(){push(arguments);})('consent',command,{
      analytics_storage:setting, ad_storage:yes && ads()?setting:'denied', ad_user_data:'denied', ad_personalization:'denied'
    });
  }
  function clearAttribution() {
    for (const k of ['vf_first_landing_context','vf_landing_v2','vf_landing_v3']) { try { w.localStorage.removeItem(k); } catch (_) {} }
    for (const k of ['vf_current_product_page','vf_product_v2']) { try { w.sessionStorage.removeItem(k); } catch (_) {} }
    for (const field of d.querySelectorAll('input[type="hidden"][data-attribution]')) field.value='';
  }
  function stop(next) {
    if (stopped) return;
    const reload = running;
    stopped=true;
    running=false;
    if (refusalTimer!==undefined) w.clearInterval(refusalTimer);
    // A buyer can cancel the reload to finish an enquiry.
    state=next;
    draw();
    clearAttribution();
    w['ga-disable-G-YQ5DML88Q0']=w['ga-disable-G-GWFSDTTMQL']=true;
    if (reload) {
      // Restrict new requests before notifying third parties. The browser may
      // keep this document alive when a buyer chooses to finish an edited RFQ.
      try {
        const policy=d.createElement('meta');
        policy.httpEquiv='Content-Security-Policy';
        policy.content="connect-src 'self' https://formspree.io; img-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; frame-src 'none'";
        d.head.append(policy);
      } catch (_) { /* Denial and reload still take priority. */ }
      if (active.has('company')) pauseCompany();
      consent('update',false);
      for (const name of active) push({event:'vf_'+(name==='company'?'b2b':'clarity')+'_opt_out'});
      try { w.clarity?.('consentv2',{analytics_Storage:'denied',ad_Storage:'denied'}); } catch (_) {}
      try { w.clarity?.('stop'); } catch (_) {}
      if (dirty) w.addEventListener('beforeunload', e=>{e.preventDefault();e.returnValue='';},{once:true});
      w.location.reload();
    }
  }
  function sync(committed=false) {
    if (!mounted) return;
    if (stopped) {
      if (blocked || committed===true) { state='no'; draw(); }
      return;
    }
    let next=read();
    // A readable but frozen grant cannot establish permission on a new page.
    if (next.startsWith('yes')) {
      if (!canPersist()) blocked=true;
      next=read();
    }
    // The grant itself can fill storage. Undo it if the post-write probe failed.
    if (committed===true && blocked) return failClosed();
    // A click identifier may be valid for Ads but must not be recorded in an active replay.
    if (active.has('company') && !companyPage()) pauseCompany();
    if (running && (next!==state || !eligible() || (active.has('replay') && !optionalPage()))) { stop(next); return; }
    state=next;
    draw();
    if (!state.startsWith('yes') || !eligible() || d.prerendering || d.visibilityState!=='visible') return;
    if (!running) {
      if (w.google_tag_manager || d.querySelector('script[src*="googletagmanager.com/gtm.js"]')) return;
      // No pre-consent event backlog. The original three legacy snippets stay inert.
      w.dataLayer=[];
      running=true;
      // A failed write raises no storage event in other tabs. If a browser
      // has no BroadcastChannel, watch for the refusal cookie while active.
      if (!channel && typeof w.setInterval==='function') {
        refusalTimer=w.setInterval(()=>{ if (running && read()!==state) sync(); },1500);
      }
      consent('default',false);
      consent('update',true);
      push({'gtm.start': Date.now(),event:'gtm.js',vf_consent_version:1});
      const script=d.createElement('script');
      script.async=true;
      script.src='https://www.googletagmanager.com/gtm.js?id=GTM-PD963ZR7';
      d.head.append(script);
      w.dispatchEvent(new Event('vf:measure'));
    }
    for (const [name,event] of [['replay','vf_clarity_opt_in'],['company','vf_b2b_opt_in']]) {
      if (!extra(name) || active.has(name)) continue;
      active.add(name);
      if (name==='replay') d.body.setAttribute('data-clarity-mask','true');
      push({event,vf_site:'www.visfurn.com',vf_consent_version:1});
    }
  }
  let channel, refusalTimer;
  function blockHere() {
    blocked=true;
    try { w.sessionStorage.setItem(veto,'1'); } catch (_) {}
    clearAttribution();
    sync();
  }
  try {
    if (typeof w.BroadcastChannel==='function') {
      channel=new w.BroadcastChannel(key);
      channel.onmessage=e=>{ if (e.data==='block') blockHere(); };
    }
  } catch (_) { /* Normal writes still notify peers via storage events. */ }
  function failClosed() {
    // No authorization is sent on the channel. Peers can only be switched off.
    try { d.cookie=refusal+'=1; Path=/; Max-Age=31536000; Secure; SameSite=Lax'; } catch (_) {}
    try { w.localStorage.removeItem(key); } catch (_) {}
    blockHere();
    try { channel?.postMessage('block'); } catch (_) {}
  }
  function save(value) {
    if (stopped && value!=='no') return;
    try {
      const local=w.localStorage;
      if (value==='no' || blocked || muted() || w.sessionStorage.getItem(veto)==='1') {
        // Supersede stale permission before clearing either refusal marker.
        local.setItem(key,'no');
        if (local.getItem(key)!=='no') throw Error('Refusal unavailable');
      }
      w.sessionStorage.removeItem(veto);
      if (w.sessionStorage.getItem(veto)==='1') throw Error('Session refusal remains');
      if (muted()) {
        d.cookie=refusal+'=; Path=/; Max-Age=0; Secure; SameSite=Lax';
        if (muted()) throw Error('Browser refusal remains');
      }
      if (value!=='no') {
        if (!canPersist()) throw Error('Storage unavailable');
        local.setItem(key,value);
      }
      if (local.getItem(key)!==value) throw Error('Choice unavailable');
      blocked=false;
    } catch (_) { failClosed(); return; }
    if (value==='no') clearAttribution();
    sync(true);
  }
  const language=(d.documentElement.lang || 'en').toLowerCase().split('-')[0];
  const messages = {
    en:["Privacy choices", "Allow Google Analytics cookies to measure visits and quote requests? You can decline or withdraw without affecting enquiries.", "Allow measurement", "Decline all", "Privacy notice", "Your choice could not be saved. Tracking is off on this page.", "Also allow Google Ads cookies to measure ad performance"],
    es:["Privacidad", "¿Permites cookies de Google Analytics para medir visitas y solicitudes de presupuesto? Puedes rechazarlas o retirarlas sin afectar tus consultas.", "Permitir medición", "Rechazar todo", "Aviso de privacidad", "No se guardó la elección. Medición desactivada aquí.", "Permitir también cookies de Google Ads para medir anuncios"],
    fr:["Confidentialité", "Autoriser les cookies Google Analytics pour mesurer les visites et les demandes de devis ? Le refus ou le retrait ne modifie pas vos demandes.", "Autoriser la mesure", "Tout refuser", "Avis de confidentialité", "Choix non enregistré. Mesure désactivée ici.", "Autoriser aussi les cookies Google Ads pour mesurer les annonces"],
    pt:["Privacidade", "Permitir cookies do Google Analytics para medir visitas e pedidos de orçamento? A recusa ou retirada não afeta as consultas.", "Permitir medição", "Recusar tudo", "Aviso de privacidade", "Não foi possível salvar. Medição desativada aqui.", "Permitir também cookies do Google Ads para medir anúncios"],
    ar:["خيارات الخصوصية", "هل تسمح بملفات تعريف ارتباط Google Analytics لقياس الزيارات وطلبات الأسعار؟ الرفض أو سحب الموافقة لا يؤثر على طلبك.", "السماح بالقياس", "رفض الكل", "إشعار الخصوصية", "تعذر حفظ الاختيار. القياس متوقف هنا.", "السماح أيضًا بملفات تعريف ارتباط Google Ads لقياس أداء الإعلانات"],
    ru:["Конфиденциальность", "Разрешить файлы cookie Google Analytics для оценки посещений и запросов цен? Отказ или отзыв согласия не влияет на отправку запроса.", "Разрешить измерение", "Отклонить всё", "Уведомление", "Не удалось сохранить выбор. Измерение здесь отключено.", "Также разрешить файлы cookie Google Ads для оценки рекламы"],
    mn:["Нууцлал", "Зочлолт, үнийн хүсэлтийг хэмжихэд Google Analytics күүкиг зөвшөөрөх үү? Татгалзах эсвэл зөвшөөрлөө цуцлах нь хүсэлтэд нөлөөлөхгүй.", "Зөвшөөрөх", "Бүгдээс татгалзах", "Нууцлалын мэдэгдэл", "Сонголт хадгалагдсангүй. Хэмжилт идэвхгүй.", "Зарын үр дүнг хэмжихэд Google Ads күүкиг мөн зөвшөөрөх"]
  };
  function mount() {
    if (!d.body || d.getElementById('vf-privacy-controls')) return;
    function add(parent,tag,text) {
      const node=d.createElement(tag);
      if (text) node.textContent=text;
      parent.append(node);
      return node;
    }
    const words=messages[language] || messages.en;
    const root=add(d.body,'details');
    root.id='vf-privacy-controls';
    add(d.body,'style',`
      #vf-privacy-controls {
        position:fixed; z-index:90; left:max(12px,env(safe-area-inset-left));
        bottom:calc(14px + env(safe-area-inset-bottom)); margin:0;
        max-width:calc(100vw - 32px - env(safe-area-inset-left) - env(safe-area-inset-right));
        box-sizing:border-box; background:#fff; color:#20382b; border:1px solid #ccd6ce;
        border-radius:24px; box-shadow:0 3px 16px #10281920; font:14px/1.45 system-ui;
      }
      body.vf-mobile-actions-visible #vf-privacy-controls { bottom:calc(88px + env(safe-area-inset-bottom)); }
      #vf-privacy-controls > summary {
        cursor:pointer; padding:12px 15px; font:600 13px/20px system-ui;
      }
      #vf-privacy-controls[open] {
        width:380px; border-radius:16px; padding:0 16px 14px; overflow:auto;
        max-height:68vh; max-height:min(68dvh,calc(100dvh - 106px - env(safe-area-inset-bottom)));
      }
      #vf-privacy-controls[open] > summary {
        position:sticky; top:0; padding-inline:0; background:white; border-bottom:1px solid #dde5df;
      }
      #vf-privacy-controls p, #vf-privacy-controls label {font:inherit; color:inherit; margin:10px 0}
      #vf-privacy-controls label {display:flex; gap:8px; align-items:flex-start}
      #vf-privacy-controls input {flex:none; width:17px; height:17px; margin:2px 0; accent-color:#314d3b}
      #vf-privacy-controls br {display:none}
      #vf-privacy-controls a {display:block; margin-top:8px; color:inherit; text-decoration:underline}
    `);
    const title=add(root,'summary',words[0]);
    root.addEventListener('keydown',e=>{
      if (e.key==='Escape' && root.open) { root.open=false; title.focus(); }
    });
    add(root,'p',words[1]);
    const controls={};
    for (const [name,text] of [['ads',words[6]],['replay','Also allow Microsoft Clarity cookies, heatmaps and session replay'],['company',companyLabels[language]]]) {
      if (name!=='ads' && (!FEATURES[name] || !text || (name==='replay' && language!=='en'))) continue;
      const label=add(root,'label');
      controls[name]=add(label,'input');
      controls[name].type='checkbox';
      label.append(' '+text);
      add(root,'br');
    }
    let decline;
    for (const [i,value] of [[3,'no'],[2,'yes']]) {
      const button=add(root,'button',words[i]);
      if (value==='no') decline=button;
      button.type='button';
      button.style.cssText='min-height:44px;padding:6px 10px;margin:4px 5px 0 0;border:1px solid #45614f;border-radius:9px;background:white;color:#20382b;font:600 13px system-ui;cursor:pointer';
      button.addEventListener('click',()=>save(value==='no'?value:value+Object.keys(controls).filter(k=>controls[k].checked).map(k=>'-'+k).join('')));
    }
    const link=add(root,'a',words[4]); link.href='/privacy';link.target='_blank';link.rel='noopener noreferrer';
    const error=add(root,'p',words[5]); error.setAttribute('role','alert');
    let shown;
    draw=()=>{
      const signature=state+':'+blocked+':'+stopped;
      if (shown===signature) return;
      shown=signature;
      error.hidden=!blocked;
      root.open=blocked;
      for (const name of Object.keys(controls)) controls[name].checked=state.split('-').includes(name);
      // Keep Decline available if a customer stays to finish a quotation.
      if (stopped) for (const el of root.querySelectorAll?.('button,input') || []) {
        el.disabled=el!==decline;
      }

    };
    mounted=true;
    if (!read().startsWith('yes')) clearAttribution();
    sync();
  }
  // The application can check consent. No setter or identity data are exposed.
  w.vfConsent=Object.freeze({allowed,extra,ads:()=>allowed()&&ads()});
  w.addEventListener('storage', e=>{if (e.key===key || e.key===null) sync();});
  w.addEventListener('pageshow',sync);
  w.addEventListener('hashchange',sync);
  w.addEventListener('popstate',sync);
  d.addEventListener('visibilitychange',sync);
  d.addEventListener('prerenderingchange',sync);
  d.addEventListener('input', e=>{guardQuote(e);if(e.target?.form && e.isTrusted) dirty=true;},true);
  if (d.readyState==='loading') d.addEventListener('DOMContentLoaded',mount,{once:true});
  else mount();
})();
