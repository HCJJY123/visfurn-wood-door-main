// The static build loads this on independent landing pages as well as the shared shell.
(() => {
  const retrying = new WeakSet();
  const collapse = el => el?.setAttribute('data-vf-unavailable', '');
  function failed(img) {
    if (!(img instanceof HTMLImageElement) || !img.isConnected || img.naturalWidth || !img.complete) return;
    if (img.hasAttribute('data-vf-unavailable')) return;
    const picture = img.closest('picture');
    const current = img.currentSrc || img.src;
    // Use the original of this exact asset if an optimized variant failed.
    const src = img.dataset.fullSrc || img.getAttribute('src');
    if (src && !retrying.has(img) && new URL(src, document.baseURI).href !== current) {
      retrying.add(img);
      picture?.querySelectorAll('source').forEach(el => el.remove());
      img.removeAttribute('srcset');
      img.src = src;
      return;
    }
    collapse(img);
    collapse(picture);
    if (img.matches('.brand-logo, [src*="/brand/visfurn-logo"]')) {
      if (!img.parentNode.textContent.trim()) img.insertAdjacentText('afterend', 'VISFURN');
      return;
    }
    const slide = img.closest('[data-home-hero-slide], [data-contact-hero-slide]');
    if (slide) {
      collapse(slide);
      slide.dispatchEvent(new Event('vf:slide-error'));
      return;
    }
    const range = img.closest('.vf-range-images');
    if (range) {
      collapse(img.closest('a'));
      if (!range.querySelector('img:not([data-vf-unavailable])')) collapse(range.closest('.vf-range'));
      return;
    }
    const card = img.closest('.vf-category-card');
    if (card) {
      collapse(card.querySelector('.card-media'));
      collapse(card.querySelector('.vf-range-note'));
      card.classList.add('vf-no-media');
    }
    const gallery = img.closest('.gallery');
    if (gallery) {
      collapse(img.closest('button.thumb'));
      if (img.id === 'product-image') {
        const next = gallery.querySelector('button.thumb:not([aria-pressed="true"]):not([data-vf-unavailable])');
        if (next) {
          collapse(gallery.querySelector('button.thumb[aria-pressed="true"]'));
          img.removeAttribute('data-vf-unavailable');
          next.click();
          return;
        }
        collapse(gallery);
        gallery.parentNode.classList.add('vf-no-media');
      }
    }
    const slot = img.closest('.category-card-media, .vf-core-media, .editorial-card-media, .product-visual, .showcase-image, .media, .vf-rfq-reference, figure.vf-range, figure');
    // Only collapse image-only wrappers. Keep navigation and independent text.
    if (slot && !slot.querySelector('h1,h2,h3,h4,button,input,img:not([data-vf-unavailable])')) {
      collapse(slot);
      if (slot.matches('.product-visual, .showcase-image, .editorial-media, .vf-core-media, .vf-rfq-reference, .vf-range, .ld-hero-media, .case-hero-image')) {
        slot.parentNode.classList.add('vf-no-media');
      }
      if (slot.matches('.vf-rfq-reference')) {
        const group = slot.closest('.related-section');
        if (group && !group.querySelector('img:not([data-vf-unavailable]), a')) collapse(group);
      }
    }
    img.closest('.vf-range-banner')?.classList.add('vf-no-media');
  }
  document.addEventListener('error', e => failed(e.target), true);
  // A cached 404 can arrive before a deferred script executes.
  for (const img of document.images) {
    if (img.complete && !img.naturalWidth && (img.currentSrc || img.getAttribute('src'))) failed(img);
  }
})();
