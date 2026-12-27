/**
 * Phase 4 — Isolated QA Provisioning & Batched Seeding Script (Google Apps Script)
 *
 * SAFETY:
 * - Run ONLY inside an isolated QA Apps Script project.
 * - Requires Script Property QA_ENV_CONFIRMED = "TRUE" before creating or writing any file.
 * - Never run against production sheets or production Script Properties.
 *
 * Required Script Properties for QA:
 *   - QA_ENV_CONFIRMED          : "TRUE" (explicit safety lock)
 *   - CC_ROOT_FOLDER_ID         : Target isolated QA Drive folder ID (e.g. 1so0_Nrwp1hVF58zac-qMZZ6k8n73LAYP)
 *   - CC_MASTER_DATA_ID         : Source Master Item spreadsheet ID (optional for seeding)
 *   - CC_ZONE_ID                : Source Zone mapping spreadsheet ID
 *   - CC_ZONE_SHEET_NAME        : Tab name inside CC_ZONE_ID (defaults to "Zone")
 *   - CC_ON_HAND_ID             : Source On-Hand / Physical inventory spreadsheet ID
 *   - CC_ON_HAND_SHEET_NAME     : Optional tab name inside CC_ON_HAND_ID (defaults to first tab)
 *   - CC_CONFIG_SPREADSHEET_ID  : Isolated QA Control/Config spreadsheet ID (created automatically if empty)
 *   - CC_SEED_TARGET_VERSION    : Version tag to write on completion (defaults to "qa-v1")
 *
 * Managed State Properties (written automatically):
 *   - CC_SETUP_CURSOR           : Next index in the 51-route file catalog
 *   - CC_SETUP_DONE             : "TRUE" when all folders/files are created & indexed
 *   - CC_CONTROL_FILE_ID        : Spreadsheet ID of the QA control file (Config / Raw_Audit_Log / Cycle_Count / FileIndex)
 *   - CC_SEED_CURSOR            : Next row index to process inside On-Hand (300 keys/batch)
 *   - CC_SEED_BATCH_COUNT       : Number of seeding batches completed
 *   - CC_SEED_UNMAPPED_COUNT    : Total On-Hand keys routed to Unmapped_Dock
 *   - CC_SEED_DONE_VERSION      : Completed seed version tag
 *
 * Note on file naming:
 *   Matches src/lib/syncEngine.ts routeForZone() / fileKeyForRoute() exactly:
 *   - Zone 01 (A-Q): 17 files  -> Zone01_A ... Zone01_Q
 *   - Zone 02 (C-R): 16 files  -> Zone02_C ... Zone02_R
 *   - Tower (A-L)  : 12 files  -> Tower_A ... Tower_L
 *   - AC1          : 1 file    -> AC1
 *   - AC2_Ground_Massed folder : AC2, Ground, Massed (3 files)
 *   - Damaged_Expired_RTV      : 1 file -> Damaged_Expired_RTV
 *   - Unmapped_Dock            : 1 file -> Unmapped_Dock
 *   Total: 51 route files + 1 control spreadsheet = 52 spreadsheets inside CC_ROOT_FOLDER_ID.
 *
 * NOTE: All helper functions are prefixed with qa_ to avoid symbol collisions
 *       if placed in the same Apps Script project as Phase4_ConfigUsers.gs.
 */

var QA_SEED_BATCH_SIZE_ = 300;
var QA_MAX_RUNTIME_MS_ = 240000; // 4 min safety stop before Apps Script 6 min limit

