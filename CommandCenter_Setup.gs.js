/**
 * CommandCenter_Setup.gs
 * إنشاء أوراق مركز القيادة + البيانات التجريبية
 * شغّل cc_setupAllSheets() مرة واحدة فقط
 */

function cc_setupAllSheets() {
  _requireOwner_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  // ═══════════════════════════════════════════════════════════
  // 1. ورقة Approval_Requests
  // ═══════════════════════════════════════════════════════════
  var reqSheet = ss.getSheetByName('Approval_Requests');
  if (!reqSheet) {
    reqSheet = ss.insertSheet('Approval_Requests');
    var reqHeaders = [
      'Request_ID', 'Timestamp', 'Requester_Email', 'Requester_Name',
      'Requester_Role', 'Request_Type', 'Operation_Number', 'Movement_Key',
      'Trip_Date', 'Field_Name', 'Old_Value', 'New_Value', 'Reason',
      'Priority', 'Status', 'Approver_Email', 'Approver_Decision_At',
      'Approver_Note', 'SLA_Deadline', 'Escalated_At', 'Applied_At',
      'Applied_By', 'Audit_Ref'
    ];
    reqSheet.getRange(1, 1, 1, reqHeaders.length).setValues([reqHeaders]);
    reqSheet.getRange(1, 1, 1, reqHeaders.length)
      .setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF');
    reqSheet.setFrozenRows(1);
    reqSheet.setColumnWidth(1, 140);  // Request_ID
    reqSheet.setColumnWidth(9, 100);  // Trip_Date
    reqSheet.setColumnWidth(13, 220); // Reason
    Logger.log('✅ أُنشئت ورقة Approval_Requests');
  }

  // ═══════════════════════════════════════════════════════════
  // 2. ورقة Notif_Queue
  // ═══════════════════════════════════════════════════════════
  var notifSheet = ss.getSheetByName('Notif_Queue');
  if (!notifSheet) {
    notifSheet = ss.insertSheet('Notif_Queue');
    var notifHeaders = [
      'Notif_ID', 'Timestamp', 'Recipient_Email', 'Channel', 'Priority',
      'Title', 'Body', 'Link', 'Request_ID', 'Status', 'Sent_At', 'Read_At'
    ];
    notifSheet.getRange(1, 1, 1, notifHeaders.length).setValues([notifHeaders]);
    notifSheet.getRange(1, 1, 1, notifHeaders.length)
      .setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF');
    notifSheet.setFrozenRows(1);
    notifSheet.setColumnWidth(6, 220);
    notifSheet.setColumnWidth(7, 320);
    Logger.log('✅ أُنشئت ورقة Notif_Queue');
  }

  // ═══════════════════════════════════════════════════════════
  // 3. ورقة Approval_Rules (مع بيانات افتراضية احترافية)
  // ═══════════════════════════════════════════════════════════
  var rulesSheet = ss.getSheetByName('Approval_Rules');
  if (!rulesSheet) {
    rulesSheet = ss.insertSheet('Approval_Rules');
    var rulesHeaders = [
      'Rule_ID', 'Request_Type', 'Condition_Field', 'Condition_Operator',
      'Condition_Value', 'Approver_Role', 'SLA_Hours', 'Priority', 'Active', 'Notes'
    ];
    rulesSheet.getRange(1, 1, 1, rulesHeaders.length).setValues([rulesHeaders]);
    rulesSheet.getRange(1, 1, 1, rulesHeaders.length)
      .setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF');
    rulesSheet.setFrozenRows(1);

    // ══════════════════════════════════════════════════════════
    // بيانات القواعد الافتراضية — مبنية على أفضل ممارسات الشركات
    // ══════════════════════════════════════════════════════════
    // critical: 1 ساعة | high: 4 ساعات | normal: 24 ساعة | low: 72 ساعة
    // (تُحسب داخل ساعات العمل 09:00–18:00، الأحد–الخميس)
    var defaultRules = [
      // 🔴 critical — إلغاء رحلة
      ['R001', 'cancel_trip', '', '', '', 'admin', 1, 'critical', true,
       'إلغاء رحلة — تصعيد فوري للمدير'],
      // 🟠 high — تغيير سائق أو لوحة
      ['R002', 'edit_trip', 'Field_Name', 'in', 'Main_Driver,Plate_Number', 'supervisor', 4, 'high', true,
       'تغيير سائق/لوحة — حساس للتشغيل'],
      // 🟠 high — تغيير شركة النقل
      ['R003', 'edit_trip', 'Field_Name', 'in', 'Transport_Company', 'supervisor', 4, 'high', true,
       'تغيير شركة النقل'],
      // 🟡 normal — تعديل وقت الحضور أو رقم الرحلة
      ['R004', 'edit_trip', 'Field_Name', 'in', 'Vehicle_Arrival_Time,Flight_Number_Time', 'supervisor', 24, 'normal', true,
       'تعديل التوقيت'],
      // 🟡 normal — تعديل الملاحظات أو رئيس المجموعة
      ['R005', 'edit_trip', 'Field_Name', 'in', 'Notes,Group_Leader_Mobile', 'supervisor', 24, 'normal', true,
       'تعديل الملاحظات/رئيس المجموعة'],
      // 🟢 low — تعديل المبلغ
      ['R006', 'edit_trip', 'Field_Name', 'in', 'Amount_SAR', 'admin', 72, 'low', true,
       'تعديل مالي — يحتاج مراجعة دقيقة'],
      // 🟠 high — تعيين سائق
      ['R007', 'assign_driver', '', '', '', 'supervisor', 4, 'high', true,
       'تعيين سائق جديد'],
      // 🟠 high — استبدال سائق
      ['R008', 'swap_driver', '', '', '', 'supervisor', 4, 'high', true,
       'استبدال سائق'],
      // 🟡 normal — إضافة رحلة
      ['R009', 'add_trip', '', '', '', 'supervisor', 24, 'normal', true,
       'إضافة رحلة جديدة']
    ];
    rulesSheet.getRange(2, 1, defaultRules.length, rulesHeaders.length)
      .setValues(defaultRules);
    rulesSheet.autoResizeColumns(1, rulesHeaders.length);
    Logger.log('✅ أُنشئت ورقة Approval_Rules مع ' + defaultRules.length + ' قاعدة افتراضية');
  }

  // ═══════════════════════════════════════════════════════════
  // 4. بيانات تجريبية: 3 طلبات + 3 إشعارات
  // ═══════════════════════════════════════════════════════════
  cc_seedDemoData_(reqSheet, notifSheet);

  var msg = '✅ تم إعداد مركز القيادة بنجاح!\n\n' +
  '📋 Approval_Requests: جاهزة\n' +
  '🔔 Notif_Queue: جاهزة\n' +
  '⚙️ Approval_Rules: 9 قواعد افتراضية\n' +
  '🧪 بيانات تجريبية: 3 طلبات + 3 إشعارات';
try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); }
}

