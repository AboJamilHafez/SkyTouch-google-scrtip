/**
 * CommandCenter.gs — دوال الخادم لمركز القيادة
 * تعتمد على: _validateSession_ (AgentAuth.gs) + commLog_add + logAudit
 */

// ═══════════════════════════════════════════════════════════════════
// ⚙️ الإعدادات العامة
// ═══════════════════════════════════════════════════════════════════
var CC_CONFIG = {
  CRITICAL_EMAIL: 'abojamilomra@gmail.com',
  APPROVER_ROLES: ['admin', 'supervisor'],
  SUPER_ROLES: ['admin', 'super_admin'],
  // ⏰ 24/7 — العمل متواصل بلا توقف (طُلب صراحة)
  BUSINESS_START_HOUR: 0,               // بدل 9
  BUSINESS_END_HOUR: 24,                // بدل 18
  BUSINESS_DAYS: [0, 1, 2, 3, 4, 5, 6], // كل الأيام بدل أحد–خميس
  SLA_HOURS: {
    critical: 1,
    high: 4,
    normal: 24,
    low: 72
  },
  // ⏰ عتبات التذكير (نسب من SLA)
  REMINDER_LEVELS: {
    FIRST: 75,       // تذكير أول — in_app فقط
    SECOND: 90,      // تذكير ثانٍ — in_app + بريد
    THIRD: 100,      // تجاوز — in_app + بريد + Telegram
    ESCALATION: 120  // تصعيد للمدير
  }
};

function cc_ping() { return { ok: true, time: new Date().toISOString() }; }

// ═══════════════════════════════════════════════════════════════════
// 🔐 جلسة موحّدة تقبل داخليين (Command Center) وخارجيين (البوابة)
// ═══════════════════════════════════════════════════════════════════
function _cc_resolveAnySession_(token) {
  var sess = null;

  // 1) بوابة خارجية
  if (token && String(token).trim() !== '' && token !== 'menu_session') {
    try {
      var ext = _validateSession_(token);
      if (ext && ext.email) {
        // ✅ استخدام _cc_enrichSession_ لضبط isExternal/isCoordinator بدقة
        var enriched = _cc_enrichSession_(ext.email, ext.role, ext.name);
        if (enriched) {
          sess = enriched;
          sess.agentName = ext.agentName || sess.agentName || '';
          sess.agentNames = ext.agentNames || sess.agentNames || (sess.agentName ? [sess.agentName] : []);
          sess.nameEn = sess.nameEn || ext.nameEn || '';
        } else {
          // fallback: بناء يدوي (إن كان المستخدم غير موجود في Users)
          var user = _findUserByEmail_(ext.email);
          var companyName = '', mandoubFor = '', nameEn = '';
          if (user) {
            var cm = user.colMap;
            if (cm['Company_Name'] !== undefined) companyName = String(user.data[cm['Company_Name']] || '').trim();
            if (cm['Mandoub_For'] !== undefined) mandoubFor = String(user.data[cm['Mandoub_For']] || '').trim();
            if (cm['Name_EN'] !== undefined) nameEn = String(user.data[cm['Name_EN']] || '').trim();
          }
          var roleLower = String(ext.role || 'agent').toLowerCase();
          var isSuper = ext.isSuperUser === true || roleLower === 'admin' || roleLower === 'super_admin';
          var INTERNAL_ROLES = ['admin','super_admin','supervisor','editor','viewer','coordinator'];
          var isExternalReal = INTERNAL_ROLES.indexOf(roleLower) === -1;
          sess = {
            email: ext.email, role: roleLower, name: ext.name || '', nameEn: nameEn || ext.nameEn || '',
            agentName: ext.agentName || '', agentNames: ext.agentNames || (ext.agentName ? [ext.agentName] : []),
            isSuperUser: isSuper, isApprover: isSuper || roleLower === 'supervisor',
            isCoordinator: roleLower === 'coordinator',
            isExternal: isExternalReal,
            companyName: companyName, mandoubFor: mandoubFor
          };
        }
      }
    } catch (e) { Logger.log('⚠️ [_cc_resolveAnySession_ ext] ' + e.message); }
  }

  // 2) داخلي
  if (!sess) {
    var internal = _cc_resolveSession_(token);
    if (internal) {
      sess = {
        email: internal.email, role: internal.role, name: internal.name, nameEn: internal.nameEn || '',
        agentName: internal.agentName || '', agentNames: internal.agentNames || (internal.agentName ? [internal.agentName] : []),
        isSuperUser: internal.isSuperUser === true, isApprover: internal.isApprover === true,
        isCoordinator: internal.isCoordinator === true,
        isExternal: false, companyName: internal.companyName || '', mandoubFor: internal.mandoubFor || ''
      };
    }
  }

  if (!sess) return null;

  // 3) إثراء بمعلومات التفويض
  try {
    var delegs = _cleanupExpiredDelegations_();
    var myEmail = String(sess.email || '').toLowerCase();
    sess.onVacation = null;
    sess.actingFor = [];
    delegs.forEach(function(d) {
      if (String(d.from).toLowerCase() === myEmail) {
        sess.onVacation = { toEmail: d.to, toName: d.toName, endMs: d.endMs };
      }
      if (String(d.to).toLowerCase() === myEmail) {
        sess.actingFor.push({ fromEmail: d.from, fromName: d.fromName, endMs: d.endMs });
      }
    });
    if (sess.actingFor.length) sess.isDelegated = true;
  } catch(de) { Logger.log('⚠️ delegation enrich: ' + de.message); }

  return sess;
}

// ═══════════════════════════════════════════════════════════════════
// 🛡️ التحقق من ملكية الرحلة للمستخدمين الخارجيين
// ═══════════════════════════════════════════════════════════════════
function _cc_verifyTripOwnership_(sess, movementKey, opNumber, tripDate) {
  if (!sess || !sess.isExternal) return { ok: true };
  var role = String(sess.role || '').toLowerCase();
  // الأدوار الداخلية معفاة من فحص الملكية
  if (['admin', 'super_admin', 'supervisor', 'editor', 'viewer'].indexOf(role) >= 0) {
    return { ok: true };
  }

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
  if (!sheet) return { ok: false, error: 'Main_Operations غير موجودة' };
  var lastRow = sheet.getLastRow();
  if (lastRow < 3) return { ok: false, error: 'لا توجد بيانات' };
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var cm = {};
  headers.forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });
  var data = sheet.getRange(3, 1, lastRow - 2, lastCol).getValues();
  var targetDate = String(tripDate || '').replace(/-/g, '/');

  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    var rMk = cm['Movement_Key'] !== undefined ? String(r[cm['Movement_Key']] || '').trim() : '';
    var rOp = String(r[cm['Operation_Number']] || '').trim();
    var rDate = r[cm['Date']] instanceof Date
      ? Utilities.formatDate(r[cm['Date']], Session.getScriptTimeZone(), 'yyyy/MM/dd')
      : String(r[cm['Date']] || '').replace(/-/g, '/').trim();
    var match = movementKey ? (rMk === movementKey) : (rOp === opNumber && rDate === targetDate);
    if (!match) continue;

    var owned = false;
    if (role === 'agent') {
      var agentList = sess.agentNames || (sess.agentName ? [sess.agentName] : []);
      var agentLower = agentList.map(function(a) { return String(a || '').toLowerCase(); });
      var foreignAgent = String(r[cm['Foreign_Agent']] || '').trim().toLowerCase();
      owned = agentLower.indexOf(foreignAgent) >= 0;
    } else if (role === 'mandoub') {
      var mandoubAgents = String(sess.mandoubFor || '').split(/[,،;]/).map(function(a) { return a.trim().toLowerCase(); }).filter(Boolean);
      var isAllM2 = mandoubAgents.indexOf('all') >= 0 || mandoubAgents.indexOf('*') >= 0;
      var foreignAgent = String(r[cm['Foreign_Agent']] || '').trim().toLowerCase();
      owned = isAllM2 || mandoubAgents.indexOf(foreignAgent) >= 0;
    } else if (role === 'transport_company') {
      var tc = String(r[cm['Transport_Company']] || '').trim().toLowerCase();
      var mtc = String(r[cm['Main_Transport_Company']] || '').trim().toLowerCase();
      var company = String(sess.companyName || '').toLowerCase();
      owned = !!company && (tc === company || mtc === company);
    } else if (role === 'umrah_company') {
      var uc = String(r[cm['Umrah_Company']] || '').trim().toLowerCase();
      var company = String(sess.companyName || '').toLowerCase();
      owned = !!company && uc === company;
    }
    return { ok: owned, error: owned ? '' : 'هذه الرحلة ليست لك' };
  }
  return { ok: false, error: 'الرحلة غير موجودة' };
}
function _cc_getRecordType_(movementKey, opNumber, tripDate) {
  try {
    var main = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
    var lastRow = main.getLastRow();
    if (lastRow < 3) return '';
    var lastCol = main.getLastColumn();
    var headers = main.getRange(1, 1, 1, lastCol).getValues()[0];
    var cm = {};
    headers.forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });
    if (cm['Record_Type'] === undefined) return '';
    var data = main.getRange(3, 1, lastRow - 2, lastCol).getValues();
    var targetDate = String(tripDate || '').replace(/-/g, '/');
    for (var i = 0; i < data.length; i++) {
      var rMk = cm['Movement_Key'] !== undefined ? String(data[i][cm['Movement_Key']] || '').trim() : '';
      var rOp = String(data[i][cm['Operation_Number']] || '').trim();
      var rDate = data[i][cm['Date']] instanceof Date
        ? Utilities.formatDate(data[i][cm['Date']], Session.getScriptTimeZone(), 'yyyy/MM/dd')
        : String(data[i][cm['Date']] || '').trim().replace(/-/g, '/');
      var match = movementKey ? (rMk === String(movementKey).trim()) : (rOp === String(opNumber).trim() && rDate === targetDate);
      if (match) return String(data[i][cm['Record_Type']] || '').trim().toUpperCase();
    }
    return '';
  } catch (e) { return ''; }
}
// ═══════════════════════════════════════════════════════════════════
// 1. إنشاء طلب تعديل (من الوكيل أو المندوب أو أي دور)
// ═══════════════════════════════════════════════════════════════════
function cc_createApprovalRequest(payload) {
  var step = 'init';
  try {
    step = 'session';
    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };

    step = 'validate';
    if (!payload.operationNumber || !payload.requestType) return { status: 'error', message: 'بيانات ناقصة' };

    step = 'snapshot';
    var snap = _cc_getMainSnapshot_();
    if (!snap) return { status: 'error', message: 'Main_Operations غير متاح' };

    step = 'find_trip';
    var rowIdx = _cc_findTripRowIndex_(snap, payload.movementKey, payload.operationNumber, payload.tripDate);
    if (rowIdx === -1) return { status: 'error', message: 'الرحلة غير موجودة' };
    var tripRow = snap.rows[rowIdx];

    step = 'ownership';
    if (sess.isExternal) {
      var ALLOW = ['Main_Driver','Plate_Number','Transport_Company','Vehicle_Arrival_Time',
        'Flight_Number_Time','Notes','Group_Leader_Mobile','Amount_SAR','Date','From','To',
        'Group_Number','Pax_Count','Driver_Vehicle_Package'];
      if (payload.fieldName && ALLOW.indexOf(payload.fieldName) === -1) {
        return { status: 'error', code: 'FIELD_NOT_ALLOWED', message: 'حقل غير مسموح' };
      }
      var own = _cc_verifyOwnershipFromRow_(sess, snap, tripRow);
      if (!own.ok) return { status: 'error', code: 'FORBIDDEN', message: own.error || 'غير مصرح' };
    }

    step = 'amount_guard';
    if (payload.fieldName === 'Amount_SAR') {
      var rRole = String(sess.role || '').toLowerCase();
      if (rRole !== 'transport_company' && rRole !== 'admin' && rRole !== 'super_admin') {
        return { status: 'error', code: 'FIELD_NOT_ALLOWED', message: 'حقل غير مسموح' };
      }
      var rType = snap.cm['Record_Type'] !== undefined ? String(tripRow[snap.cm['Record_Type']] || '').toUpperCase().trim() : '';
      if (rType === 'DETAIL') return { status: 'error', code: 'FIELD_NOT_ALLOWED', message: 'صف DETAIL — لا يمكن تعديل المبلغ' };
    }

    step = 'current_value';
    var currentValue = _cc_extractFieldFromDisplayRow_(snap, tripRow, payload.fieldName);
    if (currentValue === null) return { status: 'error', message: 'الرحلة غير موجودة' };
    // ✅ وقائي: تنسيق New_Value
    var normalizedNewValue = (payload.fieldName && payload.fieldName !== 'MULTI')
      ? _formatFieldValueForAI_(payload.fieldName, payload.newValue)
      : String(payload.newValue || '');
    if (normalizedNewValue === '—') normalizedNewValue = '';

    step = 'dedup';
    var blocked = cc_getPendingFields_(sess.email, payload.movementKey);
    if (payload.fieldName && blocked.indexOf(String(payload.fieldName).trim()) !== -1) {
      return { status: 'error', code: 'DUPLICATE', message: 'لديك طلب معلق بالفعل على هذا الحقل' };
    }

    step = 'rule';
    var rule = cc_resolveApprovalRule_(payload.requestType, payload.fieldName);
    var priority     = rule ? rule.priority     : 'normal';
    var slaHours     = rule ? rule.slaHours     : CC_CONFIG.SLA_HOURS.normal;
    var approverRole = rule ? rule.approverRole : 'supervisor';

    step = 'sla';
    var now = new Date();
    var slaDeadline = cc_addBusinessHours_(now, slaHours);
    var requestId = 'REQ-' + Utilities.formatDate(now, 'GMT+3', 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 4).toUpperCase();

    step = 'append';
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet) throw new Error('Approval_Requests sheet missing');
    sheet.appendRow([
      requestId, now, sess.email, sess.name || sess.email, String(sess.role || 'agent').toLowerCase(),
      payload.requestType, payload.operationNumber, payload.movementKey || '',
      payload.tripDate || '', payload.fieldName || '', currentValue,
      normalizedNewValue, payload.reason || '', priority, 'pending',
      approverRole, '', '', slaDeadline, '', '', '', ''
    ]);
    SpreadsheetApp.flush();
    Logger.log('✅ [createRequest] ' + requestId + ' appended');

    try {
      logActivity_(sess.email, 'CREATE_REQUEST', 'center',
        'إنشاء طلب ' + requestId + ' · ' + (payload.fieldName || payload.requestType) + ' · ' + payload.operationNumber,
        { sessionToken: payload.sessionToken });
    } catch(e) {}

    step = 'notify';
    try {
          var _fldName = payload.fieldName || payload.requestType;
    var _rName = sess.name || sess.email;
    cc_enqueueNotification_({
      recipientEmail: cc_getApproverEmailByRole_(approverRole),
      priority: priority,
      title: {
        ar: '📥 طلب تعديل جديد: ' + payload.operationNumber,
        en: '📥 New modification request: ' + payload.operationNumber,
        bn: '📥 নতুন পরিবর্তন অনুরোধ: ' + payload.operationNumber,
        ur: '📥 نئی تبدیلی کی درخواست: ' + payload.operationNumber
      },
      body: {
        ar: _rName + ' يطلب تعديل ' + _fldName,
        en: _rName + ' requests modification of ' + _fldName,
        bn: _rName + ' পরিবর্তনের অনুরোধ করেছেন: ' + _fldName,
        ur: _rName + ' ترمیم کی درخواست: ' + _fldName
      },
      link: '#/requests?id=' + requestId,
      requestId: requestId
    });
    } catch(nErr) { Logger.log('⚠️ notify: ' + nErr.message); }

    step = 'commlog';
    try {
      commLog_add({
        movementKey: payload.movementKey || '', operationNumber: payload.operationNumber,
        date: payload.tripDate || '', direction: 'in', type: 'request',
        recipient: approverRole, content: '📥 ' + requestId + ' — ' + (payload.fieldName || payload.requestType),
        sender: sess.name || sess.email, notes: payload.reason || ''
      });
    } catch(cErr) { Logger.log('⚠️ commlog: ' + cErr.message); }

    Logger.log('✅ [createRequest] COMPLETE: ' + requestId);
    return { status: 'ok', requestId: String(requestId), priority: String(priority),
      slaDeadline: slaDeadline instanceof Date ? slaDeadline.toISOString() : String(slaDeadline || '') };
  } catch (e) {
    var msg = (e && e.message) ? e.message : String(e);
    Logger.log('❌ [createRequest] STEP=' + step + ' | ' + msg);
    return { status: 'error', message: '[' + step + '] ' + msg };
  }
}

// ═══════════════════════════════════════════════════════════════════
// 🚀 Snapshot واحد لـ Main_Operations (بدل 3 قراءات)
// ═══════════════════════════════════════════════════════════════════
function _cc_getMainSnapshot_() {
  var main = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
  if (!main) return null;
  var lastRow = main.getLastRow();
  if (lastRow < 3) return { headers: [], cm: {}, rows: [], lastRow: 0 };
  var lastCol = main.getLastColumn();
  var display = main.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  var headers = display[0].map(function(h) { return String(h || '').trim(); });
  var cm = {};
  headers.forEach(function(h, i) { if (h) cm[h] = i; });
  return { headers: headers, cm: cm, rows: display, lastRow: lastRow };
}

function _cc_findTripRowIndex_(snap, movementKey, opNumber, tripDate) {
  if (!snap || !snap.rows) return -1;
  var cm = snap.cm;
  var targetDate = String(tripDate || '').replace(/-/g, '/');
  for (var i = 2; i < snap.rows.length; i++) {
    var r = snap.rows[i];
    var rMk = cm['Movement_Key'] !== undefined ? String(r[cm['Movement_Key']] || '').trim() : '';
    var rOp = String(r[cm['Operation_Number']] || '').trim();
    var rDate = String(r[cm['Date']] || '').trim().replace(/-/g, '/');
    if (movementKey ? (rMk === String(movementKey).trim()) : (rOp === String(opNumber).trim() && rDate === targetDate)) return i;
  }
  return -1;
}

function _cc_verifyOwnershipFromRow_(sess, snap, row) {
  var cm = snap.cm;
  var role = String(sess.role || '').toLowerCase();
  // ✅ الأدوار الداخلية (بما فيها المنسق) معفاة من فحص الملكية
  if (['admin','super_admin','supervisor','editor','viewer','coordinator'].indexOf(role) !== -1) {
    return { ok: true };
  }
  if (role === 'agent') {
    var list = (sess.agentNames || (sess.agentName ? [sess.agentName] : [])).map(function(a) { return String(a || '').toLowerCase(); });
    return { ok: list.indexOf(String(row[cm['Foreign_Agent']] || '').toLowerCase()) !== -1 };
  }
  if (role === 'mandoub') {
    var mg = String(sess.mandoubFor || '').split(/[,،;]/).map(function(a) { return a.trim().toLowerCase(); }).filter(Boolean);
    return { ok: mg.indexOf(String(row[cm['Foreign_Agent']] || '').toLowerCase()) !== -1 };
  }
  if (role === 'transport_company') {
    var c = String(sess.companyName || '').toLowerCase();
    var tc = String(row[cm['Transport_Company']] || '').toLowerCase();
    var mtc = String(row[cm['Main_Transport_Company']] || '').toLowerCase();
    return { ok: !!c && (tc === c || mtc === c) };
  }
  if (role === 'umrah_company') {
    var c2 = String(sess.companyName || '').toLowerCase();
    return { ok: !!c2 && String(row[cm['Umrah_Company']] || '').toLowerCase() === c2 };
  }
  return { ok: false, error: 'دور غير معروف' };
}

function _cc_extractFieldFromDisplayRow_(snap, row, fieldName) {
  if (!snap || !row) return null;
  if (fieldName === 'Driver_Vehicle_Package') {
    var drv = snap.cm['Main_Driver'] !== undefined ? String(row[snap.cm['Main_Driver']] || '') : '';
    var lines = drv.split('\n');
    return JSON.stringify({
      driverName: (lines[0] || '').trim(), driverPhone: (lines[1] || '').trim(),
      plate: snap.cm['Plate_Number'] !== undefined ? String(row[snap.cm['Plate_Number']] || '').trim() : '',
      company: snap.cm['Transport_Company'] !== undefined ? String(row[snap.cm['Transport_Company']] || '').trim() : ''
    });
  }
  if (!fieldName || snap.cm[fieldName] === undefined) return '';
  if (fieldName === 'Vehicle_Arrival_Time') {
    var tRaw = String(row[snap.cm[fieldName]] || '').trim();
    var tm = tRaw.match(/(\d{1,2}):(\d{2})/);
    if (tm) { var h = parseInt(tm[1], 10); if (h > 23) h = h % 24; return ('0' + h).slice(-2) + ':' + tm[2]; }
    return tRaw;
  }
  return String(row[snap.cm[fieldName]] || '').trim();
}
// ═══════════════════════════════════════════════════════════════════
// 📍 خريطة بيانات الرحلات (movementType/from/to) — Cache 60s
// ═══════════════════════════════════════════════════════════════════
function _cc_getTripInfoMap_() {
  try {
    var cache = CacheService.getScriptCache();
    var ck = 'cc_tripinfo_v1';
    var cached = cache.get(ck);
    if (cached) { try { return JSON.parse(cached); } catch(e) {} }
    var map = {};
    var mainSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
    if (mainSheet && mainSheet.getLastRow() > 2) {
      var lastCol = Math.max(mainSheet.getLastColumn(), 10);
      var mainData = mainSheet.getRange(3, 1, mainSheet.getLastRow() - 2, lastCol).getDisplayValues();
      mainData.forEach(function(r) {
        var mk = String(r[0] || '').trim();
        if (!mk) return;
        map[mk] = {
          movementType: String(r[7] || '').trim(),
          from: String(r[8] || '').trim(),
          to: String(r[9] || '').trim(),
          agentName: String(r[11] || '').trim(),
          umrahCompany: String(r[12] || '').trim(),
          transportCompany: String(r[13] || '').trim()
        };
      });
    }
    try { cache.put(ck, JSON.stringify(map), 60); } catch(ce) {}
    return map;
  } catch(e) {
    Logger.log('⚠️ [_cc_getTripInfoMap_] ' + e.message);
    return {};
  }
}
// ═══════════════════════════════════════════════════════════════════
// 2. جلب الطلبات (مع فلترة حسب الدور)
// ═══════════════════════════════════════════════════════════════════
function cc_getRequests(payload) {
  try {
    payload = payload || {};

    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) {
      return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة أو غير مصرح' };
    }

    var isSuper = sess.isSuperUser === true;
    var isApprover = sess.isApprover === true;
    var isCoordinator = sess.isCoordinator === true;
    var seesAll = isSuper || isCoordinator;
    var userEmail = String(sess.email || '').toLowerCase();

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet) return { status: 'error', message: 'ورقة Approval_Requests غير موجودة' };

    var data = sheet.getDataRange().getValues();
    var display = sheet.getDataRange().getDisplayValues();
    if (data.length < 2) return { status: 'ok', requests: [], count: 0, isSuperUser: isSuper, isApprover: isApprover };

    var headers = data[0].map(function(h) { return String(h || '').trim(); });
    var cm = {};
    headers.forEach(function(h, i) { if (h) cm[h] = i; });

    // 👥 خريطة Users: email -> Name_EN
    var usersMap = {};
    try {
      var us = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
      if (us && us.getLastRow() > 1) {
        var uD = us.getDataRange().getValues();
        var uH = uD[0].map(function(h){ return String(h||'').trim(); });
        var iEm = uH.indexOf('Email'), iNe = uH.indexOf('Name_EN');
        if (iEm >= 0 && iNe >= 0) {
          for (var ui = 1; ui < uD.length; ui++) {
            var em = String(uD[ui][iEm] || '').toLowerCase().trim();
            if (em) usersMap[em] = String(uD[ui][iNe] || '').trim();
          }
        }
      }
    } catch(uerr) { Logger.log('⚠️ usersMap: ' + uerr.message); }

    // تحقق من الأعمدة المطلوبة
    var REQUIRED = ['Request_ID', 'Status', 'Requester_Email', 'Approver_Email', 'Priority',
                    'Timestamp', 'SLA_Deadline', 'Operation_Number', 'Movement_Key',
                    'Trip_Date', 'Field_Name', 'Old_Value', 'New_Value', 'Reason',
                    'Requester_Name', 'Requester_Role', 'Request_Type',
                    'Approver_Decision_At', 'Approver_Note', 'Escalated_At', 'Applied_At'];
    var missingCols = REQUIRED.filter(function(c) { return cm[c] === undefined; });
    if (missingCols.length > 0) {
      return { status: 'error', message: 'أعمدة مفقودة في الورقة: ' + missingCols.join(', ') };
    }

    var now = new Date();
    var requests = [];
    var tripInfoMap = _cc_getTripInfoMap_();

    for (var i = 1; i < data.length; i++) {
      try {
        var row = data[i];
        if (!row[cm['Request_ID']]) continue;

        var status = String(row[cm['Status']] || '').toLowerCase();
        var requesterEmail = String(row[cm['Requester_Email']] || '').toLowerCase();
        var approverRole = String(row[cm['Approver_Email']] || '').toLowerCase();

        // فلترة الرؤية
        var canSee = false;
        if (seesAll) canSee = true;
        else if (isApprover) {
          if (['pending','in_review','expired'].indexOf(status) !== -1 || requesterEmail === userEmail) canSee = true;
        } else {
          if (requesterEmail === userEmail) canSee = true;
        }
        if (!canSee) continue;

        // فلترة الحالة
        if (payload.statusFilter && payload.statusFilter !== 'all') {
          if (status !== String(payload.statusFilter).toLowerCase()) continue;
        }

        // فلترة الأولوية
        if (payload.priority) {
          if (String(row[cm['Priority']] || '').toLowerCase() !== String(payload.priority).toLowerCase()) continue;
        }

        // فلترة التاريخ
        if (payload.dateFrom || payload.dateTo) {
          var ts = row[cm['Timestamp']];
          var tsMs = ts instanceof Date ? ts.getTime() : (ts ? new Date(ts).getTime() : NaN);
          if (!isNaN(tsMs)) {
            if (payload.dateFrom) {
              var f = new Date(payload.dateFrom + 'T00:00:00').getTime();
              if (!isNaN(f) && tsMs < f) continue;
            }
            if (payload.dateTo) {
              var t2 = new Date(payload.dateTo + 'T23:59:59').getTime();
              if (!isNaN(t2) && tsMs > t2) continue;
            }
          }
        }

        // فلترة البحث
        if (payload.search) {
          var q = String(payload.search).toLowerCase();
          var hay = (String(row[cm['Operation_Number']] || '') + ' ' +
                     String(row[cm['Reason']] || '') + ' ' +
                     String(row[cm['Requester_Name']] || '') + ' ' +
                     String(row[cm['Field_Name']] || '')).toLowerCase();
          if (hay.indexOf(q) === -1) continue;
        }

        // SLA
        var slaDeadline = row[cm['SLA_Deadline']];
        var minutesRemaining = null;
        if (slaDeadline instanceof Date && status === 'pending') {
          minutesRemaining = Math.round((slaDeadline.getTime() - now.getTime()) / 60000);
        }

        requests.push({
          requestId: String(row[cm['Request_ID']] || ''),
          timestamp: _cc_isoDate_(row[cm['Timestamp']]),
          requesterEmail: String(row[cm['Requester_Email']] || ''),
          requesterName: String(row[cm['Requester_Name']] || ''),
          requesterNameEn: usersMap[String(row[cm['Requester_Email']] || '').toLowerCase().trim()] || '',
          requesterRole: String(row[cm['Requester_Role']] || ''),
          requestType: String(row[cm['Request_Type']] || ''),
          operationNumber: String(row[cm['Operation_Number']] || ''),
          movementKey: String(row[cm['Movement_Key']] || ''),
          tripDate: _cc_smartValue_(row[cm['Trip_Date']], 'Trip_Date'),
          movementType: (function() {
            var mk = String(row[cm['Movement_Key']] || '').trim();
            return (tripInfoMap[mk] && tripInfoMap[mk].movementType) || '';
          })(),
          from: (function() {
            var mk = String(row[cm['Movement_Key']] || '').trim();
            return (tripInfoMap[mk] && tripInfoMap[mk].from) || '';
          })(),
          to: (function() {
            var mk = String(row[cm['Movement_Key']] || '').trim();
            return (tripInfoMap[mk] && tripInfoMap[mk].to) || '';
          })(),
          agentName: (function() {
            var mk = String(row[cm['Movement_Key']] || '').trim();
            return (tripInfoMap[mk] && tripInfoMap[mk].agentName) || '';
          })(),
          transportCompany: (function() {
            var mk = String(row[cm['Movement_Key']] || '').trim();
            return (tripInfoMap[mk] && tripInfoMap[mk].transportCompany) || '';
          })(),
          umrahCompany: (function() {
            var mk = String(row[cm['Movement_Key']] || '').trim();
            return (tripInfoMap[mk] && tripInfoMap[mk].umrahCompany) || '';
          })(),
          fieldName: String(row[cm['Field_Name']] || ''),
          oldValue: String((display[i] && display[i][cm['Old_Value']]) || '').trim(),
          newValue: String((display[i] && display[i][cm['New_Value']]) || '').trim(),
          multiChanges: (function() {
            var fn = String(row[cm['Field_Name']] || '').trim();
            if (fn !== 'MULTI') return null;
            try {
              var nv = String((display[i] && display[i][cm['New_Value']]) || '').trim();
              if (!nv || nv.charAt(0) !== '[') return null;
              var arr = JSON.parse(nv);
              return Array.isArray(arr) ? arr : null;
            } catch(e) { return null; }
          })(),
          reason: String(row[cm['Reason']] || ''),
          priority: String(row[cm['Priority']] || 'normal').toLowerCase(),
          status: status,
          approverRole: String(row[cm['Approver_Email']] || ''),
          approverDecisionAt: _cc_isoDate_(row[cm['Approver_Decision_At']]),
          approverNote: String(row[cm['Approver_Note']] || ''),
          slaDeadline: _cc_isoDate_(slaDeadline),
          minutesRemaining: minutesRemaining,
          escalatedAt: _cc_isoDate_(row[cm['Escalated_At']]),
          appliedAt: _cc_isoDate_(row[cm['Applied_At']]),
          canDecide: (isSuper || (isApprover && (status === 'pending' || status === 'in_review'))),
          impactScore: (function() {
            if (status !== 'pending' && status !== 'in_review') return 0;
            var pr = String(row[cm['Priority']] || 'normal').toLowerCase();
            var pW = { critical:5, high:3, normal:2, low:1 }[pr] || 1;
            var fName = String(row[cm['Field_Name']] || '');
            var rType = String(row[cm['Request_Type']] || '');
            var fW = 1;
            if (rType === 'cancel_trip') fW = 5;
            else if (fName === 'Amount_SAR') fW = 4;
            else if (['Main_Driver','Plate_Number','Transport_Company'].indexOf(fName) !== -1) fW = 3;
            else if (['Vehicle_Arrival_Time','Flight_Number_Time'].indexOf(fName) !== -1) fW = 2;
            var uF = 1;
            if (minutesRemaining !== null && minutesRemaining !== undefined) {
              if (minutesRemaining < 0) uF = 3;
              else if (minutesRemaining < 60) uF = 2;
              else if (minutesRemaining < 240) uF = 1.5;
            }
            var tsMs = row[cm['Timestamp']] instanceof Date ? row[cm['Timestamp']].getTime() : now.getTime();
            var ageH = (now.getTime() - tsMs) / 3600000;
            var aF = ageH > 24 ? 1.5 : (ageH > 8 ? 1.2 : 1);
            return Math.round(pW * fW * uF * aF * 10) / 10;
          })()
        });
      } catch (rowErr) {
        Logger.log('⚠️ صف ' + i + ' فشل: ' + rowErr.message);
      }
    }

    var prOrder = { critical: 0, high: 1, normal: 2, low: 3 };
    requests.sort(function(a, b) {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (b.status === 'pending' && a.status !== 'pending') return 1;
      var pa = prOrder[a.priority] !== undefined ? prOrder[a.priority] : 9;
      var pb = prOrder[b.priority] !== undefined ? prOrder[b.priority] : 9;
      if (pa !== pb) return pa - pb;
      return String(b.timestamp).localeCompare(String(a.timestamp));
    });

    return {
      status: 'ok',
      requests: requests,
      count: requests.length,
      isSuperUser: isSuper,
      isApprover: isApprover,
      isCoordinator: isCoordinator
    };
  } catch (e) {
    Logger.log('❌ [cc_getRequests] ' + e.message + '\n' + e.stack);
    return { status: 'error', message: e.message || e.toString() || 'خطأ غير معروف' };
  }
}