var QA_CONFIG_HEADERS_ = ['Employee ID', 'PIN_SHA256', 'Active', 'Role'];
var QA_RAW_AUDIT_HEADERS_ = [
  'ClientRecordId', 'RouteKey', 'Round', 'Mode', 'UserCode', 'DeviceId',
  'Location', 'ScannedBarcode', 'Item number', 'Batch number', 'License plate',
  'CountedQty', 'Notes', 'ClientTimestamp', 'ServerTimestamp', 'Status',
  'Reason', 'IsNewItem', 'Product name', 'Warehouse', 'Inventory status',
];
var QA_ROUND_HEADERS_ = (function () {
  var arr = [];
  for (var i = 0; i <= 20; i++) arr.push('Counted_R' + i);
  return arr;
})();
var QA_CYCLE_COUNT_HEADERS_ = [
  'Item number', 'Product name', 'Warehouse', 'Batch number', 'Location',
  'Inventory status', 'License plate', 'On-hand',
].concat(QA_ROUND_HEADERS_, [
  'CountStatus', 'Final_Counted', 'Quantity', 'VarianceType',
  'Last_Round', 'Last_User', 'Last_Date_Time',
]);
var QA_FILE_INDEX_HEADERS_ = ['FileKey', 'Folder', 'FileName', 'SpreadsheetId', 'UpdatedAt'];

/**
 * Step 1: Verify QA Script Properties and enforce required tabs on Config spreadsheet.
 */
function verifyQaEnvironment() {
  var props = PropertiesService.getScriptProperties();
  var required = [
    'QA_ENV_CONFIRMED',
    'CC_ROOT_FOLDER_ID',
    'CC_MASTER_DATA_ID',
    'CC_ZONE_ID',
    'CC_ON_HAND_ID',
    'CC_CONFIG_SPREADSHEET_ID',
    'CC_ZONE_SHEET_NAME',
  ];
  var report = { ok: true, missing: [], configured: {}, tabsChecked: [] };

  for (var i = 0; i < required.length; i++) {
    var k = required[i];
    var v = String(props.getProperty(k) || '').trim();
    if (!v) {
      report.missing.push(k);
      report.ok = false;
    } else {
      report.configured[k] = k === 'QA_ENV_CONFIRMED' ? v : (v.slice(0, 6) + '...' + v.slice(-4));
    }
  }

  if (String(props.getProperty('QA_ENV_CONFIRMED') || '').toUpperCase() !== 'TRUE') {
    report.ok = false;
    report.error = 'Set Script Property QA_ENV_CONFIRMED = TRUE in your isolated QA project before running setup or seeding.';
    Logger.log(JSON.stringify(report, null, 2));
    return report;
  }

  var configId = String(props.getProperty('CC_CONFIG_SPREADSHEET_ID') || '').trim();
  if (configId) {
    var ss = SpreadsheetApp.openById(configId);
    qa_ensureControlTabs_(ss);
    report.tabsChecked = ['Config', 'Raw_Audit_Log', 'Cycle_Count', 'FileIndex'];
  }

  Logger.log(JSON.stringify(report, null, 2));
  return report;
}

/**
 * Step 2: Resumable setup of folder tree + control sheet + 51 route files.
 * Safe to re-run repeatedly until CC_SETUP_DONE === "TRUE".
 */
