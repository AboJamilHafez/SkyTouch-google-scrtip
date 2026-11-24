/**
 * ============================================================
 * 📊 نظام التقارير المالية - Finance.gs
 * الإصدار: 10.1 (دمج الأرشيف في التقارير)
 * ============================================================
 */

// ============================================================
// 1. 🧠 دوال التواريخ الذكية (لم تتغير)
// ============================================================
// ═══════════════════════════════════════════════════════════
// ⚡ CACHE LAYER — يمنع تكرار قراءة الشيتات في نفس الطلب
// ═══════════════════════════════════════════════════════════

var _AGENT_PRICING_MAP_CACHE = null;
var _FINANCIAL_DATA_CACHE = {};

/**
 * بناء خريطة الأسعار مرة واحدة فقط لكل طلب
 */
function _getAgentPricingMap_() {
  if (_AGENT_PRICING_MAP_CACHE !== null) {
    return _AGENT_PRICING_MAP_CACHE;
  }
  
  var map = {};
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Agent_Pricing');
    if (!sheet) {
      _AGENT_PRICING_MAP_CACHE = map;
      return map;
    }
    var data = sheet.getDataRange().getValues();
    if (data.length < 2) {
      _AGENT_PRICING_MAP_CACHE = map;
      return map;
    }
    var headers = data[0];
    var idxAgent = headers.indexOf('Agent_Name');
    var idxPrice = headers.indexOf('Price');
    if (idxAgent === -1 || idxPrice === -1) {
      _AGENT_PRICING_MAP_CACHE = map;
      return map;
    }
    for (var i = 1; i < data.length; i++) {
      var name = (data[i][idxAgent] || '').toString().trim();
      var price = parseFloat(data[i][idxPrice]);
      if (name && price > 0) {
        map[name] = price;
      }
    }
    Logger.log('💰 [Pricing Cache] تم بناء خريطة ' + Object.keys(map).length + ' وكيل');
  } catch(e) {
    Logger.log('⚠️ [Pricing Cache] فشل: ' + e.toString());
  }
  
  _AGENT_PRICING_MAP_CACHE = map;
  return map;
}
function parseDateSmart(dateInput) {
  if (!dateInput) return null;
  if (dateInput instanceof Date) {
    var d = new Date(dateInput);
    d.setHours(0, 0, 0, 0);
    return d;
  }
  var str = dateInput.toString().trim();
  var direct = new Date(str);
  if (!isNaN(direct.getTime())) { direct.setHours(0,0,0,0); return direct; }
  var isoMatch = str.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (isoMatch) {
    var d = new Date(parseInt(isoMatch[1]), parseInt(isoMatch[2]) - 1, parseInt(isoMatch[3]));
    d.setHours(0,0,0,0);
    if (!isNaN(d.getTime())) return d;
  }
  var euMatch = str.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
  if (euMatch) {
    var d = new Date(parseInt(euMatch[3]), parseInt(euMatch[2]) - 1, parseInt(euMatch[1]));
    d.setHours(0,0,0,0);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

function formatDateToYMD(date) {
  if (!date) return '';
  var d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return '';
  var y = d.getFullYear();
  var m = String(d.getMonth() + 1).padStart(2, '0');
  var day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

// ============================================================
// 2. 🔍 جلب بيانات الوكيل من Agent_Pricing (لم تتغير)
// ============================================================
function getAgentSellingPrice(agentName) {
  if (!agentName) return 0;
  var map = _getAgentPricingMap_();
  var price = map[agentName];
  return (price && price > 0) ? price : 0;
}

// ============================================================
// 3. ✨ جديد: قراءة موحّدة من أي ورقة (Main أو Archive)
// ============================================================
/**
 * يقرأ الرحلات من ورقة محددة (Main_Operations أو Archive_Operations)
 * ويعيدها بنفس البنية تماماً
 *
 * @param {string} sheetName - اسم الورقة
 * @param {Date} startDateObj - تاريخ البداية (أو null)
 * @param {Date} endDateObj - تاريخ النهاية (أو null)
 * @param {Object} filters - { transportCompany, umrahCompany, agent }
 * @return {Array} مصفوفة الرحلات مع حقل _Source
 */
// ============================================================
// 3. ✨ قراءة موحّدة ذكية من أي ورقة (Main أو Archive)
// ============================================================
function _readOperationsFromSheet_(sheetName, startDateObj, endDateObj, filters) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      Logger.log('⚠️ [' + sheetName + '] الورقة غير موجودة');
      return [];
    }

    var values = sheet.getDataRange().getValues();
    if (values.length < 3) return [];

    // ═══════════════════════════════════════════════════════════
    // ✨ بناء خريطة الأعمدة الذكية (من صف 1 + صف 2)
    // ═══════════════════════════════════════════════════════════
    var colMap = _buildColMapSmart_(values[0], values[1], sheetName);

    // فحص الأعمدة الحرجة
    if (colMap['Operation_Number'] === undefined) {
      Logger.log('❌ [' + sheetName + '] عمود Operation_Number مفقود');
      return [];
    }
    if (colMap['Amount_SAR'] === undefined) {
      Logger.log('❌ [' + sheetName + '] عمود Amount_SAR مفقود');
      return [];
    }
    if (colMap['Date'] === undefined) {
      Logger.log('❌ [' + sheetName + '] عمود التاريخ مفقود — تحقق من الصف الثاني');
      return [];
    }

    var hasRecordType = (colMap['Record_Type'] !== undefined);
    var hasSellingPrice = (colMap['Selling_Price'] !== undefined);
    var isArchive = (sheetName === 'Archive_Operations');

    // آخر 3 أعمدة في الأرشيف
    var lastCol = values[0].length;
    var idxArchivedAt = isArchive ? (lastCol - 3) : -1;
    var idxArchivedBy = isArchive ? (lastCol - 2) : -1;
    var idxArchivedReason = isArchive ? (lastCol - 1) : -1;

    Logger.log('📖 [' + sheetName + '] خريطة الأعمدة: ' +
               'Date=' + colMap['Date'] +
               ' | Op=' + colMap['Operation_Number'] +
               ' | Amount=' + colMap['Amount_SAR'] +
               ' | hasRecordType=' + hasRecordType +
               ' | hasSellingPrice=' + hasSellingPrice);

    var rows = values.slice(2);
    var result = [];

    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];

      // ✅ فحص Record_Type إن وُجد — وإلا نتجاهل الفحص
      if (hasRecordType) {
        var recordType = (row[colMap['Record_Type']] || '').toString().trim();
        if (recordType !== 'HEADER') continue;
      }

      var opNumber = (row[colMap['Operation_Number']] || '').toString().trim();
      if (!opNumber) continue;

      var rawDate = row[colMap['Date']];
      var dateObj = parseDateSmart(rawDate);
      if (!dateObj) continue;

      if (startDateObj && dateObj.getTime() < startDateObj.getTime()) continue;
      if (endDateObj && dateObj.getTime() > endDateObj.getTime()) continue;

      var amountSAR = parseFloat(row[colMap['Amount_SAR']]) || 0;
      if (amountSAR <= 0) continue;

      // الحقول الاختيارية
      var mainCompany = colMap['Main_Transport_Company'] !== undefined
        ? (row[colMap['Main_Transport_Company']] || '').toString().trim() : '';
      var umrahComp = colMap['Umrah_Company'] !== undefined
        ? (row[colMap['Umrah_Company']] || '').toString().trim() : '';
      var agentName = colMap['Foreign_Agent'] !== undefined
        ? (row[colMap['Foreign_Agent']] || '').toString().trim() : '';

      // فلاتر
      if (filters.transportCompany && filters.transportCompany !== ''
          && mainCompany !== filters.transportCompany) continue;
      if (filters.umrahCompany && filters.umrahCompany !== ''
          && umrahComp !== filters.umrahCompany) continue;
      if (filters.agent && filters.agent !== ''
          && agentName !== filters.agent) continue;

      // السعر
      var sellingPrice = 0;
      if (hasSellingPrice) {
        sellingPrice = parseFloat(row[colMap['Selling_Price']]) || 0;
      }
      if (sellingPrice <= 0) {
        sellingPrice = getAgentSellingPrice(agentName);
        if (sellingPrice <= 0) {
          sellingPrice = Math.round(amountSAR * 1.07);
        }
      }

      var record = {
        Operation_Number: opNumber,
        Group_Number: colMap['Group_Number'] !== undefined
          ? (row[colMap['Group_Number']] || '').toString().trim() : '',
        Date: formatDateToYMD(dateObj),
        Main_Transport_Company: mainCompany,
        Transport_Company: colMap['Transport_Company'] !== undefined
          ? (row[colMap['Transport_Company']] || '').toString().trim() : '',
        Umrah_Company: umrahComp,
        Foreign_Agent: agentName,
        Movement_Type: colMap['Movement_Type'] !== undefined
          ? (row[colMap['Movement_Type']] || '').toString().trim() : '',
        From: colMap['From'] !== undefined
          ? (row[colMap['From']] || '').toString().trim() : '',
        To: colMap['To'] !== undefined
          ? (row[colMap['To']] || '').toString().trim() : '',
        Notes: colMap['Notes'] !== undefined
          ? (row[colMap['Notes']] || '').toString().trim() : '',
        Amount_SAR: amountSAR,
        Selling_Price: sellingPrice,
        Profit: sellingPrice - amountSAR,
        Vehicle_Arrival_Time: colMap['Vehicle_Arrival_Time'] !== undefined
          ? (row[colMap['Vehicle_Arrival_Time']] || '').toString().trim() : '',
        Flight_Number_Time: colMap['Flight_Number_Time'] !== undefined
          ? (row[colMap['Flight_Number_Time']] || '').toString().trim() : '',
        Main_Driver: colMap['Main_Driver'] !== undefined
          ? (row[colMap['Main_Driver']] || '').toString().trim() : '',
        Plate_Number: colMap['Plate_Number'] !== undefined
          ? (row[colMap['Plate_Number']] || '').toString().trim() : '',
        Payment_Status: colMap['Payment_Status'] !== undefined
          ? (row[colMap['Payment_Status']] || '').toString().trim() : '',
        _Source: isArchive ? 'archived' : 'active',
        _SheetName: sheetName
      };

      if (isArchive) {
        if (idxArchivedAt >= 0) {
          var rawArch = row[idxArchivedAt];
          if (rawArch instanceof Date) {
            record._ArchivedAt = Utilities.formatDate(rawArch,
              Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
          } else {
            record._ArchivedAt = (rawArch || '').toString().trim();
          }
        }
        if (idxArchivedBy >= 0) {
          record._ArchivedBy = (row[idxArchivedBy] || '').toString().trim();
        }
        if (idxArchivedReason >= 0) {
          record._ArchivedReason = (row[idxArchivedReason] || '').toString().trim();
        }
      }

      result.push(record);
    }

    Logger.log('📖 [' + sheetName + '] تم قراءة ' + result.length + ' رحلة');
    return result;

  } catch (e) {
    Logger.log('❌ [_readOperationsFromSheet_:' + sheetName + '] ' + e.toString());
    return [];
  }
}

