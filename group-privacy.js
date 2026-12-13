import { $, rpc } from './shared.js';

function policyDraft(groupName, contact = {}) {
  return [
    'Privatlivspolitik for ' + groupName,
    'Hvem har ansvaret for dine oplysninger?',
    (contact.controller_name || '[Dataansvarliges fulde navn]') + ' er dataansvarlig for gruppens behandling af dine oplysninger.',
    contact.postal_address || '[Postadresse]',
    'Kontakt: ' + (contact.contact_email || '[Gruppens e-mailadresse]'),
    'Hvilke oplysninger bruger vi, og hvorfor?',
    'Vi bruger Performio til [beskriv gruppens formål, fx medlemsadministration, træning og aktiviteter]. Vi registrerer [angiv de relevante oplysninger], som vi får fra [angiv kilderne]. Vores behandlingsgrundlag er [angiv grundlaget for hvert formål].',
    'Hvem har adgang til oplysningerne?',
    'Vi giver adgang til [angiv roller og modtagere] i det omfang, det er nødvendigt for deres opgaver. [Beskriv eventuelle databehandlere, videregivelser og overførsler uden for EU/EØS.]',
    'Hvor længe gemmer vi oplysningerne?',
    'Vi opbevarer oplysningerne i [angiv slettefrister eller kriterier for opbevaring].',
    'Dine rettigheder',
    'Skriv til os, hvis du vil bede om indsigt eller rettelse. Afhængigt af vores behandling kan du også bede om sletning eller begrænsning, gøre indsigelse, trække et eventuelt samtykke tilbage eller bede om at få oplysninger udleveret. Du kan klage til Datatilsynet på https://www.datatilsynet.dk/.',
    'Du kan læse om Performios egen behandling på https://performio.dk/privacy.html.',
  ].join('\n\n');
}

export function setupGroupPrivacy(roster) {
  const groups = new Map(roster.map(row => [row.group_id, row.group_name]));
  if (!groups.size) return;

  const panel = $('groupPrivacyPanel');
  const group = $('privacyGroup');
  const form = $('groupPrivacyForm');
  const status = $('privacyStatus');
  const link = $('groupPrivacyLink');
  const draftPanel = $('groupPrivacyDraftPanel');
  const draft = $('groupPrivacyDraft');
  const draftStatus = $('groupPrivacyDraftStatus');
  let loadVersion = 0;

  function showDraft(groupId, contact) {
    draft.value = policyDraft(groups.get(groupId), contact);
    draftStatus.textContent = '';
    draftPanel.hidden = false;
  }

  $('copyGroupPrivacyDraft').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(draft.value);
      draftStatus.textContent = 'Udkastet er kopieret.';
    } catch {
      draft.focus();
      draft.select();
      draftStatus.textContent = 'Teksten er markeret. Du kan nu kopiere den.';
    }
  });

  function showLink(groupId) {
    link.href = 'privacy.html?' + new URLSearchParams({ group: groupId });
    link.hidden = false;
  }

  async function load() {
    const groupId = group.value;
    const version = ++loadVersion;
    form.hidden = true;
    draftPanel.hidden = true;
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
      showDraft(groupId, contact || undefined);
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
      const contact = {
        controller_name: data.get('controller').trim(),
        postal_address: data.get('address').trim(),
        contact_email: data.get('email').trim()
      };
      await rpc('save_group_privacy_contact', {
        p_group_id: groupId,
        p_controller_name: contact.controller_name,
        p_postal_address: contact.postal_address,
        p_contact_email: contact.contact_email
      });
      showDraft(groupId, contact);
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
