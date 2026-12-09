import { $, sb, db, q, init, setupAccount, elem, say, person } from './shared.js';

init('Statistik','statistics.html');
const limits={
  dame:{EM:[573,570,565],VM:[578,576,572]},
  herre:{EM:[580,578,573],VM:[581,579,577]},
  dame_junior:{EM:[564,560,556],VM:[573,568,563]},
  herre_junior:{EM:[569,565,561],VM:[575,572,566]}
};
const classLabels={dame:'Dame',herre:'Herre',dame_junior:'Dame Junior',herre_junior:'Herre Junior'};
const lineColors=['#c83d42','#259b63','#273746'];
let currentPerson=null, roster=[], selectedPersonId=null, results=[], seriesRows=[], shooterClass=null;
const fmt=v=>v==null?'–':Number(v).toLocaleString('da-DK',{maximumFractionDigits:1});
const avg=a=>a.length?a.reduce((s,v)=>s+Number(v),0)/a.length:null;
const sumSeries=r=>r.series.reduce((s,x)=>s+Number(x.score),0);
function pair(root,label,value){const d=elem('div',null,'pair');d.append(elem('span',label),elem('b',value));root.append(d);}
function activeRows(){const from=$('fromDate').value,to=$('toDate').value;return results.filter(r=>(!from||r.shot_date>=from)&&(!to||r.shot_date<=to));}
async function loadRoster(){
  try{roster=await q(db.rpc('my_coach_roster'))||[];}catch{roster=[];}
  const people=new Map();for(const a of roster){const id=a.athlete_id||a.person_id;if(id&&!people.has(id))people.set(id,{id,name:a.full_name});}
  // Vis altid brugerens egen profil som valg, også hvis vedkommende selv er træner.
  people.set(currentPerson.id,{id:currentPerson.id,name:currentPerson.full_name+' (mig)'});
  const options=[...people.values()];
  if(options.length){$('athletePickerWrap').hidden=false;$('athletePicker').replaceChildren();for(const a of options)$('athletePicker').add(new Option(a.name,a.id));
    if(!options.some(a=>a.id===selectedPersonId))selectedPersonId=options[0].id;$('athletePicker').value=selectedPersonId;
  }else{$('athletePickerWrap').hidden=true;selectedPersonId=currentPerson.id;}
}
async function loadSelected(){
  if(!selectedPersonId)throw Error('Der er ikke valgt en skytte.');
  const [classRows, resultRows]=await Promise.all([
    q(db.from('person_shooter_classes').select('shooter_class').eq('person_id',selectedPersonId).limit(1)),
    q(db.from('results').select('id,athlete_person_id,discipline_code,shot_date,shot_time,kind,at_home,duration_minutes,note,status').eq('athlete_person_id',selectedPersonId).eq('discipline_code','AIR10').eq('status','final').order('shot_date').order('shot_time'))
  ]);
  shooterClass=classRows?.[0]?.shooter_class||null;
  results=resultRows||[];
  if(results.length){const ids=results.map(r=>r.id);seriesRows=await q(db.from('result_series').select('result_id,series_number,score').in('result_id',ids).order('series_number'));}
  else seriesRows=[];
  const byResult=new Map();for(const s of seriesRows){if(!byResult.has(s.result_id))byResult.set(s.result_id,[]);byResult.get(s.result_id).push(s);}
  results=results.map(r=>({...r,series:(byResult.get(r.id)||[]).sort((a,b)=>a.series_number-b.series_number)})).filter(r=>r.series.length===6);
  render();
}
function render(){
  const selected=activeRows(),totals=selected.map(sumSeries),allTotals=results.map(sumSeries);
  $('latest').textContent=fmt(allTotals.at(-1));$('average').textContent=fmt(avg(totals));$('recent').textContent=fmt(avg(allTotals.slice(-10)));$('best').textContent=fmt(allTotals.length?Math.max(...allTotals):null);
  $('classInfo').textContent=shooterClass?`Skytteklasse: ${classLabels[shooterClass]||shooterClass}. Kvalifikationsgrænser vises i grafen.`:'Skytteklasse mangler. Resultater vises, men EM-/VM-grænser kan ikke vises før klassen er registreret.';
  $('chartCount').textContent=`Viser ${selected.length} af ${results.length} resultater i valgt periode.`;
  const seriesRoot=$('seriesStats');seriesRoot.replaceChildren();for(let i=1;i<=6;i++)pair(seriesRoot,'Serie '+i,fmt(avg(selected.map(r=>Number(r.series.find(s=>s.series_number===i)?.score)).filter(Number.isFinite))));
  const period=$('periodStats');period.replaceChildren();pair(period,'Antal resultater',String(selected.length));pair(period,'Gennemsnit',fmt(avg(totals)));pair(period,'Højeste resultat',fmt(totals.length?Math.max(...totals):null));
  const recent=$('recentStats');recent.replaceChildren();for(const n of [5,10,20])pair(recent,'Seneste '+n,fmt(avg(allTotals.slice(-n))));
  const history=$('history');history.replaceChildren();for(const r of [...selected].reverse()){const tr=elem('tr');const values=[r.shot_date,r.shot_time?.slice(0,5)||'',...r.series.map(s=>fmt(s.score)),fmt(sumSeries(r)),r.at_home?'Ja':'Nej',r.kind==='training'?'Træning':'Konkurrence'];for(const v of values)tr.append(elem('td',v));history.append(tr);}
  drawChart(selected.map(sumSeries));
}
function drawChart(values){
  const canvas=$('chart'),w=Math.max(320,canvas.clientWidth||320),h=300,dpr=window.devicePixelRatio||1;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);const c=canvas.getContext('2d');c.scale(dpr,dpr);
  const category=limits[shooterClass],lines=[];for(const comp of ['EM','VM']){if(!(comp==='EM'?$('showEM').checked:$('showVM').checked)||!category)continue;category[comp].forEach((value,i)=>lines.push({comp,value,index:i}));}
  const legend=$('legend');legend.replaceChildren();for(const l of lines){const chip=elem('span',null,'chip'),swatch=elem('i');swatch.style.background=lineColors[l.index];chip.append(swatch,document.createTextNode(`${l.comp} · Top ${[8,15,30][l.index]}: ${l.value}`));legend.append(chip);}
  const lo=Math.min(525,...values,...lines.map(x=>x.value))-5,hi=Math.max(590,...values,...lines.map(x=>x.value))+5,left=45,right=w-15,top=15,bottom=265,x=i=>left+(right-left)*i/Math.max(1,values.length-1),y=v=>bottom-(v-lo)*(bottom-top)/(hi-lo);
  c.font='12px system-ui';for(let v=Math.ceil(lo/10)*10;v<=hi;v+=10){c.strokeStyle='#e6edf5';c.beginPath();c.moveTo(left,y(v));c.lineTo(right,y(v));c.stroke();c.fillStyle='#73849a';c.fillText(String(v),5,y(v)+4);}
  for(const l of lines){c.save();c.lineWidth=2;c.strokeStyle=lineColors[l.index];c.setLineDash(l.comp==='VM'?[4,5]:[10,4]);c.beginPath();c.moveTo(left,y(l.value));c.lineTo(right,y(l.value));c.stroke();c.restore();}
  if(!values.length){c.fillStyle='#73849a';c.fillText('Ingen resultater i perioden',left+15,150);return;}
  c.strokeStyle='#326cda';c.lineWidth=2;c.beginPath();values.forEach((v,i)=>i?c.lineTo(x(i),y(v)):c.moveTo(x(i),y(v)));c.stroke();
  if($('showTrend').checked&&values.length>1){const n=values.length,sx=n*(n-1)/2,sy=values.reduce((a,b)=>a+b,0),sxy=values.reduce((a,b,i)=>a+i*b,0),sxx=n*(n-1)*(2*n-1)/6,m=(n*sxy-sx*sy)/(n*sxx-sx*sx),b=(sy-m*sx)/n;c.strokeStyle='#119f92';c.lineWidth=3;c.beginPath();c.moveTo(x(0),y(b));c.lineTo(x(n-1),y(b+m*(n-1)));c.stroke();}
}
async function start(){const {data:{user}}=await sb.auth.getUser();$('login').hidden=!!user;$('statistics').hidden=!user;if(!user)return;setupAccount(user);currentPerson=await person();await loadRoster();await loadSelected();}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();try{const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;await start();}catch(err){say(err.message);}});
$('athletePicker').addEventListener('change',async e=>{selectedPersonId=e.target.value;try{await loadSelected();}catch(err){say('Statistik kunne ikke hentes: '+err.message);}});
$('refresh').addEventListener('click',()=>loadSelected().catch(e=>say('Statistik kunne ikke opdateres: '+e.message)));
$('resetDates').addEventListener('click',()=>{$('fromDate').value='';$('toDate').value='';render();});for(const id of ['fromDate','toDate'])$(id).addEventListener('change',render);
for(const id of ['showEM','showVM','showTrend'])$(id).addEventListener('change',()=>drawChart(activeRows().map(sumSeries)));
window.addEventListener('resize',()=>{if(!$('statistics').hidden)drawChart(activeRows().map(sumSeries));});
start().catch(e=>say('Statistik kunne ikke indlæses: '+e.message));
