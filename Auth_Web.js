/**
 * Auth_Web.gs
 * Authentication + Token wrappers for UmrahOps
 * SAFE: does NOT define doGet, so it won't override your existing pages.
 * Place in project as file: Auth_Web.gs
 */

const AUTH_USERS_SHEET = 'Users'; // sheet name containing allowed users
const AUTH_TOKEN_TTL = 21600; // seconds (6 hours)
const AUTH_SALT = 'Qwer4321';

function Auth_sha256Hex(text) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return digest.map(b => (b < 0 ? b + 256 : b).toString(16).padStart(2,'0')).join('');
}

/**
 * Auth_createAdminUser(email, password)
 * Run once from the Script Editor (Run) to create the first admin user.
 * After creation, comment out or delete/secure this function.
 */
function Auth_createAdminUser(email, password) {
  const ss = SpreadsheetApp.getActive();
  let sheet = ss.getSheetByName(AUTH_USERS_SHEET);
  if (!sheet) sheet = ss.insertSheet(AUTH_USERS_SHEET);
  const hash = Auth_sha256Hex(String(password) + AUTH_SALT);
  sheet.appendRow([String(email).toLowerCase().trim(), hash, 'admin', 'active', 'created_manual']);
  return { status: 'ok', message: 'admin user created' };
}

/**
 * Auth_findUserByEmail(email) -> user object or null
 */
function Auth_findUserByEmail(email) {
  try {
    const ss = SpreadsheetApp.getActive();
    const sheet = ss.getSheetByName(AUTH_USERS_SHEET);
    if (!sheet) return null;
    const data = sheet.getDataRange().getValues();
    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      if (!row[0]) continue;
      if (String(row[0]).toLowerCase().trim() === String(email).toLowerCase().trim()) {
        // ✅ تطبيع status مرة واحدة (يتعامل مع true/false/active/blocked/نص/boolean)
        var rawStatus = row[3];
        var normalizedStatus = 'active';
        if (rawStatus === false || rawStatus === 0) {
          normalizedStatus = 'blocked';
        } else if (rawStatus === true || rawStatus === 1 || rawStatus === null || rawStatus === undefined || rawStatus === '') {
          normalizedStatus = 'active';
        } else {
          var s = String(rawStatus).toLowerCase().trim();
          if (['false', '0', 'blocked', 'inactive', 'no', 'محظور', 'معطل'].indexOf(s) >= 0) {
            normalizedStatus = 'blocked';
          } else {
            normalizedStatus = 'active';
          }
        }
        
                // ✅ توحيد Active: Boolean/String → نص موحّد
        var rawStatus = row[3];
        var normalizedStatus = 'active';
        if (rawStatus === false || rawStatus === 0 || rawStatus === '0' || 
            String(rawStatus).toLowerCase().trim() === 'false' ||
            String(rawStatus).toLowerCase().trim() === 'blocked') {
          normalizedStatus = 'blocked';
        }
        
        return {
          rowIndex: i + 1,
          email: String(row[0]).toLowerCase().trim(),
          hash: row[1] || '',
          role: row[2] || 'user',
          status: normalizedStatus,
          notes: row[4] || ''
        };
      }
    }
    return null;
  } catch (e) {
    Logger.log('Auth_findUserByEmail error: ' + e.toString());
    return null;
  }
}

/**
 * Auth_authenticateUser(email, password)
 * Called from client (login.html) to authenticate and return a token.
 */
