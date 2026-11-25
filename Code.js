/**
 * Code.gs — UmrahOps consumer (مصمم للعمل مع مكتبة UmrahOpsCore)
 * يعتمد على المكتبة: UmrahOpsCore (CoreLogic)
 *
 * تأكد أن المكتبة معرفة في المشروع باسم: UmrahOpsCore
 */

const CONFIG = {
  LOGO_FILE_ID: "1-IHBaKNfQLEeCBss6nmnK0Rtqp4HS4-M",
  OWNER_EMAILS: "Jaleeel02@gmail.com,abojamilomra@gmail.com,jaleeel02@hotmail.com,jaleeel022@gmail.com",
  LOGIN_PIN: "1001"
};

function _isOwnerUser_() {
  var email = '';
  try { email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase(); } catch (e) {}
  if (!email) return false;
  return String(CONFIG.OWNER_EMAILS).toLowerCase().split(',').map(function (x) { return x.trim(); }).indexOf(email) !== -1;
}

function _requireOwner_() {
  if (!_isOwnerUser_()) throw new Error('⛔ غير مصرح: هذه الدالة لمالك المشروع فقط');
}

function _requireAdminOrOwner_(token) {
  if (_isOwnerUser_()) return;
  var email = '';
  try {
    var v = Auth_verifyToken(String(token || ''));
    if (v && v.status === 'ok') email = v.email;
  } catch (e) {}
  if (!email) {
    try { email = String(Session.getActiveUser().getEmail() || ''); } catch (e) {}
  }
  var user = email ? Auth_findUserByEmail(email) : null;
  var role = user ? String(user.role || '').trim().toLowerCase() : '';
  if (user && user.status !== 'blocked' && (role === 'admin' || role === 'super_admin')) return;
  throw new Error('⛔ غير مصرح: يلزم تسجيل الدخول بصلاحية مدير');
}
function checkLoginPin(pin) {
  const correctPin = CONFIG.LOGIN_PIN;
  
  if (pin && pin.toString().trim() === correctPin) {
    // نولد توكن فريد (بصمة جلسة)
    const token = Utilities.getUuid(); 
    // تخزين التوكن في الكاش لمدة 60 دقيقة
    CacheService.getUserCache().put(token, 'authenticated', 28400); 
    return { status: "success", token: token };
  } else {
    return { status: "error", message: "رمز الدخول غير صحيح." };
  }
}

// =======================================================
// ✅ دالة doGet النهائية (مع استثناء driver_merge)
// =======================================================
function doGet(e) {
  // صفحة الطباعة: تُخدَّم قبل أي تحقق من الدخول
  if (false) {
    var _pp = e.parameter;
    var _ps = HtmlService.createTemplateFromFile("print_standalone");
    _ps.webAppUrl = ScriptApp.getService().getUrl();
    _ps.cardType = _pp.type || '';
    _ps.cardDate = _pp.date || '';
    _ps.cardTransport = _pp.transport || '';
    _ps.cardUmrah = _pp.umrah || '';
    _ps.cardLang = _pp.lang || 'AR';
    _ps.cardSelector = _pp.selector || '';
    _ps.cardTitle = _pp.title || '🖨️ طباعة البطاقة — SkyTouch';
    return _ps.evaluate()
      .setTitle(_ps.cardTitle)
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag("viewport", "width=device-width, initial-scale=1");
  }
  var params = e && e.parameter ? e.parameter : {};
  var auth = params.auth || "";
  var page = params.page || "";
  var webAppUrl = ScriptApp.getService().getUrl();

  // ✅ استثناء خاص: صفحة driver_merge تعمل بدون أي تحقق
  if (page === "driver_merge") {
    var _g1 = _pageAuthOrLogin_(auth, webAppUrl); if (_g1) return _g1;
    var driverTemplate = HtmlService.createTemplateFromFile("driver_merge");
    driverTemplate.authToken = auth || "guest_bypass";
    driverTemplate.webAppUrl = webAppUrl;
    driverTemplate.userRole = "admin";
    return driverTemplate.evaluate()
      .setTitle("🚀 تعيين السائقين — SkyTouch")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag("viewport", "width=device-width, initial-scale=1");
  }

  // ✅ استثناء خاص: driver_merge_v2
  if (page === "driver_merge_v2") {
    var _g2 = _pageAuthOrLogin_(auth, webAppUrl); if (_g2) return _g2;
    var driverV2Template = HtmlService.createTemplateFromFile("driver_merge_v2");
    driverV2Template.authToken = auth || "guest_bypass";
    driverV2Template.webAppUrl = webAppUrl;
    driverV2Template.userRole = "admin";
    
    try {
      var dv2Email = Session.getActiveUser().getEmail() || '';
      var dv2User = getUserDataByEmail(dv2Email);
      driverV2Template.userName = dv2User.name || 'إدارة التشغيل';
      driverV2Template.userNameEn = dv2User.name_en || 'Operations Admin';
      driverV2Template.userCompany = dv2User.company || 'SkyTouch';
      driverV2Template.userCompanyEn = dv2User.company_en || 'SkyTouch';
    } catch(e) {
      driverV2Template.userName = 'إدارة التشغيل';
      driverV2Template.userNameEn = 'Operations Admin';
      driverV2Template.userCompany = 'SkyTouch';
      driverV2Template.userCompanyEn = 'SkyTouch';
    }
    
    return driverV2Template.evaluate()
      .setTitle("🚀 تعيين السائقين بالذكاء الاصطناعي — SkyTouch")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag("viewport", "width=device-width, initial-scale=1");
  }

  // ✅ صفحة print_standalone (تعمل بدون auth — للطباعة فقط)
  if (page === "print_standalone") {
    var _g3 = _pageAuthOrLogin_(auth, webAppUrl, "print_standalone"); if (_g3) return _g3;
    var psTemplate = HtmlService.createTemplateFromFile("print_standalone");
    psTemplate.webAppUrl = webAppUrl;
    psTemplate.cardType = params.type || '';
    psTemplate.cardDate = params.date || '';
    psTemplate.cardTransport = params.transport || '';
    psTemplate.cardUmrah = params.umrah || '';
    psTemplate.cardLang = params.lang || 'AR';
    psTemplate.cardSelector = params.selector || '';
    psTemplate.cardTitle = params.title || '🖨️ طباعة البطاقة — SkyTouch';
    return psTemplate.evaluate()
      .setTitle(psTemplate.cardTitle)
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag("viewport", "width=device-width, initial-scale=1");
  }

  // ✅ صفحة finance_report (تعمل مباشرة)
  if (page === "finance_report") {
    var finAuth = Auth_verifyToken(auth);
    if (!finAuth || finAuth.status !== 'ok') {
      var finLogin = HtmlService.createTemplateFromFile("login");
      finLogin.webAppUrl = webAppUrl;
      return finLogin.evaluate()
        .setTitle("SkyTouch By AboJamil")
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    }
    var financeTemplate = HtmlService.createTemplateFromFile("finance_report");
    financeTemplate.authToken = auth || "";
    financeTemplate.webAppUrl = webAppUrl;
    return financeTemplate.evaluate()
      .setTitle("📊 التقرير المالي المتكامل — SkyTouch")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag("viewport", "width=device-width, initial-scale=1");
  }

  // ═══════════════════════════════════════════════════════════════════
  // ✅ بوابة الوكلاء (Agent Portal) — مصادقة منفصلة خاصة بالوكلاء
  // ═══════════════════════════════════════════════════════════════════
  if (page === "agent_portal") {
    var agentPortalTemplate = HtmlService.createTemplateFromFile("agent_portal");
    agentPortalTemplate.webAppUrl = webAppUrl;
    return agentPortalTemplate.evaluate()
      .setTitle("SkyTouch — بوابة الوكلاء")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag("viewport", "width=device-width, initial-scale=1");
  }
    // ═══════════════════════════════════════════════════════════════════
  // ✅ مركز القيادة (Command Center) — Web App (token-based)
  // ═══════════════════════════════════════════════════════════════════
  if (page === "command_center") {
    var ccTmpl = HtmlService.createTemplateFromFile("command_center");
    ccTmpl.externalToken = params.t || '';
    ccTmpl.activeUserEmail = '';
    ccTmpl.webAppUrl = webAppUrl;
    return ccTmpl.evaluate()
      .setTitle("SkyTouch — Command Center")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag("viewport", "width=device-width, initial-scale=1");
  }

  // ✅ التحقق من المصادقة لباقي الصفحات
  var authResult = Auth_verifyToken(auth);
  var isAuthorized = authResult.status === 'ok';

  if (!isAuthorized && page !== "login") {
    var loginTemplate = HtmlService.createTemplateFromFile("login");
    loginTemplate.webAppUrl = webAppUrl;
    return loginTemplate.evaluate()
      .setTitle("SkyTouch By AboJamil")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  // ✅ باقي الصفحات (مثل operations_hub_final)
  var templateName = page || "operations_hub_final";
  var mainTemplate = HtmlService.createTemplateFromFile(templateName);
  mainTemplate.authToken = auth;
  mainTemplate.webAppUrl = webAppUrl;
  mainTemplate.userRole = isAuthorized ? authResult.role : "";
  try {
    var userInfo = getUserDataByEmail(mainTemplate.userEmail);
    mainTemplate.userName = userInfo.name || 'إدارة التشغيل';
    mainTemplate.userNameEn = userInfo.name_en || 'Operations Admin';
    mainTemplate.userCompany = userInfo.company || 'SkyTouch';
    mainTemplate.userCompanyEn = userInfo.company_en || 'SkyTouch';
  } catch(e) {
    mainTemplate.userName = 'إدارة التشغيل';
    mainTemplate.userNameEn = 'Operations Admin';
    mainTemplate.userCompany = 'SkyTouch';
    mainTemplate.userCompanyEn = 'SkyTouch';
  }

  return mainTemplate.evaluate()
    .setTitle("SkyTouch Operations")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * ✅ دالة الدخول التي تستدعيها واجهة login.html
 */
function loginServer(data) {
  var res = Auth_authenticateUser(data.email, data.password);
  
  if (res.status === 'ok') {
    var userData = getUserDataByEmail(data.email);
    logLogin(data.email);
    return {
      success: true,
      token: res.token,
      role: res.role,
      userData: userData
    };
  } else {
    return {
      success: false,
      message: res.message,
      code: res.code || 'INVALID'
    };
  }
}

// ✅ دالة مساعدة لجلب بيانات المستخدم
function getUserDataByEmail(email) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
    if (!sheet) return getDefaultUserData();
    
    var values = sheet.getDataRange().getValues();
    if (values.length < 2) return getDefaultUserData();
    
    var headers = values[0];
    var colMap = {};
    headers.forEach(function(h, i) {
      if (h) colMap[h.toString().trim()] = i;
    });
    
    for (var i = 1; i < values.length; i++) {
      var rowEmail = values[i][colMap['Email']];
      if (rowEmail && rowEmail.toString().trim() === email) {
        return {
          email: email,
          name: values[i][colMap['Name']] || 'إدارة التشغيل',
          name_en: values[i][colMap['Name_EN']] || 'Operations Management',
          company: values[i][colMap['Company_Name']] || 'SkyTouch',
          company_en: values[i][colMap['Company_Name_EN']] || 'SkyTouch',
          role: values[i][colMap['Role']] || 'user'
        };
      }
    }
    
    return getDefaultUserData();
  } catch(e) {
    return getDefaultUserData();
  }
}

function getDefaultUserData() {
  return {
    email: '',
    name: 'إدارة التشغيل',
    name_en: 'Operations Management',
    company: 'SkyTouch',
    company_en: 'SkyTouch',
    role: 'user'
  };
}

// 1. اسم ورقة العمل الرئيسية التي تحتوي على بيانات التشغيل (تأكد من مطابقة الاسم في Google Sheet)
const MAIN_SHEET_NAME = "Main_Operations"; 

// 2. أسماء الأعمدة المفتاحية المستخدمة في البحث للعثور على الصف.
// يجب أن تتطابق مع الحقول التي ترسلها واجهة تعيين السائقين (Operation_Number, Date).
const SEARCH_KEY_HEADERS = ['Operation_Number', 'Date']; 

// 3. دالة جلب الورقة التي تعتمد عليها وظائف الحفظ
function getTargetSheet() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MAIN_SHEET_NAME);
  if (!sheet) throw new Error("ورقة العمل الرئيسية غير موجودة: " + MAIN_SHEET_NAME);
  return sheet;
}
/**
 * تحويل أي قيمة وقت إلى نص بتنسيق 24 ساعة (HH:mm)
 */
function formatTime24h(val) {
  if (!val) return "";
  try {
    // إذا كانت قيمة تاريخ
    if (val instanceof Date) {
      return Utilities.formatDate(val, Session.getScriptTimeZone(), "HH:mm");
    }
    // إذا كانت نصًا يحتوي على وقت
    const str = (val + "").toString().trim();
    const match = str.match(/(\d{1,2}):(\d{2})/);
    if (match) {
      let h = parseInt(match[1], 10);
      if (h > 23) h = h % 24;
      return `${String(h).padStart(2, '0')}:${match[2]}`;
    }
    return str;
  } catch (e) {
    return (val + "").toString().trim();
  }
}

/**
 * تحويل أي قيمة إلى نص نقي (بدون فواصل، مسافات، أصفار زائدة)
 */
function normalizeValue(val) {
  if (val === null || val === undefined) return "";
  let str = (val + "").toString().trim();
  // إزالة الفواصل، المسافات، والتحويل إلى نص
  str = str.replace(/[,\s]/g, "");
  // إذا كان الرقم يبدأ بأصفار، نبقيها (مهم لرقم المجموعة)
  return str;
}


/* ============================
   onOpen — قوائم الواجهة
   ============================ */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu("Umrah Ops System")
    .addItem("🏠 الرئيسية (Sidebar)", "showHome")
    .addItem("🌍 مركز عمليات العمرة (نهائي)", "showOperationsHubFinal")
    .addItem("📊 لوحة المراقبة الحية", "showLiveDashboard")
    .addItem("➕ إدخال جديد", "openForm")
    .addItem("➕ إدخال تشغيل V6", "openFormV6")
    .addItem("➕ إدخال تشغيل FINAL", "openFormFinal")
    .addItem("🧠 واجهة تعيين السائقين", "showDriverMerge")
    .addItem("🚀 تعيين السائقين بالذكاء الاصطناعي ✨", "showDriverMergeV2")
    .addItem("🌐 بوابة الوكلاء (معاينة داخل الشيت)", "showAgentPortalPreview")
    .addItem("🚀 مركز القيادة (Command Center)", "showCommandCenter")
    .addItem("⏰ إعداد تذكيرات SLA (مرة واحدة)", "cc_setupReminderTrigger")
    .addItem("🛑 إيقاف تذكيرات SLA", "cc_removeReminderTrigger")
    .addItem("💱 اضافة القوائم المنسدلة", "showListsManagerModal")
    .addItem("📊 التقرير المالي المتكامل", "openFinancePopup")
    .addItem('✈️ التحقق من الرحلات (API)', 'fvRunFullValidation')
    .addItem('🧪 اختبار رحلة واحدة', 'fvTestFlightLookup')
    .addSeparator()
    .addItem('📊 إحصائيات الكاش', 'fvShowCacheStats')
    .addItem('🗑️ مسح الكاش', 'fvClearCache')
    .addSeparator()
    .addItem('🤖 اختبار البوت', 'tgTestConnection')
    .addItem('📨 إرسال رسالة اختبار', 'tgSendTestMessage')
    .addItem('🔗 تسجيل Webhook', 'tgSetWebhook')
    .addItem('📊 حالة Telegram', 'tgShowStatus')
    .addItem('📢 إرسال ملخص يومي', 'tgSendDailySummary')
    .addSeparator()
    .addItem("🌍 مركز عمليات العمرة", "showOperationsHub")
    .addItem("📋 تقرير عمليات (مضمون)", "showOperationsSimple")
    .addItem("🌍 تقرير عمليات متقدم", "showOperationsPro")  
    .addItem("📥 استيراد PDF", "openImportDialog")
    .addItem("مركز العمليات الشامل 📊", "showOperationsDialog")
    .addSeparator()
    .addItem("📊 مركز العمليات (Data Hub)", "showReportDataHub")
    .addItem("📊 تقرير متقدم (جديد)", "showAdvancedReport")
    .addItem("📋 تقرير بسيط (مضمون)", "showSimpleReport")
    .addItem("📊 التقارير الذكية", "showReports")
    .addItem("📋 التفويجات اليومية", "showDailyDispatchReport")
    .addItem("📈 تقرير حديث", "showModernReport")
    .addSeparator()
    .addItem("🚗 تعيين السائقين (تشغيل مباشر)", "mergeDriverUpdates")
    .addSeparator()
    .addItem("🔃 تحديث القوائم", "refreshDropdownLinks")
    .addItem("🔐 إزالة الحمايات", "unlockAllProtectedRanges")
    .addToUi();

    // فتح Sidebar تلقائياً قد يسبب مشاكل صلاحيات في بعض الحسابات
    // لذلك نتحقق من وجود الملف ولا نظهر أي خطأ للمستخدم
   try {
     const fileTest = HtmlService.createTemplateFromFile('home');
     // لا نستدعي showHome مباشرة حتى لا يظهر خطأ صلاحيات
  // يمكنك تشغيلها يدوياً من القائمة
  } catch (err) {
    Logger.log("home.html missing or cannot be loaded: " + err);
  }

}

/* ============================
   UI: show / open functions
   ============================ */
function showHome() {
  try {
    const t = HtmlService.createTemplateFromFile('home');
    const html = t.evaluate().setTitle('SkyTouch - الرئيسية').setWidth(320);
    SpreadsheetApp.getUi().showSidebar(html);
  } catch (err) {
    // إذا الملف غير موجود نعرض رسالة للمستخدم مع الحفاظ على بقية الوظائف
    SpreadsheetApp.getUi().alert("ملف home.html غير موجود أو حدث خطأ عند عرضه: " + err);
    Logger.log("showHome error: " + err);
  }
}

function openForm() {
  try {
    const t = HtmlService.createTemplateFromFile('form');
    // ✅ تمرير authToken لمنع الخطأ
    t.authToken = "menu_session";
    t.webAppUrl = ScriptApp.getService().getUrl();
    const html = t.evaluate().setWidth(1200).setHeight(750);
    SpreadsheetApp.getUi().showModalDialog(html, "إدخال تشغيل جديد");
  } catch (err) {
    SpreadsheetApp.getUi().alert("ملف form.html غير موجود أو حدث خطأ عند عرضه: " + err);
    Logger.log("openForm error: " + err);
  }
}

function openFormV2() {
  var template = HtmlService.createTemplateFromFile('form_v2');

  template.authToken = Auth_issueSheetSession_();

  var html = template
    .evaluate()
    .setTitle('إدخال تشغيل V2')
    .setWidth(1250)
    .setHeight(850);

  SpreadsheetApp.getUi().showModalDialog(html, 'إدخال تشغيل V2');
}
function openFormV5() {
  var html = HtmlService
    .createHtmlOutputFromFile('form_v5')
    .setWidth(1400)
    .setHeight(950);

  SpreadsheetApp.getUi()
    .showModalDialog(html, 'SkyTouch Operations V5');
}
function openFormV6() {
  var html = HtmlService.createHtmlOutputFromFile('form_v6')
    .setWidth(1320)
    .setHeight(900);
  SpreadsheetApp.getUi().showModalDialog(html, 'مركز إدخال التشغيل V6');
}
function openFormFinal() {
  var html = HtmlService
    .createHtmlOutputFromFile('form_final')
    .setWidth(1400)
    .setHeight(950);

  SpreadsheetApp.getUi()
    .showModalDialog(html, 'SkyTouch Operations');
}

function authorizeFormV2() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  if (!ss) {
    throw new Error('لم يتم العثور على ملف Google Sheets مرتبط بالمشروع.');
  }

  var sheet = ss.getSheetByName('Main_Operations');

  if (!sheet) {
    throw new Error('ورقة Main_Operations غير موجودة.');
  }

  var lastColumn = sheet.getLastColumn();
  var headers = sheet
    .getRange(1, 1, 1, Math.max(lastColumn, 1))
    .getValues();

  Logger.log('تم منح الصلاحيات بنجاح. عدد الأعمدة: ' + headers[0].length);

  return 'تم التفويض بنجاح';
}

// =======================================================
// ✅ دالة فتح مركز العمليات من القائمة (مصححة)
// =======================================================
function showOperationsHubFinal() {
  const template = HtmlService.createTemplateFromFile('operations_hub_final');
  
  // ✅ تمرير قيم افتراضية (هذا ما يمنع اختفاء النتائج عند الفتح من القائمة)
  template.authToken = "menu_session"; 
  template.sessionToken = "menu_session";
  // ✅ جلب الرابط الصحيح ديناميكياً (سواء dev أو exec)
  template.webAppUrl = ScriptApp.getService().getUrl(); 

  const html = template.evaluate().setWidth(1500).setHeight(850);
  SpreadsheetApp.getUi().showModalDialog(html, '🌍 مركز عمليات العمرة — SkyTouch');
}
function showLiveDashboard() {
  const html = HtmlService.createHtmlOutputFromFile('dashboard')
    .setWidth(1200)
    .setHeight(800);
  SpreadsheetApp.getUi().showModalDialog(html, 'لوحة المراقبة الحية — SkyTouch');
}
function showOperationsPro() {
  const html = HtmlService.createTemplateFromFile('operations_pro')
    .evaluate()
    .setWidth(1400)
    .setHeight(850);
  SpreadsheetApp.getUi().showModalDialog(html, '🌍  تقرير عمليات متقدم');
}

function openImportDialog() {
  try {
    const t = HtmlService.createTemplateFromFile('import');
    const html = t.evaluate().setWidth(900).setHeight(600);
    SpreadsheetApp.getUi().showModalDialog(html, '📥 استيراد Voucher (PDF)');
  } catch (err) {
    SpreadsheetApp.getUi().alert("ملف import.html غير موجود أو حدث خطأ عند عرضه: " + err);
    Logger.log("openImportDialog error: " + err);
  }
}

function showReports() {
  try {
    const t = HtmlService.createTemplateFromFile('reports');
    const html = t.evaluate().setWidth(1200).setHeight(800);
    SpreadsheetApp.getUi().showModalDialog(html, '📊 التقارير الذكية');
  } catch (err) {
    SpreadsheetApp.getUi().alert("ملف reports.html غير موجود أو حدث خطأ عند عرضه: " + err);
    Logger.log("showReports error: " + err);
  }
}

function showDailyDispatchReport() {
  try {
    const t = HtmlService.createTemplateFromFile('report_daily_dispatch');
    const html = t.evaluate().setWidth(1200).setHeight(800);
    SpreadsheetApp.getUi().showModalDialog(html, '📋 تقرير التفويجات اليومية');
  } catch (err) {
    SpreadsheetApp.getUi().alert("ملف report_daily_dispatch.html غير موجود أو حدث خطأ عند عرضه: " + err);
    Logger.log("showDailyDispatchReport error: " + err);
  }
}

function showOperationsSimple() {
  const html = HtmlService.createTemplateFromFile('operations_simple')
    .evaluate()
    .setWidth(1400)
    .setHeight(800);
  SpreadsheetApp.getUi().showModalDialog(html, '📋 تقرير العمليات');
}

function showOperationsDialog() {
  const html = HtmlService.createHtmlOutputFromFile('operations')
    .setWidth(1200)
    .setHeight(760);

  SpreadsheetApp.getUi().showModalDialog(html, 'مركز العمليات المتقدّم');
}



function showModernReport() {
  try {
    // اسم الملف حسب ما أرسلت: modern_report.html
    const t = HtmlService.createTemplateFromFile('modern_report');
    const html = t.evaluate().setWidth(1200).setHeight(800);
    SpreadsheetApp.getUi().showModalDialog(html, '📈 تقرير عمليات حديث');
  } catch (err) {
    SpreadsheetApp.getUi().alert("ملف modern_report.html غير موجود أو حدث خطأ عند عرضه: " + err);
    Logger.log("showModernReport error: " + err);
  }
}
/**
 * دالة واجهة مستخدم جديدة لفتح مدير القوائم في نافذة منبثقة
 */
function showListsManagerModal() {
  const html = HtmlService.createHtmlOutputFromFile('lists_manager')
      .setWidth(800) // عرض مناسب
      .setHeight(600) // ارتفاع مناسب
      .setSandboxMode(HtmlService.SandboxMode.IFRAME);

  SpreadsheetApp.getUi() 
      .showModalDialog(html, '💎مدير القوائم الشامل');
}
/* ============================
   Logging helper
   ============================ */
function logAction(obj){
  try {
    const ss = SpreadsheetApp.getActive();
    const log = ss.getSheetByName('System_Log');
    if (!log) return;
    const row = [ new Date(), (obj.user || Session.getActiveUser().getEmail() || 'unknown'),
                  (obj.action || JSON.stringify(obj)), (obj.sheet || ''), (obj.row || ''),
                  JSON.stringify(obj.before || {}), JSON.stringify(obj.after || {}) ];
    log.appendRow(row);
  } catch(e) {
    Logger.log('logAction error: ' + e.toString());
  }
}

/* ---------------------------
   1) جلب القوائم من ورقة 'Lists'
   ترجع كائن يحتوي المفاتيح: Transport_Companies, Agents, Movement_Types, Locations, Settings ...
   --------------------------- */
// =========================================================
// ✅ 1. دالة جلب القوائم المنسدلة للواجهة
// =========================================================
function getListsDataServer() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Lists');
    if (!sheet) return {};

    const lastCol = sheet.getLastColumn();
    const lastRow = sheet.getLastRow();
    
    const data = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    const headers = data[0];
    const lists = {};

    headers.forEach((header, colIndex) => {
      if (header) {
        const colValues = data.slice(1).map(row => row[colIndex]).filter(v => v !== "" && v !== null);
        lists[header] = colValues.map(String);
      }
    });

    // ✅ دعم أسماء الأعمدة المختلفة (هذا الجزء كان يعمل)
    var typeColumn = lists['Vehicle_Type'] || lists['Vehicle_Types'] || lists['VehicleType'] || null;
    var capacityColumn = lists['Vehicle_Capacity'] || lists['Capacity'] || lists['Seats'] || null;
    
    if (typeColumn && capacityColumn) {
      var typesObj = {};
      for (var i = 0; i < typeColumn.length && i < capacityColumn.length; i++) {
        var typeName = typeColumn[i].toString().trim();
        var capacity = capacityColumn[i].toString().trim();
        if (typeName && capacity) {
          typesObj[typeName] = capacity;
        }
      }
      
      lists['Vehicle_Types'] = typesObj;
      lists['Buses_Needed'] = typesObj;
      
      Logger.log('✅ تم تحويل أنواع المركبات إلى كائن: ' + Object.keys(typesObj).length + ' نوع');
    }

    // ✅ إضافة دعم Vehicle_Default_Price (بنفس طريقة Vehicle_Capacity)
    var priceColumn = lists['Vehicle_Default_Price'] || lists['Vehicle_Price'] || lists['Price'] || null;
    
    if (typeColumn && priceColumn) {
      var pricesObj = {};
      for (var i = 0; i < typeColumn.length && i < priceColumn.length; i++) {
        var typeName = typeColumn[i].toString().trim();
        var price = parseFloat(priceColumn[i]) || 0;
        if (typeName && price > 0) {
          pricesObj[typeName] = price;
        }
      }
      
      lists['Vehicle_Prices'] = pricesObj;
      Logger.log('✅ تم تحويل Vehicle_Prices إلى كائن: ' + Object.keys(pricesObj).length + ' سعر');
    }

    return lists;
  } catch (e) {
    Logger.log("getListsDataServer Error: " + e.toString());
    return {};
  }
}
/**
 * جلب ترجمة شركة نقل محددة من ورقة Lists
 * @param {string} companyName - اسم الشركة بالعربية
 * @param {string} lang - اللغة المطلوبة (EN, BN, UR)
 * @returns {string} - الاسم المترجم أو النص الأصلي إذا لم يوجد
 */
function translateTransportCompany(companyName, lang) {
    try {
        if (!companyName) return '';
        if (lang === 'AR' || lang === 'UR') return companyName;
        
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Lists');
        if (!sheet) return companyName;
        
        var data = sheet.getDataRange().getValues();
        if (data.length < 2) return companyName;
        
        var headers = data[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        var arCol = colMap['Transport_Companies'];
        var enCol = colMap['Transport_Companies_EN'];
        
        // ✅ إذا لم يوجد عمود الترجمة، نرجع النص الأصلي
        if (arCol === undefined || enCol === undefined) return companyName;
        
        for (var i = 1; i < data.length; i++) {
            var row = data[i];
            var arName = row[arCol] ? row[arCol].toString().trim() : '';
            if (arName === companyName.toString().trim()) {
                var translated = row[enCol] ? row[enCol].toString().trim() : '';
                if (translated) return translated;
                return companyName;
            }
        }
        return companyName;
    } catch(e) {
        Logger.log('❌ translateTransportCompany error: ' + e.toString());
        return companyName;
    }
}
/**
 * جلب ترجمة نوع حركة محدد من ورقة Lists
 * @param {string} movementType - نوع الحركة بالعربية
 * @param {string} lang - اللغة المطلوبة (EN, BN, UR)
 * @returns {string} - الاسم المترجم أو النص الأصلي إذا لم يوجد
 */
function translateMovementType(movementType, lang) {
    try {
        if (!movementType) return '';
        if (lang === 'AR' || lang === 'UR') return movementType;
        
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Lists');
        if (!sheet) return movementType;
        
        var data = sheet.getDataRange().getValues();
        if (data.length < 2) return movementType;
        
        var headers = data[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        var arCol = colMap['Movement_Types'];
        var enCol = colMap['Movement_Types_EN'];
        
        // ✅ إذا لم يوجد عمود الترجمة، نرجع النص الأصلي
        if (arCol === undefined || enCol === undefined) return movementType;
        
        for (var i = 1; i < data.length; i++) {
            var row = data[i];
            var arName = row[arCol] ? row[arCol].toString().trim() : '';
            if (arName === movementType.toString().trim()) {
                var translated = row[enCol] ? row[enCol].toString().trim() : '';
                if (translated) return translated;
                return movementType;
            }
        }
        return movementType;
    } catch(e) {
        Logger.log('❌ translateMovementType error: ' + e.toString());
        return movementType;
    }
}
/**
 * جلب ترجمة موقع محدد من ورقة Lists
 * @param {string} locationName - اسم الموقع بالعربية
 * @param {string} lang - اللغة المطلوبة (EN, BN, UR)
 * @returns {string} - الاسم المترجم أو النص الأصلي إذا لم يوجد
 */
function translateLocation(locationName, lang) {
    try {
        if (!locationName) return '';
        if (lang === 'AR' || lang === 'UR') return locationName;
        
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Lists');
        if (!sheet) return locationName;
        
        var data = sheet.getDataRange().getValues();
        if (data.length < 2) return locationName;
        
        var headers = data[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        var arCol = colMap['Locations'];
        var enCol = colMap['Location_Name_EN'];
        
        if (arCol === undefined || enCol === undefined) return locationName;
        
        for (var i = 1; i < data.length; i++) {
            var row = data[i];
            var arName = row[arCol] ? row[arCol].toString().trim() : '';
            if (arName === locationName.toString().trim()) {
                var translated = row[enCol] ? row[enCol].toString().trim() : '';
                if (translated) return translated;
                return locationName;
            }
        }
        return locationName;
    } catch(e) {
        Logger.log('❌ translateLocation error: ' + e.toString());
        return locationName;
    }
}
/**
 * جلب اسم المستخدم المترجم من ورقة Users
 * @param {string} email - البريد الإلكتروني للمستخدم
 * @param {string} lang - اللغة المطلوبة (AR, EN, BN, UR)
 * @returns {string} - الاسم المترجم
 */
function translateUserName(email, lang) {
    try {
        if (!email) return 'إدارة التشغيل';
        
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Users');
        if (!sheet) return 'إدارة التشغيل';
        
        var data = sheet.getDataRange().getValues();
        if (data.length < 2) return 'إدارة التشغيل';
        
        var headers = data[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        var emailCol = colMap['Email'];
        var nameArCol = colMap['Name'];
        var nameEnCol = colMap['Name_EN'];
        
        if (emailCol === undefined) return 'إدارة التشغيل';
        
        for (var i = 1; i < data.length; i++) {
            var row = data[i];
            var rowEmail = row[emailCol] ? row[emailCol].toString().trim() : '';
            if (rowEmail === email.toString().trim()) {
                if (lang === 'AR' || lang === 'UR') {
                    return nameArCol !== undefined ? row[nameArCol] || 'إدارة التشغيل' : 'إدارة التشغيل';
                }
                if (lang === 'EN' && nameEnCol !== undefined) {
                    return row[nameEnCol] || 'Operations Management';
                }
                if (lang === 'BN' && nameEnCol !== undefined) {
                    // البنغالية تستخدم الاسم الإنجليزي
                    return row[nameEnCol] || 'Operations Management';
                }
                return nameArCol !== undefined ? row[nameArCol] || 'إدارة التشغيل' : 'إدارة التشغيل';
            }
        }
        return 'إدارة التشغيل';
    } catch(e) {
        Logger.log('❌ translateUserName error: ' + e.toString());
        return 'إدارة التشغيل';
    }
}
// ✅ دالة الحفظ مع منع المندوب من التعديل
function saveInlineEdit(payload) {
  try {
    var userRole = payload.userRole || 'user';
    if (userRole === 'mandoub') {
  return { status: 'error', message: 'غير مصرح' };
}

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return { status: 'error', message: 'Main_Operations غير موجودة' };

    var opNumber = String(payload.Operation_Number || '').trim();
    var targetDateStr = String(payload.Date || '').replace(/-/g, '/').trim();
    var movementKey = String(payload.Movement_Key || '').trim();
    var field = payload.Field;
    var newValue = payload.Value;

    if (!opNumber) return { status: 'error', message: 'رقم التشغيل مفقود' };

    var columnMap = {
      'Date': 2,
      'Group_Number': 4,
      'Pax_Count': 5,
      'Flight_Number_Time': 7,
      'From': 9,
      'To': 10,
      'Vehicle_Arrival_Time': 11,
      'Foreign_Agent': 12,
      'Umrah_Company': 13,
      'Transport_Company': 14,
      'Main_Driver': 15,
      'Plate_Number': 16,
      'Amount_SAR': 18,
      'Payment_Status': 19,
      'Notes': 20,
      'Execution_Status': 21,
      'Group_Leader_Mobile': 22
    };
    var targetColIndex = columnMap[field];
    if (!targetColIndex) return { status: 'error', message: 'حقل غير معروف: ' + field };

    var data = sheet.getDataRange().getValues();
    var rowIndex = -1;
    var oldValue = '';

    // 🎯 أولوية 1: استخدام Movement_Key (الأدق)
    if (movementKey) {
      for (var i = 2; i < data.length; i++) {
        var rowMk = String(data[i][0] || '').trim();
        if (rowMk === movementKey) {
          rowIndex = i + 1;
          oldValue = data[i][targetColIndex - 1] || '';
          break;
        }
      }
    }

    // 🎯 أولوية 2: Operation_Number + Date (الطريقة القديمة)
    if (rowIndex === -1) {
      for (var j = data.length - 1; j >= 2; j--) {
        var rowOp = String(data[j][2] || '').trim();
        if (rowOp !== opNumber) continue;
        var rowDate = data[j][1];
        if (rowDate instanceof Date) {
          rowDate = Utilities.formatDate(rowDate, Session.getScriptTimeZone(), 'yyyy/MM/dd');
        } else {
          rowDate = String(rowDate).replace(/-/g, '/').trim();
        }
        if (rowDate === targetDateStr) {
          rowIndex = j + 1;
          oldValue = data[j][targetColIndex - 1] || '';
          break;
        }
      }
    }

    if (rowIndex === -1) {
      return { status: 'error', message: 'لم يتم العثور على الرحلة (op=' + opNumber + ', date=' + targetDateStr + ', mk=' + movementKey + ')' };
    }

    // ✅ معالجة خاصة: Date — يجب حفظها كتاريخ فعلي
    var valueToWrite = newValue;
    if (field === 'Date') {
      var dateMatch = String(newValue).match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
      if (dateMatch) {
        valueToWrite = new Date(parseInt(dateMatch[1]), parseInt(dateMatch[2]) - 1, parseInt(dateMatch[3]));
      }
    } else if (field === 'Pax_Count' || field === 'Amount_SAR') {
      valueToWrite = Number(newValue) || 0;
    } else if (field === 'Vehicle_Arrival_Time') {
      var m = String(newValue).match(/(\d{1,2}):(\d{2})/);
      if (m) {
        var h = parseInt(m[1], 10);
        var mn = parseInt(m[2], 10);
        valueToWrite = new Date(1899, 11, 30, h, mn, 0);
        sheet.getRange(rowIndex, targetColIndex).setNumberFormat('HH:mm');
      }
    }

    sheet.getRange(rowIndex, targetColIndex).setValue(valueToWrite);

    try {
      var userEmail = Session.getActiveUser().getEmail();
      logAudit('UPDATE', opNumber, field, oldValue, newValue, userEmail, movementKey);
      logUpdate(opNumber, field + ': ' + oldValue + ' → ' + newValue + ' (التشغيل: ' + opNumber + ')', userEmail, movementKey);
    } catch(e) {}

    return { status: 'success', message: 'تم الحفظ' };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

/**
 * 🚀 حفظ دفعي — كل الحقول في طلب واحد (أسرع 10x)
 */
/**
 * 🚀 حفظ دفعي — نسخة عالية السرعة (3-5x أسرع)
 * - قراءة واحدة للورقة
 * - كتابة خلايا مباشرة
 * - Audit/Login مرة واحدة
 */
function saveInlineEditBatch(payload) {
  var t0 = Date.now();
  try {
    var userRole = payload.userRole || 'user';
    if (userRole === 'mandoub') {
  return { status: 'error', message: 'غير مصرح' };
}
    var changes = payload.changes || [];
    if (!changes.length) return { status: 'ok', ok: 0, fail: 0, results: [], elapsedMs: 0 };

    var opNumber = String(payload.Operation_Number || '').trim();
    var targetDateStr = String(payload.Date || '').replace(/-/g, '/').trim();
    var movementKey = String(payload.Movement_Key || '').trim();
    if (!opNumber) return { status: 'error', message: 'رقم التشغيل مفقود' };

    var COL_MAP = {
      'Date': 2, 'Group_Number': 4, 'Pax_Count': 5, 'Flight_Number_Time': 7,
      'From': 9, 'To': 10, 'Vehicle_Arrival_Time': 11, 'Foreign_Agent': 12,
      'Umrah_Company': 13, 'Transport_Company': 14, 'Main_Driver': 15,
      'Plate_Number': 16, 'Amount_SAR': 18, 'Payment_Status': 19,
      'Notes': 20, 'Execution_Status': 21, 'Group_Leader_Mobile': 22
    };

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return { status: 'error', message: 'Main_Operations غير موجودة' };

    var lastRow = sheet.getLastRow();
    var data = sheet.getRange(1, 1, lastRow, 22).getValues();

    // إيجاد الصف — Movement_Key أولاً
    var rowIdx0 = -1;
    if (movementKey) {
      for (var i = 2; i < data.length; i++) {
        if (String(data[i][0] || '').trim() === movementKey) { rowIdx0 = i; break; }
      }
    }
    if (rowIdx0 === -1) {
      for (var j = data.length - 1; j >= 2; j--) {
        if (String(data[j][2] || '').trim() !== opNumber) continue;
        var rd = data[j][1];
        if (rd instanceof Date) {
          rd = Utilities.formatDate(rd, Session.getScriptTimeZone(), 'yyyy/MM/dd');
        } else {
          rd = String(rd).replace(/-/g, '/').trim();
        }
        if (rd === targetDateStr) { rowIdx0 = j; break; }
      }
    }
    if (rowIdx0 === -1) {
      return { status: 'error', message: 'لم يتم العثور على الرحلة (op=' + opNumber + ', date=' + targetDateStr + ', mk=' + movementKey + ')' };
    }
    var sheetRow = rowIdx0 + 1;

    var updates = [];
    var results = [];
    for (var k = 0; k < changes.length; k++) {
      var c = changes[k];
      var colIdx = COL_MAP[c.Field];
      if (!colIdx) {
        results.push({ Field: c.Field, status: 'error', message: 'حقل غير معروف' });
        continue;
      }
      var oldVal = data[rowIdx0][colIdx - 1] || '';
      var valueToWrite = c.Value;
      if (c.Field === 'Date') {
        var m = String(c.Value).match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
        if (m) valueToWrite = new Date(parseInt(m[1]), parseInt(m[2]) - 1, parseInt(m[3]));
      } else if (c.Field === 'Pax_Count' || c.Field === 'Amount_SAR') {
        valueToWrite = Number(c.Value) || 0;
      } else if (c.Field === 'Vehicle_Arrival_Time') {
        var tm = String(c.Value).match(/(\d{1,2}):(\d{2})/);
        if (tm) {
          valueToWrite = new Date(1899, 11, 30, parseInt(tm[1]), parseInt(tm[2]), 0);
          sheet.getRange(sheetRow, colIdx).setNumberFormat('HH:mm');
        }
      }
      updates.push({ col: colIdx, value: valueToWrite, oldValue: oldVal, field: c.Field, newText: c.Value });
    }

    var userEmail = Session.getActiveUser().getEmail() || '';
    for (var u = 0; u < updates.length; u++) {
      var up = updates[u];
      try {
        sheet.getRange(sheetRow, up.col).setValue(up.value);
        results.push({ Field: up.field, status: 'success' });
      } catch (e) {
        results.push({ Field: up.field, status: 'error', message: e.toString() });
      }
    }

    try { logAuditBatch_('UPDATE', opNumber, updates, userEmail, movementKey); } catch (e) {}
    try {
      var summary = updates.map(function(x) {
        return x.field + ': ' + String(x.oldValue || '').substring(0, 20) + ' → ' + String(x.newText || '').substring(0, 20);
      }).join(' · ');
      logLoginHistory('UPDATE', opNumber, summary, userEmail, movementKey);
    } catch (e) {}

    var okCount = results.filter(function(r) { return r.status === 'success'; }).length;
    var failCount = results.filter(function(r) { return r.status !== 'success'; }).length;

    return { status: 'ok', ok: okCount, fail: failCount, results: results, elapsedMs: Date.now() - t0 };
  } catch (e) {
    return { status: 'error', message: e.toString(), elapsedMs: Date.now() - t0 };
  }
}

/**
 * 🚀 تسجيل Audit دفعة واحدة (بدل N قراءات)
 */
function logAuditBatch_(action, opNumber, updates, userEmail, movementKey) {
  if (!updates || !updates.length) return;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Audit_Log');
  if (!sheet) return;

  var userName = userEmail;
  try {
    var usersSheet = ss.getSheetByName('Users');
    if (usersSheet && usersSheet.getLastRow() >= 2) {
      var uData = usersSheet.getDataRange().getValues();
      var uH = uData[0], eIdx = -1, nIdx = -1;
      for (var h = 0; h < uH.length; h++) {
        var hv = String(uH[h] || '').trim();
        if (hv === 'Email') eIdx = h;
        if (hv === 'Name') nIdx = h;
      }
      if (eIdx >= 0) {
        var target = userEmail.toLowerCase().trim();
        for (var i = 1; i < uData.length; i++) {
          if (String(uData[i][eIdx] || '').toLowerCase().trim() === target) {
            userName = (nIdx >= 0 ? String(uData[i][nIdx] || '') : '') || userEmail;
            break;
          }
        }
      }
    }
  } catch (e) {}

  var now = new Date();
  var rows = updates.map(function(u) {
    return [now, userEmail, userName, action, opNumber, u.field,
            String(u.oldValue || ''), String(u.newText || ''), '', '', movementKey || ''];
  });

  try {
    var startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rows.length, 11).setValues(rows);
  } catch (e) {
    rows.forEach(function(r) { try { sheet.appendRow(r); } catch(er) {} });
  }
}
/**
 * 🚀 تحديث دفعي لحقل واحد في عدة رحلات (Bulk Update)
 */
function bulkUpdateTrips(payload) {
  try {
    var userRole = payload.userRole || 'user';
    if (userRole === 'mandoub' || userRole === 'viewer') {
      return { status: 'error', message: 'غير مصرح' };
    }
    var trips = payload.trips || [];
    if (!trips.length) return { status: 'error', message: 'لم يتم تحديد رحلات' };
    var field = payload.Field;
    var value = payload.Value;
    if (!field || value === undefined) return { status: 'error', message: 'بيانات ناقصة' };

    var results = [];
    var okCount = 0, failCount = 0;
    for (var i = 0; i < trips.length; i++) {
      var t = trips[i];
      var res = saveInlineEdit({
        Operation_Number: t.Operation_Number,
        Date: t.Date,
        Movement_Key: t.Movement_Key || '',
        Field: field,
        Value: value,
        userRole: userRole
      });
      results.push({
        Movement_Key: t.Movement_Key || '',
        Operation_Number: t.Operation_Number,
        status: res.status,
        message: res.message
      });
      if (res.status === 'success') okCount++; else failCount++;
    }
    return { status: 'ok', ok: okCount, fail: failCount, results: results };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

/**
 * 🚀 تعيين سائق دفعة واحدة لعدة رحلات (Bulk Assign)
 */
function bulkAssignDriver(payload) {
  try {
    var userRole = payload.userRole || 'user';
    if (userRole === 'mandoub' || userRole === 'viewer') {
      return { status: 'error', message: 'غير مصرح' };
    }
    var trips = payload.trips || [];
    if (!trips.length) return { status: 'error', message: 'لم يتم تحديد رحلات' };
    var driverName = String(payload.Driver_Name || '').trim();
    var driverPhone = String(payload.Driver_Phone || '').trim();
    if (!driverName) return { status: 'error', message: 'اسم السائق مفقود' };
    var fullDriver = driverName + (driverPhone ? '\n' + driverPhone : '');

    var results = [];
    var okCount = 0, failCount = 0;
    for (var i = 0; i < trips.length; i++) {
      var t = trips[i];
      var res = saveInlineEdit({
        Operation_Number: t.Operation_Number,
        Date: t.Date,
        Movement_Key: t.Movement_Key || '',
        Field: 'Main_Driver',
        Value: fullDriver,
        userRole: userRole
      });
      results.push({
        Movement_Key: t.Movement_Key || '',
        Operation_Number: t.Operation_Number,
        status: res.status,
        message: res.message
      });
      if (res.status === 'success') okCount++; else failCount++;
    }
    return { status: 'ok', ok: okCount, fail: failCount, results: results };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

/**
 * جلب Movement_Key لرحلة معينة (لضمان دقة التحديث)
 */
function getMovementKeyForTrip(opNumber, dateStr) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return { status: 'error', movementKey: '' };
    var data = sheet.getDataRange().getValues();
    var targetOp = String(opNumber).trim();
    var targetDate = String(dateStr).replace(/-/g, '/').trim();
    for (var i = 2; i < data.length; i++) {
      var rowOp = String(data[i][2] || '').trim();
      if (rowOp !== targetOp) continue;
      var rowDate = data[i][1];
      if (rowDate instanceof Date) {
        rowDate = Utilities.formatDate(rowDate, Session.getScriptTimeZone(), 'yyyy/MM/dd');
      } else {
        rowDate = String(rowDate).replace(/-/g, '/').trim();
      }
      if (rowDate === targetDate) {
        return { status: 'ok', movementKey: String(data[i][0] || '').trim() };
      }
    }
    return { status: 'ok', movementKey: '' };
  } catch (e) {
    return { status: 'error', movementKey: '', message: e.toString() };
  }
}

/**
 * 🔄 ترجمة قيم ديناميكية من ورقة Lists (For card & WhatsApp)
 * @param {Array} items - قائمة القيم العربية
 * @param {string} type - transport / location / movement / umrah / agent
 * @param {string} lang - EN / BN / UR
 * @returns {Object} خريطة {عربي: مترجم}
 */
function translateDynamicValues(items, type, lang) {
  var result = {};
  if (!items || !items.length) return result;
  items.forEach(function(v) { if (v) result[v] = v; });
  if (!lang || lang === 'AR' || lang === 'UR') return result;

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Lists');
    if (!sheet) return result;

    var data = sheet.getDataRange().getValues();
    if (data.length < 2) return result;
    var headers = data[0].map(function(h) { return String(h || '').trim(); });
    var arCol, enCol, bnCol, urCol;

    if (type === 'transport') {
      arCol = headers.indexOf('Transport_Companies');
      enCol = headers.indexOf('Transport_Companies_EN');
      bnCol = headers.indexOf('Transport_Companies_BN');
      urCol = headers.indexOf('Transport_Companies_UR');
    } else if (type === 'location') {
      arCol = headers.indexOf('Locations');
      enCol = headers.indexOf('Location_Name_EN');
      bnCol = headers.indexOf('Location_Name_BN');
      urCol = headers.indexOf('Location_Name_UR');
    } else if (type === 'movement') {
      arCol = headers.indexOf('Movement_Types');
      enCol = headers.indexOf('Movement_Types_EN');
      bnCol = headers.indexOf('Movement_Types_BN');
      urCol = headers.indexOf('Movement_Types_UR');
    } else if (type === 'umrah') {
      arCol = headers.indexOf('Umrah_Companies');
      enCol = headers.indexOf('Umrah_Companies_EN');
      bnCol = headers.indexOf('Umrah_Companies_BN');
      urCol = headers.indexOf('Umrah_Companies_UR');
    } else if (type === 'agent') {
      arCol = headers.indexOf('Agents');
      enCol = headers.indexOf('Agents_EN');
      bnCol = headers.indexOf('Agents_BN');
      urCol = headers.indexOf('Agents_UR');
    } else {
      return result;
    }

    if (arCol < 0) return result;
    var targetCol = lang === 'EN' ? enCol : (lang === 'BN' ? bnCol : urCol);
    if (targetCol < 0) {
      // fallback إلى EN
      targetCol = enCol;
      if (targetCol < 0) return result;
    }

    for (var r = 1; r < data.length; r++) {
      var arName = String(data[r][arCol] || '').trim();
      if (!arName || !(arName in result)) continue;
      var translated = String(data[r][targetCol] || '').trim();
      if (translated) result[arName] = translated;
    }
  } catch (e) {
    Logger.log('translateDynamicValues error: ' + e.toString());
  }
  return result;
}

/**
 * 🔄 ترجمة دفعة — تستقبل مقادير متعددة الأنواع في طلب واحد
 */
function translateBatchCard(payload) {
  try {
    var lang = payload.lang || 'EN';
    var out = { transport: {}, location: {}, movement: {}, umrah: {}, agent: {} };
    if (lang === 'AR' || lang === 'UR') return { status: 'ok', maps: out };
    if (payload.transport && payload.transport.length) out.transport = translateDynamicValues(payload.transport, 'transport', lang);
    if (payload.location && payload.location.length) out.location = translateDynamicValues(payload.location, 'location', lang);
    if (payload.movement && payload.movement.length) out.movement = translateDynamicValues(payload.movement, 'movement', lang);
    if (payload.umrah && payload.umrah.length) out.umrah = translateDynamicValues(payload.umrah, 'umrah', lang);
    if (payload.agent && payload.agent.length) out.agent = translateDynamicValues(payload.agent, 'agent', lang);
    return { status: 'ok', maps: out };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

/**
 * جلب التحركات حسب التاريخ و "من"
 */
function getAgentMovementsByDateAndFrom(dateValue, fromValue) {
  try {
    const formattedDate = dateValue.replace(/-/g, '/');
    const allData = getDriverMergeData(dateValue); // يعيد البيانات المفلترة حسب التاريخ
    return allData.filter(row => 
      (row.From || "").includes(fromValue)
    );
  } catch (e) {
    return { error: e.toString() };
  }
}
/**
 * OperationsServer.gs
 * دوال خادم لواجهة العمليات المتقدّم
 * تعليمات: ألصق هذا في Code.gs أو ملف جديد داخل مشروع GAS.
 */



/* ---------------------------
   2) الحصول على بيانات التقرير المفلترة
   Filters: { dateStart, dateEnd, transportCompany, agent, movementType, searchTerm }
   تُعيد مصفوفة كائنات كل كائن يحتوي مفاتيح الأعمدة المتفق عليها.
   --------------------------- */
function getUltimateReportData(filters){
  try{
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Main_Operations'); // <-- تأكد اسم الورقة
    if(!sheet) return [];

    const values = sheet.getDataRange().getValues();
    if(values.length <= 1) return [];

    // ابحث عن صف العناوين (قد يكون صف إنجليزي مخفي أو أول صف)
    const firstRow = values[0].map(c => (c||'').toString().trim());
    const secondRow = values.length>1 ? values[1].map(c => (c||'').toString().trim()) : [];
    let headerRowIndex = 0;
    if(firstRow.indexOf('Date') !== -1 && firstRow.indexOf('Operation_Number') !== -1) headerRowIndex = 0;
    else if(secondRow.indexOf('Date') !== -1 && secondRow.indexOf('Operation_Number') !== -1) headerRowIndex = 1;
    else headerRowIndex = 0;

    const headers = values[headerRowIndex].map(h => (h||'').toString().trim());
    const dataRows = values.slice(headerRowIndex + 1);

    function idx(name){ return headers.indexOf(name); }
    const idxDate = idx('Date');
    const idxOp = idx('Operation_Number');
    const idxGroup = idx('Group_Number');
    const idxPax = idx('Pax_Count');
    const idxBuses = idx('Buses_Needed');
    const idxFlight = idx('Flight_Number_Time');
    const idxMovement = idx('Movement_Type');
    const idxFrom = idx('From');
    const idxTo = idx('To');
    const idxVehicle = idx('Vehicle_Arrival_Time');
    const idxAgent = idx('Foreign_Agent');
    const idxUmrah = idx('Umrah_Company');
    const idxTransport = idx('Transport_Company');
    const idxDriver = idx('Main_Driver');
    const idxPlate = idx('Plate_Number');
    const idxAmount = idx('Amount_SAR');
    const idxPayment = idx('Payment_Status');
    const idxNotes = idx('Notes');
    const idxExec = idx('Execution_Status');
    const idxLeader = idx('Group_Leader_Mobile');

    // تحويل تواريخ فلترة (نحول إلى بداية اليوم ونهاية اليوم بالمللي)
    function dayStartMs(v){
      if(!v) return null;
      if(v instanceof Date){ const d=new Date(v); d.setHours(0,0,0,0); return d.getTime(); }
      const parsed = new Date(v);
      if(!isNaN(parsed.getTime())){ parsed.setHours(0,0,0,0); return parsed.getTime(); }
      return null;
    }
    const sMs = filters.dateStart ? dayStartMs(filters.dateStart) : null;
    const eMs = filters.dateEnd ? dayStartMs(filters.dateEnd) : null;

    const out = [];
    for(let r=0;r<dataRows.length;r++){
      const row = dataRows[r];
      // تجاهل الصفوف الفارغة
      if(!row || row.length === 0) continue;

      const dateVal = row[idxDate];
      const dateMs = dayStartMs(dateVal);
      if(sMs !== null && (dateMs === null || dateMs < sMs)) continue;
      if(eMs !== null && (dateMs === null || dateMs > eMs)) continue;

      // نص البحث العام
      const search = filters.searchTerm ? String(filters.searchTerm).toLowerCase().trim() : null;

      const obj = {
        Date: (dateVal instanceof Date) ? Utilities.formatDate(dateVal, Session.getScriptTimeZone(), 'yyyy-MM-dd') : (dateVal || ''),
        Operation_Number: row[idxOp] || '',
        Group_Number: row[idxGroup] || '',
        Pax_Count: row[idxPax] || 0,
        Buses_Needed: row[idxBuses] || 0,
        Flight_Number_Time: row[idxFlight] || '',
        Movement_Type: row[idxMovement] || '',
        From: row[idxFrom] || '',
        To: row[idxTo] || '',
        Vehicle_Arrival_Time: row[idxVehicle] || '',
        Foreign_Agent: row[idxAgent] || '',
        Umrah_Company: row[idxUmrah] || '',
        Transport_Company: row[idxTransport] || '',
        Main_Driver: row[idxDriver] || '',
        Plate_Number: row[idxPlate] || '',
        Amount_SAR: Number(row[idxAmount]) || 0,
        Payment_Status: row[idxPayment] || '',
        Notes: row[idxNotes] || '',
        Execution_Status: row[idxExec] || '',
        Group_Leader_Mobile: row[idxLeader] || ''
      };

      // فلترة حسب transportCompany، agent، movementType
      if(filters.transportCompany && String(obj.Transport_Company).trim() !== String(filters.transportCompany).trim()) continue;
      if(filters.agent && String(obj.Foreign_Agent).trim() !== String(filters.agent).trim()) continue;
      if(filters.movementType && String(obj.Movement_Type).trim() !== String(filters.movementType).trim()) continue;

      // فلترة بالبحث العام (يفحص بعض الحقول الأساسية)
      if(search){
        const hay = ('' + (obj.Operation_Number + ' ' + obj.Group_Number + ' ' + obj.From + ' ' + obj.To + ' ' + obj.Notes + ' ' + obj.Foreign_Agent + ' ' + obj.Transport_Company)).toLowerCase();
        if(hay.indexOf(search) === -1) continue;
      }

      out.push(obj);
    }

    return out;
  }catch(e){
    Logger.log('getUltimateReportData error: ' + e.toString());
    return [];
  }
}

/**
 * جلب البيانات الرئيسية لمركز العمليات
 * يدعم الفلاتر: التاريخ، الوكيل، شركة العمرة، شركة النقل، الحالة، بحث شامل
 */
function getOperationsHubData(filters) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) {
      return { error: "ورقة Main_Operations غير موجودة" };
    }

    // نحدد أن البيانات تبدأ من الصف 3، ونأخذ 22 عمودًا (A إلى V)
    const START_ROW = 3;
    const NUM_COLS = 22;
    const MAX_ROWS = 1000; // نقرأ حتى 1000 صف

    const range = sheet.getRange(START_ROW, 1, MAX_ROWS, NUM_COLS);
    const rows = range.getValues();

    const results = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      // توقف عند أول صف فارغ (إذا العمود B - التاريخ - فارغ)
      // لا تتوقف أبدًا — اقرأ كل الصفوف حتى لو فارغة
      // فقط تحقق أن Operation_Number ليس فارغًا
     if (r[2] === "" || r[2] === null) {
       continue; // تخطي الصف الفارغ، لكن لا تتوقف
     }

      const record = {
        Movement_Key: r[0] || "",
        Date: (r[1] || "").toString().trim(),
        Operation_Number: r[2] || "",
        Group_Number: r[3] || "",
        Pax_Count: r[4] || "",
        Buses_Needed: r[5] || "",
        Flight_Number_Time: r[6] || "",
        Movement_Type: r[7] || "",
        From: r[8] || "",
        To: r[9] || "",
        Vehicle_Arrival_Time: r[10] || "",
        Foreign_Agent: r[11] || "",
        Umrah_Company: r[12] || "",
        Transport_Company: r[13] || "",
        Main_Driver: (r[14] || "").toString().replace(/[\r\n\t]+/g, " ").trim(),
        Plate_Number: r[15] || "",
        Main_Transport_Company: r[16] || "",
        Amount_SAR: r[17] || "",
        Payment_Status: r[18] || "",
        Notes: r[19] || "",
        Execution_Status: r[20] || "",
        Group_Leader_Mobile: r[21] || ""
      };
      results.push(record);
    }

    // --- الفلترة ---
    let filtered = results;

    const dateFilter = (filters.date || "").trim();
    if (dateFilter) {
      let expected;
      if (/^\d{1,2}[/\-]\d{1,2}[/\-]\d{4}$/.test(dateFilter)) {
        const [d, m, y] = dateFilter.split(/[/\-]/);
        expected = `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(dateFilter)) {
        expected = dateFilter.replace(/-/g, '/');
      } else {
        expected = dateFilter;
      }
      filtered = filtered.filter(rec => (rec.Date || "") === expected);
    }

    if (filters.agent) {
      filtered = filtered.filter(rec => 
        (rec.Foreign_Agent || "").toLowerCase().includes(filters.agent.toLowerCase())
      );
    }

    if (filters.umrahCompany) {
      filtered = filtered.filter(rec => 
        (rec.Umrah_Company || "").toLowerCase().includes(filters.umrahCompany.toLowerCase())
      );
    }

    if (filters.transport) {
      filtered = filtered.filter(rec => {
        const t1 = (rec.Transport_Company || "").toLowerCase();
        const t2 = (rec.Main_Transport_Company || "").toLowerCase();
        return t1.includes(filters.transport.toLowerCase()) || t2.includes(filters.transport.toLowerCase());
      });
    }

    if (filters.status) {
      filtered = filtered.filter(rec => 
        (rec.Execution_Status || "").includes(filters.status)
      );
    }

    const searchTerm = (filters.searchTerm || "").toLowerCase();
    if (searchTerm) {
      filtered = filtered.filter(rec => {
        return Object.values(rec).some(val => (val + "").toLowerCase().includes(searchTerm));
      });
    }

    return filtered;

  } catch (e) {
    return { error: "خطأ: " + e.toString() };
  }
}

/**
 * جلب تفاصيل الدورة الكاملة حسب رقم المجموعة
 */
function getCycleDetailsByGroup(groupNumber) {
  try {
    if (!groupNumber) return [];
    
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return [];

    const lastRow = sheet.getLastRow();
    if (lastRow < 3) return [];

    const range = sheet.getRange(3, 1, lastRow - 2, 22);
    const rows = range.getValues();

    const results = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const group = (r[3] || "").toString().trim(); // Group_Number = العمود D = الفهرس 3
      if (group === groupNumber.toString()) {
        results.push({
          Date: (r[1] || "").toString().trim(),
          Vehicle_Arrival_Time: r[10] || "",
          From: r[8] || "",
          To: r[9] || "",
          Main_Driver: (r[14] || "").toString().replace(/[\r\n\t]+/g, " ").trim(),
          Plate_Number: r[15] || "",
          Execution_Status: r[20] || ""
        });
      }
    }

    // فرز حسب التاريخ ثم الوقت (اختياري)
    results.sort((a, b) => {
      const dateA = a.Date || "";
      const dateB = b.Date || "";
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return (a.Vehicle_Arrival_Time || "").localeCompare(b.Vehicle_Arrival_Time || "");
    });

    return results;

  } catch (e) {
    return { error: "خطأ في getCycleDetailsByGroup: " + e.toString() };
  }
}

/**
 * عرض نافذة مركز العمليات
 */
function showOperationsHub() {
  try {
    const html = HtmlService.createTemplateFromFile('operations_hub')
      .evaluate()
      .setWidth(1400)
      .setHeight(850);
    SpreadsheetApp.getUi().showModalDialog(html, '🌍 مركز عمليات العمرة — SkyTouch');
  } catch (err) {
    SpreadsheetApp.getUi().alert("❌ خطأ: " + err.toString());
  }
}

/* ---------------------------
   3) تصدير البيانات المفلترة (CSV أو PDF)
   - CSV: ينشئ ملفًا في Drive ويعيد رابطًا للتحميل.
   - PDF: هنا سنجهّز نسخة HTML بسيطة ونحفظها كـ PDF، ثم نعيد الرابط (قد يحتاج صلاحيات Drive).
   --------------------------- */
function exportFilteredData(payload, type){
  // payload يحتوي الفلاتر نفسها + visibleColumns (اختياري)
  try{
    const filters = {
      dateStart: payload.dateStart,
      dateEnd: payload.dateEnd,
      transportCompany: payload.transportCompany || '',
      agent: payload.agent || '',
      movementType: payload.movementType || '',
      searchTerm: payload.searchTerm || ''
    };
    const rows = getUltimateReportData(filters); // نعيد استخدام نفس الفلترة

    // استخدم الأعمدة المرئية أو الكل
    const cols = payload.visibleColumns && payload.visibleColumns.length ? payload.visibleColumns : ['Date','Operation_Number','Group_Number','Pax_Count','Buses_Needed','Movement_Type','From','To','Transport_Company','Main_Driver','Plate_Number','Amount_SAR','Execution_Status'];

    if(type === 'csv'){
      // بناء نص CSV
      const headerLine = cols.map(c => `"${c}"`).join(',');
      const lines = [headerLine];
      rows.forEach(r=>{
        const line = cols.map(c=>{
          let v = r[c];
          if(v === null || v === undefined) v = '';
          // تحويل وتهريب علامات الاقتباس
          return `"${String(v).replace(/"/g,'""')}"`;
        }).join(',');
        lines.push(line);
      });
      const csvContent = lines.join('\r\n');
      const blob = Utilities.newBlob(csvContent, 'text/csv', 'operations_export_' + new Date().toISOString().slice(0,10) + '.csv');
      const file = DriveApp.createFile(blob);
      // إرجاع رابط للتحميل
      return { url: file.getUrl(), id: file.getId() };
    } else if(type === 'pdf'){
      // تبسيط: خلق HTML جدول ثم تحويله إلى PDF باستخدام HtmlService
      const html = HtmlService.createHtmlOutput(buildExportHtml(rows, cols)).getContent();
      const blob = Utilities.newBlob(html, 'text/html', 'ops_export.html');
      const pdf = blob.getAs('application/pdf').setName('operations_export_' + new Date().toISOString().slice(0,10) + '.pdf');
      const file = DriveApp.createFile(pdf);
      return { url: file.getUrl(), id: file.getId() };
    } else {
      // نوع غير معروف: نعيد البيانات الخام
      return { rows: rows, count: rows.length };
    }
  }catch(e){
    Logger.log('exportFilteredData error: ' + e.toString());
    throw e;
  }
}

/* ---------------------------
   دالة مساعدة: بناء HTML لتصدير PDF بسيط
   --------------------------- */
function buildExportHtml(rows, cols){
  // مبدئي وبسيط - يمكن تحسين التصميم حسب طلبك
  let html = '<!doctype html><html><head><meta charset="utf-8"><title>تقرير</title><style>table{width:100%;border-collapse:collapse}th,td{border:1px solid #ddd;padding:6px;text-align:right;font-size:12px}th{background:#f4f4f4}</style></head><body>';
  html += '<h3>تقرير العمليات</h3>';
  html += '<table><thead><tr>';
  cols.forEach(c => html += '<th>' + c + '</th>');
  html += '</tr></thead><tbody>';
  rows.forEach(r => {
    html += '<tr>';
    cols.forEach(c => {
      let v = r[c] === undefined || r[c] === null ? '' : r[c];
      html += '<td>' + String(v) + '</td>';
    });
    html += '</tr>';
  });
  html += '</tbody></table></body></html>';
  return html;
}

function getNextOperationNumberServer(vehicleType) {
    // إذا لم يتم تمرير نوع المركبة، نستخدم القيمة الافتراضية "حافلة (Bus)"
    if (!vehicleType || vehicleType === "") {
        vehicleType = "حافلة (Bus)";
    }
    
    // ✅ تحديد البادئة حسب نوع المركبة (من النص الكامل)
    var prefix = "";
    var typeLower = vehicleType.toLowerCase();
    
    if (typeLower.includes('حافلة') || typeLower.includes('bus')) {
        prefix = "B";
    } else if (typeLower.includes('كوستر') || typeLower.includes('coaster')) {
        prefix = "C";
    } else if (typeLower.includes('هايس') || typeLower.includes('hiAce')) {
        prefix = "H";
    } else if (typeLower.includes('جي إم سي') || typeLower.includes('GMC')) {
        prefix = "G";
    } else if (typeLower.includes('سيارة صغيرة') || typeLower.includes('SEDAN')) {
        prefix = "R";
    } else if (typeLower.includes('ستاريا') || typeLower.includes('staria')) {
        prefix = "S";
    } else {
        prefix = "B"; // افتراضي
    }
    
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return prefix + "1";
    
    try {
        const lastRow = sheet.getLastRow();
        if (lastRow < 3) return prefix + "1";
        
        // ✅ نقرأ جميع أرقام التشغيل من العمود C (Operation_Number)
        const range = sheet.getRange(3, 3, lastRow - 2, 1);
        const values = range.getValues();
        var maxNumber = 0;
        
        // ✅ نبحث عن أكبر رقم يبدأ بالبادئة المحددة
        for (var i = 0; i < values.length; i++) {
            var val = values[i][0];
            if (val && typeof val === 'string' && val.length > 1) {
                // نتحقق إذا كان الرقم يبدأ بالبادئة المطلوبة
                if (val.charAt(0) === prefix) {
                    var numPart = parseInt(val.substring(1));
                    if (!isNaN(numPart) && numPart > maxNumber) {
                        maxNumber = numPart;
                    }
                }
            }
        }
        
        // ✅ نعيد الرقم الجديد (أكبر رقم + 1، أو 1 إذا لم يتم العثور على أي رقم)
        var newNumber = maxNumber + 1;
        return prefix + newNumber;
        
    } catch(e) {
        Logger.log('❌ خطأ في getNextOperationNumberServer: ' + e.toString());
        return prefix + "1";
    }
}

/* ============================
   saveEntryAndCycleLogic — passes payload to library (Core)
   ============================ */
function saveEntryAndCycleLogic(payload) {
  try {
            // 🔍 [DEBUG] تسجيل محاولة التعديل
    try {
      Logger.log('🔍 [saveInlineEdit] Operation=' + payload.Operation_Number + ' | Date=' + payload.Date + ' | Field=' + payload.Field + ' | Value=' + payload.Value);
    } catch(e) {}

    // ✅ التحقق من عدم تكرار رقم التشغيل (قبل الحفظ)
    if (payload.operationNumber && payload.groupNumber) {
            var checkResult = checkDuplicateOperationNumber(payload.operationNumber, payload.groupNumber);
            if (checkResult.duplicate) {
                return { status: 'error', message: checkResult.message };
            }
    }
    if (payload.isCycle) {
      for (let i = 1; i <= 5; i++) {
        let mType = payload['movementType' + i];
        let flight = payload['flight' + i];
        let dateVal = payload['date' + i];
        let from = payload['from' + i] || "";
        let to = payload['to' + i] || "";

                if (mType && mType.includes('مغادرة') && flight && dateVal) {
          // ✅ جلب الإعدادات من ورقة Lists مباشرة (بدون الاعتماد على getListsDataServer)
          const ss = SpreadsheetApp.getActiveSpreadsheet();
          const listsSheet = ss.getSheetByName('Lists');
          let settings = {};
          
          if (listsSheet) {
            const lastRow = listsSheet.getLastRow();
            if (lastRow >= 2) {
              // قراءة عمودي Settings_Key و Settings_Value
              const keyCol = listsSheet.getRange(3, 7, lastRow - 1, 1).getValues(); // العمود G
              const valCol = listsSheet.getRange(3, 8, lastRow - 1, 1).getValues(); // العمود H
              
              for (let r = 0; r < keyCol.length; r++) {
                const key = keyCol[r][0];
                const val = valCol[r][0];
                if (key && val !== undefined && val !== null && val !== "") {
                  const keyStr = key.toString().trim();
                  // إذا كانت القيمة رقماً، نحوله إلى Number
                  const valNum = Number(val);
                  settings[keyStr] = isNaN(valNum) ? val.toString().trim() : valNum;
                }
              }
            }
          }
          
          Logger.log('🔍 الإعدادات المجلوبة من Lists: ' + JSON.stringify(settings));

          // ✅ خريطة المسارات بالعربي إلى المفاتيح الإنجليزية
          const routeKeyMap = {
            // مكة المكرمة
           'مكة_مطار جدة':           'DED_MAKKAH_JEDDAH',
           'مكة المكرمة_مطار جدة':   'DED_MAKKAH_JEDDAH',
           'مكة_مطار الطائف':        'DED_MAKKAH_TAIF',
           'مكة المكرمة_مطار الطائف':'DED_MAKKAH_TAIF',
    
           // المدينة المنورة
           'المدينة_مطار المدينة':   'DED_MADINAH_MEDINAH',
           'المدينة المنورة_مطار المدينة':'DED_MADINAH_MEDINAH',
           'المدينة_مطار جدة':       'DED_MADINAH_JEDDAH',
           'المدينة المنورة_مطار جدة':'DED_MADINAH_JEDDAH',
           'المدينة_مطار الطائف':    'DED_MADINAH_TAIF',
           'المدينة المنورة_مطار الطائف':'DED_MADINAH_TAIF'
          };

          const routeKey = from.trim() + '_' + to.trim();
          Logger.log('routeKey = ' + routeKey);
          const offsetKey = routeKeyMap[routeKey] || '';
          let offsetHours = offsetKey ? Number(settings[offsetKey] || 0) : 0;
          
          Logger.log('🔍 offsetKey = ' + offsetKey + ', offsetHours = ' + offsetHours);
          
          let timeMatch = flight.match(/(\d{1,2}:\d{2})/);
          if (timeMatch) {
            let [fH, fM] = timeMatch[0].split(':').map(Number);
            let flightMinutes = fH * 60 + fM;
            let offsetMinutes = offsetHours * 60;

            // ✅ المنطق الصحيح: إذا كان الناتج سالب = تجاوزنا منتصف الليل
            if (flightMinutes - offsetMinutes < 0) {
              let [y, m, d] = dateVal.split('-').map(Number);
              let dateObj = new Date(y, m - 1, d);
              dateObj.setDate(dateObj.getDate() - 1);
              
              payload['date' + i] = dateObj.getFullYear() + '-' + 
                                   (dateObj.getMonth() + 1).toString().padStart(2, '0') + '-' + 
                                   dateObj.getDate().toString().padStart(2, '0');
              Logger.log('✅ تم خصم يوم (Code.gs): الرحلة ' + flight + ' → التاريخ الجديد: ' + payload['date' + i]);
            }
          }
        }
      }
    }

    // ✅ التحقق من عدم تكرار رقم التشغيل (قبل الحفظ)
    if (payload.operationNumber && payload.groupNumber) {
        var checkResult = checkDuplicateOperationNumber(payload.operationNumber, payload.groupNumber);
        if (checkResult.duplicate) {
        return { status: 'error', message: checkResult.message };
       }
    }

    // استدعاء المكتبة بعد أن نظفناها من منطق التاريخ
    if (typeof UmrahOpsCore !== 'undefined') {
      // ✅ تسجيل إدخال الدورة الكاملة في Login_History
      try {
        var userEmail = Session.getActiveUser().getEmail();
        if (payload.isCycle && payload.groupNumber) {
          var total = payload.num_cycles || 5;
          var mainOp = payload.operationNumber || '';
          var details = 'إدخال دورة كاملة - ' + total + ' رحلات';
          if (mainOp) {
            details += ' - التشغيل: ' + mainOp;
          }
          details += ' (المجموعة: ' + payload.groupNumber + ')';
          logInsertTrip(payload.groupNumber, details, userEmail, true);
        }
      } catch (e) {
        // تجاهل الأخطاء حتى لا تعطل الحفظ
      }

      // استدعاء المكتبة بعد أن نظفناها من منطق التاريخ
      if (typeof UmrahOpsCore !== 'undefined') {
        return UmrahOpsCore.saveEntryAndCycleLogic(payload);
      }
      return         
       UmrahOpsCore.saveEntryAndCycleLogic(payload);
    }
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

/* ============================
   Refresh dropdown links — uses library lists
   ============================ */
function refreshDropdownLinks() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const main = ss.getSheetByName('Main_Operations');
    const listsData = getListsDataServer();
    if (!main) { SpreadsheetApp.getUi().alert("Main_Operations not found"); return; }

    const headers = main.getRange(1,1,1,main.getLastColumn()).getValues()[0].map(h => (h||'').toString().trim());
    const mapping = {
      "Foreign_Agent":"Agents", "Umrah_Company":"Umrah_Companies", "Transport_Company":"Transport_Companies",
      "Movement_Type":"Movement_Types", "From":"Locations", "To":"Locations", "Payment_Status":"Payment_Status"
    };

    headers.forEach((h, idx) => {
      const listName = mapping[h];
      if (listName && listsData[listName]) {
        const col = idx + 1;
        const startRow = 2;
        const numRows = Math.max(1, main.getMaxRows() - startRow + 1);
        const range = main.getRange(startRow, col, numRows, 1);
        const rule = SpreadsheetApp.newDataValidation().requireValueInList(listsData[listName], true).setAllowInvalid(false).build();
        range.setDataValidation(rule);
      }
    });

    SpreadsheetApp.getUi().alert("✅ تم تحديث القوائم المنسدلة بنجاح.");
  } catch(e) {
    Logger.log('refreshDropdownLinks error: ' + e.toString());
    SpreadsheetApp.getUi().alert("❌ خطأ أثناء تحديث القوائم: " + e.toString());
  }
}

/* ============================
   Unlock protections (delegates to library)
   ============================ */
function unlockAllProtectedRanges() {
  _requireOwner_();
  try {
    if (typeof UmrahOpsCore !== 'undefined' && UmrahOpsCore.unlockAllProtectedRanges_Core) {
      UmrahOpsCore.unlockAllProtectedRanges_Core();
      SpreadsheetApp.getUi().alert('✅ تمت إزالة الحمايات (إن وجدت).');
    } else {
      SpreadsheetApp.getUi().alert('❌ دالة إلغاء الحماية غير متوفرة في المكتبة.');
    }
  } catch(e) {
    Logger.log('unlockAllProtectedRanges error: ' + e.toString());
    SpreadsheetApp.getUi().alert('❌ خطأ: ' + e.toString());
  }
}

/* ============================
   Driver updates merge (batch) — consumer-side helper
   ============================ */
function mergeDriverUpdates() {
  try {
    if (typeof UmrahOpsCore !== 'undefined' && UmrahOpsCore.mergeDriverUpdates) {
      return UmrahOpsCore.mergeDriverUpdates();
    }

    // fallback local implementation
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const main = ss.getSheetByName('Main_Operations');
    const updates = ss.getSheetByName('Driver_Updates');
    if (!main || !updates) { SpreadsheetApp.getUi().alert("تأكد من وجود Main_Operations و Driver_Updates"); return; }

    const mainData = main.getDataRange().getValues();
    if (mainData.length <= 1) { SpreadsheetApp.getUi().alert("لا توجد بيانات في Main_Operations"); return; }

    let headerRowIndex = 0;
    const r1 = mainData[0].map(c => (c||'').toString().trim());
    const r2 = mainData[1] ? mainData[1].map(c => (c||'').toString().trim()) : [];
    if (r1.indexOf('Operation_Number') !== -1 && r1.indexOf('Date') !== -1) headerRowIndex = 0;
    else if (r2.indexOf('Operation_Number') !== -1 && r2.indexOf('Date') !== -1) headerRowIndex = 1;

    const headers = mainData[headerRowIndex].map(h => (h||'').toString().trim());
    const opCol = headers.indexOf('Operation_Number');
    const dateCol = headers.indexOf('Date');
    const driverCol = headers.indexOf('Main_Driver');
    const plateCol = headers.indexOf('Plate_Number');
    const companyCol = headers.indexOf('Main_Transport_Company');

    const updatesVals = updates.getDataRange().getValues();
    let updated = 0;
    for (let i=1;i<updatesVals.length;i++){
      const row = updatesVals[i];
      const opNum = row[0], dateStr = row[1], driver = row[2], plate = row[3], company = row[4];
      if (!opNum || !dateStr) continue;
      const uDate = Utilities.formatDate(new Date(dateStr), Session.getScriptTimeZone(), "yyyy-MM-dd");
      for (let r=headerRowIndex+1; r<mainData.length; r++){
        const mainRow = mainData[r];
        const mOp = mainRow[opCol];
        const mDateRaw = mainRow[dateCol];
        const mDate = (mDateRaw instanceof Date) ? Utilities.formatDate(new Date(mDateRaw), Session.getScriptTimeZone(), "yyyy-MM-dd") : Utilities.formatDate(new Date(mDateRaw), Session.getScriptTimeZone(), "yyyy-MM-dd");
        if ((''+mOp) === (''+opNum) && mDate === uDate) {
          const rowNum = r + 1;
          if (driver) main.getRange(rowNum, driverCol+1).setValue(driver);
          if (plate) main.getRange(rowNum, plateCol+1).setValue(plate);
          if (company) main.getRange(rowNum, companyCol+1).setValue(company);
          updated++;
          break;
        }
      }
    }
    SpreadsheetApp.getUi().alert(`✅ تم تحديث ${updated} رحلات بناءً على ورقة Driver_Updates.`);
  } catch(e) {
    Logger.log('mergeDriverUpdates error: ' + e.toString());
    SpreadsheetApp.getUi().alert('❌ خطأ أثناء دمج تحديثات السائقين: ' + e.toString());
  }
}

/* ============================
   Smart Driver Merge UI helpers (client functions used by driver_merge.html)
   ============================ */
/**
 * تحويل أي قيمة تاريخ إلى نص موحد بتنسيق YYYY/MM/DD
 */
function normalizeDateToYMD(dateVal) {
  if (!dateVal) return "";
  
  // إذا كانت كائن Date
  if (dateVal instanceof Date) {
    const y = dateVal.getFullYear();
    const m = String(dateVal.getMonth() + 1).padStart(2, '0');
    const d = String(dateVal.getDate()).padStart(2, '0');
    return `${y}/${m}/${d}`;
  }

  // إذا كانت نصًا
  const str = (dateVal + "").toString().trim();
  
  // دعم التنسيقات: 2025-11-18 أو 2025/11/18 أو 18/11/2025
  let y, m, d;
  
  // تنسيق ISO: YYYY-MM-DD أو YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (isoMatch) {
    y = isoMatch[1];
    m = String(isoMatch[2]).padStart(2, '0');
    d = String(isoMatch[3]).padStart(2, '0');
    return `${y}/${m}/${d}`;
  }
  
  // تنسيق عربي: DD/MM/YYYY
  const euMatch = str.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})/);
  if (euMatch) {
    d = String(euMatch[1]).padStart(2, '0');
    m = String(euMatch[2]).padStart(2, '0');
    y = euMatch[3];
    return `${y}/${m}/${d}`;
  }
  
  // إذا فشل كل شيء، أعد كـ نص كما هو (للتشخيص)
  return str;
}

// =========================================================
// ✅ جلب الرحلات حسب التاريخ (نسخة مبسطة ومضمونة)
// =========================================================
function getDriverMergeData(selectedDate) {
    try {
        console.log('📅 getDriverMergeData - التاريخ المستلم:', selectedDate);
        
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Main_Operations');
        if (!sheet) {
            console.log('❌ ورقة Main_Operations غير موجودة');
            return [];
        }

        var lastRow = sheet.getLastRow();
        if (lastRow < 3) {
            console.log('⚠️ لا توجد بيانات (lastRow < 3)');
            return [];
        }

        var range = sheet.getRange(3, 1, lastRow - 2, 22);
        var rows = range.getValues();
        
        var targetDate = selectedDate ? selectedDate.replace(/-/g, '/') : '';
        console.log('📅 التاريخ المطلوب:', targetDate);

        var out = [];
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            
            var sheetDate = r[1];
            var dateStr = '';
            
            if (sheetDate instanceof Date) {
                dateStr = Utilities.formatDate(sheetDate, Session.getScriptTimeZone(), "yyyy/MM/dd");
            } else {
                dateStr = (sheetDate || "").toString().trim().replace(/-/g, '/');
            }
            
            if (dateStr === targetDate) {
                var opNumber = (r[2] || "").toString().trim();
                if (!opNumber) continue;
                
                out.push({
                    Row_Index: i + 3,
                    Movement_Key: (r[0] || "").toString().trim(),
                    Date: dateStr,
                    Operation_Number: opNumber,
                    Group_Number: (r[3] || "").toString().trim(),
                    Pax_Count: (r[4] || "").toString().trim(),
                    Buses_Needed: (r[5] || "").toString().trim(),
                    Flight_Number_Time: (r[6] || "").toString().trim(),
                    Movement_Type: (r[7] || "").toString().trim(),
                    From: (r[8] || "").toString().trim(),
                    To: (r[9] || "").toString().trim(),
                    Vehicle_Arrival_Time: formatTime24h(r[10]),
                    Foreign_Agent: (r[11] || "").toString().trim(),
                    Umrah_Company: (r[12] || "").toString().trim(),
                    Transport_Company: (r[13] || "").toString().trim(),
                    Main_Driver: (r[14] || "").toString().replace(/[\r\n\t]+/g, " ").trim(),
                    Plate_Number: (r[15] || "").toString().trim(),
                    Main_Transport_Company: (r[16] || "").toString().trim(),
                    Amount_SAR: (r[17] || "").toString().trim(),
                    Payment_Status: (r[18] || "").toString().trim(),
                    Notes: (r[19] || "").toString().trim(),
                    Execution_Status: (r[20] || "").toString().trim(),
                    Group_Leader_Mobile: (r[21] || "").toString().trim()
                });
            }
        }
        
        console.log('✅ تم العثور على ' + out.length + ' رحلة');
        return out;
        
    } catch (e) {
        console.log('❌ خطأ في getDriverMergeData: ' + e.toString());
        return [];
    }
}
/**
 * جلب بيانات التشغيلات لشركة نقل وتاريخ محددين
 */
function getDriverRequestData(transportCompany, selectedDate) {
  try {
    const formattedDate = selectedDate.replace(/-/g, '/');
    const allData = getDriverMergeData(selectedDate);
    return allData.filter(row => 
      (row.Transport_Company || "").includes(transportCompany)
    );
  } catch (e) {
    return { error: e.toString() };
  }
}
/**
 * 🔄 Wrapper للتوافقية — تُستخدم من generateTransportCard و getFullCycleByGroup القديمة
 * تعيد مصفوفة من الرحلات مباشرة (كما كانت الدالة القديمة)
 */
function getFullCycleByGroup(groupNumber, operationNumber) {
  var res = getFullCycleEnhanced({
    groupNumber: groupNumber || '',
    operationNumber: operationNumber || '',
    movementKey: '',
    date: ''
  });
  if (res && res.status === 'ok' && Array.isArray(res.trips)) {
    return res.trips;
  }
  return [];
}

/**
 * 🎯 جلب دورة كاملة — بمعرّف Movement_Key أولاً، ثم Operation_Number، ثم Group_Number
 * يقبل التاريخ للتأكد من الدقة عند التكرار
 */
function getFullCycleEnhanced(payload) {
  try {
    payload = payload || {};
    var movementKey = String(payload.movementKey || '').trim();
    var opNumber = String(payload.operationNumber || '').trim();
    var groupNumber = String(payload.groupNumber || '').trim();
    var tripDate = String(payload.date || '').replace(/-/g, '/').trim();

    if (!movementKey && !opNumber && !groupNumber) {
      return { status: 'error', message: 'لا يوجد معرّف للبحث', trips: [], meta: {} };
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');
    if (!sheet || sheet.getLastRow() < 3) {
      return { status: 'ok', trips: [], meta: {}, matchedBy: 'none' };
    }

    var lastRow = sheet.getLastRow();
    var data = sheet.getRange(3, 1, lastRow - 2, 22).getValues();

    function normDate(v) {
      if (v instanceof Date) {
        var y = v.getFullYear();
        var m = String(v.getMonth() + 1).padStart(2, '0');
        var d = String(v.getDate()).padStart(2, '0');
        return y + '/' + m + '/' + d;
      }
      return String(v || '').trim().replace(/-/g, '/');
    }

    function pushTrip(r) {
      return {
        Movement_Key: (r[0] || '').toString().trim(),
        Date: normDate(r[1]),
        Operation_Number: (r[2] || '').toString().trim(),
        Group_Number: (r[3] || '').toString().trim(),
        Pax_Count: (r[4] || '').toString().trim(),
        Buses_Needed: (r[5] || '').toString().trim(),
        Flight_Number_Time: (r[6] || '').toString().trim(),
        Movement_Type: (r[7] || '').toString().trim(),
        From: (r[8] || '').toString().trim(),
        To: (r[9] || '').toString().trim(),
        Vehicle_Arrival_Time: formatTime24h(r[10]),
        Foreign_Agent: (r[11] || '').toString().trim(),
        Umrah_Company: (r[12] || '').toString().trim(),
        Transport_Company: (r[13] || '').toString().trim(),
        Main_Driver: (r[14] || '').toString().replace(/[\r\n\t]+/g, ' ').trim(),
        Plate_Number: (r[15] || '').toString().trim(),
        Main_Transport_Company: (r[16] || '').toString().trim(),
        Amount_SAR: (r[17] || '').toString().trim(),
        Payment_Status: (r[18] || '').toString().trim(),
        Notes: (r[19] || '').toString().trim(),
        Execution_Status: (r[20] || '').toString().trim(),
        Group_Leader_Mobile: (r[21] || '').toString().trim()
      };
    }

    var trips = [];
    var matchedBy = '';

    // ─── أولوية 1: Movement_Key (الأدق) ───
    if (movementKey) {
      for (var i = 0; i < data.length; i++) {
        var mk = String(data[i][0] || '').trim();
        if (mk === movementKey) {
          var mainTrip = pushTrip(data[i]);
          trips.push(mainTrip);
          matchedBy = 'movement_key';
          // ثم نجد نفس الدورة عبر Group_Number
          if (mainTrip.Group_Number) {
            var grp = mainTrip.Group_Number;
            for (var j = 0; j < data.length; j++) {
              if (j === i) continue;
              if (String(data[j][3] || '').trim() === grp) {
                trips.push(pushTrip(data[j]));
              }
            }
          }
          break;
        }
      }
    }

    // ─── أولوية 2: Operation_Number + Date ───
    if (trips.length === 0 && opNumber) {
      for (var k = 0; k < data.length; k++) {
        var rowOp = String(data[k][2] || '').trim();
        if (rowOp !== opNumber) continue;
        if (tripDate && normDate(data[k][1]) !== tripDate) continue;
        var t2 = pushTrip(data[k]);
        trips.push(t2);
        matchedBy = 'operation_number';
        if (t2.Group_Number) {
          var g2 = t2.Group_Number;
          for (var m = 0; m < data.length; m++) {
            if (m === k) continue;
            if (String(data[m][3] || '').trim() === g2) {
              trips.push(pushTrip(data[m]));
            }
          }
        }
        break;
      }
    }

    // ─── أولوية 3: Group_Number وحده ───
    if (trips.length === 0 && groupNumber) {
      for (var n = 0; n < data.length; n++) {
        if (String(data[n][3] || '').trim() === groupNumber) {
          trips.push(pushTrip(data[n]));
        }
      }
      if (trips.length > 0) matchedBy = 'group_number';
    }

    // ─── الترتيب حسب التاريخ ثم وقت الوصول ───
    trips.sort(function(a, b) {
      if (a.Date !== b.Date) return a.Date.localeCompare(b.Date);
      return (a.Vehicle_Arrival_Time || '').localeCompare(b.Vehicle_Arrival_Time || '');
    });

    // ─── حساب الإحصائيات ───
    var stats = {
      totalTrips: trips.length,
      totalPax: 0,
      totalAmount: 0,
      completedTrips: 0,
      pendingTrips: 0,
      noDriver: 0,
      uniqueDrivers: 0,
      uniqueDates: 0
    };
    var driversSet = {};
    var datesSet = {};

    trips.forEach(function(t) {
      stats.totalPax += parseInt(t.Pax_Count) || 0;
      stats.totalAmount += parseFloat(t.Amount_SAR) || 0;
      var st = String(t.Execution_Status || '').toLowerCase();
      if (st.indexOf('تم') >= 0 || st.indexOf('منفذ') >= 0) stats.completedTrips++;
      else if (st) stats.pendingTrips++;
      if (!t.Main_Driver || t.Main_Driver.trim() === '' || t.Main_Driver.trim() === 'TBA') stats.noDriver++;
      if (t.Main_Driver) driversSet[t.Main_Driver.split('\n')[0].trim()] = true;
      if (t.Date) datesSet[t.Date] = true;
    });
    stats.uniqueDrivers = Object.keys(driversSet).length;
    stats.uniqueDates = Object.keys(datesSet).length;

    // ─── بيانات إضافية (وكيل، شركة عمرة، شركة نقل) ───
    var meta = {
      agent: trips[0] ? trips[0].Foreign_Agent : '',
      umrahCompany: trips[0] ? trips[0].Umrah_Company : '',
      transportCompany: trips[0] ? trips[0].Transport_Company : '',
      groupNumber: trips[0] ? trips[0].Group_Number : '',
      operationNumber: trips[0] ? trips[0].Operation_Number : '',
      movementKey: trips[0] ? trips[0].Movement_Key : ''
    };

    return {
      status: 'ok',
      trips: trips,
      stats: stats,
      meta: meta,
      matchedBy: matchedBy
    };
  } catch (e) {
    Logger.log('❌ getFullCycleEnhanced: ' + e.toString());
    return { status: 'error', message: e.toString(), trips: [], stats: {}, meta: {} };
  }
}

function getAdvancedReportData(filters) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) {
      return { error: "ورقة Main_Operations غير موجودة" };
    }

    const lastRow = sheet.getLastRow();
    if (lastRow < 3) return [];

    // قراءة كل البيانات من العمود A إلى V (22 عمودًا)
    const range = sheet.getRange(3, 1, lastRow - 2, 22); // من الصف 3 حتى آخر صف
    const rows = range.getValues();

    const results = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      // تعيين القيم حسب الترتيب الثابت (بدون الاعتماد على العناوين)
      const record = {
        Movement_Key: r[0] || "",
        Date: r[1] || "",
        Operation_Number: r[2] || "",
        Group_Number: r[3] || "",
        Pax_Count: r[4] || "",
        Buses_Needed: r[5] || "",
        Flight_Number_Time: r[6] || "",
        Movement_Type: r[7] || "",
        From: r[8] || "",
        To: r[9] || "",
        Vehicle_Arrival_Time: r[10] || "",
        Foreign_Agent: r[11] || "",
        Umrah_Company: r[12] || "",
        Transport_Company: r[13] || "",
        Main_Driver: (r[14] || "").toString().replace(/[\r\n\t]+/g, " ").trim(),
        Plate_Number: r[15] || "",
        Main_Transport_Company: r[16] || "",
        Amount_SAR: r[17] || "",
        Payment_Status: r[18] || "",
        Notes: r[19] || "",
        Execution_Status: r[20] || "",
        Group_Leader_Mobile: r[21] || ""
      };
      results.push(record);
    }

    // --- الفلترة ---
    const searchTerm = (filters.searchTerm || "").toLowerCase();
    const transportFilter = (filters.transportCompany || "").toLowerCase();
    const agentFilter = (filters.agent || "").toLowerCase();
    const dateFilter = (filters.date || "").trim();

    let filtered = results;

    // فلترة التاريخ (يدعم DD/MM/YYYY و YYYY-MM-DD)
    if (dateFilter) {
      let expected;
      if (/^\d{1,2}[/\-]\d{1,2}[/\-]\d{4}$/.test(dateFilter)) {
        const [d, m, y] = dateFilter.split(/[/\-]/);
        expected = `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(dateFilter)) {
        expected = dateFilter.replace(/-/g, '/');
      } else {
        expected = dateFilter;
      }
      filtered = filtered.filter(rec => (rec.Date || "") === expected);
    }

    if (transportFilter) {
      filtered = filtered.filter(rec => {
        const t1 = (rec.Transport_Company || "").toLowerCase();
        const t2 = (rec.Main_Transport_Company || "").toLowerCase();
        return t1.includes(transportFilter) || t2.includes(transportFilter);
      });
    }

    if (agentFilter) {
      filtered = filtered.filter(rec => (rec.Foreign_Agent || "").toLowerCase().includes(agentFilter));
    }

    if (searchTerm) {
      filtered = filtered.filter(rec => {
        return Object.values(rec).some(val => (val + "").toLowerCase().includes(searchTerm));
      });
    }

    return filtered;

  } catch (e) {
    return { error: e.toString() };
  }
}

function getDriversRegistry() {
  try {
    // ✅ محاولة استخدام المكتبة أولاً
    if (typeof UmrahOpsCore !== 'undefined' && UmrahOpsCore.getDriversRegistry) {
      return UmrahOpsCore.getDriversRegistry();
    }
    
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Driver_Registry');
    if (!sheet) return [];
    
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return [];
    
    const headers = data[0].map(h => (h || '').toString().trim());
    
    // ✅ فهارس الأعمدة (حسب ورقتك)
    const nameIndex = headers.indexOf('Driver_Name');
    const phoneIndex = headers.indexOf('Driver_Phone');
    const plateIndex = headers.indexOf('Plate_Number');
    const compIndex = headers.indexOf('Transport_Company');
    const driverIdIndex = headers.indexOf('Driver_ID');
    const iqamaIndex = headers.indexOf('Driver_Iqama');
    const photoIndex = headers.indexOf('Driver_Photo');
    const assistIndex = headers.indexOf('Driver_Assist');
    const assistPhoneIndex = headers.indexOf('Assist_Phone');
    
    // ✅ جلب البيانات مع جميع الحقول
    return data.slice(1).map(r => ({
      name: r[nameIndex] || '',
      phone: r[phoneIndex] || '',
      plate: r[plateIndex] || '',
      company: r[compIndex] || '',
      driverId: (driverIdIndex > -1) ? (r[driverIdIndex] || '') : '',
      driverIqama: (iqamaIndex > -1) ? (r[iqamaIndex] || '') : '',
      driverPhoto: (photoIndex > -1) ? (r[photoIndex] || '') : '',
      driverAssist: (assistIndex > -1) ? (r[assistIndex] || '') : '',
      assistPhone: (assistPhoneIndex > -1) ? (r[assistPhoneIndex] || '') : ''
    })).filter(d => d.name !== '');
    
  } catch(e) {
    Logger.log('❌ getDriversRegistry error: ' + e.toString());
    return [];
  }
}

/**
 * حفظ بيانات السائق مع ضمان مطابقة (رقم التشغيل + التاريخ)
 */
/* ==========================================================================
   1. دالة الحفظ الذكية (تحل مشكلة تكرار رقم التشغيل بمطابقة التاريخ)
   ========================================================================== */

// دالة مساعدة داخلية لتحديث السجل
function updateLocalRegistry(sheet, name, phone, plate, company) {
  if (!name) return;
  const data = sheet.getDataRange().getValues();
  let foundRow = -1;
  let usage = 0;

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim() === name) {
      foundRow = i + 1;
      usage = Number(data[i][5] || 0);
      break;
    }
  }

  const now = new Date();
  if (foundRow > -1) {
    // تحديث (جوال، لوحة، شركة، تاريخ، عداد)
    sheet.getRange(foundRow, 2, 1, 5).setValues([[phone, plate, company, now, usage + 1]]);
  } else {
    // إضافة جديد
    sheet.appendRow([name, phone, plate, company, now, 1]);
  }
}

/* ==========================================================================
   2. دالة جلب السجل (للبحث الذكي Autocomplete)
   ========================================================================== */
function getDriversRegistry() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    
    // ✅ 1. التحقق من وجود ورقة Driver_Registry
    var sheet = ss.getSheetByName('Driver_Registry');
    if (!sheet) {
      Logger.log('❌ ورقة Driver_Registry غير موجودة!');
      return [];
    }
    
    Logger.log('✅ تم العثور على ورقة Driver_Registry');

    // ✅ 2. قراءة جميع البيانات
    var data = sheet.getDataRange().getValues();
    Logger.log('📊 عدد الصفوف الكلي: ' + data.length);
    
    if (data.length <= 1) {
      Logger.log('⚠️ لا توجد بيانات (الصف الأول فقط هو العناوين)');
      return [];
    }

    // ✅ 3. قراءة العناوين من الصف الأول
    var headers = data[0];
    Logger.log('📋 العناوين: ' + JSON.stringify(headers));

    // ✅ 4. البحث عن فهارس الأعمدة المطلوبة
    var nameIndex = -1;
    var phoneIndex = -1;
    var plateIndex = -1;
    var compIndex = -1;
    var driverIdIndex = -1;
    var iqamaIndex = -1;
    var photoIndex = -1;
    var assistIndex = -1;
    var assistPhoneIndex = -1;

    for (var i = 0; i < headers.length; i++) {
      var header = (headers[i] || '').toString().trim();
      if (header === 'Driver_Name') nameIndex = i;
      else if (header === 'Driver_Phone') phoneIndex = i;
      else if (header === 'Plate_Number') plateIndex = i;
      else if (header === 'Transport_Company') compIndex = i;
      else if (header === 'Driver_ID') driverIdIndex = i;
      else if (header === 'Driver_Iqama') iqamaIndex = i;
      else if (header === 'Driver_Photo') photoIndex = i;
      else if (header === 'Driver_Assist') assistIndex = i;
      else if (header === 'Assist_Phone') assistPhoneIndex = i;
    }

    Logger.log('🔍 فهرس Driver_Name: ' + nameIndex);
    Logger.log('🔍 فهرس Driver_Phone: ' + phoneIndex);
    Logger.log('🔍 فهرس Plate_Number: ' + plateIndex);
    Logger.log('🔍 فهرس Transport_Company: ' + compIndex);

    // ✅ 5. إذا لم يتم العثور على الأعمدة المطلوبة
    if (nameIndex === -1) {
      Logger.log('❌ لم يتم العثور على عمود Driver_Name!');
      Logger.log('📋 العناوين الموجودة: ' + JSON.stringify(headers));
      return [];
    }

    // ✅ 6. قراءة البيانات من الصف الثاني (index = 1)
    var result = [];
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      
      // ✅ تجاهل الصفوف الفارغة
      var name = (row[nameIndex] || '').toString().trim();
      if (name === '') continue;
      
      var phone = (phoneIndex > -1) ? (row[phoneIndex] || '').toString().trim() : '';
      var plate = (plateIndex > -1) ? (row[plateIndex] || '').toString().trim() : '';
      var company = (compIndex > -1) ? (row[compIndex] || '').toString().trim() : '';
      var driverId = (driverIdIndex > -1) ? (row[driverIdIndex] || '').toString().trim() : '';
      var driverIqama = (iqamaIndex > -1) ? (row[iqamaIndex] || '').toString().trim() : '';
      var driverPhoto = (photoIndex > -1) ? (row[photoIndex] || '').toString().trim() : '';
      var driverAssist = (assistIndex > -1) ? (row[assistIndex] || '').toString().trim() : '';
      var assistPhone = (assistPhoneIndex > -1) ? (row[assistPhoneIndex] || '').toString().trim() : '';

      result.push({
        name: name,
        phone: phone,
        plate: plate,
        company: company,
        driverId: driverId,
        driverIqama: driverIqama,
        driverPhoto: driverPhoto,
        driverAssist: driverAssist,
        assistPhone: assistPhone
      });
    }

    Logger.log('✅ تم تحميل ' + result.length + ' سائق من Driver_Registry');
    return result;
    
  } catch (e) {
    Logger.log('❌ خطأ في getDriversRegistry: ' + e.toString());
    return [];
  }
}

/**
 * تحديث سجل السائقين (Driver_Registry) بالبيانات الجديدة.
 * يتم استدعاؤها من دالة saveDriverMergeUpdate.
 */
function updateDriverRegistry(driverName, driverPhone, plateNumber, transportCompany, additionalData) {
    const registrySheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Driver_Registry');
    if (!registrySheet) {
        return { status: "error", message: "لم يتم العثور على ورقة 'Driver_Registry'." };
    }

    // ✅ قراءة العناوين لتحديد الأعمدة
    const headers = registrySheet.getRange(1, 1, 1, registrySheet.getLastColumn()).getValues()[0];
    const headerMap = {};
    headers.forEach((h, i) => {
        if (h) headerMap[h.toString().trim()] = i;
    });

    // ✅ تحديد فهارس الأعمدة
    const NAME_COL = (headerMap['Driver_Name'] || 0) + 1;
    const PHONE_COL = (headerMap['Driver_Phone'] || 1) + 1;
    const PLATE_COL = (headerMap['Plate_Number'] || 2) + 1;
    const COMPANY_COL = (headerMap['Transport_Company'] || 3) + 1;
    const LAST_USED_COL = (headerMap['Last_Used'] || 4) + 1;
    const USAGE_COUNT_COL = (headerMap['Usage_Count'] || 5) + 1;
    
    // ✅ الحقول الجديدة
    const DRIVER_ID_COL = (headerMap['Driver_ID'] || 6) + 1;
    const PHOTO_COL = (headerMap['Driver_Photo'] || 7) + 1;
    const ASSIST_COL = (headerMap['Driver_Assist'] || 8) + 1;
    const ASSIST_PHONE_COL = (headerMap['Assist_Phone'] || 9) + 1;
    const IQAMA_COL = (headerMap['Driver_Iqama'] || 10) + 1;

    // ✅ استخدام additionalData إذا وُجد
    const driverId = (additionalData && additionalData.Driver_ID) || '';
    const driverIqama = (additionalData && additionalData.Driver_Iqama) || '';
    const driverPhoto = (additionalData && additionalData.Driver_Photo) || '';
    const driverAssist = (additionalData && additionalData.Driver_Assist) || '';
    const assistPhone = (additionalData && additionalData.Assist_Phone) || '';

    const lastRow = registrySheet.getLastRow();
    const dataRange = registrySheet.getRange(2, 1, lastRow > 1 ? lastRow - 1 : 1, Math.max(11, registrySheet.getLastColumn()));
    const registryData = dataRange.getValues();
    
    let foundRowIndex = -1;

    // ✅ البحث عن السائق بالاسم
    for (let r = 0; r < registryData.length; r++) {
        if (registryData[r][NAME_COL - 1].toString().trim() === driverName.toString().trim()) {
            foundRowIndex = r;
            break;
        }
    }
    
    const targetRow = (foundRowIndex === -1) ? lastRow + 1 : foundRowIndex + 2; 

    if (foundRowIndex !== -1) {
        // ✅ تحديث السائق الموجود
        let currentUsage = registryData[foundRowIndex][USAGE_COUNT_COL - 1] || 0;
        if (typeof currentUsage !== 'number' || isNaN(currentUsage)) {
            currentUsage = 0;
        }
        
        // ✅ بناء مصفوفة التحديث (11 عمود)
        const updateValues = [
            driverName,                                    // Driver_Name
            driverPhone || '',                              // Driver_Phone
            plateNumber || '',                              // Plate_Number
            transportCompany || '',                         // Transport_Company
            new Date(),                                    // Last_Used
            currentUsage + 1,                              // Usage_Count
            driverId || '',                                // Driver_ID
            driverPhoto || '',                             // Driver_Photo
            driverAssist || '',                            // Driver_Assist
            assistPhone || '',                             // Assist_Phone
            driverIqama || ''                              // Driver_Iqama
        ];
        
        // ✅ تحديث الصف بأكمله
        registrySheet.getRange(targetRow, 1, 1, updateValues.length).setValues([updateValues]);
        
    } else {
        // ✅ إضافة سائق جديد
        const newRowValues = [
            driverName,                                    // Driver_Name
            driverPhone || '',                              // Driver_Phone
            plateNumber || '',                              // Plate_Number
            transportCompany || '',                         // Transport_Company
            new Date(),                                    // Last_Used
            1,                                             // Usage_Count
            driverId || '',                                // Driver_ID
            driverPhoto || '',                             // Driver_Photo
            driverAssist || '',                            // Driver_Assist
            assistPhone || '',                             // Assist_Phone
            driverIqama || ''                              // Driver_Iqama
        ];
        registrySheet.appendRow(newRowValues);
    }

    return { 
        status: "success", 
        message: "✅ تم تحديث سجل السائقين بنجاح.",
        driverName: driverName,
        updated: true
    };
}

/**
 * جلب بيانات التفويج لشركة عُمرَة وتاريخ محددين
 */
function getDispatchDataForCompany(companyName, date) {
  try {
    const allData = getDriverMergeData(date);
    return allData.filter(row => 
      (row.Umrah_Company || "").includes(companyName)
    );
  } catch (e) {
    return { error: e.toString() };
  }
}

/**
 * تأكيد استلام التفويج
 */
function confirmDispatchReceipt(companyName, date) {
  try {
    // هنا يمكنك تسجيل التأكيد في ورقة "Dispatch_Confirmations"
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let logSheet = ss.getSheetByName('Dispatch_Confirmations');
    if (!logSheet) {
      logSheet = ss.insertSheet('Dispatch_Confirmations');
      logSheet.appendRow(['التاريخ', 'شركة العمرة', 'الحدث', 'الوقت']);
    }
    logSheet.appendRow([date, companyName, 'تم التأكيد', new Date()]);
    return true;
  } catch (e) {
    throw e;
  }
}

/**
 * طلب تعديل في التفويج
 */
function requestDispatchModification(companyName, date, reason) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let logSheet = ss.getSheetByName('Dispatch_Modifications');
    if (!logSheet) {
      logSheet = ss.insertSheet('Dispatch_Modifications');
      logSheet.appendRow(['التاريخ', 'شركة العمرة', 'السبب', 'الوقت']);
    }
    logSheet.appendRow([date, companyName, reason, new Date()]);
    return true;
  } catch (e) {
    throw e;
  }
}

/**
 * إنشاء رابط ذكي لشركة العمرة وتاريخ محدد
 */
function generateDispatchLink(companyName, date) {
  try {
    // استخدم الرابط الثابت للتطبيق الويب (بدلاً من getService().getUrl())
    const baseUrl = "https://script.google.com/macros/s/AKfycbw0xlIVBArHC0F1IWPy57TOKz1Ts98pVx1K565P7Jf0H-pZBKGcSfZJ75bQrD2k2gPrfg/exec";
    return `${baseUrl}?c=${encodeURIComponent(companyName)}&d=${encodeURIComponent(date)}`;
  } catch (e) {
    throw new Error("فشل إنشاء الرابط: " + e.toString());
  }
}
/* ============================
   OCR & image helpers (delegates)
   ============================ */
function processPDF(base64Data) { try { return (typeof UmrahOpsCore !== 'undefined' && UmrahOpsCore.processPDF) ? UmrahOpsCore.processPDF(base64Data) : { error: 'processPDF not available' }; } catch(e){ return { error: e.toString() }; } }
function processImage(base64Data) { try { return (typeof UmrahOpsCore !== 'undefined' && UmrahOpsCore.processImage) ? UmrahOpsCore.processImage(base64Data) : { error: 'processImage not available' }; } catch(e){ return { error: e.toString() }; } }

/* ============================
   UI: Show Report Data Hub (من مشروع خارجي)
   ============================ */
function showReportDataHub() {
  try {
    const t = HtmlService.createTemplateFromFile('report_data_hub'); // اسم الملف كما هو
    const html = t.evaluate()
      .setWidth(1200)
      .setHeight(800)
      .setTitle('مركز العمليات الشامل - Data Hub');
    SpreadsheetApp.getUi().showModalDialog(html, '📊 مركز العمليات الشامل (Data Hub)');
  } catch (err) {
    SpreadsheetApp.getUi().alert("❌ خطأ: ملف report_data_hub.html غير موجود أو به مشكلة.\n" + err.message);
    Logger.log("showReportDataHub error: " + err.toString());
  }
}

/* ============================
   UI launcher: driver merge modal
   ============================ */
function showDriverMerge() {
  try {
    const t = HtmlService.createTemplateFromFile('driver_merge');
    const html = t.evaluate().setWidth(1200).setHeight(750);
    SpreadsheetApp.getUi().showModalDialog(html, '🧠 تعيين بيانات السائقين');
  } catch (err) {
    SpreadsheetApp.getUi().alert("ملف driver_merge.html غير موجود أو حدث خطأ عند عرضه: " + err);
    Logger.log("showDriverMerge error: " + err);
  }
}

// ========================================================================================
// ✅ الدالة الجديدة لطلب بيانات السائقين (Driver Request Card) - تبدأ من هنا
// ========================================================================================

/**
 * جلب بيانات التشغيلات المطلوبة لشركة نقل وتاريخ محدد (لطلب السائقين)
 * يتم تمرير اسم الشركة (companyName) وتاريخ التشغيل (selectedDate)
 */
function getDriverRequestData(companyName, selectedDate) {
  try {
    if (!companyName || !selectedDate) {
        Logger.log("getDriverRequestData: Missing companyName or selectedDate.");
        return [];
    }
    
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    // تأكد من أن اسم الورقة هو 'Main_Operations' أو الاسم الصحيح لديك
    const sheet = ss.getSheetByName('Main_Operations'); 
    if (!sheet) {
        Logger.log("getDriverRequestData: Sheet 'Main_Operations' not found.");
        return [];
    }
    
    const lastRow = sheet.getLastRow();
    // نبدأ من الصف 3 (START_ROW = 3 كما هو مستخدم في الدوال الأخرى)
    const START_ROW = 3; 
    if (lastRow < START_ROW) {
        return [];
    }
    
    // قراءة النطاق كاملاً. (نفترض 22 عمود)
    // النطاق يبدأ من الصف 3، ويحتوي على (lastRow - 2) صفاً.
    const range = sheet.getRange(START_ROW, 1, lastRow - (START_ROW - 1), 22); 
    const rows = range.getValues();
    
    // توحيد تنسيق التاريخ والشركة للبحث
    // التاريخ المدخل من الواجهة يكون بصيغة YYYY-MM-DD
    const targetDate = selectedDate.toString().trim(); // نستخدمها للمطابقة السريعة
    const targetCompany = companyName.toString().trim();
    
    const results = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      
      // 1. معالجة التاريخ من الورقة (نفترض أنه العمود رقم 2 / Index 1)
      let sheetDate = r[1];
      if (sheetDate instanceof Date) {
        // تحويل قيمة التاريخ في الورقة إلى تنسيق YYYY-MM-DD للمطابقة
        sheetDate = Utilities.formatDate(sheetDate, Session.getScriptTimeZone(), "yyyy-MM-dd"); 
      } else {
        // إذا كان نصاً، نقوم بمسح المسافات
        sheetDate = (sheetDate || "").toString().trim();
      }

      // 2. معالجة اسم شركة النقل (العمود رقم 14 / Index 13)
      const sheetCompany = (r[13] || "").toString().trim();
      
      // 3. التحقق من رقم التشغيل لضمان أن الصف ليس فارغاً (العمود 3 / Index 2)
      const opNumberCheck = (r[2] || "").toString().trim();


      // مطابقة التاريخ واسم الشركة ورقم التشغيل
      if (sheetDate === targetDate && sheetCompany === targetCompany && opNumberCheck !== "") {
        
        // جلب البيانات مع أسماء المفاتيح (Keys) المتطابقة مع دالة generateDriverRequestCard
        results.push({
          Operation_Number: opNumberCheck,                        // (عمود 3 / Index 2)
          Pax_Count: (r[4] || "").toString().trim(),             // عدد الركاب (عمود 5 / Index 4)
          From: (r[8] || "").toString().trim(),                  // من (عمود 9 / Index 8)
          To: (r[9] || "").toString().trim(),                    // إلى (عمود 10 / Index 9)
          Movement_Type: (r[7] || "").toString().trim(),         // نوع الحركة (عمود 8 / Index 7)
          Vehicle_Arrival_Time: formatTime24h(r[10]),            // وقت الوصول (عمود 11 / Index 10)
          Flight_Number_Time: (r[6] || "").toString().trim(),    // رقم الرحلة (عمود 7 / Index 6)
          Notes: (r[19] || "").toString().trim()                 // الملاحظات (عمود 20 / Index 19)
        });
      }
    }
    
    // يفضل فرز النتائج حسب وقت الوصول/التشغيل
    results.sort((a, b) => {
        if (a.Vehicle_Arrival_Time < b.Vehicle_Arrival_Time) return -1;
        if (a.Vehicle_Arrival_Time > b.Vehicle_Arrival_Time) return 1;
        return 0;
    });

    return results;
  } catch (e) {
    Logger.log("getDriverRequestData error: " + e.toString());
    return [];
  }
}

function getLiveDashboardData(token) {
    if (!token) return { error: 'التوكن مطلوب' };
    
    try {
        var v = Auth_verifyToken(token);
        if (v.status !== 'ok') return { error: 'غير مصرح به' };
    } catch (e) {
        if (!token || token === 'null' || token === 'undefined') {
            return { error: 'جلسة غير صالحة' };
        }
    }
    
    try {
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Main_Operations');
        if (!sheet) return { error: 'ورقة البيانات غير موجودة' };
        
        var values = sheet.getDataRange().getValues();
        if (values.length < 2) {
            return getEmptyDashboardData();
        }
        
        var headers = values[0];
        var data = values.slice(2);
        
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        // ✅ اليوم والغد (ككائنات Date)
        var now = new Date();
        var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        var tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        
        var todayTrips = 0;
        var tomorrowTrips = 0;
        var totalRecords = 0;
        var totalPax = 0;
        var totalAmount = 0;
        var completedTrips = 0;
        var activeDrivers = 0;
        var uniqueCompanies = new Set();
        var uniqueAgents = new Set();
        var alerts = [];
        
        // ✅ البيانات اليومية للرسم البياني
        var dailyData = {};
        for (var i = 6; i >= 0; i--) {
            var d = new Date(today);
            d.setDate(d.getDate() - i);
            var key = d.toISOString().split('T')[0];
            dailyData[key] = 0;
        }
        
        data.forEach(function(row, index) {
            // ✅ قراءة التاريخ (قد يكون كائن Date أو نص)
            var rawDate = row[colMap['Date']];
            var opNumber = (row[colMap['Operation_Number']] || '').toString().trim();
            
            // ✅ تجاهل الصف الأول (العناوين) أو الصفوف الفارغة
            if (!rawDate && !opNumber) return;
            
            totalRecords++;
            
            // ✅ تحويل التاريخ إلى كائن Date
            var tripDate = null;
            
            // ✅ إذا كان التاريخ كائن Date (كما في السجلات)
            if (rawDate instanceof Date) {
                tripDate = new Date(rawDate);
            }
            // ✅ إذا كان التاريخ نصاً
            else if (typeof rawDate === 'string') {
                var dateStr = rawDate.toString().trim();
                // محاولة تحويل النص إلى Date
                var parsed = new Date(dateStr);
                if (!isNaN(parsed.getTime())) {
                    tripDate = parsed;
                }
            }
            
            // ✅ إذا كان التاريخ صالحاً
            if (tripDate && !isNaN(tripDate.getTime())) {
                var tripDateOnly = new Date(tripDate.getFullYear(), tripDate.getMonth(), tripDate.getDate());
                var todayDateOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
                var tomorrowDateOnly = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate());
                
                // ✅ مقارنة التواريخ (بدون وقت)
                if (tripDateOnly.getTime() === todayDateOnly.getTime()) {
                    todayTrips++;
                }
                if (tripDateOnly.getTime() === tomorrowDateOnly.getTime()) {
                    tomorrowTrips++;
                }
                
                // ✅ البيانات اليومية للرسم البياني
                var dateKey = tripDateOnly.toISOString().split('T')[0];
                if (dailyData[dateKey] !== undefined) {
                    dailyData[dateKey]++;
                }
            }
            
            // ✅ الركاب والمبالغ
            var pax = parseInt(row[colMap['Pax_Count']]) || 0;
            var amount = parseFloat(row[colMap['Amount_SAR']]) || 0;
            totalPax += pax;
            totalAmount += amount;
            
            // ✅ حالة التنفيذ
            var status = (row[colMap['Execution_Status']] || '').toString().trim().toLowerCase();
            var isCompleted = status.includes('تم') || status.includes('منفذ') || status.includes('completed');
            if (isCompleted) completedTrips++;
            
            // ✅ السائقين النشطين
            var driver = (row[colMap['Main_Driver']] || '').toString().trim();
            if (driver && driver !== '' && driver !== 'TBA' && driver !== '---' && !isCompleted) {
                activeDrivers++;
            }
            
            // ✅ الشركات والوكلاء
            var transport = (row[colMap['Transport_Company']] || '').toString().trim();
            var umrah = (row[colMap['Umrah_Company']] || '').toString().trim();
            var agent = (row[colMap['Foreign_Agent']] || '').toString().trim();
            if (transport) uniqueCompanies.add(transport);
            if (umrah) uniqueCompanies.add(umrah);
            if (agent) uniqueAgents.add(agent);
            
            // ✅ التنبيهات
            var arrivalTime = (row[colMap['Vehicle_Arrival_Time']] || '').toString().trim();
            if (arrivalTime && arrivalTime !== '' && arrivalTime !== 'TBA' && arrivalTime !== '---' && !isCompleted && opNumber && tripDate) {
                var timeParts = arrivalTime.split(':');
                var tripDateTime = new Date(
                    tripDate.getFullYear(),
                    tripDate.getMonth(),
                    tripDate.getDate(),
                    parseInt(timeParts[0]) || 0,
                    parseInt(timeParts[1]) || 0
                );
                if (tripDateTime < now && tripDateTime.getTime() > 0) {
                    alerts.push({
                        type: 'alert-danger',
                        icon: '🔴',
                        message: '🚨 رحلة <strong>#' + opNumber + '</strong> متأخرة (الموعد: ' + arrivalTime + ')'
                    });
                }
            }
            
            if ((!driver || driver === '' || driver === 'TBA' || driver === '---') && !isCompleted && opNumber) {
                alerts.push({
                    type: 'alert-warning',
                    icon: '⚠️',
                    message: '⚠️ رحلة <strong>#' + opNumber + '</strong> بدون سائق'
                });
            }
        });
        
        if (alerts.length === 0) {
            alerts.push({
                type: 'alert-success',
                icon: '✅',
                message: '🎉 جميع الرحلات في حالة جيدة'
            });
        }
        
        // ✅ تحويل dailyData إلى مصفوفة
        var dailyChartData = [];
        var keys = Object.keys(dailyData).sort();
        keys.forEach(function(key) {
            var parts = key.split('-');
            dailyChartData.push({
                label: parts[1] + '/' + parts[2],
                value: dailyData[key]
            });
        });
        
        // ✅ أنواع الحركة
        var typeCounts = { 'وصول': 0, 'مغادرة': 0, 'مزارات': 0, 'بين المدن': 0, 'أخرى': 0 };
        data.forEach(function(row) {
            var type = (row[colMap['Movement_Type']] || '').toString().trim();
            if (type.includes('وصول')) typeCounts['وصول']++;
            else if (type.includes('مغادرة')) typeCounts['مغادرة']++;
            else if (type.includes('مزارات')) typeCounts['مزارات']++;
            else if (type.includes('بين المدن')) typeCounts['بين المدن']++;
            else typeCounts['أخرى']++;
        });
        
        var typeData = [];
        Object.keys(typeCounts).forEach(function(key) {
            if (typeCounts[key] > 0) {
                typeData.push({ label: key, value: typeCounts[key] });
            }
        });
        if (typeData.length === 0) {
            typeData = [
                { label: 'وصول', value: 30 },
                { label: 'مغادرة', value: 25 },
                { label: 'مزارات', value: 20 },
                { label: 'بين المدن', value: 15 },
                { label: 'أخرى', value: 10 }
            ];
        }
        
        return {
            todayTrips: todayTrips,
            tomorrowTrips: tomorrowTrips,
            totalRecords: totalRecords,
            totalPax: totalPax,
            totalAmount: totalAmount,
            completedTrips: completedTrips,
            activeDrivers: activeDrivers,
            uniqueCompanies: uniqueCompanies.size,
            uniqueAgents: uniqueAgents.size,
            completionRate: totalRecords > 0 ? Math.round((completedTrips / totalRecords) * 100) : 0,
            alerts: alerts.slice(0, 20),
            dailyData: dailyChartData,
            typeData: typeData
        };
        
    } catch (e) {
        return { error: 'خطأ في الخادم: ' + e.toString() };
    }
}

function getEmptyDashboardData() {
    return {
        todayTrips: 0,
        tomorrowTrips: 0,
        totalRecords: 0,
        totalPax: 0,
        totalAmount: 0,
        completedTrips: 0,
        activeDrivers: 0,
        uniqueCompanies: 0,
        uniqueAgents: 0,
        completionRate: 0,
        alerts: [{ type: 'alert-info', icon: 'ℹ️', message: 'لا توجد بيانات' }],
        dailyData: [],
        typeData: []
    };
}


function getMovementsByTransportCompany(transportCompany) {
  // 1. التأكد من وجود قيمة للفلترة
  if (!transportCompany) {
    throw new Error("يجب تحديد اسم شركة النقل للفلترة.");
  }
  
  try {
    // 2. جلب جميع حركات البيانات
    // (نفترض أن لديك دالة UmrahOpsCore.getAllMovementsData() التي تجلب البيانات كـ Array of Objects)
    // 💡 إذا لم تكن هذه الدالة موجودة، استبدلها بدالة قراءة البيانات من جدول 'العمليات' الخاص بك.
    const allMovements = UmrahOpsCore.getAllMovementsData(); 
    
    // 3. تصفية البيانات بناءً على عمود 'Transport_Company'
    const filteredMovements = allMovements.filter(movement => {
      // التأكد من أن حقل 'Transport_Company' في كل صف يتطابق مع القيمة المرسلة
      return movement['Transport_Company'] === transportCompany;
    });
    
    // 4. إرجاع البيانات المفلترة أو مصفوفة فارغة
    return filteredMovements;
    
  } catch (e) {
    Logger.log("Error in getMovementsByTransportCompany: " + e.toString());
    // إطلاق خطأ للواجهة ليعرضه withFailureHandler
    throw new Error("فشل جلب بيانات الشركة المطلوبة: " + e.message);
  }
}


/**
 * ✅ دالة التحقق من المستخدمين عبر ورقة "Users"
 */



/**
 * 💡 وظيفة جديدة: جلب رابط التطبيق المنشور
 * هذه الدالة ضرورية للصفحة الرئيسية لتعرف أين تبحث عن صفحاتها الفرعية.
 */
/**
 * 💡 وظيفة جديدة: جلب رابط التطبيق المنشور الحالي كاملاً (/exec)
 */
function getDeployedUrl() {
  return ScriptApp.getService().getUrl();
}
function setDeployedUrl() {
  var url = ScriptApp.getService().getUrl();
  return url;
}

// =========================================================
// ✅ [أ] دالة الخادم لإنشاء بطاقة طلب خدمة نقل (معروضة كنافذة)
// =========================================================
/**
 * تجلب بيانات مجموعة معينة وتنشئ كود HTML لبطاقة طلب النقل
 * @param {string} groupNumber رقم المجموعة المطلوب طباعتها
 * @returns {GoogleAppsScript.HTML.HtmlOutput} كائن HTML لعرض البطاقة
 */
function generateTransportCardFull(groupNumber) {
    if (!groupNumber) {
        // إذا كان رقم المجموعة غير متوفر، نطلق خطأ
        throw new Error('رقم المجموعة غير متوفر للطباعة.');
    }

    try {
        // 💡 الخطوة 1: استدعاء دالة جلب البيانات الخاصة بالمجموعة
        // نفترض أن لديك دالة UmrahOpsCore.getGroupMovementsData(groupNumber) أو ما شابه
        // إذا لم تكن هذه الدالة موجودة، يجب عليك استخدام دالة جلب البيانات الشاملة ثم تصفيتها برقم المجموعة
        const movements = UmrahOpsCore.getGroupMovementsData(groupNumber); 
        
        if (!movements || movements.length === 0) {
            throw new Error(`لا توجد تحركات مسجلة للمجموعة رقم ${groupNumber}.`);
        }

        // 💡 الخطوة 2: استخلاص البيانات الأساسية لعنوان البطاقة
        const firstRecord = movements[0];
        const opNo = firstRecord['Operation_Number'] || '---';
        const groupNo = firstRecord['Group_Number'] || groupNumber;
        const umrahCo = firstRecord['Umrah_Company'] || '';
        const agent = firstRecord['Foreign_Agent'] || '';
        const paxCount = firstRecord['Pax_Count'] || '-';
        let rawDate = firstRecord['Date'] || '';
        let dateForFile = rawDate.toString().replace(/-/g, '/').trim();
        const fileName = `تشغيل ${opNo} وصول ${dateForFile} ${umrahCo} ${agent} ${groupNo}`;

        // ... (هنا يتم بناء الرسالة الرسمية وكود HTML كما هو موجود في دالتك)
        // **ملاحظة:** يجب أن تضع الجزء الخاص بـ `const officialMessage = \`...\`` وجزء بناء جدول `tableRows`
        // **داخل** هذه الدالة لتجنب أي أخطاء.

        // مثال بسيط لجزء بناء صفوف الجدول (يجب استبداله بكودك الفعلي)
        let tableRows = '';
        movements.forEach(r => {
            const flightInfo = r.Flight_Number_Time || '---';
            const busCount = r.Buses_Needed || '0';
            tableRows += `
                <tr>
                    <td>${r.Operation_Number || '---'}</td>
                    <td>${r.Date || '---'}</td>
                    <td>${r.From || '---'}</td>
                    <td>${r.To || '---'}</td>
                    <td>${r.Movement_Type || '---'}</td>
                    <td>${r.Vehicle_Arrival_Time || 'N/A'}</td>
                    <td>${flightInfo}</td>
                    <td>${r.Notes || ''}</td>
                </tr>
            `;
        });
        
        // 💡 الخطوة 3: إنشاء كائن HTML (يجب أن يتم استبداله بكامل كود HTML الموجود في دالتك)
        const htmlTemplate = `
            <!DOCTYPE html>
            <html>
            <head>
                <base target="_top">
                <title>${fileName}</title>
                </head>
            <body>
                <div class="paper">
                    <table>
                        <tbody>
                            ${tableRows}
                        </tbody>
                    </table>

                    </div>
                <script>
                    // لضمان عمل الطباعة التلقائية (نقلناها إلى الخادم)
                    setTimeout(function(){ window.print(); }, 1000); 
                </script>
            </body>
            </html>
        `;

        // 💡 الخطوة 4: إرجاع كائن HTML ليعرض في نافذة جديدة
        return HtmlService.createHtmlOutput(htmlTemplate)
            .setSandboxMode(HtmlService.SandboxMode.IFRAME)
            .setWidth(900)
            .setHeight(800); // يمكن تعديل الأبعاد حسب الحاجة

    } catch (e) {
        Logger.log('Error in generateTransportCardFull: ' + e.message);
        throw new Error('فشل في إعداد البطاقة: ' + e.message);
    }
}
/**
 * جلب البيانات ضمن نطاق زمني قابل للتخصيص (افتراضي: ±14 يومًا)
 * @param {number} daysBefore - عدد الأيام قبل اليوم (افتراضي: 14)
 * @param {number} daysAfter - عدد الأيام بعد اليوم (افتراضي: 14)
 */
function getOperationsDefaultData(daysBefore = 14, daysAfter = 14) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return [];
    const lastRow = sheet.getLastRow();
    if (lastRow < 3) return [];
    const range = sheet.getRange(3, 1, lastRow - 2, 22);
    const rows = range.getValues();

    // تحديد النطاق الزمني
    const today = new Date();
    const startDate = new Date(today);
    startDate.setDate(today.getDate() - daysBefore);
    startDate.setHours(0, 0, 0, 0);
    
    const endDate = new Date(today);
    endDate.setDate(today.getDate() + daysAfter);
    endDate.setHours(23, 59, 59, 999);

    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      let sheetDate = r[1];
      let dateObj = null;

      if (sheetDate instanceof Date) {
        dateObj = sheetDate;
      } else {
        const str = (sheetDate || "").toString().trim().replace(/-/g, '/');
        if (/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(str)) {
          dateObj = new Date(str);
        }
      }

      if (dateObj && dateObj >= startDate && dateObj <= endDate) {
        let displayDate = Utilities.formatDate(dateObj, Session.getScriptTimeZone(), "yyyy/MM/dd");
        out.push({
          Movement_Key: (r[0] || "").toString().trim(),
          Date: displayDate,
          Operation_Number: (r[2] || "").toString().trim(),
          Group_Number: (r[3] || "").toString().trim(),
          Pax_Count: (r[4] || "").toString().trim(),
          Buses_Needed: (r[5] || "").toString().trim(),
          Flight_Number_Time: (r[6] || "").toString().trim(),
          Movement_Type: (r[7] || "").toString().trim(),
          From: (r[8] || "").toString().trim(),
          To: (r[9] || "").toString().trim(),
          Vehicle_Arrival_Time: formatTime24h(r[10]),
          Foreign_Agent: (r[11] || "").toString().trim(),
          Umrah_Company: (r[12] || "").toString().trim(),
          Transport_Company: (r[13] || "").toString().trim(),
          Main_Driver: (r[14] || "").toString().replace(/[\r\n\t]+/g, " ").trim(),
          Plate_Number: (r[15] || "").toString().trim(),
          Main_Transport_Company: (r[16] || "").toString().trim(),
          Amount_SAR: (r[17] || "").toString().trim(),
          Payment_Status: (r[18] || "").toString().trim(),
          Notes: (r[19] || "").toString().trim(),
          Execution_Status: (r[20] || "").toString().trim(),
          Group_Leader_Mobile: (r[21] || "").toString().trim()
        });
      }
    }

    // الترتيب حسب التاريخ ثم الوقت
    out.sort((a, b) => {
      if (a.Date !== b.Date) return a.Date.localeCompare(b.Date);
      return (a.Vehicle_Arrival_Time || "").localeCompare(b.Vehicle_Arrival_Time || "");
    });
    return out;
  } catch (e) {
    return { error: "❌ " + e.toString() };
  }
}
/**
 * تعالج حدث التغيير في حقول الجدول لإرسال التحديث للخادم فورياً.
 * يتم ربطها لاحقاً بحدث 'change' للجدول.
 * @param {HTMLElement} element - العنصر الذي تم تغييره.
 * @param {string} opNumber - رقم التشغيل (المفتاح الرئيسي).
 * @param {string} fieldName - اسم الحقل الذي تم تعديله (مثل 'Main_Driver').
 */
function handleInlineEdit(element, opNumber, fieldName) {
    const newValue = element.value.trim();
    if (!opNumber || !fieldName) {
        showStatus('⚠️ خطأ في معلمات الحفظ.', 'error');
        return;
    }

    // 1. تحديد الحقول التي سيتم إرسالها (لتجنب إرسال كل بيانات الجدول)
    const row = element.closest('tr');
    const payload = {
        Operation_Number: opNumber,
        // إرسال جميع القيم المحدثة من الصف لضمان الدقة
        Transport_Company: row.querySelector('[data-field="Transport_Company"]').value,
        Main_Driver: row.querySelector('[data-field="Main_Driver"]').value,
        Plate_Number: row.querySelector('[data-field="Plate_Number"]').value,
        Main_Transport_Company: row.querySelector('[data-field="Main_Transport_Company"]').value
    };
    
    // 2. تلوين العنصر أثناء الحفظ
    element.classList.add('saving');
    showStatus(`جاري حفظ ${fieldName} لرقم التشغيل ${opNumber}...`, 'warning');

    // 3. استدعاء دالة الخادم
    google.script.run
        .withSuccessHandler(function(response) {
            element.classList.remove('saving');
            if (response.status === 'success') {
                showStatus('✅ تم الحفظ بنجاح.', 'success');
                // لا نحتاج لـ fetchResults() هنا، البيانات موجودة
            } else {
                showStatus('❌ فشل الحفظ: ' + response.message, 'error');
            }
        })
        .withFailureHandler(function(err) {
            element.classList.remove('saving');
            showStatus('❌ خطأ اتصال بالخادم: ' + err, 'error');
        })
        .saveDriverMergeUpdate(payload);
}
/**
 * جلب معرف المشروع (Script ID) لاستخدامه في الروابط
 */
function getScriptId() {
  return ScriptApp.getScriptId();
}
/**
 * 📊 جلب بيانات جميع القوائم المنسدلة من ورقة 'Lists'
 * @returns {object} كائن يحتوي على اسم العمود وقائمة قيمه
 */
/**
 * 📊 جلب بيانات جميع القوائم المنسدلة وبيانات الإعدادات من ورقة 'Lists'
 * @returns {object} كائن يحتوي على القوائم البسيطة (lists) وبيانات الإعدادات (settings)
 */
// ✅ دالة جلب البيانات (الأعمدة التي حددتها أنت فقط)
function getAllListsData() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
  if (!sheet) return { lists: {}, settings: [] };

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2) return { lists: {}, settings: [] };

  // جلب كل البيانات مرة واحدة للسرعة
  const data = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = data[0]; // الصف الأول عناوين
  const rows = data.slice(1); // باقي الصفوف بيانات

  const result = { lists: {}, settings: [] };

  // 1. تحديد أعمدة القوائم البسيطة
  const simpleCols = ['Locations', 'Agents', 'Umrah_Companies', 'Transport_Companies', 'Movement_Types', 'Payment_Status', 'Execution_Status'];
  
  simpleCols.forEach(name => {
    const idx = headers.indexOf(name);
    if (idx > -1) {
      // نجمع القيم غير الفارغة ونحولها لنص
      result.lists[name] = rows.map(r => r[idx]).filter(String);
    }
  });

  // 2. تحديد أعمدة الإعدادات (Settings)
  const keyIdx = headers.indexOf('Settings_Key');
  const valIdx = headers.indexOf('Settings_Value');
  const descIdx = headers.indexOf('الوصف'); // أو Description حسب ملفك

  if (keyIdx > -1) {
    rows.forEach((r, i) => {
      if (r[keyIdx]) { // إذا وجد مفتاح
        result.settings.push({
          key: r[keyIdx],
          value: r[valIdx] || '',
          description: (descIdx > -1 ? r[descIdx] : '') || '',
          rowNum: i + 2
        });
      }
    });
  }

  return result;
}
/**
 * 💾 حفظ عنصر جديد إلى القائمة المحددة في ورقة 'Lists'
 * @param {string} columnHeader - اسم العمود/القائمة
 * @param {string} newItem - العنصر الجديد للإضافة
 */
function addNewListItem(columnHeader, newItem) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
  if (!sheet) {
    return { status: "error", message: "ورقة 'Lists' غير موجودة." };
  }

  const newItemTrimmed = (newItem || '').toString().trim();
  if (!newItemTrimmed) {
    return { status: "error", message: "لا يمكن إضافة قيمة فارغة." };
  }
  
  // جلب العناوين لتحديد فهرس العمود
  const sheetHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const colIndex = sheetHeaders.indexOf(columnHeader); 

  if (colIndex === -1) {
    return { status: "error", message: `اسم العمود '${columnHeader}' غير موجود في ورقة Lists.` };
  }
  
  const sheetColIndex = colIndex + 1; // فهرس العمود يبدأ من 1 في Sheet API

  // البحث عن أول صف فارغ في هذا العمود (بدءًا من الصف 2)
  const lastRow = sheet.getLastRow();
  let firstEmptyRow = lastRow + 1;
  
  if (lastRow >= 2) {
    const data = sheet.getRange(2, sheetColIndex, lastRow - 1, 1).getValues();
    for (let r = 0; r < data.length; r++) {
      if (!data[r][0] || data[r][0].toString().trim() === "") {
        firstEmptyRow = r + 2; // r يبدأ من 0، والصف يبدأ من 2
        break;
      }
    }
  } else {
    firstEmptyRow = 2; // إذا كانت الورقة فارغة بالكامل، ابدأ من الصف 2
  }
  
  // إضافة القيمة الجديدة
  sheet.getRange(firstEmptyRow, sheetColIndex).setValue(newItemTrimmed);
  
  return { status: "success", message: `تم إضافة ${newItemTrimmed} إلى قائمة ${columnHeader} بنجاح.` };
}

/**
 * ⚙️ حفظ أو تحديث إعداد (Settings Key/Value/Description) في ورقة 'Lists'
 * @param {object} payload - يحتوي على key, value, description
 * @param {number} payload.rowNum - رقم الصف للتحديث. إذا كان 0 أو مفقودًا، يتم الإضافة.
 * @param {string} payload.key - مفتاح الإعداد (Settings_Key)
 * @param {string} payload.value - قيمة الإعداد (Settings_Value)
 * @param {string} payload.description - الوصف (الوصف)
 */
function saveSettingItem(payload) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
  if (!sheet) {
    return { status: "error", message: "ورقة 'Lists' غير موجودة." };
  }

  const { rowNum: targetRowNum, key, value, description } = payload;
  const keyTrimmed = (key || '').toString().trim();

  if (!keyTrimmed) {
    return { status: "error", message: "يجب تحديد مفتاح الإعداد (Settings_Key)." };
  }

  const sheetHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  
  const keyIndex = sheetHeaders.indexOf('Settings_Key');
  const valueIndex = sheetHeaders.indexOf('Settings_Value');
  const descIndex = sheetHeaders.indexOf('الوصف');

  if (keyIndex === -1 || valueIndex === -1 || descIndex === -1) {
    return { status: "error", message: "أعمدة الإعدادات (Settings_Key, Settings_Value, الوصف) غير موجودة." };
  }

  // نحتاج إلى 3 أعمدة متجاورة لتسهيل التحديث: نجد أول فهرس ثم نستخدم setValues لثلاثة أعمدة متتالية
  const startColIndex = Math.min(keyIndex, valueIndex, descIndex);
  const colIndexes = [keyIndex + 1, valueIndex + 1, descIndex + 1]; // 1-based index
  const newValues = [keyTrimmed, (value || '').toString().trim(), (description || '').toString().trim()];
  let finalRowNum = targetRowNum;
  let action = "إضافة";

  // 1. إذا كان rowNum موجودًا وصحيحًا، قم بالتحديث
  if (targetRowNum && targetRowNum > 1) {
    // نجلب البيانات من الأعمدة الثلاثة للتأكد من أننا نحدث الصف الصحيح
    const range = sheet.getRange(targetRowNum, startColIndex + 1, 1, 3);
    // نقوم بتحديد القيم المراد تحديثها بناءً على الفهارس الفعلية
    const valuesToUpdate = [];
    valuesToUpdate[keyIndex - startColIndex] = keyTrimmed;
    valuesToUpdate[valueIndex - startColIndex] = (value || '').toString().trim();
    valuesToUpdate[descIndex - startColIndex] = (description || '').toString().trim();
    
    range.setValues([valuesToUpdate]);
    action = "تحديث";
  } 
  
  // 2. إذا لم يكن تحديثًا (أو إذا فشل التحديث)، قم بالإضافة
  if (!finalRowNum || finalRowNum <= 1) {
    action = "إضافة";
    const lastRow = sheet.getLastRow();
    
    // منع تكرار المفتاح عند الإضافة
    const existingSettings = getAllListsData().settings;
    if (existingSettings.some(s => s.key.toLowerCase() === keyTrimmed.toLowerCase())) {
        return { status: "error", message: `مفتاح الإعداد '${keyTrimmed}' موجود بالفعل. يرجى التعديل عليه أو استخدام مفتاح جديد.` };
    }
    
    // البحث عن أول صف فارغ في عمود Settings_Key
    let firstEmptyRow = lastRow + 1;
    if (lastRow >= 2) {
      const keyColData = sheet.getRange(2, keyIndex + 1, lastRow - 1, 1).getValues();
      for (let r = 0; r < keyColData.length; r++) {
        if (!keyColData[r][0] || keyColData[r][0].toString().trim() === "") {
          firstEmptyRow = r + 2; 
          break;
        }
      }
    } else {
      firstEmptyRow = 2; // إذا كانت الورقة فارغة بالكامل
    }
    
    finalRowNum = firstEmptyRow;
    
    // إضافة القيمة الجديدة
    const valuesToInsert = [];
    valuesToInsert[keyIndex - startColIndex] = keyTrimmed;
    valuesToInsert[valueIndex - startColIndex] = (value || '').toString().trim();
    valuesToInsert[descIndex - startColIndex] = (description || '').toString().trim();
    
    sheet.getRange(finalRowNum, startColIndex + 1, 1, 3).setValues([valuesToInsert]);
  }

  return { 
    status: "success", 
    message: `تم ${action} الإعداد '${keyTrimmed}' بنجاح.`,
    rowNum: finalRowNum // إرجاع رقم الصف لتحديث الواجهة الأمامية
  };
}

// =======================================================
// ✅ دالة عرض مدير القوائم كحوار في Code.gs
// =======================================================
function showListsManagerModal() {
  const htmlOutput = HtmlService.createTemplateFromFile('lists_manager')
    .evaluate()
    .setWidth(800) // يمكنك تغيير العرض حسب الحاجة
    .setHeight(500); // يمكنك تغيير الارتفاع حسب الحاجة
    
  SpreadsheetApp.getUi().showModalDialog(htmlOutput, '🛅 مدير القوائم الشامل');
}

// =======================================================
// ✅ دالة المشرف (تستخدم نفس منطق saveInlineEdit المضمون)
// =======================================================
function executeSupervisorAction(payload) {
  const SUPERVISOR_PIN = "7788"; // كود المشرف

  try {
    // 1. التحقق من الرمز
    if (String(payload.pin).trim() !== SUPERVISOR_PIN) {
      return { status: 'error', message: '⛔ كود المشرف غير صحيح!' };
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Main_Operations');
    
    // استخدام نفس معالجة البيانات الموجودة في saveInlineEdit
    const opNumber = String(payload.opNumber).trim();
    const targetDate = String(payload.tripDate).replace(/-/g, '/').trim();

    const data = sheet.getDataRange().getValues();
    let rowIndex = -1;

    // ✅ نفس خوارزمية البحث العكسي الموجودة في saveInlineEdit (الأكثر دقة)
    // نبدأ من آخر صف صعوداً
    for (let i = data.length - 1; i >= 2; i--) {
      const rowOp = String(data[i][2]).trim(); // العمود C
      
      if (rowOp === opNumber) {
        // معالجة التاريخ بنفس الطريقة المضمونة
        let rowDate = data[i][1]; // العمود B
        if (rowDate instanceof Date) {
           rowDate = Utilities.formatDate(rowDate, Session.getScriptTimeZone(), "yyyy/MM/dd");
        } else {
           rowDate = String(rowDate).replace(/-/g, '/').trim();
        }
        
        if (rowDate === targetDate) {
          rowIndex = i + 1; // وجدنا الصف!
          break;
        }
      }
    }

    if (rowIndex === -1) {
      return { status: 'error', message: `لم يتم العثور على الرحلة ${opNumber} بتاريخ ${targetDate}` };
    }

    // 2. التنفيذ
    if (payload.action === 'delete') {
      // أرشفة
      let archive = ss.getSheetByName('Archive_Operations');
      if (!archive) { 
          archive = ss.insertSheet('Archive_Operations');
          archive.appendRow(sheet.getRange("A1:V1").getValues()[0]); // نسخ العناوين
      }
      archive.appendRow(sheet.getRange(rowIndex, 1, 1, 22).getValues()[0]);
      
      // حذف
      sheet.deleteRow(rowIndex);
      return { status: 'success', message: '✅ تم الحذف والأرشفة بنجاح.' };
    } 
    
    else if (payload.action === 'changeDate') {
      const newDate = payload.value;
      sheet.getRange(rowIndex, 2).setValue(newDate);
      return { status: 'success', message: '✅ تم تعديل التاريخ بنجاح.' };
    }

    return { status: 'error', message: 'إجراء غير معروف.' };

  } catch (e) {
    return { status: 'error', message: 'خطأ: ' + e.toString() };
  }
}
// دالة مساعدة للتوجيه (لضمان عمل الاستدعاء القديم)
function executeSupervisedAction(p) { return executeSupervisorAction(p); }

/**
 * ♻️ جلب بيانات سلة المحذوفات (الأرشيف)
 */
function getArchivedOperations() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const archiveSheet = ss.getSheetByName('Archive_Operations');
    if (!archiveSheet) return [];

    const lastRow = archiveSheet.getLastRow();
    if (lastRow < 3) return []; // لا توجد بيانات

    const data = archiveSheet.getRange(3, 1, lastRow - 2, 22).getValues();
    
    // إرجاع البيانات بتنسيق مفهوم للواجهة
    return data.map(r => ({
      Date: (r[1] instanceof Date) ? Utilities.formatDate(r[1], Session.getScriptTimeZone(), "yyyy/MM/dd") : r[1],
      Operation_Number: r[2],
      From: r[8],
      To: r[9],
      Agent: r[11]
    }));
  } catch (e) {
    return { error: e.toString() };
  }
}

/**
 * 🚀 استعادة رحلة من الأرشيف إلى مركز العمليات
 */
function restoreFromArchive(opNumber, tripDate) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const mainSheet = ss.getSheetByName('Main_Operations');
    const archiveSheet = ss.getSheetByName('Archive_Operations');
    
    const data = archiveSheet.getDataRange().getValues();
    const targetDate = tripDate.replace(/-/g, '/');
    let rowIdx = -1;

    // البحث في الأرشيف
    for (let i = 2; i < data.length; i++) {
      let rDate = (data[i][1] instanceof Date) ? Utilities.formatDate(data[i][1], Session.getScriptTimeZone(), "yyyy/MM/dd") : String(data[i][1]).replace(/-/g, '/');
      if (String(data[i][2]) === String(opNumber) && rDate === targetDate) {
        rowIdx = i + 1;
        break;
      }
    }

    if (rowIdx === -1) return { status: 'error', message: 'لم يتم العثور على السجل في الأرشيف.' };

    // نقل السجل للرئيسية
    const rowContent = archiveSheet.getRange(rowIdx, 1, 1, 22).getValues();
    mainSheet.appendRow(rowContent[0]);
    
    // حذف من الأرشيف
    archiveSheet.deleteRow(rowIdx);
    
    return { status: 'success', message: `✅ تم استعادة الرحلة رقم ${opNumber} بنجاح.` };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}
/**
 * ✅ جلب قائمة المستخدمين بترميز الألوان الصحيح
 */
function getUsersList() {
  const ss = SpreadsheetApp.getActive();
  const sheet = ss.getSheetByName("Users");
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const data = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
  return data.map((r, i) => ({
    email: String(r[0] || ""),
    role: String(r[2] || ""),
    active: String(r[3] || "").trim().toLowerCase(), // ستكون active أو blocked
    notes: String(r[4] || ""),
    rowIdx: i + 2
  }));
}

/**
 * 🚫 تحديث الحالة باستخدام المسميات الجديدة (active / blocked)
 */
function toggleUserStatus(rowIdx, shouldEnable) {
  const sheet = SpreadsheetApp.getActive().getSheetByName("Users");
  const statusValue = shouldEnable ? "active" : "blocked"; 
  sheet.getRange(rowIdx, 4).setValue(statusValue); 
  return { success: true, message: `تم تحديث الحالة إلى ${statusValue}` };
}
/**
 * 📊 الدالة المخصصة لجلب بيانات مركز العمليات (مع دعم نطاق التاريخ)
 * تستخدم نفس منطق جلب الأعمدة من دالة getDriverMergeData لضمان التوافق.
 * @param {string} startDateString - تاريخ البداية (YYYY-MM-DD)
 * @param {string} endDateString - تاريخ النهاية (YYYY-MM-DD)
 */
function loadMainOperationsData(startDateString, endDateString) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return { data: [], error: 'Main_Operations sheet not found' };

    const lastRow = sheet.getLastRow();
    if (lastRow < 3) return { data: [] };

    // نطاق البيانات من الصف 3 إلى النهاية، 22 عمودًا (A إلى V)
    const range = sheet.getRange(3, 1, lastRow - 2, 22); 
    const rows = range.getValues();

    // تحضير تواريخ التصفية (نطاق الـ 4 أسابيع)
    const startDate = new Date(startDateString);
    startDate.setHours(0, 0, 0, 0); 
    const endDate = new Date(endDateString);
    endDate.setHours(23, 59, 59, 999); 

    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      
      let sheetDate = r[1]; // التاريخ في العمود B (الفهرس 1)
      let tripDate = sheetDate instanceof Date ? sheetDate : new Date(sheetDate);

      if (isNaN(tripDate.getTime())) continue; // تجاهل الصفوف بدون تاريخ صالح

      // منطق التصفية حسب نطاق التاريخ
      const isWithinRange = tripDate.getTime() >= startDate.getTime() && tripDate.getTime() <= endDate.getTime();
      
      if (isWithinRange) {
        // تنسيق التاريخ ليكون موحدًا
        let formattedDate = tripDate instanceof Date ? Utilities.formatDate(tripDate, Session.getScriptTimeZone(), "yyyy/MM/dd") : String(tripDate).replace(/-/g, '/');

        out.push({
          // المرجع: العمود A = الفهرس 0، B = 1، ... V = 21
          Row: i + 3, // الصف الفعلي في الورقة
          Movement_Key:           (r[0]  || "").toString().trim(),
          Date:                 formattedDate, // ← نص موحد
          Operation_Number:     (r[2]  || "").toString().trim(),
          Group_Number:         (r[3]  || "").toString().trim(),
          Pax_Count:            (r[4]  || "").toString().trim(),
          Buses_Needed:         (r[5]  || "").toString().trim(),
          Flight_Number_Time:   (r[6]  || "").toString().trim(), 
          Movement_Type:        (r[7]  || "").toString().trim(),
          From:                 (r[8]  || "").toString().trim(),
          To:                   (r[9]  || "").toString().trim(),
          Vehicle_Arrival_Time: formatTime24h(r[10]), // تفترض وجود هذه الدالة
          Foreign_Agent:        (r[11] || "").toString().trim(),
          Umrah_Company:        (r[12] || "").toString().trim(),
          Transport_Company:    (r[13] || "").toString().trim(),
          Main_Driver:          (r[14] || "").toString().replace(/[\r\n\t]+/g, " ").trim(),
          Plate_Number:         (r[15] || "").toString().trim(),
          Main_Transport_Company: (r[16] || "").toString().trim(),
          Amount_SAR:           (r[17] || "").toString().trim(),
          Payment_Status:       (r[18] || "").toString().trim(),
          Notes:                (r[19] || "").toString().trim(),
          Execution_Status:     (r[20] || "").toString().trim(),
          Group_Leader_Mobile:  (r[21] || "").toString().trim()
        });
      }
    }
    return { data: out };
  } catch(e) {
    Logger.log("loadMainOperationsData error: " + e.toString());
    return { data: [], error: e.toString() };
  }
}
/**
 * بوابة أمنية لجلب المتغيرات الحرجة
 * تُستخدم بدلًا من <?!= ... ?> لتجنب أخطاء التحميل
 */
function getSecurityContext() {
  if (!Session.getActiveUser().getEmail().includes('@skytouch.com')) {
  return { authToken: 'blocked', webAppUrl: '' };
  }
  return {
    authToken: getCurrentAuthToken(), // دالة موجودة لديك
    webAppUrl: ScriptApp.getService().getUrl()
  };
}
/**
 * دالة آمنة لجلب مؤشرات الأداء الجديدة
 * (هذه الدالة بديلة عن جميع الدوال القديمة للمؤشرات)
 */
function getSmartKpiData(dateValue) {
  try {
    const data = getDriverMergeData(dateValue) || [];
    const totalTrips = data.length;
    
    const unassignedTrips = data.filter(r => 
      !r.Main_Driver || r.Main_Driver.trim() === "" || 
      !r.Plate_Number || r.Plate_Number.trim() === ""
    ).length;
    
    const onTimeCount = data.filter(r => 
      r.Execution_Status && r.Execution_Status.includes('تم التنفيذ')
    ).length;
    
    const onTimePerformance = totalTrips > 0 ? 
      Math.round((onTimeCount / totalTrips) * 100) : 0;
    
    return {
      totalTrips,
      unassignedTrips,
      onTimePerformance
    };
  } catch (e) {
    return { totalTrips: 0, unassignedTrips: 0, onTimePerformance: 0 };
  }
}

// =======================================================
// ✅ دالة إضافة الرحلات إلى تقويم جوجل
// =======================================================

/**
 * إنشاء أحداث في تقويم جوجل للرحلات المحددة
 * @param {Array} trips - مصفوفة من الرحلات المختارة
 * @returns {Object} - نتيجة العملية (عدد الأحداث المنشأة، الأخطاء)
 */
// =======================================================
// ✅ دالة إضافة الرحلات إلى تقويم جوجل (النسخة المحسّنة)
// =======================================================

function addTripsToCalendar(trips) {
  try {
    // ✅ للتتبع
    Logger.log('🔍 addTripsToCalendar - عدد الرحلات المستلمة: ' + (trips ? trips.length : 0));
    
    if (!trips || trips.length === 0) {
      return { success: false, message: '⚠️ لم يتم تحديد أي رحلات.' };
    }

    // 1. الحصول على التقويم المخصص "عمليات العمرة"
    var calendar = getOrCreateCalendar('عمليات العمرة');
    if (!calendar) {
      return { success: false, message: '❌ فشل الوصول إلى التقويم.' };
    }

    var createdCount = 0;
    var errors = [];
    var errorDetails = [];

    // 2. إنشاء حدث لكل رحلة
    trips.forEach(function(trip, index) {
      try {
        Logger.log('🔍 معالجة الرحلة رقم ' + (index + 1) + ': ' + JSON.stringify(trip));
        
        // ✅ التحقق من وجود البيانات الأساسية
        if (!trip.Operation_Number) {
          errors.push('⚠️ الرحلة رقم ' + (index + 1) + ' لا تحتوي على رقم تشغيل');
          return;
        }
        
        // تحويل التاريخ والوقت إلى كائن Date
        var dateStr = trip.Date ? trip.Date.replace(/\//g, '-') : '';
        var timeStr = trip.Vehicle_Arrival_Time || '12:00';
        
        Logger.log('📅 التاريخ: ' + dateStr + ', ⏰ الوقت: ' + timeStr);
        
        // ✅ التحقق من وجود تاريخ صحيح
        if (!dateStr || dateStr === '') {
          errors.push('⚠️ الرحلة ' + trip.Operation_Number + ' لا تحتوي على تاريخ صحيح');
          return;
        }
        
        // ✅ إنشاء تاريخ البدء بطريقة آمنة
        var startDateTime = null;
        
        // محاولة 1: التنسيق المباشر
        try {
          startDateTime = new Date(dateStr + 'T' + timeStr + ':00');
          if (isNaN(startDateTime.getTime())) {
            startDateTime = null;
          }
        } catch (e) {
          startDateTime = null;
        }
        
        // محاولة 2: التنسيق اليدوي
        if (!startDateTime) {
          try {
            var parts = dateStr.split('-');
            var timeParts = timeStr.split(':');
            if (parts.length === 3) {
              startDateTime = new Date(
                parseInt(parts[0]),
                parseInt(parts[1]) - 1,
                parseInt(parts[2]),
                parseInt(timeParts[0] || 12),
                parseInt(timeParts[1] || 0)
              );
              if (isNaN(startDateTime.getTime())) {
                startDateTime = null;
              }
            }
          } catch (e) {
            startDateTime = null;
          }
        }
        
        // محاولة 3: استخدام تاريخ اليوم كحل أخير
        if (!startDateTime) {
          Logger.log('⚠️ فشل تحويل التاريخ، استخدام تاريخ اليوم كحل أخير');
          startDateTime = new Date();
          startDateTime.setHours(parseInt(timeParts[0] || 12), parseInt(timeParts[1] || 0), 0, 0);
        }
        
        if (!startDateTime || isNaN(startDateTime.getTime())) {
          errors.push('⚠️ الرحلة ' + trip.Operation_Number + ' - فشل إنشاء التاريخ: ' + dateStr + ' ' + timeStr);
          errorDetails.push({ op: trip.Operation_Number, date: dateStr, time: timeStr });
          return;
        }

        // تاريخ الانتهاء (بعد ساعة واحدة)
        var endDateTime = new Date(startDateTime.getTime() + 60 * 60 * 1000);

        // بناء عنوان الحدث
        var title = '🚐 #' + trip.Operation_Number + ' - ' + (trip.From || '') + ' → ' + (trip.To || '');

        // بناء وصف الحدث
        var description = '📋 تفاصيل التشغيل:\n';
        description += '🔢 رقم التشغيل: ' + (trip.Operation_Number || '-') + '\n';
        description += '🗂️ رقم المجموعة: ' + (trip.Group_Number || '-') + '\n';
        description += '👥 عدد الركاب: ' + (trip.Pax_Count || '-') + '\n';
        description += '🚍 نوع الحركة: ' + (trip.Movement_Type || '-') + '\n';
        description += '✈️ الرحلة: ' + (trip.Flight_Number_Time || '-') + '\n';
        description += '🚗 السائق: ' + (trip.Main_Driver || '-') + '\n';
        description += '🅿️ اللوحة: ' + (trip.Plate_Number || '-') + '\n';
        description += '🏢 شركة النقل: ' + (trip.Transport_Company || '-') + '\n';
        description += '📝 الملاحظات: ' + (trip.Notes || '-') + '\n';
        description += '\n🕒 تم الإنشاء بواسطة نظام SkyTouch لتشغيل العمرة.';

        // إنشاء الحدث مع إشعارات تذكيرية
        var event = calendar.createEvent(title, startDateTime, endDateTime, {
        location: (trip.From || '') + ' → ' + (trip.To || ''),
        description: description,
        guests: '',
        sendInvites: false,
        // ✅ السماح بإنشاء أحداث في الماضي
        guestsCanSeeGuests: true
        });
          

        // ✅ إضافة إشعارات تذكيرية (قبل 30 دقيقة و 15 دقيقة)
        if (event) {
          event.addPopupReminder(30);
          event.addPopupReminder(15);
          createdCount++;
          Logger.log('✅ تم إنشاء حدث للرحلة: ' + trip.Operation_Number);
        } else {
          errors.push('⚠️ فشل إنشاء الحدث للرحلة ' + trip.Operation_Number);
        }

      } catch (e) {
        var op = trip.Operation_Number || 'غير معروف';
        errors.push('⚠️ خطأ في الرحلة ' + op + ': ' + e.toString());
        errorDetails.push({ op: op, error: e.toString() });
        Logger.log('❌ خطأ في الرحلة ' + op + ': ' + e.toString());
      }
    });

    // 3. إرجاع النتيجة
    var message = '✅ تم إضافة ' + createdCount + ' حدث إلى تقويم "عمليات العمرة".';
    if (errors.length > 0) {
      message += '\n⚠️ ' + errors.length + ' رحلة لم تُضاف: ' + errors.join('; ');
    }

    Logger.log('📊 النتيجة النهائية: ' + message);

    return {
      success: true,
      message: message,
      createdCount: createdCount,
      errors: errors,
      errorDetails: errorDetails
    };

  } catch (e) {
    Logger.log('❌ خطأ عام في addTripsToCalendar: ' + e.toString());
    return { success: false, message: '❌ خطأ في الخادم: ' + e.toString() };
  }
}

/**
 * الحصول على تقويم موجود أو إنشاء تقويم جديد
 * @param {string} calendarName - اسم التقويم المطلوب
 * @returns {GoogleAppsScript.Calendar.Calendar} - كائن التقويم
 */
function getOrCreateCalendar(calendarName) {
  try {
    // ✅ معرف التقويم المشترك (ضع معرفك هنا)
    var CALENDAR_ID = '93b5fd20e53d9992396474ec2148ba7835862011654778ed26e0f9f40e600246@group.calendar.google.com';
    
    // محاولة الوصول إلى التقويم بواسطة المعرف
    var calendar = CalendarApp.getCalendarById(CALENDAR_ID);
    
    if (calendar) {
      Logger.log('✅ تم الوصول إلى التقويم المشترك: ' + calendar.getName());
      return calendar;
    }
    
    // إذا لم يوجد التقويم (لأي سبب)، نقوم بإنشائه
    Logger.log('⚠️ لم يتم العثور على التقويم، جاري إنشائه...');
    var newCalendar = CalendarApp.createCalendar(calendarName);
    Logger.log('✅ تم إنشاء تقويم جديد: ' + calendarName);
    Logger.log('📌 معرف التقويم الجديد: ' + newCalendar.getId());
    return newCalendar;

  } catch (e) {
    Logger.log('❌ خطأ في الوصول إلى التقويم: ' + e.toString());
    return null;
  }
}
// ✅ دالة لعرض معرف التقويم الحالي (للتأكد)
function getCurrentCalendarId() {
  var calendar = getOrCreateCalendar('عمليات العمرة');
  if (calendar) {
    return {
      success: true,
      calendarId: calendar.getId(),
      calendarName: calendar.getName()
    };
  }
  return {
    success: false,
    message: '❌ لم يتم العثور على التقويم'
  };
}
// ============================================================
// ✅ التحقق من عدم تكرار رقم التشغيل (مع مراعاة رقم المجموعة)
// ============================================================
function checkDuplicateOperationNumber(opNumber, groupNumber) {
    try {
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Main_Operations');
        if (!sheet) return { duplicate: false };
        
        var data = sheet.getDataRange().getValues();
        
        // نبدأ من الصف 3 (حيث تبدأ البيانات)
        for (var i = 2; i < data.length; i++) {
            var rowOp = data[i][2];      // العمود C = Operation_Number
            var rowGroup = data[i][3];   // العمود D = Group_Number
            
            // إذا وجدنا نفس رقم التشغيل ولكن مع مجموعة مختلفة
            if (rowOp && rowOp.toString().trim() === opNumber.toString().trim()) {
                if (rowGroup && rowGroup.toString().trim() !== groupNumber.toString().trim()) {
                    return { 
                        duplicate: true, 
                        message: '⚠️ رقم التشغيل "' + opNumber + '" مستخدم بالفعل مع مجموعة أخرى "' + rowGroup + '".'
                    };
                }
            }
        }
        return { duplicate: false };
    } catch (e) {
        return { duplicate: false, error: e.toString() };
    }
}
function getFlightList() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Lists");
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var colIndex = headers.indexOf("Flight_Information") + 1; // البحث عن العمود بالاسم
  
  if (colIndex === 0) return []; // إذا لم يجد العمود، يرجع قائمة فارغة
  
  var data = sheet.getRange(2, colIndex, sheet.getLastRow() - 1, 1).getValues();
  return data.map(function(row) { return row[0]; }).filter(String);
}

function addNewFlight(newFlight) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Lists");
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var colIndex = headers.indexOf("Flight_Information") + 1;
  
  if (colIndex > 0) {
    sheet.appendRow(new Array(colIndex - 1).fill("").concat([newFlight]));
    return "تم الحفظ";
  }
}

// =======================================================
// ✅ دالة التحميل التدريجي (Paginated Loading) - النسخة النهائية
// =======================================================
function loadOperationsPaginated(startDate, endDate, offset, limit) {
    try {
        const ss = SpreadsheetApp.getActiveSpreadsheet();
        const sheet = ss.getSheetByName('Main_Operations');
        if (!sheet) return { error: 'Main_Operations sheet not found' };
        
        const lastRow = sheet.getLastRow();
        if (lastRow < 3) return { data: [], totalCount: 0 };
        
        // نقرأ كل البيانات
        const allRange = sheet.getRange(3, 1, lastRow - 2, 22);
        const allRows = allRange.getValues();
        
        // ✅ تحويل التواريخ للمقارنة
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        // ✅ تحويل تاريخ البداية
        let startObj = null;
        if (startDate) {
            startObj = new Date(startDate);
            startObj.setHours(0, 0, 0, 0);
        }
        
        // ✅ تحويل تاريخ النهاية
        let endObj = null;
        if (endDate) {
            endObj = new Date(endDate);
            endObj.setHours(23, 59, 59, 999);
        }
        
        const filteredData = [];
        
        for (var i = 0; i < allRows.length; i++) {
            var r = allRows[i];
            var rowDate = r[1]; // العمود B = Date
            
            var dateObj = null;
            if (rowDate instanceof Date) {
                dateObj = new Date(rowDate);
                dateObj.setHours(0, 0, 0, 0);
            } else {
                var str = (rowDate || "").toString().trim().replace(/-/g, '/');
                var parts = str.split('/');
                if (parts.length === 3) {
                    dateObj = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
                    dateObj.setHours(0, 0, 0, 0);
                }
            }
            
            if (!dateObj || isNaN(dateObj.getTime())) continue;
            
            // ✅ منطق التصفية الجديد
            var include = false;
            
            // ✅ إذا كان هناك تاريخ نهاية محدد (تاريخ محدد أو نطاق)
            if (endObj) {
                // نطاق محدد: من startDate إلى endDate
                if (startObj && dateObj.getTime() >= startObj.getTime() && dateObj.getTime() <= endObj.getTime()) {
                    include = true;
                }
            } else {
                // ✅ نطاق مفتوح: من اليوم إلى المستقبل (بدون نهاية)
                if (dateObj.getTime() >= today.getTime()) {
                    include = true;
                }
            }
            
            if (include) {
                filteredData.push(r);
            }
        }
        
        // ✅ ترتيب حسب التاريخ (من الأقدم إلى الأحدث = من اليوم إلى المستقبل)
        filteredData.sort(function(a, b) {
            var dateA = a[1] instanceof Date ? new Date(a[1]) : new Date(a[1]);
            var dateB = b[1] instanceof Date ? new Date(b[1]) : new Date(b[1]);
            dateA.setHours(0, 0, 0, 0);
            dateB.setHours(0, 0, 0, 0);
            return dateA.getTime() - dateB.getTime();
        });
        
        const totalCount = filteredData.length;
        
        // تطبيق التحميل التدريجي
        const pageData = filteredData.slice(offset, offset + limit);
        
        // تحويل البيانات لكائنات
        const result = pageData.map(function(r) {
            var sheetDate = r[1];
            if (sheetDate instanceof Date) {
                sheetDate = Utilities.formatDate(sheetDate, Session.getScriptTimeZone(), "yyyy/MM/dd");
            } else {
                sheetDate = (sheetDate || "").toString().trim().replace(/-/g, '/');
            }
            
            return {
                Movement_Key: (r[0] || "").toString().trim(),
                Date: sheetDate,
                Operation_Number: (r[2] || "").toString().trim(),
                Group_Number: (r[3] || "").toString().trim(),
                Pax_Count: (r[4] || "").toString().trim(),
                Buses_Needed: (r[5] || "").toString().trim(),
                Flight_Number_Time: (r[6] || "").toString().trim(),
                Movement_Type: (r[7] || "").toString().trim(),
                From: (r[8] || "").toString().trim(),
                To: (r[9] || "").toString().trim(),
                Vehicle_Arrival_Time: formatTime24h(r[10]),
                Foreign_Agent: (r[11] || "").toString().trim(),
                Umrah_Company: (r[12] || "").toString().trim(),
                Transport_Company: (r[13] || "").toString().trim(),
                Main_Driver: (r[14] || "").toString().replace(/[\r\n\t]+/g, " ").trim(),
                Plate_Number: (r[15] || "").toString().trim(),
                Main_Transport_Company: (r[16] || "").toString().trim(),
                Amount_SAR: (r[17] || "").toString().trim(),
                Payment_Status: (r[18] || "").toString().trim(),
                Notes: (r[19] || "").toString().trim(),
                Execution_Status: (r[20] || "").toString().trim(),
                Group_Leader_Mobile: (r[21] || "").toString().trim()
            };
        });
        
        return { data: result, totalCount: totalCount };
        
    } catch (e) {
        Logger.log("❌ loadOperationsPaginated error: " + e.toString());
        return { error: e.toString() };
    }
}
/**
 * 🎯 جلب رحلة واحدة لفتح Modal (يستخدمه البحث العالمي)
 * يقبل التاريخ بأي تنسيق
 */
/**
 * 🎯 جلب رحلة واحدة لفتح Modal (يستخدمه البحث العالمي)
 * يقبل Movement_Key كأولوية أولى، ثم Operation_Number + Date كـ fallback
 */
function getSingleTripForModal(opNumber, dateStr, movementKey) {
  try {
    var op = String(opNumber || '').trim();
    var targetMk = String(movementKey || '').trim();

    if (!op && !targetMk) {
      return { status: 'error', message: 'رقم التشغيل أو Movement_Key مفقود', trip: null };
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');
    if (!sheet || sheet.getLastRow() < 3) {
      return { status: 'ok', trip: null };
    }

    var lastRow = sheet.getLastRow();
    var data = sheet.getRange(3, 1, lastRow - 2, 22).getValues();
    var targetDate = String(dateStr || '').replace(/-/g, '/').trim();

    function normRowDate(v) {
      if (v instanceof Date) {
        var y = v.getFullYear();
        var m = String(v.getMonth() + 1).padStart(2, '0');
        var d = String(v.getDate()).padStart(2, '0');
        return y + '/' + m + '/' + d;
      }
      return String(v || '').trim().replace(/-/g, '/');
    }

    for (var i = 0; i < data.length; i++) {
      var r = data[i];

      // ✅ أولوية 1: Movement_Key (دقة مطلقة)
      if (targetMk) {
        var rowMk = String(r[0] || '').trim();
        if (rowMk !== targetMk) continue;
      } else {
        // 🔄 Fallback: Operation_Number + Date (الطريقة القديمة)
        var rowOp = String(r[2] || '').trim();
        if (rowOp !== op) continue;
        if (targetDate && normRowDate(r[1]) !== targetDate) continue;
      }

      return {
        status: 'ok',
        trip: {
          Movement_Key: (r[0] || '').toString().trim(),
          Date: normRowDate(r[1]),
          Operation_Number: (r[2] || '').toString().trim(),
          Group_Number: (r[3] || '').toString().trim(),
          Pax_Count: (r[4] || '').toString().trim(),
          Buses_Needed: (r[5] || '').toString().trim(),
          Flight_Number_Time: (r[6] || '').toString().trim(),
          Movement_Type: (r[7] || '').toString().trim(),
          From: (r[8] || '').toString().trim(),
          To: (r[9] || '').toString().trim(),
          Vehicle_Arrival_Time: formatTime24h(r[10]),
          Foreign_Agent: (r[11] || '').toString().trim(),
          Umrah_Company: (r[12] || '').toString().trim(),
          Transport_Company: (r[13] || '').toString().trim(),
          Main_Driver: (r[14] || '').toString().replace(/[\r\n\t]+/g, ' ').trim(),
          Plate_Number: (r[15] || '').toString().trim(),
          Main_Transport_Company: (r[16] || '').toString().trim(),
          Amount_SAR: (r[17] || '').toString().trim(),
          Payment_Status: (r[18] || '').toString().trim(),
          Notes: (r[19] || '').toString().trim(),
          Execution_Status: (r[20] || '').toString().trim(),
          Group_Leader_Mobile: (r[21] || '').toString().trim()
        }
      };
    }
    return { status: 'ok', trip: null };
  } catch (e) {
    return { status: 'error', message: e.toString(), trip: null };
  }
}


/**
 * 🔍 بحث شامل — يبحث في Main_Operations + Archive_Operations
 * يستخدم أسماء الأعمدة نفسها
 */
function searchOperationsGlobal(query) {
  try {
    var q = String(query || '').trim().toLowerCase();
    if (!q || q.length < 2) return { status: 'ok', data: [], sources: { main: 0, archive: 0 } };

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var results = [];
    var sources = { main: 0, archive: 0 };

    function scanSheet(sheetName, isArchive) {
      var sh = ss.getSheetByName(sheetName);
      if (!sh || sh.getLastRow() < 3) return;
      var lastRow = sh.getLastRow();
      var data = sh.getRange(3, 1, lastRow - 2, 22).getValues();

      for (var i = 0; i < data.length; i++) {
        var r = data[i];
        var hay = [
          r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9],
          r[10], r[11], r[12], r[13], r[14], r[15], r[16], r[17], r[18], r[19], r[20], r[21]
        ].join(' ').toLowerCase();

        if (hay.indexOf(q) === -1) continue;

        var sheetDate = r[1];
        if (sheetDate instanceof Date) {
          sheetDate = Utilities.formatDate(sheetDate, Session.getScriptTimeZone(), 'yyyy/MM/dd');
        } else {
          sheetDate = (sheetDate || '').toString().trim().replace(/-/g, '/');
        }

        results.push({
          _source: isArchive ? 'archive' : 'main',
          Movement_Key: (r[0] || '').toString().trim(),
          Date: sheetDate,
          Operation_Number: (r[2] || '').toString().trim(),
          Group_Number: (r[3] || '').toString().trim(),
          Pax_Count: (r[4] || '').toString().trim(),
          Buses_Needed: (r[5] || '').toString().trim(),
          Flight_Number_Time: (r[6] || '').toString().trim(),
          Movement_Type: (r[7] || '').toString().trim(),
          From: (r[8] || '').toString().trim(),
          To: (r[9] || '').toString().trim(),
          Vehicle_Arrival_Time: formatTime24h(r[10]),
          Foreign_Agent: (r[11] || '').toString().trim(),
          Umrah_Company: (r[12] || '').toString().trim(),
          Transport_Company: (r[13] || '').toString().trim(),
          Main_Driver: (r[14] || '').toString().replace(/[\r\n\t]+/g, ' ').trim(),
          Plate_Number: (r[15] || '').toString().trim(),
          Main_Transport_Company: (r[16] || '').toString().trim(),
          Amount_SAR: (r[17] || '').toString().trim(),
          Payment_Status: (r[18] || '').toString().trim(),
          Notes: (r[19] || '').toString().trim(),
          Execution_Status: (r[20] || '').toString().trim(),
          Group_Leader_Mobile: (r[21] || '').toString().trim()
        });

        if (isArchive) sources.archive++; else sources.main++;
        if (results.length >= 200) return;
      }
    }

    scanSheet('Main_Operations', false);
    scanSheet('Archive_Operations', true);

    return { status: 'ok', data: results, sources: sources };
  } catch (e) {
    return { status: 'error', message: e.toString(), data: [], sources: { main: 0, archive: 0 } };
  }
}

// =======================================================
// ✅ دالة جلب جميع السجلات للبحث الشامل
// =======================================================
function getAllRecords() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return [];
    
    const lastRow = sheet.getLastRow();
    if (lastRow < 3) return [];
    
    const range = sheet.getRange(3, 1, lastRow - 2, 22);
    const rows = range.getValues();
    
    const results = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      
      // تنسيق التاريخ
      var sheetDate = r[1];
      if (sheetDate instanceof Date) {
        sheetDate = Utilities.formatDate(sheetDate, Session.getScriptTimeZone(), "yyyy/MM/dd");
      } else {
        sheetDate = (sheetDate || "").toString().trim().replace(/-/g, '/');
      }
      
      results.push({
        Operation_Number: (r[2] || "").toString().trim(),
        Date: sheetDate,
        Group_Number: (r[3] || "").toString().trim(),
        Pax_Count: (r[4] || "").toString().trim(),
        Buses_Needed: (r[5] || "").toString().trim(),
        Flight_Number_Time: (r[6] || "").toString().trim(),
        Movement_Type: (r[7] || "").toString().trim(),
        From: (r[8] || "").toString().trim(),
        To: (r[9] || "").toString().trim(),
        Vehicle_Arrival_Time: formatTime24h(r[10]),
        Foreign_Agent: (r[11] || "").toString().trim(),
        Umrah_Company: (r[12] || "").toString().trim(),
        Transport_Company: (r[13] || "").toString().trim(),
        Main_Driver: (r[14] || "").toString().replace(/[\r\n\t]+/g, " ").trim(),
        Plate_Number: (r[15] || "").toString().trim(),
        Main_Transport_Company: (r[16] || "").toString().trim(),
        Amount_SAR: (r[17] || "").toString().trim(),
        Payment_Status: (r[18] || "").toString().trim(),
        Notes: (r[19] || "").toString().trim(),
        Execution_Status: (r[20] || "").toString().trim(),
        Group_Leader_Mobile: (r[21] || "").toString().trim()
      });
    }
    
    return results;
  } catch (e) {
    Logger.log("❌ getAllRecords error: " + e.toString());
    return [];
  }
}
// =======================================================
// ✅ دالة جلب الصفحة المحددة فقط (بدون تحميل كل شيء)
// =======================================================
function getPageData(pageNumber, pageSize, startDate, endDate) {
    try {
        const ss = SpreadsheetApp.getActiveSpreadsheet();
        const sheet = ss.getSheetByName('Main_Operations');
        if (!sheet) return { error: 'Sheet not found' };
        
        const lastRow = sheet.getLastRow();
        if (lastRow < 3) return { data: [], totalCount: 0 };
        
        // ✅ قراءة كل البيانات (مرة واحدة فقط لكل طلب)
        const range = sheet.getRange(3, 1, lastRow - 2, 22);
        const allRows = range.getValues();
        
        // ✅ فلترة البيانات حسب النطاق الزمني
        const filtered = [];
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        // تحويل التواريخ
        let startObj = startDate ? new Date(startDate) : today;
        let endObj = endDate ? new Date(endDate) : null;
        if (endObj) endObj.setHours(23, 59, 59, 999);
        
        for (var i = 0; i < allRows.length; i++) {
            var r = allRows[i];
            var rowDate = r[1];
            var dateObj = rowDate instanceof Date ? rowDate : new Date(rowDate);
            dateObj.setHours(0, 0, 0, 0);
            
            if (isNaN(dateObj.getTime())) continue;
            
            // ✅ منطق التصفية
            var include = false;
            if (endObj) {
                if (dateObj.getTime() >= startObj.getTime() && dateObj.getTime() <= endObj.getTime()) {
                    include = true;
                }
            } else {
                if (dateObj.getTime() >= today.getTime()) {
                    include = true;
                }
            }
            
            if (include) {
                filtered.push(r);
            }
        }
        
        // ✅ ترتيب حسب التاريخ (من الأقدم إلى الأحدث)
        filtered.sort(function(a, b) {
            var dateA = a[1] instanceof Date ? a[1] : new Date(a[1]);
            var dateB = b[1] instanceof Date ? b[1] : new Date(b[1]);
            return dateA.getTime() - dateB.getTime();
        });
        
        const totalCount = filtered.length;
        
        // ✅ حساب الصفحة المطلوبة
        var startIndex = (pageNumber - 1) * pageSize;
        var endIndex = Math.min(startIndex + pageSize, totalCount);
        var pageData = filtered.slice(startIndex, endIndex);
        
        // ✅ تحويل البيانات
        const result = pageData.map(function(r) {
            var sheetDate = r[1];
            if (sheetDate instanceof Date) {
                sheetDate = Utilities.formatDate(sheetDate, Session.getScriptTimeZone(), "yyyy/MM/dd");
            } else {
                sheetDate = (sheetDate || "").toString().trim().replace(/-/g, '/');
            }
            
            return {
                Operation_Number: (r[2] || "").toString().trim(),
                Date: sheetDate,
                Group_Number: (r[3] || "").toString().trim(),
                Pax_Count: (r[4] || "").toString().trim(),
                Buses_Needed: (r[5] || "").toString().trim(),
                Flight_Number_Time: (r[6] || "").toString().trim(),
                Movement_Type: (r[7] || "").toString().trim(),
                From: (r[8] || "").toString().trim(),
                To: (r[9] || "").toString().trim(),
                Vehicle_Arrival_Time: formatTime24h(r[10]),
                Foreign_Agent: (r[11] || "").toString().trim(),
                Umrah_Company: (r[12] || "").toString().trim(),
                Transport_Company: (r[13] || "").toString().trim(),
                Main_Driver: (r[14] || "").toString().replace(/[\r\n\t]+/g, " ").trim(),
                Plate_Number: (r[15] || "").toString().trim(),
                Main_Transport_Company: (r[16] || "").toString().trim(),
                Amount_SAR: (r[17] || "").toString().trim(),
                Payment_Status: (r[18] || "").toString().trim(),
                Notes: (r[19] || "").toString().trim(),
                Execution_Status: (r[20] || "").toString().trim(),
                Group_Leader_Mobile: (r[21] || "").toString().trim()
            };
        });
        
        return {
            data: result,
            totalCount: totalCount,
            currentPage: pageNumber,
            pageSize: pageSize,
            totalPages: Math.ceil(totalCount / pageSize)
        };
        
    } catch (e) {
        return { error: e.toString() };
    }
}

/**
 * 📸 دالة لرفع الصور إلى Google Drive (للتوسع المستقبلي)
 * @param {string} base64Data - بيانات الصورة بصيغة Base64
 * @param {string} fileName - اسم الملف
 * @param {string} folderId - معرف المجلد (اختياري)
 * @returns {object} - رابط الملف ومعرفها
 */
function uploadDriverPhoto(base64Data, fileName, folderId) {
    try {
        // ✅ إزالة البادئة إذا كانت موجودة (data:image/png;base64,)
        let cleanBase64 = base64Data;
        if (base64Data.includes(',')) {
            cleanBase64 = base64Data.split(',')[1];
        }
        
        // ✅ إنشاء ملف في Drive
        const blob = Utilities.newBlob(Utilities.base64Decode(cleanBase64), 'image/png', fileName);
        
        let folder = null;
        if (folderId) {
            try {
                folder = DriveApp.getFolderById(folderId);
            } catch(e) {
                // إذا لم يوجد المجلد، نستخدم المجلد الجذر
                folder = DriveApp.getRootFolder();
            }
        } else {
            // ✅ مجلد افتراضي للصور
            let photoFolder = DriveApp.getFoldersByName('Driver_Photos');
            if (photoFolder.hasNext()) {
                folder = photoFolder.next();
            } else {
                folder = DriveApp.createFolder('Driver_Photos');
            }
        }
        
        const file = folder.createFile(blob);
        
        return {
            success: true,
            fileId: file.getId(),
            fileName: file.getName(),
            fileUrl: file.getUrl(),
            thumbnail: 'https://drive.google.com/thumbnail?id=' + file.getId()
        };
        
    } catch(e) {
        Logger.log('❌ uploadDriverPhoto error: ' + e.toString());
        return {
            success: false,
            error: e.toString()
        };
    }
}

/**
 * 📸 جلب صورة السائق من Drive
 * @param {string} fileId - معرف الملف
 * @returns {string} - رابط الصورة
 */
function getDriverPhotoUrl(fileId) {
    if (!fileId) return '';
    try {
        const file = DriveApp.getFileById(fileId);
        return file.getUrl();
    } catch(e) {
        return '';
    }
}

// =========================================================
// 🧠 نظام الفلاتر الذكية - Smart Filter System
// =========================================================

/**
 * ✅ الدالة الرئيسية للفلترة الذكية
 * @param {Object} filters - كائن يحتوي على جميع معايير الفلترة
 * @returns {Object} - النتائج مع معلومات التحميل
 */
function applySmartFilters(filters) {
  try {
    // 1. جلب جميع البيانات من ورقة Main_Operations
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return { error: 'ورقة Main_Operations غير موجودة' };
    
    const lastRow = sheet.getLastRow();
    if (lastRow < 3) return { data: [], totalCount: 0 };
    
    // 2. قراءة جميع البيانات (من الصف 3 إلى آخر صف)
    const range = sheet.getRange(3, 1, lastRow - 2, 22);
    const rows = range.getValues();
    
    // 3. تحويل البيانات إلى كائنات
    let allData = rows.map(function(r) {
      // تنسيق التاريخ
      let sheetDate = r[1];
      if (sheetDate instanceof Date) {
        sheetDate = Utilities.formatDate(sheetDate, Session.getScriptTimeZone(), "yyyy/MM/dd");
      } else {
        sheetDate = (sheetDate || "").toString().trim().replace(/-/g, '/');
      }
      
      return {
        Movement_Key: (r[0] || "").toString().trim(),
        Date: sheetDate,
        Operation_Number: (r[2] || "").toString().trim(),
        Group_Number: (r[3] || "").toString().trim(),
        Pax_Count: (r[4] || "").toString().trim(),
        Buses_Needed: (r[5] || "").toString().trim(),
        Flight_Number_Time: (r[6] || "").toString().trim(),
        Movement_Type: (r[7] || "").toString().trim(),
        From: (r[8] || "").toString().trim(),
        To: (r[9] || "").toString().trim(),
        Vehicle_Arrival_Time: formatTime24h(r[10]),
        Foreign_Agent: (r[11] || "").toString().trim(),
        Umrah_Company: (r[12] || "").toString().trim(),
        Transport_Company: (r[13] || "").toString().trim(),
        Main_Driver: (r[14] || "").toString().replace(/[\r\n\t]+/g, " ").trim(),
        Plate_Number: (r[15] || "").toString().trim(),
        Main_Transport_Company: (r[16] || "").toString().trim(),
        Amount_SAR: (r[17] || "").toString().trim(),
        Payment_Status: (r[18] || "").toString().trim(),
        Notes: (r[19] || "").toString().trim(),
        Execution_Status: (r[20] || "").toString().trim(),
        Group_Leader_Mobile: (r[21] || "").toString().trim()
      };
    });
    
    // 4. تطبيق الفلاتر (بالترتيب)
    let results = allData;
    
    // 4.1 فلتر البحث العام
    if (filters.searchTerm && filters.searchTerm.trim() !== '') {
      results = filterBySearchTerm(results, filters.searchTerm.trim());
    }
    
    // 4.2 فلتر التاريخ
    if (filters.dateFrom) {
      results = filterByDateRange(results, filters.dateFrom, filters.dateTo);
    }
    
    // 4.3 فلتر الحالة السريع
    if (filters.quickStatus && filters.quickStatus !== 'all') {
      results = filterByQuickStatus(results, filters.quickStatus);
    }
    
    // 4.4 فلتر شركة النقل
    if (filters.transportCompany && filters.transportCompany !== '') {
      results = results.filter(function(r) {
        return r.Transport_Company === filters.transportCompany;
      });
    }
    
    // 4.5 فلتر شركة العمرة
    if (filters.umrahCompany && filters.umrahCompany !== '') {
      results = results.filter(function(r) {
        return r.Umrah_Company === filters.umrahCompany;
      });
    }
    
    // 4.6 فلتر "من"
    if (filters.fromLocation && filters.fromLocation !== '') {
      results = results.filter(function(r) {
        return r.From === filters.fromLocation;
      });
    }
    
    // 4.7 فلتر "إلى"
    if (filters.toLocation && filters.toLocation !== '') {
      results = results.filter(function(r) {
        return r.To === filters.toLocation;
      });
    }
    
    // 4.8 فلتر عدد الركاب
    if (filters.minPax && !isNaN(filters.minPax)) {
      results = results.filter(function(r) {
        var pax = parseInt(r.Pax_Count) || 0;
        return pax >= parseInt(filters.minPax);
      });
    }
    if (filters.maxPax && !isNaN(filters.maxPax)) {
      results = results.filter(function(r) {
        var pax = parseInt(r.Pax_Count) || 0;
        return pax <= parseInt(filters.maxPax);
      });
    }
    
    // 4.9 فلتر حالة الدفع
    if (filters.paymentStatus && filters.paymentStatus !== '') {
      results = results.filter(function(r) {
        return r.Payment_Status === filters.paymentStatus;
      });
    }
    
    // 4.10 فلتر نوع الحركة
    if (filters.movementType && filters.movementType !== '') {
      results = results.filter(function(r) {
        return r.Movement_Type === filters.movementType;
      });
    }
    
    // 5. ترتيب النتائج
    results = sortResults(results, filters.sortBy || 'date', filters.sortOrder || 'asc');
    
    // 6. التحميل التدريجي (Pagination)
    var pageSize = filters.pageSize || 25;
    var page = filters.page || 1;
    var start = (page - 1) * pageSize;
    var totalCount = results.length;
    var totalPages = Math.ceil(totalCount / pageSize);
    var paginatedData = results.slice(start, start + pageSize);
    
    return {
      data: paginatedData,
      totalCount: totalCount,
      currentPage: page,
      totalPages: totalPages,
      pageSize: pageSize
    };
    
  } catch (e) {
    return { error: e.toString() };
  }
}

// =========================================================
// ✅ دوال الفلترة المساعدة
// =========================================================

/**
 * البحث العام في جميع الحقول
 */
function filterBySearchTerm(data, term) {
  var lowerTerm = term.toLowerCase();
  return data.filter(function(r) {
    var searchText = [
      r.Operation_Number, r.Group_Number, r.From, r.To,
      r.Movement_Type, r.Execution_Status, r.Main_Driver,
      r.Transport_Company, r.Umrah_Company, r.Foreign_Agent,
      r.Notes, r.Plate_Number, r.Flight_Number_Time,
      r.Group_Leader_Mobile, r.Vehicle_Arrival_Time
    ].join(' ').toLowerCase();
    return searchText.includes(lowerTerm);
  });
}

/**
 * فلتر التاريخ (نطاق)
 */
function filterByDateRange(data, from, to) {
  // تحويل التواريخ للمقارنة
  var fromDate = new Date(from);
  fromDate.setHours(0, 0, 0, 0);
  
  var toDate = new Date(to);
  toDate.setHours(23, 59, 59, 999);
  
  return data.filter(function(r) {
    var parts = r.Date.split('/');
    var recordDate = new Date(parts[0], parts[1] - 1, parts[2]);
    recordDate.setHours(0, 0, 0, 0);
    return recordDate >= fromDate && recordDate <= toDate;
  });
}

/**
 * فلتر الحالة السريع
 */
function filterByQuickStatus(data, status) {
  switch(status) {
    case 'today':
      var today = new Date();
      var todayStr = Utilities.formatDate(today, Session.getScriptTimeZone(), "yyyy/MM/dd");
      return data.filter(function(r) { return r.Date === todayStr; });
      
    case 'tomorrow':
      var tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      var tomorrowStr = Utilities.formatDate(tomorrow, Session.getScriptTimeZone(), "yyyy/MM/dd");
      return data.filter(function(r) { return r.Date === tomorrowStr; });
      
    case 'this_week':
      var now = new Date();
      var startOfWeek = new Date(now);
      startOfWeek.setDate(now.getDate() - now.getDay() + 1); // الأحد
      startOfWeek.setHours(0, 0, 0, 0);
      var endOfWeek = new Date(startOfWeek);
      endOfWeek.setDate(startOfWeek.getDate() + 6);
      endOfWeek.setHours(23, 59, 59, 999);
      
      return data.filter(function(r) {
        var parts = r.Date.split('/');
        var recordDate = new Date(parts[0], parts[1] - 1, parts[2]);
        return recordDate >= startOfWeek && recordDate <= endOfWeek;
      });
      
    case 'this_month':
      var now = new Date();
      var startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      var endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      endOfMonth.setHours(23, 59, 59, 999);
      
      return data.filter(function(r) {
        var parts = r.Date.split('/');
        var recordDate = new Date(parts[0], parts[1] - 1, parts[2]);
        return recordDate >= startOfMonth && recordDate <= endOfMonth;
      });
      
    case 'completed':
      return data.filter(function(r) {
        var status = (r.Execution_Status || '').toLowerCase();
        return status.includes('تم') || status.includes('منفذ') || status.includes('completed');
      });
      
    case 'pending':
      return data.filter(function(r) {
        var status = (r.Execution_Status || '').toLowerCase();
        return !status || status === '' || status === 'قيد التنفيذ' || status.includes('pending');
      });
      
    case 'no_driver':
      return data.filter(function(r) {
        return !r.Main_Driver || r.Main_Driver.trim() === '' || r.Main_Driver.trim() === 'TBA';
      });
      
    case 'delayed':
      var now = new Date();
      return data.filter(function(r) {
        // التحقق من وجود وقت الحضور
        if (!r.Vehicle_Arrival_Time || r.Vehicle_Arrival_Time === '') return false;
        
        // بناء تاريخ ووقت الرحلة
        var parts = r.Date.split('/');
        var timeParts = r.Vehicle_Arrival_Time.split(':');
        var tripDateTime = new Date(parts[0], parts[1] - 1, parts[2], 
                                   parseInt(timeParts[0]) || 0, 
                                   parseInt(timeParts[1]) || 0);
        
        // التأكد من أن الرحلة لم تنفذ بعد
        var status = (r.Execution_Status || '').toLowerCase();
        var isCompleted = status.includes('تم') || status.includes('منفذ') || status.includes('completed');
        
        return tripDateTime < now && !isCompleted;
      });
      
    default:
      return data;
  }
}

/**
 * ترتيب النتائج
 */
function sortResults(data, sortBy, sortOrder) {
  var order = sortOrder || 'asc';
  
  return data.sort(function(a, b) {
    var valA = a[sortBy] || '';
    var valB = b[sortBy] || '';
    
    // معالجة خاصة للتواريخ
    if (sortBy === 'Date') {
      var dateA = new Date(valA);
      var dateB = new Date(valB);
      return order === 'asc' ? dateA - dateB : dateB - dateA;
    }
    
    // معالجة خاصة للأرقام
    if (sortBy === 'Operation_Number' || sortBy === 'Pax_Count' || sortBy === 'Amount_SAR') {
      var numA = parseInt(valA.toString().replace(/[^0-9]/g, '')) || 0;
      var numB = parseInt(valB.toString().replace(/[^0-9]/g, '')) || 0;
      return order === 'asc' ? numA - numB : numB - numA;
    }
    
    // نص عادي
    var strA = valA.toString().toLowerCase();
    var strB = valB.toString().toLowerCase();
    if (strA < strB) return order === 'asc' ? -1 : 1;
    if (strA > strB) return order === 'asc' ? 1 : -1;
    return 0;
  });
}

/**
 * جلب قوائم الفلاتر (للواجهة)
 */
function getFilterLists() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var listsSheet = ss.getSheetByName('Lists');
    if (!listsSheet) return { error: 'ورقة Lists غير موجودة' };
    
    var lastRow = listsSheet.getLastRow();
    var lastCol = listsSheet.getLastColumn();
    var data = listsSheet.getRange(1, 1, lastRow, lastCol).getValues();
    var headers = data[0];
    var rows = data.slice(1);
    
    var result = {
      locations: [],
      agents: [],
      umrahCompanies: [],
      transportCompanies: [],
      movementTypes: [],
      paymentStatus: [],
      executionStatus: []
    };
    
    // فهارس الأعمدة
    var idxLocations = headers.indexOf('Locations');
    var idxAgents = headers.indexOf('Agents');
    var idxUmrah = headers.indexOf('Umrah_Companies');
    var idxTransport = headers.indexOf('Transport_Companies');
    var idxMovement = headers.indexOf('Movement_Types');
    var idxPayment = headers.indexOf('Payment_Status');
    var idxExecution = headers.indexOf('Execution_Status');
    
    // جمع القيم الفريدة
    if (idxLocations > -1) {
      result.locations = rows.map(function(r) { return r[idxLocations]; }).filter(String);
    }
    if (idxAgents > -1) {
      result.agents = rows.map(function(r) { return r[idxAgents]; }).filter(String);
    }
    if (idxUmrah > -1) {
      result.umrahCompanies = rows.map(function(r) { return r[idxUmrah]; }).filter(String);
    }
    if (idxTransport > -1) {
      result.transportCompanies = rows.map(function(r) { return r[idxTransport]; }).filter(String);
    }
    if (idxMovement > -1) {
      result.movementTypes = rows.map(function(r) { return r[idxMovement]; }).filter(String);
    }
    if (idxPayment > -1) {
      result.paymentStatus = rows.map(function(r) { return r[idxPayment]; }).filter(String);
    }
    if (idxExecution > -1) {
      result.executionStatus = rows.map(function(r) { return r[idxExecution]; }).filter(String);
    }
    
    return result;
    
  } catch (e) {
    return { error: e.toString() };
  }
}

/**
 * جلب إحصائيات سريعة للوحة التحكم
 */
function getQuickStats() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return { error: 'ورقة Main_Operations غير موجودة' };
    
    var lastRow = sheet.getLastRow();
    if (lastRow < 3) return { total: 0, today: 0, completed: 0, noDriver: 0, delayed: 0 };
    
    var range = sheet.getRange(3, 1, lastRow - 2, 22);
    var rows = range.getValues();
    
    var today = new Date();
    var todayStr = Utilities.formatDate(today, Session.getScriptTimeZone(), "yyyy/MM/dd");
    var now = new Date();
    
    var stats = {
      total: rows.length,
      today: 0,
      completed: 0,
      noDriver: 0,
      delayed: 0
    };
    
    rows.forEach(function(r) {
      // تاريخ الرحلة
      var rowDate = r[1];
      if (rowDate instanceof Date) {
        rowDate = Utilities.formatDate(rowDate, Session.getScriptTimeZone(), "yyyy/MM/dd");
      } else {
        rowDate = (rowDate || "").toString().trim().replace(/-/g, '/');
      }
      
      // حالة التنفيذ
      var status = (r[20] || "").toString().toLowerCase();
      var isCompleted = status.includes('تم') || status.includes('منفذ') || status.includes('completed');
      
      // السائق
      var driver = (r[14] || "").toString().trim();
      var hasDriver = driver !== '' && driver !== 'TBA';
      
      // وقت الحضور
      var arrivalTime = r[10] || "";
      var isDelayed = false;
      if (arrivalTime && !isCompleted) {
        var timeParts = arrivalTime.toString().split(':');
        var tripDateTime = new Date();
        tripDateTime.setHours(parseInt(timeParts[0]) || 0, parseInt(timeParts[1]) || 0, 0, 0);
        isDelayed = tripDateTime < now;
      }
      
      // تحديث الإحصائيات
      if (rowDate === todayStr) stats.today++;
      if (isCompleted) stats.completed++;
      if (!hasDriver) stats.noDriver++;
      if (isDelayed) stats.delayed++;
    });
    
    return stats;
    
  } catch (e) {
    return { error: e.toString() };
  }
}

// =========================================================
// ✅ دوال حفظ تفضيلات المستخدم
// =========================================================

function saveUserFilterPreferences(prefs) {
  try {
    var userEmail = Session.getActiveUser().getEmail() || 'guest';
    var cache = CacheService.getUserCache();
    cache.put('filter_prefs_' + userEmail, JSON.stringify(prefs), 3600); // ساعة واحدة
    return { success: true };
  } catch (e) {
    return { success: false, error: e.toString() };
  }
}

function getUserFilterPreferences() {
  try {
    var userEmail = Session.getActiveUser().getEmail() || 'guest';
    var cache = CacheService.getUserCache();
    var prefs = cache.get('filter_prefs_' + userEmail);
    if (prefs) {
      return JSON.parse(prefs);
    }
    return null;
  } catch (e) {
    return null;
  }
}

/**
 * ✅ جلب معاينة البطاقة (لنافذة إنشاء البطاقة)
 * @param {Object} params - { templateId, date, transportCompany, umrahCompany }
 * @returns {Object} { html, error }
 */
function getCardPreview(params) {
    try {
        var templateId = params.templateId || 'agent_master';
        var dateValue = params.date || '';
        var transportCompany = params.transportCompany || '';
        var umrahCompany = params.umrahCompany || '';
        
        if (!dateValue) {
            return { error: 'الرجاء اختيار التاريخ' };
        }
        
        // ✅ جلب البيانات من Main_Operations
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Main_Operations');
        if (!sheet) {
            return { error: 'ورقة البيانات غير موجودة' };
        }
        
        var values = sheet.getDataRange().getValues();
        if (values.length < 2) {
            return { error: 'لا توجد بيانات' };
        }
        
        var headers = values[0];
        var data = values.slice(2);
        
        // ✅ بناء خريطة الأعمدة
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        // ✅ فلترة البيانات حسب التاريخ وشركة النقل وشركة العمرة
        var filteredData = data.filter(function(row) {
            var rowDate = (row[colMap['Date']] || '').toString().trim();
            var rowTransport = (row[colMap['Transport_Company']] || '').toString().trim();
            var rowUmrah = (row[colMap['Umrah_Company']] || '').toString().trim();
            
            // توحيد تنسيق التاريخ
            var cleanDate = rowDate.replace(/-/g, '/');
            var targetDate = dateValue.replace(/-/g, '/');
            
            var matchDate = cleanDate === targetDate;
            var matchTransport = !transportCompany || rowTransport === transportCompany;
            var matchUmrah = !umrahCompany || rowUmrah === umrahCompany;
            
            return matchDate && matchTransport && matchUmrah;
        });
        
        if (filteredData.length === 0) {
            return { error: 'لا توجد بيانات مطابقة للفلاتر المحددة' };
        }
        
        // ✅ بناء HTML للمعاينة
        var html = buildCardPreviewHTML(filteredData, headers, colMap, templateId, dateValue);
        
        return { html: html };
        
    } catch (e) {
        return { error: 'خطأ في الخادم: ' + e.toString() };
    }
}

/**
 * ✅ بناء HTML لمعاينة البطاقة
 */
function buildCardPreviewHTML(data, headers, colMap, templateId, dateValue) {
    // ✅ استخراج البيانات
    var firstRow = data[0] || {};
    var opNumber = firstRow[colMap['Operation_Number']] || '---';
    var groupNumber = firstRow[colMap['Group_Number']] || '---';
    var from = firstRow[colMap['From']] || '---';
    var to = firstRow[colMap['To']] || '---';
    var arrivalTime = firstRow[colMap['Vehicle_Arrival_Time']] || '---';
    var paxCount = firstRow[colMap['Pax_Count']] || '---';
    var agent = firstRow[colMap['Foreign_Agent']] || '---';
    var transportCo = firstRow[colMap['Transport_Company']] || '---';
    var umrahCo = firstRow[colMap['Umrah_Company']] || '---';
    var driver = firstRow[colMap['Main_Driver']] || '---';
    var plateNumber = firstRow[colMap['Plate_Number']] || '---';
    
    // ✅ تنسيق التاريخ للعرض
    var displayDate = dateValue.replace(/-/g, '/');
    
    // ✅ بناء HTML
    var html = '';
    
    // ✅ قوالب مختلفة حسب النوع
    if (templateId === 'agent_master' || templateId.startsWith('agent')) {
        html = `
            <div style="font-family:Tajawal,sans-serif; padding:16px; background:white; border-radius:8px; border:1px solid #e2e8f0;">
                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #005f73; padding-bottom:10px; margin-bottom:12px;">
                    <div>
                        <div style="font-size:18px; font-weight:900; color:#005f73;">🌍 تقرير المناديب</div>
                        <div style="font-size:11px; color:#94a3b8;">${displayDate}</div>
                    </div>
                    <div style="text-align:left; font-size:11px; color:#94a3b8;">
                        <div>التشغيل: #${opNumber}</div>
                        <div>المجموعة: ${groupNumber}</div>
                    </div>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:13px;">
                    <div><strong>من:</strong> ${from}</div>
                    <div><strong>إلى:</strong> ${to}</div>
                    <div><strong>⏰ حضور المركبة:</strong> ${arrivalTime}</div>
                    <div><strong>👥 الركاب:</strong> ${paxCount}</div>
                    <div><strong>🤝 الوكيل:</strong> ${agent}</div>
                    <div><strong>🏢 شركة النقل:</strong> ${transportCo}</div>
                    <div><strong>🕋 شركة العمرة:</strong> ${umrahCo}</div>
                    <div><strong>🚗 السائق:</strong> ${driver}</div>
                    <div><strong>🅿️ اللوحة:</strong> ${plateNumber}</div>
                </div>
                <div style="margin-top:12px; padding-top:10px; border-top:1px solid #e2e8f0; font-size:11px; color:#94a3b8; text-align:center;">
                    🏢 SkyTouch · إدارة التشغيل
                </div>
            </div>
        `;
    } else if (templateId === 'drivers') {
        html = `
            <div style="font-family:Tajawal,sans-serif; padding:16px; background:white; border-radius:8px; border:1px solid #e2e8f0;">
                <div style="border-bottom:2px solid #f59e0b; padding-bottom:10px; margin-bottom:12px;">
                    <div style="font-size:18px; font-weight:900; color:#f59e0b;">🚐 طلب سائقين</div>
                    <div style="font-size:11px; color:#94a3b8;">${displayDate}</div>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:13px;">
                    <div><strong>التشغيل:</strong> #${opNumber}</div>
                    <div><strong>المجموعة:</strong> ${groupNumber}</div>
                    <div><strong>من:</strong> ${from}</div>
                    <div><strong>إلى:</strong> ${to}</div>
                    <div><strong>⏰ حضور المركبة:</strong> ${arrivalTime}</div>
                    <div><strong>👥 الركاب:</strong> ${paxCount}</div>
                    <div><strong>🤝 الوكيل:</strong> ${agent}</div>
                    <div><strong>🏢 شركة النقل:</strong> ${transportCo}</div>
                </div>
                <div style="margin-top:12px; padding-top:10px; border-top:1px solid #e2e8f0; font-size:11px; color:#94a3b8; text-align:center;">
                    🏢 SkyTouch · إدارة التشغيل
                </div>
            </div>
        `;
    } else if (templateId === 'dispatch') {
        html = `
            <div style="font-family:Tajawal,sans-serif; padding:16px; background:white; border-radius:8px; border:1px solid #e2e8f0;">
                <div style="border-bottom:2px solid #0ea5e9; padding-bottom:10px; margin-bottom:12px;">
                    <div style="font-size:18px; font-weight:900; color:#0ea5e9;">📋 طلب تفويج</div>
                    <div style="font-size:11px; color:#94a3b8;">${displayDate}</div>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:13px;">
                    <div><strong>التشغيل:</strong> #${opNumber}</div>
                    <div><strong>المجموعة:</strong> ${groupNumber}</div>
                    <div><strong>من:</strong> ${from}</div>
                    <div><strong>إلى:</strong> ${to}</div>
                    <div><strong>⏰ حضور المركبة:</strong> ${arrivalTime}</div>
                    <div><strong>👥 الركاب:</strong> ${paxCount}</div>
                    <div><strong>🤝 الوكيل:</strong> ${agent}</div>
                    <div><strong>🕋 شركة العمرة:</strong> ${umrahCo}</div>
                </div>
                <div style="margin-top:12px; padding-top:10px; border-top:1px solid #e2e8f0; font-size:11px; color:#94a3b8; text-align:center;">
                    🏢 SkyTouch · إدارة التشغيل
                </div>
            </div>
        `;
    } else {
        // قالب افتراضي
        html = `
            <div style="font-family:Tajawal,sans-serif; padding:16px; background:white; border-radius:8px; border:1px solid #e2e8f0;">
                <div style="border-bottom:2px solid #005f73; padding-bottom:10px; margin-bottom:12px;">
                    <div style="font-size:18px; font-weight:900; color:#005f73;">📋 بطاقة التشغيل</div>
                    <div style="font-size:11px; color:#94a3b8;">${displayDate}</div>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:13px;">
                    <div><strong>التشغيل:</strong> #${opNumber}</div>
                    <div><strong>المجموعة:</strong> ${groupNumber}</div>
                    <div><strong>من:</strong> ${from}</div>
                    <div><strong>إلى:</strong> ${to}</div>
                    <div><strong>⏰ حضور المركبة:</strong> ${arrivalTime}</div>
                    <div><strong>👥 الركاب:</strong> ${paxCount}</div>
                    <div><strong>🤝 الوكيل:</strong> ${agent}</div>
                    <div><strong>🏢 شركة النقل:</strong> ${transportCo}</div>
                    <div><strong>🕋 شركة العمرة:</strong> ${umrahCo}</div>
                    <div><strong>🚗 السائق:</strong> ${driver}</div>
                    <div><strong>🅿️ اللوحة:</strong> ${plateNumber}</div>
                </div>
                <div style="margin-top:12px; padding-top:10px; border-top:1px solid #e2e8f0; font-size:11px; color:#94a3b8; text-align:center;">
                    🏢 SkyTouch · إدارة التشغيل
                </div>
            </div>
        `;
    }
    
    return html;
}

// =========================================================
// ✅ سجل التعديلات (Audit Log) - مع معالجة التواريخ
// =========================================================

function logAudit(action, opNumber, field, oldValue, newValue, userEmail, movementKey) {
    try {
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Audit_Log');
        if (!sheet) {
            // إذا لم توجد الورقة، ننشئها
            sheet = ss.insertSheet('Audit_Log');
            var headers = [
                'Timestamp', 'User_Email', 'User_Name', 'Action', 
                'Operation_Number', 'Field', 'Old_Value', 'New_Value',
                'IP_Address', 'Session_ID', 'Movement_Key'
            ];
            sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
            sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
            sheet.setFrozenRows(1);
        }
        
        // ✅ جلب اسم المستخدم من ورقة Users
        var userName = '';
        if (userEmail) {
            var usersSheet = ss.getSheetByName('Users');
            if (usersSheet) {
                var usersData = usersSheet.getDataRange().getValues();
                var userHeaders = usersData[0];
                
                var colMap = {};
                userHeaders.forEach(function(header, index) {
                    if (header) {
                        colMap[header.toString().trim()] = index;
                    }
                });
                
                for (var i = 1; i < usersData.length; i++) {
                    var row = usersData[i];
                    var email = row[colMap['Email']] ? row[colMap['Email']].toString().trim() : '';
                    if (email.toLowerCase() === userEmail.toLowerCase()) {
                        var nameAR = row[colMap['Name']] || '';
                        var nameEN = row[colMap['Name_EN']] || '';
                        userName = nameAR || nameEN || userEmail;
                        break;
                    }
                }
            }
        }
        
        if (!userName) {
            userName = userEmail || 'unknown';
        }
        
        // ✅ ✅ ✅ معالجة القيم القديمة والجديدة (تنسيق التواريخ)
        var displayOld = oldValue;
        var displayNew = newValue;
        
        // ✅ إذا كانت القيمة كائن Date، نحوله إلى نص
        if (oldValue instanceof Date) {
            displayOld = Utilities.formatDate(oldValue, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm");
        } else if (typeof oldValue === 'string' && oldValue.includes('GMT')) {
            // إذا كان نصاً يحتوي على GMT، نستخرج الوقت
            var timeMatch = oldValue.match(/(\d{1,2}:\d{2})/);
            if (timeMatch) displayOld = timeMatch[0];
        }
        
        if (newValue instanceof Date) {
            displayNew = Utilities.formatDate(newValue, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm");
        } else if (typeof newValue === 'string' && newValue.includes('GMT')) {
            var timeMatch = newValue.match(/(\d{1,2}:\d{2})/);
            if (timeMatch) displayNew = timeMatch[0];
        }
        
        // ✅ ضمان وجود عمود Movement_Key (للأوراق القديمة)
        try {
          var lastCol = sheet.getLastColumn();
          var hdrs = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
          var mkIdx = hdrs.indexOf('Movement_Key');
          if (mkIdx === -1) {
            var newColPos = lastCol + 1;
            sheet.getRange(1, newColPos).setValue('Movement_Key').setFontWeight('bold');
          }
        } catch (e) {}

        // ✅ إضافة الصف
        var row = [
            new Date(),                          // Timestamp
            userEmail || '',                     // User_Email
            userName,                            // User_Name
            action || '',                        // Action
            opNumber || '',                      // Operation_Number
            field || '',                         // Field
            displayOld || '',                    // Old_Value (بعد التنسيق)
            displayNew || '',                    // New_Value (بعد التنسيق)
            '',                                  // IP_Address
            '',                                  // Session_ID
            movementKey || ''                    // Movement_Key
        ];
        
        sheet.appendRow(row);
        
        Logger.log('✅ تم تسجيل الحدث في Audit_Log: ' + action + ' - ' + opNumber + ' بواسطة ' + userName);
        
    } catch (e) {
        Logger.log('❌ فشل تسجيل السجل: ' + e.toString());
    }
}

// ✅ جلب بيانات سجل التعديلات (Audit Log)
function getAuditLogData() {
    try {
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Audit_Log');
        
        // ✅ إذا لم توجد الورقة، نعيد مصفوفة فارغة
        if (!sheet) {
            Logger.log('⚠️ ورقة Audit_Log غير موجودة');
            return [];
        }
        
        var values = sheet.getDataRange().getValues();
        if (values.length < 2) {
            Logger.log('⚠️ لا توجد بيانات في Audit_Log');
            return [];
        }
        
        var headers = values[0];
        var data = values.slice(1);
        
        // ✅ بناء خريطة الأعمدة
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        // ✅ تحويل البيانات إلى كائنات
        var result = [];
        for (var i = 0; i < data.length; i++) {
            var row = data[i];
            
            // ✅ معالجة التاريخ
            var timestamp = row[colMap['Timestamp']] || '';
            var formattedTimestamp = timestamp;
            if (timestamp instanceof Date) {
                formattedTimestamp = Utilities.formatDate(timestamp, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss");
            } else if (typeof timestamp === 'string' && timestamp.includes('GMT')) {
                var d = new Date(timestamp);
                if (!isNaN(d.getTime())) {
                    formattedTimestamp = Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss");
                }
            }
            
            result.push({
                Timestamp: formattedTimestamp,
                User_Email: row[colMap['User_Email']] || '',
                User_Name: row[colMap['User_Name']] || '',
                Action: row[colMap['Action']] || '',
                Operation_Number: row[colMap['Operation_Number']] || '',
                Field: row[colMap['Field']] || '',
                Old_Value: row[colMap['Old_Value']] || '',
                New_Value: row[colMap['New_Value']] || '',
                IP_Address: row[colMap['IP_Address']] || '',
                Session_ID: row[colMap['Session_ID']] || ''
            });
        }
        
        // ✅ ترتيب تنازلي (الأحدث أولاً)
        result.reverse();
        
        Logger.log('✅ تم جلب ' + result.length + ' سجل من Audit_Log');
        return result;
        
    } catch (e) {
        Logger.log('❌ خطأ في getAuditLogData: ' + e.toString());
        return [];
    }
}

// =========================================================
// ✅ التراجع عن التعديل (Undo) - للمدير فقط
// =========================================================

function undoAuditLog(payload) {
    try {
        var opNumber = payload.Operation_Number;
        var timestamp = payload.Timestamp;
        var field = payload.Field;
        var oldValue = payload.Old_Value;
        var newValue = payload.New_Value;
        var userEmail = payload.User_Email || 'unknown';
        
        // ✅ التحقق من الصلاحية (مدير فقط)
        var userRole = getUserRole(userEmail);
        if (userRole !== 'admin') {
            return { status: 'error', message: 'غير مصرح بهذا الإجراء' };
        }
        
        // ✅ جلب ورقة Main_Operations
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var mainSheet = ss.getSheetByName('Main_Operations');
        if (!mainSheet) {
            return { status: 'error', message: 'ورقة Main_Operations غير موجودة' };
        }
        
        // ✅ البحث عن الصف المطلوب
        var values = mainSheet.getDataRange().getValues();
        var headers = values[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        // ✅ التحقق من وجود الحقل
        if (colMap[field] === undefined) {
            return { status: 'error', message: 'الحقل "' + field + '" غير موجود' };
        }
        
        // ✅ البحث عن الصف
        var targetRow = -1;
        var targetDate = '';
        for (var i = 1; i < values.length; i++) {
            var row = values[i];
            var rowOp = row[colMap['Operation_Number']] ? row[colMap['Operation_Number']].toString().trim() : '';
            if (rowOp === opNumber) {
                targetRow = i + 1;
                targetDate = row[colMap['Date']] ? row[colMap['Date']].toString().trim() : '';
                break;
            }
        }
        
        if (targetRow === -1) {
            return { status: 'error', message: 'لم يتم العثور على التشغيل ' + opNumber };
        }
        
        // ✅ استعادة القيمة القديمة
        var colIndex = colMap[field] + 1;
        mainSheet.getRange(targetRow, colIndex).setValue(oldValue);
        
        // ✅ تسجيل عملية التراجع في Audit_Log
        logAudit(
            'UNDO',              // Action
            opNumber,            // Operation_Number
            field,               // Field
            newValue,            // Old_Value (القيمة التي تم التراجع عنها)
            oldValue,            // New_Value (القيمة المستعادة)
            userEmail            // User_Email
        );
        
        return { 
            status: 'success', 
            message: 'تم استعادة القيمة القديمة لـ "' + field + '"',
            operation: opNumber,
            field: field,
            restoredValue: oldValue
        };
        
    } catch (e) {
        return { status: 'error', message: e.toString() };
    }
}

// ✅ دالة مساعدة لجلب دور المستخدم
function getUserRole(email) {
    try {
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Users');
        if (!sheet) return 'user';
        
        var values = sheet.getDataRange().getValues();
        var headers = values[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        for (var i = 1; i < values.length; i++) {
            var row = values[i];
            var rowEmail = row[colMap['Email']] ? row[colMap['Email']].toString().trim() : '';
            if (rowEmail.toLowerCase() === email.toLowerCase()) {
                return row[colMap['Role']] || 'user';
            }
        }
        return 'user';
    } catch(e) {
        return 'user';
    }
}

// =========================================================
// ✅ جلب أرقام التشغيل والمجموعات حسب التاريخ (مع JSON.stringify)
// =========================================================
function getTripsByDate(dateValue) {
    try {
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Main_Operations');
        if (!sheet) {
            Logger.log('❌ ورقة Main_Operations غير موجودة');
            return JSON.stringify([]);
        }
        
        var values = sheet.getDataRange().getValues();
        if (values.length < 2) {
            Logger.log('❌ لا توجد بيانات في الورقة');
            return JSON.stringify([]);
        }
        
        var headers = values[0];
        var data = values.slice(2);
        
        // ✅ بناء خريطة الأعمدة
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        // ✅ تحويل التاريخ إلى تنسيق موحد
        var targetDate = dateValue.replace(/-/g, '/');
        Logger.log('📅 التاريخ المطلوب: ' + targetDate);
        
        // ✅ تصفية البيانات
        var result = [];
        
        for (var i = 0; i < data.length; i++) {
            var row = data[i];
            var rawDate = row[colMap['Date']] || '';
            var rowDate = '';
            
            // ✅ معالجة التاريخ
            if (rawDate instanceof Date) {
                rowDate = Utilities.formatDate(rawDate, Session.getScriptTimeZone(), "yyyy/MM/dd");
            } else {
                rowDate = rawDate.toString().trim().replace(/-/g, '/');
            }
            
            // ✅ مقارنة التاريخ
            if (rowDate === targetDate) {
                var opNumber = row[colMap['Operation_Number']] || '';
                var groupNumber = row[colMap['Group_Number']] || '';
                
                if (!opNumber && !groupNumber) continue;
                
                result.push({
                    Operation_Number: opNumber.toString(),
                    Group_Number: groupNumber.toString(),
                    From: (row[colMap['From']] || '').toString(),
                    To: (row[colMap['To']] || '').toString(),
                    Vehicle_Arrival_Time: (row[colMap['Vehicle_Arrival_Time']] || '').toString(),
                    Flight_Number_Time: (row[colMap['Flight_Number_Time']] || '').toString(),
                    Main_Driver: (row[colMap['Main_Driver']] || '').toString(),
                    Plate_Number: (row[colMap['Plate_Number']] || '').toString(),
                    Transport_Company: (row[colMap['Transport_Company']] || '').toString(),
                    Umrah_Company: (row[colMap['Umrah_Company']] || '').toString(),
                    Foreign_Agent: (row[colMap['Foreign_Agent']] || '').toString(),
                    Pax_Count: (row[colMap['Pax_Count']] || '').toString(),
                    Notes: (row[colMap['Notes']] || '').toString(),
                    Execution_Status: (row[colMap['Execution_Status']] || '').toString(),
                    Date: dateValue // ✅ نمرر التاريخ كنص
                });
            }
        }
        
        Logger.log('✅ تم العثور على ' + result.length + ' رحلة');
        
        // ✅ استخدام JSON.stringify لحل مشكلة التواريخ
        return JSON.stringify(result);
        
    } catch (e) {
        Logger.log('❌ خطأ: ' + e.toString());
        return JSON.stringify([]);
    }
}

// =========================================================
// ✅ جلب بيانات رحلة واحدة (مع JSON.stringify)
// =========================================================
function getTripByField(searchValue, searchField, dateValue) {
    try {
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Main_Operations');
        if (!sheet) {
            return JSON.stringify([]);
        }
        
        var values = sheet.getDataRange().getValues();
        if (values.length < 2) {
            return JSON.stringify([]);
        }
        
        var headers = values[0];
        var data = values.slice(2);
        
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        var targetDate = dateValue ? dateValue.replace(/-/g, '/') : '';
        var searchFieldKey = (searchField === 'operation') ? 'Operation_Number' : 'Group_Number';
        var result = [];
        
        for (var i = 0; i < data.length; i++) {
            var row = data[i];
            var rowValue = row[colMap[searchFieldKey]] || '';
            var rowDate = row[colMap['Date']] || '';
            
            if (rowDate instanceof Date) {
                rowDate = Utilities.formatDate(rowDate, Session.getScriptTimeZone(), "yyyy/MM/dd");
            } else {
                rowDate = rowDate.toString().trim().replace(/-/g, '/');
            }
            
            if (rowValue.toString().trim() === searchValue.toString().trim()) {
                if (targetDate && rowDate !== targetDate) continue;
                
                result.push({
                    Operation_Number: (row[colMap['Operation_Number']] || '').toString(),
                    Group_Number: (row[colMap['Group_Number']] || '').toString(),
                    Date: dateValue || rowDate,
                    From: (row[colMap['From']] || '').toString(),
                    To: (row[colMap['To']] || '').toString(),
                    Vehicle_Arrival_Time: (row[colMap['Vehicle_Arrival_Time']] || '').toString(),
                    Flight_Number_Time: (row[colMap['Flight_Number_Time']] || '').toString(),
                    Main_Driver: (row[colMap['Main_Driver']] || '').toString(),
                    Plate_Number: (row[colMap['Plate_Number']] || '').toString(),
                    Transport_Company: (row[colMap['Transport_Company']] || '').toString(),
                    Umrah_Company: (row[colMap['Umrah_Company']] || '').toString(),
                    Foreign_Agent: (row[colMap['Foreign_Agent']] || '').toString(),
                    Pax_Count: (row[colMap['Pax_Count']] || '').toString(),
                    Notes: (row[colMap['Notes']] || '').toString(),
                    Execution_Status: (row[colMap['Execution_Status']] || '').toString()
                });
                
                if (searchField === 'operation') break;
            }
        }
        
        return JSON.stringify(result);
        
    } catch (e) {
        Logger.log('❌ خطأ: ' + e.toString());
        return JSON.stringify([]);
    }
}

// =========================================================
// ✅ جلب رحلة واحدة محددة (برقم المجموعة + رقم التشغيل + التاريخ)
// =========================================================
function getSingleTripData(groupNumber, operationNumber, tripDate) {
    try {
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Main_Operations');
        if (!sheet) return [];
        
        var lastRow = sheet.getLastRow();
        if (lastRow < 3) return [];
        
        var range = sheet.getRange(3, 1, lastRow - 2, 22);
        var rows = range.getValues();
        
        var targetGroup = (groupNumber + "").toString().replace(/[,\s]/g, "").trim();
        var targetDate = tripDate ? tripDate.replace(/-/g, '/') : '';
        var results = [];
        
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            var sheetGroup = (r[3] + "").toString().replace(/[,\s]/g, "").trim();
            
            // ✅ شرط 1: مطابقة رقم المجموعة
            if (sheetGroup !== targetGroup) continue;
            
            // ✅ تنسيق التاريخ
            var sheetDate = r[1];
            if (sheetDate instanceof Date) {
                sheetDate = Utilities.formatDate(sheetDate, Session.getScriptTimeZone(), "yyyy/MM/dd");
            } else {
                sheetDate = (sheetDate || "").toString().trim().replace(/-/g, '/');
            }
            
            // ✅ شرط 2: مطابقة التاريخ (إذا تم تمريره)
            if (targetDate && sheetDate !== targetDate) continue;
            
            // ✅ شرط 3: مطابقة رقم التشغيل (إذا تم تمريره)
            if (operationNumber) {
                var sheetOp = (r[2] + "").toString().trim();
                if (sheetOp !== operationNumber.toString().trim()) continue;
            }
            
            // ✅ إضافة الرحلة إلى النتائج
            results.push({
                Date: sheetDate,
                Operation_Number: (r[2] || "").toString().trim(),
                Group_Number: (r[3] || "").toString().trim(),
                Pax_Count: (r[4] || "").toString().trim(),
                Buses_Needed: (r[5] || "").toString().trim(),
                Flight_Number_Time: (r[6] || "").toString().trim(),
                Movement_Type: (r[7] || "").toString().trim(),
                From: (r[8] || "").toString().trim(),
                To: (r[9] || "").toString().trim(),
                Vehicle_Arrival_Time: formatTime24h(r[10]),
                Foreign_Agent: (r[11] || "").toString().trim(),
                Umrah_Company: (r[12] || "").toString().trim(),
                Transport_Company: (r[13] || "").toString().trim(),
                Main_Driver: (r[14] || "").toString().replace(/[\r\n\t]+/g, " ").trim(),
                Plate_Number: (r[15] || "").toString().trim(),
                Main_Transport_Company: (r[16] || "").toString().trim(),
                Amount_SAR: (r[17] || "").toString().trim(),
                Payment_Status: (r[18] || "").toString().trim(),
                Notes: (r[19] || "").toString().trim(),
                Execution_Status: (r[20] || "").toString().trim(),
                Group_Leader_Mobile: (r[21] || "").toString().trim()
            });
        }
        
        return results;
        
    } catch (e) {
        Logger.log("❌ خطأ في getSingleTripData: " + e.toString());
        return { error: e.toString() };
    }
}

// =========================================================
// ✅ فتح نافذة تعيين السائقين كـ Modal (بدون توكن)
// =========================================================
function showDriverMergeModal() {
    var html = HtmlService.createTemplateFromFile('driver_merge')
        .evaluate()
        .setWidth(1200)
        .setHeight(800)
        .setSandboxMode(HtmlService.SandboxMode.IFRAME);
    SpreadsheetApp.getUi().showModalDialog(html, '🚀 تعيين السائقين');
}

// =======================================================
// ✅ مسار خاص لصفحة تعيين السائقين (للفتح العائم)
// =======================================================
function showDriverMergeAsDialog() {
  var html = HtmlService.createTemplateFromFile('driver_merge')
      .evaluate()
      .setWidth(1300)
      .setHeight(800)
      .setSandboxMode(HtmlService.SandboxMode.IFRAME);
  SpreadsheetApp.getUi().showModalDialog(html, '🚀 تعيين السائقين');
}

// =======================================================
// ✅ فتح نافذة تعيين السائقين من القائمة (طريقة آمنة)
// =======================================================
function showDriverMergeStandalone() {
    var html = HtmlService.createTemplateFromFile('driver_merge')
        .evaluate()
        .setWidth(1300)
        .setHeight(850)
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
        .setSandboxMode(HtmlService.SandboxMode.IFRAME);
    SpreadsheetApp.getUi().showModalDialog(html, '🚀 تعيين السائقين');
}
// ============================================================
// ✅ نظام سجل دخول المستخدمين (Login History)
// ============================================================

// ✅ دالة تسجيل حدث في Login_History
function logLoginHistory(action, opNumber, details, userEmail, movementKey) {
    try {
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Login_History');
        
        // ✅ إنشاء الورقة مع Movement_Key إن لم توجد
        if (!sheet) {
            sheet = ss.insertSheet('Login_History');
            var headers = [
                'Timestamp', 'User_Email', 'User_Name', 'Action',
                'Operation_Number', 'Details', 'Session_ID', 'Movement_Key'
            ];
            sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
            sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
            sheet.setFrozenRows(1);
        }
        
        // ✅ تأكد من وجود عمود Movement_Key في الأوراق القديمة
        try {
            var lastCol = sheet.getLastColumn();
            var hdrs = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
            var hasMk = false;
            for (var k = 0; k < hdrs.length; k++) {
                if (String(hdrs[k] || '').trim() === 'Movement_Key') { hasMk = true; break; }
            }
            if (!hasMk) {
                sheet.getRange(1, lastCol + 1).setValue('Movement_Key').setFontWeight('bold');
            }
        } catch (e) {}
        
        // ✅ جلب اسم المستخدم
        var userName = '';
        if (userEmail) {
            var usersSheet = ss.getSheetByName('Users');
            if (usersSheet) {
                var usersData = usersSheet.getDataRange().getValues();
                var userHeaders = usersData[0];
                var colMap = {};
                userHeaders.forEach(function(header, index) {
                    if (header) colMap[header.toString().trim()] = index;
                });
                
                for (var i = 1; i < usersData.length; i++) {
                    var row = usersData[i];
                    var email = row[colMap['Email']] ? row[colMap['Email']].toString().trim() : '';
                    if (email.toLowerCase() === userEmail.toLowerCase()) {
                        userName = row[colMap['Name']] || row[colMap['Name_EN']] || userEmail;
                        break;
                    }
                }
            }
        }
        
        if (!userName) userName = userEmail || 'unknown';
        
        var sessionId = Session.getActiveUser().getEmail() + '_' + new Date().getTime();
        
        var now = new Date();

        var row = [
            now,
            userEmail || '',
            userName,
            action || '',
            opNumber || '',
            details || '',
            sessionId,
            movementKey || ''
        ];
        
        sheet.appendRow(row);
        
        Logger.log('✅ تم تسجيل الحدث: ' + action + ' بواسطة ' + userName);
        
    } catch (e) {
        Logger.log('❌ فشل تسجيل سجل الدخول: ' + e.toString());
    }
}

// ✅ دالة تسجيل الدخول
function logLogin(userEmail) {
    logLoginHistory('LOGIN', '', 'تسجيل دخول', userEmail);
}

// ✅ دالة تسجيل الخروج
function logLogout(userEmail) {
    logLoginHistory('LOGOUT', '', 'تسجيل خروج', userEmail);
}

// ✅ دالة تسجيل إضافة رحلة
function logInsert(opNumber, details, userEmail, movementKey) {
    logLoginHistory('INSERT', opNumber, details, userEmail, movementKey);
}

function logUpdate(opNumber, details, userEmail, movementKey) {
    // ✅ تنظيف التفاصيل من التواريخ الغريبة
    var cleanDetails = details;
    if (details && details.includes('Sat Dec 30 1899')) {
        // استخراج الوقت فقط من النص
        var timeMatch = details.match(/(\d{1,2}:\d{2})/g);
        if (timeMatch && timeMatch.length >= 2) {
            cleanDetails = details.replace(/Sat Dec 30 1899 \d{1,2}:\d{2}:\d{2} GMT\+\d+ \([^)]+\)/, timeMatch[0]);
        }
    }
    logLoginHistory('UPDATE', opNumber, cleanDetails, userEmail, movementKey);
}

// ✅ دالة تسجيل حذف
function logDelete(opNumber, details, userEmail, movementKey) {
    logLoginHistory('DELETE', opNumber, details, userEmail, movementKey);
}

// ✅ دالة تسجيل تعيين سائق
function logAssign(opNumber, details, userEmail, movementKey) {
    logLoginHistory('ASSIGN', opNumber, details, userEmail, movementKey);
}

// ✅ دالة تسجيل طباعة
function logPrint(opNumber, details, userEmail, movementKey) {
    logLoginHistory('PRINT', opNumber, details, userEmail, movementKey);
}

// ✅ دالة تسجيل تصدير
function logExport(opNumber, details, userEmail) {
    logLoginHistory('EXPORT', opNumber, details, userEmail, movementKey);
}
// ✅ جلب سجل الدخول
function getLoginHistory() {
    try {
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Login_History');
        if (!sheet) return [];
        
        var data = sheet.getDataRange().getValues();
        if (data.length < 2) return [];
        
        var headers = data[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        var result = [];
        for (var i = 1; i < data.length; i++) {
            var row = data[i];
            var timestamp = row[colMap['Timestamp']] || '';
            if (timestamp instanceof Date) {
                timestamp = Utilities.formatDate(timestamp, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss");
            }
            result.push({
                Timestamp: timestamp,
                User_Name: row[colMap['User_Name']] || '',
                Action: row[colMap['Action']] || '',
                Details: row[colMap['Details']] || ''
            });
        }
        
        result.reverse(); // الأحدث أولاً
        return result;
        
    } catch(e) {
        Logger.log('❌ خطأ في getLoginHistory: ' + e.toString());
        return [];
    }
}
// ============================================================
// ✅ دوال تسجيل إضافية لسجل المستخدمين
// ============================================================

// ✅ تسجيل إغلاق المتصفح
function logBrowserClose(userEmail) {
    logLoginHistory('BROWSER_CLOSE', '', 'إغلاق المتصفح', userEmail);
}

// ✅ تسجيل إرسال واتساب
function logWhatsApp(opNumber, details, userEmail, movementKey) {
    logLoginHistory('WHATSAPP', opNumber, details, userEmail, movementKey);
}

// ✅ تسجيل إضافة رحلة (مع منع التكرار للدورات الكاملة)
var _cycleInsertLogged = false;

function logInsertTrip(opNumber, details, userEmail, isCycle) {
    // ✅ إذا كانت دورة كاملة، نمنع تسجيل الرحلات الفردية
    if (isCycle === true) {
        // نسجل الدورة الكاملة مرة واحدة فقط
        if (!_cycleInsertLogged) {
            _cycleInsertLogged = true;
            logLoginHistory('INSERT', opNumber, details, userEmail, movementKey);
            // نعيد تعيين المتغير بعد ثانية
            setTimeout(function() {
                _cycleInsertLogged = false;
            }, 2000);
        }
        return;
    }
    
    // ✅ رحلة فردية - تسجيل عادي
    logLoginHistory('INSERT', opNumber, details, userEmail, movementKey);
}

// ✅ تسجيل طباعة
function logPrintAction(opNumber, details, userEmail) {
    logLoginHistory('PRINT', opNumber, details, userEmail);
}
// ============================================================
// ✅ جلب بيانات رحلة فردية بواسطة رقم التشغيل
// ============================================================
function getTripByOperationNumber(opNumber) {
    try {
        if (!opNumber) return null;
        
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Main_Operations');
        if (!sheet) return null;
        
        var data = sheet.getDataRange().getValues();
        if (data.length < 2) return null;
        
        var headers = data[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        for (var i = 1; i < data.length; i++) {
            var row = data[i];
            var rowOp = row[colMap['Operation_Number']];
            if (rowOp && rowOp.toString().trim() === opNumber.toString().trim()) {
                var rowDate = row[colMap['Date']];
                if (rowDate instanceof Date) {
                    rowDate = Utilities.formatDate(rowDate, Session.getScriptTimeZone(), "yyyy-MM-dd");
                } else {
                    rowDate = (rowDate || "").toString().trim().replace(/-/g, '/');
                }
                
                // ✅ جلب جميع الحقول
                return {
                    Operation_Number: (row[colMap['Operation_Number']] || '').toString().trim(),
                    Date: rowDate || '',
                    From: (row[colMap['From']] || '').toString().trim(),
                    To: (row[colMap['To']] || '').toString().trim(),
                    Movement_Type: (row[colMap['Movement_Type']] || '').toString().trim(),
                    Vehicle_Arrival_Time: (row[colMap['Vehicle_Arrival_Time']] || '').toString().trim(),
                    Flight_Number_Time: (row[colMap['Flight_Number_Time']] || '').toString().trim(),
                    Foreign_Agent: (row[colMap['Foreign_Agent']] || '').toString().trim(),
                    Umrah_Company: (row[colMap['Umrah_Company']] || '').toString().trim(),
                    Transport_Company: (row[colMap['Transport_Company']] || '').toString().trim(),
                    Main_Transport_Company: (row[colMap['Main_Transport_Company']] || '').toString().trim(),
                    Main_Driver: (row[colMap['Main_Driver']] || '').toString().replace(/[\r\n\t]+/g, " ").trim(),
                    Plate_Number: (row[colMap['Plate_Number']] || '').toString().trim(),
                    Group_Number: (row[colMap['Group_Number']] || '').toString().trim(),
                    Pax_Count: (row[colMap['Pax_Count']] || '').toString().trim(),
                    Group_Leader_Mobile: (row[colMap['Group_Leader_Mobile']] || '').toString().trim(),
                    Notes: (row[colMap['Notes']] || '').toString().trim(),
                    Execution_Status: (row[colMap['Execution_Status']] || '').toString().trim(),
                    Amount_SAR: (row[colMap['Amount_SAR']] || '').toString().trim(),
                    Selling_Price: (row[colMap['Selling_Price']] || '').toString().trim(),
                    Record_Type: (row[colMap['Record_Type']] || '').toString().trim(),
                    Buses_Needed: (row[colMap['Buses_Needed']] || '').toString().trim(),
                    Payment_Status: (row[colMap['Payment_Status']] || '').toString().trim()
                };
            }
        }
        return null;
    } catch(e) {
        Logger.log('❌ خطأ في getTripByOperationNumber: ' + e.toString());
        return null;
    }
}
// ============================================================
// ✅ فتح التقرير المالي كنافذة مستقلة (Popup)
// ============================================================
function showFinanceReport() {
  try {
    var html = HtmlService.createTemplateFromFile('finance_report')
      .evaluate()
      .setTitle('📊 التقرير المالي المتكامل — SkyTouch')
      .setWidth(1400)
      .setHeight(900)
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    
    // ✅ فتح كنافذة مستقلة (Popup) بدلاً من Modal
    SpreadsheetApp.getUi().showModalDialog(html, '📊 التقرير المالي المتكامل');
  } catch (e) {
    SpreadsheetApp.getUi().alert('❌ خطأ: ' + e.toString());
  }
}
// ============================================================
// ✅ فتح التقرير المالي كنافذة مستقلة (Popup)
// ============================================================
function openFinancePopup() {
  try {
    var template = HtmlService.createTemplateFromFile('finance_report');
    template.authToken = Auth_issueSheetSession_();
    template.webAppUrl = ScriptApp.getService().getUrl();
    var html = template.evaluate()
      .setTitle('📊 التقرير المالي المتكامل — SkyTouch')
      .setWidth(1000)
      .setHeight(900)
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    
    // ✅ استخدام showModalDialog مع عرض أكبر
    SpreadsheetApp.getUi().showModalDialog(html, '📊 التقرير المالي المتكامل');
  } catch (e) {
    SpreadsheetApp.getUi().alert('❌ خطأ: ' + e.toString());
  }
}
//فتح التقرير المالي كصفحة منبثقة
function getFinanceReportHTML() {
  var tpl = HtmlService.createTemplateFromFile('finance_report');
  tpl.authToken = Auth_issueSheetSession_();
  var html = tpl
    .evaluate()
    .getContent();
  return html;
}

function getAllOperationNumbers() {
    try {
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Main_Operations');
        if (!sheet) return [];
        
        var data = sheet.getDataRange().getValues();
        if (data.length < 2) return [];
        
        var headers = data[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        var opCol = colMap['Operation_Number'];
        if (opCol === undefined) return [];
        
        var results = [];
        for (var i = 1; i < data.length; i++) {
            var val = data[i][opCol];
            if (val && val.toString().trim() !== '') {
                results.push(val.toString().trim());
            }
        }
        
        results = results.filter(function(item, index) {
            return results.indexOf(item) === index;
        }).sort();
        
        return results;
    } catch (e) {
        Logger.log('❌ getAllOperationNumbers error: ' + e.toString());
        return [];
    }
}

function getAllGroupNumbers() {
    try {
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Main_Operations');
        if (!sheet) return [];
        
        var data = sheet.getDataRange().getValues();
        if (data.length < 2) return [];
        
        var headers = data[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        var groupCol = colMap['Group_Number'];
        if (groupCol === undefined) return [];
        
        var results = [];
        var seen = {};
        for (var i = 1; i < data.length; i++) {
            var val = data[i][groupCol];
            if (val && val.toString().trim() !== '') {
                var text = val.toString().trim();
                // ✅ لا نقسم النص، نحتفظ به كاملاً
                if (!seen[text]) {
                    seen[text] = true;
                    results.push(text);
                }
            }
        }
        
        results.sort();
        return results;
    } catch (e) {
        Logger.log('❌ getAllGroupNumbers error: ' + e.toString());
        return [];
    }
}
/**
 * ترجمة نص ديناميكي من ورقة Lists
 * @param {string} text - النص المراد ترجمته
 * @param {string} type - نوع النص (transport, location, movement)
 * @param {string} lang - اللغة المطلوبة (EN, BN, UR)
 * @returns {string} - النص المترجم أو النص الأصلي
 */
function translateDynamicText(text, type, lang) {
    try {
        if (!text) return '';
        if (lang === 'AR' || lang === 'UR') return text;
        
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Lists');
        if (!sheet) return text;
        
        var data = sheet.getDataRange().getValues();
        if (data.length < 2) return text;
        
        var headers = data[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        // ✅ تحديد الأعمدة حسب النوع
        var arCol, enCol, bnCol, urCol;
        if (type === 'transport') {
            arCol = colMap['Transport_Companies'];
            enCol = colMap['Transport_Companies_EN'];
            bnCol = colMap['Transport_Companies_BN'] || colMap['Transport_Companies_EN'];
            urCol = colMap['Transport_Companies_UR'] || colMap['Transport_Companies_EN'];
        } else if (type === 'location') {
            arCol = colMap['Locations'];
            enCol = colMap['Location_Name_EN'];
            bnCol = colMap['Location_Name_BN'] || colMap['Location_Name_EN'];
            urCol = colMap['Location_Name_UR'] || colMap['Location_Name_EN'];
        } else if (type === 'movement') {
            arCol = colMap['Movement_Types'];
            enCol = colMap['Movement_Types_EN'];
            bnCol = colMap['Movement_Types_BN'] || colMap['Movement_Types_EN'];
            urCol = colMap['Movement_Types_UR'] || colMap['Movement_Types_EN'];
        } else {
            return text;
        }
        
        if (arCol === undefined) return text;
        
        var targetText = text.toString().trim();
        for (var i = 1; i < data.length; i++) {
            var row = data[i];
            var arName = row[arCol] ? row[arCol].toString().trim() : '';
            if (arName === targetText) {
                if (lang === 'EN' && enCol !== undefined) {
                    return row[enCol] ? row[enCol].toString().trim() : text;
                }
                if (lang === 'BN' && bnCol !== undefined) {
                    return row[bnCol] ? row[bnCol].toString().trim() : text;
                }
                if (lang === 'UR' && urCol !== undefined) {
                    return row[urCol] ? row[urCol].toString().trim() : text;
                }
                return text;
            }
        }
        return text;
    } catch(e) {
        Logger.log('❌ translateDynamicText error: ' + e.toString());
        return text;
    }
}

/**
 * ترجمة مجموعة من النصوص دفعة واحدة (للحصول على أداء أفضل)
 * @param {Array} items - مصفوفة من النصوص
 * @param {string} type - نوع النصوص
 * @param {string} lang - اللغة المطلوبة
 * @returns {Object} - كائن { النص_الأصلي: النص_المترجم }
 */
function translateBatch(items, type, lang) {
    try {
        if (!items || items.length === 0) return {};
        if (lang === 'AR' || lang === 'UR') {
            var result = {};
            items.forEach(function(item) {
                if (item) result[item] = item;
            });
            return result;
        }
        
        var ss = SpreadsheetApp.getActiveSpreadsheet();
        var sheet = ss.getSheetByName('Lists');
        if (!sheet) {
            var fallback = {};
            items.forEach(function(item) {
                if (item) fallback[item] = item;
            });
            return fallback;
        }
        
        var data = sheet.getDataRange().getValues();
        if (data.length < 2) {
            var fallback = {};
            items.forEach(function(item) {
                if (item) fallback[item] = item;
            });
            return fallback;
        }
        
        var headers = data[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        // ✅ تحديد الأعمدة حسب النوع
        var arCol, enCol, bnCol, urCol;
        if (type === 'transport') {
            arCol = colMap['Transport_Companies'];
            enCol = colMap['Transport_Companies_EN'];
            bnCol = colMap['Transport_Companies_BN'] || colMap['Transport_Companies_EN'];
            urCol = colMap['Transport_Companies_UR'] || colMap['Transport_Companies_EN'];
        } else if (type === 'location') {
            arCol = colMap['Locations'];
            enCol = colMap['Location_Name_EN'];
            bnCol = colMap['Location_Name_BN'] || colMap['Location_Name_EN'];
            urCol = colMap['Location_Name_UR'] || colMap['Location_Name_EN'];
        } else if (type === 'movement') {
            arCol = colMap['Movement_Types'];
            enCol = colMap['Movement_Types_EN'];
            bnCol = colMap['Movement_Types_BN'] || colMap['Movement_Types_EN'];
            urCol = colMap['Movement_Types_UR'] || colMap['Movement_Types_EN'];
        } else {
            var fallback = {};
            items.forEach(function(item) {
                if (item) fallback[item] = item;
            });
            return fallback;
        }
        
        if (arCol === undefined) {
            var fallback = {};
            items.forEach(function(item) {
                if (item) fallback[item] = item;
            });
            return fallback;
        }
        
        // ✅ بناء خريطة الترجمة
        var translationMap = {};
        var itemSet = {};
        items.forEach(function(item) {
            if (item) itemSet[item.toString().trim()] = true;
        });
        
        for (var i = 1; i < data.length; i++) {
            var row = data[i];
            var arName = row[arCol] ? row[arCol].toString().trim() : '';
            if (arName && itemSet[arName]) {
                if (lang === 'EN' && enCol !== undefined) {
                    translationMap[arName] = row[enCol] ? row[enCol].toString().trim() : arName;
                } else if (lang === 'BN' && bnCol !== undefined) {
                    translationMap[arName] = row[bnCol] ? row[bnCol].toString().trim() : arName;
                } else if (lang === 'UR' && urCol !== undefined) {
                    translationMap[arName] = row[urCol] ? row[urCol].toString().trim() : arName;
                } else {
                    translationMap[arName] = arName;
                }
            }
        }
        
        // ✅ إضافة القيم التي لم يتم العثور عليها
        items.forEach(function(item) {
            if (item) {
                var key = item.toString().trim();
                if (!translationMap[key]) {
                    translationMap[key] = item;
                }
            }
        });
        
        return translationMap;
    } catch(e) {
        Logger.log('❌ translateBatch error: ' + e.toString());
        var fallback = {};
        items.forEach(function(item) {
            if (item) fallback[item] = item;
        });
        return fallback;
    }
}
/**
 * ================================================================
 * تحويل جميع Movement_Key إلى الصيغة المختصرة:
 * MV-000001
 *
 * هذا الكود:
 * 1) ينشئ نسخة احتياطية من Main_Operations.
 * 2) لا يغير Record_Type إطلاقاً.
 * 3) لا يغير التواريخ أو المسارات أو الأسعار أو أرقام التشغيل.
 * 4) يعطي كل صف رحلة له Operation_Number مفتاحاً فريداً ومتسلسلاً.
 * 5) يزيل Checkbox وData Validation من Movement_Key.
 * 6) يحول العمود إلى نص.
 * 7) يسجل العملية في Movement_Key_Migration_Log.
 *
 * تنبيه:
 * شغّل هذه الدالة مرة واحدة فقط على النسخة التجريبية.
 * ================================================================
 */
function migrateAllMovementKeysToShortFormat() {
  _requireOwner_();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');

    if (!sheet) {
      throw new Error('ورقة Main_Operations غير موجودة.');
    }

    var lastRow = sheet.getLastRow();
    var lastColumn = sheet.getLastColumn();

    if (lastRow < 2) {
      throw new Error('لا توجد سجلات لترحيلها.');
    }

    // نسخة احتياطية قبل تغيير أي قيمة.
    var backup = createShortMovementKeyBackup_(ss, sheet);

    var range = sheet.getRange(1, 1, lastRow, lastColumn);
    var values = range.getValues();

    var headers = values[0].map(function (value) {
      return String(value || '').trim();
    });

    var col = {};
    headers.forEach(function (header, index) {
      if (header) col[header] = index;
    });

    if (col['Movement_Key'] === undefined) {
      throw new Error('عمود Movement_Key غير موجود.');
    }

    if (col['Operation_Number'] === undefined) {
      throw new Error('عمود Operation_Number غير موجود.');
    }

    var movementKeyColumn = col['Movement_Key'] + 1;
    var movementKeyRange = sheet.getRange(
      2,
      movementKeyColumn,
      Math.max(lastRow - 1, 1),
      1
    );

    // إزالة Checkbox وقواعد التحقق من العمود.
    try {
      movementKeyRange.removeCheckboxes();
    } catch (ignore) {}

    movementKeyRange.clearDataValidations();
    movementKeyRange.setNumberFormat('@');

    var sequence = 1;
    var convertedRows = 0;
    var skippedRows = 0;

    // الترتيب المستخدم هو ترتيب الصفوف الحالي داخل Main_Operations.
    // لا يتم تغيير Record_Type أو أي حقل آخر.
    for (var rowIndex = 1; rowIndex < values.length; rowIndex++) {
      var operationNumber = String(
        values[rowIndex][col['Operation_Number']] || ''
      ).trim();

      // الصفوف بلا رقم تشغيل لا تعتبر رحلة تشغيلية، لذلك لا نعدلها.
      if (!operationNumber) {
        skippedRows++;
        continue;
      }

      values[rowIndex][col['Movement_Key']] = formatShortMovementKey_(sequence);
      sequence++;
      convertedRows++;
    }

    // كتابة كل التغييرات دفعة واحدة.
    range.setValues(values);

    sheet
      .getRange(3, movementKeyColumn, Math.max(lastRow - 1, 1), 1)
      .setNumberFormat('@');

    // حفظ آخر رقم تم استخدامه لتبدأ السجلات الجديدة من الرقم التالي.
    var lastAssignedNumber = Math.max(sequence - 1, 0);
    PropertiesService
      .getDocumentProperties()
      .setProperty('LAST_MOVEMENT_KEY_NUMBER', String(lastAssignedNumber));

    var log = getOrCreateShortMovementKeyLog_(ss);
    log.appendRow([
      new Date(),
      Session.getActiveUser().getEmail() || 'unknown',
      sheet.getName(),
      backup.getName(),
      convertedRows,
      skippedRows,
      lastAssignedNumber,
      'تم تحويل المعرفات إلى MV-000001 مع الحفاظ على Record_Type'
    ]);

    SpreadsheetApp.flush();

    return {
      status: 'ok',
      message: 'تم تحويل Movement_Key بنجاح.',
      backupSheet: backup.getName(),
      convertedRows: convertedRows,
      skippedRows: skippedRows,
      lastAssignedNumber: lastAssignedNumber,
      nextKey: formatShortMovementKey_(lastAssignedNumber + 1)
    };

  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

/**
 * إنشاء مفتاح مختصر من 6 أرقام.
 * مثال: MV-000001
 */
function formatShortMovementKey_(number) {
  var n = Number(number);

  if (!isFinite(n) || n < 1) {
    throw new Error('رقم Movement_Key غير صالح: ' + number);
  }

  if (n > 999999) {
    throw new Error('تم تجاوز الحد الأقصى للصيغة الحالية MV-999999.');
  }

  return 'MV-' + ('000000' + n).slice(-6);
}

/**
 * حجز مجموعة مفاتيح دفعة واحدة للرحلات الجديدة.
 * يجب استدعاؤها داخل عملية الحفظ التي تستخدم LockService.
 */
function allocateShortMovementKeys_(count) {
  var total = Number(count);

  if (!isFinite(total) || total < 1 || Math.floor(total) !== total) {
    throw new Error('عدد Movement_Key المطلوب غير صالح.');
  }

  var properties = PropertiesService.getDocumentProperties();
  var last = Number(properties.getProperty('LAST_MOVEMENT_KEY_NUMBER') || 0);

  // حماية إضافية: إذا كانت الخاصية غير موجودة، نقرأ أكبر رقم من الورقة.
  if (!last) {
    last = getLargestShortMovementKeyNumber_();
  }

  var keys = [];
  for (var i = 1; i <= total; i++) {
    keys.push(formatShortMovementKey_(last + i));
  }

  properties.setProperty(
    'LAST_MOVEMENT_KEY_NUMBER',
    String(last + total)
  );

  return keys;
}

/**
 * قراءة أكبر رقم مختصر موجود في Main_Operations.
 */
function getLargestShortMovementKeyNumber_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Main_Operations');

  if (!sheet || sheet.getLastRow() < 2) return 0;

  var lastColumn = sheet.getLastColumn();
  var headers = sheet
    .getRange(1, 1, 1, lastColumn)
    .getValues()[0]
    .map(function (value) {
      return String(value || '').trim();
    });

  var index = headers.indexOf('Movement_Key');
  if (index < 0) return 0;

  var values = sheet
    .getRange(3, index + 1, sheet.getLastRow() - 1, 1)
    .getDisplayValues();

  var max = 0;

  values.forEach(function (row) {
    var text = String(row[0] || '').trim();
    var match = text.match(/^MV-(\d{1,6})$/i);

    if (match) {
      var number = Number(match[1]);
      if (number > max) max = number;
    }
  });

  return max;
}


function createShortMovementKeyBackup_(ss, sourceSheet) {
  var stamp = Utilities.formatDate(
    new Date(),
    Session.getScriptTimeZone(),
    'yyyyMMdd_HHmmss'
  );

  var baseName = 'Backup_ShortMovementKeys_' + stamp;
  var name = baseName;
  var counter = 1;

  while (ss.getSheetByName(name)) {
    name = baseName + '_' + counter;
    counter++;
  }

  var backup = sourceSheet.copyTo(ss);
  backup.setName(name);
  return backup;
}

function getOrCreateShortMovementKeyLog_(ss) {
  var sheet = ss.getSheetByName('Movement_Key_Migration_Log');

  if (!sheet) {
    sheet = ss.insertSheet('Movement_Key_Migration_Log');
    sheet.appendRow([
      'Timestamp',
      'User_Email',
      'Source_Sheet',
      'Backup_Sheet',
      'Converted_Rows',
      'Skipped_Rows',
      'Last_Assigned_Number',
      'Result'
    ]);
    sheet.setFrozenRows(1);
  }

  return sheet;
}
// ============================================================
// 📊 إحصائيات سريعة لصفحة البداية
// ============================================================
function getTodayQuickStats() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');
    if (!sheet || sheet.getLastRow() < 3) {
      return { operations: 0, trips: 0, pax: 0, noDriver: 0 };
    }
    
    var lastRow = sheet.getLastRow();
    var range = sheet.getRange(3, 1, lastRow - 2, 22);
    var rows = range.getValues();
    
    // ✅ تاريخ اليوم بتنسيق yyyy/MM/dd
    var today = new Date();
    var todayStr = Utilities.formatDate(
      today,
      Session.getScriptTimeZone(),
      "yyyy/MM/dd"
    );
    
    var opsSet = {};       // لتخزين أرقام التشغيل الفريدة
    var tripsCount = 0;
    var totalPax = 0;
    var noDriverCount = 0;
    
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      
      // ✅ تنسيق تاريخ الصف
      var rowDate = r[1];
      if (rowDate instanceof Date) {
        rowDate = Utilities.formatDate(
          rowDate,
          Session.getScriptTimeZone(),
          "yyyy/MM/dd"
        );
      } else {
        rowDate = (rowDate || "").toString().trim().replace(/-/g, '/');
      }
      
      // ✅ فلترة: تاريخ اليوم فقط
      if (rowDate !== todayStr) continue;
      
      var opNumber = (r[2] || "").toString().trim();
      if (!opNumber) continue;
      
      // ✅ عدّ التشغيلات الفريدة
      opsSet[opNumber] = true;
      
      // ✅ عدّ الرحلات
      tripsCount++;
      
      // ✅ مجموع الركاب
      var pax = parseInt(r[4]) || 0;
      totalPax += pax;
      
      // ✅ رحلات بدون سائق
      var driver = (r[14] || "").toString().trim();
      var status = (r[20] || "").toString().toLowerCase();
      var isCompleted = status.indexOf('تم') >= 0 || status.indexOf('منفذ') >= 0;
      
      if (!driver && !isCompleted) {
        noDriverCount++;
      }
    }
    
    return {
      operations: Object.keys(opsSet).length,
      trips: tripsCount,
      pax: totalPax,
      noDriver: noDriverCount
    };
    
  } catch (e) {
    Logger.log('❌ getTodayQuickStats: ' + e.toString());
    return { operations: 0, trips: 0, pax: 0, noDriver: 0 };
  }
}

/**
 * 📊 إحصائيات يوم محدد — لدعم KPI Deltas
 * @param {string} dateStr — تاريخ (yyyy-MM-dd أو yyyy/MM/dd)
 * @returns {Object} { ok, stats, date }
 */
function sk_getDayStats(dateStr) {
  try {
    var target = String(dateStr || '').replace(/-/g, '/').trim();
    if (!target) return { ok: false, message: 'date required' };

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');
    var empty = { total: 0, pax: 0, buses: 0, amount: 0, unassigned: 0, done: 0, otd: 0 };
    if (!sheet || sheet.getLastRow() < 3) return { ok: true, stats: empty, date: target };

    var lastRow = sheet.getLastRow();
    var data = sheet.getRange(3, 1, lastRow - 2, 22).getValues();
    var s = { total: 0, pax: 0, buses: 0, amount: 0, unassigned: 0, done: 0, otd: 0 };

    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var rd = r[1];
      if (rd instanceof Date) {
        rd = Utilities.formatDate(rd, Session.getScriptTimeZone(), 'yyyy/MM/dd');
      } else {
        rd = String(rd || '').trim().replace(/-/g, '/');
      }
      if (rd !== target) continue;
      var op = String(r[2] || '').trim();
      if (!op) continue;
      s.total++;
      s.pax += Number(r[4]) || 0;
      s.buses += Number(r[5]) || 0;
      s.amount += Number(r[17]) || 0;
      var driver = String(r[14] || '').trim();
      if (!driver || driver === 'TBA') s.unassigned++;
      var st = String(r[20] || '').toLowerCase();
      if (st.indexOf('تم') >= 0 || st.indexOf('منفذ') >= 0 || st.indexOf('completed') >= 0) s.done++;
    }
    s.otd = s.total > 0 ? Math.round((s.done / s.total) * 100) : 0;
    return { ok: true, stats: s, date: target };
  } catch (e) {
    return { ok: false, message: String(e) };
  }
}
// ============================================================
// AI — جلب الاقتراحات الذكية للواجهة
// ============================================================
function getAISuggestionsWrapper(payload) {
  return getAISuggestions(payload);
}
// ============================================================
// 🔐 مصادقة PIN قبل فتح حقل التعديل (V6.1)
// ============================================================

var EDIT_PIN_PROP_KEY = 'EDIT_PIN_V6';
var EDIT_TOKEN_TTL = 1800; // 30 دقيقة

/**
 * ✅ إعداد PIN (يُشغّل مرة واحدة من المحرر)
 */
function setupEditPinV6_(pin) {
  pin = String(pin || '').trim();
  if (pin.length < 4) {
    return { status: 'error', message: 'PIN يجب أن يكون 4 خانات على الأقل' };
  }
  PropertiesService.getScriptProperties()
    .setProperty(EDIT_PIN_PROP_KEY, pin);
  return { status: 'ok', message: '✅ تم حفظ PIN بنجاح' };
}

/**
 * ✅ التحقق من PIN + إنشاء توكن جلسة
 */
function verifyEditPinV6(inputCode) {
  try {
    var code = String(inputCode || '').trim().toUpperCase();
    if (code.length < 4) {
      return { status: 'error', message: '❌ الرمز قصير جداً' };
    }
    
    var userEmail = (Session.getActiveUser().getEmail() || '').toLowerCase().trim();
    
    // ═══════════════════════════════════════════════════════════
    // 🎯 المحاولة 1: رمز لمرة واحدة (OAC)
    // ═══════════════════════════════════════════════════════════
    var cacheKey = OAC_PREFIX + code;
    var cached = CacheService.getScriptCache().get(cacheKey);
    
    if (cached) {
      try {
        var data = JSON.parse(cached);
        
        // ✅ تحقق: هل الرمز لهذا المستخدم؟
        if (data.email && data.email !== userEmail) {
          return { 
            status: 'error', 
            message: '❌ هذا الرمز مخصص لمستخدم آخر' 
          };
        }
        
        // ✅ نجح! — لكن لا نحذفه هنا (نحذفه بعد التعديل الناجح)
        // نُعيد نجاح + العلم أنه OAC
        return {
          status: 'ok',
          valid: true,
          type: 'oac',
          opNumber: data.opNumber,
          targetEmail: data.email,
          message: '✅ رمز صالح للتعديل'
        };
        
      } catch (e) {
        // تابع للطريقة الثانية
      }
    }
    
    // ═══════════════════════════════════════════════════════════
    // 🎯 المحاولة 2: الرمز الرئيسي (Master PIN)
    // ═══════════════════════════════════════════════════════════
    var masterPin = PropertiesService.getScriptProperties()
      .getProperty(EDIT_PIN_PROP_KEY);
    
    if (masterPin && code === String(masterPin).toUpperCase()) {
      try {
        logLoginHistory('EDIT_PIN_OK', '', 
          'دخول بالرمز الرئيسي', userEmail);
      } catch (e) {}
      
      return {
        status: 'ok',
        valid: true,
        type: 'master',
        message: '✅ تم التحقق'
      };
    }
    
    // ═══════════════════════════════════════════════════════════
    // ❌ فشل
    // ═══════════════════════════════════════════════════════════
    try {
      logLoginHistory('EDIT_PIN_FAIL', '', 
        'محاولة رمز خاطئ: ' + code.substring(0, 3) + '***', 
        userEmail);
    } catch (e) {}
    
    return { status: 'error', message: '❌ الرمز غير صحيح' };
    
  } catch (e) {
    return { status: 'error', message: 'خطأ: ' + e.toString() };
  }
}

/**
 * ✅ التحقق من صلاحية التوكن
 */
function checkEditSessionV6(token) {
  if (!token) return { status: 'ok', valid: false };
  try {
    var cache = CacheService.getUserCache();
    var valid = cache.get('edit_token_' + token) === 'valid';
    return { status: 'ok', valid: valid };
  } catch (e) {
    return { status: 'ok', valid: false };
  }
}

/**
 * ✅ إغلاق الجلسة يدوياً (Logout من التعديل)
 */
function clearEditSessionV6(token) {
  if (token) {
    try {
      CacheService.getUserCache().remove('edit_token_' + token);
    } catch (e) {}
  }
  return { status: 'ok' };
}

/**
 * ✅ دالة مساعدة: هل PIN مُعد؟
 */
function isEditPinConfiguredV6() {
  var pin = PropertiesService.getScriptProperties()
    .getProperty(EDIT_PIN_PROP_KEY);
  return { status: 'ok', configured: !!pin };
}
function setupEditPinV6_() {
  PropertiesService.getScriptProperties()
    .setProperty('EDIT_PIN_V6', '7788'); // ✏️ غيّر الرقم هنا
  Logger.log('✅ تم حفظ PIN بنجاح');
}
/**
 * ✅ مشغّل جاهز — يظهر في قائمة التنفيذ
 * ✏️ عدّل الرقم في السطر التالي ثم شغّل هذه الدالة
 */
function setupEditPinV6_Runner() {
  _requireOwner_();
  var NEW_PIN = '7788'; // ✏️ غيّر الرقم هنا
  
  var result = setupEditPinV6_(NEW_PIN);
  Logger.log('═══════════════════════════════');
  Logger.log(result.message);
  Logger.log('📌 الرقم المحفوظ: ' + NEW_PIN);
  Logger.log('═══════════════════════════════');
  return result;
}
/**
 * ✅ عرض PIN الحالي (للتأكد فقط — لا يُنصح بمشاركته)
 */
function showCurrentEditPin() {
  _requireOwner_();
  var pin = PropertiesService.getScriptProperties()
    .getProperty('EDIT_PIN_V6');
  
  if (pin) {
    Logger.log('✅ PIN مُعد حالياً: ' + pin);
    Logger.log('   الطول: ' + pin.length + ' خانات');
    Logger.log('   آخر تحديث: (غير معروف من هنا)');
  } else {
    Logger.log('⚠️ لم يتم إعداد PIN بعد');
    Logger.log('   استخدم: setupEditPinV6_Runner');
  }
  
  return { configured: !!pin, pin: pin };
}
// ============================================================
// 🔐 صلاحيات التعديل — مع دعم تمرير البريد من الواجهة
// ============================================================

var EDIT_BYPASS_ROLES = ['admin', 'supervisor'];
var EDIT_BLOCKED_STATUSES = ['blocked', 'inactive', 'موقوف', 'معطل'];

function checkEditPermissionV6(passedEmail) {
  try {
    // ✅ اقرأ البريد من الواجهة (إن وُجد) أو من الجلسة
    var email = String(passedEmail || '').toLowerCase().trim();
    
    if (!email) {
      email = (Session.getActiveUser().getEmail() || '').toLowerCase().trim();
    }
    
    if (!email) {
      return {
        status: 'ok',
        bypassPin: false,
        reason: 'no_email',
        message: 'لم يتم التعرف على المستخدم — أعد تسجيل الدخول'
      };
    }
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Users');
    
    if (!sheet) {
      return { status: 'ok', bypassPin: false, reason: 'no_users_sheet' };
    }
    
    var data = sheet.getDataRange().getValues();
    if (data.length < 2) {
      return { status: 'ok', bypassPin: false, reason: 'empty_users' };
    }
    
    var headers = data[0].map(function(h) { return String(h || '').trim(); });
    
    var colEmail  = headers.indexOf('Email');
    var colRole   = headers.indexOf('Role');
    var colActive = headers.indexOf('Active');
    var colName   = headers.indexOf('Name');
    
    if (colEmail < 0 || colRole < 0) {
      return { status: 'ok', bypassPin: false, reason: 'missing_columns' };
    }
    
    var foundRow = null;
    
    for (var i = 1; i < data.length; i++) {
      var rowEmail = String(data[i][colEmail] || '').trim().toLowerCase();
      if (rowEmail === email) {
        foundRow = data[i];
        break;
      }
    }
    
    if (!foundRow) {
      return {
        status: 'ok',
        bypassPin: false,
        reason: 'user_not_found',
        email: email,
        message: 'المستخدم غير مسجّل'
      };
    }
    
    var role   = String(foundRow[colRole] || '').trim().toLowerCase();
    var status = colActive >= 0 
      ? String(foundRow[colActive] || '').trim().toLowerCase() 
      : 'active';
    var name   = colName >= 0 ? String(foundRow[colName] || '').trim() : email;
    
    if (EDIT_BLOCKED_STATUSES.indexOf(status) >= 0) {
      return {
        status: 'ok',
        bypassPin: false,
        blocked: true,
        role: role,
        email: email,
        name: name,
        message: 'الحساب موقوف'
      };
    }
    
    var bypass = EDIT_BYPASS_ROLES.indexOf(role) >= 0;
    
    return {
      status: 'ok',
      email: email,
      name: name,
      role: role,
      userStatus: status,
      bypassPin: bypass,
      reason: bypass ? 'privileged_role' : 'needs_code',
      message: bypass ? 'مرحباً ' + name : 'مطلوب رمز'
    };
    
  } catch (e) {
    Logger.log('❌ checkEditPermissionV6: ' + e.toString());
    return { status: 'error', message: e.toString(), bypassPin: false };
  }
}
// ============================================================
// 🎫 نظام رموز التعديل لمرة واحدة (One-Time Access Codes)
// ============================================================

var OAC_PREFIX = 'edit_code_';
var OAC_TTL_SECONDS = 900; // 15 دقيقة
var OAC_REQUEST_SHEET = 'Edit_Access_Log';

/**
 * ✅ المستخدم يطلب رمزاً للتعديل
 */
function requestEditAccessV6(payload) {
  try {
    var email = (Session.getActiveUser().getEmail() || '').toLowerCase().trim();
    var opNumber = String(payload && payload.opNumber || '').trim();
    var reason = String(payload && payload.reason || '').trim();
    
    if (!email) return { status: 'error', message: 'لم يتم التعرف على المستخدم' };
    if (!opNumber) return { status: 'error', message: 'رقم التشغيل مفقود' };
    
    // ✅ سجّل الطلب
    var log = getOrCreateEditAccessLog_();
    log.appendRow([
      new Date(),
      email,
      opNumber,
      reason || 'لا يوجد سبب',
      'PENDING'
    ]);
    
    return {
      status: 'ok',
      message: '✅ تم إرسال طلبك — تواصل مع المسؤول للحصول على الرمز'
    };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

/**
 * ✅ المسؤول يُولّد رمزاً لمستخدم + تشغيل
 */
function generateEditAccessCodeV6(payload) {
  try {
    var adminEmail = (Session.getActiveUser().getEmail() || '').toLowerCase().trim();
    
    // ✅ تحقق أن المُولّد له صلاحية
    var perm = checkEditPermissionV6();
    if (!perm.bypassPin) {
      return { status: 'error', message: '⛔ غير مصرح — هذه الميزة للمسؤولين فقط' };
    }
    
    var targetEmail = String(payload && payload.targetEmail || '').toLowerCase().trim();
    var opNumber = String(payload && payload.opNumber || '').trim();
    var ttlMinutes = Number(payload && payload.ttlMinutes) || 15;
    
    if (!targetEmail) return { status: 'error', message: 'أدخل بريد المستخدم' };
    if (!opNumber) return { status: 'error', message: 'أدخل رقم التشغيل' };
    
    // ✅ ولّد رمزاً عشوائياً قوياً (6 خانات alphanumeric)
    var code = generateSecureCode_(6);
    
    // ✅ خزّنه في Cache مع TTL
    var cacheKey = OAC_PREFIX + code;
    var payloadData = JSON.stringify({
      email: targetEmail,
      opNumber: opNumber,
      generatedBy: adminEmail,
      generatedAt: new Date().toISOString()
    });
    
    CacheService.getScriptCache().put(cacheKey, payloadData, ttlMinutes * 60);
    
    // ✅ سجّل في الورقة
    var log = getOrCreateEditAccessLog_();
    log.appendRow([
      new Date(),
      targetEmail,
      opNumber,
      'GENERATED: ' + code + ' (صالحة ' + ttlMinutes + ' دقيقة)',
      'ACTIVE'
    ]);
    
    return {
      status: 'ok',
      code: code,
      targetEmail: targetEmail,
      opNumber: opNumber,
      ttlMinutes: ttlMinutes,
      expiresAt: new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString(),
      message: '✅ تم توليد الرمز — شاركه مع المستخدم'
    };
    
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

/**
 * ✅ عرض الرموز النشطة (للمسؤول)
 */
function listActiveEditCodesV6() {
  try {
    var perm = checkEditPermissionV6();
    if (!perm.bypassPin) {
      return { status: 'error', message: '⛔ غير مصرح' };
    }
    
    // CacheService لا يدعم listing مباشر — لذا نعتمد على السجل
    var log = getOrCreateEditAccessLog_();
    var data = log.getDataRange().getValues();
    if (data.length < 2) return { status: 'ok', codes: [] };
    
    var codes = [];
    for (var i = data.length - 1; i >= 1; i--) {
      var status = String(data[i][4] || '');
      if (status === 'ACTIVE' || status === 'PENDING') {
        codes.push({
          timestamp: data[i][0],
          email: data[i][1],
          opNumber: data[i][2],
          details: data[i][3],
          status: status
        });
      }
      if (codes.length >= 30) break;
    }
    
    return { status: 'ok', codes: codes };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

/**
 * ✅ توليد رمز عشوائي آمن (بدون أحرف مُلتبسة 0/O/1/I/L)
 */
function generateSecureCode_(length) {
  length = length || 6;
  var chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // بدون 0,1,I,L,O
  var code = '';
  var rand = Utilities.getUuid(); // source of entropy
  for (var i = 0; i < length; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * ✅ ورقة سجل الوصول للتعديل
 */
function getOrCreateEditAccessLog_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(OAC_REQUEST_SHEET);
  
  if (!sheet) {
    sheet = ss.insertSheet(OAC_REQUEST_SHEET);
    sheet.appendRow([
      'Timestamp', 'User_Email', 'Operation_Number', 'Details', 'Status'
    ]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, 5).setFontWeight('bold');
  }
  
  return sheet;
}

/**
 * ✅ استهلاك الرمز بعد الاستخدام الناجح
 */
function consumeEditCodeV6(code) {
  if (!code) return;
  try {
    CacheService.getScriptCache().remove(OAC_PREFIX + code);
    
    // ✅ حدّث السجل إلى CONSUMED
    var log = getOrCreateEditAccessLog_();
    var data = log.getDataRange().getValues();
    for (var i = data.length - 1; i >= 1; i--) {
      var details = String(data[i][3] || '');
      if (details.indexOf(code) >= 0 && String(data[i][4]) === 'ACTIVE') {
        log.getRange(i + 1, 5).setValue('CONSUMED');
        break;
      }
    }
  } catch (e) {
    Logger.log('⚠️ consumeEditCodeV6: ' + e.toString());
  }
}
function tgShowStatus() {
  var subs = tgGetSubscribers_({});
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var log = ss.getSheetByName('Telegram_Log');
  var logCount = log ? Math.max(0, log.getLastRow() - 1) : 0;
  
  var msg = '🤖 حالة Telegram\n\n';
  msg += '━━━━━━━━━━━━━━━━━━━━━\n';
  msg += '👥 المشتركون: ' + subs.length + '\n';
  msg += '📝 الرسائل المسجلة: ' + logCount + '\n';
  msg += '🔗 Webhook: ' + (ScriptApp.getService().getUrl() ? '✅ مُسجّل' : '❌ غير مُسجّل') + '\n';
  msg += '━━━━━━━━━━━━━━━━━━━━━\n\n';
  
  if (subs.length > 0) {
    msg += '📋 قائمة المشتركين:\n';
    subs.slice(0, 10).forEach(function(s, i) {
      msg += '   ' + (i+1) + '. ' + s.name + ' (' + s.role + ')\n';
    });
  }
  
  SpreadsheetApp.getUi().alert(msg);
}

function tgSendDailySummary() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
  if (!sh) return;
  
  var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var data = sh.getDataRange().getValues();
  var headers = data[0].map(function(h) { return String(h || '').trim(); });
  var cDate = headers.indexOf('Date');
  var cOp = headers.indexOf('Operation_Number');
  var cPax = headers.indexOf('Pax_Count');
  var cStatus = headers.indexOf('Execution_Status');
  
  var opsSet = {};
  var totalPax = 0;
  var trips = 0;
  var completed = 0;
  var inProgress = 0;
  var noDriver = 0;
  
  for (var i = 2; i < data.length; i++) {
    var d = data[i][cDate];
    var ds = d instanceof Date
      ? Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd')
      : String(d || '').replace(/\//g, '-');
    
    if (ds !== today) continue;
    
    var op = String(data[i][cOp] || '').trim();
    if (op) opsSet[op] = true;
    totalPax += Number(data[i][cPax]) || 0;
    trips++;
    
    var st = String(data[i][cStatus] || '');
    if (st.indexOf('مكتمل') >= 0) completed++;
    else if (st.indexOf('قيد') >= 0) inProgress++;
    if (!String(data[i][headers.indexOf('Main_Driver')] || '').trim()) noDriver++;
  }
  
  tgNotifyEvent('daily_summary', {
    ops: Object.keys(opsSet).length,
    trips: trips,
    pax: totalPax,
    completed: completed,
    inProgress: inProgress,
    noDriver: noDriver
  });
  
  SpreadsheetApp.getUi().alert('✅ تم إرسال الملخص اليومي');
}
/**
 * ═══════════════════════════════════════════════════════════════════
 * 🚀 فتح نافذة تعيين السائقين بالذكاء الاصطناعي (Driver AI v2.0)
 * ═══════════════════════════════════════════════════════════════════
 * - تفتح كنافذة Modal داخل Google Sheets
 * - تعمل بدون أي token (بافتراض وضع التطوير)
 * - حجم كبير (1400×900) لعرض الجدول والبطاقات بشكل مريح
 * ═══════════════════════════════════════════════════════════════════
 */
function showDriverMergeV2() {
  try {
    var template = HtmlService.createTemplateFromFile('driver_merge_v2');
    
    // ✅ تمرير متغيرات القالب (مطلوبة لتجنب أخطاء التقييم)
    template.authToken = Auth_issueSheetSession_();
    template.webAppUrl = ScriptApp.getService().getUrl();
    template.userRole = 'admin';
    
    var html = template.evaluate()
      .setTitle('🚀 تعيين السائقين بالذكاء الاصطناعي — SkyTouch')
      .setWidth(1200)
      .setHeight(800)
      .setSandboxMode(HtmlService.SandboxMode.IFRAME);
    
    // ✅ فتح كنافذة منبثقة داخل Google Sheets
    SpreadsheetApp.getUi().showModalDialog(html, '🚀 تعيين السائقين — Driver AI v2.0');
    
  } catch (err) {
    Logger.log('❌ [showDriverMergeV2] ' + err.toString());
    SpreadsheetApp.getUi().alert(
      '❌ خطأ في فتح النافذة:\n\n' + err.message + 
      '\n\nتأكد من وجود ملف باسم driver_merge_v2.html في المشروع.'
    );
  }
}
function registerUserV2(payload) {
  try {
    payload = payload || {};
    try { _requireAdminOrOwner_(payload.token); } catch (authErr) { return { status: 'error', message: authErr.message }; }
    var email = String(payload.email || '').trim().toLowerCase();
    var password = String(payload.password || '');
    var role = String(payload.role || 'agent').toLowerCase();
    var name = String(payload.name || '').trim();
    var nameEn = String(payload.name_en || name).trim();
    var phone = String(payload.phone || '').trim();
    var active = String(payload.active || 'TRUE').trim();
    
    if (!email || !password || !name) {
      return { status: 'error', message: 'البريد والاسم وكلمة المرور مطلوبة' };
    }
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Users');
    if (!sheet) return { status: 'error', message: 'ورقة Users غير موجودة' };
    
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var cm = {};
    for (var i = 0; i < headers.length; i++) if (headers[i]) cm[String(headers[i]).trim()] = i;
    
    // ✅ تحقق من عدم التكرار
    if (lastRow >= 2) {
      var existing = sheet.getRange(2, cm['Email'] + 1, lastRow - 1, 1).getValues();
      for (var e = 0; e < existing.length; e++) {
        if (String(existing[e][0] || '').trim().toLowerCase() === email) {
          return { status: 'error', message: 'البريد مستخدم بالفعل' };
        }
      }
    }
    
    // ✅ تشفير كلمة المرور بنفس طريقة Auth_authenticateUser
    // ⚠️ يجب أن نستخدم AUTH_SALT إن كان معرّفاً
    var pwdForHash = String(password);
    if (typeof AUTH_SALT !== 'undefined' && AUTH_SALT !== null) {
      pwdForHash = String(password) + String(AUTH_SALT);
      Logger.log('🔐 [registerUserV2] يستخدم AUTH_SALT');
    } else {
      Logger.log('⚠️ [registerUserV2] AUTH_SALT غير معرّف — سيستخدم SHA-256 خالص');
    }
    
    var hashHex = '';
    if (typeof Auth_sha256Hex === 'function') {
      hashHex = Auth_sha256Hex(pwdForHash);
    } else {
      var hashBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pwdForHash, Utilities.Charset.UTF_8);
      hashHex = hashBytes.map(function(b) { var v = (b < 0 ? b + 256 : b).toString(16); return v.length === 1 ? '0' + v : v; }).join('');
    }
    
    var newRow = new Array(lastCol).fill('');
    function setCol(colName, val) {
      if (cm[colName] !== undefined && val !== undefined && val !== '') newRow[cm[colName]] = val;
    }
    
    setCol('Email', email);
    setCol('Password', hashHex);
    setCol('Role', role);
    setCol('Active', active);
    setCol('Notes', 'أُنشئ عبر مركز الهوية');
    setCol('Name', name);
    setCol('Name_EN', nameEn);
    setCol('phone', phone);
    
    if (payload.agent_name) setCol('Agent_Name', String(payload.agent_name).trim());
    if (payload.agent_names) setCol('Agent_Names', String(payload.agent_names).trim());
    if (payload.company_name) setCol('Company_Name', String(payload.company_name).trim());
    if (payload.transport_company) setCol('Transport_Company', String(payload.transport_company).trim());
    if (payload.umrah_company) setCol('Umrah_Company', String(payload.umrah_company).trim());
    if (payload.mandoub_for) setCol('Mandoub_For', String(payload.mandoub_for).trim());
    
    sheet.appendRow(newRow);
    Logger.log('✅ [registerUserV2] ' + email + ' (' + role + ') — hash usado: ' + (typeof AUTH_SALT !== 'undefined' ? 'with salt' : 'no salt'));
    return { status: 'ok', message: '✅ تم إنشاء الهوية: ' + email, email: email, role: role };
    
  } catch(e) {
    Logger.log('❌ [registerUserV2] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
function getListsForUserForm() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Lists');
    if (!sheet) return { status: 'error', message: 'Lists غير موجودة', agents: [], transports: [], umrahs: [] };
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { status: 'ok', agents: [], transports: [], umrahs: [] };
    var lastCol = sheet.getLastColumn();
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    
    // ✅ مطابقة مرنة (تتجاهل المسافات والحالة والأحرف المضافة)
    function findColIdx(candidates) {
      for (var i = 0; i < headers.length; i++) {
        var h = String(headers[i] || '').toLowerCase().trim().replace(/\s+/g, ' ');
        for (var c = 0; c < candidates.length; c++) {
          if (h === candidates[c]) return i;
        }
      }
      return -1;
    }
    
    function getCol(candidates) {
      var idx = findColIdx(candidates);
      if (idx < 0) {
        Logger.log('⚠️ [getListsForUserForm] عمود غير موجود: ' + candidates.join(' | '));
        return [];
      }
      var vals = sheet.getRange(2, idx + 1, lastRow - 1, 1).getValues();
      var result = [];
      var seen = {};
      vals.forEach(function(r) {
        var v = String(r[0] || '').trim();
        if (v && !seen[v]) { seen[v] = true; result.push(v); }
      });
      result.sort();
      Logger.log('✅ [getListsForUserForm] ' + candidates[0] + ': ' + result.length + ' قيمة');
      return result;
    }
    
    var agents = getCol(['agents', 'agent', 'agent_name', 'agent_names', 'وكلاء', 'الوكلاء', 'اسم الوكيل']);
    var transports = getCol(['transport_companies', 'transport_company', 'transport', 'شركات النقل', 'شركة النقل']);
    var umrahs = getCol(['umrah_companies', 'umrah_company', 'umrah', 'شركات العمرة', 'شركة العمرة']);
    
    Logger.log('📋 [getListsForUserForm] أعمدة Lists: ' + headers.filter(function(h) { return h; }).join(' | '));
    
    return { status: 'ok', agents: agents, transports: transports, umrahs: umrahs };
  } catch(e) {
    Logger.log('❌ [getListsForUserForm] ' + e.message);
    return { status: 'error', message: e.message, agents: [], transports: [], umrahs: [] };
  }
}

// ✅ إضافة عمود Mandoub_For إذا لم يكن موجوداً
function ensureMandoubForColumn() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Users');
  if (!sheet) return;
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.indexOf('Mandoub_For') >= 0) return { ok: true, existed: true };
  var newColIdx = sheet.getLastColumn() + 1;
  sheet.getRange(1, newColIdx).setValue('Mandoub_For')
    .setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF').setHorizontalAlignment('center');
  sheet.setColumnWidth(newColIdx, 140);
  return { ok: true, existed: false };
}
function diagAgentLogin() {
  _requireOwner_();
  // ⚠️ استبدل هذين السطرين ببيانات الوكيل الفعلية
  var EMAIL = 'majedikafela@gmail.com';
  var PASSWORD = 'LJTYcH7Ux3kx';
  
  Logger.log('═══════════════════════════════════════');
  Logger.log('🔍 تشخيص دخول الوكيل');
  Logger.log('═══════════════════════════════════════');
  Logger.log('Email: ' + EMAIL);
  
  // 1. البحث عن المستخدم
  var user = _findUserByEmail_(EMAIL);
  if (!user) { Logger.log('❌ المستخدم غير موجود في ورقة Users!'); return; }
  Logger.log('✅ المستخدم موجود');
  
  var cm = user.colMap;
  Logger.log('');
  Logger.log('=== البيانات المخزّنة ===');
  Logger.log('Role: "' + String(user.data[cm['Role']] || '') + '"');
  Logger.log('Active: "' + String(user.data[cm['Active']] || '') + '"');
  Logger.log('Agent_Name: "' + (cm['Agent_Name'] !== undefined ? String(user.data[cm['Agent_Name']] || '') : 'العمود مفقود') + '"');
  Logger.log('Agent_Names: "' + (cm['Agent_Names'] !== undefined ? String(user.data[cm['Agent_Names']] || '') : 'العمود مفقود') + '"');
  Logger.log('Password_Salt: "' + (cm['Password_Salt'] !== undefined ? String(user.data[cm['Password_Salt']] || '') : '') + '"');
  
  var storedHash = String(user.data[cm['Password']] || '');
  Logger.log('');
  Logger.log('=== Hash المخزّن ===');
  Logger.log('Password (first 32): ' + storedHash.substring(0, 32));
  Logger.log('Length: ' + storedHash.length);
  
  // 2. AUTH_SALT
  var hasSalt = typeof AUTH_SALT !== 'undefined' && AUTH_SALT !== null;
  Logger.log('');
  Logger.log('=== AUTH_SALT ===');
  Logger.log('Available: ' + hasSalt);
  if (hasSalt) Logger.log('Value: "' + String(AUTH_SALT) + '"');
  
  // 3. مقارنة Hashes
  Logger.log('');
  Logger.log('=== مقارنة Hashes ===');
  
  var hashNoSalt = _sha256HexSimple_(String(PASSWORD));
  Logger.log('SHA256(password) [بدون salt]:');
  Logger.log('  ' + hashNoSalt.substring(0, 32) + '...');
  Logger.log('  تطابق: ' + (hashNoSalt === storedHash ? '✅ نعم' : '❌ لا'));
  
  if (hasSalt) {
    var hashWithSalt = _sha256HexSimple_(String(PASSWORD) + String(AUTH_SALT));
    Logger.log('SHA256(password + AUTH_SALT) [مع salt]:');
    Logger.log('  ' + hashWithSalt.substring(0, 32) + '...');
    Logger.log('  تطابق: ' + (hashWithSalt === storedHash ? '✅ نعم' : '❌ لا'));
  }
  
  // 4. اختبار المصادقة الفعلي
  Logger.log('');
  Logger.log('=== اختبار المصادقة ===');
  var authRes = Auth_authenticateUser(EMAIL, PASSWORD);
  Logger.log('Auth_authenticateUser: ' + JSON.stringify(authRes));
  
  var loginRes = agentAuth_login({ email: EMAIL, password: PASSWORD });
  Logger.log('agentAuth_login: ' + JSON.stringify(loginRes));
  
  Logger.log('═══════════════════════════════════════');
}
function runFixAgentPassword() {
  _requireOwner_();
  // ⚠️ استبدل القيم أدناه
  var email = 'majedikafela@gmail.com';
  var newPassword = 'LJTYcH7Ux3kx';
  
  Logger.log('🔧 [fixAgentPassword] Starting...');
  var result = fixAgentPassword(email, newPassword);
  Logger.log('📊 Result: ' + JSON.stringify(result));
}
function diagMainLogin() {
  _requireOwner_();
  var EMAIL = 'abojamilomra@gmail.com'; // ← غيّر للبريد الفعلي
  var PASSWORD = 'Yanpet12'; // ← غيّر
  
  Logger.log('═══════════════════════════════════════');
  Logger.log('📧 Email:', EMAIL);
  Logger.log('');
  
  Logger.log('=== AUTH_SALT ===');
  Logger.log('value:', String(AUTH_SALT));
  Logger.log('');
  
  Logger.log('=== Auth_findUserByEmail ===');
  var user = Auth_findUserByEmail(EMAIL);
  if (!user) { Logger.log('❌ المستخدم غير موجود'); return; }
  Logger.log('rowIndex:', user.rowIndex);
  Logger.log('status:', user.status, '| typeof:', typeof user.status);
  Logger.log('role:', user.role);
  Logger.log('hash (first 32):', String(user.hash || '').substring(0, 32));
  Logger.log('');
  
  Logger.log('=== Hash المخزّن في الشيت ===');
  var agentUser = _findUserByEmail_(EMAIL);
  if (agentUser) {
    var cm = agentUser.colMap;
    var rawHash = String(agentUser.data[cm['Password']] || '');
    var rawActive = agentUser.data[cm['Active']];
    Logger.log('Password column (by name):', rawHash.substring(0, 32) + '...');
    Logger.log('Active column value:', rawActive, '| typeof:', typeof rawActive);
    Logger.log('');
    
    Logger.log('=== مقارنة Hashes ===');
    var computed = Auth_sha256Hex(String(PASSWORD) + String(AUTH_SALT));
    Logger.log('computed:', computed.substring(0, 32) + '...');
    Logger.log('stored:  ', rawHash.substring(0, 32) + '...');
    Logger.log('match:', (computed === rawHash ? '✅ نعم' : '❌ لا'));
  }
  Logger.log('');
  
  Logger.log('=== Auth_authenticateUser ===');
  try {
    var res = Auth_authenticateUser(EMAIL, PASSWORD);
    Logger.log('Result:', JSON.stringify(res));
  } catch(e) {
    Logger.log('❌ Exception:', e.message);
  }
  Logger.log('═══════════════════════════════════════');
}
/**
 * 🚀 فتح مركز القيادة
 */
function showCommandCenter() {
  try {
    var template = HtmlService.createTemplateFromFile('command_center');
    template.externalToken = '';
    template.activeUserEmail = Session.getActiveUser().getEmail() || '';
    template.webAppUrl = ScriptApp.getService().getUrl();

    var html = template.evaluate()
      .setTitle('SkyTouch — Command Center')
      .setWidth(1400).setHeight(900)
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

    SpreadsheetApp.getUi().showModalDialog(html, '🚀 مركز القيادة — SkyTouch');
  } catch (e) {
    _safeAlert_('❌ خطأ: ' + e.message);
  }
}

/** دالة alert آمنة (تعمل من المحرر ومن الـ Modal) */
function _safeAlert_(msg) {
  try { SpreadsheetApp.getUi().alert(msg); }
  catch (e) { Logger.log(msg); }
}

/**
 * 📝 إضافة ملاحظة داخلية للرحلة (تُسجّل في Audit_Log)
 * تدعم Movement_Key للدقة عند تكرار op+date
 */
function addInternalNote(opNumber, note, movementKey) {
  try {
    opNumber = String(opNumber || '').trim();
    note = String(note || '').trim();
    movementKey = String(movementKey || '').trim();

    if (!opNumber || !note) {
      return { status: 'error', message: 'بيانات ناقصة' };
    }

    var userEmail = (Session.getActiveUser().getEmail() || '').toLowerCase().trim();

    logAudit('NOTE', opNumber, 'Internal_Note', '', '[INTERNAL] ' + note, userEmail, movementKey);

    return { status: 'ok', message: '✅ تم حفظ الملاحظة', timestamp: new Date().toISOString() };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

/**
 * جلب Timeline لرحلة معينة — مع صلاحيات و fallback مضمون
 */
function getTripTimeline(opNumber, tripDate, movementKey) {
  try {
    opNumber = String(opNumber || '').trim();
    if (!opNumber) return { status: 'ok', events: [] };

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var events = [];
    var now = new Date();

    // ─── 1) تحديد صلاحية المستخدم ───
    var userEmail = (Session.getActiveUser().getEmail() || '').toLowerCase().trim();
    var userRole = 'viewer';
    var userName = 'مستخدم';
    try {
      var usersSheet = ss.getSheetByName('Users');
      if (usersSheet && usersSheet.getLastRow() >= 2) {
        var uData = usersSheet.getDataRange().getValues();
        var uHdr = uData[0].map(function(h) { return String(h || '').trim(); });
        var eIdx = uHdr.indexOf('Email');
        var rIdx = uHdr.indexOf('Role');
        var nIdx = uHdr.indexOf('Name');
        if (eIdx >= 0) {
          for (var u = 1; u < uData.length; u++) {
            if (String(uData[u][eIdx] || '').toLowerCase().trim() === userEmail) {
              userRole = rIdx >= 0 ? String(uData[u][rIdx] || '').toLowerCase() : 'viewer';
              userName = nIdx >= 0 ? String(uData[u][nIdx] || '') : userEmail;
              break;
            }
          }
        }
      }
    } catch (e) {}

    var canSeeAll = ['admin', 'super_admin', 'supervisor'].indexOf(userRole) >= 0;
    var canSeeOwn = ['admin', 'super_admin', 'supervisor', 'editor', 'coordinator'].indexOf(userRole) >= 0;

    // ─── 2) Audit_Log ───
    var audit = ss.getSheetByName('Audit_Log');
    if (audit && audit.getLastRow() >= 2) {
      var aData = audit.getDataRange().getValues();
      var aHdr = aData[0].map(function(h) { return String(h || '').trim(); });
      var aM = {};
      aHdr.forEach(function(h, i) { if (h) aM[h] = i; });

      var targetMk = String(movementKey || '').trim();
      var hasMkCol = aM['Movement_Key'] !== undefined;

      for (var i = 1; i < aData.length; i++) {
        var r = aData[i];
        var rowOp = String(r[aM['Operation_Number']] || '').trim();
        if (rowOp !== opNumber) continue;
        
        // ✅ فلترة Movement_Key (إن وُجد عمود والصف يحمل MK)
        if (targetMk && hasMkCol) {
          var rowMk = String(r[aM['Movement_Key']] || '').trim();
          if (rowMk && rowMk !== targetMk) continue;
        }

        var rowUserEmail = String(r[aM['User_Email']] || '').toLowerCase().trim();
        // editor/coordinator يرى تعديلاته فقط
        if (!canSeeAll && canSeeOwn) {
          if (rowUserEmail && rowUserEmail !== userEmail) continue;
        }

        var ts = r[aM['Timestamp']];
        var tsMs = ts instanceof Date ? ts.getTime() : (new Date(ts).getTime() || 0);
        var _rowMk = hasMkCol ? String(r[aM['Movement_Key']] || '').trim() : '';

        events.push({
          timestamp: new Date(tsMs || now.getTime()).toISOString(),
          type: 'audit',
          action: String(r[aM['Action']] || ''),
          field: String(r[aM['Field']] || ''),
          fieldKey: String(r[aM['Field']] || ''),
          oldValue: String(r[aM['Old_Value']] || ''),
          newValue: String(r[aM['New_Value']] || ''),
          user: String(r[aM['User_Name']] || r[aM['User_Email']] || ''),
          userEmail: rowUserEmail,
          movementKey: _rowMk,
          isHistorical: hasMkCol && !_rowMk
        });
      }
    }

    // ─── 3) Login_History ───
    var login = ss.getSheetByName('Login_History');
    if (login && login.getLastRow() >= 2) {
      var lData = login.getDataRange().getValues();
      var lHdr = lData[0].map(function(h) { return String(h || '').trim(); });
      var lM = {};
      lHdr.forEach(function(h, i) { if (h) lM[h] = i; });

      var lTargetMk = String(movementKey || '').trim();
      var lHasMkCol = lM['Movement_Key'] !== undefined;

      for (var j = 1; j < lData.length; j++) {
        var lr = lData[j];
        var lOp = String(lr[lM['Operation_Number']] || '').trim();
        if (lOp !== opNumber) continue;

        if (lTargetMk && lHasMkCol) {
          var _filterMk = String(lr[lM['Movement_Key']] || '').trim();
          if (_filterMk && _filterMk !== lTargetMk) continue;
        }

        var lUserEmail = String(lr[lM['User_Email']] || '').toLowerCase().trim();
        if (!canSeeAll && canSeeOwn) {
          if (lUserEmail && lUserEmail !== userEmail) continue;
        }

        var lts = lr[lM['Timestamp']];
        var ltsMs = lts instanceof Date ? lts.getTime() : (new Date(lts).getTime() || 0);
        var _lRowMk = lHasMkCol ? String(lr[lM['Movement_Key']] || '').trim() : '';

        events.push({
          timestamp: new Date(ltsMs || now.getTime()).toISOString(),
          type: 'login',
          action: String(lr[lM['Action']] || ''),
          field: '',
          oldValue: '',
          newValue: String(lr[lM['Details']] || ''),
          user: String(lr[lM['User_Name']] || lr[lM['User_Email']] || ''),
          userEmail: lUserEmail,
          movementKey: _lRowMk,
          isHistorical: lHasMkCol && !_lRowMk
        });
      }
    }

    // ─── 4) Fallback — إذا لم يوجد سجل، أضف "الرحلة أُنشئت" ───
    if (events.length === 0 && canSeeOwn) {
      try {
        var main = ss.getSheetByName('Main_Operations');
        if (main && main.getLastRow() >= 3) {
          var mData = main.getDataRange().getValues();
          for (var k = 2; k < mData.length; k++) {
            var rowOp = String(mData[k][2] || '').trim();
            if (rowOp !== opNumber) continue;

            var rowDate = mData[k][1];
            var dateMs = rowDate instanceof Date ? rowDate.getTime() : (new Date(rowDate).getTime() || now.getTime());

            events.push({
              timestamp: new Date(dateMs).toISOString(),
              type: 'fallback',
              action: 'INSERT',
              field: '',
              oldValue: '',
              newValue: String(mData[k][20] || 'قيد الانتظار'),
              user: 'النظام'
            });
            break;
          }
        }
      } catch (e) {}
    }

    // ─── 5) ترتيب + حد أقصى ───
    events.sort(function(a, b) { return new Date(b.timestamp) - new Date(a.timestamp); });
    events = events.slice(0, 60);

    return { status: 'ok', events: events, userRole: userRole, canSeeAll: canSeeAll };
  } catch (e) {
    Logger.log('❌ getTripTimeline: ' + e.toString());
    return { status: 'error', message: e.toString(), events: [] };
  }
}

/**
 * 🧠 Smart Insights v2 — ذكي، متعلم، متعدد اللغات
 * @param {string} dateStr - yyyy-MM-dd (اختياري — افتراضي: اليوم)
 * @param {string} lang - AR/EN/BN/UR
 */
function sk_getSmartInsights(dateStr, lang) {
  lang = String(lang || 'AR').toUpperCase();
  if (['AR','EN','BN','UR'].indexOf(lang) < 0) lang = 'AR';

  try {
    var targetDate = String(dateStr || '').replace(/-/g, '/').trim();
    if (!targetDate) targetDate = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy/MM/dd');

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName('Main_Operations');
    if (!sh || sh.getLastRow() < 3) return _skInsightEmpty(lang, 'no_data');

    var rows = sh.getRange(3, 1, sh.getLastRow() - 2, 22).getValues();
    var todayData = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var rd = r[1];
      if (rd instanceof Date) rd = Utilities.formatDate(rd, Session.getScriptTimeZone(), 'yyyy/MM/dd');
      else rd = String(rd || '').trim().replace(/-/g, '/');
      if (rd !== targetDate) continue;
      if (!String(r[2] || '').trim()) continue;
      todayData.push({
        op: String(r[2] || '').trim(), pax: Number(r[4]) || 0,
        from: String(r[8] || ''), to: String(r[9] || ''),
        driver: String(r[14] || '').split('\n')[0], plate: String(r[15] || ''),
        status: String(r[20] || ''), amount: Number(r[17]) || 0,
        agent: String(r[11] || ''), umrah: String(r[12] || ''),
        transport: String(r[13] || ''), arrival: String(r[10] || ''), date: rd
      });
    }

    if (!todayData.length) return _skInsightEmpty(lang, 'no_trips', targetDate);

    // ═══ التعلم: نتعلم من اليوم (مرة واحدة فقط) ═══
    var memory = _skLoadMemory_();
    var memoryCountBefore = Object.keys(memory.days || {}).length;
    memory = _skLearnFromDay_(memory, todayData, targetDate);
    var memoryCountAfter = Object.keys(memory.days || {}).length;
    if (memoryCountAfter > memoryCountBefore) {
      _skSaveMemory_(memory);
      Logger.log('🧠 [Learn] تعلمنا من ' + targetDate + ' (' + memoryCountAfter + ' أيام في الذاكرة)');
    }

    // ═══ الرؤى المحلية ═══
    var local = _skBuildSmartLocal_(todayData, targetDate, lang);

    // ═══ رؤى من الذاكرة (trends, drivers, agents) ═══
    var memoryInsights = _skMemoryInsights_(memory, todayData, targetDate, lang);

    // ═══ Gemini (اختياري) ═══
    var geminiInsights = [];
    try {
      var g = _skTryGeminiInsights_(todayData, targetDate, lang);
      if (g && g.ok && g.insights) geminiInsights = g.insights;
    } catch (e) { Logger.log('⚠️ Gemini skipped'); }

    // ═══ دمج: Gemini (2) + ذاكرة (2) + محلي (1) ═══
    var merged = [];
    geminiInsights.slice(0, 2).forEach(function(x) { merged.push(x); });
    memoryInsights.slice(0, 2).forEach(function(x) { merged.push(x); });
    local.insights.slice(0, 1).forEach(function(x) { merged.push(x); });

    // إزالة التكرار
    var seen = {};
    var final = [];
    merged.forEach(function(x) {
      var key = (x.icon || '') + '|' + String(x.text || '').substring(0, 30);
      if (seen[key]) return;
      seen[key] = true;
      final.push(x);
    });

    return {
      ok: true,
      insights: final.slice(0, 5),
      summary: local.summary,
      model: geminiInsights.length ? 'gemini' : 'local',
      fallback: !geminiInsights.length,
      date: targetDate,
      count: todayData.length,
      lang: lang,
      memoryDays: memory.overall.totalDays,
      avgRevenue: memory.overall.avgRevenue
    };
  } catch (e) {
    Logger.log('❌ sk_getSmartInsights: ' + e.toString());
    return _skInsightEmpty(lang, 'exception');
  }
}

/**
 * 📊 معلومة للتشخيص — كم تعلم النظام؟
 */
function sk_getMemoryStats() {
  var m = _skLoadMemory_();
  return {
    ok: true,
    days: Object.keys(m.days || {}).length,
    overall: m.overall || {},
    drivers: Object.keys(m.driverStats || {}).length,
    agents: Object.keys(m.agentStats || {}).length,
    lastDays: Object.keys(m.days || {}).sort().slice(-7)
  };
}

function _skInsightEmpty(lang, reason, date) {
  var T = {
    AR: { no_data: 'لا بيانات', no_trips: 'لا رحلات في هذا التاريخ', exception: 'تعذر التحليل' },
    EN: { no_data: 'No data', no_trips: 'No trips on this date', exception: 'Analysis failed' },
    BN: { no_data: 'ডেটা নেই', no_trips: 'এই তারিখে কোন ট্রিপ নেই', exception: 'বিশ্লেষণ ব্যর্থ' },
    UR: { no_data: 'ڈیٹا نہیں', no_trips: 'اس تاریخ میں کوئی سفر نہیں', exception: 'تجزیہ ناکام' }
  };
  var t = (T[lang] || T.AR)[reason] || T.AR.no_data;
  return {
    ok: true,
    insights: [{ icon: reason === 'no_trips' ? '📅' : '🎯', text: t + (date ? ' (' + date + ')' : '') }],
    summary: t,
    fallback: true,
    fallbackReason: reason,
    date: date || '',
    count: 0,
    lang: lang
  };
}

function _skBuildSmartLocal_(trips, date, lang) {
  var L = lang || 'AR';
  var T = {
    AR: {
      late: '{n} رحلة متأخرة', noDriver: '{n} بدون سائق', topDriver: 'أفضل سائق: {name} ({n} رحلة)',
      revenue: 'الإيرادات: {amt} ر.س', completion: 'نسبة الإنجاز: {pct}%',
      noDriverCritical: '⚠️ رحلة {op} بدون سائق ({pax} راكب)',
      lateCritical: '🚨 رحلة {op} متأخرة', allGood: '✅ كل الرحلات جاهزة',
      agentTop: 'أكثر وكيل: {name} ({n} رحلة)', paxTotal: 'إجمالي الركاب: {n}',
      trendUp: 'الإيرادات ▲ {pct}% عن الأسبوع الماضي', trendDown: 'الإيرادات ▼ {pct}% عن الأسبوع الماضي'
    },
    EN: {
      late: '{n} late trips', noDriver: '{n} without driver', topDriver: 'Top driver: {name} ({n} trips)',
      revenue: 'Revenue: {amt} SAR', completion: 'Completion: {pct}%',
      noDriverCritical: '⚠️ Trip {op} has no driver ({pax} pax)',
      lateCritical: '🚨 Trip {op} is late', allGood: '✅ All trips ready',
      agentTop: 'Top agent: {name} ({n} trips)', paxTotal: 'Total pax: {n}',
      trendUp: 'Revenue ▲ {pct}% vs last week', trendDown: 'Revenue ▼ {pct}% vs last week'
    },
    BN: {
      late: '{n} বিলম্বিত', noDriver: '{n} চালকহীন', topDriver: 'সেরা চালক: {name} ({n})',
      revenue: 'রাজস্ব: {amt} SAR', completion: 'সম্পূর্ণতা: {pct}%',
      noDriverCritical: '⚠️ {op} চালকহীন ({pax} যাত্রী)',
      lateCritical: '🚨 {op} বিলম্বিত', allGood: '✅ সব প্রস্তুত',
      agentTop: 'শীর্ষ এজেন্ট: {name} ({n})', paxTotal: 'মোট যাত্রী: {n}',
      trendUp: 'রাজস্ব ▲ {pct}%', trendDown: 'রাজস্ব ▼ {pct}%'
    },
    UR: {
      late: '{n} تاخیر', noDriver: '{n} بغیر ڈرائیور', topDriver: 'بہترین: {name} ({n})',
      revenue: 'آمدنی: {amt} SAR', completion: 'تکمیل: {pct}%',
      noDriverCritical: '⚠️ {op} بغیر ڈرائیور ({pax})',
      lateCritical: '🚨 {op} تاخیر', allGood: '✅ سب تیار',
      agentTop: 'ٹاپ ایجنٹ: {name} ({n})', paxTotal: 'کل مسافر: {n}',
      trendUp: 'آمدنی ▲ {pct}%', trendDown: 'آمدنی ▼ {pct}%'
    }
  };
  var tx = T[L] || T.AR;
  var insights = [];
  var now = new Date();
  var noDriver = [], late = [], drivers = {}, agents = {}, totalRevenue = 0, totalPax = 0, done = 0;

  trips.forEach(function(t) {
    totalRevenue += t.amount; totalPax += t.pax;
    var st = String(t.status).toLowerCase();
    var isDone = st.indexOf('تم') >= 0 || st.indexOf('منفذ') >= 0 || st.indexOf('completed') >= 0;
    if (isDone) done++;
    if (!t.driver || t.driver === 'TBA') noDriver.push(t);
    else drivers[t.driver] = (drivers[t.driver] || 0) + 1;
    if (t.agent) agents[t.agent] = (agents[t.agent] || 0) + 1;
    if (!isDone && t.arrival && t.date === date) {
      var parts = t.date.split('/');
      if (parts.length === 3) {
        var tm = t.arrival.match(/(\d{1,2}):(\d{2})/);
        if (tm) {
          var dt = new Date(parseInt(parts[0]), parseInt(parts[1])-1, parseInt(parts[2]), parseInt(tm[1]), parseInt(tm[2]));
          if (dt < now) late.push(t);
        }
      }
    }
  });

  // الرؤى الأساسية
  if (noDriver.length) {
    var worst = noDriver.sort(function(a,b){ return b.pax - a.pax; })[0];
    insights.push({ icon: '⚠️', text: tx.noDriverCritical.replace('{op}', worst.op).replace('{pax}', worst.pax) });
  }
  if (late.length) insights.push({ icon: '🚨', text: tx.lateCritical.replace('{op}', late[0].op) });
  if (done > 0 && trips.length > 0) insights.push({ icon: '✅', text: tx.completion.replace('{pct}', Math.round(done/trips.length*100)) });
  if (totalRevenue > 0) insights.push({ icon: '💰', text: tx.revenue.replace('{amt}', totalRevenue.toLocaleString('en-US')) });
  var topD = Object.keys(drivers).sort(function(a,b){ return drivers[b]-drivers[a]; })[0];
  if (topD && drivers[topD] >= 2) insights.push({ icon: '🏆', text: tx.topDriver.replace('{name}', topD).replace('{n}', drivers[topD]) });
  var topA = Object.keys(agents).sort(function(a,b){ return agents[b]-agents[a]; })[0];
  if (topA) insights.push({ icon: '🤝', text: tx.agentTop.replace('{name}', topA).replace('{n}', agents[topA]) });
  if (totalPax > 0) insights.push({ icon: '👥', text: tx.paxTotal.replace('{n}', totalPax) });
  if (!insights.length) insights.push({ icon: '✅', text: tx.allGood });

  return { ok: true, insights: insights.slice(0, 5), summary: trips.length + ' ' + (L==='AR'?'رحلة':L==='EN'?'trips':L==='BN'?'ট্রিপ':'سفر'), fallback: true, date: date, count: trips.length, lang: L };
}

function _skTryGeminiInsights_(trips, date, lang) {
  if (trips.length === 0) return null;
  var sample = trips.slice(0, 20);
  var prompt = 'Analyze these Umrah operations trips for ' + date + '. Return JSON only.\n' +
    'Trips: ' + JSON.stringify(sample.map(function(t){
      return { op: t.op, pax: t.pax, driver: t.driver || 'NONE', status: t.status, time: t.arrival, amount: t.amount };
    })) + '\n' +
    'Return {"insights":[{"icon":"⚠️","text":"..."}],"summary":"..."} in ' + lang + ' language. ' +
    'Max 5 insights, each < 90 chars. Focus on: no driver, late, revenue, top driver, completion.';
  var res = callGemini_(prompt, { temperature: 0.3, maxOutputTokens: 2048, expectJSON: true });
  if (!res || !res.ok) return null;
  var parsed = extractJSONFromText_(res.text);
  if (!parsed || !parsed.insights) return null;
  return { ok: true, insights: parsed.insights.slice(0, 5), summary: parsed.summary || '', model: res.model };
}
// ═══════════════════════════════════════════════════════════════════
// 🧠 نظام التعلم الذاتي — يخزن أنماطاً يومية ويحسّن التحليل تدريجياً
// ═══════════════════════════════════════════════════════════════════

var SK_MEMORY_KEY = 'SK_INSIGHTS_MEMORY_V1';
var SK_MEMORY_MAX_DAYS = 30;

function _skLoadMemory_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty(SK_MEMORY_KEY);
    if (raw) {
      var m = JSON.parse(raw);
      if (m && typeof m === 'object') return m;
    }
  } catch (e) {}
  return { days: {}, driverStats: {}, agentStats: {}, transportStats: {}, overall: { totalDays: 0, totalTrips: 0, avgRevenue: 0, avgPax: 0 } };
}

function _skSaveMemory_(memory) {
  try {
    // حدّ أقصى 30 يوم
    var keys = Object.keys(memory.days || {});
    if (keys.length > SK_MEMORY_MAX_DAYS) {
      keys.sort();
      var toRemove = keys.slice(0, keys.length - SK_MEMORY_MAX_DAYS);
      toRemove.forEach(function(k) { delete memory.days[k]; });
    }
    PropertiesService.getScriptProperties().setProperty(SK_MEMORY_KEY, JSON.stringify(memory));
  } catch (e) { Logger.log('⚠️ _skSaveMemory_: ' + e.message); }
}

/**
 * يُستدعى من sk_getSmartInsights بعد جمع البيانات — يتعلم من اليوم
 */
function _skLearnFromDay_(memory, trips, date) {
  if (!trips || !trips.length) return memory;
  if (memory.days[date]) return memory; // تعلمنا هذا اليوم مسبقاً

  var now = new Date();
  var dayRecord = {
    date: date,
    totalTrips: trips.length,
    totalRevenue: 0,
    totalPax: 0,
    completed: 0,
    late: 0,
    noDriver: 0,
    learnedAt: now.toISOString()
  };

  trips.forEach(function(t) {
    dayRecord.totalRevenue += t.amount;
    dayRecord.totalPax += t.pax;
    var st = String(t.status || '').toLowerCase();
    var isDone = st.indexOf('تم') >= 0 || st.indexOf('منفذ') >= 0 || st.indexOf('completed') >= 0;
    if (isDone) dayRecord.completed++;
    if (!t.driver || t.driver === 'TBA') dayRecord.noDriver++;

    // تأخر
    if (!isDone && t.arrival && t.date) {
      var parts = t.date.split('/');
      if (parts.length === 3) {
        var tm = t.arrival.match(/(\d{1,2}):(\d{2})/);
        if (tm) {
          var dt = new Date(parseInt(parts[0]), parseInt(parts[1])-1, parseInt(parts[2]), parseInt(tm[1]), parseInt(tm[2]));
          if (dt < now) dayRecord.late++;
        }
      }
    }

    // إحصاء السائق
    if (t.driver && t.driver !== 'TBA') {
      if (!memory.driverStats[t.driver]) memory.driverStats[t.driver] = { trips: 0, late: 0, completed: 0, lastSeen: '' };
      var ds = memory.driverStats[t.driver];
      ds.trips++;
      if (isDone) ds.completed++;
      if (!isDone && t.arrival) {
        var p2 = t.date.split('/');
        if (p2.length === 3) {
          var tm2 = t.arrival.match(/(\d{1,2}):(\d{2})/);
          if (tm2) {
            var dt2 = new Date(parseInt(p2[0]), parseInt(p2[1])-1, parseInt(p2[2]), parseInt(tm2[1]), parseInt(tm2[2]));
            if (dt2 < now) ds.late++;
          }
        }
      }
      ds.lastSeen = date;
    }

    // إحصاء الوكيل
    if (t.agent) {
      if (!memory.agentStats[t.agent]) memory.agentStats[t.agent] = { trips: 0, pax: 0, revenue: 0, lastSeen: '' };
      var as = memory.agentStats[t.agent];
      as.trips++;
      as.pax += t.pax;
      as.revenue += t.amount;
      as.lastSeen = date;
    }

    // إحصاء شركة النقل
    if (t.transport) {
      if (!memory.transportStats[t.transport]) memory.transportStats[t.transport] = { trips: 0, late: 0, lastSeen: '' };
      var ts = memory.transportStats[t.transport];
      ts.trips++;
      if (!isDone && t.arrival) {
        var p3 = t.date.split('/');
        if (p3.length === 3) {
          var tm3 = t.arrival.match(/(\d{1,2}):(\d{2})/);
          if (tm3) {
            var dt3 = new Date(parseInt(p3[0]), parseInt(p3[1])-1, parseInt(p3[2]), parseInt(tm3[1]), parseInt(tm3[2]));
            if (dt3 < now) ts.late++;
          }
        }
      }
      ts.lastSeen = date;
    }
  });

  memory.days[date] = dayRecord;

  // تحديث الإجمالي
  var ov = memory.overall || { totalDays: 0, totalTrips: 0, avgRevenue: 0, avgPax: 0 };
  ov.totalDays = Object.keys(memory.days).length;
  ov.totalTrips = Object.keys(memory.days).reduce(function(s, k) { return s + (memory.days[k].totalTrips || 0); }, 0);
  var sumRev = Object.keys(memory.days).reduce(function(s, k) { return s + (memory.days[k].totalRevenue || 0); }, 0);
  var sumPax = Object.keys(memory.days).reduce(function(s, k) { return s + (memory.days[k].totalPax || 0); }, 0);
  ov.avgRevenue = ov.totalDays > 0 ? Math.round(sumRev / ov.totalDays) : 0;
  ov.avgPax = ov.totalDays > 0 ? Math.round(sumPax / ov.totalDays) : 0;
  memory.overall = ov;

  return memory;
}

/**
 * يبني رؤى إضافية من الذاكرة (trends, drivers, agents)
 */
function _skMemoryInsights_(memory, todayData, date, lang) {
  var insights = [];
  if (!memory || !memory.overall || memory.overall.totalDays < 2) return insights;

  var L = (lang || 'AR').toUpperCase();
  var T = {
    AR: {
      revenueUp: '💰 الإيرادات ▲ {pct}% فوق متوسط {days} أيام',
      revenueDown: '📉 الإيرادات ▼ {pct}% تحت متوسط {days} أيام',
      driverRisky: '⚠️ السائق {name}: تأخر {n} مرات من {total}',
      driverStar: '🏆 {name} الأكثر اعتماداً ({n} رحلة)',
      agentTop: '🤝 {name} وكيلك الأهم ({n} رحلة هذا الأسبوع)',
      noDriverTrend: '🚨 بدون سائق ▲ عن المعتاد ({n} اليوم)'
    },
    EN: {
      revenueUp: '💰 Revenue ▲ {pct}% above {days}-day average',
      revenueDown: '📉 Revenue ▼ {pct}% below {days}-day average',
      driverRisky: '⚠️ Driver {name}: late {n}/{total}',
      driverStar: '🏆 {name} most relied on ({n} trips)',
      agentTop: '🤝 {name} top agent ({n} trips this week)',
      noDriverTrend: '🚨 No-driver ▲ above usual ({n} today)'
    },
    BN: {
      revenueUp: '💰 রাজস্ব ▲ {pct}%', revenueDown: '📉 রাজস্ব ▼ {pct}%',
      driverRisky: '⚠️ {name}: {n}/{total} বিলম্ব',
      driverStar: '🏆 {name} ({n})', agentTop: '🤝 {name} ({n})',
      noDriverTrend: '🚨 চালকহীন ▲ ({n})'
    },
    UR: {
      revenueUp: '💰 آمدنی ▲ {pct}%', revenueDown: '📉 آمدنی ▼ {pct}%',
      driverRisky: '⚠️ {name}: {n}/{total} تاخیر',
      driverStar: '🏆 {name} ({n})', agentTop: '🤝 {name} ({n})',
      noDriverTrend: '🚨 بغیر ڈرائیور ▲ ({n})'
    }
  };
  var tx = T[L] || T.AR;

  // 1. اتجاه الإيرادات (اليوم vs المتوسط)
  var todayRevenue = todayData.reduce(function(s, t) { return s + t.amount; }, 0);
  if (memory.overall.avgRevenue > 0 && todayRevenue > 0) {
    var pctDiff = Math.round((todayRevenue - memory.overall.avgRevenue) / memory.overall.avgRevenue * 100);
    if (Math.abs(pctDiff) >= 10) {
      var tmpl = pctDiff > 0 ? tx.revenueUp : tx.revenueDown;
      insights.push({
        icon: pctDiff > 0 ? '💰' : '📉',
        text: tmpl.replace('{pct}', Math.abs(pctDiff)).replace('{days}', memory.overall.totalDays)
      });
    }
  }

  // 2. سائق خطر (late rate > 30% و trips >= 3)
  var riskyDrivers = [];
  Object.keys(memory.driverStats || {}).forEach(function(name) {
    var ds = memory.driverStats[name];
    if (ds.trips >= 3 && ds.late > 0) {
      var rate = ds.late / ds.trips;
      if (rate >= 0.30) riskyDrivers.push({ name: name, rate: rate, late: ds.late, total: ds.trips });
    }
  });
  riskyDrivers.sort(function(a, b) { return b.rate - a.rate; });
  if (riskyDrivers.length) {
    var r = riskyDrivers[0];
    insights.push({ icon: '⚠️', text: tx.driverRisky.replace('{name}', r.name).replace('{n}', r.late).replace('{total}', r.total) });
  }

  // 3. سائق مميز (trips أعلى + late rate 0)
  var starDrivers = Object.keys(memory.driverStats || {}).map(function(name) {
    var ds = memory.driverStats[name];
    return { name: name, trips: ds.trips, late: ds.late };
  }).filter(function(d) { return d.trips >= 5 && d.late === 0; }).sort(function(a, b) { return b.trips - a.trips; });
  if (starDrivers.length && starDrivers[0].trips >= 5) {
    insights.push({ icon: '🏆', text: tx.driverStar.replace('{name}', starDrivers[0].name).replace('{n}', starDrivers[0].trips) });
  }

  // 4. وكيل مهم (نسبة عالية)
  var topAgents = Object.keys(memory.agentStats || {}).map(function(name) {
    return { name: name, trips: memory.agentStats[name].trips };
  }).sort(function(a, b) { return b.trips - a.trips; });
  if (topAgents.length && topAgents[0].trips >= 10) {
    insights.push({ icon: '🤝', text: tx.agentTop.replace('{name}', topAgents[0].name).replace('{n}', topAgents[0].trips) });
  }

  return insights.slice(0, 2);
}
/**
 * 🌐 v3: ترجمة دفعة من النصوص إلى اللغة الهدف
 * - تحقق مسبق من النص (طول، عربية، صحة)
 * - ذاكرة ترجمة دائمة في PropertiesService
 * - كاش سريع في CacheService (6 ساعات)
 * - تسجيل تفصيلي للتشخيص
 */
function translateTextsBatch(texts, targetLang) {
  var t0 = Date.now();
  try {
    if (!texts || !texts.length) {
      return { status: 'ok', map: {}, newCount: 0, totalRequested: 0, memorySize: 0, elapsedMs: 0 };
    }
    targetLang = (targetLang || 'en').toLowerCase();
    if (targetLang === 'ar') {
      var same = {};
      texts.forEach(function(t) { same[t] = t; });
      return { status: 'ok', map: same, newCount: 0, totalRequested: texts.length, memorySize: 0, elapsedMs: Date.now() - t0 };
    }

    var langCodeMap = { 'en': 'en', 'bn': 'bn', 'ur': 'ur' };
    var targetCode = langCodeMap[targetLang] || 'en';

    // ═══ CacheService: كاش سريع (6 ساعات) ═══
    var cache = CacheService.getScriptCache();
    var cacheKey = 'SK_TRANS_CACHE_' + targetCode;
    var cachedJson = cache.get(cacheKey);
    var fastCache = cachedJson ? JSON.parse(cachedJson) : {};

    // ═══ PropertiesService: ذاكرة دائمة ═══
    var props = PropertiesService.getScriptProperties();
    var memKey = 'SK_TRANS_MEMORY_V3_' + targetCode;
    var memory = {};
    try {
      var stored = props.getProperty(memKey);
      if (stored) memory = JSON.parse(stored);
    } catch (e) { memory = {}; }

    var resultMap = {};
    var newTranslations = 0;
    var memoryChanged = false;
    var cacheChanged = false;
    var skipped = 0;
    var failed = [];

    for (var i = 0; i < texts.length; i++) {
      var original = String(texts[i] || '').trim();
      if (!original || original.length < 2) { skipped++; continue; }
      // تجاهل النصوص الطويلة جداً (قد تفشل الترجمة الآلية)
      if (original.length > 500) { skipped++; continue; }
      // تجاهل النصوص غير العربية (لا حاجة لترجمتها)
      if (!/[\u0600-\u06FF]/.test(original)) { resultMap[original] = original; skipped++; continue; }

      // 1. من الكاش السريع
      if (fastCache[original]) {
        resultMap[original] = fastCache[original];
        continue;
      }
      // 2. من الذاكرة الدائمة
      if (memory[original]) {
        resultMap[original] = memory[original];
        fastCache[original] = memory[original];
        cacheChanged = true;
        continue;
      }

      // 3. ترجمة آلية
      try {
        var translated = LanguageApp.translate(original, 'ar', targetCode);
        if (translated && translated !== original && translated.trim().length > 0) {
          memory[original] = translated;
          fastCache[original] = translated;
          resultMap[original] = translated;
          newTranslations++;
          memoryChanged = true;
          cacheChanged = true;
        } else {
          // فشلت الترجمة (عادةً: النص غير عربي أصلاً أو لا يحتوي كلمات)
          resultMap[original] = original;
          failed.push(original.substring(0, 30));
        }
      } catch (e) {
        resultMap[original] = original;
        failed.push(original.substring(0, 30) + ' :: ' + e.toString().substring(0, 50));
      }
    }

    // حفظ الذاكرة الدائمة
    if (memoryChanged) {
      try {
        var keys = Object.keys(memory);
        if (keys.length > 800) {
          // احتفظ بأحدث 500
          var toKeep = keys.slice(-500);
          var newMem = {};
          toKeep.forEach(function(k) { newMem[k] = memory[k]; });
          memory = newMem;
        }
        props.setProperty(memKey, JSON.stringify(memory));
      } catch (e) {
        Logger.log('⚠️ Memory save failed: ' + e.toString());
      }
    }

    // حفظ الكاش السريع
    if (cacheChanged) {
      try {
        // CacheService له حد 100KB لكل قيمة — نقسم إذا لزم
        var json = JSON.stringify(fastCache);
        if (json.length < 95000) {
          cache.put(cacheKey, json, 21600); // 6 ساعات
        }
      } catch (e) {
        Logger.log('⚠️ Cache save failed: ' + e.toString());
      }
    }

    if (failed.length > 0) {
      Logger.log('⚠️ Translation failures (first 5): ' + failed.slice(0, 5).join(' | '));
    }

    return {
      status: 'ok',
      map: resultMap,
      newCount: newTranslations,
      totalRequested: texts.length,
      skipped: skipped,
      failedCount: failed.length,
      memorySize: Object.keys(memory).length,
      elapsedMs: Date.now() - t0
    };

  } catch (e) {
    Logger.log('❌ translateTextsBatch v3 error: ' + e.toString());
    return { status: 'error', message: e.toString(), elapsedMs: Date.now() - t0 };
  }
}

/** تصفير كل ذاكرة الترجمة (للتشخيص) */
function resetTranslationMemoryV3() {
  _requireOwner_();
  var props = PropertiesService.getScriptProperties();
  ['en', 'bn', 'ur'].forEach(function(lang) {
    props.deleteProperty('SK_TRANS_MEMORY_V3_' + lang);
  });
  var cache = CacheService.getScriptCache();
  ['en', 'bn', 'ur'].forEach(function(lang) {
    cache.remove('SK_TRANS_CACHE_' + lang);
  });
  Logger.log('✅ Translation memory V3 reset');
}

/** تشخيص حالة ذاكرة الترجمة */
function skDiagTranslationMemory() {
  var props = PropertiesService.getScriptProperties();
  ['en', 'bn', 'ur'].forEach(function(lang) {
    var stored = props.getProperty('SK_TRANS_MEMORY_V3_' + lang);
    var count = 0;
    if (stored) { try { count = Object.keys(JSON.parse(stored)).length; } catch (e) {} }
    Logger.log('📊 [' + lang.toUpperCase() + '] Memory entries: ' + count);
  });
}
 // 🎯 القوس الذي يغلق الدالة (مهم جداً)
// end of Code.gs
