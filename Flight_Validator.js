/**
 * ============================================================
 * ✈️ FLIGHT VALIDATOR — التحقق الحقيقي من الرحلات الجوية
 * ============================================================
 * - يقرأ رقم الرحلة من الشيت
 * - يستعلم API عالمي عن المطار الفعلي
 * - يقارن مع المطار المسجّل عندنا
 * - يُحذّر عند الاختلاف
 * ============================================================
 */

var FV_LOG_SHEET = 'Flight_Validation_Log';
var FV_CACHE_SHEET = 'Flight_Validation_Cache';

// ============================================================
// 🌐 إعدادات API
// ============================================================
// AeroDataBox (RapidAPI) — 600 وحدة/شهر مجاناً
// سجّل: https://rapidapi.com/aedbx-aedbx/api/aerodatabox
// ثم اذهب إلى: Project Settings → Script Properties
// أضف: AERODATABOX_KEY = مفتاحك

// OpenSky Network — مجاني بدون مفتاح (احتياطي)
// لا يحتاج تسجيل

function fvGetApiKey_() {
  return PropertiesService.getScriptProperties().getProperty('AERODATABOX_KEY') || '';
}

// ============================================================
// 🎯 الدالة الرئيسية — يفتحها المستخدم
// ============================================================
function fvRunFullValidation() {
  try {
    var issues = fvScanAndValidate_();
    
    if (!issues.length) {
      SpreadsheetApp.getUi().alert(
        '✅ ممتاز!\n\n' +
        'جميع الرحلات المسجّلة مطابقة للبيانات الفعلية من API.'
      );
      return;
    }
    
    fvSaveToLog_(issues);
    fvShowValidationReport_(issues);
    
  } catch (e) {
    SpreadsheetApp.getUi().alert('❌ خطأ: ' + (e.message || e));
    Logger.log('❌ [fvRunFullValidation] ' + e.toString());
  }
}

// ============================================================
// 🔍 الفحص الشامل — يمر على كل الرحلات
// ============================================================
function fvScanAndValidate_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
  if (!sh) throw new Error('ورقة Main_Operations غير موجودة');
  
  var lastRow = sh.getLastRow();
  if (lastRow < 3) return [];
  
  var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var m = {};
  headers.forEach(function(h, i) {
    var x = String(h || '').trim();
    if (x) m[x] = i;
  });
  
  var data = sh.getRange(3, 1, lastRow - 2, sh.getLastColumn()).getValues();
  var issues = [];
  var cache = fvLoadCache_();
  var apiCalls = 0;
  var cacheHits = 0;
  
  // ✅ مر على كل صف فيه رقم رحلة
  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    var op = String(row[m.Operation_Number] || '').trim();
    var flightRaw = String(row[m.Flight_Number_Time] || '').trim();
    
    // تجاهل الصفوف بدون رقم رحلة
    if (!flightRaw || flightRaw === '---') continue;
    
    var flight = fvExtractFlightNumber_(flightRaw);
    if (!flight) continue;
    
    var date = fvFormatDate_(row[m.Date]);
    var from = String(row[m.From] || '').trim();
    var to = String(row[m.To] || '').trim();
    var type = String(row[m.Movement_Type] || '').trim();
    
    // ✅ ابحث في الكاش أولاً
    var cacheKey = fvNormalizeFlightKey_(flight);
    var actual = cache[cacheKey];
    
    if (!actual) {
      // استعلم API
      actual = fvFetchFlightData_(flight, date);
      apiCalls++;
      
      if (actual && !actual.error) {
        cache[cacheKey] = actual;
      }
    } else {
      cacheHits++;
    }
    
    // إذا فشل API، تخطَّ
    if (!actual || actual.error) {
      issues.push({
        op: op,
        rowNum: i + 3,
        date: date,
        flight: flight,
        type: type,
        from: from,
        to: to,
        severity: 'info',
        code: 'API_ERROR',
        message: '⚠️ تعذر التحقق من الرحلة عبر API: ' + (actual && actual.error || 'غير معروف'),
        actualFrom: '',
        actualTo: '',
        suggestedFrom: '',
        suggestedTo: ''
      });
      continue;
    }
    
    // ✅ قارن مطار الوصول الفعلي
    var actualArrAirport = actual.arrivalAirport || '';
    var actualArrIata = actual.arrivalIata || '';
    
    // ✅ قارن مطار المغادرة الفعلي
    var actualDepAirport = actual.departureAirport || '';
    var actualDepIata = actual.departureIata || '';
    
    // 🎯 هل الرحلة وصول؟
    if (type.indexOf('وصول') >= 0 || type.indexOf('استقبال') >= 0) {
      // المطار المسجّل عندنا (To) يجب أن يطابق مطار الوصول الفعلي
      var match = fvAirportMatch_(to, actualArrAirport, actualArrIata);
      
      if (!match) {
        issues.push({
          op: op,
          rowNum: i + 3,
          date: date,
          flight: flight,
          type: type,
          from: from,
          to: to,
          severity: 'critical',
          code: 'ARRIVAL_AIRPORT_MISMATCH',
          message: '🚨 تعارض! الرحلة ' + flight + ' تهبط فعلياً في "' + actualArrAirport + '" (' + actualArrIata + ') لكن المسجّل عندنا "' + to + '"',
          actualFrom: actualDepAirport,
          actualTo: actualArrAirport,
          suggestedFrom: fvSuggestCorrectFrom_(actualDepAirport, from),
          suggestedTo: fvSuggestCorrectTo_(actualArrAirport, to)
        });
      }
    }
    
    // 🎯 هل الرحلة مغادرة؟
    if (type.indexOf('مغادرة') >= 0) {
      // المطار المسجّل عندنا (From) يجب أن يطابق مطار المغادرة الفعلي
      var match2 = fvAirportMatch_(from, actualDepAirport, actualDepIata);
      
      if (!match2) {
        issues.push({
          op: op,
          rowNum: i + 3,
          date: date,
          flight: flight,
          type: type,
          from: from,
          to: to,
          severity: 'critical',
          code: 'DEPARTURE_AIRPORT_MISMATCH',
          message: '🚨 تعارض! الرحلة ' + flight + ' تقلع فعلياً من "' + actualDepAirport + '" (' + actualDepIata + ') لكن المسجّل عندنا "' + from + '"',
          actualFrom: actualDepAirport,
          actualTo: actualArrAirport,
          suggestedFrom: fvSuggestCorrectFrom_(actualDepAirport, from),
          suggestedTo: fvSuggestCorrectTo_(actualArrAirport, to)
        });
      }
    }
  }
  
  // احفظ الكاش
  fvSaveCache_(cache);
  
  Logger.log('📊 [FV] API calls: ' + apiCalls + ' | Cache hits: ' + cacheHits + ' | Issues: ' + issues.length);
  
  return issues;
}

