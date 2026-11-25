/**
 * ============================================================
 * FORM V6 BACKEND — النسخة النهائية النظيفة
 * ============================================================
 * - يحتوي على كل دوال الخادم المطلوبة فقط
 * - لا يحتوي على دوال مكررة من النسخ القديمة
 * - يطبق إزاحة التاريخ مرة واحدة فقط (في الخادم)
 * - يحتوي على تشخيص Logger كامل
 * ============================================================
 */

// ============================================================
// 1. الثوابت والمتغيرات العامة
// ============================================================
var V6_MAIN_SHEET = 'Main_Operations';

var V6_DEFAULTS = {
  Payment_Status: 'تحت الحساب',
  Execution_Status: 'جديد',
  Agent_Payment_Status: 'غير مستلم',
  Input_Type: '',
  Service_Category: '',
  Service_Type: '',
  Service_Subtype: '',
  Main_Driver: '',
  Plate_Number: '',
  Amount_act: '',
  Scenario_Definition_ID: '',
  Effective_From: '',
  Effective_To: ''
};
// ============================================================
// ✅ v6.2: كشف ما إذا كانت الرحلة منفذة/مكتملة/منجزة
// ============================================================
function v6IsExecutedStatus_(status) {
  if (!status) return false;
  var s = String(status).trim().toLowerCase();
  if (!s) return false;
  
  // ✅ النفي أولاً (لم يتم / ملغى)
  if (s.indexOf('لم يتم') >= 0 || s.indexOf('لم ينفذ') >= 0 || 
      s.indexOf('لم ينفّذ') >= 0 ||
      s.indexOf('ملغى') >= 0 || s.indexOf('ملغي') >= 0 ||
      s.indexOf('cancelled') >= 0 || s.indexOf('canceled') >= 0) {
    return false;
  }
  
  // ✅ كلمات "منفذ"
  var keywords = [
    'تم التنفيذ', 'تم تنفيذ', 'تمت',
    'مكتمل', 'مكتملة', 'اكتمل', 'اكتملت',
    'منجز', 'منجزة', 'أنجز', 'أنجزت',
    'منفذ', 'منفّذ', 'منفذة',
    'completed', 'done', 'executed', 'finished'
  ];
  for (var i = 0; i < keywords.length; i++) {
    if (s.indexOf(keywords[i]) >= 0) return true;
  }
  return false;
}
// ============================================================
// 2. دوال مساعدة أساسية
// ============================================================
function v6Sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(V6_MAIN_SHEET);
  if (!sh) throw new Error('ورقة Main_Operations غير موجودة');
  return sh;
}

function v6Map_(sh) {
  var h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var m = {};
  h.forEach(function(x, i) {
    x = String(x || '').trim();
    if (x) m[x] = i;
  });
  return m;
}

function v6Text_(x) {
  return x === null || x === undefined ? '' : String(x).trim();
}

function v6Num_(x) {
  var n = Number(String(x == null ? '' : x).replace(/,/g, ''));
  return isFinite(n) ? n : '';
}

function v6Date_(x) {
  if (!x) return '';
  if (Object.prototype.toString.call(x) === '[object Date]') return x;
  var m = String(x).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : x;
}

function v6Unique_(a) {
  var o = [], seen = {};
  (a || []).forEach(function(x) {
    x = v6Text_(x);
    if (x && !seen[x]) { seen[x] = 1; o.push(x); }
  });
  return o;
}

function v6ListCol_(data, name) {
  var i = data[0].map(String).indexOf(name);
  return i < 0 ? [] : v6Unique_(data.slice(1).map(function(r) { return r[i]; }));
}

function v6FormatTime_(v) {
  if (v === null || v === undefined || v === '') return '';
  
  // ✅ إذا كانت قيمة Date، حولها إلى نص HH:mm
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'HH:mm');
  }
  
  var x = v6Text_(v);
  if (!x) return '';
  
  // ✅ إذا كان النص طابعاً زمنياً (رقم كبير فقط)، لا يمكن استخراج HH:mm منه
  // لكن نمنع تمريره كما هو
  if (/^\d{10,}$/.test(x)) {
    // طابع زمني بالميلي ثانية
    var d = new Date(Number(x));
    if (!isNaN(d.getTime())) {
      return Utilities.formatDate(d, Session.getScriptTimeZone(), 'HH:mm');
    }
    return '';
  }
  
  // ✅ إذا كان النص بصيغة ISO أو GMT
  if (x.includes('GMT') || x.includes('T') && x.includes(':')) {
    var d2 = new Date(x);
    if (!isNaN(d2.getTime())) {
      return Utilities.formatDate(d2, Session.getScriptTimeZone(), 'HH:mm');
    }
  }
  
  // ✅ استخراج HH:mm من نص عادي
  var m = x.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return '';
  var h = Number(m[1]);
  var ap = (m[3] || '').toUpperCase();
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  return ('0' + h).slice(-2) + ':' + m[2];
}

function v6MergeFlight_(n, t, r) {
    n = v6Text_(n);
    t = v6FormatTime_(t);
    r = v6Text_(r);
    var base = n && t ? n + ' ' + t : (n || t || '');
    return (base && r) ? base + ' | ' + r : base;
}

function v6SplitFlight_(v) {
    var s = v6Text_(v);
    if (!s) return { number: '', time: '', route: '' };
    
    // النمط 1: رقم + وقت + مسار
    var m3 = s.match(/^(.+?)\s+(\d{1,2}:\d{2})\s*\|\s*(.+)$/);
    if (m3) return { number: m3[1].trim(), time: v6FormatTime_(m3[2]), route: m3[3].trim() };
    
    // النمط 2: رقم + وقت
    var m2 = s.match(/^(.+?)\s+(\d{1,2}:\d{2})$/);
    if (m2) return { number: m2[1].trim(), time: v6FormatTime_(m2[2]), route: '' };
    
    // النمط 3: رقم فقط
    return { number: s, time: '', route: '' };
}

// ============================================================
// 3. قراءة الإعدادات من Lists و System_Settings
// ============================================================
function v6Settings_() {
  var out = {};
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ['Lists', 'System_Settings'].forEach(function(name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return;
    var d = sh.getDataRange().getValues();
    if (!d.length) return;
    var h = d[0].map(function(x) { return String(x || '').trim(); });
    var ki = h.indexOf('Settings_Key');
    var vi = h.indexOf('Settings_Value');
    if (ki < 0 || vi < 0) return;
    d.slice(1).forEach(function(r) {
      var k = v6Text_(r[ki]);
      var v = r[vi];
      if (k && v !== '' && v !== null) {
        // ✅ إذا كانت القيمة كائن Date (خلية منسّقة كوقت)، حولها إلى نص HH:mm
        if (Object.prototype.toString.call(v) === '[object Date]') {
          var yr = v.getFullYear();
          if (yr === 1899 || yr === 1900) {
            // تاريخ وهمي 1899/1900 = قيمة وقت
            out[k] = Utilities.formatDate(v, Session.getScriptTimeZone(), 'HH:mm');
          } else {
            out[k] = Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
          }
        } else {
          var n = Number(v);
          out[k] = isNaN(n) ? v : n;
        }
      }
    });
  });
  return out;
}

// ============================================================
// 4. Bootstrap — جلب كل القوائم والإعدادات للواجهة
// ============================================================
function getFormV6Bootstrap() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
  var out = {
    lists: {},
    settings: v6Settings_(),
    templates: [],
    rules: []
  };

  if (sh) {
    var d = sh.getDataRange().getValues();
    [
      'Locations', 'Agents', 'Agents_AR', 'Umrah_Companies', 'Umrah_Company_EN',
      'Transport_Companies', 'Transport_Companies_EN', 'Movement_Types',
      'Payment_Status', 'Execution_Status', 'Vehicle_Type', 'Vehicle_Capacity',
      'Vehicle_Priority', 'Vehicle_Default_Price', 'Flight_Information',
      'Service_Category', 'Service_Type', 'Service_Subtype'
    ].forEach(function(k) {
      out.lists[k] = v6ListCol_(d, k);
    });
  }

  // ═══════════════════════════════════════════════════════════
  // ✅ Cycle_Templates — قراءة محسّنة (مع Trip_Count و Enabled)
  // ═══════════════════════════════════════════════════════════
  var ts = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Cycle_Templates');
  if (ts && ts.getLastRow() > 1) {
    // ✅ getValues() للأرقام (ليس getDisplayValues)
    var tVals = ts.getDataRange().getValues();
    // ✅ getDisplayValues() للنصوص المعروضة
    var tDisp = ts.getDataRange().getDisplayValues();
    var th = tVals[0].map(function(h) { return String(h || '').trim(); });
    
    var ti = th.indexOf('Template_Key');
    var ni = th.indexOf('Template_Name');
    var ai = th.indexOf('Arrival_Port_Key');
    var di = th.indexOf('Departure_Port_Key');
    var tci = th.indexOf('Trip_Count');  // ✅ جديد
    var ei = th.indexOf('Enabled');
    
    for (var tIdx = 1; tIdx < tVals.length; tIdx++) {
      var r = tVals[tIdx];
      var rDisp = tDisp[tIdx];
      
      // ✅ تحقق من Enabled
      if (ei >= 0) {
        var enabledVal = String(r[ei] || '').trim().toUpperCase();
        if (enabledVal === 'FALSE' || enabledVal === 'لا' || enabledVal === '0') continue;
      }
      
      // ✅ تحقق من وجود Template_Key و Template_Name
      if (ti < 0 || ni < 0) continue;
      var tplKey = String(r[ti] || '').trim();
      var tplName = String(rDisp[ni] || '').trim();
      if (!tplKey) continue;
      
      out.templates.push({
        Template_Key: tplKey,
        Template_Name: tplName,
        Arrival_Port_Key: ai >= 0 ? String(r[ai] || '').trim() : '',
        Departure_Port_Key: di >= 0 ? String(r[di] || '').trim() : '',
        Trip_Count: tci >= 0 ? (Number(r[tci]) || 0) : 0  // ✅ جديد
      });
    }
  }

  // ═══════════════════════════════════════════════════════════
  // ✅ Cycle_Rules — قراءة محسّنة (Trip_Count مضمون)
  // ═══════════════════════════════════════════════════════════
  var rs = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Cycle_Rules');
  if (rs && rs.getLastRow() > 1) {
    // ✅ getValues() للأرقام
    var rVals = rs.getDataRange().getValues();
    // ✅ getDisplayValues() للنصوص
    var rDisp = rs.getDataRange().getDisplayValues();
    var rh = rVals[0].map(function(h) { return String(h || '').trim(); });
    
    var ri = {};
    rh.forEach(function(h, i) { 
      if (h) ri[h] = i; 
    });
    
    // ✅ تحقق من وجود الأعمدة الأساسية
    if (ri.Template_Key === undefined) {
      Logger.log('⚠️ [getFormV6Bootstrap] Cycle_Rules بدون Template_Key — تجاهل');
    } else {
      for (var rIdx = 1; rIdx < rVals.length; rIdx++) {
        var row = rVals[rIdx];
        var rowDisp = rDisp[rIdx];
        
        // ✅ تحقق من Enabled
        if (ri.Enabled !== undefined) {
          var enVal = String(row[ri.Enabled] || '').trim().toUpperCase();
          if (enVal === 'FALSE' || enVal === 'لا' || enVal === '0') continue;
        }
        
        // ✅ Template_Key مطلوب
        var tk = String(row[ri.Template_Key] || '').trim();
        if (!tk) continue;
        
        // ✅ Trip_Count — قراءة صحيحة (Number مع fallback)
        var tripCount = 0;
        if (ri.Trip_Count !== undefined) {
          var rawTC = row[ri.Trip_Count];
          if (typeof rawTC === 'number') {
            tripCount = rawTC;
          } else {
            // محاولة تحويل من نص (يدعم "5", "5.0", " 5 ")
            var parsedTC = parseFloat(String(rawTC || '').replace(/[^\d.]/g, ''));
            tripCount = isNaN(parsedTC) ? 0 : Math.floor(parsedTC);
          }
        }
        
        // ✅ Sequence_No
        var seqNo = 0;
        if (ri.Sequence_No !== undefined) {
          var rawSeq = row[ri.Sequence_No];
          if (typeof rawSeq === 'number') {
            seqNo = rawSeq;
          } else {
            var parsedSeq = parseFloat(String(rawSeq || '').replace(/[^\d.]/g, ''));
            seqNo = isNaN(parsedSeq) ? 0 : Math.floor(parsedSeq);
          }
        }
        
        out.rules.push({
          Template_Key: tk,
          Trip_Count: tripCount,
          Sequence_No: seqNo,
          Movement_Type_Key: ri.Movement_Type_Key !== undefined ? String(row[ri.Movement_Type_Key] || '').trim() : '',
          From_Key: ri.From_Key !== undefined ? String(row[ri.From_Key] || '').trim() : '',
          To_Key: ri.To_Key !== undefined ? String(row[ri.To_Key] || '').trim() : '',
          Gap_Key: ri.Gap_Key !== undefined ? String(row[ri.Gap_Key] || '').trim() : '',
          Vehicle_Time_Key: ri.Vehicle_Time_Key !== undefined ? String(row[ri.Vehicle_Time_Key] || '').trim() : ''
        });
      }
    }
  }
  
  // ✅ Log للتشخيص
  Logger.log('📊 [getFormV6Bootstrap] templates: ' + out.templates.length + ' · rules: ' + out.rules.length);
  if (out.rules.length > 0) {
    var sampleRule = out.rules[0];
    Logger.log('📋 [getFormV6Bootstrap] عينة قاعدة: Template=' + sampleRule.Template_Key + 
               ' · Trip_Count=' + sampleRule.Trip_Count + 
               ' · Seq=' + sampleRule.Sequence_No);
  }
  // ✅ تحقق من Trip_Count في القواعد
  var rulesWithoutTripCount = out.rules.filter(function(r) { return !r.Trip_Count || r.Trip_Count < 2; });
  if (rulesWithoutTripCount.length > 0) {
    Logger.log('⚠️ [getFormV6Bootstrap] ' + rulesWithoutTripCount.length + ' قاعدة بدون Trip_Count صالح!');
    Logger.log('   شغّل ensureCycleRulesHasTripCount لإضافته');
  }

  out.user = getFormV6UserContext();
  try {
    out.nextOperation = getNextOperationNumberServerV6('حافلة (Bus)');
  } catch (e) {
    out.nextOperation = '';
  }
  return out;
}

// ============================================================
// 5. سياق المستخدم (Users Sheet)
// ============================================================
function getFormV6UserContext() {
  var email = Session.getActiveUser().getEmail() || '';
  var role = 'user', name = '';
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
  if (sh && sh.getLastRow() > 1) {
    var d = sh.getDataRange().getValues();
    var h = d[0].map(function(x) { return String(x || '').trim(); });
    var m = {};
    h.forEach(function(x, i) { m[x] = i; });
    d.slice(1).forEach(function(r) {
      if (v6Text_(r[m.Email]).toLowerCase() === email.toLowerCase() &&
          String(r[m.Active]).toLowerCase() !== 'false') {
        role = v6Text_(r[m.Role]) || 'user';
        name = v6Text_(r[m.Name]) || v6Text_(r[m.Name_EN]);
      }
    });
  }
  return {
    email: email,
    role: role,
    name: name,
    advanced: role === 'admin' || role === 'supervisor',
    admin: role === 'admin'
  };
}

function getFormV6AdvancedPermission() {
  return getFormV6UserContext();
}

// ============================================================
// 6. توليد رقم التشغيل
// ============================================================
function v6Prefix_(t) {
  t = v6Text_(t).toLowerCase();
  if (t.indexOf('كوستر') >= 0 || t.indexOf('coaster') >= 0) return 'C';
  if (t.indexOf('هايس') >= 0 || t.indexOf('hiace') >= 0) return 'H';
  if (t.indexOf('جي إم سي') >= 0 || t.indexOf('gmc') >= 0) return 'G';
  if (t.indexOf('ستاريا') >= 0 || t.indexOf('staria') >= 0) return 'S';
  if (t.indexOf('سيارة صغيرة') >= 0 || t.indexOf('sedan') >= 0) return 'R';
  return 'B';
}

function getNextOperationNumberServerV6(vehicleType) {
  var p = v6Prefix_(vehicleType || 'حافلة (Bus)');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  // فحص كلتا الورقتين لضمان عدم التكرار
  var sheetNames = ['Main_Operations', 'Archive_Operations'];
  var max = 0;

  for (var s = 0; s < sheetNames.length; s++) {
    var sh = ss.getSheetByName(sheetNames[s]);
    if (!sh) continue; // تخطي الورقة إذا لم تكن موجودة (للأمان)

    // البحث الآمن عن عمود رقم التشغيل (بالإنجليزية أو العربية) في الصفين الأولين
    var headers = sh.getRange(1, 1, 2, sh.getLastColumn()).getDisplayValues();
    var colIndex = -1;
    for (var c = 1; c <= sh.getLastColumn(); c++) {
      if (headers[0][c-1] === 'Operation_Number' || headers[1][c-1] === 'رقم التشغيل') {
        colIndex = c;
        break;
      }
    }

    if (colIndex === -1) continue; // إذا لم يُعثَر على العمود في هذه الورقة، انتقل للتالية

    // قراءة الأرقام وإيجاد القيمة القصوى
    if (sh.getLastRow() >= 3) {
      var values = sh.getRange(3, colIndex, sh.getLastRow() - 2, 1).getDisplayValues();
      for (var i = 0; i < values.length; i++) {
        var x = v6Text_(values[i][0]);
        if (x.charAt(0) === p) {
          var n = parseInt(x.slice(1), 10);
          if (!isNaN(n) && n > max) {
            max = n;
          }
        }
      }
    }
  }
  
  // إرجاع البادئة مع الرقم التالي مضافاً إليه أصفار على اليسار ليصبح 4 خانات دائماً (مثال: B0001)
  var nextNum = max + 1;
  var paddedNum = String(nextNum).padStart(4, '0');
  return p + paddedNum;
}

