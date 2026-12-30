/**
 * Phase 4 — Cycle Count Config, User Lifecycle & PIN-Authenticated Sync (Google Apps Script)
 *
 * Enables warehouse PDAs WITHOUT a Google account to log in, fetch snapshot metadata,
 * and sync counts using ONLY Employee ID + PIN (4-6 digits).
 *
 * IMPORTANT: Deploy this ONLY to an isolated QA Apps Script project first.
 * Do NOT overwrite production sheets or Script Properties without verification.
 *
 * Script Properties (optional if container-bound):
 * - CONFIG_SPREADSHEET_ID (or CC_CONTROL_FILE_ID): Control Spreadsheet ID containing `Config`, `FileIndex`, `Raw_Audit_Log`.
 * - CONFIG_TAB_NAME: Optional tab name override (defaults to "Config").
 *
 * Config tab headers (columns A:D):
 *   Employee ID | PIN_SHA256 | Active | Role
 *
 * Stored hash formats supported:
 *   1) Preferred (new/updated users):  s256$<saltHex>$<sha256Hex(saltHex + ":" + pin)>
 *   2) Legacy (read-compatible):       <64-char sha256Hex(pin)>
 *
 * Security guarantees:
 * - Plaintext PINs are NEVER written to any sheet or returned in any response.
 * - Password hashes are NEVER returned in any response.
 * - Every read/sync action verifies active Employee ID + PIN server-side.
 * - User management actions strictly require active ADMIN Employee ID + PIN server-side.
 * - UserCode recorded in Raw_Audit_Log is enforced server-side from the authenticated user.
 */

var CONFIG_DEFAULT_TAB_ = 'Config';
var RAW_AUDIT_TAB_ = 'Raw_Audit_Log';
var CYCLE_COUNT_TAB_ = 'Cycle_Count';
var FILE_INDEX_TAB_ = 'FileIndex';
var DATA_MANIFEST_TAB_ = 'Data_Manifest';
var PIN_DIGITS_REGEX_ = /^\d{4,6}$/;
var ROUND_REGEX_ = /^R(?:[0-9]|1[0-9]|20)$/;
var MAX_BATCH_SIZE_ = 40;
var MAX_BATCH_BYTES_ = 100000;

var EXPECTED_HEADERS_ = ['Employee ID', 'PIN_SHA256', 'Active', 'Role'];

var RAW_AUDIT_HEADERS_ = [
  'ClientRecordId',
  'RouteKey',
  'Round',
  'Mode',
  'UserCode',
  'DeviceId',
  'Location',
  'ScannedBarcode',
  'Item number',
  'Batch number',
  'License plate',
  'CountedQty',
  'Notes',
  'ClientTimestamp',
  'ServerTimestamp',
  'Status',
  'Reason',
  'IsNewItem',
  'Product name',
  'Warehouse',
  'Inventory status',
];

var CYCLE_COUNT_BASE_HEADERS_ = [
  'Item number',
  'Product name',
  'Warehouse',
  'Batch number',
  'Location',
  'Inventory status',
  'License plate',
  'On-hand',
];

var CYCLE_COUNT_TAIL_HEADERS_ = [
  'CountStatus',
  'Final_Counted',
  'Quantity',
  'VarianceType',
  'Last_Round',
  'Last_User',
  'Last_Date_Time',
];

function buildCycleCountHeaders_() {
  var headers = CYCLE_COUNT_BASE_HEADERS_.slice();
  for (var r = 0; r <= 20; r++) {
    headers.push('Counted_R' + r);
  }
  return headers.concat(CYCLE_COUNT_TAIL_HEADERS_);
}

function doGet(e) {
  var action = String((e && e.parameter && e.parameter.action) || '').toLowerCase();
  if (action === 'ping') {
    return jsonResponse_({
      ok: true,
      service: 'phase4-config-users-sync',
      ts: new Date().toISOString(),
    });
  }
  if (action === 'manifest') {
    return jsonResponse_({
      ok: true,
      actions: [
        'login',
        'getSnapshot',
        'getAuditFeed',
        'getDataManifest',
        'getDataChunk',
        'syncBatch',
        'bootstrapAdmin',
        'listUsers',
        'createUser',
        'updatePin',
        'setRole',
        'setActive',
        'deleteUser',
        'clearDistributedData',
      ],
      headers: EXPECTED_HEADERS_,
      pinRule: '4-6 digits only',
      hashFormat: 's256$<salt>$<sha256>',
    });
  }
  return jsonResponse_({ ok: false, error: 'Unsupported GET action' });
}

function doPost(e) {
  var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
  var body;
  try {
    body = JSON.parse(raw);
  } catch (err) {
    return jsonResponse_({ ok: false, error: 'Invalid JSON payload' });
  }

  var action = String(body.action || '').trim();
  try {
    if (action === 'login') {
      return handleLogin_(body);
    }
    if (action === 'getSnapshot') {
      return handleGetSnapshot_(body);
    }
    if (action === 'getAuditFeed') {
      return handleGetAuditFeed_(body);
    }
    if (action === 'getDataManifest') {
      return handleGetDataManifest_(body);
    }
    if (action === 'getDataChunk') {
      return handleGetDataChunk_(body);
    }
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? String(err.message) : 'Server error.',
    });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return jsonResponse_({ ok: false, error: 'Server busy. Please retry.' });
  }

  try {
    if (action === 'bootstrapAdmin') {
      return handleBootstrapAdmin_(body);
    }

    if (action === 'syncBatch') {
      var userAuth = verifyActiveUserCredentials_(body.employeeId, body.pin);
      if (!userAuth.ok) {
        return jsonResponse_({ ok: false, error: userAuth.error });
      }
      return handleSyncBatch_(body, userAuth.user);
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
      case 'clearDistributedData':
        return handleClearDistributedData_(body);
      default:
        return jsonResponse_({ ok: false, error: 'Unknown action: ' + action });
    }
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? String(err.message) : 'Server error.',
    });
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getControlSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var ssId =
    props.getProperty('CONFIG_SPREADSHEET_ID') ||
    props.getProperty('CC_CONTROL_FILE_ID') ||
    '';
  var ss = ssId ? SpreadsheetApp.openById(ssId) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('CONFIG_SPREADSHEET_ID (or CC_CONTROL_FILE_ID) is not configured.');
  }
  return ss;
}

