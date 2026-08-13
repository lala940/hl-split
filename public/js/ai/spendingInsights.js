/**
 * ai/spendingInsights.js — wires up views/spending-insights.html
 * Loads the AI-generated summary, per-category and per-person
 * breakdowns, and the monthly trend bars.
 */
(function () {
  // Defensive fallback: if an older cached copy of common/utils.js (without
  // escapeHtml) is being served, don't crash — fall back to an inline
  // implementation so this still renders safely.
  function safeEscapeHtml(str) {
    const u = window.AISplitwise && window.AISplitwise.utils;
    if (u && typeof u.escapeHtml === 'function') return u.escapeHtml(str);
    if (str === null || str === undefined) return '';
    return String(str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, api, toast, utils } = window.AISplitwise;
    auth.requireAuth();

    try {
      // Fast: category/person/trend numbers, plus an instant placeholder summary.
      const data = await api.get('/insights');
      render(data);

      // Slow: AI-generated summary sentence — fetched separately so it never
      // blocks the numbers above from showing up quickly.
      api.get('/insights/summary')
        .then((res) => { if (res && res.summary) updateSummary(res.summary); })
        .catch((err) => console.warn('AI summary unavailable:', err.message));
    } catch (err) {
      console.warn('Spending insights unavailable:', err.message);
      renderInsightsError();
    }

    // Anomaly / fraud check — fetched separately so it doesn't block the numbers above.
    api.get('/insights/anomalies')
      .then(renderAnomalies)
      .catch((err) => {
        console.warn('Anomaly check unavailable:', err.message);
        renderAnomaliesError();
      });
  });

  function updateSummary(text) {
    const summaryEl = document.querySelector('.card p[style*="color:rgba(255,255,255"]');
    if (summaryEl && text) summaryEl.textContent = text;
  }

  function renderInsightsError() {
    const msg = "Couldn't load this right now.";
    const categoryContainer = document.querySelector('[data-list="by-category"]');
    if (categoryContainer) categoryContainer.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">${msg}</p>`;
    const personContainer = document.querySelector('[data-list="by-person"]');
    if (personContainer) personContainer.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">${msg}</p>`;
    const trendContainer = document.querySelector('[data-list="monthly-trend"]');
    if (trendContainer) trendContainer.innerHTML = `<p class="mb-0 muted" style="text-align:center; width:100%;">${msg}</p>`;
    const trendLabels = document.querySelector('[data-list="monthly-trend-labels"]');
    if (trendLabels) trendLabels.innerHTML = '';
    const summaryEl = document.querySelector('.card p[style*="color:rgba(255,255,255"]');
    if (summaryEl) summaryEl.textContent = "Couldn't load your AI summary right now.";
  }

  function render(data) {
    const { utils } = window.AISplitwise;
    if (!data) return;

    updateSummary(data.summary);

    const categoryContainer = document.querySelector('[data-list="by-category"]');
    if (categoryContainer && Array.isArray(data.byCategory)) {
      const max = Math.max(...data.byCategory.map(c => c.amount), 1);
      categoryContainer.innerHTML = data.byCategory.map((c) => `
        <div class="field">
          <div class="flex between mono" style="font-size:.78rem;"><span>${c.name}</span><span>${utils.formatCurrency(c.amount)}</span></div>
          <div class="progress mt-8"><span style="width:${Math.round((c.amount / max) * 100)}%;"></span></div>
        </div>
      `).join('');
    }

    const personContainer = document.querySelector('[data-list="by-person"]');
    if (personContainer && Array.isArray(data.byPerson)) {
      personContainer.innerHTML = data.byPerson.map((p, i, arr) => `
        <div class="flex between center"><span>${p.name}</span><span class="amount">${utils.formatCurrency(p.amount)}</span></div>
        ${i < arr.length - 1 ? '<hr class="divider-dash">' : ''}
      `).join('');
    }

    const trendContainer = document.querySelector('[data-list="monthly-trend"]');
    if (trendContainer && Array.isArray(data.monthlyTrend)) {
      const max = Math.max(...data.monthlyTrend.map(m => m.amount), 1);
      const isCurrent = (i, arr) => i === arr.length - 1;
      trendContainer.innerHTML = data.monthlyTrend.map((m, i, arr) =>
        `<div style="width:34px; background:${isCurrent(i, arr) ? 'var(--forest-2)' : 'var(--paper)'}; border:${isCurrent(i, arr) ? 'none' : '1px solid var(--line)'}; height:${Math.round((m.amount / max) * 100)}%;" title="${m.label}: ${utils.formatCurrency(m.amount)}"></div>`
      ).join('');
    }

    const trendLabels = document.querySelector('[data-list="monthly-trend-labels"]');
    if (trendLabels && Array.isArray(data.monthlyTrend)) {
      trendLabels.innerHTML = data.monthlyTrend.map((m, i, arr) =>
        `<span${i === arr.length - 1 ? ' style="color:var(--forest-2); font-weight:600;"' : ''}>${m.label}</span>`
      ).join('');
    }
  }

  function renderAnomalies(data) {
    const { utils } = window.AISplitwise;
    const esc = safeEscapeHtml;
    const container = document.querySelector('[data-list="anomalies"]');
    const badge = document.querySelector('[data-anomaly-summary-badge]');
    if (!container) return;

    const anomalies = data && Array.isArray(data.anomalies) ? data.anomalies : [];

    if (badge) {
      badge.textContent = anomalies.length ? `${anomalies.length} flagged` : 'All clear';
      badge.style.background = anomalies.length ? 'rgba(193,68,14,.12)' : 'rgba(45,106,79,.12)';
      badge.style.color = anomalies.length ? 'var(--rust)' : 'var(--forest-2)';
    }

    const summaryHtml = data && data.summary
      ? `<p class="mb-0" style="padding-bottom:14px; margin-bottom:14px; border-bottom:1px dashed var(--line);">${esc(data.summary)}</p>`
      : '';

    if (!anomalies.length) {
      container.innerHTML = summaryHtml || `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">Nothing unusual found.</p>`;
      return;
    }

    const severityColor = { high: 'var(--rust)', medium: 'var(--gold)', low: 'var(--forest-2)' };
    container.innerHTML = summaryHtml + anomalies.map((a, i, arr) => `
      <div class="flex between center" style="gap:12px;">
        <div>
          <span class="stamp" style="color:${severityColor[a.severity] || 'var(--rust)'}; border-color:${severityColor[a.severity] || 'var(--rust)'};">${a.reasonCode === 'possible_duplicate' ? 'Possible duplicate' : 'Unusually high'}</span>
          <p class="mt-8" style="margin-bottom:2px;">${esc(a.description)} <span class="hint">&middot; ${esc(a.category)} &middot; paid by ${esc(a.paidBy)}</span></p>
          <p class="hint mb-0">${esc(a.detail)}</p>
        </div>
        <div class="amount" style="white-space:nowrap;">${utils.formatCurrency(a.amount)}</div>
      </div>
      ${i < arr.length - 1 ? '<hr class="divider-dash">' : ''}
    `).join('');
  }

  function renderAnomaliesError() {
    const container = document.querySelector('[data-list="anomalies"]');
    if (!container) return;
    container.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">Couldn't run the anomaly check right now. Try refreshing the page.</p>`;
  }
})();