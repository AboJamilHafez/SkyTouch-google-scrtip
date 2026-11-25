/**
 * ============================================================
 * GeminiAI.gs — النسخة النهائية v5 (15-09-2026)
 * ============================================================
 * - Rate limit ذكي (تأخير تلقائي)
 * - Cache SHA-256 (6 ساعات)
 * - دعم thinkingConfig محفوظ في Properties (يُكتشف مرة واحدة)
 * - تمرير قائمة شركات العمرة لـ Gemini
 * - وضع single/cycle (يُمرر من الواجهة)
 * ============================================================
 */

// ═══════════════════════════════════════════════════════════════════
// ⚙️ إعدادات Gemini — مع دعم نماذج احتياطية
// ═══════════════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════
// ✅ الحل الجذري: النماذج ذات الحد اليومي الكبير
// ═══════════════════════════════════════════════════════════
var GEMINI_MODEL = 'gemini-3.5-flash-lite';   // ✅ 500 طلب/يوم
var GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',   // 500 طلب/يوم — الأساسي
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite'    // 500 طلب/يوم — احتياطي
];
var GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models/';
var GEMINI_CACHE_TTL = 3600;
var GEMINI_MAX_CALLS_PER_MIN = 10;   // أقل من 15 للأمان
var GEMINI_MIN_GAP_MS = 500;


// ============================================================
// 1. Rate limit + thinkingConfig cache
// ============================================================
function waitForRateLimit_() {
  var props = PropertiesService.getDocumentProperties();
  var lastCallsStr = props.getProperty('GEMINI_CALL_TIMES');
  var now = Date.now();
  var times = [];
  
  if (lastCallsStr) {
    try { times = JSON.parse(lastCallsStr); } catch (e) { times = []; }
  }
  
  // إزالة ما هو أقدم من دقيقة
  times = times.filter(function(t) { return (now - t) < 60000; });
  
  // ✅ إذا وصلنا للحد، ننتظر (لكن ليس أكثر من 20 ثانية)
  if (times.length >= GEMINI_MAX_CALLS_PER_MIN) {
    var oldest = Math.min.apply(null, times);
    var waitMs = 60000 - (now - oldest) + 1000;
    if (waitMs > 0 && waitMs < 20000) {
      Logger.log('⏳ [RateLimit] انتظار ' + Math.round(waitMs / 1000) + 'ث');
      Utilities.sleep(waitMs);
      now = Date.now();
      times = times.filter(function(t) { return (now - t) < 60000; });
    }
  }
  
  // تأخير بسيط بين الطلبات
  if (times.length > 0) {
    var lastCall = times[times.length - 1];
    var gap = now - lastCall;
    if (gap < GEMINI_MIN_GAP_MS) {
      Utilities.sleep(GEMINI_MIN_GAP_MS - gap);
      now = Date.now();
    }
  }
  
  times.push(now);
  props.setProperty('GEMINI_CALL_TIMES', JSON.stringify(times));
}

function getThinkingConfigSupport_() {
  var props = PropertiesService.getDocumentProperties();
  var cached = props.getProperty('GEMINI_THINKING_CONFIG_SUPPORT');
  if (cached === 'yes') return true;
  if (cached === 'no')  return false;
  return null;
}

function setThinkingConfigSupport_(supported) {
  PropertiesService.getDocumentProperties()
    .setProperty('GEMINI_THINKING_CONFIG_SUPPORT', supported ? 'yes' : 'no');
  Logger.log('💾 [Gemini] thinkingConfig support = ' + (supported ? 'YES' : 'NO') + ' (محفوظ)');
}


// ============================================================
// 2. callGemini_ — الدالة الأساسية (مع cache thinkingConfig)
// ============================================================
function callGemini_(prompt, options) {
  options = options || {};
  
  // ✅ تحقق من الحصة اليومية
  var quota = checkDailyQuota_();
  if (quota.remaining <= 0) {
    return {
      ok: false,
      error: '⚠️ وصلت للحد اليومي (' + quota.limit + ' طلب). '
           + 'الحصة تُعاد عند منتصف الليل بتوقيت المحيط الهادئ. '
           + 'المتبقي اليوم: ' + quota.used + '/' + quota.limit,
      code: 'DAILY_QUOTA_EXCEEDED'
    };
  }
  
  // ✅ تحويل الطلب إلى aiSmartCall_ (السلسلة الاحتياطية)
  // ملاحظة: هذه الدالة القديمة تُعيد النتيجة بصيغة Gemini الأصلية
  //       (ok, text, error, code, finishReason, usage, model)
  var smartResult = aiSmartCall_({
    prompt: String(prompt || ''),
    attachments: [],
    systemPrompt: '',
    jsonMode: (options.expectJSON !== false),
    temperature: (options.temperature !== undefined) ? options.temperature : 0.2,
    maxTokens: options.maxOutputTokens || 8192,
    provider_hint: 'gemini' // Gemini أولاً دائماً (للتوافق)
  });
  
  if (smartResult.status === 'ok') {
    // ✅ احتساب الطلب في الحصة
    try { incrementQuotaCounter_(); } catch(e) {}
    return {
      ok: true,
      text: smartResult.text,
      finishReason: 'STOP',
      usage: smartResult.usage,
      model: smartResult.model,
      fromFallback: (smartResult.provider !== 'gemini'),
      fallbackProvider: smartResult.provider,
      attempts: smartResult.attempts
    };
  }
  
  // ❌ فشل كلي — أعِد بصيغة Gemini القديمة
  return {
    ok: false,
    error: smartResult.error || 'فشل جميع المزودين',
    code: smartResult.code || 'ALL_PROVIDERS_FAILED',
    attempts: smartResult.attempts
  };
}
  



/**
 * 🎯 Hash بسيط للنصوص (للمفتاح Cache)
 */
function hashString_(str) {
  var hash = 0;
  if (!str) return 'empty';
  for (var i = 0; i < str.length; i++) {
    var char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36);
}

