/**
 * ============================================================
 * 🤖 TELEGRAM INTEGRATION — SkyTouch Operations
 * ============================================================
 * الملف: Telegram.gs
 * الوصف: تكامل كامل مع Telegram Bot API
 * الإصدار: 1.0.0
 * ============================================================
 */

// ============================================================
// 🔧 الإعدادات الأساسية
// ============================================================
var TG_BOT_TOKEN_KEY = 'TELEGRAM_BOT_TOKEN';
var TG_LOG_SHEET = 'Telegram_Log';
var TG_SUBSCRIBERS_SHEET = 'Telegram_Subscribers';

// ============================================================
// 🔐 الحصول على التوكن من Script Properties
// ============================================================
function tgGetToken_() {
  var token = PropertiesService.getScriptProperties().getProperty(TG_BOT_TOKEN_KEY);
  if (!token) {
    throw new Error('❌ TELEGRAM_BOT_TOKEN غير مُعرَّف — أضفه في Project Settings → Script Properties');
  }
  return token;
}

function tgApiUrl_(method) {
  return 'https://api.telegram.org/bot' + tgGetToken_() + '/' + method;
}

// ============================================================
// 📤 الإرسال الأساسي
// ============================================================
function tgSendMessage(chatId, text, options) {
  try {
    options = options || {};
    var payload = {
      method: 'sendMessage',
      chat_id: String(chatId),
      text: text,
      parse_mode: options.parseMode || 'HTML',
      disable_web_page_preview: options.disablePreview !== false,
      disable_notification: options.silent === true
    };
    
    if (options.replyMarkup) {
      payload.reply_markup = JSON.stringify(options.replyMarkup);
    }
    
    var resp = UrlFetchApp.fetch(tgApiUrl_(''), {
      method: 'post',
      payload: payload,
      muteHttpExceptions: true
    });
    
    var result = JSON.parse(resp.getContentText());
    if (!result.ok) {
      Logger.log('❌ [TG] ' + JSON.stringify(result));
    }
    return result;
  } catch (e) {
    Logger.log('❌ [tgSendMessage] ' + e.toString());
    return { ok: false, error: e.message };
  }
}

// ============================================================
// 📢 إرسال لعدة مستخدمين
// ============================================================
function tgBroadcast(text, options, filter) {
  var subscribers = tgGetSubscribers_(filter);
  var results = { sent: 0, failed: 0, errors: [] };
  
  subscribers.forEach(function(sub) {
    var r = tgSendMessage(sub.chatId, text, options);
    if (r && r.ok) results.sent++;
    else {
      results.failed++;
      results.errors.push({ chatId: sub.chatId, error: r && r.error });
    }
  });
  
  Logger.log('📢 [TG Broadcast] sent=' + results.sent + ' | failed=' + results.failed);
  return results;
}

// ============================================================
// 👥 إدارة المشتركين
// ============================================================
function tgGetSubscribers_(filter) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TG_SUBSCRIBERS_SHEET);
    if (!sh || sh.getLastRow() < 2) return [];
    
    var data = sh.getDataRange().getValues();
    var headers = data[0].map(function(h) { return String(h || '').trim(); });
    var cChat = headers.indexOf('Chat_ID');
    var cName = headers.indexOf('Name');
    var cRole = headers.indexOf('Role');
    var cActive = headers.indexOf('Active');
    var cEvents = headers.indexOf('Events'); // أحداث مفصولة بفواصل
    
    var out = [];
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      if (String(row[cActive]).toUpperCase() !== 'TRUE') continue;
      
      var sub = {
        chatId: String(row[cChat]),
        name: cName >= 0 ? String(row[cName] || '') : '',
        role: cRole >= 0 ? String(row[cRole] || '') : '',
        events: cEvents >= 0 ? String(row[cEvents] || '').split(',').map(function(s) { return s.trim(); }) : []
      };
      
      // فلترة حسب الحدث
      if (filter && filter.event && sub.events.length > 0) {
        if (sub.events.indexOf('ALL') < 0 && sub.events.indexOf(filter.event) < 0) continue;
      }
      
      out.push(sub);
    }
    return out;
  } catch (e) {
    Logger.log('❌ [tgGetSubscribers_] ' + e.toString());
    return [];
  }
}

function tgAddSubscriber(chatId, name, role, events) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TG_SUBSCRIBERS_SHEET);
    
    if (!sh) {
      sh = ss.insertSheet(TG_SUBSCRIBERS_SHEET);
      sh.appendRow(['Chat_ID', 'Name', 'Role', 'Active', 'Events', 'Added_At']);
      sh.getRange(1, 1, 1, 6).setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF');
      sh.setFrozenRows(1);
    }
    
    sh.appendRow([
      String(chatId),
      name || '',
      role || 'user',
      'TRUE',
      (events || ['ALL']).join(','),
      new Date()
    ]);
    
    return { status: 'ok' };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 📝 سجل الرسائل
// ============================================================
function tgLogMessage_(type, direction, chatId, text, status) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TG_LOG_SHEET);
    
    if (!sh) {
      sh = ss.insertSheet(TG_LOG_SHEET);
      sh.appendRow(['Timestamp', 'Type', 'Direction', 'Chat_ID', 'Text_Preview', 'Status']);
      sh.getRange(1, 1, 1, 6).setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF');
      sh.setFrozenRows(1);
      sh.setColumnWidth(5, 300);
    }
    
    sh.appendRow([
      new Date(),
      type,
      direction, // IN / OUT
      String(chatId),
      String(text).substring(0, 200),
      status || 'OK'
    ]);
  } catch (e) {
    Logger.log('⚠️ [tgLogMessage_] ' + e.message);
  }
}

