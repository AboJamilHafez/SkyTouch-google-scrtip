/**
 * ═══════════════════════════════════════════════════════════════════
 * DriverAI_Extras.gs — الطباعة + التعديل اليدوي + الواتساب الجماعي
 * ═══════════════════════════════════════════════════════════════════
 * الإصدار: v1.0.0
 * يعتمد على: DriverAI.gs, Code.gs, GeminiAI.gs
 * ═══════════════════════════════════════════════════════════════════
 */

// ═══════════════════════════════════════════════════════════════════
// 1. مركز الطباعة
// ═══════════════════════════════════════════════════════════════════

/**
 * 🖨️ بناء HTML للطباعة (فردية أو جماعية)
 * @param {Object} payload
 *   @param {Array} payload.trips - الرحلات
 *   @param {Object} payload.options
 *     @param {String} options.type - 'single' | 'batch' | 'by-transport' | 'by-umrah' | 'by-region'
 *     @param {String} options.date - YYYY-MM-DD
 *     @param {String} options.userName
 *     @param {String} options.companyName
 *     @param {Boolean} options.includeQR
 */
/**
 * 🖨️ الطباعة الموحدة — فردية أو جماعية
 */
function driverAI_printBatch(payload) {
  try {
    var trips = (payload && payload.trips && Array.isArray(payload.trips)) ? payload.trips : [];
    var options = (payload && payload.options) ? payload.options : {};
    
    if (trips.length === 0) {
      return { status: 'error', message: 'لا توجد رحلات للطباعة' };
    }
    
    var layout = options.layout || 'table';
    var html = '';
    
    var singleTypes = ['single', 'single-op'];
    if ((layout === 'card' || singleTypes.indexOf(options.type) !== -1) && trips.length === 1) {
      html = driverAI_buildSingleCardHTML_(trips[0], options);
    } else {
      html = driverAI_buildBatchTableHTML_(trips, options);
    }
    
    logDriverAI_('PRINT_BATCH', {
      count: trips.length,
      type: options.type || 'batch',
      layout: layout
    }, options.userEmail || '');
    
    return { status: 'ok', html: html, count: trips.length };
    
  } catch (e) {
    Logger.log('❌ [driverAI_printBatch] ' + e.message);
    return { status: 'error', message: e.message };
  }
}


// ═══════════════════════════════════════════════════════════════════
// 🎨 طباعة فردية — بطاقة فاخرة A4
// ═══════════════════════════════════════════════════════════════════
function driverAI_buildSingleCardHTML_(trip, options) {
  if (!trip) {
    return '<html><body style="padding:40px;text-align:center;font-family:Tajawal;"><h2 style="color:#EF4444;">⚠️ لا توجد بيانات</h2></body></html>';
  }
  
  options = options || {};
  
  var userName = options.userName || 'إدارة التشغيل';
  var companyName = options.companyName || 'SkyTouch';
  var date = options.date || '';
  
  var opNum = trip.Operation_Number || '—';
  var umrahCompany = trip.Umrah_Company || '';
  var groupNum = trip.Group_Number || '';
  var agent = trip.Foreign_Agent || '';
  
  var titleParts = ['بطاقة فردية', opNum, trip.Date || date];
  if (umrahCompany) titleParts.push(umrahCompany);
  if (groupNum) titleParts.push(groupNum);
  if (agent) titleParts.push(agent);
  var fileName = titleParts.filter(Boolean).join(' ');
  
  // استخراج اسم السائق والجوال
  var driverName = '', driverPhone = '';
  var raw = String(trip.Main_Driver || '').trim();
  var lines = raw.split(/\n/).map(function(l) { return l.trim(); }).filter(Boolean);
  lines.forEach(function(line) {
    var digitsOnly = line.replace(/\D/g, '');
    var lettersOnly = line.replace(/[\d\s+\-()]/g, '');
    if (digitsOnly.length >= 8 && lettersOnly.length < 3) {
      if (!driverPhone) driverPhone = line;
    } else if (!driverName) {
      driverName = line;
    }
  });
  if (driverName && !driverPhone) {
    var m = driverName.match(/^(.*?)\s*([+\d][\d\s\-()]{7,})$/);
    if (m) { driverName = m[1].trim(); driverPhone = m[2].trim(); }
  }
  
  var mv = String(trip.Movement_Type || '');
  var mvIcon = '🚍', mvGrad = 'linear-gradient(135deg,#64748B,#334155)';
  if (/وصول|استقبال/.test(mv)) { mvIcon = '🛬'; mvGrad = 'linear-gradient(135deg,#10B981,#047857)'; }
  else if (/مغادرة/.test(mv)) { mvIcon = '🛫'; mvGrad = 'linear-gradient(135deg,#EF4444,#B91C1C)'; }
  else if (/مزارات/.test(mv)) { mvIcon = '🕌'; mvGrad = 'linear-gradient(135deg,#F59E0B,#B45309)'; }
  else if (/بين المدن|تنقل/.test(mv)) { mvIcon = '🚌'; mvGrad = 'linear-gradient(135deg,#3B82F6,#1D4ED8)'; }
  
  var printDate = new Date().toLocaleDateString('en-GB');
  var qrData = 'OP:' + opNum + '|DATE:' + (trip.Date || date) + '|DRIVER:' + driverName;
  var qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=' + encodeURIComponent(qrData) + '&color=0A6E8A';
  
  var html = '<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8">';
  html += '<title>' + fileName + '</title>';
  html += '<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800;900&family=Cairo:wght@400;700;900&display=swap" rel="stylesheet">';
  html += '<style>';
  html += '@page{size:A4 portrait;margin:0;}';
  html += '*{margin:0;padding:0;box-sizing:border-box;}';
  html += 'body{font-family:Tajawal,sans-serif;background:#e5e7eb;padding:20px;-webkit-print-color-adjust:exact;print-color-adjust:exact;display:flex;justify-content:center;align-items:flex-start;min-height:100vh;}';
  html += '.card{width:210mm;min-height:297mm;background:white;box-shadow:0 20px 60px rgba(0,0,0,0.3);position:relative;overflow:hidden;border-radius:6px;display:flex;flex-direction:column;}';
  
  // الشريط العلوي
  html += '.top-band{background:' + mvGrad + ';padding:6mm 10mm 5mm;color:white;position:relative;overflow:hidden;}';
  html += '.top-band::before{content:"";position:absolute;inset:0;background:radial-gradient(circle at 90% 20%,rgba(255,255,255,0.12),transparent 50%);}';
  html += '.band-row{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:5mm;position:relative;z-index:1;}';
  html += '.band-brand{display:flex;align-items:center;gap:8px;}';
  html += '.brand-mark{width:40px;height:40px;border-radius:11px;background:rgba(255,255,255,0.20);border:2px solid rgba(255,255,255,0.50);display:grid;place-items:center;font-size:19px;font-weight:900;}';
  html += '.brand-text h1{font-size:14px;font-weight:900;letter-spacing:0.5px;line-height:1.1;}';
  html += '.brand-text small{font-size:9.5px;opacity:0.85;font-weight:500;}';
  html += '.brand-date{font-size:14px;font-weight:900;opacity:0.98;margin-top:3px;letter-spacing:0.3px;}';
  html += '.band-center{text-align:center;}';
  html += '.band-op-label{font-size:9.5px;opacity:0.9;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;margin-bottom:1.5mm;}';
  html += '.band-op{font-size:52px;font-weight:900;font-family:Cairo,monospace;letter-spacing:3px;line-height:1;text-shadow:0 3px 12px rgba(0,0,0,0.20);}';
  html += '.band-right{display:flex;flex-direction:column;align-items:center;gap:1.5mm;}';
  html += '.qr-box{width:52px;height:52px;background:white;border-radius:7px;padding:3px;box-shadow:0 4px 12px rgba(0,0,0,0.20);}';
  html += '.qr-box img{width:100%;height:100%;display:block;border-radius:4px;}';
  html += '.mv-badge{display:inline-flex;align-items:center;gap:5px;background:rgba(255,255,255,0.28);padding:5px 12px;border-radius:100px;font-size:13px;font-weight:900;border:2px solid rgba(255,255,255,0.50);white-space:nowrap;text-shadow:0 1px 3px rgba(0,0,0,0.15);}';
  
  // قسم السائق والمركبة
  html += '.info-band{padding:4mm 10mm;background:linear-gradient(135deg,rgba(10,110,138,0.06),rgba(201,168,76,0.03));border-bottom:3px solid #0A6E8A;}';
  html += '.ib-grid{display:grid;grid-template-columns:1.2fr 1fr 1fr 1fr;gap:3mm;align-items:center;}';
  html += '.ib-item{text-align:center;padding:3mm 2mm;background:white;border-radius:10px;border:1.5px solid rgba(10,110,138,0.15);}';
  html += '.ib-item .lbl{font-size:9px;color:#64748b;font-weight:800;letter-spacing:0.8px;text-transform:uppercase;margin-bottom:1.5mm;}';
  html += '.ib-item .val{font-size:15px;font-weight:900;color:#0A6E8A;line-height:1.2;}';
  html += '.ib-item .val.sub{font-size:11.5px;color:#0f172a;direction:ltr;font-family:Cairo,monospace;margin-top:1mm;}';
  html += '.ib-item.driver .val{font-size:13px;}';
  html += '.ib-item.plate .val{font-family:Cairo,monospace;font-size:16px;}';
  
  // قسم المعلومات
  html += '.info-section{padding:5mm 10mm 4mm;flex:1;}';
  html += '.info-title{font-size:10.5px;font-weight:900;color:#0A6E8A;letter-spacing:1.5px;text-transform:uppercase;margin-bottom:2.5mm;display:flex;align-items:center;gap:7px;}';
  html += '.info-title::before{content:"";width:4px;height:13px;background:linear-gradient(180deg,#0A6E8A,#C9A84C);border-radius:3px;}';
  html += '.info-grid{display:grid;grid-template-columns:1fr 1fr;gap:3mm 4mm;margin-bottom:4mm;}';
  html += '.info-item{background:#f8fafc;border-right:4px solid #0A6E8A;border-radius:10px;padding:3mm 4mm;}';
  html += '.info-item .lbl{font-size:9.5px;color:#64748b;font-weight:800;letter-spacing:0.5px;margin-bottom:1.5mm;}';
  html += '.info-item .val{font-size:13.5px;color:#0f172a;font-weight:900;line-height:1.3;}';
  html += '.info-item.full{grid-column:1/-1;}';
  html += '.info-item.gold{border-right-color:#C9A84C;}';
  html += '.info-item.purple{border-right-color:#8B5CF6;}';
  html += '.info-item.green{border-right-color:#10B981;}';
  html += '.info-item.cyan{border-right-color:#06B6D4;}';
  
  // التذييل
  html += '.card-footer{margin-top:auto;padding:4mm 10mm;background:#f8fafc;border-top:2px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;gap:5mm;}';
  html += '.sig-box{display:flex;align-items:center;gap:10px;padding:8px 14px;background:white;border-radius:11px;border-right:4px solid #0A6E8A;}';
  html += '.sig-icon{width:38px;height:38px;border-radius:10px;background:linear-gradient(135deg,#0A6E8A,#0A8BA8);color:white;display:grid;place-items:center;font-size:17px;}';
  html += '.sig-lbl{font-size:9px;color:#94a3b8;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;}';
  html += '.sig-name{font-size:12.5px;font-weight:900;color:#0A6E8A;margin-top:1px;}';
  html += '.sig-date{font-size:9.5px;color:#94a3b8;margin-top:1px;}';
  html += '.seal{width:70px;height:70px;border:3px dashed #C9A84C;border-radius:50%;display:grid;place-items:center;color:#9A7B26;font-size:9px;font-weight:900;text-align:center;line-height:1.3;padding:9px;}';
  
  html += '@media print{body{background:white;padding:0;} .card{box-shadow:none;width:100%;min-height:auto;border-radius:0;}}';
  html += '</style></head><body>';
  
  html += '<div class="card">';
  
  // ═══ الشريط العلوي ═══
  html += '<div class="top-band">';
  html += '<div class="band-row">';
  html += '<div class="band-brand">';
  html += '<div class="brand-mark">S</div>';
  html += '<div>';
  html += '<div class="brand-text"><h1>SKY TOUCH</h1><small>نظام إدارة العمليات</small></div>';
  html += '<div class="brand-date">📅 ' + (trip.Date || date || '—') + '</div>';
  html += '</div>';
  html += '</div>';
  html += '<div class="band-center">';
  html += '<div class="band-op-label">رقم التشغيل</div>';
  html += '<div class="band-op">#' + opNum + '</div>';
  html += '</div>';
  html += '<div class="band-right">';
  html += '<div class="qr-box"><img src="' + qrUrl + '" alt="QR"></div>';
  html += '<div class="mv-badge">' + mvIcon + ' ' + (mv || 'غير محدد') + '</div>';
  html += '</div>';
  html += '</div>';
  html += '</div>';
  
  // ═══ قسم السائق والمركبة ═══
  html += '<div class="info-band">';
  html += '<div class="ib-grid">';
  html += '<div class="ib-item driver"><div class="lbl">🚗 السائق</div><div class="val">' + (driverName || '—') + '</div>' + (driverPhone ? '<div class="val sub">📱 ' + driverPhone + '</div>' : '') + '</div>';
  html += '<div class="ib-item plate"><div class="lbl">🅿️ اللوحة</div><div class="val">' + (trip.Plate_Number || '—') + '</div></div>';
  html += '<div class="ib-item"><div class="lbl">🏢 شركة النقل</div><div class="val">' + (trip.Transport_Company || trip.Main_Transport_Company || '—') + '</div></div>';
  html += '<div class="ib-item"><div class="lbl">👥 الركاب</div><div class="val">' + (trip.Pax_Count || '—') + '</div></div>';
  html += '</div>';
  html += '</div>';
  
  // ═══ قسم المسار والتوقيت ═══
  html += '<div class="info-section">';
  html += '<div class="info-title">📍 المسار والتوقيت</div>';
  html += '<div class="info-grid">';
  html += '<div class="info-item full"><div class="lbl">من ← إلى</div><div class="val">' + (trip.From || '—') + ' ← ' + (trip.To || '—') + '</div></div>';
  html += '<div class="info-item"><div class="lbl">⏰ وقت الحضور</div><div class="val">' + (trip.Vehicle_Arrival_Time || '—') + '</div></div>';
  html += '<div class="info-item"><div class="lbl">✈️ رحلة الطيران</div><div class="val">' + (trip.Flight_Number_Time || '—') + '</div></div>';
  html += '</div>';
  
  // ═══ قسم بيانات التشغيل ═══
  html += '<div class="info-title">📋 بيانات التشغيل</div>';
  html += '<div class="info-grid">';
  html += '<div class="info-item gold"><div class="lbl">🤝 الوكيل</div><div class="val">' + (trip.Foreign_Agent || '—') + '</div></div>';
  html += '<div class="info-item purple"><div class="lbl">🕋 شركة العمرة</div><div class="val">' + (trip.Umrah_Company || '—') + '</div></div>';
  html += '<div class="info-item"><div class="lbl">🗂️ رقم المجموعة</div><div class="val">' + (trip.Group_Number || '—') + '</div></div>';
  html += '<div class="info-item cyan"><div class="lbl">👤 رئيس المجموعة</div><div class="val">' + (trip.Group_Leader_Mobile || '—') + '</div></div>';
  html += '</div>';
  
  if (trip.Notes) {
    html += '<div class="info-title">📝 ملاحظات</div>';
    html += '<div class="info-item full" style="background:#fffbeb;border-right-color:#F59E0B;"><div class="val" style="font-size:12.5px;font-weight:700;line-height:1.6;">' + trip.Notes + '</div></div>';
  }
  
  html += '</div>';
  
  // ═══ التذييل ═══
  html += '<div class="card-footer">';
  html += '<div class="sig-box">';
  html += '<div class="sig-icon">👤</div>';
  html += '<div>';
  html += '<div class="sig-lbl">إدارة التشغيل</div>';
  html += '<div class="sig-name">' + userName + '</div>';
  html += '<div class="sig-date">' + printDate + '</div>';
  html += '</div>';
  html += '</div>';
  html += '<div style="text-align:center;font-size:9.5px;color:#94a3b8;font-weight:600;flex:1;">وثيقة رسمية من ' + companyName + '</div>';
  html += '<div class="seal">معتمد<br>' + companyName + '</div>';
  html += '</div>';
  
  html += '</div>';
  html += '<script>';
  html += 'try{document.title=' + JSON.stringify(fileName) + ';}catch(e){}';
  html += 'setTimeout(function(){window.focus();window.print();},600);';
  html += 'window.onafterprint=function(){setTimeout(function(){try{window.close();}catch(e){}},400);};';
  html += 'setTimeout(function(){try{window.close();}catch(e){}},45000);';
  html += '<\/script>';
  html += '</body></html>';
  
  return html;
}

