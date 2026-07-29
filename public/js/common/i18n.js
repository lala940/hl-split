/**
 * common/i18n.js — English / Hindi UI language toggle.
 *
 * Rather than hand-tagging every string in ~20 hand-written HTML pages
 * with data-i18n attributes (a large, error-prone edit), this translates
 * by EXACT text match: it walks a fixed set of element types (headings,
 * buttons, links, labels, table headers...) and swaps text that matches
 * a known English UI string. Real data — expense names, member names,
 * amounts — never matches anything in the dictionary, so it's left
 * untouched automatically.
 *
 * Coverage: the navbar and footer (present on every page) and the
 * Settings page content are fully translated, plus the common buttons/
 * labels reused across the AI tool pages. Deeper per-page copy (long
 * paragraphs, etc.) isn't in the dictionary yet — add more entries to
 * DICT.hi below as needed, no HTML changes required.
 */
(function () {
  const STORAGE_KEY = 'hlsplit_lang';

  const DICT = {
    hi: {
      // Navbar
      'Dashboard': 'डैशबोर्ड',
      'Groups': 'ग्रुप्स',
      'Expenses': 'खर्चे',
      'AI Tools': 'AI टूल्स',
      'Receipt scanner': 'रसीद स्कैनर',
      'Spending insights': 'खर्च इनसाइट्स',
      'Budget prediction': 'बजट अनुमान',
      'Payment reminders': 'भुगतान रिमाइंडर',
      'Reports': 'रिपोर्ट्स',
      'Notifications': 'सूचनाएं',
      'Settings': 'सेटिंग्स',
      'About': 'हमारे बारे में',
      'Contact': 'संपर्क करें',

      // Common buttons / actions (reused across many pages)
      'Add expense': 'खर्च जोड़ें',
      '+ Add expense': '+ खर्च जोड़ें',
      'Settle up': 'सेटल करें',
      'Invite via QR': 'QR से आमंत्रित करें',
      'Send reminder': 'रिमाइंडर भेजें',
      'Edit message': 'संदेश बदलें',
      'Save changes': 'बदलाव सेव करें',
      'Save': 'सेव करें',
      'Cancel': 'रद्द करें',
      'Delete': 'हटाएं',
      'Delete account': 'खाता हटाएं',
      'Change password': 'पासवर्ड बदलें',
      'Log out': 'लॉग आउट',
      'Search': 'खोजें',
      'Filter': 'फ़िल्टर',
      'Clear filters': 'फ़िल्टर हटाएं',
      'All categories': 'सभी श्रेणियां',
      'All members': 'सभी सदस्य',

      // Page titles used across the AI tool / list pages
      'Members': 'सदस्य',
      'Balances': 'बकाया',

      // Settings page
      'Preferences': 'पसंद',
      'Notifications ': 'सूचनाएं',
      'Security': 'सुरक्षा',
      'Danger zone': 'खतरे का क्षेत्र',
      'Email notifications': 'ईमेल सूचनाएं',
      'WhatsApp reminders': 'व्हाट्सएप रिमाइंडर',
      'Weekly AI spending digest': 'साप्ताहिक AI खर्च सारांश',
      'Budget alerts': 'बजट अलर्ट',
      'Default currency': 'डिफ़ॉल्ट मुद्रा',
      'Language': 'भाषा',
      'Two-factor authentication': 'टू-फैक्टर ऑथेंटिकेशन',
      "Permanently remove your data. This can't be undone.": 'आपका डेटा हमेशा के लिए हटा दिया जाएगा। यह वापस नहीं किया जा सकता।',

      // Frequent toast / status text (static, no dynamic parts)
      'All balances settled.': 'सभी बकाया सेटल हो गए।',
      'Reminder sent.': 'रिमाइंडर भेज दिया गया।',
      'settled up': 'सेटल हो गया',
    },
  };

  function getStored() {
    try { return localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
  }

  function setStored(lang) {
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) { /* ignore */ }
  }

  // Elements likely to hold a short, static UI string worth checking.
  const SELECTOR = 'h1, h2, h3, .eyebrow, button, a, label, span, td, th, option, strong, p';

  function translateNode(node, table) {
    // only touch elements whose *entire* text is a single exact match —
    // never rewrites inside a node that also contains real user data.
    const text = (node.textContent || '').trim();
    if (!text || !table[text]) return;
    // skip elements that contain element children other than a lone <span> (e.g. the caret on "AI Tools ▾")
    const elementChildren = Array.from(node.children).filter((c) => !c.classList.contains('caret') && !c.classList.contains('dot'));
    if (elementChildren.length > 0) return;

    if (node.children.length > 0) {
      // has a decorative child (caret/dot) — only replace the leading text node
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE && child.textContent.trim() === text) {
          child.textContent = child.textContent.replace(text, table[text]);
          return;
        }
      }
    } else {
      node.textContent = table[text];
    }
  }

  function apply(lang) {
    document.documentElement.setAttribute('lang', lang === 'hi' ? 'hi' : 'en');
    document.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
      btn.textContent = lang === 'hi' ? 'EN' : 'हिं';
      btn.setAttribute('aria-label', lang === 'hi' ? 'Switch to English' : 'हिंदी में बदलें');
      btn.title = btn.getAttribute('aria-label');
    });

    if (lang !== 'hi') return; // English is just the original markup — nothing to swap back (page reload restores it)
    const table = DICT.hi;
    document.querySelectorAll(SELECTOR).forEach((node) => translateNode(node, table));
  }

  function setLanguage(lang) {
    setStored(lang);
    apply(lang);
    if (lang === 'hi') return; // switching TO Hindi needs a fresh render pass; switching back needs the original English text
    location.reload();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const lang = getStored() === 'hi' ? 'hi' : 'en';
    apply(lang);

    document.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => setLanguage(current() === 'hi' ? 'en' : 'hi'));
    });

    // Keep the Settings page's own Language <select> (English / हिंदी / मराठी)
    // in sync with the toggle, in addition to settings.js's own save-to-server call.
    const langSelect = document.getElementById('lang');
    if (langSelect) {
      if (lang === 'hi') langSelect.value = 'हिंदी';
      langSelect.addEventListener('change', () => {
        if (langSelect.value === 'हिंदी') setLanguage('hi');
        else if (langSelect.value === 'English') setLanguage('en');
        // (Marathi isn't translated yet — the preference still saves via settings.js, it just won't re-skin the UI.)
      });
    }

    // Re-translate anything rendered dynamically after the initial page render
    // (group names, expense rows, balances, toasts) whenever new static text
    // happens to match the dictionary — cheap, debounced, safe (exact-match only).
    if (lang === 'hi') {
      let pending = null;
      const observer = new MutationObserver(() => {
        clearTimeout(pending);
        pending = setTimeout(() => {
          document.querySelectorAll(SELECTOR).forEach((node) => translateNode(node, DICT.hi));
        }, 150);
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  });

  function current() {
    return getStored() === 'hi' ? 'hi' : 'en';
  }

  window.AISplitwise = window.AISplitwise || {};
  window.AISplitwise.i18n = { setLanguage, current };
})();