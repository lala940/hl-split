/**
 * dashboard/dashboard.js — wires up views/dashboard.html
 * Populates the summary cards, recent activity and groups snapshot from
 * the API. Expects (optional — falls back to the static demo markup if
 * an id is missing) the following hooks:
 *   #summary-owed, #summary-owe, #summary-total   (amount text)
 *   #recent-activity[data-list]                    (<table> body target)
 *   #groups-snapshot[data-list]                     (container target)
 *   #ai-insight-text                                (AI callout paragraph)
 */
(function () {
  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, api, toast, utils } = window.AISplitwise;
    auth.requireAuth();

    const user = auth.getCurrentUser();
    const greetEl = document.querySelector('h1');
    if (greetEl && user && user.name) {
      const first = user.name.split(' ')[0];
      greetEl.textContent = greetEl.textContent.replace(/,.*$/, `, ${first}.`);
    }

    // These requests don't depend on each other, so start them all at once
    // instead of waiting for the summary before even asking for the groups.
    const summaryReq = api.get('/users/me/summary');
    const groupsReq = api.get('/groups');
    summaryReq.catch(() => {}); // failures are handled below; this just avoids an "unhandled rejection" log
    groupsReq.catch(() => {});
    loadInsight(); // not awaited — the AI card fills in on its own

    try {
      const summary = await summaryReq;
      renderSummary(summary);
    } catch (err) {
      console.warn('Dashboard summary unavailable:', err.message);
      clearSkeletons(err.message);
    }

    try {
      const groups = await groupsReq;
      renderGroupsSnapshot(groups);
    } catch (err) {
      console.warn('Groups snapshot unavailable:', err.message);
      const listEl = document.querySelector('[data-list="groups-snapshot"]');
      if (listEl) listEl.innerHTML = '<p class="muted" style="margin:0;">Couldn\'t load your groups. Try refreshing.</p>';
    }
  });

  // The summary endpoint never returns an AI insight (aiInsight is always
  // null), so this card used to sit on "Crunching your latest expenses…"
  // forever. Fill it from the insights API: the instant non-AI summary first,
  // then upgrade it to the Gemini-written one if/when that arrives.
  async function loadInsight() {
    const { api } = window.AISplitwise;
    const el = document.getElementById('ai-insight-text');
    if (!el) return;
    try {
      const quick = await api.get('/insights');
      if (quick && quick.summary) el.textContent = quick.summary;
    } catch (err) {
      el.textContent = "Insights aren't available right now.";
      return;
    }
    try {
      const ai = await api.get('/insights/summary');
      if (ai && ai.summary) el.textContent = ai.summary;
    } catch (err) {
      // keep the quick summary already on screen
    }
  }

  // If a summary fetch fails, stop the skeletons from spinning forever and
  // show a clear, honest state instead of stale/placeholder numbers.
  function clearSkeletons(message) {
    ['summary-owed', 'summary-owe', 'summary-total'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.remove('skeleton');
      el.textContent = '—';
    });
    const insightEl = document.getElementById('ai-insight-text');
    if (insightEl) insightEl.textContent = "Couldn't load insights right now.";
    const activityList = document.querySelector('[data-list="recent-activity"]');
    if (activityList) {
      activityList.innerHTML = `<tr><td colspan="2" class="muted">Couldn't load recent activity. Try refreshing.</td></tr>`;
    }
  }

  function renderGroupsSnapshot(groups) {
    const { utils } = window.AISplitwise;
    const listEl = document.querySelector('[data-list="groups-snapshot"]');
    if (!listEl || !Array.isArray(groups)) return;

    if (!groups.length) {
      listEl.innerHTML = '<p class="muted" style="margin:0;">You haven\'t joined any groups yet.</p>';
      return;
    }

    listEl.innerHTML = groups.map((g, i) => {
      const net = g.netBalance || 0;
      const owed = net >= 0;
      const memberLabel = `${g.memberCount} member${g.memberCount === 1 ? '' : 's'}`;
      const divider = i > 0 ? '<hr class="divider-dash">' : '';
      return `
        ${divider}
        <div class="flex between center">
          <div><strong>${g.name}</strong><br><span class="muted" style="font-size:.8rem;">${memberLabel}</span></div>
          <span class="amount ${owed ? 'amount-owed' : 'amount-owe'}">${owed ? '+' : '&minus;'}${utils.formatCurrency(Math.abs(net), g.currency)}</span>
        </div>`;
    }).join('');
  }

  function renderSummary(summary) {
    const { utils } = window.AISplitwise;
    if (!summary) return;

    const owedEl = document.getElementById('summary-owed');
    const oweEl = document.getElementById('summary-owe');
    const totalEl = document.getElementById('summary-total');
    const displayCurrency = summary.currency || 'INR';
    if (owedEl && summary.youAreOwed != null) {
      owedEl.textContent = utils.formatCurrency(summary.youAreOwed, displayCurrency);
      owedEl.classList.remove('skeleton');
    }
    if (oweEl && summary.youOwe != null) {
      oweEl.textContent = utils.formatCurrency(summary.youOwe, displayCurrency);
      oweEl.classList.remove('skeleton');
    }
    if (totalEl && summary.totalGroupSpend != null) {
      totalEl.textContent = utils.formatCurrency(summary.totalGroupSpend, displayCurrency);
      totalEl.classList.remove('skeleton');
    }

    const activityList = document.querySelector('[data-list="recent-activity"]');
    if (activityList && Array.isArray(summary.recentActivity)) {
      activityList.innerHTML = summary.recentActivity.map((item) => `
        <tr>
          <td><strong>${item.description}</strong><br><span class="muted" style="font-size:.78rem;">${item.groupName} &middot; paid by ${item.paidBy}</span></td>
          <td class="amount ${item.direction === 'owed' ? 'amount-owed' : 'amount-owe'}" style="text-align:right;">
            ${item.direction === 'owed' ? '+' : '&minus;'}${utils.formatCurrency(item.amount, item.currency)}
          </td>
        </tr>
      `).join('');
    }

    const insightEl = document.getElementById('ai-insight-text');
    if (insightEl && summary.aiInsight) {
      insightEl.textContent = summary.aiInsight;
    }
  }
})();