function getConfigSheet_() {
  var props = PropertiesService.getScriptProperties();
  var tabName = props.getProperty('CONFIG_TAB_NAME') || CONFIG_DEFAULT_TAB_;
  var ss = getControlSpreadsheet_();
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) throw new Error('Tab not found: ' + tabName);
  return sheet;
}

function normalizeId_(val) {
  return String(val === null || val === undefined ? '' : val)
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function normalizeKeyPart_(val) {
  return String(val === null || val === undefined ? '' : val)
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function normalizeRole_(val) {
  return String(val || '').trim().toUpperCase() === 'ADMIN' ? 'ADMIN' : 'USER';
}

function parseBool_(val) {
  var s = String(val === null || val === undefined ? '' : val).trim().toLowerCase();
  if (!s) return true;
  return s === 'true' || s === '1' || s === 'yes' || s === 'active' || s === 'نعم';
}

function roundTo6_(num) {
  return Math.round(num * 1000000) / 1000000;
}

function parseNullableNumber_(val) {
  if (val === null || val === undefined || val === '') return null;
  var n = typeof val === 'number' ? val : Number(String(val).replace(/,/g, '').trim());
  return isFinite(n) ? n : null;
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

function verifyActiveUserCredentials_(employeeId, pin) {
  var empId = normalizeId_(employeeId);
  var pinStr = String(pin || '').trim();
  if (!empId || !PIN_DIGITS_REGEX_.test(pinStr)) {
    return { ok: false, error: 'Invalid credentials format.' };
  }
  var sheet = getConfigSheet_();
  var users = readAllUsers_(sheet);
  if (users.length === 0) {
    return { ok: false, error: 'No users configured.', needsBootstrap: true };
  }
  var target = null;
  for (var i = 0; i < users.length; i++) {
    if (users[i].employeeId === empId) {
      target = users[i];
      break;
    }
  }
  if (!target || !verifyPin_(pinStr, target.pinSha256)) {
    return { ok: false, error: 'Invalid Employee ID or PIN.' };
  }
  if (!target.active) {
    return { ok: false, error: 'Account is disabled.' };
  }
  return { ok: true, user: sanitizePublicUser_(target) };
}

function handleLogin_(body) {
  var auth = verifyActiveUserCredentials_(body.employeeId, body.pin);
  if (!auth.ok) {
    return jsonResponse_({
      ok: false,
      error: auth.error,
      needsBootstrap: Boolean(auth.needsBootstrap),
    });
  }
  var ss = getControlSpreadsheet_();
  return jsonResponse_({
    ok: true,
    user: auth.user,
    controlSpreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
  });
}

function verifyAdminCredentials_(adminEmployeeId, adminPin) {
  var auth = verifyActiveUserCredentials_(adminEmployeeId, adminPin);
  if (!auth.ok) return { ok: false, error: auth.error || 'Admin credentials required.' };
  if (auth.user.role !== 'ADMIN') {
    return { ok: false, error: 'Invalid or unauthorized Admin credentials.' };
  }
  return { ok: true, employeeId: auth.user.employeeId };
}

function readFileIndexMap_(controlSs) {
  var sheet = controlSs.getSheetByName(FILE_INDEX_TAB_);
  var map = {};
  if (!sheet) return map;
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return map;
  var rows = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  for (var i = 0; i < rows.length; i++) {
    var fk = String(rows[i][0] || '').trim();
    var id = String(rows[i][3] || '').trim();
    if (fk && id) map[fk] = id;
  }
  return map;
}

function fileKeyForRoute_(routeKey) {
  var rk = String(routeKey || '').trim();
  if (!rk || rk === 'Unmapped_Dock') return 'Unmapped_Dock';
  if (rk.indexOf('Zone 01|') === 0) return 'Zone01_' + rk.split('|')[1];
  if (rk.indexOf('Zone 02|') === 0) return 'Zone02_' + rk.split('|')[1];
  if (rk.indexOf('Tower|') === 0) return 'Tower_' + rk.split('|')[1];
  return rk
    .replace(/\|/g, '_')
    .replace(/\s+/g, '')
    .replace(/[^A-Za-z0-9_-]/g, '');
}

function ensureRawAuditSheet_(ss) {
  var sheet = ss.getSheetByName(RAW_AUDIT_TAB_);
  if (!sheet) {
    sheet = ss.insertSheet(RAW_AUDIT_TAB_);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(RAW_AUDIT_HEADERS_);
  }
  return sheet;
}

function readSeenClientRecordIds_(rawSheet) {
  var seen = {};
  var lastRow = rawSheet.getLastRow();
  if (lastRow <= 1) return seen;
  var colA = rawSheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < colA.length; i++) {
    var id = String(colA[i][0] || '').trim();
    if (id) seen[id] = true;
  }
  return seen;
}

function appendRowsBulk_(sheet, rows) {
  if (!rows || rows.length === 0) return;
  var startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, rows.length, rows[0].length).setValues(rows);
}

function handleGetSnapshot_(body) {
  var auth = verifyActiveUserCredentials_(body.employeeId, body.pin);
  if (!auth.ok) {
    return jsonResponse_({
      ok: false,
      error: auth.error,
      needsBootstrap: Boolean(auth.needsBootstrap),
    });
  }
  var props = PropertiesService.getScriptProperties();
  var controlSs = getControlSpreadsheet_();
  var configSheet = getConfigSheet_();
  var users = readAllUsers_(configSheet).map(sanitizePublicUser_);
  var fileIndexMap = readFileIndexMap_(controlSs);
  var indexedCount = Object.keys(fileIndexMap).length;

  return jsonResponse_({
    ok: true,
    controlSpreadsheetId: controlSs.getId(),
    mapping: {
      spreadsheetId: controlSs.getId(),
      spreadsheetName: controlSs.getName(),
      configTab: props.getProperty('CONFIG_TAB_NAME') || CONFIG_DEFAULT_TAB_,
      rawAuditTab: RAW_AUDIT_TAB_,
      cycleCountTab: CYCLE_COUNT_TAB_,
      dataVersion: props.getProperty('CC_SEED_DONE_VERSION') || 'qa-v1',
    },
    users: users,
    indexedFileCount: indexedCount,
  });
}

function toIsoStringSafe_(val) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val.toISOString();
  }
  return String(val === null || val === undefined ? '' : val).trim();
}

