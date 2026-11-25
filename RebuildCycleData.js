/**
 * ============================================================
 * إعادة بناء Cycle_Templates و Cycle_Rules بشكل صحيح
 * ============================================================
 * الاستخدام: شغّل دالة rebuildCycleData() من المحرر
 * ثم احذف الملف.
 * ============================================================
 */

function rebuildCycleData() {
  _requireOwner_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  
  // =====================================================
  // 1. التأكد من وجود مطار الرياض في Lists
  // =====================================================
  var listsSh = ss.getSheetByName('Lists');
  if (listsSh) {
    var listsData = listsSh.getDataRange().getValues();
    var listsHeaders = listsData[0].map(function(x){return String(x||'').trim();});
    var locIdx = listsHeaders.indexOf('Locations');
    if (locIdx >= 0) {
      var hasRuh = false;
      for (var i = 1; i < listsData.length; i++) {
        if (/مطار.*الرياض|riyadh.*airport/i.test(String(listsData[i][locIdx]||''))) {
          hasRuh = true;
          break;
        }
      }
      if (!hasRuh) {
        // ابحث عن أول صف فارغ في عمود Locations
        var found = false;
        for (var j = 1; j < listsData.length; j++) {
          if (!String(listsData[j][locIdx]||'').trim()) {
            listsSh.getRange(j + 1, locIdx + 1).setValue('مطار الرياض');
            found = true;
            break;
          }
        }
        if (!found) {
          listsSh.getRange(listsSh.getLastRow() + 1, locIdx + 1).setValue('مطار الرياض');
        }
        Logger.log('✅ تمت إضافة مطار الرياض إلى Lists');
      }
    }
    
    // ✅ إضافة GAP_* keys إذا لم تكن موجودة
    var settingsKeyIdx = listsHeaders.indexOf('Settings_Key');
    var settingsValIdx = listsHeaders.indexOf('Settings_Value');
    if (settingsKeyIdx >= 0 && settingsValIdx >= 0) {
      var existingKeys = {};
      for (var m = 1; m < listsData.length; m++) {
        var k = String(listsData[m][settingsKeyIdx]||'').trim();
        if (k) existingKeys[k] = true;
      }
      var requiredSettings = [
        ['GAP_ARRIVAL', '0', 'فجوة بين الوصول وأول رحلة داخلية (أيام)'],
        ['GAP_INTERCITY', '3', 'فجوة بين المدن (أيام)'],
        ['GAP_ZIYARAT', '0', 'فجوة المزارات (أيام)'],
        ['GAP_DEPARTURE', '0', 'فجوة قبل المغادرة (أيام)']
      ];
      requiredSettings.forEach(function(s) {
        if (!existingKeys[s[0]]) {
          listsSh.appendRow([s[0], s[1], s[2]]);
          Logger.log('✅ تمت إضافة ' + s[0] + ' إلى Lists');
        }
      });
    }
  }
  
  // =====================================================
  // 2. إعادة بناء Cycle_Templates
  // =====================================================
  var templatesSh = ss.getSheetByName('Cycle_Templates');
  if (!templatesSh) {
    templatesSh = ss.insertSheet('Cycle_Templates');
  }
  templatesSh.clear();
  
  var templateHeaders = ['Template_Key', 'Template_Name', 'Arrival_Port_Key', 'Departure_Port_Key', 'Enabled', 'Description'];
  templatesSh.getRange(1, 1, 1, templateHeaders.length).setValues([templateHeaders]);
  templatesSh.getRange(1, 1, 1, templateHeaders.length).setFontWeight('bold');
  
  var templates = [
    // القوالب الحالية (9)
    ['JEDDAH_TO_JEDDAH',   'وصول جدة - مغادرة جدة',           'JEDDAH_AIRPORT',  'JEDDAH_AIRPORT',  'TRUE', 'قالب قابل للتعديل'],
    ['JEDDAH_TO_MADINAH',  'وصول جدة - مغادرة المدينة',        'JEDDAH_AIRPORT',  'MADINAH_AIRPORT', 'TRUE', 'قالب قابل للتعديل'],
    ['JEDDAH_TO_TAIF',     'وصول جدة - مغادرة الطائف',         'JEDDAH_AIRPORT',  'TAIF_AIRPORT',    'TRUE', 'قالب قابل للتعديل'],
    ['MADINAH_TO_JEDDAH',  'وصول المدينة - مغادرة جدة',        'MADINAH_AIRPORT', 'JEDDAH_AIRPORT',  'TRUE', 'قالب قابل للتعديل'],
    ['MADINAH_TO_MADINAH', 'وصول المدينة - مغادرة المدينة',    'MADINAH_AIRPORT', 'MADINAH_AIRPORT', 'TRUE', 'قالب قابل للتعديل'],
    ['MADINAH_TO_TAIF',    'وصول المدينة - مغادرة الطائف',     'MADINAH_AIRPORT', 'TAIF_AIRPORT',    'TRUE', 'قالب قابل للتعديل'],
    ['TAIF_TO_JEDDAH',     'وصول الطائف - مغادرة جدة',         'TAIF_AIRPORT',    'JEDDAH_AIRPORT',  'TRUE', 'قالب قابل للتعديل'],
    ['TAIF_TO_MADINAH',    'وصول الطائف - مغادرة المدينة',     'TAIF_AIRPORT',    'MADINAH_AIRPORT', 'TRUE', 'قالب قابل للتعديل'],
    ['TAIF_TO_TAIF',       'وصول الطائف - مغادرة الطائف',      'TAIF_AIRPORT',    'TAIF_AIRPORT',    'TRUE', 'قالب قابل للتعديل'],
    // ✅ قوالب الرياض الجديدة (3)
    ['RUH_TO_JEDDAH',      'وصول الرياض - مغادرة جدة',         'RUH_AIRPORT',     'JEDDAH_AIRPORT',  'TRUE', 'قالب جديد - الرياض'],
    ['RUH_TO_MADINAH',     'وصول الرياض - مغادرة المدينة',     'RUH_AIRPORT',     'MADINAH_AIRPORT', 'TRUE', 'قالب جديد - الرياض'],
    ['RUH_TO_RUH',         'وصول الرياض - مغادرة الرياض',      'RUH_AIRPORT',     'RUH_AIRPORT',     'TRUE', 'قالب جديد - الرياض']
  ];
  
  templatesSh.getRange(2, 1, templates.length, templateHeaders.length).setValues(templates);
  templatesSh.setColumnWidths(1, 1, 180);
  templatesSh.setColumnWidths(2, 1, 250);
  templatesSh.setColumnWidths(3, 1, 140);
  templatesSh.setColumnWidths(4, 1, 140);
  templatesSh.setFrozenRows(1);
  
  // =====================================================
  // 3. إعادة بناء Cycle_Rules
  // =====================================================
  var rulesSh = ss.getSheetByName('Cycle_Rules');
  if (!rulesSh) {
    rulesSh = ss.insertSheet('Cycle_Rules');
  }
  rulesSh.clear();
  
  var ruleHeaders = ['Template_Key', 'Trip_Count', 'Sequence_No', 'Movement_Type_Key', 'From_Key', 'To_Key', 'Gap_Key', 'Vehicle_Time_Key', 'Enabled', 'Description'];
  rulesSh.getRange(1, 1, 1, ruleHeaders.length).setValues([ruleHeaders]);
  rulesSh.getRange(1, 1, 1, ruleHeaders.length).setFontWeight('bold');
  
  var allRules = [];
  
  /**
   * دالة توليد القواعد لقالب واحد
   * المبدأ: كل رحلة تبدأ من حيث انتهت الرحلة السابقة
   * 
   * @param {string} tk - Template_Key
   * @param {string} city1 - المدينة الأولى (بناء على مطار الوصول)
   * @param {string} city2 - المدينة الثانية (بناء على مطار المغادرة)
   */
  function addRules(tk, city1, city2) {
    var city1Z = city1 + '_ZIYARAT';
    var city2Z = city2 + '_ZIYARAT';
    
    // ✅ 2 رحلات: وصول + مغادرة مباشرة
    allRules.push([tk, 2, 1, 'وصول / استقبال', 'ARRIVAL_PORT',   city1,           'GAP_ARRIVAL',    'ARRIVAL_TIME',   'TRUE', 'مولد آلي']);
    allRules.push([tk, 2, 2, 'مغادرة',        city1,            'DEPARTURE_PORT', 'GAP_DEPARTURE', 'ROUTE_TIME',     'TRUE', 'مولد آلي']);
    
    // ✅ 3 رحلات: وصول + بين المدن + مغادرة
    allRules.push([tk, 3, 1, 'وصول / استقبال', 'ARRIVAL_PORT',  city1,           'GAP_ARRIVAL',    'ARRIVAL_TIME',   'TRUE', 'مولد آلي']);
    allRules.push([tk, 3, 2, 'بين المدن',     city1,            city2,            'GAP_INTERCITY',  'INTERCITY_TIME', 'TRUE', 'مولد آلي']);
    allRules.push([tk, 3, 3, 'مغادرة',        city2,            'DEPARTURE_PORT', 'GAP_DEPARTURE',  'ROUTE_TIME',     'TRUE', 'مولد آلي']);
    
    // ✅ 4 رحلات: وصول + مزارات المدينة الأولى + بين المدن + مغادرة
    allRules.push([tk, 4, 1, 'وصول / استقبال', 'ARRIVAL_PORT',  city1,           'GAP_ARRIVAL',    'ARRIVAL_TIME',   'TRUE', 'مولد آلي']);
    allRules.push([tk, 4, 2, 'مزارات',        city1,            city1Z,           'GAP_ZIYARAT',    'ZIYARAT_TIME',   'TRUE', 'مولد آلي']);
    allRules.push([tk, 4, 3, 'بين المدن',     city1,            city2,            'GAP_INTERCITY',  'INTERCITY_TIME', 'TRUE', 'مولد آلي']);
    allRules.push([tk, 4, 4, 'مغادرة',        city2,            'DEPARTURE_PORT', 'GAP_DEPARTURE',  'ROUTE_TIME',     'TRUE', 'مولد آلي']);
    
    // ✅ 5 رحلات: وصول + مزارات city1 + بين المدن + مزارات city2 + مغادرة
    allRules.push([tk, 5, 1, 'وصول / استقبال', 'ARRIVAL_PORT',  city1,           'GAP_ARRIVAL',    'ARRIVAL_TIME',   'TRUE', 'مولد آلي']);
    allRules.push([tk, 5, 2, 'مزارات',        city1,            city1Z,           'GAP_ZIYARAT',    'ZIYARAT_TIME',   'TRUE', 'مولد آلي']);
    allRules.push([tk, 5, 3, 'بين المدن',     city1,            city2,            'GAP_INTERCITY',  'INTERCITY_TIME', 'TRUE', 'مولد آلي']);
    allRules.push([tk, 5, 4, 'مزارات',        city2,            city2Z,           'GAP_ZIYARAT',    'ZIYARAT_TIME',   'TRUE', 'مولد آلي']);
    allRules.push([tk, 5, 5, 'مغادرة',        city2,            'DEPARTURE_PORT', 'GAP_DEPARTURE',  'ROUTE_TIME',     'TRUE', 'مولد آلي']);
  }
  
  // ============ توليد القواعد لكل قالب ============
  
  // قوالب وصول جدة → city1=MAKKAH
  addRules('JEDDAH_TO_JEDDAH',   'MAKKAH',  'MADINAH');
  addRules('JEDDAH_TO_MADINAH',  'MAKKAH',  'MADINAH');
  addRules('JEDDAH_TO_TAIF',     'MAKKAH',  'MADINAH');
  
  // قوالب وصول المدينة → city1=MADINAH
  addRules('MADINAH_TO_JEDDAH',  'MADINAH', 'MAKKAH');
  addRules('MADINAH_TO_MADINAH', 'MADINAH', 'MAKKAH');
  addRules('MADINAH_TO_TAIF',    'MADINAH', 'MAKKAH');
  
  // قوالب وصول الطائف → city1=MAKKAH (الطائف قريبة من مكة)
  addRules('TAIF_TO_JEDDAH',     'MAKKAH',  'MADINAH');
  addRules('TAIF_TO_MADINAH',    'MAKKAH',  'MADINAH');
  addRules('TAIF_TO_TAIF',       'MAKKAH',  'MADINAH');
  
  // ✅ قوالب وصول الرياض → city1=MAKKAH
  addRules('RUH_TO_JEDDAH',      'MAKKAH',  'MADINAH');
  addRules('RUH_TO_MADINAH',     'MAKKAH',  'MADINAH');
  addRules('RUH_TO_RUH',         'MAKKAH',  'MADINAH');
  
  // كتابة كل القواعد دفعة واحدة
  if (allRules.length > 0) {
    rulesSh.getRange(2, 1, allRules.length, ruleHeaders.length).setValues(allRules);
  }
  
  rulesSh.setColumnWidths(1, 1, 160);
  rulesSh.setColumnWidths(2, 1, 80);
  rulesSh.setColumnWidths(3, 1, 80);
  rulesSh.setColumnWidths(4, 1, 130);
  rulesSh.setColumnWidths(5, 1, 120);
  rulesSh.setColumnWidths(6, 1, 120);
  rulesSh.setColumnWidths(7, 1, 120);
  rulesSh.setColumnWidths(8, 1, 130);
  rulesSh.setFrozenRows(1);
  
  // =====================================================
  // 4. رسالة النجاح
  // =====================================================
  var msg = '✅ اكتملت المهمة بنجاح!\n\n' +
            '📋 Cycle_Templates: ' + templates.length + ' قالب (9 حالي + 3 رياض)\n' +
            '📋 Cycle_Rules: ' + allRules.length + ' قاعدة\n' +
            '📋 تم التحقق من مطار الرياض في Lists\n' +
            '📋 تم التحقق من GAP_* في Lists';
  
  Logger.log(msg);
  ss.toast(msg, 'اكتملت المهمة', 15);
  
  return {
    templatesCount: templates.length,
    rulesCount: allRules.length
  };
}

