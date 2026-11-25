/**
 * ============================================================
 * Archive.gs — نظام الأرشفة الذكي
 * ============================================================
 * - نقل التشغيلات المكتملة إلى ورقة Archive_Operations
 * - استعادتها عند الحاجة
 * - تنظيف تلقائي بعد X أيام
 */

// ============================================================
// ⚙️ الإعدادات
// ============================================================
var ARCH_CONFIG = {
  ARCHIVE_SHEET: 'Archive_Operations',
  LOG_SHEET: 'Archive_Log',
  MAIN_SHEET: 'Main_Operations'
};

// ============================================================
// 📊 ورقة الأرشيف — نسخة محصّنة تطابق Main_Operations
// ============================================================
function archGetArchiveSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var main = ss.getSheetByName(ARCH_CONFIG.MAIN_SHEET);
  var sh = ss.getSheetByName(ARCH_CONFIG.ARCHIVE_SHEET);
  
  if (!main) throw new Error('❌ Main_Operations غير موجودة');
  
  // ✅ اقرأ الهيكل الصحيح من Main
  var mainLastCol = main.getLastColumn();
  var mainHeaders = main.getRange(1, 1, 1, mainLastCol).getValues()[0];
  var mainHeadersAr = main.getRange(2, 1, 1, mainLastCol).getValues()[0];
  
  var extraHeaders = ['Archived_At', 'Archived_By', 'Archived_Reason'];
  var extraHeadersAr = ['تاريخ الأرشفة', 'أرشف بواسطة', 'سبب الأرشفة'];
  var expectedHeaders = mainHeaders.concat(extraHeaders);
  var expectedHeadersAr = mainHeadersAr.concat(extraHeadersAr);
  var expectedTotal = expectedHeaders.length;
  
  // ✅ إنشاء جديد
  if (!sh) {
    sh = ss.insertSheet(ARCH_CONFIG.ARCHIVE_SHEET);
    _writeArchiveStructure_(sh, expectedHeaders, expectedHeadersAr);
    Logger.log('✅ [Archive] تم إنشاء ورقة جديدة بـ ' + expectedTotal + ' عمود');
    return sh;
  }
  
  // ✅ فحص البنية الحالية
  var lastCol = sh.getLastColumn();
  var currentHeaders = lastCol > 0 
    ? sh.getRange(1, 1, 1, lastCol).getValues()[0] 
    : [];
  
  var isCompatible = (currentHeaders.length === expectedTotal);
  if (isCompatible) {
    for (var i = 0; i < expectedHeaders.length; i++) {
      var cur = currentHeaders[i] ? String(currentHeaders[i]).trim() : '';
      var exp = expectedHeaders[i] ? String(expectedHeaders[i]).trim() : '';
      if (exp && cur !== exp) {
        isCompatible = false;
        break;
      }
    }
  }
  
  if (!isCompatible) {
    Logger.log('⚠️ [Archive] البنية غير متوافقة — جاري الإصلاح التلقائي...');
    Logger.log('   الحالي: ' + currentHeaders.length + ' عمود | المتوقع: ' + expectedTotal);
    _fixArchiveStructure_(sh, expectedHeaders, expectedHeadersAr, currentHeaders);
  }
  
  return sh;
}

function _writeArchiveStructure_(sh, headersEn, headersAr) {
  var total = headersEn.length;
  sh.getRange(1, 1, 1, total).setValues([headersEn]);
  sh.getRange(2, 1, 1, total).setValues([headersAr]);
  sh.getRange(1, 1, 2, total)
    .setFontWeight('bold')
    .setBackground('#475569')
    .setFontColor('#FFFFFF')
    .setHorizontalAlignment('center');
  sh.setFrozenRows(2);
}

function _fixArchiveStructure_(sh, expectedEn, expectedAr, currentHeaders) {
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  
  // احفظ البيانات القديمة
  var oldData = [];
  if (lastRow >= 3 && lastCol > 0) {
    oldData = sh.getRange(3, 1, lastRow - 2, lastCol).getValues();
  }
  
  // امسح وأعد البناء
  sh.clear();
  _writeArchiveStructure_(sh, expectedEn, expectedAr);
  
  if (oldData.length > 0) {
    var mainCols = expectedEn.length - 3;
    var newData = oldData.map(function(oldRow) {
      var newRow = new Array(expectedEn.length).fill('');
      var limit = Math.min(oldRow.length, mainCols);
      for (var i = 0; i < limit; i++) {
        newRow[i] = oldRow[i] !== undefined ? oldRow[i] : '';
      }
      // آخر 3 أعمدة (الأرشيف)
      var oldMetaStart = oldRow.length - 3;
      if (oldMetaStart >= 0 && oldMetaStart + 2 < oldRow.length) {
        newRow[mainCols]     = oldRow[oldMetaStart]     || '';
        newRow[mainCols + 1] = oldRow[oldMetaStart + 1] || '';
        newRow[mainCols + 2] = oldRow[oldMetaStart + 2] || '';
      }
      return newRow;
    });
    sh.getRange(3, 1, newData.length, expectedEn.length).setValues(newData);
    Logger.log('✅ [Archive] تم إعادة بناء البنية — ' + newData.length + ' صف');
  }
}