// ============================================================
// ✨ جديد: بناء خريطة الأعمدة الذكية (صف 1 إنجليزي + صف 2 عربي)
// ============================================================
function _buildColMapSmart_(row1, row2, sheetName) {
  var colMap = {};

  // ═══ 1. الأسماء الإنجليزية (صف 1) — تجاهل الفارغ والمشوّه ═══
  if (row1) {
    row1.forEach(function(h, i) {
      if (!h) return;
      var name = h.toString().trim();
      if (name === '' || name === 'ٌ' || name.length > 60) return; // تجاهل المشوّه
      colMap[name] = i;
    });
  }

  // ═══ 2. المرادفات العربية (صف 2) ═══
  var arabicMap = {
    'التاريخ': 'Date',
    'تاريخ': 'Date',
    'رقم التشغيل': 'Operation_Number',
    'المجموعة': 'Group_Number',
    'مجموعة': 'Group_Number',
    'المعتمرين': 'Pax_Count',
    'الركاب': 'Pax_Count',
    'الحافلات': 'Buses_Needed',
    'رحلة الطيران': 'Flight_Number_Time',
    'نوع الحركة': 'Movement_Type',
    'من': 'From',
    'الى': 'To',
    'إلى': 'To',
    'حضور المركبة': 'Vehicle_Arrival_Time',
    'الوكيل الخارجي': 'Foreign_Agent',
    'الوكيل': 'Foreign_Agent',
    'شركة العمرة': 'Umrah_Company',
    'شركة النقل': 'Transport_Company',
    'بيانات السائق': 'Main_Driver',
    'السائق': 'Main_Driver',
    'رقم اللوحة': 'Plate_Number',
    'اللوحة': 'Plate_Number',
    'شركة النقل الاساسية': 'Main_Transport_Company',
    'المبلغ': 'Amount_SAR',
    'حالة الدفع': 'Payment_Status',
    'ملاحظات': 'Notes',
    'حالة التنفيذ': 'Execution_Status',
    'رئيس المجموعة': 'Group_Leader_Mobile',
    'تاريخ الأرشفة': 'Archived_At',
    'أرشف بواسطة': 'Archived_By',
    'سبب الأرشفة': 'Archived_Reason',
    'سعر البيع': 'Selling_Price'
  };

  if (row2) {
    row2.forEach(function(h, i) {
      if (!h) return;
      var key = h.toString().trim();
      var englishName = arabicMap[key];
      if (englishName && colMap[englishName] === undefined) {
        colMap[englishName] = i;
      }
    });
  }

  // ═══ 3. كشف عمود التاريخ الاحتياطي ═══
  // إذا كان Cycle_Flag في العمود 0، فالتاريخ هو العمود 1 (حسب بنية الأرشيف)
  if (colMap['Date'] === undefined) {
    if (colMap['Cycle_Flag'] === 0) {
      colMap['Date'] = 1;
      Logger.log('💡 [' + sheetName + '] تم تخمين عمود التاريخ = 1 (بعد Cycle_Flag)');
    } else if (row2 && row2[1] && row2[1].toString().trim() === 'التاريخ') {
      colMap['Date'] = 1;
    }
  }

  // ═══ 4. Record_Type — إذا لم يوجد، ابحث عن عمود فيه "HEADER" ═══
  if (colMap['Record_Type'] === undefined) {
    // لا نضيف شيئاً — الدالة الرئيسية ستتعامل مع غيابه
  }

  return colMap;
}

// ============================================================
// 4. 📥 الدالة الرئيسية: جلب البيانات المالية (معدّلة)
// ============================================================
/**
 * @param {string} startDate - تاريخ البداية
 * @param {string} endDate - تاريخ النهاية
 * @param {string} transportCompany - فلتر شركة النقل
 * @param {string} umrahCompany - فلتر شركة العمرة
 * @param {string} agent - فلتر الوكيل
 * @param {string} sourceMode - 'all' (افتراضي) | 'active' | 'archived'
 */
function getFinancialData(startDate, endDate, transportCompany, umrahCompany, agent, sourceMode) {
  try {
    sourceMode = sourceMode || 'all';

    // ═══════════════════════════════════════════════════════════
    // ⚡ Cache — إن استُدعيت بنفس المعاملات، أعد النتيجة مباشرة
    // ═══════════════════════════════════════════════════════════
    var cacheKey = [startDate, endDate, transportCompany || '', 
                    umrahCompany || '', agent || '', sourceMode].join('|');
    if (_FINANCIAL_DATA_CACHE[cacheKey]) {
      Logger.log('⚡ [Cache HIT] ' + cacheKey);
      return _FINANCIAL_DATA_CACHE[cacheKey];
    }

    var startDateObj = startDate ? parseDateSmart(startDate) : null;
    var endDateObj = endDate ? parseDateSmart(endDate) : null;
    if (startDateObj) startDateObj.setHours(0, 0, 0, 0);
    if (endDateObj) endDateObj.setHours(23, 59, 59, 999);

    var filters = {
      transportCompany: transportCompany || '',
      umrahCompany: umrahCompany || '',
      agent: agent || ''
    };

    var activeRecords = [];
    var archivedRecords = [];

    if (sourceMode === 'all' || sourceMode === 'active') {
      activeRecords = _readOperationsFromSheet_(
        'Main_Operations', startDateObj, endDateObj, filters);
    }

    if (sourceMode === 'all' || sourceMode === 'archived') {
      archivedRecords = _readOperationsFromSheet_(
        'Archive_Operations', startDateObj, endDateObj, filters);
    }

    var merged = activeRecords.concat(archivedRecords);
    merged.sort(function(a, b) {
      var cmp = String(a.Date).localeCompare(String(b.Date));
      if (cmp !== 0) return cmp;
      return String(a.Operation_Number).localeCompare(String(b.Operation_Number));
    });

    Logger.log('📊 [getFinancialData] mode=' + sourceMode +
               ' | نشط=' + activeRecords.length +
               ' | مؤرشف=' + archivedRecords.length +
               ' | المجموع=' + merged.length);

    // ⚡ احفظ في الـ Cache
    _FINANCIAL_DATA_CACHE[cacheKey] = merged;
    return merged;

  } catch (e) {
    Logger.log('❌ خطأ في getFinancialData: ' + e.toString());
    return [];
  }
}

// ============================================================
// 5. 📊 دوال التقارير (ملخصات) — معدّلة لتمرير sourceMode
// ============================================================
function getTransportCompanySummary(startDate, endDate, companyFilter, agentFilter, sourceMode) {
  var data = getFinancialData(startDate, endDate, companyFilter, '', agentFilter, sourceMode);
  if (!data || data.length === 0) return [];

  var summary = {};
  data.forEach(function(record) {
    var company = record.Main_Transport_Company || 'غير محدد';
    if (!summary[company]) {
      summary[company] = {
        name: company,
        totalTrips: 0,
        totalCost: 0,
        totalSelling: 0,
        totalProfit: 0,
        pendingPayments: 0,
        archivedCount: 0,
        operations: []
      };
    }
    summary[company].totalTrips += 1;
    summary[company].totalCost += record.Amount_SAR || 0;
    summary[company].totalSelling += record.Selling_Price || 0;
    summary[company].totalProfit += record.Profit || 0;
    summary[company].operations.push(record);
    if (record._Source === 'archived') summary[company].archivedCount += 1;
    if (record.Payment_Status === 'غير مدفوع' || record.Payment_Status === '') {
      summary[company].pendingPayments += record.Amount_SAR || 0;
    }
  });
  return Object.values(summary);
}

function getAgentSummary(startDate, endDate, companyFilter, agentFilter, sourceMode) {
  var data = getFinancialData(startDate, endDate, companyFilter, '', agentFilter, sourceMode);
  if (!data || data.length === 0) return [];

  var summary = {};
  data.forEach(function(record) {
    var agent = record.Foreign_Agent || 'غير محدد';
    if (!summary[agent]) {
      summary[agent] = {
        name: agent,
        totalTrips: 0,
        totalCost: 0,
        totalSelling: 0,
        totalProfit: 0,
        pendingPayments: 0,
        archivedCount: 0,
        operations: []
      };
    }
    summary[agent].totalTrips += 1;
    summary[agent].totalCost += record.Amount_SAR || 0;
    summary[agent].totalSelling += record.Selling_Price || 0;
    summary[agent].totalProfit += record.Profit || 0;
    summary[agent].operations.push(record);
    if (record._Source === 'archived') summary[agent].archivedCount += 1;
    if (record.Payment_Status === 'غير مدفوع' || record.Payment_Status === '') {
      summary[agent].pendingPayments += record.Selling_Price || 0;
    }
  });
  return Object.values(summary);
}

function getWeeklyReport(startDate, endDate, companyFilter, agentFilter, sourceMode) {
  try {
    // ⚡ امسح الكاش عند بدء تقرير جديد
    _FINANCIAL_DATA_CACHE = {};
    
    Logger.log('📥 [getWeeklyReport] startDate=' + startDate + 
               ' | endDate=' + endDate + 
               ' | company=' + (companyFilter || '') + 
               ' | agent=' + (agentFilter || '') + 
               ' | sourceMode=' + (sourceMode || 'undefined'));
    
    var allData = getFinancialData(startDate, endDate, companyFilter, '', agentFilter, sourceMode);
    var totalTrips = allData.length;
    var totalCost = 0, totalSelling = 0, totalProfit = 0, totalPending = 0;
    var activeCount = 0, archivedCount = 0;

    allData.forEach(function(r) {
      totalCost += r.Amount_SAR || 0;
      totalSelling += r.Selling_Price || 0;
      totalProfit += r.Profit || 0;
      if (r.Payment_Status === 'غير مدفوع' || r.Payment_Status === '') {
        totalPending += r.Amount_SAR || 0;
      }
      if (r._Source === 'archived') archivedCount++;
      else activeCount++;
    });

    return {
      period: { start: startDate, end: endDate },
      sourceMode: sourceMode || 'all',
      summary: {
        totalTrips: totalTrips,
        totalCost: totalCost,
        totalSelling: totalSelling,
        totalProfit: totalProfit,
        totalPending: totalPending,
        activeCount: activeCount,
        archivedCount: archivedCount
      },
      companies: getTransportCompanySummary(startDate, endDate, companyFilter, agentFilter, sourceMode),
      agents: getAgentSummary(startDate, endDate, companyFilter, agentFilter, sourceMode),
      details: allData
    };
  } catch (e) {
    return { error: e.toString() };
  }
}

// ============================================================
// 6. 🔄 القوائم الديناميكية (لم تتغير — يستفيد تلقائياً من الأرشيف)
// ============================================================
function getDynamicFilterLists(startDate, endDate) {
  try {
    // sourceMode='all' → يشمل النشط والأرشيف في قوائم الفلترة
    var data = getFinancialData(startDate, endDate, '', '', '', 'all');
    if (!data || data.length === 0) return { transportCompanies: [], umrahCompanies: [], agents: [] };

    var transportSet = {}, umrahSet = {}, agentSet = {};
    data.forEach(function(r) {
      if (r.Main_Transport_Company) transportSet[r.Main_Transport_Company] = true;
      if (r.Umrah_Company) umrahSet[r.Umrah_Company] = true;
      if (r.Foreign_Agent) agentSet[r.Foreign_Agent] = true;
    });

    return {
      transportCompanies: Object.keys(transportSet).sort(),
      umrahCompanies: Object.keys(umrahSet).sort(),
      agents: Object.keys(agentSet).sort()
    };
  } catch(e) {
    return { transportCompanies: [], umrahCompanies: [], agents: [] };
  }
}

// ============================================================
// 7. 📅 حساب نطاق الأسبوع الحالي (لم تتغير)
// ============================================================
function getCurrentWeekRange() {
  var now = new Date();
  var day = now.getDay();
  var diff = now.getDate() - day;
  var start = new Date(now);
  start.setDate(diff);
  start.setHours(0,0,0,0);
  var end = new Date(start);
  end.setDate(start.getDate() + 4);
  end.setHours(23,59,59,999);
  return {
    start: formatDateToYMD(start),
    end: formatDateToYMD(end)
  };
}

