/**
 * common/voiceover.js — voice guidance for Login & Register, plus a
 * one-time welcome after signing in.
 *
 * Behaviour (only these three cases — silent everywhere else):
 *  1. login.html — focusing #email speaks "Enter your email.", focusing
 *     #password speaks "Enter your password."
 *  2. register.html — focusing #name / #email / #phone / #password /
 *     #confirm speaks the matching prompt (name, email address, mobile
 *     number, password, confirm password).
 *  3. dashboard.html — immediately after a successful login or
 *     registration (set via sessionStorage by login.js / register.js),
 *     speaks "Welcome to the HL Split application, <name>." once, then
 *     never again until the next login/register.
 *
 * Uses the browser's built-in Web Speech API (speechSynthesis) — no
 * external service, no audio files.
 *
 * Voice: the Web Speech API has no official "gender" field, so a
 * female-sounding voice is picked by matching common female voice names
 * (Zira, Heera, Samantha, Google UK English Female, etc.) among whatever
 * voices are installed on the visitor's OS/browser. If none match, it
 * falls back to the first available English voice.
 */
(function () {
  const JUST_AUTHED_KEY = 'hlsplit_just_authed';

  const FIELD_PROMPTS = {
    'login.html': {
      email: 'Enter your email.',
      password: 'Enter your password.',
    },
    'register.html': {
      name: 'Enter your name.',
      email: 'Enter your email address.',
      phone: 'Enter your mobile number.',
      password: 'Enter your password.',
      confirm: 'Confirm your password.',
    },
  };

  const FEMALE_NAME_HINTS = /female|zira|heera|susan|samantha|victoria|karen|moira|tessa|fiona|salli|joanna|ivy|kendra|kimberly|lekha|veena/i;

  let femaleVoice = null;
  let voiceReady = false;

  function pickFemaleVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;

    // 1) English voice with a recognisably female name.
    let match = voices.find((v) => /^en/i.test(v.lang) && FEMALE_NAME_HINTS.test(v.name));
    if (match) return match;

    // 2) Any voice with a recognisably female name.
    match = voices.find((v) => FEMALE_NAME_HINTS.test(v.name));
    if (match) return match;

    // 3) Fallback: first English voice, else first available voice.
    match = voices.find((v) => /^en/i.test(v.lang));
    return match || voices[0] || null;
  }

  /** Voice list loads asynchronously on some browsers' first visit — wait for it. */
  function ensureVoice(callback) {
    if (voiceReady) { callback(); return; }
    femaleVoice = pickFemaleVoice();
    if (femaleVoice) {
      voiceReady = true;
      callback();
      return;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = function () {
        femaleVoice = pickFemaleVoice();
        voiceReady = true;
        callback();
      };
    } else {
      callback();
    }
  }

  function speak(text) {
    if (!('speechSynthesis' in window) || !text) return;
    try {
      window.speechSynthesis.cancel(); // don't let prompts stack up on fast tabbing between fields
      const utter = new SpeechSynthesisUtterance(text);
      if (femaleVoice) utter.voice = femaleVoice;
      utter.lang = (femaleVoice && femaleVoice.lang) || 'en-IN';
      utter.rate = 1;
      utter.pitch = 1;
      window.speechSynthesis.speak(utter);
    } catch (e) { /* speech synthesis unsupported/blocked — fail silently */ }
  }

  function pageKey() {
    return window.location.pathname.split('/').pop() || 'index.html';
  }

  function firstName(fullName) {
    if (!fullName) return '';
    return String(fullName).trim().split(/\s+/)[0];
  }

  function wireFieldPrompts(prompts) {
    Object.keys(prompts).forEach(function (id) {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('focus', function () {
        ensureVoice(function () { speak(prompts[id]); });
      });
    });
  }

  function speakDashboardWelcomeIfJustAuthed() {
    let justAuthed = false;
    try { justAuthed = sessionStorage.getItem(JUST_AUTHED_KEY) === '1'; } catch (e) { /* ignore */ }
    if (!justAuthed) return;
    try { sessionStorage.removeItem(JUST_AUTHED_KEY); } catch (e) { /* ignore */ } // fire once only

    let user = null;
    try {
      user = window.AISplitwise && window.AISplitwise.auth && window.AISplitwise.auth.getCurrentUser();
    } catch (e) { /* auth.js not loaded */ }

    const name = user && user.name ? firstName(user.name) : '';
    const message = name
      ? `Welcome to the HL Split application, ${name}.`
      : 'Welcome to the HL Split application.';

    ensureVoice(function () {
      setTimeout(function () { speak(message); }, 400);
    });
  }

  function init() {
    const key = pageKey();
    if (FIELD_PROMPTS[key]) {
      wireFieldPrompts(FIELD_PROMPTS[key]);
    } else if (key === 'dashboard.html') {
      speakDashboardWelcomeIfJustAuthed();
    }
    // every other page: intentionally silent
  }

  document.addEventListener('DOMContentLoaded', init);
})();
