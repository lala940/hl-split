/**
 * common/loader.js
 * A tiny, dependency-free loading overlay. Injects its own markup/styles
 * the first time it's used, so it works on any page without extra HTML.
 * Exposes window.AISplitwise.loader = { show, hide }
 */
(function () {
  let overlay = null;

  function ensureStyles() {
    if (document.getElementById('aisw-loader-styles')) return;
    const style = document.createElement('style');
    style.id = 'aisw-loader-styles';
    style.textContent = `
      .aisw-loader-overlay{position:fixed;inset:0;background:rgba(26,30,27,.45);
        display:flex;align-items:center;justify-content:center;z-index:9999;
        opacity:0;pointer-events:none;transition:opacity .15s ease;}
      .aisw-loader-overlay.aisw-show{opacity:1;pointer-events:all;}
      .aisw-loader-box{background:#fff;border-radius:12px;padding:22px 28px;
        display:flex;align-items:center;gap:14px;box-shadow:0 12px 32px rgba(0,0,0,.18);
        font-family:'Work Sans',sans-serif;font-size:.9rem;color:#1A1E1B;}
      .aisw-spinner{width:20px;height:20px;border-radius:50%;
        border:3px solid #D8D3C4;border-top-color:#1B4332;
        animation:aisw-spin .7s linear infinite;flex-shrink:0;}
      @keyframes aisw-spin{to{transform:rotate(360deg);}}
      @media (prefers-reduced-motion: reduce){ .aisw-spinner{animation-duration:1.4s;} }
    `;
    document.head.appendChild(style);
  }

  function ensureOverlay() {
    if (overlay) return overlay;
    ensureStyles();
    overlay = document.createElement('div');
    overlay.className = 'aisw-loader-overlay';
    overlay.innerHTML = '<div class="aisw-loader-box"><span class="aisw-spinner"></span><span class="aisw-loader-text">Loading…</span></div>';
    document.body.appendChild(overlay);
    return overlay;
  }

  function show(text) {
    const el = ensureOverlay();
    el.querySelector('.aisw-loader-text').textContent = text || 'Loading…';
    el.classList.add('aisw-show');
  }

  function hide() {
    if (overlay) overlay.classList.remove('aisw-show');
  }

  window.AISplitwise = window.AISplitwise || {};
  window.AISplitwise.loader = { show, hide };
})();