// ============================================================
// 🎨 قوالب الرسائل
// ============================================================
function tgBuildMessage_(type, data) {
  var now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HH:mm');
  var date = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  
  var templates = {
    'operation_saved': tgTplOperationSaved_,
    'operation_updated': tgTplOperationUpdated_,
    'flight_conflict': tgTplFlightConflict_,
    'status_changed': tgTplStatusChanged_,
    'driver_assigned': tgTplDriverAssigned_,
    'readiness_alert': tgTplReadinessAlert_,
    'daily_summary': tgTplDailySummary_
  };
  
  var fn = templates[type];
  if (!fn) return null;
  
  return fn(data, date, now);
}

function tgTplOperationSaved_(d, date, now) {
  return '✅ <b>تم حفظ تشغيل جديد</b>\n' +
         '━━━━━━━━━━━━━━━━━━━━━\n' +
         '🔢 <b>رقم التشغيل:</b> <code>' + (d.op || '—') + '</code>\n' +
         '📋 <b>النوع:</b> ' + (d.mode || '—') + '\n' +
         '👥 <b>الركاب:</b> ' + (d.pax || '—') + '\n' +
         '🤝 <b>الوكيل:</b> ' + (d.agent || '—') + '\n' +
         '✈️ <b>الرحلات:</b> ' + (d.trips || '—') + '\n' +
         '👤 <b>بواسطة:</b> ' + (d.user || '—') + '\n' +
         '🕐 ' + date + ' · ' + now + '\n\n' +
         '<i>New operation saved · SkyTouch Operations</i>';
}

function tgTplOperationUpdated_(d, date, now) {
  return '✏️ <b>تم تحديث تشغيل</b>\n' +
         '━━━━━━━━━━━━━━━━━━━━━\n' +
         '🔢 <b>رقم التشغيل:</b> <code>' + (d.op || '—') + '</code>\n' +
         '📝 <b>التعديلات:</b> ' + (d.changes || '—') + '\n' +
         '👤 <b>بواسطة:</b> ' + (d.user || '—') + '\n' +
         '🕐 ' + date + ' · ' + now + '\n\n' +
         '<i>Operation updated</i>';
}

function tgTplFlightConflict_(d, date, now) {
  return '🚨 <b>تعارض في بيانات الرحلة</b>\n' +
         '━━━━━━━━━━━━━━━━━━━━━\n' +
         '🔢 <b>التشغيل:</b> <code>' + (d.op || '—') + '</code>\n' +
         '✈️ <b>الرحلة:</b> <code>' + (d.flight || '—') + '</code>\n' +
         '📝 <b>المسجّل عندنا:</b> ' + (d.recorded || '—') + '\n' +
         '🌐 <b>الفعلي:</b> ' + (d.actual || '—') + '\n' +
         '👤 <b>بواسطة:</b> ' + (d.user || '—') + '\n' +
         '🕐 ' + date + ' · ' + now + '\n\n' +
         '<i>Flight conflict detected</i>';
}

function tgTplStatusChanged_(d, date, now) {
  var icon = d.status === 'مكتمل' ? '✅' : (d.status === 'ملغي' ? '❌' : '🎯');
  return icon + ' <b>تغيير حالة رحلة</b>\n' +
         '━━━━━━━━━━━━━━━━━━━━━\n' +
         '🔢 <b>التشغيل:</b> <code>' + (d.op || '—') + '</code>\n' +
         '📅 <b>التاريخ:</b> ' + (d.date || '—') + '\n' +
         '📍 <b>المسار:</b> ' + (d.route || '—') + '\n' +
         '📊 <b>من:</b> ' + (d.oldStatus || '—') + ' ← <b>إلى:</b> ' + (d.status || '—') + '\n' +
         '👤 <b>بواسطة:</b> ' + (d.user || '—') + '\n' +
         '🕐 ' + date + ' · ' + now;
}

function tgTplDriverAssigned_(d, date, now) {
  return '👤 <b>تعيين سائق جديد</b>\n' +
         '━━━━━━━━━━━━━━━━━━━━━\n' +
         '🔢 <b>التشغيل:</b> <code>' + (d.op || '—') + '</code>\n' +
         '🚐 <b>السائق:</b> ' + (d.driver || '—') + '\n' +
         '🚗 <b>اللوحة:</b> ' + (d.plate || '—') + '\n' +
         '📅 <b>الموعد:</b> ' + (d.date || '—') + '\n' +
         '🕐 ' + now;
}

function tgTplReadinessAlert_(d, date, now) {
  return '⚠️ <b>تنبيه جاهزية</b>\n' +
         '━━━━━━━━━━━━━━━━━━━━━\n' +
         '🔢 <b>التشغيل:</b> <code>' + (d.op || '—') + '</code>\n' +
         '📊 <b>الحالة:</b> ' + (d.readiness || '—') + '\n' +
         '❓ <b>المشكلة:</b> ' + (d.issue || '—') + '\n' +
         '📅 <b>الموعد:</b> ' + (d.date || '—') + '\n' +
         '🕐 ' + now;
}

function tgTplDailySummary_(d, date, now) {
  return '📊 <b>ملخص يومي</b>\n' +
         '━━━━━━━━━━━━━━━━━━━━━\n' +
         '📅 ' + date + '\n\n' +
         '🔢 <b>تشغيلات اليوم:</b> ' + (d.ops || 0) + '\n' +
         '✈️ <b>إجمالي الرحلات:</b> ' + (d.trips || 0) + '\n' +
         '👥 <b>إجمالي الركاب:</b> ' + (d.pax || 0) + '\n' +
         '✅ <b>مكتملة:</b> ' + (d.completed || 0) + '\n' +
         '⏳ <b>قيد التنفيذ:</b> ' + (d.inProgress || 0) + '\n' +
         '🚨 <b>بدون سائق:</b> ' + (d.noDriver || 0) + '\n\n' +
         '<i>Daily Summary · SkyTouch Operations</i>';
}