// ============================================================
// 8. 🖨️ توليد تقرير شركات النقل (مع دعم شارة الأرشيف)
// ============================================================
function generatePrintableReport(startDate, endDate, companyFilter, userData, sourceMode) {
  try {
    sourceMode = sourceMode || 'all';
    var report = getWeeklyReport(startDate, endDate, companyFilter, '', sourceMode);
    if (report.error) return '<p>خطأ: ' + report.error + '</p>';

    var details = report.details;
    var companies = report.companies;

    if (companyFilter && companyFilter !== '') {
      companies = companies.filter(function(c) { return c.name === companyFilter; });
      details = details.filter(function(r) { return (r.Main_Transport_Company || '') === companyFilter; });
    }

    var userName = userData && userData.name ? userData.name : 'إدارة التشغيل';
    var companyName = userData && userData.company ? userData.company : 'SkyTouch';
    var periodText = 'من ' + (startDate || '') + ' إلى ' + (endDate || '');

    var now = new Date();
    var days = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    var dayName = days[now.getDay()];
    var dateStr = now.getFullYear() + '/' + String(now.getMonth()+1).padStart(2,'0') + '/' + String(now.getDate()).padStart(2,'0');
    var timeStr = String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
    var printDate = dayName + ' ' + dateStr + ' الساعة ' + timeStr;

    var companyNameDisplay = companyFilter || 'جميع الشركات';
    var startDisplay = startDate || 'غير محدد';
    var endDisplay = endDate || 'غير محدد';
    var reportTitle = 'كشف حساب ' + companyNameDisplay + ' الفترة من ' + startDisplay + ' إلى ' + endDisplay;

    // ✅ وصف المصدر
    var sourceLabel = '';
    if (sourceMode === 'all') sourceLabel = 'النشطة + المؤرشفة';
    else if (sourceMode === 'active') sourceLabel = 'النشطة فقط';
    else if (sourceMode === 'archived') sourceLabel = 'المؤرشفة فقط';

    var logoUrl = "https://drive.google.com/thumbnail?id=1-IHBaKNfQLEeCBss6nmnK0Rtqp4HS4-M&sz=w1000";

    // ✅ جدول ملخص الشركات (مع عمود الأرشيف)
    var companyRows = '';
    companies.forEach(function(c, index) {
      var profitColor = c.totalProfit >= 0 ? '#15803d' : '#dc2626';
      var rowClass = (index % 2 === 0) ? 'even' : 'odd';
      var archBadge = c.archivedCount > 0
        ? ' <span style="font-size:10px;color:#64748b;">🗄️ ' + c.archivedCount + '</span>'
        : '';
      companyRows += '<tr class="' + rowClass + '">' +
        '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:12px;color:#1e293b;">' + (index + 1) + '</td>' +
        '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:800;font-size:12px;color:#005f73;">' + c.name + '</td>' +
        '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:12px;color:#1e293b;">' + c.totalTrips + archBadge + '</td>' +
        '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:12px;color:#b45309;">' + c.totalCost.toLocaleString() + '</td>' +
        '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:12px;color:#15803d;">' + c.totalSelling.toLocaleString() + '</td>' +
        '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:12px;color:' + profitColor + ';">' + c.totalProfit.toLocaleString() + '</td>' +
        '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:12px;color:#dc2626;">' + c.pendingPayments.toLocaleString() + '</td>' +
        '</tr>';
    });

    // ✅ جدول تفاصيل الرحلات (مع شارة الأرشيف)
    var detailRows = '';
    details.forEach(function(r, index) {
      var rowClass = (index % 2 === 0) ? 'even' : 'odd';
      // ✨ شارة المصدر
      var sourceBadge = r._Source === 'archived'
        ? '<span style="display:inline-block;font-size:9px;background:#f1f5f9;color:#64748b;padding:1px 5px;border-radius:4px;margin-right:3px;" title="مؤرشف في ' + (r._ArchivedAt || '') + '">🗄️</span>'
        : '';
      detailRows += '<tr class="' + rowClass + '">' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#1e293b;">' + (index + 1) + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#1e293b;white-space:nowrap;">' + (r.Date || '---') + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#005f73;word-break:break-word;white-space:normal;max-width:80px;">' + sourceBadge + (r.Operation_Number || '---') + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#1e293b;word-break:break-word;white-space:normal;max-width:80px;">' + (r.Movement_Type || '---') + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#1e293b;word-break:break-word;white-space:normal;max-width:100px;">' + (r.From || '---') + ' ← ' + (r.To || '---') + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#1e293b;word-break:break-word;white-space:normal;max-width:90px;">' + (r.Foreign_Agent || '---') + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#005f73;">' + (r.Amount_SAR || 0).toLocaleString() + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#0ea5e9;">' + (r.Selling_Price || 0).toLocaleString() + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#1e293b;word-break:break-word;white-space:normal;max-width:120px;">' + (r.Notes || '---') + '</td>' +
        '</tr>';
    });

    var summary = report.summary;

    // ✅ بطاقة إضافية: تفصيل المصدر (إن كان مختلطاً)
    var sourceBreakdown = '';
    if (sourceMode === 'all' && summary.archivedCount > 0) {
      sourceBreakdown =
        '<div class="kpi-card"><div class="kpi-label">🗄️ من الأرشيف</div><div class="kpi-value" style="color:#64748b;">' +
        summary.archivedCount + ' / ' + summary.totalTrips + '</div></div>';
    }

    return `
<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<title>${reportTitle}</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&family=Tajawal:wght@400;500;700;800;900&display=swap" rel="stylesheet">
<style>
  @page { size: A4 landscape; margin: 8mm 10mm; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Tajawal', sans-serif;
    background: #f1f5f9;
    margin: 0;
    padding: 0;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .page-container {
    width: 100%;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    background: white;
  }
  .header {
    background: linear-gradient(135deg, #005f73 0%, #0a9396 100%);
    padding: 12px 24px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 3px solid #0a9396;
    min-height: 80px;
  }
  .header .left { text-align: right; flex: 0 0 auto; }
  .header .left .brand {
    font-family: 'Cairo', sans-serif;
    font-size: 26px; font-weight: 900; color: white;
    letter-spacing: 2px; line-height: 1.1;
    text-shadow: 0 2px 8px rgba(0,0,0,0.15);
  }
  .header .left .period {
    font-size: 13px; font-weight: 600;
    color: rgba(255,255,255,0.85); margin-top: 2px;
  }
  .header .left .source-mode {
    font-size: 11px; font-weight: 700;
    color: #fde68a; margin-top: 3px;
  }
  .header .center { text-align: center; flex: 1; padding: 0 20px; }
  .header .center .title {
    font-size: 20px; font-weight: 800; color: white;
    text-shadow: 0 2px 8px rgba(0,0,0,0.1);
  }
  .header .right { flex: 0 0 auto; }
  .header .right img { height: 60px; width: auto; filter: brightness(0) invert(1); }
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 8px;
    padding: 10px 16px;
    background: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
  }
  .kpi-card {
    background: white;
    border-radius: 10px;
    padding: 6px 10px;
    text-align: center;
    box-shadow: 0 1px 4px rgba(0,0,0,0.04);
    border-right: 4px solid #005f73;
  }
  .kpi-card .kpi-label {
    font-size: 8px; font-weight: 700; color: #94a3b8;
    text-transform: uppercase; letter-spacing: 0.3px;
  }
  .kpi-card .kpi-value {
    font-size: 16px; font-weight: 900; color: #1e293b;
    font-family: 'Cairo', sans-serif; margin-top: 1px;
  }
  .kpi-card .kpi-value.green { color: #15803d; }
  .kpi-card .kpi-value.orange { color: #b45309; }
  .kpi-card .kpi-value.red { color: #dc2626; }
  .kpi-card .kpi-value.blue { color: #1d4ed8; }
  .kpi-card .kpi-value.purple { color: #7c3aed; }
  .table-section { padding: 6px 16px 10px 16px; }
  .table-section .section-title {
    font-size: 14px; font-weight: 800; color: #1e293b;
    margin: 6px 0 6px 0; padding-right: 10px;
    border-right: 4px solid #0ea5e9;
    display: flex; align-items: center; gap: 6px;
  }
  .table-section .section-title .badge-count {
    background: #0ea5e9; color: white; border-radius: 20px;
    padding: 0 10px; font-size: 11px; font-weight: 700; line-height: 22px;
  }
  .table-wrapper {
    overflow: visible; border-radius: 10px;
    border: 1px solid #cbd5e1; background: white;
    box-shadow: 0 2px 8px rgba(0,0,0,0.06);
  }
  table { width: 100%; border-collapse: collapse; font-size: 10px; }
  thead th {
    background: linear-gradient(135deg, #005f73, #0a9396);
    color: white; padding: 8px 6px; text-align: center;
    font-weight: 700; font-size: 9px; text-transform: uppercase;
    letter-spacing: 0.3px; border: none;
    border-left: 1px solid rgba(255,255,255,0.06);
  }
  thead th:last-child { border-left: none; }
  tr.even td { background-color: #ffffff !important; }
  tr.odd td { background-color: #e2e8f0 !important; }
  tr:hover td { background-color: #cbd5e1 !important; }
  td {
    padding: 6px 8px; border-bottom: 1px solid #cbd5e1;
    text-align: center; color: #1e293b; vertical-align: middle;
    font-size: 11px; font-weight: 700;
    word-break: break-word !important;
    white-space: normal !important;
  }
  .footer {
    background: #f8fafc; padding: 10px 24px; margin-top: auto;
    border-top: 2px solid #e2e8f0;
    display: flex; justify-content: space-between; align-items: center;
    font-size: 11px; color: #94a3b8; flex-wrap: wrap; gap: 8px;
  }
  .footer .print-time {
    display: flex; align-items: center; gap: 8px;
    color: #475569; font-weight: 600;
  }
  .footer .user-signature {
    font-weight: 700; color: #1e293b; background: white;
    padding: 4px 16px; border-radius: 30px;
    border-right: 4px solid #0ea5e9;
    box-shadow: 0 1px 4px rgba(0,0,0,0.04);
    display: flex; align-items: center; gap: 8px; font-size: 12px;
  }
  @media print {
    body { background: white; }
    .header { background: linear-gradient(135deg, #005f73 0%, #0a9396 100%) !important; -webkit-print-color-adjust: exact; }
    .kpi-card { background: white !important; -webkit-print-color-adjust: exact; }
    thead th { background: linear-gradient(135deg, #005f73, #0a9396) !important; -webkit-print-color-adjust: exact; }
    .footer .user-signature { background: white !important; -webkit-print-color-adjust: exact; }
    .kpi-grid { background: #f8fafc !important; -webkit-print-color-adjust: exact; }
    tr.even td { background-color: #ffffff !important; -webkit-print-color-adjust: exact; }
    tr.odd td { background-color: #e2e8f0 !important; -webkit-print-color-adjust: exact; }
  }
</style>
</head>
<body>
<div class="page-container">

  <div class="header">
    <div class="left">
      <div class="brand">✈️ SKY TOUCH</div>
      <div class="period">📅 الفترة: ${periodText}</div>
      <div class="source-mode">📂 المصدر: ${sourceLabel}</div>
    </div>
    <div class="center">
      <div class="title">📋 ${reportTitle}</div>
    </div>
    <div class="right">
      <img src="${logoUrl}" alt="Sky Touch" onerror="this.style.display='none';">
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi-card"><div class="kpi-label">🚍 الرحلات</div><div class="kpi-value blue">${summary.totalTrips}</div></div>
    <div class="kpi-card"><div class="kpi-label">💰 التكلفة</div><div class="kpi-value orange">${summary.totalCost.toLocaleString()}</div></div>
    <div class="kpi-card"><div class="kpi-label">📈 المبيعات</div><div class="kpi-value green">${summary.totalSelling.toLocaleString()}</div></div>
    <div class="kpi-card"><div class="kpi-label">💎 الربح</div><div class="kpi-value green">${summary.totalProfit.toLocaleString()}</div></div>
    <div class="kpi-card"><div class="kpi-label">⏳ المستحق</div><div class="kpi-value red">${summary.totalPending.toLocaleString()}</div></div>
    ${sourceBreakdown || '<div class="kpi-card"><div class="kpi-label">📊 الهامش</div><div class="kpi-value purple">' + (summary.totalCost > 0 ? Math.round((summary.totalProfit/summary.totalCost)*100) : 0) + '%</div></div>'}
  </div>

  <div class="table-section">
    <div class="section-title">🏢 ملخص شركات النقل <span class="badge-count">${companies.length}</span></div>
    <div class="table-wrapper">
      <table>
        <thead><tr><th>#</th><th>شركة النقل</th><th>الرحلات</th><th>التكلفة</th><th>المبيعات</th><th>الربح</th><th>المستحق</th></tr></thead>
        <tbody>${companyRows}</tbody>
      </table>
    </div>
  </div>

  <div class="table-section">
    <div class="section-title">📋 تفاصيل الرحلات <span class="badge-count">${details.length}</span></div>
    <div class="table-wrapper">
      <table>
        <thead><tr><th>#</th><th>📅 التاريخ</th><th>🔢 التشغيل</th><th>🚍 الحركة</th><th>🗺️ المسار</th><th>🤝 الوكيل</th><th>💰 الشراء</th><th>📈 البيع</th><th>📝 ملاحظات</th></tr></thead>
        <tbody>${detailRows}</tbody>
      </table>
    </div>
  </div>

  <div class="footer">
    <div class="print-time">🕐 تاريخ الطباعة: ${printDate}</div>
    <div class="user-signature">👤 إدارة التشغيل: ${userName}</div>
  </div>

</div>
<script>
  window.onbeforeprint = function() {
    var containers = document.querySelectorAll('.page-container');
    for (var i = 0; i < containers.length; i++) {
      containers[i].style.height = 'auto';
      containers[i].style.minHeight = 'auto';
    }
  };
  setTimeout(function(){ window.print(); }, 800);
  window.onafterprint = function() { window.close(); };
</script>
</body>
</html>
`;
  } catch (e) {
    return '<p>حدث خطأ: ' + e.toString() + '</p>';
  }
}

