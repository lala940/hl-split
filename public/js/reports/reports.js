/**
 * reports/reports.js — wires up views/reports.html
 * Handles the "generate a report" form and lists past reports with
 * working download links.
 */
(function () {
  document.addEventListener('DOMContentLoaded', async () => {
    const { auth } = window.AISplitwise;
    auth.requireAuth();

    await populateGroupOptions(document.getElementById('rgroup'));
    wireGenerateForm();
    loadPastReports();
  });

  /** Replaces the placeholder <option>s with real groups from the API. */
  async function populateGroupOptions(selectEl) {
    if (!selectEl) return;
    const { api } = window.AISplitwise;
    try {
      const groups = await api.get('/groups');
      const options = [
        '<option value="all">All groups</option>',
        '<option value="personal">Personal expenses</option>',
        '<option value="everything">Groups + personal</option>',
      ].concat((groups || []).map((g) => `<option value="${g.id}">${g.name}</option>`));
      selectEl.innerHTML = options.join('');
    } catch (err) {
      // Groups failed to load — personal reports don't need groups, so still offer them.
      selectEl.innerHTML = '<option value="personal">Personal expenses</option>';
    }
  }

  function wireGenerateForm() {
    const { api, toast, loader } = window.AISplitwise;
    const form = document.querySelector('.card form');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const groupSelect = document.getElementById('rgroup');
      const from = document.getElementById('from');
      const to = document.getElementById('to');
      const format = document.getElementById('format');

      if (from && to && from.value && to.value && from.value > to.value) {
        toast.error('"From" date must be before "to" date.');
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      loader.show('Generating report…');

      try {
        const report = await api.post('/reports', {
          groupId: groupSelect ? groupSelect.value : 'all',
          from: from ? from.value : null,
          to: to ? to.value : null,
          format: format ? format.value : 'PDF statement',
        });
        if (report && report.expenseCount === 0) {
          toast.info('Report ready, but there were no expenses in this period.');
        } else {
          toast.success('Report ready.');
        }
        if (report && report.downloadUrl) window.open(report.downloadUrl, '_blank');
        loadPastReports();
      } catch (err) {
        toast.error(err.message || 'Could not generate this report.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  async function loadPastReports() {
    const { api, toast, utils } = window.AISplitwise;
    const table = document.querySelectorAll('.receipt-card table')[0];
    if (!table) return;
    try {
      const reports = await api.get('/reports');
      if (!Array.isArray(reports)) return;
      table.innerHTML = reports.map((r) => `
        <tr>
          <td><strong>${r.title}</strong><br><span class="muted" style="font-size:.78rem;">Generated ${utils.formatDate(r.createdAt)}</span></td>
          <td style="text-align:right;"><a href="${r.downloadUrl}" class="btn btn-ghost btn-sm" target="_blank" rel="noopener">Download</a></td>
        </tr>
      `).join('') || '<tr><td class="empty" colspan="2">No reports generated yet.</td></tr>';
    } catch (err) {
      console.warn('Past reports unavailable:', err.message);
      table.innerHTML = '<tr><td class="empty" colspan="2">Couldn\'t load reports. Try refreshing.</td></tr>';
    }
  }
})();