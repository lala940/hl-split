/**
 * income/addIncome.js — wires up views/add-income.html
 * Lets the user log an income entry (title, category, quantity, price,
 * date & time), shows a live quantity × price total, and lists past
 * entries with a delete button.
 */
(function () {
  document.addEventListener('DOMContentLoaded', () => {
    const { auth, api, toast, loader, utils } = window.AISplitwise;
    auth.requireAuth();

    const form = document.getElementById('incomeForm');
    const titleEl = document.getElementById('incomeTitle');
    const categoryEl = document.getElementById('incomeCategory');
    const qtyEl = document.getElementById('incomeQty');
    const priceEl = document.getElementById('incomePrice');
    const dateTimeEl = document.getElementById('incomeDateTime');
    const totalEl = document.getElementById('incomeTotal');
    const listEl = document.getElementById('incomeList');
    const emptyEl = document.getElementById('incomeEmpty');
    const monthTotalEl = document.getElementById('incomeMonthTotal');
    const allTotalEl = document.getElementById('incomeAllTotal');

    /** "YYYY-MM-DDTHH:mm" in the user's LOCAL time, as <input type=datetime-local> expects. */
    function nowLocalValue() {
      const d = new Date();
      d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
      return d.toISOString().slice(0, 16);
    }

    function formatDateTime(value) {
      const d = new Date(value);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: true,
      });
    }

    function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

    function updateTotal() {
      const qty = parseFloat(qtyEl.value);
      const price = parseFloat(priceEl.value);
      const total = (isFinite(qty) && isFinite(price)) ? round2(qty * price) : 0;
      totalEl.textContent = utils.formatCurrency(total);
    }

    function resetForm() {
      form.reset();
      qtyEl.value = 1;
      dateTimeEl.value = nowLocalValue();
      updateTotal();
    }

    function rowHtml(item) {
      return `
        <div class="card" data-income-id="${item.id}">
          <div class="flex between center">
            <h3 class="mb-0">${utils.escapeHtml(item.title)}</h3>
            <span class="badge" style="background:rgba(27,67,50,.12); color:var(--forest);">${utils.escapeHtml(item.category)}</span>
          </div>
          <p class="mt-8 mb-0 amount" style="color:var(--forest);">+ ${utils.formatCurrency(item.total)}</p>
          <p class="muted mt-8 mb-0" style="font-size:.82rem;">
            ${item.quantity} &times; ${utils.formatCurrency(item.price)} &middot; ${formatDateTime(item.receivedAt)}
          </p>
          <div class="flex gap-8 mt-16">
            <button type="button" class="btn btn-ghost btn-sm" data-action="delete" style="color:var(--rust);">Delete</button>
          </div>
        </div>`;
    }

    async function loadIncomes() {
      try {
        const data = await api.get('/incomes');
        const items = (data && data.incomes) || [];
        const summary = (data && data.summary) || { totalAll: 0, totalThisMonth: 0 };

        monthTotalEl.textContent = utils.formatCurrency(summary.totalThisMonth);
        allTotalEl.textContent = utils.formatCurrency(summary.totalAll);

        if (!items.length) {
          listEl.innerHTML = '';
          emptyEl.style.display = 'block';
          return;
        }
        emptyEl.style.display = 'none';
        listEl.innerHTML = items.map(rowHtml).join('');

        listEl.querySelectorAll('[data-income-id]').forEach((card) => {
          const id = card.getAttribute('data-income-id');
          const delBtn = card.querySelector('[data-action="delete"]');
          delBtn.addEventListener('click', async () => {
            if (!confirm('Delete this income entry?')) return;
            delBtn.disabled = true;
            loader.show('Deleting…');
            try {
              await api.del('/incomes/' + id);
              toast.success('Income deleted.');
              await loadIncomes();
            } catch (err) {
              toast.error(err.message || 'Could not delete this entry.');
              delBtn.disabled = false;
            } finally {
              loader.hide();
            }
          });
        });
      } catch (err) {
        toast.error('Could not load income: ' + err.message);
        listEl.innerHTML = '<p class="muted">Couldn\'t load your income entries. Try refreshing.</p>';
      }
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const title = titleEl.value.trim();
      const qty = parseFloat(qtyEl.value);
      const price = parseFloat(priceEl.value);

      if (!title) return toast.error('Please enter a title.');
      if (!isFinite(qty) || qty <= 0) return toast.error('Quantity must be greater than zero.');
      if (!isFinite(price) || price < 0) return toast.error('Please enter a valid price.');
      if (!dateTimeEl.value) return toast.error('Please choose a date and time.');

      const submitBtn = form.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      loader.show('Saving income…');
      try {
        await api.post('/incomes', {
          title,
          category: categoryEl.value,
          quantity: qty,
          price,
          // datetime-local has no timezone — converting here keeps the user's real time.
          receivedAt: new Date(dateTimeEl.value).toISOString(),
        });
        toast.success('Income added.');
        resetForm();
        await loadIncomes();
      } catch (err) {
        toast.error(err.message || 'Could not save income.');
      } finally {
        loader.hide();
        submitBtn.disabled = false;
      }
    });

    qtyEl.addEventListener('input', updateTotal);
    priceEl.addEventListener('input', updateTotal);

    resetForm();
    loadIncomes();
  });
})();