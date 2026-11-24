/**
 * ============================================================
 * Reports.gs — التقارير المتقدمة
 * ============================================================
 * - تقرير حسب المنطقة / الوكيل / شركة النقل
 * - إحصائيات شاملة
 * - تصميم احترافي PDF
 * ============================================================
 */

// ============================================================
// 🌍 تصنيف المواقع إلى مناطق
// ============================================================
function reportGetRegion_(fromLocation) {
  var s = String(fromLocation || '').trim();
  if (!s) return { key: 'unknown', label: 'غير محدد', icon: '❓', order: 99 };
  
  // المطارات أولاً (قبل المدن - تفادي التقاطع)
  if (/مطار.*جدة|jeddah.*airport/i.test(s))
    return { key: 'jeddah_airport', label: 'مطار جدة', icon: '✈️', order: 3 };
  if (/مطار.*المدينة|مطار.*محمد|madinah.*airport|prince.*mohammad/i.test(s))
    return { key: 'madinah_airport', label: 'مطار المدينة المنورة', icon: '✈️', order: 4 };
  if (/مطار.*الطائف|taif.*airport/i.test(s))
    return { key: 'taif_airport', label: 'مطار الطائف', icon: '✈️', order: 5 };
  if (/مطار.*الرياض|riyadh.*airport|ruh/i.test(s))
    return { key: 'riyadh_airport', label: 'مطار الرياض', icon: '✈️', order: 6 };
  
  // المدن (مع المزارات)
  if (/مكة|makkah/i.test(s))
    return { key: 'makkah', label: 'منطقة مكة المكرمة', icon: '🕋', order: 1 };
  if (/المدينة|madinah|medinah/i.test(s))
    return { key: 'madinah', label: 'منطقة المدينة المنورة', icon: '🕌', order: 2 };
  if (/جدة|jeddah/i.test(s))
    return { key: 'jeddah', label: 'مدينة جدة', icon: '🏙️', order: 7 };
  
  return { key: 'other', label: 'مواقع أخرى', icon: '📍', order: 90 };
}

