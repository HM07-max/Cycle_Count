import {
  Check,
  Copy,
  KeyRound,
  RefreshCw,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useI18n } from '../i18n';
import { isValidPin, normalizeKeyPart, sanitizePinInput } from '../lib/crypto';
import {
  createUserDirect,
  deleteUserDirect,
  fetchOperatorsDirect,
  isValidGasExecUrl,
  mutateUserViaGas,
  readGasUsersUrl,
  setUserActiveDirect,
  setUserRoleDirect,
  updateUserPinDirect,
  writeGasUsersUrl,
} from '../lib/userService';
import type {
  ConfigOperator,
  ConfirmDialogState,
  SpreadsheetMapping,
  UserRole,
} from '../types';
import { PdaHeaderBar, PdaStatusFooter } from './pda/PdaHeaderBar';

interface UsersViewProps {
  accessToken: string | null;
  mapping: SpreadsheetMapping | null;
  operators: ConfigOperator[];
  currentEmployeeId: string;
  isOnline: boolean;
  onGasUrlChanged?: (url: string) => void;
  onOperatorsUpdated: (next: ConfigOperator[]) => Promise<void>;
  onRefreshFromSheet: () => Promise<void>;
  onAuthError: (err: unknown) => boolean;
  requestConfirm: (dialog: Omit<ConfirmDialogState, 'open'>) => void;
  onBackToCount: () => void;
}

