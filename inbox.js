/* Личный центр уведомлений. Начальная синхронизация задаёт границу, старые записи не озвучиваем. */
(function (C) {
  "use strict";
  if (!C) return;
  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, x => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[x]));
  const icon = name => window.icon ? window.icon(name) : "";
  const types = {
    urgent:["Срочная задача","flame",2], urgentMsg:["Срочное сообщение","zap",2],
    call:["Пропущенный звонок","phone",2], question:["Вопрос по задаче","chat",2],
    reminder:["Личное напоминание","clock",2], dm:["Личное сообщение","chat",2],
    mention:["Упоминание через @","team",2], client:["Сообщение заказчика","mail",2],
    task:["Новое поручение","tasks",2], due:["Скоро срок","cal",1],
    overdue:["Просрочка","alert",1], stage:["Смена стадии проекта","flow",0],
    general:["Общий чат","team",0], digest:["Утренняя сводка","sun",0],
    confirm:["Подтверждение выполнения","check",0]
  };
  const names = {important:"Только важные",all:"Все уведомления",custom:"Индивидуальная настройка",silent:"Без звука"};
  const hints = {
    important:"Личные и срочные события с баннером. Сроки остаются в списке.",
    all:"Добавить общие чаты, сводки, смену стадии и подтверждения.",
    custom:"Выбрать способ оповещения для каждого события.",
    silent:"Важные события с баннерами без звука в CRM и push."
  };
  const mode = () => (C.prefs && C.prefs.inbox || {}).mode || "important";
  const silent = () => mode() === "silent" || !!(window.DSSound && !DSSound.get().on);
  const managed = () => C.sync && C.sync.notif_last != null;
  const level = key => {
    const m = mode(), base = (types[key] || [null,null,2])[2];
    return m === "custom" ? C.prefs.inbox.levels[key] : m === "all" ? base || 2 : base;
  };
  const current = () => C.loggedIn() && C.me.id;
  const app = window.DSDesktop;
  let owner = null, last = null, count = null, pending = false, generation = 0, pageNo = 0;
  let view = "new", entries = [], more = false, through = 0, linked = false, popup, options;
  // Один сигнал на пару push + опрос. В окно передаём только отпечаток, без текста и ссылки.
  function soundKey(item) {
    const s = [String(item.title || "").replace(/^🔥 /,""),item.body,item.url].join("\n");
    let h = 0;
    for (let i=0; i<s.length; i++) h = (Math.imul(h,31)+s.charCodeAt(i)) | 0;
    return h;
  }
  let sounds = [];
  function paired(key, source) {
    if (app || key == null) return false;
    const now = Date.now();
    sounds = sounds.filter(x=>now-x.ts < 60000);
    const i = sounds.findIndex(x=>x.key===key && x.source!==source);
    if (i>=0) { sounds.splice(i,1); return true; }
    sounds.push({key, source, ts:now});
    if (sounds.length>60) sounds.shift();
    return false;
  }
  function pushSound(key) {
    if (current() && !paired(key,"push") && !silent() && window.DSSound) DSSound.play();
  }
  function reset() {
    sounds = [];
    generation++; pageNo++; last = count = owner = null; pending = linked = false;
    entries = []; view = "new"; through = 0; more = false;
    [popup, options, $("dsAlerts"), $("xBanners")].forEach(el => { if (el) el.remove(); });
    popup = options = null;
    document.querySelectorAll("[data-notif]").forEach(el => el.remove());
  }
  function mount() {
    if (!current()) { reset(); return; }
    const brand = document.querySelector(".side .sbrand");
    if (!brand) return;
    if (owner && owner !== current()) reset();
    owner = current();
    ["dsBell","dsBellMobile"].forEach((id,i) => {
      let b = $(id);
      if (!b) {
        b = document.createElement("button");
        b.id = id; b.type = "button"; b.className = i ? "ni-mobile" : "sbell";
        b.setAttribute("data-notif","1");
        b.setAttribute("aria-controls","niPanel");
        b.title = "Уведомления"; b.innerHTML = icon("bell");
        b.onclick = e => { e.stopPropagation(); toggle(); };
        (i ? document.body : brand).appendChild(b);
      }
    });
    badges();
  }
  function badges() {
    const n = (C.sync || {}).notif_unread || 0;
    document.querySelectorAll("button[data-notif]").forEach(b => {
      const o = b.querySelector(".nav-badge");
      if (o) o.remove();
      b.setAttribute("aria-expanded",String(!!popup));
      b.setAttribute("aria-label","Уведомления, новых " + n);
      if (n) b.insertAdjacentHTML("beforeend",'<span class="nav-badge">'+(n > 999 ? "999+" : +n)+'</span>');
    });
  }
  function close() {
    pageNo++;
    if (popup) popup.remove();
    popup = null; entries = []; badges();
  }
  function toggle() {
    if (popup) { close(); return; }
    if (!current()) return;
    popup = document.createElement("section");
    popup.id = "niPanel"; popup.className = "ni"; popup.setAttribute("aria-label","Уведомления");
    popup.innerHTML = '<header><h2>Уведомления</h2><button class="ni-icon" data-ni="settings" title="Настройки" aria-label="Настройки">'+icon("wrench")+'</button><button class="ni-icon" data-ni="close" aria-label="Закрыть">×</button></header>'+
      '<div class="ni-tabs"><button data-ni="new">Новые</button><button data-ni="history">История</button><button data-ni="all">Прочитать все</button></div>'+
      '<div class="ni-body" tabindex="0"></div><div class="ni-msg" role="status"></div><button class="ni-foot" data-ni="settings">'+icon("bell")+'<b></b><span>Настроить</span>'+icon("arrow")+'</button>';
    popup.onclick = e => {
      const b = e.target.closest("button[data-ni]"); if (!b) return;
      const a = b.dataset.ni;
      if (a === "close") close();
      else if (a === "settings") configure();
      else if (a === "all") read({through},null);
      else if (a === "more") load(true);
      else if (a === "new" || a === "history") { view = a; load(); }
      else if (+b.dataset.id) {
        const it = entries.find(x => x.id === +b.dataset.id);
        if (!it) return;
        if (it.is_read) navigate(it);
        else read({id:it.id},a === "open" ? it : null);
      }
    };
    document.body.appendChild(popup);
    view = "new"; badges(); load(); popup.querySelector('[data-ni="close"]').focus({preventScroll:true});
  }
  function navigate(it) {
    close();
    const hash = String(it.url || "").match(/#\/.*$/);
    if (hash) {
      if (location.hash === hash[0]) focusQuestion();
      else location.hash = hash[0];
    }
  }
  // У ОМ рабочий день открыт во вложенной странице. Дожидаемся загрузки строки.
  let questionTimer;
  function focusQuestion() {
    clearInterval(questionTimer);
    const match = location.hash.match(/^#\/today\?question=(\d+)$/);
    if (!match || !current()) return;
    const id = match[1], gen = generation;
    let attempts = 0;
    questionTimer = setInterval(() => {
      if (++attempts > 40 || gen !== generation || location.hash !== match[0]) {
        clearInterval(questionTimer); return;
      }
      const doc = document.querySelector("iframe[data-ops-day]")?.contentDocument || document;
      const btn = doc.querySelector('[data-qreply="'+id+'"],[data-tdanswer="'+id+'"],[data-trreply="'+id+'"]');
      if (!btn) return;
      clearInterval(questionTimer);
      btn.scrollIntoView({block:"center"}); btn.focus({preventScroll:true});
      (btn.closest(".dq,tr") || btn).animate?.([{backgroundColor:"#ffdc91"},{backgroundColor:"transparent"}],1800);
    },250);
  }
  window.addEventListener("hashchange",focusQuestion);
  function notice(it) {
    const event = it.event || it.kind, meta = types[event] || ["Проверка связи","bell",2];
    const dt = new Date(it.ts*1000), now = new Date();
    const date = dt.toDateString() === now.toDateString() ? "" : dt.toLocaleDateString("ru-RU",{day:"2-digit",month:"2-digit"}) + " ";
    const stamp = date + dt.toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"});
    const countLabel = it.repeats > 1 ? ' ×'+it.repeats : "";
    return '<div class="ni-row" data-event="'+esc(event)+'"><button class="ni-open" data-ni="open" data-id="'+it.id+'"><span class="ni-tile">'+icon(meta[1])+'</span><span class="ni-copy"><strong>'+esc(it.title)+countLabel+'</strong><span>'+esc(it.body)+'</span><small>'+meta[0]+'</small></span></button>'+
      '<div class="ni-time"><time>'+stamp+'</time>'+(it.is_read ? '' : '<button data-ni="read" data-id="'+it.id+'" aria-label="Отметить прочитанным" title="Отметить прочитанным">'+icon("check")+'</button>')+'</div></div>';
  }
  function paint() {
    if (!popup) return;
    popup.querySelectorAll(".ni-tabs button").forEach(b => b.classList.toggle("active",b.dataset.ni === view));
    popup.querySelector('[data-ni="new"]').textContent = "Новые " + ((C.sync || {}).notif_unread || "");
    popup.querySelector('[data-ni="all"]').hidden = view === "history" || !entries.length;
    popup.querySelector(".ni-foot b").textContent = names[mode()];
    popup.querySelector(".ni-body").innerHTML = entries.length ? entries.map(notice).join("")+
      (more?'<button class="ni-more" data-ni="more">Показать ещё</button>':'') :
      '<div class="ni-empty">'+icon("check")+(view === "new" ? "Новых уведомлений нет" : "История пока пуста")+'</div>';
  }
  async function load(append=false, keep=false) {
    if (!popup) return;
    const token = ++pageNo, gen = generation;
    const box = popup.querySelector(".ni-body"), top = box.scrollTop;
    const before = append && entries.length ? entries[entries.length-1].id : 0;
    popup.querySelector(".ni-msg").textContent = "";
    if (!append && !keep) {
      entries = []; paint(); box.innerHTML = '<div class="ni-empty">Загрузка…</div>';
    }
    try {
      const r = await C.call("/notifications?view="+view+"&before="+before);
      if (!popup || token !== pageNo || gen !== generation) return;
      const items = (r.items || []).filter(it => !!it.is_read === (view === "history"));
      entries = append ? entries.concat(items) : items;
      more = !!r.more;
      if (view === "new" && !append) through = entries.length ? entries[0].id : 0;
      if (C.sync) C.sync.notif_unread = r.unread;
      badges(); paint(); box.scrollTop = append || keep ? top : 0;
    } catch (e) {
      if (popup && token === pageNo) {
        if (!append) box.textContent = "";
        popup.querySelector(".ni-msg").textContent = "Список не загружен. "+String(e);
      }
    }
  }
  async function read(payload, target) {
    const gen = generation;
    try {
      await C.call("/notifications/read",{body:payload});
      if (generation !== gen || !current()) return;
      if (target) navigate(target);
      else if (popup) load(false,true);
      C.refresh();
    } catch (e) {
      if (popup) popup.querySelector(".ni-msg").textContent = String(e);
      else if (target && generation === gen && current()) navigate(target);
    }
  }
  function show(it) {
    const away = document.hidden || !document.hasFocus();
    const quiet = silent() || paired(soundKey(it),"sync");
    if (app && app.notificationVersion >= 2 && away) app.notify(it.title,it.body,it.url,true);
    if (it.event === "urgentMsg" || (it.event === "reminder" && it.url === "./index.html#/my")) {
      // Для срочных и напоминаний остаются собственные кнопки подтверждения и переноса.
      if (!quiet && window.DSSound) DSSound.play();
      return;
    }
    window.DSAlert.show(it.title,it.body,it.url,!!it.urgent,()=>read({id:it.id},it),quiet);
  }
  function sync(s) {
    if (!current()) return;
    if (owner !== current()) { reset(); mount(); }
    const prior = last;
    if (s.inbox && C.prefs) C.prefs.inbox = s.inbox;
    const changed = count !== s.notif_unread || prior !== s.notif_last;
    count = s.notif_unread; badges();
    if (popup && changed) load(false,true);
    if (s.notif_last == null) return;
    // Отказ запроса не продвигает курсор. Следующая синхронизация повторит чтение.
    if (last == null || s.notif_last < last) { last = s.notif_last; return; }
    if (pending || s.notif_last === last) return;
    pending = true;
    const gen = generation;
    C.call("/notifications?view=new&after="+last).then(r => {
      if (gen !== generation || current() !== owner) return;
      const fresh = r.items.filter(it => it.id > prior && it.id <= s.notif_last && !it.is_read &&
        it.event !== "test" && it.level === 2);
      last = s.notif_last;
      fresh.slice(0,3).reverse().forEach(show);
    }).catch(()=>{}).finally(()=>{if (gen===generation) pending=false;});
  }
  document.addEventListener("click",e=>{
    if (popup && !e.composedPath().includes(popup) && !e.target.closest("[data-notif]")) close();
  });
  document.addEventListener("keydown",e=>{
    if (popup && e.key === "Escape") { close(); const b = innerWidth<=900?$("dsBellMobile"):$("dsBell"); if(b)b.focus(); }
  });
  function configure() {
    if (!current()) return;
    if (!C.prefs || !C.prefs.inbox) {
      if (popup) popup.querySelector(".ni-msg").textContent = "Для настройки требуется обновить мост.";
      return;
    }
    const gen = generation;
    close();
    if (options) options.remove();
    const d = options = document.createElement("dialog");
    d.id = "niOptions"; d.className = "ni"; d.setAttribute("aria-label","Настройки уведомлений");
    const levels = C.prefs.inbox.levels;
    d.innerHTML = '<header><h2>Настройки уведомлений</h2><button class="ni-icon" data-cancel aria-label="Закрыть">×</button></header>'+
      '<form><div class="ni-settings">'+Object.keys(names).map(k=>
        '<label class="ni-choice"><input type="radio" name="mode" value="'+k+'" '+(mode()===k?'checked':'')+'><span><b>'+names[k]+'</b><small>'+hints[k]+'</small></span></label>').join("")+
      '<div class="ni-custom">'+Object.keys(types).map(k=>'<label>'+types[k][0]+'<select name="'+k+'">'+
        ["Скрыть","В список","С баннером"].map((x,i)=>'<option value="'+i+'" '+(levels[k]===i?'selected':'')+'>'+x+'</option>').join("")+'</select></label>').join("")+'</div>'+
      '<p>Каналы доставки, звук и тихие часы настраиваются в личном кабинете. Тест проверит устройство, с которого вы его запустили.</p>'+
      '<button class="ni-account" type="button">Личный кабинет и проверка '+icon("arrow")+'</button><div class="ni-msg" role="status"></div></div>'+
      '<footer><button type="button" class="x-btn ghost" data-cancel>Отмена</button><button type="submit" class="x-btn primary">Сохранить</button></footer></form>';
    document.body.appendChild(d);
    const form = d.querySelector("form");
    const choices = () => { d.querySelector(".ni-custom").hidden = form.elements.mode.value !== "custom"; };
    form.onchange = choices; choices();
    d.querySelectorAll("[data-cancel]").forEach(b=>b.onclick=()=>d.close());
    d.onclose=()=>{ d.remove(); if (options===d) options=null; };
    d.querySelector(".ni-account").onclick=()=>{
      d.close();
      if (location.hash === "#/me?notifications" && window.MPBT) MPBT.render("me");
      else location.hash="#/me?notifications";
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      const save = form.querySelector('[type="submit"]');
      const inbox={mode:form.elements.mode.value,levels:{}};
      Object.keys(types).forEach(k=>{inbox.levels[k]=Number(form.elements[k].value);});
      save.disabled=true;
      try {
        const p=await C.call("/me/prefs",{body:{inbox}});
        if (gen!==generation) return;
        C.prefs=p;
        d.close();
        if (window.MPBT && location.hash.startsWith("#/me")) MPBT.render("me");
        await C.refresh();
        if(gen===generation && !popup) toggle();
      } catch(error) {
        save.disabled=false;
        d.querySelector(".ni-msg").textContent=String(error);
      }
    };
    d.showModal();
  }
  async function subscription() {
    if (app || !C.pushSupported() || Notification.permission !== "granted") return null;
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return null;
    const sub = await reg.pushManager.getSubscription();
    if (sub && reg.active && !reg.active.scriptURL.endsWith("sw.js?v=20261218n2")) {
      navigator.serviceWorker.register("sw.js?v=20261218n2").catch(()=>{});
    }
    if (!sub || (sub.expirationTime && sub.expirationTime <= Date.now())) return null;
    return sub;
  }
  function cacheLink(ok) {
    linked=ok;
    try {
      if (ok) localStorage.setItem("ds_push_user",String(current()));
      else localStorage.removeItem("ds_push_user");
    } catch (e) {}
  }
  async function probe() {
    const gen=generation;
    try {
      const sub=await subscription();
      if (generation!==gen || !current()) return false;
      const ok=sub && (await C.call("/me/test-device",{body:{probe:true,endpoint:sub.endpoint}})).linked;
      if (generation===gen && current()) cacheLink(!!ok);
      return !!ok;
    } catch { return false; }
  }
  function account(body, repaint) {
    const gen = generation, test = $("meTest"), out = $("meTestOut"), btn = $("mePush");
    const status = btn.closest(".x-chc").querySelector("small");
    const pill = document.querySelector("#me-app .pf-pills span:last-child");
    const isHere = () => gen===generation && test.isConnected && current();
    body.insertAdjacentHTML("afterbegin",'<button class="ni ni-account ni-prefs">'+icon("bell")+'<strong>'+names[mode()]+'</strong><span>Настроить уведомления</span>'+icon("arrow")+'</button>');
    body.querySelector(".ni-prefs").onclick=configure;
    const explanation=body.querySelector(".x-panel.pad #meTest")?.previousElementSibling;
    if (explanation) explanation.textContent="Проверить сигнал на этом устройстве. Тест не рассылается в мессенджеры.";
    const updateDevice=(ok)=>{
      if (!isHere()) return;
      if (app) {
        status.textContent=app.testNotification?"Программа Windows · системные баннеры":"Для проверки установите версию 1.6.0";
        btn.hidden=true;
        if(pill) pill.textContent="Программа Windows";
        return;
      }
      status.textContent=ok?"Подключено на этом устройстве":C.pushWhy() ||
        (Notification.permission==="denied"?"Разрешите уведомления в настройках сайта":"Не подключено на этом устройстве");
      if(pill) pill.textContent=ok?"Push подключён":"Push выключен";
      btn.textContent=ok?"Отключить":"Включить";
      btn.className="x-btn "+(ok?"ghost":"primary");
      btn.disabled=false;
      btn.onclick=async()=>{
        btn.disabled=true;
        try {
          if(ok) await C.disablePush(); else await C.enablePush();
          if(isHere()) repaint();
        } catch(e) {out.textContent=String(e);btn.disabled=false;}
      };
    };
    btn.disabled=true;
    status.textContent="Проверяем подписку…";
    if(app) updateDevice(false); else probe().then(updateDevice);
    let received=false;
    const ack=e=>{
      if(e.data && e.data.type==="ds-push-test" && isHere()){
        received=true;out.textContent="Тест получен этим браузером. Если баннер не виден, проверьте уведомления системы и режим «Не беспокоить».";
      }
    };
    test.onclick=async()=>{
      test.disabled=true;received=false;out.textContent="Проверяем устройство…";
      if(!silent() && window.DSSound) DSSound.play();
      try {
        const sub=await subscription();
        if(!isHere()) return;
        if(sub)navigator.serviceWorker.addEventListener("message",ack);
        const r=await C.call("/me/test-device",{body:{endpoint:sub?sub.endpoint:""}});
        if(!isHere()) return;
        C.refresh();
        // Запуск из личного кабинета показывает местный баннер даже при активном окне.
        DSAlert.show("Проверка связи","Уведомления в CRM работают.","#/me",false,null,true);
        if(app) {
          const result=app.testNotification?await app.testNotification():"old";
          out.textContent=({shown:"Windows приняла уведомление. Если баннер не виден, проверьте «Не беспокоить».",old:"Для теста системного баннера установите версию 1.6.0.",failed:"Windows не показала баннер. Проверьте разрешения программы.",unsupported:"Системные уведомления недоступны."})[result] || "Windows не подтвердила показ. Проверьте центр уведомлений.";
        } else if(!received) {
          const ok=r.linked && r.accepted;
          cacheLink(!!ok);updateDevice(!!ok);
          out.textContent="В CRM доставлено. "+(!sub?(C.pushWhy() || (Notification.permission==="denied"?"Сайт заблокирован в настройках уведомлений браузера.":"Включите push на этом устройстве.")):
            !r.linked?"Подписка отсутствует на сервере. Включите push заново.":
            !ok?"Служба push не приняла отправку. Подключите устройство заново.":"Служба push приняла тест. Ожидаем подтверждения браузера.");
          if(ok)setTimeout(()=>{if(isHere()&&!received)out.textContent="В CRM доставлено. Служба push приняла тест, браузер получение не подтвердил.";},12000);
        }
        if(silent())out.textContent+=" Звук выключен.";
      } catch(e) { out.textContent="Ошибка проверки. "+String(e); }
      finally {
        test.disabled=false;
        if(navigator.serviceWorker)setTimeout(()=>navigator.serviceWorker.removeEventListener("message",ack),15000);
      }
    };
  }
  window.DSInbox = { mount, sync, toggle, account, silent, level, managed, pushSound };
  C.on("login",()=>{reset();mount();focusQuestion();if (!app) probe();});
  C.on("logout",reset);
  C.on("push",()=>probe());
  mount();
  if (current()) { focusQuestion(); if (!app) probe(); if(C.sync) sync(C.sync); }
})(window.MPBC);
