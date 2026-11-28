// ═══════════════════════════════════════════════════════════════
//  نظام الصلاحيات — SkyTouch  (ملف جديد: Permissions.gs)
//  المرجع: ورقة "Permissions" (تُنشأ تلقائياً) — الميزة × الدور
//  admin مسموح له دائماً. أي ميزة غير مسجّلة في الورقة = admin فقط.
// ═══════════════════════════════════════════════════════════════
var PERM_ENFORCE = true;   //لإيقاف المنع طارئاً اجعل PERM_ENFORCE = false false = إيقاف الفحص مؤقتاً (للطوارئ فقط)
var PERM_SHEET_NAME = 'Permissions';
var PERM_ROLES_ = ['admin', 'coordinator', 'editor', 'supervisor', 'mandoub', 'agent', 'transport_company', 'umrah_company'];
// [المفتاح، الوصف، الأدوار المسموحة افتراضياً]
var PERM_DEFAULTS_ = [
  ['page:operations_hub_final', 'الواجهة الرئيسية',        'admin,coordinator,editor,supervisor,mandoub'],
  ['page:form',                 'فوتشرات جديدة',           'admin,supervisor,editor'],
  ['page:form_v6',              'إضافة فوتشرات AI',        'admin,supervisor,editor'],
  ['page:dashboard',            'لوحة المراقبة',           'admin,coordinator,editor,supervisor'],
  ['page:lists_manager',        'إدارة القوائم',           'admin,coordinator,editor,supervisor'],
  ['page:driver_merge',         'تعيين سائقين',            'admin,coordinator,supervisor'],
  ['page:driver_merge_v2',      'تعيين سائقين AI',         'admin,coordinator,supervisor'],
  ['page:print_standalone',     'طباعة البطاقات',          'admin,coordinator,editor,supervisor,mandoub'],
  ['page:finance_report',       'التقرير المالي',          'admin'],
  ['btn:newCard',               'إنشاء بطاقة',             'admin,coordinator,editor,supervisor,mandoub'],
  ['btn:users',                 'إدارة المستخدمين',        'admin'],
  ['btn:loginHistory',          'سجل المستخدمين',          'admin'],
  ['btn:archive',               'الأرشيف',                 'admin,supervisor'],
  ['btn:auditLog',              'سجل التعديلات',           'admin,supervisor']
];
// صفحات لها نظام دخول خاص بها، لا يتدخل فيها هذا الفحص
var PERM_SKIP_PAGES_ = { 'login': 1, 'agent_portal': 1, 'command_center': 1 };

function _permRole_(r) { return String(r || '').trim().toLowerCase(); }
function _permTruthy_(v) { return v === true || /^(true|1|✓|✔|x|yes|نعم)$/i.test(String(v == null ? '' : v).trim()); }

function _permSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(PERM_SHEET_NAME);
  if (sh) return sh;
  sh = ss.insertSheet(PERM_SHEET_NAME);
  var header = ['Feature', 'Label'].concat(PERM_ROLES_);
  var rows = [header];
  PERM_DEFAULTS_.forEach(function (d) {
    var allowed = d[2].split(',');
    var row = [d[0], d[1]];
    PERM_ROLES_.forEach(function (r) { row.push(allowed.indexOf(r) >= 0 ? '✓' : ''); });
    rows.push(row);
  });
  sh.getRange(1, 1, rows.length, header.length).setValues(rows);
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, header.length).setFontWeight('bold');
  return sh;
}

function _permMatrix_() {
  var cache = null, raw = null;
  try { cache = CacheService.getScriptCache(); raw = cache.get('perm_matrix_v1'); } catch (e) {}
  if (raw) { try { return JSON.parse(raw); } catch (e2) {} }
  var sh = _permSheet_();
  _permEnsureDefaults_(sh);
  var lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  var map = {};
  if (lastRow >= 2) {
    var v = sh.getRange(1, 1, lastRow, lastCol).getValues();
    var head = v[0].map(function (h) { return _permRole_(h); });
    for (var i = 1; i < v.length; i++) {
      var key = String(v[i][0] || '').trim();
      if (!key) continue;
      var roles = {};
      for (var c = 2; c < head.length; c++) if (head[c] && _permTruthy_(v[i][c])) roles[head[c]] = true;
      map[key] = roles;
    }
  }
  try { if (cache) cache.put('perm_matrix_v1', JSON.stringify(map), 120); } catch (e3) {}
  return map;
}

function Perm_clearCache() { try { CacheService.getScriptCache().remove('perm_matrix_v1'); } catch (e) {} return true; }

function Perm_can_(role, feature) {
  role = _permRole_(role);
  if (!role) return false;
  if (role === 'admin') return true;
  var m = _permMatrix_();
  return !!(m[feature] && m[feature][role]);
}

