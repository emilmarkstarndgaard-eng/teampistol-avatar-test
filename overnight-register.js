import {$, rpc, elem} from './shared.js';

const eventId = new URLSearchParams(location.search).get('id');
const section = $('overnightRegistration');
const choices = $('overnightChoices');
const hint = $('overnightHint');
const saveButton = $('saveOvernight');
const status = $('status');

async function refreshOvernight() {
  // SQL 149 only returns nights for registered/selected participants.
  const rows = await rpc('my_overnight_choices', {p_event_id: eventId});
  choices.replaceChildren();
  if (!rows?.length) {
    section.hidden = true;
    return;
  }
  const mode = rows[0].accommodation_mode;
  section.hidden = false;
  hint.textContent = mode === 'required'
    ? 'Fælles overnatning er obligatorisk på de viste nætter. Kontakt træneren ved undtagelser.'
    : 'Fælles overnatning er frivillig. Du kan svare ja eller nej pr. nat. Ubesvarede nætter tæller ikke som nej.';
  for (const row of rows) {
    const label = elem('label');
    label.style.display = 'block';
    label.textContent = `${row.night_date} `;
    if (mode === 'required') {
      label.append(elem('strong', row.my_response === 'no' ? 'Undtaget af træner' : 'Fælles overnatning'));
    } else {
      const select = elem('select');
      select.dataset.night = row.night_date;
      for (const [value, text] of [
        ['', 'Ikke besvaret'],
        ['yes', 'Ja, fælles overnatning'],
        ['no', 'Nej, jeg arrangerer selv']
      ]) select.add(new Option(text, value));
      select.value = row.my_response || '';
      label.append(select);
    }
    choices.append(label);
  }
  saveButton.hidden = mode !== 'optional';
}

saveButton.addEventListener('click', async () => {
  saveButton.disabled = true;
  try {
    const selected = [...choices.querySelectorAll('select')].filter(x => x.value);
    for (const input of selected) {
      await rpc('set_my_overnight_response', {
        p_event_id: eventId,
        p_night_date: input.dataset.night,
        p_response: input.value
      });
    }
    status.textContent = 'Overnatningsvalg gemt.';
    await refreshOvernight();
  } catch (error) {
    status.textContent = `Kunne ikke gemme overnatningsvalg: ${error.message}`;
  } finally {
    saveButton.disabled = false;
  }
});

document.addEventListener('teampistol:registration-updated', () => {
  refreshOvernight().catch(error => {
    status.textContent = `Kunne ikke indlæse overnatningsvalg: ${error.message}`;
  });
});

refreshOvernight().catch(error => {
  status.textContent = `Kunne ikke indlæse overnatningsvalg: ${error.message}`;
});