function handleGetAuditFeed_(body) {
  var auth = verifyActiveUserCredentials_(body.employeeId, body.pin);
  if (!auth.ok) {
    return jsonResponse_({
      ok: false,
      error: auth.error,
      needsBootstrap: Boolean(auth.needsBootstrap),
    });
  }

  var props = PropertiesService.getScriptProperties();
  var serverEpoch = props.getProperty('CC_AUDIT_EPOCH') || 'v1';
  var clientEpoch = String(body.auditEpoch || '').trim();
  var sinceRow = Math.max(1, Math.floor(Number(body.sinceRow) || 1));
  var limit = Math.min(500, Math.max(1, Math.floor(Number(body.limit) || 400)));

  var controlSs = getControlSpreadsheet_();
  var rawSheet = controlSs.getSheetByName(RAW_AUDIT_TAB_);
  var lastRow = rawSheet ? rawSheet.getLastRow() : 1;
  if (lastRow < 1) lastRow = 1;

  var epochChanged = Boolean(clientEpoch && clientEpoch !== serverEpoch);
  var shrunk = sinceRow > lastRow;
  var reset = epochChanged || shrunk;
  var effectiveSince = reset ? 1 : sinceRow;

  if (!rawSheet || lastRow <= 1 || effectiveSince >= lastRow) {
    return jsonResponse_({
      ok: true,
      auditEpoch: serverEpoch,
      totalRows: lastRow,
      nextRow: lastRow,
      hasMore: false,
      reset: reset,
      records: [],
      serverTime: new Date().toISOString(),
    });
  }

  var startRow = Math.max(2, effectiveSince + 1);
  var endRow = Math.min(lastRow, startRow + limit - 1);
  var numRows = endRow - startRow + 1;
  var numCols = RAW_AUDIT_HEADERS_.length;
  var values = rawSheet.getRange(startRow, 1, numRows, numCols).getValues();
  var records = [];

  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var id = String(row[0] || '').trim();
    if (!id) continue;

    var modeRaw = String(row[3] || '').trim().toUpperCase();
    var statusRaw = String(row[15] || '').trim().toUpperCase();
    var isNewRaw = row[17];
    var isNewItem =
      isNewRaw === true ||
      String(isNewRaw || '').trim().toUpperCase() === 'TRUE' ||
      String(isNewRaw || '').trim() === '1';
    var qtyNum = Number(row[11]);

    records.push({
      clientRecordId: id,
      routeKey: String(row[1] || '').trim(),
      round: String(row[2] || '').trim().toUpperCase() || 'R0',
      mode: modeRaw === 'REPLACE' ? 'REPLACE' : 'ADD',
      userCode: normalizeId_(row[4]),
      deviceId: String(row[5] || '').trim(),
      location: normalizeKeyPart_(row[6]),
      scannedBarcode: String(row[7] || '').trim(),
      itemNumber: normalizeKeyPart_(row[8]),
      batchNumber: normalizeKeyPart_(row[9]),
      licensePlate: normalizeKeyPart_(row[10]),
      countedQty: isFinite(qtyNum) ? qtyNum : 0,
      notes: String(row[12] || ''),
      clientTimestamp: toIsoStringSafe_(row[13]),
      serverTimestamp: toIsoStringSafe_(row[14]),
      status: statusRaw === 'REJECTED' ? 'REJECTED' : 'ACCEPTED',
      reason: String(row[16] || ''),
      isNewItem: isNewItem,
      productName: String(row[18] || ''),
      warehouse: String(row[19] || ''),
      inventoryStatus: String(row[20] || ''),
    });
  }

  return jsonResponse_({
    ok: true,
    auditEpoch: serverEpoch,
    totalRows: lastRow,
    nextRow: endRow,
    hasMore: endRow < lastRow,
    reset: reset,
    records: records,
    serverTime: new Date().toISOString(),
  });
}

function readSharedManifestPointer_(controlSs) {
  var sheet = controlSs.getSheetByName(DATA_MANIFEST_TAB_);
  if (sheet && sheet.getLastRow() >= 2) {
    var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
    var meta = {};
    for (var i = 0; i < rows.length; i++) {
      var k = String(rows[i][0] || '').trim();
      var v = String(rows[i][1] || '').trim();
      if (k) meta[k] = v;
    }
    if (meta.manifestFileId) return meta;
  }
  var propId = PropertiesService.getScriptProperties().getProperty('CC_SHARED_MANIFEST_FILE_ID') || '';
  if (propId) return { manifestFileId: propId };
  return null;
}

