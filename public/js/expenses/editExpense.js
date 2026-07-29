/**
 * expenses/editExpense.js — wires up views/edit-expense.html
 * Reads ?id= to load the existing expense, then saves changes on submit.
 * Deleting is handled here too (see expenses/deleteExpense.js for the
 * shared confirm-and-delete helper used elsewhere).
 */
(function () {
  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, api, toast, loader, utils } = window.AISplitwise;
    auth.requireAuth();

    const expenseId = utils.getQueryParam('id');
    const form = document.querySelector('.receipt-card form');

    // Populate the group dropdown with real groups BEFORE filling in the
    // expense, so setting the select's value below actually matches an option.
    await populateGroupOptions(document.getElementById('group'));

    if (expenseId) {
      try {
        const expense = await api.get(`/expenses/${expenseId}`);
        fill(expense);
      } catch (err) {
        toast.error('Could not load this expense: ' + err.message);
      }
    }

    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = collect(form);

      if (!utils.isValidObjectId(payload.groupId)) {
        toast.error('Pick a group for this expense.');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      loader.show('Saving changes…');

      try {
        await api.put(`/expenses/${expenseId}`, payload);
        toast.success('Expense updated.');
        window.location.href = 'expense-history.html';
      } catch (err) {
        toast.error(err.message || 'Could not save your changes.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    const deleteBtn = Array.from(document.querySelectorAll('button')).find(b => /delete expense/i.test(b.textContent));
    if (deleteBtn) {
      deleteBtn.addEventListener('click', async () => {
        if (!confirm('Delete this expense? This cannot be undone.')) return;
        loader.show('Deleting…');
        try {
          await api.del(`/expenses/${expenseId}`);
          toast.success('Expense deleted.');
          window.location.href = 'expense-history.html';
        } catch (err) {
          toast.error(err.message || 'Could not delete this expense.');
        } finally {
          loader.hide();
        }
      });
    }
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

  function fill(expense) {
    if (!expense) return;
    const set = (id, val) => { const el = document.getElementById(id); if (el && val != null) el.value = val; };
    set('desc', expense.description);
    set('amount', expense.amount);
    if (expense.date) set('date', new Date(expense.date).toISOString().slice(0, 10));
    set('group', expense.groupId);
    set('category', expense.category);
    // Not setting 'paidby' here — the dropdown isn't wired to real member
    // ids yet, so we leave it on its default rather than show a mismatch.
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
      paidBy: utils.isValidObjectId(paidBy) ? paidBy : undefined,
      splitType: splitEl ? splitEl.parentElement.textContent.trim().toLowerCase() : 'equally',
    };
  }
})();
