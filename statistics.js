import {formatDate} from './display-dates.js';
import { $, sb, db, q, init, elem, say, person } from './shared.js';

const reportEntry = new URLSearchParams(location.search).get('report')==='1';
init(reportEntry?'Indberet resultat':'Statistik','statistics.html');
if (reportEntry) {
 document.body.classList.add('report-entry');
 $('reportHome').hidden = false;
 $('pageTitle').textContent = 'Indberet resultat';
 $('statisticsIntro').hidden = true;
}

const classLabels={dame:'Dame',herre:'Herre',dame_junior:'Dame Junior',herre_junior:'Herre Junior'};
const colors=['#c83d42','#259b63','#273746'];
const $id=id=>$(id);
const fmt=v=>v==null||!Number.isFinite(Number(v))?'–':Number(v).toLocaleString('da-DK',{maximumFractionDigits:1});
const avg=a=>a.length?a.reduce((s,v)=>s+Number(v),0)/a.length:null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let currentPerson=null,selectedPersonId=null,selectedDiscipline=null,roster=[],disciplines=[],segments=[],results=[],shooterClass=null,editingResult=null,correctionMode=false;

let qualificationTargets = [];
let statisticsRequest = 0;
let loadedDiscipline = null;
let qualificationRequest = 0;
const selectedTargets = new Set();
const competitionSeason = $id('chartQualificationSeason');
const currentYear = new Date().toLocaleDateString('da-DK', {year:'numeric',timeZone:'Europe/Copenhagen'});
competitionSeason.replaceChildren(...Array.from({length:101},(_,index)=>{
  const year = 2000 + index;
  return new Option(year + '/' + (year + 1),String(year));
}));
competitionSeason.value = currentYear;
let nationalContext = null;
let pickedSeason = false;

function renderQualificationChoices() {
  const local = qualificationTargets.filter(row => row.group_name);
  const choices = $id('groupQualificationChoices');
  choices.replaceChildren();
  for (const row of local) {
    const label = elem('label');
    const check = elem('input');
    check.type = 'checkbox';
    check.checked = selectedTargets.has(row.id);
    check.onchange = () => {
      if (check.checked) selectedTargets.add(row.id);
      else selectedTargets.delete(row.id);
      drawChart(activeRows().map(resultTotal));
    };
    label.append(check, document.createTextNode(' ' + row.group_name + ' · ' + row.name));
    choices.append(label);
  }
  for (const [competition,id] of [['EM','showEM'],['VM','showVM']]) {
    const available = qualificationTargets.some(row => row.reference_competition === competition);
    $id(id).closest('label').hidden = !available;
  }
}

function showQualificationStatus(personId, category) {
  const messages = [];
  const profileLink = $id('qualificationProfileLink');
  const self = personId === currentPerson?.id;
  const noPrimaryCountry = nationalContext != null && !nationalContext.country_code;
  profileLink.hidden = !self || !noPrimaryCountry;

  if (noPrimaryCountry) {
    messages.push(self
      ? 'Du mangler en primær klub med registreret land for at se nationale krav.'
      : 'Skytten mangler en primær klub med registreret land for at se nationale krav.');
  }
  if (!category) {
    messages.push(self
      ? 'Konkurrenceklassen mangler. Kontrollér fødselsdato og konkurrencekategori under Min profil.'
      : 'Skyttens konkurrenceklasse er ikke registreret for sæsonen.');
  }
  if (!qualificationTargets.length && category) {
    const discipline = disciplines.find(row => row.code === selectedDiscipline);
    const selection = [discipline?.name, classLabels[category] || category,
      competitionSeason.selectedOptions[0]?.textContent].filter(Boolean).join(' · ');
    messages.push((noPrimaryCountry ? 'Ingen gruppekrav for ' : 'Ingen krav for ') + selection + '.');
  }
  $id('qualificationChartStatus').textContent = messages.join(' ');
}

