/**
 * ============================================================
 * AutoStatus.gs — v2.0
 * محرّك ذكي لتحديث حالات الرحلات تلقائياً
 * ============================================================
 * 
 * المزايا:
 * ✅ دورة حياة كاملة: جديد → تعيين → تنفيذ → مكتمل
 * ✅ مدة متوقعة حسب نوع الحركة + المسار
 * ✅ "مكتمل" تلقائياً عند انتهاء رحلة المغادرة
 * ✅ تقرير يومي 11 مساءً
 * ✅ تسجيل كامل في Audit_Log
 */

// ============================================================
// 📖 الإعدادات
// ============================================================
function autoStatusGetConfig_() {
  function get(key, def) {
    try {
      var v = getSettingValue_(key);
      return (v === '' || v === undefined || v === null) ? def : v;
    } catch(e) { return def; }
  }
  
  return {
    enabled: String(get('AUTO_STATUS_ENABLED', 'TRUE')).toUpperCase() !== 'FALSE',
    confirmBeforeMin: Number(get('AUTO_STATUS_CONFIRM_BEFORE_MIN', 60)) || 60,
    completeAfterMin: Number(get('AUTO_STATUS_COMPLETE_AFTER_MIN', 30)) || 30,
    emailEnabled: String(get('AUTO_STATUS_EMAIL_ENABLED', 'TRUE')).toUpperCase() !== 'FALSE',
    emailRecipients: String(get('AUTO_STATUS_EMAIL_RECIPIENTS', '')).split(/[,\s]+/).filter(Boolean),
    dailyHour: Number(get('AUTO_STATUS_DAILY_HOUR', 23)) || 23
  };
}

// ============================================================
// ⏱️ مدة الرحلة حسب نوع الحركة + المسار
// ============================================================
function autoStatusGetTripDuration_(movementType, from, to) {
  var m = String(movementType || '');
  var f = String(from || '');
  var t = String(to || '');
  
  // ✅ قراءة المدة المخصصة من Lists إن وُجدت
  function getDuration(key, defaultMin) {
    try {
      var v = getSettingValue_(key);
      var n = Number(v);
      return (isFinite(n) && n > 0) ? n : defaultMin;
    } catch(e) { return defaultMin; }
  }
  
  // ✅ المزارات: 4 ساعات
  if (/مزارات|زيارات/i.test(m)) {
    return getDuration('DURATION_ZIYARAT_MIN', 240);
  }
  
  // ✅ وصول: من مطار إلى مدينة
  if (/وصول|استقبال/i.test(m)) {
    // جدة → مكة
    if (/جدة|jeddah/i.test(f) && /مكة|makkah/i.test(t)) {
      return getDuration('DURATION_ARRIVAL_JED_MAK_MIN', 270); // 4.5 س
    }
    // المدينة → المدينة
    if (/المدينة|madinah/i.test(f) && /المدينة|madinah/i.test(t)) {
      return getDuration('DURATION_ARRIVAL_MED_MAD_MIN', 180); // 3 س
    }
    // جدة → المدينة
    if (/جدة|jeddah/i.test(f) && /المدينة|madinah/i.test(t)) {
      return getDuration('DURATION_ARRIVAL_JED_MAD_MIN', 300); // 5 س
    }
    // الطائف → مكة
    if (/الطائف|taif/i.test(f) && /مكة|makkah/i.test(t)) {
      return getDuration('DURATION_ARRIVAL_TAIF_MAK_MIN', 150); // 2.5 س
    }
    return getDuration('DURATION_ARRIVAL_DEFAULT_MIN', 240);
  }
  
  // ✅ مغادرة: من مدينة إلى مطار
  if (/مغادرة/i.test(m)) {
    // مكة → جدة
    if (/مكة|makkah/i.test(f) && /جدة|jeddah/i.test(t)) {
      return getDuration('DURATION_DEPARTURE_MAK_JED_MIN', 300); // 5 س
    }
    // المدينة → المدينة
    if (/المدينة|madinah/i.test(f) && /المدينة|madinah/i.test(t)) {
      return getDuration('DURATION_DEPARTURE_MAD_MED_MIN', 120); // 2 س
    }
    // مكة → الطائف
    if (/مكة|makkah/i.test(f) && /الطائف|taif/i.test(t)) {
      return getDuration('DURATION_DEPARTURE_MAK_TAIF_MIN', 180); // 3 س
    }
    return getDuration('DURATION_DEPARTURE_DEFAULT_MIN', 240);
  }
  
  // ✅ بين المدن: 6 ساعات
  if (/بين المدن|تنقل/i.test(m)) {
    return getDuration('DURATION_INTERCITY_MIN', 360);
  }
  
  // ✅ افتراضي: 3 ساعات
  return getDuration('DURATION_DEFAULT_MIN', 180);
}

// ============================================================
// 📅 محلّل التاريخ + الوقت — ذكي ومرن
// ============================================================

/**
 * ✅ يحلّل التاريخ من أي نوع أو تنسيق
 * - Date object
 * - "2026-06-21" | "2026/06/21"
 * - "21/06/2026" | "21-06-2026" | "21.06.2026"
 */
function autoStatusParseDate_(dateVal) {
  if (!dateVal && dateVal !== 0) return null;
  
  // ✅ 1) Date object (الأكثر شيوعاً من Sheets)
  if (Object.prototype.toString.call(dateVal) === '[object Date]') {
    if (isNaN(dateVal.getTime())) return null;
    try {
      var tz = Session.getScriptTimeZone();
      var y = Number(Utilities.formatDate(dateVal, tz, 'yyyy'));
      var m = Number(Utilities.formatDate(dateVal, tz, 'MM')) - 1;
      var d = Number(Utilities.formatDate(dateVal, tz, 'dd'));
      if (y < 1950 || y > 2100) return null;
      return { year: y, month: m, day: d };
    } catch(e) { return null; }
  }
  
  // ✅ 2) String
  var s = String(dateVal).trim();
  if (!s) return null;
  
  // صيغة ISO: YYYY-MM-DD
  var m1 = s.match(/^(\d{4})[-\/\.](\d{1,2})[-\/\.](\d{1,2})/);
  if (m1) {
    var y1 = Number(m1[1]);
    if (y1 >= 1950 && y1 <= 2100) {
      return { year: y1, month: Number(m1[2]) - 1, day: Number(m1[3]) };
    }
  }
  
  // صيغة عربية: DD/MM/YYYY أو DD-MM-YYYY
  var m2 = s.match(/^(\d{1,2})[-\/\.](\d{1,2})[-\/\.](\d{4})/);
  if (m2) {
    var y2 = Number(m2[3]);
    if (y2 >= 1950 && y2 <= 2100) {
      return { year: y2, month: Number(m2[2]) - 1, day: Number(m2[1]) };
    }
  }
  
  // ✅ 3) محاولة أخيرة: Date.parse
  var d2 = new Date(s);
  if (!isNaN(d2.getTime())) {
    var y3 = d2.getFullYear();
    if (y3 >= 1950 && y3 <= 2100) {
      return { year: y3, month: d2.getMonth(), day: d2.getDate() };
    }
  }
  
  return null;
}

/**
 * ✅ يحلّل الوقت من أي نوع — دائماً HH:mm (24 ساعة)
 */
function autoStatusParseTime_(timeVal) {
  if (!timeVal && timeVal !== 0) return { hour: 0, minute: 0 };
  
  // ✅ 1) Date object (وقت في Sheets يظهر كـ 1899-12-30)
  if (Object.prototype.toString.call(timeVal) === '[object Date]') {
    if (isNaN(timeVal.getTime())) return { hour: 0, minute: 0 };
    try {
      var tz = Session.getScriptTimeZone();
      var h = Number(Utilities.formatDate(timeVal, tz, 'HH'));
      var mn = Number(Utilities.formatDate(timeVal, tz, 'mm'));
      return { hour: h % 24, minute: mn % 60 };
    } catch(e) { return { hour: 0, minute: 0 }; }
  }
  
  // ✅ 2) Number (نسبة من اليوم، مثل 0.5 = 12:00)
  if (typeof timeVal === 'number') {
    if (timeVal >= 0 && timeVal < 1) {
      var totalMin = Math.round(timeVal * 24 * 60);
      return { hour: Math.floor(totalMin / 60) % 24, minute: totalMin % 60 };
    }
    var d = new Date(timeVal);
    if (!isNaN(d.getTime())) {
      return { hour: d.getHours(), minute: d.getMinutes() };
    }
    return { hour: 0, minute: 0 };
  }
  
  // ✅ 3) String (HH:mm, HH:mm:ss, h:mm AM/PM)
  var s = String(timeVal).trim();
  if (!s) return { hour: 0, minute: 0 };
  
  var m = s.match(/(\d{1,2}):(\d{2})/);
  if (m) {
    var h = Number(m[1]);
    var mn = Number(m[2]);
    
    // تحويل AM/PM إن وُجد
    if (/pm/i.test(s) && h < 12) h += 12;
    if (/am/i.test(s) && h === 12) h = 0;
    
    return { hour: h % 24, minute: mn % 60 };
  }
  
  // ISO timestamp
  var d2 = new Date(s);
  if (!isNaN(d2.getTime())) {
    return { hour: d2.getHours(), minute: d2.getMinutes() };
  }
  
  return { hour: 0, minute: 0 };
}

