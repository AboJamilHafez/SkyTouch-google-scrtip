/**
 * ═══════════════════════════════════════════════════════════════════
 * PrintStandalone.gs — توليد بطاقات الطباعة المستقلة
 * ═══════════════════════════════════════════════════════════════════
 * يعتمد على:
 *   - getDriverMergeData(date)  ← من Code.gs
 *   - driverAI_buildBatchTableHTML_(trips, options)  ← من DriverAI_Extras.gs
 *   - getUserDataByEmail(email)  ← من Code.gs
 * ═══════════════════════════════════════════════════════════════════
 */

function printStandaloneGenerateCard(type, date, transport, umrah, lang, selectorValue) {
  try {
    if (!type || !date) {
      return '<html><head><meta charset="UTF-8"></head><body style="font-family:Tajawal;padding:40px;text-align:center;color:#EF4444;"><h2>⚠️ نوع البطاقة أو التاريخ مفقود</h2></body></html>';
    }

    lang = String(lang || 'AR').toUpperCase();
    if (['AR','EN','BN','UR'].indexOf(lang) < 0) lang = 'AR';
    selectorValue = String(selectorValue || '').trim();

    var allTrips = getDriverMergeData(date) || [];
    var trips = [];
    var title = '';
    var fileName = '';
    var dateFmt = String(date).replace(/-/g, '/');

    // ═══════════════════════════════════════════════════════════════
    // بناء التسمية + تجهيز الرحلات
    // ═══════════════════════════════════════════════════════════════

    if (type === 'agent_master') {
      title = 'تقرير المناديب الشامل';
      fileName = 'تقرير المناديب ' + dateFmt;
      trips = allTrips.slice();

    } else if (type === 'makkah' || type === 'madinah' || type === 'jeddah_airport' ||
               type === 'madinah_airport' || type === 'taif_airport') {
      var fromMap = {
        'makkah': 'مكة المكرمة', 'madinah': 'المدينة المنورة',
        'jeddah_airport': 'مطار جدة', 'madinah_airport': 'مطار المدينة',
        'taif_airport': 'مطار الطائف'
      };
      var titleMap = {
        'makkah': 'مناديب مكة المكرمة', 'madinah': 'مناديب المدينة المنورة',
        'jeddah_airport': 'مناديب مطار جدة', 'madinah_airport': 'مناديب مطار المدينة',
        'taif_airport': 'مناديب مطار الطائف'
      };
      var fv = fromMap[type] || '';
      title = titleMap[type] || 'مناديب';
      fileName = title + ' ' + dateFmt;
      trips = allTrips.filter(function(t) {
        return String(t.From || '').indexOf(fv) >= 0;
      });

    } else if (type === 'drivers') {
      title = 'طلب بيانات السائقين';
      fileName = 'طلب سائقين - ' + transport + ' - ' + dateFmt;
      trips = allTrips.filter(function(t) {
        if (!transport) return false;
        var tc = String(t.Transport_Company || '') + ' ' + String(t.Main_Transport_Company || '');
        return tc.indexOf(transport) >= 0;
      });

    } else if (type === 'dispatch') {
      title = 'طلب تفويج';
      fileName = 'طلب تفويج - ' + umrah + ' - ' + dateFmt;
      var allowedDispatch = ['وصول / استقبال', 'استقبال فقط', 'بين المدن', 'مغادرة', 'مقطع واحد'];
      trips = allTrips.filter(function(t) {
        var mU = !umrah || String(t.Umrah_Company || '').indexOf(umrah) >= 0;
        return mU && allowedDispatch.indexOf(t.Movement_Type) >= 0;
      });

    } else if (type === 'custom_dispatch') {
      title = 'تفويج مخصص';
      fileName = 'تفويج مخصص - ' + transport + ' - ' + umrah + ' - ' + dateFmt;
      var allowedCustom = ['وصول / استقبال', 'استقبال فقط', 'بين المدن', 'مغادرة', 'مقطع واحد'];
      trips = allTrips.filter(function(t) {
        var mU = !umrah || String(t.Umrah_Company || '').indexOf(umrah) >= 0;
        var tc = String(t.Transport_Company || '') + ' ' + String(t.Main_Transport_Company || '');
        var mT = !transport || tc.indexOf(transport) >= 0;
        return mU && mT && allowedCustom.indexOf(t.Movement_Type) >= 0;
      });

    // ═══════════════════════════════════════════════════════════════
    // ✅ الأنواع الجديدة — بطاقات فردية باختيار
    // ═══════════════════════════════════════════════════════════════
    } else if (type === 'single_operation') {
      if (!selectorValue) return _emptyCard_('⚠️ لم تختر رقم التشغيل');
      trips = allTrips.filter(function(t) {
        return String(t.Operation_Number || '').trim() === selectorValue;
      });
      
      // ✅ تسمية غنية: رقم التشغيل (تاريخ) (العمرة) (كل المجموعات) الوكيل
      var first = trips[0] || {};
      var opNum = String(first.Operation_Number || selectorValue).trim();
      var umrahCo = String(first.Umrah_Company || '').trim();
      var agent = String(first.Foreign_Agent || '').trim();
      
      // جمع المجموعات الفردية (13 رقماً لكل واحدة)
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
      
      var fp = [opNum, '(' + dateFmt + ')'];
      if (umrahCo) fp.push('(' + umrahCo + ')');
      if (gsList.length) fp.push('(' + gsList.join(' ') + ')');
      if (agent) fp.push(agent);
      
      fileName = fp.join(' ');
      title = 'بطاقة ' + opNum;

    } else if (type === 'single_group') {
      if (!selectorValue) return _emptyCard_('⚠️ لم تختر رقم المجموعة');
      trips = allTrips.filter(function(t) {
        return String(t.Group_Number || '').trim() === selectorValue;
      });
      
      // ✅ نفس النمط — لكن رقم التشغيل من الرحلة
      var first2 = trips[0] || {};
      var op2 = String(first2.Operation_Number || '').trim();
      var umrah2 = String(first2.Umrah_Company || '').trim();
      var agent2 = String(first2.Foreign_Agent || '').trim();
      
      var gs2Set = {};
      trips.forEach(function(t) {
        var g = String(t.Group_Number || '').trim();
        if (!g) return;
        g.split(/\s+/).forEach(function(p) {
          p = p.trim();
          if (p.length >= 10 && /^\d+$/.test(p)) gs2Set[p] = true;
        });
      });
      var gs2List = Object.keys(gs2Set);
      
      var fp2 = [];
      if (op2) fp2.push(op2);
      fp2.push('(' + dateFmt + ')');
      if (umrah2) fp2.push('(' + umrah2 + ')');
      if (gs2List.length) fp2.push('(' + gs2List.join(' ') + ')');
      if (agent2) fp2.push(agent2);
      
      fileName = fp2.join(' ');
      title = 'بطاقة مجموعة';

    } else if (type === 'agent_trips') {
      if (!selectorValue) {
        return _emptyCard_('⚠️ لم تختر الوكيل');
      }
      trips = allTrips.filter(function(t) {
        return String(t.Foreign_Agent || '').trim() === selectorValue;
      });
      fileName = 'رحلات الوكيل ' + selectorValue + ' - ' + dateFmt;
      title = 'رحلات الوكيل ' + selectorValue;

    } else {
      return _emptyCard_('⚠️ نوع غير معروف: ' + type);
    }

    // ═══════════════════════════════════════════════════════════════
    // لا توجد بيانات
    // ═══════════════════════════════════════════════════════════════
    if (!trips.length) {
      return _emptyCard_('📭 لا توجد رحلات مطابقة');
    }

    // ═══════════════════════════════════════════════════════════════
    // بيانات المستخدم
    // ═══════════════════════════════════════════════════════════════
    var userName = 'إدارة التشغيل';
    var companyName = 'SkyTouch';
    try {
      var email = Session.getActiveUser().getEmail() || '';
      if (email) {
        var ud = getUserDataByEmail(email);
        if (ud) {
          if (lang === 'EN' || lang === 'BN') {
            userName = ud.name_en || ud.name || userName;
            companyName = ud.company_en || ud.company || companyName;
          } else {
            userName = ud.name || userName;
            companyName = ud.company || companyName;
          }
        }
      }
    } catch (e) { Logger.log('⚠️ [printStandalone] user info: ' + e.message); }

    // ═══════════════════════════════════════════════════════════════
    // توليد HTML
    // ═══════════════════════════════════════════════════════════════
    // ✅ اختر القالب حسب النوع
    var fullHtml = '';
    
    // ═══════════════════════════════════════════════════════════
    // 1. طلب بيانات السائقين — قالب خاص (بدون أعمدة سائق)
    // ═══════════════════════════════════════════════════════════
    if (type === 'drivers') {
      fullHtml = driverAI_buildDriverRequestCardHTML_(trips, {
        printTitle: title,
        fileName: fileName,
        date: date,
        transportCompany: transport,
        userName: userName,
        companyName: companyName
      });
    }
    // ═══════════════════════════════════════════════════════════
    // 2. طلب تفويج / تفويج مخصص — قالب التفويج
    // ═══════════════════════════════════════════════════════════
    else if (type === 'dispatch' || type === 'custom_dispatch') {
      fullHtml = driverAI_buildDispatchCardHTML_(trips, {
        printTitle: title,
        fileName: fileName,
        date: date,
        umrahCompany: umrah,
        transportCompany: transport,
        userName: userName,
        companyName: companyName
      });
    }
    // ═══════════════════════════════════════════════════════════
    // 3. باقي البطاقات → قالب الجدول العام (بما فيها single_operation/single_group)
    // ═══════════════════════════════════════════════════════════
    else {
      fullHtml = driverAI_buildBatchTableHTML_(trips, {
        printTitle: title,
        fileName: fileName,
        date: date,
        userName: userName,
        companyName: companyName,
        includeSignature: true
      });
    }
    
    // 🌐 ترجمة البطاقة حسب اللغة
    var trCount = 0;
    try {
      var loc = _skLocalizeHtml_(fullHtml, lang);
      fullHtml = loc.html; trCount = loc.n;
    } catch (eL) { Logger.log('⚠️ [lang] ' + eL.message); }

    // ✅ استخراج التسمية من HTML + تطبيع UTF-8
    var titleMatch = fullHtml.match(/<title>([^<]+)<\/title>/i);
    var extractedTitle = titleMatch ? titleMatch[1] : fileName;
    // ✅ تطبيع Unicode (يمنع الأحرف المشوّهة)
    try {
      extractedTitle = String(extractedTitle).normalize('NFC');
      fileName = String(fileName).normalize('NFC');
    } catch(e) {}
    
    return {
      html: fullHtml,
      title: extractedTitle,
      tr: trCount
    };

  } catch (e) {
    Logger.log('❌ [printStandaloneGenerateCard] ' + e.message);
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body style="font-family:Tajawal;padding:40px;text-align:center;color:#EF4444;">' +
      '<h2>❌ خطأ في توليد البطاقة</h2><p>' + (e.message || e) + '</p></body></html>';
  }
}

