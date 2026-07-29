/**
 * common/auth.js
 * Session storage + route guarding.
 * Exposes window.AISplitwise.auth
 */
(function () {
  const TOKEN_KEY = 'aisw_token';
  const USER_KEY = 'aisw_user';

  function saveSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user || {}));
  }

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function getCurrentUser() {
    try {
      return JSON.parse(localStorage.getItem(USER_KEY)) || null;
    } catch (e) {
      return null;
    }
  }

  function isLoggedIn() {
    return !!getToken();
  }

  /** Call on protected pages (dashboard, groups, etc.) */
  function requireAuth(redirectTo) {
    if (!isLoggedIn()) {
      window.location.href = redirectTo || 'login.html';
    }
  }

  /** Call on login/register pages so a logged-in user skips straight past them. */
  function redirectIfAuthed(redirectTo) {
    if (isLoggedIn()) {
      window.location.href = redirectTo || 'dashboard.html';
    }
  }

  function logout(redirectTo) {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    window.location.href = redirectTo || 'login.html';
  }

  window.AISplitwise = window.AISplitwise || {};
  window.AISplitwise.auth = {
    saveSession,
    getToken,
    getCurrentUser,
    isLoggedIn,
    requireAuth,
    redirectIfAuthed,
    logout,
  };
})();

// =========================================================================
// ⬇️ फ़ाइल में सबसे नीचे जोड़ा गया डायनामिक एवतार और फ़ोटो लॉजिक ⬇️
// =========================================================================
function updateAvatarWithInitials() {
  const navAvatar = document.getElementById('navAvatar');
  const userAvatar = document.getElementById('userAvatar');
  
  // 1. सबसे पहले चेक करें कि क्या यूजर ने कोई प्रोफाइल फोटो अपलोड करके सेव की है
  const savedPhoto = localStorage.getItem('savedUserAvatar');
  
  if (savedPhoto) {
    // अगर फोटो मिलती है, तो उसे गोल फॉर्मेट में दिखाने के लिए HTML इमेज तैयार करें
    const imgHTML = `<img src="${savedPhoto}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 50%;">`;
    
    // वर्तमान पेज पर जो भी एवतार उपलब्ध हो (कोने वाला या प्रोफाइल वाला), वहां फोटो सेट करें
    if (navAvatar) navAvatar.innerHTML = imgHTML;
    if (userAvatar) userAvatar.innerHTML = imgHTML;
    return; // फोटो मिल गई और सेट हो गई, इसलिए नीचे शॉर्ट फॉर्म बनाने का कोड रन नहीं होगा
  }

  // 2. अगर लोकल स्टोरेज में फोटो नहीं है, तब नाम का शॉर्ट फॉर्म (SL/HR) दिखाने वाला लॉजिक चलेगा
  const currentUser = window.AISplitwise.auth.getCurrentUser();
  if (!currentUser || !currentUser.name) return;

  const loggedInUserName = currentUser.name; 
  const parts = loggedInUserName.trim().split(/\s+/);
  let initials = "--";
  
  if (parts.length === 1) {
    initials = parts[0].substring(0, 2).toUpperCase();
  } else if (parts.length > 1) {
    initials = (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  // अगर फोटो नहीं है, तो अक्षरों का शॉर्ट फॉर्म ही स्क्रीन पर दिखेगा
  if (navAvatar) navAvatar.innerText = initials;
  if (userAvatar) userAvatar.innerText = initials;
}

// जैसे ही कोई भी HTML पेज (Dashboard, Group, Expense आदि) लोड हो, यह कोड तुरंत रन हो जाए
document.addEventListener("DOMContentLoaded", updateAvatarWithInitials);
setTimeout(updateAvatarWithInitials, 200);