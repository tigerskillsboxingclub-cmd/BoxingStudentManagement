const API_URL = 'https://script.google.com/macros/s/AKfycbzEeg3m8SGLt260S9RIK7wbt43tXxqwabrevLHS-sOv4sMnCOt--wO0-9E3Sx9X_y47uQ/exec';

/* ---------- CRUD API ---------- */
async function call(fn, ...args) {
  say('Loading…');
  const res = await fetch(API_URL, {method:'POST', body:JSON.stringify({fn, args})});
  const out = await res.json();
  say('');
  if (!out.ok) {
    if (out.error.startsWith('Session expired')) { sessionStorage.clear(); location.hash = ''; }
    throw new Error(out.error);
  }
  return out.data;
}
const tk = () => sessionStorage.token;
const API = {
  students: () => call('getStudents', tk()),
  student: id => call('getStudent', tk(), id),
  saveStudent: s => call('saveStudent', tk(), s),
  deleteStudent: id => call('deleteStudent', tk(), id),
  me: () => call('getMyProfile', tk()),
  tasks: id => call('getTasks', tk(), id),
  allTasks: () => call('getAllTasks', tk()),
  saveTasks: (id, list) => call('saveTasks', tk(), id, list),
  attendance: () => call('getAttendance', tk()),
  punch: type => call('punch', tk(), type),
  editAttendance: (d, id, i, o) => call('updateAttendance', tk(), d, id, i, o),
  deleteAttendance: (d, id) => call('deleteAttendance', tk(), d, id)
};

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
function say(t) { $('#msg').textContent = t; clearTimeout(say.t); if (t) say.t = setTimeout(() => $('#msg').textContent = '', 4000); }
addEventListener('unhandledrejection', e => say(e.reason.message));
const card = (title, body) => `<section class="card"><h2>${title}</h2>${body}</section>`;
const stat = (t, n, note = '') => card(t, `<span class="num">${n}</span><small>${note}</small>`);
const bar = (label, v, max) => `<div class="bar"><span>${esc(label)}</span><i style="--w:${max ? v / max * 100 : 0}%"></i><b>${v}</b></div>`;
const table = (head, rows) => `<div class="scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.join('') || `<tr><td colspan="${head.length}">No records yet.</td></tr>`}</table></div>`;
const yesNo = v => `<select class="done"><option${v === 'No' ? ' selected' : ''}>No</option><option${v === 'Yes' ? ' selected' : ''}>Yes</option></select>`;

const FIELDS = [['name','Name','Name'],['age','Age','Age','number'],['gender','Gender','Gender',['Male','Female','Other']],['dob','DOB','Date of birth','date'],['location','Location','Location'],['scar','Scar','Scar / identification'],['height','Height','Height (cm)','number'],['weight','Weight','Weight (kg)','number'],['sportName','SportName','Sport',['Boxing','Silambam','Kick Boxing','Fitness']],['education','Education','Education'],['phoneNumber','PhoneNumber','Phone','tel'],['parentPhone','ParentPhone','Parent phone','tel'],['coachName','CoachName','Coach'],['feesPayDate','FeesPayDate','Fees pay date','date'],['dueDate','DueDate','Due date','date'],['extendedDays','ExtendedDays','Extended days (optional)','number'],['username','Username','Username'],['password',null,'Password','password']];

/* ---------- Pages ---------- */
function login() {
  $('#app').innerHTML = `<form class="card login"><img src="logo.jfif" alt="Tiger boxer"><h1>Sign in</h1><label>Login as<select name="role"><option value="loginUser">Student</option><option value="loginAdmin">Admin</option></select></label><label>Username<input name="u" required></label><label>Password<input name="p" type="password" required></label><button>Login</button></form>`;
  $('form').onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements, s = await call(f.role.value, f.u.value, f.p.value);
    Object.assign(sessionStorage, s);
    location.hash = s.role === 'admin' ? 'dashboard' : 'me';
    route();
  };
}

