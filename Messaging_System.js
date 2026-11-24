/**
 * ============================================================
 * 📦 Messaging_System.gs
 * نظام المراسلات الذكي - المحرك المركزي
 * يدعم: 4 لغات (AR, EN, BN, UR) + قوالب متعددة
 * ============================================================
 */

// ============================================================
// 1. القاموس المركزي للغات (LANG_DICT)
// ============================================================
const LANG_DICT = {
  // ========== العربية (AR) ==========
  AR: {
    // عناوين عامة
    headerTitle: '✨ تنبيه تشغيلي | SkyTouch Operations ✨',
    date: 'التاريخ',
    total: 'العدد',
    totalAll: 'العدد الإجمالي',
    multiDateNote: '⚠️ ملحوظة: تواريخ متعددة',
    opNo: 'التشغيل',
    umrahCo: 'شركة العمرة',
    agent: 'الوكيل',
    groupNo: 'رقم المجموعة',
    paxCount: ' الركاب',
    groupLeader: 'رئيس المجموعة',
    arrival: 'حضور المركبة',
    flightInfo: 'معلومات الرحلة',
    vehicleType: 'نوع المركبة',
    driver: 'السائق',
    plateNo: 'رقم اللوحة',
    transportCo: 'شركة النقل',
    footer: 'دمتم بود،\nإدارة التشغيل',
    tripDetails: 'تفاصيل الرحلة',
    wish: 'نتمنى لكم رحلة سعيدة وآمنة',
    from: 'من',
    to: 'إلى',
    notes: 'ملاحظات',
    driverPhone: 'جوال السائق',
    // عناوين القوالب
    templateOperations: '📋 تشغيل',
    templateDriver: '🚐 سائق',
    templateAgent: '🤝 وكيل',
    templateUmrah: '🕋 عمرة',
    templateTransport: '🚍 نقل',
    // أزرار
    sendWhatsApp: '📱 إرسال عبر واتساب',
    copyMessage: '📋 نسخ الرسالة',
    cancel: '❌ إلغاء',
    selectAll: 'اختيار الكل',
    clearFilters: '↺ إعادة تعيين',
    search: '🔍 بحث',
    filterFrom: 'من (الكل)',
    filterTo: 'إلى (الكل)',
    filterTransport: 'شركة النقل (الكل)',
    filterUmrah: 'شركة العمرة (الكل)',
    filterDate: '📅 التاريخ',
    preview: '👁️ معاينة الرسالة',
    selected: 'رحلة مختارة',
    noData: '⚠️ لا توجد بيانات للإرسال.',
    noSelection: '⚠️ الرجاء اختيار رحلة واحدة على الأقل.',
    noDriverPhone: '⚠️ لا يوجد رقم جوال مسجل لهذا السائق',
    driverWhatsApp: '📱 مراسلة السائق',
    trip: 'رحلة',
    page: 'الصفحة',
    of: 'من',
    previous: '◀ السابق',
    next: 'التالي ▶',
    actions: 'إجراءات سريعة',
    copyToWhatsApp: 'نسخ للواتساب',
    print: 'طباعة',
    updateStatus: 'تحديث الحالة',
    editDate: 'تعديل التاريخ',
    deleteArchive: 'حذف/أرشفة',
        // ✅ مفاتيح جديدة لتقرير المناديب الشامل
    agents_greeting: 'السادة مناديب المناطق والمطارات،',
    agents_instruction: 'يرجى اعتماد التحركات التالية ليوم وابلاغ رؤساء المجموعات فوراً.',
    summary_title: 'ملخص التقرير',
    total_trips: 'عدد الرحلات',
    active_areas: 'المناطق النشطة',
    total_pax: 'إجمالي الركاب',
    no_driver_trips: 'رحلات بدون سائق',
    report_title: '📋 تقرير المناديب الشامل | Agents Master Report',
    operations_management: 'إدارة التشغيل',
    print_date: 'تاريخ الطباعة:',
    for_operations: 'للعمليات'
  },

  // ========== English (EN) ==========
  EN: {
    headerTitle: '✨ Operations Alert | SkyTouch Operations ✨',
    date: 'Date',
    total: 'Total',
    totalAll: 'Grand Total',
    multiDateNote: '⚠️ Note: Multiple dates',
    opNo: 'Operation No.',
    umrahCo: 'Umrah Company',
    agent: 'Agent',
    groupNo: 'Group No.',
    paxCount: 'Pax',
    groupLeader: 'Group Leader',
    arrival: 'Vehicle Arrival',
    flightInfo: 'Flight Info',
    vehicleType: 'Vehicle Type',
    driver: 'Driver',
    plateNo: 'Plate No.',
    transportCo: 'Transport Co.',
    footer: 'Best regards,\nOperations Management',
    tripDetails: 'Trip Details',
    wish: 'We wish you a blessed and safe journey',
    from: 'From',
    to: 'To',
    notes: 'Notes',
    driverPhone: 'Driver Phone',
    templateOperations: '📋 Operations',
    templateDriver: '🚐 Driver',
    templateAgent: '🤝 Agent',
    templateUmrah: '🕋 Umrah',
    templateTransport: '🚍 Transport',
    sendWhatsApp: '📱 Send via WhatsApp',
    copyMessage: '📋 Copy Message',
    cancel: '❌ Cancel',
    selectAll: 'Select All',
    clearFilters: '↺ Reset',
    search: '🔍 Search',
    filterFrom: 'From (All)',
    filterTo: 'To (All)',
    filterTransport: 'Transport Co. (All)',
    filterUmrah: 'Umrah Co. (All)',
    filterDate: '📅 Date',
    preview: '👁️ Message Preview',
    selected: 'trip(s) selected',
    noData: '⚠️ No data to send.',
    noSelection: '⚠️ Please select at least one trip.',
    noDriverPhone: '⚠️ No phone number registered for this driver',
    driverWhatsApp: '📱 Message Driver',
    trip: 'Trip',
    page: 'Page',
    of: 'of',
    previous: '◀ Previous',
    next: 'Next ▶',
    actions: 'Quick Actions',
    copyToWhatsApp: 'Copy to WhatsApp',
    print: 'Print',
    updateStatus: 'Update Status',
    editDate: 'Edit Date',
    deleteArchive: 'Delete/Archive',
        // ✅ New keys for Master Agents Report
    agents_greeting: 'Dear agents of regions and airports,',
    agents_instruction: 'please approve the following movements for and notify group leaders immediately.',
    summary_title: 'Report Summary',
    total_trips: 'Total Trips',
    active_areas: 'Active Areas',
    total_pax: 'Total Pax',
    no_driver_trips: 'Trips without Driver',
    report_title: '📋 Master Agents Report',
    operations_management: 'Operations Management'
  },

  // ========== বাংলা (BN) ==========
  BN: {
    headerTitle: '✨ অপারেশন সতর্কতা | SkyTouch Operations ✨',
    date: 'তারিখ',
    total: 'মোট',
    totalAll: 'সর্বমোট',
    multiDateNote: '⚠️ দ্রষ্টব্য: একাধিক তারিখ',
    opNo: 'অপারেশন নং',
    umrahCo: 'ওমরাহ কোম্পানি',
    agent: 'এজেন্ট',
    groupNo: 'গ্রুপ নং',
    paxCount: 'যাত্রী সংখ্যা',
    groupLeader: 'গ্রুপ লিডার',
    arrival: 'গাড়ির আগমন',
    flightInfo: 'ফ্লাইট তথ্য',
    vehicleType: 'গাড়ির ধরন',
    driver: 'ড্রাইভার',
    plateNo: 'প্লেট নং',
    transportCo: 'পরিবহন কোম্পানি',
    footer: 'শুভেচ্ছা সহ,\nঅপারেশন ব্যবস্থাপনা',
    tripDetails: 'ভ্রমণের বিবরণ',
    wish: 'আমরা আপনার নিরাপদ যাত্রা কামনা করি',
    from: 'থেকে',
    to: 'পর্যন্ত',
    notes: 'নোট',
    driverPhone: 'ড্রাইভারের ফোন',
    templateOperations: '📋 অপারেশন',
    templateDriver: '🚐 ড্রাইভার',
    templateAgent: '🤝 এজেন্ট',
    templateUmrah: '🕋 ওমরাহ',
    templateTransport: '🚍 পরিবহন',
    sendWhatsApp: '📱 হোয়াটসঅ্যাপে পাঠান',
    copyMessage: '📋 বার্তা কপি করুন',
    cancel: '❌ বাতিল',
    selectAll: 'সব নির্বাচন',
    clearFilters: '↺ রিসেট',
    search: '🔍 অনুসন্ধান',
    filterFrom: 'থেকে (সব)',
    filterTo: 'পর্যন্ত (সব)',
    filterTransport: 'পরিবহন কোম্পানি (সব)',
    filterUmrah: 'ওমরাহ কোম্পানি (সব)',
    filterDate: '📅 তারিখ',
    preview: '👁️ বার্তা প্রিভিউ',
    selected: 'টি যাত্রা নির্বাচিত',
    noData: '⚠️ পাঠানোর জন্য কোনো তথ্য নেই।',
    noSelection: '⚠️ দয়া করে কমপক্ষে একটি যাত্রা নির্বাচন করুন।',
    noDriverPhone: '⚠️ এই ড্রাইভারের জন্য কোনো ফোন নম্বর নিবন্ধিত নেই',
    driverWhatsApp: '📱 ড্রাইভারকে বার্তা',
    trip: 'যাত্রা',
    page: 'পৃষ্ঠা',
    of: 'এর',
    previous: '◀ পূর্ববর্তী',
    next: 'পরবর্তী ▶',
    actions: 'দ্রুত কর্ম',
    copyToWhatsApp: 'হোয়াটসঅ্যাপে কপি',
    print: 'প্রিন্ট',
    updateStatus: 'স্ট্যাটাস আপডেট',
    editDate: 'তারিখ সম্পাদনা',
    deleteArchive: 'মুছুন/আর্কাইভ',
        // ✅ নতুন কীসমূহ - মাস্টার এজেন্ট রিপোর্ট
    agents_greeting: 'অঞ্চল ও বিমানবন্দরের এজেন্টগণ,',
    agents_instruction: 'অনুগ্রহ করে নিম্নলিখিত চলাচলগুলি অনুমোদন করুন এবং অবিলম্বে গ্রুপ লিডারদের জানান।',
    summary_title: 'রিপোর্ট সারসংক্ষেপ',
    total_trips: 'মোট ভ্রমণ',
    active_areas: 'সক্রিয় এলাকা',
    total_pax: 'মোট যাত্রী',
    no_driver_trips: 'ড্রাইভারবিহীন ভ্রমণ',
    report_title: '📋 মাস্টার এজেন্ট রিপোর্ট',
    operations_management: 'অপারেশন ম্যানেজমেন্ট'
  },

  // ========== اردو (UR) ==========
  UR: {
    headerTitle: '✨ آپریشن الرٹ | SkyTouch Operations ✨',
    date: 'تاریخ',
    total: 'تعداد',
    totalAll: 'کل تعداد',
    multiDateNote: '⚠️ نوٹ: متعدد تاریخیں',
    opNo: 'آپریشن نمبر',
    umrahCo: 'عمرہ کمپنی',
    agent: 'ایجنٹ',
    groupNo: 'گروپ نمبر',
    paxCount: 'مسافروں',
    groupLeader: 'گروپ لیڈر',
    arrival: 'گاڑی کی آمد',
    flightInfo: 'فلائٹ کی معلومات',
    vehicleType: 'گاڑی کی قسم',
    driver: 'ڈرائیور',
    plateNo: 'پلیٹ نمبر',
    transportCo: 'ٹرانسپورٹ کمپنی',
    footer: 'نیک خواہشات کے ساتھ،\nآپریشنز مینجمنٹ',
    tripDetails: 'سفر کی تفصیلات',
    wish: 'ہم آپ کے لیے پرامن اور محفوظ سفر کے خواہاں ہیں',
    from: 'سے',
    to: 'تک',
    notes: 'نوٹس',
    driverPhone: 'ڈرائیور کا فون',
    templateOperations: '📋 آپریشن',
    templateDriver: '🚐 ڈرائیور',
    templateAgent: '🤝 ایجنٹ',
    templateUmrah: '🕋 عمرہ',
    templateTransport: '🚍 ٹرانسپورٹ',
    sendWhatsApp: '📱 واٹس ایپ پر بھیجیں',
    copyMessage: '📋 پیغام کاپی کریں',
    cancel: '❌ منسوخ',
    selectAll: 'سب منتخب کریں',
    clearFilters: '↺ ری سیٹ',
    search: '🔍 تلاش',
    filterFrom: 'سے (تمام)',
    filterTo: 'تک (تمام)',
    filterTransport: 'ٹرانسپورٹ کمپنی (تمام)',
    filterUmrah: 'عمرہ کمپنی (تمام)',
    filterDate: '📅 تاریخ',
    preview: '👁️ پیغام کا پیش منظر',
    selected: 'سفر منتخب',
    noData: '⚠️ بھیجنے کے لیے کوئی ڈیٹا نہیں۔',
    noSelection: '⚠️ براہ کرم کم از کم ایک سفر منتخب کریں۔',
    noDriverPhone: '⚠️ اس ڈرائیور کے لیے کوئی فون نمبر رجسٹرڈ نہیں',
    driverWhatsApp: '📱 ڈرائیور کو پیغام',
    trip: 'سفر',
    page: 'صفحہ',
    of: 'از',
    previous: '◀ پچھلا',
    next: 'اگلا ▶',
    actions: 'فوری اعمال',
    copyToWhatsApp: 'واٹس ایپ پر کاپی کریں',
    print: 'پرنٹ',
    updateStatus: 'سٹیٹس اپ ڈیٹ کریں',
    editDate: 'تاریخ میں ترمیم',
    deleteArchive: 'حذف/آرکائیو',
        // ✅ نئی کلیدیں - ماسٹر ایجنٹ رپورٹ
    agents_greeting: 'علاقوں اور ہوائی اڈوں کے ایجنٹس،',
    agents_instruction: 'براہ کرم درج ذیل نقل و حرکت کی منظوری دیں اور فوری طور پر گروپ لیڈروں کو مطلع کریں۔',
    summary_title: 'رپورٹ کا خلاصہ',
    total_trips: 'کل سفریں',
    active_areas: 'فعال علاقے',
    total_pax: 'کل مسافر',
    no_driver_trips: 'بغیر ڈرائیور کے سفریں',
    report_title: '📋 ماسٹر ایجنٹ رپورٹ',
    operations_management: 'آپریشنز مینجمنٹ'
  }
};