// ============================================================
// 9. 🖨️ توليد تقرير الوكيل (مع دعم شارة الأرشيف)
// ============================================================
function generateAgentReport(startDate, endDate, agentName, userData, lang, sourceMode) {
  try {
    sourceMode = sourceMode || 'all';
    if (!agentName) return '<p>الرجاء اختيار وكيل.</p>';
    var report = getWeeklyReport(startDate, endDate, '', agentName, sourceMode);
    if (report.error) return '<p>خطأ: ' + report.error + '</p>';

    var details = report.details;
    if (!details || details.length === 0) return '<p>لا توجد رحلات لهذا الوكيل.</p>';

    var langKey = (lang || 'AR').toUpperCase();
    var L = getLanguageDict(langKey);
    var isRTL = (langKey === 'AR' || langKey === 'UR');
    var dir = isRTL ? 'rtl' : 'ltr';

    var userName = userData && userData.name ? userData.name : 'إدارة التشغيل';
    var companyName = userData && userData.company ? userData.company : 'SkyTouch';
    var periodText = L.period + ' ' + (startDate || '') + ' → ' + (endDate || '');

    var now = new Date();
    var days = isRTL ? ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    var dayName = days[now.getDay()];
    var dateStr = now.getFullYear() + '/' + String(now.getMonth()+1).padStart(2,'0') + '/' + String(now.getDate()).padStart(2,'0');
    var timeStr = String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
    var printDate = dayName + ' ' + dateStr + ' ' + (isRTL ? 'الساعة' : 'at') + ' ' + timeStr;

    var agentNameDisplay = agentName || 'الوكيل';
    var startDisplay = startDate || 'غير محدد';
    var endDisplay = endDate || 'غير محدد';
    var reportTitle = 'كشف حساب الوكيل ' + agentNameDisplay + ' الفترة من ' + startDisplay + ' إلى ' + endDisplay;

    var logoUrl = "https://drive.google.com/thumbnail?id=1-IHBaKNfQLEeCBss6nmnK0Rtqp4HS4-M&sz=w1000";

    var totalTrips = details.length;
    var totalSelling = 0, totalPending = 0, archivedCount = 0;
    details.forEach(function(r) {
      totalSelling += r.Selling_Price || 0;
      if (r.Payment_Status === 'غير مدفوع' || r.Payment_Status === '') {
        totalPending += r.Selling_Price || 0;
      }
      if (r._Source === 'archived') archivedCount++;
    });

    // ✅ جدول التفاصيل مع شارة الأرشيف
    var detailRows = '';
    details.forEach(function(r, index) {
      var rowClass = (index % 2 === 0) ? 'even' : 'odd';
      var from = smartTranslate(r.From || '---', langKey);
      var to = smartTranslate(r.To || '---', langKey);
      var sourceBadge = r._Source === 'archived'
        ? '<span style="display:inline-block;font-size:9px;background:#f1f5f9;color:#64748b;padding:1px 5px;border-radius:4px;margin-right:3px;" title="مؤرشف">🗄️</span>'
        : '';
      detailRows += '<tr class="' + rowClass + '">' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#1e293b;">' + (index + 1) + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#1e293b;white-space:nowrap;">' + (r.Date || '---') + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#005f73;word-break:break-word;white-space:normal;max-width:80px;">' + sourceBadge + (r.Operation_Number || '---') + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#1e293b;word-break:break-word;white-space:normal;max-width:60px;">' + (r.Group_Number || '---') + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#1e293b;word-break:break-word;white-space:normal;max-width:100px;">' + from + ' ← ' + to + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#1e293b;word-break:break-word;white-space:normal;max-width:70px;">' + (r.Movement_Type || '---') + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#15803d;">' + (r.Selling_Price || 0).toLocaleString() + '</td>' +
        '<td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;font-size:11px;color:#1e293b;word-break:break-word;white-space:normal;max-width:120px;">' + (r.Notes || '---') + '</td>' +
        '</tr>';
    });

    return `
<!DOCTYPE html>
<html dir="${dir}" lang="${langKey.toLowerCase()}">
<head>
<meta charset="UTF-8">
<title>${reportTitle}</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&family=Tajawal:wght@400;500;700;800;900&display=swap" rel="stylesheet">
<style>
  @page { size: A4 landscape; margin: 8mm 10mm; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Tajawal', sans-serif;
    background: #f1f5f9; margin: 0; padding: 0;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .page-container {
    width: 100%; min-height: 100vh;
    display: flex; flex-direction: column; background: white;
  }
  .header {
    background: linear-gradient(135deg, #0ea5e9 0%, #005f73 100%);
    padding: 12px 24px;
    display: flex; justify-content: space-between; align-items: center;
    border-bottom: 3px solid #0a9396; min-height: 80px;
  }
  .header .left { text-align: ${isRTL ? 'right' : 'left'}; flex: 0 0 auto; }
  .header .left .brand {
    font-family: 'Cairo', sans-serif;
    font-size: 26px; font-weight: 900; color: white;
    letter-spacing: 2px; line-height: 1.1;
    text-shadow: 0 2px 8px rgba(0,0,0,0.15);
  }
  .header .left .period {
    font-size: 13px; font-weight: 600;
    color: rgba(255,255,255,0.85); margin-top: 2px;
  }
  .header .left .source-mode {
    font-size: 11px; font-weight: 700; color: #fde68a; margin-top: 3px;
  }
  .header .center { text-align: center; flex: 1; padding: 0 20px; }
  .header .center .title {
    font-size: 20px; font-weight: 800; color: white;
    text-shadow: 0 2px 8px rgba(0,0,0,0.1);
  }
  .header .right { flex: 0 0 auto; }
  .header .right img { height: 60px; width: auto; display: block; object-fit: contain; }
  .message-box {
    background: #f0f9ff; border-right: 5px solid #0ea5e9;
    padding: 8px 16px; margin: 8px 16px 6px 16px; border-radius: 8px;
  }
  .message-box p { margin: 0; font-size: 12px; font-weight: 600; color: #1e293b; }
  .kpi-grid {
    display: grid; grid-template-columns: repeat(4, 1fr);
    gap: 8px; padding: 8px 16px; background: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
  }
  .kpi-card {
    background: white; border-radius: 10px; padding: 6px 10px;
    text-align: center; box-shadow: 0 1px 4px rgba(0,0,0,0.04);
    border-right: 4px solid #0ea5e9;
  }
  .kpi-card .kpi-label {
    font-size: 8px; font-weight: 700; color: #94a3b8;
    text-transform: uppercase; letter-spacing: 0.3px;
  }
  .kpi-card .kpi-value {
    font-size: 16px; font-weight: 900; color: #1e293b;
    font-family: 'Cairo', sans-serif; margin-top: 1px;
  }
  .kpi-card .kpi-value.green { color: #15803d; }
  .kpi-card .kpi-value.red { color: #dc2626; }
  .kpi-card .kpi-value.blue { color: #1d4ed8; }
  .table-section { padding: 6px 16px 10px 16px; }
  .table-section .section-title {
    font-size: 14px; font-weight: 800; color: #1e293b;
    margin: 6px 0 6px 0; padding-right: 10px;
    border-right: 4px solid #0ea5e9;
    display: flex; align-items: center; gap: 6px;
  }
  .table-section .section-title .badge-count {
    background: #0ea5e9; color: white; border-radius: 20px;
    padding: 0 10px; font-size: 11px; font-weight: 700; line-height: 22px;
  }
  .table-wrapper {
    overflow: visible; border-radius: 10px;
    border: 1px solid #cbd5e1; background: white;
    box-shadow: 0 2px 8px rgba(0,0,0,0.06);
  }
  table { width: 100%; border-collapse: collapse; font-size: 10px; }
  thead th {
    background: linear-gradient(135deg, #0ea5e9, #005f73);
    color: white; padding: 8px 6px; text-align: center;
    font-weight: 700; font-size: 9px; text-transform: uppercase;
    letter-spacing: 0.3px; border: none;
    border-left: 1px solid rgba(255,255,255,0.06);
  }
  thead th:last-child { border-left: none; }
  tr.even td { background-color: #ffffff !important; }
  tr.odd td { background-color: #e2e8f0 !important; }
  tr:hover td { background-color: #cbd5e1 !important; }
  td {
    padding: 6px 8px; border-bottom: 1px solid #cbd5e1;
    text-align: center; color: #1e293b; vertical-align: middle;
    font-size: 11px; font-weight: 700;
    word-break: break-word !important; white-space: normal !important;
  }
  .footer {
    background: #f8fafc; padding: 10px 24px; margin-top: auto;
    border-top: 2px solid #e2e8f0;
    display: flex; justify-content: space-between; align-items: center;
    font-size: 11px; color: #94a3b8; flex-wrap: wrap; gap: 8px;
  }
  .footer .print-time {
    display: flex; align-items: center; gap: 8px;
    color: #475569; font-weight: 600;
  }
  .footer .user-signature {
    font-weight: 700; color: #1e293b; background: white;
    padding: 4px 16px; border-radius: 30px;
    border-right: 4px solid #0ea5e9;
    box-shadow: 0 1px 4px rgba(0,0,0,0.04);
    display: flex; align-items: center; gap: 8px; font-size: 12px;
  }
  @media print {
    body { background: white; }
    .header { background: linear-gradient(135deg, #0ea5e9 0%, #005f73 100%) !important; -webkit-print-color-adjust: exact; }
    .kpi-card { background: white !important; -webkit-print-color-adjust: exact; }
    thead th { background: linear-gradient(135deg, #0ea5e9, #005f73) !important; -webkit-print-color-adjust: exact; }
    .footer .user-signature { background: white !important; -webkit-print-color-adjust: exact; }
    .kpi-grid { background: #f8fafc !important; -webkit-print-color-adjust: exact; }
    tr.even td { background-color: #ffffff !important; -webkit-print-color-adjust: exact; }
    tr.odd td { background-color: #e2e8f0 !important; -webkit-print-color-adjust: exact; }
  }
</style>
</head>
<body>
<div class="page-container">

  <div class="header">
    <div class="left">
      <div class="brand">✈️ SKY TOUCH</div>
      <div class="period">${L.period}: ${periodText}</div>
      <div class="source-mode">📂 المصدر: ${sourceMode === 'all' ? 'الكل' : (sourceMode === 'active' ? 'نشط فقط' : 'أرشيف فقط')}</div>
    </div>
    <div class="center">
      <div class="title">📋 ${L.agentReportTitle} ${agentName}</div>
    </div>
    <div class="right">
      <img src="${logoUrl}" alt="Sky Touch" onerror="this.style.display='none';">
    </div>
  </div>

  <div class="message-box">
    <p>✋ ${L.greeting.replace('{agent}', agentName)}</p>
  </div>

  <div class="kpi-grid">
    <div class="kpi-card"><div class="kpi-label">🚍 ${L.totalTrips}</div><div class="kpi-value blue">${totalTrips}</div></div>
    <div class="kpi-card"><div class="kpi-label">💰 ${L.totalAmount}</div><div class="kpi-value green">${totalSelling.toLocaleString()}</div></div>
    <div class="kpi-card"><div class="kpi-label">⏳ ${L.pending}</div><div class="kpi-value red">${totalPending.toLocaleString()}</div></div>
    <div class="kpi-card"><div class="kpi-label">🗄️ من الأرشيف</div><div class="kpi-value blue">${archivedCount} / ${totalTrips}</div></div>
  </div>

  <div class="table-section">
    <div class="section-title">📋 ${L.detailsTitle} <span class="badge-count">${details.length}</span></div>
    <div class="table-wrapper">
      <table>
        <thead><tr>
          <th>#</th><th>📅 ${L.date}</th><th>🔢 ${L.operation}</th><th>📁 ${L.group}</th><th>🗺️ ${L.route}</th><th>🚍 ${L.movement}</th><th>💰 ${L.selling}</th><th>📝 ${L.notes}</th>
        </tr></thead>
        <tbody>${detailRows}</tbody>
      </table>
    </div>
  </div>

  <div class="footer">
    <div class="print-time">🕐 ${L.printDate}: ${printDate}</div>
    <div class="user-signature">👤 ${L.management}: ${userName}</div>
  </div>

</div>
<script>
  window.onbeforeprint = function() {
    var containers = document.querySelectorAll('.page-container');
    for (var i = 0; i < containers.length; i++) {
      containers[i].style.height = 'auto';
      containers[i].style.minHeight = 'auto';
    }
  };
  setTimeout(function(){ window.print(); }, 800);
  window.onafterprint = function() { window.close(); };
</script>
</body>
</html>
`;
  } catch (e) {
    return '<p>حدث خطأ: ' + e.toString() + '</p>';
  }
}

