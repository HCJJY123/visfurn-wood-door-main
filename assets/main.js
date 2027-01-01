document.documentElement.classList.add('js-enabled');

const header = document.querySelector('[data-header]');
// Explicit QA URL is restricted to contact and its receipt, not ordinary visitor sessions.
const isQaInquiry = /^\/(?:contact|quote-request-success)(?:\/index\.html|\.html|\/)?$/.test(window.location.pathname || '') && /(?:^|[?&])vf_qa=1(?:&|$)/.test(window.location.search || '');
// Only a confirmed request may advance to the receipt. A tag callback is not
// evidence of delivery. Keep navigation independent of blocked or late GTM.
const receiptWaitMs = 750;
const receiptGate = () => {
  let finished = false;
  let navigate;
  const complete = () => {
    if (finished) return;
    finished = true;
    if (navigate) navigate();
  };
  return {
    complete,
    redirect(queued, action) {
      if (!queued || finished) {
        finished = true;
        window.setTimeout(action, 0);
        return;
      }
      navigate = action;
      window.setTimeout(complete, receiptWaitMs);
    }
  };
};
const confirmedReceipt = (response, data) =>
  response.ok && !response.redirected && !!data && typeof data === 'object' && !Array.isArray(data) &&
  (data.ok === true || (typeof data.next === 'string' && data.next.trim().length > 0)) &&
  (!('ok' in data) || data.ok === true) && (!('success' in data) || data.success === true) &&
  !('error' in data) && !('errors' in data) && !('resubmitKey' in data);
const track = (event, parameters = {}, onProcessed) => {
  if (isQaInquiry) return;
  try {
    if (!window.vfConsent?.allowed()) return;
    // Keep free text, destination, identifiers, search parameters and contact details out of analytics.
    const safe = {event};
    if (/^(initial_inquiry|engineering_details|homepage_rfq|inline_product_rfq)$/.test(parameters.inquiry_path)) safe.inquiry_path=parameters.inquiry_path;
    for (const key of ['attachment_pending_email','attachment_fallback','has_upload','gclid_present']) {
      if (typeof parameters[key]==='boolean') safe[key]=parameters[key];
    }
    if (parameters.page === window.location.pathname) safe.page=window.location.pathname;
    if (event === 'form_submit_success' && typeof onProcessed === 'function') {
      safe.eventCallback = onProcessed;
      safe.eventTimeout = receiptWaitMs;
    }
    if (typeof window.dataLayer?.push !== 'function') return false;
    window.dataLayer.push(safe);
    return true;
  } catch (_) { /* Tag failures must never interrupt an RFQ. */ }
};

document.addEventListener('visfurn:product-action', ({ detail }) => {
  if (!detail?.product_slug || !detail?.product_path) return;
  const event = detail.action === 'quote' ? 'product_quote_click' : detail.action === 'email' ? 'product_email_click' : null;
  if (event) track(event, { product_slug: detail.product_slug, product_path: detail.product_path });
});

const getMarketTrackingParameters = () => {
  const country = document.documentElement.dataset.marketCountry;
  const marketPage = document.documentElement.dataset.marketPage;
  if (!country || !marketPage) return null;

  return { market_country: country, market_page: marketPage, language: document.documentElement.lang || 'en' };
};

const setupMarketPageTracking = () => {
  const parameters = getMarketTrackingParameters();
  if (!parameters) return;

  track('market_page_view', parameters);
  document.querySelectorAll('[data-market-cta]').forEach((link) => {
    link.addEventListener('click', () => {
      track('market_cta_click', { ...parameters, cta_type: link.dataset.marketCta || 'quote' });
      if (link.dataset.marketCta === 'quote') track('market_quote_start', parameters);
    });
  });
  const quoteForm = document.querySelector('#quote-form');
  quoteForm?.querySelectorAll('input[type="file"]').forEach((input) => {
    input.addEventListener('change', () => {
      if (input.files?.length) track('market_schedule_upload', parameters);
    });
  });
};

const prefillMarketCountry = () => {
  const country = new URLSearchParams(window.location.search).get('market_country');
  const field = document.querySelector('input[name="country"]');
  if (country && field && !field.value) field.value = country;
};

const setupMarketsHubTracking = () => {
  if (!document.documentElement.hasAttribute('data-markets-hub')) return;

  const parameters = { market_page: '/markets', language: document.documentElement.lang || 'en' };
  track('markets_hub_view', parameters);
  document.querySelectorAll('[data-market-card]').forEach((link) => {
    link.addEventListener('click', () => {
      track('market_card_click', { ...parameters, market_name: link.dataset.marketCard || '' });
    });
  });
  document.querySelectorAll('[data-markets-quote]').forEach((link) => {
    link.addEventListener('click', () => track('markets_quote_click', parameters));
  });
};

setupMarketPageTracking();
setupMarketsHubTracking();
prefillMarketCountry();

const getSessionStorage = () => {
  try {
    return window.sessionStorage;
  } catch (error) {
    return null;
  }
};
const headerScrollSentinel = document.createElement('div');
headerScrollSentinel.setAttribute('aria-hidden', 'true');
headerScrollSentinel.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:12px;pointer-events:none;';
document.body.prepend(headerScrollSentinel);

if ('IntersectionObserver' in window) {
  const headerObserver = new IntersectionObserver((entries) => {
    header?.classList.toggle('scrolled', !entries[0].isIntersecting);
  });
  headerObserver.observe(headerScrollSentinel);
}

const setupHomeHeroCarousel = () => {
  const carousel = document.querySelector('[data-home-hero-carousel]');
  if (!carousel) return;

  const slides = Array.from(carousel.querySelectorAll('[data-home-hero-slide]'));
  const dots = Array.from(carousel.querySelectorAll('[data-home-hero-dot]'));
  if (slides.length < 2) return;

  let activeIndex = Math.max(0, slides.findIndex((slide) => slide.classList.contains('is-active')));
  let autoplayTimer = null;
  let hovered = false;
  let touchStartX = 0;
  let touchStartY = 0;
  let suppressSlideClick = false;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const skipBroken = (slide) => slide.hasAttribute('data-vf-unavailable');
  slides.forEach((slide, i) => slide.addEventListener('vf:slide-error', () => {
    const usable = slides.filter(s => !skipBroken(s));
    dots.forEach((dot, j) => {
      if (usable.length < 2 || skipBroken(slides[j])) dot.setAttribute('data-vf-unavailable', '');
    });
    if (!usable.length) {
      const band = carousel.closest('.contact-gallery-band');
      if (band) band.setAttribute('data-vf-unavailable', '');
      else carousel.classList.add('vf-hero-text');
      return;
    }
    if (i === activeIndex) activateSlide(i + 1);
  }));
  const activateSlide = (nextIndex) => {
    let candidate = (nextIndex + slides.length) % slides.length;
    if (slides.every(skipBroken)) return;
    while (skipBroken(slides[candidate])) candidate = (candidate + 1) % slides.length;
    activeIndex = candidate;
    slides.forEach((slide, index) => {
      const isActive = index === activeIndex;
      slide.classList.toggle('is-active', isActive);
      slide.setAttribute('aria-current', isActive ? 'true' : 'false');
      slide.tabIndex = isActive ? 0 : -1;
    });
    dots.forEach((dot, index) => {
      const isActive = index === activeIndex;
      dot.classList.toggle('is-active', isActive);
      dot.setAttribute('aria-pressed', String(isActive));
      dot.tabIndex = isActive ? 0 : -1;
    });
  };

  const nextSlide = () => activateSlide(activeIndex + 1);
  const stopAutoplay = () => {
    if (autoplayTimer) {
      window.clearInterval(autoplayTimer);
      autoplayTimer = null;
    }
  };
  const startAutoplay = () => {
    if (reduceMotion || autoplayTimer || slides.length < 2) return;
    autoplayTimer = window.setInterval(() => {
      if (!hovered) nextSlide();
    }, 5000);
  };

  dots.forEach((dot, index) => {
    dot.addEventListener('click', () => {
      activateSlide(index);
      stopAutoplay();
      startAutoplay();
    });
  });

  carousel.addEventListener('touchstart', (event) => {
    const touch = event.touches[0];
    if (!touch) return;
    hovered = true;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
  }, { passive: true });

  carousel.addEventListener('touchend', (event) => {
    const touch = event.changedTouches[0];
    if (!touch) return;

    const deltaX = touch.clientX - touchStartX;
    const deltaY = touch.clientY - touchStartY;
    const isHorizontalSwipe = Math.abs(deltaX) > 44 && Math.abs(deltaX) > Math.abs(deltaY) * 1.25;
    hovered = false;

    if (!isHorizontalSwipe) return;
    suppressSlideClick = true;
    activateSlide(activeIndex + (deltaX < 0 ? 1 : -1));
    stopAutoplay();
    startAutoplay();
    window.setTimeout(() => { suppressSlideClick = false; }, 350);
  }, { passive: true });

  carousel.addEventListener('click', (event) => {
    if (!suppressSlideClick) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  carousel.addEventListener('mouseenter', () => { hovered = true; });
  carousel.addEventListener('mouseleave', () => { hovered = false; });
  carousel.addEventListener('focusin', () => { hovered = true; });
  carousel.addEventListener('focusout', () => { hovered = false; });

  activateSlide(activeIndex);
  startAutoplay();
};

// Four-field RFQ: validate buyer's preferred contact before creating a submission attempt.
const parseLeadContact = (raw) => {
  const value = String(raw || '').trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return { email: value, _replyto: value };
  const normalized = value.replace(/[\s().-]/g, '');
  if (/^\+[1-9]\d{6,14}$/.test(normalized)) return { whatsapp: normalized };
  return null;
};
const validateLeadContact = (form) => {
  const field = form.querySelector('[name="buyer_contact"]');
  if (!field) return true; // older isolated legacy forms retain their native validation
  field.setCustomValidity(parseLeadContact(field.value) ? '' : 'Enter a valid email address or WhatsApp number beginning with + and country code.');
  return Boolean(parseLeadContact(field.value));
};
const attachLeadValidation = (form) => {
  form.querySelector('[name="buyer_contact"]')?.addEventListener('input', () => validateLeadContact(form));
};
const addContactToFormData = (fd) => {
  if (typeof fd.get !== 'function' || typeof fd.set !== 'function') return fd;
  const parsed = parseLeadContact(fd.get('buyer_contact'));
  if (parsed) for (const [key, value] of Object.entries(parsed)) fd.set(key, value);
  if (isQaInquiry) fd.set('qa_test', 'true');
  return fd;
};
const quoteForm = document.querySelector('#quote-form');
document.querySelectorAll('a[href^="mailto:"]').forEach((link) => {
  link.addEventListener('click', () => track('email_click', { page: window.location.pathname }));
});
document.addEventListener('click', (event) => {
  const wa = event.target instanceof Element ? event.target.closest('a[href*="wa.me/"], a[href*="api.whatsapp.com"], [data-track="whatsapp_click"]') : null;
  if (wa) {
    track('whatsapp_click', {
      page: window.location.pathname,
      placement: wa.dataset.ctaPlacement || wa.dataset.whatsappPlacement || 'whatsapp_link',
    });
  }
  const dl = event.target instanceof Element ? event.target.closest('a[download], a[href$=".csv"], a[href$=".pdf"], [data-catalog-download]') : null;
  if (dl) {
    track('catalog_download', {
      page: window.location.pathname,
      catalog_name: dl.dataset.catalogDownload || dl.getAttribute('href') || 'catalog',
    });
  }
}, true);

document.querySelectorAll('[data-file-upload]').forEach((upload) => {
  const input = upload.querySelector('[data-file-input], input[type="file"]');
  const trigger = upload.querySelector('[data-file-trigger]');
  const name = upload.querySelector('[data-file-name]');
  if (!input || !trigger || !name) return;

  trigger.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    name.textContent = input.files?.[0]?.name || 'No file chosen';
  });
});

