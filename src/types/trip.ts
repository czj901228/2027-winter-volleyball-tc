export type Gender = 'M' | 'F';
export type UserRole = 'user' | 'driver' | 'recorder' | 'admin';
export type CarLeg = 'outbound' | 'local' | 'return';
export type AppTab = 'itinerary' | 'volleyball' | 'event' | 'map' | 'logistics';

export type VolleyballPosition = 'S' | 'OH' | 'MB' | 'OP';
export type PositionRank = 1 | 2 | 3 | 4;
export type PositionPreferences = Partial<Record<VolleyballPosition, PositionRank>>;

export interface TripMeta {
  title: string;
  subtitle: string;
  dateRange: string;
}

export interface Member {
  id: string;
  name: string;
  gender: Gender;
  staysAtHomestay: boolean;
  canDrive: boolean;
  pickupLabel: string;
  carNote: string;
  lat: number;
  lng: number;
  skillRating?: number; // 1~5 default 3, or derived from match win rate
  positionPrefs?: PositionPreferences; // 排球專位志願序（至少 2 個、最多 4 個，可同順位複選）
  archived?: boolean;
}

/* =========================================
   1. 行程 (Core Itinerary)
   ========================================= */
export interface ItineraryChoices {
  day1Night: 'homestay_party' | 'fengchia_market';
  day3Afternoon: 'melody_ktv' | 'free_time_stirfry';
  includeCourtAC: boolean;
}

export interface CustomItineraryOverride {
  timeDisplay?: string;
  title?: string;
  location?: string;
  description?: string;
  mapsUrl?: string;
}

export interface ExtraItineraryItem {
  id: string;
  day: 'D1' | 'D2' | 'D3';
  timeDisplay: string;
  title: string;
  location: string;
  description: string;
  mapsUrl: string;
}

/* =========================================
   2. 排球場次、多輪分隊、時間預估與賽事紀錄
   ========================================= */
export type RotationMode = 'round_robin' | 'single_match';
export type TargetScoreOption = 25 | 20;

export interface DraftRule {
  id: string;
  type: 'bind' | 'separate';
  players: string[]; // member names or IDs (stored as member IDs)
  active: boolean;
}

export interface RoundTeams {
  // Dynamic team keys: 'A', 'B', 'C', 'D' -> array of member IDs
  [teamKey: string]: string[];
}

export interface MatchRecord {
  id: string;
  sessionId: string;
  roundKey: string; // 'R1', 'R2', ...
  gameNum: number; // 1, 2, 3...
  teamA: string; // 'A'
  teamB: string; // 'B'
  scoreA: number;
  scoreB: number;
  winner: string; // 'A' | 'B'
  completedAt: string;
}

export interface VolleyballSession {
  id: string;
  dayLabel: 'D1' | 'D2' | 'D3';
  date: string; // '2027-01-22'
  startTime: string; // '11:30'
  endTime: string; // '15:00'
  slotMinutes: number; // 210
  title: string;
  venue: string;
  netLabel: string; // '男網' | '混排' | '混排（酒精排球）'
  roundsCount: number; // e.g., 3
  teamCount: 2 | 3 | 4; // 3 teams of 7 = 21人制 7v7
  courtSizeLabel: string; // e.g., '7v7（21人制三隊輪打）' or '6v6'
  rotationMode: RotationMode; // 'round_robin' (輪打) | 'single_match' (不輪打)
  targetScore: TargetScoreOption; // 25 (20min) | 20 (15min)
  allowDeuce: boolean;
  roundBreakMinutes: number; // optional break between rounds (e.g., 0 or 5)
  attendeeIds: string[]; // member IDs participating in this session
  arrivedIds: string[]; // ordered check-in member IDs
  drafts: Record<string, RoundTeams>; // { R1: { A: [...], B: [...], C: [...] }, R2: ... }
  usePositionDraft?: boolean; // true for 男網專場專位分隊 (1S, 2OH, 2MB, 1OP)
  positionAssignments?: Record<
    string,
    Record<string, Record<string, VolleyballPosition>>
  >; // roundKey -> teamKey -> memberId -> position
  linkedToEventHub?: boolean; // true for D2 VolleyZone alcohol volleyball
}

/* =========================================
   3. 活動企劃 (EventHub — D2 酒精排球派對等)
   ========================================= */
export interface EventPhaseRule {
  id: string;
  icon: string;
  name: string;
  scoring: string;
  faultRule: string;
  loserPenalty: string;
}

export interface EventScheduleBlock {
  id: string;
  time: string; // '15:15'
  end?: string; // '15:30'
  kind: 'play' | 'food' | 'staff' | 'party';
  title: string;
  activityItems: string[];
  crewItems: string[];
  phaseId?: string;
}

