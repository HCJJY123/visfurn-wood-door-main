// Run after npm run build. Validate the shipped contact surface, including the PDF.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const config = require('../assets/site-config.js');
const { getUrl } = require('../assets/whatsapp-inquiry-20261112.js');
const { attr } = require('../performance/static-html.cjs');

const root = path.resolve(__dirname, '..', 'dist');
const pages = fs.readdirSync(root, {recursive: true}).filter(file => file.endsWith('.html'));
let entries = 0;
for (const file of pages) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  if (html.includes('/assets/main.js') || html.includes('/assets/whatsapp-inquiry-')) {
    assert.ok(html.includes('window.SITE_CONFIG=Object.freeze(' + JSON.stringify(config) + ')'), file);
  }
  if (file === 'index.html' || file === 'contact.html') {
    const data = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)];
    const org = data.flatMap(match => JSON.parse(match[1])['@graph'] || []).find(item => item['@type'] === 'Organization');
    assert.equal(org.email, config.email, file);
    assert.equal(org.telephone, '+' + config.whatsapp, file);
    assert.equal(org.address.addressLocality + ', China', config.office_address, file);
    const factory = org.location.address;
    assert.equal([factory.addressLocality, factory.addressRegion, 'China'].join(', '), config.factory_address, file);
  }
  for (const tag of html.match(/<a\b[^>]+>/gi) || []) {
    const href = attr(tag, 'href');
    if (href.startsWith('mailto:')) assert.equal(href.split('?')[0], 'mailto:' + config.email, file);
    if (!href.startsWith('https://wa.me/')) continue;
    const url = new URL(href);
    assert.equal(url.pathname, '/' + config.whatsapp, file);
    const text = url.searchParams.get('text') || '';
    assert.match(text, /https:\/\/www\.visfurn\.com\//, file);
    assert.doesNotMatch(text, /Attribution|gclid|utm_|msclkid/i, file);
    entries++;
  }
  for (const [display] of html.matchAll(/\+86 ?1\d\d ?\d{4} ?\d{4}\b/g)) {
    assert.equal(display.replace(/\D/g, ''), config.whatsapp, file);
  }
}
assert.ok(entries > 0, 'Expected static WhatsApp links');

const draft = new URL(getUrl({
  pageUrl: '/products/wpc-doors?utm_source=PRIVATE#gclid', product: 'WPC Doors',
  quantity: '120 sets', country: 'Saudi Arabia', message: 'PRIVATE', campaign: 'PRIVATE',
})).searchParams.get('text');
for (const expected of ['WPC Doors', '120 sets', 'Saudi Arabia', 'https://www.visfurn.com/products/wpc-doors']) {
  assert.ok(draft.includes(expected), expected);
}
assert.doesNotMatch(draft, /PRIVATE|gclid|utm_|Attribution/);

const pdf = path.join(root, 'assets/documents/VISFURN-Project-Door-Guide-2026-09-13.pdf');
const pagesText = execFileSync('pdftotext', [pdf, '-'], {encoding:'utf8'}).split('\f');
for (const number of [3, 9]) {
  const page = pagesText[number - 1];
  assert.ok(page.includes(config.email), 'Guide email missing on page ' + number);
  const printed = page.match(/WhatsApp\s*(\+86[\d ]+)/i)?.[1] || '';
  assert.equal(printed.replace(/\D/g, ''), config.whatsapp, 'Guide phone on page ' + number);
}
console.log('PASS: ' + pages.length + ' HTML files, ' + entries + ' static WhatsApp entries, private-field exclusions, PDF pages 3 and 9.');