// ============================================================
// 2. دالة جلب النص (getText)
// ============================================================
function getText(key, lang) {
  if (!key) return '';
  const langKey = lang ? lang.toUpperCase() : 'AR';
  const selectedLang = LANG_DICT[langKey] || LANG_DICT['AR'];
  return selectedLang[key] || key;
}

// ============================================================
// 3. نظام colMap الديناميكي
// ============================================================

/**
 * بناء خريطة الأعمدة من صف العناوين
 * @param {Array} headers - صف العناوين
 * @returns {Object} خريطة { 'اسم العمود': index }
 */
function buildColMap(headers) {
  const colMap = {};
  if (!headers || !Array.isArray(headers)) return colMap;
  headers.forEach((header, index) => {
    if (header) {
      const key = header.toString().trim();
      colMap[key] = index;
    }
  });
  return colMap;
}

/**
 * قراءة ورقة كاملة مع colMap
 * @param {string} sheetName - اسم الورقة
 * @returns {Object} { colMap, data, headers }
 */
function getSheetDataWithColMap(sheetName) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  if (!sheet) {
    console.warn(`⚠️ ورقة "${sheetName}" غير موجودة`);
    return { colMap: {}, data: [], headers: [] };
  }
  
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) {
    return { colMap: {}, data: [], headers: values[0] || [] };
  }
  
  const headers = values[0];
  const colMap = buildColMap(headers);
  const data = values.slice(1);
  
  return { colMap, data, headers };
}

/**
 * قراءة بيانات الرحلات من Main_Operations
 * @returns {Array} مصفوفة من كائنات الرحلات
 */
function getOperationsData() {
  const { colMap, data } = getSheetDataWithColMap('Main_Operations');
  if (!data.length) return [];
  
  return data.map(row => {
    const trip = {};
    Object.keys(colMap).forEach(key => {
      trip[key] = row[colMap[key]] || '';
    });
    return trip;
  });
}

// ============================================================
// 4. نظام الترجمة الذكي (من Lists sheet)
// ============================================================

let translationCache = null;

/**
 * بناء خريطة الترجمة من ورقة Lists
 * @returns {Object} خرائط الترجمة
 */
function buildTranslationCache() {
  if (translationCache) return translationCache;
  
  const { colMap, data } = getSheetDataWithColMap('Lists');
  const cache = {
    locations: new Map(),      // { 'مكة': 'Makkah' }
    agents: new Map(),         // { 'أحمد': 'Ahmed' }
    umrahCompanies: new Map(), // { 'الرحمة': 'Al-Rahma' }
    transportCompanies: new Map() // { 'النقل الآمن': 'Safe Transport' }
  };
  
  data.forEach(row => {
    // المواقع
    const locationAr = row[colMap['Locations']];
    const locationEn = row[colMap['Location_Name_EN']];
    if (locationAr && locationEn) {
      cache.locations.set(locationAr.toString().trim(), locationEn.toString().trim());
    }
    
    // الوكلاء (Agents بالإنجليزية، Agents_AR بالعربية)
    const agentEn = row[colMap['Agents']];
    const agentAr = row[colMap['Agents_AR']];
    if (agentEn && agentAr) {
      cache.agents.set(agentAr.toString().trim(), agentEn.toString().trim());
    }
    
    // شركات العمرة
    const umrahAr = row[colMap['Umrah_Companies']];
    const umrahEn = row[colMap['Umrah_Company_EN']];
    if (umrahAr && umrahEn) {
      cache.umrahCompanies.set(umrahAr.toString().trim(), umrahEn.toString().trim());
    }
    
    // شركات النقل
    const transportAr = row[colMap['Transport_Companies']];
    const transportEn = row[colMap['Transport_Companies_EN']];
    if (transportAr && transportEn) {
      cache.transportCompanies.set(transportAr.toString().trim(), transportEn.toString().trim());
    }
  });
  
  translationCache = cache;
  return cache;
}

/**
 * دالة ترجمة ذكية - تبحث في جميع الخرائط
 * @param {string} text - النص المراد ترجمته
 * @param {string} targetLang - اللغة المستهدفة (AR, EN, BN, UR)
 * @returns {string} النص المترجم أو الأصلي
 */
function smartTranslate(text, targetLang) {
    if (!text) return '';
    
    // ✅ إذا كانت اللغة عربية أو أردو، نرجع النص الأصلي
    if (targetLang === 'AR' || targetLang === 'UR') {
        return text;
    }
    
    var cache = buildTranslationCache();
    var trimmedText = text.toString().trim();
    
    // ✅ البحث في جميع الخرائط (للبنغالية والإنجليزية)
    var maps = [cache.locations, cache.agents, cache.umrahCompanies, cache.transportCompanies];
    for (var i = 0; i < maps.length; i++) {
        if (maps[i].has(trimmedText)) {
            var translated = maps[i].get(trimmedText);
            // ✅ البنغالية تعرض الترجمة الإنجليزية (لأنها مفهومة عالمياً)
            if (targetLang === 'BN') {
                return translated;
            }
            return translated;
        }
    }
    
    return text;
}

// ============================================================
// 5. نظام المستخدمين (User System)
// ============================================================

/**
 * جلب بيانات المستخدم الحالي
 * @returns {Object|null} بيانات المستخدم أو null
 */
function getSystemUserConfig() {
    try {
        // ✅ الطريقة الجديدة: قراءة من LocalStorage عبر واجهة المستخدم
        // هذه الدالة ستُستدعى من الـ HTML مباشرة
        
        // إذا كنا في بيئة الخادم، نستخدم طريقة بديلة
        var email = Session.getActiveUser().getEmail();
        
        // ✅ إذا كان البريد هو حساب الخادم، نحاول البحث في Users
        // ولكن نعطي الأولوية للبريد المخزن في LocalStorage
        
        var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
        if (!sheet) return getDefaultUser();
        
        var values = sheet.getDataRange().getValues();
        if (values.length < 2) return getDefaultUser();
        
        var headers = values[0];
        var colMap = {};
        headers.forEach(function(h, i) {
            if (h) colMap[h.toString().trim()] = i;
        });
        
        // ✅ البحث عن المستخدم بالبريد الإلكتروني (حتى لو كان حساب الخادم)
        for (var i = 1; i < values.length; i++) {
            var rowEmail = values[i][colMap['Email']];
            if (rowEmail && rowEmail.toString().trim() === email) {
                return {
                    name: values[i][colMap['Name']] || 'إدارة التشغيل',
                    name_en: values[i][colMap['Name_EN']] || 'Operations Management',
                    company: values[i][colMap['Company_Name']] || 'SkyTouch',
                    company_en: values[i][colMap['Company_Name_EN']] || 'SkyTouch',
                    phone: values[i][colMap['phone']] || '',
                    role: values[i][colMap['Role']] || '',
                    email: email
                };
            }
        }
        
        return getDefaultUser();
        
    } catch(e) {
        Logger.log('❌ Error in getSystemUserConfig: ' + e.toString());
        return getDefaultUser();
    }
}

function getDefaultUser() {
    return {
        name: 'إدارة التشغيل',
        name_en: 'Operations Management',
        company: 'SkyTouch',
        company_en: 'SkyTouch',
        phone: '',
        role: ''
    };
}

