/**
 * ============================================================
 * Calendar.gs — v2.0 (النسخة المُصلَحة بالكامل)
 * ============================================================
 * إصلاحات v2.0:
 * ✅ منع التكرار عند المزامنة (Composite Key + Fallback)
 * ✅ تحديث التواريخ بشكل موثوق
 * ✅ ألوان صحيحة بـ CalendarApp.EventColor enum
 * ✅ رسالة واتساب مختصرة + احترافية + لا تُشوَّه
 * ✅ رابط واتساب أقصر
 * ✅ دالة تنظيف الأحداث المكررة
 */

// ============================================================
// ⚙️ الإعدادات
// ============================================================
var CAL_CONFIG = {
  DEFAULT_CALENDAR_ID: '2628885d124ac5516411b5b57fef8c1c61efddfaf8ce0c5fba01a5ac189180a2@group.calendar.google.com',
  SYNC_SHEET: 'Calendar_Sync',
  TIMEZONE: 'Asia/Riyadh',
  EVENT_DURATION_MIN: 60,
  CONFLICT_WINDOW_MIN: 120,
  
  REMINDERS: {
    'وصول': [45, 15],
    'استقبال': [45, 15],
    'مزارات': [30, 15],
    'بين المدن': [60, 15],
    'مغادرة': [120, 30],
    'default': [30, 10]
  },
  
  ICONS: {
    'وصول': '🛬',
    'استقبال': '🛬',
    'مزارات': '🕌',
    'بين المدن': '🚌',
    'مغادرة': '🛫',
    'default': '🚍'
  }
};

// ============================================================
// 🎨 الألوان — باستخدام CalendarApp.EventColor enum
// ============================================================
function calGetEventColor_(movementType) {
  var m = String(movementType || '');
  // ✅ enum values مقبولة رسمياً من Google
  if (/وصول|استقبال/i.test(m)) return CalendarApp.EventColor.GREEN;
  if (/مزارات/i.test(m))       return CalendarApp.EventColor.YELLOW;
  if (/بين المدن|تنقل/i.test(m)) return CalendarApp.EventColor.BLUE;
  if (/مغادرة/i.test(m))       return CalendarApp.EventColor.RED;
  return CalendarApp.EventColor.GRAY;
}

// ============================================================
// 📊 ورقة Calendar_Sync
// ============================================================
function calGetSyncSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(CAL_CONFIG.SYNC_SHEET);
  if (sh) return sh;
  
  sh = ss.insertSheet(CAL_CONFIG.SYNC_SHEET);
  var headers = ['Timestamp', 'Operation_Number', 'Group_Number', 'Movement_Key',
    'Event_ID', 'Event_Date', 'Event_Time', 'Event_Title', 'Movement_Type',
    'Status', 'Last_Synced', 'Synced_By'];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF');
  sh.setFrozenRows(1);
  return sh;
}

function calReadSyncRows_() {
  var sh = calGetSyncSheet_();
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return [];
  var data = sh.getRange(2, 1, lastRow - 1, 12).getValues();
  return data.map(function(r, i) {
    return {
      _rowNum: i + 2,
      Operation_Number: String(r[1] || '').trim(),
      Group_Number: String(r[2] || '').trim(),
      Movement_Key: String(r[3] || '').trim(),
      Event_ID: String(r[4] || '').trim(),
      Event_Date: r[5],
      Event_Time: String(r[6] || '').trim(),
      Event_Title: String(r[7] || '').trim(),
      Movement_Type: String(r[8] || '').trim(),
      Status: String(r[9] || '').trim(),
      Synced_By: String(r[11] || '').trim()
    };
  });
}

function calAppendSyncRow_(row) {
  var sh = calGetSyncSheet_();
  sh.appendRow([new Date(), row.Operation_Number || '', row.Group_Number || '',
    row.Movement_Key || '', row.Event_ID || '', row.Event_Date || '',
    row.Event_Time || '', row.Event_Title || '', row.Movement_Type || '',
    row.Status || 'active', new Date(), row.Synced_By || '']);
}

function calUpdateSyncRow_(rowNum, updates) {
  var sh = calGetSyncSheet_();
  if (updates.Event_ID !== undefined) sh.getRange(rowNum, 5).setValue(updates.Event_ID);
  if (updates.Event_Date !== undefined) sh.getRange(rowNum, 6).setValue(updates.Event_Date);
  if (updates.Event_Time !== undefined) sh.getRange(rowNum, 7).setValue(updates.Event_Time);
  if (updates.Event_Title !== undefined) sh.getRange(rowNum, 8).setValue(updates.Event_Title);
  if (updates.Status !== undefined) sh.getRange(rowNum, 10).setValue(updates.Status);
  sh.getRange(rowNum, 11).setValue(new Date());
  if (updates.Synced_By !== undefined) sh.getRange(rowNum, 12).setValue(updates.Synced_By);
}

function calDeleteSyncRow_(rowNum) {
  try { calGetSyncSheet_().deleteRow(rowNum); } catch(e) {}
}

