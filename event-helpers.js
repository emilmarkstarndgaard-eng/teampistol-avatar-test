import {$,db,rpc,init,setupAccount,elem,eventDetail,coachGroups,person} from './shared.js';

init('Eventhjælpere','events.html');
setupAccount();

const fields={
  viewParticipants:'can_view_participants',
  manageRooms:'can_manage_rooms',
  manageAccommodation:'can_manage_accommodation',
  manageOvernight:'can_manage_overnight',
  manageActivities:'can_manage_activities',
  manageTransport:'can_manage_transport'
};

const labels={
  can_view_participants:'Deltageroversigt',
  can_manage_rooms:'Værelser',
  can_manage_accommodation:'Overnatningssteder',
  can_manage_overnight:'Overnatning',
  can_manage_activities:'Aktiviteter og sessioner',
  can_manage_transport:'Transport og samkørsel'
};

let activity=null,rows=[];
const sayForm=s=>{$('formStatus').textContent=s;};

function updatePermissionSummary(){
  const count=Object.keys(fields).filter(id=>$(id).checked).length;
  $('permissionSummary').textContent=`Vælg rettigheder (${count} valgt)`;
}

const setFields=row=>{
  for(const [id,column] of Object.entries(fields))$(id).checked=!!row?.[column];
  $('validUntil').value=row?.valid_until?toLocalInput(row.valid_until):'';
  $('note').value=row?.note||'';
  updatePermissionSummary();
};

