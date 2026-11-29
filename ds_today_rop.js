/* Проекты DS — «Сегодня» руководителя продаж по макету 24.11 (#/today). Структура и стили 1-в-1 по макету «Сегодня — Саша».
   Данные: /api/ds/today/rop; действия: POST /today/rop/act; итоги дня в 17:00 сами уходят в пятничный созвон. */
(function () {
  "use strict";
  var C = window.MPBC;
  var T = window.DSTodayRop = {};
  var S = { d: null, el: null, loading: false, at: 0, uid: null, dlg: null, refuse: null, err: "" };

  function E(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function money(n) { return Number(n || 0).toLocaleString("ru-RU") + " ₽"; }
  function api(p, b) { return C.call("/../ds" + p, b ? { body: b } : {}); }
  function toast(m) { if (window.toast) return window.toast(m); }
  var WD = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
  var MON = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  function headDate() { var d = new Date(); return WD[d.getDay()] + " " + d.getDate() + " " + MON[d.getMonth()]; }

  function load() {
    var uid = C.me && C.me.id;
    S.loading = uid;
    return api("/today/rop").then(function (d) { if (C.me && C.me.id === uid) { S.d = d; S.err = ""; S.at = Date.now(); } },
      function (e) { if (C.me && C.me.id === uid) S.err = String(e && e.message || e); }).then(function () { if (S.loading === uid) S.loading = false; });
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
    return api("/today/rop/act", body).then(function () { S.dlg = null; S.refuse = null; toast("Записано"); return reload(); },
      function (e) { toast(String(e && e.message || e)); });
  }

  function secHead(color, dark, badgeCls, title, count, sub) {
    return '<div class="tr-sec-h' + (dark ? " tr-h-dark" : "") + '" style="background:' + color + '"><h2>' + title + (count !== "" ? '<span class="tr-badge ' + (badgeCls || "") + '">' + count + "</span>" : "") + "</h2>" + (sub ? '<span class="tr-h-sub" style="color:' + (dark ? "#3d2a00" : "#fff") + '">' + sub + "</span>" : "") + "</div>";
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
      return '<tr><td>Звонок</td><td>' + E(m.who) + '<br>' + E(m.phone) +
        '</td><td>' + E(m.kp || "—") + '</td><td>—</td><td>Звонил ' + E(m.when) +
        '</td><td><div class="tr-btns"><button class="btn ok sm" data-trmiss="' + id +
        ':done">Перезвонил</button><button class="btn ghost sm" data-trmiss="' + id +
        ':fail">Не дозвонился</button></div></td></tr>';
    });
    var headers = ["Тип", "Клиент", "Суть звонка", "Сумма", "Статус", "Что сделать"];
    return '<div class="tr-sec">' + secHead("#374151", false, "", "Пропущенные звонки", calls.length, "перезвонить за 30 минут") +
      (rows.length ? '<div class="today-project-scroll"><table class="today-project-table"><thead><tr>' +
        headers.map(h => "<th>" + h + "</th>").join("") + '</tr></thead><tbody>' + rows.join("") +
        '</tbody></table></div>' : '<div class="tr-hint">Пропущенных звонков нет.</div>') + '</div>';
  }

  function salesTable(headers, rows, empty) {
    const types={"Запрос":"request","Корректировка":"fix","КП":"project","Оплата":"payment"};
    return '<div class="today-project-scroll"><table class="today-project-table"><thead><tr>' +
      headers.map(h => '<th scope="col">' + h + '</th>').join("") +
      '</tr></thead><tbody>' + rows.map(cells => '<tr>' +
        cells.map((cell,i) => '<td>' + (i===0 && headers[0]==="Тип" && Object.hasOwn(types,cell)?'<span class="sales-type '+types[cell]+'">'+cell+'</span>':cell) + '</td>').join("") + '</tr>').join("") +
      (rows.length?'':'<tr><td colspan="'+headers.length+'">'+E(empty)+'</td></tr>')+'</tbody></table></div>';
  }

  function moneySec(d) {
    var legend = '<span class="tr-legend"><b class="l1">1</b>напоминание</span> · <span class="tr-legend"><b class="l2">2</b>фиксируем дату письменно</span> · <span class="tr-legend"><b class="l3">3</b>претензия от тебя по шаблону</span>';
    return '<div class="tr-sec" style="border-color:#d9bc72">' + secHead("#ecd08f", true, "b-dark", "Деньги сегодня", d.money.length, "обещали оплату, ждём аванс, просрочка по договору · сверху больше денег и дольше ждём")
      + salesTable(["Тип", "Проект", "Ситуация", "Сумма", "Статус", "Что сделать"], d.money.map(function (m) {
        var project = '<a class="tr-name" href="#/commerce-payments/' + (m.kind === "post" ? "order/" : "") +
          E(m.id) + '">№' + E(m.number) + ' · ' + E(m.customer) + '</a>';
        var buttons = '<button class="btn primary sm" data-trpromise="' + m.ref + '" data-amount="' + Math.round(m.amount) + '">Позвонил</button>'
          + (m.step >= 3 ? '<button class="btn ghost sm" data-tract="claim|' + m.ref + '">Отправил претензию</button>' : '<button class="btn ghost sm" data-tract="fix|' + m.ref + '">Зафиксировал письмом</button>')
          + '<button class="btn ghost sm" data-tract="money_noanswer|' + m.ref + '">Не дозвонился</button>';
        return ["Оплата", project, E(m.script), money(m.amount), E(m.status) + '<br>Шаг ' + E(m.step),
          '<div class="tr-btns">' + buttons + '</div>'];
      }), "На сегодня оплат нет.")
      + (d.money.length ? '<div class="tr-sec-f"><span>' + legend + '</span><button class="btn ghost sm" data-trhelp="1"' + (d.help.used >= d.help.limit ? " disabled" : "") + '>Нужна помощь Дмитрия · в этом месяце: ' + d.help.used + " из " + d.help.limit + "</button></div>" : "")
      + "</div>";
  }

  function kpSec(d) {
    return '<div class="tr-sec" style="border-color:#5b84c4">' + secHead("#5b84c4", false, "b-blue", "Звонки по КП", d.kp.length, "подобраны на сегодня: сумма × давность контакта · норма 10–15 в день")
      + salesTable(["Тип", "КП", "Цель звонка", "Сумма", "Статус", "Что сделать"], d.kp.slice(0, d.calls.goal).map(function (k) {
        var project = '<a class="tr-name" href="#/commerce-kp/' + E(k.id) + '">КП №' + E(k.number) + ' · ' + E(k.customer) + '</a>';
        var buttons = '<button class="btn primary sm" data-trkp="'+E(k.ref)+'">Позвонил</button>';
        return ["КП", project, E(k.goal), money(k.amount), [k.status, k.ctx].filter(Boolean).map(E).join(" · "),
          '<div class="tr-btns">' + buttons + '</div>'];
      }), "Звонков по КП на сегодня нет.")
      + '<div class="tr-sec-f"><span>Ещё ' + Math.max(0, d.kp.length - d.calls.goal) + ' звонков добавятся из очереди «без даты» (' + d.kp_nodate + ' КП), когда закроешь эти. Цель — «без даты» = 0 к пятнице.</span></div></div>';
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
      '<button class="btn ghost sm" data-trask="ask_ops" data-ref="' + E(x.id) + '">Вопрос менеджеру</button>']);
    var leads = requests.map(x => ["Запрос", E(x.customer), E(x.object), money(x.amount), x.due ? "КП до " + E(x.due) : E(x.status),
      '<button class="btn ok sm" data-trsent="' + E(x.id) + '">КП отправил</button>' +
      '<button class="btn ghost sm" data-trask="ask_design" data-ref="' + E(x.id) + '">Уточнить срок</button>']);
    if (section === 'fixes') return '<section class="tr-sec">' + secHead("#c4722e", false, "", "Платные корректировки: назначить цену", fixes.length,
      "решаете вы · работа начинается после оплаты") + salesTable(["Тип","Проект","Что за корректировка","Сумма","Статус","Что сделать"], fixes, "Корректировок нет.") + '</section>';
    return '<section class="tr-sec">' + secHead("#2f6bd0", false, "", "Новые запросы без КП", leads.length, "КП — за 1 рабочий день") +
      salesTable(["Тип","Клиент","Запрос","Сумма","Статус","Что сделать"], leads, "Новых запросов нет.") + '</section>';
  }
  function tasksSec(d, index) {
    var groups = [
      ["Вопросы вам от коллег", "#6a5bb5", "норма ответа до 2 часов", []],
      ["Выставить счета", "#3f8a5e", "После сдачи проекта", []],
      ["Мои задачи на сегодня", "#8a99ae", "", []]
    ];
    (d.tasks || []).forEach(function (t) {
      groups[t.question ? 0 : /^Выставить счёт на остаток:/.test(t.title) ? 1 : 2][3].push(t);
    });
    return groups.filter((g,i) => i === index && (g[3].length || i === 2)).map(function(g) {
      var list = g[3];
      return '<div class="tr-sec" data-task-group="' + index + '" style="border-color:' + g[1] + '">' + secHead(g[1], false, "", g[0], list.length, g[2])
      + (list.length ? list.map(function (t) {
        if(t.question)return '<div class="tr-row"><div class="tr-row-l"><b>'+E(t.author||"Коллега")+'</b><span>'+E(t.title)+'</span><small class="'+(t.reply_until && t.reply_until*1000<Date.now()?'bad':'')+'">'+E(t.note||"")+'</small></div><div class="tr-row-r"><button class="btn sm" data-trreply="'+t.id+'">Ответить</button><button class="btn ghost sm" data-trlater="'+t.id+'">отвечу до…</button></div></div>';
        return '<div class="tr-row"><div class="tr-row-l"><span class="tr-name">' + (t.question ? '<a href="#/t/' + t.id + '">' + E(t.title) + ' · Ответить</a>' : E(t.title)) + '</span>' + (t.due ? '<span class="tr-status">к ' + E(t.due) + "</span>" : "") + '</div><div class="tr-row-r"><button class="btn ghost sm" data-trtdone="' + t.id + '">Готово</button></div></div>';
      }).join("") : '<div class="tr-hint">На сегодня ничего. Добавь задачу кнопкой «+ Задача» сверху.</div>') + "</div>";
    }).join("");
  }

  function summarySec(d) {
    var s = d.summary;
    return '<div class="tr-sec" style="border-color:#4e9a6f">' + secHead("#4e9a6f", false, "", "Итог дня", "", "в 17:00 уходит в пятничный отчёт сам")
      + '<div class="tr-sumrow">'
      + '<div class="tr-sumit"><span>Звонков сделано</span><b>' + s.calls_done + " из " + d.calls.goal + "</b></div>"
      + '<div class="tr-sumit"><span>Обещаний оплаты получено</span><b>' + s.promises_n + " · " + money(s.promises_sum) + "</b></div>"
      + '<div class="tr-sumit"><span>Договорились по КП</span><b>' + s.kp_agreed + "</b></div>"
      + '<div class="tr-sumit"><span>Отказов</span><b>' + s.kp_refused + "</b></div>"
      + '<div class="tr-sumit"><span>Не дозвонился</span><b>' + s.no_answer + '</b></div></div></div>';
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

  function paint() {
    if (!visible()) return;
    var d = S.d;
    if (!d) { S.el.innerHTML = '<div class="ds dspage tr"><div class="err">' + E(S.err || "Нет данных") + ' <button class="btn ghost sm" data-trreload="1">Обновить</button></div></div>'; return; }
    const changes=(d.plan_changes||[]).map(x=>'<p>№'+E(x.number)+' · '+E(x.detail)+' · '+E(x.user_name)+' · '+
      E(new Date(x.ts*1000).toLocaleDateString("ru-RU",{day:"2-digit",month:"2-digit",timeZone:"Europe/Moscow"}))+'</p>').join("");
    const people=(d.contacts||[]).map(u=>'<div class="today-person"><i>'+E(u.name.charAt(0))+'</i><b>'+E(u.name)+'</b><span>'+
      (u.position==="ops"?"ТЗ, ход проекта, корректировки, сдача.":"Сроки проектирования и свободные даты отдела.")+
      '</span><button class="btn ghost sm" data-trperson="'+u.id+'">Задать вопрос</button></div>').join("");
    S.el.innerHTML = '<div class="ds dspage tr">'
      + '<div class="tr-head"><div><h1 class="tr-h1">Сегодня, ' + headDate() + '</h1><div class="tr-sub">'  + '<b>'+E(C.me.name)+'</b> · руководитель отдела продаж<br>Здесь только то, что вам сегодня нужно сделать, самое срочное сверху.<div class="today-legend"><i></i>красная точка — новое</div>' + '</div></div>'
      + '<div class="tr-headbtns"><button class="btn ghost sm" data-trtasks="1">Мои задачи · ' + (d.tasks || []).length + '</button><button class="btn primary sm" data-trnewtask="1">+ Задача</button></div></div>'
      + '<nav class="tr-registry-tabs" aria-label="Коммерция"><a aria-current="page" href="#/today">Сегодня</a><a href="#/commerce-kp">Реестр КП →</a><a href="#/commerce-payments">Реестр оплат →</a></nav>'
       + '<div class="today-daily"><div class="dcard"><div><b>План звонков: '+E(d.calls.goal)+' в день — «Деньги» и «Звонки по КП»</b><p>Сделано '+E(d.calls.done)+' из '+E(d.calls.goal)+'</p></div></div>'+ (people?'<div class="dcard today-people">'+people+'<button class="btn ghost sm" data-trgeneral>Передать вопрос коллеге</button></div>':'') +'<div class="dcard"><div><b>Занятость</b>'+(changes||'<p>Изменений плана пока нет.</p>')+'</div><a href="#/cal">Открыть занятость</a></div></div>'
       + missedSec(d) + tasksSec(d,0) + commercialIntake(d,"fixes") + tasksSec(d,1) + moneySec(d) + commercialIntake(d,"requests") + kpSec(d) + tasksSec(d,2)
      + summarySec(d) + tiles(d) + cfgHtml(d)
      + "</div>";
  }

  /* ---------- действия ---------- */
  document.addEventListener("click", function (e) {
    if (!S.el || !S.el.contains(e.target)) return;
    var t = e.target.closest("button"); if (!t || t.disabled) return;
    var d = t.dataset;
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
    if (d.trtdone) { api("/tasks/" + d.trtdone + "/done", {}).then(function () { toast("Готово"); reload(); }, function (er) { toast(String(er)); }); return; }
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
    if (S.uid !== C.me.id) { S.d = null; S.uid = C.me.id; S.dlg = null; S.refuse = null; }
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