/**
 * ✅ يدمج التاريخ + الوقت → Date object
 */
function autoStatusParseDateTime_(dateVal, timeVal) {
  try {
    var datePart = autoStatusParseDate_(dateVal);
    if (!datePart) return null;
    
    var timePart = autoStatusParseTime_(timeVal);
    
    var d = new Date(datePart.year, datePart.month, datePart.day, timePart.hour, timePart.minute, 0, 0);
    if (isNaN(d.getTime())) return null;
    return d;
  } catch(e) { return null; }
}

/**
 * ✅ يحوّل تاريخاً إلى نص yyyy-MM-dd (موحد للمقارنات)
 */
function autoStatusDateToYMD_(dateVal) {
  var p = autoStatusParseDate_(dateVal);
  if (!p) return '';
  return p.year + '-' + ('0'+(p.month+1)).slice(-2) + '-' + ('0'+p.day).slice(-2);
}

// ============================================================
// 🤖 محرّك الحالات — v4 (محمي بالكامل)
// ============================================================
function autoUpdateTripStatuses() {
  var startTime = Date.now();
  var result = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    changed: 0,
    stats: { 
      new: 0, assigned: 0, inProgress: 0, completed: 0,
      newlyComplete: 0, alreadyComplete: 0,
      unchanged: 0, skipped: 0,
      skippedNoOp: 0, skippedBadDate: 0,
      blockedFutureDate: 0, blockedNoDriver: 0
    },
    durationMs: 0
  };
  
  try {
    var config = autoStatusGetConfig_();
    if (!config.enabled) {
      result.status = 'disabled';
      autoStatusLogLastRun_(result);
      return result;
    }
    
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 3) {
      result.status = 'empty';
      autoStatusLogLastRun_(result);
      return result;
    }
    
    Logger.log('🚀 [AutoStatus] بدء — ' + (lastRow - 2) + ' صف');
    
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    var now = new Date();
    var nowMs = now.getTime();
    
    var idxOp = m.Operation_Number;
    var idxDate = m.Date;
    var idxTime = m.Vehicle_Arrival_Time;
    var idxDriver = m.Main_Driver;
    var idxPlate = m.Plate_Number;
    var idxStatus = m.Execution_Status;
    var idxType = m.Movement_Type;
    var idxFrom = m.From;
    var idxTo = m.To;
    
    if (idxStatus === undefined) {
      result.status = 'error';
      result.message = 'عمود Execution_Status غير موجود';
      autoStatusLogLastRun_(result);
      return result;
    }
    
    var newStatuses = data.map(function(r) { return v6Text_(r[idxStatus]) || 'جديد'; });
    
    // ═══════════════════════════════════════════════════════
    // 🎯 خريطة شاملة مع تحليلات لكل رحلة
    // ═══════════════════════════════════════════════════════
    var allTripsMap = {};
    for (var k = 0; k < data.length; k++) {
      var rk = data[k];
      var opk = v6Text_(rk[idxOp]);
      if (!opk) continue;
      
      var driverK = v6Text_(rk[idxDriver]).split('\n')[0].trim();
      var plateK = v6Text_(rk[idxPlate]);
      var hasDriverK = !!(driverK && driverK !== 'TBA' && driverK !== '---');
      var hasPlateK = !!(plateK && plateK !== '' && plateK !== '---');
      var tripDateK = autoStatusParseDateTime_(rk[idxDate], rk[idxTime]);
      
      if (!allTripsMap[opk]) allTripsMap[opk] = [];
      allTripsMap[opk].push({
        index: k,
        row: k + 3,
        status: newStatuses[k],
        type: v6Text_(rk[idxType]),
        dateRaw: rk[idxDate],
        timeRaw: rk[idxTime],
        tripDate: tripDateK,
        hasDriver: hasDriverK,
        hasPlate: hasPlateK,
        isAssigned: hasDriverK && hasPlateK
      });
    }
    
    Logger.log('🗺️ [AutoStatus] خريطة ' + Object.keys(allTripsMap).length + ' تشغيل');
    
    // ═══════════════════════════════════════════════════════
    // 🎯 المرحلة 1: تحديد الحالات الفردية
    // ═══════════════════════════════════════════════════════
    var changes = [];
    
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var op = v6Text_(r[idxOp]);
      if (!op) { result.stats.skippedNoOp++; result.stats.skipped++; continue; }
      
      var currentStatus = newStatuses[i];
      
      if (currentStatus === 'ملغي' || currentStatus === 'مؤجل' ||
          currentStatus === 'cancelled' || currentStatus === 'canceled') {
        result.stats.skipped++;
        continue;
      }
      
      if (currentStatus === 'مكتمل') {
        result.stats.alreadyComplete++;
        continue;
      }
      
      var tripDate = autoStatusParseDateTime_(r[idxDate], r[idxTime]);
      if (!tripDate) { result.stats.skippedBadDate++; result.stats.skipped++; continue; }
      
      var minutesToArrival = (tripDate.getTime() - nowMs) / 60000;
      var movementType = v6Text_(r[idxType]);
      var from = v6Text_(r[idxFrom]);
      var to = v6Text_(r[idxTo]);
      var durationMin = autoStatusGetTripDuration_(movementType, from, to);
      var minutesSinceStart = -minutesToArrival;
      
      var driver = v6Text_(r[idxDriver]).split('\n')[0].trim();
      var plate = v6Text_(r[idxPlate]);
      var hasDriver = driver && driver !== 'TBA' && driver !== '---';
      var hasPlate = plate && plate !== '' && plate !== '---';
      var isAssigned = hasDriver && hasPlate;
      
      var targetStatus = currentStatus;
      
      if (!isAssigned) {
        targetStatus = 'جديد';
      } else if (minutesToArrival > config.confirmBeforeMin) {
        targetStatus = 'تم التعيين';
      } else if (minutesSinceStart < durationMin) {
        targetStatus = 'قيد التنفيذ';
      } else {
        targetStatus = 'تم التنفيذ';
      }
      
      if (targetStatus !== currentStatus) {
        newStatuses[i] = targetStatus;
        changes.push({
          row: i + 3,
          op: op,
          from: currentStatus,
          to: targetStatus
        });
        
        if (targetStatus === 'جديد') result.stats.new++;
        else if (targetStatus === 'تم التعيين') result.stats.assigned++;
        else if (targetStatus === 'قيد التنفيذ') result.stats.inProgress++;
        else if (targetStatus === 'تم التنفيذ') result.stats.completed++;
      } else {
        result.stats.unchanged++;
      }
    }
    
    // ═══════════════════════════════════════════════════════
    // 🎯 المرحلة 2: كشف اكتمال الدورات — بحماية مشددة
    // ═══════════════════════════════════════════════════════
    Logger.log('🔍 [AutoStatus] فحص ' + Object.keys(allTripsMap).length + ' تشغيل');
    
    var completedCycles = 0;
    
    for (var op2 in allTripsMap) {
      var allTrips = allTripsMap[op2];
      
      // ═══ حالة 1: رحلة فردية ═══
      if (allTrips.length === 1) {
        var single = allTrips[0];
        var singleStatus = newStatuses[single.index];
        
        if (singleStatus !== 'تم التنفيذ') continue;
        
        // 🛡️ حماية 1: لا بد من سائق + لوحة
        if (!single.isAssigned) {
          result.stats.blockedNoDriver++;
          Logger.log('🚫 [' + op2 + '] فردية — بدون سائق/لوحة');
          continue;
        }
        
        // 🛡️ حماية 2: التاريخ يجب أن يكون في الماضي بـ 24 ساعة
        if (!single.tripDate) continue;
        var hoursAgoSingle = (nowMs - single.tripDate.getTime()) / 3600000;
        if (hoursAgoSingle < 24) {
          result.stats.blockedFutureDate++;
          Logger.log('🚫 [' + op2 + '] فردية — متبقي ' + Math.round(24 - hoursAgoSingle) + ' ساعة');
          continue;
        }
        
        newStatuses[single.index] = 'مكتمل';
        result.stats.newlyComplete++;
        
        var existingS = changes.findIndex(function(c) { return c.row === single.row; });
        if (existingS >= 0) changes[existingS].to = 'مكتمل';
        else changes.push({ row: single.row, op: op2, from: singleStatus, to: 'مكتمل' });
        
        Logger.log('✅ [Single] ' + op2 + ' → مكتمل');
        continue;
      }
      
      // ═══ حالة 2: دورة كاملة ═══
      var departureTrips = allTrips.filter(function(t) { return /مغادرة/i.test(t.type); });
      if (!departureTrips.length) continue;
      
      // 🛡️ حماية 1: كل رحلات الدورة يجب أن يكون لها سائق + لوحة
      var allAssigned = allTrips.every(function(t) { return t.isAssigned; });
      if (!allAssigned) {
        result.stats.blockedNoDriver++;
        Logger.log('🚫 [' + op2 + '] دورة — توجد رحلات بدون سائق/لوحة');
        continue;
      }
      
      // 🛡️ حماية 2: كل التواريخ يجب أن تكون في الماضي بـ 24 ساعة
      var allPast = true;
      var latestDateMs = 0;
      allTrips.forEach(function(t) {
        if (!t.tripDate) { allPast = false; return; }
        var hoursAgo = (nowMs - t.tripDate.getTime()) / 3600000;
        if (hoursAgo < 24) allPast = false;
        if (t.tripDate.getTime() > latestDateMs) latestDateMs = t.tripDate.getTime();
      });
      
      if (!allPast) {
        result.stats.blockedFutureDate++;
        Logger.log('🚫 [' + op2 + '] دورة — توجد تواريخ لم تمرّ عليها 24 ساعة');
        continue;
      }
      
      // 🛡️ حماية 3: المغادرة "تم التنفيذ" أو "مكتمل"
      var departureDone = true;
      departureTrips.forEach(function(t) {
        var s = newStatuses[t.index] || t.status;
        if (s !== 'تم التنفيذ' && s !== 'مكتمل') departureDone = false;
      });
      if (!departureDone) continue;
      
      // ✅ كل الشروط متحققة — حوّل
      var convertedInCycle = 0;
      
      allTrips.forEach(function(t) {
        var currentS = newStatuses[t.index] || t.status;
        if (currentS === 'مكتمل') return;
        if (currentS === 'ملغي' || currentS === 'مؤجل') return;
        if (currentS !== 'تم التنفيذ') return;
        
        newStatuses[t.index] = 'مكتمل';
        result.stats.newlyComplete++;
        convertedInCycle++;
        
        var existing = changes.findIndex(function(c) { return c.row === t.row; });
        if (existing >= 0) changes[existing].to = 'مكتمل';
        else changes.push({ row: t.row, op: op2, from: currentS, to: 'مكتمل' });
      });
      
      if (convertedInCycle > 0) {
        completedCycles++;
        Logger.log('✅ [Cycle] ' + op2 + ' → ' + convertedInCycle + ' رحلة');
      }
    }
    
    Logger.log('📊 [AutoStatus] اكتملت ' + completedCycles + ' دورة');
    Logger.log('🚫 محجوب: ' + result.stats.blockedNoDriver + ' بدون سائق، ' + 
               result.stats.blockedFutureDate + ' تاريخ مستقبلي');
    
    // ═══════════════════════════════════════════════════════
    // 🎯 المرحلة 3: كتابة جماعية
    // ═══════════════════════════════════════════════════════
    if (changes.length > 0) {
      Logger.log('✍️ [AutoStatus] كتابة ' + changes.length + ' تحديث...');
      sh.getRange(3, idxStatus + 1, newStatuses.length, 1).setValues(
        newStatuses.map(function(s) { return [s]; })
      );
      result.changed = changes.length;
      
      try {
        var details = changes.slice(0, 10).map(function(c) {
          return c.op + ': ' + c.from + ' → ' + c.to;
        }).join(' | ');
        logLoginHistory('AUTO_STATUS', '*', 
          'تحديث ' + changes.length + ' رحلة: ' + details, 'system@skytouch');
      } catch(e) {}
    }
    
    result.durationMs = Date.now() - startTime;
    Logger.log('⏱️ [AutoStatus] المدة: ' + (result.durationMs / 1000).toFixed(2) + 's');
    
    autoStatusLogLastRun_(result);
    return result;
    
  } catch (e) {
    Logger.log('❌ [autoUpdateTripStatuses] ' + e.toString());
    result.status = 'error';
    result.message = e.toString();
    result.durationMs = Date.now() - startTime;
    autoStatusLogLastRun_(result);
    return result;
  }
}

