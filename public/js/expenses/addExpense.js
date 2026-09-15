/**
 * expenses/addExpense.js — wires up views/add-expense.html
 * Also picks up a scanned receipt handed off via sessionStorage from
 * receipt-scanner.js (key: "aisw_scanned_expense"), so the AI scan flow
 * can pre-fill this form.
 */
(function () {
  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, api, toast, loader, utils } = window.AISplitwise;
    auth.requireAuth();

    prefillFromScan();
    wireVoiceInput();

    const groupSelect = document.getElementById('group');
    const paidbySelect = document.getElementById('paidby');
    const hasGroups = await populateGroupOptions(groupSelect);
    if (!hasGroups) {
      toast.info('Create a group first, then come back to add an expense — or log it as a personal expense below.', 5000);
    }

    let currentMembers = [];
    const refreshSplitRows = window.AISplitwise.splitEditor.wire({
      radioContainer: document.getElementById('splitTypeRadios'),
      rowsContainer: document.getElementById('splitInputsContainer'),
      hintEl: document.getElementById('splitHint'),
      getMembers: () => currentMembers,
    });

    const isRecurringBox = document.getElementById('isRecurring');
    const recurringOptions = document.getElementById('recurringOptions');
    if (isRecurringBox && recurringOptions) {
      isRecurringBox.addEventListener('change', () => {
        recurringOptions.style.display = isRecurringBox.checked ? 'block' : 'none';
      });
    }

    async function refreshGroupDependents() {
      currentMembers = await populatePaidByOptions(groupSelect, paidbySelect);
      if (refreshSplitRows) refreshSplitRows();
    }

    await refreshGroupDependents();
    groupSelect.addEventListener('change', refreshGroupDependents);

    wirePersonalToggle(isRecurringBox, recurringOptions);

    const form = document.querySelector('.receipt-card form');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = collect(form);

      if (!payload.description || !payload.amount) {
        toast.error('Add a description and an amount.');
        return;
      }
      if (Number(payload.amount) <= 0) {
        toast.error('Amount must be greater than zero.');
        return;
      }

      if (payload.isPersonal) {
        delete payload.groupId;
        delete payload.paidBy;
        delete payload.splitType;
        delete payload.splits;
      } else {
        if (!utils.isValidObjectId(payload.groupId)) {
          toast.error('Pick a group for this expense, or mark it as personal.');
          return;
        }

        const splitError = window.AISplitwise.splitEditor.validate(payload.splitType, payload.splits || [], payload.amount);
        if (splitError) {
          toast.error(splitError);
          return;
        }
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      loader.show('Saving expense…');

      try {
        await api.post('/expenses', payload);

        if (!payload.isPersonal && isRecurringBox && isRecurringBox.checked) {
          const frequency = (document.getElementById('recurFrequency') || {}).value || 'monthly';
          const endDate = (document.getElementById('recurEndDate') || {}).value || undefined;
          try {
            await api.post('/recurring-expenses', {
              description: payload.description,
              amount: payload.amount,
              groupId: payload.groupId,
              category: payload.category,
              paidBy: payload.paidBy,
              splitType: payload.splitType,
              splits: payload.splits,
              frequency,
              endDate,
            });
            toast.success('Expense added — it will repeat ' + frequency + ' from here on.');
          } catch (recurErr) {
            // The one-off expense above already saved fine; only the repeat
            // template failed, so say so specifically rather than implying
            // nothing was saved.
            toast.error("Expense saved, but the repeat couldn't be set up: " + recurErr.message);
          }
        } else {
          toast.success('Expense added.');
        }

        window.location.href = 'expense-history.html';
      } catch (err) {
        toast.error(err.message || 'Could not save this expense.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  });

  function wireVoiceInput() {
    const btn = document.getElementById('voiceExpenseBtn');
    if (!btn) return;

    const { api, toast } = window.AISplitwise;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      btn.style.display = 'none'; // Firefox and some browsers don't support it — fall back to manual/receipt entry
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN'; // handles Hinglish reasonably well alongside English
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    const defaultLabel = btn.textContent;
    let listening = false;

    btn.addEventListener('click', () => {
      if (listening) return;
      try {
        recognition.start();
      } catch (err) {
        toast.error('Could not start the microphone.');
      }
    });

    recognition.addEventListener('start', () => {
      listening = true;
      btn.textContent = '🎙️ Listening…';
      btn.disabled = true;
    });

    recognition.addEventListener('end', () => {
      listening = false;
      btn.textContent = defaultLabel;
      btn.disabled = false;
    });

    recognition.addEventListener('error', (e) => {
      if (e.error === 'not-allowed' || e.error === 'permission-denied') {
        toast.error('Microphone access was blocked. Allow it in your browser settings to use voice entry.');
      } else if (e.error === 'no-speech') {
        toast.info("Didn't catch that — try again.");
      } else {
        toast.error('Voice input failed. Try again or fill the form manually.');
      }
    });

    recognition.addEventListener('result', async (e) => {
      const transcript = e.results[0][0].transcript;
      if (!transcript) return;

      btn.textContent = '✨ Understanding…';
      try {
        const parsed = await api.post('/expenses/parse-voice', { transcript });

        const descEl = document.getElementById('desc');
        const amountEl = document.getElementById('amount');
        const categoryEl = document.getElementById('category');

        if (descEl && parsed.description) descEl.value = parsed.description;
        if (amountEl && parsed.amount) amountEl.value = parsed.amount;
        if (categoryEl && parsed.category) {
          const match = Array.from(categoryEl.options).find((o) => o.text === parsed.category);
          if (match) categoryEl.value = match.value;
        }

        toast.success(`Heard: "${transcript}" — review and save below.`);
      } catch (err) {
        toast.error(err.message || 'Could not understand that. Try again or fill the form manually.');
      } finally {
        btn.textContent = defaultLabel;
      }
    });
  }

  /** Replaces the placeholder <option>s with real groups from the API. Returns true if any were found. */
  async function populateGroupOptions(selectEl) {
    if (!selectEl) return false;
    const { api, utils } = window.AISplitwise;
    try {
      const groups = await api.get('/groups');
      if (!Array.isArray(groups) || !groups.length) {
        selectEl.innerHTML = '<option value="">No groups yet</option>';
        return false;
      }
      selectEl.innerHTML = groups.map((g) => `<option value="${g.id}">${g.name}</option>`).join('');
      return true;
    } catch (err) {
      return false; // leave the static demo options in place if the API call fails
    }
  }

  /** Fills "Paid by" with only the members of the currently selected group. Returns [{id, name}]. */
  async function populatePaidByOptions(groupSelectEl, paidbySelectEl) {
    if (!paidbySelectEl) return [];
    const groupId = groupSelectEl ? groupSelectEl.value : '';
    if (!groupId) {
      paidbySelectEl.innerHTML = '<option value="">Select a group first</option>';
      return [];
    }
    const { api } = window.AISplitwise;
    try {
      const group = await api.get(`/groups/${groupId}`);
      const members = Array.isArray(group.members) ? group.members : [];
      if (!members.length) {
        paidbySelectEl.innerHTML = '<option value="">No members in this group</option>';
        return [];
      }
      paidbySelectEl.innerHTML = members.map((m) => `<option value="${m.id}">${m.name}</option>`).join('');
      return members;
    } catch (err) {
      paidbySelectEl.innerHTML = '<option value="">Could not load members</option>';
      return [];
    }
  }

  function collect(form) {
    const { utils, splitEditor } = window.AISplitwise;
    const byId = (id) => (document.getElementById(id) || {}).value;
    const radioContainer = document.getElementById('splitTypeRadios');
    const rowsContainer = document.getElementById('splitInputsContainer');
    const paidBy = byId('paidby');
    const splitType = splitEditor.getSelectedType(radioContainer);

    const personalBox = document.getElementById('isPersonal');

    return {
      description: (byId('desc') || '').trim(),
      amount: byId('amount'),
      date: byId('date'),
      groupId: byId('group'),
      category: byId('category'),
      isPersonal: !!(personalBox && personalBox.checked),
      // paidBy now always comes from a real group member's id (populated by
      // populatePaidByOptions), but keep the guard as a safety net.
      paidBy: utils.isValidObjectId(paidBy) ? paidBy : undefined,
      splitType,
      splits: splitType === 'equally' ? undefined : splitEditor.getSplitInputs(rowsContainer),
    };
  }

  /** Toggles group/paid-by/split (and the "repeat" option) based on the "personal expense" checkbox. */
  function wirePersonalToggle(isRecurringBox, recurringOptions) {
    const personalBox = document.getElementById('isPersonal');
    const groupField = document.getElementById('groupField');
    const paidbyField = document.getElementById('paidbyField');
    const splitField = document.getElementById('splitField');
    const recurringField = isRecurringBox ? isRecurringBox.closest('.field') : null;
    if (!personalBox) return;

    function apply() {
      const personal = personalBox.checked;
      if (groupField) groupField.style.display = personal ? 'none' : '';
      if (paidbyField) paidbyField.style.display = personal ? 'none' : '';
      if (splitField) splitField.style.display = personal ? 'none' : '';
      if (recurringField) recurringField.style.display = personal ? 'none' : '';
      if (personal && isRecurringBox) {
        isRecurringBox.checked = false;
        if (recurringOptions) recurringOptions.style.display = 'none';
      }
    }

    personalBox.addEventListener('change', apply);
    apply();
  }

  function prefillFromScan() {
    const raw = sessionStorage.getItem('aisw_scanned_expense');
    if (!raw) return;
    try {
      const scanned = JSON.parse(raw);
      const descEl = document.getElementById('desc');
      const amountEl = document.getElementById('amount');
      const categoryEl = document.getElementById('category');
      if (descEl && scanned.merchant) descEl.value = scanned.merchant;
      if (amountEl && scanned.total) amountEl.value = scanned.total;
      if (categoryEl && scanned.category) {
        const match = Array.from(categoryEl.options).find((o) => o.text === scanned.category);
        if (match) categoryEl.value = match.value;
      }
    } catch (e) {
      /* ignore malformed session data */
    } finally {
      sessionStorage.removeItem('aisw_scanned_expense');
    }
  }
})();