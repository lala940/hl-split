/**
 * auth/forgotPassword.js — wires up views/forgot-password.html
 * Expects: a <form> inside .auth-card with a single #email input.
 */
(function () {
  document.addEventListener('DOMContentLoaded', () => {
    const { api, toast, loader, utils } = window.AISplitwise;

    const form = document.querySelector('.auth-card form');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = (document.getElementById('email') || {}).value?.trim() || '';

      if (!email || !utils.validateEmail(email)) {
        toast.error('Enter a valid email address.');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      loader.show('Sending reset link…');

      try {
        await api.post('/auth/forgot-password', { email });
        toast.success('If that email exists, a reset link is on its way.');
        form.reset();
      } catch (err) {
        // Avoid confirming/denying whether the email exists.
        toast.info('If that email exists, a reset link is on its way.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  });
})();
