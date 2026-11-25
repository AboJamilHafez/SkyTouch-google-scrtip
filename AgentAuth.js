/**
 * ═══════════════════════════════════════════════════════════════════
 * AgentAuth.gs — مصادقة وإدارة جلسات الوكلاء (SkyTouch 2026)
 * ═══════════════════════════════════════════════════════════════════
 * آمن: تشفير SHA-256 + جلسات موقعة + قفل بعد المحاولات الفاشلة
 */

var AGENT_AUTH_CONFIG = {
  SESSION_TTL_SECONDS: 21600,        // 6 ساعات (يُجدَّد تلقائياً)
  MAX_LOGIN_ATTEMPTS: 5,             // 5 محاولات
  LOCKOUT_MINUTES: 15,               // قفل 15 دقيقة
  PASSWORD_MIN_LENGTH: 8,
  HASH_ITERATIONS: 1000              // تحسين أمان بسيط
};

// ═══════════════════════════════════════════════════════════════════
// 🔐 أدوات التشفير
// ═══════════════════════════════════════════════════════════════════

function _generateSalt_() {
  return Utilities.getUuid();
}

function _sha256Hex_(input) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input, Utilities.Charset.UTF_8);
  return raw.map(function(b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function _hashPassword_(password, salt) {
  var hash = _sha256Hex_(String(password) + '|' + String(salt));
  for (var i = 0; i < AGENT_AUTH_CONFIG.HASH_ITERATIONS; i++) {
    hash = _sha256Hex_(hash + '|' + salt);
  }
  return hash;
}

function _constantTimeEqual_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ═══════════════════════════════════════════════════════════════════
// 👥 قراءة ورقة Users
// ═══════════════════════════════════════════════════════════════════

function _getUsersSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Users');
  if (!sheet) return null;
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colMap = {};
  for (var i = 0; i < headers.length; i++) {
    if (headers[i]) colMap[String(headers[i]).trim()] = i;
  }
  return { sheet: sheet, colMap: colMap, lastCol: lastCol };
}

function _findUserByEmail_(email) {
  var info = _getUsersSheet_();
  if (!info) return null;
  var lastRow = info.sheet.getLastRow();
  if (lastRow < 2) return null;
  var data = info.sheet.getRange(2, 1, lastRow - 1, info.lastCol).getValues();
  var emailCol = info.colMap['Email'];
  if (emailCol === undefined) return null;
  var normalized = String(email || '').trim().toLowerCase();
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][emailCol] || '').trim().toLowerCase() === normalized) {
      return { rowIndex: i + 2, data: data[i], colMap: info.colMap, sheet: info.sheet };
    }
  }
  return null;
}

function _updateUserField_(rowIndex, colName, value) {
  var info = _getUsersSheet_();
  if (!info) return false;
  var col = info.colMap[colName];
  if (col === undefined) { Logger.log('⚠️ عمود مفقود: ' + colName); return false; }
  info.sheet.getRange(rowIndex, col + 1).setValue(value);
  return true;
}
// ═══════════════════════════════════════════════════════════════════
// 👁️ User Activity Log — تسجيل كل نشاط المستخدم (للمدير فقط)
// ═══════════════════════════════════════════════════════════════════
function _ensureActivitySheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('User_Activity_Log');
  if (sheet) return sheet;
  sheet = ss.insertSheet('User_Activity_Log');
  var headers = ['Timestamp', 'User_Email', 'User_Name', 'User_Role', 'Action',
                 'Module', 'Details', 'IP_Hint', 'Session_Id', 'Device_Info'];
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length)
    .setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF')
    .setHorizontalAlignment('center');
  sheet.setFrozenRows(1);
  sheet.setColumnWidth(1, 160);
  sheet.setColumnWidth(2, 200);
  sheet.setColumnWidth(3, 180);
  sheet.setColumnWidth(4, 100);
  sheet.setColumnWidth(5, 130);
  sheet.setColumnWidth(6, 130);
  sheet.setColumnWidth(7, 380);
  sheet.setColumnWidth(8, 100);
  sheet.setColumnWidth(9, 200);
  sheet.setColumnWidth(10, 200);
  return sheet;
}

function logActivity_(email, action, module, details, extra) {
  try {
    var sheet = _ensureActivitySheet_();
    if (!sheet) return;
    var name = '', role = '';
    try {
      var u = _findUserByEmail_(email);
      if (u && u.colMap) {
        name = u.colMap['Name'] !== undefined ? String(u.data[u.colMap['Name']] || '').trim() : '';
        role = u.colMap['Role'] !== undefined ? String(u.data[u.colMap['Role']] || '').trim() : '';
      }
    } catch(e) {}
    var deviceInfo = '';
    try {
      var sess = _validateSession_(extra && extra.sessionToken);
      if (sess && sess.userId) { deviceInfo = String(sess.language || '') + ' · ' + (sess.agentName || ''); }
    } catch(e) {}

    // ✅ بيانات الرحلة إن وُجدت
    extra = extra || {};
    var opNumber = String(extra.operationNumber || '').substring(0, 40);
    var tripDate = String(extra.tripDate || '').substring(0, 20);
    var movementType = String(extra.movementType || '').substring(0, 40);
    var route = String(extra.route || '').substring(0, 120);

    // إذا لم تصل البيانات من الواجهة، نحاول استخراجها من details
    if (!opNumber && details) {
      var m = String(details).match(/[A-Z]\d{2,5}/);
      if (m) opNumber = m[0];
    }

    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    var cm = {};
    headers.forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });

    var row = new Array(headers.length).fill('');
    row[cm['Timestamp'] || 0] = new Date();
    row[cm['User_Email'] || 1] = String(email || '');
    row[cm['User_Name'] || 2] = name || email;
    row[cm['User_Role'] || 3] = role;
    row[cm['Action'] || 4] = String(action || '');
    row[cm['Module'] || 5] = String(module || '');
    row[cm['Details'] || 6] = String(details || '').substring(0, 500);
    row[cm['IP_Hint'] || 7] = '';
    row[cm['Session_Id'] || 8] = String((extra && extra.sessionToken) || '').substring(0, 32);
    row[cm['Device_Info'] || 9] = deviceInfo;
    if (cm['Operation_Number'] !== undefined) row[cm['Operation_Number']] = opNumber;
    if (cm['Trip_Date'] !== undefined) row[cm['Trip_Date']] = tripDate;
    if (cm['Movement_Type'] !== undefined) row[cm['Movement_Type']] = movementType;
    if (cm['Route'] !== undefined) row[cm['Route']] = route;

    sheet.appendRow(row);
    if (sheet.getLastRow() > 50000) sheet.deleteRows(2, 1000);
  } catch(e) {
    Logger.log('⚠️ [logActivity_] ' + e.message);
  }
}
// ═══════════════════════════════════════════════════════════════════
// 🛡️ Rate Limiting + Audit Log
// ═══════════════════════════════════════════════════════════════════

