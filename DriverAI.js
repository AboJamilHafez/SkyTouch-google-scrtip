/**
 * ═══════════════════════════════════════════════════════════════════
 * DriverAI.gs — الذكاء الاصطناعي لتعيين السائقين (SkyTouch 2026)
 * ═══════════════════════════════════════════════════════════════════
 * الإصدار: v1.0.0
 * التاريخ: 2026-09-26
 * 
 * المبادئ الأساسية:
 * ─────────────────
 * 1. 🔒 أمان مطلق: لا نلمس أرقام التشغيل ولا بيانات الرحلة إطلاقاً
 * 2. 🎯 الذكاء الاصطناعي يقترح فقط — القرار النهائي للمستخدم دائماً
 * 3. 📅 المطابقة على التاريخ المحدد (الغد افتراضياً)
 * 4. ⚠️ عند أي شك: تنبيه واضح + خيارات يدوية
 * 5. 🚀 لا حجب: التعارضات تُنبّه ولا تمنع الحفظ
 * 
 * الاعتماديات (يجب أن تكون موجودة):
 * ─────────────────────────────────
 * - GeminiAI.gs: callGemini_(), extractJSONFromText_()
 * - Code.gs: getDriverMergeData(), getListsDataServer()
 * - PropertiesService: GEMINI_API_KEY
 * 
 * الدوال العامة (تُستدعى من الواجهة):
 * ────────────────────────────────
 * - driverAI_extractFromDocument(payload)     ← الاستخراج الرئيسي
 * - driverAI_getOperationsForDate(date)       ← تشغيلات تاريخ محدد
 * - driverAI_saveBatchTrips(payload)          ← الحفظ الشامل
 * - driverAI_buildSwapWhatsAppMsg(payload)    ← رسالة الاستبدال
 * - driverAI_getExtractionContext()           ← سياق التحليل (للواجهة)
 * ═══════════════════════════════════════════════════════════════════
 */

// ═══════════════════════════════════════════════════════════════════
// 1. الإعدادات والثوابت
// ═══════════════════════════════════════════════════════════════════

var DRIVER_AI_CONFIG = {
  VERSION: 'v1.0.0',
  MODEL: 'gemini-3.6-flash',           // يُستخدم callGemini_ من GeminiAI.gs
  MAX_FILE_SIZE_MB: 10,
  MAX_TRIPS_PER_BATCH: 50,
  
  // عتبات الثقة
  CONFIDENCE: {
    AUTO_MATCH: 0.90,      // 90%+ → مطابقة تلقائية
    SUGGEST_MATCH: 0.70,   // 70-90% → اقتراح قابل للتعديل
    MIN_ACCEPTABLE: 0.40   // <40% → رفض
  },
  
  // الحقول المسموح بكتابتها فقط (لا شيء غيرها)
  WRITABLE_FIELDS: [
    'Main_Driver',
    'Plate_Number',
    'Transport_Company',
    'Main_Transport_Company',
    'Driver_ID',
    'Driver_Iqama',
    'Driver_Assist',
    'Assist_Phone',
    'Driver_Photo'
  ],
  
  // الحقول المقدسة — ممنوع لمسها نهائياً
  PROTECTED_FIELDS: [
    'Operation_Number',
    'Date',
    'From',
    'To',
    'Movement_Type',
    'Flight_Number_Time',
    'Vehicle_Arrival_Time',
    'Pax_Count',
    'Group_Number',
    'Foreign_Agent',
    'Umrah_Company',
    'Amount_SAR',
    'Selling_Price',
    'Group_Leader_Mobile',
    'Notes',
    'Payment_Status',
    'Execution_Status'
  ]
};

// ═══════════════════════════════════════════════════════════════════
// 2. الدوال العامة (Public API) — تُستدعى من الواجهة
// ═══════════════════════════════════════════════════════════════════

/**
 * 🎯 الاستخراج الرئيسي — نقطة الدخول الموحدة
 * 
 * @param {Object} payload
 *   @param {string} payload.sourceType - 'pdf_text' | 'pdf_scanned' | 'image' | 'text' | 'clipboard'
 *   @param {string} payload.content    - النص أو base64 للصورة/PDF
 *   @param {string} payload.fileName   - اسم الملف (اختياري)
 *   @param {string} payload.selectedDate - YYYY-MM-DD (التاريخ المستهدف، افتراضي: الغد)
 *   @param {string} payload.userEmail  - بريد المستخدم (للتدقيق)
 * 
 * @returns {Object} نموذج JSON موحد (انظر النموذج المُتفق عليه)
 */
function driverAI_extractFromDocument(payload) {
  var startTime = new Date().getTime();
  
  try {
    var validation = validateExtractionPayload_(payload);
    if (!validation.ok) {
      return { status: 'error', message: validation.message, code: validation.code };
    }
    
    var sourceType = payload.sourceType;
    var selectedDate = payload.selectedDate || getTomorrowDate_();
    var userEmail = payload.userEmail || Session.getActiveUser().getEmail() || 'unknown';
    var selectedTransport = payload.transportCompany || '';
    var detectConflicts = payload.detectConflicts === true;
    
    logDriverAI_('EXTRACT_START', {
      sourceType: sourceType,
      fileName: payload.fileName || '',
      selectedDate: selectedDate,
      transport: selectedTransport,
      detectConflicts: detectConflicts,
      contentLength: (payload.content || '').length
    }, userEmail);
    
        // ✅ تشخيص حجم المحتوى
    var contentStr = String(payload.content || '');
    var contentKB = Math.round(contentStr.length / 1024);
    Logger.log('📊 [Extract] حجم المحتوى: ' + contentKB + 'KB | النوع: ' + sourceType);
    
    if (contentKB > 800) {
      Logger.log('⚠️ [Extract] المحتوى كبير جداً!');
    }

        // بناء السياق
    var context = driverAI_buildExtractionContext_(selectedDate, selectedTransport);
    if (selectedTransport) {
      context.selectedTransport = selectedTransport;
    }
    
    // ═══════════════════════════════════════════════════════════════
    // ✅ الحل الجذري: نُمرر نسخة من payload للـ prompt
    //    (بدون محتوى الصورة — يُرسل المحتوى فقط لـ Vision)
    // ═══════════════════════════════════════════════════════════════
    var isImage = (sourceType === 'image' || sourceType === 'pdf_scanned');
    var promptPayload = {
      sourceType: payload.sourceType,
      fileName: payload.fileName || '',
      selectedDate: payload.selectedDate,
      transportCompany: payload.transportCompany || '',
      content: isImage 
        ? '📸 صورة مرفقة — سيتم تحليلها بالبصر من قبل Gemini Vision'
        : (payload.content || '')
    };
    
    Logger.log('📊 [Extract] نوع: ' + sourceType + 
               ' | حجم content: ' + Math.round(String(payload.content || '').length / 1024) + 'KB');
    
    var prompt = buildDriverExtractionPrompt_(promptPayload, context);
    Logger.log('📊 [Extract] حجم prompt النهائي: ' + Math.round(prompt.length / 1024) + 'KB');
    
    
        // ✅ تطبيع النص المُدخل (تحويل Presentation Forms)
    if (sourceType === 'text' || sourceType === 'clipboard' || sourceType === 'pdf_text') {
      try {
        if (payload.content && payload.content.normalize) {
          payload.content = payload.content.normalize('NFKC');
        }
      } catch(e) {}
    }
    
    
        // ✅ حد 10MB (آمن جداً)
    if (isImage && payload.content) {
      var contentSize = String(payload.content).length;
      if (contentSize > 10 * 1024 * 1024) {
        return {
          status: 'error',
          message: 'حجم الصورة كبير جداً',
          code: 'IMAGE_TOO_LARGE'
        };
      }
    }
    
    if (isImage) {
      geminiResult = callGeminiVision_(prompt, payload.content, {
        temperature: 0.1,
        maxOutputTokens: 65536,
        expectJSON: true
      });
    } else {
      geminiResult = callGemini_(prompt, {
        temperature: 0.1,
        maxOutputTokens: 65536,
        expectJSON: true
      });
    }
    
    // ✅ تحقق من النتيجة
    if (!geminiResult || !geminiResult.ok) {
      return {
        status: 'error',
        message: 'فشل الاتصال بالذكاء الاصطناعي: ' + (geminiResult ? geminiResult.error : 'استجابة فارغة'),
        code: (geminiResult && geminiResult.code) || 'GEMINI_ERROR',
        attempts: (geminiResult && geminiResult.attempts) || 0
      };
    }
    
    // استخراج JSON
    var parsed = extractJSONFromText_(geminiResult.text);
    if (!parsed) {
      // ✅ تشخيص مفصل
      var diag = {
        textLen: (geminiResult.text || '').length,
        finishReason: geminiResult.finishReason || 'unknown',
        model: geminiResult.model || 'unknown',
        preview: String(geminiResult.text || '').substring(0, 800),
        startsWith: String(geminiResult.text || '').substring(0, 100),
        isHTML: /<html|<!DOCTYPE|<body/i.test(geminiResult.text || ''),
        isError: /error|quota|exceeded|blocked|safety/i.test(geminiResult.text || '')
      };
      Logger.log('🔍 [PARSE_ERROR] تفاصيل: ' + JSON.stringify(diag));
      
      var userMsg = 'فشل تحليل استجابة Gemini';
      if (diag.isError) userMsg = '⚠️ Gemini أعاد خطأ أو تجاوز الحصة';
      else if (diag.isHTML) userMsg = '⚠️ Gemini أعاد HTML بدل JSON';
      else if (geminiResult.finishReason === 'MAX_TOKENS') userMsg = '⚠️ الرد طويل جداً (MAX_TOKENS)';
      else if (diag.textLen === 0) userMsg = '⚠️ Gemini لم يُرجع أي نص';
      
      return {
        status: 'error',
        message: userMsg + ' — راجع Logs للتفاصيل',
        code: 'PARSE_ERROR',
        diagnostic: diag,
        raw: String(geminiResult.text || '').substring(0, 500)
      };
    }
    
    // ✅ معالجة النتائج — نُمرر payload للتحقق من الخيارات
    var processed = driverAI_processExtractionResult_(parsed, context, selectedDate, {
      detectConflicts: detectConflicts
    });
    
    processed.extractionTimeMs = new Date().getTime() - startTime;
    processed.sourceType = sourceType;
    processed.selectedDate = selectedDate;
    processed.attempts = geminiResult.attempts || 1;
    
    logDriverAI_('EXTRACT_SUCCESS', {
      tripsCount: (processed.trips || []).length,
      durationMs: processed.extractionTimeMs,
      confidence: processed.confidence,
      attempts: geminiResult.attempts || 1
    }, userEmail);
    
    return processed;
    
  } catch (e) {
    Logger.log('❌ [driverAI_extractFromDocument] ' + e.message);
    logDriverAI_('EXTRACT_ERROR', { error: e.message }, payload.userEmail || '');
    return {
      status: 'error',
      message: 'خطأ داخلي: ' + e.message,
      code: 'INTERNAL_ERROR'
    };
  }
}


/**
 * 🔄 استدعاء Gemini مع Retry ذكي — يحل مشكلة 503
 */
function callGeminiWithRetry_(prompt, options) {
  options = options || {};
  var maxRetries = 3;
  var lastError = null;
  var baseDelay = 2000; // 2 ثانية
  
  for (var attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      var result = callGemini_(prompt, options);
      
      // ✅ نجح
      if (result.ok) {
        result.retries = attempt - 1;
        if (attempt > 1) {
          Logger.log('✅ [Gemini Retry] نجح في المحاولة ' + attempt);
        }
        return result;
      }
      
      lastError = result;
      
      // ✅ إذا كان الخطأ 503 أو Rate Limit أو Overloaded → نعيد المحاولة
      var retryable = false;
      var errMsg = String(result.error || '').toLowerCase();
      var errCode = String(result.code || '');
      
      if (errCode === 'HTTP_503' || errCode === 'RATE_LIMIT' ||
          errMsg.indexOf('503') >= 0 ||
          errMsg.indexOf('overload') >= 0 ||
          errMsg.indexOf('high demand') >= 0 ||
          errMsg.indexOf('unavailable') >= 0 ||
          errMsg.indexOf('temporarily') >= 0 ||
          errMsg.indexOf('try again') >= 0) {
        retryable = true;
      }
      
      if (!retryable || attempt === maxRetries) {
        result.retries = attempt - 1;
        return result;
      }
      
      // ⏳ انتظار قبل المحاولة القادمة (Exponential Backoff + Jitter)
      var delay = baseDelay * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 1000);
      Logger.log('⏳ [Gemini Retry] المحاولة ' + attempt + ' فشلت (' + errCode + ') — انتظار ' + Math.round(delay/1000) + 'ث');
      Utilities.sleep(delay);
      
    } catch (e) {
      lastError = { ok: false, error: e.message, code: 'EXCEPTION' };
      if (attempt === maxRetries) {
        lastError.retries = attempt - 1;
        return lastError;
      }
      Utilities.sleep(baseDelay * attempt);
    }
  }
  
  if (lastError) {
    lastError.retries = maxRetries - 1;
    return lastError;
  }
  
  return { ok: false, error: 'فشل بعد جميع المحاولات', code: 'ALL_RETRIES_FAILED' };
}


