/**
 * auth/logout.js
 * Attach to any element carrying [data-logout], id="logoutBtn" or class
 * "logout-link" — e.g. <a href="login.html" data-logout>Log out</a>
 * Also exposes AISplitwise.auth.logout() directly for programmatic use.
 */
(function () {
  document.addEventListener('DOMContentLoaded', () => {
    const { auth, toast } = window.AISplitwise;
    const triggers = document.querySelectorAll('[data-logout], #logoutBtn, .logout-link');

    triggers.forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        toast.info('Logging you out…', 1200);
        setTimeout(() => auth.logout('login.html'), 300);
      });
    });
  });
})();
