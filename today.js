/* Проекты DS — главный экран «Сегодня» (#/today). Один запрос /api/ds/today: что горит, что ждёт подтверждения,
   мои задачи и личные напоминания, блоки роли (обращения, сбор данных, КП без ответа, ждём оплату, без исполнителя,
   проверка, корректировки, загрузка проектировщиков). Действия — существующими запросами CRM, данные уже отфильтрованы по роли.
   Атрибуты кнопок — с префиксом data-td, чтобы их не перехватывал общий обработчик ds.js (data-open и т. п.). */
(function () {
  "use strict";
  var C = window.MPBC;
  var T = window.DSToday = {};
  var S = { d: null, err: "", el: null, loading: false, opts: false, q: { due: "today", date: "", tm: "", rep: "", who: 0 }, edit: {}, open: {}, more: {}, at: 0, tab: 0 };
  var LIMIT = 6;                                  // столько строк в блоке, остальное — по «Ещё N»
  var WD = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
  var MON = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  var REPS = [["", "нет"], ["day", "каждый день"], ["week", "каждую неделю"], ["month", "каждый месяц"]];

  function E(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function plural(n, f) { n = Math.abs(n); var a = n % 10, b = n % 100; return n + " " + (a === 1 && b !== 11 ? f[0] : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? f[1] : f[2]); }
  function dn(n) { return plural(n, ["день", "дня", "дней"]); }
  function pd(iso) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function iso(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function today0() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function addD(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function left(isoD) { var d = pd(isoD); return d ? Math.round((d - today0()) / 864e5) : null; }
  function dm(isoD) { var d = pd(isoD); return d ? ("0" + d.getDate()).slice(-2) + "." + ("0" + (d.getMonth() + 1)).slice(-2) : ""; }
  function dayLabel(isoD) { var l = left(isoD), d = pd(isoD); if (l === 0) return "сегодня"; if (l === 1) return "завтра"; return d ? WD[d.getDay()] + " " + dm(isoD) : ""; }
  function money(n) { return Number(n || 0).toLocaleString("ru-RU") + " ₽"; }
  function api(path, body) { return C.call("/../ds" + path, body ? { body: body } : {}); }
  function toast(m) {
    if (window.toast) return window.toast(m);
    var t = document.getElementById("xToast"); if (!t) { t = document.createElement("div"); t.id = "xToast"; t.className = "x-toast"; document.body.appendChild(t); }
    t.innerHTML = "<span>" + E(m) + "</span>"; t.className = "x-toast on"; clearTimeout(toast.h); toast.h = setTimeout(function () { t.className = "x-toast"; }, 3500);
  }
  function me() { return (C && C.me) || {}; }
  function first(n) { return String(n || "").split(" ")[0]; }

  /* ---------- загрузка ---------- */
  function load() {
    var uid = C.me && C.me.id;
    S.loading = uid;
    return api("/today").then(function (d) { if (C.me && C.me.id === uid) { S.d = d; S.err = ""; S.at = Date.now(); } }, function (e) { if (C.me && C.me.id === uid) S.err = String(e); }).then(function () { if (S.loading === uid) S.loading = false; });
  }
  T.mount = function (el) {
    if (!el) return;
    S.el = el;
    if (!C || !C.loggedIn()) {
      el.innerHTML = '<div class="ds dspage td"><div class="head"><div><h1>Сегодня</h1><p>Войдите, чтобы увидеть свои задачи</p></div><button class="btn primary" data-tdlogin="1">Войти по PIN</button></div></div>';
      return;
    }
    if (C.me.position === "ops") {
      S.rop = false;
      if (!el.querySelector("iframe[data-ops-day]") || S.uid !== C.me.id) {
        S.uid = C.me.id; S.d = null;
        el.innerHTML = '<iframe data-ops-day title="Сегодня — операционный менеджер" src="ops_today.html?v=20261212edit" style="display:block;width:100%;height:calc(100vh - 76px);min-height:440px;border:0"></iframe>';
      }
      return;
    }
    if ((C.me.position === "sales" || C.me.position === "owner") && window.DSTodayRop) { S.rop = true; window.DSTodayRop.mount(el); return; } else { S.rop = false; }   // «Сегодня» РОПа по макету 24.11; старое окно для этих ролей отключено полностью
    if (S.uid !== C.me.id) { S.d = null; S.edit = {}; S.more = {}; S.at = 0; S.tab = 0; S.uid = C.me.id; }      // сменился сотрудник — чужие данные не показываем
    if (!S.d) el.innerHTML = '<div class="ds dspage td"><div class="loading">Загружаю…</div></div>';
    else paint();
    if (S.loading === C.me.id) return;
    if (S.d && Date.now() - S.at < 15000) return;          // только что загружали: перерисовка без нового запроса
    load().then(paint);
  };
  function visible() { return S.el && S.el.style.display !== "none" && document.body.contains(S.el); }
  function reload() { if (C.me && C.me.position === "ops") return T.mount(S.el); if (S.rop) return window.DSTodayRop ? DSTodayRop.mount(S.el) && Promise.resolve() : Promise.resolve(); return load().then(function () { if (visible()) paint(); }); }

  /* ---------- разбор быстрой строки: «позвонить Спектр завтра 10:00 @Полина» ---------- */
  var WDN = { "пн": 1, "вт": 2, "ср": 3, "чт": 4, "пт": 5, "сб": 6, "вс": 0 };
  function parse(text) {
    var d = S.d || {}, q = S.q, out = { title: text, due: null, tm: "", who: 0 };
    var t = " " + text + " ";
    var m = /\s(\d{1,2})[:.](\d{2})(?=\s)/.exec(t);
    if (m && +m[1] < 24 && +m[2] < 60) { out.tm = ("0" + m[1]).slice(-2) + ":" + m[2]; t = t.replace(m[0], " "); }
    if (/\sпослезавтра(?=\s)/i.test(t)) { out.due = iso(addD(today0(), 2)); t = t.replace(/\sпослезавтра(?=\s)/i, " "); }
    else if (/\sзавтра(?=\s)/i.test(t)) { out.due = iso(addD(today0(), 1)); t = t.replace(/\sзавтра(?=\s)/i, " "); }
    else if (/\sсегодня(?=\s)/i.test(t)) { out.due = iso(today0()); t = t.replace(/\sсегодня(?=\s)/i, " "); }
    else {
      var w = /\s(?:в\s|во\s)?(пн|вт|ср|чт|пт|сб|вс)(?=\s)/i.exec(t);
      if (w) { var k = WDN[w[1].toLowerCase()], n = (k - today0().getDay() + 7) % 7 || 7; out.due = iso(addD(today0(), n)); t = t.replace(w[0], " "); }
    }
    var a = /\s@([A-Za-zА-Яа-яЁё]+)/.exec(t);
    if (a) {
      var nm = a[1].toLowerCase(), u = (d.assignable || []).filter(function (x) { return x.name.toLowerCase().indexOf(nm) === 0 || first(x.name).toLowerCase() === nm; })[0];
      if (u) { out.who = u.id; t = t.replace(a[0], " "); }
    }
    out.title = t.replace(/\s+/g, " ").trim();
    if (!out.due) out.due = q.due === "date" ? q.date : q.due === "tomorrow" ? iso(addD(today0(), 1)) : iso(today0());
    if (!out.tm) out.tm = q.tm;
    if (!out.who) out.who = q.who;
    if (out.who === me().id) out.who = 0;
    return out;
  }
  function previewText(p) {
    var who = p.who ? ((S.d.assignable || []).filter(function (x) { return x.id === p.who; })[0] || {}).name : "";
    var rep = !p.who && S.q.rep ? ", " + (REPS.filter(function (r) { return r[0] === S.q.rep; })[0] || ["", ""])[1] : "";
    return (who ? "Задача: " + who : "Мне (напоминание)") + " · " + dayLabel(p.due) + (p.tm ? " " + p.tm : "") + rep;
  }
  function fireTs(isoD, tm) {
    var d = pd(isoD) || today0(), now = Date.now();
    if (tm) { var h = tm.split(":"); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), +h[0], +h[1]).getTime(); }
    var t9 = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9, 0).getTime();
    if (t9 > now) return t9;
    var t18 = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 18, 0).getTime();
    return t18 > now ? t18 : now + 30 * 60000;          // «сегодня без времени» вечером: напомнить через полчаса
  }
  function add() {
    var inp = S.el.querySelector("[data-tdinput]"), text = inp ? inp.value.trim() : "";
    if (!text) { if (inp) inp.focus(); return; }
    var p = parse(text);
    if (!p.title) return toast("Опишите, что нужно сделать");
    var job = p.who
      ? api("/tasks", { title: p.title + (p.tm ? " (" + p.tm + ")" : ""), assignee_id: p.who, due: p.due })      // у задач нет времени — оставляем его в названии                                 // другому — организационная задача
      : C.call("/reminders", { body: { title: p.title, d: p.due, tm: p.tm, before: 0, fire_ts: fireTs(p.due, p.tm) / 1000, rep: S.q.rep, task_row: 0, task_label: "", link: "" } });      // себе — напоминание (с повтором)
    job.then(function () {
      toast(p.who ? "Задача поставлена" : "Добавлено");
      S.q = { due: "today", date: "", tm: "", rep: "", who: 0 }; S.opts = false;
      if (inp) inp.value = "";
      return reload();
    }, function (e) { toast(String(e)); });
  }

  /* ---------- куски разметки ---------- */
  function btn(label, attrs, cls) { return '<button class="btn sm ' + (cls || "ghost") + '" ' + attrs + ">" + label + "</button>"; }
  function row(lead, title, sub, right, acts, cls) {
    return '<div class="td-it ' + (cls || "") + '">' + lead + '<div class="td-g"><div class="td-t">' + title + '</div>' + (sub ? '<div class="td-s">' + sub + "</div>" : "") + "</div>"
      + (right ? '<div class="td-r">' + right + "</div>" : "") + (acts ? '<div class="td-a">' + acts + "</div>" : "") + "</div>";
  }
  function cap(id, rows, lim) {
    lim = lim || LIMIT;
    if (S.more[id] || rows.length <= lim + 1) return rows.join("");
    return rows.slice(0, lim).join("") + '<button class="td-more" data-tdmore="' + id + '">Ещё ' + (rows.length - lim) + " ▾</button>";
  }
  function dot(c) { return '<span class="td-dot ' + c + '"></span>'; }
  function tag(t, c) { return '<span class="td-tag ' + (c || "") + '">' + E(t) + "</span>"; }
  function employeeLabel(name){
    if(!name)return "—";
    const colors={иван:"#2f8f5b",кристина:"#8a5cd6",оля:"#e07b16",ольга:"#e07b16",полина:"#c0567a",александр:"#3b6596"};
    const first=name.toLowerCase().split(/\s+/).find(k=>Object.hasOwn(colors,k));
    return '<span class="project-person"><span class="today-avatar" style="background:'+(colors[first]||"#55657a")+'">'+E(name[0])+'</span>'+E(name)+'</span>';
  }
  function panel(id, title, n, body, cls, foot) {
    var tzTip = id === "tz-own" ? "ТЗ проектов, которые вы будете проектировать сами. Проверьте не позднее чем за 2 р.д. до старта." :
      id === "tz-team" ? "ТЗ проверяет тот, кто будет проектировать, не позднее чем за 2 р.д. до старта. После проверки проектировщик сам берёт проект в работу — вас не ждёт. Ваше действие нужно, только если проверка опаздывает: напомните." : "";
    const role=["design","designer"].includes(C.me.position);
    const headerFoot=role && ["tz-own","tz-team","role-questions","out-questions"].includes(id);
    const notes={conf:"норма 1 р.д. после сдачи на проверку",shifts:"решите сегодня",ready:"норма 1 р.д.","myp-В работе":"отмечайте разделы сразу, как готовы","myp-Начать работу":"берёте в работу сами в день старта","myp-Вернули на доработку":"исправить к новому сроку","myp-Ждут проверки":"только посмотреть: проверка работы","myp-На паузе":"ждём заказчика"};
    const note=role && (headerFoot?foot:notes[id]);
    var shut = S.open[id] === false || (S.open[id] == null && S.tab === 0 && /^(week|later|nodate)$/.test(id));
    return '<section class="panel td-p ' + (cls || "") + (shut ? " shut" : "") + '"><button class="td-ph" data-tdfold="' + id + '"' + (tzTip ? ' title="' + E(tzTip) + '"' : "") + '><h3>' + title + "</h3>"
      + (n !== "" && n != null ? '<span class="td-n">' + n + "</span>" : "") + (note?'<small class="project-norm">'+E(note)+'</small>':"") + '<span class="td-chev">▾</span></button><div class="td-pb">' + body + (foot && !headerFoot ? '<div class="td-foot">' + foot + "</div>" : "") + "</div></section>";
  }
  function openBtn(t) {
    if (t.order_id) return btn("Открыть", 'data-tdorder="' + t.order_id + '"');
    if (t.thread_id) return btn("Диалог", 'data-tdchat="' + E(t.thread_id) + '"');
    return "";
  }
  function ackBtn(t) { return DSTaskDates.button(t) + (t.ack_wait && t.assignee_id === me().id ? btn("✓ Подтвердить получение", 'data-tdack="' + t.id + '"', "primary") : ""); }
  function orderSub(o) {
    return [o.customer, o.object, o.stage, o.executor].filter(Boolean).map(E).join(" · ");
  }

  /* что горит */
  function hotRows(d) {
    var pos = d.pos, rows = [];
    d.hot.forEach(function (h) {
      if (h.type === "task") {
        if (["design","designer"].includes(d.pos) && h.kind==="today_question") return;
        rows.push(row(dot("bad"), E(h.title) + (h.author ? "" : tag("авто", "auto")), "срок был " + E(dm(h.due)) + (h.order_number ? " · №" + E(h.order_number) + " " + E(h.object || "") : "") + (h.note ? " · " + E(h.note) : ""),
          '<b class="bad">' + E(h.reason) + "</b>", ackBtn(h) + btn("✓ Готово", 'data-tddone="' + h.id + '"', "ok") + openBtn(h)));
        return;
      }
      var acts = btn("Открыть", 'data-tdorder="' + h.id + '"');
      if (pos === "owner" || pos === "ops" || pos === "design") acts = btn("🔔 Напомнить", 'data-tdremind="' + h.id + '" data-kind="' + h.kind + '"') + acts;
      if ((h.kinds || [h.kind]).indexOf("unassigned") >= 0 && (d.executors || []).length) acts = assignSel(h.id, d) + acts;
      rows.push(row(dot(h.kind === "overdue" ? "bad" : "warn"), "№" + E(h.number) + " · " + E(h.reason) + (h.urgent ? tag("срочно", "bad") : ""), orderSub(h), "", acts));
    });
    reminders(d).filter(function (r) { return r._l != null && r._l < 0; }).forEach(function (r) {
      rows.push(row(dot("bad"), E(r.title) + tag("моё", "me"), "срок был " + E(dm(r.d)) + (r.tm ? " " + E(r.tm) : ""), '<b class="bad">Просрочено на ' + dn(-r._l) + "</b>", btn("✓ Готово", 'data-tdrem="' + r.id + '"', "ok")));
    });
    return rows;
  }
  function assignSel(oid, d) {
    return '<select class="td-sel" data-tdassign="' + oid + '"><option value="">Назначить…</option>' + (d.executors || []).map(function (u) {
      return '<option value="' + u.id + '">' + E(u.name) + (u.n ? " · " + u.n + " в работе" : " · свободен") + "</option>";
    }).join("") + "</select>";
  }

  /* ждёт подтверждения / решения */
  function confirmPanel(d) {
    if (d.outbox && d.outbox.length) {
      var body = d.outbox.map(function (n) {
        var ed = S.edit[n.id];
        return '<div class="td-ob">' + row(dot("org"), "№" + E(n.number) + " " + E(n.customer || "") + tag(n.stage, "me"), '<span class="td-prev">' + E(n.text) + "</span>", "",
          btn("Отправить", 'data-tdsend="' + n.id + '" data-tid="' + E(n.thread_id) + '"', "primary") + btn("✎", 'data-tdedit="' + n.id + '" title="Изменить текст"') + btn("✕", 'data-tdnosend="' + n.id + '" title="Не отправлять"'))
          + (ed ? '<div class="td-edit"><textarea rows="3" data-tdtext="' + n.id + '">' + E(n.text) + "</textarea></div>" : "") + "</div>";
      }).join("");
      return panel("conf", "Сообщения заказчикам ждут подтверждения", d.outbox.length, body, "td-conf", "Уходят заказчику только после «Отправить». Текст можно поправить по ✎.");
    }
    if (d.review && d.review.length) {
      if (d.pos === "design") {
        const rows=d.review.map(o=>["Проект","№"+E(o.number)+"<br>"+E(o.object||""),E(o.system||"—"),
          E(o.executor||"—"),"На проверке "+dn(o.days),
          btn("Передать на согласование",'data-tdstage="'+o.id+'" data-to="На согласовании"',"primary")+
          btn("Вернуть на доработку",'data-tdstage="'+o.id+'" data-to="В проектировании"')+btn("Открыть",'data-tdorder="'+o.id+'"')]);
        return panel("conf","Проверить работу",rows.length,projectTable(["Тип","Проект","Системы","Исполнитель","Статус","Что сделать"],rows),"td-conf");
      }
      return panel("conf", d.pos === "design" ? "Проверить работу" : "Ждут вашей проверки", d.review.length, d.review.map(function (o) {
        return row(dot("org"), "№" + E(o.number) + " · " + E(o.object), [o.executor, "на проверке " + dn(o.days)].filter(Boolean).map(E).join(" · "), "",
          btn("Принять → На согласование", 'data-tdstage="' + o.id + '" data-to="На согласовании"', "primary") + btn("Вернуть", 'data-tdstage="' + o.id + '" data-to="В проектировании"') + btn("Открыть", 'data-tdorder="' + o.id + '"'));
      }).join(""), "td-conf");
    }
    var sl = (d.blocks || {}).sales_leads;
    if (sl && sl.length) {
      return panel("conf", "Передали вам из обращений", sl.length, sl.map(function (t) {
        var a2 = t.step === "a2";
        return row(dot("org"), E(t.title), [t.note, t.author ? "от " + first(t.author) : "", t.due ? "срок " + dm(t.due) : ""].filter(Boolean).map(E).join(" · "), "",
          (a2 ? btn("КП отправлено →", 'data-tdlead="' + t.id + '" data-act="next"', "primary") + btn("Не требуется", 'data-tdlead="' + t.id + '" data-act="skip"')
              : btn("✓ Закрыть", 'data-tdlead="' + t.id + '" data-act="skip"', "ok")) + (t.thread_id ? btn("Диалог", 'data-tdchat="' + E(t.thread_id) + '"') : ""));
      }).join(""), "td-conf");
    }
    return "";
  }

  /* «Я поставил» (Д1): мои поручения другим — не подтвердил · N ч / принял · срок / выполнено за сутки. Без уведомления автору: видно здесь */
  function hm(ts) { var d = new Date(ts * 1000); return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
  function gaveRow(g) {
    var st, c;
    if (g.st === "wait") {
      var ago = Math.max(0, Math.round((Date.now() / 1000 - g.created) / 3600));
      c = ago >= 24 ? "bad" : "warn"; st = "не подтвердил · " + (ago < 1 ? "только что" : ago < 24 ? ago + " ч" : dn(Math.floor(ago / 24)));
    } else if (g.st === "acc") {
      c = "info"; st = (g.ack_at ? "принял" : g.work === "wait" ? "ждёт ответа" : "в работе") + (g.due ? " · срок " + dm(g.due) : "");
    } else {
      var dd = new Date(g.done_at * 1000), y = today0();
      c = "ok"; st = "выполнено " + (dd >= y ? "сегодня " : "вчера ") + hm(g.done_at);
    }
    var acts = (g.assignee_id && g.assignee_id !== me().id ? btn("Написать", 'data-tddm="' + g.assignee_id + '"') : "")
      + (g.order_id ? btn("Открыть", 'data-tdorder="' + g.order_id + '"') : g.thread_id ? btn("Диалог", 'data-tdchat="' + E(g.thread_id) + '"') : "");
    return row(dot(c), E(String(g.title).replace(/:\s*№.*$/, "")), [g.assignee, g.order_number ? "к задаче №" + g.order_number : ""].filter(Boolean).map(E).join(" · "),
      '<span class="td-st ' + c + '">' + E(st) + "</span>", acts);
  }
  var GAVE_FOOT = "Статусы обновляются сами. Отдельного уведомления автору нет: подтверждение и выполнение видны здесь.";
  function gavePanel(d, full) {
    var g = d.given || [];
    if (!g.length) return "";
    if (!full) {                                    // «Главное»: только то, что требует внимания или уже сделано, остальное — во вкладке
      var need = g.filter(function (x) { return x.st !== "acc"; });
      if (!need.length) return "";
      return panel("gave", "Я поставил", need.length, cap("gave", need.map(gaveRow)) + '<button class="td-more" data-tdtab="2">Все поручения (' + g.length + ") →</button>", "", GAVE_FOOT);
    }
    var grp = [["wait", "Не подтвердили"], ["acc", "Приняли — в работе"], ["done", "Выполнено за сутки"]];
    return panel("gave", "Я поставил", g.length, grp.map(function (x) {
      var r = g.filter(function (t) { return t.st === x[0]; });
      return r.length ? '<div class="td-grp">' + x[1] + " · " + r.length + "</div>" + r.map(gaveRow).join("") : "";
    }).join(""), "", GAVE_FOOT);
  }

  /* мои задачи + напоминания по срокам */
  function reminders(d) { return (d.reminders || []).map(function (r) { r._l = left(r.d); return r; }); }
  function allMine(d) {
    var a = d.tasks.filter(t=>!(S.tab===0 && ["design","designer"].includes(d.pos) && t.kind==="today_question")).map(function (t) { return { k: "task", id: t.id, title: t.title, due: t.due, l: t.left_days, x: t }; });
    reminders(d).forEach(function (r) { if (r._l == null || r._l >= 0) a.push({ k: "rem", id: r.id, title: r.title, due: r.d, tm: r.tm, rep: r.rep, l: r._l, link: r.link, x: r }); });
    a.sort(function (p, q) { return ((p.due || "9999") + (p.tm || "")).localeCompare((q.due || "9999") + (q.tm || "")); });
    return a;
  }
  function mineRow(m) {
    var x = m.x, sub = [], tags = "";
    if (m.k === "task") {
      if (x.order_number) sub.push("№" + x.order_number + (x.object ? " " + x.object : ""));
      if (x.note) sub.push(x.note);
      if (x.author && x.author !== me().name) sub.push("от " + first(x.author));
      tags = x.author ? "" : tag("авто", "auto");
    } else {
      tags = tag("моё", "me") + (m.rep ? tag("повтор · " + (REPS.filter(function (r) { return r[0] === m.rep; })[0] || ["", ""])[1], "rep") : "");
    }
    var when = (m.l != null && m.l > 0 ? dayLabel(m.due) : "") + (m.tm ? (m.l > 0 ? " " : "") + m.tm : "");
    var ck = m.k === "task" ? 'data-tddone="' + m.id + '"' : 'data-tdrem="' + m.id + '"';
    var acts = (m.k === "task" ? ackBtn(x) + openBtn(x) : (m.link ? btn("Открыть", 'data-tdhash="' + E(m.link) + '"') : "") + btn("⏰", 'data-tdsnooze="' + m.id + '" title="Отложить на час"'));
    return '<div class="td-it td-mine"><button class="td-ck" ' + ck + ' title="Готово">✓</button><div class="td-g"><div class="td-t">' + E(m.title) + tags + "</div>"
      + (sub.length ? '<div class="td-s">' + sub.map(E).join(" · ") + "</div>" : "") + "</div>" + (when ? '<div class="td-r">' + E(when) + "</div>" : "") + (acts ? '<div class="td-a">' + acts + "</div>" : "") + "</div>";
  }
  function minePanels(d) {
    var all = allMine(d), td = [], wk = [], lt = [], nd = [];
    all.forEach(function (m) { if (m.l == null) nd.push(m); else if (m.l <= 0) td.push(m); else if (m.l <= 7) wk.push(m); else lt.push(m); });
    var empty = '<div class="td-empty">На сегодня ничего — добавьте задачу строкой выше</div>';
    var h = panel("today", "Мои задачи на сегодня", td.length, td.length ? td.map(mineRow).join("") : empty);
    if (wk.length) {
      var days = {}, order = [];
      wk.forEach(function (m) { if (!days[m.due]) { days[m.due] = []; order.push(m.due); } days[m.due].push(m); });
      h += panel("week", "На неделе", wk.length, order.map(function (k) { return '<div class="td-day">' + E(dayLabel(k)) + "</div>" + days[k].map(mineRow).join(""); }).join(""));
    }
    var rest = "";
    if (lt.length) rest += panel("later", "Позже", lt.length, lt.map(mineRow).join(""));
    if (nd.length) rest += panel("nodate", "Без срока", nd.length, nd.map(mineRow).join(""));
    return { html: h, rest: rest, today: td.length, week: wk.length, all: all.length };
  }

  /* Д2: сроки «договор / план», подсветка «просрочено / ≤ 2 дн.» */
  function dleft(l) { return l == null ? "" : l < 0 ? "просрочено " + dn(-l) : l === 0 ? "сегодня" : l === 1 ? "завтра" : "через " + dn(l); }
  function tone(l) { return l == null ? "" : l < 0 ? "bad" : l <= 2 ? "warn" : ""; }
  function dueBox(lines) { return '<div class="td-due">' + lines.filter(Boolean).join("") + "</div>"; }
  function rowR(lead, title, sub, rawRight, acts) {      // как row, но справа — готовая разметка (два срока столбиком)
    return '<div class="td-it">' + lead + '<div class="td-g"><div class="td-t">' + title + '</div>' + (sub ? '<div class="td-s">' + sub + "</div>" : "") + "</div>" + rawRight + (acts ? '<div class="td-a">' + acts + "</div>" : "") + "</div>";
  }
  /* «Мои проекты» проектировщика: что осталось по разделам и корректировке, срок по договору и по плану */
  function projectTable(headers, rows) {
    const chips={"Проект":"project","Корректировка":"fix","Вопрос":"question","Задача":"task"};
    const line=(cells,tag)=>"<tr>"+cells.map((cell,i)=>{
      if(tag==="td" && i===0 && headers[0]==="Тип" && Object.hasOwn(chips,cell))
        cell='<span class="today-type '+chips[cell]+'">'+cell+'</span>';
      return "<"+tag+">"+cell+"</"+tag+">";
    }).join("")+"</tr>";
    return '<div class="today-project-scroll"><table class="today-project-table"><thead>'+line(headers,"th")+
      '</thead><tbody>'+rows.map(cells=>line(cells,"td")).join("")+'</tbody></table></div>';
  }
  function outgoingQuestions(data) {
    return (data.given || []).filter(q => q.kind === "today_question");
  }
  function outgoingTable(questions) {
    if (!questions.length) return "";
    return projectTable(["Тип", "Кому", "Вопрос", "Что сейчас", "Проект", "Ответ коллеги"], questions.map(q => [
      "Вопрос", employeeLabel(q.assignee), E(q.title),
      q.st === "done" ? "Закрыт" : E(q.question_status || "Ждём ответ"),
      q.order_number ? "№" + E(q.order_number) : "—",
      q.answer ? E(q.answer).replace(/\r\n?|\n/g, "<br>") : "—"
    ]));
  }
  let checkingReplies = false;
  async function refreshOutgoingReplies() {
    const data = S.d;
    const block = visible() && S.el.querySelector("[data-tdfold=out-questions]")?.closest("section");
    if (!block || document.hidden || !data || S.uid !== C.me?.id || checkingReplies || S.loading) return;
    const previous = outgoingQuestions(data);
    if (!previous.some(q => q.st !== "done")) return;
    checkingReplies = true;
    try {
      const fresh = await api("/today");
      if (S.d !== data || S.uid !== C.me?.id || !block.isConnected || S.loading) return;
      const questions = outgoingQuestions(fresh);
      const html = outgoingTable(questions);
      data.given = fresh.given;
      if (html !== outgoingTable(previous)) {
        block.querySelector(".today-project-scroll").outerHTML = html;
        block.querySelector(".td-n").textContent = questions.filter(q => q.st !== "done").length;
      }
    } catch (e) { /* Следующая синхронизация повторит запрос. */ }
    finally { checkingReplies = false; }
  }
  function myProjects(d, afterReturns) {
    var list = (d.blocks || {}).my_projects;
    if (!list || !list.length) return afterReturns || "";
    var groups = new Map();
    list.forEach(function(p) {
      var canStart=(p.stage==="В проектировании" || p.fix?.manual) && p.executor_id===C.me.id && !p.started && p.plan_start && p.plan_start<=d.date;
      var title = canStart ? "Начать работу" : p.fix?.manual ? (p.started ? "Корректировки в работе" : "Запланированные корректировки") : p.stage === "Корректировка" ? "Вернули на доработку" : p.stage === "Проверка" ? "Ждут проверки" : p.stage === "В проектировании" ? "В работе" : p.stage === "Пауза" ? "На паузе" : p.stage;
      if (!groups.has(title)) groups.set(title, []);
      groups.get(title).push(p);
    });
    var order = ["Вернули на доработку", "Проверить ТЗ", "Начать работу", "В работе", "Ждут проверки", "На паузе"];
    var titles = order.filter(title => groups.has(title)).concat(Array.from(groups.keys()).filter(title => !order.includes(title)));
    if(afterReturns)titles.splice(titles[0]==="Вернули на доработку"?1:0,0,"tz-checks");
    return titles.map(function(title) {
      if(title==="tz-checks")return afterReturns;
      var projects = groups.get(title);
      var rows=projects.map(function(p) {
        var sections = p.fix?.manual ? "Корректировка №"+E(p.fix.n) : (p.parts || []).map(function(x) {
          var id = (p.section_ids || {})[x.name];
          if (p.stage !== "В проектировании" || id == null) return E(x.name) + (x.done ? " ✓" : "");
          return btn(E(x.name) + (x.done ? " ✓" : ""), 'data-tdsection="' + E(p.id) + '" data-round="' + E(id) +
            '" data-section="' + E(x.name) + '" aria-pressed="' + !!x.done + '" title="' +
            (x.done ? "Раздел готов. Нажмите, чтобы снять отметку" : "Нажмите, когда раздел готов") + '"', x.done ? "ok" : "ghost");
        }).join(" ");
        var due=[p.plan_end?"План "+dm(p.plan_end):"",p.due_date?"Договор "+dm(p.due_date):""].filter(Boolean).map(E).join("<br>");
        var status=E(p.stage)+(p.fix?" · К"+E(p.fix.n)+" · замечаний: "+E(p.fix.remarks):"");
        if(p.fix?.sheet?.length){
          const ready=p.fix.sheet.filter(x=>x.done&&x.cause).length;
          status+="<br>"+(ready===p.fix.sheet.length?"Ведомость заполнена":"Ведомость: исправлено "+ready+" из "+p.fix.sheet.length);
        }
        return [p.fix?"Корректировка":"Проект","№"+E(p.number)+"<br>"+E(p.object||""),sections||"—",due||"—",status,
          (title==="Начать работу" ? btn("Взять в работу",'data-tdstart="'+p.id+'"',"primary") : "")+(p.fix?.rid ? btn("Ведомость замечаний",'data-tdsheet="'+p.id+'"') : "")+((p.stage==="В проектировании"||p.fix) && (d.question_contacts||[]).some(u=>u.position==="design") ? btn("попросить перенос",'data-tdshiftrequest="'+p.id+'"') : "")+(p.fix?.manual && p.started ? btn("Сдать на проверку",'data-tdstage="'+p.id+'" data-to="Проверка"',"primary") : "")+(title==="В работе" && p.executor_id===C.me.id ? btn("Сдать на проверку",'data-tdstage="'+p.id+'" data-to="Проверка"'+((p.parts||[]).every(part=>part.done)?"":' disabled title="Сначала отметьте все разделы готовыми"'),"primary") : "")+btn("Открыть",'data-tdorder="'+p.id+'"')];
      });
      return panel("myp-"+title,E(title),rows.length,projectTable(["Тип","Проект",title==="В работе"?"Разделы · нажмите готовый":"Разделы","Срок","Статус","Что сделать"],rows));
    }).join("");
  }
  /* «Скоро срок сдачи» (руководитель проектного отдела, операционный менеджер): по плану исполнителя и по договору */
  function soonPanel(d) {
    var list = (d.blocks || {}).soon;
    if (!list || !list.length) return "";
    return panel("soon", "Скоро срок сдачи · ≤ 2 дн.", list.length, cap("soon", list.map(function (s) {
      var what = s.plan_hot ? (s.fix_n ? "корректировка К" + s.fix_n + " до " : "по плану ") + dm(s.plan_end) + " — " + dleft(s.plan_left) : "";
      var dc = s.left_days != null && s.left_days < 0 ? "bad" : s.due_hot ? "warn" : "";
      var right = dueBox([s.due_date ? '<b class="' + dc + '">договор ' + E(dm(s.due_date)) + "</b>" : "", s.due_date ? '<span class="' + dc + '">' + E(dleft(s.left_days)) + "</span>" : ""]);
      return rowR(dot("warn"), "№" + E(s.number) + " · " + E(s.object || "") + (s.due_hot ? tag("договор ≤ 2 дн.", "warn") : ""), [s.executor || "без исполнителя", what].filter(Boolean).map(E).join(" · "), right, btn("Открыть", 'data-tdorder="' + s.id + '"'));
    })), "", "По плану исполнителя (правило «Скоро срок сдачи») и по договору (правило «Скоро срок»). Эти сигналы больше не приходят в колокольчик.");
  }

  /* «₽ Деньги» бухгалтера (Д3): шесть групп по действию; кнопки — те же запросы, что в карточке задачи */
  function grp(title, n, cls) { return '<div class="td-grp td-grp-b ' + (cls || "") + '">' + title + "<span>" + n + "</span></div>"; }
  function moneyPanel(d) {
    var m = (d.blocks || {}).money;
    if (!m) return "";
    var h = "", wn = m.wait_days || 5, open = function (o) { return btn("Открыть", 'data-tdorder="' + o.id + '"'); };
    if (m.noact.length) h += grp("Акт не отправлен", m.noact.length) + cap("m_noact", m.noact.map(function (o) {
      var late = o.task_due && left(o.task_due) < 0;
      return row(dot(late ? "bad" : "warn"), "№" + E(o.number) + " · " + E(o.object || ""), "на «Сдано» " + dn(o.days) + (o.task_due ? (late ? ' · <b class="bad">срок задачи прошёл ' + E(dm(o.task_due)) + "</b>" : " · срок задачи " + E(dm(o.task_due))) : ""),
        "<b>" + money(o.rest) + "</b>остаток", btn("Акт отправлен", 'data-tdact="' + o.id + '" data-f="sent"', "primary") + open(o));
    }));
    if (m.wait.length) h += grp("Ждём оплату", m.wait.length) + cap("m_wait", m.wait.map(function (o) {
      var w = o.wait, late = w != null && w >= wn;
      return row(dot(late ? "bad" : "warn"), "№" + E(o.number) + " · " + E(o.object || "") + (o.act_signed ? tag("акт подписан", "rep") : ""),
        (o.act_date ? "акт отправлен " + E(dm(o.act_date)) + ' · <b class="' + (late ? "bad" : "") + '">ждём ' + dn(w) + "</b>" : "акт отправлен, дата не записана · на «Сдано» " + dn(o.days)),
        "<b>" + money(o.rest) + "</b>остаток", (o.act_signed ? "" : btn("Акт подписан", 'data-tdact="' + o.id + '" data-f="signed"')) + open(o));
    }));
    if (m.ready.length) h += grp("Можно закрыть", m.ready.length, "ok") + m.ready.map(function (o) {
      var why = o.prepaid ? "аванс 100 %, акт подписан" : "оплата " + money(o.amount) + " пришла" + (o.post_date ? " " + dm(o.post_date) : "");
      return row(dot("ok"), "№" + E(o.number) + " · " + E(o.object || ""), E(why), "", btn("Закрыто", 'data-tdstage="' + o.id + '" data-to="Закрыто"', "ok") + open(o));
    }).join("");
    if (m.nosum.length) h += grp("Нет суммы", m.nosum.length, "org") + cap("m_nosum", m.nosum.map(function (o) {
      return row(dot("org"), "№" + E(o.number) + " · " + E(o.object || ""), "сумма не указана — уточнить у Полины; закрыть нельзя", "", open(o));
    }), 2);
    if (m.adv.length) h += grp("Ожидает аванс", m.adv.length) + cap("m_adv", m.adv.map(function (o) {
      var late = o.late != null ? o.late : o.days >= 5;
      return row(dot(late ? "bad" : "warn"), "№" + E(o.number) + " · " + E(o.object || ""), 'ожидает аванс <b class="' + (late ? "bad" : "") + '">' + o.days + " р.д.</b>", o.adv_sum ? "<b>" + money(o.adv_sum) + "</b>аванс" : "", open(o));
    }));
    if (m.onec.length) h += grp("Платежи 1С не разобраны", m.onec.length, "info") + cap("m_onec", m.onec.map(function (p) {
      return row(dot("info"), money(p.amount) + " · " + E(p.payer || ""), [dm(p.date), p.purpose ? "«" + p.purpose + "»" : ""].filter(Boolean).map(E).join(" · "), "", btn("Разобрать", 'data-tdhash="#/onec"', "primary"));
    }));
    if (!h) h = '<div class="td-empty">По сданным и авансам всё разобрано 👍</div>';
    return panel("money", "₽ Деньги", "", h, "", "К получению по сданным: " + money(m.due_total) + " · ждём оплату ≥ " + dn(wn) + " — красным");
  }

  /* «📞 Следующий контакт» РОПа (Д4): открытые КП — просрочено → сегодня → без даты */
  function nextPanel(d) {
    var g = (d.blocks || {}).next_contact;
    if (!g) return "";
    var n = g.late.length + g.today.length + g.none.length;
    if (!n) return "";
    function kRow(k, key) {
      var last = k.last_kind ? "последнее касание: " + k.last_kind.toLowerCase() + " " + dm(k.last_contact) : k.last_contact ? "последнее касание " + dm(k.last_contact) : "касаний не было";
      var r = key === "late" ? '<b class="bad">контакт был ' + E(dm(k.next_contact)) + "</b>" : key === "today" ? "<b>сегодня</b>" : '<b class="org">без даты</b>';
      var call = window.DSCalls && String(k.phone || "").replace(/\D/g, "").length >= 10 ?'<button type="button" class="btn ghost sm" data-dial="' + E(k.phone) + '" data-dcid="' + (k.customer_id || 0) + '" data-dwho="' + E(k.fio || "") + '">Позвонить</button>' : "";
      return row(dot(key === "late" ? "bad" : key === "today" ? "info" : "org"), "КП №" + E(k.number) + " · " + E(k.customer || ""), [money(k.amount), k.status, last].filter(Boolean).map(E).join(" · "), r,
        btn("Актуализировать", 'data-tdtouch="' + k.id + '"', "primary") + call + btn("Открыть", 'data-tdhash="#/commerce-kp/' + k.id + '"'));
    }
    var h = (g.late.length ? grp("Просрочено", g.late.length) + cap("nc_late", g.late.map(function (k) { return kRow(k, "late"); })) : "")
      + (g.today.length ? grp("Сегодня", g.today.length, "info") + cap("nc_today", g.today.map(function (k) { return kRow(k, "today"); })) : "")
      + (g.none.length ? grp("Без даты", g.none.length, "org") + cap("nc_none", g.none.map(function (k) { return kRow(k, "none"); }), 3) : "");
    return panel("next", "📞 Следующий контакт", n, h, "", "Открытые КП: дата следующего контакта обязательна, цель — «без даты» = 0. Будущие даты здесь не показываются.");
  }

  /* блоки роли */
  function roleBlocks(d) {
    var b = d.blocks || {}, h = "";
    if (b.leads && b.leads.length) h += panel("leads", "Новые обращения", b.leads.length, cap("leads", b.leads.map(function (t) {
      var ago = t.created ? Math.round((Date.now() / 1000 - t.created) / 3600) : null;
      return row(dot("info"), E(String(t.title).replace(/^Обращение:\s*/, "")), [t.note, ago == null ? "" : ago < 1 ? "только что" : ago < 24 ? ago + " ч назад" : dn(Math.round(ago / 24)) + " назад"].filter(Boolean).map(E).join(" · "), "",
        btn("В продажи →", 'data-tdlead="' + t.id + '" data-act="next"', "primary") + btn("Не требуется", 'data-tdlead="' + t.id + '" data-act="skip"') + (t.thread_id ? btn("Диалог", 'data-tdchat="' + E(t.thread_id) + '"') : ""));
    })));
    if (b.collect && b.collect.length) h += panel("collect", "Сбор данных", b.collect.length, cap("collect", b.collect.map(function (o) {
      var over = o.over != null ? o.over : o.sla != null && o.days > o.sla;
      return row(dot(over ? "bad" : "ok"), "№" + E(o.number) + " · " + E(o.customer || ""), E(o.object || ""), "<b" + (over ? ' class="bad"' : "") + ">" + o.days + " р.д.</b>" + (o.sla != null ? "срок этапа " + o.sla + " р.д." : ""), btn("Открыть", 'data-tdorder="' + o.id + '"'));
    })));
    if (b.kp_promise && b.kp_promise.length) {                // ⭐ «Следим» в реестре КП: заказчик обещал оплату
      var td = b.today_iso || "", psum = 0;
      h += panel("kp_promise", "⭐ Обещали оплату", b.kp_promise.length, cap("kp_promise", b.kp_promise.map(function (k) {
        var s = k.adv_sum || k.amount || 0, late = k.pay_expect && k.pay_expect < td, now = k.pay_expect === td; psum += s;
        return row(dot(late ? "bad" : now ? "ok" : "warn"), E(k.number) + " · " + E(k.customer || ""), [k.watch_note ? "💬 " + k.watch_note : "", k.object, k.manager].filter(Boolean).map(E).join(" · "),
          "<b" + (late ? ' class="bad"' : "") + ">" + (!k.pay_expect ? "без даты" : now ? "сегодня" : (late ? "просрочено, " : "к ") + E(dm(k.pay_expect))) + "</b>" + money(s),
          btn("Актуализировать", 'data-tdtouch="' + k.id + '"') + btn("Реестр", 'data-tdhash="#/commerce-payments/' + k.id + '"'));
      })), "", "Обещали на сумму " + money(psum));
    }
    if (b.kp_silent && b.kp_silent.length) {
      var sum = b.kp_silent.reduce(function (a, k) { return a + (k.amount || 0); }, 0);
      h += panel("kp_silent", "КП без ответа", b.kp_silent.length, cap("kp_silent", b.kp_silent.map(function (k) {
        return row(dot(k.last_days >= 2 * b.kp_silent_days ? "bad" : "warn"), E(k.number) + " · " + E(k.customer || ""), [k.object, k.status, k.manager].filter(Boolean).map(E).join(" · "),
          "<b>" + money(k.amount) + "</b>" + k.last_days + " р.д. без ответа", btn("Актуализировать", 'data-tdtouch="' + k.id + '"') + btn("Реестр", 'data-tdhash="#/commerce-kp/' + k.id + '"'));
      })), "", "Без ответа " + b.kp_silent_days + " р.д. и дольше (порог правила «КП без ответа») · на сумму " + money(sum));
    }
    if (b.wait_pay && b.wait_pay.length) {
      var tot = 0;
      var rows = cap("wait_pay", b.wait_pay.map(function (x) {
        if (x.type === "kp") {
          var s = x.adv_sum || x.amount || 0; tot += s;
          return row(dot("warn"), E(x.number) + " · " + E(x.customer || ""), [x.status, x.object].filter(Boolean).map(E).join(" · "), "<b>" + money(s) + "</b>" + (x.adv_sum ? "аванс" : "сумма"), btn("Реестр", 'data-tdhash="#/commerce-payments/' + x.id + '"'));
        }
        var a = x.adv_sum || 0; tot += a;
        return row(dot((x.late != null ? x.late : x.days >= 5) ? "bad" : "warn"), "№" + E(x.number) + " · " + E(x.customer || ""), "Ожидает аванс " + x.days + " р.д." + (x.object ? " · " + E(x.object) : ""), a ? "<b>" + money(a) + "</b>аванс" : "", btn("Открыть", 'data-tdorder="' + x.id + '"'));
      }));
      h += panel("wait_pay", "Ждём оплату", b.wait_pay.length, rows, "", "Ждём денег: " + money(tot));
    }
    if (b.debtors && b.debtors.length) {                /* «💰 Должники» (В3): срок оплаты по договору прошёл, деньги не пришли */
      var dsum = 0;
      h += panel("debtors", "💰 Должники", b.debtors.length, cap("debtors", b.debtors.map(function (x) {
        dsum += x.debt;
        var call = window.DSCalls && String(x.phone || "").replace(/\D/g, "").length >= 10 ? '<button type="button" class="btn ghost sm" data-dial="' + E(x.phone) + '" data-dcid="' + (x.customer_id || 0) + '" data-dwho="' + E(x.fio || "") + '">Позвонить</button>' : "";
        return row(dot("bad"), "Договор №" + E(x.contract_number) + " · " + E(x.customer || ""), [x.object, x.status].filter(Boolean).map(E).join(" · "),
          "<b>" + money(x.debt) + "</b>просрочка " + x.over_wd + " р.д.", call + btn("Реестр", 'data-tdhash="#/commerce-payments/' + x.id + '"'));
      })), "", "Просрочено по договорам: " + money(dsum) + " · срок — обещанная дата или дата договора + срок оплаты");
    }
    // Д4: распределённым — пометка «распределено ДД.ММ — переведите» и «→ В проектирование»; плановое начало прошло — красным (правило ready_thu, Г-11)
    var canStart = d.pos === "design" || d.pos === "owner", anyAs = false;
    if (b.ready && b.ready.length) h += panel("ready", d.pos==="design"?"Распределить в «Занятости»":"Готово к проектированию", b.ready.length, cap("ready", b.ready.map(function (o) {
      if(o.fix_n) return row(dot("warn"), "Корректировка №"+E(o.fix_n)+" · заказ №"+E(o.number), E(o.object), "",
        btn("Распределить", 'data-tdhash="#/cal"', "primary"));
      var as = !!o.executor_id, late = as && o.plan_start && left(o.plan_start) < 0;
      if (as) anyAs = true;
      return row(dot(late ? "bad" : as ? "ok" : "warn"), "№" + E(o.number) + " · " + E(o.object || "") + (o.urgent ? tag("срочно", "bad") : "") + (as ? tag("распределено" + (o.assigned ? " " + dm(o.assigned) : "") + " — переведите", "warn") : ""),
        (o.executor ? E(o.executor) : "без исполнителя") + (o.due_date ? " · срок " + E(dm(o.due_date)) : "") + (as && o.plan_start ? " · план с " + (late ? '<b class="bad">' + E(dm(o.plan_start)) + " — уже прошло</b>" : E(dm(o.plan_start))) : ""), "",
        (as ? (canStart ? btn("→ В проектирование", 'data-tdstage="' + o.id + '" data-to="В проектировании"', "primary") : "") : assignSel(o.id, d)) + btn("Открыть", 'data-tdorder="' + o.id + '"'));
    })), "", anyAs ? "Распределено, но стадия не переведена (Г-11). Красным — плановое начало уже прошло." : "");
    if (b.fix && b.fix.length) h += panel("fix", "Корректировки", b.fix.length, b.fix.map(function (o) {
      return row(dot("info"), "№" + E(o.number) + " · " + E(o.object || ""), [o.executor, o.fix_end ? "корректировка до " + dm(o.fix_end) : "срок корректировки не назначен"].filter(Boolean).map(E).join(" · "), "<b>" + dn(o.days) + "</b>на стадии", btn("Открыть", 'data-tdorder="' + o.id + '"'));
    }).join(""));
    if (b.load && b.load.length) h += panel("load", "Загрузка проектировщиков", "", b.load.map(function (p) {
      var segs = p.items.map(function (x) {
        var c = x.left_days != null && x.left_days < 0 ? "bad" : x.soon ? "warn" : x.stage === "Проверка" ? "org" : x.stage === "Готов к проектированию" ? "ok" : "info";
        return '<i class="' + c + '" title="№' + E(x.number) + " · " + E(x.stage) + '"></i>';
      }).join("");
      var info = p.items.length ? plural(p.items.length, ["проект", "проекта", "проектов"]) + (p.overdue ? ' · <b class="bad">просрочено ' + p.overdue + "</b>" : "") + (p.soon ? ' · <b class="warn">≤ 2 дн.: ' + p.soon + "</b>" : "") + (p.busy_till && left(p.busy_till) >= 0 ? " · занят до " + E(dm(p.busy_till)) : "") : "свободен";
      return '<div class="td-load"><div class="td-lh"><b>' + E(p.name) + '</b><span>' + info + '</span></div><div class="td-bar">' + (segs || '<i class="none"></i>') + "</div>"
        + (p.items.length ? '<div class="td-s">' + p.items.map(function (x) { return '<button class="td-lk" data-tdorder="' + x.id + '">№' + E(x.number) + "</button> " + E(x.stage === "Проверка" ? "на проверке" : x.stage === "Корректировка" ? "корректировка" : x.due_date ? "до " + dm(x.due_date) : x.stage); }).join(" · ") + "</div>" : "") + "</div>";
    }).join(""), "", '<span class="td-dot bad"></span> просрочено <span class="td-dot warn"></span> срок ≤ 2 дн. <span class="td-dot info"></span> в работе <span class="td-dot org"></span> на проверке <span class="td-dot ok"></span> готово к проектированию');
    return h;
  }

  function quickHtml(d) {
    if(d.pos==="design"||d.pos==="designer"){
      var personalButton='<button class="btn ghost" data-tdpersonal="1">+ Добавить задачу</button>';
    }
    var q = S.q, who = d.assignable || [];
    var chips = function (key, list) { return list.map(function (x) { return '<button class="td-chip' + (String(q[key]) === String(x[0]) ? " on" : "") + '" data-tdq="' + key + '" data-v="' + E(x[0]) + '">' + E(x[1]) + "</button>"; }).join(""); };
    var opts = '<div class="td-opts"><label>Срок</label><div class="td-chips">' + chips("due", [["today", "сегодня"], ["tomorrow", "завтра"]])
      + '<input type="date" data-tdqdate="1" value="' + E(q.date) + '"' + (q.due === "date" ? ' class="on"' : "") + '></div>'
      + '<label>Время</label><div class="td-chips"><input type="time" data-tdqtm="1" value="' + E(q.tm) + '"><span class="td-hint">по умолчанию — 9:00</span></div>'
      + (who.length ? '<label>Кому</label><div class="td-chips"><select data-tdqwho="1"><option value="0">Мне (напоминание)</option>' + who.filter(function (u) { return u.id !== me().id; }).map(function (u) { return '<option value="' + u.id + '"' + (+q.who === u.id ? " selected" : "") + ">" + E(u.name) + "</option>"; }).join("") + "</select></div>" : "")
      + (+q.who ? "" : '<label>Повтор</label><div class="td-chips">' + chips("rep", REPS) + "</div>")
      + (window.DS && DS.newTask && who.length ? '<label></label><div><button class="td-link" data-tdfull="1">Полная форма задачи: проект, диалог, описание…</button></div>' : "")
      + "</div>";
    return (personalButton||'')+'<div class="td-quick"><input data-tdinput="1" placeholder="Что нужно сделать? Например: «позвонить Спектру завтра 10:00' + (who.length ? " @Полина" : "") + '»" autocomplete="off">'
      + '<button class="td-gear' + (S.opts ? " on" : "") + '" data-tdopts="1" title="Срок, время, повтор, кому">⚙</button><button class="btn accent" data-tdadd="1">+ Добавить</button></div>'
      + '<div class="td-pv" data-tdpv="1"></div>' + (S.opts ? opts : "");
  }

  const surveyLabels={mood:"Как вы себя чувствуете на этой неделе?",load:"Нагрузка",feel:"Самочувствие",time:"Что отнимало больше всего времени?",vent:"Окно, чтобы просто выговориться"};
  const surveyHints={mood:"1 — очень плохо, 10 — отлично",load:"нам важно знать, чтобы вовремя помочь",feel:"можно несколько",time:"можно несколько",vent:"необязательно"};
  function surveyForm(survey){
    if(!survey)return "";
    if(survey.sent)return '<div class="dcard">✓ Самочувствие за неделю отправлено</div>';
    const fields=Object.entries(surveyLabels).map(([key,label])=>{
      const group=key==="vent"?'<span class="fdesc">Сюда же можно написать предложения: что изменить в работе.</span><textarea maxlength="4000" placeholder="Можно с юмором и эмоциями. Здесь можно всё."></textarea>':
        '<div class="opt2 '+(key==="mood"?"sc":key==="load"?"seg2":"")+'">'+survey.options[key].map(v=>'<button type="button" data-wb-choice aria-pressed="false">'+E(v)+'</button>').join("")+'</div>';
      return '<div class="fq f-'+key+'" data-field="'+key+'"><b>'+label+(key==="vent"?"":" <i>*</i>")+' <small>('+surveyHints[key]+')</small></b>'+group+'</div>';
    }).join("");
    return '<section class="wb-survey" data-week="'+E(survey.week)+'" data-author="'+E(C.me.id)+'"><details open><summary>Пятница, '+dm(survey.week)+' · как прошла неделя</summary><form class="frip"><div class="frb"><div class="fwho">Ваши ответы видите только вы, Дмитрий и Яна.</div><div class="fgrid">'+fields+'</div><div class="frf"><span role="alert"></span><button class="b fpri" type="submit">Отправить</button></div></div></form></details></section>';
  }
  T.wellbeingLink=function(){
    const u=C.me;
    if(!u||(u.position!=="designer"&&!(u.position==="owner"&&["яна","дмитрий","яна ковалева","яна ковалёва","дмитрий шубинов"].includes(u.name.trim().toLowerCase()))))return "";
    return '<button class="btn sm" type="button" data-wb-history>Самочувствие за неделю</button>';
  };
  document.addEventListener("click",async e=>{
    const choice=e.target.closest("[data-wb-choice]");
    if(choice){
      const group=choice.closest("[data-field]"), multi=["feel","time"].includes(group.dataset.field);
      const selected=choice.getAttribute("aria-pressed")==="true";
      if(!multi)for(const b of group.querySelectorAll("button")){b.classList.remove("on");b.setAttribute("aria-pressed","false");}
      choice.classList.toggle("on",!multi||!selected);choice.setAttribute("aria-pressed",String(!multi||!selected));
      group.classList.remove("miss");return;
    }
    const link=e.target.closest("[data-wb-history]");if(!link)return;
    const uid=C.me?.id;link.disabled=true;
    try{
      const rows=await api("/today/wellbeing");if(C.me?.id!==uid||!link.isConnected)return;
      const dialog=document.createElement("dialog");dialog.className="wb-history";
      dialog.innerHTML='<h3>Самочувствие за неделю</h3>'+(rows.length?rows.map(r=>'<details><summary>'+E(r.name)+' · '+E(r.week)+'</summary>'+Object.entries(surveyLabels).map(([k,l])=>'<p><b>'+l+'</b><br>'+E([r.answers[k]].flat().join(", ")||"—")+'</p>').join("")+'</details>').join(""):'<p>Отправленных ответов пока нет.</p>')+'<button type="button">Закрыть</button>';
      link.parentElement.append(dialog);dialog.onclose=()=>dialog.remove();dialog.querySelector("button").onclick=()=>dialog.close();dialog.showModal();
    }catch(err){toast(String(err));}finally{link.disabled=false;}
  });
  document.addEventListener("submit",async e=>{
    const section=e.target.closest(".wb-survey");if(!section)return;e.preventDefault();
    const uid=C.me?.id;if(String(uid)!==section.dataset.author)return;
    const submit=e.target.querySelector("[type=submit]"),err=e.target.querySelector("[role=alert]");
    if(submit.disabled)return;
    const payload={week:section.dataset.week,vent:e.target.querySelector("textarea").value};
    let missing=0;
    for(const group of section.querySelectorAll("[data-field]:not([data-field=vent])")){
      const k=group.dataset.field,values=[...group.querySelectorAll('[aria-pressed="true"]')].map(b=>b.textContent);
      payload[k]=["feel","time"].includes(k)?values:values[0];group.classList.toggle("miss",!values.length);if(!values.length)missing++;
    }
    if(missing){err.textContent="Ответьте на отмеченные вопросы: их "+missing+".";return;}
    submit.disabled=true;
    try{await api("/today/wellbeing",payload);if(C.me?.id===uid){S.d.wellbeing.sent=true;paint();}}
    catch(error){err.textContent=String(error);}finally{submit.disabled=false;}
  });
  function paint() { if (S.rop || !C.me || C.me.id !== S.uid || C.me.position === "ops") return;
    if (!S.el) return;
    var d = S.d;
    if (!d) { S.el.innerHTML = '<div class="ds dspage td">' + (S.err ? '<div class="err">' + E(S.err) + '</div><button class="btn ghost" data-tdreload="1">Повторить</button>' : '<div class="loading">Загружаю…</div>') + "</div>"; return; }
    var inp = S.el.querySelector("[data-tdinput]"), keep = inp ? [inp.value, document.activeElement === inp] : null;
    var t0 = pd(d.date)||today0(), hot = hotRows(d), mine = minePanels(d), conf = confirmPanel(d), roles = roleBlocks(d), given = d.given || [];
    if (S.tab === 2 && !given.length) S.tab = 0;
    // вкладки (Д1): вне шапки, поэтому видны и на телефоне; «Я поставил» — только у тех, кто ставил поручения. Счётчиков нет (решение владельца 14.11)
    var mainTab = d.pos === "design" || d.pos === "designer" ? "Сегодня" : "Главное";
    var tabs = [[0, mainTab, mainTab, ""], [1, "Мои задачи", "Мои", mine.all]];
    if (given.length) tabs.push([2, "Я поставил", "Я поставил", given.length]);
    var tabsHtml = '<div class="td-tabs"><div class="seg">' + tabs.map(function (t) {
      return '<button data-tdtab="' + t[0] + '" class="' + (S.tab === t[0] ? "on" : "") + '"><i class="lg">' + t[1] + '</i><i class="sh">' + t[2] + "</i>" + (t[3] !== "" ? "<span>" + t[3] + "</span>" : "") + "</button>";
    }).join("") + "</div></div>";
    if (d.pos === "design" || d.pos === "designer") {
      var links = d.pos === "design"
        ? '<a href="#/orders">Реестр проектов →</a><a href="#/cal">Занятость →</a>'
        : '<a href="#/cal">План на неделю →</a>';
      tabsHtml = tabsHtml.replace("</button>", "</button>" + links);
    }
    var body;
    if (S.tab === 1) body = '<div class="td-cols one"><div>' + mine.html + mine.rest + "</div></div>";
    else if (S.tab === 2) body = '<div class="td-cols one"><div>' + gavePanel(d, true) + "</div></div>";
    else {
      var hotP = panel("hot", "🔥 Горит", hot.length, hot.length ? cap("hot", hot) : '<div class="td-empty">Ничего не горит 👍</div>', "td-hot"), myp = myProjects(d);
      var mon = moneyPanel(d), nxt = nextPanel(d);
      if (nxt) body = '<div class="td-cols one td-top"><div>' + hotP + nxt + '</div></div><div class="td-cols td-under"><div>' + conf + gavePanel(d, false) + mine.html + "</div><div>" + roles + "</div></div>";     // РОП (Д4): «Горит» и «Следующий контакт» во всю ширину
      else if (mon) body = '<div class="td-cols one td-top"><div>' + mon + '</div></div><div class="td-cols td-under"><div>' + hotP + conf + gavePanel(d, false) + "</div><div>" + mine.html + roles + "</div></div>";     // бухгалтер (Д3): «Деньги» во всю ширину сверху
      else if (myp) body = '<div class="td-cols"><div>' + hotP + myp + conf + gavePanel(d, false) + "</div><div>" + mine.html + roles + "</div></div>";     // проектировщик (Д2): проекты слева, свои задачи справа
      else body = '<div class="td-cols' + (roles ? "" : " one") + '"><div>' + hotP + soonPanel(d)
        + conf + gavePanel(d, false) + mine.html + "</div>" + (roles ? "<div>" + roles + "</div>" : "") + "</div>";
    }
    var projectRole = d.pos === "design" || d.pos === "designer";
    var daily = "", tzPanels = "", shiftPanel = "", questionPanel = "";
    if (projectRole && S.tab === 0) {
      daily = d.pos === "design"
        ? '<div class="dcard"><div><b>Раскидать план отдела до 12:00</b><p>Пн–ср каждый день: новые проекты и корректировки по людям в «Занятости», включая ваши.</p></div><a href="#/cal">Открыть «Занятость»</a></div>'
        : '<div class="dcard"><div><b>План на сегодня от руководителя до 12:00</b><p>Проекты и сроки на эту неделю.</p></div><a href="#/cal">План на неделю</a></div><div class="dcard"><div><b>Кому задавать вопросы</b><p>Руководитель проектного отдела — проектные решения, сроки, проверка работы.</p><p>Операционный менеджер — ТЗ, данные и замечания заказчика, отправка проекта.</p></div></div>';
      var kind = d.pos === "design" ? "plan" : "evening";
      var marked = (d.daily_marks || []).includes(kind);
      var mark = btn(marked ? "отменить" : kind === "plan" ? "План готов" : "Отметила",
        'data-tdmark="' + kind + '" data-done="' + (marked ? "0" : "1") + '"', marked ? "ghost" : "ok");
      if (kind === "plan") daily = daily.replace("</a></div>", "</a>" + mark + "</div>");
      else {
        var contacts = (d.question_contacts || []).filter(u=>!/^тест/i.test(u.name)).map(function(u) {
          return '<div class="role-contact">'+employeeLabel(u.name)+'<span>'+ (u.position==="design"?"Проектные решения, сроки, проверка работы.":"ТЗ, данные, замечания и отправка проекта заказчику.")+'</span>'+btn("Задать вопрос",'data-tdask="'+E(u.id)+'"')+'</div>';
        }).join("");
        daily +=
          '<div class="dcard"><div><b>Перед уходом: разделы и ведомости</b><p>Отметьте готовые разделы и заполните ведомости.</p></div>' + mark + '</div>';
        if (contacts) daily=daily.replace(/<p>Руководитель проектного отдела —[\s\S]*?отправка проекта\.<\/p>/,()=>contacts);
      }
      daily = '<div class="today-daily">' + daily + '</div>';
    }
    if ((d.pos === "design" || d.pos === "designer") && S.tab === 0) {
      var tzChecks = d.blocks.tz_checks || [];
      tzPanels = (d.pos === "design" ? [true, false] : [true]).map(function(own) {
        var list = tzChecks.filter(x => x.own === own);
        const rows = list.map(x => {
          const late=x.check_due && x.check_due<d.date && !x.checked;
          const status='<span class="project-state '+(x.checked?'good':late?'late':'pending')+'">'+(x.checked?'ТЗ проверено':late?'Не проверено вовремя':x.check_due?'Проверить до '+E(dm(x.check_due)):'Ждёт проверки')+'</span>'+
            (x.start?'<small class="project-detail">Старт '+E(dm(x.start))+'</small>':'');
          const systems=x.systems?'<span class="project-systems">'+E(x.systems)+'</span>':'—';
          return ["Проект","№"+E(x.number)+"<br>"+E(x.object),systems,
          d.pos==="designer"?(x.check_due?dm(x.check_due):"—"):employeeLabel(x.executor),status,
          (own ? btn(x.checked ? "Снять отметку" : "Проверить ТЗ", 'data-tdtzcheck="' + x.id + '" aria-pressed="' + x.checked + '"') : x.check_due && x.check_due < d.date && !x.checked ? btn("Напомнить", 'data-tdtzremind="'+x.id+'"') : "") +
          btn(own ? "открыть ТЗ" : "карточка проекта", (own ? 'data-tdtzview="' : 'data-tdorder="') + x.id + '"') +
          (own ? (d.question_contacts || []).filter(u => u.id!==C.me.id && !/^тест/i.test(u.name) && (d.pos==="designer" || u.position === "ops")).map(u => btn("Вопрос · "+E(u.name),
            'data-tdask="' + u.id + '" data-project="' + x.id + '"')).join("") : "")];});
        if(d.pos==="designer" && !rows.length)return "";
        return panel(own ? "tz-own" : "tz-team", own ? (d.pos === "design" ? "Проверить ТЗ своих проектов" : "Проверить ТЗ") : "ТЗ проверяют проектировщики", rows.length,
          projectTable(["Тип","Проект",d.pos==="designer"?"Разделы":"Системы",d.pos==="designer"?"Срок":"Исполнитель","Статус","Что сделать"], rows),
          "", own ? "не позднее чем за 2 р.д. до старта" : "только посмотреть · после проверки берут в работу сами, без вас");
      }).join("");
    }
    if(projectRole && S.tab===0){
      const shifts=d.shifts||[];
      if(shifts.length||d.pos==="design")shiftPanel=panel("shifts",d.pos==="design"?"Просьбы проектировщиков о переносе":"Мои просьбы о переносе",shifts.length,
        projectTable(["Проект","Просьба","Решение"],shifts.map(x=>["№"+E(x.number)+" · "+E(x.object),E(x.title),
          d.pos==="design" ? btn("Согласовать",'data-tdapprove="'+x.id+'"',"ok")+btn("Отказать",'data-tddeny="'+x.id+'"') : E(x.decision||"Ждёт ответа руководителя")])) );
      if(d.design_work?.length)roles+=panel("project-pause","Проекты в работе",d.design_work.length,
        projectTable(["Проект","Исполнитель","Что сделать"],d.design_work.map(p=>["№"+E(p.number)+" · "+E(p.object),E(p.executor),btn("Перенести срок",'data-tdmove="'+p.id+'"')+btn("На паузу",'data-tdpause="'+p.id+'"')])));
    }
    if(projectRole && S.tab===0){
      const questions=(d.tasks||[]).concat(d.hot||[]).filter(t=>t.kind==="today_question");
      const ownQuestions=Array.from(new Map(questions.map(t=>[t.id,t])).values());
      if(ownQuestions.length || d.pos==="design"){
        const rows=ownQuestions.map(t=>{
          const waited=t.created?Math.max(0,Math.floor((Date.now()/1000-t.created)/60)):null;
          return [t.ack_wait?'<span class="today-new"></span>Вопрос':"Вопрос",employeeLabel(t.author||"Коллега"),E(t.title)+(t.order_number?" · №"+E(t.order_number):""),
            waited==null?"—":waited<60?waited+" мин":Math.floor(waited/60)+" ч",btn("Ответить",'data-tdanswer="'+t.id+'"')+btn("отвечу до…",'data-tdlater="'+t.id+'"')+(t.note?.includes("Отвечу до ")?'<small class="'+(t.reply_until && t.reply_until*1000<Date.now()?'bad':'')+'">'+E(t.note)+'</small>':"")];
        });
        questionPanel=panel("role-questions",d.pos==="design"?"Ответить коллегам":"Ответить на вопросы",rows.length,
          rows.length?projectTable(["Тип","От кого","Вопрос",d.pos==="design"?"Сколько ждёт":"Статус","Что сделать"],rows):'<div class="td-empty">Нет вопросов.</div>',"","Норма ответа до 2 часов");

      }
    }
    if(projectRole && S.tab===0){
      const alertPanel=(hot.length||d.pos==="design")?panel("hot","Горит — нужно ваше решение",hot.length,hot.length?cap("hot",hot):'<div class="td-empty">Срочных задач нет.</div>'):"";
      const personalRows=allMine(d).map(m=>[
        m.x.ack_wait?'<span class="today-new"></span>Задача':"Задача",
        btn("✓", (m.k==="task"?'data-tddone="':'data-tdrem="')+m.id+'" title="Отметить выполненной"'),
        E(m.title)+(m.x.note?"<br>"+E(m.x.note):""),E(m.x.author||d.name),E(m.due||"—"),m.k==="task"?ackBtn(m.x)+openBtn(m.x):""]);
      const personal=panel("role-personal",d.pos==="designer"?"Задачи от руководителя и коллег":"Задачи вне проектов",personalRows.length,projectTable(["Тип","Готово","Задача","От кого","Срок","Что сделать"],personalRows));
      const outgoing=outgoingQuestions(d);
      const sent=panel("out-questions","Вопросы от вас коллегам",outgoing.filter(x=>x.st!=="done").length,
        outgoingTable(outgoing)+btn("Передать вопрос коллеге",'data-tdgeneral="1"'),"td-outgoing","норма ответа до 2 часов");
      if(d.pos==="design"){
        const review=conf||panel("conf","Проверить работу",0,'<div class="td-empty">Нет работ на проверке.</div>');
        if(!d.blocks.ready?.length)roles=panel("ready","Распределить в «Занятости»",0,'<div class="td-empty">Нет проектов для распределения.</div>')+roles;
        body=tzPanels+review+questionPanel+sent+shiftPanel+alertPanel+roles+myProjects(d)+personal;
      }else body=questionPanel+sent+shiftPanel+myProjects(d,tzPanels)+alertPanel+personal;
    }
    if(d.pos==="designer" && S.tab===0){
      const totals=d.designer_summary || {};
      const labels={sections:"Разделов отмечено готовыми",delivered:"Сдано на проверку",answered:"Ответов руководителю",sheets:"Ведомостей заполнено",started:"Взято в работу"};
      const summary=Object.keys(labels).map(k=>'<div><span>'+labels[k]+'</span><b>'+E(totals[k]??"—")+'</b></div>').join("");
      body+=T.wellbeingLink();
      body+=panel("designer-summary","Сводка вашего дня","","<div class=\"project-summary\">"+summary+"</div>");
    }
    var introduction = projectRole
      ? '<b>' + E(d.name) + '</b> · ' + (d.pos === "design" ? "руководитель проектного отдела" : "проектировщик") + '<br>Здесь только то, что вам сегодня нужно сделать, самое срочное сверху.'
      : E(first(d.name)) + ", сначала то, что горит, потом подтверждения и задачи на сегодня.";
    var html = '<div class="ds dspage td" data-today-role="' + E(d.pos) + '"><div class="head"><div><h1>Сегодня, ' + WD[t0.getDay()] + " " + t0.getDate() + " " + MON[t0.getMonth()] + '</h1><div class="today-intro">' + introduction + (projectRole?'<div class="today-legend"><i></i>красная точка — новое</div>':"") + "</div></div>"
      + '<div class="seg"><button data-tdreload="1">⟳ Обновить</button></div></div>'
      + (S.err ? '<div class="err">' + E(S.err) + "</div>" : "")
      + tabsHtml + (d.pos==="designer"&&S.tab===0?surveyForm(d.wellbeing):"") + daily + (projectRole ? body + quickHtml(d) : quickHtml(d) + body) + "</div>";
    const oldSurvey=S.el.querySelector(".wb-survey");
    S.el.innerHTML = html;
    const freshSurvey=S.el.querySelector(".wb-survey");
    if(freshSurvey&&oldSurvey&&oldSurvey.dataset.week===freshSurvey.dataset.week&&oldSurvey.dataset.author===freshSurvey.dataset.author)
      freshSurvey.replaceWith(oldSurvey);
    if (keep) { var ni = S.el.querySelector("[data-tdinput]"); if (ni) { ni.value = keep[0]; if (keep[1]) ni.focus(); preview(); } }
  }
  function preview() {
    var inp = S.el && S.el.querySelector("[data-tdinput]"), pv = S.el && S.el.querySelector("[data-tdpv]");
    if (!inp || !pv) return;
    var v = inp.value.trim();
    pv.textContent = v ? "→ " + previewText(parse(v)) : "";
  }

  /* ---------- окно «Актуализировать» (шаг 12): чем было касание и следующий контакт — обязательно, в журнал пишется «Касание».
     Общее для «Сегодня» и реестра КП (ds.js вызывает DSToday.touch). k — {id, number, customer, amount, status}.
     ask = {status, save(nc) → Promise, cancel()} — то же окно, но только дата: перевод КП в открытый статус без следующего контакта (доработка б) ---------- */
  var KINDS = ["Звонок", "Письмо", "Мессенджер", "Встреча"];
  function addWork(d, n) { var x = new Date(d); while (n > 0) { x = addD(x, 1); if (x.getDay() !== 0 && x.getDay() !== 6) n--; } return x; }
  T.touch = function (k, done, ask) {
    k = k || {};
    var saved = false;
    var t0 = today0(), st = { kind: "", when: "+3", date: "" };
    var opts = [["+3", addWork(t0, 3), "через 3 раб. дня"], ["1", addD(t0, 1), "завтра"], ["7", addD(t0, 7), "через неделю"]];
    var host = document.createElement("div"), bg = document.createElement("div"), md = document.createElement("div");
    host.className = "ds"; host.appendChild(bg); bg.appendChild(md);
    bg.className = "modal-bg"; bg.style.cssText = "align-items:center;justify-content:center;padding:12px;z-index:430";
    md.className = "modal tm td-tm";                  // само окно не пересоздаётся — иначе при каждом выборе заново играет анимация появления
    function nextIso() { if (st.when === "d") return st.date; var o = opts.filter(function (x) { return x[0] === st.when; })[0]; return o ? iso(o[1]) : ""; }
    function ready() { return ask ? !!nextIso() : !!(st.kind && nextIso()); }
    function paintM() {
      var note = (bg.querySelector("[data-tnote]") || {}).value || "";
      md.innerHTML = '<div class="m-head"><div class="row"><div style="flex:1;min-width:0"><h2 style="font-size:1.15rem">' + (ask ? "Следующий контакт по КП №" : "Касание по КП №") + E(k.number) + "</h2>"
        + '<small style="color:var(--muted)">' + [k.customer, k.amount ? money(k.amount) : "", k.status].filter(Boolean).map(E).join(" · ") + '</small></div><button class="x" data-tclose="1" title="Закрыть">✕</button></div></div><div class="tm-body">'
        + (ask ? '<p class="note" style="margin:4px 0 0">Статус «' + E(ask.status) + '» — открытый: у КП должна быть дата следующего контакта. Когда связаться с заказчиком?</p>'
          : '<label class="tm-l">Чем было касание *</label><div class="tm-chips">' + KINDS.map(function (x) { return '<button type="button" class="tmchip' + (st.kind === x ? " on" : "") + '" data-tkind="' + x + '">' + x + "</button>"; }).join("") + "</div>"
          + '<div class="fld" style="margin-top:12px"><label>Итог (необязательно)</label><textarea rows="2" data-tnote="1" maxlength="300" placeholder="Например: ждут согласования бюджета, перезвонить после 18-го">' + E(note) + "</textarea></div>")
        + '<label class="tm-l">Следующий контакт *</label><div class="tm-chips">' + opts.map(function (o) { return '<button type="button" class="tmchip' + (st.when === o[0] ? " on" : "") + '" data-twhen="' + o[0] + '">' + o[2] + " · " + WD[o[1].getDay()] + " " + dm(iso(o[1])) + "</button>"; }).join("")
        + '<button type="button" class="tmchip' + (st.when === "d" ? " on" : "") + '" data-twhen="d">другая дата…</button></div>'
        + (st.when === "d" ? '<div class="fld" style="margin-top:10px"><input type="date" data-tdate="1" min="' + iso(t0) + '" value="' + E(st.date) + '"></div>' : "")
        + (ask ? "</div>" : '<p class="note" style="margin:12px 0 0">В журнал КП запишется «Касание' + (st.kind ? ": " + E(st.kind.toLowerCase()) : "") + '». Заказчик отказался? <button type="button" class="td-link" data-trefuse="1">Отказ с причиной →</button></p></div>')
        + '<div class="tm-foot"><button type="button" class="btn ghost" data-tclose="1">Отмена</button><button type="button" class="btn primary" data-tsave="1"' + (ready() ? "" : ' disabled title="' + (ask ? "Выберите дату следующего контакта" : "Выберите, чем было касание, и дату следующего контакта") + '"') + ">" + (ask ? "Сохранить статус" : "Сохранить") + "</button></div>";
    }
    function close() { host.remove(); document.removeEventListener("keydown", esc, true); if (ask && !saved && typeof ask.cancel === "function") ask.cancel(); }
    function esc(e) { if (e.key === "Escape") { e.stopPropagation(); close(); } }
    bg.onclick = function (e) {
      if (e.target === bg || e.target.closest("[data-tclose]")) return close();
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.tkind) { st.kind = b.dataset.tkind; return paintM(); }
      if (b.dataset.twhen) { st.when = b.dataset.twhen; paintM(); var di = bg.querySelector("[data-tdate]"); if (di) di.focus(); return; }
      if (b.dataset.trefuse) { close(); location.hash = "#/commerce-kp/" + k.id; toast("КП №" + k.number + ": поставьте статус «Отказ» и укажите причину"); return; }
      if (b.dataset.tsave) {
        var nc = nextIso(), note = (bg.querySelector("[data-tnote]") || {}).value || "";
        if (!ready()) return;
        b.disabled = true;
        if (ask) {
          Promise.resolve(ask.save(nc)).then(function () { saved = true; close(); toast("Статус «" + ask.status + "», следующий контакт " + dm(nc)); if (typeof done === "function") done(nc); },
            function (er) { b.disabled = false; toast(String(er)); });
          return;
        }
        api("/kp/" + k.id + "/touch", { kind: st.kind, next_contact: nc, note: note.trim() }).then(function () {
          close(); toast("Касание записано, следующий контакт " + dm(nc));
          if (typeof done === "function") done(nc); else reload();
        }, function (er) { b.disabled = false; toast(String(er)); });
      }
    };
    bg.oninput = function (e) { if (e.target.dataset && e.target.dataset.tdate) { st.date = e.target.value; var sv = bg.querySelector("[data-tsave]"); if (sv) sv.disabled = !ready(); } };
    paintM();
    document.body.appendChild(host);
    document.addEventListener("keydown", esc, true);
  };
  function kpById(d, id) {
    var b = d.blocks || {}, all = [].concat(b.kp_silent || [], b.kp_promise || [], b.wait_pay || []);
    if (b.next_contact) all = all.concat(b.next_contact.late, b.next_contact.today, b.next_contact.none);
    return all.filter(function (k) { return String(k.id) === String(id) && k.type !== "order"; })[0] || { id: id };
  }

  /* ---------- действия ---------- */
  function busy(b, p) { if (b) b.disabled = true; return p.then(reload, function (e) { if (b) b.disabled = false; toast(String(e)); }); }
  document.addEventListener("click", function (e) {
    if (!S.el || !S.el.contains(e.target)) return;
    var t = e.target.closest("button"); if (!t) return;
    var d = t.dataset;
    if (d.tdlogin) { C.requireLogin().then(function () { T.mount(S.el); }); return; }
    if (d.tdtzview) {
      var item = S.d.blocks.tz_checks.find(x => x.id === Number(d.tdtzview));
      if (!item) return;
      var view = document.createElement("dialog");
      view.className = "tr-quote-dialog";
      view.innerHTML = '<h3>ТЗ · №' + E(item.number) + '</h3><p>' + E(item.object) + '</p><ul>' +
        item.tz_items.map(x => '<li>' + (x.done ? "✓ " : "□ ") + E(x.title) + '</li>').join("") +
        '</ul><form method="dialog"><button>Закрыть</button></form>';
      document.body.appendChild(view); view.onclose = () => view.remove(); view.showModal(); return;
    }
    if (d.tdtzremind) { busy(t, api("/today/orders/"+d.tdtzremind+"/check",{kind:"remind",done:true})); return; }
    if(d.tdpersonal){
      const lead=S.d.pos==="design";
      const authors=[lead?"сам":"сама",...new Set((S.d.assignable||[]).concat(S.d.question_contacts||[]).filter(u=>u.id!==C.me.id).map(u=>u.name))];
      todayDialog({role:S.d.pos,title:"Новая задача вне проектов",subtitle:"Появится в блоке «Задачи вне проектов»",
        fields:'<label>Что сделать *<textarea name="title" maxlength="200" required placeholder="Например: обновить шаблон спецификации"></textarea></label><div class="pair"><label>Срок<input type="date" name="day" value="'+E(S.d.date)+'"></label><label>Кто поставил<select name="requester">'+authors.map(n=>'<option>'+E(n)+'</option>').join("")+'</select></label></div>',
        submitLabel:"Добавить",onSubmit:async v=>{const day=v.day||S.d.date;const title=v.requester===authors[0]?v.title:v.title+" · от "+v.requester;
          await C.call("/reminders",{body:{title,d:day,tm:"09:00",before:0,fire_ts:fireTs(day,"09:00")/1000,rep:"",task_row:0,task_label:"",link:""}});await reload();}});return;
    }
    if(d.tdapprove){busy(t,api("/today/shifts/"+d.tdapprove,{decision:"approve"}));return;}
    if(d.tddeny){
      const r=S.d.shifts.find(x=>x.id===Number(d.tddeny));if(!r)return;
      todayDialog({role:"design",title:"Отказать в переносе · №"+r.number,subtitle:r.author+" просит до "+dm(r.requested)+" · "+r.reason,
        fields:'<label>Почему отказ *<textarea required name="note" maxlength="1000" placeholder="Например: договор нельзя сдвинуть, помогу с ВПВ завтра утром"></textarea></label><div class="hint">'+E(r.author)+' увидит отказ и ваше объяснение в «Вопросы от вас коллегам».</div>',
        submitLabel:"Отказать",onSubmit:async v=>{await api("/today/shifts/"+r.id,{decision:"deny",...v});await reload();}});return;
    }
    if(d.tdmove){
      const p=S.d.design_work.find(x=>x.id===Number(d.tdmove));if(!p)return;
      todayDialog({role:"design",title:"Перенести срок · №"+p.number,subtitle:[p.object,p.due_date&&"договор "+dm(p.due_date)].filter(Boolean).join(" · "),
        fields:'<div class="pair"><label>Новый срок *<input required name="due" type="date" min="'+E(S.d.date)+'"></label><label>Причина *<select required name="reason"><option value="">— выберите —</option>'+
          ["Заказчик не дал данные","Перегруз отдела","Ошибка или нехватка в ТЗ","Вставили срочную корректировку","Срочный проект без согласования","Болезнь, отпуск","Другое"].map(x=>'<option>'+x+'</option>').join("")+'</select></label></div>'+
          '<label><span>Комментарий</span><input name="comment" maxlength="300" placeholder="например: планировки обещали 02.12"></label><div class="hint">Если новый срок позже договора, операционный менеджер получит задачу предупредить заказчика.</div>',
        setup(form){form.elements.reason.onchange=()=>{const required=form.elements.reason.value==="Другое";form.elements.comment.required=required;form.elements.comment.previousElementSibling.textContent=required?"Комментарий *":"Комментарий";};},
        submitLabel:"Перенести",onSubmit:async v=>{await api("/today/orders/"+p.id+"/deadline",v);await reload();}});
      return;
    }
    if(d.tdgeneral){
      const users=S.d.question_contacts||[], projects=(S.d.blocks.tz_checks||[]).concat(S.d.blocks.my_projects||[],S.d.design_work||[],S.d.review||[]);
      todayColleagueDialog(S.d.pos,users,projects,async v=>{await api("/today/question",v);await reload();});
      return;
    }
    if(d.tdpause){
      const p=S.d.design_work.find(x=>x.id===Number(d.tdpause));if(!p)return;
      todayDialog({role:"design",title:"На паузу · №"+p.number,subtitle:[p.object,p.due_date&&"договор "+dm(p.due_date)].filter(Boolean).join(" · "),
        fields:'<label>Чего ждём *<input required maxlength="300" name="reason" placeholder="Например: поэтажные планы от заказчика"></label><label>Когда напомнить заказчику *<input required type="date" name="until"></label><div class="hint">Срок не горит, пока проект на паузе. Операционный менеджер получит задачу напомнить заказчику.</div>',
        submitLabel:"Поставить на паузу",onSubmit:async v=>{await api("/orders/"+p.id+"/pause",v);await reload();}});return;
    }
    if(d.tdsheet){
      const p=S.d.blocks.my_projects.find(x=>x.id===Number(d.tdsheet));if(!p?.fix?.rid)return;
      const entries=p.fix.sheet;
      todayDialog({role:"designer",title:"Ведомость замечаний · №"+p.number,subtitle:p.object+" · замечаний: "+entries.length,
        fields:entries.map((x,i)=>'<div class="td-sheet-row"><input type="checkbox" aria-label="Исправлено: '+E(x.text)+'" name="done'+i+'" '+(x.done?"checked":"")+'><span>'+(i+1)+'. '+E(x.text)+'</span><select name="cause'+i+'" aria-label="Причина замечания '+(i+1)+'"><option value="">причина…</option>'+
          ["Ошибка проектирования","Толкование нормы","Пожелание заказчика","Шаблон, копирование","Неполные вводные"].map(k=>'<option'+(k===x.cause?' selected':'')+'>'+k+'</option>').join("")+'</select></div>').join("")+
          '<div class="hint">Отметьте исправленное и выберите причину у каждого замечания.</div>',
        setup(form){entries.forEach((_,i)=>{const box=form.elements["done"+i],cause=form.elements["cause"+i];box.onchange=()=>{cause.required=box.checked;};box.onchange();});},
        submitLabel:"Сохранить ведомость",onSubmit:async v=>{await api("/today/orders/"+p.id+"/sheet/"+p.fix.rid,{entries:entries.map((x,i)=>({text:x.text,done:!!v["done"+i],cause:v["cause"+i]}))});await reload();}});return;
    }
    if(d.tdstart){busy(t,api("/orders/"+Number(d.tdstart)+"/start",{rid:0}));return;}
    if(d.tdanswer || d.tdlater){
      const later=!!d.tdlater, id=Number(d.tdanswer||d.tdlater);
      const q=(S.d.tasks||[]).concat(S.d.hot||[]).find(x=>x.id===id&&x.kind==="today_question");
      if(q)todayQuestionDialog(S.d.pos,q,later,async v=>{await api("/tasks/"+id+(later?"/reply-promise":"/reply"),v);await reload();});
      return;
    }
    if (d.tdshiftrequest) {
      const p=S.d.blocks.my_projects.find(x=>x.id===Number(d.tdshiftrequest));
      const leads=S.d.question_contacts.filter(u=>u.position==="design");
      if(!p||!leads.length)return;
      const recipient=leads.length>1 ? '<label>Руководитель *<select required name="recipient"><option value="">— выберите —</option>'+
        leads.map(u=>'<option value="'+u.id+'">'+E(u.name)+'</option>').join("")+'</select></label>' : "";
      todayDialog({role:"designer",title:"Попросить перенос · №"+p.number,subtitle:[p.object,p.plan_end&&"план "+dm(p.plan_end),p.due_date&&"договор "+dm(p.due_date)].filter(Boolean).join(" · "),
        fields:recipient+'<div class="pair"><label>Новый срок *<input name="due" type="date" required min="'+E(S.d.date)+'"></label><label>Причина *<select required name="reason"><option value="">— выберите —</option>'+
          ["Заказчик не дал данные","Не хватает данных в ТЗ","Сложнее, чем думала","Вставили срочную корректировку","Болезнь, отгул","Другое"].map(r=>'<option>'+r+'</option>').join("")+
          '</select></label></div><label>Комментарий<input name="comment" maxlength="250" placeholder="Например: ВПВ сложнее, нужен ещё день"></label><div class="hint">Выбранный руководитель получит просьбу и примет решение.</div>',
        submitLabel:"Отправить просьбу",onSubmit:async v=>{await api("/today/question",{to:Number(v.recipient||leads[0].id),oid:p.id,topic:"Перенос срока",shift:{due:v.due,reason:v.reason},text:["Прошу перенести срок до "+v.due,v.reason,v.comment].filter(Boolean).join(". ")});await reload();}});return;
    }
    if (d.tdask) {
      var contacts = S.d.question_contacts || [];
      var projects = [...(S.d.blocks.my_projects || []), ...(S.d.blocks.tz_checks || []), ...(S.d.review || [])];
      var options = [...new Map(projects.map(x=>[x.id,x])).values()].map(x=>'<option value="'+x.id+'">№'+E(x.number)+' '+E(x.object)+'</option>').join("");
      var recipient=contacts.find(u=>u.id===Number(d.tdask));
      if(!recipient)return;
      var pol=recipient.position==="ops", toName=recipient.name;
      var context=projects.find(x=>x.id===Number(d.project));
      todayDialog({role:S.d.pos,title:"Вопрос · "+toName+(context?" · №"+context.number:""),subtitle:context?context.object:"Общий вопрос",
        fields:(context?"":'<label>По какому проекту<select name="oid"><option value="0">— не по проекту —</option>'+options+'</select></label>')+
          (pol?'<label>Тема *<select name="topic" required><option value="">— выберите —</option>'+["ТЗ и исходные данные","Замечания заказчика","Уточнить у заказчика","Сроки заказчика","Другое"].map(x=>'<option>'+x+'</option>').join("")+'</select></label>':"")+
          '<label>Вопрос *<textarea name="text" required maxlength="500" placeholder="'+(pol?'Например: в ТЗ нет высоты потолков на 2 этаже, можно уточнить у заказчика?':'Например: какой тип оповещателей ставить на 2 этаже?')+'"></textarea></label>'+
          '<div class="hint">'+(pol?"Операционному менеджеру — вопросы по ТЗ и заказчику.":"Руководителю проектного отдела — решения, сроки и проверка.")+' Вопрос придёт задачей в «Сегодня», норма ответа до 2 часов.</div>',
        submitLabel:"Отправить вопрос",onSubmit:async v=>{await api("/today/question",{...v,to:Number(d.tdask),oid:context?context.id:Number(v.oid)});await reload();}});
      return;
    }
    if (d.tdtzcheck && t.getAttribute("aria-pressed") !== "true") {
      var project = S.d.blocks.tz_checks.find(x => x.id === Number(d.tdtzcheck));
      if (!project) return;
      const designer=S.d.pos==="designer";
      const goodHint="Руководитель увидит, что ТЗ проверено. Проект перейдёт в «Начать работу» — в день старта берёте его в работу сами.";
      const badHint="После сохранения номер заказа и ваш текст появятся у операционного менеджера в «Вопросы вам от коллег»."+(designer?" Когда данные придут, проверьте ещё раз.":"");
      const details=[project.object,project.systems];
      if(designer){if(project.start)details.push("старт "+dm(project.start));if(project.due_date)details.push("договор "+dm(project.due_date));}
      todayDialog({role:S.d.pos,title:"Проверка ТЗ · №"+project.number,subtitle:details.filter(Boolean).join(" · "),
        fields:'<fieldset class="td-choice"><legend>'+(designer?"ТЗ полное, всего хватает для работы?":"ТЗ полное?")+' *</legend><div class="pair"><label><input type="radio" name="complete" required value="yes">Да, всё есть</label><label><input type="radio" name="complete" value="no">Нет, не хватает</label></div></fieldset>'+
          '<label><span data-find-label></span><textarea name="findings" maxlength="1000"></textarea></label><div class="hint"></div>',
        submitLabel:"Сохранить проверку",setup:form=>{
          function update(){const missing=form.elements.complete.value==="no";form.elements.findings.required=missing;
            form.querySelector("[data-find-label]").textContent=(designer?"Что нашли при проверке":"Что нашёл при проверке")+(missing?" *":"");
            form.elements.findings.placeholder=missing?"Например: нет поэтажных планов 2 этажа"+(designer?", не указана высота потолков":""):"Например: замечаний нет";
            const hint=form.querySelector(".hint");hint.textContent=missing?badHint:goodHint;hint.hidden=!missing&&!designer;}
          form.onchange=update;update();},
        onSubmit:async v=>{var yes=v.complete==="yes";await api("/today/orders/"+project.id+"/check",{kind:"tz",done:yes,incomplete:!yes,findings:v.findings});await reload();}});
      return;
    }
    if (d.tdsection || d.tdtzcheck) {
      var done = t.getAttribute("aria-pressed") !== "true";
      var oid = d.tdsection || d.tdtzcheck;
      if (+d.round) busy(t, api("/orders/" + oid + "/rounds/" + d.round + "/edit", {done: done}));
      else busy(t, api("/today/orders/" + oid + "/check", {kind: d.tdtzcheck ? "tz" : "main", section: d.section || "", done: done}));
      return;
    }
    if (d.tdmark) { busy(t, api("/today/daily-mark", { kind: d.tdmark, day: S.d.date, done: d.done === "1" })); return; }
    if (d.tdreload) { reload(); return; }
    if (d.tdmore) { S.more[d.tdmore] = true; paint(); return; }
    if (d.tdfold) { var p = t.closest(".td-p"), sh = !p.classList.contains("shut"); p.classList.toggle("shut", sh); S.open[d.tdfold] = !sh; return; }
    if (d.tdtab) { S.tab = +d.tdtab; paint(); try { window.scrollTo(0, 0); } catch (er) {} return; }
    if (d.tddm) { t.disabled = true; api("/dm", { user_id: +d.tddm }).then(function (r) { location.hash = "#/team?room=" + encodeURIComponent(r.id); }, function (er) { t.disabled = false; toast(String(er)); }); return; }
    if (d.tdopts) { S.opts = !S.opts; paint(); return; }
    if (d.tdadd) { add(); return; }
    if (d.tdq) { S.q[d.tdq] = d.v; if (d.tdq === "due") S.q.date = ""; paint(); return; }
    if (d.tdfull) { var v = (S.el.querySelector("[data-tdinput]") || {}).value || ""; DS.newTask({ title: v }); return; }
    if (d.tdorder) { location.hash = "#/task/" + d.tdorder; return; }
    if (d.tdchat) { location.hash = "#/chat?t=" + encodeURIComponent(d.tdchat); return; }
    if (d.tdhash) { location.hash = d.tdhash; return; }
    if (d.tdack) { busy(t, api("/tasks/" + d.tdack + "/ack", {}).then(function () { toast("Получение подтверждено"); })); return; }
    if (d.tddone) { busy(t, api("/tasks/" + d.tddone + "/done", {}).then(function () { toast("Готово"); })); return; }
    if (d.tdrem) { busy(t, C.call("/reminders/" + d.tdrem + "/done", { body: { done: true } }).then(function () { toast("Готово"); })); return; }
    if (d.tdsnooze) { busy(t, C.call("/reminders/" + d.tdsnooze + "/snooze", { body: { minutes: 60 } }).then(function () { toast("Напомню через час"); })); return; }
    if (d.tdremind) { t.disabled = true; api("/orders/" + d.tdremind + "/remind", { kind: d.kind }).then(function (x) { toast("Напомнили: " + (x.to || []).join(", ")); t.textContent = "✓ Напомнили"; }, function (er) { t.disabled = false; toast(String(er)); }); return; }
    if (d.tdlead) { busy(t, api("/tasks/" + d.tdlead + "/lead", { action: d.act }).then(function (r) { toast(d.act === "next" ? "Передано: " + (r.next || "дальше") : "Закрыто"); })); return; }
    if(d.tdstage && S.d.pos==="design" && d.to==="В проектировании"){
      const project=(S.d.review||[]).find(o=>o.id===Number(d.tdstage));
      if(project){
        todayDialog({role:"design",title:"Вернуть на доработку · №"+project.number,subtitle:(project.executor||"Исполнитель")+" получит задачу с вашим списком",
          fields:'<label>Что исправить *<textarea name="fix_remarks" required maxlength="1000" placeholder="1. Лист 3: добавить извещатели в коридоре&#10;2. Спецификация: проверить количество кабеля"></textarea></label><label>Новый срок<input type="date" name="rework_due" min="'+E(S.d.date)+'"></label>',
          submitLabel:"Вернуть на доработку",onSubmit:async v=>{await api("/orders/"+project.id+"/stage",{stage:d.to,...v});await reload();}});return;
      }
    }
    if (d.tdstage && d.to === "На согласовании" && S.d.pos === "design" && !window.confirm("Подтвердите проверку: все исходные данные проекта есть на сервере, файлы DWG и PDF открываются и соответствуют ТЗ. Передать на согласование?")) return;
    if (d.tdstage) { busy(t, api("/orders/" + d.tdstage + "/stage", { stage: d.to }).then(function () { toast("Переведено: " + d.to); })); return; }
    if (d.tdact) { var ab = {}; ab[d.f] = true; busy(t, api("/orders/" + d.tdact + "/act", ab).then(function () { toast(d.f === "sent" ? "Акт отмечен отправленным" : "Акт отмечен подписанным"); })); return; }
    if (d.tdtouch) { T.touch(kpById(S.d || {}, d.tdtouch)); return; }
    if (d.tdedit) { S.edit[d.tdedit] = !S.edit[d.tdedit]; paint(); return; }
    if (d.tdnosend) { busy(t, api("/outbox/" + d.tdnosend, { action: "dismissed" }).then(function () { toast("Не отправляем"); })); return; }
    if (d.tdsend) {
      var n = (S.d.outbox || []).filter(function (x) { return String(x.id) === d.tdsend; })[0] || {};
      var ta = S.el.querySelector('[data-tdtext="' + d.tdsend + '"]'), txt = (ta ? ta.value : n.text || "").trim();
      if (!txt) return toast("Текст пустой");
      busy(t, C.call("/../threads/" + encodeURIComponent(d.tid) + "/send", { body: { text: txt } }).then(function () { return api("/outbox/" + d.tdsend, { action: "sent" }); })
        .then(function () { delete S.edit[d.tdsend]; toast("Отправлено заказчику"); }));
    }
  });
  document.addEventListener("change", function (e) {
    if (!S.el || !S.el.contains(e.target)) return;
    var t = e.target, d = t.dataset || {};
    if (d.tdassign && t.value) { t.disabled = true; api("/orders/" + d.tdassign + "/assign", { executor_id: +t.value }).then(function () { toast("Исполнитель назначен"); return reload(); }, function (er) { t.disabled = false; toast(String(er)); }); }
    if (d.tdqdate) { S.q.date = t.value; S.q.due = t.value ? "date" : "today"; paint(); }
    if (d.tdqtm) { S.q.tm = t.value; preview(); }
    if (d.tdqwho) { S.q.who = +t.value; if (S.q.who) S.q.rep = ""; paint(); }
  });
  document.addEventListener("input", function (e) { if (S.el && e.target.dataset && e.target.dataset.tdinput) preview(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Enter" && S.el && e.target.dataset && e.target.dataset.tdinput) { e.preventDefault(); add(); } });

  /* обновлять раз в две минуты, пока экран открыт и вкладка видна; после выхода — забыть данные */
  setInterval(function () { if (S.rop) { if (visible() && !document.hidden && C && C.loggedIn()) window.DSTodayRop.mount(S.el); return; } if (visible() && !document.hidden && C && C.loggedIn() && !S.loading && !(document.activeElement && S.el.contains(document.activeElement))) reload(); }, 120000);
  if (C && C.on) C.on("sync", refreshOutgoingReplies);
  if (C && C.on) C.on("logout", function () { S.d = null; S.edit = {}; S.at = 0; S.uid = null; S.rop = false; });
  /* вход (/me) мог завершиться, пока грузились скрипты, — тогда ds.js не услышал «login»/«ready»: меню и экран — заново */
  if (C && C.me && !window.DS_READY && typeof window.globalRouter === "function") { window.DS_READY = true; window.globalRouter(); }
  else if (typeof window.sectionForHash === "function" && window.sectionForHash(location.hash) === "today") T.mount(document.getElementById("today-app"));
})();
