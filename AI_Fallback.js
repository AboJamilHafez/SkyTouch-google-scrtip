/**
 * ═══════════════════════════════════════════════════════════════════
 * AI_Fallback.gs — SkyTouch Smart Fallback Router
 * ═══════════════════════════════════════════════════════════════════
 * الإصدار: 1.0.0
 * الغرض: سلسلة احتياطية ذكية بين مزودي الذكاء الاصطناعي:
 *   1. Gemini (الأساسي)
 *   2. Groq (سرعة فائقة — 1000 طلب/يوم مجاناً)
 *   3. OpenRouter (نماذج متعددة مجانية)
 *   4. DeepSeek (اختياري — $5 رصيد مجاني)
 *
 * القواعد الصارمة المطبقة:
 *   - كل المفاتيح في PropertiesService فقط — لا نصوص مكتوبة
 *   - Exponential Backoff: 1s → 2s → 4s
 *   - 503/429: انتقال فوري للمزود التالي (بدون retry)
 *   - رسائل عربية فقط عبر AI_I18N_AR
 * ═══════════════════════════════════════════════════════════════════
 */


// ═══════════════════════════════════════════════════════════════════
// 1. الإعدادات المركزية — AI_CONFIG
// ═══════════════════════════════════════════════════════════════════
var AI_CONFIG = {
  // ترتيب المحاولات (لا تُغيّر الترتيب — Gemini أساسي)
  PROVIDERS_ORDER: ['gemini', 'groq', 'openrouter', 'deepseek'],
  
  // محاولات لكل مزود قبل الانتقال (Exponential Backoff داخلي)
  MAX_RETRIES_PER_PROVIDER: 2,
  
  // تأخيرات Exponential Backoff بالمللي ثانية (1s → 2s → 4s)
  RETRY_DELAYS_MS: [1000, 2000, 4000],
  
  // مهلة كل طلب (30 ثانية)
  TIMEOUT_MS: 30000,
  
  // النماذج الافتراضية
  DEFAULT_OPENROUTER_MODEL: 'openrouter/free',
  DEFAULT_GROQ_MODEL: 'openai/gpt-oss-120b',
  DEFAULT_DEEPSEEK_MODEL: 'deepseek-flash',
  
  // ✅ نموذج Gemini (نفس الموجود في GeminiAI.gs — لا تغيير)
  DEFAULT_GEMINI_MODEL: 'gemini-3.5-flash-lite',
  
  // ✅ نماذج Vision للصور (OpenRouter + Groq)
  VISION_MODEL_GROQ: 'llama-3.2-90b-vision-preview',
  VISION_MODEL_OPENROUTER: 'meta-llama/llama-3.2-90b-vision-instruct:free',
  
  // ✅ مفاتيح PropertiesService
  KEY_PROPERTIES: {
    groq: 'GROQ_API_KEY',
    openrouter: 'OPENROUTER_API_KEY',
    deepseek: 'DEEPSEEK_API_KEY',
    gemini: 'GEMINI_API_KEY' // موجود مسبقاً في GeminiAI.gs
  },
  
  // ✅ نقاط النهاية الرسمية
  ENDPOINTS: {
    gemini: 'https://generativelanguage.googleapis.com/v1beta/models/',
    groq: 'https://api.groq.com/openai/v1/chat/completions',
    openrouter: 'https://openrouter.ai/api/v1/chat/completions',
    deepseek: 'https://api.deepseek.com/v1/chat/completions'
  },
  
  // ✅ عناوين OpenRouter (مطلوبة من المزود)
  OPENROUTER_HTTP_REFERER: 'https://skytouch.app',
  OPENROUTER_X_TITLE: 'SkyTouch',
  
  // ✅ Health Log
  HEALTH_LOG_SHEET: 'AI_Health_Log',
  HEALTH_LOG_MAX_ROWS: 10000
};


// ═══════════════════════════════════════════════════════════════════
// 2. الرسائل العربية — AI_I18N_AR (قاعدة صارمة)
// ═══════════════════════════════════════════════════════════════════
var AI_I18N_AR = {
  connecting: '⏳ جاري الاتصال بـ {provider}...',
  failed_provider: '⚠️ فشل الاتصال بـ {provider} — جاري المحاولة مع {next}...',
  success: '✅ نجح الاتصال عبر {provider} في {ms}ms',
  all_failed: '❌ جميع المزودين غير متاحين حالياً — حاول بعد دقيقة',
  no_key: '🔑 المزود {provider} غير مُفعَّل — أضف مفتاحه عبر aiSetupKeys()',
  invalid_response: '⚠️ استجابة غير صالحة من {provider}',
  timeout: '⏱️ انتهت مهلة الاتصال بـ {provider}'
};


/**
 * ✅ دالة مساعدة لاستبدال العناصر النائبة (placeholders)
 * @param {string} template - القالب (مثل '✅ نجح الاتصال عبر {provider}')
 * @param {Object} vars - المتغيرات (مثل { provider: 'Groq' })
 * @returns {string} - النص النهائي
 */
function aiFormatMessage_(template, vars) {
  if (!template) return '';
  var result = template;
  if (vars) {
    Object.keys(vars).forEach(function(key) {
      var placeholder = '{' + key + '}';
      result = result.split(placeholder).join(String(vars[key] || ''));
    });
  }
  return result;
}


// ═══════════════════════════════════════════════════════════════════
// 3. إعداد المفاتيح — aiSetupKeys()
// ═══════════════════════════════════════════════════════════════════
/**
 * 🔑 إعداد مفاتيح المزودين وحفظها في PropertiesService
 *
 * الاستخدام:
 *   - من محرر Apps Script: شغّل aiSetupKeys() وستظهر لك نافذة إدخال
 *     لكل مفتاح (Groq / OpenRouter / DeepSeek)
 *   - أو: استدعِها يدوياً بمعاملات محددة
 *
 *   مثال:
 *     aiSetupKeys({ groq: 'gsk_xxx', openrouter: 'sk-or-xxx', deepseek: 'sk-xxx' })
 *
 * ✅ ملاحظة: Gemini موجود مسبقاً في GeminiAI.gs (GEMINI_API_KEY)
 *     — نتحقق منه ولا نُعيد تعيينه إلا إذا مررته صراحةً
 */
function aiSetupKeys(keys) {
  keys = keys || {};
  var props = PropertiesService.getScriptProperties();
  var saved = [];
  var skipped = [];
  
  var providerNames = {
    gemini: 'Gemini (Google)',
    groq: 'Groq',
    openrouter: 'OpenRouter',
    deepseek: 'DeepSeek'
  };
  
  // ✅ إذا لم تُمرَّر أي مفاتيح → اسأل المستخدم عبر prompt
  var hasAnyInput = keys.groq || keys.openrouter || keys.deepseek || keys.gemini;
  
  if (!hasAnyInput) {
    try {
      // اسأل عن كل مفتاح على حدة (ما عدا Gemini إن كان موجوداً)
      var geminiExisting = props.getProperty(AI_CONFIG.KEY_PROPERTIES.gemini);
      
      if (!geminiExisting) {
        var g = Browser.inputBox(
          'Gemini API Key (اتركه فارغاً إذا كان موجوداً)',
          'أدخل مفتاح Gemini (أو ألغِ):',
          Browser.Buttons.OK_CANCEL
        );
        if (g && g !== 'cancel' && g.trim()) {
          keys.gemini = g.trim();
        }
      }
      
      var groqInput = Browser.inputBox(
        'Groq API Key',
        'أدخل مفتاح Groq (gsk_...) أو ألغِ للتخطي:',
        Browser.Buttons.OK_CANCEL
      );
      if (groqInput && groqInput !== 'cancel' && groqInput.trim()) {
        keys.groq = groqInput.trim();
      }
      
      var orInput = Browser.inputBox(
        'OpenRouter API Key',
        'أدخل مفتاح OpenRouter (sk-or-...) أو ألغِ للتخطي:',
        Browser.Buttons.OK_CANCEL
      );
      if (orInput && orInput !== 'cancel' && orInput.trim()) {
        keys.openrouter = orInput.trim();
      }
      
      var dsInput = Browser.inputBox(
        'DeepSeek API Key',
        'أدخل مفتاح DeepSeek (sk-...) أو ألغِ للتخطي:',
        Browser.Buttons.OK_CANCEL
      );
      if (dsInput && dsInput !== 'cancel' && dsInput.trim()) {
        keys.deepseek = dsInput.trim();
      }
    } catch (e) {
      Logger.log('ℹ️ [aiSetupKeys] تم إلغاء الإدخال: ' + e.message);
      return { status: 'cancelled', message: 'تم إلغاء الإعداد' };
    }
  }
  
  // ✅ احفظ كل مفتاح مررته
  ['gemini', 'groq', 'openrouter', 'deepseek'].forEach(function(provider) {
    var propKey = AI_CONFIG.KEY_PROPERTIES[provider];
    var val = keys[provider];
    
    if (val && String(val).trim()) {
      props.setProperty(propKey, String(val).trim());
      saved.push(providerNames[provider]);
      Logger.log('✅ [aiSetupKeys] حُفظ مفتاح ' + providerNames[provider]);
    } else {
      skipped.push(providerNames[provider]);
    }
  });
  
  var msg = '';
  if (saved.length > 0) {
    msg += '✅ تم حفظ ' + saved.length + ' مفتاح: ' + saved.join(' · ');
  }
  if (skipped.length > 0) {
    msg += (msg ? '\n' : '') + '⏭️ تم تخطي ' + skipped.length + ': ' + skipped.join(' · ');
  }
  if (!saved.length && !skipped.length) {
    msg = 'ℹ️ لم يتم إدخال أي مفتاح';
  }
  
  Logger.log(msg);
  return {
    status: 'ok',
    saved: saved,
    skipped: skipped,
    message: msg
  };
}


// ═══════════════════════════════════════════════════════════════════
// 4. فحص المفاتيح — aiCheckKeys()
// ═══════════════════════════════════════════════════════════════════
/**
 * 🔍 عرض حالة كل مزود: هل المفتاح موجود؟ آخر نجاح/فشل؟
 *
 * @param {boolean} verbose - إن كان true يطبع تفاصيل كاملة في Logger
 * @returns {Object} - { providers: [{ provider, has_key, lastSuccess, lastFailure }] }
 */
