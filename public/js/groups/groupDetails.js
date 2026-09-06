/**
 * groups/groupDetails.js — wires up views/group-details.html
 * Reads ?id= from the URL, loads the group's expenses + balances.
 * Falls back silently to the static demo content if the API call fails,
 * so the page still looks right in a design/demo context.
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

    const groupId = utils.getQueryParam('id');
    if (!groupId) return; // static demo page, nothing to fetch

    try {
      const group = await api.get(`/groups/${groupId}`);
      renderGroup(group);
    } catch (err) {
      toast.error('Could not load this group: ' + err.message);
      clearGroupSkeletons();
    }

    const settleBtn = Array.from(document.querySelectorAll('button')).find(b => /settle up/i.test(b.textContent));
    if (settleBtn) {
      settleBtn.addEventListener('click', async () => {
        if (!confirm('Mark all balances in this group as settled?')) return;
        try {
          await api.post(`/groups/${groupId}/settle`, {});
          toast.success('All balances settled.');
          window.location.reload();
        } catch (err) {
          toast.error(err.message || 'Could not settle up right now.');
        }
      });
    }

    wireInviteQr(groupId);
    wireUpiModal(groupId);
    wireAnalyzeButton(groupId);
  });

  function wireAnalyzeButton(groupId) {
    const btn = document.getElementById('analyzeGroupBtn');
    const card = document.getElementById('groupAnalysisCard');
    if (!btn || !card) return;

    const { api, toast, utils } = window.AISplitwise;
    let loaded = false;

    btn.addEventListener('click', async () => {
      if (loaded && card.style.display !== 'none') {
        card.style.display = 'none';
        return;
      }
      card.style.display = 'block';
      card.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">Analyzing this group's spending&hellip;</p>`;
      btn.disabled = true;

      try {
        const analysis = await api.get(`/groups/${groupId}/analyze`);
        renderAnalysis(analysis);
        loaded = true;
      } catch (err) {
        card.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">Couldn't analyze this group right now.</p>`;
        toast.error(err.message || 'Analysis failed.');
      } finally {
        btn.disabled = false;
      }
    });

    function renderAnalysis(a) {
      const esc = safeEscapeHtml;
      const fairnessRows = (a.contributionFairness || []).map((f) => `
        <div class="flex between center">
          <span>${esc(f.name)}</span>
          <span class="amount ${f.deviation > 0 ? 'amount-owed' : (f.deviation < 0 ? 'amount-owe' : '')}">
            ${f.deviation > 0 ? `paid ${utils.formatCurrency(f.deviation)} more than fair share` : (f.deviation < 0 ? `paid ${utils.formatCurrency(Math.abs(f.deviation))} less than fair share` : 'exactly fair share')}
          </span>
        </div>
      `).join('<hr class="divider-dash">');

      const settlementRows = (a.settlementPlan || []).length
        ? a.settlementPlan.map((t) => `<div class="flex between center"><span>${esc(t.from)} &rarr; ${esc(t.to)}</span><span class="amount">${utils.formatCurrency(t.amount)}</span></div>`).join('<hr class="divider-dash">')
        : '<p class="mb-0 muted">Everyone is already settled up.</p>';

      const categoryRows = (a.categories || []).slice(0, 5).map((c) => `<span class="badge">${esc(c.name)}: ${utils.formatCurrency(c.amount)}</span>`).join(' ');

      card.innerHTML = `
        <span class="stamp stamp-ai">AI group analysis</span>
        <p class="mt-8" style="max-width:640px;">${esc(a.narrative)}</p>
        <div class="grid grid-3 mt-16">
          <div><span class="hint">Total spend</span><div class="amount-lg" style="font-size:1.4rem;">${utils.formatCurrency(a.totalSpend)}</div></div>
          <div><span class="hint">Expenses logged</span><div class="amount-lg" style="font-size:1.4rem;">${a.expenseCount}</div></div>
          <div><span class="hint">Most frequent payer</span><div class="amount-lg" style="font-size:1.4rem;">${esc(a.mostFrequentPayer) || '—'}</div></div>
        </div>
        <h3 class="mt-24">Category mix</h3>
        <div class="flex gap-8 mt-8" style="flex-wrap:wrap;">${categoryRows || '<span class="muted">No categorised spend yet.</span>'}</div>
        <h3 class="mt-24">Contribution fairness</h3>
        ${fairnessRows || '<p class="mb-0 muted">Not enough data yet.</p>'}
        <h3 class="mt-24">Suggested settlement (fewest payments)</h3>
        ${settlementRows}
      `;
    }
  }

  function wireUpiModal(groupId) {
    const { api, toast } = window.AISplitwise;
    const modal = document.getElementById('upiModal');
    const closeBtn = document.getElementById('upiModalClose');
    const canvasWrap = document.getElementById('upiCanvasWrap');
    const linkRow = document.getElementById('upiLinkRow');
    const linkInput = document.getElementById('upiLinkInput');
    const hintEl = document.getElementById('upiModalHint');
    const titleEl = document.getElementById('upiModalTitle');
    const copyBtn = document.getElementById('copyUpiBtn');
    const markPaidBtn = document.getElementById('markPaidBtn');
    if (!modal) return;

    let active = null; // { userId, name, amount }

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('.pay-upi-btn');
      if (!btn) return;

      active = {
        userId: btn.dataset.userId,
        name: btn.dataset.name,
        amount: Number(btn.dataset.amount),
        upiId: btn.dataset.upiId,
      };

      titleEl.textContent = `Pay ${active.name} \u20B9${active.amount.toFixed(2)}`;
      modal.classList.add('show');

      if (!active.upiId) {
        canvasWrap.innerHTML = `<span class="muted" style="font-size:.85rem; padding:16px; display:block;">${active.name} hasn't added a UPI ID yet — settle up in person, then mark it as paid below.</span>`;
        linkRow.style.display = 'none';
        hintEl.style.display = 'none';
        return;
      }

      hintEl.style.display = '';
      linkRow.style.display = '';
      const note = encodeURIComponent(`HL Split settlement`);
      const upiLink = `upi://pay?pa=${encodeURIComponent(active.upiId)}&pn=${encodeURIComponent(active.name)}&am=${active.amount.toFixed(2)}&cu=INR&tn=${note}`;
      linkInput.value = upiLink;

      canvasWrap.innerHTML = '';
      if (window.QRCode) {
        // eslint-disable-next-line no-new
        new QRCode(canvasWrap, { text: upiLink, width: 200, height: 200 });
      } else {
        canvasWrap.innerHTML = '<span class="muted" style="font-size:.8rem; padding:16px;">QR library failed to load — use the link below instead.</span>';
      }
    });

    const closeModal = () => modal.classList.remove('show');
    closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

    copyBtn.addEventListener('click', async () => {
      if (!linkInput.value) return;
      try {
        await navigator.clipboard.writeText(linkInput.value);
        toast.success('UPI link copied.');
      } catch (err) {
        linkInput.select();
        toast.info('Select and copy the link manually.');
      }
    });

    markPaidBtn.addEventListener('click', async () => {
      if (!active) return;
      if (!confirm(`Mark ₹${active.amount.toFixed(2)} to ${active.name} as paid?`)) return;
      try {
        await api.post('/groups/settle-expense', { withUser: active.userId, amount: active.amount });
        toast.success('Marked as paid.');
        closeModal();
        window.location.reload();
      } catch (err) {
        toast.error(err.message || 'Could not mark this as paid.');
      }
    });
  }

  function wireInviteQr(groupId) {
    const { api, toast } = window.AISplitwise;
    const openBtn = document.getElementById('inviteQrBtn');
    const modal = document.getElementById('qrModal');
    const closeBtn = document.getElementById('qrModalClose');
    const canvasWrap = document.getElementById('qrCanvasWrap');
    const linkInput = document.getElementById('inviteLinkInput');
    const copyBtn = document.getElementById('copyInviteBtn');
    const nameEl = document.getElementById('qrModalGroupName');
    if (!openBtn || !modal || !groupId) return;

    let loaded = false;

    openBtn.addEventListener('click', async () => {
      modal.classList.add('show');
      if (loaded) return; // don't re-fetch/re-render on every open

      try {
        const { joinUrl } = await api.get(`/groups/${groupId}/invite`);
        linkInput.value = joinUrl;

        canvasWrap.innerHTML = '';
        if (window.QRCode) {
          // eslint-disable-next-line no-new
          new QRCode(canvasWrap, { text: joinUrl, width: 200, height: 200 });
        } else {
          canvasWrap.innerHTML = '<span class="muted" style="font-size:.8rem; padding:16px;">QR library failed to load — use the link below instead.</span>';
        }
        loaded = true;
      } catch (err) {
        canvasWrap.innerHTML = '<span class="muted" style="font-size:.8rem; padding:16px;">Could not generate an invite link.</span>';
        toast.error(err.message || 'Could not generate an invite link.');
      }
    });

    const closeModal = () => modal.classList.remove('show');
    closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

    copyBtn.addEventListener('click', async () => {
      if (!linkInput.value) return;
      try {
        await navigator.clipboard.writeText(linkInput.value);
        toast.success('Invite link copied.');
      } catch (err) {
        linkInput.select();
        toast.info('Select and copy the link manually.');
      }
    });
  }

  function clearGroupSkeletons() {
    const titleEl = document.querySelector('h1');
    if (titleEl) titleEl.textContent = 'Group';
    const countEl = document.getElementById('expenseCount');
    const totalEl = document.getElementById('expenseTotal');
    if (countEl) { countEl.classList.remove('skeleton'); countEl.textContent = '—'; }
    if (totalEl) { totalEl.classList.remove('skeleton'); totalEl.textContent = '—'; }
    const expenseBody = document.querySelector('[data-list="group-expenses"]');
    if (expenseBody) expenseBody.innerHTML = '<tr><td colspan="2" class="muted">Couldn\'t load expenses. Try refreshing.</td></tr>';
    const balanceBox = document.querySelector('[data-list="group-balances"]');
    if (balanceBox) balanceBox.innerHTML = '<p class="mb-0 muted">Couldn\'t load balances.</p>';
    const settlementBox = document.querySelector('[data-list="settlement-plan"]');
    if (settlementBox) settlementBox.innerHTML = '<p class="mb-0 muted">Couldn\'t load settlement suggestions.</p>';
    const membersBox = document.querySelector('[data-list="group-members"]');
    if (membersBox) membersBox.innerHTML = '<span class="muted">Couldn\'t load members.</span>';
  }

  function renderGroup(group) {
    const { utils } = window.AISplitwise;
    if (!group) return;

    const titleEl = document.querySelector('h1');
    if (titleEl && group.name) titleEl.textContent = group.name;

    const expenseBody = document.querySelector('[data-list="group-expenses"]');
    if (expenseBody && Array.isArray(group.expenses)) {
      expenseBody.innerHTML = group.expenses.map((exp) => `
        <tr>
          <td><a href="edit-expense.html?id=${exp.id}"><strong>${safeEscapeHtml(exp.description)}</strong></a><br>
            <span class="muted" style="font-size:.78rem;">Paid by ${safeEscapeHtml(exp.paidBy)} &middot; split ${exp.splitCount} ways</span></td>
          <td class="amount" style="text-align:right;">${utils.formatCurrency(exp.amount)}</td>
        </tr>
      `).join('');
    }

    // Keep the "N EXPENSES / TOTAL ₹..." summary in sync with the actual expense list
    // instead of the static demo numbers baked into the HTML.
    const countEl = document.getElementById('expenseCount');
    const totalEl = document.getElementById('expenseTotal');
    if (Array.isArray(group.expenses)) {
      const count = group.expenses.length;
      const total = group.expenses.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0);
      if (countEl) { countEl.textContent = `${count} EXPENSE${count === 1 ? '' : 'S'}`; countEl.classList.remove('skeleton'); }
      if (totalEl) { totalEl.textContent = `TOTAL ${utils.formatCurrency(total, group.currency)}`; totalEl.classList.remove('skeleton'); }
    }

    // Show the members actually added to this group instead of the demo badge list.
    const membersBox = document.querySelector('[data-list="group-members"]');
    if (membersBox && Array.isArray(group.members)) {
      membersBox.innerHTML = group.members.map((m) => `<span class="badge">${safeEscapeHtml(m.name)}</span>`).join('');
    }

    const balanceBox = document.querySelector('[data-list="group-balances"]');
    if (balanceBox && Array.isArray(group.balances)) {
      balanceBox.innerHTML = group.balances.map((b, i, arr) => `
        <div class="flex between center">
          <div class="flex gap-12 center"><span class="avatar" style="background:var(--forest); color:#fff;">${safeEscapeHtml(utils.getInitials(b.name))}</span><span>${safeEscapeHtml(b.name)}</span></div>
          <div class="flex gap-12 center">
            <span class="amount ${b.netAmount >= 0 ? 'amount-owed' : 'amount-owe'}">
              ${b.netAmount === 0 ? 'settled up' : (b.netAmount > 0 ? `owes you ${utils.formatCurrency(b.netAmount)}` : `you owe ${utils.formatCurrency(Math.abs(b.netAmount))}`)}
            </span>
            ${b.netAmount < 0 ? `<button type="button" class="btn btn-ghost btn-sm pay-upi-btn" data-user-id="${b.userId}" data-name="${safeEscapeHtml(b.name)}" data-amount="${Math.abs(b.netAmount)}" data-upi-id="${b.upiId || ''}">Pay via UPI</button>` : ''}
          </div>
        </div>
        ${i < arr.length - 1 ? '<hr class="divider-dash">' : ''}
      `).join('');
    }

    // The deterministic, instantly-available settlement plan (from
    // utils/helpers.simplifyDebts on the server) — this is separate from
    // the "AI analyze" card's own settlement list: this one needs no
    // button click and burns no Gemini quota, since it's plain math over
    // data the page already fetched.
    const settlementBox = document.querySelector('[data-list="settlement-plan"]');
    if (settlementBox && Array.isArray(group.settlementPlan)) {
      if (!group.settlementPlan.length) {
        settlementBox.innerHTML = '<p class="mb-0 muted">Everyone is already settled up &mdash; no payments needed.</p>';
      } else {
        settlementBox.innerHTML = group.settlementPlan.map((t, i, arr) => `
          <div class="flex between center">
            <span>${safeEscapeHtml(t.fromName)} <span class="muted">&rarr;</span> ${safeEscapeHtml(t.toName)}</span>
            <span class="amount amount-owe">${utils.formatCurrency(t.amount)}</span>
          </div>
          ${i < arr.length - 1 ? '<hr class="divider-dash">' : ''}
        `).join('');
      }
    }
  }
})();