function setupAllCycleCountFiles() {
  var props = PropertiesService.getScriptProperties();
  qa_assertQaConfirmed_(props);

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    throw new Error('Setup lock busy. Retry in a few seconds.');
  }

  var startedAt = Date.now();
  try {
    var rootId = qa_requireProp_(props, 'CC_ROOT_FOLDER_ID');
    var rootFolder = DriveApp.getFolderById(rootId);

    // Ensure Control spreadsheet (Config / Raw_Audit_Log / Cycle_Count / FileIndex)
    var controlId = String(props.getProperty('CC_CONFIG_SPREADSHEET_ID') || props.getProperty('CC_CONTROL_FILE_ID') || '').trim();
    var controlSs;
    if (controlId) {
      controlSs = SpreadsheetApp.openById(controlId);
    } else {
      controlSs = SpreadsheetApp.create('QA_CycleCount_Control');
      controlId = controlSs.getId();
      qa_moveFileToFolder_(controlId, rootFolder);
      props.setProperty('CC_CONFIG_SPREADSHEET_ID', controlId);
    }
    props.setProperty('CC_CONTROL_FILE_ID', controlId);
    qa_ensureControlTabs_(controlSs);

    var indexSheet = controlSs.getSheetByName('FileIndex');
    var existingMap = qa_readFileIndex_(indexSheet);

    var catalog = qa_buildRouteFileCatalog_();
    var cursor = parseInt(props.getProperty('CC_SETUP_CURSOR') || '0', 10);
    if (isNaN(cursor) || cursor < 0) cursor = 0;

    var foldersCache = {};
    var createdThisRun = 0;

    while (cursor < catalog.length) {
      if (Date.now() - startedAt > QA_MAX_RUNTIME_MS_) {
        props.setProperty('CC_SETUP_CURSOR', String(cursor));
        props.setProperty('CC_SETUP_DONE', 'FALSE');
        var partial = {
          done: false,
          cursor: cursor,
          total: catalog.length,
          createdThisRun: createdThisRun,
          controlSpreadsheetId: controlId,
        };
        Logger.log(JSON.stringify(partial, null, 2));
        return partial;
      }

      var item = catalog[cursor];
      if (!existingMap[item.fileKey]) {
        if (!foldersCache[item.folder]) {
          foldersCache[item.folder] = qa_getOrCreateSubfolder_(rootFolder, item.folder);
        }
        var folder = foldersCache[item.folder];
        var existingByName = folder.getFilesByName(item.fileName);
        var targetSs;
        if (existingByName.hasNext()) {
          targetSs = SpreadsheetApp.openById(existingByName.next().getId());
        } else {
          targetSs = SpreadsheetApp.create(item.fileName);
          qa_moveFileToFolder_(targetSs.getId(), folder);
          createdThisRun++;
        }
        qa_ensureZoneFileTabs_(targetSs);
        var fileId = targetSs.getId();
        existingMap[item.fileKey] = fileId;
        indexSheet.appendRow([item.fileKey, item.folder, item.fileName, fileId, new Date().toISOString()]);
      }
      cursor++;
    }

    props.setProperty('CC_SETUP_CURSOR', String(catalog.length));
    props.setProperty('CC_SETUP_DONE', 'TRUE');

    var doneReport = {
      done: true,
      cursor: catalog.length,
      total: catalog.length,
      createdThisRun: createdThisRun,
      controlSpreadsheetId: controlId,
      CC_SETUP_DONE: 'TRUE',
    };
    Logger.log(JSON.stringify(doneReport, null, 2));
    return doneReport;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Step 3: Batched On-Hand seeding (300 keys/batch), decimal-safe, deduplicated.
 * Re-run until CC_SEED_DONE_VERSION matches CC_SEED_TARGET_VERSION.
 */
function seedOnHandIntoFiles() {
  var props = PropertiesService.getScriptProperties();
  qa_assertQaConfirmed_(props);

  if (String(props.getProperty('CC_SETUP_DONE') || '') !== 'TRUE') {
    throw new Error('Run setupAllCycleCountFiles() until CC_SETUP_DONE = TRUE before seeding.');
  }

  var targetVersion = String(props.getProperty('CC_SEED_TARGET_VERSION') || 'qa-v1').trim();
  if (String(props.getProperty('CC_SEED_DONE_VERSION') || '') === targetVersion) {
    var already = getQaSetupStatus();
    already.message = 'Seed already completed for version ' + targetVersion;
    Logger.log(JSON.stringify(already, null, 2));
    return already;
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    throw new Error('Seed lock busy. Retry in a few seconds.');
  }

  try {
    var controlId = qa_requireProp_(props, 'CC_CONTROL_FILE_ID');
    var controlSs = SpreadsheetApp.openById(controlId);
    var fileMap = qa_readFileIndex_(controlSs.getSheetByName('FileIndex'));

    var zoneSsId = qa_requireProp_(props, 'CC_ZONE_ID');
    var zoneTabName = String(props.getProperty('CC_ZONE_SHEET_NAME') || 'Zone').trim();
    var zoneMap = qa_loadZoneMap_(zoneSsId, zoneTabName);

    var onHandId = qa_requireProp_(props, 'CC_ON_HAND_ID');
    var onHandTab = String(props.getProperty('CC_ON_HAND_SHEET_NAME') || '').trim();
    var onHandRows = qa_loadAggregatedOnHand_(onHandId, onHandTab);

    var cursor = parseInt(props.getProperty('CC_SEED_CURSOR') || '0', 10);
    if (isNaN(cursor) || cursor < 0) cursor = 0;
    var batchCount = parseInt(props.getProperty('CC_SEED_BATCH_COUNT') || '0', 10);
    var unmappedCount = parseInt(props.getProperty('CC_SEED_UNMAPPED_COUNT') || '0', 10);

    var slice = onHandRows.slice(cursor, cursor + QA_SEED_BATCH_SIZE_);
    var grouped = {};
    var unmappedBatch = 0;

    for (var i = 0; i < slice.length; i++) {
      var rec = slice[i];
      var zRule = zoneMap[qa_norm_(rec.location)] || null;
      var routeKey = qa_routeForZone_(zRule);
      var fileKey = qa_fileKeyForRoute_(routeKey);
      if (fileKey === 'Unmapped_Dock') unmappedBatch++;
      if (!grouped[fileKey]) grouped[fileKey] = [];
      grouped[fileKey].push(rec);
    }

    var inserted = 0;
    var skippedDup = 0;
    var fileKeys = Object.keys(grouped);
    for (var f = 0; f < fileKeys.length; f++) {
      var fk = fileKeys[f];
      var targetFileId = fileMap[fk] || fileMap.Unmapped_Dock;
      if (!targetFileId) continue;
      var targetSs = SpreadsheetApp.openById(targetFileId);
      qa_ensureZoneFileTabs_(targetSs);
      var ccSheet = targetSs.getSheetByName('Cycle_Count');
      var existingKeys = qa_readExistingCompositeKeys_(ccSheet);
      var toAppend = [];

      var recs = grouped[fk];
      for (var r = 0; r < recs.length; r++) {
        var row = recs[r];
        if (existingKeys[row.seedKey]) {
          skippedDup++;
          continue;
        }
        existingKeys[row.seedKey] = true;
        toAppend.push(qa_buildCycleCountSeedRow_(row));
        inserted++;
      }

      if (toAppend.length > 0) {
        ccSheet
          .getRange(ccSheet.getLastRow() + 1, 1, toAppend.length, QA_CYCLE_COUNT_HEADERS_.length)
          .setValues(toAppend);
      }
    }

    var nextCursor = cursor + slice.length;
    batchCount++;
    unmappedCount += unmappedBatch;
    props.setProperty('CC_SEED_CURSOR', String(nextCursor));
    props.setProperty('CC_SEED_BATCH_COUNT', String(batchCount));
    props.setProperty('CC_SEED_UNMAPPED_COUNT', String(unmappedCount));

    var done = nextCursor >= onHandRows.length;
    if (done) {
      props.setProperty('CC_SEED_DONE_VERSION', targetVersion);
    }

    var res = {
      done: done,
      batchCount: batchCount,
      processedThisBatch: slice.length,
      inserted: inserted,
      skippedDup: skippedDup,
      unmappedThisBatch: unmappedBatch,
      unmappedTotal: unmappedCount,
      cursor: nextCursor,
      totalUniqueKeys: onHandRows.length,
      CC_SEED_DONE_VERSION: done ? targetVersion : '',
    };
    Logger.log(JSON.stringify(res, null, 2));
    return res;
  } finally {
    lock.releaseLock();
  }
}

function getQaSetupStatus() {
  var props = PropertiesService.getScriptProperties();
  var status = {
    QA_ENV_CONFIRMED: props.getProperty('QA_ENV_CONFIRMED') || 'FALSE',
    CC_SETUP_CURSOR: props.getProperty('CC_SETUP_CURSOR') || '0',
    CC_SETUP_DONE: props.getProperty('CC_SETUP_DONE') || 'FALSE',
    CC_CONTROL_FILE_ID: props.getProperty('CC_CONTROL_FILE_ID') || '',
    CC_SEED_CURSOR: props.getProperty('CC_SEED_CURSOR') || '0',
    CC_SEED_BATCH_COUNT: props.getProperty('CC_SEED_BATCH_COUNT') || '0',
    CC_SEED_UNMAPPED_COUNT: props.getProperty('CC_SEED_UNMAPPED_COUNT') || '0',
    CC_SEED_DONE_VERSION: props.getProperty('CC_SEED_DONE_VERSION') || '',
  };
  Logger.log(JSON.stringify(status, null, 2));
  return status;
}

function resetQaSetupCursor() {
  var props = PropertiesService.getScriptProperties();
  qa_assertQaConfirmed_(props);
  props.deleteProperty('CC_SETUP_CURSOR');
  props.deleteProperty('CC_SETUP_DONE');
  props.deleteProperty('CC_SEED_CURSOR');
  props.deleteProperty('CC_SEED_BATCH_COUNT');
  props.deleteProperty('CC_SEED_UNMAPPED_COUNT');
  props.deleteProperty('CC_SEED_DONE_VERSION');
  return getQaSetupStatus();
}

// ---------- Internal Helpers (qa_ prefixed) ----------

function qa_assertQaConfirmed_(props) {
  if (String(props.getProperty('QA_ENV_CONFIRMED') || '').trim().toUpperCase() !== 'TRUE') {
    throw new Error('Safety lock: set Script Property QA_ENV_CONFIRMED = TRUE in your isolated QA project only.');
  }
}

function qa_requireProp_(props, key) {
  var val = String(props.getProperty(key) || '').trim();
  if (!val) throw new Error('Missing Script Property: ' + key);
  return val;
}

function qa_norm_(val) {
  return String(val || '').replace(/\s+/g, ' ').trim().toUpperCase();
}

function qa_parseDecimal_(val) {
  if (typeof val === 'number') {
    return isFinite(val) ? Math.round(val * 1e6) / 1e6 : 0;
  }
  var cleaned = String(val || '').replace(/,/g, '').trim();
  if (!cleaned) return 0;
  var n = parseFloat(cleaned);
  return isFinite(n) ? Math.round(n * 1e6) / 1e6 : 0;
}

function qa_buildCompositeKey_(loc, item, batch, lp) {
  return [qa_norm_(loc), qa_norm_(item), qa_norm_(batch), qa_norm_(lp)].join('|');
}

function qa_getOrCreateSubfolder_(parent, name) {
  var iter = parent.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return parent.createFolder(name);
}

function qa_moveFileToFolder_(fileId, folder) {
  var file = DriveApp.getFileById(fileId);
  file.moveTo(folder);
}

function qa_ensureSheetWithHeader_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return sheet;
}