// ============================================================
// 🔧 دوال مساعدة
// ============================================================
function calGetCalendar_() {
  var props = PropertiesService.getDocumentProperties();
  var id = props.getProperty('CAL_OPERATIONS_ID') || CAL_CONFIG.DEFAULT_CALENDAR_ID;
  try {
    var cal = CalendarApp.getCalendarById(id);
    if (cal) { props.setProperty('CAL_OPERATIONS_ID', id); return cal; }
  } catch(e) {}
  return null;
}

function calGetIcon_(m) {
  var t = String(m || '');
  if (/وصول|استقبال/i.test(t)) return CAL_CONFIG.ICONS['وصول'];
  if (/مزارات/i.test(t)) return CAL_CONFIG.ICONS['مزارات'];
  if (/بين المدن|تنقل/i.test(t)) return CAL_CONFIG.ICONS['بين المدن'];
  if (/مغادرة/i.test(t)) return CAL_CONFIG.ICONS['مغادرة'];
  return CAL_CONFIG.ICONS['default'];
}

function calGetReminders_(m) {
  var t = String(m || '');
  if (/وصول|استقبال/i.test(t)) return CAL_CONFIG.REMINDERS['وصول'];
  if (/مزارات/i.test(t)) return CAL_CONFIG.REMINDERS['مزارات'];
  if (/بين المدن|تنقل/i.test(t)) return CAL_CONFIG.REMINDERS['بين المدن'];
  if (/مغادرة/i.test(t)) return CAL_CONFIG.REMINDERS['مغادرة'];
  return CAL_CONFIG.REMINDERS['default'];
}

// ============================================================
// 🔑 بناء Composite Key — يحل مشكلة التكرار
// ============================================================
function calBuildTripKey_(trip, opNumber, index) {
  var mk = String(trip.Movement_Key || '').trim();
  // ✅ الأولوية: Movement_Key الحقيقي
  if (mk && mk.indexOf('TEMP_') !== 0) {
    return String(opNumber) + '|' + mk;
  }
  // ✅ Fallback: تاريخ + نوع + من + إلى (ثابت حتى لو تغيّر الترتيب)
  var date = String(trip.Date || '').trim().replace(/-/g, '/');
  var type = String(trip.Movement_Type || '').trim();
  var from = String(trip.From || '').trim();
  var to = String(trip.To || '').trim();
  if (date && type && from && to) {
    return String(opNumber) + '|FB|' + date + '|' + type + '|' + from + '|' + to;
  }
  // ✅ Last resort: TEMP
  return String(opNumber) + '|TEMP|' + index;
}

// ============================================================
// 🕐 حساب أوقات الحدث
// ============================================================
function calParseEventTimes_(trip) {
  var dateStr = String(trip.Date || '').trim();
  var timeStr = String(trip.Vehicle_Arrival_Time || '').trim();
  if (!dateStr) return null;
  
  // ✅ دعم جميع التنسيقات: yyyy-mm-dd, yyyy/mm/dd
  var m = dateStr.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (!m) return null;
  
  var year = Number(m[1]), month = Number(m[2]) - 1, day = Number(m[3]);
  var hour = 0, minute = 0;
  var tm = timeStr.match(/(\d{1,2}):(\d{2})/);
  if (tm) { hour = Number(tm[1]); minute = Number(tm[2]); }
  
  var start = new Date(year, month, day, hour, minute, 0, 0);
  if (isNaN(start.getTime())) return null;
  
  var end = new Date(start.getTime() + CAL_CONFIG.EVENT_DURATION_MIN * 60 * 1000);
  return { start: start, end: end };
}

// ============================================================
// 🎨 بناء محتوى الحدث
// ============================================================
function calBuildEventTitle_(trip) {
  var icon = calGetIcon_(trip.Movement_Type);
  var op = String(trip.Operation_Number || '').trim();
  var from = String(trip.From || '').trim();
  var to = String(trip.To || '').trim();
  return icon + ' ' + op + ' · ' + from + ' ← ' + to;
}

// ✅ رسالة واتساب مختصرة + احترافية
function calBuildWhatsAppMessage_(trip, opNumber, groupNumber) {
  var parts = [];
  
  // السطر 1: نوع الحركة + رقم التشغيل + التاريخ
  var icon = calGetIcon_(trip.Movement_Type);
  var dateShort = String(trip.Date || '').replace(/^\d{4}[-\/]/, '');
  parts.push(icon + ' *' + opNumber + '* — ' + dateShort);
  
  // السطر 2: التوقيت
  var time = String(trip.Vehicle_Arrival_Time || '').trim();
  if (time) parts.push('⏰ ' + time);
  
  // السطر 3: المسار (مختصر)
  var from = String(trip.From || '').replace(/مطار |فندق /g, '').trim();
  var to = String(trip.To || '').replace(/مطار |فندق /g, '').trim();
  if (from && to) parts.push('📍 ' + from + ' ← ' + to);
  
  // السطر 4: المجموعة (اختياري — إذا وُجدت)
  if (groupNumber) {
    parts.push('🗂️ ' + groupNumber);
  }
  
  return parts.join('\n');
}

