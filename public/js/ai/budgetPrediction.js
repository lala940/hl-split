/**
 * ai/budgetPrediction.js — wires up views/budget-prediction.html
 * Loads AI-predicted budgets per group, and handles the "set a monthly
 * budget" form plus the live progress bars underneath it.
 */
(function () {
  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, api, toast, loader, utils } = window.AISplitwise;
    auth.requireAuth();

    try {
      const data = await api.get('/budgets/predictions');
      renderPredictions(data);
      renderProgress(data);
    } catch (err) {
      console.warn('Budget predictions unavailable:', err.message);
      renderPredictionsError();
      renderProgressError();
    }

    const form = document.querySelector('.receipt-card form');
    if (!form) return;

    const groupSelect = document.getElementById('bgroup');
    const limitInput = document.getElementById('blimit');
    const hint = form.querySelector('.hint');

    await populateGroupOptions(groupSelect);

    if (groupSelect) {
      groupSelect.addEventListener('change', async () => {
        try {
          const suggestion = await api.get('/budgets/suggestion?group=' + encodeURIComponent(groupSelect.value));
          if (suggestion && suggestion.amount && hint) {
            hint.textContent = `AI suggests ${utils.formatCurrency(suggestion.amount)} based on recent trend.`;
          }
        } catch (err) {
          /* keep the default hint text */
        }
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const groupId = groupSelect ? groupSelect.value : '';
      const limit = limitInput ? limitInput.value : '';
      const alertCheckbox = form.querySelector('input[type="checkbox"]');

      if (!utils.isValidObjectId(groupId)) {
        toast.error('Pick a group to set a budget for.');
        return;
      }
      if (!limit || Number(limit) <= 0) {
        toast.error('Enter a monthly limit greater than zero.');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      loader.show('Saving budget…');

      try {
        await api.post('/budgets', {
          groupId,
          monthlyLimit: limit,
          alertAt80Percent: alertCheckbox ? alertCheckbox.checked : true,
        });
        toast.success('Budget saved.');
      } catch (err) {
        toast.error(err.message || 'Could not save this budget.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  });

  /** Replaces the placeholder <option>s with real groups from the API. */
  async function populateGroupOptions(selectEl) {
    if (!selectEl) return;
    const { api } = window.AISplitwise;
    try {
      const groups = await api.get('/groups');
      if (Array.isArray(groups) && groups.length) {
        selectEl.innerHTML = groups.map((g) => `<option value="${g.id}">${g.name}</option>`).join('');
      }
    } catch (err) {
      /* leave the static demo options in place if the API call fails */
    }
  }

  function renderPredictions(data) {
    const { utils } = window.AISplitwise;
    const container = document.querySelector('[data-list="predictions"]');
    if (!container) return;
    const predictions = data && Array.isArray(data.predictions) ? data.predictions : [];

    if (!predictions.length) {
      container.innerHTML = `
        <div class="card" style="text-align:center; padding:40px 20px;">
          <p class="mb-0 muted">No groups to predict yet &mdash; join or create a group first.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = predictions.map((p) => `
      <div class="card">
        <span class="eyebrow">Predicted &mdash; ${p.month}</span>
        <h3 class="mt-8">${p.groupName}</h3>
        <div class="amount-lg mt-8">${utils.formatCurrency(p.amount)}</div>
        <p class="mt-8 mb-0">${p.trendNote}</p>
      </div>
    `).join('');
  }

  function renderPredictionsError() {
    const container = document.querySelector('[data-list="predictions"]');
    if (!container) return;
    container.innerHTML = `
      <div class="card" style="text-align:center; padding:40px 20px;">
        <p class="mb-0 muted">Couldn't load predictions right now. Try refreshing the page.</p>
      </div>
    `;
  }

  function renderProgress(data) {
    const { utils } = window.AISplitwise;
    const container = document.querySelector('[data-list="budget-progress"]');
    if (!container) return;
    const progress = data && Array.isArray(data.progress) ? data.progress : [];

    if (!progress.length) {
      container.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">No budgets set yet &mdash; set one on the left to track progress here.</p>`;
      return;
    }

    container.innerHTML = progress.map((g, i, arr) => {
      const pct = Math.min(100, Math.round((g.spent / g.limit) * 100));
      const over = g.spent > g.limit;
      return `
        <div class="flex between mono" style="font-size:.8rem;"><span>${g.groupName}</span><span>${utils.formatCurrency(g.spent)} / ${utils.formatCurrency(g.limit)}</span></div>
        <div class="progress mt-8"><span style="width:${pct}%; ${over ? 'background:var(--rust);' : ''}"></span></div>
        <p class="hint mt-8" ${over ? 'style="color:var(--rust);"' : ''}>${over ? `Over budget by ${utils.formatCurrency(g.spent - g.limit)} this month.` : `On track &mdash; ${pct}% of budget used.`}</p>
        ${i < arr.length - 1 ? '<hr class="divider-dash">' : ''}
      `;
    }).join('');
  }

  function renderProgressError() {
    const container = document.querySelector('[data-list="budget-progress"]');
    if (!container) return;
    container.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">Couldn't load this month's progress. Try refreshing the page.</p>`;
  }
})();