/**
 * 📅 جلب تشغيلات تاريخ محدد (افتراضي: الغد)
 * 
 * @param {string} date - YYYY-MM-DD (اختياري)
 * @returns {Object} { operations: [], date: 'YYYY-MM-DD', count: N }
 */
function driverAI_getOperationsForDate(date) {
  try {
    var targetDate = date || getTomorrowDate_();
    
    // التحقق من الصيغة
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      return { status: 'error', message: 'صيغة تاريخ غير صحيحة: ' + targetDate };
    }
    
    // استخدام الدالة الموجودة في Code.gs
    var operations = getDriverMergeData(targetDate) || [];
    
    // إضافة معلومات إضافية
    operations.forEach(function(op) {
      op._hasDriver = !!(op.Main_Driver && op.Main_Driver.trim() !== '' && op.Main_Driver !== 'TBA');
      op._driverName = op._hasDriver ? String(op.Main_Driver).split('\n')[0].trim() : '';
      op._driverPhone = op._hasDriver ? (String(op.Main_Driver).split('\n')[1] || '').trim() : '';
      op._hasPlate = !!(op.Plate_Number && op.Plate_Number.trim() !== '');
    });
    
    return {
      status: 'ok',
      date: targetDate,
      operations: operations,
      count: operations.length,
      assigned: operations.filter(function(o) { return o._hasDriver; }).length,
      unassigned: operations.filter(function(o) { return !o._hasDriver; }).length
    };
    
  } catch (e) {
    Logger.log('❌ [driverAI_getOperationsForDate] ' + e.message);
    return { status: 'error', message: e.message, operations: [] };
  }
}


/**
 * 🎯 سياق التحليل الكامل (للواجهة — قبل الاستخراج)
 * يُستخدم لملء: قائمة تشغيلات الغد + السائقين + شركات النقل
 */
function driverAI_getExtractionContext(date) {
  try {
    var targetDate = date || getTomorrowDate_();
    
    // 1. تشغيلات التاريخ
    var opsResult = driverAI_getOperationsForDate(targetDate);
    if (opsResult.status !== 'ok') {
      return { status: 'error', message: opsResult.message };
    }
    
    // 2. سجل السائقين
    var registry = [];
    try {
      registry = getDriversRegistry() || [];
    } catch (e) {
      Logger.log('⚠️ فشل تحميل Driver_Registry: ' + e.message);
    }
    
    // 3. شركات النقل
    var transportCompanies = [];
    try {
      var lists = getListsDataServer() || {};
      transportCompanies = (lists.Transport_Companies || []).filter(function(x) { return x; });
    } catch (e) {
      Logger.log('⚠️ فشل تحميل Transport_Companies: ' + e.message);
    }
    
    // 4. قائمة الحقول المسموح بها (للتحقق النهائي)
    return {
      status: 'ok',
      date: targetDate,
      operations: opsResult.operations,
      operationsCount: opsResult.count,
      assignedCount: opsResult.assigned,
      unassignedCount: opsResult.unassigned,
      driverRegistry: registry.slice(0, 200), // أول 200 سائق
      transportCompanies: transportCompanies,
      writableFields: DRIVER_AI_CONFIG.WRITABLE_FIELDS,
      protectedFields: DRIVER_AI_CONFIG.PROTECTED_FIELDS,
      version: DRIVER_AI_CONFIG.VERSION
    };
    
  } catch (e) {
    Logger.log('❌ [driverAI_getExtractionContext] ' + e.message);
    return { status: 'error', message: e.message };
  }
}


/**
 * 💾 الحفظ الشامل — تنفيذ عمليات متعددة على دفعة رحلات
 * 
 * @param {Object} payload
 *   @param {Array} payload.trips - الرحلات المُعتمدة من المستخدم
 *   @param {Object} payload.options - { syncCalendar, addNewDrivers, detectConflicts }
 *   @param {string} payload.userEmail
 * 
 * @returns {Object} { status, saved, failed, errors, calendarResult, newDrivers }
 */
function driverAI_saveBatchTrips(payload) {
  // ⚡ نستخدم النسخة السريعة الجديدة
  return driverAI_saveBatchTrips_FAST(payload);
}


/**
 * 🔄 معالج المزامنة الخلفية — يعمل تلقائياً
 */
function processPendingCalendarSyncs_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var pendingStr = props.getProperty('PENDING_CAL_SYNC') || '{}';
    var pending = {};
    try { pending = JSON.parse(pendingStr); } catch(e) { return; }
    
    var keys = Object.keys(pending);
    if (!keys.length) return;
    
    Logger.log('🔄 [Calendar BG] معالجة ' + keys.length + ' مزامنة');
    
    keys.forEach(function(opNum) {
      try {
        var item = pending[opNum];
        calAddOperation(opNum, '', item.email || '');
        Logger.log('✅ [Calendar BG] ' + opNum);
      } catch(e) {
        Logger.log('⚠️ [Calendar BG] فشل ' + opNum + ': ' + e.message);
      }
      delete pending[opNum];
    });
    
    // احفظ الباقي أو امسح
    if (Object.keys(pending).length === 0) {
      props.deleteProperty('PENDING_CAL_SYNC');
    } else {
      props.setProperty('PENDING_CAL_SYNC', JSON.stringify(pending));
    }
    
  } catch(e) {
    Logger.log('❌ [processPendingCalendarSyncs_] ' + e.message);
  }
}


/**
 * 🌐 فحص حالة مزامنة التقويم (للواجهة)
 */
function driverAI_checkCalendarSyncStatus() {
  try {
    var props = PropertiesService.getScriptProperties();
    var pendingStr = props.getProperty('PENDING_CAL_SYNC') || '{}';
    var pending = {};
    try { pending = JSON.parse(pendingStr); } catch(e) {}
    var count = Object.keys(pending).length;
    return {
      status: 'ok',
      pending: count,
      isSynced: count === 0,
      message: count === 0 ? '✅ كل شيء متزامن' : '⏳ ' + count + ' قيد المزامنة'
    };
  } catch(e) {
    return { status: 'error', message: e.message };
  }
}


/**
 * 💬 بناء رسالة واتساب جاهزة لاستبدال سائق
 * 
 * @param {Object} payload
 *   @param {Object} payload.trip - الرحلة بكامل بياناتها
 *   @param {String} payload.oldDriver - اسم السائق القديم
 *   @param {String} payload.newDriver - اسم السائق الجديد
 *   @param {String} payload.newPhone - جوال السائق الجديد
 *   @param {String} payload.newPlate - لوحة السائق الجديد
 *   @param {String} payload.target - 'operations' | 'agent' | 'driver'
 * 
 * @returns {Object} { status, message, whatsappUrl }
 */
function driverAI_buildSwapWhatsAppMsg(payload) {
  try {
    var trip = payload.trip || {};
    var oldDriver = payload.oldDriver || 'غير محدد';
    var newDriver = payload.newDriver || 'غير محدد';
    var newPhone = payload.newPhone || '';
    var newPlate = payload.newPlate || '';
    var target = payload.target || 'operations';
    
    var op = trip.Operation_Number || '—';
    var date = trip.Date || '—';
    var from = trip.From || '—';
    var to = trip.To || '—';
    var time = trip.Vehicle_Arrival_Time || '—';
    var group = trip.Group_Number || '—';
    var agent = trip.Foreign_Agent || '—';
    var umrah = trip.Umrah_Company || '—';
    var pax = trip.Pax_Count || '—';
    var leader = trip.Group_Leader_Mobile || '—';
    
    var userName = '';
    var userEmail = payload.userEmail || Session.getActiveUser().getEmail() || '';
    try {
      var userData = getUserDataByEmail(userEmail);
      userName = userData.name || 'إدارة التشغيل';
    } catch (e) {
      userName = 'إدارة التشغيل';
    }
    
    var msg = '';
    msg += '🔄 *إشعار استبدال سائق*\n\n';
    msg += '🔢 التشغيل: *' + op + '*\n';
    msg += '📅 التاريخ: ' + date + '\n';
    msg += '📍 المسار: ' + from + ' → ' + to + '\n';
    msg += '⏰ وقت الحضور: ' + time + '\n';
    msg += '🗂️ المجموعة: ' + group + '\n';
    msg += '🤝 الوكيل: ' + agent + '\n';
    msg += '🕋 شركة العمرة: ' + umrah + '\n';
    msg += '👥 الركاب: ' + pax + '\n';
    msg += '👤 رئيس المجموعة: ' + leader + '\n\n';
    msg += '━━━━━━━━━━━━━━━\n';
    msg += '❌ *السائق السابق:*\n';
    msg += '   ' + oldDriver + '\n\n';
    msg += '✅ *السائق الجديد:*\n';
    msg += '   ' + newDriver + '\n';
    if (newPhone) msg += '   📱 ' + newPhone + '\n';
    if (newPlate) msg += '   🅿️ ' + newPlate + '\n';
    msg += '━━━━━━━━━━━━━━━\n\n';
    msg += '👤 ' + userName + '\n';
    msg += '🏢 SkyTouch Operations';
    
    var encoded = encodeURIComponent(msg);
    var whatsappUrl = 'https://wa.me/?text=' + encoded;
    
    return {
      status: 'ok',
      message: msg,
      whatsappUrl: whatsappUrl,
      charCount: msg.length
    };
    
  } catch (e) {
    Logger.log('❌ [driverAI_buildSwapWhatsAppMsg] ' + e.message);
    return { status: 'error', message: e.message };
  }
}


// ═══════════════════════════════════════════════════════════════════
// 3. بناء سياق الاستخراج
// ═══════════════════════════════════════════════════════════════════

function driverAI_buildExtractionContext_(selectedDate, transportCompany) {
  var context = {
    selectedDate: selectedDate,
    operations: [],
    drivers: [],
    companies: [],
    filteredByTransport: transportCompany || ''
  };
  
  try {
    // ✅ Cache للسياق — يشمل شركة النقل في المفتاح
    var cache = CacheService.getScriptCache();
    var cacheKey = 'driver_ai_ctx_' + selectedDate + '_' + (transportCompany || 'all');
    var cached = cache.get(cacheKey);
    if (cached) {
      try { return JSON.parse(cached); } catch(e) {}
    }
    
    // 1. تشغيلات التاريخ المحدد
    var opsResult = driverAI_getOperationsForDate(selectedDate);
    if (opsResult.status === 'ok') {
      context.operations = opsResult.operations;
    }
    
    // 2. سجل السائقين — ✅ فلترة حسب شركة النقل
    try {
      var registry = getDriversRegistry() || [];
      
      // ✅ فلترة حسب الشركة
      var filtered = registry;
      if (transportCompany) {
        var tNorm = String(transportCompany).trim().toLowerCase();
        filtered = registry.filter(function(d) {
          var dComp = String(d.company || '').trim().toLowerCase();
          if (!dComp) return false;
          // مطابقة كاملة أو جزئية
          return dComp === tNorm || 
                 dComp.indexOf(tNorm) >= 0 || 
                 tNorm.indexOf(dComp) >= 0;
        });
        
        Logger.log('🎯 [Context] فلترة السائقين: ' + filtered.length + 
                   ' من أصل ' + registry.length + ' — شركة: ' + transportCompany);
        
        // ✅ إذا الفلتر أعطى نتائج قليلة جداً (< 5) → خذ كل الشركة + إضافة السائقين المطابقين للشركات المشابهة
        if (filtered.length < 5) {
          Logger.log('⚠️ [Context] نتائج الفلترة قليلة — استخدام القائمة الكاملة');
          filtered = registry;
        }
      }
      
      // ✅ إرسال حتى 200 سائق (أسماء كاملة فقط لتقليل التوكنات)
      context.drivers = filtered.slice(0, 200).map(function(d) {
        return {
          name: String(d.name || '').trim(),
          phone: String(d.phone || '').trim(),
          plate: String(d.plate || '').trim(),
          company: String(d.company || '').trim()
        };
      }).filter(function(d) { return d.name; });
      
    } catch (e) {
      Logger.log('⚠️ [Context] فشل تحميل السائقين: ' + e.message);
    }
    
    // 3. شركات النقل
    try {
      var lists = getListsDataServer() || {};
      context.companies = (lists.Transport_Companies || []).filter(function(x) { return x; });
    } catch (e) {
      Logger.log('⚠️ [Context] فشل تحميل الشركات: ' + e.message);
    }
    
    // ✅ احفظ في Cache
    try {
      cache.put(cacheKey, JSON.stringify(context), 1800);
    } catch(e) {}
    
  } catch (e) {
    Logger.log('❌ [driverAI_buildExtractionContext_] ' + e.message);
  }
  
  return context;
}