function Auth_authenticateUser(email, password) {
  email = String(email || '').toLowerCase().trim();
  if (!email || !password) return { status: 'error', message: 'بيانات غير كاملة' };

  const user = Auth_findUserByEmail(email);
  if (!user) return { status: 'error', message: 'المستخدم غير موجود' };
  
  // ✅ إصلاح: status قد يكون boolean أو string
  var _statusStr = String(user.status === null || user.status === undefined ? 'active' : user.status).toLowerCase().trim();
  if (_statusStr === 'blocked' || _statusStr === 'false' || _statusStr === '0' || _statusStr === 'no') {
    return { status: 'error', message: 'الحساب محظور' };
  }

  // ✅ محاولة 1: hash مع AUTH_SALT (الطريقة الحالية)
  const hashWithSalt = Auth_sha256Hex(String(password) + AUTH_SALT);
  let isValid = false;
  let method = '';
  
  if (hashWithSalt === user.hash) {
    isValid = true;
    method = 'with_salt';
  }
  
  // ✅ محاولة 2: hash بدون salt (للمستخدمين القدامى) — مع ترحيل تلقائي
  if (!isValid) {
    const hashNoSalt = Auth_sha256Hex(String(password));
    if (hashNoSalt === user.hash) {
      isValid = true;
      method = 'no_salt';
      // ✅ ترحيل تلقائي إلى salt الجديد
      try {
        var _ss = SpreadsheetApp.getActive();
        var _sheet = _ss.getSheetByName('Users');
        if (_sheet && user.rowIndex) {
          _sheet.getRange(user.rowIndex, 2).setValue(hashWithSalt);
          Logger.log('✅ [migration] تم ترحيل: ' + email + ' إلى salt');
        }
      } catch(e) { Logger.log('⚠️ [migration] ' + e.message); }
    }
  }

  if (!isValid) {
    return { status: 'error', message: 'كلمة المرور خاطئة', code: 'INVALID' };
  }
  
  // ✅ فحص الدور: منع أدوار البوابة من دخول المنصة
  var PLATFORM_ROLES = ['admin', 'supervisor', 'editor', 'mandoub', 'viewer', 'super', 'owner', 'super_admin'];
  var _roleLower = String(user.role || '').toLowerCase().trim();
  if (PLATFORM_ROLES.indexOf(_roleLower) < 0) {
    Logger.log('🚫 [Auth_authenticateUser] wrong_portal | role=' + _roleLower);
    return { 
      status: 'error', 
      message: 'هذا الحساب مخصص لبوابة الوكلاء. يرجى استخدام بوابة الوكلاء.',
      code: 'WRONG_PORTAL'
    };
  }
  
  Logger.log('✅ [Auth_authenticateUser] ' + email + ' | method=' + method + ' | role=' + _roleLower);

  // successful login: generate token and store in CacheService
  const token = Utilities.getUuid();
  const cache = CacheService.getScriptCache();
  const payload = JSON.stringify({ email: user.email, role: user.role });
  cache.put(token, payload, AUTH_TOKEN_TTL);

  return { status: 'ok', token: token, expires_in: AUTH_TOKEN_TTL, role: user.role, email: user.email };
}

/**
 * Auth_verifyToken(token) -> {status:'ok', email, role} or {status:'error'}
 * Use at the start of any protected server function.
 */
function Auth_verifyToken(token) {
  if (!token) return { status: 'error', message: 'Token missing' };
  const cache = CacheService.getScriptCache();
  const raw = cache.get(token);
  if (!raw) return { status: 'error', message: 'Token invalid or expired' };
  try {
    const obj = JSON.parse(raw);
    return { status: 'ok', email: obj.email, role: obj.role };
  } catch (e) {
    return { status: 'error', message: 'Invalid token payload' };
  }
}

/**
 * Auth_checkSession(token) - simple check callable from client on load
 */
function Auth_checkSession(token) {
  const v = Auth_verifyToken(token);
  if (v.status !== 'ok') return { status: 'error' };
  return { status: 'ok', email: v.email, role: v.role };
}

/**
 * Protected wrapper examples - do NOT duplicate heavy logic here.
 * Instead, call your existing server functions (the ones you already have in project).
 * These wrapper functions only verify the token then delegate to existing functions.
 */