/**
 * ============================================================
 * ✅ دالة فحص القوالب (للتشخيص فقط)
 * ============================================================
 */
function verifyCycleRules() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var rulesSh = ss.getSheetByName('Cycle_Rules');
  if (!rulesSh) {
    Logger.log('❌ ورقة Cycle_Rules غير موجودة');
    return;
  }
  
  var data = rulesSh.getDataRange().getValues();
  var headers = data[0].map(String);
  var tkIdx = headers.indexOf('Template_Key');
  var tcIdx = headers.indexOf('Trip_Count');
  var snIdx = headers.indexOf('Sequence_No');
  var mIdx = headers.indexOf('Movement_Type_Key');
  var fIdx = headers.indexOf('From_Key');
  var tIdx = headers.indexOf('To_Key');
  
  var byTemplate = {};
  for (var i = 1; i < data.length; i++) {
    var tk = String(data[i][tkIdx]||'').trim();
    if (!tk) continue;
    if (!byTemplate[tk]) byTemplate[tk] = {};
    var tc = Number(data[i][tcIdx]);
    if (!byTemplate[tk][tc]) byTemplate[tk][tc] = [];
    byTemplate[tk][tc].push({
      seq: Number(data[i][snIdx]),
      type: data[i][mIdx],
      from: data[i][fIdx],
      to: data[i][tIdx]
    });
  }
  
  // ✅ فحص التسلسل المنطقي
  var issues = 0;
  Object.keys(byTemplate).forEach(function(tk) {
    Object.keys(byTemplate[tk]).forEach(function(tc) {
      var trips = byTemplate[tk][tc].sort(function(a,b){return a.seq-b.seq;});
      
      // تحقق: جذر "من" لكل رحلة = جذر "إلى" للسابقة
      for (var k = 1; k < trips.length; k++) {
        var prevTo = cityRootForCheck_(trips[k-1].to);
        var currFrom = cityRootForCheck_(trips[k].from);
        
        // إذا كانت الرحلة السابقة "مزارات" و current رحلة عادية، نتسامح
        var prevIsZ = trips[k-1].type.indexOf('مزارات') >= 0;
        var currIsZ = trips[k].type.indexOf('مزارات') >= 0;
        
        if (prevTo !== currFrom && !prevIsZ && !currIsZ) {
          Logger.log('⚠️ ' + tk + ' / ' + tc + ' رحلات: تسلسل غير منطقي بين الرحلة ' + trips[k-1].seq + ' (' + trips[k-1].to + ') والرحلة ' + trips[k].seq + ' (' + trips[k].from + ')');
          issues++;
        }
      }
    });
  });
  
  if (issues === 0) {
    Logger.log('✅ جميع القوالب منطقية');
  } else {
    Logger.log('⚠️ عدد المشاكل: ' + issues);
  }
  
  return { issues: issues };
}

function cityRootForCheck_(loc) {
  var s = String(loc||'');
  if (/مكة|makkah/i.test(s)) return 'MAKKAH';
  if (/المدينة|madinah|medinah|محمد|prince/i.test(s)) return 'MADINAH';
  if (/الطائف|taif/i.test(s)) return 'TAIF';
  if (/جدة|jeddah/i.test(s)) return 'JEDDAH';
  if (/الرياض|riyadh/i.test(s)) return 'RIYADH';
  return s.toUpperCase();
}