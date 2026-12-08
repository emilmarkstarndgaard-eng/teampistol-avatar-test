import {$,rpc,init,eventDetail,coachGroups,elem,button,say,setupAccount} from './shared.js';
init('Praktisk information','events.html');setupAccount();
let event=null,coach=false;
const labels={meeting:'Mødetid',accommodation:'Overnatning'};
const day=d=>d?new Intl.DateTimeFormat('da-DK',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Copenhagen'}).format(new Date(d+'T12:00:00Z')):'';
const clock=t=>t?String(t).slice(0,5).replace(':','.'):'';
const val=id=>$(id).value.trim();
function addLine(root,label,value){if(value===null||value===undefined||String(value).trim()==='')return;const p=elem('p');const strong=elem('strong',label+': ');p.append(strong,document.createTextNode(String(value)));root.append(p);}
function optionalUrl(root,value){if(!value)return;try{const url=new URL(value);if(!['https:','http:'].includes(url.protocol))return;const p=elem('p');const a=elem('a','Hjemmeside');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';p.append(a);root.append(p);}catch{}}
async function list(){const rows=await rpc('list_structured_practical_info',{p_event_id:event.id});const root=$('items');root.replaceChildren();if(!rows?.length){root.append(elem('p','Ingen praktiske oplysninger er tilføjet endnu.'));return;}
for(const r of rows){const d=r.details||{},card=elem('article',null,'info-card');card.append(elem('h2',labels[r.category]||'Praktisk information'));
 if(r.category==='meeting'){addLine(card,'Dato',day(d.date));addLine(card,'Tid',clock(d.time));addLine(card,'Mødested',d.place);addLine(card,'Adresse',d.address);}
 if(r.category==='accommodation'){addLine(card,'Overnatningssted',d.name);addLine(card,'Adresse',d.address);optionalUrl(card,d.website);addLine(card,'Check-in',[d.checkinDate?day(d.checkinDate):'',clock(d.checkinTime)].filter(Boolean).join(' kl. '));addLine(card,'Check-out',[d.checkoutDate?day(d.checkoutDate):'',clock(d.checkoutTime)].filter(Boolean).join(' kl. '));addLine(card,'Værelsesfordeling',d.rooms);}
 if(r.description)addLine(card,'Beskrivelse',r.description);
 if(coach)card.append(button('Slet',async()=>{if(!confirm('Vil du slette denne information?'))return;await rpc('delete_structured_practical_info',{p_id:r.id});await list();say('Informationen er slettet.');}));root.append(card);}}
function switchCategory(){const meeting=$('category').value==='meeting';$('meetingFields').hidden=!meeting;$('accommodationFields').hidden=meeting;}
$('category').addEventListener('change',switchCategory);
$('toggle').addEventListener('click',()=>{const opening=$('form').hidden;$('form').hidden=!opening;$('toggle').setAttribute('aria-expanded',String(opening));$('toggle').textContent=opening?'Luk formular':'+ Tilføj information';});
$('form').addEventListener('submit',async e=>{e.preventDefault();const submit=e.submitter;submit.disabled=true;try{const category=val('category');let details;if(category==='meeting'){if(!val('meetingDate')||!val('meetingTime'))throw Error('Angiv både dato og mødetid.');details={date:val('meetingDate'),time:val('meetingTime'),place:val('meetingPlace'),address:val('meetingAddress')};}
 else{if(!val('hotelName'))throw Error('Angiv overnatningssted.');details={name:val('hotelName'),address:val('hotelAddress'),website:val('hotelWebsite'),checkinDate:val('checkinDate'),checkinTime:val('checkinTime'),checkoutDate:val('checkoutDate'),checkoutTime:val('checkoutTime'),rooms:val('rooms')};}
 await rpc('save_structured_practical_info',{p_event_id:event.id,p_category:category,p_details:details,p_description:val('description')||null,p_visibility:val('visibility')});$('form').reset();switchCategory();await list();say('Informationen er gemt.');}catch(err){say('Kunne ikke gemme: '+err.message);}finally{submit.disabled=false;}});
(async()=>{try{event=await eventDetail();$('back').href='event.html?id='+encodeURIComponent(event.id);coach=(await coachGroups()).has(event.group_id);$('editor').hidden=!coach;await list();}catch(err){say('Kunne ikke hente praktisk information: '+err.message);}})();
