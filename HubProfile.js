/**
 * ═══════════════════════════════════════════════════════════════════
 * HubProfile.gs — إدارة صور وملفات المستخدمين (SkyTouch 2026)
 * ═══════════════════════════════════════════════════════════════════
 * المميزات:
 * - رفع صورة إلى Drive (مجلد User_Avatars)
 * - تخزين الرابط في Users.Avatar_URL
 * - عرض بروفايل كامل 4 لغات
 * - حماية: التحقق من الجلسة + حجم الملف
 */

var SK_AVATAR_CONFIG = {
  FOLDER_NAME: 'SkyTouch_User_Avatars',
  MAX_SIZE_KB: 500,
  MAX_DIMENSION: 512,
  ALLOWED_TYPES: ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'],
  PLATFORM_EMAIL: 'abojamilomra@gmail.com',  // ✅ حساب المنصة
  TRANSFER_OWNERSHIP: true                     // ✅ نقل الملكية
};

/* ═══════════════════════════════════════════════════════════════
   📁 الحصول على/إنشاء مجلد الصور في Drive
   ═══════════════════════════════════════════════════════════════ */
function sk_getAvatarFolder_() {
  try {
    var folders = DriveApp.getFoldersByName(SK_AVATAR_CONFIG.FOLDER_NAME);
    if (folders.hasNext()) return folders.next();
    return DriveApp.createFolder(SK_AVATAR_CONFIG.FOLDER_NAME);
  } catch(e) {
    Logger.log('❌ [avatar folder] ' + e.message);
    return null;
  }
}

/* ═══════════════════════════════════════════════════════════════
   🔍 الحصول على المستخدم من الجلسة أو البريد
   ═══════════════════════════════════════════════════════════════ */
function sk_getSessionUser_() {
  try {
    var email = Session.getActiveUser().getEmail();
    if (!email) return null;
    var user = (typeof _findUserByEmail_ === 'function') ? _findUserByEmail_(email) : null;
    if (!user) return null;
    var cm = user.colMap;
    return {
      email: email,
      name: cm['Name'] !== undefined ? String(user.data[cm['Name']] || '').trim() : '',
      name_en: cm['Name_EN'] !== undefined ? String(user.data[cm['Name_EN']] || '').trim() : '',
      role: cm['Role'] !== undefined ? String(user.data[cm['Role']] || '').trim().toLowerCase() : 'user',
      company: cm['Company_Name'] !== undefined ? String(user.data[cm['Company_Name']] || '').trim() : '',
      company_en: cm['Company_Name_EN'] !== undefined ? String(user.data[cm['Company_Name_EN']] || '').trim() : '',
      phone: cm['phone'] !== undefined ? String(user.data[cm['phone']] || '').trim() : '',
      avatar_url: cm['Avatar_URL'] !== undefined ? String(user.data[cm['Avatar_URL']] || '').trim() : '',
      agent_name: cm['Agent_Name'] !== undefined ? String(user.data[cm['Agent_Name']] || '').trim() : '',
      language: cm['Language_Preference'] !== undefined ? String(user.data[cm['Language_Preference']] || 'ar').trim() : 'ar',
      rowIndex: user.rowIndex
    };
  } catch(e) {
    Logger.log('❌ [session user] ' + e.message);
    return null;
  }
}

/* ═══════════════════════════════════════════════════════════════
   ⚙️ التأكد من وجود عمود Avatar_URL في Users
   ═══════════════════════════════════════════════════════════════ */
