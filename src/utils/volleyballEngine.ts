import type {
  DraftRule,
  MatchRecord,
  Member,
  RotationMode,
  RoundTeams,
  TargetScoreOption,
  VolleyballSession,
} from '../types/trip';

export const TEAM_COLORS: Record<string, string> = {
  A: '#007AFF', // Apple Blue
  B: '#34C759', // Apple Green
  C: '#FF9500', // Apple Orange
  D: '#5856D6', // Apple Indigo
};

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
}

export interface OptimizeDraftResult {
  drafts: Record<string, RoundTeams>;
  repeatPairsCount: number;
  warnings: string[];
}

/**
 * 移植並擴充自排球結算戰情室 Index.html 之 optimizeDraftPlan 模擬退火演算法
 * 支援 2 / 3 (含21人制 7v7×3) / 4 隊與任意輪數，同時平衡人數、性別、實力、綁定/互斥規則並最小化重複同隊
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

    // Per-round balance & hard constraints
    for (let r = 0; r < nRounds; r++) {
      if (!freeSet.has(allRoundKeys[r])) continue;
      const sizes = new Array<number>(teamCount).fill(0);
      const females = new Array<number>(teamCount).fill(0);
      const sumStr = new Array<number>(teamCount).fill(0);

      for (let p = 0; p < nPlayers; p++) {
        const t = plan[r][p];
        if (t >= 0) {
          sizes[t]++;
          if (isFemale[p]) females[t]++;
          sumStr[t] += strength[p];
        }
      }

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

    return { cost, repeats };
  };

  const freeRoundIndices = allRoundKeys
    .map((rk, idx) => (freeSet.has(rk) ? idx : -1))
    .filter((idx) => idx >= 0);

  let bestPlan = buildInitialPlan();
  let bestEval = evaluateCost(bestPlan);

  if (nPlayers >= teamCount && freeRoundIndices.length > 0) {
    const restarts = 2;
    const effectiveIterations =
      nRounds > 10 ? Math.min(iterations, 2600) : iterations;
    const stepsPerRestart = Math.max(
      800,
      Math.floor(effectiveIterations / restarts),
    );

    for (let run = 0; run < restarts; run++) {
      const plan = run === 0 ? bestPlan.map((a) => Int8Array.from(a)) : buildInitialPlan();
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

  return {
    drafts,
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
