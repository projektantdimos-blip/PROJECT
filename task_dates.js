/* Согласование срока личного поручения. */
(function () {
  "use strict";
  const {api, E} = DS._ctx;
  let active;
  function button(task) {
    const uid = window.MPBC?.me?.id;
    return uid && task.assignee_id === uid && task.author_id && task.author_id !== uid && task.due && !task.visit_id && !task.done
      ? '<button type="button" class="btn ghost sm" data-task-dates="' + Number(task.id) + '">Предложить дату</button>' : "";
  }
  async function open(id) {
    if (active) return;
    const modal = document.createElement("dialog");
    active = modal;
    modal.style.cssText = "width:min(580px,94vw);max-height:85vh;border:0;border-radius:12px;padding:20px";
    modal.setAttribute("aria-label", "Согласование сроков");
    modal.innerHTML = '<header><button type="button" style="float:right" aria-label="Закрыть">×</button><h2>Согласование сроков</h2></header><main>Загрузка…</main><p role="status" aria-live="polite"></p>';
    const main = modal.querySelector("main"), status = modal.querySelector("[role=status]");
    modal.querySelector("header button").onclick = () => modal.close();
    let rows = [], changed = false;
    async function refresh() {
      rows = await api("/task-dates");
      if (id) rows = rows.filter(t => t.id === id);
      main.innerHTML = rows.map(t => {
        const mine = t.assignee_id === MPBC.me.id;
        const actions = mine
          ? '<label>Встречная дата <input type="date" name="day" required value="' + E(t.proposed || "") + '"></label> <button class="btn primary sm" value="propose">Предложить дату</button>'
          : '<button class="btn primary sm" value="accept">Согласовать</button> <button class="btn ghost sm" value="decline">Оставить прежний срок</button>';
        return '<form data-id="' + t.id + '" style="padding:12px 0;border-bottom:1px solid #ddd"><b>' + E(t.title) + '</b><p>' + (mine ? 'Поставил: ' + E(t.author) : 'Исполнитель: ' + E(t.assignee)) + '</p><p>Действующий срок: ' + E(t.due) + (t.proposed ? ' · Предложено: ' + E(t.proposed) : '') + '</p>' + actions + '</form>';
      }).join("") || (id ? "Предложение для этой задачи больше недоступно." : "Поручений для согласования срока нет.");
    }
    modal.onsubmit = async e => {
      e.preventDefault();
      const f = e.target, t = rows.find(row => row.id === Number(f.dataset.id));
      const action = e.submitter?.value || "propose";
      const buttons = Array.from(f.querySelectorAll("button"));
      buttons.forEach(b => b.disabled = true);
      try {
        await api("/task-dates/" + t.id, {action, original:t.due, request_id:t.request_id, day:f.elements.day?.value || ""});
        changed = true;
        await refresh();
        status.textContent = action === "propose" ? "Предложение отправлено постановщику." : action === "accept" ? "Новый срок согласован." : "Сохранён прежний срок.";
      } catch (error) {
        status.textContent = String(error);
        buttons.forEach(b => b.disabled = false);
      }
    };
    modal.onclose = () => {
      modal.remove();
      active = null;
      if (changed) location.reload();
    };
    document.body.append(modal);
    modal.showModal();
    try { await refresh(); } catch (error) { main.textContent = String(error); }
  }
  function fromLink() {
    if (location.hash === "#/today?task-dates" && window.MPBC?.me?.id) {
      history.replaceState(null, "", "#/today");
      open();
    }
  }
  document.addEventListener("click", e => {
    const trigger = e.target.closest("[data-task-dates]");
    if (trigger) { e.stopPropagation(); open(Number(trigger.dataset.taskDates)); }
  }, true);
  window.addEventListener("hashchange", fromLink);
  if (window.MPBC) {
    for (const event of ["ready", "login"]) MPBC.on(event, fromLink);
    MPBC.on("logout", () => { if (active) active.close(); });
  }
  window.DSTaskDates = {button, open};
  fromLink();
})();
