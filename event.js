import { $, init, eventDetail, coachGroups, elem, date, say } from './shared.js';

init('Aktivitetsdetaljer','events.html');
$('back').href = 'events.html';

const links = [
  ['Tilmelding','registration.html'],['Deltagere','event-participants.html'],
  ['Transport','event-transport.html'],['Praktisk information','event-practical.html'],
  ['Dokumenter','event-documents.html']
];

async function load() {
  const event = await eventDetail();
  const detail = $('detail');
  const id = encodeURIComponent(event.id);
  detail.append(elem('h2',event.title),elem('p',`${date(event.starts_at)} til ${date(event.ends_at)}`));
  if (event.location) detail.append(elem('p',event.location));
  if (event.description) detail.append(elem('p',event.description));
  if (event.registration_deadline) detail.append(elem('p','Tilmeldingsfrist: '+date(event.registration_deadline)));

  const root = $('links');
  for (const [name,path] of links) {
    const tile = elem('a',null,'tile');
    tile.href = path+'?id='+id;
    tile.append(elem('h2',name));
    root.append(tile);
  }
  const booking = $('bookingTile');
  root.append(booking);
  const coach = (await coachGroups()).has(event.group_id);
  booking.href = 'event-overnight.html?id='+id;
  booking.hidden = !coach;
  $('manage').href = 'event-manage.html?id='+id;
  $('coach').hidden = !coach;
}

load().catch(error=>say('Aktiviteten kunne ikke indlæses: '+error.message));
