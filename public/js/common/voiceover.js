/**
 * common/voiceover.js — Facebook-style page voice-over.
 *
 * On every page load it speaks the logged-in user's name first
 * ("Welcome back, <name>"), then a short one-line summary of what the
 * page shows — the same pattern Facebook's screen-reader / voice-over
 * uses (name first, then context). Uses the browser's built-in
 * Web Speech API (speechSynthesis) — no external service, no audio files.
 *
 * A small speaker icon is added to the navbar so the user can mute /
 * unmute it; the preference is remembered. Default: ON.
 *
 * Exposes window.AISplitwise.voiceover = { isEnabled, setEnabled, speak }
 */
(function () {
  const STORAGE_KEY = 'hlsplit_voiceover';

  // One short line per page, in English and Hindi.
  const SUMMARIES = {
    'dashboard.html': {
      en: "Here's your dashboard. See what you're owed, what you owe, and your recent activity.",
      hi: 'यह आपका डैशबोर्ड है। यहां देखें आपको कितना मिलना है, कितना देना है, और हाल की गतिविधि।',
    },
    'groups.html': {
      en: 'Your groups. Tap a group to see its members and balances.',
      hi: 'आपके ग्रुप्स। सदस्य और बकाया देखने के लिए किसी ग्रुप पर टैप करें।',
    },
    'group-details.html': {
      en: 'Group details, with members, expenses, and who owes whom.',
      hi: 'ग्रुप की जानकारी, सदस्य, खर्चे और किसका कितना बकाया है।',
    },
    'create-group.html': {
      en: 'Create a new group and add members to start splitting expenses.',
      hi: 'नया ग्रुप बनाएं और खर्च बांटने के लिए सदस्य जोड़ें।',
    },
    'join-group.html': {
      en: 'Join a group using an invite code or link.',
      hi: 'इनवाइट कोड या लिंक से किसी ग्रुप में शामिल हों।',
    },
    'add-expense.html': {
      en: 'Add a new expense and split it among group members.',
      hi: 'नया खर्च जोड़ें और उसे ग्रुप के सदस्यों में बांटें।',
    },
    'edit-expense.html': {
      en: 'Edit this expense and update how it is split.',
      hi: 'इस खर्च को बदलें और इसका बंटवारा अपडेट करें।',
    },
    'expense-history.html': {
      en: 'Your expense history, with filters by category and member.',
      hi: 'आपका खर्च इतिहास, श्रेणी और सदस्य के अनुसार फ़िल्टर के साथ।',
    },
    'receipt-scanner.html': {
      en: 'Receipt scanner. Upload a receipt and let AI split it for you.',
      hi: 'रसीद स्कैनर। एक रसीद अपलोड करें और AI से उसे बंटवाएं।',
    },
    'spending-insights.html': {
      en: "Spending insights, a monthly read-out of where your group's money goes.",
      hi: 'खर्च इनसाइट्स, आपके ग्रुप का पैसा कहां जा रहा है इसका मासिक सार।',
    },
    'budget-prediction.html': {
      en: "Budget prediction, an AI estimate of next month's shared spend.",
      hi: 'बजट अनुमान, अगले महीने के साझा खर्च का AI अनुमान।',
    },
    'payment-reminder.html': {
      en: 'Payment reminders. Send nudges to members who still owe money.',
      hi: 'भुगतान रिमाइंडर। जिन सदस्यों पर पैसा बाकी है, उन्हें याद दिलाएं।',
    },
    'reports.html': {
      en: 'Reports. Generate a PDF or CSV statement of your expenses.',
      hi: 'रिपोर्ट्स। अपने खर्चों का PDF या CSV स्टेटमेंट बनाएं।',
    },
    'notifications.html': {
      en: 'Your notifications.',
      hi: 'आपकी सूचनाएं।',
    },
    'profile.html': {
      en: 'Your profile. Update your name, email, phone, and UPI ID.',
      hi: 'आपकी प्रोफ़ाइल। अपना नाम, ईमेल, फोन और UPI आईडी अपडेट करें।',
    },
    'settings.html': {
      en: 'Settings. Manage notifications, preferences, and security.',
      hi: 'सेटिंग्स। सूचनाएं, पसंद और सुरक्षा प्रबंधित करें।',
    },
    'about.html': {
      en: 'About HL Split.',
      hi: 'HL Split के बारे में।',
    },
    'contact.html': {
      en: 'Contact us.',
      hi: 'हमसे संपर्क करें।',
    },
    'login.html': {
      en: 'Log in to your account.',
      hi: 'अपने खाते में लॉग इन करें।',
    },
    'register.html': {
      en: 'Create your account.',
      hi: 'अपना खाता बनाएं।',
    },
    'forgot-password.html': {
      en: 'Reset your password.',
      hi: 'अपना पासवर्ड रीसेट करें।',
    },
    'index.html': {
      en: 'Welcome to HL Split. Split bills the smart way.',
      hi: 'HL Split में आपका स्वागत है। बिल स्मार्ट तरीके से बांटें।',
    },
    '': {
      en: 'Welcome to HL Split. Split bills the smart way.',
      hi: 'HL Split में आपका स्वागत है। बिल स्मार्ट तरीके से बांटें।',
    },
    '404.html': {
      en: 'Page not found.',
      hi: 'पेज नहीं मिला।',
    },
  };

  function currentLang() {
    try {
      if (window.AISplitwise && window.AISplitwise.i18n && typeof window.AISplitwise.i18n.current === 'function') {
        return window.AISplitwise.i18n.current();
      }
      return localStorage.getItem('hlsplit_lang') === 'hi' ? 'hi' : 'en';
    } catch (e) {
      return 'en';
    }
  }

  function isEnabled() {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      return v === null ? true : v === 'on'; // default ON
    } catch (e) {
      return true;
    }
  }

  function setEnabled(on) {
    try { localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off'); } catch (e) { /* ignore */ }
  }

  function pageKey() {
    const path = window.location.pathname.split('/').pop();
    return Object.prototype.hasOwnProperty.call(SUMMARIES, path) ? path : null;
  }

  function firstName(fullName) {
    if (!fullName) return '';
    return String(fullName).trim().split(/\s+/)[0];
  }

  function speak(text, lang) {
    if (!('speechSynthesis' in window) || !text) return;
    try {
      window.speechSynthesis.cancel(); // don't let utterances stack up across quick navigations
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
      utter.rate = 1;
      utter.pitch = 1;
      window.speechSynthesis.speak(utter);
    } catch (e) { /* speech synthesis unsupported/blocked — fail silently */ }
  }

  function buildMessage(lang) {
    let user = null;
    try {
      user = window.AISplitwise && window.AISplitwise.auth && window.AISplitwise.auth.getCurrentUser();
    } catch (e) { /* auth.js not loaded on this page */ }

    const key = pageKey();
    const summary = key !== null ? SUMMARIES[key][lang] : '';
    const name = user && user.name ? firstName(user.name) : '';

    const greeting = name
      ? (lang === 'hi' ? `वापसी पर स्वागत है, ${name}।` : `Welcome back, ${name}.`)
      : '';

    return [greeting, summary].filter(Boolean).join(' ');
  }

  function addToggleButton() {
    const navRight = document.querySelector('.nav-right');
    if (!navRight || navRight.querySelector('[data-voice-toggle]')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bell';
    btn.setAttribute('data-voice-toggle', '');
    btn.style.border = 'none';
    btn.style.fontSize = '1rem';

    function render() {
      const on = isEnabled();
      btn.textContent = on ? '\uD83D\uDD0A' : '\uD83D\uDD07';
      btn.setAttribute('aria-label', on ? 'Mute voice-over' : 'Unmute voice-over');
      btn.title = btn.getAttribute('aria-label');
    }
    render();

    btn.addEventListener('click', function () {
      const next = !isEnabled();
      setEnabled(next);
      render();
      if (!next) {
        try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
      } else {
        speak(buildMessage(currentLang()), currentLang());
      }
    });

    const avatar = navRight.querySelector('.avatar');
    if (avatar) navRight.insertBefore(btn, avatar);
    else navRight.appendChild(btn);
  }

  function init() {
    addToggleButton();
    if (!isEnabled()) return;

    const lang = currentLang();
    const message = buildMessage(lang);
    if (!message) return;

    // Small delay: lets the page's own theme/i18n scripts settle first,
    // and gives the browser a moment to be ready to speak on first visit.
    setTimeout(function () { speak(message, lang); }, 400);
  }

  document.addEventListener('DOMContentLoaded', init);

  window.AISplitwise = window.AISplitwise || {};
  window.AISplitwise.voiceover = { isEnabled, setEnabled, speak };
})();
