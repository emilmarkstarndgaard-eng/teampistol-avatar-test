import {activityDates} from './activity-dates.js';
import { $, rpc, eventDetail, coachGroups, elem } from './shared.js';

const eventId = new URLSearchParams(location.search).get('id');
const overview = $('coachOvernightOverview');
const datePicker = $('coachOvernightDate');
const body = $('coachOvernightNights');
const status = $('coachOvernightStatus');
const categories = [
  {value:'yes', label:'Fælles overnatning', subtotal:'staying_together'},
  {value:'no', label:'Egen overnatning', subtotal:'staying_independently'},
  {value:'unknown', label:'Mangler svar', subtotal:'unanswered'}
];
const dateLabel = new Intl.DateTimeFormat('da-DK',{
  weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'
});
let selectableNights;
let nights = [];
let people = [];
let saving = false;

if (eventId) $('back').href = 'event.html?id=' + encodeURIComponent(eventId);

function renderNight() {
  const night = nights.find(row=>row.night_date===datePicker.value);
  const totals = $('coachOvernightTotals');
  totals.replaceChildren();
  body.replaceChildren();
  if (!night) return;

  for (const {value,label,subtotal} of categories) {
    const cell = elem('div',null,value==='unknown' && Number(night[subtotal]) ? 'booking-missing' : null);
    cell.append(elem('dt',label),elem('dd',night[subtotal] ?? 0));
    totals.append(cell);
  }

  const participants = people.filter(row=>row.night_date===night.night_date);
  for (const {value,label} of categories) {
    const rows = participants.filter(row=>statusOf(row)===value);
    if (!rows.length) continue;
    const section = elem('section',null,'booking-category');
    const list = elem('ul');
    list.append(...rows.map(row=>participant(row,night.night_date)));
    section.append(elem('h2',label),list);
    body.append(section);
  }
  if (!participants.length) body.append(elem('p','Ingen deltagersvar for denne nat.'));
}

function statusOf(row) {
  return ['yes','no'].includes(row.effective_response) ? row.effective_response : 'unknown';
}

function participant(row, nightDate) {
  const item = elem('li');
  const heading = elem('div',null,'booking-person-heading');
  const overridden = row.response_source === 'coach_override';
  heading.append(elem('strong',row.athlete_name));
  if (overridden) heading.append(elem('span','Ændret af træner'));

  const editor = elem('details',null,'booking-person-editor');
  const summary = elem('summary','Redigér svar');
  summary.setAttribute('aria-label','Redigér svar for ' + row.athlete_name);
  const form = elem('form');
  const label = elem('label','Overnatning');
  const select = elem('select');
  for (const {value,label} of categories) {
    if (value !== 'unknown') select.add(new Option(label,value));
  }
  select.add(new Option('Følg deltagerens svar',''));
  select.value = overridden ? row.effective_response : '';
  const save = elem('button','Gem svar');
  save.type = 'submit';
  label.append(select);
  form.append(label,save);
  editor.append(summary,form);
  item.append(heading,editor);

  form.onsubmit = async event => {
    event.preventDefault();
    if (saving) return;
    saving = true;
    datePicker.disabled = select.disabled = save.disabled = true;
    status.textContent = '';
    let saved = false;
    try {
      await rpc('set_overnight_override',{
        p_event_id:eventId,p_night_date:nightDate,p_person_id:row.person_id,p_response:select.value || null,p_reason:null
      });
      saved = true;
      await loadNights();
      status.textContent = 'Svaret er gemt for ' + row.athlete_name + '.';
    } catch (error) {
      status.textContent = saved ? 'Svaret er gemt. Genindlæs siden for at opdatere oversigten.'
        : 'Svaret kunne ikke gemmes: ' + error.message;
    } finally {
      saving = false;
      datePicker.disabled = select.disabled = save.disabled = false;
    }
  };
  return item;
}

async function loadNights() {
  const [totals, details] = await Promise.all([
    rpc('coach_overnight_booking_overview',{p_event_id:eventId}),
    rpc('coach_overnight_booking_details',{p_event_id:eventId})
  ]);
  nights = (totals || []).filter(night=>selectableNights.has(night.night_date)).sort((a,b)=>a.night_date.localeCompare(b.night_date));
  people = details || [];
  const previous = datePicker.value;
  datePicker.replaceChildren(...nights.map(n=>new Option(dateLabel.format(new Date(n.night_date + 'T12:00:00Z')),n.night_date)));
  if (nights.some(n=>n.night_date===previous)) datePicker.value = previous;
  overview.hidden = !nights.length;
  status.textContent = nights.length ? '' : 'Der er endnu ikke oprettet fælles overnatning for aktiviteten.';
  renderNight();
}

datePicker.onchange = () => {
  status.textContent = '';
  renderNight();
};

async function start() {
  if (!eventId) {
    status.textContent = 'Åbn bestillingsoversigten fra en aktivitet.';
    return;
  }
  const event = await eventDetail();
  if (!(await coachGroups()).has(event.group_id)) {
    status.textContent = 'Du har ikke adgang til aktivitetens bestillingsoversigt.';
    return;
  }
  $('bookingActivity').textContent = event.title || '';
  $('bookingActivity').hidden = !event.title;
  selectableNights = new Set(activityDates(event).slice(0,-1));
  await loadNights();
}

start().catch(error=>{status.textContent = 'Bestillingsoversigten kunne ikke indlæses: ' + error.message;});
