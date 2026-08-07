/**
 * common/utils.js
 * Small stateless helpers reused across pages.
 * Exposes window.AISplitwise.utils
 */
(function () {
  function formatCurrency(amount, currency) {
    const n = Number(amount) || 0;
    try {
      return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: currency || 'INR',
        minimumFractionDigits: 2,
      }).format(n);
    } catch (e) {
      return '₹' + n.toFixed(2);
    }
  }

  function formatDate(dateInput, opts) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-IN', opts || { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function timeAgo(dateInput) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    const seconds = Math.floor((Date.now() - d.getTime()) / 1000);
    const steps = [
      [60, 'second'], [60, 'minute'], [24, 'hour'], [30, 'day'], [12, 'month'], [Infinity, 'year'],
    ];
    let value = seconds, unit = 'second';
    for (const [size, label] of steps) {
      if (value < size) { unit = label; break; }
      value = Math.floor(value / size);
      unit = label;
    }
    return value <= 1 ? 'just now' : `${value} ${unit}s ago`;
  }

  function debounce(fn, delay) {
    let t;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), delay || 300);
    };
  }

  function validateEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
  }

  /** True for a 24-char hex Mongo ObjectId — used to guard against stale demo <option> values. */
  function isValidObjectId(value) {
    return /^[0-9a-fA-F]{24}$/.test(String(value || '').trim());
  }

  function getInitials(name) {
    if (!name) return '';
    return name.trim().split(/\s+/).slice(0, 2).map(w => w[0].toUpperCase()).join('');
  }

  function getQueryParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  function qs(selector, ctx) {
    return (ctx || document).querySelector(selector);
  }

  function qsa(selector, ctx) {
    return Array.from((ctx || document).querySelectorAll(selector));
  }

  /**
   * Escapes HTML-significant characters so user-supplied text (expense
   * descriptions, group/goal names, etc.) can be safely interpolated into
   * innerHTML template strings without risking stored XSS — e.g. someone
   * naming an expense "<img src=x onerror=...>" should never execute.
   * Always run untrusted text through this before putting it in innerHTML.
   */
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  window.AISplitwise = window.AISplitwise || {};
  window.AISplitwise.utils = {
    formatCurrency,
    formatDate,
    timeAgo,
    debounce,
    validateEmail,
    isValidObjectId,
    getInitials,
    getQueryParam,
    qs,
    qsa,
    escapeHtml,
  };
})();