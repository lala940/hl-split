/**
 * groups/createGroup.js — wires up views/create-group.html
 * Expects: #gname, #gtype, #currency selects/inputs, and an email input
 * inside .input-icon for adding members one at a time.
 */
(function () {
  document.addEventListener('DOMContentLoaded', () => {
    const { auth, api, toast, loader, utils } = window.AISplitwise;
    auth.requireAuth();

    const form = document.querySelector('.receipt-card form');
    if (!form) return;

    const memberInput = form.querySelector('.input-icon input[type="email"]');
    const memberList = form.querySelector('.badge')?.parentElement;
    const members = [];

    if (memberInput) {
      memberInput.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const email = memberInput.value.trim();
        if (!email) return;
        if (!utils.validateEmail(email)) { toast.error('Enter a valid email address.'); return; }
        if (members.includes(email)) { toast.info('Already added.'); return; }
        members.push(email);
        renderMembers();
        memberInput.value = '';
      });
    }

    function renderMembers() {
      if (!memberList) return;
      memberList.innerHTML = members.map((email) =>
        `<span class="badge">${email} <a href="#" data-remove="${email}" style="color:inherit;">&times;</a></span>`
      ).join('');
      memberList.querySelectorAll('[data-remove]').forEach((el) => {
        el.addEventListener('click', (e) => {
          e.preventDefault();
          const email = el.getAttribute('data-remove');
          const idx = members.indexOf(email);
          if (idx > -1) members.splice(idx, 1);
          renderMembers();
        });
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = (document.getElementById('gname') || {}).value?.trim() || '';
      const type = (document.getElementById('gtype') || {}).value || 'Other';
      const currency = (document.getElementById('currency') || {}).value || 'INR';

      if (!name) { toast.error('Give the group a name.'); return; }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      loader.show('Creating group…');

      try {
        const group = await api.post('/groups', { name, type, currency, members });
        toast.success(`"${name}" is ready.`);
        window.location.href = 'group-details.html?id=' + (group && group.id ? group.id : '');
      } catch (err) {
        toast.error(err.message || 'Could not create the group. Please try again.');
      } finally {
        loader.hide();
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  });
})();
