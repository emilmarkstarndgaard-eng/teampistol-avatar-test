import {$, rpc, elem} from './shared.js';

const eventId = new URLSearchParams(location.search).get('id');
const section = $('overnightSection');
const rowsContainer = $('overnightRows');
const message = $('overnightMessage');
const saveButton = $('overnightSave');
const formatDate = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('da-DK', {weekday:'long', day:'numeric', month:'long', timeZone:'UTC'});
let current = [];
let pending = false;

async function refresh() {
  if (pending || !eventId) return;
  const rows = await rpc('my_overnight_choices', {p_event_id:eventId});
  current = rows || [];
  rowsContainer.replaceChildren();
  if (!current.length) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  const required = current[0].accommodation_mode === 'required';
  $('overnightIntro').textContent = required
    ? 'Fælles overnatning er obligatorisk på disse nætter. Kontakt træneren, hvis du har brug for en undtagelse.'
    : 'Fælles overnatning er frivillig. Du kan vælge ja eller nej for hver nat. Manglende svar tæller ikke som nej.';
  for (const row of current) {
    const label = elem('label');
    label.className = 'overnight-choice';
    const title = elem('strong', `${formatDate(row.night_date)} → næste dag`);
    label.append(title);
    if (required) {
      label.append(elem('span', row.my_response === 'no' ? 'Undtaget af træner' : 'Fælles overnatning'));
    } else {
      const select = elem('select');
      select.dataset.night = row.night_date;
      select.setAttribute('aria-label', `Fælles overnatning ${row.night_date}`);
      for (const [value, text] of [
        ['', 'Ikke besvaret'],
        ['yes', 'Ja, jeg ønsker fælles overnatning'],
        ['no', 'Nej, jeg arrangerer selv overnatning']
      ]) select.add(new Option(text, value));
      select.value = row.my_response || '';
      if (row.response_deadline && Date.now() > Date.parse(row.response_deadline)) {
        select.disabled = true;
      }
      label.append(select);
    }
    rowsContainer.append(label);
  }
  saveButton.hidden = required;
  message.textContent = '';
}

saveButton.addEventListener('click', async () => {
  if (pending) return;
  pending = true;
  saveButton.disabled = true;
  try {
    const selects = [...rowsContainer.querySelectorAll('select')];
    // An unanswered night remains unanswered. Only send explicit yes/no changes.
    const changed = selects.filter(select => select.value && select.value !== (current.find(r => r.night_date === select.dataset.night)?.my_response || ''));
    for (const select of changed) {
      await rpc('set_my_overnight_response', {
        p_event_id:eventId,
        p_night_date:select.dataset.night,
        p_response:select.value
      });
    }
    message.textContent = changed.length ? 'Overnatningsvalget er gemt.' : 'Ingen nye ændringer.';
  } catch (error) {
    message.textContent = `Kunne ikke gemme overnatningsvalget: ${error.message}`;
  } finally {
    pending = false;
    saveButton.disabled = false;
  }
});

// Existing registration.js owns the session registration. Refresh the overnight
// section after its registration/update request has had time to complete.
document.addEventListener('teampistol:registration-updated', () => refresh().catch(error => {message.textContent = error.message;}));
$('confirm')?.addEventListener('click', () => {
  setTimeout(() => refresh().catch(error => {message.textContent = error.message;}), 1200);
  setTimeout(() => refresh().catch(() => {}), 3000);
});
refresh().catch(error => {message.textContent = `Overnatning kunne ikke indlæses: ${error.message}`;});