// ✅ دالة جديدة: جلب بيانات المستخدم من LocalStorage عبر الخادم
function getUserFromLocalStorage(email) {
    if (!email) return getDefaultUser();
    
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Users');
    if (!sheet) return getDefaultUser();
    
    var values = sheet.getDataRange().getValues();
    if (values.length < 2) return getDefaultUser();
    
    var headers = values[0];
    var colMap = {};
    headers.forEach(function(h, i) {
        if (h) colMap[h.toString().trim()] = i;
    });
    
    for (var i = 1; i < values.length; i++) {
        var rowEmail = values[i][colMap['Email']];
        if (rowEmail && rowEmail.toString().trim() === email) {
            return {
                name: values[i][colMap['Name']] || 'إدارة التشغيل',
                name_en: values[i][colMap['Name_EN']] || 'Operations Management',
                company: values[i][colMap['Company_Name']] || 'SkyTouch',
                company_en: values[i][colMap['Company_Name_EN']] || 'SkyTouch',
                phone: values[i][colMap['phone']] || '',
                role: values[i][colMap['Role']] || '',
                email: email
            };
        }
    }
    
    return getDefaultUser();
}

function getFormattedMessageWithUser(selectedTrips, lang, templateId, userContext) {
    try {
        if (!selectedTrips || !selectedTrips.length) return '';
        
        var langKey = lang ? lang.toUpperCase() : 'AR';
        var template = templateId || 'operations';
        
        // ✅ استخدام بيانات المستخدم من الـ HTML
        var user = userContext || getSystemUserConfig();
        
        var message = '';
        if (selectedTrips.length === 1) {
            message = generateSingleMessage(selectedTrips[0], langKey, template, user);
        } else {
            message = generateMultipleMessage(selectedTrips, langKey, template, user);
        }
        
        return message;
        
    } catch (e) {
        Logger.log('❌ Error in getFormattedMessageWithUser: ' + e.toString());
        return '⚠️ حدث خطأ في بناء الرسالة: ' + e.message;
    }
}

// تحديث generateSingleMessage و generateMultipleMessage لاستقبال user
function generateSingleMessage(trip, lang, templateId) {
    var template = getTemplateInfo(templateId);
    var L = LANG_DICT[lang.toUpperCase()] || LANG_DICT['AR'];
    
    // ✅ جلب المستخدم من localStorage عبر userContext
    var user = getSystemUserConfig();
    var userName = (lang === 'AR' || lang === 'UR') ? user.name : user.name_en;
    var companyName = (lang === 'AR' || lang === 'UR') ? user.company : user.company_en;
    
    // ... باقي الكود
}
// ============================================================
// 6. نظام تفضيلات المستخدم (PropertiesService)
// ============================================================

/**
 * حفظ تفضيلات المستخدم
 * @param {string} lang - اللغة المفضلة
 * @param {string} template - القالب المفضل
 */
function saveUserPreferences(lang, template) {
  try {
    const email = Session.getActiveUser().getEmail();
    if (!email) return;
    
    const properties = PropertiesService.getUserProperties();
    properties.setProperty('preferred_lang', lang);
    properties.setProperty('preferred_template', template);
  } catch (e) {
    console.error('❌ خطأ في saveUserPreferences:', e);
  }
}

/**
 * جلب تفضيلات المستخدم
 * @returns {Object} { lang, template }
 */
function getUserPreferences() {
  try {
    const properties = PropertiesService.getUserProperties();
    const lang = properties.getProperty('preferred_lang') || 'AR';
    const template = properties.getProperty('preferred_template') || 'operations';
    return { lang, template };
  } catch (e) {
    return { lang: 'AR', template: 'operations' };
  }
}

// ============================================================
// 7. محرك بناء الرسائل (مع دعم القوالب)
// ============================================================

/**
 * تعريف القوالب المتاحة
 */
const TEMPLATES = {
  operations: {
    id: 'operations',
    label: { AR: 'تشغيل', EN: 'Operations', BN: 'অপারেশন', UR: 'آپریشن' },
    icon: '📋',
    fields: [
      'Operation_Number', 'Date', 'From', 'To', 'Vehicle_Arrival_Time',
      'Flight_Number_Time', 'Umrah_Company', 'Transport_Company',
      'Group_Number', 'Pax_Count', 'Group_Leader_Mobile', 'Notes'
    ],
    order: ['Operation_Number', 'Date', 'From', 'To', 'Vehicle_Arrival_Time',
            'Flight_Number_Time', 'Umrah_Company', 'Transport_Company',
            'Group_Number', 'Pax_Count', 'Group_Leader_Mobile', 'Notes']
  },
  driver: {
    id: 'driver',
    label: { AR: 'سائق', EN: 'Driver', BN: 'ড্রাইভার', UR: 'ڈرائیور' },
    icon: '🚐',
    fields: [
      'Operation_Number', 'Date', 'From', 'To', 'Vehicle_Arrival_Time',
      'Flight_Number_Time', 'Main_Driver', 'Plate_Number', 'Notes'
    ],
    order: ['Operation_Number', 'Date', 'From', 'To', 'Vehicle_Arrival_Time',
      'Flight_Number_Time', 'Main_Driver', 'Plate_Number', 'Notes']
  },
  agent: {
    id: 'agent',
    label: { AR: 'وكيل', EN: 'Agent', BN: 'এজেন্ট', UR: 'ایجنٹ' },
    icon: '🤝',
    fields: [
      'Operation_Number', 'Date', 'From', 'To', 'Vehicle_Arrival_Time',
      'Flight_Number_Time', 'Foreign_Agent', 'Group_Number',
      'Pax_Count', 'Group_Leader_Mobile', 'Notes'
    ],
    order: ['Operation_Number', 'Date', 'From', 'To', 'Vehicle_Arrival_Time',
      'Flight_Number_Time', 'Foreign_Agent', 'Group_Number',
      'Pax_Count', 'Group_Leader_Mobile', 'Notes']
  },
  umrah: {
    id: 'umrah',
    label: { AR: 'عمرة', EN: 'Umrah', BN: 'ওমরাহ', UR: 'عمرہ' },
    icon: '🕋',
    fields: [
      'Operation_Number', 'Date', 'From', 'To', 'Vehicle_Arrival_Time',
      'Umrah_Company', 'Group_Number', 'Pax_Count', 
      'Group_Leader_Mobile', 'Vehicle_Type', 'Notes'
    ],
    order: ['Operation_Number', 'Date', 'From', 'To', 'Vehicle_Arrival_Time',
            'Umrah_Company', 'Group_Number', 'Pax_Count',
            'Group_Leader_Mobile', 'Vehicle_Type', 'Notes']
  },
  transport: {
    id: 'transport',
    label: { AR: 'نقل', EN: 'Transport', BN: 'পরিবহন', UR: 'ٹرانسپورٹ' },
    icon: '🚍',
    fields: [
      'Operation_Number', 'Date', 'From', 'To', 'Vehicle_Arrival_Time',
      'Transport_Company', 'Main_Driver', 'Plate_Number',
      'Vehicle_Type', 'Group_Number', 'Pax_Count', 'Notes'
    ],
    order: ['Operation_Number', 'Date', 'From', 'To', 'Vehicle_Arrival_Time',
            'Transport_Company', 'Main_Driver', 'Plate_Number',
            'Vehicle_Type', 'Group_Number', 'Pax_Count', 'Notes']
  }
};

/**
 * الحصول على قائمة القوالب المتاحة
 * @returns {Array} مصفوفة من معرفات القوالب
 */
function getAvailableTemplates() {
  return Object.keys(TEMPLATES);
}

/**
 * الحصول على معلومات قالب معين
 * @param {string} templateId - معرف القالب
 * @returns {Object} معلومات القالب
 */
function getTemplateInfo(templateId) {
  return TEMPLATES[templateId] || TEMPLATES['operations'];
}

/**
 * بناء رسالة واحدة (لرحلة واحدة)
 * @param {Object} trip - بيانات الرحلة
 * @param {string} lang - اللغة (AR, EN, BN, UR)
 * @param {string} templateId - معرف القالب
 * @returns {string} الرسالة المنسقة
 */
function generateSingleMessage(trip, lang, templateId) {
  const template = getTemplateInfo(templateId);
  const L = LANG_DICT[lang.toUpperCase()] || LANG_DICT['AR'];
  
  let msg = '';
  
  // الترويسة
  msg += `${L.headerTitle}\n\n`;
  
  // إضافة التاريخ إذا كان موجوداً
  if (trip.Date) {
    msg += `📅 ${L.date}: ${trip.Date}\n`;
  }
  
  // إضافة رقم التشغيل
  if (trip.Operation_Number) {
    msg += `🚐 ${L.opNo}: ${trip.Operation_Number}\n`;
  }
  
  // المسار (مع الترجمة)
  const from = trip.From || '';
  const to = trip.To || '';
  if (from || to) {
    const fromText = smartTranslate(from, lang);
    const toText = smartTranslate(to, lang);
    msg += `📍 ${L.from}: ${fromText} → ${L.to}: ${toText}\n`;
  }
  
  // الحقول المتبقية حسب القالب
  const fieldMap = {
    'Vehicle_Arrival_Time': { label: L.arrival, icon: '🕐' },
    'Flight_Number_Time': { label: L.flightInfo, icon: '✈️' },
    'Umrah_Company': { label: L.umrahCo, icon: '🕋' },
    'Transport_Company': { label: L.transportCo, icon: '🚍' },
    'Foreign_Agent': { label: L.agent, icon: '🤝' },
    'Group_Number': { label: L.groupNo, icon: '👥' },
    'Pax_Count': { label: L.paxCount, icon: '🧍' },
    'Group_Leader_Mobile': { label: L.groupLeader, icon: '👮' },
    'Main_Driver': { label: L.driver, icon: '👤' },
    'Plate_Number': { label: L.plateNo, icon: '🚗' },
    'Vehicle_Type': { label: L.vehicleType, icon: '🚌' },
    'Notes': { label: L.notes, icon: '📝' }
  };
  
  // إضافة الحقول حسب ترتيب القالب
  template.order.forEach(field => {
    if (field === 'Operation_Number' || field === 'Date' || field === 'From' || field === 'To') {
      return; // تمت معالجتها بالفعل
    }
    
    const value = trip[field];
    if (!value) return; // تخطي الحقول الفارغة
    
    const info = fieldMap[field];
    if (!info) return;
    
    let displayValue = value;
    // ترجمة بعض الحقول
    if (['Umrah_Company', 'Transport_Company', 'Foreign_Agent'].includes(field)) {
      displayValue = smartTranslate(value, lang);
    }
    
    // معالجة خاصة للسائق (سطرين)
    if (field === 'Main_Driver') {
      const lines = value.split('\n');
      if (lines[0]) msg += `${info.icon} ${info.label}: ${lines[0]}\n`;
      if (lines[1]) msg += `📱 ${lines[1]}\n`;
    } else {
      msg += `${info.icon} ${info.label}: ${displayValue}\n`;
    }
  });
  
  // التوقيع
  const user = getSystemUserConfig();
  const userName = (lang === 'AR' || lang === 'UR') ? user.name : user.name_en;
  const companyName = (lang === 'AR' || lang === 'UR') ? user.company : user.company_en;
  
  msg += `\n${L.wish}\n`;
  msg += `—\n${userName} | ${companyName}`;
  
  return msg;
}

/**
 * بناء رسالة متعددة (لعدة رحلات)
 * @param {Array} trips - مصفوفة من بيانات الرحلات
 * @param {string} lang - اللغة
 * @param {string} templateId - معرف القالب
 * @returns {string} الرسالة المنسقة
 */
