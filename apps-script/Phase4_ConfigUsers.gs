/**
 * Phase 4 — Cycle Count Config & User Lifecycle Management (Google Apps Script)
 *
 * IMPORTANT: Deploy this ONLY to an isolated QA Apps Script project first.
 * Do NOT overwrite production sheets or Script Properties without verification.
 *
 * Script Properties (optional if container-bound):
 * - CONFIG_SPREADSHEET_ID: Spreadsheet ID containing the `Config` tab.
 * - CONFIG_TAB_NAME: Optional tab name override (defaults to "Config").
 *
 * Config tab headers (columns A:D):
 *   Employee ID | PIN_SHA256 | Active | Role
 *
 * Stored hash formats supported:
 *   1) Preferred (new/updated users):  s256$<saltHex>$<sha256Hex(saltHex + ":" + pin)>
 *   2) Legacy (read-compatible):       <64-char sha256Hex(pin)>
 *
 * Plaintext PINs are NEVER written to the sheet or returned in responses.
 */

var CONFIG_DEFAULT_TAB_ = 'Config';
var PIN_DIGITS_REGEX_ = /^\d{4,6}$/;
var EXPECTED_HEADERS_ = ['Employee ID', 'PIN_SHA256', 'Active', 'Role'];

function doGet(e) {
  var action = (e && e.parameter && String(e.parameter.action || '')).toLowerCase();
  if (action === 'ping') {
    return jsonResponse_({ ok: true, service: 'phase4-config-users', ts: new Date().toISOString() });
  }
  if (action === 'manifest') {
    return jsonResponse_({
      ok: true,
      actions: [
        'login',
        'bootstrapAdmin',
        'listUsers',
        'createUser',
        'updatePin',
        'setRole',
        'setActive',
        'deleteUser',
      ],
      headers: EXPECTED_HEADERS_,
      pinRule: '4-6 digits only',
      hashFormat: 's256$<salt>$<sha256>',
    });
  }
  return jsonResponse_({ ok: false, error: 'Unsupported GET action' });
}

function doPost(e) {
  var body;
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    body = JSON.parse(raw);
  } catch (err) {
    return jsonResponse_({ ok: false, error: 'Invalid JSON payload' });
  }

  var action = String(body.action || '').trim();
  if (action === 'login') {
    return handleLogin_(body);
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonResponse_({ ok: false, error: 'Server busy. Please retry.' });
  }

  try {
    if (action === 'bootstrapAdmin') {
      return handleBootstrapAdmin_(body);
    }

    // All user lifecycle actions require verified ADMIN credentials on the server.
    var adminAuth = verifyAdminCredentials_(body.adminEmployeeId, body.adminPin);
    if (!adminAuth.ok) {
      return jsonResponse_({ ok: false, error: adminAuth.error });
    }

    switch (action) {
      case 'listUsers':
        return handleListUsers_();
      case 'createUser':
        return handleCreateUser_(body);
      case 'updatePin':
        return handleUpdatePin_(body);
      case 'setRole':
        return handleSetRole_(body, adminAuth.employeeId);
      case 'setActive':
        return handleSetActive_(body, adminAuth.employeeId);
      case 'deleteUser':
        return handleDeleteUser_(body, adminAuth.employeeId);
      default:
        return jsonResponse_({ ok: false, error: 'Unknown action: ' + action });
    }
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getConfigSheet_() {
  var props = PropertiesService.getScriptProperties();
  var ssId = props.getProperty('CONFIG_SPREADSHEET_ID');
  var tabName = props.getProperty('CONFIG_TAB_NAME') || CONFIG_DEFAULT_TAB_;
  var ss = ssId ? SpreadsheetApp.openById(ssId) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('CONFIG_SPREADSHEET_ID is not configured.');
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) throw new Error('Tab not found: ' + tabName);
  return sheet;
}

function normalizeId_(val) {
  return String(val || '').replace(/\s+/g, ' ').trim().toUpperCase();
}

function normalizeRole_(val) {
  return String(val || '').trim().toUpperCase() === 'ADMIN' ? 'ADMIN' : 'USER';
}

function parseBool_(val) {
  var s = String(val || '').trim().toLowerCase();
  if (!s) return true;
  return s === 'true' || s === '1' || s === 'yes' || s === 'active' || s === 'نعم';
}

function sha256Hex_(input) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    input,
    Utilities.Charset.UTF_8
  );
  var out = [];
  for (var i = 0; i < bytes.length; i++) {
    var v = (bytes[i] + 256) % 256;
    var h = v.toString(16);
    out.push(h.length === 1 ? '0' + h : h);
  }
  return out.join('').toLowerCase();
}

