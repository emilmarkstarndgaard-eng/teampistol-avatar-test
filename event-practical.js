import {$,rpc,init,eventDetail,coachGroups,elem,button,say,setupAccount} from './shared.js';
init('Praktisk information','events.html');setupAccount();
let event=null,coach=false;
const labels={meeting:'Mødetid',accommodation:'Overnatning'};
const day=d=>d?new Intl.DateTimeFormat('da-DK',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Copenhagen'}).format(new Date(d+'T12:00:00Z')):'';
const clock=t=>t?String(t).slice(0,5).replace(':','.'):'';
const val=id=>$(id).value.trim();
const validClock=t=>!t||/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(t);
let eligible=[];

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
$('form').addEventListener('submit',async e=>{e.preventDefault();const submit=e.submitter;submit.disabled=true;try{const category=val('category');for(const id of ['meetingTime','checkinTime','checkoutTime'])if(!validClock(val(id)))throw Error('Tid skal skrives som HH:mm, fx 09:30.');let details;if(category==='meeting'){if(!val('meetingDate')||!val('meetingTime'))throw Error('Angiv både dato og mødetid.');details={date:val('meetingDate'),time:val('meetingTime'),place:val('meetingPlace'),address:val('meetingAddress')};}
 else{if(!val('hotelName'))throw Error('Angiv overnatningssted.');details={name:val('hotelName'),address:val('hotelAddress'),website:val('hotelWebsite'),checkinDate:val('checkinDate'),checkinTime:val('checkinTime'),checkoutDate:val('checkoutDate'),checkoutTime:val('checkoutTime')};}
 await rpc('save_structured_practical_info',{p_event_id:event.id,p_category:category,p_details:details,p_description:val('description')||null,p_visibility:val('visibility')});$('form').reset();switchCategory();await list();say('Informationen er gemt.');}catch(err){say('Kunne ikke gemme: '+err.message);}finally{submit.disabled=false;}});
async function loadRooms(){const root=$('roomList');root.replaceChildren();
 if(coach){const rooms=await rpc('coach_event_rooms',{p_event_id:event.id});if(!rooms?.length)root.append(elem('p','Ingen værelser oprettet.'));
 for(const r of rooms||[]){const card=elem('details',null,'info-card');card.classList.add('room-card');
 const summary=elem('summary');summary.append(elem('strong',`Værelse ${r.room_number||'(uden nummer)'}`),elem('span',`${r.occupied}/${r.capacity} personer`));card.append(summary);
 const content=elem('div',null,'room-content');
 const assigned=new Set((rooms||[]).flatMap(room=>(room.athletes||[]).map(a=>a.person_id)));
 for(const a of r.athletes||[]){const line=elem('div',null,'room-athlete');line.append(elem('span',a.name),button('Fjern',async()=>{await rpc('remove_event_room_athlete',{p_event_id:event.id,p_person_id:a.person_id});await loadRooms();}));content.append(line);}
 const choices=elem('select');choices.append(option('','Vælg tilmeldt atlet'));for(const a of eligible.filter(a=>!assigned.has(a.person_id)))choices.append(option(a.person_id,a.full_name));
 const assign=button('Tilknyt atlet',async()=>{if(!choices.value)throw Error('Vælg en atlet.');await rpc('assign_event_room_athlete',{p_room_id:r.room_id,p_person_id:choices.value});await loadRooms();});content.append(choices,assign);
 const moveChoices=elem('select');moveChoices.append(option('','Flyt en allerede tildelt atlet hertil'));for(const room of rooms||[])if(room.room_id!==r.room_id)for(const athlete of room.athletes||[])moveChoices.append(option(athlete.person_id,athlete.name));const move=button('Flyt atlet',async()=>{if(!moveChoices.value)throw Error('Vælg en atlet.');await rpc('move_event_room_athlete',{p_person_id:moveChoices.value,p_target_room_id:r.room_id});await loadRooms();});content.append(moveChoices,move);
 const edit=button('Rediger værelse',()=>{editForm.hidden=!editForm.hidden;edit.textContent=editForm.hidden?'Rediger værelse':'Luk redigering';});
 const editForm=elem('form');editForm.hidden=true;editForm.className='room-edit';
 const number=elem('input');number.value=r.room_number||'';number.maxLength=40;
 const capacity=elem('select');for(let n=1;n<=5;n++)capacity.append(option(String(n),`${n} ${n===1?'person':'personer'}`));capacity.value=String(r.capacity);
 const code=elem('input');code.type='password';code.autocomplete='new-password';code.maxLength=100;code.placeholder='Indtast kun ved ændring';
 const codeMode=elem('select');codeMode.append(option('keep','Behold nuværende kode'),option('replace','Erstat kode'),option('clear','Fjern kode'));
 const codeWrap=elem('label');codeWrap.append(elem('span','Ny værelseskode'),code);codeWrap.hidden=true;
 codeMode.addEventListener('change',()=>{codeWrap.hidden=codeMode.value!=='replace';});
 const label=(name,input)=>{const l=elem('label');l.append(elem('span',name),input);return l;};
 editForm.append(label('Værelsesnummer',number),label('Værelsestype',capacity),label('Værelseskode',codeMode),codeWrap);
 const save=elem('button','Gem ændringer');save.type='submit';editForm.append(save);
 editForm.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{
  if(codeMode.value==='replace'&&!code.value.trim())throw Error('Angiv en ny værelseskode.');
  await rpc('update_event_room_preserving_code',{p_room_id:r.room_id,p_capacity:Number(capacity.value),p_room_number:number.value.trim()||null,p_code_action:codeMode.value,p_new_code:codeMode.value==='replace'?code.value:null});
  await loadRooms();say('Værelset er opdateret.');
 }catch(err){say('Kunne ikke gemme: '+err.message);}finally{save.disabled=false;}});
 const del=button('Slet værelse',async()=>{if(!confirm(`Slet værelse ${r.room_number||''} og fjern alle tilknytninger?`))return;await rpc('delete_event_room',{p_room_id:r.room_id});await loadRooms();});
 const actions=elem('div',null,'room-actions');actions.append(edit,del);
 content.append(actions,editForm);card.append(content);root.append(card);}
 }else{const rooms=await rpc('my_event_room',{p_event_id:event.id});if(!rooms?.length){root.append(elem('p','Du har endnu ikke fået tildelt et værelse.'));return;}for(const r of rooms){const card=elem('article',null,'info-card');card.append(elem('h3',`Dit værelse ${r.room_number||''}`),elem('p',`${r.capacity}-personersværelse`));if(r.access_code){const code=elem('span','••••••');const toggle=button('Vis kode',()=>{const hidden=code.textContent==='••••••';code.textContent=hidden?r.access_code:'••••••';toggle.textContent=hidden?'Skjul kode':'Vis kode';});card.append(elem('p','Værelseskode: '),code,toggle);}root.append(card);}}
}
function option(value,text){const o=elem('option',text);o.value=value;return o;}
$('addRoom').addEventListener('click',()=>{$('roomForm').hidden=!$('roomForm').hidden;});
$('roomForm').addEventListener('submit',async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await rpc('create_event_room',{p_event_id:event.id,p_capacity:Number(val('roomCapacity')),p_room_number:val('roomNumber')||null,p_access_code:val('roomCode')||null});$('roomForm').reset();$('roomForm').hidden=true;await loadRooms();say('Værelset er oprettet.');}catch(err){say('Kunne ikke oprette værelse: '+err.message);}finally{b.disabled=false;}});
(async()=>{try{event=await eventDetail();$('back').href='event.html?id='+encodeURIComponent(event.id);coach=(await coachGroups()).has(event.group_id);$('editor').hidden=!coach;$('roomAdmin').hidden=!coach;if(coach){eligible=(await rpc('coach_event_export',{p_event_id:event.id})||[]).filter(a=>a.registration_status==='registered'||a.registration_status==='selected');}await Promise.all([list(),loadRooms()]);}catch(err){say('Kunne ikke hente praktisk information: '+err.message);}})();
