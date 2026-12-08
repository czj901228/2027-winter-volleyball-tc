import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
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
  isRunningInGasIframe,
  loadLocalTripState,
  loadThemePreference,
  loadWhoAmI,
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
  ExtraItineraryItem,
  ItineraryChoices,
  MatchRecord,
  Member,
  ReimbursementEntry,
  RolePins,
  RoomItem,
  SpecialEventPlan,
  TripState,
  UserRole,
  VolleyballSession,
} from '../types/trip';
import {
  deriveLeaderboardStats,
  getRoundKeys,
  getTeamKeys,
  optimizeMultiRoundDraft,
} from '../utils/volleyballEngine';

export interface TripContextValue {
  state: TripState;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  focusedSessionId: string;
  setFocusedSessionId: (id: string) => void;
  courtModeSessionId: string | null;
  openCourtMode: (sessionId: string) => void;
  closeCourtMode: () => void;
  focusedMapLeg: CarLeg;
  setFocusedMapLeg: (leg: CarLeg) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  whoAmIId: string;
  setWhoAmIId: (id: string) => void;

  // 4-Role permission system
  role: UserRole;
  isAdmin: boolean;
  canEditCarpool: boolean;
  canRecordMatches: boolean;
  switchRole: (targetRole: UserRole, pin?: string) => boolean;

  toastMessage: string | null;
  showToast: (msg: string) => void;

  // 1. 行程 (Admin)
  updateItineraryChoices: (patch: Partial<ItineraryChoices>) => void;
  updateItineraryOverride: (eventId: string, patch: CustomItineraryOverride) => void;
  addExtraItineraryItem: (item: Omit<ExtraItineraryItem, 'id'>) => void;
  deleteExtraItineraryItem: (id: string) => void;

  // 2. 排球場次、分隊、現場模式與賽事紀錄
  addVolleyballSession: (
    session: Omit<VolleyballSession, 'id' | 'drafts' | 'arrivedIds'>,
  ) => void;
  updateVolleyballSession: (
    sessionId: string,
    patch: Partial<VolleyballSession>,
  ) => void;
  deleteVolleyballSession: (sessionId: string) => void;
  toggleSessionAttendee: (sessionId: string, memberId: string) => void;
  toggleSessionCheckIn: (sessionId: string, memberId: string) => void;
  setAllSessionCheckIn: (sessionId: string, arrived: boolean) => void;
  runSessionAutoDraft: (
    sessionId: string,
    scope: 'all' | 'from_r2' | string,
    useCheckedInOnly?: boolean,
  ) => void;
  movePlayerInDraft: (
    sessionId: string,
    roundKey: string,
    memberId: string,
    targetTeamKey: string,
  ) => void;
  addDraftRule: (rule: Omit<DraftRule, 'id'>) => void;
  toggleDraftRule: (ruleId: string) => void;
  deleteDraftRule: (ruleId: string) => void;
  upsertMatchRecord: (
    record: Omit<MatchRecord, 'id' | 'completedAt'> & { id?: string },
  ) => void;
  deleteMatchRecord: (matchId: string) => void;

  // 3. 活動企劃 (EventHub)
  updateEventPlan: (patch: Partial<SpecialEventPlan>) => void;
  toggleEventChecklist: (itemId: string) => void;
  adjustEventDelay: (deltaMin: number) => void;

  // 4. 分車地圖、分站載人與車長名單編輯 (Driver + Admin)
  updateCar: (leg: CarLeg, carId: string, patch: Partial<CarAssignment>) => void;
  addCar: (leg: CarLeg) => void;
  deleteCar: (leg: CarLeg, carId: string) => void;
  setCarDriver: (leg: CarLeg, carId: string, driverId: string | null) => void;
  addCarStop: (
    leg: CarLeg,
    carId: string,
    stop?: Partial<CarPickupStop>,
  ) => void;
  updateCarStop: (
    leg: CarLeg,
    carId: string,
    stopId: string,
    patch: Partial<CarPickupStop>,
  ) => void;
  reorderCarStop: (
    leg: CarLeg,
    carId: string,
    stopId: string,
    direction: 'up' | 'down',
  ) => void;
  deleteCarStop: (leg: CarLeg, carId: string, stopId: string) => void;
  assignPassengerToStop: (
    leg: CarLeg,
    memberId: string,
    targetCarId: string | null,
    targetStopId?: string,
  ) => void;
  copyOutboundToReturn: () => void;
  resetCarsToSuggested: () => void;

