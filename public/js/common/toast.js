/**
 * common/toast.js
 * Small toast/snackbar notifications. Self-contained (injects its own markup/CSS).
 * Exposes window.AISplitwise.toast = { show, success, error, info }
 */
(function () {
  let container = null;

  function ensureStyles() {
    if (document.getElementById('aisw-toast-styles')) return;
    const style = document.createElement('style');
    style.id = 'aisw-toast-styles';
    style.textContent = `
      .aisw-toast-container{position:fixed;bottom:22px;right:22px;z-index:10000;
        display:flex;flex-direction:column;gap:10px;max-width:320px;}
      .aisw-toast{font-family:'Work Sans',sans-serif;font-size:.86rem;color:#fff;
        background:#1A1E1B;border-radius:9px;padding:12px 16px;box-shadow:0 8px 20px rgba(0,0,0,.2);
        display:flex;align-items:flex-start;gap:10px;opacity:0;transform:translateY(8px);
        transition:opacity .18s ease, transform .18s ease;}
      .aisw-toast.aisw-in{opacity:1;transform:translateY(0);}
      .aisw-toast-success{background:#1B4332;}
      .aisw-toast-error{background:#C1440E;}
      .aisw-toast-info{background:#2D6A4F;}
      .aisw-toast-icon{font-weight:700;}
    `;
    document.head.appendChild(style);
  }

  function ensureContainer() {
    if (container) return container;
    ensureStyles();
    container = document.createElement('div');
    container.className = 'aisw-toast-container';
    document.body.appendChild(container);
    return container;
  }

  const ICONS = { success: '✓', error: '!', info: 'i' };

  function show(message, type, duration) {
    type = type || 'info';
    duration = duration || 3500;
    const c = ensureContainer();
    const el = document.createElement('div');
    el.className = 'aisw-toast aisw-toast-' + type;
    el.innerHTML = '<span class="aisw-toast-icon">' + (ICONS[type] || 'i') + '</span><span>' + message + '</span>';
    c.appendChild(el);
    requestAnimationFrame(() => el.classList.add('aisw-in'));
    setTimeout(() => {
      el.classList.remove('aisw-in');
      setTimeout(() => el.remove(), 200);
    }, duration);
  }

  window.AISplitwise = window.AISplitwise || {};
  window.AISplitwise.toast = {
    show,
    success: (msg, d) => show(msg, 'success', d),
    error: (msg, d) => show(msg, 'error', d),
    info: (msg, d) => show(msg, 'info', d),
  };
})();