async function refreshQualifications() {
  const personId = selectedPersonId, code = selectedDiscipline;
  const season = Number(competitionSeason.value);
  const request = ++qualificationRequest;
  qualificationTargets = [];
  $id('qualificationProfileLink').hidden = true;
  renderQualificationChoices();
  if (!code || !personId || code !== loadedDiscipline) return;
  if (!Number.isInteger(season) || season < 2000 || season > 2100) {
    $id('qualificationChartStatus').textContent = 'Vælg en gyldig sæson.';
    drawChart(activeRows().map(resultTotal));
    return;
  }
  try {
    const [category, rows] = await Promise.all([
      q(db.rpc('statistics_shooter_class', {p_person_id:personId,p_date:season + '-01-01'})),
      q(db.rpc('statistics_qualification_targets', {p_person_id:personId,p_code:code,p_season:season}))
    ]);
    if (request !== qualificationRequest || code !== selectedDiscipline || personId !== selectedPersonId) return;
    shooterClass = category;
    qualificationTargets = rows || [];
    showQualificationStatus(personId, category);
    renderQualificationChoices();
    render();
  } catch (error) {
    if (request !== qualificationRequest) return;
    $id('qualificationChartStatus').textContent = 'Udtagelseskrav kunne ikke hentes.';
    drawChart(activeRows().map(resultTotal));
  }
}
competitionSeason.addEventListener('change', () => { pickedSeason = true; void refreshQualifications(); });

function pair(root,label,value){const d=elem('div',null,'pair');d.append(elem('span',label),elem('b',value));root.append(d);}
function setStatus(message){say(message||'');}
function isFifteen(code){return ['FREE15','CENTER15','STD15'].includes(code);}
function displayScore(score){return Number(score)*(isFifteen(selectedDiscipline)?2:1);}
function scoreForDisplay(score){return displayScore(score);}
function resultTotal(r){return r.series.reduce((s,x)=>s+displayScore(x.score),0);}
function activeRows(){
  const from=$id('fromDate').value,to=$id('toDate').value;
  const home=$id('homeFilter').value,kind=$id('kindFilter').value;
  const duration=$id('durationFilter').value,time=$id('timeFilter').value;
  const customMinutes=Number($id('durationMinutesFilter').value);
  const operator=$id('durationOperator').value;
  return results.filter(r=>{
    if(from&&r.shot_date<from)return false;
    if(to&&r.shot_date>to)return false;
    if(home==='home'&&!r.at_home)return false;
    if(home==='away'&&r.at_home)return false;
    if(kind!=='all'&&r.kind!==kind)return false;
    if(duration==='under50'&&!(r.duration_minutes!=null&&r.duration_minutes<50))return false;
    if(duration==='50to60'&&!(r.duration_minutes!=null&&r.duration_minutes>=50&&r.duration_minutes<=60))return false;
    if(duration==='over60'&&!(r.duration_minutes!=null&&r.duration_minutes>60))return false;
    if(duration==='custom'){
      if(!$id('durationMinutesFilter').value.trim()||!Number.isFinite(customMinutes))return false;
      if(r.duration_minutes==null)return false;
      if(operator==='under'&&!(r.duration_minutes<customMinutes))return false;
      if(operator==='over'&&!(r.duration_minutes>customMinutes))return false;
    }
    if(time!=='all'){
      if(!r.shot_time)return false;
      const hhmm=r.shot_time.slice(0,5);
      const minutes=Number(hhmm.slice(0,2))*60+Number(hhmm.slice(3,5));
      if(time==='morning'&&!(minutes>=300&&minutes<720))return false;
      if(time==='afternoon'&&!(minutes>=720&&minutes<1020))return false;
      if(time==='evening'&&!(minutes>=1020||minutes<300))return false;
    }
    return true;
  });
}
function dateToday(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function normalizeTime(value){
  const v=(value||'').trim();
  if(!v)return null;
  if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v))throw Error('Tidspunkt skal skrives som HH:MM i 24-timersformat, fx 17:30.');
  return v+':00';
}

