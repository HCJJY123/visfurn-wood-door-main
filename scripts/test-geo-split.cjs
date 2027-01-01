'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const vfCode = fs.readFileSync(path.join(root, 'assets/vf-permissions.js'), 'utf8');
const mwCode = fs.readFileSync(path.join(root, 'middleware.js'), 'utf8');

// Extract middleware logic for unit verification
function runMiddleware(country) {
  const headersMap = new Map();
  if (country !== undefined && country !== null) {
    headersMap.set('x-vercel-ip-country', country);
  }
  const fakeReq = { headers: { get: (k) => headersMap.get(k.toLowerCase()) || null } };
  const stripped = mwCode
    .replace(/export\s+const\s+config\s*=\s*\{[\s\S]*?\};/, '')
    .replace(/export\s+default\s+function\s+middleware/, 'function middleware');
  const fn = new Function('Response', 'Headers', stripped + '\nreturn middleware;');
  const resp = fn(Response, Headers)(fakeReq);
  return resp.headers.get('set-cookie') || '';
}

// 1. Test Vercel Edge Middleware country classification
for (const c of ['DE', 'GB', 'FR', 'IT', 'ES', 'NL', 'NO', 'IS', 'LI', 'CH', '', null, 'XX1']) {
  const cookie = runMiddleware(c);
  assert.match(cookie, /vf_geo_mode=strict/, `Expected strict for country=${c}, got: ${cookie}`);
}
for (const c of ['US', 'CA', 'BR', 'MX', 'NG', 'GH', 'SA', 'AE', 'AU', 'NZ', 'SG']) {
  const cookie = runMiddleware(c);
  assert.match(cookie, /vf_geo_mode=open/, `Expected open for country=${c}, got: ${cookie}`);
}
console.log('PASS: middleware.js classifies EEA+UK+CH & unknown as strict, non-EEA (US/BR/NG/SA/etc.) as open');

// 2. Test vf-permissions.js behavior under strict vs open geo cookie + active withdrawal
function simulatePage({ cookie = '', pathname = '/products/wpc-doors', storedChoice = null } = {}) {
  const store = new Map();
  const sstore = new Map();
  if (storedChoice !== null) store.set('vf_measurement_20261231_v1', storedChoice);
  const appendedHead = [];
  const events = [];
  let cookieJar = cookie;
  let reloaded = false;

  const makeEl = (tag) => {
    const el = {
      tagName: tag.toUpperCase(),
      children: [],
      attrs: {},
      style: {},
      listeners: {},
      textContent: '',
      checked: false,
      disabled: false,
      hidden: false,
      open: false,
      append(...nodes) { this.children.push(...nodes); },
      setAttribute(k, v) { this.attrs[k] = v; },
      addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
      querySelectorAll(sel) {
        const res = [];
        const walk = (n) => {
          if (!n || typeof n !== 'object') return;
          if (sel.split(',').some((s) => n.tagName === s.trim().toUpperCase())) res.push(n);
          for (const c of n.children || []) walk(c);
        };
        walk(this);
        return res;
      },
      focus() {},
    };
    return el;
  };

  const body = makeEl('body');
  const head = makeEl('head');
  head.append = (node) => appendedHead.push(node);

  const doc = {
    readyState: 'complete',
    visibilityState: 'visible',
    prerendering: false,
    referrer: '',
    documentElement: { lang: 'en' },
    head,
    body,
    get cookie() { return cookieJar; },
    set cookie(v) {
      const pair = v.split(';')[0];
      const [k, val] = pair.split('=');
      if (v.includes('Max-Age=0')) {
        cookieJar = cookieJar.split(';').map((x) => x.trim()).filter((x) => !x.startsWith(k + '=')).join('; ');
      } else {
        cookieJar = cookieJar ? `${cookieJar}; ${k}=${val}` : `${k}=${val}`;
      }
    },
    createElement: makeEl,
    getElementById: (id) => (body.children.find((c) => c.id === id) || null),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
  };

  const win = {
    document: doc,
    location: {
      origin: 'https://www.visfurn.com',
      pathname,
      search: '',
      hash: '',
      reload() { reloaded = true; },
    },
    navigator: { webdriver: false },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    sessionStorage: {
      getItem: (k) => (sstore.has(k) ? sstore.get(k) : null),
      setItem: (k, v) => sstore.set(k, String(v)),
      removeItem: (k) => sstore.delete(k),
    },
    addEventListener: () => {},
    dispatchEvent: () => {},
    clearInterval: () => {},
    Event: class Event { constructor(t) { this.type = t; } },
    URL,
    URLSearchParams,
    Date,
    Math,
    Set,
    Object,
    RegExp,
    Error,
  };
  win.window = win;
  win.self = win;
  win.top = win;

  vm.runInNewContext(vfCode, win);

  const gtmLoaded = appendedHead.some((el) => el.src && el.src.includes('GTM-PD963ZR7'));
  const dl = win.dataLayer || [];
  const hasB2bOptIn = dl.some((e) => e && e.event === 'vf_b2b_opt_in');
  const hasClarityOptIn = dl.some((e) => e && e.event === 'vf_clarity_opt_in');

  // Find Decline button inside mounted privacy controls
  const rootEl = doc.getElementById('vf-privacy-controls');
  const buttons = rootEl ? rootEl.querySelectorAll('button') : [];
  const declineBtn = buttons[0];

  return {
    win,
    gtmLoaded,
    hasB2bOptIn,
    hasClarityOptIn,
    allowed: win.vfConsent.allowed(),
    companyAllowed: win.vfConsent.extra('company'),
    replayAllowed: win.vfConsent.extra('replay'),
    clickDecline() {
      declineBtn.listeners.click.forEach((fn) => fn());
      return {
        reloaded,
        stored: store.get('vf_measurement_20261231_v1'),
        allowedAfter: win.vfConsent.allowed(),
        b2bOptOutSent: (win.dataLayer || []).some((e) => e && e.event === 'vf_b2b_opt_out'),
        cspInjected: appendedHead.some((el) => el.httpEquiv === 'Content-Security-Policy'),
      };
    },
  };
}