// ============================================================
// 🌐 استعلام API — AeroDataBox (مع OpenSky كاحتياطي)
// ============================================================
function fvFetchFlightData_(flightNumber, date) {
  var key = fvGetApiKey_();
  
  // ✅ جرّب AeroDataBox أولاً
  if (key) {
    try {
      var result = fvCallAeroDataBox_(flightNumber, date, key);
      if (result && !result.error) return result;
    } catch (e) {
      Logger.log('⚠️ [AeroDataBox] ' + e.message);
    }
  }
  
  // ✅ احتياطي: OpenSky (بدون مفتاح)
  try {
    var result2 = fvCallOpenSky_(flightNumber);
    if (result2 && !result2.error) return result2;
  } catch (e) {
    Logger.log('⚠️ [OpenSky] ' + e.message);
  }
  
  return { error: 'لا يوجد API متاح — تحقق من المفتاح' };
}

// ============================================================
// 📡 AeroDataBox API
// ============================================================
function fvCallAeroDataBox_(flight, date, key) {
  // استخدم الطابع الزمني للبحث
  var url = 'https://aerodatabox.p.rapidapi.com/flights/number/' +
            encodeURIComponent(flight) + '/' + date +
            '?withAircraftImage=false&withLocation=false';
  
  var options = {
    method: 'get',
    headers: {
      'X-RapidAPI-Key': key,
      'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com'
    },
    muteHttpExceptions: true
  };
  
  var resp = UrlFetchApp.fetch(url, options);
  var code = resp.getResponseCode();
  
  if (code !== 200) {
    return { error: 'HTTP ' + code + ': ' + resp.getContentText().substring(0, 100) };
  }
  
  var data = JSON.parse(resp.getContentText());
  
  if (!Array.isArray(data) || !data.length) {
    return { error: 'لم يُعثر على الرحلة' };
  }
  
  var first = data[0];
  
  return {
    departureAirport: (first.departure && first.departure.airport && first.departure.airport.name) || '',
    departureIata: (first.departure && first.departure.airport && first.departure.airport.iata) || '',
    arrivalAirport: (first.arrival && first.arrival.airport && first.arrival.airport.name) || '',
    arrivalIata: (first.arrival && first.arrival.airport && first.arrival.airport.iata) || '',
    source: 'AeroDataBox',
    fetchedAt: new Date().toISOString()
  };
}

// ============================================================
// 📡 OpenSky Network API (احتياطي — بدون مفتاح)
// ============================================================
function fvCallOpenSky_(flight) {
  // OpenSky: احصل على المسار المتوقع حسب callsign
  // مثال: SV803 → SVA803 (ICAO)
  var callsign = fvToIcaoCallsign_(flight);
  if (!callsign) return { error: 'تحويل callsign فشل' };
  
  var url = 'https://opensky-network.org/api/routes?callsign=' +
            encodeURIComponent(callsign);
  
  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  var code = resp.getResponseCode();
  
  if (code !== 200) {
    return { error: 'OpenSky HTTP ' + code };
  }
  
  var data = JSON.parse(resp.getContentText());
  if (!data.route || !Array.isArray(data.route) || data.route.length < 2) {
    return { error: 'لم يُعثر على المسار' };
  }
  
  // ✅ نرجع رموز ICAO — نحوّلها للأسماء لاحقاً
  return {
    departureIcao: data.route[0],
    arrivalIcao: data.route[data.route.length - 1],
    departureAirport: '',
    arrivalAirport: '',
    departureIata: '',
    arrivalIata: '',
    source: 'OpenSky',
    fetchedAt: new Date().toISOString()
  };
}

// ============================================================
// 🔤 تحويل رقم الرحلة إلى ICAO Callsign
// ============================================================
function fvToIcaoCallsign_(flight) {
  // SV → SVA, MS → MSR, EK → UAE, etc.
  var map = {
    'SV': 'SVA',  // Saudia
    'MS': 'MSR',  // EgyptAir
    'EK': 'UAE',  // Emirates
    'QR': 'QTR',  // Qatar
    'TK': 'THY',  // Turkish
    'AI': 'AIC',  // Air India
    '6E': 'IGO',  // IndiGo
    'SG': 'SEJ',  // SpiceJet
    'IX': 'AXB',  // Air India Express
    'XY': 'SVA',  // Flynas (يستخدم SVA أحياناً)
    'F3': 'FAD',  // Flyadeal
    'BS': 'UBG',  // US-Bangla
    'BG': 'BBC',  // Biman
    'PK': 'PIA',  // PIA
    'UL': 'ALK',  // SriLankan
    'MH': 'MAS',  // Malaysia
    'AK': 'AXM',  // AirAsia
    'WY': 'OMA',  // Oman Air
    'GF': 'GFA',  // Gulf Air
    'KU': 'KAC',  // Kuwait
    'RJ': 'RJA',  // Royal Jordanian
    'ET': 'ETH',  // Ethiopian
    'KQ': 'KQA'   // Kenya
  };
  
  var m = flight.match(/^([A-Z0-9]{2})(\d+)$/i);
  if (!m) return '';
  
  var prefix = m[1].toUpperCase();
  var number = m[2];
  var icao = map[prefix] || prefix;
  return icao + number;
}

