/**
 * trips/tripPlanner.js — wires up views/trip-planner.html
 * Handles the "new trip" form and renders the trip list as cards linking
 * through to trip-details.html?id=...
 */
(function () {
  function safeEscapeHtml(str) {
    const u = window.AISplitwise && window.AISplitwise.utils;
    if (u && typeof u.escapeHtml === 'function') return u.escapeHtml(str);
    if (str === null || str === undefined) return '';
    return String(str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const { auth } = window.AISplitwise;
    auth.requireAuth();

    await populateGroupOptions();
    await loadTrips();

    const form = document.getElementById('tripForm');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const { api, toast, loader } = window.AISplitwise;

      const title = document.getElementById('ttitle').value.trim();
      const destination = document.getElementById('tdestination').value.trim();
      const startDate = document.getElementById('tstart').value;
      const endDate = document.getElementById('tend').value;
      const budget = document.getElementById('tbudget').value;
      const groupId = document.getElementById('tgroup').value;
      const description = document.getElementById('tdesc').value.trim();

      if (!title) { toast.error('Give your trip a title.'); return; }
      if (!destination) { toast.error('Where are you headed?'); return; }
      if (!startDate || !endDate) { toast.error('Pick both start and end dates.'); return; }
      if (new Date(endDate) < new Date(startDate)) { toast.error('End date cannot be before start date.'); return; }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      loader.show('Creating trip…');

      try {
        const trip = await api.post('/trips', {
          title,
          destination,
          startDate,
          endDate,
          budget: budget ? Number(budget) : 0,
          groupId: groupId || undefined,
          description: description || undefined,
        });
        toast.success('Trip created.');
        form.reset();
        window.location.href = `trip-details.html?id=${trip.id}`;
      } catch (err) {
        toast.error(err.message || 'Could not create this trip.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  });

  async function populateGroupOptions() {
    const selectEl = document.getElementById('tgroup');
    if (!selectEl) return;
    const { api } = window.AISplitwise;
    try {
      const groups = await api.get('/groups');
      if (Array.isArray(groups) && groups.length) {
        selectEl.innerHTML = '<option value="">Personal trip</option>' +
          groups.map((g) => `<option value="${safeEscapeHtml(g.id)}">${safeEscapeHtml(g.name)}</option>`).join('');
      }
    } catch (err) {
      /* leave the "Personal trip" default option in place */
    }
  }

  async function loadTrips() {
    const { api } = window.AISplitwise;
    const container = document.querySelector('[data-list="trips"]');
    if (!container) return;

    try {
      const trips = await api.get('/trips');
      renderTrips(trips);
    } catch (err) {
      container.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:20px 0;">Couldn't load your trips. Try refreshing the page.</p>`;
    }
  }

  function renderTrips(trips) {
    const { utils } = window.AISplitwise;
    const esc = safeEscapeHtml;
    const container = document.querySelector('[data-list="trips"]');
    if (!container) return;

    if (!Array.isArray(trips) || !trips.length) {
      container.innerHTML = `<div class="card"><p class="mb-0 muted" style="text-align:center; padding:20px 0;">No trips yet &mdash; create one on the left to start planning.</p></div>`;
      return;
    }

    container.innerHTML = trips.map((t) => {
      const cover = t.coverPhoto
        ? `<div class="trip-cover" style="background-image:url('${esc(t.coverPhoto)}')"></div>`
        : `<div class="trip-cover trip-cover-empty">No photos yet</div>`;
      const dateRange = `${utils.formatDate(t.startDate)} &ndash; ${utils.formatDate(t.endDate)}`;
      return `
        <a class="trip-card mb-0" href="trip-details.html?id=${esc(t.id)}" style="display:block; margin-bottom:16px;">
          ${cover}
          <div class="trip-body">
            <div class="flex between center">
              <h3 class="mb-0">${esc(t.title)}</h3>
              <span class="badge badge-${esc(t.status)}">${esc(t.status)}</span>
            </div>
            <p class="mb-0 hint" style="color:var(--ink-soft); font-size:.85rem;">${esc(t.destination)}</p>
            <p class="trip-dates mb-0">${dateRange}</p>
          </div>
        </a>
      `;
    }).join('');
  }
})();
