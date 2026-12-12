import { $, rpc, eventDetail, coachGroups, elem, date, person } from './shared.js';
import { activityDateKey, readDateTime, use24HourInput } from './activity-dates.js';

const labels = {
  pending:'Afventer svar', confirmed:'Bekræftet', declined:'Deltager ikke', expired:'Svarfrist udløbet'
};
const root = $('eventPreregistration');

function notice(text) {
  $('preregistrationStatus').textContent = text;
}

function heading() {
  root.replaceChildren(elem('h2','Forhåndstilmelding'),elem('p',null));
  root.lastElementChild.id = 'preregistrationStatus';
  root.lastElementChild.setAttribute('role','status');
  root.hidden = false;
}

function field(label,control) {
  const wrapper = elem('label',label);
  wrapper.append(control);
  return wrapper;
}

async function renderCoach(event) {
  const [roster,invites,participants] = await Promise.all([
    rpc('my_coach_roster'),
    rpc('event_preregistration_status',{p_event_id:event.id}),
    rpc('coach_event_all_participants',{p_event_id:event.id})
  ]);
  heading();
  if (event.visibility!=='open' || Date.parse(event.starts_at)<=Date.now()) {
    notice('Forhåndstilmelding kan bruges til en offentliggjort aktivitet, der endnu ikke er startet.');
    return;
  }
  const unavailable = new Set([
    ...invites.filter(row=>['pending','confirmed'].includes(row.status)).map(row=>row.person_id),
    ...participants.filter(row=>['registered','selected'].includes(row.shooter_registration_status)).map(row=>row.person_id)
  ]);
  const available = roster.filter(row=>row.group_id===event.group_id&&!unavailable.has(row.athlete_id))
    .sort((a,b)=>a.full_name.localeCompare(b.full_name,'da'));
  if (!available.length) {
    notice('Der er ingen skytter at forhåndstilmelde.');
    return;
  }
  const form = elem('form');
  const picker = elem('select');
  picker.required = true;
  picker.replaceChildren(new Option('Vælg skytte',''),...available.map(row=>new Option(row.full_name,row.athlete_id)));
  const day = elem('input');
  day.type = 'date';
  day.required = true;
  day.min = activityDateKey(Date.now());
  day.max = activityDateKey(event.starts_at);
  const time = use24HourInput(elem('input'));
  time.required = true;
  const submit = elem('button','Forhåndstilmeld skytte');
  submit.type = 'submit';
  form.append(field('Skytte',picker),field('Svarfrist, dato',day),field('Svarfrist, dansk tid',time),submit);
  form.onsubmit = async ev=>{
    ev.preventDefault();
    submit.disabled = true;
    try {
      await rpc('coach_preregister_athlete',{p_event_id:event.id,p_person_id:picker.value,p_reply_by:readDateTime(day,time)});
      const previousDeadline = [day.value,time.value];
      await renderCoach(event);
      const inputs = root.querySelectorAll('input');
      if (inputs.length) [inputs[0].value,inputs[1].value] = previousDeadline;
      notice('Skytten er forhåndstilmeldt og har fået en notifikation.');
    } catch (error) {
      notice(error.message);
    } finally {
      submit.disabled = false;
    }
  };
  root.append(form);
}

async function renderAthlete(event) {
  const rows = await rpc('event_preregistration_status',{p_event_id:event.id});
  const me = await person();
  const invitation = rows.find(row=>row.person_id===me.id);
  if (!invitation) return;
  heading();
  notice(labels[invitation.status]+(invitation.status==='pending'?' · Svar senest '+date(invitation.reply_by):''));
  if (invitation.status!=='pending') return;
  const accept = elem('button','Bekræft deltagelse');
  const decline = elem('button','Deltager ikke','secondary');
  accept.type = decline.type = 'button';
  for (const [button,answer] of [[accept,true],[decline,false]]) {
    button.addEventListener('click',async()=>{
      accept.disabled = decline.disabled = true;
      try {
        await rpc('reply_to_event_preregistration',{p_event_id:event.id,p_accept:answer});
        location.reload();
      } catch (error) {
        notice(error.message);
        accept.disabled = decline.disabled = false;
      }
    });
  }
  root.append(accept,' ',decline);
}

async function start() {
  const event = await eventDetail();
  if (root.dataset.coach==='true') {
    if ((await coachGroups()).has(event.group_id)) await renderCoach(event);
  } else {
    await renderAthlete(event);
  }
}
start().catch(error=>{heading();notice('Forhåndstilmeldinger kunne ikke hentes: '+error.message);});
