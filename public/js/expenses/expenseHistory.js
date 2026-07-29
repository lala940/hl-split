/**
 * expenses/expenseHistory.js — wires up views/expense-history.html
 * Wires the filter bar (group, category, date range, search) to the
 * expenses table, re-fetching from the API whenever a filter changes.
 */
(function () {
  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, api, toast, utils } = window.AISplitwise;
    auth.requireAuth();

    const filterCard = document.querySelector('.card .flex.gap-12');
    if (!filterCard) return;

    const [groupSelect, categorySelect, fromInput, toInput, searchInput] = filterCard.querySelectorAll('select, input');
    const tableBody = document.querySelector('table tbody') || document.querySelector('table');

    await populateGroupOptions(groupSelect);

    const runFilter = utils.debounce(load, 350);
    [groupSelect, categorySelect, fromInput, toInput].forEach((el) => el && el.addEventListener('change', load));
    if (searchInput) searchInput.addEventListener('input', runFilter);

    load(); // show real data immediately instead of the static demo rows

    async function load() {
      const params = new URLSearchParams();
      if (groupSelect && groupSelect.value && groupSelect.value !== 'all') params.set('group', groupSelect.value);
      if (categorySelect && categorySelect.value && !/all categories/i.test(categorySelect.value)) params.set('category', categorySelect.value);
      if (fromInput && fromInput.value) params.set('from', fromInput.value);
      if (toInput && toInput.value) params.set('to', toInput.value);
      if (searchInput && searchInput.value.trim()) params.set('q', searchInput.value.trim());

      try {
        const expenses = await api.get('/expenses?' + params.toString());
        render(expenses);
      } catch (err) {
        toast.error('Could not load expenses: ' + err.message);
      }
    }

    function render(expenses) {
      if (!tableBody || !Array.isArray(expenses)) return;
      tableBody.innerHTML = expenses.map((exp) => `
        <tr>
          <td class="mono">${utils.formatDate(exp.date, { day: '2-digit', month: 'short' })}</td>
          <td>${exp.description}</td>
          <td>${exp.groupName}</td>
          <td>${exp.paidBy}</td>
          <td class="amount" style="text-align:right;">${utils.formatCurrency(exp.amount)}</td>
        </tr>
      `).join('') || '<tr><td colspan="5" class="empty">No expenses match these filters.</td></tr>';
    }
  });

  /** Replaces the placeholder <option>s with real groups from the API. */
  async function populateGroupOptions(selectEl) {
    if (!selectEl) return;
    const { api } = window.AISplitwise;
    try {
      const groups = await api.get('/groups');
      const options = ['<option value="all">All groups</option>']
        .concat((groups || []).map((g) => `<option value="${g.id}">${g.name}</option>`));
      selectEl.innerHTML = options.join('');
    } catch (err) {
      /* leave the static demo options in place if the API call fails */
    }
  }
})();
