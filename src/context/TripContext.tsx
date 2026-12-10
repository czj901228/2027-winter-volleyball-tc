import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CAR_COLORS,
  createInitialTripState,
  createSuggestedCars,
  NOAH_VENUE_COORD,
} from '../data/initialData';
import {
  appendMatchToGas,
  appendReimbursementToGas,
  fetchStateFromGas,
  fetchStateFromGasNative,
  getEffectiveGasUrl,
  isRunningInGasIframe,
  loadLocalTripState,
  loadThemePreference,
  loadWhoAmI,
  migrateTripState,
  pushStateToGas,
  pushStateToGasNative,
  saveLocalTripState,
  saveThemePreference,
  saveWhoAmI,
} from '../services/storageService';
import type {
  AppTab,
  CarAssignment,
  CarLeg,
  CarPickupStop,
  CustomItineraryOverride,
  DraftRule,
  DutyGroup,
  EventChecklistItem,
  EventCrewGroup,
  EventPhaseRule,
  EventRuleCard,
  EventScheduleBlock,
  EventTeamMeta,
  ExtraItineraryItem,
  ItineraryChoices,
  MatchRecord,
  Member,
  PositionPreferences,
  ReimbursementEntry,
  RolePins,
  RoomItem,
  SpecialEventPlan,
  TaichungLandmark,
  TripMeta,
  TripState,
  UserRole,
  VolleyballPosition,
  VolleyballSession,
} from '../types/trip';
import {
  assignPositionsForDrafts,
  deriveLeaderboardStats,
  getRoundKeys,
  getTeamKeys,
  optimizeMultiRoundDraft,
  validatePositionPreferences,
} from '../utils/volleyballEngine';
import { type SyncStatus, TripContext } from './useTrip';

function formatSyncError(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err.trim();
  return '無法連線至雲端資料庫';
}

