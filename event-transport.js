import {fillActivityDateSelect,setActivityDateTime,readDateTime} from './activity-dates.js';
import {$,init,eventDetail,person,rpc,elem,button,date,say} from './shared.js';
init('Transport','events.html');let e,me,ride=null;
let transportNeeds = [];
const iso=id=>readDateTime($(id),$(id+'Time'));
async function load(){e=await eventDetail();fillActivityDateSelect($('departure'),e);fillActivityDateSelect($('return'),e,'','Ingen hjemrejse');me=await person();await Promise.all([loadRides(), loadNeeds()]);}
async function loadRides(){const [rides,states,passengers]=await Promise.all([rpc('event_rides',{p_event_id:e.id}),rpc('my_event_ride_status',{p_event_id:e.id}),rpc('event_ride_passenger_names',{p_event_id:e.id})]);const state=new Map(states.map(x=>[x.offer_id,x]));$('rides').replaceChildren();for(const r of rides){const own=state.get(r.offer_id)||{},box=elem('article',null,'item');box.append(elem('h3',r.driver_name+' · '+r.departure_place),elem('p',`${date(r.departure_at)} · ${r.booked}/${r.seats} pladser`));const names=passengers.filter(p=>p.offer_id===r.offer_id).map(p=>p.passenger_name);box.append(elem('p','Passagerer: '+(names.join(', ')||'Ingen endnu')));if(own.is_passenger)box.append(elem('p','Du er passager.'));if(own.is_driver)box.append(elem('p','Du er chauffør.'));if(!own.is_driver&&!own.is_passenger&&r.booked<r.seats)box.append(button('Reservér plads',async()=>{await rpc('reserve_event_ride',{p_offer_id:r.offer_id});await loadRides();}));if(own.is_passenger)box.append(button('Afmeld plads',async()=>{await rpc('leave_event_ride',{p_offer_id:r.offer_id});await loadRides();}));if(own.is_driver)box.append(button('Administrér bil',async()=>{ride=r;$('driverPanel').hidden=false;$('editPlace').value=r.departure_place;setActivityDateTime($('editDeparture'),$('editDepartureTime'),e,r.departure_at);setActivityDateTime($('editReturn'),$('editReturnTime'),e,r.return_at);$('editSeats').value=r.seats;$('editNotes').value=r.notes||'';await loadPassengers();}));$('rides').append(box);}if(!rides.length)$('rides').append(elem('p','Ingen registrerede biler.'));}
async function loadPassengers(){const list=await rpc('my_ride_passengers',{p_offer_id:ride.offer_id});$('passengers').replaceChildren();$('passengers').append(elem('h3','Passagerer'));for(const p of list){const row=elem('div',null,'item');row.append(elem('span',p.display_name+' '),button('Fjern',async()=>{await rpc('leave_event_ride',{p_offer_id:ride.offer_id,p_person_id:p.person_id});await loadPassengers();await loadRides();}));$('passengers').append(row);}if(!list.length)$('passengers').append(elem('p','Ingen passagerer.'));}
$('newRide').addEventListener('click',()=>{$('ridePanel').hidden=!$('ridePanel').hidden;});
const needPanel = $('needPanel');
const needButton = $('needBtn');

needButton.addEventListener('click', () => {
  needPanel.hidden = !needPanel.hidden;
  needButton.setAttribute('aria-expanded', String(!needPanel.hidden));
  if (!needPanel.hidden) fillNeedForm();
});

function fillNeedForm() {
  const mine = transportNeeds.find(need => need.person_id === me?.id);
  $('need').checked = Boolean(mine);
  $('note').value = mine?.notes || '';
}

async function loadNeeds() {
  const list = $('needs');
  delete list.dataset.loading;
  try {
    transportNeeds = (await rpc('event_transport_needs', {p_event_id: e.id})) || [];
  } catch (error) {
    list.textContent = 'Listen over transportbehov kunne ikke indlæses.';
    throw error;
  }
  needButton.disabled = false;
  if (!transportNeeds.length) {
    list.textContent = 'Ingen har registreret, at de mangler transport.';
    return;
  }
  const names = elem('ul');
  for (const {display_name, notes} of transportNeeds) {
    names.append(elem('li', notes ? display_name + ' · ' + notes : display_name));
  }
  list.replaceChildren(names);
}

$('saveNeed').addEventListener('click',async()=>{try{await rpc('set_my_transport_need',{p_event_id:e.id,p_needed:$('need').checked,p_notes:$('note').value.trim()||null});await loadNeeds();fillNeedForm();say('Transportbehov gemt.');}catch(err){say(err.message);}});
$('rideForm').addEventListener('submit',async ev=>{ev.preventDefault();try{await rpc('offer_event_ride',{p_event_id:e.id,p_place:$('place').value.trim(),p_departure:iso('departure'),p_return:iso('return'),p_seats:Number($('seats').value),p_notes:$('notes').value.trim()||null});$('ridePanel').hidden=true;$('rideForm').reset();await loadRides();say('Kørsel oprettet.');}catch(err){say(err.message);}});
$('editForm').addEventListener('submit',async ev=>{ev.preventDefault();try{await rpc('update_my_ride',{p_offer_id:ride.offer_id,p_place:$('editPlace').value.trim(),p_departure:iso('editDeparture'),p_return:iso('editReturn'),p_seats:Number($('editSeats').value),p_notes:$('editNotes').value.trim()||null});$('driverPanel').hidden=true;await loadRides();say('Kørsel opdateret.');}catch(err){say(err.message);}});
$('addPassenger').addEventListener('click',async()=>{try{await rpc('reserve_event_ride',{p_offer_id:ride.offer_id,p_person_id:$('passengerId').value.trim()});$('passengerId').value='';await loadPassengers();await loadRides();say('Passager tilføjet.');}catch(err){say(err.message);}});
$('deleteRide').addEventListener('click',async()=>{if(!confirm('Aflys kørslen og alle reservationer? Passagererne får besked i notifikationscenteret.'))return;try{await rpc('delete_my_ride',{p_offer_id:ride.offer_id});$('driverPanel').hidden=true;await loadRides();say('Kørsel aflyst.');}catch(err){say(err.message);}});
load().catch(error => {
  const list = $('needs');
  if (list.dataset.loading === 'true') list.textContent = 'Transportoversigten kunne ikke indlæses.';
  say(error.message);
});