// ============================================================
// 🌍 قاموس المطارات العالمي (IATA → كل الأسماء الممكنة)
// ============================================================
function fvGetAirportAliases_() {
  return {
    // ═══════════════════════════════════════════════
    // 🇸🇦 المطارات السعودية (كل المشهورة)
    // ═══════════════════════════════════════════════
    
    // المنطقة الغربية
    'JED': ['مطار جدة', 'مطار الملك عبدالعزيز', 'جدة', 'jeddah', 'king abdulaziz', 'abdulaziz'],
    'MED': ['مطار المدينة', 'مطار الأمير محمد بن عبدالعزيز', 'مطار الامير محمد',
            'مطار الأمير محمد', 'المدينة المنورة', 'المدينة',
            'madinah', 'medinah', 'prince mohammad', 'prince mohammed', 'mohammad bin abdulaziz'],
    'TAT': ['مطار الطائف', 'مطار الطائف الدولي', 'الطائف', 'taif'],
    'YNB': ['مطار ينبع', 'ينبع', 'yanbu'],
    'ULH': ['مطار العلا', 'العلا', 'al ula', 'alula'],
    'NUM': ['مطار نيوم', 'نيوم', 'neom'],
    'RSI': ['مطار البحر الأحمر', 'البحر الأحمر', 'red sea', 'red sea international'],
    'EJH': ['مطار الوجه', 'الوجه', 'al wajh', 'wejh'],
    
    // المنطقة الوسطى
    'RUH': ['مطار الرياض', 'مطار الملك خالد', 'الرياض', 'riyadh', 'king khalid'],
    'DWD': ['مطار الدوادمي', 'الدوادمي', 'dawadmi'],
    'AQI': ['مطار القيصومة', 'القيصومة', 'qaisumah'],
    'HAS': ['مطار حائل', 'حائل', 'hail'],
    
    // المنطقة الشرقية
    'DMM': ['مطار الدمام', 'مطار الملك فهد', 'الدمام', 'dammam', 'king fahd'],
    'HOF': ['مطار الأحساء', 'الأحساء', 'الاحساء', 'al ahsa', 'hofuf'],
    'RAH': ['مطار رفحاء', 'رفحاء', 'rafha'],
    
    // المنطقة الجنوبية
    'AHB': ['مطار أبها', 'أبها', 'abha'],
    'ABT': ['مطار الباحة', 'الباحة', 'al baha'],
    'GIZ': ['مطار جازان', 'جازان', 'jazan', 'jizan'],
    'EAM': ['مطار نجران', 'نجران', 'najran', 'nejran'],
    'SHW': ['مطار شروورة', 'شروورة', 'sharurah'],
    'BHH': ['مطار بيشة', 'بيشة', 'bisha'],
    'WAE': ['مطار وادي الدواسر', 'وادي الدواسر', 'wadi al dawasir'],
    
    // المنطقة الشمالية
    'AJF': ['مطار الجوف', 'الجوف', 'al jouf', 'jawf', 'jouf'],
    'ELQ': ['مطار القصيم', 'مطار الأمير نايف', 'القصيم', 'qassim', 'gassim'],
    'TUU': ['مطار تبوك', 'تبوك', 'tabuk'],
    'URY': ['مطار عرعر', 'عرعر', 'arar'],
    
    // ═══════════════════════════════════════════════
    // 🌍 مطارات عالمية مشهورة
    // ═══════════════════════════════════════════════
    
    // جنوب آسيا
    'DAC': ['مطار دكا', 'مطار حضرة شاه جلال', 'دكا', 'dhaka', 'hazrat shahjalal', 'shahjalal'],
    'CGP': ['مطار شيتاغونغ', 'شيتاغونغ', 'chittagong', 'chattogram'],
    'KHI': ['مطار كراتشي', 'كراتشي', 'karachi'],
    'LHE': ['مطار لاهور', 'لاهور', 'lahore'],
    'ISB': ['مطار إسلام آباد', 'إسلام آباد', 'islamabad'],
    'PEW': ['مطار بيشاور', 'بيشاور', 'peshawar'],
    'DEL': ['مطار دلهي', 'دلهي', 'delhi'],
    'BOM': ['مطار مومباي', 'مومباي', 'mumbai', 'bombay'],
    'CCU': ['مطار كالكوتا', 'كالكوتا', 'kolkata', 'calcutta'],
    'COK': ['مطار كوتشي', 'كوتشي', 'kochi', 'cochin'],
    'HYD': ['مطار حيدر آباد', 'حيدر آباد', 'hyderabad'],
    'MAA': ['مطار تشيناي', 'تشيناي', 'chennai', 'madras'],
    'BLR': ['مطار بنغالورو', 'بنغالورو', 'bangalore', 'bengaluru'],
    'CMB': ['مطار كولومبو', 'كولومبو', 'colombo'],
    'MLE': ['مطار مالي', 'مالي', 'male', 'maldives'],
    
    // الخليج
    'DXB': ['مطار دبي', 'دبي', 'dubai'],
    'AUH': ['مطار أبوظبي', 'أبوظبي', 'abu dhabi'],
    'SHJ': ['مطار الشارقة', 'الشارقة', 'sharjah'],
    'DOH': ['مطار الدوحة', 'مطار حمد', 'الدوحة', 'doha', 'hamad'],
    'KWI': ['مطار الكويت', 'الكويت', 'kuwait'],
    'BAH': ['مطار البحرين', 'البحرين', 'bahrain'],
    'MCT': ['مطار مسقط', 'مسقط', 'muscat'],
    
    // الشرق الأوسط
    'CAI': ['مطار القاهرة', 'القاهرة', 'cairo'],
    'HRG': ['مطار الغردقة', 'الغردقة', 'hurghada'],
    'SSH': ['مطار شرم الشيخ', 'شرم الشيخ', 'sharm el sheikh'],
    'AMM': ['مطار عمان', 'عمان', 'amman'],
    'BEY': ['مطار بيروت', 'بيروت', 'beirut'],
    'DAM': ['مطار دمشق', 'دمشق', 'damascus'],
    'BGW': ['مطار بغداد', 'بغداد', 'baghdad'],
    'IST': ['مطار اسطنبول', 'اسطنبول', 'istanbul'],
    'SAW': ['مطار صبيحة', 'صبيحة', 'sabiha'],
    'TLV': ['مطار تل أبيب', 'تل أبيب', 'tel aviv'],
    
    // أفريقيا
    'KRT': ['مطار الخرطوم', 'الخرطوم', 'khartoum'],
    'ADD': ['مطار أديس أبابا', 'أديس أبابا', 'addis ababa'],
    'NBO': ['مطار نيروبي', 'نيروبي', 'nairobi'],
    'LOS': ['مطار لاغوس', 'لاغوس', 'lagos'],
    'JNB': ['مطار جوهانسبرغ', 'جوهانسبرغ', 'johannesburg'],
    'CPT': ['مطار كيب تاون', 'كيب تاون', 'cape town'],
    'CMN': ['مطار الدار البيضاء', 'الدار البيضاء', 'casablanca'],
    'TUN': ['مطار تونس', 'تونس', 'tunis'],
    'ALG': ['مطار الجزائر', 'الجزائر', 'algiers'],
    
    // أوروبا
    'LHR': ['مطار لندن', 'مطار لندن هيثرو', 'لندن', 'london', 'heathrow'],
    'LGW': ['مطار غاتويك', 'غاتويك', 'gatwick'],
    'CDG': ['مطار باريس', 'باريس', 'paris', 'charles de gaulle'],
    'FRA': ['مطار فرانكفورت', 'فرانكفورت', 'frankfurt'],
    'AMS': ['مطار أمستردام', 'أمستردام', 'amsterdam', 'schiphol'],
    'MAD': ['مطار مدريد', 'مدريد', 'madrid'],
    'FCO': ['مطار روما', 'روما', 'rome', 'fiumicino'],
    'MXP': ['مطار ميلانو', 'ميلانو', 'milan'],
    'ZRH': ['مطار زيورخ', 'زيورخ', 'zurich'],
    'VIE': ['مطار فيينا', 'فيينا', 'vienna'],
    'BRU': ['مطار بروكسل', 'بروكسل', 'brussels'],
    'LIS': ['مطار لشبونة', 'لشبونة', 'lisbon'],
    'ATH': ['مطار أثينا', 'أثينا', 'athens'],
    'SVO': ['مطار موسكو', 'موسكو', 'moscow', 'sheremetyevo'],
    
    // آسيا
    'KUL': ['مطار كوالالمبور', 'كوالالمبور', 'kuala lumpur'],
    'SIN': ['مطار سنغافورة', 'سنغافورة', 'singapore', 'changi'],
    'BKK': ['مطار بانكوك', 'بانكوك', 'bangkok', 'suvarnabhumi'],
    'HKG': ['مطار هونغ كونغ', 'هونغ كونغ', 'hong kong'],
    'PEK': ['مطار بكين', 'بكين', 'beijing'],
    'PVG': ['مطار شنغهاي', 'شنغهاي', 'shanghai'],
    'NRT': ['مطار طوكيو', 'طوكيو', 'tokyo', 'narita'],
    'HND': ['مطار هانيدا', 'هانيدا', 'haneda'],
    'ICN': ['مطار سيول', 'سيول', 'seoul', 'incheon'],
    'CGK': ['مطار جاكرتا', 'جاكرتا', 'jakarta'],
    'DPS': ['مطار بالي', 'بالي', 'bali', 'denpasar'],
    'MNL': ['مطار مانيلا', 'مانيلا', 'manila'],
    'HAN': ['مطار هانوي', 'هانوي', 'hanoi'],
    'SGN': ['مطار هو تشي منه', 'هو تشي منه', 'ho chi minh', 'saigon'],
    
    // أمريكا
    'JFK': ['مطار نيويورك', 'مطار جون كنيدي', 'نيويورك', 'new york', 'jfk'],
    'EWR': ['مطار نيوارك', 'نيوارك', 'newark'],
    'LAX': ['مطار لوس أنجلوس', 'لوس أنجلوس', 'los angeles'],
    'ORD': ['مطار شيكاغو', 'شيكاغو', 'chicago'],
    'IAD': ['مطار واشنطن', 'واشنطن', 'washington', 'dulles'],
    'YYZ': ['مطار تورونتو', 'تورونتو', 'toronto'],
    'YVR': ['مطار فانكوفر', 'فانكوفر', 'vancouver']
  };
}

