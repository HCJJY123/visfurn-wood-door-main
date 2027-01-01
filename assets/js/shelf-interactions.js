(() => {
  'use strict';

  const FORMSPREE_ENDPOINT = 'https://formspree.io/f/xoeadjwv';

  function pushEvent(eventName, payload = {}) {
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: eventName,
        page_path: window.location.pathname,
        ...payload,
      });
    } catch (_) {
      // Never block UI interactions.
    }
  }

  // 1. SKU & Swatch Card Selection -> Auto-fill bottom 4-field form
  const selectedSkus = new Set();
  let selectedFinish = '';

  function syncSelectionToForm() {
    const doorTypeInput = document.querySelector('[data-vf-shelf-form] [name="door_type_qty"]');
    const notesInput = document.querySelector('[data-vf-shelf-form] [name="notes"]');
    if (!doorTypeInput) return;

    const parts = [];
    if (selectedSkus.size > 0) {
      parts.push([...selectedSkus].join(' + '));
    }
    if (selectedFinish) {
      parts.push(`Finish: ${selectedFinish}`);
    }
    if (parts.length > 0) {
      const base = parts.join(' | ');
      if (!doorTypeInput.value || doorTypeInput.dataset.autofilled === '1') {
        doorTypeInput.value = `${base} (Est. 100 sets)`;
        doorTypeInput.dataset.autofilled = '1';
      } else if (!doorTypeInput.value.includes(base)) {
        doorTypeInput.value = `${base} — ${doorTypeInput.value}`;
      }
      if (notesInput && !notesInput.value.includes('Selected SKU:')) {
        notesInput.value = `Selected SKU: ${base}\n${notesInput.value}`.trim();
      }
    }
  }

  document.querySelectorAll('[data-sku-select]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const card = btn.closest('.vf-sku-card');
      const skuName = btn.getAttribute('data-sku-select') || '';
      if (!skuName) return;
      if (selectedSkus.has(skuName)) {
        selectedSkus.delete(skuName);
        if (card) card.classList.remove('is-selected');
        btn.textContent = 'Select for Quote';
      } else {
        selectedSkus.add(skuName);
        if (card) card.classList.add('is-selected');
        btn.textContent = 'Selected ✓';
      }
      syncSelectionToForm();
      const formEl = document.querySelector('[data-vf-shelf-form]');
      if (formEl && selectedSkus.size === 1) {
        formEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  });

  document.querySelectorAll('[data-swatch-select]').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('[data-swatch-select]').forEach((c) => c.classList.remove('is-selected'));
      chip.classList.add('is-selected');
      selectedFinish = chip.getAttribute('data-swatch-select') || '';
      syncSelectionToForm();
    });
  });

  // 2. Catalog download tracking
  document.querySelectorAll('[data-catalog-download]').forEach((el) => {
    el.addEventListener('click', () => {
      pushEvent('catalog_download', {
        catalog_name: el.getAttribute('data-catalog-download') || '2026_door_spec_container_handbook',
      });
    });
  });

  // 3. 4-Field Minimalist Shelf / Estimator Formspree Submission
  document.querySelectorAll('[data-vf-shelf-form]').forEach((form) => {
    if (!form.action) form.action = FORMSPREE_ENDPOINT;
    const statusEl = form.querySelector('[data-vf-shelf-status]');
    const submitBtn = form.querySelector('button[type="submit"]');

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const contact = (form.querySelector('[name="contact"]')?.value || '').trim();
      const doorTypeQty = (form.querySelector('[name="door_type_qty"]')?.value || '').trim();
      const destination = (form.querySelector('[name="destination"]')?.value || '').trim();
      const notes = (form.querySelector('[name="notes"]')?.value || '').trim();
      const wantCatalog = Boolean(form.querySelector('[name="request_2026_handbook"]')?.checked);

      if (!contact || !doorTypeQty) {
        if (statusEl) {
          statusEl.dataset.state = 'error';
          statusEl.textContent = 'Please enter your Email or WhatsApp and Door Type & Est. Qty.';
        }
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      if (statusEl) {
        statusEl.dataset.state = '';
        statusEl.textContent = 'Sending your inquiry to Tianjin Visfurn Furniture Co., Ltd. (rose@visfurn.com)...';
      }

      const payload = {
        contact,
        door_type_qty: doorTypeQty,
        destination: destination || 'Not specified',
        notes: notes || 'None',
        request_2026_handbook: wantCatalog ? 'Yes — Send 2026 Door Spec & Container Loading Handbook' : 'No',
        source_page: window.location.pathname,
        _subject: `[VISFURN Wholesale RFQ] ${doorTypeQty} — ${destination || 'Port TBD'}`,
      };

      try {
        const resp = await fetch(form.action || FORMSPREE_ENDPOINT, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

        pushEvent('door_form_submit', {
          form_id: form.id || 'shelf_rfq_form',
          want_catalog: wantCatalog,
          destination_port: destination || 'unspecified',
        });
        if (wantCatalog) {
          pushEvent('catalog_download', {
            catalog_name: '2026_door_spec_container_handbook',
            trigger: 'form_checkbox',
          });
        }

        if (statusEl) {
          statusEl.dataset.state = 'success';
          statusEl.textContent = 'Submitted! Rose (rose@visfurn.com) will send your 24h door schedule quote & container loading sheet shortly.';
        }
        form.reset();
        // 400ms delay before optional navigation prevents GTM/Formspree race (absorbed from PR #251)
        window.setTimeout(() => {
          if (form.dataset.redirectSuccess === 'true') {
            window.location.href = '/quote-request-success';
          }
        }, 400);
      } catch (err) {
        if (statusEl) {
          statusEl.dataset.state = 'error';
          statusEl.textContent = `Submission failed (${err.message}). Please email rose@visfurn.com or message +86 188 3027 8977 on WhatsApp.`;
        }
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  });

  // 4. Interactive Container & CBM Estimator (/door-schedule-quote)
  const estRoot = document.querySelector('[data-vf-estimator]');
  if (estRoot) {
    let unit = 'mm';
    let packMode = 'kd'; // leaf | kd | prehung

    // Reference CBM per set [min, max] by packing configuration
    const CBM_PER_SET = {
      leaf: { wpc: [0.068, 0.082], wood: [0.072, 0.088], steel: [0.16, 0.19] },
      kd: { wpc: [0.115, 0.135], wood: [0.125, 0.148], steel: [0.22, 0.26] },
      prehung: { wpc: [0.21, 0.25], wood: [0.22, 0.265], steel: [0.25, 0.29] },
    };

    const wpcInput = estRoot.querySelector('#est-wpc-qty');
    const woodInput = estRoot.querySelector('#est-wood-qty');
    const steelInput = estRoot.querySelector('#est-steel-qty');
    const sizeHint = estRoot.querySelector('#est-size-hint');

    const totalSetsEl = estRoot.querySelector('#est-total-sets');
    const cbmRangeEl = estRoot.querySelector('#est-cbm-range');
    const recContainerEl = estRoot.querySelector('#est-recommended');
    const pct20El = estRoot.querySelector('#est-pct-20gp');
    const bar20El = estRoot.querySelector('#est-bar-20gp');
    const pct40El = estRoot.querySelector('#est-pct-40hq');
    const bar40El = estRoot.querySelector('#est-bar-40hq');
    const applyBtn = estRoot.querySelector('#est-apply-to-form');

    function compute(emitEvent = false) {
      const wpc = Math.max(0, parseInt(wpcInput?.value || '0', 10) || 0);
      const wood = Math.max(0, parseInt(woodInput?.value || '0', 10) || 0);
      const steel = Math.max(0, parseInt(steelInput?.value || '0', 10) || 0);
      const total = wpc + wood + steel;

      const rates = CBM_PER_SET[packMode];
      const minCbm = wpc * rates.wpc[0] + wood * rates.wood[0] + steel * rates.steel[0];
      const maxCbm = wpc * rates.wpc[1] + wood * rates.wood[1] + steel * rates.steel[1];
      const midCbm = (minCbm + maxCbm) / 2;

      // Usable export container volume: 20GP ~28 CBM, 40HQ ~68 CBM
      const pct20 = Math.round((midCbm / 28) * 100);
      const pct40 = Math.round((midCbm / 68) * 100);

      if (totalSetsEl) totalSetsEl.textContent = `${total} sets`;
      if (cbmRangeEl) cbmRangeEl.textContent = `${minCbm.toFixed(1)} – ${maxCbm.toFixed(1)} CBM`;
      if (pct20El) pct20El.textContent = `${pct20}% of 20GP (28 CBM usable)`;
      if (bar20El) {
        bar20El.style.width = `${Math.min(100, pct20)}%`;
        bar20El.classList.toggle('is-over', pct20 > 100);
      }
      if (pct40El) pct40El.textContent = `${pct40}% of 40HQ (68 CBM usable)`;
      if (bar40El) {
        bar40El.style.width = `${Math.min(100, pct40)}%`;
        bar40El.classList.toggle('is-over', pct40 > 100);
      }

      let rec = 'Enter quantities above (Project MOQ: 50 sets)';
      if (total > 0 && total < 50) rec = 'Below 50-set wholesale MOQ — combine rooms or trial container';
      else if (midCbm <= 28) rec = '1 × 20GP Container';
      else if (midCbm <= 68) rec = '1 × 40HQ Container';
      else rec = `${Math.ceil(midCbm / 68)} × 40HQ Containers (staged delivery supported)`;
      if (recContainerEl) recContainerEl.textContent = rec;

      if (emitEvent) {
        pushEvent('estimator_calculate', {
          unit,
          pack_mode: packMode,
          wpc_qty: wpc,
          wood_qty: wood,
          steel_qty: steel,
          total_sets: total,
          est_cbm_mid: Number(midCbm.toFixed(1)),
          recommended_container: rec,
        });
      }

      return { wpc, wood, steel, total, minCbm, maxCbm, pct20, pct40, rec };
    }

    estRoot.querySelectorAll('[data-unit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        estRoot.querySelectorAll('[data-unit]').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        unit = btn.getAttribute('data-unit') || 'mm';
        if (sizeHint) {
          sizeHint.textContent =
            unit === 'inch'
              ? 'Standard North America sizes: 30"/32"/34"/36" × 80" (1-3/8" or 1-3/4" leaf, 4-9/16" or 6-9/16" jamb)'
              : 'Standard Metric sizes: 700/800/900 × 2100 mm (35/40/45 mm leaf, 70–240 mm adjustable jamb)';
        }
        compute(true);
      });
    });

    estRoot.querySelectorAll('[data-pack]').forEach((btn) => {
      btn.addEventListener('click', () => {
        estRoot.querySelectorAll('[data-pack]').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        packMode = btn.getAttribute('data-pack') || 'kd';
        compute(true);
      });
    });

    [wpcInput, woodInput, steelInput].forEach((input) => {
      if (!input) return;
      input.addEventListener('input', () => compute(false));
      input.addEventListener('change', () => compute(true));
    });

    if (applyBtn) {
      applyBtn.addEventListener('click', () => {
        const res = compute(true);
        const form = document.querySelector('[data-vf-shelf-form]');
        if (!form) return;
        const doorField = form.querySelector('[name="door_type_qty"]');
        const notesField = form.querySelector('[name="notes"]');
        const packLabel =
          packMode === 'leaf' ? 'Leaf Only' : packMode === 'prehung' ? 'Prehung Set' : 'KD Complete Set';
        if (doorField) {
          doorField.value = `WPC ${res.wpc} + Wood/PVC ${res.wood} + Steel ${res.steel} = ${res.total} sets (${packLabel})`;
          doorField.dataset.autofilled = '1';
        }
        if (notesField) {
          notesField.value = [
            `[Estimator Summary — Reference Only]`,
            `Unit System: ${unit.toUpperCase()}`,
            `Supply Format: ${packLabel}`,
            `Breakdown: Wet-Area WPC ${res.wpc} sets | Dry-Area Wood/PVC ${res.wood} sets | Entry Steel ${res.steel} sets`,
            `Est. Volume: ${res.minCbm.toFixed(1)}–${res.maxCbm.toFixed(1)} CBM (${res.pct20}% of 20GP / ${res.pct40}% of 40HQ)`,
            `Recommended Load: ${res.rec}`,
          ].join('\n');
        }
        form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }

    compute(false);
  }
})();
