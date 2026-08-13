/**
 * expenses/splitEditor.js — shared by add-expense.html and edit-expense.html
 *
 * Renders per-member input rows for the "By amount / By percentage / By
 * shares" split types (there's nothing to render for "Equally" — every
 * member just gets an equal cut, computed server-side).
 *
 * Usage:
 *   const editor = window.AISplitwise.splitEditor;
 *   editor.wire({
 *     radioContainer: document.getElementById('splitTypeRadios'),
 *     rowsContainer: document.getElementById('splitInputsContainer'),
 *     hintEl: document.getElementById('splitHint'),
 *     getMembers: () => currentMembers,   // [{ id, name }]
 *     getAmount: () => Number(document.getElementById('amount').value) || 0,
 *   });
 *   // ...later, on submit:
 *   const splitType = editor.getSelectedType(radioContainer);
 *   const splits = editor.getSplitInputs(rowsContainer);
 */
(function () {
  function ensureNamespace() {
    window.AISplitwise = window.AISplitwise || {};
    return window.AISplitwise;
  }

  const HINTS = {
    equally: 'Split equally between all members of this group.',
    'by amount': "Enter the exact amount each member owes — it must add up to the total.",
    'by percentage': "Enter each member's percentage — it must add up to 100%.",
    'by shares': "Enter each member's relative share, e.g. 2:1:1 for one person paying double.",
  };

  const UNIT_LABEL = { 'by amount': '₹', 'by percentage': '%', 'by shares': 'shares' };

  function getSelectedType(radioContainer) {
    const checked = radioContainer && radioContainer.querySelector('input[name="split"]:checked');
    return checked ? checked.value : 'equally';
  }

  /** existingValues: optional { [userId]: number } to prefill (used when editing). */
  function renderRows(rowsContainer, members, splitType, existingValues) {
    if (!rowsContainer) return;
    if (splitType === 'equally' || !Array.isArray(members) || !members.length) {
      rowsContainer.innerHTML = '';
      return;
    }
    const unit = UNIT_LABEL[splitType] || '';
    rowsContainer.innerHTML = members.map((m) => {
      const existing = existingValues && existingValues[m.id] != null ? existingValues[m.id] : '';
      return `
        <div class="flex gap-8 center mt-8" data-split-row data-user-id="${m.id}">
          <span style="flex:1; font-size:.85rem;">${m.name}</span>
          <input type="number" min="0" step="0.01" class="split-value-input" style="max-width:110px;" placeholder="${unit === '₹' ? '0.00' : '0'}" value="${existing}">
          <span class="muted mono" style="font-size:.72rem; width:48px;">${unit}</span>
        </div>`;
    }).join('');
  }

  function getSplitInputs(rowsContainer) {
    if (!rowsContainer) return [];
    return Array.from(rowsContainer.querySelectorAll('[data-split-row]')).map((row) => ({
      userId: row.getAttribute('data-user-id'),
      value: Number(row.querySelector('.split-value-input').value) || 0,
    }));
  }

  /** Client-side sanity check mirroring the backend's rules — for a fast error, not a security boundary. */
  function validate(splitType, splitInputs, totalAmount) {
    if (splitType === 'equally') return null;
    if (!splitInputs.length) return 'Enter a split value for each member.';

    const sum = splitInputs.reduce((s, i) => s + i.value, 0);
    if (splitType === 'by amount' && Math.abs(sum - totalAmount) > 0.01) {
      return `Split amounts (${sum.toFixed(2)}) must add up to the total (${Number(totalAmount).toFixed(2)}).`;
    }
    if (splitType === 'by percentage' && Math.abs(sum - 100) > 0.5) {
      return `Split percentages (${sum.toFixed(1)}%) must add up to 100%.`;
    }
    if (splitType === 'by shares' && sum <= 0) {
      return 'At least one member needs a positive number of shares.';
    }
    return null;
  }

  /** Wires the radio group so changing split type re-renders the rows and hint automatically. */
  function wire({ radioContainer, rowsContainer, hintEl, getMembers, initialType, initialValues }) {
    if (!radioContainer) return;

    function refresh() {
      const type = getSelectedType(radioContainer);
      renderRows(rowsContainer, getMembers ? getMembers() : [], type, type === initialType ? initialValues : null);
      if (hintEl) hintEl.textContent = HINTS[type] || '';
    }

    radioContainer.querySelectorAll('input[name="split"]').forEach((radio) => {
      radio.addEventListener('change', refresh);
    });

    refresh();
    return refresh; // callers can force a re-render (e.g. after the group/members change) by calling this again
  }

  ensureNamespace().splitEditor = { renderRows, getSplitInputs, getSelectedType, validate, wire, HINTS };
})();