function aiCheckKeys(verbose) {
  var props = PropertiesService.getScriptProperties();
  var docProps = PropertiesService.getDocumentProperties();
  var result = { providers: [], active: 0, total: 4 };
  
  var providerNames = {
    gemini: 'Gemini (Google)',
    groq: 'Groq',
    openrouter: 'OpenRouter',
    deepseek: 'DeepSeek'
  };
  
  AI_CONFIG.PROVIDERS_ORDER.forEach(function(provider) {
    var propKey = AI_CONFIG.KEY_PROPERTIES[provider];
    var key = props.getProperty(propKey);
    var hasKey = !!(key && String(key).trim());
    
    // اقرأ آخر نجاح/فشل من Document Properties (يُحدَّث في الخطوة 4)
    var lastSuccess = docProps.getProperty('AI_LAST_SUCCESS_' + provider) || '';
    var lastFailure = docProps.getProperty('AI_LAST_FAILURE_' + provider) || '';
    var lastError = docProps.getProperty('AI_LAST_ERROR_' + provider) || '';
    
    result.providers.push({
      provider: provider,
      displayName: providerNames[provider],
      has_key: hasKey,
      key_preview: hasKey ? (String(key).substring(0, 8) + '…') : '',
      lastSuccess: lastSuccess,
      lastFailure: lastFailure,
      lastError: lastError
    });
    
    if (hasKey) result.active++;
  });
  
  // ✅ اطبع ملخص عربي في Logger
  Logger.log('═══════════════════════════════════════════');
  Logger.log('🔑 حالة مفاتيح مزودي الذكاء الاصطناعي');
  Logger.log('═══════════════════════════════════════════');
  result.providers.forEach(function(p) {
    var icon = p.has_key ? '✅' : '⏳';
    var label = p.has_key ? 'مُفعَّل' : 'بانتظار المفتاح';
    Logger.log(icon + ' ' + p.displayName + ' — ' + label);
    if (p.has_key) {
      Logger.log('     آخر نجاح: ' + (p.lastSuccess || '(لا يوجد بعد)'));
      Logger.log('     آخر فشل:  ' + (p.lastFailure || '(لا يوجد بعد)'));
      if (p.lastError) {
        Logger.log('     آخر خطأ:  ' + p.lastError.substring(0, 100));
      }
    }
  });
  Logger.log('───────────────────────────────────────────');
  Logger.log('📊 مُفعَّل: ' + result.active + ' / ' + result.total + ' مزود');
  if (result.active === 0) {
    Logger.log('⚠️ لا يوجد أي مفتاح — شغّل aiSetupKeys() لإضافة المفاتيح');
  } else if (result.active < 2) {
    Logger.log('💡 يُنصح بإضافة مزود احتياطي على الأقل (Groq أو OpenRouter)');
  }
  Logger.log('═══════════════════════════════════════════');
  
  return result;
}


// ═══════════════════════════════════════════════════════════════════
// 5. اختبارات سريعة (للمطور)
// ═══════════════════════════════════════════════════════════════════
/**
 * 🧪 اختبار سريع للإعدادات (يُشغَّل من محرر Apps Script)
 */
function aiTestSetup() {
  Logger.log('🧪 اختبار الإعدادات — AI_Fallback.gs v1.0.0');
  Logger.log('─────────────────────────────────────────');
  Logger.log('1️⃣ فحص المفاتيح...');
  var keys = aiCheckKeys(true);
  Logger.log('─────────────────────────────────────────');
  Logger.log('2️⃣ الإعدادات:');
  Logger.log('   ├─ الترتيب: ' + AI_CONFIG.PROVIDERS_ORDER.join(' → '));
  Logger.log('   ├─ مهلة الطلب: ' + AI_CONFIG.TIMEOUT_MS + 'ms');
  Logger.log('   ├─ محاولات/مزود: ' + AI_CONFIG.MAX_RETRIES_PER_PROVIDER);
  Logger.log('   └─ نماذج: Gemini=' + AI_CONFIG.DEFAULT_GEMINI_MODEL +
             ' | Groq=' + AI_CONFIG.DEFAULT_GROQ_MODEL);
  Logger.log('─────────────────────────────────────────');
  if (keys.active === 0) {
    Logger.log('⚠️ شغّل aiSetupKeys() أولاً');
  } else {
    Logger.log('✅ الإعدادات جاهزة للخطوة 2');
  }
  return keys;
}
/**
 * 🔑 دالة مؤقتة لإضافة المفاتيح يدوياً (بسبب تجاوز حد 50 خاصية في واجهة المحرر)
 * ⚠️ هام جداً: بعد تشغيلها بنجاح، احذف المفاتيح من هنا فوراً.
 */
function aiSetKeysManually() {
  var props = PropertiesService.getScriptProperties();
  
  // ⬇️⬇️⬇️ الصق المفاتيح هنا بين علامات التنصيص ⬇️⬇️⬇️
  // مثال: props.setProperty('GROQ_API_KEY', 'gsk_abc123...');
  
  //🔹 مفتاح Groq (Groq API Key)
  // props.setProperty('GROQ_API_KEY', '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');
  
  //🔹 مفتاح OpenRouter (مفتاح OpenRouter)
 // props.setProperty('OPENROUTER_API_KEY', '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');
  
  //🔹 مفتاح DeepSeek (مفتاح DeepSeek)
 // props.setProperty('DEEPSEEK_API_KEY', 'sk-5731b6cc5ef7419e8323eb1394e21236');
  
  // ✅ (Gemini موجود مسبقاً، لا تلمسه)
  
  Logger.log('✅ تمت محاولة حفظ المفاتيح. تحقق من aiCheckKeys().');
}


// ═══════════════════════════════════════════════════════════════════
// 6. مزود Gemini — Wrapper للكود الحالي
// ═══════════════════════════════════════════════════════════════════
/**
 * 🤖 aiCall_Gemini_ — استدعاء Gemini بالصيغة الموحدة
 *
 * ⚠️ مهم جداً: هذه الدالة **لا تعدّل** GeminiAI.gs
 *     بل تستدعي الدوال الموجودة فيها (callGemini_ / callGeminiVision_)
 *     وتُعيد النتيجة بصيغة موحدة يفهمها aiSmartCall_ (الخطوة 4)
 *
 * @param {Object} payload - الطلب الموحد
 *   @param {string} payload.prompt         - النص المطلوب تحليله
 *   @param {Array}  payload.attachments    - [{ base64, mimeType }] (اختياري)
 *   @param {string} payload.systemPrompt   - تعليمات نظام (اختياري)
 *   @param {boolean} payload.jsonMode      - هل نتوقع JSON؟
 *   @param {number} payload.temperature    - 0.0 - 1.0 (افتراضي 0.2)
 *   @param {number} payload.maxTokens      - الحد الأقصى للتوكنات
 *
 * @returns {Object} - { ok, text, error, code, latencyMs, usage, model }
 */
function aiCall_Gemini_(payload) {
  var startTime = new Date().getTime();
  var result = {
    ok: false,
    provider: 'gemini',
    text: '',
    error: '',
    code: '',
    latencyMs: 0,
    usage: null,
    model: AI_CONFIG.DEFAULT_GEMINI_MODEL
  };
  
  try {
    // ✅ 1. التحقق من المفتاح
    var apiKey = PropertiesService.getScriptProperties()
      .getProperty(AI_CONFIG.KEY_PROPERTIES.gemini);
    if (!apiKey || !String(apiKey).trim()) {
      result.error = aiFormatMessage_(AI_I18N_AR.no_key, { provider: 'Gemini' });
      result.code = 'NO_API_KEY';
      result.latencyMs = new Date().getTime() - startTime;
      return result;
    }
    
    // ✅ 2. التحقق من وجود الدوال الأصلية
    if (typeof callGemini_ !== 'function') {
      result.error = '⚠️ دالة callGemini_ غير موجودة في GeminiAI.gs';
      result.code = 'MISSING_DEPENDENCY';
      result.latencyMs = new Date().getTime() - startTime;
      return result;
    }
    
    // ✅ 3. دمج systemPrompt مع prompt (Gemini نصي فقط في callGemini_)
    var finalPrompt = payload.prompt || '';
    if (payload.systemPrompt && String(payload.systemPrompt).trim()) {
      finalPrompt = String(payload.systemPrompt).trim() + '\n\n' + finalPrompt;
    }
    
    // ✅ 4. تجهيز options للدالة الأصلية
    var geminiOptions = {
      temperature: (typeof payload.temperature === 'number') ? payload.temperature : 0.2,
      maxOutputTokens: payload.maxTokens || 8192,
      expectJSON: (payload.jsonMode !== false) // افتراضي: true
    };
    
    // ✅ 5. تنفيذ الاستدعاء — حالتان:
    //    أ) يوجد مرفقات (صور/PDF) → useVision
    //    ب) لا مرفقات → callGemini_ النصي العادي
    var hasAttachments = payload.attachments && Array.isArray(payload.attachments) && payload.attachments.length > 0;
    
    if (hasAttachments) {
      // ⚠️ Vision: نأخذ أول مرفق فقط (Gemini Vision يدعم مرفقاً واحداً لكل طلب)
      var att = payload.attachments[0];
      var b64 = String(att.base64 || '');
      var mime = String(att.mimeType || 'image/jpeg');
      
      // أضف البادئة إن لم تكن موجودة
      if (b64 && b64.indexOf('data:') !== 0) {
        b64 = 'data:' + mime + ';base64,' + b64;
      }
      
      if (typeof callGeminiVision_ !== 'function') {
        result.error = '⚠️ دالة callGeminiVision_ غير موجودة في GeminiAI.gs';
        result.code = 'MISSING_VISION';
        result.latencyMs = new Date().getTime() - startTime;
        return result;
      }
      
      var visionResult = callGeminiVision_(finalPrompt, b64, geminiOptions);
      result.latencyMs = new Date().getTime() - startTime;
      
      if (visionResult && visionResult.ok) {
        result.ok = true;
        result.text = String(visionResult.text || '');
        result.model = visionResult.model || AI_CONFIG.DEFAULT_GEMINI_MODEL;
        result.usage = visionResult.usage || null;
        result.finishReason = visionResult.finishReason || '';
      } else {
        result.error = (visionResult && visionResult.error) || 'استجابة فارغة من Gemini Vision';
        result.code = (visionResult && visionResult.code) || 'VISION_FAILED';
      }
      return result;
    }
    
    // ✅ 6. استدعاء النصي العادي — نستخدم doCallGemini_ مباشرة لتجنب الحلقة
    //    (callGemini_ الآن يستدعي aiSmartCall_ الذي يستدعي aiCall_Gemini_ — حلقة!)
    var geminiResult = doCallGemini_(finalPrompt, geminiOptions, true, AI_CONFIG.DEFAULT_GEMINI_MODEL);
    
    // ✅ إن فشل بسبب thinkingConfig → أعد بدونها
    if (!geminiResult.ok && geminiResult.code === 'HTTP_400' && 
        geminiResult.error && /thinking|unknown|invalid/i.test(geminiResult.error)) {
      geminiResult = doCallGemini_(finalPrompt, geminiOptions, false, AI_CONFIG.DEFAULT_GEMINI_MODEL);
    }
    result.latencyMs = new Date().getTime() - startTime;
    
    if (geminiResult && geminiResult.ok) {
      result.ok = true;
      result.text = String(geminiResult.text || '');
      result.model = geminiResult.model || AI_CONFIG.DEFAULT_GEMINI_MODEL;
      result.usage = geminiResult.usage || null;
      result.finishReason = geminiResult.finishReason || '';
    } else {
      result.error = (geminiResult && geminiResult.error) || 'استجابة فارغة من Gemini';
      result.code = (geminiResult && geminiResult.code) || 'GEMINI_FAILED';
      result.finishReason = (geminiResult && geminiResult.finishReason) || '';
    }
    
    return result;
    
  } catch (e) {
    result.error = 'استثناء: ' + (e.message || e);
    result.code = 'EXCEPTION';
    result.latencyMs = new Date().getTime() - startTime;
    Logger.log('❌ [aiCall_Gemini_] ' + e.message);
    return result;
  }
}