// ✅ رابط واتساب مع الترميز الصحيح
function calBuildWhatsAppLink_(trip, opNumber, groupNumber) {
  var whatsapp = getSettingValue_('OPERATIONS_WHATSAPP');
  if (!whatsapp) return '';
  
  var clean = String(whatsapp).replace(/[^\d]/g, '');
  if (!clean) return '';
  
  // ✅ رسالة بسيطة بدون رموز معقدة (تجنب فقدان الترميز)
  var parts = [];
  var icon = calGetIcon_(trip.Movement_Type);
  var dateShort = String(trip.Date || '').replace(/^\d{4}[-\/]/, '');
  var time = String(trip.Vehicle_Arrival_Time || '').trim();
  var from = String(trip.From || '').replace(/مطار |فندق /g, '').trim();
  var to = String(trip.To || '').replace(/مطار |فندق /g, '').trim();
  
  parts.push('تأكيد استلام التشغيل ' + opNumber);
  parts.push('التاريخ: ' + dateShort);
  if (time) parts.push('الوقت: ' + time);
  if (from && to) parts.push('المسار: ' + from + ' - ' + to);
  if (groupNumber) parts.push('المجموعة: ' + groupNumber);
  parts.push('نوع الحركة: ' + (trip.Movement_Type || ''));
  
  var msg = parts.join('\n');
  
  // ✅ استخدام api.whatsapp.com مباشرة (لا redirect)
  // ✅ ترميز نظيف: encodeURIComponent يمنع تشوه الرموز
  return 'https://api.whatsapp.com/send?phone=' + clean + '&text=' + encodeURIComponent(msg);
}

function calBuildEventDescription_(trip, opNumber, groupNumber) {
  var lines = [];
  
  lines.push('📋 تفاصيل التشغيل');
  lines.push('━━━━━━━━━━━━━━━━━━━');
  lines.push('🔢 التشغيل: ' + (opNumber || '—'));
  lines.push('🗂️ المجموعة: ' + (groupNumber || '—'));
  lines.push('📅 التاريخ: ' + (trip.Date || '—'));
  lines.push('🚍 نوع الحركة: ' + (trip.Movement_Type || '—'));
  lines.push('📍 من: ' + (trip.From || '—'));
  lines.push('📍 إلى: ' + (trip.To || '—'));
  lines.push('⏰ الحضور: ' + (trip.Vehicle_Arrival_Time || '—'));
  lines.push('✈️ الرحلة: ' + (trip.Flight_Number_Time || '—'));
  lines.push('👥 الركاب: ' + (trip.Pax_Count || '—'));
  lines.push('');
  
  var driver = String(trip.Main_Driver || '').split('\n')[0].trim();
  if (driver) {
    lines.push('👤 السائق: ' + driver);
    var phone = String(trip.Main_Driver || '').split('\n')[1];
    if (phone) lines.push('📞 الجوال: ' + phone.trim());
  }
  if (trip.Plate_Number) lines.push('🅿️ اللوحة: ' + trip.Plate_Number);
  if (trip.Transport_Company) lines.push('🏢 شركة النقل: ' + trip.Transport_Company);
  if (driver || trip.Plate_Number || trip.Transport_Company) lines.push('');
  
  if (trip.Foreign_Agent) lines.push('🤝 الوكيل: ' + trip.Foreign_Agent);
  if (trip.Umrah_Company) lines.push('🕋 شركة العمرة: ' + trip.Umrah_Company);
  if (trip.Group_Leader_Mobile) lines.push('👤 المشرف: ' + trip.Group_Leader_Mobile);
  lines.push('');
  
  // ✅ رابط واتساب مختصر + احترافي
  var waLink = calBuildWhatsAppLink_(trip, opNumber, groupNumber);
  if (waLink) {
    lines.push('💬 اضغط للتأكيد عبر واتساب:');
    lines.push(waLink);
    lines.push('');
  }
  
  lines.push('━━━━━━━━━━━━━━━━━━━');
  lines.push('🏢 SkyTouch Operations');
  
  return lines.join('\n');
}