function driverAI_processExtractionResult_(parsed, context, selectedDate, options) {
  options = options || {};
  
  var result = {
    status: 'ok',
    confidence: 0,
    company: null,
    trips: [],
    conflicts: [],
    globalWarnings: [],
    suggestions: {
      newCompanyToAdd: null,
      newDriverToAdd: [],
      unmatchedTrips: 0
    }
  };
  
  try {
    // 1. الشركة
    if (parsed.company) {
      result.company = driverAI_matchCompany_(parsed.company, context.companies);
    }
    
    // 2. الرحلات
    var rawTrips = parsed.trips || [];
    var confSum = 0;
    var confCount = 0;
    
    rawTrips.forEach(function(rawTrip, idx) {
      try {
        var processed = driverAI_processOneTrip_(rawTrip, context, selectedDate, idx + 1);
        result.trips.push(processed);
        
        if (processed.matching && typeof processed.matching.confidence === 'number') {
          confSum += processed.matching.confidence;
          confCount++;
        }
        
        if (processed.matching && processed.matching.level === 'failed') {
          result.suggestions.unmatchedTrips++;
        }
        
        if (processed.driver && processed.driver.name) {
          var isNew = !context.drivers.some(function(d) {
            return driverAI_similarityScore_(d.name, processed.driver.name) > 0.85;
          });
          if (isNew) {
            result.suggestions.newDriverToAdd.push({
              name: processed.driver.name,
              phone: processed.driver.phone || '',
              op: processed.operationNumber ? processed.operationNumber.raw : ''
            });
          }
        }
        
      } catch (tripErr) {
        Logger.log('⚠️ [ProcessTrip ' + idx + '] ' + tripErr.message);
        result.trips.push({
          tripIndex: idx + 1,
          error: tripErr.message,
          raw: rawTrip
        });
      }
    });
    
    // 3. الثقة الإجمالية
    result.confidence = confCount > 0 ? Math.round((confSum / confCount) * 100) / 100 : 0;
    
    // ✅ كشف التعارضات — يعتمد على خيار المستخدم فقط
    var shouldDetectConflicts = options.detectConflicts === true;
    
    if (result.trips.length > 1 && shouldDetectConflicts) {
      Logger.log('🔍 [Conflicts] كشف التعارضات مفعّل — بدء الفحص');
      result.conflicts = driverAI_detectBatchConflicts_(result.trips);
      Logger.log('✅ [Conflicts] انتهى — ' + result.conflicts.length + ' تعارض');
    } else {
      result.conflicts = [];
      Logger.log('⚡ [Conflicts] كشف التعارضات معطّل');
    }
    
        // ✅ فحص التكرار — تحذيرات مهمة
    var dupWarnings = driverAI_checkDuplicates_(result.trips);
    if (dupWarnings.length > 0) {
      result.globalWarnings = (result.globalWarnings || []).concat(dupWarnings);
    }
    
    // 5. التحذيرات العامة
    if (parsed.globalWarnings && Array.isArray(parsed.globalWarnings)) {
      result.globalWarnings = (result.globalWarnings || []).concat(parsed.globalWarnings);
    }
    
    // 5. التحذيرات العامة
    if (parsed.globalWarnings && Array.isArray(parsed.globalWarnings)) {
      result.globalWarnings = parsed.globalWarnings;
    }
    
    if (rawTrips.length === 0) {
      result.globalWarnings.push('⚠️ لم يتم استخراج أي رحلة من الملف');
    }
    
    // 6. ملخص
    var autoMatched = result.trips.filter(function(t) {
      return t.matching && t.matching.level === 'direct';
    }).length;
    var suggested = result.trips.filter(function(t) {
      return t.matching && t.matching.level === 'contextual';
    }).length;
    var failed = result.trips.filter(function(t) {
      return t.matching && t.matching.level === 'failed';
    }).length;
    
    result.summary = {
      total: result.trips.length,
      autoMatched: autoMatched,
      suggested: suggested,
      failed: failed,
      needsReview: suggested + failed
    };
    
  } catch (e) {
    Logger.log('❌ [driverAI_processExtractionResult_] ' + e.message);
    result.status = 'error';
    result.message = e.message;
  }
  
  return result;
}