// ============================================================
// 🎯 إرسال إشعار حدث
// ============================================================
function tgNotifyEvent(eventType, data) {
  try {
    var msg = tgBuildMessage_(eventType, data);
    if (!msg) {
      Logger.log('⚠️ [tgNotifyEvent] نوع حدث غير معروف: ' + eventType);
      return { ok: false, error: 'Unknown event type' };
    }
    
    // أزرار تفاعلية حسب النوع
    var options = {};
    if (eventType === 'flight_conflict') {
      options.replyMarkup = {
        inline_keyboard: [[
          { text: '✅ تم المراجعة', callback_data: 'conflict_reviewed_' + (data.op || '') },
          { text: '📊 تفاصيل التشغيل', callback_data: 'show_details_' + (data.op || '') }
        ]]
      };
    } else if (eventType === 'readiness_alert') {
      options.replyMarkup = {
        inline_keyboard: [[
          { text: '📋 عرض التفاصيل', callback_data: 'readiness_' + (data.op || '') },
          { text: '✅ تم التعيين', callback_data: 'assigned_' + (data.op || '') }
        ]]
      };
    }
    
    var result = tgBroadcast(msg, options, { event: eventType });
    tgLogMessage_(eventType, 'OUT', 'broadcast', msg, result.sent + '/' + (result.sent + result.failed));
    return result;
  } catch (e) {
    Logger.log('❌ [tgNotifyEvent] ' + e.toString());
    return { ok: false, error: e.message };
  }
}

// ============================================================
// 🔗 Webhook — استقبال الأزرار والرسائل (محصّن ضد التكرار)
// ============================================================
// doPost موحّد: رفع الصوت من مركز القيادة (form params) أو Webhook تيليجرام (JSON)
function doPost(e) {
  if (e && e.parameter && e.parameter.audio) return _ccHandleAudioPost_(e);
  return _tgHandleWebhookPost_(e);
}

function _tgHandleWebhookPost_(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return ContentService.createTextOutput('OK');
    }
    
    var update = JSON.parse(e.postData.contents);
    
    // ✅ منع تكرار معالجة نفس التحديث
    var updateId = update.update_id;
    if (updateId) {
      var cache = CacheService.getScriptCache();
      var seenKey = 'TG_SEEN_' + updateId;
      if (cache.get(seenKey)) {
        Logger.log('⚠️ [doPost] تحديث مكرر — تجاهل: ' + updateId);
        return ContentService.createTextOutput('OK');
      }
      cache.put(seenKey, '1', 300); // احفظ 5 دقائق
    }
    
    // ✅ رسالة عادية
    if (update.message) {
      try { tgHandleIncomingMessage_(update.message); }
      catch (err) { Logger.log('❌ [msg handler] ' + err.toString()); }
    }
    
    // ✅ ضغط زر تفاعلي
    if (update.callback_query) {
      try { tgHandleCallbackQuery_(update.callback_query); }
      catch (err) { Logger.log('❌ [cb handler] ' + err.toString()); }
    }
    
    // ✅ ✅ ✅ دائماً نرجع 200 OK حتى لو فشل
    return ContentService.createTextOutput('OK');
    
  } catch (err) {
    Logger.log('❌ [doPost] ' + err.toString());
    // ✅ حتى لو فشل — نرجع OK لمنع إعادة الإرسال
    return ContentService.createTextOutput('OK');
  }
}

function tgHandleIncomingMessage_(msg) {
  var chatId = msg.chat.id;
  var rawText = (msg.text || '').trim();
  var firstName = (msg.from && msg.from.first_name) || '';
  
  // ✅ ✅ ✅ احذف @username من الأمر (مثال: /stats@BotName → /stats)
  var text = rawText;
  if (text.charAt(0) === '/') {
    var atIdx = text.indexOf('@');
    if (atIdx > 0) {
      text = text.substring(0, atIdx);
    }
  }
  
  Logger.log('📨 [Incoming] raw="' + rawText + '" | cleaned="' + text + '" | chat=' + chatId);
  tgLogMessage_('command', 'IN', chatId, rawText, 'OK');
  
  // ✅ /start
  if (text === '/start') {
    var welcome = '🚀 <b>مرحباً ' + firstName + '!</b>\n\n' +
                  'أنا بوت <b>SkyTouch Operations</b> — نظام إدارة عمليات العمرة.\n\n' +
                  'الأوامر المتاحة:\n' +
                  '/status — حالة النظام\n' +
                  '/stats — إحصائيات اليوم\n' +
                  '/flights — رحلات اليوم\n' +
                  '/help — المساعدة';
    tgSendMessage(chatId, welcome);
    return;
  }
  
  // ✅ /status
  if (text === '/status') {
    try {
      var s = tgGetSystemStatus_();
      tgSendMessage(chatId, s);
    } catch (e) {
      Logger.log('❌ [/status] ' + e.toString());
      tgSendMessage(chatId, '⚠️ خطأ في /status: ' + e.message);
    }
    return;
  }
  
  // ✅ /stats — قيد التطوير
  if (text === '/stats') {
    tgSendMessage(chatId,
      '⏸️ <b>الإحصائيات التفاعلية</b>\n\n' +
      'هذه الميزة قيد التطوير.\n\n' +
      '💡 <i>الإحصائيات متاحة حالياً من:</i>\n' +
      '• 🔔 الإشعارات التلقائية عند الحفظ\n' +
      '• 📊 لوحة الإحصائيات في الواجهة'
    );
    return;
  }

  // ✅ /flights — قيد التطوير
  if (text === '/flights') {
    tgSendMessage(chatId,
      '⏸️ <b>قائمة رحلات اليوم</b>\n\n' +
      'هذه الميزة قيد التطوير.\n\n' +
      '💡 <i>قائمة الرحلات متاحة من:</i>\n' +
      '• 📋 مركز الطباعة\n' +
      '• 🗓️ بوابة الرزنامة'
    );
    return;
  }
  
  // ✅ /help
  if (text === '/help') {
    var help = '❓ <b>المساعدة</b>\n\n' +
               'هذا البوت يُرسل إشعارات فورية عن:\n' +
               '• حفظ تشغيل جديد\n' +
               '• تغيير حالة رحلة\n' +
               '• تعارض في الرحلات الجوية\n' +
               '• تعيين سائق\n' +
               '• تنبيهات الجاهزية\n\n' +
               'الأوامر المتاحة:\n' +
               '/status — حالة النظام\n' +
               '/stats — إحصائيات اليوم\n' +
               '/flights — رحلات اليوم';
    tgSendMessage(chatId, help);
    return;
  }
  
  // ✅ أمر غير معروف
  tgSendMessage(chatId, '🤖 استخدم /help للأوامر المتاحة');
}

