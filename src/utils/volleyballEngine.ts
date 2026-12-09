import type {
  DraftRule,
  MatchRecord,
  Member,
  PositionPreferences,
  PositionRank,
  RotationMode,
  RoundTeams,
  TargetScoreOption,
  VolleyballPosition,
  VolleyballSession,
} from '../types/trip';

export const TEAM_COLORS: Record<string, string> = {
  A: '#007AFF', // Apple Blue
  B: '#34C759', // Apple Green
  C: '#FF9500', // Apple Orange
  D: '#5856D6', // Apple Indigo
};

export const VOLLEYBALL_POSITIONS: Array<{
  key: VolleyballPosition;
  label: string;
  shortLabel: string;
  quotaPerTeam: number;
  color: string;
}> = [
  { key: 'S', label: '舉球', shortLabel: '舉', quotaPerTeam: 1, color: '#5856D6' },
  { key: 'OH', label: '大砲', shortLabel: '砲', quotaPerTeam: 2, color: '#007AFF' },
  { key: 'MB', label: '欄中', shortLabel: '欄', quotaPerTeam: 2, color: '#34C759' },
  { key: 'OP', label: '舉對', shortLabel: '對', quotaPerTeam: 1, color: '#FF9500' },
];

export const POSITION_LABEL_MAP: Record<VolleyballPosition, string> = {
  S: '舉球',
  OH: '大砲',
  MB: '欄中',
  OP: '舉對',
};

const POS_KEYS: VolleyballPosition[] = ['S', 'OH', 'MB', 'OP'];

export function validatePositionPreferences(
  prefs: PositionPreferences | undefined,
): { valid: boolean; count: number; error?: string } {
  if (!prefs) {
    return { valid: false, count: 0, error: '請至少選擇 2 個排球專位志願' };
  }
  const entries = (Object.entries(prefs) as Array<[VolleyballPosition, PositionRank | undefined]>).filter(
    ([k, v]) => POS_KEYS.includes(k) && (v === 1 || v === 2 || v === 3 || v === 4),
  );
  if (entries.length < 2) {
    return {
      valid: false,
      count: entries.length,
      error: `目前僅選 ${entries.length} 個位置，請至少排 2 個專位志願（最多 4 個）`,
    };
  }
  return { valid: true, count: entries.length };
}

export function formatPositionPrefsSummary(
  prefs: PositionPreferences | undefined,
): string {
  if (!prefs) return '未填寫志願';
  const circled = ['①', '②', '③', '④'];
  const items = POS_KEYS.filter((k) => prefs[k] !== undefined)
    .sort((a, b) => (prefs[a] ?? 9) - (prefs[b] ?? 9))
    .map((k) => `${POSITION_LABEL_MAP[k]}${circled[(prefs[k] ?? 1) - 1]}`);
  return items.length > 0 ? items.join(' · ') : '未填寫志願';
}

export interface RoundMatchPairing {
  gameNum: number;
  teamA: string;
  teamB: string;
  restingTeams: string[];
}

export interface ScheduledGameSlot {
  key: string; // e.g., 'R1-1'
  roundKey: string;
  roundLabel: string;
  gameNum: number;
  teamA: string;
  teamB: string;
  restingTeams: string[];
  startClock: string; // '15:30'
  endClock: string; // '15:50'
  durationMin: number;
}

export interface SessionTimeEstimate {
  minutesPerGame: number;
  gamesPerRound: number;
  totalGames: number;
  estimatedPlayMinutes: number;
  slotMinutes: number;
  remainingBufferMinutes: number;
  isOvertime: boolean;
  estimatedEndClock: string;
  scheduledGames: ScheduledGameSlot[];
}

export interface PlayerLeaderboardRow {
  memberId: string;
  memberName: string;
  gender: 'M' | 'F';
  wins: number;
  losses: number;
  gamesPlayed: number;
  winRate: number | null;
  netScore: number;
  avgNetScore: number | null;
  recentResults: Array<'W' | 'L'>;
  bestPartners: Array<{ memberId: string; name: string; games: number; winRate: number }>;
}

export function getMinutesPerGame(targetScore: TargetScoreOption): number {
  return targetScore === 25 ? 20 : 15;
}

export function getTeamKeys(teamCount: 2 | 3 | 4): string[] {
  return ['A', 'B', 'C', 'D'].slice(0, teamCount);
}

export const MAX_ROUNDS_COUNT = 30;

