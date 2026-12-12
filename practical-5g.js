import {init,eventDetail,coachGroups,rpc,elem,button,sb,$} from './shared.js';
init('Praktisk information','events.html');const eid=new URLSearchParams(location.search).get('id');let editing=false,night=null,activity=null;
const status=s=>$('status').textContent=s;const field=(label,type='text',value='')=>{const l=elem('label',label+' '),i=elem('input');i.type=type;i.value=value??'';l.append(i);return [l,i]};const area=(label,value='')=>{const l=elem('label',label+' '),i=elem('textarea');i.value=value??'';l.append(i);return [l,i]};
function section(title){const d=elem('details');d.className='card';d.append(elem('summary',title));$('sections').append(d);return d;}
function form(root,fields,submit,caption='Gem'){const f=elem('form');const vals={};for(const [key,label,type,value] of fields){const [l,i]=type==='textarea'?area(label,value):field(label,type==='time'?'text':type,value);i.required=['title','date','start','name'].includes(key);f.append(l);vals[key]=i;}const b=elem('button',caption);b.type='submit';f.append(b);f.addEventListener('submit',async ev=>{ev.preventDefault();b.disabled=true;try{await submit(Object.fromEntries(Object.entries(vals).map(([k,v])=>[k,v.value])));status('Gemt.');await load();}catch(e){status(e.message);}finally{b.disabled=false;}});root.append(f);return f;}
const maxRoomCapacity = 20;
const calendarDate = date => new Intl.DateTimeFormat('da-DK', {
 weekday:'long',day:'numeric',month:'long',timeZone:'UTC'
}).format(new Date(date+'T12:00:00Z'));

function roomCapacity(value) {
 const capacity = Number(value);
 if (!Number.isInteger(capacity) || capacity < 1 || capacity > maxRoomCapacity) {
  throw Error('Angiv mellem 1 og '+maxRoomCapacity+' pladser.');
 }
 return capacity;
}

function disclosure(root, title) {
 const details = elem('details',null,'practical-disclosure');
 details.append(elem('summary',title));
 root.append(details);
 return details;
}

function meetingSummary(root, details, place) {
 const block = elem('div',null,'practical-meeting');
 block.append(elem('strong',place),elem('span',calendarDate(details.date)+' kl. '+details.time));
 root.append(block);
}

function card(root,title,lines,del){const d=elem('details',null,'practical-entry');d.append(elem('summary',title));for(const x of lines.filter(Boolean))d.append(elem('p',x));if(editing&&del)d.append(button('Slet',async()=>{if(!confirm('Vil du slette?'))return;await del();await load();}));root.append(d);return d;}
function activityMeeting() {
 const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
 });
 const parts = Object.fromEntries(
  formatter.formatToParts(new Date(activity.starts_at)).map(({type,value}) => [type,value])
 );
 return {date: parts.year+'-'+parts.month+'-'+parts.day, time: parts.hour+':'+parts.minute, place: activity.location};
}

function meetingForm(root, details, row) {
 const fields = [
  ['date','Dato','date',details.date],
  ['start','Tid (HH:mm)','time',details.time],
  ['place','Mødested','text',details.place],
  ['description','Bemærkning','textarea',row?.description]
 ];
 form(root, fields, values => {
  const {date,start,place,description} = values;
  if (row) return rpc('update_structured_meeting', {
   p_event_id:eid,p_id:row.id,p_date:date,p_time:start,p_place:place,p_description:description
  });
  return rpc('save_structured_practical_info', {
   p_event_id:eid,p_category:'meeting',p_details:{date,time:start,place},
   p_description:description.trim()||null,p_visibility:'group'
  });
 }, 'Gem mødetid');
}