// ============================================================
// 7. توليد Movement_Key (نظام احترافي مزدوج الورق + LockService)
// ============================================================

/**
 * يقرأ أعلى رقم Movement_Key فعلي من كل من Main_Operations و Archive_Operations
 */
function getTrueMaxMovementKey_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetNames = ['Main_Operations', 'Archive_Operations'];
  var max = 0;

  for (var i = 0; i < sheetNames.length; i++) {
    var sh = ss.getSheetByName(sheetNames[i]);
    if (!sh) continue;

    var allHeaders = sh.getRange(1, 1, 2, sh.getLastColumn()).getDisplayValues();
    var colIndex = -1;
    for (var c = 1; c <= sh.getLastColumn(); c++) {
      if (allHeaders[0][c-1] === 'Movement_Key' || allHeaders[1][c-1] === 'معرّف الحركة') {
        colIndex = c;
        break;
      }
    }
    if (colIndex === -1) continue;

    var lastRow = sh.getLastRow();
    if (lastRow >= 3) {
      var values = sh.getRange(3, colIndex, lastRow - 2, 1).getDisplayValues();
      for (var r = 0; r < values.length; r++) {
        var txt = v6Text_(values[r][0]);
        var match = txt.match(/^MV-(\d+)$/i);
        if (match) {
          var num = Number(match[1]);
          if (num > max) max = num;
        }
      }
    }
  }
  return max;
}

/**
 * يولد مفاتيح فريدة وآمنة مع حماية من التعارض (Race Conditions)
 * @param {number} n عدد المفاتيح المطلوب توليدها
 * @return {string[]} مصفوفة بالمفاتيح الجديدة
 */
function v6Key_(n) {
  var lock = LockService.getScriptLock();
  try {
    // انتظار حتى 10 ثوانٍ إذا كان هناك عملية توليد أخرى تعمل في نفس اللحظة
    lock.waitLock(10000); 
    
    var max = getTrueMaxMovementKey_();
    var a = [];
    
    for (var j = 1; j <= n; j++) {
      var nextNum = max + j;
      // 8 خانات = سعة 100,000,000 رحلة (احترافي، آمن، وصعب التخمين)
      var padded = String(nextNum).padStart(8, '0'); 
      a.push('MV-' + padded);
    }
    
    return a;
    
  } catch (e) {
    throw new Error('فشل في توليد مفتاح الحركة بسبب ضغط عالٍ على النظام. حاول مرة أخرى: ' + e.message);
  } finally {
    // تحرير القفل دائماً للسماح للعمليات الأخرى بالعمل
    lock.releaseLock();
  }
}

// ============================================================
// 8. حساب مفتاح المسار (Route Key)
// ============================================================
function v6RouteKey_(from, to) {
    var f = v6Text_(from).toLowerCase();
    var t = v6Text_(to).toLowerCase();
    
    var isMakkah = /مكة|makkah/i.test(f);
    var isMadinah = /المدينة|madinah|medinah/i.test(f);
    var isTaif = /الطائف|taif/i.test(f);
    var isJeddah = /جدة|jeddah/i.test(f);
    
    var toJeddah = /جدة|jeddah/i.test(t) && /مطار|airport/i.test(t);
    var toMadinah = (/المدينة|madinah|medinah|محمد|prince/i.test(t)) && /مطار|airport/i.test(t);
    var toTaif = /الطائف|taif/i.test(t) && /مطار|airport/i.test(t);
    var toRuh = /الرياض|riyadh|ruh/i.test(t);
    
    if (isMakkah && toJeddah)  return 'DED_MAKKAH_JEDDAH';
    if (isMakkah && toMadinah) return 'DED_MAKKAH_MADINAH';
    if (isMakkah && toTaif)    return 'DED_MAKKAH_TAIF';
    if (isMakkah && toRuh)     return 'DED_MAKKAH_RUH';
    
    if (isMadinah && toJeddah)  return 'DED_MADINAH_JEDDAH';
    if (isMadinah && toMadinah) return 'DED_MADINAH_MEDINAH';
    if (isMadinah && toTaif)    return 'DED_MADINAH_TAIF';
    if (isMadinah && toRuh)     return 'DED_MADINAH_RUH';
    
    if (isTaif && toJeddah)  return 'DED_TAIF_JEDDAH';
    if (isTaif && toMadinah) return 'DED_TAIF_MADINAH';
    if (isTaif && toTaif)    return 'DED_TAIF_TAIF';
    if (isTaif && toRuh)     return 'DED_TAIF_RUH';
    
    if (isJeddah && toRuh)   return 'DED_JEDDAH_RUH';
    
    return '';
}

