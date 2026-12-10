import { createInitialTripState, DEFAULT_POSITION_PREFS } from '../data/initialData';
import type { MatchRecord, ReimbursementEntry, TripState } from '../types/trip';
import { assignPositionsForDrafts } from '../utils/volleyballEngine';

const STORAGE_KEY = 'vb_2027_winter_tc_v2';
const THEME_KEY = 'vb_2027_theme';
const WHOAMI_KEY = 'vb_2027_whoami';

export function migrateTripState(parsed: Partial<TripState>): TripState {
  const fallback = createInitialTripState();
  if (parsed.version !== 2) return fallback;

  const migratedMembers = (
    parsed.members?.length ? parsed.members : fallback.members
  ).map((m) => ({
    ...m,
    positionPrefs:
      m.positionPrefs ??
      (DEFAULT_POSITION_PREFS[m.id]
        ? { ...DEFAULT_POSITION_PREFS[m.id] }
        : undefined),
  }));

  const rawLandmarks =
    parsed.landmarks && parsed.landmarks.length > 0
      ? parsed.landmarks
      : fallback.landmarks;

  const cleanedLandmarks = rawLandmarks.map((lm) =>
    lm.highlightNote && /匯款後需回傳截圖|\b\d{12,16}\b/.test(lm.highlightNote)
      ? { ...lm, highlightNote: undefined }
      : lm,
  );

  const base: TripState = {
    ...fallback,
    ...parsed,
    tripMeta: {
      ...fallback.tripMeta,
      ...(parsed.tripMeta ?? {}),
    },
    itineraryChoices: {
      ...fallback.itineraryChoices,
      ...(parsed.itineraryChoices ?? {}),
    },
    rolePins: {
      ...fallback.rolePins,
      ...(parsed.rolePins ?? {}),
    },
    members: migratedMembers,
    volleyballSessions: (
      parsed.volleyballSessions?.length
        ? parsed.volleyballSessions
        : fallback.volleyballSessions
    ).map((s) => {
      if (s.id === 's-d1-mens' && s.usePositionDraft === undefined) {
        return {
          ...s,
          usePositionDraft: true,
          positionAssignments:
            s.positionAssignments ??
            assignPositionsForDrafts(s.drafts, migratedMembers),
        };
      }
      if (s.usePositionDraft && !s.positionAssignments) {
        return {
          ...s,
          positionAssignments: assignPositionsForDrafts(
            s.drafts,
            migratedMembers,
          ),
        };
      }
      return s;
    }),
    volleyballMatches: parsed.volleyballMatches ?? fallback.volleyballMatches,
    draftRules: parsed.draftRules ?? fallback.draftRules,
    eventPlan: parsed.eventPlan ?? fallback.eventPlan,
    carsByLeg: parsed.carsByLeg ?? fallback.carsByLeg,
    landmarks: cleanedLandmarks,
    rooms: parsed.rooms ?? fallback.rooms,
    duties: (parsed.duties ?? fallback.duties).map((d) => ({
      ...d,
      pendingMemberIds: d.pendingMemberIds ?? [],
      approvalStatus: d.approvalStatus ?? 'approved',
    })),
    reimbursements: parsed.reimbursements ?? fallback.reimbursements,
  };

  // 若舊本機快取的 D2 九小時酒精排球仍為未開打之舊預設 4 輪，無痛升級為 8 輪排滿至 00:05
  const hasD2Matches = base.volleyballMatches.some(
    (m) => m.sessionId === 's-d2-alcohol',
  );
  if (!hasD2Matches) {
    const fallbackD2 = fallback.volleyballSessions.find(
      (s) => s.id === 's-d2-alcohol',
    );
    if (fallbackD2) {
      base.volleyballSessions = base.volleyballSessions.map((s) =>
        s.id === 's-d2-alcohol' &&
        s.roundsCount === 4 &&
        s.roundBreakMinutes === 10
          ? {
              ...s,
              roundsCount: fallbackD2.roundsCount,
              roundBreakMinutes: fallbackD2.roundBreakMinutes,
              drafts: fallbackD2.drafts,
            }
          : s,
      );
    }
  }

  // 若舊本機快取仍為舊版 5 項預設清單且尚未有新認領，升級為新版三組裝備清單
  const rawChecklist = base.eventPlan.checklist ?? fallback.eventPlan.checklist;
  const isLegacyDefaultChecklist =
    rawChecklist.length <= 5 &&
    rawChecklist.every((c) => /^chk-[1-5]$/.test(c.id)) &&
    rawChecklist.every(
      (c) =>
        (c.pendingClaims?.length ?? 0) === 0 &&
        (c.id === 'chk-3' || (c.claimedByMemberIds?.length ?? 0) === 0),
    );
  const effectiveChecklist = isLegacyDefaultChecklist
    ? fallback.eventPlan.checklist
    : rawChecklist;

  // 補齊準備清單新欄位，確保舊快取與新審核認領流程相容
  base.eventPlan = {
    ...base.eventPlan,
    teamMetaByRound: {
      ...fallback.eventPlan.teamMetaByRound,
      ...(base.eventPlan.teamMetaByRound ?? {}),
    },
    checklist: effectiveChecklist.map((c) => ({
      ...c,
      claimedByMemberIds: c.claimedByMemberIds ?? [],
      pendingClaims: c.pendingClaims ?? [],
      approvalStatus: c.approvalStatus ?? 'approved',
    })),
  };

  return base;
}

export function loadLocalTripState(): TripState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialTripState();
    const parsed = JSON.parse(raw) as Partial<TripState>;
    return migrateTripState(parsed);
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