// ============================================================
// 📝 تسجيل آخر تشغيل (لعرضه في الواجهة)
// ============================================================
function autoStatusLogLastRun_(result) {
  try {
    var props = PropertiesService.getDocumentProperties();
    props.setProperties({
      'AUTO_STATUS_LAST_RUN': new Date().toISOString(),
      'AUTO_STATUS_LAST_RESULT': JSON.stringify({
        status: result.status,
        changed: result.changed || 0,
        stats: result.stats || {},
        message: result.message || ''
      })
    });
  } catch(e) {}
}

// ✅ دالة عامة للواجهة
function getAutoStatusLastRun() {
  try {
    var props = PropertiesService.getDocumentProperties();
    var lastRun = props.getProperty('AUTO_STATUS_LAST_RUN');
    var lastResult = props.getProperty('AUTO_STATUS_LAST_RESULT');
    
    if (!lastRun) return { status: 'ok', hasRun: false };
    
    return {
      status: 'ok',
      hasRun: true,
      lastRun: lastRun,
      result: lastResult ? JSON.parse(lastResult) : null,
      timeAgo: autoStatusTimeAgo_(lastRun)
    };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

function autoStatusTimeAgo_(isoStr) {
  try {
    var d = new Date(isoStr);
    var diff = (Date.now() - d.getTime()) / 60000; // بالدقائق
    if (diff < 1) return 'قبل لحظات';
    if (diff < 60) return 'قبل ' + Math.round(diff) + ' دقيقة';
    if (diff < 1440) return 'قبل ' + Math.round(diff / 60) + ' ساعة';
    return 'قبل ' + Math.round(diff / 1440) + ' يوم';
  } catch(e) { return ''; }
}

// ============================================================
// 🚀 الإعداد
// ============================================================
function setupAutoStatusTrigger() {
  try {
    var triggers = ScriptApp.getProjectTriggers();
    var removed = 0;
    triggers.forEach(function(t) {
      if (t.getHandlerFunction() === 'autoUpdateTripStatuses' ||
          t.getHandlerFunction() === 'sendDailyStatusSummary') {
        ScriptApp.deleteTrigger(t);
        removed++;
      }
    });
    
    ScriptApp.newTrigger('autoUpdateTripStatuses')
      .timeBased()
      .everyMinutes(15)
      .create();
    
    ScriptApp.newTrigger('sendDailyStatusSummary')
      .timeBased()
      .atHour(23)
      .everyDays(1)
      .create();
    
    Logger.log('✅ تم إنشاء 2 triggers (حُذف ' + removed + ' قديم)');
    
    var firstRun = autoUpdateTripStatuses();
    Logger.log('🚀 التشغيل الأول: ' + JSON.stringify(firstRun.stats));
    
    return {
      status: 'ok',
      message: 'تم الإعداد',
      removed: removed,
      firstRun: firstRun.stats
    };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

function removeAutoStatusTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  var count = 0;
  triggers.forEach(function(t) {
    if (t.getHandlerFunction() === 'autoUpdateTripStatuses' ||
        t.getHandlerFunction() === 'sendDailyStatusSummary') {
      ScriptApp.deleteTrigger(t);
      count++;
    }
  });
  Logger.log('🗑️ حُذف: ' + count);
}

// ============================================================
// 📊 إحصائيات الحالات (للواجهة)
// ============================================================
function getStatusSummary() {
  try {
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 3) return { status: 'ok', stats: {} };
    
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    var idxOp = m.Operation_Number;
    var idxDate = m.Date;
    var idxStatus = m.Execution_Status;
    
    var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    var stats = { 'جديد': 0, 'تم التعيين': 0, 'قيد التنفيذ': 0, 'تم التنفيذ': 0, 'مكتمل': 0, 'مؤجل': 0, 'ملغي': 0, 'other': 0 };
    var todayTrips = 0;
    var totalTrips = 0;
    
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var op = v6Text_(r[idxOp]);
      if (!op) continue;
      totalTrips++;
      
      var status = v6Text_(r[idxStatus]) || 'جديد';
      var dateStr = autoStatusDateToYMD_(r[idxDate]);
      if (dateStr === today) todayTrips++;
      
      if (stats[status] !== undefined) stats[status]++;
      else stats.other++;
    }
    
    return {
      status: 'ok',
      stats: stats,
      today: today,
      todayTrips: todayTrips,
      totalTrips: totalTrips
    };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 📧 التقرير اليومي
// ============================================================
function sendDailyStatusSummary() {
  try {
    var config = autoStatusGetConfig_();
    if (!config.emailEnabled || !config.emailRecipients.length) {
      return { status: 'disabled' };
    }
    
    var summary = getStatusSummary();
    var stats = summary.stats;
    
    var tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    var tomorrowStr = Utilities.formatDate(tomorrow, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    var tomorrowTrips = [];
    
    if (lastRow >= 3) {
      var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
      var idxOp = m.Operation_Number;
      var idxDate = m.Date;
      var idxTime = m.Vehicle_Arrival_Time;
      var idxStatus = m.Execution_Status;
      var idxDriver = m.Main_Driver;
      
      for (var i = 0; i < data.length; i++) {
        var r = data[i];
        var op = v6Text_(r[idxOp]);
        if (!op) continue;
        
        var dateStr = autoStatusDateToYMD_(r[idxDate]);
        
        if (dateStr === tomorrowStr) {
          var driver = v6Text_(r[idxDriver]).split('\n')[0].trim();
          tomorrowTrips.push({
            op: op,
            time: v6Text_(r[idxTime]),
            status: v6Text_(r[idxStatus]),
            hasDriver: !!(driver && driver !== 'TBA')
          });
        }
      }
    }
    
    var tomorrowNoDriver = tomorrowTrips.filter(function(t) { return !t.hasDriver; }).length;
    
    var subject = '📊 تقرير الحالات — ' + summary.today;
    var html = autoStatusBuildDailyEmail_(stats, summary, tomorrowTrips, tomorrowNoDriver);
    
    MailApp.sendEmail({
      to: config.emailRecipients.join(','),
      subject: subject,
      htmlBody: html,
      name: 'SkyTouch Auto-Status'
    });
    
    return { status: 'ok' };
  } catch(e) {
    Logger.log('❌ [sendDailyStatusSummary] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

function autoStatusBuildDailyEmail_(stats, summary, tomorrowTrips, tomorrowNoDriver) {
  var html = '<div dir="rtl" style="font-family:Tajawal,Arial,sans-serif;background:#f1f5f9;padding:20px;">';
  html += '<div style="max-width:720px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.08);">';
  
  html += '<div style="background:linear-gradient(135deg,#0A6E8A,#07526D);padding:24px 28px;color:#fff;">';
  html += '<h1 style="margin:0 0 6px;font-size:22px;font-weight:900;">📊 تقرير الحالات اليومي</h1>';
  html += '<p style="margin:0;opacity:0.85;font-size:13px;">' + summary.today + '</p>';
  html += '</div>';
  
  html += '<div style="padding:24px 28px;">';
  html += '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:24px;">';
  
  function card(icon, val, label, color) {
    return '<div style="background:#f8fafc;border-radius:12px;padding:16px;text-align:center;border:1px solid #e2e8f0;">' +
           '<div style="font-size:28px;font-weight:900;color:' + color + ';">' + val + '</div>' +
           '<div style="font-size:11px;color:#64748b;font-weight:800;margin-top:4px;">' + icon + ' ' + label + '</div>' +
           '</div>';
  }
  
  html += card('✅', stats['مكتمل'] || 0, 'مكتمل', '#10B981');
  html += card('🎯', stats['تم التنفيذ'] || 0, 'تم التنفيذ', '#0A6E8A');
  html += card('🚀', stats['قيد التنفيذ'] || 0, 'قيد التنفيذ', '#C9A84C');
  html += card('📌', stats['تم التعيين'] || 0, 'تم التعيين', '#8B5CF6');
  html += card('🆕', stats['جديد'] || 0, 'جديد', '#64748B');
  html += card('⏸️', stats['مؤجل'] || 0, 'مؤجل', '#F59E0B');
  html += card('❌', stats['ملغي'] || 0, 'ملغي', '#EF4444');
  html += card('📅', summary.todayTrips, 'رحلات اليوم', '#0A8BA8');
  html += card('📊', summary.totalTrips, 'الإجمالي', '#66788a');
  
  html += '</div>';
  
  if (tomorrowTrips.length > 0) {
    html += '<div style="background:linear-gradient(135deg,#FFF7ED,#FEF2F2);border:1px solid #FED7AA;border-radius:12px;padding:16px;margin-bottom:16px;">';
    html += '<div style="font-size:14px;font-weight:900;color:#C2410C;margin-bottom:8px;">⚠️ تحضيرات الغد</div>';
    html += '<div style="font-size:13px;color:#1e293b;">';
    html += '📅 رحلات الغد: <strong>' + tomorrowTrips.length + '</strong><br>';
    if (tomorrowNoDriver > 0) {
      html += '🔴 <strong style="color:#DC2626;">' + tomorrowNoDriver + '</strong> رحلة بدون سائق!<br>';
    } else {
      html += '✅ كل رحلات الغد مُعيَّنة<br>';
    }
    html += '</div></div>';
  }
  
  html += '<div style="text-align:center;padding-top:20px;border-top:1px solid #e2e8f0;">';
  html += '<a href="https://calendar.google.com" style="display:inline-block;background:linear-gradient(135deg,#0A6E8A,#0A8BA8);color:#fff;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:800;font-size:13px;">🗓️ فتح التقويم</a>';
  html += '<p style="margin:14px 0 0;font-size:11px;color:#94a3b8;">تقرير تلقائي — كل يوم الساعة 11 مساءً</p>';
  html += '</div></div></div></div>';
  
  return html;
}

// ============================================================
// 🧪 اختبارات
// ============================================================
function testAutoStatus() {
  var result = autoUpdateTripStatuses();
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function testDailyEmail() {
  return sendDailyStatusSummary();
}
// ============================================================
// 🎯 دوال مركز إدارة التحركات (Public API)
// ============================================================

function getMovementCenterTrips(filters) {
  try {
    filters = filters || {};
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 3) return { status: 'ok', trips: [], total: 0 };
    
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    var tz = Session.getScriptTimeZone();
    
    var fromMs = filters.dateFrom ? new Date(filters.dateFrom).setHours(0,0,0,0) : null;
    var toMs = filters.dateTo ? new Date(filters.dateTo).setHours(23,59,59,999) : null;
    var statusFilter = String(filters.status || '').trim();
    var search = String(filters.search || '').toLowerCase().trim();
    
    var idxOp = m.Operation_Number;
    var idxDate = m.Date;
    var idxTime = m.Vehicle_Arrival_Time;
    var idxType = m.Movement_Type;
    var idxFrom = m.From;
    var idxTo = m.To;
    var idxGroup = m.Group_Number;
    var idxDriver = m.Main_Driver;
    var idxPlate = m.Plate_Number;
    var idxStatus = m.Execution_Status;
    var idxKey = m.Movement_Key;
    
    var trips = [];
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var op = v6Text_(r[idxOp]);
      if (!op) continue;
      
      var dateParsed = autoStatusParseDate_(r[idxDate]);
      if (!dateParsed) continue;
      
      var dateStr = dateParsed.year + '-' + ('0'+(dateParsed.month+1)).slice(-2) + '-' + ('0'+dateParsed.day).slice(-2);
      var dateMs = new Date(dateParsed.year, dateParsed.month, dateParsed.day).getTime();
      
      if (fromMs !== null && dateMs < fromMs) continue;
      if (toMs !== null && dateMs > toMs) continue;
      
      var status = v6Text_(r[idxStatus]) || 'جديد';
      if (statusFilter && status !== statusFilter) continue;
      
      var trip = {
        Operation_Number: op,
        Movement_Key: idxKey !== undefined ? v6Text_(r[idxKey]) : '',
        Date: dateStr,
        Time: calFormatTime_(r[idxTime]),
        Movement_Type: v6Text_(r[idxType]),
        From: v6Text_(r[idxFrom]),
        To: v6Text_(r[idxTo]),
        Group_Number: v6Text_(r[idxGroup]),
        Main_Driver: v6Text_(r[idxDriver]),
        Plate_Number: v6Text_(r[idxPlate]),
        Execution_Status: status
      };
      
      if (search) {
        var hay = [trip.Operation_Number, trip.Group_Number, trip.Main_Driver, 
                   trip.From, trip.To, trip.Plate_Number].join(' ').toLowerCase();
        if (hay.indexOf(search) < 0) continue;
      }
      
      trips.push(trip);
    }
    
    // ✅ ترتيب: التاريخ + الوقت
    trips.sort(function(a, b) {
      var da = a.Date + ' ' + a.Time;
      var db = b.Date + ' ' + b.Time;
      return da.localeCompare(db);
    });
    
    return { status: 'ok', trips: trips, total: trips.length };
  } catch(e) {
    Logger.log('❌ [getMovementCenterTrips] ' + e.toString());
    return { status: 'error', message: e.toString(), trips: [] };
  }
}

function updateMovementStatus(payload) {
  try {
    if (!payload || !payload.operationNumber) {
      return { status: 'error', message: 'رقم التشغيل مفقود' };
    }
    
    var newStatus = String(payload.newStatus || '').trim();
    if (!newStatus) return { status: 'error', message: 'الحالة الجديدة مفقودة' };
    
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 3) return { status: 'error', message: 'لا توجد بيانات' };
    
    var idxOp = m.Operation_Number;
    var idxKey = m.Movement_Key;
    var idxDate = m.Date;
    var idxTime = m.Vehicle_Arrival_Time;
    var idxStatus = m.Execution_Status;
    var idxDriver = m.Main_Driver;
    var idxPlate = m.Plate_Number;
    
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    var targetDateYMD = String(payload.date || '').replace(/\//g, '-');
    var targetTime = String(payload.time || '').trim();
    var targetKey = String(payload.movementKey || '').trim();
    
    var foundRow = -1;
    var foundRowData = null;
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var op = v6Text_(r[idxOp]);
      if (op !== String(payload.operationNumber).trim()) continue;
      
      if (targetKey && idxKey !== undefined) {
        var key = v6Text_(r[idxKey]);
        if (key === targetKey) { foundRow = i + 3; foundRowData = r; break; }
      }
      
      var rowDateYMD = autoStatusDateToYMD_(r[idxDate]);
      if (rowDateYMD === targetDateYMD) {
        var rowTime = calFormatTime_(r[idxTime]);
        if (!targetTime || rowTime === targetTime) {
          foundRow = i + 3;
          foundRowData = r;
          break;
        }
      }
    }
    
    if (foundRow === -1 || !foundRowData) {
      return { status: 'error', message: 'لم يتم العثور على الرحلة' };
    }
    
    // ═══════════════════════════════════════════════════════
    // 🛡️ الحماية الصارمة — منع "مكتمل" بدون شروط
    // ═══════════════════════════════════════════════════════
    if (newStatus === 'مكتمل') {
      var driver = v6Text_(foundRowData[idxDriver]).split('\n')[0].trim();
      var plate = v6Text_(foundRowData[idxPlate]);
      var hasDriver = driver && driver !== 'TBA' && driver !== '---';
      var hasPlate = plate && plate !== '' && plate !== '---';
      
      if (!hasDriver || !hasPlate) {
        var missing = [];
        if (!hasDriver) missing.push('السائق');
        if (!hasPlate) missing.push('اللوحة');
        return {
          status: 'error',
          message: '⛔ لا يمكن تعيين "مكتمل" — ' + missing.join(' و ') + ' مفقودان',
          code: 'MISSING_DRIVER_OR_PLATE',
          details: { driver: driver || 'فارغ', plate: plate || 'فارغ' }
        };
      }
      
      // فحص الحالة السابقة (يجب أن تكون "تم التنفيذ")
      var prevStatus = v6Text_(foundRowData[idxStatus]);
      if (prevStatus !== 'تم التنفيذ' && prevStatus !== 'مكتمل') {
        return {
          status: 'error',
          message: '⛔ لا يمكن تعيين "مكتمل" مباشرة من "' + (prevStatus || 'جديد') + '" — يجب أن تكون "تم التنفيذ" أولاً',
          code: 'INVALID_TRANSITION',
          currentStatus: prevStatus
        };
      }
      
      // فحص التاريخ (يجب أن يكون ماضياً بـ 24 ساعة على الأقل)
      var tripDate = autoStatusParseDateTime_(foundRowData[idxDate], foundRowData[idxTime]);
      if (!tripDate) {
        return {
          status: 'error',
          message: '⛔ لا يمكن تعيين "مكتمل" — تاريخ الرحلة غير صالح',
          code: 'INVALID_DATE'
        };
      }
      
      var hoursAgo = (Date.now() - tripDate.getTime()) / 3600000;
      if (hoursAgo < 24) {
        return {
          status: 'error',
          message: '⛔ لا يمكن تعيين "مكتمل" — مرّت ' + Math.round(Math.max(0, hoursAgo)) + ' ساعة فقط (الحد الأدنى 24)',
          code: 'TOO_SOON',
          hoursAgo: Math.round(hoursAgo)
        };
      }
      
      // فحص الدورة كاملة — يجب أن تكون كل الرحلات "تم التنفيذ" أو "مكتمل"
      var opNum = String(payload.operationNumber).trim();
      var otherTrips = [];
      for (var j = 0; j < data.length; j++) {
        if (v6Text_(data[j][idxOp]) !== opNum) continue;
        var s = v6Text_(data[j][idxStatus]);
        if (s !== 'تم التنفيذ' && s !== 'مكتمل' && s !== 'ملغي' && s !== 'مؤجل') {
          otherTrips.push({
            type: v6Text_(data[j][m.Movement_Type]),
            status: s || 'جديد',
            date: v6Text_(data[j][idxDate])
          });
        }
      }
      
      if (otherTrips.length > 0) {
        return {
          status: 'error',
          message: '⛔ لا يمكن تعيين "مكتمل" — توجد ' + otherTrips.length + ' رحلة أخرى في الدورة لم تُنفَّذ بعد',
          code: 'CYCLE_NOT_READY',
          pendingTrips: otherTrips.slice(0, 5)
        };
      }
    }
    
    // ✅ التحقق من الانتقالات المشروعة
    var currentStatus = v6Text_(foundRowData[idxStatus]);
    var validTransitions = {
      'جديد': ['تم التعيين', 'ملغي', 'مؤجل'],
      'تم التعيين': ['جديد', 'قيد التنفيذ', 'ملغي', 'مؤجل'],
      'قيد التنفيذ': ['تم التنفيذ', 'ملغي', 'مؤجل'],
      'تم التنفيذ': ['مكتمل', 'قيد التنفيذ', 'ملغي'],
      'مكتمل': [],
      'مؤجل': ['جديد', 'تم التعيين', 'ملغي'],
      'ملغي': ['جديد', 'تم التعيين']
    };
    
    var allowed = validTransitions[currentStatus] || [];
    if (allowed.indexOf(newStatus) < 0) {
      return {
        status: 'error',
        message: '⛔ انتقال غير مسموح: "' + currentStatus + '" ← "' + newStatus + '"',
        code: 'INVALID_TRANSITION_MAP',
        allowed: allowed
      };
    }
    
    // ═══════════════════════════════════════════════════════
    // ✅ تطبيق التغيير
    // ═══════════════════════════════════════════════════════
    sh.getRange(foundRow, idxStatus + 1).setValue(newStatus);
    
    try {
      logLoginHistory('STATUS_UPDATE', payload.operationNumber,
        'تغيير حالة: ' + currentStatus + ' → ' + newStatus,
        Session.getActiveUser().getEmail() || 'unknown');
    } catch(e) {}
    
    return {
      status: 'ok',
      row: foundRow,
      oldStatus: currentStatus,
      newStatus: newStatus
    };
  } catch(e) {
    Logger.log('❌ [updateMovementStatus] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 🔬 تشخيص — يفصّل سبب تخطي كل صف
// ============================================================
function autoStatusDiagnostics() {
  var sh = v6Sheet_();
  var m = v6Map_(sh);
  var lastRow = sh.getLastRow();
  if (lastRow < 3) return { status: 'empty' };
  
  var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
  
  var stats = {
    totalRows: data.length,
    skipNoOp: 0,
    skipBadDate: 0,
    skipManualComplete: 0,
    skipManualDelayed: 0,
    skipManualCancelled: 0,
    wouldUpdate: 0,
    samples: { noOp: [], badDate: [], statuses: {} }
  };
  
  var idxOp = m.Operation_Number;
  var idxDate = m.Date;
  var idxTime = m.Vehicle_Arrival_Time;
  var idxStatus = m.Execution_Status;
  var idxDriver = m.Main_Driver;
  var idxPlate = m.Plate_Number;
  
  var config = autoStatusGetConfig_();
  var now = new Date();
  var nowMs = now.getTime();
  
  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    var op = v6Text_(r[idxOp]);
    
    // فحص رقم التشغيل
    if (!op) {
      stats.skipNoOp++;
      if (stats.samples.noOp.length < 3) {
        stats.samples.noOp.push('صف ' + (i+3) + ' | date=' + v6Text_(r[idxDate]) + ' | status=' + v6Text_(r[idxStatus]));
      }
      continue;
    }
    
    // فحص التاريخ
    var tripDate = autoStatusParseDateTime_(r[idxDate], r[idxTime]);
    if (!tripDate) {
      stats.skipBadDate++;
      if (stats.samples.badDate.length < 3) {
        stats.samples.badDate.push('صف ' + (i+3) + ' | op=' + op + ' | date=' + JSON.stringify(r[idxDate]) + ' | type=' + typeof r[idxDate]);
      }
      continue;
    }
    
    // فحص الحالة الحالية
    var currentStatus = v6Text_(r[idxStatus]) || 'جديد';
    if (!stats.samples.statuses[currentStatus]) stats.samples.statuses[currentStatus] = 0;
    stats.samples.statuses[currentStatus]++;
    
    if (currentStatus === 'ملغي' || currentStatus === 'مؤجل') {
      stats.skipManualCancelled++;
      continue;
    }
    if (currentStatus === 'مكتمل') {
      stats.skipManualComplete++;
      continue;
    }
    
    // ✅ محاكاة الهدف
    var minutesToArrival = (tripDate.getTime() - nowMs) / 60000;
    var movementType = v6Text_(r[idxType = m.Movement_Type]);
    var from = v6Text_(r[m.From]);
    var to = v6Text_(r[m.To]);
    var durationMin = autoStatusGetTripDuration_(movementType, from, to);
    var minutesSinceStart = -minutesToArrival;
    
    var driver = v6Text_(r[idxDriver]).split('\n')[0].trim();
    var plate = v6Text_(r[idxPlate]);
    var isAssigned = driver && driver !== 'TBA' && plate && plate !== '';
    
    var target = currentStatus;
    if (!isAssigned) target = 'جديد';
    else if (minutesToArrival > config.confirmBeforeMin) target = 'تم التعيين';
    else if (minutesSinceStart < durationMin) target = 'قيد التنفيذ';
    else target = 'تم التنفيذ';
    
    if (target !== currentStatus) {
      stats.wouldUpdate++;
    }
  }
  
  Logger.log('🔬 [Diagnostics] ' + JSON.stringify(stats, null, 2));
  return stats;
}
function checkAutoStatusTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  var autoStatusTriggers = triggers.filter(function(t) {
    return t.getHandlerFunction() === 'autoUpdateTripStatuses' ||
           t.getHandlerFunction() === 'sendDailyStatusSummary';
  });
  
  Logger.log('═══════════ فحص الـ Triggers ═══════════');
  Logger.log('📊 العدد الكلي للـ triggers: ' + triggers.length);
  Logger.log('📊 عدد triggers الإدارة التلقائية: ' + autoStatusTriggers.length);
  
  autoStatusTriggers.forEach(function(t, i) {
    Logger.log('[' + (i+1) + '] ' + t.getHandlerFunction() + 
               ' | النوع: ' + t.getEventType() +
               ' | الحالة: ' + t.getUniqueId());
  });
  
  Logger.log('═══════════════════════════════════════');
  
  return {
    total: triggers.length,
    autoStatus: autoStatusTriggers.length
  };
}
function diagnoseProduction() {
  Logger.log('═══════════ فحص النسخة الأصلية ═══════════');
  
  var sh = v6Sheet_();
  var lastRow = sh.getLastRow();
  Logger.log('📊 عدد الصفوف: ' + lastRow);
  Logger.log('📊 صفوف البيانات: ' + (lastRow - 2));
  
  // ✅ قياس الوقت
  var t0 = Date.now();
  
  var m = v6Map_(sh);
  var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
  Logger.log('⏱️ قراءة البيانات: ' + (Date.now() - t0) + 'ms');
  
  var t1 = Date.now();
  var idxStatus = m.Execution_Status;
  var statuses = data.map(function(r) { return v6Text_(r[idxStatus]) || 'جديد'; });
  Logger.log('⏱️ المعالجة في الذاكرة: ' + (Date.now() - t1) + 'ms');
  
  var t2 = Date.now();
  sh.getRange(3, idxStatus + 1, statuses.length, 1).setValues(
    statuses.map(function(s) { return [s]; })
  );
  Logger.log('⏱️ الكتابة الجماعية: ' + (Date.now() - t2) + 'ms');
  
  Logger.log('⏱️ المدة الإجمالية: ' + (Date.now() - t0) + 'ms');
  Logger.log('═══════════════════════════════════════');
  
  return { totalRows: lastRow, durationMs: Date.now() - t0 };
}
function cleanAllTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  Logger.log('📊 العدد الكلي: ' + triggers.length);
  triggers.forEach(function(t) {
    Logger.log('→ ' + t.getHandlerFunction() + ' | ID: ' + t.getUniqueId());
  });
}
// ============================================================
// 🚑 إصلاح التشغيلات العالقة — v2 مع حمايات
// ⚠️ لا تحوّل إلا إذا كانت كل الرحلات: لها سائق + تواريخها في الماضي + المغادرة منتهية
// ============================================================
function autoFixStuckCycles() {
  _requireOwner_();
  Logger.log('═══════════════════════════════════════');
  Logger.log('🚑 [FixStuck] بدء الفحص...');
  
  var sh = v6Sheet_();
  var m = v6Map_(sh);
  var lastRow = sh.getLastRow();
  if (lastRow < 3) return { status: 'empty' };
  
  var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
  var nowMs = Date.now();
  
  var idxOp = m.Operation_Number;
  var idxDate = m.Date;
  var idxTime = m.Vehicle_Arrival_Time;
  var idxStatus = m.Execution_Status;
  var idxType = m.Movement_Type;
  var idxDriver = m.Main_Driver;
  var idxPlate = m.Plate_Number;
  
  var newStatuses = data.map(function(r) { return v6Text_(r[idxStatus]) || 'جديد'; });
  
  // ✅ خريطة مع كل التفاصيل
  var allTripsMap = {};
  for (var k = 0; k < data.length; k++) {
    var rk = data[k];
    var opk = v6Text_(rk[idxOp]);
    if (!opk) continue;
    
    var driverK = v6Text_(rk[idxDriver]).split('\n')[0].trim();
    var plateK = v6Text_(rk[idxPlate]);
    var hasDriverK = !!(driverK && driverK !== 'TBA' && driverK !== '---');
    var hasPlateK = !!(plateK && plateK !== '' && plateK !== '---');
    
    if (!allTripsMap[opk]) allTripsMap[opk] = [];
    allTripsMap[opk].push({
      index: k,
      row: k + 3,
      status: newStatuses[k],
      type: v6Text_(rk[idxType]),
      tripDate: autoStatusParseDateTime_(rk[idxDate], rk[idxTime]),
      isAssigned: hasDriverK && hasPlateK
    });
  }
  
  var fixedCycles = 0;
  var fixedTrips = 0;
  var fixes = [];
  var blockedNoDriver = 0;
  var blockedFuture = 0;
  
  for (var op in allTripsMap) {
    var trips = allTripsMap[op];
    
    // ═══ رحلة فردية ═══
    if (trips.length === 1) {
      var single = trips[0];
      if (single.status !== 'تم التنفيذ') continue;
      
      // 🛡️ حماية
      if (!single.isAssigned) { blockedNoDriver++; continue; }
      if (!single.tripDate) continue;
      var h1 = (nowMs - single.tripDate.getTime()) / 3600000;
      if (h1 < 24) { blockedFuture++; continue; }
      
      newStatuses[single.index] = 'مكتمل';
      fixedTrips++;
      fixes.push(op + ' → مكتمل (فردية)');
      continue;
    }
    
    // ═══ دورة كاملة ═══
    var departures = trips.filter(function(t) { return /مغادرة/i.test(t.type); });
    if (!departures.length) continue;
    
    // 🛡️ حماية 1: كل الرحلات لها سائق
    var allAssigned = trips.every(function(t) { return t.isAssigned; });
    if (!allAssigned) { blockedNoDriver++; continue; }
    
    // 🛡️ حماية 2: كل التواريخ في الماضي
    var allPast = true;
    trips.forEach(function(t) {
      if (!t.tripDate) { allPast = false; return; }
      var h = (nowMs - t.tripDate.getTime()) / 3600000;
      if (h < 24) allPast = false;
    });
    if (!allPast) { blockedFuture++; continue; }
    
    // 🛡️ حماية 3: المغادرة "تم التنفيذ" أو "مكتمل"
    var depDone = departures.every(function(t) {
      var s = newStatuses[t.index] || t.status;
      return s === 'تم التنفيذ' || s === 'مكتمل';
    });
    if (!depDone) continue;
    
    // ✅ حوّل
    var count = 0;
    trips.forEach(function(t) {
      var s = newStatuses[t.index] || t.status;
      if (s !== 'تم التنفيذ') return;
      newStatuses[t.index] = 'مكتمل';
      fixedTrips++;
      count++;
    });
    
    if (count > 0) {
      fixedCycles++;
      fixes.push(op + ' → ' + count + ' رحلة');
    }
  }
  
  if (fixedTrips > 0) {
    sh.getRange(3, idxStatus + 1, newStatuses.length, 1).setValues(
      newStatuses.map(function(s) { return [s]; })
    );
  }
  
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  Logger.log('✅ أُصلحت ' + fixedCycles + ' دورة + ' + fixedTrips + ' رحلة');
  Logger.log('🚫 محجوب: ' + blockedNoDriver + ' بدون سائق، ' + blockedFuture + ' تاريخ مستقبلي');
  if (fixes.length) Logger.log('📋 التفاصيل:\n' + fixes.slice(0, 20).join('\n'));
  Logger.log('═══════════════════════════════════════');
  
  return {
    status: 'ok',
    fixedCycles: fixedCycles,
    fixedTrips: fixedTrips,
    blockedNoDriver: blockedNoDriver,
    blockedFuture: blockedFuture,
    sample: fixes.slice(0, 20)
  };
}
function checkStuckCycles() {
  var sh = v6Sheet_();
  var m = v6Map_(sh);
  var lastRow = sh.getLastRow();
  var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
  
  var idxOp = m.Operation_Number;
  var idxStatus = m.Execution_Status;
  var idxType = m.Movement_Type;
  
  var map = {};
  data.forEach(function(r) {
    var op = v6Text_(r[idxOp]);
    if (!op) return;
    if (!map[op]) map[op] = [];
    map[op].push({
      status: v6Text_(r[idxStatus]),
      type: v6Text_(r[idxType])
    });
  });
  
  var stuck = [];
  for (var op in map) {
    var trips = map[op];
    if (trips.length < 2) continue;
    var hasDep = trips.some(function(t) { return /مغادرة/.test(t.type); });
    var depComplete = trips.filter(function(t) { return /مغادرة/.test(t.type); })
      .every(function(t) { return t.status === 'مكتمل' || t.status === 'تم التنفيذ'; });
    var hasNonComplete = trips.some(function(t) { 
      return t.status !== 'مكتمل' && t.status !== 'ملغي' && t.status !== 'مؤجل'; 
    });
    
    if (hasDep && depComplete && hasNonComplete) {
      stuck.push(op);
    }
  }
  
  Logger.log('🔍 تشغيلات عالقة: ' + stuck.length);
  if (stuck.length) Logger.log(stuck.slice(0, 20).join('\n'));
  return { stuckCount: stuck.length, operations: stuck.slice(0, 20) };
}
// ============================================================
// 🚑 إصلاح الرحلات المُكتملة خطأً (لها تواريخ مستقبلية أو بدون سائق)
// ⚠️ شغّلها فوراً — ستعيد الحالات الصحيحة
// ============================================================
function autoFixWrongCompletions() {
  _requireOwner_();
  Logger.log('═══════════════════════════════════════');
  Logger.log('🚑 [Fix] بدء إصلاح الرحلات المُكتملة خطأً...');
  
  var sh = v6Sheet_();
  var m = v6Map_(sh);
  var lastRow = sh.getLastRow();
  if (lastRow < 3) return { status: 'empty' };
  
  var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
  var nowMs = Date.now();
  
  var idxOp = m.Operation_Number;
  var idxDate = m.Date;
  var idxTime = m.Vehicle_Arrival_Time;
  var idxStatus = m.Execution_Status;
  var idxDriver = m.Main_Driver;
  var idxPlate = m.Plate_Number;
  var idxType = m.Movement_Type;
  
  var newStatuses = data.map(function(r) { return v6Text_(r[idxStatus]) || 'جديد'; });
  var fixes = [];
  
  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    var op = v6Text_(r[idxOp]);
    if (!op) continue;
    
    var currentStatus = newStatuses[i];
    
    // ✅ فقط "مكتمل" — لا نلمس الباقي
    if (currentStatus !== 'مكتمل') continue;
    
    var shouldRevert = false;
    var reason = '';
    
    // ═══ فحص 1: هل التاريخ في المستقبل؟ ═══
    var tripDate = autoStatusParseDateTime_(r[idxDate], r[idxTime]);
    if (tripDate) {
      var hoursFromNow = (tripDate.getTime() - nowMs) / 3600000;
      if (hoursFromNow > 0) {
        shouldRevert = true;
        reason = 'التاريخ في المستقبل بـ ' + Math.round(hoursFromNow) + ' ساعة';
      }
    }
    
    // ═══ فحص 2: هل يوجد سائق + لوحة؟ ═══
    var driver = v6Text_(r[idxDriver]).split('\n')[0].trim();
    var plate = v6Text_(r[idxPlate]);
    var hasDriver = driver && driver !== 'TBA' && driver !== '---';
    var hasPlate = plate && plate !== '' && plate !== '---';
    
    if (!hasDriver || !hasPlate) {
      shouldRevert = true;
      reason = reason ? reason + ' + بدون سائق/لوحة' : 'بدون سائق/لوحة';
    }
    
    if (shouldRevert) {
      // ✅ أعد الحالة الصحيحة
      var newStatus;
      if (tripDate && tripDate.getTime() > nowMs) {
        newStatus = 'تم التعيين'; // في المستقبل
      } else if (!hasDriver || !hasPlate) {
        newStatus = 'جديد'; // بدون سائق
      } else {
        newStatus = 'تم التنفيذ'; // كان يجب أن يكون "تم التنفيذ" فقط
      }
      
      newStatuses[i] = newStatus;
      fixes.push({
        row: i + 3,
        op: op,
        type: v6Text_(r[idxType]),
        date: v6Text_(r[idxDate]),
        from: 'مكتمل',
        to: newStatus,
        reason: reason
      });
    }
  }
  
  if (fixes.length > 0) {
    // ✅ كتابة جماعية
    sh.getRange(3, idxStatus + 1, newStatuses.length, 1).setValues(
      newStatuses.map(function(s) { return [s]; })
    );
    
    Logger.log('✅ أُصلحت ' + fixes.length + ' رحلة:');
    fixes.slice(0, 20).forEach(function(f) {
      Logger.log('   ' + f.op + ' | ' + f.type + ' | ' + f.date + ' | ' + f.reason);
    });
  } else {
    Logger.log('ℹ️ لا توجد رحلات مُكتملة خطأً');
  }
  
  Logger.log('═══════════════════════════════════════');
  return { status: 'ok', fixed: fixes.length, sample: fixes.slice(0, 30) };
}
// ============================================================
// 🚨 مُراجع يومي: كشف السجلات المشبوهة (مكتمل بدون سائق/لوحة)
// ============================================================
function autoAuditSuspiciousCompletions() {
  try {
    Logger.log('🔍 [Audit] فحص السجلات المشبوهة...');
    
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 3) return { status: 'empty' };
    
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    var now = Date.now();
    
    var idxOp = m.Operation_Number;
    var idxDate = m.Date;
    var idxTime = m.Vehicle_Arrival_Time;
    var idxStatus = m.Execution_Status;
    var idxDriver = m.Main_Driver;
    var idxPlate = m.Plate_Number;
    var idxType = m.Movement_Type;
    var idxKey = m.Movement_Key;
    
    var suspicious = [];
    var newStatuses = data.map(function(r) { return v6Text_(r[idxStatus]) || 'جديد'; });
    var changed = 0;
    
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var op = v6Text_(r[idxOp]);
      if (!op) continue;
      
      var currentStatus = newStatuses[i];
      if (currentStatus !== 'مكتمل') continue;
      
      var driver = v6Text_(r[idxDriver]).split('\n')[0].trim();
      var plate = v6Text_(r[idxPlate]);
      var hasDriver = driver && driver !== 'TBA' && driver !== '---';
      var hasPlate = plate && plate !== '' && plate !== '---';
      
      var issues = [];
      if (!hasDriver) issues.push('لا سائق');
      if (!hasPlate) issues.push('لا لوحة');
      
      var tripDate = autoStatusParseDateTime_(r[idxDate], r[idxTime]);
      if (tripDate && tripDate.getTime() > now) {
        issues.push('تاريخ مستقبلي');
      }
      
      if (issues.length > 0) {
        suspicious.push({
          row: i + 3,
          op: op,
          key: idxKey !== undefined ? v6Text_(r[idxKey]) : '',
          date: v6Text_(r[idxDate]),
          type: v6Text_(r[idxType]),
          driver: driver || 'فارغ',
          plate: plate || 'فارغ',
          issues: issues
        });
        
        // ✅ حدد الحالة الصحيحة
        var newCorrectStatus;
        if (!hasDriver || !hasPlate) {
          newCorrectStatus = 'جديد';
        } else if (tripDate && tripDate.getTime() > now) {
          newCorrectStatus = 'تم التعيين';
        } else {
          newCorrectStatus = 'تم التنفيذ';
        }
        
        newStatuses[i] = newCorrectStatus;
        changed++;
        Logger.log('🔧 [Audit] صف ' + (i+3) + ' | ' + op + ' | مكتمل → ' + newCorrectStatus + ' | ' + issues.join(' + '));
      }
    }
    
    // ✅ كتابة جماعية
    if (changed > 0) {
      sh.getRange(3, idxStatus + 1, newStatuses.length, 1).setValues(
        newStatuses.map(function(s) { return [s]; })
      );
      
      // ✅ تسجيل في Audit_Log
      try {
        var logSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Suspicious_Completed_Log');
        if (!logSheet) {
          logSheet = SpreadsheetApp.getActiveSpreadsheet().insertSheet('Suspicious_Completed_Log');
          logSheet.appendRow(['Timestamp', 'User', 'Fixed_Count', 'Details']);
          logSheet.setFrozenRows(1);
          logSheet.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#DC2626').setFontColor('#FFF');
        }
        logSheet.appendRow([
          new Date(),
          Session.getActiveUser().getEmail() || 'system',
          changed,
          JSON.stringify(suspicious.slice(0, 50))
        ]);
      } catch(e) {}
    }
    
    Logger.log('✅ [Audit] ' + changed + ' سجل مصحح من ' + suspicious.length + ' مشبوه');
    
    return {
      status: 'ok',
      found: suspicious.length,
      fixed: changed,
      sample: suspicious.slice(0, 10)
    };
    
  } catch(e) {
    Logger.log('❌ [autoAuditSuspiciousCompletions] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

/**
 * 🚀 إعداد trigger يومي (يُشغَّل مرة واحدة)
 */
function setupSuspiciousAuditTrigger() {
  try {
    var triggers = ScriptApp.getProjectTriggers();
    var removed = 0;
    triggers.forEach(function(t) {
      if (t.getHandlerFunction() === 'autoAuditSuspiciousCompletions') {
        ScriptApp.deleteTrigger(t);
        removed++;
      }
    });
    
    ScriptApp.newTrigger('autoAuditSuspiciousCompletions')
      .timeBased()
      .atHour(2)
      .everyDays(1)
      .create();
    
    Logger.log('✅ [Audit Trigger] تم — حُذف ' + removed + ' قديم');
    return { status: 'ok', removed: removed };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}
// ============================================================
// 🛡️ autoHealTriggers — فحص وإصلاح تلقائي للتريجرات
// يُشغَّل يومياً + عند فتح لوحة صحة النظام
// ============================================================
function autoHealTriggers() {
  try {
    var required = [
      { fn: 'autoUpdateTripStatuses',   type: 'minutes', every: 15 },
      { fn: 'sendDailyStatusSummary',   type: 'daily',   atHour: 23 },
      { fn: 'archAutoArchiveCompleted', type: 'daily',   atHour: 3 }
    ];
    
    var existing = {};
    ScriptApp.getProjectTriggers().forEach(function(t) {
      var fn = t.getHandlerFunction();
      if (!existing[fn]) existing[fn] = [];
      existing[fn].push(t);
    });
    
    var report = { healed: [], alreadyOk: [], failed: [] };
    
    required.forEach(function(r) {
      // ✅ موجود؟
      if (existing[r.fn] && existing[r.fn].length > 0) {
        report.alreadyOk.push(r.fn);
        return;
      }
      
      // ❌ مفقود → أنشئه
      try {
        var trigger = ScriptApp.newTrigger(r.fn);
        if (r.type === 'minutes') {
          trigger.timeBased().everyMinutes(r.every || 15).create();
        } else if (r.type === 'daily') {
          trigger.timeBased().atHour(r.atHour || 3).everyDays(1).create();
        }
        report.healed.push(r.fn);
        Logger.log('🔧 [AutoHeal] أعاد إنشاء: ' + r.fn);
      } catch(e) {
        report.failed.push({ fn: r.fn, error: e.message });
        Logger.log('❌ [AutoHeal] فشل: ' + r.fn + ' — ' + e.message);
      }
    });
    
    // ✅ إذا أعدنا إنشاء autoUpdateTripStatuses → شغّله فوراً
    if (report.healed.indexOf('autoUpdateTripStatuses') >= 0) {
      try {
        var runResult = autoUpdateTripStatuses();
        report.immediateRun = { status: runResult.status, changed: runResult.changed };
        Logger.log('🚀 [AutoHeal] تشغيل فوري: ' + JSON.stringify(report.immediateRun));
      } catch(e) {}
    }
    
    // ✅ سجّل الحدث
    if (report.healed.length > 0) {
      try {
        var logSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('AutoHeal_Log');
        if (!logSheet) {
          logSheet = SpreadsheetApp.getActiveSpreadsheet().insertSheet('AutoHeal_Log');
          logSheet.appendRow(['Timestamp', 'User', 'Healed', 'AlreadyOK', 'Failed']);
          logSheet.setFrozenRows(1);
          logSheet.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#10B981').setFontColor('#FFF');
        }
        logSheet.appendRow([
          new Date(),
          Session.getActiveUser().getEmail() || 'system',
          report.healed.join(', '),
          report.alreadyOk.join(', '),
          JSON.stringify(report.failed)
        ]);
      } catch(e) {}
    }
    
    return { status: 'ok', ...report };
  } catch(e) {
    Logger.log('❌ [autoHealTriggers] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

/**
 * 🚀 إعداد Trigger يومي لـ autoHealTriggers (يُشغَّل مرة واحدة فقط)
 */
function setupAutoHealTrigger() {
  try {
    var triggers = ScriptApp.getProjectTriggers();
    var removed = 0;
    triggers.forEach(function(t) {
      if (t.getHandlerFunction() === 'autoHealTriggers' ||
          t.getHandlerFunction() === 'checkAndNotifyHealthIssues') {
        ScriptApp.deleteTrigger(t);
        removed++;
      }
    });
    
    ScriptApp.newTrigger('autoHealTriggers')
      .timeBased()
      .atHour(1)
      .everyDays(1)
      .create();
    
    ScriptApp.newTrigger('checkAndNotifyHealthIssues')
      .timeBased()
      .atHour(9)
      .everyDays(1)
      .create();
    
    Logger.log('✅ [AutoHeal Trigger] يومياً 1 AM + 9 AM — حُذف ' + removed + ' قديم');
    return { status: 'ok', removed: removed };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}
/**
 * 📧 checkAndNotifyHealthIssues — يفحص الصحة ويُرسل بريداً إذا لزم
 * يُستدعى من trigger يومي
 */
function checkAndNotifyHealthIssues() {
  try {
    var check = healthCheck();
    if (!check || check.status !== 'ok') return;
    
    var h = check.health;
    if (!h.autoStatus || h.autoStatus.severity === 'healthy') return;
    
    // ✅ اجمع المستقبلين من Lists
    var recipients = [];
    try {
      var v = getSettingValue_('AUTO_STATUS_EMAIL_RECIPIENTS');
      recipients = String(v || '').split(/[,\s]+/).filter(Boolean);
    } catch(e) {}
    
    if (recipients.length === 0) {
      Logger.log('⚠️ [NotifyHealth] لا يوجد مستقبلون — أضف AUTO_STATUS_EMAIL_RECIPIENTS في Lists');
      return;
    }
    
    var isCritical = h.autoStatus.severity === 'critical';
    var icon = isCritical ? '🚨' : '⚠️';
    var title = isCritical ? 'خطر — النظام التلقائي معطل' : 'تحذير — النظام التلقائي متأخر';
    
    var subject = icon + ' ' + title + ' — SkyTouch';
    var html = 
      '<div dir="rtl" style="font-family:Tajawal,Arial;background:#f1f5f9;padding:20px;">' +
      '<div style="max-width:600px;margin:0 auto;background:#FFF;border-radius:16px;overflow:hidden;">' +
      '<div style="padding:24px;background:linear-gradient(135deg,' + (isCritical ? '#DC2626,#991B1B' : '#F59E0B,#B45309') + ');color:#FFF;">' +
      '<h1 style="margin:0;font-size:22px;font-weight:900;">' + icon + ' ' + title + '</h1>' +
      '</div>' +
      '<div style="padding:24px;">' +
      '<p style="font-size:14px;color:#334155;margin:0 0 16px;">' +
      'آخر تشغيل: <strong>' + h.autoStatus.lastRunFormatted + '</strong>' +
      '</p>' +
      '<div style="padding:14px 18px;background:#FEF2F2;border-right:4px solid #EF4444;border-radius:8px;">' +
      '<div style="font-weight:900;color:#991B1B;margin-bottom:8px;">المشاكل المكتشفة:</div>' +
      h.autoStatus.issues.map(function(i) { return '<div style="color:#7F1D1D;font-size:13px;">• ' + i + '</div>'; }).join('') +
      '</div>' +
      '<p style="font-size:13px;color:#64748B;margin-top:20px;">' +
      '💡 <strong>الحل:</strong> افتح Apps Script → شغّل <code>autoHealTriggers</code> ثم <code>setupAutoStatusTrigger</code>'
      '</p>' +
      '</div></div></div>';
    
    MailApp.sendEmail({
      to: recipients.join(','),
      subject: subject,
      htmlBody: html,
      name: 'SkyTouch Health Monitor'
    });
    
    Logger.log('📧 [NotifyHealth] بريد أُرسل: ' + title);
    return { status: 'ok', sent: true, severity: h.autoStatus.severity };
  } catch(e) {
    Logger.log('❌ [checkAndNotifyHealthIssues] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}