// ============================================================
// 📥 جلب بيانات التقرير
// ============================================================
function getAdvancedReportData(filters) {
  try {
    filters = filters || {};
    var fromDate = filters.fromDate ? new Date(filters.fromDate) : null;
    var toDate = filters.toDate ? new Date(filters.toDate) : null;
    var groupBy = filters.groupBy || 'region'; // region | agent | company
    var selectedTypes = filters.movementTypes || [];
    
    if (fromDate && !isNaN(fromDate.getTime())) fromDate.setHours(0, 0, 0, 0);
    else fromDate = null;
    if (toDate && !isNaN(toDate.getTime())) toDate.setHours(23, 59, 59, 999);
    else toDate = null;
    
    var sh = v6Sheet_();
    var m = v6Map_(sh);
    var lastRow = sh.getLastRow();
    if (lastRow < 3) return { status: 'ok', groups: [], stats: {}, total: 0 };
    
    var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
    var tz = Session.getScriptTimeZone();
    
    // ✅ استخراج الحقول
    var idxOp = m.Operation_Number;
    var idxDate = m.Date;
    var idxTime = m.Vehicle_Arrival_Time;
    var idxFlight = m.Flight_Number_Time;
    var idxType = m.Movement_Type;
    var idxFrom = m.From;
    var idxTo = m.To;
    var idxGroup = m.Group_Number;
    var idxAgent = m.Foreign_Agent;
    var idxUmrah = m.Umrah_Company;
    var idxTrans = m.Transport_Company;
    var idxPax = m.Pax_Count;
    var idxDriver = m.Main_Driver;
    var idxPlate = m.Plate_Number;
    var idxNotes = m.Notes;
    var idxExec = m.Execution_Status;
    
    var trips = [];
    var stats = {
      totalTrips: 0,
      uniqueOps: {},
      uniqueGroups: {},
      uniqueAgents: {},
      uniqueCompanies: {},
      uniqueUmrah: {},
      totalPax: 0,
      ready: 0,
      partial: 0,
      notReady: 0
    };
    
    for (var i = 0; i < data.length; i++) {
      var r = data[i];
      var op = v6Text_(r[idxOp]);
      if (!op) continue;
      
      // ✅ التاريخ
      var rawDate = r[idxDate];
      var dateStr = '';
      var dateMs = null;
      if (rawDate instanceof Date) {
        dateStr = Utilities.formatDate(rawDate, tz, 'yyyy-MM-dd');
        dateMs = rawDate.getTime();
      } else {
        var ds = v6Text_(rawDate).replace(/\//g, '-');
        var dm = ds.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (dm) {
          dateStr = dm[1] + '-' + ('0'+dm[2]).slice(-2) + '-' + ('0'+dm[3]).slice(-2);
          dateMs = new Date(Number(dm[1]), Number(dm[2])-1, Number(dm[3])).getTime();
        }
      }
      if (!dateMs) continue;
      
      // ✅ فلترة التاريخ
      if (fromDate && dateMs < fromDate.getTime()) continue;
      if (toDate && dateMs > toDate.getTime()) continue;
      
      // ✅ نوع الحركة
      var movementType = v6Text_(r[idxType]);
      if (selectedTypes.length && selectedTypes.indexOf(movementType) < 0) continue;
      
      // ✅ الوقت
      var timeStr = v6Text_(r[idxTime]);
      var timeMatch = timeStr.match(/(\d{1,2}):(\d{2})/);
      var displayTime = timeMatch ? ('0' + timeMatch[1]).slice(-2) + ':' + timeMatch[2] : timeStr;
      
      // ✅ الجاهزية
      var driver = v6Text_(r[idxDriver]).split('\n')[0].trim();
      var plate = v6Text_(r[idxPlate]);
      var hasDriver = driver && driver !== 'TBA' && driver !== '---';
      var hasPlate = plate && plate !== '' && plate !== '---';
      
      var readiness = 'ready';
      if (!hasDriver && !hasPlate) readiness = 'not_ready';
      else if (!hasDriver || !hasPlate) readiness = 'partial';
      
      var trip = {
        Operation_Number: op,
        Date: dateStr,
        _dateMs: dateMs,
        Time: displayTime,
        _timeSort: timeMatch ? Number(timeMatch[1]) * 60 + Number(timeMatch[2]) : 9999,
        Flight_Number_Time: v6Text_(r[idxFlight]),
        Movement_Type: movementType,
        From: v6Text_(r[idxFrom]),
        To: v6Text_(r[idxTo]),
        Group_Number: v6Text_(r[idxGroup]),
        Foreign_Agent: v6Text_(r[idxAgent]),
        Umrah_Company: v6Text_(r[idxUmrah]),
        Transport_Company: v6Text_(r[idxTrans]),
        Pax_Count: v6Num_(r[idxPax]),
        Main_Driver: driver,
        Plate_Number: plate,
        Notes: v6Text_(r[idxNotes]),
        Execution_Status: v6Text_(r[idxExec]),
        Readiness: readiness
      };
      
      trips.push(trip);
      
      // ✅ إحصائيات
      stats.totalTrips++;
      stats.uniqueOps[op] = true;
      if (trip.Group_Number) stats.uniqueGroups[trip.Group_Number] = true;
      if (trip.Foreign_Agent) stats.uniqueAgents[trip.Foreign_Agent] = true;
      if (trip.Transport_Company) stats.uniqueCompanies[trip.Transport_Company] = true;
      if (trip.Umrah_Company) stats.uniqueUmrah[trip.Umrah_Company] = true;
      stats.totalPax += trip.Pax_Count || 0;
      if (readiness === 'ready') stats.ready++;
      else if (readiness === 'partial') stats.partial++;
      else stats.notReady++;
    }
    
    // ✅ تجميع
    var groups = reportGroupTrips_(trips, groupBy);
    
    var finalStats = {
      totalTrips: stats.totalTrips,
      uniqueOps: Object.keys(stats.uniqueOps).length,
      uniqueGroups: Object.keys(stats.uniqueGroups).length,
      uniqueAgents: Object.keys(stats.uniqueAgents).length,
      uniqueCompanies: Object.keys(stats.uniqueCompanies).length,
      uniqueUmrah: Object.keys(stats.uniqueUmrah).length,
      totalPax: stats.totalPax,
      ready: stats.ready,
      partial: stats.partial,
      notReady: stats.notReady
    };
    
    return {
      status: 'ok',
      groups: groups,
      stats: finalStats,
      fromDate: fromDate ? Utilities.formatDate(fromDate, tz, 'yyyy-MM-dd') : '',
      toDate: toDate ? Utilities.formatDate(toDate, tz, 'yyyy-MM-dd') : '',
      groupBy: groupBy,
      total: trips.length
    };
  } catch(e) {
    Logger.log('❌ [getAdvancedReportData] ' + e.toString());
    return { status: 'error', message: e.toString(), groups: [] };
  }
}

// ============================================================
// 📊 تجميع الرحلات حسب النوع المختار
// ============================================================
function reportGroupTrips_(trips, groupBy) {
  var groupsMap = {};
  
  trips.forEach(function(t) {
    var key, label, icon, order;
    
    if (groupBy === 'agent') {
      var agent = t.Foreign_Agent || '(بدون وكيل)';
      key = 'agent_' + agent;
      label = agent;
      icon = '🤝';
      order = 50;
    } else if (groupBy === 'company') {
      var comp = t.Transport_Company || '(بدون شركة)';
      key = 'company_' + comp;
      label = comp;
      icon = '🏢';
      order = 50;
    } else {
      // region (افتراضي)
      var reg = reportGetRegion_(t.From);
      key = reg.key;
      label = reg.label;
      icon = reg.icon;
      order = reg.order;
    }
    
    if (!groupsMap[key]) {
      groupsMap[key] = {
        key: key,
        label: label,
        icon: icon,
        order: order,
        trips: []
      };
    }
    groupsMap[key].trips.push(t);
  });
  
  // ✅ ترتيب المجموعات
  var groups = Object.keys(groupsMap).map(function(k) { return groupsMap[k]; });
  groups.sort(function(a, b) {
    if (a.order !== b.order) return a.order - b.order;
    return a.label.localeCompare(b.label);
  });
  
  // ✅ ترتيب الرحلات داخل كل مجموعة
  groups.forEach(function(g) {
    g.trips.sort(function(a, b) {
      if (a._dateMs !== b._dateMs) return a._dateMs - b._dateMs;
      if (a._timeSort !== b._timeSort) return a._timeSort - b._timeSort;
      return a.Operation_Number.localeCompare(b.Operation_Number);
    });
    g.count = g.trips.length;
    g.totalPax = g.trips.reduce(function(sum, t) { return sum + (t.Pax_Count || 0); }, 0);
  });
  
  return groups;
}