function generateMultipleMessage(trips, lang, templateId) {
  if (!trips || !trips.length) return '';
  
  const L = LANG_DICT[lang.toUpperCase()] || LANG_DICT['AR'];
  const template = getTemplateInfo(templateId);
  
  // ترتيب الرحلات حسب التاريخ ووقت الحضور
  const sortedTrips = [...trips].sort((a, b) => {
    const dateA = a.Date || '';
    const dateB = b.Date || '';
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    return (a.Vehicle_Arrival_Time || '').localeCompare(b.Vehicle_Arrival_Time || '');
  });
  
  // استخراج التواريخ الفريدة
  const dates = [...new Set(sortedTrips.map(t => t.Date).filter(Boolean))];
  
  let msg = '';
  
  // الترويسة
  msg += `${L.headerTitle}\n\n`;
  
  if (dates.length === 1) {
    msg += `📅 ${L.date}: ${dates[0]}\n`;
    msg += `🔢 ${L.total}: ${sortedTrips.length}\n`;
    msg += `------------------\n\n`;
  } else {
    msg += `🔢 ${L.totalAll}: ${sortedTrips.length}\n`;
    msg += `${L.multiDateNote}\n`;
    msg += `------------------\n\n`;
  }
  
  // إضافة كل رحلة
  sortedTrips.forEach((trip, index) => {
    if (dates.length > 1 && trip.Date) {
      msg += `📅 ${trip.Date}\n`;
    }
    
    // استخدام generateSingleMessage لكل رحلة (بدون الترويسة والتوقيع)
    const singleMsg = generateSingleMessage(trip, lang, templateId);
    // إزالة الترويسة والتوقيع من الرسالة الفردية
    const lines = singleMsg.split('\n');
    const startIndex = lines.findIndex(line => line.includes('🚐') || line.includes(L.opNo || 'Operation'));
    const endIndex = lines.findIndex(line => line.includes(L.wish) || line.includes('—'));
    
    let tripBody = '';
    if (startIndex !== -1 && endIndex !== -1) {
      tripBody = lines.slice(startIndex, endIndex).join('\n');
    } else {
      tripBody = singleMsg;
    }
    
    msg += tripBody;
    msg += `\n------------------\n`;
  });
  
  // التوقيع
  const user = getSystemUserConfig();
  const userName = (lang === 'AR' || lang === 'UR') ? user.name : user.name_en;
  const companyName = (lang === 'AR' || lang === 'UR') ? user.company : user.company_en;
  
  msg += `\n${L.wish}\n`;
  msg += `—\n${userName} | ${companyName}`;
  
  return msg;
}

// ============================================================
// 8. دوال الربط مع UI
// ============================================================

/**
 * الدالة الرئيسية - تستدعيها واجهة المستخدم
 * @param {Array} selectedTrips - مصفوفة من بيانات الرحلات المختارة
 * @param {string} lang - اللغة (AR, EN, BN, UR)
 * @param {string} templateId - معرف القالب
 * @returns {string} الرسالة النهائية
 */
function getFormattedMessage(selectedTrips, lang, templateId) {
  try {
    if (!selectedTrips || !selectedTrips.length) {
      return '';
    }
    
    const langKey = lang ? lang.toUpperCase() : 'AR';
    const template = templateId || 'operations';
    
    if (selectedTrips.length === 1) {
      return generateSingleMessage(selectedTrips[0], langKey, template);
    } else {
      return generateMultipleMessage(selectedTrips, langKey, template);
    }
  } catch (e) {
    console.error('❌ خطأ في getFormattedMessage:', e);
    return '⚠️ حدث خطأ في بناء الرسالة: ' + e.message;
  }
}

/**
 * جلب بيانات الرحلة من Main_Operations
 * @param {number} index - رقم الصف
 * @returns {Object} بيانات الرحلة
 */
function getTripByIndex(index) {
  try {
    const operations = getOperationsData();
    return operations[index] || null;
  } catch (e) {
    console.error('❌ خطأ في getTripByIndex:', e);
    return null;
  }
}

// ============================================================
// 9. دوال مساعدة للـ UI
// ============================================================

/**
 * جلب جميع بيانات الرحلات (للواجهة)
 * @returns {Array} مصفوفة من كائنات الرحلات
 */
function getAllTrips() {
  return getOperationsData();
}

/**
 * فلترة الرحلات حسب التاريخ
 * @param {Array} trips - مصفوفة الرحلات
 * @param {string} date - التاريخ المطلوب
 * @returns {Array} الرحلات المفلترة
 */
function filterTripsByDate(trips, date) {
  if (!date) return trips;
  return trips.filter(trip => {
    const tripDate = trip.Date || '';
    return tripDate.trim() === date.trim();
  });
}

/**
 * البحث في الرحلات
 * @param {Array} trips - مصفوفة الرحلات
 * @param {string} searchTerm - كلمة البحث
 * @returns {Array} الرحلات المطابقة
 */
function searchTrips(trips, searchTerm) {
  if (!searchTerm) return trips;
  const term = searchTerm.toLowerCase().trim();
  return trips.filter(trip => {
    const searchable = [
      trip.Operation_Number,
      trip.Main_Driver,
      trip.Group_Number,
      trip.Foreign_Agent,
      trip.Group_Leader_Mobile,
      trip.Flight_Number_Time
    ].join(' ').toLowerCase();
    return searchable.includes(term);
  });
}

/**
 * فلترة الرحلات حسب الحقول
 * @param {Array} trips - مصفوفة الرحلات
 * @param {Object} filters - { from, to, transport, umrah, date }
 * @returns {Array} الرحلات المفلترة
 */
function filterTrips(trips, filters) {
  let result = [...trips];
  
  if (filters.from) {
    result = result.filter(t => t.From === filters.from);
  }
  if (filters.to) {
    result = result.filter(t => t.To === filters.to);
  }
  if (filters.transport) {
    result = result.filter(t => t.Transport_Company === filters.transport);
  }
  if (filters.umrah) {
    result = result.filter(t => t.Umrah_Company === filters.umrah);
  }
  if (filters.date) {
    result = filterTripsByDate(result, filters.date);
  }
  if (filters.search) {
    result = searchTrips(result, filters.search);
  }
  
  return result;
}

// ============================================================
// 10. دوال خاصة بـ WhatsApp Driver
// ============================================================

/**
 * استخراج رقم السائق من حقل Main_Driver
 * @param {Object} trip - بيانات الرحلة
 * @returns {string|null} رقم الجوال أو null
 */
function extractDriverPhone(trip) {
  if (!trip || !trip.Main_Driver) return null;
  const lines = trip.Main_Driver.toString().split('\n');
  return lines[1] || null;
}

/**
 * استخراج اسم السائق من حقل Main_Driver
 * @param {Object} trip - بيانات الرحلة
 * @returns {string} اسم السائق
 */
function extractDriverName(trip) {
  if (!trip || !trip.Main_Driver) return '';
  const lines = trip.Main_Driver.toString().split('\n');
  return lines[0] || '';
}

/**
 * بناء رابط واتساب للسائق
 * @param {Object} trip - بيانات الرحلة
 * @param {string} lang - اللغة
 * @param {string} templateId - معرف القالب
 * @returns {string|null} رابط واتساب أو null إذا لم يوجد رقم
 */
function buildDriverWhatsAppLink(trip, lang, templateId) {
  const phone = extractDriverPhone(trip);
  if (!phone) return null;
  
  // تنظيف الرقم
  const cleanPhone = phone.replace(/[^0-9+]/g, '');
  
  // بناء الرسالة
  const message = generateSingleMessage(trip, lang, 'driver');
  
  // بناء الرابط
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}
function getCurrentUserEmail() {
    return Session.getActiveUser().getEmail();
}
// ============================================================
// ✅ بعد دالة getCurrentUserEmail()، أضف هذا الكود
// ============================================================

// ============================================================
// 🆕 نظام القوالب المرن (الإصدار 2.0) - للرحلات المتعددة
// ============================================================

/**
 * ✅ بناء رسالة متعددة الرحلات باستخدام القوالب الجديدة
 * تدعم: عرض التاريخ مرة واحدة أو لكل رحلة حسب التواريخ
 */
function renderMultipleTemplate(trips, lang, templateId, userContext, selectedFields) {
    try {
        if (!trips || !trips.length) return '';
        
        if (!selectedFields) {
            selectedFields = [];
        }
        
        if (!templateId) {
            templateId = 'internal_notification';
        }
        
        var template = TEMPLATES_V2[templateId];
        if (!template) {
            template = TEMPLATES_V2['internal_notification'];
            if (!template) {
                return '⚠️ القالب غير موجود: ' + templateId;
            }
        }
        
        var L = LANG_DICT[lang.toUpperCase()] || LANG_DICT['AR'];
        var user = userContext || getSystemUserConfig();
        
        var userName = '';
        var companyName = '';
        
        if (user) {
            if (lang === 'AR' || lang === 'UR') {
                userName = user.name || 'إدارة التشغيل';
                companyName = user.company || 'SkyTouch';
            } else {
                userName = user.name_en || 'Operations Management';
                companyName = user.company_en || 'SkyTouch';
            }
        } else {
            userName = (lang === 'AR' || lang === 'UR') ? 'إدارة التشغيل' : 'Operations Management';
            companyName = 'SkyTouch';
        }
        
        var sortedTrips = trips.slice().sort(function(a, b) {
            var dateA = a.Date || '';
            var dateB = b.Date || '';
            if (dateA !== dateB) return dateA.localeCompare(dateB);
            return (a.Vehicle_Arrival_Time || '').localeCompare(b.Vehicle_Arrival_Time || '');
        });
        
        var dates = [];
        sortedTrips.forEach(function(t) {
            if (t.Date && dates.indexOf(t.Date) === -1) {
                dates.push(t.Date);
            }
        });
        var hasMultipleDates = dates.length > 1;
        
        var msg = '';
        
        var headerTitle = template.header.title[lang] || template.header.title['AR'];
        msg += template.icon + ' ' + headerTitle + ' | ' + companyName + '\n';
        msg += '━━━━━━\n\n';
        
        if (template.summary) {
            var summaryTitle = template.summary.title[lang] || template.summary.title['AR'];
            msg += summaryTitle + '\n';
            msg += '───────\n';
            
            if (!hasMultipleDates && dates.length === 1) {
                msg += '📅 ' + getText('date', lang) + ': ' + dates[0] + '\n';
            } else if (hasMultipleDates) {
                msg += '⚠️ ' + getText('multiDateNote', lang) + '\n';
            }
            msg += '🔢 ' + getText('total', lang) + ': ' + sortedTrips.length + '\n';
            msg += '--------\n\n';
        }
        
        sortedTrips.forEach(function(trip, tripIndex) {
            if (tripIndex > 0) {
                msg += '\n━━━━━━━━\n\n';
            }
            
            msg += '🔹 ' + getText('opNo', lang) + ': ' + (trip.Operation_Number || '---') + '\n';
            if (hasMultipleDates && trip.Date) {
                msg += '📅 ' + getText('date', lang) + ': ' + trip.Date + '\n';
            }
            msg += '\n';
            
            // ✅ عرض الحقول من sections
            if (template.sections) {
                template.sections.forEach(function(section) {
                    if (section.fields) {
                        section.fields.forEach(function(fieldConfig) {
                            var key = typeof fieldConfig === 'string' ? fieldConfig : fieldConfig.key;
                            var value = trip[key];
                            
                            if (!value || value.toString().trim() === '') return;
                            
                            var icon = fieldConfig.icon || getFieldIconForTemplate(key, templateId);
                            var label = getFieldLabel(key, lang);
                            var displayValue = shouldTranslateField(key) ? smartTranslate(value, lang) : value;
                            
                            if (key === 'Main_Driver' || key === 'Group_Leader_Mobile') {
                                var fullValue = value.toString().trim();
                                var phoneMatch = fullValue.match(/(\+?\d[\d\s\-]{5,})/);
                                var name = fullValue;
                                var phone = '';
                                
                                if (phoneMatch) {
                                    phone = phoneMatch[0].trim();
                                    name = fullValue.replace(phoneMatch[0], '').trim();
                                }
                                
                                var lines = fullValue.split('\n');
                                if (lines.length >= 2) {
                                    name = lines[0].trim();
                                    phone = lines[1].trim();
                                }
                                
                                if (name && name !== '' && name !== phone) {
                                    msg += icon + ' ' + label + ': ' + name + '\n';
                                }
                                if (phone && phone !== '' && phone !== name) {
                                    msg += '📱 ' + phone + '\n';
                                }
                                return;
                            }
                            
                            msg += icon + ' ' + label + ': ' + displayValue + '\n';
                        });
                    }
                });
            }
        });
        
        msg += '\n━━━━━━━\n\n';
        
        if (template.instructions) {
            var instructionText = template.instructions[lang] || template.instructions['AR'];
            msg += '💡 ' + instructionText + '\n\n';
        }
        
        if (template.closing) {
            var closingText = template.closing[lang] || template.closing['AR'];
            msg += closingText + '\n';
            msg += '─\n';
            msg += userName + ' | ' + companyName;
        } else {
            msg += getText('wish', lang) + '،،\n';
            msg += '─\n';
            msg += userName + ' | ' + companyName;
        }
        
        return msg;
        
    } catch (e) {
        Logger.log('❌ Error in renderMultipleTemplate: ' + e.toString());
        return '⚠️ حدث خطأ في بناء الرسالة: ' + e.message;
    }
}

