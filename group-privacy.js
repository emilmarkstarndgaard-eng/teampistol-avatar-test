import { $, rpc } from './shared.js';

export function setupGroupPrivacy(roster) {
  const groups = new Map(roster.map(row => [row.group_id, row.group_name]));
  if (!groups.size) return;

  const panel = $('groupPrivacyPanel');
  const group = $('privacyGroup');
  const form = $('groupPrivacyForm');
  const status = $('privacyStatus');
  const link = $('groupPrivacyLink');
  let loadVersion = 0;

  function showLink(groupId) {
    link.href = 'privacy.html?' + new URLSearchParams({ group: groupId });
    link.hidden = false;
  }

  async function load() {
    const groupId = group.value;
    const version = ++loadVersion;
    form.hidden = true;
    link.hidden = true;
    form.reset();
    status.textContent = 'Henter kontaktoplysninger…';
    try {
      const [contact] = await rpc('admin_group_privacy_contact', { p_group_id: groupId });
      if (version !== loadVersion) return;
      if (contact?.controller_name) {
        form.elements.controller.value = contact.controller_name;
        form.elements.address.value = contact.postal_address;
        form.elements.email.value = contact.contact_email;
        showLink(groupId);
      }
      status.textContent = 'Når du gemmer, kan oplysningerne ses uden login via gruppens kontaktlink.';
      form.hidden = false;
    } catch (error) {
      if (version === loadVersion) status.textContent = 'Kontaktoplysningerne kunne ikke hentes. ' + error.message;
    }
  }

  group.replaceChildren(...Array.from(groups, ([id, name]) => new Option(name, id)));
  panel.hidden = false;
  group.addEventListener('change', load);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const groupId = group.value;
    const data = new FormData(form);
    const button = form.querySelector('button');
    group.disabled = button.disabled = true;
    try {
      await rpc('save_group_privacy_contact', {
        p_group_id: groupId,
        p_controller_name: data.get('controller').trim(),
        p_postal_address: data.get('address').trim(),
        p_contact_email: data.get('email').trim()
      });
      showLink(groupId);
      status.textContent = 'Kontaktoplysningerne er gemt.';
    } catch (error) {
      status.textContent = 'Kontaktoplysningerne kunne ikke gemmes. ' + error.message;
    } finally {
      group.disabled = button.disabled = false;
    }
  });
  panel.addEventListener('toggle', () => {
    if (panel.open && loadVersion === 0) load();
  });
}