// بوابة صفحات doGet: تُرجع null إن كان مسموحاً، أو صفحة «غير مصرّح»
function _permGateForPage_(page, auth) {
  if (!PERM_ENFORCE) return null;
  page = String(page || '').trim();
  if (PERM_SKIP_PAGES_[page]) return null;
  var v = Auth_verifyToken(auth);
  if (!v || v.status !== 'ok') return null;      // لا توكن صالح: تتولاه الفحوص الحالية (صفحة الدخول)
  if (Perm_can_(v.role, 'page:' + (page || 'operations_hub_final'))) return null;
  return HtmlService.createHtmlOutput(
    '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b2230;color:#eaf4f7;font-family:Tahoma,sans-serif}' +
    '.b{text-align:center;padding:32px;border:1px solid rgba(227,184,87,.4);border-radius:20px;max-width:420px}h1{color:#e3b857;font-size:20px}p{opacity:.8;line-height:1.8}</style></head>' +
    '<body><div class="b"><h1>🔒 غير مصرّح</h1><p>ليست لديك صلاحية لفتح هذه الصفحة.<br>Access denied.</p></div></body></html>'
  ).setTitle('SkyTouch').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// للدوال الخادمية الحساسة: ضعها في أول الدالة  →  Perm_require_(token, 'page:finance_report');
function Perm_require_(token, feature) {
  var v = Auth_verifyToken(token);
  if (!v || v.status !== 'ok') throw new Error('NO_SESSION');
  if (PERM_ENFORCE && !Perm_can_(v.role, feature)) throw new Error('FORBIDDEN: ' + feature);
  return v;
}

// تستدعيها الواجهة لتعرف ما يُعرض للمستخدم
function Perm_getMine(token) {
  try {
    var v = Auth_verifyToken(token);
    if (!v || v.status !== 'ok') return { success: false, code: 'NO_SESSION' };
    var role = _permRole_(v.role), m = _permMatrix_(), list = [], k;
    for (k in m) if (role === 'admin' || m[k][role]) list.push(k);
    return { success: true, role: role, admin: role === 'admin', features: list };
  } catch (e) {
    return { success: false, code: 'ERROR', error: String(e && e.message || e) };
  }
}


// يضيف تلقائياً أي ميزة افتراضية جديدة غير موجودة في الورقة (دون تغيير الصفوف الموجودة)
function _permEnsureDefaults_(sh) {
  var lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(_permRole_);
  var have = {};
  if (lastRow >= 2) sh.getRange(2, 1, lastRow - 1, 1).getValues().forEach(function (r) { have[String(r[0] || '').trim()] = 1; });
  var add = [];
  PERM_DEFAULTS_.forEach(function (d) {
    if (have[d[0]]) return;
    var allowed = d[2].split(','), row = [d[0], d[1]];
    for (var c = 2; c < head.length; c++) row.push(allowed.indexOf(head[c]) >= 0 ? '✓' : '');
    add.push(row);
  });
  if (add.length) sh.getRange(lastRow + 1, 1, add.length, lastCol).setValues(add);
}

// ═══════════════ لوحة إدارة الصلاحيات (للمدير فقط) ═══════════════
function _permAdmin_(token) {
  var v = Auth_verifyToken(token);
  if (!v || v.status !== 'ok') throw new Error('NO_SESSION');
  if (_permRole_(v.role) !== 'admin') throw new Error('FORBIDDEN');
  return v;
}

function Perm_adminGet(token) {
  try {
    _permAdmin_(token);
    var sh = _permSheet_();
    _permEnsureDefaults_(sh);
    var v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
    var head = v[0].map(_permRole_), rows = [], i;
    for (i = 1; i < v.length; i++) {
      var key = String(v[i][0] || '').trim();
      if (!key) continue;
      var roles = {};
      PERM_ROLES_.forEach(function (r) { var c = head.indexOf(r); roles[r] = (r === 'admin') ? true : (c >= 0 && _permTruthy_(v[i][c])); });
      rows.push({ key: key, label: String(v[i][1] || ''), roles: roles });
    }
    return { success: true, roles: PERM_ROLES_.slice(), rows: rows };
  } catch (e) { return { success: false, code: String(e && e.message || e) }; }
}

function Perm_adminSet(token, key, role, allowed) {
  var lock = null;
  try {
    var who = _permAdmin_(token);
    role = _permRole_(role);
    if (role === 'admin' || PERM_ROLES_.indexOf(role) < 0) return { success: false, code: 'BAD_ROLE' };
    lock = LockService.getScriptLock(); lock.waitLock(8000);
    var sh = _permSheet_();
    var lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
    var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(_permRole_);
    var col = head.indexOf(role);
    if (col < 0) { col = lastCol; sh.getRange(1, col + 1).setValue(role); }
    var keys = sh.getRange(1, 1, lastRow, 1).getValues(), row = -1, i;
    for (i = 1; i < keys.length; i++) if (String(keys[i][0] || '').trim() === String(key)) { row = i + 1; break; }
    if (row < 0) return { success: false, code: 'NO_FEATURE' };
    var on = (allowed === true || allowed === 'true');
    sh.getRange(row, col + 1).setValue(on ? '✓' : '');
    Perm_clearCache();
    try { Logger.log('PERM ' + who.email + ' set ' + key + ' / ' + role + ' = ' + on); } catch (e1) {}
    return { success: true };
  } catch (e) { return { success: false, code: String(e && e.message || e) }; }
  finally { try { if (lock) lock.releaseLock(); } catch (e2) {} }
}

function Perm_adminAddFeature(token, key, label) {
  var lock = null;
  try {
    _permAdmin_(token);
    key = String(key || '').trim(); label = String(label || '').trim().substring(0, 80);
    if (!/^(page|btn|fn):[A-Za-z0-9_\-]{1,60}$/.test(key)) return { success: false, code: 'BAD_KEY' };
    lock = LockService.getScriptLock(); lock.waitLock(8000);
    var sh = _permSheet_(), lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
    var keys = sh.getRange(1, 1, lastRow, 1).getValues(), i;
    for (i = 1; i < keys.length; i++) if (String(keys[i][0] || '').trim() === key) return { success: false, code: 'EXISTS' };
    var row = [key, label || key]; while (row.length < lastCol) row.push('');
    sh.getRange(lastRow + 1, 1, 1, lastCol).setValues([row]);
    Perm_clearCache();
    return { success: true };
  } catch (e) { return { success: false, code: String(e && e.message || e) }; }
  finally { try { if (lock) lock.releaseLock(); } catch (e2) {} }
}