// ═══════════════════════════════════════════════════════════════════
// 🎨 الطباعة الجماعية — النسخة المحسّنة v2
// ═══════════════════════════════════════════════════════════════════
function driverAI_buildBatchTableHTML_(trips, options) {
  trips = Array.isArray(trips) ? trips : [];
  options = options || {};
  if (!trips.length) return '<html><body style="padding:40px;text-align:center;font-family:Tajawal;"><h2 style="color:#EF4444;">⚠️ لا توجد رحلات</h2></body></html>';
  // ✅ لا تُبدّل للقالب الفردي — كل بطاقة لها قالبها الخاص
  // (الاستثناء الوحيد: إذا احتاج العميل قالب بطاقة فردية صريحاً)
  if (options.forceSingleCard === true && trips.length === 1) {
    return driverAI_buildSingleCardHTML_(trips[0], options);
  }
  
  var userName = options.userName || 'إدارة التشغيل';
  var companyName = options.companyName || 'SkyTouch';
  var date = options.date || '';
  var printTitle = options.printTitle || 'تقرير العمليات';
  var includeSignature = options.includeSignature !== false;
  var printDate = new Date().toLocaleDateString('en-GB');
  
  // ═══ دوال مساعدة ═══
  function getLocIcon(loc) {
    if (!loc) return '📍';
    var l = loc.toLowerCase();
    if (l.includes('مطار') || l.includes('airport')) return '✈️';
    if (l.includes('مكة') || l.includes('makkah')) return '🕋';
    if (l.includes('مدينة') || l.includes('madinah')) return '🕌';
    if (l.includes('جدة') || l.includes('jeddah')) return '🏙️';
    return '📍';
  }
  function mvStyle(mv) {
    if (!mv) return { icon: '🚍', color: '#475569', bg: '#f1f5f9' };
    var m = mv.toLowerCase();
    if (m.includes('وصول') || m.includes('استقبال')) return { icon: '🛬', color: '#166534', bg: 'radial-gradient(circle at 30% 30%, #dcfce7, #f0fdf4)' };
    if (m.includes('مغادرة')) return { icon: '🛫', color: '#991b1b', bg: 'radial-gradient(circle at 30% 30%, #fee2e2, #fef2f2)' };
    if (m.includes('مزارات')) return { icon: '🕌', color: '#92400e', bg: 'radial-gradient(circle at 30% 30%, #fef3c7, #fffbeb)' };
    if (m.includes('بين المدن') || m.includes('تنقل')) return { icon: '🚌', color: '#0c4a6e', bg: 'radial-gradient(circle at 30% 30%, #e0f2fe, #f0f9ff)' };
    return { icon: '🚍', color: '#475569', bg: '#f1f5f9' };
  }
  
  // ✅ دمج السائق + الجوال + اللوحة + شركة النقل
  function fmtDriver(driver, plate, transport) {
    if (!driver || !String(driver).trim() || String(driver).trim() === 'TBA') {
      return '<div style="color:#94a3b8;font-style:italic;font-weight:600;font-size:11px;">🚗 غير محدد</div>';
    }
    var lines = String(driver).split('\n');
    var name = (lines[0] || 'غير محدد').trim();
    var phone = (lines[1] || '').trim();
    if (!phone) {
      var m = String(driver).match(/(\+?\d[\d\s\-]{5,})/);
      if (m) { phone = m[0].trim(); name = String(driver).replace(m[0], '').trim() || name; }
    }
    // ✅ اسم السائق بخط Cairo ثقيل + حجم أكبر
    var r = '<div style="font-family:Cairo,Tajawal,sans-serif;font-weight:900;color:#0f172a;font-size:13px;line-height:1.25;letter-spacing:0.2px;">🚗 ' + name + '</div>';
    // ✅ جوال بارز
    if (phone) r += '<div style="font-weight:900;color:#dc2626;font-size:14px;direction:ltr;font-family:Cairo,monospace;line-height:1.3;margin-top:3px;letter-spacing:0.3px;">📱 ' + phone + '</div>';
    // ✅ لوحة بذهبي غامق + خلفية
    if (plate && String(plate).trim() && String(plate).trim() !== 'TBA' && String(plate).trim() !== '---') {
      r += '<div style="font-weight:900;color:#78350F;font-size:12.5px;font-family:Cairo,monospace;background:linear-gradient(135deg,#FEF3C7,#FDE68A);padding:2px 9px;border-radius:5px;display:inline-block;margin-top:4px;border:1px solid #F59E0B;letter-spacing:0.4px;">🅿️ ' + plate + '</div>';
    }
    // ✅ شركة النقل — لون كحلي رسمي (بدل البنفسجي)
    if (transport && String(transport).trim() && String(transport).trim() !== '---') {
      r += '<div style="font-weight:800;color:#1e3a5f;font-size:11px;margin-top:4px;padding-top:3px;border-top:1px dashed #cbd5e1;letter-spacing:0.2px;">🏢 ' + transport + '</div>';
    }
    return r;
  }
  
  // ✅ الحضور + الرحلة
  function fmtTime(arrival, flight) {
    var r = '';
    // ✅ توقيت الحضور — أكبر وأثقل
    if (arrival && String(arrival).trim() && String(arrival).trim() !== '---') {
      r += '<div style="font-weight:900;color:#0f172a;font-size:15px;direction:ltr;font-family:Cairo,monospace;letter-spacing:0.5px;line-height:1.3;">⏰ ' + arrival + '</div>';
    }
    // ✅ رقم الرحلة — تصميم فخم بارز (أزرق داكن بخلفية متدرجة)
    if (flight && String(flight).trim() && String(flight).trim() !== '---') {
      r += '<div style="margin-top:5px;display:inline-block;background:linear-gradient(135deg,#0A6E8A,#005f73);color:#FFFFFF;font-weight:900;font-size:12px;direction:ltr;font-family:Cairo,monospace;padding:3px 10px;border-radius:6px;box-shadow:0 2px 6px rgba(10,110,138,0.25);letter-spacing:0.5px;border:1px solid #004c5c;">✈️ ' + flight + '</div>';
    }
    return r || '<span style="color:#94a3b8;">—</span>';
  }
  
  // ✅ المجموعات — كل مجموعة في سطر مستقل + منع الكسر
  function fmtGroup(g) {
    if (!g || !String(g).trim()) return '<span style="color:#94a3b8;">—</span>';
    var parts = String(g).trim().split(/\s+/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (p.length >= 10 && /^\d+$/.test(p)) {
        out.push('<div style="color:#dc2626;font-weight:900;font-size:12.5px;font-family:Cairo,monospace;white-space:nowrap;letter-spacing:0.3px;line-height:1.4;">' + p + '</div>');
      } else if (p) {
        out.push('<div style="color:#B45309;font-weight:800;font-size:11.5px;white-space:nowrap;line-height:1.4;">' + p + '</div>');
      }
    }
    return out.join('');
  }
  
  // ═══ المناطق ═══
  var REGIONS = [
    { key: 'makkah',          name: 'مكة المكرمة',     icon: '🕋', keywords: ['مكة المكرمة', 'مكة'] },
    { key: 'jeddah_airport',  name: 'مطار جدة',        icon: '✈️', keywords: ['مطار جدة'] },
    { key: 'madinah_airport', name: 'مطار المدينة',    icon: '✈️', keywords: ['مطار المدينة'] },
    { key: 'madinah',         name: 'المدينة المنورة', icon: '🕌', keywords: ['المدينة المنورة', 'المدينة'] },
    { key: 'taif_airport',    name: 'مطار الطائف',     icon: '✈️', keywords: ['مطار الطائف'] }
  ];
  var grouped = {};
  REGIONS.forEach(function(r) { grouped[r.key] = []; });
  grouped['other'] = [];
  trips.forEach(function(t) {
    var from = String(t.From || '').trim();
    var ok = false;
    for (var i = 0; i < REGIONS.length && !ok; i++) {
      for (var k = 0; k < REGIONS[i].keywords.length; k++) {
        if (from.indexOf(REGIONS[i].keywords[k]) >= 0) { grouped[REGIONS[i].key].push(t); ok = true; break; }
      }
    }
    if (!ok) grouped['other'].push(t);
  });
  Object.keys(grouped).forEach(function(k) {
    grouped[k].sort(function(a, b) { return String(a.Vehicle_Arrival_Time || '99:99').localeCompare(String(b.Vehicle_Arrival_Time || '99:99')); });
  });
  
  var globalNum = 1;
  
  // ✅ رؤوس الجدول — ترتيب محسّن + عروض جديدة
  var THEAD =
    '<tr>' +
    '<th style="width:30px;">#</th>' +
    '<th style="width:68px;">🔢 التشغيل</th>' +
    '<th style="width:135px;">🗺️ المسار</th>' +
    '<th style="width:82px;">🚍 نوع الحركة</th>' +
    '<th style="width:105px;">⏰ الحضور / الرحلة</th>' +
    '<th style="width:175px;">🚗 السائق / شركة النقل</th>' +
    '<th style="width:125px;">🗂️ المجموعة</th>' +
    '<th style="width:45px;">👥 الركاب</th>' +
    '<th style="width:85px;">🤝 الوكيل</th>' +
    '<th style="width:95px;">📝 ملاحظات</th>' +
    '</tr>';
  
  function buildRows(list) {
    var rows = '';
    list.forEach(function(t, i) {
      var rowClass = (i % 2 === 0) ? 'even' : 'odd';
      var mv = String(t.Movement_Type || '');
      var style = mvStyle(mv);
      var num = globalNum++;
      
      // ✅ المسار — كل موقع في سطر مستقل + خط أكبر
      var fromIcon = getLocIcon(t.From);
      var toIcon = getLocIcon(t.To);
      var route = '';
      if (t.From) route += '<div style="font-weight:800;font-size:11.5px;color:#1e293b;line-height:1.5;text-align:right;padding-right:2px;">' + fromIcon + ' ' + t.From + '</div>';
      if (t.To) route += '<div style="font-weight:800;font-size:11.5px;color:#0A6E8A;line-height:1.5;text-align:right;padding-right:2px;margin-top:2px;">' + toIcon + ' <span style="color:#C9A84C;font-weight:900;">←</span> ' + t.To + '</div>';
      if (!route) route = '<span style="color:#94a3b8;">—</span>';
      
      rows += '<tr class="' + rowClass + '">' +
        '<td class="td-seq">' + num + '</td>' +
        '<td class="td-op">' + (t.Operation_Number || '—') + '</td>' +
        '<td class="td-route">' + route + '</td>' +
        '<td class="td-type"><span class="mv-pill" style="background:' + style.bg + ';color:' + style.color + ';">' + style.icon + ' ' + (mv || '—') + '</span></td>' +
        '<td class="td-time">' + fmtTime(t.Vehicle_Arrival_Time || '', t.Flight_Number_Time || '') + '</td>' +
        '<td class="td-drv">' + fmtDriver(t.Main_Driver || '', t.Plate_Number || '', t.Transport_Company || t.Main_Transport_Company || '') + '</td>' +
        '<td class="td-grp">' + fmtGroup(t.Group_Number) + '</td>' +
        '<td class="td-pax">' + (t.Pax_Count || '—') + '</td>' +
        '<td class="td-agent">' + (t.Foreign_Agent || '—') + '</td>' +
        '<td class="td-notes">' + (t.Notes || '') + '</td>' +
      '</tr>';
    });
    return rows;
  }
  
  var sectionsHTML = '';
  REGIONS.forEach(function(r) {
    var list = grouped[r.key];
    if (!list.length) return;
    sectionsHTML +=
      '<div class="region-block">' +
        '<div class="region-header">' +
          '<span class="region-icon">' + r.icon + '</span>' +
          '<span class="region-name">' + r.name + '</span>' +
          '<span class="region-count">' + list.length + '</span>' +
        '</div>' +
        '<table class="region-table"><thead>' + THEAD + '</thead><tbody>' + buildRows(list) + '</tbody></table>' +
      '</div>';
  });
  if (grouped['other'].length) {
    sectionsHTML +=
      '<div class="region-block">' +
        '<div class="region-header">' +
          '<span class="region-icon">📍</span>' +
          '<span class="region-name">مناطق أخرى</span>' +
          '<span class="region-count">' + grouped['other'].length + '</span>' +
        '</div>' +
        '<table class="region-table"><thead>' + THEAD + '</thead><tbody>' + buildRows(grouped['other']) + '</tbody></table>' +
      '</div>';
  }
  
  var totalPax = 0, assigned = 0, unassigned = 0, regionCount = 0;
  trips.forEach(function(t) {
    totalPax += parseInt(t.Pax_Count) || 0;
    var d = String(t.Main_Driver || '').split('\n')[0].trim();
    if (d && d !== 'TBA' && d !== '—') assigned++; else unassigned++;
  });
  REGIONS.forEach(function(r) { if (grouped[r.key].length) regionCount++; });
  if (grouped['other'].length) regionCount++;
  
  var logoUrl = 'https://drive.google.com/thumbnail?id=1-IHBaKNfQLEeCBss6nmnK0Rtqp4HS4-M&sz=w1000';
  var fileName = options.fileName || (printTitle + ' ' + date);
  
  var H = [];
  H.push('<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8">');
  H.push('<title>' + fileName + '</title>');
  H.push('<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&family=Tajawal:wght@400;500;700;800;900&display=swap" rel="stylesheet">');
  H.push('<style>');
  H.push('@page{size:A4 landscape;margin:5mm;}');
  H.push('*{margin:0;padding:0;box-sizing:border-box;}');
  H.push('body{font-family:Tajawal,sans-serif;background:#e5e7eb;padding:20px;-webkit-print-color-adjust:exact;print-color-adjust:exact;display:flex;justify-content:center;align-items:flex-start;min-height:100vh;}');
  H.push('.paper{background:white;width:100%;max-width:277mm;padding:10mm 8mm 6mm;border-top:8px solid #005f73;box-shadow:0 10px 30px rgba(0,0,0,0.25);border-radius:4px;}');
  H.push('.hdr{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding-bottom:10px;border-bottom:3px solid #005f73;margin-bottom:12px;gap:14px;}');
  H.push('.hdr-brand{display:flex;align-items:center;gap:12px;justify-self:start;}');
  H.push('.hdr-brand .mark{width:44px;height:44px;border-radius:12px;background:linear-gradient(135deg,#005f73,#0a9396);color:#fff;display:grid;place-items:center;font-size:22px;font-weight:900;box-shadow:0 6px 16px rgba(10,110,138,.3);}');
  H.push('.hdr-brand h1{font-size:19px;font-weight:900;color:#005f73;line-height:1.15;margin:0;}');
  H.push('.hdr-brand small{font-size:10px;color:#94a3b8;font-weight:600;}');
  H.push('.hdr-date-center{text-align:center;justify-self:center;}');
  H.push('.hdr-date-center .big-date{display:inline-block;background:linear-gradient(135deg,#fff8f0,#ffebcc);border:2.5px solid #d35400;border-radius:30px;padding:8px 26px;font-size:22px;font-weight:900;color:#d35400;letter-spacing:1px;box-shadow:0 4px 14px rgba(211,84,0,0.18);font-family:Cairo,Tajawal,sans-serif;white-space:nowrap;}');
  H.push('.hdr-meta{text-align:left;justify-self:end;direction:rtl;}');
  H.push('.hdr-meta .title{font-size:14px;font-weight:900;color:#005f73;}');
  H.push('.region-block{margin-top:12px;}');
  H.push('.region-header{display:flex;align-items:center;gap:10px;padding:7px 14px;border-right:5px solid #005f73;background:linear-gradient(90deg,rgba(10,110,138,0.07),rgba(10,110,138,0.01));border-radius:0 12px 12px 0;page-break-after:avoid;}');
  H.push('.region-icon{font-size:18px;line-height:1;}');
  H.push('.region-name{font-size:14.5px;font-weight:900;color:#005f73;flex:1;letter-spacing:.3px;}');
  H.push('.region-count{background:#005f73;color:white;padding:3px 12px;border-radius:100px;font-size:11px;font-weight:900;min-width:28px;text-align:center;box-shadow:0 2px 6px rgba(10,110,138,.25);}');
  H.push('.region-table{width:100%;border-collapse:collapse;font-size:10.5px;table-layout:fixed;border:1px solid #e2e8f0;border-top:none;}');
  H.push('.region-table thead th{background:#005f73;color:white;padding:8px 4px;border:1px solid #004c5c;font-weight:800;font-size:10px;text-align:center;vertical-align:middle;word-wrap:break-word;letter-spacing:.3px;}');
  H.push('tr{page-break-inside:avoid;page-break-after:auto;}');
  H.push('td{padding:7px 5px;border:1px solid #e2e8f0;color:#1e293b;vertical-align:middle;font-size:10.5px;word-wrap:break-word;line-height:1.4;text-align:center;}');
  H.push('tr.even{background:#ffffff;}');
  H.push('tr.odd{background:#f8fafc;}');
  H.push('.td-seq{font-weight:900;color:#0A6E8A;background:#e8f4f8!important;font-family:Cairo,monospace;font-size:12px;}');
  H.push('.td-op{font-weight:900;color:#005f73;font-family:Cairo,monospace;font-size:13.5px;letter-spacing:.4px;}');
  H.push('.td-route{text-align:right;padding:8px 8px;}');
  H.push('.td-time{line-height:1.5;padding:8px 4px;}');
  H.push('.td-type{padding:6px 3px;word-wrap:break-word;white-space:normal;}');
  H.push('.td-drv{text-align:right;padding:8px 9px;direction:rtl;}');
  H.push('.td-grp{text-align:center;padding:8px 4px;line-height:1.3;}');
  H.push('.td-pax{font-weight:900;color:#d35400;font-family:Cairo,monospace;font-size:14px;}');
  H.push('.td-agent{font-weight:700;font-size:10px;color:#334155;}');
  H.push('.td-notes{font-size:9.5px;color:#64748b;line-height:1.35;}');
  H.push('.mv-pill{display:inline-block;padding:3px 8px;border-radius:100px;font-size:10px;font-weight:900;white-space:normal;word-wrap:break-word;line-height:1.3;max-width:100%;border:1px solid rgba(0,0,0,0.05);}');
  H.push('.summary-section{margin-top:16px;padding-top:14px;border-top:3px solid #005f73;page-break-inside:avoid;}');
  H.push('.summary-title{font-size:14px;font-weight:900;color:#005f73;margin:0 0 10px 0;padding-right:10px;border-right:5px solid #C9A84C;line-height:1.3;}');
  H.push('.summary-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;}');
  H.push('.sum-card{background:linear-gradient(135deg,#f8fafc,#f1f5f9);padding:12px 8px;border-radius:10px;text-align:center;border-right:5px solid #005f73;}');
  H.push('.sum-card.s2{border-right-color:#0a9396;}');
  H.push('.sum-card.s3{border-right-color:#047857;}');
  H.push('.sum-card.s4{border-right-color:#d35400;}');
  H.push('.sum-card.s5{border-right-color:#dc2626;}');
  H.push('.sum-lbl{font-size:10px;color:#64748b;font-weight:800;letter-spacing:.2px;margin-bottom:6px;}');
  H.push('.sum-val{font-size:22px;font-weight:900;color:#005f73;font-family:Cairo,monospace;line-height:1;}');
  H.push('.sum-card.s2 .sum-val{color:#0a9396;}');
  H.push('.sum-card.s3 .sum-val{color:#047857;}');
  H.push('.sum-card.s4 .sum-val{color:#d35400;}');
  H.push('.sum-card.s5 .sum-val{color:#dc2626;}');
  H.push('footer{border-top:2px solid #e2e8f0;padding-top:10px;margin-top:14px;display:flex;justify-content:space-between;align-items:center;font-size:10px;color:#94a3b8;gap:14px;page-break-inside:avoid;}');
  H.push('.sig-block{display:flex;align-items:center;gap:10px;padding:8px 14px;background:#f8fafc;border-radius:10px;border-right:4px solid #005f73;}');
  H.push('.sig-icon{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#005f73,#0a9396);color:white;display:grid;place-items:center;font-size:16px;box-shadow:0 4px 12px rgba(10,110,138,.25);}');
  H.push('.sig-lbl{font-size:9px;color:#94a3b8;font-weight:700;text-transform:uppercase;letter-spacing:.3px;}');
  H.push('.sig-name{font-size:12px;font-weight:900;color:#005f73;margin-top:1px;}');
  H.push('.sig-date{font-size:9.5px;color:#94a3b8;margin-top:1px;}');
  H.push('.seal{width:64px;height:64px;border:3px dashed #C9A84C;border-radius:50%;display:grid;place-items:center;color:#9A7B26;font-size:9px;font-weight:900;text-align:center;line-height:1.2;padding:6px;background:radial-gradient(circle,rgba(201,168,76,0.06),transparent 70%);}');
  H.push('@media print{');
  H.push('body{background:white!important;padding:0!important;}');
  H.push('.paper{box-shadow:none!important;border-radius:0!important;padding:5mm 5mm 4mm!important;max-width:100%!important;}');
  H.push('tr{page-break-inside:avoid!important;}');
  H.push('thead{display:table-header-group!important;}');
  H.push('.region-header{page-break-after:avoid!important;}');
  H.push('.summary-section,footer{page-break-inside:avoid!important;}');
  H.push('.region-header,.mv-pill,.region-count,thead th,tr.odd,.sum-card,.sig-block,.seal{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}');
  H.push('}');
  H.push('</style></head><body>');
  H.push('<div class="paper">');
  
  // Header — 3 أعمدة
  H.push('<div class="hdr">');
  // يسار: العلامة التجارية
  H.push('<div class="hdr-brand">');
  H.push('<div class="mark">S</div>');
  H.push('<div><h1>SkyTouch Operations</h1><small>نظام إدارة العمليات</small></div>');
  H.push('</div>');
  // وسط: التاريخ كبير
  H.push('<div class="hdr-date-center">');
  H.push('<div class="big-date">📅 ' + date + '</div>');
  H.push('</div>');
  // يمين: عنوان التقرير
  H.push('<div class="hdr-meta">');
  H.push('<div class="title">📋 ' + printTitle + '</div>');
  H.push('</div>');
  H.push('</div>');
  
  // ⚠️ تم حذف Info-bar العلوي (ملخص مكرر)
  
  H.push(sectionsHTML);
  
  // Summary (يظهر مرة واحدة قبل التوقيع)
  H.push('<div class="summary-section">');
  H.push('<h3 class="summary-title">📊 ملخص التقرير</h3>');
  H.push('<div class="summary-grid">');
  H.push('<div class="sum-card s1"><div class="sum-lbl">🚍 الرحلات</div><div class="sum-val">' + trips.length + '</div></div>');
  H.push('<div class="sum-card s2"><div class="sum-lbl">🗺️ المناطق</div><div class="sum-val">' + regionCount + '</div></div>');
  H.push('<div class="sum-card s3"><div class="sum-lbl">✅ مُعيَّن</div><div class="sum-val">' + assigned + '</div></div>');
  H.push('<div class="sum-card s4"><div class="sum-lbl">👥 الركاب</div><div class="sum-val">' + totalPax + '</div></div>');
  H.push('<div class="sum-card s5"><div class="sum-lbl">🚌 بدون سائق</div><div class="sum-val">' + unassigned + '</div></div>');
  H.push('</div></div>');
  
  // Footer
  H.push('<footer>');
  if (includeSignature) {
    H.push('<div class="sig-block"><div class="sig-icon">👤</div><div>');
    H.push('<div class="sig-lbl">إدارة التشغيل</div>');
    H.push('<div class="sig-name">' + userName + '</div>');
    H.push('<div class="sig-date">' + printDate + '</div>');
    H.push('</div></div>');
  }
  H.push('<div style="text-align:center;font-size:10px;color:#94a3b8;font-weight:700;flex:1;line-height:1.4;">📌 وثيقة رسمية من ' + companyName + '<br>للاستفسار: تواصل مع إدارة العمليات</div>');
  H.push('<div class="seal">معتمد<br>' + companyName + '</div>');
  H.push('</footer>');
  
  H.push('</div>');
  H.push(_skCloseScript_({ skipCloseScript: !!options.skipCloseScript }));
  H.push('</body></html>');
  
  return H.join('');
}