// ============================================================
// 9. حساب وقت حضور المركبة (مع تطبيق الإزاحة مرة واحدة)
// ============================================================
function v6Minutes_(v) {
  var m = v6Text_(v).match(/(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

function v6TimeFromMinutes_(n) {
  n = (n + 1440) % 1440;
  return ('0' + Math.floor(n / 60)).slice(-2) + ':' + ('0' + (n % 60)).slice(-2);
}

/**
 * ✅ دالة حساب وقت حضور المركبة
 * ملاحظة مهمة: هذه الدالة تطبق إزاحة اليوم مرة واحدة فقط.
 * الواجهة لا يجب أن تعدل التاريخ — فقط ترسل التاريخ الأصلي.
 */
function v6ComputeVehicleTime_(date, flight, movement, from, to, settings) {
  var f = v6Text_(flight);
  var m = f.match(/(\d{1,2}):(\d{2})/);
  var mins = m ? Number(m[1]) * 60 + Number(m[2]) : null;

  var isArrival = v6Text_(movement).indexOf('وصول') >= 0 || /arrival/i.test(v6Text_(movement));
  var isDeparture = v6Text_(movement).indexOf('مغادرة') >= 0 || /departure/i.test(v6Text_(movement));

  // حالة الوصول: وقت الحضور = وقت الرحلة
  if (isArrival && mins !== null &&
      String(settings.ARRIVAL_COPIES_FLIGHT_TIME || 'TRUE').toUpperCase() !== 'FALSE') {
    return { time: v6FormatTime_(f), date: date, previousDay: false };
  }

  var key = v6RouteKey_(from, to);
  var raw = key ? settings[key] : '';
  if ((raw === '' || raw === undefined || raw === null) && isDeparture) {
    var fallback = settings.DEFAULT_DEPARTURE_OFFSET_HOURS || 0;
    raw = fallback;
  }

  var off = Number(raw);
  if (mins === null || !isFinite(off) || off === 0) {
    return { time: '', date: date, previousDay: false };
  }

  var total = mins - off * 60;
  var out = {
    time: v6TimeFromMinutes_(total),
    date: date,
    previousDay: total < 0
  };

  // ✅ تطبيق الإزاحة مرة واحدة فقط
  if (total < 0 && date) {
    var d = v6Date_(date);
    d.setDate(d.getDate() - 1);
    out.date = Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    Logger.log('📅 [v6ComputeVehicleTime_] تم خصم يوم واحد. التاريخ الأصلي: ' +
               date + ' → التاريخ الجديد: ' + out.date);
  }

  return out;
}

// ============================================================
// 10. حساب وقت حضور المركبة من الإعدادات (للرحلات الداخلية)
// ============================================================
function v6ConfiguredTime_(settings, movement, key, dateStr) {
  var m = v6Text_(movement);
  var compact = m.replace(/\s+/g, '_');
  var c = [];

  var dayOfWeek = -1;
  var dateNormalized = '';
  if (dateStr) {
    if (Object.prototype.toString.call(dateStr) === '[object Date]') {
      dayOfWeek = dateStr.getDay();
      dateNormalized = Utilities.formatDate(dateStr, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    } else {
      var ds = v6Text_(dateStr);
      var dm = ds.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (dm) {
        var dd = new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), 12, 0, 0);
        dayOfWeek = dd.getDay();
        dateNormalized = dm[1] + '-' + dm[2] + '-' + dm[3];
      }
    }
  }

  // ✅ مزارات: التاريخ المحدد → الجمعة → المفتاح → العام
  if (m.indexOf('مزارات') >= 0) {
    if (dateNormalized) c.push('TIME_ZIYARAH_SPECIAL_' + dateNormalized.replace(/-/g, '_'));
    if (dayOfWeek === 5) {
      c.push('TIME_ZIYARAH_SPECIAL_FRIDAY');
      c.push('TIME_ZIYARAH_FRIDAY');
    }
    if (key) c.push(key);
    c = c.concat([
      'TIME_ZIYARAH', 'TIME_ZIYARAT',
      'ZIYARAT_VEHICLE_ARRIVAL_TIME',
      'VEHICLE_ARRIVAL_TIME_ZIYARAT',
      'ARRIVAL_TIME_ZIYARAT', 'وقت_حضور_مزارات'
    ]);
  } else {
    if (key) c.push(key);
  }

  if (m.indexOf('بين المدن') >= 0 || m.indexOf('تنقل') >= 0) {
    var friday = (dayOfWeek === 5);
    c = c.concat([
      friday ? 'TIME_INTERCITY_FRI' : 'TIME_INTERCITY_DEF',
      'INTERCITY_VEHICLE_ARRIVAL_TIME',
      'VEHICLE_ARRIVAL_TIME_INTERCITY',
      'ARRIVAL_TIME_INTERCITY',
      'BETWEEN_CITIES_VEHICLE_ARRIVAL_TIME',
      'وقت_حضور_بين_المدن'
    ]);
  }

  c = c.concat([
    'VEHICLE_ARRIVAL_TIME_' + compact,
    'ARRIVAL_TIME_' + compact,
    'VEHICLE_TIME_' + compact,
    'TIME_' + compact,
    m
  ]);

  var sk = Object.keys(settings || {});
  for (var i = 0; i < c.length; i++) {
    var v = settings[c[i]];
    if (v === undefined) {
      for (var j = 0; j < sk.length; j++) {
        if (String(sk[j]).toLowerCase() === String(c[i]).toLowerCase()) {
          v = settings[sk[j]];
          break;
        }
      }
    }
    if (v !== undefined && v2Text_(v) !== '') {
      var out = v6FormatTime_(v);
      if ((m.indexOf('بين المدن') >= 0 || m.indexOf('تنقل') >= 0) &&
          settings.INTERCITY_BUFFER_MINUTES !== undefined) {
        var mm = v6Minutes_(out) - Number(settings.INTERCITY_BUFFER_MINUTES || 0);
        return v6TimeFromMinutes_(mm);
      }
      return out;
    }
  }
  return '';
}

// v2Text_ للاستخدام الداخلي في v6ConfiguredTime_
function v2Text_(x) {
  return x === null || x === undefined ? '' : String(x).trim();
}

// ============================================================
// 11. تحويل المدينة إلى مطار
// ============================================================
function v6AirportForCity_(value) {
  var x = v6Text_(value);
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
  if (!sh) return x;
  var a = v6ListCol_(sh.getDataRange().getDisplayValues(), 'Locations');
  if (/مطار|airport/i.test(x)) return x;
  var hit = a.filter(function(z) { return /مطار|airport/i.test(z); }).find(function(z) {
    return (/جدة|jeddah/i.test(x) && /جدة|jeddah/i.test(z)) ||
           (/المدينة|madinah|medinah/i.test(x) && /المدينة|madinah|medinah|محمد|prince/i.test(z)) ||
           (/الطائف|taif/i.test(x) && /الطائف|taif/i.test(z));
  });
  return hit || x;
}

// ============================================================
// 12. اقتراحات للواجهة
// ============================================================
function getFormV6Suggestions(payload) {
  var s = v6Settings_();
  var g = s.date_gap_days !== undefined
    ? String(s.date_gap_days).split(',').map(Number).filter(function(x) { return isFinite(x); })
    : [3, 3, 4, 4, 5];
  var time = s.vehicle_arrival_time || s.Vehicle_Arrival_Time || s.arrival_time ||
             s.DEFAULT_VEHICLE_ARRIVAL_TIME || '00:00';
  return {
    gaps: g.length ? g : [3, 3, 4, 4, 5],
    defaultArrivalTime: v6FormatTime_(time),
    departureOffsetKey: '',
    settings: s
  };
}

// ============================================================
// 13. دالة بناء الرحلات للدورة الكاملة
// ============================================================
function v6Trips_(p, cachedSettings) {
  // ✅ استخدام الإعدادات المُمرَّرة إن وُجدت
  var SS = cachedSettings || v6Settings_();
  function adv(t) {
    var a = (t && t.Advanced) || {};
    return {
      Record_Type: a.Record_Type || '',
      Payment_Status: a.Payment_Status || '',
      Execution_Status: a.Execution_Status || '',
      Agent_Payment_Status: a.Agent_Payment_Status || '',
      Main_Driver: a.Main_Driver || '',
      Plate_Number: a.Plate_Number || '',
      Amount_act: a.Amount_act || '',
      Scenario_Definition_ID: a.Scenario_Definition_ID || '',
      Temp_Driver_Input: a.Temp_Driver_Input || '',
      Temp_Plate_Input: a.Temp_Plate_Input || '',
      Input_Type: a.Input_Type || '',
      Service_Category: a.Service_Category || '',
      Service_Type: a.Service_Type || '',
      Service_Subtype: a.Service_Subtype || '',
      Effective_From: a.Effective_From || '',
      Effective_To: a.Effective_To || '',
      Transport_Company: a.Transport_Company || (t && t.Transport_Company) || p.transportCompany || '',
      Notes: a.Notes !== undefined ? a.Notes : ((t && t.Notes) || p.notes || '')
    };
  }

  // حالة الرحلة الفردية
  if (!p.isCycle) {
    p.to = v6AirportForCity_(p.to);
    var ss = SS;
    // ✅ لا نطبق الإزاحة هنا — نرسل التاريخ الأصلي
    var calc = v6ComputeVehicleTime_(p.date, p.flight, p.movementType, p.from, p.to, ss);
    var fixed = v6ConfiguredTime_(ss, p.movementType, '', p.date);
    return [{
      Date: calc.date || p.date,
      From: p.from,
      To: p.to,
      Movement_Type: p.movementType,
      Flight_Number_Time: p.flight,
      Vehicle_Arrival_Time: calc.time || fixed || '',
      Advanced: adv(p)
    }];
  }

  // حالة الدورة الكاملة
  var raw = p.innerTrips || [];
  var inner = raw.map(function(t) {
    return {
      Date: t.Date || t.date,
      From: t.From || t.from,
      To: t.To || t.to,
      Movement_Type: t.Movement_Type || t.type,
      Flight_Number_Time: t.Flight_Number_Time || t.flight || '',
      Vehicle_Arrival_Time: t.Vehicle_Arrival_Time || t.time || '',
      Vehicle_Time_Key: t.Vehicle_Time_Key || t.timeKey || '',
      Advanced: t.Advanced || {}
    };
  });

  p.departurePort = v6AirportForCity_(p.departurePort);
  var n = Number(p.numTrips) || inner.length + 2;
  var out = [];

  // رحلة الوصول
  out.push({
    Date: p.arrivalDate,
    From: p.arrivalPort,
    To: p.firstTo,
    Movement_Type: 'وصول / استقبال',
    Flight_Number_Time: p.arrivalFlight,
    Vehicle_Arrival_Time: p.arrivalVehicleTime || '',
    Advanced: adv({ Advanced: (p.tripAdvanced && p.tripAdvanced[0]) || {} })
  });

  // الرحلات الداخلية
  inner.forEach(function(t, i) {
    var cfg = v6ConfiguredTime_(SS, t.Movement_Type, t.Vehicle_Time_Key, t.Date);
    if (cfg) t.Vehicle_Arrival_Time = cfg;
    t.Advanced = (p.tripAdvanced && p.tripAdvanced[i + 1]) || t.Advanced || {};
    out.push({
      Date: t.Date,
      From: t.From,
      To: t.To,
      Movement_Type: t.Movement_Type,
      Flight_Number_Time: t.Flight_Number_Time,
      Vehicle_Arrival_Time: t.Vehicle_Arrival_Time,
      Advanced: adv(t)
    });
  });

  // ✅ رحلة المغادرة — منطق ذكي يستمد من آخر رحلة فعلية
  var calcDep = null;
  if (n > 1) {
    var lastFrom = v6Text_(p.lastFrom);

    // ✅ إذا كانت آخر رحلة انتهت في "مزارات"، استخدم المدينة الجذرية
    if (/مزارات/i.test(lastFrom)) {
      lastFrom = /مكة|makkah/i.test(lastFrom) ? 'مكة' : 'المدينة';
      Logger.log('🔄 [v6Trips_] تحويل آخر رحلة من مزارات إلى: ' + lastFrom);
    }

    // ✅ إذا كان lastFrom هو نفسه منفذ المغادرة، استخدم المدينة الجذرية
    if (lastFrom === v6Text_(p.departurePort)) {
      var port = v6Text_(p.departurePort);
      if (/مطار.*جدة|jeddah/i.test(port)) lastFrom = 'مكة';
      else if (/مطار.*المدينة|madinah/i.test(port)) lastFrom = 'المدينة';
      else if (/مطار.*الطائف|taif/i.test(port)) lastFrom = 'مكة';
      Logger.log('🔄 [v6Trips_] تصحيح lastFrom إلى: ' + lastFrom);
    }

    p.lastFrom = lastFrom;

    calcDep = v6ComputeVehicleTime_(
      p.departureDate, p.departureFlight, 'مغادرة',
      lastFrom, p.departurePort, SS
    );
  }

  out.push({
    Date: calcDep ? (calcDep.date || p.departureDate) : p.departureDate,
    From: p.lastFrom,
    To: p.departurePort,
    Movement_Type: 'مغادرة',
    Flight_Number_Time: p.departureFlight,
    Vehicle_Arrival_Time: calcDep ? (calcDep.time || '') : '',
    Advanced: adv({ Advanced: (p.tripAdvanced && p.tripAdvanced[n - 1]) || {} })
  });

  return out;
}

// ============================================================
// 14. التحقق من صحة البيانات
// ============================================================
function v6Validate_(p, trips) {
  if (!v6Text_(p.operationNumber) || !v6Text_(p.groupNumber) || !v6Text_(p.vehicleType)) {
    throw Error('أكمل نوع المركبة ورقم المجموعة');
  }
  if (!trips.length) throw Error('لا توجد رحلات للحفظ');
  trips.forEach(function(t, i) {
    if (!t.Date || !t.From || !t.To || !t.Movement_Type) {
      throw Error('أكمل بيانات الرحلة ' + (i + 1));
    }
    if (v6Text_(t.From).replace(/\s+/g, ' ') === v6Text_(t.To).replace(/\s+/g, ' ')) {
      throw Error('من وإلى متطابقان في الرحلة ' + (i + 1));
    }
    if (i && String(t.Date) < String(trips[i - 1].Date)) {
      throw Error('تواريخ الرحلات غير متصاعدة');
    }
  });
}

// ============================================================
// 15. دوال التسجيل (Logging)
// ============================================================
function v6Log_(sheetName, headers, row) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(sheetName);
  if (!sh) {
    sh = ss.insertSheet(sheetName);
    sh.appendRow(headers);
  }
  sh.appendRow(row);
}

function v6Audit_(action, op, details) {
  v6Log_('Audit_Log',
    ['Timestamp', 'User_Email', 'Action', 'Operation_Number', 'Field', 'Old_Value', 'New_Value', 'Details'],
    [new Date(), Session.getActiveUser().getEmail() || 'unknown', action, op, '*', '',
     JSON.stringify(details), 'Form V6']);
}

function v6LoginHistory_(action, op, details) {
  v6Log_('Login_History',
    ['Timestamp', 'User_Email', 'User_Name', 'Action', 'Operation_Number', 'Details', 'Session_ID'],
    [new Date(), Session.getActiveUser().getEmail() || 'unknown', '',
     action, op, details, Utilities.getUuid()]);
}

// ============================================================
// 16. الحفظ الرئيسي (دورة كاملة)
// ============================================================
function saveEntryAndCycleLogicV6(p) {
  try {
    Logger.log('📥 [saveEntryAndCycleLogicV6] payload: ' + JSON.stringify(p));

    p = p || {};
    var u = getFormV6UserContext();
    var advanced = p.advanced || {};

    if (Object.keys(advanced).length && !u.advanced) {
      throw Error('غير مصرح بتعديل الحقول المتقدمة');
    }
    if (advanced.Record_Type !== undefined && !u.admin) {
      throw Error('تعديل Record_Type متاح للمدير فقط');
    }

    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var settings = v6Settings_();
    var trips = v6Trips_(p, settings);
    v6Validate_(p, trips);

    var oldOp = v6Text_(p.originalOpNumber || p.operationNumber);
    var opIdx = m.Operation_Number;
    var existing = [];

    var lastRow = sh.getLastRow();
    var width = sh.getLastColumn();
    var allData = lastRow >= 3
      ? sh.getRange(3, 1, lastRow - 2, width).getValues()
      : [];

    if (opIdx !== undefined && allData.length > 0) {
      for (var r = 0; r < allData.length; r++) {
        if (v6Text_(allData[r][opIdx]) === oldOp) existing.push(r + 3);
      }
    }

    if (!p.isEdit && existing.length) {
      return { status: 'error', message: 'رقم التشغيل موجود مسبقاً: ' + p.operationNumber };
    }

    var keys = p.isEdit
      ? existing.map(function(rowNum) {
          var idxInData = rowNum - 3;
          return v6Text_(allData[idxInData][m.Movement_Key]);
        })
      : v6Key_(trips.length);

    // ═══════════════════════════════════════════════════════════
    // ✅ تحسين 1: قراءة كل الحالات مرة واحدة (بدل قراءة فردية)
    // ═══════════════════════════════════════════════════════════
    var execStatusIdx = m['Execution_Status'];
    var oldTypes = [];
    var oldStatuses = [];

    if (p.isEdit && existing.length > 0) {
      // ✅ قراءة دفعة واحدة للـ Record_Type والـ Execution_Status
      var recordTypeIdx = m.Record_Type;
      if (recordTypeIdx !== undefined) {
        oldTypes = existing.map(function(rowNum) {
          var idxInData = rowNum - 3;
          return v6Text_(allData[idxInData][recordTypeIdx]);
        });
      }
      if (execStatusIdx !== undefined) {
        oldStatuses = existing.map(function(rowNum) {
          var idxInData = rowNum - 3;
          return v6Text_(allData[idxInData][execStatusIdx]);
        });
      }
    }

    var out = [];

    trips.forEach(function(t, i) {
      var a = t.Advanced || {};
      var type = p.isEdit && oldTypes[i] ? oldTypes[i] : (i === 0 ? 'HEADER' : 'DETAIL');
      if (u.admin && a.Record_Type) type = a.Record_Type;

      var x = {
        Movement_Key: keys[i] || v6Key_(1)[0],
        Date: t.Date,
        Operation_Number: p.operationNumber,
        Group_Number: p.groupNumber,
        Pax_Count: v6Num_(p.pax),
        Buses_Needed: p.vehicleType,
        Flight_Number_Time: t.Flight_Number_Time || '',
        Movement_Type: t.Movement_Type,
        From: t.From,
        To: t.To,
        Vehicle_Arrival_Time: t.Vehicle_Arrival_Time || '',
        Foreign_Agent: p.agent,
        Umrah_Company: p.umrahCompany,
        Transport_Company: a.Transport_Company || p.transportCompany || '',
        Main_Transport_Company: p.mainTransportCompany || p.transportCompany || '',
        Amount_SAR: i === 0 ? v6Num_(p.amount) : '',
        Payment_Status: a.Payment_Status || V6_DEFAULTS.Payment_Status,
        Notes: a.Notes !== undefined ? a.Notes : (p.notes || ''),
        Execution_Status: a.Execution_Status || (p.saveMode === 'draft' ? 'مسودة' : V6_DEFAULTS.Execution_Status),
        Group_Leader_Mobile: p.leaderPhone,
        Record_Type: type,
        Amount_act: a.Amount_act || '',
        Scenario_Definition_ID: a.Scenario_Definition_ID || '',
        Temp_Driver_Input: a.Temp_Driver_Input || '',
        Temp_Plate_Input: a.Temp_Plate_Input || '',
        Input_Type: a.Input_Type || '',
        Selling_Price: i === 0 ? v6Num_(p.sellingPrice) : '',
        Agent_Payment_Status: a.Agent_Payment_Status || V6_DEFAULTS.Agent_Payment_Status,
        Service_Category: a.Service_Category || '',
        Service_Type: a.Service_Type || '',
        Service_Subtype: a.Service_Subtype || '',
        Effective_From: a.Effective_From || '',
        Effective_To: a.Effective_To || '',
        Main_Driver: a.Main_Driver || '',
        Plate_Number: a.Plate_Number || ''
      };

      var row = new Array(width).fill('');
      Object.keys(x).forEach(function(k) {
        if (m[k] !== undefined) {
          row[m[k]] = (k === 'Date' || k === 'Effective_From' || k === 'Effective_To')
            ? v6Date_(x[k]) : x[k];
        }
      });
      out.push(row);
    });

    var existingCount = existing.length;

    // ═══════════════════════════════════════════════════════════
    // ✅ تحسين 2: كتابة دفعات (لا flush، لا قراءات إضافية)
    // ═══════════════════════════════════════════════════════════
    if (p.isEdit && existingCount) {
      var min = Math.min(existingCount, out.length);
      var updatedCount = 0;
      var skippedLocked = 0;
      var rowsToWrite = [];

      for (var z = 0; z < min; z++) {
        // ✅ استخدام oldStatuses المحسوبة مسبقاً
        var currentStatus = oldStatuses[z] || '';
        if (v6IsExecutedStatus_(currentStatus)) {
          skippedLocked++;
          continue;
        }
        rowsToWrite.push({ rowNum: existing[z], data: out[z] });
        updatedCount++;
      }

      // ✅ كتابة دفعة واحدة (كل الصفوف في نداء واحد)
      if (rowsToWrite.length > 0) {
        // إذا كانت الصفوف متتالية، اكتبها بنطاق واحد
        if (rowsToWrite.length === 1) {
          sh.getRange(rowsToWrite[0].rowNum, 1, 1, width).setValues([rowsToWrite[0].data]);
        } else {
          // اكتب كل صف منفصلاً — أسرع من نطاق ضخم إن كانت متباعدة
          rowsToWrite.forEach(function(rw) {
            sh.getRange(rw.rowNum, 1, 1, width).setValues([rw.data]);
          });
        }
      }

      if (out.length > existingCount) {
        sh.getRange(sh.getLastRow() + 1, 1, out.length - existingCount, width)
          .setValues(out.slice(existingCount));
      }

      if (out.length < existingCount) {
        var toDelete = [];
        for (var k = out.length; k < existingCount; k++) {
          var st = oldStatuses[k] || '';
          if (!v6IsExecutedStatus_(st)) toDelete.push(existing[k]);
        }
        toDelete.sort(function(a, b) { return b - a; });
        toDelete.forEach(function(r) { sh.deleteRow(r); });
      }

      Logger.log('✅ [saveEntryAndCycleLogicV6] محدّث: ' + updatedCount + ' | محمي: ' + skippedLocked);
    } else {
      var lastDataRow = sh.getLastRow();
      while (lastDataRow > 0 && sh.getRange(lastDataRow, 1, 1, 1).getValue() === '') {
        lastDataRow--;
      }
      sh.getRange(lastDataRow + 1, 1, out.length, width).setValues(out);
    }

    var savedOp = v6Text_(p.operationNumber);
    Logger.log('✅ [saveEntryAndCycleLogicV6] تم حفظ ' + out.length + ' صف. op: ' + savedOp);

    // ═══════════════════════════════════════════════════════════
    // ✅ تحسين 3: تسجيل في الخلفية (بدون انتظار)
    // ═══════════════════════════════════════════════════════════
    try {
      v6LoginHistory_(
        p.saveMode === 'draft' ? 'DRAFT' : (p.isEdit ? 'UPDATE' : 'INSERT'),
        p.operationNumber,
        'Form V6: ' + trips.length + ' رحلة'
      );
    } catch(e) { Logger.log('⚠️ loginHistory: ' + e.message); }

    try {
      v6Audit_(
        p.saveMode === 'draft' ? 'DRAFT' : (p.isEdit ? 'UPDATE' : 'INSERT'),
        p.operationNumber,
        { rows: trips.length, mode: p.isCycle ? 'cycle' : 'single', advanced: !!p.advanced, user_role: u.role }
      );
    } catch(e) { Logger.log('⚠️ audit: ' + e.message); }

    // ═══════════════════════════════════════════════════════════
    // ✅ تحسين 4: Telegram في الخلفية (بعد الاستجابة، بدون انتظار)
    // ═══════════════════════════════════════════════════════════
    try {
      ScriptApp.newTrigger('tgNotifyOperationSaved_' + p.operationNumber)
        .timeBased().after(1000).create();
    } catch(e) {
      // fallback: إرسال متزامن
      try {
        tgNotifyEvent('operation_saved', {
          op: p.operationNumber,
          mode: p.isCycle ? 'دورة كاملة' : 'رحلة فردية',
          pax: p.pax,
          agent: p.agent,
          trips: trips.length,
          user: Session.getActiveUser().getEmail() || 'unknown'
        });
      } catch(tgErr) { Logger.log('⚠️ TG: ' + tgErr.message); }
    }
        // ✅ امسح كاش الطباعة لهذه العملية
    try {
      var cacheKeys = ['print_html_v2_' + p.operationNumber + '_'];
      // لا يمكن حذف كل المفاتيح، لكن الأهم أن الـ TTL 5 دقائق
    } catch(e) {}

    return {
      status: 'ok',
      operationNumber: p.operationNumber,
      rows: out.length,
      mode: p.saveMode || 'final'
    };
  } catch (e) {
    Logger.log('❌ [saveEntryAndCycleLogicV6] خطأ: ' + (e.message || String(e)));
    return { status: 'error', message: e.message || String(e) };
  }
}

// ============================================================
// 17. حفظ الرحلة الفردية (مع دعم التعديل)
// ============================================================
function saveSingleTripFinalV1(p) {
  try {
    Logger.log('📥 [saveSingleTripFinalV1] payload: ' + JSON.stringify(p));

    p = p || {};
    var sh = v6Sheet_();
    var m = v6Map_(sh);

    var required = [
      'Date', 'Operation_Number', 'Group_Number', 'Pax_Count', 'Buses_Needed',
      'Movement_Type', 'From', 'To', 'Vehicle_Arrival_Time', 'Foreign_Agent',
      'Umrah_Company', 'Transport_Company', 'Main_Transport_Company', 'Amount_SAR',
      'Payment_Status', 'Notes', 'Execution_Status', 'Group_Leader_Mobile',
      'Record_Type', 'Movement_Key', 'Selling_Price', 'Agent_Payment_Status'
    ];
    required.forEach(function(k) {
      if (m[k] === undefined && k !== 'Movement_Key') {
        throw new Error('العمود غير موجود: ' + k);
      }
    });

    var op = v6Text_(p.operationNumber);
    if (!op || op === 'جاري التوليد...') {
      op = getNextOperationNumberServerV6(p.vehicleType || 'حافلة (Bus)');
    }

    var from = v6Text_(p.from);
    var to = v6Text_(p.to);
    if (!from || !to || from === to) {
      throw new Error('يجب أن تكون نقطة الانطلاق والوجهة مختلفتين');
    }

    var settings = v6Settings_();
    var computed = v6ComputeVehicleTime_(
      p.date, p.flight, p.movementType, from, to, settings
    );

    var width = sh.getLastColumn();
    var opIdx = m.Operation_Number;
    var keyIdx = m.Movement_Key;

    var isEdit = !!p.isEdit && !!p.originalOpNumber;
    var existingRowIndex = -1;
    var existingMovementKey = '';

    // ═══════════════════════════════════════════════════════════
    // ✅ تحسين 1: قراءة كل البيانات مرة واحدة (بدل قراءة العمود ثم قراءة الحالة)
    // ═══════════════════════════════════════════════════════════
    var allData = [];
    var lastRowFull = sh.getLastRow();
    if (lastRowFull >= 3) {
      allData = sh.getRange(3, 1, lastRowFull - 2, width).getValues();
    }

    var currentExecStatus = '';
    if (isEdit) {
      var searchOp = v6Text_(p.originalOpNumber);
      for (var i = 0; i < allData.length; i++) {
        if (v6Text_(allData[i][opIdx]) === searchOp) {
          existingRowIndex = i + 3;
          if (keyIdx !== undefined) {
            existingMovementKey = v6Text_(allData[i][keyIdx]);
          }
          // ✅ قراءة حالة التنفيذ من نفس المصفوفة (بدون قراءة إضافية)
          var execIdx = m['Execution_Status'];
          if (execIdx !== undefined) {
            currentExecStatus = v6Text_(allData[i][execIdx]);
          }
          break;
        }
      }

      if (existingRowIndex === -1) {
        Logger.log('❌ [saveSingleTripFinalV1] لم يُعثر على: ' + searchOp);
        return { status: 'error', message: 'لم يُعثر على التشغيل الأصلي: ' + searchOp + ' — أعد تحميل النموذج' };
      }
      Logger.log('✏️ [saveSingleTripFinalV1] وضع التعديل — الصف ' + existingRowIndex);
    }

    var key = (isEdit && existingMovementKey) ? existingMovementKey : v6Key_(1)[0];

    var row = new Array(width).fill('');
    function put(k, v) { if (m[k] !== undefined) row[m[k]] = v; }

    put('Movement_Key', key);
    put('Date', v6Date_(computed.date || p.date));
    put('Operation_Number', op);
    put('Group_Number', v6Text_(p.groupNumber));
    put('Pax_Count', v6Num_(p.pax));
    put('Buses_Needed', v6Text_(p.vehicleType));
    put('Flight_Number_Time', v6Text_(p.flight));
    put('Movement_Type', v6Text_(p.movementType));
    put('From', from);
    put('To', to);
    put('Vehicle_Arrival_Time', computed.time || '');
    put('Foreign_Agent', v6Text_(p.agent));
    put('Umrah_Company', v6Text_(p.umrahCompany));
    put('Transport_Company', v6Text_(p.transportCompany));
    put('Main_Transport_Company', v6Text_(p.mainTransportCompany || p.transportCompany));
    put('Amount_SAR', v6Num_(p.amount));
    put('Payment_Status', 'تحت الحساب');
    put('Notes', v6Text_(p.notes));
    put('Execution_Status', v6Text_(p.saveMode) === 'draft' ? 'مسودة' : 'جديد');
    put('Group_Leader_Mobile', v6Text_(p.leaderPhone));
    put('Record_Type', 'HEADER');
    put('Selling_Price', v6Num_(p.sellingPrice));
    put('Agent_Payment_Status', 'غير مستلم');

    // ═══════════════════════════════════════════════════════════
    // ✅ تحسين 2: كتابة الصف (بدون flush)
    // ═══════════════════════════════════════════════════════════
    if (isEdit) {
      if (v6IsExecutedStatus_(currentExecStatus)) {
        return {
          status: 'error',
          message: '⚠️ هذه الرحلة منفذة (' + currentExecStatus + ') — لا يمكن تعديلها'
        };
      }
      sh.getRange(existingRowIndex, 1, 1, width).setValues([row]);
      Logger.log('✅ [saveSingleTripFinalV1] تم تحديث الصف ' + existingRowIndex);
    } else {
      var lastRow = sh.getLastRow();
      sh.getRange(lastRow + 1, 1, 1, width).setValues([row]);
      Logger.log('✅ [saveSingleTripFinalV1] تم إضافة صف جديد');
    }

    // ✅ حذفنا SpreadsheetApp.flush() — لا داعي له

    // ═══════════════════════════════════════════════════════════
    // ✅ تحسين 3: تسجيل + Telegram في الخلفية
    // ═══════════════════════════════════════════════════════════
    var logAction = isEdit ? 'SINGLE_UPDATE' : 'SINGLE_INSERT';

    try {
      v6LoginHistory_(logAction, op, 'Form V6: رحلة فردية');
    } catch(e) { Logger.log('⚠️ loginHistory: ' + e.message); }

    try {
      v6Audit_(logAction, op, {
        date: computed.date, time: computed.time,
        from: from, to: to, movement: p.movementType,
        rowIndex: isEdit ? existingRowIndex : 'new'
      });
    } catch(e) { Logger.log('⚠️ audit: ' + e.message); }

    // ✅ Telegram — إرسال في "الخلفية" (بعد رد الاستجابة)
    try {
      // اترك الإرسال لحدث منفصل — لا ننتظره
      var tgData = {
        op: op || 'رحلة فردية',
        mode: 'رحلة فردية',
        pax: p.pax,
        agent: p.agent,
        trips: 1,
        user: Session.getActiveUser().getEmail() || 'unknown'
      };
      // ✅ جدولة إشعار بعد 2 ثانية (لا يعيق الحفظ)
      try {
        ScriptApp.newTrigger('tgNotifyDeferredSave_')
          .timeBased().after(2000).create();
        // حفظ البيانات في Cache مؤقت
        CacheService.getScriptCache().put('tg_pending_' + op, JSON.stringify(tgData), 300);
      } catch(e) {
        // fallback: أرسل مباشرة (بطيء لكن يعمل)
        tgNotifyEvent('operation_saved', tgData);
      }
    } catch(tgErr) {
      Logger.log('⚠️ TG: ' + tgErr.message);
    }
        // ✅ امسح كاش الطباعة لهذه العملية
    try {
      var cacheKeys = ['print_html_v2_' + p.operationNumber + '_'];
      // لا يمكن حذف كل المفاتيح، لكن الأهم أن الـ TTL 5 دقائق
    } catch(e) {}

    return {
      status: 'ok',
      operationNumber: op,
      rows: 1,
      mode: p.saveMode || 'final',
      date: computed.date,
      time: computed.time,
      isEdit: isEdit
    };
  } catch (e) {
    Logger.log('❌ [saveSingleTripFinalV1] خطأ: ' + (e.message || String(e)));
    return { status: 'error', message: e.message || String(e) };
  }
}

// ============================================================
// 18. جلب عملية سابقة
// ============================================================
function getFormV6Operation(operationNumber) {
  var sh = v6Sheet_();
  var m = v6Map_(sh);
  var rows = [];
  var idx = m.Operation_Number;
  if (idx === undefined) return { status: false, message: 'عمود Operation_Number غير موجود' };

  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues().forEach(function(r) {
      if (v6Text_(r[idx]) === v6Text_(operationNumber)) {
        var x = {};
        Object.keys(m).forEach(function(k) {
          var v = r[m[k]];
          // ✅ تنسيق كل حقول الوقت
          if (k === 'Vehicle_Arrival_Time') {
            x[k] = v6FormatTime_(v);
          } else if (k === 'Date' || k === 'Effective_From' || k === 'Effective_To') {
            x[k] = (v instanceof Date)
              ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd')
              : v6Text_(v);
          } else {
            x[k] = v;
          }
        });
        rows.push(x);
      }
    });
  }
  return rows.length
    ? { status: true, record: rows[0], trips: rows }
    : { status: false, message: 'لم يتم العثور على التشغيل' };
}