// ============================================================
// 🌐 ترجمة البطاقات المطبوعة (AR/UR = العمود العربي | EN/BN = العمود الإنجليزي)
// ============================================================
function _skNorm_(s) {
  return String(s == null ? '' : s).replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/\s+/g, ' ').trim();
}

// [العربي, English, বাংলা, اردو]
var SK_LABELS_ = [
  ['نظام إدارة العمليات', 'Operations Management System', 'অপারেশন ম্যানেজমেন্ট সিস্টেম', 'آپریشنز مینجمنٹ سسٹم'],
  ['طلب بيانات السائقين', 'Driver Details Request', 'ড্রাইভারের তথ্য অনুরোধ', 'ڈرائیور کی تفصیلات کی درخواست'],
  ['طلب تفويج', 'Dispatch Request', 'ডিসপ্যাচ অনুরোধ', 'ڈسپیچ کی درخواست'],
  ['تفويج مخصص', 'Custom Dispatch', 'কাস্টম ডিসপ্যাচ', 'مخصوص ڈسپیچ'],
  ['تقرير المناديب الشامل', 'Comprehensive Representatives Report', 'সমন্বিত প্রতিনিধি প্রতিবেদন', 'جامع نمائندگان رپورٹ'],
  ['تقرير العمليات', 'Operations Report', 'অপারেশন প্রতিবেদন', 'آپریشنز رپورٹ'],
  ['بطاقة مجموعة', 'Group Card', 'গ্রুপ কার্ড', 'گروپ کارڈ'],
  ['السادة عمليات', 'Dear Operations Team at', 'প্রিয় অপারেশন টিম,', 'محترم آپریشنز ٹیم'],
  ['السادة عمليات شركة', 'Dear Operations Team of', 'প্রিয় অপারেশন টিম, কোম্পানি', 'محترم آپریشنز ٹیم، کمپنی'],
  ['المحترمين،', ',', ',', '،'],
  ['،', ',', ',', '،'],
  ['يرجى تزويدنا ببيانات السائقين والمركبات مع ضمان ابلاغهم ووصولهم في المواعيد المحددة للتحركات التالية ليوم',
    'Please provide us with the drivers and vehicles details, ensuring they are informed and arrive at the scheduled times for the following movements on',
    'অনুগ্রহ করে ড্রাইভার ও যানবাহনের তথ্য দিন এবং নিশ্চিত করুন তারা অবহিত হয়েছেন ও নির্ধারিত সময়ে পৌঁছাবেন, নিম্নলিখিত মুভমেন্টের জন্য, তারিখ:',
    'براہ کرم ڈرائیوروں اور گاڑیوں کی تفصیلات فراہم کریں اور یقینی بنائیں کہ انہیں اطلاع دی گئی ہو اور وہ درج ذیل نقل و حرکت کے لیے مقررہ وقت پر پہنچیں، بتاریخ'],
  ['. وفي حال وجود اي اختلاف او تغيير يرجى ابلاغنا فوراً.',
    '. If there is any difference or change, please notify us immediately.',
    '। কোনো পার্থক্য বা পরিবর্তন হলে অনুগ্রহ করে অবিলম্বে আমাদের জানান।',
    '۔ کسی بھی فرق یا تبدیلی کی صورت میں براہ کرم فوراً ہمیں آگاہ کریں۔'],
  ['يرجى اعتماد التحركات التالية وتزويدنا بالتفويجات اللازمة ليوم',
    'Please approve the following movements and provide us with the required dispatches for',
    'অনুগ্রহ করে নিম্নলিখিত মুভমেন্ট অনুমোদন করুন এবং প্রয়োজনীয় ডিসপ্যাচ দিন, তারিখ:',
    'براہ کرم درج ذیل نقل و حرکت کی منظوری دیں اور ضروری ڈسپیچ فراہم کریں، بتاریخ'],
  ['شاكرين ومقدرين تعاونكم.', 'Thank you for your kind cooperation.', 'আপনাদের সহযোগিতার জন্য ধন্যবাদ।', 'آپ کے تعاون کا شکریہ۔'],
  ['التشغيل', 'Operation', 'অপারেশন', 'آپریشن'],
  ['المسار', 'Route', 'রুট', 'روٹ'],
  ['النوع', 'Type', 'ধরন', 'قسم'],
  ['نوع الحركة', 'Movement Type', 'মুভমেন্টের ধরন', 'حرکت کی قسم'],
  ['الحضور / الرحلة', 'Arrival / Flight', 'আগমন / ফ্লাইট', 'آمد / پرواز'],
  ['الركاب', 'Passengers', 'যাত্রী', 'مسافر'],
  ['الوكيل', 'Agent', 'এজেন্ট', 'ایجنٹ'],
  ['المجموعة', 'Group', 'গ্রুপ', 'گروپ'],
  ['بيانات السائق', 'Driver Details', 'ড্রাইভারের তথ্য', 'ڈرائیور کی تفصیلات'],
  ['(للاستكمال)', '(to be completed)', '(পূরণ করতে হবে)', '(تکمیل کے لیے)'],
  ['السائق / شركة النقل', 'Driver / Transport Company', 'ড্রাইভার / পরিবহন কোম্পানি', 'ڈرائیور / ٹرانسپورٹ کمپنی'],
  ['ملاحظات', 'Notes', 'মন্তব্য', 'نوٹس'],
  ['ملخص التقرير', 'Report Summary', 'প্রতিবেদনের সারসংক্ষেপ', 'رپورٹ کا خلاصہ'],
  ['الرحلات', 'Trips', 'ট্রিপ', 'سفر'],
  ['المناطق', 'Regions', 'অঞ্চল', 'علاقے'],
  ['المجموعات', 'Groups', 'গ্রুপসমূহ', 'گروپس'],
  ['مُعيَّن', 'Assigned', 'নিযুক্ত', 'مقرر'],
  ['بدون سائق', 'No Driver', 'ড্রাইভার নেই', 'بغیر ڈرائیور'],
  ['غير محدد', 'Not assigned', 'নির্ধারিত নয়', 'مقرر نہیں'],
  ['إدارة التشغيل', 'Operations Management', 'অপারেশন ম্যানেজমেন্ট', 'آپریشنز مینجمنٹ'],
  ['للاستفسار: تواصل مع إدارة العمليات', 'For inquiries, contact Operations Management', 'জিজ্ঞাসার জন্য অপারেশন ম্যানেজমেন্টের সাথে যোগাযোগ করুন', 'استفسار کے لیے آپریشنز مینجمنٹ سے رابطہ کریں'],
  ['معتمد', 'Approved', 'অনুমোদিত', 'منظور شدہ'],
  ['مناطق أخرى', 'Other Areas', 'অন্যান্য এলাকা', 'دیگر علاقے']
];
// نصوص متبوعة باسم أو رقم
var SK_PREFIXES_ = [
  ['وثيقة رسمية من ', 'Official document from ', 'সরকারি নথি, প্রেরক: ', 'سرکاری دستاویز از ', false],
  ['بطاقة ', 'Card ', 'কার্ড ', 'کارڈ ', false],
  ['رحلات الوكيل ', 'Agent trips ', 'এজেন্টের ট্রিপ ', 'ایجنٹ کے سفر ', false],
  ['مناديب ', 'Representatives ', 'প্রতিনিধি ', 'نمائندگان ', true]
];
// احتياطي إن لم تكن الأسماء في ورقة Lists
var SK_DATA_FALLBACK_ = {
  'مكة المكرمة': 'Makkah', 'المدينة المنورة': 'Madinah', 'مطار جدة': 'Jeddah Airport',
  'مطار المدينة': 'Madinah Airport', 'مطار الطائف': 'Taif Airport'
};