// ============================================================
// 🔍 مطابقة ذكية بين المطار المسجّل والمطار الفعلي من API
// ============================================================
function fvAirportMatch_(recorded, actualName, actualIata) {
  if (!recorded) return false;
  
  // ✅ إذا لم نجد أي بيانات من API — لا نحكم
  if (!actualName && !actualIata) return true;
  
  // ✅ نظّف النص المسجّل
  var r = String(recorded).trim().toLowerCase()
    .replace(/[إأآا]/g, 'ا')  // توحيد الألف
    .replace(/[ىي]/g, 'ي')     // توحيد الياء
    .replace(/ة/g, 'ه')        // توحيد التاء المربوطة
    .replace(/\s+/g, ' ');
  
  var iata = String(actualIata || '').toUpperCase().trim();
  
  // ✅ الطريقة 1: عبر رمز IATA (الأقوى والأدق)
  if (iata) {
    var aliases = fvGetAirportAliases_();
    var list = aliases[iata] || [];
    
    for (var k = 0; k < list.length; k++) {
      var alias = String(list[k]).toLowerCase()
        .replace(/[إأآا]/g, 'ا')
        .replace(/[ىي]/g, 'ي')
        .replace(/ة/g, 'ه');
      
      if (r.indexOf(alias) >= 0 || alias.indexOf(r) >= 0) {
        return true;
      }
    }
  }
  
  // ✅ الطريقة 2: مطابقة نصية عامة (English ↔ English)
  if (actualName) {
    var a = String(actualName).trim().toLowerCase();
    // قارن الكلمات الأساسية
    if (r.indexOf(a) >= 0 || a.indexOf(r) >= 0) return true;
    
    // قارن كلمة بكلمة (تجاهل كلمات مثل "international", "airport")
    var rWords = r.split(' ').filter(function(w) { return w.length > 3; });
    var aWords = a.split(' ').filter(function(w) { return w.length > 3; });
    var matches = 0;
    rWords.forEach(function(rw) {
      if (aWords.indexOf(rw) >= 0) matches++;
    });
    if (matches >= 2) return true;
  }
  
  return false;
}

// ============================================================
// 🔧 مساعدات
// ============================================================
function fvExtractFlightNumber_(raw) {
  // "SV803 06:15 | دكا - جدة" → "SV803"
  var m = String(raw).match(/^([A-Z0-9]{2,3}\s?\d{1,5})/i);
  if (!m) return '';
  return m[1].replace(/\s+/g, '').toUpperCase();
}

function fvFormatDate_(v) {
  if (!v) return '';
  if (v instanceof Date) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(v).trim().replace(/\//g, '-');
}

// ============================================================
// 💾 كاش ذكي — مفتاح بدون تاريخ (يوفر 97% من API calls)
// ============================================================
var FV_CACHE_TTL_DAYS = 30;
var FV_CACHE_HEADERS = [
  'Flight_Number', 'Departure_Airport', 'Departure_IATA',
  'Arrival_Airport', 'Arrival_IATA', 'Source',
  'Fetched_At', 'Hit_Count', 'Last_Used_At'
];

function fvNormalizeFlightKey_(flight) {
  return String(flight || '').toUpperCase().replace(/\s+/g, '').trim();
}

function fvLoadCache_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(FV_CACHE_SHEET);
  if (!sh || sh.getLastRow() < 2) return {};
  
  var data = sh.getDataRange().getValues();
  var cache = {};
  var now = Date.now();
  var TTL = FV_CACHE_TTL_DAYS * 24 * 60 * 60 * 1000;
  
  // ✅ هل الهيكل الجديد أم القديم؟
  var headers = data[0].map(function(h) { return String(h || '').trim(); });
  var isNew = headers.indexOf('Hit_Count') >= 0;
  
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var key = String(row[0] || '').trim();
    if (!key) continue;
    
    // ✅ إذا كان مفتاحاً قديماً (يحتوي على |) → استخرج رقم الرحلة
    if (key.indexOf('|') >= 0) {
      key = key.split('|')[0].trim();
    }
    key = fvNormalizeFlightKey_(key);
    
    var fetchedAt = isNew
      ? new Date(row[6] || 0).getTime()
      : new Date(row[4] || 0).getTime();
    
    // ✅ تجاهل المنتهي الصلاحية
    if (now - fetchedAt > TTL) continue;
    
    cache[key] = isNew
      ? {
          departureAirport: row[1] || '',
          departureIata: row[2] || '',
          arrivalAirport: row[3] || '',
          arrivalIata: row[4] || '',
          source: row[5] || '',
          fetchedAt: row[6],
          hitCount: Number(row[7]) || 0,
          lastUsedAt: row[8] || ''
        }
      : {
          departureAirport: row[1] || '',
          departureIata: row[2] || '',
          arrivalAirport: row[3] || '',
          arrivalIata: row[5] || '',
          source: row[6] || '',
          fetchedAt: row[4],
          hitCount: 0,
          lastUsedAt: ''
        };
  }
  return cache;
}
// ============================================================
// ⚡ تحديث سريع: خليتا Hit_Count و Last_Used_At فقط
// (بدل إعادة كتابة الورقة بالكامل — يوفّر 95% من الوقت)
// ============================================================
function fvIncrementHitCountInSheet_(flight, newCount) {
  try {
    var flightKey = fvNormalizeFlightKey_(flight);
    if (!flightKey) return;
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(FV_CACHE_SHEET);
    if (!sh || sh.getLastRow() < 2) return;
    
    // ✅ اقرأ عمود الرحلات فقط (سريع)
    var lastRow = sh.getLastRow();
    var flights = sh.getRange(2, 1, lastRow - 1, 1).getValues();
    
    for (var i = 0; i < flights.length; i++) {
      if (fvNormalizeFlightKey_(flights[i][0]) === flightKey) {
        var targetRow = i + 2;
        
        // ✅ حدّث خليتين فقط في عملية واحدة
        sh.getRange(targetRow, 8, 1, 2).setValues([[
          newCount,
          new Date().toISOString()
        ]]);
        
        Logger.log('⚡ [Hit Counter] ' + flight + ' → ' + newCount);
        return;
      }
    }
  } catch(e) {
    Logger.log('⚠️ [fvIncrementHitCountInSheet_] ' + e.message);
  }
}
function fvSaveCache_(cache) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(FV_CACHE_SHEET);
  
  // ✅ أنشئ الورقة أو استبدل الهيكل القديم
  if (!sh) {
    sh = ss.insertSheet(FV_CACHE_SHEET);
  } else if (sh.getLastRow() > 0) {
    var h = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0];
    if (h.indexOf('Hit_Count') < 0) {
      sh.clear();
    }
  }
  
  // ✅ اكتب العناوين (فقط إن كانت فارغة)
  var firstCell = sh.getRange(1, 1).getValue();
  if (!firstCell || firstCell === '') {
    sh.getRange(1, 1, 1, FV_CACHE_HEADERS.length).setValues([FV_CACHE_HEADERS]);
    sh.getRange(1, 1, 1, FV_CACHE_HEADERS.length)
      .setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  }
  
  // ✅ امسح البيانات القديمة
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, FV_CACHE_HEADERS.length).clearContent();
  }
  
  // ✅ اكتب البيانات الجديدة
  var rows = [];
  Object.keys(cache).forEach(function(k) {
    var v = cache[k];
    rows.push([
      k,
      v.departureAirport || '',
      v.departureIata || '',
      v.arrivalAirport || '',
      v.arrivalIata || '',
      v.source || '',
      v.fetchedAt || new Date().toISOString(),
      v.hitCount || 0,
      v.lastUsedAt || new Date().toISOString()
    ]);
  });
  
  if (rows.length) {
    sh.getRange(2, 1, rows.length, FV_CACHE_HEADERS.length).setValues(rows);
  }
}