export interface GasSaveResponse {
  ok?: boolean;
  savedAt?: string;
  merged?: boolean;
  backend?: string;
  warning?: string;
  error?: string;
  state?: TripState | null;
}

interface GasScriptRun {
  withSuccessHandler: (cb: (res: unknown) => void) => GasScriptRun;
  withFailureHandler: (cb: (err: unknown) => void) => GasScriptRun;
  apiGetState: () => void;
  apiSaveState: (stateJson: string, baseLastUpdated?: string) => void;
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

export const DEFAULT_GAS_EXEC_URL: string = (
  import.meta.env.VITE_GAS_EXEC_URL ?? ''
).trim();

export function getEffectiveGasUrl(customUrl?: string): string {
  return (customUrl ?? '').trim() || DEFAULT_GAS_EXEC_URL;
}

let nativeGasUnavailable = false;

export function isRunningInGasIframe(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.google?.script?.run !== 'undefined'
  );
}

export async function fetchStateFromGasNative(
  fallbackGasUrl?: string,
): Promise<TripState | null> {
  const effectiveUrl = getEffectiveGasUrl(fallbackGasUrl);
  if (nativeGasUnavailable && effectiveUrl) {
    return fetchStateFromGas(effectiveUrl);
  }
  const runner = window.google?.script?.run;
  if (!runner) {
    return effectiveUrl ? fetchStateFromGas(effectiveUrl) : null;
  }
  try {
    return await new Promise<TripState | null>((resolve, reject) => {
      runner
        .withSuccessHandler((raw) => {
          try {
            if (!raw) {
              resolve(null);
              return;
            }
            const parsed =
              typeof raw === 'string'
                ? (JSON.parse(raw) as Partial<TripState>)
                : (raw as Partial<TripState>);
            resolve(parsed?.version === 2 ? migrateTripState(parsed) : null);
          } catch (err) {
            reject(err);
          }
        })
        .withFailureHandler((err) => reject(err))
        .apiGetState();
    });
  } catch (err) {
    if (effectiveUrl) {
      nativeGasUnavailable = true;
      return fetchStateFromGas(effectiveUrl);
    }
    throw err;
  }
}

export async function pushStateToGasNative(
  state: TripState,
  baseLastUpdated?: string,
  fallbackGasUrl?: string,
): Promise<GasSaveResponse | null> {
  const effectiveUrl = getEffectiveGasUrl(fallbackGasUrl);
  if (nativeGasUnavailable && effectiveUrl) {
    return pushStateToGas(effectiveUrl, state, baseLastUpdated);
  }
  const runner = window.google?.script?.run;
  if (!runner) {
    return effectiveUrl
      ? pushStateToGas(effectiveUrl, state, baseLastUpdated)
      : null;
  }
  try {
    return await new Promise<GasSaveResponse | null>((resolve, reject) => {
      runner
        .withSuccessHandler((res) => {
          const typed = (res as GasSaveResponse) ?? null;
          if (typed && typed.ok === false) {
            reject(new Error(typed.error || '雲端資料庫寫入失敗'));
            return;
          }
          resolve(typed);
        })
        .withFailureHandler((err) => reject(err))
        .apiSaveState(JSON.stringify(state), baseLastUpdated ?? '');
    });
  } catch (err) {
    if (effectiveUrl) {
      nativeGasUnavailable = true;
      return pushStateToGas(effectiveUrl, state, baseLastUpdated);
    }
    throw err;
  }
}

/**
 * Google Apps Script (GAS) Web App API 串接介面（credentials: 'omit' 避開多帳號 Cookie 403）
 */
export async function fetchStateFromGas(
  gasUrl: string,
): Promise<TripState | null> {
  const url = gasUrl.trim();
  if (!url) throw new Error('尚未設定 GAS Web App URL');
  const res = await fetch(
    `${url}${url.includes('?') ? '&' : '?'}action=getState`,
    {
      method: 'GET',
      credentials: 'omit',
      redirect: 'follow',
    },
  );
  if (!res.ok) throw new Error(`GAS 讀取失敗 (${res.status})`);
  const data = (await res.json()) as {
    ok?: boolean;
    state?: Partial<TripState> | null;
    error?: string;
  };
  if (!data.ok) {
    throw new Error(data.error ?? 'GAS 回傳格式不符');
  }
  if (!data.state) return null;
  return migrateTripState(data.state);
}

export async function pushStateToGas(
  gasUrl: string,
  state: TripState,
  baseLastUpdated?: string,
): Promise<GasSaveResponse | null> {
  const url = gasUrl.trim();
  if (!url) return null;
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'omit',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'saveState',
      state,
      baseLastUpdated: baseLastUpdated ?? '',
    }),
  });
  if (!res.ok) throw new Error(`GAS 寫入失敗 (${res.status})`);
  let data: GasSaveResponse | null = null;
  try {
    data = (await res.json()) as GasSaveResponse;
  } catch {
    return null;
  }
  if (data && data.ok === false) {
    throw new Error(data.error || 'GAS 資料庫寫入失敗');
  }
  return data;
}

export async function appendReimbursementToGas(
  gasUrl: string,
  entry: ReimbursementEntry,
): Promise<void> {
  const url = getEffectiveGasUrl(gasUrl);
  if (!url) return;
  await fetch(url, {
    method: 'POST',
    credentials: 'omit',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'appendReimbursement', entry }),
  });
}

export async function appendMatchToGas(
  gasUrl: string,
  match: MatchRecord,
): Promise<void> {
  const url = getEffectiveGasUrl(gasUrl);
  if (!url) return;
  await fetch(url, {
    method: 'POST',
    credentials: 'omit',
    redirect: 'follow',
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