// ============================================================
// 10. 🌍 دوال الترجمة (لم تتغير — انسخها كما هي من ملفك الأصلي)
// ============================================================
function getLanguageDict(lang) {
  var dicts = {
    'AR': {
      period: 'الفترة', agentReportTitle: 'كشف حساب الوكيل',
      printDate: 'تاريخ الطباعة',
      greeting: 'السادة / {agent}، يسرنا تقديم كشف الحساب الخاص بكم عن الفترة المحددة. نأمل الإطلاع عليه وإعلامنا بأي ملاحظات. شاكرين تعاونكم.',
      totalTrips: 'عدد الرحلات', totalAmount: 'إجمالي المستحق',
      pending: 'المتعلق', extras: 'الإضافات',
      detailsTitle: 'تفاصيل الرحلات', date: 'التاريخ',
      operation: 'التشغيل', group: 'المجموعة', route: 'المسار',
      movement: 'الحركة', amount: 'المبلغ', selling: 'البيع',
      notes: 'ملاحظات', management: 'إدارة التشغيل'
    },
    'EN': {
      period: 'Period', agentReportTitle: 'Agent Statement',
      printDate: 'Print Date',
      greeting: 'Dear {agent}, please find attached your statement for the specified period. Kindly review and inform us of any observations. Thank you for your cooperation.',
      totalTrips: 'Total Trips', totalAmount: 'Total Amount',
      pending: 'Pending', extras: 'Extras',
      detailsTitle: 'Trip Details', date: 'Date',
      operation: 'Operation', group: 'Group', route: 'Route',
      movement: 'Movement', amount: 'Amount', selling: 'Selling',
      notes: 'Notes', management: 'Operations Management'
    },
    'BN': {
      period: 'সময়কাল', agentReportTitle: 'এজেন্ট স্টেটমেন্ট',
      printDate: 'প্রিন্ট তারিখ',
      greeting: 'প্রিয় {agent}, নির্দিষ্ট সময়ের জন্য আপনার স্টেটমেন্ট সংযুক্ত রয়েছে। দয়া করে পর্যালোচনা করুন এবং কোনো পর্যবেক্ষণ জানান। আপনার সহযোগিতার জন্য ধন্যবাদ।',
      totalTrips: 'মোট ট্রিপ', totalAmount: 'মোট পরিমাণ',
      pending: 'বাকি', extras: 'অতিরিক্ত',
      detailsTitle: 'ট্রিপ বিবরণ', date: 'তারিখ',
      operation: 'অপারেশন', group: 'গ্রুপ', route: 'রুট',
      movement: 'মুভমেন্ট', amount: 'পরিমাণ', selling: 'বিক্রয়',
      notes: 'নোট', management: 'অপারেশন ব্যবস্থাপনা'
    },
    'UR': {
      period: 'مدت', agentReportTitle: 'ایجنٹ کا بیان',
      printDate: 'طباعت کی تاریخ',
      greeting: 'محترم {agent}، مخصوص مدت کے لیے آپ کا بیان منسلک ہے۔ براہ کرم اس کا جائزہ لیں اور کسی بھی مشاہدے سے آگاہ کریں۔ آپ کے تعاون کا شکریہ۔',
      totalTrips: 'کل ٹرپس', totalAmount: 'کل رقم',
      pending: 'بقایا', extras: 'اضافی',
      detailsTitle: 'ٹرپ کی تفصیلات', date: 'تاریخ',
      operation: 'آپریشن', group: 'گروپ', route: 'راستہ',
      movement: 'حرکت', amount: 'رقم', selling: 'فروخت',
      notes: 'نوٹس', management: 'آپریشنز مینجمنٹ'
    }
  };
  return dicts[lang] || dicts['AR'];
}

// ✅ smartTranslate — إن كانت موجودة في ملفك، أبقها. إن لم تكن، أضف نسخة بسيطة
function smartTranslate(text, lang) {
  if (!text) return text;
  if (!lang || lang === 'AR') return text;
  var dict = {
    'مكة المكرمة': {EN: 'Makkah', BN: 'মক্কা', UR: 'مکہ'},
    'المدينة المنورة': {EN: 'Madinah', BN: 'মদিনা', UR: 'مدینہ'},
    'مطار جدة': {EN: 'Jeddah Airport', BN: 'জেদ্দা বিমানবন্দর', UR: 'جدہ ایئرپورٹ'},
    'مطار المدينة': {EN: 'Madinah Airport', BN: 'মদিনা বিমানবন্দর', UR: 'مدینہ ایئرپورٹ'},
    'مزارات مكة': {EN: 'Makkah Ziyarat', BN: 'মক্কা জিয়ারত', UR: 'مکہ زیارت'},
    'مزارات المدينة': {EN: 'Madinah Ziyarat', BN: 'মদিনা জিয়ারত', UR: 'مدینہ زیارت'},
    'وصول / استقبال': {EN: 'Arrival', BN: 'আগমন', UR: 'آمد'},
    'مغادرة': {EN: 'Departure', BN: 'প্রস্থান', UR: 'روانگی'},
    'بين المدن': {EN: 'Intercity', BN: 'আন্তঃনগর', UR: 'بین المدینہ'}
  };
  return (dict[text] && dict[text][lang]) ? dict[text][lang] : text;
}

// ============================================================
// 11. 🔍 البحث العام (لم يتغير)
// ============================================================
function searchAllRecords(searchTerm) {
  try {
    if (!searchTerm || searchTerm.trim() === '') return [];

    var term = searchTerm.trim().toLowerCase();
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Main_Operations');
    if (!sheet) return [];

    var values = sheet.getDataRange().getValues();
    if (values.length < 3) return [];

    var headers = values[0];
    var colMap = {};
    headers.forEach(function(h, i) {
      if (h) colMap[h.toString().trim()] = i;
    });

    var requiredCols = ['Operation_Number', 'Group_Number', 'Notes', 'From', 'To', 'Main_Transport_Company', 'Foreign_Agent'];
    var missing = requiredCols.filter(function(c) { return colMap[c] === undefined; });
    if (missing.length > 0) {
      Logger.log('❌ أعمدة مفقودة للبحث: ' + missing.join(', '));
      return [];
    }

    var rows = values.slice(2);
    var results = [];

    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var recordType = (row[colMap['Record_Type']] || '').toString().trim();
      if (recordType !== 'HEADER') continue;

      var amount = parseFloat(row[colMap['Amount_SAR']]) || 0;
      if (amount <= 0) continue;

      var searchText = (
        (row[colMap['Operation_Number']] || '') + ' ' +
        (row[colMap['Group_Number']] || '') + ' ' +
        (row[colMap['Notes']] || '') + ' ' +
        (row[colMap['From']] || '') + ' ' +
        (row[colMap['To']] || '') + ' ' +
        (row[colMap['Main_Transport_Company']] || '') + ' ' +
        (row[colMap['Foreign_Agent']] || '')
      ).toLowerCase();

      if (searchText.includes(term)) {
        var record = {
          Operation_Number: (row[colMap['Operation_Number']] || '').toString().trim(),
          Group_Number: (row[colMap['Group_Number']] || '').toString().trim(),
          Date: (row[colMap['Date']] || '').toString().trim(),
          Main_Transport_Company: (row[colMap['Main_Transport_Company']] || '').toString().trim(),
          Transport_Company: (row[colMap['Transport_Company']] || '').toString().trim(),
          Umrah_Company: (row[colMap['Umrah_Company']] || '').toString().trim(),
          Foreign_Agent: (row[colMap['Foreign_Agent']] || '').toString().trim(),
          Movement_Type: (row[colMap['Movement_Type']] || '').toString().trim(),
          From: (row[colMap['From']] || '').toString().trim(),
          To: (row[colMap['To']] || '').toString().trim(),
          Notes: (row[colMap['Notes']] || '').toString().trim(),
          Amount_SAR: parseFloat(row[colMap['Amount_SAR']]) || 0,
          Selling_Price: parseFloat(row[colMap['Selling_Price']]) || 0,
          Payment_Status: (row[colMap['Payment_Status']] || '').toString().trim(),
          _Source: 'active'
        };
        record.Profit = record.Selling_Price - record.Amount_SAR;
        results.push(record);
      }
    }

    return results;

  } catch (e) {
    Logger.log('❌ خطأ في searchAllRecords: ' + e.toString());
    return [];
  }
}

// ============================================================
// 12. ✅ فتح نافذة التقرير المالي (لم يتغير)
// ============================================================
function showFinanceReport() {
  try {
    var template = HtmlService.createTemplateFromFile('finance_report');
    template.authToken = Auth_issueSheetSession_();
    template.webAppUrl = ScriptApp.getService().getUrl();

    var html = template.evaluate()
      .setWidth(1400)
      .setHeight(900)
      .setTitle('📊 التقرير المالي المتكامل — SkyTouch')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

    SpreadsheetApp.getUi().showModalDialog(html, '📊 التقرير المالي المتكامل');
  } catch (e) {
    SpreadsheetApp.getUi().alert('❌ خطأ: ' + e.toString());
  }
}
// ============================================================
// 🧾 مطابقة كشف شركة نقل مع Main_Operations + Archive_Operations
// ============================================================
function _reconClean_(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\s+/g, ' ').trim();
}

// رقم التشغيل: حروف كبيرة + أرقام فقط، والحرف أولاً ("18B" ← "B18")
function _reconRef_(s) {
  var x = _reconClean_(s).toUpperCase()
    .replace(/[٠-٩]/g, function(d) { return String(d.charCodeAt(0) - 1632); })
    .replace(/[^A-Z0-9]/g, '');
  var m = x.match(/^(\d+)([A-Z]+)$/);
  if (m) x = m[2] + m[1];
  return x;
}