function qa_ensureControlTabs_(ss) {
  qa_ensureSheetWithHeader_(ss, 'Config', QA_CONFIG_HEADERS_);
  qa_ensureSheetWithHeader_(ss, 'Raw_Audit_Log', QA_RAW_AUDIT_HEADERS_);
  qa_ensureSheetWithHeader_(ss, 'Cycle_Count', QA_CYCLE_COUNT_HEADERS_);
  qa_ensureSheetWithHeader_(ss, 'FileIndex', QA_FILE_INDEX_HEADERS_);
  var defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() === 0) {
    ss.deleteSheet(defaultSheet);
  }
}

function qa_ensureZoneFileTabs_(ss) {
  qa_ensureSheetWithHeader_(ss, 'Raw_Audit_Log', QA_RAW_AUDIT_HEADERS_);
  qa_ensureSheetWithHeader_(ss, 'Cycle_Count', QA_CYCLE_COUNT_HEADERS_);
  var defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() === 0) {
    ss.deleteSheet(defaultSheet);
  }
}

function qa_buildRouteFileCatalog_() {
  var list = [];
  var z1 = 'ABCDEFGHIJKLMNOPQ'.split('');
  var z2 = 'CDEFGHIJKLMNOPQR'.split('');
  var tw = 'ABCDEFGHIJKL'.split('');
  for (var i = 0; i < z1.length; i++) {
    list.push({ fileKey: 'Zone01_' + z1[i], folder: 'Zone 01', fileName: 'QA_Zone01_' + z1[i] });
  }
  for (var j = 0; j < z2.length; j++) {
    list.push({ fileKey: 'Zone02_' + z2[j], folder: 'Zone 02', fileName: 'QA_Zone02_' + z2[j] });
  }
  for (var k = 0; k < tw.length; k++) {
    list.push({ fileKey: 'Tower_' + tw[k], folder: 'Tower', fileName: 'QA_Tower_' + tw[k] });
  }
  list.push({ fileKey: 'AC1', folder: 'AC1', fileName: 'QA_AC1' });
  list.push({ fileKey: 'AC2', folder: 'AC2_Ground_Massed', fileName: 'QA_AC2' });
  list.push({ fileKey: 'Ground', folder: 'AC2_Ground_Massed', fileName: 'QA_Ground' });
  list.push({ fileKey: 'Massed', folder: 'AC2_Ground_Massed', fileName: 'QA_Massed' });
  list.push({ fileKey: 'Damaged_Expired_RTV', folder: 'Damaged_Expired_RTV', fileName: 'QA_Damaged_Expired_RTV' });
  list.push({ fileKey: 'Unmapped_Dock', folder: 'Unmapped_Dock', fileName: 'QA_Unmapped_Dock' });
  return list;
}

