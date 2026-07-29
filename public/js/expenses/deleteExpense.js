/**
 * expenses/deleteExpense.js
 * Reusable delete action for any list/table row. Attach
 * data-delete-expense="<expenseId>" to a button and this handles the
 * confirm dialog, API call, toast and row removal.
 *   <button data-delete-expense="exp_123">Delete</button>
 */
(function () {
  document.addEventListener('DOMContentLoaded', () => {
    const { api, toast, loader } = window.AISplitwise;

    document.querySelectorAll('[data-delete-expense]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-delete-expense');
        if (!confirm('Delete this expense? This cannot be undone.')) return;

        loader.show('Deleting…');
        try {
          await api.del(`/expenses/${id}`);
          toast.success('Expense deleted.');
          const row = btn.closest('tr, .card');
          if (row) row.remove();
        } catch (err) {
          toast.error(err.message || 'Could not delete this expense.');
        } finally {
          loader.hide();
        }
      });
    });
  });
})();
