const CONFIG = {
  spreadsheetName: 'Tiger Sports Academy Database',
  adminUsername: 'admin',
  initialAdminPassword: 'Tiger@12345'
};

const STUDENT_HEADERS = [
  'StudentID','Name','Age','Gender','DOB','Location','Scar','Height','Weight',
  'SportName','Education','PhoneNumber','ParentPhone','CoachName','FeesPayDate',
  'DueDate','ExtendedDays','Username','PasswordSalt','PasswordHash','CreatedAt','UpdatedAt'
];
const TASK_HEADERS = ['TaskID','StudentID','SNo','Steps','Completed','UpdatedAt'];

// Run this function once from the Apps Script editor.
function initializeSystem() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Create/open a Google Spreadsheet and open Extensions > Apps Script.');
  ensureSheet_(ss, 'Students', STUDENT_HEADERS);
  ensureSheet_(ss, 'Tasks', TASK_HEADERS);
  ensureSheet_(ss, 'Admin', ['Key','Value']);
  ensureSheet_(ss, 'Attendance', ['Date','StudentID','PunchIn','PunchOut']);
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ADMIN_SALT')) {
    const salt = Utilities.getUuid();
    props.setProperty('ADMIN_USERNAME', CONFIG.adminUsername);
    props.setProperty('ADMIN_SALT', salt);
    props.setProperty('ADMIN_HASH', hash_(CONFIG.initialAdminPassword, salt));
  }
  return 'Setup complete. Admin username: ' + (props.getProperty('ADMIN_USERNAME') || CONFIG.adminUsername);
}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) sh.appendRow(headers);
  else {
    const existing = sh.getRange(1,1,1,Math.max(sh.getLastColumn(), headers.length)).getValues()[0];
    headers.forEach((h,i) => { if (existing[i] !== h) sh.getRange(1,i+1).setValue(h); });
  }
}

function loginAdmin(username, password) {
  const p = PropertiesService.getScriptProperties();
  const salt = p.getProperty('ADMIN_SALT');
  if (!salt || username !== p.getProperty('ADMIN_USERNAME') ||
      hash_(password, salt) !== p.getProperty('ADMIN_HASH')) {
    throw new Error('Invalid admin username or password.');
  }
  return createSession_('admin', 'admin');
}

function loginUser(username, password) {
  const sh = getSheet_('Students');
  const values = sh.getDataRange().getValues();
  const headers = values.shift();
  const ix = indexMap_(headers);
  const row = values.find(r => String(r[ix.Username]).toLowerCase() === String(username).toLowerCase());
  if (!row || !row[ix.PasswordSalt] || hash_(password, row[ix.PasswordSalt]) !== row[ix.PasswordHash]) {
    throw new Error('Invalid username or password.');
  }
  return createSession_('user', String(row[ix.StudentID]));
}

function createSession_(role, id) {
  const token = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('session_' + token, JSON.stringify({role, id}), 21600);
  return {token, role};
}

function getSession_(token, requiredRole) {
  const raw = CacheService.getScriptCache().get('session_' + token);
  if (!raw) throw new Error('Session expired. Please login again.');
  const session = JSON.parse(raw);
  if (requiredRole && session.role !== requiredRole) throw new Error('Access denied.');
  return session;
}

function logout(token) {
  if (token) CacheService.getScriptCache().remove('session_' + token);
  return true;
}

function getStudents(token) {
  getSession_(token, 'admin');
  const sh = getSheet_('Students'), data = sh.getDataRange().getValues();
  const headers = data.shift(), ix = indexMap_(headers);
  return data.filter(r => r[ix.StudentID]).map(r => studentObject_(r, ix));
}

function getStudent(token, studentId) {
  getSession_(token, 'admin');
  const s = findStudent_(studentId);
  if (!s) throw new Error('Student not found.');
  return s;
}