// ═══════════════════════════════════════════════════════════════════
// 🎯 بناء Prompt نظيف — بدون قائمة السائقين (يحل مشكلة الأسماء)
// ═══════════════════════════════════════════════════════════════════
function buildDriverExtractionPrompt_(payload, context) {
  // ✅ فرز ذكي: الصور لها Prompt مختلف لتفادي تشتيت Gemini
  if (payload.sourceType === 'image') {
    return buildDriverExtractionPromptForImage_(payload, context);
  }
  
  // ✅ ضمان: لا base64 في الـ prompt أبداً
  var content = String(payload.content || '');
  var sourceHint = getSourceTypeHint_(payload.sourceType);
  
  if (content.indexOf('data:image/') === 0) {
    content = '📸 صورة مرفقة — سيتم تحليلها بالبصر';
    Logger.log('🛡️ [Prompt] تم حذف base64 من الـ prompt');
  }
  
  Logger.log('📊 [Prompt] حجم المحتوى النهائي: ' + Math.round(content.length / 1024) + 'KB');
  
  var selectedDate = context.selectedDate;
  var operations = context.operations || [];
  var drivers = context.drivers || [];
  var companies = context.companies || [];
  var selectedTransport = context.selectedTransport || '';

  // 1. قائمة التشغيلات
  var opsList = operations.slice(0, 50).map(function(op) {
    var opNum = op.Operation_Number || '';
    var from = op.From || '';
    var to = op.To || '';
    var time = op.Vehicle_Arrival_Time || '';
    var pax = op.Pax_Count || '';
    var hasDriver = op._hasDriver ? 'مُعيَّن: ' + op._driverName : 'بدون سائق';
    return '• ' + opNum + ' | ' + from + ' → ' + to + ' | ' + time + ' | ' + pax + ' راكب | ' + hasDriver;
  }).join('\n');
  
  // ✅ 200 سائق مع الاسم الكامل والجوال واللوحة
  // ✅ قلّل عدد السائقين المُرسلين — فقط من نفس شركة النقل المختارة
  var relevantDrivers = drivers;
  if (selectedTransport) {
    var tNorm = String(selectedTransport).trim().toLowerCase();
    relevantDrivers = drivers.filter(function(d) {
      var dComp = String(d.company || '').trim().toLowerCase();
      if (!dComp) return false;
      return dComp === tNorm || dComp.indexOf(tNorm) >= 0 || tNorm.indexOf(dComp) >= 0;
    });
    // إذا النتائج قليلة جداً — استخدم القائمة الكاملة
    if (relevantDrivers.length < 10) relevantDrivers = drivers;
  }
  
  // ✅ حد 80 سائق بدل 200 (يكفي + يوفر توكنات)
  var driversList = relevantDrivers.slice(0, 80).map(function(d) {
    var parts = [d.name];
    if (d.phone) parts.push('| ' + d.phone);
    if (d.plate) parts.push('| ' + d.plate);
    if (d.company) parts.push('| ' + d.company);
    return '• ' + parts.join(' ');
  }).join('\n');
  
  var companiesList = companies.join(' | ');
  
  var isImage = (payload.sourceType === 'image' || payload.sourceType === 'pdf_scanned');
  if (isImage) {
    content = '(الصورة مرفقة بشكل منفصل — حلل محتواها البصري واستخرج البيانات)';
  }
  
  return (
    'أنت محلل بيانات متخصص في استخراج بيانات السائقين من مستندات شركات النقل.\n' +
    'مهمتك: قراءة المحتوى المُرسل واستخراج بيانات السائقين والمركبات بشكل دقيق.\n' +
    '⛔ قاعدة ذهبية: أنت تقترح فقط. لا تخترع بيانات. لا تخمّن. عند الشك → اترك الحقل null.\n\n' +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '📅 سياق العملية\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    'التاريخ المستهدف للمطابقة: ' + selectedDate + '\n' +
    'عدد التشغيلات المتاحة في هذا التاريخ: ' + operations.length + '\n\n' +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '📋 التشغيلات المتاحة للمطابقة (رقم التشغيل | المسار | الوقت | الركاب | الحالة)\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    (opsList || '(لا توجد تشغيلات في هذا التاريخ)') + '\n\n' +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '👥 سجل السائقين المسجلين (لتوحيد الأسماء فقط)\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    (driversList || '(السجل فارغ)') + '\n\n' +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '🏢 شركات النقل المسجلة\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    (companiesList || '(لا يوجد)') + '\n\n' +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '📄 المحتوى المُدخل (' + sourceHint + ')\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    (isImage 
      ? content + '\n\n' 
      : '"""\n' + content + '\n"""\n\n') +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '🎯 تعليمات الاستخراج\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n' +
    
    '1️⃣ *الشركة المُرسلة (company):*\n' +
    '   • استخرج اسم شركة النقل من الترويسة أو التوقيع أو بداية الرسالة\n' +
    '   • قد يكون بالعربية أو الإنجليزية أو كلاهما\n' +
    '   • ابحث عن أقرب تطابق في "شركات النقل المسجلة"\n\n' +
    
    '2️⃣ *الرحلات (trips):*\n' +
    '   • استخرج كل رحلة/حجز في الملف ككائن مستقل\n' +
    '   • قد تكون في جدول PDF، أو نص مرقّم، أو رسائل متعددة\n\n' +
    
    '0. *🚨 قاعدة ذهبية — منع الخلط بين الصفوف:*\n' +
    '   • الجدول يحتوي على صفوف. كل صف **دولة مستقلة** لها سائقها ورقم جوالها\n' +
    '   • عند القراءة، **ابدأ من أعلى الصف واقرأ الأعمدة من اليمين إلى اليسار**\n' +
    '   • تحقق مرتين: هل هذا الاسم ينتمي لهذا الصف؟ أو جاء من الصف المجاور؟\n' +
    '   • إذا رأيت نفس الاسم في **صفين مختلفين** → 🛑 خطأ! أعد القراءة\n' +
    '   • إذا رأيت نفس رقم التشغيل مرتين → 🛑 خطأ! أعد القراءة\n' +
    '   • الأسماء العربية **متشابهة** لكنها مختلفة ("محمد خان" ≠ "محمد حسين")\n' +
    '   • اقرأ الاسم **حرفاً حرفاً** — لا تخمّن من الذاكرة\n' +
    '   • إذا كان النص غير واضح، اتركه `null` بدلاً من التخمين\n\n' +
    '0.1. *⚠️ تحقق نهائي قبل الإخراج:*\n' +
    '   • عدّ الرحلات: يجب أن يكون العدد مساوياً لعدد الصفوف في الجدول\n' +
    '   • كل سائق فريد برقمه — إن تكرر اسمان، فهناك خلط\n\n' +
    
    '2️⃣ *⚠️ لكل صف في الجدول بياناته الخاصة — قاعدة ذهبية:*\n' +
    '   • لا تخلط بين بيانات صف وصف آخر\n' +
    '   • كل صف يحتوي على: رقم حجز + تاريخ + وقت + سائق + مركبة + وجهات\n' +
    '   • اقرأ اسم السائق ورقم جواله من **نفس الصف** فقط\n' +
    '   • إذا كان الصف يحتوي على سطرين أو ثلاثة للجوال، استخرج **كل الأرقام**\n' +
    '   • تحقق من أن رقم التشغيل (B346 · B358 · B347 · B350 · B320) لا يتكرر مع نفس السائق\n\n' +

    '3️⃣ *رقم التشغيل (operationNumber):*\n' +
    '   • ⚠️ استخرجه كما هو حرفياً — لا تحوّل B إلى S أو العكس\n' +
    '   • صيغ محتملة: B285, S158, C012, H045, G003, R001, B283\n' +
    '   • الحرف الأول مهم جداً (يحدد نوع المركبة)\n\n' +
    
    '4️⃣ *بيانات السائق (driver):*\n' +
    '   • ⚠️ *مهم جداً — القاعدة الذهبية*: إذا وجدت السائق في "السائقون المسجلون" أعلاه (سواء بالاسم أو الجوال أو اللوحة)، استخدم **الاسم الكامل الحرفي** من تلك القائمة (لا تختصره، لا تعدّله)\n' +
    '   • مثال: في القائمة "محمد علم محمد صاحب | 2640748394" → driver.name = "محمد علم محمد صاحب" (وليس "محمد")\n' +
    '   • في حال عدم وجوده في القائمة، استخدم الاسم من النص كما هو\n' +
    '   • الجوال — احذف الرموز (شرطات، مسافات) واحتفظ بالأرقام فقط\n' +
    '   • الجوال الثاني (إن وُجد) → driver.phoneAlt\n' +
    '   • الجنسية (إن ذُكرت) → driver.nationality\n' +
    '   • رقم الهوية → driver.idNumber\n' +
    '   • رقم الإقامة → driver.iqama\n\n' +
    
    '5️⃣ *المساعد (assistant):*\n' +
    '   • قد يظهر في عمود منفصل للخطوط الطويلة\n' +
    '   • اسم + جوال\n' +
    '   • إذا لم يوجد → null\n\n' +
    
    '6️⃣ *المركبة (vehicle):*\n' +
    '   • رقم اللوحة: استخرجه كما هو (167 | 7888 LXA | أ ر س 4939)\n' +
    '   • ⚠️ لا تُحوّل الأرقام العربية إلى إنجليزية أو العكس\n' +
    '   • نوع المركبة: (كنج لونج حافلة | تويوتا كوستر | اسياستار...)\n' +
    '   • عدد المقاعد (إن ذُكر)\n\n' +
    
    '7️⃣ *المطابقة (matching):*\n' +
    '   • ابحث في "التشغيلات المتاحة" عن تطابق مع رقم التشغيل\n' +
    '   • إذا وجدت مطابقة مباشرة → level = "direct", confidence = 0.95-1.0\n' +
    '   • إذا لم تجد بالرقم، ابحث بالسياق (نفس الشركة + نفس الوقت) → "contextual", 0.70-0.90\n' +
    '   • إذا لم تجد → "failed", 0.0\n' +
    '   • أدرج أفضل 3 مرشحين في candidates\n\n' +
    
    '8️⃣ *التواريخ والأوقات المستخرجة (extractedFields):*\n' +
    '   • إن ذُكر تاريخ في الملف → extractedFields.date (YYYY-MM-DD)\n' +
    '   • إن ذُكر وقت → extractedFields.time (HH:mm بنظام 24 ساعة)\n' +
    '   • إن ذُكر مسار → extractedFields.route\n' +
    '   • إن ذُكر عدد ركاب → extractedFields.pax\n' +
    '   • الحالة (OK / ملغي...) → extractedFields.status\n\n' +
    
    '9️⃣ *التحذيرات (warnings):*\n' +
    '   • أضف تحذيراً عند:\n' +
    '     - نقص حقل مهم (تاريخ، وقت، مسار)\n' +
    '     - تعارض واضح\n' +
    '     - صيغة غريبة (لوحة عربية، رقم هاتف غريب)\n' +
    '     - رحلة بدون رقم تشغيل\n\n' +
    
    '🔟 *قواعد صارمة:*\n' +
    '   ⛔ لا تخترع بيانات غير موجودة في النص\n' +
    '   ⛔ لا تُحوّل أرقام التشغيل\n' +
    '   ⛔ لا تُحوّل الأرقام العربية/الإنجليزية\n' +
    '   ⛔ لا تُدرج بيانات من ذاكرتك عن الشركات\n' +
    '   ✅ استخدم null للحقول غير الموجودة\n' +
    '   ✅ التزم بصيغة JSON بدقة\n\n' +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '📋 صيغة JSON المطلوبة\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '{\n' +
    '  "company": {\n' +
    '    "rawName": "الاسم كما هو في الملف",\n' +
    '    "matchedNameAr": "أقرب تطابق من القائمة" أو null,\n' +
    '    "matchedNameEn": "English name" أو null,\n' +
    '    "isRegistered": true/false,\n' +
    '    "source": "header | signature | body"\n' +
    '  },\n' +
    '  "trips": [\n' +
    '    {\n' +
    '      "tripIndex": 1,\n' +
    '      "operationNumber": {\n' +
    '        "raw": "B285",\n' +
    '        "normalized": "B285",\n' +
    '        "preserved": true\n' +
    '      },\n' +
    '      "matching": {\n' +
    '        "level": "direct | contextual | failed",\n' +
    '        "matchedOp": "B285" أو null,\n' +
    '        "matchedDate": "YYYY-MM-DD" أو null,\n' +
    '        "confidence": 0.98,\n' +
    '        "candidates": []\n' +
    '      },\n' +
    '      "driver": {\n' +
    '        "name": "..." أو null,\n' +
    '        "phone": "..." أو null,\n' +
    '        "phoneAlt": "..." أو null,\n' +
    '        "nationality": "..." أو null,\n' +
    '        "idNumber": "..." أو null,\n' +
    '        "iqama": "..." أو null\n' +
    '      },\n' +
    '      "assistant": {\n' +
    '        "name": "..." أو null,\n' +
    '        "phone": "..." أو null\n' +
    '      },\n' +
    '      "vehicle": {\n' +
    '        "plateNumber": "..." أو null,\n' +
    '        "vehicleType": "..." أو null,\n' +
    '        "capacity": null\n' +
    '      },\n' +
    '      "extractedFields": {\n' +
    '        "date": "YYYY-MM-DD" أو null,\n' +
    '        "time": "HH:mm" أو null,\n' +
    '        "route": "..." أو null,\n' +
    '        "pax": null,\n' +
    '        "status": "..." أو null\n' +
    '      },\n' +
    '      "warnings": []\n' +
    '    }\n' +
    '  ],\n' +
    '  "globalWarnings": []\n' +
    '}\n\n' +
    
    '⚠️ أخرج JSON فقط بدون أي شرح أو ```json.\n' +
    '▶ ابدأ الآن:'
  );
}


function getSourceTypeHint_(sourceType) {
  var hints = {
    'pdf_text': 'PDF نصي — استخرج بحذر من الجداول',
    'pdf_scanned': 'PDF مصور — قد يحتوي ضوضاء OCR',
    'image': 'صورة — قد يحتوي ضوضاء OCR',
    'text': 'نص منسوخ — استخرج مباشرة',
    'clipboard': 'نص من الحافظة — استخرج مباشرة',
    'whatsapp': 'رسالة واتساب — نص بسيط، تنسيق حر'
  };
  return hints[sourceType] || 'نص عام';
}


// ═══════════════════════════════════════════════════════════════════
// 5. معالجة رحلة واحدة (مطابقة + تحقق)
// ═══════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════
// 🎯 معالجة رحلة — اسم الصورة مقدس (لا يُستبدل)
// ═══════════════════════════════════════════════════════════════════
function driverAI_processOneTrip_(rawTrip, context, selectedDate, tripIndex) {
  var trip = {
    tripIndex: rawTrip.tripIndex || tripIndex,
    operationNumber: normalizeOperationNumber_(rawTrip.operationNumber),
    matching: null,
    driver: normalizeDriver_(rawTrip.driver),
    assistant: normalizeAssistant_(rawTrip.assistant),
    vehicle: normalizeVehicle_(rawTrip.vehicle),
    extractedFields: normalizeExtractedFields_(rawTrip.extractedFields),
    validation: { isComplete: false, missingFields: [], warnings: [], canSave: true },
    warnings: rawTrip.warnings || []
  };
  
  // ✅ مطابقة ذكية مع السجل الرسمي
  if (trip.driver && trip.driver.name && context.drivers && context.drivers.length) {
    var matched = driverAI_matchDriverToRegistry_(
      trip.driver.name,
      trip.driver.phone,
      context.drivers
    );
    
    if (matched && matched.score >= 0.65) {
      Logger.log('🎯 [DriverMatch] "' + trip.driver.name + '" → "' + matched.name + 
                 '" (' + matched.method + ' · ' + Math.round(matched.score * 100) + '%)');
      trip.driver.originalName = trip.driver.name;
      trip.driver.name = matched.name;
      trip.driver.matchScore = matched.score;
      trip.driver.matchMethod = matched.method;
      
      if (trip.driver.originalName) {
        var origLen = normalizeArabic_(trip.driver.originalName).length;
        var newLen = normalizeArabic_(matched.name).length;

        if (newLen > origLen + 5) {
          trip.warnings.push(
            '⚠️ تم إكمال الاسم: "' + trip.driver.originalName + '" ← "' + matched.name + '"'
          );
        } else if (normalizeArabic_(trip.driver.originalName) !== normalizeArabic_(matched.name)) {
          trip.warnings.push(
            'ℹ️ تم توحيد الاسم: "' + trip.driver.originalName + '" ← "' + matched.name + '"'
          );
        }
      }
    } else {
      Logger.log('⚠️ [DriverMatch] لم يتم إيجاد تطابق لـ "' + trip.driver.name + 
                 '" (أفضل: ' + Math.round((matched ? matched.score : 0) * 100) + '%)');
    }
  }
  
  trip.matching = driverAI_matchTripToOperation_(trip, context.operations);
  trip.validation = validateTripCompleteness_(trip);
  trip.confidence = computeTripConfidence_(trip);
  
  return trip;
}


/**
 * 🎯 محرك المطابقة (4 مستويات)
 */
function driverAI_matchTripToOperation_(trip, operations) {
  var result = {
    level: 'failed',
    matchedOp: null,
    matchedDate: null,
    matchedGroup: null,
    confidence: 0,
    candidates: []
  };
  
  if (!operations || !operations.length) {
    result.reason = 'لا توجد تشغيلات متاحة';
    return result;
  }
  
  var opNum = trip.operationNumber ? trip.operationNumber.raw : '';
  if (!opNum) {
    result.reason = 'رقم التشغيل مفقود في الملف';
    // نستخدم السياق للمحاولة
    return driverAI_contextualMatch_(trip, operations);
  }
  
  // ─── المستوى 1: مطابقة مباشرة ───
  var exact = operations.filter(function(op) {
    return String(op.Operation_Number || '').trim().toUpperCase() === opNum.toUpperCase();
  });
  
  if (exact.length === 1) {
    result.level = 'direct';
    result.matchedOp = exact[0].Operation_Number;
    result.matchedDate = exact[0].Date;
    result.matchedGroup = exact[0].Group_Number;
    result.confidence = 0.98;
    result.candidates = [formatCandidate_(exact[0])];
    return result;
  }
  
  // ─── المستوى 2: مطابقة بالسياق ───
  return driverAI_contextualMatch_(trip, operations, opNum);
}


function driverAI_contextualMatch_(trip, operations, opNum) {
  var result = {
    level: 'failed',
    matchedOp: null,
    matchedDate: null,
    matchedGroup: null,
    confidence: 0,
    candidates: []
  };
  
  // نقاط لكل تشغيل محتمل
  var scored = operations.map(function(op) {
    var score = 0;
    var reasons = [];
    
    // 1. تطابق جزئي في الرقم (B285 vs B28)
    if (opNum) {
      var opNumClean = String(opNum).replace(/[^A-Z0-9]/gi, '').toUpperCase();
      var opClean = String(op.Operation_Number || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
      if (opClean.indexOf(opNumClean) === 0 || opNumClean.indexOf(opClean) === 0) {
        score += 0.5;
        reasons.push('رقم مشابه');
      }
    }
    
    // 2. تطابق الوقت
    var tripTime = trip.extractedFields ? trip.extractedFields.time : null;
    if (tripTime && op.Vehicle_Arrival_Time) {
      var t1 = normalizeTime_(tripTime);
      var t2 = normalizeTime_(op.Vehicle_Arrival_Time);
      if (t1 && t2 && t1 === t2) {
        score += 0.3;
        reasons.push('وقت متطابق');
      }
    }
    
    // 3. تطابق المسار
    var tripRoute = trip.extractedFields ? trip.extractedFields.route : null;
    if (tripRoute) {
      var routeNorm = tripRoute.replace(/\s+/g, '').replace(/[ـ\-]/g, '');
      var opRoute = ((op.From || '') + (op.To || '')).replace(/\s+/g, '').replace(/[ـ\-]/g, '');
      if (opRoute.indexOf(routeNorm.substring(0, 8)) >= 0) {
        score += 0.2;
        reasons.push('مسار مشابه');
      }
    }
    
    // 4. تطابق عدد الركاب
    var tripPax = trip.extractedFields ? trip.extractedFields.pax : null;
    if (tripPax && op.Pax_Count && Number(tripPax) === Number(op.Pax_Count)) {
      score += 0.15;
      reasons.push('عدد ركاب متطابق');
    }
    
    // 5. الرحلة لم تُعيَّن بعد (أفضلية)
    if (!op._hasDriver) {
      score += 0.05;
      reasons.push('بدون سائق');
    }
    
    return {
      op: op,
      score: score,
      reasons: reasons
    };
  }).sort(function(a, b) { return b.score - a.score; });
  
  // أفضل 3 مرشحين
  result.candidates = scored.slice(0, 3)
    .filter(function(s) { return s.score > 0.1; })
    .map(function(s) { return formatCandidate_(s.op, s.score, s.reasons); });
  
  if (scored.length > 0 && scored[0].score >= 0.6) {
    result.level = 'contextual';
    result.matchedOp = scored[0].op.Operation_Number;
    result.matchedDate = scored[0].op.Date;
    result.matchedGroup = scored[0].op.Group_Number;
    result.confidence = Math.min(scored[0].score, 0.89); // حد أقصى 89% للسياقي
    result.reason = scored[0].reasons.join(' + ');
  } else if (scored.length > 0 && scored[0].score >= 0.3) {
    result.level = 'suggested';
    result.confidence = scored[0].score;
    result.reason = 'مرشح واحد بمستوى ضعيف';
  } else {
    result.reason = 'لا يوجد أي مرشح مقنع';
  }
  
  return result;
}


function formatCandidate_(op, score, reasons) {
  return {
    op: op.Operation_Number || '',
    date: op.Date || '',
    from: op.From || '',
    to: op.To || '',
    time: op.Vehicle_Arrival_Time || '',
    pax: op.Pax_Count || '',
    group: op.Group_Number || '',
    hasDriver: !!op._hasDriver,
    currentDriver: op._driverName || '',
    score: score || 0,
    reasons: reasons || []
  };
}


// ═══════════════════════════════════════════════════════════════════
// 6. كشف التعارضات
// ═══════════════════════════════════════════════════════════════════

function driverAI_detectBatchConflicts_(trips) {
  var conflicts = [];
  
  // 1. تعارض السائقين (نفس السائق في أكثر من رحلة)
  var byDriver = {};
  trips.forEach(function(t) {
    var name = t.driver && t.driver.name;
    if (!name) return;
    var normalized = normalizeDriverName_(name);
    if (!normalized) return;
    
    if (!byDriver[normalized]) {
      byDriver[normalized] = { original: name, trips: [] };
    }
    byDriver[normalized].trips.push({
      op: t.operationNumber ? t.operationNumber.raw : '—',
      time: t.extractedFields ? t.extractedFields.time : '',
      date: t.extractedFields ? t.extractedFields.date : ''
    });
  });
  
  Object.keys(byDriver).forEach(function(key) {
    var entry = byDriver[key];
    if (entry.trips.length > 1) {
      conflicts.push({
        type: 'driver_double_booked',
        severity: 'high',
        driver: entry.original,
        trips: entry.trips,
        message: '⚠️ السائق ' + entry.original + ' مُعيَّن على ' + entry.trips.length + ' رحلات'
      });
    }
  });
  
  // 2. تعارض اللوحات
  var byPlate = {};
  trips.forEach(function(t) {
    var plate = t.vehicle && t.vehicle.plateNumber;
    if (!plate) return;
    var normalized = String(plate).trim().toUpperCase();
    
    if (!byPlate[normalized]) {
      byPlate[normalized] = { original: plate, trips: [] };
    }
    byPlate[normalized].trips.push({
      op: t.operationNumber ? t.operationNumber.raw : '—',
      driver: t.driver ? t.driver.name : ''
    });
  });
  
  Object.keys(byPlate).forEach(function(key) {
    var entry = byPlate[key];
    // نفس اللوحة في رحلتين مختلفتين ← تحقق
    var uniqueOps = {};
    entry.trips.forEach(function(t) { uniqueOps[t.op] = true; });
    if (Object.keys(uniqueOps).length > 1) {
      conflicts.push({
        type: 'plate_double_used',
        severity: 'medium',
        plate: entry.original,
        trips: entry.trips,
        message: '⚠️ اللوحة ' + entry.original + ' مستخدمة في ' + entry.trips.length + ' رحلات'
      });
    }
  });
  
  // 3. تعارض مع رحلات موجودة مسبقاً في النظام
  var systemConflicts = checkAgainstSystemConflicts_(trips);
  conflicts = conflicts.concat(systemConflicts);
  
  return conflicts;
}


function checkAgainstSystemConflicts_(trips) {
  // يمكن تطويرها لاحقاً للتحقق من Database موجود
  // حالياً: نرجع مصفوفة فارغة
  return [];
}


// ═══════════════════════════════════════════════════════════════════
// 7. التحقق والأمان
// ═══════════════════════════════════════════════════════════════════

/**
 * 🔒 ضمان أن الرحلة تحتوي فقط على الحقول المسموح بكتابتها
 */
function enforceWritableFieldsOnly_(trip) {
  var protectedFound = [];
  var allowed = DRIVER_AI_CONFIG.WRITABLE_FIELDS.concat(['Operation_Number', 'Date', 'Driver_Phone', 'Main_Transport_Company']);
  
  Object.keys(trip).forEach(function(key) {
    if (DRIVER_AI_CONFIG.PROTECTED_FIELDS.indexOf(key) >= 0 && key !== 'Operation_Number' && key !== 'Date') {
      protectedFound.push(key);
    }
  });
  
  if (protectedFound.length > 0) {
    return {
      ok: false,
      message: '⛔ محاولة كتابة حقول محظورة: ' + protectedFound.join(', ')
    };
  }
  
  return { ok: true };
}


function validateExtractionPayload_(payload) {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, message: 'لا توجد بيانات مدخلة', code: 'NO_PAYLOAD' };
  }
  
  if (!payload.sourceType) {
    return { ok: false, message: 'نوع المصدر مفقود', code: 'NO_SOURCE_TYPE' };
  }
  
  var validTypes = ['pdf_text', 'pdf_scanned', 'image', 'text', 'clipboard', 'whatsapp'];
  if (validTypes.indexOf(payload.sourceType) < 0) {
    return { ok: false, message: 'نوع مصدر غير مدعوم: ' + payload.sourceType, code: 'INVALID_SOURCE_TYPE' };
  }
  
  if (!payload.content || String(payload.content).trim().length < 10) {
    return { ok: false, message: 'المحتوى فارغ أو قصير جداً', code: 'EMPTY_CONTENT' };
  }
  
  // للصور، تحقق من الحجم
  if (payload.sourceType === 'image' || payload.sourceType === 'pdf_scanned') {
    var sizeMB = String(payload.content).length / 1024 / 1024;
    if (sizeMB > DRIVER_AI_CONFIG.MAX_FILE_SIZE_MB * 1.4) { // base64 → حجم أكبر بـ 33%
      return { 
        ok: false, 
        message: 'حجم الملف كبير جداً (الحد: ' + DRIVER_AI_CONFIG.MAX_FILE_SIZE_MB + ' ميجابايت)',
        code: 'FILE_TOO_LARGE'
      };
    }
  }
  
  return { ok: true };
}