/**
 * إضافة بيانات تجريبية (مرة واحدة فقط)
 */
function cc_seedDemoData_(reqSheet, notifSheet) {
  // لا نضيف إذا كانت الورقة تحتوي بيانات مسبقاً
  if (reqSheet.getLastRow() > 1) {
    Logger.log('ℹ️ Approval_Requests تحتوي بيانات — تخطي seed');
    return;
  }

  var now = new Date();
  var tomorrow = new Date(now.getTime() + 86400000);
  var tripDate = Utilities.formatDate(tomorrow, Session.getScriptTimeZone(), 'yyyy-MM-dd');

  // ═══ 3 طلبات تجريبية ═══
  var demoRequests = [
    [
      'REQ-DEMO-001', now, 'majedikafela@gmail.com', 'فضيل أحمد', 'agent',
      'edit_trip', 'B401', 'MV-DEMO-001', tripDate, 'Main_Driver',
      'صابر حسين علي مبارك\n966580427835', 'محمد أحمد حسن\n966564925717',
      'السائق الحالي معتذر عن العمل — يحتاج بديل عاجل',
      'high', 'pending', 'supervisor@skytouch.com', '', '',
      new Date(now.getTime() + 4 * 3600000), '', '', '', ''
    ],
    [
      'REQ-DEMO-002', now, 'test@skytouch.com', 'تجربة', 'agent',
      'edit_trip', 'B401', 'MV-DEMO-002', tripDate, 'Vehicle_Arrival_Time',
      '17:00', '19:30',
      'تأخر الرحلة الأصلية — تحديث وقت الحضور',
      'normal', 'pending', 'supervisor@skytouch.com', '', '',
      new Date(now.getTime() + 24 * 3600000), '', '', '', ''
    ],
    [
      'REQ-DEMO-003', now, 'majedikafela@gmail.com', 'فضيل أحمد', 'agent',
      'cancel_trip', 'B402', 'MV-DEMO-003', tripDate, '',
      '', '', 'العميل ألغى المجموعة بالكامل قبل 24 ساعة',
      'critical', 'pending', 'admin@skytouch.com', '', '',
      new Date(now.getTime() + 1 * 3600000), '', '', '', ''
    ]
  ];
  reqSheet.getRange(2, 1, demoRequests.length, demoRequests[0].length)
    .setValues(demoRequests);
  Logger.log('✅ أُضيفت 3 طلبات تجريبية');

  // ═══ 3 إشعارات تجريبية ═══
  var demoNotifs = [
    [
      'NTF-DEMO-001', now, 'abojamilomra@gmail.com', 'in_app', 'high',
      '📥 طلب تعديل جديد: B401',
      'فضيل أحمد يطلب تغيير السائق من صابر حسين إلى محمد أحمد',
      '#/requests?id=REQ-DEMO-001', 'REQ-DEMO-001', 'queued', '', ''
    ],
    [
      'NTF-DEMO-002', now, 'abojamilomra@gmail.com', 'in_app', 'normal',
      '📥 طلب تعديل جديد: B401',
      'تجربة يطلب تعديل وقت الحضور من 17:00 إلى 19:30',
      '#/requests?id=REQ-DEMO-002', 'REQ-DEMO-002', 'queued', '', ''
    ],
    [
      'NTF-DEMO-003', now, 'abojamilomra@gmail.com', 'in_app', 'critical',
      '🔴 طلب إلغاء عاجل: B402',
      'فضيل أحمد يطلب إلغاء الرحلة — العميل ألغى المجموعة',
      '#/requests?id=REQ-DEMO-003', 'REQ-DEMO-003', 'queued', '', ''
    ]
  ];
  notifSheet.getRange(2, 1, demoNotifs.length, demoNotifs[0].length)
    .setValues(demoNotifs);
  Logger.log('✅ أُضيفت 3 إشعارات تجريبية');
}