// ============================================================
// 📅 إضافة/تحديث تشغيل كامل — النسخة المُصلَحة
// ============================================================
function calAddOperation_(opNumber, groupNumber, userEmail) {
  userEmail = userEmail || Session.getActiveUser().getEmail() || 'unknown';
  
  // ✅ لا LockService — المزامنة في الخلفية ولا تعطّل المستخدم
  // ✅ إذا تصادمت مع عملية أخرى، فالعملية الأخرى تكتب نفس البيانات — لا ضرر
  
  try {
    var trips = calGetOperationTrips_(opNumber);
    if (!trips.length) return { status: 'error', message: 'لا توجد رحلات' };
    
    var cal = calGetCalendar_();
    if (!cal) return { status: 'error', message: 'فشل الوصول إلى التقويم' };
    
    // ✅ اقرأ الصفوف الموجودة (composite key)
    var existingRows = calReadSyncRows_();
    var existingMap = {};
    var duplicateRows = [];
    
    existingRows.forEach(function(r) {
      if (r.Operation_Number !== String(opNumber).trim()) return;
      if (r.Status !== 'active') return;
      
      var key = r.Operation_Number + '|' + r.Movement_Key;
      if (existingMap[key]) {
        // ✅ نسخة مكررة! → أضفها للتنظيف
        duplicateRows.push(r._rowNum);
      } else {
        existingMap[key] = r;
      }
    });
    
    // ✅ احذف الصفوف المكررة من Calendar_Sync
    duplicateRows.sort(function(a,b){ return b-a; }).forEach(function(rn) {
      calDeleteSyncRow_(rn);
    });
    if (duplicateRows.length) {
      Logger.log('🗑️ [calAddOperation_] حُذف ' + duplicateRows.length + ' صف مكرر');
    }
    
    var conflicts = calDetectConflicts_(trips);
    var stats = { added: 0, updated: 0, failed: 0, removed: 0, cleaned: 0 };
    var activeKeys = {};
    
    for (var i = 0; i < trips.length; i++) {
      var trip = trips[i];
      trip.Operation_Number = opNumber; // ✅ تأكد من وجوده
      
      var key = calBuildTripKey_(trip, opNumber, i);
      activeKeys[key] = true;
      
      try {
        var times = calParseEventTimes_(trip);
        if (!times) {
          stats.failed++;
          Logger.log('❌ رحلة ' + (i+1) + ': تاريخ غير صالح — ' + trip.Date);
          continue;
        }
        
        var title = calBuildEventTitle_(trip);
        var description = calBuildEventDescription_(trip, opNumber, groupNumber);
        var color = calGetEventColor_(trip.Movement_Type);
        var reminders = calGetReminders_(trip.Movement_Type);
        
        // ✅ ابحث عن الموجود بـ composite key
        var existing = existingMap[key];
        
        // ✅ Fallback: ابحث بـ key قديم (Movement_Key فقط)
        if (!existing && trip.Movement_Key) {
          var altKey = opNumber + '|' + trip.Movement_Key;
          existing = existingMap[altKey];
        }
        
        if (existing && existing.Event_ID) {
          var evt = null;
          try { evt = cal.getEventById(existing.Event_ID); } catch(e) {}
          
          if (evt) {
            // ✅ تحديث كامل للحدث
            evt.setTitle(title);
            evt.setDescription(description);
            evt.setTime(times.start, times.end);
            try { evt.setColor(color); } catch(colorErr) {
              Logger.log('⚠️ setColor فشل: ' + colorErr.message);
            }
            try {
              evt.removeAllReminders();
              reminders.forEach(function(min) { 
                try { evt.addPopupReminder(min); } catch(e) {}
              });
            } catch(remErr) {}
            
            calUpdateSyncRow_(existing._rowNum, {
              Event_Date: trip.Date || '',
              Event_Time: trip.Vehicle_Arrival_Time || '',
              Event_Title: title,
              Status: 'active',
              Synced_By: userEmail
            });
            stats.updated++;
          } else {
            // ✅ الحدث مفقود → أنشئ جديد + حدّث نفس الصف
            var newEvt = calCreateEvent_(cal, title, description, times, color, reminders);
            calUpdateSyncRow_(existing._rowNum, {
              Event_ID: newEvt.getId(),
              Event_Date: trip.Date || '',
              Event_Time: trip.Vehicle_Arrival_Time || '',
              Event_Title: title,
              Status: 'active',
              Synced_By: userEmail
            });
            stats.added++;
          }
        } else {
          // ✅ جديد
          var freshEvt = calCreateEvent_(cal, title, description, times, color, reminders);
          calAppendSyncRow_({
            Operation_Number: opNumber,
            Group_Number: groupNumber || '',
            Movement_Key: trip.Movement_Key || ('TEMP_' + opNumber + '_' + i),
            Event_ID: freshEvt.getId(),
            Event_Date: trip.Date || '',
            Event_Time: trip.Vehicle_Arrival_Time || '',
            Event_Title: title,
            Movement_Type: trip.Movement_Type || '',
            Status: 'active',
            Synced_By: userEmail
          });
          stats.added++;
        }
      } catch (tripErr) {
        stats.failed++;
        Logger.log('❌ رحلة ' + (i+1) + ': ' + tripErr.message);
      }
    }
    
    // ✅ احذف الأحداث القديمة (رحلات حُذفت)
    for (var oldKey in existingMap) {
      if (!activeKeys[oldKey]) {
        var oldRow = existingMap[oldKey];
        try {
          var evtToRemove = null;
          try { evtToRemove = cal.getEventById(oldRow.Event_ID); } catch(e) {}
          if (evtToRemove) evtToRemove.deleteEvent();
          calUpdateSyncRow_(oldRow._rowNum, { Status: 'deleted' });
          stats.removed++;
        } catch(e) {
          calUpdateSyncRow_(oldRow._rowNum, { Status: 'deleted' });
        }
      }
    }
    
    try {
      logLoginHistory('CALENDAR_SYNC', opNumber, 
        'مزامنة: ' + stats.added + ' جديد، ' + stats.updated + ' محدّث، ' + 
        stats.removed + ' محذوف', userEmail);
    } catch(e) {}
    
    return {
      status: 'ok',
      operationNumber: opNumber,
      stats: stats,
      conflicts: conflicts
    };
    
  } catch (e) {
    Logger.log('❌ [calAddOperation_] ' + e.toString());
    return { status: 'error', message: e.toString() };
  
  }
}

