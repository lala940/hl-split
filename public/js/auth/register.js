/**
 * auth/register.js — wires up views/register.html
 * Expects: a <form> inside .auth-card with #name, #email, #phone,
 * #password, #confirm inputs and a terms checkbox.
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

    auth.redirectIfAuthed(redirectAfterAuth());

    const form = document.querySelector('.auth-card form');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = (document.getElementById('name') || {}).value?.trim() || '';
      const email = (document.getElementById('email') || {}).value?.trim() || '';
      const phone = (document.getElementById('phone') || {}).value?.trim() || '';
      const password = (document.getElementById('password') || {}).value || '';
      const confirm = (document.getElementById('confirm') || {}).value || '';
      const terms = form.querySelector('input[type="checkbox"]');

      if (!name || !email || !password || !confirm) {
        toast.error('Fill in all required fields.');
        return;
      }
      if (!utils.validateEmail(email)) {
        toast.error('Enter a valid email address.');
        return;
      }
      if (password.length < 8) {
        toast.error('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirm) {
        toast.error('Passwords do not match.');
        return;
      }
      if (terms && !terms.checked) {
        toast.error('Please accept the Terms and Privacy Policy.');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      loader.show('Creating your account…');

      try {
        const res = await api.post('/auth/register', { name, email, phone, password });
        auth.saveSession(res.token, res.user);
        try { sessionStorage.setItem('hlsplit_just_authed', '1'); } catch (e) { /* ignore */ }
        toast.success('Account created — welcome to AI-Splitwise!');
        window.location.href = redirectAfterAuth();
      } catch (err) {
        toast.error(err.message || 'Could not create your account. Please try again.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  });
})();