/**
 * ✅ بناء رسالة لرحلة واحدة باستخدام القوالب الجديدة
 */
function renderTemplate(trip, lang, templateId, userContext, selectedFields) {
    try {
        if (!trip) return '';
        
        // ✅ استخدام TEMPLATES_V2 (وليس TEMPLATES)
        var template = TEMPLATES_V2[templateId];
        if (!template) {
            template = TEMPLATES_V2['internal_notification'];
            if (!template) {
                return '⚠️ القالب غير موجود: ' + templateId;
            }
        }
        
        var L = LANG_DICT[lang.toUpperCase()] || LANG_DICT['AR'];
        var user = userContext || getSystemUserConfig();
        
        var userName = '';
        var companyName = '';
        
        if (user) {
            if (lang === 'AR' || lang === 'UR') {
                userName = user.name || 'إدارة التشغيل';
                companyName = user.company || 'SkyTouch';
            } else {
                userName = user.name_en || 'Operations Management';
                companyName = user.company_en || 'SkyTouch';
            }
        } else {
            userName = (lang === 'AR' || lang === 'UR') ? 'إدارة التشغيل' : 'Operations Management';
            companyName = 'SkyTouch';
        }
        
        if (!selectedFields) {
            selectedFields = [];
        }
        
        var msg = '';
        
        // 1. الترويسة
        var headerTitle = template.header ? (template.header.title[lang] || template.header.title['AR']) : '';
        msg += template.icon + ' ' + headerTitle + ' | ' + companyName + '\n';
        msg += '━━━━━━━━\n\n';
        
        // 2. رقم التشغيل والتاريخ
        msg += '🔹 ' + getText('opNo', lang) + ': ' + (trip.Operation_Number || '---') + '\n';
        if (trip.Date) {
            msg += '📅 ' + getText('date', lang) + ': ' + trip.Date + '\n';
        }
        msg += '\n';
        
        // ✅ 3. عرض الحقول من sections
        if (template.sections) {
            template.sections.forEach(function(section) {
                if (section.fields) {
                    section.fields.forEach(function(fieldConfig) {
                        var key = typeof fieldConfig === 'string' ? fieldConfig : fieldConfig.key;
                        var value = trip[key];
                        
                        // تخطي الحقول الفارغة
                        if (!value || value.toString().trim() === '') return;
                        
                        // ✅ إخفاء السائق في قالب السائق (إذا أردت)
                        // if (templateId === 'driver_v2' && key === 'Main_Driver') return;
                        // if (templateId === 'groupleader_v2' && key === 'Group_Leader_Mobile') return;
                        
                        var icon = fieldConfig.icon || getFieldIconForTemplate(key, templateId);
                        var label = getFieldLabel(key, lang);
                        var displayValue = shouldTranslateField(key) ? smartTranslate(value, lang) : value;
                        
                        // معالجة خاصة للسائق والمشرف (اسم + رقم)
                        if (key === 'Main_Driver' || key === 'Group_Leader_Mobile') {
                            var fullValue = value.toString().trim();
                            var phoneMatch = fullValue.match(/(\+?\d[\d\s\-]{5,})/);
                            var name = fullValue;
                            var phone = '';
                            
                            if (phoneMatch) {
                                phone = phoneMatch[0].trim();
                                name = fullValue.replace(phoneMatch[0], '').trim();
                            }
                            
                            var lines = fullValue.split('\n');
                            if (lines.length >= 2) {
                                name = lines[0].trim();
                                phone = lines[1].trim();
                            }
                            
                            if (name && name !== '' && name !== phone) {
                                msg += icon + ' ' + label + ': ' + name + '\n';
                            }
                            if (phone && phone !== '' && phone !== name) {
                                msg += '📱 ' + phone + '\n';
                            }
                            return;
                        }
                        
                        msg += icon + ' ' + label + ': ' + displayValue + '\n';
                    });
                }
            });
        }
        
        // 4. الخط السفلي
        msg += '\n━━━━━━━━\n\n';
        
        // 5. التعليمات
        if (template.instructions) {
            var instructionText = template.instructions[lang] || template.instructions['AR'];
            msg += '💡 ' + instructionText + '\n\n';
        }
        
        // 6. الخاتمة والتوقيع
        if (template.closing) {
            var closingText = template.closing[lang] || template.closing['AR'];
            msg += closingText + '\n';
            msg += '─\n';
            msg += userName + ' | ' + companyName;
        } else {
            msg += getText('wish', lang) + '،،\n';
            msg += '─\n';
            msg += userName + ' | ' + companyName;
        }
        
        return msg;
        
    } catch (e) {
        Logger.log('❌ Error in renderTemplate: ' + e.toString());
        return '⚠️ حدث خطأ في بناء الرسالة: ' + e.message;
    }
}

// ✅ دالة مساعدة: جلب الأيقونة المناسبة للحقل حسب القالب
function getFieldIconForTemplate(field, templateId) {
    var icons = {
        'From': '🚩',
        'To': '🏁',
        'Buses_Needed': (templateId === 'small_vehicle') ? '🚗' : '🚌',
        'Foreign_Agent': '🤝',
        'Group_Number': '👥',
        'Pax_Count': '🧍',
        'Group_Leader_Mobile': '📱',
        'Umrah_Company': '🕋',
        'Transport_Company': '🏢',
        'Main_Driver': '👤',
        'Plate_Number': '🚛',
        'Notes': '📝',
        'Vehicle_Arrival_Time': '⏰',
        'Flight_Number_Time': '✈️',
        'Operation_Number': '🔢',
        'Date': '📅'
    };
    return icons[field] || '📌';
}
// ============================================================
// ✅ نهاية الكود الجديد
// ============================================================
/**
 * ✅ دالة مبسطة لبناء الرسالة مع بيانات المستخدم من الـ HTML
 */
/**
 * ✅ دالة مبسطة لبناء الرسالة مع بيانات المستخدم من الـ HTML
 * تدعم: الترجمة الذكية + القوالب
 */
function getFormattedMessageSimple(selectedTrips, lang, templateId, userContext) {
    try {
        if (!selectedTrips || !selectedTrips.length) {
            return '';
        }
        
        var langKey = lang ? lang.toUpperCase() : 'AR';
        var template = getTemplateInfo(templateId || 'operations');
        var L = LANG_DICT[langKey] || LANG_DICT['AR'];
        
        // ✅ استخدام اسم المستخدم من الـ HTML
        var userName = userContext && userContext.name ? userContext.name : 'إدارة التشغيل';
        var companyName = userContext && userContext.company ? userContext.company : 'SkyTouch';
        
        // بناء الرسالة
        var msg = '';
        
        // الترويسة
        msg += L.headerTitle + '\n\n';
        
        // ترتيب الرحلات
        var sortedTrips = selectedTrips.slice().sort(function(a, b) {
            var dateA = a.Date || '';
            var dateB = b.Date || '';
            if (dateA !== dateB) return dateA.localeCompare(dateB);
            return (a.Vehicle_Arrival_Time || '').localeCompare(b.Vehicle_Arrival_Time || '');
        });
        
        // استخراج التواريخ الفريدة
        var dates = [];
        sortedTrips.forEach(function(t) {
            if (t.Date && dates.indexOf(t.Date) === -1) {
                dates.push(t.Date);
            }
        });
        
        if (dates.length === 1) {
            msg += '📅 ' + L.date + ': ' + dates[0] + '\n';
            msg += '🔢 ' + L.total + ': ' + sortedTrips.length + '\n';
            msg += '------------------\n\n';
        } else {
            msg += '🔢 ' + L.totalAll + ': ' + sortedTrips.length + '\n';
            msg += L.multiDateNote + '\n';
            msg += '------------------\n\n';
        }
        
        // ✅ إضافة كل رحلة حسب القالب المختار
        sortedTrips.forEach(function(trip) {
            if (dates.length > 1 && trip.Date) {
                msg += '📅 ' + trip.Date + '\n';
            }
            
            // ✅ استخدام ترتيب الحقول من القالب
            template.order.forEach(function(field) {
                var value = trip[field];
                if (!value) return; // تخطي الحقول الفارغة
                
                // تعيين التسمية والأيقونة لكل حقل
                var label = '';
                var icon = '';
                
                switch(field) {
                    case 'Operation_Number':
                        label = L.opNo;
                        icon = '🚐';
                        break;
                    case 'Date':
                        label = L.date;
                        icon = '📅';
                        break;
                    case 'From':
                        // ✅ ترجمة اسم الموقع
                        var fromText = smartTranslate(trip.From || '---', langKey);
                        var toText = smartTranslate(trip.To || '---', langKey);
                        msg += '📍 ' + L.from + ': ' + fromText + ' → ' + L.to + ': ' + toText + '\n';
                        return; // نخرج من switch لأننا عالجنا المسار كاملاً
                    case 'To':
                        return; // تمت معالجته مع From
                    case 'Vehicle_Arrival_Time':
                        label = L.arrival;
                        icon = '🕐';
                        break;
                    case 'Flight_Number_Time':
                        label = L.flightInfo;
                        icon = '✈️';
                        break;
                    case 'Umrah_Company':
                        label = L.umrahCo;
                        icon = '🕋';
                        value = smartTranslate(value, langKey); // ✅ ترجمة
                        break;
                    case 'Transport_Company':
                        label = L.transportCo;
                        icon = '🚍';
                        value = smartTranslate(value, langKey); // ✅ ترجمة
                        break;
                    case 'Foreign_Agent':
                        label = L.agent;
                        icon = '🤝';
                        value = smartTranslate(value, langKey); // ✅ ترجمة
                        break;
                    case 'Group_Number':
                        label = L.groupNo;
                        icon = '👥';
                        break;
                    case 'Pax_Count':
                        label = L.paxCount;
                        icon = '🧍';
                        break;
                    case 'Group_Leader_Mobile':
                        label = L.groupLeader;
                        icon = '👮';
                        break;
                    case 'Main_Driver':
                        var driverLines = (value || '').split('\n');
                        var driverName = driverLines[0] || '';
                        var driverPhone = driverLines[1] || '';
                        if (driverName) msg += '👤 ' + L.driver + ': ' + driverName + '\n';
                        if (driverPhone) msg += '📱 ' + driverPhone + '\n';
                        return; // نخرج لأننا عالجنا السائق كاملاً
                    case 'Plate_Number':
                        label = L.plateNo;
                        icon = '🚗';
                        break;
                    case 'Vehicle_Type':
                        label = L.vehicleType;
                        icon = '🚌';
                        break;
                    case 'Buses_Needed':
                        label = L.vehicleType;
                        icon = '🚌';
                        break;
                    case 'Notes':
                        label = L.notes;
                        icon = '📝';
                        break;
                    default:
                        return; // حقل غير معروف
                }
                
                // إضافة الحقل مع التسمية والأيقونة
                if (label) {
                    msg += icon + ' ' + label + ': ' + value + '\n';
                }
            });
            
            msg += '------------------\n';
        });
        
        // ✅ التوقيع باستخدام اسم المستخدم من الـ HTML
        msg += '\n' + L.wish + '\n';
        msg += '—\n' + userName + ' | ' + companyName;
        
        return msg;
        
    } catch (e) {
        Logger.log('❌ Error in getFormattedMessageSimple: ' + e.toString());
        return '⚠️ حدث خطأ في بناء الرسالة: ' + e.message;
    }
}

