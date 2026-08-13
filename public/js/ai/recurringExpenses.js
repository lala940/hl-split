/**
 * ai/recurringExpenses.js — wires up views/recurring-expenses.html
 * Lists every recurring template across the user's groups and lets them
 * pause/resume or delete one. Creating a new one happens from
 * add-expense.html (the "Repeat this expense automatically" checkbox) —
 * this page is purely for managing what already exists.
 */
(function () {
  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, api, toast, loader, utils } = window.AISplitwise;
    auth.requireAuth();

    await loadAndRender();

    async function loadAndRender() {
      const listEl = document.getElementById('recurringList');
      const emptyEl = document.getElementById('recurringEmptyState');
      try {
        const items = await api.get('/recurring-expenses');
        if (!Array.isArray(items) || !items.length) {
          if (listEl) listEl.style.display = 'none';
          if (emptyEl) emptyEl.style.display = 'grid';
          return;
        }
        if (emptyEl) emptyEl.style.display = 'none';
        if (listEl) {
          listEl.style.display = 'grid';
          listEl.innerHTML = items.map(cardHtml).join('');
          wireCardActions(listEl);
        }
      } catch (err) {
        toast.error('Could not load recurring expenses: ' + err.message);
        if (listEl) listEl.innerHTML = '<p class="muted">Couldn\'t load recurring expenses. Try refreshing.</p>';
      }
    }

    function cardHtml(item) {
      const nextRun = item.nextRunAt ? utils.formatDate(item.nextRunAt) : '—';
      const endLine = item.endDate ? `Ends ${utils.formatDate(item.endDate)}` : 'Repeats indefinitely';
      const statusBadge = item.active
        ? `<span class="badge" style="background:rgba(27,67,50,.12); color:var(--forest);">Active</span>`
        : `<span class="badge" style="background:rgba(120,120,120,.15); color:var(--ink-soft);">Paused</span>`;

      return `
        <div class="card" data-recurring-id="${item.id}">
          <div class="flex between center">
            <h3 class="mb-0">${escapeHtml(item.description)}</h3>
            ${statusBadge}
          </div>
          <p class="mt-8 mb-0 amount">${utils.formatCurrency(item.amount, item.currency)}</p>
          <p class="muted mt-8" style="font-size:.82rem;">
            ${escapeHtml(item.groupName)} &middot; ${escapeHtml(item.category)} &middot; ${capitalize(item.frequency)}
          </p>
          <hr class="divider-dash">
          <p class="mb-0" style="font-size:.82rem;">Next: <strong>${nextRun}</strong></p>
          <p class="muted mb-0" style="font-size:.78rem;">${endLine} &middot; ${item.generatedCount || 0} created so far</p>
          <div class="flex gap-8 mt-16">
            <button type="button" class="btn btn-ghost btn-sm" data-action="toggle">${item.active ? 'Pause' : 'Resume'}</button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="delete" style="color:var(--rust);">Delete</button>
          </div>
        </div>`;
    }

    function wireCardActions(listEl) {
      listEl.querySelectorAll('[data-recurring-id]').forEach((card) => {
        const id = card.getAttribute('data-recurring-id');

        const toggleBtn = card.querySelector('[data-action="toggle"]');
        if (toggleBtn) {
          toggleBtn.addEventListener('click', async () => {
            const wasActive = toggleBtn.textContent.trim() === 'Pause';
            toggleBtn.disabled = true;
            try {
              await api.patch(`/recurring-expenses/${id}`, { active: !wasActive });
              toast.success(wasActive ? 'Paused.' : 'Resumed.');
              await loadAndRender();
            } catch (err) {
              toast.error(err.message || 'Could not update this.');
              toggleBtn.disabled = false;
            }
          });
        }

        const deleteBtn = card.querySelector('[data-action="delete"]');
        if (deleteBtn) {
          deleteBtn.addEventListener('click', async () => {
            if (!confirm('Delete this recurring expense? Past expenses it already created stay in your history — only future ones stop.')) return;
            deleteBtn.disabled = true;
            loader.show('Deleting…');
            try {
              await api.del(`/recurring-expenses/${id}`);
              toast.success('Deleted.');
              await loadAndRender();
            } catch (err) {
              toast.error(err.message || 'Could not delete this.');
              deleteBtn.disabled = false;
            } finally {
              loader.hide();
            }
          });
        }
      });
    }
  });

  function capitalize(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }
})();