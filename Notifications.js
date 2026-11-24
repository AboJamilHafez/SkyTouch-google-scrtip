/**
 * ============================================================
 * Notifications.gs — إشعارات الجاهزية التلقائية
 * ============================================================
 * الميزة: فحص دوري للرحلات القادمة → تنبيه عند وجود رحلات
 *         غير جاهزة (بدون سائق / بدون لوحة) قبل الرحلة.
 * 
 * التشغيل:
 * 1. أضف الإعدادات في Lists (انظر الأسفل)
 * 2. شغّل setupReadinessTrigger() مرة واحدة
 * 3. النظام سيعمل تلقائياً كل ساعة
 * 
 * الاعتماديات (من Code.gs):
 * - v6Sheet_(), v6Map_(), v6Text_(), getSettingValue_()
 */

var NOTIF_CONFIG = {
  LOG_SHEET: 'Notifications_Log',
  DEFAULT_RECIPIENTS: 'abojamilomra@gmail.com',
  DEFAULT_HOURS_AHEAD: 12,
  DEFAULT_ENABLED: true,
  RE_NOTIFY_AFTER_HOURS: 6,
  GRACE_MINUTES: 30
};

// ============================================================
// 1. قراءة الإعدادات
// ============================================================
function notifGetSetting_(key, defaultValue) {
  try {
    var v = getSettingValue_(key);
    return (v !== undefined && v !== null && v !== '') ? v : defaultValue;
  } catch(e) {
    return defaultValue;
  }
}

function notifGetRecipients_() {
  var emails = notifGetSetting_('OPERATIONS_NOTIFICATION_EMAILS', NOTIF_CONFIG.DEFAULT_RECIPIENTS);
  return String(emails).split(/[,;\s]+/).map(function(e){ return e.trim(); }).filter(Boolean);
}

function notifIsEnabled_() {
  var v = notifGetSetting_('READINESS_NOTIFICATION_ENABLED', 'TRUE');
  return String(v).toUpperCase() !== 'FALSE';
}

function notifGetHoursAhead_() {
  var v = notifGetSetting_('READINESS_NOTIFICATION_HOURS', NOTIF_CONFIG.DEFAULT_HOURS_AHEAD);
  var n = Number(v);
  return (isFinite(n) && n > 0 && n <= 72) ? n : NOTIF_CONFIG.DEFAULT_HOURS_AHEAD;
}

// ============================================================
// 2. ورقة السجل (لمنع التكرار)
// ============================================================
function notifGetLogSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(NOTIF_CONFIG.LOG_SHEET);
  if (sh) return sh;
  
  sh = ss.insertSheet(NOTIF_CONFIG.LOG_SHEET);
  var headers = ['Timestamp', 'Trip_Key', 'Operation_Number', 'Date', 'Time', 'Missing_Items', 'Recipients', 'Status', 'Notes'];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  sh.getRange(1, 1, 1, headers.length)
    .setFontWeight('bold').setBackground('#8B5CF6').setFontColor('#FFFFFF').setHorizontalAlignment('center');
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 150);
  sh.setColumnWidth(2, 220);
  sh.setColumnWidth(3, 100);
  sh.setColumnWidth(4, 100);
  sh.setColumnWidth(5, 70);
  sh.setColumnWidth(6, 150);
  sh.setColumnWidth(7, 250);
  sh.setColumnWidth(8, 90);
  sh.setColumnWidth(9, 200);
  return sh;
}

function notifWasNotifiedRecently_(tripKey, withinHours) {
  try {
    var sh = notifGetLogSheet_();
    var lastRow = sh.getLastRow();
    if (lastRow < 2) return false;
    
    var cutoffMs = Date.now() - (withinHours * 60 * 60 * 1000);
    var data = sh.getRange(2, 1, lastRow - 1, 9).getValues();
    
    for (var i = data.length - 1; i >= 0; i--) {
      var ts = data[i][0];
      var key = String(data[i][1] || '').trim();
      if (key !== tripKey) continue;
      if (!(ts instanceof Date)) continue;
      if (ts.getTime() >= cutoffMs) return true;
    }
    return false;
  } catch(e) {
    return false;
  }
}

