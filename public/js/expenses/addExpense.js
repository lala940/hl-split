/**
 * expenses/addExpense.js — wires up views/add-expense.html
 * Also picks up a scanned receipt handed off via sessionStorage from
 * receipt-scanner.js (key: "aisw_scanned_expense"), so the AI scan flow
 * can pre-fill this form.
 */
(function () {
  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, api, toast, loader, utils } = window.AISplitwise;
    auth.requireAuth();

    prefillFromScan();

    const groupSelect = document.getElementById('group');
    const paidbySelect = document.getElementById('paidby');
    const hasGroups = await populateGroupOptions(groupSelect);
    if (!hasGroups) {
      toast.info('Create a group first, then come back to add an expense.', 5000);
    }
    await populatePaidByOptions(groupSelect, paidbySelect);
    groupSelect.addEventListener('change', () => populatePaidByOptions(groupSelect, paidbySelect));

    const form = document.querySelector('.receipt-card form');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = collect(form);

      if (!payload.description || !payload.amount) {
        toast.error('Add a description and an amount.');
        return;
      }
      if (Number(payload.amount) <= 0) {
        toast.error('Amount must be greater than zero.');
        return;
      }
      if (!utils.isValidObjectId(payload.groupId)) {
        toast.error('Pick a group for this expense.');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      loader.show('Saving expense…');

      try {
        await api.post('/expenses', payload);
        toast.success('Expense added.');
        window.location.href = 'expense-history.html';
      } catch (err) {
        toast.error(err.message || 'Could not save this expense.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  });

  /** Replaces the placeholder <option>s with real groups from the API. Returns true if any were found. */
  async function populateGroupOptions(selectEl) {
    if (!selectEl) return false;
    const { api, utils } = window.AISplitwise;
    try {
      const groups = await api.get('/groups');
      if (!Array.isArray(groups) || !groups.length) {
        selectEl.innerHTML = '<option value="">No groups yet</option>';
        return false;
      }
      selectEl.innerHTML = groups.map((g) => `<option value="${g.id}">${g.name}</option>`).join('');
      return true;
    } catch (err) {
      return false; // leave the static demo options in place if the API call fails
    }
  }

  /** Fills "Paid by" with only the members of the currently selected group. */
  async function populatePaidByOptions(groupSelectEl, paidbySelectEl) {
    if (!paidbySelectEl) return;
    const groupId = groupSelectEl ? groupSelectEl.value : '';
    if (!groupId) {
      paidbySelectEl.innerHTML = '<option value="">Select a group first</option>';
      return;
    }
    const { api } = window.AISplitwise;
    try {
      const group = await api.get(`/groups/${groupId}`);
      const members = Array.isArray(group.members) ? group.members : [];
      if (!members.length) {
        paidbySelectEl.innerHTML = '<option value="">No members in this group</option>';
        return;
      }
      paidbySelectEl.innerHTML = members.map((m) => `<option value="${m.id}">${m.name}</option>`).join('');
    } catch (err) {
      paidbySelectEl.innerHTML = '<option value="">Could not load members</option>';
    }
  }

  function collect(form) {
    const { utils } = window.AISplitwise;
    const byId = (id) => (document.getElementById(id) || {}).value;
    const splitEl = form.querySelector('input[name="split"]:checked');
    const paidBy = byId('paidby');

    return {
      description: (byId('desc') || '').trim(),
      amount: byId('amount'),
      date: byId('date'),
      groupId: byId('group'),
      category: byId('category'),
      // paidBy now always comes from a real group member's id (populated by
      // populatePaidByOptions), but keep the guard as a safety net.
      paidBy: utils.isValidObjectId(paidBy) ? paidBy : undefined,
      splitType: splitEl ? splitEl.parentElement.textContent.trim().toLowerCase() : 'equally',
    };
  }

  function prefillFromScan() {
    const raw = sessionStorage.getItem('aisw_scanned_expense');
    if (!raw) return;
    try {
      const scanned = JSON.parse(raw);
      const descEl = document.getElementById('desc');
      const amountEl = document.getElementById('amount');
      if (descEl && scanned.merchant) descEl.value = scanned.merchant;
      if (amountEl && scanned.total) amountEl.value = scanned.total;
    } catch (e) {
      /* ignore malformed session data */
    } finally {
      sessionStorage.removeItem('aisw_scanned_expense');
    }
  }
})();