// ============================================================
// 🆕 نظام القوالب المرن (الإصدار 2.0)
// ============================================================

/**
 * ✅ القوالب الجديدة - قابلة للتوسع
 * كل قالب يحتوي على:
 * - id: معرف فريد
 * - name: اسم القالب (مترجم)
 * - icon: أيقونة
 * - sections: أقسام القالب (كل قسم يحتوي على حقول)
 * - instructions: تعليمات (مترجمة)
 * - footer: توقيع مخصص
 */
const TEMPLATES_V2 = {
    // ✅ قالب الإشعار الداخلي
    internal_notification: {
        id: 'internal_notification',
        name: { AR: 'إشعار داخلي', EN: 'Internal Notification' },
        icon: '📋',
        header: {
            title: { AR: 'إشعار تشغيلي', EN: 'Operations Notification' }
        },
        summary: {
            title: { AR: '📊 ملخص الإشعار', EN: '📊 Notification Summary' }
        },
        sections: [
            {
                fields: [
                    { key: 'Foreign_Agent', icon: '🤝 ' },
                    { key: 'Group_Number', icon: '👥 ' },
                    { key: 'Pax_Count', icon: '🧍 ' },
                    { key: 'Group_Leader_Mobile', icon: '👤 ' },
                    { key: 'From', icon: '📍 ' },
                    { key: 'To', icon: '📍 ' },
                    { key: 'Vehicle_Arrival_Time', icon: '⏰ ' },
                    { key: 'Flight_Number_Time', icon: '✈️ ' },
                    { key: 'Buses_Needed', icon: '🚌 ' },
                    { key: 'Main_Driver', icon: '👤 ' },
                    { key: 'Plate_Number', icon: '🚛 ' },
                    { key: 'Transport_Company', icon: '🏢 ' },
                    { key: 'Notes', icon: '📝 ' }
                ]
            }
        ],
        instructions: {
            AR: 'يرجى متابعة التنفيذ والتواصل مع رؤساء المجموعات لتأكيد الاستلام.',
            EN: 'Please follow up on execution and contact group leaders to confirm receipt.',
            BN: 'অনুগ্রহ করে নির্বাহ পর্যবেক্ষণ করুন এবং নিশ্চিতকরণের জন্য গ্রুপ লিডারদের সাথে যোগাযোগ করুন।',
            UR: 'براہ کرم عملدرآمد کی نگرانی کریں اور تصدیق کے لیے گروپ لیڈروں سے رابطہ کریں۔'
        },
        closing: {
            AR: 'شاكرين ومقدرين تعاونكم.',
            EN: 'Thank you for your cooperation.',
            BN: 'আপনার সহযোগিতার জন্য ধন্যবাদ।',
            UR: 'آپ کے تعاون کے لیے شکریہ۔'
        }
    },
    
    // ✅ قالب عاجل
    urgent: {
        id: 'urgent',
        name: { AR: 'عاجل', EN: 'Urgent' },
        icon: '🚨',
        header: {
            title: { AR: 'عاجل', EN: 'Urgent', BN: 'জরুরি', UR: 'عاجل' }
        },
        urgency: {
            levels: {
                normal: { label: 'عادي', icon: '🟢' },
                important: { label: 'هام', icon: '🟡' },
                urgent: { label: 'عاجل', icon: '🔴' }
            }
        },
        reasons: {
            urgent_trip: { AR: 'طلب فوري', EN: 'Urgent Request' },
            schedule: { AR: 'جدول رحلات', EN: 'Trip Schedule' },
            modification: { AR: 'تعديل/تبديل', EN: 'Modification/Replacement' },
            general: { AR: 'ملاحظة عامة', EN: 'General Note' }
        },
        sections: [
            {
                fields: [
                    { key: 'Buses_Needed', icon: '🚌' },
                    { key: 'Plate_Number', icon: '🚛' },
                    { key: 'Transport_Company', icon: '🏢' },
                    { key: 'Foreign_Agent', icon: '🤝' },
                    { key: 'Group_Number', icon: '👥' },
                    { key: 'Pax_Count', icon: '🧍' },
                    { key: 'Group_Leader_Mobile', icon: '👤' },
                    { key: 'Umrah_Company', icon: '🕋' },
                    { key: 'Notes', icon: '📝' }
                ]
            }
        ],
        instructions: {
            normal: { AR: 'يرجى مراجعة البيانات.', EN: 'Please review the data.', BN: 'অনুগ্রহ করে ডেটা পর্যালোচনা করুন।', UR: 'براہ کرم ڈیٹا کا جائزہ لیں۔' },
            important: { AR: 'يرجى مراجعة الجدول والتأكد من الجاهزية.', EN: 'Please review the schedule and ensure readiness.', BN: 'অনুগ্রহ করে সময়সূচী পর্যালোচনা করুন এবং প্রস্তুতি নিশ্চিত করুন।', UR: 'براہ کرم شیڈول کا جائزہ لیں اور تیاری کو یقینی بنائیں۔' },
            urgent: { AR: 'يرجى التجاوب فوراً.', EN: 'Please respond immediately.', BN: 'অনুগ্রহ করে অবিলম্বে সাড়া দিন।', UR: 'براہ کرم فوری جواب دیں۔' }
        },
        closing: {
            AR: 'شاكرين ومقدرين تعاونكم.',
            EN: 'Thank you for your cooperation.',
            BN: 'আপনার সহযোগিতার জন্য ধন্যবাদ।',
            UR: 'آپ کے تعاون کے لیے شکریہ۔'
        }
    },
    
  // ✅ قالب سائق (driver_v2) - يجب أن يظهر: المسار، الوقت، الملاحظات، رقم المجموعة، الركاب
  driver_v2: {
    id: 'driver_v2',
    name: { AR: 'سائق', EN: 'Driver' },
    icon: '🚐',
    header: {
      title: { AR: 'إسناد رحلة', EN: 'Trip Assignment', BN: 'ভ্রমণ বরাদ্দ', UR: 'سفر کی تفویض' }
    },
    sections: [
      {
        fields: [
          { key: 'From', icon: '📍 ' },
          { key: 'To', icon: '📍 ' },
          { key: 'Vehicle_Arrival_Time', icon: '⏰ ' },
          { key: 'Flight_Number_Time', icon: '✈️ ' },
          { key: 'Foreign_Agent', icon: '🤝 ' },
          { key: 'Group_Number', icon: '👥 ' },
          { key: 'Group_Leader_Mobile', icon: '👤 ' },  // ✅ هذا هو حقل المشرف
          { key: 'Pax_Count', icon: '🧍 ' },
          { key: 'Notes', icon: '📝 ' }
        ]
      }
    ],
    instructions: {
      AR: 'نأمل منكم الالتزام بالمواعيد المحددة والتواصل معنا عند الحاجة.',
      EN: 'Please adhere to the scheduled times and contact us if needed.',
      BN: 'নির্ধারিত সময় মেনে চলুন এবং প্রয়োজন হলে আমাদের সাথে যোগাযোগ করুন।',
      UR: 'براہ کرم مقررہ اوقات پر عمل کریں اور ضرورت پڑنے پر ہم سے رابطہ کریں۔'
    },
    closing: {
      AR: 'شاكرين ومقدرين تعاونكم.',
      EN: 'Thank you for your cooperation.',
      BN: 'আপনার সহযোগিতার জন্য ধন্যবাদ।',
      UR: 'آپ کے تعاون کے لیے شکریہ۔'
    }
  },

  // ✅ قالب رئيس المجموعة (groupleader_v2) - يجب أن يظهر: المسار، الوقت، السائق، اللوحة، الملاحظات
  groupleader_v2: {
    id: 'groupleader_v2',
    name: { AR: 'رئيس المجموعة', EN: 'Group Leader' },
    icon: '👥',
    header: {
      title: { AR: 'إشعار رئيس المجموعة', EN: 'Group Leader Notification', BN: 'গ্রুপ লিডার নোটিফিকেশন', UR: 'گروپ لیڈر نوٹیفکیشن' }
    },
    sections: [
      {
        fields: [
          { key: 'From', icon: '📍 ' },
          { key: 'To', icon: '📍 ' },
          { key: 'Vehicle_Arrival_Time', icon: '⏰ ' },
          { key: 'Flight_Number_Time', icon: '✈️ ' },
          { key: 'Main_Driver', icon: '👤 ' },
          { key: 'Plate_Number', icon: '🚛 ' },
          { key: 'Foreign_Agent', icon: '🤝 ' },
          { key: 'Group_Number', icon: '👥 ' },
          { key: 'Pax_Count', icon: '🧍 ' },
          { key: 'Notes', icon: '📝 ' }
        ]
      }
    ],
    instructions: {
      AR: 'يرجى التأكد من وصول المجموعة في الموعد المحدد والتواصل مع السائق.',
      EN: 'Please ensure the group arrives on time and contact the driver.',
      BN: 'নির্ধারিত সময়ে গ্রুপের আগমন নিশ্চিত করুন এবং ড্রাইভারের সাথে যোগাযোগ করুন।',
      UR: 'براہ کرم مقررہ وقت پر گروپ کی آمد کو یقینی بنائیں اور ڈرائیور سے رابطہ کریں۔'
    },
    closing: {
      AR: 'شاكرين ومقدرين تعاونكم.',
      EN: 'Thank you for your cooperation.',
      BN: 'আপনার সহযোগিতার জন্য ধন্যবাদ।',
      UR: 'آپ کے تعاون کے لیے شکریہ۔'
    }
  }
        ,
        // ✅ قالب طلب سائق (جديد)
    driver_request: {
        id: 'driver_request',
        name: { AR: 'طلب سائق', EN: 'Driver Request', BN: 'ড্রাইভার অনুরোধ', UR: 'ڈرائیور کی درخواست' },
        icon: '👤',
        header: {
            title: { 
                AR: 'طلب سائق عاجل', 
                EN: 'Urgent Driver Request',
                BN: 'জরুরি ড্রাইভার অনুরোধ',
                UR: 'فوری ڈرائیور کی درخواست'
            }
        },
        summary: {
            title: { AR: '📌 طلب سائق', EN: '📌 Driver Request' }
        },
        // ✅ الحقول الثابتة (تظهر دائماً)
        fixed: ['From', 'To', 'Vehicle_Arrival_Time', 'Flight_Number_Time'],
        // ✅ الحقول الاختيارية (قابلة للإزالة)
        optional: [
            { key: 'Foreign_Agent', icon: '🤝', label: 'وكيل' },
            { key: 'Group_Number', icon: '👥', label: 'مجموعة' },
            { key: 'Pax_Count', icon: '🧍', label: 'ركاب' },
            { key: 'Group_Leader_Mobile', icon: '📱', label: 'مشرف' },
            { key: 'Umrah_Company', icon: '🕋', label: 'عمرة' },
            { key: 'Transport_Company', icon: '🏢', label: 'نقل' },
            { key: 'Buses_Needed', icon: '🚌', label: 'مركبة' },
            { key: 'Main_Driver', icon: '👤', label: 'سائق' },
            { key: 'Plate_Number', icon: '🚛', label: 'لوحة' },
            { key: 'Notes', icon: '📝', label: 'ملاحظات' }
        ],
        instructions: {
            AR: '💡 يرجى توفير السائق في أقرب وقت.',
            EN: '💡 Please provide the driver as soon as possible.',
            BN: '💡 অনুগ্রহ করে যত তাড়াতাড়ি সম্ভব ড্রাইভার সরবরাহ করুন।',
            UR: '💡 براہ کرم جلد از جلد ڈرائیور فراہم کریں۔'
        },
        closing: {
            AR: 'شاكرين ومقدرين تعاونكم.',
            EN: 'Thank you for your cooperation.',
            BN: 'আপনার সহযোগিতার জন্য ধন্যবাদ।',
            UR: 'آپ کے تعاون کے لیے شکریہ۔'
        }
    },
    
        // ✅ قالب طلب مركبة صغيرة (جديد - مفرد)
    small_vehicle: {
        id: 'small_vehicle',
        name: { AR: 'طلب مركبة صغيرة', EN: 'Small Vehicle Request', BN: 'ছোট যানবাহন অনুরোধ', UR: 'چھوٹی گاڑی کی درخواست' },
        icon: '🚗',
        single: true,
        header: {
            title: { 
                AR: 'طلب مركبة صغيرة عاجل', 
                EN: 'Urgent Small Vehicle Request',
                BN: 'জরুরি ছোট যানবাহন অনুরোধ',
                UR: 'فوری چھوٹی گاڑی کی درخواست'
            }
        },
        summary: false,
        // ✅ الحقول الثابتة (تظهر دائماً)
        fixed: ['From', 'To', 'Vehicle_Arrival_Time', 'Flight_Number_Time', 'Buses_Needed'],
        // ✅ الحقول الاختيارية (قابلة للإزالة)
        optional: [
            { key: 'Foreign_Agent', icon: '🤝', label: 'وكيل' },
            { key: 'Group_Number', icon: '👥', label: 'مجموعة' },
            { key: 'Pax_Count', icon: '🧍', label: 'ركاب' },
            { key: 'Group_Leader_Mobile', icon: '📱', label: 'مشرف' },
            { key: 'Umrah_Company', icon: '🕋', label: 'عمرة' },
            { key: 'Transport_Company', icon: '🏢', label: 'نقل' },
            { key: 'Main_Driver', icon: '👤', label: 'سائق' },
            { key: 'Plate_Number', icon: '🚛', label: 'لوحة' },
            { key: 'Notes', icon: '📝', label: 'ملاحظات' }
        ],
        // ❌ لا يوجد instructions
        // ❌ لا يوجد closing
        // ❌ لا يوجد توقيع
    }
};