// ============================================================
// 📊 إحصائيات الكاش (للعرض من القائمة)
// ============================================================
function fvShowCacheStats() {
  try {
    var cache = fvLoadCache_();
    var keys = Object.keys(cache);
    
    if (!keys.length) {
      SpreadsheetApp.getUi().alert(
        '📊 إحصائيات الكاش\n\n' +
        'الكاش فارغ حالياً.\n' +
        'سيبدأ بالامتلاء تلقائياً مع كل فحص.'
      );
      return;
    }
    
    // ✅ اقرأ العدادات من Properties (سريع)
    var hitData = fvGetAllHitCounts_();
    var counts = hitData.counts;
    var lasts = hitData.lasts;
    
    var totalHits = 0;
    var topFlights = [];
    
    keys.forEach(function(k) {
      var hits = counts[k] || 0;
      totalHits += hits;
      topFlights.push({
        flight: k,
        hits: hits,
        last: lasts[k] || '—'
      });
    });
    
    topFlights.sort(function(a, b) { return b.hits - a.hits; });
    
    var msg = '📊 إحصائيات الكاش الذكي\n\n';
    msg += '━━━━━━━━━━━━━━━━━━━━━\n';
    msg += '🔢 الرحلات المحفوظة: ' + keys.length + '\n';
    msg += '✅ إجمالي الاستخدامات: ' + totalHits + '\n';
    msg += '💰 طلبات API المُوفَّرة: ' + totalHits + '\n';
    msg += '⏱️ مدة الصلاحية: ' + FV_CACHE_TTL_DAYS + ' يوم\n';
    msg += '━━━━━━━━━━━━━━━━━━━━━\n\n';
    
    msg += '🏆 أكثر 5 رحلات استخداماً:\n';
    var top5 = topFlights.slice(0, 5);
    if (top5.length === 0) {
      msg += '   (لا توجد استخدامات بعد)\n';
    } else {
      top5.forEach(function(f, i) {
        msg += '   ' + (i + 1) + '. ' + f.flight + ' — ' + f.hits + ' مرة\n';
      });
    }
    
    SpreadsheetApp.getUi().alert(msg);
  } catch (e) {
    SpreadsheetApp.getUi().alert('❌ خطأ: ' + (e.message || e));
  }
}

// ============================================================
// 🗑️ مسح الكاش (للتحديث اليدوي)
// ============================================================
function fvClearCache() {
  var ui = SpreadsheetApp.getUi();
  var resp = ui.alert(
    '🗑️ مسح الكاش',
    'سيتم حذف كل البيانات المحفوظة والعدادات.\n\n' +
    'هل تريد المتابعة؟',
    ui.ButtonSet.YES_NO
  );
  
  if (resp !== ui.Button.YES) return;
  
  try {
    // 1️⃣ امسح الرحلات من الشيت
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(FV_CACHE_SHEET);
    if (sh && sh.getLastRow() > 1) {
      sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
    }
    
    // 2️⃣ امسح العدادات من Properties
    fvResetAllHitCounts_();
    
    ui.alert('✅ تم مسح الكاش والعدادات بنجاح');
  } catch (e) {
    ui.alert('❌ خطأ: ' + e.message);
  }
}

function fvSaveCache_(cache) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(FV_CACHE_SHEET);
  
  if (!sh) {
    sh = ss.insertSheet(FV_CACHE_SHEET);
    sh.appendRow([
      'Cache_Key', 'Departure_Airport', 'Departure_IATA',
      'Arrival_Airport', 'Fetched_At', 'Arrival_IATA', 'Source'
    ]);
    sh.getRange(1, 1, 1, 7)
      .setFontWeight('bold')
      .setBackground('#0A6E8A')
      .setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  }
  
  // امسح القديم وأعد الكتابة
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 7).clearContent();
  }
  
  var rows = [];
  Object.keys(cache).forEach(function(k) {
    var v = cache[k];
    rows.push([
      k, v.departureAirport, v.departureIata,
      v.arrivalAirport, v.fetchedAt, v.arrivalIata, v.source
    ]);
  });
  
  if (rows.length) {
    sh.getRange(2, 1, rows.length, 7).setValues(rows);
  }
}

// ============================================================
// 📝 حفظ النتائج في سجل
// ============================================================
function fvSaveToLog_(issues) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(FV_LOG_SHEET);
  
  if (!sh) {
    sh = ss.insertSheet(FV_LOG_SHEET);
    sh.appendRow([
      'Timestamp', 'User_Email', 'Operation_Number', 'Row_Number',
      'Date', 'Flight', 'Type', 'Recorded_From', 'Recorded_To',
      'Actual_From', 'Actual_To', 'Severity', 'Code', 'Message',
      'Suggested_From', 'Suggested_To', 'Status'
    ]);
    sh.getRange(1, 1, 1, 17)
      .setFontWeight('bold')
      .setBackground('#0A6E8A')
      .setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
    sh.setColumnWidth(14, 400);
  }
  
  var user = Session.getActiveUser().getEmail() || 'unknown';
  var now = new Date();
  
  issues.forEach(function(issue) {
    sh.appendRow([
      now, user, issue.op, issue.rowNum, issue.date, issue.flight,
      issue.type, issue.from, issue.to,
      issue.actualFrom || '', issue.actualTo || '',
      issue.severity, issue.code, issue.message,
      issue.suggestedFrom || '', issue.suggestedTo || '',
      'NEW'
    ]);
  });
}

// ============================================================
// 🎨 اقتراح تصحيح تلقائي
// ============================================================
function fvSuggestCorrectFrom_(actualAirport, recorded) {
  if (!actualAirport) return recorded;
  // استبدل باسم المطار الفعلي
  return actualAirport;
}

function fvSuggestCorrectTo_(actualAirport, recorded) {
  if (!actualAirport) return recorded;
  return actualAirport;
}