function sk_ensureAvatarColumn_() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Users');
    if (!sheet) return { status: 'error', message: 'Users sheet missing' };
    
    var lastCol = sheet.getLastColumn();
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    
    for (var i = 0; i < headers.length; i++) {
      if (String(headers[i]).trim() === 'Avatar_URL') {
        return { status: 'ok', existed: true, colIndex: i + 1 };
      }
    }
    
    // Add new column
    var newColIdx = lastCol + 1;
    sheet.getRange(1, newColIdx).setValue('Avatar_URL')
      .setFontWeight('bold')
      .setBackground('#0A6E8A')
      .setFontColor('#FFFFFF')
      .setHorizontalAlignment('center');
    sheet.setColumnWidth(newColIdx, 220);
    
    Logger.log('✅ [avatar col] Added Avatar_URL at column ' + newColIdx);
    return { status: 'ok', existed: false, colIndex: newColIdx };
  } catch(e) {
    Logger.log('❌ [ensure avatar col] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

/* ═══════════════════════════════════════════════════════════════
   📊 جلب البروفايل الحالي (يُستدعى من الواجهة)
   ═══════════════════════════════════════════════════════════════ */
function sk_getMyProfile() {
  try {
    var user = sk_getSessionUser_();
    if (!user) {
      return { status: 'error', code: 'NOT_FOUND', message: 'User not found' };
    }
    // Never send password-related data
    return {
      status: 'ok',
      profile: {
        email: user.email,
        name: user.name,
        name_en: user.name_en,
        role: user.role,
        company: user.company,
        company_en: user.company_en,
        phone: user.phone,
        avatar_url: user.avatar_url,
        agent_name: user.agent_name,
        language: user.language
      }
    };
  } catch(e) {
    return { status: 'error', message: e.message };
  }
}

/* ═══════════════════════════════════════════════════════════════
   📸 رفع صورة المستخدم
   ═══════════════════════════════════════════════════════════════ */
function sk_uploadAvatar(payload) {
  try {
    payload = payload || {};
    var user = sk_getSessionUser_();
    if (!user) {
      return { status: 'error', code: 'NOT_FOUND', message: 'User not found' };
    }
    
    var base64 = String(payload.imageBase64 || '');
    var mimeType = String(payload.mimeType || 'image/png');
    var originalName = String(payload.fileName || 'avatar.png');
    
    if (!base64) return { status: 'error', message: 'No image data' };
    
    // Clean base64
    if (base64.indexOf(',') > -1) base64 = base64.split(',')[1];
    
    // Size check (base64 is ~33% larger than binary)
    var sizeKb = Math.round((base64.length * 0.75) / 1024);
    if (sizeKb > SK_AVATAR_CONFIG.MAX_SIZE_KB) {
      return { status: 'error', message: 'Image too large (' + sizeKb + 'KB > ' + SK_AVATAR_CONFIG.MAX_SIZE_KB + 'KB)' };
    }
    
    // MIME check
    if (SK_AVATAR_CONFIG.ALLOWED_TYPES.indexOf(mimeType.toLowerCase()) === -1) {
      return { status: 'error', message: 'Invalid image type: ' + mimeType };
    }
    
    // Ensure column exists
    var colInfo = sk_ensureAvatarColumn_();
    if (colInfo.status !== 'ok') {
      return { status: 'error', message: 'Cannot ensure Avatar_URL column' };
    }
    
    // Get folder
    var folder = sk_getAvatarFolder_();
    if (!folder) return { status: 'error', message: 'Cannot access Drive folder' };
    
    // Delete previous avatar (cleanup)
    try {
      var existingFiles = folder.getFilesByName(user.email.replace(/[^a-z0-9]/gi, '_') + '_avatar*');
      while (existingFiles.hasNext()) {
        existingFiles.next().setTrashed(true);
      }
    } catch(e) {}
    
    // Save new file
    var ext = 'png';
    if (mimeType.indexOf('jpeg') > -1 || mimeType.indexOf('jpg') > -1) ext = 'jpg';
    else if (mimeType.indexOf('webp') > -1) ext = 'webp';
    
    var fileName = user.email.replace(/[^a-z0-9]/gi, '_') + '_avatar.' + ext;
    var blob = Utilities.newBlob(Utilities.base64Decode(base64), mimeType, fileName);
    var file = folder.createFile(blob);
    
    // ✅ محاولة نقل الملكية لحساب المنصة
    var ownershipTransferred = false;
    if (SK_AVATAR_CONFIG.TRANSFER_OWNERSHIP && SK_AVATAR_CONFIG.PLATFORM_EMAIL) {
      try {
        var currentOwner = '';
        try { currentOwner = Session.getActiveUser().getEmail() || ''; } catch(e) {}
        
        if (currentOwner && currentOwner.toLowerCase() !== SK_AVATAR_CONFIG.PLATFORM_EMAIL.toLowerCase()) {
          file.setOwner(SK_AVATAR_CONFIG.PLATFORM_EMAIL);
          ownershipTransferred = true;
          Logger.log('✅ [avatar] Ownership transferred to ' + SK_AVATAR_CONFIG.PLATFORM_EMAIL);
        } else {
          Logger.log('ℹ️ [avatar] Already owned by platform account');
          ownershipTransferred = true;
        }
      } catch(ownerErr) {
        Logger.log('⚠️ [avatar] setOwner failed: ' + ownerErr.message);
        Logger.log('   💡 SOLUTION: Redeploy Web App with "Execute as: Me"');
        Logger.log('   💡 Or the file will stay in current user\'s Drive but shared publicly');
      }
    }
    
    // ✅ مشاركة عامة (تعمل في كل الحالات)
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch(e) {}
    
    var fileId = file.getId();
    var publicUrl = 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w512';
    
    // Save to Users sheet
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Users');
    sheet.getRange(user.rowIndex, colInfo.colIndex).setValue(publicUrl);
    
    Logger.log('✅ [avatar] Uploaded for ' + user.email + ' | size: ' + sizeKb + 'KB');
    
    return {
      status: 'ok',
      avatar_url: publicUrl,
      fileId: fileId,
      sizeKb: sizeKb
    };
  } catch(e) {
    Logger.log('❌ [uploadAvatar] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

/* ═══════════════════════════════════════════════════════════════
   🗑️ حذف صورة المستخدم
   ═══════════════════════════════════════════════════════════════ */
function sk_deleteAvatar() {
  try {
    var user = sk_getSessionUser_();
    if (!user) return { status: 'error', message: 'User not found' };
    
    var colInfo = sk_ensureAvatarColumn_();
    if (colInfo.status !== 'ok') return { status: 'error', message: 'Column missing' };
    
    // Delete from Drive
    try {
      var folder = sk_getAvatarFolder_();
      if (folder) {
        var existingFiles = folder.getFilesByName(user.email.replace(/[^a-z0-9]/gi, '_') + '_avatar*');
        while (existingFiles.hasNext()) existingFiles.next().setTrashed(true);
      }
    } catch(e) {}
    
    // Clear column
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Users');
    sheet.getRange(user.rowIndex, colInfo.colIndex).setValue('');
    
    Logger.log('✅ [avatar] Deleted for ' + user.email);
    return { status: 'ok' };
  } catch(e) {
    return { status: 'error', message: e.message };
  }
}

/* ═══════════════════════════════════════════════════════════════
   🧪 إعداد أولي — شغّل مرة واحدة من المحرر
   ═══════════════════════════════════════════════════════════════ */
function sk_setupAvatarSystem() {
  var result = sk_ensureAvatarColumn_();
  var folder = sk_getAvatarFolder_();
  var msg = '✅ Avatar System Setup\n\n' +
    '• Avatar_URL column: ' + (result.existed ? 'موجود مسبقاً' : 'تم إنشاؤه') + '\n' +
    '• Drive folder: ' + (folder ? folder.getName() : '❌ فشل') + '\n' +
    '• Folder URL: ' + (folder ? folder.getUrl() : '—');
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch(e) {}
  return result;
}

/* ═══════════════════════════════════════════════════════════════════
   🔔 NOTIFICATIONS SYSTEM — Stage 3B
   يقرأ من Notif_Queue مباشرة (بدون الاعتماد على session)
   ═══════════════════════════════════════════════════════════════════ */

/**
 * 📬 جلب إشعارات المستخدم
 * @param {Object} payload - { email: string, unreadOnly?: boolean, limit?: number }
 */
function sk_getNotifications(payload) {
  try {
    payload = payload || {};
    var email = String(payload.email || '').toLowerCase().trim();
    if (!email) return { status: 'error', code: 'NO_EMAIL', message: 'Email required' };
    
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Notif_Queue');
    if (!sheet) return { status: 'ok', notifications: [], unread: 0, total: 0 };
    
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { status: 'ok', notifications: [], unread: 0, total: 0 };
    
    var data = sheet.getRange(2, 1, lastRow - 1, Math.max(sheet.getLastColumn(), 13)).getValues();
    var headers = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 13)).getValues()[0];
    var cm = {};
    headers.forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });
    
    var result = [];
    var unread = 0;
    var total = 0;
    var limit = Math.min(parseInt(payload.limit, 10) || 50, 100);
    var unreadOnly = !!payload.unreadOnly;
    
    for (var i = data.length - 1; i >= 0; i--) {
      var row = data[i];
      var rec = String(row[cm['Recipient_Email']] || '').toLowerCase().trim();
      if (rec !== email && rec !== 'all') continue;
      
      total++;
      
      var readAt = row[cm['Read_At']];
      var isRead = !!(readAt instanceof Date && readAt.getTime() > 0);
      if (!isRead) unread++;
      
      if (unreadOnly && isRead) continue;
      if (result.length >= limit) continue;
      
      var titleP = _sk_parseI18n_(row[cm['Title']]);
      var bodyP = _sk_parseI18n_(row[cm['Body']]);
      
      result.push({
        notifId: String(row[cm['Notif_ID']] || ''),
        timestamp: row[cm['Timestamp']] instanceof Date ? row[cm['Timestamp']].toISOString() : '',
        priority: String(row[cm['Priority']] || 'normal').toLowerCase(),
        title: typeof titleP === 'string' ? titleP : (titleP.ar || titleP.en || ''),
        body: typeof bodyP === 'string' ? bodyP : (bodyP.ar || bodyP.en || ''),
        titleObj: (titleP && typeof titleP === 'object') ? titleP : null,
        bodyObj: (bodyP && typeof bodyP === 'object') ? bodyP : null,
        link: String(row[cm['Link']] || ''),
        requestId: String(row[cm['Request_ID']] || ''),
        isRead: isRead,
        recipientEmail: rec,
        type: String(row[cm['Type']] || 'regular')
      });
    }
    
    return {
      status: 'ok',
      notifications: result,
      unread: unread,
      total: total
    };
  } catch(e) {
    Logger.log('❌ [sk_getNotifications] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

/**
 * ✓ تحديد إشعار واحد كمقروء
 */
function sk_markNotificationRead(payload) {
  try {
    payload = payload || {};
    var notifId = String(payload.notifId || '').trim();
    if (!notifId) return { status: 'error', message: 'notifId required' };
    
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Notif_Queue');
    if (!sheet) return { status: 'error', message: 'Notif_Queue not found' };
    
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { status: 'error', message: 'Empty' };
    
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    var cm = {};
    headers.forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });
    
    if (cm['Read_At'] === undefined || cm['Notif_ID'] === undefined) {
      return { status: 'error', message: 'Missing columns' };
    }
    
    var notifIds = sheet.getRange(2, cm['Notif_ID'] + 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < notifIds.length; i++) {
      if (String(notifIds[i][0]).trim() === notifId) {
        sheet.getRange(i + 2, cm['Read_At'] + 1).setValue(new Date());
        return { status: 'ok' };
      }
    }
    return { status: 'error', message: 'Not found' };
  } catch(e) {
    Logger.log('❌ [sk_markNotificationRead] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

/**
 * ✓✓ تحديد كل إشعارات المستخدم كمقروءة
 */
function sk_markAllNotificationsRead(payload) {
  try {
    payload = payload || {};
    var email = String(payload.email || '').toLowerCase().trim();
    if (!email) return { status: 'error', message: 'email required' };
    
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Notif_Queue');
    if (!sheet) return { status: 'error', message: 'Notif_Queue not found' };
    
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { status: 'ok', count: 0 };
    
    var lastCol = sheet.getLastColumn();
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var cm = {};
    headers.forEach(function(h, i) { if (h) cm[String(h).trim()] = i; });
    
    if (cm['Read_At'] === undefined || cm['Recipient_Email'] === undefined) {
      return { status: 'error', message: 'Missing columns' };
    }
    
    var data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
    var now = new Date();
    var count = 0;
    
    for (var i = 0; i < data.length; i++) {
      var rec = String(data[i][cm['Recipient_Email']] || '').toLowerCase().trim();
      if (rec !== email && rec !== 'all') continue;
      
      var readAt = data[i][cm['Read_At']];
      var isRead = !!(readAt instanceof Date && readAt.getTime() > 0);
      if (isRead) continue;
      
      sheet.getRange(i + 2, cm['Read_At'] + 1).setValue(now);
      count++;
    }
    
    return { status: 'ok', count: count };
  } catch(e) {
    Logger.log('❌ [sk_markAllNotificationsRead] ' + e.message);
    return { status: 'error', message: e.message };
  }
}

/**
 * 🔧 Helper: Parse i18n JSON safely
 */
function _sk_parseI18n_(v) {
  if (!v) return '';
  var s = String(v);
  if (s.charAt(0) === '{') {
    try { return JSON.parse(s); } catch(e) { return s; }
  }
  return s;
}

function checkAvatarOwnership() {
  var folders = DriveApp.getFoldersByName('SkyTouch_User_Avatars');
  if (!folders.hasNext()) {
    Logger.log('❌ المجلد غير موجود');
    return;
  }
  var folder = folders.next();
  Logger.log('📁 المجلد: ' + folder.getName());
  Logger.log('   مالك المجلد: ' + folder.getOwner().getEmail());
  Logger.log('');
  
  var files = folder.getFiles();
  var count = 0;
  while (files.hasNext()) {
    var f = files.next();
    count++;
    Logger.log('📸 ' + f.getName());
    Logger.log('   مالك الملف: ' + f.getOwner().getEmail());
    Logger.log('   حجم: ' + Math.round(f.getSize() / 1024) + 'KB');
  }
  Logger.log('');
  Logger.log('📊 إجمالي الملفات: ' + count);
  
  try { SpreadsheetApp.getUi().alert('✅ ' + count + ' صورة\n👤 مالك المجلد: ' + folder.getOwner().getEmail()); } catch(e) {}
}
function testAddNotification() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Notif_Queue');
  if (!sheet) { Logger.log('❌ Notif_Queue not found'); return; }
  
  var yourEmail = 'YOUR_EMAIL_HERE'; // ← ضع إيميلك الفعلي
  var notifId = 'NTF-TEST-' + new Date().getTime();
  
  sheet.appendRow([
    notifId,
    new Date(),
    yourEmail,
    'in_app',
    'high',
    JSON.stringify({
      ar: '🎉 اختبار الإشعارات',
      en: '🎉 Notifications Test',
      bn: '🎉 বিজ্ঞপ্তি পরীক্ষা',
      ur: '🎉 اطلاعات ٹیسٹ'
    }),
    JSON.stringify({
      ar: 'إذا رأيت هذا، فالإشعارات تعمل بنجاح!',
      en: 'If you see this, notifications are working!',
      bn: 'যদি আপনি এটি দেখেন, বিজ্ঞপ্তি কাজ করছে!',
      ur: 'اگر آپ یہ دیکھیں، اطلاعات کام کر رہی ہیں!'
    }),
    '#',
    'REQ-TEST-001',
    'queued',
    '',
    '',
    'regular',
    ''
  ]);
  
  Logger.log('✅ Test notification added');
  try { SpreadsheetApp.getUi().alert('✅ أُضيف إشعار تجريبي لـ ' + yourEmail); } catch(e) {}
}