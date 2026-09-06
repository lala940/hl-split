/**
 * common/pushNotifications.js
 *
 * Call window.AISplitwise.push.enable() from a button click (e.g. a
 * "Enable push notifications" toggle in settings.html) — browsers require
 * a direct user gesture before they'll show the permission prompt, so
 * this deliberately isn't run automatically on page load.
 *
 * Usage:
 *   <button id="enablePushBtn">Enable push notifications</button>
 *   <script>
 *     document.getElementById('enablePushBtn').addEventListener('click', () => {
 *       window.AISplitwise.push.enable();
 *     });
 *   </script>
 */
(function () {
  function ensureNamespace() {
    window.AISplitwise = window.AISplitwise || {};
    return window.AISplitwise;
  }

  function isSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  // Push subscription keys must be delivered as a Uint8Array, but the
  // server's VAPID public key comes over the wire as a URL-safe base64
  // string — this is the standard conversion every Web Push tutorial uses.
  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  async function enable() {
    const { api, toast } = window.AISplitwise;

    if (!isSupported()) {
      toast.error("This browser doesn't support push notifications.");
      return false;
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      toast.info('Notifications permission was not granted.');
      return false;
    }

    try {
      const { publicKey } = await api.get('/push/public-key');
      const registration = await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true, // required by Chrome: every push must show a visible notification
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      await api.post('/push/subscribe', subscription.toJSON());
      toast.success('Push notifications enabled on this device.');
      return true;
    } catch (err) {
      toast.error(err.message || 'Could not enable push notifications.');
      return false;
    }
  }

  async function disable() {
    const { api, toast } = window.AISplitwise;
    if (!isSupported()) return;

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (!subscription) return;

      await api.post('/push/unsubscribe', { endpoint: subscription.endpoint });
      await subscription.unsubscribe();
      toast.success('Push notifications disabled on this device.');
    } catch (err) {
      toast.error(err.message || 'Could not disable push notifications.');
    }
  }

  /** Reflects whether this device currently has an active push subscription — for a settings-page toggle to initialize its checked state. */
  async function isEnabled() {
    if (!isSupported()) return false;
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      return !!subscription;
    } catch (err) {
      return false;
    }
  }

  ensureNamespace().push = { enable, disable, isEnabled, isSupported };
})();