async function meeting() {
 const root = section('📍 Mødetid');
 const fallback = activityMeeting();
 const rows = await rpc('list_structured_practical_info', {p_event_id:eid});
 const meetings = (rows||[]).filter(row => row.category==='meeting').sort((a,b) =>
  ((a.details?.date||'')+' '+(a.details?.time||'')).localeCompare((b.details?.date||'')+' '+(b.details?.time||''))
 );
 if (!meetings.length) {
  meetingSummary(root, fallback, fallback.place||'Sted ikke angivet');
  if (editing) meetingForm(disclosure(root,'Angiv en særskilt mødetid'), fallback);
  return;
 }
 for (const row of meetings) {
  const details = {...fallback,...row.details};
  const place = details.place?.trim() || fallback.place || 'Sted ikke angivet';
  const entry = elem('article',null,'practical-entry');
  meetingSummary(entry, details, place);
  for (const line of [details.address,row.description].filter(Boolean)) entry.append(elem('p',line));
  if (editing) {
   const editor = disclosure(entry,'Ret mødetid');
   meetingForm(editor, {...details,place:details.place||fallback.place}, row);
   editor.append(button('Fjern særskilt mødetid',async()=>{
    if (!confirm('Vil du fjerne dette mødetidspunkt?')) return;
    await rpc('delete_structured_practical_info',{p_id:row.id});
    await load();
   }));
  }
  root.append(entry);
 }
 if (editing) {
  const extra = elem('details');
  extra.append(elem('summary','Tilføj et mødetidspunkt'));
  meetingForm(extra, fallback);
  root.append(extra);
 }
}
function accommodationForm(root, hotel) {
 form(root, [
  ['name','Navn','text',hotel?.accommodation_name],
  ['address','Adresse','text',hotel?.address],
  ['website','Hjemmeside','url',hotel?.website],
  ['notes','Bemærkning','textarea',hotel?.notes]
 ], values => rpc('save_event_accommodation',{
  p_event_id:eid,...(hotel?{p_accommodation_id:hotel.accommodation_id}:{}),
  p_name:values.name,p_address:values.address||null,p_website:values.website||null,p_notes:values.notes||null
 }), hotel?'Gem ændringer':'Opret overnatningssted');
}

function accommodationCard(root, hotel) {
 const entry = elem('article',null,'practical-entry');
 const count = Number(hotel.room_count)||0;
 const heading = elem('div',null,'practical-entry-heading');
 heading.append(elem('h4',hotel.accommodation_name),elem('span',count===1?'1 værelse':count+' værelser'));
 entry.append(heading);
 if (hotel.address) entry.append(elem('p',hotel.address));
 if (hotel.notes) entry.append(elem('p',hotel.notes));
 if (hotel.website) {
  try {
   const url = new URL(hotel.website);
   if (url.protocol==='https:' || url.protocol==='http:') {
    const link = elem('a','Besøg hjemmeside');
    link.href = url.href;
    entry.append(link);
   }
  } catch {
   entry.append(elem('p',hotel.website));
  }
 }
 if (editing) {
  const create = disclosure(entry,'Tilføj værelse');
  const roomForm = form(create, [
   ['number','Værelsesnummer'],['capacity','Antal pladser','number','2'],['code','Værelseskode','password']
  ], values => rpc('create_event_accommodation_room',{
   p_event_id:eid,p_accommodation_id:hotel.accommodation_id,p_capacity:roomCapacity(values.capacity),
   p_room_number:values.number||null,p_access_code:values.code||null
  }), 'Opret værelse');
  const capacity = roomForm.querySelector('input[type="number"]');
  capacity.min = '1';
  capacity.max = String(maxRoomCapacity);
  capacity.required = true;
  const settings = disclosure(entry,'Ret overnatningssted');
  accommodationForm(settings,hotel);
  settings.append(button('Slet overnatningssted',async()=>{
   if (!confirm('Vil du slette overnatningsstedet?')) return;
   await rpc('delete_event_accommodation',{p_accommodation_id:hotel.accommodation_id});
   await load();
  }));
 }
 root.append(entry);
}

