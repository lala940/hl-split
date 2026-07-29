/**
 * profile/profile.js — wires up views/profile.html
 * Loads the current user into the form and saves edits.
 */
(function () {
  document.addEventListener('DOMContentLoaded', async () => {
    const { auth, api, toast, loader, utils } = window.AISplitwise;
    auth.requireAuth();

    const cached = auth.getCurrentUser();
    if (cached) fill(cached);

    try {
      const fresh = await api.get('/users/me');
      fill(fresh);
    } catch (err) {
      console.warn('Could not refresh profile:', err.message);
    }

    const saveBtn = Array.from(document.querySelectorAll('button')).find(b => /save changes/i.test(b.textContent));
    if (saveBtn) {
      saveBtn.addEventListener('click', async () => {
        const payload = {
          name: (document.getElementById('name') || {}).value?.trim(),
          email: (document.getElementById('email') || {}).value?.trim(),
          phone: (document.getElementById('phone') || {}).value?.trim(),
          upiId: (document.getElementById('upi') || {}).value?.trim(),
        };
        if (payload.email && !utils.validateEmail(payload.email)) {
          toast.error('Enter a valid email address.');
          return;
        }
        saveBtn.disabled = true;
        loader.show('Saving profile…');
        try {
          const updated = await api.put('/users/me', payload);
          auth.saveSession(auth.getToken(), updated);
          toast.success('Profile updated.');
          
          // नाम अपडेट होते ही मुख्य हेडिंग को तुरंत रिफ्रेश करें
          const nameHeading = document.getElementById('profileDisplayName');
          if (nameHeading && updated.name) nameHeading.textContent = updated.name;
          
          // फ़ोटो को दोबारा सिंक करें
          syncProfilePhotoEverywhere();
        } catch (err) {
          toast.error(err.message || 'Could not save your profile.');
        } finally {
          loader.hide();
          saveBtn.disabled = false;
        }
      });
    }

    // ❌ डायरेक्ट गैलरी खोलने वाला पुराना 'photoBtn' वाला कोड यहाँ से पूरी तरह हटा दिया गया है।
    // अब पूरा फोटो मैनेजमेंट HTML फ़ाइल के अंदर लिखे मॉडर्न मॉडल (Modal) से चलेगा।
  });

  function fill(user) {
    if (!user) return;
    const set = (id, val) => { const el = document.getElementById(id); if (el && val != null) el.value = val; };
    set('name', user.name);
    set('email', user.email);
    set('phone', user.phone);
    set('upi', user.upiId);

    // नाम सेट करना (Loading... को हटाने के लिए फिक्स)
    const nameHeading = document.getElementById('profileDisplayName');
    if (nameHeading && user.name) nameHeading.textContent = user.name;
    
    const emailParagraph = document.getElementById('profileDisplayEmail');
    if (emailParagraph && user.email) emailParagraph.textContent = user.email;

    // अगर लोकल स्टोरेज में फोटो नहीं है, तभी नाम का शॉर्ट फॉर्म दिखाएं
    if (!localStorage.getItem('savedUserAvatar')) {
      const userAvatar = document.getElementById('userAvatar');
      const navAvatar = document.getElementById('navAvatar');
      const parts = user.name.trim().split(/\s+/);
      let initials = "--";
      if (parts.length === 1) initials = parts[0].substring(0, 2).toUpperCase();
      else if (parts.length > 1) initials = (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
      
      if (userAvatar) userAvatar.textContent = initials;
      if (navAvatar) navAvatar.textContent = initials;
    } else {
      // अगर फोटो है, तो उसे तुरंत रेंडर करें
      syncProfilePhotoEverywhere();
    }
  }
})();

// --- प्रोफ़ाइल पेज पर फ़ोटो को कोने में सिंक करने का पक्का फिक्स ---
function syncProfilePhotoEverywhere() {
  const savedPhoto = localStorage.getItem('savedUserAvatar');
  if (savedPhoto) {
    const imgHTML = `<img src="${savedPhoto}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 50%;">`;
    
    const userAvatar = document.getElementById('userAvatar');
    const navAvatar = document.getElementById('navAvatar');
    
    if (userAvatar) userAvatar.innerHTML = imgHTML;
    if (navAvatar) navAvatar.innerHTML = imgHTML;
  }
}

// पेज लोड और डेटा रेंडर के बाद सिंक रन करें
document.addEventListener("DOMContentLoaded", syncProfilePhotoEverywhere);
setTimeout(syncProfilePhotoEverywhere, 400);