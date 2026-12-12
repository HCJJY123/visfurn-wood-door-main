(function () {
  'use strict';
  const ORIGIN = 'https://www.visfurn.com';
  const COUNTRIES = {
    us: 'United States', usa: 'United States', 'united-states': 'United States', uk: 'United Kingdom', 'united-kingdom': 'United Kingdom',
    canada: 'Canada', australia: 'Australia', germany: 'Germany', france: 'France', uae: 'UAE', 'united-arab-emirates': 'UAE',
    'saudi-arabia': 'Saudi Arabia', qatar: 'Qatar', kuwait: 'Kuwait', mn: 'Mongolia', mongolia: 'Mongolia',
    norway: 'Norway', sweden: 'Sweden', denmark: 'Denmark', ireland: 'Ireland', 'new-zealand': 'New Zealand',
  };
  function countryFromPath(value) {
    const path = String(value || '');
    const slug = path.match(/(?:^|\/)markets\/([^/?#]+)/)?.[1] || path.match(/^\/(us|mn)(?:\/|$)/)?.[1];
    return COUNTRIES[slug] || '';
  }

  function createPrefill(config) {
    function buildMessage(context = {}) {
      // Only the public page path, product and optional order basics belong in a chat.
      // Never forward a query string, tracking IDs, contact fields or free-text notes.
      const path = new URL(context.pageUrl || '/', ORIGIN).pathname;
      let greeting = 'Hi VISFURN, could I get a door quotation?';
      if (context.intent === 'price_catalog' || path === '/') greeting = 'Hi VISFURN, could you send me prices and your door catalog?';
      if (path.startsWith('/es/')) greeting = 'Hola, quiero cotizar puertas para un proyecto. País de destino: ';
      if (path.startsWith('/fr/')) greeting = 'Bonjour VISFURN, pourriez-vous m’envoyer un devis pour des portes ?';
      const lines = [greeting];
      if (context.product) lines.push(context.product.replace(/\s+/g, ' ').trim().slice(0, 120));
      if (context.route) lines.push(context.route.trim());
      const quantity = String(context.quantity || '').trim();
      const country = String(context.country || countryFromPath(path)).trim();
      if (/^\d{1,6}(?:\s*[-–]\s*\d{1,6})?\+?(?:\s*(?:sets?|doors?|pcs?))?$/i.test(quantity)) lines.push('Quantity: ' + quantity);
      if (/^[\p{L}\p{M} '’.-]{2,60}$/u.test(country)) lines.push('Destination: ' + country);
      lines.push(ORIGIN + path);
      return lines.join('\n');
    }
    function getUrl(context = {}) {
      return 'https://wa.me/' + config.whatsapp + '?text=' + encodeURIComponent(buildMessage(context));
    }
    return { buildMessage, getUrl, countryFromPath };
  }

  function install(config) {
    if (window.visfurnWhatsAppPrefill) return;
    const api = createPrefill(config);
    function prepare(anchor) {
      if (!anchor || anchor.origin !== 'https://wa.me' || anchor.pathname !== '/' + config.whatsapp) return;
      const form = anchor.closest('[data-vf-inline-rfq]') || document.querySelector('#quote-form');
      const field = (name) => form?.querySelector('[name="' + name + '"]')?.value || '';
      const product = anchor.dataset.productName || field('product_name') || field('door_type')
        || (/^\/products\//.test(location.pathname) ? document.querySelector('main h1, h1')?.textContent : '');
      const route = form?.querySelector('select[name="buyer_route"]');
      anchor.href = api.getUrl({
        pageUrl: location.pathname, product, intent: anchor.dataset.whatsappIntent,
        route: route?.value ? route.selectedOptions[0]?.textContent : '',
        quantity: field('quantity'), country: field('country'),
      });
    }
    window.visfurnWhatsAppPrefill = { ...api, prepare };
    const refresh = () => document.querySelectorAll('a[href^="https://wa.me/"]').forEach(prepare);
    refresh();
    // Some market pages set a localized fallback when the window loads.
    window.addEventListener('load', refresh, { once: true });
    document.addEventListener('reset', () => queueMicrotask(refresh));
    ['pointerdown', 'focusin', 'click', 'auxclick'].forEach(name => document.addEventListener(name, (event) => {
      if (event.target instanceof Element) prepare(event.target.closest('a'));
    }, true));
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = createPrefill(require('./site-config.js'));
  else if (window.SITE_CONFIG) install(window.SITE_CONFIG);
  else import('./site-config.js').then(() => install(window.SITE_CONFIG));
})();