/**
 * (اختياري) حذف كل بيانات مركز القيادة لإعادة seed نظيف
 */
function cc_resetDemoData() {
  _requireOwner_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ['Approval_Requests', 'Notif_Queue'].forEach(function(name) {
    var sh = ss.getSheetByName(name);
    if (sh && sh.getLastRow() > 1) {
      sh.deleteRows(2, sh.getLastRow() - 1);
    }
  });
  SpreadsheetApp.getUi().alert('🧹 تم مسح الطلبات والإشعارات (القواعد باقية)');
}
/**
 * ⏰ إعداد نظام التذكيرات (يُشغّل مرة واحدة فقط)
 * - ينشئ ورقة Reminders_Log (سجل تدقيق التذكيرات)
 * - يضيف عمودي Type + Reminder_Level لـ Notif_Queue
 * - آمن للتشغيل المتكرر (لا يكرر ولا يعطب)
 */
function cc_setupRemindersSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var created = [];
  var skipped = [];

  // ═══ 1. ورقة Reminders_Log ═══
  var remSheet = ss.getSheetByName('Reminders_Log');
  if (!remSheet) {
    remSheet = ss.insertSheet('Reminders_Log');
    var headers = [
      'Reminder_ID', 'Timestamp', 'Request_ID', 'Reminder_Level',
      'Sent_To', 'Channel', 'Status', 'Request_Status_At_Send'
    ];
    remSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    remSheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF')
      .setHorizontalAlignment('center');
    remSheet.setFrozenRows(1);
    remSheet.setColumnWidth(1, 130);  // Reminder_ID
    remSheet.setColumnWidth(3, 160);  // Request_ID
    remSheet.setColumnWidth(5, 200);  // Sent_To
    remSheet.setColumnWidth(8, 170);  // Request_Status_At_Send
    created.push('Reminders_Log (ورقة جديدة)');
  } else {
    skipped.push('Reminders_Log (موجودة مسبقاً)');
  }

  // ═══ 2. إضافة عمودي Type + Reminder_Level لـ Notif_Queue ═══
  var notifSheet = ss.getSheetByName('Notif_Queue');
  if (!notifSheet) {
    var errMsg = '❌ ورقة Notif_Queue غير موجودة — شغّل cc_setupAllSheets() أولاً';
    try { SpreadsheetApp.getUi().alert(errMsg); } catch(e) { Logger.log(errMsg); }
    return { status: 'error', message: errMsg };
  }

  var lastCol = notifSheet.getLastColumn();
  var headersRow = notifSheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var headerMap = {};
  headersRow.forEach(function(h, i) { if (h) headerMap[String(h).trim()] = i + 1; });

  ['Type', 'Reminder_Level'].forEach(function(colName) {
    if (!headerMap[colName]) {
      var nextCol = notifSheet.getLastColumn() + 1;
      notifSheet.getRange(1, nextCol).setValue(colName)
        .setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF')
        .setHorizontalAlignment('center');
      notifSheet.setColumnWidth(nextCol, 150);
      created.push('Notif_Queue::' + colName + ' (عمود جديد)');
    } else {
      skipped.push('Notif_Queue::' + colName + ' (موجود)');
    }
  });

  // ═══ 3. تقرير للمستخدم ═══
  var msg = '✅ تم إعداد نظام التذكيرات!\n\n'
    + '🆕 أُنشئ:\n  • ' + (created.length ? created.join('\n  • ') : '(لا جديد)')
    + '\n\n⏭️ تُخطّي:\n  • ' + (skipped.length ? skipped.join('\n  • ') : '(لا شيء)');
  try { SpreadsheetApp.getUi().alert(msg); } catch(e) { Logger.log(msg); }
  Logger.log(msg);
  return { status: 'ok', created: created, skipped: skipped };
}
function __diag_activity() {
  Logger.log('=== cc_getActivityLog موجودة: ' + (typeof cc_getActivityLog === 'function') + ' ===');

  // اختبار 1: بدون token (يعتمد على Session النشط)
  Logger.log('--- Test 1: no token ---');
  try {
    var r1 = cc_getActivityLog({ sessionToken: '' });
    Logger.log(JSON.stringify(r1, null, 2));
  } catch(e) {
    Logger.log('❌ ' + e.message);
  }

  // اختبار 2: email النشط
  Logger.log('--- Test 2: active email ---');
  var em = '';
  try { em = Session.getActiveUser().getEmail(); } catch(e) {}
  Logger.log('active email: ' + em);
  try {
    var enriched = _cc_enrichSession_(em, '', '');
    Logger.log('enriched: ' + JSON.stringify(enriched, null, 2));
  } catch(e) {
    Logger.log('❌ enrich: ' + e.message);
  }

  // اختبار 3: هل الورقة موجودة؟
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('User_Activity_Log');
  Logger.log('User_Activity_Log موجودة: ' + (sh ? 'نعم' : 'لا'));
  if (sh) Logger.log('الصفوف: ' + sh.getLastRow() + ' | الأعمدة: ' + sh.getLastColumn());
}