function doCallGemini_(prompt, options, useThinkingConfig, modelName) {
  var apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) return { ok: false, error: 'مفتاح Gemini API غير موجود', code: 'NO_API_KEY' };
  
  var model = modelName || GEMINI_MODEL;
  var url = GEMINI_BASE_URL + model + ':generateContent?key=' + apiKey;
  var temperature     = (options.temperature !== undefined) ? options.temperature : 0.2;
  var maxOutputTokens = options.maxOutputTokens || 8192;
  var expectJSON      = (options.expectJSON !== false);
  
  var generationConfig = {
    temperature: temperature,
    maxOutputTokens: maxOutputTokens,
    topP: 0.95
  };
  if (expectJSON) generationConfig.responseMimeType = 'application/json';
  if (useThinkingConfig) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  
  var payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: generationConfig
  };
  
  try {
    var response = UrlFetchApp.fetch(url, {
      method: 'POST',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    
    var code = response.getResponseCode();
    var body = response.getContentText();
    
    if (code === 429) {
      return {
        ok: false,
        error: 'تجاوز الحد المجاني',
        code: 'RATE_LIMIT'
      };
    }
    
    if (code === 503) {
      return {
        ok: false,
        error: 'النموذج مزدحم — سيتم إعادة المحاولة',
        code: 'HTTP_503'
      };
    }
    
    if (code !== 200) {
      return { ok: false, error: 'HTTP ' + code + ': ' + body.substring(0, 400), code: 'HTTP_' + code };
    }
    
    var json = JSON.parse(body);
    
    if (json.promptFeedback && json.promptFeedback.blockReason) {
      return { ok: false, error: 'محجوب: ' + json.promptFeedback.blockReason, code: 'BLOCKED' };
    }
    if (!json.candidates || !json.candidates[0]) {
      return { ok: false, error: 'لا توجد استجابة', code: 'NO_CANDIDATE' };
    }
    
    var candidate = json.candidates[0];
    var finishReason = candidate.finishReason || 'UNKNOWN';
    var usage = json.usageMetadata || {};
    
    if (!candidate.content || !candidate.content.parts || !candidate.content.parts.length) {
      return { ok: false, error: 'استجابة فارغة (' + finishReason + ')', code: 'EMPTY_CONTENT', finishReason: finishReason };
    }
    
    var text = candidate.content.parts.map(function(p) { return p.text || ''; }).join('');
    
    Logger.log('✅ [Gemini] ' + model + ' | ' + finishReason + 
               ' | prompt=' + (usage.promptTokenCount || '?') +
               ' | len=' + text.length);
    
    return { ok: true, text: text, finishReason: finishReason, usage: usage, model: model };
    
  } catch (e) {
    return { ok: false, error: 'فشل الاتصال: ' + e.message, code: 'NETWORK' };
  }
}

// ============================================================
// 📊 Wrapper: تسجيل كل استدعاء Gemini في AI_Parsing_Log
// ============================================================
function parseNaturalLanguageEntry(userText, userMode) {
  var __startTime = new Date().getTime();
  var __result = null;
  var __crashed = false;
  var __crashMsg = '';
  
  try {
    // ✅ استدعاء الدالة الأصلية
    __result = _parseNaturalLanguageEntryInner_(userText, userMode);
    return __result;
    
  } catch (e) {
    __crashed = true;
    __crashMsg = e.message || String(e);
    throw e; // أعد رمي الخطأ
    
  } finally {
    // ✅ نسجل دائماً (نجاح أو فشل)
    try {
      var duration = new Date().getTime() - __startTime;
      
      logAIParsingV6_({
        rawText: userText || '',
        mode: userMode || 'cycle',
        status: __crashed ? 'exception' : ((__result && __result.status) || 'unknown'),
        durationMs: duration,
        fromCache: !!(__result && __result.fromCache),
        data: (__result && __result.data) || null,
        warnings: (__result && __result.warnings) || [],
        errorMessage: __crashed 
          ? __crashMsg 
          : ((__result && __result.message) || '')
      });
    } catch (logErr) {
      Logger.log('⚠️ فشل تسجيل Gemini: ' + logErr.toString());
    }
  }
}

// ============================================================
// 3. parseNaturalLanguageEntry — نقطة الدخول (مع mode)
// ============================================================
function _parseNaturalLanguageEntryInner_(userText, userMode) {
  try {
    if (!userText || userText.trim().length < 5) {
      return { status: 'error', message: 'النص قصير جداً' };
    }
    
    userMode = (userMode === 'single') ? 'single' : 'cycle';
    
    // ✅ Cache بـ SHA-256 (6 ساعات) — مع نظام Version لإبطال جماعي
    var hashBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, userText);
    var hash = hashBytes.map(function(b) {
      var v = (b < 0 ? b + 256 : b).toString(16);
      return v.length === 1 ? '0' + v : v;
    }).join('');
    // ✅ نظام Version: عند زيادة AI_PARSING_CACHE_VERSION، جميع المفاتيح القديمة تصبح غير قابلة للوصول
    var cacheVersion = PropertiesService.getScriptProperties().getProperty('AI_PARSING_CACHE_VERSION') || '1';
    var cacheKey = 'nl_v5_v' + cacheVersion + '_' + hash + '_' + userMode;
    var cache = CacheService.getScriptCache();
    var cached = cache.get(cacheKey);
    if (cached) {
      try { var c = JSON.parse(cached); c.fromCache = true; return c; } catch (e) {}
    }
    
    // ✅ جلب القوائم
    var lists = {};
    try { lists = (getFormV6Bootstrap().lists) || {}; } catch (e) {}
    
    // ✅ بناء Prompt (مع القائمة و mode)
    var prompt = buildNLParsePrompt_(userText, lists, userMode);
    
    // ✅ استدعاء المُوجِّه الذكي (Fallback: Gemini → Groq → OpenRouter → DeepSeek)
    var smartResult = aiSmartCall_({
      prompt: prompt,
      attachments: [],
      systemPrompt: '',
      jsonMode: true,
      temperature: 0.2,
      maxTokens: 65536,
      provider_hint: 'gemini' // ابدأ من Gemini دائماً
    });
    
    if (smartResult.status !== 'ok') {
      return {
        status: 'error',
        message: 'تعذر الاتصال بجميع المزودين: ' + (smartResult.error || 'خطأ'),
        code: smartResult.code,
        attempts: smartResult.attempts
      };
    }
    
    // ✅ نحوّل النتيجة للشكل الذي تتوقعه بقية الدالة
    var response = {
      ok: true,
      text: smartResult.text,
      finishReason: 'STOP',
      usage: smartResult.usage,
      model: smartResult.model,
      provider: smartResult.provider
    };
    
    var parsed = extractJSONFromText_(response.text);
    if (!parsed || typeof parsed !== 'object') {
      var errMsg = 'لم يتمكن Gemini من إنتاج JSON صالح';
      if (response.finishReason === 'MAX_TOKENS') errMsg = '⚠️ الرد قُطع (MAX_TOKENS)';
      return { status: 'error', message: errMsg, raw: response.text, finishReason: response.finishReason };
    }
    
    var warnings = [];
    
    // ✅ ضمان تطابق mode مع اختيار المستخدم
    if (userMode === 'single') {
      // نتعامل مع البيانات كـ single دائماً
      if (!parsed.singleData && parsed.cycleData) {
        // استخرج بيانات وصول من cycleData
        parsed.singleData = {
          date: parsed.cycleData.arrivalDate,
          from: parsed.cycleData.arrivalPort,
          to: null,
          movementType: 'وصول / استقبال',
          flightNumber: parsed.cycleData.arrivalFlightNumber,
          flightTime: parsed.cycleData.arrivalFlightTime
        };
      }
      parsed.mode = 'single';
      parsed.cycleData = null;
    }
    
    // ✅ شركة العمرة: Gemini أعاد الاسم العربي
    var umrahRaw = parsed.umrahCompanyRaw || parsed.umrahCompany;
    if (parsed.umrahCompany && umrahRaw) {
      // Gemini أعاد العربي — تحقق من وجوده في القائمة
      var umrahAr = lists.Umrah_Companies || [];
      if (umrahAr.indexOf(parsed.umrahCompany) < 0) {
        // العربي غير موجود في القائمة — جرب fuzzy
        var m = matchUmrahCompany_(umrahRaw, lists);
        if (m.matched) {
          parsed.umrahCompany = m.matched;
        } else {
          parsed.umrahCompany = null;
          warnings.push('⚠️ لم يتم التعرف على شركة العمرة "' + umrahRaw + '" — اخترها يدوياً');
        }
      }
    } else if (umrahRaw) {
      // Gemini لم يعطِ العربي — جرب fuzzy
      var m2 = matchUmrahCompany_(umrahRaw, lists);
      if (m2.matched) {
        parsed.umrahCompany = m2.matched;
      } else {
        parsed.umrahCompany = null;
        warnings.push('⚠️ لم يتم التعرف على شركة العمرة "' + umrahRaw + '" — اخترها يدوياً');
      }
    }
    delete parsed.umrahCompanyRaw;
    
    // ✅ الوكيل: fuzzy + إضافة تلقائية
    if (parsed.agent) {
      var agentMatch = matchAgent_(parsed.agent, lists);
      if (agentMatch.matched) {
        parsed.agent = agentMatch.matched;
      } else {
        var added = addNewAgentToList_(parsed.agent);
        if (added) {
          warnings.push('📌 تمت إضافة وكيل جديد "' + parsed.agent + '" إلى القائمة');
        }
      }
    }
    
    // ✅ تنظيف رقم رئيس المجموعة
    if (parsed.leaderPhone) {
      parsed.leaderPhone = cleanPhoneNumber_(parsed.leaderPhone);
    }
    
    var result = {
      status: 'ok',
      data: parsed,
      raw: response.text,
      finishReason: response.finishReason,
      usage: response.usage,
      fromCache: false,
      warnings: warnings
    };
    
    if (response.finishReason === 'MAX_TOKENS') {
      result.warning = '⚠️ الرد قُطع — بعض الحقول قد تكون ناقصة';
    }
    
    cache.put(cacheKey, JSON.stringify(result), 21600); // 6 ساعات
    // ✅ احتساب الطلب
    incrementQuotaCounter_();
    return result;
    
  } catch (e) {
    Logger.log('❌ [parseNaturalLanguageEntry] ' + e.message);
    return { status: 'error', message: e.message };
  }
}