// المكان بمستوى المدينة: JED / MAK / MAD، مع Z: للمزارات
function _reconPlace_(s) {
  var x = _reconClean_(s).toLowerCase();
  if (!x) return '';
  var zi = /ziara|ziyar|zayar|mazar|مزار|زيار/.test(x);
  var city = '';
  if (/jed|جد[ةه]/.test(x)) city = 'JED';
  else if (/mak|mecca|مك[ةه]/.test(x)) city = 'MAK';
  else if (/mad|med|مدين/.test(x)) city = 'MAD';
  if (zi) return city ? ('Z:' + city) : 'Z';
  return city || '?';
}

function _reconRoute_(from, to) {
  var a = _reconPlace_(from), b = _reconPlace_(to);
  if (a === 'Z' && b && b !== '?') a = 'Z:' + b.replace('Z:', '');
  if (b === 'Z' && a && a !== '?') b = 'Z:' + a.replace('Z:', '');
  var known = !!(a && b && a !== '?' && b !== '?' && a !== 'Z' && b !== 'Z');
  return { key: a + '>' + b, known: known };
}

// أسماء شركات النقل (من الورقتين) لقائمة الاختيار
function getStatementCompanies(token) {
  var g = _reconAuth_(token);
  if (!g.ok) return [];
  return _getStatementCompaniesImpl_();
}

function _getStatementCompaniesImpl_() {
  try {
    var cache = CacheService.getScriptCache();
    var hit = cache.get('recon_companies_v1');
    if (hit) { try { return JSON.parse(hit); } catch (e) {} }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var set = {};
    ['Main_Operations', 'Archive_Operations'].forEach(function(n) {
      var sh = ss.getSheetByName(n);
      if (!sh) return;
      var v = sh.getDataRange().getValues();
      if (v.length < 3) return;
      var m = _buildColMapSmart_(v[0], v[1], n);
      var ci = m['Main_Transport_Company'];
      if (ci === undefined) return;
      for (var i = 2; i < v.length; i++) {
        var name = _reconClean_(v[i][ci]);
        if (name) {
          var k = name.toLowerCase();
          if (!set[k]) set[k] = name;
        }
      }
    });
    var list = Object.keys(set).map(function(k) { return set[k]; })
      .sort(function(a, b) { return a.localeCompare(b, 'ar'); });
    cache.put('recon_companies_v1', JSON.stringify(list), 300);
    return list;
  } catch (e) {
    Logger.log('❌ [getStatementCompanies] ' + e.toString());
    return [];
  }
}

// قراءة صفوف HEADER فقط للشركات المحددة من الورقتين (بما فيها مبلغ 0)
function _reconReadSystem_(companyKeys) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var out = [];
  ['Main_Operations', 'Archive_Operations'].forEach(function(sheetName) {
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) return;
    var values = sheet.getDataRange().getValues();
    if (values.length < 3) return;
    var colMap = _buildColMapSmart_(values[0], values[1], sheetName);
    var cOp = colMap['Operation_Number'], cAmt = colMap['Amount_SAR'],
        cRec = colMap['Record_Type'], cCo = colMap['Main_Transport_Company'];
    if (cOp === undefined || cAmt === undefined || cRec === undefined || cCo === undefined) {
      Logger.log('⚠️ [recon] أعمدة ناقصة في ' + sheetName);
      return;
    }
    var cDate = colMap['Date'], cFrom = colMap['From'], cTo = colMap['To'], cGrp = colMap['Group_Number'];
    var cKey = colMap['Movement_Key'];
    var isArchive = (sheetName === 'Archive_Operations');
    for (var i = 2; i < values.length; i++) {
      var row = values[i];
      if (_reconClean_(row[cRec]).toUpperCase() !== 'HEADER') continue;
      var co = _reconClean_(row[cCo]).toLowerCase();
      if (companyKeys.indexOf(co) < 0) continue;
      var ref = _reconRef_(row[cOp]);
      if (!ref) continue;
      var d = (cDate !== undefined) ? parseDateSmart(row[cDate]) : null;
      out.push({
        ref: ref,
        opRaw: _reconClean_(row[cOp]),
        date: d ? formatDateToYMD(d) : '',
        from: cFrom !== undefined ? _reconClean_(row[cFrom]) : '',
        to: cTo !== undefined ? _reconClean_(row[cTo]) : '',
        amount: parseFloat(row[cAmt]) || 0,
        group: cGrp !== undefined ? _reconClean_(row[cGrp]) : '',
        key: cKey !== undefined ? _reconClean_(row[cKey]) : '',
        sheet: sheetName,
        source: isArchive ? 'archived' : 'active',
        used: false
      });
    }
  });
  return out;
}

function matchTransportStatement(companies, extracted, rangeStart, rangeEnd, token) {
  var g = _reconAuth_(token);
  if (!g.ok) return { status: 'error', message: g.message };
  return _matchTransportStatementImpl_(companies, extracted, rangeStart, rangeEnd);
}