export function getRoundKeys(roundsCount: number): string[] {
  const count = Math.max(
    1,
    Math.min(MAX_ROUNDS_COUNT, Math.round(roundsCount) || 1),
  );
  return Array.from({ length: count }, (_, i) => `R${i + 1}`);
}

export function getRoundLabel(roundKey: string): string {
  const num = Number(roundKey.replace('R', '')) || 1;
  const cn = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  if (num >= 1 && num <= cn.length) {
    return `第${cn[num - 1]}輪`;
  }
  return `第 ${num} 輪`;
}

export function computeMaxFitRounds(
  session: Pick<
    VolleyballSession,
    | 'slotMinutes'
    | 'teamCount'
    | 'rotationMode'
    | 'targetScore'
    | 'roundBreakMinutes'
  >,
): number {
  const minutesPerGame = getMinutesPerGame(session.targetScore);
  const gamesPerRound = getMatchPairingsForRound(
    session.teamCount,
    session.rotationMode,
  ).length;
  const playPerRound = gamesPerRound * minutesPerGame;
  const brk = Math.max(0, session.roundBreakMinutes || 0);
  if (playPerRound <= 0) return 1;
  const raw = Math.floor((session.slotMinutes + brk) / (playPerRound + brk));
  return Math.max(1, Math.min(MAX_ROUNDS_COUNT, raw));
}

export function getMatchPairingsForRound(
  teamCount: 2 | 3 | 4,
  rotationMode: RotationMode,
): RoundMatchPairing[] {
  const teams = getTeamKeys(teamCount);
  if (rotationMode === 'single_match') {
    if (teamCount === 4) {
      return [
        { gameNum: 1, teamA: 'A', teamB: 'B', restingTeams: ['C', 'D'] },
        { gameNum: 2, teamA: 'C', teamB: 'D', restingTeams: ['A', 'B'] },
      ];
    }
    return [
      {
        gameNum: 1,
        teamA: 'A',
        teamB: 'B',
        restingTeams: teams.filter((t) => t !== 'A' && t !== 'B'),
      },
    ];
  }

  // rotationMode === 'round_robin' (輪打)
  if (teamCount === 2) {
    return [{ gameNum: 1, teamA: 'A', teamB: 'B', restingTeams: [] }];
  }
  if (teamCount === 3) {
    // 3隊輪打（例如 21人制 = 三隊7人，場上 7v7、場邊 1 隊 7 人休息，打滿 3 場換下一輪）
    return [
      { gameNum: 1, teamA: 'A', teamB: 'B', restingTeams: ['C'] },
      { gameNum: 2, teamA: 'A', teamB: 'C', restingTeams: ['B'] },
      { gameNum: 3, teamA: 'B', teamB: 'C', restingTeams: ['A'] },
    ];
  }
  // 4隊單循環 6 場
  const order: Array<[number, number]> = [
    [0, 1],
    [2, 3],
    [0, 2],
    [1, 3],
    [0, 3],
    [1, 2],
  ];
  return order.map(([i, j], idx) => {
    const teamA = teams[i];
    const teamB = teams[j];
    return {
      gameNum: idx + 1,
      teamA,
      teamB,
      restingTeams: teams.filter((t) => t !== teamA && t !== teamB),
    };
  });
}

export function parseClockToMinutes(clock: string): number {
  const [hStr, mStr] = (clock || '00:00').split(':');
  return (Number(hStr) || 0) * 60 + (Number(mStr) || 0);
}

