// Carry the chosen buying path into the existing RFQ without overwriting a product selection.
(() => {
  const form = document.getElementById('quote-form');
  const route = form?.elements.namedItem('buyer_route');
  if (!route) return;
  const tips = {
    home: 'Tell us how many doors you need. Ask for finish photos, video or a sample and include your postcode for delivery.',
    wholesale: 'Send quantities by model or ask us to compare a 20GP and a 40HQ load. Include your destination port if known.',
    project: 'Attach a schedule or drawing under optional details. We can start with opening sizes in mm or inches.',
    catalog: 'Which designs interest you? Add a style or door type for more specific reference prices.'
  };
  const tip = form.querySelector('[data-route-tip]');
  const fallback = tip.textContent;
  const details = form.querySelector('.rfq-more-details');
  const params = new URLSearchParams(location.search);
  const initial = params.get('buyer_route');
  if (Object.hasOwn(tips, initial) && !route.value) route.value = initial;
  if (route.value && params.get('source_page') === '/' && !form.elements.source_page.value) {
    form.elements.source_page.defaultValue = '/';
  }
  function render() {
    tip.textContent = tips[route.value] || fallback;
    if (route.value === 'project') details.open = true;
  }
  route.addEventListener('change', render);
  form.addEventListener('reset', () => requestAnimationFrame(render));
  window.addEventListener('pageshow', render);
  render();
})();
