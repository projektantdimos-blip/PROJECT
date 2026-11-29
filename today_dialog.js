/* Shared dialog shell for the Today role screens. Supplied field markup is escaped by each renderer. */
window.todayDialog = function ({title, subtitle = "", fields, submitLabel, dismissLabel = "Отмена", onSubmit, role, setup}) {
  const dialog = document.createElement("dialog");
  dialog.className = "td-modal";
  dialog.dataset.role = role;
  dialog.setAttribute("aria-label", title);
  dialog.innerHTML = '<form><header><div><h3></h3><p></p></div><button type="button" data-dismiss aria-label="Закрыть">✕</button></header>' +
    '<div class="td-modal-body">' + fields + '<p role="alert"></p></div><footer><button type="button" data-dismiss>Отмена</button><button type="submit"></button></footer></form>';
  const form = dialog.querySelector("form");
  form.querySelector("h3").textContent = title;
  form.querySelector("header p").textContent = subtitle;
  // Preserve native label association while styling the required marker as in the HTML.
  for(const label of form.querySelectorAll("label,legend")){
    for(const text of Array.from(label.childNodes)){
      if(text.nodeType!==Node.TEXT_NODE || !text.textContent.trim() || label.querySelector("input[type=radio]"))continue;
      const span=document.createElement("span"), value=text.textContent.trim();
      span.textContent=value.replace(/\s*\*$/, "");
      if(value.endsWith("*")){const marker=document.createElement("i");marker.className="required";marker.textContent=" *";span.append(marker);}
      text.replaceWith(span);
    }
  }
  const submit = form.querySelector("[type=submit]");
  submit.textContent = submitLabel;
  form.querySelector("footer [data-dismiss]").textContent=dismissLabel;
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

window.todayQuestionDialog = function(role, task, later, save) {
  const who=task.author || "коллега";
  const placeholders={sales:"Например: уточню у клиента площадь и перезвоню", designer:"Например: доделаю раздел СПС+СОУЭ и посмотрю, отвечу после обеда", design:"Например: нужно посмотреть нормы по кабель-каналу, отвечу после обеда"};
  const common={role,subtitle:task.title};
  const answers={sales:"Например: клиенту обещал 10 рабочих дней, предупрежу о сдвиге",design:"например: делает Оля, исправим к 03.12",designer:"например: осталась ВПВ, сдам завтра до 12:00"};
  if(!later)return todayDialog({...common,title:"Ответ · "+who,
    fields:'<label>Ваш ответ *<textarea required name="text" maxlength="1000" placeholder="'+answers[role]+'"></textarea></label><div class="hint">Ответ получит сотрудник, который задал вопрос.</div>',
    submitLabel:"Отправить ответ",onSubmit:save});
  const now=new Date();
  function times(day,hours){
    return hours.map(minutes=>{
      const d=new Date(now);d.setDate(d.getDate()+day);d.setHours(Math.floor(minutes/60),minutes%60,0,0);
      if(d<=now)return "";
      const label=(day?"завтра ":"сегодня ")+d.toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"});
      return '<option value="'+Math.floor(d.getTime()/1000)+'">'+label+'</option>';
    }).join("");
  }
  const today=Array.from({length:(role==="sales"?37:39)},(_,i)=>i*30);
  const tomorrow=role==="sales"?[600]:role==="design"?[540,600,660,720,840,960]:[540,600,720,840];
  return todayDialog({...common,title:"Отвечу позже · "+who,
    fields:'<label>Отвечу до *<select required name="until"><option value="">— выберите —</option><optgroup label="Сегодня">'+times(0,today)+'</optgroup><optgroup label="Завтра">'+times(1,tomorrow)+'</optgroup>'+
      (role==="design"?'<option value="other">Другая дата и время…</option>':'')+'</select></label><label hidden>Дата и время *<input name="custom" type="datetime-local" disabled></label>'+
      '<label>Комментарий<textarea name="comment" maxlength="300" placeholder="'+placeholders[role]+'"></textarea></label><div class="hint">Выберите время в своём часовом поясе. Автор вопроса увидит срок и комментарий. После срока обещание будет выделено красным.</div>',
    setup(form){form.elements.until.onchange=()=>{const custom=form.elements.custom,show=form.elements.until.value==="other";custom.disabled=!show;custom.required=show;custom.parentElement.hidden=!show;};},
    submitLabel:"Сообщить срок ответа",onSubmit:v=>save({until:v.until==="other"?Math.floor(new Date(v.custom).getTime()/1000):Number(v.until),comment:v.comment})});
};

window.todayColleagueDialog = function(role, users, projects, save) {
  const dialog=todayDialog({role,title:"Передать вопрос коллеге",subtitle:"Получатель увидит вопрос в своём окне «Сегодня».",
    fields:'<label>Кому *<select name="to" required><option value="">— выберите —</option></select></label><label>По какому проекту<select name="oid"><option value="0">— не по проекту —</option></select></label>'+
      '<label hidden>Тема *<select name="topic" disabled><option value="">— выберите —</option></select></label>'+
      '<label>Вопрос *<textarea name="text" required maxlength="500" placeholder="Коротко и по делу: что нужно узнать"></textarea></label><div class="hint">Коллега получит вопрос задачей в «Сегодня», норма ответа до 2 часов.</div>',
    setup(form){
      const f=form.elements;
      for(const u of users)f.to.add(new Option(u.name,u.id));
      for(const p of new Map(projects.map(p=>[p.id,p])).values())f.oid.add(new Option("№"+p.number+" "+(p.object||""),p.id));
      for(const topic of ["ТЗ и исходные данные","Замечания заказчика","Уточнить у заказчика","Сроки заказчика","Ход проекта","Другое"])f.topic.add(new Option(topic,topic));
      f.to.onchange=()=>{const pol=users.find(u=>u.id===Number(f.to.value))?.position==="ops";f.topic.disabled=!pol;f.topic.required=pol;f.topic.parentElement.hidden=!pol;};
    },
    submitLabel:"Отправить",onSubmit:v=>save({...v,to:Number(v.to),oid:Number(v.oid)})});
  return dialog;
};
