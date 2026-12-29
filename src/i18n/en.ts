export const en = {
  // Common
  appName: 'Cycle Count',
  appSubtitle: 'Offline-First Warehouse PDA',
  offlineMode: 'Offline Mode',
  offlineBanner: 'Offline Mode — local data & queue active',
  authExpiredBadge: 'Session expired — counts kept PENDING. Reconnect to sync.',
  connectGoogle: 'Connect Google',
  noNetwork: 'No Network',
  connected: 'Connected',
  offline: 'Offline',
  back: 'Back',
  cancel: 'Cancel',
  close: 'Close',
  save: 'Save',
  delete: 'Delete',
  loading: 'Loading...',
  loadingSession: 'Loading session...',
  loadingView: 'Loading view...',
  syncing: 'Syncing...',
  install: 'Install',
  sheet: 'Sheet',
  device: 'Device',
  userLabel: 'User',
  roleAdmin: 'Admin',
  roleUser: 'User',
  active: 'Active',
  disabled: 'Disabled',
  all: 'All',

  // Navigation
  navCount: 'Count',
  navSync: 'Sync',
  navReconcile: 'Reconcile',
  navUsers: 'Users',
  navDrive: 'Drive',
  navExit: 'Exit',

  // Telemetry
  synced: 'Synced',
  pending: 'Pending',
  rejected: 'Rejected',

  // SignedOut
  connectWorkspace: 'Connect Google Workspace',
  connectWorkspaceDesc:
    'Sign in with your Google account to browse Drive spreadsheets, run offline counts in IndexedDB, and sync batches to Google Sheets.',
  signInWithGoogle: 'Sign in with Google',
  signingIn: 'Signing in...',
  continueOffline: 'Continue Offline (Local Data Ready)',
  freeArchitectureNote:
    '100% Free architecture (IndexedDB + Google Sheets). No spreadsheet is created or modified without your explicit confirmation.',
  signInCancelled:
    'Sign-in was cancelled or blocked. Please allow popups and try again.',

  // Login & Bootstrap
  employeeId: 'Employee ID',
  employeeIdPlaceholder: 'Enter ID / Code',
  pinLabel: 'PIN (4–6 digits)',
  pinPlaceholder: '4 to 6 digits',
  confirmPinLabel: 'Confirm PIN',
  confirmPinPlaceholder: 'Re-enter 4 to 6 digits',
  showPin: 'Show PIN',
  hidePin: 'Hide PIN',
  roundLabel: 'Round',
  fullCount: 'Full Count',
  locked: 'Locked',
  loginBtn: 'Login',
  linkSheetBtn: 'Link Google Sheet / Create QA Test Sheet',
  configRequiredTitle: 'No Authorized Users Configured',
  configRequiredDesc:
    'Random login is disabled. Link a spreadsheet containing Config users, or complete the one-time first Admin setup below.',
  bootstrapTitle: 'First-Time Admin Setup',
  bootstrapDesc:
    'Create the first Admin account in Config (4–6 digit PIN, stored only as a salted SHA-256 hash). This screen locks automatically once created.',
  createFirstAdminBtn: 'Create First Admin',
  creatingAdmin: 'Creating Admin...',
  bootstrapNeedGoogle:
    'Connect Google and link a spreadsheet (or configure an Apps Script /exec URL) before creating the first Admin.',

  // Auth errors
  errEnterEmpId: 'Enter your Employee ID.',
  errInvalidPinFormat: 'PIN must be 4 to 6 digits only (numbers 0–9).',
  errPinMismatch: 'PIN and confirmation do not match.',
  errNoConfigUsers:
    'No authorized users are loaded from Config. Link a sheet or create the first Admin first.',
  errRoundLocked: 'Round {round} is locked. Select another round.',
  errInvalidCreds: 'Invalid Employee ID or PIN ({left} attempts left).',
  errAccountDisabled: 'This account is disabled. Contact your Admin.',
  errLockoutWait: 'Too many failed attempts. Wait {secs}s.',
  errLockoutStarted: '5 failed attempts. Locked for 60 seconds.',

  // Zones / Aisles / Locations / Items
  selectZone: 'Select Zone',
  selectAisle: 'Select Aisle',
  selectLocation: 'Select Location',
  locationItems: 'Location Items',
  searchZonePlaceholder: 'Search Zone or Scan Location...',
  searchAislePlaceholder: 'Search Aisle...',
  searchLocationPlaceholder: 'Search Location / Scan...',
  scanItemPlaceholder: 'Scan item or type barcode...',
  openAnyLocation: 'Open / Scan Any Location (incl. Unmapped)',
  finishLocation: 'Finish Location',
  finishLocationHint: 'Marks location done & attempts auto-sync if online',
  addItem: 'Add Item',
  emptyLocation: 'Empty Location',
  zeroItem: 'Zero Item',
  counted: 'Counted',
  notCounted: 'Not Counted',
  noExpectedItems: 'No Expected Items Here',
  pendingSyncBanner: '{count} Pending Count(s) — Open Sync Queue',

  // Sync Queue
  syncQueueTitle: 'Offline Sync & Queue',
  syncNow: 'Sync Now',
  autoSyncOn: 'Auto-Sync active (1.5s debounce)',
  autoSyncPausedAuth: 'Auto-Sync paused — reconnect Google to resume',
  autoSyncBackingOff: 'Retrying auto-sync in {secs}s...',
  requeueRouteMismatch: 'Re-queue Route Mismatch ({count})',
  noMatchingRecords: 'No matching records',

  // Users Management (Admin)
  usersTitle: 'User Management',
  usersSubtitle: 'Config Source of Truth (Salted SHA-256)',
  usersSourceLabel: 'Write Backend',
  usersSourceGas: 'Apps Script /exec',
  usersSourceSheets: 'Direct Sheets API (QA)',
  usersGasPlaceholder: 'https://script.google.com/macros/s/.../exec',
  usersSaveUrl: 'Save URL',
  usersAdminPinConfirm: 'Admin PIN (required for Apps Script actions)',
  usersAdminPinNote:
    'Used in memory only for this request and never saved anywhere.',
  usersCreateTitle: 'Create New User',
  usersCreateBtn: 'Create User',
  usersRefreshBtn: 'Refresh from Config',
  usersEmpty: 'No users in Config yet.',
  usersChangePin: 'Change PIN',
  usersNewPinTitle: 'Change PIN for {id}',
  usersUpdatePinBtn: 'Update PIN',
  usersEnable: 'Enable',
  usersDisable: 'Disable',
  usersMakeAdmin: 'Make Admin',
  usersMakeUser: 'Make User',
  usersDeleteTitle: 'Delete User {id}?',
  usersDeleteDesc:
    'Removes this account from the authoritative Config sheet and updates the local cache.',
  usersCannotDeleteSelf: 'You cannot delete your own active account.',
  usersCannotDisableSelf: 'You cannot disable your own active account.',
  usersCannotRemoveLastAdmin: 'At least one active Admin must remain.',
  usersDuplicateId: 'Employee ID already exists.',
  usersUpdated: 'Config updated successfully.',
  usersNoSheetWarning:
    'Link a Google Sheet (with Config tab) or set an Apps Script /exec URL to manage users.',
  usersQaWarning:
    'Direct Sheets API mode is intended for isolated QA spreadsheets. Use Apps Script /exec for production security.',
  usersCount: '{count} user(s)',
  usersSelfBadge: 'You',

  // Language
  languageLabel: 'Language',
  langArabic: 'العربية',
  langEnglish: 'English',

  // Exit confirm
  exitPendingTitle: 'Sign Out with Pending Counts?',
  exitPendingDesc:
    'You have {count} unsynced Pending count(s). They remain safely stored in IndexedDB on this device until you reconnect and sync.',
  signOut: 'Sign Out',

  // Admin Guard
  adminOnlyNotice: 'Admin permission is required for that screen.',

  // QA Provisioning Wizard
  qaWizardTitle: 'QA Setup & Seeding Wizard (51 + Control)',
  qaWizardSubtitle:
    'Creates all 51 route files + QA_CycleCount_Control inside your isolated QA folder and seeds On-Hand in 300-key batches.',
  qaWizardFolderLabel: 'Target QA Folder ID or URL',
  qaWizardZoneLabel: 'Zone Source Spreadsheet ID or URL',
  qaWizardZoneTabLabel: 'Zone Tab Name',
  qaWizardOnHandLabel: 'On-Hand Source Spreadsheet ID or URL',
  qaWizardOnHandTabLabel: 'On-Hand Tab Name',
  qaWizardVersionLabel: 'Seed Version',
  qaWizardPickFromDrive: 'Use selected Drive sheet',
  qaWizardVerifyBtn: '1. Verify QA Folder & Sources',
  qaWizardCreateBtn: '2. Create 51 Route Files + Control',
  qaWizardResumeCreateBtn: 'Resume Setup ({cursor}/51)',
  qaWizardSeedBtn: '3. Seed On-Hand (300/batch)',
  qaWizardResumeSeedBtn: 'Resume Seeding ({cursor}/{total})',
  qaWizardPauseBtn: 'Pause',
  qaWizardLinkControlBtn: '4. Link QA Control Sheet Now',
  qaWizardResetLocalBtn: 'Reset Local Cursor',
  qaWizardSetupDone: 'CC_SETUP_DONE = TRUE (51 + Control ready)',
  qaWizardSeedDone: 'CC_SEED_DONE_VERSION = {version}',
  qaWizardNeedAuth:
    'Connect Google (with Drive & Sheets access) to run the QA Setup Wizard. Reconnect if you granted access before this upgrade.',
  qaWizardBackupNote:
    'Backup option: apps-script/Phase4_QaSetupAndSeed.gs + Phase4_ConfigUsers.gs remain available with the same structure and folder ID.',
  qaWizardStatBatches: 'Batches',
  qaWizardStatInserted: 'Inserted',
  qaWizardStatSkipped: 'Dup Skipped',
  qaWizardStatUnmapped: 'Unmapped_Dock',
  qaWizardConfirmCreateTitle: 'Create 52 Spreadsheets in QA Folder?',
  qaWizardConfirmCreateDesc:
    'Creates the isolated folder tree (Zone 01, Zone 02, Tower, AC1, AC2_Ground_Massed, Damaged_Expired_RTV, Unmapped_Dock) inside this folder only. Existing files are reused without duplication.',
  qaWizardConfirmSeedTitle: 'Seed On-Hand into QA Files?',
  qaWizardConfirmSeedDesc:
    'Reads existing QA On-Hand and Zone sheets and appends unique (Location, Item, Batch, LP, InventoryStatus) rows in 300-key batches with decimal precision.',
  qaWizardConfirmResetTitle: 'Reset Local Wizard Progress?',
  qaWizardConfirmResetDesc:
    'Clears only the local cursor counters on this device. No Google Drive folders or spreadsheets are deleted.',

  // PIN-Only PDA Mode (no Google account)
  pinOnlyToggle: 'No Google account on this device? Login with Employee ID + PIN',
  pinOnlyTitle: 'Warehouse PDA Mode (PIN Only)',
  pinOnlyDesc:
    'Paste the Apps Script Web App (/exec) link once. After that, operators only need their Employee ID + PIN — no Google account required.',
  pinOnlyConnectBtn: 'Verify & Open PIN Login',
  pinOnlyChecking: 'Checking link...',
  pinOnlyInvalidUrl:
    'Invalid link. Must start with https://script.google.com/ and include /exec',
  pinOnlyBanner: 'Connected via Apps Script (PIN-only — no Google account)',
  pinOnlySyncHint: 'Re-enter Employee ID + PIN to sync pending counts.',
  pinOnlyAutoSyncLabel: 'Auto-Sync active via Apps Script (PIN verified in memory)',
  pinOnlySyncBtnLabel: 'Enter PIN to Sync',
  pinOnlyLoginNeeded: 'Please log in with your Employee ID and PIN first to sync.',
  pinOnlyChangeServer: 'Change Server',
  pdaShareLinkTitle: 'Direct PDA Link (No Google Account)',
  pdaShareLinkDesc:
    'Open this link once on any warehouse PDA. It saves the server link and opens Employee ID + PIN login directly.',
  pdaShareLinkCopy: 'Copy Link',
  pdaShareLinkCopied: 'Copied!',

  // Shared Data Publish & Auto-Load (Admin)
  sharedDataTitle: 'Publish / Loading Data (All Devices)',
  sharedDataDesc:
    'Admin-only: uploads Zone, On-Hand, Master, and QA setup progress (51/51) as compact chunks to Google Drive so every phone and PDA auto-downloads the latest version on login.',
  sharedDataVersionLabel: 'Active Version',
  sharedDataNotSynced: 'Not published / synced yet',
  sharedDataPublishBtn: 'Loading / Publish Data to All Devices',
  sharedDataPublishing: 'Publishing data...',
  sharedDataPullBtn: 'Pull Latest Data Now',
  sharedDataPulling: 'Downloading data...',
  sharedDataNeedGoogle:
    'Connect Google and link the Control Sheet (QA_CycleCount_Control) to publish data to all devices.',
  sharedDataNeedCatalog:
    'Import at least one CSV file (Zone / On-Hand / Master) on this device before publishing.',
  sharedDataConfirmTitle: 'Publish Data to All Devices?',
  sharedDataConfirmDesc:
    'Uploads compact snapshots of Zone, On-Hand, Master, and QA setup status to _AppSharedData in Google Drive and updates Data_Manifest in your Control Sheet. Phones and PDAs will auto-download it on next login.',
  sharedDataPublishedNotice: 'Published {version} to Drive — all devices will auto-update on login.',
  sharedDataPulledNotice: 'Shared data updated to {version}.',
  sharedDataUpToDate: 'This device already has the latest data ({version}).',
  sharedDataNoPublished: 'No shared data snapshot has been published yet.',
  sharedDataAutoUpdating: 'Loading shared data ({version})...',

  // Zero-Google Default Sync & Admin 51-Sheet Wipe
  pinOnlyPrimaryBtn: 'Login with Employee ID + PIN',
  pinOnlyDirectNote:
    'Server connected automatically — no Google account needed on this device.',
  googleAdminOptionalBtn: 'Admin Setup: Sign in with Google',
  wipeCardTitle: 'Reset / Clear 51 Route Sheets',
  wipeCardDesc:
    'Admin-only: clears distributed data across all 51 route spreadsheets in safe batches of 10 via Apps Script. Cannot be undone.',
  wipeModeCountsTitle: 'Reset Counts Only (Recommended)',
  wipeModeCountsDesc:
    'Clears Raw_Audit_Log rows and resets counted/variance columns (R0..R20 & summary) while keeping seeded On-hand items and headers.',
  wipeModeAllTitle: 'Full Row Wipe (Clean Slate)',
  wipeModeAllDesc:
    'Clears all data rows in both Raw_Audit_Log and Cycle_Count across the 51 sheets (keeps header row 1 only).',
  wipeIncludeControl: 'Also clear Control Sheet (QA_CycleCount_Control)',
  wipeIncludeLocalQueue: 'Also clear local queue on this device',
  wipeAdminPinLabel: 'Admin PIN (required to verify server-side)',
  wipeConfirmLabel: 'Type DELETE to unlock wipe button',
  wipeConfirmMismatch: 'Please type DELETE exactly to confirm.',
  wipeNeedAdminPin: 'Enter a valid 4-6 digit Admin PIN first.',
  wipeNeedGasUrl: 'Apps Script Web App URL is not configured.',
  wipeStartBtn: 'Clear 51 Route Sheets',
  wipePauseBtn: 'Pause',
  wipeResumeBtn: 'Resume ({done}/{total})',
  wipeResetCursorBtn: 'Reset progress cursor',
  wipeProgressLabel: 'Cleared {done} / {total} sheets',
  wipePausedNotice: 'Paused at {done}/{total}. Click Resume to continue.',
  wipeSuccessNotice: 'Done! Cleared {cleared}/{total} route sheets cleanly.',
  wipeDoneWithErrors: 'Finished: {cleared}/{total} cleared, {errors} sheet error(s).',
  wipeFailedGeneric: 'Failed to clear distributed data. Verify Apps Script is updated to latest version.',
  locationLockedTitle: 'Location Already Counted',
  locationLockedUserDesc:
    '{location} was already counted in {round} and cannot be reopened or edited. Any edits are handled in the Recheck round.',
  okClose: 'OK — Close',
  allLocationsCountedMsg: 'All locations in this selection have been counted for this round.',
} as const;

export type TranslationKey = keyof typeof en;