/**
 * 🧪 اختبار سريع — aiTestGeminiWrapper()
 * يتأكد أن الـ wrapper يعمل ويستدعي GeminiAI.gs بشكل صحيح
 */
function aiTestGeminiWrapper() {
  Logger.log('═══════════════════════════════════════════');
  Logger.log('🧪 اختبار aiCall_Gemini_');
  Logger.log('═══════════════════════════════════════════');
  
  var testPayload = {
    prompt: 'قل "مرحباً" فقط بالعربية دون أي إضافات',
    temperature: 0.3,
    maxTokens: 100,
    jsonMode: false
  };
  
  Logger.log('📤 إرسال طلب اختباري إلى Gemini...');
  var t0 = new Date().getTime();
  var res = aiCall_Gemini_(testPayload);
  var elapsed = new Date().getTime() - t0;
  
  Logger.log('───────────────────────────────────────────');
  Logger.log('📥 النتيجة:');
  Logger.log('   ├─ ok: ' + res.ok);
  Logger.log('   ├─ code: ' + (res.code || '(نجاح)'));
  Logger.log('   ├─ latencyMs: ' + res.latencyMs + ' (خارجي: ' + elapsed + ')');
  Logger.log('   ├─ model: ' + res.model);
  Logger.log('   ├─ finishReason: ' + (res.finishReason || '-'));
  
  if (res.ok) {
    Logger.log('   ├─ رد Gemini: "' + String(res.text).substring(0, 200) + '"');
    Logger.log('✅ اختبار ناجح — Wrapper يعمل بشكل صحيح');
  } else {
    Logger.log('   ├─ error: ' + res.error);
    Logger.log('❌ الاختبار فشل — تحقق من GEMINI_API_KEY ومن وجود GeminiAI.gs');
  }
  Logger.log('═══════════════════════════════════════════');
  
  return res;
}


// ═══════════════════════════════════════════════════════════════════
// 7. مزود Groq — OpenAI-compatible
// ═══════════════════════════════════════════════════════════════════
/**
 * ⚡ aiCall_Groq_ — استدعاء Groq (سرعة فائقة، 1000 طلب/يوم مجاناً)
 *
 * @param {Object} payload - نفس صيغة aiCall_Gemini_
 * @returns {Object} - { ok, provider, text, error, code, latencyMs, model, usage }
 */
function aiCall_Groq_(payload) {
  var startTime = new Date().getTime();
  var result = {
    ok: false,
    provider: 'groq',
    text: '',
    error: '',
    code: '',
    latencyMs: 0,
    usage: null,
    model: AI_CONFIG.DEFAULT_GROQ_MODEL
  };
  
  try {
    // ✅ 1. المفتاح
    var apiKey = PropertiesService.getScriptProperties()
      .getProperty(AI_CONFIG.KEY_PROPERTIES.groq);
    if (!apiKey || !String(apiKey).trim()) {
      result.error = aiFormatMessage_(AI_I18N_AR.no_key, { provider: 'Groq' });
      result.code = 'NO_API_KEY';
      result.latencyMs = new Date().getTime() - startTime;
      return result;
    }
    
    // ✅ 2. تجهيز الرسائل
    var messages = aiBuildMessages_(payload);
    var hasAttachments = payload.attachments && Array.isArray(payload.attachments) && payload.attachments.length > 0;
    
    // ✅ 3. اختيار النموذج (Vision إذا مرفقات)
    var model = hasAttachments 
      ? AI_CONFIG.VISION_MODEL_GROQ 
      : (payload.model || AI_CONFIG.DEFAULT_GROQ_MODEL);
    result.model = model;
    
    // ✅ 4. معالجة المرفقات (صور فقط لـ Groq — PDF غير مدعوم مباشرة)
    if (hasAttachments) {
      var att = payload.attachments[0];
      var mime = String(att.mimeType || 'image/jpeg');
      
      // ⚠️ Groq لا يدعم PDF مباشرة — إن كان PDF، نرجع خطأً
      if (mime.indexOf('pdf') >= 0) {
        result.error = 'Groq لا يدعم PDF — انتقل للمزود التالي';
        result.code = 'UNSUPPORTED_PDF';
        result.latencyMs = new Date().getTime() - startTime;
        return result;
      }
      
      // ✅ صورة → base64 (Vision يدعم jpeg/png)
      var b64 = String(att.base64 || '');
      if (!b64) {
        result.error = 'صورة فارغة';
        result.code = 'EMPTY_ATTACHMENT';
        result.latencyMs = new Date().getTime() - startTime;
        return result;
      }
      
      // استخرج البيانات الخام إن كانت data URL
      if (b64.indexOf('data:') === 0) {
        var commaIdx = b64.indexOf(',');
        if (commaIdx > 0) b64 = b64.substring(commaIdx + 1);
      }
      
      // أضف صورة المستخدم كـ image_url
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: String(payload.prompt || '') },
          { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + b64 } }
        ]
      });
    }
    
    // ✅ 5. بناء الطلب
    var body = {
      model: model,
      messages: messages,
      temperature: (typeof payload.temperature === 'number') ? payload.temperature : 0.2,
      max_tokens: payload.maxTokens || 8192
    };
    
    if (payload.jsonMode !== false) {
      body.response_format = { type: 'json_object' };
    }
    
    // ✅ 6. إرسال
    var response = UrlFetchApp.fetch(AI_CONFIG.ENDPOINTS.groq, {
      method: 'POST',
      contentType: 'application/json',
      headers: {
        'Authorization': 'Bearer ' + apiKey
      },
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });
    
    result.latencyMs = new Date().getTime() - startTime;
    var code = response.getResponseCode();
    var bodyText = response.getContentText();
    
    // ✅ 7. معالجة الأخطاء
    if (code === 429) {
      result.code = 'RATE_LIMIT';
      result.error = 'تجاوز الحد المجاني';
      return result;
    }
    if (code === 401 || code === 403) {
      result.code = 'AUTH_ERROR';
      result.error = 'مفتاح Groq غير صالح';
      return result;
    }
    if (code === 503) {
      result.code = 'HTTP_503';
      result.error = 'Groq مزدحم';
      return result;
    }
    if (code !== 200) {
      result.code = 'HTTP_' + code;
      result.error = 'Groq HTTP ' + code + ': ' + String(bodyText || '').substring(0, 200);
      return result;
    }
    
    // ✅ 8. تحليل الاستجابة
    var json;
    try { json = JSON.parse(bodyText); }
    catch (e) {
      result.code = 'INVALID_JSON';
      result.error = 'رد Groq ليس JSON';
      return result;
    }
    
    if (!json.choices || !json.choices[0] || !json.choices[0].message) {
      result.code = 'NO_CHOICE';
      result.error = 'رد Groq بلا محتوى';
      return result;
    }
    
    var content = json.choices[0].message.content;
    result.ok = true;
    result.text = String(content || '');
    result.usage = json.usage || null;
    result.finishReason = json.choices[0].finish_reason || '';
    return result;
    
  } catch (e) {
    result.error = 'استثناء: ' + (e.message || e);
    result.code = 'EXCEPTION';
    result.latencyMs = new Date().getTime() - startTime;
    Logger.log('❌ [aiCall_Groq_] ' + e.message);
    return result;
  }
}


// ═══════════════════════════════════════════════════════════════════
// 8. مزود OpenRouter — OpenAI-compatible
// ═══════════════════════════════════════════════════════════════════
/**
 * 🌐 aiCall_OpenRouter_ — OpenRouter (نماذج مجانية متعددة)
 *
 * @param {Object} payload - نفس صيغة aiCall_Gemini_
 * @returns {Object} - نفس شكل النتيجة الموحد
 */