function hashPinSalted_(pin) {
  var salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16).toLowerCase();
  var digest = sha256Hex_(salt + ':' + pin);
  return 's256$' + salt + '$' + digest;
}

function constantTimeEqual_(a, b) {
  var sa = String(a || '').trim().toLowerCase();
  var sb = String(b || '').trim().toLowerCase();
  var maxLen = Math.max(sa.length, sb.length);
  var diff = sa.length ^ sb.length;
  for (var i = 0; i < maxLen; i++) {
    var ca = i < sa.length ? sa.charCodeAt(i) : 0;
    var cb = i < sb.length ? sb.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function verifyPin_(pin, storedHash) {
  var s = String(storedHash || '').trim();
  if (s.indexOf('s256$') === 0) {
    var parts = s.split('$');
    if (parts.length !== 3 || !parts[1] || !parts[2]) return false;
    return constantTimeEqual_(sha256Hex_(parts[1] + ':' + pin), parts[2]);
  }
  return constantTimeEqual_(sha256Hex_(pin), s);
}

function ensureHeader_(sheet) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(EXPECTED_HEADERS_);
    return;
  }
  var headerVals = sheet.getRange(1, 1, 1, 4).getValues()[0];
  if (String(headerVals[3] || '').trim() === '') {
    sheet.getRange(1, 4).setValue('Role');
  }
}

function readAllUsers_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  var users = [];
  for (var i = 0; i < values.length; i++) {
    var empId = normalizeId_(values[i][0]);
    var hash = String(values[i][1] || '').trim();
    if (!empId || !hash) continue;
    users.push({
      rowNumber: i + 2,
      employeeId: empId,
      pinSha256: hash,
      active: parseBool_(values[i][2]),
      role: normalizeRole_(values[i][3]),
    });
  }
  return users;
}

function sanitizePublicUser_(u) {
  return {
    employeeId: u.employeeId,
    active: u.active,
    role: u.role,
  };
}

function countActiveAdmins_(users) {
  var n = 0;
  for (var i = 0; i < users.length; i++) {
    if (users[i].active && users[i].role === 'ADMIN') n++;
  }
  return n;
}

function handleLogin_(body) {
  var empId = normalizeId_(body.employeeId);
  var pin = String(body.pin || '').trim();
  if (!empId || !PIN_DIGITS_REGEX_.test(pin)) {
    return jsonResponse_({ ok: false, error: 'Invalid credentials format.' });
  }
  var sheet = getConfigSheet_();
  var users = readAllUsers_(sheet);
  if (users.length === 0) {
    return jsonResponse_({ ok: false, error: 'No users configured.', needsBootstrap: true });
  }
  var target = null;
  for (var i = 0; i < users.length; i++) {
    if (users[i].employeeId === empId) {
      target = users[i];
      break;
    }
  }
  if (!target || !verifyPin_(pin, target.pinSha256)) {
    return jsonResponse_({ ok: false, error: 'Invalid Employee ID or PIN.' });
  }
  if (!target.active) {
    return jsonResponse_({ ok: false, error: 'Account is disabled.' });
  }
  return jsonResponse_({ ok: true, user: sanitizePublicUser_(target) });
}

function verifyAdminCredentials_(adminEmployeeId, adminPin) {
  var empId = normalizeId_(adminEmployeeId);
  var pin = String(adminPin || '').trim();
  if (!empId || !PIN_DIGITS_REGEX_.test(pin)) {
    return { ok: false, error: 'Admin credentials required.' };
  }
  var sheet = getConfigSheet_();
  var users = readAllUsers_(sheet);
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (u.employeeId === empId && u.active && u.role === 'ADMIN' && verifyPin_(pin, u.pinSha256)) {
      return { ok: true, employeeId: empId };
    }
  }
  return { ok: false, error: 'Invalid or unauthorized Admin credentials.' };
}

function handleBootstrapAdmin_(body) {
  var sheet = getConfigSheet_();
  ensureHeader_(sheet);
  var users = readAllUsers_(sheet);
  if (users.length > 0) {
    return jsonResponse_({ ok: false, error: 'Bootstrap locked: Config already has users.' });
  }
  var empId = normalizeId_(body.employeeId);
  var pin = String(body.pin || '').trim();
  if (!empId) return jsonResponse_({ ok: false, error: 'Employee ID is required.' });
  if (!PIN_DIGITS_REGEX_.test(pin)) {
    return jsonResponse_({ ok: false, error: 'PIN must be 4 to 6 digits only.' });
  }
  var hash = hashPinSalted_(pin);
  sheet.appendRow([empId, hash, 'TRUE', 'ADMIN']);
  return jsonResponse_({
    ok: true,
    user: { employeeId: empId, active: true, role: 'ADMIN' },
  });
}