export interface EventCrewGroup {
  id: string;
  icon: string;
  name: string;
  duty: string;
  leadIds: string[];
  memberIds: string[];
  tasks: string[];
  note?: string;
}

export interface EventRuleCard {
  id: string;
  icon: string;
  title: string;
  text: string;
}

export interface ChecklistClaimRequest {
  id: string;
  memberId: string;
  note?: string;
  requestedAt: string;
}

export interface EventChecklistItem {
  id: string;
  group: string;
  text: string;
  done: boolean;
  claimedByMemberIds?: string[];
  pendingClaims?: ChecklistClaimRequest[];
  approvalStatus?: 'approved' | 'pending';
  proposedByMemberId?: string;
}

export interface EventTeamMeta {
  id: string; // 'A', 'B', 'C'
  customName: string;
  theme: string;
  captainId: string | null;
}

export interface SpecialEventPlan {
  id: string;
  linkedSessionId: string; // 's-d2-alcohol'
  title: string;
  date: string;
  venue: string;
  intro: string;
  status: 'draft' | 'published' | 'ended';
  delayMin: number;
  currentMatchKey: string; // e.g., 'R1-1' or '' for auto clock
  teamMetaByRound: Record<string, Record<string, EventTeamMeta>>;
  phases: EventPhaseRule[];
  schedule: EventScheduleBlock[];
  crewGroups: EventCrewGroup[];
  rules: EventRuleCard[];
  checklist: EventChecklistItem[];
}

/* =========================================
   4. 分車地圖、分站載人與時間預估
   ========================================= */
export interface CarPickupStop {
  id: string;
  label: string; // 例：'內湖站（捷運內湖站）'
  lat: number;
  lng: number;
  dwellMinutes: number; // 停靠上車緩衝分鐘數，預設 4 分鐘
  passengerIds: string[];
  note?: string;
}

export interface CarAssignment {
  id: string;
  name: string;
  color: string;
  driverId: string | null;
  originLabel: string;
  originLat: number;
  originLng: number;
  destinationLabel: string;
  destinationLat: number;
  destinationLng: number;
  seatCapacity: number; // total seats including driver
  timingMode: 'arrive_by' | 'depart_at';
  targetTime: string; // '11:30' when arrive_by, or '08:45' when depart_at
  stops: CarPickupStop[];
  routeNote: string;
}

/* =========================================
   5. 後勤：簡化版報帳、分房、時段分工
   ========================================= */
export type ReimbursementCategory =
  | 'homestay'
  | 'court'
  | 'food_drink'
  | 'transport'
  | 'other';

export interface ReimbursementEntry {
  id: string;
  createdAt: string;
  dayLabel: '行前' | 'D1' | 'D2' | 'D3';
  category: ReimbursementCategory;
  title: string;
  amount: number;
  paidByMemberId: string; // 誰先付款／代墊
  note: string;
  receiptImageDataUrl?: string;
  settledByTreasurer: boolean; // 財務已核對／已結清標記
}

export interface RoomItem {
  id: string;
  name: string;
  capacity: number;
  genderHint: 'M' | 'F' | 'mixed';
  memberIds: string[];
  note?: string;
}

export interface DutyGroup {
  id: string;
  code: string;
  title: string;
  timeLabel: string;
  description: string;
  targetCount: number;
  memberIds: string[];
  pendingMemberIds?: string[];
  approvalStatus?: 'approved' | 'pending';
  proposedByMemberId?: string;
}

export interface TaichungLandmark {
  id: string;
  name: string;
  category: 'homestay' | 'volleyball' | 'food_fun';
  dayTag: string;
  addressHint: string;
  description: string;
  lat: number;
  lng: number;
  mapsUrl: string;
  highlightNote?: string;
}

export interface RolePins {
  adminPin: string;
  driverPin: string;
  recorderPin: string;
}

export interface TripState {
  version: number;
  tripMeta: TripMeta;
  members: Member[];
  itineraryChoices: ItineraryChoices;
  itineraryOverrides: Record<string, CustomItineraryOverride>;
  extraItineraryItems: ExtraItineraryItem[];
  volleyballSessions: VolleyballSession[];
  volleyballMatches: MatchRecord[];
  draftRules: DraftRule[];
  eventPlan: SpecialEventPlan;
  carsByLeg: Record<CarLeg, CarAssignment[]>;
  landmarks: TaichungLandmark[];
  rooms: RoomItem[];
  duties: DutyGroup[];
  reimbursements: ReimbursementEntry[];
  rolePins: RolePins;
  gasWebAppUrl: string;
  lastUpdated: string;
}