export function TripProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<TripState>(() => loadLocalTripState());
  const [activeTab, setActiveTab] = useState<AppTab>('itinerary');
  const [focusedSessionId, setFocusedSessionId] = useState<string>(
    () => state.volleyballSessions[0]?.id ?? 's-d1-mens',
  );
  const [courtModeSessionId, setCourtModeSessionId] = useState<string | null>(
    null,
  );
  const [focusedMapLeg, setFocusedMapLeg] = useState<CarLeg>('outbound');
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    loadThemePreference(),
  );
  const [whoAmIId, setWhoAmIState] = useState<string>(() => loadWhoAmI());
  const [role, setRole] = useState<UserRole>('user');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const inGasIframe = isRunningInGasIframe();
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    inGasIframe || Boolean(getEffectiveGasUrl(state.gasWebAppUrl))
      ? 'syncing'
      : 'idle',
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [hasPendingChanges, setHasPendingChanges] = useState(false);

  const isAdmin = role === 'admin';
  const canEditCarpool = role === 'driver' || role === 'admin';
  const canRecordMatches = role === 'recorder' || role === 'admin';
  const gasUrl = getEffectiveGasUrl(state.gasWebAppUrl);
  const isCloudSyncEnabled = inGasIframe || Boolean(gasUrl);

  const gasHydratedRef = useRef(false);
  const gasDirtyRef = useRef(false);
  const lastCloudUpdatedRef = useRef<string>(state.lastUpdated);
  const latestStateRef = useRef<TripState>(state);

  useEffect(() => {
    latestStateRef.current = state;
  }, [state]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveThemePreference(theme);
  }, [theme]);

  // 啟動時自動從雲端資料庫拉取最新狀態（支援 GAS 內建模式、403 自動備援與外部 GAS URL）
  useEffect(() => {
    if (!inGasIframe && !gasUrl) {
      gasHydratedRef.current = true;
      return;
    }
    let cancelled = false;
    const loader = inGasIframe
      ? fetchStateFromGasNative(gasUrl)
      : fetchStateFromGas(gasUrl);
    void loader
      .then((cloud) => {
        if (cancelled) return;
        if (cloud && !gasDirtyRef.current) {
          lastCloudUpdatedRef.current = cloud.lastUpdated;
          setState(cloud);
          setLastSyncedAt(new Date().toISOString());
        }
        setLastSyncError(null);
        setSyncStatus('synced');
      })
      .catch((err) => {
        if (cancelled) return;
        setLastSyncError(formatSyncError(err));
        setSyncStatus('error');
      })
      .finally(() => {
        if (!cancelled) gasHydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [inGasIframe, gasUrl]);

  useEffect(() => {
    saveLocalTripState(state);
    if (
      (!inGasIframe && !gasUrl) ||
      !gasHydratedRef.current ||
      !gasDirtyRef.current
    ) {
      return;
    }
    const snapshot = state;
    const timer = window.setTimeout(() => {
      setSyncStatus('syncing');
      const pusher = inGasIframe
        ? pushStateToGasNative(snapshot, lastCloudUpdatedRef.current, gasUrl)
        : pushStateToGas(gasUrl, snapshot, lastCloudUpdatedRef.current);
      void pusher
        .then((res) => {
          const isStillLatest =
            latestStateRef.current.lastUpdated === snapshot.lastUpdated;
          if (isStillLatest) {
            gasDirtyRef.current = false;
            setHasPendingChanges(false);
          }
          if (res?.savedAt) {
            lastCloudUpdatedRef.current = res.savedAt;
          }
          if (res?.merged && res.state && isStillLatest) {
            setState(migrateTripState(res.state));
          }
          setLastSyncError(null);
          setLastSyncedAt(new Date().toISOString());
          setSyncStatus('synced');
        })
        .catch((err) => {
          const msg = formatSyncError(err);
          setLastSyncError(msg);
          setSyncStatus('error');
          setToastMessage(`無法同步：${msg}（點擊右上角可重試上傳）`);
        });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [gasUrl, inGasIframe, state]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 3600);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  const mutate = useCallback((updater: (prev: TripState) => TripState) => {
    gasDirtyRef.current = true;
    setHasPendingChanges(true);
    setState((prev) => {
      const next = updater(prev);
      return {
        ...next,
        lastUpdated: new Date().toISOString(),
      };
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'light' ? 'dark' : 'light'));
  }, []);

  const setWhoAmIId = useCallback((id: string) => {
    setWhoAmIState(id);
    saveWhoAmI(id);
  }, []);

  const switchRole = useCallback(
    (targetRole: UserRole, pin = ''): boolean => {
      if (targetRole === 'user') {
        setRole('user');
        showToast('已切換為一般團員視角');
        return true;
      }
      const clean = pin.trim();
      const { adminPin, driverPin, recorderPin } = state.rolePins;
      // 管理員密碼可通解所有角色
      if (targetRole === 'admin' && clean === adminPin) {
        setRole('admin');
        showToast('已解鎖管理員模式');
        return true;
      }
      if (
        targetRole === 'driver' &&
        (clean === driverPin || clean === adminPin)
      ) {
        setRole('driver');
        showToast('已切換為車長模式（可設定分站載人與調整分車名單）');
        return true;
      }
      if (
        targetRole === 'recorder' &&
        (clean === recorderPin || clean === adminPin)
      ) {
        setRole('recorder');
        showToast('已切換為紀錄員模式（可操作現場模式計分、分隊與活動企劃控場）');
        return true;
      }
      return false;
    },
    [showToast, state.rolePins],
  );

  const openCourtMode = useCallback((sessionId: string) => {
    setCourtModeSessionId(sessionId);
  }, []);

  const closeCourtMode = useCallback(() => {
    setCourtModeSessionId(null);
  }, []);

  /* =========================================
     0. 旅程基本資訊 Mutations
     ========================================= */
  const updateTripMeta = useCallback(
    (patch: Partial<TripMeta>) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        tripMeta: { ...prev.tripMeta, ...patch },
      }));
      showToast('已更新活動標題與旅程基本資訊');
    },
    [isAdmin, mutate, showToast],
  );

  /* =========================================
     1. 行程 Mutations
     ========================================= */
  const updateItineraryChoices = useCallback(
    (patch: Partial<ItineraryChoices>) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        itineraryChoices: { ...prev.itineraryChoices, ...patch },
      }));
    },
    [isAdmin, mutate],
  );

  const updateItineraryOverride = useCallback(
    (eventId: string, patch: CustomItineraryOverride) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        itineraryOverrides: {
          ...prev.itineraryOverrides,
          [eventId]: { ...(prev.itineraryOverrides[eventId] ?? {}), ...patch },
        },
      }));
      showToast('已更新行程內容並依時間順序排列');
    },
    [isAdmin, mutate, showToast],
  );

  const addExtraItineraryItem = useCallback(
    (item: Omit<ExtraItineraryItem, 'id'>) => {
      if (!isAdmin) return;
      const id = `ev-extra-${Date.now().toString(36)}`;
      mutate((prev) => ({
        ...prev,
        extraItineraryItems: [...prev.extraItineraryItems, { ...item, id }],
      }));
      showToast(`已新增行程並依時間排序：${item.title}`);
    },
    [isAdmin, mutate, showToast],
  );

  const updateExtraItineraryItem = useCallback(
    (id: string, patch: Partial<Omit<ExtraItineraryItem, 'id'>>) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        extraItineraryItems: prev.extraItineraryItems.map((it) =>
          it.id === id ? { ...it, ...patch } : it,
        ),
      }));
      showToast('已更新自訂行程並依時間排序');
    },
    [isAdmin, mutate, showToast],
  );

  const deleteExtraItineraryItem = useCallback(
    (id: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        extraItineraryItems: prev.extraItineraryItems.filter((i) => i.id !== id),
      }));
      showToast('已移除自訂行程');
    },
    [isAdmin, mutate, showToast],
  );

  /* =========================================
     2. 排球場次、分隊與賽事紀錄 Mutations
     ========================================= */
  const addVolleyballSession = useCallback(
    (
      session: Omit<
        VolleyballSession,
        'id' | 'drafts' | 'arrivedIds' | 'positionAssignments'
      >,
    ) => {
      if (!isAdmin) {
        showToast('僅管理員可新增排球場次');
        return;
      }
      const id = `s-${Date.now().toString(36)}`;
      mutate((prev) => {
        const roundKeys = getRoundKeys(session.roundsCount);
        const res = optimizeMultiRoundDraft({
          attendeeIds: session.attendeeIds,
          teamCount: session.teamCount,
          freeRoundKeys: roundKeys,
          members: prev.members,
          rules: prev.draftRules,
          usePositionDraft: Boolean(session.usePositionDraft),
        });
        const nextSession: VolleyballSession = {
          ...session,
          id,
          arrivedIds: [...session.attendeeIds],
          drafts: res.drafts,
          positionAssignments: res.positionAssignments,
        };
        return {
          ...prev,
          volleyballSessions: [...prev.volleyballSessions, nextSession],
        };
      });
      setFocusedSessionId(id);
      showToast(`已建立排球場次：${session.title}`);
    },
    [isAdmin, mutate, showToast],
  );

  const updateVolleyballSession = useCallback(
    (sessionId: string, patch: Partial<VolleyballSession>) => {
      if (!isAdmin) {
        showToast('僅管理員可修改排球賽制與輪數');
        return;
      }
      mutate((prev) => ({
        ...prev,
        volleyballSessions: prev.volleyballSessions.map((s) => {
          if (s.id !== sessionId) return s;
          const updated: VolleyballSession = { ...s, ...patch };
          const nextRoundKeys = getRoundKeys(updated.roundsCount);
          const nextTeamKeys = getTeamKeys(updated.teamCount);
          const teamCountChanged =
            patch.teamCount !== undefined && patch.teamCount !== s.teamCount;
          const roundsCountIncreased =
            patch.roundsCount !== undefined && patch.roundsCount > s.roundsCount;
          const posModeToggled =
            patch.usePositionDraft !== undefined &&
            patch.usePositionDraft !== s.usePositionDraft;

          if (teamCountChanged || posModeToggled) {
            const res = optimizeMultiRoundDraft({
              attendeeIds: updated.attendeeIds,
              teamCount: updated.teamCount,
              freeRoundKeys: nextRoundKeys,
              members: prev.members,
              rules: prev.draftRules,
              usePositionDraft: Boolean(updated.usePositionDraft),
            });
            updated.drafts = res.drafts;
            updated.positionAssignments = res.positionAssignments;
          } else if (roundsCountIncreased) {
            const existingKeys = Object.keys(updated.drafts);
            const missingKeys = nextRoundKeys.filter(
              (rk) => !existingKeys.includes(rk),
            );
            if (missingKeys.length > 0) {
              const fixed: Record<string, Record<string, string[]>> = {};
              existingKeys.forEach((rk) => {
                if (nextRoundKeys.includes(rk)) fixed[rk] = updated.drafts[rk];
              });
              const res = optimizeMultiRoundDraft({
                attendeeIds: updated.attendeeIds,
                teamCount: updated.teamCount,
                freeRoundKeys: missingKeys,
                fixedRounds: fixed,
                members: prev.members,
                rules: prev.draftRules,
                usePositionDraft: Boolean(updated.usePositionDraft),
              });
              updated.drafts = res.drafts;
              updated.positionAssignments = res.positionAssignments;
            }
          } else {
            // Ensure every active round has valid team keys
            const normalizedDrafts: typeof updated.drafts = {};
            nextRoundKeys.forEach((rk) => {
              const existing = updated.drafts[rk] ?? {};
              normalizedDrafts[rk] = Object.fromEntries(
                nextTeamKeys.map((tk) => [tk, existing[tk] ?? []]),
              );
            });
            updated.drafts = normalizedDrafts;
            if (updated.usePositionDraft) {
              updated.positionAssignments = assignPositionsForDrafts(
                normalizedDrafts,
                prev.members,
              );
            }
          }
          return updated;
        }),
      }));
    },
    [isAdmin, mutate, showToast],
  );

  const deleteVolleyballSession = useCallback(
    (sessionId: string) => {
      if (!isAdmin) {
        showToast('僅管理員可刪除排球場次');
        return;
      }
      mutate((prev) => ({
        ...prev,
        volleyballSessions: prev.volleyballSessions.filter(
          (s) => s.id !== sessionId,
        ),
        volleyballMatches: prev.volleyballMatches.filter(
          (m) => m.sessionId !== sessionId,
        ),
      }));
      showToast('已刪除排球場次');
    },
    [isAdmin, mutate, showToast],
  );

  const toggleSessionAttendee = useCallback(
    (sessionId: string, memberId: string) => {
      if (!isAdmin) {
        showToast('僅管理員可調整出席人員');
        return;
      }
      mutate((prev) => ({
        ...prev,
        volleyballSessions: prev.volleyballSessions.map((s) => {
          if (s.id !== sessionId) return s;
          const exists = s.attendeeIds.includes(memberId);
          const attendeeIds = exists
            ? s.attendeeIds.filter((id) => id !== memberId)
            : [...s.attendeeIds, memberId];
          const arrivedIds = exists
            ? s.arrivedIds.filter((id) => id !== memberId)
            : [...s.arrivedIds, memberId];
          return { ...s, attendeeIds, arrivedIds };
        }),
      }));
    },
    [isAdmin, mutate, showToast],
  );

  const toggleSessionCheckIn = useCallback(
    (sessionId: string, memberId: string) => {
      if (!canRecordMatches) {
        showToast('僅管理員或紀錄員可操作現場報到');
        return;
      }
      mutate((prev) => ({
        ...prev,
        volleyballSessions: prev.volleyballSessions.map((s) => {
          if (s.id !== sessionId) return s;
          const exists = s.arrivedIds.includes(memberId);
          const arrivedIds = exists
            ? s.arrivedIds.filter((id) => id !== memberId)
            : [...s.arrivedIds, memberId];
          const attendeeIds =
            !exists && !s.attendeeIds.includes(memberId)
              ? [...s.attendeeIds, memberId]
              : s.attendeeIds;
          return { ...s, attendeeIds, arrivedIds };
        }),
      }));
    },
    [canRecordMatches, mutate, showToast],
  );

  const setAllSessionCheckIn = useCallback(
    (sessionId: string, arrived: boolean) => {
      if (!canRecordMatches) {
        showToast('僅管理員或紀錄員可操作現場報到');
        return;
      }
      mutate((prev) => ({
        ...prev,
        volleyballSessions: prev.volleyballSessions.map((s) =>
          s.id === sessionId
            ? { ...s, arrivedIds: arrived ? [...s.attendeeIds] : [] }
            : s,
        ),
      }));
    },
    [canRecordMatches, mutate, showToast],
  );

  const runSessionAutoDraft = useCallback(
    (
      sessionId: string,
      scope: 'all' | 'from_r2' | string,
      useCheckedInOnly = false,
    ) => {
      if (!isAdmin) {
        showToast('僅管理員可進行排球重分與重抽');
        return;
      }
      const targetSession = state.volleyballSessions.find(
        (s) => s.id === sessionId,
      );
      if (!targetSession) return;

      const lb = deriveLeaderboardStats(
        state.members,
        state.volleyballSessions,
        state.volleyballMatches,
      );
      const winRates: Record<string, number> = {};
      lb.forEach((row) => {
        if (row.winRate !== null && row.gamesPlayed >= 2) {
          winRates[row.memberId] = row.winRate / 100;
        }
      });

      const roundKeys = getRoundKeys(targetSession.roundsCount);
      const pool =
        useCheckedInOnly &&
        targetSession.arrivedIds.length >= targetSession.teamCount
          ? targetSession.arrivedIds
          : targetSession.attendeeIds;

      let freeRoundKeys = roundKeys;
      const fixedRounds: typeof targetSession.drafts = {};
      if (scope === 'from_r2' && roundKeys.length > 1) {
        freeRoundKeys = roundKeys.slice(1);
        if (targetSession.drafts.R1) fixedRounds.R1 = targetSession.drafts.R1;
      } else if (scope !== 'all' && roundKeys.includes(scope)) {
        freeRoundKeys = [scope];
        roundKeys.forEach((rk) => {
          if (rk !== scope && targetSession.drafts[rk]) {
            fixedRounds[rk] = targetSession.drafts[rk];
          }
        });
      }

      const res = optimizeMultiRoundDraft({
        attendeeIds: pool,
        teamCount: targetSession.teamCount,
        freeRoundKeys,
        fixedRounds,
        members: state.members,
        rules: state.draftRules,
        playerWinRates: winRates,
        iterations: 4800,
        usePositionDraft: Boolean(targetSession.usePositionDraft),
      });

      mutate((prev) => ({
        ...prev,
        volleyballSessions: prev.volleyballSessions.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                drafts: res.drafts,
                positionAssignments: res.positionAssignments,
              }
            : s,
        ),
      }));
      showToast(
        targetSession.usePositionDraft
          ? `已完成男網專位平衡分隊（跨輪重複同隊：${res.repeatPairsCount}）`
          : `已完成智慧平衡分隊（跨輪重複同隊組數：${res.repeatPairsCount}）`,
      );
    },
    [
      isAdmin,
      mutate,
      showToast,
      state.draftRules,
      state.members,
      state.volleyballMatches,
      state.volleyballSessions,
    ],
  );

  const movePlayerInDraft = useCallback(
    (
      sessionId: string,
      roundKey: string,
      memberId: string,
      targetTeamKey: string,
    ) => {
      if (!isAdmin) {
        showToast('僅管理員可手動調整分隊名單');
        return;
      }
      mutate((prev) => ({
        ...prev,
        volleyballSessions: prev.volleyballSessions.map((s) => {
          if (s.id !== sessionId) return s;
          const teamKeys = getTeamKeys(s.teamCount);
          const curRound = s.drafts[roundKey] ?? {};
          const nextRound: Record<string, string[]> = {};
          teamKeys.forEach((tk) => {
            const filtered = (curRound[tk] ?? []).filter((id) => id !== memberId);
            nextRound[tk] =
              tk === targetTeamKey ? [...filtered, memberId] : filtered;
          });
          const nextDrafts = { ...s.drafts, [roundKey]: nextRound };
          return {
            ...s,
            drafts: nextDrafts,
            positionAssignments: s.usePositionDraft
              ? assignPositionsForDrafts(nextDrafts, prev.members)
              : s.positionAssignments,
          };
        }),
      }));
    },
    [isAdmin, mutate, showToast],
  );

  const setPlayerPositionInDraft = useCallback(
    (
      sessionId: string,
      roundKey: string,
      teamKey: string,
      memberId: string,
      position: VolleyballPosition,
    ) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        volleyballSessions: prev.volleyballSessions.map((s) => {
          if (s.id !== sessionId) return s;
          const curPos = s.positionAssignments ?? {};
          const curRound = curPos[roundKey] ?? {};
          const curTeam = curRound[teamKey] ?? {};
          return {
            ...s,
            positionAssignments: {
              ...curPos,
              [roundKey]: {
                ...curRound,
                [teamKey]: {
                  ...curTeam,
                  [memberId]: position,
                },
              },
            },
          };
        }),
      }));
    },
    [isAdmin, mutate],
  );

  const updateMemberPositionPrefs = useCallback(
    (memberId: string, prefs: PositionPreferences): boolean => {
      const check = validatePositionPreferences(prefs);
      if (!check.valid) {
        showToast(check.error ?? '請至少選擇 2 個排球專位志願');
        return false;
      }
      const cleaned: PositionPreferences = {};
      (['S', 'OH', 'MB', 'OP'] as VolleyballPosition[]).forEach((pos) => {
        const rk = prefs[pos];
        if (rk === 1 || rk === 2 || rk === 3 || rk === 4) {
          cleaned[pos] = rk;
        }
      });
      mutate((prev) => {
        const nextMembers = prev.members.map((m) =>
          m.id === memberId ? { ...m, positionPrefs: cleaned } : m,
        );
        return {
          ...prev,
          members: nextMembers,
          volleyballSessions: prev.volleyballSessions.map((s) =>
            s.usePositionDraft
              ? {
                  ...s,
                  positionAssignments: assignPositionsForDrafts(
                    s.drafts,
                    nextMembers,
                  ),
                }
              : s,
          ),
        };
      });
      showToast('已儲存排球專位志願序');
      return true;
    },
    [mutate, showToast],
  );

  const addDraftRule = useCallback(
    (rule: Omit<DraftRule, 'id'>) => {
      if (!isAdmin) {
        showToast('僅管理員可編輯分隊規則');
        return;
      }
      const id = `rule-${Date.now().toString(36)}`;
      mutate((prev) => ({
        ...prev,
        draftRules: [...prev.draftRules, { ...rule, id }],
      }));
      showToast(
        rule.type === 'bind' ? '已新增綁定同隊規則' : '已新增互斥分開規則',
      );
    },
    [isAdmin, mutate, showToast],
  );

  const toggleDraftRule = useCallback(
    (ruleId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        draftRules: prev.draftRules.map((r) =>
          r.id === ruleId ? { ...r, active: !r.active } : r,
        ),
      }));
    },
    [isAdmin, mutate],
  );

  const deleteDraftRule = useCallback(
    (ruleId: string) => {
      if (!isAdmin) {
        showToast('僅管理員可刪除分隊規則');
        return;
      }
      mutate((prev) => ({
        ...prev,
        draftRules: prev.draftRules.filter((r) => r.id !== ruleId),
      }));
      showToast('已刪除分隊規則');
    },
    [isAdmin, mutate, showToast],
  );

  const upsertMatchRecord = useCallback(
    (record: Omit<MatchRecord, 'id' | 'completedAt'> & { id?: string }) => {
      if (!canRecordMatches) {
        showToast('僅管理員或紀錄員可登錄比分');
        return;
      }
      const completedAt = new Date().toISOString();
      const existing = state.volleyballMatches.find(
        (m) =>
          (record.id && m.id === record.id) ||
          (m.sessionId === record.sessionId &&
            m.roundKey === record.roundKey &&
            m.gameNum === record.gameNum),
      );
      const nextEntry: MatchRecord = {
        ...record,
        id:
          existing?.id ??
          `match-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        completedAt,
      };

      mutate((prev) => {
        const existingIdx = prev.volleyballMatches.findIndex(
          (m) =>
            m.id === nextEntry.id ||
            (m.sessionId === record.sessionId &&
              m.roundKey === record.roundKey &&
              m.gameNum === record.gameNum),
        );
        const nextMatches = [...prev.volleyballMatches];
        if (existingIdx >= 0) {
          nextMatches[existingIdx] = nextEntry;
        } else {
          nextMatches.push(nextEntry);
        }
        return {
          ...prev,
          volleyballMatches: nextMatches,
        };
      });

      if (state.gasWebAppUrl) {
        void appendMatchToGas(state.gasWebAppUrl, nextEntry).catch(() => {});
      }
      showToast(
        `已儲存比分：${record.roundKey} 第${record.gameNum}場 (${record.teamA} ${record.scoreA} : ${record.scoreB} ${record.teamB})`,
      );
    },
    [canRecordMatches, mutate, showToast, state.gasWebAppUrl, state.volleyballMatches],
  );

  const deleteMatchRecord = useCallback(
    (matchId: string) => {
      if (!canRecordMatches) {
        showToast('僅管理員或紀錄員可刪除賽事紀錄');
        return;
      }
      mutate((prev) => ({
        ...prev,
        volleyballMatches: prev.volleyballMatches.filter((m) => m.id !== matchId),
      }));
      showToast('已刪除此場賽事紀錄');
    },
    [canRecordMatches, mutate, showToast],
  );

  /* =========================================
     3. 活動企劃 (EventHub) Mutations
     ========================================= */
  const updateEventPlan = useCallback(
    (patch: Partial<SpecialEventPlan>) => {
      if (!canRecordMatches) {
        showToast('僅管理員或紀錄員可更新活動企劃');
        return;
      }
      mutate((prev) => ({
        ...prev,
        eventPlan: { ...prev.eventPlan, ...patch },
      }));
    },
    [canRecordMatches, mutate, showToast],
  );

  const updateEventTeamMeta = useCallback(
    (roundKey: string, teamKey: string, patch: Partial<EventTeamMeta>) => {
      if (!isAdmin) return;
      mutate((prev) => {
        const roundMeta = prev.eventPlan.teamMetaByRound[roundKey] ?? {};
        const existing = roundMeta[teamKey] ?? {
          id: teamKey,
          customName: `第 ${teamKey} 小隊`,
          theme: '開心打球微醺乾杯',
          captainId: null,
        };
        return {
          ...prev,
          eventPlan: {
            ...prev.eventPlan,
            teamMetaByRound: {
              ...prev.eventPlan.teamMetaByRound,
              [roundKey]: {
                ...roundMeta,
                [teamKey]: { ...existing, ...patch },
              },
            },
          },
        };
      });
    },
    [isAdmin, mutate],
  );

  const addEventPhase = useCallback(() => {
    if (!isAdmin) return;
    mutate((prev) => ({
      ...prev,
      eventPlan: {
        ...prev.eventPlan,
        phases: [
          ...prev.eventPlan.phases,
          {
            id: `phase-${Date.now().toString(36)}`,
            icon: '⚡',
            name: `Phase ${prev.eventPlan.phases.length + 1} · 新階段規則`,
            scoring: '25 分制（可 Deuce）',
            faultRule: '請填寫失誤規則',
            loserPenalty: '請填寫敗隊懲罰或互動任務',
          },
        ],
      },
    }));
    showToast('已新增階段規則');
  }, [isAdmin, mutate, showToast]);

  const updateEventPhase = useCallback(
    (phaseId: string, patch: Partial<EventPhaseRule>) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          phases: prev.eventPlan.phases.map((p) =>
            p.id === phaseId ? { ...p, ...patch } : p,
          ),
        },
      }));
    },
    [isAdmin, mutate],
  );

  const deleteEventPhase = useCallback(
    (phaseId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          phases: prev.eventPlan.phases.filter((p) => p.id !== phaseId),
        },
      }));
      showToast('已刪除階段規則');
    },
    [isAdmin, mutate, showToast],
  );

  const addEventScheduleBlock = useCallback(() => {
    if (!isAdmin) return;
    mutate((prev) => ({
      ...prev,
      eventPlan: {
        ...prev.eventPlan,
        schedule: [
          ...prev.eventPlan.schedule,
          {
            id: `sch-${Date.now().toString(36)}`,
            time: '20:00',
            end: '21:00',
            kind: 'play',
            title: '新增活動流程時段',
            activityItems: ['請填寫球場活動內容'],
            crewItems: ['請填寫工作組執勤重點'],
          },
        ],
      },
    }));
    showToast('已新增雙欄流程時段');
  }, [isAdmin, mutate, showToast]);

  const updateEventScheduleBlock = useCallback(
    (blockId: string, patch: Partial<EventScheduleBlock>) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          schedule: prev.eventPlan.schedule.map((b) =>
            b.id === blockId ? { ...b, ...patch } : b,
          ),
        },
      }));
    },
    [isAdmin, mutate],
  );

  const deleteEventScheduleBlock = useCallback(
    (blockId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          schedule: prev.eventPlan.schedule.filter((b) => b.id !== blockId),
        },
      }));
      showToast('已刪除流程時段');
    },
    [isAdmin, mutate, showToast],
  );

  const reorderEventScheduleBlock = useCallback(
    (blockId: string, direction: 'up' | 'down') => {
      if (!isAdmin) return;
      mutate((prev) => {
        const list = [...prev.eventPlan.schedule];
        const idx = list.findIndex((b) => b.id === blockId);
        if (idx < 0) return prev;
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= list.length) return prev;
        [list[idx], list[swapIdx]] = [list[swapIdx], list[idx]];
        return {
          ...prev,
          eventPlan: { ...prev.eventPlan, schedule: list },
        };
      });
    },
    [isAdmin, mutate],
  );

  const addEventCrewGroup = useCallback(() => {
    if (!isAdmin) return;
    mutate((prev) => ({
      ...prev,
      eventPlan: {
        ...prev.eventPlan,
        crewGroups: [
          ...prev.eventPlan.crewGroups,
          {
            id: `crew-${Date.now().toString(36)}`,
            icon: '🛠️',
            name: '新增現場工作組',
            duty: '請填寫職責說明',
            leadIds: [],
            memberIds: [],
            tasks: ['請填寫執勤任務項目'],
          },
        ],
      },
    }));
    showToast('已新增現場工作組');
  }, [isAdmin, mutate, showToast]);

  const updateEventCrewGroup = useCallback(
    (groupId: string, patch: Partial<EventCrewGroup>) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          crewGroups: prev.eventPlan.crewGroups.map((g) =>
            g.id === groupId ? { ...g, ...patch } : g,
          ),
        },
      }));
    },
    [isAdmin, mutate],
  );

  const deleteEventCrewGroup = useCallback(
    (groupId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          crewGroups: prev.eventPlan.crewGroups.filter((g) => g.id !== groupId),
        },
      }));
      showToast('已刪除工作組');
    },
    [isAdmin, mutate, showToast],
  );

  const addEventRuleCard = useCallback(() => {
    if (!isAdmin) return;
    mutate((prev) => ({
      ...prev,
      eventPlan: {
        ...prev.eventPlan,
        rules: [
          ...prev.eventPlan.rules,
          {
            id: `rule-card-${Date.now().toString(36)}`,
            icon: '📌',
            title: '新增場地／活動規則',
            text: '請填寫規則內容說明',
          },
        ],
      },
    }));
    showToast('已新增規則卡');
  }, [isAdmin, mutate, showToast]);

  const updateEventRuleCard = useCallback(
    (ruleId: string, patch: Partial<EventRuleCard>) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          rules: prev.eventPlan.rules.map((r) =>
            r.id === ruleId ? { ...r, ...patch } : r,
          ),
        },
      }));
    },
    [isAdmin, mutate],
  );

  const deleteEventRuleCard = useCallback(
    (ruleId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          rules: prev.eventPlan.rules.filter((r) => r.id !== ruleId),
        },
      }));
      showToast('已刪除規則卡');
    },
    [isAdmin, mutate, showToast],
  );

  const toggleEventChecklist = useCallback(
    (itemId: string) => {
      if (!isAdmin) {
        showToast('僅管理員可切換裝備備妥狀態');
        return;
      }
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          checklist: prev.eventPlan.checklist.map((c) =>
            c.id === itemId ? { ...c, done: !c.done } : c,
          ),
        },
      }));
    },
    [isAdmin, mutate, showToast],
  );

  const updateChecklistItem = useCallback(
    (
      itemId: string,
      patch: Partial<Pick<EventChecklistItem, 'group' | 'text'>>,
    ) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          checklist: prev.eventPlan.checklist.map((c) =>
            c.id === itemId ? { ...c, ...patch } : c,
          ),
        },
      }));
    },
    [isAdmin, mutate],
  );

  const requestClaimChecklistItem = useCallback(
    (itemId: string, memberId: string, note = '') => {
      if (!memberId) {
        showToast('請先選擇您的名字再認領裝備');
        return;
      }
      const cleanNote = note.trim();
      if (isAdmin) {
        mutate((prev) => ({
          ...prev,
          eventPlan: {
            ...prev.eventPlan,
            checklist: prev.eventPlan.checklist.map((c) => {
              if (c.id !== itemId) return c;
              const existing = c.claimedByMemberIds ?? [];
              if (existing.includes(memberId)) return c;
              return { ...c, claimedByMemberIds: [...existing, memberId] };
            }),
          },
        }));
        showToast('已直接指派攜帶負責人');
        return;
      }
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          checklist: prev.eventPlan.checklist.map((c) => {
            if (c.id !== itemId) return c;
            const approved = c.claimedByMemberIds ?? [];
            const pending = c.pendingClaims ?? [];
            if (
              approved.includes(memberId) ||
              pending.some((p) => p.memberId === memberId)
            ) {
              return c;
            }
            return {
              ...c,
              pendingClaims: [
                ...pending,
                {
                  id: `clm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
                  memberId,
                  note: cleanNote || undefined,
                  requestedAt: new Date().toISOString(),
                },
              ],
            };
          }),
        },
      }));
      showToast('已送出裝備認領申請，等待管理員審核');
    },
    [isAdmin, mutate, showToast],
  );

  const cancelChecklistClaimRequest = useCallback(
    (itemId: string, requestId: string) => {
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          checklist: prev.eventPlan.checklist.map((c) =>
            c.id !== itemId
              ? c
              : {
                  ...c,
                  pendingClaims: (c.pendingClaims ?? []).filter(
                    (p) => p.id !== requestId,
                  ),
                },
          ),
        },
      }));
      showToast('已取消認領申請');
    },
    [mutate, showToast],
  );

  const approveChecklistClaim = useCallback(
    (itemId: string, requestId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          checklist: prev.eventPlan.checklist.map((c) => {
            if (c.id !== itemId) return c;
            const req = (c.pendingClaims ?? []).find((p) => p.id === requestId);
            if (!req) return c;
            const approved = c.claimedByMemberIds ?? [];
            return {
              ...c,
              claimedByMemberIds: approved.includes(req.memberId)
                ? approved
                : [...approved, req.memberId],
              pendingClaims: (c.pendingClaims ?? []).filter(
                (p) => p.id !== requestId,
              ),
            };
          }),
        },
      }));
      showToast('已核准裝備認領');
    },
    [isAdmin, mutate, showToast],
  );

  const rejectChecklistClaim = useCallback(
    (itemId: string, requestId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          checklist: prev.eventPlan.checklist.map((c) =>
            c.id !== itemId
              ? c
              : {
                  ...c,
                  pendingClaims: (c.pendingClaims ?? []).filter(
                    (p) => p.id !== requestId,
                  ),
                },
          ),
        },
      }));
      showToast('已婉拒裝備認領申請');
    },
    [isAdmin, mutate, showToast],
  );

  const removeChecklistClaimer = useCallback(
    (itemId: string, memberId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          checklist: prev.eventPlan.checklist.map((c) =>
            c.id !== itemId
              ? c
              : {
                  ...c,
                  claimedByMemberIds: (c.claimedByMemberIds ?? []).filter(
                    (id) => id !== memberId,
                  ),
                },
          ),
        },
      }));
    },
    [isAdmin, mutate],
  );

  const proposeChecklistItem = useCallback(
    (input: {
      group: string;
      text: string;
      proposedByMemberId?: string;
      alsoClaim?: boolean;
    }) => {
      const cleanText = input.text.trim();
      const cleanGroup = input.group.trim() || '團員補充裝備';
      if (!cleanText) return;
      const id = `chk-${Date.now().toString(36)}`;
      const claimerId = input.alsoClaim ? input.proposedByMemberId : undefined;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          checklist: [
            ...prev.eventPlan.checklist,
            {
              id,
              group: cleanGroup,
              text: cleanText,
              done: false,
              approvalStatus: isAdmin ? 'approved' : 'pending',
              proposedByMemberId: input.proposedByMemberId,
              claimedByMemberIds: isAdmin && claimerId ? [claimerId] : [],
              pendingClaims:
                !isAdmin && claimerId
                  ? [
                      {
                        id: `clm-${Date.now().toString(36)}`,
                        memberId: claimerId,
                        requestedAt: new Date().toISOString(),
                      },
                    ]
                  : [],
            },
          ],
        },
      }));
      showToast(
        isAdmin
          ? `已新增準備清單項目：${cleanText}`
          : '已提議新增裝備，等待管理員審核上架',
      );
    },
    [isAdmin, mutate, showToast],
  );

  const approveChecklistItem = useCallback(
    (itemId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          checklist: prev.eventPlan.checklist.map((c) => {
            if (c.id !== itemId) return c;
            const pendingClaimerIds = (c.pendingClaims ?? []).map(
              (p) => p.memberId,
            );
            const mergedClaimers = Array.from(
              new Set([...(c.claimedByMemberIds ?? []), ...pendingClaimerIds]),
            );
            return {
              ...c,
              approvalStatus: 'approved',
              claimedByMemberIds: mergedClaimers,
              pendingClaims: [],
            };
          }),
        },
      }));
      showToast('已核准並上架此準備清單項目');
    },
    [isAdmin, mutate, showToast],
  );

  const deleteChecklistItem = useCallback(
    (itemId: string) => {
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          checklist: prev.eventPlan.checklist.filter((c) => c.id !== itemId),
        },
      }));
      showToast('已移除準備清單項目');
    },
    [mutate, showToast],
  );

  const adjustEventDelay = useCallback(
    (deltaMin: number) => {
      if (!canRecordMatches) return;
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          delayMin: prev.eventPlan.delayMin + deltaMin,
        },
      }));
    },
    [canRecordMatches, mutate],
  );

  /* =========================================
     4. 分車地圖、分站載人與時間預估 Mutations
     ========================================= */
  const updateCar = useCallback(
    (leg: CarLeg, carId: string, patch: Partial<CarAssignment>) => {
      mutate((prev) => ({
        ...prev,
        carsByLeg: {
          ...prev.carsByLeg,
          [leg]: prev.carsByLeg[leg].map((c) =>
            c.id === carId ? { ...c, ...patch } : c,
          ),
        },
      }));
    },
    [mutate],
  );

  const addCar = useCallback(
    (leg: CarLeg) => {
      mutate((prev) => {
        const list = prev.carsByLeg[leg];
        const idx = list.length + 1;
        const newCar: CarAssignment = {
          id: `car-${Date.now().toString(36)}`,
          name: `Car ${idx} · 新增車次`,
          color: CAR_COLORS[(idx - 1) % CAR_COLORS.length],
          driverId: null,
          originLabel: '台北出發點',
          originLat: 25.0478,
          originLng: 121.517,
          destinationLabel: NOAH_VENUE_COORD.label,
          destinationLat: NOAH_VENUE_COORD.lat,
          destinationLng: NOAH_VENUE_COORD.lng,
          seatCapacity: 5,
          timingMode: leg === 'return' ? 'depart_at' : 'arrive_by',
          targetTime: leg === 'return' ? '19:00' : '11:30',
          stops: [
            {
              id: `stop-${Date.now().toString(36)}`,
              label: '第一集合上車站',
              lat: 25.041,
              lng: 121.55,
              dwellMinutes: 4,
              passengerIds: [],
            },
          ],
          routeNote: '由車長或管理員設定分站載人順序',
        };
        return {
          ...prev,
          carsByLeg: { ...prev.carsByLeg, [leg]: [...list, newCar] },
        };
      });
      showToast('已新增車次與預設停靠站');
    },
    [mutate, showToast],
  );

  const deleteCar = useCallback(
    (leg: CarLeg, carId: string) => {
      mutate((prev) => ({
        ...prev,
        carsByLeg: {
          ...prev.carsByLeg,
          [leg]: prev.carsByLeg[leg].filter((c) => c.id !== carId),
        },
      }));
      showToast('已移除車次（原乘客回到未分車名單）');
    },
    [mutate, showToast],
  );

  const setCarDriver = useCallback(
    (leg: CarLeg, carId: string, driverId: string | null) => {
      mutate((prev) => {
        const driverMember = driverId
          ? prev.members.find((m) => m.id === driverId)
          : null;

        const nextCars = prev.carsByLeg[leg].map((car) => {
          // Strip driverId from any stop passenger list across all cars
          const cleanedStops = car.stops.map((st) => ({
            ...st,
            passengerIds: driverId
              ? st.passengerIds.filter((pid) => pid !== driverId)
              : st.passengerIds,
          }));

          if (car.id === carId) {
            return {
              ...car,
              driverId,
              originLabel:
                driverMember && leg === 'outbound'
                  ? `${driverMember.pickupLabel}（車長發車）`
                  : car.originLabel,
              originLat:
                driverMember && leg === 'outbound'
                  ? driverMember.lat
                  : car.originLat,
              originLng:
                driverMember && leg === 'outbound'
                  ? driverMember.lng
                  : car.originLng,
              stops: cleanedStops,
            };
          }

          return {
            ...car,
            driverId:
              driverId && car.driverId === driverId ? null : car.driverId,
            stops: cleanedStops,
          };
        });

        return {
          ...prev,
          carsByLeg: { ...prev.carsByLeg, [leg]: nextCars },
        };
      });
      showToast('已更新車長設定');
    },
    [mutate, showToast],
  );

  const addCarStop = useCallback(
    (leg: CarLeg, carId: string, stop?: Partial<CarPickupStop>) => {
      mutate((prev) => ({
        ...prev,
        carsByLeg: {
          ...prev.carsByLeg,
          [leg]: prev.carsByLeg[leg].map((car) => {
            if (car.id !== carId) return car;
            const idx = car.stops.length + 1;
            const last = car.stops[car.stops.length - 1];
            const newStop: CarPickupStop = {
              id: `stop-${Date.now().toString(36)}-${idx}`,
              label: stop?.label ?? `第 ${idx} 停靠站`,
              lat: stop?.lat ?? (last ? Number((last.lat - 0.012).toFixed(4)) : 25.041),
              lng: stop?.lng ?? (last ? Number((last.lng - 0.012).toFixed(4)) : 121.545),
              dwellMinutes: stop?.dwellMinutes ?? 4,
              passengerIds: stop?.passengerIds ?? [],
              note: stop?.note,
            };
            return { ...car, stops: [...car.stops, newStop] };
          }),
        },
      }));
      showToast('已新增分站停靠點');
    },
    [mutate, showToast],
  );

  const updateCarStop = useCallback(
    (
      leg: CarLeg,
      carId: string,
      stopId: string,
      patch: Partial<CarPickupStop>,
    ) => {
      mutate((prev) => ({
        ...prev,
        carsByLeg: {
          ...prev.carsByLeg,
          [leg]: prev.carsByLeg[leg].map((car) =>
            car.id !== carId
              ? car
              : {
                  ...car,
                  stops: car.stops.map((st) =>
                    st.id === stopId ? { ...st, ...patch } : st,
                  ),
                },
          ),
        },
      }));
    },
    [mutate],
  );

  const reorderCarStop = useCallback(
    (
      leg: CarLeg,
      carId: string,
      stopId: string,
      direction: 'up' | 'down',
    ) => {
      mutate((prev) => ({
        ...prev,
        carsByLeg: {
          ...prev.carsByLeg,
          [leg]: prev.carsByLeg[leg].map((car) => {
            if (car.id !== carId) return car;
            const idx = car.stops.findIndex((s) => s.id === stopId);
            if (idx < 0) return car;
            const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
            if (swapIdx < 0 || swapIdx >= car.stops.length) return car;
            const nextStops = [...car.stops];
            [nextStops[idx], nextStops[swapIdx]] = [
              nextStops[swapIdx],
              nextStops[idx],
            ];
            return { ...car, stops: nextStops };
          }),
        },
      }));
    },
    [mutate],
  );

  const deleteCarStop = useCallback(
    (leg: CarLeg, carId: string, stopId: string) => {
      mutate((prev) => ({
        ...prev,
        carsByLeg: {
          ...prev.carsByLeg,
          [leg]: prev.carsByLeg[leg].map((car) =>
            car.id !== carId
              ? car
              : {
                  ...car,
                  stops: car.stops.filter((st) => st.id !== stopId),
                },
          ),
        },
      }));
      showToast('已刪除此停靠站（站上乘客已移回未分車名單）');
    },
    [mutate, showToast],
  );

  const assignPassengerToStop = useCallback(
    (
      leg: CarLeg,
      memberId: string,
      targetCarId: string | null,
      targetStopId?: string,
    ) => {
      mutate((prev) => {
        const member = prev.members.find((m) => m.id === memberId);
        const nextCars = prev.carsByLeg[leg].map((car) => {
          const nextDriver = car.driverId === memberId ? null : car.driverId;
          let nextStops = car.stops.map((st) => ({
            ...st,
            passengerIds: st.passengerIds.filter((pid) => pid !== memberId),
          }));

          if (targetCarId && car.id === targetCarId) {
            if (nextStops.length === 0) {
              nextStops = [
                {
                  id: `stop-${Date.now().toString(36)}`,
                  label: member ? `${member.pickupLabel}站` : '第 1 停靠站',
                  lat: member?.lat ?? car.originLat,
                  lng: member?.lng ?? car.originLng,
                  dwellMinutes: 4,
                  passengerIds: [memberId],
                },
              ];
            } else {
              const chosenId = targetStopId || nextStops[nextStops.length - 1].id;
              nextStops = nextStops.map((st) =>
                st.id === chosenId
                  ? { ...st, passengerIds: [...st.passengerIds, memberId] }
                  : st,
              );
            }
          }

          return {
            ...car,
            driverId: nextDriver,
            stops: nextStops,
          };
        });

        return {
          ...prev,
          carsByLeg: { ...prev.carsByLeg, [leg]: nextCars },
        };
      });
    },
    [mutate],
  );

  const copyOutboundToReturn = useCallback(() => {
    mutate((prev) => ({
      ...prev,
      carsByLeg: {
        ...prev.carsByLeg,
        return: prev.carsByLeg.outbound.map((c) => ({
          ...c,
          id: `${c.id}-ret-${Date.now().toString(36).slice(-3)}`,
          originLabel: '台中慶功點出發',
          originLat: 24.1636,
          originLng: 120.6528,
          destinationLabel: c.originLabel.replace('（車長發車）', '（返抵）'),
          destinationLat: c.originLat,
          destinationLng: c.originLng,
          timingMode: 'depart_at',
          targetTime: '19:00',
          stops: [...c.stops]
            .reverse()
            .map((st, idx) => ({
              ...st,
              id: `${st.id}-ret-${idx}`,
              passengerIds: [...st.passengerIds],
            })),
          routeNote: '19:00 台中出發北上依序送返各分站',
        })),
      },
    }));
    showToast('已由去程分站設定反轉同步至回程（19:00 發車順推）');
  }, [mutate, showToast]);

  const resetCarsToSuggested = useCallback(() => {
    if (!canEditCarpool) return;
    mutate((prev) => ({
      ...prev,
      carsByLeg: createSuggestedCars(),
    }));
    showToast('已還原為預設 5 車順路分站路線');
  }, [canEditCarpool, mutate, showToast]);

  const addLandmark = useCallback(
    (partial?: Partial<Omit<TaichungLandmark, 'id'>>) => {
      if (!isAdmin) return;
      const id = `lm-${Date.now().toString(36)}`;
      mutate((prev) => ({
        ...prev,
        landmarks: [
          ...prev.landmarks,
          {
            id,
            name: partial?.name?.trim() || '新增地標景點',
            category: partial?.category ?? 'food_fun',
            dayTag: partial?.dayTag ?? '行程地標',
            addressHint: partial?.addressHint ?? '台中市',
            description: partial?.description ?? '點擊編輯地標說明與座標',
            lat: partial?.lat ?? 24.175,
            lng: partial?.lng ?? 120.64,
            mapsUrl:
              partial?.mapsUrl ||
              'https://www.google.com/maps/search/?api=1&query=台中',
            highlightNote: partial?.highlightNote,
          },
        ],
      }));
      showToast('已新增地圖地標');
    },
    [isAdmin, mutate, showToast],
  );

  const updateLandmark = useCallback(
    (id: string, patch: Partial<TaichungLandmark>) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        landmarks: prev.landmarks.map((lm) =>
          lm.id === id ? { ...lm, ...patch } : lm,
        ),
      }));
    },
    [isAdmin, mutate],
  );

  const deleteLandmark = useCallback(
    (id: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        landmarks: prev.landmarks.filter((lm) => lm.id !== id),
      }));
      showToast('已刪除地圖地標');
    },
    [isAdmin, mutate, showToast],
  );

  /* =========================================
     5. 後勤：簡化版報帳、分房、分工、人員管理
     ========================================= */
  const addReimbursement = useCallback(
    (
      entry: Omit<
        ReimbursementEntry,
        'id' | 'createdAt' | 'settledByTreasurer'
      >,
    ) => {
      const nextItem: ReimbursementEntry = {
        ...entry,
        id: `reimb-${Date.now().toString(36)}`,
        createdAt: new Date().toISOString(),
        settledByTreasurer: false,
      };
      mutate((prev) => ({
        ...prev,
        reimbursements: [nextItem, ...prev.reimbursements],
      }));
      if (state.gasWebAppUrl) {
        void appendReimbursementToGas(state.gasWebAppUrl, nextItem).catch(
          () => {},
        );
      }
      showToast(`已登記報帳：${entry.title}`);
    },
    [mutate, showToast, state.gasWebAppUrl],
  );

  const toggleReimbursementSettled = useCallback(
    (id: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        reimbursements: prev.reimbursements.map((e) =>
          e.id === id
            ? { ...e, settledByTreasurer: !e.settledByTreasurer }
            : e,
        ),
      }));
    },
    [isAdmin, mutate],
  );

  const deleteReimbursement = useCallback(
    (id: string) => {
      mutate((prev) => ({
        ...prev,
        reimbursements: prev.reimbursements.filter((e) => e.id !== id),
      }));
      showToast('已刪除報帳紀錄');
    },
    [mutate, showToast],
  );

  const addRoom = useCallback(() => {
    if (!isAdmin) return;
    mutate((prev) => ({
      ...prev,
      rooms: [
        ...prev.rooms,
        {
          id: `room-${Date.now().toString(36)}`,
          name: `房型 ${prev.rooms.length + 1} · 新增房間`,
          capacity: 4,
          genderHint: 'mixed',
          memberIds: [],
        },
      ],
    }));
    showToast('已新增烈美館房間');
  }, [isAdmin, mutate, showToast]);

  const updateRoom = useCallback(
    (roomId: string, patch: Partial<RoomItem>) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId ? { ...r, ...patch } : r,
        ),
      }));
    },
    [isAdmin, mutate],
  );

  const deleteRoom = useCallback(
    (roomId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        rooms: prev.rooms.filter((r) => r.id !== roomId),
      }));
      showToast('已刪除房間');
    },
    [isAdmin, mutate, showToast],
  );

  const assignMemberToRoom = useCallback(
    (memberId: string, targetRoomId: string | null) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        rooms: prev.rooms.map((room) => {
          const filtered = room.memberIds.filter((id) => id !== memberId);
          if (targetRoomId && room.id === targetRoomId) {
            return { ...room, memberIds: [...filtered, memberId] };
          }
          return { ...room, memberIds: filtered };
        }),
      }));
    },
    [isAdmin, mutate],
  );

  const addDutyGroup = useCallback(() => {
    if (!isAdmin) return;
    mutate((prev) => ({
      ...prev,
      duties: [
        ...prev.duties,
        {
          id: `duty-${Date.now().toString(36)}`,
          code: String.fromCharCode(65 + prev.duties.length),
          title: '新增分工組別',
          timeLabel: '時段待定',
          description: '點擊編輯任務說明與目標人數',
          targetCount: 2,
          memberIds: [],
          pendingMemberIds: [],
          approvalStatus: 'approved',
        },
      ],
    }));
    showToast('已新增分工組別');
  }, [isAdmin, mutate, showToast]);

  const proposeDutyGroup = useCallback(
    (input: {
      code?: string;
      title: string;
      timeLabel: string;
      description: string;
      targetCount: number;
      proposedByMemberId?: string;
      alsoJoin?: boolean;
    }) => {
      const cleanTitle = input.title.trim();
      if (!cleanTitle) return;
      const id = `duty-${Date.now().toString(36)}`;
      const joiner = input.alsoJoin ? input.proposedByMemberId : undefined;
      mutate((prev) => ({
        ...prev,
        duties: [
          ...prev.duties,
          {
            id,
            code:
              input.code?.trim() ||
              String.fromCharCode(65 + prev.duties.length),
            title: cleanTitle,
            timeLabel: input.timeLabel.trim() || '時段待定',
            description: input.description.trim() || '團員提議之工作組',
            targetCount: Math.max(1, Math.min(20, Math.round(input.targetCount) || 2)),
            memberIds: isAdmin && joiner ? [joiner] : [],
            pendingMemberIds: !isAdmin && joiner ? [joiner] : [],
            approvalStatus: isAdmin ? 'approved' : 'pending',
            proposedByMemberId: input.proposedByMemberId,
          },
        ],
      }));
      showToast(
        isAdmin
          ? `已新增分工組別：${cleanTitle}`
          : '已送出新增分工組別提議，等待管理員審核',
      );
    },
    [isAdmin, mutate, showToast],
  );

  const approveDutyGroup = useCallback(
    (dutyId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        duties: prev.duties.map((d) => {
          if (d.id !== dutyId) return d;
          const mergedMembers = Array.from(
            new Set([...d.memberIds, ...(d.pendingMemberIds ?? [])]),
          );
          return {
            ...d,
            approvalStatus: 'approved',
            memberIds: mergedMembers,
            pendingMemberIds: [],
          };
        }),
      }));
      showToast('已核准上架此分工組別');
    },
    [isAdmin, mutate, showToast],
  );

  const updateDutyGroup = useCallback(
    (dutyId: string, patch: Partial<DutyGroup>) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        duties: prev.duties.map((d) =>
          d.id === dutyId ? { ...d, ...patch } : d,
        ),
      }));
    },
    [isAdmin, mutate],
  );

  const deleteDutyGroup = useCallback(
    (dutyId: string) => {
      mutate((prev) => ({
        ...prev,
        duties: prev.duties.filter((d) => d.id !== dutyId),
      }));
      showToast('已移除分工組別');
    },
    [mutate, showToast],
  );

  const toggleMemberInDuty = useCallback(
    (dutyId: string, memberId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        duties: prev.duties.map((d) => {
          if (d.id !== dutyId) return d;
          const exists = d.memberIds.includes(memberId);
          return {
            ...d,
            memberIds: exists
              ? d.memberIds.filter((id) => id !== memberId)
              : [...d.memberIds, memberId],
            pendingMemberIds: (d.pendingMemberIds ?? []).filter(
              (id) => id !== memberId,
            ),
          };
        }),
      }));
    },
    [isAdmin, mutate],
  );

  const requestJoinDuty = useCallback(
    (dutyId: string, memberId: string) => {
      if (!memberId) {
        showToast('請先選擇您的名字再登記分工');
        return;
      }
      if (isAdmin) {
        toggleMemberInDuty(dutyId, memberId);
        return;
      }
      mutate((prev) => ({
        ...prev,
        duties: prev.duties.map((d) => {
          if (d.id !== dutyId) return d;
          const pending = d.pendingMemberIds ?? [];
          if (d.memberIds.includes(memberId) || pending.includes(memberId)) {
            return d;
          }
          return {
            ...d,
            pendingMemberIds: [...pending, memberId],
          };
        }),
      }));
      showToast('已送出分工登記申請，等待管理員審核');
    },
    [isAdmin, mutate, showToast, toggleMemberInDuty],
  );

  const cancelDutySignup = useCallback(
    (dutyId: string, memberId: string) => {
      mutate((prev) => ({
        ...prev,
        duties: prev.duties.map((d) =>
          d.id !== dutyId
            ? d
            : {
                ...d,
                pendingMemberIds: (d.pendingMemberIds ?? []).filter(
                  (id) => id !== memberId,
                ),
              },
        ),
      }));
      showToast('已取消分工登記申請');
    },
    [mutate, showToast],
  );

  const approveDutySignup = useCallback(
    (dutyId: string, memberId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        duties: prev.duties.map((d) => {
          if (d.id !== dutyId) return d;
          const nextMembers = d.memberIds.includes(memberId)
            ? d.memberIds
            : [...d.memberIds, memberId];
          return {
            ...d,
            memberIds: nextMembers,
            pendingMemberIds: (d.pendingMemberIds ?? []).filter(
              (id) => id !== memberId,
            ),
          };
        }),
      }));
      showToast('已核准分工登記');
    },
    [isAdmin, mutate, showToast],
  );

  const rejectDutySignup = useCallback(
    (dutyId: string, memberId: string) => {
      if (!isAdmin) return;
      mutate((prev) => ({
        ...prev,
        duties: prev.duties.map((d) =>
          d.id !== dutyId
            ? d
            : {
                ...d,
                pendingMemberIds: (d.pendingMemberIds ?? []).filter(
                  (id) => id !== memberId,
                ),
              },
        ),
      }));
      showToast('已婉拒分工登記');
    },
    [isAdmin, mutate, showToast],
  );

  const addMember = useCallback(
    (member: Omit<Member, 'id'>) => {
      const id = `m_${Date.now().toString(36)}`;
      mutate((prev) => ({
        ...prev,
        members: [...prev.members, { ...member, id }],
      }));
      showToast(`已新增成員：${member.name}`);
    },
    [mutate, showToast],
  );

  const updateMember = useCallback(
    (id: string, patch: Partial<Member>) => {
      mutate((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.id === id ? { ...m, ...patch } : m,
        ),
      }));
    },
    [mutate],
  );

  const deleteMember = useCallback(
    (id: string) => {
      mutate((prev) => {
        const cleanCars = (cars: CarAssignment[]) =>
          cars.map((c) => ({
            ...c,
            driverId: c.driverId === id ? null : c.driverId,
            stops: c.stops.map((st) => ({
              ...st,
              passengerIds: st.passengerIds.filter((pid) => pid !== id),
            })),
          }));

        return {
          ...prev,
          members: prev.members.filter((m) => m.id !== id),
          carsByLeg: {
            outbound: cleanCars(prev.carsByLeg.outbound),
            local: cleanCars(prev.carsByLeg.local),
            return: cleanCars(prev.carsByLeg.return),
          },
          rooms: prev.rooms.map((r) => ({
            ...r,
            memberIds: r.memberIds.filter((mid) => mid !== id),
          })),
          duties: prev.duties.map((d) => ({
            ...d,
            memberIds: d.memberIds.filter((mid) => mid !== id),
            pendingMemberIds: (d.pendingMemberIds ?? []).filter(
              (mid) => mid !== id,
            ),
          })),
          eventPlan: {
            ...prev.eventPlan,
            checklist: prev.eventPlan.checklist.map((c) => ({
              ...c,
              claimedByMemberIds: (c.claimedByMemberIds ?? []).filter(
                (mid) => mid !== id,
              ),
              pendingClaims: (c.pendingClaims ?? []).filter(
                (p) => p.memberId !== id,
              ),
            })),
          },
          volleyballSessions: prev.volleyballSessions.map((s) => ({
            ...s,
            attendeeIds: s.attendeeIds.filter((mid) => mid !== id),
            arrivedIds: s.arrivedIds.filter((mid) => mid !== id),
            drafts: Object.fromEntries(
              Object.entries(s.drafts).map(([rk, teams]) => [
                rk,
                Object.fromEntries(
                  Object.entries(teams).map(([tk, list]) => [
                    tk,
                    list.filter((mid) => mid !== id),
                  ]),
                ),
              ]),
            ),
          })),
        };
      });
      if (whoAmIId === id) setWhoAmIId('');
      showToast('已移除成員');
    },
    [mutate, setWhoAmIId, showToast, whoAmIId],
  );

  /* =========================================
     系統設定與 GAS 同步
     ========================================= */
  const updateRolePins = useCallback(
    (patch: Partial<RolePins>) => {
      mutate((prev) => ({
        ...prev,
        rolePins: { ...prev.rolePins, ...patch },
      }));
      showToast('已更新身分密碼設定');
    },
    [mutate, showToast],
  );

  const setGasWebAppUrl = useCallback(
    (url: string) => {
      mutate((prev) => ({ ...prev, gasWebAppUrl: url.trim() }));
      showToast('已儲存 GAS API 網址設定');
    },
    [mutate, showToast],
  );

  const pullFromGas = useCallback(async () => {
    setSyncStatus('syncing');
    const targetUrl = getEffectiveGasUrl(latestStateRef.current.gasWebAppUrl);
    try {
      const cloud = await fetchStateFromGas(targetUrl);
      if (cloud) {
        lastCloudUpdatedRef.current = cloud.lastUpdated;
        gasDirtyRef.current = false;
        setHasPendingChanges(false);
        setState(cloud);
        setLastSyncedAt(new Date().toISOString());
        showToast('已從雲端資料庫同步最新資料');
      } else {
        showToast('雲端資料庫目前尚無資料，保留本機資料');
      }
      setLastSyncError(null);
      setSyncStatus('synced');
    } catch (err) {
      setLastSyncError(formatSyncError(err));
      setSyncStatus('error');
      throw err;
    }
  }, [showToast]);

  const pushToGasNow = useCallback(async () => {
    setSyncStatus('syncing');
    const snapshot = latestStateRef.current;
    const targetUrl = getEffectiveGasUrl(snapshot.gasWebAppUrl);
    try {
      const res = inGasIframe
        ? await pushStateToGasNative(
            snapshot,
            lastCloudUpdatedRef.current,
            targetUrl,
          )
        : await pushStateToGas(
            targetUrl,
            snapshot,
            lastCloudUpdatedRef.current,
          );
      const isStillLatest =
        latestStateRef.current.lastUpdated === snapshot.lastUpdated;
      if (isStillLatest) {
        gasDirtyRef.current = false;
        setHasPendingChanges(false);
      }
      if (res?.savedAt) lastCloudUpdatedRef.current = res.savedAt;
      if (res?.merged && res.state && isStillLatest) {
        setState(migrateTripState(res.state));
      }
      setLastSyncError(null);
      setLastSyncedAt(new Date().toISOString());
      setSyncStatus('synced');
      showToast(
        res?.merged
          ? '已自動合併最新協作資料並同步至雲端'
          : '已將最新資料同步至雲端資料庫',
      );
    } catch (err) {
      setLastSyncError(formatSyncError(err));
      setSyncStatus('error');
      throw err;
    }
  }, [inGasIframe, showToast]);

  const refreshFromCloud = useCallback(async () => {
    const currentUrl = getEffectiveGasUrl(latestStateRef.current.gasWebAppUrl);
    if (!inGasIframe && !currentUrl) return;
    setSyncStatus('syncing');

    // 若本機尚有未成功上傳的變更，點擊同步優先重試上傳，避免覆蓋剛編輯好的資料
    if (gasDirtyRef.current) {
      const snapshot = latestStateRef.current;
      try {
        const res = inGasIframe
          ? await pushStateToGasNative(
              snapshot,
              lastCloudUpdatedRef.current,
              currentUrl,
            )
          : await pushStateToGas(
              currentUrl,
              snapshot,
              lastCloudUpdatedRef.current,
            );
        const isStillLatest =
          latestStateRef.current.lastUpdated === snapshot.lastUpdated;
        if (isStillLatest) {
          gasDirtyRef.current = false;
          setHasPendingChanges(false);
        }
        if (res?.savedAt) lastCloudUpdatedRef.current = res.savedAt;
        if (res?.merged && res.state && isStillLatest) {
          setState(migrateTripState(res.state));
        }
        setLastSyncError(null);
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('synced');
        showToast(
          res?.merged
            ? '已合併最新協作資料並上傳至雲端'
            : '已成功將您的編輯同步至雲端',
        );
      } catch (err) {
        const msg = formatSyncError(err);
        setLastSyncError(msg);
        setSyncStatus('error');
        showToast(`上傳同步失敗：${msg}`);
      }
      return;
    }

    try {
      const cloud = inGasIframe
        ? await fetchStateFromGasNative(currentUrl)
        : await fetchStateFromGas(currentUrl);
      if (cloud) {
        lastCloudUpdatedRef.current = cloud.lastUpdated;
        setState(cloud);
        setLastSyncedAt(new Date().toISOString());
        showToast('已重新拉取雲端最新資料');
      } else {
        showToast('雲端目前為初始狀態');
      }
      setLastSyncError(null);
      setSyncStatus('synced');
    } catch (err) {
      const msg = formatSyncError(err);
      setLastSyncError(msg);
      setSyncStatus('error');
      showToast(`雲端同步失敗：${msg}`);
    }
  }, [inGasIframe, showToast]);

  const importStateJson = useCallback(
    (jsonText: string) => {
      const parsed = JSON.parse(jsonText) as TripState;
      if (!parsed.members || !parsed.volleyballSessions) {
        throw new Error('JSON 備份檔格式不正確（請使用 v2 備份檔）');
      }
      setState(parsed);
      showToast('已還原 JSON 備份資料');
    },
    [showToast],
  );

  const resetAllToDefaults = useCallback(() => {
    const fresh = createInitialTripState();
    setState(fresh);
    showToast('已重設為 21 人初始預設資料');
  }, [showToast]);

  const pendingDutyCount = state.duties.reduce(
    (sum, d) =>
      sum +
      (d.approvalStatus === 'pending' ? 1 : 0) +
      (d.approvalStatus !== 'pending' ? (d.pendingMemberIds?.length ?? 0) : 0),
    0,
  );
  const pendingChecklistCount = state.eventPlan.checklist.reduce(
    (sum, c) =>
      sum +
      (c.approvalStatus === 'pending' ? 1 : 0) +
      (c.approvalStatus !== 'pending' ? (c.pendingClaims?.length ?? 0) : 0),
    0,
  );
  const pendingApprovalCount = pendingDutyCount + pendingChecklistCount;

  return (
    <TripContext.Provider
      value={{
        state,
        activeTab,
        setActiveTab,
        focusedSessionId,
        setFocusedSessionId,
        courtModeSessionId,
        openCourtMode,
        closeCourtMode,
        focusedMapLeg,
        setFocusedMapLeg,
        theme,
        toggleTheme,
        whoAmIId,
        setWhoAmIId,
        role,
        isAdmin,
        canEditCarpool,
        canRecordMatches,
        switchRole,
        syncStatus,
        lastSyncedAt,
        lastSyncError,
        hasPendingChanges,
        isCloudSyncEnabled,
        refreshFromCloud,
        toastMessage,
        showToast,
        updateTripMeta,
        updateItineraryChoices,
        updateItineraryOverride,
        addExtraItineraryItem,
        updateExtraItineraryItem,
        deleteExtraItineraryItem,
        addVolleyballSession,
        updateVolleyballSession,
        deleteVolleyballSession,
        toggleSessionAttendee,
        toggleSessionCheckIn,
        setAllSessionCheckIn,
        runSessionAutoDraft,
        movePlayerInDraft,
        setPlayerPositionInDraft,
        updateMemberPositionPrefs,
        addDraftRule,
        toggleDraftRule,
        deleteDraftRule,
        upsertMatchRecord,
        deleteMatchRecord,
        updateEventPlan,
        updateEventTeamMeta,
        addEventPhase,
        updateEventPhase,
        deleteEventPhase,
        addEventScheduleBlock,
        updateEventScheduleBlock,
        deleteEventScheduleBlock,
        reorderEventScheduleBlock,
        addEventCrewGroup,
        updateEventCrewGroup,
        deleteEventCrewGroup,
        addEventRuleCard,
        updateEventRuleCard,
        deleteEventRuleCard,
        toggleEventChecklist,
        updateChecklistItem,
        requestClaimChecklistItem,
        cancelChecklistClaimRequest,
        approveChecklistClaim,
        rejectChecklistClaim,
        removeChecklistClaimer,
        proposeChecklistItem,
        approveChecklistItem,
        deleteChecklistItem,
        adjustEventDelay,
        updateCar,
        addCar,
        deleteCar,
        setCarDriver,
        addCarStop,
        updateCarStop,
        reorderCarStop,
        deleteCarStop,
        assignPassengerToStop,
        copyOutboundToReturn,
        resetCarsToSuggested,
        addLandmark,
        updateLandmark,
        deleteLandmark,
        addReimbursement,
        toggleReimbursementSettled,
        deleteReimbursement,
        addRoom,
        updateRoom,
        deleteRoom,
        assignMemberToRoom,
        addDutyGroup,
        proposeDutyGroup,
        approveDutyGroup,
        updateDutyGroup,
        deleteDutyGroup,
        toggleMemberInDuty,
        requestJoinDuty,
        cancelDutySignup,
        approveDutySignup,
        rejectDutySignup,
        addMember,
        updateMember,
        deleteMember,
        pendingDutyCount,
        pendingChecklistCount,
        pendingApprovalCount,
        updateRolePins,
        setGasWebAppUrl,
        pullFromGas,
        pushToGasNow,
        importStateJson,
        resetAllToDefaults,
      }}
    >
      {children}
    </TripContext.Provider>
  );
}