// ═══════════════════════════════════════════════════════════════════
// 3. قرار الموافقة / الرفض
// ═══════════════════════════════════════════════════════════════════
function cc_decideApprovalRequest(payload) {
  try {
        var sess = _cc_resolveSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED' };

    if (String(sess.role).toLowerCase() === 'coordinator') {
      return { status: 'error', code: 'FORBIDDEN', message: 'المنسق لا يمكنه الموافقة' };
    }
    if (!CC_CONFIG.APPROVER_ROLES.concat(CC_CONFIG.SUPER_ROLES)
        .includes(String(sess.role).toLowerCase())) {
      return { status: 'error', code: 'FORBIDDEN', message: 'غير مصرح لك بالموافقة' };
    }

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    var data = sheet.getDataRange().getValues();
    var headers = data[0];
    var cm = {};
    headers.forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var rowIdx = -1;
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][cm['Request_ID']]) === String(payload.requestId)) { rowIdx = i; break; }
    }
    if (rowIdx === -1) return { status: 'error', message: 'الطلب غير موجود' };

    var row = data[rowIdx];
    var currentStatus = String(row[cm['Status']] || '').toLowerCase();
    if (currentStatus !== 'pending' && currentStatus !== 'in_review') {
      return { status: 'error', message: 'تمت معالجة الطلب مسبقاً' };
    }

    var decision = payload.decision === 'approve' ? 'approved' : 'rejected';
    var now = new Date();
    var sheetRow = rowIdx + 1;

    sheet.getRange(sheetRow, cm['Status'] + 1).setValue(decision);
    sheet.getRange(sheetRow, cm['Approver_Decision_At'] + 1).setValue(now);
    sheet.getRange(sheetRow, cm['Approver_Note'] + 1).setValue(payload.note || '');

    try {
      logActivity_(sess.email, decision === 'approved' ? 'APPROVE' : 'REJECT', 'center',
        'قرار على ' + payload.requestId + ' · ' + (payload.note || '').substring(0, 100),
        { sessionToken: payload.sessionToken });
    } catch(e) {}

    if (decision === 'approved') {
      var applyResult = cc_applyApprovedChange_(row, cm, sess);
      if (!applyResult.success) {
        // تراجع
        sheet.getRange(sheetRow, cm['Status'] + 1).setValue('pending');
        return { status: 'error', message: 'فشل التطبيق: ' + applyResult.error };
      }
      sheet.getRange(sheetRow, cm['Applied_At'] + 1).setValue(now);
      sheet.getRange(sheetRow, cm['Applied_By'] + 1).setValue(sess.email);
      sheet.getRange(sheetRow, cm['Audit_Ref'] + 1).setValue(applyResult.auditRef);
    }

    // ✅ إشعار مقدم الطلب
    var _isAp = decision === 'approved';
    var _noteS = payload.note ? ': ' + payload.note : '';
    var _rId = payload.requestId;
    cc_enqueueNotification_({
      recipientEmail: row[cm['Requester_Email']],
      priority: 'high',
      title: _isAp ? {
        ar: '✅ تمت الموافقة على طلبك', en: '✅ Your request was approved',
        bn: '✅ আপনার অনুরোধ অনুমোদিত হয়েছে', ur: '✅ آپ کی درخواست منظور ہوگئی'
      } : {
        ar: '❌ تم رفض طلبك', en: '❌ Your request was rejected',
        bn: '❌ আপনার অনুরোধ প্রত্যাখ্যাত হয়েছে', ur: '❌ آپ کی درخواست مسترد ہوگئی'
      },
      body: {
        ar: 'الطلب ' + _rId + _noteS,
        en: 'Request ' + _rId + _noteS,
        bn: 'অনুরোধ ' + _rId + _noteS,
        ur: 'درخواست ' + _rId + _noteS
      },
      link: '#/requests?id=' + payload.requestId,
      requestId: payload.requestId
    });

    try {
      logAudit('APPROVAL_' + decision.toUpperCase(), row[cm['Operation_Number']],
        row[cm['Field_Name']], row[cm['Old_Value']], row[cm['New_Value']], sess.email);
    } catch(e) {}

    return { status: 'ok', decision: decision };
  } catch (e) {
    Logger.log('❌ [cc_decideApprovalRequest] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════
// 4. تطبيق التعديل على Main_Operations (بأمان)
// ═══════════════════════════════════════════════════════════════════
function cc_applyApprovedChange_(requestRow, cm, sess) {
  try {
    var fieldName = String(requestRow[cm['Field_Name']] || '').trim();
    var newValue  = requestRow[cm['New_Value']];
    var movementKey = String(requestRow[cm['Movement_Key']] || '').trim();
    var opNumber = String(requestRow[cm['Operation_Number']] || '').trim();
    var tripDate = String(requestRow[cm['Trip_Date']] || '').trim().replace(/-/g, '/');
    var requestId = requestRow[cm['Request_ID']];

    var EDITABLE = ['Main_Driver','Plate_Number','Transport_Company','Vehicle_Arrival_Time',
      'Flight_Number_Time','Notes','Group_Leader_Mobile','Amount_SAR','Date','From','To',
      'Group_Number','Pax_Count','Driver_Vehicle_Package'];
    if (fieldName && fieldName !== 'MULTI' && EDITABLE.indexOf(fieldName) === -1) {
      return { success: false, error: 'حقل غير مسموح: ' + fieldName };
    }

    var main = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
    var lastRow = main.getLastRow();
    if (lastRow < 3) return { success: false, error: 'لا بيانات' };
    var lastCol = main.getLastColumn();
    var mainHeaders = main.getRange(1, 1, 1, lastCol).getValues()[0];
    var mc = {};
    mainHeaders.forEach(function(h, i) { if (h) mc[String(h).trim()] = i; });

    var data = main.getRange(3, 1, lastRow - 2, lastCol).getValues();
    var targetRow = -1;
    for (var i = 0; i < data.length; i++) {
      var rMk = mc['Movement_Key'] !== undefined ? String(data[i][mc['Movement_Key']] || '').trim() : '';
      var rOp = String(data[i][mc['Operation_Number']] || '').trim();
      var rDate = data[i][mc['Date']] instanceof Date
        ? Utilities.formatDate(data[i][mc['Date']], 'GMT+3', 'yyyy/MM/dd')
        : String(data[i][mc['Date']] || '').trim().replace(/-/g, '/');
      var match = movementKey ? (rMk === movementKey) : (rOp === opNumber && rDate === tripDate);
      if (match) { targetRow = i + 3; break; }
    }
    if (targetRow === -1) return { success: false, error: 'الرحلة غير موجودة' };

    // ═══ MULTI: تطبيق عدة حقول دفعة واحدة ═══
    if (fieldName === 'MULTI') {
      var multiChanges = [];
      try {
        var parsed = (typeof newValue === 'string') ? JSON.parse(newValue) : newValue;
        if (Array.isArray(parsed)) multiChanges = parsed;
      } catch(pe) {
        return { success: false, error: 'فشل قراءة التعديلات المتعددة: ' + pe.message };
      }
      if (!multiChanges.length) return { success: false, error: 'لا توجد تعديلات في الطلب' };

      var applied = [];
      for (var ci = 0; ci < multiChanges.length; ci++) {
        var ch = multiChanges[ci];
        var fName = String(ch.field || '').trim();
        var nv = ch.newValue;
        if (!fName || EDITABLE.indexOf(fName) === -1) continue;
        if (mc[fName] === undefined) continue;

        // حماية وقت الحضور (نص صريح)
        if (fName === 'Vehicle_Arrival_Time') {
          var tStr = String(nv || '').trim();
          var tM = tStr.match(/(\d{1,2}):(\d{2})/);
          if (tM) {
            var hh = parseInt(tM[1], 10); if (hh > 23) hh = hh % 24;
            nv = ('0' + hh).slice(-2) + ':' + tM[2];
          }
          var cellT = main.getRange(targetRow, mc[fName] + 1);
          cellT.setNumberFormat('@');
          cellT.setValue(nv);
          applied.push(fName);
          continue;
        }
        if (fName === 'Pax_Count') {
          var nn = parseInt(String(nv || '').replace(/[^\d]/g, ''), 10);
          if (!isNaN(nn)) nv = nn;
        }
        if (fName === 'Group_Number') nv = String(nv || '').trim();
        if (fName === 'Main_Driver' && String(nv).indexOf('\n') === -1 && ch.oldValue) {
          // لا نضيف جوال إذا لم يُعطَ — العميل مسؤول عن التنسيق
        }
        main.getRange(targetRow, mc[fName] + 1).setValue(nv);
        applied.push(fName);
      }
      return {
        success: true,
        auditRef: 'AUDIT-' + requestId + '·MULTI(' + applied.length + ')',
        appliedFields: applied
      };
    }

    // حزمة السائق/المركبة/الشركة
    if (fieldName === 'Driver_Vehicle_Package') {
      try {
        var pkg = JSON.parse(newValue);
        if (pkg.driverName !== undefined && mc['Main_Driver'] !== undefined) {
          var drvStr = String(pkg.driverName || '').trim() + (pkg.driverPhone ? '\n' + String(pkg.driverPhone).trim() : '');
          main.getRange(targetRow, mc['Main_Driver'] + 1).setValue(drvStr);
        }
        if (pkg.plate !== undefined && mc['Plate_Number'] !== undefined) {
          main.getRange(targetRow, mc['Plate_Number'] + 1).setValue(String(pkg.plate || '').trim());
        }
        if (pkg.company !== undefined && mc['Transport_Company'] !== undefined) {
          main.getRange(targetRow, mc['Transport_Company'] + 1).setValue(String(pkg.company || '').trim());
        }
        return { success: true, auditRef: 'AUDIT-' + requestId };
      } catch (pe) { return { success: false, error: 'فشل تحليل الحزمة: ' + pe.message }; }
    }
    if (fieldName === 'Pax_Count') {
      var _n = parseInt(String(newValue || '').replace(/[^\d]/g, ''), 10);
      if (!isNaN(_n)) newValue = _n;
    }
    if (fieldName === 'Group_Number') {
      newValue = String(newValue || '').trim();
    }

    // 🎯 معالجة الوقت: كتابة كنص صريح بدون أي تحويل
    if (fieldName === 'Vehicle_Arrival_Time' && mc['Vehicle_Arrival_Time'] !== undefined) {
      var tStr = String(newValue || '').trim();
      var tMatch = tStr.match(/(\d{1,2}):(\d{2})/);
      if (tMatch) {
        var hh = parseInt(tMatch[1], 10); if (hh > 23) hh = hh % 24;
        var clean = ('0' + hh).slice(-2) + ':' + tMatch[2];
        var cellT = main.getRange(targetRow, mc['Vehicle_Arrival_Time'] + 1);
        cellT.setNumberFormat('@');
        cellT.setValue(clean);
        return { success: true, auditRef: 'AUDIT-' + requestId };
      }
    }

    if (fieldName && mc[fieldName] !== undefined) {
      main.getRange(targetRow, mc[fieldName] + 1).setValue(newValue);
    } else {
      if (mc['Execution_Status'] !== undefined) {
        main.getRange(targetRow, mc['Execution_Status'] + 1).setValue('ملغي');
      }
    }
    return { success: true, auditRef: 'AUDIT-' + requestId };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════
// 5. جلب الإشعارات
// ═══════════════════════════════════════════════════════════════════
function cc_getNotifications(payload) {
  try {
    payload = payload || {};
    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Notif_Queue');
    if (!sheet) return { status: 'ok', notifications: [], unread: 0 };
    var data = sheet.getDataRange().getValues();
    if (data.length < 2) return { status: 'ok', notifications: [], unread: 0 };

    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var email = String(sess.email || '').toLowerCase().trim();
    var isSuper = sess.isSuperUser === true;
    Logger.log('📬 [getNotifications] email=' + email + ' | role=' + sess.role + ' | isSuper=' + isSuper + ' | isExternal=' + sess.isExternal);

    var result = [];
    var unread = 0;
    var seen = 0, kept = 0;

    for (var i = data.length - 1; i >= 1; i--) {
      var row = data[i];
      var rec = String(row[cm['Recipient_Email']] || '').toLowerCase().trim();

      var canSee = false;
      if (isSuper) canSee = true;
      else if (rec === email) canSee = true;
      else if (rec === 'all') canSee = true;
      // البوابة: قد تحمل قيمة الوكيل بدل البريد
      else if (sess.agentNames && sess.agentNames.length > 0) {
        for (var a = 0; a < sess.agentNames.length; a++) {
          if (rec === String(sess.agentNames[a]).toLowerCase().trim()) { canSee = true; break; }
        }
      }

      seen++;
      if (!canSee) continue;
      kept++;

      var readAt = row[cm['Read_At']];
      var isRead = !!(readAt instanceof Date && readAt.getTime() > 0);
      if (!isRead) unread++;

      var titleP = _cc_parseI18n_(row[cm['Title']]);
      var bodyP  = _cc_parseI18n_(row[cm['Body']]);
      result.push({
        notifId: row[cm['Notif_ID']],
        timestamp: row[cm['Timestamp']] instanceof Date ? row[cm['Timestamp']].toISOString() : '',
        priority: row[cm['Priority']],
        title: typeof titleP === 'string' ? titleP : (titleP.ar || titleP.en || ''),
        body:  typeof bodyP  === 'string' ? bodyP  : (bodyP.ar  || bodyP.en  || ''),
        titleObj: (titleP && typeof titleP === 'object') ? titleP : null,
        bodyObj:  (bodyP  && typeof bodyP  === 'object') ? bodyP  : null,
        link: row[cm['Link']],
        requestId: row[cm['Request_ID']],
        isRead: isRead,
        recipientEmail: String(row[cm['Recipient_Email']] || '')
      });
      if (result.length >= 100) break;
    }

    Logger.log('📬 [getNotifications] scanned=' + seen + ' | kept=' + kept + ' | unread=' + unread);
    return { status: 'ok', notifications: result, unread: unread };
  } catch (e) {
    Logger.log('❌ [cc_getNotifications] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════
// 6. تحديد الإشعار كمقروء
// ═══════════════════════════════════════════════════════════════════
function cc_markNotificationRead(notifId) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Notif_Queue');
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(notifId)) {
        sheet.getRange(i + 1, 12).setValue(new Date()); // Read_At
        return { status: 'ok' };
      }
    }
    return { status: 'error', message: 'غير موجود' };
  } catch (e) { return { status: 'error', message: e.message }; }
}
// ═══════════════════════════════════════════════════════════════════
// 👁️ cc_getActivityLog — سجل نشاط المستخدمين (للمدير فقط)
// ═══════════════════════════════════════════════════════════════════
function cc_getActivityLog(payload) {
  try {
    payload = payload || {};
    var token = String(payload.sessionToken || '').trim();

    // 1) محاولة الحل العادي
    var sess = null;
    try { sess = _cc_resolveAnySession_(token); } catch(e) { Logger.log('⚠️ resolveAny: ' + e.message); }

    // 2) إذا فشل، fallback للمستخدم النشط (يعمل داخل Sheets Modal / Web App)
    if (!sess) {
      try {
        var activeEmail = Session.getActiveUser().getEmail();
        if (activeEmail) {
          sess = _cc_enrichSession_(activeEmail, '', '');
          Logger.log('🔄 [activity] fallback to active user: ' + activeEmail);
        }
      } catch(e) { Logger.log('⚠️ active fallback: ' + e.message); }
    }

    // 3) إذا فشل كل شيء، نتحقق يدوياً من الورقة إن كانت تحتوي بريد المستخدم
    if (!sess) {
      return {
        status: 'error',
        code: 'EXPIRED',
        message: 'لم يتم التعرف على المستخدم — أعد الدخول',
        debug_token_len: token.length,
        debug_has_active: (function(){ try { return !!Session.getActiveUser().getEmail(); } catch(e) { return false; } })()
      };
    }

    // 4) الفحص النهائي
    var roleLower = String(sess.role || '').toLowerCase();
    var isSuper = sess.isSuperUser === true
                  || roleLower === 'admin'
                  || roleLower === 'super_admin';
    Logger.log('👁️ [activity] email=' + sess.email + ' | role=' + roleLower + ' | isSuper=' + isSuper + ' | isExternal=' + sess.isExternal);

    if (!isSuper) {
      return {
        status: 'error',
        code: 'FORBIDDEN',
        message: 'غير مصرح — هذا التبويب للمدير فقط',
        debug_role: roleLower,
        debug_email: sess.email
      };
    }

    // 5) جلب البيانات
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('User_Activity_Log');
    if (!sheet || sheet.getLastRow() < 2) {
      return { status: 'ok', entries: [], summary: { total: 0, unique: 0, today: 0 } };
    }

    var lastRow = sheet.getLastRow();
    var lastCol = Math.max(sheet.getLastColumn(), 10);
    var take = Math.min(500, lastRow - 1);
    var startRow = Math.max(2, lastRow - take + 1);
    var data = sheet.getRange(startRow, 1, take, lastCol).getValues();
    var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var cm2 = {};
    headerRow.forEach(function(h, i) { if (h) cm2[String(h).trim()] = i; });

    var filterEmail = String(payload.filterEmail || '').toLowerCase().trim();
    var filterAction = String(payload.filterAction || '').toUpperCase().trim();
    var filterModule = String(payload.filterModule || '').toLowerCase().trim();
    var daysBack = parseInt(payload.daysBack || 7, 10);
    if (isNaN(daysBack) || daysBack < 1) daysBack = 7;
    var cutoff = Date.now() - daysBack * 86400000;

    var entries = [];
    var uniqueEmails = {};
    var todayCount = 0;
    var tz = Session.getScriptTimeZone();
    var todayStr = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');

    for (var i = data.length - 1; i >= 0; i--) {
      var r = data[i];
      var ts = r[cm2['Timestamp'] || 0];
      if (!(ts instanceof Date)) continue;
      if (ts.getTime() < cutoff) continue;

      var em = String(r[cm2['User_Email'] || 1] || '').toLowerCase();
      var ac = String(r[cm2['Action'] || 4] || '').toUpperCase();
      var md = String(r[cm2['Module'] || 5] || '').toLowerCase();

      if (filterEmail && em !== filterEmail) continue;
      if (filterAction && ac !== filterAction) continue;
      if (filterModule && md !== filterModule) continue;

      uniqueEmails[em] = true;
      var tsDay = Utilities.formatDate(ts, tz, 'yyyy-MM-dd');
      if (tsDay === todayStr) todayCount++;

      entries.push({
        timestamp: ts.toISOString(),
        email: em,
        name: String(r[cm2['User_Name'] || 2] || ''),
        role: String(r[cm2['User_Role'] || 3] || ''),
        action: ac,
        module: md,
        details: String(r[cm2['Details'] || 6] || ''),
        sessionId: String(r[cm2['Session_Id'] || 8] || '').substring(0, 20),
        operationNumber: cm2['Operation_Number'] !== undefined ? String(r[cm2['Operation_Number']] || '') : '',
        tripDate: (function() {
          if (cm2['Trip_Date'] === undefined) return '';
          var tv = r[cm2['Trip_Date']];
          if (!tv) return '';
          if (tv instanceof Date && !isNaN(tv.getTime())) {
            return Utilities.formatDate(tv, tz, 'yyyy-MM-dd');
          }
          return String(tv).trim().replace(/-/g, '/').substring(0, 10);
        })(),
        movementType: cm2['Movement_Type'] !== undefined ? String(r[cm2['Movement_Type']] || '') : '',
        route: cm2['Route'] !== undefined ? String(r[cm2['Route']] || '') : ''
      });
    }

    entries.sort(function(a, b) { return String(b.timestamp).localeCompare(String(a.timestamp)); });

    // ✅ قائمة المستخدمين الفريدين (للفلترة)
    var usersList = [];
    var usersSeen = {};
    entries.forEach(function(e) {
      if (e.email && !usersSeen[e.email]) {
        usersSeen[e.email] = true;
        usersList.push({ email: e.email, name: e.name || e.email, role: e.role || '' });
      }
    });
    usersList.sort(function(a, b) { return String(a.name).localeCompare(String(b.name)); });

    return {
      status: 'ok',
      entries: entries.slice(0, 200),
      summary: {
        total: entries.length,
        unique: Object.keys(uniqueEmails).length,
        today: todayCount,
        daysBack: daysBack
      },
      usersList: usersList,
      isSuperUser: true,
      debug_role: roleLower
    };
  } catch (e) {
    Logger.log('❌ [cc_getActivityLog] ' + e.message + '\n' + e.stack);
    return { status: 'error', message: e.message, debug_stack: e.stack };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 7. إحصائيات لوحة القيادة
// ═══════════════════════════════════════════════════════════════════
function cc_getDashboardStats(payload) {
  try {
    var sess = _cc_resolveSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED' };

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    var data = sheet.getDataRange().getValues();
    if (data.length < 2) return { status: 'ok', stats: {} };

    var headers = data[0];
    var cm = {};
    headers.forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var now = new Date();
    var pending = 0, inReview = 0, approved = 0, rejected = 0, overdue = 0, expired = 0;
    var today = 0;
    var responseTimes = [];
    var byPriority = { critical: 0, high: 0, normal: 0, low: 0 };

    var todayStr = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd');

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      if (!row[cm['Request_ID']]) continue;

      var status = String(row[cm['Status']] || '').toLowerCase();
      var ts = row[cm['Timestamp']];
      var tsStr = ts instanceof Date ? Utilities.formatDate(ts, Session.getScriptTimeZone(), 'yyyy-MM-dd') : '';
      if (tsStr === todayStr) today++;

      if (status === 'pending') {
        pending++;
        var pr = String(row[cm['Priority']] || 'normal').toLowerCase();
        if (byPriority[pr] !== undefined) byPriority[pr]++;
        var sla = row[cm['SLA_Deadline']];
        if (sla instanceof Date && sla.getTime() < now.getTime()) overdue++;
      } else if (status === 'in_review') inReview++;
      else if (status === 'approved' || status === 'applied') approved++;
      else if (status === 'rejected') rejected++;
      else if (status === 'expired') expired++;

      // متوسط زمن الاستجابة
      var decAt = row[cm['Approver_Decision_At']];
      if (ts instanceof Date && decAt instanceof Date && decAt.getTime() > 0) {
        responseTimes.push((decAt.getTime() - ts.getTime()) / 3600000); // ساعات
      }
    }

    var totalDecided = approved + rejected;
    var approvalRate = totalDecided > 0 ? Math.round((approved / totalDecided) * 100) : 0;
    var avgResponse = responseTimes.length > 0
      ? Math.round(responseTimes.reduce(function(a, b) { return a + b; }, 0) / responseTimes.length * 10) / 10
      : 0;
    var dtStats = cc_getDecisionTimeStats_();
    var avgDecisionHours = dtStats.avgHours || 0;
    var decisionMedianHours = dtStats.medianHours || 0;
    var decisionSamples = dtStats.samples || 0;
    var health = cc_getHealthScore_();
    var breaches = cc_predictBreaches_(4);

    return {
      status: 'ok',
      stats: {
        total: data.length - 1,
        today: today,
        pending: pending,
        inReview: inReview,
        approved: approved,
        rejected: rejected,
        expired: expired,
        overdue: overdue,
        approvalRate: approvalRate,
        avgResponseHours: avgResponse,
        avgDecisionHours: avgDecisionHours,
        decisionMedianHours: decisionMedianHours,
        decisionSamples: decisionSamples,
        health: health,
        breaches: breaches,
        byPriority: byPriority
      }
    };
  } catch (e) {
    Logger.log('❌ [cc_getDashboardStats] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════
// 8. جلب قواعد الموافقة (للعرض في الواجهة)
// ═══════════════════════════════════════════════════════════════════
function cc_getApprovalRules() {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Rules');
    if (!sheet) return { status: 'ok', rules: [] };
    var data = sheet.getDataRange().getValues();
    if (data.length < 2) return { status: 'ok', rules: [] };

    var headers = data[0];
    var cm = {};
    headers.forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var rules = [];
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      if (!row[cm['Rule_ID']]) continue;
      rules.push({
        ruleId: row[cm['Rule_ID']],
        requestType: row[cm['Request_Type']],
        conditionField: row[cm['Condition_Field']],
        conditionOperator: row[cm['Condition_Operator']],
        conditionValue: row[cm['Condition_Value']],
        approverRole: row[cm['Approver_Role']],
        slaHours: row[cm['SLA_Hours']],
        priority: row[cm['Priority']],
        active: row[cm['Active']] === true || row[cm['Active']] === 'TRUE',
        notes: row[cm['Notes']]
      });
    }
    return { status: 'ok', rules: rules };
  } catch (e) { return { status: 'error', message: e.message }; }
}

// ═══════════════════════════════════════════════════════════════════
// ⚙️ دوال مساعدة داخلية
// ═══════════════════════════════════════════════════════════════════

/** حل الجلسة: من التوكن أو من المستخدم النشط (للتجارب) */
/**
 * 🔐 حل الجلسة — صارم: لا Fallback، لا ثقة بالواجهة
 * يعيد null إذا لم يوجد توكن صالح أو إذا كان الدور غير مصرح
 */
/**
 * 🔐 حل الجلسة — صارم + يدعم توكن cc_verifyAccess_
 */
function _cc_resolveSession_(token) {
  // 1. جرب قراءة التوكن من Cache (الأسرع)
  if (token && String(token).trim() !== '' && token !== 'menu_session') {
    try {
      var raw = CacheService.getScriptCache().get('cc_token_' + token);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && p.email) {
          var s1 = _cc_enrichSession_(p.email, p.role, p.name);
          if (s1) return s1;
        }
      }
    } catch (e) { Logger.log('cache read: ' + e.message); }
  }

  // 2. ✅ Fallback مضمون: المستخدم النشط (يعمل داخل Modal Sheets)
  try {
    var activeEmail = Session.getActiveUser().getEmail();
    if (activeEmail) {
      var s2 = _cc_enrichSession_(activeEmail, '', '');
      if (s2) return s2;
    }
  } catch (e) { Logger.log('active user: ' + e.message); }

  // 3. فشل كامل — رفض
  return null;
}
/**
 * إثراء الجلسة ببيانات Users + التحقق من الصلاحية
 */
function _cc_enrichSession_(email, roleHint, nameHint) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
    if (!sheet) return null;
    var data = sheet.getDataRange().getValues();
    if (data.length < 2) return null;

    var headers = data[0].map(function(h) { return String(h || '').trim(); });
    function colIdx(n) { return headers.indexOf(n); }
    var emailCol = colIdx('Email'), roleCol = colIdx('Role'),
        activeCol = colIdx('Active'), nameCol = colIdx('Name'),
        nameEnCol = colIdx('Name_EN'),
        agentNameCol = colIdx('Agent_Name'), agentNamesCol = colIdx('Agent_Names'),
        companyCol = colIdx('Company_Name'), mandoubForCol = colIdx('Mandoub_For');

    if (emailCol === -1 || roleCol === -1) return null;

    var INTERNAL = ['admin', 'super_admin', 'supervisor', 'editor', 'viewer', 'coordinator'];
    var EXTERNAL = ['agent', 'mandoub', 'transport_company', 'umrah_company'];
    var ALLOWED = INTERNAL.concat(EXTERNAL);

    for (var i = 1; i < data.length; i++) {
      var rowEmail = String(data[i][emailCol] || '').trim().toLowerCase();
      if (rowEmail !== String(email || '').trim().toLowerCase()) continue;

      var role = String(data[i][roleCol] || '').trim().toLowerCase();
      var active = String(data[i][activeCol] || '').trim().toLowerCase();
      var name = String(data[i][nameCol] || nameHint || email).trim();
      var nameEn = nameEnCol !== -1 ? String(data[i][nameEnCol] || '').trim() : '';

      if (active === 'blocked' || active === 'inactive' || active === 'false' || active === '0') return null;
      if (ALLOWED.indexOf(role) === -1) return null;

      var isSuper = (role === 'admin' || role === 'super_admin');
      var isApprover = (isSuper || role === 'supervisor');
      var isCoordinator = (role === 'coordinator');
      var isExternal = EXTERNAL.indexOf(role) !== -1;

      var singleAgent = agentNameCol !== -1 ? String(data[i][agentNameCol] || '').trim() : '';
      var multiStr = agentNamesCol !== -1 ? String(data[i][agentNamesCol] || '').trim() : '';
      var agentNames = [];
      if (multiStr) agentNames = multiStr.split(/[\n,;]+/).map(function(s) { return s.trim(); }).filter(Boolean);
      if (!agentNames.length && singleAgent) agentNames = [singleAgent];

      return {
        email: String(data[i][emailCol]).trim(),
        role: role, name: name, nameEn: nameEn,
        isSuperUser: isSuper, isApprover: isApprover, isExternal: isExternal,
        isCoordinator: isCoordinator,
        agentName: singleAgent, agentNames: agentNames,
        companyName: companyCol !== -1 ? String(data[i][companyCol] || '').trim() : '',
        mandoubFor: mandoubForCol !== -1 ? String(data[i][mandoubForCol] || '').trim() : ''
      };
    }
  } catch (e) { Logger.log('❌ [_cc_enrichSession_] ' + e.message); }
  return null;
}
/** جلب القيمة الحالية لحقل من Main_Operations */
function cc_getCurrentFieldValue_(movementKey, opNumber, tripDate, fieldName) {
  try {
    var main = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
    var lastRow = main.getLastRow();
    if (lastRow < 3) return null;
    var lastCol = main.getLastColumn();
    var range = main.getRange(1, 1, lastRow, lastCol);
    var display = range.getDisplayValues(); // 🎯 نص معروض — بدون أي تحويل مناطق زمنية
    var headers = display[0].map(function(h) { return String(h || '').trim(); });
    var cm = {};
    headers.forEach(function(h, i) { if (h) cm[h] = i; });

    var targetDate = String(tripDate || '').replace(/-/g, '/');
    for (var i = 2; i < display.length; i++) {
      var row = display[i];
      var rMk = cm['Movement_Key'] !== undefined ? String(row[cm['Movement_Key']] || '').trim() : '';
      var rOp = String(row[cm['Operation_Number']] || '').trim();
      var rDate = String(row[cm['Date']] || '').trim().replace(/-/g, '/');
      var match = movementKey ? (rMk === String(movementKey).trim()) : (rOp === String(opNumber).trim() && rDate === targetDate);
      if (!match) continue;

      if (fieldName === 'Driver_Vehicle_Package') {
        var drv = cm['Main_Driver'] !== undefined ? String(row[cm['Main_Driver']] || '') : '';
        var lines = drv.split('\n');
        return JSON.stringify({
          driverName: (lines[0] || '').trim(),
          driverPhone: (lines[1] || '').trim(),
          plate: cm['Plate_Number'] !== undefined ? String(row[cm['Plate_Number']] || '').trim() : '',
          company: cm['Transport_Company'] !== undefined ? String(row[cm['Transport_Company']] || '').trim() : ''
        });
      }

      if (!fieldName || cm[fieldName] === undefined) return '';

      if (fieldName === 'Vehicle_Arrival_Time') {
        var tRaw = String(row[cm[fieldName]] || '').trim();
        var tM = tRaw.match(/(\d{1,2}):(\d{2})/);
        if (tM) { var h = parseInt(tM[1], 10); if (h > 23) h = h % 24; return ('0' + h).slice(-2) + ':' + tM[2]; }
        return tRaw;
      }
      return String(row[cm[fieldName]] || '').trim();
    }
    return null;
  } catch (e) { Logger.log('❌ [cc_getCurrentFieldValue_] ' + e.message); return null; }
}

/** التحقق من وجود طلب معلق */
function cc_hasPendingRequest_(email, movementKey, fieldName) {
  var blocked = cc_getPendingFields_(email, movementKey);
  if (!fieldName) return blocked.length > 0;
  return blocked.indexOf(String(fieldName).trim()) !== -1;
}

function cc_getPendingFields_(email, movementKey) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet || sheet.getLastRow() < 2) return [];
    var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 23).getValues();
    var targetEmail = String(email || '').toLowerCase().trim();
    var targetMk = String(movementKey || '').trim();
    var blocked = [];
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var rEmail = String(r[2] || '').toLowerCase().trim();
      var rMk = String(r[7] || '').trim();
      var rStatus = String(r[14] || '').toLowerCase().trim();
      var rField = String(r[9] || '').trim();
      if (rEmail === targetEmail && rMk === targetMk && rStatus === 'pending' && rField) {
        if (blocked.indexOf(rField) === -1) blocked.push(rField);
      }
    }
    return blocked;
  } catch (e) {
    Logger.log('❌ [cc_getPendingFields_] ' + e.message);
    return [];
  }
}

