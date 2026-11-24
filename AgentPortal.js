/**
 * ═══════════════════════════════════════════════════════════════════
 * AgentPortal.gs — دوال بوابة الوكلاء (SkyTouch 2026)
 * ═══════════════════════════════════════════════════════════════════
 */

function _pfTime_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date) return Utilities.formatDate(val, Session.getScriptTimeZone(), 'HH:mm');
  var s = String(val).trim();
  if (!s) return '';
  var m = s.match(/(\d{1,2}):(\d{2})/);
  if (m) {
    var h = parseInt(m[1], 10);
    if (h > 23) h = h % 24;
    return ('0' + h).slice(-2) + ':' + m[2];
  }
  return s;
}

function _pfDate_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date) return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(val).trim().replace(/\//g, '-');
}

function _pfStr_(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  return String(val).trim();
}
// ═══════════════════════════════════════════════════════════════════
// 📋 جلب رحلات الوكيل
// ═══════════════════════════════════════════════════════════════════
function agentPortal_getTrips(payload) {
  try {
    payload = payload || {};
    var sess = _validateSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };

    var role = String(sess.role || 'agent').toLowerCase();
    var isAdminLevel = ['admin', 'super_admin', 'supervisor', 'editor', 'coordinator'].indexOf(role) >= 0;

    var companyName = '';
    var mandoubFor = [];
    var agentList = (sess.agentNames || (sess.agentName ? [sess.agentName] : []))
      .map(function(a) { return String(a || '').toLowerCase().trim(); }).filter(Boolean);

    if (!isAdminLevel) {
      try {
        var user = _findUserByEmail_(sess.email);
        if (user) {
          var ucm = user.colMap;
          if (ucm['Company_Name'] !== undefined)
            companyName = String(user.data[ucm['Company_Name']] || '').trim().toLowerCase();
          if (ucm['Mandoub_For'] !== undefined)
            mandoubFor = String(user.data[ucm['Mandoub_For']] || '')
              .split(/[,،;]/).map(function(a) { return a.trim().toLowerCase(); }).filter(Boolean);
        }
      } catch(ue) { Logger.log('⚠️ getTrips user: ' + ue.message); }

      if (role === 'agent' && !agentList.length)
        return { status: 'error', code: 'NO_AGENT', message: 'حسابك غير مرتبط بوكيل' };
      if (role === 'mandoub' && !mandoubFor.length && !agentList.length)
        return { status: 'error', code: 'NO_AGENT', message: 'حسابك غير مرتبط بوكلاء' };
      if ((role === 'transport_company' || role === 'umrah_company') && !companyName)
        return { status: 'error', code: 'INCOMPLETE', message: 'حسابك غير مرتبط بشركة' };
    }

    function normDate_(s) {
      if (s instanceof Date) return Utilities.formatDate(s, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      var m = String(s || '').trim().replace(/\//g, '-').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      return m ? (m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2)) : '';
    }
    var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    var dateFrom = normDate_(payload.dateFrom || payload.date || today) || today;
    var dateTo = normDate_(payload.dateTo || payload.date || dateFrom) || dateFrom;
    if (dateFrom > dateTo) { var tmp = dateFrom; dateFrom = dateTo; dateTo = tmp; }

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
    if (!sheet) return { status: 'error', message: 'Main_Operations غير موجودة' };
    var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
    if (lastRow < 3) return { status: 'ok', trips: [], count: 0, dateFrom: dateFrom, dateTo: dateTo, isSuperUser: isAdminLevel, allAgents: [], agentNames: agentList, movementTypesList: [] };

    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var cm = {};
    for (var i = 0; i < headers.length; i++) if (headers[i]) cm[String(headers[i]).trim()] = i;
    var data = sheet.getRange(3, 1, lastRow - 2, lastCol).getValues();
    // ✅ قراءة display للوقت فقط (تفادي GMT+3:06:52 التاريخي)
    var timeDisplayArr = null;
    if (cm['Vehicle_Arrival_Time'] !== undefined) {
      timeDisplayArr = sheet.getRange(3, cm['Vehicle_Arrival_Time'] + 1, lastRow - 2, 1).getDisplayValues();
    }

    var trips = [];
    var agentsPresent = {};

        // ✅ تسجيل نشاط تصفح الرحلات
    try {
      logActivity_(sess.email, 'VIEW_TRIPS', 'portal',
        'عرض الرحلات · من ' + dateFrom + ' إلى ' + dateTo + ' · ' + (data.length) + ' صف',
        { sessionToken: payload.sessionToken, tripDate: dateFrom === dateTo ? dateFrom : (dateFrom + ' → ' + dateTo) });
    } catch(e) {}

    for (var r = 0; r < data.length; r++) {
      var rowDate = normDate_(data[r][cm['Date']]);
      if (!rowDate || rowDate < dateFrom || rowDate > dateTo) continue;

      var rowAgent = String(data[r][cm['Foreign_Agent']] || '').trim();
      var rowAgentLower = rowAgent.toLowerCase();

      // 🎯 فلترة حسب الدور
      var owned = false;
      if (isAdminLevel) {
        owned = true;
      } else if (role === 'agent') {
        owned = agentList.indexOf(rowAgentLower) >= 0;
      } else if (role === 'mandoub') {
        var isAllMandoub = mandoubFor.indexOf('all') >= 0 || mandoubFor.indexOf('*') >= 0;
        owned = isAllMandoub || mandoubFor.indexOf(rowAgentLower) >= 0;
        if (!owned && agentList.length) owned = agentList.indexOf(rowAgentLower) >= 0;
      } else if (role === 'transport_company') {
        var tc = String(data[r][cm['Transport_Company']] || '').trim().toLowerCase();
        var mtc = cm['Main_Transport_Company'] !== undefined
          ? String(data[r][cm['Main_Transport_Company']] || '').trim().toLowerCase() : '';
        owned = !!companyName && (tc === companyName || mtc === companyName);
      } else if (role === 'umrah_company') {
        var uc = String(data[r][cm['Umrah_Company']] || '').trim().toLowerCase();
        owned = !!companyName && uc === companyName;
      }

      if (!owned) continue;
      if (isAdminLevel && rowAgent) agentsPresent[rowAgent] = true;

      var opNum = String(data[r][cm['Operation_Number']] || '').trim();
      if (!opNum) continue;

      var mainDriver = String(data[r][cm['Main_Driver']] || '').trim();
      var driverName = '', driverPhone = '';
      if (mainDriver) {
        var lines = mainDriver.split('\n');
        driverName = (lines[0] || '').trim();
        driverPhone = (lines[1] || '').trim();
        if (!driverPhone) {
          var mm = mainDriver.match(/(\+?\d[\d\s\-]{7,})/);
          if (mm) { driverPhone = mm[0].trim(); driverName = mainDriver.replace(mm[0], '').trim(); }
        }
        if (driverName === 'TBA') driverName = '';
      }
      var plate = String(data[r][cm['Plate_Number']] || '').trim();
      if (plate === 'TBA') plate = '';

      trips.push({
        movementKey: cm['Movement_Key'] !== undefined ? String(data[r][cm['Movement_Key']] || '').trim() : '',
        operationNumber: opNum,
        date: rowDate,
        time: (function(idx) {
          // 1) الأولوية للـ display value (نص Excel الحقيقي)
          if (timeDisplayArr && timeDisplayArr[idx] && timeDisplayArr[idx][0]) {
            var disp = String(timeDisplayArr[idx][0]).trim();
            var mm = disp.match(/(\d{1,2}):(\d{2})/);
            if (mm) {
              var hh = parseInt(mm[1], 10); if (hh > 23) hh = hh % 24;
              return ('0' + hh).slice(-2) + ':' + mm[2];
            }
          }
          // 2) fallback: raw value
          var v = data[idx][cm['Vehicle_Arrival_Time']];
          if (v === null || v === undefined || v === '') return '';
          if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'HH:mm');
          var m = String(v).match(/(\d{1,2}):(\d{2})/);
          if (m) { var h = parseInt(m[1], 10); if (h > 23) h = h % 24; return ('0' + h).slice(-2) + ':' + m[2]; }
          return '';
        })(r),
        from: _pfStr_(data[r][cm['From']]),
        to: _pfStr_(data[r][cm['To']]),
        movementType: _pfStr_(data[r][cm['Movement_Type']]),
        groupNumber: _pfStr_(data[r][cm['Group_Number']]),
        paxCount: _pfStr_(data[r][cm['Pax_Count']]),
        transportCompany: _pfStr_(data[r][cm['Transport_Company']]),
        umrahCompany: _pfStr_(data[r][cm['Umrah_Company']]),
        driverName: driverName, driverPhone: driverPhone, plate: plate,
        flightNumber: _pfStr_(data[r][cm['Flight_Number_Time']]),
        groupLeader: _pfStr_(data[r][cm['Group_Leader_Mobile']]),
        agentName: rowAgent,
        notes: _pfStr_(data[r][cm['Notes']]),
        hasDriver: !!driverName
      });
    }

    // سجل الاستلام (للأدوار الوكيل/المندوب فقط)
    var ackMap = {};
    try {
      var logSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Communication_Log');
      if (logSheet && logSheet.getLastRow() > 1) {
        var logData = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, 10).getValues();
        for (var k = 0; k < logData.length; k++) {
          var lMk = String(logData[k][1] || '').trim();
          var lType = String(logData[k][5] || '').trim();
          var lRec = String(logData[k][6] || '').trim();
          var lTs = logData[k][0];
          if (lType !== 'acknowledged' || !lMk) continue;
          if (!isAdminLevel && role === 'agent' && agentList.indexOf(lRec.toLowerCase()) < 0) continue;
          if (!isAdminLevel && role === 'mandoub' && mandoubFor.indexOf(lRec.toLowerCase()) < 0 && agentList.indexOf(lRec.toLowerCase()) < 0) continue;
          var tsIso = lTs instanceof Date ? lTs.toISOString() : '';
          if (!ackMap[lMk] || tsIso > ackMap[lMk]) ackMap[lMk] = tsIso;
        }
      }
    } catch(le) { Logger.log('⚠️ ackMap: ' + le.message); }
    trips.forEach(function(t) { t.acknowledgedAt = ackMap[t.movementKey] || ''; });
    trips.sort(function(a, b) { return String(a.time || '99:99').localeCompare(String(b.time || '99:99')); });

    var allAgents = [];
    if (isAdminLevel) {
      Object.keys(agentsPresent).forEach(function(a) { allAgents.push(a); });
      allAgents.sort();
    }

    var movementTypes = [];
    try {
      var listsSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
      if (listsSheet && listsSheet.getLastRow() > 1) {
        var lh = listsSheet.getRange(1, 1, 1, listsSheet.getLastColumn()).getValues()[0];
        var mvCol = lh.indexOf('Movement_Types');
        if (mvCol >= 0) {
          var mvVals = listsSheet.getRange(2, mvCol + 1, listsSheet.getLastRow() - 1, 1).getValues();
          mvVals.forEach(function(rr) {
            var v = String(rr[0] || '').trim();
            if (v && movementTypes.indexOf(v) < 0) movementTypes.push(v);
          });
        }
      }
    } catch(e) { Logger.log('lists mv: ' + e.message); }

    return {
      status: 'ok',
      trips: trips,
      count: trips.length,
      dateFrom: dateFrom,
      dateTo: dateTo,
      isSuperUser: isAdminLevel,
      agentNames: agentList,
      allAgents: allAgents,
      agentsInTrips: Object.keys(agentsPresent),
      movementTypesList: movementTypes,
      role: role
    };
  } catch(e) {
    Logger.log('❌ [agentPortal_getTrips] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
// ═══════════════════════════════════════════════════════════════════
// ✅ تسجيل "استلمت بيانات السائق"
// ═══════════════════════════════════════════════════════════════════
function agentPortal_markAcknowledged(payload) {
  try {
    payload = payload || {};
    var sess = _validateSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED', message: 'انتهت الجلسة' };
    
    var agentList = sess.agentNames || (sess.agentName ? [sess.agentName] : []);
    if (!agentList.length) return { status: 'error', code: 'NO_AGENT', message: 'حسابك غير مرتبط بوكيل' };
    var agentLower = agentList.map(function(a) { return String(a || '').toLowerCase(); });
    
    var movementKey = String(payload.movementKey || '').trim();
    var opNum = String(payload.operationNumber || '').trim();
    var dateStr = String(payload.date || '').trim().replace(/\//g, '-');
    if (!movementKey && !opNum) return { status: 'error', message: 'بيانات الرحلة مفقودة' };
    
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
    if (!sheet) return { status: 'error', message: 'Main_Operations غير موجودة' };
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var cm = {};
    for (var i = 0; i < headers.length; i++) if (headers[i]) cm[String(headers[i]).trim()] = i;
    var data = sheet.getRange(3, 1, lastRow - 2, lastCol).getValues();
    
    var owned = false, matchedAgent = '';
    for (var r = 0; r < data.length; r++) {
      var rowMk = cm['Movement_Key'] !== undefined ? String(data[r][cm['Movement_Key']] || '').trim() : '';
      var rowOp = String(data[r][cm['Operation_Number']] || '').trim();
      var rowDate = _pfDate_(data[r][cm['Date']]);
      var rowAgent = String(data[r][cm['Foreign_Agent']] || '').trim();
      var match = movementKey ? (rowMk === movementKey) : (rowOp === opNum && rowDate === dateStr);
      if (match && agentLower.indexOf(rowAgent.toLowerCase()) >= 0) {
        owned = true; matchedAgent = rowAgent; break;
      }
    }
    
    if (!owned) return { status: 'error', code: 'FORBIDDEN', message: 'الرحلة غير مسجلة لك' };
    
    // ✅ اسم المستخدم — بجلب من الشيت إذا لم يكن في الجلسة
    var userName = String(sess.name || '').trim();
    if (!userName) {
      try {
        var userRec = _findUserByEmail_(sess.email);
        if (userRec && userRec.colMap['Name'] !== undefined) {
          userName = String(userRec.data[userRec.colMap['Name']] || '').trim();
        }
      } catch(e) {}
    }
    if (!userName) {
      try {
        var uRec2 = _findUserByEmail_(sess.email);
        if (uRec2 && uRec2.colMap['Name_EN'] !== undefined) {
          userName = String(uRec2.data[uRec2.colMap['Name_EN']] || '').trim();
        }
      } catch(e) {}
    }
    if (!userName) userName = sess.agentName || sess.email.split('@')[0] || 'الوكيل';
    commLog_add({
      movementKey: movementKey, operationNumber: opNum, date: dateStr,
      direction: 'in', type: 'acknowledged', recipient: matchedAgent,
      content: '✅ استلم الوكيل ' + userName + ' بيانات السائق',
      sender: userName, notes: 'تأكيد استلام من بوابة الوكلاء'
    });
    _auditLog_(sess.email, 'acknowledge', 'success', movementKey || opNum);
    try { logActivity_(sess.email, 'ACKNOWLEDGE', 'portal', 'تأكيد استلام رحلة ' + opNum, { sessionToken: payload.sessionToken }); } catch(e) {}
    return { status: 'ok', acknowledgedAt: new Date().toISOString() };
  } catch(e) {
    Logger.log('❌ [agentPortal_markAcknowledged] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 📝 logPortalActivity — تسجيل نشاط من البوابة (Print / WhatsApp)
// ═══════════════════════════════════════════════════════════════════
function logPortalActivity_(payload) {
  try {
    payload = payload || {};
    var sess = _validateSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED' };
    var action = String(payload.action || '').toUpperCase();
    var module = String(payload.module || 'portal').toLowerCase();
    var details = String(payload.details || '').substring(0, 500);
    logActivity_(sess.email, action, module, details, {
      sessionToken: payload.sessionToken,
      operationNumber: payload.operationNumber || '',
      tripDate: payload.tripDate || '',
      movementType: payload.movementType || '',
      route: payload.route || ''
    });
    return { status: 'ok' };
  } catch(e) {
    Logger.log('❌ [logPortalActivity_] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
function logPortalActivity(payload) { return logPortalActivity_(payload); }
// ═══════════════════════════════════════════════════════════════════
// 🌐 حفظ اللغة المفضلة
// ═══════════════════════════════════════════════════════════════════
function agentPortal_setLanguage(payload) {
  try {
    payload = payload || {};
    var sess = _validateSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED' };
    var lang = String(payload.language || 'ar').toLowerCase();
    if (['ar', 'en', 'bn', 'ur'].indexOf(lang) < 0) lang = 'ar';
    var user = _findUserByEmail_(sess.email);
    if (user) _updateUserField_(user.rowIndex, 'Language_Preference', lang);
    return { status: 'ok', language: lang };
  } catch(e) { return { status: 'error', message: e.message }; }
}

// ═══════════════════════════════════════════════════════════════════
// 🧪 اختبار سريع
// ═══════════════════════════════════════════════════════════════════
function testAgentPortalTrips() {
  var login = agentAuth_login({ email: 'test@skytouch.com', password: 'Test123456' });
  if (login.status !== 'ok') { Logger.log('❌ login: ' + JSON.stringify(login)); return; }
  var trips = agentPortal_getTrips({ sessionToken: login.sessionToken, date: '' });
  Logger.log('✅ رحلات الوكيل ' + login.user.agentName + ':');
  Logger.log(JSON.stringify(trips, null, 2));
  agentAuth_logout(login.sessionToken);
}
function agentPortal_getLists() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Lists');
    if (!sheet) return { status: 'error', message: 'ورقة Lists غير موجودة' };
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var cm = {};
    for (var i = 0; i < headers.length; i++) {
      if (headers[i]) cm[String(headers[i]).trim()] = i;
    }
    var data = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];
    
    function buildMap(arColName, enColName) {
      var arCol = cm[arColName], enCol = cm[enColName];
      if (arCol === undefined) return {};
      var m = {};
      for (var r = 0; r < data.length; r++) {
        var ar = String(data[r][arCol] || '').trim();
        if (!ar) continue;
        var en = (enCol !== undefined) ? String(data[r][enCol] || '').trim() : '';
        m[ar] = en || ar;
      }
      return m;
    }
    
    return {
      status: 'ok',
      locationsMap: buildMap('Locations', 'Location_Name_EN'),
      transportMap: buildMap('Transport_Companies', 'Transport_Companies_EN'),
      umrahMap: buildMap('Umrah_Companies', 'Umrah_Company_EN'),
      movementMap: buildMap('Movement_Types', 'Movement_Types_EN')
    };
  } catch(e) {
    return { status: 'error', message: e.message };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 👁️ معاينة البوابة كـ Modal داخل Google Sheets (بدون نشر)
// ═══════════════════════════════════════════════════════════════════
function showAgentPortalPreview() {
  try {
    var html = HtmlService.createHtmlOutputFromFile('agent_portal')
      .setWidth(1400)
      .setHeight(900)
      .setTitle('Agent Portal — Preview');
    SpreadsheetApp.getUi().showModalDialog(html, '🌐 بوابة الوكلاء — معاينة');
  } catch(e) {
    SpreadsheetApp.getUi().alert('❌ خطأ في فتح البوابة:\n\n' + e.message);
  }
}
function commLog_getAcksForDate(payload) {
  try {
    payload = payload || {};
    var dateStr = String(payload.date || '').trim().replace(/\//g, '-');
    var m0 = dateStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m0) dateStr = m0[1] + '-' + ('0' + m0[2]).slice(-2) + '-' + ('0' + m0[3]).slice(-2);
    
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Communication_Log');
    if (!sheet || sheet.getLastRow() < 2) {
      return { status: 'ok', acks: {}, count: 0, totalAckRecords: 0, skippedByDate: 0, targetDate: dateStr, debug: 'empty_sheet' };
    }
    
    var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 10).getValues();
    var acks = {};
    var totalAckRecords = 0;
    var skippedByDate = 0;
    var dateFormats = {};
    
    for (var i = 0; i < data.length; i++) {
      var typeVal = String(data[i][5] || '').trim().toLowerCase();
      if (typeVal !== 'acknowledged') continue;
      totalAckRecords++;
      
      // ✅ معالجة مرنة للتاريخ
      var dtRaw = data[i][3];
      var dt = '';
      if (dtRaw instanceof Date) {
        dt = Utilities.formatDate(dtRaw, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      } else {
        var s = String(dtRaw || '').trim();
        if (s) {
          dateFormats[s] = (dateFormats[s] || 0) + 1;
          // محاولة تحويل أشكال متعددة
          var norm = s.replace(/\//g, '-');
          // DD-MM-YYYY
          if (/^\d{1,2}-\d{1,2}-\d{4}/.test(norm)) {
            var md = norm.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/);
            norm = md[3] + '-' + ('0' + md[2]).slice(-2) + '-' + ('0' + md[1]).slice(-2);
          }
          // YYYY-MM-DD
          else {
            var my = norm.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
            if (my) norm = my[1] + '-' + ('0' + my[2]).slice(-2) + '-' + ('0' + my[3]).slice(-2);
          }
          dt = norm;
        }
      }
      
      // ✅ إذا التاريخ فارغ، لا نتخطى (نحفظه)
      if (dateStr && dt && dt !== dateStr) { skippedByDate++; continue; }
      
      var mk = String(data[i][1] || '').trim();
      var op = String(data[i][2] || '').trim();
      var key = mk || (op ? (op + '_' + dt) : '');
      if (!key) continue;
      
      var ts = data[i][0];
      var tsIso = ts instanceof Date ? ts.toISOString() : String(ts || '');
      if (!acks[key] || String(tsIso) > String(acks[key].acknowledgedAt)) {
        acks[key] = {
          acknowledgedAt: tsIso,
          agent: String(data[i][6] || '').trim(),
          sender: String(data[i][8] || '').trim(),
          opNumber: op,
          date: dt
        };
      }
      if (mk && op && dt) acks[op + '_' + dt] = acks[key];
    }
    
    Logger.log('📊 [commLog_getAcksForDate] target=' + dateStr + ' | total=' + totalAckRecords + ' | skipped=' + skippedByDate + ' | matched=' + Object.keys(acks).length + ' | dateFormats=' + JSON.stringify(dateFormats));
    
    return {
      status: 'ok',
      acks: acks,
      count: Object.keys(acks).length,
      totalAckRecords: totalAckRecords,
      skippedByDate: skippedByDate,
      targetDate: dateStr,
      dateFormatsFound: dateFormats
    };
  } catch(e) {
    Logger.log('❌ [commLog_getAcksForDate] ' + e.message);
    return { status: 'error', message: e.message, acks: {} };
  }
}
function _getMovementColor_(mv) {
  var s = String(mv || '').toLowerCase();
  if (!s) return { c1: '#64748B', c2: '#334155' };
  if (s.indexOf('وصول') >= 0 || s.indexOf('استقبال') >= 0 || s.indexOf('arrival') >= 0 || s.indexOf('আগমন') >= 0 || s.indexOf('آمد') >= 0)
    return { c1: '#10B981', c2: '#047857' };
  if (s.indexOf('مغادرة') >= 0 || s.indexOf('departure') >= 0 || s.indexOf('প্রস্থান') >= 0 || s.indexOf('روانگی') >= 0)
    return { c1: '#EF4444', c2: '#B91C1C' };
  if (s.indexOf('مزارات') >= 0 || s.indexOf('ziyarat') >= 0 || s.indexOf('জিয়ারত') >= 0 || s.indexOf('زیارت') >= 0)
    return { c1: '#F59E0B', c2: '#B45309' };
  if (s.indexOf('بين المدن') >= 0 || s.indexOf('intercity') >= 0 || s.indexOf('আন্তঃনগর') >= 0 || s.indexOf('شہروں') >= 0)
    return { c1: '#3B82F6', c2: '#1D4ED8' };
  return { c1: '#64748B', c2: '#334155' };
}
// ═══════════════════════════════════════════════════════════════════
// 🖨️ طباعة بطاقة الوكيل — بلغة الواجهة (ar/en/bn/ur)
// ═══════════════════════════════════════════════════════════════════
function driverAI_printAgentTrip(payload) {
  try {
    var trip = payload.trip || {};
    var lang = String(payload.lang || 'ar').toLowerCase();
    if (['ar','en','bn','ur'].indexOf(lang) < 0) lang = 'ar';
    var dir = (lang === 'ar' || lang === 'ur') ? 'rtl' : 'ltr';
    var userName = payload.userName || 'Agent';
    var companyName = payload.companyName || 'SkyTouch';
    
    var L = {
      ar: { title:'بطاقة تشغيل', op:'رقم التشغيل', date:'التاريخ', time:'وقت الحضور',
            route:'المسار', movement:'نوع الحركة', driver:'السائق', phone:'الجوال',
            plate:'اللوحة', transport:'شركة النقل', umrah:'شركة العمرة', agent:'الوكيل',
            group:'المجموعة', pax:'الركاب', leader:'رئيس المجموعة', flight:'رحلة الطيران',
            noDriver:'لم يُعيَّن', issuedBy:'صادرة من', approved:'معتمد' },
      en: { title:'Trip Card', op:'Operation #', date:'Date', time:'Arrival Time',
            route:'Route', movement:'Movement', driver:'Driver', phone:'Phone',
            plate:'Plate', transport:'Transport', umrah:'Umrah Company', agent:'Agent',
            group:'Group', pax:'Pax', leader:'Group Leader', flight:'Flight #',
            noDriver:'Not Assigned', issuedBy:'Issued by', approved:'Approved' },
      bn: { title:'ট্রিপ কার্ড', op:'অপারেশন #', date:'তারিখ', time:'আগমন সময়',
            route:'রুট', movement:'মুভমেন্ট', driver:'চালক', phone:'ফোন',
            plate:'প্লেট', transport:'পরিবহন', umrah:'উমরাহ কোম্পানি', agent:'এজেন্ট',
            group:'গ্রুপ', pax:'যাত্রী', leader:'গ্রুপ লিডার', flight:'ফ্লাইট #',
            noDriver:'নিয়োগ হয়নি', issuedBy:'প্রদানকারী', approved:'অনুমোদিত' },
      ur: { title:'ٹرپ کارڈ', op:'آپریشن #', date:'تاریخ', time:'آمد کا وقت',
            route:'راستہ', movement:'حرکت', driver:'ڈرائیور', phone:'فون',
            plate:'پلیٹ', transport:'ٹرانسپورٹ', umrah:'عمرہ کمپنی', agent:'ایجنٹ',
            group:'گروپ', pax:'مسافر', leader:'گروپ لیڈر', flight:'پرواز #',
            noDriver:'مقرر نہیں', issuedBy:'جاری کنندہ', approved:'منظور شدہ' }
    };
    var tr = L[lang];
    var mvColors = _getMovementColor_(trip.movementType || '');
    var mvColor1 = mvColors.c1;
    var mvColor2 = mvColors.c2;
    
    var op = trip.operationNumber || '—';
    var date = trip.date || '';
    var time = trip.time || '';
    var from = trip.from || '—', to = trip.to || '—';

    // ✅ اسم البطاقة الذكي (للملف المطبوع)
    var _dateSlug = String(date).replace(/-/g, '_');
    var _group = trip.groupNumber || '—';
    var _agent = trip.agentName || payload.agentName || '—';
    var _umrah = trip.umrahCompany || '—';
    var smartCardName = op + ' (' + _dateSlug + ') (' + _group + ') (' + _agent + ') (' + _umrah + ')';
    smartCardName = smartCardName.replace(/[\\\/:*?"<>|]/g, '_'); // تنظيف أحرف الملفات
    var hasDriver = !!trip.driverName;
    var drvName = hasDriver ? trip.driverName : tr.noDriver;
    var drvPhone = trip.driverPhone || '';
    var plate = trip.plate || '';
    
    var rows = [];
    if (trip.movementType) rows.push([tr.movement, trip.movementType]);
    if (trip.flightNumber) rows.push([tr.flight, trip.flightNumber]);
    if (trip.transportCompany) rows.push([tr.transport, trip.transportCompany]);
    if (trip.umrahCompany) rows.push([tr.umrah, trip.umrahCompany]);
    if (trip.agentName) rows.push([tr.agent, trip.agentName]);
    if (trip.groupNumber) rows.push([tr.group, trip.groupNumber]);
    if (trip.paxCount) rows.push([tr.pax, trip.paxCount]);
    if (trip.groupLeader) rows.push([tr.leader, trip.groupLeader]);
    
    var html = '<!DOCTYPE html><html dir="' + dir + '" lang="' + lang + '"><head>';
    html += '<meta charset="UTF-8"><title>' + smartCardName + '</title>';
    html += '<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;900&family=Inter:wght@400;700;900&display=swap" rel="stylesheet">';
    html += '<style>';
    html += '@page{size:A4 portrait;margin:10mm;}';
    html += '*{margin:0;padding:0;box-sizing:border-box}';
    html += 'body{font-family:' + (dir === 'rtl' ? "'Cairo',sans-serif" : "'Inter',sans-serif") + ';background:#F5F8FB;padding:14px;color:#0F172A;line-height:1.6}';
    html += '.card{max-width:820px;margin:0 auto;background:#fff;border-radius:16px;box-shadow:0 16px 48px rgba(10,110,138,.15);overflow:hidden;position:relative}';
    html += '.card::before{content:"";position:absolute;top:0;inset-inline-start:0;bottom:0;width:8px;background:linear-gradient(180deg,' + mvColor1 + ',' + mvColor2 + ');z-index:2;pointer-events:none}';
    html += '.hdr{background:linear-gradient(135deg,#0A6E8A,#0A8BA8 60%,#C9A84C);color:#fff;padding:28px 32px;position:relative}';
    html += '.hdr::after{content:"";position:absolute;bottom:0;left:10%;right:10%;height:3px;background:linear-gradient(90deg,transparent,#E8C774,transparent)}';
    html += '.hdr-top{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:16px}';
    html += '.brand{display:flex;align-items:center;gap:12px}';
    html += '.brand-mark{width:52px;height:52px;border-radius:14px;background:rgba(255,255,255,.22);border:2px solid rgba(255,255,255,.45);display:grid;place-items:center;font-size:24px;font-weight:900}';
    html += '.brand h1{font-size:16px;font-weight:900;letter-spacing:.5px}';
    html += '.brand p{font-size:11px;opacity:.85;font-weight:600;margin-top:2px}';
    html += '.op-box{background:rgba(255,255,255,.18);border:2px solid rgba(255,255,255,.40);padding:10px 22px;border-radius:14px;text-align:center;backdrop-filter:blur(8px)}';
    html += '.op-label{font-size:10px;opacity:.9;font-weight:800;letter-spacing:1px;text-transform:uppercase;margin-bottom:4px}';
    html += '.op-value{font-family:Cairo,monospace;font-size:34px;font-weight:900;line-height:1;letter-spacing:2px}';
    html += '.route{display:flex;align-items:center;gap:10px;justify-content:center;padding:14px 0;font-size:15px;font-weight:900}';
    html += '.route span{background:rgba(255,255,255,.22);padding:6px 16px;border-radius:100px;border:1px solid rgba(255,255,255,.35)}';
    html += '.route .arr{background:none;border:none;padding:0;font-size:20px;color:#E8C774}';
    html += '.date-time{display:flex;justify-content:center;gap:24px;font-size:13px;font-weight:800;opacity:.95}';
    html += '.date-time span{display:inline-flex;align-items:center;gap:6px}';
    html += '.body{padding:24px 32px 28px}';
    html += '.driver-block{background:linear-gradient(135deg,rgba(10,110,138,.08),rgba(201,168,76,.04));border-inline-end:5px solid #0A6E8A;border-radius:12px;padding:16px 20px;margin-bottom:20px}';
    html += '.driver-block.empty{background:rgba(100,116,139,.08);border-inline-end-color:#94A3B8}';
    html += '.drv-lbl{font-size:10.5px;color:#64748B;font-weight:800;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px}';
    html += '.drv-name{font-size:20px;font-weight:900;color:#0A6E8A;margin-bottom:8px;line-height:1.2}';
    html += '.driver-block.empty .drv-name{color:#94A3B8;font-style:italic;font-weight:600}';
    html += '.drv-meta{display:flex;gap:14px;flex-wrap:wrap}';
    html += '.drv-meta span{font-size:13px;font-weight:900;color:#0F172A}';
    html += '.drv-meta .phone{color:#128C7E;direction:ltr}';
    html += '.drv-meta .plate{color:#78350F;background:#FEF3C7;padding:2px 10px;border-radius:6px;border:1px solid #F59E0B;font-family:Cairo,monospace}';
    html += '.info-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px}';
    html += '.info-item{background:#F8FAFC;border-inline-start:4px solid #0A6E8A;border-radius:10px;padding:10px 14px}';
    html += '.info-item.full{grid-column:1/-1}';
    html += '.info-lbl{font-size:10px;color:#64748B;font-weight:800;letter-spacing:.3px;margin-bottom:3px}';
    html += '.info-val{font-size:14px;color:#0F172A;font-weight:900;line-height:1.35;word-break:break-word}';
    html += '.ftr{background:#F8FAFC;padding:14px 32px;border-top:2px solid #E2E8F0;display:flex;justify-content:space-between;align-items:center;gap:14px}';
    html += '.sig-box{display:flex;align-items:center;gap:10px;padding:8px 14px;background:#fff;border-radius:10px;border-inline-start:4px solid #0A6E8A}';
    html += '.sig-icon{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#0A6E8A,#0A8BA8);color:#fff;display:grid;place-items:center;font-size:15px;font-weight:900}';
    html += '.sig-lbl{font-size:9px;color:#94A3B8;font-weight:700;text-transform:uppercase}';
    html += '.sig-name{font-size:13px;font-weight:900;color:#0A6E8A;margin-top:1px}';
    html += '.seal{width:70px;height:70px;border:3px dashed #C9A84C;border-radius:50%;display:grid;place-items:center;color:#9A7B26;font-size:9px;font-weight:900;text-align:center;line-height:1.2;padding:8px}';
    html += '.ftr-note{text-align:center;font-size:10px;color:#94A3B8;font-weight:600;flex:1}';
    html += '@media print{body{background:#fff;padding:0} .card{box-shadow:none;border-radius:0;max-width:100%}}';
    html += '@page{size:A4 portrait;margin:10mm;}';
    html += '</style></head><body><div class="card">';
    
    html += '<div class="hdr">';
    html += '<div class="hdr-top">';
    html += '<div class="brand"><div class="brand-mark">S</div><div><h1>SKY TOUCH</h1><p>SkyTouch Operations</p></div></div>';
    html += '<div class="op-box"><div class="op-label">' + tr.op + '</div><div class="op-value">' + op + '</div></div>';
    html += '</div>';
    html += '<div class="route"><span>' + (from || '—') + '</span><span class="arr">' + (dir === 'rtl' ? '←' : '→') + '</span><span>' + (to || '—') + '</span></div>';
    html += '<div class="date-time"><span>📅 ' + date + '</span><span>⏰ ' + time + '</span></div>';
    html += '</div>';
    
    html += '<div class="body">';
    html += '<div class="driver-block' + (hasDriver ? '' : ' empty') + '">';
    html += '<div class="drv-lbl">' + tr.driver + '</div>';
    html += '<div class="drv-name">' + drvName + '</div>';
    if (hasDriver) {
      html += '<div class="drv-meta">';
      if (drvPhone) html += '<span class="phone">📱 ' + drvPhone + '</span>';
      if (plate) html += '<span class="plate">🅿️ ' + plate + '</span>';
      html += '</div>';
    }
    html += '</div>';
    
    if (rows.length) {
      html += '<div class="info-grid">';
      rows.forEach(function(r, i) {
        var isFull = (r[0] === tr.agent || r[0] === tr.transport || r[0] === tr.umrah);
        html += '<div class="info-item' + (isFull ? ' full' : '') + '"><div class="info-lbl">' + r[0] + '</div><div class="info-val">' + (r[1] || '—') + '</div></div>';
      });
      html += '</div>';
    }
    html += '</div>';
    
    html += '<div class="ftr">';
    html += '<div class="sig-box"><div class="sig-icon">' + (dir === 'rtl' ? '👤' : '👤') + '</div><div><div class="sig-lbl">' + tr.issuedBy + '</div><div class="sig-name">' + userName + '</div></div></div>';
    html += '<div class="ftr-note">SkyTouch Operations</div>';
    html += '<div class="seal">' + tr.approved + '<br>' + companyName + '</div>';
    html += '</div>';
    
    html += '</div>';
    
    // ✅ سكريبت الطباعة التلقائية + الإغلاق التلقائي بعد الطباعة/الإلغاء
    html += '<script>';
    html += '(function(){';
    html += 'var closed=false;';
    html += 'function tryClose(){';
    html += 'if(closed)return;closed=true;';
    html += 'setTimeout(function(){';
    html += 'try{window.close();}catch(e){}';
    html += 'setTimeout(function(){';
    html += 'if(!window.closed){';
    html += 'var msg=document.createElement("div");';
    html += 'msg.style.cssText="position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:linear-gradient(135deg,#0A6E8A,#0A8BA8);color:#fff;padding:14px 28px;border-radius:100px;font-family:inherit;font-size:13px;font-weight:900;box-shadow:0 16px 40px rgba(10,110,138,.45);z-index:99999;cursor:pointer;";';
    html += 'msg.textContent="✓ تمت الطباعة — انقر لإغلاق النافذة";';
    html += 'msg.onclick=function(){try{window.close();}catch(e){}};';
    html += 'document.body.appendChild(msg);';
    html += '}';
    html += '},900);';
    html += '},300);';
    html += '}';
    html += 'window.addEventListener("load",function(){';
    html += 'setTimeout(function(){';
    html += 'try{window.focus();}catch(e){}';
    html += 'try{window.print();}catch(e){}';
    html += '},500);';
    html += '});';
    html += 'window.onafterprint=tryClose;';
    html += 'if(window.matchMedia){';
    html += 'var mql=window.matchMedia("print");';
    html += 'if(mql.addEventListener){mql.addEventListener("change",function(e){if(!e.matches)tryClose();});}';
    html += 'else if(mql.addListener){mql.addListener(function(e){if(!e.matches)tryClose();});}';
    html += '}';
    html += '})();';
    html += '<\/script>';
    html += '</body></html>';
    
    return { status: 'ok', html: html };
  } catch(e) {
    Logger.log('❌ [driverAI_printAgentTrip] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 📋 دوال Communication Log — نسخة محلية (للتحصين ضد الأخطاء)
// ═══════════════════════════════════════════════════════════════════

function _ensureCommLogSheet_() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Communication_Log');
    if (sheet) return sheet;
    
    sheet = ss.insertSheet('Communication_Log');
    var headers = ['Timestamp', 'Movement_Key', 'Operation_Number', 'Date',
                   'Direction', 'Type', 'Recipient', 'Content', 'Sender', 'Notes'];
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    var hdrRange = sheet.getRange(1, 1, 1, headers.length);
    hdrRange.setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF');
    hdrRange.setHorizontalAlignment('center');
    sheet.setColumnWidth(1, 160);
    sheet.setColumnWidth(2, 150);
    sheet.setColumnWidth(3, 110);
    sheet.setColumnWidth(4, 100);
    sheet.setColumnWidth(5, 80);
    sheet.setColumnWidth(6, 90);
    sheet.setColumnWidth(7, 180);
    sheet.setColumnWidth(8, 420);
    sheet.setColumnWidth(9, 160);
    sheet.setColumnWidth(10, 200);
    Logger.log('✅ [_ensureCommLogSheet_] أنشأت ورقة Communication_Log');
    return sheet;
  } catch (e) {
    Logger.log('❌ [_ensureCommLogSheet_] ' + e.message);
    return null;
  }
}

function commLog_add(entry) {
  try {
    if (!entry || typeof entry !== 'object') {
      return { status: 'error', message: 'بيانات مفقودة' };
    }
    var sheet = _ensureCommLogSheet_();
    if (!sheet) return { status: 'error', message: 'فشل الوصول للورقة' };
    
    var row = [
      new Date(),
      String(entry.movementKey || '').trim(),
      String(entry.operationNumber || '').trim(),
      String(entry.date || '').trim(),
      String(entry.direction || 'out').toLowerCase(),
      String(entry.type || 'note').toLowerCase(),
      String(entry.recipient || '').trim(),
      String(entry.content || '').substring(0, 5000),
      String(entry.sender || '').trim(),
      String(entry.notes || '').trim()
    ];
    sheet.appendRow(row);
    return { status: 'ok', logged: true };
  } catch (e) {
    Logger.log('❌ [commLog_add] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

function commLog_addBatch(entries) {
  try {
    if (!entries || !entries.length) return { status: 'ok', logged: 0 };
    var sheet = _ensureCommLogSheet_();
    if (!sheet) return { status: 'error', message: 'فشل الوصول للورقة' };
    
    var now = new Date();
    var rows = entries.map(function(entry) {
      return [
        now,
        String(entry.movementKey || '').trim(),
        String(entry.operationNumber || '').trim(),
        String(entry.date || '').trim(),
        String(entry.direction || 'out').toLowerCase(),
        String(entry.type || 'note').toLowerCase(),
        String(entry.recipient || '').trim(),
        String(entry.content || '').substring(0, 5000),
        String(entry.sender || '').trim(),
        String(entry.notes || '').trim()
      ];
    });
    
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 10).setValues(rows);
    return { status: 'ok', logged: rows.length };
  } catch (e) {
    Logger.log('❌ [commLog_addBatch] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

function commLog_getForTrip(payload) {
  try {
    payload = payload || {};
    var movementKey = String(payload.movementKey || '').trim();
    var opNum = String(payload.operationNumber || '').trim();
    var dateStr = String(payload.date || '').trim().replace(/-/g, '/');
    
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Communication_Log');
    if (!sheet) return { status: 'ok', entries: [], count: 0 };
    
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { status: 'ok', entries: [], count: 0 };
    
    var data = sheet.getRange(2, 1, lastRow - 1, 10).getValues();
    var entries = [];
    
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var rMk = String(r[1] || '').trim();
      var rOp = String(r[2] || '').trim();
      var rDate = String(r[3] || '').trim().replace(/-/g, '/');
      
      var match = false;
      if (movementKey && rMk === movementKey) match = true;
      else if (!movementKey && opNum && rOp === opNum && rDate === dateStr) match = true;
      
      if (match) {
        entries.push({
          timestamp: r[0] instanceof Date ? r[0].toISOString() : String(r[0] || ''),
          direction: String(r[4] || ''),
          type: String(r[5] || ''),
          recipient: String(r[6] || ''),
          content: String(r[7] || ''),
          sender: String(r[8] || ''),
          notes: String(r[9] || '')
        });
      }
    }
    
    entries.sort(function(a, b) { return String(b.timestamp).localeCompare(String(a.timestamp)); });
    return { status: 'ok', entries: entries, count: entries.length };
  } catch (e) {
    Logger.log('❌ [commLog_getForTrip] ' + e.message);
    return { status: 'error', message: e.message, entries: [] };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 📊 تحليلات الوكيل — إحصائيات مصغرة
// ═══════════════════════════════════════════════════════════════════
function agentPortal_getAnalytics(payload) {
  try {
    payload = payload || {};
    var sess = _validateSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED' };

    var role = String(sess.role || 'agent').toLowerCase();
    // الأدوار الإدارية ترى كل البيانات
    var isAdminLevel = ['admin', 'super_admin', 'supervisor', 'editor', 'coordinator'].indexOf(role) >= 0;

    // جلب بيانات المستخدم (company / mandoubFor)
    var companyName = '';
    var mandoubFor = [];
    var agentNames = (sess.agentNames || (sess.agentName ? [sess.agentName] : []))
      .map(function(a) { return String(a || '').toLowerCase().trim(); }).filter(Boolean);

    try {
      var user = _findUserByEmail_(sess.email);
      if (user) {
        var ucm = user.colMap;
        if (ucm['Company_Name'] !== undefined)
          companyName = String(user.data[ucm['Company_Name']] || '').trim().toLowerCase();
        if (ucm['Mandoub_For'] !== undefined)
          mandoubFor = String(user.data[ucm['Mandoub_For']] || '')
            .split(/[,،;]/).map(function(a) { return a.trim().toLowerCase(); }).filter(Boolean);
      }
    } catch(ue) { Logger.log('⚠️ analytics user: ' + ue.message); }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return { status: 'error', message: 'Main_Operations missing' };

    var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
    if (lastRow < 3) return { status: 'ok', todayTrips: 0, monthTrips: 0, acknowledged: 0, pending: 0, ackRate: 0, scope: isAdminLevel ? 'all' : role };

    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var cm = {};
    for (var i = 0; i < headers.length; i++) if (headers[i]) cm[String(headers[i]).trim()] = i;

    var data = sheet.getRange(3, 1, lastRow - 2, lastCol).getValues();
    var tz = Session.getScriptTimeZone();
    var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    var thirtyDaysAgo = Utilities.formatDate(new Date(Date.now() - 30 * 86400000), tz, 'yyyy-MM-dd');

    var normDate_ = function(d) {
      if (d instanceof Date) return Utilities.formatDate(d, tz, 'yyyy-MM-dd');
      var s = String(d || '').trim().replace(/\//g, '-');
      var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      return m ? (m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2)) : '';
    };

    var todayTrips = 0, monthTrips = 0;
    var monthKeys = [];

    for (var r = 0; r < data.length; r++) {
      var ds = normDate_(data[r][cm['Date']]);
      if (!ds) continue;

      // 🎯 فلترة الرؤية حسب الدور
      var owned = false;
      if (isAdminLevel) {
        owned = true;
      } else if (role === 'agent') {
        var ra = String(data[r][cm['Foreign_Agent']] || '').trim().toLowerCase();
        owned = agentNames.indexOf(ra) >= 0;
      } else if (role === 'mandoub') {
        var isAllM = mandoubFor.indexOf('all') >= 0 || mandoubFor.indexOf('*') >= 0;
        var ra2 = String(data[r][cm['Foreign_Agent']] || '').trim().toLowerCase();
        owned = isAllM || mandoubFor.indexOf(ra2) >= 0;
      } else if (role === 'transport_company') {
        var tc = String(data[r][cm['Transport_Company']] || '').trim().toLowerCase();
        var mtc = cm['Main_Transport_Company'] !== undefined
          ? String(data[r][cm['Main_Transport_Company']] || '').trim().toLowerCase() : '';
        owned = !!companyName && (tc === companyName || mtc === companyName);
      } else if (role === 'umrah_company') {
        var uc = String(data[r][cm['Umrah_Company']] || '').trim().toLowerCase();
        owned = !!companyName && uc === companyName;
      } else {
        // viewer وبقية الأدوار: لا يرون شيئًا
        owned = false;
      }

      if (!owned) continue;

      if (ds === today) todayTrips++;
      if (ds >= thirtyDaysAgo && ds <= today) {
        monthTrips++;
        var mk = String(data[r][cm['Movement_Key']] || '').trim();
        if (mk) monthKeys.push(mk);
      }
    }

    // حساب المُستلم من Communication_Log (فقط من رحلات المستخدم)
    var acknowledged = 0;
    try {
      var logSheet = ss.getSheetByName('Communication_Log');
      if (logSheet && logSheet.getLastRow() > 1) {
        var logData = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, 10).getValues();
        var ackSet = {};
        for (var k = 0; k < logData.length; k++) {
          var lType = String(logData[k][5] || '').trim().toLowerCase();
          if (lType !== 'acknowledged') continue;
          var lMk = String(logData[k][1] || '').trim();
          if (lMk) ackSet[lMk] = true;
        }
        monthKeys.forEach(function(mk) { if (ackSet[mk]) acknowledged++; });
      }
    } catch(e) { Logger.log('[analytics ack] ' + e.message); }

    var pending = monthTrips - acknowledged;
    var ackRate = monthTrips > 0 ? Math.round((acknowledged / monthTrips) * 100) : 0;

    return {
      status: 'ok',
      todayTrips: todayTrips,
      monthTrips: monthTrips,
      acknowledged: acknowledged,
      pending: pending,
      ackRate: ackRate,
      scope: isAdminLevel ? 'all' : role
    };
  } catch(e) {
    Logger.log('❌ [agentPortal_getAnalytics] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
/**
 * 🔄 يجلب البروفايل الحالي من Users مباشرة
 * (يشمل nameEn — يتجاوز الجلسات القديمة التي لا تحتوي عليه)
 */
function agentAuth_getCurrentProfile(payload) {
  try {
    payload = payload || {};
    var sess = _validateSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED' };
    var user = _findUserByEmail_(sess.email);
    if (!user) return { status: 'error', code: 'NO_USER' };
    var cm = user.colMap;
    return {
      status: 'ok',
      profile: {
        email: sess.email,
        name: cm['Name'] !== undefined ? String(user.data[cm['Name']] || '').trim() : '',
        nameEn: cm['Name_EN'] !== undefined ? String(user.data[cm['Name_EN']] || '').trim() : '',
        companyName: cm['Company_Name'] !== undefined ? String(user.data[cm['Company_Name']] || '').trim() : '',
        role: String(sess.role || 'agent').toLowerCase(),
        agentName: sess.agentName || '',
        agentNames: sess.agentNames || []
      }
    };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}
/**
 * 🔄 يجلب البروفايل الحالي من Users مباشرة
 * (يشمل nameEn — يتجاوز الجلسات القديمة التي لا تحتوي عليه)
 */
function agentAuth_getCurrentProfile(payload) {
  try {
    payload = payload || {};
    var sess = _validateSession_(payload.sessionToken);
    if (!sess) return { status: 'error', code: 'EXPIRED' };
    var user = _findUserByEmail_(sess.email);
    if (!user) return { status: 'error', code: 'NO_USER' };
    var cm = user.colMap;
    return {
      status: 'ok',
      profile: {
        email: sess.email,
        name: cm['Name'] !== undefined ? String(user.data[cm['Name']] || '').trim() : '',
        nameEn: cm['Name_EN'] !== undefined ? String(user.data[cm['Name_EN']] || '').trim() : '',
        companyName: cm['Company_Name'] !== undefined ? String(user.data[cm['Company_Name']] || '').trim() : '',
        role: String(sess.role || 'agent').toLowerCase(),
        agentName: sess.agentName || '',
        agentNames: sess.agentNames || []
      }
    };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}
function __addTripFieldsToActivity() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('User_Activity_Log');
  if (!sheet) { Logger.log('❌ ورقة User_Activity_Log غير موجودة'); return; }
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var needed = ['Operation_Number', 'Trip_Date', 'Movement_Type', 'Route'];
  var added = 0;
  needed.forEach(function(colName) {
    if (headers.indexOf(colName) === -1) {
      var nextCol = sheet.getLastColumn() + 1;
      sheet.getRange(1, nextCol).setValue(colName)
        .setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF');
      sheet.setColumnWidth(nextCol, 130);
      added++;
      Logger.log('✅ أضفت عمود: ' + colName);
    }
  });
  Logger.log('📊 إجمالي الأعمدة المضافة: ' + added);
  try { SpreadsheetApp.getUi().alert('✅ تم إضافة ' + added + ' أعمدة جديدة'); } catch(e) {}
}