function calCreateEvent_(cal, title, description, times, color, reminders) {
  var evt = cal.createEvent(title, times.start, times.end, { description: description });
  try { evt.setColor(color); } catch(e) {
    Logger.log('⚠️ setColor فشل عند الإنشاء: ' + e.message);
  }
  reminders.forEach(function(min) {
    try { evt.addPopupReminder(min); } catch(e) {}
  });
  return evt;
}

// ============================================================
// 🗑️ حذف تشغيل كامل
// ============================================================
function calRemoveOperation_(opNumber, userEmail) {
  userEmail = userEmail || Session.getActiveUser().getEmail() || 'unknown';
  try {
    var cal = calGetCalendar_();
    if (!cal) return { status: 'error', message: 'فشل الوصول' };
    
    var rows = calReadSyncRows_();
    var stats = { removed: 0, failed: 0 };
    
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (r.Operation_Number !== String(opNumber).trim()) continue;
      if (r.Status !== 'active') continue;
      try {
        var evt = null;
        try { evt = cal.getEventById(r.Event_ID); } catch(e) {}
        if (evt) evt.deleteEvent();
        calUpdateSyncRow_(r._rowNum, { Status: 'deleted', Synced_By: userEmail });
        stats.removed++;
      } catch(e) {
        calUpdateSyncRow_(r._rowNum, { Status: 'deleted', Synced_By: userEmail });
        stats.failed++;
      }
    }
    return { status: 'ok', stats: stats };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 🧹 دالة تنظيف الأحداث المكررة (شغّلها مرة واحدة)
// ============================================================
function calCleanupAllDuplicates() {
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  Logger.log('🧹 [Cleanup] بدء تنظيف الأحداث المكررة...');
  
  var cal = calGetCalendar_();
  if (!cal) {
    Logger.log('❌ فشل الوصول للتقويم');
    return { status: 'error' };
  }
  
  var sheet = calGetSyncSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    Logger.log('ℹ️ لا توجد صفوف للمزامنة');
    return { status: 'ok', deleted: 0 };
  }
  
  var data = sheet.getRange(2, 1, lastRow - 1, 12).getValues();
  
  // ✅ جمّع حسب (Operation + Movement_Key)
  var map = {};
  var toDelete = [];
  var toDeleteEvents = [];
  
  for (var i = 0; i < data.length; i++) {
    var rowNum = i + 2;
    var op = String(data[i][1] || '').trim();
    var mk = String(data[i][3] || '').trim();
    var status = String(data[i][9] || '').trim();
    var eventId = String(data[i][4] || '').trim();
    
    if (!op) continue;
    if (status === 'deleted') continue;
    
    var key = op + '|' + mk;
    if (!map[key]) {
      map[key] = { rowNum: rowNum, eventId: eventId, ts: data[i][0] };
    } else {
      // ✅ نسخة مكررة — احتفظ بالأحدث، احذف الأقدم
      var existing = map[key];
      var existingTs = existing.ts instanceof Date ? existing.ts.getTime() : 0;
      var currentTs = data[i][0] instanceof Date ? data[i][0].getTime() : 0;
      
      if (currentTs > existingTs) {
        // الحالي أحدث → احذف القديم
        toDelete.push(existing.rowNum);
        if (existing.eventId) toDeleteEvents.push(existing.eventId);
        map[key] = { rowNum: rowNum, eventId: eventId, ts: data[i][0] };
      } else {
        toDelete.push(rowNum);
        if (eventId) toDeleteEvents.push(eventId);
      }
    }
  }
  
  // ✅ احذف صفوف Sync المكررة
  toDelete.sort(function(a, b) { return b - a; });
  toDelete.forEach(function(rn) {
    try { sheet.deleteRow(rn); } catch(e) {}
  });
  
  // ✅ احذف الأحداث المكررة من Calendar
  var deletedEvents = 0;
  toDeleteEvents.forEach(function(eid) {
    try {
      var evt = cal.getEventById(eid);
      if (evt) { evt.deleteEvent(); deletedEvents++; }
    } catch(e) {}
  });
  
  Logger.log('✅ حُذف ' + toDelete.length + ' صف مكرر');
  Logger.log('✅ حُذف ' + deletedEvents + ' حدث من التقويم');
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  
  return {
    status: 'ok',
    deletedRows: toDelete.length,
    deletedEvents: deletedEvents
  };
}

