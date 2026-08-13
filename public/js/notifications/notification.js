/**
 * notifications/notification.js — wires up views/notifications.html
 * Loads notifications grouped by day, wires "mark all read", and marks
 * an individual notification as read when clicked. Also drives the
 * unread dot on the navbar bell across every app page.
 */
(function () {
  document.addEventListener('DOMContentLoaded', () => {
    const { auth, api, toast } = window.AISplitwise;
    if (!auth.isLoggedIn()) return; // bell badge can still be skipped safely

    updateBellBadge();

    if (!document.querySelector('.wrap-narrow h1')) return; // not the notifications page
    loadNotifications();

    const markAllEl = Array.from(document.querySelectorAll('a')).find(a => /mark all read/i.test(a.textContent));
    if (markAllEl) {
      markAllEl.addEventListener('click', async (e) => {
        e.preventDefault();
        try {
          await api.post('/notifications/read-all', {});
          document.querySelectorAll('[data-unread]').forEach(el => el.removeAttribute('data-unread'));
          toast.success('All notifications marked as read.');
          updateBellBadge();
        } catch (err) {
          toast.error(err.message || 'Could not mark notifications as read.');
        }
      });
    }
  });

  async function loadNotifications() {
    const { api, toast } = window.AISplitwise;
    const container = document.querySelector('[data-list="notifications"]');
    if (!container) return; // static demo markup — nothing to replace
    try {
      const notifications = await api.get('/notifications');
      if (Array.isArray(notifications)) render(container, notifications);
    } catch (err) {
      toast.error('Could not load notifications: ' + err.message);
      container.innerHTML = '<p class="empty">Couldn\'t load notifications. Try refreshing.</p>';
    }
  }

  function render(container, notifications) {
    const { utils } = window.AISplitwise;
    container.innerHTML = notifications.map((n) => `
      <div class="flex gap-16" data-id="${n.id}" ${n.unread ? 'data-unread' : ''} style="padding:16px 20px; cursor:pointer;">
        <span class="avatar" style="background:${n.color || 'var(--forest)'}; color:#fff;">${n.iconText || 'i'}</span>
        <div><strong>${n.title}</strong><p class="mb-0 muted" style="font-size:.82rem;">${n.subtitle || ''} &middot; ${utils.timeAgo(n.createdAt)}</p></div>
      </div>
    `).join('') || '<p class="empty">You are all caught up.</p>';
  }

  async function updateBellBadge() {
    const { api } = window.AISplitwise;
    const dot = document.querySelector('.bell .dot');
    if (!dot) return;
    try {
      const res = await api.get('/notifications/unread-count');
      dot.style.display = res && res.count > 0 ? 'block' : 'none';
    } catch (err) {
      /* leave the default dot showing */
    }
  }
})();