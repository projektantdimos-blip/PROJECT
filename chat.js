/* Вкладка «Общение»: единая лента Telegram + почта через «мост» (см. bridge/INSTALL.md).
   Подключается в index.html после основного скрипта. Адрес и ключ моста — в ⚙ (localStorage: ds_bridge). */
(function () {
  "use strict";
  var root = document.getElementById("chat-app");
  if (!root) return;

  var CH = {
    tg:   { label: "Telegram", color: "#2b8ac6" },
    mail: { label: "Почта",    color: "#ee9264" },
    max:  { label: "MAX (личный)", color: "#7a55a8" },
    maxbot: { label: "MAX",    color: "#7a55a8" },
    site: { label: "Сайт",     color: "#2e9e6a" },          // заявки с сайта (Tilda): ответить можно только звонком или в мессенджер
    web:  { label: "Чат сайта", color: "#EA6620" }          // окно чата на сайте: ИИ-помощник + сотрудник; ответ уходит клиенту в окно
  };
  function botLink() { return (window.MPBC && MPBC.maxBot) || ""; }      // ссылка на MAX-бота компании (из /api/crm/me)
  function copyLink(btn) {
    var l = botLink();
    if (!l) { alert("MAX-бот не подключён на сервере (MAX_BOT_TOKEN)"); return; }
    var done = function () { var t = btn.textContent; btn.textContent = "✓"; setTimeout(function () { btn.textContent = t; }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(l).then(done, function () { prompt("Ссылка на бота MAX:", l); });
    else prompt("Ссылка на бота MAX:", l);
  }
  var st = { threads: [], sel: null, msgs: [], filter: "all", q: "", err: "", built: false, sending: false, tick: 0, files: [] };
  var el = {};

  function cfg() {
    try {
      var c = JSON.parse(localStorage.getItem("ds_bridge") || "{}"), d = window.DS_CONFIG || {};      // адрес и ключ: из настроек браузера или из config.js
      return { url: String(c.url || d.url || "").replace(/\/+$/, ""), key: c.key || d.key || "" };
    } catch (e) { return { url: "", key: "" }; }
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function fmtTime(ts) {
    if (!ts) return "";
    var d = new Date(ts * 1000), n = new Date();
    if (d.toDateString() === n.toDateString()) return pad(d.getHours()) + ":" + pad(d.getMinutes());
    return pad(d.getDate()) + "." + pad(d.getMonth() + 1) + (d.getFullYear() !== n.getFullYear() ? "." + d.getFullYear() : "");
  }
  function fmtFull(ts) {
    var d = new Date(ts * 1000);
    return pad(d.getDate()) + "." + pad(d.getMonth() + 1) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function chInfo(id) { return CH[id] || { label: id, color: "#888" }; }

  /* push-уведомления на это устройство: регистрация service worker при загрузке страницы */
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").then(null, function () {});
  }

  function sess() { try { return localStorage.getItem("ds_session") || ""; } catch (e) { return ""; } }
  function api(path, opts) {
    var c = cfg();
    if (!c.url || !c.key) return Promise.reject("NOCFG");
    opts = opts || {};
    return fetch(c.url + path, {
      method: opts.method || "GET",          // без cache:"no-store": с ним браузер каждый раз заново спрашивает разрешение (OPTIONS); не кэшировать велит мост
      headers: { "X-Api-Key": c.key, "X-Session": sess(), "Content-Type": "application/json" },
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      if (r.status === 401) throw "Нужно войти (сессия истекла) или неверный ключ моста — проверьте ⚙";
      if (r.status === 403) throw "Переписка с заказчиками доступна отделу продаж и операционному менеджеру";
      if (!r.ok) {
        return r.json().then(function (j) { return j; }, function () { return {}; }).then(function (j) {
          throw (j && j.detail) ? String(j.detail) : ("Ошибка сервера " + r.status);
        });
      }
      return r.json();
    }, function () { throw "Мост недоступен. Проверьте адрес в ⚙ и интернет"; });
  }

  /* ---------- стили ---------- */
  var css = document.createElement("style");
  css.textContent =
    ".chat-badge{display:inline-block;min-width:18px;padding:0 5px;margin-left:6px;border-radius:9px;background:var(--orange);color:#fff;font-size:.72rem;font-weight:700;line-height:18px;text-align:center}" +
    "#chat-app{max-width:1400px;margin:0 auto;padding:14px 16px 24px}" +
    ".chat-banner{margin-bottom:10px;padding:9px 12px;border-radius:8px;background:var(--bad-l);color:var(--bad);font-size:.88rem}" +
    ".chat-wrap{display:grid;grid-template-columns:340px 1fr;height:calc(100vh - 230px);min-height:440px;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden}" +
    ".chat-list{display:flex;flex-direction:column;border-right:1px solid var(--line);min-height:0}" +
    ".chat-tools{padding:10px;border-bottom:1px solid var(--line)}" +
    ".chat-tools input{width:100%;padding:8px 10px;border:1px solid #b9c4d0;border-radius:8px;font:inherit;background:var(--card);color:var(--ink)}" +
    ".chat-sync{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;font-size:.75rem;color:var(--muted)}" +
    ".chat-sync button{border:0;background:none;color:var(--blue);font:inherit;cursor:pointer;padding:2px 4px}" +
    ".chat-sync .right{display:flex;align-items:center;gap:8px}" +
    "#chatPush{font-size:1rem;opacity:.55}#chatPush.on{opacity:1}" +
    ".chat-chips{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}" +
    ".chat-chips button{border:1px solid var(--line);background:var(--card);color:var(--muted);border-radius:14px;padding:3px 10px;font:inherit;font-size:.8rem;cursor:pointer}" +
    ".chat-chips button.on{background:var(--blue);border-color:var(--blue);color:#fff}" +
    "#chatThreads{overflow-y:auto;flex:1}" +
    ".ct{display:flex;gap:10px;padding:10px 12px;border-bottom:1px solid var(--line);cursor:pointer}" +
    ".ct:hover{background:var(--bg)}.ct.on{background:var(--blue-l)}" +
    ".ct .ava,#chatHead .hava{border-radius:50%;flex:none;display:grid;place-items:center;color:#fff;font-weight:700;background-size:cover;background-position:center}" +
    ".ct .ava{width:38px;height:38px}#chatHead .hava{width:34px;height:34px}" +
    "#chatHead .hbtn{border:1px solid var(--line);background:var(--card);border-radius:8px;width:32px;height:32px;cursor:pointer;font-size:.95rem;color:var(--muted);flex:none}" +
    "#chatHead .hbtn:hover{border-color:var(--blue);color:var(--blue)}" +
    ".ct .mid{flex:1;min-width:0}" +
    ".ct .r1{display:flex;gap:8px;align-items:baseline}" +
    ".ct .nm{font-weight:600;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".ct .tm{color:var(--muted);font-size:.75rem;flex:none}" +
    ".ct .r2{display:flex;gap:8px;align-items:center;margin-top:2px}" +
    ".ct .pv{color:var(--muted);font-size:.85rem;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".ct .un{background:var(--blue);color:#fff;border-radius:10px;min-width:20px;padding:0 6px;font-size:.75rem;font-weight:700;line-height:20px;text-align:center;flex:none}" +
    ".chat-empty{padding:28px 16px;text-align:center;color:var(--muted)}" +
    ".chat-thread{display:flex;flex-direction:column;min-height:0;min-width:0}" +
    "#chatHead{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line);min-height:52px}" +
    "#chatHead .back{display:none;border:0;background:none;font-size:1.3rem;cursor:pointer;color:var(--blue);padding:0 4px}" +
    "#chatHead b{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".chat-pill{border-radius:10px;padding:2px 9px;font-size:.75rem;font-weight:600;color:#fff;flex:none}" +
    "#chatMsgs{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:8px;background:var(--bg)}" +
    ".cm{max-width:min(620px,82%);padding:8px 12px;border-radius:12px;background:var(--card);border:1px solid var(--line);white-space:pre-wrap;word-wrap:break-word;overflow-wrap:anywhere}" +
    ".cm.out{align-self:flex-end;background:var(--blue-l);border-color:transparent}" +
    ".cm .sj{font-size:.78rem;font-weight:600;color:var(--muted);margin-bottom:3px}" +
    ".cm .cm-q{display:block;width:100%;text-align:left;margin:0 0 6px;padding:4px 9px;border:0;border-left:3px solid var(--blue);border-radius:6px;background:color-mix(in srgb,var(--blue) 10%,transparent);color:var(--ink);font:inherit;font-size:.8rem;cursor:pointer;white-space:normal}" +
    ".cm .cm-q b{display:block;color:var(--blue);font-size:.76rem}.cm .cm-q span{display:block;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".cm .mt{font-size:.7rem;color:var(--muted);margin-top:4px;text-align:right}" +
    ".cm .cm-acts{float:left;display:inline-flex;gap:10px;margin-right:12px}.cm .cm-acts button{border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer;opacity:.8;text-decoration:underline dotted;text-underline-offset:2px}.cm .cm-acts button:hover{opacity:1;text-decoration-style:solid}.cm .cm-acts .cm-del[data-sure]{font-weight:700;opacity:1}" +
    ".cm.cm-editing{outline:2px solid var(--accent,#ee9264);outline-offset:2px}" +
    ".cm .sj-b{margin:6px 0 0;padding-top:6px;border-top:1px dashed var(--line)}" +
    ".cm .fl{display:flex;flex-direction:column;gap:5px;margin-top:6px}" +
    ".cm .cf{display:flex;gap:8px;align-items:center;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--blue);font-size:.85rem;cursor:pointer;text-align:left;font-family:inherit;white-space:normal}" +
    ".cm .cf:hover{border-color:var(--blue)}" +
    ".cm .cf .sz{color:var(--muted);font-size:.75rem;margin-left:auto;flex:none}" +
    "#chatComposer{display:flex;gap:8px;padding:10px;border-top:1px solid var(--line);align-items:flex-end}" +
    "#chatComposer textarea{flex:1;resize:none;height:44px;max-height:140px;padding:10px 12px;border:1px solid #b9c4d0;border-radius:10px;font:inherit;background:var(--card);color:var(--ink)}" +
    "#chatComposer button{height:44px;padding:0 18px;border:0;border-radius:10px;background:var(--blue);color:#fff;font:inherit;font-weight:600;cursor:pointer}" +
    "#chatComposer button:disabled{opacity:.5;cursor:default}" +
    ".chat-setup{max-width:560px;margin:40px auto;padding:22px;background:var(--card);border:1px solid var(--line);border-radius:12px;text-align:center}" +
    ".chat-setup button{margin-top:12px;padding:9px 18px;border:0;border-radius:8px;background:var(--blue);color:#fff;font:inherit;cursor:pointer}" +
    "@media(max-width:760px){#chat-app{padding:8px}.chat-wrap{grid-template-columns:1fr;height:calc(100vh - 150px)}" +
    ".chat-wrap .chat-thread{display:none}.chat-wrap.has-sel .chat-list{display:none}.chat-wrap.has-sel .chat-thread{display:flex}" +
    "#chatHead .back{display:block}}";
  document.head.appendChild(css);
  var css2 = document.createElement("style");
  css2.textContent =
    ".chat-box{display:flex;gap:6px;margin-bottom:8px}.chat-box button{flex:1;border:1px solid var(--line);background:var(--card);color:var(--muted);border-radius:10px;padding:7px 8px;font:inherit;font-weight:600;cursor:pointer}" +
    ".chat-box button.on{background:var(--blue);border-color:var(--blue);color:#fff}.chat-box button{white-space:nowrap;font-size:.84rem;padding:7px 4px}" +
    "#chatHead{flex-wrap:wrap}#chat-app #chatHead .hmain{flex:0 1 auto;min-width:120px}#chatHead .chat-pill{margin-left:auto}" +
    ".chat-new{width:100%;height:42px;margin-bottom:10px;border:0;border-radius:12px;background:linear-gradient(135deg,var(--blue),#1f5c99);color:#fff;font:inherit;font-weight:700;cursor:pointer;box-shadow:0 6px 16px rgba(31,92,153,.25)}" +
    ".chat-tools .chat-chips{margin:0 0 8px}" +
    "#chat-app #chatHead .chat-infobtn{width:auto!important;min-width:0;height:32px;padding:0 12px!important;display:inline-flex;align-items:center;white-space:nowrap;font-size:.8rem;font-weight:700;color:var(--blue)}" +
    "@media(min-width:1181px){#chat-app #chatHead .chat-infobtn{display:none!important}}" +
    ".cm .fl{flex-direction:row;flex-wrap:wrap;gap:10px}" +
    ".cm .cf.tile{flex-direction:column;align-items:center;gap:4px;width:132px;padding:10px 8px 8px;border-radius:14px;text-align:center;background:var(--card);border:1px solid var(--line);transition:.12s}" +
    ".cm .cf.tile:hover{border-color:var(--blue);box-shadow:0 6px 16px rgba(31,92,153,.18);transform:translateY(-1px)}" +
    ".cm .cf.tile .ti{display:grid;place-items:center;width:100%;height:78px;border-radius:10px;background:linear-gradient(160deg,var(--blue-l),var(--bg))}" +
    ".cm .cf.tile .ti img{width:100%;height:78px;object-fit:cover;border-radius:10px}" +
    ".cm .cf.tile .tn{display:block;width:100%;font-size:.78rem;font-weight:600;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".cm .cf.tile .sz{margin:0;font-size:.7rem;color:var(--muted)}" +
    "#chat-app #chatHead .chat-taskbtn{flex:none;display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 14px;border:0;border-radius:10px;background:linear-gradient(135deg,var(--blue),#1f5c99);color:#fff;font:inherit;font-size:.82rem;font-weight:700;white-space:nowrap;cursor:pointer;box-shadow:0 4px 12px rgba(31,92,153,.25)}" +
    "#chat-app #chatHead .chat-taskbtn:hover{filter:brightness(1.1)}#chat-app #chatHead .chat-taskbtn span{display:inline;color:#fff}" +
    "#chatComposer textarea{max-height:340px;overflow-y:auto;transition:height .08s}" +
    ".chat-handbtn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:40px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);font:inherit;font-weight:600;cursor:pointer}" +
    ".chat-handbtn:hover{border-color:var(--blue);color:var(--blue)}" +
    ".ct .rowmenu{flex:none;width:28px;height:24px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--muted);cursor:pointer;font-size:16px;line-height:1;padding:0;font-weight:800}" +
    ".ct .rowmenu:hover{border-color:var(--blue);color:var(--blue)}" +
    ".ct .tkc{flex:none;background:#FAEEDA;color:#633806;border-radius:8px;padding:0 7px;font-size:.72rem;font-weight:700;line-height:20px;white-space:nowrap}.ct .tkc.over{background:#FCEBEB;color:#791F1F}" +
    ".ct .ava,#chatHead .hava,.chat-info .hava{position:relative}" +          /* значок канала в углу аватара: Telegram или MAX */
    ".chb{position:absolute;right:-3px;bottom:-3px;width:18px;height:18px;border-radius:50%;display:grid;place-items:center;overflow:hidden;box-shadow:0 0 0 2px var(--card,#fff)}" +
    ".chb.tg{background:#2AABEE}.chb svg{width:11px;height:11px}.chb img{width:100%;height:100%;display:block}" +
    "#chatHead .hava .chb{width:15px;height:15px;right:-2px;bottom:-2px}#chatHead .hava .chb svg{width:9px;height:9px}" +
    "body.chat-fs #chat-app .chb{box-shadow:0 0 0 2px #17212b}body.chat-fs #chat-app .ct .ava .chb{width:21px;height:21px}" +
    ".ct .un{cursor:pointer;background:#ee9264;color:#3d1b08}.ct .un:hover{filter:brightness(.92)}" +
    ".ct{padding-left:4px}.ct .udot{width:20px;flex:none;align-self:center;display:grid;place-items:center;cursor:pointer;height:38px}" +
    ".ct .udot i{width:10px;height:10px;border-radius:50%;border:2px solid transparent;transition:.12s}" +
    ".ct .udot.on i{background:var(--blue);border-color:var(--blue)}" +
    ".ct:hover .udot:not(.on) i{border-color:var(--blue)}" +
    ".ct .asg{background:#fdf0e9;color:#c96a2c;border-radius:8px;padding:0 7px;font-size:.72rem;font-weight:700;line-height:20px;flex:none;white-space:nowrap}" +
    ".chat-wrap{position:relative}" +
    "#chat-app .chat-filebar{flex-wrap:wrap}.fchip{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:2px 4px 2px 8px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--ink);font-size:.82rem}" +
    ".fchip>i{font-style:normal;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:240px}#chat-app #chatComposer .chat-filebar .fchip button,.fchip button{margin-left:0;height:auto;padding:0 4px;background:none;border:0;border-radius:6px;box-shadow:none;color:var(--muted);cursor:pointer;font:inherit;font-weight:400}.fsum{color:var(--muted);font-size:.8rem}" +
    ".nm-files{border:1px dashed var(--line);border-radius:10px;padding:8px 10px;margin:0 0 10px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}.nm-files.drop{border-color:var(--blue);background:rgba(31,92,153,.1)}" +
    ".nm-files .nm-att{padding:5px 12px;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:9px;cursor:pointer;font:inherit;font-size:.86rem}" +
    ".chat-wrap.drop::after{content:\"Отпустите файлы, чтобы прикрепить к ответу\";position:absolute;inset:0;display:grid;place-items:center;background:rgba(31,92,153,.12);border:3px dashed var(--blue);border-radius:12px;font-weight:700;color:var(--blue);z-index:5;pointer-events:none}" +
    "#chatAssign:not(:empty){padding:7px 14px;background:var(--blue-l);border-bottom:1px solid var(--line);font-size:.84rem;display:flex;align-items:center;gap:10px;flex-wrap:wrap}" +
    "#chatAssign .as-tx{flex:1;min-width:0}#chatAssign .as-ok{border:0;background:#1f9d55;color:#fff;font:inherit;font-weight:700;padding:5px 14px;border-radius:10px;cursor:pointer;white-space:nowrap}" +
    "#chatAssign .as-ok:hover{background:#178a49}#chatAssign .as-ok:disabled{opacity:.6;cursor:default}#chatAssign .as-done{color:#1f9d55;font-weight:700;white-space:nowrap}" +
    "#chatHead .hbtn.wide{width:auto;padding:0 10px;font-weight:600;font-size:.82rem;white-space:nowrap}" +
    /* метка привязки в шапке: к какому заказчику и задаче привязан диалог */
    "#chat-app #chatHead .chat-link{flex:0 1 auto;min-width:0;max-width:260px;display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 11px;border-radius:15px;border:1px solid var(--line);background:var(--card);color:var(--muted);font:inherit;font-size:.8rem;font-weight:700;cursor:pointer;white-space:nowrap}" +
    "#chat-app #chatHead .chat-link span{overflow:hidden;text-overflow:ellipsis}" +
    "#chat-app #chatHead .chat-link.on{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 45%,transparent);background:color-mix(in srgb,var(--ok) 10%,var(--card))}" +
    "#chat-app #chatHead .chat-link.off{color:#BA7517;border-color:#EF9F27;background:color-mix(in srgb,#EF9F27 14%,var(--card))}" +
    "@media(max-width:760px){#chat-app #chatHead .chat-link{width:32px;height:32px;padding:0;justify-content:center;border-width:2px}#chat-app #chatHead .chat-link span{display:none}}";
  document.head.appendChild(css2);
  var css3 = document.createElement("style");          // почта цепочкой писем
  css3.textContent =
    ".ml-head,.ml-row,.ml-card,.ml-all{flex-shrink:0}" +          /* окно сообщений — flex-колонка: без этого при многих письмах строки сжимаются и текст обрезается */
    ".ml-all{align-self:center;margin:0 0 8px;padding:5px 14px;border:1px solid var(--line);border-radius:999px;background:var(--card);color:var(--blue);font:inherit;font-size:.82rem;cursor:pointer}" +
    ".ml-head{display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:0 2px 10px;font-size:1.02rem}.ml-head span{color:var(--muted);font-size:.8rem;white-space:nowrap}" +
    ".ml-row{padding:9px 12px;margin:0 0 6px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--muted);font-size:.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}" +
    ".ml-row b{color:var(--ink);font-weight:600}.ml-row.out,.ml-card.out{background:rgba(58,134,214,.09);border-color:rgba(58,134,214,.35)}" +
    ".ml-card{padding:12px 14px;margin:0 0 8px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);line-height:1.5;overflow-wrap:anywhere;transition:box-shadow .3s}" +
    ".ml-top{display:flex;gap:8px;align-items:baseline;margin-bottom:4px}.ml-top span{color:var(--muted);font-size:.8rem;margin-left:auto}" +
    ".ml-top button,.ml-more,.ml-sig{background:none;border:0;padding:0;color:var(--muted);font:inherit;font-size:.8rem;cursor:pointer}.ml-more{color:var(--blue);margin:4px 0}" +
    ".ml-subj{font-size:.82rem;color:var(--muted);margin-bottom:4px}.ml-text{white-space:pre-wrap}.ml-sig{display:block;margin:8px 0 2px}" +
    ".ml-re{display:inline-flex;gap:4px;margin:2px 0 8px;padding:3px 9px;border:1px solid var(--line);border-radius:8px;background:transparent;color:var(--muted);font:inherit;font-size:.8rem;cursor:pointer}" +
    ".ml-quote{border-left:2px solid var(--line);padding:4px 10px;margin:4px 0 8px;color:var(--muted);font-size:.85rem;white-space:pre-wrap}.ml-flash{box-shadow:0 0 0 2px var(--blue)}" +
    ".ml-card .fl{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}" +          /* вложения письма — плашки как в мессенджерах */
    ".ml-card .cf{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:10px;align-items:center;max-width:300px;padding:7px 12px 7px 9px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);font:inherit;text-align:left;cursor:pointer;transition:.12s}" +
    ".ml-card .cf:hover{border-color:var(--blue);box-shadow:0 4px 12px rgba(31,92,153,.14)}" +
    ".ml-card .cf .ti{grid-row:span 2;display:grid;place-items:center;width:30px;height:34px}.ml-card .cf .ti svg{width:30px;height:34px}" +
    ".ml-card .cf.img .ti{width:44px;height:44px;border-radius:8px;overflow:hidden;background:var(--bg)}.ml-card .cf.img .ti img{width:44px;height:44px;object-fit:cover}" +
    ".ml-card .cf .tn{display:block;font-size:.84rem;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px}" +
    ".ml-card .cf .sz{display:block;font-size:.72rem;color:var(--muted)}" +
    ".ml-card .cm-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}" +
    ".ml-card .cm-acts button{display:inline-flex;align-items:center;gap:5px;padding:4px 12px;border:1px solid var(--line);border-radius:999px;background:var(--card);color:var(--muted);font:inherit;font-size:.8rem;font-weight:600;cursor:pointer;transition:.15s}" +
    ".ml-card .cm-acts button:hover{color:var(--blue);border-color:var(--blue)}.ml-card .cm-acts .cm-del:hover,.ml-card .cm-acts .cm-del[data-sure]{color:var(--bad);border-color:var(--bad)}" +
    "#chatMailHint{padding:6px 12px;font-size:.8rem;color:var(--muted);border-top:1px solid var(--line);display:flex;flex-wrap:wrap;align-items:center;gap:6px}" +
    "#chatMailHint select,#chatMailHint input{font:inherit;font-size:.8rem;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);max-width:340px}" +
    "#chatMailHint input{flex:1;min-width:180px}#chatMailHint button{font:inherit;font-size:.78rem;font-weight:600;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--blue,#1f5c99);padding:3px 9px;cursor:pointer}" +
    "body.chat-fs #chat-app .chat-tools[data-title]::before{content:attr(data-title)!important}";
  document.head.appendChild(css3);
  var css4 = document.createElement("style");          // переписка в мессенджерах: дни, группы, панель действий, шапка, поле ответа
  css4.textContent =
    "#chat-app .cday{align-self:center;flex-shrink:0;margin:10px 0 4px;padding:2px 12px;border-radius:999px;font-size:.75rem;color:var(--muted);background:var(--card);border:1px solid var(--line)}" +
    "#chat-app .cm{position:relative;flex-shrink:0}" +
    "#chat-app .cm .mt{float:right;margin:6px 0 0 12px;font-size:.7rem;line-height:1;color:var(--muted);white-space:nowrap}" +
    "#chat-app .cm-tools{position:absolute;top:-14px;right:8px;display:none;gap:2px;padding:2px 4px;border-radius:999px;background:var(--card);border:1px solid var(--line);box-shadow:0 2px 8px rgba(0,0,0,.12);z-index:2}" +
    "#chat-app .cm.in .cm-tools{right:auto;left:8px}" +
    "#chat-app .cm-tools button{border:0;background:none;padding:2px 6px;font:inherit;font-size:.85rem;color:var(--muted);cursor:pointer;border-radius:999px;white-space:nowrap}" +
    "#chat-app .cm-tools button:hover{background:var(--bg);color:var(--ink)}#chat-app .cm-tools .cm-del[data-sure]{color:var(--bad)}" +
    "#chat-app .cm:hover .cm-tools,#chat-app .cm.acts-on .cm-tools,#chat-app .cm-tools:has([data-sure]){display:inline-flex}" +
    ".cmenu{position:fixed;z-index:500;display:flex;flex-direction:column;min-width:240px;padding:6px;border-radius:12px;background:var(--card);border:1px solid var(--line);box-shadow:0 10px 30px rgba(0,0,0,.18)}" +
    ".cmenu button{border:0;background:none;text-align:left;padding:9px 12px;border-radius:8px;font:inherit;color:var(--ink);cursor:pointer}.cmenu button:hover{background:var(--bg)}" +
    "@media(min-width:761px){" +
      "#chat-app #chatMsgs{gap:2px;padding:14px 22px}" +
      "#chat-app .cm{max-width:min(620px,70%);padding:7px 12px 6px;font-size:15px;line-height:1.45;box-shadow:none}" +
      "#chat-app .cm.in{background:var(--card);border:1px solid var(--line)}#chat-app .cm.out{background:var(--blue-l);border:1px solid transparent;color:var(--ink)}" +
      "#chat-app .cm.out .sj,#chat-app .cm.out .mt{color:var(--muted)}#chat-app .cm.out .cf{background:var(--card);border-color:var(--line);color:var(--blue)}" +      /* тема красит своё в белый текст на синем — у нас светлый пузырь */
      "#chat-app .cm.g-one,#chat-app .cm.g-first{margin-top:8px}" +
      "#chat-app .cm.in.g-one{border-radius:16px 16px 16px 5px}#chat-app .cm.in.g-first{border-radius:16px 16px 16px 6px}#chat-app .cm.in.g-mid{border-radius:6px 16px 16px 6px}#chat-app .cm.in.g-last{border-radius:6px 16px 16px 5px}" +
      "#chat-app .cm.out.g-one{border-radius:16px 16px 5px 16px}#chat-app .cm.out.g-first{border-radius:16px 16px 6px 16px}#chat-app .cm.out.g-mid{border-radius:16px 6px 6px 16px}#chat-app .cm.out.g-last{border-radius:16px 6px 5px 16px}" +
      "#chat-app .cm .cf.tile:not(.img){flex-direction:row;width:auto;max-width:300px;gap:10px;padding:7px 10px;border-radius:10px;text-align:left;margin:2px 0 4px}" +
      "#chat-app .cm .cf.tile:not(.img) .ti{width:30px;height:34px;flex:none;background:none;border-radius:0}#chat-app .cm .cf.tile:not(.img) .ti svg{width:30px;height:34px}" +
      "#chat-app .cm .cf.tile:not(.img) .tn{display:block}#chat-app .cm .cf.tile:not(.img) .sz{display:block;font-size:.72rem}" +
      "#chat-app .cm .cf.tile:not(.img){align-items:center}#chat-app .cm .cf.tile:not(.img) .tn{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px}" +
      "#chat-app #chatHead .hbtn{border-radius:50%;width:34px;height:34px}#chat-app #chatHead #chatRemind{border-radius:999px}" +
      "#chat-app #chatAssign{padding:5px 16px!important;font-size:.8rem!important;background:var(--bg)!important;border-bottom:1px solid var(--line)}" +
      "#chat-app #chatAssign .as-ok{padding:3px 10px!important;font-size:.78rem!important;border-radius:999px!important}" +
      "#chat-app #chatComposer{align-items:center;gap:8px;padding:10px 16px}" +
      "#chat-app #chatComposer .chat-attach{border-radius:50%!important;width:40px!important;height:40px!important}" +
      "#chat-app #chatComposer textarea{border-radius:22px;padding:10px 16px;min-height:44px}" +
      "#chat-app #chatComposer #chatSend{border-radius:999px;padding:0 20px}" +
    "}" +
    "@media(max-width:760px){" +
      "#chat-app .cday{background:rgba(0,0,0,.35)!important;border:0!important;color:#fff}" +
      "#chat-app .cm.g-first,#chat-app .cm.g-one{margin-top:6px}" +
      "#chat-app .cm.in.g-first,#chat-app .cm.in.g-mid{border-bottom-left-radius:6px!important}#chat-app .cm.in.g-mid,#chat-app .cm.in.g-last{border-top-left-radius:6px!important}" +
      "#chat-app .cm.out.g-first,#chat-app .cm.out.g-mid{border-bottom-right-radius:6px!important}#chat-app .cm.out.g-mid,#chat-app .cm.out.g-last{border-top-right-radius:6px!important}" +
      "#chat-app .cm .mt{color:inherit;opacity:.65}#chat-app .cm-tools{top:-16px}" +
    "}";
  document.head.appendChild(css4);

  /* ---------- каркас ---------- */
  function buildSetup() {
    st.built = false;
    root.innerHTML =
      '<div class="chat-setup"><h2 style="margin:0 0 6px">💬 Общение</h2>' +
      '<p style="color:var(--muted);margin:0">Единая лента Telegram и почты. Нужно подключить «мост» — адрес и ключ вводятся в настройках (⚙ слева внизу). Инструкция: <b>bridge/INSTALL.md</b>.</p>' +
      '<button id="chatOpenCfg">Открыть настройки</button></div>';
    document.getElementById("chatOpenCfg").onclick = function () { if (window.openApiSettings) openApiSettings(); };
  }

  function build() {
    root.innerHTML =
      '<header class="top"><div class="brand"><div><h1 id="chatTitle">Мессенджеры</h1><p id="chatSub">Telegram и MAX — с привязкой к заказчикам и задачам</p></div></div>'
      + '<div style="margin-left:auto;flex:none">' + (typeof window.DSCalls?.dialerBtn === "function" ? DSCalls.dialerBtn() : "") + '</div></header>' +
      '<div id="chatBanner"></div>' +
      '<div class="chat-wrap" id="chatWrap">' +
        '<aside class="chat-list"><div class="chat-tools"><button type="button" id="chatNew" class="chat-new">＋ Новое сообщение</button><div class="chat-box" id="chatBox"></div>' +
        '<div class="chat-chips" id="chatChips"></div><input id="chatQ" type="search" placeholder="Поиск по имени и тексту">' +
        '<div class="chat-sync"><span id="chatSyncT">Загрузка…</span><span class="right">' +
        '<button type="button" id="chatBotLink" title="Скопировать ссылку на MAX-бота компании — для КП, подписи письма и сайта">🔗</button>' +
        '<button type="button" id="chatPush" title="Уведомления на этом устройстве">🔔</button>' +
        '<button type="button" id="chatRefresh" title="Обновить сейчас">⟳</button></span></div></div>' +
        '<div id="chatThreads"></div></aside>' +
        '<section class="chat-thread"><div id="chatHead"></div><div id="chatAssign"></div><div id="chatMsgs"></div>' +
        '<div id="chatComposer"><div id="chatFileBar" class="chat-filebar" hidden></div><div id="chatEditBar" class="chat-filebar chat-editbar" hidden></div><div id="chatReplyBar" class="chat-filebar chat-editbar" hidden></div><button type="button" id="chatAttach" class="chat-attach" title="Прикрепить файлы (каждый до 50 МБ; письмом — до 25 МБ все вместе)">📎</button><input type="file" id="chatFile" multiple hidden><button type="button" id="chatScripts" class="chat-attach" title="Скрипты: готовые тексты">📋</button><textarea id="chatText" placeholder="Ответ… (Ctrl+Enter — отправить)"></textarea><button id="chatSend">Отправить</button></div></section>' +
        '<aside class="chat-info" id="chatInfoPane"></aside>' +
      '</div>';
    el.banner = document.getElementById("chatBanner");
    el.wrap = document.getElementById("chatWrap");
    el.threads = document.getElementById("chatThreads");
    el.head = document.getElementById("chatHead");
    el.assign = document.getElementById("chatAssign");
    el.info = document.getElementById("chatInfoPane");
    el.msgs = document.getElementById("chatMsgs");
    el.text = document.getElementById("chatText");
    el.send = document.getElementById("chatSend");
    el.q = document.getElementById("chatQ");
    el.chips = document.getElementById("chatChips");
    el.q.oninput = function () { st.q = el.q.value.trim().toLowerCase(); renderThreads(); };
    el.send.onclick = sendMsg;
    el.fileBar = document.getElementById("chatFileBar");
    el.replyBar = document.getElementById("chatReplyBar");
    el.replyBar.onclick = function (e) { if (e.target.closest("[data-x]")) stopReply(); };
    el.editBar = document.getElementById("chatEditBar");
    el.editBar.onclick = function (e) { if (e.target.closest("[data-x]")) stopEdit(true); };
    el.box = document.getElementById("chatBox");
    el.wrap.addEventListener("dragover", function (e) {          // перенос файла в окно переписки
      var dt = e.dataTransfer;
      if (st.sel && dt && Array.prototype.indexOf.call(dt.types || [], "Files") >= 0) { e.preventDefault(); el.wrap.classList.add("drop"); }
    });
    el.wrap.addEventListener("dragleave", function (e) { if (!el.wrap.contains(e.relatedTarget)) el.wrap.classList.remove("drop"); });
    el.wrap.addEventListener("drop", function (e) {
      el.wrap.classList.remove("drop");
      var fl = e.dataTransfer && e.dataTransfer.files;
      if (!fl || !fl.length) return;
      e.preventDefault();
      if (!st.sel) { setErr("Сначала выберите диалог слева"); return; }
      setErr(addFiles(fl, st.files)); showFileBar();
    });
    var fileIn = document.getElementById("chatFile");
    document.getElementById("chatAttach").onclick = function () { fileIn.click(); };
    fileIn.onchange = function () {
      var fl = Array.prototype.slice.call(fileIn.files || []); fileIn.value = "";
      if (!fl.length) return;
      setErr(addFiles(fl, st.files)); showFileBar();
    };
    el.fileBar.onclick = function (e) { var x = e.target.getAttribute && e.target.getAttribute("data-x"); if (x) { st.files.splice(+x, 1); showFileBar(); } };
    document.getElementById("chatRefresh").onclick = function () { refreshNow(); };
    document.getElementById("chatBotLink").onclick = function () { copyLink(this); };
    document.getElementById("chatNew").onclick = function () { newMessageDialog(); };
    document.getElementById("chatScripts").onclick = function () { scriptsDialog(); };
    document.getElementById("chatPush").onclick = togglePush;
    showSync();
    refreshPushBtn();
    el.msgs.addEventListener("contextmenu", function (e) {      // телефон: долгое нажатие на сообщение — «копировать / изменить / удалить»
      var b = e.target.closest ? e.target.closest(".cm") : null;
      if (!b || !b.querySelector(".cm-tools") || (window.matchMedia && matchMedia("(hover: hover)").matches)) return;
      e.preventDefault();
      Array.prototype.forEach.call(el.msgs.querySelectorAll(".cm.acts-on"), function (x) { if (x !== b) x.classList.remove("acts-on"); });
      b.classList.toggle("acts-on");
    });
    el.msgs.onclick = function (e) {
      if (mailClick(e)) return;
      var cp = e.target.closest ? e.target.closest("[data-cmcopy]") : null;
      if (cp) {
        var mc = st.msgs.filter(function (x) { return x.id === +cp.getAttribute("data-cmcopy"); })[0];
        if (mc) copyTxt(mc.text).then(function () { var was = cp.innerHTML; cp.textContent = cp.textContent.length > 2 ? "✓ Скопировано" : "✓"; setTimeout(function () { cp.innerHTML = was; }, 1500); });
        return;
      }
      var b = e.target.closest ? e.target.closest(".cf") : null;
      if (b) openFile(b.getAttribute("data-fid"), b.getAttribute("data-name"), b.getAttribute("data-mime"));
      var rp = e.target.closest ? e.target.closest("[data-cmreply]") : null;
      if (rp) { startReply(+rp.getAttribute("data-cmreply")); return; }
      var jq = e.target.closest ? e.target.closest("[data-cmjump]") : null;
      if (jq) { var tg = document.getElementById("cm" + jq.getAttribute("data-cmjump")); if (tg) { tg.scrollIntoView({ block: "center", behavior: "smooth" }); tg.classList.add("ml-flash"); setTimeout(function () { tg.classList.remove("ml-flash"); }, 1600); } return; }
      var ed = e.target.closest ? e.target.closest("[data-cmedit]") : null;
      if (ed) { startEdit(+ed.getAttribute("data-cmedit")); return; }
      var dl = e.target.closest ? e.target.closest("[data-cmdel]") : null;
      if (dl) {                                                      // удаление — вторым нажатием
        if (!dl.getAttribute("data-sure")) { dl.setAttribute("data-sure", "1"); dl.textContent = dl.getAttribute("data-ask"); return; }
        delMsg(+dl.getAttribute("data-cmdel"));
      }
    };
    var grow = function () { el.text.style.height = "auto"; el.text.style.height = Math.min(el.text.scrollHeight + 2, 340) + "px"; };
    el.text.addEventListener("input", grow);
    el.text.addEventListener("paste", function () { setTimeout(grow, 0); });
    el.grow = grow;
    el.text.onkeydown = function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendMsg(); } };
    st.built = true;
    renderBox(); renderChips(); renderThreads(); renderThread();
  }

  /* «Передать специалисту»: кому передан диалог (список с сервера, новые первыми) */
  st.assign = [];
  st.box = "all";
  var POSN = { owner: "Руководитель", design: "Руководитель проектного отдела", sales: "Руководитель отдела продаж", ops: "Операционный менеджер", acc: "Бухгалтер", designer: "Проектировщик", norm: "Нормативный специалист" };
  function crmOn() { return !!(window.MPBC && MPBC.loggedIn && MPBC.loggedIn() && MPBC.me); }
  function me() { return window.MPBC && MPBC.me ? MPBC.me : null; }
  function myPos() { var m = me(); return m ? (m.position || (m.role === "admin" ? "owner" : "")) : ""; }
  function lastAssign(tid) { for (var i = 0; i < st.assign.length; i++) if (st.assign[i].thread_id === tid) return st.assign[i]; return null; }
  function myOpen() { var m = me(); return m ? st.assign.filter(function (a) { return a.to_id === m.id && !a.done; }) : []; }
  function assignPill(t) {
    var a = lastAssign(t.id);
    return a ? '<span class="asg" title="Передан: ' + esc(a.to_name) + (a.note ? " — " + esc(a.note) : "") + '">→ ' + esc(a.to_name) + "</span>" : "";
  }
  function loadAssign() {
    if (!crmOn()) return Promise.resolve();
    return api("/api/ds/handoff").then(function (l) { st.assign = l || []; if (st.built) { renderBox(); renderThreads(); renderAssign(); } }, function () {});
  }
  function renderAssign() {
    if (!el.assign) return;
    var t = curThread(), a = t ? lastAssign(t.id) : null, m = me();
    var can = a && !a.done && m && (a.to_id === m.id || crmOn() && /^(owner|sales|ops)$/.test(myPos()));
    el.assign.innerHTML = a ? '<span class="as-tx">Передан специалисту: <b>' + esc(a.to_name) + "</b>" + (a.by_name ? " · от " + esc(a.by_name) : "") + (a.note ? " · «" + esc(a.note) + "»" : "") + "</span>"
      + (a.done ? '<span class="as-done">✓ выполнено</span>' : can ? '<button type="button" class="as-ok" id="chatAsgDone" title="Отметить переданный диалог выполненным">✓ Готово</button>' : "") : "";
    var b = document.getElementById("chatAsgDone");
    if (b) b.onclick = function () {
      b.disabled = true; b.textContent = "…";
      api("/api/ds/handoff/" + a.id + "/done", { method: "POST" }).then(function () {
        return loadAssign();
      }).then(function () { if (window.__chatTasksRefresh) window.__chatTasksRefresh(); }, function (e) { b.disabled = false; b.textContent = "✓ Готово"; setErr(String(e)); });
    };
  }
  function renderBox() {
    if (!el.box) return;
    var n = Object.keys(myOpen().reduce(function (s, a) { s[a.thread_id] = 1; return s; }, {})).length;      // диалог, переданный дважды, считаем один раз
    el.box.innerHTML = '<button data-b="all" class="' + (st.box === "all" ? "on" : "") + '">Все диалоги</button><button data-b="mine" class="' + (st.box === "mine" ? "on" : "") + '">Мне передали' + (n ? " · " + n : "") + "</button>";
    Array.prototype.forEach.call(el.box.querySelectorAll("button"), function (b) { b.onclick = function () { st.box = b.getAttribute("data-b"); renderBox(); renderThreads(); }; });
  }
  function handoffDialog(t) {
    api("/api/ds/handoff/targets").then(function (list) {
      var bg = document.createElement("div");
      bg.style.cssText = "position:fixed;inset:0;background:rgba(10,20,35,.5);z-index:400;display:grid;place-items:center;padding:16px";
      var def = list.filter(function (u) { return u.position === "design"; })[0] || list[0];
      var fld = "width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:8px;margin:4px 0 10px;background:var(--card);color:var(--ink);font:inherit";
      bg.innerHTML = '<div style="background:var(--card,#fff);color:var(--ink);border-radius:16px;padding:20px 22px;width:min(460px,100%);box-shadow:0 20px 60px rgba(0,0,0,.3)">' +
        '<h3 style="margin:0 0 4px">Передать специалисту</h3><p style="margin:0 0 12px;color:var(--muted);font-size:.88rem">Диалог «' + esc(t.title || t.peer) + '» откроется сотруднику, ему поставится задача в «Мои задачи» и придёт уведомление.</p>' +
        '<label style="font-size:.8rem;color:var(--muted)">Кому</label><select id="hdTo" style="' + fld + '">' + list.map(function (u) { return '<option value="' + u.id + '"' + (def && u.id === def.id ? " selected" : "") + ">" + esc(u.name) + " — " + esc(POSN[u.position] || u.position || "") + "</option>"; }).join("") + "</select>" +
        '<label style="font-size:.8rem;color:var(--muted)">Что нужно сделать</label><textarea id="hdNote" rows="3" placeholder="Например: позвонить заказчику, уточнить объём" style="' + fld + '"></textarea>' +
        '<div id="hdErr" style="color:var(--bad);min-height:18px"></div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px"><button id="hdCancel" style="padding:9px 16px;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;cursor:pointer;font:inherit">Отмена</button>' +
        '<button id="hdGo" style="padding:9px 18px;border:0;background:var(--blue);color:#fff;border-radius:10px;cursor:pointer;font:inherit;font-weight:600">Передать</button></div></div>';
      document.body.appendChild(bg);
      var close = function () { bg.remove(); };
      bg.querySelector("#hdCancel").onclick = close;
      bg.querySelector("#hdGo").onclick = function () {
        var btn = this; btn.disabled = true;
        api("/api/ds/threads/" + encodeURIComponent(t.id) + "/handoff", { method: "POST", body: { user_id: +bg.querySelector("#hdTo").value, note: bg.querySelector("#hdNote").value } })
          .then(function (r) { close(); setErr(""); loadAssign(); if (window.MPBT && MPBT.toast) MPBT.toast("Передано: " + r.to); }, function (e) { btn.disabled = false; bg.querySelector("#hdErr").textContent = String(e); });
      };
    }, function (e) { setErr(String(e)); });
  }
  /* «Переименовать»: своё имя диалога в CRM — кто это и от какой компании; имя из мессенджера остаётся подсказкой */
  function renameDialog(t) {
    var bg = document.createElement("div");
    bg.style.cssText = "position:fixed;inset:0;background:rgba(10,20,35,.5);z-index:400;display:grid;place-items:center;padding:16px";
    var fld = "width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:8px;margin:4px 0 6px;background:var(--card);color:var(--ink);font:inherit";
    var btn = "padding:9px 16px;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;cursor:pointer;font:inherit";
    var orig = t.peer_title || t.title || t.peer;
    bg.innerHTML = '<div style="background:var(--card,#fff);color:var(--ink);border-radius:16px;padding:20px 22px;width:min(460px,100%);box-shadow:0 20px 60px rgba(0,0,0,.3)">' +
      '<h3 style="margin:0 0 4px">Переименовать диалог</h3><p style="margin:0 0 12px;color:var(--muted);font-size:.88rem">Так диалог будет называться в CRM у всех сотрудников. Заказчик имя не видит.</p>' +
      '<label style="font-size:.8rem;color:var(--muted)">Имя</label><input id="rnName" maxlength="120" style="' + fld + '" placeholder="Например: Ирина — ООО «Ромашка», бухгалтер" value="' + esc(t.alias || t.title || "") + '">' +
      '<div style="font-size:.8rem;color:var(--muted)">В мессенджере: <b>' + esc(orig) + "</b>" + (t.peer && t.peer !== orig ? " · " + esc(t.peer) : "") + "</div>" +
      '<div id="rnErr" style="color:var(--bad);min-height:18px;margin-top:6px"></div><div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:6px">' +
      (t.alias ? '<button id="rnReset" style="' + btn + ';margin-right:auto">Вернуть имя из мессенджера</button>' : "") +
      '<button id="rnCancel" style="' + btn + '">Отмена</button><button id="rnGo" style="padding:9px 18px;border:0;background:var(--blue);color:#fff;border-radius:10px;cursor:pointer;font:inherit;font-weight:600">Сохранить</button></div></div>';
    document.body.appendChild(bg);
    var inp = bg.querySelector("#rnName"), close = function () { bg.remove(); };
    inp.focus(); inp.select();
    var save = function (name, b) {
      b.disabled = true;
      api("/api/ds/threads/" + encodeURIComponent(t.id) + "/rename", { method: "POST", body: { name: name } }).then(function (r) {
        st.threads.forEach(function (x) { if (x.id === t.id) { x.title = r.title; x.alias = r.alias; x.peer_title = r.peer_title; } });
        t.title = r.title; t.alias = r.alias; t.peer_title = r.peer_title;
        close(); renderThreads(); if (st.sel === t.id) renderThread(true);
        if (window.MPBT && MPBT.toast) MPBT.toast(r.alias ? "Переименовано: " + r.title : "Имя из мессенджера: " + r.title);
      }, function (e) { b.disabled = false; bg.querySelector("#rnErr").textContent = String(e); });
    };
    bg.querySelector("#rnCancel").onclick = close;
    bg.querySelector("#rnGo").onclick = function () { save(inp.value.trim(), this); };
    inp.onkeydown = function (e) { if (e.key === "Enter") save(inp.value.trim(), bg.querySelector("#rnGo")); else if (e.key === "Escape") close(); };
    var rs = bg.querySelector("#rnReset"); if (rs) rs.onclick = function () { save("", this); };
  }
  window.__chatHandoff = function () { var t = curThread(); if (t) handoffDialog(t); };
  function scriptsDialog() {
    api("/api/ds/scripts").then(function (list) {
      var th = curThread(), bg = document.createElement("div");
      bg.style.cssText = "position:fixed;inset:0;background:rgba(10,20,35,.5);z-index:400;display:grid;place-items:center;padding:16px";
      var rows = list.map(function (s, i) {
        return '<button type="button" data-i="' + i + '" style="display:block;width:100%;text-align:left;padding:10px 12px;margin-bottom:8px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);cursor:pointer;font:inherit"><b>' + esc(s.title) + (s.group ? ' <small style="color:var(--muted)">· ' + esc(s.group) + "</small>" : "") + '</b><div style="color:var(--muted);font-size:.84rem;margin-top:2px">' + esc((s.text || "").slice(0, 110)) + "</div></button>";
      }).join("") || '<p style="color:var(--muted)">Скриптов пока нет. Добавьте их в разделе «Скрипты».</p>';
      bg.innerHTML = '<div style="background:var(--card,#fff);color:var(--ink);border-radius:16px;padding:18px 20px;width:min(520px,100%);max-height:80vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.3)"><h3 style="margin:0 0 12px">Скрипты</h3>' + rows
        + '<div style="text-align:right;margin-top:6px"><a href="#/scripts" id="scGo" style="color:var(--blue);margin-right:14px">Править скрипты</a><button id="scClose" style="padding:8px 16px;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;cursor:pointer;font:inherit">Закрыть</button></div></div>';
      document.body.appendChild(bg);
      var close = function () { bg.remove(); };
      bg.querySelector("#scClose").onclick = close;
      bg.querySelector("#scGo").onclick = close;
      Array.prototype.forEach.call(bg.querySelectorAll("[data-i]"), function (b) {
        b.onclick = function () {
          var s = list[+b.getAttribute("data-i")], m = me();
          function fill(link) {
            var o = link && link.orders && (link.orders.filter(function (x) { return x.stage !== "Закрыто"; })[0] || link.orders[0]) || {}, cu = link && link.customer || {};
            var dmy = function (v) { var p = String(v || "").split("-"); return p.length === 3 ? p[2] + "." + p[1] + "." + p[0] : (v || "по договору"); };
            var vars = { "менеджер": m ? m.name : "", "заказчик": cu.name || (th ? (th.title || th.peer || "") : ""), "номер": o.number ? "№" + o.number : "", "срок": o.due_date ? dmy(o.due_date) : "", "объект": o.object || "", "этап": o.stage || "", "исполнитель": o.executor || "" };
            var txt = String(s.text || "").replace(/\{([^{}]+)\}/g, function (all, k) { var v = vars[k.trim().toLowerCase()]; return v === undefined ? all : v; });
            el.text.value = (el.text.value ? el.text.value + "\n\n" : "") + txt;
            if (el.grow) el.grow();
            el.text.focus(); close();
          }
          if (!th || !/\{(номер|срок|объект|этап|исполнитель)\}/i.test(s.text || "")) return fill(null);
          api("/api/ds/threads/" + encodeURIComponent(th.id) + "/link?title=" + encodeURIComponent(th.title || "") + "&peer=" + encodeURIComponent(th.peer || "")).then(fill, function () { fill(null); });
        };
      });
    }, function (e) { setErr(String(e)); });
  }
  function newMessageDialog() {
    var bg = document.createElement("div");
    bg.style.cssText = "position:fixed;inset:0;background:rgba(10,20,35,.5);z-index:400;display:grid;place-items:center;padding:16px";
    var fld = "width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:8px;margin:4px 0 10px;background:var(--card);color:var(--ink);font:inherit";
    bg.innerHTML = '<div style="background:var(--card,#fff);color:var(--ink);border-radius:16px;padding:20px 22px;width:min(480px,100%);box-shadow:0 20px 60px rgba(0,0,0,.3)">' +
      '<h3 style="margin:0 0 10px">Новое сообщение</h3>' +
      '<label style="font-size:.8rem;color:var(--muted)">Канал</label><select id="nmCh" style="' + fld + '"><option value="mail">Почта</option><option value="tg">Telegram</option><option value="maxbot">MAX</option></select>' +
      '<div id="nmMax" style="display:none;margin:0 0 10px;line-height:1.45">Бот MAX не может написать первым. Отправьте заказчику ссылку на бота (в КП, письме, на сайте) — когда он напишет, диалог появится здесь, и ответить можно будет из CRM.' +
        (botLink() ? '<div style="display:flex;gap:8px;margin-top:8px"><input readonly value="' + esc(botLink()) + '" style="' + fld + 'margin:0"><button type="button" id="nmCopy" style="padding:9px 14px;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;cursor:pointer;font:inherit;white-space:nowrap">Копировать</button></div>'
          : '<div style="color:var(--bad);margin-top:6px">MAX-бот не подключён на сервере (MAX_BOT_TOKEN).</div>') + "</div>" +
      '<div id="nmFields"><label style="font-size:.8rem;color:var(--muted)" id="nmToL">E-mail получателя</label><input id="nmTo" placeholder="client@company.ru" style="' + fld + '">' +
      '<div id="nmSubW"><label style="font-size:.8rem;color:var(--muted)">Тема</label><input id="nmSub" placeholder="Тема письма" style="' + fld + '"></div>' +
      '<label style="font-size:.8rem;color:var(--muted)">Сообщение</label><textarea id="nmText" rows="5" style="' + fld + '"></textarea>' +
      '<div class="nm-files" id="nmFiles" title="Перетащите файлы сюда"></div><input type="file" id="nmFile" multiple hidden></div>' +
      '<div id="nmErr" style="color:var(--bad);min-height:18px"></div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px"><button id="nmCancel" style="padding:9px 16px;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;cursor:pointer;font:inherit">Отмена</button>' +
      '<button id="nmGo" style="padding:9px 18px;border:0;background:var(--blue);color:#fff;border-radius:10px;cursor:pointer;font:inherit;font-weight:600">Отправить</button></div></div>';
    document.body.appendChild(bg);
    var close = function () { bg.remove(); };
    bg.querySelector("#nmCancel").onclick = close;
    if (bg.querySelector("#nmCopy")) bg.querySelector("#nmCopy").onclick = function () { copyLink(this); };
    bg.querySelector("#nmCh").onchange = function () {
      var mail = this.value === "mail", mx = this.value === "maxbot";
      bg.querySelector("#nmMax").style.display = mx ? "" : "none";
      bg.querySelector("#nmFields").style.display = mx ? "none" : "";
      bg.querySelector("#nmGo").style.display = mx ? "none" : "";
      bg.querySelector("#nmToL").textContent = mail ? "E-mail получателя" : "Telegram: @имя или телефон +7…";
      bg.querySelector("#nmTo").placeholder = mail ? "client@company.ru" : "@username или +79991234567";
      bg.querySelector("#nmSubW").style.display = mail ? "" : "none";
      drawFiles();
    };
    /* файлы к первому письму (и к сообщению в Telegram — уйдут следом за текстом): «📎 Приложить» или перетаскивание в окно */
    var files = [], fbox = bg.querySelector("#nmFiles"), fin = bg.querySelector("#nmFile"), nmErr = bg.querySelector("#nmErr");
    function drawFiles() {
      var mail = bg.querySelector("#nmCh").value === "mail", sz = filesSize(files);
      fbox.innerHTML = '<button type="button" class="nm-att" id="nmAtt">📎 Приложить</button>' + fileChips(files)
        + '<span class="fsum">' + (files.length ? (files.length > 1 ? nFiles(files.length) + ", " : "") + fmtSize(sz) + (mail && sz > MAIL_MB * 1048576 ? ' — <b style="color:var(--bad)">больше ' + MAIL_MB + " МБ для письма</b>" : "") : "или перетащите файлы сюда") + "</span>";
      bg.querySelector("#nmAtt").onclick = function () { fin.click(); };
    }
    fin.onchange = function () { nmErr.textContent = addFiles(Array.prototype.slice.call(fin.files || []), files); fin.value = ""; drawFiles(); };
    fbox.onclick = function (e) { var x = e.target.getAttribute && e.target.getAttribute("data-x"); if (x) { files.splice(+x, 1); drawFiles(); } };
    var box = bg.firstChild;
    box.addEventListener("dragover", function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); fbox.classList.add("drop"); } });
    box.addEventListener("dragleave", function (e) { if (!box.contains(e.relatedTarget)) fbox.classList.remove("drop"); });
    box.addEventListener("drop", function (e) {
      fbox.classList.remove("drop");
      var fl = e.dataTransfer && e.dataTransfer.files; if (!fl || !fl.length) return;
      e.preventDefault(); nmErr.textContent = addFiles(fl, files); drawFiles();
    });
    drawFiles();
    if (mode() !== "mail") { bg.querySelector("#nmCh").value = "tg"; bg.querySelector("#nmCh").onchange(); }      // в «Мессенджерах» — сразу Telegram
    bg.querySelector("#nmGo").onclick = function () {
      var btn = this, body = { channel: bg.querySelector("#nmCh").value, to: bg.querySelector("#nmTo").value, subject: bg.querySelector("#nmSub").value, text: bg.querySelector("#nmText").value };
      var withFiles = files.length && (body.channel === "mail" || body.channel === "tg");
      if (withFiles && body.channel === "mail" && filesSize(files) > MAIL_MB * 1048576) { nmErr.textContent = "Письмом можно отправить до " + MAIL_MB + " МБ вложений вместе — уберите часть файлов"; return; }
      btn.disabled = true; btn.textContent = "Отправка…"; nmErr.textContent = "";
      (withFiles ? uploadAll(files, function (p) { btn.textContent = "Загрузка " + p + "%"; }) : Promise.resolve([])).then(function (toks) {
        if (toks.length) { body.uploads = toks; btn.textContent = "Отправка…"; }
        return api("/api/threads/new", { method: "POST", body: body });
      }).then(function (r) {
        close(); setErr("");
        return loadThreads().then(function () { if (r && r.id) openThread(r.id); });
      }, function (e) { btn.disabled = false; btn.textContent = "Отправить"; nmErr.textContent = String(e); });
    };
  }

  function renderChips() {
    if (mode() === "mail") { el.chips.innerHTML = ""; el.chips.hidden = true; return; }
    el.chips.hidden = false;
    if (st.filter === "mail") st.filter = "all";
    var items = [["all", "Все"], ["tg", "Telegram"], ["max", "MAX"]];
    el.chips.innerHTML = items.map(function (i) {
      return '<button data-f="' + i[0] + '" class="' + (st.filter === i[0] ? "on" : "") + '">' + i[1] + "</button>";
    }).join("");
    Array.prototype.forEach.call(el.chips.querySelectorAll("button"), function (b) {
      b.onclick = function () { st.filter = b.getAttribute("data-f"); renderChips(); renderThreads(); };
    });
  }

  function visibleThreads() {
    return st.threads.filter(function (t) {
      if (!inMode(t)) return false;
      if (st.box === "mine" && !myOpen().some(function (a) { return a.thread_id === t.id; })) return false;
      if (st.filter !== "all" && t.channel !== st.filter && !(st.filter === "max" && t.channel === "maxbot")) return false;      // «MAX» — и бот, и прежний личный аккаунт
      if (st.q && (t.title + " " + (t.peer_title || "") + " " + t.last_text + " " + t.peer).toLowerCase().indexOf(st.q) < 0) return false;
      return true;
    });
  }

  st.taskCnt = {};
  function loadTaskCounts() {
    if (!crmOn()) return Promise.resolve();
    return api("/api/ds/tasks").then(function (list) {
      var m = {};
      (list || []).forEach(function (t) {
        if (!t.thread_id) return;
        var o = m[t.thread_id] || (m[t.thread_id] = { n: 0, over: 0 });
        o.n++; if (t.left_days != null && t.left_days < 0) o.over++;
      });
      st.taskCnt = m;
      if (st.built) renderThreads();
    }, function () {});
  }
  window.__chatTasksRefresh = loadTaskCounts;
  function taskChip(t) {
    var o = st.taskCnt[t.id];
    return o ? '<span class="tkc' + (o.over ? " over" : "") + '" title="Активные задачи по диалогу">' + o.n + " " + (o.n % 10 === 1 && o.n % 100 !== 11 ? "задача" : (o.n % 10 >= 2 && o.n % 10 <= 4 && (o.n % 100 < 10 || o.n % 100 >= 20)) ? "задачи" : "задач") + "</span>" : "";
  }
  function renderThreads() {
    var list = visibleThreads(), keep = el.threads.scrollTop;      // при автообновлении не сбрасываем прокрутку списка
    if (!list.length) {
      el.threads.innerHTML = '<div class="chat-empty">' + (st.threads.length ? "Ничего не найдено" : "Сообщений пока нет") + "</div>";
      return;
    }
    el.threads.innerHTML = list.map(function (t) {
      var ci = chInfo(t.channel), ini = (t.title || "?").trim().charAt(0).toUpperCase(), av = avUrl(t);
      return '<div class="ct' + (t.id === st.sel ? " on" : "") + '" data-id="' + esc(t.id) + '">' +
        '<div class="ava" style="' + avStyle(t, av) + '">' + (av ? "" : esc(ini)) + chBadge(t) + "</div>" +
        '<div class="mid"><div class="r1"><span class="nm">' + esc(t.title || t.peer) + '</span><span class="tm">' + fmtTime(t.last_ts) + "</span></div>" +
        '<div class="r2"><span class="pv">' + esc(t.last_text) + "</span>" + assignPill(t) + taskChip(t) + (t.unread ? '<span class="un" title="Закрыть: отметить прочитанным">' + t.unread + " ✕</span>" : "") + '<button class="rowmenu" type="button" title="Действия с диалогом" aria-label="Действия с диалогом">⋯</button></div></div></div>';
    }).join("");
    Array.prototype.forEach.call(el.threads.querySelectorAll(".ct"), function (d) {
      d.onclick = function () { openThread(d.getAttribute("data-id")); };
    });
    Array.prototype.forEach.call(el.threads.querySelectorAll(".un"), function (cnt) {      // оранжевый счётчик: закрыть (отметить прочитанным)
      cnt.onclick = function (e) {
        e.stopPropagation();
        var id = cnt.closest(".ct").getAttribute("data-id"), th = st.threads.filter(function (x) { return x.id === id; })[0];
        if (!th) return;
        var was = th.unread;
        th.unread = 0; renderThreads(); applyBadge();
        api("/api/threads/" + encodeURIComponent(id) + "/read", { method: "POST" }).then(null, function () { th.unread = was; renderThreads(); applyBadge(); });
      };
    });
    Array.prototype.forEach.call(el.threads.querySelectorAll(".rowmenu"), function (btn) {
      btn.onclick = function (e) {
        e.stopPropagation();
        var id = btn.closest(".ct").getAttribute("data-id"), th = st.threads.filter(function (x) { return x.id === id; })[0];
        if (th) rowMenu(btn, th);
      };
    });
    el.threads.scrollTop = keep;
  }
  function rowMenu(anchor, th) {
    var old = document.getElementById("rowMenuPop"); if (old) old.remove();
    var pop = document.createElement("div"); pop.id = "rowMenuPop";
    var r = anchor.getBoundingClientRect();
    pop.style.cssText = "position:fixed;z-index:420;min-width:230px;background:var(--card,#fff);color:var(--ink);border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.25);padding:6px;top:" + Math.min(r.bottom + 4, innerHeight - 190) + "px;left:" + Math.max(8, Math.min(r.left - 190, innerWidth - 246)) + "px";
    var items = [[th.unread ? "Пометить прочитанным" : "Пометить непрочитанным", "read"]];
    if (canLink()) { items.push(["✏️ Переименовать…", "ren"]); items.push(["🔗 Привязать к задаче / заказчику…", "link"]); }
    if (["design", "acc", "norm"].indexOf(myPos()) < 0) { items.push(["＋ Задача по конвейеру…", "task"]); items.push(["Передать специалисту…", "hand"]); }
    pop.innerHTML = items.map(function (x, i) { return '<button type="button" data-a="' + x[1] + '" style="display:block;width:100%;text-align:left;padding:9px 12px;border:0;background:none;border-radius:8px;cursor:pointer;font:inherit;color:inherit">' + esc(x[0]) + "</button>"; }).join("");
    document.body.appendChild(pop);
    var close = function () { pop.remove(); document.removeEventListener("click", away, true); };
    var away = function (e) { if (!pop.contains(e.target)) close(); };
    setTimeout(function () { document.addEventListener("click", away, true); }, 0);
    Array.prototype.forEach.call(pop.querySelectorAll("button"), function (b) {
      b.onmouseover = function () { b.style.background = "var(--bg)"; };
      b.onmouseout = function () { b.style.background = "none"; };
      b.onclick = function () {
        var a = b.getAttribute("data-a"); close();
        if (a === "read") {
          var was = th.unread; th.unread = was ? 0 : 1; renderThreads(); applyBadge();
          api("/api/threads/" + encodeURIComponent(th.id) + (was ? "/read" : "/unread"), { method: "POST" }).then(null, function () { th.unread = was; renderThreads(); applyBadge(); });
        } else if (a === "task") {
          if (window.DS && DS.newTask) DS.newTask({ step: "a2", thread_id: th.id, thread_title: th.title || th.peer }); else setErr("Раздел задач ещё не загрузился — обновите страницу");
        } else if (a === "hand") handoffDialog(th);
        else if (a === "ren") renameDialog(th);
        else if (a === "link") { if (st.sel !== th.id) openThread(th.id); openLink(curThread() || th, true); }
      };
    });
  }
  /* Привязка диалога к задаче/заказчику: руководитель, продажи, операционный менеджер (панель «Заказчик», chatpanel.js) */
  function canLink() { return crmOn() && ["owner", "sales", "ops"].indexOf(myPos()) >= 0; }
  function openLink(t, find) {
    el.wrap.classList.add("show-info");
    if (find && window.MPBD && MPBD.find && !MPBD.find(t.id)) renderInfo(t);      // поиск ещё не на экране — перерисовать панель с курсором в поиске
    if (el.info) el.info.scrollTop = 0;
  }

  /* режим «перевернуть письма»: блоки текста (разделённые пустой строкой) идут в обратном порядке */
  function curThread() {
    for (var i = 0; i < st.threads.length; i++) if (st.threads[i].id === st.sel) return st.threads[i];
    return null;
  }

  function copyTxt(txt) {                       // буфер обмена; если браузер не дал доступ — старым способом через скрытое поле
    var old = function () { var a = document.createElement("textarea"); a.value = txt; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); } catch (e) {} a.remove(); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText)    // браузер может долго спрашивать разрешение — не ждём больше 0,8 с
        return Promise.race([navigator.clipboard.writeText(txt), new Promise(function (ok, no) { setTimeout(no, 800); })]).then(null, old);
    } catch (e) {}
    old(); return Promise.resolve();
  }
  /* пока в переписке выделен текст, фоновое обновление её не перерисовывает (иначе выделение сбрасывается) — дорисуем, когда выделение снимут */
  function selInMsgs() { var s = window.getSelection && window.getSelection(); return !!(s && !s.isCollapsed && el.msgs && s.anchorNode && el.msgs.contains(s.anchorNode)); }
  document.addEventListener("selectionchange", function () { if (st.renderLater && !selInMsgs()) { st.renderLater = false; renderThread(true); } });
  function renderThread(keepScroll) {
    if (keepScroll && selInMsgs()) { st.renderLater = true; return; }
    var t = curThread();
    el.wrap.classList.toggle("has-sel", !!t);
    el.text.disabled = el.send.disabled = !t || st.sending || t.channel === "site";
    if (!t) {
      if (el.assign) el.assign.innerHTML = "";
      renderInfo(null);
      el.head.innerHTML = '<b style="color:var(--muted);font-weight:400">Выберите переписку слева</b>';
      el.msgs.innerHTML = "";
      mailHint(null);
      return;
    }
    var ci = chInfo(t.channel), av = avUrl(t), ini = (t.title || "?").trim().charAt(0).toUpperCase();
    el.head.innerHTML = '<button class="back" id="chatBack" title="К списку">←</button>' +
      '<div class="hava" style="' + avStyle(t, av) + '">' + (av ? "" : esc(ini)) + chBadge(t) + "</div>" +
      '<div class="hmain"><b' + (canLink() ? ' id="chatRename" style="cursor:pointer" title="Переименовать диалог"' : "") + ">" + esc(t.title || t.peer) + "</b><small>" + (t.alias && t.peer_title ? esc(t.peer_title) + " · " : "") + esc(t.peer) + "</small></div>" +
      (canLink() ? '<button class="chat-link" id="chatLinkChip" data-tid="' + esc(t.id) + '" title="Привязка к заказчику и задаче">🔗 <span>…</span></button>' : "") +
      '<button class="hbtn" id="chatRemind" title="Напомнить мне про этот диалог" style="width:auto;padding:0 10px;white-space:nowrap">⏰<span class="rmtxt"> Напомнить</span></button>' +
      '<button class="hbtn" id="chatMore" title="Ещё: фото собеседника, «непрочитанное»">⋯</button>' +
      '<button class="hbtn chat-infobtn" id="chatInfoBtn" title="Заказчик, создание заказчика и КП">Заказчик · КП</button>' +
      '<input type="file" id="chatAvFile" accept="image/*" hidden>';
    document.getElementById("chatBack").onclick = function () { st.sel = null; renderThreads(); renderThread(); };
    var rn = document.getElementById("chatRename"); if (rn) rn.onclick = function () { renameDialog(t); };
    var lc = document.getElementById("chatLinkChip");
    if (lc) lc.onclick = function () { openLink(t, !lc.classList.contains("on")); };
    var ub = document.getElementById("chatUnread");
    if (ub) ub.onclick = function () {
      t.unread = t.unread || 1; renderThreads(); applyBadge();
      api("/api/threads/" + encodeURIComponent(t.id) + "/unread", { method: "POST" }).then(null, function () {});
    };
    var tb = document.getElementById("chatTask");
    if (tb) tb.onclick = function () {
      if (window.DS && DS.newTask) DS.newTask({ step: "a2", thread_id: t.id, thread_title: t.title || t.peer });
      else setErr("Раздел задач ещё не загрузился — обновите страницу");
    };
    document.getElementById("chatRemind").onclick = function () {
      var nm = t.title || t.peer;
      if (window.DSRemind) DSRemind.open({ text: "Ответить: " + nm, link: (t.channel === "mail" ? "#/mail?t=" : "#/chat?t=") + encodeURIComponent(t.id), label: "Заказчики · " + nm });
    };
    renderAssign();
    renderInfo(t);
    document.getElementById("chatInfoBtn").onclick = function () { el.wrap.classList.add("show-info"); };
    document.getElementById("chatMore").onclick = function (e) { e.stopPropagation(); moreMenu(this, t); };
    document.getElementById("chatAvFile").onchange = function () { if (this.files[0]) uploadAvatar(t.id, this.files[0]); this.value = ""; };
    var atBottom = el.msgs.scrollHeight - el.msgs.scrollTop - el.msgs.clientHeight < 60;
    el.msgs.innerHTML = t.channel === "mail" ? mailHtml(t) : msgsHtml();
    mailHint(t);
    loadThumbs();
    if (!keepScroll || atBottom) el.msgs.scrollTop = el.msgs.scrollHeight;
  }

  /* ---------- мессенджеры: разделители дней, сообщения подряд — одной группой, время внутри пузыря,
     «копировать / изменить / удалить» — панелькой при наведении (на телефоне — долгим нажатием) ---------- */
  var MONTHS_G = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  function hhmm(ts) { var d = new Date(ts * 1000); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function dayLabel(ts) {
    var d = new Date(ts * 1000), n = new Date(), y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1);
    if (d.toDateString() === n.toDateString()) return "Сегодня";
    if (d.toDateString() === y.toDateString()) return "Вчера";
    return d.getDate() + " " + MONTHS_G[d.getMonth()] + (d.getFullYear() !== n.getFullYear() ? " " + d.getFullYear() : "");
  }
  function msgsHtml() {
    var list = st.msgs, out = [], day = "";
    var near = function (a, b) { return !!(a && b && a.direction === b.direction && Math.abs(b.ts - a.ts) < 300 && dayLabel(a.ts) === dayLabel(b.ts)); };
    list.forEach(function (m, i) {
      var dl = dayLabel(m.ts);
      if (dl !== day) { day = dl; out.push('<div class="cday">' + dl + "</div>"); }
      var prev = near(list[i - 1], m), next = near(m, list[i + 1]), mine = m.direction === "out";
      var g = prev && next ? "g-mid" : prev ? "g-last" : next ? "g-first" : "g-one";
      var tools = (canReply() ? '<button type="button" data-cmreply="' + m.id + '" title="Ответить с цитатой">↩</button>' : "")
        + (m.text ? '<button type="button" data-cmcopy="' + m.id + '" title="Скопировать">⧉</button>' : "")
        + (mine ? '<button type="button" data-cmedit="' + m.id + '" title="Изменить">✎</button><button type="button" class="cm-del" data-cmdel="' + m.id + '" data-ask="Удалить у заказчика?" title="Удалить у заказчика">🗑</button>' : "");
      out.push('<div class="cm ' + (mine ? "out" : "in") + " " + g + (st.edit && st.edit.id === m.id ? " cm-editing" : "") + '" id="cm' + m.id + '">'
        + quoteHtml(m) + (m.subject ? '<div class="sj">' + esc(m.subject) + "</div>" : "") + esc(m.text) + filesHtml(m.files)
        + '<span class="mt" title="' + fmtFull(m.ts) + '">' + (m.edited ? "изм. " : "") + hhmm(m.ts) + (mine ? " ✓" : "") + "</span>"
        + (tools ? '<span class="cm-tools">' + tools + "</span>" : "") + "</div>");
    });
    return out.join("");
  }
  /* ответ с цитатой (Telegram и MAX): у заказчика приходит ответом на его сообщение, в CRM — цитата над текстом */
  function canReply() { var t = curThread(); return !!t && (t.channel === "tg" || t.channel === "max" || t.channel === "maxbot"); }
  function msgWho(m) { return m.direction === "out" ? "Вы" : (m.sender || "Заказчик"); }
  function msgSnip(m) { var x = String(m.text || "").replace(/\s+/g, " ").trim() || (m.files && m.files.length ? "📎 " + m.files[0].name : "сообщение"); return x.length > 90 ? x.slice(0, 90) + "…" : x; }
  function quoteHtml(m) {
    var q = m.reply_mid ? st.msgs.filter(function (x) { return x.id === m.reply_mid; })[0] : null;
    return q ? '<button type="button" class="cm-q" data-cmjump="' + q.id + '" title="Показать сообщение"><b>' + esc(msgWho(q)) + "</b><span>" + esc(msgSnip(q)) + "</span></button>" : "";
  }
  function startReply(id) {
    var m = st.msgs.filter(function (x) { return x.id === id; })[0]; if (!m) return;
    if (st.edit) stopEdit(true);
    st.reply = { tid: st.sel, id: id };
    el.replyBar.hidden = false;
    el.replyBar.innerHTML = '↩ <b>Ответ</b> ' + esc(msgWho(m)) + ": <i>" + esc(msgSnip(m)) + '</i> <button type="button" data-x="1" title="Без цитаты">✕</button>';
    el.text.focus();
  }
  function stopReply() { st.reply = null; if (el.replyBar) { el.replyBar.hidden = true; el.replyBar.innerHTML = ""; } }
  function moreMenu(anchor, t) {                 // «⋯» в шапке диалога: фото собеседника, «непрочитанное»
    var old = document.getElementById("chatMoreMenu"); if (old) { old.remove(); return; }
    var m = document.createElement("div"); m.id = "chatMoreMenu"; m.className = "cmenu";
    m.innerHTML = (canLink() ? '<button type="button" data-a="ren">✏️ Переименовать</button>' : "") + '<button type="button" data-a="ph">📷 Загрузить фото собеседника</button>'
      + (t.avatar_ts ? '<button type="button" data-a="phdel">✕ Убрать фото</button>' : "")
      + '<button type="button" data-a="unread">● Пометить непрочитанным</button>';
    var r = anchor.getBoundingClientRect();
    m.style.top = (r.bottom + 6) + "px"; m.style.right = Math.max(8, window.innerWidth - r.right) + "px";
    document.body.appendChild(m);
    var close = function () { m.remove(); document.removeEventListener("click", close); };
    setTimeout(function () { document.addEventListener("click", close); }, 0);
    m.onclick = function (e) {
      var a = e.target.closest ? e.target.closest("[data-a]") : null; if (!a) return;
      var k = a.getAttribute("data-a");
      if (k === "ren") renameDialog(t);
      else if (k === "ph") document.getElementById("chatAvFile").click();
      else if (k === "phdel") { if (confirm("Убрать фото у «" + (t.title || t.peer) + "»?")) removeAvatar(t.id); }
      else if (k === "unread") { t.unread = t.unread || 1; renderThreads(); applyBadge(); api("/api/threads/" + encodeURIComponent(t.id) + "/unread", { method: "POST" }).then(null, function () {}); }
      close();
    };
  }

  /* ---------- почта: цепочка писем — старые свёрнуты в строку, у ответа «↩ Ответ на письмо», цитата и подпись спрятаны ---------- */
  var RE_PFX = /^\s*((re|fwd?|ответ)\s*(\[\d+\])?\s*:\s*)+/i;
  function baseSubj(s) { return String(s || "").replace(RE_PFX, "").trim(); }
  function threadSubj() { for (var i = st.msgs.length - 1; i >= 0; i--) if (st.msgs[i].subject) return baseSubj(st.msgs[i].subject); return ""; }
  function nLetters(n) { var d = n % 10, h = n % 100; return n + (d === 1 && h !== 11 ? " письмо" : d >= 2 && d <= 4 && (h < 10 || h >= 20) ? " письма" : " писем"); }
  function firstLine(txt) { var l = String(txt || "").split("\n").filter(function (x) { return x.trim(); })[0] || ""; return l.length > 110 ? l.slice(0, 110) + "…" : l; }
  function mailHtml(t) {
    st.mopen = st.mopen || {}; st.mfull = st.mfull || {};
    var list = st.msgs, last = list.length - 1, subj = threadSubj(), byId = {};
    list.forEach(function (m) { byId[m.id] = m; });
    var html = '<div class="ml-head"><b>' + esc(subj || "Без темы") + "</b><span>" + nLetters(list.length) + "</span></div>";
    var from = st.mall ? 0 : Math.max(0, last - 3), hidden = list.slice(0, from).filter(function (m) { return !st.mopen[m.id]; }).length;
    if (hidden) html += '<button type="button" class="ml-all" data-mlall="1">Показать ещё ' + nLetters(hidden) + "</button>";      // длинная переписка: видны последние письма
    return html + list.map(function (m, i) {
      var out = m.direction === "out", who = out ? "Вы" : (m.sender || t.title || t.peer);
      if (i < from && !st.mopen[m.id]) return "";
      if (i !== last && !st.mopen[m.id]) {
        return '<div class="ml-row' + (out ? " out" : "") + '" data-mlopen="' + m.id + '" title="Развернуть письмо"><b>' + esc(who) + "</b> · " + fmtFull(m.ts) + " — "
          + esc(firstLine(m.text) || "(без текста)") + (m.files && m.files.length ? " · 📎 " + m.files.length : "") + "</div>";
      }
      var tg = m.reply_mid ? byId[m.reply_mid] : null, re = "";
      if (tg) re = '<button type="button" class="ml-re" data-mlgo="' + tg.id + '">↩ Ответ на ' + (tg.direction === "out" ? "ваше письмо" : "письмо") + " от " + fmtFull(tg.ts) + "</button>";
      else if (m.quote) re = '<button type="button" class="ml-re" data-mlq="' + m.id + '">↩ Ответ на письмо · показать цитату</button>';
      var txt = m.text || "", long = txt.length > 700 && !st.mfull[m.id];        // длинное письмо — первые ~10 строк и «Показать полностью»
      var copy = txt ? '<button type="button" data-cmcopy="' + m.id + '" title="Скопировать текст письма">⧉ Копировать</button>' : "";
      var acts = '<span class="cm-acts">' + copy + (out ? '<button type="button" class="cm-del" data-cmdel="' + m.id + '" data-ask="Скрыть в CRM? У заказчика письмо останется">Скрыть</button>' : "") + "</span>";
      return '<div class="ml-card' + (out ? " out" : "") + '" id="ml' + m.id + '">'
        + '<div class="ml-top"><b>' + esc(who) + "</b><span>" + fmtFull(m.ts) + "</span>" + (i !== last ? '<button type="button" data-mlclose="' + m.id + '" title="Свернуть">свернуть</button>' : "") + "</div>"
        + (m.subject && baseSubj(m.subject) !== subj ? '<div class="ml-subj">' + esc(m.subject) + "</div>" : "")
        + re + (m.quote ? '<div class="ml-quote" id="mq' + m.id + '" hidden>' + esc(m.quote) + "</div>" : "")
        + '<div class="ml-text">' + esc(long ? txt.slice(0, 700) + "…" : txt) + "</div>"
        + (long ? '<button type="button" class="ml-more" data-mlfull="' + m.id + '">Показать полностью</button>' : "")
        + (m.sig ? '<button type="button" class="ml-sig" data-mlsig="' + m.id + '">··· подпись</button><div class="ml-quote" id="ms' + m.id + '" hidden>' + esc(m.sig) + "</div>" : "")
        + filesHtml(m.files)
        + '<div class="mt">' + acts + (m.edited ? "изм." : "") + "</div></div>";
    }).join("");
  }
  function mailClick(e) {                       // true — нажатие обработано
    var g = function (a) { return e.target.closest ? e.target.closest("[" + a + "]") : null; }, b, id;
    if ((b = g("data-mlall"))) { st.mall = true; renderThread(true); return true; }
    if ((b = g("data-mlopen"))) { st.mopen[+b.getAttribute("data-mlopen")] = 1; renderThread(true); return true; }
    if ((b = g("data-mlclose"))) { delete st.mopen[+b.getAttribute("data-mlclose")]; renderThread(true); return true; }
    if ((b = g("data-mlfull"))) { st.mfull[+b.getAttribute("data-mlfull")] = 1; renderThread(true); return true; }
    if ((b = g("data-mlq")) || (b = g("data-mlsig"))) {
      var box = document.getElementById(b.hasAttribute("data-mlq") ? "mq" + b.getAttribute("data-mlq") : "ms" + b.getAttribute("data-mlsig"));
      if (box) box.hidden = !box.hidden;
      return true;
    }
    if ((b = g("data-mlgo"))) {                  // к письму, на которое ответ: разворачиваем и подсвечиваем
      id = +b.getAttribute("data-mlgo"); st.mopen[id] = 1; renderThread(true);
      var card = document.getElementById("ml" + id);
      if (card) { card.scrollIntoView({ block: "center", behavior: "smooth" }); card.classList.add("ml-flash"); setTimeout(function () { card.classList.remove("ml-flash"); }, 1600); }
      return true;
    }
    return false;
  }
  /* почта: у заказчика бывает несколько проектов — ответ уходит в выбранную тему (по умолчанию — последнюю), или новое письмо с новой темой */
  function mailTopics() {
    var seen = {}, out = [];
    for (var i = st.msgs.length - 1; i >= 0; i--) {
      var s = baseSubj(st.msgs[i].subject), k = s.toLowerCase();
      if (s && !seen[k]) { seen[k] = 1; out.push(s); }
    }
    return out;
  }
  function mailState(t) {
    var tp = mailTopics(), m = st.mail;
    if (!m || m.tid !== t.id) m = st.mail = { tid: t.id, topic: tp[0] || "", subj: "", isNew: !tp.length, auto: !tp.length };
    if (m.auto && tp.length) { m.isNew = m.auto = false; m.topic = tp[0]; }       // письма догрузились — по умолчанию ответ в последнюю тему
    if (!m.isNew && tp.indexOf(m.topic) < 0) m.topic = tp[0] || "";
    return m;
  }
  function mailHint(t) {
    var c = document.getElementById("chatComposer"); if (!c) return;
    var h = document.getElementById("chatMailHint");
    if (!h) {
      h = document.createElement("div"); h.id = "chatMailHint"; c.parentNode.insertBefore(h, c);
      h.onclick = function (e) {
        var b = e.target.closest && e.target.closest("[data-mt]"), cur = curThread(); if (!b || !cur) return;
        var m = mailState(cur); m.isNew = b.getAttribute("data-mt") === "new"; m.auto = false; h.__k = ""; mailHint(cur);
        var f = document.getElementById(m.isNew ? "chatSubj" : "chatText"); if (f) f.focus();
      };
      h.onchange = function (e) { if (e.target.id === "chatTopic" && st.mail) st.mail.topic = e.target.value; };
      h.oninput = function (e) { if (e.target.id === "chatSubj" && st.mail) st.mail.subj = e.target.value; };
    }
    var on = !!(t && t.channel === "mail");
    h.hidden = !on;
    if (!on) return;
    var tp = mailTopics(), m = mailState(t);
    var html = m.isNew
      ? '✉ Новое письмо, тема: <input id="chatSubj" maxlength="200" placeholder="Например: Проект СПС, ул. Ленина, 5" autocomplete="off">' + (tp.length ? '<button type="button" data-mt="reply">↩ Ответить в тему</button>' : "")
      : '↩ Ответ в тему <select id="chatTopic">' + tp.map(function (s) { return '<option value="' + esc(s) + '"' + (s === m.topic ? " selected" : "") + ">Re: " + esc(s) + "</option>"; }).join("")
        + '</select> · с цитатой последнего письма этой темы <button type="button" data-mt="new">✉ Новая тема</button>';
    var k = t.id + "|" + m.isNew + "|" + m.topic + "|" + tp.join("|");
    if (h.__k === k) return;                    // перерисовка списка сообщений не сбивает набор темы
    h.__k = k; h.innerHTML = html;
    var si = document.getElementById("chatSubj"); if (si) si.value = m.subj;
  }

  /* ---------- правая панель: заказчик, связанные дела, быстрые действия (как в макете) ---------- */
  function renderInfo(t) {
    if (!el.info) return;
    if (!t) { el.info.removeAttribute("data-tid"); el.info.innerHTML = '<div class="chat-empty">Выберите диалог слева</div>'; return; }
    var ci = chInfo(t.channel), av = avUrl(t), ini = (t.title || "?").trim().charAt(0).toUpperCase(), name = t.title || t.peer;
    if (!window.MPBD || !MPBD.render) { window.__chatPanelReady = function () { if (st.sel === t.id) renderInfo(t); }; return; }      // боковая панель с вкладками: заказчик / создать заказчика / КП (chatpanel.js) — ещё грузится
    var ae = document.activeElement;
    if (el.info.getAttribute("data-tid") === t.id && ae && ae !== document.body && el.info.contains(ae)) { if (MPBD.chip) MPBD.chip(t); return; }      // идёт ввод в панели (поиск, форма) — не сбрасываем
    el.info.setAttribute("data-tid", t.id);
    el.info.innerHTML ='<button class="cp-close" id="cpClose">← К диалогу</button><div class="who"><div class="hava big" style="' + avStyle(t, av) + '">' + (av ? "" : esc(ini)) + chBadge(t) + "</div></div>" +
      '<div id="chatPanel"></div>';
    document.getElementById("cpClose").onclick = function () { el.wrap.classList.remove("show-info"); };
    var h2 = document.getElementById("chatHand2"); if (h2) h2.onclick = function () { handoffDialog(t); };
    MPBD.render(document.getElementById("chatPanel"), t, name);
  }

  /* ---------- фото собеседников (загружаются вручную) ---------- */
  var avCache = {};                       // "id@время" -> blob-адрес | "pending"
  function avKey(t) { return t.id + "@" + t.avatar_ts; }
  function avUrl(t) {
    var u = t.avatar_ts ? avCache[avKey(t)] : null;
    return u && u !== "pending" ? u : "";
  }
  /* аватар — цвет по человеку (а не по каналу), канал — значок в углу аватара */
  var AV_COLORS = ["#E07A5F", "#3D9970", "#C0507A", "#D4A017", "#5B8C5A", "#B5653A", "#4F7CAC", "#8A6A4F"];
  function avStyle(t, url) {
    var name = String((t && (t.title || t.peer)) || "?"), h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return "background-color:" + AV_COLORS[h % AV_COLORS.length] + (url ? ";background-image:url(" + url + ")" : "");
  }
  function chBadge(t) {
    if (!t || t.channel === "mail") return "";                // в «Почте» все письма — значок не нужен
    var ci = chInfo(t.channel);
    if (t.channel === "tg") return '<span class="chb tg" title="' + esc(ci.label) + '"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 4 3 11l6 2.3L11 20l3-4 4.5 3z"/></svg></span>';
    if (t.channel === "site") return '<span class="chb" style="background:' + ci.color + '" title="' + esc(ci.label) + '"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18"/></svg></span>';
    if (t.channel === "web") return '<span class="chb" style="background:' + ci.color + '" title="' + esc(ci.label) + '"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.5A2.5 2.5 0 0 1 4 13.5z"/></svg></span>';
    return '<span class="chb max" title="' + esc(ci.label) + '"><img src="max-logo.svg" alt="MAX"></span>';
  }
  function loadAvatars() {
    var c = cfg(), any = false;
    st.threads.forEach(function (t) {
      if (!t.avatar_ts || avCache[avKey(t)]) return;
      var k = avKey(t); avCache[k] = "pending"; any = true;
      fetch(c.url + "/api/threads/" + encodeURIComponent(t.id) + "/avatar", { headers: { "X-Api-Key": c.key, "X-Session": sess() } }).then(function (r) {
        if (!r.ok) throw 0; return r.blob();
      }).then(function (b) {
        avCache[k] = URL.createObjectURL(b);
        if (st.built) { renderThreads(); if (st.sel === t.id) renderThread(true); }
      }).then(null, function () { delete avCache[k]; });
    });
    return any;
  }
  function uploadAvatar(tid, file) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onerror = function () { URL.revokeObjectURL(url); setErr("Не удалось прочитать изображение"); };
    img.onload = function () {
      var s = Math.min(img.width, img.height), cv = document.createElement("canvas");
      cv.width = cv.height = 192;
      cv.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 192, 192);
      URL.revokeObjectURL(url);
      cv.toBlob(function (blob) {
        var c = cfg();
        fetch(c.url + "/api/threads/" + encodeURIComponent(tid) + "/avatar", {
          method: "POST", headers: { "X-Api-Key": c.key, "X-Session": sess(), "Content-Type": "image/jpeg" }, body: blob
        }).then(function (r) { return r.ok ? r.json() : r.json().then(function (j) { throw j.detail || "Ошибка " + r.status; }); })
          .then(function (j) {
            for (var i = 0; i < st.threads.length; i++) if (st.threads[i].id === tid) st.threads[i].avatar_ts = j.avatar_ts;
            setErr(""); loadAvatars(); renderThreads(); renderThread(true);
          }).then(null, function (e) { setErr(typeof e === "string" ? e : "Не удалось загрузить фото"); });
      }, "image/jpeg", 0.85);
    };
    img.src = url;
  }
  function removeAvatar(tid) {
    api("/api/threads/" + encodeURIComponent(tid) + "/avatar/delete", { method: "POST" }).then(function () {
      for (var i = 0; i < st.threads.length; i++) if (st.threads[i].id === tid) st.threads[i].avatar_ts = 0;
      renderThreads(); renderThread(true);
    }, function (e) { setErr(String(e)); });
  }

  /* ---------- push-уведомления на это устройство ---------- */
  function pushSupported() { return "serviceWorker" in navigator && "PushManager" in window; }
  function urlB64ToUint8Array(b64) {
    var pad = "=".repeat((4 - (b64.length % 4)) % 4);
    var raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function currentPushSub() {
    if (!pushSupported()) return Promise.resolve(null);
    return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); });
  }
  function refreshPushBtn() {
    var b = document.getElementById("chatPush");
    if (!b) return;
    if (!pushSupported()) { b.style.display = "none"; return; }
    currentPushSub().then(function (sub) {
      b.classList.toggle("on", !!sub);
      b.title = sub ? "Уведомления включены на этом устройстве — нажмите, чтобы отключить"
                     : "Включить уведомления о новых сообщениях на этом устройстве";
    });
  }
  function enablePush() {
    if (Notification.permission === "denied") {
      setErr("Уведомления запрещены в браузере для этого сайта — разрешите их в его настройках"); return;
    }
    Notification.requestPermission().then(function (perm) {
      if (perm !== "granted") return;
      var reg;
      return navigator.serviceWorker.ready.then(function (r) { reg = r; return api("/api/push/vapid-key"); })
        .then(function (j) {
          return reg.pushManager.getSubscription().then(function (old) { return old ? old.unsubscribe() : null; }).then(function () {
            return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(j.key) });
          });
        })
        .then(function (sub) { return api("/api/push/subscribe", { method: "POST", body: sub.toJSON() }); })
        .then(function () { setErr(""); refreshPushBtn(); })
        .then(null, function (e) { setErr(typeof e === "string" ? e : "Не удалось включить уведомления"); refreshPushBtn(); });
    });
  }
  function disablePush() {
    currentPushSub().then(function (sub) {
      if (!sub) return;
      var endpoint = sub.endpoint;
      return sub.unsubscribe().then(function () { return api("/api/push/unsubscribe", { method: "POST", body: { endpoint: endpoint } }); });
    }).then(refreshPushBtn, refreshPushBtn);
  }
  function togglePush() {
    currentPushSub().then(function (sub) { if (sub) disablePush(); else enablePush(); });
  }

  /* ---------- вложения ---------- */
  var INLINE_RE = /^(application\/pdf|image\/(png|jpe?g|gif|webp))$/;
  function fmtSize(n) {
    if (n < 1024) return n + " Б";
    if (n < 1048576) return Math.round(n / 1024) + " КБ";
    return (n / 1048576).toFixed(1) + " МБ";
  }
  var EXT_COLOR = { pdf: "#d64545", doc: "#2b6cd4", docx: "#2b6cd4", rtf: "#2b6cd4", odt: "#2b6cd4", xls: "#1e9e5a", xlsx: "#1e9e5a", csv: "#1e9e5a", ods: "#1e9e5a",
    ppt: "#d9822b", pptx: "#d9822b", zip: "#8a6d3b", rar: "#8a6d3b", "7z": "#8a6d3b", dwg: "#0d8a9c", dxf: "#0d8a9c", txt: "#6b7785",
    jpg: "#7a55a8", jpeg: "#7a55a8", png: "#7a55a8", gif: "#7a55a8", webp: "#7a55a8", mp4: "#c2417d", mov: "#c2417d", ogg: "#c2417d", mp3: "#c2417d" };
  function fileExt(name) { var m = /\.([A-Za-z0-9]{1,5})$/.exec(name || ""); return m ? m[1].toLowerCase() : ""; }
  function tileIcon(name, mime) {
    var ext = fileExt(name) || (mime === "application/pdf" ? "pdf" : /^image\//.test(mime) ? "img" : "файл");
    var c = EXT_COLOR[ext] || "#6b7785";
    return '<svg viewBox="0 0 56 64" width="56" height="64" aria-hidden="true"><path d="M8 2h28l14 14v46H8z" fill="#fff" stroke="' + c + '" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<path d="M36 2v14h14" fill="none" stroke="' + c + '" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<path d="M16 28h24M16 36h24M16 44h16" stroke="' + c + '" stroke-width="2.5" stroke-linecap="round" opacity=".45"/>' +
      '<rect x="4" y="46" width="34" height="14" rx="4" fill="' + c + '"/><text x="21" y="57" text-anchor="middle" font-size="10" font-weight="700" fill="#fff" font-family="system-ui,sans-serif">' + esc(ext.toUpperCase().slice(0, 4)) + "</text></svg>";
  }
  function filesHtml(files) {
    if (!files || !files.length) return "";
    return '<div class="fl">' + files.map(function (f) {
      var img = /^image\/(png|jpe?g|gif|webp)$/.test(f.mime || "");
      return '<button type="button" class="cf tile' + (img ? " img" : "") + '" data-fid="' + f.id + '" data-name="' + esc(f.name) + '" data-mime="' + esc(f.mime) + '" title="Открыть / скачать: ' + esc(f.name) + '">' +
        '<span class="ti">' + tileIcon(f.name, f.mime) + "</span>" +
        '<span class="tn">' + esc(f.name) + '</span><span class="sz">' + fmtSize(f.size) + " · скачать</span></button>";
    }).join("") + "</div>";
  }
  var thumbs = {};
  function loadThumbs() {                       // миниатюры картинок: ссылка с моста, подставляется вместо значка
    Array.prototype.forEach.call(el.msgs.querySelectorAll(".cf.img"), function (b, i) {
      var fid = b.getAttribute("data-fid"), ti = b.querySelector(".ti");
      var put = function (u) { if (u && ti) ti.innerHTML = '<img src="' + u + '" alt="">'; };
      if (thumbs[fid]) return put(thumbs[fid]);
      if (i > 11) return;
      api("/api/files/" + fid + "/link", { method: "POST" }).then(function (j) { thumbs[fid] = cfg().url + j.path; put(thumbs[fid]); }, function () {});
    });
  }
  function openFile(fid, name, mime) {
    // PDF и картинки — в новой вкладке (окно открываем сразу, иначе его заблокирует браузер), остальное — скачивание.
    // Мост выдаёт короткоживущую ссылку, файл грузится обычным переходом, без хранения в памяти страницы.
    var inline = INLINE_RE.test(mime);
    var w = inline ? window.open("", "_blank") : null;
    api("/api/files/" + fid + "/link", { method: "POST" }).then(function (j) {
      var url = cfg().url + j.path + (w ? "" : "?dl=1");
      if (w) { w.location.href = url; return; }
      var a = document.createElement("a");
      a.href = url; a.setAttribute("download", name);
      document.body.appendChild(a); a.click(); a.remove();
    }).then(null, function (e) { if (w) w.close(); setErr(typeof e === "string" ? e : "Не удалось получить файл"); });
  }

  function setErr(msg) {
    st.err = msg || "";
    if (el.banner) el.banner.innerHTML = st.err ? '<div class="chat-banner">' + esc(st.err) + "</div>" : "";
  }

  /* ---------- данные ---------- */
  function totalUnread() {
    return st.threads.reduce(function (s, t) { return s + (t.unread || 0); }, 0);
  }
  function showSync() {
    var e = document.getElementById("chatSyncT");
    if (e && st.synced) e.textContent = "Обновлено " + pad(st.synced.getHours()) + ":" + pad(st.synced.getMinutes()) + ":" + pad(st.synced.getSeconds());
  }
  window.__chatBadge = function () { applyBadge(); };
  function applyBadge() {
    var un = totalUnread(), n = { "#/chat": 0, "#/mail": 0 };      // счётчик и в заголовке вкладки браузера
    document.title = (un ? "(" + un + ") " : "") + "Проекты DS — CRM";
    st.threads.forEach(function (t) { n[t.channel === "mail" ? "#/mail" : "#/chat"] += t.unread || 0; });
    ["#/chat", "#/mail"].forEach(function (go) {
      document.querySelectorAll('#topnav button[data-goto="' + go + '"], #bottomnav button[data-goto="' + go + '"]').forEach(function (b) {
        var old = b.querySelector(".chat-badge"); if (old) old.remove();
        if (n[go]) { var s = document.createElement("span"); s.className = "chat-badge"; s.textContent = n[go] > 99 ? "99+" : n[go]; b.appendChild(s); }
      });
    });
  }

  function loadThreads() {
    return api("/api/threads").then(function (list) {
      var before = totalUnread(), known = st.threads.length > 0, was = {};
      st.threads.forEach(function (t) { was[t.id] = t.unread || 0; });
      st.threads = list; setErr("");
      // новые сообщения заказчиков — цифрой на «Заказчиках» и в списке диалогов, без всплывающей плашки и звука (в колокольчике — только задачи и @упоминания)
      st.synced = new Date(); showSync();
      if (st.built) renderThreads();
      applyBadge();
      loadAvatars();
      loadAssign();
      loadTaskCounts();
    }, function (e) { if (e !== "NOCFG") setErr(String(e)); });
  }

  var messagesRequest = 0, appliedMessagesRequest = 0;
  function loadMessages(keepScroll) {
    var id = st.sel, request = ++messagesRequest; if (!id) return Promise.resolve();
    return api("/api/threads/" + encodeURIComponent(id) + "/messages").then(function (list) {
      if (id !== st.sel || request < appliedMessagesRequest) return;
      appliedMessagesRequest = request;
      var sig = function (a) { return a.map(function (m) { return m.id + ":" + (m.edited || 0); }).join(","); };      // новые, удалённые и исправленные сообщения
      var changed = sig(list) !== sig(st.msgs);
      st.msgs = list;
      if (changed || !keepScroll) renderThread(keepScroll);
    }, function (e) { if (id === st.sel && request === messagesRequest) setErr(String(e)); });
  }

  function openThread(id) {
    if (st.reply && st.reply.tid !== id) stopReply();
    if (st.edit) stopEdit(true);
    appliedMessagesRequest = ++messagesRequest;
    st.sel = id; st.msgs = []; st.mopen = {}; st.mfull = {}; st.mall = false;
    renderThreads(); renderThread();
    loadMessages(false).then(function () { if (!(window.MPBD && MPBD.wantsFocus && MPBD.wantsFocus(id))) el.text.focus(); });      // открыт поиск привязки — курсор остаётся в нём
    var t = curThread();
    if (t && t.unread) {
      t.unread = 0; renderThreads(); applyBadge();
      api("/api/threads/" + encodeURIComponent(id) + "/read", { method: "POST" }).then(null, function () {});
    }
  }

  function showFileBar() {
    if (!el.fileBar) return;
    var fs = st.files, t = curThread(), sz = filesSize(fs);
    el.fileBar.hidden = !fs.length;
    el.fileBar.innerHTML = fs.length ? fileChips(fs) + (fs.length > 1 ? '<span class="fsum">' + nFiles(fs.length) + ", " + fmtSize(sz)
      + (t && t.channel === "mail" ? " — уйдут одним письмом" : t && t.channel !== "mail" ? " — уйдут сообщениями подряд" : "") + "</span>" : "") : "";
  }

  /* правка своего сообщения: текст в окне ответа, «Отправить» сохраняет; ✕ — отмена, набранное до правки возвращается */
  function startEdit(id) {
    var m = st.msgs.filter(function (x) { return x.id === id; })[0]; if (!m) return;
    if (!st.edit) st.edit = { draft: el.text.value };
    st.edit.id = id; st.edit.tid = st.sel;
    el.editBar.hidden = false;
    el.editBar.innerHTML = "✎ <b>Изменение сообщения</b> — у заказчика оно тоже поменяется <button type=\"button\" data-x=\"1\" title=\"Отменить\">✕</button>";
    el.text.value = m.text; if (el.grow) el.grow(); el.text.focus();
    el.send.textContent = "Сохранить"; renderThread(true);
  }
  function stopEdit(restore) {
    var ed = st.edit; st.edit = null;
    if (el.editBar) { el.editBar.hidden = true; el.editBar.innerHTML = ""; }
    if (ed && restore) { el.text.value = ed.draft || ""; if (el.grow) el.grow(); }
    if (el.send && !st.sending) el.send.textContent = "Отправить";
    if (st.sel) renderThread(true);
  }
  function saveEdit() {
    var ed = st.edit, text = el.text.value.trim();
    if (!text) { setErr("Текст пустой. Чтобы убрать сообщение, нажмите «Удалить»"); return; }
    st.sending = true; el.send.disabled = true; el.send.textContent = "Сохраняю…";
    api("/api/threads/" + encodeURIComponent(ed.tid) + "/messages/" + ed.id + "/edit", { method: "POST", body: { text: text } }).then(function () {
      setErr(""); el.text.value = ed.draft || ""; if (el.grow) el.grow(); st.edit = null;
      if (el.editBar) { el.editBar.hidden = true; el.editBar.innerHTML = ""; }
      return Promise.all([loadMessages(true), loadThreads()]);
    }).then(null, function (e) { setErr(String(e)); }).then(function () {
      st.sending = false; el.send.disabled = !curThread(); el.send.textContent = st.edit ? "Сохранить" : "Отправить";
    });
  }
  function delMsg(id) {
    var tid = st.sel;
    api("/api/threads/" + encodeURIComponent(tid) + "/messages/" + id + "/delete", { method: "POST" }).then(function () {
      if (st.edit && st.edit.id === id) stopEdit(true);
      setErr(""); return Promise.all([loadMessages(true), loadThreads()]);
    }, function (e) { setErr(String(e)); renderThread(true); });
  }

  /* несколько файлов в одном сообщении: каждый до MAX_FILE_MB, в письме — до MAIL_MB все вместе (как на мосту) */
  var MAIL_MB = 25, MAX_FILES = 20;
  function addFiles(list, into) {                 // добавляет подходящие файлы в into; возвращает текст ошибки ("" — всё хорошо)
    var mb = (window.MPBC && MPBC.MAX_FILE_MB) || 50, bad = [];
    Array.prototype.forEach.call(list || [], function (f) {
      if (f.size > mb * 1024 * 1024) bad.push(f.name);
      else if (into.length < MAX_FILES) into.push(f);
    });
    return bad.length ? "Больше " + mb + " МБ, не добавлено: " + bad.join(", ") : into.length >= MAX_FILES ? "В одном сообщении — не больше " + MAX_FILES + " файлов" : "";
  }
  function nFiles(n) { var d = n % 10, h = n % 100; return n + (d === 1 && h !== 11 ? " файл" : d >= 2 && d <= 4 && (h < 10 || h >= 20) ? " файла" : " файлов"); }
  function filesSize(a) { return a.reduce(function (s, f) { return s + (f.size || 0); }, 0); }
  function fileChips(a) {
    return a.map(function (f, i) { return '<span class="fchip">📄 <i title="' + esc(f.name) + '">' + esc(f.name) + "</i> · " + fmtSize(f.size) + ' <button type="button" data-x="' + i + '" title="Убрать">✕</button></span>'; }).join("");
  }
  function uploadAll(files, onP) {               // по очереди, общий процент по объёму → номера загрузок
    var total = filesSize(files) || 1, done = 0, toks = [];
    return files.reduce(function (p, f) {
      return p.then(function () {
        return MPBC.upload(f, f.name, function (pc) { onP(Math.min(99, Math.round((done + f.size * pc / 100) * 100 / total))); })
          .then(function (up) { done += f.size; toks.push(up); });
      });
    }, Promise.resolve()).then(function () { return toks; });
  }
  function sendMsg() {
    if (st.edit) { if (st.edit.tid === st.sel) saveEdit(); else stopEdit(true); return; }
    var t = curThread(), text = el.text.value.trim(), fs = st.files.slice();
    if (!t || (!text && !fs.length) || st.sending) return;
    if (fs.length && t.channel === "mail" && filesSize(fs) > MAIL_MB * 1024 * 1024) {
      setErr("Письмом можно отправить до " + MAIL_MB + " МБ вложений вместе — разделите на несколько писем или отправьте через Telegram или MAX");
      return;
    }
    var mail = {};
    if (t.channel === "mail") {
      var m = mailState(t);
      if (m.isNew) {
        if (!m.subj.trim() && mailTopics().length) { setErr("Укажите тему нового письма"); var si = document.getElementById("chatSubj"); if (si) si.focus(); return; }
        mail.subject = m.subj.trim();
      } else mail.topic = m.topic;
    }
    var sentKp = st.draftKp, sentReply = st.reply;
    st.sending = true; el.send.disabled = true; el.send.textContent = "Отправка…";
    var job = fs.length
      ? uploadAll(fs, function (p) { el.send.textContent = "Загрузка " + p + "%"; }).then(function (toks) {
          el.send.textContent = "Отправка…";
          return api("/api/threads/" + encodeURIComponent(t.id) + "/send-file", { method: "POST", body: Object.assign({ text: text, filename: "", uploads: toks }, mail) });
        })
      : api("/api/threads/" + encodeURIComponent(t.id) + "/send", { method: "POST", body: Object.assign({ text: text }, mail, st.reply && st.reply.tid === t.id ? { reply_id: st.reply.id } : {}) });
    job.then(function (r) {
      if (st.sel === t.id && el.text.value.trim() === text) { el.text.value = ""; if (el.grow) el.grow(); }
      setErr(""); st.files = st.files.filter(function (file) { return fs.indexOf(file) < 0; }); showFileBar();
      if (st.reply === sentReply) stopReply();
      if (st.sel === t.id && mail.subject) st.mail = { tid: t.id, topic: mail.subject, subj: "", isNew: false };     // новая тема ушла — дальше отвечаем в неё
      if (sentKp) {                              // КП ушло заказчику: статус «КП отправлено» и дата общения
        var kid = sentKp; if (st.draftKp === kid) st.draftKp = 0;
        api("/api/ds/kp/" + kid + "/status", { method: "POST", body: { status: "КП отправлено" } }).then(null, function () {});
      }
      if (r && r.file === false) setErr("Файл не передан — ушёл только текст. Отправьте файл ещё раз или по почте.");
      return Promise.all([loadMessages(false), loadThreads()]);
    }).then(null, function (e) { setErr(String(e)); }).then(function () {
      st.sending = false; el.send.textContent = "Отправить"; el.send.disabled = !curThread();
    });
  }

  /* КП из панели диалога: текст (и PDF файлом) подставляется в окно ответа — отправляет менеджер сам */
  window.__chatDraft = function (text, file, kpId) {
    if (!el.text) return;
    el.text.value = text || "";
    if (el.grow) el.grow();
    st.files = file ? [file] : []; showFileBar();
    st.draftKp = kpId || 0;
    el.text.focus();
    try { el.text.scrollTop = 0; } catch (e) {}
  };

  /* для «Конструктора КП»: отправить готовое предложение в диалог */
  window.__chatThreads = function () { return st.threads.slice(); };
  window.__chatSendFile = function (tid, text, filename, b64, mime) {
    return api("/api/threads/" + encodeURIComponent(tid) + "/send-file", { method: "POST", body: { text: text, filename: filename, mime: mime || "application/pdf", data: b64 } })
      .then(function (r) { try { loadThreads(); if (st.sel === tid) loadMessages(false); } catch (e) {} return r; });
  };
  window.__chatSend = function (tid, text) {
    return api("/api/threads/" + encodeURIComponent(tid) + "/send", { method: "POST", body: { text: text } }).then(function () { try { loadThreads(); if (st.sel === tid) loadMessages(false); } catch (e) {} });
  };

  /* ---------- показ / опрос ---------- */
  function inChat() { return /^#\/(chat|mail)/.test(location.hash); }
  function mode() { return location.hash.indexOf("#/mail") === 0 ? "mail" : "msg"; }
  function inMode(t) { return (t.channel === "mail") === (mode() === "mail"); }
  function applyMode() {                        // «Мессенджеры» ↔ «Почта»: список, фильтры, заголовок
    if (st.mode === mode()) return;
    st.mode = mode();
    var cur = curThread(); if (cur && !inMode(cur)) { st.sel = null; st.msgs = []; }
    var tools = document.querySelector("#chat-app .chat-tools"); if (tools) tools.setAttribute("data-title", st.mode === "mail" ? "Почта" : "Мессенджеры");
    var nb = document.getElementById("chatNew"); if (nb) nb.textContent = st.mode === "mail" ? "＋ Новое письмо" : "＋ Новое сообщение";
    var h1 = document.getElementById("chatTitle"), sub = document.getElementById("chatSub");
    if (h1) h1.textContent = st.mode === "mail" ? "Почта" : "Мессенджеры";
    if (sub) sub.textContent = st.mode === "mail" ? "Письма заказчиков цепочками, ответ уходит в ту же переписку" : "Telegram и MAX — с привязкой к заказчикам и задачам";
    renderChips(); renderThreads(); renderThread();
  }

  function onShow() {
    var c = cfg();
    if (!c.url || !c.key) { buildSetup(); return; }
    var want = (location.hash.match(/[?&]t=([^&]+)/) || [])[1];
    want = want ? decodeURIComponent(want) : "";
    if (want && (want.indexOf("mail:") === 0) !== (mode() === "mail")) {      // ссылка на письмо из «Мессенджеров» (и наоборот) — в нужный раздел
      location.replace("#/" + (want.indexOf("mail:") === 0 ? "mail" : "chat") + "?t=" + encodeURIComponent(want));
      return;
    }
    if (!st.built) build();
    applyMode();
    loadThreads().then(function () {
      var m = location.hash.match(/[?&]t=([^&]+)/);
      if (m) { var tid = decodeURIComponent(m[1]); if (st.sel !== tid && st.threads.some(function (x) { return x.id === tid; })) openThread(tid); }
      if (st.sel) loadMessages(true);
    });
  }

  function refreshNow() {
    var c = cfg(); if (!c.url || !c.key || !st.built) return Promise.resolve();
    return loadThreads().then(function () { if (st.sel) return loadMessages(true); });
  }
  setInterval(function () {
    if (document.hidden) return;
    var c = cfg(); if (!c.url || !c.key) return;
    st.tick++;
    if (inChat()) refreshNow();
    else if (st.tick % 6 === 0) loadThreads();      // вне вкладки — раз в минуту, только для значка
  }, 10000);
  // вернулись на вкладку / появилась сеть — обновляем сразу, не дожидаясь таймера
  document.addEventListener("visibilitychange", function () { if (!document.hidden && inChat()) refreshNow(); });
  window.addEventListener("focus", function () { if (inChat()) refreshNow(); });
  window.addEventListener("online", function () { if (inChat()) refreshNow(); });

  window.addEventListener("hashchange", function () { setTimeout(applyBadge, 0); });
  window.__subRouters = window.__subRouters || {};
  window.__subRouters.chat = onShow;

  // передачи диалогов («Передан специалисту», «Мне передали») — сразу после входа, а не при следующем опросе
  window.addEventListener("load", function () { if (window.MPBC && MPBC.on) { MPBC.on("login", loadAssign); MPBC.on("ready", loadAssign); } if (crmOn()) loadAssign(); });
  if (cfg().key) loadThreads();
  if (inChat()) onShow();
})();