// ============================================================
// 4. buildNLParsePrompt_ — Prompt احترافي مع قائمة العمرة + mode
// ============================================================
function buildNLParsePrompt_(userText, lists, userMode) {
  var locationsHint = (lists.Locations || []).slice(0, 15).join(' | ');
  var movementsHint = (lists.Movement_Types || []).slice(0, 5).join(' | ');
  var vehiclesHint = (lists.Vehicle_Type || []).slice(0, 5).join(' | ');
  
  // ✅ قائمة شركات العمرة (عربي = إنجليزي)
  var umrahAr = lists.Umrah_Companies || [];
  var umrahEn = lists.Umrah_Company_EN || [];
  // ✅ حدّد 20 شركة فقط (بدلًا من كل القائمة)
  umrahAr = umrahAr.slice(0, 20);
  umrahEn = umrahEn.slice(0, 20);
  var umrahLines = [];
  var maxLen = Math.max(umrahAr.length, umrahEn.length);
  for (var i = 0; i < maxLen; i++) {
    var a = (umrahAr[i] || '').trim();
    var e = (umrahEn[i] || '').trim();
    if (a || e) {
      umrahLines.push((umrahLines.length + 1) + '. ' + (a || '—') + (e ? '  =  ' + e : ''));
    }
  }
  var umrahList = umrahLines.join('\n');
  
  var modeInstruction = (userMode === 'single')
        ? '**الوضع الحالي: رحلة فردية (single)**\n' +
      '- استخرج **فقط بيانات رحلة الوصول** (ARRIVAL REPORT).\n' +
      '- تجاهل تماماً: المغادرة، الفنادق، الرحلات الداخلية.\n' +
      '- **مهم: إذا كانت الرحلة بمراحل، استخدم مطار الوصول النهائي فقط (بعد كل الترانزيت).**\n' +
      '- **`singleData.to` = مدينة فقط (مكة / المدينة المنورة)، وليس فندقاً.**\n' +
      '- أعد `mode: "single"` دائماً.\n' +
      '- املأ `singleData` بحقول الوصول.\n' +
      '- املأ `pax`, `agent`, `umrahCompany`, `groupNumbers`, `leaderName`, `leaderPhone` (بيانات مشتركة).\n' +
      '- اترك `cycleData: null`.\n'
    : '**الوضع الحالي: دورة كاملة (cycle)**\n' +
      '- استخرج كل بيانات الرحلة (وصول، مغادرة، فنادق، مزارات).\n' +
      '- أعد `mode: "cycle"` دائماً.\n' +
      '- املأ `cycleData` بحقول الدورة.\n' +
      '- اترك `singleData: null`.\n';
  
  return 'أنت محلل بيانات متخصص في نظام إدارة عمليات العمرة.\n' +
    'مهمتك: تحليل نص فوتشر، واستخراج بيانات الرحلة، وإعادتها بصيغة JSON **فقط**.\n\n' +
    
    '**النص المُدخل:**\n"""\n' + userText + '\n"""\n\n' +
    
    modeInstruction + '\n' +
    
    '**قيم متاحة (اختر منها):**\n' +
    '- المواقع: ' + (locationsHint || 'مكة المكرمة | المدينة المنورة | مزارات مكة | مزارات المدينة | مطار جدة | مطار المدينة | مطار الطائف | مطار الرياض') + '\n' +
    '- أنواع الحركة: ' + (movementsHint || 'وصول / استقبال | مزارات | بين المدن | مغادرة') + '\n' +
    '- أنواع المركبات: ' + (vehiclesHint || 'حافلة (Bus) | كوستر (Coaster) | هايس (Hiace) | جي إم سي (GMC) | ستاريا (Staria) | سيارة صغيرة (Sedan)') + '\n\n' +
    
    '**قائمة شركات العمرة المتاحة (استخدم العمود العربي):**\n' +
    (umrahList || '(القائمة فارغة)') + '\n\n' +
    
    '**تعليمات صارمة:**\n' +
    '0. *⚠️ قاعدة ذهبية — منع الخلط:*\n' +
    '   • كل صف في الجدول **مستقل تماماً** عن الآخر\n' +
    '   • اقرأ اسم السائق ورقمه من **نفس الصف فقط**\n' +
    '   • تحقق: هل رقم التشغيل (B346) يظهر مرتين؟ إذا نعم = خطأ، أعد القراءة\n' +
    '   • الأسماء المختلفة يجب أن تُستخرج مختلفة: "ناصر خان" ≠ "مختار حسين"\n' +
    '   • إذا كان الصف يحتوي على 2-3 أسطر (جوال ثاني، إقامة)، احتفظ بها جميعاً\n' +
    '   • ⛔ لا تكرر نفس السائق في رحلتين مختلفتين\n\n' +
    '1. أخرج JSON فقط بدون ```json ولا شرح.\n' +
    '2. **لا تُدرج قائمة الركاب**. فقط العدد الإجمالي.\n' +
    '3. **لا تُكرّر** أي معلومة.\n' +
    '4. إذا لم تجد معلومة، اتركها null. **لا تخترع**.\n' +
    '5. **التواريخ**: YYYY-MM-DD. ("14 SEP 26" → "2026-09-14").\n' +
    '6. **الأوقات**: HH:mm بنظام 24 ساعة.\n' +
    '7. **رقم الرحلة**: افصل الرقم والوقت. ("SV 803" → flightNumber="SV 803").\n' +
    '8. **groupNumbers**: اجمع كل الأرقام الفريدة.\n' +
    '9. **numTrips**: احسبه من الحركات (وصول + مزارات + بين المدن + مغادرة). مثال: 5.\n' +
    '10. **vehicleType**: عدد الركاب > 45 → "حافلة (Bus)".\n' +
    '11. **umrahCompany**: أعد **الاسم العربي الدقيق** من القائمة أعلاه.\n' +
    '    - أمثلة:\n' +
    '      * "FAHAD BHAI" → "شركة فهد القرشي"\n' +
    '      * "daif alhaditha alfadhiya" → "ضيف الحديثة الفضية"\n' +
    '      * "MODREN GUEST SILVER" → "ضيف الحديثة الفضية"\n' +
    '      * "Rima Aldhahabiya Company" → "ريما الذهبية"\n' +
    '    - إذا لم تجد تطابقاً، اترك `umrahCompany: null` وضع الاسم في `umrahCompanyRaw`.\n' +
    '12. **leaderPhone**: احذف كل الشرطات الداخلية. مثال: "+8801817-713132" → "+8801817713132".\n' +
    '13. **leaderName / leaderPhone **: افصلهما.\n' +
    '14. **الترانزيت (مهم جداً)**: إذا كانت الرحلة بمرحلتين أو أكثر (مثل "DAC → JED → MED")، استخدم **مطار الوصول النهائي** فقط.\n' +
    '    - مثال: "DAC to JED then MED" → from = "مطار المدينة المنورة" (وليس مطار جدة)\n' +
    '    - مثال: "DAC → JED → MED" → from = "مطار المدينة المنورة"\n' +
    '    - إذا كان الوصول لمرحلة واحدة فقط، استخدم ذلك المطار.\n' +
    '    - **لا تُدرج** مطارات الترانزيت الوسيطة في `from` أو `notes`.\n' +
    '15. **الترانزيت (مهم جداً)**: إذا كانت الرحلة بمرحلتين أو أكثر (مثل "DAC → JED → MED")، استخدم **مطار الوصول النهائي** فقط.\n' +
    '    - مثال: "DAC to JED then MED" → from = "مطار المدينة المنورة" (وليس مطار جدة)\n' +
    '    - **لا تُدرج** مطارات الترانزيت الوسيطة في `from` أو `notes`.\n' +
    '16. **intercityDate** (cycle): تاريخ الانتقال = **checkout من الفندق الأول** (الأسبق).\n' +
    '17. **ziyarahMakkahDate / ziyarahMadinahDate** (cycle): تواريخ المزارات فقط. تجاهل "روضة الجنة".\n' +
    '18. **notes**: سطر أو سطران. لا تضع الفنادق أو رئيس المجموعة.\n\n' +
    
    '**صيغة JSON المطلوبة:**\n' +
    '{\n' +
    '  "mode": "cycle" أو "single",\n' +
    '  "pax": عدد صحيح أو null,\n' +
    '  "agent": "..." أو null,\n' +
    '  "umrahCompany": "الاسم العربي من القائمة" أو null,\n' +
    '  "umrahCompanyRaw": "الاسم الإنجليزي كما هو" أو null,\n' +
    '  "transportCompany": "..." أو null,\n' +
    '  "vehicleType": "..." أو null,\n' +
    '  "leaderName": "..." أو null,\n' +
    '  "leaderPhone": "+8801817713132" أو null,\n' +
    '  "groupNumbers": ["..."] أو [],\n' +
    '  "notes": "..." أو null,\n' +
    '  "cycleData": {\n' +
    '    "arrivalPort": "..." أو null,\n' +
    '    "arrivalDate": "YYYY-MM-DD" أو null,\n' +
    '    "arrivalFlightNumber": "..." أو null,\n' +
    '    "arrivalFlightTime": "HH:mm" أو null,\n' +
    '    "departurePort": "..." أو null,\n' +
    '    "departureDate": "YYYY-MM-DD" أو null,\n' +
    '    "departureFlightNumber": "..." أو null,\n' +
    '    "departureFlightTime": "HH:mm" أو null,\n' +
    '    "numTrips": عدد صحيح أو 5,\n' +
    '    "intercityDate": "YYYY-MM-DD" أو null,\n' +
    '    "ziyarahMakkahDate": "YYYY-MM-DD" أو null,\n' +
    '    "ziyarahMadinahDate": "YYYY-MM-DD" أو null,\n' +
    '    "hotels": {\n' +
    '      "makkah": {"name":"...","checkIn":"YYYY-MM-DD","checkOut":"YYYY-MM-DD"} أو null,\n' +
    '      "madinah": {"name":"...","checkIn":"YYYY-MM-DD","checkOut":"YYYY-MM-DD"} أو null\n' +
    '    }\n' +
    '  } أو null,\n' +
    '  "singleData": {\n' +
    '    "date": "YYYY-MM-DD" أو null,\n' +
    '    "from": "..." أو null,\n' +
    '    "to": "..." أو null,\n' +
    '    "movementType": "وصول / استقبال" أو null,\n' +
    '    "flightNumber": "..." أو null,\n' +
    '    "flightTime": "HH:mm" أو null\n' +
    '  } أو null\n' +
    '}\n\n' +
    '**الآن أخرج JSON فقط:**';
}