function loadActiveSharedManifest_(controlSs) {
  var ptr = readSharedManifestPointer_(controlSs);
  if (!ptr || !ptr.manifestFileId) return null;
  var file = DriveApp.getFileById(ptr.manifestFileId);
  var raw = file.getBlob().getDataAsString('UTF-8');
  var parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || !parsed.version) return null;
  return parsed;
}

function handleGetDataManifest_(body) {
  var auth = verifyActiveUserCredentials_(body.employeeId, body.pin);
  if (!auth.ok) {
    return jsonResponse_({
      ok: false,
      error: auth.error,
      needsBootstrap: Boolean(auth.needsBootstrap),
    });
  }
  try {
    var controlSs = getControlSpreadsheet_();
    var manifest = loadActiveSharedManifest_(controlSs);
    if (!manifest) {
      return jsonResponse_({ ok: true, manifest: null });
    }
    return jsonResponse_({ ok: true, manifest: manifest });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? String(err.message) : 'Failed to load shared data manifest.',
    });
  }
}

function handleGetDataChunk_(body) {
  var auth = verifyActiveUserCredentials_(body.employeeId, body.pin);
  if (!auth.ok) {
    return jsonResponse_({
      ok: false,
      error: auth.error,
      needsBootstrap: Boolean(auth.needsBootstrap),
    });
  }
  var requestedFileId = String(body.fileId || '').trim();
  if (!requestedFileId) {
    return jsonResponse_({ ok: false, error: 'fileId is required.' });
  }
  try {
    var controlSs = getControlSpreadsheet_();
    var manifest = loadActiveSharedManifest_(controlSs);
    if (!manifest || !manifest.chunks) {
      return jsonResponse_({ ok: false, error: 'No shared data manifest published.' });
    }
    // Strict allowlist check: only serve chunk fileIds referenced by the active manifest
    var allowed = false;
    var datasets = ['zone', 'onHand', 'master'];
    var foundDataset = '';
    var foundPart = 0;
    var foundTotal = 0;
    for (var d = 0; d < datasets.length; d++) {
      var ds = datasets[d];
      var list = manifest.chunks[ds];
      if (!Array.isArray(list)) continue;
      for (var i = 0; i < list.length; i++) {
        if (list[i] && String(list[i].fileId || '').trim() === requestedFileId) {
          allowed = true;
          foundDataset = ds;
          foundPart = i + 1;
          foundTotal = list.length;
          break;
        }
      }
      if (allowed) break;
    }
    if (!allowed) {
      return jsonResponse_({ ok: false, error: 'Requested fileId is not authorized.' });
    }
    var content = DriveApp.getFileById(requestedFileId).getBlob().getDataAsString('UTF-8');
    return jsonResponse_({
      ok: true,
      fileId: requestedFileId,
      dataset: foundDataset,
      part: foundPart,
      totalParts: foundTotal,
      content: content,
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? String(err.message) : 'Failed to load data chunk.',
    });
  }
}

function makeStatusCompositeKey_(loc, item, batch, lp, invStatus) {
  return [
    normalizeKeyPart_(loc),
    normalizeKeyPart_(item),
    normalizeKeyPart_(batch),
    normalizeKeyPart_(lp),
    normalizeKeyPart_(invStatus),
  ].join('|');
}

function makeCompositeKey_(loc, item, batch, lp) {
  return [
    normalizeKeyPart_(loc),
    normalizeKeyPart_(item),
    normalizeKeyPart_(batch),
    normalizeKeyPart_(lp),
  ].join('|');
}

function canonicalKeyPart_(val) {
  var s = normalizeKeyPart_(val);
  if (s === 'NO-BATCH') return '';
  if (/^\d+$/.test(s)) {
    return s.replace(/^0+/, '') || '0';
  }
  return s;
}

function makeCanonicalKey_(loc, item, batch, lp) {
  return [
    canonicalKeyPart_(loc),
    canonicalKeyPart_(item),
    canonicalKeyPart_(batch),
    canonicalKeyPart_(lp),
  ].join('|');
}

function formatKeyColsPlainText_(sheet, startRow, numRows) {
  if (numRows <= 0) return;
  // Columns A (1: Item), D (4: Batch), E (5: Location), F (6: Status), G (7: LP)
  sheet.getRange(startRow, 1, numRows, 1).setNumberFormat('@');
  sheet.getRange(startRow, 4, numRows, 4).setNumberFormat('@');
}