function qa_readFileIndex_(indexSheet) {
  var map = {};
  if (!indexSheet || indexSheet.getLastRow() <= 1) return map;
  var rows = indexSheet.getRange(2, 1, indexSheet.getLastRow() - 1, 4).getValues();
  for (var i = 0; i < rows.length; i++) {
    var key = String(rows[i][0] || '').trim();
    var id = String(rows[i][3] || '').trim();
    if (key && id) map[key] = id;
  }
  return map;
}

function qa_headerIdx_(headers, candidates) {
  var norm = headers.map(function (h) { return qa_norm_(h).replace(/[^A-Z0-9]/g, ''); });
  for (var c = 0; c < candidates.length; c++) {
    var want = qa_norm_(candidates[c]).replace(/[^A-Z0-9]/g, '');
    var idx = norm.indexOf(want);
    if (idx !== -1) return idx;
  }
  return -1;
}

function qa_loadZoneMap_(ssId, tabName) {
  var ss = SpreadsheetApp.openById(ssId);
  var sheet = ss.getSheetByName(tabName) || ss.getSheets()[0];
  if (!sheet || sheet.getLastRow() <= 1) return {};
  var values = sheet.getDataRange().getValues();
  var h = values[0];
  var locIdx = qa_headerIdx_(h, ['location', 'loc']);
  var zoneIdx = qa_headerIdx_(h, ['zone']);
  var aisleIdx = qa_headerIdx_(h, ['aisle']);
  var map = {};
  for (var i = 1; i < values.length; i++) {
    var loc = qa_norm_(locIdx >= 0 ? values[i][locIdx] : '');
    if (!loc) continue;
    map[loc] = {
      zone: String(zoneIdx >= 0 ? values[i][zoneIdx] : '').trim(),
      aisle: qa_norm_(aisleIdx >= 0 ? values[i][aisleIdx] : ''),
    };
  }
  return map;
}