export function formatMinutesToClock(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(wrapped / 60)).padStart(2, '0');
  const mm = String(wrapped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function estimateSessionSchedule(
  session: Pick<
    VolleyballSession,
    | 'startTime'
    | 'slotMinutes'
    | 'roundsCount'
    | 'teamCount'
    | 'rotationMode'
    | 'targetScore'
    | 'roundBreakMinutes'
  >,
  delayMin = 0,
): SessionTimeEstimate {
  const minutesPerGame = getMinutesPerGame(session.targetScore);
  const pairings = getMatchPairingsForRound(
    session.teamCount,
    session.rotationMode,
  );
  const gamesPerRound = pairings.length;
  const rounds = getRoundKeys(session.roundsCount);
  const totalGames = rounds.length * gamesPerRound;
  const totalBreakMinutes =
    Math.max(0, rounds.length - 1) * Math.max(0, session.roundBreakMinutes || 0);
  const estimatedPlayMinutes = totalGames * minutesPerGame + totalBreakMinutes;

  const baseStartMin = parseClockToMinutes(session.startTime) + delayMin;
  let cursor = baseStartMin;
  const scheduledGames: ScheduledGameSlot[] = [];

  rounds.forEach((roundKey, rIdx) => {
    if (rIdx > 0 && session.roundBreakMinutes > 0) {
      cursor += session.roundBreakMinutes;
    }
    pairings.forEach((p) => {
      const startClock = formatMinutesToClock(cursor);
      const endClock = formatMinutesToClock(cursor + minutesPerGame);
      scheduledGames.push({
        key: `${roundKey}-${p.gameNum}`,
        roundKey,
        roundLabel: getRoundLabel(roundKey),
        gameNum: p.gameNum,
        teamA: p.teamA,
        teamB: p.teamB,
        restingTeams: p.restingTeams,
        startClock,
        endClock,
        durationMin: minutesPerGame,
      });
      cursor += minutesPerGame;
    });
  });

  const remainingBufferMinutes = session.slotMinutes - estimatedPlayMinutes;

  return {
    minutesPerGame,
    gamesPerRound,
    totalGames,
    estimatedPlayMinutes,
    slotMinutes: session.slotMinutes,
    remainingBufferMinutes,
    isOvertime: remainingBufferMinutes < 0,
    estimatedEndClock: formatMinutesToClock(baseStartMin + estimatedPlayMinutes),
    scheduledGames,
  };
}

export interface OptimizeDraftOptions {
  attendeeIds: string[];
  teamCount: 2 | 3 | 4;
  freeRoundKeys: string[];
  fixedRounds?: Record<string, RoundTeams>;
  members: Member[];
  rules?: DraftRule[];
  playerWinRates?: Record<string, number>; // 0..1
  iterations?: number;
  usePositionDraft?: boolean;
}

export type RoundPositionAssignments = Record<
  string,
  Record<string, VolleyballPosition>
>;

export interface OptimizeDraftResult {
  drafts: Record<string, RoundTeams>;
  positionAssignments?: Record<string, RoundPositionAssignments>;
  repeatPairsCount: number;
  warnings: string[];
}

const RANK_BASE_COST = [800, 0, 24, 120, 280]; // 0=unranked, 1=志願一, 2=志願二, 3=志願三, 4=志願四

/**
 * 針對單隊球員求解最佳專位配置（標準 6 人制：1 舉球 S、2 大砲 OH、2 欄中 MB、1 舉對 OP）
 * 使用 36 狀態精確動態規劃（s:0..1, oh:0..2, mb:0..2, op:0..1），兼顧志願序與跨輪輪換不同位置
 */
function solveTeamPositionsFast(
  teamPlayers: number[],
  posRankMatrix: Uint8Array,
  prevPosCounts: Uint8Array,
  outPosByPlayer: Int8Array,
): number {
  const k = teamPlayers.length;
  if (k === 0) return 0;

  const activeCount = Math.min(k, 6);
  const INF = 1e9;
  // dp[step][state] where state = (((s*3 + oh)*3 + mb)*2 + op), 0..35
  const dp = Array.from({ length: activeCount + 1 }, () =>
    new Float64Array(36).fill(INF),
  );
  const parentState = Array.from({ length: activeCount + 1 }, () =>
    new Int8Array(36).fill(-1),
  );
  const chosenPos = Array.from({ length: activeCount + 1 }, () =>
    new Int8Array(36).fill(-1),
  );

  // Start state: remaining quotas S=1, OH=2, MB=2, OP=1 => (((1*3+2)*3+2)*2+1) = 35
  dp[0][35] = 0;

  for (let i = 0; i < activeCount; i++) {
    const p = teamPlayers[i];
    const pOff = p * 4;
    const curRow = dp[i];
    const nextRow = dp[i + 1];
    const nextParent = parentState[i + 1];
    const nextChosen = chosenPos[i + 1];

    const c0 = RANK_BASE_COST[posRankMatrix[pOff]] + prevPosCounts[pOff] * 14;
    const c1 =
      RANK_BASE_COST[posRankMatrix[pOff + 1]] + prevPosCounts[pOff + 1] * 14;
    const c2 =
      RANK_BASE_COST[posRankMatrix[pOff + 2]] + prevPosCounts[pOff + 2] * 14;
    const c3 =
      RANK_BASE_COST[posRankMatrix[pOff + 3]] + prevPosCounts[pOff + 3] * 14;

    for (let st = 0; st < 36; st++) {
      const base = curRow[st];
      if (base >= INF) continue;

      const op = st % 2;
      const t1 = (st - op) / 2;
      const mb = t1 % 3;
      const t2 = (t1 - mb) / 3;
      const oh = t2 % 3;
      const s = (t2 - oh) / 3;

      if (s > 0) {
        const ns = (((s - 1) * 3 + oh) * 3 + mb) * 2 + op;
        const v = base + c0;
        if (v < nextRow[ns]) {
          nextRow[ns] = v;
          nextParent[ns] = st;
          nextChosen[ns] = 0;
        }
      }
      if (oh > 0) {
        const ns = ((s * 3 + (oh - 1)) * 3 + mb) * 2 + op;
        const v = base + c1;
        if (v < nextRow[ns]) {
          nextRow[ns] = v;
          nextParent[ns] = st;
          nextChosen[ns] = 1;
        }
      }
      if (mb > 0) {
        const ns = ((s * 3 + oh) * 3 + (mb - 1)) * 2 + op;
        const v = base + c2;
        if (v < nextRow[ns]) {
          nextRow[ns] = v;
          nextParent[ns] = st;
          nextChosen[ns] = 2;
        }
      }
      if (op > 0) {
        const ns = ((s * 3 + oh) * 3 + mb) * 2 + (op - 1);
        const v = base + c3;
        if (v < nextRow[ns]) {
          nextRow[ns] = v;
          nextParent[ns] = st;
          nextChosen[ns] = 3;
        }
      }
    }
  }

  let bestState = 0;
  let bestVal = INF;
  const lastRow = dp[activeCount];
  for (let st = 0; st < 36; st++) {
    if (lastRow[st] < bestVal) {
      bestVal = lastRow[st];
      bestState = st;
    }
  }

  // Backtrack positions for first activeCount players
  let curSt = bestState;
  for (let i = activeCount; i >= 1; i--) {
    const pos = chosenPos[i][curSt];
    outPosByPlayer[teamPlayers[i - 1]] = pos;
    curSt = parentState[i][curSt];
  }

  // Extra players (> 6) take their best preferred position
  let overflowCost = 0;
  for (let i = activeCount; i < k; i++) {
    const p = teamPlayers[i];
    const pOff = p * 4;
    let bestPos = 1;
    let bestC = INF;
    for (let pos = 0; pos < 4; pos++) {
      const c =
        RANK_BASE_COST[posRankMatrix[pOff + pos]] + prevPosCounts[pOff + pos] * 14;
      if (c < bestC) {
        bestC = c;
        bestPos = pos;
      }
    }
    outPosByPlayer[p] = bestPos;
    overflowCost += bestC;
  }

  return bestVal + overflowCost;
}

/**
 * 依據既有的多輪分隊結果計算每一輪每一隊的專位配置（1舉球/2大砲/2欄中/1舉對）
 */
export function assignPositionsForDrafts(
  drafts: Record<string, RoundTeams>,
  members: Member[],
): Record<string, RoundPositionAssignments> {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const roundKeys = Object.keys(drafts).sort(
    (a, b) => Number(a.slice(1)) - Number(b.slice(1)),
  );
  const allIds = Array.from(
    new Set(
      roundKeys.flatMap((rk) => Object.values(drafts[rk] ?? {}).flat()),
    ),
  );
  const idxOf = new Map<string, number>();
  allIds.forEach((id, i) => idxOf.set(id, i));

  const n = allIds.length;
  const posRankMatrix = new Uint8Array(n * 4);
  allIds.forEach((id, i) => {
    const prefs = memberMap.get(id)?.positionPrefs;
    POS_KEYS.forEach((pk, pIdx) => {
      posRankMatrix[i * 4 + pIdx] = prefs?.[pk] ?? 0;
    });
  });

  const prevPosCounts = new Uint8Array(n * 4);
  const outPos = new Int8Array(n).fill(-1);
  const result: Record<string, RoundPositionAssignments> = {};

  for (const rk of roundKeys) {
    const roundAssign: RoundPositionAssignments = {};
    const teams = drafts[rk] ?? {};
    for (const [tk, roster] of Object.entries(teams)) {
      const indices = roster
        .map((id) => idxOf.get(id))
        .filter((v): v is number => v !== undefined);
      solveTeamPositionsFast(indices, posRankMatrix, prevPosCounts, outPos);
      const teamAssign: Record<string, VolleyballPosition> = {};
      indices.forEach((pIdx) => {
        const assigned = outPos[pIdx];
        if (assigned >= 0 && assigned < 4) {
          teamAssign[allIds[pIdx]] = POS_KEYS[assigned];
          prevPosCounts[pIdx * 4 + assigned]++;
        }
      });
      roundAssign[tk] = teamAssign;
    }
    result[rk] = roundAssign;
  }

  return result;
}

/**
 * 移植並擴充自排球結算戰情室 Index.html 之 optimizeDraftPlan 模擬退火演算法
 * 支援 2 / 3 (含21人制 7v7×3) / 4 隊與任意輪數，同時平衡人數、性別、實力、專位志願序、綁定/互斥規則並最小化重複同隊
 */
export function optimizeMultiRoundDraft(
  opts: OptimizeDraftOptions,
): OptimizeDraftResult {
  const {
    attendeeIds,
    teamCount,
    freeRoundKeys,
    fixedRounds = {},
    members,
    rules = [],
    playerWinRates = {},
    iterations = 4500,
    usePositionDraft = false,
  } = opts;

  const teamKeys = getTeamKeys(teamCount);
  const memberById = new Map(members.map((m) => [m.id, m]));
  const allRoundKeys = Array.from(
    new Set([...Object.keys(fixedRounds), ...freeRoundKeys]),
  ).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));

  const activeSet = new Set(attendeeIds.filter((id) => memberById.has(id)));
  const pool = [...activeSet];
  const nPlayers = pool.length;
  const warnings: string[] = [];

  if (nPlayers === 0) {
    const empty: Record<string, RoundTeams> = {};
    allRoundKeys.forEach((rk) => {
      empty[rk] = Object.fromEntries(teamKeys.map((tk) => [tk, []]));
    });
    return { drafts: empty, repeatPairsCount: 0, warnings };
  }

  const idxOf = new Map<string, number>();
  pool.forEach((id, i) => idxOf.set(id, i));

  const isFemale = pool.map((id) => memberById.get(id)?.gender === 'F');
  const strength = pool.map((id) => {
    if (playerWinRates[id] !== undefined) return playerWinRates[id];
    const rating = memberById.get(id)?.skillRating ?? 3;
    return Math.max(0.1, Math.min(1, rating / 5));
  });

  const maxTeamSize = Math.ceil(nPlayers / teamCount);
  const activeRules = rules.filter((r) => r.active && r.players.length >= 2);

  // Union-Find for bind groups
  const parent = pool.map((_, i) => i);
  const findRoot = (x: number): number =>
    parent[x] === x ? x : (parent[x] = findRoot(parent[x]));

  activeRules
    .filter((r) => r.type === 'bind')
    .forEach((r) => {
      const idxs = r.players
        .map((id) => idxOf.get(id))
        .filter((v): v is number => v !== undefined);
      for (let i = 1; i < idxs.length; i++) {
        parent[findRoot(idxs[i])] = findRoot(idxs[0]);
      }
    });

  const groupBuckets = new Map<number, number[]>();
  pool.forEach((_, i) => {
    const root = findRoot(i);
    const list = groupBuckets.get(root) ?? [];
    list.push(i);
    groupBuckets.set(root, list);
  });
  const bindClusters = [...groupBuckets.values()].filter((g) => g.length >= 2);
  const clusterOf = new Int16Array(nPlayers).fill(-1);
  bindClusters.forEach((g, cIdx) => {
    if (g.length > maxTeamSize) {
      warnings.push(
        `同隊綁定人數 (${g.length}人) 超過單隊上限 (${maxTeamSize}人)`,
      );
    }
    g.forEach((pIdx) => {
      clusterOf[pIdx] = cIdx;
    });
  });

  const separatePairs: Array<[number, number]> = [];
  const sepAdj: number[][] = pool.map(() => []);
  activeRules
    .filter((r) => r.type === 'separate')
    .forEach((r) => {
      const idxs = r.players
        .map((id) => idxOf.get(id))
        .filter((v): v is number => v !== undefined);
      if (idxs.length > teamCount) {
        warnings.push(`互斥分開人數 (${idxs.length}人) 超過總隊數 (${teamCount}隊)`);
      }
      for (let i = 0; i < idxs.length; i++) {
        for (let j = i + 1; j < idxs.length; j++) {
          separatePairs.push([idxs[i], idxs[j]]);
          sepAdj[idxs[i]].push(idxs[j]);
          sepAdj[idxs[j]].push(idxs[i]);
        }
      }
    });

  const shuffle = <T,>(arr: T[]): T[] => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  const freeSet = new Set(freeRoundKeys);
  const nRounds = allRoundKeys.length;

  const buildInitialPlan = (): Int8Array[] => {
    return allRoundKeys.map((rk) => {
      const assign = new Int8Array(nPlayers).fill(-1);
      if (!freeSet.has(rk) && fixedRounds[rk]) {
        teamKeys.forEach((tk, tIdx) => {
          (fixedRounds[rk][tk] || []).forEach((mid) => {
            const pIdx = idxOf.get(mid);
            if (pIdx !== undefined) assign[pIdx] = tIdx;
          });
        });
        return assign;
      }

      const sizes = new Array<number>(teamCount).fill(0);
      const hasConflict = (group: number[], tIdx: number) =>
        group.some((p) => sepAdj[p].some((other) => assign[other] === tIdx));

      const placeGroup = (group: number[]) => {
        const candidates = shuffle(
          Array.from({ length: teamCount }, (_, t) => t),
        ).sort((a, b) => sizes[a] - sizes[b]);
        const best =
          candidates.find(
            (t) => sizes[t] + group.length <= maxTeamSize && !hasConflict(group, t),
          ) ??
          candidates.find((t) => !hasConflict(group, t)) ??
          candidates[0];
        group.forEach((p) => {
          assign[p] = best;
        });
        sizes[best] += group.length;
      };

      shuffle(bindClusters)
        .sort((a, b) => b.length - a.length)
        .forEach(placeGroup);

      const singles = pool.map((_, i) => i).filter((i) => clusterOf[i] < 0);
      const constrained = shuffle(singles.filter((i) => sepAdj[i].length > 0));
      const freeFemales = shuffle(
        singles.filter((i) => sepAdj[i].length === 0 && isFemale[i]),
      );
      const freeMales = shuffle(
        singles.filter((i) => sepAdj[i].length === 0 && !isFemale[i]),
      );

      [...constrained, ...freeFemales, ...freeMales].forEach((p) =>
        placeGroup([p]),
      );
      return assign;
    });
  };

  // Precompute position preference matrix for position-aware drafting (男網專位)
  const posRankMatrix = new Uint8Array(nPlayers * 4);
  const playerHasRank1 = new Uint8Array(nPlayers);
  const playerHasRank1Or2 = new Uint8Array(nPlayers);
  const playerMultiPref = new Uint8Array(nPlayers);
  if (usePositionDraft) {
    pool.forEach((id, i) => {
      const prefs = memberById.get(id)?.positionPrefs;
      let r1Or2Count = 0;
      POS_KEYS.forEach((pk, pIdx) => {
        const rk = prefs?.[pk] ?? 0;
        posRankMatrix[i * 4 + pIdx] = rk;
        if (rk === 1) playerHasRank1[i] = 1;
        if (rk === 1 || rk === 2) {
          playerHasRank1Or2[i] = 1;
          r1Or2Count++;
        }
      });
      if (r1Or2Count >= 2) playerMultiPref[i] = 1;
    });
  }

  const evaluateCost = (plan: Int8Array[]): { cost: number; repeats: number } => {
    let cost = 0;
    let repeats = 0;

    // Pairwise repeat teammate penalty across rounds
    for (let i = 0; i < nPlayers; i++) {
      for (let j = i + 1; j < nPlayers; j++) {
        let sameCount = 0;
        let prevRound = -2;
        for (let r = 0; r < nRounds; r++) {
          if (plan[r][i] >= 0 && plan[r][i] === plan[r][j]) {
            sameCount++;
            if (r - prevRound === 1) {
              cost += 65; // Adjacent round penalty
            }
            prevRound = r;
          }
        }
        if (sameCount >= 2) {
          const pairs = (sameCount * (sameCount - 1)) / 2;
          repeats += pairs;
          cost += pairs * 105;
        }
      }
    }

    // Position-aware tracking across all rounds
    const prevPosCounts = usePositionDraft ? new Uint8Array(nPlayers * 4) : null;
    const gotRank1 = usePositionDraft ? new Uint8Array(nPlayers) : null;
    const gotRank1Or2 = usePositionDraft ? new Uint8Array(nPlayers) : null;
    const roundOutPos = usePositionDraft ? new Int8Array(nPlayers) : null;

    // Per-round balance & hard constraints
    for (let r = 0; r < nRounds; r++) {
      const isFree = freeSet.has(allRoundKeys[r]);
      const sizes = new Array<number>(teamCount).fill(0);
      const females = new Array<number>(teamCount).fill(0);
      const sumStr = new Array<number>(teamCount).fill(0);
      const teamMembers: number[][] | null = usePositionDraft
        ? Array.from({ length: teamCount }, () => [])
        : null;

      for (let p = 0; p < nPlayers; p++) {
        const t = plan[r][p];
        if (t >= 0) {
          sizes[t]++;
          if (isFemale[p]) females[t]++;
          sumStr[t] += strength[p];
          if (teamMembers) teamMembers[t].push(p);
        }
      }

      if (usePositionDraft && teamMembers && prevPosCounts && roundOutPos && gotRank1 && gotRank1Or2) {
        roundOutPos.fill(-1);
        for (let t = 0; t < teamCount; t++) {
          const teamCost = solveTeamPositionsFast(
            teamMembers[t],
            posRankMatrix,
            prevPosCounts,
            roundOutPos,
          );
          if (isFree) cost += teamCost * 2.2;
          for (const p of teamMembers[t]) {
            const assigned = roundOutPos[p];
            if (assigned >= 0 && assigned < 4) {
              prevPosCounts[p * 4 + assigned]++;
              const rk = posRankMatrix[p * 4 + assigned];
              if (rk === 1) gotRank1[p] = 1;
              if (rk === 1 || rk === 2) gotRank1Or2[p] = 1;
            }
          }
        }
      }

      if (!isFree) continue;

      const sizeDiff = Math.max(...sizes) - Math.min(...sizes);
      const femaleDiff = Math.max(...females) - Math.min(...females);
      const avgs = sumStr.map((s, t) => (sizes[t] > 0 ? s / sizes[t] : 0));
      const strDiff = (Math.max(...avgs) - Math.min(...avgs)) * 100;

      let violations = 0;
      bindClusters.forEach((g) => {
        const t0 = plan[r][g[0]];
        if (g.some((p) => plan[r][p] !== t0)) violations++;
      });
      separatePairs.forEach(([a, b]) => {
        if (plan[r][a] >= 0 && plan[r][a] === plan[r][b]) violations++;
      });

      cost +=
        Math.max(0, sizeDiff - 1) * 2500 +
        sizeDiff * 120 +
        femaleDiff * 320 +
        strDiff * 6 +
        violations * 100000;
    }

    // Cross-round position fairness & variety penalties
    if (usePositionDraft && prevPosCounts && gotRank1 && gotRank1Or2) {
      for (let p = 0; p < nPlayers; p++) {
        // 希望每個人至少能打到一次志願一；若無法，至少打到志願二
        if (playerHasRank1[p] && !gotRank1[p]) {
          cost += 220;
        }
        if (playerHasRank1Or2[p] && !gotRank1Or2[p]) {
          cost += 600;
        }
        // 若有多個志願一/二位置且總輪數 >= 2，鼓勵輪換體驗不同位置
        if (playerMultiPref[p] && nRounds >= 2) {
          let distinct = 0;
          for (let pos = 0; pos < 4; pos++) {
            if (prevPosCounts[p * 4 + pos] > 0) distinct++;
          }
          if (distinct <= 1) cost += 35;
        }
      }
    }

    return { cost, repeats };
  };

  const freeRoundIndices = allRoundKeys
    .map((rk, idx) => (freeSet.has(rk) ? idx : -1))
    .filter((idx) => idx >= 0);

  let bestPlan = buildInitialPlan();
  let bestEval = evaluateCost(bestPlan);

  if (nPlayers >= teamCount && freeRoundIndices.length > 0) {
    const restarts = 2;
    const effectiveIterations = usePositionDraft
      ? Math.min(iterations, 2400)
      : nRounds > 10
        ? Math.min(iterations, 2600)
        : iterations;
    const stepsPerRestart = Math.max(
      600,
      Math.floor(effectiveIterations / restarts),
    );

    for (let run = 0; run < restarts; run++) {
      const plan =
        run === 0 ? bestPlan.map((a) => Int8Array.from(a)) : buildInitialPlan();
      let curCost = evaluateCost(plan).cost;
      let temp = 40;
      const decay = Math.pow(0.02 / temp, 1 / stepsPerRestart);

      for (let step = 0; step < stepsPerRestart; step++, temp *= decay) {
        const rIdx =
          freeRoundIndices[Math.floor(Math.random() * freeRoundIndices.length)];
        const row = plan[rIdx];
        const pA = Math.floor(Math.random() * nPlayers);
        const pB = Math.floor(Math.random() * nPlayers);

        if (pA === pB || row[pA] === row[pB]) continue;
        if (clusterOf[pA] >= 0 || clusterOf[pB] >= 0) continue;

        const oldA = row[pA];
        const oldB = row[pB];
        row[pA] = oldB;
        row[pB] = oldA;

        const nextCost = evaluateCost(plan).cost;
        if (
          nextCost <= curCost ||
          Math.random() < Math.exp((curCost - nextCost) / temp)
        ) {
          curCost = nextCost;
        } else {
          row[pA] = oldA;
          row[pB] = oldB;
        }
      }

      const finalEval = evaluateCost(plan);
      if (finalEval.cost < bestEval.cost) {
        bestEval = finalEval;
        bestPlan = plan.map((a) => Int8Array.from(a));
      }
    }
  }

  const drafts: Record<string, RoundTeams> = {};
  allRoundKeys.forEach((rk, rIdx) => {
    const roundTeams: RoundTeams = Object.fromEntries(
      teamKeys.map((tk) => [tk, []]),
    );
    for (let p = 0; p < nPlayers; p++) {
      const tIdx = bestPlan[rIdx][p];
      if (tIdx >= 0 && tIdx < teamKeys.length) {
        roundTeams[teamKeys[tIdx]].push(pool[p]);
      }
    }
    drafts[rk] = roundTeams;
  });

  const positionAssignments = usePositionDraft
    ? assignPositionsForDrafts(drafts, members)
    : undefined;

  return {
    drafts,
    positionAssignments,
    repeatPairsCount: bestEval.repeats,
    warnings,
  };
}

