/**
 * groups/joinGroup.js — wires up views/join-group.html
 * Reached by scanning a group's QR code (or opening its invite link).
 * If the visitor isn't logged in, the code is stashed in sessionStorage
 * and they're sent to log in/register first — auth/login.js and
 * auth/register.js check for it and bring them straight back here.
 */
(function () {
  const PENDING_KEY = 'aisw_pending_join_code';

  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, api, utils } = window.AISplitwise;

    const titleEl = document.getElementById('joinTitle');
    const subtitleEl = document.getElementById('joinSubtitle');
    const spinnerEl = document.getElementById('joinSpinner');
    const actionsEl = document.getElementById('joinActions');
    const confirmBtn = document.getElementById('joinConfirmBtn');

    const code = utils.getQueryParam('code');
    if (!code) {
      showError('This invite link is missing its code.', 'Ask your friend to resend the QR code or link.');
      return;
    }

    if (!auth.isLoggedIn()) {
      sessionStorage.setItem(PENDING_KEY, code);
      window.location.href = 'login.html';
      return;
    }

    try {
      const preview = await api.get(`/groups/invite/${code}`);
      titleEl.textContent = `Join "${preview.name}"?`;
      subtitleEl.textContent = `${preview.memberCount} member${preview.memberCount === 1 ? '' : 's'} already in this group.`;
      spinnerEl.style.display = 'none';
      actionsEl.style.display = 'flex';
    } catch (err) {
      showError('This invite link is invalid or has expired.', err.message || '');
      return;
    }

    confirmBtn.addEventListener('click', async () => {
      const { toast, loader } = window.AISplitwise;
      confirmBtn.disabled = true;
      loader.show('Joining group…');
      try {
        const result = await api.post('/groups/join', { code });
        sessionStorage.removeItem(PENDING_KEY);
        toast.success(result.alreadyMember ? "You're already in this group." : `You've joined "${result.name}".`);
        window.location.href = `group-details.html?id=${result.id}`;
      } catch (err) {
        toast.error(err.message || 'Could not join this group.');
        confirmBtn.disabled = false;
      } finally {
        loader.hide();
      }
    });

    function showError(title, subtitle) {
      titleEl.textContent = title;
      subtitleEl.textContent = subtitle;
      spinnerEl.style.display = 'none';
    }
  });
})();
