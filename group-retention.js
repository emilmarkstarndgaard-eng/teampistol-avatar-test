import { setupProfileDeletionRequests } from './profile-deletion-requests.js';
import { $, elem, rpc } from './shared.js';
import { formatDate } from './display-dates.js';

export async function setupGroupRetention() {
  if (!await rpc('can_review_group_retention')) return;
  const panel = $('retentionPanel');
  const reload = $('reloadRetention');
  const cases = $('retentionCases');
  const status = $('retentionStatus');
  let loaded = false;

  async function load(message = '') {
    reload.disabled = true;
    cases.replaceChildren();
    status.textContent = 'Henter sletningssager…';
    try {
      const rows = await rpc('list_group_retention_cases');
      loaded = true;
      status.textContent = message || (rows.length ? '' : 'Der er ingen sletningssager til godkendelse.');
      for (const row of rows) {
        const card = elem('section', null, 'subpanel');
        card.append(elem('h3', row.full_name), elem('p', row.group_name + ' · På pause siden ' + formatDate(row.paused_since)));
        const approve = elem('button', 'Godkend sletning', 'danger');
        approve.type = 'button';
        approve.addEventListener('click', async () => {
          if (!confirm('Afslut medlemskabet for ' + row.full_name + ' i ' + row.group_name + ' og slet gruppens atletaftale og interne noter?')) return;
          approve.disabled = true;
          reload.disabled = true;
          try {
            const completed = await rpc('approve_group_retention_case', { p_case_id: row.id });
            await load(completed ? 'Medlemskabet er afsluttet, og gruppedataene er slettet.' : 'Sagen er bortfaldet. Der blev ikke slettet gruppedata.');
          } catch (error) {
            status.textContent = 'Sletningen kunne ikke gennemføres. ' + error.message;
            approve.disabled = false;
            reload.disabled = false;
          }
        });
        card.append(approve);
        cases.append(card);
      }
    } catch (error) {
      status.textContent = 'Sletningssagerne kunne ikke hentes. ' + error.message;
    } finally {
      reload.disabled = false;
    }
  }

  reload.addEventListener('click', () => load());
  panel.addEventListener('toggle', () => {
    if (panel.open && !loaded && !reload.disabled) load();
  });
  setupProfileDeletionRequests(panel);
  panel.hidden = false;
  if (location.hash === '#retentionPanel') {
    panel.open = true;
    panel.scrollIntoView();
  }
}