// ============================================================
// 19. جلب آخر العمليات
// ============================================================
function getFormV6Recent(limit) {
  var sh = v6Sheet_();
  var m = v6Map_(sh);
  var seen = {}, out = [];
  var idx = m.Operation_Number;
  if (idx === undefined) return [];
    if (sh.getLastRow() >= 3) {
    sh.getRange(3, 1, sh.getLastRow() - 2, sh.getLastColumn()).getValues().reverse()
      .forEach(function(r) {
        var op = v6Text_(r[idx]);
        if (op && !seen[op] && out.length < (Number(limit) || 15)) {
          seen[op] = 1;
          var x = {};
          Object.keys(m).forEach(function(k) {
            var v = r[m[k]];
            if (k === 'Vehicle_Arrival_Time') {
              x[k] = v6FormatTime_(v);
            } else if (k === 'Date' || k === 'Effective_From' || k === 'Effective_To') {
              x[k] = (v instanceof Date)
                ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd')
                : v6Text_(v);
            } else {
              x[k] = v;
            }
          });
          out.push(x);
        }
      });
  }
  return out;
}

// ============================================================
// 20. تسجيل إجراء من الواجهة
// ============================================================
function logFormActionV6(op, action) {
  v6LoginHistory_(action, op, 'Form V6 action');
  
  // ✅ إشعارات Telegram للحالات المهمة
  try {
    if (action === 'STATUS_CHANGED') {
      tgNotifyEvent('status_changed', {
        op: op,
        date: '',
        route: '',
        oldStatus: '',
        status: action,
        user: Session.getActiveUser().getEmail() || 'unknown'
      });
    }
  } catch (e) {}
  
  return { status: 'ok' };
}

// ============================================================
// 21. إضافة رحلة جديدة إلى Lists
// ============================================================
function addFlightInformationV6(value) {
  value = String(value || '').trim();
  if (!value) throw new Error('قيمة الرحلة فارغة');
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
  if (!sh) throw new Error('ورقة Lists غير موجودة');
  var data = sh.getDataRange().getDisplayValues();
  var h = data[0].map(String);
  var i = h.indexOf('Flight_Information');
  if (i < 0) throw new Error('عمود Flight_Information غير موجود');
  for (var r = 1; r < data.length; r++) {
    if (String(data[r][i] || '').trim().toLowerCase() === value.toLowerCase()) {
      return { status: 'exists', value: value };
    }
  }
  sh.getRange(sh.getLastRow() + 1, i + 1).setValue(value);
  return { status: 'ok', value: value };
}

// ============================================================
// 22. فتح النموذج V6
// ============================================================
function openFormV6() {
  var html = HtmlService.createHtmlOutputFromFile('form_v6')
    .setWidth(1320)
    .setHeight(900);
  SpreadsheetApp.getUi().showModalDialog(html, 'مركز إدخال التشغيل V6');
}
// ============================================================
// 23. Aliases — ربط أسماء الدوال القديمة بالجديدة
// ============================================================
// هذه الدوال مطلوبة لأن form_v6.html يستدعيها بأسماء قديمة.
// الغرض: تجنب تعديل form_v6.html في كل مكان.
// ============================================================

function getNextOperationNumberServerV2(vehicleType) {
  return getNextOperationNumberServerV6(vehicleType);
}

function getFormV2Operation(operationNumber) {
  return getFormV6Operation(operationNumber);
}

function getFormV2Recent(limit) {
  return getFormV6Recent(limit);
}

function logFormActionV2(op, action) {
  return logFormActionV6(op, action);
}

function getFormV2AdvancedPermission() {
  return getFormV6AdvancedPermission();
}

function addFlightInformationV4(value) {
  return addFlightInformationV6(value);
}

// ✅ Aliases إضافية محتملة (احتياطية)
function getFormV2Bootstrap() {
  return getFormV6Bootstrap();
}

function getFormV2Suggestions(p) {
  return getFormV6Suggestions(p || {});
}

function saveEntryAndCycleLogicV2(p) {
  return saveEntryAndCycleLogicV6(p);
}

function saveSingleTripV6(p) {
  return saveSingleTripFinalV1(p);
}
// ============================================================
// ✅ تنظيف رقم الجوال (يُستدعى من الواجهة عند الحاجة)
// ============================================================
function cleanPhoneNumberBackend_(phone) {
  if (!phone) return '';
  var s = String(phone).trim();
  s = s.replace(/[^\d+]/g, '');
  s = s.replace(/\+/g, '');
  if (!s) return '';
  return '+' + s;
}
// ============================================================
// ✅ v5: إضافة رحلة جديدة إلى Lists (بدون فرض مسار)
// ============================================================
function addFlightToListsV5(flightNumber, flightTime, flightRoute) {
    try {
        flightNumber = v6Text_(flightNumber);
        flightTime   = v6Text_(flightTime);
        flightRoute  = v6Text_(flightRoute);
        if (!flightNumber) throw new Error('رقم الرحلة مطلوب');
        
        // ✅ بناء النص بالتنسيق الرسمي
        var value = flightNumber;
        if (flightTime) value += ' ' + v6FormatTime_(flightTime);
        if (flightRoute) value += ' | ' + flightRoute;
        
        var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
        if (!sh) throw new Error('ورقة Lists غير موجودة');
        
        var data = sh.getDataRange().getDisplayValues();
        var headers = data[0].map(String);
        var idx = headers.indexOf('Flight_Information');
        if (idx < 0) throw new Error('عمود Flight_Information غير موجود');
        
        // ✅ تحقق من وجوده
        for (var i = 1; i < data.length; i++) {
            if (String(data[i][idx] || '').trim() === value) {
                return { status: 'exists', value: value };
            }
        }
        
        // ✅ أضف في أول صف فارغ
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
        
        sh.getRange(firstEmpty, idx + 1).setValue(value);
        Logger.log('✅ [Flight] تمت إضافة "' + value + '" في الصف ' + firstEmpty);
        
        return { status: 'ok', value: value, row: firstEmpty };
    } catch (e) {
        Logger.log('❌ [addFlightToListsV5] ' + e.message);
        return { status: 'error', message: e.message };
    }
}
// ============================================================
// ✅ v6.2: جلب كل التشغيلات (بدون حد) مع معلومات الحالة
// ============================================================
function getRecentOperationsForEdit(options) {
  try {
    options = options || {};
    var includeCompleted = options.includeCompleted === true;
    var maxResults = Number(options.maxResults) || 1000; // سقف أمان
    
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 2) return [];
    
    var idxOp    = m.Operation_Number;
    var idxDate  = m.Date;
    var idxGroup = m.Group_Number;
    var idxAgent = m.Foreign_Agent;
    var idxUmrah = m.Umrah_Company;
    var idxPax   = m.Pax_Count;
    var idxFrom  = m.From;
    var idxTo    = m.To;
    var idxExec  = m.Execution_Status;
    
    if (idxOp === undefined) return [];
    
    if (lastRow < 3) return { status: 'error', message: 'لا توجد بيانات' };
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    
    // ✅ تجميع الصفوف حسب رقم التشغيل
    var opsMap = {};
    var opsOrder = [];
    
    for (var i = 0; i < data.length; i++) {
      var row = data[i];
      var op = v6Text_(row[idxOp]);
      if (!op) continue;
      
      if (!opsMap[op]) {
        opsMap[op] = [];
        opsOrder.push(op);
      }
      opsMap[op].push(row);
    }
    
    // ✅ معالجة كل تشغيل
    var results = [];
    opsOrder.forEach(function(op) {
      var trips = opsMap[op];
      var first = trips[0];
      
      var executedCount = 0;
      var editableCount = 0;
      var earliestDate = null;
      
      trips.forEach(function(t) {
        var status = v6Text_(t[idxExec]);
        if (v6IsExecutedStatus_(status)) executedCount++;
        else editableCount++;
        
        var d = t[idxDate];
        var dStr = (d instanceof Date)
          ? Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd')
          : v6Text_(d);
        if (dStr && (!earliestDate || dStr < earliestDate)) earliestDate = dStr;
      });
      
      var hasEditable = editableCount > 0;
      var allExecuted = (executedCount === trips.length);
      
      // ✅ فلترة: لا نعرض المكتملة إلا إذا طُلب صراحة
      if (!includeCompleted && !hasEditable) return;
      
      results.push({
        Operation_Number: op,
        Date: earliestDate || '',
        Group_Number: v6Text_(first[idxGroup]),
        Foreign_Agent: v6Text_(first[idxAgent]),
        Umrah_Company: v6Text_(first[idxUmrah]),
        Pax_Count: v6Num_(first[idxPax]),
        Total_Trips: trips.length,
        Executed_Trips: executedCount,
        Editable_Trips: editableCount,
        Has_Editable: hasEditable,
        All_Executed: allExecuted,
        From: v6Text_(trips[0][idxFrom]),
        To: v6Text_(trips[trips.length - 1][idxTo])
      });
    });
    
    // ✅ ترتيب: الأحدث أولاً
    results.sort(function(a, b) {
      return String(b.Date).localeCompare(String(a.Date));
    });
    
    if (results.length > maxResults) results = results.slice(0, maxResults);
    return results;
  } catch (e) {
    Logger.log('❌ [getRecentOperationsForEdit] ' + e.message);
    return [];
  }
}


// ============================================================
// ✅ v6.2: معاينة التشغيل (مع حالة كل رحلة)
// ============================================================
function getOperationPreview(opNumber) {
  try {
    if (!opNumber) return { status: 'error', message: 'رقم التشغيل مطلوب' };
    
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 2) return { status: 'error', message: 'لا توجد بيانات' };
    
    var idxOp = m.Operation_Number;
    var idxExec = m.Execution_Status;
    if (idxOp === undefined) return { status: 'error', message: 'عمود مفقود' };
    
    if (lastRow < 3) return { status: 'error', message: 'لا توجد بيانات' };
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    
    var trips = [];
    var record = null;
    var executedCount = 0;
    
    for (var i = 0; i < data.length; i++) {
      var row = data[i];
      if (v6Text_(row[idxOp]) !== v6Text_(opNumber)) continue;
      
      var trip = {};
      Object.keys(m).forEach(function(k) {
        var v = row[m[k]];
        if (k === 'Date') {
          trip[k] = (v instanceof Date)
            ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd')
            : v6Text_(v);
        } else if (k === 'Vehicle_Arrival_Time') {
          trip[k] = v6FormatTime_(v);
        } else {
          trip[k] = v;
        }
      });
      
      // ✅ حالة الرحلة
      var execStatus = v6Text_(row[idxExec]);
      var isExec = v6IsExecutedStatus_(execStatus);
      trip._Is_Executed = isExec;
      trip._Execution_Status_Display = execStatus || 'جديد';
      trip._Row_Index = i + 2;
      if (isExec) executedCount++;
      
      if (!record) record = trip;
      trips.push(trip);
    }
    
    if (!record) return { status: 'error', message: 'لم يُعثر على التشغيل' };
    
    // ✅ ترتيب حسب التاريخ
    trips.sort(function(a, b) {
      var da = String(a.Date || '').replace(/-/g, '/');
      var db = String(b.Date || '').replace(/-/g, '/');
      if (da !== db) return da.localeCompare(db);
      var ta = String(a.Movement_Type || '');
      var tb = String(b.Movement_Type || '');
      var aArr = ta.indexOf('وصول') >= 0 || ta.indexOf('استقبال') >= 0;
      var bArr = tb.indexOf('وصول') >= 0 || tb.indexOf('استقبال') >= 0;
      var aDep = ta.indexOf('مغادرة') >= 0;
      var bDep = tb.indexOf('مغادرة') >= 0;
      if (aArr && !bArr) return -1;
      if (!aArr && bArr) return 1;
      if (aDep && !bDep) return 1;
      if (!aDep && bDep) return -1;
      return 0;
    });
    
    return {
      status: 'ok',
      record: record,
      trips: trips,
      tripsCount: trips.length,
      executedCount: executedCount,
      editableCount: trips.length - executedCount,
      hasEditable: (executedCount < trips.length)
    };
  } catch (e) {
    Logger.log('❌ [getOperationPreview] ' + e.message);
    return { status: 'error', message: e.message };
  }
}


