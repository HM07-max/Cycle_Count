const LOCKED_ROUNDS_KEY_PREFIX = 'cc_locked_rounds_v1:';

export function readPersistedLockedRounds(spreadsheetId: string): string[] | null {
  if (!spreadsheetId) return null;
  try {
    const raw = window.localStorage.getItem(
      `${LOCKED_ROUNDS_KEY_PREFIX}${spreadsheetId}`
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : null;
  } catch {
    return null;
  }
}

export function writePersistedLockedRounds(
  spreadsheetId: string,
  lockedRounds: string[]
): void {
  if (!spreadsheetId) return;
  try {
    window.localStorage.setItem(
      `${LOCKED_ROUNDS_KEY_PREFIX}${spreadsheetId}`,
      JSON.stringify(lockedRounds)
    );
  } catch {
    // Ignore storage quota errors
  }
}