function _ensureAuditLogSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Audit_Log');
  if (sheet) return sheet;
  sheet = ss.insertSheet('Audit_Log');
  var headers = ['Timestamp', 'User_Email', 'User_Name', 'Action',
                 'Operation_Number', 'Field', 'Old_Value', 'New_Value',
                 'IP_Address', 'Session_ID'];
  sheet.appendRow(headers);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF');
  return sheet;
}

function _auditLog_(email, action, result, reason) {
  try {
    var sheet = _ensureAuditLogSheet_();
    // ✅ يتوافق مع الأعمدة الفعلية: Timestamp | User_Email | User_Name | Action | Operation_Number | Field | Old_Value | New_Value | IP_Address | Session_ID
    sheet.appendRow([
      new Date(),                          // Timestamp
      String(email || '').substring(0, 200), // User_Email
      '',                                  // User_Name (يُملأ اختيارياً)
      String(action || ''),                // Action
      '',                                  // Operation_Number
      String(result || ''),                // Field (نستخدمه لتخزين النتيجة)
      '',                                  // Old_Value
      String(reason || '').substring(0, 500), // New_Value (نستخدمه لتخزين السبب)
      '',                                  // IP_Address
      ''                                   // Session_ID
    ]);
    if (sheet.getLastRow() > 10000) sheet.deleteRows(2, 500);
  } catch(e) { Logger.log('⚠️ [_auditLog_] ' + e.message); }
}

function _getLoginAttempts_(email) {
  try {
    var cache = CacheService.getScriptCache();
    var key = 'login_attempts_' + _sha256Hex_(String(email).toLowerCase()).substring(0, 16);
    var raw = cache.get(key);
    return raw ? JSON.parse(raw) : { count: 0, lockedUntil: 0 };
  } catch(e) { return { count: 0, lockedUntil: 0 }; }
}

function _setLoginAttempts_(email, data) {
  try {
    var cache = CacheService.getScriptCache();
    var key = 'login_attempts_' + _sha256Hex_(String(email).toLowerCase()).substring(0, 16);
    cache.put(key, JSON.stringify(data), 60 * 60); // ساعة
  } catch(e) {}
}

// ═══════════════════════════════════════════════════════════════════
// 🎫 إدارة الجلسات (Cache + Properties كنسخة احتياطية)
// ═══════════════════════════════════════════════════════════════════

function _createSession_(user) {
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '').substring(0, 16);
  var sessionData = {
    userId: user.userId,
    email: user.email,
    role: user.role,
    agentName: user.agentName || '',
    agentNames: user.agentNames || (user.agentName ? [user.agentName] : []),
    isSuperUser: user.isSuperUser === true,
    name: user.name || '',
    nameEn: user.nameEn || '',
    companyName: user.companyName || '',
    language: user.language || 'ar',
    createdAt: Date.now()
  };
  var payload = JSON.stringify(sessionData);
  
  try {
    CacheService.getScriptCache().put('sess_' + token, payload, AGENT_AUTH_CONFIG.SESSION_TTL_SECONDS);
  } catch(e) { Logger.log('⚠️ cache session: ' + e.message); }
  
  try {
    PropertiesService.getScriptProperties().setProperty('SESSION_' + token, payload);
  } catch(e) { Logger.log('⚠️ props session: ' + e.message); }
  
  return { token: token, data: sessionData };
}

function _validateSession_(token) {
  if (!token || String(token).length < 20) return null;
  var payload = null;
  
  try {
    payload = CacheService.getScriptCache().get('sess_' + token);
  } catch(e) {}
  
  if (!payload) {
    try {
      payload = PropertiesService.getScriptProperties().getProperty('SESSION_' + token);
    } catch(e) {}
  }
  
  if (!payload) return null;
  
  try {
    var data = JSON.parse(payload);
    // ✅ تجديد TTL (Sliding Window)
    try {
      CacheService.getScriptCache().put('sess_' + token, payload, AGENT_AUTH_CONFIG.SESSION_TTL_SECONDS);
    } catch(e) {}
    return data;
  } catch(e) { return null; }
}

function _destroySession_(token) {
  try { CacheService.getScriptCache().remove('sess_' + token); } catch(e) {}
  try { PropertiesService.getScriptProperties().deleteProperty('SESSION_' + token); } catch(e) {}
}

// ═══════════════════════════════════════════════════════════════════
// 🌐 الدوال العامة (تُستدعى من الواجهة)
// ═══════════════════════════════════════════════════════════════════