if (quoteForm) {
  attachLeadValidation(quoteForm);
  let hasStarted = false;
  let isSubmitting = false;
  const successfulSubmissionIdsKey = 'vf_confirmed_quote_submission_ids';
  const confirmedSubmissionIdsMemory = new Set();
  const status = document.querySelector('#quote-form-status');
  const submitButton = quoteForm.querySelector('button[type="submit"]');
  const fileName = quoteForm.querySelector('[data-file-name]');
  const attemptField = quoteForm.querySelector('input[name="submission_attempt_id"]');

  const createSubmissionAttemptId = () => {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `vf-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  };

  const ensureSubmissionAttemptId = () => {
    if (!attemptField) return '';
    if (!attemptField.value) attemptField.value = createSubmissionAttemptId();
    return attemptField.value;
  };

  const readConfirmedSubmissionIds = () => {
    const merged = new Set(confirmedSubmissionIdsMemory);
    try {
      const value = getSessionStorage()?.getItem(successfulSubmissionIdsKey);
      const parsed = value ? JSON.parse(value) : [];
      if (Array.isArray(parsed)) parsed.forEach((id) => merged.add(id));
    } catch (error) {}
    return Array.from(merged);
  };

  const recordConfirmedSubmissionId = (attemptId) => {
    if (!attemptId) return;
    confirmedSubmissionIdsMemory.add(attemptId);
    const ids = readConfirmedSubmissionIds();
    try {
      getSessionStorage()?.setItem(successfulSubmissionIdsKey, JSON.stringify(ids.slice(-20)));
    } catch (error) {}
  };

  const setFormStatus = (message, state = '') => {
    if (!status) return;
    status.textContent = message;
    status.dataset.state = state;
  };

  const startNewInquiry = () => {
    if (attemptField) attemptField.value = createSubmissionAttemptId();
    setFormStatus('Ready for a new inquiry. Your next request will be submitted for delivery to rose@visfurn.com.', '');
  };

  const bindNewInquiryTriggers = () => {
    if (!status || typeof status.querySelectorAll !== 'function') return;
    status.querySelectorAll('[data-vf-quote-new-inquiry]').forEach((btn) => {
      if (btn.dataset.vfBound === 'true') return;
      btn.dataset.vfBound = 'true';
      btn.addEventListener('click', startNewInquiry);
    });
  };

  quoteForm.addEventListener('focusin', () => {
    if (hasStarted) return;
    hasStarted = true;
    track('form_start', { page: window.location.pathname });
  });

  quoteForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    validateLeadContact(quoteForm);
    if (!quoteForm.reportValidity()) return;

    const attemptId = ensureSubmissionAttemptId();
    if (attemptId && readConfirmedSubmissionIds().includes(attemptId)) {
      const hasAttachmentNotice = Boolean(
        status && (
          status.dataset?.state === 'partial-success'
          || (typeof status.querySelector === 'function' && status.querySelector('[data-attachment-fallback-notice="true"]'))
        )
      );
      if (hasAttachmentNotice) {
        if (typeof status.querySelector === 'function') {
          const noticeBox = status.querySelector('[data-attachment-fallback-notice="true"]');
          if (noticeBox && !noticeBox.querySelector('[data-vf-dup-note="true"]')) {
            const dupNote = document.createElement('p');
            dupNote.className = 'vf-attachment-notice__dup';
            dupNote.dataset.vfDupNote = 'true';
            dupNote.textContent = 'Your previous inquiry was already submitted. Click “Start a new inquiry” above before sending another request.';
            noticeBox.appendChild(dupNote);
          }
          bindNewInquiryTriggers();
        }
        return;
      }
      if (status) {
        status.dataset.state = 'success';
        status.textContent = 'This inquiry was already confirmed. Please start a new inquiry if you need to send another request.';
        status.innerHTML = 'This inquiry was already confirmed. <button type="button" class="vf-inline-rfq__reset" data-vf-quote-new-inquiry="true">Start a new inquiry</button> to send another request.';
        bindNewInquiryTriggers();
      }
      return;
    }

    isSubmitting = true;
    submitButton?.setAttribute('disabled', 'disabled');
    submitButton?.setAttribute('aria-busy', 'true');
    setFormStatus('Sending your project inquiry…', 'sending');
    const attributionValue = (name) => quoteForm.querySelector(`[name="${name}"]`)?.value || '';
    const submissionContext = {
      page: window.location.pathname,
      inquiry_path: quoteForm.querySelector('.rfq-more-details')?.open ? 'engineering_details' : 'initial_inquiry',
      submission_attempt_id: attemptId,
      landing_page: attributionValue('landing_page'),
      first_product_page: attributionValue('first_product_page'),
      product_page: attributionValue('product_page'),
      market_page: attributionValue('market_page'),
      destination_country: attributionValue('country'),
      utm_source: attributionValue('utm_source'),
      utm_medium: attributionValue('utm_medium'),
      utm_campaign: attributionValue('utm_campaign'),
      gclid_present: Boolean(attributionValue('gclid')),
      ai_source: attributionValue('ai_source')
    };
    track('form_submit_attempt', submissionContext);
    const marketParameters = getMarketTrackingParameters() || (submissionContext.market_page
      ? { market_country: submissionContext.destination_country, market_page: submissionContext.market_page, language: document.documentElement.lang || 'en' }
      : null);
    if (marketParameters) track('market_quote_submit_attempt', marketParameters);
    try {
      const buildJsonPayload = (fd, noteExtra = '') => {
        const payload = {};
        if (fd && typeof fd.entries === 'function') {
          for (const [key, val] of fd.entries()) {
            if (typeof File !== 'undefined' && val instanceof File) continue;
            if (val && typeof val === 'object' && 'size' in val && 'name' in val) continue;
            if (val !== '' && val !== null && val !== undefined) {
              payload[key] = String(val);
            }
          }
        }
        if (noteExtra) {
          payload.requirements = payload.requirements ? `${payload.requirements}\n\n${noteExtra}` : noteExtra;
        }
        return payload;
      };

      const fileInput = quoteForm.querySelector('input[type="file"]');
      const attachedFile = fileInput && fileInput.files && fileInput.files[0] && fileInput.files[0].size > 0
        ? fileInput.files[0]
        : null;
      const rawFormData = addContactToFormData(new FormData(quoteForm));
      let usedAttachmentFallback = false;
      let response;

      if (attachedFile) {
        response = await fetch(quoteForm.action, {
          method: 'POST',
          body: rawFormData,
          headers: { Accept: 'application/json' }
        });
        // If the form endpoint rejects the binary attachment (400/402/403/413/415), retry text fields as JSON
        // and ALWAYS adopt the final fallback response so any subsequent error (e.g. 500/429) is reported accurately.
        if (!response.ok && [400, 402, 403, 413, 415].includes(response.status)) {
          const fallbackPayload = buildJsonPayload(
            rawFormData,
            `[Attachment not uploaded via web form: ${attachedFile.name} — buyer advised to email drawing directly to rose@visfurn.com]`
          );
          const fallbackResp = await fetch(quoteForm.action, {
            method: 'POST',
            body: JSON.stringify(fallbackPayload),
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' }
          });
          response = fallbackResp;
          if (fallbackResp.ok) {
            usedAttachmentFallback = true;
          }
        }
      } else if (rawFormData && typeof rawFormData.entries === 'function') {
        response = await fetch(quoteForm.action, {
          method: 'POST',
          body: JSON.stringify(buildJsonPayload(rawFormData)),
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' }
        });
      } else {
        response = await fetch(quoteForm.action, {
          method: 'POST',
          body: rawFormData,
          headers: { Accept: 'application/json' }
        });
      }

      const result = await response.json().catch(() => null);

      if (!confirmedReceipt(response, result)) {
        const details = Array.isArray(result?.errors)
          ? result.errors.map((error) => error.message).filter(Boolean).join(' ')
          : '';
        const statusHint = response.status === 429
          ? 'Too many requests right now. Please wait a moment and try again.'
          : (details || (response.ok ? 'Submission could not be confirmed.' : `Request could not be completed (HTTP ${response.status || 'error'}).`));
        throw new Error(statusHint);
      }

      quoteForm.reset();
      if (attemptField) attemptField.value = attemptId;
      if (fileName) fileName.textContent = 'No file chosen';
      const escapeStatusHtml = (str) => String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const receiptUrl = new URL('/quote-request-success', window.location.origin);
      if (isQaInquiry) receiptUrl.searchParams.set('vf_qa', '1');
      const thankYouUrl = receiptUrl.href;
      recordConfirmedSubmissionId(attemptId);
      const successEventContext = usedAttachmentFallback
        ? { ...submissionContext, attachment_fallback: true, attachment_pending_email: true }
        : submissionContext;
      const receipt = usedAttachmentFallback ? null : receiptGate();
      track('door_form_submit', { page: window.location.pathname });
      const queued = track('form_submit_success', successEventContext, receipt?.complete);
      if (marketParameters) track('market_quote_submit_success', marketParameters);

      if (usedAttachmentFallback && attachedFile) {
        const safeFileName = escapeStatusHtml(attachedFile.name);
        const mailtoSubject = encodeURIComponent(`VISFURN Drawing / Schedule Attachment: ${attachedFile.name}`);
        const mailtoBody = encodeURIComponent(`Hello VISFURN team,\n\nI just submitted an inquiry on visfurn.com (Ref: ${attemptId || 'web-rfq'}). Please find my attached file (${attachedFile.name}) here.\n`);
        const mailtoHref = `mailto:rose@visfurn.com?subject=${mailtoSubject}&body=${mailtoBody}`;
        if (status) {
          status.dataset.state = 'partial-success';
          status.textContent = `Your text inquiry was submitted for delivery to rose@visfurn.com. However, your file "${attachedFile.name}" could not be uploaded automatically. Please email it directly to rose@visfurn.com.`;
          status.innerHTML = `<div class="vf-attachment-notice" data-attachment-fallback-notice="true"><strong>✓ Text inquiry submitted for delivery to rose@visfurn.com</strong><p>⚠ Your file <code>${safeFileName}</code> was <strong>not</strong> attached automatically. Please email this file directly to <a href="${mailtoHref}" data-track="email_click">rose@visfurn.com</a> so our team receives your drawing or door schedule.</p><div class="vf-attachment-notice__actions"><a class="vf-attachment-notice__btn" href="${mailtoHref}" data-track="email_click">Email ${safeFileName} to rose@visfurn.com</a><button type="button" class="vf-attachment-notice__reset" data-vf-quote-new-inquiry="true">Start a new inquiry</button><a class="vf-attachment-notice__link" href="${thankYouUrl}">Continue to confirmation page →</a></div></div>`;
          bindNewInquiryTriggers();
        }
      } else {
        setFormStatus('Thank you. Your inquiry was submitted for delivery to rose@visfurn.com. Redirecting you now…', 'success');
        receipt.redirect(queued, () => {
          if (attemptField && attemptField.value !== attemptId) return;
          try {
            window.location.replace(thankYouUrl);
          } catch (redirectError) {
            if (status) {
              status.innerHTML = `Your inquiry was submitted successfully. <a href="${thankYouUrl}">Open the confirmation page</a> or <button type="button" class="vf-inline-rfq__reset" data-vf-quote-new-inquiry="true">start a new inquiry</button>.`;
              bindNewInquiryTriggers();
            }
          }
        });
        window.setTimeout(() => {
          if (attemptField && attemptField.value !== attemptId) return;
          if (window.location.pathname === '/quote-request-success' || !status || status.dataset.state !== 'success') return;
          status.innerHTML = `Your inquiry was submitted successfully. <a href="${thankYouUrl}">Open the confirmation page</a> or <button type="button" class="vf-inline-rfq__reset" data-vf-quote-new-inquiry="true">start a new inquiry</button>.`;
          bindNewInquiryTriggers();
        }, 1200);
      }
    } catch (error) {
      setFormStatus(`We could not submit the inquiry (${error.message}). Your entered details remain in the form — please retry or email rose@visfurn.com directly.`, 'error');
      track('form_submit_error', submissionContext);
    } finally {
      isSubmitting = false;
      submitButton?.removeAttribute('disabled');
      submitButton?.removeAttribute('aria-busy');
    }
  });
}

document.querySelectorAll('.faq-question').forEach((question) => {
  const answerId = question.getAttribute('aria-controls');
  const answer = answerId ? document.getElementById(answerId) : null;
  const item = question.closest('.faq-item');
  if (!answer) return;

  const syncFaqState = () => {
    const isExpanded = question.getAttribute('aria-expanded') === 'true';
    answer.hidden = !isExpanded;
    item?.classList.toggle('is-open', isExpanded);
  };

  syncFaqState();
  question.addEventListener('click', () => {
    const isExpanded = question.getAttribute('aria-expanded') === 'true';
    question.setAttribute('aria-expanded', String(!isExpanded));
    syncFaqState();
  });
});

(function initVisfurnGlobalUi() {
  const localeOptions = [
    ['en', 'English'],
    ['es', 'Español'],
    ['ar', 'العربية'],
    ['mn', 'Монгол'],
    ['fr', 'Français'],
    ['pt', 'Português'],
    ['ru', 'Русский']
  ];
  const supportedLocales = new Set(localeOptions.map(([locale]) => locale));
  const translations = {
    'Home': { es: 'Inicio', ar: 'الرئيسية', fr: 'Accueil', pt: 'Início', de: 'Startseite', it: 'Home', ru: 'Главная', nl: 'Home' },
    'Products': { es: 'Productos', ar: 'المنتجات', fr: 'Produits', pt: 'Produtos', de: 'Produkte', it: 'Prodotti', ru: 'Продукты', nl: 'Producten' },
    'About Us': { es: 'Sobre nosotros', ar: 'من نحن', fr: 'À propos', pt: 'Sobre nós', de: 'Über uns', it: 'Chi siamo', ru: 'О компании', nl: 'Over ons' },
    'Projects': { es: 'Proyectos', ar: 'المشاريع', fr: 'Projets', pt: 'Projetos', de: 'Projekte', it: 'Progetti', ru: 'Проекты', nl: 'Projecten' },
    'Blogs': { es: 'Blogs', ar: 'المدونة', fr: 'Articles', pt: 'Blog', de: 'Blog', it: 'Blog', ru: 'Блог', nl: 'Blog' },
    'Blog': { es: 'Blog', ar: 'المدونة', fr: 'Articles', pt: 'Blog', de: 'Blog', it: 'Blog', ru: 'Блог', nl: 'Blog' },
    'FAQ': { es: 'Preguntas frecuentes', ar: 'الأسئلة الشائعة', fr: 'FAQ', pt: 'FAQ', de: 'FAQ', it: 'FAQ', ru: 'FAQ', nl: 'FAQ' },
    'Contact': { es: 'Contacto', ar: 'اتصل بنا', fr: 'Contact', pt: 'Contato', de: 'Kontakt', it: 'Contatti', ru: 'Контакты', nl: 'Contact' },
    'Menu': { es: 'Menú', ar: 'القائمة', fr: 'Menu', pt: 'Menu', de: 'Menü', it: 'Menu', ru: 'Меню', nl: 'Menu' },
    'Get Quote': { es: 'Solicitar cotización', ar: 'طلب عرض سعر', fr: 'Demander un devis', pt: 'Solicitar cotação', de: 'Angebot anfragen', it: 'Richiedi preventivo', ru: 'Запросить цену', nl: 'Offerte aanvragen' },
    'Get a Quote': { es: 'Solicitar cotización', ar: 'طلب عرض سعر', fr: 'Demander un devis', pt: 'Solicitar cotação', de: 'Angebot anfragen', it: 'Richiedi preventivo', ru: 'Запросить цену', nl: 'Offerte aanvragen' },
    'Start a Project': { es: 'Iniciar un proyecto', ar: 'بدء مشروع', fr: 'Démarrer un projet', pt: 'Iniciar um projeto', de: 'Projekt starten', it: 'Avvia un progetto', ru: 'Начать проект', nl: 'Project starten' },
    'Request quotation': { es: 'Solicitar cotización', ar: 'طلب عرض سعر', fr: 'Demander un devis', pt: 'Solicitar cotação', de: 'Angebot anfragen', it: 'Richiedi preventivo', ru: 'Запросить предложение', nl: 'Offerte aanvragen' },
    'Request a Project Quote': { es: 'Solicitar cotización del proyecto', ar: 'طلب عرض سعر للمشروع', fr: 'Demander un devis projet', pt: 'Solicitar cotação do projeto', de: 'Projektangebot anfragen', it: 'Richiedi preventivo progetto', ru: 'Запросить цену проекта', nl: 'Projectofferte aanvragen' },
    'View Collection': { es: 'Ver colección', ar: 'عرض المجموعة', fr: 'Voir la collection', pt: 'Ver coleção', de: 'Kollektion ansehen', it: 'Vedi collezione', ru: 'Смотреть коллекцию', nl: 'Bekijk collectie' },
    'Send Inquiry': { es: 'Enviar consulta', ar: 'إرسال استفسار', fr: 'Envoyer une demande', pt: 'Enviar consulta', de: 'Anfrage senden', it: 'Invia richiesta', ru: 'Отправить запрос', nl: 'Aanvraag sturen' },
    'WhatsApp': { es: 'WhatsApp', ar: 'واتساب', fr: 'WhatsApp', pt: 'WhatsApp', de: 'WhatsApp', it: 'WhatsApp', ru: 'WhatsApp', nl: 'WhatsApp' },
    'WhatsApp Business': { es: 'WhatsApp Business', ar: 'واتساب للأعمال', fr: 'WhatsApp Business', pt: 'WhatsApp Business', de: 'WhatsApp Business', it: 'WhatsApp Business', ru: 'WhatsApp Business', nl: 'WhatsApp Business' },
    'Email': { es: 'Correo', ar: 'البريد الإلكتروني', fr: 'Email', pt: 'E-mail', de: 'E-Mail', it: 'Email', ru: 'Почта', nl: 'E-mail' },
    'Chat on WhatsApp': { es: 'Chatear por WhatsApp', ar: 'الدردشة عبر واتساب', fr: 'Discuter sur WhatsApp', pt: 'Conversar no WhatsApp', de: 'Per WhatsApp chatten', it: 'Chat su WhatsApp', ru: 'Написать в WhatsApp', nl: 'Chat via WhatsApp' },
    'Top': { es: 'Arriba', ar: 'أعلى', fr: 'Haut', pt: 'Topo', de: 'Oben', it: 'Su', ru: 'Вверх', nl: 'Boven' },
    'Bottom': { es: 'Abajo', ar: 'أسفل', fr: 'Bas', pt: 'Base', de: 'Unten', it: 'Giù', ru: 'Вниз', nl: 'Onder' },
    'Product FAQ': { es: 'Preguntas de productos', ar: 'الأسئلة الشائعة للمنتجات', fr: 'FAQ produits', pt: 'FAQ de produtos', de: 'Produkt-FAQ', it: 'FAQ prodotti', ru: 'FAQ по продуктам', nl: 'Product-FAQ' },
    'Direct Factory Wooden Door Supply Since 2009 | Quality Verified': { es: 'Suministro directo de puertas desde fábrica desde 2009 | Calidad verificada', ar: 'توريد أبواب مباشر من المصنع منذ 2009 | جودة موثقة', fr: 'Fourniture directe d’usine depuis 2009 | Qualité vérifiée', pt: 'Fornecimento direto da fábrica desde 2009 | Qualidade verificada', de: 'Direkt ab Werk seit 2009 | Qualität geprüft', it: 'Fornitura diretta dalla fabbrica dal 2009 | Qualità verificata', ru: 'Прямые поставки с фабрики с 2009 года | Проверенное качество', nl: 'Directe fabriekslevering sinds 2009 | Kwaliteit gecontroleerd' }
  };

  const normalizeText = (value) => value.replace(/\s+/g, ' ').trim();
  // Language describes the current document, not a previous visitor preference.
  // Existing regional tags (pt-BR, mn-MN) are preserved. Language links lead to
  // real landing pages; they do not translate an unrelated English page.
  const documentLanguage = document.documentElement.lang || 'en';
  const declaredLocale = document.documentElement.dataset.vfPageLocale || documentLanguage.split('-')[0].toLowerCase();
  const pageLocale = supportedLocales.has(declaredLocale) ? declaredLocale : 'en';
  const getStoredLocale = () => pageLocale;

  let currentLocale = getStoredLocale();
  const getTranslation = (source, locale = currentLocale) => translations[source]?.[locale] || source;

  const applyLocale = (locale) => {
    currentLocale = supportedLocales.has(locale) ? locale : 'en';
    document.documentElement.lang = documentLanguage;
    document.documentElement.dir = currentLocale === 'ar' ? 'rtl' : 'ltr';
    document.body.classList.toggle('vf-rtl', currentLocale === 'ar');
    document.querySelectorAll('[data-vf-language-code]').forEach((label) => {
      label.textContent = currentLocale.toUpperCase();
    });
    document.querySelectorAll('[data-vf-language-link]').forEach((link) => {
      if (link.dataset.vfLanguageLink === currentLocale) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });

    const candidates = document.querySelectorAll('a, button, summary, .topbar, .vf-topbar, .vf-tab, .header-cta, .button, .vf-btn, .wpc-header-cta, .pdp-header-cta, [data-vf-i18n]');
    candidates.forEach((element) => {
      if (element.closest('.vf-language-switcher')) return;
      if (element.children.length > 0 && !element.querySelector('[data-vf-i18n-label]')) return;
      const label = element.querySelector('[data-vf-i18n-label]');
      const source = label?.dataset.vfSourceText || element.dataset.vfSourceText || normalizeText(element.textContent);
      if (!source || !translations[source]) return;
      element.dataset.vfSourceText = source;
      if (label) label.textContent = getTranslation(source);
      else element.textContent = getTranslation(source);
    });

    document.querySelectorAll('[data-vf-language-label]').forEach((element) => {
      element.textContent = currentLocale === 'en' ? 'Language' : localeOptions.find(([code]) => code === currentLocale)?.[1] || 'Language';
    });
  };

  const createLanguageSwitcher = () => {
    if (window.visfurnSetupLanguageMenu) return window.visfurnSetupLanguageMenu();
    if (document.querySelector('[data-vf-language-script]')) return;
    const script = document.createElement('script');
    script.src = '/assets/language-menu.js?v=20261010-v2';
    script.dataset.vfLanguageScript = 'true';
    document.head.append(script);
  };

  const whatsappSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.52 3.48A11.82 11.82 0 0 0 12.1 0 11.9 11.9 0 0 0 .2 11.9c0 2.1.55 4.15 1.6 5.96L.1 24l6.29-1.65a11.9 11.9 0 0 0 5.7 1.45h.01A11.9 11.9 0 0 0 24 11.9a11.82 11.82 0 0 0-3.48-8.42Zm-8.42 18.3h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.73.98 1-3.64-.23-.37a9.86 9.86 0 1 1 8.36 4.62Zm5.42-7.38c-.3-.15-1.77-.87-2.05-.97-.28-.1-.49-.15-.7.15-.2.3-.8.97-.98 1.17-.18.2-.36.23-.66.08-.3-.15-1.25-.46-2.38-1.46-.88-.78-1.47-1.75-1.64-2.05-.17-.3-.02-.46.13-.61.13-.13.3-.36.45-.54.15-.18.2-.3.3-.5.1-.2.05-.38-.03-.53-.08-.15-.7-1.68-.96-2.3-.25-.6-.51-.52-.7-.53h-.6c-.2 0-.53.08-.8.38-.28.3-1.06 1.03-1.06 2.5 0 1.47 1.08 2.9 1.23 3.1.15.2 2.13 3.25 5.16 4.55.72.31 1.28.49 1.72.63.72.23 1.38.2 1.9.12.58-.09 1.77-.72 2.02-1.42.25-.7.25-1.3.18-1.42-.08-.13-.28-.2-.58-.35Z"/></svg>';

  const setupNativeActionLabels = () => {
    document.querySelectorAll('.vf-sticky a[href*="/contact"], .pdp-sticky-bar a[href*="/contact"]').forEach((link) => {
      link.dataset.vfSourceText = 'Send Inquiry';
      link.dataset.vfI18n = 'Send Inquiry';
      link.textContent = getTranslation('Send Inquiry');
    });
    document.querySelectorAll('.vf-sticky a[href*="wa.me"], .pdp-sticky-bar a[href*="wa.me"]').forEach((link) => {
      link.dataset.vfSourceText = 'WhatsApp';
      link.dataset.vfI18n = 'WhatsApp';
      link.textContent = getTranslation('WhatsApp');
    });
  };

  const emailSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.8 5.5A2.5 2.5 0 0 1 5.3 3h13.4a2.5 2.5 0 0 1 2.5 2.5v13a2.5 2.5 0 0 1-2.5 2.5H5.3a2.5 2.5 0 0 1-2.5-2.5v-13Zm2.2.2 6.6 5.25a.65.65 0 0 0 .8 0L19 5.7V5.5a.3.3 0 0 0-.3-.3H5.3a.3.3 0 0 0-.3.3v.2Zm14 1.7-5.2 4.15a2.85 2.85 0 0 1-3.6 0L5 7.4v11.1c0 .17.13.3.3.3h13.4c.17 0 .3-.13.3-.3V7.4Z"/></svg>';

  const setupHeaderActions = () => {
    const target = document.querySelector('.site-header, .vf-header-in, .wpc-header-inner, .pdp-header .pdp-header-inner');
    if (!target || target.querySelector('[data-vf-header-actions]')) return;
    const cta = target.querySelector('.header-cta, .vf-btn-primary, .wpc-header-cta, .pdp-header-cta');
    const actions = document.createElement('div');
    actions.dataset.vfHeaderActions = 'true';
    actions.className = 'vf-header-actions';
    const whatsapp = document.createElement('a');
    whatsapp.className = 'vf-header-whatsapp';
    whatsapp.href = 'https://wa.me/8618830278977?text=Hello%20VISFURN%2C%20I%20would%20like%20a%20quote%20for%20a%20door%20project.%0A%0ADoor%20type%20%2F%20application%3A%20%0AQuantity%20(sets)%3A%20%0ADoor%20leaf%20%2F%20opening%20size%3A%20%0AFinished%20wall%20thickness%3A%20%0ALeaf%20only%20%2F%20complete%20door%20set%3A%20%0AFrame%20%2F%20hardware%20requirements%3A%20%0AFinish%20%2F%20color%3A%20%0ADestination%20country%20%2F%20port%3A%20%0ARequired%20delivery%20date%3A%20%0ADrawings%20%2F%20door%20schedule%20available%3A%20%0A%0APlease%20share%20a%20quotation%20with%20the%20supply%20scope%2C%20sample%20options%20and%20production%20lead%20time.%20Thank%20you.%0A%0A---%20Attribution%20---%0ASource%3A%20website_whatsapp%0APage%3A%20VISFURN%20website%0AIntent%3A%20request_door_quote%0AURL%3A%20https%3A%2F%2Fwww.visfurn.com%2F';
    whatsapp.target = '_blank';
    whatsapp.rel = 'nofollow noopener';
    whatsapp.setAttribute('aria-label', 'WhatsApp');
    whatsapp.innerHTML = `<span class="vf-header-icon" aria-hidden="true">${whatsappSvg}</span><span data-vf-i18n-label data-vf-source-text="WhatsApp">${getTranslation('WhatsApp')}</span>`;
    const email = document.createElement('a');
    email.className = 'vf-header-email';
    email.setAttribute('aria-label', 'Email');
    email.href = 'mailto:rose@visfurn.com?subject=VISFURN%20Door%20Project%20Inquiry';
    email.dataset.vfSourceText = 'Email';
    email.dataset.vfI18n = 'Email';
    email.innerHTML = `<span class="vf-header-icon" aria-hidden="true">${emailSvg}</span><span data-vf-i18n-label data-vf-source-text="Email">${getTranslation('Email')}</span>`;
    if (cta) {
      target.insertBefore(actions, target.querySelector('.vf-language-switcher') || cta);
      actions.append(whatsapp, email);
      cta.remove();
    } else {
      actions.append(whatsapp, email);
      target.insertBefore(actions, target.querySelector('.vf-language-switcher'));
    }

  };

  const getPageQuoteHref = () => {
    const path = location.pathname.replace(/\/index\.html$|\.html$|\/$/, '');
    const category = {
      '/products/entrance-doors': 'entrance-doors',
      '/products/exterior-doors': 'exterior-doors',
      '/products/fire-security-doors': 'fire-security-doors',
      '/products/hospital-doors': 'hospital-doors',
      '/products/hotel-doors': 'hotel-doors',
      '/products/interior-doors': 'interior-doors',
      '/products/school-doors': 'school-doors',
      '/products/wooden-doors': 'wooden-doors',
      '/products/wpc-doors': 'wpc-doors'
    }[path];
    return category
      ? `/contact?product=${category}&source_page=${encodeURIComponent(path)}#quote-form`
      : '/contact#quote-form';
  };

  const setupFloatingActions = () => {
    if (document.querySelector('[data-vf-floating-whatsapp]')) return;
    const whatsapp = document.createElement('a');
    whatsapp.dataset.vfFloatingWhatsapp = 'true';
    whatsapp.className = 'vf-whatsapp-float';
    whatsapp.href = 'https://wa.me/8618830278977?text=Hello%20VISFURN%2C%20I%20would%20like%20a%20quote%20for%20a%20door%20project.%0A%0ADoor%20type%20%2F%20application%3A%20%0AQuantity%20(sets)%3A%20%0ADoor%20leaf%20%2F%20opening%20size%3A%20%0AFinished%20wall%20thickness%3A%20%0ALeaf%20only%20%2F%20complete%20door%20set%3A%20%0AFrame%20%2F%20hardware%20requirements%3A%20%0AFinish%20%2F%20color%3A%20%0ADestination%20country%20%2F%20port%3A%20%0ARequired%20delivery%20date%3A%20%0ADrawings%20%2F%20door%20schedule%20available%3A%20%0A%0APlease%20share%20a%20quotation%20with%20the%20supply%20scope%2C%20sample%20options%20and%20production%20lead%20time.%20Thank%20you.%0A%0A---%20Attribution%20---%0ASource%3A%20website_whatsapp%0APage%3A%20VISFURN%20website%0AIntent%3A%20request_door_quote%0AURL%3A%20https%3A%2F%2Fwww.visfurn.com%2F';
    whatsapp.target = '_blank';
    whatsapp.rel = 'nofollow noopener';
    whatsapp.setAttribute('aria-label', 'WhatsApp');
    whatsapp.innerHTML = `<span aria-hidden="true">${whatsappSvg}</span><span data-vf-i18n-label data-vf-source-text="WhatsApp">${getTranslation('WhatsApp')}</span>`;
    const inquiry = document.createElement('a');
    inquiry.className = 'vf-inquiry-float';
    inquiry.href = getPageQuoteHref();
    inquiry.dataset.vfInquiryFloat = 'true';
    inquiry.dataset.vfSourceText = 'Get Quote';
    inquiry.dataset.vfI18n = 'Get Quote';
    inquiry.innerHTML = '<span aria-hidden="true">↗</span><span data-vf-i18n-label data-vf-source-text="Get Quote">' + getTranslation('Get Quote') + '</span>';
    const actions = document.createElement('div');
    const contactPage = /^\/contact(?:\/index\.html|\.html|\/)?$/.test(location.pathname);
    actions.className = 'vf-floating-actions vf-unified-dock';
    actions.setAttribute('aria-label', 'Contact VISFURN');
    actions.append(whatsapp);
    if (!contactPage) actions.append(inquiry);
    document.body.appendChild(actions);

    // Match the compact header in both orientations, including when a trackpad is connected.
    const tablet = window.matchMedia('(min-width: 621px) and (max-width: 1199px), (min-width: 621px) and (any-pointer: coarse)');

    const mobile = window.matchMedia('(max-width: 620px), (pointer: coarse)');
    let isTablet;
    let threshold;
    let visible;
    const syncMobileActions = () => {
      const show = window.scrollY >= threshold;
      if (show === visible) return;
      visible = show;
      actions.hidden = (isTablet || mobile.matches) && !show;
      document.body.classList.toggle('vf-mobile-actions-visible', show);
    };
    const updateLayout = () => {
      isTablet = tablet.matches || (window.innerWidth >= 621 && navigator.maxTouchPoints > 1);
      actions.classList.toggle('vf-tablet-actions', isTablet);
      threshold = isTablet ? window.innerHeight
        : mobile.matches ? Math.max(240, Math.round(window.innerHeight * 0.9)) : Infinity;
      visible = undefined;
      syncMobileActions();
    };
    updateLayout();
    window.addEventListener('scroll', syncMobileActions, { passive: true });
    window.addEventListener('resize', updateLayout);
    window.addEventListener('pageshow', updateLayout);
    tablet.addEventListener('change', updateLayout);
    mobile.addEventListener('change', updateLayout);
  };

  const setupPageAnchors = () => {
    if (document.querySelector('[data-vf-page-anchors]')) return;
    const anchors = document.createElement('nav');
    anchors.dataset.vfPageAnchors = 'true';
    anchors.className = 'vf-page-anchors';
    anchors.setAttribute('aria-label', 'Page navigation');
    anchors.innerHTML = '<button class="vf-page-anchor" type="button" data-vf-scroll="top" data-vf-i18n="Top" data-vf-source-text="Top" aria-label="Top"><span class="vf-page-anchor-icon" aria-hidden="true">↑</span><span class="vf-page-anchor-label vf-visually-hidden" data-vf-i18n-label data-vf-source-text="Top">Top</span></button><button class="vf-page-anchor" type="button" data-vf-scroll="bottom" data-vf-i18n="Bottom" data-vf-source-text="Bottom" aria-label="Bottom"><span class="vf-page-anchor-icon" aria-hidden="true">↓</span><span class="vf-page-anchor-label vf-visually-hidden" data-vf-i18n-label data-vf-source-text="Bottom">Bottom</span></button>';
    anchors.querySelector('[data-vf-scroll="top"]').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    anchors.querySelector('[data-vf-scroll="bottom"]').addEventListener('click', () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' }));
    document.body.appendChild(anchors);
  };

  const zoomSelector = '.editorial-media img, .vf-main-img img, .wpc-stage img, .pdp-main-stage img, #pdp-main-image';
  let zoomImages = [];
  let lightbox;
  let activeZoomIndex = 0;
  let restoreFocus;

  const getZoomImages = () => Array.from(document.querySelectorAll(zoomSelector)).filter((image) => {
    // Banner images are navigation/decoration, never lightbox entries.
    // The adjacent-header form covers older editorial hero markup.
    if (image.closest('.editorial-media--hero, .editorial-detail-header + .editorial-media, [data-home-hero-carousel], .category-hero')) return false;
    if (image.closest('.product-visual, .product-card, .card-media, .featured-door-media, .category-hero, .vf-thumb, .wpc-thumb, .pdp-thumb-btn')) return false;
    return image.dataset.fullSrc || image.currentSrc || image.src;
  });

  const createLightbox = () => {
    if (lightbox) return lightbox;
    lightbox = document.createElement('div');
    lightbox.className = 'vf-lightbox';
    lightbox.hidden = true;
    lightbox.setAttribute('role', 'dialog');
    lightbox.setAttribute('aria-modal', 'true');
    lightbox.setAttribute('aria-label', 'Expanded image');
    lightbox.innerHTML = '<div class="vf-lightbox-dialog"><button class="vf-lightbox-close" type="button" aria-label="Close image">×</button><button class="vf-lightbox-nav vf-lightbox-nav--prev" type="button" aria-label="Previous image">‹</button><div><img class="vf-lightbox-image" alt=""><p class="vf-lightbox-caption"></p></div><button class="vf-lightbox-nav vf-lightbox-nav--next" type="button" aria-label="Next image">›</button></div>';
    lightbox.addEventListener('click', (event) => {
      if (event.target === lightbox) closeLightbox();
    });
    lightbox.querySelector('.vf-lightbox-close').addEventListener('click', closeLightbox);
    lightbox.querySelector('.vf-lightbox-nav--prev').addEventListener('click', () => showLightbox(activeZoomIndex - 1));
    lightbox.querySelector('.vf-lightbox-nav--next').addEventListener('click', () => showLightbox(activeZoomIndex + 1));
    document.body.appendChild(lightbox);
    return lightbox;
  };

  const showLightbox = (index) => {
    zoomImages = getZoomImages();
    if (!zoomImages.length) return;
    activeZoomIndex = (index + zoomImages.length) % zoomImages.length;
    const image = zoomImages[activeZoomIndex];
    const box = createLightbox();
    const preview = box.querySelector('.vf-lightbox-image');
    preview.src = image.dataset.zoomSrc || image.dataset.fullSrc || image.currentSrc || image.src;
    preview.alt = image.alt || '';
    box.querySelector('.vf-lightbox-caption').textContent = image.alt || '';
    box.querySelector('.vf-lightbox-nav--prev').hidden = zoomImages.length < 2;
    box.querySelector('.vf-lightbox-nav--next').hidden = zoomImages.length < 2;
    restoreFocus = document.activeElement;
    box.hidden = false;
    document.body.classList.add('vf-lightbox-open');
    box.querySelector('.vf-lightbox-close').focus();
  };

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.hidden = true;
    document.body.classList.remove('vf-lightbox-open');
    restoreFocus?.focus?.();
  }

  const setupImageZoom = () => {
    getZoomImages().forEach((image) => {
      image.classList.add('vf-zoomable-image');
      image.setAttribute('tabindex', '0');
      image.setAttribute('role', 'button');
      image.setAttribute('aria-label', image.alt ? `Expand image: ${image.alt}` : 'Expand image');
      image.addEventListener('click', () => showLightbox(getZoomImages().indexOf(image)));
      image.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          showLightbox(getZoomImages().indexOf(image));
        }
      });
    });
  };

  document.addEventListener('keydown', (event) => {
    if (!lightbox || lightbox.hidden) return;
    if (event.key === 'Escape') closeLightbox();
    if (event.key === 'ArrowLeft') showLightbox(activeZoomIndex - 1);
    if (event.key === 'ArrowRight') showLightbox(activeZoomIndex + 1);
  });
  document.addEventListener('contextmenu', (event) => {
    if (event.target.closest('img')) event.preventDefault();
  });
  document.addEventListener('dragstart', (event) => {
    if (event.target.closest('img')) event.preventDefault();
  });

  const setupSiteNavigation = () => {
    if (document.querySelector('.site-header[data-vf-navigation-initialized]')) return;
    // Keep the currently applied stylesheet in place. Changing its href removes
    // its CSS while the replacement loads, exposing the entire navigation.
    const navigationReady = getComputedStyle(document.documentElement)
      .getPropertyValue('--vf-navigation-ready').trim() === '1';
    if (!navigationReady) {
      let stylesheet = document.querySelector('link[data-vf-navigation-styles]');
      if (!stylesheet) {
        stylesheet = document.createElement('link');
        stylesheet.rel = 'stylesheet';
        stylesheet.href = '/assets/global-ui.css?v=20261109-navigation-paint-v1';
        stylesheet.dataset.vfNavigationStyles = 'pending';
        stylesheet.addEventListener('load', () => {
          stylesheet.dataset.vfNavigationStyles = 'loaded';
          setupSiteNavigation();
        }, { once: true });
        document.head.append(stylesheet);
      }
      // A slow or failed upgrade leaves the original navigation usable.
      return;
    }
    let siteHeader = document.querySelector('.site-header');
    let quoteHref = getPageQuoteHref();
    if ((!siteHeader || !siteHeader.querySelector('.nav')) && document.documentElement.lang.toLowerCase().startsWith('en')) {
      const legacyHeader = siteHeader || document.querySelector('header.vf-header, header.wpc-header, header.pdp-header, header.pvc-header, header.brown-header, header.smart-header, header.hub-header, header.ld-header, body > header:has(.nav-links), body > header.hero-section, body > .nav, body.vf-product-detail > header');
      if (legacyHeader) {
        quoteHref = legacyHeader.querySelector('a[href*="/contact"][href*="#quote-form"]')?.getAttribute('href') || quoteHref;
        siteHeader = document.createElement('header');
        siteHeader.className = 'site-header';
        siteHeader.dataset.header = '';
        const originalBrand = legacyHeader.querySelector('a[href="/"]:has(img)');
        const sharedBrand = originalBrand?.cloneNode(true) || document.createElement('a');
        sharedBrand.className = 'brand';
        sharedBrand.href = '/';
        sharedBrand.setAttribute('aria-label', 'Visfurn home');
        if (!originalBrand) {
          const image = document.createElement('img');
          image.src = '/assets/brand/visfurn-logo-door-v2-360.webp';
          image.alt = 'Visfurn';
          image.width = 154;
          image.height = 115;
          sharedBrand.append(image);
        }
        sharedBrand.querySelector('img').className = 'brand-logo';
        const sharedNav = document.createElement('nav');
        sharedNav.className = 'nav';
        siteHeader.append(sharedBrand, sharedNav);
        // CSS loads asynchronously: preserve controls initialized on the old header.
        const languageControl = document.querySelector('.vf-language-switcher');
        const contactControls = legacyHeader.querySelector('[data-vf-header-actions]');
        if (languageControl) siteHeader.append(languageControl);
        if (contactControls) siteHeader.append(contactControls);
        legacyHeader.before(siteHeader);
        if (!legacyHeader.classList.contains('hero-section')) legacyHeader.classList.add('vf-replaced-header');
      }
    }
    const siteNav = siteHeader?.querySelector('.nav');
    if (!siteNav || !document.documentElement.lang.toLowerCase().startsWith('en')) return;

    const whatsapp = 'https://wa.me/8618830278977?text=Hello%20VISFURN%2C%20I%20would%20like%20a%20quote%20for%20a%20door%20project.%0A%0ADoor%20type%20%2F%20application%3A%20%0AQuantity%20(sets)%3A%20%0ADoor%20leaf%20%2F%20opening%20size%3A%20%0AFinished%20wall%20thickness%3A%20%0ALeaf%20only%20%2F%20complete%20door%20set%3A%20%0AFrame%20%2F%20hardware%20requirements%3A%20%0AFinish%20%2F%20color%3A%20%0ADestination%20country%20%2F%20port%3A%20%0ARequired%20delivery%20date%3A%20%0ADrawings%20%2F%20door%20schedule%20available%3A%20%0A%0APlease%20share%20a%20quotation%20with%20the%20supply%20scope%2C%20sample%20options%20and%20production%20lead%20time.%20Thank%20you.%0A%0A---%20Attribution%20---%0ASource%3A%20website_whatsapp%0APage%3A%20VISFURN%20website%0AIntent%3A%20request_door_quote%0AURL%3A%20https%3A%2F%2Fwww.visfurn.com%2F';
    const email = 'mailto:rose@visfurn.com?subject=VISFURN%20Door%20Project%20Inquiry';
    const menuData = [
      { label: 'Home', href: '/' },
      { label: 'Products', href: '/products', items: [
        ['WPC Doors', '/products/wpc-doors'], ['Interior Wooden Doors', '/products/interior-doors'],
        ['Hotel Doors', '/products/hotel-doors'], ['Hospital Doors', '/products/hospital-doors'], ['School Doors', '/products/school-doors'],
        ['View All Door Categories', '/products']
      ] },
      { label: 'About Us', href: '/about', items: [
        ['Company Profile', '/about#company-profile'], ['Factory', '/about#factory'],
        ['Manufacturing Process', '/about#manufacturing-process'], ['Quality Control', '/about#quality-control']
      ] },
      { label: 'Projects', href: '/projects', items: [
        ['All Projects', '/projects#all-projects'],
        ['Hotel Door Package', '/case-study/mexico-boutique-hotel-moisture-resistant-bathroom-doors'],
        ['Apartment Door Package', '/case-study/philippines-apartment-interior-wpc-door-package-humid-project'],
        ['Hospital Door Planning', '/case-study/hospital-door-package-specification-planning'],
        ['Saudi Hotel & Apartment Door Planning', '/solutions/saudi-arabia-hotel-apartment-doors']
      ] },
      { label: 'Blogs', href: '/blog', items: [
        ['All Articles', '/blog#all-articles'],
        ['Hotel Door Buying Guide', '/blog/hotel-door-package-checklist-guestroom-bathroom-fire-hardware'],
        ['WPC Material Guide', '/blog/bathroom-utility-room-door-material-guide'],
        ['Project Door Schedule', '/blog/door-schedule-takeoff-checklist-for-bulk-orders']
      ] },
      { label: 'FAQ', href: '/faq', items: [
        ['All FAQs', '/faq'], ['Product Selection', '/faq#materials-door-selection'],
        ['Customization', '/faq#oem-odm'], ['Project Orders', '/faq#project-orders'],
        ['Packing & Shipping', '/faq#packing-cbm-shipping']
      ] },
      { label: 'Contact', href: '/contact', items: [
        ['Contact Visfurn', '/contact'], ['Get 2026–2027 Catalog & Price List', quoteHref],
        ['WhatsApp', whatsapp], ['Email', email]
      ] }
    ];

    const currentPath = location.pathname.replace(/\/index\.html$|\.html$|\/$/, '') || '/';
    const isCurrent = (href) => href.startsWith('/') && (href.includes('#') ?
      href === currentPath + location.hash : href === currentPath);
    const isSection = (href) => href === '/' ? currentPath === '/' :
      currentPath === href || currentPath.startsWith(href + '/') ||
      (href === '/blog' && currentPath.startsWith('/blog/')) ||
      (href === '/projects' && currentPath.startsWith('/case-study/'));
    const link = (label, href, className) => {
      const anchor = document.createElement('a');
      anchor.className = className;
      anchor.href = href;
      anchor.textContent = label;
      if (isCurrent(href)) anchor.setAttribute('aria-current', 'page');
      else if (className === 'vf-menu-link' && href.startsWith('/products/') && currentPath.startsWith(href + '/')) {
        anchor.setAttribute('aria-current', 'location');
      }
      if (href.startsWith('https://')) {
        anchor.target = '_blank';
        anchor.rel = 'nofollow noopener';
      }
      return anchor;
    };

    siteHeader.classList.add('vf-site-nav');
    siteNav.className = 'nav vf-navigation';
    siteNav.setAttribute('aria-label', 'Primary navigation');
    siteNav.id = 'vf-primary-nav';
    siteNav.replaceChildren();
    const items = [];
    menuData.forEach((entry, index) => {
      if (!entry.items) {
        siteNav.append(link(entry.label, entry.href, 'vf-nav-link'));
        return;
      }
      const item = document.createElement('div');
      item.className = 'vf-menu-item';
      if (isSection(entry.href)) item.classList.add('vf-current');
      const row = document.createElement('div');
      row.className = 'vf-menu-row';
      row.append(link(entry.label, entry.href, 'vf-nav-link'));
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'vf-menu-arrow';
      button.setAttribute('aria-label', `Expand ${entry.label} menu`);
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', `vf-nav-panel-${index}`);
      button.innerHTML = '<span aria-hidden="true"></span>';
      row.append(button);
      const panel = document.createElement('div');
      panel.id = `vf-nav-panel-${index}`;
      panel.className = 'vf-menu-panel';
      panel.hidden = true;
      if (entry.label === 'Products') panel.classList.add('vf-products-panel');
      if (index > 3) panel.classList.add('vf-menu-panel-right');
      panel.setAttribute('aria-label', `${entry.label} links`);
      entry.items.forEach(([label, href]) => panel.append(link(label, href, 'vf-menu-link')));
      item.append(row, panel);
      siteNav.append(item);
      items.push({ item, button, panel });
    });

    const footer = document.createElement('div');
    footer.className = 'vf-nav-footer';
    footer.hidden = true;
    footer.append(link('Request a Quote', quoteHref, 'vf-nav-footer-quote'),
      link('WhatsApp', whatsapp, 'vf-nav-footer-link'), link('Email', email, 'vf-nav-footer-link'));
    siteNav.append(footer);

    let menuToggle = siteHeader.querySelector('[data-menu-toggle]');
    if (!menuToggle) {
      menuToggle = document.createElement('button');
      siteHeader.insertBefore(menuToggle, siteNav);
    }
    menuToggle.className = 'menu-toggle vf-menu-toggle';
    menuToggle.type = 'button';
    menuToggle.dataset.menuToggle = '';
    menuToggle.setAttribute('aria-controls', siteNav.id);
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', 'Open navigation');
    menuToggle.textContent = 'Menu';

    const mobile = matchMedia('(max-width: 1199px)');
    let openedByClick = null;
    const closePanels = () => {
      openedByClick = null;
      items.forEach(({ item, button, panel }) => {
        item.classList.remove('is-open');
        panel.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-label', `Expand ${item.querySelector('.vf-nav-link').textContent} menu`);
      });
    };
    const closeNav = () => {
      siteNav.classList.remove('open');
      footer.hidden = true;
      document.body.classList.remove('nav-open');
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.setAttribute('aria-label', 'Open navigation');
      menuToggle.textContent = 'Menu';
      closePanels();
    };
    const openPanel = (target) => items.forEach(({ item, button, panel }) => {
      const open = item === target;
      panel.hidden = !open;
      item.classList.toggle('is-open', open);
      button.setAttribute('aria-expanded', String(open));
      button.setAttribute('aria-label', `${open ? 'Collapse' : 'Expand'} ${item.querySelector('.vf-nav-link').textContent} menu`);
    });
    items.forEach(({ item, button }) => {
      button.addEventListener('click', () => {
        if (item.classList.contains('is-open') && openedByClick === item) closePanels();
        else { openPanel(item); openedByClick = item; }
      });
      item.addEventListener('mouseenter', () => { if (!mobile.matches) { openPanel(item); openedByClick = null; } });
      item.addEventListener('focusin', () => { if (!mobile.matches) openPanel(item); });
      item.addEventListener('mouseleave', () => { if (!mobile.matches) closePanels(); });
    });
    document.addEventListener('focusin', (event) => {
      if (!mobile.matches && !siteNav.contains(event.target)) closePanels();
    });
    menuToggle.addEventListener('click', () => {
      if (siteNav.classList.contains('open')) return closeNav();
      siteNav.classList.add('open');
      footer.hidden = false;
      document.body.classList.add('nav-open');
      siteHeader.style.setProperty('--vf-nav-top', `${siteHeader.getBoundingClientRect().bottom}px`);
      menuToggle.setAttribute('aria-expanded', 'true');
      menuToggle.setAttribute('aria-label', 'Close navigation');
      menuToggle.textContent = 'Close';
    });
    siteNav.addEventListener('click', (event) => { if (event.target.closest('a')) closeNav(); });
    document.addEventListener('click', (event) => {
      if (!siteHeader.contains(event.target)) { closePanels(); if (mobile.matches) closeNav(); }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      const wasOpen = siteNav.classList.contains('open') || items.some(({ item }) => item.classList.contains('is-open'));
      closeNav();
      if (wasOpen) menuToggle.focus();
    });
    mobile.addEventListener('change', closeNav);
    window.addEventListener('resize', () => {
      if (siteNav.classList.contains('open')) siteHeader.style.setProperty('--vf-nav-top', `${siteHeader.getBoundingClientRect().bottom}px`);
    });
    createLanguageSwitcher();
    setupHeaderActions();
    siteHeader.dataset.vfNavigationInitialized = 'true';
  };

  const setupProductAttribution = () => {
    if (!location.pathname.startsWith('/products')) return;
    const attribution = document.querySelector('main > .visfurn-brand-attribution');
    if (!attribution) return;
    const placeholder = document.createComment('Product attribution position');
    attribution.before(placeholder);
    const mobileProduct = matchMedia('(max-width: 620px)');
    const placeAttribution = () => {
      if (mobileProduct.matches) attribution.parentElement.append(attribution);
      else placeholder.after(attribution);
    };
    mobileProduct.addEventListener('change', placeAttribution);
    placeAttribution();
  };