// Case A: DE / UK (vf_geo_mode=strict) -> blocked before consent
const deRes = simulatePage({ cookie: 'vf_geo_mode=strict' });
assert.equal(deRes.gtmLoaded, false, 'DE/UK strict must NOT load GTM before consent');
assert.equal(deRes.hasB2bOptIn, false, 'DE/UK strict must NOT fire Leadfeeder opt-in before consent');
assert.equal(deRes.allowed, false, 'DE/UK strict allowed() must be false');

// Case B: Unknown / missing cookie -> conservative fallback (blocked)
const unkRes = simulatePage({ cookie: '' });
assert.equal(unkRes.gtmLoaded, false, 'Missing geo cookie must fall back to strict');
assert.equal(unkRes.hasB2bOptIn, false, 'Missing geo cookie must NOT fire Leadfeeder');

// Case C: US / BR / NG / SA (vf_geo_mode=open) -> auto-loads GTM, Clarity, and Leadfeeder
const usRes = simulatePage({ cookie: 'vf_geo_mode=open' });
assert.equal(usRes.gtmLoaded, true, 'Non-EEA open must load GTM automatically');
assert.equal(usRes.hasB2bOptIn, true, 'Non-EEA open must fire vf_b2b_opt_in (Leadfeeder)');
assert.equal(usRes.hasClarityOptIn, true, 'Non-EEA open must fire vf_clarity_opt_in (Clarity)');
assert.equal(usRes.allowed, true, 'Non-EEA open allowed() must be true');
assert.equal(usRes.companyAllowed, true, 'Non-EEA open extra("company") must be true');

// Case D: Non-EEA visitor clicks Decline -> immediately stops, saves 'no', sends opt-out, injects CSP, reloads
const withdraw = usRes.clickDecline();
assert.equal(withdraw.stored, 'no', 'Withdrawal must persist "no"');
assert.equal(withdraw.allowedAfter, false, 'Withdrawal must immediately set allowed() to false');
assert.equal(withdraw.b2bOptOutSent, true, 'Withdrawal must dispatch vf_b2b_opt_out');
assert.equal(withdraw.cspInjected, true, 'Withdrawal must inject network CSP restriction');
assert.equal(withdraw.reloaded, true, 'Withdrawal must reload page');

// Case E: Non-EEA visitor who previously declined stays blocked even with vf_geo_mode=open
const usDeclined = simulatePage({ cookie: 'vf_geo_mode=open', storedChoice: 'no' });
assert.equal(usDeclined.gtmLoaded, false, 'Previously declined non-EEA visitor must remain blocked');
assert.equal(usDeclined.hasB2bOptIn, false, 'Previously declined non-EEA visitor must NOT fire Leadfeeder');

console.log('PASS: vf-permissions.js geo-split (DE/UK strict, unknown fallback strict, US/BR/NG/SA open + instant withdrawal)');
