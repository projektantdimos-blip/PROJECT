/* Скачивание файлов CRM без дублей: один щелчок — 10 секунд паузы на повторное скачивание того же файла,
   а файл с тем же названием, уже скачанный на этом компьютере, — только после вопроса «Скачать ещё раз?».
   Браузер не даёт сайту заглянуть в папку «Загрузки», поэтому CRM помнит сама, что и когда скачивали на этом компьютере
   (хранится в браузере 60 дней). Ловит все способы скачивания разом: ссылки «Скачать» (a[download]) и скачивания из кода
   (a.click()), а одинаковые запросы файла с моста, пока первый ещё идёт, сливает в один (MPBC.blob).
   Программа для ПК (с версии 1.5) проверяет саму папку «Загрузки\Проекты DS» (DSDesktop.dlExists): вопрос — только если файл там лежит.
   Файлы из переписки с заказчиками программа качает сама (preload.js): здесь им пауза 10 секунд, вопрос задаёт preload через DSDl.ask. */
(function () {
  "use strict";
  var PAUSE = 10000, KEEP = 60 * 864e5, MAX = 300, KEY = "ds_dl_hist";
  var recent = {};                       // название → когда начали скачивать (пауза 10 с)

  function hist() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  function keep(h) {
    var now = Date.now(), names = Object.keys(h).filter(function (n) { return now - h[n] < KEEP; }).sort(function (a, b) { return h[b] - h[a]; }).slice(0, MAX), out = {};
    names.forEach(function (n) { out[n] = h[n]; });
    try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (e) {}
  }
  function toast(m) {
    if (typeof window.toast === "function") return window.toast(m);
    var t = document.getElementById("xToast");
    if (!t) { t = document.createElement("div"); t.id = "xToast"; t.className = "x-toast"; document.body.appendChild(t); }
    t.textContent = m; t.className = "x-toast on"; clearTimeout(toast.h); toast.h = setTimeout(function () { t.className = "x-toast"; }, 3500);
  }
  function when(ts) {
    var d = new Date(ts), now = new Date(), hm = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    if (d.toDateString() === now.toDateString()) return "сегодня в " + hm;
    if (new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString() === d.toDateString()) return "вчера в " + hm;
    return ("0" + d.getDate()).slice(-2) + "." + ("0" + (d.getMonth() + 1)).slice(-2) + " в " + hm;
  }
  function wait(key, label) {            // true — тот же файл качали меньше 10 с назад
    var left = recent[key] ? PAUSE - (Date.now() - recent[key]) : 0;
    if (left <= 0) return false;
    toast("«" + label + "» уже скачивается. Повторно — через " + Math.ceil(left / 1000) + " с");
    return true;
  }
  function folder() { var D = window.DSDesktop; return D && typeof D.dlExists === "function" ? D : null; }
  /* файл с этим названием уже есть: «Уже существует, качаем по новой?» (false — не качать) */
  function ask(name) {
    name = String(name || "").trim() || "файл";
    var D = folder();
    if (D) {                             // программа для ПК: смотрим в саму папку загрузок
      var x = null; try { x = D.dlExists(name); } catch (e) {}
      return !(x && x.exists) || window.confirm("Файл «" + name + "» уже есть в папке «Загрузки\\Проекты DS» (сохранён " + when(x.at) + ").\n\nУже существует — качаем по новой?");
    }
    var h = hist();
    return !h[name] || window.confirm("Файл «" + name + "» уже скачивали на этом компьютере " + when(h[name]) + " — он должен лежать в папке «Загрузки».\n\nУже существует — качаем по новой?");
  }
  /* можно ли скачать файл с этим названием: пауза, потом вопрос, если он уже есть */
  function allow(name) {
    name = String(name || "").trim() || "файл";
    if (wait("n:" + name, name)) return false;
    if (!ask(name)) return false;
    recent["n:" + name] = Date.now();
    if (!folder()) { var h = hist(); h[name] = Date.now(); keep(h); }
    return true;
  }
  function nameOf(a) {
    var n = a.getAttribute("download");
    if (!n) { try { n = decodeURIComponent(String(a.pathname || "").split("/").pop()); } catch (e) { n = ""; } }
    return n;
  }
  window.DSDl = { allow: allow, ask: ask };

  // скачивание из кода: a.download = …; a.click()
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute("download")) {
      if (!allow(nameOf(this))) return;
      this.__dsDlOk = true;              // этот же щелчок дальше не проверяем второй раз
    }
    return click.apply(this, arguments);
  };

  // щелчок по ссылке «Скачать» и по файлу переписки в программе для ПК — раньше остальных обработчиков
  window.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    var a = t.closest("a[download]");
    if (a) {
      if (a.__dsDlOk) { a.__dsDlOk = false; return; }
      if (!allow(nameOf(a))) { e.preventDefault(); e.stopImmediatePropagation(); }
      return;
    }
    var cf = window.DSDesktop && t.closest(".cf[data-fid]");      // программа для ПК сама качает файлы заказчиков (preload.js)
    if (cf) {
      var label = cf.getAttribute("data-name") || "Файл";
      if (wait("f:" + cf.getAttribute("data-fid"), label)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      recent["f:" + cf.getAttribute("data-fid")] = Date.now();
    }
  }, true);

  // один и тот же файл с моста, пока первый запрос не закончился, — одним запросом (10 щелчков по «PDF» — один документ)
  function wrapBlob() {
    var C = window.MPBC;
    if (!C || typeof C.blob !== "function" || C.blob.__dsDl) return !!(C && C.blob && C.blob.__dsDl);
    var orig = C.blob, going = {};
    C.blob = function (path) {
      if (going[path]) return going[path];
      var p = going[path] = orig.apply(this, arguments);
      var free = function () { delete going[path]; };
      p.then(free, free);
      return p;
    };
    C.blob.__dsDl = true;
    return true;
  }
  if (!wrapBlob()) document.addEventListener("DOMContentLoaded", wrapBlob);
})();