/** حل قاعدة الموافقة */
function cc_resolveApprovalRule_(requestType, fieldName) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Rules');
  if (!sheet) return null;
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (data[i][8] !== true && data[i][8] !== 'TRUE') continue;
    if (String(data[i][1]) !== String(requestType)) continue;
    if (String(data[i][2]) === 'Field_Name' && fieldName) {
      var allowed = String(data[i][4] || '').split(',').map(function(s) { return s.trim(); });
      if (allowed.indexOf(String(fieldName)) === -1) continue;
    }
    return {
      approverRole: data[i][5],
      slaHours: Number(data[i][6]) || CC_CONFIG.SLA_HOURS.normal,
      priority: data[i][7] || 'normal'
    };
  }
  return null;
}

/** جلب بريد الموافق حسب الدور */
function cc_getApproverEmailByRole_(role) {
  try {
    var cache = CacheService.getScriptCache();
    var cacheKey = 'cc_approver_' + String(role || '').toLowerCase();
    var cached = cache.get(cacheKey);
    var baseEmail = cached;

    if (!baseEmail) {
      var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
      if (!sheet) return CC_CONFIG.CRITICAL_EMAIL;
      var data = sheet.getDataRange().getValues();
      var h = data[0].map(function(x) { return String(x || '').trim(); });
      var iRole = h.indexOf('Role'), iActive = h.indexOf('Active'), iEmail = h.indexOf('Email');
      for (var i = 1; i < data.length; i++) {
        var r = String(data[i][iRole] || '').toLowerCase().trim();
        var a = String(data[i][iActive] || '').toLowerCase().trim();
        if (r === String(role).toLowerCase() && (a === 'active' || a === 'true' || a === '')) {
          baseEmail = String(data[i][iEmail] || '').trim();
          break;
        }
      }
      if (!baseEmail) baseEmail = CC_CONFIG.CRITICAL_EMAIL;
      cache.put(cacheKey, baseEmail, 120);
    }

    // ✅ تحقق: هل الموافق المختار في إجازة (له تفويض نشط)؟
    try {
      var delegs = _cleanupExpiredDelegations_();
      var baseLower = String(baseEmail).toLowerCase();
      for (var j = 0; j < delegs.length; j++) {
        if (String(delegs[j].from).toLowerCase() === baseLower) {
          Logger.log('👤 [approver] ' + baseEmail + ' مفوَّض إلى ' + delegs[j].to);
          return delegs[j].to;
        }
      }
    } catch(de) { Logger.log('⚠️ delegation routing: ' + de.message); }

    return baseEmail;
  } catch (e) { return CC_CONFIG.CRITICAL_EMAIL; }
}
// ═══════════════════════════════════════════════════════════════════
// 🌐 ترجمة التذكيرات حسب لغة المستلم
// ═══════════════════════════════════════════════════════════════════
function cc_getRecipientLang_(email) {
  try {
    if (!email) return 'ar';
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
    if (!sheet) return 'ar';
    var data = sheet.getDataRange().getValues();
    if (data.length < 2) return 'ar';
    var headers = data[0].map(function(h){ return String(h||'').trim(); });
    var emailCol = headers.indexOf('Email');
    var langCol = headers.indexOf('Language_Preference');
    if (emailCol === -1) return 'ar';
    var target = String(email).trim().toLowerCase();
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][emailCol]||'').trim().toLowerCase() !== target) continue;
      var lang = langCol !== -1 ? String(data[i][langCol]||'').trim().toLowerCase() : 'ar';
      return ['ar','en','bn','ur'].indexOf(lang) === -1 ? 'ar' : lang;
    }
  } catch(e) {}
  return 'ar';
}

var CC_REMINDER_I18N = {
  ar: {
    dir:'rtl',
    t75:'🔔 تذكير — طلب {id}', t90:'⚠️ اقتراب من موعد SLA — {id}',
    t100:'🔴 تجاوز موعد SLA — {id}', t120:'🚨 تصعيد عاجل — تجاوز SLA للطلب {id}',
    tManual:'🔔 تذكير يدوي — طلب {id}',
    lblOperation:'رقم التشغيل: ', lblField:'الحقل: ', lblRequester:'مقدم الطلب: ',
    lblTripDate:'تاريخ الرحلة: ', lblRemaining:'متبقٍ ~{n} دقيقة', lblOverdue:'متأخر ~{n} دقيقة',
    lblManualBody:'{sender} يُذكّر بطلب {op}', lblManualField:' (تعديل {field})',
    emailLabel75:'تذكير', emailLabel90:'اقتراب من الموعد',
    emailLabel100:'تجاوز موعد SLA', emailLabel120:'تصعيد عاجل',
    footer:'SkyTouch Operations — مركز القيادة'
  },
  en: {
    dir:'ltr',
    t75:'🔔 Reminder — Request {id}', t90:'⚠️ Approaching SLA — {id}',
    t100:'🔴 SLA Overdue — {id}', t120:'🚨 Urgent Escalation — SLA exceeded for {id}',
    tManual:'🔔 Manual Reminder — Request {id}',
    lblOperation:'Operation #: ', lblField:'Field: ', lblRequester:'Requester: ',
    lblTripDate:'Trip date: ', lblRemaining:'~{n} min remaining', lblOverdue:'~{n} min overdue',
    lblManualBody:'{sender} reminds about request {op}', lblManualField:' (editing {field})',
    emailLabel75:'Reminder', emailLabel90:'Approaching Deadline',
    emailLabel100:'SLA Overdue', emailLabel120:'Urgent Escalation',
    footer:'SkyTouch Operations — Command Center'
  },
  bn: {
    dir:'ltr',
    t75:'🔔 রিমাইন্ডার — অনুরোধ {id}', t90:'⚠️ SLA-এর কাছাকাছি — {id}',
    t100:'🔴 SLA মেয়াদোত্তীর্ণ — {id}', t120:'🚨 জরুরি এস্কেলেশন — {id} এর SLA ছাড়িয়েছে',
    tManual:'🔔 ম্যানুয়াল রিমাইন্ডার — অনুরোধ {id}',
    lblOperation:'অপারেশন #: ', lblField:'ফিল্ড: ', lblRequester:'অনুরোধকারী: ',
    lblTripDate:'ট্রিপের তারিখ: ', lblRemaining:'~{n} মিনিট বাকি', lblOverdue:'~{n} মিনিট বিলম্বিত',
    lblManualBody:'{sender} অনুরোধ {op} সম্পর্কে মনে করিয়ে দিচ্ছেন', lblManualField:' ({field} সম্পাদনা)',
    emailLabel75:'রিমাইন্ডার', emailLabel90:'সময়সীমার কাছাকাছি',
    emailLabel100:'SLA মেয়াদোত্তীর্ণ', emailLabel120:'জরুরি এস্কেলেশন',
    footer:'SkyTouch Operations — কমান্ড সেন্টার'
  },
  ur: {
    dir:'rtl',
    t75:'🔔 یاد دہانی — درخواست {id}', t90:'⚠️ SLA کے قریب — {id}',
    t100:'🔴 SLA میعاد ختم — {id}', t120:'🚨 فوری ایسکلیشن — {id} کے لیے SLA سے تجاوز',
    tManual:'🔔 دستی یاد دہانی — درخواست {id}',
    lblOperation:'آپریشن #: ', lblField:'فیلڈ: ', lblRequester:'درخواست دہندہ: ',
    lblTripDate:'سفر کی تاریخ: ', lblRemaining:'~{n} منٹ باقی', lblOverdue:'~{n} منٹ تاخیر',
    lblManualBody:'{sender} درخواست {op} کی یاد دہانی کروا رہے ہیں', lblManualField:' ({field} میں ترمیم)',
    emailLabel75:'یاد دہانی', emailLabel90:'میعاد کے قریب',
    emailLabel100:'SLA میعاد ختم', emailLabel120:'فوری ایسکلیشن',
    footer:'SkyTouch Operations — کمانڈ سینٹر'
  }
};
function cc_i18n_(lang) { return CC_REMINDER_I18N[lang] || CC_REMINDER_I18N.ar; }
function cc_fmt_(str, vars) { return String(str).replace(/\{(\w+)\}/g, function(m,k){ return vars[k] !== undefined ? vars[k] : m; }); }

/** إضافة ساعات عمل (تجاهل الليل وعطلة نهاية الأسبوع) */
function cc_addBusinessHours_(startDate, hours) {
  var d = new Date(startDate.getTime());
  var remaining = hours;
  var guard = 0;
  while (remaining > 0 && guard < 1000) {
    guard++;
    var day = d.getDay();
    var hour = d.getHours();
    // إذا كان اليوم عطلة → انتقل لليوم التالي 09:00
    if (CC_CONFIG.BUSINESS_DAYS.indexOf(day) === -1) {
      d.setDate(d.getDate() + 1);
      d.setHours(CC_CONFIG.BUSINESS_START_HOUR, 0, 0, 0);
      continue;
    }
    // قبل بداية العمل → 09:00
    if (hour < CC_CONFIG.BUSINESS_START_HOUR) {
      d.setHours(CC_CONFIG.BUSINESS_START_HOUR, 0, 0, 0);
      continue;
    }
    // بعد نهاية العمل → اليوم التالي 09:00
    if (hour >= CC_CONFIG.BUSINESS_END_HOUR) {
      d.setDate(d.getDate() + 1);
      d.setHours(CC_CONFIG.BUSINESS_START_HOUR, 0, 0, 0);
      continue;
    }
    // داخل ساعات العمل → كم ساعة متبقية اليوم؟
    var hoursLeftToday = CC_CONFIG.BUSINESS_END_HOUR - d.getHours()
                       - (d.getMinutes() / 60);
    if (remaining <= hoursLeftToday) {
      d.setTime(d.getTime() + remaining * 3600000);
      remaining = 0;
    } else {
      remaining -= hoursLeftToday;
      d.setDate(d.getDate() + 1);
      d.setHours(CC_CONFIG.BUSINESS_START_HOUR, 0, 0, 0);
    }
  }
  return d;
}

/** إدراج إشعار في الطابور */
function cc_enqueueNotification_(notif) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Notif_Queue');
    var notifId = 'NTF-' + Utilities.getUuid().slice(0, 8);
    var titleSer = _cc_serI18n_(notif.title);
    var bodySer = _cc_serI18n_(notif.body);
    sheet.appendRow([
      notifId, new Date(), notif.recipientEmail || '', 'in_app',
      notif.priority || 'normal', titleSer, bodySer,
      notif.link || '', notif.requestId || '', 'queued', '', '',
      notif.type || 'regular', notif.reminderLevel || ''
    ]);

    // ✅ critical → بريد فوري + Telegram
    if (notif.priority === 'critical') {
      try {
        MailApp.sendEmail({
          to: CC_CONFIG.CRITICAL_EMAIL,
          subject: notif.title,
          htmlBody: '<div style="font-family:Tajawal,Arial;direction:rtl;padding:20px">'
            + '<h2 style="color:#EF4444">🔴 إشعار عاجل — SkyTouch</h2>'
            + '<p><strong>' + notif.title + '</strong></p>'
            + '<p>' + (notif.body || '') + '</p>'
            + '<p style="color:#64748b;font-size:12px">مركز القيادة — SkyTouch Operations</p></div>'
        });
      } catch (mailErr) { Logger.log('⚠️ mail: ' + mailErr.message); }

      try {
        if (typeof tgNotifyEvent === 'function') {
          tgNotifyEvent('approval_critical', notif);
        }
      } catch (tgErr) { Logger.log('⚠️ telegram: ' + tgErr.message); }
    }
  } catch (e) {
    Logger.log('❌ [cc_enqueueNotification_] ' + e.message);
  }
}
/**
 * ✅ التحقق من وصول المستخدم النشط (لـ Modal)
 * تعتمد على Session.getActiveUser() — آمنة داخل سياق Sheets
 */
/**
 * ✅ التحقق من وصول المستخدم النشط + إنشاء توكن جلسة صالح
 */
function cc_verifyAccess_(payload) {
  try {
    payload = payload || {};
    var email = '';

    // Path 1: External token (from portal web app access)
    if (payload.sessionToken) {
      var ext = _validateSession_(payload.sessionToken);
      if (ext && ext.email) email = ext.email;
    }

    // Path 2: Session user (modal case)
    if (!email) {
      try { email = Session.getActiveUser().getEmail() || ''; } catch(e) {}
    }

    if (!email) {
      return { status: 'error', code: 'NO_USER',
        message: 'لا يوجد مستخدم نشط. يرجى الدخول من البوابة أو تسجيل الدخول إلى Google.' };
    }

    var session = _cc_enrichSession_(email, '', '');
    if (!session) {
      return { status: 'error', code: 'FORBIDDEN',
        message: 'غير مصرح. تأكد من تسجيل بريدك (' + email + ') في ورقة Users مع Active=active.' };
    }

    var token = Utilities.getUuid();
    CacheService.getScriptCache().put('cc_token_' + token, JSON.stringify({
      email: session.email, role: session.role, name: session.name,
      isExternal: session.isExternal, agentName: session.agentName,
      agentNames: session.agentNames, companyName: session.companyName,
      mandoubFor: session.mandoubFor
    }), 1800);

    return { status: 'ok', user: session, token: token,
      isSuperUser: session.isSuperUser, isApprover: session.isApprover,
      isExternal: session.isExternal };
  } catch (e) {
    Logger.log('❌ [cc_verifyAccess_] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
function cc_diagnostic() {
  var required = [
    'cc_verifyAccess_', 'cc_getRequests', 'cc_decideApprovalRequest',
    'cc_getNotifications', 'cc_markNotificationRead',
    'cc_getDashboardStats', 'cc_getApprovalRules',
    'cc_createApprovalRequest', 'cc_applyApprovedChange_',
    'cc_resolveApprovalRule_', 'cc_getApproverEmailByRole_',
    'cc_addBusinessHours_', 'cc_enqueueNotification_',
    'cc_getCurrentFieldValue_', 'cc_hasPendingRequest_',
    '_cc_resolveSession_', '_cc_enrichSession_'
  ];
  var present = [], missing = [];
  for (var i = 0; i < required.length; i++) {
    var name = required[i];
    var exists = false;
    try { exists = (eval('typeof ' + name) === 'function'); } catch(e) {}
    if (exists) present.push(name); else missing.push(name);
  }
  var msg = '✅ موجودة: ' + present.length + '\n' +
            '❌ مفقودة: ' + missing.length + '\n\n' +
            (missing.length ? 'المفقودة:\n• ' + missing.join('\n• ') : '');
  try { SpreadsheetApp.getUi().alert(msg); } catch(e) { Logger.log(msg); }
  return { present: present, missing: missing };
}
/**
 * ✅ Alias عام لـ cc_verifyAccess_
 * سبب الوجود: Apps Script لا يصدّر الدوال المنتهية بـ _ عبر google.script.run
 */
function cc_verifyAccess(payload) {
  return cc_verifyAccess_(payload);
}
/**
 * ✅ التحقق من محتوى ورقة Approval_Requests (اختبار سريع)
 */
function cc_checkRequestsSheet() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
  if (!sheet) { Logger.log('❌ الورقة غير موجودة'); return; }
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  Logger.log('📊 الصفوف: ' + lastRow + ' | الأعمدة: ' + lastCol);
  if (lastRow < 2) { Logger.log('⚠️ لا توجد بيانات — تحتاج تشغيل cc_forceReseed'); return; }
  var data = sheet.getRange(1, 1, Math.min(5, lastRow), lastCol).getValues();
  data.forEach(function(row, i) {
    Logger.log('صف ' + i + ': ' + JSON.stringify(row.slice(0, 8)));
  });
}

/**
 * ✅ إعادة seed البيانات التجريبية قسرياً (تحذف القديم أولاً)
 */
function cc_forceReseed() {
  _requireOwner_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var reqSheet = ss.getSheetByName('Approval_Requests');
  var notifSheet = ss.getSheetByName('Notif_Queue');
  if (reqSheet && reqSheet.getLastRow() > 1) reqSheet.deleteRows(2, reqSheet.getLastRow() - 1);
  if (notifSheet && notifSheet.getLastRow() > 1) notifSheet.deleteRows(2, notifSheet.getLastRow() - 1);
  cc_seedDemoData_(reqSheet, notifSheet);
  Logger.log('✅ أُعيد seed البيانات: 3 طلبات + 3 إشعارات');
}
/**
 * ✅ تشخيص كامل لجدول الطلبات — شغّلها من المحرر
 */
function cc_diagRequests() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Approval_Requests');
  if (!sheet) { Logger.log('❌ الورقة غير موجودة'); return; }

  Logger.log('═══════════════════════════════════════');
  Logger.log('📊 الصفوف الكلي: ' + sheet.getLastRow());
  Logger.log('📊 الأعمدة الكلي: ' + sheet.getLastColumn());

  var data = sheet.getDataRange().getValues();
  Logger.log('📋 العناوين:');
  data[0].forEach(function(h, i) {
    Logger.log('   [' + i + '] ' + h);
  });

  Logger.log('');
  Logger.log('📋 الصفوف البيانات:');
  for (var i = 1; i < Math.min(data.length, 5); i++) {
    Logger.log('صف ' + i + ': ' + JSON.stringify(data[i].slice(0, 10)));
  }

  Logger.log('');
  Logger.log('🔐 اختبار _cc_resolveSession_:');
  var sess = _cc_resolveSession_('');
  Logger.log('   ' + (sess ? '✅ نجح | ' + sess.email + ' | role=' + sess.role + ' | isSuper=' + sess.isSuperUser : '❌ فشل'));

  Logger.log('');
  Logger.log('🔍 اختبار cc_getRequests مباشرة:');
  var result = cc_getRequests({ statusFilter: 'all' });
  Logger.log('   status: ' + result.status);
  if (result.status === 'ok') {
    Logger.log('   count: ' + result.count);
    Logger.log('   isSuperUser: ' + result.isSuperUser);
    if (result.requests.length > 0) {
      Logger.log('   أول طلب: ' + JSON.stringify(result.requests[0]).substring(0, 300));
    }
  } else {
    Logger.log('   ❌ message: ' + result.message);
  }
  Logger.log('═══════════════════════════════════════');
}
/**
 * ✅ تنسيق آمن للقيم (يحل مشكلة 1899 في الوقت)
 */
function _cc_smartValue_(val, fieldName) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return '';
    var y = val.getFullYear();
    if (y < 1950) {
      var t = Utilities.formatDate(val, 'GMT+3', 'HH:mm');
      return t;
    }
    if (fieldName === 'Trip_Date' || fieldName === 'Date') return Utilities.formatDate(val, 'GMT+3', 'yyyy-MM-dd');
    return Utilities.formatDate(val, 'GMT+3', 'yyyy-MM-dd HH:mm');
  }
  var str = String(val).trim();
  if (/1899|Sat Dec 30|GMT[+-]/.test(str)) {
    var m = str.match(/(\d{1,2}):(\d{2})/);
    if (m) { var h = parseInt(m[1], 10); if (h > 23) h = h % 24; return ('0' + h).slice(-2) + ':' + m[2]; }
  }
  return str;
}

function _cc_isoDate_(v) {
  if (!v) return '';
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString();
  var d = new Date(v);
  return isNaN(d.getTime()) ? '' : d.toISOString();
}
/**
 * ✅ تحويل الطلب إلى "قيد المراجعة"
 */
