import { createInitialTripState } from '../data/initialData';
import type { MatchRecord, ReimbursementEntry, TripState } from '../types/trip';

const STORAGE_KEY = 'vb_2027_winter_tc_v2';
const THEME_KEY = 'vb_2027_theme';
const WHOAMI_KEY = 'vb_2027_whoami';

export function loadLocalTripState(): TripState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialTripState();
    const parsed = JSON.parse(raw) as Partial<TripState>;
    const fallback = createInitialTripState();
    if (parsed.version !== 2) return fallback;

    return {
      ...fallback,
      ...parsed,
      itineraryChoices: {
        ...fallback.itineraryChoices,
        ...(parsed.itineraryChoices ?? {}),
      },
      rolePins: {
        ...fallback.rolePins,
        ...(parsed.rolePins ?? {}),
      },
      members: parsed.members?.length ? parsed.members : fallback.members,
      volleyballSessions: parsed.volleyballSessions?.length
        ? parsed.volleyballSessions
        : fallback.volleyballSessions,
      volleyballMatches: parsed.volleyballMatches ?? fallback.volleyballMatches,
      draftRules: parsed.draftRules ?? fallback.draftRules,
      eventPlan: parsed.eventPlan ?? fallback.eventPlan,
      carsByLeg: parsed.carsByLeg ?? fallback.carsByLeg,
      rooms: parsed.rooms ?? fallback.rooms,
      duties: parsed.duties ?? fallback.duties,
      reimbursements: parsed.reimbursements ?? fallback.reimbursements,
    };
  } catch {
    return createInitialTripState();
  }
}

export function saveLocalTripState(state: TripState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 若 localStorage 容量接近上限時避免中斷使用體驗
  }
}

export function loadThemePreference(): 'light' | 'dark' {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function loadWhoAmI(): string {
  try {
    return localStorage.getItem(WHOAMI_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveWhoAmI(memberId: string): void {
  try {
    localStorage.setItem(WHOAMI_KEY, memberId);
  } catch {
    // ignore
  }
}

export function exportStateAsJson(state: TripState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `2027_Taichung_Volleyball_v2_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface GasScriptRun {
  withSuccessHandler: (cb: (res: unknown) => void) => GasScriptRun;
  withFailureHandler: (cb: (err: unknown) => void) => GasScriptRun;
  apiGetState: () => void;
  apiSaveState: (stateJson: string) => void;
}

declare global {
  interface Window {
    google?: {
      script?: {
        run?: GasScriptRun;
      };
    };
  }
}

export function isRunningInGasIframe(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.google?.script?.run !== 'undefined'
  );
}

export function fetchStateFromGasNative(): Promise<TripState | null> {
  return new Promise((resolve, reject) => {
    const runner = window.google?.script?.run;
    if (!runner) {
      resolve(null);
      return;
    }
    runner
      .withSuccessHandler((raw) => {
        try {
          if (!raw) {
            resolve(null);
            return;
          }
          const parsed =
            typeof raw === 'string'
              ? (JSON.parse(raw) as TripState)
              : (raw as TripState);
          resolve(parsed?.version === 2 ? parsed : null);
        } catch (err) {
          reject(err);
        }
      })
      .withFailureHandler((err) => reject(err))
      .apiGetState();
  });
}

export function pushStateToGasNative(state: TripState): Promise<void> {
  return new Promise((resolve, reject) => {
    const runner = window.google?.script?.run;
    if (!runner) {
      resolve();
      return;
    }
    runner
      .withSuccessHandler(() => resolve())
      .withFailureHandler((err) => reject(err))
      .apiSaveState(JSON.stringify(state));
  });
}

/**
 * 預留 Google Apps Script (GAS) Web App API 串接介面（供 GitHub Pages 外部跨站呼叫）
 */
export async function fetchStateFromGas(gasUrl: string): Promise<TripState> {
  const url = gasUrl.trim();
  if (!url) throw new Error('尚未設定 GAS Web App URL');
  const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}action=getState`);
  if (!res.ok) throw new Error(`GAS 讀取失敗 (${res.status})`);
  const data = (await res.json()) as {
    ok?: boolean;
    state?: TripState;
    error?: string;
  };
  if (!data.ok || !data.state) {
    throw new Error(data.error ?? 'GAS 回傳格式不符');
  }
  return data.state;
}

export async function pushStateToGas(
  gasUrl: string,
  state: TripState,
): Promise<void> {
  const url = gasUrl.trim();
  if (!url) return;
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'saveState', state }),
  });
}

export async function appendReimbursementToGas(
  gasUrl: string,
  entry: ReimbursementEntry,
): Promise<void> {
  const url = gasUrl.trim();
  if (!url) return;
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'appendReimbursement', entry }),
  });
}

export async function appendMatchToGas(
  gasUrl: string,
  match: MatchRecord,
): Promise<void> {
  const url = gasUrl.trim();
  if (!url) return;
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'appendMatch', match }),
  });
}

export const GAS_BACKEND_TEMPLATE_CODE = `/**
 * 2027 冬季台中排球包棟之旅 (v2) — Google Apps Script (Code.gs) 後端同步範本
 * 支援：完整行程／分站分車／排球多輪分隊／酒精排球活動企劃／簡化版團隊報帳
 */
const SHEET_STATE = 'TripStateV2';
const SHEET_REIMBURSEMENTS = 'Reimbursements';
const SHEET_MATCHES = 'VolleyballMatches';

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || 'getState';
  if (action === 'getState') {
    const raw = getOrCreateSheet(SHEET_STATE).getRange('A1').getValue();
    return jsonOut({ ok: true, state: raw ? JSON.parse(raw) : null });
  }
  return jsonOut({ ok: false, error: 'Unknown action' });
}

function doPost(e) {
  const payload = JSON.parse(e.postData.contents || '{}');
  if (payload.action === 'saveState' && payload.state) {
    getOrCreateSheet(SHEET_STATE).getRange('A1').setValue(JSON.stringify(payload.state));
    return jsonOut({ ok: true });
  }
  if (payload.action === 'appendReimbursement' && payload.entry) {
    const item = payload.entry;
    getOrCreateSheet(SHEET_REIMBURSEMENTS).appendRow([
      item.id, item.createdAt, item.dayLabel, item.category,
      item.title, item.amount, item.paidByMemberId, item.note || '',
      item.settledByTreasurer ? '已核對' : '待結算'
    ]);
    return jsonOut({ ok: true });
  }
  if (payload.action === 'appendMatch' && payload.match) {
    const m = payload.match;
    getOrCreateSheet(SHEET_MATCHES).appendRow([
      m.id, m.completedAt, m.sessionId, m.roundKey, m.gameNum,
      m.teamA, m.scoreA, m.teamB, m.scoreB, m.winner
    ]);
    return jsonOut({ ok: true });
  }
  return jsonOut({ ok: false, error: 'Unsupported action' });
}

function getOrCreateSheet(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
`;
