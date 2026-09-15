/**
 * expenses/editExpense.js — wires up views/edit-expense.html
 * Reads ?id= to load the existing expense, then saves changes on submit.
 * Deleting is handled here too (see expenses/deleteExpense.js for the
 * shared confirm-and-delete helper used elsewhere).
 */
(function () {
  let currentMembers = [];
  let refreshSplitRows = null;

  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, api, toast, loader, utils, splitEditor } = window.AISplitwise;
    auth.requireAuth();

    const expenseId = utils.getQueryParam('id');
    const form = document.querySelector('.receipt-card form');
    const groupSelect = document.getElementById('group');
    const paidbySelect = document.getElementById('paidby');

    // Populate the group dropdown with real groups BEFORE filling in the
    // expense, so setting the select's value below actually matches an option.
    await populateGroupOptions(groupSelect);

    refreshSplitRows = splitEditor.wire({
      radioContainer: document.getElementById('splitTypeRadios'),
      rowsContainer: document.getElementById('splitInputsContainer'),
      hintEl: document.getElementById('splitHint'),
      getMembers: () => currentMembers,
    });

    groupSelect.addEventListener('change', async () => {
      currentMembers = await populatePaidByOptions(groupSelect, paidbySelect);
      if (refreshSplitRows) refreshSplitRows();
    });

    let loadedExpense = null;
    if (expenseId) {
      try {
        loadedExpense = await api.get(`/expenses/${expenseId}`);
        await fill(loadedExpense, groupSelect, paidbySelect);
        applyPersonalMode(!!loadedExpense.isPersonal);
      } catch (err) {
        toast.error('Could not load this expense: ' + err.message);
      }
    } else {
      currentMembers = await populatePaidByOptions(groupSelect, paidbySelect);
    }

    // Now that members + the expense's own splitType/splits are known,
    // render the right rows with the expense's existing values prefilled.
    if (loadedExpense && loadedExpense.splitType && loadedExpense.splitType !== 'equally') {
      const radio = document.querySelector(`input[name="split"][value="${loadedExpense.splitType}"]`);
      if (radio) radio.checked = true;
      const existingValues = {};
      // Amounts (not percentages/shares) are what's actually stored, so we
      // can only faithfully prefill "by amount" edits. For percentage/shares
      // splits we still select the right type but leave values blank —
      // showing invented percentages/shares back-computed from an amount
      // would look precise while actually being a guess.
      if (loadedExpense.splitType === 'by amount' && Array.isArray(loadedExpense.splits)) {
        loadedExpense.splits.forEach((s) => { existingValues[s.userId] = s.amount; });
      }
      splitEditor.renderRows(document.getElementById('splitInputsContainer'), currentMembers, loadedExpense.splitType, existingValues);
      if (document.getElementById('splitHint')) {
        document.getElementById('splitHint').textContent = splitEditor.HINTS[loadedExpense.splitType] || '';
      }
    } else if (refreshSplitRows) {
      refreshSplitRows();
    }

    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = collect(form);
      const isPersonal = !!(loadedExpense && loadedExpense.isPersonal);

      if (payload.amount != null && Number(payload.amount) <= 0) {
        toast.error('Amount must be greater than zero.');
        return;
      }

      if (isPersonal) {
        delete payload.groupId;
        delete payload.paidBy;
        delete payload.splitType;
        delete payload.splits;
      } else {
        if (!utils.isValidObjectId(payload.groupId)) {
          toast.error('Pick a group for this expense.');
          return;
        }

        const splitError = splitEditor.validate(payload.splitType, payload.splits || [], payload.amount);
        if (splitError) {
          toast.error(splitError);
          return;
        }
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

  /** Hides the group/paid-by/split fields when editing a personal expense. */
  function applyPersonalMode(isPersonal) {
    const groupField = document.getElementById('groupField');
    const paidbyField = document.getElementById('paidbyField');
    const splitField = document.getElementById('splitField');
    const note = document.getElementById('personalNote');
    if (groupField) groupField.style.display = isPersonal ? 'none' : '';
    if (paidbyField) paidbyField.style.display = isPersonal ? 'none' : '';
    if (splitField) splitField.style.display = isPersonal ? 'none' : '';
    if (note) note.style.display = isPersonal ? 'block' : 'none';
  }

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
      /* leave whatever options are already there if the API call fails */
    }
  }

  /** Fills "Paid by" with only the members of the currently selected group. Returns [{id, name}]. */
  async function populatePaidByOptions(groupSelectEl, paidbySelectEl) {
    if (!paidbySelectEl) return [];
    const groupId = groupSelectEl ? groupSelectEl.value : '';
    if (!groupId) {
      paidbySelectEl.innerHTML = '<option value="">Select a group first</option>';
      return [];
    }
    const { api } = window.AISplitwise;
    try {
      const group = await api.get(`/groups/${groupId}`);
      const members = Array.isArray(group.members) ? group.members : [];
      if (!members.length) {
        paidbySelectEl.innerHTML = '<option value="">No members in this group</option>';
        return [];
      }
      paidbySelectEl.innerHTML = members.map((m) => `<option value="${m.id}">${m.name}</option>`).join('');
      return members;
    } catch (err) {
      paidbySelectEl.innerHTML = '<option value="">Could not load members</option>';
      return [];
    }
  }

  async function fill(expense, groupSelectEl, paidbySelectEl) {
    if (!expense) return;
    const set = (id, val) => { const el = document.getElementById(id); if (el && val != null) el.value = val; };
    set('desc', expense.description);
    set('amount', expense.amount);
    if (expense.date) set('date', new Date(expense.date).toISOString().slice(0, 10));
    set('group', expense.groupId);
    set('category', expense.category);

    // Members depend on the group, so load them now that the group field is set.
    currentMembers = await populatePaidByOptions(groupSelectEl, paidbySelectEl);
    if (expense.paidBy) set('paidby', expense.paidBy);
  }

  function collect(form) {
    const { utils, splitEditor } = window.AISplitwise;
    const byId = (id) => (document.getElementById(id) || {}).value;
    const radioContainer = document.getElementById('splitTypeRadios');
    const rowsContainer = document.getElementById('splitInputsContainer');
    const paidBy = byId('paidby');
    const splitType = splitEditor.getSelectedType(radioContainer);

    return {
      description: (byId('desc') || '').trim(),
      amount: byId('amount'),
      date: byId('date'),
      groupId: byId('group'),
      category: byId('category'),
      paidBy: utils.isValidObjectId(paidBy) ? paidBy : undefined,
      splitType,
      splits: splitType === 'equally' ? undefined : splitEditor.getSplitInputs(rowsContainer),
    };
  }
})();