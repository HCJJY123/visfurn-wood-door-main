// Static contacts must work for crawlers and visitors without JavaScript too.
// Normalize the hand-authored contact snapshots when writing dist, not in the DOM.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { attr, setAttr } = require('./static-html.cjs');
const config = require('../assets/site-config.js');
const { getUrl } = require('../assets/whatsapp-inquiry-20261112.js');

function createContactRenderer(root) {
  // Printed QR codes use this Vercel route. Fail a deployment if it would split inquiries.
  const { redirects } = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  const qr = redirects.find(rule => rule.source === '/api/whatsapp');
  if (!qr || qr.destination.split('?')[0] !== 'https://wa.me/' + config.whatsapp) {
    throw new Error('Check the /api/whatsapp QR redirect against SITE_CONFIG.whatsapp.');
  }
  const assets = ['main.js', 'whatsapp-inquiry-20261112.js', 'site-config.js'];
  const digest = crypto.createHash('sha256');
  for (const file of assets) digest.update(fs.readFileSync(path.join(root, 'assets', file)));
  const version = digest.digest('hex').slice(0, 12);
  const script = name => '/assets/' + name + '?v=' + version;
  const configTag = `<script>window.SITE_CONFIG=Object.freeze(${JSON.stringify(config).replaceAll('<', '\\u003c')});</script>`;
  const prefillTag = `<script defer data-vf-whatsapp-prefill src="${script('whatsapp-inquiry-20261112.js')}"></script>`;
  const [officeCity] = config.office_address.split(', ');
  const [factoryCounty, factoryCity, province] = config.factory_address.split(', ');
  const factoryLocality = [factoryCounty, factoryCity].join(', ');

  return function renderContacts(html, file) {
    const pageUrl = '/' + file.split(path.sep).join('/').replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
    return html
      .replace(/\b[\w.-]+@visfurn\.com\b/gi, config.email)
      .replace(/("telephone"\s*:\s*")\+86\d{11}"/g, '$1+' + config.whatsapp + '"')
      .replace(/\+86 1\d{2} ?\d{4} ?\d{4}\b/g, config.whatsapp_display)
      // A Tianjin port of loading is not an office address.
      .replace(/(Office: |<dt>Office<\/dt><dd>|Office<\/strong>\s*)Tianjin, China/gi, '$1' + config.office_address)
      .replace(/(office (?:is )?in )Tianjin(, China)?/gi, (_, prefix, country) =>
        prefix + (country ? config.office_address : officeCity))
      .replace(/Wuji, Shijiazhuang, Hebei(, China)?/g, (_, country) =>
        country ? config.factory_address : config.factory_address.replace(/, China$/, ''))
      .replaceAll('Wuji, Hebei', [factoryCounty, province].join(', '))
      .replaceAll('Wuji · Shijiazhuang · Hebei', [factoryCounty, factoryCity, province].join(' · '))
      .replace(/"addressLocality"\s*:\s*"Tianjin"/g, '"addressLocality":' + JSON.stringify(officeCity))
      .replace(/"addressLocality"\s*:\s*"Wuji, Shijiazhuang",\s*"addressRegion"\s*:\s*"Hebei"/g,
        '"addressLocality":' + JSON.stringify(factoryLocality) + ',"addressRegion":' + JSON.stringify(province))
      .replace(/<a\b[^>]*\bhref=["']https:\/\/wa\.me\/\d+[^>]*>/gi, tag =>
        setAttr(tag, 'href', getUrl({ pageUrl, intent: attr(tag, 'data-whatsapp-intent') })))
      // The Spanish project page also matches its own WhatsApp links from inline JS.
      .replaceAll(/https:\/\/wa\.me\/\d+/g, 'https://wa.me/' + config.whatsapp)
      .replace(/<script\b[^>]*src="\/assets\/(main|whatsapp-inquiry-20261112)\.js[^"]*"[^>]*><\/script>/i, (tag, name) =>
        configTag + (name === 'main' ? prefillTag + setAttr(tag, 'src', script('main.js')) : prefillTag));
  };
}

module.exports = { createContactRenderer };