function cc_markInReview(payload) {
  try {
    payload = payload || {};
    var sess = _cc_resolveSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };

    if (!sess.isApprover && !sess.isSuperUser) {
      return { status: 'error', code: 'FORBIDDEN', message: 'غير مصرح' };
    }

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    var data = sheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var rowIdx = -1;
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][cm['Request_ID']]) === String(payload.requestId)) { rowIdx = i; break; }
    }
    if (rowIdx === -1) return { status: 'error', message: 'الطلب غير موجود' };

    var currentStatus = String(data[rowIdx][cm['Status']] || '').toLowerCase();
    if (currentStatus !== 'pending' && currentStatus !== 'in_review') {
      return { status: 'error', message: 'لا يمكن تغيير حالة هذا الطلب' };
    }

    sheet.getRange(rowIdx + 1, cm['Status'] + 1).setValue('in_review');
    if (payload.note) {
      sheet.getRange(rowIdx + 1, cm['Approver_Note'] + 1).setValue(payload.note);
    }

    try {
      commLog_add({
        movementKey: String(data[rowIdx][cm['Movement_Key']] || ''),
        operationNumber: String(data[rowIdx][cm['Operation_Number']] || ''),
        date: String(data[rowIdx][cm['Trip_Date']] || ''),
        direction: 'in', type: 'in_review',
        recipient: 'النظام',
        content: '🔍 الطلب ' + payload.requestId + ' قيد المراجعة',
        sender: sess.name || sess.email,
        notes: payload.note || ''
      });
    } catch(e) {}

    return { status: 'ok', newStatus: 'in_review' };
  } catch (e) {
    Logger.log('❌ [cc_markInReview] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 🧹 تنسيق أي قيمة للعرض في الملخص AI (يحول Date إلى yyyy-MM-dd)
// ═══════════════════════════════════════════════════════════════════
function _formatFieldValueForAI_(fieldName, value) {
  if (value === null || value === undefined || value === '') return '—';

  // 1. Date object
  if (value instanceof Date && !isNaN(value.getTime())) {
    if (fieldName === 'Date') return Utilities.formatDate(value, 'GMT+3', 'yyyy-MM-dd');
    if (fieldName === 'Vehicle_Arrival_Time') return Utilities.formatDate(value, 'GMT+3', 'HH:mm');
    return Utilities.formatDate(value, 'GMT+3', 'yyyy-MM-dd HH:mm');
  }

  var s = String(value).trim();

  // 2. نص يحتوي تاريخ بصيغة JS (Sat Oct 31 ... GMT+0300)
  if (/GMT|(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+\w{3}\s+\d{2}\s+\d{4}/.test(s)) {
    try {
      var d = new Date(s);
      if (!isNaN(d.getTime())) {
        if (fieldName === 'Date') return Utilities.formatDate(d, 'GMT+3', 'yyyy-MM-dd');
        if (fieldName === 'Vehicle_Arrival_Time') return Utilities.formatDate(d, 'GMT+3', 'HH:mm');
        return Utilities.formatDate(d, 'GMT+3', 'yyyy-MM-dd HH:mm');
      }
    } catch(e) {}
  }

  // 3. نص HH:mm أو HH:mm:ss → نأخذ HH:mm
  if (fieldName === 'Vehicle_Arrival_Time') {
    var m = s.match(/(\d{1,2}):(\d{2})/);
    if (m) {
      var hh = parseInt(m[1], 10); if (hh > 23) hh = hh % 24;
      return ('0' + hh).slice(-2) + ':' + m[2];
    }
  }

  // 4. نص عادي
  return s;
}
// ═══════════════════════════════════════════════════════════════════
// 🎯 AI Approval Summary — ملخص نصي ذكي لطلب (Gemini + Cache)
// ═══════════════════════════════════════════════════════════════════
var _AI_FIELD_LABELS_ = {
  ar: { Date:'📅 التاريخ', Vehicle_Arrival_Time:'⏰ وقت الحضور', Flight_Number_Time:'✈️ رحلة الطيران',
    From:'📍 من', To:'🎯 إلى', Main_Driver:'👤 السائق', Plate_Number:'🅿️ رقم اللوحة',
    Transport_Company:'🏢 شركة النقل', Group_Number:'🗂️ رقم المجموعة', Pax_Count:'👥 عدد الركاب',
    Notes:'📝 ملاحظات', Group_Leader_Mobile:'📞 رئيس المجموعة', Amount_SAR:'💰 المبلغ',
    Driver_Vehicle_Package:'🚐 السائق والمركبة' },
  en: { Date:'📅 Date', Vehicle_Arrival_Time:'⏰ Arrival Time', Flight_Number_Time:'✈️ Flight',
    From:'📍 From', To:'🎯 To', Main_Driver:'👤 Driver', Plate_Number:'🅿️ Plate',
    Transport_Company:'🏢 Transport', Group_Number:'🗂️ Group', Pax_Count:'👥 Pax',
    Notes:'📝 Notes', Group_Leader_Mobile:'📞 Group Leader', Amount_SAR:'💰 Amount',
    Driver_Vehicle_Package:'🚐 Driver & Vehicle' },
  bn: { Date:'📅 তারিখ', Vehicle_Arrival_Time:'⏰ সময়', Flight_Number_Time:'✈️ ফ্লাইট',
    From:'📍 থেকে', To:'🎯 পর্যন্ত', Main_Driver:'👤 চালক', Plate_Number:'🅿️ প্লেট',
    Transport_Company:'🏢 কোম্পানি', Group_Number:'🗂️ গ্রুপ', Pax_Count:'👥 যাত্রী',
    Notes:'📝 নোট', Group_Leader_Mobile:'📞 লিডার', Amount_SAR:'💰 পরিমাণ',
    Driver_Vehicle_Package:'🚐 চালক ও যান' },
  ur: { Date:'📅 تاریخ', Vehicle_Arrival_Time:'⏰ وقت', Flight_Number_Time:'✈️ پرواز',
    From:'📍 سے', To:'🎯 تک', Main_Driver:'👤 ڈرائیور', Plate_Number:'🅿️ پلیٹ',
    Transport_Company:'🏢 کمپنی', Group_Number:'🗂️ گروپ', Pax_Count:'👥 مسافر',
    Notes:'📝 نوٹس', Group_Leader_Mobile:'📞 لیڈر', Amount_SAR:'💰 رقم',
    Driver_Vehicle_Package:'🚐 ڈرائیور اور گاڑی' }
};
function _aiFieldLabel_(lang, field) {
  var m = _AI_FIELD_LABELS_[lang] || _AI_FIELD_LABELS_.ar;
  return m[field] || field;
}
function _aiTimeText_(minutesLeft, lang) {
  if (minutesLeft === null || minutesLeft === undefined) return '';
  var L = {
    ar: { left:'متبقٍ', over:'تجاوز', min:'دقيقة', hr:'ساعة', and:'و' },
    en: { left:'Remaining', over:'Overdue', min:'min', hr:'hr', and:'and' },
    bn: { left:'বাকি', over:'বিলম্বিত', min:'মিনিট', hr:'ঘণ্টা', and:'এবং' },
    ur: { left:'باقی', over:'تاخیر', min:'منٹ', hr:'گھنٹہ', and:'اور' }
  };
  var d = L[lang] || L.ar;
  var abs = Math.abs(minutesLeft);
  var prefix = minutesLeft < 0 ? d.over : d.left;
  if (abs >= 60) {
    var h = Math.floor(abs / 60), m = abs % 60;
    return prefix + ' ' + h + ' ' + d.hr + (m ? ' ' + d.and + ' ' + m + ' ' + d.min : '');
  }
  return prefix + ' ' + abs + ' ' + d.min;
}
function cc_summarizeRequest_(payload) {
  try {
    var requestId = '', lang = 'ar';
    if (typeof payload === 'string') { requestId = payload.trim(); }
    else if (payload && typeof payload === 'object') {
      requestId = String(payload.requestId || '').trim();
      lang = String(payload.lang || 'ar').toLowerCase();
    }
    if (!requestId) return { status: 'error', message: 'requestId مطلوب' };
    if (['ar','en','bn','ur'].indexOf(lang) < 0) lang = 'ar';

    var cache = CacheService.getScriptCache();
    var ck = 'cc_summary_' + requestId + '_' + lang;
    var cached = cache.get(ck);
    if (cached) { try { return JSON.parse(cached); } catch(e) {} }

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet) return { status: 'error', message: 'Approval_Requests غير موجودة' };
    var data = sheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var target = null;
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][cm['Request_ID']] || '').trim() === requestId) { target = data[i]; break; }
    }
    if (!target) return { status: 'error', message: 'الطلب غير موجود' };

    var opNumber = String(target[cm['Operation_Number']] || '');
    var fieldName = String(target[cm['Field_Name']] || '');
    var reason = String(target[cm['Reason']] || '');
    var priority = String(target[cm['Priority']] || 'normal');
    var status = String(target[cm['Status']] || '');
    var requester = String(target[cm['Requester_Name']] || target[cm['Requester_Email']] || '');
    var slaDeadline = target[cm['SLA_Deadline']];

    var changes = [];
    if (fieldName === 'MULTI') {
      try { var arr = JSON.parse(String(target[cm['New_Value']] || '')); if (Array.isArray(arr)) changes = arr; } catch(e) {}
    } else if (fieldName) {
      changes = [{ field: fieldName, oldValue: String(target[cm['Old_Value']] || ''), newValue: String(target[cm['New_Value']] || '') }];
    }

    var minutesLeft = null;
    if (slaDeadline instanceof Date) minutesLeft = Math.round((slaDeadline.getTime() - Date.now()) / 60000);

    // بناء الأسطر بلغة المستخدم
    var lines = changes.map(function(c) {
      var lbl = _aiFieldLabel_(lang, c.field);
      var ov = _formatFieldValueForAI_(c.field, c.oldValue);
      var nv = _formatFieldValueForAI_(c.field, c.newValue);
      return '• ' + lbl + ': ' + ov + ' ← ' + nv;
    }).join('\n');

    var T = {
      ar: { sum:'ملخص', from:'من', op:'رقم التشغيل', chg:'التعديلات', why:'السبب', pri:'الأولوية', sla:'SLA' },
      en: { sum:'Summary', from:'from', op:'Op#', chg:'Changes', why:'Reason', pri:'Priority', sla:'SLA' },
      bn: { sum:'সারাংশ', from:'থেকে', op:'অপ#', chg:'পরিবর্তন', why:'কারণ', pri:'অগ্রাধিকার', sla:'SLA' },
      ur: { sum:'خلاصہ', from:'از', op:'آپریشن#', chg:'تبدیلیاں', why:'وجہ', pri:'ترجیح', sla:'SLA' }
    }[lang];

    var prompt = 'You are an approval review assistant for SkyTouch Umrah. Summarize in 2 lines using language code "' + lang + '":\n'
      + 'Op#: ' + opNumber + ' | Requester: ' + requester + ' | Priority: ' + priority + '\n'
      + 'Changes:\n' + lines + '\nReason: ' + reason + '\nTime remaining: ' + (minutesLeft !== null ? minutesLeft + ' min' : 'n/a') + '\n'
      + 'Output two sentences only, no preamble.';

    var summary = '';
    try {
      if (typeof GeminiFiles !== 'undefined' && typeof GeminiFiles.generate === 'function') {
        var aiRes = GeminiFiles.generate(prompt);
        if (aiRes && aiRes.text) summary = String(aiRes.text).trim();
      }
    } catch(e) { Logger.log('⚠️ Gemini: ' + e.message); }

    if (!summary) {
      var slaTxt = _aiTimeText_(minutesLeft, lang);
      summary = T.sum + ': ' + requester + ' — ' + T.op + ' ' + opNumber + '\n'
        + T.chg + ':\n' + lines + '\n'
        + T.why + ': ' + (reason || '—') + ' · ' + (slaTxt || T.sla);
    }

    var result = {
      status: 'ok', requestId: requestId, lang: lang, summary: summary,
      priority: priority, minutesRemaining: minutesLeft, changesCount: changes.length, cached: false
    };
    try { cache.put(ck, JSON.stringify(result), 3600); } catch(e) {}
    return result;
  } catch (e) {
    Logger.log('❌ [cc_summarizeRequest_] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

// ✅ Wrapper عام (Apps Script يحتاج نسخة بدون _)
function cc_summarizeRequest(requestId) {
  return cc_summarizeRequest_(requestId);
}
function cc_predictBreaches(hoursAhead) {
  return cc_predictBreaches_(hoursAhead);
}
function cc_getHealthScore() {
  return cc_getHealthScore_();
}
// ═══════════════════════════════════════════════════════════════════
// 📨 Scheduled Smart Digest — لكل approver بلغته (صباحاً + مساءً)
// ═══════════════════════════════════════════════════════════════════
function _buildDigestForUser_(lang, slot, health, breaches, stats, reminderStats, name) {
  var L = {
    ar: { morning:'🌅 صباح الخير', evening:'🌆 مساء الخير',
      hello:'مرحباً ' + name, health:'صحة التشغيل', pending:'معلقة', inReview:'قيد المراجعة',
      approved:'موافق', rejected:'مرفوض', overdue:'متأخرة',
      atRisk:'على وشك الانتهاك', critical:'حرجة', top:'أعلى المخاطر',
      escalations:'تصعيدات اليوم', pendingRem:'تذكيرات معلقة',
      noBreaches:'✅ لا توجد مخاطر قريبة', footer:'مركز القيادة — SkyTouch' },
    en: { morning:'🌅 Good morning', evening:'🌆 Good evening',
      hello:'Hi ' + name, health:'Health', pending:'Pending', inReview:'In Review',
      approved:'Approved', rejected:'Rejected', overdue:'Overdue',
      atRisk:'At Risk', critical:'Critical', top:'Top Risks',
      escalations:'Escalations', pendingRem:'Pending Reminders',
      noBreaches:'✅ No breaches predicted', footer:'Command Center — SkyTouch' },
    bn: { morning:'🌅 সুপ্রভাত', evening:'🌆 সুসন্ধ্যা',
      hello:'হাই ' + name, health:'স্বাস্থ্য', pending:'মুলতুবি', inReview:'পর্যালোচনায়',
      approved:'অনুমোদিত', rejected:'প্রত্যাখ্যাত', overdue:'মেয়াদোত্তীর্ণ',
      atRisk:'ঝুঁকিতে', critical:'জরুরি', top:'শীর্ষ ঝুঁকি',
      escalations:'এস্কেলেশন', pendingRem:'মুলতুবি রিমাইন্ডার',
      noBreaches:'✅ কোন ঝুঁকি নেই', footer:'কমান্ড সেন্টার — SkyTouch' },
    ur: { morning:'🌅 صبح بخیر', evening:'🌆 شب بخیر',
      hello:'ہیلو ' + name, health:'صحت', pending:'زیر التواء', inReview:'زیر جائزہ',
      approved:'منظور', rejected:'مسترد', overdue:'میعاد ختم',
      atRisk:'خطرے میں', critical:'اہم', top:'سب سے زیادہ خطرہ',
      escalations:'ایسکلیشن', pendingRem:'زیر التواء یاد دہانی',
      noBreaches:'✅ کوئی خطرہ نہیں', footer:'کمانڈ سینٹر — SkyTouch' }
  }[lang] || {};

  var lines = [];
  lines.push(L[slot] + ' · ' + L.hello);
  lines.push('━━━━━━━━━━━━━━━━━━');
  lines.push('💚 ' + L.health + ': ' + (health.score || 0) + '/100 (' + (health.grade || '—') + ')');
  lines.push('');
  lines.push('📋 ' + (stats.pending||0) + ' ' + L.pending + ' · '
    + (stats.inReview||0) + ' ' + L.inReview + ' · '
    + (stats.overdue||0) + ' ' + L.overdue);
  lines.push('✅ ' + (stats.approved||0) + ' ' + L.approved + ' · '
    + '❌ ' + (stats.rejected||0) + ' ' + L.rejected);
  if (reminderStats && (reminderStats.pendingReminders || reminderStats.escalationsToday)) {
    lines.push('⏰ ' + (reminderStats.pendingReminders||0) + ' ' + L.pendingRem
      + ' · 🚨 ' + (reminderStats.escalationsToday||0) + ' ' + L.escalations);
  }
  lines.push('');
  if (breaches.total > 0) {
    lines.push('⚠️ ' + L.atRisk + ': ' + breaches.total + ' (' + breaches.critical + ' ' + L.critical + ')');
    (breaches.items || []).slice(0, 3).forEach(function(x) {
      lines.push('• #' + (x.operationNumber || x.requestId) + ' — ' + x.riskScore + '% · ' + x.minutesRemaining + 'm');
    });
  } else {
    lines.push(L.noBreaches);
  }
  lines.push('');
  lines.push('_ ' + L.footer + ' _');
  return lines.join('\n');
}
// ═══════════════════════════════════════════════════════════════════
// 📊 Shift Handover Report — تقرير تسليم الوردية
// ═══════════════════════════════════════════════════════════════════
function cc_generateShiftHandover_(payload) {
  try {
    payload = payload || {};
    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };
    if (!sess.isApprover && !sess.isSuperUser && !sess.isCoordinator) {
      return { status: 'error', code: 'FORBIDDEN', message: 'غير مصرح' };
    }
    var lang = String(payload.lang || 'ar').toLowerCase();
    if (['ar','en','bn','ur'].indexOf(lang) < 0) lang = 'ar';
    var shiftHours = Number(payload.shiftHours) || 8;

    // اسم المسلِّم بلغة الواجهة
    var displayName = sess.name || sess.email;
    try {
      var uRec = _findUserByEmail_(sess.email);
      if (uRec && uRec.colMap) {
        var nAr = uRec.colMap['Name'] !== undefined ? String(uRec.data[uRec.colMap['Name']] || '').trim() : '';
        var nEn = uRec.colMap['Name_EN'] !== undefined ? String(uRec.data[uRec.colMap['Name_EN']] || '').trim() : '';
        if (lang === 'en' || lang === 'bn') displayName = nEn || nAr || sess.email;
        else displayName = nAr || nEn || sess.email;
      }
    } catch(e) {}

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet || sheet.getLastRow() < 2) {
      return { status: 'ok', report: '', summary: { completed: 0, pending: 0, breached: 0, notes: 0 }, lang: lang };
    }
    var data = sheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var now = new Date();
    var nowMs = now.getTime();
    var sinceMs = nowMs - shiftHours * 3600000;
    var completed = [], pending = [], breached = [], notes = [];

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      if (!row[cm['Request_ID']]) continue;
      var status = String(row[cm['Status']] || '').toLowerCase();
      var ts = row[cm['Timestamp']];
      var dec = row[cm['Approver_Decision_At']];
      var sla = row[cm['SLA_Deadline']];
      var op = String(row[cm['Operation_Number']] || '');
      var fieldName = String(row[cm['Field_Name']] || '');
      var requester = String(row[cm['Requester_Name']] || row[cm['Requester_Email']] || '');
      var priority = String(row[cm['Priority']] || 'normal').toLowerCase();

      var isRecentlyDecided = (dec instanceof Date) && dec.getTime() >= sinceMs
        && (status === 'approved' || status === 'rejected' || status === 'applied');
      if (isRecentlyDecided) {
        completed.push({ op: op, status: status, requester: requester, fieldName: fieldName, at: dec.toISOString() });
      }

      var isOpen = (status === 'pending' || status === 'in_review');
      if (isOpen) {
        var minutesLeft = (sla instanceof Date) ? Math.round((sla.getTime() - nowMs) / 60000) : null;
        var item = { op: op, priority: priority, fieldName: fieldName, requester: requester, minutesLeft: minutesLeft };
        if (minutesLeft !== null && minutesLeft < 0) breached.push(item);
        else pending.push(item);
      }
    }

    try {
      var commSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Communication_Log');
      if (commSheet && commSheet.getLastRow() > 1) {
        var logData = commSheet.getRange(2, 1, commSheet.getLastRow() - 1, 10).getValues();
        logData.forEach(function(r) {
          var direction = String(r[4] || '').toLowerCase();
          var type = String(r[5] || '').toLowerCase();
          var tsR = r[0];
          if (direction === 'internal' && type === 'note' && tsR instanceof Date && tsR.getTime() >= sinceMs) {
            notes.push({
              op: String(r[2] || ''),
              content: String(r[7] || '').substring(0, 200),
              sender: String(r[8] || ''),
              at: tsR.toISOString()
            });
          }
        });
      }
    } catch(e) {}

    completed.sort(function(a,b){ return String(b.at).localeCompare(String(a.at)); });
    breached.sort(function(a,b){ return (a.minutesLeft||0) - (b.minutesLeft||0); });
    var prOrder = { critical:0, high:1, normal:2, low:3 };
    pending.sort(function(a,b){ return (prOrder[a.priority]||9) - (prOrder[b.priority]||9); });
    notes.sort(function(a,b){ return String(b.at).localeCompare(String(a.at)); });

    var L = {
      ar: { title:'📊 تقرير تسليم الوردية',
        subtitle:'ملخص العمليات بين الورديات',
        handover:'المسلِّم', period:'الفترة', from:'من', to:'إلى', hours:'ساعة',
        completed:'✅ ما أُنجز', pending:'⏳ قيد الانتظار', breached:'🚨 متأخرة (تحتاج تدخلاً)',
        notes:'💬 ملاحظات داخلية', none:'لا يوجد',
        remaining:'متبقٍ', overdue:'متأخر', approved:'موافق', rejected:'مرفوض',
        footer:'مركز القيادة · SkyTouch Operations',
        pr_critical:'🔴 حرج', pr_high:'🟠 عالي', pr_normal:'🟡 عادي', pr_low:'🟢 منخفض' },
      en: { title:'📊 Shift Handover Report',
        subtitle:'Operations summary between shifts',
        handover:'Handed over by', period:'Period', from:'From', to:'To', hours:'hours',
        completed:'✅ Completed', pending:'⏳ Pending', breached:'🚨 Breached (needs action)',
        notes:'💬 Internal notes', none:'None',
        remaining:'remaining', overdue:'overdue', approved:'Approved', rejected:'Rejected',
        footer:'Command Center · SkyTouch Operations',
        pr_critical:'🔴 Critical', pr_high:'🟠 High', pr_normal:'🟡 Normal', pr_low:'🟢 Low' },
      bn: { title:'📊 শিফট হ্যান্ডওভার রিপোর্ট',
        subtitle:'শিফটের মধ্যে অপারেশন সারাংশ',
        handover:'হস্তান্তরকারী', period:'সময়কাল', from:'থেকে', to:'পর্যন্ত', hours:'ঘণ্টা',
        completed:'✅ সম্পন্ন', pending:'⏳ মুলতুবি', breached:'🚨 মেয়াদোত্তীর্ণ',
        notes:'💬 অভ্যন্তরীণ নোট', none:'কিছু নেই',
        remaining:'বাকি', overdue:'বিলম্বিত', approved:'অনুমোদিত', rejected:'প্রত্যাখ্যাত',
        footer:'কমান্ড সেন্টার · SkyTouch',
        pr_critical:'🔴 জরুরি', pr_high:'🟠 উচ্চ', pr_normal:'🟡 স্বাভাবিক', pr_low:'🟢 নিম্ন' },
      ur: { title:'📊 شفٹ ہینڈ اوور رپورٹ',
        subtitle:'شفٹوں کے درمیان آپریشنز کا خلاصہ',
        handover:'حوالے کرنے والا', period:'مدت', from:'سے', to:'تک', hours:'گھنٹے',
        completed:'✅ مکمل', pending:'⏳ زیر التواء', breached:'🚨 میعاد ختم',
        notes:'💬 اندرونی نوٹس', none:'کوئی نہیں',
        remaining:'باقی', overdue:'تاخیر', approved:'منظور', rejected:'مسترد',
        footer:'کمانڈ سینٹر · SkyTouch',
        pr_critical:'🔴 اہم', pr_high:'🟠 اعلیٰ', pr_normal:'🟡 عام', pr_low:'🟢 کم' }
    }[lang];

    function fmtMinutes_(m) {
      if (m === null || m === undefined) return '';
      var abs = Math.abs(m);
      var isOver = m < 0;
      if (abs < 60) return (isOver ? '−' : '') + abs + ' ' + (lang==='ar'?'د':lang==='ur'?'م':lang==='bn'?'মি':'m');
      var h = Math.floor(abs / 60), r = abs % 60;
      var hU = lang==='ar'?'س':lang==='ur'?'گھ':lang==='bn'?'ঘ':'h';
      var mU = lang==='ar'?'د':lang==='ur'?'م':lang==='bn'?'মি':'m';
      return (isOver ? '−' : '') + h + ' ' + hU + (r > 0 ? ' ' + r + ' ' + mU : '');
    }

    var startTime = new Date(sinceMs);
    var sep = '━━━━━━━━━━━━━━━━━━━━━━━';
    var lines = [];
    lines.push(L.title);
    lines.push(sep);
    lines.push('👤 ' + L.handover + ': *' + displayName + '*');
    lines.push('📅 ' + L.period + ': ' + Utilities.formatDate(startTime, 'GMT+3', 'yyyy-MM-dd HH:mm') + ' → ' + Utilities.formatDate(now, 'GMT+3', 'HH:mm'));
    lines.push('⏱️ ' + shiftHours + ' ' + L.hours);
    lines.push('');
    lines.push('*' + L.completed + ' (' + completed.length + ')*');
    if (completed.length) {
      completed.slice(0, 10).forEach(function(x, idx) {
        var mark = x.status === 'rejected' ? '❌' : '✅';
        var stLbl = x.status === 'rejected' ? L.rejected : L.approved;
        lines.push('  ' + (idx+1) + '. ' + mark + ' #' + x.op + ' — ' + (x.requester || '—') + ' · ' + stLbl);
      });
      if (completed.length > 10) lines.push('  … +' + (completed.length - 10) + ' ' + (lang==='ar'?'أخرى':lang==='ur'?'مزید':lang==='bn'?'আরও':'more'));
    } else {
      lines.push('  — ' + L.none + ' —');
    }
    lines.push('');
    lines.push('*' + L.pending + ' (' + pending.length + ')*');
    if (pending.length) {
      pending.slice(0, 8).forEach(function(x, idx) {
        var prLbl = L['pr_' + x.priority] || x.priority;
        var slaTxt = x.minutesLeft !== null ? (' · ⏱️ ' + fmtMinutes_(x.minutesLeft) + ' ' + L.remaining) : '';
        lines.push('  ' + (idx+1) + '. #' + x.op + ' · ' + prLbl + slaTxt);
      });
      if (pending.length > 8) lines.push('  … +' + (pending.length - 8) + ' ' + (lang==='ar'?'أخرى':lang==='ur'?'مزید':lang==='bn'?'আরও':'more'));
    } else {
      lines.push('  — ' + L.none + ' —');
    }
    lines.push('');
    if (breached.length) {
      lines.push('*' + L.breached + ' (' + breached.length + ')*');
      breached.slice(0, 5).forEach(function(x, idx) {
        lines.push('  ' + (idx+1) + '. 🚨 #' + x.op + ' · ' + fmtMinutes_(Math.abs(x.minutesLeft)) + ' ' + L.overdue);
      });
      if (breached.length > 5) lines.push('  … +' + (breached.length - 5) + ' ' + (lang==='ar'?'أخرى':lang==='ur'?'مزید':lang==='bn'?'আরও':'more'));
      lines.push('');
    }
    if (notes.length) {
      lines.push('*' + L.notes + ' (' + notes.length + ')*');
      notes.slice(0, 5).forEach(function(x, idx) {
        lines.push('  ' + (idx+1) + '. 💬 #' + x.op + ': ' + x.content.substring(0, 80));
      });
      lines.push('');
    }
    lines.push(sep);
    lines.push('_ ' + L.footer + ' _');

    var report = lines.join('\n');
    try { CacheService.getScriptCache().put('handover_' + sess.email + '_' + lang, report, 1800); } catch(e) {}

    return {
      status: 'ok',
      report: report,
      lang: lang,
      summary: {
        completed: completed.length,
        pending: pending.length,
        breached: breached.length,
        notes: notes.length
      },
      displayName: displayName,
      generatedAt: now.toISOString(),
      shiftHours: shiftHours
    };
  } catch (e) {
    Logger.log('❌ [cc_generateShiftHandover_] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
function cc_generateShiftHandover(p) { return cc_generateShiftHandover_(p); }

function cc_sendScheduledDigest_(slot) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var usersSheet = ss.getSheetByName('Users');
    if (!usersSheet || usersSheet.getLastRow() < 2) return { sent: 0, total: 0 };

    var data = usersSheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var approvers = [];
    for (var i = 1; i < data.length; i++) {
      var role = String(data[i][cm['Role']] || '').toLowerCase();
      var active = String(data[i][cm['Active']] || '').toLowerCase();
      if (['admin','super_admin','supervisor'].indexOf(role) === -1) continue;
      if (active && ['active','true','1','yes'].indexOf(active) === -1) continue;
      var email = String(data[i][cm['Email']] || '').trim();
      if (!email) continue;
      var lang = cm['Language_Preference'] !== undefined
        ? String(data[i][cm['Language_Preference']] || 'ar').toLowerCase() : 'ar';
      if (['ar','en','bn','ur'].indexOf(lang) < 0) lang = 'ar';
      var name = String(data[i][cm['Name']] || email.split('@')[0]);
      approvers.push({ email: email, lang: lang, name: name });
    }

    if (!approvers.length) return { sent: 0, total: 0 };

    var health = cc_getHealthScore_();
    var breaches = cc_predictBreaches_(4);
    var stats = (function(){ try { return (cc_getDashboardStats({}).stats) || {}; } catch(e){ return {}; } })();
    var reminderStats = (function(){ try { return cc_getReminderStats({}); } catch(e){ return {}; } })();

    var sent = 0;
    approvers.forEach(function(ap) {
      var text = _buildDigestForUser_(ap.lang, slot, health, breaches, stats, reminderStats, ap.name);
      var subj = (slot === 'morning' ? '🌅 ' : '🌆 ') + (health.score || 0) + '/100 — SkyTouch';
      try {
        MailApp.sendEmail({
          to: ap.email, subject: subj,
          htmlBody: '<div style="font-family:Tajawal,Arial;direction:' + (ap.lang === 'ar' || ap.lang === 'ur' ? 'rtl' : 'ltr')
            + ';padding:20px;max-width:600px;background:#F8FAFC;border-radius:12px">'
            + '<pre style="font-family:Tajawal,Arial;white-space:pre-wrap;font-size:13px;line-height:1.7;color:#0F172A;margin:0">'
            + text + '</pre></div>'
        });
        sent++;
      } catch(me) { Logger.log('⚠️ digest mail ' + ap.email + ': ' + me.message); }

      try {
        cc_enqueueNotification_({
          recipientEmail: ap.email,
          priority: health.score < 70 ? 'high' : 'normal',
          title: { ar: subj, en: subj, bn: subj, ur: subj },
          body: { ar: text, en: text, bn: text, ur: text },
          link: '#/dashboard',
          requestId: '',
          type: 'scheduled_digest'
        });
      } catch(e) {}
    });

    Logger.log('📨 [scheduledDigest] slot=' + slot + ' sent=' + sent + '/' + approvers.length);
    return { sent: sent, total: approvers.length, slot: slot, health: health.score, breaches: breaches.total };
  } catch (e) {
    Logger.log('❌ [cc_sendScheduledDigest_] ' + e.message);
    return { sent: 0, total: 0, error: e.message };
  }
}

function cc_runMorningDigest() { return cc_sendScheduledDigest_('morning'); }
function cc_runEveningDigest() { return cc_sendScheduledDigest_('evening'); }
// ═══════════════════════════════════════════════════════════════════
// 🧹 حذف Triggers اليتيمة من tgNotifyOperationSaved_*
// ═══════════════════════════════════════════════════════════════════
function cc_purgeOrphanTriggers_() {
  var removed = 0;
  var kept = [];
  ScriptApp.getProjectTriggers().forEach(function(t) {
    var fn = t.getHandlerFunction();
    if (/^tgNotifyOperationSaved_/.test(fn)) {
      ScriptApp.deleteTrigger(t);
      removed++;
    } else {
      kept.push(fn);
    }
  });
  Logger.log('🧹 حُذف ' + removed + ' trigger يتيمة · المتبقي: ' + kept.length);
  return { removed: removed, remaining: kept.length, kept: kept };
}
function __purge_orphans() {
  Logger.log(JSON.stringify(cc_purgeOrphanTriggers_(), null, 2));
}
function __setup_digest() {
  Logger.log(JSON.stringify(cc_setupDigestTriggers(), null, 2));
}
function __verify_triggers() {
  var list = ScriptApp.getProjectTriggers();
  Logger.log('📊 الإجمالي: ' + list.length + ' / 20');
  list.forEach(function(t) { Logger.log('  • ' + t.getHandlerFunction()); });
}
// ═══════════════════════════════════════════════════════════════════
// 🧹 تنظيف شامل + إعداد Digest (يعمل حتى لو بلغت 20/20)
// ═══════════════════════════════════════════════════════════════════
function cc_cleanupAllTriggers_() {
  var seen = {};
  var removed = 0;
  var kept = [];
  ScriptApp.getProjectTriggers().forEach(function(t) {
    var fn = t.getHandlerFunction();
    if (seen[fn]) { ScriptApp.deleteTrigger(t); removed++; }
    else { seen[fn] = true; kept.push(fn); }
  });
  Logger.log('🧹 حُذف ' + removed + ' trigger مكرر · المتبقي: ' + kept.length);
  return { removed: removed, kept: kept };
}

function cc_setupDigestTriggers() {
  try {
    // 1) نظّف المكرر أولاً
    var cleanup = cc_cleanupAllTriggers_();

    // 2) احذف digest القديم إن وجد
    var removedDigest = 0;
    ScriptApp.getProjectTriggers().forEach(function(t) {
      var fn = t.getHandlerFunction();
      if (fn === 'cc_runMorningDigest' || fn === 'cc_runEveningDigest') {
        ScriptApp.deleteTrigger(t); removedDigest++;
      }
    });

    // 3) تحقق من الحد بعد التنظيف
    var current = ScriptApp.getProjectTriggers().length;
    if (current + 2 > 20) {
      return {
        status: 'error',
        message: 'الحد لا يزال مرتفعاً (' + current + '/20). احذف triggers يدوياً من: Triggers → Delete غير الضروري.',
        current: current
      };
    }

    // 4) أضف الاثنين
    ScriptApp.newTrigger('cc_runMorningDigest').timeBased().everyDays(1).atHour(7).create();
    ScriptApp.newTrigger('cc_runEveningDigest').timeBased().everyDays(1).atHour(19).create();

    var msg = '✅ تم تفعيل الملخصات:\n• 7:00 صباحاً\n• 7:00 مساءً\n\n🧹 حُذف ' + (cleanup.removed + removedDigest) + ' trigger قديم\n📊 الآن: ' + ScriptApp.getProjectTriggers().length + '/20';
    try { SpreadsheetApp.getUi().alert(msg); } catch(e) { Logger.log(msg); }
    return { status: 'ok', removed: cleanup.removed + removedDigest, total: ScriptApp.getProjectTriggers().length };
  } catch (e) {
    Logger.log('❌ ' + e.message);
    return { status: 'error', message: e.message };
  }
}