async function dashboard() {
  const [st, tasks, att] = [await API.students(), await API.allTasks(), await API.attendance()];
  const done = tasks.filter(t => t.completed === 'Yes').length, pct = tasks.length ? Math.round(done / tasks.length * 100) : 0;
  const present = att.list.filter(a => a.date === att.today).length;
  const due = st.filter(s => s.DueDate && new Date(s.DueDate).getTime() + (+s.ExtendedDays || 0) * 864e5 <= new Date(att.today).getTime());
  const days = [...Array(7)].map((_, i) => new Date(Date.parse(att.today) - (6 - i) * 864e5).toISOString().slice(0, 10));
  $('#app').innerHTML = `<h1>Academy dashboard</h1><div class="grid stats">
  ${card('Task completion', `<div class="gauge" style="--p:${pct}">${pct}%</div>`)}
  ${stat('Total students', st.length)}${stat('Present today', present)}${stat('Absent today', Math.max(st.length - present, 0))}
  ${stat('Pending tasks', tasks.length - done)}${stat('Fees due', due.length, esc(due.map(s => s.Name).join(', ')))}</div>
  <div class="grid">${card('Attendance, last 7 days', days.map(d => bar(d.slice(5), att.list.filter(a => a.date === d).length, st.length)).join(''))}
  ${card('Completed tasks by student', st.map(s => { const m = tasks.filter(t => t.studentId === s.StudentID); return bar(s.Name, m.filter(t => t.completed === 'Yes').length, m.length); }).join('') || 'No students yet.')}</div>`;
}

async function students() {
  const list = await API.students();
  $('#app').innerHTML = `<h1>Students</h1><form class="card"><h2 id="ft">Add student</h2><div class="grid">${FIELDS.map(([k, , label, type = 'text']) => `<label>${label}${Array.isArray(type) ? `<select name="${k}">${type.map(o => `<option>${o}</option>`).join('')}</select>` : `<input name="${k}" type="${type}">`}</label>`).join('')}</div><input type="hidden" name="studentId"><p><button>Save student</button> <button type="reset" class="alt">Clear</button></p></form>` +
    card('All students', table(['Name','Sport','Phone','Coach','Due date','Actions'], list.map(s => `<tr><td>${esc(s.Name)}</td><td>${esc(s.SportName)}</td><td>${esc(s.PhoneNumber)}</td><td>${esc(s.CoachName)}</td><td>${esc(s.DueDate)}</td><td><a class="btn alt" href="#view/${esc(s.StudentID)}">View</a> <button data-e="${esc(s.StudentID)}">Edit</button> <button class="alt" data-d="${esc(s.StudentID)}">Delete</button></td></tr>`)));
  const f = $('form');
  f.onreset = () => { f.elements.studentId.value = ''; $('#ft').textContent = 'Add student'; };
  f.onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter; b.disabled = true;
    try { await API.saveStudent(Object.fromEntries(new FormData(f))); await students(); say('Student saved'); }
    finally { b.disabled = false; }
  };
  $$('[data-e]').forEach(b => b.onclick = () => {
    const s = list.find(x => x.StudentID === b.dataset.e);
    f.reset();
    FIELDS.forEach(([k, col]) => { if (col) f.elements[k].value = s[col]; });
    f.elements.studentId.value = s.StudentID;
    $('#ft').textContent = 'Edit student (empty password keeps the old one)';
    f.scrollIntoView({behavior:'smooth'});
  });
  $$('[data-d]').forEach(b => b.onclick = async () => { if (confirm('Delete this student?')) { await API.deleteStudent(b.dataset.d); students(); } });
}

async function view(id) {
  const s = await API.student(id), tasks = await API.tasks(id);
  const draw = () => {
    $('#app').innerHTML = `<h1>${esc(s.Name)}</h1>` +
      card('Details', `<div class="grid">${FIELDS.filter(f => f[1]).map(([, col, label]) => `<div><small>${label}</small><br><b>${esc(s[col]) || '-'}</b></div>`).join('')}</div>`) +
      card('Training tasks', table(['S.no','Step','Completed','Action'], tasks.map((t, i) => `<tr><td>${i + 1}</td><td><input class="step" value="${esc(t.steps)}"></td><td>${yesNo(t.completed)}</td><td><button class="alt" data-x="${i}">Delete</button></td></tr>`)) + '<p><button id="add" class="alt">Add step</button> <button id="save">Save tasks</button></p>');
    const read = () => $$('.step').forEach((x, i) => Object.assign(tasks[i], {steps:x.value, completed:$$('.done')[i].value}));
    $('#add').onclick = () => { read(); tasks.push({steps:'', completed:'No'}); draw(); };
    $$('[data-x]').forEach(b => b.onclick = () => { read(); tasks.splice(b.dataset.x, 1); draw(); say('Press Save tasks to keep this change'); });
    $('#save').onclick = async e => { read(); e.target.disabled = true; try { await API.saveTasks(id, tasks); await view(id); say('Tasks saved'); } finally { e.target.disabled = false; } };
  };
  draw();
}