function aiCall_OpenRouter_(payload) {
  var startTime = new Date().getTime();
  var result = {
    ok: false,
    provider: 'openrouter',
    text: '',
    error: '',
    code: '',
    latencyMs: 0,
    usage: null,
    model: AI_CONFIG.DEFAULT_OPENROUTER_MODEL
  };
  
  try {
    // ✅ 1. المفتاح
    var apiKey = PropertiesService.getScriptProperties()
      .getProperty(AI_CONFIG.KEY_PROPERTIES.openrouter);
    if (!apiKey || !String(apiKey).trim()) {
      result.error = aiFormatMessage_(AI_I18N_AR.no_key, { provider: 'OpenRouter' });
      result.code = 'NO_API_KEY';
      result.latencyMs = new Date().getTime() - startTime;
      return result;
    }
    
    // ✅ 2. تجهيز الرسائل
    var messages = aiBuildMessages_(payload);
    var hasAttachments = payload.attachments && Array.isArray(payload.attachments) && payload.attachments.length > 0;
    
    // ✅ 3. اختيار النموذج
    var model = hasAttachments
      ? AI_CONFIG.VISION_MODEL_OPENROUTER
      : (payload.model || AI_CONFIG.DEFAULT_OPENROUTER_MODEL);
    result.model = model;
    
    // ✅ 4. معالجة المرفقات (صور — OpenRouter يدعم Vision)
    if (hasAttachments) {
      var att = payload.attachments[0];
      var mime = String(att.mimeType || 'image/jpeg');
      
      // OpenRouter لا يدعم PDF أيضاً — نرجع خطأً
      if (mime.indexOf('pdf') >= 0) {
        result.error = 'OpenRouter لا يدعم PDF — انتقل للمزود التالي';
        result.code = 'UNSUPPORTED_PDF';
        result.latencyMs = new Date().getTime() - startTime;
        return result;
      }
      
      var b64 = String(att.base64 || '');
      if (!b64) {
        result.error = 'صورة فارغة';
        result.code = 'EMPTY_ATTACHMENT';
        result.latencyMs = new Date().getTime() - startTime;
        return result;
      }
      
      if (b64.indexOf('data:') === 0) {
        var commaIdx = b64.indexOf(',');
        if (commaIdx > 0) b64 = b64.substring(commaIdx + 1);
      }
      
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: String(payload.prompt || '') },
          { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + b64 } }
        ]
      });
    }
    
    // ✅ 5. بناء الطلب
    var body = {
      model: model,
      messages: messages,
      temperature: (typeof payload.temperature === 'number') ? payload.temperature : 0.2,
      max_tokens: payload.maxTokens || 8192
    };
    
    if (payload.jsonMode !== false) {
      body.response_format = { type: 'json_object' };
    }
    
    // ✅ 6. إرسال (مع headers خاصة بـ OpenRouter)
    var response = UrlFetchApp.fetch(AI_CONFIG.ENDPOINTS.openrouter, {
      method: 'POST',
      contentType: 'application/json',
      headers: {
        'Authorization': 'Bearer ' + apiKey,
        'HTTP-Referer': AI_CONFIG.OPENROUTER_HTTP_REFERER,
        'X-Title': AI_CONFIG.OPENROUTER_X_TITLE
      },
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });
    
    result.latencyMs = new Date().getTime() - startTime;
    var code = response.getResponseCode();
    var bodyText = response.getContentText();
    
    // ✅ 7. معالجة الأخطاء
    if (code === 429) {
      result.code = 'RATE_LIMIT';
      result.error = 'تجاوز حد OpenRouter';
      return result;
    }
    if (code === 401 || code === 403) {
      result.code = 'AUTH_ERROR';
      result.error = 'مفتاح OpenRouter غير صالح';
      return result;
    }
    if (code === 503) {
      result.code = 'HTTP_503';
      result.error = 'OpenRouter مزدحم';
      return result;
    }
    if (code !== 200) {
      result.code = 'HTTP_' + code;
      result.error = 'OpenRouter HTTP ' + code + ': ' + String(bodyText || '').substring(0, 200);
      return result;
    }
    
    // ✅ 8. تحليل
    var json;
    try { json = JSON.parse(bodyText); }
    catch (e) {
      result.code = 'INVALID_JSON';
      result.error = 'رد OpenRouter ليس JSON';
      return result;
    }
    
    if (!json.choices || !json.choices[0] || !json.choices[0].message) {
      result.code = 'NO_CHOICE';
      result.error = 'رد OpenRouter بلا محتوى';
      return result;
    }
    
    // ✅ فحص الرد الفارغ — يعتبره فشلاً لينتقل المُوجِّه للمزود التالي
    var content = String(json.choices[0].message.content || '');
    if (!content || content.trim() === '') {
      result.code = 'EMPTY_RESPONSE';
      result.error = 'رد فارغ من OpenRouter (النموذج لم يُرجع نصاً)';
      Logger.log('⚠️ [aiCall_OpenRouter_] رد فارغ — سيُعتبر فشلاً');
      return result;
    }
    
    result.ok = true;
    result.text = content;
    result.usage = json.usage || null;
    result.finishReason = json.choices[0].finish_reason || '';
    return result;
    
  } catch (e) {
    result.error = 'استثناء: ' + (e.message || e);
    result.code = 'EXCEPTION';
    result.latencyMs = new Date().getTime() - startTime;
    Logger.log('❌ [aiCall_OpenRouter_] ' + e.message);
    return result;
  }
}


// ═══════════════════════════════════════════════════════════════════
// 9. مزود DeepSeek — OpenAI-compatible (نصوص فقط)
// ═══════════════════════════════════════════════════════════════════
/**
 * 🧠 aiCall_DeepSeek_ — DeepSeek (نصوص فقط، لا Vision)
 *
 * @param {Object} payload - نفس صيغة aiCall_Gemini_
 * @returns {Object} - نفس شكل النتيجة الموحد
 */
function aiCall_DeepSeek_(payload) {
  var startTime = new Date().getTime();
  var result = {
    ok: false,
    provider: 'deepseek',
    text: '',
    error: '',
    code: '',
    latencyMs: 0,
    usage: null,
    model: AI_CONFIG.DEFAULT_DEEPSEEK_MODEL
  };
  
  try {
    // ✅ 1. المفتاح
    var apiKey = PropertiesService.getScriptProperties()
      .getProperty(AI_CONFIG.KEY_PROPERTIES.deepseek);
    if (!apiKey || !String(apiKey).trim()) {
      result.error = aiFormatMessage_(AI_I18N_AR.no_key, { provider: 'DeepSeek' });
      result.code = 'NO_API_KEY';
      result.latencyMs = new Date().getTime() - startTime;
      return result;
    }
    
    // ✅ 2. DeepSeek لا يدعم المرفقات — انتقل مباشرة
    var hasAttachments = payload.attachments && Array.isArray(payload.attachments) && payload.attachments.length > 0;
    if (hasAttachments) {
      result.error = 'DeepSeek لا يدعم الصور — انتقل للمزود التالي';
      result.code = 'NO_VISION_SUPPORT';
      result.latencyMs = new Date().getTime() - startTime;
      return result;
    }
    
    // ✅ 3. الرسائل
    var messages = aiBuildMessages_(payload);
    
    // ✅ 4. بناء الطلب
    var body = {
      model: payload.model || AI_CONFIG.DEFAULT_DEEPSEEK_MODEL,
      messages: messages,
      temperature: (typeof payload.temperature === 'number') ? payload.temperature : 0.2,
      max_tokens: payload.maxTokens || 8192
    };
    
    if (payload.jsonMode !== false) {
      body.response_format = { type: 'json_object' };
    }
    
    result.model = body.model;
    
    // ✅ 5. إرسال
    var response = UrlFetchApp.fetch(AI_CONFIG.ENDPOINTS.deepseek, {
      method: 'POST',
      contentType: 'application/json',
      headers: {
        'Authorization': 'Bearer ' + apiKey
      },
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    });
    
    result.latencyMs = new Date().getTime() - startTime;
    var code = response.getResponseCode();
    var bodyText = response.getContentText();
    
    // ✅ 6. معالجة الأخطاء
    if (code === 429) {
      result.code = 'RATE_LIMIT';
      result.error = 'تجاوز حد DeepSeek';
      return result;
    }
    if (code === 401 || code === 403) {
      result.code = 'AUTH_ERROR';
      result.error = 'مفتاح DeepSeek غير صالح';
      return result;
    }
    if (code === 402) {
      result.code = 'NO_CREDIT';
      result.error = 'رصيد DeepSeek غير كافٍ';
      return result;
    }
    if (code === 503) {
      result.code = 'HTTP_503';
      result.error = 'DeepSeek مزدحم';
      return result;
    }
    if (code !== 200) {
      result.code = 'HTTP_' + code;
      result.error = 'DeepSeek HTTP ' + code + ': ' + String(bodyText || '').substring(0, 200);
      return result;
    }
    
    // ✅ 7. تحليل
    var json;
    try { json = JSON.parse(bodyText); }
    catch (e) {
      result.code = 'INVALID_JSON';
      result.error = 'رد DeepSeek ليس JSON';
      return result;
    }
    
    if (!json.choices || !json.choices[0] || !json.choices[0].message) {
      result.code = 'NO_CHOICE';
      result.error = 'رد DeepSeek بلا محتوى';
      return result;
    }
    
    result.ok = true;
    result.text = String(json.choices[0].message.content || '');
    result.usage = json.usage || null;
    result.finishReason = json.choices[0].finish_reason || '';
    return result;
    
  } catch (e) {
    result.error = 'استثناء: ' + (e.message || e);
    result.code = 'EXCEPTION';
    result.latencyMs = new Date().getTime() - startTime;
    Logger.log('❌ [aiCall_DeepSeek_] ' + e.message);
    return result;
  }
}


// ═══════════════════════════════════════════════════════════════════
// 10. دالة مساعدة مشتركة — بناء رسائل OpenAI-compatible
// ═══════════════════════════════════════════════════════════════════
/**
 * 🧩 aiBuildMessages_ — تحويل payload الموحد إلى messages[]
 * (يُستخدم من Groq + OpenRouter + DeepSeek)
 *
 * @param {Object} payload
 * @returns {Array} - [{ role, content }, ...]
 */
function aiBuildMessages_(payload) {
  var messages = [];
  
  // ✅ 1. systemPrompt (إن وُجد)
  if (payload.systemPrompt && String(payload.systemPrompt).trim()) {
    messages.push({
      role: 'system',
      content: String(payload.systemPrompt).trim()
    });
  }
  
  // ✅ 2. رسالة المستخدم الأساسية
  if (payload.prompt && String(payload.prompt).trim()) {
    messages.push({
      role: 'user',
      content: String(payload.prompt).trim()
    });
  }
  
  // ✅ 3. إذا فارغة تماماً → رسالة احتياطية
  if (messages.length === 0) {
    messages.push({ role: 'user', content: 'مرحباً' });
  }
  
  return messages;
}


// ═══════════════════════════════════════════════════════════════════
// 11. اختبار شامل — aiTestAllProviders()
// ═══════════════════════════════════════════════════════════════════
/**
 * 🧪 اختبار سريع لكل مزود (نصوص فقط — بدون مرفقات)
 * يرسل "قل مرحباً" لكل مزود ويطبع النتائج
 */