function _skLoadListMaps_() {
  var key = 'sk_lists_en_v1';
  try {
    var c = CacheService.getScriptCache().get(key);
    if (c) return JSON.parse(c);
  } catch (e0) {}
  var map = {};
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Lists');
    if (sh) {
      var data = sh.getDataRange().getValues();
      var h = (data[0] || []).map(function (x) { return String(x).trim(); });
      [['Locations', 'Location_Name_EN'], ['Umrah_Companies', 'Umrah_Company_EN'],
       ['Transport_Companies', 'Transport_Companies_EN'], ['Movement_Types', 'Movement_Types_EN']].forEach(function (p) {
        var a = h.indexOf(p[0]), b = h.indexOf(p[1]);
        if (a < 0 || b < 0) return;
        for (var i = 1; i < data.length; i++) {
          var ar = String(data[i][a] || '').trim(), en = String(data[i][b] || '').trim();
          if (ar && en) map[_skNorm_(ar)] = en;
        }
      });
    }
  } catch (e1) { Logger.log('⚠️ [lang] Lists: ' + e1.message); }
  Object.keys(SK_DATA_FALLBACK_).forEach(function (k) { if (!map[_skNorm_(k)]) map[_skNorm_(k)] = SK_DATA_FALLBACK_[k]; });
  try { CacheService.getScriptCache().put(key, JSON.stringify(map), 300); } catch (e2) {}
  return map;
}

