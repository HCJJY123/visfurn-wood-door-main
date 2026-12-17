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
    const tile = img.closest('.vf-tile');
    if (tile) {
      collapse(tile);
      const board = tile.closest('.vf-mosaic');
      const available = board.querySelectorAll('.vf-tile:not([data-vf-unavailable])');
      board.dataset.remaining = String(available.length);
      if (available.length) return;
      collapse(board);
      if (!tile.closest('.vf-category-card')) return;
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

/* Native links open the uncropped photographs even without the viewer. */
(() => {
  const gallery = document.querySelector('.vf-mosaic')?.closest('.vf-photo-set');
  if (!gallery || typeof HTMLDialogElement === 'undefined' ||
      typeof HTMLDialogElement.prototype.showModal !== 'function') return;
  const photos = [...gallery.querySelectorAll('.vf-range-images a')];
  const open = gallery.querySelector('.vf-open-photos');
  if (!photos.length || !open) return;
  const viewer = document.createElement('dialog');
  viewer.className = 'vf-photo-viewer';
  viewer.setAttribute('aria-label', 'Product photographs');
  viewer.innerHTML = '<div class="vf-view-bar"><span class="vf-view-count"></span>' +
    '<button type="button" autofocus aria-label="Close photos" class="vf-view-close">×</button></div>' +
    '<div class="vf-view-stage"><img alt=""></div>' +
    '<div class="vf-view-bar"><button type="button" aria-label="Previous photo">←</button>' +
    '<span class="vf-view-title" aria-live="polite"></span>' +
    '<button type="button" aria-label="Next photo">→</button></div>';
  const stage = viewer.querySelector('.vf-view-stage');
  const frame = stage.querySelector('img');
  const title = viewer.querySelector('.vf-view-title');
  const count = viewer.querySelector('.vf-view-count');
  const [close, prev, next] = viewer.querySelectorAll('button');
  let current = 0;
  let start = null;
  function show(index, detail = false) {
    current = (index + photos.length) % photos.length;
    const item = photos[current];
    const image = item.querySelector('img');
    const text = item.querySelector('span').textContent;
    title.textContent = detail ? 'Lever and gold-tone detail' : text;
    count.textContent = (current + 1) + ' / ' + photos.length;
    stage.classList.toggle('vf-view-detail', detail);
    frame.removeAttribute('data-vf-unavailable');
    frame.alt = detail ? 'Dark lever and gold-coloured line on the showroom door' : image.alt;
    frame.src = image.dataset.zoomSrc || item.href;
  }
  frame.addEventListener('error', () => {
    if (viewer.open) title.textContent = 'Image unavailable. Try another view.';
  });
  function launch(idx, detail) {
    if (!viewer.isConnected) document.body.append(viewer);
    show(idx, detail);
    viewer.showModal();
  }
  close.addEventListener('click', () => viewer.close());
  prev.addEventListener('click', () => show(current - 1));
  next.addEventListener('click', () => show(current + 1));
  viewer.addEventListener('click', event => {
    if (event.target === viewer) viewer.close();
  });
  viewer.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      show(current + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  stage.addEventListener('touchstart', event => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, {passive:true});
  stage.addEventListener('touchend', event => {
    if (!start) return;
    const dx = event.changedTouches[0].clientX - start.clientX;
    const dy = event.changedTouches[0].clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > 1.5 * Math.abs(dy)) show(current + (dx < 0 ? 1 : -1));
  }, {passive:true});
  stage.addEventListener('touchcancel', () => { start = null; });
  gallery.addEventListener('click', event => {
    const link = event.target.closest('a[data-view]');
    if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey) return;
    const index = Number(link.dataset.view);
    if (!photos[index]) return;
    launch(index, link.classList.contains('vf-macro'));
    event.preventDefault();
  });
  open.addEventListener('click', () => launch(0));
  open.hidden = false;
})();