// ============================================================
// 5. cleanPhoneNumber_
// ============================================================
function cleanPhoneNumber_(phone) {
  if (!phone) return null;
  var s = String(phone).trim().replace(/[^\d+]/g, '').replace(/\+/g, '');
  if (!s) return null;
  return '+' + s;
}


// ============================================================
// 6. matchUmrahCompany_ (fuzzy fallback)
// ============================================================
function matchUmrahCompany_(rawName, lists) {
  if (!rawName) return { matched: null, raw: null };
  var umrahAr = lists.Umrah_Companies || [];
  var umrahEn = lists.Umrah_Company_EN || [];
  if (!umrahAr.length && !umrahEn.length) return { matched: null, raw: rawName };
  
  var normRaw = normalizeForMatch_(rawName);
  var translitRaw = transliterateArabic_(rawName);
  if (!normRaw && !translitRaw) return { matched: null, raw: rawName };
  
  var bestMatch = null, bestScore = 0;
  var max = Math.max(umrahAr.length, umrahEn.length);
  
  for (var i = 0; i < max; i++) {
    var ar = umrahAr[i] || '', en = umrahEn[i] || '';
    if (en) {
      var normEn = normalizeForMatch_(en);
      if (normEn) {
        var sEn = Math.max(similarityScore_(normRaw, normEn), similarityScore_(translitRaw, normEn));
        if (sEn > bestScore) { bestScore = sEn; bestMatch = ar || en; }
      }
    }
    if (ar) {
      var translitAr = transliterateArabic_(ar);
      if (translitAr) {
        var sAr = Math.max(similarityScore_(normRaw, translitAr), similarityScore_(translitRaw, translitAr));
        if (sAr > bestScore) { bestScore = sAr; bestMatch = ar; }
      }
    }
  }
  
  if (bestScore >= 0.45 && bestMatch) return { matched: bestMatch, raw: rawName, score: bestScore };
  return { matched: null, raw: rawName, score: bestScore };
}


// ============================================================
// 7. matchAgent_
// ============================================================
function matchAgent_(rawName, lists) {
  if (!rawName) return { matched: null, raw: null };
  var agents = lists.Agents || [];
  if (!agents.length) return { matched: null, raw: rawName };
  
  var normRaw = normalizeForMatch_(rawName);
  if (!normRaw) return { matched: null, raw: rawName };
  
  var bestMatch = null, bestScore = 0;
  for (var i = 0; i < agents.length; i++) {
    var a = agents[i] || '';
    if (!a) continue;
    var normA = normalizeForMatch_(a);
    if (!normA) continue;
    var score = similarityScore_(normRaw, normA);
    if (score > bestScore) { bestScore = score; bestMatch = a; }
  }
  
  if (bestScore >= 0.60 && bestMatch) return { matched: bestMatch, raw: rawName, score: bestScore };
  return { matched: null, raw: rawName, score: bestScore };
}


// ============================================================
// 8. addNewAgentToList_
// ============================================================
function addNewAgentToList_(agentName) {
  if (!agentName) return false;
  try {
    var lock = LockService.getDocumentLock();
    if (!lock.tryLock(5000)) return false;
    try {
      var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
      if (!sh) return false;
      var data = sh.getDataRange().getValues();
      var headers = data[0].map(String);
      var idx = headers.indexOf('Agents');
      if (idx < 0) return false;
      
      var name = String(agentName).trim();
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][idx] || '').trim().toLowerCase() === name.toLowerCase()) return true;
      }
      
      var lastRow = sh.getLastRow();
      var firstEmpty = lastRow + 1;
      if (lastRow >= 2) {
        var colValues = sh.getRange(2, idx + 1, lastRow - 1, 1).getValues();
        for (var j = 0; j < colValues.length; j++) {
          if (!colValues[j][0] || String(colValues[j][0]).trim() === '') {
            firstEmpty = j + 2;
            break;
          }
        }
      }
      sh.getRange(firstEmpty, idx + 1).setValue(name);
      Logger.log('✅ [Agent] تمت إضافة "' + name + '" (صف ' + firstEmpty + ')');
      return true;
    } finally {
      try { lock.releaseLock(); } catch (e) {}
    }
  } catch (e) {
    Logger.log('❌ [addNewAgentToList_] ' + e.message);
    return false;
  }
}


// ============================================================
// 9. normalizeForMatch_ + transliterateArabic_
// ============================================================
function normalizeForMatch_(s) {
  if (!s) return '';
  var x = String(s).toLowerCase().trim();
  x = x.replace(/\b(company|co\.?|ltd\.?|limited|inc\.?|llc|for|of|the|and|&|group|travel|tours?|tour|office|services?|service|umrah|operation|operations|est|establishment|bhai|brother)\b/g, ' ');
  x = x.replace(/[^\w\u0600-\u06FF]+/g, ' ');
  x = x.replace(/\s+/g, ' ').trim();
  return x;
}

function transliterateArabic_(s) {
  if (!s) return '';
  if (!/[\u0600-\u06FF]/.test(s)) return normalizeForMatch_(s);
  
  var map = {
    'ا':'a','أ':'a','إ':'i','آ':'aa','ى':'a','ب':'b','ت':'t','ث':'th',
    'ج':'j','ح':'h','خ':'kh','د':'d','ذ':'dh','ر':'r','ز':'z',
    'س':'s','ش':'sh','ص':'s','ض':'d','ط':'t','ظ':'z','ع':'a','غ':'gh',
    'ف':'f','ق':'q','ك':'k','ل':'l','م':'m','ن':'n','ه':'h','ة':'a',
    'و':'w','ي':'y','ئ':'y','ء':'',' ':' '
  };
  var out = '';
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    out += (map[ch] !== undefined) ? map[ch] : ch;
  }
  out = out.toLowerCase();
  out = out.replace(/\b(company|co|ltd|limited|inc|llc|for|of|the|and|group|travel|tour|tours|office|service|services|umrah|operation|operations|est|establishment)\b/g, ' ');
  out = out.replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  return out;
}


// ============================================================
// 10. similarityScore_ + levenshteinDistance_
// ============================================================
function similarityScore_(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  
  var tokensA = a.split(/\s+/).filter(Boolean);
  var tokensB = b.split(/\s+/).filter(Boolean);
  var jaccard = 0;
  if (tokensA.length && tokensB.length) {
    var setA = {}, setB = {};
    tokensA.forEach(function(t) { setA[t] = true; });
    tokensB.forEach(function(t) { setB[t] = true; });
    var inter = 0;
    Object.keys(setA).forEach(function(t) { if (setB[t]) inter++; });
    var union = Object.keys(setA).length + Object.keys(setB).length - inter;
    jaccard = union > 0 ? inter / union : 0;
  }
  
  var maxLen = Math.max(a.length, b.length);
  var lev = maxLen > 0 ? 1 - (levenshteinDistance_(a, b) / maxLen) : 0;
  var contains = (a.indexOf(b) >= 0 || b.indexOf(a) >= 0) ? 0.85 : 0;
  
  var tokenBonus = 0;
  if (tokensA.length && tokensB.length) {
    var shared = tokensA.filter(function(t) { return tokensB.indexOf(t) >= 0; });
    if (shared.length >= 2) tokenBonus = 0.9;
    else if (shared.length === 1) tokenBonus = 0.7;
  }
  return Math.max(jaccard, lev * 0.85, contains, tokenBonus);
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
      matrix[i][j] = Math.min(matrix[i-1][j]+1, matrix[i][j-1]+1, matrix[i-1][j-1]+cost);
    }
  }
  return matrix[b.length][a.length];
}


