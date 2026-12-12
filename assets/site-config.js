// Canonical public contacts for both the static renderer and browser UI.
(function () {
  'use strict';
  const SITE_CONFIG = Object.freeze({
    whatsapp: '8618830278977',
    get whatsapp_display() {
      return this.whatsapp.replace(/^(86)(\d{3})(\d{4})(\d{4})$/, '+$1 $2 $3 $4');
    },
    email: 'rose@visfurn.com',
    factory_address: 'Wuji, Shijiazhuang, Hebei, China',
    office_address: 'Tianjin, China',
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = SITE_CONFIG;
  else window.SITE_CONFIG = SITE_CONFIG;
})();