setupSiteNavigation();
setupProductAttribution();
createLanguageSwitcher();
setupHomeHeroCarousel();
setupHeaderActions();
setupNativeActionLabels();
setupFloatingActions();
  setupPageAnchors();
  setupImageZoom();
  applyLocale(currentLocale);
})();

(() => {
  const currentPath = window.location.pathname;
  function attribute() {
  if (!window.vfConsent?.allowed()) return;
  const params = new URLSearchParams(window.location.search);
  const storageKey = 'vf_landing_v3';
  const getLocalStorage = () => {
    try {
      return window.localStorage;
    } catch (error) {
      return null;
    }
  };
  const storage = getLocalStorage();
  let session;
  try { session = window.sessionStorage; } catch (error) {}
  const aiSources = ['chatgpt.com', 'chat.openai.com', 'gemini.google.com', 'perplexity.ai', 'claude.ai'];
  let referrer='';
  try { referrer=new URL(document.referrer).origin; } catch (_) {}
  const aiSource = aiSources.find((source) => referrer.includes(source)) || (params.get('utm_source') === 'chatgpt.com' ? 'chatgpt.com' : '');
  let firstContext;

  try {
    firstContext = JSON.parse(storage?.getItem(storageKey) || 'null');
  } catch (error) {
    firstContext = null;
  }

  if (!firstContext || typeof firstContext !== 'object' || !firstContext.landing_page) {
    firstContext = {
      landing_page: currentPath,
      first_referrer: referrer,
      ai_source: aiSource,
      utm_source: params.get('utm_source') || '',
      utm_medium: params.get('utm_medium') || '',
      utm_campaign: params.get('utm_campaign') || '',
      gclid: '',
      first_product_page: currentPath.startsWith('/products/') ? currentPath : '',
      first_market_page: document.documentElement.dataset.marketPage || ''
    };
  }

  if (currentPath.startsWith('/products/')) {
    if (!firstContext.first_product_page) firstContext.first_product_page = currentPath;
    try { session?.setItem('vf_product_v2', currentPath); } catch (error) {}
  }
  if (document.documentElement.dataset.marketPage && !firstContext.first_market_page) {
    firstContext.first_market_page = document.documentElement.dataset.marketPage;
  }
  try { storage?.setItem(storageKey, JSON.stringify(firstContext)); } catch (error) {}

  let productPage = params.get('product_page') || params.get('source_page') || '';
  if (!productPage) {
    try { productPage = session?.getItem('vf_product_v2') || ''; } catch (error) {}
  }

  if (aiSource) track('ai_referral_visit', { ai_source: aiSource, landing_page: firstContext.landing_page });
  document.querySelectorAll('[data-attribution]').forEach((field) => {
    const key = field.dataset.attribution;
    if (key === 'gclid') field.value='';
    else if (key === 'submission_page') field.value = currentPath;
    else if (key === 'product_page') field.value = productPage;
    else field.value = firstContext[key] || '';
  });
  }
  if (window.vfConsent?.allowed()) attribute();
  else window.addEventListener('vf:measure',attribute,{once:true});
  document.querySelectorAll('[data-track="project_rfq_start"]').forEach((link) => link.addEventListener('click', () => track('project_rfq_start', { page: currentPath })));
  const rfq = document.querySelector('#quote-form');
  const upload = rfq?.querySelector('input[type="file"]');
  upload?.addEventListener('change', () => {
    const file = upload.files?.[0];
    if (!file) return;
    track('schedule_upload', {
      page: currentPath,
      has_upload: true,
      file_type: file.type || 'unknown',
      file_size_bucket: file.size < 1_000_000 ? 'under_1mb' : file.size < 5_000_000 ? '1mb_to_5mb' : 'over_5mb'
    });
  });
})();


