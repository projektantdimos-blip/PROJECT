'use strict';
var TODAY,WEEK,T0,NOWM,TZ=[],QS=[],COR=[],MY=[],FWD=[],INC=[],MSG=[],DONE=[],MV={},ED=null,MYF='all',movesToday=0;
var URL_TZ='./index.html#/tz-registry',CORREG={};
const $=id=>document.getElementById(id);
const preview=window.opsPreview;
if(preview)URL_TZ='https://projektantdimos-blip.github.io/PROJECT/#/tz-registry';
let data,busy=false;
const api=(path,body)=>parent.DS.tzRegistryApi(path,body);
function paint(d){
  data=d;T0=d.today;TODAY=pd(T0);WEEK=pd(T0);WEEK.setDate(WEEK.getDate()-(WEEK.getDay()+6)%7);
  NOWM=mins(d.time);TZ=d.tz;QS=d.questions;COR=d.projects;INC=d.calls;MY=d.mine;FWD=d.forward;MSG=d.messages||[];
  CORREG.atCust=COR.filter(x=>x.dir==='app').length;DONE=[];MV={};movesToday=0;
  for(const e of d.events){
    const dir=(e.action==='Согласовали'||e.action==='Получила замечания')?'app':e.action==='Отметила «Работа сдана»'?'hand':COR.find(x=>x.p===e.oid)?.dir||'tz';
    const key=e.qid?'q'+e.qid:(dir==='tz'?'t':dir)+e.oid;
    if(e.action==='Перенесено'){MV[key]={d:e.due,why:e.reason};if(e.day===T0)movesToday++;}
    else {delete MV[key];if(e.day===T0){DONE=DONE.filter(x=>x.key!==key);DONE.push({key,p:e.oid,dir,a:e.action,d:e.due,s:e.step});}}
  }
  $('h1').textContent='Сегодня, '+TODAY.toLocaleDateString('ru-RU',{weekday:'short',day:'numeric',month:'long'});
  $('person').textContent=d.name||'';
  $('view').innerHTML=renderToday();
  markNewRows(d);
  document.querySelectorAll('.th > div').forEach(cell=>{
    const label=cell.textContent.trim();
    const tip=THT[cell.parentElement.classList[0]+'|'+label]||THT[label];
    if(tip){cell.dataset.tip=tip;cell.classList.add('hq');cell.tabIndex=0;}
  });
}
// Remember visible rows separately for each employee on this device.
function markNewRows(d){
  const storageKey='ds.ops.today.rows.'+(preview?'preview':(d.user_id||d.name));
  let previous;
  try{previous=JSON.parse(localStorage.getItem(storageKey));}catch{}
  const state={...previous};
  for(const row of document.querySelectorAll('#view .tyw')){
    const line=row.parentElement;
    const key=row.dataset.rowKey;
    const fresh=previous&&Object.hasOwn(previous,key)?previous[key]:Boolean(previous||MY.some(x=>key==='mine:'+x.id&&x.isNew));
    state[key]=fresh;
    if(fresh){
      const dot=document.createElement('span');dot.className='dot';
      dot.dataset.tip='Новое с последнего просмотра. Нажмите на строку, чтобы убрать точку.';
      row.querySelector('.tyin').prepend(dot);
      line.addEventListener('click',()=>{dot.remove();state[key]=false;save();},{once:true,capture:true});
    }
  }
  function save(){try{localStorage.setItem(storageKey,JSON.stringify(state));}catch{}}
  save();
}
function showHint(event){
  const el=event.target.closest('[data-tip],[title]'), box=$('tipb');
  const hint=el&&(el.dataset.tip||el.title);
  if(!hint){box.hidden=true;return;}
  box.textContent=hint.replace(/<\/?b>/g,'');
  box.hidden=false;
  const r=el.getBoundingClientRect();
  box.style.left=Math.max(8,Math.min(innerWidth-box.offsetWidth-8,r.left+(r.width-box.offsetWidth)/2))+'px';
  box.style.top=(r.top>=box.offsetHeight+10?r.top-box.offsetHeight-6:r.bottom+6)+'px';
}
document.addEventListener('mouseover',showHint);
document.addEventListener('focusin',showHint);
for(const event of ['scroll','focusout','mouseleave'])document.addEventListener(event,()=>{$('tipb').hidden=true;},true);
function msg(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(msg.timer);msg.timer=setTimeout(()=>$('toast').hidden=true,5000);}
async function load(){try{paint(preview||await api('/today/ops'));}catch(e){$('view').textContent='Не удалось загрузить окно: '+e.message;}}
function field(name,label,type='text',options=[],value='',required=true,placeholder=''){
  const attrs=' name="'+name+'" placeholder="'+esc(placeholder)+'" '+(name==='due'?'min="'+T0+'" ':'')+(required?'required':'');
  const input=(options.length||type==='')?'<select'+attrs+'>'+options.map(o=>{const [v,t]=Array.isArray(o)?o:[o,o];return '<option value="'+esc(v)+'">'+esc(t)+'</option>';}).join('')+'</select>':
    type==='textarea'?'<textarea'+attrs+'>'+esc(value)+'</textarea>':'<input'+attrs+' type="'+type+'" value="'+esc(value)+'">';
  return '<label class="fld"><span>'+esc(label).replace(/ \*$/,' <i>*</i>')+'</span>'+input+'</label>';
}
function addressee(name){
  return ({Иван:'Ивану',Кристина:'Кристине',Оля:'Оле',Александр:'Александру',Дмитрий:'Дмитрию',Яна:'Яне'})[name]||name;
}
function questionContext(q){
  return [q.number&&'№'+q.number,q.topic||(!q.status&&q.note),q.title].filter(Boolean).join(' · ');
}
function opsDialog(options){
  return todayDialog({...options,setup(form){
    const modal=form.closest('dialog');
    modal.className='md ops-modal';
    const header=form.querySelector('header'),footer=form.querySelector('footer');
    header.className='mh';footer.className='mf';
    const close=header.querySelector('button');
    close.className='x';close.textContent='×';
    const body=form.querySelector('.td-modal-body');
    body.className='mb';
    body.querySelector('[role="alert"]').className='err';
    footer.querySelector('[data-dismiss]').className='b';
    footer.querySelector('[type=submit]').className='b '+(options.title==='Вопрос или возврат по ТЗ'||options.submitLabel==='+ Добавить'?'p':'gr');
    for(const pair of body.querySelectorAll('.pair'))pair.className='row2';
    for(const group of body.querySelectorAll('fieldset.td-choice')){
      group.className='fld ops-choice';
      group.querySelector('.row2').className='opts';
      for(const choice of group.querySelectorAll('label'))choice.className='op';
    }
    options.setup?.(form);
  }});
}
function dialog(title,fields,fn,submitLabel="Сохранить",subtitle=""){
  return opsDialog({role:"ops",title,fields,submitLabel,subtitle,onSubmit:fn});
}
const people=()=>data.people.map(x=>[x.id,x.name]);
async function change(body){
  if(preview){msg('Предпросмотр на снимке CRM. Запись отключена.');return;}
  await api('/today/ops/action',body);await load();
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b||busy)return;const a=b.dataset;
 try{
 if('cancel' in a){$('ovl').replaceChildren();return;}
 if(a.qlater){
   const q=data.inbox.find(x=>x.id===Number(a.qlater));
   const times=[["","выбрать"]];
   for(let m=720;m<=1140;m+=30)if(m>NOWM){const time=String(Math.floor(m/60)).padStart(2,"0")+":"+(m%60?"30":"00");times.push([time,"сегодня "+time]);}
   times.push(["+1 10:00","завтра 10:00"],["+1 12:00","завтра 12:00"]);
   dialog("Отвечу позже · "+addressee(q.author),field("until","Отвечу до *","",times)+field("comment","Комментарий","textarea",[],"",false,"Например: жду ответа заказчика, он обещал перезвонить до обеда")+
     '<div class="aihint">'+esc(q.author)+' увидит срок и комментарий.</div>',v=>change({action:"question_later",id:q.id,...v}),"Сообщить срок",questionContext(q));
 }
 if(a.qcustomer)await change({action:'question_customer',id:+a.qcustomer});
 if(a.qdesign){
   const leads=data.people.filter(u=>u.position==="design");
   if(leads.length===1)await change({action:"question_design",id:+a.qdesign,to:leads[0].id});
   else if(leads.length)dialog("Передать вопрос",field("to","Руководитель проектного отдела *","",[["","— выберите —"],...leads.map(u=>[u.id,u.name])]),v=>change({action:"question_design",id:+a.qdesign,to:Number(v.to)}),"Передать");
   else msg("Нет активных руководителей проектного отдела");
 }
 if(a.qreply){const q=data.inbox.find(x=>x.id===Number(a.qreply));dialog('Ответ '+addressee(q.author),field('text','Ваш ответ *','textarea',[],'',true,'Например: заказчик просит ППКП в помещении охраны, 1 этаж')+'<span class="aihint">Ответ получит '+esc(q.author)+' в «Сегодня».</span>',async v=>{
   if(preview){msg('Предпросмотр на снимке CRM. Запись отключена.');return;}
   await api('/tasks/'+Number(a.qreply)+'/reply',{text:v.text});await load();
 },'Отправить ответ',questionContext(q));}
 if(a.myf){MYF=a.myf;paint(data);return;}
 if(a.goto){parent.location.hash='#/tz-registry';return;}
 if(b.id==='addmy'||b.id==='addmy2')dialog('Новая задача',field('title','Что сделать *','text',[],'',true,'Например: обновить реестр ТЗ')+'<div class="pair">'+field('due','Срок','date',[],T0,false)+field('requested_by','Кто поставил','',["сама",...new Set(data.people.map(u=>u.name))])+'</div>',v=>change({action:'mine',...v}),'Добавить','Попадёт в блок «Мои задачи». Если задачу поставил коллега, выберите кто.');
 if(a.my){const t=MY.find(x=>x.id===+a.my);await change({action:'toggle',id:t.id,done:!t.ok});}
 if(b.id==='addfw')dialog('Передать вопрос коллеге','<div class="pair">'+field('source','Откуда','',['WhatsApp','Telegram','почта','другое'])+field('to','Кому','',people())+'</div>'+field('customer','Заказчик и проект','text',[],'',false,'Например: ИП Гордиенко, №368')+field('text','Вопрос *','textarea',[],'',true,'Вставьте текст сообщения или напишите суть одной строкой')+'<span class="aihint">Если вопрос пришёл в мессенджере, укажите заказчика и проект и вставьте текст сообщения.</span>',v=>change({action:'forward',...v}),'Передать','Вопрос появится у коллеги в «Сегодня» со сроком ответа до 2 часов, а у вас — в «Вопросы, переданные коллегам». Проектировщикам можно писать напрямую, например уточнить, что запросить у заказчика.');
 if(a.frem||a.fclose)await change({action:a.frem?'remind':'close',id:+(a.frem||a.fclose)});
 if(a.incundo)await change({action:'undo_call',call_id:a.incundo});
 if(a.inc){
   const [id,what]=a.inc.split('|'),call=INC.find(c=>String(c.id)===id);
   const save=async v=>{
     await change({action:'call',call_id:id,customer:call.who,...v,to:v.to||null});
     if(preview)return;
     const bar=$('toast');bar.replaceChildren(document.createTextNode('Звонок обработан. '));
     const undo=document.createElement('button');undo.textContent='Отменить';undo.className='b ghost sm';
     undo.onclick=async()=>{try{await change({action:'undo_call',call_id:id});msg('Отменено');}catch(err){msg(err.message);}};
     bar.append(undo);bar.hidden=false;clearTimeout(msg.timer);msg.timer=setTimeout(()=>bar.hidden=true,15000);
   };
   if(what==='fail')await save({text:'Не дозвонилась'});
   else {
     const choices=[['self','Решила сама'],...data.people.filter(p=>['design','sales','owner'].includes(p.position)).map(p=>[String(p.id),'Передать '+addressee(p.name)])];
     opsDialog({role:'ops',title:'Перезвонила · '+call.who,subtitle:['Пропущенный в '+call.t,call.ph,call.p&&'проект №'+call.p].filter(Boolean).join(' · '),
       fields:field('text','Итог разговора, суть вопроса *','textarea',[],call.ai||'')+'<div class="aihint">'+(call.ai?'Подставлено из записи звонка. Проверьте и поправьте.':'Запишите итог разговора.')+'</div>'+
         '<fieldset class="td-choice"><legend>Что дальше *</legend><div class="pair">'+choices.map(([v,t])=>'<label><input name="result" type="radio" required value="'+esc(v)+'">'+esc(t)+'</label>').join('')+'</div></fieldset><div class="aihint" hidden data-forward-hint></div>',
       setup(form){const hint=form.querySelector('[data-forward-hint]');
         function update(){const target=data.people.find(x=>String(x.id)===form.elements.result.value);hint.hidden=!target;
           hint.textContent=target?'Получатель: '+target.name+'. Вопрос появится в «Сегодня», срок ответа — до 2 часов.':'';}
         if(what==='toSasha'){const sales=data.people.filter(p=>p.position==='sales');if(sales.length===1)form.elements.result.value=String(sales[0].id);}
         form.onchange=update;update();},
       submitLabel:'Сохранить',onSubmit:v=>save({text:v.text,to:v.result==='self'?null:Number(v.result)})});
   }
 }
 if(a.qs){
   const project=tz(+a.qs);if(!project)return;
   opsDialog({role:"ops",title:"Вопросы по ТЗ · №"+project.number,subtitle:[project.cu,project.wk].filter(Boolean).join(" · "),
     fields:allQ(project.p).map(q=>'<div class="fl"><b>'+esc(q.kind)+' · '+esc(q.item)+'</b>'+esc(q.text)+'<br><span class="sb">'+esc([dmw(q.date),q.why&&"почему пропустили: "+q.why,q.lost&&"потеряно "+q.lost+" р.д."].filter(Boolean).join(" · "))+'</span><div style="margin-top:6px">'+
       (q.open?'<button type="button" class="b sm gr" data-closequestion="'+q.id+'">Закрыть: ответ дан</button>':esc(q.how||"Закрыт"))+'</div></div>').join(""),
     dismissLabel:"Готово",submitLabel:"+ Добавить",
     setup(form){form.onclick=async e=>{const id=e.target.dataset.closequestion;if(!id)return;if(preview){msg("Предпросмотр на тестовых данных");return;}
       try{await api("/tz-registry/"+project.p,{action:"close",question_id:Number(id)});await load();form.closest("dialog").close();}
       catch(error){form.querySelector("[role=alert]").textContent=error.message;}};},
     onSubmit(){document.getElementById("addq").click();const select=document.querySelector("dialog:last-of-type select[name=oid]");if(select)select.value=String(project.p);}});
 }
 if(b.id==='addq'){
   if(!TZ.length){msg('В реестре нет доступных проектов');return;}
   const kinds=['Возврат заказчику','Вопрос заказчика','Возврат от проектировщика','Вопрос проектировщика'];
   const reasons=['Не проверила по плану','Заказчик заполнил не всё, не заметила','Пункта нет в форме ТЗ','Изменилось у заказчика после передачи','Другое'];
   opsDialog({role:'ops',title:'Вопрос или возврат по ТЗ',
     subtitle:'Попадёт в вопрос 2 пятничного отчёта. Вопрос проектировщика сразу встанет первым во вкладку «Сегодня».',
     fields:field('oid','Проект *','',TZ.map(r=>[r.p,'№'+r.number+' · '+r.cu+(r.wk?' · '+r.wk:'')]))+
       '<fieldset class="td-choice"><legend>Что произошло *</legend><div class="pair">'+kinds.map(k=>'<label><input type="radio" name="kind" required value="'+k+'">'+k+'</label>').join('')+'</div></fieldset>'+
       '<div class="pair">'+field('item','Пункт формы ТЗ *')+field('lost','Потеряно, р.д.','number',[],'',false)+'</div>'+
       field('text','Суть *','textarea')+field('why','Почему пропустили *','',[['','выбрать'],...reasons])+
       '<div class="pair">'+field('step','Следующий шаг *')+field('due','Дата шага *','date',[],T0)+'</div>',
     setup(form){
       const f=form.elements;
       f.namedItem('item').placeholder='Например: п. 12 Место ППКП';f.lost.placeholder='0';f.lost.min=0;
       f.text.placeholder='Что спросили или что вернули';f.step.placeholder='Например: уточнить у заказчика';f.due.min=T0;
       function update(){const designer=f.kind.value.includes('проектировщика');
         for(const el of [f.lost,f.why]){el.disabled=!designer;el.closest('label').hidden=!designer;}
       }
       form.addEventListener('change',update);update();
     },submitLabel:'Добавить',onSubmit:async v=>{
       if(preview)return change({});
       await api('/tz-registry/'+v.oid,{...v,lost:Number(v.lost||0),action:'question'});await load();
     }});
 }
 if(a.do||a.mv){ED={key:a.do||a.mv,mode:a.do?'done':'move',d:a.mv?iso(addWd(TODAY,1)):''};paint(data);return;}
 if('dcancel' in a){ED=null;paint(data);return;}
 if(ED){
   if($('dns'))ED.s=$('dns').value.trim();
   if($('dnd')?.value)ED.d=$('dnd').value;
   if(a.da||a.dd||a.mw){if(a.da)ED.a=a.da;if(a.dd)ED.d=a.dd;if(a.mw)ED.w=a.mw;paint(data);return;}
 }
 if(a.msave||a.dsave){
   const t=tasks().find(x=>x.key===ED.key),move=!!a.msave;
   if(move?(!ED.w||!ED.d||ED.d<=T0):(!ED.a||(!TERM.includes(ED.a)&&(!ED.s||!ED.d||ED.d<T0)))){ED.tried=true;paint(data);return;}
   const payload={action:move?'move':'done',oid:t.p,qid:t.q?.id||0,step:move?t.what:ED.s||'',due:ED.d||'',result:ED.a||'',reason:ED.w||''};
   if(ED.a==='Передала в проектирование'){
     const checklist=preview?[]:(await api('/orders/'+t.p+'/tz')).items.filter(i=>!i.done);
     const checks=checklist.map(i=>'<label><input type="checkbox" name="check'+i.idx+'" required> '+esc(i.title)+'</label>').join('');
     const project=TZ.find(r=>r.p===t.p);
     opsDialog({role:"ops",title:"ТЗ готово · №"+project.number,subtitle:[project.cu,project.wk,"на сборе "+daysOf(project)+" р.д."].filter(Boolean).join(" · "),
       fields:'<div class="pair">'+field('form','Форма ТЗ получена *','date',[],project.form||'')+field('handed_on','Передано','date',[],T0)+'</div>'+
         '<div class="hint">После сохранения задача уйдёт в «Занятость», в строку «Распределить». Руководитель проектного отдела назначит проектировщика — у исполнителя в «Сегодня» появится задача «Проверить ТЗ» (не позднее чем за 2 р.д. до старта).</div>'+
         field('comment','Комментарий','textarea',[],'',false,'Например: жду ответа заказчика, он обещал перезвонить до обеда')+checks,submitLabel:"ТЗ готово",
       setup(form){form.elements.form.max=T0;form.elements.handed_on.max=T0;form.elements.comment.placeholder="Необязательно";form.elements.comment.maxLength=300;
         form.elements.form.onchange=()=>{form.elements.handed_on.min=form.elements.form.value;};},
       onSubmit:async v=>{await change({...payload,...v,confirm:checklist.map(i=>i.idx)});ED=null;paint(data);}});
   }else{busy=true;try{await change(payload);ED=null;paint(data);}finally{busy=false;}}
 }
 }catch(err){msg(err.message||String(err));}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('ovl').replaceChildren();});
load();
if(!preview)setInterval(()=>{if(!document.hidden&&!busy&&!ED&&!document.querySelector('dialog[open]')&&!$('ovl').children.length)load();},60000);

