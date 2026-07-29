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

    try {
      const summary = await api.get('/users/me/summary');
      renderSummary(summary);
    } catch (err) {
      // Keep the static demo numbers on screen; just let the user know.
      console.warn('Dashboard summary unavailable:', err.message);
    }

    try {
      const groups = await api.get('/groups');
      renderGroupsSnapshot(groups);
    } catch (err) {
      // Keep the static demo groups on screen; just let the user know.
      console.warn('Groups snapshot unavailable:', err.message);
    }
  });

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
          <span class="amount ${owed ? 'amount-owed' : 'amount-owe'}">${owed ? '+' : '&minus;'}${utils.formatCurrency(Math.abs(net))}</span>
        </div>`;
    }).join('');
  }

  function renderSummary(summary) {
    const { utils } = window.AISplitwise;
    if (!summary) return;

    const owedEl = document.getElementById('summary-owed');
    const oweEl = document.getElementById('summary-owe');
    const totalEl = document.getElementById('summary-total');
    if (owedEl && summary.youAreOwed != null) owedEl.textContent = utils.formatCurrency(summary.youAreOwed);
    if (oweEl && summary.youOwe != null) oweEl.textContent = utils.formatCurrency(summary.youOwe);
    if (totalEl && summary.totalGroupSpend != null) totalEl.textContent = utils.formatCurrency(summary.totalGroupSpend);

    const activityList = document.querySelector('[data-list="recent-activity"]');
    if (activityList && Array.isArray(summary.recentActivity)) {
      activityList.innerHTML = summary.recentActivity.map((item) => `
        <tr>
          <td><strong>${item.description}</strong><br><span class="muted" style="font-size:.78rem;">${item.groupName} &middot; paid by ${item.paidBy}</span></td>
          <td class="amount ${item.direction === 'owed' ? 'amount-owed' : 'amount-owe'}" style="text-align:right;">
            ${item.direction === 'owed' ? '+' : '&minus;'}${utils.formatCurrency(item.amount)}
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