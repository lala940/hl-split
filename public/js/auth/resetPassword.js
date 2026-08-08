/**
 * auth/resetPassword.js — wires up views/reset-password.html
 * Supports two ways in, matching what the email actually offers:
 *   1. Clicking the emailed link -> ?token=... in the URL (used automatically)
 *   2. Typing the 6-digit code from the email into the OTP field
 * Either one, plus a new password, is sent to POST /api/auth/reset-password.
 */
(function () {
  document.addEventListener('DOMContentLoaded', () => {
    const { api, toast, loader, utils, auth } = window.AISplitwise;

    // If already logged in there's nothing to reset here.
    if (auth && typeof auth.isLoggedIn === 'function' && auth.isLoggedIn()) {
      window.location.href = 'dashboard.html';
      return;
    }

    const token = utils.getQueryParam ? utils.getQueryParam('token') : new URLSearchParams(window.location.search).get('token');
    const otpField = document.getElementById('otpField');
    const otpInput = document.getElementById('otp');
    const tokenHint = document.getElementById('tokenHint');
    const introEl = document.getElementById('resetIntro');

    if (token) {
      // Came in via the emailed link — the OTP field becomes optional/hidden context.
      if (tokenHint) tokenHint.style.display = 'block';
      if (introEl) introEl.textContent = 'Reset link confirmed. Choose your new password below.';
      if (otpInput) otpInput.removeAttribute('required');
    }

    const form = document.getElementById('resetForm');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const otp = otpInput ? otpInput.value.trim() : '';
      const password = document.getElementById('password').value;
      const confirmPassword = document.getElementById('confirmPassword').value;

      if (!token && !otp) {
        toast.error('Enter the reset code from your email.');
        return;
      }
      if (!password || password.length < 8) {
        toast.error('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        toast.error('Passwords do not match.');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      loader.show('Resetting your password…');

      try {
        const payload = { password };
        if (token) payload.token = token;
        else payload.otp = otp;

        const res = await api.post('/auth/reset-password', payload);

        if (res && res.token) {
          auth.saveSession(res.token, res.user);
          toast.success('Password reset. Taking you to your dashboard…');
          setTimeout(() => { window.location.href = 'dashboard.html'; }, 900);
        } else {
          toast.success('Password reset. Please log in.');
          setTimeout(() => { window.location.href = 'login.html'; }, 900);
        }
      } catch (err) {
        toast.error(err.message || 'This reset link or code is invalid or has expired.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  });
})();