function agentAuth_login(payload) {
  try {
    payload = payload || {};
    var email = String(payload.email || '').trim().toLowerCase();
    var password = String(payload.password || '');
    
    if (!email || !password) {
      return { status: 'error', message: 'البريد وكلمة المرور مطلوبان', code: 'MISSING' };
    }
    
    var attempts = _getLoginAttempts_(email);
    if (attempts.lockedUntil && attempts.lockedUntil > Date.now()) {
      var rem = Math.ceil((attempts.lockedUntil - Date.now()) / 60000);
      _auditLog_(email, 'login', 'blocked', 'rate_limit_' + rem + 'min');
      return { status: 'error', message: 'الحساب مقفل مؤقتاً', code: 'LOCKED' };
    }
    
    var user = _findUserByEmail_(email);
    if (!user) {
      _auditLog_(email, 'login', 'failed', 'user_not_found');
      _bumpLoginAttempts_(email, attempts);
      return { status: 'error', message: 'بيانات الدخول غير صحيحة', code: 'INVALID' };
    }
    
    var cm = user.colMap;
    
    if (cm['Active'] !== undefined) {
      var activeVal = String(user.data[cm['Active']] || '').trim().toLowerCase();
      if (activeVal && ['true','yes','1','active'].indexOf(activeVal) < 0) {
        _auditLog_(email, 'login', 'failed', 'inactive');
        return { status: 'error', message: 'الحساب غير مفعّل', code: 'INACTIVE' };
      }
    }
    
    var roleVal = cm['Role'] !== undefined ? String(user.data[cm['Role']] || '').trim().toLowerCase() : '';
    var storedPwd = String(user.data[cm['Password']] || '');
    var storedSalt = cm['Password_Salt'] !== undefined ? String(user.data[cm['Password_Salt']] || '') : '';
    var isValid = false;
    var method = '';
    
    // ═══ الطريقة 0 (الأساسية): SHA256(password + AUTH_SALT) ═══
    if (!isValid && typeof AUTH_SALT !== 'undefined' && AUTH_SALT !== null && storedPwd && storedPwd.length === 64) {
      var hashWithSalt = _sha256HexSimple_(String(password) + String(AUTH_SALT));
      if (_constantTimeEqual_(hashWithSalt, storedPwd)) {
        isValid = true;
        method = 'sha256_with_salt';
      }
    }
    
    // ═══ الطريقة 1: SHA256(password) بدون salt ═══
    if (!isValid && storedPwd && storedPwd.length === 64) {
      if (_constantTimeEqual_(_sha256HexSimple_(password), storedPwd)) {
        isValid = true;
        method = 'sha256_no_salt';
      }
    }
    
    // ═══ الطريقة 2: SHA256(password + salt مخزّن) — للنظام الجديد ═══
    if (!isValid && storedSalt && storedPwd.length === 64) {
      if (_constantTimeEqual_(_hashPassword_(password, storedSalt), storedPwd)) {
        isValid = true;
        method = 'salt_hash';
      }
    }
    
    // ═══ الطريقة 3: SHA256(email + password) ═══
    if (!isValid && storedPwd && storedPwd.length === 64) {
      if (_constantTimeEqual_(_sha256HexSimple_(email + password), storedPwd)) { isValid = true; method = 'sha256_email_pwd'; }
      if (!isValid && _constantTimeEqual_(_sha256HexSimple_(password + email), storedPwd)) { isValid = true; method = 'sha256_pwd_email'; }
    }
    
    // ═══ الطريقة 4: plaintext (احتياطي) ═══
    if (!isValid && storedPwd && _constantTimeEqual_(password, storedPwd)) {
      isValid = true;
      method = 'plaintext';
    }
    
    // ═══ الطريقة 5: Auth_authenticateUser (إذا فشل كل ما سبق) ═══
    if (!isValid && typeof Auth_authenticateUser === 'function') {
      try {
        var authRes = Auth_authenticateUser(email, password);
        if (authRes && authRes.status === 'ok') {
          isValid = true;
          method = 'Auth_authenticateUser';
        }
      } catch(e) {
        Logger.log('⚠️ [Auth_authenticateUser] ' + e.message);
      }
    }
    
    if (!isValid) {
      _auditLog_(email, 'login', 'failed', 'wrong_password');
      _bumpLoginAttempts_(email, attempts);
      Logger.log('❌ [login] ' + email + ' | all methods failed');
      return { status: 'error', message: 'بيانات الدخول غير صحيحة', code: 'INVALID' };
    }
    
    // ✅ فحص الدور: منع أدوار المنصة من دخول البوابة
    var AGENT_PORTAL_ROLES = ['agent', 'mandoub', 'transport_company', 'umrah_company',
  'supervisor', 'editor', 'viewer', 'admin', 'super', 'owner', 'super_admin', 'coordinator'];
    if (AGENT_PORTAL_ROLES.indexOf(roleVal) < 0) {
      _auditLog_(email, 'login', 'blocked', 'wrong_portal_' + roleVal);
      Logger.log('🚫 [login] wrong_portal | role=' + roleVal);
      return { 
        status: 'error', 
        message: 'هذا الحساب مخصص للمنصة الرئيسية. يرجى استخدام المنصة.',
        code: 'WRONG_PORTAL'
      };
    }
    
    Logger.log('✅ [login] ' + email + ' | method=' + method + ' | role=' + roleVal);
    _auditLog_(email, 'login', 'success', 'method_' + method);
    _setLoginAttempts_(email, { count: 0, lockedUntil: 0 });
    try { _updateUserField_(user.rowIndex, 'Last_Login_At', new Date()); } catch(e) {}

    // ✅ تسجيل نشاط الدخول
    try {
      logActivity_(email, 'LOGIN', 'portal', 'تم تسجيل الدخول (' + method + ')', {});
    } catch(le) { Logger.log('⚠️ [activity login] ' + le.message); }
    
    var singleAgent = cm['Agent_Name'] !== undefined ? String(user.data[cm['Agent_Name']] || '').trim() : '';
    var multiStr = cm['Agent_Names'] !== undefined ? String(user.data[cm['Agent_Names']] || '').trim() : '';
    var agentNames = [];
    if (multiStr) agentNames = multiStr.split(/[\n,;]+/).map(function(s) { return s.trim(); }).filter(Boolean);
    if (!agentNames.length && singleAgent) agentNames = [singleAgent];
    
    var isSuperUser = (roleVal === 'admin');
    var session = _createSession_({
      userId: email, email: email, role: roleVal || 'agent',
      agentName: agentNames[0] || '', agentNames: agentNames,
      isSuperUser: isSuperUser,
      name: cm['Name'] !== undefined ? String(user.data[cm['Name']] || '').trim() : '',
      nameEn: cm['Name_EN'] !== undefined ? String(user.data[cm['Name_EN']] || '').trim() : '',
      companyName: cm['Company_Name'] !== undefined ? String(user.data[cm['Company_Name']] || '').trim() : '',
      language: cm['Language_Preference'] !== undefined ? String(user.data[cm['Language_Preference']] || 'ar').trim() : 'ar'
    });
    
    // ✅ تسجيل الجلسة في النشاط
    try { logActivity_(email, 'LOGIN_SUCCESS', 'portal', 'جلسة جديدة · دور=' + roleVal, { sessionToken: session.token }); } catch(e) {}

    return { status: 'ok', sessionToken: session.token, user: session.data, _method: method };
    
  } catch(e) {
    Logger.log('❌ [agentAuth_login] ' + e.message);
    return { status: 'error', message: 'خطأ داخلي: ' + e.message, code: 'INTERNAL' };
  }
}

function _bumpLoginAttempts_(email, current) {
  var count = (current.count || 0) + 1;
  var lockedUntil = 0;
  if (count >= AGENT_AUTH_CONFIG.MAX_LOGIN_ATTEMPTS) {
    lockedUntil = Date.now() + (AGENT_AUTH_CONFIG.LOCKOUT_MINUTES * 60000);
    count = 0;
  }
  _setLoginAttempts_(email, { count: count, lockedUntil: lockedUntil });
}

function agentAuth_validateSession(token) {
  var s = _validateSession_(token);
  if (!s) return { status: 'error', code: 'EXPIRED' };
  return { status: 'ok', user: s };
}

function agentAuth_logout(token) {
  try {
    var sess = _validateSession_(token);
    if (sess && sess.email) {
      logActivity_(sess.email, 'LOGOUT', 'portal', 'تم تسجيل الخروج', { sessionToken: token });
    }
  } catch(e) {}
  _destroySession_(token);
  return { status: 'ok' };
}

