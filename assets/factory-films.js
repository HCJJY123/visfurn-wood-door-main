(() => {
  const send = (action, id) => {
    (window.dataLayer ||= []).push({event:'factory_video_' + action, video_id:id,
      video_location:location.pathname, video_provider:'visfurn'});
  };
  function bind(video, id) {
    const seen = new Set();
    function once(key) {
      if (!seen.has(key)) { seen.add(key); send(key,id); }
    }
    video.addEventListener('playing', () => once('start'));
    video.addEventListener('timeupdate', () => {
      if (!seen.has('start') || video.seeking || !video.duration) return;
      for (const p of [25,50,75]) if (100*video.currentTime/video.duration >= p) once(p);
    });
    video.addEventListener('ended', () => once('complete'));
  }
  document.querySelectorAll('video[data-film]').forEach(v => bind(v,v.dataset.film));
  document.addEventListener('click', e => {
    const action=e.target.closest('[data-film-action]');
    if (action) send(action.dataset.filmAction,action.dataset.film);
    const card=e.target.closest('a.vff-card');
    if (!card || e.ctrlKey || e.metaKey || e.shiftKey || !window.HTMLDialogElement) return;
    e.preventDefault();
    const id=card.dataset.film;
    const box=document.createElement('dialog');
    box.className='vff-dialog';
    box.setAttribute('aria-labelledby','vff-now');
    box.innerHTML='<div class="vff"><div class="vff-top"><strong id="vff-now"></strong><button type="button" aria-label="Close video">×</button></div><video controls playsinline></video><div class="vff-actions"></div></div>';
    const v=box.querySelector('video');
    const title=card.querySelector('strong').textContent;
    box.querySelector('strong').textContent=title;
    v.setAttribute('aria-label',title);
    v.poster=card.querySelector('img').src;
    v.src='/factory-media/'+id+'.mp4';
    bind(v,id);
    const actions=box.querySelector('.vff-actions');
    for (const [label,url,event] of [
      ['Request a Quote','/contact?source_page='+encodeURIComponent(location.pathname)+'&factory_video='+id+'#quote-form','quote_click'],
      ['WhatsApp','https://wa.me/8618830278977?text='+encodeURIComponent('Hello VISFURN, I watched '+title+'. Can we discuss my door order? '+card.href),'whatsapp_click'],
      ['Video details',card.href,'']]) {
      const link=document.createElement('a');
      link.textContent=label; link.href=url;
      if(event){link.dataset.filmAction=event;link.dataset.film=id;}
      actions.append(link);
    }
    document.body.append(box);
    box.querySelector('button').onclick=()=>box.close();
    box.onclick=event=>{if(event.target===box)box.close()};
    box.onclose=()=>{v.pause();v.removeAttribute('src');v.load();box.remove();card.focus({preventScroll:true})};
    box.showModal();
    v.play().catch(()=>{});
  });
})();
