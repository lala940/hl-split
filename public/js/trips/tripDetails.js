/**
 * trips/tripDetails.js — wires up views/trip-details.html
 * Loads one trip by ?id=..., and handles hotels, transport tickets,
 * and the photo gallery (upload / delete / set-as-cover).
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

  let tripId = null;
  let currentTrip = null;

  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, utils, toast } = window.AISplitwise;
    auth.requireAuth();

    tripId = utils.getQueryParam('id');
    if (!tripId) {
      toast.error('No trip selected.');
      window.location.href = 'trip-planner.html';
      return;
    }

    await loadTrip();
    wireForms();
  });

  async function loadTrip() {
    const { api, toast } = window.AISplitwise;
    try {
      currentTrip = await api.get(`/trips/${tripId}`);
      renderTrip(currentTrip);
    } catch (err) {
      toast.error(err.message || 'Could not load this trip.');
    }
  }

  function renderTrip(trip) {
    const { utils } = window.AISplitwise;
    const esc = safeEscapeHtml;

    document.title = `${trip.title} · HL Split`;
    document.getElementById('tripTitle').textContent = trip.title;
    document.getElementById('tripMeta').innerHTML =
      `${esc(trip.destination)} &middot; ${utils.formatDate(trip.startDate)} &ndash; ${utils.formatDate(trip.endDate)} ` +
      `<span class="badge badge-${esc(trip.status)}">${esc(trip.status)}</span>`;
    document.getElementById('tripStatus').value = trip.status;
    document.getElementById('tripTotalCost').textContent = utils.formatCurrency(trip.totalCost || 0);
    document.getElementById('tripBudget').textContent = utils.formatCurrency(trip.budget || 0);
    document.getElementById('tripDescription').textContent = trip.description || 'No notes added yet.';

    renderHotels(trip.hotels || []);
    renderTransports(trip.transports || []);
    renderPhotos(trip.photos || [], trip.coverPhoto || '');
  }

  function wireForms() {
    const { api, toast, loader } = window.AISplitwise;

    document.getElementById('tripStatus').addEventListener('change', async (e) => {
      try {
        currentTrip = await api.put(`/trips/${tripId}`, { status: e.target.value });
        renderTrip(currentTrip);
        toast.success('Status updated.');
      } catch (err) {
        toast.error(err.message || 'Could not update status.');
      }
    });

    document.getElementById('deleteTripBtn').addEventListener('click', async () => {
      if (!confirm('Delete this trip? This cannot be undone.')) return;
      try {
        await api.del(`/trips/${tripId}`);
        toast.success('Trip deleted.');
        window.location.href = 'trip-planner.html';
      } catch (err) {
        toast.error(err.message || 'Could not delete this trip.');
      }
    });

    document.getElementById('hotelForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('hname').value.trim();
      if (!name) { toast.error('Enter a hotel name.'); return; }

      const payload = {
        name,
        address: document.getElementById('haddress').value.trim(),
        checkIn: document.getElementById('hcheckin').value || undefined,
        checkOut: document.getElementById('hcheckout').value || undefined,
        bookingRef: document.getElementById('hbooking').value.trim(),
        cost: Number(document.getElementById('hcost').value) || 0,
        notes: document.getElementById('hnotes').value.trim(),
      };

      loader.show('Adding hotel…');
      try {
        currentTrip = await api.post(`/trips/${tripId}/hotels`, payload);
        renderTrip(currentTrip);
        e.target.reset();
        toast.success('Hotel added.');
      } catch (err) {
        toast.error(err.message || 'Could not add this hotel.');
      } finally {
        loader.hide();
      }
    });

    document.getElementById('transportForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const from = document.getElementById('tfrom').value.trim();
      const to = document.getElementById('tto').value.trim();
      if (!from || !to) { toast.error('Enter both "from" and "to".'); return; }

      const payload = {
        mode: document.getElementById('tmode').value,
        operator: document.getElementById('toperator').value.trim(),
        from,
        to,
        departureAt: document.getElementById('tdeparture').value || undefined,
        arrivalAt: document.getElementById('tarrival').value || undefined,
        bookingRef: document.getElementById('tbooking').value.trim(),
        seat: document.getElementById('tseat').value.trim(),
        cost: Number(document.getElementById('tcost').value) || 0,
      };

      loader.show('Adding ticket…');
      try {
        currentTrip = await api.post(`/trips/${tripId}/transport`, payload);
        renderTrip(currentTrip);
        e.target.reset();
        toast.success('Ticket added.');
      } catch (err) {
        toast.error(err.message || 'Could not add this ticket.');
      } finally {
        loader.hide();
      }
    });

    document.getElementById('photoInput').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;

      const formData = new FormData();
      files.forEach((f) => formData.append('tripPhotos', f));

      loader.show('Uploading photos…');
      try {
        currentTrip = await api.upload(`/trips/${tripId}/photos`, formData);
        renderTrip(currentTrip);
        toast.success(`${files.length} photo(s) added.`);
      } catch (err) {
        toast.error(err.message || 'Could not upload these photos.');
      } finally {
        loader.hide();
        e.target.value = '';
      }
    });
  }

  function renderHotels(hotels) {
    const { utils } = window.AISplitwise;
    const esc = safeEscapeHtml;
    const container = document.querySelector('[data-list="hotels"]');
    if (!container) return;

    if (!hotels.length) {
      container.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:16px 0;">No hotels added yet.</p>`;
      return;
    }

    container.innerHTML = hotels.map((h) => {
      const dates = (h.checkIn || h.checkOut)
        ? `${h.checkIn ? utils.formatDate(h.checkIn) : '?'} &rarr; ${h.checkOut ? utils.formatDate(h.checkOut) : '?'}`
        : '';
      return `
        <div class="item-row" data-hotel-id="${esc(h._id)}">
          <div class="flex between">
            <div>
              <strong>${esc(h.name)}</strong>
              ${h.address ? `<div class="meta">${esc(h.address)}</div>` : ''}
              ${dates ? `<div class="meta">${dates}</div>` : ''}
              ${h.bookingRef ? `<div class="meta">Ref: ${esc(h.bookingRef)}</div>` : ''}
              ${h.notes ? `<div class="meta">${esc(h.notes)}</div>` : ''}
            </div>
            <div style="text-align:right;">
              <div class="amount">${utils.formatCurrency(h.cost || 0)}</div>
              <button type="button" class="btn btn-danger btn-sm mt-8 hotel-del-btn" data-hotel-id="${esc(h._id)}">Remove</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.hotel-del-btn').forEach((btn) => {
      btn.addEventListener('click', () => deleteHotel(btn.getAttribute('data-hotel-id')));
    });
  }

  function renderTransports(transports) {
    const { utils } = window.AISplitwise;
    const esc = safeEscapeHtml;
    const container = document.querySelector('[data-list="transports"]');
    if (!container) return;

    if (!transports.length) {
      container.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:16px 0;">No tickets added yet.</p>`;
      return;
    }

    container.innerHTML = transports.map((t) => {
      const times = (t.departureAt || t.arrivalAt)
        ? `${t.departureAt ? utils.formatDate(t.departureAt, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '?'} &rarr; ${t.arrivalAt ? utils.formatDate(t.arrivalAt, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '?'}`
        : '';
      return `
        <div class="item-row" data-transport-id="${esc(t._id)}">
          <div class="flex between">
            <div>
              <span class="badge">${esc(t.mode)}</span>
              <strong style="margin-left:6px;">${esc(t.from)} &rarr; ${esc(t.to)}</strong>
              ${t.operator ? `<div class="meta">${esc(t.operator)}</div>` : ''}
              ${times ? `<div class="meta">${times}</div>` : ''}
              ${t.bookingRef ? `<div class="meta">Ref: ${esc(t.bookingRef)}${t.seat ? ` &middot; Seat ${esc(t.seat)}` : ''}</div>` : ''}
            </div>
            <div style="text-align:right;">
              <div class="amount">${utils.formatCurrency(t.cost || 0)}</div>
              <button type="button" class="btn btn-danger btn-sm mt-8 transport-del-btn" data-transport-id="${esc(t._id)}">Remove</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.transport-del-btn').forEach((btn) => {
      btn.addEventListener('click', () => deleteTransport(btn.getAttribute('data-transport-id')));
    });
  }

  function renderPhotos(photos, coverPhoto) {
    const esc = safeEscapeHtml;
    const container = document.querySelector('[data-list="photos"]');
    if (!container) return;

    if (!photos.length) {
      container.innerHTML = `<p class="mb-0 muted" style="text-align:center; padding:16px 0; grid-column:1/-1;">No photos yet &mdash; add some above.</p>`;
      return;
    }

    container.innerHTML = photos.map((p) => `
      <div class="photo-thumb ${p.url === coverPhoto ? 'is-cover' : ''}" data-photo-id="${esc(p._id)}">
        <img src="${esc(p.url)}" alt="${esc(p.caption || 'Trip photo')}" loading="lazy">
        <button type="button" class="photo-cover-btn" data-url="${esc(p.url)}" title="Set as cover photo">${p.url === coverPhoto ? '&#9733; Cover' : 'Set cover'}</button>
        <button type="button" class="photo-del" data-photo-id="${esc(p._id)}" title="Delete photo">&times;</button>
      </div>
    `).join('');

    container.querySelectorAll('.photo-del').forEach((btn) => {
      btn.addEventListener('click', () => deletePhoto(btn.getAttribute('data-photo-id')));
    });
    container.querySelectorAll('.photo-cover-btn').forEach((btn) => {
      btn.addEventListener('click', () => setCoverPhoto(btn.getAttribute('data-url')));
    });
  }

  async function deleteHotel(hotelId) {
    const { api, toast, loader } = window.AISplitwise;
    if (!confirm('Remove this hotel?')) return;
    loader.show('Removing…');
    try {
      currentTrip = await api.del(`/trips/${tripId}/hotels/${hotelId}`);
      renderTrip(currentTrip);
    } catch (err) {
      toast.error(err.message || 'Could not remove this hotel.');
    } finally {
      loader.hide();
    }
  }

  async function deleteTransport(transportId) {
    const { api, toast, loader } = window.AISplitwise;
    if (!confirm('Remove this ticket?')) return;
    loader.show('Removing…');
    try {
      currentTrip = await api.del(`/trips/${tripId}/transport/${transportId}`);
      renderTrip(currentTrip);
    } catch (err) {
      toast.error(err.message || 'Could not remove this ticket.');
    } finally {
      loader.hide();
    }
  }

  async function deletePhoto(photoId) {
    const { api, toast, loader } = window.AISplitwise;
    if (!confirm('Delete this photo?')) return;
    loader.show('Deleting photo…');
    try {
      currentTrip = await api.del(`/trips/${tripId}/photos/${photoId}`);
      renderTrip(currentTrip);
    } catch (err) {
      toast.error(err.message || 'Could not delete this photo.');
    } finally {
      loader.hide();
    }
  }

  async function setCoverPhoto(url) {
    const { api, toast, loader } = window.AISplitwise;
    loader.show('Updating cover photo…');
    try {
      currentTrip = await api.put(`/trips/${tripId}/cover-photo`, { url });
      renderTrip(currentTrip);
    } catch (err) {
      toast.error(err.message || 'Could not set cover photo.');
    } finally {
      loader.hide();
    }
  }
})();