// ============================================================
// 📊 حالة المزامنة
// ============================================================
function calGetOperationStatus_(opNumber) {
  try {
    var rows = calReadSyncRows_();
    var activeCount = 0, deletedCount = 0, events = [];
    
    rows.forEach(function(r) {
      if (r.Operation_Number !== String(opNumber).trim()) return;
      if (r.Status === 'active') {
        activeCount++;
        events.push({
          Movement_Key: r.Movement_Key, Event_ID: r.Event_ID,
          Event_Date: r.Event_Date, Event_Time: r.Event_Time,
          Event_Title: r.Event_Title, Movement_Type: r.Movement_Type
        });
      } else if (r.Status === 'deleted') deletedCount++;
    });
    
    var trips = calGetOperationTrips_(opNumber);
    return {
      status: 'ok', operationNumber: opNumber,
      totalTrips: trips.length, syncedTrips: activeCount,
      deletedTrips: deletedCount,
      isSynced: activeCount > 0 && activeCount === trips.length,
      isPartial: activeCount > 0 && activeCount < trips.length,
      events: events
    };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 🚨 كشف التعارضات
// ============================================================
function calDetectConflicts_(trips) {
  var conflicts = [], byDriver = {}, byPlate = {};
  
  trips.forEach(function(t) {
    var driver = String(t.Main_Driver || '').split('\n')[0].trim();
    var plate = String(t.Plate_Number || '').trim();
    var date = String(t.Date || '').trim();
    var time = String(t.Vehicle_Arrival_Time || '').trim();
    if (!date || !time) return;
    
    if (driver) {
      if (!byDriver[driver]) byDriver[driver] = [];
      byDriver[driver].push({ date: date, time: time, op: t.Operation_Number });
    }
    if (plate) {
      if (!byPlate[plate]) byPlate[plate] = [];
      byPlate[plate].push({ date: date, time: time, op: t.Operation_Number });
    }
  });
  
  function checkList(list, type, name) {
    for (var date in list) {
      var entries = list[date];
      if (entries.length < 2) continue;
      for (var i = 0; i < entries.length; i++) {
        for (var j = i + 1; j < entries.length; j++) {
          var tm1 = calTimeToMin_(entries[i].time);
          var tm2 = calTimeToMin_(entries[j].time);
          if (tm1 === null || tm2 === null) continue;
          if (Math.abs(tm1 - tm2) < CAL_CONFIG.CONFLICT_WINDOW_MIN) {
            conflicts.push({
              type: type, name: name, date: date,
              trip1: entries[i].op + ' (' + entries[i].time + ')',
              trip2: entries[j].op + ' (' + entries[j].time + ')',
              gapMin: Math.abs(tm1 - tm2)
            });
          }
        }
      }
    }
  }
  
  checkList(byDriver, 'driver', 'السائق');
  checkList(byPlate, 'plate', 'اللوحة');
  return conflicts;
}

function calTimeToMin_(timeStr) {
  var m = String(timeStr || '').match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

// ============================================================
// 📖 جلب رحلات التشغيل
// ============================================================
function calGetOperationTrips_(opNumber) {
  try {
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 3) return [];
    
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    var idxOp = m.Operation_Number;
    if (idxOp === undefined) return [];
    
    var out = [];
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      if (v6Text_(r[idxOp]) !== String(opNumber).trim()) continue;
      
      var trip = {};
      Object.keys(m).forEach(function(k) {
        var v = r[m[k]];
        if (k === 'Date') {
          trip[k] = (v instanceof Date)
            ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd')
            : v6Text_(v);
        } else if (k === 'Vehicle_Arrival_Time') {
          trip[k] = calFormatTime_(v);
        } else {
          trip[k] = v;
        }
      });
      trip.Operation_Number = opNumber;
      out.push(trip);
    }
    
    out.sort(function(a, b) {
      return String(a.Date || '').localeCompare(String(b.Date || ''));
    });
    return out;
  } catch(e) {
    Logger.log('❌ [calGetOperationTrips_] ' + e.toString());
    return [];
  }
}

function calFormatTime_(v) {
  if (!v) return '';
  if (v instanceof Date) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'HH:mm');
  }
  var s = String(v).trim();
  var m = s.match(/(\d{1,2}):(\d{2})/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : s;
}