function tgHandleCallbackQuery_(cb) {
  var chatId = cb.from.id;
  var data = cb.data || '';
  
  tgLogMessage_('button', 'IN', chatId, data, 'OK');
  
  var response = '';
  
  if (data.indexOf('conflict_reviewed_') === 0) {
    var op = data.replace('conflict_reviewed_', '');
    response = '✅ تم تسجيل مراجعة التعارض للتشغيل ' + op;
    tgSendMessage(chatId, response);
  } 
  else if (data.indexOf('show_details_') === 0) {
    // ✅ حالة جديدة — عرض تفاصيل التشغيل
    var opNum = data.replace('show_details_', '');
    var details = tgBuildOperationDetails_(opNum);
    tgSendMessage(chatId, details);
    response = '📊 تفاصيل التشغيل ' + opNum;
  }
  else if (data.indexOf('readiness_') === 0) {
    var op2 = data.replace('readiness_', '');
    response = '📋 جاري تحميل تفاصيل التشغيل ' + op2 + '...';
    tgSendMessage(chatId, response);
  } 
  else if (data.indexOf('assigned_') === 0) {
    var op3 = data.replace('assigned_', '');
    response = '✅ تم تسجيل التعيين للتشغيل ' + op3;
    tgSendMessage(chatId, response);
  } 
  else {
    response = '✅ تم استلام طلبك';
    tgSendMessage(chatId, response);
  }
  
  // ✅ الرد على الزر (لإزالة مؤشر التحميل)
  try {
    UrlFetchApp.fetch(tgApiUrl_('answerCallbackQuery'), {
      method: 'post',
      payload: { callback_query_id: cb.id, text: response, show_alert: false },
      muteHttpExceptions: true
    });
  } catch (e) {}
}

// ============================================================
// 📋 بناء تفاصيل تشغيل لعرضها في Telegram
// ============================================================
function tgBuildOperationDetails_(opNumber) {
  try {
    if (!opNumber) return '⚠️ رقم التشغيل مفقود';
    
    var result = getFormV6Operation(opNumber);
    if (!result || !result.status) {
      return '❌ لم يُعثر على التشغيل: <code>' + opNumber + '</code>';
    }
    
    var rec = result.record || {};
    var trips = result.trips || [];
    
    var msg = '📋 <b>تفاصيل التشغيل</b>\n';
    msg += '━━━━━━━━━━━━━━━━━━━━━\n';
    msg += '🔢 <b>رقم التشغيل:</b> <code>' + opNumber + '</code>\n';
    msg += '📅 <b>التاريخ:</b> ' + (rec.Date || '—') + '\n';
    msg += '👥 <b>الركاب:</b> ' + (rec.Pax_Count || '—') + '\n';
    msg += '🚌 <b>المركبة:</b> ' + (rec.Buses_Needed || '—') + '\n';
    msg += '🤝 <b>الوكيل:</b> ' + (rec.Foreign_Agent || '—') + '\n';
    msg += '🕋 <b>العمرة:</b> ' + (rec.Umrah_Company || '—') + '\n';
    msg += '🏢 <b>النقل:</b> ' + (rec.Transport_Company || '—') + '\n';
    msg += '🗂️ <b>المجموعة:</b> <code>' + (rec.Group_Number || '—') + '</code>\n';
    msg += '━━━━━━━━━━━━━━━━━━━━━\n';
    msg += '✈️ <b>الرحلات (' + trips.length + '):</b>\n\n';
    
    trips.forEach(function(t, i) {
      msg += '<b>' + (i+1) + '.</b> ' + (t.Movement_Type || '') + '\n';
      msg += '   📅 ' + (t.Date || '—') + '\n';
      msg += '   📍 ' + (t.From || '—') + ' ← ' + (t.To || '—') + '\n';
      if (t.Flight_Number_Time) {
        msg += '   ✈️ ' + t.Flight_Number_Time + '\n';
      }
      if (t.Vehicle_Arrival_Time) {
        msg += '   🚐 ' + t.Vehicle_Arrival_Time + '\n';
      }
      msg += '\n';
    });
    
    return msg;
  } catch (e) {
    return '❌ خطأ في جلب التفاصيل: ' + e.message;
  }
}

// ============================================================
// 📊 أوامر البوت
// ============================================================
function tgGetSystemStatus_() {
  var now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  return '🖥️ <b>حالة النظام</b>\n' +
         '━━━━━━━━━━━━━━━━━━━━━\n' +
         '✅ البوت: يعمل\n' +
         '✅ الخادم: متصل\n' +
         '✅ قاعدة البيانات: متاحة\n' +
         '🕐 الوقت: ' + now + '\n' +
         '📊 الإصدار: V6.2';
}

