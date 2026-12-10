/* Проекты DS — «Сегодня» руководителя продаж по макету 24.11 (#/today). Структура и стили 1-в-1 по макету «Сегодня — Саша».
   Данные: /api/ds/today/rop; действия: POST /today/rop/act; итоги дня в 17:00 сами уходят в пятничный созвон. */
(function () {
  "use strict";
  var C = window.MPBC;
  var T = window.DSTodayRop = {};
  var S = { d: null, el: null, loading: false, at: 0, uid: null, dlg: null, refuse: null, err: "" };

  function E(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function money(n) { return Number(n || 0).toLocaleString("ru-RU") + " ₽"; }
  const pendingRows = new Map();
  let pendingUser, pendingTimer, pendingPanel;
  function direct(path, body) { return C.call("/../ds"+path,body?{body}:{}); }
  function clearPending() {
    clearInterval(pendingTimer); pendingTimer=null;
    pendingPanel?.remove(); pendingPanel=null; pendingRows.clear();
  }
  const actionNames={
    "/today/question":"Отправка вопроса", "/tasks":"Создание задачи",
    "/today/rop/cfg":"Изменение плана"
  };
  function pendingLabel(row) {
    if(actionNames[row.path])return actionNames[row.path];
    if(row.path.endsWith("/reply"))return "Отправка ответа";
    if(row.path.endsWith("/reply-promise"))return "Перенос срока ответа";
    if(row.path.includes("/commerce/"))return "Отметка о выставлении счёта";
    if(row.path.endsWith("/done"))return "Завершение задачи";
    if(row.path.endsWith("/status"))return "Изменение статуса КП";
    return "Запись действия";
  }
  function drawPending() {
    if(!C.me || C.me.id!==pendingUser || !pendingRows.size){clearPending();return;}
    if(!pendingPanel){
      pendingPanel=document.createElement("aside");
      pendingPanel.style.cssText="position:fixed;inset:auto 16px 16px auto;z-index:2147483647;max-width:calc(100vw - 32px);padding:10px 14px;border-radius:10px;background:#253448;color:white;box-shadow:0 4px 18px #0003";
      document.body.append(pendingPanel);
    }
    pendingPanel.replaceChildren();
    for(const row of pendingRows.values()){
      const line=document.createElement("div"),button=document.createElement("button");
      const seconds=Math.max(0,Math.ceil((row.expires-performance.now())/1000));
      line.append(pendingLabel(row)+" ");
      button.textContent=seconds?"Отменить · "+seconds+" с":"Выполняется…";
      button.disabled=!seconds||row.cancelling;
      button.onclick=async()=>{
        row.cancelling=true;button.disabled=true;
        try{await direct("/today/rop/pending/"+row.token+"/cancel",{});pendingRows.delete(row.token);toast("Действие отменено");}
        catch(e){toast(String(e));}finally{row.cancelling=false;drawPending();}
      };
      line.append(button);pendingPanel.append(line);
    }
  }
  function remember(rows,uid){
    if(C.me?.id!==uid)return;
    if(uid!==pendingUser){clearPending();pendingUser=uid;}
    for(const row of rows){
      if(row.state==="pending"||row.state==="running"){
        const left=row.state==="running"?0:Math.min(15,Math.max(0,row.due-(row.server_time??Date.now()/1000)));
        row.expires=Math.min(pendingRows.get(row.token)?.expires??Infinity,performance.now()+left*1000);
        pendingRows.set(row.token,row);
      }
      else if(pendingRows.delete(row.token)){
        toast(row.state==="done"?"Действие выполнено":row.error||"Действие отменено");
        if(visible())reload();
      }
    }
    drawPending();
    if(pendingRows.size&&!pendingTimer){
      let checking=false;
      pendingTimer=setInterval(async()=>{
        drawPending();
        if(!checking && [...pendingRows.values()].some(r=>r.expires<=performance.now())){
          checking=true;
          try{remember(await direct("/today/rop/pending"),uid);}catch{}finally{checking=false;}
        }
      },500);
    }
  }
  async function api(path,body){
    if(!body||path==="/today/rop/seen"||path==="/today/rop/theme")return direct(path,body);
    const uid=C.me.id;
    const row=await direct("/today/rop/pending",{token:crypto.randomUUID(),path,body});
    remember([{...row,path}],uid);
    return row;
  }
  function toast(m) { if (window.toast) return window.toast(m); }
  var WD = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
  var MON = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  function headDate() { var d = new Date(); return WD[d.getDay()] + " " + d.getDate() + " " + MON[d.getMonth()]; }

  async function fingerprint(value) {
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(value)));
    return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
  }
  function isTest(name) { return /^тест/i.test(String(name||"").trim()); }
  function nextDate(day) {
    const date=new Date(day+"T12:00:00Z");
    date.setUTCDate(date.getUTCDate()+1);
    return date.toISOString().slice(0,10);
  }
  function displayDate(day, today) {
    if (!day) return "—";
    if (day===today) return "сегодня";
    if (day===nextDate(today)) return "завтра";
    const date=new Date(day+"T12:00:00Z");
    return Number.isNaN(date.getTime())?E(day):day.slice(8,10)+"."+day.slice(5,7)+" ("+["вс","пн","вт","ср","чт","пт","сб"][date.getUTCDay()]+")";
  }
  function load() {
    var uid = C.me && C.me.id;
    S.loading = uid;
    return Promise.all([api("/today/rop"),api("/tasks"),api("/today"),api("/today/rop/seen"),direct("/today/rop/pending")]).then(async function ([d, active, day, seen, pending]) {
      d.contacts=(d.contacts||[]).filter(u=>!isTest(u.name));
      d.plan_changes=(d.plan_changes||[]).filter(x=>!isTest(x.user_name));
      d.available=await api("/load/days?from="+d.today+"&to="+d.today+"&effort="+(S.effort||1)).then(r=>r.available).catch(()=>null);
      d.given=(day.given||[]).filter(t=>t.type==="task" && t.question && !isTest(t.assignee));
      const details = new Map(d.tasks.map(t=>[t.id,t]));
      const callbackTasks = new Set(d.missed.map(call=>call.task_id).filter(Boolean));
      d.tasks = active.filter(t=>!isTest(t.author) && !callbackTasks.has(t.id)).filter(t=>t.assignee_id===uid || (!t.assignee_id && t.assignee_pos==="sales"))
        .map(t=>({...t,...details.get(t.id),question:details.get(t.id)?.question || t.kind==="today_question"}))
        .sort((a,b)=>(a.due||"9999").localeCompare(b.due||"9999") || a.id-b.id);
      remember(pending,uid);
      if (C.me?.id===uid && ["light","dark"].includes(d.theme)) document.documentElement.dataset.theme=d.theme;
      d.seen=seen;
      d.planRevision=await fingerprint(d.plan_changes);
      const changes=[];
      const track=(attr,value,key,revision)=>changes.push({attr,value:String(value),key,revision});
      for(const t of d.tasks) track(t.question?"trreply":t.invoice_type?"trinvoice":"trtdone",t.id,"task:"+t.id,[t.title,t.note,t.due,t.author_id,t.reply_until]);
      for(const t of d.given)track("trfollow",t.id,null,[t.title,t.st,t.answer,t.question_status]);
      for(const m of d.missed)track("trmiss",m.call_id+":done",null,[m.called_at,m.forwarded,m.noanswer_at]);
      for(const x of d.fix_quotes)track("trprice",x.id,null,[x.n,x.remarks,x.created_by]);
      for(const x of d.requests)track("trsent",x.id,null,[x.object,x.amount,x.due,x.status]);
      for(const x of d.money)track("trpromise",x.ref,null,[x.amount,x.promised,x.due,x.step,x.letter_at]);
      for(const x of d.kp)track("trkp",x.ref,null,[x.status,x.amount,x.scheduled,x.noanswer_at]);
      await Promise.all(changes.map(async x=>{
        x.key=x.key||"row:"+await fingerprint([x.attr,x.value]);
        x.revision=await fingerprint(x.revision);
      }));
      d.unread=changes.filter(x=>seen[x.key]!==x.revision);
      if (C.me && C.me.id === uid) { d.newIds=d.unread.map(x=>x.key); S.d = d; S.err = ""; S.at = Date.now(); } },
      function (e) { if (C.me && C.me.id === uid){S.d=null; S.err=String(e && e.message || e);} }).then(function () { if (S.loading === uid) S.loading = false; });
  }
  function reload() { return load().then(function () { if (visible()) paint(); }); }
  function visible() { return C.me && C.me.id === S.uid && ["sales","owner"].includes(C.me.position) && S.el && document.body.contains(S.el); }

  const salesScriptsLink = '<a href="https://docs.google.com/document/d/1mEZaxvWb7qhKR8riDRUGtOI_zrI9fkFUsmDqLz9fPxs/edit?tab=t.9ycnswlx3atu" target="_blank" rel="noopener noreferrer">Скрипты продаж в Google Документе</a>';

  function callDialog(row, isKp) {
    const options=(name,label,choices)=>'<fieldset class="td-choice" data-group="'+name+'"><legend>'+label+' *</legend><div class="pair">'+
      choices.map(([value,text])=>'<label><input type="radio" required name="'+name+'" value="'+value+'">'+text+'</label>').join('')+'</div></fieldset>';
    todayDialog({role:'sales',title:(isKp?'Звонок по КП №':'Звонок · №')+row.number+' '+row.customer,
      subtitle:[row.goal||row.script,money(row.amount)].filter(Boolean).join(' · '),
      fields:'<div class="hint">'+salesScriptsLink+'</div>'+options('answered','Дозвонился?',[['yes','Да'],['no','Нет']])+
        (isKp?options('result','Итог',[['agree','Согласились'],['recall','Следующий контакт'],['refuse','Отказ']]):'')+
        '<label data-group="day">'+(isKp?'Дата контакта':'Оплатит до')+' *<input required name="day" type="date"></label>'+
        (isKp?'<label data-group="reason">Причина отказа *<select required name="reason"><option value="">— выберите —</option>'+S.d.refuse_reasons.map(r=>'<option>'+E(r)+'</option>').join('')+'</select></label>':'')+
        '<label>Комментарий<input name="note" placeholder="Что сказал клиент"></label>',
      setup(form){
        form.elements.day.value=S.d.next_default||S.d.today||new Date().toLocaleDateString('sv-SE');
        function update(){
          const yes=form.elements.answered.value==='yes',result=form.elements.result?.value;
          for(const [group,show] of [['result',yes],['day',yes&&(!isKp||result==='recall')],['reason',yes&&result==='refuse']]){
            const box=form.querySelector('[data-group="'+group+'"]');if(!box)continue;
            box.hidden=!show;box.querySelectorAll('input,select').forEach(el=>el.disabled=!show);
          }
        }
        form.addEventListener('change',update);update();
      },submitLabel:'Сохранить',onSubmit:async v=>{
        const kind=v.answered==='no'?(isKp?'kp_noanswer':'money_noanswer'):isKp?'kp_'+v.result:'promise';
        await api('/today/rop/act',{kind,ref:row.ref,note:v.note,amount:row.amount,date:v.day||S.d.next_default||S.d.today,reason:v.reason});await reload();
      }});
  }
  function act(kind, ref, extra) {
    var body = Object.assign({ kind: kind, ref: ref }, extra || {});
    return api("/today/rop/act", body).then(function () { S.dlg = null; S.refuse = null;  return reload(); },
      function (e) { toast(String(e && e.message || e)); });
  }

  function secHead(color, dark, badgeCls, title, count, sub) {
    return '<div class="sh" title="'+E(sub)+'"><span>'+E(title)+'</span><span class="cnt">'+E(count)+'</span><small class="why">'+E(sub)+'</small></div>';
  }

  let activeHint=null;
  function closeHint(){
    if(!activeHint)return;
    activeHint.element.removeAttribute("aria-describedby");
    activeHint.tip.remove();activeHint=null;
  }
  function showHint(event){
    const element=event.target.closest?.(".sales-day [data-sales-hint]");
    if(activeHint?.element===element)return;
    closeHint();
    if(!element)return;
    const tip=document.createElement("div");
    tip.id="sales-day-hint";tip.role="tooltip";tip.textContent=element.dataset.salesHint;
    tip.style.cssText="position:fixed;z-index:99999;pointer-events:none;max-width:min(300px,90vw);border-radius:6px;background:#253448;color:white;padding:7px 10px;font:13px/1.4 system-ui";
    document.body.append(tip);
    const box=element.getBoundingClientRect();
    tip.style.left=Math.max(4,Math.min(box.left,innerWidth-tip.offsetWidth-4))+"px";
    tip.style.top=(box.bottom+tip.offsetHeight+6<innerHeight?box.bottom+4:Math.max(4,box.top-tip.offsetHeight-4))+"px";
    element.setAttribute("aria-describedby",tip.id);activeHint={element,tip};
  }
  document.addEventListener("pointerover",showHint);
  document.addEventListener("focusin",showHint);
  document.addEventListener("pointerout",e=>{if(activeHint&&!activeHint.element.contains(e.relatedTarget))closeHint();});
  document.addEventListener("focusout",closeHint);
  document.addEventListener("scroll",closeHint,true);
  window.addEventListener("hashchange",()=>{closeHint();document.title=document.title.replace(/^\(\d+\) /,"");});
  /* Недельные показатели и задолженность */
  function tiles(d) {
    var weekPct = Math.min(100, Math.round(d.week.got / Math.max(1, d.week.goal) * 100));
    return '<div class="tr-tiles">'
      + '<div class="tr-tile" style="background:#506073"><span class="tr-t-lab">Оплаты ' + d.week.from + "–" + d.week.to + '</span><div class="tr-t-num">' + money(d.week.got) + '</div><div class="tr-t-bar"><i style="width:' + weekPct + '%"></i></div><div class="tr-t-foot"><em>до порога ' + money(d.week.goal) + "</em><strong>" + (d.week.missing ? "не хватает " + money(d.week.missing) : "порог закрыт") + "</strong></div></div>"
      + '<div class="tr-tile" style="background:#506073"><span class="tr-t-lab">Клиенты должны оплатить</span><div class="tr-t-num">' + money(d.due.sum) + '</div><div class="tr-t-foot"><em>список «Деньги сегодня»</em><strong>' + d.due.count + "</strong></div></div>"
      + '<div class="tr-tile" style="background:#506073"><span class="tr-t-lab">КП без даты звонка</span><div class="tr-t-num">' + d.kp_nodate + "<i>КП</i></div><div class=\"tr-t-foot\"><em>к пятнице " + d.friday + '</em><strong>цель 0</strong></div></div></div>';
  }

  /* ---------- секции: рамка + цветная шапка + строки ---------- */
  function missedSec(d) {
    var calls = d.missed || [];
    var rows = calls.map(function (m) {
      var id = E(m.call_id);
        return Object.assign(["Звонок",E(m.who)+"<br>"+E(m.phone),localTime(m.called_at)+(m.summary?" · "+E(m.summary):"")+(m.kp?" · "+E(m.kp):"")+(m.forwarded?" · от операционного менеджера":""),m.amount==null?"—":money(m.amount),"Звонил "+E(m.when),
        '<button data-trmiss="'+id+':done">Перезвонил</button>'+(m.noanswer_at?'<span class="sb">Не дозвонился в '+localTime(m.noanswer_at)+'</span>':'<button data-trmiss="'+id+':fail">Не дозвонился</button>')],{late:m.late});
    });
    return section("Пропущенные звонки",rows,"перезвонить за 30 минут",["Тип","Клиент","Суть звонка","Сумма","Статус","Что сделать"]);
  }
  function section(title,rows,hint,headers) {
    return '<section class="sec">'+secHead("",false,"",title,rows.length,hint)+salesTable(headers,rows)+'</section>';
  }
  function salesTable(headers, rows, empty = "Открытых задач нет.") {
    if (!rows.length) return '<div class="emp">'+E(empty)+'</div>';
    const q=headers.length===5;
    const cells=(values,head)=>values.map((v,i)=>{
      const attr=q&&i===2?' class="qspan"':!head&&i===values.length-1?' class="acts"':'';
      const badge={Звонок:"call",Вопрос:"qin",Корректировка:"cor",Счёт:"inv",Оплата:"pay",Запрос:"req",КП:"kp"}[values[0]]||"";
      const cls=["ty "+badge,"cust",q?"qt":"xtt",q?"pl n":"money",values.late?"pl r":"pl n"][i];
      return '<div'+attr+'>'+(!head&&i<values.length-1?'<span class="'+cls+'">'+v+'</span>':v)+'</div>';
    }).join("");
    return '<div class="tbl"><div class="tin"><div class="ih">'+cells(headers,true)+'</div>'+
      rows.map(values=>'<div class="it">'+cells(values,false)+'</div>').join("")+'</div></div>';
  }

  function moneySec(d) {
    var legend = '<span class="tr-legend"><b class="l1">1</b>напоминание</span> · <span class="tr-legend"><b class="l2">2</b>фиксируем дату письменно</span> · <span class="tr-legend"><b class="l3">3</b>претензия от тебя по шаблону</span>';
    return '<div class="sec" >' + secHead("#ecd08f", true, "b-dark", "Деньги", d.money.length, "Сначала остатки по сданным работам · "+(d.payments_updated?"последнее обновление 1С: "+moscowStamp(d.payments_updated)+" МСК"+(d.payments_current?"":" · сегодня обмена ещё не было"):"нет данных об обновлении 1С"))
      + salesTable(["Тип", "Проект", "Ситуация", "Сумма", "Статус", "Что сделать"], d.money.map(function (m) {
        var project = '<a class="tr-name" href="#/commerce-payments/' + (m.kind === "post" ? "order/" : "") +
          E(m.id) + '">№' + E(m.number) + ' · ' + E(m.customer) + '</a>';
        var buttons = '<button class="btn primary sm" data-trpromise="' + m.ref + '" data-amount="' + Math.round(m.amount) + '">Позвонил</button>'
          + (m.letter_at?'<span class="sb">Письмо отправлено в '+localTime(m.letter_at)+'</span>':'<button data-tract="'+(m.step>=3?'claim':'fix')+'|'+E(m.ref)+'">Письмо / претензия</button>');
        return ["Оплата", project, E(m.script), money(m.amount), '<span class="pl r">'+E(m.status)+'</span><br>Шаг '+E(m.step)+': '+E(({1:"напомнить",2:"зафиксировать дату письменно",3:"претензия"})[m.step]||""),
          '<div class="acts">' + buttons + '</div>'];
      }), "На сегодня оплат нет.")
      + (d.money.length ? '<div class="foot"><span>' + legend + '</span><button class="btn ghost sm" title="Отправить владельцам CRM уведомление с просьбой помочь по оплате" data-trhelp="1"' + (d.help.used >= d.help.limit ? " disabled" : "") + '>Нужна помощь Дмитрия · в этом месяце: ' + d.help.used + " из " + d.help.limit + "</button></div>" : "")
      + "</div>";
  }

  function kpSec(d) {
    const limit=Math.max(d.calls.goal,d.kp.filter(k=>k.scheduled).length);
    return '<div class="sec" >' + secHead("#5b84c4", false, "b-blue", "Звонки по КП", d.kp.length, "подобраны на сегодня: сумма × давность контакта · норма 10–15 в день")
      + salesTable(["Тип", "КП", "Цель звонка", "Сумма", "Статус", "Что сделать"], (S.allKp?d.kp:d.kp.slice(0,limit)).map(function (k) {
        var project = '<a class="tr-name" href="#/commerce-kp/' + E(k.id) + '">КП №' + E(k.number) + ' · ' + E(k.customer) + '</a>';
        var buttons = '<button data-trkp="'+E(k.ref)+'">Позвонил</button>'+ (k.noanswer_at?'<span class="sb">Не дозвонился в '+localTime(k.noanswer_at)+'</span>':'<button data-tract="kp_noanswer|'+E(k.ref)+'">Не дозвонился</button>');
        return ["КП", project, E(k.goal), money(k.amount), [k.status, k.ctx,k.probability?"Вероятность: "+k.probability:""].filter(Boolean).map(E).join(" · "),
          '<div class="acts">' + buttons + '</div>'];
      }), "Звонков по КП на сегодня нет.")
      + (d.kp.length>limit?'<div class="foot"><button class="lnk" data-trqueue>'+ (S.allKp?"Свернуть очередь":"Показать остальные КП · "+(d.kp.length-limit))+'</button></div>':"")+'</div>';
  }

  function moscowStamp(ts) {
    return new Date(ts*1000).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
  }
  function colleagueBadge(name, id) {
    const person=S.d.contacts.find(u=>u.id===id||u.name===name);
    const color=person?.position==="ops"?"#c0567a":person?.position==="design"?"#2f8f5b":"#5b84c4";
    return '<span class="av" style="display:inline-flex;align-items:center;justify-content:center;background:'+color+';color:white;border-radius:50%;width:1.6em;height:1.6em">'+E((name||"?")[0])+'</span> '+E(name||"Коллега");
  }
  function questionStatus(t) {
    const due=t.reply_until||t.question_deadline;
    const label=t.reply_until?"Обещали ответить до ":"Ответить до ";
    return (due?'<span class="pl '+(Date.now()/1000>due?"r":"n")+'">'+(Date.now()/1000>due?"Просрочено · ":t.minutes_left!=null?"Осталось "+t.minutes_left+" раб. мин · ":"")+label+moscowStamp(due)+' МСК</span>':"Ждёт ответа")+
      (t.note?"<br>"+E(t.note):"");
  }
  function localTime(ts) { return E(new Date(ts*1000).toLocaleTimeString("ru-RU",{timeZone:"Europe/Moscow",hour:"2-digit",minute:"2-digit"})); }
  function questionLabel(pos) {
    const people=S.d.contacts.filter(u=>u.position===pos);
    if(people.length===1 && pos==="ops" && /^Полина(?:\s|$)/i.test(people[0].name))return "Вопрос Полине";
    if(people.length===1 && pos==="design" && /^Иван(?:\s|$)/i.test(people[0].name))return "Вопрос Ивану";
    return pos==="ops"?"Вопрос операционному менеджеру":"Вопрос руководителю проектирования";
  }
  function recipientField(pos) {
    const people=(S.d.contacts||[]).filter(u=>u.position===pos);
    if(people.length<2)return "";
    return '<label data-recipient="'+pos+'">'+(pos==="ops"?"Операционный менеджер":"Руководитель проектного отдела")+
      ' *<select required name="to_'+pos+'"><option value="">— выберите —</option>'+
      people.map(u=>'<option value="'+u.id+'">'+E(u.name)+'</option>').join("")+'</select></label>';
  }

  function quoteDialog(row, free) {
    todayDialog({role:"sales", title:(free ? "Не платная" : "Цена платной корректировки") + " · №" + row.number,
      subtitle:[row.customer,row.object].filter(Boolean).join(" · "), submitLabel:free ? "Вернуть операционному менеджеру" : "Назначить цену",
      fields:recipientField("ops")+(free?recipientField("design"):"")+(free ? "" : '<div class="pair"><label>Цена, ₽ *<input name="amount" inputmode="decimal" required placeholder="Например: 12 000"></label>' +
        '<label>Оплата<select name="terms"><option>100% до начала работы</option><option>50/50</option></select></label></div>') +
        '<label>' + (free ? "Почему бесплатно *" : "Комментарий для менеджера") + '<textarea name="note" maxlength="300" ' +
        (free ? 'required placeholder="Например: наша ошибка в спецификации, правим бесплатно"' : 'placeholder="Например: скидка 10%, постоянный клиент"') +
        '></textarea></label><div class="hint">' + (free ? "Операционный менеджер и руководитель проектного отдела получат задачи." : "Менеджер сообщит цену заказчику.") + '</div>',
      onSubmit:async v => {
        await api("/today/rop/act",{...v, amount:(v.amount || "0").replace(/\s/g,"").replace(",","."),kind:free ? "fix_free" : "fix_price",ref:String(row.id)});
        await reload();
      }});

  }
  function feedbackPrompt(task) {
    if (task.author_id || !task.title.startsWith("Постпродажное взаимодействие:")) return "";
    return '<details><summary>Запросить обратную связь</summary><p>Откройте переписку с заказчиком и выберите подходящий скрипт. '+salesScriptsLink+'.</p>'+
      '<p>Пример сообщения. «Анна, добрый день! Удалось ли вам использовать проект? Что было удобно в работе с нами и что стоит улучшить?»</p>'+
      '<p>В карточке задачи укажите дату следующего контакта. Когда заказчик ответит, запишите итог.</p><a href="#/t/'+Number(task.id)+'">Открыть задачу</a></details>';
  }

  function commercialIntake(d, section) {
    var quotes = d.fix_quotes || [], requests = d.requests || [];
    var fixes = quotes.map(x => ["Корректировка", "№" + E(x.number) + " · " + E(x.customer) + "<br>" + E(x.object || ""), E(x.remarks),
      "—", (x.price_due<d.today?'<span class="pl r">Просрочено</span> ':"")+"Ждёт цену"+(x.created?" с "+moscowStamp(x.created):"")+" · круг "+E(x.n) + (x.created_by ? "<br>от " + E(x.created_by) : ""), '<button class="btn primary sm" data-trprice="' + E(x.id) + '">Назначить цену</button>' +
      '<button class="btn ghost sm" data-trfree="' + E(x.id) + '">это не платная</button>' +
      '<button class="btn ghost sm" data-trask="ask_ops" data-ref="' + E(x.id) + '">'+questionLabel("ops")+'</button>']);
    var leads = requests.map(x => ["Запрос", E(x.customer), E(x.object), money(x.amount), x.due ? (x.due<d.today?'<span class="pl r">Просрочено</span> ':"")+"КП до " + displayDate(x.due,d.today) : E(x.status),
      '<button class="btn ok sm" data-trsent="' + E(x.id) + '">КП отправил</button>' +
      '<button class="btn ghost sm" data-trask="ask_design" data-ref="' + E(x.id) + '">'+questionLabel("design")+': срок</button>']);
    if (section === 'fixes') return '<section class="sec">' + secHead("#c4722e", false, "", "Платные корректировки: назначить цену", fixes.length,
      "решаете вы · работа начинается после оплаты") + salesTable(["Тип","Проект","Что за корректировка","Сумма","Статус","Что сделать"], fixes, "Корректировок нет.") + '</section>';
    return '<section class="sec">' + secHead("#2f6bd0", false, "", "Новые запросы без КП", leads.length, "КП — за 1 рабочий день") +
      salesTable(["Тип","Клиент","Запрос","Сумма","Статус","Что сделать"], leads, "Новых запросов нет.") + '</section>';
  }
  function taskSection(d,index) {
    const rows=d.tasks.filter(t=>(t.question?0:t.invoice_type?1:2)===index);
    if(index===0)return section("Вопросы вам от коллег",rows.map(t=>["Вопрос",colleagueBadge(t.author,t.author_id)+(t.created?"<br>Спросили "+moscowStamp(t.created)+" МСК"+(/^(Иван|Полина)(?: |$)/i.test(t.author||"")?" · у коллеги на 4 ч больше":""):""),E(t.title)+(t.order_id?'<br><a href="#/t/'+Number(t.id)+'">Карточка задачи</a>':""),
      questionStatus(t),'<button data-trreply="'+t.id+'">Ответить</button>'+(t.reply_until>Date.now()/1000?'<span class="sb">Обещали до '+new Date(t.reply_until*1000).toLocaleDateString("ru-RU",{day:"2-digit",month:"2-digit"})+' '+localTime(t.reply_until)+'</span>':'<button data-trlater="'+t.id+'">Отвечу до…</button>')]),
      "норма ответа до 2 часов",["Тип","От кого","Вопрос","Статус","Что сделать"]);
    if(index===1){
      const projects=new Map((d.question_projects||[]).map(o=>[o.id,o]));
      const overdue=(d.late_projects||[]).map(o=>'<div class="sb">№'+E(o.number)+' · '+E(o.customer||o.object)+' · срок сдачи прошёл '+displayDate(o.due_date,d.today)+' — уточните у операционного менеджера</div>').join("");
      return section("Выставить счета",rows.map(t=>["Счёт",[t.order_number,projects.get(t.order_id)?.customer,projects.get(t.order_id)?.object].filter(Boolean).map(E).join("<br>")||"—",t.invoice_type==="balance"?"Остаток после сдачи":"Предоплата",t.invoice_amount!=null?money(t.invoice_amount):"—",displayDate(t.due,d.today),
      '<button data-trinvoice="'+t.id+'"'+(t.invoice_kp||t.contracts?.length||t.invoice_type==='advance'?'':' disabled title="Нет однозначной связи со счётом КП"') +'>Выставил счёт</button>'+(!t.invoice_kp && !t.contracts?.length && t.invoice_type==='balance'?'<button data-trlinkkp="'+t.id+'">Сверить КП</button>':'')+'<button data-trinvoiceask="'+t.id+'">'+questionLabel("ops")+'</button>']),"После подписания договора или сдачи проекта",["Тип","Проект","Какой счёт","Сумма","Срок","Что сделать"])+overdue;
    }
    const mode=S.filter||"all", matches=(t,m)=>m==="all"||(m==="me")===(t.author_id===C.me.id);
    return '<section class="sec xtb" data-task-group="2">'+secHead("",false,"","Мои задачи",rows.length,"от коллег и свои")+
      '<div class="xtf">'+[["all","Все"],["col","От коллег"],["me","Свои"]].map(([m,label])=>'<button class="xtfb '+(m===mode?'on':'')+'" data-trfilter="'+m+'">'+label+' <span>'+rows.filter(t=>matches(t,m)).length+'</span></button>').join("")+
      '</div><div class="tbl"><div class="ih xti">'+["Тип","Готово","Задача","От кого","Срок"].map(x=>'<div>'+x+'</div>').join("")+'</div>'+
      rows.filter(t=>matches(t,mode)).map(t=>'<div class="it xti"><div><span class="ty xtty">Задача</span></div><div><button class="xcb" aria-label="Отметить выполненной" data-trtdone="'+t.id+'"></button></div><div><span class="xtt">'+E(t.title)+'</span>'+feedbackPrompt(t)+'</div><div>'+E(t.author_id===C.me.id?"поставил сам":t.author||"CRM")+'</div><div><span class="pl '+(t.due&&t.due<d.today?'r':'n')+'">'+(t.due?displayDate(t.due,d.today):"Без срока")+'</span></div></div>').join("")+
      '</div><div class="foot"><button class="lnk xadd" data-trnewtask="1">+ Добавить задачу</button></div></section>';
  }
  function summarySec(d) {
    const s=d.summary;
    return '<section class="sec">'+secHead("",false,"","Сводка вашего дня","","считается сама")+'<div class="sum2">'+
      [["Перезвонили по пропущенным",s.callbacks],["Выставлено счетов",s.invoices],["КП отправлено",s.sent],["Ответов коллегам",s.replies],["Обещаний оплаты получено",s.promises_n],["Договорились по КП",s.kp_agreed],["Отказов",s.kp_refused],["Не дозвонился",s.no_answer]].map(([label,n])=>'<div><span>'+label+'</span><b>'+E(n)+'</b></div>').join("")+
      '</div><div class="foot">Цифры уходят в пятничный отчёт из реестров КП и оплат.</div></section>';
  }
  function cfgHtml(d) {
    if (!d.is_owner) return "";
    var c = d.cfg;
    return '<details class="tr-cfg"><summary>⚙ Настройки экрана (руководитель)</summary><div class="tr-dlg">'
      + '<label>Цель звонков в день</label><input type="number" id="trCfgCalls" value="' + c.call_goal + '">'
      + '<label>План оплат недели, ₽ (порог в созвоне)</label><input type="number" id="trCfgWeek" value="' + c.week_goal + '">'
      + '<label>«Нужна помощь» в месяц, раз</label><input type="number" id="trCfgHelp" value="' + c.help_limit + '">'
      + '<button class="btn primary sm" data-trcfg="1">Сохранить</button></div></details>';
  }

  const salesHints=[["button", "^Сегодня", "Ваш список дел на сегодня. Цифра — сколько строк ждут вашего действия."], ["button", "^Ответить$", "Написать ответ. Он сразу уйдёт тому, кто спросил, в его «Сегодня»."], ["button", "^отвечу до", "Не можете ответить сейчас — выберите, до скольки ответите, и напишите комментарий. Коллега увидит срок и не будет ждать вслепую."], ["button", "^карточка", "Открыть карточку проекта: ТЗ, файлы, история."], ["button", "^напомнить$", "Коллега не ответил дольше нормы — отправить напоминание. У него строка отметится «напомнили»."], ["button", "^понятно, убрать", "Ответ прочитан — убрать строку из списка."], ["button", "^вопрос Полине", "Спросить Полину: ТЗ, данные заказчика, ход проекта, сдача. Ответ придёт в «Вопросы от вас коллегам»."], ["button", "^вопрос Ивану", "Спросить Ивана: сроки, проектные решения, свободные даты. Ответ придёт в «Вопросы от вас коллегам»."], ["button", "^Все\\s*\\d", "Показать все задачи."], ["button", "^От коллег", "Задачи, которые вам поставили коллеги."], ["button", "^Свои", "Задачи, которые вы добавили себе сами."], ["button", "^\\+ Добавить задачу|^\\+ Моя задача", "Добавить себе задачу-напоминание. Её видите только вы."], ["button", "^✓?$", "Отметить задачу выполненной. Автор увидит это у себя."], [".ih>div,.th>div,.tr.th>div,.wh>div", "^Тип$", "Что это за строка: вопрос, проект, корректировка, звонок или задача."], [".ih>div,.th>div,.tr.th>div", "^От кого$", "Кто задал вопрос или поставил задачу."], [".ih>div,.th>div,.wh>div", "^Кому$", "Кому вы задали вопрос."], [".ih>div,.th>div", "^Вопрос$", "Текст вопроса."], [".ih>div,.th>div,.wh>div", "^Что спросили$", "Текст вашего вопроса."], [".ih>div,.th>div,.wh>div", "^Статус$", "Насколько срочно и почему."], [".ih>div,.th>div,.wh>div", "^Что сделать$|^Действие$", "Кнопки: что можно сделать с этой строкой."], [".ih>div,.th>div", "^Сколько ждёт$", "Сколько ждёт ответа. Норма — 2 часа."], [".ih>div,.th>div", "^Готово$", "Отметьте, когда задача сделана."], [".ih>div,.th>div", "^Задача$", "Что нужно сделать и кто поставил."], [".ih>div,.th>div", "^Срок$", "Когда сделать или срок по договору."], [".ih>div,.th>div", "^Проект$", "Номер проекта, заказчик и объект."], [".ty,.tyc", "^ВОПРОС ОТ ВАС$", "Вопрос, который вы задали коллеге. Ответ появится здесь."], [".ty,.tyc", "^ВОПРОС ВАМ$|^ВОПРОС$", "Вам задали вопрос — ответьте в течение 2 часов."], [".ty,.tyc", "^ПРОСЬБА$", "Просьба коллеге, например перенос срока."], [".ty,.tyc", "^ЗАДАЧА$", "Задача от коллеги или от себя."], [".ty,.tyc", "^ПРОЕКТ$", "Проект по договору."], ["button", "^Реестр КП", "Все КП: отправленные, на согласовании, принятые, отказы."], ["button", "^Реестр оплат", "Все счета и оплаты: кто должен и когда обещал заплатить."], ["button", "^Открыть занятость", "Посмотреть свободные даты проектировщиков и выбрать срок договора самому."], ["button", "^Понятно$", "Посмотрели изменения в «Занятости» — красная точка уйдёт."], ["button", "^Перезвонил", "Поговорили с клиентом — отметить итог и что дальше."], ["button", "^не дозвонился", "Не взяли трубку. Строка останется, перезвоните позже."], ["button", "^Назначить цену", "Назначить цену платной корректировки. Полина сообщит заказчику."], ["button", "^это не платная", "Корректировка бесплатная — напишите почему, она вернётся Полине и уйдёт Ивану."], ["button", "^Выставил счёт", "Счёт на остаток выставлен. Срок оплаты — 5 р.д. от подписания акта."], ["button", "^Позвонил", "Отметить звонок: дозвонились ли и что сказал клиент. Звонок засчитается в план."], ["button", "^письмо / претензия", "Клиент не платит — отметить, что отправили письмо с датой оплаты или претензию."], ["button", "^КП отправил", "КП отправлено — попадёт в «Реестр КП»."], ["button", "^вопрос Ивану: срок", "Спросить Ивана о сроке. Можно не спрашивать: свободные даты видны в «Занятости»."], ["button", "^\\+ Передать вопрос коллеге", "Задать вопрос Ивану или Полине. Ответ придёт сюда."], [".dcard b", "^План звонков", "Норма — 15 звонков в день по «Деньгам» и «Звонкам по КП». Считается сама, когда вы отмечаете итог."], [".dcard b", "^Иван$", "Иван — сроки проектирования и свободные даты отдела."], [".dcard b", "^Полина$", "Полина — ТЗ, ход проекта, корректировки, сдача."], [".dcard b", "^Занятость обновлена", "Иван обновил «Занятость». Здесь — свободные даты и что изменилось."], [".dcard b", "^Оля$|^Кристина$", "Ближайшая свободная дата старта у проектировщика."], [".ih>div,.th>div", "^Клиент$", "Кто звонил или кому звонить."], [".ih>div,.th>div", "^Суть звонка$", "О чём звонок."], [".ih>div,.th>div", "^Сумма$", "Сумма проекта или долга."], [".ih>div,.th>div", "^Что за корректировка$", "Что просит заказчик."], [".ih>div,.th>div", "^Что сдано$", "Какая работа сдана заказчику."], [".ih>div,.th>div", "^Ситуация$", "Сколько должен клиент и что обещал."], [".ih>div,.th>div", "^Запрос$", "Что хочет клиент."], [".ih>div,.th>div", "^КП$", "Номер КП и клиент."], [".ih>div,.th>div", "^Цель звонка$", "Что узнать у клиента."], [".ty,.tyc", "^ЗВОНОК$", "Пропущенный звонок клиента — перезвонить в течение 30 минут."], [".ty,.tyc", "^КОРРЕКТИРОВКА$", "Платная корректировка — назначьте цену."], [".ty,.tyc", "^СЧЁТ$", "Работа сдана — выставить счёт на остаток."], [".ty,.tyc", "^ОПЛАТА$", "Клиент должен оплатить — позвонить."], [".ty,.tyc", "^ЗАПРОС$", "Новый запрос — подготовить и отправить КП."], [".ty,.tyc", "^КП$", "Отправленное КП — позвонить и узнать решение."], [".sh", "^Сводка вашего дня", "Что вы сделали за день. Считается сама из ваших нажатий."]];
  function outgoing(d) {
    const tasks=d.given;
    const rows=tasks.map(t=>'<div class="it"><div><span class="ty wq2">Вопрос от вас</span></div><div class="who">'+colleagueBadge(t.assignee,t.assignee_id)+'</div><div>'+E(t.title)+'</div><div>'+E(t.answer || "—")+'</div><div><span class="pl '+(t.st==="done"?"g":"n")+'">'+E(t.question_status||{done:"Ответ получен",acc:"В работе",wait:"Ждёт подтверждения"}[t.st]||t.st)+'</span></div><div><button data-trfollow="'+t.id+'" '+(t.st!=="done" && t.follow_due>Date.now()/1000?'disabled title="Срок ответа ещё не прошёл"':"")+' data-follow="'+(t.st==="done"?"dismiss":"remind")+'">'+(t.st==="done"?"Понятно, убрать":"Напомнить")+'</button> <a class="lnk" href="#/t/'+t.id+'">Открыть задачу</a></div></div>').join("");
    return '<section class="sec wsec">'+secHead("",false,"","Вопросы от вас коллегам",tasks.length,"норма ответа коллеги до 2 часов")+
      (rows?'<div class="tbl"><div class="tin"><div class="ih">'+["Тип","Кому","Что спросили","Ответ","Статус","Действие"].map(h=>"<div>"+h+"</div>").join("")+"</div>"+rows+'</div></div>':'<div class="emp">Открытых вопросов нет</div>')+
      '<div class="foot"><button class="askcb" data-trgeneral>+ Передать вопрос коллеге</button></div></section>';
  }
  function paint() {
    if (!visible()) return;
    closeHint();
    var d = S.d;
    if (!d) { S.el.innerHTML = '<div class="ds dspage tr"><div class="err">' + E(S.err || "Нет данных") + ' <button class="btn ghost sm" data-trreload="1">Обновить</button></div></div>'; return; }
    const dark=document.documentElement.dataset.theme==="dark";
    const people=(d.contacts||[]).map(u=>'<div class="wrow"><span><span class="av" style="background:'+(u.position==="ops"?"#c0567a":"#2f8f5b")+'">'+E(u.name.charAt(0))+'</span><b>'+E(u.name)+'</b> — '+(u.position==="ops"?"ТЗ, ход проекта, корректировки, сдача.":"Сроки проектирования и свободные даты отдела.")+'</span><button class="lnk qi" data-trperson="'+u.id+'">Вопрос · '+E(u.name)+'</button></div>').join("");
    const last=d.plan_changes[0];
    const acknowledged=!last || last.id<=d.plan_seen_id || d.seen.plan===d.planRevision;
    const author=last?.user_name||"";
    const stamp=last?new Date(last.ts*1000):null;
    const timeIn=zone=>stamp.toLocaleTimeString("ru-RU",{timeZone:zone,hour:"2-digit",minute:"2-digit"});
    const header=last?E(author)+", "+(stamp.toLocaleDateString("sv-SE",{timeZone:"Europe/Moscow"})===d.today?"сегодня":stamp.toLocaleDateString("ru-RU",{timeZone:"Europe/Moscow",day:"2-digit",month:"2-digit"}))+" в "+timeIn("Europe/Moscow")+" по вашему времени"+(/^Иван(?: |$)/i.test(author)?" (у Ивана "+timeIn("Asia/Novokuznetsk")+")":""):"Обновлений пока нет";
    const available=d.available?.filter(p=>p.position==="designer").sort((a,b)=>a.day.localeCompare(b.day)||a.id-b.id).map(p=>'<span><b>'+E(p.name)+'</b> — старт с '+E(p.day.slice(8)+"."+p.day.slice(5,7))+'</span>').join("") || '<span>Нет данных о свободных датах.</span>';
    const changes=d.plan_changes.filter(x=>acknowledged||x.id>d.plan_seen_id).map(x=>'<span>№'+E(x.number)+(x.object?" «"+E(x.object)+"»":"")+" — "+E(x.detail)+'</span>').join("");
    S.el.innerHTML='<div class="sales-day'+(dark?' dark':'')+'"><div class="wrap sa"><header><h1>Сегодня, '+headDate()+'</h1><div class="hd3"><div class="hd3a"><b>'+E(C.me.name)+'</b> · руководитель отдела продаж</div><div class="hd3b">Здесь только то, что вам сегодня нужно сделать, самое срочное сверху.</div><div class="hd3c"><span class="lgd"><span class="dot"></span>красная точка — новое</span></div></div></header>'+
      '<div class="toprow"><div class="tabs"><button class="on">Сегодня'+(d.newIds.length?'<span class="bc">'+d.newIds.length+'</span>':"")+'</button><button class="ext" data-trgo="commerce-kp">Реестр КП →</button><button class="ext" data-trgo="commerce-payments">Реестр оплат →</button></div><button class="thm" data-trtheme aria-pressed="'+dark+'">'+(dark?"Светлая тема":"Тёмная тема")+'</button></div>'+
      (window.DSToday?.wellbeingLink?.()||"")+
      '<div class="daily"><div class="dcard"><div class="tx"><b>План звонков: '+d.calls.goal+' в день — «Деньги» и «Звонки по КП»</b><span>Сделано '+d.calls.done+' из '+d.calls.goal+'. Учитываются итоги из «Сегодня» и касания «Звонок» из реестров.</span></div></div><div class="dcard who2">'+people+'</div>'+
      '<div class="dcard zan"><div class="zt"><div class="zh"><span class="av" style="background:#2f8f5b">'+E(author.charAt(0)||"•")+'</span><b>Занятость обновлена</b><span class="zw">'+header+'</span>'+(acknowledged?"":'<span class="dot" title="План обновлён"></span>')+'</div><div class="zg"><div><i>Свободные даты для новых договоров</i>'+available+'</div><div><i>Что изменилось с прошлого раза</i>'+(changes||'<span>Изменений плана пока нет.</span>')+'</div></div><div class="zr">Светлая полоса — план, её можно двигать. Цветная — в работе, сдвиг только с причиной. Срок договора выбирайте сами по свободным датам — Ивана спрашивать не нужно.</div></div><div class="za"><button class="b" data-trgo="cal">Открыть занятость</button>'+ (acknowledged?'<span class="sb">просмотрено</span>':'<button class="b ghost" data-trplanack>Понятно</button>')+'</div></div></div>'+
      '<div class="secs">'+[
        missedSec(d),
        taskSection(d,0),
        outgoing(d),
        commercialIntake(d,"fixes"),
        taskSection(d,1),
        moneySec(d),
        commercialIntake(d,"requests")+'<details><summary>Расчёт срока по занятости</summary><label>Объём, рабочих дней <input type="number" min="1" max="365" step="1" data-effort value="'+(S.effort||1)+'" style="width:5em"></label> <button data-trestimate>Рассчитать</button>'+(d.available||[]).map(p=>'<div>'+E(p.name)+' — сдача '+displayDate(p.finish,d.today)+(p.capacity===70?' · 70% на проектирование':'')+'</div>').join('')+'</details>',
        kpSec(d)
      ].join("")+'</div>'+
      '<div class="cols">'+taskSection(d,2)+summarySec(d)+'</div><details><summary>Показатели недели</summary>'+tiles(d)+'</details>'+cfgHtml(d)+'</div></div>';
    for(const item of d.unread){
      const row=S.el.querySelector('[data-'+item.attr+'="'+CSS.escape(item.value)+'"]')?.closest(".it");
      if(!row)continue;
      row.dataset.trnew=item.key;
      row.firstElementChild.insertAdjacentHTML("afterbegin",'<span class="dot" title="Новое или обновлено"></span>');
    }
    for(const sec of S.el.querySelectorAll(".sec")){
      const count=sec.querySelectorAll("[data-trnew]").length;
      if(count)sec.querySelector(".sh")?.insertAdjacentHTML("beforeend",'<small>Новых: '+count+'</small>');
    }
    if(visible())document.title=document.title.replace(/^\(\d+\) /,"").replace(/^/,d.unread.length?"("+d.unread.length+") ":"");
    for(const [selector,pattern,hint,child] of salesHints){
      for(const el of S.el.querySelectorAll(selector)){
        const label=(child&&el.querySelector(child)||el).textContent.trim();
        if(!el.hasAttribute("title") && new RegExp(pattern,"i").test(label))el.title=hint;
      }
    }
    for(const el of S.el.querySelectorAll(".sales-day [title]")){
      if(el.title){el.dataset.salesHint=el.title;el.removeAttribute("title");}
    }
    S.el.querySelectorAll(".acts button").forEach(el=>{el.className=el===el.parentElement.firstElementChild?"b pri":"lnk";});

  }

  /* ---------- действия ---------- */
  document.addEventListener("click", async function (e) {
    if (!S.el || !S.el.contains(e.target)) return;
    const newRow=e.target.closest("[data-trnew]");
    if(newRow && S.d){
      const snapshot=S.d,item=snapshot.unread.find(x=>x.key===newRow.dataset.trnew);
      if(item)api("/today/rop/seen",{key:item.key,revision:item.revision}).then(()=>{
        if(S.d!==snapshot)return;
        snapshot.unread=snapshot.unread.filter(x=>x!==item);snapshot.newIds=snapshot.unread.map(x=>x.key);
        if(visible()&&!document.querySelector("dialog[open]"))paint();
      }).catch(e=>toast(String(e)));
    }
    var t = e.target.closest("button"); if (!t || t.disabled) return;
    var d = t.dataset;
    if("trestimate" in d){
      const input=S.el.querySelector("[data-effort]");
      if(!input.value||!input.reportValidity())return;
      S.effort=input.valueAsNumber;reload();return;
    }
    if("trplanack" in d){const snapshot=S.d;api("/today/rop/seen",{key:"plan",revision:snapshot.planRevision,history_id:snapshot.plan_changes[0]?.id||0}).then(()=>{snapshot.seen.plan=snapshot.planRevision;snapshot.plan_seen_id=snapshot.plan_changes[0]?.id||0;paint();}).catch(err=>toast(String(err)));return;}
    if(d.trfollow){api("/today/rop/question-followup",{task_id:Number(d.trfollow),action:d.follow}).then(reload,e=>toast(String(e)));return;}
    if("trqueue" in d){S.allKp=!S.allKp;paint();return;}
    if(d.trgo){location.hash="/"+d.trgo;return;}
    if("trtheme" in d){const mode=document.documentElement.dataset.theme==="dark"?"light":"dark";const uid=C.me.id;api("/today/rop/theme",{mode}).then(()=>{if(C.me?.id===uid){document.documentElement.dataset.theme=mode;localStorage.setItem("ds_theme",mode);paint();}}).catch(e=>toast(String(e)));return;}
    if(d.trfilter){S.filter=d.trfilter;paint();return;}
    if(d.trreply||d.trlater){
      const id=Number(d.trreply||d.trlater),later=!!d.trlater,task=S.d.tasks.find(x=>x.question&&x.id===id);
      if(task)todayQuestionDialog("sales",task,later,async v=>{await api("/tasks/"+id+(later?"/reply-promise":"/reply"),v);await reload();});
      return;
    }
    if("trgeneral" in d){
      const projects=S.d.question_projects||[];
      todayColleagueDialog("sales",S.d.contacts||[],projects,async v=>{await api("/today/question",v);await reload();});
      return;
    }
    if(d.trperson){
      const person=(S.d.contacts||[]).find(u=>u.id===Number(d.trperson));
      if(!person)return;
      todayDialog({role:"sales",title:"Вопрос · "+person.name,subtitle:"Общий вопрос",
        fields:(person.position==="ops"?'<label>Тема *<select name="topic" required><option value="">— выберите —</option>'+["Ход проекта","Корректировка","Сдача и счёт","ТЗ","Другое"].map(t=>'<option>'+t+'</option>').join("")+'</select></label>':'')+
          '<label>Вопрос *<textarea name="text" required maxlength="500" placeholder="'+(person.position==="ops"?'Например: клиент спрашивает, когда будет проект':'Например: ближайшая дата старта для склада 1 200 м², СПС и СОУЭ?')+'"></textarea></label><div class="hint">Вопрос придёт выбранному сотруднику задачей в «Сегодня», норма ответа до 2 часов.</div>' ,
        submitLabel:"Отправить вопрос",onSubmit:async v=>{await api("/today/question",{to:person.id,...v});await reload();}});
      return;
    }
    if(d.trinvoice) {
      const task=S.d.tasks.find(t=>t.id===Number(d.trinvoice));
      if(task?.invoice_type==="advance")api("/tasks/"+task.id+"/done",{}).then(reload,e=>toast(String(e)));
      else if(task?.invoice_kp)api("/commerce/registry/"+task.invoice_kp,{action:"invoice"}).then(reload,e=>toast(String(e)));
      else if(task?.contracts?.length)todayDialog({role:"sales",title:"Выберите договор",subtitle:task.title,
        fields:'<label>Договор по проекту<select required name="kp"><option value="">Выбрать</option>'+task.contracts.map(k=>'<option value="'+k.id+'">КП №'+E(k.number)+' · '+E(k.contract_number||"без номера")+' · '+money(k.post_sum)+'</option>').join("")+'</select></label>',
        submitLabel:"Выставил счёт",onSubmit:async v=>{await api("/commerce/registry/"+Number(v.kp),{action:"invoice"});await reload();}});
      return;
    }
    if(d.trlinkkp){
      const task=S.d.tasks.find(t=>t.id===Number(d.trlinkkp));
      if(!task)return;
      let kps;
      try { kps=await api("/kp"); }
      catch (error) { toast("Не удалось загрузить список КП. "+error.message); return; }
      const linked=kps.filter(k=>k.order_id===task.order_id);
      const choices=linked.length?linked:kps.filter(k=>!k.order_id && k.status!=="Отказ" && k.status!=="Закрыто");
      if(!choices.length){toast("Подходящих КП нет. Проверьте договор и создайте КП в конструкторе.");return;}
      todayDialog({role:"sales",title:"Сверить КП по заказу №"+task.order_number,subtitle:task.title,
        fields:'<label>КП по договору<select name="kp" required><option value="">Выберите КП</option>'+choices.map(k=>
          '<option value="'+k.id+'">№'+E(k.number)+' · '+E(k.customer||k.customer_text||"")+' · '+E(k.object||"")+' · '+money(k.amount)+'</option>').join("")+'</select></label>'+
          '<div class="hint">Сверьте заказчика и договор. В карточке КП проверьте поле «Проектная задача» и остаток по акту. Сохраните изменения и вернитесь к поручению.</div>',
        submitLabel:"Открыть карточку КП",onSubmit:v=>window.DS.commerceOpen({id:Number(v.kp)})});
      return;
    }
    if(d.trinvoiceask){
      const task=S.d.tasks.find(t=>t.id===Number(d.trinvoiceask)), ops=S.d.contacts.filter(u=>u.position==="ops");
      if(!task||!ops.length){toast("Нет операционного менеджера");return;}
      todayDialog({role:"sales",title:questionLabel("ops"),subtitle:task.title,fields:recipientField("ops")+
        '<label>Вопрос *<textarea name="text" required maxlength="500"></textarea></label>',submitLabel:"Отправить вопрос",
        onSubmit:async v=>{await api("/today/question",{to:Number(v.to_ops||ops[0].id),oid:task.order_id,topic:"Сдача и счёт",text:v.text});await reload();}});
      return;
    }
    if (d.trask) {
      var pol=d.trask==="ask_ops", target=pol?"операционному менеджеру":"руководителю проектного отдела";
      var context=(pol?S.d.fix_quotes:S.d.requests).find(x=>x.id===Number(d.ref));
      todayDialog({role:"sales",title:"Вопрос "+target+(context?" · "+context.customer:""),subtitle:context?(context.remarks||context.object):"",
        fields:recipientField(pol?"ops":"design")+(pol?'<label>Тема *<select name="topic" required><option value="">— выберите —</option>'+["Ход проекта","Корректировка","Сдача и счёт","ТЗ","Другое"].map(x=>'<option>'+x+'</option>').join("")+'</select></label>':"")+
          '<label>Вопрос *<textarea name="note" maxlength="300" required placeholder="'+(pol?'Например: клиент спрашивает, когда будет проект':'Например: ближайшая дата старта для склада 1 200 м², СПС и СОУЭ?')+'">'+(!pol&&context?E("Ближайшая дата старта и срок для: "+context.customer+", "+context.object+"?"):"")+'</textarea></label>'+
          '<div class="hint">Вопрос придёт '+target+' задачей в «Сегодня», норма ответа до 2 часов.</div>',
        submitLabel:"Отправить "+target,onSubmit:async v=>{await api("/today/rop/act",{kind:d.trask,ref:d.ref,...v});await reload();}});
      return;
    }
    if (d.trprice || d.trfree) {
      var row = S.d.fix_quotes.find(x => x.id === Number(d.trprice || d.trfree));
      if (row) quoteDialog(row, !!d.trfree);
      return;
    }
    if (d.trsent) {
      todayDialog({role:"sales",title:"КП отправил",fields:'<label>Дата следующего контакта *<input type="date" required name="day" min="'+E(S.d.today)+'" value="'+E(S.d.next_default || S.d.today)+'"></label>',
        submitLabel:"Сохранить",onSubmit:async v=>{await api("/kp/"+d.trsent+"/status",{status:"КП отправлено",next_contact:v.day});await reload();}});
      return;
    }
    if (d.trreload) { reload(); return; }
    if (d.trnewtask) { todayDialog({role:"sales",title:"Новая задача",subtitle:"Появится в «Мои задачи»",fields:'<label>Что сделать *<textarea required name="title" maxlength="200"></textarea></label><label>Срок<input name="due" type="date" value="'+E(S.d.today)+'"></label>',submitLabel:"Добавить",onSubmit:async v=>{await api("/tasks",{...v,assignee_id:C.me.id});await reload();}}); return; }
    if (d.trtasks) { var ts = S.el.querySelector('[data-task-group="2"]'); if (ts) ts.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (d.trmiss) {
      const split=d.trmiss.lastIndexOf(":"), ref=d.trmiss.slice(0,split), call=S.d.missed.find(x=>String(x.call_id)===ref);
      if(!call)return;
      if(d.trmiss.slice(split+1)==="fail"){act("missed_fail",ref);return;}
      todayDialog({role:"sales",title:"Перезвонил · "+call.who,subtitle:[call.phone,call.kp].filter(Boolean).join(" · "),
        fields:'<label>Итог разговора *<textarea name="note" maxlength="300" required placeholder="Например: нужно КП на СПС, офис 600 м², срок до 15.12"></textarea></label><fieldset class="td-choice"><legend>Что дальше *</legend><div class="pair">'+
        [["self","Решил сам"],["request","Новый запрос → КП"],["design","Вопрос руководителю проектирования"],["ops","Вопрос операционному менеджеру"]].map(([v,t])=>'<label title="'+({design:"Руководителю проектного отдела",ops:"Операционному менеджеру"}[v]||t)+'"><input type="radio" required name="result" value="'+v+'">'+t+'</label>').join("")+'</div></fieldset>'+recipientField("ops")+recipientField("design"),
        setup(form){
          const refresh=()=>form.querySelectorAll("[data-recipient]").forEach(label=>{
            label.hidden=label.dataset.recipient!==form.elements.result.value;
            label.querySelector("select").disabled=label.hidden;
          });
          form.addEventListener("change",refresh);refresh();
        },
        submitLabel:"Сохранить",onSubmit:async v=>{await api("/today/rop/act",{kind:"missed_done",ref,...v});await reload();}});return;
    }
    if (d.trpromise || d.trkp) {
      const row=(d.trkp?S.d.kp:S.d.money).find(x=>x.ref===(d.trkp||d.trpromise));
      if(row)callDialog(row,!!d.trkp);return;
    }
    if (d.tract) { var a = d.tract.split("|"); act(a[0], a[1]); return; }
    if (d.trhelp) { act("help", (S.d.money[0] || {}).ref || "", { note: "помощь по оплате" }); return; }
    if (d.trtdone) { api("/tasks/" + d.trtdone + "/done", {}).then(function () { reload(); }, function (er) { toast(String(er)); }); return; }
    if (d.trcfg) {
      api("/today/rop/cfg", { call_goal: +document.getElementById("trCfgCalls").value || 15, week_goal: +document.getElementById("trCfgWeek").value || 300000, help_limit: +document.getElementById("trCfgHelp").value || 2 })
        .then(function () { toast("Настройки сохранены"); reload(); }, function (er) { toast(String(er && er.message || er)); });
      return;
    }

  });

  T.mount = function (el) {
    if (!el) return;
    S.el = el;
    if (!C || !C.loggedIn()) {
      el.innerHTML = '<div class="ds dspage tr"><div class="head"><div><h1>Сегодня</h1><p>Войдите, чтобы увидеть свой день</p></div><button class="btn primary" data-trlogin="1">Войти по PIN</button></div></div>';
      return;
    }
    if (S.uid !== C.me.id) { S.d = null; S.filter="all"; S.allKp=false; S.uid = C.me.id; S.dlg = null; S.refuse = null; }
    if (!S.d) el.innerHTML = '<div class="ds dspage tr"><div class="loading">Загружаю…</div></div>';
    else paint();
    if (S.loading === C.me.id) return;
    if (S.d && Date.now() - S.at < 15000) return;
    load().then(function () { if (visible()) paint(); });
  };
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-trlogin]");
    if (t && S.el && S.el.contains(t)) C.requireLogin().then(function () { T.mount(S.el); });
  });
  setInterval(function () { if (visible() && !document.hidden && C && C.loggedIn() && !S.loading && !(document.activeElement && S.el.contains(document.activeElement))) reload(); }, 120000);
})();