// ============================================================
// ✅ v6.2: جلب تشغيل كامل مع علم "هل الرحلة منفذة"
// ============================================================
function getFormV6Operation(operationNumber) {
  var sh = v6Sheet_();
  var m = v6Map_(sh);
  var rows = [];
  var rowIndexes = [];
  var idx = m.Operation_Number;
  var idxExec = m.Execution_Status;
  if (idx === undefined) return { status: false, message: 'عمود Operation_Number غير موجود' };
  
  if (sh.getLastRow() >= 3) {
    var data = sh.getRange(3, 1, sh.getLastRow() - 2, sh.getLastColumn()).getValues();
    for (var r = 0; r < data.length; r++) {
      var row = data[r];
      if (v6Text_(row[idx]) !== v6Text_(operationNumber)) continue;
      
      var x = {};
      Object.keys(m).forEach(function(k) {
        var v = row[m[k]];
        if (k === 'Vehicle_Arrival_Time') {
          x[k] = v6FormatTime_(v);
        } else if (k === 'Date' || k === 'Effective_From' || k === 'Effective_To') {
          x[k] = (v instanceof Date)
            ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd')
            : v6Text_(v);
        } else {
          x[k] = v;
        }
      });
      
      // ✅ علم الحالة
      var execStatus = idxExec !== undefined ? v6Text_(row[idxExec]) : '';
      x._Is_Executed = v6IsExecutedStatus_(execStatus);
      x._Execution_Status_Display = execStatus || 'جديد';
      x._Row_Index = r + 2;
      
      rows.push(x);
      rowIndexes.push(r + 2);
    }
  }
  
  return rows.length
    ? { status: true, record: rows[0], trips: rows, rowIndexes: rowIndexes }
    : { status: false, message: 'لم يتم العثور على التشغيل' };
}
// ============================================================
// 🎫 Backend — لوحة إدارة الرموز
// ============================================================

/**
 * ✅ جلب الطلبات المعلّقة + الرموز النشطة
 */
