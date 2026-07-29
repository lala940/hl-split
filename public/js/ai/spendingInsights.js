/**
 * ai/spendingInsights.js — wires up views/spending-insights.html
 * Loads the AI-generated summary, per-category and per-person
 * breakdowns, and the monthly trend bars.
 */
(function () {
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
    }
  });

  function updateSummary(text) {
    const summaryEl = document.querySelector('.card p[style*="color:rgba(255,255,255"]');
    if (summaryEl && text) summaryEl.textContent = text;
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
      trendContainer.innerHTML = data.monthlyTrend.map((m) =>
        `<div style="width:34px; background:var(--paper); border:1px solid var(--line); height:${Math.round((m.amount / max) * 100)}%;" title="${m.label}: ${utils.formatCurrency(m.amount)}"></div>`
      ).join('');
    }
  }
})();