function validateTripCompleteness_(trip) {
  var missing = [];
  var warnings = [];
  
  // 1. الحقول الأساسية للسائق
  if (!trip.driver || !trip.driver.name) {
    missing.push('driver.name');
    warnings.push('⚠️ اسم السائق مفقود');
  }
  
  if (!trip.driver || !trip.driver.phone) {
    warnings.push('⚠️ رقم جوال السائق مفقود');
  }
  
  if (!trip.vehicle || !trip.vehicle.plateNumber) {
    warnings.push('⚠️ رقم اللوحة مفقود');
  }
  
  // 2. المطابقة
  if (!trip.matching || trip.matching.level === 'failed') {
    warnings.push('❌ لم يتم العثور على تشغيل مطابق');
  }
  
  // 3. الحقول المستخرجة (تنبيه فقط، لا حجب)
  if (trip.extractedFields) {
    if (!trip.extractedFields.date) warnings.push('⚠️ لا يوجد تاريخ في الملف');
    if (!trip.extractedFields.time) warnings.push('⚠️ لا يوجد وقت في الملف');
    if (!trip.extractedFields.route) warnings.push('⚠️ لا يوجد مسار في الملف');
  }
  
  return {
    isComplete: missing.length === 0,
    missingFields: missing,
    warnings: warnings,
    canSave: true // لا نحجب أبداً
  };
}


function computeTripConfidence_(trip) {
  var score = 0;
  var count = 0;
  
  // ثقة المطابقة
  if (trip.matching && typeof trip.matching.confidence === 'number') {
    score += trip.matching.confidence * 0.5;
    count += 0.5;
  }
  
  // ثقة السائق (وجود اسم + جوال)
  var driverScore = 0;
  if (trip.driver && trip.driver.name) driverScore += 0.5;
  if (trip.driver && trip.driver.phone) driverScore += 0.3;
  if (trip.vehicle && trip.vehicle.plateNumber) driverScore += 0.2;
  score += driverScore * 0.35;
  count += 0.35;
  
  // ثقة البيانات المستخرجة
  var fieldsScore = 0;
  var fieldsCount = 0;
  if (trip.extractedFields) {
    if (trip.extractedFields.date) { fieldsScore += 1; fieldsCount++; }
    if (trip.extractedFields.time) { fieldsScore += 1; fieldsCount++; }
    if (trip.extractedFields.route) { fieldsScore += 1; fieldsCount++; }
  }
  if (fieldsCount > 0) {
    score += (fieldsScore / fieldsCount) * 0.15;
    count += 0.15;
  }
  
  return count > 0 ? Math.round((score / count) * 100) / 100 : 0;
}


// ═══════════════════════════════════════════════════════════════════
// 8. معالجة الشركة
// ═══════════════════════════════════════════════════════════════════

function driverAI_matchCompany_(companyRaw, registeredCompanies) {
  var result = {
    rawName: companyRaw.rawName || '',
    matchedNameAr: null,
    matchedNameEn: null,
    isRegistered: false,
    source: companyRaw.source || 'unknown',
    confidence: 0
  };
  
  if (!companyRaw.rawName || !registeredCompanies || !registeredCompanies.length) {
    return result;
  }
  
  var rawNorm = normalizeCompanyName_(companyRaw.rawName);
  var bestMatch = null;
  var bestScore = 0;
  
  registeredCompanies.forEach(function(company) {
    if (!company) return;
    var companyNorm = normalizeCompanyName_(company);
    var score = driverAI_similarityScore_(rawNorm, companyNorm);
    if (score > bestScore) {
      bestScore = score;
      bestMatch = company;
    }
  });
  
  if (bestScore >= 0.7) {
    result.matchedNameAr = bestMatch;
    result.isRegistered = true;
    result.confidence = bestScore;
  } else if (bestScore >= 0.4) {
    result.matchedNameAr = bestMatch;
    result.confidence = bestScore;
    result.suggestion = 'تطابق ضعيف — يُنصح بالمراجعة';
  }
  
  // محاولة استخراج الاسم الإنجليزي إن وُجد
  if (companyRaw.matchedNameEn) {
    result.matchedNameEn = companyRaw.matchedNameEn;
  }
  
  return result;
}


