/**
 * groups/settleExpense.js
 * Reusable "settle up" action. Attach data-settle-with="<userId>" and
 * data-settle-amount="<amount>" to any button/link to trigger a single
 * settlement between the current user and that person.
 *   <button data-settle-with="u_123" data-settle-amount="520">Settle up</button>
 */
(function () {
  document.addEventListener('DOMContentLoaded', () => {
    const { auth, api, toast, loader, utils } = window.AISplitwise;

    document.querySelectorAll('[data-settle-with]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const withUser = btn.getAttribute('data-settle-with');
        const amount = parseFloat(btn.getAttribute('data-settle-amount') || '0');
        const label = amount ? utils.formatCurrency(amount) : 'this balance';

        if (!confirm(`Mark ${label} as settled?`)) return;

        loader.show('Settling up…');
        try {
          await api.post('/groups/settle-expense', { withUser, amount });
          toast.success('Marked as settled.');
          btn.closest('tr, .card, .flex')?.classList.add('aisw-settled');
          window.location.reload();
        } catch (err) {
          toast.error(err.message || 'Could not settle up right now.');
        } finally {
          loader.hide();
        }
      });
    });
  });
})();