/**
 * ✅ دالة إضافة قالب جديد (للتوسع المستقبلي)
 * @param {string} id - معرف القالب
 * @param {Object} config - إعدادات القالب
 */
function registerTemplate(id, config) {
  TEMPLATES_V2[id] = config;
  return true;
}

/**
 * ✅ دالة بناء الرسالة الذكية
 * @param {Object} trip - بيانات الرحلة
 * @param {string} lang - اللغة
 * @param {string} templateId - معرف القالب
 * @param {Object} userContext - بيانات المستخدم
 * @returns {string} الرسالة المنسقة
 */

/**
 * ✅ دالة مساعدة: هل يحتاج الحقل للترجمة؟
 */
function shouldTranslateField(field) {
  var translateFields = ['Umrah_Company', 'Transport_Company', 'Foreign_Agent', 'From', 'To'];
  return translateFields.indexOf(field) !== -1;
}

/**
 * ✅ دالة مساعدة: جلب تسمية الحقل
 */
function getFieldLabel(field, lang) {
  var L = LANG_DICT[lang.toUpperCase()] || LANG_DICT['AR'];
  var labels = {
    'Operation_Number': L.opNo,
    'Date': L.date,
    'Group_Number': L.groupNo,
    'Pax_Count': L.paxCount,
    'From': L.from,
    'To': L.to,
    'Vehicle_Arrival_Time': L.arrival,
    'Flight_Number_Time': L.flightInfo,
    'Foreign_Agent': L.agent,
    'Umrah_Company': L.umrahCo,
    'Transport_Company': L.transportCo,
    'Main_Driver': L.driver,
    'Plate_Number': L.plateNo,
    'Notes': L.notes,
    'Buses_Needed': L.vehicleType,  // ✅ إضافة هذا السطر
    'Vehicle_Type': L.vehicleType
  };
  return labels[field] || field;
}

// ============================================================
// ✅ تسجيل قالب الإشعار الداخلي
// ============================================================



console.log('✅ تم تسجيل قالب الإشعار الداخلي');

// ============================================================
// ✅ تسجيل قالب "عاجل" (Urgent)
// ============================================================

registerTemplate('urgent', {
  id: 'urgent',
  name: { AR: 'عاجل', EN: 'Urgent' },
  icon: '🚨',
  
  // الترويسة
  header: {
    title: { 
      AR: 'عاجل', 
      EN: 'Urgent', 
      BN: 'জরুরি',     // ✅ البنغالية
      UR: 'عاجل'       // ✅ الأردو
    }
  },
  
  // ✅ مستويات الطوارئ
  urgency: {
    levels: {
      normal: { label: 'عادي', icon: '🟢' },
      important: { label: 'هام', icon: '🟡' },
      urgent: { label: 'عاجل', icon: '🔴' }
    }
  },
  
  // ✅ أسباب الإشعار
  reasons: {
    urgent_trip: { AR: 'طلب فوري', EN: 'Urgent Request' },
    schedule: { AR: 'جدول رحلات', EN: 'Trip Schedule' },
    modification: { AR: 'تعديل/تبديل', EN: 'Modification/Replacement' },
    general: { AR: 'ملاحظة عامة', EN: 'General Note' }
  },
  
  // ✅ الحقول الأساسية (تظهر دائماً)
  required: ['Operation_Number', 'From', 'To', 'Vehicle_Arrival_Time', 'Main_Driver', 'Flight_Number_Time'],
  
  // ✅ الحقول الاختيارية (قابلة للإخفاء)
  optional: [
    // 🚌 النقل (يأتي مباشرة بعد رحلة الطيران)
    { key: 'Buses_Needed', icon: '🚌', label: 'مركبة' },
    { key: 'Plate_Number', icon: '🚛', label: 'لوحة' },
    { key: 'Transport_Company', icon: '🏢', label: 'نقل' },
    
    // 🤝 الوكيل
    { key: 'Foreign_Agent', icon: '🤝', label: 'وكيل' },
    { key: 'Group_Number', icon: '👥', label: 'مجموعة' },
    { key: 'Pax_Count', icon: '🧍', label: 'ركاب' },
    { key: 'Group_Leader_Mobile', icon: '👤', label: 'مشرف' },
    { key: 'Umrah_Company', icon: '🕋', label: 'عمرة' },
    
    // 📝 الملاحظات في النهاية
    { key: 'Notes', icon: '📝', label: 'ملاحظات' }
  ],
  
  // ✅ التعليمات حسب مستوى الطوارئ
  instructions: {
    normal: { 
        AR: 'يرجى مراجعة البيانات.', 
        EN: 'Please review the data.',
        BN: 'অনুগ্রহ করে ডেটা পর্যালোচনা করুন।',
        UR: 'براہ کرم ڈیٹا کا جائزہ لیں۔'
    },
    important: { 
        AR: 'يرجى مراجعة الجدول والتأكد من الجاهزية.', 
        EN: 'Please review the schedule and ensure readiness.',
        BN: 'অনুগ্রহ করে সময়সূচী পর্যালোচনা করুন এবং প্রস্তুতি নিশ্চিত করুন।',
        UR: 'براہ کرم شیڈول کا جائزہ لیں اور تیاری کو یقینی بنائیں۔'
    },
    urgent: { 
        AR: 'يرجى التجاوب فوراً.', 
        EN: 'Please respond immediately.',
        BN: 'অনুগ্রহ করে অবিলম্বে সাড়া দিন।',
        UR: 'براہ کرم فوری جواب دیں۔'
    }
   },
    closing: {
    AR: 'شاكرين ومقدرين تعاونكم.',
    EN: 'Thank you for your cooperation.',
    BN: 'আপনার সহযোগিতার জন্য ধন্যবাদ।',
    UR: 'آپ کے تعاون کے لیے شکریہ۔'
   }
 });

console.log('✅ تم تسجيل قالب "عاجل"');


// ============================================================
// ✅ دالة بناء رسالة القالب "عاجل"
// ============================================================