  // 5. 後勤：簡化版報帳、分房、時段分工、人員管理
  addReimbursement: (
    entry: Omit<ReimbursementEntry, 'id' | 'createdAt' | 'settledByTreasurer'>,
  ) => void;
  toggleReimbursementSettled: (id: string) => void;
  deleteReimbursement: (id: string) => void;
  addRoom: () => void;
  updateRoom: (roomId: string, patch: Partial<RoomItem>) => void;
  deleteRoom: (roomId: string) => void;
  assignMemberToRoom: (memberId: string, targetRoomId: string | null) => void;
  addDutyGroup: () => void;
  updateDutyGroup: (dutyId: string, patch: Partial<DutyGroup>) => void;
  deleteDutyGroup: (dutyId: string) => void;
  toggleMemberInDuty: (dutyId: string, memberId: string) => void;
  addMember: (member: Omit<Member, 'id'>) => void;
  updateMember: (id: string, patch: Partial<Member>) => void;
  deleteMember: (id: string) => void;

  // 系統設定與備份
  updateRolePins: (patch: Partial<RolePins>) => void;
  setGasWebAppUrl: (url: string) => void;
  pullFromGas: () => Promise<void>;
  pushToGasNow: () => Promise<void>;
  importStateJson: (jsonText: string) => void;
  resetAllToDefaults: () => void;
}