async function rooms(){
 const root=section('🏨 Overnatning');
 const hotels=(await rpc('list_event_accommodations',{p_event_id:eid}))||[];
 if (hotels.length || editing) {
  root.append(elem('h3','Overnatningssteder'));
  for (const hotel of hotels) accommodationCard(root,hotel);
  if (editing) {
   if (!hotels.length) root.append(elem('p','Opret et overnatningssted for at tilføje værelser.'));
   accommodationForm(disclosure(root,'Tilføj overnatningssted'));
  }
 }
 const choices=await rpc('my_overnight_choices',{p_event_id:eid}).catch(()=>[]);
 let nights=choices.map(x=>x.night_date);let booking=[];
 if(editing){booking=await rpc('coach_overnight_booking_details',{p_event_id:eid});for(const n of booking.map(x=>x.night_date))if(!nights.includes(n))nights.push(n);}
 if(!nights.length){root.append(elem('p','Ingen aktive overnatningsnætter.'));if(!hotels.length&&!editing)root.hidden=true;return;}
 root.append(elem('h3','Værelser pr. nat'));
 const sel=elem('select');
 for(const n of nights.sort())sel.add(new Option(calendarDate(n),n));
 const nightLabel=elem('label','Vælg nat');
 nightLabel.append(sel);
 root.append(nightLabel);
 const list=elem('div');root.append(list);
 async function show(){night=sel.value;list.replaceChildren();const rows=await rpc('list_event_rooms_by_night',{p_event_id:eid,p_night_date:night});
 if (!rows.length) list.append(elem('p','Der er endnu ingen værelser for denne nat.'));
 for(const r of rows){const d=card(list,`Værelse ${r.room_number||'uden nummer'} · ${r.occupied}/${r.capacity}`,(r.athletes||[]).map(a=>a.name));
 if(r.is_my_room)d.append(button('Vis min kode',async()=>{const mine=await rpc('my_event_room_by_night',{p_event_id:eid,p_night_date:night});const code=elem('p','Kode: '+(mine?.[0]?.access_code||'Ingen kode'));d.append(code,button('Skjul kode',()=>code.remove()));}));
 if(editing){const edit=elem('div');edit.hidden=true;
 const num=field('Værelsesnummer','text',r.room_number||'');const cap=field('Kapacitet','number',String(r.capacity));cap[1].min='1';cap[1].max=String(maxRoomCapacity);
 const codeMode=elem('select');for(const [v,t] of [['keep','Behold kode'],['replace','Erstat kode'],['clear','Fjern kode']])codeMode.add(new Option(t,v));const code=field('Ny kode','password');code[0].hidden=true;codeMode.addEventListener('change',()=>code[0].hidden=codeMode.value!=='replace');
 const hotel=elem('select');hotel.add(new Option('Uden overnatningssted',''));for(const h of hotels)hotel.add(new Option(h.accommodation_name,h.accommodation_id));
 // Current room's hotel is not returned by list_event_rooms_by_night, so this is a deliberate explicit selection.
 edit.append(num[0],cap[0],elem('p','Værelseskode'),codeMode,code[0],elem('p','Overnatningssted'),hotel);
 edit.append(button('Gem værelse',async()=>{const n=roomCapacity(cap[1].value);
 await rpc('update_event_room_preserving_code',{p_room_id:r.room_id,p_capacity:n,p_room_number:num[1].value||null,p_code_action:codeMode.value,p_new_code:codeMode.value==='replace'?code[1].value:null});
 await rpc('assign_room_to_accommodation',{p_room_id:r.room_id,p_accommodation_id:hotel.value||null});await load();}));
 d.append(button('Rediger værelse',()=>{edit.hidden=!edit.hidden;}),edit);
 const chooser=elem('select');chooser.add(new Option('Vælg atlet',''));const assigned=new Set(rows.flatMap(x=>(x.athletes||[]).map(a=>a.person_id)));
 for(const a of booking.filter(x=>x.night_date===night&&x.effective_response==='yes'&&!assigned.has(x.person_id)))chooser.add(new Option(a.athlete_name,a.person_id));
 d.append(chooser,button('Tildel',async()=>{if(!chooser.value)return;await rpc('assign_event_room_night',{p_room_id:r.room_id,p_night_date:night,p_person_id:chooser.value});await show();}));
 for(const a of r.athletes||[]){const line=elem('div');line.style.display='flex';line.style.justifyContent='space-between';line.append(elem('span',a.name),button('Fjern',async()=>{await rpc('remove_event_room_night',{p_event_id:eid,p_night_date:night,p_person_id:a.person_id});await show();}));d.append(line);}
 d.append(button('Slet værelse',async()=>{if(!confirm('Slet værelset og dets tildelinger?'))return;await rpc('delete_event_room',{p_room_id:r.room_id});await load();}));}}
 }
 sel.addEventListener('change',()=>show().catch(e=>status(e.message)));
 await show();
}
async function travel(){const root=section('🚗 Rejse');const rows=await rpc('list_event_travel_legs',{p_event_id:eid});for(const r of rows)card(root,`${r.origin} → ${r.destination}`,[`${r.departure_date} ${r.departure_time}`,r.arrival_date?`${r.arrival_date} ${r.arrival_time}`:'',r.notes],()=>rpc('delete_event_travel_leg',{p_leg_id:r.id}));if(editing)form(root,[['mode','Transportmiddel','text','train'],['date','Afgangsdato','date'],['start','Afgangstid','time'],['from','Afgangssted'],['to','Destination'],['dtz','Afgangstidszone','text','Europe/Copenhagen'],['adate','Ankomstdato','date'],['atime','Ankomsttid','time'],['atz','Ankomsttidszone','text','Europe/Copenhagen'],['notes','Bemærkning','textarea']],v=>rpc('save_event_travel_leg_with_timezones',{p_event_id:eid,p_transport_mode:v.mode,p_departure_date:v.date,p_departure_time:v.start,p_departure_timezone:v.dtz,p_origin:v.from,p_destination:v.to,p_arrival_date:v.adate||null,p_arrival_time:v.atime||null,p_arrival_timezone:v.atz,p_notes:v.notes||null,p_visibility:'group'}),'Tilføj rejseetape');if(!rows.length&&!editing)root.hidden=true;}
async function program(){const root=section('📅 Program');const rows=await rpc('list_event_program_combined',{p_event_id:eid});for(const r of rows)card(root,`${r.program_date} ${r.starts_at?.slice(0,5)||''} · ${r.title}`,[r.location,r.description],r.source_type==='manual'?()=>rpc('delete_event_program_item',{p_item_id:r.item_id}):()=>rpc('remove_session_from_program',{p_event_id:eid,p_session_id:r.session_id}));if(editing){form(root,[['date','Dato','date'],['start','Start','time'],['end','Slut','time'],['title','Titel'],['location','Sted'],['description','Beskrivelse','textarea']],v=>rpc('save_event_program_item',{p_event_id:eid,p_program_date:v.date,p_starts_at:v.start,p_ends_at:v.end||null,p_title:v.title,p_location:v.location||null,p_description:v.description||null,p_visibility:'group'}),'Tilføj programpunkt');form(root,[['session','Eksisterende samlings-ID']],v=>rpc('add_session_to_program',{p_event_id:eid,p_session_id:v.session}),'Tilknyt samling');}if(!rows.length&&!editing)root.hidden=true;}
async function documents(){const root=section('📄 Dokumenter');const rows=await rpc('list_practical_documents',{p_event_id:eid});for(const r of rows){const d=card(root,r.title,[r.category,r.description],()=>rpc('remove_event_document',{p_document_id:r.document_id}));d.append(button('Åbn PDF',async()=>{const {data,error}=await sb.storage.from('tp-event-documents-dev').createSignedUrl(r.storage_path,60);if(error)throw error;const a=elem('a','Åbn dokument i ny fane');a.href=data.signedUrl;a.target='_blank';a.rel='noopener noreferrer';d.append(a);}));}if(editing){const wrap=elem('div');wrap.append(elem('h3','Upload PDF'));const input=elem('input');input.type='file';input.accept='application/pdf';const title=field('Titel')[1],cat=elem('select');for(const [v,t] of [['competition','Stævneinformation'],['program','Program'],['travel','Rejse'],['accommodation','Overnatning'],['other','Andet']])cat.add(new Option(t,v));wrap.append(input,elem('p','Titel'),title,cat,button('Upload',async()=>{const file=input.files?.[0];if(!file||file.type!=='application/pdf'||file.size>5242880)throw Error('Vælg en PDF på højst 5 MB.');const docid=crypto.randomUUID(),path=eid+'/'+docid+'.pdf';const {error}=await sb.storage.from('tp-event-documents-dev').upload(path,file,{contentType:'application/pdf',upsert:false});if(error)throw error;await rpc('register_event_document',{p_event_id:eid,p_document_id:docid,p_title:title.value,p_visibility:'participants'});await rpc('update_event_document_details',{p_document_id:docid,p_title:title.value,p_category:cat.value,p_description:null,p_visibility:'participants'});await load();}));root.append(wrap);}if(!rows.length&&!editing)root.hidden=true;}