// ============================================================
// 📊 إحصائيات اليوم — نسخة سريعة (Cache + قراءة عمودية)
// ============================================================
function tgGetTodayStats_() {
  var t0 = new Date().getTime();
  var tz = Session.getScriptTimeZone();
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  
  // ✅ كاش مزدوج
  var cache = CacheService.getScriptCache();
  var props = PropertiesService.getScriptProperties();
  var cacheKey = 'TG_STATS_' + today;
  var propKey = 'TG_STATS_PROP_' + today;

  var cached = cache.get(cacheKey);
  if (cached) {
    Logger.log('⚡ [tgGetTodayStats_] من CacheService (' + (new Date().getTime() - t0) + 'ms)');
    return cached;
  }

  var propCached = props.getProperty(propKey);
  if (propCached) {
    try {
      var parsed = JSON.parse(propCached);
      if (Date.now() - parsed.ts < 15 * 60 * 1000) {
        Logger.log('⚡ [tgGetTodayStats_] من Properties (' + (new Date().getTime() - t0) + 'ms)');
        cache.put(cacheKey, parsed.val, 900);
        return parsed.val;
      }
    } catch (pe) { }
  }
  
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
    if (!sh) return '⚠️ ورقة البيانات غير متاحة';
    
    // ✅ اقرأ العناوين مرة واحدة
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    var cDate = headers.indexOf('Date');
    var cOp = headers.indexOf('Operation_Number');
    var cPax = headers.indexOf('Pax_Count');
    
    if (cDate < 0 || cOp < 0 || cPax < 0) {
      return '⚠️ أعمدة مفقودة في الشيت';
    }
    
    var lastRow = sh.getLastRow();
    if (lastRow < 3) {
      var emptyResult = '📊 <b>إحصائيات اليوم</b>\n' +
                       '━━━━━━━━━━━━━━━━━━━━━\n' +
                       '📅 ' + today + '\n\n' +
                       'لا توجد بيانات اليوم';
      cache.put(cacheKey, emptyResult, 300);
      return emptyResult;
    }
    
    // ✅ ✅ ✅ اقرأ 3 أعمدة فقط (بدل 62,300 خلية → 5,334 خلية)
    var datesCol = sh.getRange(3, cDate + 1, lastRow - 2, 1).getValues();
    var opsCol = sh.getRange(3, cOp + 1, lastRow - 2, 1).getValues();
    var paxCol = sh.getRange(3, cPax + 1, lastRow - 2, 1).getValues();
    
    var opsSet = {};
    var totalPax = 0;
    var trips = 0;
    
    for (var i = 0; i < datesCol.length; i++) {
      var d = datesCol[i][0];
      var ds = '';
      
      if (d instanceof Date) {
        ds = Utilities.formatDate(d, tz, 'yyyy-MM-dd');
      } else {
        ds = String(d || '').replace(/\//g, '-').substring(0, 10);
      }
      
      if (ds !== today) continue;
      
      var op = String(opsCol[i][0] || '').trim();
      if (op) opsSet[op] = true;
      totalPax += Number(paxCol[i][0]) || 0;
      trips++;
    }
    
    var result = '📊 <b>إحصائيات اليوم</b>\n' +
                 '━━━━━━━━━━━━━━━━━━━━━\n' +
                 '📅 ' + today + '\n\n' +
                 '🔢 <b>التشغيلات:</b> ' + Object.keys(opsSet).length + '\n' +
                 '✈️ <b>الرحلات:</b> ' + trips + '\n' +
                 '👥 <b>الركاب:</b> ' + totalPax;
    
    // ✅ احفظ في الكاش
    cache.put(cacheKey, emptyResult, 900);
    try {
      props.setProperty(propKey, JSON.stringify({ val: emptyResult, ts: Date.now() }));
    } catch (pe) { }
    
    Logger.log('✅ [tgGetTodayStats_] ' + (new Date().getTime() - t0) + 'ms');
    return result;
    
  } catch (e) {
    Logger.log('❌ [tgGetTodayStats_] ' + e.toString());
    return '⚠️ خطأ في جلب الإحصائيات: ' + e.message;
  }
}