function notifLogSent_(row) {
  try {
    var sh = notifGetLogSheet_();
    sh.appendRow([
      new Date(),
      row.tripKey || '',
      row.operationNumber || '',
      row.date || '',
      row.time || '',
      row.missing || '',
      row.recipients || '',
      row.status || 'sent',
      row.notes || ''
    ]);
  } catch(e) {
    Logger.log('⚠️ [notifLogSent_] ' + e.toString());
  }
}

// ============================================================
// 3. الدالة الرئيسية — يفحص ويُرسل
// ============================================================
function checkAndNotifyReadiness() {
  try {
    if (!notifIsEnabled_()) {
      Logger.log('ℹ️ [Readiness] الإشعارات معطلة من الإعدادات');
      return { status: 'disabled' };
    }
    
    var hoursAhead = notifGetHoursAhead_();
    var recipients = notifGetRecipients_();
    if (!recipients.length) {
      Logger.log('⚠️ [Readiness] لا يوجد مستلمون');
      return { status: 'no_recipients' };
    }
    
    Logger.log('🔍 [Readiness] فحص ' + hoursAhead + ' ساعة قادمة...');
    var notReady = notifGetUpcomingNotReadyTrips_(hoursAhead);
    Logger.log('📊 [Readiness] رحلات غير جاهزة: ' + notReady.length);
    
    // فلترة المكررة
    var toNotify = [];
    notReady.forEach(function(t) {
      var key = t.Operation_Number + '|' + t.Date + '|' + t.Vehicle_Arrival_Time;
      if (!notifWasNotifiedRecently_(key, NOTIF_CONFIG.RE_NOTIFY_AFTER_HOURS)) {
        t._tripKey = key;
        toNotify.push(t);
      }
    });
    
    Logger.log('📤 [Readiness] سيتم إشعار: ' + toNotify.length + ' من ' + notReady.length);
    
    if (!toNotify.length) {
      return { status: 'ok', total: notReady.length, sent: 0, message: 'لا يوجد جديد' };
    }
    
    // حد أقصى في الإيميل
    var toSend = toNotify.slice(0, NOTIF_CONFIG.MAX_TRIPS_IN_EMAIL || 30);
    
    var subject = '⚠️ تنبيه: ' + toSend.length + ' رحلة غير جاهزة خلال ' + hoursAhead + ' ساعة';
    var html = notifBuildReadinessEmail_(toSend, hoursAhead);
    
    var sent = notifSendEmail_(subject, html, recipients);
    
    // سجل
    toSend.forEach(function(t) {
      notifLogSent_({
        tripKey: t._tripKey,
        operationNumber: t.Operation_Number,
        date: t.Date,
        time: t.Vehicle_Arrival_Time,
        missing: notifGetMissingText_(t),
        recipients: recipients.join(','),
        status: sent ? 'sent' : 'failed'
      });
    });
    
    return {
      status: sent ? 'ok' : 'failed',
      totalChecked: notReady.length,
      sent: toSend.length
    };
  } catch(e) {
    Logger.log('❌ [checkAndNotifyReadiness] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 4. جلب الرحلات غير الجاهزة
// ============================================================
function notifGetUpcomingNotReadyTrips_(hoursAhead) {
  try {
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 3) return [];
    
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    var now = new Date();
    var cutoffMs = now.getTime() + (hoursAhead * 60 * 60 * 1000);
    var graceMs = NOTIF_CONFIG.GRACE_MINUTES * 60 * 1000;
    var tz = Session.getScriptTimeZone();
    
    var idxOp = m.Operation_Number;
    var idxDate = m.Date;
    var idxTime = m.Vehicle_Arrival_Time;
    var idxDriver = m.Main_Driver;
    var idxPlate = m.Plate_Number;
    var idxType = m.Movement_Type;
    var idxFrom = m.From;
    var idxTo = m.To;
    var idxGroup = m.Group_Number;
    var idxExec = m.Execution_Status;
    
    var results = [];
    
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var op = v6Text_(r[idxOp]);
      if (!op) continue;
      
      // تجاهل المكتملة
      var execStatus = v6Text_(r[idxExec]);
      if (/تم التنفيذ|منفذ|مكتمل|منجز|ملغي|ملغى|cancelled/i.test(execStatus)) continue;
      
      // التاريخ
      var rawDate = r[idxDate];
      var dateStr = '';
      if (rawDate instanceof Date) {
        dateStr = Utilities.formatDate(rawDate, tz, 'yyyy-MM-dd');
      } else {
        var ds = v6Text_(rawDate).replace(/\//g, '-');
        var dm = ds.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (dm) dateStr = dm[1] + '-' + ('0'+dm[2]).slice(-2) + '-' + ('0'+dm[3]).slice(-2);
      }
      if (!dateStr) continue;
      
      // الوقت
      var timeStr = v6Text_(r[idxTime]);
      var tm = timeStr.match(/(\d{1,2}):(\d{2})/);
      var hour = tm ? Number(tm[1]) : 0;
      var minute = tm ? Number(tm[2]) : 0;
      
      var dateParts = dateStr.split('-');
      var tripDate = new Date(Number(dateParts[0]), Number(dateParts[1])-1, Number(dateParts[2]), hour, minute, 0);
      var tripMs = tripDate.getTime();
      
      // تجاهل ما فات أكثر من grace
      if (tripMs < now.getTime() - graceMs) continue;
      // تجاهل ما بعد النطاق
      if (tripMs > cutoffMs) continue;
      
      // الجاهزية
      var driver = v6Text_(r[idxDriver]).split('\n')[0].trim();
      var plate = v6Text_(r[idxPlate]);
      var hasDriver = driver && driver !== 'TBA' && driver !== '---';
      var hasPlate = plate && plate !== '' && plate !== '---';
      
      if (hasDriver && hasPlate) continue;
      
      var missing = [];
      if (!hasDriver) missing.push('السائق');
      if (!hasPlate) missing.push('اللوحة');
      
      results.push({
        Operation_Number: op,
        Group_Number: v6Text_(r[idxGroup]),
        Date: dateStr,
        Vehicle_Arrival_Time: timeStr,
        _tripDate: tripDate,
        _hoursUntil: (tripMs - now.getTime()) / (60*60*1000),
        Movement_Type: v6Text_(r[idxType]),
        From: v6Text_(r[idxFrom]),
        To: v6Text_(r[idxTo]),
        Main_Driver: driver,
        Plate_Number: plate,
        _missing: missing
      });
    }
    
    results.sort(function(a, b) {
      return a._tripDate.getTime() - b._tripDate.getTime();
    });
    
    return results;
  } catch(e) {
    Logger.log('❌ [notifGetUpcomingNotReadyTrips_] ' + e.toString());
    return [];
  }
}

// ============================================================
// 5. بناء الإيميل
// ============================================================
function notifGetMissingText_(trip) {
  if (!trip._missing || !trip._missing.length) return '';
  return trip._missing.join(' + ');
}

function notifBuildReadinessEmail_(trips, hoursAhead) {
  var rows = '';
  trips.forEach(function(t, i) {
    var missingText = notifGetMissingText_(t);
    var missingColor = t._missing.length === 2 ? '#DC2626' : '#F59E0B';
    var icon = t._missing.length === 2 ? '🔴' : '🟡';
    
    var hoursText = '';
    if (t._hoursUntil < 1) hoursText = 'أقل من ساعة';
    else if (t._hoursUntil < 24) hoursText = 'بعد ' + Math.round(t._hoursUntil) + ' ساعة';
    else hoursText = 'بعد ' + Math.round(t._hoursUntil / 24) + ' يوم';
    
    rows += '<tr>' +
      '<td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:800;color:#0A6E8A;">' + (i+1) + '</td>' +
      '<td style="padding:10px;border-bottom:1px solid #e2e8f0;font-weight:900;color:#0A6E8A;font-family:Courier New,monospace;">' + t.Operation_Number + '</td>' +
      '<td style="padding:10px;border-bottom:1px solid #e2e8f0;font-weight:700;">' + t.Date + '</td>' +
      '<td style="padding:10px;border-bottom:1px solid #e2e8f0;font-weight:800;color:#005f73;font-family:Courier New,monospace;direction:ltr;">' + (t.Vehicle_Arrival_Time || '—') + '</td>' +
      '<td style="padding:10px;border-bottom:1px solid #e2e8f0;font-size:12px;">' + (t.Movement_Type || '—') + '</td>' +
      '<td style="padding:10px;border-bottom:1px solid #e2e8f0;font-size:12px;">' + (t.From || '') + ' ← ' + (t.To || '') + '</td>' +
      '<td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:center;">' +
        '<span style="background:' + missingColor + ';color:#fff;padding:3px 10px;border-radius:100px;font-weight:800;font-size:11px;display:inline-block;">' + icon + ' ' + missingText + '</span>' +
      '</td>' +
      '<td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:center;color:#64748b;font-weight:700;font-size:11.5px;">' + hoursText + '</td>' +
    '</tr>';
  });
  
  var totalMissing = trips.filter(function(t) { return t._missing.length === 2; }).length;
  var partialMissing = trips.length - totalMissing;
  
  return '<div dir="rtl" style="font-family:Tajawal,Arial,sans-serif;background:#f1f5f9;padding:20px;">' +
      '<div style="max-width:960px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.08);">' +
        
        '<div style="background:linear-gradient(135deg,#0A6E8A,#07526D);padding:24px 28px;color:#fff;">' +
          '<h1 style="margin:0 0 6px;font-size:22px;font-weight:900;">⚠️ تنبيه جاهزية الرحلات</h1>' +
          '<p style="margin:0;opacity:0.85;font-size:13px;">رحلات غير جاهزة خلال الـ ' + hoursAhead + ' ساعة القادمة</p>' +
        '</div>' +
        
        '<div style="padding:20px 28px;background:linear-gradient(135deg,#FFF7ED,#FEF2F2);border-bottom:1px solid #e2e8f0;">' +
          '<div style="display:flex;gap:20px;flex-wrap:wrap;">' +
            '<div style="flex:1;text-align:center;min-width:120px;">' +
              '<div style="font-size:32px;font-weight:900;color:#DC2626;">' + totalMissing + '</div>' +
              '<div style="font-size:12px;color:#64748b;font-weight:700;">بدون سائق ولوحة</div>' +
            '</div>' +
            '<div style="flex:1;text-align:center;min-width:120px;">' +
              '<div style="font-size:32px;font-weight:900;color:#F59E0B;">' + partialMissing + '</div>' +
              '<div style="font-size:12px;color:#64748b;font-weight:700;">ناقصة جزئياً</div>' +
            '</div>' +
            '<div style="flex:1;text-align:center;min-width:120px;">' +
              '<div style="font-size:32px;font-weight:900;color:#0A6E8A;">' + trips.length + '</div>' +
              '<div style="font-size:12px;color:#64748b;font-weight:700;">إجمالي التنبيهات</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        
        '<div style="padding:20px 28px;overflow-x:auto;">' +
          '<table style="width:100%;border-collapse:collapse;font-size:13px;">' +
            '<thead><tr style="background:#0A6E8A;color:#fff;">' +
              '<th style="padding:10px;font-size:11px;">#</th>' +
              '<th style="padding:10px;font-size:11px;">التشغيل</th>' +
              '<th style="padding:10px;font-size:11px;">التاريخ</th>' +
              '<th style="padding:10px;font-size:11px;">الوقت</th>' +
              '<th style="padding:10px;font-size:11px;">النوع</th>' +
              '<th style="padding:10px;font-size:11px;">المسار</th>' +
              '<th style="padding:10px;font-size:11px;">الناقص</th>' +
              '<th style="padding:10px;font-size:11px;">متى</th>' +
            '</tr></thead>' +
            '<tbody>' + rows + '</tbody>' +
          '</table>' +
        '</div>' +
        
        '<div style="padding:16px 28px 24px;text-align:center;background:#f8fafc;border-top:1px solid #e2e8f0;">' +
          '<a href="https://calendar.google.com" style="display:inline-block;background:linear-gradient(135deg,#0A6E8A,#0A8BA8);color:#fff;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:800;font-size:13px;">🗓️ فتح Google Calendar</a>' +
          '<p style="margin:14px 0 0;font-size:11px;color:#94a3b8;">إشعار تلقائي من نظام SkyTouch Operations — يعمل كل ساعة</p>' +
        '</div>' +
        
      '</div>' +
    '</div>';
}

function notifSendEmail_(subject, htmlBody, recipients) {
  try {
    MailApp.sendEmail({
      to: recipients.join(','),
      subject: subject,
      htmlBody: htmlBody,
      name: 'SkyTouch Notifications'
    });
    Logger.log('✅ [notifSendEmail_] تم الإرسال إلى: ' + recipients.join(','));
    return true;
  } catch(e) {
    Logger.log('❌ [notifSendEmail_] ' + e.toString());
    return false;
  }
}

// ============================================================
// 6. الإعداد — يُشغَّل مرة واحدة
// ============================================================
function setupReadinessTrigger() {
  try {
    // حذف الـ triggers القديمة
    var triggers = ScriptApp.getProjectTriggers();
    var removed = 0;
    triggers.forEach(function(t) {
      if (t.getHandlerFunction() === 'checkAndNotifyReadiness') {
        ScriptApp.deleteTrigger(t);
        removed++;
      }
    });
    
    // إنشاء trigger جديد كل ساعة
    ScriptApp.newTrigger('checkAndNotifyReadiness')
      .timeBased()
      .everyHours(1)
      .create();
    
    Logger.log('✅ [setupReadinessTrigger] تم إنشاء trigger كل ساعة (حُذف ' + removed + ' قديم)');
    
    // تشغيل فوري للاختبار
    var result = checkAndNotifyReadiness();
    Logger.log('📊 نتيجة الاختبار: ' + JSON.stringify(result));
    
    return {
      status: 'ok',
      message: 'تم الإعداد بنجاح — سيعمل كل ساعة',
      testResult: result
    };
  } catch(e) {
    Logger.log('❌ [setupReadinessTrigger] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

function removeReadinessTrigger() {
  try {
    var triggers = ScriptApp.getProjectTriggers();
    var count = 0;
    triggers.forEach(function(t) {
      if (t.getHandlerFunction() === 'checkAndNotifyReadiness') {
        ScriptApp.deleteTrigger(t);
        count++;
      }
    });
    Logger.log('🗑️ [removeReadinessTrigger] حُذف ' + count + ' trigger');
    return { status: 'ok', removed: count };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

function testReadinessCheck() {
  var result = checkAndNotifyReadiness();
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}
function sendTelegramMessage(message) {
  var botToken = 'ضع_التوكن_هنا'; // استخدم PropertiesService للأمان
  var chatId = 'ضع_معرف_المحادثة_هنا';
  var url = 'https://api.telegram.org/bot' + botToken + '/sendMessage';
  var payload = {
    'chat_id': chatId,
    'text': message,
    'parse_mode': 'HTML'
  };
  UrlFetchApp.fetch(url, {
    'method': 'post',
    'payload': payload
  });
}
function sendSlackNotification(message) {
  var webhookUrl = 'ضع_رابط_الويب_هوك_هنا';
  var payload = JSON.stringify({ 'text': message });
  UrlFetchApp.fetch(webhookUrl, {
    'method': 'post',
    'contentType': 'application/json',
    'payload': payload
  });
}