function cc_removeDigestTriggers() {
  try {
    var removed = 0;
    ScriptApp.getProjectTriggers().forEach(function(t) {
      var fn = t.getHandlerFunction();
      if (fn === 'cc_runMorningDigest' || fn === 'cc_runEveningDigest') {
        ScriptApp.deleteTrigger(t); removed++;
      }
    });
    try { SpreadsheetApp.getUi().alert('✅ حُذفت ' + removed + ' trigger'); } catch(e) {}
    return { status: 'ok', removed: removed };
  } catch (e) { return { status: 'error', message: e.message }; }
}
// ═══════════════════════════════════════════════════════════════════
// 📨 Smart Digest — ملخص يومي منظّم (Health + Breaches + Stats)
// ═══════════════════════════════════════════════════════════════════
function cc_sendSmartDigest_(payload) {
  try {
    var sess = _cc_resolveAnySession_(payload && payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };
    var lang = String((payload && payload.lang) || 'ar').toLowerCase();
    if (['ar','en','bn','ur'].indexOf(lang) < 0) lang = 'ar';
    var channel = String((payload && payload.channel) || 'all').toLowerCase();

    var health = cc_getHealthScore_();
    var breaches = cc_predictBreaches_(4);
    var stats = (function(){ try { return (cc_getDashboardStats({sessionToken: payload.sessionToken}).stats) || {}; } catch(e){ return {}; } })();
    var reminderStats = (function(){ try { return cc_getReminderStats({sessionToken: payload.sessionToken}); } catch(e){ return {}; } })();

    var L = {
      ar: { head:'📊 ملخص تشغيلي — SkyTouch', health:'صحة التشغيل', grade:'التقدير',
        pending:'معلقة', inReview:'قيد المراجعة', approved:'موافق', rejected:'مرفوض',
        overdue:'متأخرة', atRisk:'على وشك الانتهاك', critical:'حرجة',
        escalations:'تصعيدات اليوم', pendingRem:'تذكيرات معلقة',
        topBreaches:'أعلى الطلبات خطورة', noBreaches:'لا توجد طلبات معرّضة — ممتاز',
        footer:'مركز القيادة — SkyTouch Operations' },
      en: { head:'📊 Operations Digest — SkyTouch', health:'Health', grade:'Grade',
        pending:'Pending', inReview:'In Review', approved:'Approved', rejected:'Rejected',
        overdue:'Overdue', atRisk:'At Risk', critical:'Critical',
        escalations:'Escalations Today', pendingRem:'Pending Reminders',
        topBreaches:'Top At-Risk', noBreaches:'No breaches predicted — excellent',
        footer:'Command Center — SkyTouch Operations' },
      bn: { head:'📊 অপারেশন সারাংশ — SkyTouch', health:'স্বাস্থ্য', grade:'গ্রেড',
        pending:'মুলতুবি', inReview:'পর্যালোচনায়', approved:'অনুমোদিত', rejected:'প্রত্যাখ্যাত',
        overdue:'মেয়াদোত্তীর্ণ', atRisk:'ঝুঁকিতে', critical:'জরুরি',
        escalations:'আজকের এস্কেলেশন', pendingRem:'মুলতুবি রিমাইন্ডার',
        topBreaches:'শীর্ষ ঝুঁকি', noBreaches:'কোন ঝুঁকি নেই',
        footer:'কমান্ড সেন্টার — SkyTouch Operations' },
      ur: { head:'📊 آپریشنز خلاصہ — SkyTouch', health:'صحت', grade:'گریڈ',
        pending:'زیر التواء', inReview:'زیر جائزہ', approved:'منظور', rejected:'مسترد',
        overdue:'میعاد ختم', atRisk:'خطرے میں', critical:'اہم',
        escalations:'آج کی ایسکلیشن', pendingRem:'زیر التواء یاد دہانی',
        topBreaches:'سب سے زیادہ خطرہ', noBreaches:'کوئی خطرہ نہیں',
        footer:'کمانڈ سینٹر — SkyTouch Operations' }
    }[lang];

    var lines = [];
    lines.push('*' + L.head + '*');
    lines.push('━━━━━━━━━━━━━━━━━━');
    lines.push('💚 ' + L.health + ': ' + (health.score || 0) + '/100 (' + (health.grade || '—') + ')');
    lines.push('');
    lines.push('📋 ' + (stats.pending||0) + ' ' + L.pending + ' · '
      + (stats.inReview||0) + ' ' + L.inReview + ' · '
      + (stats.overdue||0) + ' ' + L.overdue);
    lines.push('✅ ' + (stats.approved||0) + ' ' + L.approved + ' · '
      + '❌ ' + (stats.rejected||0) + ' ' + L.rejected);
    if (reminderStats && (reminderStats.pendingReminders || reminderStats.escalationsToday)) {
      lines.push('');
      lines.push('⏰ ' + (reminderStats.pendingReminders||0) + ' ' + L.pendingRem
        + ' · 🚨 ' + (reminderStats.escalationsToday||0) + ' ' + L.escalations);
    }
    lines.push('');
    if (breaches.total > 0) {
      lines.push('⚠️ ' + L.atRisk + ': ' + breaches.total + ' (' + breaches.critical + ' ' + L.critical + ')');
      lines.push('*' + L.topBreaches + ':*');
      (breaches.items || []).slice(0, 3).forEach(function(x) {
        lines.push('• #' + (x.operationNumber || x.requestId) + ' — ' + x.riskScore + '% · ' + x.minutesRemaining + 'm');
      });
    } else {
      lines.push('✅ ' + L.noBreaches);
    }
    lines.push('');
    lines.push('_ ' + L.footer + ' _');

    var text = lines.join('\n');

    // الإرسال
    if (channel === 'all' || channel === 'in_app') {
      try {
        cc_enqueueNotification_({
          recipientEmail: sess.email,
          priority: health.score < 70 ? 'high' : 'normal',
          title: { ar: L.head, en: L.head, bn: L.head, ur: L.head },
          body: { ar: text, en: text, bn: text, ur: text },
          link: '#/dashboard',
          requestId: '',
          type: 'digest'
        });
      } catch(e) {}
    }
    if (channel === 'all' || channel === 'email') {
      try {
        MailApp.sendEmail({
          to: sess.email,
          subject: L.head + ' — ' + (health.score || 0) + '/100',
          htmlBody: '<div style="font-family:Tajawal,Arial;direction:' + (lang === 'ar' || lang === 'ur' ? 'rtl' : 'ltr')
            + ';padding:20px;max-width:600px;background:#F8FAFC;border-radius:12px">'
            + '<pre style="font-family:Tajawal,Arial;white-space:pre-wrap;font-size:13px;line-height:1.7;color:#0F172A;margin:0">'
            + text + '</pre></div>'
        });
      } catch(e) {}
    }
    if (channel === 'all' || channel === 'telegram') {
      try {
        if (typeof tgNotifyEvent === 'function') {
          tgNotifyEvent('smart_digest', { recipientEmail: sess.email, body: text });
        }
      } catch(e) {}
    }

    return { status: 'ok', text: text, sent: channel, health: health.score, breaches: breaches.total };
  } catch (e) {
    Logger.log('❌ [cc_sendSmartDigest_] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

// ✅ Wrapper عام
function cc_sendSmartDigest(payload) { return cc_sendSmartDigest_(payload); }
function cc_processProactiveEscalations() { return cc_processProactiveEscalations_(); }
// ═══════════════════════════════════════════════════════════════════
// ⏰ تصعيد استباقي — إشعار قبل الانتهاك بـ 4 ساعات (مرة واحدة لكل طلب/4 ساعات)
// ═══════════════════════════════════════════════════════════════════
function cc_processProactiveEscalations_() {
  try {
    var pred = cc_predictBreaches_(4);
    if (!pred || !pred.items || !pred.items.length) return { created: 0 };
    var cache = CacheService.getScriptCache();
    var created = 0;
    for (var i = 0; i < pred.items.length; i++) {
      var it = pred.items[i];
      if (it.riskScore < 85) continue;
      var ck = 'proactive_' + it.requestId;
      if (cache.get(ck)) continue;
      try {
        cc_enqueueNotification_({
          recipientEmail: it.approverEmail || CC_CONFIG.CRITICAL_EMAIL,
          priority: 'high',
          title: {
            ar: '⚠️ طلب على وشك تجاوز SLA — ' + it.operationNumber,
            en: '⚠️ Request about to breach SLA — ' + it.operationNumber,
            bn: '⚠️ SLA ছাড়াতে চলেছে — ' + it.operationNumber,
            ur: '⚠️ SLA سے تجاوز قریب — ' + it.operationNumber
          },
          body: {
            ar: 'الطلب ' + it.requestId + ' — متبقٍ ' + it.minutesRemaining + ' دقيقة (خطورة ' + it.riskScore + '%)',
            en: 'Request ' + it.requestId + ' — ' + it.minutesRemaining + ' min left (risk ' + it.riskScore + '%)',
            bn: 'অনুরোধ ' + it.requestId + ' — ' + it.minutesRemaining + ' মিনিট বাকি',
            ur: 'درخواست ' + it.requestId + ' — ' + it.minutesRemaining + ' منٹ باقی'
          },
          link: '#/requests?id=' + it.requestId,
          requestId: it.requestId,
          type: 'proactive_escalation'
        });
        cache.put(ck, '1', 14400);
        created++;
      } catch(e) {}
    }
    Logger.log('⏰ [proactive] created=' + created + ' (from ' + pred.items.length + ')');
    return { created: created };
  } catch (e) {
    Logger.log('❌ [cc_processProactiveEscalations_] ' + e.message);
    return { created: 0, error: e.message };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 🔮 Breach Prediction — توقّع الطلبات التي ستنتهي خلال X ساعة
// riskScore = (elapsed/sla) × priorityWeight × agingFactor
// ═══════════════════════════════════════════════════════════════════
function cc_predictBreaches_(hoursAhead) {
  try {
    hoursAhead = Number(hoursAhead) || 4;
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet || sheet.getLastRow() < 2) {
      return { total: 0, critical: 0, items: [], window: hoursAhead, at: new Date().toISOString() };
    }
    var data = sheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var now = new Date();
    var nowMs = now.getTime();
    var windowMs = hoursAhead * 3600000;
    var items = [];

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      if (!row[cm['Request_ID']]) continue;
      var status = String(row[cm['Status']] || '').toLowerCase();
      if (status !== 'pending' && status !== 'in_review') continue;

      var ts = row[cm['Timestamp']];
      var sla = row[cm['SLA_Deadline']];
      if (!(ts instanceof Date) || !(sla instanceof Date)) continue;

      var timeLeft = sla.getTime() - nowMs;
      if (timeLeft < 0 || timeLeft > windowMs) continue;

      var totalSpan = sla.getTime() - ts.getTime();
      if (totalSpan <= 0) continue;
      var elapsedRatio = (nowMs - ts.getTime()) / totalSpan;

      var priority = String(row[cm['Priority']] || 'normal').toLowerCase();
      var pWeight = { critical: 2.0, high: 1.5, normal: 1.0, low: 0.6 }[priority] || 1.0;
      var ageHrs = (nowMs - ts.getTime()) / 3600000;
      var agingFactor = ageHrs > 24 ? 1.4 : (ageHrs > 8 ? 1.2 : 1.0);

      var riskScore = Math.min(1.0, elapsedRatio * pWeight * agingFactor);
      if (riskScore < 0.55) continue;

      items.push({
        requestId: String(row[cm['Request_ID']]),
        operationNumber: String(row[cm['Operation_Number']] || ''),
        fieldName: String(row[cm['Field_Name']] || ''),
        priority: priority,
        status: status,
        riskScore: Math.round(riskScore * 100),
        minutesRemaining: Math.round(timeLeft / 60000),
        slaDeadline: sla.toISOString(),
        approverEmail: String(row[cm['Approver_Email']] || ''),
        requesterName: String(row[cm['Requester_Name']] || ''),
        reason: String(row[cm['Reason']] || '')
      });
    }

    items.sort(function(a, b) { return b.riskScore - a.riskScore; });

    return {
      total: items.length,
      critical: items.filter(function(x){ return x.riskScore >= 85; }).length,
      items: items,
      window: hoursAhead,
      at: now.toISOString()
    };
  } catch (e) {
    Logger.log('❌ [cc_predictBreaches_] ' + e.message);
    return { total: 0, critical: 0, items: [], error: e.message };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 🌐 CC_DELEG_I18N — ترجمات رسائل التفويض × 4
// ═══════════════════════════════════════════════════════════════════
var CC_DELEG_I18N = {
  ar: {
    expired:'انتهت الجلسة', forbidden:'غير مصرح', missing:'بيانات ناقصة',
    self:'لا يمكن التفويض لنفسك', invalidRange:'نطاق تاريخ غير صالح',
    notFound:'المستخدم غير موجود', notApprover:'المفوَّض إليه يجب أن يكون موافقاً أو منسقاً',
    noDelegation:'تفويض غير موجود', created:'✅ تم إنشاء التفويض',
    cancelled:'✅ تم إلغاء التفويض'
  },
  en: {
    expired:'Session expired', forbidden:'Not authorized', missing:'Missing data',
    self:'Cannot delegate to yourself', invalidRange:'Invalid date range',
    notFound:'User not found', notApprover:'Delegate must be approver or coordinator',
    noDelegation:'Delegation not found', created:'✅ Delegation created',
    cancelled:'✅ Delegation cancelled'
  },
  bn: {
    expired:'সেশন শেষ', forbidden:'অননুমোদিত', missing:'ডেটা নেই',
    self:'নিজেকে প্রতিনিধি করা যাবে না', invalidRange:'অবৈধ তারিখ সীমা',
    notFound:'ব্যবহারকারী পাওয়া যায়নি', notApprover:'প্রতিনিধিকে অনুমোদনকারী বা সমন্বয়ক হতে হবে',
    noDelegation:'প্রতিনিধি পাওয়া যায়নি', created:'✅ প্রতিনিধি তৈরি',
    cancelled:'✅ প্রতিনিধি বাতিল'
  },
  ur: {
    expired:'سیشن ختم', forbidden:'غیر مجاز', missing:'ڈیٹا نہیں',
    self:'خود کو نمائندہ نہیں بنا سکتے', invalidRange:'غلط تاریخ کی حد',
    notFound:'صارف نہیں ملا', notApprover:'نمائندہ منظور کنندہ یا کوآرڈینیٹر ہونا چاہیے',
    noDelegation:'نمائندگی نہیں ملی', created:'✅ نمائندگی بنائی',
    cancelled:'✅ نمائندگی منسوخ'
  }
};
function _delegMsg_(key, lang) {
  var L = CC_DELEG_I18N[lang] || CC_DELEG_I18N.ar;
  return L[key] || key;
}
// ═══════════════════════════════════════════════════════════════════
// 👥 Approval Delegation — تفويض الموافق (Vacation Mode)
// يخزن في Properties: DELEGATIONS_JSON = [{from, to, startMs, endMs, reason, createdBy, createdAt}]
// ═══════════════════════════════════════════════════════════════════

function _getDelegations_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty('DELEGATIONS_JSON') || '[]';
    var arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch(e) { return []; }
}

function _saveDelegations_(arr) {
  try {
    var clean = (arr || []).filter(function(d) { return d && d.from && d.to; });
    PropertiesService.getScriptProperties().setProperty('DELEGATIONS_JSON', JSON.stringify(clean));
    return true;
  } catch(e) { Logger.log('⚠️ save delegations: ' + e.message); return false; }
}

function _cleanupExpiredDelegations_() {
  try {
    var arr = _getDelegations_();
    var now = Date.now();
    var active = arr.filter(function(d) { return Number(d.endMs) > now; });
    if (active.length !== arr.length) _saveDelegations_(active);
    return active;
  } catch(e) { return []; }
}
// ═══════════════════════════════════════════════════════════════════
// ⏰ Expiring Approval Window — انتهاء صلاحية تلقائي بعد 72 ساعة
// تحذير قبل 12 ساعة → expire تلقائي عند 72 ساعة
// لا يلمس الطلبات < 24 ساعة
// ═══════════════════════════════════════════════════════════════════
function cc_expireStaleRequests_() {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet || sheet.getLastRow() < 2) return { expired: 0, warned: 0 };
    var data = sheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var now = Date.now();
    var EXPIRY_MS = 72 * 3600000;
    var WARN_MS = 12 * 3600000;
    var MIN_AGE_MS = 24 * 3600000;
    var expired = 0, warned = 0;
    var cache = CacheService.getScriptCache();

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      if (!row[cm['Request_ID']]) continue;
      var status = String(row[cm['Status']] || '').toLowerCase();
      if (status !== 'pending' && status !== 'in_review') continue;

      var ts = row[cm['Timestamp']];
      if (!(ts instanceof Date)) continue;
      var age = now - ts.getTime();
      if (age < MIN_AGE_MS) continue;

      var timeToExpiry = (ts.getTime() + EXPIRY_MS) - now;
      var requestId = String(row[cm['Request_ID']]);
      var opNumber = String(row[cm['Operation_Number']] || '');

      if (timeToExpiry <= 0) {
        sheet.getRange(i + 1, cm['Status'] + 1).setValue('expired');
        sheet.getRange(i + 1, cm['Approver_Note'] + 1).setValue('انتهت الصلاحية تلقائياً — لم يُحسم القرار خلال 72 ساعة');
        sheet.getRange(i + 1, cm['Approver_Decision_At'] + 1).setValue(new Date());
        expired++;

        try {
          cc_enqueueNotification_({
            recipientEmail: row[cm['Requester_Email']],
            priority: 'normal',
            title: {
              ar: '⏰ انتهت صلاحية طلبك — ' + opNumber,
              en: '⏰ Your request expired — ' + opNumber,
              bn: '⏰ আপনার অনুরোধের মেয়াদ শেষ — ' + opNumber,
              ur: '⏰ آپ کی درخواست کی میعاد ختم — ' + opNumber
            },
            body: {
              ar: 'الطلب ' + requestId + ' لم يُحسم خلال 72 ساعة — أعد تقديمه إن كان لا يزال مطلوباً',
              en: 'Request ' + requestId + ' was not decided within 72h — resubmit if still needed',
              bn: 'অনুরোধ ' + requestId + ' 72 ঘন্টায় সিদ্ধান্ত হয়নি',
              ur: 'درخواست ' + requestId + ' 72 گھنٹوں میں طے نہیں ہوئی'
            },
            link: '#/requests?id=' + requestId,
            requestId: requestId,
            type: 'expired'
          });
        } catch(e) {}

        try {
          commLog_add({
            movementKey: String(row[cm['Movement_Key']] || ''),
            operationNumber: opNumber,
            date: String(row[cm['Trip_Date']] || ''),
            direction: 'internal', type: 'expired',
            recipient: String(row[cm['Requester_Email']] || ''),
            content: '⏰ انتهت صلاحية الطلب تلقائياً (72 ساعة)',
            sender: 'System', notes: 'EXPIRED_AUTO'
          });
        } catch(e) {}
      } else if (timeToExpiry <= WARN_MS) {
        var ck = 'expiry_warn_' + requestId;
        if (cache.get(ck)) continue;
        cache.put(ck, '1', 86400);
        warned++;

        try {
          cc_enqueueNotification_({
            recipientEmail: row[cm['Requester_Email']],
            priority: 'high',
            title: {
              ar: '⏳ طلبك سينتهي خلال ' + Math.round(timeToExpiry / 3600000) + ' ساعة — ' + opNumber,
              en: '⏳ Your request expires in ' + Math.round(timeToExpiry / 3600000) + 'h — ' + opNumber,
              bn: '⏳ আপনার অনুরোধ ' + Math.round(timeToExpiry / 3600000) + ' ঘণ্টায় শেষ — ' + opNumber,
              ur: '⏳ آپ کی درخواست ' + Math.round(timeToExpiry / 3600000) + ' گھنٹے میں ختم — ' + opNumber
            },
            body: {
              ar: 'الطلب ' + requestId + ' على وشك الانتهاء — تواصل مع الإدارة',
              en: 'Request ' + requestId + ' is about to expire — contact admin',
              bn: 'অনুরোধ ' + requestId + ' শেষ হতে চলেছে',
              ur: 'درخواست ' + requestId + ' ختم ہونے والی ہے'
            },
            link: '#/requests?id=' + requestId,
            requestId: requestId,
            type: 'expiry_warning'
          });
        } catch(e) {}
      }
    }

    Logger.log('⏰ [expireStale] expired=' + expired + ' warned=' + warned);
    return { expired: expired, warned: warned };
  } catch (e) {
    Logger.log('❌ [cc_expireStaleRequests_] ' + e.message);
    return { expired: 0, warned: 0, error: e.message };
  }
}

function cc_expireStaleRequests() { return cc_expireStaleRequests_(); }

function cc_delegateApproval_(payload) {
  try {
    payload = payload || {};
    var lang = String(payload.lang || 'ar').toLowerCase();
    if (['ar','en','bn','ur'].indexOf(lang) < 0) lang = 'ar';
    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: _delegMsg_('expired', lang) };
    if (!sess.isApprover && !sess.isSuperUser) return { status: 'error', code: 'FORBIDDEN', message: _delegMsg_('forbidden', lang) };
    var toEmail = String(payload.toEmail || '').trim().toLowerCase();
    var startDate = String(payload.startDate || '').trim();
    var endDate = String(payload.endDate || '').trim();
    var reason = String(payload.reason || '').trim();
    if (!toEmail || !startDate || !endDate) return { status: 'error', message: _delegMsg_('missing', lang) };
    if (toEmail === sess.email.toLowerCase()) return { status: 'error', message: _delegMsg_('self', lang) };
    var startMs = new Date(startDate + 'T00:00:00').getTime();
    var endMs = new Date(endDate + 'T23:59:59').getTime();
    if (isNaN(startMs) || isNaN(endMs) || startMs >= endMs) return { status: 'error', message: _delegMsg_('invalidRange', lang) };
    var target = _cc_enrichSession_(toEmail, '', '');
    if (!target) return { status: 'error', message: _delegMsg_('notFound', lang) };
    if (!target.isApprover && !target.isSuperUser && !target.isCoordinator) {
      return { status: 'error', message: _delegMsg_('notApprover', lang) };
    }
    var arr = _cleanupExpiredDelegations_();
    arr = arr.filter(function(d) { return String(d.from).toLowerCase() !== sess.email.toLowerCase(); });
    arr.push({
      from: sess.email, fromName: sess.name || sess.email,
      to: toEmail, toName: target.name || toEmail,
      startMs: startMs, endMs: endMs, reason: reason,
      createdBy: sess.email, createdAt: new Date().toISOString()
    });
    _saveDelegations_(arr);
    try { logAudit('DELEGATION_CREATED', '', 'to', '', toEmail + ' until ' + endDate, sess.email); } catch(e) {}
    return { status: 'ok', delegation: arr[arr.length - 1], message: _delegMsg_('created', lang) };
  } catch (e) {
    Logger.log('❌ [cc_delegateApproval_] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

function cc_getActiveDelegations_(payload) {
  try {
    var sess = _cc_resolveAnySession_(payload && payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };
    var arr = _cleanupExpiredDelegations_();
    var isSuper = sess.isSuperUser === true;
    var myEmail = String(sess.email || '').toLowerCase();
    var visible = isSuper ? arr : arr.filter(function(d) {
      return String(d.from).toLowerCase() === myEmail || String(d.to).toLowerCase() === myEmail;
    });
    return { status: 'ok', delegations: visible, total: visible.length };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

function cc_cancelDelegation_(payload) {
  try {
    payload = payload || {};
    var lang = String(payload.lang || 'ar').toLowerCase();
    if (['ar','en','bn','ur'].indexOf(lang) < 0) lang = 'ar';
    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: _delegMsg_('expired', lang) };
    var idx = Number(payload.index);
    var arr = _cleanupExpiredDelegations_();
    if (isNaN(idx) || idx < 0 || idx >= arr.length) return { status: 'error', message: _delegMsg_('noDelegation', lang) };
    var d = arr[idx];
    var myEmail = String(sess.email || '').toLowerCase();
    if (!sess.isSuperUser && String(d.from).toLowerCase() !== myEmail) {
      return { status: 'error', code: 'FORBIDDEN', message: _delegMsg_('forbidden', lang) };
    }
    arr.splice(idx, 1);
    _saveDelegations_(arr);
    try { logAudit('DELEGATION_CANCELLED', '', '', d.from + ' → ' + d.to, '', sess.email); } catch(e) {}
    return { status: 'ok', message: _delegMsg_('cancelled', lang) };
  } catch (e) { return { status: 'error', message: e.message }; }
}

// Wrappers عامة
function cc_delegateApproval(p) { return cc_delegateApproval_(p); }
function cc_getActiveDelegations(p) { return cc_getActiveDelegations_(p); }
function cc_cancelDelegation(p) { return cc_cancelDelegation_(p); }
// ═══════════════════════════════════════════════════════════════════
// 🧠 Health Score — درجة صحة تنفيذية واحدة (0–100)
// الأبعاد: التزام SLA 40% · سرعة القرار 25% · توزيع العبء 20% · التصعيدات 15%
// ═══════════════════════════════════════════════════════════════════
function cc_getHealthScore_() {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet || sheet.getLastRow() < 2) {
      return { score: 100, grade: 'A', dimensions: { compliance: 100, speed: 100, workload: 100, escalations: 100 }, recommendations: [], sample: 0 };
    }
    var data = sheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var now = new Date();
    var cutoff = now.getTime() - 30 * 86400000;

    // 1. الالتزام بـ SLA + سرعة القرار
    var decidedCount = 0, inSlaCount = 0;
    var decisionHours = [];

    // 2. توزيع العبء (معلق فقط)
    var approverLoads = {};
    var openCount = 0;

    // 3. التصعيدات
    var escalations = 0, totalOpen = 0;

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      if (!row[cm['Request_ID']]) continue;
      var status = String(row[cm['Status']] || '').toLowerCase();
      var ts = row[cm['Timestamp']];
      if (!(ts instanceof Date) || ts.getTime() < cutoff) continue;

      var sla = row[cm['SLA_Deadline']];
      var dec = row[cm['Approver_Decision_At']];
      var esc = row[cm['Escalated_At']];

      if (status === 'approved' || status === 'rejected' || status === 'applied') {
        decidedCount++;
        if (dec instanceof Date && sla instanceof Date && dec.getTime() <= sla.getTime()) inSlaCount++;
        if (dec instanceof Date && ts instanceof Date) {
          var h = (dec.getTime() - ts.getTime()) / 3600000;
          if (h >= 0 && h < 720) decisionHours.push(h);
        }
      }

      if (status === 'pending' || status === 'in_review') {
        openCount++;
        totalOpen++;
        var ap = String(row[cm['Approver_Email']] || 'unknown');
        approverLoads[ap] = (approverLoads[ap] || 0) + 1;
        if (esc instanceof Date && esc.getTime() > 0) escalations++;
      }
    }

    // ═══ بُعد 1: الالتزام بـ SLA (0–100) ═══
    var compliance = decidedCount > 0 ? Math.round((inSlaCount / decidedCount) * 100) : 100;

    // ═══ بُعد 2: سرعة القرار (0–100) — كل ساعة متوسطة = −4 نقاط ═══
    var avgH = decisionHours.length > 0
      ? decisionHours.reduce(function(a,b){return a+b;},0) / decisionHours.length
      : 0;
    var speed = Math.max(0, Math.min(100, Math.round(100 - avgH * 4)));

    // ═══ بُعد 3: توزيع العبء (0–100) — كلما كان التوزيع أعدل، كانت النقاط أعلى ═══
    var approverCount = Object.keys(approverLoads).length;
    var workload = 100;
    if (approverCount > 1 && openCount > 0) {
      var loads = Object.keys(approverLoads).map(function(k){ return approverLoads[k]; });
      var maxLoad = Math.max.apply(null, loads);
      var expected = openCount / approverCount;
      var imbalance = expected > 0 ? (maxLoad - expected) / expected : 0;
      workload = Math.max(0, Math.min(100, Math.round(100 - imbalance * 50)));
    } else if (openCount > 5 && approverCount === 1) {
      workload = 40; // موافق واحد يحمل كل شيء
    }

    // ═══ بُعد 4: التصعيدات (0–100) — كل تصعيد = −10 نقاط على الأكثر ═══
    var escalationRate = totalOpen > 0 ? (escalations / totalOpen) : 0;
    var escalationsScore = Math.max(0, Math.min(100, Math.round(100 - escalationRate * 100)));

    // ═══ الدرجة النهائية (مرجّحة) ═══
    var score = Math.round(
      compliance * 0.40 +
      speed * 0.25 +
      workload * 0.20 +
      escalationsScore * 0.15
    );

    var grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'F';

    // ═══ توصيات ذكية ═══
    var recommendations = [];
    if (compliance < 80) recommendations.push({ ar: 'الالتزام بـ SLA منخفض — راجع أولويات الطلبات', en: 'Low SLA compliance — review request priorities', code: 'compliance' });
    if (speed < 70) recommendations.push({ ar: 'متوسط زمن القرار مرتفع — فعّل التذكيرات أو التصعيد', en: 'Slow decision time — enable reminders or escalation', code: 'speed' });
    if (workload < 60) recommendations.push({ ar: 'موافق واحد يحمل عبئًا كبيرًا — وزّع أو فعّل التفويض', en: 'One approver overloaded — balance or delegate', code: 'workload' });
    if (escalationsScore < 70) recommendations.push({ ar: 'تصعيدات متكررة — راجع قواعد SLA', en: 'Frequent escalations — review SLA rules', code: 'escalations' });
    if (!recommendations.length && score >= 90) recommendations.push({ ar: '✅ الأداء ممتاز — حافظ على المستوى', en: '✅ Excellent performance — keep it up', code: 'ok' });

    return {
      score: score,
      grade: grade,
      dimensions: {
        compliance: compliance,
        speed: speed,
        workload: workload,
        escalations: escalationsScore
      },
      meta: {
        avgDecisionHours: Math.round(avgH * 10) / 10,
        openCount: openCount,
        decidedCount: decidedCount,
        approverCount: approverCount,
        escalations: escalations
      },
      recommendations: recommendations.slice(0, 3),
      sample: decidedCount
    };
  } catch (e) {
    Logger.log('❌ [cc_getHealthScore_] ' + e.message);
    return { score: 0, grade: 'F', dimensions: {}, recommendations: [], error: e.message };
  }
}
// ═══════════════════════════════════════════════════════════════════
// ⏱️ متوسط زمن القرار — آخر 30 يومًا، المقررة فقط، winsorization 5%
// ═══════════════════════════════════════════════════════════════════
function cc_getDecisionTimeStats_() {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet || sheet.getLastRow() < 2) return { avgHours: 0, count: 0, samples: [] };
    var data = sheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var cutoff = Date.now() - 30 * 86400000;
    var raw = [];
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      if (!row[cm['Request_ID']]) continue;
      var st = String(row[cm['Status']] || '').toLowerCase();
      if (['approved', 'rejected', 'applied'].indexOf(st) === -1) continue;
      var ts = row[cm['Timestamp']];
      var dec = row[cm['Approver_Decision_At']];
      if (!(ts instanceof Date) || !(dec instanceof Date)) continue;
      if (ts.getTime() < cutoff) continue;
      var h = (dec.getTime() - ts.getTime()) / 3600000;
      if (h < 0 || h > 720) continue;
      raw.push(h);
    }
    if (raw.length === 0) return { avgHours: 0, count: 0, samples: 0 };

    raw.sort(function(a, b) { return a - b; });
    var cut = Math.floor(raw.length * 0.05);
    var trimmed = raw.slice(cut, raw.length - cut);
    if (trimmed.length === 0) trimmed = raw;

    var sum = trimmed.reduce(function(a, b) { return a + b; }, 0);
    var avg = Math.round((sum / trimmed.length) * 10) / 10;
    var median = Math.round(raw[Math.floor(raw.length / 2)] * 10) / 10;
    return { avgHours: avg, medianHours: median, count: trimmed.length, samples: raw.length };
  } catch (e) {
    Logger.log('❌ [cc_getDecisionTimeStats_] ' + e.message);
    return { avgHours: 0, count: 0, samples: [] };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 📋 Presets — تعريف الحقول لكل قالب (للتحقق من الخادم)
// ═══════════════════════════════════════════════════════════════════
var CC_PRESETS = {
  ARRIVAL_DELAY:          ['Date','Vehicle_Arrival_Time','Flight_Number_Time'],
  ARRIVAL_ADVANCE:        ['Date','Vehicle_Arrival_Time','Flight_Number_Time'],
  DEPARTURE_DELAY:        ['Date','Vehicle_Arrival_Time','Flight_Number_Time'],
  DEPARTURE_ADVANCE:      ['Date','Vehicle_Arrival_Time','Flight_Number_Time'],
  FLIGHT_CHANGE:          ['Flight_Number_Time'],
  ROUTE_CHANGE:           ['From','To'],
  INTERCITY_RESCHEDULE:   ['Date','Vehicle_Arrival_Time','From','To'],
  ZIYARAT_RESCHEDULE:     ['Date','Vehicle_Arrival_Time','Notes'],
  TRANSPORT_SWAP:         ['Transport_Company','Main_Driver','Plate_Number'],
  DRIVER_SWAP:            ['Main_Driver','Plate_Number'],
  PAX_CHANGE:             ['Pax_Count','Notes'],
  CUSTOM:                 'ALL'
};

function cc_getPresetFields_(presetId) {
  var ALL = ['Date','Vehicle_Arrival_Time','Flight_Number_Time','From','To',
    'Main_Driver','Plate_Number','Transport_Company','Group_Number','Pax_Count',
    'Notes','Group_Leader_Mobile','Amount_SAR'];
  var p = String(presetId || 'CUSTOM').toUpperCase();
  if (CC_PRESETS[p] === 'ALL' || !CC_PRESETS[p]) return ALL;
  return CC_PRESETS[p];
}
// ═══════════════════════════════════════════════════════════════════
// 📦 Multi-Field Request — طلب تعديل متعدد الحقول دفعة واحدة
// Field_Name = 'MULTI' · New_Value = JSON[{field,old,new}...]
// يدعم القوالب (PRESET) والعرفي (CUSTOM)
// ═══════════════════════════════════════════════════════════════════
function cc_createMultiFieldRequest(payload) {
  try {
    payload = payload || {};
    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };

    var opNumber = String(payload.operationNumber || '').trim();
    var movementKey = String(payload.movementKey || '').trim();
    var tripDate = String(payload.tripDate || '').trim();
    var preset = String(payload.preset || 'CUSTOM').toUpperCase();
    var changes = payload.changes || [];
    var reason = String(payload.reason || '').trim();

    if (!opNumber) return { status: 'error', message: 'رقم التشغيل مفقود' };
    if (!changes.length) return { status: 'error', message: 'لا توجد تعديلات' };
    if (!reason) return { status: 'error', message: 'سبب التعديل مطلوب' };

    // whitelist 14 حقل + قواعد الأمان
    var ALLOW = ['Date','Vehicle_Arrival_Time','Flight_Number_Time','From','To',
      'Main_Driver','Plate_Number','Transport_Company','Driver_Vehicle_Package',
      'Group_Number','Pax_Count','Notes','Group_Leader_Mobile','Amount_SAR'];
    var role = String(sess.role || '').toLowerCase();
    var isAdmin = (role === 'admin' || role === 'super_admin');
    var canAmount = (isAdmin || role === 'transport_company');

    // التحقق من كل حقل
    var cleanChanges = [];
    for (var i = 0; i < changes.length; i++) {
      var ch = changes[i];
      var fName = String(ch.field || '').trim();
      var oldV = String(ch.oldValue || '').trim();
      var newV = String(ch.newValue || '').trim();
      if (!fName || ALLOW.indexOf(fName) === -1) {
        return { status: 'error', code: 'FIELD_NOT_ALLOWED', message: 'حقل غير مسموح: ' + fName };
      }
      if (!newV) return { status: 'error', message: 'قيمة جديدة مفقودة للحقل: ' + fName };
      if (fName === 'Amount_SAR' && !canAmount) {
        return { status: 'error', code: 'FIELD_NOT_ALLOWED', message: 'غير مصرح بتعديل المبلغ' };
      }
      // حماية Record_Type = DETAIL
      if (fName === 'Amount_SAR') {
        var rType = _cc_getRecordType_(movementKey, opNumber, tripDate);
        if (rType === 'DETAIL') {
          return { status: 'error', message: 'صف DETAIL — لا يمكن تعديل المبلغ' };
        }
      }
      // ✅ وقائي: تحويل أي تاريخ إلى نص ISO
      var oldVNorm = _formatFieldValueForAI_(fName, oldV);
      var newVNorm = _formatFieldValueForAI_(fName, newV);
      if (oldVNorm === '—') oldVNorm = '';
      if (newVNorm === '—') newVNorm = '';
      cleanChanges.push({ field: fName, oldValue: oldVNorm, newValue: newVNorm });
    }

    // dedup: لا طلب معلق على أي حقل
    var blocked = cc_getPendingFields_(sess.email, movementKey);
    for (var j = 0; j < cleanChanges.length; j++) {
      if (blocked.indexOf(cleanChanges[j].field) !== -1) {
        return { status: 'error', code: 'DUPLICATE',
          message: 'لديك طلب معلق بالفعل على الحقل: ' + cleanChanges[j].field };
      }
    }

    // الملكية
    var snap = _cc_getMainSnapshot_();
    if (!snap) return { status: 'error', message: 'Main_Operations غير متاح' };
    var rowIdx = _cc_findTripRowIndex_(snap, movementKey, opNumber, tripDate);
    if (rowIdx === -1) return { status: 'error', message: 'الرحلة غير موجودة' };
    var tripRow = snap.rows[rowIdx];
    if (sess.isExternal) {
      var own = _cc_verifyOwnershipFromRow_(sess, snap, tripRow);
      if (!own.ok) return { status: 'error', code: 'FORBIDDEN', message: own.error || 'غير مصرح' };
    }

    // الأولوية = الأعلى بين الحقول
    var priority = 'normal';
    try {
      var rule = cc_resolveApprovalRule_('edit_trip', cleanChanges[0].field);
      if (rule) priority = rule.priority || 'normal';
    } catch(e) {}
    var prOrder = { critical:4, high:3, normal:2, low:1 };
    cleanChanges.forEach(function(ch) {
      try {
        var r = cc_resolveApprovalRule_('edit_trip', ch.field);
        if (r && (prOrder[r.priority] || 0) > (prOrder[priority] || 0)) priority = r.priority;
      } catch(e) {}
    });

    var slaHours = CC_CONFIG.SLA_HOURS[priority] || 24;
    var now = new Date();
    var slaDeadline = cc_addBusinessHours_(now, slaHours);
    var requestId = 'REQ-' + Utilities.formatDate(now, 'GMT+3', 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 4).toUpperCase();
    var approverRole = isAdmin ? 'admin' : 'supervisor';

    // تخزين
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    sheet.appendRow([
      requestId, now, sess.email, sess.name || sess.email, role,
      'edit_trip', opNumber, movementKey, tripDate,
      'MULTI', JSON.stringify(cleanChanges.map(function(c){return {field:c.field, value:c.oldValue};})),
      JSON.stringify(cleanChanges), reason, priority, 'pending',
      approverRole, '', '', slaDeadline, '', '', '', 'PRESET:' + preset
    ]);
    SpreadsheetApp.flush();

    try {
      logActivity_(sess.email, 'CREATE_MULTI_REQUEST', 'center',
        'طلب متعدد ' + requestId + ' · ' + cleanChanges.length + ' تعديلات · ' + opNumber,
        { sessionToken: payload.sessionToken });
    } catch(e) {}

    // إشعار
    try {
      cc_enqueueNotification_({
        recipientEmail: cc_getApproverEmailByRole_(approverRole),
        priority: priority,
        title: {
          ar: '📦 طلب متعدد (' + cleanChanges.length + ' تعديلات) — ' + opNumber,
          en: '📦 Multi-Request (' + cleanChanges.length + ' changes) — ' + opNumber,
          bn: '📦 একাধিক অনুরোধ (' + cleanChanges.length + ') — ' + opNumber,
          ur: '📦 متعدد درخواست (' + cleanChanges.length + ') — ' + opNumber
        },
        body: {
          ar: (sess.name || sess.email) + ' — قالب: ' + preset,
          en: (sess.name || sess.email) + ' — Preset: ' + preset,
          bn: (sess.name || sess.email) + ' — প্রিসেট: ' + preset,
          ur: (sess.name || sess.email) + ' — پریسیٹ: ' + preset
        },
        link: '#/requests?id=' + requestId,
        requestId: requestId
      });
    } catch(e) {}

    return { status: 'ok', requestId: requestId, count: cleanChanges.length,
      priority: priority, slaDeadline: slaDeadline.toISOString() };
  } catch (e) {
    Logger.log('❌ [cc_createMultiFieldRequest] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 🎙️ Voice Note — رفع تسجيل صوتي وربطه بالطلب
// ═══════════════════════════════════════════════════════════════════
function cc_addVoiceNote_(payload) {
  try {
    payload = payload || {};
    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };
    if (!sess.isApprover && !sess.isSuperUser && !sess.isCoordinator) {
      return { status: 'error', code: 'FORBIDDEN', message: 'غير مصرح' };
    }

    var requestId = String(payload.requestId || '').trim();
    var base64Audio = String(payload.audioBase64 || '').trim();
    var mimeType = String(payload.mimeType || 'audio/webm');
    var durationSec = Math.round(Number(payload.durationSec || 0));

    if (!requestId) return { status: 'error', message: 'requestId مطلوب' };
    if (!base64Audio) return { status: 'error', message: 'التسجيل الصوتي فارغ' };
    if (durationSec > 120) return { status: 'error', message: 'الحد الأقصى 120 ثانية' };

    // إزالة البادئة data:audio/...;base64,
    var cleanB64 = base64Audio;
    if (cleanB64.indexOf(',') > -1) cleanB64 = cleanB64.split(',')[1];

    // التحقق من الحجم (max 3 MB base64 ≈ 2.25 MB binary)
    if (cleanB64.length > 4 * 1024 * 1024) {
      return { status: 'error', message: 'التسجيل كبير جداً (الحد 3 ميجا)' };
    }

    // جلب بيانات الطلب
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet) return { status: 'error', message: 'Approval_Requests غير موجودة' };
    var data = sheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });
    var target = null;
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][cm['Request_ID']] || '').trim() === requestId) { target = data[i]; break; }
    }
    if (!target) return { status: 'error', message: 'الطلب غير موجود' };

    var opNumber = String(target[cm['Operation_Number']] || '');
    var movementKey = String(target[cm['Movement_Key']] || '');
    var tripDate = String(target[cm['Trip_Date']] || '');

    // رفع إلى Drive
    var ext = 'webm';
    if (/mp4|m4a/i.test(mimeType)) ext = 'm4a';
    else if (/ogg/i.test(mimeType)) ext = 'ogg';
    else if (/mpeg|mp3/i.test(mimeType)) ext = 'mp3';

    var fileName = 'Voice_' + requestId + '_' + Utilities.formatDate(new Date(), 'GMT+3', 'yyyyMMdd_HHmmss') + '.' + ext;
    var folder;
    try {
      var folders = DriveApp.getFoldersByName('SkyTouch_VoiceNotes');
      folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('SkyTouch_VoiceNotes');
    } catch(fe) {
      folder = DriveApp.getRootFolder();
    }

    var blob = Utilities.newBlob(Utilities.base64Decode(cleanB64), mimeType, fileName);
    var file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    // ✅ نقل الملكية إلى حساب المنصة (اختياري — يتطلب صلاحيات)
    try {
      var targetOwner = 'abojamilomra@gmail.com';
      var currentOwner = '';
      try { currentOwner = Session.getActiveUser().getEmail() || ''; } catch(e) {}
      if (currentOwner && currentOwner.toLowerCase() !== targetOwner.toLowerCase()) {
        file.setOwner(targetOwner);
        Logger.log('✅ [voice] ملكية الملف نُقلت إلى: ' + targetOwner);
      }
    } catch(oe) {
      Logger.log('⚠️ [voice] فشل نقل الملكية: ' + oe.message);
    }

    var fileUrl = 'https://drive.google.com/file/d/' + file.getId() + '/preview';
    var playUrl = file.getUrl();
    var directUrl = 'https://drive.google.com/uc?export=view&id=' + file.getId();

    // حفظ في Communication_Log
    var actorName = sess.name || sess.email;
    commLog_add({
      movementKey: movementKey,
      operationNumber: opNumber,
      date: tripDate,
      direction: 'internal',
      type: 'voice_note',
      recipient: String(target[cm['Requester_Email']] || ''),
      content: '🎙️ تسجيل صوتي (' + durationSec + 'ث) — ' + fileUrl,
      sender: actorName,
      notes: 'VOICE|' + file.getId() + '|' + fileUrl + '|' + playUrl + '|' + directUrl + '|' + durationSec
    });

    // إشعار الموافق
    try {
      var approverEmail = String(target[cm['Approver_Email']] || '').trim();
      if (approverEmail && approverEmail.toLowerCase() !== String(sess.email).toLowerCase()) {
        cc_enqueueNotification_({
          recipientEmail: approverEmail,
          priority: 'normal',
          title: {
            ar: '🎙️ تسجيل صوتي جديد — ' + opNumber,
            en: '🎙️ New voice note — ' + opNumber,
            bn: '🎙️ নতুন ভয়েস নোট — ' + opNumber,
            ur: '🎙️ نئی صوتی نوٹ — ' + opNumber
          },
          body: {
            ar: actorName + ' أرسل تسجيلاً صوتياً (' + durationSec + 'ث)',
            en: actorName + ' sent a voice note (' + durationSec + 's)',
            bn: actorName + ' ' + durationSec + ' সেকেন্ডের ভয়েস নোট পাঠিয়েছেন',
            ur: actorName + ' نے ' + durationSec + ' سیکنڈ کی صوتی نوٹ بھیجی'
          },
          link: '#/requests?id=' + requestId,
          requestId: requestId,
          type: 'voice_note'
        });
      }
    } catch(ne) {}

    try {
      logAudit('VOICE_NOTE_ADDED', opNumber, 'voice', '', file.getId(), sess.email);
    } catch(e) {}

    return {
      status: 'ok',
      fileId: file.getId(),
      fileUrl: fileUrl,
      playUrl: playUrl,
      durationSec: durationSec,
      actor: actorName,
      timestamp: new Date().toISOString()
    };
  } catch (e) {
    Logger.log('❌ [cc_addVoiceNote_] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

function cc_addVoiceNote(p) { return cc_addVoiceNote_(p); }
// ═══════════════════════════════════════════════════════════════════
// 📥 doPost — يستقبل تسجيل صوتي من Netlify
// ═══════════════════════════════════════════════════════════════════
function _ccHandleAudioPost_(e) {
  try {
    // CORS headers
    var output = ContentService.createTextOutput();
    output.setMimeType(ContentService.MimeType.JSON);

    if (!e || !e.parameter) {
      output.setContent(JSON.stringify({ status:'error', message:'no params' }));
      return output;
    }

    var token = String(e.parameter.token || '').trim();
    var requestId = String(e.parameter.requestId || '').trim();
    var audioB64 = String(e.parameter.audio || '').trim();
    var mimeType = String(e.parameter.mime || 'audio/webm').trim();
    var durationSec = parseInt(e.parameter.duration || '0', 10) || 0;

    if (!token || !requestId || !audioB64) {
      output.setContent(JSON.stringify({ status:'error', message:'missing fields' }));
      return output;
    }

    // التحقق من الجلسة
    var sess = _validateSession_(token);
    if (!sess) {
      output.setContent(JSON.stringify({ status:'error', code:'EXPIRED' }));
      return output;
    }

    // استدعاء دالة الحفظ الموجودة (باستخدام جلسة خارجية)
    // نعيد استخدام cc_addVoiceNote_ لكن نحتاج تمرير sessionToken
    var res = cc_addVoiceNote_({
      sessionToken: token,
      requestId: requestId,
      audioBase64: audioB64,
      mimeType: mimeType,
      durationSec: durationSec
    });

    output.setContent(JSON.stringify(res));
    return output;
  } catch(err) {
    Logger.log('❌ [doPost] ' + err.message);
    var out = ContentService.createTextOutput();
    out.setMimeType(ContentService.MimeType.JSON);
    out.setContent(JSON.stringify({ status:'error', message: err.message }));
    return out;
  }
}
// ═══════════════════════════════════════════════════════════════════
// 💬 إضافة ملاحظة داخلية على طلب (approver/super فقط)
// تُخزَّن في Communication_Log بـ Direction='internal' + Type='note'
// ⚠️ أي قارئ مستقبلي يجب أن يفلتر Direction!=='internal'
// ═══════════════════════════════════════════════════════════════════
function cc_addRequestNote(payload) {
  try {
    payload = payload || {};
    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };
    if (!sess.isApprover && !sess.isSuperUser && !sess.isCoordinator) {
      return { status: 'error', code: 'FORBIDDEN', message: 'غير مصرح بإضافة ملاحظات' };
    }
    var requestId = String(payload.requestId || '').trim();
    var note = String(payload.note || '').trim();
    if (!requestId) return { status: 'error', message: 'requestId مفقود' };
    if (!note) return { status: 'error', code: 'EMPTY', message: 'الملاحظة فارغة' };
    if (note.length > 1000) note = note.substring(0, 1000);

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var reqSheet = ss.getSheetByName('Approval_Requests');
    if (!reqSheet) return { status: 'error', message: 'Approval_Requests غير موجودة' };
    var data = reqSheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var target = null;
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][cm['Request_ID']] || '').trim() === requestId) {
        target = data[i]; break;
      }
    }
    if (!target) return { status: 'error', code: 'NOT_FOUND', message: 'الطلب غير موجود' };

    var opNumber = String(target[cm['Operation_Number']] || '');
    var movementKey = String(target[cm['Movement_Key']] || '');
    var tripDate = String(target[cm['Trip_Date']] || '');
    var requesterEmail = String(target[cm['Requester_Email']] || '');
    var actorName = sess.name || sess.email;

    var now = new Date();
    var res = commLog_add({
      movementKey: movementKey,
      operationNumber: opNumber,
      date: tripDate,
      direction: 'internal',
      type: 'note',
      recipient: requesterEmail,
      content: note,
      sender: actorName,
      notes: 'INTERNAL — Command Center · ' + requestId
    });
    if (!res || res.status !== 'ok') {
      return { status: 'error', message: 'فشل الحفظ' };
    }

    try {
      logActivity_(sess.email, 'ADD_NOTE', 'center',
        'ملاحظة داخلية على ' + requestId + ' · ' + note.substring(0, 100),
        { sessionToken: payload.sessionToken });
    } catch(e) {}

    // 📨 إشعار الموافق بالملاحظة الجديدة (إن لم يكن هو من أضافها)
    try {
      var approverEmail = String(target[cm['Approver_Email']] || '').trim();
      var myEmail = String(sess.email || '').toLowerCase().trim();
      if (approverEmail && approverEmail.toLowerCase() !== myEmail) {
        var notePreview = note.length > 150 ? (note.substring(0, 150) + '...') : note;
        cc_enqueueNotification_({
          recipientEmail: approverEmail,
          priority: 'normal',
          title: {
            ar: '💬 ملاحظة داخلية جديدة — ' + opNumber,
            en: '💬 New internal note — ' + opNumber,
            bn: '💬 নতুন অভ্যন্তরীণ নোট — ' + opNumber,
            ur: '💬 نئی اندرونی نوٹ — ' + opNumber
          },
          body: {
            ar: actorName + ': ' + notePreview,
            en: actorName + ': ' + notePreview,
            bn: actorName + ': ' + notePreview,
            ur: actorName + ': ' + notePreview
          },
          link: '#/requests?id=' + requestId,
          requestId: requestId,
          type: 'internal_note'
        });
        Logger.log('📨 [addRequestNote] notification sent to approver: ' + approverEmail);
      }
    } catch(nErr) { Logger.log('⚠️ [addRequestNote notify] ' + nErr.message); }

    try {
      logAudit('INTERNAL_NOTE_ADDED', opNumber, '', '', note.substring(0, 120), sess.email);
    } catch(e) {}

    return {
      status: 'ok',
      eventId: 'NOTE-' + Utilities.getUuid().slice(0, 8),
      timestamp: now.toISOString(),
      actor: actorName,
      text: note
    };
  } catch (e) {
    Logger.log('❌ [cc_addRequestNote] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 🕒 Approval Timeline — خط زمني موحّد للطلب (CommandCenter.gs)
// ═══════════════════════════════════════════════════════════════════
/**
 * يرجع خط زمني كامل + ملخص للطلب (مصدر: Approval_Requests + Reminders_Log + Communication_Log)
 * الفحص الأمني: approver أو superuser فقط
 * قراءة بـ getDisplayValues لتفادي انحراف الوقت
 */
function cc_getRequestTimeline(payload) {
  try {
    payload = payload || {};
    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };
    if (!sess.isApprover && !sess.isSuperUser && !sess.isCoordinator) {
      return { status: 'error', code: 'FORBIDDEN', message: 'غير مصرح بعرض الخط الزمني' };
    }
    var requestId = String(payload.requestId || '').trim();
    if (!requestId) return { status: 'error', message: 'requestId مفقود' };

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var reqSheet = ss.getSheetByName('Approval_Requests');
    if (!reqSheet) return { status: 'error', message: 'Approval_Requests غير موجودة' };

    // ── 1) قراءة طلب الموافقة (بـ getDisplayValues) ──
    var reqData = reqSheet.getDataRange().getValues();
    var reqDisplay = reqSheet.getDataRange().getDisplayValues();
    if (reqData.length < 2) return { status: 'error', message: 'لا توجد طلبات' };
    var rc = {};
    reqData[0].forEach(function(h, i) { if (h) rc[String(h).trim()] = i; });

    var targetRow = null, targetDisplayRow = null, targetIdx = -1;
    for (var i = 1; i < reqData.length; i++) {
      if (String(reqData[i][rc['Request_ID']] || '').trim() === requestId) {
        targetRow = reqData[i];
        targetDisplayRow = reqDisplay[i];
        targetIdx = i;
        break;
      }
    }
    if (!targetRow) return { status: 'error', code: 'NOT_FOUND', message: 'الطلب غير موجود' };

    // ── 2) استخراج البيانات الأساسية ──
    var rId = String(targetRow[rc['Request_ID']] || '');
    var requesterEmail = String(targetRow[rc['Requester_Email']] || '');
    var requesterName = String(targetRow[rc['Requester_Name']] || '');
    var requesterRole = String(targetRow[rc['Requester_Role']] || '');
    var opNumber = String(targetRow[rc['Operation_Number']] || '');
    var movementKey = String(targetRow[rc['Movement_Key']] || '');
    var tripDate = String(targetRow[rc['Trip_Date']] || '').replace(/-/g, '/');
    var fieldName = String(targetRow[rc['Field_Name']] || '');
    var reason = String(targetRow[rc['Reason']] || '');
    var priority = String(targetRow[rc['Priority']] || 'normal').toLowerCase();
    var currentStatus = String(targetRow[rc['Status']] || '').toLowerCase();
    var approverEmail = String(targetRow[rc['Approver_Email']] || '');
    var approverNote = String(targetRow[rc['Approver_Note']] || '');
    var slaDeadlineRaw = targetRow[rc['SLA_Deadline']];
    var escalatedRaw = targetRow[rc['Escalated_At']];
    var appliedRaw = targetRow[rc['Applied_At']];
    var appliedBy = String(targetRow[rc['Applied_By']] || '');
    var auditRef = String(targetRow[rc['Audit_Ref']] || '');

    function toMs(v) {
      if (!v) return null;
      if (v instanceof Date && !isNaN(v.getTime())) return v.getTime();
      var d = new Date(v);
      return isNaN(d.getTime()) ? null : d.getTime();
    }
    function toIso(v) {
      var ms = toMs(v);
      return ms === null ? '' : new Date(ms).toISOString();
    }
    function safeTime(v) {
      try { return cc_forceTimeStr_(v); } catch(e) { return ''; }
    }

    var createdAtMs = toMs(targetRow[rc['Timestamp']]);
    var decidedAtMs = toMs(targetRow[rc['Approver_Decision_At']]);
    var slaMs = toMs(slaDeadlineRaw);
    var appliedMs = toMs(appliedRaw);
    var escalatedMs = toMs(escalatedRaw);

    // ── 3) بناء الأحداث من Approval_Requests ──
    var events = [];

    events.push({
      type: 'created',
      timestamp: toIso(targetRow[rc['Timestamp']]),
      actor: requesterName || requesterEmail || '—',
      actorEmail: requesterEmail,
      actorRole: requesterRole,
      text: reason || '',
      isInternal: false,
      source: 'approval_requests'
    });

    // دخل المراجعة؟ (من Communication_Log بـ type='in_review' — أدق من الحالة الحالية)
    // سيأتي أدناه.

    if (currentStatus === 'approved' || currentStatus === 'applied') {
      events.push({
        type: 'approved',
        timestamp: toIso(targetRow[rc['Approver_Decision_At']]),
        actor: approverEmail || '—',
        actorEmail: approverEmail,
        actorRole: approverEmail,
        text: approverNote || '',
        isInternal: false,
        source: 'approval_requests'
      });
      if (appliedMs !== null) {
        events.push({
          type: 'applied',
          timestamp: toIso(appliedRaw),
          actor: appliedBy || '—',
          actorEmail: appliedBy,
          actorRole: '',
          text: auditRef ? ('Audit: ' + auditRef) : '',
          isInternal: false,
          source: 'approval_requests'
        });
      }
    } else if (currentStatus === 'rejected') {
      events.push({
        type: 'rejected',
        timestamp: toIso(targetRow[rc['Approver_Decision_At']]),
        actor: approverEmail || '—',
        actorEmail: approverEmail,
        actorRole: approverEmail,
        text: approverNote || '',
        isInternal: false,
        source: 'approval_requests'
      });
    } else if (currentStatus === 'cancelled') {
      events.push({
        type: 'cancelled',
        timestamp: toIso(targetRow[rc['Approver_Decision_At']]),
        actor: requesterName || requesterEmail || '—',
        actorEmail: requesterEmail,
        actorRole: requesterRole,
        text: approverNote || '',
        isInternal: false,
        source: 'approval_requests'
      });
    }

    if (escalatedMs !== null) {
      events.push({
        type: 'escalated',
        timestamp: toIso(escalatedRaw),
        actor: 'النظام',
        actorEmail: '',
        actorRole: 'system',
        text: 'تصعيد تلقائي للمدير (تجاوز 120% من SLA)',
        isInternal: true,
        source: 'approval_requests'
      });
    }

    // ── 4) أحداث من Reminders_Log ──
    try {
      var remSheet = ss.getSheetByName('Reminders_Log');
      if (remSheet && remSheet.getLastRow() > 1) {
        var remData = remSheet.getRange(2, 1, remSheet.getLastRow() - 1, 8).getValues();
        remData.forEach(function(r) {
          if (String(r[2] || '') !== requestId) return;
          var lvl = String(r[3] || '').toLowerCase();
          var evType = (lvl === 'manual') ? 'manual_reminder' : 'reminder_sent';
          events.push({
            type: evType,
            timestamp: toIso(r[1]),
            actor: String(r[4] || '—'),
            actorEmail: '',
            actorRole: 'system',
            text: 'Level: ' + lvl + ' · ' + String(r[5] || 'in_app') + ' · ' + String(r[6] || 'sent'),
            isInternal: false,
            source: 'reminders_log'
          });
        });
      }
    } catch(remErr) { Logger.log('⚠️ [timeline reminders] ' + remErr.message); }

    // ── 5) أحداث من Communication_Log ──
    try {
      var commSheet = ss.getSheetByName('Communication_Log');
      if (commSheet && commSheet.getLastRow() > 1) {
        var commData = commSheet.getRange(2, 1, commSheet.getLastRow() - 1, 10).getValues();
        var targetMk = movementKey;
        var targetOp = opNumber;
        var targetDateNorm = tripDate;
        commData.forEach(function(r) {
          var rMk = String(r[1] || '').trim();
          var rOp = String(r[2] || '').trim();
          var rDate = String(r[3] || '').trim().replace(/-/g, '/');
          var matchByMk = targetMk && rMk === targetMk;
          var matchByOpDate = !targetMk && targetOp && rOp === targetOp && rDate === targetDateNorm;
          if (!matchByMk && !matchByOpDate) return;

          var direction = String(r[4] || '').toLowerCase();
          var type = String(r[5] || '').toLowerCase();
          var recipient = String(r[6] || '');
          var content = String(r[7] || '');
          var sender = String(r[8] || '');
          var notes = String(r[9] || '');

          var evType = null;
          var isInternal = false;
          if (type === 'note' && direction === 'internal') {
            evType = 'note';
            isInternal = true;
          } else if (type === 'in_review') {
            evType = 'in_review';
          } else if (type === 'cancel_request') {
            evType = 'cancelled';
          } else if (type === 'request') {
            evType = 'request';
          } else if (type === 'manual_reminder') {
            evType = 'manual_reminder';
          } else if (type === 'voice_note') {
            evType = 'voice_note';
            isInternal = (direction === 'internal');
          }
          if (!evType) return;

          var extraData = null;
          if (evType === 'voice_note') {
            // notes: VOICE|fileId|fileUrl|playUrl|directUrl|duration
            var parts = String(notes || '').split('|');
            if (parts[0] === 'VOICE' && parts.length >= 6) {
              extraData = {
                fileId: parts[1],
                previewUrl: parts[2],
                playUrl: parts[3],
                directUrl: parts[4],
                durationSec: parseInt(parts[5], 10) || 0
              };
            }
          }
          events.push({
            type: evType,
            timestamp: toIso(r[0]),
            actor: sender || '—',
            actorEmail: '',
            actorRole: '',
            text: content,
            isInternal: isInternal,
            source: 'communication_log',
            voiceData: extraData
          });
        });
      }
    } catch(commErr) { Logger.log('⚠️ [timeline comm] ' + commErr.message); }

    // ── 6) ترتيب + حذف المكرر ──
    events = events.filter(function(e) { return e.timestamp; });
    events.sort(function(a, b) { return String(a.timestamp).localeCompare(String(b.timestamp)); });

    var deduped = [];
    var seenKeys = {};
    events.forEach(function(e) {
      var key = e.type + '|' + e.timestamp + '|' + (e.actor || '').substring(0, 30);
      if (seenKeys[key]) return;
      seenKeys[key] = true;
      deduped.push(e);
    });

    // ── 7) الملخص ──
    var now = Date.now();
    var isOpen = (currentStatus === 'pending' || currentStatus === 'in_review');
    var elapsedHours = createdAtMs !== null ? Math.round((now - createdAtMs) / 3600000 * 10) / 10 : null;
    var decisionHours = (createdAtMs !== null && decidedAtMs !== null)
      ? Math.round((decidedAtMs - createdAtMs) / 3600000 * 10) / 10
      : null;
    var slaRemainingHours = (slaMs !== null)
      ? Math.round((slaMs - now) / 3600000 * 10) / 10
      : null;
    var slaPercent = (createdAtMs !== null && slaMs !== null && slaMs > createdAtMs)
      ? Math.round(((now - createdAtMs) / (slaMs - createdAtMs)) * 100)
      : null;

    return {
      status: 'ok',
      requestId: rId,
      operationNumber: opNumber,
      movementKey: movementKey,
      tripDate: tripDate,
      fieldName: fieldName,
      reason: reason,
      priority: priority,
      currentStatus: currentStatus,
      events: deduped,
      summary: {
        createdAt: toIso(targetRow[rc['Timestamp']]),
        decidedAt: decidedAtMs !== null ? toIso(targetRow[rc['Approver_Decision_At']]) : '',
        slaDeadline: slaMs !== null ? toIso(slaDeadlineRaw) : '',
        slaDeadlineDisplay: safeTime(slaDeadlineRaw),
        currentStatus: currentStatus,
        isOpen: isOpen,
        elapsedHours: elapsedHours,
        decisionHours: decisionHours,
        slaRemainingHours: slaRemainingHours,
        slaPercent: slaPercent,
        totalEvents: deduped.length
      }
    };
  } catch (e) {
    Logger.log('❌ [cc_getRequestTimeline] ' + e.message + '\n' + e.stack);
    return { status: 'error', message: e.message };
  }
}
/**
 * 📤 جلب جهات اتصال الشركات لرحلة معينة
 */
function cc_getTripContacts(payload) {
  try {
    var sess = _cc_resolveSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED' };

    var opNumber = String(payload.operationNumber || '').trim();
    var movementKey = String(payload.movementKey || '').trim();
    var tripDate = String(payload.tripDate || '').trim().replace(/-/g, '/');

    var main = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
    var trip = { operationNumber: opNumber, date: tripDate };

    if (main) {
      var lastRow = main.getLastRow();
      var lastCol = main.getLastColumn();
      if (lastRow >= 3) {
        var display = main.getRange(1, 1, lastRow, lastCol).getDisplayValues();
        var headers = display[0].map(function(h) { return String(h || '').trim(); });
        var cm = {};
        headers.forEach(function(h, i) { if (h) cm[h] = i; });

        for (var i = 2; i < display.length; i++) { // 🎯 البيانات تبدأ من الصف 3 = index 2
          var row = display[i];
          var rMk = cm['Movement_Key'] !== undefined ? String(row[cm['Movement_Key']] || '').trim() : '';
          var rOp = String(row[cm['Operation_Number']] || '').trim();
          var rDate = String(row[cm['Date']] || '').trim().replace(/-/g, '/');
          var match = movementKey ? (rMk === movementKey) : (rOp === opNumber && rDate === tripDate);
          if (!match) continue;

          trip.operationNumber = rOp;
          trip.date = rDate;
          trip.from = String(row[cm['From']] || '');
          trip.to = String(row[cm['To']] || '');
          var tRaw = String(row[cm['Vehicle_Arrival_Time']] || '').trim();
          var tM = tRaw.match(/(\d{1,2}):(\d{2})/);
          trip.time = tM ? (('0' + parseInt(tM[1], 10)).slice(-2) + ':' + tM[2]) : tRaw;
          trip.pax = String(row[cm['Pax_Count']] || '');
          trip.transportCompany = String(row[cm['Transport_Company']] || '');
          trip.umrahCompany = String(row[cm['Umrah_Company']] || '');
          trip.vehicleType = String(row[cm['Buses_Needed']] || '');
          trip.groupNumber = cm['Group_Number'] !== undefined ? String(row[cm['Group_Number']] || '').trim() : '';
          break;
        }
      }
    }

    // Lists (بدون تغيير)
    var lists = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
    var transportList = [], umrahList = [];
    if (lists) {
      var ldata = lists.getDataRange().getValues();
      var lh = ldata[0].map(function(h) { return String(h || '').trim(); });
      var lc = {};
      lh.forEach(function(h, i) { if (h) lc[h] = i; });
      var tNameCol = lc['Transport_Companies'];
      var uNameCol = lc['Umrah_Companies'];
      if (tNameCol !== undefined) {
        for (var j = 1; j < ldata.length; j++) {
          var name = String(ldata[j][tNameCol] || '').trim();
          if (name) transportList.push({ name: name, phone: '', type: 'transport' });
        }
      }
      if (uNameCol !== undefined) {
        for (var k = 1; k < ldata.length; k++) {
          var uname = String(ldata[k][uNameCol] || '').trim();
          if (uname) umrahList.push({ name: uname, phone: '', type: 'umrah' });
        }
      }
    }
    return { status: 'ok', trip: trip, transports: transportList, umrahs: umrahList };
  } catch (e) {
    Logger.log('❌ [cc_getTripContacts] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
// ═══════════════════════════════════════════════════════════════════
// ⏰ مساعدات نظام التذكيرات
// ═══════════════════════════════════════════════════════════════════

/** يقرأ عتبات التذكير من الإعدادات (قابلة للتوسع مستقبلاً بقاعدة) */
function cc_getReminderLevels_() {
  return CC_CONFIG.REMINDER_LEVELS || {
    FIRST: 75, SECOND: 90, THIRD: 100, ESCALATION: 120
  };
}

/** يقرأ آخر مستوى تذكير أُرسل لطلب (لمنع التكرار) — يرجع 0 إن لم يوجد */
function cc_getLastReminderLevel_(requestId) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Reminders_Log');
    if (!sheet || sheet.getLastRow() < 2) return 0;
    var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
    var maxLevel = 0;
    for (var i = 0; i < data.length; i++) {
      if (String(data[i][2]) !== String(requestId)) continue;
      var lvl = String(data[i][3] || '').toLowerCase();
      if (lvl === 'manual') continue;
      var n = parseInt(lvl, 10);
      if (!isNaN(n) && n > maxLevel) maxLevel = n;
    }
    return maxLevel;
  } catch (e) { Logger.log('❌ [cc_getLastReminderLevel_] ' + e.message); return 0; }
}

/** يُسجّل تذكيرًا في Reminders_Log (لأغراض التدقيق ومنع التكرار) */
function cc_logReminder_(requestId, level, sentTo, channel, status, requestStatusAtSend) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Reminders_Log');
    if (!sheet) return;
    var reminderId = 'REM-' + Utilities.getUuid().slice(0, 8).toUpperCase();
    sheet.appendRow([
      reminderId, new Date(), requestId, level,
      sentTo || '', channel || 'in_app', status || 'sent',
      requestStatusAtSend || ''
    ]);
  } catch (e) { Logger.log('❌ [cc_logReminder_] ' + e.message); }
}
// ═══════════════════════════════════════════════════════════════════
// ⏰ محرك التذكيرات والتصعيد
// ═══════════════════════════════════════════════════════════════════