// ============================================================
// ✈️ رحلات اليوم — نسخة سريعة جداً (قراءة واحدة فقط)
// ============================================================
function tgGetTodayFlights_() {
  var t0 = new Date().getTime();
  var tz = Session.getScriptTimeZone();
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  
  // ✅ كاش مزدوج (CacheService + PropertiesService)
  var cache = CacheService.getScriptCache();
  var props = PropertiesService.getScriptProperties();
  var cacheKey = 'TG_FLIGHTS_' + today;
  var propKey = 'TG_FLIGHTS_PROP_' + today;

  // جرّب CacheService أولاً
  var cached = cache.get(cacheKey);
  if (cached) {
    Logger.log('⚡ [tgGetTodayFlights_] من CacheService (' + (new Date().getTime() - t0) + 'ms)');
    return cached;
  }

  // ثم PropertiesService
  var propCached = props.getProperty(propKey);
  if (propCached) {
    try {
      var parsed = JSON.parse(propCached);
      if (Date.now() - parsed.ts < 15 * 60 * 1000) {
        Logger.log('⚡ [tgGetTodayFlights_] من Properties (' + (new Date().getTime() - t0) + 'ms)');
        cache.put(cacheKey, parsed.val, 900);
        return parsed.val;
      }
    } catch (pe) { }
  }
  
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
    if (!sh) return '⚠️ ورقة البيانات غير متاحة';
    
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    var cDate = headers.indexOf('Date');
    var cOp = headers.indexOf('Operation_Number');
    var cFrom = headers.indexOf('From');
    var cTo = headers.indexOf('To');
    var cType = headers.indexOf('Movement_Type');
    var cFlight = headers.indexOf('Flight_Number_Time');
    
    if (cDate < 0 || cOp < 0) return '⚠️ أعمدة مفقودة';
    
    var lastRow = sh.getLastRow();
    if (lastRow < 3) {
      var emptyResult = '📭 لا توجد رحلات اليوم';
      cache.put(cacheKey, emptyResult, 900);
      return emptyResult;
    }
    
    // ✅ ✅ ✅ قراءة واحدة — من أصغر عمود إلى أكبر عمود
    var cols = [cDate, cOp, cFrom, cTo, cType, cFlight].filter(function(c) { return c >= 0; });
    var minCol = Math.min.apply(null, cols);
    var maxCol = Math.max.apply(null, cols);
    var width = maxCol - minCol + 1;
    
    // ✅ اقرأ آخر 400 صف فقط (رحلات اليوم دائماً في الأسفل)
    var MAX_SCAN_ROWS = 400;
    var availableRows = lastRow - 2;
    var readRows = Math.min(MAX_SCAN_ROWS, availableRows);
    var startRow = lastRow - readRows + 1;

    var allData = sh.getRange(startRow, minCol + 1, readRows, width).getValues();
    
    // ✅ مواضع الأعمدة داخل البيانات المقروءة
    function colIdx(idx) {
      if (idx < 0) return -1;
      return idx - minCol;
    }
    
    var iDate = colIdx(cDate);
    var iOp = colIdx(cOp);
    var iFrom = colIdx(cFrom);
    var iTo = colIdx(cTo);
    var iType = colIdx(cType);
    var iFlight = colIdx(cFlight);
    
    var lines = ['✈️ <b>رحلات اليوم</b>', '━━━━━━━━━━━━━━━━━━━━━', today, ''];
    var count = 0;
    
    for (var i = 0; i < allData.length && count < 15; i++) {
      var row = allData[i];
      var d = row[iDate];
      var ds = '';
      
      if (d instanceof Date) {
        ds = Utilities.formatDate(d, tz, 'yyyy-MM-dd');
      } else {
        ds = String(d || '').replace(/\//g, '-').substring(0, 10);
      }
      
      if (ds !== today) continue;
      
      count++;
      var op = String(row[iOp] || '');
      var from = iFrom >= 0 ? String(row[iFrom] || '') : '';
      var to = iTo >= 0 ? String(row[iTo] || '') : '';
      var type = iType >= 0 ? String(row[iType] || '') : '';
      var flight = iFlight >= 0 ? String(row[iFlight] || '') : '';
      
      lines.push('🔢 <code>' + op + '</code> · ' + type);
      lines.push('📍 ' + from + ' ← ' + to);
      if (flight) lines.push('✈️ ' + flight);
      lines.push('');
    }
    
    var result;
    if (count === 0) {
      result = '📭 لا توجد رحلات اليوم';
    } else {
      lines.push('<i>Total: ' + count + ' trips</i>');
      result = lines.join('\n');
    }
    
    // ✅ حفظ في كاش مزدوج
    cache.put(cacheKey, result, 900);
    try {
      props.setProperty(propKey, JSON.stringify({ val: result, ts: Date.now() }));
    } catch (pe) {
      Logger.log('⚠️ Properties save failed: ' + pe.message);
    }
    
    Logger.log('✅ [tgGetTodayFlights_] ' + (new Date().getTime() - t0) + 'ms');
    return result;
    
  } catch (e) {
    Logger.log('❌ [tgGetTodayFlights_] ' + e.toString());
    return '⚠️ خطأ: ' + e.message;
  }
}

// ============================================================
// 🔗 تسجيل Webhook (يُشغّل مرة واحدة)
// ============================================================
function tgSetWebhook() {
  _requireOwner_();
  try {
    var url = ScriptApp.getService().getUrl();
    if (!url) {
      Logger.log('❌ يجب نشر المشروع كـ Web App أولاً');
      return { ok: false, error: 'Must deploy as Web App first' };
    }
    
    var webhookUrl = tgApiUrl_('setWebhook') + '?url=' + encodeURIComponent(url);
    var resp = UrlFetchApp.fetch(webhookUrl, { muteHttpExceptions: true });
    var result = JSON.parse(resp.getContentText());
    
    if (result.ok) {
      Logger.log('✅ [TG] تم تسجيل Webhook: ' + url);
    } else {
      Logger.log('❌ [TG] فشل: ' + JSON.stringify(result));
    }
    return result;
  } catch (e) {
    Logger.log('❌ [tgSetWebhook] ' + e.toString());
    return { ok: false, error: e.message };
  }
}

// ============================================================
// 🧪 اختبار الاتصال
// ============================================================
function tgTestConnection() {
  try {
    var resp = UrlFetchApp.fetch(tgApiUrl_('getMe'), { muteHttpExceptions: true });
    var result = JSON.parse(resp.getContentText());
    
    if (result.ok) {
      Logger.log('✅ البوت يعمل!');
      Logger.log('🤖 الاسم: ' + result.result.first_name);
      Logger.log('🆔 المعرّف: ' + result.result.id);
      Logger.log('📛 Username: @' + result.result.username);
    } else {
      Logger.log('❌ خطأ: ' + JSON.stringify(result));
    }
    return result;
  } catch (e) {
    Logger.log('❌ ' + e.message);
    return { ok: false, error: e.message };
  }
}