function aiTestAllProviders() {
  Logger.log('═══════════════════════════════════════════');
  Logger.log('🧪 اختبار سريع لجميع مزودي الذكاء الاصطناعي');
  Logger.log('═══════════════════════════════════════════');
  Logger.log('');
  
  var testPayload = {
    prompt: 'قل "مرحباً" فقط بالعربية دون أي إضافات. أعد JSON بالشكل: {"message":"مرحباً"}',
    temperature: 0.2,
    maxTokens: 100,
    jsonMode: true
  };
  
  var providers = [
    { name: 'Gemini',      fn: aiCall_Gemini_,      label: '🤖 Gemini' },
    { name: 'Groq',        fn: aiCall_Groq_,        label: '⚡ Groq' },
    { name: 'OpenRouter',  fn: aiCall_OpenRouter_,  label: '🌐 OpenRouter' },
    { name: 'DeepSeek',    fn: aiCall_DeepSeek_,    label: '🧠 DeepSeek' }
  ];
  
  var results = { success: [], failed: [], skipped: [] };
  
  providers.forEach(function(p) {
    Logger.log('▶️ اختبار ' + p.label + '...');
    var t0 = new Date().getTime();
    
    var res;
    try {
      res = p.fn(testPayload);
    } catch (e) {
      res = { ok: false, error: e.message, code: 'EXCEPTION', latencyMs: 0 };
    }
    
    var elapsed = new Date().getTime() - t0;
    
    if (res.ok) {
      var preview = String(res.text || '').substring(0, 80).replace(/\s+/g, ' ');
      Logger.log('   ✅ نجح (' + res.latencyMs + 'ms) — رد: "' + preview + '"');
      results.success.push(p.name);
    } else if (res.code === 'NO_API_KEY') {
      Logger.log('   ⏭️ تخطي — لا يوجد مفتاح');
      results.skipped.push(p.name);
    } else {
      Logger.log('   ❌ فشل (' + (res.latencyMs || 0) + 'ms) — ' + (res.code || '') + ': ' + String(res.error || '').substring(0, 120));
      results.failed.push(p.name + ' (' + (res.code || 'UNKNOWN') + ')');
    }
    Logger.log('');
  });
  
  Logger.log('═══════════════════════════════════════════');
  Logger.log('📊 الملخص:');
  Logger.log('   ✅ نجح: ' + (results.success.length || 0) + ' — ' + (results.success.join(' · ') || '(لا شيء)'));
  Logger.log('   ❌ فشل: ' + (results.failed.length || 0) + ' — ' + (results.failed.join(' · ') || '(لا شيء)'));
  Logger.log('   ⏭️ تخطي: ' + (results.skipped.length || 0) + ' — ' + (results.skipped.join(' · ') || '(لا شيء)'));
  Logger.log('═══════════════════════════════════════════');
  
  if (results.success.length === providers.length) {
    Logger.log('🎉 ممتاز! جميع المزودين يعملون');
  } else if (results.success.length >= 2) {
    Logger.log('✅ جيد — لديك ' + results.success.length + ' مزود يعمل، السلسلة الاحتياطية جاهزة');
  } else if (results.success.length === 1) {
    Logger.log('⚠️ مزود واحد فقط يعمل — يُنصح بإضافة مزود آخر');
  } else {
    Logger.log('❌ لا يوجد مزود يعمل — راجع المفاتيح والاتصال');
  }
  Logger.log('═══════════════════════════════════════════');
  
  return results;
}


// ═══════════════════════════════════════════════════════════════════
// 12. المُوجِّه الرئيسي — aiSmartCall_
// ═══════════════════════════════════════════════════════════════════
/**
 * 🧠 aiSmartCall_ — المُوجِّه الذكي بين مزودي الذكاء الاصطناعي
 *
 * هذه الدالة هي نقطة الدخول الموحدة لكل طلب AI في SkyTouch.
 * تتولى:
 *   1. المرور على المزودين بالترتيب
 *   2. تطبيق Exponential Backoff بين محاولات نفس المزود
 *   3. التمييز بين الأخطاء القابلة لإعادة المحاولة والأخطاء القاتلة
 *   4. تسجيل كل محاولة في AI_Health_Log
 *   5. إعادة نتيجة موحدة نهائية
 *
 * @param {Object} payload
 *   @param {string} payload.prompt         - النص (إلزامي)
 *   @param {Array}  payload.attachments    - [{base64, mimeType}] (اختياري)
 *   @param {string} payload.systemPrompt   - تعليمات نظام (اختياري)
 *   @param {boolean} payload.jsonMode      - هل نتوقع JSON؟ (افتراضي: true)
 *   @param {number} payload.temperature    - 0.0 - 1.0 (افتراضي: 0.2)
 *   @param {number} payload.maxTokens      - الحد الأقصى (افتراضي: 8192)
 *   @param {string} payload.provider_hint  - ابدأ من مزود معين (اختياري)
 *
 * @returns {Object}
 *   {
 *     status: 'ok' | 'error',
 *     provider: string,        // المزود الذي نجح (أو آخر من حاول)
 *     text: string,            // النص الناتج
 *     latencyMs: number,       // زمن النجاح الكلي
 *     attempts: [{ provider, status, error, latency, code }],  // سجل كل محاولة
 *     usage: object|null,
 *     model: string,
 *     error: string,           // في حالة الفشل الكلي
 *     code: string             // في حالة الفشل الكلي
 *   }
 */
function aiSmartCall_(payload) {
  var overallStart = new Date().getTime();
  var finalResult = {
    status: 'error',
    provider: '',
    text: '',
    latencyMs: 0,
    attempts: [],
    usage: null,
    model: '',
    error: '',
    code: ''
  };
  
  // ✅ 1. التحقق من المدخلات
  if (!payload || typeof payload !== 'object') {
    finalResult.error = 'بيانات الطلب مفقودة';
    finalResult.code = 'NO_PAYLOAD';
    return finalResult;
  }
  if (!payload.prompt || !String(payload.prompt).trim()) {
    finalResult.error = 'النص (prompt) فارغ';
    finalResult.code = 'EMPTY_PROMPT';
    return finalResult;
  }
  
  // ✅ 2. تجهيز الطلب الموحد
  var request = {
    prompt: String(payload.prompt).trim(),
    attachments: Array.isArray(payload.attachments) ? payload.attachments : [],
    systemPrompt: String(payload.systemPrompt || '').trim(),
    jsonMode: payload.jsonMode !== false,
    temperature: (typeof payload.temperature === 'number') ? payload.temperature : 0.2,
    maxTokens: payload.maxTokens || 8192
  };
  
  // ✅ 3. تحديد ترتيب المزودين (مع دعم provider_hint)
  var providers = AI_CONFIG.PROVIDERS_ORDER.slice();
  if (payload.provider_hint && providers.indexOf(payload.provider_hint) >= 0) {
    providers = [payload.provider_hint].concat(
      providers.filter(function(p) { return p !== payload.provider_hint; })
    );
    Logger.log('🎯 [aiSmartCall_] بدء من مزود محدد: ' + payload.provider_hint);
  }
  
  // ✅ 4. خريطة دوال المزودين
  var providerFns = {
    gemini:     aiCall_Gemini_,
    groq:       aiCall_Groq_,
    openrouter: aiCall_OpenRouter_,
    deepseek:   aiCall_DeepSeek_
  };
  
  var providerNames = {
    gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', deepseek: 'DeepSeek'
  };
  
  // ✅ 5. المرور على المزودين بالترتيب
  var lastError = null;
  var lastCode = '';
  var lastProvider = '';
  
  for (var pIdx = 0; pIdx < providers.length; pIdx++) {
    var provider = providers[pIdx];
    var providerFn = providerFns[provider];
    var providerName = providerNames[provider];
    var nextProvider = pIdx < providers.length - 1 
      ? providerNames[providers[pIdx + 1]] 
      : '(نهاية السلسلة)';
    
    if (typeof providerFn !== 'function') {
      Logger.log('⚠️ [aiSmartCall_] دالة المزود غير موجودة: ' + provider);
      continue;
    }
    
    // ✅ 6. محاولات متعددة لنفس المزود (Exponential Backoff)
    var maxAttempts = AI_CONFIG.MAX_RETRIES_PER_PROVIDER;
    var providerSuccess = false;
    var skipProvider = false;
    
    for (var attempt = 1; attempt <= maxAttempts; attempt++) {
      Logger.log('▶️ [aiSmartCall_] محاولة ' + attempt + '/' + maxAttempts + ' — ' + providerName);
      
      var attemptStart = new Date().getTime();
      var res;
      
      try {
        res = providerFn(request);
      } catch (e) {
        res = {
          ok: false,
          provider: provider,
          error: 'استثناء: ' + (e.message || e),
          code: 'EXCEPTION',
          latencyMs: new Date().getTime() - attemptStart
        };
      }
      
      var attemptLatency = res.latencyMs || (new Date().getTime() - attemptStart);
      
      // ✅ 7. تسجيل المحاولة
      finalResult.attempts.push({
        provider: provider,
        attempt: attempt,
        status: res.ok ? 'success' : 'failed',
        code: res.code || (res.ok ? '' : 'UNKNOWN'),
        error: res.ok ? '' : (res.error || ''),
        latency: attemptLatency
      });
      
      // ✅ 8. تسجيل في AI_Health_Log
      try {
        aiLogHealth_(provider, res.ok ? 'success' : 'failed', attemptLatency, res.code || '', res.error || '');
      } catch (logErr) {
        Logger.log('⚠️ [aiSmartCall_] فشل تسجيل Health: ' + logErr.message);
      }
      
      // ✅ 9. نجاح؟
      if (res.ok) {
        providerSuccess = true;
        finalResult.status = 'ok';
        finalResult.provider = provider;
        finalResult.text = String(res.text || '');
        finalResult.usage = res.usage || null;
        finalResult.model = res.model || '';
        finalResult.latencyMs = new Date().getTime() - overallStart;
        
        Logger.log('✅ [aiSmartCall_] نجح عبر ' + providerName + 
                   ' في ' + finalResult.latencyMs + 'ms ' +
                   '(محاولة ' + attempt + '/' + maxAttempts + ')');
        
        // ✅ حدّث Document Properties بآخر نجاح
        try {
          PropertiesService.getDocumentProperties()
            .setProperty('AI_LAST_SUCCESS_' + provider, new Date().toISOString());
        } catch (e) {}
        
        return finalResult;
      }
      
      // ✅ 10. فشل — تحديد نوع الخطأ
      lastError = res.error || 'فشل غير معروف';
      lastCode = res.code || 'UNKNOWN';
      lastProvider = provider;
      
      // ✅ تسجيل آخر فشل في Document Properties
      try {
        var docProps = PropertiesService.getDocumentProperties();
        docProps.setProperty('AI_LAST_FAILURE_' + provider, new Date().toISOString());
        docProps.setProperty('AI_LAST_ERROR_' + provider, lastCode + ': ' + lastError.substring(0, 200));
      } catch (e) {}
      
      // ✅ 11. تصنيف الخطأ — هل نُعيد المحاولة أم ننتقل؟
      var classification = aiClassifyError_(lastCode, lastError);
      
      Logger.log('   ⚠️ [' + providerName + '] ' + lastCode + ' — ' + classification.action);
      
      if (classification.action === 'skip_provider') {
        // ⏭️ انتقال فوري للمزود التالي
        skipProvider = true;
        break;
      }
      
      if (classification.action === 'abort_chain') {
        // 🛑 إيقاف السلسلة كاملة (خطأ منطقي لا فائدة من تكراره)
        Logger.log('🛑 [aiSmartCall_] إيقاف السلسلة — ' + classification.reason);
        finalResult.latencyMs = new Date().getTime() - overallStart;
        finalResult.error = lastError;
        finalResult.code = lastCode;
        finalResult.provider = provider;
        return finalResult;
      }
      
      // ✅ action === 'retry' — انتظار ثم إعادة المحاولة
      if (attempt < maxAttempts) {
        var delayMs = AI_CONFIG.RETRY_DELAYS_MS[Math.min(attempt - 1, AI_CONFIG.RETRY_DELAYS_MS.length - 1)];
        // Jitter ±20% لتجنب collision
        delayMs = Math.round(delayMs * (0.8 + Math.random() * 0.4));
        Logger.log('   ⏳ انتظار ' + delayMs + 'ms قبل المحاولة التالية...');
        Utilities.sleep(delayMs);
      }
    }
    
    // ✅ 12. انتهت محاولات هذا المزود — انتقل للتالي
    if (!providerSuccess && !skipProvider) {
      Logger.log('   ❌ [' + providerName + '] فشل بعد ' + maxAttempts + ' محاولات');
    }
    
    if (pIdx < providers.length - 1) {
      Logger.log('   🔄 الانتقال إلى: ' + nextProvider);
      // ✅ تأخير قصير بين المزودين (ليس دائماً — فقط عند فشل فعلي)
      Utilities.sleep(200);
    }
  }
  
  // ✅ 13. كل المزودين فشلوا
  finalResult.latencyMs = new Date().getTime() - overallStart;
  finalResult.provider = lastProvider;
  finalResult.error = aiFormatMessage_(AI_I18N_AR.all_failed, {});
  finalResult.code = lastCode || 'ALL_PROVIDERS_FAILED';
  finalResult.lastError = lastError;
  
  Logger.log('❌ [aiSmartCall_] جميع المزودين فشلوا (' + finalResult.attempts.length + ' محاولة)');
  
  return finalResult;
}


