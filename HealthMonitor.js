/**
 * ============================================================
 * HealthMonitor.gs — مراقبة صحة التشغيل التلقائي
 * ============================================================
 * - يتحقق من تشغيل AutoStatus كل 30 دقيقة
 * - يرسل تنبيه إيميل عند الفشل
 * - يعرض لوحة صحة شاملة في الواجهة
 */

// ============================================================
// 🩺 الفحص الرئيسي
// ============================================================
function healthCheckAutoStatus() {
  try {
    var props = PropertiesService.getDocumentProperties();
    var lastRunStr = props.getProperty('AUTO_STATUS_LAST_RUN');
    var lastResultStr = props.getProperty('AUTO_STATUS_LAST_RESULT');
    
    var now = new Date();
    var nowMs = now.getTime();
    
    var health = {
      status: 'ok',
      timestamp: now.toISOString(),
      lastRun: lastRunStr || null,
      lastRunMinutesAgo: null,
      lastResult: lastResultStr ? JSON.parse(lastResultStr) : null,
      issues: [],
      severity: 'healthy'
    };
    
    // ✅ 1) هل عمل AutoStatus من قبل؟
    if (!lastRunStr) {
      health.status = 'warning';
      health.severity = 'warning';
      health.issues.push('لم يُشغَّل AutoStatus بعد');
      return health;
    }
    
    // ✅ 2) منذ متى لم يعمل؟
    var lastRun = new Date(lastRunStr);
    var minutesAgo = Math.round((nowMs - lastRun.getTime()) / 60000);
    health.lastRunMinutesAgo = minutesAgo;
    
    // ✅ 3) التقييم
    if (minutesAgo > 60) {
      health.status = 'critical';
      health.severity = 'critical';
      health.issues.push('⚠️ لم يعمل AutoStatus منذ ' + minutesAgo + ' دقيقة!');
    } else if (minutesAgo > 30) {
      health.status = 'warning';
      health.severity = 'warning';
      health.issues.push('AutoStatus متأخر — آخر تشغيل منذ ' + minutesAgo + ' دقيقة');
    }
    
    // ✅ 4) فحص نتيجة آخر تشغيل
    if (health.lastResult) {
      var lr = health.lastResult;
      if (lr.status === 'error') {
        health.status = 'critical';
        health.severity = 'critical';
        health.issues.push('❌ خطأ في آخر تشغيل: ' + (lr.message || 'غير معروف'));
      }
    }
    
    // ✅ 5) فحص الـ triggers
    try {
      var triggers = ScriptApp.getProjectTriggers();
      var autoStatusTriggers = triggers.filter(function(t) {
        return t.getHandlerFunction() === 'autoUpdateTripStatuses';
      });
      health.triggersCount = autoStatusTriggers.length;
      
      if (autoStatusTriggers.length === 0) {
        health.status = 'critical';
        health.severity = 'critical';
        health.issues.push('❌ لا يوجد trigger لتشغيل AutoStatus!');
      } else if (autoStatusTriggers.length > 1) {
        health.status = 'warning';
        health.issues.push('⚠️ توجد ' + autoStatusTriggers.length + ' triggers مكررة');
      }
    } catch(e) {
      health.issues.push('تعذر فحص الـ triggers: ' + e.message);
    }
    
    // ✅ إذا كان حرجاً → إرسال إيميل
    if (health.severity === 'critical') {
      healthNotifyAdmins_(health);
    }
    
    return health;
    
  } catch(e) {
    Logger.log('❌ [healthCheckAutoStatus] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 📧 إرسال تنبيه
// ============================================================
function healthNotifyAdmins_(health) {
  try {
    // ✅ لا نُرسل أكثر من إيميل كل ساعة (منع الإزعاج)
    var props = PropertiesService.getDocumentProperties();
    var lastAlertStr = props.getProperty('HEALTH_LAST_ALERT');
    var lastAlert = lastAlertStr ? Number(lastAlertStr) : 0;
    var now = Date.now();
    
    if (now - lastAlert < 60 * 60 * 1000) {
      Logger.log('ℹ️ [Health] تم تجاوز إرسال التنبيه (أُرسل قبل ' + 
                 Math.round((now - lastAlert) / 60000) + ' دقيقة)');
      return;
    }
    
    // ✅ المستلمون
    var recipients = [];
    try {
      var v = getSettingValue_('AUTO_STATUS_EMAIL_RECIPIENTS');
      if (v) recipients = String(v).split(/[,\s]+/).filter(Boolean);
    } catch(e) {}
    if (!recipients.length) recipients = ['abojamilomra@gmail.com'];
    
    var html = healthBuildAlertEmail_(health);
    
    MailApp.sendEmail({
      to: recipients.join(','),
      subject: '🚨 تنبيه: النظام التلقائي لا يعمل — SkyTouch',
      htmlBody: html,
      name: 'SkyTouch Health Monitor'
    });
    
    props.setProperty('HEALTH_LAST_ALERT', String(now));
    Logger.log('📧 [Health] أُرسل تنبيه إلى: ' + recipients.join(','));
  } catch(e) {
    Logger.log('❌ [healthNotifyAdmins_] ' + e.toString());
  }
}

function healthBuildAlertEmail_(health) {
  var issuesHtml = health.issues.map(function(i) {
    return '<li style="margin-bottom:8px;font-size:14px;color:#991B1B;">' + i + '</li>';
  }).join('');
  
  var html = '<div dir="rtl" style="font-family:Tajawal,Arial,sans-serif;background:#f1f5f9;padding:20px;">';
  html += '<div style="max-width:640px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.08);">';
  
  html += '<div style="background:linear-gradient(135deg,#DC2626,#991B1B);padding:24px 28px;color:#fff;">';
  html += '<h1 style="margin:0 0 6px;font-size:22px;font-weight:900;">🚨 تنبيه عاجل</h1>';
  html += '<p style="margin:0;opacity:0.9;font-size:13px;">النظام التلقائي لا يعمل بشكل صحيح</p>';
  html += '</div>';
  
  html += '<div style="padding:24px 28px;">';
  html += '<h3 style="margin:0 0 12px;font-size:16px;font-weight:900;color:#991B1B;">المشاكل المكتشفة:</h3>';
  html += '<ul style="margin:0 0 20px;padding-right:20px;">' + issuesHtml + '</ul>';
  
  if (health.lastRun) {
    html += '<div style="background:#f8fafc;border-radius:10px;padding:14px 18px;margin-bottom:16px;">';
    html += '<div style="font-size:13px;color:#64748b;font-weight:700;">آخر تشغيل:</div>';
    html += '<div style="font-size:14px;color:#1e293b;font-weight:900;margin-top:4px;">' + 
            new Date(health.lastRun).toLocaleString('ar-SA') + '</div>';
    if (health.lastRunMinutesAgo !== null) {
      html += '<div style="font-size:12px;color:#DC2626;font-weight:700;margin-top:4px;">منذ ' + 
              health.lastRunMinutesAgo + ' دقيقة</div>';
    }
    html += '</div>';
  }
  
  html += '<div style="background:#FEF2F2;border-left:4px solid #DC2626;border-radius:8px;padding:14px 18px;font-size:13px;color:#991B1B;line-height:1.8;">';
  html += '<strong>⚙️ الحل السريع:</strong><br>';
  html += '1. افتح Apps Script → Triggers<br>';
  html += '2. تأكد من وجود trigger لـ autoUpdateTripStatuses كل 15 دقيقة<br>';
  html += '3. إذا اختفى → شغّل setupAutoStatusTrigger مرة أخرى';
  html += '</div>';
  
  html += '</div>';
  html += '</div></div>';
  return html;
}

// ============================================================
// ⏰ إعداد trigger المراقبة
// ============================================================
function setupHealthMonitorTrigger() {
  try {
    var triggers = ScriptApp.getProjectTriggers();
    var removed = 0;
    triggers.forEach(function(t) {
      if (t.getHandlerFunction() === 'healthCheckAutoStatus') {
        ScriptApp.deleteTrigger(t);
        removed++;
      }
    });
    
    // ✅ كل 30 دقيقة
    ScriptApp.newTrigger('healthCheckAutoStatus')
      .timeBased()
      .everyMinutes(30)
      .create();
    
    Logger.log('✅ [Health] trigger كل 30 دقيقة (حُذف ' + removed + ' قديم)');
    
    // تشغيل فوري
    var first = healthCheckAutoStatus();
    Logger.log('📊 النتيجة: ' + JSON.stringify(first, null, 2));
    
    return { status: 'ok', firstRun: first };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 📊 لوحة صحة شاملة (للواجهة)
// ============================================================
function getSystemHealth() {
  try {
    var health = {
      autoStatus: healthCheckAutoStatus(),
      triggers: [],
      uptime: {
        mainRows: 0,
        archiveRows: 0,
        completedToday: 0,
        pendingToday: 0
      },
      timestamp: new Date().toISOString()
    };
    
    // ✅ Triggers
    try {
      var triggers = ScriptApp.getProjectTriggers();
      triggers.forEach(function(t) {
        health.triggers.push({
          function: t.getHandlerFunction(),
          type: t.getEventType(),
          id: t.getUniqueId()
        });
      });
    } catch(e) {}
    
    // ✅ إحصائيات سريعة
    try {
      var sh = v6Sheet_();
      var lastRow = sh.getLastRow();
      health.uptime.mainRows = Math.max(0, lastRow - 2);
      
      var archive = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Archive_Operations');
      if (archive) {
        health.uptime.archiveRows = Math.max(0, archive.getLastRow() - 2);
      }
      
      // ✅ اليوم
      var summary = getStatusSummary();
      if (summary && summary.status === 'ok') {
        var stats = summary.stats || {};
        health.uptime.completedToday = (stats['مكتمل'] || 0) + (stats['تم التنفيذ'] || 0);
        health.uptime.pendingToday = (stats['جديد'] || 0) + (stats['تم التعيين'] || 0) + 
                                     (stats['قيد التنفيذ'] || 0);
      }
    } catch(e) {}
    
    return { status: 'ok', health: health };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 🌐 واجهات عامة للواجهة
// ============================================================
function healthCheck() {
  return getSystemHealth();
}