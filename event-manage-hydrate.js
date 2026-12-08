import {$, eventDetail, rpc} from './shared.js';

const zone = 'Europe/Copenhagen';
const formatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', hourCycle:'h23', hour12:false
});
function dateText(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('Ugyldigt tidspunkt fra databasen.');
  const parts = formatter.formatToParts(date);
  const get = type => parts.find(p => p.type === type)?.value;
  return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')}`;
}
function put(id, value) {
  const element = $(id);
  if (!element) throw new Error(`Feltet ${id} findes ikke på administrationssiden.`);
  // Do not overwrite edits made while asynchronous requests are pending.
  if (element.dataset.userEdited === 'true') return;
  element.value = value ?? '';
}
const fields = ['basicTitle','basicDescription','basicLocation','basicStart','basicEnd','basicDeadline'];
for (const id of fields) {
  const input = $(id);
  input?.addEventListener('input', () => { input.dataset.userEdited = 'true'; });
}
function report(message) {
  const target = $('basicSaveStatus') || $('status');
  if (target) target.textContent = message;
}
async function hydrate() {
  try {
    const activity = await eventDetail();
    put('basicTitle', activity.title);
    put('basicDescription', activity.description);
    put('basicStart', dateText(activity.starts_at));
    put('basicEnd', dateText(activity.ends_at));
    put('basicDeadline', dateText(activity.registration_deadline));
    report('');
    try {
      put('basicLocation', await rpc('get_event_location', {p_event_id:activity.id}));
    } catch (error) {
      report('Grundoplysninger indlæst, men stedet kunne ikke hentes: '+error.message);
    }
  } catch (error) {
    report('Kunne ikke indlæse aktivitetens oplysninger: '+error.message);
  }
}
hydrate();
