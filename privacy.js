import { $, q, sb } from './shared.js';

const teamPistolGroupId = '10000000-0000-4000-8000-000000000001';

async function showPrivacyContact() {
  const status = $('privacyPageStatus');
  const group = new URLSearchParams(location.search).get('group');
  if (!group) return;
  status.hidden = false;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(group)) {
    status.textContent = 'Brug privatlivslinket fra din gruppe for at se gruppens oplysninger.';
    return;
  }
  status.textContent = 'Henter gruppens kontaktoplysninger…';
  try {
    const [contact] = await q(sb.schema('public').rpc('public_group_privacy_contact', { p_group_id: group }));
    if (!contact) {
      status.textContent = 'Gruppens kontaktoplysninger er ikke tilgængelige.';
      return;
    }
    $('privacyGroupName').textContent = contact.group_name;
    $('privacyAddress').textContent = contact.controller_name + '\n' + contact.postal_address;
    const email = $('privacyEmail');
    email.textContent = contact.contact_email;
    email.href = 'mailto:' + encodeURIComponent(contact.contact_email).replace('%40', '@');
    $('privacyContact').hidden = false;
    $('groupPrivacyPolicy').hidden = false;
    $('teamPistolPrivacy').hidden = group.toLowerCase() !== teamPistolGroupId;
    status.hidden = true;
  } catch {
    status.textContent = 'Kontaktoplysningerne kunne ikke hentes. Prøv igen senere.';
  }
}

showPrivacyContact();
