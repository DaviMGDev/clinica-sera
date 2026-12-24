(() => {
  'use strict';

  /* ========================================================================
     1. Top-Layer Dialog Exit Animation Helpers (Modern Web Guidance)
     ======================================================================== */
  let supportsDisplayTransition;
  function canTransitionDisplay() {
    if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
    if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
      return false;
    }
    const probe = document.createElement('div');
    probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.appendChild(probe);
    getComputedStyle(probe).display;
    probe.style.display = 'none';
    supportsDisplayTransition = getComputedStyle(probe).display === 'block';
    probe.remove();
    return supportsDisplayTransition;
  }

  function supportsTopLayerExit() {
    return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
  }

  async function closeTopLayer(dialog) {
    if (!dialog || !dialog.open) return;
    if (!supportsTopLayerExit()) {
      dialog.setAttribute('data-closing', '');
      const animations = dialog.getAnimations({ subtree: true });
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 1200)),
        ]);
      }
      if (!dialog.hasAttribute('data-closing')) return;
      dialog.removeAttribute('data-closing');
    }
    dialog.close();
  }

  /* ========================================================================
     2. Accessible Form Validation & ARIA Synchronization
     ======================================================================== */
  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const announcer = document.createElement('div');
  announcer.setAttribute('aria-live', 'polite');
  announcer.classList.add('visually-hidden');
  document.body.append(announcer);

  let announceTimer;
  let announcedField;

  const spokenText = (node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    copy.querySelectorAll('[role="img"][aria-label]').forEach((n) => {
      n.replaceWith(`${n.getAttribute('aria-label')}: `);
    });
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };

  const announceError = (el) => {
    const error = document.getElementById(el.dataset.error);
    if (!error) return;
    const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : '';
    clearTimeout(announceTimer);
    announcer.textContent = '';
    announcedField = el;
    announceTimer = setTimeout(() => {
      announcer.textContent = label + spokenText(error);
    }, 500);
  };

  const flagged = new WeakSet();
  const announced = new WeakSet();

  const syncAria = (el, announce = false) => {
    if (!el.matches?.('input:not([type="radio"]), select, textarea')) return;
    const invalid =
      el.matches(':user-invalid') || el.classList.contains('user-invalid-fallback');
    if (invalid) {
      if (announce && !announced.has(el)) {
        announceError(el);
        announced.add(el);
      }
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
      if (announcedField === el) {
        clearTimeout(announceTimer);
        announcer.textContent = '';
      }
    }
  };

  const supportsUserInvalid = CSS.supports('selector(:user-invalid)');
  const dirtyState = new WeakMap();

  const updateFallbackClasses = (el) => {
    if (!el.matches?.('input:not([type="radio"]), select, textarea')) return;
    const isValid = el.validity.valid;
    el.classList.toggle('user-invalid-fallback', !isValid);
    el.classList.toggle('user-valid-fallback', isValid);
    syncAria(el, !isValid);
  };

  // Start every field at aria-invalid="false"
  document.querySelectorAll('input:not([type="radio"]), select, textarea').forEach((el) => {
    el.setAttribute('aria-invalid', 'false');
  });

  document.addEventListener(
    'blur',
    (e) => {
      const target = e.target;
      if (!target.matches?.('input:not([type="radio"]), select, textarea')) return;
      if (!supportsUserInvalid) {
        const state = dirtyState.get(target) || { hasInteracted: false, hasBlurred: false };
        state.hasBlurred = true;
        dirtyState.set(target, state);
        if (state.hasInteracted) updateFallbackClasses(target);
      } else {
        // Also clear manual submit fallback if field became valid
        if (target.classList.contains('user-invalid-fallback') && target.validity.valid) {
          target.classList.remove('user-invalid-fallback');
          target.classList.add('user-valid-fallback');
        }
        syncAria(target, true);
      }
    },
    true
  );

  document.addEventListener('input', (e) => {
    const target = e.target;
    if (!target.matches?.('input:not([type="radio"]), select, textarea')) return;
    if (target.classList.contains('user-invalid-fallback') && target.validity.valid) {
      target.classList.remove('user-invalid-fallback');
      target.classList.add('user-valid-fallback');
    }
    if (!supportsUserInvalid) {
      const state = dirtyState.get(target) || { hasInteracted: false, hasBlurred: false };
      state.hasInteracted = true;
      dirtyState.set(target, state);
      if (state.hasBlurred) updateFallbackClasses(target);
    } else if (target.hasAttribute('aria-invalid')) {
      syncAria(target);
    }
  });

  document.addEventListener(
    'change',
    (e) => {
      const target = e.target;
      if (!target.matches?.('input:not([type="radio"]), select, textarea')) return;
      if (target.classList.contains('user-invalid-fallback') && target.validity.valid) {
        target.classList.remove('user-invalid-fallback');
        target.classList.add('user-valid-fallback');
      }
      if (!supportsUserInvalid) {
        const state = dirtyState.get(target) || { hasInteracted: false, hasBlurred: false };
        state.hasInteracted = true;
        dirtyState.set(target, state);
        if (state.hasBlurred) updateFallbackClasses(target);
      } else {
        syncAria(target, true);
      }
    },
    true
  );

  document.addEventListener(
    'invalid',
    (e) => {
      const target = e.target;
      announced.add(target);
      if (!supportsUserInvalid) {
        dirtyState.set(target, { hasInteracted: true, hasBlurred: true });
        updateFallbackClasses(target);
      } else {
        target.classList.add('user-invalid-fallback');
        syncAria(target);
      }
    },
    true
  );

  document.addEventListener(
    'reset',
    (e) => {
      const form = e.target;
      setTimeout(() => {
        for (const control of form.elements || []) {
          dirtyState.delete(control);
          control.classList.remove('user-invalid-fallback', 'user-valid-fallback');
          if (control.matches?.('input:not([type="radio"]), select, textarea')) {
            syncAria(control);
          }
        }
      });
    },
    true
  );

  /* ========================================================================
     3. Date Minimum & Brazilian Phone Formatter
     ======================================================================== */
  const now = new Date();
  const localToday = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');

  document.querySelectorAll('input[type="date"]').forEach((input) => {
    input.min = localToday;
  });

  const formatBrPhone = (raw) => {
    const digits = raw.replace(/\D/g, '').slice(0, 11);
    if (digits.length === 0) return '';
    if (digits.length <= 2) return `(${digits}`;
    if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    if (digits.length <= 10) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    }
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  };

  document.querySelectorAll('input[type="tel"]').forEach((input) => {
    input.addEventListener('input', () => {
      const formatted = formatBrPhone(input.value);
      if (input.value !== formatted) {
        input.value = formatted;
      }
    });
  });

  /* ========================================================================
     4. Treatments Category Filter
     ======================================================================== */
  const filterButtons = document.querySelectorAll('.filter-btn');
  const treatmentCards = document.querySelectorAll('#treatments-grid .treatment-card');
  const treatmentsStatus = document.getElementById('treatments-status');

  const applyFilter = (category) => {
    let visibleCount = 0;
    treatmentCards.forEach((card) => {
      const matches = category === 'todos' || card.dataset.category === category;
      card.hidden = !matches;
      if (matches) visibleCount += 1;
    });
    if (treatmentsStatus) {
      treatmentsStatus.textContent =
        visibleCount === 1
          ? 'Exibindo 1 tratamento'
          : `Exibindo ${visibleCount} tratamentos`;
    }
  };

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const selected = btn.dataset.filter || 'todos';
      filterButtons.forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      applyFilter(selected);
    });
  });

  /* ========================================================================
     5. Native Dialogs (Booking Modal & Mobile Drawer)
     ======================================================================== */
  const bookingDialog = document.getElementById('booking-dialog');
  const mobileNavDialog = document.getElementById('mobile-nav-dialog');
  const modalForm = document.getElementById('modal-booking-form');
  const modalConfirmation = document.getElementById('modal-confirmation');
  const modalTreatmentSelect = document.getElementById('modal-treatment');

  const resetConfirmationView = (form, panel) => {
    if (!form || !panel) return;
    panel.hidden = true;
    form.hidden = false;
    const feedback = panel.querySelector('[data-copy-feedback]');
    if (feedback) feedback.textContent = '';
  };

  const openBookingDialog = (treatmentName = '') => {
    if (!bookingDialog) return;
    resetConfirmationView(modalForm, modalConfirmation);
    if (modalTreatmentSelect && treatmentName) {
      modalTreatmentSelect.value = treatmentName;
      modalTreatmentSelect.classList.remove('user-invalid-fallback');
      syncAria(modalTreatmentSelect);
    }
    if (!bookingDialog.open) {
      bookingDialog.showModal();
    }
  };

  document.getElementById('open-booking-header')?.addEventListener('click', () => {
    openBookingDialog();
  });

  document.getElementById('open-booking-hero')?.addEventListener('click', () => {
    openBookingDialog('Avaliação Médica Completa');
  });

  document.querySelectorAll('[data-book-treatment]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openBookingDialog(btn.dataset.bookTreatment || '');
    });
  });

  document.getElementById('close-booking-dialog')?.addEventListener('click', () => {
    closeTopLayer(bookingDialog);
  });

  document.getElementById('open-mobile-nav')?.addEventListener('click', () => {
    if (mobileNavDialog && !mobileNavDialog.open) {
      mobileNavDialog.showModal();
    }
  });

  document.getElementById('close-mobile-nav')?.addEventListener('click', () => {
    closeTopLayer(mobileNavDialog);
  });

  document.getElementById('open-booking-mobile')?.addEventListener('click', async () => {
    await closeTopLayer(mobileNavDialog);
    openBookingDialog();
  });

  mobileNavDialog?.querySelectorAll('.mobile-nav__link').forEach((link) => {
    link.addEventListener('click', async (event) => {
      const href = link.getAttribute('href');
      if (href && href.startsWith('#')) {
        event.preventDefault();
        await closeTopLayer(mobileNavDialog);
        const target = document.querySelector(href);
        target?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    });
  });

  // Animate native close requests (Esc / back gesture) and clear returnValue
  [bookingDialog, mobileNavDialog].forEach((dialog) => {
    if (!dialog) return;
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      closeTopLayer(dialog);
    });
    dialog.addEventListener('close', () => {
      dialog.removeAttribute('data-closing');
      dialog.returnValue = '';
    });
  });

  // Fallback light dismiss where closedby is not supported
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (event, dialog) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e, dialog)) {
          closeTopLayer(dialog);
        }
      });
    });
  }

  /* ========================================================================
     6. Booking Submission, Protocol Summary & WhatsApp Copy
     ======================================================================== */
  const formatDatePtBr = (isoDate) => {
    const [year, month, day] = isoDate.split('-');
    if (!year || !month || !day) return isoDate;
    return `${day}/${month}/${year}`;
  };

  const buildProtocol = () => {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    return `SR-${code}`;
  };

  const attachBookingForm = (form) => {
    if (!form) return;
    const panelId = form.dataset.confirmation;
    const panel = panelId ? document.getElementById(panelId) : null;
    if (!panel) return;

    const summaryEl = panel.querySelector('[data-summary]');
    const copyBtn = panel.querySelector('[data-copy-whatsapp]');
    const resetBtn = panel.querySelector('[data-reset-booking]');
    const feedbackEl = panel.querySelector('[data-copy-feedback]');
    let lastMessage = '';

    form.addEventListener('submit', (event) => {
      event.preventDefault();

      if (!form.checkValidity()) {
        const controls = [...form.querySelectorAll('input:not([type="radio"]), select, textarea')];
        controls.forEach((control) => {
          if (!control.validity.valid) {
            control.classList.add('user-invalid-fallback');
            control.classList.remove('user-valid-fallback');
            announced.add(control);
            syncAria(control);
          }
        });
        const firstInvalid = controls.find((c) => !c.validity.valid);
        firstInvalid?.focus();
        return;
      }

      const data = new FormData(form);
      const name = String(data.get('name') || '').trim();
      const phone = String(data.get('phone') || '').trim();
      const dateRaw = String(data.get('date') || '').trim();
      const dateFormatted = formatDatePtBr(dateRaw);
      const treatment = String(data.get('treatment') || '').trim();
      const period = String(data.get('period') || 'Manhã').trim();
      const protocol = buildProtocol();

      const rows = [
        ['Protocolo', protocol],
        ['Paciente', name],
        ['WhatsApp', phone],
        ['Tratamento', treatment],
        ['Preferência', `${dateFormatted} · ${period}`],
      ];

      summaryEl.replaceChildren(
        ...rows.map(([label, value]) => {
          const wrapper = document.createElement('div');
          const dt = document.createElement('dt');
          dt.textContent = label;
          const dd = document.createElement('dd');
          dd.textContent = value;
          wrapper.append(dt, dd);
          return wrapper;
        })
      );

      lastMessage =
        `Olá, Clínica Sèra! Gostaria de confirmar meu pré-agendamento (${protocol}).\n` +
        `Nome: ${name}\n` +
        `Tratamento: ${treatment}\n` +
        `Data preferencial: ${dateFormatted} (${period})\n` +
        `Contato: ${phone}`;

      form.hidden = true;
      panel.hidden = false;
      if (feedbackEl) feedbackEl.textContent = '';
      panel.focus();
    });

    copyBtn?.addEventListener('click', async () => {
      if (!lastMessage) return;
      try {
        await navigator.clipboard.writeText(lastMessage);
        if (feedbackEl) feedbackEl.textContent = 'Mensagem copiada! Cole no WhatsApp para enviar.';
      } catch {
        const helper = document.createElement('textarea');
        helper.value = lastMessage;
        helper.setAttribute('readonly', '');
        helper.className = 'visually-hidden';
        document.body.appendChild(helper);
        helper.select();
        const ok = document.execCommand('copy');
        helper.remove();
        if (feedbackEl) {
          feedbackEl.textContent = ok
            ? 'Mensagem copiada! Cole no WhatsApp para enviar.'
            : 'Não foi possível copiar automaticamente. Selecione os dados acima.';
        }
      }
    });

    resetBtn?.addEventListener('click', () => {
      form.reset();
      resetConfirmationView(form, panel);
      const firstInput = form.querySelector('input[name="name"]');
      firstInput?.focus();
    });
  };

  attachBookingForm(document.getElementById('inline-booking-form'));
  attachBookingForm(modalForm);
})();
