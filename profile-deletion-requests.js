import { $, elem, rpc, sb } from './shared.js';
import { formatDateTime } from './display-dates.js';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function setupProfileDeletionRequests(panel) {
  const lookup = $('profileDeletionLookup');
  const input = $('profileDeletionId');
  const verify = $('profileDeletionVerify');
  const status = $('profileDeletionStatus');
  const list = $('profileDeletionRequests');
  let selected = null;

  function clearSelection() {
    selected = null;
    verify.reset();
    verify.hidden = true;
  }

  async function refresh() {
    const rows = await rpc('list_verified_profile_deletion_requests');
    list.replaceChildren();
    for (const row of rows) {
      const verified = row.verified_at !== null;
      const item = elem('li', verified ? row.full_name + ' · Verificeret ' + formatDateTime(row.verified_at)
        : row.full_name + ' · ' + row.person_id);
      const execute = elem('button', verified ? 'Slet profil permanent' : 'Genoptag oprydning', 'danger');
      execute.type = 'button';
      execute.addEventListener('click', async () => {
        if (verified && !confirm('Slet hele profilen for ' + row.full_name + ' permanent?')) return;
        execute.disabled = withdraw.disabled = true;
        try {
          const { data, error } = await sb.functions.invoke('tp-profile-deletion', { body: { personId: row.person_id } });
          await refresh();
          if (error) {
            const detail = await error.context?.json?.().catch(() => null);
            throw new Error(detail?.error || 'Sletningen kunne ikke gennemføres. Prøv igen.');
          }
          if (!data?.completed) throw new Error('Sletningen kunne ikke bekræftes.');
          status.textContent = 'Profilen og dens login er slettet.';
        } catch (error) {
          status.textContent = error.message;
          execute.disabled = withdraw.disabled = false;
        }
      });
      const withdraw = elem('button', 'Fjern anmodning', 'secondary');
      withdraw.type = 'button';
      withdraw.addEventListener('click', async () => {
        if (!confirm('Fjern anmodningen vedrørende ' + row.full_name + '?')) return;
        withdraw.disabled = true;
        try {
          await rpc('withdraw_profile_deletion_request', { p_person_id: row.person_id });
          await refresh();
          status.textContent = 'Anmodningen er fjernet.';
        } catch (error) {
          status.textContent = error.message;
          withdraw.disabled = false;
        }
      });
      item.append(document.createTextNode(' '), execute);
      if (verified) item.append(withdraw);
      list.append(item);
    }
    if (!rows.length) list.append(elem('li', 'Ingen registrerede anmodninger.'));
  }

  input.addEventListener('input', clearSelection);
  lookup.addEventListener('submit', async event => {
    event.preventDefault();
    clearSelection();
    const id = input.value.trim().toLowerCase();
    if (!uuid.test(id)) {
      status.textContent = 'Indtast et gyldigt Performio-id.';
      return;
    }
    const button = lookup.querySelector('button');
    input.disabled = button.disabled = true;
    try {
      const [person] = await rpc('preview_profile_deletion_request', { p_person_id: id });
      if (!person || person.verified_at) {
        status.textContent = person ? 'Anmodningen er allerede registreret.' : 'Der er ingen profil, der kan vælges med det id.';
        return;
      }
      selected = person;
      $('profileDeletionName').textContent = person.full_name;
      verify.hidden = false;
      status.textContent = '';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      input.disabled = button.disabled = false;
    }
  });

  verify.addEventListener('submit', async event => {
    event.preventDefault();
    if (!selected || !$('profileDeletionConfirmed').checked) return;
    const button = verify.querySelector('button');
    button.disabled = true;
    input.disabled = lookup.querySelector('button').disabled = true;
    try {
      await rpc('record_verified_profile_deletion_request', { p_person_id: selected.person_id });
      clearSelection();
      lookup.reset();
      await refresh();
      status.textContent = 'Den verificerede anmodning er registreret.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
      input.disabled = lookup.querySelector('button').disabled = false;
    }
  });

  panel.addEventListener('toggle', () => {
    if (panel.open) refresh().catch(error => { status.textContent = error.message; });
  });
}