/* 🛡️ دالة حماية getOperationsDefaultData المحدثة لاستقبال التواريخ */
function getOperationsDefaultData_protected(token, startDateString, endDateString) {
  const v = Auth_verifyToken(token);
  if (v.status !== 'ok') return { error: 'unauthorized' };
  
  if (typeof getOperationsDefaultData === 'function') {
    try {
      // تمرير المعاملات (قد تكون undefined إذا لم يتم تمريرها من الواجهة)
      const data = getOperationsDefaultData(startDateString, endDateString); 
      // نُعيدها مغلفة بكائن {data: []} للحفاظ على تنسيق الـ Success Handler في الواجهة
      return { data: data };
    } catch (e) {
      return { error: 'server error: ' + e.toString() };
    }
  } else {
    return { error: 'getOperationsDefaultData not found' };
  }
}
/* 🛡️ دالة الحماية الجديدة لـ loadMainOperationsData */
function loadMainOperationsData_protected(token, startDateString, endDateString) {
  const v = Auth_verifyToken(token);
  if (v.status !== 'ok') return { error: 'unauthorized' };
  if (typeof loadMainOperationsData === 'function') {
    try {
      return loadMainOperationsData(startDateString, endDateString);
    } catch (e) {
      return { error: 'server error: ' + e.toString() };
    }
  } else {
    return { error: 'loadMainOperationsData not found' };
  }
}
/* Example: getListsDataServer_protected(token)
   - Verifies token then calls your project function getListsDataServer()
*/
function getListsDataServer_protected(token) {
  const v = Auth_verifyToken(token);
  if (v.status !== 'ok') return { error: 'unauthorized' };
  // Delegate to your existing function (assumed present in project)
  if (typeof getListsDataServer === 'function') {
    try {
      return getListsDataServer();
    } catch (e) {
      return { error: 'server error: ' + e.toString() };
    }
  } else {
    return { error: 'getListsDataServer not found' };
  }
}

/* Example: saveEntryAndCycleLogic_protected(payload, token)
   - Verifies token then delegates to saveEntryAndCycleLogic(payload)
*/
function saveEntryAndCycleLogic_protected(payload, token) {
  const v = Auth_verifyToken(token);
  if (v.status !== 'ok') return { status: 'error', message: 'unauthorized' };
  if (typeof saveEntryAndCycleLogic === 'function') {
    try {
      return saveEntryAndCycleLogic(payload);
    } catch (e) {
      return { status: 'error', message: 'server error: ' + e.toString() };
    }
  } else {
    return { status: 'error', message: 'saveEntryAndCycleLogic not found' };
  }
}

/**
 * Auth_testConnection() - lightweight function for UI connectivity test
 */
function Auth_testConnection() {
  return { status: 'ok', now: (new Date()).toISOString() };
}
/**
 * دالة مؤقتة لإنشاء مستخدم المدير ببيانات حقيقية
 */
function runCreateAdmin() {
  // 💡 استبدل البيانات أدناه ببياناتك التي تريدها للدخول
  const email = "abojamilomra@gmail.com"; 
  const password = "Qwer4321"; 

  Auth_createAdminUser(email, password);
  console.log("✅ تم إنشاء حساب المدير بنجاح: " + email);
}
/**
 * 💾 تسجيل مستخدم جديد من الواجهة (مع تشفير الباسورد)
 */
function registerNewUser(data) {
  try {
    const email = String(data.email || "").toLowerCase().trim();
    const pass = String(data.pass || "");
    const role = String(data.role || "editor");

    if (!email || !pass) throw new Error("بيانات ناقصة.");

    // التشفير باستخدام الملح الثابت
    const hash = Auth_sha256Hex(pass + AUTH_SALT); 
    
    const ss = SpreadsheetApp.getActive();
    let sheet = ss.getSheetByName(AUTH_USERS_SHEET);
    
    // إضافة صف جديد: Email, Hash, Role, Active, Notes
    // ✅ التصحيح: استبدال "true" بـ "active" في سطر الإضافة
    sheet.appendRow([email, hash, role, "active", "تمت الإضافة عبر الإدارة"]);
    
    return { success: true, message: "تم تسجيل المستخدم بنجاح." };
  } catch (e) {
    throw new Error("فشل التسجيل: " + e.toString());
  }
}
/**
 * 🔑 طلب استعادة كلمة المرور — نسخة الصفحة الرئيسية (login.html)
 * تستخدم نفس جدول Password_Resets ودوال AgentAuth
 */