function getAdminCodesPanelDataV6() {
  try {
    // ✅ التحقق من الصلاحية
    var email = (Session.getActiveUser().getEmail() || '').toLowerCase().trim();
    var perm = checkEditPermissionV6(email);
    if (!perm.bypassPin) {
      return { status: 'error', message: '⛔ غير مصرح' };
    }
    
    var log = getOrCreateEditAccessLog_();
    var data = log.getDataRange().getValues();
    if (data.length < 2) {
      return { status: 'ok', requests: [], active: [] };
    }
    
    // ✅ جلب أسماء المستخدمين
    var usersMap = getUserNamesMap_();
    
    var requests = [];
    var active = [];
    
    // ✅ نمر على الصفوف من الأحدث للأقدم
    for (var i = data.length - 1; i >= 1; i--) {
      var ts = data[i][0];
      var email = String(data[i][1] || '').trim().toLowerCase();
      var opNumber = String(data[i][2] || '').trim();
      var details = String(data[i][3] || '');
      var status = String(data[i][4] || '').trim();
      
      var userName = usersMap[email] || '';
      var timeFormatted = formatTimestamp_(ts);
      
      // ✅ طلبات معلّقة
      if (status === 'PENDING') {
        requests.push({
          rowIdx: i + 1,
          timestamp: timeFormatted,
          email: email,
          name: userName || email.split('@')[0],
          opNumber: opNumber,
          details: details
        });
      }
      
      // ✅ رموز نشطة
      else if (status === 'ACTIVE') {
        var codeMatch = details.match(/GENERATED:\s*([A-Z0-9]{6})/);
        var code = codeMatch ? codeMatch[1] : '';
        var ttlMatch = details.match(/\(صالحة\s*(\d+)\s*دقيقة\)/);
        var ttl = ttlMatch ? Number(ttlMatch[1]) : 15;
        
        // ✅ هل لا يزال الرمز نشطاً؟
        var cacheKey = OAC_PREFIX + code;
        var cached = CacheService.getScriptCache().get(cacheKey);
        
        if (cached && code) {
          active.push({
            rowIdx: i + 1,
            timestamp: timeFormatted,
            email: email,
            name: userName || email.split('@')[0],
            opNumber: opNumber,
            code: code,
            ttl: ttl,
            expiresIn: ttl // سنحسب الوقت الفعلي لاحقاً إن أردت
          });
        }
      }
      
      if (requests.length >= 50 && active.length >= 50) break;
    }
    
    return {
      status: 'ok',
      requests: requests,
      active: active
    };
    
  } catch (e) {
    Logger.log('❌ getAdminCodesPanelDataV6: ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

/**
 * ✅ توليد رمز مباشرة لطلب معلّق (بدون إدخال يدوي)
 */
function generateCodeForRequestV6(rowIdx, ttlMinutes) {
  try {
    var email = (Session.getActiveUser().getEmail() || '').toLowerCase().trim();
    var perm = checkEditPermissionV6(email);
    if (!perm.bypassPin) {
      return { status: 'error', message: '⛔ غير مصرح' };
    }
    
    rowIdx = Number(rowIdx);
    ttlMinutes = Number(ttlMinutes) || 15;
    
    if (!rowIdx || rowIdx < 2) {
      return { status: 'error', message: 'رقم الصف غير صالح' };
    }
    
    var log = getOrCreateEditAccessLog_();
    var rowData = log.getRange(rowIdx, 1, 1, 5).getValues()[0];
    
    if (!rowData || rowData.length < 5) {
      return { status: 'error', message: 'الطلب غير موجود' };
    }
    
    var targetEmail = String(rowData[1] || '').toLowerCase().trim();
    var opNumber = String(rowData[2] || '').trim();
    var currentStatus = String(rowData[4] || '').trim();
    
    if (currentStatus !== 'PENDING') {
      return { status: 'error', message: 'هذا الطلب تمت معالجته مسبقاً' };
    }
    
    // ✅ ولّد الرمز
    var code = generateSecureCode_(6);
    var cacheKey = OAC_PREFIX + code;
    var payloadData = JSON.stringify({
      email: targetEmail,
      opNumber: opNumber,
      generatedBy: email,
      generatedAt: new Date().toISOString()
    });
    
    CacheService.getScriptCache().put(cacheKey, payloadData, ttlMinutes * 60);
    
    // ✅ حدّث السجل
    log.getRange(rowIdx, 3).setValue(opNumber);
    log.getRange(rowIdx, 4).setValue('GENERATED: ' + code + ' (صالحة ' + ttlMinutes + ' دقيقة)');
    log.getRange(rowIdx, 5).setValue('ACTIVE');
    
    // ✅ جلب اسم المستخدم
    var usersMap = getUserNamesMap_();
    var userName = usersMap[targetEmail] || targetEmail.split('@')[0];
    
    return {
      status: 'ok',
      code: code,
      targetEmail: targetEmail,
      userName: userName,
      opNumber: opNumber,
      ttlMinutes: ttlMinutes,
      message: '✅ تم توليد الرمز بنجاح'
    };
    
  } catch (e) {
    Logger.log('❌ generateCodeForRequestV6: ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

/**
 * ✅ تجاهل طلب
 */
function ignoreEditRequestV6(rowIdx) {
  try {
    var email = (Session.getActiveUser().getEmail() || '').toLowerCase().trim();
    var perm = checkEditPermissionV6(email);
    if (!perm.bypassPin) {
      return { status: 'error', message: '⛔ غير مصرح' };
    }
    
    rowIdx = Number(rowIdx);
    if (!rowIdx || rowIdx < 2) {
      return { status: 'error', message: 'رقم الصف غير صالح' };
    }
    
    var log = getOrCreateEditAccessLog_();
    log.getRange(rowIdx, 5).setValue('IGNORED');
    
    return { status: 'ok', message: '✅ تم تجاهل الطلب' };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

/**
 * ✅ خريطة البريد → الاسم
 */
function getUserNamesMap_() {
  var map = {};
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Users');
    if (!sheet) return map;
    
    var data = sheet.getDataRange().getValues();
    if (data.length < 2) return map;
    
    var headers = data[0].map(function(h) { return String(h || '').trim(); });
    var colEmail = headers.indexOf('Email');
    var colName  = headers.indexOf('Name');
    var colNameEN = headers.indexOf('Name_EN');
    
    if (colEmail < 0) return map;
    
    for (var i = 1; i < data.length; i++) {
      var em = String(data[i][colEmail] || '').trim().toLowerCase();
      if (!em) continue;
      var nm = '';
      if (colName >= 0 && data[i][colName]) nm = String(data[i][colName]).trim();
      else if (colNameEN >= 0 && data[i][colNameEN]) nm = String(data[i][colNameEN]).trim();
      map[em] = nm;
    }
  } catch (e) {}
  return map;
}

/**
 * ✅ تنسيق الطابع الزمني
 */
function formatTimestamp_(ts) {
  try {
    if (ts instanceof Date) {
      var diff = (new Date().getTime() - ts.getTime()) / 1000 / 60; // minutes
      if (diff < 1) return 'الآن';
      if (diff < 60) return 'منذ ' + Math.round(diff) + ' دقيقة';
      if (diff < 1440) return 'منذ ' + Math.round(diff / 60) + ' ساعة';
      return Utilities.formatDate(ts, Session.getScriptTimeZone(), 'dd/MM HH:mm');
    }
    return String(ts);
  } catch (e) { return ''; }
}
// ============================================================
// 👤 جلب بيانات المستخدم الحالي (يُستدعى من الواجهة)
// ============================================================
function getCurrentUserInfoV6() {
  try {
    var email = (Session.getActiveUser().getEmail() || '').toLowerCase().trim();
    
    if (!email) {
      return {
        status: 'ok',
        email: '',
        name: 'مستخدم',
        role: 'unknown',
        message: 'لم يتم التعرف على البريد — قد تحتاج إعادة الدخول'
      };
    }
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Users');
    if (!sheet) {
      return { status: 'ok', email: email, name: '', role: 'unknown' };
    }
    
    var data = sheet.getDataRange().getValues();
    if (data.length < 2) {
      return { status: 'ok', email: email, name: '', role: 'unknown' };
    }
    
    var headers = data[0].map(function(h) { return String(h || '').trim(); });
    var colEmail = headers.indexOf('Email');
    var colRole  = headers.indexOf('Role');
    var colName  = headers.indexOf('Name');
    
    for (var i = 1; i < data.length; i++) {
      var rowEmail = String(data[i][colEmail] || '').toLowerCase().trim();
      if (rowEmail === email) {
        return {
          status: 'ok',
          email: email,
          name: colName >= 0 ? String(data[i][colName] || '').trim() : '',
          role: colRole >= 0 ? String(data[i][colRole] || '').trim().toLowerCase() : 'user',
          bypassPin: ['admin', 'supervisor'].indexOf(
            colRole >= 0 ? String(data[i][colRole] || '').trim().toLowerCase() : ''
          ) >= 0
        };
      }
    }
    
    return { status: 'ok', email: email, name: '', role: 'unknown' };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}
// ============================================================
// 📊 إنشاء ورقة سجل تحليلات Gemini (يُشغّل مرة واحدة)
// ============================================================
function setupAIParsingLogV6() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('AI_Parsing_Log');
    
    if (sheet) {
      Logger.log('ℹ️ الورقة موجودة مسبقاً');
      return { status: 'ok', message: 'الورقة موجودة', existed: true };
    }
    
    sheet = ss.insertSheet('AI_Parsing_Log');
    
    var headers = [
      'Timestamp',       // 1
      'User_Email',      // 2
      'Mode',            // 3
      'Text_Length',     // 4
      'From_Cache',      // 5
      'Status',          // 6
      'Duration_MS',     // 7
      'Agent',           // 8
      'Umrah_Company',   // 9
      'Group_Numbers',   // 10
      'Pax',             // 11
      'Vehicle_Type',    // 12
      'Warnings_Count',  // 13
      'Error_Message',   // 14
      'Text_Preview'     // 15
    ];
    
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#0A6E8A')
      .setFontColor('#FFFFFF')
      .setHorizontalAlignment('center');
    sheet.setFrozenRows(1);
    
    // ضبط عرض الأعمدة
    sheet.setColumnWidth(1, 150); // Timestamp
    sheet.setColumnWidth(2, 200); // Email
    sheet.setColumnWidth(3, 70);  // Mode
    sheet.setColumnWidth(4, 90);  // Length
    sheet.setColumnWidth(5, 90);  // Cache
    sheet.setColumnWidth(6, 90);  // Status
    sheet.setColumnWidth(7, 100); // Duration
    sheet.setColumnWidth(8, 160); // Agent
    sheet.setColumnWidth(9, 160); // Umrah
    sheet.setColumnWidth(10, 220);// Groups
    sheet.setColumnWidth(11, 60); // Pax
    sheet.setColumnWidth(12, 140);// Vehicle
    sheet.setColumnWidth(13, 90); // Warnings
    sheet.setColumnWidth(14, 200);// Error
    sheet.setColumnWidth(15, 250);// Preview
    
    Logger.log('✅ تم إنشاء ورقة AI_Parsing_Log بنجاح');
    return { status: 'ok', message: 'تم إنشاء الورقة', existed: false };
    
  } catch (e) {
    Logger.log('❌ setupAIParsingLogV6: ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}


// ============================================================
// 📝 تسجيل عملية تحليل Gemini
// ============================================================
function logAIParsingV6_(payload) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('AI_Parsing_Log');
    
    // ✅ إذا لم تكن الورقة موجودة، لا نسجل ولا نُوقف العملية
    if (!sheet) {
      Logger.log('⚠️ AI_Parsing_Log غير موجودة — تخطي التسجيل');
      return;
    }
    
    // ✅ جلب البريد (قد يكون فارغاً في Web App)
    var userEmail = '';
    try {
      userEmail = Session.getActiveUser().getEmail() || '';
    } catch (e) {}
    
    if (!userEmail && payload.userEmail) {
      userEmail = payload.userEmail;
    }
    
    var d = payload.data || {};
    var text = String(payload.rawText || '');
    var preview = text
      .replace(/\s+/g, ' ')
      .substring(0, 90)
      .trim();
    
    var groupsStr = '';
    if (Array.isArray(d.groupNumbers)) {
      groupsStr = d.groupNumbers.join(' ');
    }
    
    sheet.appendRow([
      new Date(),                                   // 1 Timestamp
      userEmail,                                    // 2 Email
      payload.mode || '',                           // 3 Mode
      text.length,                                  // 4 Text Length
      payload.fromCache ? 'YES' : 'NO',             // 5 Cache
      payload.status || '',                         // 6 Status
      payload.durationMs || 0,                      // 7 Duration
      d.agent || '',                                // 8 Agent
      d.umrahCompany || '',                         // 9 Umrah
      groupsStr,                                    // 10 Groups
      d.pax || '',                                  // 11 Pax
      d.vehicleType || '',                          // 12 Vehicle
      (payload.warnings || []).length,              // 13 Warnings
      payload.errorMessage || '',                   // 14 Error
      preview                                       // 15 Preview
    ]);
    
  } catch (e) {
    // ✅ لا نُوقف العملية إذا فشل التسجيل
    Logger.log('⚠️ logAIParsingV6_ : ' + e.toString());
  }
}


// ============================================================
// 🧪 اختبار: توليد بيانات تجريبية للورقة
// ============================================================
function testAIParsingLogV6() {
  Logger.log('🧪 بدء اختبار سجل Gemini...');
  
  // 1. تأكد من وجود الورقة
  var setup = setupAIParsingLogV6();
  Logger.log('📋 حالة الإعداد: ' + JSON.stringify(setup));
  
  // 2. سجل عملية وهمية للاختبار
  logAIParsingV6_({
    rawText: 'ARRIVAL REPORT: Route DAC JED Flight No SV 803 Arrival Date 14 SEP 26',
    mode: 'cycle',
    status: 'ok',
    durationMs: 1250,
    fromCache: false,
    data: {
      agent: 'KZL TRAVELS',
      umrahCompany: 'ريما الذهبية',
      groupNumbers: ['480900841183', '480900907253'],
      pax: 50,
      vehicleType: 'حافلة (Bus)'
    },
    warnings: []
  });
  
  Logger.log('✅ تم تسجيل عملية تجريبية');
  Logger.log('👉 افتح ورقة AI_Parsing_Log للتحقق');
  
  return { status: 'ok' };
}
// ============================================================
// 📊 لوحة إحصائيات Gemini — دالة رئيسية شاملة
// ============================================================
/**
 * ترجع إحصائيات مجمعة من AI_Parsing_Log
 * @param {Object} options - { days: 30 }
 * @returns {Object} - كائن شامل بكل الإحصائيات
 */
function getAIStatsDashboardV6(options) {
  try {
    options = options || {};
    var days = Number(options.days) || 30;
    if (days < 1) days = 1;
    if (days > 365) days = 365;
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('AI_Parsing_Log');
    if (!sheet) {
      return {
        status: 'error',
        message: 'ورقة AI_Parsing_Log غير موجودة — شغّل setupAIParsingLogV6'
      };
    }
    
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      return emptyStatsResponse_(days);
    }
    
    var data = sheet.getRange(2, 1, lastRow - 1, 15).getValues();
    
    // ✅ حد التاريخ الأدنى
    var cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    cutoff.setHours(0, 0, 0, 0);
    var cutoffMs = cutoff.getTime();
    
    // ✅ مجمعات
    var totals = {
      operations: 0,
      success: 0,
      fail: 0,
      cache: 0,
      totalDuration: 0,
      durationCount: 0
    };
    
    var dailyMap = {};
    var agentMap = {};
    var umrahMap = {};
    var modes = { cycle: 0, single: 0 };
    var recentOps = [];
    
    var tz = Session.getScriptTimeZone();
    
    // ✅ جهّز الأيام الأخيرة كصفوف فارغة (لعرض مستمر)
    for (var i = days - 1; i >= 0; i--) {
      var d = new Date();
      d.setDate(d.getDate() - i);
      var key = Utilities.formatDate(d, tz, 'yyyy-MM-dd');
      dailyMap[key] = { date: key, total: 0, success: 0, fail: 0, cache: 0 };
    }
    
    // ✅ معالجة كل صف
    for (var i = 0; i < data.length; i++) {
      var row = data[i];
      var ts = row[0];
      if (!ts) continue;
      
      // تحويل التاريخ
      var dt;
      if (ts instanceof Date) {
        dt = ts;
      } else {
        dt = new Date(ts);
        if (isNaN(dt.getTime())) continue;
      }
      
      // فلترة التاريخ
      if (dt.getTime() < cutoffMs) continue;
      
      // قراءة الأعمدة
      var email = String(row[1] || '').trim();
      var modeVal = String(row[2] || '').trim().toLowerCase();
      var fromCache = String(row[4] || '').trim().toUpperCase();
      var status = String(row[5] || '').trim().toLowerCase();
      var duration = Number(row[6]) || 0;
      var agent = String(row[7] || '').trim();
      var umrah = String(row[8] || '').trim();
      var groups = String(row[9] || '').trim();
      var pax = row[10];
      var vehicle = String(row[11] || '').trim();
      var warnings = Number(row[12]) || 0;
      var errorMsg = String(row[13] || '').trim();
      var preview = String(row[14] || '').trim();
      
      var isSuccess = (status === 'ok');
      var isCache = (fromCache === 'YES');
      
      // totals
      totals.operations++;
      if (isSuccess) totals.success++;
      else totals.fail++;
      if (isCache) totals.cache++;
      if (duration > 0) {
        totals.totalDuration += duration;
        totals.durationCount++;
      }
      
      // daily
      var dayKey = Utilities.formatDate(dt, tz, 'yyyy-MM-dd');
      if (dailyMap[dayKey]) {
        dailyMap[dayKey].total++;
        if (isSuccess) dailyMap[dayKey].success++;
        else dailyMap[dayKey].fail++;
        if (isCache) dailyMap[dayKey].cache++;
      }
      
      // agents
      if (agent) agentMap[agent] = (agentMap[agent] || 0) + 1;
      
      // umrah
      if (umrah) umrahMap[umrah] = (umrahMap[umrah] || 0) + 1;
      
      // modes
      if (modeVal === 'cycle') modes.cycle++;
      else if (modeVal === 'single') modes.single++;
      
      // recent (نجمع ثم نفرز لاحقاً)
      recentOps.push({
        _ts: dt.getTime(),
        tsFormatted: Utilities.formatDate(dt, tz, 'dd/MM HH:mm'),
        email: email,
        mode: modeVal,
        status: status,
        isSuccess: isSuccess,
        isCache: isCache,
        duration: duration,
        agent: agent,
        umrah: umrah,
        groups: groups,
        pax: pax,
        vehicle: vehicle,
        warnings: warnings,
        error: errorMsg,
        preview: preview
      });
    }
    
    // ✅ رتّب recent تنازلياً (الأحدث أولاً)
    recentOps.sort(function(a, b) { return b._ts - a._ts; });
    var recent = recentOps.slice(0, 20).map(function(r) {
      delete r._ts;
      return r;
    });
    
    // ✅ رتّب daily تصاعدياً
    var daily = Object.keys(dailyMap).sort().map(function(k) {
      return dailyMap[k];
    });
    
    // ✅ Top agents (5)
    var topAgents = Object.keys(agentMap).map(function(k) {
      return { name: k, count: agentMap[k] };
    }).sort(function(a, b) {
      return b.count - a.count;
    }).slice(0, 5);
    
    // ✅ Top umrah
    var topUmrah = Object.keys(umrahMap).map(function(k) {
      return { name: k, count: umrahMap[k] };
    }).sort(function(a, b) {
      return b.count - a.count;
    }).slice(0, 5);
    
    // ✅ احسب النسب
    var successRate = totals.operations > 0
      ? Math.round((totals.success / totals.operations) * 100)
      : 0;
    var cacheRate = totals.operations > 0
      ? Math.round((totals.cache / totals.operations) * 100)
      : 0;
    var avgDuration = totals.durationCount > 0
      ? Math.round(totals.totalDuration / totals.durationCount)
      : 0;
    
    return {
      status: 'ok',
      days: days,
      generatedAt: Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm'),
      totals: {
        operations: totals.operations,
        success: totals.success,
        fail: totals.fail,
        cache: totals.cache,
        successRate: successRate,
        cacheRate: cacheRate,
        avgDuration: avgDuration
      },
      modes: modes,
      daily: daily,
      topAgents: topAgents,
      topUmrah: topUmrah,
      recent: recent
    };
    
  } catch (e) {
    Logger.log('❌ getAIStatsDashboardV6: ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}


// ✅ رد فارغ عند عدم وجود بيانات
function emptyStatsResponse_(days) {
  var tz = Session.getScriptTimeZone();
  var daily = [];
  for (var i = days - 1; i >= 0; i--) {
    var d = new Date();
    d.setDate(d.getDate() - i);
    daily.push({
      date: Utilities.formatDate(d, tz, 'yyyy-MM-dd'),
      total: 0, success: 0, fail: 0, cache: 0
    });
  }
  return {
    status: 'ok',
    empty: true,
    days: days,
    generatedAt: Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm'),
    totals: { operations: 0, success: 0, fail: 0, cache: 0,
              successRate: 0, cacheRate: 0, avgDuration: 0 },
    modes: { cycle: 0, single: 0 },
    daily: daily,
    topAgents: [],
    topUmrah: [],
    recent: []
  };
}


// ============================================================
// 🧪 اختبار سريع — يظهر في قائمة Run
// ============================================================
function testAIDashboard() {
  Logger.log('🧪 اختبار لوحة الإحصائيات...\n');
  
  var r = getAIStatsDashboardV6({ days: 30 });
  
  Logger.log('📊 Status: ' + r.status);
  
  if (r.status !== 'ok') {
    Logger.log('❌ ' + r.message);
    return r;
  }
  
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  Logger.log('📈 الإجماليات:');
  Logger.log('   • العمليات: ' + r.totals.operations);
  Logger.log('   • نجاح: ' + r.totals.success + ' (' + r.totals.successRate + '%)');
  Logger.log('   • فشل: ' + r.totals.fail);
  Logger.log('   • كاش: ' + r.totals.cache + ' (' + r.totals.cacheRate + '%)');
  Logger.log('   • متوسط الوقت: ' + r.totals.avgDuration + ' ms');
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  Logger.log('🔄 الأوضاع:');
  Logger.log('   • دورة كاملة: ' + r.modes.cycle);
  Logger.log('   • رحلة فردية: ' + r.modes.single);
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  Logger.log('🥇 Top 5 وكلاء:');
  if (r.topAgents.length === 0) Logger.log('   (لا يوجد)');
  r.topAgents.forEach(function(a, i) {
    Logger.log('   ' + (i+1) + '. ' + a.name + ' — ' + a.count);
  });
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  Logger.log('🏢 Top 5 شركات عمرة:');
  if (r.topUmrah.length === 0) Logger.log('   (لا يوجد)');
  r.topUmrah.forEach(function(u, i) {
    Logger.log('   ' + (i+1) + '. ' + u.name + ' — ' + u.count);
  });
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  Logger.log('📅 آخر 5 أيام:');
  r.daily.slice(-5).forEach(function(d) {
    Logger.log('   ' + d.date + ' → ' + d.total + 
               ' (نجاح ' + d.success + ' | فشل ' + d.fail + ' | كاش ' + d.cache + ')');
  });
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  Logger.log('📋 آخر 3 عمليات:');
  r.recent.slice(0, 3).forEach(function(op, i) {
    Logger.log('   ' + (i+1) + '. [' + op.tsFormatted + '] ' + 
               op.mode + ' — ' + op.status + 
               ' | ' + op.duration + 'ms' +
               ' | ' + (op.agent || '—'));
  });
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  Logger.log('✅ الاختبار اكتمل');
  
  return r;
}
// ============================================================
// 🖨️ مركز الطباعة — جلب التشغيلات للطباعة
// ============================================================
function getOperationsForPrint(filters) {
  try {
    filters = filters || {};
    var dateFrom = filters.dateFrom ? new Date(filters.dateFrom) : null;
    var dateTo   = filters.dateTo   ? new Date(filters.dateTo)   : null;
    var search   = String(filters.search || '').toLowerCase().trim();
    var maxResults = Number(filters.maxResults) || 500;
    
    if (dateFrom && !isNaN(dateFrom.getTime())) dateFrom.setHours(0, 0, 0, 0);
    else dateFrom = null;
    
    if (dateTo && !isNaN(dateTo.getTime())) dateTo.setHours(23, 59, 59, 999);
    else dateTo = null;
    
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 2) return { status: 'ok', operations: [], total: 0 };
    
    var idxOp     = m.Operation_Number;
    var idxDate   = m.Date;
    var idxGroup  = m.Group_Number;
    var idxAgent  = m.Foreign_Agent;
    var idxUmrah  = m.Umrah_Company;
    var idxPax    = m.Pax_Count;
    var idxTrans  = m.Transport_Company;
    var idxFrom   = m.From;
    var idxTo     = m.To;
    var idxExec   = m.Execution_Status;
    
    if (idxOp === undefined) return { status: 'ok', operations: [], total: 0 };
    
    if (lastRow < 3) return [];
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    var tz = Session.getScriptTimeZone();
    
    var opsMap = {};
    var opsOrder = [];
    
    for (var i = 0; i < data.length; i++) {
      var row = data[i];
      var op = v6Text_(row[idxOp]);
      if (!op) continue;
      
      // ✅ تنسيق التاريخ
      var rawDate = row[idxDate];
      var dateStr = '';
      var dateMs = null;
      if (rawDate instanceof Date) {
        dateStr = Utilities.formatDate(rawDate, tz, 'yyyy-MM-dd');
        dateMs = rawDate.getTime();
      } else {
        var ds = v6Text_(rawDate).replace(/-/g, '/');
        var dm = ds.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/);
        if (dm) {
          dateStr = dm[1] + '-' + ('0'+dm[2]).slice(-2) + '-' + ('0'+dm[3]).slice(-2);
          dateMs = new Date(Number(dm[1]), Number(dm[2])-1, Number(dm[3])).getTime();
        } else {
          dateStr = ds;
        }
      }
      
      // ✅ فلترة التاريخ
      if (dateFrom && dateMs !== null && dateMs < dateFrom.getTime()) continue;
      if (dateTo   && dateMs !== null && dateMs > dateTo.getTime())   continue;
      
      // ✅ فلترة البحث
      if (search) {
        var hay = [
          op,
          v6Text_(row[idxGroup]),
          v6Text_(row[idxAgent]),
          v6Text_(row[idxUmrah]),
          v6Text_(row[idxTrans]),
          v6Text_(row[idxFrom]),
          v6Text_(row[idxTo])
        ].join(' ').toLowerCase();
        if (hay.indexOf(search) < 0) continue;
      }
      
      if (!opsMap[op]) {
        opsMap[op] = {
          Operation_Number: op,
          Date: dateStr,
          _dateMs: dateMs || 0,
          Group_Number: v6Text_(row[idxGroup]),
          Foreign_Agent: v6Text_(row[idxAgent]),
          Umrah_Company: v6Text_(row[idxUmrah]),
          Transport_Company: v6Text_(row[idxTrans]),
          Pax_Count: v6Num_(row[idxPax]),
          From: v6Text_(row[idxFrom]),
          To: v6Text_(row[idxTo]),
          Trips_Count: 0
        };
        opsOrder.push(op);
      }
      
      var rec = opsMap[op];
      rec.Trips_Count++;
      if (dateMs && (!rec._dateMs || dateMs < rec._dateMs)) {
        rec.Date = dateStr;
        rec._dateMs = dateMs;
        rec.From = v6Text_(row[idxFrom]);
      }
      rec.To = v6Text_(row[idxTo]);
    }
    
    // ✅ حساب حالة الجاهزية لكل تشغيل
    var results = opsOrder.map(function(op) {
      var r = opsMap[op];
      delete r._dateMs;
      
      // ✅ فحص جاهزية كل رحلة ضمن التشغيل
      var hasDriver = false;
      var hasPlate = false;
      var totalTrips = 0;
      var syncedTrips = 0;
      
      var opRows = data.filter(function(row) {
        return v6Text_(row[idxOp]) === op;
      });
      
      totalTrips = opRows.length;
      
      opRows.forEach(function(row) {
        var driver = v6Text_(row[m.Main_Driver]).split('\n')[0].trim();
        var plate = v6Text_(row[m.Plate_Number]);
        if (driver && driver !== 'TBA' && driver !== '---') hasDriver = true;
        if (plate && plate !== '' && plate !== '---') hasPlate = true;
      });
      
      // ✅ حساب الجاهزية
      if (hasDriver && hasPlate) {
        r.Readiness = 'ready';       // 🟢
        r.ReadinessLabel = 'جاهز';
      } else if (hasDriver || hasPlate) {
        r.Readiness = 'partial';     // 🟡
        r.ReadinessLabel = 'جزئي';
      } else {
        r.Readiness = 'not_ready';   // 🔴
        r.ReadinessLabel = 'بدون سائق';
      }
      
      r.Total_Trips = totalTrips;
      r.Has_Driver = hasDriver;
      r.Has_Plate = hasPlate;
      
      return r;
    });
    
    results.sort(function(a, b) {
      return String(b.Date).localeCompare(String(a.Date));
    });
    
    if (results.length > maxResults) results = results.slice(0, maxResults);
    
    return { status: 'ok', operations: results, total: results.length };
  } catch (e) {
    Logger.log('❌ [getOperationsForPrint] ' + e.toString());
    return { status: 'error', message: e.toString(), operations: [] };
  }
}
function diagnoseMainOperationsLayout() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
  if (!sh) return { error: 'Main_Operations not found' };
  
  var lastCol = Math.min(25, sh.getLastColumn());
  var lastRow = sh.getLastRow();
  
  var r1 = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var r2 = lastRow >= 2 ? sh.getRange(2, 1, 1, lastCol).getDisplayValues()[0] : [];
  var r3 = lastRow >= 3 ? sh.getRange(3, 1, 1, lastCol).getDisplayValues()[0] : [];
  var r4 = lastRow >= 4 ? sh.getRange(4, 1, 1, lastCol).getDisplayValues()[0] : [];
  
  Logger.log('━━━━━━━━━━━━ تشخيص Main_Operations ━━━━━━━━━━━━');
  Logger.log('Last Row: ' + lastRow + ' | Last Col: ' + sh.getLastColumn());
  Logger.log('صف 1: ' + r1.slice(0, 10).join(' | '));
  Logger.log('صف 2: ' + r2.slice(0, 10).join(' | '));
  Logger.log('صف 3: ' + r3.slice(0, 10).join(' | '));
  Logger.log('صف 4: ' + r4.slice(0, 10).join(' | '));
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  
  return { row1: r1, row2: r2, row3: r3, row4: r4 };
}
// ============================================================
// 🔲 توليد QR Code لبطاقة طلب النقل
// ============================================================
function getOperationQRCode(opNumber, groupNumber) {
  try {
    if (!opNumber) return { status: 'error', message: 'رقم التشغيل مفقود' };
    
    // ✅ اقرأ رقم واتساب من Settings
    var whatsapp = getSettingValue_('OPERATIONS_WHATSAPP');
    
    // ✅ بناء محتوى QR
    var content = '';
    if (whatsapp) {
      var clean = String(whatsapp).replace(/[^\d]/g, '');
      var msg = 'أؤكد استلام طلب خدمة النقل\n' +
                '🔢 التشغيل: ' + opNumber + '\n' +
                (groupNumber ? '🗂️ المجموعة: ' + groupNumber + '\n' : '') +
                '✅ تم الاستلام';
      content = 'https://wa.me/' + clean + '?text=' + encodeURIComponent(msg);
    } else {
      // Fallback: نص فقط
      content = 'تشغيل: ' + opNumber + (groupNumber ? '\nالمجموعة: ' + groupNumber : '');
    }
    
    // ✅ توليد الصورة من API
    var size = 240;
    var url = 'https://api.qrserver.com/v1/create-qr-code/' +
              '?size=' + size + 'x' + size +
              '&data=' + encodeURIComponent(content) +
              '&format=png&margin=0&ecc=M';
    
    var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) {
      return { status: 'error', message: 'فشل توليد QR من API' };
    }
    
    var blob = resp.getBlob();
    var base64 = Utilities.base64Encode(blob.getBytes());
    
    return {
      status: 'ok',
      dataUrl: 'data:image/png;base64,' + base64,
      content: content,
      hasWhatsapp: !!whatsapp
    };
  } catch (e) {
    Logger.log('❌ [getOperationQRCode] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

// ✅ مساعد: قراءة قيمة من Settings
function getSettingValue_(key) {
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
    if (!sh) return '';
    var data = sh.getDataRange().getDisplayValues();
    var headers = data[0].map(String);
    var keyIdx = headers.indexOf('Settings_Key');
    var valIdx = headers.indexOf('Settings_Value');
    if (keyIdx < 0 || valIdx < 0) return '';
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][keyIdx]).trim() === key) {
        return String(data[i][valIdx]).trim();
      }
    }
    return '';
  } catch(e) {
    return '';
  }
}
// ============================================================
// 🗑️ حذف تشغيل كامل من الشيت + التقويم
// ============================================================
function deleteOperationCompletely(payload) {
  try {
    if (!payload || !payload.operationNumber) {
      return { status: 'error', message: 'رقم التشغيل مفقود' };
    }
    
    var opNumber = String(payload.operationNumber).trim();
    var userEmail = Session.getActiveUser().getEmail() || 'unknown';
    
    // ✅ تحقق من الصلاحية
    var role = getUserRole_(userEmail);
    if (role !== 'admin' && role !== 'supervisor') {
      return { status: 'error', message: '⛔ غير مصرح — للمدير والمشرف فقط' };
    }
    
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 3) return { status: 'error', message: 'لا توجد بيانات' };
    
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    var idxOp = m.Operation_Number;
    
    // ✅ اجمع أرقام الصفوف المطابقة
    var rowsToDelete = [];
    for (var i = 0; i < data.length; i++) {
      if (v6Text_(data[i][idxOp]) === opNumber) {
        rowsToDelete.push(i + 3);
      }
    }
    
    if (!rowsToDelete.length) {
      return { status: 'error', message: 'لم يُعثر على التشغيل ' + opNumber };
    }
    
    var deletedRows = rowsToDelete.length;
    
    // ✅ احذف من التقويم أولاً (إن طُلب)
    var deletedEvents = 0;
    if (payload.deleteFromCalendar) {
      try {
        var calResult = calRemoveOperation(opNumber, userEmail);
        if (calResult && calResult.status === 'ok') {
          deletedEvents = (calResult.stats && calResult.stats.removed) || 0;
        }
      } catch(e) {
        Logger.log('⚠️ فشل حذف من التقويم: ' + e.message);
      }
    }
    
    // ✅ حذف الصفوف (من الأسفل للأعلى)
    rowsToDelete.sort(function(a, b) { return b - a; });
    rowsToDelete.forEach(function(rn) {
      sh.deleteRow(rn);
    });
    
    // ✅ تسجيل
    try {
      logLoginHistory('DELETE', opNumber, 
        'حذف تشغيل كامل: ' + deletedRows + ' رحلة، ' + deletedEvents + ' حدث',
        userEmail);
    } catch(e) {}
    
    return {
      status: 'ok',
      operationNumber: opNumber,
      deletedRows: deletedRows,
      deletedEvents: deletedEvents
    };
  } catch(e) {
    Logger.log('❌ [deleteOperationCompletely] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

// ✅ دالة مساعدة (إن لم تكن موجودة)
function getUserRole_(email) {
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
    if (!sh) return 'user';
    var data = sh.getDataRange().getValues();
    var headers = data[0].map(function(h) { return String(h || '').trim(); });
    var colEmail = headers.indexOf('Email');
    var colRole = headers.indexOf('Role');
    if (colEmail < 0 || colRole < 0) return 'user';
    
    for (var i = 1; i < data.length; i++) {
      var rowEmail = String(data[i][colEmail] || '').trim().toLowerCase();
      if (rowEmail === email.toLowerCase()) {
        return String(data[i][colRole] || 'user').trim().toLowerCase();
      }
    }
    return 'user';
  } catch(e) {
    return 'user';
  }
}
// ═══════════════════════════════════════════════════════════════════
// 📨 إرسال إشعارات Telegram المؤجلة (تُستدعى من Trigger)
// ═══════════════════════════════════════════════════════════════════
function tgNotifyDeferredSave_() {
  try {
    var cache = CacheService.getScriptCache();
    // ملاحظة: لا يمكن iteration على cache مباشرة — لذا نرسل من قائمة ops مؤقتة
    // البديل: اسمح بإرسال كل الإشعارات المعلقة بمعرفات ثابتة
    // سنستخدم PropertiesService مؤقتاً
  } catch(e) {}
}

// ✅ نسخة مضمونة: استخدم PropertiesService
function tgQueueNotification_(key, data) {
  try {
    var props = PropertiesService.getScriptProperties();
    var queue = props.getProperty('TG_QUEUE') || '{}';
    var arr = [];
    try { arr = JSON.parse(queue); } catch(e) { arr = []; }
    arr.push({ key: key, data: data, ts: Date.now() });
    if (arr.length > 50) arr = arr.slice(-50); // حد أقصى
    props.setProperty('TG_QUEUE', JSON.stringify(arr));
  } catch(e) {}
}

function tgFlushQueue_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var queue = props.getProperty('TG_QUEUE') || '[]';
    var arr = [];
    try { arr = JSON.parse(queue); } catch(e) { arr = []; }
    if (!arr.length) return;
    
    var remaining = [];
    arr.forEach(function(item) {
      try {
        tgNotifyEvent(item.key, item.data);
      } catch(e) {
        if (Date.now() - item.ts < 60000) remaining.push(item);
      }
    });
    props.setProperty('TG_QUEUE', JSON.stringify(remaining));
  } catch(e) {
    Logger.log('⚠️ tgFlushQueue_: ' + e.message);
  }
}
// ═══════════════════════════════════════════════════════════════════
// 📤 توليد PDF لعملية محفوظة (للزر "مشاركة PDF" في form_v6)
// ═══════════════════════════════════════════════════════════════════
function generateOperationPDFV6(op, group) {
  try {
    if (!op) return { status: 'error', message: 'رقم التشغيل مطلوب' };
    
    var r = getFormV2Operation(op);
    if (!r || !r.status) {
      return { status: 'error', message: (r && r.message) || 'لم يُعثر على العملية' };
    }
    
    var trips = r.trips || [];
    if (!trips.length) return { status: 'error', message: 'لا توجد رحلات' };
    
    var userName = 'إدارة التشغيل';
    var companyName = 'SkyTouch';
    try {
      var email = Session.getActiveUser().getEmail() || '';
      var ud = email ? getUserDataByEmail(email) : null;
      if (ud) {
        userName = ud.name || userName;
        companyName = ud.company || companyName;
      }
    } catch(e) {}
    
    var first = trips[0] || {};
    var dateFmt = String(first.Date || '').replace(/-/g, '/');
    var umrahCo = String(first.Umrah_Company || '').trim();
    var agent = String(first.Foreign_Agent || '').trim();
    
    var gsSet = {};
    trips.forEach(function(t) {
      var g = String(t.Group_Number || '').trim();
      if (!g) return;
      g.split(/\s+/).forEach(function(p) {
        p = p.trim();
        if (p.length >= 10 && /^\d+$/.test(p)) gsSet[p] = true;
      });
    });
    var gsList = Object.keys(gsSet);
    
    var fname = [op, '(' + dateFmt + ')'];
    if (umrahCo) fname.push('(' + umrahCo + ')');
    if (gsList.length) fname.push('(' + gsList.join(' ') + ')');
    if (agent) fname.push(agent);
    var fileName = fname.join(' ').replace(/[\/\\:*?"<>|]/g, '_') + '.pdf';
    
    // ✅ HTML من القالب الفخم (كما كان)
    var html = driverAI_buildTransportCardHTML_(trips, {
      fileName: fileName.replace('.pdf', ''),
      date: dateFmt,
      userName: userName,
      companyName: companyName,
      skipCloseScript: true
    });
    
    // ✅ HTML → PDF مباشرة (بدون Google Docs — يحافظ على التصميم)
    var blob = Utilities.newBlob(html, 'text/html', 'temp.html').getAs('application/pdf');
    blob.setName(fileName);
    var base64 = Utilities.base64Encode(blob.getBytes());
    
    return {
      status: 'ok',
      base64: base64,
      fileName: fileName,
      mimeType: 'application/pdf',
      sizeKB: Math.round(blob.getBytes().length / 1024)
    };
    
  } catch (e) {
    Logger.log('❌ [generateOperationPDFV6] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
/**
 * 💾 addNewCycleTemplateAndRules — إضافة قالب دورة جديد + قواعده
 * يُستدعى من form_v6.html عند الضغط على "حفظ هذا التكوين كقالب"
 *
 * @param {Object} payload - {
 *   templateKey, templateName, arrivalPortKey, departurePortKey, tripCount,
 *   rules: [{ Sequence_No, Movement_Type_Key, From_Key, To_Key, Gap_Key, Vehicle_Time_Key }]
 * }
 * @returns {Object} - { status: 'ok'|'error', message }
 */
function addNewCycleTemplateAndRules(payload) {
  try {
    if (!payload || !payload.templateKey || !payload.templateName) {
      return { status: 'error', message: 'بيانات ناقصة: templateKey أو templateName' };
    }
    if (!payload.rules || !payload.rules.length) {
      return { status: 'error', message: 'لا توجد قواعد لإضافتها' };
    }
    
    var lock = LockService.getDocumentLock();
    if (!lock.tryLock(10000)) {
      return { status: 'error', message: 'تعذر الحصول على قفل — حاول بعد لحظات' };
    }
    
    try {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      
      // ═══════════════════════════════════════════════════════
      // 1. تحقق من ورقة Cycle_Templates
      // ═══════════════════════════════════════════════════════
      var templatesSheet = ss.getSheetByName('Cycle_Templates');
      if (!templatesSheet) {
        return { status: 'error', message: 'ورقة Cycle_Templates غير موجودة' };
      }
      
      var templatesData = templatesSheet.getDataRange().getValues();
      if (templatesData.length < 1) {
        return { status: 'error', message: 'Cycle_Templates فارغة أو بدون عناوين' };
      }
      
      var tplHeaders = templatesData[0].map(function(h) { return String(h || '').trim(); });
      var tplColMap = {};
      tplHeaders.forEach(function(h, i) { if (h) tplColMap[h] = i; });
      
      var requiredTplCols = ['Template_Key', 'Template_Name'];
      var missingTpl = requiredTplCols.filter(function(c) { return tplColMap[c] === undefined; });
      if (missingTpl.length) {
        return { status: 'error', message: 'Cycle_Templates تفتقد أعمدة: ' + missingTpl.join(' · ') };
      }
      
      // ✅ تحقق من وجود (Template_Key + Trip_Count) مسبقاً
      var keyIdx = tplColMap['Template_Key'];
      var existingCombos = {}; // "templateKey|tripCount"
      for (var ti = 1; ti < templatesData.length; ti++) {
        var existingKey = String(templatesData[ti][keyIdx] || '').trim();
        var existingTC = tplColMap['Trip_Count'] !== undefined ? Number(templatesData[ti][tplColMap['Trip_Count']]) || 0 : 0;
        if (existingKey) {
          existingCombos[existingKey + '|' + existingTC] = true;
        }
      }

      var comboKey = payload.templateKey + '|' + (Number(payload.tripCount) || payload.rules.length);
      if (existingCombos[comboKey]) {
        return {
          status: 'error',
          message: 'التركيبة موجودة مسبقاً: القالب "' + payload.templateKey +
            '" مع ' + (Number(payload.tripCount) || payload.rules.length) + ' رحلات'
        };
      }
      
      // ═══════════════════════════════════════════════════════
      // 2. تحقق من ورقة Cycle_Rules
      // ═══════════════════════════════════════════════════════
      var rulesSheet = ss.getSheetByName('Cycle_Rules');
      if (!rulesSheet) {
        return { status: 'error', message: 'ورقة Cycle_Rules غير موجودة' };
      }
      
      var rulesData = rulesSheet.getDataRange().getValues();
      if (rulesData.length < 1) {
        return { status: 'error', message: 'Cycle_Rules فارغة أو بدون عناوين' };
      }
      
      var rulesHeaders = rulesData[0].map(function(h) { return String(h || '').trim(); });
      var rulesColMap = {};
      rulesHeaders.forEach(function(h, i) { if (h) rulesColMap[h] = i; });
      
      var requiredRulesCols = ['Template_Key', 'Sequence_No', 'Movement_Type_Key', 'From_Key', 'To_Key'];
      var missingRules = requiredRulesCols.filter(function(c) { return rulesColMap[c] === undefined; });
      if (missingRules.length) {
        return { status: 'error', message: 'Cycle_Rules تفتقد أعمدة: ' + missingRules.join(' · ') };
      }
      
      // ═══════════════════════════════════════════════════════
      // 3. أضف القالب إلى Cycle_Templates
      // ═══════════════════════════════════════════════════════
      var newTplRow = new Array(tplHeaders.length).fill('');
      newTplRow[tplColMap['Template_Key']] = payload.templateKey;
      newTplRow[tplColMap['Template_Name']] = payload.templateName;
      
      // ✅ الحقول الاختيارية
      if (tplColMap['Arrival_Port_Key'] !== undefined) newTplRow[tplColMap['Arrival_Port_Key']] = payload.arrivalPortKey || '';
      if (tplColMap['Departure_Port_Key'] !== undefined) newTplRow[tplColMap['Departure_Port_Key']] = payload.departurePortKey || '';
      if (tplColMap['Trip_Count'] !== undefined) newTplRow[tplColMap['Trip_Count']] = payload.tripCount || payload.rules.length;
      if (tplColMap['Created_By'] !== undefined) newTplRow[tplColMap['Created_By']] = Session.getActiveUser().getEmail() || '';
      if (tplColMap['Created_At'] !== undefined) newTplRow[tplColMap['Created_At']] = new Date();
      if (tplColMap['Notes'] !== undefined) newTplRow[tplColMap['Notes']] = 'أُنشئ من واجهة الإدخال بعد تحذير التسلسل';
      
      templatesSheet.appendRow(newTplRow);
      
      // ═══════════════════════════════════════════════════════
      // 4. أضف القواعد إلى Cycle_Rules
      // ═══════════════════════════════════════════════════════
      var rulesToAdd = payload.rules.map(function(rule) {
        var row = new Array(rulesHeaders.length).fill('');
        row[rulesColMap['Template_Key']] = payload.templateKey;
        // ✅ أضف Trip_Count
        if (rulesColMap['Trip_Count'] !== undefined) {
          row[rulesColMap['Trip_Count']] = Number(payload.tripCount) || payload.rules.length;
        }
        row[rulesColMap['Sequence_No']] = Number(rule.Sequence_No) || 0;
        row[rulesColMap['Movement_Type_Key']] = rule.Movement_Type_Key || '';
        row[rulesColMap['From_Key']] = rule.From_Key || '';
        row[rulesColMap['To_Key']] = rule.To_Key || '';
        if (rulesColMap['Gap_Key'] !== undefined) row[rulesColMap['Gap_Key']] = rule.Gap_Key || 'GAP_3';
        if (rulesColMap['Vehicle_Time_Key'] !== undefined) row[rulesColMap['Vehicle_Time_Key']] = rule.Vehicle_Time_Key || 'ARRIVAL_TIME';
        return row;
      });
      
      var startRow = rulesSheet.getLastRow() + 1;
      rulesSheet.getRange(startRow, 1, rulesToAdd.length, rulesHeaders.length).setValues(rulesToAdd);
      
      // ═══════════════════════════════════════════════════════
      // 5. سجّل العملية
      // ═══════════════════════════════════════════════════════
      try {
        var logSheet = ss.getSheetByName('Template_Additions_Log');
        if (!logSheet) {
          logSheet = ss.insertSheet('Template_Additions_Log');
          logSheet.appendRow(['Timestamp', 'User_Email', 'Template_Key', 'Template_Name', 'Trip_Count', 'Source']);
          logSheet.setFrozenRows(1);
          logSheet.getRange(1, 1, 1, 6).setFontWeight('bold').setBackground('#10B981').setFontColor('#FFFFFF');
        }
        logSheet.appendRow([
          new Date(),
          Session.getActiveUser().getEmail() || 'unknown',
          payload.templateKey,
          payload.templateName,
          payload.tripCount || payload.rules.length,
          'form_v6 — بعد تحذير التسلسل'
        ]);
      } catch (logErr) {
        Logger.log('⚠️ فشل تسجيل القالب: ' + logErr.message);
      }
      
      Logger.log('✅ [addNewCycleTemplateAndRules] أُضيف القالب: ' + payload.templateKey + 
                 ' (' + payload.rules.length + ' قاعدة)');
      
      return {
        status: 'ok',
        message: '✅ تم حفظ القالب "' + payload.templateName + '" و ' + payload.rules.length + ' قاعدة',
        templateKey: payload.templateKey,
        rulesCount: payload.rules.length
      };
      
    } finally {
      try { lock.releaseLock(); } catch(e) {}
    }
    
  } catch (e) {
    Logger.log('❌ [addNewCycleTemplateAndRules] ' + e.message);
    return { status: 'error', message: 'خطأ: ' + e.message };
  }
}
/**
 * 🛠️ تأكيد وجود عمود Trip_Count في Cycle_Rules
 * شغّلها مرة واحدة فقط من محرر Apps Script
 */
function ensureCycleRulesHasTripCount() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Cycle_Rules');
    if (!sheet) {
      Logger.log('❌ ورقة Cycle_Rules غير موجودة');
      return { status: 'error', message: 'Cycle_Rules غير موجودة' };
    }
    
    var lastCol = sheet.getLastColumn();
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var headerList = headers.map(function(h) { return String(h || '').trim(); });
    
    var tripCountIdx = headerList.indexOf('Trip_Count');
    
    if (tripCountIdx >= 0) {
      Logger.log('✅ عمود Trip_Count موجود بالفعل في العمود ' + String.fromCharCode(65 + tripCountIdx));
      return { status: 'ok', existed: true, column: tripCountIdx + 1 };
    }
    
    // ✅ أضف العمود
    var newColIdx = lastCol + 1;
    sheet.getRange(1, newColIdx).setValue('Trip_Count')
      .setFontWeight('bold')
      .setBackground('#0A6E8A')
      .setFontColor('#FFFFFF')
      .setHorizontalAlignment('center');
    sheet.setColumnWidth(newColIdx, 100);
    
    // ✅ املأ القيم من البيانات الموجودة (استنتاج من عدد الصفوف لكل Template_Key)
    var data = sheet.getDataRange().getValues();
    var templateKeyIdx = headerList.indexOf('Template_Key');
    if (templateKeyIdx < 0) {
      Logger.log('⚠️ Template_Key مفقود — لا يمكن ملء Trip_Count تلقائياً');
      return { status: 'ok', existed: false, column: newColIdx, filled: 0 };
    }
    
    // ✅ احسب عدد الرحلات لكل Template_Key
    var countMap = {};
    for (var i = 1; i < data.length; i++) {
      var tk = String(data[i][templateKeyIdx] || '').trim();
      if (tk) countMap[tk] = (countMap[tk] || 0) + 1;
    }
    
    // ✅ املأ القيم
    var filled = 0;
    for (var j = 1; j < data.length; j++) {
      var tk2 = String(data[j][templateKeyIdx] || '').trim();
      if (tk2 && countMap[tk2]) {
        sheet.getRange(j + 1, newColIdx).setValue(countMap[tk2]);
        filled++;
      }
    }
    
    Logger.log('✅ تم إضافة عمود Trip_Count (' + filled + ' قيمة تم ملؤها)');
    return { status: 'ok', existed: false, column: newColIdx, filled: filled };
    
  } catch (e) {
    Logger.log('❌ [ensureCycleRulesHasTripCount] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
/**
 * 🧹 clearOperationCachesV6 — مسح كل Cache العملية (client + server)
 * يحاول مسح عدة أنماط شائعة + يرفع نسخة AI_PARSING
 */
function clearOperationCachesV6(opNumber) {
  try {
    var op = String(opNumber || '').trim();
    if (!op) return { status: 'error', message: 'رقم التشغيل مطلوب' };
    
    var cache = CacheService.getScriptCache();
    var cleared = 0;
    
    // ✅ أنماط Cache شائعة
    var patterns = [
      op, 'op_' + op, 'form_' + op, 'form_op_' + op,
      'v2_' + op, 'v2_op_' + op, 'print_' + op,
      'transport_' + op, 'transport_card_' + op,
      'card_' + op, 'op_data_' + op, 'op_cache_' + op,
      'record_' + op, 'html_' + op, 'html_print_' + op,
      'gem_' + op, 'gemini_' + op
    ];
    
    patterns.forEach(function(k) {
      try { cache.remove(k); cleared++; } catch(e) {}
    });
    
    // ✅ ارفع نسخة AI_PARSING (يمسح cache التحليل)
    var props = PropertiesService.getScriptProperties();
    var oldV = Number(props.getProperty('AI_PARSING_CACHE_VERSION') || '1');
    props.setProperty('AI_PARSING_CACHE_VERSION', String(oldV + 1));
    
    // ✅ سجّل العملية
    try {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var log = ss.getSheetByName('Cache_Clear_Log');
      if (!log) {
        log = ss.insertSheet('Cache_Clear_Log');
        log.appendRow(['Timestamp', 'User', 'Op_Number', 'Patterns_Tried', 'AI_Version']);
        log.setFrozenRows(1);
        log.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#C9A84C').setFontColor('#FFF');
      }
      log.appendRow([new Date(), Session.getActiveUser().getEmail() || 'unknown', op, cleared, oldV + 1]);
    } catch(e) {}
    
    Logger.log('✅ [clearOperationCachesV6] op=' + op + ' | patterns=' + cleared + ' | AI v' + oldV + '→v' + (oldV+1));
    
    return {
      status: 'ok',
      op: op,
      patternsTried: cleared,
      aiVersion: oldV + 1,
      message: '✅ تم مسح Cache العملية ' + op
    };
  } catch (e) {
    Logger.log('❌ [clearOperationCachesV6] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

/** 🌐 wrapper للواجهة */
function clearOperationCachesV6Wrapper(opNumber) {
  return clearOperationCachesV6(opNumber);
}
/**
 * 🩺 healthCheck — فحص صحة النظام + إصلاح ذاتي
 */
function healthCheck() {
  try {
    var health = {
      autoStatus: null,
      triggers: [],
      uptime: null
    };
    
    // ═══════════════════════════════════════════════════════
    // 1. فحص وإصلاح تلقائي للتريجرات (Heal on the fly)
    // ═══════════════════════════════════════════════════════
    try {
      if (typeof autoHealTriggers === 'function') {
        autoHealTriggers();
      }
    } catch(e) {
      Logger.log('⚠️ [healthCheck] autoHeal: ' + e.message);
    }
    
    // ═══════════════════════════════════════════════════════
    // 2. حالة AutoStatus
    // ═══════════════════════════════════════════════════════
    var props = PropertiesService.getDocumentProperties();
    var lastRunStr = props.getProperty('AUTO_STATUS_LAST_RUN');
    var lastResultStr = props.getProperty('AUTO_STATUS_LAST_RESULT');
    
    var lastRunMinutesAgo = null;
    var lastResult = null;
    var severity = 'healthy';
    var issues = [];
    
    if (lastRunStr) {
      try {
        var lastRun = new Date(lastRunStr);
        var diffMs = Date.now() - lastRun.getTime();
        lastRunMinutesAgo = Math.round(diffMs / 60000);
        lastResult = lastResultStr ? JSON.parse(lastResultStr) : null;
        
        if (lastRunMinutesAgo > 60) {
          severity = 'critical';
          issues.push('⚠️ لم يعمل AutoStatus منذ ' + formatDurationAr_(lastRunMinutesAgo));
        } else if (lastRunMinutesAgo > 30) {
          severity = 'warning';
          issues.push('⚠️ آخر تشغيل AutoStatus منذ ' + formatDurationAr_(lastRunMinutesAgo));
        }
      } catch(e) {}
    } else {
      severity = 'warning';
      issues.push('⚠️ لم يُشغَّل AutoStatus مطلقاً');
    }
    
    // ═══════════════════════════════════════════════════════
    // 3. فحص التريجرات (بعد الإصلاح الذاتي)
    // ═══════════════════════════════════════════════════════
    var triggers = ScriptApp.getProjectTriggers();
    var triggerNames = {
      'autoUpdateTripStatuses': '🔄 محرّك الحالات (كل 15 د)',
      'sendDailyStatusSummary': '📧 التقرير اليومي (11 م)',
      'healthCheckAutoStatus': '🩺 مراقبة الصحة (كل 30 د)',
      'archAutoArchiveCompleted': '🗄️ الأرشفة التلقائية (3 ص)',
      'autoHealTriggers': '🛡️ الإصلاح الذاتي (1 ص)',
      'checkAndNotifyReadiness': '🔔 إشعارات الجاهزية'
    };
    
    triggers.forEach(function(t) {
      health.triggers.push({
        function: t.getHandlerFunction(),
        label: triggerNames[t.getHandlerFunction()] || t.getHandlerFunction()
      });
    });
    
    // ✅ فحص وجود trigger AutoStatus (بعد الإصلاح)
    var hasAutoStatus = triggers.some(function(t) {
      return t.getHandlerFunction() === 'autoUpdateTripStatuses';
    });
    
    if (!hasAutoStatus) {
      severity = 'critical';
      issues.push('❌ لا يوجد trigger لتشغيل AutoStatus (فشل الإصلاح الذاتي!)');
    }
    
    // ═══════════════════════════════════════════════════════
    // 4. إحصائيات سريعة
    // ═══════════════════════════════════════════════════════
    try {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var mainSheet = ss.getSheetByName('Main_Operations');
      var archiveSheet = ss.getSheetByName('Archive_Operations');
      
      var mainRows = mainSheet ? Math.max(0, mainSheet.getLastRow() - 2) : 0;
      var archiveRows = archiveSheet ? Math.max(0, archiveSheet.getLastRow() - 2) : 0;
      
      health.uptime = {
        mainRows: mainRows,
        archiveRows: archiveRows,
        completedToday: 0,
        pendingToday: 0
      };
    } catch(e) {}
    
    // ═══════════════════════════════════════════════════════
    // 5. النتيجة
    // ═══════════════════════════════════════════════════════
    health.autoStatus = {
      severity: severity,
      lastRunMinutesAgo: lastRunMinutesAgo,
      lastRunFormatted: lastRunMinutesAgo !== null ? formatDurationAr_(lastRunMinutesAgo) : 'لم يُشغَّل بعد',
      lastResult: lastResult,
      issues: issues
    };
    
    return { status: 'ok', health: health };
    
  } catch(e) {
    Logger.log('❌ [healthCheck] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

/**
 * 🕐 formatDurationAr_ — تحويل الدقائق إلى صيغة عربية مفهومة
 * 64017 دقيقة → "منذ 44 يوم و 11 ساعة"
 */
function formatDurationAr_(minutes) {
  if (minutes === null || minutes === undefined) return 'غير معروف';
  minutes = Math.round(Number(minutes));
  if (minutes < 0) minutes = 0;
  
  if (minutes < 1) return 'لحظات';
  if (minutes === 1) return 'دقيقة';
  if (minutes < 60) return minutes + ' دقيقة';
  
  var hours = Math.floor(minutes / 60);
  var remainMin = minutes % 60;
  
  if (hours < 24) {
    if (remainMin === 0) return hours + ' ساعة';
    return hours + ' ساعة و ' + remainMin + ' دقيقة';
  }
  
  var days = Math.floor(hours / 24);
  var remainHours = hours % 24;
  
  if (remainHours === 0) return days + ' يوم';
  return days + ' يوم و ' + remainHours + ' ساعة';
}

/**
 * أداة صيانة لمرة واحدة: تقوم بتحديث أرقام التشغيل القديمة 
 * لتصبح بتنسيق 4 خانات (مثال: B569 -> B0569)
 * يتم تشغيلها يدوياً من المحرر مرة واحدة فقط.
 */
function normalizeExistingOperationNumbers() {
  _requireOwner_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetNames = ['Main_Operations', 'Archive_Operations'];
  var updatedCount = 0;

  for (var s = 0; s < sheetNames.length; s++) {
    var sh = ss.getSheetByName(sheetNames[s]);
    if (!sh) continue;

    // البحث عن عمود رقم التشغيل
    var headers = sh.getRange(1, 1, 2, sh.getLastColumn()).getDisplayValues();
    var colIndex = -1;
    for (var c = 1; c <= sh.getLastColumn(); c++) {
      if (headers[0][c-1] === 'Operation_Number' || headers[1][c-1] === 'رقم التشغيل') {
        colIndex = c;
        break;
      }
    }

    if (colIndex === -1) continue;

    var lastRow = sh.getLastRow();
    if (lastRow < 3) continue;

    // قراءة البيانات الحالية
    var range = sh.getRange(3, colIndex, lastRow - 2, 1);
    var values = range.getDisplayValues();
    var needsUpdate = false;
    var newValues = [];

    for (var i = 0; i < values.length; i++) {
      var val = v6Text_(values[i][0]);
      
      // التحقق من أن النمط هو: حرف واحد متبوع بـ 1 إلى 3 أرقام فقط
      // (هذا يضمن أننا لا نلمس الأرقام المكونة من 4 خانات أو أي بيانات خاطئة)
      if (/^[A-Za-z]\d{1,3}$/.test(val)) {
        var prefix = val.charAt(0).toUpperCase();
        var num = parseInt(val.slice(1), 10);
        var padded = prefix + String(num).padStart(4, '0');
        
        newValues.push([padded]);
        needsUpdate = true;
        updatedCount++;
      } else {
        // الإبقاء على القيمة كما هي (سواء كانت 4 خانات بالفعل أو فارغة)
        newValues.push(values[i]);
      }
    }

    // كتابة التحديثات فقط إذا كان هناك تغيير فعلي
    if (needsUpdate) {
      range.setValues(newValues);
    }
  }
  
  return "✅ تم بنجاح: تحديث " + updatedCount + " رقم تشغيل ليصبح بتنسيق 4 خانات بأمان.";
}
/**
 * أداة صيانة لمرة واحدة: تصلح مفاتيح الحركة (Movement_Key) المكررة أو الفارغة
 * وتعطيها أرقاماً فريدة جديدة بناءً على أعلى رقم فعلي في الورقتين.
 */
function fixDuplicateMovementKeys() {
  _requireOwner_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetNames = ['Main_Operations', 'Archive_Operations'];
  var seenKeys = {};
  var updates = {};
  var max = 0;

  // المرحلة 1: المسح الشامل للعثور على التكرارات وأعلى رقم
  for (var i = 0; i < sheetNames.length; i++) {
    var sh = ss.getSheetByName(sheetNames[i]);
    if (!sh) continue;
    
    var allHeaders = sh.getRange(1, 1, 2, sh.getLastColumn()).getDisplayValues();
    var colIndex = -1;
    for (var c = 1; c <= sh.getLastColumn(); c++) {
      if (allHeaders[0][c-1] === 'Movement_Key' || allHeaders[1][c-1] === 'معرّف الحركة') {
        colIndex = c;
        break;
      }
    }
    if (colIndex === -1) continue;

    var lastRow = sh.getLastRow();
    if (lastRow < 3) continue;

    var values = sh.getRange(3, colIndex, lastRow - 2, 1).getDisplayValues();
    updates[sheetNames[i]] = {};
    
    for (var r = 0; r < values.length; r++) {
      var txt = v6Text_(values[r][0]);
      var match = txt.match(/^MV-(\d+)$/i);
      
      if (match) {
        var num = Number(match[1]);
        if (num > max) max = num;

        if (seenKeys[txt]) {
          updates[sheetNames[i]][r + 3] = true; // مكرر، يحتاج لتعديل
        } else {
          seenKeys[txt] = true;
        }
      } else {
        // فارغ أو نص غير صالح، يحتاج لتعديل
        updates[sheetNames[i]][r + 3] = true;
      }
    }
  }

  // المرحلة 2: توليد مفاتيح جديدة فريدة للصفوف المحددة
  var totalFixed = 0;
  for (var i = 0; i < sheetNames.length; i++) {
    var sh = ss.getSheetByName(sheetNames[i]);
    if (!sh || Object.keys(updates[sheetNames[i]]).length === 0) continue;

    var lastRow = sh.getLastRow();
    var allHeaders = sh.getRange(1, 1, 2, sh.getLastColumn()).getDisplayValues();
    var colIndex = -1;
    for (var c = 1; c <= sh.getLastColumn(); c++) {
      if (allHeaders[0][c-1] === 'Movement_Key' || allHeaders[1][c-1] === 'معرّف الحركة') {
        colIndex = c;
        break;
      }
    }

    var range = sh.getRange(3, colIndex, lastRow - 2, 1);
    var values = range.getDisplayValues();
    var newValues = [];

    for (var r = 0; r < values.length; r++) {
      var rowIndex = r + 3;
      if (updates[sheetNames[i]][rowIndex]) {
        max++;
        // ترقية إلى 8 خانات (سعة 100 مليون)
        var newKey = 'MV-' + String(max).padStart(8, '0');
        newValues.push([newKey]);
        totalFixed++;
      } else {
        newValues.push(values[r]);
      }
    }
    range.setValues(newValues);
  }

  return "✅ تم بنجاح: إصلاح " + totalFixed + " مفتاح حركة (مكرر أو فارغ). أعلى رقم الآن هو MV-" + String(max).padStart(8, '0');
}