// ═══════════════════════════════════════════════════════════════════
// 🎯 تتبع السائقين الجدد — مع حماية ضد الأسماء الناقصة
// ═══════════════════════════════════════════════════════════════════
function driverAI_trackNewDriver_(trip) {
  var result = { isNew: false, driver: null };
  if (!trip.Main_Driver || !trip.Main_Driver.trim()) return result;
  
  try {
    var registry = getDriversRegistry() || [];
    var existing = registry.some(function(d) {
      return driverAI_similarityScore_(d.name, trip.Main_Driver) > 0.85;
    });
    
    if (!existing) {
      result.isNew = true;
      result.driver = {
        name: trip.Main_Driver,
        phone: trip.Driver_Phone || '',
        plate: trip.Plate_Number || '',
        company: trip.Transport_Company || '',
        op: trip.Operation_Number || ''
      };
    }
  } catch (e) {
    Logger.log('⚠️ [driverAI_trackNewDriver_] ' + e.message);
  }
  
  return result;
}


// ═══════════════════════════════════════════════════════════════════
// 10. دوال مساعدة — التطبيع
// ═══════════════════════════════════════════════════════════════════

function normalizeOperationNumber_(op) {
  if (!op) return { raw: '', normalized: '', preserved: true };
  
  // قبول نص أو كائن
  var raw = typeof op === 'string' ? op : (op.raw || '');
  raw = String(raw).trim();
  
  // تطبيع بسيط: إزالة المسافات الداخلية
  var normalized = raw.replace(/\s+/g, '').toUpperCase();
  
  return {
    raw: raw,
    normalized: normalized,
    preserved: true  // دائماً نحتفظ بالشكل الأصلي
  };
}


function normalizeDriver_(driver) {
  if (!driver) return { name: null, phone: null, phoneAlt: null, nationality: null, idNumber: null, iqama: null };
  
  return {
    name: driver.name ? String(driver.name).trim() : null,
    phone: driver.phone ? cleanPhoneForDB_(driver.phone) : null,
    phoneAlt: driver.phoneAlt ? cleanPhoneForDB_(driver.phoneAlt) : null,
    nationality: driver.nationality ? String(driver.nationality).trim() : null,
    idNumber: driver.idNumber ? String(driver.idNumber).trim() : null,
    iqama: driver.iqama ? String(driver.iqama).trim() : null
  };
}


function normalizeAssistant_(assistant) {
  if (!assistant) return { name: null, phone: null };
  return {
    name: assistant.name ? String(assistant.name).trim() : null,
    phone: assistant.phone ? cleanPhoneForDB_(assistant.phone) : null
  };
}


function normalizeVehicle_(vehicle) {
  if (!vehicle) return { plateNumber: null, vehicleType: null, capacity: null };
  return {
    plateNumber: vehicle.plateNumber ? String(vehicle.plateNumber).trim() : null, // ← محافظ على الشكل الأصلي
    vehicleType: vehicle.vehicleType ? String(vehicle.vehicleType).trim() : null,
    capacity: vehicle.capacity ? Number(vehicle.capacity) : null
  };
}


function normalizeExtractedFields_(fields) {
  if (!fields) return { date: null, time: null, route: null, pax: null, status: null };
  
  return {
    date: fields.date ? normalizeDateToISO_(fields.date) : null,
    time: fields.time ? normalizeTime_(fields.time) : null,
    route: fields.route ? String(fields.route).trim() : null,
    pax: fields.pax ? Number(fields.pax) : null,
    status: fields.status ? String(fields.status).trim() : null
  };
}


function cleanPhoneForDB_(phone) {
  if (!phone) return '';
  // نحتفظ بالأرقام فقط (بدون + أو شرطات)
  var cleaned = String(phone).replace(/[^\d]/g, '');
  return cleaned;
}


function normalizeTime_(time) {
  if (!time) return null;
  var match = String(time).match(/(\d{1,2}):(\d{2})/);
  if (!match) return String(time);
  var h = parseInt(match[1], 10);
  var m = match[2];
  if (h > 23) h = h % 24;
  return ('0' + h).slice(-2) + ':' + m;
}


function normalizeDateToISO_(date) {
  if (!date) return null;
  
  var s = String(date).trim();
  
  // YYYY-MM-DD
  var m1 = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (m1) {
    return m1[1] + '-' + ('0' + m1[2]).slice(-2) + '-' + ('0' + m1[3]).slice(-2);
  }
  
  // DD/MM/YYYY
  var m2 = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
  if (m2) {
    return m2[3] + '-' + ('0' + m2[2]).slice(-2) + '-' + ('0' + m2[1]).slice(-2);
  }
  
  return s;
}


function normalizeCompanyName_(name) {
  if (!name) return '';
  return String(name)
    .toLowerCase()
    .replace(/\b(company|co\.?|ltd\.?|limited|inc\.?|llc|for|of|the|and|group|transport|trans|est|establishment)\b/g, ' ')
    .replace(/[^\u0600-\u06FF\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}


function normalizeDriverName_(name) {
  if (!name) return '';
  return String(name)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[ـ]/g, '')
    .trim();
}


function driverAI_similarityScore_(a, b) {
  if (!a || !b) return 0;
  a = String(a).toLowerCase().trim();
  b = String(b).toLowerCase().trim();
  if (a === b) return 1;
  
  // Token-based Jaccard
  var tokensA = a.split(/\s+/).filter(Boolean);
  var tokensB = b.split(/\s+/).filter(Boolean);
  
  var setA = {}, setB = {};
  tokensA.forEach(function(t) { setA[t] = true; });
  tokensB.forEach(function(t) { setB[t] = true; });
  
  var inter = 0;
  Object.keys(setA).forEach(function(t) { if (setB[t]) inter++; });
  var union = Object.keys(setA).length + Object.keys(setB).length - inter;
  var jaccard = union > 0 ? inter / union : 0;
  
  // Levenshtein
  var maxLen = Math.max(a.length, b.length);
  var lev = maxLen > 0 ? 1 - (levenshteinDistance_(a, b) / maxLen) : 0;
  
  // Contains bonus
  var contains = (a.indexOf(b) >= 0 || b.indexOf(a) >= 0) ? 0.85 : 0;
  
  return Math.max(jaccard, lev * 0.85, contains);
}


function levenshteinDistance_(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  
  var matrix = [];
  for (var i = 0; i <= b.length; i++) matrix[i] = [i];
  for (var j = 0; j <= a.length; j++) matrix[0][j] = j;
  
  for (var i = 1; i <= b.length; i++) {
    for (var j = 1; j <= a.length; j++) {
      var cost = b.charAt(i - 1) === a.charAt(j - 1) ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  
  return matrix[b.length][a.length];
}


function getTomorrowDate_() {
  var d = new Date();
  d.setDate(d.getDate() + 1);
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}


// ═══════════════════════════════════════════════════════════════════
// 11. التسجيل والتدقيق
// ═══════════════════════════════════════════════════════════════════

function logDriverAI_(action, details, userEmail) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('DriverAI_Log');
    
    if (!sheet) {
      sheet = ss.insertSheet('DriverAI_Log');
      sheet.appendRow([
        'Timestamp', 'User_Email', 'Action', 'Details', 'Version'
      ]);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, 5).setFontWeight('bold');
    }
    
    sheet.appendRow([
      new Date(),
      userEmail || 'unknown',
      action || '',
      JSON.stringify(details || {}),
      DRIVER_AI_CONFIG.VERSION
    ]);
    
    // حد أقصى 10000 صف (تنظيف دوري)
    if (sheet.getLastRow() > 10000) {
      sheet.deleteRows(2, 1000);
    }
    
  } catch (e) {
    Logger.log('⚠️ [logDriverAI_] ' + e.message);
  }
}


// ═══════════════════════════════════════════════════════════════════
// 12. اختبارات سريعة (للمطور)
// ═══════════════════════════════════════════════════════════════════

function testDriverAI_WithMekkyoonSample() {
  var sampleText = 
    'شركة مكيون الذهبية للنقل\n' +
    'جدول التشغيل يوم 2026-09-20\n' +
    'B285 | سعد السعيد شحاته عبد الجليل | 2640748394 | 167 كنج لونج حافلة | 14 راكب | 2026-09-20 07:20 | فندق مكة - مزارات مكة | OK\n' +
    'B299 | محمد عنتر محمد ابو خشبة | 26423323337 | 155 كنج لونج حافلة | 40 راكب | 2026-09-20 07:20 | فندق مكة - مطار جدة | OK\n' +
    'B289 | وليد محمد محمد دسوقي | 2643755503 | 233 تويوتا كوستر | 37 راكب | 2026-09-20 08:00 | فندق المدينة - مزارات المدينة | OK';
  
  var payload = {
    sourceType: 'text',
    content: sampleText,
    selectedDate: '2026-09-20',
    userEmail: 'test@skytouch.com'
  };
  
  var result = driverAI_extractFromDocument(payload);
  Logger.log('══════════════════════════════');
  Logger.log('📊 نتيجة الاختبار:');
  Logger.log(JSON.stringify(result, null, 2));
  Logger.log('══════════════════════════════');
  
  return result;
}


function testDriverAI_GetContext() {
  var ctx = driverAI_getExtractionContext();
  Logger.log('📋 السياق:');
  Logger.log('  التاريخ: ' + ctx.date);
  Logger.log('  التشغيلات: ' + ctx.operationsCount);
  Logger.log('  المُعيَّنة: ' + ctx.assignedCount);
  Logger.log('  بدون سائق: ' + ctx.unassignedCount);
  Logger.log('  السائقون المسجلون: ' + (ctx.driverRegistry || []).length);
  Logger.log('  شركات النقل: ' + (ctx.transportCompanies || []).length);
  return ctx;
}





