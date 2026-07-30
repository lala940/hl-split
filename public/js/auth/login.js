/**
 * auth/login.js — wires up views/login.html
 * Expects: a <form> inside .auth-card, with #email and #password inputs.
 * Load order: common/utils.js, common/api.js, common/auth.js, common/toast.js,
 * common/loader.js, then this file.
 */
(function () {
  const PENDING_JOIN_KEY = 'aisw_pending_join_code';

  /** Sends the user back to finish joining a group if they arrived here via a QR/invite link. */
  function redirectAfterAuth() {
    const pendingCode = sessionStorage.getItem(PENDING_JOIN_KEY);
    return pendingCode ? `join-group.html?code=${pendingCode}` : 'dashboard.html';
  }

  document.addEventListener('DOMContentLoaded', () => {
    const { auth, api, toast, loader, utils } = window.AISplitwise;

    // Already logged in? skip straight to the dashboard (or back to the pending join).
    auth.redirectIfAuthed(redirectAfterAuth());

    const form = document.querySelector('.auth-card form');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = (document.getElementById('email') || {}).value?.trim() || '';
      const password = (document.getElementById('password') || {}).value || '';

      if (!email || !password) {
        toast.error('Enter your email and password.');
        return;
      }
      if (!utils.validateEmail(email)) {
        toast.error('Enter a valid email address.');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      loader.show('Logging in…');

      try {
        const res = await api.post('/auth/login', { email, password });
        auth.saveSession(res.token, res.user);
        try { sessionStorage.setItem('hlsplit_just_authed', '1'); } catch (e) { /* ignore */ }
        toast.success('Welcome back!');
        window.location.href = redirectAfterAuth();
      } catch (err) {
        toast.error(err.message || 'Could not log in. Please try again.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  });
})();