// ============================================================
// 11. extractJSONFromText_ + repairTruncatedJSON_
// ============================================================
function extractJSONFromText_(text) {
  if (!text) return null;
  var s = String(text).trim();
  
  // 1. إزالة code fences
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
  
  // 2. محاولة مباشرة
  try { return JSON.parse(s); } catch(e) {}
  
  // 3. إذا كان هناك نص قبل/بعد JSON — ابحث عن أول { وآخر }
  var firstBrace = s.indexOf('{');
  var lastBrace  = s.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try { return JSON.parse(s.substring(firstBrace, lastBrace + 1)); } catch(e) {}
  }
  
  // 4. حاول إصلاح JSON مقطوع
  if (firstBrace >= 0) {
    var repaired = repairTruncatedJSON_(s.substring(firstBrace));
    if (repaired) {
      try {
        var parsed = JSON.parse(repaired);
        Logger.log('⚠️ [extractJSON] تم إصلاح JSON مقطوع');
        return parsed;
      } catch(e) {}
    }
  }
  
  // 5. محاولة أخيرة: تنظيف رموز التحكم
  try {
    var cleaned = s.replace(/[\u0000-\u001F]+/g, ' ').trim();
    if (firstBrace >= 0) cleaned = cleaned.substring(firstBrace);
    return JSON.parse(cleaned);
  } catch(e) {}
  
  // 6. كل المحاولات فشلت — سجّل أول 500 حرف للتشخيص
  Logger.log('❌ [extractJSON] فشل نهائي. أول 500 حرف:');
  Logger.log(s.substring(0, 500));
  return null;
}

function repairTruncatedJSON_(text) {
  if (!text) return '';
  var s = String(text).trim();
  var inString = false, escapeNext = false, lastSafePos = 0;
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    if (escapeNext) { escapeNext = false; continue; }
    if (ch === '\\') { escapeNext = true; continue; }
    if (ch === '"') { inString = !inString; if (!inString) lastSafePos = i + 1; continue; }
    if (inString) continue;
    if (ch === '{' || ch === '[' || ch === '}' || ch === ']' || ch === ',') lastSafePos = i + 1;
    else if (ch !== ' ' && ch !== '\n' && ch !== '\r' && ch !== '\t' && ch !== ':') {
      if (lastSafePos < i + 1) lastSafePos = i + 1;
    }
  }
  var cut = s.substring(0, lastSafePos).replace(/[,\s]+$/, '');
  inString = false; escapeNext = false;
  var openBraces = 0, openBrackets = 0;
  for (var j = 0; j < cut.length; j++) {
    var c = cut.charAt(j);
    if (escapeNext) { escapeNext = false; continue; }
    if (c === '\\') { escapeNext = true; continue; }
    if (c === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (c === '{') openBraces++;
    else if (c === '}') openBraces--;
    else if (c === '[') openBrackets++;
    else if (c === ']') openBrackets--;
  }
  var result = cut;
  for (var k = 0; k < openBrackets; k++) result += ']';
  for (var m = 0; m < openBraces; m++) result += '}';
  // ✅ احتساب الطلب
  incrementQuotaCounter_();
  return result;
}


// ============================================================
// 12. اقتراحات ذكية (كما هي)
// ============================================================
function suggestUmrahCompaniesForAgent_(agentName) {
  if (!agentName) return [];
  var cacheKey = 'gemini_agent_' + agentName.replace(/\s+/g, '_');
  var cache = CacheService.getScriptCache();
  var cached = cache.get(cacheKey);
  if (cached) { try { return JSON.parse(cached); } catch (e) {} }
  
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
  if (!sh || sh.getLastRow() < 2) return [];
  var data = sh.getDataRange().getValues();
  var headers = data[0].map(String);
  var idxAgent = headers.indexOf('Foreign_Agent');
  var idxUmrah = headers.indexOf('Umrah_Company');
  if (idxAgent < 0 || idxUmrah < 0) return [];
  
  var recent = [];
  for (var i = data.length - 1; i >= 1 && recent.length < 20; i--) {
    if (String(data[i][idxAgent]).trim() === String(agentName).trim()) {
      recent.push({ umrah: String(data[i][idxUmrah]).trim() });
    }
  }
  if (!recent.length) return [];
  var counts = {};
  recent.forEach(function(t) { if (t.umrah) counts[t.umrah] = (counts[t.umrah] || 0) + 1; });
  var suggestions = Object.keys(counts)
    .map(function(k) { return { name: k, count: counts[k] }; })
    .sort(function(a, b) { return b.count - a.count; })
    .slice(0, 3).map(function(x) { return x.name; });
  cache.put(cacheKey, JSON.stringify(suggestions), GEMINI_CACHE_TTL);
  return suggestions;
}

function suggestVehicleForPax_(paxCount) {
  paxCount = Number(paxCount) || 0;
  if (paxCount <= 0) return null;
  var cacheKey = 'gemini_vehicle_pax_' + paxCount;
  var cache = CacheService.getScriptCache();
  var cached = cache.get(cacheKey);
  if (cached) { try { return JSON.parse(cached); } catch (e) {} }
  
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
  if (!sh) return null;
  var data = sh.getDataRange().getValues();
  var headers = data[0].map(String);
  var idxType = headers.indexOf('Vehicle_Type');
  var idxCap = headers.indexOf('Vehicle_Capacity');
  var idxPrice = headers.indexOf('Vehicle_Default_Price');
  var idxPriority = headers.indexOf('Vehicle_Priority');
  if (idxType < 0 || idxCap < 0) return null;
  
  var vehicles = [];
  for (var i = 1; i < data.length; i++) {
    var type = String(data[i][idxType] || '').trim();
    var cap = Number(data[i][idxCap]) || 0;
    var price = Number(data[i][idxPrice]) || 0;
    var priority = Number(data[i][idxPriority]) || i;
    if (type && cap >= paxCount) vehicles.push({ type: type, cap: cap, price: price, priority: priority });
  }
  if (!vehicles.length) return null;
  vehicles.sort(function(a, b) { return a.cap !== b.cap ? a.cap - b.cap : a.priority - b.priority; });
  var best = vehicles[0];
  best.sellingPrice = Math.round(best.price * 1.15);
  cache.put(cacheKey, JSON.stringify(best), GEMINI_CACHE_TTL);
  return best;
}

function suggestVehicleTime_(movementType, dateStr, from, to) {
  if (!movementType) return null;
  var cacheKey = 'gemini_time_' + movementType + '_' + (dateStr || '') + '_' + from + '_' + to;
  var cache = CacheService.getScriptCache();
  var cached = cache.get(cacheKey);
  if (cached) { try { return JSON.parse(cached); } catch (e) {} }
  
  var settings = v6Settings_ ? v6Settings_() : {};
  var isZiyarah = movementType.indexOf('مزارات') >= 0;
  var isIntercity = movementType.indexOf('بين المدن') >= 0 || movementType.indexOf('تنقل') >= 0;
  var dayOfWeek = -1;
  if (dateStr) {
    var dm = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (dm) dayOfWeek = new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), 12, 0, 0).getDay();
  }
  var result = null;
  if (isZiyarah) {
    if (dayOfWeek === 5 && settings.TIME_ZIYARAH_SPECIAL_FRIDAY) {
      result = { time: settings.TIME_ZIYARAH_SPECIAL_FRIDAY, source: 'TIME_ZIYARAH_SPECIAL_FRIDAY' };
    } else if (settings.TIME_ZIYARAH) {
      result = { time: settings.TIME_ZIYARAH, source: 'TIME_ZIYARAH' };
    }
  } else if (isIntercity) {
    if (dayOfWeek === 5 && settings.TIME_INTERCITY_FRI) {
      result = { time: settings.TIME_INTERCITY_FRI, source: 'TIME_INTERCITY_FRI' };
    } else if (settings.TIME_INTERCITY_DEF) {
      result = { time: settings.TIME_INTERCITY_DEF, source: 'TIME_INTERCITY_DEF' };
    }
  }
  if (result) cache.put(cacheKey, JSON.stringify(result), GEMINI_CACHE_TTL);
  // ✅ احتساب الطلب
  incrementQuotaCounter_();
  return result;
}

function getAISuggestions(payload) {
  try {
    var out = { agentUmrahCompanies: [], vehicleSuggestion: null, vehicleTime: null };
    if (payload && payload.agent) out.agentUmrahCompanies = suggestUmrahCompaniesForAgent_(payload.agent);
    if (payload && payload.pax) out.vehicleSuggestion = suggestVehicleForPax_(payload.pax);
    if (payload && payload.movementType) {
      out.vehicleTime = suggestVehicleTime_(payload.movementType, payload.date, payload.from, payload.to);
    }
    return out;
  } catch (e) {
    return { error: e.message };
  }
}