function qa_routeForZone_(zoneRule) {
  if (!zoneRule) return 'Unmapped_Dock';
  var upperZone = String(zoneRule.zone || '').replace(/\s+/g, ' ').trim().toUpperCase();
  var aisle = qa_norm_(zoneRule.aisle);
  if (upperZone === 'ZONE 01' || upperZone === 'ZONE 1') return aisle ? 'Zone 01|' + aisle : 'Unmapped_Dock';
  if (upperZone === 'ZONE 02' || upperZone === 'ZONE 2') return aisle ? 'Zone 02|' + aisle : 'Unmapped_Dock';
  if (upperZone === 'TOWER') return aisle ? 'Tower|' + aisle : 'Unmapped_Dock';
  if (upperZone === 'AC1') return 'AC1';
  if (upperZone === 'AC2') return 'AC2';
  if (upperZone === 'GROUND') return 'Ground';
  if (upperZone === 'MASSED') return 'Massed';
  if (upperZone === 'DAMAGED' || upperZone === 'EXPIRED' || upperZone === 'RTV' || upperZone === 'D-GROUND') {
    return 'Damaged_Expired_RTV';
  }
  return 'Unmapped_Dock';
}

function qa_fileKeyForRoute_(routeKey) {
  if (!routeKey || routeKey === 'Unmapped_Dock') return 'Unmapped_Dock';
  if (routeKey.indexOf('Zone 01|') === 0) return 'Zone01_' + routeKey.split('|')[1];
  if (routeKey.indexOf('Zone 02|') === 0) return 'Zone02_' + routeKey.split('|')[1];
  if (routeKey.indexOf('Tower|') === 0) return 'Tower_' + routeKey.split('|')[1];
  return routeKey.replace(/\|/g, '_').replace(/\s+/g, '').replace(/[^A-Za-z0-9_-]/g, '');
}

