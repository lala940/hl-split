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

    const twoFactorForm = document.getElementById('twoFactorForm');
    const backToLoginBtn = document.getElementById('backToLoginBtn');
    let pendingUserId = null;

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

        if (res.requiresTwoFactor) {
          pendingUserId = res.userId;
          form.style.display = 'none';
          if (twoFactorForm) twoFactorForm.style.display = 'block';
          toast.info('Enter the verification code we emailed you.');
          return;
        }

        auth.saveSession(res.token, res.user);
        toast.success('Welcome back!');
        window.location.href = redirectAfterAuth();
      } catch (err) {
        toast.error(err.message || 'Could not log in. Please try again.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    if (twoFactorForm) {
      twoFactorForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const otp = (document.getElementById('twoFactorCode') || {}).value?.trim() || '';
        if (!otp) {
          toast.error('Enter the code we emailed you.');
          return;
        }

        const submitBtn = twoFactorForm.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;
        loader.show('Verifying…');

        try {
          const res = await api.post('/auth/verify-2fa', { userId: pendingUserId, otp });
          auth.saveSession(res.token, res.user);
          toast.success('Welcome back!');
          window.location.href = redirectAfterAuth();
        } catch (err) {
          toast.error(err.message || 'That code is incorrect or has expired.');
        } finally {
          loader.hide();
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }

    if (backToLoginBtn) {
      backToLoginBtn.addEventListener('click', () => {
        pendingUserId = null;
        twoFactorForm.style.display = 'none';
        form.style.display = 'block';
      });
    }
  });
})();