async function loadRoster(){
  let coachRows=[];
  try{coachRows=await q(db.rpc(reportEntry ? 'my_coach_roster' : 'my_statistics_athletes'))||[];}catch(e){coachRows=[];}
  const map=new Map();
  map.set(currentPerson.id,{id:currentPerson.id,name:currentPerson.full_name+' (mig)'});
  for(const a of coachRows){const id=a.athlete_id||a.person_id;if(id)map.set(id,{id,name:a.full_name});}
  roster=[...map.values()];
  const wrap=$id('athletePickerWrap'),select=$id('athletePicker');
  wrap.hidden=roster.length<=1;
  select.replaceChildren(...roster.map(a=>new Option(a.name,a.id)));
  if(!roster.some(a=>a.id===selectedPersonId))selectedPersonId=currentPerson.id;
  select.value=selectedPersonId;
}
function disciplineLabel(d) {
  return d.group_name
    ? `${d.name} · ${d.group_name} · v${d.format_version}${d.active ? '' : ' (historik)'}`
    : d.name;
}
async function loadDisciplines(personId, request){
  const catalog = await q(db.rpc('statistics_discipline_catalog', { p_athlete: personId })) || [];
  if (request !== statisticsRequest) return false;
  disciplines = reportEntry ? catalog.filter(row=>row.can_record) : catalog;
  const select = $id('disciplinePicker');
  select.replaceChildren(...disciplines.map(d => new Option(disciplineLabel(d), d.code)));
  if (!disciplines.some(d => d.code === selectedDiscipline)) selectedDiscipline = disciplines[0]?.code || null;
  select.value = selectedDiscipline;
  if (!selectedDiscipline && !reportEntry) throw Error('Der er ikke valgt nogen discipliner under Min profil.');
  return Boolean(selectedDiscipline);
}
async function loadSelected(){
  const request = ++statisticsRequest;
  const personId = selectedPersonId;
  ++qualificationRequest;
  loadedDiscipline = null;
  qualificationTargets = [];
  $id('qualificationProfileLink').hidden = true;
  $id('qualificationChartStatus').textContent = '';
  renderQualificationChoices();
  if (!reportEntry) drawChart([]);
  else setStatus('');
  $id('newResult').disabled = true;
  if(!personId)throw Error('Der er ikke valgt en skytte.');
  if (!await loadDisciplines(personId, request)) {
    if (reportEntry && request===statisticsRequest) setStatus(personId===currentPerson.id
      ? 'Vælg en disciplin under Min profil for at kunne indberette et resultat.'
      : 'Der er ingen discipliner, du kan indberette for denne skytte.');
    return;
  }
  const code=selectedDiscipline;
  const segmentQuery = db.from('discipline_segments')
    .select('id,discipline_code,segment_order,name,series_count,shots_per_series,time_limit_seconds,max_series_score,score_step')
    .eq('discipline_code',code).order('segment_order');
  if (reportEntry) {
    const rows = await q(segmentQuery);
    if (request!==statisticsRequest) return;
    if (!rows?.length) throw Error('Disciplinen mangler serieopsætning.');
    segments = rows;
    loadedDiscipline = code;
    $id('newResult').disabled = false;
    return;
  }
  const [resultRows,segmentRows]=await Promise.all([
    q(db.from('results').select('id,athlete_person_id,discipline_code,shot_date,shot_time,kind,at_home,duration_minutes,note,status,created_at').eq('athlete_person_id',personId).eq('discipline_code',code).eq('status','final').order('shot_date').order('shot_time')),
    q(segmentQuery)
  ]);
  if(request !== statisticsRequest) return;
  if(!segmentRows?.length)throw Error(`Disciplinen ${code} mangler serieopsætning i databasen.`);
  const ids=(resultRows||[]).map(r=>r.id);
  let rows=[];
  if(ids.length)rows=await q(db.from('result_series').select('result_id,segment_id,series_number,score').in('result_id',ids).order('segment_id').order('series_number'));
  if(request !== statisticsRequest) return;
  loadedDiscipline = code;
  shooterClass = null;
  segments = segmentRows;
  const byResult=new Map();
  for(const s of rows){if(!byResult.has(s.result_id))byResult.set(s.result_id,[]);byResult.get(s.result_id).push(s);}
  results=(resultRows||[]).map(r=>({...r,series:(byResult.get(r.id)||[]).sort((a,b)=>a.segment_id-b.segment_id||a.series_number-b.series_number)}));
  render();
  $id('newResult').disabled = !disciplines.find(d => d.code === selectedDiscipline)?.can_record;
  const context = await q(db.rpc('statistics_national_qualification_context',{p_person_id:personId})).catch(()=>[]);
  if (request !== statisticsRequest) return;
  nationalContext = context?.[0] ?? null;
  if (!pickedSeason) competitionSeason.value = String(nationalContext?.season ?? currentYear);
  await refreshQualifications();
}
function render(){
  const selected=activeRows(),totals=selected.map(resultTotal);
  $id('latest').textContent=fmt(totals.at(-1));$id('average').textContent=fmt(avg(totals));$id('recent').textContent=fmt(avg(totals.slice(-10)));$id('best').textContent=fmt(totals.length?Math.max(...totals):null);
  const discipline=disciplines.find(d=>d.code===selectedDiscipline);
  $id('classInfo').textContent=`${(discipline && disciplineLabel(discipline))||selectedDiscipline||''} · ${shooterClass?(classLabels[shooterClass]||shooterClass):'Skydeklasse ikke registreret'}. ${isFifteen(selectedDiscipline)?'Femskudsserier vises omregnet til 10-skudsserier.':''}`;
  $id('chartCount').textContent=`Viser ${selected.length} af ${results.length} resultater i valgt periode.`;
  const seriesRoot=$id('seriesStats');seriesRoot.replaceChildren();
  let seriesNumber = 0;
  for (const segment of segments) {
    for (let i = 1; i <= segment.series_count; i++) {
      const scores = selected
        .map(result => result.series.find(series => series.segment_id === segment.id && series.series_number === i))
        .filter(Boolean)
        .map(series => displayScore(series.score));
      seriesNumber++;
      pair(seriesRoot, 'Serie ' + seriesNumber, fmt(avg(scores)));
    }
  }
  const period=$id('periodStats');period.replaceChildren();pair(period,'Antal resultater',String(selected.length));pair(period,'Gennemsnit',fmt(avg(totals)));pair(period,'Højeste resultat',fmt(totals.length?Math.max(...totals):null));
  const recent=$id('recentStats');recent.replaceChildren();for(const n of [5,10,20])pair(recent,'Seneste '+n,fmt(avg(totals.slice(-n))));
  const history=$id('history');history.replaceChildren();
  for(const r of [...selected].reverse()){
    const tr=elem('tr');
    const cells=[formatDate(r.shot_date),r.shot_time?.slice(0,5)||''];
    for(const v of cells)tr.append(elem('td',v));
    const seriesCell=elem('td',null,'series-summary');
    for(const seg of segments){const part=r.series.filter(s=>s.segment_id===seg.id);const label=elem('div');label.textContent=`${part.map(s=>fmt(displayScore(s.score))).join(' · ')}`;seriesCell.append(label);}
    tr.append(seriesCell,elem('td',fmt(resultTotal(r))),elem('td',r.at_home?'Ja':'Nej'),elem('td',r.kind==='training'?'Træning':'Konkurrence'),elem('td',r.duration_minutes??'–'),elem('td',r.note||'–'));
    const actions=elem('td',null,'row-actions');
    const edit=elem('button','Ret serier');edit.type='button';edit.addEventListener('click',()=>openCorrection(r));
    actions.append(edit);tr.append(actions);history.append(tr);
  }
  drawChart(selected.map(resultTotal));
}
function drawChart(values){
  const canvas=$id('chart'),w=Math.max(320,canvas.clientWidth||320),h=300,dpr=window.devicePixelRatio||1;
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  const c=canvas.getContext('2d');c.scale(dpr,dpr);
  const lines = qualificationTargets.filter(row =>
    row.reference_competition ? $id(row.reference_competition === 'EM' ? 'showEM' : 'showVM').checked
      : selectedTargets.has(row.id)
  ).map((row, index) => ({
    ...row, value:Number(row.points),
    label:row.group_name ? row.group_name + ' · ' + row.name : row.name,
    color:colors[row.reference_rank ? [8,15,30].indexOf(row.reference_rank) : index % colors.length]
  }));
  const legend=$id('legend');legend.replaceChildren();
  for (const line of lines) {
    const chip=elem('span',null,'chip'),swatch=elem('i');
    swatch.style.background=line.color;
    chip.append(swatch,document.createTextNode(line.label + ': ' + fmt(line.value)));
    legend.append(chip);
  }
  const plotted=[...values,...lines.map(x=>x.value)].filter(Number.isFinite);
  const lo=plotted.length?Math.min(...plotted)-5:0,hi=plotted.length?Math.max(...plotted)+10:100;
  const left=48,right=w-15,top=15,bottom=265,x=i=>left+(right-left)*i/Math.max(1,values.length-1),y=v=>bottom-(v-lo)*(bottom-top)/(hi-lo||1);
  c.font='12px system-ui';
  const step=Math.max(1,Math.ceil((hi-lo)/8/5)*5);
  for(let v=Math.ceil(lo/step)*step;v<=hi;v+=step){c.strokeStyle='#e6edf5';c.beginPath();c.moveTo(left,y(v));c.lineTo(right,y(v));c.stroke();c.fillStyle='#73849a';c.fillText(String(v),5,y(v)+4);}
  for(const l of lines){c.save();c.lineWidth=2;c.strokeStyle=l.color;c.setLineDash(l.group_name?[3,3]:l.reference_competition==='VM'?[4,5]:[10,4]);c.beginPath();c.moveTo(left,y(l.value));c.lineTo(right,y(l.value));c.stroke();c.restore();}
  if(!values.length){c.fillStyle='#73849a';c.fillText('Ingen resultater i perioden',left+15,150);return;}
  c.strokeStyle='#326cda';c.lineWidth=2;c.beginPath();values.forEach((v,i)=>i?c.lineTo(x(i),y(v)):c.moveTo(x(i),y(v)));c.stroke();
  values.forEach((v,i)=>{c.fillStyle='#326cda';c.beginPath();c.arc(x(i),y(v),3,0,Math.PI*2);c.fill();});
  if($id('showTrend').checked&&values.length>1){
    const n=values.length,sx=n*(n-1)/2,sy=values.reduce((a,b)=>a+b,0),sxy=values.reduce((a,b,i)=>a+i*b,0),sxx=n*(n-1)*(2*n-1)/6;
    const m=(n*sxy-sx*sy)/(n*sxx-sx*sx),b=(sy-m*sx)/n;
    c.strokeStyle='#119f92';c.lineWidth=3;c.beginPath();c.moveTo(x(0),y(b));c.lineTo(x(n-1),y(b+m*(n-1)));c.stroke();
  }
}
const maxSeriesScore = segment => Number(segment.max_series_score ?? segment.shots_per_series * 10);
function updateResultEntryTotal() {
  let total = 0;
  let entered = false;
  for (const input of $id('seriesInputs').querySelectorAll('input')) {
    if (!input.validity.valid || !Number.isFinite(input.valueAsNumber)) continue;
    entered = true;
    total += input.valueAsNumber;
  }
  $id('resultEntryTotal').textContent = entered ? fmt(total) : '–';
}
$id('seriesInputs').addEventListener('input', updateResultEntryTotal);

