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
      const seconds=Math.max(0,Math.ceil(row.due-Date.now()/1000));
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
      if(row.state==="pending"||row.state==="running")pendingRows.set(row.token,row);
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
        if(!checking && [...pendingRows.values()].some(r=>r.due<=Date.now()/1000)){
          checking=true;
          try{remember(await direct("/today/rop/pending"),uid);}catch{}finally{checking=false;}
        }
      },500);
    }
  }
  async function api(path,body){
    if(!body||path==="/today/rop/seen")return direct(path,body);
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
  async function availability(day, staff) {
    const orders=await api("/load"), ends=new Map();
    function add(id,start,end) {
      if(id && start && end && end>=day && end>(ends.get(id)||""))ends.set(id,end);
    }
    orders.forEach(o=>{
      const ready=o.stage==="Готов к проектированию",fix=o.stage==="Корректировка"&&o.fix_start;
      add(o.executor_id,fix?o.fix_start:o.plan_start||(!ready&&o.start_date),fix?o.fix_end||o.fix_start:o.plan_end||(!ready&&o.due_date));
      (o.parts||[]).filter(p=>!p.delivered).forEach(p=>add(p.executor_id,p.plan_start,p.plan_end));
    });
    const people=staff.filter(u=>u.position==="designer" && !isTest(u.name))
      .map(u=>({id:u.id,name:u.name,day:ends.has(u.id)?nextDate(ends.get(u.id)):day}));
    if(!people.length)return [];
    const horizon=new Date(people.reduce((max,p)=>p.day>max?p.day:max,day)+"T12:00:00Z");
    horizon.setUTCDate(horizon.getUTCDate()+90);
    const to=horizon.toISOString().slice(0,10), calendar=await api("/load/days?from="+day+"&to="+to);
    people.forEach(p=>{
      while(p.day<=to && (calendar.off[p.id]?.[p.day] || calendar.vac.some(v=>v.user_id===p.id && v.start<=p.day && p.day<=v.end)))p.day=nextDate(p.day);
      if(p.day>to)p.day="";
    });
    return people;
  }
  function load() {
    var uid = C.me && C.me.id;
    S.loading = uid;
    return Promise.all([api("/today/rop"),api("/tasks"),api("/today"),api("/today/rop/seen"),direct("/today/rop/pending")]).then(async function ([d, active, day, seen, pending]) {
      d.contacts=(d.contacts||[]).filter(u=>!isTest(u.name));
      d.plan_changes=(d.plan_changes||[]).filter(x=>!isTest(x.user_name));
      d.available=await availability(d.today,day.assignable||[]).catch(()=>null);
      d.given=(day.given||[]).filter(t=>t.type==="task" && t.question && !isTest(t.assignee));
      const details = new Map(d.tasks.map(t=>[t.id,t]));
      d.tasks = active.filter(t=>!isTest(t.author)).filter(t=>t.assignee_id===uid || (!t.assignee_id && t.assignee_pos==="sales"))
        .map(t=>({...t,...details.get(t.id),question:details.get(t.id)?.question || t.kind==="today_question"}))
        .sort((a,b)=>(a.due||"9999").localeCompare(b.due||"9999") || a.id-b.id);
      remember(pending,uid);
      d.seen=seen;
      d.planRevision=await fingerprint([d.plan_changes,d.available]);
      await Promise.all(d.tasks.map(async t=>{t.revision=await fingerprint([t.title,t.note,t.due,t.author_id,t.reply_until]);}));
       if (C.me && C.me.id === uid) { d.newIds=d.tasks.filter(t=>seen["task:"+t.id]!==t.revision).map(t=>t.id); S.d = d; S.err = ""; S.at = Date.now(); } },
      function (e) { if (C.me && C.me.id === uid){S.d=null; S.err=String(e && e.message || e);} }).then(function () { if (S.loading === uid) S.loading = false; });
  }
  function reload() { return load().then(function () { if (visible()) paint(); }); }
  function visible() { return C.me && C.me.id === S.uid && ["sales","owner"].includes(C.me.position) && S.el && document.body.contains(S.el); }

  function callDialog(row, isKp) {
    const options=(name,label,choices)=>'<fieldset class="td-choice" data-group="'+name+'"><legend>'+label+' *</legend><div class="pair">'+
      choices.map(([value,text])=>'<label><input type="radio" required name="'+name+'" value="'+value+'">'+text+'</label>').join('')+'</div></fieldset>';
    todayDialog({role:'sales',title:(isKp?'Звонок по КП №':'Звонок · №')+row.number+' '+row.customer,
      subtitle:[row.goal||row.script,money(row.amount)].filter(Boolean).join(' · '),
      fields:options('answered','Дозвонился?',[['yes','Да'],['no','Нет']])+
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

  /* ---------- плитки сводки: 4 цельных цветных блока ---------- */
  function tiles(d) {
    var b = d.calls.breakdown || { missed: 0, money: 0, kp: 0 };
    var callPct = Math.min(100, Math.round(d.calls.done / Math.max(1, d.calls.goal) * 100));
    var weekPct = Math.min(100, Math.round(d.week.got / Math.max(1, d.week.goal) * 100));
    return '<div class="tr-tiles">'
      + '<div class="tr-tile" style="background:#5b84c4"><span class="tr-t-lab">Звонки сегодня</span><div class="tr-t-num">' + d.calls.done + "<i>из " + d.calls.goal + '</i></div><div class="tr-t-bar"><i style="width:' + callPct + '%"></i></div><div class="tr-t-foot"><em>пропущенные ' + b.missed + " · деньги " + b.money + " · КП " + b.kp + '</em><strong>осталось ' + d.calls.left + "</strong></div></div>"
      + '<div class="tr-tile" style="background:#c0675f"><span class="tr-t-lab">Оплаты ' + d.week.from + "–" + d.week.to + '</span><div class="tr-t-num">' + money(d.week.got) + '</div><div class="tr-t-bar"><i style="width:' + weekPct + '%"></i></div><div class="tr-t-foot"><em>до порога ' + money(d.week.goal) + "</em><strong>" + (d.week.missing ? "не хватает " + money(d.week.missing) : "порог закрыт") + "</strong></div></div>"
      + '<div class="tr-tile" style="background:#a97d2e"><span class="tr-t-lab">Клиенты должны оплатить</span><div class="tr-t-num">' + money(d.due.sum) + '</div><div class="tr-t-foot"><em>список «Деньги сегодня»</em><strong>' + d.due.count + "</strong></div></div>"
      + '<div class="tr-tile" style="background:#7a66b0"><span class="tr-t-lab">КП без даты звонка</span><div class="tr-t-num">' + d.kp_nodate + "<i>КП</i></div><div class=\"tr-t-foot\"><em>к пятнице " + d.friday + '</em><strong>цель 0</strong></div></div></div>';
  }

  /* ---------- секции: рамка + цветная шапка + строки ---------- */
  function missedSec(d) {
    var calls = d.missed || [];
    var rows = calls.map(function (m) {
      var id = E(m.call_id);
        return Object.assign(["Звонок",E(m.who)+"<br>"+E(m.phone),E(m.kp||"—"),"—","Звонил "+E(m.when),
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
    return '<div class="sec" >' + secHead("#ecd08f", true, "b-dark", "Деньги", d.money.length, "обещали оплату, ждём аванс, просрочка по договору · сверху больше денег и дольше ждём")
      + salesTable(["Тип", "Проект", "Ситуация", "Сумма", "Статус", "Что сделать"], d.money.map(function (m) {
        var project = '<a class="tr-name" href="#/commerce-payments/' + (m.kind === "post" ? "order/" : "") +
          E(m.id) + '">№' + E(m.number) + ' · ' + E(m.customer) + '</a>';
        var buttons = '<button class="btn primary sm" data-trpromise="' + m.ref + '" data-amount="' + Math.round(m.amount) + '">Позвонил</button>'
          + (m.letter_at?'<span class="sb">Письмо отправлено в '+localTime(m.letter_at)+'</span>':'<button data-tract="'+(m.step>=3?'claim':'fix')+'|'+E(m.ref)+'">Письмо / претензия</button>');
        return ["Оплата", project, E(m.script), money(m.amount), E(m.status) + '<br>Шаг ' + E(m.step),
          '<div class="acts">' + buttons + '</div>'];
      }), "На сегодня оплат нет.")
      + (d.money.length ? '<div class="foot"><span>' + legend + '</span><button class="btn ghost sm" data-trhelp="1"' + (d.help.used >= d.help.limit ? " disabled" : "") + '>Нужна помощь Дмитрия · в этом месяце: ' + d.help.used + " из " + d.help.limit + "</button></div>" : "")
      + "</div>";
  }

  function kpSec(d) {
    const limit=Math.max(d.calls.goal,d.kp.filter(k=>k.scheduled).length);
    return '<div class="sec" >' + secHead("#5b84c4", false, "b-blue", "Звонки по КП", d.kp.length, "подобраны на сегодня: сумма × давность контакта · норма 10–15 в день")
      + salesTable(["Тип", "КП", "Цель звонка", "Сумма", "Статус", "Что сделать"], (S.allKp?d.kp:d.kp.slice(0,limit)).map(function (k) {
        var project = '<a class="tr-name" href="#/commerce-kp/' + E(k.id) + '">КП №' + E(k.number) + ' · ' + E(k.customer) + '</a>';
        var buttons = '<button data-trkp="'+E(k.ref)+'">Позвонил</button>'+ (k.noanswer_at?'<span class="sb">Не дозвонился в '+localTime(k.noanswer_at)+'</span>':'<button data-tract="kp_noanswer|'+E(k.ref)+'">Не дозвонился</button>');
        return ["КП", project, E(k.goal), money(k.amount), [k.status, k.ctx].filter(Boolean).map(E).join(" · "),
          '<div class="acts">' + buttons + '</div>'];
      }), "Звонков по КП на сегодня нет.")
      + (d.kp.length>limit?'<div class="foot"><button class="lnk" data-trqueue>'+ (S.allKp?"Свернуть очередь":"Показать остальные КП · "+(d.kp.length-limit))+'</button></div>':"")+'</div>';
  }

  function localTime(ts) { return E(new Date(ts*1000).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"})); }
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
      subtitle:[row.customer,row.object].filter(Boolean).join(" · "), submitLabel:free ? "Передать менеджеру" : "Назначить цену",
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
  function commercialIntake(d, section) {
    var quotes = d.fix_quotes || [], requests = d.requests || [];
    var fixes = quotes.map(x => ["Корректировка", "№" + E(x.number) + " · " + E(x.customer) + "<br>" + E(x.object || ""), E(x.remarks),
      "—", "Ждёт цену · круг " + E(x.n) + (x.created_by ? "<br>от " + E(x.created_by) : ""), '<button class="btn primary sm" data-trprice="' + E(x.id) + '">Назначить цену</button>' +
      '<button class="btn ghost sm" data-trfree="' + E(x.id) + '">это не платная</button>' +
      '<button class="btn ghost sm" data-trask="ask_ops" data-ref="' + E(x.id) + '">'+questionLabel("ops")+'</button>']);
    var leads = requests.map(x => ["Запрос", E(x.customer), E(x.object), money(x.amount), x.due ? "КП до " + E(x.due) : E(x.status),
      '<button class="btn ok sm" data-trsent="' + E(x.id) + '">КП отправил</button>' +
      '<button class="btn ghost sm" data-trask="ask_design" data-ref="' + E(x.id) + '">'+questionLabel("design")+': срок</button>']);
    if (section === 'fixes') return '<section class="sec">' + secHead("#c4722e", false, "", "Платные корректировки: назначить цену", fixes.length,
      "решаете вы · работа начинается после оплаты") + salesTable(["Тип","Проект","Что за корректировка","Сумма","Статус","Что сделать"], fixes, "Корректировок нет.") + '</section>';
    return '<section class="sec">' + secHead("#2f6bd0", false, "", "Новые запросы без КП", leads.length, "КП — за 1 рабочий день") +
      salesTable(["Тип","Клиент","Запрос","Сумма","Статус","Что сделать"], leads, "Новых запросов нет.") + '</section>';
  }
  function taskSection(d,index) {
    const rows=d.tasks.filter(t=>(t.question?0:/^Выставить сч[её]т на (?:остаток|аванс)/i.test(t.title)?1:2)===index);
    if(index===0)return section("Вопросы вам от коллег",rows.map(t=>["Вопрос",E(t.author||"Коллега"),E(t.title),
      E(t.note||"Ждёт ответа"),'<button data-trreply="'+t.id+'">Ответить</button>'+(t.reply_until>Date.now()/1000?'<span class="sb">Обещали до '+localTime(t.reply_until)+'</span>':'<button data-trlater="'+t.id+'">Отвечу до…</button>')]),
      "норма ответа до 2 часов",["Тип","От кого","Вопрос","Статус","Что сделать"]);
    if(index===1)return section("Выставить счета",rows.map(t=>["Счёт",E(t.order_number||"—"),E(t.title),t.invoice_amount!=null?money(t.invoice_amount):"—",E(t.due||"—"),
      '<button data-trinvoice="'+t.id+'"'+(t.invoice_kp||/^Выставить счёт на аванс:/i.test(t.title)?'':' disabled title="Нет однозначной связи со счётом КП"')+'>Выставил счёт</button><button data-trinvoiceask="'+t.id+'">'+questionLabel("ops")+'</button>']),"После подписания договора или сдачи проекта",["Тип","Проект","Что сдано","Сумма","Статус","Что сделать"]);
    const mode=S.filter||"all", matches=(t,m)=>m==="all"||(m==="me")===(t.author_id===C.me.id);
    return '<section class="sec xtb" data-task-group="2">'+secHead("",false,"","Мои задачи",rows.length,"от коллег и свои")+
      '<div class="xtf">'+[["all","Все"],["col","От коллег"],["me","Свои"]].map(([m,label])=>'<button class="xtfb '+(m===mode?'on':'')+'" data-trfilter="'+m+'">'+label+' <span>'+rows.filter(t=>matches(t,m)).length+'</span></button>').join("")+
      '</div><div class="tbl"><div class="ih xti">'+["Тип","Готово","Задача","От кого","Срок"].map(x=>'<div>'+x+'</div>').join("")+'</div>'+
      rows.filter(t=>matches(t,mode)).map(t=>'<div class="it xti"><div><span class="ty xtty">Задача</span></div><div><button class="xcb" aria-label="Отметить выполненной" data-trtdone="'+t.id+'"></button></div><div><span class="xtt">'+E(t.title)+'</span></div><div>'+E(t.author_id===C.me.id?"поставил сам":t.author||"CRM")+'</div><div><span class="pl '+(t.due&&t.due<d.today?'r':'n')+'">'+E(t.due||"Без срока")+'</span></div></div>').join("")+
      '</div><div class="foot"><button class="lnk xadd" data-trnewtask="1">+ Добавить задачу</button></div></section>';
  }
  function summarySec(d) {
    const s=d.summary;
    return '<section class="sec">'+secHead("",false,"","Сводка вашего дня","","считается сама")+'<div class="sum2">'+
      [["Звонков из плана "+d.calls.goal,s.calls_done],["Обещаний оплаты получено",s.promises_n],["Договорились по КП",s.kp_agreed],["Отказов",s.kp_refused],["Не дозвонился",s.no_answer]].map(([label,n])=>'<div><span>'+label+'</span><b>'+E(n)+'</b></div>').join("")+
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
    const rows=tasks.map(t=>'<div class="it"><div><span class="ty wq2">От вас</span></div><div class="who">'+E(t.assignee)+'</div><div>'+E(t.title)+'</div><div>'+E(t.answer || "—")+'</div><div><span class="pl '+(t.st==="done"?"g":"n")+'">'+E(t.question_status||{done:"Ответ получен",acc:"В работе",wait:"Ждёт подтверждения"}[t.st]||t.st)+'</span></div><div><a class="lnk" href="#/t/'+t.id+'">Открыть задачу</a></div></div>').join("");
    return '<section class="sec wsec">'+secHead("",false,"","Вопросы от вас коллегам",tasks.length,"норма ответа коллеги до 2 часов")+
      (rows?'<div class="tbl"><div class="tin">'+rows+'</div></div>':'<div class="emp">Открытых вопросов нет</div>')+
      '<div class="foot"><button class="askcb" data-trgeneral>+ Передать вопрос коллеге</button></div></section>';
  }
  function paint() {
    if (!visible()) return;
    var d = S.d;
    if (!d) { S.el.innerHTML = '<div class="ds dspage tr"><div class="err">' + E(S.err || "Нет данных") + ' <button class="btn ghost sm" data-trreload="1">Обновить</button></div></div>'; return; }
    const dark=document.documentElement.dataset.theme==="dark";
    const people=(d.contacts||[]).map(u=>'<div class="wrow"><span><span class="av" style="background:'+(u.position==="ops"?"#ae5b28":"#247859")+'">'+E(u.name.charAt(0))+'</span><b>'+E(u.name)+'</b> — '+(u.position==="ops"?"ТЗ, ход проекта, корректировки, сдача.":"Сроки проектирования и свободные даты отдела.")+'</span><button class="lnk qi" data-trperson="'+u.id+'">Задать вопрос</button></div>').join("");
    const available=d.available?.map(p=>'<span><b>'+E(p.name)+'</b> — '+(p.day?'старт с '+E(p.day.slice(8)+"."+p.day.slice(5,7)):"нет даты в ближайшие 90 дней")+'</span>').join("") || '<span>Уточните даты в «Занятости».</span>';
    const acknowledged=d.seen.plan===d.planRevision;
    const changes=(d.plan_changes||[]).map(x=>'<span>№'+E(x.number)+' · '+E(x.detail)+' · '+E(x.user_name)+'</span>').join("");
    S.el.innerHTML='<div class="sales-day'+(dark?' dark':'')+'"><div class="wrap sa"><header><h1>Сегодня, '+headDate()+'</h1><div class="hd3"><div class="hd3a"><b>'+E(C.me.name)+'</b> · руководитель отдела продаж</div><div class="hd3b">Здесь только то, что вам сегодня нужно сделать, самое срочное сверху.</div><div class="hd3c"><span class="lgd"><span class="dot"></span>красная точка — новое</span></div></div></header>'+
      '<div class="toprow"><div class="tabs"><button class="on">Сегодня'+(d.newIds.length?'<span class="bc">'+d.newIds.length+'</span>':"")+'</button><button class="ext" data-trgo="commerce-kp">Реестр КП →</button><button class="ext" data-trgo="commerce-payments">Реестр оплат →</button></div><button class="thm" data-trtheme aria-pressed="'+dark+'">'+(dark?"Светлая тема":"Тёмная тема")+'</button></div>'+
      (window.DSToday?.wellbeingLink?.()||"")+
      '<div class="daily"><div class="dcard"><div class="tx"><b>План звонков: '+d.calls.goal+' в день — «Деньги» и «Звонки по КП»</b><span>Сделано '+d.calls.done+' из '+d.calls.goal+'. Каждый звонок записывается сам, когда вы отмечаете итог.</span></div></div><div class="dcard who2">'+people+'</div>'+
      '<div class="dcard zan"><div class="zt"><div class="zh"><b>Занятость</b></div><div class="zg"><div><i>Свободные даты для новых договоров</i>'+available+'</div><div><i>Что изменилось с прошлого раза</i>'+(changes||'<span>Изменений плана пока нет.</span>')+'</div></div><div class="zr">Пунктир — план, его можно двигать. Сплошная — в работе, сдвиг только с причиной.</div></div><div class="za"><button class="b" data-trgo="cal">Открыть занятость</button>'+ (acknowledged?'<span class="sb">Просмотрено</span>':'<button class="b ghost" data-trplanack>Понятно</button>')+'</div></div></div>'+
      '<div class="secs">'+[
        missedSec(d),
        taskSection(d,0),
        outgoing(d),
        commercialIntake(d,"fixes"),
        taskSection(d,1),
        moneySec(d),
        commercialIntake(d,"requests"),
        kpSec(d)
      ].join("")+'</div>'+
      '<div class="cols">'+taskSection(d,2)+summarySec(d)+'</div><details><summary>Показатели недели</summary>'+tiles(d)+'</details>'+cfgHtml(d)+'</div></div>';
    for(const id of d.newIds){
      const row=S.el.querySelector('[data-trtdone="'+id+'"],[data-trinvoice="'+id+'"],[data-trreply="'+id+'"]')?.closest(".it");
      if(row){row.dataset.trnew=id;row.firstElementChild.insertAdjacentHTML("afterbegin",'<span class="dot" title="Новая задача" aria-label="Новая задача"></span>');}
    }
    for(const [selector,pattern,hint,child] of salesHints){
      for(const el of S.el.querySelectorAll(selector)){
        const label=(child&&el.querySelector(child)||el).textContent.trim();
        if(!el.hasAttribute("title") && new RegExp(pattern,"i").test(label))el.title=hint;
      }
    }
    S.el.querySelectorAll(".acts button").forEach(el=>{el.className=el===el.parentElement.firstElementChild?"b pri":"lnk";});

  }

  /* ---------- действия ---------- */
  document.addEventListener("click", function (e) {
    if (!S.el || !S.el.contains(e.target)) return;
    const newRow=e.target.closest("[data-trnew]");
    if(newRow && S.d){
      const id=Number(newRow.dataset.trnew);
      S.d.newIds=S.d.newIds.filter(n=>n!==id);
      api("/today/rop/seen",{key:"task:"+id,revision:S.d.tasks.find(t=>t.id===id).revision}).catch(err=>{toast(String(err));load().then(paint);});
      delete newRow.dataset.trnew;newRow.querySelector(".dot")?.remove();
      const badge=S.el.querySelector(".tabs .bc");if(badge){badge.textContent=S.d.newIds.length;if(!S.d.newIds.length)badge.remove();}
    }
    var t = e.target.closest("button"); if (!t || t.disabled) return;
    var d = t.dataset;
    if("trplanack" in d){const snapshot=S.d;api("/today/rop/seen",{key:"plan",revision:snapshot.planRevision}).then(()=>{snapshot.seen.plan=snapshot.planRevision;paint();}).catch(err=>toast(String(err)));return;}
    if("trqueue" in d){S.allKp=!S.allKp;paint();return;}
    if(d.trgo){location.hash="/"+d.trgo;return;}
    if("trtheme" in d){const mode=document.documentElement.dataset.theme==="dark"?"light":"dark";document.documentElement.dataset.theme=mode;localStorage.setItem("ds_theme",mode);paint();return;}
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
      if(task && /^Выставить счёт на аванс:/i.test(task.title))api("/tasks/"+task.id+"/done",{}).then(reload,e=>toast(String(e)));
      else if(task?.invoice_kp)api("/commerce/registry/"+task.invoice_kp,{action:"invoice"}).then(reload,e=>toast(String(e)));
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
        [["self","Решил сам"],["request","Новый запрос → КП"],["design","Вопрос РПО"],["ops","Вопрос ОМ"]].map(([v,t])=>'<label title="'+({design:"Руководителю проектного отдела",ops:"Операционному менеджеру"}[v]||t)+'"><input type="radio" required name="result" value="'+v+'">'+t+'</label>').join("")+'</div></fieldset>'+recipientField("ops")+recipientField("design"),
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
      api("/today/rop/cfg", { call_goal: +document.getElementById("trCfgCalls").value || 16, week_goal: +document.getElementById("trCfgWeek").value || 300000, help_limit: +document.getElementById("trCfgHelp").value || 2 })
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