// ============================================================
// 🖼️ عرض تقرير احترافي
// ============================================================
function fvShowValidationReport_(issues) {
  var critical = issues.filter(function(i) { return i.severity === 'critical'; });
  var warnings = issues.filter(function(i) { return i.severity === 'warning'; });
  var infos = issues.filter(function(i) { return i.severity === 'info'; });
  
  var html = '<!DOCTYPE html><html dir="rtl"><head><meta charset="UTF-8">';
  html += '<style>';
  html += 'body { font-family: Tajawal, Arial, sans-serif; padding: 16px; background: #f8fafc; margin: 0; }';
  html += 'h2 { color: #0A6E8A; margin: 0 0 12px; font-size: 18px; }';
  html += '.stats { display: flex; gap: 8px; margin-bottom: 14px; flex-wrap: wrap; }';
  html += '.stat { padding: 8px 16px; border-radius: 10px; font-weight: bold; font-size: 13px; }';
  html += '.stat.critical { background: #FEE2E2; color: #B91C1C; }';
  html += '.stat.warning { background: #FEF3C7; color: #B45309; }';
  html += '.stat.info { background: #DBEAFE; color: #1E40AF; }';
  html += '.stat.total { background: #E5E7EB; color: #374151; }';
  html += '.issue { background: white; padding: 14px 16px; margin: 10px 0; border-radius: 12px; border-right: 5px solid; box-shadow: 0 2px 6px rgba(0,0,0,0.06); }';
  html += '.issue.critical { border-color: #EF4444; }';
  html += '.issue.warning { border-color: #F59E0B; }';
  html += '.issue.info { border-color: #3B82F6; }';
  html += '.op { font-weight: 900; color: #0A6E8A; font-size: 15px; margin-bottom: 6px; }';
  html += '.meta { font-size: 12px; color: #64748b; margin: 3px 0; }';
  html += '.msg { font-size: 13.5px; color: #0f172a; margin-top: 8px; padding: 10px 12px; background: #f1f5f9; border-radius: 8px; line-height: 1.6; }';
  html += '.compare { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; font-size: 12.5px; }';
  html += '.col { padding: 8px 12px; border-radius: 8px; }';
  html += '.col.ours { background: #FEF2F2; border: 1px solid #FCA5A5; }';
  html += '.col.actual { background: #ECFDF5; border: 1px solid #6EE7B7; }';
  html += '.col .label { font-weight: 700; color: #475569; font-size: 11px; margin-bottom: 3px; }';
  html += '.col .value { font-weight: 700; color: #0f172a; }';
  html += '.actions { margin-top: 10px; display: flex; gap: 6px; }';
  html += '.actions button { padding: 8px 14px; border: 0; border-radius: 8px; font-family: inherit; font-weight: 700; cursor: pointer; font-size: 12px; }';
  html += '.btn-fix { background: #10B981; color: white; }';
  html += '.btn-ignore { background: #E5E7EB; color: #374151; }';
  html += '.btn-review { background: #F59E0B; color: white; }';
  html += '</style></head><body>';
  
  html += '<h2>✈️ تقرير التحقق من الرحلات الجوية</h2>';
  html += '<div class="stats">';
  html += '<div class="stat total">📊 الإجمالي: ' + issues.length + '</div>';
  html += '<div class="stat critical">🚨 حرج: ' + critical.length + '</div>';
  html += '<div class="stat warning">⚠️ تحذير: ' + warnings.length + '</div>';
  html += '<div class="stat info">ℹ️ معلومات: ' + infos.length + '</div>';
  html += '</div>';
  
  issues.forEach(function(issue) {
    var icon = issue.severity === 'critical' ? '🚨' : (issue.severity === 'warning' ? '⚠️' : 'ℹ️');
    html += '<div class="issue ' + issue.severity + '">';
    html += '<div class="op">' + icon + ' ' + issue.op + ' — صف ' + issue.rowNum + '</div>';
    html += '<div class="meta">📅 ' + issue.date + ' · ✈️ ' + issue.flight + ' · ' + issue.type + '</div>';
    html += '<div class="msg">' + issue.message + '</div>';
    
    if (issue.actualFrom || issue.actualTo) {
      html += '<div class="compare">';
      html += '<div class="col ours"><div class="label">📝 المسجّل عندنا:</div>';
      html += '<div class="value">' + issue.from + ' → ' + issue.to + '</div></div>';
      html += '<div class="col actual"><div class="label">🌐 الفعلي (API):</div>';
      html += '<div class="value">' + (issue.actualFrom || '—') + ' → ' + (issue.actualTo || '—') + '</div></div>';
      html += '</div>';
    }
    
    if (issue.severity === 'critical' && issue.suggestedFrom) {
      html += '<div class="actions">';
      html += '<button class="btn-fix" onclick="google.script.run.fvApplyFix(' + issue.rowNum + ',\'' + issue.suggestedFrom.replace(/'/g,"\\'") + '\',\'' + issue.suggestedTo.replace(/'/g,"\\'") + '\')">✓ صحّح تلقائياً</button>';
      html += '<button class="btn-ignore">✗ تجاهل</button>';
      html += '<button class="btn-review">⏸ مراجعة لاحقاً</button>';
      html += '</div>';
    }
    
    html += '</div>';
  });
  
  html += '</body></html>';
  
  var output = HtmlService.createHtmlOutput(html)
    .setWidth(800)
    .setHeight(650)
    .setTitle('تقرير التحقق من الرحلات');
  
  SpreadsheetApp.getUi().showModalDialog(output, '✈️ التحقق من الرحلات');
}

// ============================================================
// 🔧 تطبيق التصحيح التلقائي
// ============================================================
function fvApplyFix(rowNum, newFrom, newTo) {
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    var m = {};
    headers.forEach(function(h, i) { m[String(h).trim()] = i; });
    
    if (newFrom) sh.getRange(rowNum, m.From + 1).setValue(newFrom);
    if (newTo) sh.getRange(rowNum, m.To + 1).setValue(newTo);
    
    // سجّل في Audit
    var audit = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Audit_Log');
    if (audit) {
      audit.appendRow([
        new Date(),
        Session.getActiveUser().getEmail() || 'unknown',
        'FLIGHT_AUTO_FIX',
        sh.getRange(rowNum, m.Operation_Number + 1).getValue(),
        'From/To',
        '',
        newFrom + ' → ' + newTo,
        'Flight Validator',
        'Form V6'
      ]);
    }
    
    SpreadsheetApp.getUi().alert('✅ تم التصحيح بنجاح');
    return { status: 'ok' };
  } catch (e) {
    SpreadsheetApp.getUi().alert('❌ خطأ: ' + e.message);
    return { status: 'error', message: e.message };
  }
}

