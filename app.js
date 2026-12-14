// СтройКанбан — трекер операционных задач. Данные хранятся в localStorage.
(function () {
  'use strict';

  const KEY = 'stroykanban_v1';
  const SESSION = 'stroykanban_session';

  const STATUSES = [
    { id: 'new', name: 'Новая' },
    { id: 'progress', name: 'В работе' },
    { id: 'review', name: 'На проверке' },
    { id: 'later', name: 'Отложена' },
    { id: 'done', name: 'Готово' }
  ];
  const DEPTS = ['Проектная документация', 'Согласование', 'Строители', 'Геодезисты', 'Бухгалтерия'];
  const ROLES = { admin: 'Администратор', manager: 'Руководитель', employee: 'Сотрудник' };
  const PRIORITIES = { low: 'Низкий', mid: 'Средний', high: 'Высокий' };

  // ---------- Данные ----------
  function seed() {
    const users = [
      { id: 1, name: 'Ольга Смирнова', role: 'admin', dept: 'Бухгалтерия' },
      { id: 2, name: 'Дмитрий Волков', role: 'manager', dept: 'Проектная документация' },
      { id: 3, name: 'Ирина Петрова', role: 'employee', dept: 'Проектная документация' },
      { id: 4, name: 'Сергей Козлов', role: 'employee', dept: 'Согласование' },
      { id: 5, name: 'Анна Морозова', role: 'employee', dept: 'Геодезисты' },
      { id: 6, name: 'Павел Новиков', role: 'employee', dept: 'Строители' }
    ];
    const objects = [
      { id: 1, name: 'ЖК «Северный», корпус 3' },
      { id: 2, name: 'Торговый центр «Галерея»' },
      { id: 3, name: 'Склад, ул. Заводская, 14' }
    ];
    const t = (id, title, objectId, dept, status, assigneeId, due, priority, desc) =>
      ({ id, title, objectId, dept, status, assigneeId, due, priority, desc: desc || '', comments: [] });
    const tasks = [
      t(1, 'Разработать раздел АР корпуса 3', 1, 'Проектная документация', 'progress', 3, '2026-12-16', 'high', 'Чертежи 1–9 этажей, согласовать с конструкторами.'),
      t(2, 'Спецификация материалов на 2 очередь', 1, 'Проектная документация', 'new', 3, '2026-12-22', 'mid'),
      t(3, 'Получить ТУ на электроснабжение', 1, 'Согласование', 'review', 4, '2026-12-10', 'high'),
      t(4, 'Согласование фасадных решений', 2, 'Согласование', 'progress', 4, '2026-12-19', 'mid'),
      t(5, 'Топосъёмка площадки под склад', 3, 'Геодезисты', 'done', 5, '2026-12-05', 'high'),
      t(6, 'Вынос осей в натуру, корпус 3', 1, 'Геодезисты', 'new', 5, '2026-12-18', 'mid'),
      t(7, 'Монтаж перекрытий 4 этажа', 1, 'Строители', 'progress', 6, '2026-12-21', 'high'),
      t(8, 'Демонтаж перегородок в ТЦ', 2, 'Строители', 'new', 6, '2026-12-15', 'low'),
      t(9, 'Акт КС-2 за ноябрь по складу', 3, 'Бухгалтерия', 'later', 1, '2026-12-25', 'mid'),
      t(10, 'Заявка на бетон для 2 очереди', 1, 'Бухгалтерия', 'new', 1, '2026-12-12', 'high'),
      t(11, 'Проверить смету ТЦ, раздел ОВ', 2, 'Бухгалтерия', 'review', 1, '2026-12-20', 'low'),
      t(12, 'Обмеры помещений после демонтажа', 2, 'Геодезисты', 'new', 5, '2026-12-24', 'low')
    ];
    return { users, objects, tasks, seq: 13 };
  }

  let db = load();
  let session = Number(localStorage.getItem(SESSION)) || null;
  let filters = { object: '', dept: '', user: '' };

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : seed();
    } catch (e) {
      return seed();
    }
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); }

  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const user = () => db.users.find((u) => u.id === session) || null;
  const byId = (list, id) => list.find((x) => x.id === Number(id));
  const initials = (name) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const fmtDate = (iso) => {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${d}.${m}.${y}`;
  };
  const isOverdue = (task) => task.due && task.status !== 'done' && task.due < new Date().toISOString().slice(0, 10);

  // ---------- Права ----------
  function can(action, task) {
    const u = user();
    if (!u) return false;
    const own = task && task.assigneeId === u.id;
    switch (action) {
      case 'createTask': return u.role !== 'employee';
      case 'editTask': return u.role !== 'employee';
      case 'deleteTask': return u.role === 'admin';
      case 'manageUsers': return u.role === 'admin';
      case 'moveTask': return u.role !== 'employee' || own;
      case 'comment': return true;
      default: return false;
    }
  }

  function notice(text) {
    const el = $('#notice');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(notice.timer);
    notice.timer = setTimeout(() => el.classList.add('hidden'), 3500);
  }

  // ---------- Вход ----------
  function renderLogin() {
    const list = $('#userList');
    list.innerHTML = '';
    db.users.forEach((u) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'user-pick';
      b.innerHTML = `<span class="avatar">${esc(initials(u.name))}</span>
        <span><strong>${esc(u.name)}</strong><br><span class="role-tag">${ROLES[u.role]} · ${esc(u.dept)}</span></span>`;
      b.onclick = () => {
        session = u.id;
        localStorage.setItem(SESSION, String(u.id));
        showApp();
      };
      list.appendChild(b);
    });
  }

  function showApp() {
    $('#login').classList.toggle('hidden', !!user());
    $('#app').classList.toggle('hidden', !user());
    if (!user()) { renderLogin(); return; }
    const u = user();
    $('#userChip').innerHTML = `<span class="avatar">${esc(initials(u.name))}</span> ${esc(u.name)} <span class="role-tag">${ROLES[u.role]}</span>`;
    $('#btnNewTask').classList.toggle('hidden', !can('createTask'));
    $('#btnTeam').classList.toggle('hidden', !can('manageUsers'));
    renderFilters();
    renderBoard();
  }

  function logout() {
    session = null;
    localStorage.removeItem(SESSION);
    showApp();
  }

  // ---------- Фильтры ----------
  function fillSelect(sel, items, label) {
    sel.innerHTML = `<option value="">${label}</option>` + items.map((i) => `<option value="${esc(i.id)}">${esc(i.name)}</option>`).join('');
  }

  function renderFilters() {
    fillSelect($('#fObject'), db.objects, 'Все объекты');
    fillSelect($('#fDept'), DEPTS.map((d) => ({ id: d, name: d })), 'Все отделы');
    fillSelect($('#fUser'), db.users, 'Все исполнители');
    $('#fObject').value = filters.object;
    $('#fDept').value = filters.dept;
    $('#fUser').value = filters.user;
  }

  function visibleTasks() {
    return db.tasks.filter((t) =>
      (!filters.object || t.objectId === Number(filters.object)) &&
      (!filters.dept || t.dept === filters.dept) &&
      (!filters.user || t.assigneeId === Number(filters.user)));
  }

  // ---------- Доска ----------
  function cardHtml(t) {
    const obj = byId(db.objects, t.objectId);
    const asg = byId(db.users, t.assigneeId);
    return `<div class="card ${can('moveTask', t) ? '' : 'locked'}" draggable="${can('moveTask', t)}" data-id="${t.id}">
      <div class="card-title">${esc(t.title)}</div>
      <div class="card-meta">
        ${obj ? `<span class="tag object">${esc(obj.name)}</span>` : ''}
        <span class="tag dept">${esc(t.dept)}</span>
        <span class="tag prio-${t.priority}">${PRIORITIES[t.priority]}</span>
      </div>
      <div class="card-foot">
        <span class="tag ${isOverdue(t) ? 'overdue' : ''}">${t.due ? fmtDate(t.due) : 'без срока'}</span>
        <span class="avatar" title="${asg ? esc(asg.name) : 'Не назначен'}">${asg ? esc(initials(asg.name)) : '—'}</span>
      </div>
    </div>`;
  }

  function renderBoard() {
    const board = $('#board');
    const tasks = visibleTasks();
    board.innerHTML = STATUSES.map((s) => {
      const list = tasks.filter((t) => t.status === s.id);
      return `<section class="column" data-status="${s.id}">
        <div class="column-head"><h2>${s.name}</h2><span class="count">${list.length}</span></div>
        <div class="column-body">${list.map(cardHtml).join('') || '<div class="empty-col">Нет задач</div>'}</div>
      </section>`;
    }).join('');
    $('#boardInfo').textContent = `Показано ${tasks.length} из ${db.tasks.length} задач`;
    bindCards(board);
  }

  function bindCards(root) {
    root.querySelectorAll('.card').forEach((el) => {
      const id = Number(el.dataset.id);
      const t = byId(db.tasks, id);
      el.onclick = () => openTask(t);
      el.ondragstart = (e) => {
        e.dataTransfer.setData('text/plain', String(id));
        el.classList.add('dragging');
      };
      el.ondragend = () => el.classList.remove('dragging');
    });
    root.querySelectorAll('.column').forEach((col) => {
      col.ondragover = (e) => { e.preventDefault(); col.classList.add('over'); };
      col.ondragleave = () => col.classList.remove('over');
      col.ondrop = (e) => {
        e.preventDefault();
        col.classList.remove('over');
        const t = byId(db.tasks, Number(e.dataTransfer.getData('text/plain')));
        if (t && can('moveTask', t)) {
          t.status = col.dataset.status;
          save();
          renderBoard();
        }
      };
    });
  }

  // ---------- Задача ----------
  let openedId = null;

  function openTask(t) {
    openedId = t.id;
    const editable = can('editTask', t);
    const f = $('#taskForm');
    fillSelect(f.objectId, db.objects, '—');
    fillSelect(f.assigneeId, db.users, 'Не назначен');
    f.dept.innerHTML = DEPTS.map((d) => `<option>${esc(d)}</option>`).join('');
    f.status.innerHTML = STATUSES.map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
    f.id.value = t.id;
    f.title.value = t.title;
    f.desc.value = t.desc;
    f.objectId.value = t.objectId;
    f.dept.value = t.dept;
    f.assigneeId.value = t.assigneeId || '';
    f.due.value = t.due || '';
    f.priority.value = t.priority;
    f.status.value = t.status;
    ['title', 'desc', 'objectId', 'dept', 'assigneeId', 'due', 'priority', 'status'].forEach((n) => { f[n].disabled = !editable; });
    $('#taskSave').classList.toggle('hidden', !editable);
    $('#btnDelete').classList.toggle('hidden', !can('deleteTask', t));
    renderComments(t);
    $('#taskModal').classList.remove('hidden');
  }

  function closeModal(m) { m.classList.add('hidden'); }

  function upsertTask(data) {
    const id = Number(data.id);
    const fields = {
      title: data.title.trim(),
      desc: data.desc.trim(),
      objectId: Number(data.objectId),
      dept: data.dept,
      assigneeId: data.assigneeId ? Number(data.assigneeId) : null,
      due: data.due,
      priority: data.priority
    };
    if (id) {
      const t = byId(db.tasks, id);
      if (!t || !can('editTask', t)) return notice('Недостаточно прав');
      Object.assign(t, fields, { status: data.status });
    } else {
      const t = Object.assign({ id: db.seq++, status: data.status || 'new', comments: [] }, fields);
      db.tasks.push(t);
    }
    save();
    closeModal($('#taskModal'));
    renderBoard();
  }

  function renderComments(t) {
    $('#commentList').innerHTML = t.comments.map((c) => {
      const a = byId(db.users, c.authorId);
      return `<div class="comment"><span class="comment-author">${a ? esc(a.name) : '—'}</span><span class="comment-date">${esc(c.date)}</span><p>${esc(c.text)}</p></div>`;
    }).join('') || '<p class="muted">Комментариев пока нет</p>';
  }

  function addComment(text) {
    const t = byId(db.tasks, openedId);
    if (!t) return;
    t.comments.push({ authorId: session, text, date: new Date().toLocaleString('ru-RU') });
    save();
    renderComments(t);
  }

  // ---------- Команда ----------
  function renderTeam() {
    $('#teamTable').innerHTML = '<tr><th>Сотрудник</th><th>Роль</th><th>Отдел</th></tr>' +
      db.users.map((u) => `<tr><td>${esc(u.name)}</td><td>${ROLES[u.role]}</td><td>${esc(u.dept)}</td></tr>`).join('');
  }

  function addUser(data) {
    db.users.push({ id: Math.max(0, ...db.users.map((u) => u.id)) + 1, name: data.name.trim(), role: data.role, dept: data.dept });
    save();
    renderTeam();
    renderFilters();
  }

  // ---------- События ----------
  function bind() {
    ['fObject', 'fDept', 'fUser'].forEach((id) => {
      $('#' + id).onchange = (e) => {
        const key = { fObject: 'object', fDept: 'dept', fUser: 'user' }[id];
        filters[key] = e.target.value;
        renderBoard();
      };
    });
    $('#btnResetFilters').onclick = () => {
      filters = { object: '', dept: '', user: '' };
      renderFilters();
      renderBoard();
    };
    $('#btnNewTask').onclick = () => openTask({ id: 0, title: '', desc: '', objectId: db.objects[0].id, dept: DEPTS[0], assigneeId: null, due: '', priority: 'mid', status: 'new', comments: [] });
    $('#btnTeam').onclick = () => { renderTeam(); $('#teamModal').classList.remove('hidden'); };
    $('#btnLogout').onclick = logout;
    $('#btnSeed').onclick = (e) => {
      e.preventDefault();
      db = seed();
      save();
      renderFilters();
      renderBoard();
      notice('Демо-данные восстановлены');
    };
    document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => closeModal(b.closest('.modal')); });
    document.querySelectorAll('.modal').forEach((m) => { m.onclick = (e) => { if (e.target === m) closeModal(m); }; });

    $('#taskForm').onsubmit = (e) => { e.preventDefault(); upsertTask(Object.fromEntries(new FormData(e.target))); };
    $('#btnDelete').onclick = () => {
      const t = byId(db.tasks, openedId);
      if (!t || !can('deleteTask', t)) return;
      if (!window.confirm(`Удалить задачу «${t.title}»?`)) return;
      db.tasks = db.tasks.filter((x) => x.id !== t.id);
      save();
      closeModal($('#taskModal'));
      renderBoard();
      notice('Задача удалена');
    };
    $('#commentForm').onsubmit = (e) => {
      e.preventDefault();
      const input = e.target.text;
      if (input.value.trim()) { addComment(input.value.trim()); input.value = ''; }
    };
    $('#userForm').dept.innerHTML = DEPTS.map((d) => `<option>${esc(d)}</option>`).join('');
    $('#userForm').onsubmit = (e) => { e.preventDefault(); addUser(Object.fromEntries(new FormData(e.target))); e.target.reset(); };
  }

  // Первый запуск: если БД ещё не сохраняли — сохраняем демо-данные
  if (!localStorage.getItem(KEY)) save();
  bind();
  showApp();
})();
