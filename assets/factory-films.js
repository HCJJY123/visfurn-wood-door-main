(() => {
  const pushEvent = (event, params) => {
    // v14 tag #19 still sends to an unverified legacy measurement ID.
    const videoDestinationVerified = false;
    if (!videoDestinationVerified || !window.vfConsent?.allowed()) return;
    try { window.dataLayer?.push({ event, ...params }); } catch (_) {}
  };
  const send = (action, id, extra = {}) => {
    const base = {
      video_id: id,
      video_title: extra.title || id,
      video_url: extra.url || (location.origin + '/factory-media/' + id + '.mp4'),
      video_location: location.pathname,
      video_provider: 'visfurn',
      ...(extra.duration ? { video_duration: Math.round(extra.duration) } : {}),
      ...(extra.percent ? { video_percent: extra.percent } : {}),
    };
    pushEvent('factory_video_' + action, base);
    if (action === 'start') pushEvent('video_start', base);
    else if (action === 25 || action === 50 || action === 75) pushEvent('video_progress', { ...base, video_percent: action });
    else if (action === 'complete') pushEvent('video_complete', { ...base, video_percent: 100 });
    else if (action === 'whatsapp_click') pushEvent('whatsapp_quote_start', { page: location.pathname, source: 'factory_video_' + id, ...base });
  };
  function bind(video, id) {
    const seen = new Set();
    const title = video.getAttribute('aria-label') || id;
    function once(key, extra = {}) {
      if (!seen.has(key)) { seen.add(key); send(key, id, { title, url: video.currentSrc || video.src, duration: video.duration || 0, ...extra }); }
    }
    video.addEventListener('playing', () => once('start'));
    video.addEventListener('timeupdate', () => {
      if (!seen.has('start') || video.seeking || !video.duration) return;
      for (const p of [25, 50, 75]) if (100 * video.currentTime / video.duration >= p) once(p, { percent: p });
    });
    video.addEventListener('ended', () => once('complete', { percent: 100 }));
  }
  document.querySelectorAll('video[data-film]').forEach(v => bind(v, v.dataset.film));
  document.addEventListener('click', e => {
    const action = e.target.closest('[data-film-action]');
    if (action) send(action.dataset.filmAction, action.dataset.film);
    const card = e.target.closest('a.vff-card');
    if (!card || e.ctrlKey || e.metaKey || e.shiftKey || !window.HTMLDialogElement) return;
    e.preventDefault();
    const id = card.dataset.film;
    const box = document.createElement('dialog');
    box.className = 'vff-dialog';
    box.setAttribute('aria-labelledby', 'vff-now');
    box.innerHTML = '<div class="vff"><div class="vff-top"><strong id="vff-now"></strong><button type="button" aria-label="Close video">×</button></div><video controls playsinline preload="metadata"></video><div class="vff-actions"></div></div>';
    const v = box.querySelector('video');
    const title = card.querySelector('strong').textContent;
    box.querySelector('strong').textContent = title;
    v.setAttribute('aria-label', title);
    v.poster = card.querySelector('img').src;
    v.src = '/factory-media/' + id + '.mp4';
    bind(v, id);
    const actions = box.querySelector('.vff-actions');
    for (const [label, url, event] of [
      ['Request a Project Quotation', '/contact?source_page=' + encodeURIComponent(location.pathname) + '&factory_video=' + id + '#quote-form', 'quote_click'],
      ['WhatsApp', 'https://wa.me/8618830278977?text=' + encodeURIComponent('Hello VISFURN, I watched ' + title + '. Can we discuss my project door requirements? ' + card.href), 'whatsapp_click'],
      ['Video details', card.href, '']]) {
      const link = document.createElement('a');
      link.textContent = label; link.href = url;
      if (event) { link.dataset.filmAction = event; link.dataset.film = id; }
      actions.append(link);
    }
    document.body.append(box);
    box.querySelector('button').onclick = () => box.close();
    box.onclick = event => { if (event.target === box) box.close(); };
    box.onclose = () => { v.pause(); v.removeAttribute('src'); v.load(); box.remove(); card.focus({ preventScroll: true }); };
    box.showModal();
    v.play().catch(() => {});
  });
})();