function qa_loadAggregatedOnHand_(ssId, tabName) {
  var ss = SpreadsheetApp.openById(ssId);
  var sheet = (tabName && ss.getSheetByName(tabName)) || ss.getSheets()[0];
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var values = sheet.getDataRange().getValues();
  var h = values[0];
  var itemIdx = qa_headerIdx_(h, ['item number', 'itemnumber', 'item']);
  var nameIdx = qa_headerIdx_(h, ['product name', 'productname', 'description']);
  var whIdx = qa_headerIdx_(h, ['warehouse', 'wh']);
  var batchIdx = qa_headerIdx_(h, ['batch number', 'batchnumber', 'batch']);
  var locIdx = qa_headerIdx_(h, ['location', 'loc']);
  var statusIdx = qa_headerIdx_(h, ['inventory status', 'inventorystatus', 'status']);
  var lpIdx = qa_headerIdx_(h, ['license plate', 'licenseplate', 'lp']);
  var qtyIdx = qa_headerIdx_(h, ['physical inventory', 'physicalinventory', 'on-hand', 'onhand', 'qty']);

  var agg = {};
  var order = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    var loc = qa_norm_(locIdx >= 0 ? r[locIdx] : '');
    var item = qa_norm_(itemIdx >= 0 ? r[itemIdx] : '');
    if (!loc || !item) continue;
    var batch = qa_norm_(batchIdx >= 0 ? r[batchIdx] : '');
    var lp = qa_norm_(lpIdx >= 0 ? r[lpIdx] : '');
    var invStatus = String(statusIdx >= 0 ? r[statusIdx] : '').trim();
    var qty = qa_parseDecimal_(qtyIdx >= 0 ? r[qtyIdx] : 0);
    // Composite key preserves Location | Item | Batch | LP and aggregates decimal Physical inventory safely
    var seedKey = qa_buildCompositeKey_(loc, item, batch, lp) + '|' + qa_norm_(invStatus);
    if (!agg[seedKey]) {
      agg[seedKey] = {
        seedKey: seedKey,
        compositeKey: qa_buildCompositeKey_(loc, item, batch, lp),
        itemNumber: item,
        productName: String(nameIdx >= 0 ? r[nameIdx] : '').trim(),
        warehouse: String(whIdx >= 0 ? r[whIdx] : '').trim(),
        batchNumber: batch,
        location: loc,
        inventoryStatus: invStatus,
        licensePlate: lp,
        onHand: qty,
      };
      order.push(seedKey);
    } else {
      agg[seedKey].onHand = Math.round((agg[seedKey].onHand + qty) * 1e6) / 1e6;
    }
  }
  return order.map(function (k) { return agg[k]; });
}

function qa_readExistingCompositeKeys_(ccSheet) {
  var map = {};
  if (!ccSheet || ccSheet.getLastRow() <= 1) return map;
  var rows = ccSheet.getRange(2, 1, ccSheet.getLastRow() - 1, 7).getValues();
  for (var i = 0; i < rows.length; i++) {
    var seedKey =
      qa_buildCompositeKey_(rows[i][4], rows[i][0], rows[i][3], rows[i][6]) +
      '|' +
      qa_norm_(rows[i][5]);
    map[seedKey] = true;
  }
  return map;
}

function qa_buildCycleCountSeedRow_(rec) {
  var blanks = [];
  for (var i = 0; i < 21; i++) blanks.push('');
  return [
    rec.itemNumber,
    rec.productName,
    rec.warehouse,
    rec.batchNumber,
    rec.location,
    rec.inventoryStatus,
    rec.licensePlate,
    rec.onHand,
  ].concat(blanks, ['Uncounted', '', '', 'Uncounted', '', '', '']);
}