function handleListUsers_() {
  var sheet = getConfigSheet_();
  var users = readAllUsers_(sheet).map(sanitizePublicUser_);
  return jsonResponse_({ ok: true, users: users });
}

function handleCreateUser_(body) {
  var empId = normalizeId_(body.employeeId);
  var pin = String(body.pin || '').trim();
  var role = normalizeRole_(body.role);
  if (!empId) return jsonResponse_({ ok: false, error: 'Employee ID is required.' });
  if (!PIN_DIGITS_REGEX_.test(pin)) {
    return jsonResponse_({ ok: false, error: 'PIN must be 4 to 6 digits only.' });
  }
  var sheet = getConfigSheet_();
  ensureHeader_(sheet);
  var users = readAllUsers_(sheet);
  for (var i = 0; i < users.length; i++) {
    if (users[i].employeeId === empId) {
      return jsonResponse_({ ok: false, error: 'Employee ID already exists.' });
    }
  }
  sheet.appendRow([empId, hashPinSalted_(pin), 'TRUE', role]);
  return jsonResponse_({
    ok: true,
    users: readAllUsers_(sheet).map(sanitizePublicUser_),
  });
}

function handleUpdatePin_(body) {
  var empId = normalizeId_(body.employeeId);
  var pin = String(body.pin || '').trim();
  if (!empId || !PIN_DIGITS_REGEX_.test(pin)) {
    return jsonResponse_({ ok: false, error: 'Valid Employee ID and 4-6 digit PIN required.' });
  }
  var sheet = getConfigSheet_();
  var users = readAllUsers_(sheet);
  for (var i = 0; i < users.length; i++) {
    if (users[i].employeeId === empId) {
      sheet.getRange(users[i].rowNumber, 2).setValue(hashPinSalted_(pin));
      return jsonResponse_({ ok: true, users: readAllUsers_(sheet).map(sanitizePublicUser_) });
    }
  }
  return jsonResponse_({ ok: false, error: 'User not found.' });
}

function handleSetRole_(body, actorEmpId) {
  var empId = normalizeId_(body.employeeId);
  var role = normalizeRole_(body.role);
  var sheet = getConfigSheet_();
  ensureHeader_(sheet);
  var users = readAllUsers_(sheet);
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (u.employeeId === empId) {
      if (u.role === 'ADMIN' && role !== 'ADMIN') {
        if (u.employeeId === actorEmpId) {
          return jsonResponse_({ ok: false, error: 'Cannot demote your own Admin account.' });
        }
        if (u.active && countActiveAdmins_(users) <= 1) {
          return jsonResponse_({ ok: false, error: 'At least one active Admin must remain.' });
        }
      }
      sheet.getRange(u.rowNumber, 4).setValue(role);
      return jsonResponse_({ ok: true, users: readAllUsers_(sheet).map(sanitizePublicUser_) });
    }
  }
  return jsonResponse_({ ok: false, error: 'User not found.' });
}

function handleSetActive_(body, actorEmpId) {
  var empId = normalizeId_(body.employeeId);
  var nextActive = Boolean(body.active);
  var sheet = getConfigSheet_();
  var users = readAllUsers_(sheet);
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (u.employeeId === empId) {
      if (!nextActive && u.employeeId === actorEmpId) {
        return jsonResponse_({ ok: false, error: 'Cannot disable your own active account.' });
      }
      if (!nextActive && u.role === 'ADMIN' && u.active && countActiveAdmins_(users) <= 1) {
        return jsonResponse_({ ok: false, error: 'At least one active Admin must remain.' });
      }
      sheet.getRange(u.rowNumber, 3).setValue(nextActive ? 'TRUE' : 'FALSE');
      return jsonResponse_({ ok: true, users: readAllUsers_(sheet).map(sanitizePublicUser_) });
    }
  }
  return jsonResponse_({ ok: false, error: 'User not found.' });
}

function handleDeleteUser_(body, actorEmpId) {
  var empId = normalizeId_(body.employeeId);
  if (empId === actorEmpId) {
    return jsonResponse_({ ok: false, error: 'Cannot delete your own active account.' });
  }
  var sheet = getConfigSheet_();
  var users = readAllUsers_(sheet);
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (u.employeeId === empId) {
      if (u.role === 'ADMIN' && u.active && countActiveAdmins_(users) <= 1) {
        return jsonResponse_({ ok: false, error: 'At least one active Admin must remain.' });
      }
      sheet.deleteRow(u.rowNumber);
      return jsonResponse_({ ok: true, users: readAllUsers_(sheet).map(sanitizePublicUser_) });
    }
  }
  return jsonResponse_({ ok: false, error: 'User not found.' });
}
