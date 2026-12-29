import type { TranslationKey } from './en';

export const ar: Record<TranslationKey, string> = {
  // عام
  appName: 'جرد المخزون',
  appSubtitle: 'نظام الجرد الميداني دون اتصال',
  offlineMode: 'وضع دون اتصال',
  offlineBanner: 'وضع دون اتصال — البيانات والطابور المحليان يعملان',
  authExpiredBadge:
    'انتهت صلاحية الجلسة — السجلات محفوظة في الانتظار (PENDING). أعد الربط للمزامنة.',
  connectGoogle: 'ربط Google',
  noNetwork: 'لا توجد شبكة',
  connected: 'متصل',
  offline: 'غير متصل',
  back: 'رجوع',
  cancel: 'إلغاء',
  close: 'إغلاق',
  save: 'حفظ',
  delete: 'حذف',
  loading: 'جارٍ التحميل...',
  loadingSession: 'جارٍ تحميل الجلسة...',
  loadingView: 'جارٍ فتح الشاشة...',
  syncing: 'جارٍ المزامنة...',
  install: 'تثبيت',
  sheet: 'الشيت',
  device: 'الجهاز',
  userLabel: 'المستخدم',
  roleAdmin: 'مدير',
  roleUser: 'مستخدم',
  active: 'مفعّل',
  disabled: 'معطّل',
  all: 'الكل',

  // التنقّل
  navCount: 'الجرد',
  navSync: 'المزامنة',
  navReconcile: 'التسوية',
  navUsers: 'المستخدمون',
  navDrive: 'الإعدادات',
  navExit: 'خروج',

  // المؤشرات
  synced: 'متزامن',
  pending: 'معلّق',
  rejected: 'مرفوض',

  // شاشة ربط Google
  connectWorkspace: 'ربط حساب Google Workspace',
  connectWorkspaceDesc:
    'سجّل الدخول بحساب Google لتصفّح جداول Drive وتنفيذ الجرد دون اتصال في IndexedDB ومزامنة الدفعات إلى Google Sheets.',
  signInWithGoogle: 'تسجيل الدخول بحساب Google',
  signingIn: 'جارٍ تسجيل الدخول...',
  continueOffline: 'المتابعة دون اتصال (البيانات المحلية جاهزة)',
  freeArchitectureNote:
    'بنية مجانية بالكامل (IndexedDB + Google Sheets). لا يُنشأ أو يُعدّل أي جدول دون تأكيد صريح منك.',
  signInCancelled:
    'تم إلغاء تسجيل الدخول أو حظره. يرجى السماح بالنوافذ المنبثقة والمحاولة مجددًا.',

  // الدخول والإعداد الأولي
  employeeId: 'رمز الموظف',
  employeeIdPlaceholder: 'أدخل رمز الموظف',
  pinLabel: 'الرمز السري PIN (4–6 أرقام)',
  pinPlaceholder: 'من 4 إلى 6 أرقام فقط',
  confirmPinLabel: 'تأكيد الرمز السري',
  confirmPinPlaceholder: 'أعد إدخال الأرقام (4–6)',
  showPin: 'إظهار الرمز السري',
  hidePin: 'إخفاء الرمز السري',
  roundLabel: 'الجولة',
  fullCount: 'جرد كامل',
  locked: 'مقفلة',
  loginBtn: 'تسجيل الدخول',
  linkSheetBtn: 'ربط Google Sheet / إنشاء شيت QA معزول',
  configRequiredTitle: 'لا يوجد مستخدمون معتمدون في Config',
  configRequiredDesc:
    'تم إيقاف الدخول العشوائي. اربط جدولًا يحتوي على قائمة المستخدمين أو أكمل إعداد المدير الأول أدناه.',
  bootstrapTitle: 'إعداد المدير الأول (لمرة واحدة)',
  bootstrapDesc:
    'أنشئ أول حساب مدير في شيت Config (برمز سري 4–6 أرقام يُحفظ كتشفير Salted SHA-256 فقط). تُقفل هذه الشاشة تلقائيًا فور الإنشاء.',
  createFirstAdminBtn: 'إنشاء المدير الأول',
  creatingAdmin: 'جارٍ إنشاء المدير...',
  bootstrapNeedGoogle:
    'اربط Google واختر جدولًا (أو أدخل رابط Apps Script /exec) قبل إنشاء المدير الأول.',

  // أخطاء المصادقة
  errEnterEmpId: 'يرجى إدخال رمز الموظف.',
  errInvalidPinFormat: 'الرمز السري يجب أن يتكون من 4 إلى 6 أرقام فقط (0–9).',
  errPinMismatch: 'الرمز السري وتأكيده غير متطابقين.',
  errNoConfigUsers:
    'لم تُحمّل قائمة مستخدمين معتمدة من Config. اربط شيتًا أو أنشئ المدير الأول أولًا.',
  errRoundLocked: 'الجولة {round} مقفلة. يرجى اختيار جولة أخرى.',
  errInvalidCreds: 'رمز الموظف أو الرمز السري غير صحيح (تبقى {left} محاولات).',
  errAccountDisabled: 'هذا الحساب معطّل. يرجى التواصل مع المدير.',
  errLockoutWait: 'محاولات فاشلة كثيرة. يرجى الانتظار {secs} ثانية.',
  errLockoutStarted: '5 محاولات فاشلة. تم قفل المحاولة لمدة 60 ثانية.',

  // المناطق والممرات والمواقع والأصناف
  selectZone: 'اختر المنطقة',
  selectAisle: 'اختر الممر',
  selectLocation: 'اختر الموقع',
  locationItems: 'أصناف الموقع',
  searchZonePlaceholder: 'ابحث عن منطقة أو امسح موقعًا...',
  searchAislePlaceholder: 'ابحث عن ممر...',
  searchLocationPlaceholder: 'ابحث عن موقع أو امسحه...',
  scanItemPlaceholder: 'امسح الصنف أو أدخل الباركود...',
  openAnyLocation: 'فتح / مسح أي موقع (بما فيها غير المصنّفة)',
  finishLocation: 'إنهاء الموقع',
  finishLocationHint: 'يعيدك للمواقع ويطلق المزامنة تلقائيًا عند توفر اتصال',
  addItem: 'إضافة صنف',
  emptyLocation: 'موقع فارغ',
  zeroItem: 'تصفير الصنف',
  counted: 'تم الجرد',
  notCounted: 'لم يُجرد',
  noExpectedItems: 'لا توجد أصناف متوقعة هنا',
  pendingSyncBanner: '{count} حركة معلّقة — افتح طابور المزامنة',

  // طابور المزامنة
  syncQueueTitle: 'المزامنة والطابور المحلي',
  syncNow: 'مزامنة الآن',
  autoSyncOn: 'المزامنة التلقائية مفعّلة (انتظار 1.5 ثانية)',
  autoSyncPausedAuth: 'توقفت المزامنة التلقائية — أعد ربط Google للاستئناف',
  autoSyncBackingOff: 'إعادة المحاولة التلقائية بعد {secs} ثانية...',
  requeueRouteMismatch: 'إعادة جدولة Route Mismatch ({count})',
  noMatchingRecords: 'لا توجد سجلات مطابقة',

  // إدارة المستخدمين
  usersTitle: 'إدارة المستخدمين',
  usersSubtitle: 'المصدر المعتمد: Config (Salted SHA-256)',
  usersSourceLabel: 'جهة الحفظ المعتمدة',
  usersSourceGas: 'Apps Script /exec',
  usersSourceSheets: 'Sheets API مباشرة (QA)',
  usersGasPlaceholder: 'https://script.google.com/macros/s/.../exec',
  usersSaveUrl: 'حفظ الرابط',
  usersAdminPinConfirm: 'الرمز السري للمدير (مطلوب لعمليات Apps Script)',
  usersAdminPinNote: 'يُستخدم في الذاكرة لهذه العملية فقط ولا يُخزّن أبدًا.',
  usersCreateTitle: 'إنشاء مستخدم جديد',
  usersCreateBtn: 'إنشاء المستخدم',
  usersRefreshBtn: 'تحديث من Config',
  usersEmpty: 'لا يوجد مستخدمون في Config بعد.',
  usersChangePin: 'تغيير الرمز',
  usersNewPinTitle: 'تغيير الرمز السري للمستخدم {id}',
  usersUpdatePinBtn: 'تحديث الرمز',
  usersEnable: 'تفعيل',
  usersDisable: 'تعطيل',
  usersMakeAdmin: 'ترقية إلى مدير',
  usersMakeUser: 'تحويل إلى مستخدم',
  usersDeleteTitle: 'حذف المستخدم {id}؟',
  usersDeleteDesc:
    'سيُحذف هذا الحساب من شيت Config المعتمد وتُحدَّث النسخة المحلية على الجهاز.',
  usersCannotDeleteSelf: 'لا يمكنك حذف حسابك النشط الحالي.',
  usersCannotDisableSelf: 'لا يمكنك تعطيل حسابك النشط الحالي.',
  usersCannotRemoveLastAdmin: 'يجب بقاء مدير واحد مفعّل على الأقل.',
  usersDuplicateId: 'رمز الموظف موجود بالفعل.',
  usersUpdated: 'تم تحديث شيت Config بنجاح.',
  usersNoSheetWarning:
    'اربط جدول Google (يحتوي تبويب Config) أو أدخل رابط Apps Script /exec لإدارة المستخدمين.',
  usersQaWarning:
    'وضع Sheets API المباشر مخصّص لشيت QA المعزول فقط. استخدم Apps Script /exec لحماية الإنتاج.',
  usersCount: '{count} مستخدم',
  usersSelfBadge: 'أنت',

  // اللغة
  languageLabel: 'اللغة',
  langArabic: 'العربية',
  langEnglish: 'English',

  // تأكيد الخروج
  exitPendingTitle: 'تسجيل الخروج مع وجود حركات معلّقة؟',
  exitPendingDesc:
    'لديك {count} حركة غير متزامنة (PENDING). ستبقى محفوظة بأمان في IndexedDB على هذا الجهاز حتى تعيد الربط وتتم المزامنة.',
  signOut: 'تسجيل الخروج',

  // حماية صلاحيات المدير
  adminOnlyNotice: 'تتطلب هذه الشاشة صلاحية مدير.',

  // معالج إنشاء وزرع بيئة QA
  qaWizardTitle: 'معالج تهيئة وزرع QA (51 ملف + التحكم)',
  qaWizardSubtitle:
    'ينشئ ملفات المسار الـ 51 + ملف التحكم QA_CycleCount_Control داخل مجلد QA المعزول فقط، ويزرع بيانات On-Hand على دفعات (300 مفتاح/دفعة).',
  qaWizardFolderLabel: 'معرّف أو رابط مجلد QA المستهدف',
  qaWizardZoneLabel: 'معرّف أو رابط شيت Zone المصدر',
  qaWizardZoneTabLabel: 'اسم تاب Zone',
  qaWizardOnHandLabel: 'معرّف أو رابط شيت On-Hand المصدر',
  qaWizardOnHandTabLabel: 'اسم تاب On-Hand',
  qaWizardVersionLabel: 'وسم إصدار الزرع',
  qaWizardPickFromDrive: 'استخدام الشيت المحدد من Drive',
  qaWizardVerifyBtn: '1. التحقق من مجلد QA والمصادر',
  qaWizardCreateBtn: '2. إنشاء 51 ملف مسار + التحكم',
  qaWizardResumeCreateBtn: 'استكمال الإنشاء ({cursor}/51)',
  qaWizardSeedBtn: '3. زرع On-Hand (300/دفعة)',
  qaWizardResumeSeedBtn: 'استكمال الزرع ({cursor}/{total})',
  qaWizardPauseBtn: 'إيقاف مؤقت',
  qaWizardLinkControlBtn: '4. ربط ملف التحكم QA الآن',
  qaWizardResetLocalBtn: 'تصفير المؤشر المحلي',
  qaWizardSetupDone: 'CC_SETUP_DONE = TRUE (51 ملف + التحكم جاهز)',
  qaWizardSeedDone: 'CC_SEED_DONE_VERSION = {version}',
  qaWizardNeedAuth:
    'اربط حساب Google (بصلاحية Drive وSheets) لتشغيل معالج QA. إذا كنت متصلًا قبل هذه الترقية فأعد تسجيل الدخول لمنح الصلاحية الجديدة.',
  qaWizardBackupNote:
    'خيار احتياطي: يظل ملفا apps-script/Phase4_QaSetupAndSeed.gs وPhase4_ConfigUsers.gs جاهزين بنفس الهيكل ونفس معرّف المجلد.',
  qaWizardStatBatches: 'الدفعات',
  qaWizardStatInserted: 'المضاف',
  qaWizardStatSkipped: 'المكرر المتجاهَل',
  qaWizardStatUnmapped: 'Unmapped_Dock',
  qaWizardConfirmCreateTitle: 'إنشاء 52 شيتًا داخل مجلد QA؟',
  qaWizardConfirmCreateDesc:
    'سيُنشئ شجرة المجلدات (Zone 01, Zone 02, Tower, AC1, AC2_Ground_Massed, Damaged_Expired_RTV, Unmapped_Dock) داخل هذا المجلد فقط. أي ملف موجود مسبقًا يُعاد استخدامه دون تكرار.',
  qaWizardConfirmSeedTitle: 'زرع بيانات On-Hand في شيتات QA؟',
  qaWizardConfirmSeedDesc:
    'يقرأ شيتي Zone وOn-Hand ويضيف الصفوف الفريدة وفق (Location, Item, Batch, LP, InventoryStatus) على دفعات 300 مفتاح مع الحفاظ على الكسور العشرية.',
  qaWizardConfirmResetTitle: 'تصفير مؤشر المعالج المحلي؟',
  qaWizardConfirmResetDesc:
    'يعيد ضبط عدادات التقدم على هذا الجهاز فقط دون حذف أي مجلد أو شيت من Google Drive.',

  // وضع أجهزة PDA بدون حساب Google
  pinOnlyToggle: 'لا يوجد حساب Google على هذا الجهاز؟ الدخول برمز الموظف وPIN',
  pinOnlyTitle: 'وضع أجهزة المستودع (PIN فقط)',
  pinOnlyDesc:
    'ألصق رابط Apps Script Web App (/exec) مرة واحدة فقط. بعدها يدخل الموظف برمز الموظف وPIN دون الحاجة لأي حساب Google.',
  pinOnlyConnectBtn: 'التحقق وفتح دخول PIN',
  pinOnlyChecking: 'جارٍ التحقق من الرابط...',
  pinOnlyInvalidUrl:
    'الرابط غير صالح. يجب أن يبدأ بـ https://script.google.com/ وينتهي بـ /exec',
  pinOnlyBanner: 'متصل عبر Apps Script (PIN فقط — بدون حساب Google)',
  pinOnlySyncHint: 'أعد إدخال رمز الموظف وPIN لمزامنة الحركات المعلّقة.',
  pinOnlyAutoSyncLabel: 'المزامنة التلقائية مفعّلة عبر Apps Script (PIN في الذاكرة فقط)',
  pinOnlySyncBtnLabel: 'أدخل PIN للمزامنة',
  pinOnlyLoginNeeded: 'سجّل الدخول برمز الموظف وPIN أولًا لإتمام المزامنة.',
  pinOnlyChangeServer: 'تغيير الرابط',
  pdaShareLinkTitle: 'رابط مباشر لأجهزة PDA (بدون حساب Google)',
  pdaShareLinkDesc:
    'افتح هذا الرابط مرة واحدة على أي جهاز PDA. يحفظ رابط الخادم ويفتح شاشة رمز الموظف وPIN مباشرة.',
  pdaShareLinkCopy: 'نسخ الرابط',
  pdaShareLinkCopied: 'تم النسخ!',

  // نشر وتحميل الداتا المشتركة لكل الأجهزة (للأدمن)
  sharedDataTitle: 'تحميل ونشر الداتا (لكل الأجهزة)',
  sharedDataDesc:
    'للأدمن فقط: يرفع ملفات Zone وOn-Hand وMaster وحالة التوزيع (51/51) كنسخة مضغوطة ومقسّمة على Google Drive، بحيث يسحبها كل موبايل وجهاز PDA تلقائيًا عند تسجيل الدخول.',
  sharedDataVersionLabel: 'الإصدار النشط',
  sharedDataNotSynced: 'لم يُنشر أو يُسحَب إصدار بعد',
  sharedDataPublishBtn: 'تحميل / نشر الداتا لكل الأجهزة',
  sharedDataPublishing: 'جارٍ رفع ونشر الداتا...',
  sharedDataPullBtn: 'سحب آخر إصدار الآن',
  sharedDataPulling: 'جارٍ تحميل الداتا...',
  sharedDataNeedGoogle:
    'اربط حساب Google وملف التحكم (QA_CycleCount_Control) لنشر الداتا لكل الأجهزة.',
  sharedDataNeedCatalog:
    'استورد ملف CSV واحدًا على الأقل (Zone / On-Hand / Master) على هذا الجهاز قبل النشر.',
  sharedDataConfirmTitle: 'نشر الداتا لكل الأجهزة؟',
  sharedDataConfirmDesc:
    'سيُرفع ملف مضغوط لبيانات Zone وOn-Hand وMaster وحالة التوزيع إلى مجلد _AppSharedData على Google Drive ويُحدَّث تبويب Data_Manifest في ملف التحكم. كل موبايل/PDA سيسحب التحديث تلقائيًا عند الدخول.',
  sharedDataPublishedNotice: 'تم نشر الإصدار {version} بنجاح — كل الأجهزة ستُحدَّث تلقائيًا عند الدخول.',
  sharedDataPulledNotice: 'تم تحديث بيانات الجهاز إلى الإصدار {version}.',
  sharedDataUpToDate: 'هذا الجهاز يحتوي بالفعل على أحدث إصدار ({version}).',
  sharedDataNoPublished: 'لا توجد نسخة بيانات منشورة بعد على Google Drive.',
  sharedDataAutoUpdating: 'جارٍ تحميل الداتا المشتركة ({version})...',

  // المزامنة المباشرة بدون حساب Google ومسح الـ 51 شيت (للأدمن)
  pinOnlyPrimaryBtn: 'الدخول برمز الموظف وPIN (بدون Google)',
  pinOnlyDirectNote:
    'الخادم مربوط تلقائيًا — لا تحتاج أي حساب Google على هذا الجهاز للمزامنة.',
  googleAdminOptionalBtn: 'إعدادات الأدمن: ربط حساب Google',
  wipeCardTitle: 'مسح / تصفير بيانات الـ 51 شيت',
  wipeCardDesc:
    'للأدمن فقط: يمسح البيانات الموزّعة في جميع شيتات التوزيع الـ 51 على دفعات آمنة (10 ملفات في كل دفعة) عبر Apps Script. العملية غير قابلة للتراجع.',
  wipeModeCountsTitle: 'تصفير حركات الجرد فقط (موصى به)',
  wipeModeCountsDesc:
    'يمسح صفوف Raw_Audit_Log ويصفّر أعمدة العد والفروقات (R0..R20 والملخص) مع إبقاء العناوين وأرصدة البداية On-hand جاهزة لجرد جديد.',
  wipeModeAllTitle: 'مسح جميع الصفوف بالكامل',
  wipeModeAllDesc:
    'يمسح كل صفوف البيانات داخل Raw_Audit_Log وCycle_Count في الـ 51 شيت مع إبقاء صف العناوين فقط.',
  wipeIncludeControl: 'مسح شيت التحكم الرئيسي أيضاً (QA_CycleCount_Control)',
  wipeIncludeLocalQueue: 'مسح الطابور المحلي على هذا الجهاز أيضاً',
  wipeAdminPinLabel: 'رمز PIN الخاص بالأدمن (للتحقق على الخادم)',
  wipeConfirmLabel: 'اكتب كلمة DELETE لتفعيل زر المسح',
  wipeConfirmMismatch: 'اكتب كلمة DELETE بالضبط للتأكيد.',
  wipeNeedAdminPin: 'أدخل رمز PIN صحيح (4–6 أرقام) لحساب الأدمن.',
  wipeNeedGasUrl: 'رابط Apps Script غير مضبوط.',
  wipeStartBtn: 'مسح بيانات الـ 51 شيت',
  wipePauseBtn: 'إيقاف مؤقت',
  wipeResumeBtn: 'متابعة ({done}/{total})',
  wipeResetCursorBtn: 'إعادة ضبط المؤشر',
  wipeProgressLabel: 'تم مسح {done} / {total} شيت',
  wipePausedNotice: 'تم الإيقاف مؤقتًا عند {done}/{total}. اضغط متابعة للإكمال.',
  wipeSuccessNotice: 'تم بنجاح! مسح {cleared}/{total} شيت توزيع.',
  wipeDoneWithErrors: 'انتهى: تم مسح {cleared}/{total}، وحدث {errors} خطأ.',
  wipeFailedGeneric: 'فشل مسح البيانات الموزّعة. تأكد من تحديث ونشر آخر نسخة من Apps Script.',
  locationLockedTitle: 'الموقع تم جرده بالفعل',
  locationLockedUserDesc:
    'تم جرد الموقع {location} بالفعل في الجولة {round} ولا يمكن فتحه أو تعديله. أي تعديل يتم في جولة إعادة الجرد (Recheck).',
  okClose: 'حسناً — إغلاق',
  allLocationsCountedMsg: 'تم جرد جميع المواقع في هذا القسم لهذه الجولة.',
};
