/**
 * settings/settings.js — wires up views/settings.html
 * Persists notification toggles, currency/language preferences and
 * two-factor auth as soon as they're changed (no separate save button
 * in the current markup), and handles the danger-zone delete flow.
 */
(function () {
  // The visible label text doesn't match the User.settings schema field
  // names 1:1 (e.g. "Two-factor authentication" needs to save as
  // twoFactorEnabled, not two_factor_authentication). Without this map,
  // the generic slug() below produced a key the backend's Mongoose
  // schema didn't recognise, so it was silently dropped on save —
  // every toggle on this page looked like it worked but never actually
  // persisted.
  const SETTINGS_KEY_MAP = {
    'Email notifications': 'emailNotifications',
    'WhatsApp reminders': 'whatsappReminders',
    'Weekly AI spending digest': 'weeklyDigest',
    'Budget alerts': 'budgetAlerts',
    'Two-factor authentication': 'twoFactorEnabled',
    'Default currency': 'currency',
    'Language': 'language',
  };

  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, api, toast, loader } = window.AISplitwise;
    auth.requireAuth();

    await populateCurrentSettings();

    // Every toggle row is: <div class="flex between center"><span>Label</span><label><input type="checkbox">
    document.querySelectorAll('input[type="checkbox"]').forEach((box) => {
      const label = box.closest('.flex.between')?.querySelector('span')?.textContent?.trim() || 'preference';
      box.addEventListener('change', async () => {
        try {
          await api.patch('/users/me/settings', { [slug(label)]: box.checked });
          toast.success(`${label} ${box.checked ? 'enabled' : 'disabled'}.`);
        } catch (err) {
          box.checked = !box.checked; // revert on failure
          toast.error(err.message || `Could not update "${label}".`);
        }
      });
    });

    document.querySelectorAll('select').forEach((select) => {
      const labelEl = select.closest('.field')?.querySelector('label');
      const label = labelEl ? labelEl.textContent.trim() : 'preference';
      select.addEventListener('change', async () => {
        try {
          await api.patch('/users/me/settings', { [slug(label)]: select.value });
          toast.success(`${label} updated.`);
        } catch (err) {
          toast.error(err.message || `Could not update "${label}".`);
        }
      });
    });

    const deleteBtn = Array.from(document.querySelectorAll('button')).find(b => /delete account/i.test(b.textContent));
    if (deleteBtn) {
      deleteBtn.addEventListener('click', async () => {
        const confirmed = confirm('This permanently deletes your account and all data. Are you sure?');
        if (!confirmed) return;
        const typed = prompt('Type DELETE to confirm.');
        if (typed !== 'DELETE') { toast.info('Account deletion cancelled.'); return; }

        loader.show('Deleting account…');
        try {
          await api.del('/users/me');
          toast.success('Account deleted.');
          auth.logout('index.html');
        } catch (err) {
          toast.error(err.message || 'Could not delete your account.');
        } finally {
          loader.hide();
        }
      });
    }
  });

  // Loads the user's actual saved settings so the page reflects reality
  // instead of always showing the hardcoded defaults baked into the HTML.
  async function populateCurrentSettings() {
    const { api } = window.AISplitwise;
    try {
      const user = await api.get('/users/me');
      const settings = user && user.settings ? user.settings : {};

      const REVERSE_MAP = {
        emailNotifications: 'Email notifications',
        whatsappReminders: 'WhatsApp reminders',
        weeklyDigest: 'Weekly AI spending digest',
        budgetAlerts: 'Budget alerts',
        twoFactorEnabled: 'Two-factor authentication',
      };

      document.querySelectorAll('input[type="checkbox"]').forEach((box) => {
        const label = box.closest('.flex.between')?.querySelector('span')?.textContent?.trim();
        const key = Object.keys(REVERSE_MAP).find((k) => REVERSE_MAP[k] === label);
        if (key && settings[key] != null) box.checked = !!settings[key];
      });

      const currencySelect = document.getElementById('currency');
      if (currencySelect && settings.currency) currencySelect.value = settings.currency;

      const languageSelect = document.querySelector('select#language, select[id*="language" i]');
      if (languageSelect && settings.language) languageSelect.value = settings.language;
    } catch (err) {
      console.warn('Could not load current settings:', err.message);
    }
  }

  function slug(label) {
    return SETTINGS_KEY_MAP[label] || label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  }
})();