// Shared WhatsApp contact card for every existing site footer.
(() => {
  const footer = document.querySelector('footer');
  if (!footer || footer.querySelector('[data-whatsapp-contact="rose"]')) return;
  const grid = footer.querySelector('.footer-grid');
  const contact = grid ? [...grid.children].filter((child) => child.tagName === 'DIV').at(-1) : footer;
  if (!contact) return;
  contact.insertAdjacentHTML('beforeend', `<div class="vf-footer-whatsapp" data-whatsapp-contact="rose" style="margin-top:20px;max-width:230px">
<a href="https://wa.me/8618830278977?text=Hello%20VISFURN%2C%20I%20would%20like%20a%20quote%20for%20a%20door%20project.%0A%0ADoor%20type%20%2F%20application%3A%20%0AQuantity%20(sets)%3A%20%0ADoor%20leaf%20%2F%20opening%20size%3A%20%0AFinished%20wall%20thickness%3A%20%0ALeaf%20only%20%2F%20complete%20door%20set%3A%20%0AFrame%20%2F%20hardware%20requirements%3A%20%0AFinish%20%2F%20color%3A%20%0ADestination%20country%20%2F%20port%3A%20%0ARequired%20delivery%20date%3A%20%0ADrawings%20%2F%20door%20schedule%20available%3A%20%0A%0APlease%20share%20a%20quotation%20with%20the%20supply%20scope%2C%20sample%20options%20and%20production%20lead%20time.%20Thank%20you.%0A%0A---%20Attribution%20---%0ASource%3A%20website_whatsapp%0APage%3A%20VISFURN%20website%0AIntent%3A%20request_door_quote%0AURL%3A%20https%3A%2F%2Fwww.visfurn.com%2F" target="_blank" rel="noopener noreferrer" data-track="whatsapp_click" data-cta-placement="footer_number" aria-label="Chat with Rose on WhatsApp" style="display:flex;align-items:center;gap:8px;margin:0;font-size:14px;font-weight:700;color:inherit;text-decoration:none"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#168A42" stroke-width="1.8" aria-hidden="true" style="flex-shrink:0"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9.4 9.4 0 0 1-4-.9L3 21l1.9-5.5A9.4 9.4 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3 8.5 8.5 0 0 1 21 11.5Z"/></svg><span>WhatsApp<br/><span dir="ltr" style="white-space:nowrap">+86 188 3027 8977</span></span></a>
<a href="https://wa.me/8618830278977?text=Hello%20VISFURN%2C%20I%20would%20like%20a%20quote%20for%20a%20door%20project.%0A%0ADoor%20type%20%2F%20application%3A%20%0AQuantity%20(sets)%3A%20%0ADoor%20leaf%20%2F%20opening%20size%3A%20%0AFinished%20wall%20thickness%3A%20%0ALeaf%20only%20%2F%20complete%20door%20set%3A%20%0AFrame%20%2F%20hardware%20requirements%3A%20%0AFinish%20%2F%20color%3A%20%0ADestination%20country%20%2F%20port%3A%20%0ARequired%20delivery%20date%3A%20%0ADrawings%20%2F%20door%20schedule%20available%3A%20%0A%0APlease%20share%20a%20quotation%20with%20the%20supply%20scope%2C%20sample%20options%20and%20production%20lead%20time.%20Thank%20you.%0A%0A---%20Attribution%20---%0ASource%3A%20website_whatsapp%0APage%3A%20VISFURN%20website%0AIntent%3A%20request_door_quote%0AURL%3A%20https%3A%2F%2Fwww.visfurn.com%2F" target="_blank" rel="noopener noreferrer" data-track="whatsapp_click" data-cta-placement="footer_whatsapp_qr" aria-label="Scan or click to chat with Rose on WhatsApp" style="display:block;box-sizing:border-box;width:144px;height:144px;margin:12px 0 0;border:1px solid #dce5df;border-radius:12px;background:#fff;padding:4px;overflow:hidden"><img src="/assets/images/whatsapp-quote-qr-20261112.svg" alt="WhatsApp contact QR code for Rose" width="296" height="296" loading="lazy" decoding="async" style="display:block;width:100%;height:100%;object-fit:contain"/></a>
<p style="margin:12px 0 0;max-width:180px;font-size:10px;font-weight:700;line-height:1.6;letter-spacing:.06em;text-transform:uppercase;color:inherit;opacity:.85">Scan or click to chat with Rose</p>
</div>`);
})();