/** يبني توجيه المستلمين والقنوات حسب المستوى */
function cc_reminderRouting_(level, approverRole) {
  var approverEmail = cc_getApproverEmailByRole_(approverRole || 'supervisor');
  var adminEmail = CC_CONFIG.CRITICAL_EMAIL;
  if (level >= 120) return { recipients: [adminEmail], channels: ['in_app','email','telegram'], type: 'escalation' };
  if (level >= 100) return { recipients: [approverEmail, adminEmail], channels: ['in_app','email','telegram'], type: 'reminder' };
  if (level >= 90)  return { recipients: [approverEmail], channels: ['in_app','email'], type: 'reminder' };
  if (level >= 75)  return { recipients: [approverEmail], channels: ['in_app'], type: 'reminder' };
  return { recipients: [], channels: [], type: 'reminder' };
}

function cc_buildReminderTitle_(req, level, lang) {
  var L = cc_i18n_(lang || 'ar');
  var tpl = L.t75;
  if (level >= 120) tpl = L.t120;
  else if (level >= 100) tpl = L.t100;
  else if (level >= 90) tpl = L.t90;
  return cc_fmt_(tpl, { id: req.requestId });
}

function cc_buildReminderBody_(req, level, lang) {
  var L = cc_i18n_(lang || 'ar');
  var p = [];
  p.push(L.lblOperation + (req.operationNumber || '—'));
  if (req.fieldName) p.push(L.lblField + req.fieldName);
  if (req.requesterName) p.push(L.lblRequester + req.requesterName);
  if (req.tripDate) p.push(L.lblTripDate + req.tripDate);
  if (req.minutesRemaining !== null && req.minutesRemaining !== undefined) {
    p.push(req.minutesRemaining > 0
      ? cc_fmt_(L.lblRemaining, { n: req.minutesRemaining })
      : cc_fmt_(L.lblOverdue, { n: Math.abs(req.minutesRemaining) }));
  }
  return p.join(' | ');
}

