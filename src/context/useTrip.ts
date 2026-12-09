import { createContext, useContext } from 'react';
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

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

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

  // Cloud sync status
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  isCloudSyncEnabled: boolean;
  refreshFromCloud: () => Promise<void>;

  toastMessage: string | null;
  showToast: (msg: string) => void;

  // 1. 行程 (Admin)
  updateItineraryChoices: (patch: Partial<ItineraryChoices>) => void;
  updateItineraryOverride: (
    eventId: string,
    patch: CustomItineraryOverride,
  ) => void;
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
  requestClaimChecklistItem: (
    itemId: string,
    memberId: string,
    note?: string,
  ) => void;
  cancelChecklistClaimRequest: (itemId: string, requestId: string) => void;
  approveChecklistClaim: (itemId: string, requestId: string) => void;
  rejectChecklistClaim: (itemId: string, requestId: string) => void;
  removeChecklistClaimer: (itemId: string, memberId: string) => void;
  proposeChecklistItem: (input: {
    group: string;
    text: string;
    proposedByMemberId?: string;
    alsoClaim?: boolean;
  }) => void;
  approveChecklistItem: (itemId: string) => void;
  deleteChecklistItem: (itemId: string) => void;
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
  requestJoinDuty: (dutyId: string, memberId: string) => void;
  cancelDutySignup: (dutyId: string, memberId: string) => void;
  approveDutySignup: (dutyId: string, memberId: string) => void;
  rejectDutySignup: (dutyId: string, memberId: string) => void;
  addMember: (member: Omit<Member, 'id'>) => void;
  updateMember: (id: string, patch: Partial<Member>) => void;
  deleteMember: (id: string) => void;

  // 待審核計數（供管理員提示）
  pendingDutyCount: number;
  pendingChecklistCount: number;
  pendingApprovalCount: number;

  // 系統設定與備份
  updateRolePins: (patch: Partial<RolePins>) => void;
  setGasWebAppUrl: (url: string) => void;
  pullFromGas: () => Promise<void>;
  pushToGasNow: () => Promise<void>;
  importStateJson: (jsonText: string) => void;
  resetAllToDefaults: () => void;
}

export const TripContext = createContext<TripContextValue | null>(null);

export function useTrip() {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error('useTrip must be used within TripProvider');
  return ctx;
}