// ═══════════════════════════════════════════════════════════════════
// 13. تصنيف الأخطاء — أيها يُعيد المحاولة وأيها ينتقل
// ═══════════════════════════════════════════════════════════════════
/**
 * 🎯 aiClassifyError_ — تحويل كود الخطأ إلى إجراء
 *
 * الإجراءات الممكنة:
 *   - 'retry'         : أعد المحاولة بعد انتظار (503, timeout, network)
 *   - 'skip_provider' : انتقل للمزود التالي فوراً (429, 401, empty)
 *   - 'abort_chain'   : أوقف السلسلة كاملة (400 — طلب خاطئ، لن ينجح مع أي مزود)
 *
 * @param {string} code
 * @param {string} errorMsg
 * @returns {Object} - { action, reason }
 */
function aiClassifyError_(code, errorMsg) {
  code = String(code || '').toUpperCase();
  errorMsg = String(errorMsg || '').toLowerCase();
  
  // ✅ 1. أخطاء قاتلة — لا فائدة من إعادة المحاولة
  if (code === 'NO_PAYLOAD' || code === 'EMPTY_PROMPT') {
    return { action: 'abort_chain', reason: 'طلب غير صالح — لن ينجح مع أي مزود' };
  }
  if (code === 'HTTP_400') {
    return { action: 'abort_chain', reason: 'طلب خاطئ (400) — نفس الطلب سيفشل مع مزود آخر' };
  }
  
  // ✅ 2. أخطاء تنتقل فوراً للمزود التالي (بدون retry)
  if (code === 'RATE_LIMIT' || code === 'HTTP_429') {
    return { action: 'skip_provider', reason: 'تجاوز حد — انتقال فوري' };
  }
  if (code === 'AUTH_ERROR' || code === 'HTTP_401' || code === 'HTTP_403') {
    return { action: 'skip_provider', reason: 'مفتاح غير صالح — انتقال فوري' };
  }
  if (code === 'NO_API_KEY') {
    return { action: 'skip_provider', reason: 'لا يوجد مفتاح — انتقال فوري' };
  }
  if (code === 'NO_CREDIT') {
    return { action: 'skip_provider', reason: 'لا يوجد رصيد — انتقال فوري' };
  }
  if (code === 'EMPTY_RESPONSE' || code === 'NO_CHOICE' || code === 'INVALID_JSON') {
    return { action: 'skip_provider', reason: 'رد فارغ أو غير صالح — انتقال فوري' };
  }
  if (code === 'NO_VISION_SUPPORT' || code === 'UNSUPPORTED_PDF') {
    return { action: 'skip_provider', reason: 'المزود لا يدعم هذا النوع — انتقال فوري' };
  }
  
  // ✅ 3. أخطاء قابلة لإعادة المحاولة (Exponential Backoff)
  if (code === 'HTTP_503' || code === 'HTTP_500' || code === 'HTTP_502' || code === 'HTTP_504') {
    return { action: 'retry', reason: 'خطأ خادم مؤقت — إعادة المحاولة' };
  }
  if (code === 'RATE_LIMIT_RETRY') {
    return { action: 'retry', reason: 'حد قصير المدى — إعادة المحاولة' };
  }
  if (code === 'TIMEOUT' || code === 'NETWORK' || code === 'EXCEPTION') {
    return { action: 'retry', reason: 'خطأ شبكة — إعادة المحاولة' };
  }
  
  // ✅ 4. فحص نص الخطأ كاحتياط
  if (errorMsg.indexOf('503') >= 0 || 
      errorMsg.indexOf('high demand') >= 0 ||
      errorMsg.indexOf('overload') >= 0 ||
      errorMsg.indexOf('unavailable') >= 0 ||
      errorMsg.indexOf('timeout') >= 0) {
    return { action: 'retry', reason: 'رسالة تشير لخطأ مؤقت — إعادة المحاولة' };
  }
  if (errorMsg.indexOf('429') >= 0 || errorMsg.indexOf('rate limit') >= 0) {
    return { action: 'skip_provider', reason: 'rate limit في الرسالة — انتقال فوري' };
  }
  
  // ✅ 5. افتراضي: إعادة المحاولة مرة واحدة (للأخطاء غير المعروفة)
  return { action: 'retry', reason: 'خطأ غير معروف — إعادة المحاولة بحذر' };
}


// ═══════════════════════════════════════════════════════════════════
// 14. AI_Health_Log — سجل صحة المزودين
// ═══════════════════════════════════════════════════════════════════
/**
 * 📊 aiLogHealth_ — تسجيل محاولة واحدة في AI_Health_Log
 *
 * الأعمدة:
 *   A: Timestamp | B: Provider | C: Status | D: LatencyMs | E: ErrorCode | F: ErrorMsg | G: Attempt
 *
 * @param {string} provider
 * @param {string} status - 'success' | 'failed'
 * @param {number} latencyMs
 * @param {string} errorCode
 * @param {string} errorMsg
 */
function aiLogHealth_(provider, status, latencyMs, errorCode, errorMsg) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return;
    
    var sheet = ss.getSheetByName(AI_CONFIG.HEALTH_LOG_SHEET);
    
    // ✅ إنشاء الورقة تلقائياً عند أول استخدام
    if (!sheet) {
      sheet = ss.insertSheet(AI_CONFIG.HEALTH_LOG_SHEET);
      sheet.appendRow([
        'Timestamp', 'Provider', 'Status', 'LatencyMs', 'ErrorCode', 'ErrorMsg', 'Attempt'
      ]);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, 7)
        .setFontWeight('bold')
        .setBackground('#0A6E8A')
        .setFontColor('#FFFFFF')
        .setHorizontalAlignment('center');
      sheet.setColumnWidth(1, 160);
      sheet.setColumnWidth(2, 100);
      sheet.setColumnWidth(3, 80);
      sheet.setColumnWidth(4, 90);
      sheet.setColumnWidth(5, 120);
      sheet.setColumnWidth(6, 300);
      sheet.setColumnWidth(7, 70);
      Logger.log('✅ [aiLogHealth_] أنشأ ورقة ' + AI_CONFIG.HEALTH_LOG_SHEET);
    }
    
    // ✅ الحد الأقصى للصفوف — احذف الأقدم عند التجاوز
    var lastRow = sheet.getLastRow();
    if (lastRow >= AI_CONFIG.HEALTH_LOG_MAX_ROWS) {
      // احذف 1000 صف من الأعلى (بعد العناوين)
      sheet.deleteRows(2, 1000);
      Logger.log('🧹 [aiLogHealth_] حذف 1000 صف قديم (تجاوز الحد)');
    }
    
    // ✅ إضافة الصف
    sheet.appendRow([
      new Date(),
      String(provider || '').toLowerCase(),
      String(status || ''),
      Number(latencyMs) || 0,
      String(errorCode || ''),
      String(errorMsg || '').substring(0, 500),
      Number(sheet.getLastRow() - 1) || 0
    ]);
    
  } catch (e) {
    Logger.log('⚠️ [aiLogHealth_] ' + e.message);
  }
}


// ═══════════════════════════════════════════════════════════════════
// 15. اختبارات شاملة للمُوجِّه
// ═══════════════════════════════════════════════════════════════════
/**
 * 🧪 aiTestSmartCall — اختبار كامل للمُوجِّه
 * يرسل طلباً حقيقياً ويرى كيف يتصرف
 */
function aiTestSmartCall() {
  Logger.log('═══════════════════════════════════════════');
  Logger.log('🧪 اختبار aiSmartCall_ — المُوجِّه الرئيسي');
  Logger.log('═══════════════════════════════════════════');
  Logger.log('');
  
  var testPayload = {
    prompt: 'قل "مرحباً" فقط بالعربية. أعد JSON: {"message":"مرحباً"}',
    jsonMode: true,
    temperature: 0.2,
    maxTokens: 100
  };
  
  Logger.log('📤 الطلب:');
  Logger.log('   ├─ prompt: ' + testPayload.prompt.substring(0, 60) + '...');
  Logger.log('   ├─ jsonMode: ' + testPayload.jsonMode);
  Logger.log('   └─ temperature: ' + testPayload.temperature);
  Logger.log('');
  
  var t0 = new Date().getTime();
  var result = aiSmartCall_(testPayload);
  var elapsed = new Date().getTime() - t0;
  Logger.log('');
  
  Logger.log('📥 النتيجة:');
  Logger.log('   ├─ status: ' + result.status);
  Logger.log('   ├─ provider: ' + (result.provider || '—'));
  Logger.log('   ├─ latencyMs: ' + result.latencyMs + ' (خارجي: ' + elapsed + ')');
  Logger.log('   ├─ model: ' + (result.model || '—'));
  Logger.log('   └─ text: "' + String(result.text || '').substring(0, 150) + '"');
  Logger.log('');
  
  Logger.log('📊 سجل المحاولات (' + result.attempts.length + '):');
  result.attempts.forEach(function(a, i) {
    var icon = a.status === 'success' ? '✅' : '❌';
    Logger.log('   ' + (i + 1) + '. ' + icon + ' ' + a.provider + 
               ' (محاولة ' + a.attempt + ') — ' + 
               (a.latency || 0) + 'ms' +
               (a.code ? ' [' + a.code + ']' : ''));
  });
  Logger.log('');
  
  if (result.status === 'ok') {
    Logger.log('🎉 نجح المُوجِّه — السلسلة الاحتياطية تعمل!');
  } else {
    Logger.log('❌ فشل المُوجِّه: ' + result.error);
    Logger.log('   الكود: ' + result.code);
  }
  Logger.log('═══════════════════════════════════════════');
  
  // ✅ عرض آخر إدخالات Health Log
  aiShowRecentHealthLog_(5);
  
  return result;
}


