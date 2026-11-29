/* Shared dialog shell for the Today role screens. Supplied field markup is escaped by each renderer. */
window.todayDialog = function ({title, subtitle = "", fields, submitLabel, onSubmit, role, setup}) {
  const dialog = document.createElement("dialog");
  dialog.className = "td-modal";
  dialog.dataset.role = role;
  dialog.setAttribute("aria-label", title);
  dialog.innerHTML = '<form><header><div><h3></h3><p></p></div><button type="button" data-dismiss aria-label="Закрыть">×</button></header>' +
    '<div class="td-modal-body">' + fields + '<p role="alert"></p></div><footer><button type="button" data-dismiss>Отмена</button><button type="submit"></button></footer></form>';
  const form = dialog.querySelector("form");
  form.querySelector("h3").textContent = title;
  form.querySelector("header p").textContent = subtitle;
  const submit = form.querySelector("[type=submit]");
  submit.textContent = submitLabel;
  dialog.querySelectorAll("[data-dismiss]").forEach(button => button.onclick = () => dialog.close());
  dialog.onclose = () => dialog.remove();
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    try { await onSubmit(Object.fromEntries(new FormData(form))); dialog.close(); }
    catch (error) { form.querySelector("[role=alert]").textContent = error.message || String(error); }
    finally { submit.disabled = false; }
  };
  document.body.appendChild(dialog);
  if (setup) setup(form);
  dialog.showModal();
  return dialog;
};