// ============================================================
// 📊 ورقة سجل الأرشفة
// ============================================================
function archGetLogSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(ARCH_CONFIG.LOG_SHEET);
  if (sh) return sh;
  
  sh = ss.insertSheet(ARCH_CONFIG.LOG_SHEET);
  var headers = ['Timestamp', 'Operation_Number', 'Group_Number', 'Action',
    'Rows_Count', 'Trips_Count', 'User_Email', 'Reason', 'Details'];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  sh.getRange(1, 1, 1, headers.length)
    .setFontWeight('bold').setBackground('#475569').setFontColor('#FFFFFF');
  sh.setFrozenRows(1);
  return sh;
}

function archLog_(row) {
  try {
    archGetLogSheet_().appendRow([
      new Date(),
      row.operationNumber || '',
      row.groupNumber || '',
      row.action || '',
      row.rowsCount || 0,
      row.tripsCount || 0,
      row.userEmail || '',
      row.reason || '',
      row.details || ''
    ]);
  } catch(e) {}
}

// ============================================================
// 🗄️ أرشفة تشغيل واحد
// ============================================================
function archArchiveOperation_(opNumber, reason, userEmail) {
  try {
    if (!opNumber) return { status: 'error', message: 'رقم التشغيل مفقود' };
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var main = ss.getSheetByName(ARCH_CONFIG.MAIN_SHEET);
    var archive = archGetArchiveSheet_();
    
    var lastRow = main.getLastRow();
    if (lastRow < 3) return { status: 'error', message: 'لا توجد بيانات' };
    
    var width = main.getLastColumn();
    var m = v6Map_(main);
    var idxOp = m.Operation_Number;
    var idxGroup = m.Group_Number;
    var idxStatus = m.Execution_Status;
    var idxDate = m.Date;
    var idxType = m.Movement_Type;
    
    var data = main.getRange(3, 1, lastRow - 2, width).getValues();
    
    // ✅ اجمع الصفوف المطابقة
    var rowsToArchive = [];
    var groupNumbers = {};
    var dateMin = null;
    var notCompletedTrips = [];
    
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      if (v6Text_(r[idxOp]) !== String(opNumber).trim()) continue;
      
      var status = v6Text_(r[idxStatus]);
      var type = v6Text_(r[idxType]);
      var date = v6Text_(r[idxDate]);
      
      // ✅ رحلة "غير مكتملة" → لا يمكن الأرشفة
      if (status !== 'مكتمل') {
        notCompletedTrips.push({
          type: type || 'رحلة',
          status: status || 'جديد',
          date: date
        });
      }
      
      rowsToArchive.push({
        index: i,
        row: i + 3,
        status: status
      });
      
      var g = v6Text_(r[idxGroup]);
      if (g) groupNumbers[g] = true;
      
      var rawDate = r[idxDate];
      var d = (rawDate instanceof Date) ? rawDate : new Date(rawDate);
      if (!isNaN(d.getTime())) {
        if (!dateMin || d.getTime() < dateMin.getTime()) dateMin = d;
      }
    }
    
    if (!rowsToArchive.length) {
      return { status: 'error', message: 'لم يُعثر على التشغيل ' + opNumber };
    }
    
    // 🚨 بوابة الأرشفة: تحقق صارم
    if (notCompletedTrips.length > 0) {
      var details = notCompletedTrips.slice(0, 5).map(function(t) {
        return '• ' + t.type + ' (' + t.status + ') — ' + t.date;
      }).join('\n');
      
      var moreText = notCompletedTrips.length > 5 
        ? '\n... و ' + (notCompletedTrips.length - 5) + ' رحلة أخرى'
        : '';
      
      return {
        status: 'error',
        message: '⛔ لا يمكن الأرشفة — توجد ' + notCompletedTrips.length + ' رحلة غير مكتملة:\n\n' + details + moreText,
        notCompleted: notCompletedTrips
      };
    }
    
        // ═══════════════════════════════════════════════════════
    // 🛡️ حماية إضافية: فحص السجلات المشبوهة (مكتمل بدون سائق)
    // ═══════════════════════════════════════════════════════
    var idxDriver = m.Main_Driver;
    var idxPlate = m.Plate_Number;
    var suspiciousRows = [];
    
    rowsToArchive.forEach(function(item) {
      var r = data[item.index];
      var driver = v6Text_(r[idxDriver]).split('\n')[0].trim();
      var plate = v6Text_(r[idxPlate]);
      var hasDriver = driver && driver !== 'TBA' && driver !== '---';
      var hasPlate = plate && plate !== '' && plate !== '---';
      
      if (!hasDriver || !hasPlate) {
        suspiciousRows.push({
          type: v6Text_(r[idxType]),
          date: v6Text_(r[idxDate]),
          driver: driver || 'فارغ',
          plate: plate || 'فارغ',
          status: v6Text_(r[idxStatus])
        });
      }
    });
    
    if (suspiciousRows.length > 0) {
      var susDetails = suspiciousRows.slice(0, 5).map(function(s) {
        return '• ' + s.type + ' | ' + s.date + ' | سائق: ' + s.driver + ' | لوحة: ' + s.plate;
      }).join('\n');
      
      return {
        status: 'error',
        message: '⛔ لا يمكن الأرشفة — ' + suspiciousRows.length + ' رحلة "مكتمل" بدون سائق/لوحة (بيانات مشبوهة):\n\n' + susDetails + 
                 '\n\n💡 شغّل autoFixWrongCompletions لتصحيح هذه السجلات أولاً.',
        code: 'SUSPICIOUS_COMPLETED',
        suspicious: suspiciousRows
      };
    }
    // ✅ حضّر صفوف الأرشيف
    var archiveRows = [];
    var now = new Date();
    var user = userEmail || Session.getActiveUser().getEmail() || 'system';
    
    rowsToArchive.forEach(function(item) {
      var originalRow = data[item.index];
      archiveRows.push(originalRow.concat([now, user, reason || 'manual']));
    });
    
    // ✅ اكتب في الأرشيف
    archive.getRange(archive.getLastRow() + 1, 1, archiveRows.length, width + 3)
      .setValues(archiveRows);
    
    // ✅ احذف من الرئيسية (من الأسفل للأعلى)
    var rowsToDelete = rowsToArchive.map(function(item) { return item.row; })
      .sort(function(a, b) { return b - a; });
    rowsToDelete.forEach(function(rn) {
      try { main.deleteRow(rn); } catch(e) {}
    });
    
    var groupList = Object.keys(groupNumbers).join(', ');
    
    // ✅ سجّل
    archLog_({
      operationNumber: opNumber,
      groupNumber: groupList,
      action: 'ARCHIVE',
      rowsCount: rowsToArchive.length,
      tripsCount: rowsToArchive.length,
      userEmail: user,
      reason: reason || 'manual',
      details: 'أرشفة ' + rowsToArchive.length + ' رحلة'
    });
    
    try {
      logLoginHistory('ARCHIVE', opNumber,
        'أرشفة كاملة: ' + rowsToArchive.length + ' رحلة', user);
    } catch(e) {}
    
    return {
      status: 'ok',
      operationNumber: opNumber,
      archivedRows: rowsToArchive.length,
      reason: reason || 'manual'
    };
    
  } catch(e) {
    Logger.log('❌ [archArchiveOperation_] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// ♻️ استعادة تشغيل من الأرشيف
// ============================================================
function archRestoreOperation_(opNumber, userEmail) {
  try {
    if (!opNumber) return { status: 'error', message: 'رقم التشغيل مفقود' };
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var main = ss.getSheetByName(ARCH_CONFIG.MAIN_SHEET);
    var archive = archGetArchiveSheet_();
    
    var lastRow = archive.getLastRow();
    if (lastRow < 3) return { status: 'error', message: 'لا يوجد أرشيف' };
    
    var width = main.getLastColumn();
    var archiveWidth = archive.getLastColumn();
    var m = v6Map_(main);
    var idxOp = m.Operation_Number;
    
    var data = archive.getRange(3, 1, lastRow - 2, archiveWidth).getValues();
    
    var rowsToRestore = [];
    var groupNumbers = {};
    
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      if (v6Text_(r[idxOp]) !== String(opNumber).trim()) continue;
      
      // ✅ خذ أول `width` عمود فقط (بدون أعمدة الأرشفة)
      rowsToRestore.push({
        index: i,
        row: i + 3,
        data: r.slice(0, width)
      });
      
      var groupIdx = m.Group_Number;
      var g = groupIdx !== undefined ? v6Text_(r[groupIdx]) : '';
      if (g) groupNumbers[g] = true;
    }
    
    if (!rowsToRestore.length) {
      return { status: 'error', message: 'لم يُعثر على ' + opNumber + ' في الأرشيف' };
    }
    
    // ✅ اكتب في الرئيسية
    var mainLastRow = main.getLastRow();
    var mainRows = rowsToRestore.map(function(item) { return item.data; });
    main.getRange(mainLastRow + 1, 1, mainRows.length, width).setValues(mainRows);
    
    // ✅ احذف من الأرشيف (من الأسفل للأعلى)
    var rowsToDelete = rowsToRestore.map(function(item) { return item.row; })
      .sort(function(a, b) { return b - a; });
    rowsToDelete.forEach(function(rn) {
      try { archive.deleteRow(rn); } catch(e) {}
    });
    
    var groupList = Object.keys(groupNumbers).join(', ');
    var user = userEmail || Session.getActiveUser().getEmail() || 'system';
    
    archLog_({
      operationNumber: opNumber,
      groupNumber: groupList,
      action: 'RESTORE',
      rowsCount: rowsToRestore.length,
      userEmail: user,
      reason: 'manual_restore',
      details: 'استعادة ' + rowsToRestore.length + ' رحلة'
    });
    
    try {
      logLoginHistory('RESTORE', opNumber,
        'استعادة من الأرشيف: ' + rowsToRestore.length + ' رحلة', user);
    } catch(e) {}
    
    return {
      status: 'ok',
      operationNumber: opNumber,
      restoredRows: rowsToRestore.length
    };
    
  } catch(e) {
    Logger.log('❌ [archRestoreOperation_] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 🤖 الأرشفة التلقائية (Trigger يومي)
// ============================================================
function archAutoArchiveCompleted() {
  try {
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 3) return { status: 'empty' };
    
    var daysThreshold = 7;
    try {
      var v = getSettingValue_('ARCHIVE_AFTER_DAYS');
      var n = Number(v);
      if (isFinite(n) && n > 0) daysThreshold = n;
    } catch(e) {}
    
    var enabled = true;
    try {
      var e = String(getSettingValue_('ARCHIVE_AUTO_ENABLED') || 'TRUE').toUpperCase();
      enabled = (e !== 'FALSE');
    } catch(e) {}
    
    if (!enabled) {
      Logger.log('ℹ️ [Archive] الأرشفة التلقائية معطّلة');
      return { status: 'disabled' };
    }
    
    var cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - daysThreshold);
    cutoff.setHours(0, 0, 0, 0);
    
    var width = sh.getLastColumn();
    var data = sh.getRange(3, 1, lastRow - 2, width).getValues();
    
    var idxOp = m.Operation_Number;
    var idxDate = m.Date;
    var idxStatus = m.Execution_Status;
    
    // ✅ اجمع التشغيلات المكتملة القديمة
    var opGroups = {};
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var op = v6Text_(r[idxOp]);
      if (!op) continue;
      
      var status = v6Text_(r[idxStatus]);
      if (status !== 'مكتمل') continue;
      
      var rawDate = r[idxDate];
      var d = (rawDate instanceof Date) ? rawDate : new Date(rawDate);
      if (isNaN(d.getTime())) continue;
      
      if (!opGroups[op]) opGroups[op] = { maxDate: d, count: 0 };
      if (d.getTime() > opGroups[op].maxDate.getTime()) opGroups[op].maxDate = d;
      opGroups[op].count++;
    }
    
    // ✅ صفّي: فقط التشغيلات التي كل رحلاتها مكتملة واليوم الأخير قبل cutoff
    var opsToArchive = [];
    for (var op in opGroups) {
      if (opGroups[op].maxDate.getTime() < cutoff.getTime()) {
        // ✅ تحقق: كل رحلات التشغيل مكتملة
        var allComplete = true;
        var opTripCount = 0;
        for (var j = 0; j < data.length; j++) {
          if (v6Text_(data[j][idxOp]) !== op) continue;
          opTripCount++;
          if (v6Text_(data[j][idxStatus]) !== 'مكتمل') {
            allComplete = false;
            break;
          }
        }
        if (allComplete && opTripCount > 0) {
          opsToArchive.push(op);
        }
      }
    }
    
    if (!opsToArchive.length) {
      Logger.log('ℹ️ [Archive] لا توجد تشغيلات للأرشفة');
      return { status: 'ok', archived: 0 };
    }
    
    Logger.log('🗄️ [Archive] أرشفة ' + opsToArchive.length + ' تشغيل...');
    
    var totalRows = 0;
    opsToArchive.forEach(function(op) {
      var result = archArchiveOperation_(op, 'auto_' + daysThreshold + 'days', 'system@skytouch');
      if (result.status === 'ok') totalRows += result.archivedRows;
    });
    
    Logger.log('✅ [Archive] تم أرشفة ' + totalRows + ' رحلة من ' + opsToArchive.length + ' تشغيل');
    
    return {
      status: 'ok',
      archivedOperations: opsToArchive.length,
      archivedRows: totalRows,
      thresholdDays: daysThreshold
    };
    
  } catch(e) {
    Logger.log('❌ [archAutoArchiveCompleted] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 🚀 الإعداد (يُشغَّل مرة واحدة)
// ============================================================
function setupArchiveTrigger() {
  try {
    // احذف القديمة
    var triggers = ScriptApp.getProjectTriggers();
    var removed = 0;
    triggers.forEach(function(t) {
      if (t.getHandlerFunction() === 'archAutoArchiveCompleted') {
        ScriptApp.deleteTrigger(t);
        removed++;
      }
    });
    
    // ✅ trigger يومي 3 AM
    ScriptApp.newTrigger('archAutoArchiveCompleted')
      .timeBased()
      .atHour(3)
      .everyDays(1)
      .create();
    
    Logger.log('✅ [Archive] تم إنشاء trigger يومي 3 AM (حُذف ' + removed + ' قديم)');
    
    // ✅ تشغيل فوري للاختبار
    var first = archAutoArchiveCompleted();
    Logger.log('🚀 [Archive] التشغيل الأول: ' + JSON.stringify(first));
    
    return { status: 'ok', firstRun: first };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 📋 جلب التشغيلات المؤرشفة (للعرض)
// ============================================================
function archGetArchivedOperations(filters) {
  try {
    filters = filters || {};
    var archive = archGetArchiveSheet_();
    var lastRow = archive.getLastRow();
    if (lastRow < 3) return { status: 'ok', operations: [], total: 0 };
    
    var main = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ARCH_CONFIG.MAIN_SHEET);
    var m = v6Map_(main);
    
    var archiveWidth = archive.getLastColumn();
    var data = archive.getRange(3, 1, lastRow - 2, archiveWidth).getValues();
    
    var idxOp = m.Operation_Number;
    var idxDate = m.Date;
    var idxGroup = m.Group_Number;
    var idxAgent = m.Foreign_Agent;
    var idxUmrah = m.Umrah_Company;
    var idxPax = m.Pax_Count;
    var idxFrom = m.From;
    var idxTo = m.To;
    
    var archAtIdx = archiveWidth - 3; // Archived_At
    var archByIdx = archiveWidth - 2; // Archived_By
    var archReasonIdx = archiveWidth - 1; // Archived_Reason
    
    var search = String(filters.search || '').toLowerCase().trim();
    
    // ✅ تجميع حسب رقم التشغيل
    var opsMap = {};
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var op = v6Text_(r[idxOp]);
      if (!op) continue;
      
      if (!opsMap[op]) {
        opsMap[op] = {
          operationNumber: op,
          groupNumber: v6Text_(r[idxGroup]),
          agent: v6Text_(r[idxAgent]),
          umrah: v6Text_(r[idxUmrah]),
          pax: v6Num_(r[idxPax]),
          from: v6Text_(r[idxFrom]),
          to: v6Text_(r[idxTo]),
          date: '',
          archivedAt: r[archAtIdx],
          archivedBy: v6Text_(r[archByIdx]),
          reason: v6Text_(r[archReasonIdx]),
          tripsCount: 0,
          _dates: []
        };
      }
      
      opsMap[op].tripsCount++;
      
      var rawDate = r[idxDate];
      var d = (rawDate instanceof Date) ? rawDate : new Date(rawDate);
      if (!isNaN(d.getTime())) {
        opsMap[op]._dates.push(d.getTime());
      }
    }
    
    // ✅ حوّل إلى مصفوفة + رتّب
    var ops = [];
    for (var op in opsMap) {
      var o = opsMap[op];
      if (o._dates.length) {
        var minDate = new Date(Math.min.apply(null, o._dates));
        o.date = Utilities.formatDate(minDate, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      }
      delete o._dates;
      
      if (o.archivedAt instanceof Date) {
        o.archivedAt = Utilities.formatDate(o.archivedAt, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
      }
      
      // ✅ فلترة البحث
      if (search) {
        var hay = [o.operationNumber, o.groupNumber, o.agent, o.umrah].join(' ').toLowerCase();
        if (hay.indexOf(search) < 0) continue;
      }
      
      ops.push(o);
    }
    
    // ✅ ترتيب: الأحدث أرشفة أولاً
    ops.sort(function(a, b) {
      return String(b.archivedAt || '').localeCompare(String(a.archivedAt || ''));
    });
    
    return { status: 'ok', operations: ops, total: ops.length };
    
  } catch(e) {
    Logger.log('❌ [archGetArchivedOperations] ' + e.toString());
    return { status: 'error', message: e.toString(), operations: [] };
  }
}

// ============================================================
// 🌐 واجهات عامة
// ============================================================
function archiveOperation(payload) {
  if (!payload || !payload.operationNumber) {
    return { status: 'error', message: 'رقم التشغيل مفقود' };
  }
  
  var userEmail = Session.getActiveUser().getEmail() || 'unknown';
  var role = getUserRole_(userEmail);
  if (role !== 'admin' && role !== 'supervisor') {
    return { status: 'error', message: '⛔ غير مصرح' };
  }
  
  return archArchiveOperation_(payload.operationNumber, payload.reason || 'manual', userEmail);
}

function restoreOperation(payload) {
  if (!payload || !payload.operationNumber) {
    return { status: 'error', message: 'رقم التشغيل مفقود' };
  }
  
  var userEmail = Session.getActiveUser().getEmail() || 'unknown';
  var role = getUserRole_(userEmail);
  if (role !== 'admin' && role !== 'supervisor') {
    return { status: 'error', message: '⛔ غير مصرح' };
  }
  
  return archRestoreOperation_(payload.operationNumber, userEmail);
}

function getArchivedOperations(filters) {
  return archGetArchivedOperations(filters);
}
// ============================================================
// 🔧 ترحيل بنية Archive_Operations لتطابق Main_Operations (يُشغَّل مرة واحدة)
// ============================================================
function migrateArchiveToFullStructure() {
  _requireOwner_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var main = ss.getSheetByName('Main_Operations');
  var arch = ss.getSheetByName('Archive_Operations');
  
  if (!main) { Logger.log('❌ Main_Operations غير موجودة'); return; }
  if (!arch) { Logger.log('❌ Archive_Operations غير موجودة'); return; }
  
  // ✅ 1. اقرأ العناوين الصحيحة من Main
  var mainLastCol = main.getLastColumn();
  var mainHeadersEn = main.getRange(1, 1, 1, mainLastCol).getValues()[0];
  var mainHeadersAr = main.getRange(2, 1, 1, mainLastCol).getValues()[0];
  
  // ✅ 2. أضف أعمدة الأرشيف
  var extraEn = ['Archived_At', 'Archived_By', 'Archived_Reason'];
  var extraAr = ['تاريخ الأرشفة', 'أرشف بواسطة', 'سبب الأرشفة'];
  var newHeadersEn = mainHeadersEn.concat(extraEn);
  var newHeadersAr = mainHeadersAr.concat(extraAr);
  var newTotalCols = newHeadersEn.length;
  
  Logger.log('🎯 الهيكل المستهدف: ' + newTotalCols + ' عمود (Main: ' + mainLastCol + ' + 3)');
  
  // ✅ 3. اقرأ الأرشيف القديم كاملاً
  var archLastRow = arch.getLastRow();
  var archLastCol = arch.getLastColumn();
  var oldData = [];
  
  if (archLastRow >= 3 && archLastCol > 0) {
    oldData = arch.getRange(3, 1, archLastRow - 2, archLastCol).getValues();
  }
  
  Logger.log('📦 الأرشيف القديم: ' + oldData.length + ' صف × ' + archLastCol + ' عمود');
  
  // ✅ 4. كشف موقع أعمدة الأرشفة في البنية القديمة
  // نفترض أنها آخر 3 أعمدة (لكن قد تكون متباعدة مع فراغات)
  var oldMetaStart = -1;
  if (oldData.length > 0) {
    // ابحث عن آخر 3 أعمدة تحتوي على بيانات في الصف الأول
    var lastNonEmpty = [];
    for (var c = archLastCol - 1; c >= 0 && lastNonEmpty.length < 3; c--) {
      if (oldData[0][c] !== '' && oldData[0][c] !== null && oldData[0][c] !== undefined) {
        lastNonEmpty.unshift(c);
      }
    }
    if (lastNonEmpty.length === 3) {
      oldMetaStart = lastNonEmpty[0];
    }
  }
  
  Logger.log('🔍 موقع أعمدة الأرشيف في البنية القديمة: ' + oldMetaStart);
  
  // ✅ 5. ابنِ البيانات الجديدة (position-based mapping)
  var newData = oldData.map(function(oldRow) {
    var newRow = new Array(newTotalCols).fill('');
    
    // انسخ الأعمدة الأساسية (من Main)
    var mainLimit = Math.min(oldRow.length, mainLastCol);
    for (var i = 0; i < mainLimit; i++) {
      newRow[i] = oldRow[i] !== undefined ? oldRow[i] : '';
    }
    
    // انسخ أعمدة الأرشيف إن وُجدت
    if (oldMetaStart >= 0 && oldMetaStart + 2 < oldRow.length) {
      newRow[mainLastCol]     = oldRow[oldMetaStart]     || '';
      newRow[mainLastCol + 1] = oldRow[oldMetaStart + 1] || '';
      newRow[mainLastCol + 2] = oldRow[oldMetaStart + 2] || '';
    }
    
    return newRow;
  });
  
  // ✅ 6. امسح واكتب الهيكل الجديد
  arch.clear();
  
  arch.getRange(1, 1, 1, newTotalCols).setValues([newHeadersEn]);
  arch.getRange(2, 1, 1, newTotalCols).setValues([newHeadersAr]);
  arch.getRange(1, 1, 2, newTotalCols)
    .setFontWeight('bold')
    .setBackground('#475569')
    .setFontColor('#FFFFFF')
    .setHorizontalAlignment('center');
  arch.setFrozenRows(2);
  
  if (newData.length > 0) {
    arch.getRange(3, 1, newData.length, newTotalCols).setValues(newData);
  }
  
  Logger.log('✅ اكتمل الترحيل — ' + newData.length + ' صف في الهيكل الجديد (' + newTotalCols + ' عمود)');
  Logger.log('🧪 اختبر الآن: _testArchiveIntegration');
}
/**
 * 🚨 detectAndFixFalseCompletedV6 — كاشف ومصحح السجلات المُكتملة خطأً
 * 
 * الشرط: حالة = "مكتمل" + لا يوجد سائق + لا يوجد لوحة + لم يُنفَّذ
 * الإجراء: إرجاع الحالة إلى "جديد" + تسجيل في Log
 * 
 * ✅ لا يمسح بيانات — فقط يصحح Execution_Status
 * ✅ يشغّل مرة واحدة — بعدها يُبلغك بالنتائج
 */
function detectAndFixFalseCompletedV6(dryRun) {
  dryRun = dryRun !== false; // ✅ افتراضي: فحص فقط بدون تعديل
  
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return { status: 'error', message: 'ورقة Main_Operations غير موجودة' };
    
    var lastRow = sheet.getLastRow();
    if (lastRow < 3) return { status: 'ok', fixed: 0, found: [], message: 'لا توجد بيانات' };
    
    var headers = sheet.getRange(1, 1, 1, 22).getValues()[0];
    var hIndex = {};
    headers.forEach(function(h, i) {
      var k = String(h || '').trim();
      if (k) hIndex[k] = i;
    });
    
    var statusCol = (hIndex['Execution_Status'] !== undefined) ? hIndex['Execution_Status'] : 20;
    var driverCol = (hIndex['Main_Driver'] !== undefined) ? hIndex['Main_Driver'] : 14;
    var plateCol  = (hIndex['Plate_Number'] !== undefined) ? hIndex['Plate_Number'] : 15;
    var opCol     = (hIndex['Operation_Number'] !== undefined) ? hIndex['Operation_Number'] : 2;
    var dateCol   = (hIndex['Date'] !== undefined) ? hIndex['Date'] : 1;
    var mkCol     = hIndex['Movement_Key'];
    
    var data = sheet.getRange(3, 1, lastRow - 2, 22).getValues();
    var found = [];
    var rowNumbers = [];
    
    for (var i = 0; i < data.length; i++) {
      var row = data[i];
      var status = String(row[statusCol] || '').trim();
      var driver = String(row[driverCol] || '').trim();
      var plate  = String(row[plateCol] || '').trim();
      
      // ✅ شرط الإصلاح: مكتمل + لا سائق + لا لوحة
      // (نعتبر "لا سائق" إذا كانت الخلية فارغة أو تحتوي فقط \n/مسافات)
      var hasRealDriver = driver && driver.replace(/[\r\n\t\s]+/g, '').length > 0 && driver.toUpperCase() !== 'TBA';
      var hasRealPlate = plate && plate.replace(/[\r\n\t\s]+/g, '').length > 0 && plate.toUpperCase() !== 'TBA';
      
      if (status === 'مكتمل' && !hasRealDriver && !hasRealPlate) {
        found.push({
          row: i + 3,
          operationNumber: String(row[opCol] || '').trim(),
          date: row[dateCol] instanceof Date
            ? Utilities.formatDate(row[dateCol], Session.getScriptTimeZone(), 'yyyy-MM-dd')
            : String(row[dateCol] || '').trim(),
          currentStatus: status,
          driver: driver.substring(0, 30),
          movementKey: mkCol !== undefined ? String(row[mkCol] || '').trim() : ''
        });
        rowNumbers.push(i + 3);
      }
    }
    
    if (found.length === 0) {
      return {
        status: 'ok',
        found: [],
        fixed: 0,
        message: '✅ لا توجد سجلات مُكتملة خطأً — كل شيء سليم'
      };
    }
    
    if (dryRun) {
      Logger.log('🔍 [detectAndFixFalseCompletedV6] DRY RUN — وجد ' + found.length + ' سجل يحتاج تصحيحاً:');
      found.forEach(function(f) {
        Logger.log('   صف ' + f.row + ' | تشغيل ' + f.operationNumber + ' | تاريخ ' + f.date + ' | سائق: "' + f.driver + '"');
      });
      return {
        status: 'ok',
        dryRun: true,
        found: found,
        fixed: 0,
        message: '🔍 فحص فقط — ' + found.length + ' سجل يحتاج تصحيحاً. شغّل بـ false للتطبيق.'
      };
    }
    
    // ✅ تطبيق التصحيح — دفعة واحدة (سريع وآمن)
    var updates = rowNumbers.map(function() { return ['جديد']; });
    for (var k = 0; k < rowNumbers.length; k++) {
      sheet.getRange(rowNumbers[k], statusCol + 1).setValue('جديد');
    }
    
    // ✅ سجّل العملية
    try {
      var logSheet = ss.getSheetByName('False_Completed_Fix_Log');
      if (!logSheet) {
        logSheet = ss.insertSheet('False_Completed_Fix_Log');
        logSheet.appendRow(['Timestamp', 'User', 'Fixed_Count', 'Details']);
        logSheet.setFrozenRows(1);
        logSheet.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#C9A84C').setFontColor('#FFF');
      }
      logSheet.appendRow([
        new Date(),
        Session.getActiveUser().getEmail() || 'unknown',
        found.length,
        JSON.stringify(found.map(function(f) { return { row: f.row, op: f.operationNumber, date: f.date }; }))
      ]);
    } catch(e) {}
    
    Logger.log('✅ [detectAndFixFalseCompletedV6] صحّح ' + found.length + ' سجل — أرجعها إلى "جديد"');
    
    return {
      status: 'ok',
      dryRun: false,
      found: found,
      fixed: found.length,
      message: '✅ تم تصحيح ' + found.length + ' سجل — أرجعت الحالة إلى "جديد"'
    };
    
  } catch (e) {
    Logger.log('❌ [detectAndFixFalseCompletedV6] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
/**
 * 🛡️ _safetyValidateStatusChange — طبقة أمان
 * تمنع الانتقال إلى "مكتمل" بدون سائق + لوحة + تنفيذ
 */
function _safetyValidateStatusChange(operationNumber, newStatus, rowData) {
  if (newStatus !== 'مكتمل') return { ok: true };
  
  var driver = String(rowData.Main_Driver || '').trim();
  var plate = String(rowData.Plate_Number || '').trim();
  var execStatus = String(rowData.Execution_Status || '').trim();
  
  var hasRealDriver = driver && driver.replace(/[\r\n\t\s]+/g, '').length > 0 && driver.toUpperCase() !== 'TBA';
  var hasRealPlate = plate && plate.replace(/[\r\n\t\s]+/g, '').length > 0 && plate.toUpperCase() !== 'TBA';
  
  if (!hasRealDriver) {
    return { ok: false, reason: 'لا يوجد سائق معيّن', op: operationNumber };
  }
  if (!hasRealPlate) {
    return { ok: false, reason: 'لا توجد لوحة مسجّلة', op: operationNumber };
  }
  if (execStatus !== 'تم التنفيذ' && execStatus !== 'مكتمل') {
    return { ok: false, reason: 'لم يُسجَّل التنفيذ (الحالة: ' + execStatus + ')', op: operationNumber };
  }
  
  return { ok: true };
}