/**
 * 📊 عرض آخر N إدخال من AI_Health_Log
 */
function aiShowRecentHealthLog_(limit) {
  limit = limit || 10;
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(AI_CONFIG.HEALTH_LOG_SHEET);
    if (!sheet) {
      Logger.log('ℹ️ لا يوجد سجل بعد');
      return;
    }
    
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      Logger.log('ℹ️ السجل فارغ');
      return;
    }
    
    var startRow = Math.max(2, lastRow - limit + 1);
    var numRows = lastRow - startRow + 1;
    var data = sheet.getRange(startRow, 1, numRows, 7).getValues();
    
    Logger.log('═══════════════════════════════════════════');
    Logger.log('📊 آخر ' + data.length + ' محاولة من ' + AI_CONFIG.HEALTH_LOG_SHEET);
    Logger.log('═══════════════════════════════════════════');
    
    data.forEach(function(row) {
      var ts = row[0] instanceof Date 
        ? Utilities.formatDate(row[0], Session.getScriptTimeZone(), 'HH:mm:ss') 
        : String(row[0] || '');
      var icon = row[2] === 'success' ? '✅' : '❌';
      var line = icon + ' ' + ts + ' | ' + row[1] + ' | ' + (row[3] || 0) + 'ms';
      if (row[4]) line += ' | ' + row[4];
      if (row[5]) line += ' — ' + String(row[5]).substring(0, 60);
      Logger.log(line);
    });
    
    Logger.log('═══════════════════════════════════════════');
  } catch (e) {
    Logger.log('⚠️ [aiShowRecentHealthLog_] ' + e.message);
  }
}


// ═══════════════════════════════════════════════════════════════════
// 16. حذف مفتاح مزود — aiRemoveKey()
// ═══════════════════════════════════════════════════════════════════
/**
 * 🗑️ aiRemoveKey — حذف مفتاح مزود من PropertiesService
 *
 * @param {string} provider - 'gemini' | 'groq' | 'openrouter' | 'deepseek'
 * @returns {Object} - { status, message }
 */
function aiRemoveKey(provider) {
  provider = String(provider || '').toLowerCase().trim();
  
  var validProviders = ['gemini', 'groq', 'openrouter', 'deepseek'];
  if (validProviders.indexOf(provider) < 0) {
    return {
      status: 'error',
      message: '❌ مزود غير معروف: ' + provider + ' — القيم المتاحة: ' + validProviders.join(' · ')
    };
  }
  
  var providerNames = {
    gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', deepseek: 'DeepSeek'
  };
  
  try {
    var propKey = AI_CONFIG.KEY_PROPERTIES[provider];
    var props = PropertiesService.getScriptProperties();
    var existing = props.getProperty(propKey);
    
    if (!existing) {
      return {
        status: 'ok',
        message: 'ℹ️ لا يوجد مفتاح لـ ' + providerNames[provider] + ' (محذوف مسبقاً)'
      };
    }
    
    props.deleteProperty(propKey);
    
    // ✅ احذف أيضاً سجلات آخر نجاح/فشل
    try {
      var docProps = PropertiesService.getDocumentProperties();
      docProps.deleteProperty('AI_LAST_SUCCESS_' + provider);
      docProps.deleteProperty('AI_LAST_FAILURE_' + provider);
      docProps.deleteProperty('AI_LAST_ERROR_' + provider);
    } catch(e) {}
    
    Logger.log('🗑️ [aiRemoveKey] حُذف مفتاح ' + providerNames[provider]);
    
    return {
      status: 'ok',
      message: '✅ تم حذف مفتاح ' + providerNames[provider]
    };
  } catch (e) {
    return {
      status: 'error',
      message: '❌ فشل الحذف: ' + (e.message || e)
    };
  }
}


// ═══════════════════════════════════════════════════════════════════
// 17. إحصائيات الصحة — aiGetHealthStats()
// ═══════════════════════════════════════════════════════════════════
/**
 * 📊 aiGetHealthStats — إحصائيات مجمعة من AI_Health_Log
 *
 * @param {number} days - عدد الأيام للرجوع (افتراضي: 7)
 * @returns {Object}
 *   {
 *     window: { from, to, days },
 *     providers: [{
 *       name, success, fail, total, successRate, avgLatency, lastSuccess, lastFailure
 *     }],
 *     totalAttempts: number,
 *     generatedAt: ISO string
 *   }
 */
function aiGetHealthStats(days) {
  days = Number(days) || 7;
  var result = {
    window: {
      from: '',
      to: '',
      days: days
    },
    providers: [],
    totalAttempts: 0,
    generatedAt: new Date().toISOString()
  };
  
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return result;
    
    var sheet = ss.getSheetByName(AI_CONFIG.HEALTH_LOG_SHEET);
    if (!sheet) {
      Logger.log('ℹ️ [aiGetHealthStats] لا يوجد سجل بعد');
      return result;
    }
    
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return result;
    
    // ✅ حدّد نافذة الوقت
    var now = new Date();
    var fromDate = new Date(now.getTime() - (days * 24 * 60 * 60 * 1000));
    result.window.from = fromDate.toISOString();
    result.window.to = now.toISOString();
    
    // ✅ اقرأ كل الصفوف (بحد أقصى 5000 صف لتفادي البطء)
    var maxRows = Math.min(lastRow - 1, 5000);
    var startRow = Math.max(2, lastRow - maxRows + 1);
    var numRows = lastRow - startRow + 1;
    var data = sheet.getRange(startRow, 1, numRows, 7).getValues();
    
    // ✅ تجميع الإحصائيات لكل مزود
    var statsMap = {
      gemini:     { success: 0, fail: 0, totalLatency: 0, latencyCount: 0, lastSuccess: '', lastFailure: '' },
      groq:       { success: 0, fail: 0, totalLatency: 0, latencyCount: 0, lastSuccess: '', lastFailure: '' },
      openrouter: { success: 0, fail: 0, totalLatency: 0, latencyCount: 0, lastSuccess: '', lastFailure: '' },
      deepseek:   { success: 0, fail: 0, totalLatency: 0, latencyCount: 0, lastSuccess: '', lastFailure: '' }
    };
    
    data.forEach(function(row) {
      var ts = row[0];
      var provider = String(row[1] || '').toLowerCase().trim();
      var status = String(row[2] || '').toLowerCase().trim();
      var latency = Number(row[3]) || 0;
      
      // ✅ تصفية حسب نافذة الوقت
      if (!(ts instanceof Date)) {
        try { ts = new Date(ts); } catch(e) { return; }
      }
      if (!ts || isNaN(ts.getTime())) return;
      if (ts < fromDate) return;
      
      if (!statsMap[provider]) return;
      var s = statsMap[provider];
      
      if (status === 'success') {
        s.success++;
        if (!s.lastSuccess || ts.toISOString() > s.lastSuccess) {
          s.lastSuccess = ts.toISOString();
        }
      } else {
        s.fail++;
        if (!s.lastFailure || ts.toISOString() > s.lastFailure) {
          s.lastFailure = ts.toISOString();
        }
      }
      
      if (latency > 0) {
        s.totalLatency += latency;
        s.latencyCount++;
      }
    });
    
    // ✅ تحويل إلى مصفوفة نهائية
    var providerNames = {
      gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', deepseek: 'DeepSeek'
    };
    
    ['gemini', 'groq', 'openrouter', 'deepseek'].forEach(function(p) {
      var s = statsMap[p];
      var total = s.success + s.fail;
      result.providers.push({
        name: providerNames[p],
        provider: p,
        success: s.success,
        fail: s.fail,
        total: total,
        successRate: total > 0 ? Math.round((s.success / total) * 100) : 0,
        avgLatency: s.latencyCount > 0 ? Math.round(s.totalLatency / s.latencyCount) : 0,
        lastSuccess: s.lastSuccess,
        lastFailure: s.lastFailure
      });
      result.totalAttempts += total;
    });
    
    Logger.log('📊 [aiGetHealthStats] إحصائيات آخر ' + days + ' أيام:');
    result.providers.forEach(function(p) {
      if (p.total > 0) {
        Logger.log('   ├─ ' + p.name + ': ✅' + p.success + ' ❌' + p.fail + 
                   ' (' + p.successRate + '%) — متوسط ' + p.avgLatency + 'ms');
      }
    });
    Logger.log('   └─ إجمالي المحاولات: ' + result.totalAttempts);
    
    return result;
    
  } catch (e) {
    Logger.log('❌ [aiGetHealthStats] ' + e.message);
    result.error = e.message;
    return result;
  }
}


// ═══════════════════════════════════════════════════════════════════
// 18. اختبار شامل محسّن — aiTestAllProvidersV2()
// ═══════════════════════════════════════════════════════════════════
/**
 * 🧪 aiTestAllProvidersV2 — اختبار كل مزود عبر aiSmartCall_ مع provider_hint
 *
 * نسخة محسّنة تعرض:
 *   - نتيجة كل مزود بشكل مستقل (provider_hint)
 *   - الإحصائيات النهائية
 *   - حالة المفاتيح من aiCheckKeys
 */
