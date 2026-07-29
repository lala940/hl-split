/**
 * common/theme.js — dark mode toggle.
 *
 * The actual dark palette lives in each page's own <style> block as a
 * `[data-theme="dark"]{ ... }` override of the same CSS custom properties
 * already used everywhere (--paper, --card, --ink, --forest, etc.), so
 * every existing component just inherits the dark colors for free.
 *
 * To avoid a flash of the light theme on load, the <html data-theme="..">
 * attribute is set as early as possible by a tiny inline script in
 * <head> (see THEME_BOOT_SNIPPET below, injected into every view). This
 * file only needs to wire up the toggle button and keep it in sync.
 */
(function () {
  const STORAGE_KEY = 'hlsplit_theme';

  function getStored() {
    try { return localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
  }

  function apply(theme) {
    document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
    try { localStorage.setItem(STORAGE_KEY, theme); } catch (e) { /* ignore (private mode etc.) */ }
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.textContent = theme === 'dark' ? '☀️' : '🌙';
      btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      btn.title = btn.getAttribute('aria-label');
    });
  }

  function current() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  document.addEventListener('DOMContentLoaded', () => {
    apply(getStored() === 'dark' ? 'dark' : 'light'); // sync the button label with whatever the boot snippet already set

    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => apply(current() === 'dark' ? 'light' : 'dark'));
    });
  });

  window.AISplitwise = window.AISplitwise || {};
  window.AISplitwise.theme = { apply, current };
})();