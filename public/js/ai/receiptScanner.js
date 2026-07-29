/**
 * ai/receiptScanner.js — wires up views/receipt-scanner.html
 * Handles the drag-and-drop / file-picker upload, sends the image to
 * the AI scanning endpoint, renders the itemised result, and hands the
 * parsed total off to Add Expense via sessionStorage.
 */
(function () {
  document.addEventListener('DOMContentLoaded', () => {
    const { auth, api, toast, loader, utils } = window.AISplitwise;
    auth.requireAuth();

    const dropZone = document.querySelector('.card[style*="dashed"]');
    const chooseBtn = dropZone ? dropZone.querySelector('button') : null;
    const useBtn = Array.from(document.querySelectorAll('a.btn')).find(a => /use this/i.test(a.textContent));
    const rescanBtn = Array.from(document.querySelectorAll('button')).find(b => /re-scan/i.test(b.textContent));

    let fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*,.pdf';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);

    let lastScan = null;

    if (chooseBtn) chooseBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      if (fileInput.files[0]) scanFile(fileInput.files[0]);
    });

    if (dropZone) {
      ['dragover', 'dragleave', 'drop'].forEach((evt) => {
        dropZone.addEventListener(evt, (e) => e.preventDefault());
      });
      dropZone.addEventListener('drop', (e) => {
        const file = e.dataTransfer.files[0];
        if (file) scanFile(file);
      });
    }

    if (rescanBtn) rescanBtn.addEventListener('click', () => fileInput.click());

    if (useBtn) {
      useBtn.addEventListener('click', (e) => {
        if (!lastScan) return; // let the link fall through to the demo page
        e.preventDefault();
        sessionStorage.setItem('aisw_scanned_expense', JSON.stringify(lastScan));
        window.location.href = 'add-expense.html';
      });
    }

    async function scanFile(file) {
      const formData = new FormData();
      formData.append('receipt', file);

      loader.show('Reading receipt with AI…');
      try {
        const result = await api.upload('/receipts/scan', formData);
        lastScan = result;
        renderResult(result);
        toast.success(`${result.items ? result.items.length : 0} items read.`);
      } catch (err) {
        toast.error(err.message || 'Could not read that receipt. Try a clearer photo.');
      } finally {
        loader.hide();
      }
    }

    function renderResult(result) {
      const card = document.querySelector('.receipt-card');
      if (!card || !result) return;

      const meta = card.querySelector('.receipt-meta');
      if (meta) meta.innerHTML = `<span>${(result.merchant || 'RECEIPT').toUpperCase()}</span><span>${utils.formatDate(result.date || new Date())}</span>`;

      const table = card.querySelector('table');
      if (table && Array.isArray(result.items)) {
        table.innerHTML = result.items.map((item) =>
          `<tr><td>${item.name}</td><td class="mono" style="text-align:right;">${utils.formatCurrency(item.price)}</td></tr>`
        ).join('');
      }

      const stampEl = card.querySelector('.stamp-ai');
      const totalEl = card.querySelector('.amount-lg');
      if (stampEl) stampEl.textContent = `✓ ${(result.items || []).length} items read`;
      if (totalEl) totalEl.textContent = utils.formatCurrency(result.total);
    }
  });
})();