function applyAcceptedToZoneCycleCount_(zoneSs, newAcceptedRecs) {
  if (!newAcceptedRecs || newAcceptedRecs.length === 0) return;

  var ccSheet = zoneSs.getSheetByName(CYCLE_COUNT_TAB_);
  if (!ccSheet) {
    ccSheet = zoneSs.insertSheet(CYCLE_COUNT_TAB_);
  }
  var expectedHeaders = buildCycleCountHeaders_();
  if (ccSheet.getLastRow() === 0) {
    ccSheet.appendRow(expectedHeaders);
  }

  var totalCols = Math.max(ccSheet.getLastColumn(), expectedHeaders.length);
  var lastRow = ccSheet.getLastRow();
  var existingRange = lastRow > 1 ? ccSheet.getRange(2, 1, lastRow - 1, totalCols) : null;
  var dataRows = existingRange ? existingRange.getValues() : [];
  var displayRows = existingRange ? existingRange.getDisplayValues() : [];
  var initialRowCount = dataRows.length;

  // Preserve leading zeros / date-like strings by reading display text when indexing keys.
  var byExactKey = {};
  var byCompKey = {};
  var byCanonKey = {};
  var byLocItem = {};
  var byCanonLocItem = {};
  var rowMeta = [];

  function indexRow_(idx, itemRaw, batchRaw, locRaw, statusRaw, lpRaw) {
    var item = normalizeKeyPart_(itemRaw);
    var batch = normalizeKeyPart_(batchRaw);
    if (batch === 'NO-BATCH') batch = '';
    var loc = normalizeKeyPart_(locRaw);
    var status = normalizeKeyPart_(statusRaw);
    var lp = normalizeKeyPart_(lpRaw);

    var ek = makeStatusCompositeKey_(loc, item, batch, lp, status);
    var ck = makeCompositeKey_(loc, item, batch, lp);
    var nk = makeCanonicalKey_(loc, item, batch, lp);
    var li = loc + '|' + item;
    var cli = canonicalKeyPart_(loc) + '|' + canonicalKeyPart_(item);

    rowMeta[idx] = {
      item: item,
      batch: batch,
      loc: loc,
      status: status,
      lp: lp,
      rawItem: String(itemRaw === null || itemRaw === undefined ? '' : itemRaw).trim(),
      rawBatch: batch === '' ? '' : String(batchRaw === null || batchRaw === undefined ? '' : batchRaw).trim(),
      rawLoc: String(locRaw === null || locRaw === undefined ? '' : locRaw).trim(),
      rawStatus: String(statusRaw === null || statusRaw === undefined ? '' : statusRaw).trim(),
      rawLp: String(lpRaw === null || lpRaw === undefined ? '' : lpRaw).trim(),
    };

    if (!Object.prototype.hasOwnProperty.call(byExactKey, ek)) byExactKey[ek] = idx;
    if (!byCompKey[ck]) byCompKey[ck] = [];
    byCompKey[ck].push(idx);
    if (!byCanonKey[nk]) byCanonKey[nk] = [];
    byCanonKey[nk].push(idx);
    if (!byLocItem[li]) byLocItem[li] = [];
    byLocItem[li].push(idx);
    if (!byCanonLocItem[cli]) byCanonLocItem[cli] = [];
    byCanonLocItem[cli].push(idx);
  }

  for (var i = 0; i < dataRows.length; i++) {
    var dRow = displayRows[i] || dataRows[i];
    var vRow = dataRows[i];
    indexRow_(
      i,
      dRow[0] !== '' && dRow[0] !== undefined ? dRow[0] : vRow[0],
      dRow[3] !== '' && dRow[3] !== undefined ? dRow[3] : vRow[3],
      dRow[4] !== '' && dRow[4] !== undefined ? dRow[4] : vRow[4],
      dRow[5] !== '' && dRow[5] !== undefined ? dRow[5] : vRow[5],
      dRow[6] !== '' && dRow[6] !== undefined ? dRow[6] : vRow[6]
    );
  }

  var modifiedIndices = {};
  var newRowIdxMap = {};
  var newRowsToAppend = [];
  var r0TouchedLocItems = {};

  var roundColBase = 8; // 0-indexed: col I (9) = Counted_R0
  var statusColIdx = 29; // col AD
  var finalColIdx = 30; // col AE
  var qtyColIdx = 31; // col AF
  var varTypeColIdx = 32; // col AG
  var lastRoundColIdx = 33; // col AH
  var lastUserColIdx = 34; // col AI
  var lastDateColIdx = 35; // col AJ

  for (var r = 0; r < newAcceptedRecs.length; r++) {
    var rec = newAcceptedRecs[r];
    var recLoc = normalizeKeyPart_(rec.location);
    var recItem = normalizeKeyPart_(rec.itemNumber);
    var recBatch = normalizeKeyPart_(rec.batchNumber);
    if (recBatch === 'NO-BATCH') recBatch = '';
    var recLp = normalizeKeyPart_(rec.licensePlate);
    var recStatus = normalizeKeyPart_(rec.inventoryStatus);

    var exactK = makeStatusCompositeKey_(recLoc, recItem, recBatch, recLp, recStatus);
    var compK = makeCompositeKey_(recLoc, recItem, recBatch, recLp);
    var canonK = makeCanonicalKey_(recLoc, recItem, recBatch, recLp);
    var targetIdx = -1;

    if (Object.prototype.hasOwnProperty.call(byExactKey, exactK)) {
      targetIdx = byExactKey[exactK];
    } else if (byCompKey[compK] && byCompKey[compK].length > 0) {
      targetIdx = byCompKey[compK][0];
    } else if (byCanonKey[canonK] && byCanonKey[canonK].length > 0) {
      targetIdx = byCanonKey[canonK][0];
    } else if (rec.mode === 'REPLACE') {
      // Safe fallback for REPLACE: if (Location, Item) has exactly one row and batch/LP do not conflict, update it in place.
      var cliKey = canonicalKeyPart_(recLoc) + '|' + canonicalKeyPart_(recItem);
      var candidates = byCanonLocItem[cliKey] || [];
      if (candidates.length === 1) {
        var candIdx = candidates[0];
        var meta = rowMeta[candIdx];
        var batchCompatible =
          !recBatch ||
          !meta.batch ||
          canonicalKeyPart_(recBatch) === canonicalKeyPart_(meta.batch);
        var lpCompatible =
          !recLp ||
          !meta.lp ||
          canonicalKeyPart_(recLp) === canonicalKeyPart_(meta.lp);
        if (batchCompatible && lpCompatible) {
          targetIdx = candIdx;
        }
      }
    }

    var targetRow;
    var isNewRow = false;
    if (targetIdx >= 0) {
      targetRow = dataRows[targetIdx];
      // Ensure key columns stay exact text strings when written back to Google Sheets
      var existingMeta = rowMeta[targetIdx];
      if (existingMeta) {
        targetRow[0] = existingMeta.rawItem;
        targetRow[3] = existingMeta.rawBatch;
        targetRow[4] = existingMeta.rawLoc;
        targetRow[5] = existingMeta.rawStatus;
        targetRow[6] = existingMeta.rawLp;
      }
    } else {
      isNewRow = true;
      targetRow = [];
      for (var c = 0; c < totalCols; c++) targetRow.push('');
      targetRow[0] = recItem;
      targetRow[1] = rec.productName || (rec.isNewItem ? 'New Item' : '');
      targetRow[2] = rec.warehouse || '';
      targetRow[3] = recBatch;
      targetRow[4] = recLoc;
      targetRow[5] = rec.inventoryStatus || '';
      targetRow[6] = recLp;
      targetRow[7] = 0;
      targetIdx = dataRows.length;
      dataRows.push(targetRow);
      newRowIdxMap[targetIdx] = true;
      indexRow_(targetIdx, recItem, recBatch, recLoc, rec.inventoryStatus || '', recLp);
    }

    while (targetRow.length < totalCols) targetRow.push('');

    var roundNum = Number(String(rec.round || 'R0').slice(1));
    if (!isFinite(roundNum) || roundNum < 0 || roundNum > 20) roundNum = 0;
    var rColIdx = roundColBase + roundNum;

    var existingVal = parseNullableNumber_(targetRow[rColIdx]);
    if (rec.mode === 'REPLACE' || existingVal === null) {
      targetRow[rColIdx] = roundTo6_(rec.countedQty);
    } else {
      targetRow[rColIdx] = roundTo6_(existingVal + rec.countedQty);
    }

    if (roundNum === 0) {
      r0TouchedLocItems[recLoc + '|' + recItem] = true;
    }

    targetRow[statusColIdx] = 'Counted';
    targetRow[lastRoundColIdx] = 'R' + roundNum;
    targetRow[lastUserColIdx] = rec.userCode;
    targetRow[lastDateColIdx] = rec.serverTimestamp || rec.clientTimestamp;

    if (isNewRow) {
      newRowsToAppend.push(targetRow);
    } else if (!newRowIdxMap[targetIdx]) {
      modifiedIndices[targetIdx] = true;
    }
  }

  // Apply R0 zeroing rule safely to other uncounted rows sharing (Location, Item)
  var touchedKeys = Object.keys(r0TouchedLocItems);
  for (var tk = 0; tk < touchedKeys.length; tk++) {
    var indices = byLocItem[touchedKeys[tk]] || [];
    for (var j = 0; j < indices.length; j++) {
      var idx = indices[j];
      if (idx >= initialRowCount) continue; // Newly appended row already has R0 value
      var rowObj = dataRows[idx];
      if (rowObj[roundColBase] === '' || rowObj[roundColBase] === null || rowObj[roundColBase] === undefined) {
        rowObj[roundColBase] = 0;
        if (!rowObj[statusColIdx]) rowObj[statusColIdx] = 'Counted';
        modifiedIndices[idx] = true;
      }
    }
  }

  // Recompute Final_Counted / Quantity / VarianceType for all modified + new rows
  function recomputeSummary_(row) {
    var onHand = parseNullableNumber_(row[7]);
    if (onHand === null) onHand = 0;
    var finalVal = null;
    for (var rr = 20; rr >= 0; rr--) {
      var v = parseNullableNumber_(row[roundColBase + rr]);
      if (v !== null) {
        finalVal = v;
        break;
      }
    }
    if (finalVal === null) return;
    var absDiff = roundTo6_(Math.abs(onHand - finalVal));
    var vType = finalVal === onHand ? 'Match' : (finalVal > onHand ? 'Over' : 'Short');
    row[statusColIdx] = 'Counted';
    row[finalColIdx] = finalVal;
    row[qtyColIdx] = absDiff;
    row[varTypeColIdx] = vType;
  }

  var modKeys = Object.keys(modifiedIndices);
  for (var m = 0; m < modKeys.length; m++) {
    var mIdx = Number(modKeys[m]);
    if (newRowIdxMap[mIdx]) continue;
    var rowMetaMod = rowMeta[mIdx];
    if (rowMetaMod) {
      dataRows[mIdx][0] = rowMetaMod.rawItem;
      dataRows[mIdx][3] = rowMetaMod.rawBatch;
      dataRows[mIdx][4] = rowMetaMod.rawLoc;
      dataRows[mIdx][5] = rowMetaMod.rawStatus;
      dataRows[mIdx][6] = rowMetaMod.rawLp;
    }
    recomputeSummary_(dataRows[mIdx]);
    formatKeyColsPlainText_(ccSheet, mIdx + 2, 1);
    ccSheet.getRange(mIdx + 2, 1, 1, dataRows[mIdx].length).setValues([dataRows[mIdx]]);
  }

  if (newRowsToAppend.length > 0) {
    for (var n = 0; n < newRowsToAppend.length; n++) {
      recomputeSummary_(newRowsToAppend[n]);
    }
    var appendStartRow = ccSheet.getLastRow() + 1;
    formatKeyColsPlainText_(ccSheet, appendStartRow, newRowsToAppend.length);
    ccSheet
      .getRange(appendStartRow, 1, newRowsToAppend.length, newRowsToAppend[0].length)
      .setValues(newRowsToAppend);
  }
}