export function UsersView({
  accessToken,
  mapping,
  operators,
  currentEmployeeId,
  isOnline,
  onGasUrlChanged,
  onOperatorsUpdated,
  onRefreshFromSheet,
  onAuthError,
  requestConfirm,
  onBackToCount,
}: UsersViewProps) {
  const { t } = useI18n();

  const [gasUrlInput, setGasUrlInput] = useState(() => readGasUsersUrl());
  const [savedGasUrl, setSavedGasUrl] = useState(() => readGasUsersUrl());
  const [mode, setMode] = useState<'gas' | 'sheets'>(() =>
    isValidGasExecUrl(readGasUsersUrl()) ? 'gas' : 'sheets'
  );
  // Kept strictly in React state for the current request only (never persisted)
  const [adminPinPrompt, setAdminPinPrompt] = useState('');

  const [newEmpId, setNewEmpId] = useState('');
  const [newPin, setNewPin] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('USER');

  const [pinModalUser, setPinModalUser] = useState<string | null>(null);
  const [pinModalValue, setPinModalValue] = useState('');

  const [busy, setBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const showMsg = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
  };

  const canUseGas = isValidGasExecUrl(savedGasUrl);
  const canUseSheets = Boolean(accessToken && mapping);

  const syncGasUsersIntoLocal = async (
    gasUsers: Array<{ employeeId: string; active: boolean; role: UserRole }>
  ) => {
    // Preserve any existing local hash if present; GAS never exposes hashes
    const hashMap = new Map(operators.map((o) => [o.employeeId, o.pinSha256]));
    const merged: ConfigOperator[] = gasUsers.map((u) => ({
      employeeId: u.employeeId,
      active: u.active,
      role: u.role,
      pinSha256: hashMap.get(u.employeeId) ?? 'SERVER_MANAGED',
    }));
    await onOperatorsUpdated(merged);
  };

  const requireAdminPinForGas = (): string | null => {
    if (!isValidPin(adminPinPrompt)) {
      showMsg('error', t('errInvalidPinFormat'));
      return null;
    }
    return adminPinPrompt.trim();
  };

  const handleSaveGasUrl = () => {
    const trimmed = gasUrlInput.trim();
    if (trimmed && !isValidGasExecUrl(trimmed)) {
      showMsg('error', 'URL must be https://script.google.com/.../exec');
      return;
    }
    writeGasUsersUrl(trimmed);
    setSavedGasUrl(trimmed);
    onGasUrlChanged?.(trimmed);
    if (trimmed) setMode('gas');
    showMsg('success', trimmed ? 'Apps Script URL saved.' : 'Apps Script URL cleared.');
  };

  const pdaShareLink =
    canUseGas && typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?gas=${encodeURIComponent(savedGasUrl)}`
      : '';

  const handleCopyShareLink = async () => {
    if (!pdaShareLink) return;
    try {
      await navigator.clipboard.writeText(pdaShareLink);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = pdaShareLink;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleRefresh = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === 'gas' && canUseGas) {
        const pin = requireAdminPinForGas();
        if (!pin) return;
        setAdminPinPrompt('');
        const users = await mutateUserViaGas(savedGasUrl, {
          action: 'listUsers',
          adminEmployeeId: currentEmployeeId,
          adminPin: pin,
        });
        await syncGasUsersIntoLocal(users);
      } else if (canUseSheets && accessToken && mapping) {
        const fresh = await fetchOperatorsDirect(accessToken, mapping);
        await onOperatorsUpdated(fresh);
      } else {
        await onRefreshFromSheet();
      }
      showMsg('success', t('usersUpdated'));
    } catch (err) {
      if (!onAuthError(err)) {
        showMsg('error', err instanceof Error ? err.message : 'Failed to refresh.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const normId = normalizeKeyPart(newEmpId);
    if (!normId) {
      showMsg('error', t('errEnterEmpId'));
      return;
    }
    if (!isValidPin(newPin)) {
      showMsg('error', t('errInvalidPinFormat'));
      return;
    }
    if (operators.some((u) => u.employeeId === normId)) {
      showMsg('error', t('usersDuplicateId'));
      return;
    }

    setBusy(true);
    try {
      if (mode === 'gas' && canUseGas) {
        const pin = requireAdminPinForGas();
        if (!pin) return;
        setAdminPinPrompt('');
        const users = await mutateUserViaGas(savedGasUrl, {
          action: 'createUser',
          adminEmployeeId: currentEmployeeId,
          adminPin: pin,
          employeeId: normId,
          pin: newPin.trim(),
          role: newRole,
        });
        await syncGasUsersIntoLocal(users);
      } else if (canUseSheets && accessToken && mapping) {
        const next = await createUserDirect(accessToken, mapping, operators, {
          employeeId: normId,
          pin: newPin.trim(),
          role: newRole,
        });
        await onOperatorsUpdated(next);
      } else {
        showMsg('error', t('usersNoSheetWarning'));
        return;
      }
      setNewEmpId('');
      setNewPin('');
      setNewRole('USER');
      showMsg('success', t('usersUpdated'));
    } catch (err) {
      if (!onAuthError(err)) {
        showMsg('error', err instanceof Error ? err.message : 'Failed to create user.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePin = async () => {
    if (!pinModalUser) return;
    if (!isValidPin(pinModalValue)) {
      showMsg('error', t('errInvalidPinFormat'));
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === 'gas' && canUseGas) {
        const pin = requireAdminPinForGas();
        if (!pin) return;
        setAdminPinPrompt('');
        const users = await mutateUserViaGas(savedGasUrl, {
          action: 'updatePin',
          adminEmployeeId: currentEmployeeId,
          adminPin: pin,
          employeeId: pinModalUser,
          pin: pinModalValue.trim(),
        });
        await syncGasUsersIntoLocal(users);
      } else if (canUseSheets && accessToken && mapping) {
        const next = await updateUserPinDirect(
          accessToken,
          mapping,
          operators,
          pinModalUser,
          pinModalValue.trim()
        );
        await onOperatorsUpdated(next);
      } else {
        showMsg('error', t('usersNoSheetWarning'));
        return;
      }
      setPinModalUser(null);
      setPinModalValue('');
      showMsg('success', t('usersUpdated'));
    } catch (err) {
      if (!onAuthError(err)) {
        showMsg('error', err instanceof Error ? err.message : 'Failed to update PIN.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRole = async (user: ConfigOperator) => {
    const nextRole: UserRole = user.role === 'ADMIN' ? 'USER' : 'ADMIN';
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === 'gas' && canUseGas) {
        const pin = requireAdminPinForGas();
        if (!pin) return;
        setAdminPinPrompt('');
        const users = await mutateUserViaGas(savedGasUrl, {
          action: 'setRole',
          adminEmployeeId: currentEmployeeId,
          adminPin: pin,
          employeeId: user.employeeId,
          role: nextRole,
        });
        await syncGasUsersIntoLocal(users);
      } else if (canUseSheets && accessToken && mapping) {
        const next = await setUserRoleDirect(
          accessToken,
          mapping,
          operators,
          currentEmployeeId,
          user.employeeId,
          nextRole
        );
        await onOperatorsUpdated(next);
      } else {
        showMsg('error', t('usersNoSheetWarning'));
        return;
      }
      showMsg('success', t('usersUpdated'));
    } catch (err) {
      if (!onAuthError(err)) {
        showMsg('error', err instanceof Error ? err.message : 'Failed to change role.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (user: ConfigOperator) => {
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === 'gas' && canUseGas) {
        const pin = requireAdminPinForGas();
        if (!pin) return;
        setAdminPinPrompt('');
        const users = await mutateUserViaGas(savedGasUrl, {
          action: 'setActive',
          adminEmployeeId: currentEmployeeId,
          adminPin: pin,
          employeeId: user.employeeId,
          active: !user.active,
        });
        await syncGasUsersIntoLocal(users);
      } else if (canUseSheets && accessToken && mapping) {
        const next = await setUserActiveDirect(
          accessToken,
          mapping,
          operators,
          currentEmployeeId,
          user.employeeId,
          !user.active
        );
        await onOperatorsUpdated(next);
      } else {
        showMsg('error', t('usersNoSheetWarning'));
        return;
      }
      showMsg('success', t('usersUpdated'));
    } catch (err) {
      if (!onAuthError(err)) {
        showMsg('error', err instanceof Error ? err.message : 'Failed to update status.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = (user: ConfigOperator) => {
    requestConfirm({
      title: t('usersDeleteTitle', { id: user.employeeId }),
      description: t('usersDeleteDesc'),
      confirmLabel: t('delete'),
      variant: 'danger',
      onConfirm: async () => {
        setBusy(true);
        setFeedback(null);
        try {
          if (mode === 'gas' && canUseGas) {
            const pin = requireAdminPinForGas();
            if (!pin) return;
            setAdminPinPrompt('');
            const users = await mutateUserViaGas(savedGasUrl, {
              action: 'deleteUser',
              adminEmployeeId: currentEmployeeId,
              adminPin: pin,
              employeeId: user.employeeId,
            });
            await syncGasUsersIntoLocal(users);
          } else if (canUseSheets && accessToken && mapping) {
            const next = await deleteUserDirect(
              accessToken,
              mapping,
              operators,
              currentEmployeeId,
              user.employeeId
            );
            await onOperatorsUpdated(next);
          } else {
            showMsg('error', t('usersNoSheetWarning'));
            return;
          }
          showMsg('success', t('usersUpdated'));
        } catch (err) {
          if (!onAuthError(err)) {
            showMsg(
              'error',
              err instanceof Error ? err.message : 'Failed to delete user.'
            );
          }
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const activeAdmins = operators.filter((u) => u.active && u.role === 'ADMIN').length;

  return (
    <div className="flex flex-1 flex-col bg-[#eef2f6]">
      <PdaHeaderBar
        title={t('usersTitle')}
        breadcrumb={t('usersSubtitle')}
        onBack={onBackToCount}
        userCode={currentEmployeeId}
        showLanguageToggle
      />

      <div className="flex flex-1 flex-col gap-3 p-3">
        {/* Backend source selector */}
        <div className="pda-card space-y-2.5 p-3.5 text-xs">
          <div className="font-bold text-[#183457]">{t('usersSourceLabel')}</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('gas')}
              className={`min-h-[38px] rounded-md border px-2 text-[11px] font-bold ${
                mode === 'gas'
                  ? 'border-[#1f68d8] bg-[#eff6ff] text-[#1f68d8]'
                  : 'border-[#cbd5e1] bg-white text-[#475569]'
              }`}
            >
              {t('usersSourceGas')}
            </button>
            <button
              type="button"
              onClick={() => setMode('sheets')}
              className={`min-h-[38px] rounded-md border px-2 text-[11px] font-bold ${
                mode === 'sheets'
                  ? 'border-[#1f68d8] bg-[#eff6ff] text-[#1f68d8]'
                  : 'border-[#cbd5e1] bg-white text-[#475569]'
              }`}
            >
              {t('usersSourceSheets')}
            </button>
          </div>

          {mode === 'gas' ? (
            <div className="space-y-2 border-t border-[#e2e8f0] pt-2.5">
              <div className="flex gap-2">
                <input
                  type="url"
                  value={gasUrlInput}
                  onChange={(e) => setGasUrlInput(e.target.value)}
                  placeholder={t('usersGasPlaceholder')}
                  dir="ltr"
                  className="min-h-[38px] flex-1 rounded-md border border-[#cbd5e1] px-2.5 font-mono text-[11px] focus:border-[#1f68d8] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveGasUrl}
                  className="rounded-md bg-[#183457] px-3 text-[11px] font-bold text-white"
                >
                  {t('usersSaveUrl')}
                </button>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#475569]">
                  {t('usersAdminPinConfirm')}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={adminPinPrompt}
                  onChange={(e) =>
                    setAdminPinPrompt(sanitizePinInput(e.target.value))
                  }
                  placeholder={t('pinPlaceholder')}
                  dir="ltr"
                  className="mt-1 min-h-[38px] w-full rounded-md border border-[#cbd5e1] px-2.5 font-mono text-xs tracking-widest focus:border-[#1f68d8] focus:outline-none"
                />
                <p className="mt-0.5 text-[10px] text-[#64748b]">
                  {t('usersAdminPinNote')}
                </p>
              </div>
              {pdaShareLink && (
                <div className="space-y-1.5 rounded-md border border-emerald-200 bg-[#ecfdf5] p-2.5">
                  <div className="text-[11px] font-bold text-[#065f46]">
                    {t('pdaShareLinkTitle')}
                  </div>
                  <p className="text-[10px] leading-4 text-[#047857]">
                    {t('pdaShareLinkDesc')}
                  </p>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={pdaShareLink}
                      dir="ltr"
                      onFocus={(e) => e.currentTarget.select()}
                      className="min-h-[34px] flex-1 rounded border border-emerald-300 bg-white px-2 font-mono text-[10px] text-[#0f172a]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyShareLink()}
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-[#059669] px-2.5 text-[10px] font-bold text-white hover:bg-[#047857]"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="h-3 w-3" aria-hidden="true" />
                          {t('pdaShareLinkCopied')}
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          {t('pdaShareLinkCopy')}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="rounded border border-amber-200 bg-[#fffbeb] px-2.5 py-2 text-[11px] text-[#92400e]">
              {t('usersQaWarning')}
            </p>
          )}
        </div>

        {feedback && (
          <div
            role="status"
            className={`rounded-md border px-3 py-2 text-xs font-bold ${
              feedback.type === 'success'
                ? 'border-emerald-300 bg-[#dcfce7] text-[#15803d]'
                : 'border-red-300 bg-[#fee2e2] text-[#dc2626]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Create new user form */}
        <form onSubmit={handleCreateUser} className="pda-card space-y-2.5 p-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-[#183457]">
            <UserPlus className="h-4 w-4 text-[#1f68d8]" aria-hidden="true" />
            <span>{t('usersCreateTitle')}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-bold text-[#475569]">
                {t('employeeId')}
              </label>
              <input
                type="text"
                value={newEmpId}
                onChange={(e) => setNewEmpId(e.target.value)}
                placeholder="OP-101"
                dir="ltr"
                className="mt-1 min-h-[40px] w-full rounded-md border border-[#cbd5e1] px-2.5 font-mono text-xs focus:border-[#1f68d8] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#475569]">
                {t('pinLabel')}
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]{4,6}"
                maxLength={6}
                value={newPin}
                onChange={(e) => setNewPin(sanitizePinInput(e.target.value))}
                placeholder={t('pinPlaceholder')}
                dir="ltr"
                className="mt-1 min-h-[40px] w-full rounded-md border border-[#cbd5e1] px-2.5 font-mono text-xs tracking-widest focus:border-[#1f68d8] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
              className="min-h-[40px] flex-1 rounded-md border border-[#cbd5e1] bg-white px-2.5 text-xs font-bold text-[#0f172a]"
            >
              <option value="USER">{t('roleUser')}</option>
              <option value="ADMIN">{t('roleAdmin')}</option>
            </select>
            <button
              type="submit"
              disabled={busy || (!canUseGas && !canUseSheets)}
              className="pda-btn-primary min-h-[40px] px-4 text-xs uppercase disabled:opacity-50"
            >
              {t('usersCreateBtn')}
            </button>
          </div>
        </form>

        {/* Users List */}
        <div className="pda-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#e2e8f0] px-3.5 py-2.5">
            <span className="text-xs font-bold text-[#183457]">
              {t('usersCount', { count: operators.length })}
            </span>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={busy || !isOnline}
              className="inline-flex items-center gap-1 rounded border border-[#cbd5e1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#183457] hover:bg-[#f8fafc] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${busy ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {t('usersRefreshBtn')}
            </button>
          </div>

          {operators.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-[#64748b]">
              {t('usersEmpty')}
            </div>
          ) : (
            <div className="divide-y divide-[#e2e8f0]">
              {operators.map((u) => {
                const isSelf = u.employeeId === normalizeKeyPart(currentEmployeeId);
                const isLastActiveAdmin =
                  u.active && u.role === 'ADMIN' && activeAdmins <= 1;
                return (
                  <div key={u.employeeId} className="space-y-2 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="font-mono text-sm font-bold text-[#0f172a]"
                            dir="ltr"
                          >
                            {u.employeeId}
                          </span>
                          {isSelf && (
                            <span className="rounded bg-[#dbeafe] px-1.5 py-0.5 text-[9px] font-bold text-[#1d4ed8]">
                              {t('usersSelfBadge')}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                              u.role === 'ADMIN'
                                ? 'bg-[#183457] text-white'
                                : 'bg-[#f1f5f9] text-[#475569]'
                            }`}
                          >
                            {u.role === 'ADMIN' ? t('roleAdmin') : t('roleUser')}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              u.active
                                ? 'bg-[#dcfce7] text-[#15803d]'
                                : 'bg-[#fee2e2] text-[#dc2626]'
                            }`}
                          >
                            {u.active ? t('active') : t('disabled')}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteUser(u)}
                        disabled={busy || isSelf || isLastActiveAdmin}
                        title={
                          isSelf
                            ? t('usersCannotDeleteSelf')
                            : isLastActiveAdmin
                            ? t('usersCannotRemoveLastAdmin')
                            : t('delete')
                        }
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-red-200 text-[#dc2626] hover:bg-red-50 disabled:opacity-35"
                        aria-label={t('delete')}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setPinModalUser(u.employeeId);
                          setPinModalValue('');
                        }}
                        className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded border border-[#cbd5e1] bg-white px-2 text-[10px] font-bold text-[#183457] hover:bg-[#eff6ff] disabled:opacity-50"
                      >
                        <KeyRound className="h-3 w-3" aria-hidden="true" />
                        {t('usersChangePin')}
                      </button>

                      <button
                        type="button"
                        disabled={busy || (u.role === 'ADMIN' && (isSelf || isLastActiveAdmin))}
                        onClick={() => handleToggleRole(u)}
                        className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded border border-[#cbd5e1] bg-white px-2 text-[10px] font-bold text-[#183457] hover:bg-[#eff6ff] disabled:opacity-35"
                      >
                        <Shield className="h-3 w-3" aria-hidden="true" />
                        {u.role === 'ADMIN' ? t('usersMakeUser') : t('usersMakeAdmin')}
                      </button>

                      <button
                        type="button"
                        disabled={busy || (u.active && (isSelf || isLastActiveAdmin))}
                        onClick={() => handleToggleActive(u)}
                        className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded border border-[#cbd5e1] bg-white px-2 text-[10px] font-bold text-[#183457] hover:bg-[#eff6ff] disabled:opacity-35"
                      >
                        {u.active ? (
                          <UserX className="h-3 w-3 text-[#dc2626]" aria-hidden="true" />
                        ) : (
                          <UserCheck className="h-3 w-3 text-[#16a34a]" aria-hidden="true" />
                        )}
                        {u.active ? t('usersDisable') : t('usersEnable')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <PdaStatusFooter
        leftText={`${t('roleAdmin')}: ${currentEmployeeId}`}
        isOnline={isOnline}
      />

      {pinModalUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-[320px] rounded-xl border border-[#d5dde7] bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-[#0f172a]">
              {t('usersNewPinTitle', { id: pinModalUser })}
            </h3>
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]{4,6}"
              maxLength={6}
              value={pinModalValue}
              onChange={(e) => setPinModalValue(sanitizePinInput(e.target.value))}
              placeholder={t('pinPlaceholder')}
              dir="ltr"
              autoFocus
              className="mt-3 min-h-[44px] w-full rounded-md border border-[#cbd5e1] px-3 font-mono text-sm tracking-widest focus:border-[#1f68d8] focus:outline-none"
            />
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPinModalUser(null);
                  setPinModalValue('');
                }}
                className="min-h-[40px] rounded-md bg-[#94a3b8] text-xs font-bold uppercase text-white"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleUpdatePin}
                className="pda-btn-primary min-h-[40px] text-xs uppercase disabled:opacity-50"
              >
                {t('usersUpdatePinBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