// ============================================================
// 📅 جلب أحداث نطاق زمني
// ============================================================
function calGetEventsForRange_(fromDate, toDate, filters) {
  try {
    filters = filters || {};
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 3) return { status: 'ok', events: [], total: 0 };
    
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    var idxOp = m.Operation_Number;
    var idxDate = m.Date;
    var idxType = m.Movement_Type;
    
    var fromMs = fromDate ? new Date(fromDate).setHours(0,0,0,0) : null;
    var toMs = toDate ? new Date(toDate).setHours(23,59,59,999) : null;
    var typeFilter = String(filters.movementType || '').trim();
    
    var syncRows = calReadSyncRows_();
    var syncMap = {};
    syncRows.forEach(function(r) {
      if (r.Status === 'active') {
        syncMap[r.Operation_Number + '|' + r.Movement_Key] = r;
      }
    });
    
    var trips = [];
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var op = v6Text_(r[idxOp]);
      if (!op) continue;
      
      var rawDate = r[idxDate];
      var dateStr = '', dateMs = null;
      if (rawDate instanceof Date) {
        dateStr = Utilities.formatDate(rawDate, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        dateMs = rawDate.getTime();
      } else {
        var ds = v6Text_(rawDate).replace(/\//g, '-');
        var dm = ds.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (dm) {
          dateStr = dm[1] + '-' + ('0'+dm[2]).slice(-2) + '-' + ('0'+dm[3]).slice(-2);
          dateMs = new Date(Number(dm[1]), Number(dm[2])-1, Number(dm[3])).getTime();
        }
      }
      if (!dateMs) continue;
      if (fromMs !== null && dateMs < fromMs) continue;
      if (toMs !== null && dateMs > toMs) continue;
      
      var type = v6Text_(r[idxType]);
      if (typeFilter && type !== typeFilter) continue;
      
      var trip = {};
      Object.keys(m).forEach(function(k) { trip[k] = r[m[k]]; });
      trip.Date = dateStr;
      trip.Vehicle_Arrival_Time = calFormatTime_(trip.Vehicle_Arrival_Time);
      
      var key = op + '|' + (v6Text_(trip.Movement_Key) || '');
      var syncInfo = syncMap[key];
      
      trips.push({
        Operation_Number: op,
        Movement_Key: v6Text_(trip.Movement_Key),
        Date: dateStr,
        Time: trip.Vehicle_Arrival_Time || '',
        Movement_Type: type,
        From: v6Text_(trip.From),
        To: v6Text_(trip.To),
        Group_Number: v6Text_(trip.Group_Number),
        Foreign_Agent: v6Text_(trip.Foreign_Agent),
        Umrah_Company: v6Text_(trip.Umrah_Company),
        Main_Driver: v6Text_(trip.Main_Driver).split('\n')[0],
        Plate_Number: v6Text_(trip.Plate_Number),
        Pax_Count: v6Num_(trip.Pax_Count),
        Synced: !!syncInfo,
        Event_ID: syncInfo ? syncInfo.Event_ID : ''
      });
    }
    
    trips.sort(function(a, b) {
      return (a.Date + ' ' + a.Time).localeCompare(b.Date + ' ' + b.Time);
    });
    
    return { status: 'ok', events: trips, total: trips.length };
  } catch(e) {
    return { status: 'error', message: e.toString(), events: [] };
  }
}