function renderUrgentTemplate(trips, lang, templateId, userContext, urgencyLevel, reason, selectedFields) {
    try {
        if (!trips || !trips.length) return '';
        
        var template = TEMPLATES_V2[templateId];
        if (!template) return '⚠️ القالب غير موجود';
        
        var L = LANG_DICT[lang.toUpperCase()] || LANG_DICT['AR'];
        var user = userContext || getSystemUserConfig();
        
        // ✅ اختيار الاسم والشركة حسب اللغة
        var userName = '';
        var companyName = '';
        
        if (user) {
            if (lang === 'AR' || lang === 'UR') {
                userName = user.name || 'إدارة التشغيل';
                companyName = user.company || 'SkyTouch';
            } else {
                userName = user.name_en || 'Operations Management';
                companyName = user.company_en || 'SkyTouch';
            }
        } else {
            userName = (lang === 'AR' || lang === 'UR') ? 'إدارة التشغيل' : 'Operations Management';
            companyName = 'SkyTouch';
        }
        
        // ✅ مستوى الطوارئ
        var urgencyLevels = template.urgency.levels;
        var urgencyInfo = urgencyLevels[urgencyLevel] || urgencyLevels.normal;
        var urgencyLabel = urgencyInfo.label;
        var urgencyIcon = urgencyInfo.icon;
        
        // ✅ سبب الإشعار
        var reasons = template.reasons;
        var reasonText = reasons[reason] || reasons.general;
        var reasonLabel = reasonText[lang] || reasonText['AR'];
        
        // ✅ ترتيب الرحلات حسب التاريخ
        var sortedTrips = trips.slice().sort(function(a, b) {
            var dateA = a.Date || '';
            var dateB = b.Date || '';
            if (dateA !== dateB) return dateA.localeCompare(dateB);
            return (a.Vehicle_Arrival_Time || '').localeCompare(b.Vehicle_Arrival_Time || '');
        });
        
        // ✅ استخراج التواريخ الفريدة
        var dates = [];
        sortedTrips.forEach(function(t) {
            if (t.Date && dates.indexOf(t.Date) === -1) {
                dates.push(t.Date);
            }
        });
        var hasMultipleDates = dates.length > 1;
        var allSameDate = dates.length === 1;
        
        // ✅ الترويسة المترجمة
        var headerTitle = template.header.title[lang] || template.header.title['AR'];
        var headerFull = template.icon + ' ' + headerTitle + ' | ' + companyName;
        
        var msg = '';
        
        // 1. الترويسة + الخط العلوي
        msg += headerFull + '\n';
        msg += '─────────────────────────\n\n';
        
        // 2. سبب الإشعار + مستوى الطوارئ
        msg += '📌 ' + reasonLabel + '\n';
        msg += '⚡ ' + urgencyLabel + ' ' + urgencyIcon + '\n';
        
        // 3. التاريخ / التواريخ
        if (allSameDate && dates.length === 1) {
            msg += '📅 ' + dates[0] + '\n';
        } else if (hasMultipleDates) {
            msg += '📅 ' + getText('multiDateNote', lang) + '\n';
        }
        
        // 4. عدد الرحلات (إذا كان أكثر من واحدة)
        if (sortedTrips.length > 1) {
            msg += '🔢 ' + getText('total', lang) + ': ' + sortedTrips.length + '\n';
        }
        
        msg += '\n';
        
        // 5. كل رحلة
        sortedTrips.forEach(function(trip, tripIndex) {
            // ✅ فاصل بين الرحلات (خط قصير)
            if (tripIndex > 0) {
                msg += '━━━━━━━━━━━━━━━━━━\n\n';
            }
            
            // ===== المجموعة 1: التاريخ + رقم التشغيل =====
            // ✅ التاريخ (في حالة التواريخ المتعددة)
            if (hasMultipleDates && trip.Date) {
                msg += '📅 ' + trip.Date + '\n';
            }
            
            // ✅ رقم التشغيل
            var opLabel = getText('opNo', lang);
            msg += '🔹 ' + opLabel + ': ' + (trip.Operation_Number || '---') + '\n';
            msg += '\n'; // ✅ سطر فارغ بعد رقم التشغيل
            
            // ===== المجموعة 2: المسار والوقت =====
            // ✅ من
            if (trip.From) {
                msg += '📍 ' + smartTranslate(trip.From, lang) + '\n';
            }
            // ✅ إلى
            if (trip.To) {
                msg += '📍 ' + smartTranslate(trip.To, lang) + '\n';
            }
            // ✅ حضور المركبة
            if (trip.Vehicle_Arrival_Time) {
                msg += '⏰ ' + trip.Vehicle_Arrival_Time + '\n';
            }
            // ✅ رحلة الطيران (أساسي)
            if (trip.Flight_Number_Time) {
                msg += '✈️ ' + trip.Flight_Number_Time + '\n';
            }
            msg += '\n'; // ✅ سطر فارغ بعد المسار والوقت
            
            // ===== المجموعة 3: النقل =====
            // ✅ نوع المركبة (اختياري)
            if (selectedFields && selectedFields.indexOf('Buses_Needed') !== -1 && trip.Buses_Needed) {
                msg += '🚌 ' + trip.Buses_Needed + '\n';
            }
            
            // ✅ السائق (أساسي)
            // ✅ السائق (يظهر فقط إذا لم يكن القالب هو "سائق")
                if (templateId !== 'driver_v2' && trip.Main_Driver) {
                var driverValue = trip.Main_Driver.toString().trim();
                var phoneMatch = driverValue.match(/(\+?\d[\d\s\-]{5,})/);
                var driverName = driverValue;
                var driverPhone = '';
                
                if (phoneMatch) {
                    driverPhone = phoneMatch[0].trim();
                    driverName = driverValue.replace(phoneMatch[0], '').trim();
                }
                
                var driverLines = driverValue.split('\n');
                if (driverLines.length >= 2) {
                    driverName = driverLines[0].trim();
                    driverPhone = driverLines[1].trim();
                }
                
                if (driverName && driverName !== '' && driverName !== driverPhone) {
                    msg += '👤 ' + driverName + '\n';
                }
                if (driverPhone && driverPhone !== '' && driverPhone !== driverName) {
                    msg += '📱 ' + driverPhone + '\n';
                }
            }
            
            // ✅ اللوحة (اختياري)
            if (selectedFields && selectedFields.indexOf('Plate_Number') !== -1 && trip.Plate_Number) {
                msg += '🚛 ' + trip.Plate_Number + '\n';
            }
            
            // ✅ شركة النقل (اختياري)
            if (selectedFields && selectedFields.indexOf('Transport_Company') !== -1 && trip.Transport_Company) {
                msg += '🏢 ' + smartTranslate(trip.Transport_Company, lang) + '\n';
            }
            msg += '\n'; // ✅ سطر فارغ بعد النقل
            
            // ===== المجموعة 4: الوكيل والمجموعة والركاب والمشرف وشركة العمرة =====
            // ✅ الوكيل (اختياري)
            if (selectedFields && selectedFields.indexOf('Foreign_Agent') !== -1 && trip.Foreign_Agent) {
                msg += '🤝 ' + smartTranslate(trip.Foreign_Agent, lang) + '\n';
            }
            
            // ✅ المجموعة (اختياري)
            if (selectedFields && selectedFields.indexOf('Group_Number') !== -1 && trip.Group_Number) {
                msg += '👥 ' + trip.Group_Number + '\n';
            }
            
            // ✅ الركاب (اختياري)
            if (selectedFields && selectedFields.indexOf('Pax_Count') !== -1 && trip.Pax_Count) {
                msg += '🧍 ' + trip.Pax_Count + '\n';
            }
            
            // ✅ المشرف (اختياري)
            if (selectedFields && selectedFields.indexOf('Group_Leader_Mobile') !== -1 && trip.Group_Leader_Mobile) {
                var supervisorValue = trip.Group_Leader_Mobile.toString().trim();
                var phoneMatch = supervisorValue.match(/(\+?\d[\d\s\-]{5,})/);
                var supervisorName = supervisorValue;
                var supervisorPhone = '';
                
                if (phoneMatch) {
                    supervisorPhone = phoneMatch[0].trim();
                    supervisorName = supervisorValue.replace(phoneMatch[0], '').trim();
                }
                
                var supervisorLines = supervisorValue.split('\n');
                if (supervisorLines.length >= 2) {
                    supervisorName = supervisorLines[0].trim();
                    supervisorPhone = supervisorLines[1].trim();
                }
                
                if (supervisorName && supervisorName !== '' && supervisorName !== supervisorPhone) {
                    msg += '👤 ' + supervisorName + '\n';
                }
                if (supervisorPhone && supervisorPhone !== '' && supervisorPhone !== supervisorName) {
                    msg += '📱 ' + supervisorPhone + '\n';
                }
            }
            
            // ✅ شركة العمرة (اختياري)
            if (selectedFields && selectedFields.indexOf('Umrah_Company') !== -1 && trip.Umrah_Company) {
                msg += '🕋 ' + smartTranslate(trip.Umrah_Company, lang) + '\n';
            }
            
            // ✅ الملاحظات (اختياري)
            if (selectedFields && selectedFields.indexOf('Notes') !== -1 && trip.Notes) {
                msg += '📝 ' + trip.Notes + '\n';
            }
        });
        
        // 6. الخط السفلي
        msg += '\n─────────────────────────\n\n';
        
        // 7. التعليمات حسب مستوى الطوارئ (مترجمة)
        var instructions = template.instructions;
        var instructionText = instructions[urgencyLevel] || instructions.normal;
        var instruction = instructionText[lang] || instructionText['AR'];
        msg += '💡 ' + instruction + '\n';

        // 8. الخاتمة (مترجمة) - تظهر مرة واحدة فقط
        
        
        // 9. التوقيع
        // ✅ التوقيع الذكي
        if (template.closing) {
        var closingText = template.closing[lang] || template.closing['AR'];
            msg += closingText + '\n';
        } else {
            msg += getText('wish', lang) + '،،\n';
        }
        msg += '─\n';
        msg += userName + ' | ' + companyName;
        
        return msg;
        
    } catch (e) {
        Logger.log('❌ Error in renderUrgentTemplate: ' + e.toString());
        return '⚠️ حدث خطأ في بناء الرسالة: ' + e.message;
    }
}

/**
 * دالة جلب الرسالة المنسقة للواتساب
 */
function getFormattedMessage(selectedTrips, lang, templateId) {
  try {
    if (!selectedTrips || !selectedTrips.length) return '';
    
    var langKey = lang ? lang.toUpperCase() : 'AR';
    var template = templateId || 'operations';
    
    // جلب المستخدم من LocalStorage
    var user = getSystemUserConfig();
    
    if (selectedTrips.length === 1) {
      return generateSingleMessage(selectedTrips[0], langKey, template, user);
    } else {
      return generateMultipleMessage(selectedTrips, langKey, template, user);
    }
  } catch (e) {
    Logger.log('❌ Error in getFormattedMessage: ' + e.toString());
    return '⚠️ حدث خطأ في بناء الرسالة: ' + e.message;
  }
}