function agentAuth_changePassword(payload) {
  try {
    var s = _validateSession_(payload && payload.sessionToken);
    if (!s) return { status: 'error', code: 'EXPIRED' };
    var oldPwd = String(payload.oldPassword || '');
    var newPwd = String(payload.newPassword || '');
    if (newPwd.length < AGENT_AUTH_CONFIG.PASSWORD_MIN_LENGTH) {
      return { status: 'error', message: 'كلمة المرور يجب أن تكون ' + AGENT_AUTH_CONFIG.PASSWORD_MIN_LENGTH + ' أحرف على الأقل' };
    }
    var user = _findUserByEmail_(s.email);
    if (!user) return { status: 'error', message: 'المستخدم غير موجود' };
    var storedSalt = user.colMap['Password_Salt'] !== undefined ? String(user.data[user.colMap['Password_Salt']] || '') : '';
    var storedPwd = String(user.data[user.colMap['Password']] || '');
    var isValid = storedSalt ? _constantTimeEqual_(_hashPassword_(oldPwd, storedSalt), storedPwd) : _constantTimeEqual_(oldPwd, storedPwd);
    if (!isValid) return { status: 'error', message: 'كلمة المرور الحالية غير صحيحة' };
    var newSalt = _generateSalt_();
    var newHash = _hashPassword_(newPwd, newSalt);
    _updateUserField_(user.rowIndex, 'Password', newHash);
    _updateUserField_(user.rowIndex, 'Password_Salt', newSalt);
    _auditLog_(s.email, 'change_password', 'success', '');
    return { status: 'ok', message: 'تم تحديث كلمة المرور' };
  } catch(e) {
    return { status: 'error', message: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════
// 🧪 اختبار الإعداد
// ═══════════════════════════════════════════════════════════════════

function testAgentAuthSetup() {
  Logger.log('═══════════════════════════════════════════');
  Logger.log('🔐 اختبار إعداد AgentAuth');
  Logger.log('═══════════════════════════════════════════');
  
  var info = _getUsersSheet_();
  if (!info) { Logger.log('❌ ورقة Users غير موجودة'); return; }
  
  Logger.log('📋 أعمدة Users:');
  Object.keys(info.colMap).forEach(function(k) { Logger.log('   • ' + k + ' (عمود ' + (info.colMap[k] + 1) + ')'); });
  
  var required = ['Email', 'Password', 'Role', 'Active', 'Password_Salt', 'Last_Login_At', 'Failed_Attempts', 'Locked_Until', 'Agent_Name', 'Language_Preference'];
  var missing = required.filter(function(c) { return info.colMap[c] === undefined; });
  
  if (missing.length) {
    Logger.log('❌ أعمدة مفقودة: ' + missing.join(', '));
    Logger.log('👉 أضفها يدوياً في ورقة Users');
  } else {
    Logger.log('✅ كل الأعمدة المطلوبة موجودة');
  }
  
  // اختبار التشفير
  var salt = _generateSalt_();
  var hash = _hashPassword_('TestPassword123', salt);
  Logger.log('🧪 تشفير تجريبي: salt=' + salt.substring(0, 8) + '... | hash=' + hash.substring(0, 16) + '...');
  Logger.log('🧪 تحقق: ' + (_constantTimeEqual_(hash, _hashPassword_('TestPassword123', salt)) ? '✅ نجح' : '❌ فشل'));
  
  // اختبار الجلسة
  var sess = _createSession_({ userId: 'test@test.com', email: 'test@test.com', role: 'agent', agentName: 'TEST', name: 'Test', language: 'ar' });
  var validated = _validateSession_(sess.token);
  Logger.log('🧪 جلسة: ' + (validated ? '✅ صالحة' : '❌ فاشلة'));
  _destroySession_(sess.token);
  
  Logger.log('═══════════════════════════════════════════');
  Logger.log('✅ الإعداد مكتمل (إذا لم تكن هناك أخطاء أعلاه)');
}
function testLoginManual() {
  var r = agentAuth_login({ email: 'test@skytouch.com', password: 'Test123456' });
  Logger.log(JSON.stringify(r, null, 2));
}
function diagnoseAndSetupAllSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var report = [];
  
  function _ensureSheet_(name, requiredCols, width) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.appendRow(requiredCols);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, requiredCols.length).setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF').setHorizontalAlignment('center');
      for (var w = 0; w < requiredCols.length; w++) sheet.setColumnWidth(w + 1, width || 140);
      return { ok: true, created: true, message: '✅ ' + name + ': أُنشئت (' + requiredCols.length + ' عمود)', sheet: sheet };
    }
    var headers = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), requiredCols.length)).getValues()[0];
    var missing = [];
    requiredCols.forEach(function(col) { if (headers.indexOf(col) < 0) missing.push(col); });
    if (missing.length) {
      var start = sheet.getLastColumn() + 1;
      missing.forEach(function(col, i) {
        sheet.getRange(1, start + i).setValue(col)
          .setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF').setHorizontalAlignment('center');
        sheet.setColumnWidth(start + i, width || 140);
      });
      return { ok: true, created: false, message: '⚠️ ' + name + ': أضفت ' + missing.length + ' عمود: ' + missing.join(', '), sheet: sheet };
    }
    return { ok: true, created: false, message: '✅ ' + name + ': كل الأعمدة موجودة', sheet: sheet };
  }
  
  report.push(_ensureSheet_('Communication_Log',
    ['Timestamp','Movement_Key','Operation_Number','Date','Direction','Type','Recipient','Content','Sender','Notes'],
    180).message);
  
  report.push(_ensureSheet_('Audit_Log',
    ['Timestamp','User_Email','User_Name','Action','Operation_Number','Field','Old_Value','New_Value','IP_Address','Session_ID'],
    160).message);
  
  report.push(_ensureSheet_('Users',
    ['Email','Password','Password_Salt','Role','Active','Agent_Name','Agent_Names','Language_Preference','Name','Name_EN','Last_Login_At','Failed_Attempts','Locked_Until'],
    160).message);
  
  // فحص وجود الأوراق الأساسية الأخرى
  ['Main_Operations','Lists','Driver_Registry'].forEach(function(n) {
    var s = ss.getSheetByName(n);
    report.push(s ? '✅ ' + n + ': موجودة' : '❌ ' + n + ': مفقودة!');
  });
  
  Logger.log('═══════════════════════════════════════');
  Logger.log('📋 تقرير الإعداد:');
  Logger.log('═══════════════════════════════════════');
  report.forEach(function(r) { Logger.log(r); });
  Logger.log('═══════════════════════════════════════');
  return report;
}
// ═══════════════════════════════════════════════════════════════════
// 🔑 نظام استعادة كلمة المرور (آمن + احترافي)
// ═══════════════════════════════════════════════════════════════════
var RESET_TOKEN_TTL_MIN = 30;
var RESET_RATE_LIMIT_HOURS = 1;
var RESET_RATE_LIMIT_MAX = 3;

function _ensurePasswordResetsSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Password_Resets');
  if (sheet) return sheet;
  sheet = ss.insertSheet('Password_Resets');
  sheet.appendRow(['Timestamp', 'Email', 'Token_Hash', 'Expires_At', 'Used', 'Name_Sent']);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, 6).setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF');
  return sheet;
}

function _sha256HexSimple_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(function(b) { var v = (b < 0 ? b + 256 : b).toString(16); return v.length === 1 ? '0' + v : v; }).join('');
}