function saveStudent(token, input) {
  getSession_(token, 'admin');
  validateStudent_(input);
  const sh = getSheet_('Students');
  const data = sh.getDataRange().getValues();
  const headers = data[0], ix = indexMap_(headers);
  const now = new Date();
  const isUpdate = !!input.studentId;
  let rowNo = -1, old = null;
  if (isUpdate) {
    for (let i=1;i<data.length;i++) if (String(data[i][ix.StudentID]) === String(input.studentId)) { rowNo=i+1; old=data[i]; break; }
    if (rowNo < 0) throw new Error('Student not found.');
  }
  const username = String(input.username || '').trim();
  if (!username) throw new Error('Username is required.');
  const duplicate = data.slice(1).some((r,i) => String(r[ix.Username]).toLowerCase() === username.toLowerCase() && (!isUpdate || String(r[ix.StudentID]) !== String(input.studentId)));
  if (duplicate) throw new Error('Username already exists. Choose another username.');
  const id = isUpdate ? input.studentId : 'STU-' + Utilities.getUuid().slice(0,8).toUpperCase();
  const salt = isUpdate ? old[ix.PasswordSalt] : Utilities.getUuid();
  let passwordHash = isUpdate ? old[ix.PasswordHash] : '';
  if (input.password) passwordHash = hash_(input.password, salt);
  if (!isUpdate && !input.password) throw new Error('Set a password for the new student.');
  const obj = {
    StudentID:id, Name:String(input.name).trim(), Age:Number(input.age), Gender:input.gender,
    DOB:input.dob, Location:input.location, Scar:input.scar, Height:input.height, Weight:input.weight,
    SportName:input.sportName, Education:input.education, PhoneNumber:input.phoneNumber,
    ParentPhone:input.parentPhone, CoachName:input.coachName, FeesPayDate:input.feesPayDate,
    DueDate:input.dueDate, ExtendedDays:input.extendedDays || '', Username:username,
    PasswordSalt:salt, PasswordHash:passwordHash,
    CreatedAt:isUpdate ? old[ix.CreatedAt] : now, UpdatedAt:now
  };
  const row = headers.map(h => obj[h] !== undefined ? obj[h] : '');
  if (isUpdate) sh.getRange(rowNo,1,1,row.length).setValues([row]);
  else sh.appendRow(row);
  return {success:true, studentId:id};
}

function deleteStudent(token, studentId) {
  getSession_(token, 'admin');
  const sh = getSheet_('Students'), data = sh.getDataRange().getValues();
  const ix = indexMap_(data[0]);
  for (let i=data.length-1;i>=1;i--) if (String(data[i][ix.StudentID]) === String(studentId)) sh.deleteRow(i+1);
  const tasks = getSheet_('Tasks'), td = tasks.getDataRange().getValues();
  for (let i=td.length-1;i>=1;i--) if (String(td[i][1]) === String(studentId)) tasks.deleteRow(i+1);
  return true;
}

function getTasks(token, studentId) {
  const session = getSession_(token);
  if (session.role === 'user' && session.id !== String(studentId)) throw new Error('You can only view your own tasks.');
  if (session.role !== 'user' && session.role !== 'admin') throw new Error('Access denied.');
  const sh = getSheet_('Tasks'), data = sh.getDataRange().getValues();
  return data.slice(1).filter(r => String(r[1]) === String(studentId)).map(r => ({
    taskId:r[0], studentId:r[1], sNo:r[2], steps:r[3], completed:r[4] || 'No'
  }));
}

function saveTasks(token, studentId, tasks) {
  getSession_(token, 'admin');
  const sh = getSheet_('Tasks'), data = sh.getDataRange().getValues();
  for (let i=data.length-1;i>=1;i--) if (String(data[i][1]) === String(studentId)) sh.deleteRow(i+1);
  (tasks || []).forEach((t,i) => {
    const step = String(t.steps || '').trim();
    if (step) sh.appendRow([t.taskId || 'TSK-' + Utilities.getUuid().slice(0,8), studentId, i+1, step, t.completed === 'Yes' ? 'Yes' : 'No', new Date()]);
  });
  return true;
}

function getMyProfile(token) {
  const session = getSession_(token, 'user');
  const s = findStudent_(session.id);
  if (!s) throw new Error('Student profile not found.');
  return s;
}

function findStudent_(studentId) {
  const sh = getSheet_('Students'), data = sh.getDataRange().getValues();
  const ix = indexMap_(data[0]);
  const row = data.slice(1).find(r => String(r[ix.StudentID]) === String(studentId));
  return row ? studentObject_(row, ix) : null;
}

