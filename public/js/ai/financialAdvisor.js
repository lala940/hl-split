/**
 * ai/financialAdvisor.js — wires up views/financial-advisor.html
 * A simple chat UI grounded in the user's real expense data via
 * /api/advisor/chat. Keeps a local history array so follow-up
 * questions have context.
 */
(function () {
  // Defensive fallback: if an older cached copy of common/utils.js (without
  // escapeHtml) is being served, don't crash — fall back to an inline
  // implementation so this still renders safely.
  function safeEscapeHtml(str) {
    const u = window.AISplitwise && window.AISplitwise.utils;
    if (u && typeof u.escapeHtml === 'function') return u.escapeHtml(str);
    if (str === null || str === undefined) return '';
    return String(str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  document.addEventListener('DOMContentLoaded', () => {
    const { auth, api, toast } = window.AISplitwise;
    auth.requireAuth();

    const chatLog = document.getElementById('chatLog');
    const chatForm = document.getElementById('chatForm');
    const chatInput = document.getElementById('chatInput');
    const sendBtn = document.getElementById('chatSendBtn');
    const suggestions = document.getElementById('chatSuggestions');
    if (!chatForm || !chatLog) return;

    const history = []; // [{ role: 'user'|'assistant', content }]
    let sending = false;

    function appendMessage(role, text) {
      const el = document.createElement('div');
      el.className = `chat-msg ${role === 'user' ? 'user' : 'advisor'}`;
      el.textContent = text;
      chatLog.appendChild(el);
      chatLog.scrollTop = chatLog.scrollHeight;
      return el;
    }

    function appendTyping() {
      const el = document.createElement('div');
      el.className = 'chat-msg advisor typing';
      el.textContent = 'Thinking…';
      chatLog.appendChild(el);
      chatLog.scrollTop = chatLog.scrollHeight;
      return el;
    }

    async function sendMessage(text) {
      if (!text || !text.trim() || sending) return;
      sending = true;
      if (sendBtn) sendBtn.disabled = true;
      if (suggestions) suggestions.style.display = 'none'; // only show the starter chips before the first message

      appendMessage('user', text.trim());
      chatInput.value = '';
      const typingEl = appendTyping();

      try {
        const res = await api.post('/advisor/chat', { message: text.trim(), history });
        typingEl.remove();
        appendMessage('advisor', res.reply);
        history.push({ role: 'user', content: text.trim() });
        history.push({ role: 'assistant', content: res.reply });
      } catch (err) {
        typingEl.remove();
        appendMessage('advisor', "Sorry, I couldn't get an answer just now. Please try again.");
        toast.error(err.message || 'Could not reach the AI advisor.');
      } finally {
        sending = false;
        if (sendBtn) sendBtn.disabled = false;
        chatInput.focus();
      }
    }

    chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sendMessage(chatInput.value);
    });

    if (suggestions) {
      suggestions.querySelectorAll('.chip').forEach((chip) => {
        chip.addEventListener('click', () => sendMessage(chip.textContent));
      });
    }

    loadSavingsRecommendations();
  });

  async function loadSavingsRecommendations() {
    const { api, utils } = window.AISplitwise;
    const container = document.querySelector('[data-list="savings-recommendations"]');
    if (!container) return;

    try {
      const data = await api.get('/advisor/savings-recommendations');
      renderSavingsRecommendations(data);
    } catch (err) {
      container.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">Couldn't load savings recommendations right now.</p>`;
    }
  }

  function renderSavingsRecommendations(data) {
    const { utils } = window.AISplitwise;
    const esc = safeEscapeHtml;
    const container = document.querySelector('[data-list="savings-recommendations"]');
    if (!container) return;

    const recs = data && Array.isArray(data.recommendations) ? data.recommendations : [];
    const summaryHtml = data && data.summary
      ? `<p class="mb-0" style="padding-bottom:14px; margin-bottom:14px; border-bottom:1px dashed var(--line);">${esc(data.summary)}</p>`
      : '';

    if (!recs.length) {
      container.innerHTML = summaryHtml || `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">Not enough spending history yet for personalised tips.</p>`;
      return;
    }

    container.innerHTML = summaryHtml + recs.map((r, i, arr) => `
      <div class="flex between center" style="gap:12px;">
        <div>
          <span class="badge">${esc(r.category)}</span>
          <p class="mt-8 mb-0">${esc(r.tip)}</p>
        </div>
        <div style="text-align:right; white-space:nowrap;">
          ${r.potentialMonthlySaving ? `<div class="amount amount-owed">save ~${utils.formatCurrency(r.potentialMonthlySaving)}/mo</div>` : ''}
          ${r.currentSpend != null ? `<span class="hint">currently ${utils.formatCurrency(r.currentSpend)}</span>` : ''}
        </div>
      </div>
      ${i < arr.length - 1 ? '<hr class="divider-dash">' : ''}
    `).join('');
  }
})();