const editToggle = $('editPractical');

async function load() {
 const sections = $('sections');
 const openSections = new Set(
  [...sections.querySelectorAll(':scope > details[open] > summary')].map(summary => summary.textContent)
 );
 editToggle.disabled = true;
 sections.replaceChildren();
 try {
  for (const renderSection of [meeting, rooms, travel, program, documents]) {
   try {
    await renderSection();
   } catch (error) {
    const note = elem('p', 'Kunne ikke indlæse afsnittet: ' + error.message);
    note.setAttribute('role', 'alert');
    sections.append(note);
   }
  }
  for (const section of sections.querySelectorAll(':scope > details')) {
   section.open = openSections.has(section.firstElementChild.textContent);
  }
  if (![...sections.children].some(child => !child.hidden)) {
   sections.append(elem('p', 'Der er endnu ingen praktiske oplysninger om aktiviteten.'));
  }
 } finally {
  editToggle.disabled = false;
 }
}

editToggle.addEventListener('click', async () => {
 editing = !editing;
 editToggle.textContent = editing ? 'Tilbage til atletvisning' : 'Ret information';
 await load();
});

async function start() {
 activity = await eventDetail();
 $('back').href = 'event.html?id=' + encodeURIComponent(eid);
 await load();
 editToggle.hidden = !(await coachGroups()).has(activity.group_id);
}

start().catch(error => status(error.message));