function _matchTransportStatementImpl_(companies, extracted, rangeStart, rangeEnd) {
  try {
    if (!companies || !companies.length) return { status: 'error', message: 'اختر شركة نقل واحدة على الأقل' };
    if (!extracted || !extracted.rows || !extracted.rows.length) return { status: 'error', message: 'لا توجد أسطر مقروءة من الكشف' };

    function r2(x) { return Math.round(x * 100) / 100; }
    function mk(status, s, y, warn) {
      return {
        status: status, warn: warn || [],
        ref: (s && s.ref) || (y && (y.opRaw || y.ref)) || '',
        stLine: s ? s.line : null,
        stDate: s ? s.date : '', stFrom: s ? s.from : '', stTo: s ? s.to : '',
        stAmount: s ? s.amount : null, stParking: s ? (s.parking || 0) : 0, stNotes: s ? (s.notes || '') : '',
        sysRef: y ? y.opRaw : '', sysDate: y ? y.date : '', sysFrom: y ? y.from : '', sysTo: y ? y.to : '',
        sysAmount: y ? y.amount : null, sysSource: y ? y.source : '', sysCount: y ? (y.count || 1) : 0,
        sysGroup: y ? y.group : '',
        sysKey: (y && y.key) ? y.key : '',
        sysSheet: (y && y.sheet) ? y.sheet : '',
        diff: (s && y) ? r2(s.amount - y.amount) : null
      };
    }

    var keys = companies.map(function(c) { return _reconClean_(c).toLowerCase(); });
    var sysAll = _reconReadSystem_(keys);

    // ── أسطر الكشف (الرحلات فقط؛ الدفعات تُعزل)
    var payments = { count: 0, total: 0 };
    var st = [];
    extracted.rows.forEach(function(r) {
      var total = Number(r.total) || 0;
      if (r.type === 'payment') { payments.count++; payments.total += total; return; }
      var rt = _reconRoute_(r.from, r.to);
      st.push({ line: r.line, ref: _reconRef_(r.ref), date: r.date || '', from: r.from || '', to: r.to || '',
                rKey: rt.key, rKnown: rt.known, amount: total, parking: Number(r.parking) || 0,
                notes: r.notes || '', used: false });
    });
    payments.total = r2(payments.total);

    var sysByRef = {}, stByRef = {};
    sysAll.forEach(function(y) {
      var rt = _reconRoute_(y.from, y.to);
      y.rKey = rt.key; y.rKnown = rt.known;
      (sysByRef[y.ref] = sysByRef[y.ref] || []).push(y);
    });
    st.forEach(function(s) { if (s.ref) (stByRef[s.ref] = stByRef[s.ref] || []).push(s); });

    var dates = st.map(function(s) { return s.date; }).filter(function(d) { return !!d; }).sort();
    var rs = rangeStart || (dates.length ? dates[0] : '');
    var re = rangeEnd || (dates.length ? dates[dates.length - 1] : '');

    var items = [];

    // ── 1) المطابقة داخل كل رقم تشغيل
    Object.keys(stByRef).forEach(function(ref) {
      var sList = stByRef[ref], yList = sysByRef[ref] || [];
      var allDated = sList.every(function(s) { return !!s.date; });

      if (!allDated) {
        // كشف دورات بلا تواريخ: مجموع الكشف مقابل مجموع HEADER
        var stSum = 0, noteArr = [];
        sList.forEach(function(s) { stSum += s.amount; s.used = true; if (s.notes) noteArr.push(s.notes); });
        stSum = r2(stSum);
        var fakeS = { ref: ref, line: sList[0].line, date: '', from: '', to: '', amount: stSum, parking: 0, notes: noteArr.join(' | ') };
        if (!yList.length) {
          items.push(mk('only_statement', fakeS, null, ['رقم التشغيل غير موجود في النظام ضمن الشركة المختارة']));
          return;
        }
        var ySum = 0;
        yList.forEach(function(y) { ySum += y.amount; y.used = true; });
        ySum = r2(ySum);
        var first = yList.slice().sort(function(a, b) { return String(a.date).localeCompare(String(b.date)); })[0];
        var fakeY = { opRaw: first.opRaw, ref: ref, date: first.date, from: first.from, to: first.to,
                      amount: ySum, source: first.source, group: first.group, count: yList.length,
                      key: (yList.length === 1 ? first.key : ''), sheet: (yList.length === 1 ? first.sheet : '') };
        items.push(mk(Math.abs(stSum - ySum) < 0.005 ? 'matched' : 'amount_diff', fakeS, fakeY, []));
        return;
      }

      // أسطر بتواريخ: مطابقة حركة بحركة
      var pairs = [];
      sList.forEach(function(s) {
        yList.forEach(function(y) {
          var dEq = !!(s.date && y.date && s.date === y.date);
          var rEq = !!(s.rKnown && y.rKnown && s.rKey === y.rKey);
          var aEq = Math.abs(s.amount - y.amount) < 0.005;
          var score = (dEq ? 4 : 0) + (rEq ? 2 : 0) + (aEq ? 1 : 0);
          if (score >= 2) pairs.push({ s: s, y: y, score: score, dEq: dEq, rEq: rEq, aEq: aEq });
        });
      });
      pairs.sort(function(a, b) { return b.score - a.score; });
      pairs.forEach(function(p) {
        if (p.s.used || p.y.used) return;
        p.s.used = true; p.y.used = true;
        var warn = [];
        if (!p.dEq) warn.push('التاريخ يختلف: الكشف ' + (p.s.date || '—') + ' / النظام ' + (p.y.date || '—'));
        if (!p.rEq && p.s.rKnown && p.y.rKnown) warn.push('المسار يختلف بين الكشف والنظام');
        items.push(mk(p.aEq ? 'matched' : 'amount_diff', p.s, p.y, warn));
      });
    });

    // ── 2) محاولة أخيرة للأسطر الباقية (رقم ناقص أو خاطئ): تطابق تام بالتاريخ والمسار والمبلغ
    var leftoverSys = sysAll.filter(function(y) { return !y.used; });
    st.forEach(function(s) {
      if (s.used || !s.date || !s.rKnown) return;
      for (var j = 0; j < leftoverSys.length; j++) {
        var y = leftoverSys[j];
        if (y.used) continue;
        if (y.date === s.date && y.rKnown && y.rKey === s.rKey && Math.abs(y.amount - s.amount) < 0.005) {
          s.used = true; y.used = true;
          items.push(mk('matched', s, y, ['رقم التشغيل مختلف: الكشف «' + (s.ref || 'بدون رقم') + '» / النظام «' + y.opRaw + '»']));
          return;
        }
      }
    });

    // ── 3) الباقي
    st.forEach(function(s) {
      if (s.used) return;
      var w = [];
      if (!s.ref) w.push('السطر بلا رقم تشغيل في الكشف');
      else if (!sysByRef[s.ref]) w.push('رقم التشغيل غير موجود في النظام ضمن الشركة المختارة');
      else w.push('الرقم موجود في النظام لكن لا توجد حركة مطابقة (تاريخ/مسار)');
      items.push(mk('only_statement', s, null, w));
    });
    sysAll.forEach(function(y) {
      if (y.used) return;
      if (rs && y.date && y.date < rs) return;
      if (re && y.date && y.date > re) return;
      items.push(mk('only_ours', null, y, []));
    });

    // ── الملخص
    var summary = { statementRows: st.length, systemRows: sysAll.length, stTotal: 0, sysTotal: 0 };
    st.forEach(function(s) { summary.stTotal += s.amount; });
    items.forEach(function(it) { if (it.sysAmount !== null) summary.sysTotal += it.sysAmount; });
    summary.stTotal = r2(summary.stTotal);
    summary.sysTotal = r2(summary.sysTotal);

    var notes = [];
    if (!sysAll.length) {
      notes.push({ level: 'warn', text: '⚠️ لا يوجد أي سجل HEADER للشركة المختارة في Main_Operations أو Archive_Operations — تأكد من اختيار اسم الشركة الصحيح.' });
    }
    if (!dates.length && !rangeStart && !rangeEnd) {
      notes.push({ level: 'warn', text: 'ℹ️ الكشف بلا تواريخ، لذلك بند «عندنا فقط» غير مقيَّد بفترة. حدّد نطاقاً بالتواريخ أدناه ثم «إعادة المطابقة» إن ظهرت سجلات خارج فترة الكشف.' });
    }

    return {
      status: 'ok',
      company: companies.join('، '),
      range: { start: rs, end: re },
      summary: summary,
      payments: payments,
      items: items,
      notes: notes
    };
  } catch (e) {
    Logger.log('❌ [matchTransportStatement] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

// قوائم الفلاتر الاحتياطية: كل الشركات والوكلاء بلا قيد تاريخ
function getFilterLists() {
  return getDynamicFilterLists('', '');
}

// ============================================================
// ✏️ تعديل مبالغ النظام بعد مراجعة المطابقة (Amount_SAR فقط)
// ============================================================
var RECON_AUDIT_SHEET = 'Recon_Audit_Log';

function applyReconAmountUpdates(updates, meta) {
  var g = _reconGuard_(meta && meta.token);
  if (!g.ok) return { status: 'error', message: g.message };
  return _applyReconAmountUpdatesImpl_(updates, meta);
}

function _applyReconAmountUpdatesImpl_(updates, meta) {
  var _perm = _reconCanEdit_();
  if (!_perm.ok) return { status: 'error', message: _perm.message };
  var lock = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    return { status: 'error', message: 'النظام مشغول بعملية أخرى، حاول بعد لحظات' };
  }
  try {
    if (!updates || !updates.length) return { status: 'error', message: 'لا توجد تعديلات لتنفيذها' };
    if (updates.length > 200) return { status: 'error', message: 'الحد الأقصى 200 سطر في المرة الواحدة' };

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheets = {}, results = [], logRows = [];
    var userEmail = '';
    try { userEmail = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() || ''; } catch (e) {}
    var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
    meta = meta || {};

    updates.forEach(function(u) {
      var res = { key: String(u.key || ''), sheet: String(u.sheet || ''), ref: String(u.ref || ''), ok: false, reason: '' };
      try {
        var sn = String(u.sheet || '');
        if (sn !== 'Main_Operations' && sn !== 'Archive_Operations') throw new Error('ورقة غير مسموح بها');
        var key = _reconClean_(u.key);
        if (!key) throw new Error('لا يوجد Movement_Key لهذا السطر');
        var newAmt = Number(u.newAmount), expected = Number(u.expectedOld);
        if (!isFinite(newAmt) || newAmt < 0) throw new Error('المبلغ الجديد غير صالح');
        if (!isFinite(expected)) throw new Error('المبلغ السابق غير معروف');
        newAmt = Math.round(newAmt * 100) / 100;

        var c = sheets[sn];
        if (!c) {
          var sh = ss.getSheetByName(sn);
          if (!sh) throw new Error('الورقة غير موجودة');
          var vals = sh.getDataRange().getValues();
          if (vals.length < 3) throw new Error('الورقة فارغة');
          var map = _buildColMapSmart_(vals[0], vals[1], sn);
          if (map['Movement_Key'] === undefined || map['Amount_SAR'] === undefined || map['Record_Type'] === undefined) {
            throw new Error('أعمدة Movement_Key / Amount_SAR / Record_Type غير موجودة في ' + sn);
          }
          var idx = {};
          for (var i = 2; i < vals.length; i++) {
            var kk = _reconClean_(vals[i][map['Movement_Key']]);
            if (!kk) continue;
            (idx[kk] = idx[kk] || []).push(i);
          }
          c = sheets[sn] = { sh: sh, vals: vals, map: map, idx: idx };
        }

        var rows = c.idx[key] || [];
        if (!rows.length) throw new Error('السطر لم يعد موجوداً في الورقة');
        if (rows.length > 1) throw new Error('المفتاح مكرر في الورقة — عدّل هذا السطر يدوياً');
        var ri = rows[0];
        if (_reconClean_(c.vals[ri][c.map['Record_Type']]).toUpperCase() !== 'HEADER') throw new Error('السطر لم يعد من نوع HEADER');

        var cell = c.sh.getRange(ri + 1, c.map['Amount_SAR'] + 1);
        if (cell.getFormula()) throw new Error('خلية المبلغ تحتوي معادلة ولن أستبدلها');
        var current = parseFloat(cell.getValue());
        if (isNaN(current)) current = 0;
        if (Math.abs(current - expected) > 0.005) throw new Error('المبلغ تغيّر منذ المطابقة (الحالي ' + current + ') — أعد المطابقة');

        cell.setValue(newAmt);
        res.ok = true; res.oldAmount = current; res.newAmount = newAmt;
        logRows.push([stamp, userEmail, sn, key, res.ref, current, newAmt,
                      Math.round((newAmt - current) * 100) / 100, meta.company || '', meta.file || '']);
      } catch (e) {
        res.reason = e.message || String(e);
      }
      results.push(res);
    });
    SpreadsheetApp.flush();

    var auditOk = true;
    if (logRows.length) {
      try { _reconWriteAudit_(ss, logRows); }
      catch (e) { auditOk = false; Logger.log('⚠️ [audit] ' + e.message); }
    }
    return { status: 'ok', results: results, updated: logRows.length, failed: results.length - logRows.length, auditOk: auditOk };
  } catch (e) {
    Logger.log('❌ [applyReconAmountUpdates] ' + e.toString());
    return { status: 'error', message: e.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

function _reconWriteAudit_(ss, rows) {
  var heads = ['وقت التعديل', 'المستخدم', 'الورقة', 'Movement_Key', 'رقم التشغيل', 'المبلغ السابق', 'المبلغ الجديد', 'الفرق', 'الشركة', 'ملف الكشف', 'الحالة'];
  var sh = ss.getSheetByName(RECON_AUDIT_SHEET);
  if (!sh) {
    sh = ss.insertSheet(RECON_AUDIT_SHEET);
    sh.appendRow(heads);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, heads.length).setFontWeight('bold');
  } else if (!sh.getRange(1, 11).getValue()) {
    sh.getRange(1, 11).setValue('الحالة').setFontWeight('bold');
  }
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

function _reconWriteAuditOld_(ss, rows) {
  var sh = ss.getSheetByName(RECON_AUDIT_SHEET);
  if (!sh) {
    sh = ss.insertSheet(RECON_AUDIT_SHEET);
    sh.appendRow(['وقت التعديل', 'المستخدم', 'الورقة', 'Movement_Key', 'رقم التشغيل', 'المبلغ السابق', 'المبلغ الجديد', 'الفرق', 'الشركة', 'ملف الكشف']);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, 10).setFontWeight('bold');
  }
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

// ============================================================
// 🔐 صلاحية التعديل (اختيارية): اكتب في Script Properties المفتاح
// RECON_EDITORS وقيمته إيميلات المسموح لهم مفصولة بفاصلة. فارغ = بلا قيد.
// ============================================================
function _reconCanEdit_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty('RECON_EDITORS');
    if (!raw) return { ok: true };
    var list = raw.toLowerCase().split(/[,;\s]+/).filter(Boolean);
    var email = '';
    try { email = (Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) {}
    if (email && list.indexOf(email) >= 0) return { ok: true, email: email };
    return { ok: false, message: 'لا تملك صلاحية تعديل المبالغ (حسابك غير مدرج في RECON_EDITORS)' };
  } catch (e) {
    return { ok: true };
  }
}

// ============================================================
// 🕘 سجل التعديلات + استرجاع القيم الأصلية
// ============================================================
function getReconAuditEntries(limit, token) {
  var g = _reconGuard_(token);
  if (!g.ok) return { status: 'error', message: g.message };
  return _getReconAuditEntriesImpl_(limit);
}

function _getReconAuditEntriesImpl_(limit) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(RECON_AUDIT_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status: 'ok', entries: [] };
    limit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    var last = sh.getLastRow();
    var first = Math.max(2, last - limit + 1);
    var vals = sh.getRange(first, 1, last - first + 1, 11).getValues();
    var tz = Session.getScriptTimeZone();
    var out = [];
    for (var i = vals.length - 1; i >= 0; i--) {
      var r = vals[i];
      var when = (r[0] instanceof Date) ? Utilities.formatDate(r[0], tz, 'yyyy-MM-dd HH:mm:ss') : String(r[0] || '');
      out.push({
        row: first + i, when: when, user: String(r[1] || ''), sheet: String(r[2] || ''),
        key: String(r[3] || ''), ref: String(r[4] || ''),
        oldAmount: Number(r[5]) || 0, newAmount: Number(r[6]) || 0, delta: Number(r[7]) || 0,
        company: String(r[8] || ''), file: String(r[9] || ''), status: String(r[10] || 'معدّل')
      });
    }
    return { status: 'ok', entries: out };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

function _reconLoadSheet_(ss, cache, sn) {
  var c = cache[sn];
  if (c) return c;
  var sh = ss.getSheetByName(sn);
  if (!sh) throw new Error('الورقة ' + sn + ' غير موجودة');
  var vals = sh.getDataRange().getValues();
  if (vals.length < 3) throw new Error('الورقة ' + sn + ' فارغة');
  var map = _buildColMapSmart_(vals[0], vals[1], sn);
  if (map['Movement_Key'] === undefined || map['Amount_SAR'] === undefined || map['Record_Type'] === undefined) {
    throw new Error('أعمدة Movement_Key / Amount_SAR / Record_Type ناقصة في ' + sn);
  }
  var idx = {};
  for (var i = 2; i < vals.length; i++) {
    var kk = _reconClean_(vals[i][map['Movement_Key']]);
    if (kk) (idx[kk] = idx[kk] || []).push(i);
  }
  c = cache[sn] = { sh: sh, vals: vals, map: map, idx: idx };
  return c;
}

function revertReconAmounts(items, token) {
  var g = _reconGuard_(token);
  if (!g.ok) return { status: 'error', message: g.message };
  return _revertReconAmountsImpl_(items);
}

function _revertReconAmountsImpl_(items) {
  var perm = _reconCanEdit_();
  if (!perm.ok) return { status: 'error', message: perm.message };
  var lock = (LockService.getDocumentLock() || LockService.getScriptLock());
  if (!lock.tryLock(20000)) return { status: 'error', message: 'النظام مشغول بعملية أخرى، حاول بعد لحظات' };
  try {
    if (!items || !items.length) return { status: 'error', message: 'لم يتم تحديد أي تعديل' };
    if (items.length > 100) return { status: 'error', message: 'الحد الأقصى 100 تعديل في المرة الواحدة' };

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var audit = ss.getSheetByName(RECON_AUDIT_SHEET);
    if (!audit || audit.getLastRow() < 2) return { status: 'error', message: 'سجل التدقيق غير موجود' };
    if (!audit.getRange(1, 11).getValue()) audit.getRange(1, 11).setValue('الحالة').setFontWeight('bold');

    var userEmail = '';
    try { userEmail = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() || ''; } catch (e) {}
    var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
    var cache = {}, results = [], logRows = [];

    items.forEach(function(it) {
      var res = { row: Number(it.row), ok: false, reason: '' };
      try {
        var rn = Number(it.row);
        if (!(rn >= 2 && rn <= audit.getLastRow())) throw new Error('سطر السجل غير صالح — حدّث القائمة');
        var r = audit.getRange(rn, 1, 1, 11).getValues()[0];
        var st = String(r[10] || 'معدّل');
        if (st === 'مسترجَع') throw new Error('تم استرجاع هذا التعديل سابقاً');
        if (st !== 'معدّل') throw new Error('هذا السطر ليس تعديلاً قابلاً للاسترجاع');

        var sn = String(r[2] || ''), key = _reconClean_(r[3]), ref = String(r[4] || '');
        var oldA = Number(r[5]), newA = Number(r[6]);
        if (_reconClean_(it.key) !== key || Math.abs(Number(it.newAmount) - newA) > 0.005) {
          throw new Error('سجل التدقيق تغيّر منذ فتح القائمة — حدّثها وأعد المحاولة');
        }
        if (sn !== 'Main_Operations' && sn !== 'Archive_Operations') throw new Error('ورقة غير مسموح بها');
        if (!key || !isFinite(oldA) || !isFinite(newA)) throw new Error('بيانات السجل غير صالحة');

        // نبحث في الورقة المسجّلة ثم في الأخرى (قد يكون السجل أُرشف بعد التعديل)
        var c = null, ri = -1;
        [sn, (sn === 'Main_Operations' ? 'Archive_Operations' : 'Main_Operations')].forEach(function(name) {
          if (c) return;
          var cc;
          try { cc = _reconLoadSheet_(ss, cache, name); } catch (e3) { return; }
          var rr = cc.idx[key] || [];
          if (rr.length > 1) throw new Error('المفتاح مكرر في ' + name + ' — عدّل هذا السطر يدوياً');
          if (rr.length === 1) { c = cc; ri = rr[0]; }
        });
        if (!c) throw new Error('السطر لم يعد موجوداً في Main_Operations ولا Archive_Operations');
        if (_reconClean_(c.vals[ri][c.map['Record_Type']]).toUpperCase() !== 'HEADER') throw new Error('السطر لم يعد من نوع HEADER');

        var cell = c.sh.getRange(ri + 1, c.map['Amount_SAR'] + 1);
        if (cell.getFormula()) throw new Error('خلية المبلغ تحتوي معادلة ولن أستبدلها');
        var current = parseFloat(cell.getValue());
        if (isNaN(current)) current = 0;
        if (Math.abs(current - newA) > 0.005) {
          throw new Error('المبلغ الحالي (' + current + ') يختلف عن المبلغ المسجَّل بعد التعديل (' + newA + ') — تغيّر بعده، عدّله يدوياً');
        }

        cell.setValue(oldA);
        audit.getRange(rn, 11).setValue('مسترجَع');
        res.ok = true;
        logRows.push([stamp, userEmail, c.sh.getName(), key, ref, current, oldA,
                      Math.round((oldA - current) * 100) / 100, String(r[8] || ''),
                      'استرجاع للتعديل في سطر السجل ' + rn, 'استرجاع']);
      } catch (e) {
        res.reason = e.message || String(e);
      }
      results.push(res);
    });
    SpreadsheetApp.flush();

    var auditOk = true;
    if (logRows.length) {
      try { _reconWriteAudit_(ss, logRows); } catch (e) { auditOk = false; }
    }
    return { status: 'ok', results: results, restored: logRows.length, failed: results.length - logRows.length, auditOk: auditOk };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

// رابط التقرير المالي (يُستدعى من الواجهة الرئيسية)
function getFinanceReportUrl() {
  return ScriptApp.getService().getUrl() + '?page=finance_report';
}

// 🧹 امسح كل الـ Cache (مفيد عند التحديث اليدوي)
// ============================================================
// 🔐 التحقق من التوكن + إنشاء PDF نصي من الخادم
// ============================================================
function _reconAuth_(token) {
  try {
    var tk = String(token || '');
    if (tk === 'menu_session' || tk === 'guest_bypass' || tk.length < 20) {
      return { ok: false, message: 'جلسة غير صالحة — أعد فتح الصفحة من القائمة أو سجّل الدخول' };
    }
    var r = Auth_verifyToken(tk);
    if (r && r.status === 'ok') return { ok: true, role: r.role };
  } catch (e) {}
  return { ok: false, message: 'انتهت الجلسة أو لم تسجّل الدخول — افتح التقرير من الواجهة الرئيسية بعد تسجيل الدخول' };
}

function _reconGuard_(token) {
  var a = _reconAuth_(token);
  if (!a.ok) return a;
  try {
    var raw = PropertiesService.getScriptProperties().getProperty('RECON_EDITORS');
    if (raw) {
      var list = raw.toLowerCase().split(/[,;\s]+/).filter(Boolean);
      var email = '';
      try { email = (Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e2) {}
      if (!email || list.indexOf(email) < 0) {
        return { ok: false, message: 'لا تملك صلاحية تعديل المبالغ (حسابك غير مدرج في RECON_EDITORS)' };
      }
    }
  } catch (e3) {}
  return { ok: true };
}

function reconBuildPdf(html, fileName, token) {
  try {
    var a = _reconAuth_(token);
    if (!a.ok) return { status: 'error', message: a.message };
    html = String(html || '');
    try { html = html.replace('{{LOGO}}', _reconLogoTag_()); } catch (eL) { html = html.replace('{{LOGO}}', ''); }
    if (html.length < 50) return { status: 'error', message: 'محتوى التقرير فارغ' };
    if (html.length > 4000000) return { status: 'error', message: 'التقرير كبير جداً' };
    var name = String(fileName || 'report.pdf').replace(/[^A-Za-z0-9_.\-]/g, '_');
    var blob = Utilities.newBlob(html, 'text/html', 'report.html');
    var pdf = blob.getAs('application/pdf');
    return { status: 'ok', name: name, base64: Utilities.base64Encode(pdf.getBytes()) };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

// ============================================================
// 🔑 جلسة الشيت: توكن قصير لمحرري الشيت فقط (للصفحات المفتوحة من القائمة)
// ============================================================
function Auth_issueSheetSession_() {
  var email = '';
  try { email = (Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) {}
  if (!email) throw new Error('تعذّر تحديد هويتك — افتح الصفحة من قائمة الشيت بحساب محرّر');

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ok = false;
  try {
    var owner = ss.getOwner();
    if (owner && String(owner.getEmail()).toLowerCase() === email) ok = true;
    if (!ok) ss.getEditors().forEach(function(u) { if (String(u.getEmail()).toLowerCase() === email) ok = true; });
    if (!ok) { var eff = (Session.getEffectiveUser().getEmail() || '').toLowerCase(); if (eff && eff === email) ok = true; }
  } catch (e2) {}
  if (!ok) throw new Error('حسابك (' + email + ') ليس محرراً لهذا الشيت');

  var role = 'admin';
  try {
    var u = Auth_findUserByEmail(email);
    if (u) {
      if (u.status === 'blocked') throw new Error('حسابك محظور');
      if (u.role) role = u.role;
    }
  } catch (e3) { if (String(e3.message).indexOf('محظور') >= 0) throw e3; }

  var token = Utilities.getUuid();
  CacheService.getScriptCache().put(token, JSON.stringify({ email: email, role: role }), AUTH_TOKEN_TTL);
  try { _auditLog_(email, 'sheet_session', 'issued', ''); } catch (e4) {}
  return token;
}

// ============================================================
// 🚪 بوابة الصفحات المنشورة: تعيد صفحة الدخول إن لم يوجد توكن صالح، وإلا null
// ============================================================
var REQUIRE_TOKEN_ON_PAGES = false;   // اجعلها false مؤقتاً إن انكسر رابط قديم لا يحمل auth

// سياسة التوكن لكل صفحة: false = تُفتح بلا توكن، وغير المذكورة تتطلب توكناً
var PAGE_TOKEN_POLICY = { print_standalone: false };

function _pageAuthOrLogin_(auth, webAppUrl, pageName) {
  if (pageName && PAGE_TOKEN_POLICY[pageName] === false) return null;
  if (!REQUIRE_TOKEN_ON_PAGES) return null;
  var r = null;
  try { r = Auth_verifyToken(String(auth || '')); } catch (e) {}
  if (r && r.status === 'ok') return null;
  if (!auth) {
    return HtmlService.createHtmlOutput(
      '<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;text-align:center;margin-top:18vh;color:#1e293b;">' +
      '<h2>🔒 هذه الصفحة تُفتح من الواجهة الرئيسية</h2><p>الرابط لا يحمل رمز الجلسة.</p>' +
      '<p><a href="' + webAppUrl + '" target="_top" style="display:inline-block;background:#0ea5e9;color:#fff;padding:10px 22px;border-radius:10px;text-decoration:none;font-weight:bold;">الذهاب للواجهة الرئيسية</a></p></div>')
      .setTitle('SkyTouch')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  var t = HtmlService.createTemplateFromFile('login');
  t.webAppUrl = webAppUrl;
  return t.evaluate()
    .setTitle('SkyTouch By AboJamil')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// ============================================================
// 🖼️ شعار التقرير داخل PDF (يُجلب مرة ويُخزَّن مؤقتاً)
// ============================================================
function _reconLogoTag_() {
  var fallback = '<div style="font-family:Arial,sans-serif;font-size:16px;font-weight:bold;color:#005f73;">SKY TOUCH</div>';
  try {
    var cache = CacheService.getScriptCache();
    var hit = cache.get('recon_logo_v1');
    if (hit) return hit;
    var r = UrlFetchApp.fetch('https://drive.google.com/thumbnail?id=1-IHBaKNfQLEeCBss6nmnK0Rtqp4HS4-M&sz=w300', { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return fallback;
    var blob = r.getBlob();
    var tag = '<img src="data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()) + '" height="48" style="height:48px;">';
    if (tag.length < 90000) cache.put('recon_logo_v1', tag, 21600);
    return tag;
  } catch (e) {
    return fallback;
  }
}

// صفحة الطباعة كنص جاهز (تُكتب محلياً داخل نافذة الطباعة)
function getPrintStandaloneHtml(p) {
  try {
    p = p || {};
    var t = HtmlService.createTemplateFromFile('print_standalone');
    t.webAppUrl = ScriptApp.getService().getUrl();
    t.cardType = String(p.type || '');
    t.cardDate = String(p.date || '');
    t.cardTransport = String(p.transport || '');
    t.cardUmrah = String(p.umrah || '');
    t.cardLang = String(p.lang || 'AR');
    t.cardSelector = String(p.selector || '');
    t.cardTitle = String(p.title || '🖨️ طباعة البطاقة — SkyTouch');
    var out = t.evaluate();
    return { status: 'ok', html: out.getContent(), title: t.cardTitle };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

// تهريب آمن لحقن القيم داخل سكربت الصفحات
function _skJson(v) {
  return JSON.stringify(v === null || v === undefined ? '' : v)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function clearFinanceCache() {
  _FINANCIAL_DATA_CACHE = {};
  _AGENT_PRICING_MAP_CACHE = null;
  Logger.log('🧹 تم تفريغ الـ Cache');
}
// ✅ دالة مساعدة للاختبار — ضعها في أي مكان
function testArchiveIntegration() {
  Logger.log('🧪 اختبار دمج الأرشيف...');
  var r1 = getFinancialData('2026-07-01', '2026-10-31', '', '', '', 'all');
  var r2 = getFinancialData('2026-07-01', '2026-10-31', '', '', '', 'active');
  var r3 = getFinancialData('2026-07-01', '2026-10-31', '', '', '', 'archived');
  Logger.log('📊 all=' + r1.length + ' | active=' + r2.length + ' | archived=' + r3.length);
  Logger.log('✅ إذا كان all = active + archived → نجح الدمج');
}

console.log('✅ تم تحميل Finance.gs (الإصدار 10.1 - مع دمج الأرشيف)');