import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Maximize2,
  RotateCcw,
  Shuffle,
  Undo2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useTrip } from '../context/useTrip';
import {
  estimateSessionSchedule,
  getRoundKeys,
  getRoundLabel,
  getTeamKeys,
  TEAM_COLORS,
} from '../utils/volleyballEngine';

type CourtSubTab = 'checkin' | 'teams' | 'score';

export function CourtModeModal() {
  const {
    state,
    courtModeSessionId,
    closeCourtMode,
    openCourtMode,
    isAdmin,
    canRecordMatches,
    whoAmIId,
    toggleSessionCheckIn,
    setAllSessionCheckIn,
    runSessionAutoDraft,
    upsertMatchRecord,
    updateEventPlan,
    showToast,
  } = useTrip();

  const session = useMemo(
    () =>
      state.volleyballSessions.find((s) => s.id === courtModeSessionId) ?? null,
    [courtModeSessionId, state.volleyballSessions],
  );

  const [subTab, setSubTab] = useState<CourtSubTab>('score');
  const [activeRound, setActiveRound] = useState<string>('R1');
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(0);
  const [scoreA, setScoreA] = useState<number>(0);
  const [scoreB, setScoreB] = useState<number>(0);
  const [swappedSides, setSwappedSides] = useState<boolean>(false);
  const [history, setHistory] = useState<Array<[number, number]>>([]);
  const [wakeLocked, setWakeLocked] = useState<boolean>(false);

  // 啟用 Screen Wake Lock 防止場邊平板／手機休眠
  useEffect(() => {
    if (!session) return;
    let sentinel: WakeLockSentinel | null = null;
    const reqWake = async () => {
      try {
        if ('wakeLock' in navigator) {
          sentinel = await navigator.wakeLock.request('screen');
          setWakeLocked(true);
        }
      } catch {
        setWakeLocked(false);
      }
    };
    void reqWake();
    return () => {
      if (sentinel) {
        void sentinel.release().catch(() => {});
      }
      setWakeLocked(false);
    };
  }, [session]);

  const memberMap = useMemo(
    () => new Map(state.members.map((m) => [m.id, m])),
    [state.members],
  );

  const scheduleEst = useMemo(
    () => (session ? estimateSessionSchedule(session) : null),
    [session],
  );

  if (!session || !scheduleEst) return null;

  const roundKeys = getRoundKeys(session.roundsCount);
  const safeRound = roundKeys.includes(activeRound)
    ? activeRound
    : (roundKeys[0] ?? 'R1');

  const slots = scheduleEst.scheduledGames;
  const currentSlot = slots[activeSlotIdx] ?? slots[0];

  const selectSlot = (idx: number) => {
    const clamped = Math.max(0, Math.min(slots.length - 1, idx));
    setActiveSlotIdx(clamped);
    const target = slots[clamped];
    if (target) {
      setActiveRound(target.roundKey);
      const existing = state.volleyballMatches.find(
        (m) =>
          m.sessionId === session.id &&
          m.roundKey === target.roundKey &&
          m.gameNum === target.gameNum,
      );
      setScoreA(existing ? existing.scoreA : 0);
      setScoreB(existing ? existing.scoreB : 0);
      setHistory([]);
    }
  };

  const adjustScore = (team: 'A' | 'B', delta: number) => {
    setHistory((prev) => [...prev.slice(-25), [scoreA, scoreB]]);
    if (team === 'A') {
      setScoreA((v) => Math.max(0, v + delta));
    } else {
      setScoreB((v) => Math.max(0, v + delta));
    }
  };

  const undoLastPoint = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setScoreA(last[0]);
    setScoreB(last[1]);
    setHistory((prev) => prev.slice(0, -1));
  };

  const resetCurrentScore = () => {
    setHistory((prev) => [...prev.slice(-25), [scoreA, scoreB]]);
    setScoreA(0);
    setScoreB(0);
  };

  // Deuce 與賽末點狀態計算
  const target = session.targetScore;
  const isDeuceState =
    session.allowDeuce &&
    scoreA >= target - 1 &&
    scoreB >= target - 1 &&
    Math.abs(scoreA - scoreB) < 2;

  const hasReachedWin = session.allowDeuce
    ? (scoreA >= target || scoreB >= target) && Math.abs(scoreA - scoreB) >= 2
    : scoreA >= target || scoreB >= target;

  const isSetPoint =
    !hasReachedWin &&
    ((scoreA >= target - 1 && scoreA - scoreB >= 1) ||
      (scoreB >= target - 1 && scoreB - scoreA >= 1));

  const submitCurrentScoreAndNext = () => {
    if (!currentSlot) return;
    if (scoreA === scoreB) {
      showToast('目前平手，請確認勝負分數後再送出');
      return;
    }
    const winner = scoreA > scoreB ? currentSlot.teamA : currentSlot.teamB;
    upsertMatchRecord({
      sessionId: session.id,
      roundKey: currentSlot.roundKey,
      gameNum: currentSlot.gameNum,
      teamA: currentSlot.teamA,
      teamB: currentSlot.teamB,
      scoreA,
      scoreB,
      winner,
    });

    const nextIdx = activeSlotIdx + 1;
    if (nextIdx < slots.length) {
      if (session.linkedToEventHub) {
        updateEventPlan({ currentMatchKey: slots[nextIdx].key });
      }
      selectSlot(nextIdx);
    } else {
      showToast('已完成本場次所有預排賽程！');
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen().catch(() => {});
    } else {
      void document.exitFullscreen().catch(() => {});
    }
  };

  const leftSide = swappedSides ? ('B' as const) : ('A' as const);
  const rightSide = swappedSides ? ('A' as const) : ('B' as const);

  const getTeamTitle = (roundKey: string, teamKey: string) => {
    if (session.linkedToEventHub) {
      const custom =
        state.eventPlan.teamMetaByRound[roundKey]?.[teamKey]?.customName;
      if (custom) return `${teamKey} 隊 · ${custom}`;
    }
    return `Team ${teamKey}`;
  };

  return (
    <div className="court-overlay" role="dialog" aria-label="排球現場模式">
      {/* Top Control Bar */}
      <div className="court-topbar">
        <div className="flex-row" style={{ gap: 10 }}>
          <span
            className="apple-badge"
            style={{
              background: 'rgba(48, 209, 88, 0.2)',
              color: '#48E26E',
            }}
          >
            📺 現場模式 {wakeLocked ? '· 螢幕常亮中' : ''}
          </span>

          <select
            aria-label="切換現場模式場次"
            className="apple-select"
            style={{
              width: 'auto',
              background: '#1C1C1E',
              color: '#F5F5F7',
              borderColor: 'rgba(255,255,255,0.18)',
              padding: '5px 10px',
              fontSize: 13,
              fontWeight: 600,
            }}
            value={session.id}
            onChange={(e) => {
              openCourtMode(e.target.value);
              setActiveSlotIdx(0);
              setScoreA(0);
              setScoreB(0);
            }}
          >
            {state.volleyballSessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.dayLabel}｜{s.title} ({s.startTime}–{s.endTime})
              </option>
            ))}
          </select>
        </div>

        <div className="flex-row" style={{ gap: 6 }}>
          {(
            [
              { id: 'checkin', label: '🙋 報到・分隊' },
              { id: 'teams', label: '👥 大字分隊表' },
              { id: 'score', label: '🏐 全螢幕翻分板' },
            ] as Array<{ id: CourtSubTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              className="btn-apple btn-sm"
              style={{
                background:
                  subTab === t.id ? '#0A84FF' : 'rgba(255,255,255,0.1)',
                color: '#FFFFFF',
              }}
              onClick={() => setSubTab(t.id)}
            >
              {t.label}
            </button>
          ))}

          <button
            type="button"
            className="btn-apple btn-sm"
            style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}
            onClick={toggleFullscreen}
            title="切換全螢幕顯示"
          >
            <Maximize2 size={14} />
          </button>

          <button
            type="button"
            className="btn-apple btn-sm"
            style={{ background: 'rgba(255,69,58,0.22)', color: '#FF6961' }}
            onClick={closeCourtMode}
          >
            <X size={14} /> 離開現場
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="court-body">
        {/* 1. Check-in & Instant Balance Draft */}
        {subTab === 'checkin' && (
          <div className="page-stack" style={{ gap: 14 }}>
            <div
              className="flex-between"
              style={{
                background: '#1C1C1E',
                padding: '14px 18px',
                borderRadius: 16,
                border: '0.5px solid rgba(255,255,255,0.1)',
              }}
            >
              <div>
                <div style={{ fontSize: 17, fontWeight: 700 }}>
                  現場點名報到（已到 {session.arrivedIds.length} / 報名{' '}
                  {session.attendeeIds.length} 人）
                </div>
                <div style={{ fontSize: 13, color: '#A1A1A6', marginTop: 2 }}>
                  {canRecordMatches
                    ? '點擊名字即可切換到場順序；管理員可依實際到場人員一鍵產生平衡分隊'
                    : '唯讀檢視中（僅管理員／紀錄員可點名報到，僅管理員可重分）'}
                </div>
              </div>

              <div className="flex-row">
                {canRecordMatches && (
                  <>
                    <button
                      type="button"
                      className="btn-apple btn-sm"
                      style={{
                        background: 'rgba(255,255,255,0.12)',
                        color: '#fff',
                      }}
                      onClick={() => setAllSessionCheckIn(session.id, true)}
                    >
                      <UserCheck size={14} /> 全員到齊
                    </button>
                    <button
                      type="button"
                      className="btn-apple btn-sm"
                      style={{
                        background: 'rgba(255,255,255,0.08)',
                        color: '#A1A1A6',
                      }}
                      onClick={() => setAllSessionCheckIn(session.id, false)}
                    >
                      清空重點
                    </button>
                  </>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    className="btn-apple btn-primary btn-sm"
                    onClick={() => {
                      runSessionAutoDraft(session.id, 'all', true);
                      setSubTab('teams');
                    }}
                  >
                    <Shuffle size={14} /> 依已到場人員自動平衡分隊
                  </button>
                )}
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(158px, 1fr))',
                gap: 10,
              }}
            >
              {session.attendeeIds.map((mid) => {
                const m = memberMap.get(mid);
                if (!m) return null;
                const orderIdx = session.arrivedIds.indexOf(mid);
                const arrived = orderIdx >= 0;
                return (
                  <button
                    key={mid}
                    type="button"
                    disabled={!canRecordMatches}
                    onClick={() => toggleSessionCheckIn(session.id, mid)}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 14,
                      border: arrived
                        ? '1.5px solid #30D158'
                        : '1px solid rgba(255,255,255,0.12)',
                      background: arrived
                        ? 'rgba(48, 209, 88, 0.16)'
                        : '#1C1C1E',
                      color: '#F5F5F7',
                      textAlign: 'left',
                      cursor: canRecordMatches ? 'pointer' : 'default',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>
                        {m.name}
                      </div>
                      <div style={{ fontSize: 12, color: '#A1A1A6' }}>
                        {m.gender === 'F' ? '女' : '男'} ·{' '}
                        {arrived ? `已報到 #${orderIdx + 1}` : '未到場'}
                      </div>
                    </div>
                    {arrived && (
                      <CheckCircle2 size={18} style={{ color: '#30D158' }} />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. Large-Font Court Team Display */}
        {subTab === 'teams' && (
          <div className="page-stack" style={{ gap: 14 }}>
            <div
              className="flex-between"
              style={{ alignItems: 'flex-start', gap: 10 }}
            >
              <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {roundKeys.map((rk) => (
                  <button
                    key={rk}
                    type="button"
                    className="btn-apple btn-sm"
                    style={{
                      background:
                        safeRound === rk ? '#0A84FF' : 'rgba(255,255,255,0.1)',
                      color: '#fff',
                    }}
                    onClick={() => setActiveRound(rk)}
                  >
                    {getRoundLabel(rk)} ({rk})
                  </button>
                ))}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  className="btn-apple btn-sm"
                  style={{ background: 'rgba(255,255,255,0.12)', color: '#fff' }}
                  onClick={() =>
                    runSessionAutoDraft(session.id, safeRound, false)
                  }
                >
                  <Shuffle size={14} /> 重抽本輪 ({safeRound})
                </button>
              )}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(auto-fit, minmax(260px, 1fr))`,
                gap: 16,
              }}
            >
              {getTeamKeys(session.teamCount).map((tk) => {
                const rosterIds = session.drafts[safeRound]?.[tk] ?? [];
                const teamColor = TEAM_COLORS[tk] ?? '#0A84FF';
                const fCount = rosterIds.filter(
                  (id) => memberMap.get(id)?.gender === 'F',
                ).length;
                const mCount = rosterIds.length - fCount;

                return (
                  <div
                    key={tk}
                    style={{
                      background: '#1C1C1E',
                      borderRadius: 20,
                      padding: 18,
                      border: `1.5px solid ${teamColor}`,
                    }}
                  >
                    <div
                      className="flex-between"
                      style={{
                        paddingBottom: 10,
                        marginBottom: 12,
                        borderBottom: '0.5px solid rgba(255,255,255,0.12)',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 20,
                          fontWeight: 800,
                          color: teamColor,
                        }}
                      >
                        {getTeamTitle(safeRound, tk)}
                      </span>
                      <span
                        className="tabular"
                        style={{ fontSize: 13.5, color: '#A1A1A6' }}
                      >
                        <Users
                          size={13}
                          style={{ verticalAlign: '-1px', marginRight: 4 }}
                        />
                        {rosterIds.length} 人（{mCount}男 {fCount}女）
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      {rosterIds.map((mid, idx) => {
                        const m = memberMap.get(mid);
                        if (!m) return null;
                        const isMe = mid === whoAmIId;
                        return (
                          <div
                            key={mid}
                            style={{
                              padding: '9px 12px',
                              borderRadius: 12,
                              background: isMe
                                ? 'rgba(10, 132, 255, 0.25)'
                                : 'rgba(255,255,255,0.05)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              fontSize: 17,
                              fontWeight: 700,
                            }}
                          >
                            <span>
                              <span
                                className="tabular"
                                style={{
                                  color: '#A1A1A6',
                                  fontSize: 13,
                                  marginRight: 8,
                                }}
                              >
                                #{idx + 1}
                              </span>
                              {m.name}
                            </span>
                            <span
                              style={{
                                fontSize: 12,
                                padding: '2px 8px',
                                borderRadius: 999,
                                background:
                                  m.gender === 'F'
                                    ? 'rgba(255, 55, 95, 0.22)'
                                    : 'rgba(10, 132, 255, 0.22)',
                                color:
                                  m.gender === 'F' ? '#FF6482' : '#5AC8FA',
                              }}
                            >
                              {m.gender === 'F' ? '女' : '男'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. Full-Screen Flipboard Scoreboard */}
        {subTab === 'score' && currentSlot && (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            {/* Match Selector Strip */}
            <div
              className="flex-between"
              style={{
                background: '#1C1C1E',
                padding: '10px 14px',
                borderRadius: 16,
                border: '0.5px solid rgba(255,255,255,0.1)',
              }}
            >
              <div className="flex-row" style={{ gap: 8 }}>
                <select
                  aria-label="選擇比賽場次"
                  className="apple-select tabular"
                  style={{
                    width: 'auto',
                    background: '#2C2C2E',
                    color: '#fff',
                    borderColor: 'rgba(255,255,255,0.15)',
                    fontWeight: 700,
                  }}
                  value={activeSlotIdx}
                  onChange={(e) => selectSlot(Number(e.target.value))}
                >
                  {slots.map((sl, idx) => {
                    const done = state.volleyballMatches.find(
                      (m) =>
                        m.sessionId === session.id &&
                        m.roundKey === sl.roundKey &&
                        m.gameNum === sl.gameNum,
                    );
                    return (
                      <option key={sl.key} value={idx}>
                        [{sl.startClock}] {sl.roundLabel} 第{sl.gameNum}場：
                        {sl.teamA} vs {sl.teamB}
                        {sl.restingTeams.length
                          ? `（休:${sl.restingTeams.join(',')}）`
                          : ''}
                        {done ? ` ✓ (${done.scoreA}:${done.scoreB})` : ''}
                      </option>
                    );
                  })}
                </select>

                <span
                  className="apple-badge tabular"
                  style={{
                    background: 'rgba(255,255,255,0.1)',
                    color: '#F5F5F7',
                  }}
                >
                  目標 {session.targetScore} 分
                  {session.allowDeuce ? '（可 Deuce）' : ''}
                </span>

                {currentSlot.restingTeams.length > 0 && (
                  <span
                    className="apple-badge"
                    style={{
                      background: 'rgba(255, 159, 10, 0.2)',
                      color: '#FFB340',
                    }}
                  >
                    場邊休息／翻分隊：{currentSlot.restingTeams.join('、')} 隊
                  </span>
                )}

                {isDeuceState && (
                  <span
                    className="apple-badge"
                    style={{
                      background: '#FF453A',
                      color: '#fff',
                      fontSize: 13,
                    }}
                  >
                    🔥 DEUCE 激戰中（需連贏 2 分）
                  </span>
                )}

                {isSetPoint && !isDeuceState && (
                  <span
                    className="apple-badge"
                    style={{
                      background: '#FF9F0A',
                      color: '#1D1D1F',
                      fontSize: 13,
                    }}
                  >
                    ⚡ 局點 / 賽末點
                  </span>
                )}

                {hasReachedWin && (
                  <span
                    className="apple-badge"
                    style={{
                      background: '#30D158',
                      color: '#000',
                      fontSize: 13,
                    }}
                  >
                    🏆 已達勝利分數！可送出本場結果
                  </span>
                )}
              </div>

              <div className="flex-row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn-apple btn-sm"
                  style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}
                  onClick={() => setSwappedSides((v) => !v)}
                >
                  <ArrowLeftRight size={14} /> 換邊顯示
                </button>
                {canRecordMatches && (
                  <>
                    <button
                      type="button"
                      className="btn-apple btn-sm"
                      style={{
                        background: 'rgba(255,255,255,0.1)',
                        color: '#fff',
                      }}
                      onClick={undoLastPoint}
                      disabled={history.length === 0}
                    >
                      <Undo2 size={14} /> 復原
                    </button>
                    <button
                      type="button"
                      className="btn-apple btn-sm"
                      style={{
                        background: 'rgba(255,255,255,0.1)',
                        color: '#fff',
                      }}
                      onClick={resetCurrentScore}
                    >
                      <RotateCcw size={14} /> 歸零
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Dual Giant Score Panes */}
            <div className="court-flipboard">
              {[leftSide, rightSide].map((side, paneIdx) => {
                const teamKey =
                  side === 'A' ? currentSlot.teamA : currentSlot.teamB;
                const val = side === 'A' ? scoreA : scoreB;
                const roster = (
                  session.drafts[currentSlot.roundKey]?.[teamKey] ?? []
                )
                  .map((id) => memberMap.get(id)?.name.split(' ')[0] ?? '')
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <div
                    key={side}
                    className={`court-score-pane ${paneIdx === 0 ? 'pane-blue' : 'pane-orange'}`}
                    onClick={() => {
                      if (canRecordMatches) adjustScore(side, 1);
                    }}
                    role={canRecordMatches ? 'button' : undefined}
                    tabIndex={canRecordMatches ? 0 : undefined}
                    aria-label={
                      canRecordMatches ? `${teamKey} 隊加一分` : undefined
                    }
                    style={{
                      cursor: canRecordMatches ? 'pointer' : 'default',
                    }}
                    onKeyDown={(e) => {
                      if (
                        canRecordMatches &&
                        (e.key === 'Enter' || e.key === ' ')
                      ) {
                        e.preventDefault();
                        adjustScore(side, 1);
                      }
                    }}
                  >
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 24, fontWeight: 800 }}>
                        {getTeamTitle(currentSlot.roundKey, teamKey)}
                      </div>
                      <div
                        style={{
                          fontSize: 13,
                          color: 'rgba(245,245,247,0.72)',
                          marginTop: 4,
                        }}
                      >
                        {roster ||
                          (canRecordMatches
                            ? '點擊大字直接 +1 分'
                            : '大字即時看分模式')}
                      </div>
                    </div>

                    <div className="court-big-digit">{val}</div>

                    {canRecordMatches && (
                      <div
                        className="flex-row"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="btn-apple"
                          style={{
                            background: 'rgba(255,255,255,0.14)',
                            color: '#fff',
                            minWidth: 72,
                          }}
                          onClick={() => adjustScore(side, -1)}
                        >
                          - 1
                        </button>
                        <button
                          type="button"
                          className="btn-apple btn-primary"
                          style={{ minWidth: 110 }}
                          onClick={() => adjustScore(side, 1)}
                        >
                          + 1 得分
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Submit Match Footer */}
            <div
              className="flex-between"
              style={{
                background: '#1C1C1E',
                padding: '12px 18px',
                borderRadius: 16,
                border: '0.5px solid rgba(255,255,255,0.1)',
              }}
            >
              <div style={{ fontSize: 13, color: '#A1A1A6' }}>
                {canRecordMatches
                  ? '您目前具備紀錄員／管理員權限，可直接送出寫入戰情室排行榜'
                  : '目前為唯讀觀戰模式（如需翻分登錄，請切換為紀錄員或管理員身分）'}
              </div>
              {canRecordMatches && (
                <button
                  type="button"
                  className="btn-apple"
                  style={{
                    background: '#30D158',
                    color: '#000000',
                    fontWeight: 800,
                  }}
                  onClick={submitCurrentScoreAndNext}
                >
                  <Check size={16} /> 送出本場比分 ({currentSlot.teamA} {scoreA}{' '}
                  : {scoreB} {currentSlot.teamB}) 並進入下一場
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
