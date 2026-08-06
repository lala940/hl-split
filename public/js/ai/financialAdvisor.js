/**
 * ai/financialAdvisor.js — wires up views/financial-advisor.html
 * A simple chat UI grounded in the user's real expense data via
 * /api/advisor/chat. Keeps a local history array so follow-up
 * questions have context.
 */
(function () {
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
  });
})();