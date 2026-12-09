import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
export const sb=createClient(SUPABASE_URL,SUPABASE_ANON_KEY),db=sb.schema('tp_next');
export const $=id=>document.getElementById(id);
export const say=s=>{const el=$('status');if(el)el.textContent=s;};
export async function q(request){const {data,error}=await request;if(error)throw error;return data;}
export const rpc=(name,args={})=>q(db.rpc(name,args));
export function elem(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=String(text);if(cls)e.className=cls;return e;}
export function link(text,href){const a=elem('a',text,'button');a.href=href;return a;}
export function button(text,fn,cls){const b=elem('button',text,cls);b.type='button';b.addEventListener('click',async()=>{b.disabled=true;try{await fn();}catch(e){say('Fejl: '+e.message);}finally{b.disabled=false;}});return b;}
export function eventId(){return new URLSearchParams(location.search).get('id');}
export async function session(){const {data:{user}}=await sb.auth.getUser();if(!user){location.href='dashboard.html';throw Error('Log ind på forsiden først.');}return user;}
export async function person(){const user=await session();return q(db.from('people').select('id,full_name').eq('auth_user_id',user.id).single());}
export async function coachGroups(){const p=await person();const [roles,members]=await Promise.all([q(db.from('group_role_grants').select('group_id,role').eq('person_id',p.id)),q(db.from('group_memberships').select('group_id,status').eq('person_id',p.id))]);const active=new Set(members.filter(m=>m.status==='active').map(m=>m.group_id));return new Set(roles.filter(r=>active.has(r.group_id)&&['coach','group_admin'].includes(r.role)).map(r=>r.group_id));}
export function setNav(active){
 const nav=$('nav');if(!nav)return;
 const header=nav.closest('header');const brand=header?.querySelector('strong');
 if(brand){const a=elem('a','Team Pistol','brand');a.href='dashboard.html';brand.replaceWith(a);}
 const pages=[['Forside','dashboard.html'],['Min profil','index.html'],['Statistik','statistics.html'],['Atletaftaler','agreements.html'],['Aktiviteter','events.html'],['Notifikationer','notifications.html']];
 nav.replaceChildren();for(const [name,href] of pages){const a=elem('a',name);a.href=href;if(active===href)a.setAttribute('aria-current','page');nav.append(a);}
}
export function setupAccount(user){
 const header=$('nav')?.closest('header');if(!header||header.querySelector('.account'))return;
 const right=elem('div',null,'account');const profile=elem('a','👤','avatar');profile.href='index.html';profile.setAttribute('aria-label','Min profil');
 const logout=elem('button','Log ud');logout.type='button';logout.addEventListener('click',async()=>{await sb.auth.signOut();location.href='dashboard.html';});
 right.append(profile,logout);header.append(right);
}
export async function eventDetail(){const id=eventId();if(!id)throw Error('Stævne-ID mangler. Åbn stævnet fra oversigten.');return q(db.from('events').select('*').eq('id',id).single());}
export function init(title,active){document.title='Team Pistol · '+title;setNav(active);const back=$('back');if(back)back.href=active==='events.html'?(eventId()?'event.html?id='+encodeURIComponent(eventId()):'events.html'):'dashboard.html';}
export function date(s){return s?new Date(s).toLocaleString('da-DK'):'–';}
export function checkboxGroup(root,values,selected=[]){root.replaceChildren();for(const [value,label] of values){const l=elem('label');const c=elem('input');c.type='checkbox';c.value=value;c.checked=selected.includes(value);l.append(c,document.createTextNode(' '+label));root.append(l);}}
export function chosen(root){return [...root.querySelectorAll('input:checked')].map(x=>x.value);}