function aiTestAllProvidersV2() {
  Logger.log('═══════════════════════════════════════════');
  Logger.log('🧪 اختبار شامل v2 — كل مزود عبر المُوجِّه');
  Logger.log('═══════════════════════════════════════════');
  Logger.log('');
  
  // ✅ 1. حالة المفاتيح
  var keysStatus = aiCheckKeys(true);
  Logger.log('');
  
  // ✅ 2. اختبار كل مزود على حدة
  var testPayload = {
    prompt: 'قل "مرحباً" فقط بالعربية. أعد JSON: {"message":"مرحباً"}',
    jsonMode: true,
    temperature: 0.2,
    maxTokens: 100
  };
  
  var providers = [
    { id: 'gemini',     label: '🤖 Gemini' },
    { id: 'groq',       label: '⚡ Groq' },
    { id: 'openrouter', label: '🌐 OpenRouter' },
    { id: 'deepseek',   label: '🧠 DeepSeek' }
  ];
  
  var results = { success: [], failed: [], skipped: [] };
  
  providers.forEach(function(p) {
    Logger.log('▶️ اختبار ' + p.label + '...');
    
    // تحقق من المفتاح أولاً
    var keyData = keysStatus.providers.find(function(x) { return x.provider === p.id; });
    if (!keyData || !keyData.has_key) {
      Logger.log('   ⏭️ تخطي — لا يوجد مفتاح');
      results.skipped.push(p.id);
      Logger.log('');
      return;
    }
    
    var t0 = new Date().getTime();
    var res = aiSmartCall_(Object.assign({}, testPayload, {
      provider_hint: p.id
    }));
    var elapsed = new Date().getTime() - t0;
    
    if (res.status === 'ok' && res.provider === p.id) {
      var preview = String(res.text || '').substring(0, 60).replace(/\s+/g, ' ');
      Logger.log('   ✅ نجح (' + res.latencyMs + 'ms) — "' + preview + '"');
      results.success.push(p.id);
    } else if (res.status === 'ok' && res.provider !== p.id) {
      // نجح لكن عبر مزود آخر (fallback)
      Logger.log('   ⚠️ ' + p.label + ' فشل — نجح عبر ' + res.provider + ' بدلاً منه');
      results.failed.push(p.id + ' (fallback→' + res.provider + ')');
    } else {
      var lastAttempt = res.attempts && res.attempts.length ? res.attempts[0] : null;
      Logger.log('   ❌ فشل (' + elapsed + 'ms) — ' + 
                 ((lastAttempt && lastAttempt.code) || res.code || 'UNKNOWN'));
      results.failed.push(p.id);
    }
    Logger.log('');
  });
  
  // ✅ 3. الملخص
  Logger.log('═══════════════════════════════════════════');
  Logger.log('📊 الملخص:');
  Logger.log('   ✅ نجح: ' + results.success.length + ' — ' + (results.success.join(' · ') || '(لا شيء)'));
  Logger.log('   ❌ فشل: ' + results.failed.length + ' — ' + (results.failed.join(' · ') || '(لا شيء)'));
  Logger.log('   ⏭️ تخطي: ' + results.skipped.length + ' — ' + (results.skipped.join(' · ') || '(لا شيء)'));
  Logger.log('═══════════════════════════════════════════');
  
  if (results.success.length >= 2) {
    Logger.log('✅ السلسلة الاحتياطية جاهزة (' + results.success.length + ' مزود يعمل)');
  } else if (results.success.length === 1) {
    Logger.log('⚠️ مزود واحد فقط — يُنصح بمزود إضافي');
  } else {
    Logger.log('❌ لا يوجد مزود يعمل — راجع المفاتيح');
  }
  Logger.log('═══════════════════════════════════════════');
  
  // ✅ 4. آخر محاولات من Health Log
  Logger.log('');
  aiShowRecentHealthLog_(10);
  
  return {
    status: 'ok',
    results: results,
    keysStatus: keysStatus,
    testedAt: new Date().toISOString()
  };
}


// ═══════════════════════════════════════════════════════════════════
// 19. أدوات مساعدة سريعة (للواجهة في الخطوة 7)
// ═══════════════════════════════════════════════════════════════════
/**
 * 🎯 aiGetActiveProvider — مزود سريع للعرض في الواجهة
 * يعيد اسم المزود النشط (آخر من نجح) أو 'gemini' افتراضياً
 *
 * @returns {Object} - { provider, providerAr, isActive, lastSuccess }
 */
function aiGetActiveProvider() {
  try {
    var docProps = PropertiesService.getDocumentProperties();
    var providerNamesAr = {
      gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', deepseek: 'DeepSeek'
    };
    
    // ✅ ابحث عن آخر نجاح من بين المزودين
    var lastSuccessProvider = '';
    var lastSuccessTime = '';
    
    ['gemini', 'groq', 'openrouter', 'deepseek'].forEach(function(p) {
      var ts = docProps.getProperty('AI_LAST_SUCCESS_' + p) || '';
      if (ts && ts > lastSuccessTime) {
        lastSuccessTime = ts;
        lastSuccessProvider = p;
      }
    });
    
    if (!lastSuccessProvider) {
      // لم يُسجّل أي نجاح بعد — أرجع Gemini كافتراضي
      return {
        provider: 'gemini',
        providerAr: 'Gemini',
        isActive: false,
        lastSuccess: '',
        message: '⏳ لم يُجرَّب أي مزود بعد'
      };
    }
    
    return {
      provider: lastSuccessProvider,
      providerAr: providerNamesAr[lastSuccessProvider] || lastSuccessProvider,
      isActive: true,
      lastSuccess: lastSuccessTime,
      message: '✅ آخر مزود ناجح: ' + (providerNamesAr[lastSuccessProvider] || lastSuccessProvider)
    };
  } catch (e) {
    return {
      provider: 'gemini',
      providerAr: 'Gemini',
      isActive: false,
      lastSuccess: '',
      message: '⚠️ تعذر تحديد المزود: ' + e.message
    };
  }
}


/**
 * 📋 aiGetProviderSummary — ملخص مصغر للواجهة
 * @returns {Object} - { total, active, available: [{id, name, hasKey}] }
 */
function aiGetProviderSummary() {
  try {
    var props = PropertiesService.getScriptProperties();
    var providerNamesAr = {
      gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', deepseek: 'DeepSeek'
    };
    
    var available = [];
    var active = 0;
    
    ['gemini', 'groq', 'openrouter', 'deepseek'].forEach(function(p) {
      var key = props.getProperty(AI_CONFIG.KEY_PROPERTIES[p]);
      var hasKey = !!(key && String(key).trim());
      if (hasKey) active++;
      available.push({
        id: p,
        name: providerNamesAr[p],
        hasKey: hasKey
      });
    });
    
    return {
      total: 4,
      active: active,
      available: available
    };
  } catch (e) {
    return { total: 4, active: 0, available: [], error: e.message };
  }
}


/**
 * 🧪 aiTestHealthStats — اختبار سريع لدالة الإحصائيات
 */
function aiTestHealthStats() {
  Logger.log('═══════════════════════════════════════════');
  Logger.log('🧪 اختبار aiGetHealthStats');
  Logger.log('═══════════════════════════════════════════');
  
  Logger.log('📊 إحصائيات آخر 7 أيام:');
  var stats = aiGetHealthStats(7);
  Logger.log('');
  Logger.log('   نافذة الوقت: ' + stats.window.days + ' يوم');
  Logger.log('   إجمالي المحاولات: ' + stats.totalAttempts);
  Logger.log('');
  
  stats.providers.forEach(function(p) {
    if (p.total === 0) {
      Logger.log('   ⏭️ ' + p.name + ': (لا محاولات)');
    } else {
      Logger.log('   ' + (p.successRate >= 80 ? '✅' : (p.successRate >= 50 ? '⚠️' : '❌')) + 
                 ' ' + p.name + ': ' + p.success + ' نجاح / ' + p.fail + ' فشل (' + p.successRate + '%) — متوسط ' + p.avgLatency + 'ms');
    }
  });
  
  Logger.log('');
  Logger.log('───────────────────────────────────────────');
  Logger.log('🎯 المزود النشط حالياً:');
  var active = aiGetActiveProvider();
  Logger.log('   ' + active.message);
  Logger.log('');
  Logger.log('📋 ملخص المزودين:');
  var summary = aiGetProviderSummary();
  Logger.log('   ' + summary.active + ' / ' + summary.total + ' مُفعَّل');
  summary.available.forEach(function(a) {
    Logger.log('   ' + (a.hasKey ? '✅' : '⏳') + ' ' + a.name);
  });
  
  Logger.log('═══════════════════════════════════════════');
  
  return stats;
}


// ═══════════════════════════════════════════════════════════════════
// 20. Wrappers للواجهة HTML — تُستدعى من google.script.run
// ═══════════════════════════════════════════════════════════════════
/**
 * 🌐 aiGetProviderInfoWrapper — معلومات المزود للواجهة
 *
 * ⚠️ Apps Script لا يُصدِّر دوال google.script.run التي تنتهي بـ _
 *     لذلك نضيف wrapper بدون _ في النهاية
 *
 * @returns {Object} { status, provider, providerAr, isActive, message, summary }
 */
function aiGetProviderInfoWrapper() {
  try {
    var active = aiGetActiveProvider();
    var summary = aiGetProviderSummary();
    
    return {
      status: 'ok',
      provider: active.provider,
      providerAr: active.providerAr,
      isActive: active.isActive,
      lastSuccess: active.lastSuccess,
      message: active.message,
      summary: summary
    };
  } catch (e) {
    return {
      status: 'error',
      message: e.message,
      provider: 'gemini',
      providerAr: 'Gemini',
      isActive: false
    };
  }
}


/**
 * 🌐 aiGetLastProviderFromAttempts — يستخرج اسم المزود من مصفوفة attempts
 * (يُستخدم كـ helper من الواجهة)
 *
 * @param {Array} attempts - attempts من نتيجة aiSmartCall_
 * @returns {string} - اسم المزود الناجح أو ''
 */
function aiExtractProviderFromAttempts_(attempts) {
  if (!Array.isArray(attempts) || !attempts.length) return '';
  // ابحث عن أول محاولة ناجحة
  for (var i = 0; i < attempts.length; i++) {
    if (attempts[i].status === 'success') {
      return attempts[i].provider || '';
    }
  }
  return '';
}


// ═══════════════════════════════════════════════════════════════════
// 21. الرسائل العربية الديناميكية للواجهة — aiGetUIMessage
// ═══════════════════════════════════════════════════════════════════
/**
 * 💬 aiGetUIMessage — استرجاع رسالة عربية من AI_I18N_AR مع استبدال placeholders
 *
 * يُستدعى من الواجهة لعرض الرسائل الموحدة
 *
 * @param {string} key - مفتاح الرسالة (connecting, failed_provider, success, ...)
 * @param {Object} vars - المتغيرات (provider, next, ms, ...)
 * @returns {string}
 */
function aiGetUIMessage(key, vars) {
  if (!key || !AI_I18N_AR[key]) {
    return '⚠️ رسالة غير معروفة: ' + String(key || '');
  }
  return aiFormatMessage_(AI_I18N_AR[key], vars || {});
}