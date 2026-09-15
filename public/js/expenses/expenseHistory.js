/**
 * expenses/expenseHistory.js — wires up views/expense-history.html
 * Wires the filter bar (group, category, date range, search) to the
 * expenses table, re-fetching from the API whenever a filter changes.
 */
(function () {
  // Defensive fallback: if an older cached copy of common/utils.js (without
  // escapeHtml) is being served, don't crash — fall back to an inline
  // implementation so search results still render safely.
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

    const filterCard = document.querySelector('.card .flex.gap-12');
    if (!filterCard) return;

    const [groupSelect, categorySelect, fromInput, toInput, searchInput] = filterCard.querySelectorAll('select, input');
    const tableBody = document.querySelector('table tbody') || document.querySelector('table');

    await populateGroupOptions(groupSelect);
    wireNaturalLanguageSearch(tableBody);

    const runFilter = utils.debounce(load, 350);
    [groupSelect, categorySelect, fromInput, toInput].forEach((el) => el && el.addEventListener('change', load));
    if (searchInput) searchInput.addEventListener('input', runFilter);

    load(); // show real data immediately instead of the static demo rows

    async function load() {
      const params = new URLSearchParams();
      if (groupSelect && groupSelect.value === 'personal') {
        params.set('personal', 'true');
      } else if (groupSelect && groupSelect.value && groupSelect.value !== 'all') {
        params.set('group', groupSelect.value);
      }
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
      const esc = safeEscapeHtml;
      tableBody.innerHTML = expenses.map((exp) => `
        <tr>
          <td class="mono">${utils.formatDate(exp.date, { day: '2-digit', month: 'short' })}</td>
          <td>${esc(exp.description)}</td>
          <td>${esc(exp.groupName)}</td>
          <td>${esc(exp.paidBy)}</td>
          <td class="amount" style="text-align:right;">${utils.formatCurrency(exp.amount, exp.currency)}</td>
        </tr>
      `).join('') || '<tr><td colspan="5" class="empty">No expenses match these filters.</td></tr>';
    }

    // ---- Natural Language Expense Search ----
    function wireNaturalLanguageSearch() {
      const input = document.getElementById('nlSearchInput');
      const askBtn = document.getElementById('nlSearchBtn');
      const clearBtn = document.getElementById('nlSearchClearBtn');
      const interpreted = document.getElementById('nlSearchInterpreted');
      if (!input || !askBtn) return;

      async function runNlSearch() {
        const q = input.value.trim();
        if (!q) { toast.error('Type a question first, e.g. "travel expenses over 1000".'); return; }

        askBtn.disabled = true;
        askBtn.textContent = '✨ Thinking…';
        try {
          const data = await api.get('/expenses/search?q=' + encodeURIComponent(q));
          render(data.results || []);
          if (interpreted) {
            const bits = [];
            const f = data.interpretedAs || {};
            if (f.category) bits.push(`category: ${f.category}`);
            if (f.minAmount != null) bits.push(`min ₹${f.minAmount}`);
            if (f.maxAmount != null) bits.push(`max ₹${f.maxAmount}`);
            if (f.personName) bits.push(`paid by: ${f.personName}`);
            if (f.from) bits.push(`from: ${new Date(f.from).toLocaleDateString('en-IN')}`);
            if (f.to) bits.push(`to: ${new Date(f.to).toLocaleDateString('en-IN')}`);
            if (f.keyword) bits.push(`keyword: "${f.keyword}"`);
            interpreted.textContent = bits.length
              ? `Understood as — ${bits.join(', ')} · ${(data.results || []).length} match(es)`
              : `${(data.results || []).length} match(es) found.`;
            interpreted.style.display = 'block';
          }
          if (clearBtn) clearBtn.style.display = 'inline-flex';
        } catch (err) {
          toast.error(err.message || 'Could not run that search.');
        } finally {
          askBtn.disabled = false;
          askBtn.textContent = '✨ Ask AI';
        }
      }

      askBtn.addEventListener('click', runNlSearch);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runNlSearch(); } });

      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          input.value = '';
          if (interpreted) interpreted.style.display = 'none';
          clearBtn.style.display = 'none';
          load();
        });
      }
    }
  });

  /** Replaces the placeholder <option>s with real groups from the API. */
  async function populateGroupOptions(selectEl) {
    if (!selectEl) return;
    const { api } = window.AISplitwise;
    try {
      const groups = await api.get('/groups');
      const options = ['<option value="all">All groups</option>', '<option value="personal">Personal</option>']
        .concat((groups || []).map((g) => `<option value="${g.id}">${g.name}</option>`));
      selectEl.innerHTML = options.join('');
    } catch (err) {
      /* leave the static demo options in place if the API call fails */
    }
  }
})();