// ═══════════════════════════════════════════════════════════════════
// 🎯 تطبيع النص العربي — للمقارنة الذكية
// ═══════════════════════════════════════════════════════════════════
function normalizeArabic_(s) {
  if (!s) return '';
  var str = String(s);
  
  // ✅ 1. تحويل Presentation Forms إلى الحروف الأصلية
  // (يحل مشكلة "ﻃﺎرق" ← "طارق")
  try {
    if (str.normalize) {
      str = str.normalize('NFKC');
    }
  } catch (e) {
    // Fallback: خريطة يدوية
    str = str
      .replace(/[\uFB50-\uFDFF]/g, function(c) {
        // Arabic Presentation Forms-A
        var map = {
          '\uFDF2': 'ﷲ', // ﷲ
          '\uFDFA': 'صلى الله عليه وسلم',
          '\uFDFB': 'جل جلاله',
          '\uFDFC': 'ريال'
        };
        return map[c] || c;
      })
      .replace(/[\uFE70-\uFEFF]/g, function(c) {
        // Arabic Presentation Forms-B → نستخدم جدول تحويل
        var code = c.charCodeAt(0);
        // كل حرف أساسي يمثل 4 أشكال (isolated, final, initial, medial)
        var baseChars = 'ءآأؤإئابتثجحخدذرزسشصضطظعغفقكلمنهويىة';
        // النطاقات:
        // U+FE80-U+FE87: ء ب ة ت ث ج ح خ
        // U+FE88-U+FE8F: د ذ ر ز س ش ص ض
        // U+FE90-U+FE9F: ط ظ ع غ ف ق ك ل م ن ه و
        // U+FEA0-U+FEAF: ى ي
        var simpleMap = {
          0xFE80: 'ء', 0xFE81: 'آ', 0xFE82: 'آ', 0xFE83: 'أ', 0xFE84: 'أ',
          0xFE85: 'ؤ', 0xFE86: 'ؤ', 0xFE87: 'إ', 0xFE88: 'إ',
          0xFE89: 'ئ', 0xFE8A: 'ئ', 0xFE8B: 'ئ', 0xFE8C: 'ئ',
          0xFE8D: 'ا', 0xFE8E: 'ا', 0xFE8F: 'ب', 0xFE90: 'ب', 0xFE91: 'ب', 0xFE92: 'ب',
          0xFE93: 'ة', 0xFE94: 'ة', 0xFE95: 'ت', 0xFE96: 'ت', 0xFE97: 'ت', 0xFE98: 'ت',
          0xFE99: 'ث', 0xFE9A: 'ث', 0xFE9B: 'ث', 0xFE9C: 'ث',
          0xFE9D: 'ج', 0xFE9E: 'ج', 0xFE9F: 'ج', 0xFEA0: 'ج',
          0xFEA1: 'ح', 0xFEA2: 'ح', 0xFEA3: 'ح', 0xFEA4: 'ح',
          0xFEA5: 'خ', 0xFEA6: 'خ', 0xFEA7: 'خ', 0xFEA8: 'خ',
          0xFEA9: 'د', 0xFEAA: 'د',
          0xFEAB: 'ذ', 0xFEAC: 'ذ',
          0xFEAD: 'ر', 0xFEAE: 'ر',
          0xFEAF: 'ز', 0xFEB0: 'ز',
          0xFEB1: 'س', 0xFEB2: 'س', 0xFEB3: 'س', 0xFEB4: 'س',
          0xFEB5: 'ش', 0xFEB6: 'ش', 0xFEB7: 'ش', 0xFEB8: 'ش',
          0xFEB9: 'ص', 0xFEBA: 'ص', 0xFEBB: 'ص', 0xFEBC: 'ص',
          0xFEBD: 'ض', 0xFEBE: 'ض', 0xFEBF: 'ض', 0xFEC0: 'ض',
          0xFEC1: 'ط', 0xFEC2: 'ط', 0xFEC3: 'ط', 0xFEC4: 'ط',
          0xFEC5: 'ظ', 0xFEC6: 'ظ', 0xFEC7: 'ظ', 0xFEC8: 'ظ',
          0xFEC9: 'ع', 0xFECA: 'ع', 0xFECB: 'ع', 0xFECC: 'ع',
          0xFECD: 'غ', 0xFECE: 'غ', 0xFECF: 'غ', 0xFED0: 'غ',
          0xFED1: 'ف', 0xFED2: 'ف', 0xFED3: 'ف', 0xFED4: 'ف',
          0xFED5: 'ق', 0xFED6: 'ق', 0xFED7: 'ق', 0xFED8: 'ق',
          0xFED9: 'ك', 0xFEDA: 'ك', 0xFEDB: 'ك', 0xFEDC: 'ك',
          0xFEDD: 'ل', 0xFEDE: 'ل', 0xFEDF: 'ل', 0xFEE0: 'ل',
          0xFEE1: 'م', 0xFEE2: 'م', 0xFEE3: 'م', 0xFEE4: 'م',
          0xFEE5: 'ن', 0xFEE6: 'ن', 0xFEE7: 'ن', 0xFEE8: 'ن',
          0xFEE9: 'ه', 0xFEEA: 'ه', 0xFEEB: 'ه', 0xFEEC: 'ه',
          0xFEED: 'و', 0xFEEE: 'و',
          0xFEEF: 'ى', 0xFEF0: 'ى',
          0xFEF1: 'ي', 0xFEF2: 'ي', 0xFEF3: 'ي', 0xFEF4: 'ي',
          0xFEF5: 'لآ', 0xFEF6: 'لآ', 0xFEF7: 'لأ', 0xFEF8: 'لأ',
          0xFEF9: 'لإ', 0xFEFA: 'لإ', 0xFEFB: 'لا', 0xFEFC: 'لا'
        };
        return simpleMap[code] || c;
      });
  }
  
  // ✅ 2. تطبيع الحروف العربية
  return str
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '') // إزالة التشكيل
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ئ/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// ═══════════════════════════════════════════════════════════════════
// 🎯 حساب تشابه محسّن للعربية (Levenshtein + Jaccard + Tokens)
// ═══════════════════════════════════════════════════════════════════
function arabicSimilarity_(a, b) {
  var na = normalizeArabic_(a);
  var nb = normalizeArabic_(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  
  // Jaccard على الكلمات
  var ta = na.split(/\s+/).filter(Boolean);
  var tb = nb.split(/\s+/).filter(Boolean);
  var setA = {}, setB = {};
  ta.forEach(function(t) { setA[t] = true; });
  tb.forEach(function(t) { setB[t] = true; });
  var inter = 0;
  Object.keys(setA).forEach(function(t) { if (setB[t]) inter++; });
  var union = Object.keys(setA).length + Object.keys(setB).length - inter;
  var jaccard = union > 0 ? inter / union : 0;
  
  // Levenshtein على الحروف
  var maxLen = Math.max(na.length, nb.length);
  var lev = maxLen > 0 ? 1 - (levenshteinDistance_(na, nb) / maxLen) : 0;
  
  // نسبة الكلمات المشتركة (Token overlap)
  var minTokens = Math.min(ta.length, tb.length);
  var tokenRatio = minTokens > 0 ? inter / minTokens : 0;
  
  // نسبة الأحرف المشتركة
  var commonChars = 0;
  var shorter = na.length < nb.length ? na : nb;
  var longer = na.length < nb.length ? nb : na;
  for (var i = 0; i < shorter.length; i++) {
    if (longer.indexOf(shorter.charAt(i)) >= 0) commonChars++;
  }
  var charRatio = shorter.length > 0 ? commonChars / shorter.length : 0;
  
  return Math.max(jaccard, lev * 0.9, tokenRatio * 0.95, charRatio * 0.7);
}

// ═══════════════════════════════════════════════════════════════════
// 🎯 مطابقة السائق مع السجل — النسخة الذكية v2
// ═══════════════════════════════════════════════════════════════════
function driverAI_matchDriverToRegistry_(driverName, driverPhone, registry) {
  if (!driverName || !registry || !registry.length) return null;
  
  var normRaw = normalizeArabic_(driverName);
  var rawTokens = normRaw.split(/\s+/).filter(Boolean);
  
  // ═══════════════════════════════════════════════════════
  // ✅ 1. مطابقة بالجوال (الأقوى)
  // ═══════════════════════════════════════════════════════
  if (driverPhone) {
    var cleanPhone = String(driverPhone).replace(/\D/g, '');
    if (cleanPhone.length >= 9) {
      for (var i = 0; i < registry.length; i++) {
        var d = registry[i];
        if (!d.phone) continue;
        var dp = String(d.phone).replace(/\D/g, '');
        if (dp === cleanPhone) {
          Logger.log('✅ [Match] بالجوال: ' + d.name);
          return { name: d.name, score: 1.0, method: 'phone' };
        }
        if (dp.length >= 9 && cleanPhone.length >= 9) {
          if (dp.slice(-9) === cleanPhone.slice(-9)) {
            Logger.log('✅ [Match] بالجوال (آخر 9): ' + d.name);
            return { name: d.name, score: 0.95, method: 'phone_last9' };
          }
        }
      }
    }
  }
  
  // ═══════════════════════════════════════════════════════
  // ✅ 2. مطابقة البادئة
  // ═══════════════════════════════════════════════════════
  if (rawTokens.length >= 2) {
    var prefixMatches = [];
    
    for (var j = 0; j < registry.length; j++) {
      var drv = registry[j];
      if (!drv.name) continue;
      var regNorm = normalizeArabic_(drv.name);
      var regTokens = regNorm.split(/\s+/).filter(Boolean);
      
      if (regTokens.length <= rawTokens.length) continue;
      
      var allPrefixTokensMatch = true;
      for (var k = 0; k < rawTokens.length; k++) {
        if (regTokens[k] !== rawTokens[k]) {
          allPrefixTokensMatch = false;
          break;
        }
      }
      
      if (allPrefixTokensMatch) {
        prefixMatches.push({
          name: drv.name,
          score: 0.95,
          regLen: regNorm.length
        });
      }
    }
    
    if (prefixMatches.length > 0) {
      prefixMatches.sort(function(a, b) { return b.regLen - a.regLen; });
      Logger.log('✅ [Match] بادئة: ' + prefixMatches[0].name);
      return { name: prefixMatches[0].name, score: 0.95, method: 'prefix_extend' };
    }
    
    // حالة معاكسة: كل كلمات driverName موجودة في اسم السجل
    var partialMatches = [];
    for (var m = 0; m < registry.length; m++) {
      var drv2 = registry[m];
      if (!drv2.name) continue;
      var regNorm2 = normalizeArabic_(drv2.name);
      var regTokens2 = regNorm2.split(/\s+/).filter(Boolean);
      
      if (regTokens2.length <= rawTokens.length) continue;
      
      var matchedCount = 0;
      for (var n = 0; n < rawTokens.length; n++) {
        if (regTokens2.indexOf(rawTokens[n]) >= 0) matchedCount++;
      }
      
      if (matchedCount === rawTokens.length) {
        partialMatches.push({
          name: drv2.name,
          score: 0.90,
          regLen: regNorm2.length
        });
      }
    }
    
    if (partialMatches.length > 0) {
      partialMatches.sort(function(a, b) { return b.regLen - a.regLen; });
      Logger.log('✅ [Match] يحتوي الكلمات: ' + partialMatches[0].name);
      return { name: partialMatches[0].name, score: 0.90, method: 'contains_tokens' };
    }
  }
  
  // ═══════════════════════════════════════════════════════
  // ✅ 3. مطابقة التشابه
  // ═══════════════════════════════════════════════════════
  var best = null;
  var bestScore = 0;
  var bestLen = 0;
  
  for (var p = 0; p < registry.length; p++) {
    var drv3 = registry[p];
    if (!drv3.name) continue;
    var score = arabicSimilarity_(driverName, drv3.name);
    var regLen3 = normalizeArabic_(drv3.name).length;
    
    if (score > bestScore + 0.05) {
      best = drv3.name;
      bestScore = score;
      bestLen = regLen3;
    } else if (score >= bestScore - 0.05 && regLen3 > bestLen) {
      best = drv3.name;
      bestScore = Math.max(score, bestScore);
      bestLen = regLen3;
    }
  }
  
  if (best && bestScore >= 0.65) {
    Logger.log('✅ [Match] تشابه: ' + best + ' (' + Math.round(bestScore * 100) + '%)');
    return { name: best, score: bestScore, method: 'similarity' };
  }
  
  Logger.log('⚠️ [Match] لا تطابق لـ "' + driverName + '"');
  return null;
}
// ═══════════════════════════════════════════════════════════════════
// ✅ نهاية DriverAI.gs
// ═══════════════════════════════════════════════════════════════════
function testImageExtraction() {
  // ✅ صورة صغيرة للاختبار (100x100 بكسل، أبيض)
  var testImageBase64 = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCABkAGQBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/APn+iiigAooooAKKKKACiiigD//Z';
  
  Logger.log('🧪 اختبار صورة...');
  Logger.log('📊 حجم base64: ' + Math.round(testImageBase64.length / 1024) + 'KB');
  
  var payload = {
    sourceType: 'image',
    content: testImageBase64,
    fileName: 'test.jpg',
    selectedDate: '2026-10-02',
    detectConflicts: false,
    userEmail: 'test@skytouch.com'
  };
  
  try {
    var result = driverAI_extractFromDocument(payload);
    Logger.log('✅ نجح: ' + JSON.stringify(result).substring(0, 300));
  } catch (e) {
    Logger.log('❌ فشل: ' + e.message);
    Logger.log('Stack: ' + e.stack);
  }
}
// ═══════════════════════════════════════════════════════════════════
// 🔍 فحص التكرار — كشف أسماء مكررة أو أرقام تشغيل مكررة
// ═══════════════════════════════════════════════════════════════════
function driverAI_checkDuplicates_(trips) {
  var warnings = [];
  var driverMap = {};
  var opMap = {};
  
  trips.forEach(function(t, idx) {
    // ✅ فحص تكرار السائقين
    var driverName = '';
    if (t.driver && t.driver.name) {
      driverName = normalizeArabic_(t.driver.name);
    }
    
    if (driverName) {
      if (!driverMap[driverName]) {
        driverMap[driverName] = [];
      }
      driverMap[driverName].push({
        index: idx + 1,
        op: t.operationNumber ? t.operationNumber.raw : '',
        originalName: t.driver.name
      });
    }
    
    // ✅ فحص تكرار أرقام التشغيل
    var opNum = t.operationNumber ? t.operationNumber.raw : '';
    if (opNum) {
      if (!opMap[opNum]) opMap[opNum] = [];
      opMap[opNum].push(idx + 1);
    }
  });
  
  // ✅ تحذير السائقين المكررين
  Object.keys(driverMap).forEach(function(name) {
    var entries = driverMap[name];
    if (entries.length > 1) {
      // اسم مكرر — هل هذا منطقي؟ سائق واحد على رحلتين في نفس اليوم؟
      var ops = entries.map(function(e) { return e.op; }).join(', ');
      var originalName = entries[0].originalName;
      warnings.push('⚠️ تنبيه: اسم السائق "' + originalName + '" ظهر في ' + entries.length + 
                    ' رحلات (' + ops + ') — تحقق من الصورة يدوياً');
      Logger.log('🚨 [Duplicates] سائق مكرر: ' + originalName + ' × ' + entries.length);
    }
  });
  
  // ✅ تحذير أرقام التشغيل المكررة
  Object.keys(opMap).forEach(function(op) {
    if (opMap[op].length > 1) {
      warnings.push('⚠️ تنبيه: رقم التشغيل "' + op + '" ظهر مرتين');
      Logger.log('🚨 [Duplicates] رقم تشغيل مكرر: ' + op);
    }
  });
  
  return warnings;
}
// ═══════════════════════════════════════════════════════════════════
// 🔍 البحث في السجل — بدون استبدال الاسم
// ═══════════════════════════════════════════════════════════════════
function driverAI_findRegistryEntry_(driverName, driverPhone, registry) {
  if (!driverName || !registry || !registry.length) return null;
  
  var normName = normalizeArabic_(driverName);
  var nameTokens = normName.split(/\s+/).filter(Boolean);
  
  // ═══ 1. مطابقة بالجوال (الأقوى)
  if (driverPhone) {
    var cleanPhone = String(driverPhone).replace(/\D/g, '');
    if (cleanPhone.length >= 9) {
      for (var i = 0; i < registry.length; i++) {
        var d = registry[i];
        if (!d.phone) continue;
        var dp = String(d.phone).replace(/\D/g, '');
        if (!dp) continue;
        
        if (dp === cleanPhone || (dp.length >= 9 && cleanPhone.length >= 9 && dp.slice(-9) === cleanPhone.slice(-9))) {
          return {
            name: String(d.name || '').trim(),
            phone: d.phone || '',
            plate: d.plate || '',
            company: d.company || '',
            driverId: d.driverId || '',
            iqama: d.driverIqama || '',
            score: 1.0,
            method: 'phone'
          };
        }
      }
    }
  }
  
  // ═══ 2. مطابقة بالاسم الكامل (100% تشابه)
  for (var j = 0; j < registry.length; j++) {
    var drv = registry[j];
    if (!drv.name) continue;
    var regNorm = normalizeArabic_(drv.name);
    if (regNorm === normName) {
      return {
        name: String(drv.name || '').trim(),
        phone: drv.phone || '',
        plate: drv.plate || '',
        company: drv.company || '',
        driverId: drv.driverId || '',
        iqama: drv.driverIqama || '',
        score: 1.0,
        method: 'exact_name'
      };
    }
  }
  
  // ═══ 3. مطابقة تشابه عالي جداً (95%+) — للأخطاء الإملائية الصغيرة
  var best = null;
  var bestScore = 0;
  for (var k = 0; k < registry.length; k++) {
    var drv2 = registry[k];
    if (!drv2.name) continue;
    var score = arabicSimilarity_(driverName, drv2.name);
    if (score > bestScore) {
      bestScore = score;
      best = drv2;
    }
  }
  
  if (best && bestScore >= 0.95) {
    return {
      name: String(best.name || '').trim(),
      phone: best.phone || '',
      plate: best.plate || '',
      company: best.company || '',
      driverId: best.driverId || '',
      iqama: best.driverIqama || '',
      score: bestScore,
      method: 'high_similarity'
    };
  }
  
  // ═══ 4. مطابقة البادئة (اسم الصورة جزء من اسم أطول في السجل)
  if (nameTokens.length >= 2) {
    for (var m = 0; m < registry.length; m++) {
      var drv3 = registry[m];
      if (!drv3.name) continue;
      var regNorm3 = normalizeArabic_(drv3.name);
      var regTokens = regNorm3.split(/\s+/).filter(Boolean);
      if (regTokens.length <= nameTokens.length) continue;
      
      var allMatch = true;
      for (var n = 0; n < nameTokens.length; n++) {
        if (regTokens[n] !== nameTokens[n]) { allMatch = false; break; }
      }
      if (allMatch) {
        return {
          name: String(drv3.name || '').trim(),
          phone: drv3.phone || '',
          plate: drv3.plate || '',
          company: drv3.company || '',
          driverId: drv3.driverId || '',
          iqama: drv3.driverIqama || '',
          score: 0.92,
          method: 'prefix'
        };
      }
    }
  }
  
  return null;
}
// ═══════════════════════════════════════════════════════════════════
// 🖼️ Prompt مخصص للصور فقط — بدون قائمة السائقين
// ═══════════════════════════════════════════════════════════════════
// السبب: عندما تُرسل 200 سائق مع صورة، يُشتت Gemini ويخترع أسماء.
// الحل: للصور فقط، نُرسل Prompt نظيف (بدون قائمة).
// ═══════════════════════════════════════════════════════════════════
function buildDriverExtractionPromptForImage_(payload, context) {
  var selectedDate = context.selectedDate;
  var operations = context.operations || [];
  
  // ✅ قائمة التشغيلات فقط (بدون سائقين)
  var opsList = operations.slice(0, 30).map(function(op) {
    return '• ' + (op.Operation_Number || '') + 
           ' | ' + (op.From || '') + ' → ' + (op.To || '') +
           ' | ' + (op.Vehicle_Arrival_Time || '') + 
           ' | ' + (op.Pax_Count || '') + ' راكب';
  }).join('\n');
  
  return 'أنت محلل بيانات متخصص في قراءة جداول فوتشرات شركات النقل.\n' +
    'مهمتك: قراءة كل صف من الصورة واستخراج البيانات بدقة حرفية.\n\n' +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '📅 التاريخ المستهدف: ' + selectedDate + '\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n' +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '📋 التشغيلات المتاحة للمطابقة:\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    (opsList || '(لا توجد)') + '\n\n' +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '📸 الصورة مرفقة — حلل محتواها البصري\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n' +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '🎯 المهمة:\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    'اقرأ كل صف في الجدول واستخرج:\n' +
    '1. رقم الحجز/التشغيل (B342, B336...)\n' +
    '2. التاريخ (YYYY-MM-DD)\n' +
    '3. الوقت (HH:mm)\n' +
    '4. الوجهات (من ← إلى)\n' +
    '5. رقم اللوحة (كامل) + نوع المركبة\n' +
    '6. اسم السائق (كامل بكل كلماته) + الجوال + الإقامة\n' +
    '7. اسم المساعد (كامل) + الجوال\n\n' +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '⚠️ قواعد صارمة:\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '1. **اقرأ اسم السائق حرفاً حرفاً من الصورة** — لا تختصره\n' +
    '   مثال: "محمد عمران وليداد" ← انسخه كما هو بالضبط\n' +
    '2. **كل صف دولة مستقلة** — لا تخلط بيانات صف بصف آخر\n' +
    '3. اسم السائق + الجوال يأتيان من **نفس الصف فقط**\n' +
    '4. **لا يوجد لديك قائمة أسماء** — كل الأسماء تُقرأ من الصورة مباشرة\n' +
    '5. **لا تخترع** أي اسم — إذا لم تقرأه بوضوح اكتب null\n' +
    '6. الجوال: احذف المسافات والرموز (966501559526)\n' +
    '7. اللوحة: احفظ كل الأحرف والأرقام (أ ر ن 4803)\n' +
    '8. تحقق نهائي: عدد الرحلات المُستخرجة = عدد الصفوف في الصورة\n' +
    '9. تحقق نهائي: كل اسم سائق مختلف (لا تكرار)\n\n' +
    
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '📋 صيغة JSON المطلوبة:\n' +
    '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n' +
    '{\n' +
    '  "company": {\n' +
    '    "rawName": "اسم شركة النقل من الترويسة" أو null,\n' +
    '    "source": "header | signature | body"\n' +
    '  },\n' +
    '  "trips": [\n' +
    '    {\n' +
    '      "tripIndex": 1,\n' +
    '      "operationNumber": {\n' +
    '        "raw": "B342",\n' +
    '        "normalized": "B342",\n' +
    '        "preserved": true\n' +
    '      },\n' +
    '      "matching": {\n' +
    '        "level": "direct | failed",\n' +
    '        "matchedOp": "B342" أو null,\n' +
    '        "confidence": 0.95\n' +
    '      },\n' +
    '      "driver": {\n' +
    '        "name": "الاسم الكامل من الصورة" أو null,\n' +
    '        "phone": "966501559526" أو null,\n' +
    '        "iqama": "2519268284" أو null\n' +
    '      },\n' +
    '      "assistant": {\n' +
    '        "name": "اسم المساعد" أو null,\n' +
    '        "phone": "966544652238" أو null\n' +
    '      },\n' +
    '      "vehicle": {\n' +
    '        "plateNumber": "أ ر ن 4803" أو null,\n' +
    '        "vehicleType": "اسياستار" أو null\n' +
    '      },\n' +
    '      "extractedFields": {\n' +
    '        "date": "2026-10-04" أو null,\n' +
    '        "time": "07:00" أو null,\n' +
    '        "route": "فندق مكة - مزارات مكة" أو null\n' +
    '      }\n' +
    '    }\n' +
    '  ]\n' +
    '}\n\n' +
    
    '⚠️ أخرج JSON فقط بدون أي شرح أو ```json\n' +
    '▶ ابدأ الآن:';
}
// ═══════════════════════════════════════════════════════════════════
// 🖼️ Prompt مخصص للصور — بدون قائمة السائقين (يُشتت Gemini)
// ═══════════════════════════════════════════════════════════════════
function buildImageExtractionPrompt_(payload, context) {
  var selectedDate = context.selectedDate || '';
  var operations = context.operations || [];
  
  // قائمة التشغيلات فقط (بدون سائقين)
  var opsList = operations.slice(0, 30).map(function(op) {
    return '• ' + (op.Operation_Number || '') +
           ' | ' + (op.From || '') + ' → ' + (op.To || '') +
           ' | ' + (op.Vehicle_Arrival_Time || '') +
           ' | ' + (op.Pax_Count || '') + ' راكب';
  }).join('\n');
  
  var prompt = '';
  
  prompt += 'أنت محلل بيانات متخصص في قراءة جداول الفوتشرات.\n';
  prompt += 'مهمتك: قراءة كل صف من الصورة واستخراج البيانات بدقة حرفية.\n\n';
  
  prompt += '━━━━━━━━━━━━━━━━━━━━━━━━━\n';
  prompt += '📅 التاريخ المستهدف: ' + selectedDate + '\n';
  prompt += '━━━━━━━━━━━━━━━━━━━━━━━━━\n\n';
  
  prompt += '📋 التشغيلات المتاحة للمطابقة:\n';
  prompt += (opsList || '(لا توجد)') + '\n\n';
  
  prompt += '📸 الصورة مرفقة — حلل محتواها البصري\n\n';
  
  prompt += '━━━━━━━━━━━━━━━━━━━━━━━━━\n';
  prompt += '⚠️ قواعد صارمة\n';
  prompt += '━━━━━━━━━━━━━━━━━━━━━━━━━\n';
  prompt += '1. اقرأ اسم السائق حرفاً حرفاً — انسخه كما هو بالضبط\n';
  prompt += '2. كل صف دولة مستقلة — لا تخلط بين الصفوف\n';
  prompt += '3. لا يوجد لديك قائمة أسماء — اقرأ من الصورة فقط\n';
  prompt += '4. لا تخترع أي اسم — إذا لم تقرأه بوضوح اكتب null\n';
  prompt += '5. الجوال: احذف المسافات والرموز\n';
  prompt += '6. تحقق نهائي: عدد الرحلات = عدد الصفوف في الصورة\n\n';
  
  prompt += '━━━━━━━━━━━━━━━━━━━━━━━━━\n';
  prompt += '📋 صيغة JSON:\n';
  prompt += '━━━━━━━━━━━━━━━━━━━━━━━━━\n';
  prompt += '{\n';
  prompt += '  "company": {"rawName": "..." أو null},\n';
  prompt += '  "trips": [\n';
  prompt += '    {\n';
  prompt += '      "tripIndex": 1,\n';
  prompt += '      "operationNumber": {"raw": "B342"},\n';
  prompt += '      "matching": {"level": "direct" أو "failed", "matchedOp": "..." أو null, "confidence": 0.95},\n';
  prompt += '      "driver": {"name": "الاسم الكامل من الصورة" أو null, "phone": "..." أو null, "iqama": "..." أو null},\n';
  prompt += '      "assistant": {"name": "..." أو null, "phone": "..." أو null},\n';
  prompt += '      "vehicle": {"plateNumber": "..." أو null, "vehicleType": "..." أو null},\n';
  prompt += '      "extractedFields": {"date": "YYYY-MM-DD", "time": "HH:mm", "route": "..."}\n';
  prompt += '    }\n';
  prompt += '  ]\n';
  prompt += '}\n\n';
  
  prompt += '⚠️ أخرج JSON فقط بدون شرح أو ```json\n';
  prompt += '▶ ابدأ الآن:';
  
  return prompt;
}