function studentObject_(r, ix) {
  const out = {};
  ['StudentID','Name','Age','Gender','DOB','Location','Scar','Height','Weight','SportName','Education','PhoneNumber','ParentPhone','CoachName','FeesPayDate','DueDate','ExtendedDays','Username'].forEach(k => out[k] = r[ix[k]] instanceof Date ? Utilities.formatDate(r[ix[k]], Session.getScriptTimeZone(), 'yyyy-MM-dd') : r[ix[k]]);
  return out;
}
function validateStudent_(x) {
  ['name','age','gender','dob','location','sportName','phoneNumber','coachName','username'].forEach(k => { if (!String(x[k] || '').trim()) throw new Error('Please fill the required field: ' + k); });
}
function indexMap_(headers) { const o={}; headers.forEach((h,i)=>o[h]=i); return o; }
function getSheet_(name) { const sh=SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name); if(!sh) throw new Error('Run initializeSystem() first. Missing sheet: '+name); return sh; }
function hash_(value, salt) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + String(value), Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}

// ===== Web API (called from app.js) =====
const TZ = 'Asia/Kolkata';
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const q = JSON.parse(e.postData.contents);
    const api = {loginAdmin, loginUser, logout, getStudents, getStudent, saveStudent, deleteStudent,
      getTasks, saveTasks, getAllTasks, getMyProfile, punch, getAttendance, updateAttendance, deleteAttendance};
    if (!api.hasOwnProperty(q.fn)) throw new Error('Unknown request');
    const args = q.args || [];
    if (q.fn === 'saveStudent') Object.keys(args[1]).forEach(k => { if (k !== 'password') args[1][k] = safe_(args[1][k]); });
    if (q.fn === 'saveTasks') args[2].forEach(t => t.steps = safe_(t.steps));
    return json_({ok:true, data:api[q.fn].apply(null, args)});
  } catch (err) {
    return json_({ok:false, error:err.message});
  } finally { lock.releaseLock(); }
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function safe_(v) { return /^[=+@]/.test(String(v)) ? "'" + v : v; }

function getAllTasks(token) {
  getSession_(token, 'admin');
  return getSheet_('Tasks').getDataRange().getValues().slice(1).map(r => ({studentId:r[1], completed:r[4] || 'No'}));
}
function rows_() { return getSheet_('Attendance').getDataRange().getDisplayValues(); }
function findDay_(date, id) {
  const d = rows_();
  for (let i = 1; i < d.length; i++) if (d[i][0] === date && d[i][1] === id) return {row:i+1, data:d[i]};
  return null;
}
function punch(token, type) {
  const id = getSession_(token, 'user').id;
  if (!findStudent_(id)) throw new Error('Student not found.');
  const now = new Date();
  const date = Utilities.formatDate(now, TZ, 'yyyy-MM-dd'), time = Utilities.formatDate(now, TZ, 'HH:mm');
  const day = findDay_(date, id), sh = getSheet_('Attendance');
  if (type === 'in') {
    if (day) throw new Error('You already punched in today.');
    sh.appendRow(["'" + date, id, "'" + time, '']);
  } else {
    if (!day || !day.data[2]) throw new Error('Punch in first.');
    if (day.data[3]) throw new Error('You already punched out today.');
    sh.getRange(day.row, 4).setValue("'" + time);
  }
  return true;
}
function getAttendance(token) {
  const s = getSession_(token);
  return {today:Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'),
    list:rows_().slice(1).filter(r => s.role === 'admin' || r[1] === s.id)
      .map(r => ({date:r[0], studentId:r[1], punchIn:r[2], punchOut:r[3]}))};
}
function updateAttendance(token, date, id, punchIn, punchOut) {
  getSession_(token, 'admin');
  const day = findDay_(date, id);
  if (!day) throw new Error('Record not found.');
  [punchIn, punchOut].forEach(t => { if (t && !/^\d\d:\d\d$/.test(t)) throw new Error('Use HH:mm, like 09:30.'); });
  getSheet_('Attendance').getRange(day.row, 3, 1, 2).setValues([[punchIn ? "'" + punchIn : '', punchOut ? "'" + punchOut : '']]);
  return true;
}
function deleteAttendance(token, date, id) {
  getSession_(token, 'admin');
  const day = findDay_(date, id);
  if (day) getSheet_('Attendance').deleteRow(day.row);
  return true;
}
