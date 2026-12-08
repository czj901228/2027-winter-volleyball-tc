import { useMemo, useState } from 'react';
import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Flame,
  MonitorPlay,
  ShieldAlert,
  Square,
  Trophy,
  Users,
} from 'lucide-react';
import { useTrip } from '../../context/TripContext';
import {
  deriveLeaderboardStats,
  estimateSessionSchedule,
  formatMinutesToClock,
  getRoundKeys,
  getRoundLabel,
  getTeamKeys,
  parseClockToMinutes,
  TEAM_COLORS,
} from '../../utils/volleyballEngine';

type EventSubTab =
  | 'now'
  | 'games'
  | 'teams'
  | 'schedule'
  | 'rules'
  | 'checklist';

export function EventHubTab() {
  const {
    state,
    whoAmIId,
    isAdmin,
    canRecordMatches,
    openCourtMode,
    setActiveTab,
    setFocusedSessionId,
    updateEventPlan,
    toggleEventChecklist,
    adjustEventDelay,
    showToast,
  } = useTrip();

  const [subTab, setSubTab] = useState<EventSubTab>('now');
  const [selectedRound, setSelectedRound] = useState<string>('R1');
  const [showPlanEditor, setShowPlanEditor] = useState(false);

  const plan = state.eventPlan;
  const linkedSession =
    state.volleyballSessions.find((s) => s.id === plan.linkedSessionId) ??
    state.volleyballSessions[0];

  const memberMap = useMemo(
    () => new Map(state.members.map((m) => [m.id, m])),
    [state.members],
  );

  const scheduleEst = useMemo(
    () =>
      linkedSession
        ? estimateSessionSchedule(linkedSession, plan.delayMin)
        : null,
    [linkedSession, plan.delayMin],
  );

  const eventMatches = useMemo(
    () =>
      linkedSession
        ? state.volleyballMatches.filter(
            (m) => m.sessionId === linkedSession.id,
          )
        : [],
    [linkedSession, state.volleyballMatches],
  );

  const tonightLeaderboard = useMemo(
    () =>
      linkedSession
        ? deriveLeaderboardStats(state.members, [linkedSession], eventMatches)
        : [],
    [eventMatches, linkedSession, state.members],
  );

  if (!linkedSession || !scheduleEst) return null;

  const slots = scheduleEst.scheduledGames;
  const currentSlotIdx = Math.max(
    0,
    slots.findIndex((s) => s.key === plan.currentMatchKey),
  );
  const currentSlot = slots[currentSlotIdx] ?? slots[0];
  const nextSlot = slots[currentSlotIdx + 1] ?? null;

  const canControlLive = canRecordMatches || isAdmin;

  const getCustomTeamName = (roundKey: string, teamKey: string) => {
    const custom = plan.teamMetaByRound[roundKey]?.[teamKey]?.customName;
    return custom ? `${teamKey}隊 · ${custom}` : `Team ${teamKey}`;
  };

  const shiftClock = (clock: string) =>
    formatMinutesToClock(parseClockToMinutes(clock) + plan.delayMin);

  // 查詢「我是誰」在當前比賽場次中的即時身分（上場中／場邊休息執勤／工作組）
  const myLiveStatus = (() => {
    if (!whoAmIId || !currentSlot) return null;
    const roundTeams = linkedSession.drafts[currentSlot.roundKey] ?? {};
    const myTeam = Object.keys(roundTeams).find((tk) =>
      (roundTeams[tk] ?? []).includes(whoAmIId),
    );
    const myCrews = plan.crewGroups.filter(
      (cg) => cg.leadIds.includes(whoAmIId) || cg.memberIds.includes(whoAmIId),
    );

    const onCourt =
      myTeam === currentSlot.teamA || myTeam === currentSlot.teamB;
    return {
      myTeam,
      onCourt,
      isRestingRef: myTeam ? currentSlot.restingTeams.includes(myTeam) : false,
      crewNames: myCrews.map((c) => `${c.icon} ${c.name}`),
    };
  })();

  const currentMatchRecord = currentSlot
    ? eventMatches.find(
        (m) =>
          m.roundKey === currentSlot.roundKey &&
          m.gameNum === currentSlot.gameNum,
      )
    : undefined;

  const checklistDoneCount = plan.checklist.filter((c) => c.done).length;

  return (
    <div className="page-stack">
      {/* Event Header */}
      <div className="section-header">
        <div>
          <div className="flex-row" style={{ gap: 8, marginBottom: 4 }}>
            <span className="apple-badge badge-orange">
              🍻 D2 主題企劃戰情室
            </span>
            <span className="apple-badge badge-blue tabular">
              {plan.date} · {linkedSession.startTime}–{linkedSession.endTime}
            </span>
            {plan.delayMin !== 0 && (
              <span className="apple-badge badge-red tabular">
                時程校正 {plan.delayMin > 0 ? `+${plan.delayMin}` : plan.delayMin}{' '}
                分鐘
              </span>
            )}
          </div>
          <h2 className="section-title">{plan.title}</h2>
          <p className="section-subtitle">{plan.intro}</p>
        </div>

        <div className="flex-row">
          <button
            type="button"
            className="btn-apple btn-primary"
            onClick={() => openCourtMode(linkedSession.id)}
          >
            <MonitorPlay size={15} /> 📺 現場翻分板
          </button>
          {isAdmin && (
            <button
              type="button"
              className="btn-apple btn-secondary"
              onClick={() => setShowPlanEditor((v) => !v)}
            >
              <Edit3 size={15} /> 編輯企劃標題
            </button>
          )}
        </div>
      </div>

      {/* Admin Quick Plan Header Editor */}
      {isAdmin && showPlanEditor && (
        <section className="apple-card apple-card-compact">
          <div className="grid-2" style={{ marginBottom: 10 }}>
            <div className="apple-field">
              <label className="apple-label">活動企劃主標題</label>
              <input
                className="apple-input"
                value={plan.title}
                onChange={(e) => updateEventPlan({ title: e.target.value })}
              />
            </div>
            <div className="apple-field">
              <label className="apple-label">場館標示</label>
              <input
                className="apple-input"
                value={plan.venue}
                onChange={(e) => updateEventPlan({ venue: e.target.value })}
              />
            </div>
          </div>
          <div className="apple-field">
            <label className="apple-label">企劃簡介說明</label>
            <input
              className="apple-input"
              value={plan.intro}
              onChange={(e) => updateEventPlan({ intro: e.target.value })}
            />
          </div>
        </section>
      )}

      {/* EventHub Sub-navigation */}
      <div className="apple-segmented">
        {(
          [
            { id: 'now', label: '🔥 現在進行中' },
            {
              id: 'games',
              label: `🏐 賽程 & 今晚勝場 (${eventMatches.length}/${slots.length})`,
            },
            { id: 'teams', label: '👥 分隊主題 & 工作組' },
            { id: 'schedule', label: '🕒 雙欄流程表' },
            { id: 'rules', label: '📜 階段酒規 & 場規' },
            {
              id: 'checklist',
              label: `✅ 準備清單 (${checklistDoneCount}/${plan.checklist.length})`,
            },
          ] as Array<{ id: EventSubTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`apple-segment-btn ${subTab === tab.id ? 'active' : ''}`}
            onClick={() => setSubTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. EvNow — Live Hero & Personal Court Status */}
      {subTab === 'now' && currentSlot && (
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
                  <Flame size={12} /> LIVE 場上焦點 · {currentSlot.roundLabel} 第{' '}
                  {currentSlot.gameNum} 場
                </span>
                <span
                  className="tabular"
                  style={{ fontSize: 13, color: '#A1A1A6' }}
                >
                  預估時段 {currentSlot.startClock} – {currentSlot.endClock}
                </span>
              </div>

              {canControlLive && (
                <div className="flex-row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn-apple btn-sm"
                    style={{
                      background: 'rgba(255,255,255,0.1)',
                      color: '#fff',
                    }}
                    disabled={currentSlotIdx <= 0}
                    onClick={() =>
                      updateEventPlan({
                        currentMatchKey: slots[currentSlotIdx - 1].key,
                      })
                    }
                  >
                    <ChevronLeft size={14} /> 上一場
                  </button>
                  <button
                    type="button"
                    className="btn-apple btn-sm"
                    style={{
                      background: 'rgba(255,255,255,0.1)',
                      color: '#fff',
                    }}
                    disabled={currentSlotIdx >= slots.length - 1}
                    onClick={() =>
                      updateEventPlan({
                        currentMatchKey: slots[currentSlotIdx + 1].key,
                      })
                    }
                  >
                    下一場 <ChevronRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn-apple btn-sm"
                    style={{
                      background: 'rgba(255,159,10,0.2)',
                      color: '#FFB340',
                    }}
                    onClick={() => adjustEventDelay(5)}
                  >
                    延誤 +5m
                  </button>
                  {plan.delayMin !== 0 && (
                    <button
                      type="button"
                      className="btn-apple btn-sm"
                      style={{
                        background: 'rgba(255,255,255,0.1)',
                        color: '#A1A1A6',
                      }}
                      onClick={() => updateEventPlan({ delayMin: 0 })}
                    >
                      歸零延誤
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Live Matchup Box */}
            <div className="ev-scoreboard-row">
              <div>
                <div style={{ fontSize: 19, fontWeight: 800, color: '#5AC8FA' }}>
                  {getCustomTeamName(currentSlot.roundKey, currentSlot.teamA)}
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    color: 'rgba(245,245,247,0.75)',
                    marginTop: 4,
                  }}
                >
                  {(
                    linkedSession.drafts[currentSlot.roundKey]?.[
                      currentSlot.teamA
                    ] ?? []
                  )
                    .map((id) => memberMap.get(id)?.name.split(' ')[0])
                    .join(' · ')}
                </div>
              </div>

              <div style={{ textAlign: 'center', padding: '0 10px' }}>
                {currentMatchRecord ? (
                  <div
                    className="tabular"
                    style={{ fontSize: 30, fontWeight: 800 }}
                  >
                    {currentMatchRecord.scoreA} : {currentMatchRecord.scoreB}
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
                  {linkedSession.targetScore}分制 (7v7)
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 19, fontWeight: 800, color: '#FFB340' }}>
                  {getCustomTeamName(currentSlot.roundKey, currentSlot.teamB)}
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    color: 'rgba(245,245,247,0.75)',
                    marginTop: 4,
                  }}
                >
                  {(
                    linkedSession.drafts[currentSlot.roundKey]?.[
                      currentSlot.teamB
                    ] ?? []
                  )
                    .map((id) => memberMap.get(id)?.name.split(' ')[0])
                    .join(' · ')}
                </div>
              </div>
            </div>

            <div className="flex-between" style={{ fontSize: 13 }}>
              <div>
                場邊休息＆翻分執勤隊：
                <strong style={{ color: '#48E26E', marginLeft: 4 }}>
                  {currentSlot.restingTeams
                    .map((tk) => getCustomTeamName(currentSlot.roundKey, tk))
                    .join('、') || '無'}
                </strong>
              </div>
              {nextSlot && (
                <div style={{ color: '#A1A1A6' }}>
                  下一場預告 ({nextSlot.startClock})：{nextSlot.roundLabel}{' '}
                  {nextSlot.teamA} vs {nextSlot.teamB}
                </div>
              )}
            </div>

            {myLiveStatus && (
              <div
                style={{
                  marginTop: 14,
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: myLiveStatus.onCourt
                    ? 'rgba(48, 209, 88, 0.2)'
                    : 'rgba(10, 132, 255, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 8,
                  fontSize: 13.5,
                }}
              >
                <div>
                  <strong>
                    {myLiveStatus.onCourt
                      ? `🟢 您目前在場上比賽（${currentSlot.roundKey} · ${myLiveStatus.myTeam} 隊）！`
                      : `🍹 您本場在場邊休息／擔任翻分裁判（${currentSlot.roundKey} · ${myLiveStatus.myTeam} 隊）`}
                  </strong>
                </div>
                {myLiveStatus.crewNames.length > 0 && (
                  <span>工作組身分：{myLiveStatus.crewNames.join(' · ')}</span>
                )}
              </div>
            )}
          </section>

          {/* Mandatory VolleyZone Floor Warning Banner */}
          <div className="apple-callout callout-orange">
            <ShieldAlert
              size={20}
              style={{ color: 'var(--apple-orange-text)', flexShrink: 0 }}
            />
            <div>
              <strong>VolleyZone 休息區雙層防護規範：</strong>
              開喝前請確認休息區地板已先鋪設「底層攤平厚紙箱」＋「上層黑色厚大塑膠袋」，所有酒水杯罐嚴禁踏入球場線內！
            </div>
          </div>
        </div>
      )}

      {/* 2. EvGames & Tonight Podium */}
      {subTab === 'games' && (
        <div className="grid-2">
          <section className="apple-card">
            <div className="apple-card-title">
              <span>今晚完整輪打賽程表</span>
              <button
                type="button"
                className="btn-apple btn-tinted btn-sm"
                onClick={() => {
                  setFocusedSessionId(linkedSession.id);
                  setActiveTab('volleyball');
                }}
              >
                前往排球頁批次改分
              </button>
            </div>
            <div className="page-stack" style={{ gap: 8 }}>
              {slots.map((sl) => {
                const rec = eventMatches.find(
                  (m) =>
                    m.roundKey === sl.roundKey && m.gameNum === sl.gameNum,
                );
                const isCurrent = sl.key === currentSlot?.key;
                return (
                  <div
                    key={sl.key}
                    onClick={() => {
                      if (canControlLive) {
                        updateEventPlan({ currentMatchKey: sl.key });
                        showToast(`已將目前焦點切換至 ${sl.roundLabel} 第${sl.gameNum}場`);
                      }
                    }}
                    style={{
                      padding: '10px 13px',
                      borderRadius: 12,
                      background: isCurrent
                        ? 'var(--apple-blue-tint)'
                        : 'var(--bg-subtle)',
                      border: isCurrent
                        ? '1px solid var(--apple-blue)'
                        : '0.5px solid var(--separator)',
                      cursor: canControlLive ? 'pointer' : 'default',
                    }}
                  >
                    <div className="flex-between">
                      <span className="tabular" style={{ fontSize: 12.5, fontWeight: 700 }}>
                        {sl.startClock} · {sl.roundLabel} G{sl.gameNum}
                      </span>
                      {rec ? (
                        <span className="apple-badge badge-green tabular">
                          {rec.teamA} {rec.scoreA} : {rec.scoreB} {rec.teamB}（
                          {rec.winner}勝）
                        </span>
                      ) : isCurrent ? (
                        <span className="apple-badge badge-blue">進行中</span>
                      ) : (
                        <span className="apple-badge badge-neutral">
                          休：{sl.restingTeams.join(',')}隊
                        </span>
                      )}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 14, marginTop: 4 }}>
                      {getCustomTeamName(sl.roundKey, sl.teamA)} vs{' '}
                      {getCustomTeamName(sl.roundKey, sl.teamB)}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="apple-card">
            <div className="apple-card-title">
              <span className="flex-row">
                <Trophy size={16} style={{ color: 'var(--apple-orange)' }} />
                <span>今晚酒精排球個人勝場王</span>
              </span>
            </div>
            <div className="apple-table-wrap">
              <table className="apple-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>球員</th>
                    <th className="num">勝-敗</th>
                    <th className="num">淨勝分</th>
                  </tr>
                </thead>
                <tbody>
                  {tonightLeaderboard.slice(0, 12).map((r, i) => (
                    <tr key={r.memberId}>
                      <td className="tabular" style={{ fontWeight: 700 }}>
                        {i + 1}
                      </td>
                      <td style={{ fontWeight: 600 }}>{r.memberName}</td>
                      <td className="num">
                        {r.wins}W - {r.losses}L
                      </td>
                      <td className="num">
                        {r.netScore > 0 ? `+${r.netScore}` : r.netScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* 3. EvTeams & Crew Groups */}
      {subTab === 'teams' && (
        <div className="page-stack" style={{ gap: 16 }}>
          <section className="apple-card">
            <div className="flex-between" style={{ marginBottom: 14 }}>
              <strong style={{ fontSize: 16 }}>
                各輪酒隊隊名與 7v7 名單（與排球分隊即時同步）
              </strong>
              <div className="apple-segmented">
                {getRoundKeys(linkedSession.roundsCount).map((rk) => (
                  <button
                    key={rk}
                    type="button"
                    className={`apple-segment-btn ${
                      selectedRound === rk ? 'active' : ''
                    }`}
                    onClick={() => setSelectedRound(rk)}
                  >
                    {getRoundLabel(rk)} ({rk})
                  </button>
                ))}
              </div>
            </div>

            <div className="vb-teams-grid">
              {getTeamKeys(linkedSession.teamCount).map((tk) => {
                const meta = plan.teamMetaByRound[selectedRound]?.[tk] ?? {
                  id: tk,
                  customName: `第 ${tk} 小隊`,
                  theme: '開心打球微醺乾杯',
                  captainId: null,
                };
                const ids = linkedSession.drafts[selectedRound]?.[tk] ?? [];
                const color = TEAM_COLORS[tk] ?? 'var(--apple-blue)';

                return (
                  <div key={tk} className="vb-team-card">
                    <div>
                      <div className="flex-between">
                        <strong style={{ color, fontSize: 16 }}>
                          Team {tk} · {meta.customName}
                        </strong>
                        <span className="apple-badge badge-neutral tabular">
                          {ids.length} 人
                        </span>
                      </div>
                      <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                        隊伍酒規口號：{meta.theme}
                      </div>
                    </div>

                    {canControlLive && (
                      <input
                        aria-label={`編輯 ${selectedRound} ${tk}隊名稱`}
                        className="apple-input"
                        style={{ fontSize: 12.5, padding: '5px 8px' }}
                        value={meta.customName}
                        onChange={(e) =>
                          updateEventPlan({
                            teamMetaByRound: {
                              ...plan.teamMetaByRound,
                              [selectedRound]: {
                                ...(plan.teamMetaByRound[selectedRound] ?? {}),
                                [tk]: { ...meta, customName: e.target.value },
                              },
                            },
                          })
                        }
                        placeholder="自訂趣味酒隊名稱"
                      />
                    )}

                    <div className="flex-row" style={{ gap: 6 }}>
                      {ids.map((id) => {
                        const m = memberMap.get(id);
                        if (!m) return null;
                        return (
                          <span
                            key={id}
                            className={`apple-badge ${
                              id === whoAmIId ? 'badge-blue' : 'badge-neutral'
                            }`}
                            style={{ padding: '4px 10px', fontSize: 12.5 }}
                          >
                            {m.name}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="apple-card">
            <div className="apple-card-title">
              <span className="flex-row">
                <Users size={16} style={{ color: 'var(--apple-blue)' }} />
                <span>現場三大工作組編制</span>
              </span>
            </div>

            <div className="grid-3">
              {plan.crewGroups.map((cg) => (
                <div
                  key={cg.id}
                  style={{
                    background: 'var(--bg-subtle)',
                    borderRadius: 14,
                    padding: 15,
                    border: '0.5px solid var(--separator)',
                  }}
                >
                  <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>
                    {cg.icon} {cg.name}
                  </div>
                  <div className="muted" style={{ fontSize: 12.5, marginBottom: 8 }}>
                    {cg.duty}
                  </div>
                  <div className="flex-row" style={{ gap: 5, marginBottom: 10 }}>
                    {cg.leadIds.map((id) => (
                      <span key={id} className="apple-badge badge-orange">
                        組長：{memberMap.get(id)?.name ?? id}
                      </span>
                    ))}
                    {cg.memberIds.map((id) => (
                      <span key={id} className="apple-badge badge-blue">
                        {memberMap.get(id)?.name ?? id}
                      </span>
                    ))}
                  </div>
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: 18,
                      fontSize: 12.5,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    {cg.tasks.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 4. EvSchedule — Dual Column Activity vs Crew Flow */}
      {subTab === 'schedule' && (
        <section className="apple-list" aria-label="雙欄活動與場務流程表">
          <div
            className="ev-dual-grid"
            style={{
              background: 'var(--bg-subtle)',
              fontWeight: 700,
              fontSize: 12.5,
              color: 'var(--text-secondary)',
            }}
          >
            <div>時間（含延誤校正）</div>
            <div>🎉 球場活動主流程</div>
            <div>🛠️ 工作組執勤重點</div>
          </div>
          {plan.schedule.map((blk) => (
            <div key={blk.id} className="ev-dual-grid">
              <div className="tabular" style={{ fontWeight: 700, fontSize: 13.5 }}>
                <Clock
                  size={12}
                  style={{ verticalAlign: '-1px', marginRight: 4 }}
                />
                {shiftClock(blk.time)}
                {blk.end ? ` – ${shiftClock(blk.end)}` : ''}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 4 }}>
                  {blk.title}
                </div>
                <ul
                  className="muted"
                  style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}
                >
                  {blk.activityItems.map((it, idx) => (
                    <li key={idx}>{it}</li>
                  ))}
                </ul>
              </div>
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  padding: '9px 12px',
                  borderRadius: 10,
                  fontSize: 12.5,
                }}
              >
                <ul style={{ margin: 0, paddingLeft: 16 }}>
                  {blk.crewItems.map((it, idx) => (
                    <li key={idx} style={{ marginBottom: 3 }}>
                      {it}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 5. EvRules — Phase Alcohol Rules & Venue Rules */}
      {subTab === 'rules' && (
        <div className="page-stack" style={{ gap: 16 }}>
          <div className="grid-2">
            {plan.phases.map((ph) => (
              <div key={ph.id} className="apple-card apple-card-compact">
                <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>
                  {ph.icon} {ph.name}
                </div>
                <div className="apple-badge badge-blue" style={{ marginBottom: 8 }}>
                  計分：{ph.scoring}
                </div>
                <div style={{ fontSize: 13.5, marginBottom: 6 }}>
                  <strong>失誤微醺規則：</strong>
                  {ph.faultRule}
                </div>
                <div style={{ fontSize: 13.5 }}>
                  <strong>單場落敗懲罰：</strong>
                  {ph.loserPenalty}
                </div>
              </div>
            ))}
          </div>

          <div className="grid-3">
            {plan.rules.map((rc) => (
              <div key={rc.id} className="apple-card apple-card-compact">
                <div style={{ fontSize: 15.5, fontWeight: 700, marginBottom: 6 }}>
                  {rc.icon} {rc.title}
                </div>
                <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
                  {rc.text}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. EvChecklist */}
      {subTab === 'checklist' && (
        <section className="apple-card" aria-label="行前與進場準備檢核清單">
          <div className="apple-card-title">
            <span>
              VolleyZone 9 小時酒精排球必備檢核表（已完成 {checklistDoneCount} /{' '}
              {plan.checklist.length}）
            </span>
          </div>

          <div className="page-stack" style={{ gap: 8 }}>
            {plan.checklist.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleEventChecklist(item.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '12px 15px',
                  borderRadius: 12,
                  border: '0.5px solid var(--separator)',
                  background: item.done
                    ? 'var(--apple-green-tint)'
                    : 'var(--bg-subtle)',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <div className="flex-row" style={{ gap: 10 }}>
                  {item.done ? (
                    <CheckSquare
                      size={18}
                      style={{ color: 'var(--apple-green-text)' }}
                    />
                  ) : (
                    <Square size={18} className="muted" />
                  )}
                  <div>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 14,
                        textDecoration: item.done ? 'line-through' : 'none',
                      }}
                    >
                      {item.text}
                    </div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      分類：{item.group}
                    </div>
                  </div>
                </div>
                <span
                  className={`apple-badge ${
                    item.done ? 'badge-green' : 'badge-orange'
                  }`}
                >
                  {item.done ? '已備妥' : '待準備'}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