function recordToRawRow_(rec) {
  return [
    rec.clientRecordId,
    rec.routeKey,
    rec.round,
    rec.mode,
    rec.userCode,
    rec.deviceId,
    rec.location,
    rec.scannedBarcode,
    rec.itemNumber,
    rec.batchNumber,
    rec.licensePlate,
    rec.countedQty,
    rec.notes,
    rec.clientTimestamp,
    rec.serverTimestamp,
    rec.status,
    rec.reason,
    rec.isNewItem ? 'TRUE' : 'FALSE',
    rec.productName,
    rec.warehouse,
    rec.inventoryStatus,
  ];
}

function handleSyncBatch_(body, authUser) {
  var entries = body.entries;
  if (!Array.isArray(entries) || entries.length === 0) {
    return jsonResponse_({ ok: false, error: 'No pending entries provided.' });
  }
  if (entries.length > MAX_BATCH_SIZE_) {
    return jsonResponse_({
      ok: false,
      error: 'Batch exceeds maximum size of ' + MAX_BATCH_SIZE_ + ' entries.',
    });
  }
  var serialized = JSON.stringify(entries);
  if (serialized.length > MAX_BATCH_BYTES_) {
    return jsonResponse_({ ok: false, error: 'Batch payload exceeds 100 KB limit.' });
  }

  var controlSs = getControlSpreadsheet_();
  var controlRawSheet = ensureRawAuditSheet_(controlSs);
  var seenIds = readSeenClientRecordIds_(controlRawSheet);
  var fileIndex = readFileIndexMap_(controlSs);

  var accepted = [];
  var duplicate = [];
  var rejected = [];
  var controlRowsToAppend = [];
  var acceptedRecords = [];
  var serverTimestamp = new Date().toISOString();

  for (var i = 0; i < entries.length; i++) {
    var e = entries[i] || {};
    var clientRecordId = String(e.clientRecordId || '').trim();
    if (!clientRecordId) {
      rejected.push({ id: '', reason: 'Missing ClientRecordId' });
      continue;
    }
    if (seenIds[clientRecordId]) {
      duplicate.push(clientRecordId);
      continue;
    }
    seenIds[clientRecordId] = true;

    var round = String(e.round || 'R0').trim().toUpperCase();
    var mode = String(e.mode || 'ADD').trim().toUpperCase();
    var countedQty = Number(e.countedQty);
    var location = normalizeKeyPart_(e.location);
    var itemNumber = normalizeKeyPart_(e.itemNumber);
    var batchNumber = normalizeKeyPart_(e.batchNumber);
    var licensePlate = normalizeKeyPart_(e.licensePlate);
    var notes = String(e.notes || '');
    var rawRouteKey = String(e.routeKey || '').trim() || 'Unmapped_Dock';

    var reason = '';
    if (!ROUND_REGEX_.test(round)) {
      reason = 'Invalid round: ' + round;
    } else if (mode !== 'ADD' && mode !== 'REPLACE') {
      reason = 'Invalid mode';
    } else if (!isFinite(countedQty) || countedQty < 0) {
      reason = 'Invalid quantity';
    } else if (!location || !itemNumber) {
      reason = 'Location and Item number are required';
    } else if (notes.length > 1000) {
      reason = 'Notes exceed 1000 characters';
    }

    var status = reason ? 'REJECTED' : 'ACCEPTED';
    var rec = {
      clientRecordId: clientRecordId,
      routeKey: rawRouteKey,
      round: round,
      mode: mode,
      // Authoritative server-verified Employee ID (prevents UserCode spoofing)
      userCode: authUser.employeeId,
      deviceId: String(e.deviceId || '').trim().slice(0, 64),
      location: location,
      scannedBarcode: String(e.scannedBarcode || itemNumber).trim(),
      itemNumber: itemNumber,
      batchNumber: batchNumber,
      licensePlate: licensePlate,
      countedQty: isFinite(countedQty) ? roundTo6_(countedQty) : 0,
      notes: notes.slice(0, 1000),
      clientTimestamp: String(e.clientTimestamp || serverTimestamp).trim(),
      serverTimestamp: serverTimestamp,
      status: status,
      reason: reason,
      isNewItem: Boolean(e.isNewItem),
      productName: String(e.productName || '').trim(),
      warehouse: String(e.warehouse || '').trim(),
      inventoryStatus: String(e.inventoryStatus || '').trim(),
    };

    controlRowsToAppend.push(recordToRawRow_(rec));
    if (reason) {
      rejected.push({ id: clientRecordId, reason: reason });
    } else {
      accepted.push(clientRecordId);
      acceptedRecords.push(rec);
    }
  }

  if (controlRowsToAppend.length > 0) {
    appendRowsBulk_(controlRawSheet, controlRowsToAppend);
  }

  // Multi-file routing: mirror ACCEPTED moves into each zone file from FileIndex
  var routedFiles = [];
  var routeErrors = [];
  var controlId = controlSs.getId();
  if (acceptedRecords.length > 0 && Object.keys(fileIndex).length > 0) {
    var grouped = {};
    for (var a = 0; a < acceptedRecords.length; a++) {
      var arec = acceptedRecords[a];
      var fk = fileKeyForRoute_(arec.routeKey);
      if (!grouped[fk]) grouped[fk] = [];
      grouped[fk].push(arec);
    }

    var groupKeys = Object.keys(grouped);
    for (var g = 0; g < groupKeys.length; g++) {
      var gKey = groupKeys[g];
      var targetId = fileIndex[gKey] || fileIndex.Unmapped_Dock || '';
      if (!targetId || targetId === controlId) {
        routeErrors.push({
          fileKey: gKey,
          reason: 'Missing target spreadsheet ID in FileIndex',
        });
        continue;
      }

      try {
        var zoneSs = SpreadsheetApp.openById(targetId);
        var zoneRawSheet = ensureRawAuditSheet_(zoneSs);
        var zoneSeen = readSeenClientRecordIds_(zoneRawSheet);
        var recsForZone = grouped[gKey];
        var newForZone = [];
        for (var z = 0; z < recsForZone.length; z++) {
          if (!zoneSeen[recsForZone[z].clientRecordId]) {
            newForZone.push(recsForZone[z]);
            zoneSeen[recsForZone[z].clientRecordId] = true;
          }
        }
        if (newForZone.length > 0) {
          var zRows = [];
          for (var zr = 0; zr < newForZone.length; zr++) {
            zRows.push(recordToRawRow_(newForZone[zr]));
          }
          appendRowsBulk_(zoneRawSheet, zRows);
          applyAcceptedToZoneCycleCount_(zoneSs, newForZone);
        }
        routedFiles.push(gKey);
      } catch (routeErr) {
        routeErrors.push({
          fileKey: gKey,
          reason: routeErr && routeErr.message ? String(routeErr.message) : 'Zone route write failed',
        });
      }
    }
  }

  return jsonResponse_({
    ok: true,
    accepted: accepted,
    duplicate: duplicate,
    rejected: rejected,
    spreadsheetId: controlId,
    rawAuditTab: RAW_AUDIT_TAB_,
    routedFiles: routedFiles,
    routeErrors: routeErrors,
  });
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

function clearSpreadsheetData_(ss, mode) {
  // Always clears Raw_Audit_Log data rows (keeps header row 1 intact).
  var rawSheet = ss.getSheetByName(RAW_AUDIT_TAB_);
  if (rawSheet) {
    var rawLastRow = rawSheet.getLastRow();
    var rawLastCol = Math.max(rawSheet.getLastColumn(), RAW_AUDIT_HEADERS_.length);
    if (rawLastRow > 1 && rawLastCol >= 1) {
      rawSheet.getRange(2, 1, rawLastRow - 1, rawLastCol).clearContent();
    }
  }

  var ccSheet = ss.getSheetByName(CYCLE_COUNT_TAB_);
  if (ccSheet) {
    var ccLastRow = ccSheet.getLastRow();
    var ccLastCol = Math.max(ccSheet.getLastColumn(), 36);
    if (ccLastRow > 1) {
      if (mode === 'all_rows') {
        // Full Row Wipe: clears all data rows (keeps header row 1 only).
        ccSheet.getRange(2, 1, ccLastRow - 1, ccLastCol).clearContent();
      } else {
        // Reset Counts Only: preserves seeded A:H On-hand rows, clears I..end (R0..R20 + summary).
        var numClearCols = ccLastCol - 8;
        if (numClearCols > 0) {
          ccSheet.getRange(2, 9, ccLastRow - 1, numClearCols).clearContent();
        }
      }
    }
  }
}

function handleClearDistributedData_(body) {
  var phrase = String(body.confirmPhrase || '').trim();
  if (phrase !== 'DELETE') {
    return jsonResponse_({
      ok: false,
      error: 'Confirmation phrase DELETE is required.',
    });
  }

  var rawMode = String(body.mode || 'counts_only').trim().toLowerCase();
  var mode = rawMode === 'all_rows' ? 'all_rows' : 'counts_only';
  var includeControl = body.includeControl !== false;
  var startIndex = Math.max(0, Math.floor(Number(body.startIndex) || 0));
  var limit = Math.min(20, Math.max(1, Math.floor(Number(body.limit) || 10)));

  var controlSs = getControlSpreadsheet_();
  var controlId = controlSs.getId();
  var fileIndexMap = readFileIndexMap_(controlSs);

  // Build deterministic allowlisted list of unique route spreadsheets from FileIndex only.
  var allKeys = Object.keys(fileIndexMap).sort();
  var targets = [];
  var seenIds = {};
  for (var k = 0; k < allKeys.length; k++) {
    var fKey = allKeys[k];
    var targetId = String(fileIndexMap[fKey] || '').trim();
    if (!targetId || targetId === controlId || seenIds[targetId]) continue;
    seenIds[targetId] = true;
    targets.push({ fileKey: fKey, spreadsheetId: targetId });
  }

  var controlCleared = false;
  var errors = [];
  if (startIndex === 0 && includeControl) {
    try {
      clearSpreadsheetData_(controlSs, mode);
      PropertiesService.getScriptProperties().setProperty(
        'CC_AUDIT_EPOCH',
        'e_' + Date.now()
      );
      controlCleared = true;
    } catch (ctrlErr) {
      errors.push({
        fileKey: 'CONTROL',
        reason: ctrlErr && ctrlErr.message ? String(ctrlErr.message) : 'Failed to clear control sheet.',
      });
    }
  }

  var totalFiles = targets.length;
  var endIndex = Math.min(totalFiles, startIndex + limit);
  var cleared = [];

  for (var i = startIndex; i < endIndex; i++) {
    var item = targets[i];
    try {
      var zoneSs = SpreadsheetApp.openById(item.spreadsheetId);
      clearSpreadsheetData_(zoneSs, mode);
      cleared.push(item.fileKey);
    } catch (err) {
      errors.push({
        fileKey: item.fileKey,
        reason: err && err.message ? String(err.message) : 'Failed to clear spreadsheet.',
      });
    }
  }

  var done = endIndex >= totalFiles;
  return jsonResponse_({
    ok: true,
    mode: mode,
    totalFiles: totalFiles,
    startIndex: startIndex,
    processed: endIndex,
    nextIndex: endIndex,
    done: done,
    cleared: cleared,
    errors: errors,
    controlCleared: controlCleared,
  });
}
