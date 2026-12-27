import {
  BarChart3,
  Database,
  LogOut,
  RefreshCw,
  ScanBarcode,
  Users,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { User } from 'firebase/auth';
import { useI18n } from './i18n';
import {
  type AppRouteTab,
  type BootstrapSnapshot,
  type CatalogStats,
  type ConfigOperator,
  type ConfirmDialogState,
  type CycleCountRow,
  type LocalCountEntry,
  type RawAuditRecord,
  type SpreadsheetMapping,
  type SyncBatchResult,
  type UserRole,
  type ZoneRouteRule,
} from './types';
import {
  FirebaseAuthConfigurationError,
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/auth';
import {
  appendSheetRows,
  AuthExpiredError,
  bootstrapFromSpreadsheet,
  createIsolatedTestSpreadsheet,
  cycleCountRowsToSheetValues,
  overwriteSheetValues,
} from './lib/googleApi';
import {
  clearLocalCounts,
  deleteLocalCount,
  findZoneRuleInDb,
  getAllLocalCounts,
  getBootstrapSnapshot,
  getCatalogStats,
  putLocalCount,
  putLocalCountsBulk,
  saveBootstrapSnapshot,
} from './lib/offlineDb';
import {
  buildCompositeKey,
  generateClientRecordId,
  normalizeKeyPart,
} from './lib/crypto';
import {
  fileKeyForRoute,
  findZone,
  routeForZone,
  syncBatchToSheet,
} from './lib/syncEngine';
import {
  readPersistedLockedRounds,
  writePersistedLockedRounds,
} from './lib/lockedRounds';
import {
  bootstrapAdminViaGas,
  bootstrapFirstAdminDirect,
  isValidGasExecUrl,
  readGasUsersUrl,
} from './lib/userService';
import { ConfirmModal } from './components/ConfirmModal';
import { CountEntryView } from './components/CountEntryView';
import { SignedOutView } from './components/SignedOutView';

const SyncQueueView = lazy(() =>
  import('./components/SyncQueueView').then((m) => ({
    default: m.SyncQueueView,
  }))
);
const ReconcileView = lazy(() =>
  import('./components/ReconcileView').then((m) => ({
    default: m.ReconcileView,
  }))
);
const SettingsDriveView = lazy(() =>
  import('./components/SettingsDriveView').then((m) => ({
    default: m.SettingsDriveView,
  }))
);
const UsersView = lazy(() =>
  import('./components/UsersView').then((m) => ({
    default: m.UsersView,
  }))
);

const BACKOFF_DELAYS_MS = [5_000, 15_000, 45_000] as const;
const RECONNECT_DEBOUNCE_MS = 1_500;

export default function App() {
  const { t } = useI18n();

  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isHydratingDb, setIsHydratingDb] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [offlineModeAccepted, setOfflineModeAccepted] = useState(false);
  const [explicitSignedOut, setExplicitSignedOut] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppRouteTab>('count');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Offline-first local state
  const [localCounts, setLocalCounts] = useState<LocalCountEntry[]>([]);
  const [mapping, setMapping] = useState<SpreadsheetMapping | null>(null);
  const [operators, setOperators] = useState<ConfigOperator[]>([]);
  const [zones, setZones] = useState<ZoneRouteRule[]>([]);
  const [expectedKeys, setExpectedKeys] = useState<string[]>([]);
  const [cycleCountRows, setCycleCountRows] = useState<CycleCountRow[]>([]);
  const [rawAuditRows, setRawAuditRows] = useState<RawAuditRecord[]>([]);
  const [catalogStats, setCatalogStats] = useState<CatalogStats>({
    master: null,
    onHand: null,
    zone: null,
  });
  const [verifiedOperator, setVerifiedOperator] = useState<string | null>(null);
  const [verifiedRole, setVerifiedRole] = useState<UserRole | null>(null);
  const [activeRound, setActiveRound] = useState<string>('R0');

  const [isSyncing, setIsSyncing] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<SyncBatchResult | null>(
    null
  );
  const [autoSyncStatus, setAutoSyncStatus] = useState<{
    kind: 'active' | 'paused_auth' | 'backoff';
    secs?: number;
  }>({ kind: 'active' });

  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(
    null
  );

  // Auto-sync concurrency guard, debounce timer, exponential backoff & auth-expiry pause
  const syncInFlightRef = useRef(false);
  const autoSyncTimerRef = useRef<number | null>(null);
  const backoffAttemptRef = useRef(0);
  const authExpiredPauseRef = useRef(false);

  // Latest-state refs so debounced timers never read stale closures
  const isOnlineRef = useRef(isOnline);
  const tokenRef = useRef(token);
  const mappingRef = useRef(mapping);
  const localCountsRef = useRef(localCounts);
  const zonesRef = useRef(zones);
  const expectedKeysRef = useRef(expectedKeys);
  const catalogStatsRef = useRef(catalogStats);
  const rawAuditRowsRef = useRef(rawAuditRows);
  const operatorsRef = useRef(operators);
  const cycleCountRowsRef = useRef(cycleCountRows);

  useEffect(() => {
    isOnlineRef.current = isOnline;
    tokenRef.current = token;
    mappingRef.current = mapping;
    localCountsRef.current = localCounts;
    zonesRef.current = zones;
    expectedKeysRef.current = expectedKeys;
    catalogStatsRef.current = catalogStats;
    rawAuditRowsRef.current = rawAuditRows;
    operatorsRef.current = operators;
    cycleCountRowsRef.current = cycleCountRows;
  }, [
    isOnline,
    token,
    mapping,
    localCounts,
    zones,
    expectedKeys,
    catalogStats,
    rawAuditRows,
    operators,
    cycleCountRows,
  ]);

  const clearAutoSyncTimer = useCallback(() => {
    if (autoSyncTimerRef.current !== null) {
      window.clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearAutoSyncTimer, [clearAutoSyncTimer]);

  const showNotice = useCallback((type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const handleAuthError = useCallback(
    (err: unknown) => {
      if (err instanceof AuthExpiredError) {
        clearAccessToken();
        setToken(null);
        tokenRef.current = null;
        setNeedsAuth(true);
        setOfflineModeAccepted(true);
        setAuthNotice(err.message);
        authExpiredPauseRef.current = true;
        clearAutoSyncTimer();
        setAutoSyncStatus({ kind: 'paused_auth' });
        showNotice('error', t('authExpiredBadge'));
        return true;
      }
      return false;
    },
    [clearAutoSyncTimer, showNotice, t]
  );

  // Strict role-based route guard
  useEffect(() => {
    if (
      verifiedOperator &&
      verifiedRole === 'USER' &&
      (activeTab === 'reconcile' ||
        activeTab === 'users' ||
        activeTab === 'settings')
    ) {
      setActiveTab('count');
      showNotice('error', t('adminOnlyNotice'));
    } else if (activeTab === 'users' && (!verifiedOperator || verifiedRole !== 'ADMIN')) {
      setActiveTab('count');
    }
  }, [activeTab, showNotice, t, verifiedOperator, verifiedRole]);

  // Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        tokenRef.current = accessToken;
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        if (accessToken) {
          authExpiredPauseRef.current = false;
          backoffAttemptRef.current = 0;
          setAutoSyncStatus({ kind: 'active' });
        }
      },
      () => {
        setUser(null);
        setToken(null);
        tokenRef.current = null;
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  // Online / offline status listener
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      isOnlineRef.current = true;
    };
    const onOffline = () => {
      setIsOnline(false);
      isOnlineRef.current = false;
      clearAutoSyncTimer();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [clearAutoSyncTimer]);

  const refreshCatalogStats = useCallback(async () => {
    try {
      const stats = await getCatalogStats();
      setCatalogStats(stats);
    } catch {
      // Ignore catalog stats read failure
    }
  }, []);

  // Hydrate offline IndexedDB data
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [counts, snap, stats] = await Promise.all([
          getAllLocalCounts(),
          getBootstrapSnapshot(),
          getCatalogStats(),
        ]);
        if (!mounted) return;
        setLocalCounts(counts);
        setCatalogStats(stats);
        if (snap) {
          const persistedLocks = readPersistedLockedRounds(
            snap.mapping.spreadsheetId
          );
          setMapping(
            persistedLocks !== null
              ? { ...snap.mapping, lockedRounds: persistedLocks }
              : snap.mapping
          );
          setOperators(snap.operators);
          setZones(snap.zones);
          setExpectedKeys(snap.expectedKeys);
          setCycleCountRows(snap.cycleCountRows);
          setRawAuditRows(snap.rawAuditRows);
        }
      } catch {
        // Ignore initial IndexedDB errors gracefully.
      } finally {
        if (mounted) setIsHydratingDb(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const persistSnapshot = useCallback(async (next: BootstrapSnapshot) => {
    setMapping(next.mapping);
    setOperators(next.operators);
    setZones(next.zones);
    setExpectedKeys(next.expectedKeys);
    setCycleCountRows(next.cycleCountRows);
    setRawAuditRows(next.rawAuditRows);
    mappingRef.current = next.mapping;
    operatorsRef.current = next.operators;
    zonesRef.current = next.zones;
    expectedKeysRef.current = next.expectedKeys;
    cycleCountRowsRef.current = next.cycleCountRows;
    rawAuditRowsRef.current = next.rawAuditRows;
    await saveBootstrapSnapshot(next);
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        tokenRef.current = result.accessToken;
        setNeedsAuth(false);
        setExplicitSignedOut(false);
        authExpiredPauseRef.current = false;
        backoffAttemptRef.current = 0;
        setAutoSyncStatus({ kind: 'active' });
      }
    } catch (error) {
      setAuthNotice(
        error instanceof FirebaseAuthConfigurationError
          ? error.message
          : t('signInCancelled')
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const requestConfirm = useCallback(
    (dialog: Omit<ConfirmDialogState, 'open'>) => {
      setConfirmState({ ...dialog, open: true });
    },
    []
  );

  const performLogout = async () => {
    clearAutoSyncTimer();
    backoffAttemptRef.current = 0;
    await logout();
    setVerifiedOperator(null);
    setVerifiedRole(null);
    setActiveTab('count');
    setToken(null);
    tokenRef.current = null;
    setUser(null);
    setNeedsAuth(true);
    setOfflineModeAccepted(false);
    setExplicitSignedOut(true);
  };

  const handleLogoutClick = () => {
    const pendingTotal = localCounts.filter((c) => c.status === 'PENDING').length;
    if (pendingTotal > 0) {
      requestConfirm({
        title: t('exitPendingTitle'),
        description: t('exitPendingDesc', { count: pendingTotal }),
        confirmLabel: t('signOut').toUpperCase(),
        variant: 'danger',
        onConfirm: performLogout,
      });
      return;
    }
    void performLogout();
  };

  const handleOperatorVerified = useCallback(
    (employeeId: string | null, role?: UserRole | null) => {
      setVerifiedOperator(employeeId);
      const nextRole = employeeId ? role ?? 'USER' : null;
      setVerifiedRole(nextRole);
      if (nextRole === 'USER') {
        setActiveTab((prev) =>
          prev === 'reconcile' || prev === 'users' || prev === 'settings'
            ? 'count'
            : prev
        );
      }
    },
    []
  );

  const handleOperatorsUpdated = useCallback(
    async (next: ConfigOperator[]) => {
      setOperators(next);
      operatorsRef.current = next;
      const curMapping = mappingRef.current;
      if (curMapping) {
        await saveBootstrapSnapshot({
          key: 'current',
          mapping: curMapping,
          operators: next,
          zones: zonesRef.current,
          expectedKeys: expectedKeysRef.current,
          cycleCountRows: cycleCountRowsRef.current,
          rawAuditRows: rawAuditRowsRef.current,
          updatedAt: new Date().toISOString(),
        });
      }
    },
    []
  );

  const handleBootstrapFirstAdmin = useCallback(
    async (employeeId: string, pin: string) => {
      const normId = normalizeKeyPart(employeeId);
      const gasUrl = readGasUsersUrl();
      if (isOnlineRef.current && isValidGasExecUrl(gasUrl)) {
        const res = await bootstrapAdminViaGas(gasUrl, normId, pin);
        if (!res.ok) {
          throw new Error(res.error || 'Failed to create first Admin.');
        }
        const nextOps: ConfigOperator[] = [
          {
            employeeId: normId,
            pinSha256: 'SERVER_MANAGED',
            active: true,
            role: 'ADMIN',
          },
        ];
        await handleOperatorsUpdated(nextOps);
        setVerifiedOperator(normId);
        setVerifiedRole('ADMIN');
        showNotice('success', t('usersUpdated'));
        return;
      }

      if (tokenRef.current && mappingRef.current) {
        const nextOps = await bootstrapFirstAdminDirect(
          tokenRef.current,
          mappingRef.current,
          normId,
          pin
        );
        await handleOperatorsUpdated(nextOps);
        setVerifiedOperator(normId);
        setVerifiedRole('ADMIN');
        showNotice('success', t('usersUpdated'));
        return;
      }

      throw new Error(t('bootstrapNeedGoogle'));
    },
    [handleOperatorsUpdated, showNotice, t]
  );

  const handleSaveLocalCount = async (entry: LocalCountEntry) => {
    await putLocalCount(entry);
    setLocalCounts((prev) => {
      const next = [entry, ...prev];
      localCountsRef.current = next;
      return next;
    });
  };

  const handleAddSyntheticTestBatch = async (entries: LocalCountEntry[]) => {
    await putLocalCountsBulk(entries);
    const updated = await getAllLocalCounts();
    setLocalCounts(updated);
    showNotice('success', `Added ${entries.length} QA test moves to local queue.`);
  };

  const handleResetForDuplicateTest = async (clientRecordId: string) => {
    const existing = localCounts.find((c) => c.clientRecordId === clientRecordId);
    if (!existing) return;
    const reset: LocalCountEntry = {
      ...existing,
      status: 'PENDING',
      rejectionReason: undefined,
    };
    await putLocalCount(reset);
    setLocalCounts((prev) =>
      prev.map((c) => (c.clientRecordId === clientRecordId ? reset : c))
    );
  };

  const handleRequeueEntry = async (
    oldId: string,
    updated: LocalCountEntry
  ) => {
    const matched =
      findZone(updated.location, zones) ??
      (catalogStats.zone?.uniqueCount
        ? await findZoneRuleInDb(updated.location)
        : null);
    const nextRouteKey = routeForZone(matched);
    const nextFileKey = fileKeyForRoute(nextRouteKey);
    const normalizedEntry: LocalCountEntry = {
      ...updated,
      routeKey: nextRouteKey,
      fileKey: nextFileKey,
      compositeKey: buildCompositeKey(
        updated.location,
        updated.itemNumber,
        updated.batchNumber,
        updated.licensePlate
      ),
    };
    await deleteLocalCount(oldId);
    await putLocalCount(normalizedEntry);
    const refreshed = await getAllLocalCounts();
    setLocalCounts(refreshed);
    showNotice('success', 'Move updated and returned to Pending queue.');
  };

  const handleRequeueRouteMismatches = async () => {
    const targets = localCounts.filter(
      (c) =>
        c.status === 'REJECTED' &&
        (c.rejectionReason ?? '').trim().toLowerCase() === 'route mismatch'
    );
    if (targets.length === 0) return;

    const hasZoneCat = Boolean(catalogStats.zone?.uniqueCount);
    const nowIso = new Date().toISOString();
    const replacements: LocalCountEntry[] = [];

    for (const old of targets) {
      const matched =
        findZone(old.location, zones) ??
        (hasZoneCat ? await findZoneRuleInDb(old.location) : null);
      const nextRouteKey = routeForZone(matched);
      const nextFileKey = fileKeyForRoute(nextRouteKey);
      await deleteLocalCount(old.clientRecordId);
      replacements.push({
        ...old,
        clientRecordId: generateClientRecordId('CC-FIX'),
        routeKey: nextRouteKey,
        fileKey: nextFileKey,
        compositeKey: buildCompositeKey(
          old.location,
          old.itemNumber,
          old.batchNumber,
          old.licensePlate
        ),
        clientTimestamp: nowIso,
        status: 'PENDING',
        rejectionReason: undefined,
        syncedAt: undefined,
      });
    }

    await putLocalCountsBulk(replacements);
    const refreshed = await getAllLocalCounts();
    setLocalCounts(refreshed);
    showNotice(
      'success',
      `Re-queued ${replacements.length} Route mismatch move(s) to Pending.`
    );
  };

  const handleDeleteEntry = async (clientRecordId: string) => {
    await deleteLocalCount(clientRecordId);
    setLocalCounts((prev) =>
      prev.filter((c) => c.clientRecordId !== clientRecordId)
    );
  };

  const handleClearAllEntries = async () => {
    await clearLocalCounts();
    setLocalCounts([]);
    setLastSyncResult(null);
    showNotice('success', 'Local IndexedDB queue cleared.');
  };

  const handleSelectMappingAndBootstrap = async (
    nextMapping: SpreadsheetMapping
  ) => {
    if (!token) return;
    setIsRefreshing(true);
    try {
      const data = await bootstrapFromSpreadsheet(token, nextMapping);
      const persistedLocks =
        nextMapping.lockedRounds.length > 0
          ? nextMapping.lockedRounds
          : readPersistedLockedRounds(nextMapping.spreadsheetId) ?? [];
      const resolvedMapping: SpreadsheetMapping = {
        ...nextMapping,
        lockedRounds: persistedLocks,
        lastBootstrappedAt: new Date().toISOString(),
      };
      const snapshot: BootstrapSnapshot = {
        key: 'current',
        mapping: resolvedMapping,
        operators: data.operators,
        zones: data.zones,
        expectedKeys: data.expectedKeys,
        cycleCountRows: data.cycleCountRows,
        rawAuditRows: data.rawAuditRows,
        updatedAt: new Date().toISOString(),
      };
      await persistSnapshot(snapshot);
      showNotice(
        'success',
        `Loaded "${nextMapping.spreadsheetName}": ${data.zones.length} locations, ${data.operators.length} operators.`
      );
    } catch (err) {
      if (!handleAuthError(err)) {
        showNotice(
          'error',
          err instanceof Error ? err.message : 'Failed to bootstrap Google Sheets.'
        );
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleCreateIsolatedTestSheet = async (
    title: string,
    initialOperator?: { employeeId: string; pinSha256: string }
  ) => {
    if (!token) return;
    try {
      const created = await createIsolatedTestSpreadsheet(
        token,
        title,
        initialOperator
      );
      const newMapping: SpreadsheetMapping = {
        spreadsheetId: created.spreadsheetId,
        spreadsheetName: created.title,
        configTab: 'Config',
        zoneTab: 'Test_Zone',
        rawAuditTab: 'Raw_Audit_Log',
        cycleCountTab: 'Cycle_Count',
        dataVersion: 'qa-v1',
        lockedRounds: [],
        lastBootstrappedAt: new Date().toISOString(),
      };
      await handleSelectMappingAndBootstrap(newMapping);
      showNotice('success', `Created & linked QA sheet "${created.title}".`);
    } catch (err) {
      if (!handleAuthError(err)) {
        showNotice(
          'error',
          err instanceof Error ? err.message : 'Failed to create QA sheet.'
        );
      }
    }
  };

  const handleSyncPendingBatch = useCallback(
    async (
      entries: LocalCountEntry[],
      opts?: { silent?: boolean }
    ): Promise<SyncBatchResult | null> => {
      const activeToken = tokenRef.current;
      const activeMapping = mappingRef.current;
      if (!activeToken || !activeMapping || entries.length === 0) return null;
      if (syncInFlightRef.current) return null;

      syncInFlightRef.current = true;
      setIsSyncing(true);
      try {
        const result = await syncBatchToSheet({
          accessToken: activeToken,
          mapping: activeMapping,
          entries,
          zones: zonesRef.current,
          expectedKeys: expectedKeysRef.current,
          hasZoneCatalog: Boolean(catalogStatsRef.current.zone?.uniqueCount),
          hasOnHandCatalog: Boolean(catalogStatsRef.current.onHand?.uniqueCount),
        });

        const nowIso = new Date().toISOString();
        const acceptedSet = new Set(result.accepted);
        const duplicateSet = new Set(result.duplicate);
        const rejectedMap = new Map(result.rejected.map((r) => [r.id, r.reason]));

        const updatedLocal: LocalCountEntry[] = [];
        for (const entry of entries) {
          if (acceptedSet.has(entry.clientRecordId)) {
            updatedLocal.push({
              ...entry,
              status: 'ACCEPTED',
              rejectionReason: undefined,
              syncedAt: nowIso,
            });
          } else if (duplicateSet.has(entry.clientRecordId)) {
            updatedLocal.push({
              ...entry,
              status: 'DUPLICATE',
              rejectionReason: 'Duplicate ClientRecordId ignored',
              syncedAt: nowIso,
            });
          } else if (rejectedMap.has(entry.clientRecordId)) {
            updatedLocal.push({
              ...entry,
              status: 'REJECTED',
              rejectionReason: rejectedMap.get(entry.clientRecordId),
              syncedAt: nowIso,
            });
          }
        }

        await putLocalCountsBulk(updatedLocal);
        const refreshedLocal = await getAllLocalCounts();
        setLocalCounts(refreshedLocal);
        localCountsRef.current = refreshedLocal;
        setLastSyncResult(result);

        // Merge newly appended audit records locally instead of re-downloading all 4 tabs
        if (result.appendedRecords && result.appendedRecords.length > 0) {
          const curAudit = rawAuditRowsRef.current;
          const existingIds = new Set(curAudit.map((r) => r.clientRecordId));
          const newRecords = result.appendedRecords.filter(
            (r) => !existingIds.has(r.clientRecordId)
          );
          if (newRecords.length > 0) {
            const mergedRawAudit = [...curAudit, ...newRecords];
            await persistSnapshot({
              key: 'current',
              mapping: activeMapping,
              operators: operatorsRef.current,
              zones: zonesRef.current,
              expectedKeys: expectedKeysRef.current,
              cycleCountRows: cycleCountRowsRef.current,
              rawAuditRows: mergedRawAudit,
              updatedAt: nowIso,
            });
          }
        }

        backoffAttemptRef.current = 0;
        setAutoSyncStatus({ kind: 'active' });
        if (!opts?.silent || result.accepted.length > 0 || result.rejected.length > 0) {
          const routedSuffix =
            result.routedFiles && result.routedFiles.length > 0
              ? ` · routed=${result.routedFiles.join(',')}`
              : '';
          if (result.routeErrors && result.routeErrors.length > 0) {
            showNotice(
              'error',
              `Synced to Control, but zone routing failed for ${result.routeErrors
                .map((e) => `${e.fileKey}: ${e.reason}`)
                .join('; ')}`
            );
          } else {
            showNotice(
              'success',
              `Sync complete: accepted=${result.accepted.length} · dup=${result.duplicate.length} · rejected=${result.rejected.length}${routedSuffix}`
            );
          }
        }
        return result;
      } catch (err) {
        if (!handleAuthError(err)) {
          if (!opts?.silent) {
            showNotice(
              'error',
              err instanceof Error ? err.message : 'Batch sync failed.'
            );
          }
          // Schedule exponential backoff retry (5s -> 15s -> 45s) on transient errors
          if (backoffAttemptRef.current < BACKOFF_DELAYS_MS.length) {
            const delayMs = BACKOFF_DELAYS_MS[backoffAttemptRef.current];
            backoffAttemptRef.current += 1;
            setAutoSyncStatus({
              kind: 'backoff',
              secs: Math.round(delayMs / 1000),
            });
            clearAutoSyncTimer();
            autoSyncTimerRef.current = window.setTimeout(() => {
              autoSyncTimerRef.current = null;
              if (
                isOnlineRef.current &&
                tokenRef.current &&
                mappingRef.current &&
                !authExpiredPauseRef.current &&
                !syncInFlightRef.current
              ) {
                const pendingNow = localCountsRef.current.filter(
                  (c) => c.status === 'PENDING'
                );
                if (pendingNow.length > 0) {
                  void handleSyncPendingBatch(pendingNow, { silent: true });
                }
              }
            }, delayMs);
          }
        }
        return null;
      } finally {
        syncInFlightRef.current = false;
        setIsSyncing(false);
      }
    },
    [clearAutoSyncTimer, handleAuthError, persistSnapshot, showNotice]
  );

  const scheduleAutoSync = useCallback(
    (reason: 'reconnect' | 'location_complete') => {
      if (
        !isOnlineRef.current ||
        !tokenRef.current ||
        !mappingRef.current ||
        authExpiredPauseRef.current ||
        syncInFlightRef.current
      ) {
        return;
      }
      const pendingNow = localCountsRef.current.filter(
        (c) => c.status === 'PENDING'
      );
      if (pendingNow.length === 0) return;

      clearAutoSyncTimer();
      const delayMs = reason === 'location_complete' ? 300 : RECONNECT_DEBOUNCE_MS;
      autoSyncTimerRef.current = window.setTimeout(() => {
        autoSyncTimerRef.current = null;
        if (
          !isOnlineRef.current ||
          !tokenRef.current ||
          !mappingRef.current ||
          authExpiredPauseRef.current ||
          syncInFlightRef.current
        ) {
          return;
        }
        const latestPending = localCountsRef.current.filter(
          (c) => c.status === 'PENDING'
        );
        if (latestPending.length > 0) {
          void handleSyncPendingBatch(latestPending, { silent: true });
        }
      }, delayMs);
    },
    [clearAutoSyncTimer, handleSyncPendingBatch]
  );

  // Auto-Sync on network reconnect & foreground resume (debounced 1.5s, mutex-protected)
  useEffect(() => {
    const onOnlineTrigger = () => {
      scheduleAutoSync('reconnect');
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        scheduleAutoSync('reconnect');
      }
    };
    window.addEventListener('online', onOnlineTrigger);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('online', onOnlineTrigger);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [scheduleAutoSync]);

  const handleLocationComplete = useCallback(() => {
    scheduleAutoSync('location_complete');
  }, [scheduleAutoSync]);

  const handleRefreshFromSheet = async () => {
    if (!mapping) return;
    await handleSelectMappingAndBootstrap(mapping);
  };

  const handleWriteReconciledToSheet = async (rows: CycleCountRow[]) => {
    if (!token || !mapping) return;
    try {
      const sheetValues = cycleCountRowsToSheetValues(rows);
      await overwriteSheetValues(
        token,
        mapping.spreadsheetId,
        mapping.cycleCountTab,
        sheetValues
      );
      await persistSnapshot({
        key: 'current',
        mapping: {
          ...mapping,
          lastBootstrappedAt: new Date().toISOString(),
        },
        operators,
        zones,
        expectedKeys: rows.map((r) => r.compositeKey),
        cycleCountRows: rows,
        rawAuditRows,
        updatedAt: new Date().toISOString(),
      });
      showNotice(
        'success',
        `Updated ${mapping.cycleCountTab} with ${rows.length} rows.`
      );
    } catch (err) {
      if (!handleAuthError(err)) {
        showNotice(
          'error',
          err instanceof Error ? err.message : 'Failed to update Cycle_Count.'
        );
      }
    }
  };

  // Preserve exact hash format (supports Salted s256$... hashes) and write 4-column schema with USER role
  const handleAddOperatorToConfig = async (
    employeeId: string,
    pinSha256: string
  ) => {
    if (!token || !mapping) return;
    try {
      await appendSheetRows(token, mapping.spreadsheetId, mapping.configTab, [
        [employeeId, pinSha256, 'TRUE', 'USER'],
      ]);
      await handleSelectMappingAndBootstrap(mapping);
      showNotice('success', `Added operator ${employeeId} to Config.`);
    } catch (err) {
      if (!handleAuthError(err)) {
        showNotice(
          'error',
          err instanceof Error ? err.message : 'Failed to add operator.'
        );
      }
    }
  };

  const handleUpdateLockedRounds = async (lockedRounds: string[]) => {
    if (!mapping) return;
    writePersistedLockedRounds(mapping.spreadsheetId, lockedRounds);
    const nextMapping: SpreadsheetMapping = { ...mapping, lockedRounds };
    await persistSnapshot({
      key: 'current',
      mapping: nextMapping,
      operators,
      zones,
      expectedKeys,
      cycleCountRows,
      rawAuditRows,
      updatedAt: new Date().toISOString(),
    });
    showNotice(
      'success',
      lockedRounds.length > 0
        ? `Locked rounds (this device): ${lockedRounds.join(', ')}`
        : 'All rounds unlocked on this device.'
    );
  };

  const autoSyncLabel = useMemo(() => {
    if (autoSyncStatus.kind === 'paused_auth' || !token) {
      return t('autoSyncPausedAuth');
    }
    if (autoSyncStatus.kind === 'backoff' && autoSyncStatus.secs) {
      return t('autoSyncBackingOff', { secs: autoSyncStatus.secs });
    }
    return t('autoSyncOn');
  }, [autoSyncStatus, t, token]);

  const navItems = useMemo(() => {
    if (verifiedOperator && verifiedRole === 'USER') {
      return [
        { id: 'count' as AppRouteTab, label: t('navCount'), icon: ScanBarcode },
        { id: 'queue' as AppRouteTab, label: t('navSync'), icon: RefreshCw },
      ];
    }
    if (verifiedOperator && verifiedRole === 'ADMIN') {
      return [
        { id: 'count' as AppRouteTab, label: t('navCount'), icon: ScanBarcode },
        { id: 'queue' as AppRouteTab, label: t('navSync'), icon: RefreshCw },
        {
          id: 'reconcile' as AppRouteTab,
          label: t('navReconcile'),
          icon: BarChart3,
        },
        { id: 'users' as AppRouteTab, label: t('navUsers'), icon: Users },
        { id: 'settings' as AppRouteTab, label: t('navDrive'), icon: Database },
      ];
    }
    // Not signed into Config yet: allow login/bootstrap + offline queue + initial Drive linking
    return [
      { id: 'count' as AppRouteTab, label: t('navCount'), icon: ScanBarcode },
      { id: 'queue' as AppRouteTab, label: t('navSync'), icon: RefreshCw },
      { id: 'settings' as AppRouteTab, label: t('navDrive'), icon: Database },
    ];
  }, [t, verifiedOperator, verifiedRole]);

  const hasLocalData =
    localCounts.length > 0 ||
    mapping !== null ||
    Boolean(catalogStats.master || catalogStats.onHand || catalogStats.zone);

  if (isCheckingAuth || isHydratingDb) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#183457] text-sm font-semibold text-white">
        {t('loadingSession')}
      </div>
    );
  }

  const canEnterOffline = hasLocalData && !explicitSignedOut;
  if (needsAuth && !offlineModeAccepted && !canEnterOffline) {
    return (
      <SignedOutView
        onSignIn={handleLogin}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        canContinueOffline={hasLocalData}
        onContinueOffline={() => {
          setExplicitSignedOut(false);
          setOfflineModeAccepted(true);
        }}
      />
    );
  }

  const pendingCount = localCounts.filter((c) => c.status === 'PENDING').length;
  const acceptedCount = localCounts.filter((c) => c.status === 'ACCEPTED').length;
  const rejectedCount = localCounts.filter((c) => c.status === 'REJECTED').length;

  const canBootstrapAdmin = Boolean(
    (token && mapping) || (isOnline && isValidGasExecUrl(readGasUsersUrl()))
  );

  const isWideTab = activeTab === 'reconcile' || activeTab === 'users';
  const navGridCols =
    navItems.length === 2
      ? 'grid-cols-3'
      : navItems.length === 3
        ? 'grid-cols-4'
        : 'grid-cols-6';

  return (
    <div className="flex min-h-screen flex-col items-center bg-[#dfe5ed] sm:py-4">
      {/* Main PDA Frame — edge-to-edge on mobile, crisp centered industrial column on desktop */}
      <div
        className={`flex min-h-screen w-full flex-col overflow-hidden bg-[#eef2f6] sm:min-h-[calc(100vh-2rem)] sm:rounded-xl sm:border sm:border-[#c6d0de] sm:shadow-xl ${
          isWideTab ? 'sm:max-w-5xl' : 'sm:max-w-[460px]'
        }`}
      >
        {/* Non-blocking Offline / Auth-Expired Reconnect Bar */}
        {(!token || autoSyncStatus.kind === 'paused_auth') && (
          <div className="flex items-center justify-between gap-2 border-b border-amber-300 bg-[#fef3c7] px-3 py-1.5 text-[11px] font-semibold text-[#92400e]">
            <span className="truncate">
              {autoSyncStatus.kind === 'paused_auth'
                ? t('authExpiredBadge')
                : t('offlineBanner')}
            </span>
            <button
              type="button"
              onClick={handleLogin}
              disabled={!isOnline || isLoggingIn}
              className="shrink-0 rounded bg-[#183457] px-2.5 py-1 text-[10px] font-bold uppercase text-white disabled:opacity-50"
            >
              {isLoggingIn
                ? '...'
                : isOnline
                  ? t('connectGoogle')
                  : t('noNetwork')}
            </button>
          </div>
        )}

        {/* Notice Banner */}
        {notice && (
          <div
            role="status"
            className={`px-3.5 py-2 text-xs font-bold ${
              notice.type === 'success'
                ? 'bg-[#dcfce7] text-[#15803d]'
                : 'bg-[#fee2e2] text-[#dc2626]'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Active View Content */}
        <div className="flex flex-1 flex-col">
          {activeTab === 'count' && (
            <CountEntryView
              mapping={mapping}
              operators={operators}
              zones={zones}
              cycleCountRows={cycleCountRows}
              expectedKeys={expectedKeys}
              catalogStats={catalogStats}
              localCounts={localCounts}
              verifiedOperator={verifiedOperator}
              verifiedRole={verifiedRole}
              activeRound={activeRound}
              isOnline={isOnline}
              canBootstrapAdmin={canBootstrapAdmin}
              syncedCount={acceptedCount}
              pendingCount={pendingCount}
              rejectedCount={rejectedCount}
              onRoundChange={setActiveRound}
              onOperatorVerified={handleOperatorVerified}
              onBootstrapFirstAdmin={handleBootstrapFirstAdmin}
              onLocationComplete={handleLocationComplete}
              onSaveLocalCount={handleSaveLocalCount}
              requestConfirm={requestConfirm}
              onGoToSettings={() => setActiveTab('settings')}
              onGoToQueue={() => setActiveTab('queue')}
            />
          )}

          {activeTab === 'queue' && (
            <Suspense
              fallback={
                <div className="flex flex-1 items-center justify-center p-8 text-xs font-semibold text-[#475569]">
                  {t('loadingView')}
                </div>
              }
            >
              <SyncQueueView
                localCounts={localCounts}
                mapping={mapping}
                verifiedOperator={verifiedOperator}
                isOnline={isOnline}
                hasGoogleAuth={Boolean(token)}
                onConnectGoogle={handleLogin}
                isSyncing={isSyncing}
                autoSyncLabel={autoSyncLabel}
                lastSyncResult={lastSyncResult}
                onSyncPendingBatch={(entries) => handleSyncPendingBatch(entries)}
                onAddSyntheticTestBatch={handleAddSyntheticTestBatch}
                onResetForDuplicateTest={handleResetForDuplicateTest}
                onRequeueEntry={handleRequeueEntry}
                onRequeueRouteMismatches={handleRequeueRouteMismatches}
                onDeleteEntry={handleDeleteEntry}
                onClearAllEntries={handleClearAllEntries}
                requestConfirm={requestConfirm}
                onGoToSettings={() => setActiveTab('settings')}
                onBackToCount={() => setActiveTab('count')}
              />
            </Suspense>
          )}

          {activeTab === 'reconcile' && verifiedRole === 'ADMIN' && (
            <Suspense
              fallback={
                <div className="flex flex-1 items-center justify-center p-8 text-xs font-semibold text-[#475569]">
                  {t('loadingView')}
                </div>
              }
            >
              <ReconcileView
                mapping={mapping}
                cycleCountRows={cycleCountRows}
                rawAuditRows={rawAuditRows}
                localCounts={localCounts}
                verifiedOperator={verifiedOperator}
                isOnline={isOnline}
                hasGoogleAuth={Boolean(token)}
                onConnectGoogle={handleLogin}
                isRefreshing={isRefreshing}
                onRefreshFromSheet={handleRefreshFromSheet}
                onWriteReconciledToSheet={handleWriteReconciledToSheet}
                requestConfirm={requestConfirm}
                onGoToSettings={() => setActiveTab('settings')}
                onBackToCount={() => setActiveTab('count')}
              />
            </Suspense>
          )}

          {activeTab === 'users' &&
            verifiedOperator &&
            verifiedRole === 'ADMIN' && (
              <Suspense
                fallback={
                  <div className="flex flex-1 items-center justify-center p-8 text-xs font-semibold text-[#475569]">
                    {t('loadingView')}
                  </div>
                }
              >
                <UsersView
                  accessToken={token}
                  mapping={mapping}
                  operators={operators}
                  currentEmployeeId={verifiedOperator}
                  isOnline={isOnline}
                  onOperatorsUpdated={handleOperatorsUpdated}
                  onRefreshFromSheet={handleRefreshFromSheet}
                  onAuthError={handleAuthError}
                  requestConfirm={requestConfirm}
                  onBackToCount={() => setActiveTab('count')}
                />
              </Suspense>
            )}

          {activeTab === 'settings' && verifiedRole !== 'USER' && (
            <Suspense
              fallback={
                <div className="flex flex-1 items-center justify-center p-8 text-xs font-semibold text-[#475569]">
                  {t('loadingView')}
                </div>
              }
            >
              <SettingsDriveView
                accessToken={token}
                onConnectGoogle={handleLogin}
                mapping={mapping}
                operators={operators}
                zoneCount={catalogStats.zone?.uniqueCount ?? zones.length}
                expectedCount={
                  catalogStats.onHand?.uniqueCount ?? expectedKeys.length
                }
                verifiedOperator={verifiedOperator}
                isOnline={isOnline}
                catalogStats={catalogStats}
                pendingCount={pendingCount}
                onCatalogUpdated={refreshCatalogStats}
                onSelectMappingAndBootstrap={handleSelectMappingAndBootstrap}
                onCreateIsolatedTestSheet={handleCreateIsolatedTestSheet}
                onAddOperatorToConfig={handleAddOperatorToConfig}
                onUpdateLockedRounds={handleUpdateLockedRounds}
                requestConfirm={requestConfirm}
                onAuthError={handleAuthError}
                onBackToCount={() => setActiveTab('count')}
              />
            </Suspense>
          )}
        </div>

        {/* Unified Industrial PDA Bottom Navigation */}
        <nav
          aria-label="Primary navigation"
          className={`grid shrink-0 ${navGridCols} border-t border-[#d5dde7] bg-white`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[10px] font-bold uppercase tracking-tight transition-colors ${
                  active
                    ? 'bg-[#eff6ff] text-[#1f68d8]'
                    : 'text-[#64748b] hover:bg-[#f8fafc] hover:text-[#183457]'
                }`}
              >
                {active && (
                  <span
                    className="absolute inset-x-3 top-0 h-0.5 rounded-b bg-[#1f68d8]"
                    aria-hidden="true"
                  />
                )}
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
                {item.id === 'queue' && pendingCount > 0 && (
                  <span className="absolute right-2 top-1.5 min-w-[16px] rounded-full bg-[#f5b82e] px-1 text-center font-mono text-[9px] font-bold leading-[15px] text-[#183457]">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleLogoutClick}
            title={user?.email || t('signOut')}
            className="flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[10px] font-bold uppercase tracking-tight text-[#64748b] hover:bg-red-50 hover:text-[#dc2626]"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('navExit')}</span>
          </button>
        </nav>
      </div>

      <ConfirmModal
        state={confirmState}
        onClose={() => setConfirmState(null)}
      />
    </div>
  );
}