function toLocalInput(value){
  const d=new Date(value),p=n=>String(n).padStart(2,'0');
  return `${p(d.getDate())}-${p(d.getMonth()+1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function parseLocalInput(value){
  const m=value.trim().match(/^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2})$/);
  if(!m)throw Error('Udløbstidspunkt skal skrives som DD-MM-ÅÅÅÅ TT:MM (24-timers format), fx 24-12-2026 13:45.');
  const [,dd,mm,yyyy,hh,mi]=m.map((v,i)=>i===0?v:Number(v));
  const d=new Date(yyyy,mm-1,dd,hh,mi,0,0);
  if(d.getFullYear()!==yyyy||d.getMonth()!==mm-1||d.getDate()!==dd||d.getHours()!==hh||d.getMinutes()!==mi){
    throw Error('Udløbstidspunktet er ikke en gyldig dato eller tid.');
  }
  return d;
}

function selectedRow(){return rows.find(r=>r.person_id===$('person').value)||null;}

function formatDate(value){
  return new Date(value).toLocaleString('da-DK',{
    hourCycle:'h23',day:'2-digit',month:'2-digit',year:'numeric',
    hour:'2-digit',minute:'2-digit'
  });
}

function render(){
  const root=$('grants');
  root.replaceChildren();
  const grants=rows.filter(r=>r.grant_id);
  if(!grants.length){
    root.append(elem('p','Der er endnu ingen hjælpertildelinger på denne aktivitet.'));
    return;
  }

  for(const r of grants){
    const card=document.createElement('details');
    card.className='helper-card';
    const status=r.revoked_at?'Tilbagekaldt':r.valid_until&&new Date(r.valid_until)<=new Date()?'Udløbet':'Aktiv';
    const summary=document.createElement('summary');
    const name=elem('span',r.full_name);
    const badge=elem('span',status,'helper-pill '+(status==='Aktiv'?'helper-active':'helper-inactive'));
    summary.append(name,badge);
    card.append(summary);

    const body=elem('div',null,'helper-card-body');
    const isRevoked=!!r.revoked_at;
    const isExpired=!isRevoked && !!r.valid_until && new Date(r.valid_until)<=new Date();
    const isActive=!isRevoked && !isExpired;
    const historicalRights=Object.entries(labels).filter(([column])=>!!r[column]);

    if(isActive){
      body.append(elem('p',historicalRights.length
        ?'Aktive rettigheder: '+historicalRights.map(([,label])=>label).join(', ')
        :'Ingen rettigheder valgt.'));
    }else{
      body.append(elem('p',isRevoked
        ?'Ingen aktive rettigheder – tildelingen er tilbagekaldt.'
        :'Ingen aktive rettigheder – tildelingen er udløbet.','helper-inactive-notice'));
      if(historicalRights.length){
        const history=elem('p','Tidligere tildelte rettigheder: '+historicalRights.map(([,label])=>label).join(', '),'helper-meta');
        body.append(history);
      }
    }
    if(r.valid_until)body.append(elem('p','Udløber: '+formatDate(r.valid_until),'helper-meta'));
    if(r.revoked_at)body.append(elem('p','Tilbagekaldt: '+formatDate(r.revoked_at),'helper-meta'));
    if(r.note)body.append(elem('p','Bemærkning: '+r.note,'helper-meta'));

    const actions=elem('div',null,'helper-actions');
    const edit=elem('button','Redigér');
    edit.type='button';
    edit.addEventListener('click',()=>{
      $('person').value=r.person_id;
      setFields(r);
      $('permissionMenu').open=true;
      $('formStatus').textContent='Tildelingen er indlæst i formularen.';
      window.scrollTo({top:0,behavior:'smooth'});
    });
    actions.append(edit);

    if(!r.revoked_at){
      const revoke=elem('button','Tilbagekald','helper-danger');
      revoke.type='button';
      revoke.addEventListener('click',async()=>{
        if(!confirm(`Tilbagekald alle hjælperrettigheder for ${r.full_name} på denne aktivitet?`))return;
        revoke.disabled=true;
        try{
          await rpc('revoke_event_helper_grant',{p_grant_id:r.grant_id});
          await load();
          sayForm('Hjælperadgangen er tilbagekaldt.');
        }catch(e){sayForm('Kunne ikke tilbagekalde: '+e.message);}
        finally{revoke.disabled=false;}
      });
      actions.append(revoke);
    }
    body.append(actions);
    card.append(body);
    root.append(card);
  }
}

async function load(){
  rows=await rpc('event_helper_admin_list',{p_event_id:activity.id})||[];
  const select=$('person'),old=select.value;
  select.replaceChildren(new Option('Vælg person',''));
  for(const r of rows){
    const suffix=r.grant_id?(r.revoked_at?' · tilbagekaldt':' · har tildeling'):'';
    select.add(new Option(r.full_name+suffix,r.person_id));
  }
  if(rows.some(r=>r.person_id===old))select.value=old;
  render();
}

$('person').addEventListener('change',()=>{
  setFields(selectedRow());
  $('permissionMenu').open=!!selectedRow()?.grant_id;
});

for(const id of Object.keys(fields)){
  $(id).addEventListener('change',updatePermissionSummary);
}

$('clear').addEventListener('click',()=>{
  $('person').value='';
  setFields(null);
  $('permissionMenu').open=false;
  sayForm('Felterne er nulstillet.');
});

$('save').addEventListener('click',async()=>{
  const btn=$('save');
  btn.disabled=true;
  try{
    const personId=$('person').value;
    if(!personId)throw Error('Vælg en person.');
    const args={
      p_person_id:personId,
      p_event_id:activity.id,
      p_can_view_participants:$('viewParticipants').checked,
      p_can_manage_rooms:$('manageRooms').checked,
      p_can_manage_accommodation:$('manageAccommodation').checked,
      p_can_manage_overnight:$('manageOvernight').checked,
      p_can_manage_activities:$('manageActivities').checked,
      p_valid_until:$('validUntil').value?parseLocalInput($('validUntil').value).toISOString():null,
      p_note:$('note').value.trim()||null,
      p_can_manage_transport:$('manageTransport').checked
    };
    if(!Object.entries(args).some(([k,v])=>k.startsWith('p_can_')&&v))throw Error('Vælg mindst én rettighed.');
    if(args.p_valid_until&&new Date(args.p_valid_until)<=new Date())throw Error('Udløbstidspunktet skal ligge i fremtiden.');
    await rpc('set_event_helper_grant',args);
    await load();
    sayForm('Hjælperadgangen er gemt.');
  }catch(e){sayForm('Kunne ikke gemme: '+e.message);}
  finally{btn.disabled=false;}
});

(async()=>{
  try{
    activity=await eventDetail();
    await person();
    const groups=await coachGroups();
    if(!groups.has(activity.group_id)){
      const {data:admin,error}=await db.rpc('is_current_system_admin');
      if(error||!admin)throw Error('Kun aktivitetens gruppetrænere eller systemadministratorer kan administrere hjælpere.');
    }
    $('back').href='event-manage.html?id='+encodeURIComponent(activity.id);
    await load();
  }catch(e){$('grants').textContent='Kunne ikke åbne hjælperadministrationen: '+e.message;}
})();
