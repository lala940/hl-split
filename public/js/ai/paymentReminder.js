/**
 * ai/paymentReminder.js — wires up views/payment-reminder.html
 * Lists pending reminders, lets the user pick one to preview the
 * AI-drafted message for, edit it, send it, or change the auto-reminder
 * frequency.
 */
(function () {
  let reminders = [];
  let selectedId = null;

  document.addEventListener('DOMContentLoaded', () => {
    const { auth } = window.AISplitwise;
    auth.requireAuth();

    loadReminders();
    wireDraftActions();
    wireFrequency();
  });

  async function loadReminders() {
    const { api, toast, utils } = window.AISplitwise;
    const container = document.querySelector('[data-list="pending-reminders"]');
    if (!container) return;
    try {
      const data = await api.get('/reminders');
      reminders = Array.isArray(data) ? data : [];

      if (!reminders.length) {
        // IMPORTANT: never leave old/placeholder markup on screen — an
        // empty response means no real reminders exist for this user,
        // so show that explicitly instead of stale names.
        container.innerHTML = `
          <div class="empty" style="padding:40px 20px;">
            <div class="ic">&#9989;</div>
            <p class="mb-0">No pending reminders right now &mdash; everyone in your groups is settled up.</p>
          </div>
        `;
        clearDraft();
        return;
      }

      container.innerHTML = reminders.map((r, i, arr) => `
        <div class="flex between center reminder-row" data-id="${r.id}" style="padding:18px 22px; cursor:pointer; ${i < arr.length - 1 ? 'border-bottom:1px dashed var(--line);' : ''}">
          <div class="flex gap-12 center">
            <span class="avatar" style="background:var(--forest); color:#fff;">${utils.getInitials(r.name)}</span>
            <div><strong>${r.name}</strong><br><span class="muted" style="font-size:.78rem;">${r.groupName}</span></div>
          </div>
          <div style="text-align:right;">
            <span class="amount ${r.direction === 'owed' ? 'amount-owed' : 'amount-owe'}">${r.direction === 'owed' ? 'owes' : ''} ${utils.formatCurrency(r.amount)}</span><br>
            <span class="stamp ${r.overdue ? 'stamp-owe' : 'stamp-pending'} mt-8">${r.statusLabel}</span>
          </div>
        </div>
      `).join('');

      // clicking a row now drives the AI-drafted message panel on the right
      container.querySelectorAll('.reminder-row').forEach((row) => {
        row.addEventListener('click', () => selectReminder(row.dataset.id));
      });

      // auto-select the first (most urgent) reminder so the draft panel
      // isn't left showing stale placeholder content on page load
      selectReminder(reminders[0].id);
    } catch (err) {
      // a failed request must not leave old/placeholder markup visible either
      container.innerHTML = `
        <div class="empty" style="padding:40px 20px;">
          <p class="mb-0">Could not load reminders.</p>
        </div>
      `;
      clearDraft();
      toast.error('Could not load reminders: ' + err.message);
    }
  }

  // Resets the right-hand "AI-drafted message" card to a neutral state
  // when there is no real reminder selected (e.g. list is empty/failed).
  function clearDraft() {
    selectedId = null;
    const toEl = document.querySelector('.receipt-meta span:first-child');
    const messageEl = document.querySelector('.receipt-card p[style*="italic"]');
    const sendBtn = Array.from(document.querySelectorAll('button')).find(b => /send reminder/i.test(b.textContent));
    const editBtn = Array.from(document.querySelectorAll('button')).find(b => /edit message|save message/i.test(b.textContent));

    if (toEl) toEl.textContent = 'TO: —';
    if (messageEl) {
      if (messageEl.isContentEditable) {
        messageEl.contentEditable = 'false';
        messageEl.style.outline = 'none';
      }
      messageEl.textContent = 'Select someone from "Pending reminders" to preview their AI-drafted message.';
    }
    if (sendBtn) sendBtn.disabled = true;
    if (editBtn) { editBtn.disabled = true; editBtn.textContent = 'Edit message'; }
  }

  // Updates the right-hand "AI-drafted message" card to reflect whichever
  // person was clicked in the "Pending reminders" list.
  function selectReminder(id) {
    const reminder = reminders.find((r) => String(r.id) === String(id));
    if (!reminder) return;
    selectedId = reminder.id;

    // highlight the active row
    document.querySelectorAll('.reminder-row').forEach((row) => {
      row.style.background = String(row.dataset.id) === String(id) ? 'var(--paper)' : '';
    });

    const toEl = document.querySelector('.receipt-meta span:first-child');
    const messageEl = document.querySelector('.receipt-card p[style*="italic"]');
    const sendBtn = Array.from(document.querySelectorAll('button')).find(b => /send reminder/i.test(b.textContent));
    const editBtn = Array.from(document.querySelectorAll('button')).find(b => /edit message|save message/i.test(b.textContent));

    if (toEl) toEl.textContent = `TO: ${reminder.name.toUpperCase()}`;

    if (messageEl) {
      // stop any in-progress edit from a previous selection
      if (messageEl.isContentEditable) {
        messageEl.contentEditable = 'false';
        messageEl.style.outline = 'none';
        if (editBtn) editBtn.textContent = 'Edit message';
      }
      const firstName = reminder.name.split(' ')[0];
      messageEl.textContent = reminder.direction === 'owed'
        ? `"Hey ${firstName}! Just a friendly reminder — you're at ₹${Number(reminder.amount).toFixed(0)} for ${reminder.groupName}. No rush, whenever works for you. 😊"`
        : `You owe ${reminder.name} ₹${Number(reminder.amount).toFixed(0)} for ${reminder.groupName}. Reminders can only be sent for balances owed to you.`;
    }

    // sending only makes sense when this reminder is money owed TO you
    const canSend = reminder.direction === 'owed';
    if (sendBtn) sendBtn.disabled = !canSend;
    if (editBtn) editBtn.disabled = !canSend;
  }

  function wireDraftActions() {
    const { api, toast, loader } = window.AISplitwise;
    const sendBtn = Array.from(document.querySelectorAll('button')).find(b => /send reminder/i.test(b.textContent));
    const editBtn = Array.from(document.querySelectorAll('button')).find(b => /edit message/i.test(b.textContent));
    const messageEl = document.querySelector('.receipt-card p[style*="italic"]');

    if (editBtn && messageEl) {
      editBtn.addEventListener('click', () => {
        if (editBtn.disabled) return;
        const isEditing = messageEl.isContentEditable;
        messageEl.contentEditable = String(!isEditing);
        messageEl.style.outline = !isEditing ? '1px dashed var(--forest-2)' : 'none';
        editBtn.textContent = !isEditing ? 'Save message' : 'Edit message';
      });
    }

    if (sendBtn) {
      sendBtn.addEventListener('click', async () => {
        if (sendBtn.disabled || !selectedId) return;
        loader.show('Sending reminder…');
        try {
          await api.post('/reminders/send', {
            reminderId: selectedId,
            message: messageEl ? messageEl.textContent.trim() : undefined,
          });
          toast.success('Reminder sent.');
        } catch (err) {
          toast.error(err.message || 'Could not send this reminder.');
        } finally {
          loader.hide();
        }
      });
    }
  }

  function wireFrequency() {
    const { api, toast } = window.AISplitwise;
    const freqSelect = document.getElementById('freq');
    if (!freqSelect) return;
    freqSelect.addEventListener('change', async () => {
      try {
        await api.put('/reminders/settings', { frequency: freqSelect.value });
        toast.success('Reminder frequency updated.');
      } catch (err) {
        toast.error(err.message || 'Could not update reminder settings.');
      }
    });
  }
})();