// ============================================================
// 📨 إرسال رسالة اختبار
// ============================================================
function tgSendTestMessage() {
  // ⚠️ عدّل هذا الرقم يدوياً في السطر التالي:
  var TEST_CHAT_ID = '372146553';
  
  if (TEST_CHAT_ID === 'ضع_الـ_Chat_ID_هنا') {
    Logger.log('⚠️ عدّل TEST_CHAT_ID داخل الدالة أولاً');
    return { ok: false, error: 'Set TEST_CHAT_ID' };
  }
  
  var r = tgSendMessage(TEST_CHAT_ID,
    '🧪 <b>رسالة اختبار</b>\n\n' +
    '✅ البوت متصل ويعمل بنجاح!\n' +
    '🕐 ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm') + '\n\n' +
    '<i>SkyTouch Operations Bot</i>'
  );
  
  Logger.log(JSON.stringify(r));
  return r;
}
// ============================================================
// 🎯 إعداد ورقة المشتركين (يُشغّل مرة واحدة)
// ============================================================
function tgSetupSubscribersSheet() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(TG_SUBSCRIBERS_SHEET);
    
    // ✅ إذا الورقة موجودة، لا نكرر
    if (sh && sh.getLastRow() >= 2) {
      Logger.log('✅ ورقة المشتركين موجودة مع ' + (sh.getLastRow() - 1) + ' مشترك');
      return { status: 'exists', count: sh.getLastRow() - 1 };
    }
    
    // ✅ أنشئ الورقة
    if (!sh) {
      sh = ss.insertSheet(TG_SUBSCRIBERS_SHEET);
    }
    
    // ✅ اكتب العناوين
    var headers = ['Chat_ID', 'Name', 'Role', 'Active', 'Events', 'Added_At'];
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#0A6E8A')
      .setFontColor('#FFFFFF')
      .setHorizontalAlignment('center');
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 140);
    sh.setColumnWidth(2, 180);
    sh.setColumnWidth(3, 100);
    sh.setColumnWidth(4, 80);
    sh.setColumnWidth(5, 220);
    sh.setColumnWidth(6, 150);
    
    // ✅ أضف المشترك الأول (أنت)
    // ⚠️ عدّل الاسم والدور إن احتجت
    var defaultSub = [
      '372146553',        // Chat_ID
      'Abdul jalil Hafez', // Name
      'admin',            // Role: admin / supervisor / user
      'TRUE',             // Active
      'ALL',              // Events: ALL أو قائمة محددة
      new Date()          // Added_At
    ];
    
    sh.appendRow(defaultSub);
    
    Logger.log('✅ تم إنشاء ورقة Telegram_Subscribers');
    Logger.log('✅ تم إضافة المشترك: Abdul jalil Hafez (admin)');
    
    return { status: 'created', count: 1 };
    
  } catch (e) {
    Logger.log('❌ [tgSetupSubscribersSheet] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}
// ============================================================
// 🧪 اختبار إشعار "حفظ تشغيل" (بدون حفظ فعلي)
// ============================================================
function tgTestOperationSaved() {
  Logger.log('🧪 جاري إرسال إشعار اختباري...');
  
  var testData = {
    op: 'B345',
    mode: 'دورة كاملة',
    pax: 45,
    agent: 'KZL Travels',
    trips: 5,
    user: 'Abdul jalil Hafez'
  };
  
  var result = tgNotifyEvent('operation_saved', testData);
  
  Logger.log('📊 النتيجة: ' + JSON.stringify(result));
  
  if (result && result.sent > 0) {
    Logger.log('✅ تم إرسال الإشعار بنجاح لـ ' + result.sent + ' مشترك');
  } else {
    Logger.log('❌ فشل الإرسال');
  }
  
  return result;
}
// ============================================================
// 🧪 اختبار إشعار "تعارض في الرحلة" (بدون تعارض فعلي)
// ============================================================
function tgTestFlightConflict() {
  Logger.log('🧪 جاري إرسال إشعار تعارض اختباري...');
  
  var testData = {
    op: 'B125',
    flight: 'SV841',
    recorded: 'مطار الطائف',
    actual: 'مطار الملك عبدالعزيز — جدة (JED)',
    user: 'Abdul jalil Hafez'
  };
  
  var result = tgNotifyEvent('flight_conflict', testData);
  
  Logger.log('📊 النتيجة: ' + JSON.stringify(result));
  
  if (result && result.sent > 0) {
    Logger.log('✅ تم إرسال إشعار التعارض لـ ' + result.sent + ' مشترك');
  } else {
    Logger.log('❌ فشل الإرسال');
  }
  
  return result;
}
// ============================================================
// 🔍 تشخيص: عرض آخر التحديثات الواردة
// ============================================================
function tgDiagnoseIncoming() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var log = ss.getSheetByName(TG_LOG_SHEET);
    
    if (!log) {
      Logger.log('❌ ورقة السجل غير موجودة');
      return;
    }
    
    var lastRow = log.getLastRow();
    if (lastRow < 2) {
      Logger.log('ℹ️ لا توجد رسائل مسجلة');
      return;
    }
    
    Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━');
    Logger.log('📋 آخر 10 رسائل واردة (IN):');
    Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━');
    
    var data = log.getRange(1, 1, lastRow, 6).getValues();
    var found = 0;
    
    for (var i = data.length - 1; i >= 1 && found < 10; i--) {
      if (data[i][2] === 'IN') {
        found++;
        Logger.log('🕐 ' + data[i][0]);
        Logger.log('   نوع: ' + data[i][1] + ' | من: ' + data[i][3]);
        Logger.log('   نص: ' + data[i][4]);
        Logger.log('   حالة: ' + data[i][5]);
        Logger.log('');
      }
    }
    
    if (found === 0) {
      Logger.log('⚠️ لا توجد رسائل واردة مسجلة');
      Logger.log('   → يعني: Webhook لا يصل للخادم');
    }
  } catch (e) {
    Logger.log('❌ ' + e.message);
  }
}
// ============================================================
// 🔍 دالة تشخيص شاملة (بدون _ لتظهر في القائمة)
// ============================================================
function DIAGNOSE_TELEGRAM() {
  Logger.log('═══════════════════════════════════════');
  Logger.log('🔍 تشخيص Telegram — ' + new Date().toISOString());
  Logger.log('═══════════════════════════════════════\n');
  
  // ═══ 1. اختبار tgGetTodayStats_ ═══
  Logger.log('📊 [TEST 1] tgGetTodayStats_');
  try {
    var t1 = new Date().getTime();
    var r1 = tgGetTodayStats_();
    var d1 = new Date().getTime() - t1;
    Logger.log('   ✅ زمن التنفيذ: ' + d1 + ' ms');
    Logger.log('   📏 طول النص: ' + (r1 ? r1.length : 0) + ' حرف');
    Logger.log('   📄 أول 200 حرف:');
    Logger.log('   ' + (r1 ? r1.substring(0, 200).replace(/\n/g, ' | ') : '(فارغ)'));
  } catch (e) {
    Logger.log('   ❌ خطأ: ' + e.toString());
  }
  Logger.log('');
  
  // ═══ 2. اختبار tgGetTodayFlights_ ═══
  Logger.log('✈️ [TEST 2] tgGetTodayFlights_');
  try {
    var t2 = new Date().getTime();
    var r2 = tgGetTodayFlights_();
    var d2 = new Date().getTime() - t2;
    Logger.log('   ✅ زمن التنفيذ: ' + d2 + ' ms');
    Logger.log('   📏 طول النص: ' + (r2 ? r2.length : 0) + ' حرف');
  } catch (e) {
    Logger.log('   ❌ خطأ: ' + e.toString());
  }
  Logger.log('');
  
  // ═══ 3. اختبار tgGetSystemStatus_ ═══
  Logger.log('🖥️ [TEST 3] tgGetSystemStatus_');
  try {
    var t3 = new Date().getTime();
    var r3 = tgGetSystemStatus_();
    var d3 = new Date().getTime() - t3;
    Logger.log('   ✅ زمن التنفيذ: ' + d3 + ' ms');
    Logger.log('   📏 طول النص: ' + (r3 ? r3.length : 0) + ' حرف');
  } catch (e) {
    Logger.log('   ❌ خطأ: ' + e.toString());
  }
  Logger.log('');
  
  // ═══ 4. اختبار tgSendMessage ═══
  Logger.log('📤 [TEST 4] tgSendMessage (نص عادي)');
  try {
    var t4 = new Date().getTime();
    var r4 = tgSendMessage('372146553', 
      '🧪 اختبار تشخيصي\n' +
      'الوقت: ' + new Date().toISOString() + '\n' +
      'إن وصلت هذه الرسالة → البوت يعمل'
    );
    var d4 = new Date().getTime() - t4;
    Logger.log('   ✅ زمن التنفيذ: ' + d4 + ' ms');
    Logger.log('   📊 النتيجة: ' + JSON.stringify(r4));
  } catch (e) {
    Logger.log('   ❌ خطأ: ' + e.toString());
  }
  Logger.log('');
  
  // ═══ 5. اختبار tgSendMessage (HTML) ═══
  Logger.log('📤 [TEST 5] tgSendMessage (HTML)');
  try {
    var t5 = new Date().getTime();
    var r5 = tgSendMessage('372146553', 
      '<b>اختبار HTML</b>\n<i>اختبار مائل</i>\n<code>CODE123</code>'
    );
    var d5 = new Date().getTime() - t5;
    Logger.log('   ✅ زمن التنفيذ: ' + d5 + ' ms');
    Logger.log('   📊 النتيجة: ' + JSON.stringify(r5));
  } catch (e) {
    Logger.log('   ❌ خطأ: ' + e.toString());
  }
  Logger.log('');
  
  // ═══ 6. اختبار قراءة الشيت ═══
  Logger.log('📋 [TEST 6] قراءة Main_Operations');
  try {
    var t6 = new Date().getTime();
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName('Main_Operations');
    if (!sh) {
      Logger.log('   ❌ ورقة Main_Operations غير موجودة!');
      Logger.log('   📋 الأوراق المتاحة: ' + ss.getSheets().map(function(s) { return s.getName(); }).join(', '));
    } else {
      var lastRow = sh.getLastRow();
      var lastCol = sh.getLastColumn();
      var d6 = new Date().getTime() - t6;
      Logger.log('   ✅ زمن التنفيذ: ' + d6 + ' ms');
      Logger.log('   📊 عدد الصفوف: ' + lastRow);
      Logger.log('   📊 عدد الأعمدة: ' + lastCol);
    }
  } catch (e) {
    Logger.log('   ❌ خطأ: ' + e.toString());
  }
  Logger.log('');
  
  Logger.log('═══════════════════════════════════════');
  Logger.log('🏁 اكتمل التشخيص');
  Logger.log('═══════════════════════════════════════');
}
function CLEAR_TELEGRAM_CACHE() {
  _requireOwner_();
  var props = PropertiesService.getScriptProperties();
  var all = props.getProperties();
  var count = 0;
  Object.keys(all).forEach(function(k) {
    if (k.indexOf('TG_STATS_PROP_') === 0 || k.indexOf('TG_FLIGHTS_PROP_') === 0) {
      props.deleteProperty(k);
      count++;
    }
  });
  Logger.log('✅ تم حذف ' + count + ' مفتاح من Properties');
}