// Prepare full RFQ drafts and current-page attribution for every WhatsApp entry.
(() => {
  if (document.querySelector('script[data-vf-whatsapp-prefill]')) return;
  const script = document.createElement('script');
  script.src = '/assets/whatsapp-inquiry-20261112.js?v=20261231-click';
  script.dataset.vfWhatsappPrefill = 'true';
  script.async = false;
  document.head.appendChild(script);
})();

// Phase A conversion ergonomics & inline Quick-RFQ widget on product/category pages (OPS-20261212-002).
(() => {
  if (!document.querySelector('link[href*="/assets/css/conversion-funnel.css"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/assets/css/conversion-funnel.css?v=20261223-commerce-v1';
    document.head.appendChild(link);
  }

  const pathname = window.location.pathname || '/';
  if (document.querySelector('#quote-form') || document.querySelector('[data-vf-inline-rfq]')) return;
  const isHome = /^\/(?:index\.html)?$/.test(pathname);
  if (!isHome && !pathname.startsWith('/products/') && !/^\/solutions\/saudi-arabia-hotel-apartment-doors(?:\.html)?\/?$/.test(pathname)) return;

  const main = document.querySelector('main');
  if (!main) return;
  const h1 = main.querySelector('h1');
  const pageTitle = (h1?.textContent || document.title || 'VISFURN Door Inquiry').trim().slice(0, 120);
  const escapeHtml = (str) => String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const pathSegments = pathname.replace(/\/index\.html$|\.html$|\/$/, '').split('/').filter(Boolean);
  const productSlug = pathSegments[pathSegments.length - 1] || 'door-catalog';
  const contentCluster = isHome ? 'homepage' : pathSegments.length >= 2 ? pathSegments[1] : 'products';

  const section = document.createElement('section');
  section.className = 'vf-inline-rfq';
  section.dataset.vfInlineRfq = 'true';
  section.setAttribute('aria-labelledby', 'vf-inline-rfq-title');
  const buildInlineWaHref = () => {
    const lines = [
      'Hello VISFURN, I would like a quote for a door project.',
      '',
      `Door type / application: ${pageTitle}`,
      'Quantity (sets):',
      'Destination country / port:',
    ];
    lines.push('', 'Please share a quotation with the supply scope, sample options and production lead time. Thank you.');
    lines.push('', '--- Attribution ---', 'Source: inline_rfq_whatsapp', `Page: ${pageTitle}`, 'Intent: request_door_quote', `URL: ${window.location.origin}${pathname}`);
    return `https://wa.me/8618830278977?text=${encodeURIComponent(lines.join('\n'))}`;
  };
  section.innerHTML = `
    <div class="vf-inline-rfq__head">
      <div>
        <p class="vf-inline-rfq__eyebrow">Direct Factory Quotation Desk · Tianjin Visfurn Furniture Co., Ltd.</p>
        <h2 class="vf-inline-rfq__title" id="vf-inline-rfq-title">Get 2026–2027 Catalog &amp; Price List</h2>
        <p class="vf-inline-rfq__sub">Tell us what doors you need. We can review the model, pricing and container loading; drawings can follow.</p>
      </div>
    </div>
    <form class="vf-inline-rfq__form" action="https://formspree.io/f/xoeadjwv" method="post" novalidate>
      <div class="vf-inline-rfq__grid vf-inline-rfq__grid--4">
        <label class="vf-inline-rfq__field">Your Name *<input name="name" autocomplete="name" placeholder="Your name" required></label>
        <label class="vf-inline-rfq__field">Email or WhatsApp *<input name="buyer_contact" type="text" maxlength="160" placeholder="Email or + country code" required></label>
        <label class="vf-inline-rfq__field vf-inline-rfq__field--wide">Destination Country *<input name="country" autocomplete="country-name" placeholder="e.g. UAE, USA, Saudi Arabia" required></label>
        <label class="vf-inline-rfq__field vf-inline-rfq__field--wide">What doors do you need? *<textarea name="requirements" rows="3" placeholder="e.g. 100 WPC door sets for apartments, or request catalog and price list." required></textarea></label>
      </div>
      <details class="vf-inline-rfq__optional"><summary>Add quantity or upload drawing (optional)</summary><label class="vf-inline-rfq__field">Estimated Quantity<input name="quantity" placeholder="e.g. project quantity or container load"></label><label class="vf-inline-rfq__field">Door Schedule / Drawing<input name="drawing" type="file" accept=".pdf,.dwg,.dxf,.xlsx,.xls,.csv,.jpg,.jpeg,.png,.webp"></label></details>
      <input type="hidden" name="submission_attempt_id">
      <div class="vf-inline-rfq__hp" aria-hidden="true"><input name="_gotcha" tabindex="-1" autocomplete="off"></div>
      <div class="vf-inline-rfq__actions">
        <button class="vf-inline-rfq__submit" type="submit">Get 2026–2027 Catalog &amp; Price List</button>
        <a class="vf-inline-rfq__wa" href="${buildInlineWaHref()}" target="_blank" rel="noopener noreferrer" data-track="whatsapp_click" data-cta-placement="inline_rfq_whatsapp" data-product-name="${escapeHtml(pageTitle)}">Chat on WhatsApp (+86 188 3027 8977)</a>
      </div>
      <p class="vf-inline-rfq__status" role="status" aria-live="polite">Requests are sent to Rose at rose@visfurn.com.</p>
    </form>
  `;

  // B03: Mount immediately after the actual hero/grid block containing <h1> (supports both <section> and div.pdp-main-grid layouts).
  const heroAnchor = (isHome ? main.querySelector('#core-door-lines') : null) || h1?.closest('section, .pdp-main-grid, .vf-hero, .hero, .wpc-hero, .pvc-hero, .lab-hero, .brown-hero, .smart-hero')
    || h1?.closest('main > *')
    || main.querySelector(':scope > section:not(.visfurn-brand-attribution)');
  if (heroAnchor && !heroAnchor.closest('form')) heroAnchor.after(section);
  else main.appendChild(section);

  const inlineForm = section.querySelector('form');
  attachLeadValidation(inlineForm);
  const inlineStatus = section.querySelector('.vf-inline-rfq__status');
  const inlineSubmit = section.querySelector('button[type="submit"]');
  const inlineAttemptField = inlineForm.querySelector('input[name="submission_attempt_id"]');
  const confirmedIdsKey = 'vf_confirmed_quote_submission_ids';
  const confirmedIdsMemory = new Set();
  let started = false;
  let busy = false;

  const createAttemptId = () => {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `vf-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  };
  const ensureInlineAttemptId = () => {
    if (!inlineAttemptField) return '';
    if (!inlineAttemptField.value) inlineAttemptField.value = createAttemptId();
    return inlineAttemptField.value;
  };
  const readConfirmedIds = () => {
    const merged = new Set(confirmedIdsMemory);
    try {
      const value = getSessionStorage()?.getItem(confirmedIdsKey);
      const parsed = value ? JSON.parse(value) : [];
      if (Array.isArray(parsed)) parsed.forEach((id) => merged.add(id));
    } catch (error) {}
    return Array.from(merged);
  };
  const recordConfirmedId = (id) => {
    if (!id) return;
    confirmedIdsMemory.add(id);
    const ids = readConfirmedIds();
    try {
      getSessionStorage()?.setItem(confirmedIdsKey, JSON.stringify(ids.slice(-20)));
    } catch (error) {}
  };
  const readAttributionContext = () => {
    if (!window.vfConsent?.allowed()) return {
      landing_page:'', first_referrer:'', ai_source:'', utm_source:'', utm_medium:'', utm_campaign:'',
      gclid:'', market_page:'', first_product_page:'', product_page:pathname, content_cluster:contentCluster
    };
    let referrer='';
    try { referrer=new URL(document.referrer).origin; } catch (_) {}
    let firstCtx = {};
    try { firstCtx = JSON.parse(window.localStorage?.getItem('vf_landing_v3') || '{}') || {}; } catch (e) {}
    let currentProductPage = pathname;
    try { currentProductPage = getSessionStorage()?.getItem('vf_product_v2') || pathname; } catch (e) {}
    const urlParams = new URLSearchParams(window.location.search);
    return {
      landing_page: firstCtx.landing_page || pathname,
      first_referrer: firstCtx.first_referrer || referrer,
      ai_source: firstCtx.ai_source || '',
      utm_source: firstCtx.utm_source || urlParams.get('utm_source') || '',
      utm_medium: firstCtx.utm_medium || urlParams.get('utm_medium') || '',
      utm_campaign: firstCtx.utm_campaign || urlParams.get('utm_campaign') || '',
      gclid: '',
      market_page: firstCtx.first_market_page || document.documentElement.dataset.marketPage || '',
      first_product_page: firstCtx.first_product_page || pathname,
      product_page: currentProductPage || pathname,
      content_cluster: contentCluster
    };
  };

  inlineForm.addEventListener('focusin', () => {
    if (started) return;
    started = true;
    track('form_start', { page: pathname, inquiry_path: isHome ? 'homepage_rfq' : 'inline_product_rfq' });
  });

  inlineForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (busy) return;
    validateLeadContact(inlineForm);
    if (!inlineForm.reportValidity()) return;
    if (inlineForm.querySelector('[name="_gotcha"]')?.value) return;

    const attemptId = ensureInlineAttemptId();
    if (attemptId && readConfirmedIds().includes(attemptId)) {
      if (inlineStatus.dataset.state === 'partial-success') return;
      inlineStatus.dataset.state = 'success';
      inlineStatus.innerHTML = 'This inquiry was already confirmed. <button type="button" class="vf-inline-rfq__reset" data-vf-new-inquiry="true">Start a new inquiry</button>';
      inlineStatus.querySelector('[data-vf-new-inquiry]')?.addEventListener('click', () => {
        if (inlineAttemptField) inlineAttemptField.value = createAttemptId();
        inlineStatus.dataset.state = '';
        inlineStatus.textContent = 'Ready for a new inquiry · Requests are sent to Rose at rose@visfurn.com.';
      });
      return;
    }

    busy = true;
    inlineSubmit.disabled = true;
    inlineSubmit.setAttribute('aria-busy', 'true');
    inlineStatus.dataset.state = 'sending';
    inlineStatus.textContent = 'Submitting your inquiry…';

    const attr = readAttributionContext();
    const fd = new FormData(inlineForm);
    const countryVal = String(fd.get('country') || '').trim();
    const quantityVal = String(fd.get('quantity') || '').trim();
    const payload = {
      _subject: `VISFURN Inline Quote: ${pageTitle}`,
      submission_attempt_id: attemptId,
      name: String(fd.get('name') || '').trim(),
      buyer_contact: String(fd.get('buyer_contact') || '').trim(),
      ...parseLeadContact(fd.get('buyer_contact')),
      country: countryVal,
      quantity: quantityVal,
      requirements: String(fd.get('requirements') || '').trim() || `Interested in ${pageTitle}`,
      product_slug: productSlug,
      product_name: pageTitle,
      product_url: window.location.origin + pathname,
      source_page: pathname,
      submission_page: pathname,
      inquiry_path: isHome ? 'homepage_rfq' : 'inline_product_rfq',
      landing_page: attr.landing_page,
      first_referrer: attr.first_referrer,
      ai_source: attr.ai_source,
      utm_source: attr.utm_source,
      utm_medium: attr.utm_medium,
      utm_campaign: attr.utm_campaign,
      gclid: attr.gclid,
      market_page: attr.market_page,
      first_product_page: attr.first_product_page,
      product_page: attr.product_page,
      content_cluster: attr.content_cluster
    };

    const submissionContext = {
      page: pathname,
      inquiry_path: isHome ? 'homepage_rfq' : 'inline_product_rfq',
      submission_attempt_id: attemptId,
      landing_page: attr.landing_page,
      first_product_page: attr.first_product_page,
      product_page: attr.product_page,
      market_page: attr.market_page,
      destination_country: countryVal,
      utm_source: attr.utm_source,
      utm_medium: attr.utm_medium,
      utm_campaign: attr.utm_campaign,
      gclid_present: Boolean(attr.gclid),
      ai_source: attr.ai_source
    };
    const marketParameters = getMarketTrackingParameters() || (attr.market_page
      ? { market_country: countryVal, market_page: attr.market_page, language: document.documentElement.lang || 'en' }
      : null);

    track('form_submit_attempt', submissionContext);
    if (marketParameters) track('market_quote_submit_attempt', marketParameters);

    try {
      const file = fd.get('drawing');
      const attached = Boolean(file && file.size > 0);
      let attachmentFallback = false;
      let resp;
      if (attached) {
        const multipart = new FormData();
        Object.entries(payload).forEach(([key, value]) => multipart.set(key, value));
        multipart.set('drawing', file);
        resp = await fetch(inlineForm.action, {method: 'POST', body: multipart, headers: {Accept:'application/json'}});
        if (!resp.ok && [400,402,403,413,415].includes(resp.status)) {
          payload.requirements += `\n\n[Drawing upload unsuccessful; buyer prompted to email ${file.name} to rose@visfurn.com]`;
          resp = await fetch(inlineForm.action, {method:'POST',body:JSON.stringify(payload),headers:{'Content-Type':'application/json',Accept:'application/json'}});
          attachmentFallback = resp.ok;
        }
      } else {
        resp = await fetch(inlineForm.action, {method:'POST',body:JSON.stringify(payload),headers:{'Content-Type':'application/json',Accept:'application/json'}});
      }
      const resJson = await resp.json().catch(() => null);
      if (!confirmedReceipt(resp, resJson)) {
        const msg = Array.isArray(resJson?.errors) ? resJson.errors.map((e) => e.message).filter(Boolean).join(' ') : '';
        throw new Error(resp.status === 429 ? 'Too many requests; please retry shortly.' : (msg || (resp.ok ? 'Submission could not be confirmed.' : `HTTP ${resp.status || 'error'}`)));
      }
      recordConfirmedId(attemptId);
      inlineForm.reset();
      if (inlineAttemptField) inlineAttemptField.value = attemptId;
      inlineStatus.dataset.state = 'success';
      inlineStatus.textContent = 'Thank you! Your inquiry was submitted for delivery to rose@visfurn.com. Redirecting…';
      const receipt = attachmentFallback ? null : receiptGate();
      track('door_form_submit', { page: window.location.pathname });
      const queued = track('form_submit_success', {...submissionContext, ...(attachmentFallback ? {attachment_fallback:true,attachment_pending_email:true} : {})}, receipt?.complete);
      if (marketParameters) track('market_quote_submit_success', marketParameters);
      if (attachmentFallback) {
        inlineStatus.dataset.state = 'partial-success';
        inlineStatus.textContent = 'Your text inquiry was submitted. The drawing could not be uploaded; please email it to rose@visfurn.com.';
        const catalog = document.createElement('a'); catalog.href = '/downloads/visfurn-door-collection-2027.pdf'; catalog.textContent = ' Download door collection'; catalog.setAttribute('download',''); inlineStatus.append(catalog);
        const again = document.createElement('button'); again.type='button'; again.className='vf-inline-rfq__reset'; again.textContent='Start a new inquiry'; again.addEventListener('click',()=>{ if(inlineAttemptField) inlineAttemptField.value=createAttemptId(); inlineStatus.dataset.state=''; inlineStatus.textContent='Ready for a new inquiry.'; }); inlineStatus.append(again);
        return;
      }
      const thankYou = new URL('/quote-request-success', window.location.origin).href;
      receipt.redirect(queued, () => {
        if (inlineAttemptField && inlineAttemptField.value !== attemptId) return;
        try {
          window.location.replace(thankYou);
        } catch (e) {
          inlineStatus.innerHTML = `Your inquiry was submitted successfully. <a href="${thankYou}">Open the confirmation page</a> or <button type="button" class="vf-inline-rfq__reset" data-vf-new-inquiry="true">start a new inquiry</button>.`;
          inlineStatus.querySelector('[data-vf-new-inquiry]')?.addEventListener('click', () => {
            if (inlineAttemptField) inlineAttemptField.value = createAttemptId();
            inlineStatus.dataset.state = '';
            inlineStatus.textContent = 'Ready for a new inquiry · Requests are sent to Rose at rose@visfurn.com.';
          });
        }
      });
    } catch (err) {
      inlineStatus.dataset.state = 'error';
      inlineStatus.textContent = `Could not submit automatically (${err.message}). Your details remain in the form — please retry, email rose@visfurn.com, or chat on WhatsApp.`;
      track('form_submit_error', submissionContext);
    } finally {
      busy = false;
      inlineSubmit.disabled = false;
      inlineSubmit.removeAttribute('aria-busy');
    }
  });
})();