// ═══════════════════════════════════════════════════════════════════
// 📧 طلب استعادة كلمة المرور (يرسل بريداً يحتوي الاسم + رابط/رمز)
// ═══════════════════════════════════════════════════════════════════
function agentAuth_requestPasswordReset(payload) {
  try {
    payload = payload || {};
    var email = String(payload.email || '').trim().toLowerCase();
    if (!email) return { status: 'error', code: 'MISSING' };
    
    // ✅ Rate limiting (3 محاولات/ساعة لكل بريد)
    var cache = CacheService.getScriptCache();
    var rlKey = 'pwdreset_rl_' + _sha256HexSimple_(email).substring(0, 20);
    var rlRaw = cache.get(rlKey);
    var rl = rlRaw ? parseInt(rlRaw, 10) : 0;
    if (rl >= RESET_RATE_LIMIT_MAX) {
      // ✅ نُظهر نفس رسالة النجاح (حماية من user enumeration)
      return { status: 'ok', message: 'If this email is registered, you will receive a reset link.' };
    }
    cache.put(rlKey, String(rl + 1), RESET_RATE_LIMIT_HOURS * 3600);
    
    // ✅ التحقق من وجود المستخدم (بدون إفشاء)
    var user = _findUserByEmail_(email);
    if (!user) {
      return { status: 'ok', message: 'If this email is registered, you will receive a reset link.' };
    }
    
    var cm = user.colMap;
    var name = cm['Name'] !== undefined ? String(user.data[cm['Name']] || '').trim() : '';
    var nameEn = cm['Name_EN'] !== undefined ? String(user.data[cm['Name_EN']] || '').trim() : '';
    var displayName = name || nameEn || email.split('@')[0];
    
    // ✅ توليد token عشوائي قوي
    var rawToken = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').substring(0, 8);
    var tokenHash = _sha256HexSimple_(rawToken);
    var expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MIN * 60000);
    
    // ✅ حفظ في الورقة (مُشفّراً)
    var sheet = _ensurePasswordResetsSheet_();
    sheet.appendRow([new Date(), email, tokenHash, expiresAt, false, displayName]);
    
    // ✅ رابط إعادة التعيين (يفتح البوابة مباشرة)
    var baseUrl = agentAuth_getPortalUrl();
    if (!baseUrl) {
      return { status: 'error', code: 'NO_URL', message: 'رابط البوابة غير مُعرَّف — شغّل setPortalBaseUrl' };
    }
       // ✅ دعم redirectPage (agent_portal / home / أي صفحة أخرى)
    var targetPage = String(payload.redirectPage || 'agent_portal').trim();
    var resetUrl, manualUrl;
    if (targetPage === 'home' || targetPage === 'login' || targetPage === '') {
      resetUrl = baseUrl + '?reset=' + encodeURIComponent(rawToken);
      manualUrl = baseUrl;
    } else {
      resetUrl = baseUrl + '?page=' + encodeURIComponent(targetPage) + '&reset=' + encodeURIComponent(rawToken);
      manualUrl = baseUrl + '?page=' + encodeURIComponent(targetPage);
    }
    
    // ✅ إرسال البريد
    var subject = '🔐 Password Reset — SkyTouch Operations';
    var body = ''
      + 'Hello ' + displayName + ',\n\n'
      + 'We received a request to reset your password for SkyTouch Operations.\n\n'
      + '━━━━━━━━━━━━━━━━━━━━\n'
      + '🔗 QUICK RESET LINK (recommended):\n'
      + resetUrl + '\n\n'
      + '👉 Just click the link above and enter your new password directly.\n'
      + '   No need to copy any code!\n'
      + '━━━━━━━━━━━━━━━━━━━━\n\n'
      + 'Or, if the link does not work, use the manual method:\n'
      + '   1. Open the portal: ' + manualUrl + '\n'
      + '   2. Click "Forgot Password?"\n'
      + '   3. Paste this code: ' + rawToken + '\n'
      + '   4. Set your new password\n\n'
      + '━━━━━━━━━━━━━━━━━━━━\n'
      + '👤 Your Username: ' + email + '\n'
      + '🔑 Manual Code (fallback): ' + rawToken + '\n'
      + '⏱️ Valid for: ' + RESET_TOKEN_TTL_MIN + ' minutes\n'
      + '━━━━━━━━━━━━━━━━━━━━\n\n'
      + '⚠️ If you did not request this, ignore this email. Your password will not change.\n\n'
      + 'SkyTouch Operations Team';
    
    try {
      MailApp.sendEmail({ to: email, subject: subject, body: body });
      Logger.log('✅ [pwdReset] email sent to ' + email);
    } catch(me) {
      Logger.log('⚠️ [pwdReset] MailApp failed: ' + me.message);
      return { status: 'error', code: 'MAIL_FAILED', message: 'تعذّر إرسال البريد. راجع الإدارة.' };
    }
    
    return { status: 'ok', message: 'If this email is registered, you will receive a reset link.' };
  } catch(e) {
    Logger.log('❌ [agentAuth_requestPasswordReset] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════
// ✅ التحقق من صلاحية Token
// ═══════════════════════════════════════════════════════════════════
function agentAuth_verifyResetToken(payload) {
  try {
    var rawToken = String((payload && payload.token) || '').trim();
    if (!rawToken) return { status: 'error', code: 'MISSING' };
    var hash = _sha256HexSimple_(rawToken);
    var sheet = _ensurePasswordResetsSheet_();
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { status: 'error', code: 'INVALID' };
    var data = sheet.getRange(2, 1, lastRow - 1, 6).getValues();
    var now = new Date();
    for (var i = data.length - 1; i >= 0; i--) {
      if (String(data[i][2] || '') !== hash) continue;
      if (data[i][4] === true || String(data[i][4]).toLowerCase() === 'true') return { status: 'error', code: 'USED' };
      var exp = data[i][3] instanceof Date ? data[i][3] : new Date(data[i][3]);
      if (exp.getTime() < now.getTime()) return { status: 'error', code: 'EXPIRED' };
      return { status: 'ok', email: String(data[i][1] || ''), name: String(data[i][5] || '') };
    }
    return { status: 'error', code: 'INVALID' };
  } catch(e) {
    return { status: 'error', message: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════
// 🔄 إعادة تعيين كلمة المرور
// ═══════════════════════════════════════════════════════════════════
function agentAuth_resetPassword(payload) {
  try {
    payload = payload || {};
    var rawToken = String(payload.token || '').trim();
    var newPwd = String(payload.newPassword || '');
    if (!rawToken || newPwd.length < 8) return { status: 'error', code: 'INVALID_INPUT', message: 'كلمة المرور 8 أحرف على الأقل' };
    
    var verify = agentAuth_verifyResetToken({ token: rawToken });
    if (verify.status !== 'ok') return verify;
    
    var email = verify.email;
    var hash = _sha256HexSimple_(rawToken);
    var sheet = _ensurePasswordResetsSheet_();
    var lastRow = sheet.getLastRow();
    var data = sheet.getRange(2, 1, lastRow - 1, 6).getValues();
    var rowIdx = -1;
    for (var i = data.length - 1; i >= 0; i--) {
      if (String(data[i][2] || '') === hash) { rowIdx = i + 2; break; }
    }
    if (rowIdx < 0) return { status: 'error', code: 'INVALID' };
    
    var user = _findUserByEmail_(email);
    if (!user) return { status: 'error', code: 'USER_NOT_FOUND' };
    
    // ✅ تشفير كلمة المرور الجديدة (بنفس طريقة Auth_authenticateUser)
    var pwdForHash = newPwd;
    if (typeof AUTH_SALT !== 'undefined' && AUTH_SALT !== null) pwdForHash = newPwd + String(AUTH_SALT);
    var hashHex = typeof Auth_sha256Hex === 'function' ? Auth_sha256Hex(pwdForHash) : _sha256HexSimple_(pwdForHash);
    
    _updateUserField_(user.rowIndex, 'Password', hashHex);
    
    // ✅ علّم الـ token كمُستخدم
    sheet.getRange(rowIdx, 5).setValue(true);
    
    _auditLog_(email, 'password_reset', 'success', 'via_email_token');
    return { status: 'ok', message: '✅ تم تغيير كلمة المرور بنجاح' };
  } catch(e) {
    Logger.log('❌ [agentAuth_resetPassword] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
function agentAuth_getPortalUrl() {
  try {
    var reg = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/(exec|dev)$/;
    var saved = PropertiesService.getScriptProperties().getProperty('PORTAL_BASE_URL');
    if (saved) {
      var trimmed = String(saved).trim().replace(/\/$/, '');
      if (reg.test(trimmed)) return trimmed;
      Logger.log('⚠️ [agentAuth_getPortalUrl] القيمة المخزّنة غير صالحة — تجاهلها: ' + trimmed);
    }
    var url = ScriptApp.getService().getUrl() || '';
    if (!url) return '';
    if (url.indexOf('/dev') > -1) url = url.replace(/\/dev(\?|$)/, '/exec$1');
    return url;
  } catch(e) { return ''; }
}

function setPortalBaseUrl() {
  // ⚠️ شغّل هذه الدالة مرة واحدة مع الرابط الصحيح
  var url = 'https://script.google.com/macros/s/AKfycbyzh2YY_5rICmx2uwAG0RbeJzvSy8Hsfq8KlfRce-Z05-V5qkM2UaVsnrV0P7QNkpOg/exec'; // ← استبدل
  PropertiesService.getScriptProperties().setProperty('PORTAL_BASE_URL', url);
  Logger.log('✅ PORTAL_BASE_URL = ' + url);
  return { status: 'ok', url: url };
}
// ═══════════════════════════════════════════════════════════════════
// ✨ Magic Links — تسجيل الدخول برابط سحري
// ═══════════════════════════════════════════════════════════════════
var MAGIC_LINK_TTL_SECONDS = 900; // 15 دقيقة
var MAGIC_LINK_RL_MAX = 3;        // 3 محاولات/ساعة

function agentAuth_requestMagicLink(payload) {
  try {
    payload = payload || {};
    var email = String(payload.email || '').trim().toLowerCase();
    var redirectPage = String(payload.redirectPage || 'agent_portal').trim();
    if (!email) return { status: 'error', code: 'MISSING' };
    
    var cache = CacheService.getScriptCache();
    var rlKey = 'magic_rl_' + _sha256HexSimple_(email).substring(0, 20);
    var rl = parseInt(cache.get(rlKey) || '0', 10);
    if (rl >= MAGIC_LINK_RL_MAX) {
      return { status: 'ok', message: 'If registered, you will receive a link.' };
    }
    cache.put(rlKey, String(rl + 1), 3600);
    
    var user = _findUserByEmail_(email);
    if (!user) {
      _auditLog_(email, 'magic_link', 'skipped', 'user_not_found');
      return { status: 'ok', message: 'If registered, you will receive a link.' };
    }
    
    var cm = user.colMap;
    if (cm['Active'] !== undefined) {
      var av = String(user.data[cm['Active']] || '').trim().toLowerCase();
      if (av && ['true','yes','1','active'].indexOf(av) < 0) {
        _auditLog_(email, 'magic_link', 'skipped', 'inactive');
        return { status: 'ok', message: 'If registered, you will receive a link.' };
      }
    }
    
    var rawToken = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    var tokenHash = _sha256HexSimple_(rawToken);
    cache.put('magic_' + tokenHash, JSON.stringify({ email: email, at: Date.now() }), MAGIC_LINK_TTL_SECONDS);
    
    var baseUrl = agentAuth_getPortalUrl();
    if (!baseUrl) return { status: 'error', code: 'NO_URL', message: 'رابط البوابة غير مُعرَّف' };
    
    var magicUrl = (redirectPage === 'home' || redirectPage === 'login' || redirectPage === '')
      ? baseUrl + '?magic=' + encodeURIComponent(rawToken)
      : baseUrl + '?page=' + encodeURIComponent(redirectPage) + '&magic=' + encodeURIComponent(rawToken);
    
    var name = cm['Name'] !== undefined ? String(user.data[cm['Name']] || '').trim() : '';
    var displayName = name || email.split('@')[0];
    
    var subject = '🔐 Magic Login Link — SkyTouch Operations';
    var body = ''
      + 'Hello ' + displayName + ',\n\n'
      + 'You requested a passwordless login link for SkyTouch Operations.\n\n'
      + '━━━━━━━━━━━━━━━━━━━━\n'
      + '🔗 CLICK TO LOGIN:\n'
      + magicUrl + '\n\n'
      + '⏱️ Valid for: 15 minutes\n'
      + '🔒 One-time use only\n'
      + '━━━━━━━━━━━━━━━━━━━━\n\n'
      + '⚠️ If you did not request this, ignore this email.\n\n'
      + 'SkyTouch Operations Team';
    
    try {
      MailApp.sendEmail({ to: email, subject: subject, body: body });
      _auditLog_(email, 'magic_link', 'sent', redirectPage);
      Logger.log('✅ [magicLink] sent to ' + email);
    } catch(me) {
      Logger.log('⚠️ [magicLink] MailApp: ' + me.message);
      return { status: 'error', code: 'MAIL_FAILED', message: 'تعذّر إرسال البريد' };
    }
    
    return { status: 'ok', message: 'If registered, you will receive a link.' };
  } catch(e) {
    Logger.log('❌ [agentAuth_requestMagicLink] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
function agentAuth_consumeMagicLink(payload) {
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
    
    var user = _findUserByEmail_(data.email);
    if (!user) return { status: 'error', code: 'USER_NOT_FOUND' };
    
    var cm = user.colMap;
    if (cm['Active'] !== undefined) {
      var av = String(user.data[cm['Active']] || '').trim().toLowerCase();
      if (av && ['true','yes','1','active'].indexOf(av) < 0) {
        return { status: 'error', code: 'INACTIVE' };
      }
    }
    
    var roleVal = cm['Role'] !== undefined ? String(user.data[cm['Role']] || '').trim().toLowerCase() : '';
    var singleAgent = cm['Agent_Name'] !== undefined ? String(user.data[cm['Agent_Name']] || '').trim() : '';
    var multiStr = cm['Agent_Names'] !== undefined ? String(user.data[cm['Agent_Names']] || '').trim() : '';
    var agentNames = [];
    if (multiStr) agentNames = multiStr.split(/[\n,;]+/).map(function(s) { return s.trim(); }).filter(Boolean);
    if (!agentNames.length && singleAgent) agentNames = [singleAgent];
    
    var isSuperUser = (roleVal === 'admin');
    var session = _createSession_({
      userId: data.email, email: data.email, role: roleVal || 'agent',
      agentName: agentNames[0] || '', agentNames: agentNames,
      isSuperUser: isSuperUser,
      name: cm['Name'] !== undefined ? String(user.data[cm['Name']] || '').trim() : '',
      nameEn: cm['Name_EN'] !== undefined ? String(user.data[cm['Name_EN']] || '').trim() : '',
      companyName: cm['Company_Name'] !== undefined ? String(user.data[cm['Company_Name']] || '').trim() : '',
      language: cm['Language_Preference'] !== undefined ? String(user.data[cm['Language_Preference']] || 'ar').trim() : 'ar'
    });
    
    _auditLog_(data.email, 'magic_link', 'consumed', '');
    return { status: 'ok', sessionToken: session.token, user: session.data };
  } catch(e) {
    Logger.log('❌ [agentAuth_consumeMagicLink] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
function testMagicLinkConsume() {
  var TOKEN = '20fcaea4ca774ae39bfca6dc4d85c7e5aeba4494e9dc43c8a71ade0da7d78c59';
  Logger.log('═══════════════════════════════════════');
  Logger.log('🔑 [Test] اختبار استهلاك Magic Link');
  Logger.log('⏱️ التوكن: ' + TOKEN.substring(0, 16) + '...');
  Logger.log('═══════════════════════════════════════');
  
  var res = agentAuth_consumeMagicLink({ token: TOKEN });
  
  Logger.log('📥 النتيجة:');
  Logger.log(JSON.stringify(res, null, 2));
  Logger.log('═══════════════════════════════════════');
  
  if (res && res.status === 'ok') {
    Logger.log('✅ نجح الاستهلاك!');
    Logger.log('👤 الاسم: ' + (res.user && res.user.name || '—'));
    Logger.log('📧 البريد: ' + (res.user && res.user.email || '—'));
    Logger.log('🎭 الدور: ' + (res.user && res.user.role || '—'));
    Logger.log('🏢 الوكيل: ' + (res.user && res.user.agentName || '—'));
    Logger.log('🔐 sessionToken (أول 20): ' + String(res.sessionToken || '').substring(0, 20) + '...');
  } else if (res && res.code === 'EXPIRED') {
    Logger.log('❌ انتهت الصلاحية (15 دقيقة)');
    Logger.log('👉 اطلب رابطاً جديداً من: agentAuth_requestMagicLink');
  } else if (res && res.code === 'INVALID') {
    Logger.log('❌ التوكن غير صالح');
  } else {
    Logger.log('❌ فشل: ' + (res && res.message || 'غير معروف'));
  }
}
function testMagicLinkFresh() {
  Logger.log('🚀 [Test] إنشاء رابط سحري جديد');
  var req = agentAuth_requestMagicLink({ email: 'jaleeel02@gmail.com', redirectPage: 'agent_portal' });
  Logger.log('1️⃣ Response: ' + JSON.stringify(req, null, 2));
  
  if (!req || req.status !== 'ok') return;
  
  Logger.log('');
  Logger.log('📧 افتح بريدك الآن وانسخ الرابط');
  Logger.log('📝 ثم استبدل TOKEN في دالة testMagicLinkConsume بالتوكن الجديد');
  Logger.log('⏱️ لديك 15 دقيقة للاختبار');
}
function testMagicLinkAuto() {
  Logger.log('═══════════════════════════════════════');
  Logger.log('🚀 اختبار تلقائي كامل (بدون نسخ يدوي)');
  Logger.log('═══════════════════════════════════════');
  
  var TEST_EMAIL = 'jaleeel02@gmail.com';
  
  // ملاحظة: هذه الدالة لا تحصل على الـ rawToken من البريد
  // لأن MailApp لا يُعيده. لكن CacheService يحتوي على tokenHash فقط
  // لذلك لا يمكن استخراج rawToken برمجياً
  // ⚠️ يجب نسخ التوكن يدوياً من البريد
  
  Logger.log('⚠️ لا يمكن استخراج rawToken برمجياً');
  Logger.log('📝 الحل: افتح البريد وانسخ الرابط يدوياً');
  Logger.log('');
  Logger.log('👉 استخدم testMagicLinkConsume مع التوكن من البريد');
}
function testMagicLinkFull() {
  Logger.log('═══════════════════════════════════════');
  Logger.log('🚀 اختبار كامل: توليد + استهلاك فوري');
  Logger.log('═══════════════════════════════════════');
  
  var TEST_EMAIL = 'jaleeel02@gmail.com';
  
  // 1. التحقق من وجود المستخدم
  var user = _findUserByEmail_(TEST_EMAIL);
  if (!user) {
    Logger.log('❌ المستخدم غير موجود: ' + TEST_EMAIL);
    return;
  }
  Logger.log('✅ المستخدم موجود');
  
  // 2. توليد token عشوائي
  var rawToken = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var tokenHash = _sha256HexSimple_(rawToken);
  Logger.log('🔑 Token (أول 20): ' + rawToken.substring(0, 20) + '...');
  
  // 3. تخزينه في cache (15 دقيقة)
  var cache = CacheService.getScriptCache();
  cache.put('magic_' + tokenHash, JSON.stringify({ email: TEST_EMAIL, at: Date.now() }), 900);
  Logger.log('💾 تم التخزين في cache (900 ثانية)');
  
  // 4. استهلاكه فوراً (نفس اللحظة)
  Logger.log('');
  Logger.log('📥 جاري الاستهلاك...');
  var res = agentAuth_consumeMagicLink({ token: rawToken });
  
  Logger.log('═══════════════════════════════════════');
  Logger.log('📊 النتيجة:');
  Logger.log(JSON.stringify(res, null, 2));
  Logger.log('═══════════════════════════════════════');
  
  if (res && res.status === 'ok') {
    Logger.log('✅ نجح الاختبار الكامل!');
    Logger.log('👤 الاسم: ' + (res.user && res.user.name || '—'));
    Logger.log('📧 البريد: ' + (res.user && res.user.email || '—'));
    Logger.log('🎭 الدور: ' + (res.user && res.user.role || '—'));
    Logger.log('🏢 الوكيل: ' + (res.user && res.user.agentName || '—'));
    Logger.log('🔐 sessionToken (أول 20): ' + String(res.sessionToken || '').substring(0, 20) + '...');
    
    // 5. اختبار إعادة الاستخدام (يجب أن يفشل)
    Logger.log('');
    Logger.log('🔁 اختبار إعادة الاستخدام (يجب أن يفشل)...');
    var res2 = agentAuth_consumeMagicLink({ token: rawToken });
    Logger.log('📊 النتيجة الثانية: ' + JSON.stringify(res2));
    if (res2 && res2.code === 'EXPIRED') {
      Logger.log('✅ إعادة الاستخدام مرفوضة (كما هو متوقع)');
    } else {
      Logger.log('⚠️ خطأ: التوكن قُبل مرتين!');
    }
  } else {
    Logger.log('❌ فشل الاختبار:');
    Logger.log('Code: ' + (res && res.code));
    Logger.log('Message: ' + (res && res.message));
  }
}
/**
 * 🧪 إنشاء حسابات تجريبية لشركات النقل والعمرة والمناديب والمشرفين
 * شغّل هذه الدالة مرة واحدة من محرر Apps Script
 */
function setupDemoAccounts() {
  _requireOwner_();
  var DEMO_PASSWORD = 'SkyTouch@2026';
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Users');
  if (!sheet) { try { SpreadsheetApp.getUi().alert('❌ ورقة Users غير موجودة'); } catch(e){} return; }

  var data = sheet.getDataRange().getValues();
  var h = data[0].map(function(x) { return String(x || '').trim(); });
  function ci(n) { return h.indexOf(n); }
  var iE = ci('Email'), iR = ci('Role'), iA = ci('Active'), iN = ci('Name');
  var iNE = ci('Name_EN'), iCN = ci('Company_Name'), iCNE = ci('Company_Name_EN');
  var iP = ci('Password'), iS = ci('Password_Salt'), iMF = ci('Mandoub_For');
  var iPhone = ci('phone'), iLP = ci('Language_Preference');

  if (iE === -1 || iR === -1) {
    try { SpreadsheetApp.getUi().alert('❌ أعمدة Email/Role مفقودة'); } catch(e){}
    return;
  }

  // 🎯 تشفير كلمة المرور بنفس طريقة Auth_authenticateUser
  var pwdForHash = DEMO_PASSWORD;
  if (typeof AUTH_SALT !== 'undefined' && AUTH_SALT !== null) {
    pwdForHash = DEMO_PASSWORD + String(AUTH_SALT);
  }
  var hashHex = _sha256HexSimple_(pwdForHash);
  var salt = '';

  var accounts = [
    {
      email: 'transport1@skytouch.demo', role: 'transport_company',
      name: 'مكيون الذهبية - تجريبي', nameEn: 'Makkiyun Golden - Demo',
      company: 'مكيون الذهبية', companyEn: 'Makkiyun Golden',
      phone: '966500000001', lang: 'ar', mandoubFor: ''
    },
    {
      email: 'umrah1@skytouch.demo', role: 'umrah_company',
      name: 'ضيف الحديثة الفضية - تجريبي', nameEn: 'Daif Modern Silver - Demo',
      company: 'ضيف الحديثة الفضية', companyEn: 'Daif Modern Silver',
      phone: '966500000002', lang: 'ar', mandoubFor: ''
    },
    {
      email: 'mandoub1@skytouch.demo', role: 'mandoub',
      name: 'مندوب سكاي - مكة', nameEn: 'SkyTouch Field Agent - Makkah',
      company: 'SkyTouch', companyEn: 'SkyTouch',
      phone: '966500000003', lang: 'ar', mandoubFor: 'ALL'
    },
    {
      email: 'mandoub2@skytouch.demo', role: 'mandoub',
      name: 'مندوب سكاي - المدينة', nameEn: 'SkyTouch Field Agent - Madinah',
      company: 'SkyTouch', companyEn: 'SkyTouch',
      phone: '966500000004', lang: 'ar', mandoubFor: 'ALL'
    },
    {
      email: 'supervisor1@skytouch.demo', role: 'supervisor',
      name: 'مشرف تجريبي', nameEn: 'Demo Supervisor',
      company: 'SkyTouch', companyEn: 'SkyTouch',
      phone: '966500000005', lang: 'ar', mandoubFor: ''
    },
    {
      email: 'editor1@skytouch.demo', role: 'editor',
      name: 'مدخل بيانات تجريبي', nameEn: 'Demo Data Entry',
      company: 'SkyTouch', companyEn: 'SkyTouch',
      phone: '966500000006', lang: 'ar', mandoubFor: ''
    }
  ];

  var created = [], skipped = [];

  accounts.forEach(function(acc) {
    var exists = false;
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][iE] || '').toLowerCase().trim() === acc.email.toLowerCase()) { exists = true; break; }
    }
    if (exists) { skipped.push(acc.email); return; }

    var row = new Array(h.length).fill('');
    row[iE] = acc.email;
    row[iR] = acc.role;
    if (iA !== -1) row[iA] = 'active';
    if (iN !== -1) row[iN] = acc.name;
    if (iNE !== -1) row[iNE] = acc.nameEn;
    if (iCN !== -1) row[iCN] = acc.company;
    if (iCNE !== -1) row[iCNE] = acc.companyEn;
    if (iPhone !== -1) row[iPhone] = acc.phone;
    if (iLP !== -1) row[iLP] = acc.lang;
    if (iP !== -1) row[iP] = hashHex;
    if (iS !== -1) row[iS] = salt;
    if (iMF !== -1) row[iMF] = acc.mandoubFor;

    sheet.appendRow(row);
    created.push(acc.email + ' (' + acc.role + ')');
  });

  var msg = '✅ تم إنشاء الحسابات التجريبية\n\n'
    + '🔑 كلمة المرور الموحدة: ' + DEMO_PASSWORD + '\n\n'
    + '📧 الحسابات الجديدة (' + created.length + '):\n  • ' + (created.join('\n  • ') || '—')
    + '\n\n⏭️ موجودة مسبقاً (' + skipped.length + '):\n  • ' + (skipped.join('\n  • ') || '—');
  try { SpreadsheetApp.getUi().alert(msg); } catch(e) { Logger.log(msg); }
  Logger.log(msg);
  return { status: 'ok', password: DEMO_PASSWORD, created: created, skipped: skipped };
}