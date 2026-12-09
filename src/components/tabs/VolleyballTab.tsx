import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Link2,
  Lock,
  MonitorPlay,
  Plus,
  Shuffle,
  Sliders,
  Sparkles,
  Trash2,
  Trophy,
  Unlink,
  Users,
} from 'lucide-react';
import { useTrip } from '../../context/useTrip';
import type { RotationMode, TargetScoreOption } from '../../types/trip';
import {
  computeMaxFitRounds,
  deriveLeaderboardStats,
  estimateSessionSchedule,
  getRoundKeys,
  getRoundLabel,
  getTeamKeys,
  MAX_ROUNDS_COUNT,
  TEAM_COLORS,
} from '../../utils/volleyballEngine';

type VbSubView = 'draft' | 'matches' | 'leaderboard';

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
    addDraftRule,
    toggleDraftRule,
    deleteDraftRule,
    upsertMatchRecord,
    deleteMatchRecord,
    showToast,
  } = useTrip();

  const [subView, setSubView] = useState<VbSubView>('draft');
  const [selectedRound, setSelectedRound] = useState<string>('R1');
  const [showAttendeeDrawer, setShowAttendeeDrawer] = useState(false);
  const [showRuleDrawer, setShowRuleDrawer] = useState(false);
  const [showNewSessionModal, setShowNewSessionModal] = useState(false);
  const [leaderboardScope, setLeaderboardScope] = useState<'all' | 'session'>(
    'all',
  );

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
  });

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

  const handleRoundsCountChange = (nextVal: number) => {
    const clamped = Math.max(
      1,
      Math.min(MAX_ROUNDS_COUNT, Math.round(nextVal) || 1),
    );
    updateVolleyballSession(session.id, { roundsCount: clamped });
  };

  const copyDraftAnnouncement = async () => {
    const lines = [
      `🏐 【${session.title}｜分隊名單】`,
      `📍 場館：${session.venue}（${session.startTime}–${session.endTime}）`,
      `⚙️ 賽制：分 ${session.roundsCount} 輪 · ${session.teamCount} 隊${
        session.rotationMode === 'round_robin' ? '輪打' : '不輪打'
      } · ${session.targetScore} 分制${session.allowDeuce ? '(可Deuce)' : ''}`,
      `⏱️ 預估總比賽時間：${timeEst.estimatedPlayMinutes} 分鐘（共 ${timeEst.totalGames} 場）`,
      '',
    ];

    roundKeys.forEach((rk) => {
      lines.push(`【${getRoundLabel(rk)} (${rk})】`);
      teamKeys.forEach((tk) => {
        const names = (session.drafts[rk]?.[tk] ?? [])
          .map((id) => memberMap.get(id)?.name ?? '')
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

  return (
    <div className="page-stack">
      {/* Header + Court Mode Launch */}
      <div className="section-header">
        <div>
          <h2 className="section-title">排球多輪分隊・時間預估・賽事戰情</h2>
          <p className="section-subtitle">
            支援 21 人制（場上 7v7＋場邊 1 隊 7 人三隊輪打）、自由填入輪數、25/20 分制時間預估與勝場排行
          </p>
        </div>

        <div className="flex-row">
          <button
            id="launch-court-mode-btn"
            type="button"
            className="btn-apple btn-primary"
            onClick={() => openCourtMode(session.id)}
          >
            <MonitorPlay size={16} /> 📺 開啟現場模式（大字分隊／計分板）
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
              { id: 'draft', label: '👥 多輪分隊 & 時間預估' },
              {
                id: 'matches',
                label: `📝 賽程與比分 (${
                  state.volleyballMatches.filter(
                    (m) => m.sessionId === session.id,
                  ).length
                }/${timeEst.totalGames})`,
              },
              { id: 'leaderboard', label: '🏆 個人勝場排行榜' },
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

      {/* SUBVIEW 1: Multi-Round Team Division & Time Estimator */}
      {subView === 'draft' && (
        <>
          <section className="apple-card" aria-label="場次賽制與時間預估">
            <div className="apple-card-title">
              <span className="flex-row">
                <Clock size={16} style={{ color: 'var(--apple-blue)' }} />
                <span>
                  {session.title} — 賽制參數與完賽時間預估（{session.venue}）
                </span>
              </span>
              <div className="flex-row">
                {!isAdmin && (
                  <span className="apple-badge badge-neutral">
                    <Lock size={11} /> 唯讀（僅管理員可修改賽制與重分）
                  </span>
                )}
                <button
                  type="button"
                  className="btn-apple btn-secondary btn-sm"
                  onClick={() => setShowAttendeeDrawer((v) => !v)}
                >
                  <Users size={13} /> 出席人員 ({session.attendeeIds.length} 人)
                </button>
                <button
                  type="button"
                  className="btn-apple btn-secondary btn-sm"
                  onClick={() => setShowRuleDrawer((v) => !v)}
                >
                  <Sliders size={13} /> 綁定／互斥規則 (
                  {state.draftRules.filter((r) => r.active).length})
                </button>
                {isAdmin && state.volleyballSessions.length > 1 && (
                  <button
                    type="button"
                    className="btn-apple btn-danger-tinted btn-sm"
                    onClick={() => {
                      if (window.confirm(`確定要刪除「${session.title}」嗎？`)) {
                        deleteVolleyballSession(session.id);
                      }
                    }}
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
                      type="number"
                      min={1}
                      max={MAX_ROUNDS_COUNT}
                      className="apple-input tabular"
                      style={{
                        width: 72,
                        textAlign: 'center',
                        fontWeight: 700,
                        padding: '5px 8px',
                      }}
                      value={session.roundsCount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (!Number.isNaN(val) && val >= 1) {
                          handleRoundsCountChange(val);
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

            <div className="grid-2" style={{ marginBottom: 14 }}>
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
                    25 分制（約 20 分鐘／場）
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
                    20 分制（約 15 分鐘／場）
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
                      {bm === 0 ? '無額外緩衝' : `每輪休 ${bm} 分`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Time Estimator Result Callout */}
            <div
              className={`apple-callout ${
                timeEst.isOvertime ? 'callout-orange' : 'callout-green'
              }`}
              style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}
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
                  <strong style={{ fontSize: 13.5 }}>
                    本場次參與球員（目前 {session.attendeeIds.length} 人
                    {isAdmin
                      ? '，更改後請點「智慧平衡重分」'
                      : '，僅管理員可調整名單'}
                    ）
                  </strong>
                  <span className="muted" style={{ fontSize: 12 }}>
                    21 人全選即為標準 7+7+7 三隊輪打
                  </span>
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
                  <strong style={{ fontSize: 13.5 }}>
                    分隊綁定／互斥規則（演算法重分時自動遵守）
                  </strong>
                  {!isAdmin && (
                    <span className="muted" style={{ fontSize: 12 }}>
                      僅管理員可新增或修改規則
                    </span>
                  )}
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
                    目前未設定特殊綁定或分開規則，系統將純依人數、男女比例、勝率實力與最少重複隊友進行最佳化。
                  </div>
                ) : (
                  <div className="flex-row" style={{ gap: 8 }}>
                    {state.draftRules.map((r) => {
                      const names = r.players
                        .map((id) => memberMap.get(id)?.name ?? id)
                        .join(r.type === 'bind' ? ' 🔗 ' : ' ⚡ ');
                      return (
                        <span
                          key={r.id}
                          className={`apple-badge ${
                            !r.active
                              ? 'badge-neutral'
                              : r.type === 'bind'
                                ? 'badge-blue'
                                : 'badge-orange'
                          }`}
                          style={{ gap: 6, padding: '5px 10px' }}
                        >
                          <button
                            type="button"
                            disabled={!isAdmin}
                            style={{
                              border: 'none',
                              background: 'none',
                              cursor: isAdmin ? 'pointer' : 'default',
                              padding: 0,
                              fontWeight: 700,
                              color: 'inherit',
                            }}
                            onClick={() => toggleDraftRule(r.id)}
                          >
                            {r.type === 'bind' ? <Link2 size={11} /> : <Unlink size={11} />}{' '}
                            {names} {r.active ? '' : '(停用)'}
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              style={{
                                border: 'none',
                                background: 'none',
                                cursor: 'pointer',
                                padding: 0,
                                color: 'inherit',
                              }}
                              onClick={() => deleteDraftRule(r.id)}
                            >
                              ×
                            </button>
                          )}
                        </span>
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

            {session.linkedToEventHub && (
              <div
                className="apple-callout callout-blue"
                style={{ marginBottom: 14, padding: '9px 14px', fontSize: 12.5 }}
              >
                🔗 本場次與「活動企劃（VolleyZone 酒精排球）」雙向同步，在此調整任一輪分隊或登錄比分皆會即時反映至活動戰情室。
              </div>
            )}

            <div className="vb-teams-grid">
              {teamKeys.map((tk) => {
                const playerIds = session.drafts[activeRound]?.[tk] ?? [];
                const fCount = playerIds.filter(
                  (id) => memberMap.get(id)?.gender === 'F',
                ).length;
                const mCount = playerIds.length - fCount;
                const color = TEAM_COLORS[tk] ?? 'var(--apple-blue)';
                const evCustomName = session.linkedToEventHub
                  ? state.eventPlan.teamMetaByRound[activeRound]?.[tk]
                      ?.customName
                  : undefined;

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
                        return (
                          <div
                            key={pid}
                            className={`vb-player-row ${isMe ? 'is-me' : ''}`}
                          >
                            <div className="flex-row" style={{ gap: 6 }}>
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
                            </div>

                            {isAdmin && (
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