// ============================================================
// 13. اختبارات
// ============================================================
function testGeminiConnection() {
  try {
    var response = callGemini_('قل "مرحباً" فقط بالعربية', { temperature: 0.5, maxOutputTokens: 512, expectJSON: false });
    if (response.ok) {
      Logger.log('✅ [Gemini] الاتصال ناجح: ' + response.text);
      return { status: 'ok', response: response.text };
    }
    return { status: 'error', message: response.error, code: response.code };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

function testParsingWithSample() {
  var sample =
    'ARRIVAL REPORT: Route DAC JED Flight No SV 803 Arrival Date 14 SEP 26 Arrival Time 02:35\n' +
    'HOTEL: Al Hijrah Diamond Hotel Makkah 14-22 SEP 26, Diyar Al Huda Hotel Madinah 22-27 SEP 26\n' +
    'DEPARTURE REPORT: Route MED DAC Flight No SV 798 Departure Date 27 SEP 26 Departure Time 04:15\n' +
    'PASSENGER: 50. Group Codes 480900841183, 480900907253, 480900965954\n' +
    'AGENCY: KZL TRAVELS AND TOURS. SAUDI COMPANY: Rima Aldhahabiya Company\n' +
    'MAKKA ZIYARAH 16 SEP 26, MEDINAH ZIYARAH 24 SEP 26, RIYADUL JANNAH 23 SEP 26\n' +
    'GROUP LEADER: MD SHOFIQUIL ISLAM Mobile +8801817-713132';
  
  var t0 = new Date().getTime();
  var r = parseNaturalLanguageEntry(sample, 'cycle');
  Logger.log('⏱️ ' + (new Date().getTime() - t0) + ' ms | Status: ' + r.status);
  if (r.status === 'ok') {
    Logger.log(JSON.stringify(r.data, null, 2));
    if (r.warnings && r.warnings.length) r.warnings.forEach(function(w){ Logger.log(w); });
  } else {
    Logger.log('❌ ' + r.message);
  }
  return r;
}
/**
 * 🧪 اختبار النماذج — يخبرك أي نموذج يعمل
 */
function testAllGeminiModels() {
  Logger.log('═══════════ اختبار النماذج ═══════════');
  var apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) {
    Logger.log('❌ GEMINI_API_KEY مفقود!');
    return;
  }
  
  var models = [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview'
  ];
  
  models.forEach(function(model) {
    try {
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + apiKey;
      var payload = {
        contents: [{ parts: [{ text: 'قل مرحبا فقط' }] }],
        generationConfig: { maxOutputTokens: 20 }
      };
      var res = UrlFetchApp.fetch(url, {
        method: 'POST',
        contentType: 'application/json',
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });
      var code = res.getResponseCode();
      if (code === 200) {
        Logger.log('✅ ' + model + ' — يعمل');
      } else {
        Logger.log('❌ ' + model + ' — HTTP ' + code + ' — ' + res.getContentText().substring(0, 100));
      }
    } catch(e) {
      Logger.log('❌ ' + model + ' — خطأ: ' + e.message);
    }
  });
  
  Logger.log('═══════════ انتهى ═══════════');
}
// ═══════════════════════════════════════════════════════════
// 📊 عدّاد الطلبات اليومي — يتتبع الحصة
// ═══════════════════════════════════════════════════════════
function checkDailyQuota_() {
  var props = PropertiesService.getDocumentProperties();
  var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var lastDay = props.getProperty('GEMINI_QUOTA_DAY') || '';
  
  // ✅ إذا يوم جديد، أعد التعيين
  if (lastDay !== today) {
    props.setProperty('GEMINI_QUOTA_DAY', today);
    props.setProperty('GEMINI_QUOTA_USED', '0');
    return { used: 0, limit: 500, remaining: 500 };
  }
  
  var used = Number(props.getProperty('GEMINI_QUOTA_USED') || 0);
  var limit = 500;  // gemini-3.5-flash-lite
  
  return {
    used: used,
    limit: limit,
    remaining: Math.max(0, limit - used)
  };
}
// ═══════════════════════════════════════════════════════════════════
// 📊 دالة تشخيص سريعة (شغّلها من محرر Apps Script)
// ═══════════════════════════════════════════════════════════════════
function diagnoseGeminiNow() {
  Logger.log('═══════════════════════════════════════');
  Logger.log('🔍 تشخيص Gemini الآن');
  Logger.log('═══════════════════════════════════════');
  
  // 1. الحصة اليومية
  var q = checkDailyQuota_();
  Logger.log('📊 الحصة اليومية:');
  Logger.log('   ├─ المُستخدم: ' + q.used + ' / ' + q.limit);
  Logger.log('   └─ المتبقي: ' + q.remaining);
  
  // 2. فحص الاتصال
  Logger.log('');
  Logger.log('🌐 اختبار الاتصال...');
  var test = callGemini_('قل "OK" فقط', { maxOutputTokens: 10, expectJSON: false });
  if (test.ok) {
    Logger.log('   ✅ الاتصال يعمل');
    Logger.log('   📝 الرد: ' + String(test.text || '').substring(0, 100));
  } else {
    Logger.log('   ❌ فشل: ' + test.error + ' (' + test.code + ')');
  }
  
  // 3. اختبار JSON
  Logger.log('');
  Logger.log('🧪 اختبار استخراج JSON...');
  var jsonTest = callGemini_('أعد JSON فقط: {"status":"ok","count":5}', { maxOutputTokens: 50, expectJSON: true });
  if (jsonTest.ok) {
    var parsed = extractJSONFromText_(jsonTest.text);
    if (parsed) {
      Logger.log('   ✅ JSON يعمل: ' + JSON.stringify(parsed));
    } else {
      Logger.log('   ❌ فشل تحليل JSON. النص: ' + jsonTest.text);
    }
  } else {
    Logger.log('   ❌ فشل الاختبار: ' + jsonTest.error);
  }
  
  Logger.log('═══════════════════════════════════════');
  return { quota: q, conn: test.ok, json: parsed };
}

function incrementQuotaCounter_() {
  var props = PropertiesService.getDocumentProperties();
  var used = Number(props.getProperty('GEMINI_QUOTA_USED') || 0);
  props.setProperty('GEMINI_QUOTA_USED', String(used + 1));
}
function testNewModel() {
  var r = callGemini_('قل مرحبا فقط', { maxOutputTokens: 50, expectJSON: false });
  Logger.log(r.ok ? '✅ النموذج يعمل: ' + r.text : '❌ ' + r.error);
  
  var q = checkDailyQuota_();
  Logger.log('📊 الحصة: ' + q.used + '/' + q.limit + ' — متبقٍ: ' + q.remaining);
}
function testArabicMatch() {
  var registry = [
    { name: 'محمد أحمد علي', phone: '2640748394' },
    { name: 'سعد السعيد شحاته', phone: '966544901773' }
  ];
  
  // اسم به اختلافات
  var r1 = driverAI_matchDriverToRegistry_('محمد احمد على', '', registry);
  Logger.log('🔍 "محمد احمد على" → ' + (r1 ? r1.name + ' (' + Math.round(r1.score*100) + '%)' : 'لا تطابق'));
  
  var r2 = driverAI_matchDriverToRegistry_('سعد السعيد شحاته', '0544901773', registry);
  Logger.log('🔍 بالجوال → ' + (r2 ? r2.name + ' (' + Math.round(r2.score*100) + '%)' : 'لا تطابق'));
}
// ═══════════════════════════════════════════════════════════════════
// 🖼️ Gemini Vision — النسخة النهائية المُحَصَّنة
// ═══════════════════════════════════════════════════════════════════
var VISION_MODEL_CHAIN = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite'];

function callGeminiVision_(prompt, base64Content, options) {
  options = options || {};
  var chain = options.model ? [options.model] : VISION_MODEL_CHAIN;
  var last = null, tried = [];
  for (var m = 0; m < chain.length; m++) {
    var opts = {};
    for (var k in options) { opts[k] = options[k]; }
    opts.model = chain[m];
    var r = callGeminiVisionOne_(prompt, base64Content, opts);
    tried.push(chain[m] + ':' + ((r && r.ok) ? 'ok' : ((r && r.code) || 'ERR')));
    if (r && r.ok) { r.triedModels = tried; return r; }
    last = r || { ok: false, error: 'لا استجابة', code: 'EMPTY' };
    var c = String(last.code || '');
    var retryable = (c === 'HTTP_503' || c === 'RATE_LIMIT' || c === 'HTTP_429' || c === 'NETWORK' ||
                     c === 'HTTP_500' || c === 'HTTP_504' || c === 'HTTP_404' || c === 'NO_CANDIDATE' || c === 'EXCEPTION');
    if (!retryable) break;
  }
  last.triedModels = tried;
  last.error = (last.error || '') + ' — جُرّبت: ' + tried.join(' | ');
  return last;
}

function callGeminiVisionOne_(prompt, base64Content, options) {
  options = options || {};
  
  var maxAttempts = 3;
  var lastError = null;
  
  for (var attempt = 1; attempt <= maxAttempts; attempt++) {
    Logger.log('🖼️ [Vision] محاولة ' + attempt + ' من ' + maxAttempts);
    
    try {
      var result = executeVisionCall_(prompt, base64Content, options);
      
      if (result && result.ok) {
        result.attempts = attempt;
        Logger.log('✅ [Vision] نجح في المحاولة ' + attempt);
        return result;
      }
      
      lastError = result || { ok: false, error: 'لا استجابة', code: 'EMPTY' };
      
      var errCode = String(result.code || '');
      var isRetryable = (errCode === 'HTTP_503' || errCode === 'RATE_LIMIT' || 
                          errCode === 'HTTP_429' || errCode === 'NETWORK');
      
      if (!isRetryable || attempt === maxAttempts) {
        lastError.attempts = attempt;
        return lastError;
      }
      
      Utilities.sleep(1500 * attempt);
      
    } catch (e) {
      Logger.log('❌ [Vision] خطأ في المحاولة ' + attempt + ': ' + e.message);
      lastError = { ok: false, error: 'استثناء: ' + e.message, code: 'EXCEPTION' };
      if (attempt === maxAttempts) {
        lastError.attempts = attempt;
        return lastError;
      }
      Utilities.sleep(1500 * attempt);
    }
  }
  
  return lastError || { ok: false, error: 'فشل كلي', code: 'ALL_FAILED' };
}


// ═══════════════════════════════════════════════════════════════════
// 🖼️ Gemini Vision — النسخة الأصلية (تعمل مع PDF والصور)
// ═══════════════════════════════════════════════════════════════════
function executeVisionCall_(prompt, base64Content, options) {
  Logger.log('🚀 [Vision] بدء — prompt: ' + String(prompt || '').length + ' حرف | content: ' + String(base64Content || '').length + ' حرف');
  
  var apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) return { ok: false, error: 'لا يوجد مفتاح API', code: 'NO_API_KEY' };
  
  var model = options.model || 'gemini-3.5-flash-lite';
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + apiKey;
  
  // ✅ استخراج base64
  var raw = String(base64Content || '');
  var mimeType = 'image/jpeg';
  var base64Data = raw;
  
  var prefixEnd = raw.indexOf(',');
  if (prefixEnd > 0 && prefixEnd < 100) {
    var prefix = raw.substring(0, prefixEnd);
    if (prefix.indexOf('base64') > 0) {
      var mimeStart = prefix.indexOf(':');
      var mimeEnd = prefix.indexOf(';');
      if (mimeStart >= 0 && mimeEnd > mimeStart) {
        mimeType = prefix.substring(mimeStart + 1, mimeEnd);
      }
      base64Data = raw.substring(prefixEnd + 1);
    }
  }
  
  Logger.log('🖼️ [Vision] mime: ' + mimeType + ' | base64: ' + base64Data.length + ' حرف');
  
  if (base64Data.length < 50) {
    return { ok: false, error: 'البيانات قصيرة جداً', code: 'DATA_TOO_SHORT' };
  }
  
  // ✅ بناء الطلب
  var requestBody = {
    contents: [{
      parts: [
        { text: String(prompt || '') },
        { inline_data: { mime_type: mimeType, data: base64Data } }
      ]
    }],
    generationConfig: {
      temperature: options.temperature !== undefined ? options.temperature : 0.1,
      maxOutputTokens: options.maxOutputTokens || 8192,
      topP: 0.95,
      responseMimeType: 'application/json'
    }
  };
  
  var payloadStr;
  try {
    payloadStr = JSON.stringify(requestBody);
    Logger.log('✅ [Vision] payload: ' + Math.round(payloadStr.length / 1024) + 'KB');
  } catch (jsonErr) {
    return { ok: false, error: 'فشل تحويل JSON: ' + jsonErr.message, code: 'JSON_ERROR' };
  }
  
  Logger.log('🌐 [Vision] جاري الاتصال بـ Gemini...');
  
  var response;
  try {
    response = UrlFetchApp.fetch(url, {
      method: 'POST',
      contentType: 'application/json',
      payload: payloadStr,
      muteHttpExceptions: true
    });
  } catch (fetchErr) {
    return { ok: false, error: 'فشل الاتصال: ' + fetchErr.message, code: 'NETWORK' };
  }
  
  var code = response.getResponseCode();
  var body = response.getContentText();
  
  Logger.log('📥 [Vision] HTTP ' + code + ' | رد: ' + Math.round(body.length / 1024) + 'KB');
  
  if (code !== 200) {
    if (code === 429) return { ok: false, error: 'تجاوز الحد', code: 'RATE_LIMIT' };
    if (code === 503) return { ok: false, error: 'مزدحم', code: 'HTTP_503' };
    return { ok: false, error: 'HTTP ' + code + ': ' + body.substring(0, 200), code: 'HTTP_' + code };
  }
  
  var json;
  try {
    json = JSON.parse(body);
  } catch (parseErr) {
    return { ok: false, error: 'فشل تحليل الرد', code: 'PARSE_ERROR' };
  }
  
  if (!json.candidates || !json.candidates[0] || !json.candidates[0].content) {
    return { ok: false, error: 'لا استجابة', code: 'NO_CANDIDATE' };
  }
  
  var candidate = json.candidates[0];
  var text = '';
  if (candidate.content.parts && candidate.content.parts.length) {
    for (var i = 0; i < candidate.content.parts.length; i++) {
      text += candidate.content.parts[i].text || '';
    }
  }
  
  Logger.log('✅ [Vision] نص مستخرج: ' + text.length + ' حرف');
  
  return {
    ok: true,
    text: text,
    finishReason: candidate.finishReason,
    usage: json.usageMetadata || {},
    model: model
  };
}
/**
 * 🗑️ clearAIParsingCacheV6_ — مسح جماعي لنتائج تحليل الفوتشرات
 * يعتمد على نظام Version: زيادة الرقم → كل المفاتيح القديمة تُهمل
 * ✅ آمن: لا يؤثر على aiSmartCall_ أو أي cache آخر
 */