function cc_buildManualReminderTitle_(req, lang) {
  var L = cc_i18n_(lang || 'ar');
  return cc_fmt_(L.tManual, { id: req.requestId });
}

function cc_buildManualReminderBody_(req, senderName, lang) {
  var L = cc_i18n_(lang || 'ar');
  var body = cc_fmt_(L.lblManualBody, { sender: senderName || '—', op: req.operationNumber || req.requestId });
  if (req.fieldName) body += cc_fmt_(L.lblManualField, { field: req.fieldName });
  return body;
}

function cc_buildReminderEmailHtml_(req, level, bodyText, lang) {
  var L = cc_i18n_(lang || 'ar');
  var color = level >= 120 ? '#DC2626' : (level >= 100 ? '#EF4444' : (level >= 90 ? '#F59E0B' : '#0A6E8A'));
  var icon = level >= 120 ? '🚨' : (level >= 100 ? '🔴' : (level >= 90 ? '⚠️' : '🔔'));
  var label = level >= 120 ? L.emailLabel120 : (level >= 100 ? L.emailLabel100 : (level >= 90 ? L.emailLabel90 : L.emailLabel75));
  return '<div style="font-family:Tajawal,Arial;direction:' + L.dir + ';padding:20px;max-width:600px">'
    + '<h2 style="color:' + color + ';margin:0 0 12px">' + icon + ' ' + label + '</h2>'
    + '<p style="font-size:14px;color:#0F172A;line-height:1.7">' + bodyText + '</p>'
    + '<p style="color:#64748b;font-size:11px;margin-top:24px">' + L.footer + '</p></div>';
}

/** الإرسال الموحّد: يُدرج في Notif_Queue + يرسل email/telegram + يُسجّل في Reminders_Log */
function cc_sendReminder_(request, level, options) {
  try {
    options = options || {};
    var isManual = String(level) === 'manual';
    var numLevel = isManual ? 0 : (Number(level) || 0);
    var routing = isManual
      ? { recipients: options.recipients || [], channels: ['in_app'], type: 'manual_reminder' }
      : cc_reminderRouting_(numLevel, request.approverRole);
    var recipients = options.recipients || routing.recipients;
    var channels = options.channels || routing.channels;
    var notifType = options.type || routing.type;
    var priority = isManual ? 'normal' : (numLevel >= 120 ? 'critical' : (numLevel >= 90 ? 'high' : 'normal'));
    var link = '#/requests?id=' + request.requestId;
    var now = new Date();
    var notifSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Notif_Queue');
    var sendLog = [];

    var groups = {};
    recipients.forEach(function(email) {
      if (!email) return;
      var lang = cc_getRecipientLang_(email);
      if (!groups[lang]) groups[lang] = [];
      groups[lang].push(email);
    });

    Object.keys(groups).forEach(function(lang) {
      var emails = groups[lang];
      var title, body;
      if (isManual) {
        title = cc_buildManualReminderTitle_(request, lang);
        body = cc_buildManualReminderBody_(request, options.senderName || '—', lang);
      } else {
        title = cc_buildReminderTitle_(request, numLevel, lang);
        body = cc_buildReminderBody_(request, numLevel, lang);
      }
      var html = cc_buildReminderEmailHtml_(request, numLevel, body, lang);

      emails.forEach(function(email) {
        channels.forEach(function(ch) {
          try {
            if (ch === 'in_app') {
              notifSheet.appendRow([
                'NTF-' + Utilities.getUuid().slice(0, 8), now, email, 'in_app', priority,
                title, body, link, request.requestId, 'queued', '', '',
                notifType, String(level)
              ]);
              sendLog.push({ channel: 'in_app', to: email, status: 'sent' });
            } else if (ch === 'email') {
              try {
                MailApp.sendEmail({ to: email, subject: title, htmlBody: html });
                sendLog.push({ channel: 'email', to: email, status: 'sent' });
              } catch(me) { sendLog.push({ channel: 'email', to: email, status: 'failed' }); }
            } else if (ch === 'telegram') {
              try {
                if (typeof tgNotifyEvent === 'function') {
                  tgNotifyEvent(isManual ? 'manual_reminder' : (numLevel >= 120 ? 'escalation_alert' : 'reminder_alert'), {
                    recipientEmail: email, priority: priority, title: title, body: body, link: link, requestId: request.requestId
                  });
                  sendLog.push({ channel: 'telegram', to: email, status: 'sent' });
                } else { sendLog.push({ channel: 'telegram', to: email, status: 'skipped' }); }
              } catch(te) { sendLog.push({ channel: 'telegram', to: email, status: 'failed' }); }
            }
          } catch(e) { Logger.log('❌ send loop: ' + e.message); }
        });
      });
    });

    sendLog.forEach(function(s) {
      cc_logReminder_(request.requestId, String(level), s.to, s.channel, s.status, request.status);
    });
    return { status: 'ok', sent: sendLog };
  } catch (e) {
    Logger.log('❌ [cc_sendReminder_] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
/** المحرك — يفحص كل الطلبات المفتوحة ويُرسل المستحقة منها */
function cc_processReminders() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { status: 'skipped', reason: 'locked' };

  try {
    var levels = cc_getReminderLevels_();
    var now = new Date();
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet || sheet.getLastRow() < 2) return { status: 'ok', processed: 0, sent: 0 };

    var data = sheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var processed = 0, sent = 0, results = [];

    for (var i = 1; i < data.length; i++) {
      try {
        var row = data[i];
        var st = String(row[cm['Status']] || '').toLowerCase();
        if (st !== 'pending' && st !== 'in_review') continue;

        var ts = row[cm['Timestamp']];
        var dl = row[cm['SLA_Deadline']];
        if (!(ts instanceof Date) || !(dl instanceof Date)) continue;
        if ((now - ts) / 86400000 > 7) continue; // تجاهل الأقدم من 7 أيام

        var totalMs = dl.getTime() - ts.getTime();
        if (totalMs <= 0) continue;
        var pct = Math.round(((now.getTime() - ts.getTime()) / totalMs) * 100);

        var reached = 0;
        if (pct >= levels.ESCALATION) reached = levels.ESCALATION;
        else if (pct >= levels.THIRD) reached = levels.THIRD;
        else if (pct >= levels.SECOND) reached = levels.SECOND;
        else if (pct >= levels.FIRST) reached = levels.FIRST;
        if (reached === 0) continue;

        var lastLevel = cc_getLastReminderLevel_(String(row[cm['Request_ID']]));
        if (reached <= lastLevel) continue;

        var req = {
          requestId: String(row[cm['Request_ID']]),
          operationNumber: String(row[cm['Operation_Number']] || ''),
          approverRole: String(row[cm['Approver_Email']] || 'supervisor'),
          requesterEmail: String(row[cm['Requester_Email']] || ''),
          requesterName: String(row[cm['Requester_Name']] || ''),
          fieldName: String(row[cm['Field_Name']] || ''),
          requestType: String(row[cm['Request_Type']] || ''),
          tripDate: _cc_smartValue_(row[cm['Trip_Date']], 'Trip_Date'),
          priority: String(row[cm['Priority']] || 'normal'),
          status: st,
          minutesRemaining: Math.round((dl.getTime() - now.getTime()) / 60000)
        };

        // إرسال أعلى مستوى واحد فقط (لو تجاوزنا عدة مستويات دفعة، لا نزعج 3 إشعارات)
        var topLevel = reached;
        var r = cc_sendReminder_(req, topLevel, {});
        if (r.status === 'ok') sent++;
        processed++;
        results.push({ requestId: req.requestId, level: topLevel, ok: r.status === 'ok' });
      } catch (rowErr) { Logger.log('⚠️ row ' + i + ': ' + rowErr.message); }
    }

    try { cc_processProactiveEscalations_(); } catch(pe) { Logger.log('⚠️ proactive: ' + pe.message); }
    try { cc_expireStaleRequests_(); } catch(ee) { Logger.log('⚠️ expire: ' + ee.message); }
    Logger.log('⏰ [processReminders] processed=' + processed + ' sent=' + sent);
    return { status: 'ok', processed: processed, sent: sent, results: results };
  } catch (e) {
    Logger.log('❌ [cc_processReminders] ' + e.message);
    return { status: 'error', message: e.message };
  } finally { try { lock.releaseLock(); } catch(e) {} }
}
/** زر "تذكير" — يُرسل للموافق + مقدم الطلب (in_app فقط)، لا يؤثر على الـ dedup */
function cc_sendManualReminder(payload) {
  try {
    payload = payload || {};
    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };
    if (!sess.isApprover && !sess.isSuperUser && !sess.isCoordinator) {
      return { status: 'error', code: 'FORBIDDEN', message: 'غير مصرح' };
    }

    var requestId = String(payload.requestId || '').trim();
    if (!requestId) return { status: 'error', message: 'requestId مفقود' };

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    var data = sheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var target = null;
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][cm['Request_ID']]) === requestId) { target = data[i]; break; }
    }
    if (!target) return { status: 'error', message: 'الطلب غير موجود' };

    var st = String(target[cm['Status']] || '').toLowerCase();
    if (st !== 'pending' && st !== 'in_review') return { status: 'error', message: 'لا يمكن تذكير طلب مُغلق' };

    var req = {
      requestId: requestId,
      operationNumber: String(target[cm['Operation_Number']] || ''),
      approverRole: String(target[cm['Approver_Email']] || 'supervisor'),
      requesterEmail: String(target[cm['Requester_Email']] || ''),
      requesterName: String(target[cm['Requester_Name']] || ''),
      fieldName: String(target[cm['Field_Name']] || ''),
      status: st,
      minutesRemaining: null
    };

    var approverEmail = cc_getApproverEmailByRole_(req.approverRole);
    var recipients = [approverEmail, req.requesterEmail].filter(Boolean).filter(function(v, i, a) { return a.indexOf(v) === i; });

    return cc_sendReminder_(req, 'manual', {
      recipients: recipients,
      channels: ['in_app'],
      type: 'manual_reminder',
      senderName: sess.name || sess.email
    });
  } catch (e) {
    Logger.log('❌ [cc_sendManualReminder] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

/** Wrapper عام (Apps Script لا يصدّر غير المنتهية بـ _) */
function cc_sendManualReminderPublic(payload) {
  return cc_sendManualReminder(payload);
}
/** يُثبّت Trigger كل 5 دقائق — يُشغّل مرة واحدة */
function cc_setupReminderTrigger() {
  try {
    // 1. احذف أي trigger سابق لهذه الدالة
    var removed = 0;
    ScriptApp.getProjectTriggers().forEach(function(t) {
      if (t.getHandlerFunction() === 'cc_processReminders') { ScriptApp.deleteTrigger(t); removed++; }
    });

    // 2. نظّف أي تكرارات عامة (احتفظ بنسخة لكل دالة)
    var seen = {};
    ScriptApp.getProjectTriggers().forEach(function(t) {
      var fn = t.getHandlerFunction();
      if (seen[fn]) { ScriptApp.deleteTrigger(t); removed++; }
      else { seen[fn] = true; }
    });

    // 3. حاول إضافة trigger جديد
    try {
      ScriptApp.newTrigger('cc_processReminders').timeBased().everyMinutes(5).create();
    } catch (addErr) {
      // ما زال هناك ضغط — ابلغ المستخدم بالأرقام الفعلية
      var count = ScriptApp.getProjectTriggers().length;
      var msg = '❌ فشل الإضافة: ' + addErr.message
        + '\n\n📊 عدد الـ triggers الحالية: ' + count + ' / 20'
        + '\n\n💡 شغّل cc_diagTriggers() لرؤية القائمة'
        + '\n💡 ثم احذف غير الضروري يدويًا من: المحرر → Triggers';
      try { SpreadsheetApp.getUi().alert(msg); } catch(e) { Logger.log(msg); }
      return { status: 'error', message: addErr.message, count: count };
    }

    var msg = '✅ Trigger التذكيرات مُثبَّت (كل 5 دقائق)'
      + (removed > 0 ? '\n🗑️ نظّفت ' + removed + ' trigger قديم' : '');
    try { SpreadsheetApp.getUi().alert(msg); } catch(e) { Logger.log(msg); }
    return { status: 'ok', removed: removed };
  } catch (e) {
    var errMsg = '❌ ' + e.message;
    try { SpreadsheetApp.getUi().alert(errMsg); } catch(e2) { Logger.log(errMsg); }
    return { status: 'error', message: e.message };
  }
}

/** يحذف Trigger التذكيرات */
function cc_removeReminderTrigger() {
  try {
    var removed = 0;
    ScriptApp.getProjectTriggers().forEach(function(t) {
      if (t.getHandlerFunction() === 'cc_processReminders') { ScriptApp.deleteTrigger(t); removed++; }
    });
    var msg = '✅ حُذفت ' + removed + ' trigger';
    try { SpreadsheetApp.getUi().alert(msg); } catch(e) { Logger.log(msg); }
    return { status: 'ok', removed: removed };
  } catch (e) { return { status: 'error', message: e.message }; }
}
/** إحصائيات التذكيرات (للبطاقتين في Dashboard) */
function cc_getReminderStats(payload) {
  try {
    var levels = cc_getReminderLevels_();
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var reqSheet = ss.getSheetByName('Approval_Requests');
    var remSheet = ss.getSheetByName('Reminders_Log');
    var now = new Date();
    var todayStr = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd');

    var pendingReminders = 0;
    if (reqSheet && reqSheet.getLastRow() > 1) {
      var data = reqSheet.getDataRange().getValues();
      var cm = {};
      data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });
      for (var i = 1; i < data.length; i++) {
        var st = String(data[i][cm['Status']] || '').toLowerCase();
        if (st !== 'pending' && st !== 'in_review') continue;
        var ts = data[i][cm['Timestamp']], dl = data[i][cm['SLA_Deadline']];
        if (!(ts instanceof Date) || !(dl instanceof Date)) continue;
        var total = dl.getTime() - ts.getTime();
        if (total <= 0) continue;
        var pct = Math.round(((now.getTime() - ts.getTime()) / total) * 100);
        if (pct >= levels.FIRST && pct < levels.ESCALATION) pendingReminders++;
      }
    }

    var escalationsToday = 0, seen = {};
    if (remSheet && remSheet.getLastRow() > 1) {
      var rdata = remSheet.getRange(2, 1, remSheet.getLastRow() - 1, 8).getValues();
      rdata.forEach(function(r) {
        if (String(r[3]) !== String(levels.ESCALATION)) return;
        if (!(r[1] instanceof Date)) return;
        if (Utilities.formatDate(r[1], Session.getScriptTimeZone(), 'yyyy-MM-dd') !== todayStr) return;
        var rid = String(r[2] || '');
        if (rid && !seen[rid]) { seen[rid] = true; escalationsToday++; }
      });
    }

    return { status: 'ok', pendingReminders: pendingReminders, escalationsToday: escalationsToday };
  } catch (e) { return { status: 'error', message: e.message }; }
}
/** تشخيص: يعرض كل الـ triggers الموجودة */
function cc_diagTriggers() {
  var list = ScriptApp.getProjectTriggers().map(function(t) {
    return { fn: t.getHandlerFunction(), type: t.getEventType(), id: t.getUniqueId() };
  });
  var msg = '📋 عدد الـ Triggers: ' + list.length + ' / 20\n\n';
  var byFn = {};
  list.forEach(function(t) { byFn[t.fn] = (byFn[t.fn] || 0) + 1; });
  Object.keys(byFn).forEach(function(fn) { msg += '• ' + fn + ' × ' + byFn[fn] + '\n'; });
  try { SpreadsheetApp.getUi().alert(msg); } catch(e) { Logger.log(msg); }
  Logger.log(msg);
  return { total: list.length, triggers: list };
}