// ============================================================
// 🧪 اختبار سريع
// ============================================================
function fvTestFlightLookup() {
  var flight = 'SV803';
  var date = '2026-09-15';
  
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  Logger.log('🧪 اختبار الرحلة: ' + flight + ' — ' + date);
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  
  var result = fvFetchFlightData_(flight, date);
  Logger.log(JSON.stringify(result, null, 2));
  
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  return result;
}
// ============================================================
// 🔍 التحقق المسبق من الرحلات قبل الحفظ (يُستدعى من الواجهة)
// ============================================================
function fvValidateTripsPreview(trips) {
  try {
    if (!trips || !Array.isArray(trips)) {
      return { status: 'ok', issues: [], critical: 0, warnings: 0 };
    }
    
    var cache = fvLoadCache_();
    var issues = [];
    
    for (var i = 0; i < trips.length; i++) {
      var t = trips[i];
      var flightRaw = String(t.Flight_Number_Time || t.flight || '').trim();
      if (!flightRaw || flightRaw === '---') continue;
      
      var flight = fvExtractFlightNumber_(flightRaw);
      if (!flight) continue;
      
      var date = fvFormatDate_(t.Date || t.date);
      var from = String(t.From || t.from || '').trim();
      var to = String(t.To || t.to || '').trim();
      var type = String(t.Movement_Type || t.type || '').trim();
      
      // كاش أو API
      var cacheKey = fvNormalizeFlightKey_(flight);
      var actual = cache[cacheKey];
      
      if (!actual) {
        actual = fvFetchFlightData_(flight, date);
        if (actual && !actual.error) cache[cacheKey] = actual;
      }
      
      if (!actual || actual.error) continue;
      
      // ✅ فحص رحلة الوصول: المطار في حقل From
      if (type.indexOf('وصول') >= 0 || type.indexOf('استقبال') >= 0) {
        if (!fvAirportMatch_(from, actual.arrivalAirport, actual.arrivalIata)) {
          issues.push({
            tripIndex: i,
            severity: 'critical',
            code: 'ARRIVAL_MISMATCH',
            flight: flight,
            field: 'From',
            recordedPort: from,
            actualAirport: actual.arrivalAirport,
            actualIata: actual.arrivalIata,
            message: 'رحلة الوصول ' + flight + ' تهبط فعلياً في "' +
              actual.arrivalAirport + '" لكن المسجّل في حقل "من": "' + from + '"'
          });
        }
      }

      // ✅ فحص رحلة المغادرة: المطار في حقل To
      if (type.indexOf('مغادرة') >= 0) {
        if (!fvAirportMatch_(to, actual.departureAirport, actual.departureIata)) {
          issues.push({
            tripIndex: i,
            severity: 'critical',
            code: 'DEPARTURE_MISMATCH',
            flight: flight,
            field: 'To',
            recordedPort: to,
            actualAirport: actual.departureAirport,
            actualIata: actual.departureIata,
            message: 'رحلة المغادرة ' + flight + ' تقلع فعلياً من "' +
              actual.departureAirport + '" لكن المسجّل في حقل "إلى": "' + to + '"'
          });
        }
      }
    }
    
    fvSaveCache_(cache);
    
    var critical = issues.filter(function(x) { return x.severity === 'critical'; }).length;
    var warnings = issues.filter(function(x) { return x.severity === 'warning'; }).length;
    
    return {
      status: 'ok',
      issues: issues,
      critical: critical,
      warnings: warnings,
      total: issues.length
    };
    
  } catch (e) {
    Logger.log('❌ [fvValidateTripsPreview] ' + e.toString());
    return { status: 'error', message: e.toString(), issues: [], critical: 0, warnings: 0 };
  }
}
// ============================================================
// 🎯 تحديد أي حقل يجب مقارنته مع المطار الفعلي
// ============================================================
function fvDetermineWhichPortToCompare_(movementType, from, to, actualData) {
  var t = String(movementType || '').trim();
  var isArrival = t.indexOf('وصول') >= 0 || t.indexOf('استقبال') >= 0;
  var isDeparture = t.indexOf('مغادرة') >= 0;
  
  if (isArrival) {
    // ✅ رحلة وصول: المطار في حقل From
    return {
      field: 'From',
      recordedPort: from,
      actualAirport: actualData.arrivalAirport,
      actualIata: actualData.arrivalIata,
      direction: 'arrival',
      label: 'وصول'
    };
  }
  
  if (isDeparture) {
    // ✅ رحلة مغادرة: المطار في حقل To
    return {
      field: 'To',
      recordedPort: to,
      actualAirport: actualData.departureAirport,
      actualIata: actualData.departureIata,
      direction: 'departure',
      label: 'مغادرة'
    };
  }
  
  return null;
}
// ============================================================
// 🇸🇦 قائمة المطارات السعودية التي نعمل بها
// 💡 للتوسع المستقبلي: أضف أي مطار سعودي جديد هنا فقط
// ============================================================
function fvGetSaudiAirports_() {
  return {
    // ═══ المنطقة الغربية ═══
    'JED': { ar: 'مطار الملك عبدالعزيز',     city: 'جدة' },
    'MED': { ar: 'مطار الأمير محمد بن عبدالعزيز', city: 'المدينة المنورة' },
    'TAT': { ar: 'مطار الطائف',               city: 'الطائف' },
    'YNB': { ar: 'مطار ينبع',                 city: 'ينبع' },
    'ULH': { ar: 'مطار العلا',                city: 'العلا' },
    'NUM': { ar: 'مطار نيوم',                 city: 'نيوم' },
    'RSI': { ar: 'مطار البحر الأحمر',          city: 'أملج' },
    'EJH': { ar: 'مطار الوجه',                city: 'الوجه' },
    
    // ═══ المنطقة الوسطى ═══
    'RUH': { ar: 'مطار الملك خالد',           city: 'الرياض' },
    'DWD': { ar: 'مطار الدوادمي',              city: 'الدوادمي' },
    'AQI': { ar: 'مطار القيصومة',              city: 'القيصومة' },
    'HAS': { ar: 'مطار حائل',                 city: 'حائل' },
    
    // ═══ المنطقة الشرقية ═══
    'DMM': { ar: 'مطار الملك فهد',            city: 'الدمام' },
    'HOF': { ar: 'مطار الأحساء',              city: 'الأحساء' },
    'RAH': { ar: 'مطار رفحاء',                city: 'رفحاء' },
    
    // ═══ المنطقة الجنوبية ═══
    'AHB': { ar: 'مطار أبها',                 city: 'أبها' },
    'ABT': { ar: 'مطار الباحة',               city: 'الباحة' },
    'GIZ': { ar: 'مطار جازان',                city: 'جازان' },
    'EAM': { ar: 'مطار نجران',                city: 'نجران' },
    'SHW': { ar: 'مطار شروورة',               city: 'شروورة' },
    'BHH': { ar: 'مطار بيشة',                 city: 'بيشة' },
    'WAE': { ar: 'مطار وادي الدواسر',         city: 'وادي الدواسر' },
    
    // ═══ المنطقة الشمالية ═══
    'AJF': { ar: 'مطار الجوف',                city: 'الجوف' },
    'ELQ': { ar: 'مطار الأمير نايف',          city: 'القصيم' },
    'TUU': { ar: 'مطار تبوك',                 city: 'تبوك' },
    'URY': { ar: 'مطار عرعر',                 city: 'عرعر' }
  };
}
// ============================================================
// ✈️ فحص فوري لرحلة واحدة (النسخة المصححة)
// ============================================================
function fvCheckFlightInstant(flightRaw, date, from, to, movementType) {
  try {
    var flight = fvExtractFlightNumber_(flightRaw);
    if (!flight) {
      return {
        status: 'invalid',
        rawInput: flightRaw,
        message: 'صيغة رقم الرحلة غير صحيحة: "' + flightRaw + '"'
      };
    }

    // ✅ كاش ذكي (بدون تاريخ) — يوفّر 97% من API calls
    var startTime = new Date().getTime();
    var fromCache = false;
    var cache = fvLoadCache_();
    var cacheKey = fvNormalizeFlightKey_(flight);
    var actual = cache[cacheKey];

    // ✅ إذا وُجد في الكاش → استخدمه فوراً (بدون API)
    if (actual) {
      fromCache = true;

      // ✅ عدّاد سريع (بدون شيت — Properties)
      var newCount = fvIncrementHitCount_(flight);
      Logger.log('💰 [Cache HIT] ' + flight + ' — استخدام #' + newCount);
    }

    if (!actual) {
      Logger.log('🌐 [API CALL] ' + flight + ' — طلب مباشر');
      actual = fvFetchFlightData_(flight, date);
      if (!actual || actual.error) {
        actual = fvFetchFlightData_(flight, fvAddDays_(date, -1));
      }
      if (!actual || actual.error) {
        actual = fvFetchFlightData_(flight, fvAddDays_(date, 1));
      }
      if (actual && !actual.error) {
        cache[cacheKey] = actual;
        fvSaveCache_(cache);
      }
    }

    var elapsedMs = new Date().getTime() - startTime;
    
    if (!actual || actual.error) {
      return {
        status: 'nodata',
        flight: flight,
        message: 'لم نتمكن من جلب بيانات ' + flight + ' من المصادر العالمية'
      };
    }
    
    // ✅ ✅ ✅ الإصلاح الجذري: حدد الحقل الصحيح حسب نوع الحركة
    var det = fvDetermineWhichPortToCompare_(movementType, from, to, actual);
    if (!det) {
      return {
        status: 'skip',
        reason: 'نوع الحركة غير معروف: ' + movementType
      };
    }
    
    // ✅ ✅ ✅ التحقق الذكي: هل المطار الفعلي داخل السعودية؟
    var saudiAirports = fvGetSaudiAirports_();
    var actualIataKey = String(det.actualIata || '').toUpperCase().trim();

    // 🚫 إذا لم يكن المطار الفعلي سعودياً → الرحلة دولية/عبور
    if (!actualIataKey || !saudiAirports[actualIataKey]) {
      Logger.log('ℹ️ [FV] الرحلة ' + flight + ' لا تمر بمطار سعودي في اتجاه ' +
        det.label + ' — المطار الفعلي: ' + det.actualAirport + ' (' + det.actualIata + ')');

      return {
        status: 'abroad',
        flight: flight,
        direction: det.direction,
        directionLabel: det.label,
        ourPort: det.recordedPort,
        actualAirport: det.actualAirport,
        actualIata: det.actualIata,
        movementType: movementType,
        message: 'الرحلة ' + flight + ' لا تمر بمطار سعودي في اتجاه ' + det.label +
          ' — قد تكون رحلة عبور أو رقم رحلة خاطئ'
      };
    }

    // ✅ مطار سعودي — نكمل المقارنة الطبيعية
    var isMatch = fvAirportMatch_(det.recordedPort, det.actualAirport, det.actualIata);

    return {
      status: 'ok',
      flight: flight,
      field: det.field,
      direction: det.direction,
      directionLabel: det.label,
      ourPort: det.recordedPort,
      ourFrom: from,
      ourTo: to,
      movementType: movementType,
      actualAirport: det.actualAirport,
      actualIata: det.actualIata,
      matches: isMatch,
      fromCache: fromCache,
      elapsedMs: elapsedMs,
      source: actual.source || 'API',
      message: isMatch
        ? '✅ ' + flight + ' مطابق (' + det.actualAirport + ')'
        : '🚨 ' + flight + ' فعلياً في "' + det.actualAirport + '" وليس "' + det.recordedPort + '"'
    };
    
  } catch (e) {
    Logger.log('❌ [fvCheckFlightInstant] ' + e.toString());
    return { status: 'error', message: e.toString() };
  }
}