// ═══════════════════════════════════════════════════════════════════
// 🚐 قالب طلب خدمة نقل — نسخة نظيفة (QR خارجي، A4 أفقي)
// ═══════════════════════════════════════════════════════════════════
function driverAI_buildTransportCardHTML_(trips, options) {
  trips = Array.isArray(trips) ? trips : [];
  options = options || {};
  if (!trips.length) return driverAI_buildBatchTableHTML_([], options);

  var first = trips[0] || {};
  var opNo = String(first.Operation_Number || '---');
  var groupNo = String(first.Group_Number || '---');
  var umrahCo = String(first.Umrah_Company || '');
  var agent = String(first.Foreign_Agent || '');
  var paxCount = String(first.Pax_Count || '-');
  var vehicleType = String(first.Buses_Needed || '-');
  var leaderMobile = String(first.Group_Leader_Mobile || '-');
  var date = String(first.Date || options.date || '').replace(/-/g, '/');
  var userName = options.userName || 'إدارة التشغيل';
  var companyName = options.companyName || 'SkyTouch';
  var fileName = options.fileName || (opNo + ' ' + date);
  var logoUrl = 'https://drive.google.com/thumbnail?id=1-IHBaKNfQLEeCBss6nmnK0Rtqp4HS4-M&sz=w1000';
  var printDate = new Date().toLocaleDateString('en-GB');
  var qrText = opNo + '|' + date + '|' + (groupNo !== '---' ? groupNo.substring(0, 30) : '');
  // ✅ استخدم base64 إن وُجد (أسرع + يُطبع في PDF) وإلا URL
  var qrUrl = options.qrBase64 || ('https://api.qrserver.com/v1/create-qr-code/?size=144x144&margin=1&data=' + encodeURIComponent(qrText));

  function getLocIcon(loc) {
    if (!loc) return '📍';
    var l = loc.toLowerCase();
    if (l.includes('مطار') || l.includes('airport')) return '✈️';
    if (l.includes('مكة') || l.includes('makkah')) return '🕋';
    if (l.includes('مدينة') || l.includes('madinah')) return '🕌';
    if (l.includes('جدة') || l.includes('jeddah')) return '🏙️';
    return '📍';
  }
  function getMvStyle(mv) {
    if (!mv) return { icon: '🚍', color: '#475569', bg: '#f1f5f9' };
    var m = mv.toLowerCase();
    if (m.includes('وصول') || m.includes('استقبال')) return { icon: '🛬', color: '#166534', bg: 'radial-gradient(circle at 30% 30%,#dcfce7,#f0fdf4)' };
    if (m.includes('مغادرة')) return { icon: '🛫', color: '#991b1b', bg: 'radial-gradient(circle at 30% 30%,#fee2e2,#fef2f2)' };
    if (m.includes('مزارات')) return { icon: '🕌', color: '#92400e', bg: 'radial-gradient(circle at 30% 30%,#fef3c7,#fffbeb)' };
    if (m.includes('بين المدن')) return { icon: '🚌', color: '#0c4a6e', bg: 'radial-gradient(circle at 30% 30%,#e0f2fe,#f0f9ff)' };
    return { icon: '🚍', color: '#475569', bg: '#f1f5f9' };
  }
  function fmtTime(arrival, flight) {
    var r = '';
    if (arrival && String(arrival).trim() && String(arrival).trim() !== '---') {
      r += '<div style="font-weight:900;color:#0F172A;font-size:14px;direction:ltr;font-family:Cairo,monospace;">⏰ ' + arrival + '</div>';
    }
    if (flight && String(flight).trim() && String(flight).trim() !== '---') {
      r += '<div style="margin-top:4px;display:inline-block;background:linear-gradient(135deg,#0A6E8A,#005f73);color:#FFF;font-weight:900;font-size:11px;direction:ltr;font-family:Cairo,monospace;padding:2px 8px;border-radius:5px;">✈️ ' + flight + '</div>';
    }
    return r || '—';
  }

  var H = [];
  H.push('<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8">');
  H.push('<title>' + fileName + '</title>');
  H.push('<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&family=Tajawal:wght@400;500;700;800;900&display=swap" rel="stylesheet">');
  H.push('<style>');
  H.push('@page{size:A4 landscape;margin:3mm;}');
  H.push('*{margin:0;padding:0;box-sizing:border-box;}');
  H.push('body{font-family:Tajawal,sans-serif;background:#e5e7eb;padding:20px;-webkit-print-color-adjust:exact;print-color-adjust:exact;display:flex;justify-content:center;min-height:100vh;}');
  H.push('.paper{background:white;width:100%;max-width:290mm;padding:4mm 6mm 3mm;position:relative;border-top:6px solid #005f73;box-shadow:0 10px 30px rgba(0,0,0,0.25);}');
  H.push('.hdr{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding-bottom:8px;border-bottom:3px solid #005f73;margin-bottom:10px;gap:12px;}');
  H.push('.hdr-brand{display:flex;align-items:center;gap:10px;justify-self:start;}');
  H.push('.hdr-brand .logo{width:52px;height:52px;border-radius:11px;border:2px solid #e2e8f0;display:grid;place-items:center;background:white;padding:3px;}');
  H.push('.hdr-brand .logo img{width:46px;height:46px;object-fit:contain;}');
  H.push('.hdr-brand .name{font-family:Cairo,sans-serif;font-size:20px;font-weight:900;color:#005f73;letter-spacing:1px;line-height:1;}');
  H.push('.hdr-brand .sub{font-size:10px;color:#94a3b8;font-weight:600;display:block;margin-top:2px;}');
  H.push('.hdr-center{justify-self:center;text-align:center;}');
  H.push('.hdr-qr-box{display:inline-block;background:white;border:2px solid #005f73;border-radius:10px;padding:5px;box-shadow:0 4px 14px rgba(10,110,138,0.15);}');
  H.push('.hdr-qr-box img{width:72px;height:72px;display:block;border-radius:6px;}');
  H.push('.hdr-qr-lbl{font-size:9px;color:#94a3b8;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;margin-top:3px;}');
  H.push('.hdr-meta{text-align:left;justify-self:end;direction:rtl;}');
  H.push('.hdr-meta .title{font-size:15px;font-weight:900;color:#005f73;line-height:1.3;}');
  H.push('.hdr-meta .badge{display:inline-block;background:#005f73;color:white;padding:3px 12px;border-radius:20px;font-weight:900;font-size:12px;margin-top:4px;}');
  H.push('.msg-box{background:linear-gradient(135deg,#f0f9ff,#f8fafc);border-right:5px solid #005f73;padding:8px 14px;margin-bottom:8px;border-radius:8px;text-align:center;font-size:13px;font-weight:700;color:#1e293b;line-height:1.7;}');
  H.push('.card-strip{display:flex;flex-wrap:wrap;gap:8px;margin:3mm 0 4mm;justify-content:center;}');
  H.push('.mini-card{background:white;border-radius:12px;padding:8px 10px;flex:1 1 90px;min-width:90px;max-width:150px;text-align:center;box-shadow:0 4px 12px rgba(0,0,0,0.04);border:1px solid #f1f5f9;position:relative;min-height:66px;display:flex;flex-direction:column;justify-content:center;align-items:center;}');
  H.push('.mini-card::before{content:"";position:absolute;top:0;left:12%;right:12%;height:4px;border-radius:0 0 10px 10px;}');
  H.push('.mini-card .icon{font-size:16px;line-height:1;}');
  H.push('.mini-card .lbl{font-size:8px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.5px;margin-top:2px;}');
  H.push('.mini-card .val{font-size:13.5px;font-weight:900;color:#0f172a;margin-top:2px;word-break:break-word;}');
  H.push('.c-red::before{background:#dc2626;} .c-red .val{color:#dc2626;font-size:17px;}');
  H.push('.c-blue::before{background:#005f73;} .c-blue .val{color:#005f73;}');
  H.push('.c-orange::before{background:#d35400;} .c-orange .val{color:#d35400;font-size:15px;}');
  H.push('.c-green::before{background:#047857;} .c-green .val{color:#047857;font-size:12px;}');
  H.push('.c-purple::before{background:#1e3a5f;} .c-purple .val{color:#1e3a5f;font-size:12px;}');
  H.push('.c-teal::before{background:#0d9488;} .c-teal .val{color:#0d9488;font-size:13px;}');
  H.push('.c-navy::before{background:#6B3FA0;} .c-navy .val{color:#6B3FA0;font-size:12px;}');
  H.push('.tbl-wrap{border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;}');
  H.push('table{width:100%;border-collapse:collapse;font-size:10.5px;}');
  H.push('thead th{background:#005f73;color:white;padding:7px 4px;border:1px solid #004c5c;font-weight:800;font-size:10px;text-align:center;}');
  H.push('td{padding:6px 4px;border:1px solid #e2e8f0;text-align:center;color:#1e293b;font-size:10.5px;line-height:1.4;}');
  H.push('tr.even{background:white;} tr.odd{background:#f8fafc;}');
  H.push('.footer{margin:3mm 0 2mm;border-top:2px solid #e2e8f0;padding-top:8px;display:flex;justify-content:space-between;align-items:center;gap:10px;background:#f8fafc;padding:10px 14px;border-radius:10px;}');
  H.push('.sig-block{display:flex;align-items:center;gap:10px;padding:6px 12px;background:white;border-radius:10px;border-right:4px solid #005f73;}');
  H.push('.sig-icon{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#005f73,#0a9396);color:white;display:grid;place-items:center;font-size:16px;}');
  H.push('.sig-lbl{font-size:9px;color:#94a3b8;font-weight:700;text-transform:uppercase;}');
  H.push('.sig-name{font-size:12px;font-weight:900;color:#005f73;margin-top:1px;}');
  H.push('.seal{width:64px;height:64px;border:3px dashed #C9A84C;border-radius:50%;display:grid;place-items:center;color:#9A7B26;font-size:9px;font-weight:900;text-align:center;line-height:1.2;padding:6px;background:radial-gradient(circle,rgba(201,168,76,0.06),transparent 70%);}');
  H.push('@media print{body{background:white;padding:0;}.paper{box-shadow:none;width:100%;min-height:auto;padding:3mm 4mm;}');
  H.push('tr{page-break-inside:avoid!important;}.footer{page-break-inside:avoid!important;page-break-before:avoid!important;}');
  H.push('.hdr,.card-strip,.msg-box,.tbl-wrap,.footer{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}}');
  H.push('</style></head><body>');
  H.push('<div class="paper">');

  // Header
  H.push('<div class="hdr">');
  H.push('<div class="hdr-brand"><div class="logo"><img src="' + logoUrl + '" onerror="this.style.display=\'none\';"></div>');
  H.push('<div><div class="name">SKY TOUCH</div><span class="sub">نظام إدارة العمليات</span></div></div>');
  H.push('<div class="hdr-center"><div class="hdr-qr-box"><img src="' + qrUrl + '" alt="QR"></div><div class="hdr-qr-lbl">تشغيل #' + opNo + '</div></div>');
  H.push('<div class="hdr-meta"><div class="title">🚐 طلب خدمة نقل</div><div class="badge">#' + opNo + '</div></div>');
  H.push('</div>');

  // Message
  H.push('<div class="msg-box">السلام عليكم ورحمة الله وبركاته،<br>يرجى التكرم <strong style="color:#d35400;">باعتماد تشغيل رقم (' + opNo + ')</strong> وابلاغنا باستلامه. وفي حال عدم إمكانية التنفيذ لأي سبب، نرجو إبلاغنا فوراً، مع فائق الشكر والتقدير.</div>');

  // Cards strip
  H.push('<div class="card-strip">');
  H.push('<div class="mini-card c-red"><span class="icon">🔢</span><span class="lbl">رقم التشغيل</span><span class="val">' + opNo + '</span></div>');
  H.push('<div class="mini-card c-blue"><span class="icon">🗂️</span><span class="lbl">رقم المجموعة</span><span class="val">' + groupNo + '</span></div>');
  H.push('<div class="mini-card c-orange"><span class="icon">👥</span><span class="lbl">الركاب</span><span class="val">' + paxCount + '</span></div>');
  H.push('<div class="mini-card c-green"><span class="icon">🤝</span><span class="lbl">الوكيل</span><span class="val">' + (agent || '—') + '</span></div>');
  H.push('<div class="mini-card c-purple"><span class="icon">🕋</span><span class="lbl">شركة العمرة</span><span class="val">' + (umrahCo || '—') + '</span></div>');
  H.push('<div class="mini-card c-teal"><span class="icon">🚌</span><span class="lbl">نوع المركبة</span><span class="val">' + vehicleType + '</span></div>');
  H.push('<div class="mini-card c-navy"><span class="icon">👤</span><span class="lbl">رئيس المجموعة</span><span class="val">' + leaderMobile + '</span></div>');
  H.push('</div>');

  // Table
  H.push('<div class="tbl-wrap"><table>');
  H.push('<thead><tr>');
  H.push('<th style="width:32px;">#</th>');
  H.push('<th style="width:80px;">📅 التاريخ</th>');
  H.push('<th style="width:160px;">🗺️ المسار</th>');
  H.push('<th style="width:100px;">🚍 الحركة</th>');
  H.push('<th style="width:130px;">⏰ الحضور / الرحلة</th>');
  H.push('<th style="width:150px;">📝 ملاحظات</th>');
  H.push('</tr></thead><tbody>');
  trips.forEach(function(t, i) {
    var rowClass = (i % 2 === 0) ? 'even' : 'odd';
    var mv = String(t.Movement_Type || '');
    var mvs = getMvStyle(mv);
    var fromIcon = getLocIcon(t.From);
    var toIcon = getLocIcon(t.To);
    var route = '';
    if (t.From) route += '<div style="font-weight:800;font-size:11px;color:#1e293b;line-height:1.45;text-align:right;">' + fromIcon + ' ' + t.From + '</div>';
    if (t.To) route += '<div style="font-weight:800;font-size:11px;color:#0A6E8A;line-height:1.45;text-align:right;margin-top:2px;">' + toIcon + ' <span style="color:#C9A84C;font-weight:900;">←</span> ' + t.To + '</div>';
    if (!route) route = '—';
    var tf = fmtTime(t.Vehicle_Arrival_Time || '', t.Flight_Number_Time || '');
    H.push('<tr class="' + rowClass + '">');
    H.push('<td style="font-weight:900;color:#0A6E8A;font-size:12px;background:#e8f4f8;">' + (i + 1) + '</td>');
    H.push('<td style="font-weight:900;color:#005f73;font-family:Cairo,monospace;">' + (t.Date || '—') + '</td>');
    H.push('<td>' + route + '</td>');
    H.push('<td><span style="background:' + mvs.bg + ';color:' + mvs.color + ';padding:3px 8px;border-radius:100px;font-size:10px;font-weight:900;display:inline-block;">' + mvs.icon + ' ' + (mv || '—') + '</span></td>');
    H.push('<td>' + tf + '</td>');
    H.push('<td style="font-size:10px;color:#64748b;">' + (t.Notes || '') + '</td>');
    H.push('</tr>');
  });
  H.push('</tbody></table></div>');

  // Footer
  H.push('<div class="footer">');
  H.push('<div class="sig-block"><div class="sig-icon">👤</div><div>');
  H.push('<div class="sig-lbl">إدارة التشغيل</div>');
  H.push('<div class="sig-name">' + userName + '</div>');
  H.push('<div style="font-size:9px;color:#94a3b8;">' + printDate + '</div>');
  H.push('</div></div>');
  H.push('<div style="text-align:center;font-size:10px;color:#94a3b8;font-weight:700;flex:1;">📌 وثيقة رسمية من ' + companyName + '</div>');
  H.push('<div class="seal">معتمد<br>' + companyName + '</div>');
  H.push('</div>');

  H.push('</div>');
  // ✅ سكربت الطباعة التلقائية (يُتخطى عند الطباعة من الخارج)
  if (!options.skipAutoPrint) {
    H.push('<script>setTimeout(function(){window.focus();window.print();},600);window.onafterprint=function(){setTimeout(function(){try{window.close();}catch(e){}},400);};<\/script>');
  }
  H.push('</body></html>');
  return H.join('');
}