async function attendance() {
  const st = await API.students(), att = await API.attendance();
  const name = id => st.find(s => s.StudentID === id)?.Name || id;
  const list = att.list.reverse();
  $('#app').innerHTML = '<h1>Attendance</h1>' + card('All records', table(['Date','Name','Punch in','Punch out','Actions'], list.map((a, i) => `<tr data-i="${i}"><td>${esc(a.date)}</td><td>${esc(name(a.studentId))}</td><td><input type="time" value="${esc(a.punchIn)}"></td><td><input type="time" value="${esc(a.punchOut)}"></td><td><button data-u>Update</button> <button class="alt" data-d>Delete</button></td></tr>`)));
  $$('tr[data-i]').forEach(r => {
    const a = list[r.dataset.i], [i, o] = r.querySelectorAll('input');
    r.querySelector('[data-u]').onclick = async () => { await API.editAttendance(a.date, a.studentId, i.value, o.value); say('Attendance updated'); };
    r.querySelector('[data-d]').onclick = async () => { if (confirm('Delete this record?')) { await API.deleteAttendance(a.date, a.studentId); attendance(); } };
  });
}

async function me() {
  const s = await API.me(), tasks = await API.tasks(s.StudentID), att = await API.attendance();
  const t = att.list.find(a => a.date === att.today);
  $('#app').innerHTML = `<h1>Welcome, ${esc(s.Name)}</h1>` +
    card("Today's attendance", `<p>Punch in: <b>${esc(t?.punchIn) || '-'}</b> &nbsp; Punch out: <b>${esc(t?.punchOut) || '-'}</b></p><button id="in" ${t ? 'disabled' : ''}>Punch in</button> <button id="out" ${!t?.punchIn || t.punchOut ? 'disabled' : ''}>Punch out</button>`) +
    card('My details', `<div class="grid">${[['Name','Name'],['Age','Age'],['DOB','Date of birth'],['PhoneNumber','Phone'],['CoachName','Coach'],['Location','Location']].map(([k, l]) => `<div><small>${l}</small><br><b>${esc(s[k]) || '-'}</b></div>`).join('')}</div>`) +
    card('My tasks', table(['S.no','Step','Completed'], tasks.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.steps)}</td><td>${esc(x.completed)}</td></tr>`))) +
    card('My attendance history', table(['Date','Punch in','Punch out'], att.list.reverse().map(a => `<tr><td>${esc(a.date)}</td><td>${esc(a.punchIn)}</td><td>${esc(a.punchOut) || '-'}</td></tr>`)));
  ['in','out'].forEach(type => $('#' + type).onclick = async e => { e.target.disabled = true; try { await API.punch(type); say('Attendance saved'); } finally { me(); } });
}

/* ---------- Router ---------- */
function route() {
  const [page, id] = location.hash.slice(1).split('/'), role = sessionStorage.role;
  const links = role === 'admin' ? [['dashboard','Dashboard'],['students','Students'],['attendance','Attendance']] : role ? [['me','My dashboard']] : [];
  $('#nav').innerHTML = links.map(([h, l]) => `<a href="#${h}" class="${page === h ? 'on' : ''}">${l}</a>`).join('') + (role ? '<a href="#logout">Logout</a>' : '');
  if (page === 'logout') { call('logout', tk()).catch(() => {}); sessionStorage.clear(); location.hash = ''; return; }
  if (!role) return login();
  if (role !== 'admin') return me();
  if (page === 'view') return view(id);
  return ({students, attendance}[page] || dashboard)();
}
onhashchange = route;
route();
