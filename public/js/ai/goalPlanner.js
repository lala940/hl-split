/**
 * ai/goalPlanner.js — wires up views/goal-planner.html
 * Handles the "new goal" form, renders the goal list with progress bars,
 * and fetches the AI-generated monthly savings plan for each goal.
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
    const { auth, api, toast, loader, utils } = window.AISplitwise;
    auth.requireAuth();

    await populateGroupOptions();
    await loadGoals();

    const form = document.getElementById('goalForm');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const title = document.getElementById('gtitle').value.trim();
      const category = document.getElementById('gcategory').value;
      const targetAmount = document.getElementById('gtarget').value;
      const currentAmount = document.getElementById('gcurrent').value;
      const targetDate = document.getElementById('gdate').value;
      const groupId = document.getElementById('ggroup').value;

      if (!title) { toast.error('Give your goal a title.'); return; }
      if (!targetAmount || Number(targetAmount) <= 0) { toast.error('Enter a target amount greater than zero.'); return; }
      if (!targetDate) { toast.error('Pick a target date.'); return; }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      loader.show('Creating goal…');

      try {
        await api.post('/goals', {
          title,
          category,
          targetAmount: Number(targetAmount),
          currentAmount: currentAmount ? Number(currentAmount) : 0,
          targetDate,
          groupId: groupId || undefined,
        });
        toast.success('Goal created.');
        form.reset();
        await loadGoals();
      } catch (err) {
        toast.error(err.message || 'Could not create this goal.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  });

  async function populateGroupOptions() {
    const selectEl = document.getElementById('ggroup');
    if (!selectEl) return;
    const { api } = window.AISplitwise;
    try {
      const groups = await api.get('/groups');
      if (Array.isArray(groups) && groups.length) {
        const { utils } = window.AISplitwise;
        selectEl.innerHTML = '<option value="">Personal goal</option>' +
          groups.map((g) => `<option value="${safeEscapeHtml(g.id)}">${safeEscapeHtml(g.name)}</option>`).join('');
      }
    } catch (err) {
      /* leave the "Personal goal" default option in place */
    }
  }

  async function loadGoals() {
    const { api, utils } = window.AISplitwise;
    const container = document.querySelector('[data-list="goals"]');
    if (!container) return;

    try {
      const goals = await api.get('/goals');
      renderGoals(goals);
    } catch (err) {
      container.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">Couldn't load your goals. Try refreshing the page.</p>`;
    }
  }

  function renderGoals(goals) {
    const { utils } = window.AISplitwise;
    const esc = safeEscapeHtml;
    const container = document.querySelector('[data-list="goals"]');
    if (!container) return;

    if (!Array.isArray(goals) || !goals.length) {
      container.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">No goals yet &mdash; create one on the left to get an AI savings plan.</p>`;
      return;
    }

    container.innerHTML = goals.map((g, i, arr) => {
      const pct = Math.min(100, Math.round((g.currentAmount / g.targetAmount) * 100));
      const achieved = g.status === 'achieved';
      return `
        <div data-goal-id="${esc(g.id)}">
          <div class="flex between center">
            <div>
              <span class="badge">${esc(g.category)}</span>
              <h3 class="mt-8" style="margin-bottom:2px;">${esc(g.title)}${achieved ? ' &#9989;' : ''}</h3>
              <span class="hint">Target: ${new Date(g.targetDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            </div>
            <div style="text-align:right;">
              <div class="amount">${utils.formatCurrency(g.currentAmount)} / ${utils.formatCurrency(g.targetAmount)}</div>
              <span class="hint">${pct}% funded</span>
            </div>
          </div>
          <div class="progress mt-8"><span style="width:${pct}%; ${achieved ? 'background:var(--gold);' : ''}"></span></div>
          <p class="hint mt-8 ai-plan-text" data-plan-for="${esc(g.id)}">Loading AI savings plan&hellip;</p>
          ${!achieved ? `<div class="flex gap-8 mt-8">
            <input type="number" placeholder="Add ₹" class="contribute-input" style="max-width:140px;">
            <button type="button" class="btn btn-ghost btn-sm contribute-btn" data-goal-id="${esc(g.id)}">Add contribution</button>
          </div>` : ''}
        </div>
        ${i < arr.length - 1 ? '<hr class="divider-dash">' : ''}
      `;
    }).join('');

    goals.forEach((g) => loadPlan(g.id));

    container.querySelectorAll('.contribute-btn').forEach((btn) => {
      btn.addEventListener('click', () => addContribution(btn));
    });
  }

  async function loadPlan(goalId) {
    const { api } = window.AISplitwise;
    const el = document.querySelector(`[data-plan-for="${goalId}"]`);
    if (!el) return;
    try {
      const plan = await api.get(`/goals/${goalId}/plan`);
      el.textContent = plan.message;
    } catch (err) {
      el.textContent = 'AI savings plan is unavailable right now.';
    }
  }

  async function addContribution(btn) {
    const { api, toast, loader } = window.AISplitwise;
    const goalId = btn.getAttribute('data-goal-id');
    const wrapper = btn.closest('div').parentElement;
    const input = wrapper.querySelector('.contribute-input');
    const amount = input ? input.value : '';

    if (!amount || Number(amount) <= 0) {
      toast.error('Enter an amount to add.');
      return;
    }

    btn.disabled = true;
    loader.show('Adding contribution…');
    try {
      await api.post(`/goals/${goalId}/contribute`, { amount: Number(amount) });
      toast.success('Contribution added.');
      await loadGoals();
    } catch (err) {
      toast.error(err.message || 'Could not add this contribution.');
    } finally {
      loader.hide();
      btn.disabled = false;
    }
  }
})();