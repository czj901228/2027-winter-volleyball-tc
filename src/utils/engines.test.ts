import { describe, expect, it } from 'vitest';
import { createInitialTripState } from '../data/initialData';
import { migrateTripState } from '../services/storageService';
import { buildItineraryEvents } from './calendarExport';
import { calculateCarRouteSchedule } from './carpoolRouteEngine';
import {
  buildReimbursementsCsv,
  summarizeReimbursements,
} from './reimbursementEngine';
import {
  computeMaxFitRounds,
  deriveLeaderboardStats,
  estimateSessionSchedule,
  getRoundKeys,
  getRoundLabel,
  optimizeMultiRoundDraft,
  parseClockToMinutes,
  validatePositionPreferences,
} from './volleyballEngine';

describe('2027 Winter Volleyball TC v2 Core Engines', () => {
  it('verifies 21-member roster with 馬哥 (內湖, cannot drive) replacing 吳威佑 and clean notes', () => {
    const state = createInitialTripState();
    expect(state.members).toHaveLength(21);

    const names = state.members.map((m) => m.name);
    expect(names).toContain('馬哥');
    expect(names.some((n) => n.includes('威佑'))).toBe(false);

    const maGe = state.members.find((m) => m.name === '馬哥');
    expect(maGe).toBeDefined();
    expect(maGe?.pickupLabel).toBe('內湖');
    expect(maGe?.canDrive).toBe(false);
    expect(maGe?.gender).toBe('M');

    const maleCount = state.members.filter((m) => m.gender === 'M').length;
    const femaleCount = state.members.filter((m) => m.gender === 'F').length;
    expect(maleCount).toBe(12);
    expect(femaleCount).toBe(9);

    // Ensure no special Mei / LinHao callouts remain in itinerary events
    const events = buildItineraryEvents(state.itineraryChoices);
    const combinedText = events
      .map((e) => `${e.title} ${e.description}`)
      .join(' ');
    expect(combinedText.includes('Mei')).toBe(false);
    expect(combinedText.includes('林昊')).toBe(false);
  });

  it('estimates volleyball play time accurately for 25pt (20m) vs 20pt (15m) and round_robin vs single_match', () => {
    // 3隊輪打 (3 games/round) x 3輪 x 25分制(20m) = 180 分鐘
    const rr25 = estimateSessionSchedule({
      startTime: '15:00',
      slotMinutes: 180,
      roundsCount: 3,
      teamCount: 3,
      rotationMode: 'round_robin',
      targetScore: 25,
      roundBreakMinutes: 0,
    });
    expect(rr25.minutesPerGame).toBe(20);
    expect(rr25.gamesPerRound).toBe(3);
    expect(rr25.totalGames).toBe(9);
    expect(rr25.estimatedPlayMinutes).toBe(180);
    expect(rr25.isOvertime).toBe(false);
    expect(rr25.estimatedEndClock).toBe('18:00');

    // 改為 20 分制 (15m/場) => 9 x 15 = 135 分鐘，剩餘 45 分鐘緩衝
    const rr20 = estimateSessionSchedule({
      startTime: '15:00',
      slotMinutes: 180,
      roundsCount: 3,
      teamCount: 3,
      rotationMode: 'round_robin',
      targetScore: 20,
      roundBreakMinutes: 0,
    });
    expect(rr20.minutesPerGame).toBe(15);
    expect(rr20.estimatedPlayMinutes).toBe(135);
    expect(rr20.remainingBufferMinutes).toBe(45);

    // 不輪打 single_match => 每輪 1 場
    const single25 = estimateSessionSchedule({
      startTime: '11:30',
      slotMinutes: 210,
      roundsCount: 4,
      teamCount: 2,
      rotationMode: 'single_match',
      targetScore: 25,
      roundBreakMinutes: 5,
    });
    expect(single25.gamesPerRound).toBe(1);
    expect(single25.totalGames).toBe(4);
    expect(single25.estimatedPlayMinutes).toBe(4 * 20 + 3 * 5);

    // 超時偵測
    const overtime = estimateSessionSchedule({
      startTime: '12:00',
      slotMinutes: 120,
      roundsCount: 3,
      teamCount: 3,
      rotationMode: 'round_robin',
      targetScore: 25,
      roundBreakMinutes: 0,
    });
    expect(overtime.isOvertime).toBe(true);
    expect(overtime.remainingBufferMinutes).toBe(-60);
  });

  it('balances 21 players into 3 teams of 7 (4M + 3F each) across multiple rounds while respecting bind/separate rules', () => {
    const state = createInitialTripState();
    const allIds = state.members.map((m) => m.id);

    const res = optimizeMultiRoundDraft({
      attendeeIds: allIds,
      teamCount: 3,
      freeRoundKeys: ['R1', 'R2', 'R3'],
      members: state.members,
      rules: [
        { id: 'r-bind', type: 'bind', players: ['m01', 'm10'], active: true },
        {
          id: 'r-sep',
          type: 'separate',
          players: ['m02', 'm04'],
          active: true,
        },
      ],
      iterations: 3000,
    });

    const memberMap = new Map(state.members.map((m) => [m.id, m]));

    for (const rk of ['R1', 'R2', 'R3']) {
      const round = res.drafts[rk];
      expect(round.A).toHaveLength(7);
      expect(round.B).toHaveLength(7);
      expect(round.C).toHaveLength(7);

      // Gender balance: 12M + 9F across 3 teams => 4M + 3F per team
      for (const tk of ['A', 'B', 'C']) {
        const females = round[tk].filter(
          (id) => memberMap.get(id)?.gender === 'F',
        ).length;
        expect(females).toBe(3);
      }

      // Bind rule: m01 & m10 (馬哥) in same team
      const teamOfM01 = ['A', 'B', 'C'].find((tk) => round[tk].includes('m01'));
      const teamOfM10 = ['A', 'B', 'C'].find((tk) => round[tk].includes('m10'));
      expect(teamOfM01).toBe(teamOfM10);

      // Separate rule: m02 & m04 in different teams
      const teamOfM02 = ['A', 'B', 'C'].find((tk) => round[tk].includes('m02'));
      const teamOfM04 = ['A', 'B', 'C'].find((tk) => round[tk].includes('m04'));
      expect(teamOfM02).not.toBe(teamOfM04);
    }
  });

  it('derives player leaderboard wins, losses, win rate, and net score from match records', () => {
    const state = createInitialTripState();
    const d2 = state.volleyballSessions.find((s) => s.id === 's-d2-alcohol')!;
    const teamAIds = d2.drafts.R1.A;
    const teamBIds = d2.drafts.R1.B;

    const lb = deriveLeaderboardStats(
      state.members,
      [d2],
      [
        {
          id: 'm1',
          sessionId: d2.id,
          roundKey: 'R1',
          gameNum: 1,
          teamA: 'A',
          teamB: 'B',
          scoreA: 25,
          scoreB: 21,
          winner: 'A',
          completedAt: '2027-01-23T16:00:00.000Z',
        },
      ],
    );

    const sampleWinner = lb.find((r) => r.memberId === teamAIds[0])!;
    const sampleLoser = lb.find((r) => r.memberId === teamBIds[0])!;
    expect(sampleWinner.wins).toBe(1);
    expect(sampleWinner.netScore).toBe(4);
    expect(sampleWinner.winRate).toBe(100);
    expect(sampleLoser.losses).toBe(1);
    expect(sampleLoser.netScore).toBe(-4);
  });

  it('back-calculates multi-stop pickup ETAs for 11:30 arrival and forward-calculates 19:00 return ETAs', () => {
    const state = createInitialTripState();
    const car1Out = state.carsByLeg.outbound[0]; // 基隆 -> 內湖(馬哥) -> 南港分局 -> 後山埤 -> 台中 11:30
    const outSched = calculateCarRouteSchedule(car1Out);

    expect(outSched.destinationArrivalClock).toBe('11:30');
    expect(outSched.stopsSchedule).toHaveLength(3);
    expect(outSched.stopsSchedule[0].passengerIds).toContain('m10'); // 馬哥於第 1 站內湖上車

    const depMin = parseClockToMinutes(outSched.driverDepartureClock);
    const s1Min = parseClockToMinutes(outSched.stopsSchedule[0].arrivalClock);
    const s2Min = parseClockToMinutes(outSched.stopsSchedule[1].arrivalClock);
    const s3Min = parseClockToMinutes(outSched.stopsSchedule[2].arrivalClock);
    const arrMin = parseClockToMinutes(outSched.destinationArrivalClock);

    expect(depMin).toBeLessThan(s1Min);
    expect(s1Min).toBeLessThan(s2Min);
    expect(s2Min).toBeLessThan(s3Min);
    expect(s3Min).toBeLessThan(arrMin);

    const car1Ret = state.carsByLeg.return[0];
    const retSched = calculateCarRouteSchedule(car1Ret);
    expect(retSched.driverDepartureClock).toBe('19:00');
    expect(
      parseClockToMinutes(retSched.destinationArrivalClock),
    ).toBeGreaterThan(parseClockToMinutes('19:00'));
  });

  it('summarizes simplified reimbursements by payer and exports valid CSV', () => {
    const state = createInitialTripState();
    const entries = [
      ...state.reimbursements,
      {
        id: 'r-test',
        createdAt: '2027-01-22T19:00:00.000Z',
        dayLabel: 'D1' as const,
        category: 'food_drink' as const,
        title: '好市多酒水冰塊採買',
        amount: 6800,
        paidByMemberId: 'm10', // 馬哥先付
        note: '威士忌與氣泡水',
        settledByTreasurer: false,
      },
    ];

    const summary = summarizeReimbursements(state.members, entries);
    expect(summary.totalAmount).toBe(57000 + 6750 + 6948 + 6800);

    const maGeSummary = summary.byPayer.find((p) => p.memberId === 'm10');
    expect(maGeSummary?.totalAdvanced).toBe(6800);
    expect(maGeSummary?.memberName).toBe('馬哥');

    const csv = buildReimbursementsCsv(state.members, entries);
    expect(csv).toContain('好市多酒水冰塊採買');
    expect(csv).toContain('馬哥');
  });

  it('schedules D2 9-hour 7v7 session to 8 full rounds running past midnight (00:05) and supports custom round counts up to 30', () => {
    const state = createInitialTripState();
    const d2 = state.volleyballSessions.find((s) => s.id === 's-d2-alcohol')!;
    expect(d2.roundsCount).toBe(8);
    expect(Object.keys(d2.drafts)).toHaveLength(8);

    const est = estimateSessionSchedule(d2);
    expect(est.totalGames).toBe(24);
    expect(est.estimatedPlayMinutes).toBe(515);
    expect(est.estimatedEndClock).toBe('00:05');
    expect(est.isOvertime).toBe(false);
    expect(est.remainingBufferMinutes).toBe(25);

    expect(computeMaxFitRounds(d2)).toBe(8);
    expect(getRoundKeys(12)).toHaveLength(12);
    expect(getRoundLabel('R12')).toBe('第 12 輪');
    expect(getRoundKeys(50)).toHaveLength(30);
  });

  it('includes both cardboard boxes and black trash bags in the VolleyZone checklist', () => {
    const state = createInitialTripState();
    const texts = state.eventPlan.checklist.map((c) => c.text).join(' ');
    expect(texts).toContain('紙箱');
    expect(texts).toContain('垃圾袋');
  });

  it('sorts extra itinerary items chronologically including late-night post-midnight items on D2', () => {
    const state = createInitialTripState();
    const events = buildItineraryEvents(state.itineraryChoices, {}, [
      {
        id: 'ex-d1-early',
        day: 'D1',
        timeDisplay: '13:30 – 14:00',
        title: '中場買手搖',
        location: '諾亞西屯館附近',
        description: '買飲料',
        mapsUrl: '',
      },
      {
        id: 'ex-d2-late',
        day: 'D2',
        timeDisplay: '01:00 – 02:00',
        title: '深夜慶功聊天',
        location: '烈美館',
        description: '續攤',
        mapsUrl: '',
      },
      {
        id: 'ex-d2-morning',
        day: 'D2',
        timeDisplay: '09:30 – 10:30',
        title: '早起咖啡',
        location: '逢甲',
        description: '醒腦',
        mapsUrl: '',
      },
    ]);

    const d1Titles = events.filter((e) => e.day === 'D1').map((e) => e.title);
    expect(d1Titles.indexOf('中場買手搖')).toBeGreaterThan(
      d1Titles.findIndex((t) => t.includes('男網專場')),
    );
    expect(d1Titles.indexOf('中場買手搖')).toBeLessThan(
      d1Titles.findIndex((t) => t.includes('混排交流場')),
    );

    const d2Titles = events.filter((e) => e.day === 'D2').map((e) => e.title);
    expect(d2Titles[0]).toBe('早起咖啡');
    expect(d2Titles[d2Titles.length - 1]).toBe('深夜慶功聊天');
  });

  it('validates volleyball position preferences (min 2, up to 4, allows tied ranks)', () => {
    expect(validatePositionPreferences({}).valid).toBe(false);
    expect(validatePositionPreferences({ OP: 1 }).valid).toBe(false);
    expect(
      validatePositionPreferences({ OP: 1, OH: 2, S: 2, MB: 4 }),
    ).toEqual({ valid: true, count: 4 });
    expect(validatePositionPreferences({ S: 1, OH: 1 })).toEqual({
      valid: true,
      count: 2,
    });
  });

  it('drafts Men Net 6v6 teams with exact 1S/2OH/2MB/1OP composition and gives players preferred positions & variety', () => {
    const state = createInitialTripState();
    const mens = state.volleyballSessions.find((s) => s.id === 's-d1-mens')!;
    expect(mens.usePositionDraft).toBe(true);

    const res = optimizeMultiRoundDraft({
      attendeeIds: mens.attendeeIds,
      teamCount: 2,
      freeRoundKeys: ['R1', 'R2', 'R3', 'R4'],
      members: state.members,
      rules: [],
      usePositionDraft: true,
      iterations: 2200,
    });

    expect(res.positionAssignments).toBeDefined();
    const memberMap = new Map(state.members.map((m) => [m.id, m]));
    const positionsPlayedByMember = new Map<string, Set<string>>();
    const bestRankHitByMember = new Map<string, number>();

    for (const rk of ['R1', 'R2', 'R3', 'R4']) {
      for (const tk of ['A', 'B']) {
        const roster = res.drafts[rk][tk];
        expect(roster).toHaveLength(6);
        const posMap = res.positionAssignments![rk][tk];
        const counts = { S: 0, OH: 0, MB: 0, OP: 0 };
        for (const pid of roster) {
          const p = posMap[pid];
          expect(p).toBeDefined();
          counts[p] += 1;
          if (!positionsPlayedByMember.has(pid)) {
            positionsPlayedByMember.set(pid, new Set());
          }
          positionsPlayedByMember.get(pid)!.add(p);
          const prefRank = memberMap.get(pid)?.positionPrefs?.[p] ?? 99;
          bestRankHitByMember.set(
            pid,
            Math.min(bestRankHitByMember.get(pid) ?? 99, prefRank),
          );
        }
        expect(counts).toEqual({ S: 1, OH: 2, MB: 2, OP: 1 });
      }
    }

    // Everyone should hit Rank 1 or Rank 2 across the 4 rounds
    for (const pid of mens.attendeeIds) {
      expect(bestRankHitByMember.get(pid) ?? 99).toBeLessThanOrEqual(2);
    }
    // Majority of players should experience more than 1 position across 4 rounds
    const multiPosCount = mens.attendeeIds.filter(
      (pid) => (positionsPlayedByMember.get(pid)?.size ?? 0) >= 2,
    ).length;
    expect(multiPosCount).toBeGreaterThanOrEqual(8);
  });

  it('removes sensitive bank account string from initial and migrated states', () => {
    const state = createInitialTripState();
    const serialized = JSON.stringify(state);
    expect(serialized).not.toContain('82110000148120');
    expect(serialized).not.toContain('富邦(012)');

    // Ensure migration scrubs cached legacy highlightNote too
    const legacy = {
      ...state,
      landmarks: state.landmarks.map((lm) =>
        lm.id === 'lm-noah'
          ? {
              ...lm,
              highlightNote: '富邦(012) 82110000148120 匯款後需回傳截圖確認',
            }
          : lm,
      ),
    };
    const migrated = migrateTripState(legacy);
    expect(JSON.stringify(migrated)).not.toContain('82110000148120');
  });
});