// ============================================================
// 📈 إحصائيات المزامنة
// ============================================================
function calGetSyncStats_() {
  try {
    var rows = calReadSyncRows_();
    var active = 0, deleted = 0, uniqueOps = {}, byType = {};
    rows.forEach(function(r) {
      if (r.Status === 'active') {
        active++;
        uniqueOps[r.Operation_Number] = true;
        var t = r.Movement_Type || 'unknown';
        byType[t] = (byType[t] || 0) + 1;
      } else if (r.Status === 'deleted') deleted++;
    });
    return {
      status: 'ok', activeEvents: active, deletedEvents: deleted,
      uniqueOperations: Object.keys(uniqueOps).length, byType: byType
    };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 🌐 واجهات عامة (Public API)
// ============================================================
function calAddOperation(opNumber, groupNumber, userEmail) {
  return calAddOperation_(opNumber, groupNumber, userEmail);
}
function calRemoveOperation(opNumber, userEmail) {
  return calRemoveOperation_(opNumber, userEmail);
}
function calGetOperationStatus(opNumber) {
  return calGetOperationStatus_(opNumber);
}
function calGetEventsForRange(fromDate, toDate, filters) {
  return calGetEventsForRange_(fromDate, toDate, filters);
}
function calGetSyncStats() {
  return calGetSyncStats_();
}
function calGetCalendarId() {
  try {
    var cal = calGetCalendar_();
    return { status: 'ok', calendarId: cal ? cal.getId() : '' };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 🧪 اختبارات
// ============================================================
function testCalendarSync() {
  var opNumber = 'B305';
  Logger.log('🧪 اختبار مزامنة: ' + opNumber);
  var result = calAddOperation_(opNumber, '', 'test@skytouch.com');
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function testCalendarCleanup() {
  return calCleanupAllDuplicates();
}
// ============================================================
// 🧹 حذف كل أحداث التقويم + تنظيف الورقة
// ⚠️ استخدمها مرة واحدة فقط
// ============================================================
function calWipeAllEvents() {
  _requireOwner_();
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  Logger.log('🧹 [Wipe] بدء الحذف الشامل...');
  
  var cal = calGetCalendar_();
  if (!cal) {
    Logger.log('❌ فشل الوصول للتقويم');
    return { status: 'error', message: 'فشل الوصول' };
  }
  
  Logger.log('📅 التقويم: ' + cal.getName());
  Logger.log('🔑 ID: ' + cal.getId());
  
  // ✅ اقرأ الأحداث مباشرة من التقويم (لا من الورقة)
  // ✅ على شكل شرائح 6 أشهر لتجاوز حد Google (250 حدث)
  var now = new Date();
  var totalDeleted = 0;
  var totalFailed = 0;
  
  for (var yearOffset = -3; yearOffset <= 3; yearOffset++) {
    for (var monthStart = 0; monthStart < 12; monthStart += 6) {
      var fromDate = new Date(now.getFullYear() + yearOffset, monthStart, 1);
      var toDate = new Date(now.getFullYear() + yearOffset, monthStart + 6, 1);
      
      try {
        var events = cal.getEvents(fromDate, toDate);
        for (var i = 0; i < events.length; i++) {
          try {
            events[i].deleteEvent();
            totalDeleted++;
          } catch(e) {
            totalFailed++;
          }
        }
      } catch(e) {
        Logger.log('⚠️ فشل شريحة: ' + fromDate.toLocaleDateString('en-GB') + ' → ' + toDate.toLocaleDateString('en-GB'));
      }
    }
  }
  
  Logger.log('🗑️ حُذف ' + totalDeleted + ' حدث من التقويم');
  if (totalFailed) Logger.log('⚠️ فشل حذف ' + totalFailed);
  
  // ✅ امسح كل صفوف Calendar_Sync (البيانات فقط، ليس الورقة)
  try {
    var sheet = calGetSyncSheet_();
    var lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      sheet.getRange(2, 1, lastRow - 1, 12).clearContent();
      Logger.log('🗑️ مُمحيت ' + (lastRow - 1) + ' صف من Calendar_Sync');
    }
  } catch(e) {
    Logger.log('⚠️ فشل مسح الورقة: ' + e.message);
  }
  
  Logger.log('✅ اكتمل الحذف الشامل');
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  
  return {
    status: 'ok',
    deletedEvents: totalDeleted,
    failedEvents: totalFailed
  };
}
// ============================================================
// 🗑️ حذف أحداث تشغيلات محددة بالاسم (آمن — لا يمس غيرها)
// ✏️ عدّل قائمة التشغيلات في الأسفل
// ============================================================
function calDeleteSpecificOperations() {
  _requireOwner_();
  // ✏️ ضع هنا أرقام التشغيلات التي تريد حذف أحداثها
  var targetOps = ['R4', 'B340', 'B341'];
  
  Logger.log('═══════════════════════════════════════');
  Logger.log('🗑️ حذف أحداث: ' + targetOps.join(', '));
  
  var cal = calGetCalendar_();
  if (!cal) return { status: 'error', message: 'فشل الوصول للتقويم' };
  
  // ✅ اقرأ صفوف Calendar_Sync
  var sheet = calGetSyncSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    Logger.log('ℹ️ لا توجد صفوف في Calendar_Sync');
    return { status: 'ok', deletedEvents: 0 };
  }
  
  var data = sheet.getRange(2, 1, lastRow - 1, 12).getValues();
  var deletedEvents = 0;
  var deletedRows = [];
  var notFound = [];
  
  // ✅ ابحث عن كل صف يخص هذه التشغيلات
  for (var i = 0; i < data.length; i++) {
    var op = String(data[i][1] || '').trim();
    if (targetOps.indexOf(op) < 0) continue;
    
    var eventId = String(data[i][4] || '').trim();
    
    // ✅ احذف الحدث من التقويم
    if (eventId) {
      try {
        var evt = cal.getEventById(eventId);
        if (evt) {
          evt.deleteEvent();
          deletedEvents++;
          Logger.log('✅ حُذف حدث: ' + data[i][7] + ' (' + op + ')');
        }
      } catch(e) {
        Logger.log('⚠️ فشل حذف الحدث: ' + e.message);
      }
    }
    
    // ✅ سجّل رقم الصف للحذف
    deletedRows.push(i + 2);
  }
  
  // ✅ تحقق: أي تشغيل لم يُوجد
  targetOps.forEach(function(op) {
    var found = data.some(function(r) { return String(r[1] || '').trim() === op; });
    if (!found) notFound.push(op);
  });
  
  // ✅ احذف الصفوف من Calendar_Sync (من الأسفل للأعلى)
  deletedRows.sort(function(a, b) { return b - a; });
  deletedRows.forEach(function(rn) {
    try { sheet.deleteRow(rn); } catch(e) {}
  });
  
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  Logger.log('🗑️ حُذف ' + deletedEvents + ' حدث من التقويم');
  Logger.log('🗑️ مُمحيت ' + deletedRows.length + ' صف من Calendar_Sync');
  if (notFound.length) {
    Logger.log('⚠️ لم تُوجد تشغيلات: ' + notFound.join(', '));
  }
  Logger.log('═══════════════════════════════════════');
  
  return {
    status: 'ok',
    deletedEvents: deletedEvents,
    deletedRows: deletedRows.length,
    notFound: notFound
  };
}