export function deriveLeaderboardStats(
  members: Member[],
  sessions: VolleyballSession[],
  matches: MatchRecord[],
): PlayerLeaderboardRow[] {
  const sessionMap = new Map(sessions.map((s) => [s.id, s]));
  const memberMap = new Map(members.map((m) => [m.id, m]));

  const stats = new Map<
    string,
    {
      wins: number;
      losses: number;
      netScore: number;
      recent: Array<'W' | 'L'>;
      partners: Map<string, { games: number; wins: number }>;
    }
  >();

  members.forEach((m) => {
    stats.set(m.id, {
      wins: 0,
      losses: 0,
      netScore: 0,
      recent: [],
      partners: new Map(),
    });
  });

  const sortedMatches = [...matches].sort((a, b) =>
    a.completedAt.localeCompare(b.completedAt),
  );

  for (const match of sortedMatches) {
    const session = sessionMap.get(match.sessionId);
    if (!session) continue;
    const roundDraft = session.drafts[match.roundKey];
    if (!roundDraft) continue;

    const rosterA = roundDraft[match.teamA] ?? [];
    const rosterB = roundDraft[match.teamB] ?? [];
    const diff = (Number(match.scoreA) || 0) - (Number(match.scoreB) || 0);
    const aWon = match.winner === match.teamA;
    const bWon = match.winner === match.teamB;

    const recordSide = (roster: string[], won: boolean, netDelta: number) => {
      for (const pid of roster) {
        const st = stats.get(pid);
        if (!st) continue;
        if (won) st.wins++;
        else st.losses++;
        st.netScore += netDelta;
        st.recent.push(won ? 'W' : 'L');

        for (const mateId of roster) {
          if (mateId === pid) continue;
          const cur = st.partners.get(mateId) ?? { games: 0, wins: 0 };
          cur.games++;
          if (won) cur.wins++;
          st.partners.set(mateId, cur);
        }
      }
    };

    recordSide(rosterA, aWon, diff);
    recordSide(rosterB, bWon, -diff);
  }

  return members
    .filter((m) => !m.archived)
    .map((m) => {
      const st = stats.get(m.id)!;
      const gamesPlayed = st.wins + st.losses;
      const bestPartners = [...st.partners.entries()]
        .filter(([, p]) => p.games >= 1)
        .map(([mateId, p]) => ({
          memberId: mateId,
          name: memberMap.get(mateId)?.name ?? mateId,
          games: p.games,
          winRate: Math.round((p.wins / p.games) * 100),
        }))
        .sort((a, b) => b.winRate - a.winRate || b.games - a.games)
        .slice(0, 3);

      return {
        memberId: m.id,
        memberName: m.name,
        gender: m.gender,
        wins: st.wins,
        losses: st.losses,
        gamesPlayed,
        winRate: gamesPlayed > 0 ? Math.round((st.wins / gamesPlayed) * 100) : null,
        netScore: st.netScore,
        avgNetScore:
          gamesPlayed > 0
            ? Number((st.netScore / gamesPlayed).toFixed(1))
            : null,
        recentResults: st.recent.slice(-5),
        bestPartners,
      };
    })
    .sort(
      (a, b) =>
        b.wins - a.wins ||
        b.netScore - a.netScore ||
        (b.winRate ?? -1) - (a.winRate ?? -1) ||
        a.memberName.localeCompare(b.memberName, 'zh-Hant'),
    );
}
