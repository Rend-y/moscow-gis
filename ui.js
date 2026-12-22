'use strict';
const $=id=>document.getElementById(id);
const show=(id,yes)=>$(id).hidden=!yes;
const say=(id,s)=>$(id).textContent=s;
const fail=e=>say('notice',e.message);
const bind=(id,fn,event='onclick')=>$(id)[event]=async e=>{
  e.preventDefault(); say('notice','');
  try { await fn(e); } catch(ex) { fail(ex); }
};
async function api(url,body) {
  const r=await fetch(url,body?{method:'POST',body:JSON.stringify(body),
    headers:{'Content-Type':'application/json'}}:{});
  const data=await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
const names={visitor:'Посетитель',operator:'Оператор',analyst:'Аналитик',
  admin:'Администратор'};
let state,view='map',area='',selected=null,points=[],request='',serial=0;
const layer=()=>Number($('layer').value);
async function catalog() {
  const old=layer();
  state=await api('/catalog');
  say('user',names[state.role]+(state.user?' · '+state.user:''));
  say('enter',state.user?'Выйти':'Войти');
  show('jobsTab',state.role==='operator');
  show('adminTab',state.role==='admin');
  $('layer').replaceChildren(...state.layers.map(l=>
    new Option(l.title+(l.current?' · v'+l.current:' · скрыт'),l.id)));
  if(state.layers.some(l=>l.id===old)) $('layer').value=old;
}
async function tab(key) {
  view=key;
  for(const k of ['jobs','map','admin'])
    $(k+'Tab').classList.toggle('active',k===key);
  say('title',{map:'Карта объектов',jobs:'Версии и загрузка',admin:'Управление'}[key]);
  show('filter',key!=='admin');
  for(const el of [...$('filter').children]) if(el.id!=='layer') el.hidden=key!=='map';
  show('export',key==='map' && state.role==='analyst');
  show('grid',key==='map'); show('jobs',key==='jobs'); show('admin',key==='admin');
  if(key==='map') await search();
  if(key==='jobs') await historyRows();
  if(key==='admin') await audit();
}
for(const k of ['jobs','map','admin']) bind(k+'Tab',()=>tab(k));
bind('enter',async()=>{
  if (!state.user) return $('dialog').showModal();
  await api('/logout',{}); location.reload();
});
bind('cancel',()=>$('dialog').close());
bind('auth',async()=>{
  try {
    await api('/login',{name:$('login').value,password:$('password').value});
    location.reload();
  } catch(e) { say('error',e.message); }
},'onsubmit');
function button(s,fn) {
  const b=document.createElement('button');b.textContent=s;
  b.onclick=()=>{say('notice','');Promise.resolve().then(fn).catch(fail);};
  return b;
}
function choose(i) {
  const p=points[i],a=p.properties;
  selected=i;
  say('card',a.code+' · '+a.name+' — '+(a.note||'Без описания')+
    ' ('+p.geometry.coordinates.join(', ')+')');
  for(const [j,el] of [...$('list').children].entries())
    el.classList.toggle('selected',j===i);
  $('results').scrollTop=0;
  const t=targets[i];
  if(t&&(t.x<20||t.y<20||t.x>c.clientWidth-20||t.y>c.clientHeight-20)){
    [camera.x,camera.y]=project(p.geometry.coordinates);
  }
  draw();
}
async function search() {
  const ticket=++serial;
  const params=new URLSearchParams({layer:layer(),q:$('q').value,bbox:area});
  const active=state.layers.find(l=>l.id===layer())?.current;
  const data=active?await api('/features?'+params):{features:[]};
  if(ticket!==serial)return;
  request=params+'&v='+data.version;
  points=data.features;selected=null;say('card','');
  say('count','Найдено объектов · '+points.length);
  $('list').replaceChildren(...points.map((p,i)=>{
    const b=button((i+1)+'. '+p.properties.name,()=>choose(i));
    const s=document.createElement('small');
    s.textContent=p.properties.code+'   /   '+p.geometry.coordinates.join('°, ')+'°';
    b.append(s);return b;
  }));
  if(!points.length) say('list',active?'Измените запрос или область':'Нет публикации');
  selectMode(false);camera=null;
  draw();
}
bind('filter',search,'onsubmit');
bind('reset',()=>{area='';$('q').value='';return search();});
$('layer').onchange=()=>{
  area='';$('q').value='';say('protocol','Выберите файл GeoJSON');
  tab(view).catch(fail);
};
bind('export',async()=>{
  const data=await api('/export?'+request);
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],
    {type:'application/geo+json'}));
  a.download='layer-'+layer()+'-v'+data.version+'.geojson';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
});
function table(id,head,rows) {
  const t=$(id);t.replaceChildren();
  for(const [i,values] of [head,...rows].entries()) {
    const tr=t.insertRow();
    for(const val of values) {
      const cell=document.createElement(i?'td':'th');tr.append(cell);
      if(Array.isArray(val))cell.append(...val);else cell.textContent=val;
    }
  }
}
function report(r) {
  const errors=r.issues.filter(e=>!e.warning).length;
  say('protocol',['Задание № '+r.id+' · '+r.status+' · Ошибок: '+errors+
    ' · Предупреждений: '+(r.issues.length-errors),
    ...r.issues.map(e=>'№ '+e.row+' · '+(e.warning?'Замечание: ':'')+e.msg)].join('\n'));
}
async function publish(version) {
  if(!confirm(version?'Опубликовать версию '+version+'?':'Снять слой с публикации?'))return;
  await api('/publish',{layer:layer(),version});
  await catalog();await historyRows();
  say('protocol',version?'На карте версия '+version:'Слой скрыт с карты');
}
async function historyRows() {
  const rows=await api('/jobs?layer='+layer());
  table('history',['№','Время UTC','Объектов','Итог','Версия','Действия'],rows.map(r=>{
    const a=[button('Протокол',async()=>report(await api('/report?id='+r.id)))];
    if(r.version)a.push(button('Опубликовать',()=>publish(r.version)));
    return [r.id,r.stamp,r.total,r.status,r.version||'—',a];
  }));
}
bind('upload',async()=>{
  const f=$('file').files[0];
  if(!f || f.size>4194304)throw Error('Выберите файл размером до 4 МиБ');
  let data;
  try { data=JSON.parse(await f.text()); }catch{throw Error('Ошибка JSON');}
  report(await api('/import',{layer:layer(),data}));await historyRows();
});
bind('hide',()=>publish(null));
async function audit() {
  const from=$('from').value,to=$('to').value;
  if(from && to && from>to)throw Error('Начало периода позже конца');
  $('role').disabled=$('assign').disabled=true;
  try {
  const r=await api('/admin?'+new URLSearchParams({from,to,action:$('action').value}));
  $('role').value=r.users.find(u=>u.login==='guest').role;
  table('log',['Время UTC','Пользователь','Действие','Подробности'],
    r.log.map(x=>[x.stamp,x.actor,x.action,x.detail]));
  } finally { $('role').disabled=$('assign').disabled=false; }
}
bind('period',audit,'onsubmit');
bind('assign',async()=>{await api('/role',{role:$('role').value});await audit();});