function buildSeriesInputs(existing=[]){
  const root=$id('seriesInputs');root.replaceChildren();
  for(const seg of segments){
    const group=elem('section',null,'segment-group');group.append(elem('h3',`${seg.name} · ${seg.series_count} serier á ${seg.shots_per_series} skud`));
    const grid=elem('div',null,'series-grid');
    for(let i=1;i<=seg.series_count;i++){
      const label=elem('label',`Serie ${i}`);
      const input=elem('input');input.type='number';input.min='0';input.max=String(maxSeriesScore(seg));input.step=String(seg.score_step ?? 0.1);input.required=true;
      input.dataset.segmentId=String(seg.id);input.dataset.seriesNumber=String(i);
      const old=existing.find(s=>s.segment_id===seg.id&&s.series_number===i);if(old)input.value=old.score;
      label.append(input);grid.append(label);
    }
    group.append(grid);root.append(group);
  }
  updateResultEntryTotal();
}
function openNew(){
  const discipline=disciplines.find(d=>d.code===selectedDiscipline);
  if (!discipline?.can_record || loadedDiscipline!==selectedDiscipline) return;
  editingResult=null;correctionMode=false;$id('resultForm').reset();$id('formError').textContent='';
  const shooter = reportEntry ? roster.find(row=>row.id===selectedPersonId)?.name : '';
  $id('editTitle').textContent='Indberet resultat';
  $id('editorIntro').textContent=[shooter,disciplineLabel(discipline),'Indtast point pr. serie.'].filter(Boolean).join(' · ');
  $id('shot_date').value=dateToday();$id('correctionReasonWrap').hidden=true;buildSeriesInputs();
  $id('statistics').hidden=true;$id('editor').hidden=false;window.scrollTo(0,0);
}
function openCorrection(result){
  editingResult=result;correctionMode=true;$id('resultForm').reset();$id('formError').textContent='';
  $id('editTitle').textContent='Ret afsluttet resultat';$id('editorIntro').textContent='Ret én eller flere serier. Hver rettelse opretter en ny resultatversion og kræver en begrundelse.';
  $id('shot_date').value=result.shot_date;$id('shot_time').value=result.shot_time?.slice(0,5)||'';
  $id('kind').value=result.kind;$id('duration_minutes').value=result.duration_minutes??'';
  $id('home').checked=!!result.at_home;$id('note').value=result.note||'';
  $id('correctionReasonWrap').hidden=false;buildSeriesInputs(result.series);
  $id('statistics').hidden=true;$id('editor').hidden=false;window.scrollTo(0,0);
}
async function saveNewResult(){
  const payload={athlete_person_id:selectedPersonId,discipline_code:selectedDiscipline,shot_date:$id('shot_date').value,shot_time:normalizeTime($id('shot_time').value),kind:$id('kind').value,at_home:$id('home').checked,duration_minutes:$id('duration_minutes').value?Number($id('duration_minutes').value):null,note:$id('note').value.trim()||null,status:'draft'};
  const values=[...$id('seriesInputs').querySelectorAll('input[data-segment-id]')].map(input=>{
    const segment=segments.find(s=>s.id===Number(input.dataset.segmentId));
    const score=Number(input.value);
    if(!input.value.trim()||!Number.isFinite(score)||score<0||score>maxSeriesScore(segment))throw Error(`Kontrollér serie ${input.dataset.seriesNumber}.`);
    return {segment_id:Number(input.dataset.segmentId),series_number:Number(input.dataset.seriesNumber),score};
  });
  await q(db.rpc('record_discipline_result', {p_result:payload,p_series:values}));
}
async function saveCorrections(){
  const reason=$id('correctionReason').value.trim();
  if(reason.length<5)throw Error('Begrundelsen skal være mindst 5 tegn.');
  const series=[...$id('seriesInputs').querySelectorAll('input[data-segment-id]')].map(input=>({
    segment_id:Number(input.dataset.segmentId),
    series_number:Number(input.dataset.seriesNumber),
    score:Number(input.value)
  }));
  const time=normalizeTime($id('shot_time').value);
  await q(db.rpc('correct_final_result',{
    p_result_id:editingResult.id,
    p_shot_date:$id('shot_date').value,
    p_shot_time:time,
    p_kind:$id('kind').value,
    p_at_home:$id('home').checked,
    p_duration_minutes:$id('duration_minutes').value?Number($id('duration_minutes').value):null,
    p_note:$id('note').value.trim()||null,
    p_series:series,
    p_reason:reason
  }));
}
function closeEditor(){ $id('editor').hidden=true;$id('statistics').hidden=false;$id('resultForm').reset(); }
async function start(){
  const {data:{user}}=await sb.auth.getUser();
  $id('login').hidden=!!user;$id('statistics').hidden=!user;
  if(!user)return;
  currentPerson=await person();await loadRoster();await loadSelected();
  if (!reportEntry) return;
  if (roster.length===1 && disciplines.length===1 && !$id('newResult').disabled) openNew();
  else if (roster.length>1) $id('athletePicker').focus();
  else if (disciplines.length>1) $id('disciplinePicker').focus();
}
$id('loginForm').addEventListener('submit',async e=>{e.preventDefault();try{const {error}=await sb.auth.signInWithPassword({email:$id('email').value.trim(),password:$id('password').value});if(error)throw error;await start();}catch(err){say(err.message);}});
$id('athletePicker').addEventListener('change',async e=>{selectedPersonId=e.target.value;try{selectedDiscipline=null;await loadSelected();}catch(err){say('Statistik kunne ikke hentes: '+err.message);}});
$id('disciplinePicker').addEventListener('change',async e=>{selectedDiscipline=e.target.value;try{await loadSelected();}catch(err){say('Statistik kunne ikke hentes: '+err.message);}});
$id('refresh').addEventListener('click',()=>loadSelected().then(()=>setStatus('Statistikken er opdateret.')).catch(e=>say('Statistik kunne ikke opdateres: '+e.message)));
$id('resetDates').addEventListener('click',()=>{$id('fromDate').value='';$id('toDate').value='';$id('periodMenu').open=false;render();});
for(const id of ['fromDate','toDate','homeFilter','kindFilter','durationFilter','durationOperator','durationMinutesFilter','timeFilter'])$id(id).addEventListener('change',render);
$id('durationFilter').addEventListener('change',()=>{
  $id('customDurationWrap').hidden=$id('durationFilter').value!=='custom';
  render();
});
$id('clearFilters').addEventListener('click',()=>{
  for(const id of ['fromDate','toDate'])$id(id).value='';
  for(const id of ['homeFilter','kindFilter','durationFilter','timeFilter'])$id(id).value='all';
  $id('durationOperator').value='under';$id('durationMinutesFilter').value='';
  $id('customDurationWrap').hidden=true;$id('periodMenu').open=false;
  render();
});
for(const id of ['showEM','showVM','showTrend'])$id(id).addEventListener('change',()=>drawChart(activeRows().map(resultTotal)));
$id('newResult').addEventListener('click',openNew);
$id('back').addEventListener('click',closeEditor);$id('cancel').addEventListener('click',closeEditor);
$id('resultForm').addEventListener('submit',async e=>{
  e.preventDefault();$id('saveResult').disabled=true;$id('formError').textContent='';
  let saved=false;
  try{
    if(correctionMode)await saveCorrections();else await saveNewResult();
    saved=true;
    closeEditor();await loadSelected();say(correctionMode?'Rettelsen er gemt som en ny resultatversion.':'Resultatet er indberettet.');
  }catch(err){
    if (saved) say('Resultatet er gemt. Oversigten kunne ikke opdateres.');
    else $id('formError').textContent='Kunne ikke gemme: '+err.message;
  }
  finally{$id('saveResult').disabled=false;}
});
window.addEventListener('resize',()=>{if(!reportEntry&&!$id('statistics').hidden)drawChart(activeRows().map(resultTotal));});
start().catch(e=>say('Statistik kunne ikke indlæses: '+e.message));