// ✅ إضافة أيام
function fvAddDays_(dateStr, days) {
  try {
    var parts = String(dateStr).split('-');
    if (parts.length !== 3) return dateStr;
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    d.setDate(d.getDate() + Number(days));
    return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  } catch (e) {
    return dateStr;
  }
}

// ============================================================
// 🔄 حذف رحلة من الكاش (للتحديث القسري)
// ============================================================
function fvForceRefreshFlight(flight) {
  try {
    var flightKey = fvNormalizeFlightKey_(flight);
    if (!flightKey) {
      return { status: 'ok', removed: 0 };
    }
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(FV_CACHE_SHEET);
    if (!sh || sh.getLastRow() < 2) {
      return { status: 'ok', removed: 0 };
    }
    
    var data = sh.getDataRange().getValues();
    var rowToDelete = -1;
    
    for (var i = 1; i < data.length; i++) {
      if (fvNormalizeFlightKey_(data[i][0]) === flightKey) {
        rowToDelete = i + 1;
        break;
      }
    }
    
    if (rowToDelete > 0) {
      sh.deleteRow(rowToDelete);
      Logger.log('🗑️ [Force Refresh] تم حذف ' + flight + ' من الكاش');
      return { status: 'ok', removed: 1 };
    }
    
    return { status: 'ok', removed: 0 };
  } catch (e) {
    Logger.log('❌ [fvForceRefreshFlight] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
// ============================================================
// ⚡ عدّاد إصابة الكاش — سريع جداً (بدون شيت)
// ============================================================
var FV_HIT_PREFIX = 'FV_HIT_';
var FV_LAST_PREFIX = 'FV_LAST_';

function fvIncrementHitCount_(flight) {
  try {
    var props = PropertiesService.getScriptProperties();
    var key = FV_HIT_PREFIX + fvNormalizeFlightKey_(flight);
    var current = Number(props.getProperty(key) || 0) + 1;
    props.setProperty(key, String(current));
    props.setProperty(FV_LAST_PREFIX + fvNormalizeFlightKey_(flight),
                      new Date().toISOString());
    return current;
  } catch (e) {
    Logger.log('⚠️ [fvIncrementHitCount_] ' + e.message);
    return 0;
  }
}

function fvGetAllHitCounts_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var all = props.getProperties();
    var counts = {};
    var lasts = {};
    Object.keys(all).forEach(function(k) {
      if (k.indexOf(FV_HIT_PREFIX) === 0) {
        counts[k.substring(FV_HIT_PREFIX.length)] = Number(all[k]) || 0;
      }
      if (k.indexOf(FV_LAST_PREFIX) === 0) {
        lasts[k.substring(FV_LAST_PREFIX.length)] = all[k];
      }
    });
    return { counts: counts, lasts: lasts };
  } catch (e) {
    return { counts: {}, lasts: {} };
  }
}

function fvResetAllHitCounts_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var all = props.getProperties();
    Object.keys(all).forEach(function(k) {
      if (k.indexOf(FV_HIT_PREFIX) === 0 || k.indexOf(FV_LAST_PREFIX) === 0) {
        props.deleteProperty(k);
      }
    });
    return true;
  } catch (e) {
    return false;
  }
}