/** تنظيف: يحذف أي trigger مكرر، يحتفظ بنسخة واحدة لكل دالة */
function cc_cleanupDuplicateTriggers() {
  var seen = {};
  var removed = 0;
  ScriptApp.getProjectTriggers().forEach(function(t) {
    var fn = t.getHandlerFunction();
    if (seen[fn]) { ScriptApp.deleteTrigger(t); removed++; }
    else { seen[fn] = true; }
  });
  var msg = '✅ تم التنظيف — حُذف ' + removed + ' trigger مكرر\nالمتبقي: ' + Object.keys(seen).length;
  try { SpreadsheetApp.getUi().alert(msg); } catch(e) { Logger.log(msg); }
  return { status: 'ok', removed: removed, remaining: Object.keys(seen).length };
}
/** حالة نظام التذكيرات (للمودال الإداري) */
function cc_getReminderTriggerStatus() {
  try {
    var triggers = ScriptApp.getProjectTriggers().filter(function(t){
      return t.getHandlerFunction() === 'cc_processReminders';
    });
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Reminders_Log');
    var totalLogs = (sheet && sheet.getLastRow() > 1) ? sheet.getLastRow() - 1 : 0;
    return { status: 'ok', enabled: triggers.length > 0, totalLogs: totalLogs };
  } catch(e) { return { status: 'error', message: e.message }; }
}
// ═══════════════════════════════════════════════════════════════════
// 📋 جلب طلبات المستخدم الحالي (للبوابة)
// ═══════════════════════════════════════════════════════════════════
function cc_getMyRequests(payload) {
  try {
    payload = payload || {};
    return cc_getRequests({
      sessionToken: payload.sessionToken,
      statusFilter: payload.statusFilter || 'all',
      priority: payload.priority || ''
    });
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════
// 🚫 إلغاء طلب (من مقدم الطلب نفسه — pending فقط)
// ═══════════════════════════════════════════════════════════════════
function cc_cancelMyRequest(payload) {
  try {
    payload = payload || {};
    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };

    var requestId = String(payload.requestId || '').trim();
    if (!requestId) return { status: 'error', message: 'requestId مفقود' };

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet) return { status: 'error', message: 'الورقة غير موجودة' };
    var data = sheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var rowIdx = -1;
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][cm['Request_ID']]) === requestId) { rowIdx = i; break; }
    }
    if (rowIdx === -1) return { status: 'error', message: 'الطلب غير موجود' };

    var row = data[rowIdx];
    var status = String(row[cm['Status']] || '').toLowerCase();
    if (status !== 'pending' && status !== 'in_review') {
      return { status: 'error', message: 'لا يمكن إلغاء طلب مُغلق' };
    }

    var requesterEmail = String(row[cm['Requester_Email']] || '').toLowerCase();
    if (requesterEmail !== String(sess.email || '').toLowerCase()) {
      return { status: 'error', code: 'FORBIDDEN', message: 'هذا الطلب ليس لك' };
    }

    var now = new Date();
    sheet.getRange(rowIdx + 1, cm['Status'] + 1).setValue('cancelled');
    sheet.getRange(rowIdx + 1, cm['Approver_Note'] + 1).setValue('أُلغي بواسطة مقدم الطلب');
    sheet.getRange(rowIdx + 1, cm['Approver_Decision_At'] + 1).setValue(now);

    try {
      commLog_add({
        movementKey: String(row[cm['Movement_Key']] || ''),
        operationNumber: String(row[cm['Operation_Number']] || ''),
        date: String(row[cm['Trip_Date']] || ''),
        direction: 'in', type: 'cancel_request', recipient: 'system',
        content: '🚫 ألغى ' + (sess.name || sess.email) + ' الطلب ' + requestId,
        sender: sess.name || sess.email, notes: ''
      });
    } catch(e) {}

    return { status: 'ok', newStatus: 'cancelled' };
  } catch (e) {
    Logger.log('❌ [cc_cancelMyRequest] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
/** تنظيف: يحذف طلبات الاختبار المعلقة من test@skytouch.com فقط */
function cc_cleanupTestRequests() {
  _requireOwner_();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
  if (!sheet) { Logger.log('❌ لا ورقة'); return { deleted: 0 }; }
  var data = sheet.getDataRange().getValues();
  var h = data[0].map(function(x){ return String(x||'').trim(); });
  var iEmail  = h.indexOf('Requester_Email');
  var iReason = h.indexOf('Reason');
  var iStatus = h.indexOf('Status');
  var iId     = h.indexOf('Request_ID');
  var deleted = 0;
  for (var i = data.length - 1; i >= 1; i--) {
    var email  = String(data[i][iEmail] || '').toLowerCase();
    var reason = String(data[i][iReason] || '').trim();
    var status = String(data[i][iStatus] || '').toLowerCase();
    if (email === 'test@skytouch.com' && reason === 'اختبار' && status === 'pending') {
      Logger.log('🗑️ حذف: ' + data[i][iId]);
      sheet.deleteRow(i + 1);
      deleted++;
    }
  }
  Logger.log('✅ حُذفت ' + deleted + ' طلبات تجريبية');
  try { SpreadsheetApp.getUi().alert('✅ حُذفت ' + deleted + ' طلبات تجريبية'); } catch(e){}
  return { deleted: deleted };
}
function cc_getDriversList(payload) {
  try {
    var sess = _validateSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };

    var role = String(sess.role || '').toLowerCase();
    var isAdmin = (role === 'admin' || role === 'super_admin');
    var isTransport = (role === 'transport_company');

    if (!isAdmin && !isTransport) {
      return { status: 'ok', drivers: [], canAdd: false, role: role, isAdmin: false };
    }

    var myCompany = '';
    if (isTransport) {
      var user = _findUserByEmail_(sess.email);
      if (user && user.colMap['Company_Name'] !== undefined) {
        myCompany = String(user.data[user.colMap['Company_Name']] || '').trim();
      }
      if (!myCompany) return { status: 'ok', drivers: [], canAdd: false, role: role, isAdmin: false, error: 'لا توجد شركة مرتبطة بحسابك' };
    }

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Driver_Registry');
    if (!sheet || sheet.getLastRow() < 2) {
      return { status: 'ok', drivers: [], canAdd: true, role: role, isAdmin: isAdmin, myCompany: myCompany };
    }

    var data = sheet.getDataRange().getValues();
    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var result = [];
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      var name = cm['Driver_Name'] !== undefined ? String(r[cm['Driver_Name']] || '').trim() : '';
      if (!name) continue;
      var company = cm['Transport_Company'] !== undefined ? String(r[cm['Transport_Company']] || '').trim() : '';
      if (isTransport && company.toLowerCase() !== myCompany.toLowerCase()) continue;
      result.push({
        name: name,
        phone: cm['Driver_Phone'] !== undefined ? String(r[cm['Driver_Phone']] || '').trim() : '',
        plate: cm['Plate_Number'] !== undefined ? String(r[cm['Plate_Number']] || '').trim() : '',
        company: company
      });
    }
    result.sort(function(a, b) { return a.name.localeCompare(b.name); });
    return { status: 'ok', drivers: result, canAdd: true, role: role, isAdmin: isAdmin, myCompany: myCompany };
  } catch (e) {
    Logger.log('❌ [cc_getDriversList] ' + e.message);
    return { status: 'error', message: e.message, drivers: [] };
  }
}

function cc_addNewDriver(payload) {
  try {
    var sess = _validateSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };

    var role = String(sess.role || '').toLowerCase();
    var isAdmin = (role === 'admin' || role === 'super_admin');
    var isTransport = (role === 'transport_company');
    if (!isAdmin && !isTransport) {
      return { status: 'error', code: 'FORBIDDEN', message: 'غير مصرح بإضافة سائقين' };
    }

    var name = String(payload.name || '').trim();
    var phone = String(payload.phone || '').trim();
    var plate = String(payload.plate || '').trim();
    var company = String(payload.company || '').trim();
    if (!name) return { status: 'error', message: 'اسم السائق مطلوب' };

    if (isTransport) {
      var user = _findUserByEmail_(sess.email);
      if (user && user.colMap['Company_Name'] !== undefined) {
        company = String(user.data[user.colMap['Company_Name']] || '').trim();
      }
    }
    if (!company) return { status: 'error', message: 'شركة النقل مطلوبة' };

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Driver_Registry');
    if (!sheet) return { status: 'error', message: 'Driver_Registry غير موجودة' };

    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    var cm = {};
    headers.forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });
    var newRow = new Array(headers.length).fill('');
    if (cm['Driver_Name'] !== undefined) newRow[cm['Driver_Name']] = name;
    if (cm['Driver_Phone'] !== undefined) newRow[cm['Driver_Phone']] = phone;
    if (cm['Plate_Number'] !== undefined) newRow[cm['Plate_Number']] = plate;
    if (cm['Transport_Company'] !== undefined) newRow[cm['Transport_Company']] = company;
    if (cm['Last_Used'] !== undefined) newRow[cm['Last_Used']] = new Date();
    if (cm['Usage_Count'] !== undefined) newRow[cm['Usage_Count']] = 1;
    sheet.appendRow(newRow);
    return { status: 'ok', driver: { name: name, phone: phone, plate: plate, company: company } };
  } catch (e) {
    Logger.log('❌ [cc_addNewDriver] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
/** يحذف طلبات "pending" المعلقة لمستخدم معين (للتشخيص فقط) */
function cc_cleanupUserPending(email) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
  if (!sheet) return { deleted: 0 };
  var data = sheet.getDataRange().getValues();
  var target = String(email || '').toLowerCase().trim();
  var deleted = 0;
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][2] || '').toLowerCase().trim() === target &&
        String(data[i][14] || '').toLowerCase().trim() === 'pending') {
      Logger.log('🗑️ ' + data[i][0] + ' | ' + data[i][9] + ' | ' + data[i][7]);
      sheet.deleteRow(i + 1);
      deleted++;
    }
  }
  try { SpreadsheetApp.getUi().alert('✅ حُذفت ' + deleted + ' طلبات معلقة لـ ' + email); } catch(e) {}
  return { deleted: deleted };
}
function _cc_smartValue_(val, fieldName) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return '';
    var y = val.getFullYear();
    if (y < 1950) return cc_forceTimeStr_(val);
    if (fieldName === 'Trip_Date' || fieldName === 'Date') {
      return Utilities.formatDate(val, 'GMT+3', 'yyyy-MM-dd');
    }
    return Utilities.formatDate(val, 'GMT+3', 'yyyy-MM-dd HH:mm');
  }
  var str = String(val).trim();
  if (/1899|Sat Dec 30|GMT[+-]/.test(str)) {
    var r = cc_forceTimeStr_(str);
    if (r) return r;
  }
  return str;
}
function cc_getPortalExecUrl() {
  var url = agentAuth_getPortalUrl();
  var reg = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/(exec|dev)$/;
  if (!url || !reg.test(url)) {
    return {
      status: 'error',
      message: 'رابط النشر غير متوفر. شغّل cc_fixPortalUrl(true) من محرر Apps Script.'
    };
  }
  return { status: 'ok', url: url };
}
function setPortalBaseUrl() {
  var url = 'https://script.google.com/macros/s/AKfycbyzh2YY_5rICmx2uwAG0RbeJzvSy8Hsfq8KlfRce-Z05-V5qkM2UaVsnrV0P7QNkpOg/exec'; // ← ضع رابطك
  PropertiesService.getScriptProperties().setProperty('PORTAL_BASE_URL', url);
  return { status: 'ok', url: url };
}
function cc_diagPortalUrl() {
  var stored = PropertiesService.getScriptProperties().getProperty('PORTAL_BASE_URL') || '';
  var deployed = ScriptApp.getService().getUrl() || '';
  var reg = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/(exec|dev)$/;
  var info = {
    stored: stored,
    storedValid: reg.test(stored),
    storedHasEllipsis: stored.indexOf('...') !== -1,
    deployed: deployed,
    deployedValid: reg.test(deployed),
    propertyKeyUsed: 'PORTAL_BASE_URL'
  };
  var msg = '📋 تشخيص رابط البوابة:\n\n'
    + '📦 المخزّن يدوياً:\n' + (stored || '(فارغ)') + '\n'
    + '   صالح: ' + (info.storedValid ? '✅' : '❌') + '\n'
    + '   يحتوي "...": ' + (info.storedHasEllipsis ? '⚠️ نعم (خاطئ!)' : '✅ لا') + '\n\n'
    + '🌐 الرابط المنشور (auto):\n' + (deployed || '(غير منشور)') + '\n'
    + '   صالح: ' + (info.deployedValid ? '✅' : '❌');
  try { SpreadsheetApp.getUi().alert(msg); } catch(e) { Logger.log(msg); }
  Logger.log(JSON.stringify(info, null, 2));
  return info;
}

function cc_fixPortalUrl(fixAuto) {
  var url = fixAuto ? (ScriptApp.getService().getUrl() || '') : '';
  var reg = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/(exec|dev)$/;
  if (!reg.test(url)) {
    var msg = '⚠️ لا يمكن إصلاح الرابط تلقائياً.\n\n'
      + 'الرابط المرشّح: ' + (url || '(فارغ)') + '\n\n'
      + '👉 تأكد من نشر Web App:\n'
      + 'Deploy → New deployment → Web app\n'
      + 'Execute as: Me | Who has access: Anyone';
    try { SpreadsheetApp.getUi().alert(msg); } catch(e) {}
    return { status: 'error', message: 'no_deployed_url' };
  }
  PropertiesService.getScriptProperties().setProperty('PORTAL_BASE_URL', url);
  try { SpreadsheetApp.getUi().alert('✅ تم تحديث PORTAL_BASE_URL:\n\n' + url); } catch(e) {}
  Logger.log('✅ [cc_fixPortalUrl] ' + url);
  return { status: 'ok', url: url };
}
function cc_diagNotifications(email) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Notif_Queue');
  if (!sheet) { Logger.log('❌ لا ورقة'); return; }
  var data = sheet.getDataRange().getValues();
  var cm = {};
  data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

  var target = String(email || '').toLowerCase().trim();
  var mine = 0, allCount = data.length - 1;
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][cm['Recipient_Email']] || '').toLowerCase().trim() === target) mine++;
  }
  var msg = '📊 Notif_Queue:\n'
    + '• الإجمالي: ' + allCount + '\n'
    + '• إشعارات ' + target + ': ' + mine;
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch(e) {}
  return { total: allCount, mine: mine };
}
function cc_cleanupUserNotifs(email) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Notif_Queue');
  if (!sheet) return { deleted: 0 };
  var data = sheet.getDataRange().getValues();
  var cm = {};
  data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });
  var target = String(email || '').toLowerCase().trim();
  var deleted = 0;
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][cm['Recipient_Email']] || '').toLowerCase().trim() === target) {
      sheet.deleteRow(i + 1);
      deleted++;
    }
  }
  Logger.log('✅ حُذفت ' + deleted + ' إشعارات لـ ' + email);
  try { SpreadsheetApp.getUi().alert('✅ حُذفت ' + deleted); } catch(e){}
  return { deleted: deleted };
}
/**
 * 🔒 يحوّل أي قيمة وقت إلى نص "HH:mm" بتوقيت السعودية (GMT+3) بدقة
 * - يستخرج الساعات والدقائق مباشرة من النص/Date دون وسيط Date
 * - يمنع أي انحراف في الدقائق بسبب تحويل المناطق الزمنية
 */
function cc_forceTimeStr_(val) {
  if (val === null || val === undefined || val === '') return '';
  var tz = 'GMT+3';

  // 1. إذا كانت Date: نسأل Google Sheets عن التمثيل الصحيح بتوقيت السعودية
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return '';
    return Utilities.formatDate(val, tz, 'HH:mm');
  }

  // 2. إذا كانت نصاً: استخراج HH:mm مباشرة (أول تطابق) — لا Date في الوسط
  var s = String(val).trim();
  var m = s.match(/(\d{1,2}):(\d{2})/);
  if (m) {
    var h = parseInt(m[1], 10);
    if (h > 23) h = h % 24;
    return ('0' + h).slice(-2) + ':' + m[2];
  }

  // 3. إذا كانت رقماً (Excel serial time): تحويل يدوي
  if (typeof val === 'number' && val >= 0 && val < 1) {
    var totalMin = Math.round(val * 24 * 60);
    var hh = Math.floor(totalMin / 60) % 24;
    var mm = totalMin % 60;
    return ('0' + hh).slice(-2) + ':' + ('0' + mm).slice(-2);
  }

  return s;
}
/**
 * 🔒 يحوّل أي قيمة وقت إلى "HH:mm" بدون انحراف دقائق
 * - Date → GMT+3 مباشرة
 * - نص → استخراج HH:mm بدون وسيط Date
 * - رقم → Excel serial
 */
function cc_forceTimeStr_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return '';
    return Utilities.formatDate(val, 'GMT+3', 'HH:mm');
  }
  var s = String(val).trim();
  var m = s.match(/(\d{1,2}):(\d{2})/);
  if (m) {
    var h = parseInt(m[1], 10);
    if (h > 23) h = h % 24;
    return ('0' + h).slice(-2) + ':' + m[2];
  }
  if (typeof val === 'number' && val >= 0 && val < 1) {
    var totalMin = Math.round(val * 24 * 60);
    return ('0' + Math.floor(totalMin / 60) % 24).slice(-2) + ':' + ('0' + totalMin % 60).slice(-2);
  }
  return s;
}
function cc_cleanupBadTimeRequests() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
  if (!sheet) return;
  var data = sheet.getDataRange().getValues();
  var h = data[0].map(function(x) { return String(x || '').trim(); });
  var iField = h.indexOf('Field_Name');
  var iStatus = h.indexOf('Status');
  var iOld = h.indexOf('Old_Value');
  var deleted = 0;
  for (var i = data.length - 1; i >= 1; i--) {
    var field = String(data[i][iField] || '');
    var status = String(data[i][iStatus] || '').toLowerCase();
    var oldVal = String(data[i][iOld] || '');
    // احذف طلبات الوقت المعلقة التي تحتوي GMT (مشوهة)
    if (field === 'Vehicle_Arrival_Time' && status === 'pending' && /GMT|1899/.test(oldVal)) {
      sheet.deleteRow(i + 1);
      deleted++;
    }
  }
  Logger.log('🗑️ حُذفت ' + deleted + ' طلبات وقت مشوهة');
  try { SpreadsheetApp.getUi().alert('✅ حُذفت ' + deleted + ' طلبات مشوهة'); } catch(e) {}
  return { deleted: deleted };
}
/**
 * 🔥 SLA Heatmap — يجمع الطلبات في شبكة (يوم × ساعة)
 * modes: 'density' | 'breach' | 'at_risk'
 * rangeDays: 7 | 14 | 30
 */
function cc_getSlaHeatmap(payload) {
  try {
    payload = payload || {};
    var sess = _cc_resolveAnySession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };

    var rangeDays = parseInt(payload.rangeDays, 10) || 7;
    if ([7, 14, 30].indexOf(rangeDays) === -1) rangeDays = 7;
    var mode = String(payload.mode || 'density');
    if (['density', 'breach', 'at_risk'].indexOf(mode) === -1) mode = 'density';

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
    if (!sheet) return { status: 'error', message: 'Approval_Requests غير موجودة' };

    var data = sheet.getDataRange().getValues();
    var display = sheet.getDataRange().getDisplayValues();
    if (data.length < 2) {
      return { status: 'ok', cells: {}, maxCount: 0, total: 0, rangeDays: rangeDays,
               stats: { total: 0, atRisk: 0, breached: 0, worstSlot: null }, byPriority: {} };
    }

    var cm = {};
    data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var now = new Date();
    var cutoff = new Date(now.getTime() - rangeDays * 86400000);
    var isSuper = sess.isSuperUser === true;
    var isCoordinator = sess.isCoordinator === true;
    var seesAll = isSuper || isCoordinator;
    var myEmail = String(sess.email || '').toLowerCase().trim();

    var cells = {}; // "d_h" -> count
    var byPriority = { critical: 0, high: 0, normal: 0, low: 0 };
    var total = 0, atRisk = 0, breached = 0;
    var worstSlot = null; // { day, hour, count }
    var matchedRequests = []; // للـ drill-down

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      if (!row[cm['Request_ID']]) continue;

      // فلترة الرؤية: نفس منطق cc_getRequests
      var requesterEmail = String(row[cm['Requester_Email']] || '').toLowerCase().trim();
      if (!seesAll && requesterEmail !== myEmail) continue;

      var ts = row[cm['Timestamp']];
      if (!(ts instanceof Date) || ts.getTime() < cutoff.getTime()) continue;

      var status = String(row[cm['Status']] || '').toLowerCase();
      var priority = String(row[cm['Priority']] || 'normal').toLowerCase();
      var sla = row[cm['SLA_Deadline']];

      // فئة الطلب
      var isBreached = (sla instanceof Date) && sla.getTime() < now.getTime()
                       && status !== 'approved' && status !== 'rejected' && status !== 'applied' && status !== 'cancelled';
      var isAtRisk = !isBreached && (sla instanceof Date) && status === 'pending'
                     && (sla.getTime() - now.getTime()) < 4 * 3600000;

      // فلترة حسب الوضع
      if (mode === 'breach' && !isBreached) continue;
      if (mode === 'at_risk' && !isAtRisk) continue;

      total++;
      byPriority[priority] = (byPriority[priority] || 0) + 1;
      if (isBreached) breached++;
      if (isAtRisk) atRisk++;

      // 🎯 الخلية: اليوم (0-6) × الساعة (0-23) من Timestamp
      var day = ts.getDay(); // 0 = الأحد
      var hour = ts.getHours();
      var key = day + '_' + hour;
      cells[key] = (cells[key] || 0) + 1;

      if (!worstSlot || cells[key] > worstSlot.count) {
        worstSlot = { day: day, hour: hour, count: cells[key] };
      }

      matchedRequests.push({
        requestId: String(row[cm['Request_ID']]),
        operationNumber: String(row[cm['Operation_Number']] || ''),
        priority: priority,
        status: status,
        fieldName: String(row[cm['Field_Name']] || ''),
        timestamp: ts.toISOString(),
        day: day,
        hour: hour,
        isBreached: isBreached,
        isAtRisk: isAtRisk
      });
    }

    var maxCount = 0;
    Object.keys(cells).forEach(function(k) { if (cells[k] > maxCount) maxCount = cells[k]; });

    return {
      status: 'ok',
      mode: mode,
      rangeDays: rangeDays,
      cells: cells,
      maxCount: maxCount,
      total: total,
      stats: {
        total: total,
        atRisk: atRisk,
        breached: breached,
        worstSlot: worstSlot
      },
      byPriority: byPriority,
      requests: matchedRequests
    };
  } catch (e) {
    Logger.log('❌ [cc_getSlaHeatmap] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
function _cc_serI18n_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
function _cc_parseI18n_(v) {
  if (!v) return '';
  var s = String(v);
  if (s.charAt(0) === '{') {
    try { return JSON.parse(s); } catch(e) { return s; }
  }
  return s;
}
function cc_diagUserChip(email) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
  var data = sheet.getDataRange().getValues();
  var h = data[0].map(function(x) { return String(x || '').trim(); });
  var iE = h.indexOf('Email'), iN = h.indexOf('Name'), iNE = h.indexOf('Name_EN');
  var target = String(email || '').toLowerCase().trim();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][iE] || '').toLowerCase().trim() === target) {
      var info = {
        email: String(data[i][iE] || ''),
        name: iN >= 0 ? String(data[i][iN] || '') : '(no Name column)',
        nameEn: iNE >= 0 ? String(data[i][iNE] || '') : '(no Name_EN column)',
        hasNameEnColumn: iNE >= 0,
        sample: i === 1
      };
      Logger.log(JSON.stringify(info, null, 2));
      try { SpreadsheetApp.getUi().alert(JSON.stringify(info, null, 2)); } catch(e) {}
      return info;
    }
  }
  Logger.log('❌ Not found: ' + email);
  return null;
}
function __test_timeline_step1() {
  var res = cc_getRequestTimeline({ requestId: 'REQ-DEMO-001' });
  Logger.log(JSON.stringify(res, null, 2));
}
function __test_multi() {
  var r = cc_createMultiFieldRequest({
    requestId: 'ignored',
    operationNumber: 'B401',
    movementKey: '',
    tripDate: '2026-11-10',
    preset: 'ARRIVAL_DELAY',
    reason: 'تأخر رحلة الطيران 3 ساعات',
    changes: [
      { field:'Date', oldValue:'2026-11-10', newValue:'2026-11-11' },
      { field:'Vehicle_Arrival_Time', oldValue:'17:00', newValue:'20:00' },
      { field:'Flight_Number_Time', oldValue:'SV1234 17:00', newValue:'SV1234 20:00' }
    ]
  });
  Logger.log(JSON.stringify(r, null, 2));
}
function __findRealTrip() {
  var s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
  var d = s.getRange(3, 1, Math.min(10, s.getLastRow() - 2), 22).getDisplayValues();
  d.forEach(function(r) {
    Logger.log('Op=' + r[2] + ' | Date=' + r[1] + ' | Type=' + r[7] + ' | From=' + r[8] + ' → To=' + r[9] + ' | Time=' + r[10]);
  });
}
function __test_step2() {
  // استخدم رقم تشغيل + تاريخ حقيقيين من __findRealTrip
  var res = cc_createMultiFieldRequest({
    operationNumber: 'B469',
    movementKey: '',
    tripDate: '2026-10-24',  // ← تاريخ حقيقي من الشيت
    preset: 'ARRIVAL_DELAY',
    reason: 'تأخر رحلة الطيران',
    changes: [
      { field:'Vehicle_Arrival_Time', oldValue:'17:00', newValue:'20:00' },
      { field:'Flight_Number_Time', oldValue:'SV1234 17:00', newValue:'SV1234 20:00' }
    ]
  });
  Logger.log(JSON.stringify(res, null, 2));
}
function __test_step3() {
  var found = false;
  var s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
  var d = s.getRange(3, 1, Math.min(30, s.getLastRow()-2), 22).getDisplayValues();
  for (var i = 0; i < d.length; i++) {
    if (d[i][2]) {
      var op = d[i][2], date = d[i][1], type = d[i][7];
      Logger.log('▶ اختبار: Op=' + op + ' | Date=' + date + ' | Type=' + type);
      var res = cc_createMultiFieldRequest({
        operationNumber: op, movementKey: '', tripDate: date,
        preset: 'ARRIVAL_DELAY',
        reason: 'اختبار Multi — تأخر رحلة',
        changes: [
          { field:'Vehicle_Arrival_Time', oldValue: d[i][10], newValue: '21:00' },
          { field:'Flight_Number_Time', oldValue: d[i][6], newValue: 'TEST-21:00' }
        ]
      });
      Logger.log('   ↳ ' + JSON.stringify(res));
      if (res.status === 'ok') { found = true; break; }
    }
  }
  if (!found) Logger.log('⚠️ لم أنجح — راجع سبب الخطأ أعلاه');
}

function __fix_old_dates_in_requests() {
  _requireOwner_();
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Approval_Requests');
  var data = sh.getDataRange().getValues();
  var cm = {};
  data[0].forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });
  var fixed = 0;
  for (var i = 1; i < data.length; i++) {
    var fieldName = String(data[i][cm['Field_Name']] || '').trim();
    if (fieldName === 'MULTI' || !fieldName) continue;
    var oldV = data[i][cm['Old_Value']];
    var newV = data[i][cm['New_Value']];
    var newOld = _formatFieldValueForAI_(fieldName, oldV);
    var newNew = _formatFieldValueForAI_(fieldName, newV);
    if (newOld === '—') newOld = '';
    if (newNew === '—') newNew = '';
    if (String(oldV) !== newOld || String(newV) !== newNew) {
      sh.getRange(i + 1, cm['Old_Value'] + 1).setValue(newOld);
      sh.getRange(i + 1, cm['New_Value'] + 1).setValue(newNew);
      fixed++;
    }
  }
  Logger.log('✅ أُصلحت ' + fixed + ' طلبات');
}
function __test_proactive() { Logger.log(JSON.stringify(cc_processProactiveEscalations_(), null, 2)); }
function __test_delegation() {
  Logger.log('=== CREATE ===');
  var r = cc_delegateApproval_({
    toEmail: 'abojamilomra@gmail.com',
    startDate: '2026-11-10',
    endDate: '2026-11-15',
    reason: 'إجازة'
  });
  Logger.log(JSON.stringify(r, null, 2));
  Logger.log('=== LIST ===');
  Logger.log(JSON.stringify(cc_getActiveDelegations_({}), null, 2));
  Logger.log('=== CANCEL ===');
  Logger.log(JSON.stringify(cc_cancelDelegation_({ index: 0 }), null, 2));
}
function __test_expire() {
  Logger.log('=== EXPIRE CHECK ===');
  Logger.log(JSON.stringify(cc_expireStaleRequests_(), null, 2));
}
function __test_digest() {
  Logger.log('=== MORNING ===');
  Logger.log(JSON.stringify(cc_runMorningDigest(), null, 2));
  Logger.log('=== SETUP TRIGGERS ===');
  Logger.log(JSON.stringify(cc_setupDigestTriggers(), null, 2));
}
function __diag_triggers() {
  var list = ScriptApp.getProjectTriggers();
  Logger.log('📊 إجمالي: ' + list.length + ' / 20');
  var byFn = {};
  list.forEach(function(t) {
    var fn = t.getHandlerFunction();
    byFn[fn] = (byFn[fn] || 0) + 1;
  });
  Object.keys(byFn).forEach(function(fn) {
    Logger.log('  • ' + fn + ' × ' + byFn[fn]);
  });
}
function __apply_digest() {
  Logger.log(JSON.stringify(cc_setupDigestTriggers(), null, 2));
}
function __test_delegation_flow() {
  // 1) أنشئ تفويضاً من admin إلى supervisor
  var r = cc_delegateApproval_({
    toEmail: 'abojamilomra@gmail.com',
    startDate: '2026-11-07',
    endDate: '2026-11-20',
    reason: 'اختبار المسار'
  });
  Logger.log('1) Delegate: ' + JSON.stringify(r, null, 2));

  // 2) تحقق: هل cc_getApproverEmailByRole_ يوجّه للتفويض؟
  var target = cc_getApproverEmailByRole_('admin');
  Logger.log('2) Routed approver: ' + target);

  // 3) نظّف
  var list = cc_getActiveDelegations_({});
  if (list.delegations && list.delegations.length) {
    Logger.log('3) Cancel: ' + JSON.stringify(cc_cancelDelegation_({ index: 0 })));
  }
}
function activateDigestNow() { cc_setupDigestTriggers(); }

// ═══════════════════════════════════════════════════════════════════
// 🧪 فحص Triggers اليتيمة (شغّله من المحرر: Run)
// ═══════════════════════════════════════════════════════════════════
function checkOrphanTriggers() {
  var all = ScriptApp.getProjectTriggers();
  var orphans = all.filter(function(t) {
    return /^tgNotifyOperationSaved_/.test(t.getHandlerFunction());
  });
  
  Logger.log('═══════════════════════════════════════');
  Logger.log('📊 إجمالي Triggers: ' + all.length + ' / 20');
  Logger.log('🧹 Triggers يتيمة: ' + orphans.length);
  Logger.log('═══════════════════════════════════════');
  
  if (orphans.length > 0) {
    Logger.log('❌ قائمة اليتيمة:');
    orphans.forEach(function(t, i) {
      Logger.log('  ' + (i+1) + '. ' + t.getHandlerFunction());
    });
    Logger.log('');
    Logger.log('👉 نظّفها بتشغيل: cc_purgeOrphanTriggers_()');
  } else {
    Logger.log('✅ لا توجد Triggers يتيمة — كل شيء نظيف');
  }
  
  Logger.log('');
  Logger.log('📋 كل Triggers الحالية:');
  all.forEach(function(t, i) {
    Logger.log('  ' + (i+1) + '. ' + t.getHandlerFunction());
  });
  Logger.log('═══════════════════════════════════════');
  
  return { total: all.length, orphans: orphans.length, list: all.map(function(t){ return t.getHandlerFunction(); }) };
}

// end of Code.gs