function Auth_requestPasswordReset(payload) {
  try {
    payload = payload || {};
    if (typeof agentAuth_requestPasswordReset !== 'function') {
      return { status: 'error', message: 'نظام الاستعادة غير جاهز — راجع المطور' };
    }
    return agentAuth_requestPasswordReset({
      email: payload.email,
      redirectPage: 'home'
    });
  } catch(e) {
    Logger.log('❌ [Auth_requestPasswordReset] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
function getLoginStats() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return { trips: 0, pilgrims: 0, date: '' };
    
    var lastRow = sheet.getLastRow();
    if (lastRow < 3) return { trips: 0, pilgrims: 0, date: '' };
    
    var lastCol = sheet.getLastColumn();
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var dateCol = headers.indexOf('Date');
    var paxCol = headers.indexOf('Pax_Count');
    if (dateCol < 0) return { trips: 0, pilgrims: 0, date: '' };
    
    var data = sheet.getRange(3, 1, lastRow - 2, lastCol).getValues();
    var tz = Session.getScriptTimeZone();
    var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    var trips = 0, pilgrims = 0;
    
    for (var i = 0; i < data.length; i++) {
      var d = data[i][dateCol];
      var ds = '';
      if (d instanceof Date) {
        ds = Utilities.formatDate(d, tz, 'yyyy-MM-dd');
      } else {
        var s = String(d || '').trim().replace(/\//g, '-');
        var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        ds = m ? (m[1] + '-' + ('0'+m[2]).slice(-2) + '-' + ('0'+m[3]).slice(-2)) : s;
      }
      if (ds !== today) continue;
      trips++;
      if (paxCol >= 0) pilgrims += parseInt(data[i][paxCol], 10) || 0;
    }
    
    // ✅ تخزين مؤقت 5 دقائق (تقليل الضغط على Sheets)
    try {
      CacheService.getScriptCache().put('login_stats_' + today, 
        JSON.stringify({ trips: trips, pilgrims: pilgrims, date: today }), 300);
    } catch(e) {}
    
    return { trips: trips, pilgrims: pilgrims, date: today };
  } catch(e) {
    Logger.log('❌ [getLoginStats] ' + e.message);
    return { trips: 0, pilgrims: 0, date: '', error: e.message };
  }
}
/**
 * 🔑 استهلاك Magic Link — نسخة الواجهة الرئيسية
 * تُنشئ توكن Auth جديد (متوافق مع Auth_verifyToken و doGet)
 */
function Auth_consumeMagicLink(payload) {
  try {
    payload = payload || {};
    var rawToken = String(payload.token || '').trim();
    if (!rawToken || rawToken.length < 20) return { status: 'error', code: 'INVALID' };
    
    var tokenHash = _sha256HexSimple_(rawToken);
    var cache = CacheService.getScriptCache();
    var raw = cache.get('magic_' + tokenHash);
    if (!raw) return { status: 'error', code: 'EXPIRED' };
    
    var data;
    try { data = JSON.parse(raw); } catch(e) { return { status: 'error', code: 'INVALID' }; }
    
    // ✅ استهلاك فوري (لمرة واحدة)
    cache.remove('magic_' + tokenHash);
    
    var user = Auth_findUserByEmail(data.email);
    if (!user) return { status: 'error', code: 'USER_NOT_FOUND' };
    if (user.status === 'blocked') return { status: 'error', code: 'BLOCKED' };
    
    // ✅ إنشاء توكن Auth جديد (بنفس طريقة Auth_authenticateUser)
    var authToken = Utilities.getUuid();
    var authPayload = JSON.stringify({ email: user.email, role: user.role });
    cache.put(authToken, authPayload, AUTH_TOKEN_TTL);
    
    _auditLog_(data.email, 'magic_link', 'consumed_auth', '');
    Logger.log('✅ [Auth_consumeMagicLink] ' + data.email + ' → new auth token');
    
    return {
      status: 'ok',
      token: authToken,
      role: user.role,
      email: user.email,
      userData: getUserDataByEmail(user.email)
    };
  } catch(e) {
    Logger.log('❌ [Auth_consumeMagicLink] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
function diagMainLoginFixed() {
  var EMAIL = 'abojamilomra@gmail.com';
  var PASSWORD = 'Qwer4321';
  
  Logger.log('📧 Email: ' + EMAIL);
  Logger.log('AUTH_SALT: "' + String(AUTH_SALT) + '"');
  
  var user = Auth_findUserByEmail(EMAIL);
  if (!user) { Logger.log('❌ not found'); return; }
  
  Logger.log('rowIndex: ' + user.rowIndex);
  Logger.log('status: ' + user.status + ' | typeof: ' + (typeof user.status));
  Logger.log('hash (stored): ' + String(user.hash || '').substring(0, 32) + '...');
  
  var hashWithSalt = Auth_sha256Hex(String(PASSWORD) + AUTH_SALT);
  var hashNoSalt = Auth_sha256Hex(String(PASSWORD));
  
  Logger.log('hash (with salt): ' + hashWithSalt.substring(0, 32) + '...');
  Logger.log('hash (no salt):   ' + hashNoSalt.substring(0, 32) + '...');
  Logger.log('match with salt: ' + (hashWithSalt === user.hash ? '✅' : '❌'));
  Logger.log('match no salt:   ' + (hashNoSalt === user.hash ? '✅' : '❌'));
}

// ═══════════════════════════════════════════════════════════════
//  إعدادات المستخدم (المواقيت) — تُحفظ في ورقة Users
// ═══════════════════════════════════════════════════════════════
function _sanitizePrayerPrefs_(p) {
  p = p || {};
  var o = {};
  var lat = Number(p.lat), lng = Number(p.lng);
  if (p.lat !== null && p.lng !== null && isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    o.lat = lat; o.lng = lng;
    o.city = String(p.city || '').substring(0, 60);
    o.cityEn = String(p.cityEn || '').substring(0, 60);
  }
  var m = Number(p.method);
  if (isFinite(m) && m > 0 && m < 100) o.method = Math.floor(m);
  o.school = Number(p.school) === 1 ? 1 : 0;
  o.sound = (p.sound === true || p.sound === 'true' || p.sound === 1);
  o.compact = (p.compact === true || p.compact === 'true' || p.compact === 1);
  return o;
}

function agentAuth_getPrefs(token) {
  try {
    var s = Auth_verifyToken(token);
    if (!s || s.status !== 'ok' || !s.email) return { success: false, code: 'NO_SESSION' };
    var u = _findUserByEmail_(s.email);
    if (!u) return { success: false, code: 'NO_USER' };
    var prayer = null, lang = '';
    var pc = u.colMap['Prayer_Settings'];
    if (pc !== undefined) {
      var raw = String(u.data[pc] || '').trim();
      if (raw) { try { prayer = _sanitizePrayerPrefs_(JSON.parse(raw)); } catch (e1) { prayer = null; } }
    }
    var lc = u.colMap['Language_Preference'];
    if (lc !== undefined) lang = String(u.data[lc] || '').trim().toLowerCase();
    return { success: true, prayer: prayer, lang: lang };
  } catch (e) {
    return { success: false, code: 'ERROR', error: String(e && e.message || e) };
  }
}

function agentAuth_savePrefs(token, prefs) {
  var lock = null;
  try {
    var s = Auth_verifyToken(token);
    if (!s || s.status !== 'ok' || !s.email) return { success: false, code: 'NO_SESSION' };
    prefs = prefs || {};
    lock = LockService.getScriptLock();
    lock.waitLock(8000);

    var u = _findUserByEmail_(s.email);
    if (!u) return { success: false, code: 'NO_USER' };

    if (prefs.prayer) {
      var info = _getUsersSheet_();
      var col = info.colMap['Prayer_Settings'];
      if (col === undefined) {                       // إنشاء العمود تلقائياً
        col = info.lastCol;
        info.sheet.getRange(1, col + 1).setValue('Prayer_Settings');
      }
      info.sheet.getRange(u.rowIndex, col + 1).setValue(JSON.stringify(_sanitizePrayerPrefs_(prefs.prayer)));
    }
    if (prefs.lang) {
      var lg = String(prefs.lang).toLowerCase().substring(0, 2);
      if (['ar', 'en', 'bn', 'ur'].indexOf(lg) >= 0) _updateUserField_(u.rowIndex, 'Language_Preference', lg);
    }
    return { success: true };
  } catch (e) {
    return { success: false, code: 'ERROR', error: String(e && e.message || e) };
  } finally {
    try { if (lock) lock.releaseLock(); } catch (e2) {}
  }
}