import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  Flame,
  Link2,
  Lock,
  MonitorPlay,
  Plus,
  Shuffle,
  Sliders,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  Unlink,
  Users,
  X,
} from 'lucide-react';
import { useTrip } from '../../context/useTrip';
import type {
  PositionPreferences,
  PositionRank,
  RotationMode,
  TargetScoreOption,
  VolleyballPosition,
} from '../../types/trip';
import {
  computeMaxFitRounds,
  deriveLeaderboardStats,
  estimateSessionSchedule,
  formatPositionPrefsSummary,
  getRoundKeys,
  getRoundLabel,
  getTeamKeys,
  MAX_ROUNDS_COUNT,
  POSITION_LABEL_MAP,
  TEAM_COLORS,
  validatePositionPreferences,
  VOLLEYBALL_POSITIONS,
} from '../../utils/volleyballEngine';

type VbSubView = 'live' | 'draft' | 'matches' | 'leaderboard';

export function VolleyballTab() {
  const {
    state,
    focusedSessionId,
    setFocusedSessionId,
    openCourtMode,
    whoAmIId,
    isAdmin,
    canRecordMatches,
    addVolleyballSession,
    updateVolleyballSession,
    deleteVolleyballSession,
    toggleSessionAttendee,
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
    adjustEventDelay,
    showToast,
  } = useTrip();

  const [subView, setSubView] = useState<VbSubView>('draft');
  const [selectedRound, setSelectedRound] = useState<string>('R1');
  const [liveSlotKeyBySession, setLiveSlotKeyBySession] = useState<
    Record<string, string>
  >({});
  const [showAttendeeDrawer, setShowAttendeeDrawer] = useState(false);
  const [showRuleDrawer, setShowRuleDrawer] = useState(false);
  const [showPositionDrawer, setShowPositionDrawer] = useState(false);
  const [showSessionMetaDrawer, setShowSessionMetaDrawer] = useState(false);
  const [showNewSessionModal, setShowNewSessionModal] = useState(false);
  const [leaderboardScope, setLeaderboardScope] = useState<'all' | 'session'>(
    'session',
  );

  // Free-form rounds count draft per sessionId (allows clearing & typing multi-digit numbers cleanly)
  const [roundsDraftMap, setRoundsDraftMap] = useState<Record<string, string>>(
    {},
  );

  // Position preferences editor state
  const [posTargetMemberId, setPosTargetMemberId] = useState<string>('');
  const [posDraft, setPosDraft] = useState<PositionPreferences>({});

  // Session metadata editor draft
  const [metaDraft, setMetaDraft] = useState({
    title: '',
    venue: '',
    dayLabel: 'D1' as 'D1' | 'D2' | 'D3',
    date: '',
    startTime: '',
    endTime: '',
    slotMinutes: 180,
    netLabel: '',
    courtSizeLabel: '',
  });

  // Rule creator state
  const [ruleType, setRuleType] = useState<'bind' | 'separate'>('bind');
  const [ruleP1, setRuleP1] = useState<string>('m01');
  const [ruleP2, setRuleP2] = useState<string>('m02');

  // Inline score draft map: key = `${sessionId}_${roundKey}_${gameNum}`
  const [scoreDrafts, setScoreDrafts] = useState<
    Record<string, { a: string; b: string }>
  >({});

  // New session modal form
  const [newSess, setNewSess] = useState({
    dayLabel: 'D2' as 'D1' | 'D2' | 'D3',
    date: '2027-01-23',
    startTime: '13:00',
    endTime: '15:00',
    slotMinutes: 120,
    title: '加開友誼練習場',
    venue: '台中排球館',
    netLabel: '混排',
    roundsCount: 2,
    teamCount: 3 as 2 | 3 | 4,
    courtSizeLabel: '三隊輪打',
    rotationMode: 'round_robin' as RotationMode,
    targetScore: 25 as TargetScoreOption,
    usePositionDraft: false,
  });

  // Escape key closes new session modal
  useEffect(() => {
    if (!showNewSessionModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowNewSessionModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showNewSessionModal]);

  const session =
    state.volleyballSessions.find((s) => s.id === focusedSessionId) ??
    state.volleyballSessions[0];

  const memberMap = useMemo(
    () => new Map(state.members.map((m) => [m.id, m])),
    [state.members],
  );

  const timeEst = useMemo(
    () => (session ? estimateSessionSchedule(session) : null),
    [session],
  );

  const leaderboardRows = useMemo(() => {
    const filteredSessions =
      leaderboardScope === 'session' && session
        ? [session]
        : state.volleyballSessions;
    const filteredMatches =
      leaderboardScope === 'session' && session
        ? state.volleyballMatches.filter((m) => m.sessionId === session.id)
        : state.volleyballMatches;
    return deriveLeaderboardStats(
      state.members,
      filteredSessions,
      filteredMatches,
    );
  }, [
    leaderboardScope,
    session,
    state.members,
    state.volleyballMatches,
    state.volleyballSessions,
  ]);

  if (!session || !timeEst) return null;

  const roundKeys = getRoundKeys(session.roundsCount);
  const activeRound = roundKeys.includes(selectedRound)
    ? selectedRound
    : (roundKeys[0] ?? 'R1');
  const teamKeys = getTeamKeys(session.teamCount);
  const maxFitRounds = computeMaxFitRounds(session);
  const roundsDraftValue =
    roundsDraftMap[session.id] ?? String(session.roundsCount);

  const clearRoundsDraft = (sessId: string) => {
    setRoundsDraftMap((prev) => {
      if (!(sessId in prev)) return prev;
      const next = { ...prev };
      delete next[sessId];
      return next;
    });
  };

  const handleRoundsCountChange = (nextVal: number) => {
    const clamped = Math.max(
      1,
      Math.min(MAX_ROUNDS_COUNT, Math.round(nextVal) || 1),
    );
    clearRoundsDraft(session.id);
    updateVolleyballSession(session.id, { roundsCount: clamped });
  };

  const commitRoundsDraft = () => {
    const raw = (roundsDraftMap[session.id] ?? '').trim();
    if (!raw) {
      clearRoundsDraft(session.id);
      return;
    }
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      clearRoundsDraft(session.id);
      showToast(`請輸入 1 至 ${MAX_ROUNDS_COUNT} 之間的整數輪數`);
      return;
    }
    handleRoundsCountChange(parsed);
  };

  const openPositionEditorFor = (memberId: string) => {
    const target =
      memberMap.get(memberId) ??
      memberMap.get(whoAmIId) ??
      memberMap.get(session.attendeeIds[0] ?? '') ??
      state.members[0];
    if (!target) return;
    setPosTargetMemberId(target.id);
    setPosDraft({ ...(target.positionPrefs ?? {}) });
    setShowPositionDrawer(true);
  };

  const openSessionMetaEditor = () => {
    setMetaDraft({
      title: session.title,
      venue: session.venue,
      dayLabel: session.dayLabel,
      date: session.date,
      startTime: session.startTime,
      endTime: session.endTime,
      slotMinutes: session.slotMinutes,
      netLabel: session.netLabel,
      courtSizeLabel: session.courtSizeLabel,
    });
    setShowSessionMetaDrawer((v) => !v);
  };

  const setPositionRankInDraft = (
    pos: VolleyballPosition,
    rank: PositionRank | null,
  ) => {
    setPosDraft((prev) => {
      const next = { ...prev };
      if (rank === null) {
        delete next[pos];
      } else {
        next[pos] = rank;
      }
      return next;
    });
  };

  const posValidation = validatePositionPreferences(posDraft);

  const copyDraftAnnouncement = async () => {
    const lines = [
      `🏐 【${session.title}｜分隊名單】`,
      `📍 場館：${session.venue}（${session.startTime}–${session.endTime}）`,
      `⚙️ 賽制：分 ${session.roundsCount} 輪 · ${session.teamCount} 隊${
        session.rotationMode === 'round_robin' ? '輪打' : '不輪打'
      } · ${session.targetScore} 分制${session.allowDeuce ? '(可Deuce)' : ''}${
        session.usePositionDraft ? ' · 男網專位(1舉2炮2中1對)' : ''
      }`,
      `⏱️ 預估總比賽時間：${timeEst.estimatedPlayMinutes} 分鐘（共 ${timeEst.totalGames} 場）`,
      '',
    ];

    roundKeys.forEach((rk) => {
      lines.push(`【${getRoundLabel(rk)} (${rk})】`);
      teamKeys.forEach((tk) => {
        const teamPos = session.positionAssignments?.[rk]?.[tk] ?? {};
        const names = (session.drafts[rk]?.[tk] ?? [])
          .map((id) => {
            const name = memberMap.get(id)?.name ?? '';
            if (!name) return '';
            const pos = session.usePositionDraft ? teamPos[id] : undefined;
            return pos ? `${name}(${POSITION_LABEL_MAP[pos]})` : name;
          })
          .filter(Boolean)
          .join('、');
        lines.push(`• Team ${tk}：${names || '尚未排入'}`);
      });
      lines.push('');
    });

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast('已複製本場次各輪分隊名單');
    } catch {
      showToast('請手動複製名單');
    }
  };

  const handleCreateRule = () => {
    if (!ruleP1 || !ruleP2 || ruleP1 === ruleP2) {
      showToast('請選擇兩位不同的成員');
      return;
    }
    addDraftRule({
      type: ruleType,
      players: [ruleP1, ruleP2],
      active: true,
    });
  };

  const handleCreateSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSess.title.trim()) return;
    addVolleyballSession({
      ...newSess,
      title: newSess.title.trim(),
      allowDeuce: true,
      roundBreakMinutes: 0,
      attendeeIds: state.members.map((m) => m.id),
    });
    setShowNewSessionModal(false);
  };

  const isEventLinked = session.id === state.eventPlan.linkedSessionId;
  const effectiveDelayMin = isEventLinked ? state.eventPlan.delayMin : 0;
  const liveScheduleEst = isEventLinked
    ? estimateSessionSchedule(session, effectiveDelayMin)
    : timeEst;
  const liveSlots = liveScheduleEst.scheduledGames;
  const activeLiveKey = isEventLinked
    ? state.eventPlan.currentMatchKey
    : (liveSlotKeyBySession[session.id] ?? liveSlots[0]?.key ?? '');
  const liveSlotIdx = Math.max(
    0,
    liveSlots.findIndex((sl) => sl.key === activeLiveKey),
  );
  const currentLiveSlot = liveSlots[liveSlotIdx] ?? liveSlots[0];
  const nextLiveSlot = liveSlots[liveSlotIdx + 1] ?? null;
  const currentLiveRecord = currentLiveSlot
    ? state.volleyballMatches.find(
        (m) =>
          m.sessionId === session.id &&
          m.roundKey === currentLiveSlot.roundKey &&
          m.gameNum === currentLiveSlot.gameNum,
      )
    : undefined;
  const canControlLive = canRecordMatches || isAdmin;

  const setLiveSlotKey = (nextKey: string) => {
    if (isEventLinked) {
      updateEventPlan({ currentMatchKey: nextKey });
    } else {
      setLiveSlotKeyBySession((prev) => ({ ...prev, [session.id]: nextKey }));
    }
  };

  const myLiveStatus = (() => {
    if (!whoAmIId || !currentLiveSlot) return null;
    const roundTeams = session.drafts[currentLiveSlot.roundKey] ?? {};
    const myTeam = Object.keys(roundTeams).find((tk) =>
      (roundTeams[tk] ?? []).includes(whoAmIId),
    );
    if (!myTeam) return null;
    const onCourt =
      myTeam === currentLiveSlot.teamA || myTeam === currentLiveSlot.teamB;
    return { myTeam, onCourt };
  })();

  const sessionMatchCount = state.volleyballMatches.filter(
    (m) => m.sessionId === session.id,
  ).length;

  return (
    <div className="page-stack">
      {/* Header + Court Mode Launch */}
      <div className="section-header">
        <div>
          <h2 className="section-title">排球分隊 & 賽程</h2>
        </div>

        <div className="flex-row">
          <button
            id="launch-court-mode-btn"
            type="button"
            className="btn-apple btn-primary"
            onClick={() => openCourtMode(session.id)}
          >
            <MonitorPlay size={16} /> 現場計分板
          </button>
          {isAdmin && (
            <button
              type="button"
              className="btn-apple btn-tinted"
              onClick={() => setShowNewSessionModal(true)}
            >
              <Plus size={15} /> 新增場次
            </button>
          )}
        </div>
      </div>

      {/* Session Switcher Pills */}
      <div className="apple-card apple-card-compact flex-between">
        <div className="flex-row" style={{ gap: 6 }}>
          {state.volleyballSessions.map((s) => {
            const active = s.id === session.id;
            return (
              <button
                key={s.id}
                type="button"
                className={`btn-apple btn-sm ${
                  active ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => setFocusedSessionId(s.id)}
              >
                <span>
                  {s.dayLabel}｜{s.title}
                </span>
                <span
                  className="tabular"
                  style={{ opacity: 0.82, fontSize: 11 }}
                >
                  ({s.startTime}–{s.endTime})
                </span>
              </button>
            );
          })}
        </div>

        <div className="apple-segmented">
          {(
            [
              { id: 'live', label: '🔥 進行中' },
              { id: 'draft', label: '👥 分隊' },
              {
                id: 'matches',
                label: `📝 賽程 (${sessionMatchCount}/${timeEst.totalGames})`,
              },
              { id: 'leaderboard', label: '🏆 勝場榜' },
            ] as Array<{ id: VbSubView; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`apple-segment-btn ${subView === tab.id ? 'active' : ''}`}
              onClick={() => setSubView(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* SUBVIEW 0: Live Matchup (Moved from EventHub) */}
      {subView === 'live' && currentLiveSlot && (
        <div className="page-stack" style={{ gap: 14 }}>
          <section className="ev-now-hero" aria-label="現在場上對戰看板">
            <div className="flex-between">
              <div className="flex-row" style={{ gap: 8 }}>
                <span
                  className="apple-badge"
                  style={{
                    background: 'rgba(48, 209, 88, 0.22)',
                    color: '#48E26E',
                  }}
                >
                  <Flame size={12} /> LIVE · {currentLiveSlot.roundLabel} 第{' '}
                  {currentLiveSlot.gameNum} 場
                </span>
                <span
                  className="tabular"
                  style={{ fontSize: 13.5, color: '#D1D1D6', fontWeight: 700 }}
                >
                  {currentLiveSlot.startClock} – {currentLiveSlot.endClock}
                </span>
                {effectiveDelayMin !== 0 && (
                  <span
                    className="apple-badge tabular"
                    style={{
                      background: 'rgba(255,69,58,0.24)',
                      color: '#FF6961',
                    }}
                  >
                    {effectiveDelayMin > 0
                      ? `+${effectiveDelayMin}m`
                      : `${effectiveDelayMin}m`}
                  </span>
                )}
              </div>

              {canControlLive && (
                <div className="flex-row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn-apple btn-sm"
                    style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}
                    disabled={liveSlotIdx <= 0}
                    onClick={() => setLiveSlotKey(liveSlots[liveSlotIdx - 1].key)}
                  >
                    <ChevronLeft size={14} /> 上一場
                  </button>
                  <button
                    type="button"
                    className="btn-apple btn-sm"
                    style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}
                    disabled={liveSlotIdx >= liveSlots.length - 1}
                    onClick={() => setLiveSlotKey(liveSlots[liveSlotIdx + 1].key)}
                  >
                    下一場 <ChevronRight size={14} />
                  </button>
                  {isEventLinked && (
                    <>
                      <button
                        type="button"
                        className="btn-apple btn-sm"
                        style={{
                          background: 'rgba(255,159,10,0.2)',
                          color: '#FFB340',
                        }}
                        onClick={() => adjustEventDelay(5)}
                      >
                        +5m
                      </button>
                      {effectiveDelayMin !== 0 && (
                        <button
                          type="button"
                          className="btn-apple btn-sm"
                          style={{
                            background: 'rgba(255,255,255,0.1)',
                            color: '#A1A1A6',
                          }}
                          onClick={() => updateEventPlan({ delayMin: 0 })}
                        >
                          歸零
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="ev-scoreboard-row">
              <div>
                <div style={{ fontSize: 19, fontWeight: 800, color: '#5AC8FA' }}>
                  Team {currentLiveSlot.teamA}
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    color: 'rgba(245,245,247,0.78)',
                    marginTop: 4,
                  }}
                >
                  {(
                    session.drafts[currentLiveSlot.roundKey]?.[
                      currentLiveSlot.teamA
                    ] ?? []
                  )
                    .map((id) => memberMap.get(id)?.name.split(' ')[0])
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>

              <div style={{ textAlign: 'center', padding: '0 10px' }}>
                {currentLiveRecord ? (
                  <div
                    className="tabular"
                    style={{ fontSize: 30, fontWeight: 800 }}
                  >
                    {currentLiveRecord.scoreA} : {currentLiveRecord.scoreB}
                  </div>
                ) : (
                  <div
                    style={{
                      fontSize: 20,
                      fontWeight: 800,
                      color: '#FF9F0A',
                    }}
                  >
                    VS
                  </div>
                )}
                <div style={{ fontSize: 11.5, color: '#A1A1A6', marginTop: 2 }}>
                  {session.targetScore}分制
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 19, fontWeight: 800, color: '#FFB340' }}>
                  Team {currentLiveSlot.teamB}
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    color: 'rgba(245,245,247,0.78)',
                    marginTop: 4,
                  }}
                >
                  {(
                    session.drafts[currentLiveSlot.roundKey]?.[
                      currentLiveSlot.teamB
                    ] ?? []
                  )
                    .map((id) => memberMap.get(id)?.name.split(' ')[0])
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            </div>

            <div className="flex-between" style={{ fontSize: 13 }}>
              <div>
                休息／翻分：
                <strong style={{ color: '#48E26E', marginLeft: 4 }}>
                  {currentLiveSlot.restingTeams.length
                    ? currentLiveSlot.restingTeams
                        .map((tk) => `Team ${tk}`)
                        .join('、')
                    : '無'}
                </strong>
              </div>
              {nextLiveSlot && (
                <div style={{ color: '#A1A1A6' }} className="tabular">
                  下一場 ({nextLiveSlot.startClock})：{nextLiveSlot.roundLabel}{' '}
                  {nextLiveSlot.teamA} vs {nextLiveSlot.teamB}
                </div>
              )}
            </div>

            {myLiveStatus && (
              <div
                style={{
                  marginTop: 12,
                  padding: '9px 13px',
                  borderRadius: 12,
                  background: myLiveStatus.onCourt
                    ? 'rgba(48, 209, 88, 0.2)'
                    : 'rgba(10, 132, 255, 0.2)',
                  fontSize: 13.5,
                  fontWeight: 700,
                }}
              >
                {myLiveStatus.onCourt
                  ? `🟢 你這場上場（${currentLiveSlot.roundKey} · ${myLiveStatus.myTeam} 隊）`
                  : `🍹 你這場休息／翻分（${currentLiveSlot.roundKey} · ${myLiveStatus.myTeam} 隊）`}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUBVIEW 1: Multi-Round Team Division & Time Estimator */}
      {subView === 'draft' && (
        <>
          <section className="apple-card" aria-label="場次賽制與時間預估">
            <div className="apple-card-title">
              <span className="flex-row">
                <Clock size={16} style={{ color: 'var(--apple-blue)' }} />
                <span>
                  {session.title}（{session.venue}）
                </span>
              </span>
              <div className="flex-row" style={{ gap: 6 }}>
                {!isAdmin && (
                  <span className="apple-badge badge-neutral">
                    <Lock size={11} /> 唯讀（可填寫個人專位志願，賽制與重分僅限管理員）
                  </span>
                )}
                <button
                  type="button"
                  className={`btn-apple btn-sm ${
                    showPositionDrawer ? 'btn-primary' : 'btn-tinted'
                  }`}
                  onClick={() => {
                    if (showPositionDrawer) {
                      setShowPositionDrawer(false);
                    } else {
                      openPositionEditorFor(
                        whoAmIId || session.attendeeIds[0] || '',
                      );
                    }
                  }}
                >
                  <Target size={13} /> 專位志願序
                </button>
                <button
                  type="button"
                  className={`btn-apple btn-sm ${
                    showAttendeeDrawer ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() => setShowAttendeeDrawer((v) => !v)}
                >
                  <Users size={13} /> 出席人員 ({session.attendeeIds.length} 人)
                </button>
                <button
                  type="button"
                  className={`btn-apple btn-sm ${
                    showRuleDrawer ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() => setShowRuleDrawer((v) => !v)}
                >
                  <Sliders size={13} /> 綁定／互斥規則 (
                  {state.draftRules.filter((r) => r.active).length})
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    className={`btn-apple btn-sm ${
                      showSessionMetaDrawer ? 'btn-primary' : 'btn-secondary'
                    }`}
                    onClick={openSessionMetaEditor}
                  >
                    <Edit3 size={13} /> 場次資訊
                  </button>
                )}
                {isAdmin && state.volleyballSessions.length > 1 && (
                  <button
                    type="button"
                    className="btn-apple btn-danger-tinted btn-sm"
                    onClick={() => {
                      if (window.confirm(`確定要刪除「${session.title}」嗎？`)) {
                        deleteVolleyballSession(session.id);
                      }
                    }}
                    title="刪除此場次"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Format Controls Grid */}
            <div className="grid-3" style={{ marginBottom: 14 }}>
              <div className="apple-field">
                <label className="apple-label" htmlFor="vb-rounds-input">
                  分幾輪比賽（可自由填入 1–{MAX_ROUNDS_COUNT} 輪）
                </label>
                {isAdmin ? (
                  <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn-apple btn-secondary btn-sm tabular"
                      disabled={session.roundsCount <= 1}
                      onClick={() =>
                        handleRoundsCountChange(session.roundsCount - 1)
                      }
                      aria-label="減少一輪"
                    >
                      −
                    </button>
                    <input
                      id="vb-rounds-input"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      className="apple-input tabular"
                      style={{
                        width: 68,
                        textAlign: 'center',
                        fontWeight: 700,
                        padding: '5px 8px',
                      }}
                      value={roundsDraftValue}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/[^0-9]/g, '');
                        setRoundsDraftMap((prev) => ({
                          ...prev,
                          [session.id]: digits,
                        }));
                      }}
                      onBlur={commitRoundsDraft}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitRoundsDraft();
                        }
                      }}
                    />
                    <span className="muted" style={{ fontSize: 13 }}>
                      輪
                    </span>
                    <button
                      type="button"
                      className="btn-apple btn-secondary btn-sm tabular"
                      disabled={session.roundsCount >= MAX_ROUNDS_COUNT}
                      onClick={() =>
                        handleRoundsCountChange(session.roundsCount + 1)
                      }
                      aria-label="增加一輪"
                    >
                      +
                    </button>
                    {session.id in roundsDraftMap &&
                      roundsDraftMap[session.id] !==
                        String(session.roundsCount) && (
                        <button
                          type="button"
                          className="btn-apple btn-primary btn-sm"
                          onClick={commitRoundsDraft}
                        >
                          套用
                        </button>
                      )}
                    {maxFitRounds !== session.roundsCount && (
                      <button
                        type="button"
                        className="btn-apple btn-tinted btn-sm tabular"
                        onClick={() => handleRoundsCountChange(maxFitRounds)}
                        title="依包場總時間自動計算最多可排輪數"
                      >
                        <Sparkles size={12} /> 排滿 ({maxFitRounds}輪)
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex-row" style={{ gap: 6 }}>
                    <span className="apple-badge badge-blue tabular">
                      共 {session.roundsCount} 輪（{timeEst.totalGames} 場）
                    </span>
                  </div>
                )}
              </div>

              <div className="apple-field">
                <label className="apple-label">
                  分隊數量（21 人分 3 隊 ＝ 7v7 場邊 1 隊輪替）
                </label>
                <div className="apple-segmented">
                  {(
                    [
                      { count: 2, label: '2 隊對決' },
                      { count: 3, label: '3 隊（含21人制7v7）' },
                      { count: 4, label: '4 隊制' },
                    ] as Array<{ count: 2 | 3 | 4; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.count}
                      type="button"
                      disabled={!isAdmin}
                      className={`apple-segment-btn ${
                        session.teamCount === opt.count ? 'active' : ''
                      }`}
                      onClick={() =>
                        updateVolleyballSession(session.id, {
                          teamCount: opt.count,
                          rotationMode:
                            opt.count === 2
                              ? 'single_match'
                              : session.rotationMode,
                        })
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="apple-field">
                <label className="apple-label">
                  輪打模式（是否彼此都交手過才換下一輪）
                </label>
                <div className="apple-segmented">
                  <button
                    type="button"
                    disabled={!isAdmin}
                    className={`apple-segment-btn ${
                      session.rotationMode === 'round_robin' ? 'active' : ''
                    }`}
                    onClick={() =>
                      updateVolleyballSession(session.id, {
                        rotationMode: 'round_robin',
                      })
                    }
                  >
                    輪打（三隊打滿 3 場換輪）
                  </button>
                  <button
                    type="button"
                    disabled={!isAdmin}
                    className={`apple-segment-btn ${
                      session.rotationMode === 'single_match' ? 'active' : ''
                    }`}
                    onClick={() =>
                      updateVolleyballSession(session.id, {
                        rotationMode: 'single_match',
                      })
                    }
                  >
                    不輪打（單場結束換輪）
                  </button>
                </div>
              </div>
            </div>

            <div className="grid-3" style={{ marginBottom: 14 }}>
              <div className="apple-field">
                <label className="apple-label">
                  勝利分數與單場時間預估（皆支援 Deuce）
                </label>
                <div className="apple-segmented">
                  <button
                    type="button"
                    disabled={!isAdmin}
                    className={`apple-segment-btn tabular ${
                      session.targetScore === 25 ? 'active' : ''
                    }`}
                    onClick={() =>
                      updateVolleyballSession(session.id, { targetScore: 25 })
                    }
                  >
                    25 分制（20分/場）
                  </button>
                  <button
                    type="button"
                    disabled={!isAdmin}
                    className={`apple-segment-btn tabular ${
                      session.targetScore === 20 ? 'active' : ''
                    }`}
                    onClick={() =>
                      updateVolleyballSession(session.id, { targetScore: 20 })
                    }
                  >
                    20 分制（15分/場）
                  </button>
                </div>
              </div>

              <div className="apple-field">
                <label className="apple-label">換輪休息與檢討緩衝</label>
                <div className="apple-segmented">
                  {[0, 5, 10, 15].map((bm) => (
                    <button
                      key={bm}
                      type="button"
                      disabled={!isAdmin}
                      className={`apple-segment-btn tabular ${
                        session.roundBreakMinutes === bm ? 'active' : ''
                      }`}
                      onClick={() =>
                        updateVolleyballSession(session.id, {
                          roundBreakMinutes: bm,
                        })
                      }
                    >
                      {bm === 0 ? '無緩衝' : `${bm} 分`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="apple-field">
                <label className="apple-label">
                  男網專位分隊模式（1舉球・2大砲・2欄中・1舉對）
                </label>
                <div className="apple-segmented">
                  <button
                    type="button"
                    disabled={!isAdmin}
                    className={`apple-segment-btn ${
                      session.usePositionDraft ? 'active' : ''
                    }`}
                    onClick={() =>
                      updateVolleyballSession(session.id, {
                        usePositionDraft: true,
                      })
                    }
                  >
                    啟用專位分隊
                  </button>
                  <button
                    type="button"
                    disabled={!isAdmin}
                    className={`apple-segment-btn ${
                      !session.usePositionDraft ? 'active' : ''
                    }`}
                    onClick={() =>
                      updateVolleyballSession(session.id, {
                        usePositionDraft: false,
                      })
                    }
                  >
                    一般平衡分隊
                  </button>
                </div>
              </div>
            </div>

            {/* Live Time Estimator Result Callout */}
            <div
              className={`apple-callout ${
                timeEst.isOvertime ? 'callout-orange' : 'callout-green'
              }`}
              style={{
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {timeEst.isOvertime ? (
                  <AlertTriangle
                    size={19}
                    style={{ color: 'var(--apple-orange-text)', flexShrink: 0 }}
                  />
                ) : (
                  <CheckCircle2
                    size={19}
                    style={{ color: 'var(--apple-green-text)', flexShrink: 0 }}
                  />
                )}
                <div className="tabular">
                  <strong>
                    時間預估：{session.roundsCount} 輪 × 每輪{' '}
                    {timeEst.gamesPerRound} 場 ＝ 共 {timeEst.totalGames} 場（單場{' '}
                    {timeEst.minutesPerGame} 分鐘）
                  </strong>
                  <div style={{ fontSize: 13, marginTop: 2 }}>
                    預估總比賽時間{' '}
                    <strong>{timeEst.estimatedPlayMinutes} 分鐘</strong>（預計{' '}
                    <strong>{timeEst.estimatedEndClock}</strong> 打完）｜場館包場時段{' '}
                    <strong>{timeEst.slotMinutes} 分鐘</strong>（
                    {session.startTime}–{session.endTime}）
                  </div>
                </div>
              </div>

              <span
                className={`apple-badge tabular ${
                  timeEst.isOvertime ? 'badge-red' : 'badge-green'
                }`}
              >
                {timeEst.isOvertime
                  ? `⚠️ 超時 ${Math.abs(timeEst.remainingBufferMinutes)} 分鐘（建議改 20 分制或減輪）`
                  : `充裕！尚餘 ${timeEst.remainingBufferMinutes} 分鐘熱身／場復緩衝`}
              </span>
            </div>

            {/* Collapsible Position Preference Ranking Drawer (All Users can set their own!) */}
            {showPositionDrawer && (
              <div
                style={{
                  marginTop: 14,
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--bg-subtle)',
                  border: '1px solid rgba(0, 122, 255, 0.22)',
                }}
              >
                <div className="flex-between" style={{ marginBottom: 10 }}>
                  <div>
                    <strong style={{ fontSize: 14 }}>
                      🏐 排球專位志願序設定（舉球・大砲・欄中・舉對）
                    </strong>
                    <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                      至少選 2 個位置，最多 4 個；同一志願可複選多個位置（例如：舉對志願1、大砲與舉球皆志願2、欄中志願4）。男網專場分隊會讓每人盡量輪打不同位置並優先排到志願 1（次之志願 2）。
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-apple btn-secondary btn-sm"
                    onClick={() => setShowPositionDrawer(false)}
                  >
                    <X size={13} /> 收合
                  </button>
                </div>

                <div
                  className="flex-row"
                  style={{ gap: 8, marginBottom: 12, flexWrap: 'wrap' }}
                >
                  <label className="apple-label" style={{ margin: 0 }}>
                    選擇要填寫的團員：
                  </label>
                  <select
                    aria-label="選擇填寫專位志願序的團員"
                    className="apple-select"
                    style={{ width: 'auto', minWidth: 160 }}
                    value={posTargetMemberId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setPosTargetMemberId(nextId);
                      setPosDraft({
                        ...(memberMap.get(nextId)?.positionPrefs ?? {}),
                      });
                    }}
                  >
                    {state.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}（{m.gender === 'F' ? '女' : '男'}）
                        {m.id === whoAmIId ? ' · 我' : ''}
                      </option>
                    ))}
                  </select>
                  <span
                    className={`apple-badge ${
                      posValidation.valid ? 'badge-green' : 'badge-orange'
                    }`}
                  >
                    {posValidation.valid
                      ? `✓ 已選 ${posValidation.count} 個專位（可儲存）`
                      : `⚠️ ${posValidation.error}`}
                  </span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: 8,
                    marginBottom: 12,
                  }}
                >
                  {VOLLEYBALL_POSITIONS.map((posInfo) => {
                    const pos = posInfo.key;
                    const currentRank = posDraft[pos] ?? null;
                    return (
                      <div
                        key={pos}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: 'var(--bg-elevated)',
                          border: '0.5px solid var(--separator)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div className="flex-between">
                          <strong style={{ fontSize: 13.5 }}>
                            {posInfo.label} ({pos})
                          </strong>
                          <span
                            className={`apple-badge ${
                              currentRank === 1
                                ? 'badge-green'
                                : currentRank === 2
                                  ? 'badge-blue'
                                  : currentRank
                                    ? 'badge-orange'
                                    : 'badge-neutral'
                            }`}
                            style={{ fontSize: 11 }}
                          >
                            {currentRank ? `志願 ${currentRank}` : '不選'}
                          </span>
                        </div>
                        <div className="flex-row" style={{ gap: 4 }}>
                          {(
                            [null, 1, 2, 3, 4] as Array<PositionRank | null>
                          ).map((rk) => (
                            <button
                              key={rk === null ? 'none' : rk}
                              type="button"
                              className={`btn-apple btn-sm ${
                                currentRank === rk
                                  ? 'btn-primary'
                                  : 'btn-secondary'
                              }`}
                              style={{ padding: '4px 8px', fontSize: 11.5 }}
                              onClick={() => setPositionRankInDraft(pos, rk)}
                            >
                              {rk === null ? '不打' : `志願${rk}`}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex-row" style={{ gap: 8, marginBottom: 12 }}>
                  <button
                    type="button"
                    className="btn-apple btn-primary btn-sm"
                    disabled={!posValidation.valid || !posTargetMemberId}
                    onClick={() => {
                      if (!posTargetMemberId) return;
                      updateMemberPositionPrefs(posTargetMemberId, posDraft);
                    }}
                  >
                    <Check size={13} /> 儲存「
                    {memberMap.get(posTargetMemberId)?.name ?? ''}」志願序
                  </button>
                  <span className="muted" style={{ fontSize: 12 }}>
                    預覽：{formatPositionPrefsSummary(posDraft)}
                  </span>
                </div>

                <div
                  style={{
                    borderTop: '0.5px solid var(--separator)',
                    paddingTop: 10,
                  }}
                >
                  <div
                    className="muted"
                    style={{ fontSize: 12, marginBottom: 6, fontWeight: 600 }}
                  >
                    本場次球員專位志願一覽（點擊名字可直接編輯）：
                  </div>
                  <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {session.attendeeIds.map((pid) => {
                      const m = memberMap.get(pid);
                      if (!m) return null;
                      const active = pid === posTargetMemberId;
                      return (
                        <button
                          key={pid}
                          type="button"
                          className={`btn-apple btn-sm ${
                            active ? 'btn-primary' : 'btn-secondary'
                          }`}
                          style={{ fontSize: 11.5 }}
                          onClick={() => openPositionEditorFor(pid)}
                        >
                          <strong>{m.name}</strong>：
                          {formatPositionPrefsSummary(m.positionPrefs)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Collapsible Session Metadata Editor (Admin Only) */}
            {showSessionMetaDrawer && isAdmin && (
              <div
                style={{
                  marginTop: 14,
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--bg-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div className="flex-between">
                  <strong style={{ fontSize: 13.5 }}>
                    編輯場次基本資訊（時間、地點、名稱）
                  </strong>
                  <button
                    type="button"
                    className="btn-apple btn-secondary btn-sm"
                    onClick={() => setShowSessionMetaDrawer(false)}
                  >
                    <X size={13} /> 收合
                  </button>
                </div>
                <div className="grid-3">
                  <div className="apple-field">
                    <label className="apple-label">場次名稱</label>
                    <input
                      className="apple-input"
                      value={metaDraft.title}
                      onChange={(e) =>
                        setMetaDraft({ ...metaDraft, title: e.target.value })
                      }
                    />
                  </div>
                  <div className="apple-field">
                    <label className="apple-label">場館地點</label>
                    <input
                      className="apple-input"
                      value={metaDraft.venue}
                      onChange={(e) =>
                        setMetaDraft({ ...metaDraft, venue: e.target.value })
                      }
                    />
                  </div>
                  <div className="apple-field">
                    <label className="apple-label">網高／場次備註</label>
                    <input
                      className="apple-input"
                      value={metaDraft.netLabel}
                      onChange={(e) =>
                        setMetaDraft({ ...metaDraft, netLabel: e.target.value })
                      }
                    />
                  </div>
                </div>
                <div className="grid-3">
                  <div className="apple-field">
                    <label className="apple-label">開始時間 (HH:MM)</label>
                    <input
                      className="apple-input tabular"
                      value={metaDraft.startTime}
                      onChange={(e) =>
                        setMetaDraft({
                          ...metaDraft,
                          startTime: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="apple-field">
                    <label className="apple-label">結束時間 (HH:MM)</label>
                    <input
                      className="apple-input tabular"
                      value={metaDraft.endTime}
                      onChange={(e) =>
                        setMetaDraft({ ...metaDraft, endTime: e.target.value })
                      }
                    />
                  </div>
                  <div className="apple-field">
                    <label className="apple-label">包場總分鐘數</label>
                    <input
                      type="number"
                      min={30}
                      max={720}
                      className="apple-input tabular"
                      value={metaDraft.slotMinutes}
                      onChange={(e) =>
                        setMetaDraft({
                          ...metaDraft,
                          slotMinutes: Number(e.target.value) || 120,
                        })
                      }
                    />
                  </div>
                </div>
                <div className="flex-row">
                  <button
                    type="button"
                    className="btn-apple btn-primary btn-sm"
                    onClick={() => {
                      updateVolleyballSession(session.id, {
                        title: metaDraft.title.trim() || session.title,
                        venue: metaDraft.venue.trim() || session.venue,
                        netLabel: metaDraft.netLabel.trim() || session.netLabel,
                        startTime:
                          metaDraft.startTime.trim() || session.startTime,
                        endTime: metaDraft.endTime.trim() || session.endTime,
                        slotMinutes: Math.max(30, metaDraft.slotMinutes || 120),
                      });
                      setShowSessionMetaDrawer(false);
                    }}
                  >
                    <Check size={13} /> 儲存場次資訊
                  </button>
                  <button
                    type="button"
                    className="btn-apple btn-secondary btn-sm"
                    onClick={() => setShowSessionMetaDrawer(false)}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}

            {/* Collapsible Attendee Picker */}
            {showAttendeeDrawer && (
              <div
                style={{
                  marginTop: 14,
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--bg-subtle)',
                }}
              >
                <div className="flex-between" style={{ marginBottom: 8 }}>
                  <div>
                    <strong style={{ fontSize: 13.5 }}>
                      本場次參與球員（目前 {session.attendeeIds.length} 人
                      {isAdmin
                        ? '，更改後請點「全輪次智慧平衡重分」'
                        : '，僅管理員可調整名單'}
                      ）
                    </strong>
                    <div className="muted" style={{ fontSize: 12 }}>
                      21 人全選即為標準 7+7+7 三隊輪打；男網專場 12 人為 6v6 兩隊
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-apple btn-secondary btn-sm"
                    onClick={() => setShowAttendeeDrawer(false)}
                  >
                    <X size={13} /> 收合
                  </button>
                </div>
                <div className="flex-row" style={{ gap: 6 }}>
                  {state.members.map((m) => {
                    const checked = session.attendeeIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={!isAdmin}
                        className={`btn-apple btn-sm ${
                          checked ? 'btn-primary' : 'btn-secondary'
                        }`}
                        style={{ opacity: !isAdmin && !checked ? 0.5 : 1 }}
                        onClick={() => toggleSessionAttendee(session.id, m.id)}
                      >
                        {checked && <Check size={12} />}
                        {m.name} ({m.gender === 'F' ? '女' : '男'})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Collapsible Bind/Separate Draft Rules */}
            {showRuleDrawer && (
              <div
                style={{
                  marginTop: 14,
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--bg-subtle)',
                }}
              >
                <div className="flex-between" style={{ marginBottom: 10 }}>
                  <div>
                    <strong style={{ fontSize: 13.5 }}>
                      分隊綁定／互斥規則（演算法重分時自動遵守）
                    </strong>
                    {!isAdmin && (
                      <span
                        className="muted"
                        style={{ fontSize: 12, marginLeft: 8 }}
                      >
                        僅管理員可新增、停用或刪除規則
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-apple btn-secondary btn-sm"
                    onClick={() => setShowRuleDrawer(false)}
                  >
                    <X size={13} /> 收合
                  </button>
                </div>

                {isAdmin && (
                  <div className="flex-row" style={{ marginBottom: 10 }}>
                    <select
                      className="apple-select"
                      style={{ width: 'auto' }}
                      value={ruleType}
                      onChange={(e) =>
                        setRuleType(e.target.value as 'bind' | 'separate')
                      }
                    >
                      <option value="bind">🔗 綁定同隊</option>
                      <option value="separate">⚡ 互斥分開</option>
                    </select>
                    <select
                      className="apple-select"
                      style={{ width: 'auto' }}
                      value={ruleP1}
                      onChange={(e) => setRuleP1(e.target.value)}
                    >
                      {state.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <span className="muted">與</span>
                    <select
                      className="apple-select"
                      style={{ width: 'auto' }}
                      value={ruleP2}
                      onChange={(e) => setRuleP2(e.target.value)}
                    >
                      {state.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn-apple btn-primary btn-sm"
                      onClick={handleCreateRule}
                    >
                      <Plus size={13} /> 新增規則
                    </button>
                  </div>
                )}

                {state.draftRules.length === 0 ? (
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    目前未設定特殊綁定或分開規則，系統將純依人數、男女比例、專位志願、勝率實力與最少重複隊友進行最佳化。
                  </div>
                ) : (
                  <div className="page-stack" style={{ gap: 6 }}>
                    {state.draftRules.map((r) => {
                      const names = r.players
                        .map((id) => memberMap.get(id)?.name ?? id)
                        .join(r.type === 'bind' ? ' 🔗 ' : ' ⚡ ');
                      return (
                        <div
                          key={r.id}
                          className="flex-between"
                          style={{
                            padding: '8px 12px',
                            borderRadius: 10,
                            background: 'var(--bg-elevated)',
                            border: '0.5px solid var(--separator)',
                          }}
                        >
                          <div className="flex-row" style={{ gap: 8 }}>
                            <span
                              className={`apple-badge ${
                                !r.active
                                  ? 'badge-neutral'
                                  : r.type === 'bind'
                                    ? 'badge-blue'
                                    : 'badge-orange'
                              }`}
                            >
                              {r.type === 'bind' ? (
                                <Link2 size={11} />
                              ) : (
                                <Unlink size={11} />
                              )}
                              {r.type === 'bind' ? '綁定同隊' : '互斥分開'}
                            </span>
                            <strong
                              style={{
                                fontSize: 13.5,
                                opacity: r.active ? 1 : 0.55,
                                textDecoration: r.active
                                  ? 'none'
                                  : 'line-through',
                              }}
                            >
                              {names}
                            </strong>
                            {!r.active && (
                              <span className="apple-badge badge-neutral">
                                已停用
                              </span>
                            )}
                          </div>

                          {isAdmin && (
                            <div className="flex-row" style={{ gap: 6 }}>
                              <button
                                type="button"
                                className="btn-apple btn-secondary btn-sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleDraftRule(r.id);
                                }}
                              >
                                {r.active ? '暫時停用' : '重新啟用'}
                              </button>
                              <button
                                type="button"
                                className="btn-apple btn-danger-tinted btn-sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteDraftRule(r.id);
                                }}
                                aria-label={`刪除規則 ${names}`}
                              >
                                <Trash2 size={12} /> 刪除
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Multi-Round Draft Board */}
          <section className="apple-card" aria-label="多輪次分隊看板">
            <div
              className="flex-between"
              style={{ marginBottom: 14, alignItems: 'flex-start', gap: 10 }}
            >
              <div
                className="apple-segmented"
                style={{ flexWrap: 'wrap', maxWidth: '100%' }}
              >
                {roundKeys.map((rk) => (
                  <button
                    key={rk}
                    type="button"
                    className={`apple-segment-btn ${
                      activeRound === rk ? 'active' : ''
                    }`}
                    onClick={() => setSelectedRound(rk)}
                  >
                    {getRoundLabel(rk)} ({rk})
                  </button>
                ))}
              </div>

              <div className="flex-row">
                {isAdmin && (
                  <>
                    <button
                      type="button"
                      className="btn-apple btn-primary btn-sm"
                      onClick={() =>
                        runSessionAutoDraft(session.id, 'all', false)
                      }
                    >
                      <Shuffle size={14} /> 全輪次智慧平衡重分
                    </button>
                    {roundKeys.length > 1 && (
                      <button
                        type="button"
                        className="btn-apple btn-tinted btn-sm"
                        onClick={() =>
                          runSessionAutoDraft(session.id, 'from_r2', false)
                        }
                      >
                        鎖定 R1 重抽後續輪
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  className="btn-apple btn-secondary btn-sm"
                  onClick={() => void copyDraftAnnouncement()}
                >
                  <Copy size={14} /> 複製各輪名單
                </button>
              </div>
            </div>

            {session.usePositionDraft && (
              <div
                className="apple-callout callout-green"
                style={{ marginBottom: 14, padding: '8px 13px', fontSize: 12.5 }}
              >
                🎯 男網專位配置：1 舉球・2 大砲・2 欄中・1 舉對（點上方「專位志願序」填寫志願）
              </div>
            )}

            <div className="vb-teams-grid">
              {teamKeys.map((tk) => {
                const playerIds = session.drafts[activeRound]?.[tk] ?? [];
                const teamPosMap =
                  session.positionAssignments?.[activeRound]?.[tk] ?? {};
                const fCount = playerIds.filter(
                  (id) => memberMap.get(id)?.gender === 'F',
                ).length;
                const mCount = playerIds.length - fCount;
                const color = TEAM_COLORS[tk] ?? 'var(--apple-blue)';
                const evCustomName = session.linkedToEventHub
                  ? state.eventPlan.teamMetaByRound[activeRound]?.[tk]
                      ?.customName
                  : undefined;

                const posCounts: Record<VolleyballPosition, number> = {
                  S: 0,
                  OH: 0,
                  MB: 0,
                  OP: 0,
                };
                if (session.usePositionDraft) {
                  playerIds.forEach((pid) => {
                    const p = teamPosMap[pid];
                    if (p) posCounts[p] += 1;
                  });
                }

                return (
                  <div key={tk} className="vb-team-card">
                    <div className="flex-between">
                      <div className="flex-row" style={{ gap: 7 }}>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            background: color,
                            display: 'inline-block',
                          }}
                        />
                        <strong style={{ fontSize: 15.5 }}>
                          Team {tk}
                          {evCustomName ? ` · ${evCustomName}` : ''}
                        </strong>
                      </div>
                      <span className="apple-badge badge-neutral tabular">
                        {playerIds.length} 人（{mCount}男 {fCount}女）
                      </span>
                    </div>

                    {session.usePositionDraft && (
                      <div
                        className="flex-row tabular"
                        style={{ gap: 5, flexWrap: 'wrap', marginBottom: 4 }}
                      >
                        {VOLLEYBALL_POSITIONS.map((posInfo) => (
                          <span
                            key={posInfo.key}
                            className="apple-badge badge-neutral"
                            style={{ fontSize: 10.5, padding: '1px 6px' }}
                          >
                            {posInfo.label}×{posCounts[posInfo.key]}
                          </span>
                        ))}
                      </div>
                    )}

                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      {playerIds.map((pid, idx) => {
                        const m = memberMap.get(pid);
                        if (!m) return null;
                        const isMe = pid === whoAmIId;
                        const assignedPos = session.usePositionDraft
                          ? teamPosMap[pid]
                          : undefined;
                        const prefRank = assignedPos
                          ? m.positionPrefs?.[assignedPos]
                          : undefined;
                        return (
                          <div
                            key={pid}
                            className={`vb-player-row ${isMe ? 'is-me' : ''}`}
                          >
                            <div
                              className="flex-row"
                              style={{ gap: 6, flexWrap: 'wrap' }}
                            >
                              <span
                                className="muted tabular"
                                style={{ fontSize: 11.5, width: 18 }}
                              >
                                {idx + 1}.
                              </span>
                              <span style={{ fontWeight: 600 }}>{m.name}</span>
                              <span
                                className={`apple-badge ${
                                  m.gender === 'F' ? 'badge-pink' : 'badge-blue'
                                }`}
                                style={{ padding: '1px 7px', fontSize: 10.5 }}
                              >
                                {m.gender === 'F' ? '女' : '男'}
                              </span>
                              {assignedPos && (
                                <span
                                  className={`apple-badge ${
                                    prefRank === 1
                                      ? 'badge-green'
                                      : prefRank === 2
                                        ? 'badge-blue'
                                        : 'badge-orange'
                                  }`}
                                  style={{ padding: '1px 7px', fontSize: 10.5 }}
                                  title={formatPositionPrefsSummary(
                                    m.positionPrefs,
                                  )}
                                >
                                  {POSITION_LABEL_MAP[assignedPos]}
                                  {prefRank ? ` · 志願${prefRank}` : ''}
                                </span>
                              )}
                            </div>

                            {isAdmin && (
                              <div className="flex-row" style={{ gap: 4 }}>
                                {session.usePositionDraft && (
                                  <select
                                    aria-label={`調整 ${m.name} 專位`}
                                    className="apple-select"
                                    style={{
                                      width: 'auto',
                                      padding: '2px 6px',
                                      fontSize: 11,
                                    }}
                                    value={assignedPos ?? 'OH'}
                                    onChange={(e) =>
                                      setPlayerPositionInDraft(
                                        session.id,
                                        activeRound,
                                        tk,
                                        pid,
                                        e.target.value as VolleyballPosition,
                                      )
                                    }
                                  >
                                    {VOLLEYBALL_POSITIONS.map((p) => (
                                      <option key={p.key} value={p.key}>
                                        {p.label}
                                      </option>
                                    ))}
                                  </select>
                                )}
                                <select
                                  aria-label={`調整 ${m.name} 隊別`}
                                  className="apple-select"
                                  style={{
                                    width: 'auto',
                                    padding: '2px 7px',
                                    fontSize: 11.5,
                                  }}
                                  value={tk}
                                  onChange={(e) =>
                                    movePlayerInDraft(
                                      session.id,
                                      activeRound,
                                      pid,
                                      e.target.value,
                                    )
                                  }
                                >
                                  {teamKeys.map((destKey) => (
                                    <option key={destKey} value={destKey}>
                                      移至 {destKey} 隊
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* SUBVIEW 2: Scheduled Matches & Batch / Inline Score Recording */}
      {subView === 'matches' && (
        <section className="apple-card" aria-label="賽程時間表與比分登錄">
          <div className="apple-card-title">
            <span>
              {session.title} — 預計賽程時間表與快速比分登錄（共{' '}
              {timeEst.totalGames} 場）
            </span>
            <button
              type="button"
              className="btn-apple btn-primary btn-sm"
              onClick={() => openCourtMode(session.id)}
            >
              <MonitorPlay size={14} /> 切換全螢幕翻分板
            </button>
          </div>

          <div className="apple-table-wrap">
            <table className="apple-table">
              <thead>
                <tr>
                  <th>預估時段</th>
                  <th>輪次 / 場序</th>
                  <th>對戰組合</th>
                  <th>場邊休息／執勤隊</th>
                  <th>比分登錄 ({session.targetScore}分制)</th>
                  <th>結果</th>
                </tr>
              </thead>
              <tbody>
                {timeEst.scheduledGames.map((slot) => {
                  const recorded = state.volleyballMatches.find(
                    (m) =>
                      m.sessionId === session.id &&
                      m.roundKey === slot.roundKey &&
                      m.gameNum === slot.gameNum,
                  );
                  const draftKey = `${session.id}_${slot.roundKey}_${slot.gameNum}`;
                  const draft = scoreDrafts[draftKey] ?? {
                    a: recorded ? String(recorded.scoreA) : '',
                    b: recorded ? String(recorded.scoreB) : '',
                  };

                  const saveInlineScore = () => {
                    const sa = Number(draft.a);
                    const sb = Number(draft.b);
                    if (
                      Number.isNaN(sa) ||
                      Number.isNaN(sb) ||
                      draft.a === '' ||
                      draft.b === ''
                    ) {
                      showToast('請輸入雙方分數');
                      return;
                    }
                    if (sa === sb) {
                      showToast('排球比賽需分出勝負（不可平手）');
                      return;
                    }
                    upsertMatchRecord({
                      id: recorded?.id,
                      sessionId: session.id,
                      roundKey: slot.roundKey,
                      gameNum: slot.gameNum,
                      teamA: slot.teamA,
                      teamB: slot.teamB,
                      scoreA: sa,
                      scoreB: sb,
                      winner: sa > sb ? slot.teamA : slot.teamB,
                    });
                  };

                  return (
                    <tr key={slot.key}>
                      <td className="tabular">
                        {slot.startClock} – {slot.endClock}
                      </td>
                      <td>
                        <span className="apple-badge badge-indigo">
                          {slot.roundLabel} · 第 {slot.gameNum} 場
                        </span>
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        Team {slot.teamA} vs Team {slot.teamB}
                      </td>
                      <td>
                        {slot.restingTeams.length > 0 ? (
                          <span className="apple-badge badge-neutral">
                            Team {slot.restingTeams.join(', ')} 休息／翻分
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        {canRecordMatches ? (
                          <div className="flex-row" style={{ gap: 6 }}>
                            <input
                              aria-label={`${slot.key} ${slot.teamA}隊分數`}
                              type="number"
                              min={0}
                              max={60}
                              className="apple-input tabular"
                              style={{ width: 64, padding: '5px 8px' }}
                              placeholder={slot.teamA}
                              value={draft.a}
                              onChange={(e) =>
                                setScoreDrafts({
                                  ...scoreDrafts,
                                  [draftKey]: { ...draft, a: e.target.value },
                                })
                              }
                            />
                            <span>:</span>
                            <input
                              aria-label={`${slot.key} ${slot.teamB}隊分數`}
                              type="number"
                              min={0}
                              max={60}
                              className="apple-input tabular"
                              style={{ width: 64, padding: '5px 8px' }}
                              placeholder={slot.teamB}
                              value={draft.b}
                              onChange={(e) =>
                                setScoreDrafts({
                                  ...scoreDrafts,
                                  [draftKey]: { ...draft, b: e.target.value },
                                })
                              }
                            />
                            <button
                              type="button"
                              className="btn-apple btn-tinted btn-sm"
                              onClick={saveInlineScore}
                            >
                              儲存
                            </button>
                            {recorded && (
                              <button
                                type="button"
                                className="btn-apple btn-danger-tinted btn-sm"
                                onClick={() => deleteMatchRecord(recorded.id)}
                                title="清除此場比分"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="muted tabular" style={{ fontSize: 12.5 }}>
                            {recorded
                              ? `${recorded.scoreA} : ${recorded.scoreB}`
                              : '僅管理員／紀錄員可登分'}
                          </span>
                        )}
                      </td>
                      <td>
                        {recorded ? (
                          <span className="apple-badge badge-green tabular">
                            🏆 {recorded.winner} 隊勝 ({recorded.scoreA}:
                            {recorded.scoreB})
                          </span>
                        ) : (
                          <span className="muted">待開打</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* SUBVIEW 3: Trip Player Leaderboard */}
      {subView === 'leaderboard' && (
        <section className="apple-card" aria-label="個人勝場與最佳拍檔排行榜">
          <div className="apple-card-title">
            <span className="flex-row">
              <Trophy size={17} style={{ color: 'var(--apple-orange)' }} />
              <span>台中排球之旅 — 個人勝場與淨勝分排行榜</span>
            </span>

            <div className="apple-segmented">
              <button
                type="button"
                className={`apple-segment-btn ${
                  leaderboardScope === 'all' ? 'active' : ''
                }`}
                onClick={() => setLeaderboardScope('all')}
              >
                全行程累計 ({state.volleyballMatches.length} 場)
              </button>
              <button
                type="button"
                className={`apple-segment-btn ${
                  leaderboardScope === 'session' ? 'active' : ''
                }`}
                onClick={() => setLeaderboardScope('session')}
              >
                僅看 {session.title}
              </button>
            </div>
          </div>

          <div className="apple-table-wrap">
            <table className="apple-table">
              <thead>
                <tr>
                  <th>排名</th>
                  <th>球員</th>
                  <th className="num">出賽</th>
                  <th className="num">勝 - 敗</th>
                  <th className="num">勝率</th>
                  <th className="num">總淨勝分</th>
                  <th className="num">場均淨勝</th>
                  <th>近 5 場</th>
                  <th>最佳拍檔</th>
                </tr>
              </thead>
              <tbody>
                {leaderboardRows.map((row, idx) => (
                  <tr
                    key={row.memberId}
                    style={{
                      background:
                        row.memberId === whoAmIId
                          ? 'var(--apple-blue-tint)'
                          : undefined,
                    }}
                  >
                    <td className="tabular" style={{ fontWeight: 700 }}>
                      {idx === 0 && row.wins > 0
                        ? '🥇 1'
                        : idx === 1 && row.wins > 0
                          ? '🥈 2'
                          : idx === 2 && row.wins > 0
                            ? '🥉 3'
                            : idx + 1}
                    </td>
                    <td style={{ fontWeight: 700 }}>{row.memberName}</td>
                    <td className="num">{row.gamesPlayed}</td>
                    <td className="num">
                      {row.wins}W - {row.losses}L
                    </td>
                    <td className="num">
                      {row.winRate !== null ? `${row.winRate}%` : '—'}
                    </td>
                    <td
                      className="num"
                      style={{
                        color:
                          row.netScore > 0
                            ? 'var(--apple-green-text)'
                            : row.netScore < 0
                              ? 'var(--apple-red-text)'
                              : undefined,
                        fontWeight: 700,
                      }}
                    >
                      {row.netScore > 0 ? `+${row.netScore}` : row.netScore}
                    </td>
                    <td className="num">
                      {row.avgNetScore !== null
                        ? row.avgNetScore > 0
                          ? `+${row.avgNetScore}`
                          : row.avgNetScore
                        : '—'}
                    </td>
                    <td>
                      <div className="flex-row" style={{ gap: 3 }}>
                        {row.recentResults.length === 0 ? (
                          <span className="muted">—</span>
                        ) : (
                          row.recentResults.map((res, rIdx) => (
                            <span
                              key={rIdx}
                              className={`apple-badge ${
                                res === 'W' ? 'badge-green' : 'badge-red'
                              }`}
                              style={{ padding: '1px 6px', fontSize: 10.5 }}
                            >
                              {res}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td style={{ fontSize: 12.5 }}>
                      {row.bestPartners.length === 0
                        ? '—'
                        : row.bestPartners
                            .slice(0, 2)
                            .map((p) => `${p.name.split(' ')[0]}(${p.winRate}%)`)
                            .join('、')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* New Session Modal */}
      {showNewSessionModal && (
        <div
          className="apple-sheet-backdrop"
          onClick={() => setShowNewSessionModal(false)}
        >
          <div className="apple-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>新增排球場次</h3>
            <form
              onSubmit={handleCreateSession}
              className="page-stack"
              style={{ gap: 12 }}
            >
              <div className="grid-2">
                <div className="apple-field">
                  <label className="apple-label">所屬天數</label>
                  <select
                    className="apple-select"
                    value={newSess.dayLabel}
                    onChange={(e) =>
                      setNewSess({
                        ...newSess,
                        dayLabel: e.target.value as 'D1' | 'D2' | 'D3',
                      })
                    }
                  >
                    <option value="D1">D1 (1/22)</option>
                    <option value="D2">D2 (1/23)</option>
                    <option value="D3">D3 (1/24)</option>
                  </select>
                </div>
                <div className="apple-field">
                  <label className="apple-label">場次名稱</label>
                  <input
                    required
                    className="apple-input"
                    value={newSess.title}
                    onChange={(e) =>
                      setNewSess({ ...newSess, title: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="grid-3">
                <div className="apple-field">
                  <label className="apple-label">開始時間</label>
                  <input
                    className="apple-input tabular"
                    value={newSess.startTime}
                    onChange={(e) =>
                      setNewSess({ ...newSess, startTime: e.target.value })
                    }
                  />
                </div>
                <div className="apple-field">
                  <label className="apple-label">結束時間</label>
                  <input
                    className="apple-input tabular"
                    value={newSess.endTime}
                    onChange={(e) =>
                      setNewSess({ ...newSess, endTime: e.target.value })
                    }
                  />
                </div>
                <div className="apple-field">
                  <label className="apple-label">包場總分鐘數</label>
                  <input
                    type="number"
                    className="apple-input tabular"
                    value={newSess.slotMinutes}
                    onChange={(e) =>
                      setNewSess({
                        ...newSess,
                        slotMinutes: Number(e.target.value) || 120,
                      })
                    }
                  />
                </div>
              </div>

              <div className="grid-3">
                <div className="apple-field">
                  <label className="apple-label">分幾輪 (1–{MAX_ROUNDS_COUNT})</label>
                  <input
                    type="number"
                    min={1}
                    max={MAX_ROUNDS_COUNT}
                    className="apple-input tabular"
                    value={newSess.roundsCount}
                    onChange={(e) =>
                      setNewSess({
                        ...newSess,
                        roundsCount: Number(e.target.value) || 2,
                      })
                    }
                  />
                </div>
                <div className="apple-field">
                  <label className="apple-label">隊伍數</label>
                  <select
                    className="apple-select"
                    value={newSess.teamCount}
                    onChange={(e) =>
                      setNewSess({
                        ...newSess,
                        teamCount: Number(e.target.value) as 2 | 3 | 4,
                      })
                    }
                  >
                    <option value={2}>2 隊</option>
                    <option value={3}>3 隊（含21人制7v7）</option>
                    <option value={4}>4 隊</option>
                  </select>
                </div>
                <div className="apple-field">
                  <label className="apple-label">勝利分數</label>
                  <select
                    className="apple-select"
                    value={newSess.targetScore}
                    onChange={(e) =>
                      setNewSess({
                        ...newSess,
                        targetScore: Number(
                          e.target.value,
                        ) as TargetScoreOption,
                      })
                    }
                  >
                    <option value={25}>25 分（20分鐘/場）</option>
                    <option value={20}>20 分（15分鐘/場）</option>
                  </select>
                </div>
              </div>

              <label
                className="flex-row"
                style={{ gap: 8, fontSize: 13, cursor: 'pointer' }}
              >
                <input
                  type="checkbox"
                  checked={newSess.usePositionDraft}
                  onChange={(e) =>
                    setNewSess({
                      ...newSess,
                      usePositionDraft: e.target.checked,
                    })
                  }
                />
                <span>
                  啟用「男網專位分隊」（依團員志願序配置 1 舉球・2 大砲・2 欄中・1 舉對）
                </span>
              </label>

              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn-apple btn-secondary"
                  onClick={() => setShowNewSessionModal(false)}
                >
                  取消
                </button>
                <button type="submit" className="btn-apple btn-primary">
                  建立場次並自動分隊
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