const TripContext = createContext<TripContextValue | null>(null);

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

  const isAdmin = role === 'admin';
  const canEditCarpool = role === 'driver' || role === 'admin';
  const canRecordMatches = role === 'recorder' || role === 'admin';

  const gasHydratedRef = useRef(false);
  const gasDirtyRef = useRef(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveThemePreference(theme);
  }, [theme]);

  // 若部署在 Google Apps Script 網頁應用程式內，啟動時自動從 Google Sheets 拉取最新狀態
  useEffect(() => {
    if (!isRunningInGasIframe()) {
      gasHydratedRef.current = true;
      return;
    }
    let cancelled = false;
    void fetchStateFromGasNative()
      .then((cloud) => {
        if (!cancelled && cloud) {
          setState(cloud);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) gasHydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    saveLocalTripState(state);
    if (
      !isRunningInGasIframe() ||
      !gasHydratedRef.current ||
      !gasDirtyRef.current
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void pushStateToGasNative(state).catch(() => {});
    }, 800);
    return () => window.clearTimeout(timer);
  }, [state]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 2800);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  const mutate = useCallback((updater: (prev: TripState) => TripState) => {
    gasDirtyRef.current = true;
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
     1. 行程 Mutations
     ========================================= */
  const updateItineraryChoices = useCallback(
    (patch: Partial<ItineraryChoices>) => {
      mutate((prev) => ({
        ...prev,
        itineraryChoices: { ...prev.itineraryChoices, ...patch },
      }));
    },
    [mutate],
  );

  const updateItineraryOverride = useCallback(
    (eventId: string, patch: CustomItineraryOverride) => {
      mutate((prev) => ({
        ...prev,
        itineraryOverrides: {
          ...prev.itineraryOverrides,
          [eventId]: { ...(prev.itineraryOverrides[eventId] ?? {}), ...patch },
        },
      }));
      showToast('已更新行程內容');
    },
    [mutate, showToast],
  );

  const addExtraItineraryItem = useCallback(
    (item: Omit<ExtraItineraryItem, 'id'>) => {
      const id = `ev-extra-${Date.now().toString(36)}`;
      mutate((prev) => ({
        ...prev,
        extraItineraryItems: [...prev.extraItineraryItems, { ...item, id }],
      }));
      showToast(`已新增行程：${item.title}`);
    },
    [mutate, showToast],
  );

  const deleteExtraItineraryItem = useCallback(
    (id: string) => {
      mutate((prev) => ({
        ...prev,
        extraItineraryItems: prev.extraItineraryItems.filter((i) => i.id !== id),
      }));
      showToast('已移除自訂行程');
    },
    [mutate, showToast],
  );

  /* =========================================
     2. 排球場次、分隊與賽事紀錄 Mutations
     ========================================= */
  const addVolleyballSession = useCallback(
    (session: Omit<VolleyballSession, 'id' | 'drafts' | 'arrivedIds'>) => {
      const id = `s-${Date.now().toString(36)}`;
      mutate((prev) => {
        const roundKeys = getRoundKeys(session.roundsCount);
        const { drafts } = optimizeMultiRoundDraft({
          attendeeIds: session.attendeeIds,
          teamCount: session.teamCount,
          freeRoundKeys: roundKeys,
          members: prev.members,
          rules: prev.draftRules,
        });
        const nextSession: VolleyballSession = {
          ...session,
          id,
          arrivedIds: [...session.attendeeIds],
          drafts,
        };
        return {
          ...prev,
          volleyballSessions: [...prev.volleyballSessions, nextSession],
        };
      });
      setFocusedSessionId(id);
      showToast(`已建立排球場次：${session.title}`);
    },
    [mutate, showToast],
  );

  const updateVolleyballSession = useCallback(
    (sessionId: string, patch: Partial<VolleyballSession>) => {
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

          if (teamCountChanged) {
            updated.drafts = optimizeMultiRoundDraft({
              attendeeIds: updated.attendeeIds,
              teamCount: updated.teamCount,
              freeRoundKeys: nextRoundKeys,
              members: prev.members,
              rules: prev.draftRules,
            }).drafts;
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
              updated.drafts = optimizeMultiRoundDraft({
                attendeeIds: updated.attendeeIds,
                teamCount: updated.teamCount,
                freeRoundKeys: missingKeys,
                fixedRounds: fixed,
                members: prev.members,
                rules: prev.draftRules,
              }).drafts;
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
          }
          return updated;
        }),
      }));
    },
    [mutate],
  );

  const deleteVolleyballSession = useCallback(
    (sessionId: string) => {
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
    [mutate, showToast],
  );

  const toggleSessionAttendee = useCallback(
    (sessionId: string, memberId: string) => {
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
    [mutate],
  );

  const toggleSessionCheckIn = useCallback(
    (sessionId: string, memberId: string) => {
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
    [mutate],
  );

  const setAllSessionCheckIn = useCallback(
    (sessionId: string, arrived: boolean) => {
      mutate((prev) => ({
        ...prev,
        volleyballSessions: prev.volleyballSessions.map((s) =>
          s.id === sessionId
            ? { ...s, arrivedIds: arrived ? [...s.attendeeIds] : [] }
            : s,
        ),
      }));
    },
    [mutate],
  );

  const runSessionAutoDraft = useCallback(
    (
      sessionId: string,
      scope: 'all' | 'from_r2' | string,
      useCheckedInOnly = false,
    ) => {
      let repeatInfo = 0;
      mutate((prev) => {
        const lb = deriveLeaderboardStats(
          prev.members,
          prev.volleyballSessions,
          prev.volleyballMatches,
        );
        const winRates: Record<string, number> = {};
        lb.forEach((row) => {
          if (row.winRate !== null && row.gamesPlayed >= 2) {
            winRates[row.memberId] = row.winRate / 100;
          }
        });

        return {
          ...prev,
          volleyballSessions: prev.volleyballSessions.map((s) => {
            if (s.id !== sessionId) return s;
            const roundKeys = getRoundKeys(s.roundsCount);
            const pool =
              useCheckedInOnly && s.arrivedIds.length >= s.teamCount
                ? s.arrivedIds
                : s.attendeeIds;

            let freeRoundKeys = roundKeys;
            const fixedRounds: typeof s.drafts = {};
            if (scope === 'from_r2' && roundKeys.length > 1) {
              freeRoundKeys = roundKeys.slice(1);
              if (s.drafts.R1) fixedRounds.R1 = s.drafts.R1;
            } else if (scope !== 'all' && roundKeys.includes(scope)) {
              freeRoundKeys = [scope];
              roundKeys.forEach((rk) => {
                if (rk !== scope && s.drafts[rk]) fixedRounds[rk] = s.drafts[rk];
              });
            }

            const res = optimizeMultiRoundDraft({
              attendeeIds: pool,
              teamCount: s.teamCount,
              freeRoundKeys,
              fixedRounds,
              members: prev.members,
              rules: prev.draftRules,
              playerWinRates: winRates,
              iterations: 4800,
            });
            repeatInfo = res.repeatPairsCount;
            return { ...s, drafts: res.drafts };
          }),
        };
      });
      showToast(`已完成智慧平衡分隊（跨輪重複同隊組數：${repeatInfo}）`);
    },
    [mutate, showToast],
  );

  const movePlayerInDraft = useCallback(
    (
      sessionId: string,
      roundKey: string,
      memberId: string,
      targetTeamKey: string,
    ) => {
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
          return {
            ...s,
            drafts: {
              ...s.drafts,
              [roundKey]: nextRound,
            },
          };
        }),
      }));
    },
    [mutate],
  );

  const addDraftRule = useCallback(
    (rule: Omit<DraftRule, 'id'>) => {
      const id = `rule-${Date.now().toString(36)}`;
      mutate((prev) => ({
        ...prev,
        draftRules: [...prev.draftRules, { ...rule, id }],
      }));
      showToast(
        rule.type === 'bind' ? '已新增綁定同隊規則' : '已新增互斥分開規則',
      );
    },
    [mutate, showToast],
  );

  const toggleDraftRule = useCallback(
    (ruleId: string) => {
      mutate((prev) => ({
        ...prev,
        draftRules: prev.draftRules.map((r) =>
          r.id === ruleId ? { ...r, active: !r.active } : r,
        ),
      }));
    },
    [mutate],
  );

  const deleteDraftRule = useCallback(
    (ruleId: string) => {
      mutate((prev) => ({
        ...prev,
        draftRules: prev.draftRules.filter((r) => r.id !== ruleId),
      }));
    },
    [mutate],
  );

  const upsertMatchRecord = useCallback(
    (record: Omit<MatchRecord, 'id' | 'completedAt'> & { id?: string }) => {
      const completedAt = new Date().toISOString();
      let savedMatch: MatchRecord | null = null;
      mutate((prev) => {
        const existingIdx = prev.volleyballMatches.findIndex(
          (m) =>
            (record.id && m.id === record.id) ||
            (m.sessionId === record.sessionId &&
              m.roundKey === record.roundKey &&
              m.gameNum === record.gameNum),
        );

        const nextEntry: MatchRecord = {
          ...record,
          id:
            existingIdx >= 0
              ? prev.volleyballMatches[existingIdx].id
              : `match-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          completedAt,
        };
        savedMatch = nextEntry;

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

      if (savedMatch && state.gasWebAppUrl) {
        void appendMatchToGas(state.gasWebAppUrl, savedMatch).catch(() => {});
      }
      showToast(
        `已儲存比分：${record.roundKey} 第${record.gameNum}場 (${record.teamA} ${record.scoreA} : ${record.scoreB} ${record.teamB})`,
      );
    },
    [mutate, showToast, state.gasWebAppUrl],
  );

  const deleteMatchRecord = useCallback(
    (matchId: string) => {
      mutate((prev) => ({
        ...prev,
        volleyballMatches: prev.volleyballMatches.filter((m) => m.id !== matchId),
      }));
      showToast('已刪除此場賽事紀錄');
    },
    [mutate, showToast],
  );

  /* =========================================
     3. 活動企劃 (EventHub) Mutations
     ========================================= */
  const updateEventPlan = useCallback(
    (patch: Partial<SpecialEventPlan>) => {
      mutate((prev) => ({
        ...prev,
        eventPlan: { ...prev.eventPlan, ...patch },
      }));
    },
    [mutate],
  );

  const toggleEventChecklist = useCallback(
    (itemId: string) => {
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
    [mutate],
  );

  const adjustEventDelay = useCallback(
    (deltaMin: number) => {
      mutate((prev) => ({
        ...prev,
        eventPlan: {
          ...prev.eventPlan,
          delayMin: prev.eventPlan.delayMin + deltaMin,
        },
      }));
    },
    [mutate],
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
    mutate((prev) => ({
      ...prev,
      carsByLeg: createSuggestedCars(),
    }));
    showToast('已還原為預設 5 車順路分站路線');
  }, [mutate, showToast]);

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
      mutate((prev) => ({
        ...prev,
        reimbursements: prev.reimbursements.map((e) =>
          e.id === id
            ? { ...e, settledByTreasurer: !e.settledByTreasurer }
            : e,
        ),
      }));
    },
    [mutate],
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
  }, [mutate, showToast]);

  const updateRoom = useCallback(
    (roomId: string, patch: Partial<RoomItem>) => {
      mutate((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId ? { ...r, ...patch } : r,
        ),
      }));
    },
    [mutate],
  );

  const deleteRoom = useCallback(
    (roomId: string) => {
      mutate((prev) => ({
        ...prev,
        rooms: prev.rooms.filter((r) => r.id !== roomId),
      }));
    },
    [mutate],
  );

  const assignMemberToRoom = useCallback(
    (memberId: string, targetRoomId: string | null) => {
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
    [mutate],
  );

  const addDutyGroup = useCallback(() => {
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
        },
      ],
    }));
    showToast('已新增分工組別');
  }, [mutate, showToast]);

  const updateDutyGroup = useCallback(
    (dutyId: string, patch: Partial<DutyGroup>) => {
      mutate((prev) => ({
        ...prev,
        duties: prev.duties.map((d) =>
          d.id === dutyId ? { ...d, ...patch } : d,
        ),
      }));
    },
    [mutate],
  );

  const deleteDutyGroup = useCallback(
    (dutyId: string) => {
      mutate((prev) => ({
        ...prev,
        duties: prev.duties.filter((d) => d.id !== dutyId),
      }));
    },
    [mutate],
  );

  const toggleMemberInDuty = useCallback(
    (dutyId: string, memberId: string) => {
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
          };
        }),
      }));
    },
    [mutate],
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
          })),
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
    const cloud = await fetchStateFromGas(state.gasWebAppUrl);
    setState(cloud);
    showToast('已從 Google Sheets 同步最新資料');
  }, [showToast, state.gasWebAppUrl]);

  const pushToGasNow = useCallback(async () => {
    await pushStateToGas(state.gasWebAppUrl, state);
    showToast('已將完整狀態推播至 Google Sheets');
  }, [showToast, state]);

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
        toastMessage,
        showToast,
        updateItineraryChoices,
        updateItineraryOverride,
        addExtraItineraryItem,
        deleteExtraItineraryItem,
        addVolleyballSession,
        updateVolleyballSession,
        deleteVolleyballSession,
        toggleSessionAttendee,
        toggleSessionCheckIn,
        setAllSessionCheckIn,
        runSessionAutoDraft,
        movePlayerInDraft,
        addDraftRule,
        toggleDraftRule,
        deleteDraftRule,
        upsertMatchRecord,
        deleteMatchRecord,
        updateEventPlan,
        toggleEventChecklist,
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
        addReimbursement,
        toggleReimbursementSettled,
        deleteReimbursement,
        addRoom,
        updateRoom,
        deleteRoom,
        assignMemberToRoom,
        addDutyGroup,
        updateDutyGroup,
        deleteDutyGroup,
        toggleMemberInDuty,
        addMember,
        updateMember,
        deleteMember,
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

export function useTrip() {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error('useTrip must be used within TripProvider');
  return ctx;
}