function _skLocalizeHtml_(html, lang) {
  html = String(html || '');
  lang = String(lang || 'AR').toUpperCase();
  var li = { EN: 1, BN: 2, UR: 3 }[lang];
  if (!li) return { html: html, n: 0 };
  var useEn = (lang === 'EN' || lang === 'BN');
  var dataMap = useEn ? _skLoadListMaps_() : {};
  var dict = {};
  SK_LABELS_.forEach(function (r) { dict[_skNorm_(r[0])] = r[li]; });
  var n = 0;

  var keep = [];
  html = html.replace(/<(script|style|title)\b[\s\S]*?<\/\1>/gi, function (m) {
    keep.push(m); return '\u0001' + (keep.length - 1) + '\u0002';
  });

  var PRE = /^(\s*(?:[^\u0600-\u06FFA-Za-z0-9\s()\[\]\.,،:;!?\-\/\u0001\u0002]+\s*)*)([\s\S]*?)(\s*)$/;
  html = html.replace(/>([^<>]+)</g, function (full, txt) {
    var m = txt.match(PRE);
    if (!m || !m[2]) return full;
    var core = _skNorm_(m[2]), out = null, i;
    if (dict.hasOwnProperty(core)) out = dict[core];
    if (out === null) {
      for (i = 0; i < SK_PREFIXES_.length; i++) {
        var p = SK_PREFIXES_[i], pk = _skNorm_(p[0]);
        if (core.indexOf(pk + ' ') === 0 || core === pk) {
          var rest = core.slice(pk.length).trim();
          if (p[4] && useEn && dataMap.hasOwnProperty(rest)) rest = dataMap[rest];
          out = p[li] + rest; break;
        }
      }
    }
    if (out === null && useEn && dataMap.hasOwnProperty(core)) out = dataMap[core];
    if (out === null) return full;
    n++;
    return '>' + m[1] + out + m[3] + '<';
  });

  html = html.replace(/\u0001(\d+)\u0002/g, function (a, i) { return keep[+i]; });

  if (useEn) {
    html = html.replace(/<html([^>]*)>/i, function (a, attrs) {
      return '<html' + attrs.replace(/dir="rtl"/i, 'dir="ltr"').replace(/lang="ar"/i, 'lang="' + (lang === 'BN' ? 'bn' : 'en') + '"') + '>';
    });
    html = html.replace('</head>', '<style>.hdr-meta{text-align:right!important;direction:ltr!important;}.td-route,.td-drv{text-align:left!important;direction:ltr!important;}' +
      (lang === 'BN' ? 'body,td,th{font-family:"Noto Sans Bengali",Tajawal,sans-serif!important;}' : '') + '</style>' +
      (lang === 'BN' ? '<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;700;900&display=swap" rel="stylesheet">' : '') + '</head>');
  } else {
    html = html.replace(/<html([^>]*)>/i, function (a, attrs) { return '<html' + attrs.replace(/lang="ar"/i, 'lang="ur"') + '>'; });
  }
  html = html.replace(/<\/strong>\s+([,،])/g, '</strong>$1');
  return { html: html, n: n };
}
// ✅ بطاقة فارغة (رسالة)
function _emptyCard_(msg) {
  return '<!DOCTYPE html><html dir="rtl"><head><meta charset="UTF-8">' +
    '<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;700;900&display=swap" rel="stylesheet">' +
    '</head><body style="font-family:Tajawal;padding:60px 40px;text-align:center;color:#64748b;background:#f8fafc;margin:0;">' +
    '<div style="font-size:70px;margin-bottom:24px;">📭</div>' +
    '<h2 style="color:#0A6E8A;margin:0 0 12px;font-size:24px;">' + msg + '</h2>' +
    '<p style="font-size:12px;color:#94a3b8;">يمكنك إغلاق هذه النافذة والعودة للنظام</p>' +
    '</body></html>';
}
// ═══════════════════════════════════════════════════════════════════
// 📤 توليد PDF base64 — للمشاركة المباشرة
// ═══════════════════════════════════════════════════════════════════
function printStandaloneGeneratePDF(type, date, transport, umrah, lang, selector) {
  try {
    var result = printStandaloneGenerateCard(type, date, transport, umrah, lang, selector);
    
    var html = (result && result.html) ? result.html : result;
    var title = (result && result.title) ? result.title : 'بطاقة';
    
    if (!html || typeof html !== 'string') {
      return { status: 'error', message: 'فشل توليد HTML' };
    }
    
    // ✅ HTML → PDF مباشرة (بدون Google Docs)
    var fileName = title.replace(/[\/\\:*?"<>|]/g, '_') + '.pdf';
    var blob = Utilities.newBlob(html, 'text/html', 'temp.html').getAs('application/pdf');
    blob.setName(fileName);
    var base64 = Utilities.base64Encode(blob.getBytes());
    
    return {
      status: 'ok',
      base64: base64,
      fileName: fileName,
      fileNameEncoded: encodeURIComponent(fileName),
      mimeType: 'application/pdf',
      sizeKB: Math.round(blob.getBytes().length / 1024)
    };
    
  } catch (e) {
    Logger.log('❌ [printStandaloneGeneratePDF] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════
// 🧪 اختبار توليد PDF
// ═══════════════════════════════════════════════════════════════════
function testPdfGenerationFixed() {
  var result = generateOperationPDFV6('B366', '480901161301 DFSEDRF3546');
  Logger.log('═══════════════════════');
  Logger.log('📊 Status: ' + result.status);
  if (result.status === 'ok') {
    Logger.log('📦 Size: ' + result.sizeKB + ' KB');
    Logger.log('📄 Base64 length: ' + result.base64.length);
    Logger.log('📁 FileName: ' + result.fileName);
    
    // ✅ احفظ الملف في Drive للتحقق
    var blob = Utilities.newBlob(Utilities.base64Decode(result.base64), 'application/pdf', result.fileName);
    var file = DriveApp.createFile(blob);
    Logger.log('✅ تم الحفظ في Drive: ' + file.getUrl());
  } else {
    Logger.log('❌ Error: ' + result.message);
  }
  Logger.log('═══════════════════════');
}
// ═══════════════════════════════════════════════════════════════════
// 🔲 QR إلى base64 (مع Cache 6 ساعات)
// ═══════════════════════════════════════════════════════════════════
function _getQRBase64Cached_(text) {
  try {
    var cache = CacheService.getScriptCache();
    var key = 'qr_' + Utilities.base64EncodeWebSafe(String(text)).substring(0, 40);
    var cached = cache.get(key);
    if (cached) return cached;
    
    var url = 'https://api.qrserver.com/v1/create-qr-code/?size=144x144&margin=1&data=' + encodeURIComponent(text);
    var response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (response.getResponseCode() !== 200) return '';
    
    var blob = response.getBlob();
    var dataUrl = 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
    cache.put(key, dataUrl, 21600);
    return dataUrl;
  } catch(e) {
    Logger.log('⚠️ QR fetch: ' + e.message);
    return '';
  }
}

// ═══════════════════════════════════════════════════════════════════
// 🖨️ HTML جاهز للطباعة من form_v6 (QR base64 — بدون تحميل خارجي)
// ═══════════════════════════════════════════════════════════════════
function getTransportCardHTMLForPrint(op, group) {
  try {
    if (!op) return { status: 'error', message: 'رقم التشغيل مطلوب' };
    
    // ✅ Cache للـ HTML الكامل (5 دقائق)
    var cache = CacheService.getScriptCache();
    var cacheKey = 'print_html_v2_' + op + '_' + String(group || '').substring(0, 25);
    var cached = cache.get(cacheKey);
    if (cached) {
      try { 
        Logger.log('⚡ [Print] من الكاش: ' + op);
        return JSON.parse(cached); 
      } catch(e) {}
    }
    
    var r = getFormV2Operation(op);
    if (!r || !r.status) {
      return { status: 'error', message: (r && r.message) || 'لم يُعثر على الرحلة' };
    }
    var trips = r.trips || [];
    if (!trips.length) return { status: 'error', message: 'لا توجد رحلات' };
    
    var grp = String(group || (r.record && r.record.Group_Number) || '').trim();
    var qrText = op + '|' + String(trips[0].Date || '').replace(/-/g, '/') + '|' + grp.substring(0, 30);
    var qrBase64 = _getQRBase64Cached_(qrText);
    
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
    
    var dateFmt = String(trips[0].Date || '').replace(/-/g, '/');
    var umrahCo = String(trips[0].Umrah_Company || '').trim();
    var agent = String(trips[0].Foreign_Agent || '').trim();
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
    var fileName = fname.join(' ');
    
    var html = driverAI_buildTransportCardHTML_(trips, {
      fileName: fileName,
      date: dateFmt,
      userName: userName,
      companyName: companyName,
      qrBase64: qrBase64,
      skipAutoPrint: true
    });
    
    var titleMatch = html.match(/<title>([^<]+)<\/title>/i);
    var title = titleMatch ? titleMatch[1] : fileName;
    
    var result = { status: 'ok', html: html, title: title };
    
    // ✅ احفظ في Cache 5 دقائق
    try { cache.put(cacheKey, JSON.stringify(result), 300); } catch(e) {}
    
    return result;
  } catch(e) {
    Logger.log('❌ [getTransportCardHTMLForPrint] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

// ═══════════════════════════════════════════════════════════════════
// 📤 توليد PDF موحّد — يستخدمه driver_merge_v2 و form_v6
// ═══════════════════════════════════════════════════════════════════
function generatePrintBatchPDF(templateId, date, transport, umrah, selector, clientTrips) {
  try {
    var trips = (clientTrips && clientTrips.length) ? clientTrips : (getDriverMergeData(date) || []);
    
    Logger.log('📊 [generatePrintBatchPDF] template=' + templateId +
               ' | client=' + (clientTrips ? clientTrips.length : 0) +
               ' | final=' + trips.length);
    
    if (!trips.length) {
      return { status: 'error', message: 'لا توجد رحلات (client=' + (clientTrips ? clientTrips.length : 0) + ')' };
    }
    
    // ✅ فلترة
    var filtered = _filterTripsByTemplate_(trips, templateId, transport, umrah, selector);
    Logger.log('📊 [generatePrintBatchPDF] filtered=' + filtered.length);
    
    if (!filtered.length) {
      return { status: 'error', message: 'لا توجد رحلات للفلتر: ' + templateId };
    }
    
    // ✅ بيانات المستخدم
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
    
    // ✅ بناء الاسم
    var first = filtered[0] || {};
    var dateFmt = String(first.Date || date || '').replace(/-/g, '/');
    var umrahCo = String(first.Umrah_Company || '').trim();
    var agent = String(first.Foreign_Agent || '').trim();
    var opNo = String(first.Operation_Number || '').trim();
    
    var gsSet = {};
    filtered.forEach(function(t) {
      var g = String(t.Group_Number || '').trim();
      if (!g) return;
      g.split(/\s+/).forEach(function(p) {
        p = p.trim();
        if (p.length >= 10 && /^\d+$/.test(p)) gsSet[p] = true;
      });
    });
    var gsList = Object.keys(gsSet);
    
    var titleParts = [];
    if (templateId === 'single_operation') {
      titleParts.push(opNo || 'بطاقة');
      titleParts.push('(' + dateFmt + ')');
      if (umrahCo) titleParts.push('(' + umrahCo + ')');
      if (gsList.length) titleParts.push('(' + gsList.join(' ') + ')');
      if (agent) titleParts.push(agent);
    } else {
      titleParts.push(_getTemplateTitle_(templateId));
      titleParts.push(dateFmt);
    }
    var arabicTitle = titleParts.join(' ').trim();
    
    var asciiBase = _getAsciiBase_(templateId, opNo, dateFmt);
    var asciiName = asciiBase + '_' + dateFmt.replace(/\//g, '_') + '.pdf';
    
    // ✅ HTML
    var html;
    if (templateId === 'single_operation' || templateId === 'single_group') {
      html = driverAI_buildTransportCardHTML_(filtered, {
        fileName: arabicTitle, date: dateFmt,
        userName: userName, companyName: companyName,
        skipCloseScript: true
      });
    } else if (templateId === 'drivers') {
      html = driverAI_buildDriverRequestCardHTML_(filtered, {
        printTitle: _getTemplateTitle_(templateId), fileName: arabicTitle,
        date: dateFmt, transportCompany: transport,
        userName: userName, companyName: companyName,
        skipCloseScript: true
      });
    } else if (templateId === 'dispatch' || templateId === 'custom_dispatch') {
      html = driverAI_buildDispatchCardHTML_(filtered, {
        printTitle: _getTemplateTitle_(templateId), fileName: arabicTitle,
        date: dateFmt, umrahCompany: umrah, transportCompany: transport,
        userName: userName, companyName: companyName,
        skipCloseScript: true
      });
    } else {
      html = driverAI_buildBatchTableHTML_(filtered, {
        printTitle: _getTemplateTitle_(templateId), fileName: arabicTitle,
        date: dateFmt, userName: userName, companyName: companyName,
        includeSignature: true,
        skipCloseScript: true
      });
    }
    
    // ✅ HTML → PDF
    var blob = Utilities.newBlob(html, 'text/html', 'temp.html').getAs('application/pdf');
    blob.setName(asciiName);
    var base64 = Utilities.base64Encode(blob.getBytes());
    
    Logger.log('✅ [generatePrintBatchPDF] PDF: ' + Math.round(blob.getBytes().length / 1024) + ' KB');
    
    return {
      status: 'ok',
      base64: base64,
      fileName: arabicTitle + '.pdf',
      asciiName: asciiName,
      arabicTitle: arabicTitle,
      mimeType: 'application/pdf',
      sizeKB: Math.round(blob.getBytes().length / 1024),
      count: filtered.length
    };
  } catch (e) {
    Logger.log('❌ [generatePrintBatchPDF] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

function _filterTripsByTemplate_(trips, templateId, transport, umrah, selector) {
  if (templateId === 'agent_master') return trips.slice();
  
  if (templateId === 'makkah' || templateId === 'madinah' ||
      templateId === 'jeddah_airport' || templateId === 'madinah_airport' || templateId === 'taif_airport') {
    var fromMap = {
      'makkah': 'مكة المكرمة', 'madinah': 'المدينة المنورة',
      'jeddah_airport': 'مطار جدة', 'madinah_airport': 'مطار المدينة', 'taif_airport': 'مطار الطائف'
    };
    var fv = fromMap[templateId] || '';
    return trips.filter(function(t) { return String(t.From || '').indexOf(fv) >= 0; });
  }
  
  if (templateId === 'drivers') {
    return trips.filter(function(t) {
      if (!transport) return true;
      var tc = String(t.Transport_Company || '') + ' ' + String(t.Main_Transport_Company || '');
      return tc.indexOf(transport) >= 0;
    });
  }
  
  if (templateId === 'dispatch' || templateId === 'custom_dispatch') {
    var allowed = ['وصول / استقبال', 'استقبال فقط', 'بين المدن', 'مغادرة', 'مقطع واحد'];
    return trips.filter(function(t) {
      var mU = !umrah || String(t.Umrah_Company || '').indexOf(umrah) >= 0;
      var mT = !transport || String(t.Transport_Company || '').indexOf(transport) >= 0;
      return mU && mT && allowed.indexOf(t.Movement_Type) >= 0;
    });
  }
  
  if (templateId === 'single_operation') {
    return trips.filter(function(t) { return String(t.Operation_Number || '').trim() === selector; });
  }
  if (templateId === 'single_group') {
    return trips.filter(function(t) { return String(t.Group_Number || '').trim() === selector; });
  }
  if (templateId === 'agent_trips') {
    return trips.filter(function(t) { return String(t.Foreign_Agent || '').trim() === selector; });
  }
  
  return trips.slice();
}

function _getTemplateTitle_(templateId) {
  var m = {
    'agent_master': 'تقرير المناديب', 'makkah': 'مناديب مكة المكرمة',
    'madinah': 'مناديب المدينة المنورة', 'jeddah_airport': 'مناديب مطار جدة',
    'madinah_airport': 'مناديب مطار المدينة', 'taif_airport': 'مناديب مطار الطائف',
    'drivers': 'طلب بيانات السائقين', 'dispatch': 'طلب تفويج',
    'custom_dispatch': 'تفويج مخصص', 'agent_trips': 'رحلات الوكيل'
  };
  return m[templateId] || 'تقرير';
}

function _getAsciiBase_(templateId, opNo, dateFmt) {
  var m = {
    'agent_master': 'Agent_Master', 'makkah': 'Makkah_Agents',
    'madinah': 'Madinah_Agents', 'jeddah_airport': 'Jeddah_Airport',
    'madinah_airport': 'Madinah_Airport', 'taif_airport': 'Taif_Airport',
    'drivers': 'Driver_Request', 'dispatch': 'Dispatch_Request',
    'custom_dispatch': 'Custom_Dispatch', 'agent_trips': 'Agent_Trips'
  };
  if (templateId === 'single_operation') {
    return String(opNo || 'B').replace(/[^A-Za-z0-9]/g, '_');
  }
  return (m[templateId] || 'Report').replace(/[^A-Za-z0-9_\-]/g, '_');
}

// ✅ فلترة الرحلات حسب نوع القالب (مطابقة لمنطق printStandaloneGenerateCard)
function _filterTripsByTemplate_(trips, templateId, transport, umrah, selector) {
  if (templateId === 'agent_master') return trips.slice();
  
  if (templateId === 'makkah' || templateId === 'madinah' ||
      templateId === 'jeddah_airport' || templateId === 'madinah_airport' || templateId === 'taif_airport') {
    var fromMap = {
      'makkah': 'مكة المكرمة', 'madinah': 'المدينة المنورة',
      'jeddah_airport': 'مطار جدة', 'madinah_airport': 'مطار المدينة', 'taif_airport': 'مطار الطائف'
    };
    var fv = fromMap[templateId] || '';
    return trips.filter(function(t) { return String(t.From || '').indexOf(fv) >= 0; });
  }
  
  if (templateId === 'drivers') {
    return trips.filter(function(t) {
      if (!transport) return true; // إذا لم يُحدد → الكل
      var tc = String(t.Transport_Company || '') + ' ' + String(t.Main_Transport_Company || '');
      return tc.indexOf(transport) >= 0;
    });
  }
  
  if (templateId === 'dispatch' || templateId === 'custom_dispatch') {
    var allowed = ['وصول / استقبال', 'استقبال فقط', 'بين المدن', 'مغادرة', 'مقطع واحد'];
    return trips.filter(function(t) {
      var mU = !umrah || String(t.Umrah_Company || '').indexOf(umrah) >= 0;
      var mT = !transport || String(t.Transport_Company || '').indexOf(transport) >= 0;
      return mU && mT && allowed.indexOf(t.Movement_Type) >= 0;
    });
  }
  
  if (templateId === 'single_operation') {
    return trips.filter(function(t) { return String(t.Operation_Number || '').trim() === selector; });
  }
  if (templateId === 'single_group') {
    return trips.filter(function(t) { return String(t.Group_Number || '').trim() === selector; });
  }
  if (templateId === 'agent_trips') {
    return trips.filter(function(t) { return String(t.Foreign_Agent || '').trim() === selector; });
  }
  
  return trips.slice();
}

function _getTemplateTitle_(templateId) {
  var m = {
    'agent_master': 'تقرير المناديب', 'makkah': 'مناديب مكة المكرمة',
    'madinah': 'مناديب المدينة المنورة', 'jeddah_airport': 'مناديب مطار جدة',
    'madinah_airport': 'مناديب مطار المدينة', 'taif_airport': 'مناديب مطار الطائف',
    'drivers': 'طلب بيانات السائقين', 'dispatch': 'طلب تفويج',
    'custom_dispatch': 'تفويج مخصص', 'agent_trips': 'رحلات الوكيل'
  };
  return m[templateId] || 'تقرير';
}

function _getAsciiBase_(templateId, opNo, dateFmt) {
  var m = {
    'agent_master': 'Agent_Master', 'makkah': 'Makkah_Agents',
    'madinah': 'Madinah_Agents', 'jeddah_airport': 'Jeddah_Airport',
    'madinah_airport': 'Madinah_Airport', 'taif_airport': 'Taif_Airport',
    'drivers': 'Driver_Request', 'dispatch': 'Dispatch_Request',
    'custom_dispatch': 'Custom_Dispatch', 'agent_trips': 'Agent_Trips'
  };
  if (templateId === 'single_operation') {
    return String(opNo || 'B').replace(/[^A-Za-z0-9]/g, '_');
  }
  return (m[templateId] || 'Report').replace(/[^A-Za-z0-9_\-]/g, '_');
}