function clearAIParsingCacheV6_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var currentVersion = Number(props.getProperty('AI_PARSING_CACHE_VERSION') || '1');
    var newVersion = currentVersion + 1;
    props.setProperty('AI_PARSING_CACHE_VERSION', String(newVersion));
    
    Logger.log('🗑️ [clearAIParsingCacheV6_] الإصدار: ' + currentVersion + ' → ' + newVersion);
    
    return {
      status: 'ok',
      oldVersion: currentVersion,
      newVersion: newVersion,
      message: '✅ تم مسح جميع نتائج التحليل المحفوظة',
      clearedAt: new Date().toISOString()
    };
  } catch (e) {
    Logger.log('❌ [clearAIParsingCacheV6_] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

/**
 * 🌐 wrapper للواجهة (بدون _ في النهاية)
 */
function clearAIParsingCacheWrapper() {
  return clearAIParsingCacheV6_();
}

/**
 * 📊 حالة الـ Cache الحالي (للعرض في التأكيد)
 */
function getAIParsingCacheInfo() {
  try {
    var props = PropertiesService.getScriptProperties();
    var version = props.getProperty('AI_PARSING_CACHE_VERSION') || '1';
    return {
      status: 'ok',
      version: Number(version),
      message: 'الإصدار الحالي للـ Cache: ' + version
    };
  } catch (e) {
    return { status: 'error', message: e.message, version: 0 };
  }
}
// ============================================================
// 📄 قراءة كشف حساب شركة نقل (PDF / صورة) — Gemini Vision
// ============================================================
function buildStatementExtractPrompt_(company, fileName) {
  return 'أنت محلل بيانات مالية. المرفق كشف حساب من شركة نقل ("' + (company || '') + '") موجَّه لشركة سكاي تتش.\n' +
    'مهمتك: استخرج **كل سطر** من الجدول كما هو، وأعد JSON فقط بلا شرح ولا ```.\n\n' +
    'قواعد صارمة:\n' +
    '1. كل سطر في الجدول = عنصر مستقل في rows. لا تدمج أسطراً ولا تحذف سطراً ولا تكرر سطراً.\n' +
    '2. type: "trip" للرحلة أو الدورة، و "payment" لسطر دفعة أو تحويل أو سداد (مثل PAYMENT أو payment recived). لا تُدرج أسطر الإجماليات ولا الرصيد الجاري في rows.\n' +
    '3. ref: رقم التشغيل كما كُتب، بحروف إنجليزية كبيرة بلا مسافات، والحرف أولاً ثم الرقم (مثال: "S108" و "H42" و "B18"). إن ظهر مقلوباً مثل "18B" فأعده "B18". إن لم يوجد رقم تشغيل في السطر فاجعله null — لا تخترع.\n' +
    '4. date: بصيغة YYYY-MM-DD. التواريخ في الكشوف يوم-شهر-سنة (مثال: "17-7-2026" ← "2026-07-17" و "20-Aug-2026" ← "2026-08-20"). إن لم يكن للسطر تاريخ فاجعله null.\n' +
    '5. from و to: نقطة الانطلاق والوصول بنصها الأصلي بلا ترجمة (مثال: "MAD AIR - MAD" ← from="MAD AIR" و to="MAD"). إن لم يوجد مسار فاجعلهما null.\n' +
    '6. amount: المبلغ المفوتر لذلك السطر وحده بالريال، وليس الرصيد الجاري ولا الإجمالي. في كشوف الدورات اعتمد سعر الدورة النهائي شاملاً الإضافات المذكورة في الملاحظات.\n' +
    '7. parking: قيمة عمود الباركنج أو الانتظار إن وُجد في السطر، وإلا 0. لا تضفه إلى amount.\n' +
    '8. line: رقم تسلسل السطر في الكشف إن وُجد (SL أو #)، وإلا null.\n' +
    '9. notes: الملاحظات المكتوبة في السطر باختصار، أو null.\n' +
    '10. تحقق: رقم السطر ومبلغه وتاريخه يجب أن تأتي من **نفس السطر الأفقي**. لا تخلط أعمدة بين سطرين.\n' +
    '11. statedTotal: إجمالي المبالغ المفوترة إن كُتب صراحة في الكشف (مثل TOTAL BILL أو الإجمالي)، وإلا null.\n' +
    '12. statedTripCount: عدد الرحلات إن كُتب صراحة، وإلا null.\n' +
    '13. finalBalance: الرصيد النهائي أو المتبقي المكتوب إن وُجد (مثل FINAL BALANCE)، وإلا null.\n' +
    '14. حوّل الأرقام العربية الهندية (٠١٢٣) إلى أرقام إنجليزية.\n\n' +
    'الصيغة المطلوبة:\n' +
    '{"statedTotal":number|null,"statedTripCount":number|null,"finalBalance":number|null,' +
    '"rows":[{"line":number|null,"type":"trip"|"payment","ref":"S108"|null,"date":"YYYY-MM-DD"|null,"from":"..."|null,"to":"..."|null,"amount":number,"parking":number,"notes":"..."|null}]}\n\n' +
    'اسم الملف: ' + (fileName || '') + '\nأخرج JSON فقط:';
}

function _stmtNum_(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  var s = String(v)
    .replace(/[٠-٩]/g, function(d) { return String(d.charCodeAt(0) - 1632); })
    .replace(/[^\d.\-]/g, '');
  var n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function extractTransportStatement(company, dataUrl, fileName, token) {
  var g = _reconAuth_(token);
  if (!g.ok) return { status: 'error', message: g.message };
  return _extractTransportStatementImpl_(company, dataUrl, fileName);
}

function _extractTransportStatementImpl_(company, dataUrl, fileName) {
  try {
    if (!company) return { status: 'error', message: 'اختر شركة النقل أولاً' };
    var raw = String(dataUrl || '');
    if (raw.length < 200) return { status: 'error', message: 'الملف فارغ أو لم يصل كاملاً' };
    if (raw.length > 19000000) return { status: 'error', message: 'حجم الملف كبير جداً (الحد الأقصى نحو 14MB)' };

    var quota = checkDailyQuota_();
    if (quota.remaining <= 0) {
      return { status: 'error', message: 'وصلت للحد اليومي لطلبات Gemini (' + quota.limit + ')' };
    }

    var res = callGeminiVision_(buildStatementExtractPrompt_(company, fileName), raw,
                                { temperature: 0, maxOutputTokens: 65536 });
    if (!res || !res.ok) {
      return { status: 'error', message: 'تعذّرت قراءة الكشف: ' + ((res && res.error) || 'خطأ غير معروف'), code: res && res.code };
    }
    try { incrementQuotaCounter_(); } catch (e) {}

    var parsed = extractJSONFromText_(res.text);
    if (!parsed || !parsed.rows || !parsed.rows.length) {
      return { status: 'error', message: 'لم أتمكن من استخراج أسطر من الكشف. تأكد أن الملف واضح.' };
    }

    var checks = [];
    if (res.finishReason === 'MAX_TOKENS') {
      checks.push({ level: 'warn', text: '⚠️ الرد قُطع لطول الكشف — قد تكون الأسطر الأخيرة ناقصة. قسّم الكشف إلى ملفين.' });
    }

    var rows = [], sumTrips = 0, sumPays = 0, tripCount = 0, payCount = 0;
    parsed.rows.forEach(function(r) {
      if (!r) return;
      var type = (String(r.type || 'trip').toLowerCase() === 'payment') ? 'payment' : 'trip';
      var date = /^\d{4}-\d{2}-\d{2}$/.test(String(r.date || '')) ? String(r.date) : '';
      var amount = _stmtNum_(r.amount), parking = _stmtNum_(r.parking);
      var row = {
        line: (r.line === undefined || r.line === '') ? null : r.line,
        type: type,
        ref: _reconRef_(r.ref),
        date: date,
        from: r.from ? String(r.from) : '',
        to: r.to ? String(r.to) : '',
        amount: amount,
        parking: parking,
        total: amount + parking,
        notes: r.notes ? String(r.notes) : ''
      };
      rows.push(row);
      if (type === 'payment') { sumPays += row.total; payCount++; }
      else { sumTrips += row.total; tripCount++; }
    });
    sumTrips = Math.round(sumTrips * 100) / 100;
    sumPays = Math.round(sumPays * 100) / 100;

    var statedTotal = (parsed.statedTotal === null || parsed.statedTotal === undefined) ? null : _stmtNum_(parsed.statedTotal);
    var statedCount = (parsed.statedTripCount === null || parsed.statedTripCount === undefined) ? null : _stmtNum_(parsed.statedTripCount);
    var finalBalance = (parsed.finalBalance === null || parsed.finalBalance === undefined) ? null : _stmtNum_(parsed.finalBalance);

    if (statedTotal !== null) {
      var d1 = Math.round((sumTrips - statedTotal) * 100) / 100;
      if (Math.abs(d1) < 0.5) {
        checks.push({ level: 'ok', text: '✅ مجموع الأسطر المقروءة (' + sumTrips + ') يطابق إجمالي الكشف المكتوب.' });
      } else {
        checks.push({ level: 'warn', text: '⚠️ مجموع الأسطر المقروءة (' + sumTrips + ') لا يطابق إجمالي الكشف (' + statedTotal + ') — الفرق ' + d1 + '. قد يكون Gemini أخطأ في سطر، فراجع الاستثناءات بحذر.' });
      }
    } else if (finalBalance !== null) {
      var d2 = Math.round(((sumTrips - sumPays) - finalBalance) * 100) / 100;
      if (Math.abs(d2) < 0.5) {
        checks.push({ level: 'ok', text: '✅ (الرحلات − الدفعات) = الرصيد النهائي المكتوب (' + finalBalance + ').' });
      } else {
        checks.push({ level: 'warn', text: '⚠️ (الرحلات − الدفعات) = ' + (sumTrips - sumPays) + ' بينما الرصيد النهائي في الكشف ' + finalBalance + ' — الفرق ' + d2 + '. قد يكون Gemini أخطأ في سطر.' });
      }
    } else {
      checks.push({ level: 'warn', text: 'ℹ️ لا يحتوي الكشف على إجمالي صريح، فلم يُجرَ فحص المجموع.' });
    }
    if (statedCount !== null && statedCount !== tripCount) {
      checks.push({ level: 'warn', text: '⚠️ عدد الرحلات المقروءة (' + tripCount + ') يختلف عن العدد المكتوب في الكشف (' + statedCount + ').' });
    }

    return {
      status: 'ok',
      rows: rows,
      tripCount: tripCount,
      payCount: payCount,
      sumTrips: sumTrips,
      sumPays: sumPays,
      checks: checks,
      model: res.model
    };
  } catch (e) {
    Logger.log('❌ [extractTransportStatement] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

function checkMemory() {
  Logger.log(JSON.stringify(sk_getMemoryStats(), null, 2));
}
// في محرر Apps Script — لتصفير الذاكرة (اختبار)
function resetMemory() {
  _requireOwner_();
  PropertiesService.getScriptProperties().deleteProperty('SK_INSIGHTS_MEMORY_V1');
  Logger.log('✅ Memory reset');
}