function driverAI_buildPrintHTML_(trips, options) {
  var date = options.date || '';
  var userName = options.userName || 'إدارة التشغيل';
  var companyName = options.companyName || 'SkyTouch';
  var includeQR = options.includeQR !== false;
  var includeSignature = options.includeSignature !== false;
  var layout = options.layout || 'table'; // 'table' | 'card'
  var printType = options.type || 'batch';
  
  // عنوان الطباعة
  var titles = {
    single: 'بطاقة تشغيل',
    batch: 'جدول التشغيلات — كامل',
    'by-transport': 'جدول التشغيلات — ' + (options.filterName || 'شركة النقل'),
    'by-umrah': 'جدول التشغيلات — ' + (options.filterName || 'شركة العمرة'),
    'by-region': 'جدول التشغيلات — ' + (options.filterName || 'المنطقة'),
    assigned: 'التشغيلات المُعيَّنة',
    unassigned: 'التشغيلات بدون سائق'
  };
  var printTitle = titles[printType] || 'بطاقات التشغيل';
  
  // ═══ CSS ═══
  var css = 
    '*{margin:0;padding:0;box-sizing:border-box;}' +
    'body{font-family:Tajawal,Cairo,sans-serif;background:#f1f5f9;padding:14px;}' +
    '@page{size:A4 landscape;margin:8mm;}' +
    '.paper{background:#fff;max-width:287mm;margin:0 auto;padding:10mm 8mm;border-radius:12px;box-shadow:0 10px 40px rgba(0,0,0,.10);}' +
    
    // Header
    '.hdr{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #0A6E8A;padding-bottom:12px;margin-bottom:14px;gap:14px;}' +
    '.hdr-brand{display:flex;align-items:center;gap:12px;}' +
    '.hdr-brand .mark{width:48px;height:48px;border-radius:13px;background:linear-gradient(135deg,#0A6E8A,#0A8BA8);color:#fff;display:grid;place-items:center;font-size:24px;font-weight:900;box-shadow:0 6px 16px rgba(10,110,138,.30);}' +
    '.hdr-brand h1{font-size:19px;font-weight:900;color:#0A6E8A;line-height:1.15;}' +
    '.hdr-brand small{font-size:10px;color:#94a3b8;font-weight:600;letter-spacing:.3px;}' +
    '.hdr-meta{text-align:left;direction:rtl;}' +
    '.hdr-meta .title{font-size:15px;font-weight:900;color:#0A6E8A;}' +
    '.hdr-meta .date-badge{display:inline-block;background:#C9A84C;color:#fff;padding:4px 14px;border-radius:100px;font-weight:900;font-size:12px;margin-top:4px;}' +
    '.hdr-meta .count-badge{background:#0A6E8A;color:#fff;padding:3px 10px;border-radius:100px;font-size:11px;font-weight:800;margin-inline-start:6px;}' +
    
    // Info bar
    '.info-bar{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;padding:10px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;margin-bottom:12px;}' +
    '.info-bar .item{text-align:center;}' +
    '.info-bar .lbl{font-size:9px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:.3px;display:block;}' +
    '.info-bar .val{font-size:14px;font-weight:900;color:#0f172a;}' +
    
    // Main table
    'table{width:100%;border-collapse:collapse;font-size:11.5px;}' +
    'thead th{background:linear-gradient(180deg,#0A6E8A 0%,#064A5F 100%);color:#fff;font-size:11px;font-weight:800;text-align:right;padding:11px 8px;border:1px solid #064A5F;letter-spacing:.3px;white-space:nowrap;}' +
    'thead th small{display:block;font-size:9px;font-weight:500;opacity:.8;}' +
    'thead th.th-seq{width:36px;text-align:center;}' +
    'thead th.th-op{width:80px;}' +
    'thead th.th-grp{width:110px;}' +
    'thead th.th-tr{width:110px;}' +
    'thead th.th-drv{width:180px;}' +
    'thead th.th-pl{width:80px;text-align:center;}' +
    'thead th.th-tm{width:65px;text-align:center;}' +
    'thead th.th-rt{min-width:200px;}' +
    'thead th.th-nt{width:140px;}' +
    'tbody td{padding:9px 8px;border:1px solid #e2e8f0;vertical-align:middle;font-size:11.5px;}' +
    'tbody tr:nth-child(even) td{background:#f8fafc;}' +
    'tbody tr:hover td{background:#f0f9ff;}' +
    'tbody td.seq{text-align:center;font-weight:900;color:#0A6E8A;background:#e8f4f8!important;}' +
    'tbody td.op{font-weight:900;color:#0A6E8A;font-family:Cairo,monospace;letter-spacing:.4px;}' +
    'tbody td.grp{font-weight:800;color:#B45309;font-family:Cairo,monospace;text-align:center;}' +
    'tbody td.tr-badge{text-align:center;}' +
    'tbody .tr-badge-inner{display:inline-block;padding:3px 8px;background:rgba(10,110,138,.10);color:#0A6E8A;border-radius:100px;font-size:10.5px;font-weight:800;max-width:105px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    'tbody td.drv .name{font-weight:900;color:#0f172a;font-size:12px;}' +
    'tbody td.drv .phone{font-weight:700;color:#64748b;font-size:10.5px;direction:ltr;}' +
    'tbody td.drv.empty .name{color:#EF4444;font-style:italic;font-weight:600;}' +
    'tbody td.pl{text-align:center;font-weight:900;font-family:Cairo,monospace;}' +
    'tbody td.tm{text-align:center;font-weight:900;direction:ltr;font-size:12.5px;}' +
    'tbody td.rt{font-size:11px;font-weight:700;color:#334155;}' +
    'tbody td.rt .flow{display:flex;align-items:center;gap:4px;}' +
    'tbody td.rt .pt{background:rgba(10,110,138,.08);padding:2px 6px;border-radius:5px;font-size:10.5px;}' +
    'tbody td.rt .arr{color:#C9A84C;font-weight:900;}' +
    'tbody td.nt{font-size:10px;color:#64748b;line-height:1.4;}' +
    
    // Movement type colors
    '.mv-pill{display:inline-block;padding:3px 10px;border-radius:100px;font-size:10.5px;font-weight:900;white-space:nowrap;}' +
    '.mv-arrival{background:#dcfce7;color:#166534;}' +
    '.mv-departure{background:#fee2e2;color:#991b1b;}' +
    '.mv-ziyarah{background:#fef3c7;color:#92400e;}' +
    '.mv-intercity{background:#dbeafe;color:#1e40af;}' +
    '.mv-default{background:#f1f5f9;color:#475569;}' +
    
    // Footer
    '.ftr{margin-top:16px;padding-top:12px;border-top:2px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;}' +
    '.ftr .sig-block{display:flex;align-items:center;gap:12px;padding:8px 16px;background:#f1f5f9;border-right:4px solid #0A6E8A;border-radius:8px;}' +
    '.ftr .sig-block .lbl{font-size:9px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:.3px;}' +
    '.ftr .sig-block .name{font-size:13px;font-weight:900;color:#0A6E8A;}' +
    '.ftr .sig-block .date{font-size:10px;color:#64748b;font-weight:600;}' +
    '.ftr .seal{width:80px;height:80px;border:3px dashed #C9A84C;border-radius:50%;display:grid;place-items:center;color:#C9A84C;font-size:10px;font-weight:900;text-align:center;line-height:1.2;}' +
    '.ftr .note{font-size:10.5px;color:#94a3b8;text-align:center;font-weight:600;flex:1;}' +
    
    // QR
    '.qr-inline{width:44px;height:44px;background:#fff;border:1.5px solid #e2e8f0;border-radius:6px;padding:2px;box-shadow:0 2px 6px rgba(0,0,0,.08);}' +
    '.qr-inline img{width:100%;height:100%;display:block;}' +
    
    // Print mode
    '@media print{' +
      'body{background:#fff;padding:0;}' +
      '.paper{box-shadow:none;border-radius:0;padding:8mm 6mm;max-width:100%;}' +
      '.hdr{border-bottom-width:3px;}' +
      'thead th{background:#0A6E8A!important;-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
      'tbody tr:nth-child(even) td{background:#f8fafc!important;-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
      '.mv-pill,.tr-badge-inner,.seq{background-color:inherit!important;-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
      '.paper{page-break-inside:auto;}' +
    'tr{page-break-inside:avoid;}' +
    'table{page-break-inside:auto;}' +
    'tr{page-break-inside:avoid!important;page-break-after:auto;}' +
    'thead{display:table-header-group;}' +
    'tfoot{display:table-footer-group;}' +
    '}' +
    
    // Responsive
    '@media (max-width:760px){' +
      '.info-bar{grid-template-columns:repeat(3,1fr);}' +
      'table{font-size:10px;}' +
      'thead th,tbody td{padding:5px 4px;}' +
    '}';
  
  // ═══ HTML ═══
  var html = '<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8">';
  html += '<title>' + printTitle + ' · ' + date + '</title>';
  html += '<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;600;700;800;900&family=Cairo:wght@400;700;900&display=swap" rel="stylesheet">';
  html += '<style>' + css + '</style></head><body>';
  html += '<div class="paper">';
  
  // Header
  html += '<div class="hdr">';
  html += '<div class="hdr-brand">';
  html += '<div class="mark">S</div>';
  html += '<div><h1>SkyTouch Operations</h1><small>نظام إدارة العمليات — قسم النقل</small></div>';
  html += '</div>';
  html += '<div class="hdr-meta">';
  html += '<div class="title">📋 ' + printTitle + '</div>';
  html += '<span class="date-badge">📅 ' + date + '</span>';
  html += '<span class="count-badge">' + trips.length + ' رحلة</span>';
  html += '</div>';
  html += '</div>';
  
  // Info bar
  var totalPax = 0;
  var uniqueOps = {};
  var uniqueGroups = {};
  var uniqueDrivers = {};
  trips.forEach(function(t) {
    if (t.Pax_Count) totalPax += parseInt(t.Pax_Count) || 0;
    if (t.Operation_Number) uniqueOps[t.Operation_Number] = true;
    if (t.Group_Number) uniqueGroups[t.Group_Number] = true;
    var driverName = String(t.Main_Driver || '').split('\n')[0].trim();
    if (driverName) uniqueDrivers[driverName] = true;
  });
  
  html += '<div class="info-bar">';
  html += '<div class="item"><span class="lbl">إجمالي الرحلات</span><span class="val">' + trips.length + '</span></div>';
  html += '<div class="item"><span class="lbl">التشغيلات</span><span class="val">' + Object.keys(uniqueOps).length + '</span></div>';
  html += '<div class="item"><span class="lbl">المجموعات</span><span class="val">' + Object.keys(uniqueGroups).length + '</span></div>';
  html += '<div class="item"><span class="lbl">السائقون</span><span class="val">' + Object.keys(uniqueDrivers).length + '</span></div>';
  html += '<div class="item"><span class="lbl">إجمالي الركاب</span><span class="val">' + totalPax + '</span></div>';
  html += '<div class="item"><span class="lbl">التاريخ</span><span class="val" style="direction:ltr;font-size:12px;">' + date + '</span></div>';
  html += '</div>';
  
  // ═══ Table Layout (batch) ═══
  if (layout === 'table') {
    html += '<table>';
    html += '<thead><tr>';
    html += '<th class="th-seq">#<small>Seq</small></th>';
    html += '<th class="th-op">🔢 التشغيل<small>Op</small></th>';
    html += '<th class="th-grp">🗂️ المجموعة<small>Group</small></th>';
    html += '<th class="th-tr">🏢 النقل<small>Transport</small></th>';
    html += '<th class="th-drv">🚗 السائق<small>Driver</small></th>';
    html += '<th class="th-pl">🅿️ اللوحة<small>Plate</small></th>';
    html += '<th class="th-tm">⏰ الوقت<small>Time</small></th>';
    html += '<th class="th-rt">📍 المسار<small>Route</small></th>';
    html += '<th>🚍 الحركة<small>Type</small></th>';
    html += '<th class="th-nt">📝 ملاحظات<small>Notes</small></th>';
    html += '</tr></thead><tbody>';
    
    trips.forEach(function(t, i) {
      var driverName = '', driverPhone = '';
      var driverLines = String(t.Main_Driver || '').split('\n');
      driverName = (driverLines[0] || '—').trim();
      driverPhone = (driverLines[1] || '').trim();
      
      var mv = String(t.Movement_Type || '');
      var mvClass = 'mv-default';
      if (/وصول|استقبال/.test(mv)) mvClass = 'mv-arrival';
      else if (/مغادرة/.test(mv)) mvClass = 'mv-departure';
      else if (/مزارات/.test(mv)) mvClass = 'mv-ziyarah';
      else if (/بين المدن|تنقل/.test(mv)) mvClass = 'mv-intercity';
      
      var driverEmpty = !driverName || driverName === '—' ? ' empty' : '';
      
      html += '<tr>';
      html += '<td class="seq">' + (i + 1) + '</td>';
      html += '<td class="op">' + (t.Operation_Number || '—') + '</td>';
      html += '<td class="grp">' + (t.Group_Number || '—') + '</td>';
      html += '<td class="tr-badge"><span class="tr-badge-inner">' + (t.Transport_Company || t.Main_Transport_Company || '—') + '</span></td>';
      html += '<td class="drv' + driverEmpty + '">';
      html += '<div class="name">' + driverName + '</div>';
      if (driverPhone) html += '<div class="phone">📱 ' + driverPhone + '</div>';
      html += '</td>';
      html += '<td class="pl">' + (t.Plate_Number || '—') + '</td>';
      html += '<td class="tm">' + (t.Vehicle_Arrival_Time || '—') + '</td>';
      html += '<td class="rt"><div class="flow"><span class="pt">' + (t.From || '—') + '</span><span class="arr">←</span><span class="pt">' + (t.To || '—') + '</span></div></td>';
      html += '<td><span class="mv-pill ' + mvClass + '">' + (mv || '—') + '</span></td>';
      html += '<td class="nt">' + (t.Notes || '') + '</td>';
      html += '</tr>';
    });
    
    html += '</tbody></table>';
  } else {
    // ═══ Card layout (single) ═══
    var t = trips[0];
    var driverLines = String(t.Main_Driver || '').split('\n');
    var driverName = (driverLines[0] || '—').trim();
    var driverPhone = (driverLines[1] || '').trim();
    var mv = String(t.Movement_Type || '');
    var mvClass = 'mv-default';
    if (/وصول|استقبال/.test(mv)) mvClass = 'mv-arrival';
    else if (/مغادرة/.test(mv)) mvClass = 'mv-departure';
    else if (/مزارات/.test(mv)) mvClass = 'mv-ziyarah';
    else if (/بين المدن|تنقل/.test(mv)) mvClass = 'mv-intercity';
    
    html += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px 20px;font-size:13px;">';
    
    function row(l, v, full) {
      if (!v) return '';
      return '<div style="border-bottom:1px dashed #e2e8f0;padding:8px 0;' + (full ? 'grid-column:1/-1;' : '') + '">' +
        '<span style="color:#64748b;font-size:10.5px;font-weight:700;display:block;margin-bottom:2px;">' + l + '</span>' +
        '<span style="color:#0f172a;font-size:14px;font-weight:900;">' + v + '</span>' +
      '</div>';
    }
    
    html += row('🔢 رقم التشغيل', t.Operation_Number);
    html += row('🗂️ رقم المجموعة', t.Group_Number);
    html += row('📅 التاريخ', t.Date);
    html += row('⏰ وقت الحضور', t.Vehicle_Arrival_Time);
    html += row('📍 المسار', (t.From || '—') + ' ← ' + (t.To || '—'), true);
    html += row('🚍 نوع الحركة', '<span class="mv-pill ' + mvClass + '">' + (mv || '—') + '</span>');
    html += row('👥 عدد الركاب', t.Pax_Count);
    html += row('🤝 الوكيل', t.Foreign_Agent);
    html += row('🕋 شركة العمرة', t.Umrah_Company);
    html += row('🏢 شركة النقل', t.Transport_Company || t.Main_Transport_Company);
    html += row('👤 رئيس المجموعة', t.Group_Leader_Mobile);
    html += '</div>';
    
    // Driver box
    html += '<div style="margin-top:20px;padding:16px 20px;background:linear-gradient(135deg,rgba(10,110,138,.06),rgba(201,168,76,.03));border-right:5px solid #0A6E8A;border-radius:10px;">';
    html += '<div style="font-size:10.5px;color:#64748b;font-weight:700;margin-bottom:6px;letter-spacing:.3px;">🚗 السائق المسؤول</div>';
    html += '<div style="font-size:19px;font-weight:900;color:#0A6E8A;margin-bottom:6px;">' + driverName + '</div>';
    if (driverPhone) html += '<span style="font-size:13px;font-weight:800;color:#0f172a;direction:ltr;display:inline-block;margin-inline-end:16px;">📱 ' + driverPhone + '</span>';
    if (t.Plate_Number) html += '<span style="font-size:13px;font-weight:900;color:#0f172a;background:#fff;padding:3px 12px;border-radius:8px;border:1.5px solid #0A6E8A;font-family:Cairo,monospace;display:inline-block;">🅿️ ' + t.Plate_Number + '</span>';
    html += '</div>';
  }
  
  // ═══ Footer ═══
  html += '<div class="ftr">';
  
  // Signature block
  if (includeSignature) {
    html += '<div class="sig-block">';
    html += '<i class="fas fa-user-tie" style="font-size:24px;color:#0A6E8A;font-family:FontAwesome;"></i>';
    html += '<div>';
    html += '<div class="lbl">إدارة التشغيل</div>';
    html += '<div class="name">' + userName + '</div>';
    html += '<div class="date">' + new Date().toLocaleDateString('ar-SA') + ' · ' + new Date().toLocaleTimeString('ar-SA', {hour:'2-digit',minute:'2-digit'}) + '</div>';
    html += '</div>';
    html += '</div>';
  }
  
  // Note
  html += '<div class="note">';
  html += '📌 وثيقة رسمية من ' + companyName + '<br>';
  html += 'للاستفسار: تواصل مع إدارة العمليات';
  html += '</div>';
  
  // Seal
  html += '<div class="seal">';
  html += '<div>معتمد<br>' + companyName + '</div>';
  html += '</div>';
  
  html += '</div>'; // ftr
  html += '</div>'; // paper
  html += '<script>window.onload=function(){setTimeout(function(){window.focus();window.print();},600);};window.onafterprint=function(){window.close();};<\/script>';
  html += '</body></html>';
  
  return html;
}


function buildSinglePrintCard_(trip, num, total, date, userName, companyName) {
  var opNum = trip.Operation_Number || '—';
  var driverName = '';
  var driverPhone = '';
  var plate = trip.Plate_Number || '—';
  
  // فصل اسم السائق عن الجوال
  var mainDriver = String(trip.Main_Driver || '');
  var driverLines = mainDriver.split('\n');
  driverName = (driverLines[0] || '—').trim();
  driverPhone = (driverLines[1] || '').trim();
  
  var h = '';
  h += '<div class="paper" style="position:relative;">';
  h += '<div class="pg-num">' + num + ' / ' + total + '</div>';
  
  // الترويسة
  h += '<div class="hdr">';
  h += '<div class="hdr-brand">';
  h += '<div class="mark">S</div>';
  h += '<div>';
  h += '<h1>SkyTouch Operations</h1>';
  h += '<small>نظام إدارة العمليات</small>';
  h += '</div>';
  h += '</div>';
  h += '<div class="hdr-meta">';
  h += '<div class="title">📋 بطاقة تشغيل</div>';
  h += '<div class="op-badge">#' + opNum + '</div>';
  h += '</div>';
  h += '</div>';
  
  // شبكة المعلومات
  h += '<div class="info-grid">';
  h += '<div class="info-item"><span class="lbl">📅 التاريخ</span><span class="val">' + (trip.Date || date || '—') + '</span></div>';
  h += '<div class="info-item"><span class="lbl">⏰ وقت الحضور</span><span class="val">' + (trip.Vehicle_Arrival_Time || '—') + '</span></div>';
  h += '<div class="info-item full"><span class="lbl">📍 المسار</span><span class="val">' + (trip.From || '—') + ' ← ' + (trip.To || '—') + '</span></div>';
  h += '<div class="info-item"><span class="lbl">🗂️ رقم المجموعة</span><span class="val">' + (trip.Group_Number || '—') + '</span></div>';
  h += '<div class="info-item"><span class="lbl">👥 عدد الركاب</span><span class="val">' + (trip.Pax_Count || '—') + '</span></div>';
  h += '<div class="info-item"><span class="lbl">🤝 الوكيل</span><span class="val">' + (trip.Foreign_Agent || '—') + '</span></div>';
  h += '<div class="info-item"><span class="lbl">🕋 شركة العمرة</span><span class="val">' + (trip.Umrah_Company || '—') + '</span></div>';
  h += '<div class="info-item"><span class="lbl">🏢 شركة النقل</span><span class="val">' + (trip.Transport_Company || '—') + '</span></div>';
  h += '<div class="info-item"><span class="lbl">✈️ الرحلة</span><span class="val">' + (trip.Flight_Number_Time || '—') + '</span></div>';
  h += '</div>';
  
  // بطاقة السائق
  h += '<div class="driver-box">';
  h += '<div class="name">🚗 ' + driverName + '</div>';
  if (driverPhone) h += '<span class="phone">📱 ' + driverPhone + '</span>';
  if (plate !== '—') h += '<span class="plate">🅿️ ' + plate + '</span>';
  h += '</div>';
  
  // التذييل
  h += '<div class="ftr">';
  h += '<div class="sig">👤 ' + userName + '</div>';
  h += '<div style="margin-top:6px;">🏢 ' + companyName + ' · ' + new Date().toLocaleDateString('en-GB') + '</div>';
  h += '</div>';
  
  h += '</div>';
  return h;
}


/**
 * 📊 إحصائيات للطباعة
 */
function driverAI_getPrintStats(date) {
  try {
    var result = driverAI_getOperationsForDate(date);
    if (result.status !== 'ok') return result;
    
    var ops = result.operations || [];
    var transports = {};
    var umrahs = {};
    var regions = { makkah: 0, madinah: 0, jeddah: 0, madinah_airport: 0, taif: 0 };
    
    ops.forEach(function(op) {
      if (op.Transport_Company) transports[op.Transport_Company] = (transports[op.Transport_Company] || 0) + 1;
      if (op.Umrah_Company) umrahs[op.Umrah_Company] = (umrahs[op.Umrah_Company] || 0) + 1;
      
      var loc = ((op.From || '') + ' ' + (op.To || '')).toLowerCase();
      if (/مكة|makkah/.test(loc)) regions.makkah++;
      if (/المدينة|madinah/.test(loc) && !/مطار/.test(loc)) regions.madinah++;
      if (/مطار.*جدة|jeddah.*airport/.test(loc)) regions.jeddah++;
      if (/مطار.*المدينة/.test(loc)) regions.madinah_airport++;
      if (/طائف|taif/.test(loc)) regions.taif++;
    });
    
    return {
      status: 'ok',
      date: date,
      total: ops.length,
      byTransport: transports,
      byUmrah: umrahs,
      byRegion: regions
    };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}


// ═══════════════════════════════════════════════════════════════════
// 2. تعديل رحلة يدوياً
// ═══════════════════════════════════════════════════════════════════

/**
 * ✏️ تعديل يدوي لبيانات السائق في رحلة
 * ⚠️ لا تلمس أي حقل غير السائق
 */
function driverAI_updateTripManually(payload) {
  // ⚡ نستخدم النسخة السريعة
  return saveDriverMergeUpdate_FAST(payload);
}


/**
 * 🔍 البحث عن رحلة موجودة مسبقاً (للـ "مسجل مسبقاً")
 */
function driverAI_findExistingTrip(opNumber, date) {
  try {
    if (!opNumber || !date) {
      return { status: 'not_found', message: 'بيانات ناقصة' };
    }
    
    var ops = getDriverMergeData(date) || [];
    var op = ops.find(function(o) {
      return String(o.Operation_Number || '').trim().toUpperCase() === String(opNumber).trim().toUpperCase();
    });
    
    if (!op) {
      return { status: 'not_found' };
    }
    
    var hasDriver = !!(op.Main_Driver && op.Main_Driver.trim() && op.Main_Driver !== 'TBA');
    
    return {
      status: hasDriver ? 'already_registered' : 'not_registered',
      operation: {
        Operation_Number: op.Operation_Number,
        Date: op.Date,
        Main_Driver: op.Main_Driver || '',
        Plate_Number: op.Plate_Number || '',
        Transport_Company: op.Transport_Company || '',
        From: op.From || '',
        To: op.To || '',
        Vehicle_Arrival_Time: op.Vehicle_Arrival_Time || '',
        Group_Number: op.Group_Number || '',
        Foreign_Agent: op.Foreign_Agent || '',
        Umrah_Company: op.Umrah_Company || '',
        Pax_Count: op.Pax_Count || '',
        Group_Leader_Mobile: op.Group_Leader_Mobile || ''
      }
    };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}


// ═══════════════════════════════════════════════════════════════════
// 3. الواتساب الجماعي
// ═══════════════════════════════════════════════════════════════════

/**
 * 📱 بناء رسائل واتساب جماعية
 * @param {Object} payload
 *   @param {Array} payload.trips - الرحلات
 *   @param {String} payload.target - 'driver' | 'leader' | 'both'
 *   @param {String} payload.date
 *   @param {String} payload.userEmail
 */
function driverAI_bulkWhatsApp(payload) {
  try {
    var trips = payload.trips || [];
    var target = payload.target || 'driver';
    var date = payload.date || '';
    
    if (!trips.length) {
      return { status: 'error', message: 'لا توجد رحلات' };
    }
    
    var messages = [];
    var skipped = [];
    
    trips.forEach(function(trip) {
      var op = trip.Operation_Number || '—';
      
      // بيانات السائق
      var driverLines = String(trip.Main_Driver || '').split('\n');
      var driverName = (driverLines[0] || '').trim();
      var driverPhone = (driverLines[1] || '').trim();
      
      // تنظيف الجوال
      var cleanDriverPhone = driverPhone ? cleanPhoneForWhatsApp_(driverPhone) : '';
      var cleanLeaderPhone = trip.Group_Leader_Mobile ? cleanPhoneForWhatsApp_(trip.Group_Leader_Mobile) : '';
      
      // رسالة السائق
      if (target === 'driver' || target === 'both') {
        if (cleanDriverPhone && driverName) {
          messages.push({
            target: 'driver',
            op: op,
            name: driverName,
            phone: cleanDriverPhone,
            message: buildDriverMessage_(trip, driverName)
          });
        } else {
          skipped.push({ op: op, reason: 'لا يوجد جوال للسائق' });
        }
      }
      
      // رسالة رئيس المجموعة
      if (target === 'leader' || target === 'both') {
        if (cleanLeaderPhone) {
          messages.push({
            target: 'leader',
            op: op,
            name: 'رئيس المجموعة',
            phone: cleanLeaderPhone,
            message: buildLeaderMessage_(trip, driverName, driverPhone)
          });
        } else if (target === 'leader') {
          skipped.push({ op: op, reason: 'لا يوجد جوال لرئيس المجموعة' });
        }
      }
    });
    
    logDriverAI_('BULK_WHATSAPP', {
      total: trips.length,
      sent: messages.length,
      skipped: skipped.length,
      target: target
    }, payload.userEmail || '');
    
    return {
      status: 'ok',
      messages: messages,
      skipped: skipped,
      count: messages.length
    };
    
  } catch (e) {
    Logger.log('❌ [driverAI_bulkWhatsApp] ' + e.message);
    return { status: 'error', message: e.message };
  }
}


function cleanPhoneForWhatsApp_(phone) {
  if (!phone) return '';
  var s = String(phone).replace(/\D/g, '');
  if (!s) return '';
  if (s.startsWith('00')) s = s.substring(2);
  if (s.startsWith('0')) s = '966' + s.substring(1);
  if (!s.startsWith('966') && s.length <= 10) s = '966' + s;
  return s;
}


function buildDriverMessage_(trip, driverName) {
  var msg = '🚐 *اسناد رحلة — SkyTouch*\n\n';
  msg += '🔢 التشغيل: *' + (trip.Operation_Number || '—') + '*\n';
  msg += '📅 التاريخ: ' + (trip.Date || '—') + '\n';
  msg += '📍 المسار: ' + (trip.From || '—') + ' → ' + (trip.To || '—') + '\n';
  msg += '⏰ حضور المركبة: ' + (trip.Vehicle_Arrival_Time || '—') + '\n';
  msg += '🅿️ اللوحة: ' + (trip.Plate_Number || '—') + '\n';
  msg += '👥 الركاب: ' + (trip.Pax_Count || '—') + '\n';
  msg += '👤 رئيس المجموعة: ' + (trip.Group_Leader_Mobile || '—') + '\n\n';
  msg += '━━━━━━━━━━━\n\n';
  msg += '📌 تعليمات:\n';
  msg += '✅ التواصل مع رئيس المجموعة قبل الموعد\n';
  msg += '✅ التأكد من الركاب قبل الانطلاق\n';
  msg += '✅ الإبلاغ فوراً عن أي تأخير\n\n';
  msg += '🏢 SkyTouch Operations';
  return msg;
}


function buildLeaderMessage_(trip, driverName, driverPhone) {
  var msg = '🚐 *تأكيد رحلة — SkyTouch*\n\n';
  msg += '🔢 التشغيل: *' + (trip.Operation_Number || '—') + '*\n';
  msg += '📅 التاريخ: ' + (trip.Date || '—') + '\n';
  msg += '📍 المسار: ' + (trip.From || '—') + ' → ' + (trip.To || '—') + '\n';
  msg += '⏰ حضور المركبة: ' + (trip.Vehicle_Arrival_Time || '—') + '\n\n';
  msg += '━━━━━━━━━━━\n\n';
  msg += '🚗 *بيانات السائق:*\n';
  msg += '👤 ' + (driverName || '—') + '\n';
  if (driverPhone) msg += '📱 ' + driverPhone + '\n';
  if (trip.Plate_Number) msg += '🅿️ ' + trip.Plate_Number + '\n';
  msg += '\n━━━━━━━━━━━\n\n';
  msg += '📌 سنكون في الموعد بإذن الله\n\n';
  msg += '🏢 SkyTouch Operations';
  return msg;
}


// ═══════════════════════════════════════════════════════════════════
// 4. اختبارات
// ═══════════════════════════════════════════════════════════════════

function testExtras_PrintStats() {
  var stats = driverAI_getPrintStats(getTomorrowDate_());
  Logger.log('📊 إحصائيات الطباعة:');
  Logger.log(JSON.stringify(stats, null, 2));
  return stats;
}

function testExtras_FindExisting() {
  var result = driverAI_findExistingTrip('B285', getTomorrowDate_());
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}
// ═══════════════════════════════════════════════════════════════════
// 📊 Progress Tracking — يتتبع حالة الحفظ عبر CacheService
// ═══════════════════════════════════════════════════════════════════

function setSaveProgress_(userId, pct, stage, message) {
  try {
    var cache = CacheService.getScriptCache();
    var key = 'save_progress_' + userId;
    cache.put(key, JSON.stringify({
      pct: pct,
      stage: stage,
      message: message || '',
      timestamp: new Date().getTime()
    }), 600); // 10 دقائق
  } catch(e) {}
}

function getSaveProgress_(userId) {
  try {
    var cache = CacheService.getScriptCache();
    var key = 'save_progress_' + userId;
    var data = cache.get(key);
    if (!data) return { pct: 0, stage: 'idle', message: '', complete: false };
    var parsed = JSON.parse(data);
    return {
      pct: parsed.pct || 0,
      stage: parsed.stage || '',
      message: parsed.message || '',
      timestamp: parsed.timestamp,
      complete: parsed.pct >= 100
    };
  } catch(e) {
    return { pct: 0, stage: 'idle', message: '', complete: false };
  }
}

/**
 * 🌐 دالة عامة (تُستدعى من الواجهة)
 */
function driverAI_getSaveProgress(userId) {
  return getSaveProgress_(userId);
}
/**
 * 🌐 جلب بيانات المستخدم الحالي (للواجهة)
 */
function getUserInfoCurrent() {
  try {
    var email = Session.getActiveUser().getEmail();
    if (!email) return { status: 'ok', name: 'إدارة التشغيل', name_en: 'Operations Admin', email: '', company: 'SkyTouch', company_en: 'SkyTouch' };
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Users');
    if (!sheet) return { status: 'ok', name: 'إدارة التشغيل', name_en: 'Operations Admin', email: email, company: 'SkyTouch', company_en: 'SkyTouch' };
    
    var data = sheet.getDataRange().getValues();
    if (data.length < 2) return { status: 'ok', name: 'إدارة التشغيل', name_en: 'Operations Admin', email: email, company: 'SkyTouch', company_en: 'SkyTouch' };
    
    var headers = data[0].map(function(h) { return String(h || '').trim(); });
    var colMap = {};
    headers.forEach(function(h, i) { if (h) colMap[h] = i; });
    
    var emailCol = colMap['Email'];
    if (emailCol === undefined) return { status: 'ok', name: 'إدارة التشغيل', email: email, company: 'SkyTouch' };
    
    for (var i = 1; i < data.length; i++) {
      var rowEmail = String(data[i][emailCol] || '').trim().toLowerCase();
      if (rowEmail === email.toLowerCase()) {
        return {
          status: 'ok',
          email: email,
          name: colMap['Name'] !== undefined ? String(data[i][colMap['Name']] || 'إدارة التشغيل').trim() : 'إدارة التشغيل',
          name_en: colMap['Name_EN'] !== undefined ? String(data[i][colMap['Name_EN']] || 'Operations Admin').trim() : 'Operations Admin',
          company: colMap['Company_Name'] !== undefined ? String(data[i][colMap['Company_Name']] || 'SkyTouch').trim() : 'SkyTouch',
          company_en: colMap['Company_Name_EN'] !== undefined ? String(data[i][colMap['Company_Name_EN']] || 'SkyTouch').trim() : 'SkyTouch'
        };
      }
    }
    
    return { status: 'ok', name: 'إدارة التشغيل', name_en: 'Operations Admin', email: email, company: 'SkyTouch', company_en: 'SkyTouch' };
  } catch(e) {
    Logger.log('❌ [getUserInfoCurrent] ' + e.message);
    return { status: 'error', name: 'إدارة التشغيل', name_en: 'Operations Admin', email: '', company: 'SkyTouch', company_en: 'SkyTouch' };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 🔄 بطاقة استبدال السائق — تصميم فاخر
// ═══════════════════════════════════════════════════════════════════
function driverAI_printSwapCard(payload) {
  try {
    var trip = payload.trip || {};
    var oldDriver = payload.oldDriver || '';
    var newDriver = payload.newDriver || '';
    var newPhone = payload.newPhone || '';
    var newPlate = payload.newPlate || '';
    var oldTransport = payload.oldTransport || '';
    var newTransport = payload.newTransport || '';
    var userName = payload.userName || 'إدارة التشغيل';
    var companyName = payload.companyName || 'SkyTouch';
    var swapReason = payload.reason || '';
    
    if (!trip.Operation_Number) {
      return { status: 'error', message: 'رقم التشغيل مفقود' };
    }
    if (!newDriver) {
      return { status: 'error', message: 'اسم السائق الجديد مفقود' };
    }
    
    var html = driverAI_buildSwapCardHTML_({
      trip: trip,
      oldDriver: oldDriver,
      newDriver: newDriver,
      newPhone: newPhone,
      newPlate: newPlate,
      oldTransport: oldTransport,
      newTransport: newTransport,
      userName: userName,
      companyName: companyName,
      swapReason: swapReason
    });
    
    logDriverAI_('PRINT_SWAP_CARD', {
      op: trip.Operation_Number,
      oldDriver: oldDriver,
      newDriver: newDriver,
      oldTransport: oldTransport,
      newTransport: newTransport
    }, payload.userEmail || '');
    
    return { status: 'ok', html: html };
    
  } catch (e) {
    Logger.log('❌ [driverAI_printSwapCard] ' + e.message);
    return { status: 'error', message: e.message };
  }
}


/**
 * 🔄 بناء بطاقة استبدال السائق — تصميم فاخر A4
 */
function driverAI_buildSwapCardHTML_(data) {
  var trip = data.trip || {};
  var oldDriver = data.oldDriver || '';
  var newDriver = data.newDriver || '';
  var newPhone = data.newPhone || '';
  var newPlate = data.newPlate || '';
  var oldTransport = data.oldTransport || '';
  var newTransport = data.newTransport || '';
  var userName = data.userName || 'إدارة التشغيل';
  var companyName = data.companyName || 'SkyTouch';
  var swapReason = data.swapReason || '';
  
  var opNum = trip.Operation_Number || '—';
  // ✅ fallback ذكي من trip
  var tripCompanyFallback = String(trip.Transport_Company || trip.Main_Transport_Company || '').trim();
  
  // ✅ تحديد الشركة القديمة (مع fallback)
  var oldCompanyForCard = String(oldTransport || '').trim() || tripCompanyFallback;
  
  // ✅ تحديد الشركة الجديدة (مع fallback ذكي: إذا لم تُمرَّر، افترض = القديمة)
  var newCompanyForCard = String(newTransport || '').trim() || oldCompanyForCard;
  
  // ✅ تطبيع المقارنة (trim + lowercase + إزالة مسافات مكررة + إزالة "ال" التعريف البادئة)
  function normCompName(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/^ال/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  var normOld = normCompName(oldCompanyForCard);
  var normNew = normCompName(newCompanyForCard);
  var companyChanged = !!(normOld && normNew && normOld !== normNew);
  
  var transport = newCompanyForCard || '—';
  var mv = String(trip.Movement_Type || '');
  var mvIcon = '🔄';
  if (/وصول|استقبال/.test(mv)) mvIcon = '🛬';
  else if (/مغادرة/.test(mv)) mvIcon = '🛫';
  else if (/مزارات/.test(mv)) mvIcon = '🕌';
  else if (/بين المدن|تنقل/.test(mv)) mvIcon = '🚌';
  
  var swapGrad = 'linear-gradient(135deg,#F59E0B,#B45309)';
  var printDate = new Date().toLocaleDateString('en-GB');
  var printTime = new Date().toLocaleTimeString('ar-SA', {hour:'2-digit', minute:'2-digit'});
  
  var qrData = 'SWAP|OP:' + opNum + '|OLD:' + oldDriver + '|NEW:' + newDriver;
  var qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=' + encodeURIComponent(qrData) + '&color=B45309';
  
  // ✅ عنوان الملف الموحّد
  var titleParts = ['استبدال سائق', opNum, trip.Date || '—'];
  if (trip.Umrah_Company) titleParts.push(trip.Umrah_Company);
  if (trip.Group_Number) titleParts.push(trip.Group_Number);
  if (trip.Foreign_Agent) titleParts.push(trip.Foreign_Agent);
  var fileName = titleParts.filter(Boolean).join(' ');
  
  var html = '<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8">';
  html += '<title>' + fileName + '</title>';
  html += '<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800;900&family=Cairo:wght@400;700;900&display=swap" rel="stylesheet">';
  html += '<style>';
  html += '@page{size:A4 portrait;margin:0;}';
  html += '*{margin:0;padding:0;box-sizing:border-box;}';
  html += 'body{font-family:Tajawal,sans-serif;background:#e5e7eb;padding:20px;-webkit-print-color-adjust:exact;print-color-adjust:exact;display:flex;justify-content:center;align-items:flex-start;min-height:100vh;}';
  html += '.card{width:210mm;height:297mm;max-height:297mm;background:white;box-shadow:0 20px 60px rgba(0,0,0,0.3);position:relative;overflow:hidden;border-radius:6px;display:flex;flex-direction:column;}';
  
  // شريط علوي مضغوط
  html += '.top-band{background:' + swapGrad + ';padding:5mm 10mm 4mm;color:white;position:relative;overflow:hidden;flex-shrink:0;}';
  html += '.top-band::before{content:"";position:absolute;inset:0;background:radial-gradient(circle at 90% 20%,rgba(255,255,255,0.12),transparent 50%);}';
  html += '.band-row{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:5mm;position:relative;z-index:1;}';
  html += '.band-brand{display:flex;align-items:center;gap:8px;}';
  html += '.brand-mark{width:38px;height:38px;border-radius:10px;background:rgba(255,255,255,0.20);border:2px solid rgba(255,255,255,0.50);display:grid;place-items:center;font-size:18px;font-weight:900;}';
  html += '.brand-text h1{font-size:13px;font-weight:900;letter-spacing:0.5px;line-height:1.1;}';
  html += '.brand-text small{font-size:9px;opacity:0.85;font-weight:500;}';
  html += '.brand-date{font-size:11.5px;opacity:1.0;margin-top:2px;font-weight:600;}';
  html += '.band-center{text-align:center;}';
  html += '.band-op-label{font-size:9px;opacity:0.9;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;margin-bottom:1.5mm;}';
  html += '.band-op{font-size:42px;font-weight:900;font-family:Cairo,monospace;letter-spacing:2px;line-height:1;text-shadow:0 3px 12px rgba(0,0,0,0.20);}';
  html += '.band-right{display:flex;flex-direction:column;align-items:center;gap:1.5mm;}';
  html += '.qr-box{width:48px;height:48px;background:white;border-radius:6px;padding:2px;box-shadow:0 4px 12px rgba(0,0,0,0.20);}';
  html += '.qr-box img{width:100%;height:100%;display:block;border-radius:4px;}';
  html += '.swap-badge{display:inline-flex;align-items:center;gap:3px;background:rgba(255,255,255,0.25);padding:3px 9px;border-radius:100px;font-size:9.5px;font-weight:900;border:1.5px solid rgba(255,255,255,0.40);white-space:nowrap;}';
  
  // شريط إشعار مضغوط
  html += '.notif-band{padding:4mm 10mm;background:linear-gradient(135deg,rgba(245,158,11,0.08),rgba(201,168,76,0.04));border-bottom:3px solid #F59E0B;flex-shrink:0;}';
  html += '.notif-title{font-size:14px;font-weight:900;color:#B45309;display:flex;align-items:center;gap:8px;margin-bottom:2mm;}';
  html += '.notif-icon{width:32px;height:32px;border-radius:9px;background:' + swapGrad + ';color:white;display:grid;place-items:center;font-size:16px;box-shadow:0 4px 12px rgba(245,158,11,0.30);}';
  html += '.notif-text{font-size:12px;color:#78350F;font-weight:700;line-height:1.5;padding-right:42px;}';
  
  // قسم المقارنة مضغوط
  html += '.compare-section{padding:4mm 10mm 3mm;flex-shrink:0;}';
  html += '.compare-title{font-size:10px;font-weight:900;color:#0A6E8A;letter-spacing:1.5px;text-transform:uppercase;margin-bottom:2.5mm;display:flex;align-items:center;gap:6px;}';
  html += '.compare-title::before{content:"";width:3px;height:12px;background:linear-gradient(180deg,#0A6E8A,#C9A84C);border-radius:3px;}';
  html += '.compare-grid{display:grid;grid-template-columns:1fr 60px 1fr;gap:3mm;align-items:center;}';
  html += '.compare-card{border-radius:12px;padding:4mm 3mm;text-align:center;position:relative;overflow:hidden;border:2px solid;}';
  html += '.compare-card.old{background:linear-gradient(135deg,rgba(239,68,68,0.06),rgba(239,68,68,0.02));border-color:rgba(239,68,68,0.30);}';
  html += '.compare-card.old .cc-lbl{font-size:9px;font-weight:900;color:#B91C1C;letter-spacing:0.8px;text-transform:uppercase;margin-bottom:2mm;}';
  html += '.compare-card.old .cc-icon{width:42px;height:42px;border-radius:50%;background:linear-gradient(135deg,#EF4444,#B91C1C);color:white;display:grid;place-items:center;font-size:20px;margin:0 auto 2mm;box-shadow:0 6px 14px rgba(239,68,68,0.30);}';
  html += '.compare-card.old .cc-name{font-size:15px;font-weight:900;color:#991B1B;line-height:1.25;}';
  html += '.compare-card.old .cc-status{font-size:10px;font-weight:800;color:#EF4444;margin-top:2mm;padding:2px 9px;background:rgba(239,68,68,0.10);border-radius:100px;display:inline-block;}';
  html += '.compare-card.new{background:linear-gradient(135deg,rgba(16,185,129,0.06),rgba(16,185,129,0.02));border-color:rgba(16,185,129,0.30);}';
  html += '.compare-card.new .cc-lbl{font-size:9px;font-weight:900;color:#047857;letter-spacing:0.8px;text-transform:uppercase;margin-bottom:2mm;}';
  html += '.compare-card.new .cc-icon{width:42px;height:42px;border-radius:50%;background:linear-gradient(135deg,#10B981,#047857);color:white;display:grid;place-items:center;font-size:20px;margin:0 auto 2mm;box-shadow:0 6px 14px rgba(16,185,129,0.30);}';
  html += '.compare-card.new .cc-name{font-size:15px;font-weight:900;color:#065F46;line-height:1.25;}';
  html += '.compare-card.new .cc-meta{display:flex;justify-content:center;gap:5px;flex-wrap:wrap;margin-top:2mm;}';
  html += '.compare-card.new .cc-meta span{font-size:10px;font-weight:900;color:#065F46;background:white;padding:2px 8px;border-radius:7px;border:1.5px solid #10B981;direction:ltr;font-family:Cairo,monospace;}';
  html += '.compare-card.new .cc-status{font-size:10px;font-weight:800;color:#059669;margin-top:2mm;padding:2px 9px;background:rgba(16,185,129,0.10);border-radius:100px;display:inline-block;}';
  html += '.compare-arrow-icon{width:50px;height:50px;border-radius:50%;background:' + swapGrad + ';color:white;display:grid;place-items:center;font-size:20px;box-shadow:0 8px 18px rgba(245,158,11,0.40);margin:0 auto;animation:pulse 2s ease-in-out infinite;}';
  html += '@keyframes pulse{0%,100%{transform:scale(1);}50%{transform:scale(1.08);}}';
  
  // معلومات الرحلة مضغوطة
  html += '.info-section{padding:3mm 10mm 3mm;flex:1;display:flex;flex-direction:column;}';
  html += '.info-title{font-size:10px;font-weight:900;color:#0A6E8A;letter-spacing:1.5px;text-transform:uppercase;margin-bottom:2.5mm;display:flex;align-items:center;gap:6px;}';
  html += '.info-title::before{content:"";width:3px;height:12px;background:linear-gradient(180deg,#0A6E8A,#C9A84C);border-radius:3px;}';
  html += '.info-grid{display:grid;grid-template-columns:1fr 1fr;gap:2mm;margin-bottom:0;}';
  html += '.info-item{background:#f8fafc;border-right:3px solid #0A6E8A;border-radius:8px;padding:2.5mm 3mm;}';
  html += '.info-item .lbl{font-size:8.5px;color:#64748b;font-weight:800;letter-spacing:0.4px;margin-bottom:1mm;}';
  html += '.info-item .val{font-size:12.5px;color:#0f172a;font-weight:900;line-height:1.25;}';
  html += '.info-item.full{grid-column:1/-1;}';
  html += '.info-item.transport{border-right-color:#8B5CF6;}';
  html += '.info-item.umrah{border-right-color:#C9A84C;}';
  html += '.info-item.agent{border-right-color:#10B981;}';
  html += '.info-item.group{border-right-color:#0A6E8A;}';
  html += '.info-item.pax{border-right-color:#F59E0B;}';
  html += '.info-item.leader{border-right-color:#06B6D4;}';
  html += '.info-item.time{border-right-color:#EF4444;}';
  html += '.info-item.route{border-right-color:#0A6E8A;background:linear-gradient(135deg,rgba(10,110,138,0.04),rgba(10,110,138,0.01));}';
  html += '.reason-box{background:linear-gradient(135deg,rgba(201,168,76,0.08),rgba(201,168,76,0.02));border-right:3px solid #C9A84C;border-radius:8px;padding:2.5mm 3mm;margin-bottom:2mm;}';
  html += '.reason-box .lbl{font-size:8.5px;color:#9A7B26;font-weight:800;margin-bottom:1mm;}';
  html += '.reason-box .val{font-size:11.5px;color:#78350F;font-weight:700;line-height:1.4;}';
  
  // تذييل مضغوط
  html += '.card-footer{margin-top:auto;padding:3mm 10mm;background:#f8fafc;border-top:2px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;gap:4mm;flex-shrink:0;}';
  html += '.sig-box{display:flex;align-items:center;gap:8px;padding:6px 12px;background:white;border-radius:10px;border-right:3px solid #F59E0B;}';
  html += '.sig-icon{width:32px;height:32px;border-radius:9px;background:' + swapGrad + ';color:white;display:grid;place-items:center;font-size:15px;}';
  html += '.sig-lbl{font-size:8px;color:#94a3b8;font-weight:700;text-transform:uppercase;}';
  html += '.sig-name{font-size:11.5px;font-weight:900;color:#B45309;margin-top:1px;}';
  html += '.sig-date{font-size:9px;color:#94a3b8;margin-top:1px;}';
  html += '.seal{width:60px;height:60px;border:3px dashed #F59E0B;border-radius:50%;display:grid;place-items:center;color:#B45309;font-size:8px;font-weight:900;text-align:center;line-height:1.2;padding:6px;background:radial-gradient(circle,rgba(245,158,11,0.06),transparent 70%);}';
  
  html += '@media print{body{background:white;padding:0;} .card{box-shadow:none;width:100%;height:auto;max-height:none;border-radius:0;page-break-inside:avoid;} .card *{page-break-inside:avoid;}}';
  html += '</style></head><body>';
  
  html += '<div class="card">';
  
  // ✅ الشريط العلوي — التاريخ في اليسار تحت العلامة
  html += '<div class="top-band">';
  html += '<div class="band-row">';
  html += '<div class="band-brand">';
  html += '<div class="brand-mark">S</div>';
  html += '<div>';
  html += '<div class="brand-text"><h1>SKY TOUCH</h1><small>نظام إدارة العمليات</small></div>';
  html += '<div class="brand-date">📅 ' + (trip.Date || '—') + '</div>';
  html += '</div>';
  html += '</div>';
  html += '<div class="band-center">';
  html += '<div class="band-op-label">رقم التشغيل</div>';
  html += '<div class="band-op">#' + opNum + '</div>';
  html += '</div>';
  html += '<div class="band-right">';
  html += '<div class="qr-box"><img src="' + qrUrl + '" alt="QR"></div>';
  html += '<div class="swap-badge">🔄 استبدال</div>';
  html += '</div>';
  html += '</div>';
  html += '</div>';
  
  // شريط الإشعار
  html += '<div class="notif-band">';
  html += '<div class="notif-title">';
  html += '<div class="notif-icon">🔄</div>';
  html += '<span>تم استبدال السائق المسؤول</span>';
  html += '</div>';
  html += '<div class="notif-text">';
  html += 'نُحيط علم سيادتكم بأنه تم <strong style="color:#B45309;">استبدال السائق</strong> لهذه الرحلة لضمان سير العملية التشغيلية بأفضل صورة. يرجى الاطلاع على التفاصيل أدناه.';
  html += '</div>';
  html += '</div>';
  
  // قسم المقارنة
  html += '<div class="compare-section">';
  html += '<div class="compare-title">🔄 تفاصيل الاستبدال</div>';
  html += '<div class="compare-grid">';
  
  // السائق القديم
  html += '<div class="compare-card old">';
  html += '<div class="cc-lbl">السائق السابق</div>';
  html += '<div class="cc-icon">👤</div>';
  html += '<div class="cc-name">' + (oldDriver || 'غير محدد') + '</div>';
  // ✅ عرض الشركة القديمة فقط إذا كانت مختلفة عن الجديدة
  if (oldCompanyForCard && companyChanged) {
    html += '<div style="margin-top:2mm;display:inline-block;background:rgba(239,68,68,0.10);color:#991B1B;padding:2px 9px;border-radius:6px;font-size:10.5px;font-weight:900;border:1px solid rgba(239,68,68,0.20);">🏢 ' + oldCompanyForCard + '</div>';
  }
  html += '<div class="cc-status">❌ مُستبدَل</div>';
  html += '</div>';
  
  // السهم
  html += '<div><div class="compare-arrow-icon">←</div></div>';
  
  // السائق الجديد
  html += '<div class="compare-card new">';
  html += '<div class="cc-lbl">السائق الجديد</div>';
  html += '<div class="cc-icon">✅</div>';
  html += '<div class="cc-name">' + newDriver + '</div>';
  html += '<div class="cc-meta">';
  if (newPhone) html += '<span>📱 ' + newPhone + '</span>';
  if (newPlate) html += '<span>🅿️ ' + newPlate + '</span>';
  html += '</div>';
  if (newCompanyForCard && newCompanyForCard !== '—') {
    var compStyle = companyChanged 
      ? 'background:linear-gradient(135deg,#FEF3C7,#FDE68A);color:#78350F;border:1px solid #F59E0B;'
      : 'background:rgba(16,185,129,0.10);color:#065F46;border:1px solid rgba(16,185,129,0.30);';
    html += '<div style="margin-top:2mm;display:inline-block;padding:3px 11px;border-radius:7px;font-size:11px;font-weight:900;' + compStyle + '">🏢 ' + newCompanyForCard + (companyChanged ? ' ✨' : '') + '</div>';
  }
  html += '<div class="cc-status">✅ معتمد</div>';
  html += '</div>';
  
  html += '</div>';
  html += '</div>';
  
  // ✅ قسم المعلومات — مرتّب حسب الأهمية
  html += '<div class="info-section">';
  
  // المسار (أولاً)
  html += '<div class="info-title">📍 المسار والتوقيت</div>';
  html += '<div class="info-grid">';
  html += '<div class="info-item route full"><div class="lbl">من ← إلى</div><div class="val">' + (trip.From || '—') + ' ← ' + (trip.To || '—') + '</div></div>';
  html += '<div class="info-item time"><div class="lbl">⏰ وقت الحضور</div><div class="val">' + (trip.Vehicle_Arrival_Time || '—') + '</div></div>';
  html += '<div class="info-item pax"><div class="lbl">👥 عدد الركاب</div><div class="val">' + (trip.Pax_Count || '—') + '</div></div>';
  html += '</div>';
  
  // بيانات التشغيل
  html += '<div class="info-title" style="margin-top:3mm;">📋 بيانات التشغيل</div>';
  html += '<div class="info-grid">';
  var transLabel = companyChanged ? ' <span style="background:#FEF3C7;color:#78350F;padding:2px 8px;border-radius:5px;font-size:10px;font-weight:900;border:1px solid #F59E0B;">محدَّثة</span>' : '';
  html += '<div class="info-item transport full"><div class="lbl">🏢 شركة النقل المنفذة</div><div class="val">' + newCompanyForCard + transLabel + '</div></div>';
  html += '<div class="info-item umrah"><div class="lbl">🕋 شركة العمرة</div><div class="val">' + (trip.Umrah_Company || '—') + '</div></div>';
  html += '<div class="info-item agent"><div class="lbl">🤝 الوكيل</div><div class="val">' + (trip.Foreign_Agent || '—') + '</div></div>';
  html += '<div class="info-item group"><div class="lbl">🗂️ رقم المجموعة</div><div class="val">' + (trip.Group_Number || '—') + '</div></div>';
  html += '<div class="info-item leader"><div class="lbl">👤 رئيس المجموعة</div><div class="val">' + (trip.Group_Leader_Mobile || '—') + '</div></div>';
  if (trip.Flight_Number_Time) {
    html += '<div class="info-item full"><div class="lbl">✈️ رحلة الطيران</div><div class="val">' + trip.Flight_Number_Time + '</div></div>';
  }
  html += '</div>';
  
  // السبب (اختياري)
  if (swapReason) {
    html += '<div class="reason-box" style="margin-top:3mm;">';
    html += '<div class="lbl">📝 سبب الاستبدال</div>';
    html += '<div class="val">' + swapReason + '</div>';
    html += '</div>';
  }
  
  html += '</div>';
  
  // التذييل
  html += '<div class="card-footer">';
  html += '<div class="sig-box">';
  html += '<div class="sig-icon">👤</div>';
  html += '<div>';
  html += '<div class="sig-lbl">إدارة التشغيل</div>';
  html += '<div class="sig-name">' + userName + '</div>';
  html += '<div class="sig-date">' + printDate + ' · ' + printTime + '</div>';
  html += '</div>';
  html += '</div>';
  html += '<div style="text-align:center;font-size:9px;color:#94a3b8;font-weight:600;flex:1;">وثيقة رسمية من ' + companyName + '</div>';
  html += '<div class="seal">معتمد<br>' + companyName + '</div>';
  html += '</div>';
  
  html += '</div>';
  html += '<script>setTimeout(function(){window.focus();window.print();},600);window.onafterprint=function(){window.close();};<\/script>';
  html += '</body></html>';
  
  return html;
}
// ═══════════════════════════════════════════════════════════════════
// 📤 إنشاء PDF base64 للمشاركة المباشرة
// ═══════════════════════════════════════════════════════════════════
function driverAI_generatePDFBase64(payload) {
  try {
    var trips = (payload && payload.trips && Array.isArray(payload.trips)) ? payload.trips : [];
    var options = (payload && payload.options) ? payload.options : {};
    
    if (trips.length === 0) {
      return { status: 'error', message: 'لا توجد رحلات' };
    }
    
    var html;
    var singleTypes = ['single', 'single-op', 'swap'];
    if ((options.type === 'swap') && trips.length === 1) {
      html = driverAI_buildSwapCardHTML_(options.swapData || {});
    } else if ((options.layout === 'card' || singleTypes.indexOf(options.type) !== -1) && trips.length === 1) {
      html = driverAI_buildSingleCardHTML_(trips[0], options);
    } else {
      html = driverAI_buildBatchTableHTML_(trips, options);
    }
    
    // ✅ تحويل HTML إلى PDF blob
    var blob = Utilities.newBlob(html, MimeType.HTML, 'report.html').getAs(MimeType.PDF);
    var base64 = Utilities.base64Encode(blob.getBytes());
    
    return {
      status: 'ok',
      base64: base64,
      fileName: 'SkyTouch_' + (options.type || 'report') + '_' + (new Date().getTime()) + '.pdf',
      mimeType: 'application/pdf',
      sizeKB: Math.round(blob.getBytes().length / 1024)
    };
    
  } catch (e) {
    Logger.log('❌ [driverAI_generatePDFBase64] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
/**
 * حفظ بيانات السائقين والمركبات إلى جدول Main_Operations وتحديث سجل السائقين.
 * ✅ (نسخة معدلة لدعم Umrah_Company وجميع الحقول القابلة للتعديل)
 */
function saveDriverMergeUpdate(payload) {
  var mainSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Main_Operations');
  if (!mainSheet) {
    return { status: "error", message: "❌ لم يتم العثور على ورقة 'Main_Operations'." };
  }

  var operationNumber = payload.Operation_Number;
  var targetDate = payload.Date.toString().trim().replace(/-/g, '/');
  
  // ✅ قراءة الحقول المُرسلة
  var newTransportCompany = payload.Transport_Company || "";
  var newMainDriver = payload.Main_Driver || "";
  var newDriverPhone = payload.Driver_Phone || "";
  var newPlateNumber = payload.Plate_Number || "";
  var newUmrahCompany = payload.Umrah_Company || "";
  var newExecutionStatus = payload.Execution_Status || "";
  var newPaymentStatus = payload.Payment_Status || "";
  var newForeignAgent = payload.Foreign_Agent || "";
  var newVehicleArrivalTime = payload.Vehicle_Arrival_Time || "";
  var newFlightNumberTime = payload.Flight_Number_Time || "";
  var newGroupLeaderMobile = payload.Group_Leader_Mobile || "";
  var newAmountSAR = payload.Amount_SAR || "";
  var newNotes = payload.Notes || "";
  var newDriverId = payload.Driver_ID || "";
  var newDriverIqama = payload.Driver_Iqama || "";
  var newDriverPhoto = payload.Driver_Photo || "";
  var newDriverAssist = payload.Driver_Assist || "";
  var newAssistPhone = payload.Assist_Phone || "";
  
  // ✅ دمج السائق والرقم
  var driverCellContent = newMainDriver;
  if (newDriverPhone) {
    driverCellContent = newMainDriver + "\n" + newDriverPhone;
  }

  // ✅ أرقام الأعمدة
  var COL_UMRAH_COMPANY = 13;
  var COL_TRANSPORT_COMPANY = 14;
  var COL_MAIN_DRIVER = 15;
  var COL_PLATE_NUMBER = 16;
  var COL_MAIN_TRANSPORT_COMPANY = 17; // ⚠️ محمي — لا يُلمس
  var COL_AMOUNT_SAR = 19;
  var COL_PAYMENT_STATUS = 20;
  var COL_EXECUTION_STATUS = 21;
  var COL_GROUP_LEADER_MOBILE = 22;
  var COL_NOTES = 23;

  // ✅ البحث عن الصف
  var lastRow = mainSheet.getLastRow();
  var rows = mainSheet.getRange(3, 1, lastRow - 2, 3).getValues();
  var foundRowIndex = -1;

  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var sheetDate = row[1];
    if (sheetDate instanceof Date) {
      sheetDate = Utilities.formatDate(sheetDate, Session.getScriptTimeZone(), "yyyy/MM/dd");
    } else {
      sheetDate = (sheetDate || "").toString().trim().replace(/-/g, '/');
    }
    
    if (row[2] == operationNumber && sheetDate === targetDate) {
      foundRowIndex = i;
      break;
    }
  }

  if (foundRowIndex === -1) {
    return { status: "error", message: "❌ لم يتم العثور على صف مطابق لـ " + operationNumber };
  }

  var targetRow = foundRowIndex + 3;
  
  // ✅ قراءة القيم الحالية (لحماية Main_Transport_Company)
  var currentRow = mainSheet.getRange(targetRow, COL_TRANSPORT_COMPANY, 1, 4).getValues()[0];
  var preservedMainTransport = currentRow[3]; // العمود 17 (فهرس 3 من 14)
  
  // ✅ تحديث الحقول (Transport_Company + Main_Driver + Plate فقط)
  // Main_Transport_Company — لا يُلمس أبداً
  var valuesToUpdate = [
    newTransportCompany,              // العمود 14
    driverCellContent,                // العمود 15
    newPlateNumber,                   // العمود 16
    preservedMainTransport            // العمود 17 — يبقى كما هو
  ];
  mainSheet.getRange(targetRow, COL_TRANSPORT_COMPANY, 1, 4).setValues([valuesToUpdate]);
  
  Logger.log('✅ [saveDriverMergeUpdate] Transport_Company=' + newTransportCompany + 
             ' | Main_Transport_Company (محفوظ)= ' + preservedMainTransport);

  // ✅ تحديث الحقول الإضافية (فردياً)
  if (newUmrahCompany) mainSheet.getRange(targetRow, COL_UMRAH_COMPANY).setValue(newUmrahCompany);
  if (newExecutionStatus) mainSheet.getRange(targetRow, COL_EXECUTION_STATUS).setValue(newExecutionStatus);
  if (newPaymentStatus) mainSheet.getRange(targetRow, COL_PAYMENT_STATUS).setValue(newPaymentStatus);
  if (newForeignAgent) mainSheet.getRange(targetRow, COL_FOREIGN_AGENT || 12).setValue(newForeignAgent);
  if (newVehicleArrivalTime) mainSheet.getRange(targetRow, 9).setValue(newVehicleArrivalTime);
  if (newFlightNumberTime) mainSheet.getRange(targetRow, 10).setValue(newFlightNumberTime);
  if (newGroupLeaderMobile) mainSheet.getRange(targetRow, COL_GROUP_LEADER_MOBILE).setValue(newGroupLeaderMobile);
  if (newAmountSAR) mainSheet.getRange(targetRow, COL_AMOUNT_SAR).setValue(newAmountSAR);
  if (newNotes) mainSheet.getRange(targetRow, COL_NOTES).setValue(newNotes);

  // ✅ تحديث سجل السائقين
  var additionalData = {
    Driver_ID: newDriverId,
    Driver_Iqama: newDriverIqama,
    Driver_Photo: newDriverPhoto,
    Driver_Assist: newDriverAssist,
    Assist_Phone: newAssistPhone
  };
  
  try {
    updateDriverRegistry(newMainDriver, newDriverPhone, newPlateNumber, newTransportCompany, additionalData);
  } catch (regErr) {
    Logger.log('⚠️ فشل تحديث السجل: ' + regErr.message);
  }

  // ✅ تسجيل
  try {
    var userEmail = Session.getActiveUser().getEmail();
    logAssign(operationNumber, 'تعيين سائق: ' + newMainDriver, userEmail);
  } catch(e) {}

  return {
    status: "success",
    message: "✅ تم تحديث البيانات للسائق: " + newMainDriver,
    registryUpdated: true,
    driverName: newMainDriver
  };
}
// ═══════════════════════════════════════════════════════════════════
// ⚡ تحديث سجل السائقين — v3 (يتخطى الصفوف غير المتغيرة)
// ═══════════════════════════════════════════════════════════════════
function updateDriverRegistryBatch_(trips) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Driver_Registry');
  if (!sheet) return { updated: 0, appended: 0, newDrivers: [] };
  
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 1) return { updated: 0, appended: 0, newDrivers: [] };
  
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colMap = {};
  for (var i = 0; i < headers.length; i++) {
    var h = String(headers[i] || '').trim();
    if (h) colMap[h] = i;
  }
  
  var nameIdx = colMap['Driver_Name'];
  if (nameIdx === undefined) nameIdx = 0;
  
  var allRows = lastRow >= 2
    ? sheet.getRange(2, 1, lastRow - 1, lastCol).getValues()
    : [];
  
  var nameMap = {};
  for (var r = 0; r < allRows.length; r++) {
    var n = String(allRows[r][nameIdx] || '').trim();
    if (n) nameMap[n] = r;
  }
  
  var now = new Date();
  var toAppend = [];
  var newDrivers = [];
  var changedRowIndices = []; // ← الصفوف التي تغيرت فعلاً (بدون Last_Used)
  
  trips.forEach(function(trip) {
    var driverName = String(trip.Main_Driver || '').trim();
    if (!driverName) return;
    
    if (nameMap[driverName] !== undefined) {
      var rowIdx = nameMap[driverName];
      var originalRow = allRows[rowIdx];
      var row = originalRow.slice(); // نسخة نقية للمقارنة
      
      // ═══ افحص هل تغيّر شيء فعلاً (غير Last_Used و Usage_Count)
      var actualChange = false;
      
      function updateIfChanged(colName, newVal) {
        if (!newVal) return;
        var ci = colMap[colName];
        if (ci === undefined) return;
        if (String(row[ci] || '').trim() !== String(newVal).trim()) {
          row[ci] = newVal;
          actualChange = true;
        }
      }
      
      updateIfChanged('Driver_Phone', trip.Driver_Phone);
      updateIfChanged('Plate_Number', trip.Plate_Number);
      updateIfChanged('Transport_Company', trip.Transport_Company);
      updateIfChanged('Driver_ID', trip.Driver_ID);
      updateIfChanged('Driver_Iqama', trip.Driver_Iqama);
      updateIfChanged('Driver_Assist', trip.Driver_Assist);
      updateIfChanged('Assist_Phone', trip.Assist_Phone);
      updateIfChanged('Driver_Photo', trip.Driver_Photo);
      
      // ✅ Last_Used و Usage_Count تُحدَّث لكن لا تُحسب "تغييراً"
      if (colMap['Last_Used'] !== undefined) row[colMap['Last_Used']] = now;
      if (colMap['Usage_Count'] !== undefined) {
        var cnt = Number(row[colMap['Usage_Count']]) || 0;
        row[colMap['Usage_Count']] = cnt + 1;
      }
      
      if (actualChange) {
        allRows[rowIdx] = row;
        changedRowIndices.push(rowIdx);
      } else {
        // حتى بدون تغيير بيانات، نحدّث Last_Used لوحده بشكل خفيف
        if (colMap['Last_Used'] !== undefined) {
          allRows[rowIdx][colMap['Last_Used']] = now;
        }
        if (colMap['Usage_Count'] !== undefined) {
          allRows[rowIdx][colMap['Usage_Count']] = (Number(allRows[rowIdx][colMap['Usage_Count']]) || 0) + 1;
        }
        changedRowIndices.push(rowIdx); // ← نكتبهم لكن معاً دفعة واحدة
      }
      
    } else {
      var newRow = new Array(lastCol).fill('');
      newRow[nameIdx] = driverName;
      if (colMap['Driver_Phone'] !== undefined) newRow[colMap['Driver_Phone']] = trip.Driver_Phone || '';
      if (colMap['Plate_Number'] !== undefined) newRow[colMap['Plate_Number']] = trip.Plate_Number || '';
      if (colMap['Transport_Company'] !== undefined) newRow[colMap['Transport_Company']] = trip.Transport_Company || '';
      if (colMap['Last_Used'] !== undefined) newRow[colMap['Last_Used']] = now;
      if (colMap['Usage_Count'] !== undefined) newRow[colMap['Usage_Count']] = 1;
      if (colMap['Driver_ID'] !== undefined) newRow[colMap['Driver_ID']] = trip.Driver_ID || '';
      if (colMap['Driver_Iqama'] !== undefined) newRow[colMap['Driver_Iqama']] = trip.Driver_Iqama || '';
      if (colMap['Driver_Assist'] !== undefined) newRow[colMap['Driver_Assist']] = trip.Driver_Assist || '';
      if (colMap['Assist_Phone'] !== undefined) newRow[colMap['Assist_Phone']] = trip.Assist_Phone || '';
      
      toAppend.push(newRow);
      newDrivers.push({ name: driverName, phone: trip.Driver_Phone || '' });
      nameMap[driverName] = allRows.length;
      allRows.push(newRow);
    }
  });
  
  // ═══════════════════════════════════════════════════════════════════
  // ✅ الكتابة الذكية: نكتب فقط الصفوف المتغيرة (بدون تكرار)
  // ═══════════════════════════════════════════════════════════════════
  var uniqueChanged = {};
  changedRowIndices.forEach(function(idx) { uniqueChanged[idx] = true; });
  var indices = Object.keys(uniqueChanged).map(Number).sort(function(a,b){return a-b;});
  
  // ═══════════════════════════════════════════════════════════════
  // ✅ الكتابة مرة واحدة لكل السجل — أسرع بكثير من الكتابة الفردية
  // ═══════════════════════════════════════════════════════════════
  if (indices.length > 0 && allRows.length > 0) {
    // اكتب السجل كاملاً بعملية واحدة (بدل 12 عملية منفصلة)
    sheet.getRange(2, 1, allRows.length, lastCol).setValues(allRows);
  }
  
  if (toAppend.length > 0) {
    var startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, toAppend.length, lastCol).setValues(toAppend);
  }
  
  return {
    updated: indices.length,
    appended: toAppend.length,
    newDrivers: newDrivers
  };
}
// ═══════════════════════════════════════════════════════════════════
// 🚀 الحفظ السريع — البديل الجديد لدالة driverAI_saveBatchTrips
// ═══════════════════════════════════════════════════════════════════
function driverAI_saveBatchTrips_FAST(payload) {
  var startTime = new Date().getTime();
  
  try {
    var trips = (payload && payload.trips) || [];
    if (!trips.length) {
      return { status: 'error', message: 'لا رحلات للحفظ' };
    }
    
    var userEmail = payload.userEmail || Session.getActiveUser().getEmail() || 'unknown';
    var userId = payload.userId || 'save_' + Date.now();
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var mainSheet = ss.getSheetByName('Main_Operations');
    if (!mainSheet) {
      return { status: 'error', message: 'ورقة Main_Operations غير موجودة' };
    }
    
    setSaveProgress_(userId, 5, 'init', 'قراءة الجداول...');
    
    // ═══════════════════════════════════════════════════════════
    // الخطوة 1: اقرأ العناوين + كل الصفوف مرة واحدة
    // ═══════════════════════════════════════════════════════════
    var readStart = new Date().getTime();
    
    var lastCol = mainSheet.getLastColumn();
    var lastRow = mainSheet.getLastRow();
    if (lastRow < 2) {
      return { status: 'error', message: 'لا توجد بيانات' };
    }
    
    var headers = mainSheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var colMap = {};
    for (var i = 0; i < headers.length; i++) {
      var hName = String(headers[i] || '').trim();
      if (hName) colMap[hName] = i;
    }
    
    var allData = mainSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
    var readMs = new Date().getTime() - readStart;
    
    setSaveProgress_(userId, 25, 'read', 'قراءة: ' + readMs + 'ms');
    
    // ═══════════════════════════════════════════════════════════
    // الخطوة 2: ابنِ خريطة (opNum|date) → رقم الصف
    // ═══════════════════════════════════════════════════════════
    var opColIdx = colMap['Operation_Number'];
    var dateColIdx = colMap['Date'];
    
    if (opColIdx === undefined || dateColIdx === undefined) {
      return { status: 'error', message: 'أعمدة مفقودة: Operation_Number أو Date' };
    }
    
    var rowIndexMap = {};
    for (var r = 0; r < allData.length; r++) {
      var rowOp = String(allData[r][opColIdx] || '').trim();
      var rowDate = allData[r][dateColIdx];
      var rowDateStr = rowDate instanceof Date
        ? Utilities.formatDate(rowDate, Session.getScriptTimeZone(), 'yyyy/MM/dd')
        : String(rowDate || '').trim().replace(/-/g, '/');
      if (rowOp) {
        rowIndexMap[rowOp + '|' + rowDateStr] = r;
      }
    }
    
    // ═══════════════════════════════════════════════════════════
    // الخطوة 3: عدّل الصفوف في الذاكرة (سريع جداً)
    // ═══════════════════════════════════════════════════════════
    var stats = { updated: 0, notFound: 0, errors: [] };
    var rowsChanged = [];
    
    trips.forEach(function(trip) {
      var opNum = String(trip.Operation_Number || '').trim();
      var dateStr = String(trip.Date || '').trim().replace(/-/g, '/');
      var key = opNum + '|' + dateStr;
      
      var idx = rowIndexMap[key];
      if (idx === undefined) {
        stats.notFound++;
        stats.errors.push('لم يُعثر: ' + opNum + ' — ' + dateStr);
        return;
      }
      
      var row = allData[idx];
      
      // ✅ الحقول المسموح بتحديثها (بأسمائها)
      var writable = {
        'Transport_Company': trip.Transport_Company,
        'Plate_Number': trip.Plate_Number,
        'Umrah_Company': trip.Umrah_Company,
        'Execution_Status': trip.Execution_Status,
        'Payment_Status': trip.Payment_Status,
        'Foreign_Agent': trip.Foreign_Agent,
        'Vehicle_Arrival_Time': trip.Vehicle_Arrival_Time,
        'Flight_Number_Time': trip.Flight_Number_Time,
        'Group_Leader_Mobile': trip.Group_Leader_Mobile,
        'Amount_SAR': trip.Amount_SAR,
        'Notes': trip.Notes
      };
      
      Object.keys(writable).forEach(function(colName) {
        var val = writable[colName];
        var ci = colMap[colName];
        if (ci !== undefined && val !== undefined && val !== null && val !== '') {
          row[ci] = val;
        }
      });
      
      // ✅ Main_Driver خاص (ندمج الاسم + الجوال)
      if (colMap['Main_Driver'] !== undefined) {
        var driverCell = trip.Main_Driver || '';
        if (trip.Driver_Phone) {
          driverCell = driverCell ? (driverCell + '\n' + trip.Driver_Phone) : trip.Driver_Phone;
        }
        row[colMap['Main_Driver']] = driverCell;
      }
      
      // ⚠️ Main_Transport_Company — لا يُلمس أبداً
      
      allData[idx] = row;
      rowsChanged.push(idx + 2);
      stats.updated++;
    });
    
    setSaveProgress_(userId, 50, 'memory', 'تم تعديل ' + stats.updated + ' صف في الذاكرة');
    
    // ═══════════════════════════════════════════════════════════
    // الخطوة 4: اكتب فقط الصفوف المتغيرة (بدل كل الشيت)
    // ═══════════════════════════════════════════════════════════
    var writeStart = new Date().getTime();
    var total = rowsChanged.length;
    
    rowsChanged.forEach(function(rowNum, idx) {
      var rowData = allData[rowNum - 2];
      mainSheet.getRange(rowNum, 1, 1, lastCol).setValues([rowData]);
      var pct = 50 + Math.round(((idx + 1) / total) * 40);
      if (idx % 3 === 0 || idx === total - 1) {
        setSaveProgress_(userId, pct, 'write', 'كتابة ' + (idx + 1) + ' / ' + total);
      }
    });
    var writeMs = new Date().getTime() - writeStart;
    
    // ═══════════════════════════════════════════════════════════
    // الخطوة 5: حدّث Driver_Registry (مرة واحدة — سريع)
    // ═══════════════════════════════════════════════════════════
    setSaveProgress_(userId, 92, 'registry', 'تحديث سجل السائقين...');
    var registryResult = null;
    try {
      registryResult = updateDriverRegistryBatch_(trips);
    } catch (regErr) {
      Logger.log('⚠️ فشل تحديث السجل: ' + regErr.message);
    }
    
    var totalMs = new Date().getTime() - startTime;
    setSaveProgress_(userId, 100, 'done', 'اكتمل في ' + totalMs + 'ms');
    
    // سجل
    try {
      logDriverAI_('BATCH_SAVE_FAST', {
        saved: stats.updated,
        notFound: stats.notFound,
        timing: { readMs: readMs, writeMs: writeMs, totalMs: totalMs }
      }, userEmail);
    } catch(e) {}
    
    // ═══════════════════════════════════════════════════════════
    // النتيجة
    // ═══════════════════════════════════════════════════════════
    var status = 'ok';
    var message = '✅ تم حفظ ' + stats.updated + ' رحلة';
    if (stats.notFound > 0) {
      status = stats.updated > 0 ? 'partial' : 'error';
      message += ' · ⚠️ ' + stats.notFound + ' لم تُعثر';
    }
    
    return {
      status: status,
      saved: stats.updated,
      notFound: stats.notFound,
      failed: 0,
      errors: stats.errors,
      newDrivers: (registryResult && registryResult.newDrivers) || [],
      calendarQueued: false,
      message: message,
      timing: {
        readMs: readMs,
        writeMs: writeMs,
        totalMs: totalMs
      }
    };
    
  } catch (e) {
    Logger.log('❌ [driverAI_saveBatchTrips_FAST] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
// ═══════════════════════════════════════════════════════════════════
// 🚀 الحفظ اليدوي السريع — v2 يدعم Movement_Key (يصلح مشكلة التحركات المتعددة)
// ═══════════════════════════════════════════════════════════════════
function saveDriverMergeUpdate_FAST(payload) {
  var startTime = new Date().getTime();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Main_Operations');
  if (!sheet) return { status: 'error', message: 'لا توجد ورقة Main_Operations' };
  
  var opNum = String(payload.Operation_Number || '').trim();
  var dateStr = String(payload.Date || '').trim().replace(/-/g, '/');
  var movementKey = String(payload.Movement_Key || '').trim();
  var rowIndexHint = Number(payload.Row_Index) || 0;
  
  if (!opNum || !dateStr) return { status: 'error', message: 'بيانات ناقصة' };
  
  // ═══ 1. اقرأ العناوين + كل الصفوف مرة واحدة
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colMap = {};
  for (var i = 0; i < headers.length; i++) {
    var h = String(headers[i] || '').trim();
    if (h) colMap[h] = i;
  }
  
  var allData = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  
  var opColIdx = colMap['Operation_Number'];
  var dateColIdx = colMap['Date'];
  var mkColIdx = colMap['Movement_Key'];
  
  if (opColIdx === undefined || dateColIdx === undefined) {
    return { status: 'error', message: 'أعمدة مفقودة' };
  }
  
  // ═══════════════════════════════════════════════════════════════════
  // ⚡ 2. استراتيجية البحث الثلاثية (الأدق أولاً)
  // ═══════════════════════════════════════════════════════════════════
  var targetIdx = -1;
  var matchMethod = '';
  
  // ─── الاستراتيجية 1: Movement_Key (الأدق — يفرّق التحركات المتعددة)
  if (movementKey && mkColIdx !== undefined) {
    for (var r = 0; r < allData.length; r++) {
      var rowMk = String(allData[r][mkColIdx] || '').trim();
      if (rowMk === movementKey) {
        targetIdx = r;
        matchMethod = 'Movement_Key';
        break;
      }
    }
  }
  
  // ─── الاستراتيجية 2: Row_Index (سريع — رقم الصف المعروف)
  if (targetIdx === -1 && rowIndexHint > 0) {
    var hintRow = rowIndexHint - 2;
    if (hintRow >= 0 && hintRow < allData.length) {
      var hintOp = String(allData[hintRow][opColIdx] || '').trim();
      var hintDate = allData[hintRow][dateColIdx];
      var hintDateStr = hintDate instanceof Date
        ? Utilities.formatDate(hintDate, Session.getScriptTimeZone(), 'yyyy/MM/dd')
        : String(hintDate || '').trim().replace(/-/g, '/');
      
      if (hintOp === opNum && hintDateStr === dateStr) {
        targetIdx = hintRow;
        matchMethod = 'Row_Index';
      }
    }
  }
  
  // ─── الاستراتيجية 3: آخر تطابق (Fallback للتوافق مع الكود القديم)
  if (targetIdx === -1) {
    // ✅ مهم: نأخذ **آخر** تطابق بدل الأول — لأن الحفظ السابق يكتب في الأول
    for (var r = allData.length - 1; r >= 0; r--) {
      var rowOp = String(allData[r][opColIdx] || '').trim();
      if (rowOp !== opNum) continue;
      var rowDate = allData[r][dateColIdx];
      var rowDateStr = rowDate instanceof Date
        ? Utilities.formatDate(rowDate, Session.getScriptTimeZone(), 'yyyy/MM/dd')
        : String(rowDate || '').trim().replace(/-/g, '/');
      if (rowDateStr === dateStr) {
        // ✅ تحقق إضافي: إذا الصف ليس به سائق (متوقع أن يُملأ) — خذه
        var existingDriver = String(allData[r][colMap['Main_Driver']] || '').trim();
        if (!existingDriver || existingDriver === 'TBA') {
          targetIdx = r;
          matchMethod = 'Last_Empty';
          break;
        }
      }
    }
  }
  
  if (targetIdx === -1) {
    return { status: 'error', message: 'لم يُعثر على الرحلة ' + opNum + ' — ' + dateStr };
  }
  
  // ═══ 3. عدّل الصف في الذاكرة
  var row = allData[targetIdx];
  var changes = [];
  
  function setCol(name, val) {
    if (val === undefined || val === null || val === '') return;
    var ci = colMap[name];
    if (ci === undefined) return;
    row[ci] = val;
    changes.push(name);
  }
  
  // ✅ دعم المسح الصريح للسائق (clearDriver: true → Main_Driver = '')
  if (payload.clearDriver === true && colMap['Main_Driver'] !== undefined) {
    row[colMap['Main_Driver']] = '';
    changes.push('Main_Driver (cleared)');
  } else if (payload.Main_Driver) {
    var driverCell = String(payload.Main_Driver);
    if (payload.Driver_Phone) {
      driverCell = driverCell + '\n' + String(payload.Driver_Phone);
    }
    setCol('Main_Driver', driverCell);
  }
  
  setCol('Plate_Number', payload.Plate_Number);
  setCol('Transport_Company', payload.Transport_Company);
  setCol('Umrah_Company', payload.Umrah_Company);
  setCol('Foreign_Agent', payload.Foreign_Agent);
  setCol('Execution_Status', payload.Execution_Status);
  setCol('Payment_Status', payload.Payment_Status);
  setCol('Vehicle_Arrival_Time', payload.Vehicle_Arrival_Time);
  setCol('Flight_Number_Time', payload.Flight_Number_Time);
  setCol('Group_Leader_Mobile', payload.Group_Leader_Mobile);
  setCol('Amount_SAR', payload.Amount_SAR);
  setCol('Notes', payload.Notes);
  setCol('Driver_Iqama', payload.Driver_Iqama);
  
  allData[targetIdx] = row;
  
  // ═══ 4. اكتب الصف فقط (سريع جداً)
  sheet.getRange(targetIdx + 2, 1, 1, lastCol).setValues([row]);
  
  // ═══ 5. حدّث سجل السائقين (فقط عند وجود سائق وبدون تخطي)
  try {
    if (payload.Main_Driver && !payload.skipRegistry) {
      updateDriverRegistryBatch_([{
        Main_Driver: String(payload.Main_Driver).split('\n')[0].trim(),
        Driver_Phone: payload.Driver_Phone || '',
        Plate_Number: payload.Plate_Number || '',
        Transport_Company: payload.Transport_Company || '',
        Driver_ID: payload.Driver_ID || '',
        Driver_Iqama: payload.Driver_Iqama || '',
        Driver_Assist: payload.Driver_Assist || '',
        Assist_Phone: payload.Assist_Phone || ''
      }]);
    }
  } catch (e) { Logger.log('⚠️ فشل السجل: ' + e.message); }
  
  var elapsed = new Date().getTime() - startTime;
  Logger.log('⚡ [saveDriverMergeUpdate_FAST] ' + opNum + 
             ' | MK: ' + movementKey + 
             ' | Method: ' + matchMethod + 
             ' | Row: ' + (targetIdx + 2) + 
             ' | Time: ' + elapsed + 'ms');
  
  return {
    status: 'success',
    message: '✅ تم الحفظ',
    operation: opNum,
    movementKey: movementKey,
    matchedRow: targetIdx + 2,
    matchMethod: matchMethod,
    changedFields: changes,
    timing: elapsed
  };
}
// ═══════════════════════════════════════════════════════════════════
// 🧪 اختبار سرعة الحفظ الجديد
// ═══════════════════════════════════════════════════════════════════
function testSaveSpeedV2() {
  Logger.log('═══════════════════════════════════════════════════');
  Logger.log('⏱️ اختبار سرعة الحفظ الجديد');
  Logger.log('═══════════════════════════════════════════════════');
  
  // اقرأ رحلات الغد
  var tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  var dateStr = Utilities.formatDate(tomorrow, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  
  var ops = getDriverMergeData(dateStr) || [];
  
  if (ops.length === 0) {
    Logger.log('⚠️ لا رحلات في ' + dateStr);
    return;
  }
  
  // جهّز 12 رحلة للاختبار
  var testTrips = ops.slice(0, 12).map(function(op) {
    return {
      Operation_Number: op.Operation_Number,
      Date: op.Date,
      Main_Driver: String(op.Main_Driver || '').split('\n')[0] || '',
      Plate_Number: op.Plate_Number || '',
      Transport_Company: op.Transport_Company || ''
    };
  });
  
  Logger.log('📊 اختبار مع ' + testTrips.length + ' رحلة');
  Logger.log('');
  
  // ═══ تشغيل الحفظ الجديد
  var start = new Date().getTime();
  var result = driverAI_saveBatchTrips_FAST({ trips: testTrips });
  var elapsed = new Date().getTime() - start;
  
  Logger.log('⏱️ النتائج:');
  Logger.log('   ├─ قراءة كل الشيت: ' + (result.timing ? result.timing.readMs : '?') + 'ms');
  Logger.log('   ├─ كتابة الصفوف: ' + (result.timing ? result.timing.writeMs : '?') + 'ms');
  Logger.log('   └─ الإجمالي: ' + elapsed + 'ms');
  Logger.log('');
  Logger.log('📊 الإحصائيات:');
  Logger.log('   ├─ محفوظة: ' + (result.saved || 0));
  Logger.log('   ├─ لم تُعثر: ' + (result.notFound || 0));
  Logger.log('   └─ الحالة: ' + result.status);
  Logger.log('');
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  
  if (elapsed < 5000) {
    Logger.log('✅ ممتاز! أقل من 5 ثواني (' + (elapsed / 1000).toFixed(1) + 's)');
  } else if (elapsed < 10000) {
    Logger.log('⚠️ جيد لكن يمكن أفضل (' + (elapsed / 1000).toFixed(1) + 's)');
  } else {
    Logger.log('❌ لا يزال بطيئاً (' + (elapsed / 1000).toFixed(1) + 's)');
  }
  Logger.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  
  return result;
}
// ═══════════════════════════════════════════════════════════════════
// 🔬 اختبار استخراج الأسماء — تشخيصي
// ═══════════════════════════════════════════════════════════════════
function testNameExtraction() {
  var FOLDER_NAME = 'SkyTouch_Test';
  var TEST_DATE = '2026-10-04';
  
  Logger.log('════════════════════════════════════════');
  Logger.log('🔍 اختبار استخراج الأسماء');
  Logger.log('════════════════════════════════════════');
  
  // 1. اقرأ الصورة من Drive
  Logger.log('📂 البحث عن مجلد: ' + FOLDER_NAME);
  var folders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (!folders.hasNext()) {
    Logger.log('❌ المجلد غير موجود!');
    Logger.log('👉 أنشئ مجلداً في Google Drive باسم: ' + FOLDER_NAME);
    Logger.log('👉 ارفع داخله صورة واحدة للاختبار');
    return;
  }
  var folder = folders.next();
  var files = folder.getFiles();
  if (!files.hasNext()) {
    Logger.log('❌ المجلد فارغ!');
    Logger.log('👉 ارفع صورة للاختبار داخل المجلد');
    return;
  }
  var file = files.next();
  Logger.log('📸 الملف: ' + file.getName());
  
  // 2. حوّل الصورة إلى base64
  var blob = file.getBlob();
  var base64 = Utilities.base64Encode(blob.getBytes());
  var dataUrl = 'data:' + blob.getContentType() + ';base64,' + base64;
  Logger.log('📊 حجم الصورة: ' + Math.round(base64.length / 1024) + 'KB');
  
  // 3. ابنِ السياق
  var context = driverAI_buildExtractionContext_(TEST_DATE, '');
  Logger.log('📋 السياق: ' + context.operations.length + ' تشغيل، ' + 
             context.drivers.length + ' سائق');
  
  // 4. ابنِ prompt
  var promptPayload = {
    sourceType: 'image',
    fileName: file.getName(),
    selectedDate: TEST_DATE,
    transportCompany: '',
    content: '📸 صورة مرفقة'
  };
  var prompt = buildDriverExtractionPrompt_(promptPayload, context);
  Logger.log('📝 حجم الـ Prompt: ' + Math.round(prompt.length / 1024) + 'KB');
  
  // 5. اتصل بـ Gemini
  Logger.log('');
  Logger.log('🤖 إرسال إلى Gemini...');
  var t0 = new Date().getTime();
  var result = callGeminiVision_(prompt, dataUrl, {
    temperature: 0.1,
    maxOutputTokens: 8192,
    expectJSON: true
  });
  var elapsed = new Date().getTime() - t0;
  Logger.log('⏱️ استجابة في ' + elapsed + 'ms');
  
  if (!result.ok) {
    Logger.log('❌ فشل: ' + result.error);
    return;
  }
  
  // 6. اطبع الرد الخام
  Logger.log('');
  Logger.log('═══════════ الرد الخام من Gemini ═══════════');
  Logger.log(result.text);
  Logger.log('═══════════════════════════════════════════');
  Logger.log('');
  
  // 7. حلّل JSON
  var parsed = extractJSONFromText_(result.text);
  if (!parsed) {
    Logger.log('❌ فشل تحليل JSON');
    return;
  }
  
  // 8. اطبع الرحلات المُستخرجة
  Logger.log('═══════════ الرحلات المُستخرجة ═══════════');
  var trips = parsed.trips || [];
  trips.forEach(function(trip, i) {
    Logger.log('');
    Logger.log('📌 رحلة #' + (i + 1));
    Logger.log('   🔢 رقم التشغيل: ' + (trip.operationNumber ? trip.operationNumber.raw : '—'));
    Logger.log('   🚗 السائق: ' + (trip.driver && trip.driver.name ? trip.driver.name : '—'));
    Logger.log('   📱 الجوال: ' + (trip.driver && trip.driver.phone ? trip.driver.phone : '—'));
    Logger.log('   🅿️ اللوحة: ' + (trip.vehicle ? trip.vehicle.plateNumber : '—'));
  });
  
  Logger.log('');
  Logger.log('═══════════ الإحصائيات ═══════════');
  Logger.log('   ├─ الرحلات المُستخرجة: ' + trips.length);
  Logger.log('   ├─ حجم الصورة: ' + Math.round(base64.length / 1024) + 'KB');
  Logger.log('   ├─ حجم Prompt: ' + Math.round(prompt.length / 1024) + 'KB');
  Logger.log('   └─ الوقت: ' + elapsed + 'ms');
  Logger.log('═══════════════════════════════════════════');
  
  return parsed;
}
// ═══════════════════════════════════════════════════════════════════
// 🔬 فحص سجل السائقين — أسماء ناقصة
// ═══════════════════════════════════════════════════════════════════
function checkShortDriverNames() {
  Logger.log('════════════════════════════════════════');
  Logger.log('🔍 فحص السجل لأسماء قصيرة');
  Logger.log('════════════════════════════════════════');
  
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Driver_Registry');
  if (!sheet) { Logger.log('❌ لا توجد ورقة Driver_Registry'); return; }
  
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  var data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colMap = {};
  for (var i = 0; i < headers.length; i++) {
    var h = String(headers[i] || '').trim();
    if (h) colMap[h] = i;
  }
  
  var nameIdx = colMap['Driver_Name'];
  var phoneIdx = colMap['Driver_Phone'];
  
  var shortNames = [];
  var phoneDuplicates = {};
  
  for (var i = 0; i < data.length; i++) {
    var name = String(data[i][nameIdx] || '').trim();
    var phone = String(data[i][phoneIdx] || '').replace(/\D/g, '');
    var wordCount = name.split(/\s+/).filter(Boolean).length;
    
    // ✅ اسم قصير (كلمة واحدة فقط)
    if (wordCount === 1 && name.length > 0) {
      shortNames.push({
        row: i + 2,
        name: name,
        phone: phone
      });
    }
    
    // ✅ تتبع الجوالات المتكررة
    if (phone) {
      if (!phoneDuplicates[phone]) phoneDuplicates[phone] = [];
      phoneDuplicates[phone].push(name);
    }
  }
  
  Logger.log('');
  Logger.log('📊 إجمالي السجلات: ' + data.length);
  Logger.log('⚠️ أسماء بكلمة واحدة: ' + shortNames.length);
  Logger.log('');
  
  if (shortNames.length > 0) {
    Logger.log('📋 قائمة الأسماء القصيرة (أول 30):');
    shortNames.slice(0, 30).forEach(function(s) {
      Logger.log('   صف ' + s.row + ': "' + s.name + '" | 📱 ' + s.phone);
    });
    if (shortNames.length > 30) {
      Logger.log('   ... و ' + (shortNames.length - 30) + ' آخرين');
    }
  }
  
  Logger.log('');
  Logger.log('📋 جوالات مكررة بأسماء مختلفة:');
  var dupCount = 0;
  Object.keys(phoneDuplicates).forEach(function(phone) {
    if (phoneDuplicates[phone].length > 1) {
      dupCount++;
      if (dupCount <= 20) {
        Logger.log('   📱 ' + phone + ' → ' + phoneDuplicates[phone].join(' | '));
      }
    }
  });
  if (dupCount === 0) Logger.log('   (لا يوجد)');
  if (dupCount > 20) Logger.log('   ... و ' + (dupCount - 20) + ' آخرين');
  
  Logger.log('');
  Logger.log('════════════════════════════════════════');
  return { shortNames: shortNames, duplicates: dupCount };
}
// ═══════════════════════════════════════════════════════════════════
// 🧹 فحص أولي — يعرض ما سيتم تنظيفه (بدون حذف)
// ═══════════════════════════════════════════════════════════════════
function previewRegistryCleanup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Driver_Registry');
  if (!sheet) return;
  
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  var data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colMap = {};
  for (var i = 0; i < headers.length; i++) {
    var h = String(headers[i] || '').trim();
    if (h) colMap[h] = i;
  }
  
  var nameIdx = colMap['Driver_Name'];
  var phoneIdx = colMap['Driver_Phone'];
  
  // جمّع حسب الجوال
  var byPhone = {};
  for (var i = 0; i < data.length; i++) {
    var name = String(data[i][nameIdx] || '').trim();
    var phone = String(data[i][phoneIdx] || '').replace(/\D/g, '');
    if (!phone || !name) continue;
    
    if (!byPhone[phone]) byPhone[phone] = [];
    byPhone[phone].push({
      rowNum: i + 2,
      name: name,
      wordCount: name.split(/\s+/).filter(Boolean).length,
      nameLen: name.length
    });
  }
  
  Logger.log('════════════════════════════════════════');
  Logger.log('🧹 فحص التنظيف');
  Logger.log('════════════════════════════════════════');
  
  var toDelete = [];
  var toKeep = [];
  
  Object.keys(byPhone).forEach(function(phone) {
    var entries = byPhone[phone];
    if (entries.length <= 1) return;
    
    // اختر الأفضل: أكثر كلمات → أطول → يحتوي حروف عربية
    entries.sort(function(a, b) {
      if (b.wordCount !== a.wordCount) return b.wordCount - a.wordCount;
      if (b.nameLen !== a.nameLen) return b.nameLen - a.nameLen;
      var aAr = /[\u0600-\u06FF]/.test(a.name) ? 1 : 0;
      var bAr = /[\u0600-\u06FF]/.test(b.name) ? 1 : 0;
      return bAr - aAr;
    });
    
    var best = entries[0];
    toKeep.push({ phone: phone, keep: best.name, row: best.rowNum });
    
    Logger.log('');
    Logger.log('📱 ' + phone);
    Logger.log('   ✅ الاحتفاظ (صف ' + best.rowNum + '): "' + best.name + '"');
    
    for (var k = 1; k < entries.length; k++) {
      toDelete.push(entries[k].rowNum);
      Logger.log('   ❌ حذف (صف ' + entries[k].rowNum + '): "' + entries[k].name + '"');
    }
  });
  
  Logger.log('');
  Logger.log('════════════════════════════════════════');
  Logger.log('📊 ملخص:');
  Logger.log('   ├─ صفوف سيتم حذفها: ' + toDelete.length);
  Logger.log('   └─ صفوف ستبقى: ' + toKeep.length);
  Logger.log('════════════════════════════════════════');
  
  return { toDelete: toDelete, toKeep: toKeep };
}
// ═══════════════════════════════════════════════════════════════════
// 🎨 دوال مساعدة مشتركة (للتفويج + طلب السائقين)
// ═══════════════════════════════════════════════════════════════════
function _skGetLocIcon_(loc) {
  if (!loc) return '📍';
  var l = loc.toLowerCase();
  if (l.includes('مطار') || l.includes('airport')) return '✈️';
  if (l.includes('مكة') || l.includes('makkah')) return '🕋';
  if (l.includes('مدينة') || l.includes('madinah')) return '🕌';
  if (l.includes('جدة') || l.includes('jeddah')) return '🏙️';
  return '📍';
}

function _skGetMvStyle_(mv) {
  if (!mv) return { icon: '🚍', color: '#475569', bg: '#f1f5f9' };
  var m = mv.toLowerCase();
  if (m.includes('وصول') || m.includes('استقبال')) return { icon: '🛬', color: '#166534', bg: 'radial-gradient(circle at 30% 30%,#dcfce7,#f0fdf4)' };
  if (m.includes('مغادرة')) return { icon: '🛫', color: '#991b1b', bg: 'radial-gradient(circle at 30% 30%,#fee2e2,#fef2f2)' };
  if (m.includes('مزارات')) return { icon: '🕌', color: '#92400e', bg: 'radial-gradient(circle at 30% 30%,#fef3c7,#fffbeb)' };
  if (m.includes('بين المدن')) return { icon: '🚌', color: '#0c4a6e', bg: 'radial-gradient(circle at 30% 30%,#e0f2fe,#f0f9ff)' };
  return { icon: '🚍', color: '#475569', bg: '#f1f5f9' };
}

// ✅ المسار في سطرين بلونين مختلفين
function _skRouteTwoLines_(from, to) {
  var fromIcon = _skGetLocIcon_(from);
  var toIcon = _skGetLocIcon_(to);
  var r = '';
  if (from) r += '<div style="font-weight:800;font-size:11px;color:#1e293b;line-height:1.45;text-align:right;">' + fromIcon + ' ' + from + '</div>';
  if (to) r += '<div style="font-weight:800;font-size:11px;color:#0A6E8A;line-height:1.45;text-align:right;margin-top:2px;">' + toIcon + ' <span style="color:#C9A84C;font-weight:900;">←</span> ' + to + '</div>';
  return r || '<span style="color:#94a3b8;">—</span>';
}

// ✅ عدد الركاب (كبير + عريض)
function _skPaxBlock_(pax, bus) {
  var r = '<div style="font-size:18px;font-weight:900;color:#d35400;font-family:Cairo,monospace;line-height:1;">👥 ' + (pax || '—') + '</div>';
  if (bus) r += '<div style="font-size:11px;font-weight:800;color:#0ea5e9;margin-top:3px;">🚌 ' + bus + '</div>';
  return r;
}

// ✅ الوقت والرحلة
function _skTimeBlock_(arrival, flight) {
  var r = '';
  if (arrival && String(arrival).trim() && String(arrival).trim() !== '---') {
    r += '<div style="font-weight:900;color:#0F172A;font-size:14px;direction:ltr;font-family:Cairo,monospace;">⏰ ' + arrival + '</div>';
  }
  if (flight && String(flight).trim() && String(flight).trim() !== '---') {
    r += '<div style="margin-top:4px;display:inline-block;background:linear-gradient(135deg,#0A6E8A,#005f73);color:#FFF;font-weight:900;font-size:10.5px;direction:ltr;font-family:Cairo,monospace;padding:2px 8px;border-radius:5px;">✈️ ' + flight + '</div>';
  }
  return r || '—';
}

// ✅ صفوف جدول عامة (تُستخدم في كلا البطاقتين)
function _skBuildRows_(trips, opts) {
  opts = opts || {};
  var rows = '';
  var isRequest = !!opts.isRequest;
  
  trips.forEach(function(t, i) {
    var rowClass = (i % 2 === 0) ? 'even' : 'odd';
    var mvs = _skGetMvStyle_(t.Movement_Type || '');
    var route = _skRouteTwoLines_(t.From || '', t.To || '');
    var timeBlock = _skTimeBlock_(t.Vehicle_Arrival_Time || '', t.Flight_Number_Time || '');
    var paxBlock = _skPaxBlock_(t.Pax_Count || '', t.Buses_Needed || '');
    
    var groupLines = String(t.Group_Number || '—').split(/\s+/).filter(function(p){return p.length>=10;}).map(function(p){return '<div style="color:#dc2626;font-weight:900;font-size:11px;font-family:Cairo,monospace;line-height:1.5;">'+p+'</div>';}).join('');
    if (!groupLines) groupLines = '—';
    
    rows += '<tr class="' + rowClass + '">';
    rows += '<td style="text-align:center;font-weight:900;color:#0A6E8A;font-size:12px;background:#e8f4f8;">' + (i + 1) + '</td>';
    rows += '<td style="text-align:center;font-weight:900;color:#005f73;font-family:Cairo,monospace;font-size:13px;">' + (t.Operation_Number || '—') + '</td>';
    rows += '<td>' + route + '</td>';
    rows += '<td style="text-align:center;"><span style="background:' + mvs.bg + ';color:' + mvs.color + ';padding:3px 8px;border-radius:100px;font-size:10px;font-weight:900;display:inline-block;">' + mvs.icon + ' ' + (t.Movement_Type || '—') + '</span></td>';
    rows += '<td style="text-align:center;">' + timeBlock + '</td>';
    
    if (isRequest) {
      // ✅ طلب سائقين — خلية فارغة لبيانات السائق
      rows += '<td style="text-align:center;">' + paxBlock + '</td>';
      rows += '<td style="text-align:center;font-weight:800;color:#0a9396;font-size:11px;">' + (t.Foreign_Agent || '—') + '</td>';
      rows += '<td style="text-align:center;">' + groupLines + '</td>';
      rows += '<td style="padding:4px;"><div style="height:40px;background:repeating-linear-gradient(45deg,#f8fafc 0 6px,#ffffff 6px 12px);border-radius:4px;"></div></td>';
    } else {
      // ✅ تفويج — خلية السائق+النقل
      var drv = _skFmtDriverDispatch_(t.Main_Driver || '', t.Plate_Number || '', t.Transport_Company || t.Main_Transport_Company || '');
      rows += '<td style="text-align:center;">' + paxBlock + '</td>';
      rows += '<td style="text-align:right;padding:7px 9px;direction:rtl;">' + drv + '</td>';
      rows += '<td style="text-align:center;">' + groupLines + '</td>';
      rows += '<td style="text-align:center;font-weight:700;font-size:10px;">' + (t.Foreign_Agent || '—') + '</td>';
    }
    
    rows += '</tr>';
  });
  return rows;
}

function _skFmtDriverDispatch_(driver, plate, transport) {
  if (!driver || !String(driver).trim() || String(driver).trim() === 'TBA') {
    var r = '<div style="color:#94a3b8;font-style:italic;font-size:11px;">🚗 غير محدد</div>';
    if (transport && String(transport).trim() && String(transport).trim() !== '---') {
      r += '<div style="font-weight:800;color:#1e3a5f;font-size:10.5px;margin-top:3px;padding-top:3px;border-top:1px dashed #cbd5e1;">🏢 ' + transport + '</div>';
    }
    return r;
  }
  var lines = String(driver).split('\n');
  var name = (lines[0] || '—').trim();
  var phone = (lines[1] || '').trim();
  if (!phone) {
    var m = String(driver).match(/(\+?\d[\d\s\-]{5,})/);
    if (m) { phone = m[0].trim(); name = String(driver).replace(m[0], '').trim() || name; }
  }
  var res = '<div style="font-weight:900;color:#0f172a;font-size:12.5px;line-height:1.3;">🚗 ' + name + '</div>';
  if (phone) res += '<div style="font-weight:900;color:#dc2626;font-size:13px;direction:ltr;font-family:Cairo,monospace;margin-top:2px;">📱 ' + phone + '</div>';
  if (plate && String(plate).trim() && String(plate).trim() !== 'TBA') {
    res += '<div style="font-weight:900;color:#78350F;font-size:12px;font-family:Cairo,monospace;background:linear-gradient(135deg,#FEF3C7,#FDE68A);padding:2px 8px;border-radius:5px;display:inline-block;margin-top:3px;border:1px solid #F59E0B;">🅿️ ' + plate + '</div>';
  }
  if (transport && String(transport).trim() && String(transport).trim() !== '---') {
    res += '<div style="font-weight:800;color:#1e3a5f;font-size:10.5px;margin-top:3px;padding-top:3px;border-top:1px dashed #cbd5e1;">🏢 ' + transport + '</div>';
  }
  return res;
}

// ✅ تجميع الرحلات حسب المنطقة
function _skGroupByRegion_(trips) {
  var REGIONS = [
    { key: 'makkah', name: 'مكة المكرمة', icon: '🕋', keywords: ['مكة المكرمة', 'مكة'] },
    { key: 'jeddah_airport', name: 'مطار جدة', icon: '✈️', keywords: ['مطار جدة'] },
    { key: 'madinah_airport', name: 'مطار المدينة', icon: '✈️', keywords: ['مطار المدينة'] },
    { key: 'madinah', name: 'المدينة المنورة', icon: '🕌', keywords: ['المدينة المنورة', 'المدينة'] },
    { key: 'taif_airport', name: 'مطار الطائف', icon: '✈️', keywords: ['مطار الطائف'] }
  ];
  var grouped = { order: [], data: {} };
  REGIONS.forEach(function(r) { grouped.data[r.key] = []; });
  grouped.data['other'] = [];
  
  trips.forEach(function(t) {
    var from = String(t.From || '').trim();
    var placed = false;
    for (var i = 0; i < REGIONS.length && !placed; i++) {
      for (var k = 0; k < REGIONS[i].keywords.length; k++) {
        if (from.indexOf(REGIONS[i].keywords[k]) >= 0) {
          grouped.data[REGIONS[i].key].push(t);
          placed = true;
          break;
        }
      }
    }
    if (!placed) grouped.data['other'].push(t);
  });
  
  REGIONS.forEach(function(r) {
    if (grouped.data[r.key].length) {
      grouped.data[r.key].sort(function(a,b) { return String(a.Vehicle_Arrival_Time||'99:99').localeCompare(String(b.Vehicle_Arrival_Time||'99:99')); });
      grouped.order.push({ key: r.key, name: r.name, icon: r.icon, trips: grouped.data[r.key] });
    }
  });
  if (grouped.data['other'].length) {
    grouped.order.push({ key: 'other', name: 'مناطق أخرى', icon: '📍', trips: grouped.data['other'] });
  }
  return grouped;
}

// ✅ شريط الملخص
function _skSummaryHTML_(trips) {
  var totalPax = 0, assigned = 0, unassigned = 0;
  trips.forEach(function(t) {
    totalPax += parseInt(t.Pax_Count) || 0;
    var d = String(t.Main_Driver || '').split('\n')[0].trim();
    if (d && d !== 'TBA' && d !== '—') assigned++; else unassigned++;
  });
  var groupsSet = {};
  trips.forEach(function(t) {
    var g = String(t.Group_Number || '').trim();
    if (!g) return;
    g.split(/\s+/).forEach(function(p){ p = p.trim(); if (p.length >= 10 && /^\d+$/.test(p)) groupsSet[p] = true; });
  });
  var groupsCount = Object.keys(groupsSet).length;
  
  var H = [];
  H.push('<div class="summary-section">');
  H.push('<h3 class="summary-title">📊 ملخص التقرير</h3>');
  H.push('<div class="summary-grid">');
  H.push('<div class="sum-card s1"><div class="sum-lbl">🚍 الرحلات</div><div class="sum-val">' + trips.length + '</div></div>');
  H.push('<div class="sum-card s2"><div class="sum-lbl">📁 المجموعات</div><div class="sum-val">' + groupsCount + '</div></div>');
  H.push('<div class="sum-card s3"><div class="sum-lbl">✅ مُعيَّن</div><div class="sum-val">' + assigned + '</div></div>');
  H.push('<div class="sum-card s4"><div class="sum-lbl">👥 الركاب</div><div class="sum-val">' + totalPax + '</div></div>');
  H.push('<div class="sum-card s5"><div class="sum-lbl">🚌 بدون سائق</div><div class="sum-val">' + unassigned + '</div></div>');
  H.push('</div></div>');
  return H.join('');
}

// ✅ ستايل مشترك للبطاقتين
function _skCommonStyles_(H) {
  H.push('@page{size:A4 landscape;margin:3mm;}');
  H.push('*{margin:0;padding:0;box-sizing:border-box;}');
  H.push('body{font-family:Tajawal,sans-serif;background:#e5e7eb;padding:20px;-webkit-print-color-adjust:exact;print-color-adjust:exact;display:flex;justify-content:center;min-height:100vh;}');
  H.push('.paper{background:white;width:100%;max-width:277mm;padding:10mm 8mm 6mm;border-top:8px solid #005f73;box-shadow:0 10px 30px rgba(0,0,0,0.25);border-radius:4px;}');
  H.push('.hdr{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding-bottom:10px;border-bottom:3px solid #005f73;margin-bottom:12px;gap:14px;}');
  H.push('.hdr-brand{display:flex;align-items:center;gap:12px;justify-self:start;}');
  H.push('.hdr-brand .mark{width:44px;height:44px;border-radius:12px;background:linear-gradient(135deg,#005f73,#0a9396);color:#fff;display:grid;place-items:center;font-size:22px;font-weight:900;box-shadow:0 6px 16px rgba(10,110,138,.3);}');
  H.push('.hdr-brand h1{font-size:19px;font-weight:900;color:#005f73;line-height:1.15;margin:0;}');
  H.push('.hdr-brand small{font-size:10px;color:#94a3b8;font-weight:600;}');
  H.push('.hdr-date-center{justify-self:center;}');
  H.push('.hdr-date-center .big-date{display:inline-block;background:linear-gradient(135deg,#fff8f0,#ffebcc);border:2.5px solid #d35400;border-radius:30px;padding:8px 26px;font-size:22px;font-weight:900;color:#d35400;letter-spacing:1px;box-shadow:0 4px 14px rgba(211,84,0,0.18);font-family:Cairo,Tajawal,sans-serif;white-space:nowrap;}');
  H.push('.hdr-meta{text-align:left;justify-self:end;direction:rtl;}');
  H.push('.hdr-meta .title{font-size:14px;font-weight:900;color:#005f73;}');
  H.push('.msg-box{background:linear-gradient(135deg,#f0f9ff,#f8fafc);border-right:5px solid #005f73;padding:12px 18px;margin-bottom:12px;border-radius:8px;}');
  H.push('.msg-box p{margin:0;line-height:1.8;}');
  H.push('.msg-box p:first-child{font-size:15px;font-weight:900;color:#005f73;margin-bottom:4px;}');
  H.push('.msg-box p:last-child{font-size:13px;font-weight:700;color:#1e293b;}');
  H.push('.region-block{margin-top:10px;page-break-inside:auto;}');
  H.push('.region-header{display:flex;align-items:center;gap:10px;padding:7px 14px;border-right:5px solid #005f73;background:linear-gradient(90deg,rgba(10,110,138,0.07),rgba(10,110,138,0.01));border-radius:0 12px 12px 0;page-break-after:avoid;}');
  H.push('.region-icon{font-size:18px;}');
  H.push('.region-name{font-size:14.5px;font-weight:900;color:#005f73;flex:1;}');
  H.push('.region-count{background:#005f73;color:white;padding:3px 12px;border-radius:100px;font-size:11px;font-weight:900;min-width:28px;text-align:center;}');
  H.push('.region-table{width:100%;border-collapse:collapse;font-size:10.5px;table-layout:fixed;border:1px solid #e2e8f0;border-top:none;}');
  H.push('.region-table thead th{background:#005f73;color:white;padding:8px 4px;border:1px solid #004c5c;font-weight:800;font-size:10px;text-align:center;vertical-align:middle;}');
  H.push('tr{page-break-inside:avoid!important;page-break-after:auto!important;}');
  H.push('thead{display:table-header-group!important;}');
  H.push('td{padding:7px 5px;border:1px solid #e2e8f0;color:#1e293b;font-size:10.5px;word-wrap:break-word;line-height:1.4;vertical-align:middle;}');
  H.push('tr.even{background:#ffffff;} tr.odd{background:#f8fafc;}');
  H.push('.summary-section{margin-top:16px;padding-top:14px;border-top:3px solid #005f73;page-break-inside:avoid;}');
  H.push('.summary-title{font-size:14px;font-weight:900;color:#005f73;margin:0 0 10px 0;padding-right:10px;border-right:5px solid #C9A84C;}');
  H.push('.summary-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;}');
  H.push('.sum-card{background:linear-gradient(135deg,#f8fafc,#f1f5f9);padding:12px 8px;border-radius:10px;text-align:center;border-right:5px solid #005f73;}');
  H.push('.sum-card.s2{border-right-color:#0a9396;} .sum-card.s3{border-right-color:#047857;} .sum-card.s4{border-right-color:#d35400;} .sum-card.s5{border-right-color:#dc2626;}');
  H.push('.sum-lbl{font-size:10px;color:#64748b;font-weight:800;margin-bottom:6px;}');
  H.push('.sum-val{font-size:22px;font-weight:900;color:#005f73;font-family:Cairo,monospace;line-height:1;}');
  H.push('.sum-card.s2 .sum-val{color:#0a9396;} .sum-card.s3 .sum-val{color:#047857;} .sum-card.s4 .sum-val{color:#d35400;} .sum-card.s5 .sum-val{color:#dc2626;}');
  H.push('footer{border-top:2px solid #e2e8f0;padding:12px 16px;margin-top:14px;display:flex;justify-content:space-between;align-items:center;gap:12px;background:#f8fafc;border-radius:10px;page-break-inside:avoid;}');
  H.push('.sig-block{display:flex;align-items:center;gap:10px;padding:8px 14px;background:white;border-radius:10px;border-right:4px solid #005f73;}');
  H.push('.sig-icon{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#005f73,#0a9396);color:white;display:grid;place-items:center;font-size:16px;}');
  H.push('.sig-lbl{font-size:9px;color:#94a3b8;font-weight:700;}');
  H.push('.sig-name{font-size:12px;font-weight:900;color:#005f73;margin-top:1px;}');
  H.push('.seal{width:64px;height:64px;border:3px dashed #C9A84C;border-radius:50%;display:grid;place-items:center;color:#9A7B26;font-size:9px;font-weight:900;text-align:center;line-height:1.2;padding:6px;background:radial-gradient(circle,rgba(201,168,76,0.06),transparent 70%);}');
  H.push('@media print{body{background:white!important;padding:0!important;}.paper{box-shadow:none!important;padding:5mm 5mm 4mm!important;}.hdr,.msg-box,.region-header,thead th,tr.odd,.summary-section,footer,.sig-block,.seal{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}}');
  H.push('.region-table thead{page-break-after:avoid!important;}');
  H.push('.region-table{page-break-inside:auto!important;}');
  H.push('.region-table tbody tr{page-break-inside:avoid!important;}');
}

// ✅ سكربت الإغلاق التلقائي
function _skCloseScript_(options) {
  options = options || {};
  
  // ✅ عند توليد PDF — لا سكربت إغلاق (يُفسد التحويل)
  if (options.skipCloseScript === true) {
    return '';
  }
  
  var s = '<script>';
  s += 'window._skCloseTries = 0;';
  s += 'function _skClose_(){';
  s += '  window._skCloseTries++;';
  s += '  try { window.open("", "_self"); } catch(e) {}';
  s += '  try { window.close(); } catch(e) {}';
  s += '  try { if (window.top && window.top !== window) window.top.close(); } catch(e) {}';
  s += '  try { if (window.parent && window.parent !== window) window.parent.close(); } catch(e) {}';
  s += '  try { window.open("", "_self", "noopener").close(); } catch(e) {}';
  s += '  if (window._skCloseTries < 4) {';
  s += '    setTimeout(_skClose_, 250);';
  s += '  } else {';
  s += '    try {';
  s += '      document.open();';
  s += '      document.write(\'<!DOCTYPE html><html dir="rtl"><head><meta charset="UTF-8"><title>✅ تمت الطباعة</title></head><body style="margin:0;font-family:Tajawal,Arial,sans-serif;background:linear-gradient(135deg,#f0f9ff,#f8fafc);display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;direction:rtl;"><div style="padding:40px;"><div style="font-size:90px;line-height:1;margin-bottom:20px;">✅</div><h2 style="color:#0A6E8A;font-weight:900;margin:0 0 12px;font-size:26px;">تم إرسال البطاقة للطباعة</h2><p style="color:#64748b;font-size:16px;margin:0 0 24px;font-weight:600;">يمكنك إغلاق هذا التبويب الآن والعودة للنظام</p><button onclick="try{window.close();}catch(e){}" style="padding:12px 28px;background:linear-gradient(135deg,#0A6E8A,#0a9396);color:white;border:none;border-radius:10px;font-family:inherit;font-size:15px;font-weight:800;cursor:pointer;">إغلاق التبويب</button></div></body></html>\');';
  s += '      document.close();';
  s += '    } catch(e) {}';
  s += '  }';
  s += '}';
  s += 'setTimeout(function(){ try{ window.focus(); window.print(); } catch(e){} }, 700);';
  s += 'window.onafterprint = function(){ setTimeout(_skClose_, 300); };';
  s += 'window.onbeforeunload = function(){ setTimeout(_skClose_, 100); };';
  s += 'setTimeout(_skClose_, 60000);';
  s += '<\/script>';
  return s;
}

// ═══════════════════════════════════════════════════════════════════
// 🚐 قالب طلب بيانات السائقين (بمناطق + ملخص + مسار سطرين)
// ═══════════════════════════════════════════════════════════════════
function driverAI_buildDriverRequestCardHTML_(trips, options) {
  trips = Array.isArray(trips) ? trips : [];
  options = options || {};
  if (!trips.length) return driverAI_buildBatchTableHTML_([], options);
  
  var date = String(options.date || '').replace(/-/g, '/');
  var transportCompany = String(options.transportCompany || '');
  var userName = options.userName || 'إدارة التشغيل';
  var companyName = options.companyName || 'SkyTouch';
  var fileName = options.fileName || ('طلب سائقين - ' + transportCompany + ' - ' + date);
  var printDate = new Date().toLocaleDateString('en-GB');
  
  var H = [];
  H.push('<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8">');
  H.push('<title>' + fileName + '</title>');
  H.push('<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&family=Tajawal:wght@400;500;700;800;900&display=swap" rel="stylesheet">');
  H.push('<style>');
  _skCommonStyles_(H);
  H.push('.tbl-wrap{margin:3mm 6mm;}');
  H.push('.footer{margin:3mm 6mm 4mm;padding:10px 14px;}');
  H.push('</style></head><body>');
  H.push('<div class="paper">');
  
  H.push('<div class="hdr">');
  H.push('<div class="hdr-brand"><div class="mark">S</div><div><h1>SkyTouch Operations</h1><small>نظام إدارة العمليات</small></div></div>');
  H.push('<div class="hdr-date-center"><div class="big-date">📅 ' + date + '</div></div>');
  H.push('<div class="hdr-meta"><div class="title">🚐 طلب بيانات السائقين</div></div>');
  H.push('</div>');
  
  H.push('<div class="msg-box">');
  H.push('<p>السادة عمليات <strong>' + transportCompany + '</strong> المحترمين،</p>');
  H.push('<p>يُرجى تزويدنا ببيانات السائقين والمركبات مع ضمان ابلاغهم ووصولهم في المواعيد المحددة للتحركات التالية ليوم <strong>' + date + '</strong>. وفي حال وجود اي اختلاف او تغيير يرجى ابلاغنا فوراً.</p>');
  H.push('</div>');
  
  // رؤوس الجدول
  var THEAD = '<tr>' +
    '<th style="width:30px;">#</th>' +
    '<th style="width:70px;">🔢 التشغيل</th>' +
    '<th style="width:125px;">🗺️ المسار</th>' +
    '<th style="width:80px;">🚍 النوع</th>' +
    '<th style="width:90px;">⏰ الحضور / الرحلة</th>' +
    '<th style="width:75px;">👥 الركاب</th>' +
    '<th style="width:90px;">🤝 الوكيل</th>' +
    '<th style="width:110px;">📁 المجموعة</th>' +
    '<th style="width:180px;">🚗 بيانات السائق<br><span style="font-weight:400;font-size:9px;">(للاستكمال)</span></th>' +
    '</tr>';
  
  // تجميع حسب المنطقة
  var grouped = _skGroupByRegion_(trips);
  grouped.order.forEach(function(grp) {
    H.push('<div class="region-block">');
    H.push('<div class="region-header"><span class="region-icon">' + grp.icon + '</span><span class="region-name">' + grp.name + '</span><span class="region-count">' + grp.trips.length + '</span></div>');
    H.push('<table class="region-table"><thead>' + THEAD + '</thead><tbody>');
    H.push(_skBuildRows_(grp.trips, { isRequest: true }));
    H.push('</tbody></table></div>');
  });
  
  // الملخص
  H.push(_skSummaryHTML_(trips));
  
  H.push('<footer>');
  H.push('<div class="sig-block"><div class="sig-icon">👤</div><div><div class="sig-lbl">إدارة التشغيل</div><div class="sig-name">' + userName + '</div><div style="font-size:9px;color:#94a3b8;">' + printDate + '</div></div></div>');
  H.push('<div style="text-align:center;font-size:10px;color:#94a3b8;font-weight:700;flex:1;">📌 وثيقة رسمية من ' + companyName + '</div>');
  H.push('<div class="seal">معتمد<br>' + companyName + '</div>');
  H.push('</footer>');
  
  H.push('</div>');  
  H.push(_skCloseScript_({ skipCloseScript: !!options.skipCloseScript }));
  H.push('</body></html>');
  return H.join('');
}

// ═══════════════════════════════════════════════════════════════════
// 📋 قالب طلب التفويج (بمناطق + ملخص + مسار سطرين + عمود السائق)
// ═══════════════════════════════════════════════════════════════════
function driverAI_buildDispatchCardHTML_(trips, options) {
  trips = Array.isArray(trips) ? trips : [];
  options = options || {};
  if (!trips.length) return driverAI_buildBatchTableHTML_([], options);
  
  var date = String(options.date || '').replace(/-/g, '/');
  var umrahCompany = String(options.umrahCompany || '');
  var userName = options.userName || 'إدارة التشغيل';
  var companyName = options.companyName || 'SkyTouch';
  var fileName = options.fileName || ('طلب تفويج - ' + umrahCompany + ' - ' + date);
  var printDate = new Date().toLocaleDateString('en-GB');
  
  var H = [];
  H.push('<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8">');
  H.push('<title>' + fileName + '</title>');
  H.push('<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&family=Tajawal:wght@400;500;700;800;900&display=swap" rel="stylesheet">');
  H.push('<style>');
  _skCommonStyles_(H);
  H.push('</style></head><body>');
  H.push('<div class="paper">');
  
  H.push('<div class="hdr">');
  H.push('<div class="hdr-brand"><div class="mark">S</div><div><h1>SkyTouch Operations</h1><small>نظام إدارة العمليات</small></div></div>');
  H.push('<div class="hdr-date-center"><div class="big-date">📅 ' + date + '</div></div>');
  H.push('<div class="hdr-meta"><div class="title">📋 طلب تفويج</div></div>');
  H.push('</div>');
  
  H.push('<div class="msg-box">');
  H.push('<p>السادة عمليات شركة <strong>' + umrahCompany + '</strong>،</p>');
  H.push('<p>يُرجى اعتماد التحركات التالية وتزويدنا بالتفويجات اللازمة ليوم <strong>' + date + '</strong> شاكرين ومقدرين تعاونكم.</p>');
  H.push('</div>');
  
  // رؤوس الجدول
  var THEAD = '<tr>' +
    '<th style="width:30px;">#</th>' +
    '<th style="width:70px;">🔢 التشغيل</th>' +
    '<th style="width:115px;">🗺️ المسار</th>' +
    '<th style="width:75px;">🚍 النوع</th>' +
    '<th style="width:90px;">⏰ الحضور / الرحلة</th>' +
    '<th style="width:75px;">👥 الركاب</th>' +
    '<th style="width:175px;">🚗 السائق / شركة النقل</th>' +
    '<th style="width:100px;">📁 المجموعة</th>' +
    '<th style="width:90px;">🤝 الوكيل</th>' +
    '</tr>';
  
  // تجميع حسب المنطقة
  var grouped = _skGroupByRegion_(trips);
  grouped.order.forEach(function(grp) {
    H.push('<div class="region-block">');
    H.push('<div class="region-header"><span class="region-icon">' + grp.icon + '</span><span class="region-name">' + grp.name + '</span><span class="region-count">' + grp.trips.length + '</span></div>');
    H.push('<table class="region-table"><thead>' + THEAD + '</thead><tbody>');
    H.push(_skBuildRows_(grp.trips, { isRequest: false }));
    H.push('</tbody></table></div>');
  });
  
  // الملخص
  H.push(_skSummaryHTML_(trips));
  
  H.push('<footer>');
  H.push('<div class="sig-block"><div class="sig-icon">👤</div><div><div class="sig-lbl">إدارة التشغيل</div><div class="sig-name">' + userName + '</div><div style="font-size:9px;color:#94a3b8;">' + printDate + '</div></div></div>');
  H.push('<div style="text-align:center;font-size:10px;color:#94a3b8;font-weight:700;flex:1;">📌 وثيقة رسمية من ' + companyName + '</div>');
  H.push('<div class="seal">معتمد<br>' + companyName + '</div>');
  H.push('</footer>');
  
  H.push('</div>');
  H.push(_skCloseScript_({ skipCloseScript: !!options.skipCloseScript }));
  H.push('</body></html>');
  return H.join('');
}
// ═══════════════════════════════════════════════════════════════════
// 📋 سجل المراسلات الرسمي (Communication Log)
// ═══════════════════════════════════════════════════════════════════

function _ensureCommLogSheet_() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Communication_Log');
    if (sheet) return sheet;
    
    sheet = ss.insertSheet('Communication_Log');
    var headers = ['Timestamp', 'Movement_Key', 'Operation_Number', 'Date',
                   'Direction', 'Type', 'Recipient', 'Content', 'Sender', 'Notes'];
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    var hdrRange = sheet.getRange(1, 1, 1, headers.length);
    hdrRange.setFontWeight('bold').setBackground('#0A6E8A').setFontColor('#FFFFFF');
    hdrRange.setHorizontalAlignment('center');
    sheet.setColumnWidth(1, 160);
    sheet.setColumnWidth(2, 150);
    sheet.setColumnWidth(3, 110);
    sheet.setColumnWidth(4, 100);
    sheet.setColumnWidth(5, 80);
    sheet.setColumnWidth(6, 90);
    sheet.setColumnWidth(7, 180);
    sheet.setColumnWidth(8, 420);
    sheet.setColumnWidth(9, 160);
    sheet.setColumnWidth(10, 200);
    Logger.log('✅ [commLog] أنشأت ورقة Communication_Log');
    return sheet;
  } catch (e) {
    Logger.log('❌ [_ensureCommLogSheet_] ' + e.message);
    return null;
  }
}

function commLog_add(entry) {
  try {
    if (!entry || typeof entry !== 'object') {
      return { status: 'error', message: 'بيانات مفقودة' };
    }
    var sheet = _ensureCommLogSheet_();
    if (!sheet) return { status: 'error', message: 'فشل الوصول للورقة' };
    
    var row = [
      new Date(),
      String(entry.movementKey || '').trim(),
      String(entry.operationNumber || '').trim(),
      String(entry.date || '').trim(),
      String(entry.direction || 'out').toLowerCase(),
      String(entry.type || 'note').toLowerCase(),
      String(entry.recipient || '').trim(),
      String(entry.content || '').substring(0, 5000),
      String(entry.sender || '').trim(),
      String(entry.notes || '').trim()
    ];
    sheet.appendRow(row);
    return { status: 'ok', logged: true };
  } catch (e) {
    Logger.log('❌ [commLog_add] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

function commLog_addBatch(entries) {
  try {
    if (!entries || !entries.length) return { status: 'ok', logged: 0 };
    var sheet = _ensureCommLogSheet_();
    if (!sheet) return { status: 'error', message: 'فشل الوصول للورقة' };
    
    var now = new Date();
    var rows = entries.map(function(entry) {
      return [
        now,
        String(entry.movementKey || '').trim(),
        String(entry.operationNumber || '').trim(),
        String(entry.date || '').trim(),
        String(entry.direction || 'out').toLowerCase(),
        String(entry.type || 'note').toLowerCase(),
        String(entry.recipient || '').trim(),
        String(entry.content || '').substring(0, 5000),
        String(entry.sender || '').trim(),
        String(entry.notes || '').trim()
      ];
    });
    
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 10).setValues(rows);
    return { status: 'ok', logged: rows.length };
  } catch (e) {
    Logger.log('❌ [commLog_addBatch] ' + e.message);
    return { status: 'error', message: e.message };
  }
}
function commLog_getForTrip(payload) {
  try {
    payload = payload || {};
    var movementKey = String(payload.movementKey || '').trim();
    var opNum = String(payload.operationNumber || '').trim();
    var dateStr = String(payload.date || '').trim().replace(/-/g, '/');
    
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Communication_Log');
    if (!sheet) return { status: 'ok', entries: [], count: 0 };
    
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow < 2 || lastCol < 1) return { status: 'ok', entries: [], count: 0 };
    
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var cm = {};
    for (var i = 0; i < headers.length; i++) {
      if (headers[i]) cm[String(headers[i]).trim()] = i;
    }
    
    if (cm['Timestamp'] === undefined || cm['Movement_Key'] === undefined) {
      return { status: 'error', message: 'Communication_Log: أعمدة مفقودة', entries: [] };
    }
    
    var data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
    var entries = [];
    
    for (var r = 0; r < data.length; r++) {
      var row = data[r];
      var rMk = cm['Movement_Key'] !== undefined ? String(row[cm['Movement_Key']] || '').trim() : '';
      var rOp = cm['Operation_Number'] !== undefined ? String(row[cm['Operation_Number']] || '').trim() : '';
      var rDate = cm['Date'] !== undefined ? String(row[cm['Date']] || '').trim().replace(/-/g, '/') : '';
      
      var match = false;
      if (movementKey && rMk === movementKey) match = true;
      else if (!movementKey && opNum && rOp === opNum && rDate === dateStr) match = true;
      
      if (match) {
        entries.push({
          timestamp: cm['Timestamp'] !== undefined && row[cm['Timestamp']] instanceof Date ? row[cm['Timestamp']].toISOString() : String(row[cm['Timestamp']] || ''),
          direction: String(cm['Direction'] !== undefined ? row[cm['Direction']] : ''),
          type: String(cm['Type'] !== undefined ? row[cm['Type']] : ''),
          recipient: String(cm['Recipient'] !== undefined ? row[cm['Recipient']] : ''),
          content: String(cm['Content'] !== undefined ? row[cm['Content']] : ''),
          sender: String(cm['Sender'] !== undefined ? row[cm['Sender']] : ''),
          notes: String(cm['Notes'] !== undefined ? row[cm['Notes']] : '')
        });
      }
    }
    
    entries.sort(function(a, b) { return String(b.timestamp).localeCompare(String(a.timestamp)); });
    return { status: 'ok', entries: entries, count: entries.length };
  } catch (e) {
    Logger.log('❌ [commLog_getForTrip] ' + e.message);
    return { status: 'error', message: e.message, entries: [] };
  }
}
function testCommLogSetup() {
  var sheet = _ensureCommLogSheet_();
  if (!sheet) { Logger.log('❌ فشل'); return; }
  Logger.log('✅ الورقة جاهزة: Communication_Log');
  Logger.log('📊 الصفوف: ' + sheet.getLastRow());
  
  var testEntry = commLog_add({
    movementKey: 'TEST-MK-001',
    operationNumber: 'TEST-001',
    date: '2026-10-28',
    direction: 'out',
    type: 'request',
    recipient: 'شركة اختبار',
    content: '📤 هذه رسالة اختبار',
    sender: 'System Test',
    notes: 'اختبار أولي'
  });
  Logger.log('📝 نتيجة الإضافة: ' + JSON.stringify(testEntry));
  
  var readBack = commLog_getForTrip({ movementKey: 'TEST-MK-001' });
  Logger.log('📖 نتيجة القراءة: ' + JSON.stringify(readBack));
  
  // نظّف صف الاختبار
  if (readBack.count > 0) {
    var lastRow = sheet.getLastRow();
    sheet.deleteRow(lastRow);
    Logger.log('🧹 حُذف صف الاختبار');
  }
}