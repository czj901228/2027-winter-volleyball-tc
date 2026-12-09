import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Flame,
  Hand,
  MonitorPlay,
  Plus,
  ShieldAlert,
  Square,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useTrip } from '../../context/useTrip';
import type { EventScheduleBlock } from '../../types/trip';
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
    pendingChecklistCount,
    openCourtMode,
    setActiveTab,
    setFocusedSessionId,
    updateEventPlan,
    updateEventTeamMeta,
    addEventPhase,
    updateEventPhase,
    deleteEventPhase,
    addEventScheduleBlock,
    updateEventScheduleBlock,
    deleteEventScheduleBlock,
    reorderEventScheduleBlock,
    addEventCrewGroup,
    updateEventCrewGroup,
    deleteEventCrewGroup,
    addEventRuleCard,
    updateEventRuleCard,
    deleteEventRuleCard,
    toggleEventChecklist,
    updateChecklistItem,
    requestClaimChecklistItem,
    cancelChecklistClaimRequest,
    approveChecklistClaim,
    rejectChecklistClaim,
    removeChecklistClaimer,
    proposeChecklistItem,
    approveChecklistItem,
    deleteChecklistItem,
    adjustEventDelay,
    showToast,
  } = useTrip();

  const [subTab, setSubTab] = useState<EventSubTab>('now');
  const [selectedRound, setSelectedRound] = useState<string>('R1');
  const [editMode, setEditMode] = useState(false);

  // Checklist claim & proposal form state
  const [checklistActorDraft, setChecklistActorDraft] = useState<string>('');
  const [claimNoteByItem, setClaimNoteByItem] = useState<Record<string, string>>(
    {},
  );
  const [newGearGroup, setNewGearGroup] = useState<string>(
    '場地防護必備（VolleyZone 規範）',
  );
  const [newGearText, setNewGearText] = useState<string>('');
  const [newGearAlsoClaim, setNewGearAlsoClaim] = useState<boolean>(true);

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
  const isEditing = isAdmin && editMode;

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

  const approvedChecklist = plan.checklist.filter(
    (c) => c.approvalStatus !== 'pending',
  );
  const checklistDoneCount = approvedChecklist.filter((c) => c.done).length;
  const effectiveChecklistActor =
    checklistActorDraft || whoAmIId || state.members[0]?.id || 'm01';

  const handleProposeGear = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGearText.trim()) return;
    proposeChecklistItem({
      group: newGearGroup,
      text: newGearText.trim(),
      proposedByMemberId: effectiveChecklistActor,
      alsoClaim: newGearAlsoClaim,
    });
    setNewGearText('');
  };

  return (
    <div className="page-stack">
      {/* Event Header */}
      <div className="section-header">
        <div>
          <div className="flex-row" style={{ gap: 8, marginBottom: 4 }}>
            <span className="apple-badge badge-orange">
              🍻 主題企劃戰情室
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
              className={`btn-apple ${
                isEditing ? 'btn-primary' : 'btn-tinted'
              }`}
              onClick={() => setEditMode((v) => !v)}
            >
              {isEditing ? (
                <>
                  <Check size={15} /> 完成企劃編輯
                </>
              ) : (
                <>
                  <Edit3 size={15} /> 開啟企劃編輯模式
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Admin Full Plan Header Editor */}
      {isEditing && (
        <section
          className="apple-card apple-card-compact"
          style={{ border: '1px solid rgba(0, 122, 255, 0.3)' }}
        >
          <div className="flex-between" style={{ marginBottom: 10 }}>
            <strong style={{ fontSize: 14, color: 'var(--apple-blue)' }}>
              ✏️ 企劃編輯模式已開啟 — 下方所有分頁（酒隊主題、工作組、雙欄流程、階段酒規、場規、準備清單）皆可直接新增／編輯／刪除
            </strong>
            <button
              type="button"
              className="btn-apple btn-secondary btn-sm"
              onClick={() => setEditMode(false)}
            >
              <X size={13} /> 收合編輯
            </button>
          </div>
          <div className="grid-3" style={{ marginBottom: 10 }}>
            <div className="apple-field">
              <label className="apple-label">活動企劃主標題</label>
              <input
                className="apple-input"
                value={plan.title}
                onChange={(e) => updateEventPlan({ title: e.target.value })}
              />
            </div>
            <div className="apple-field">
              <label className="apple-label">活動日期</label>
              <input
                className="apple-input tabular"
                value={plan.date}
                onChange={(e) => updateEventPlan({ date: e.target.value })}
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
              label: `✅ 準備清單 (${checklistDoneCount}/${approvedChecklist.length})`,
              badge: pendingChecklistCount > 0 ? `待審 ${pendingChecklistCount}` : undefined,
            },
          ] as Array<{ id: EventSubTab; label: string; badge?: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`apple-segment-btn ${subTab === tab.id ? 'active' : ''}`}
            onClick={() => setSubTab(tab.id)}
          >
            {tab.label}
            {tab.badge && (
              <span
                className="apple-badge badge-orange tabular"
                style={{ marginLeft: 5, padding: '1px 6px', fontSize: 10.5 }}
              >
                {tab.badge}
              </span>
            )}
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
            <div
              className="flex-between"
              style={{ marginBottom: 14, alignItems: 'flex-start', gap: 10 }}
            >
              <strong style={{ fontSize: 16 }}>
                各輪酒隊隊名、主題與 7v7 名單（與排球分隊即時同步）
              </strong>
              <div
                className="apple-segmented"
                style={{ flexWrap: 'wrap', maxWidth: '100%' }}
              >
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
                const captainName = meta.captainId
                  ? memberMap.get(meta.captainId)?.name
                  : undefined;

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
                        {captainName ? ` · 隊長：${captainName}` : ''}
                      </div>
                    </div>

                    {(isEditing || canControlLive) && (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <input
                          aria-label={`編輯 ${selectedRound} ${tk}隊名稱`}
                          className="apple-input"
                          style={{ fontSize: 12.5, padding: '5px 8px' }}
                          value={meta.customName}
                          onChange={(e) =>
                            updateEventTeamMeta(selectedRound, tk, {
                              customName: e.target.value,
                            })
                          }
                          placeholder="自訂趣味酒隊名稱"
                        />
                        {isEditing && (
                          <>
                            <input
                              aria-label={`編輯 ${selectedRound} ${tk}隊口號`}
                              className="apple-input"
                              style={{ fontSize: 12.5, padding: '5px 8px' }}
                              value={meta.theme}
                              onChange={(e) =>
                                updateEventTeamMeta(selectedRound, tk, {
                                  theme: e.target.value,
                                })
                              }
                              placeholder="隊伍主題或酒規口號"
                            />
                            <select
                              aria-label={`指定 ${selectedRound} ${tk}隊隊長`}
                              className="apple-select"
                              style={{ fontSize: 12, padding: '4px 8px' }}
                              value={meta.captainId ?? ''}
                              onChange={(e) =>
                                updateEventTeamMeta(selectedRound, tk, {
                                  captainId: e.target.value || null,
                                })
                              }
                            >
                              <option value="">隊長：未指定</option>
                              {ids.map((id) => (
                                <option key={id} value={id}>
                                  隊長：{memberMap.get(id)?.name ?? id}
                                </option>
                              ))}
                            </select>
                          </>
                        )}
                      </div>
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
                            {meta.captainId === id ? '👑 ' : ''}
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
                <span>現場工作組編制（共 {plan.crewGroups.length} 組）</span>
              </span>
              {isEditing && (
                <button
                  type="button"
                  className="btn-apple btn-primary btn-sm"
                  onClick={addEventCrewGroup}
                >
                  <Plus size={13} /> 新增工作組
                </button>
              )}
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
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {isEditing ? (
                    <>
                      <div className="flex-between" style={{ gap: 6 }}>
                        <div className="flex-row" style={{ gap: 6, flex: 1 }}>
                          <input
                            aria-label="工作組圖示"
                            className="apple-input"
                            style={{ width: 46, textAlign: 'center', padding: '4px' }}
                            value={cg.icon}
                            onChange={(e) =>
                              updateEventCrewGroup(cg.id, {
                                icon: e.target.value,
                              })
                            }
                          />
                          <input
                            aria-label="工作組名稱"
                            className="apple-input"
                            style={{ fontWeight: 700, padding: '4px 8px' }}
                            value={cg.name}
                            onChange={(e) =>
                              updateEventCrewGroup(cg.id, {
                                name: e.target.value,
                              })
                            }
                          />
                        </div>
                        <button
                          type="button"
                          className="btn-apple btn-danger-tinted btn-sm"
                          onClick={() => deleteEventCrewGroup(cg.id)}
                          title="刪除此工作組"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>

                      <input
                        aria-label="工作組職責摘要"
                        className="apple-input"
                        style={{ fontSize: 12.5, padding: '5px 8px' }}
                        value={cg.duty}
                        onChange={(e) =>
                          updateEventCrewGroup(cg.id, { duty: e.target.value })
                        }
                        placeholder="職責摘要"
                      />

                      <div className="apple-field">
                        <span className="apple-label">組長</span>
                        <div className="flex-row" style={{ gap: 4, flexWrap: 'wrap' }}>
                          {cg.leadIds.map((id) => (
                            <span key={id} className="apple-badge badge-orange">
                              {memberMap.get(id)?.name ?? id}
                              <button
                                type="button"
                                style={{
                                  border: 'none',
                                  background: 'none',
                                  cursor: 'pointer',
                                  marginLeft: 4,
                                  color: 'inherit',
                                }}
                                onClick={() =>
                                  updateEventCrewGroup(cg.id, {
                                    leadIds: cg.leadIds.filter((x) => x !== id),
                                  })
                                }
                              >
                                ×
                              </button>
                            </span>
                          ))}
                          <select
                            aria-label="新增組長"
                            className="apple-select"
                            style={{ width: 'auto', fontSize: 11.5, padding: '2px 6px' }}
                            value=""
                            onChange={(e) => {
                              if (
                                e.target.value &&
                                !cg.leadIds.includes(e.target.value)
                              ) {
                                updateEventCrewGroup(cg.id, {
                                  leadIds: [...cg.leadIds, e.target.value],
                                });
                              }
                            }}
                          >
                            <option value="">+ 組長…</option>
                            {state.members
                              .filter((m) => !cg.leadIds.includes(m.id))
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>

                      <div className="apple-field">
                        <span className="apple-label">組員</span>
                        <div className="flex-row" style={{ gap: 4, flexWrap: 'wrap' }}>
                          {cg.memberIds.map((id) => (
                            <span key={id} className="apple-badge badge-blue">
                              {memberMap.get(id)?.name ?? id}
                              <button
                                type="button"
                                style={{
                                  border: 'none',
                                  background: 'none',
                                  cursor: 'pointer',
                                  marginLeft: 4,
                                  color: 'inherit',
                                }}
                                onClick={() =>
                                  updateEventCrewGroup(cg.id, {
                                    memberIds: cg.memberIds.filter(
                                      (x) => x !== id,
                                    ),
                                  })
                                }
                              >
                                ×
                              </button>
                            </span>
                          ))}
                          <select
                            aria-label="新增組員"
                            className="apple-select"
                            style={{ width: 'auto', fontSize: 11.5, padding: '2px 6px' }}
                            value=""
                            onChange={(e) => {
                              if (
                                e.target.value &&
                                !cg.memberIds.includes(e.target.value)
                              ) {
                                updateEventCrewGroup(cg.id, {
                                  memberIds: [...cg.memberIds, e.target.value],
                                });
                              }
                            }}
                          >
                            <option value="">+ 組員…</option>
                            {state.members
                              .filter((m) => !cg.memberIds.includes(m.id))
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>

                      <div className="apple-field">
                        <span className="apple-label">任務清單（每行一項）</span>
                        <textarea
                          className="apple-input"
                          rows={4}
                          style={{ fontSize: 12, lineHeight: 1.45 }}
                          value={cg.tasks.join('\n')}
                          onChange={(e) =>
                            updateEventCrewGroup(cg.id, {
                              tasks: e.target.value.split('\n'),
                            })
                          }
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ fontSize: 16, fontWeight: 700 }}>
                        {cg.icon} {cg.name}
                      </div>
                      <div className="muted" style={{ fontSize: 12.5 }}>
                        {cg.duty}
                      </div>
                      <div className="flex-row" style={{ gap: 5 }}>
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
                        {cg.tasks
                          .filter((t) => t.trim())
                          .map((t, i) => (
                            <li key={i}>{t}</li>
                          ))}
                      </ul>
                    </>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 4. EvSchedule — Dual Column Activity vs Crew Flow */}
      {subTab === 'schedule' && (
        <div className="page-stack" style={{ gap: 12 }}>
          {isEditing && (
            <div className="flex-between">
              <span className="muted" style={{ fontSize: 12.5 }}>
                可直接修改每個時段的時間、標題、活動項目與工作組執勤（每行一項）
              </span>
              <button
                type="button"
                className="btn-apple btn-primary btn-sm"
                onClick={addEventScheduleBlock}
              >
                <Plus size={13} /> 新增流程時段
              </button>
            </div>
          )}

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
            {plan.schedule.map((blk, blkIdx) => (
              <div key={blk.id} className="ev-dual-grid">
                {isEditing ? (
                  <>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div className="flex-row" style={{ gap: 4 }}>
                        <input
                          aria-label="開始時間"
                          className="apple-input tabular"
                          style={{ width: 72, padding: '4px 6px', fontSize: 12 }}
                          value={blk.time}
                          onChange={(e) =>
                            updateEventScheduleBlock(blk.id, {
                              time: e.target.value,
                            })
                          }
                          placeholder="15:30"
                        />
                        <span>–</span>
                        <input
                          aria-label="結束時間"
                          className="apple-input tabular"
                          style={{ width: 72, padding: '4px 6px', fontSize: 12 }}
                          value={blk.end ?? ''}
                          onChange={(e) =>
                            updateEventScheduleBlock(blk.id, {
                              end: e.target.value,
                            })
                          }
                          placeholder="16:00"
                        />
                      </div>
                      <select
                        aria-label="時段類型"
                        className="apple-select"
                        style={{ fontSize: 11.5, padding: '3px 6px' }}
                        value={blk.kind}
                        onChange={(e) =>
                          updateEventScheduleBlock(blk.id, {
                            kind: e.target.value as EventScheduleBlock['kind'],
                          })
                        }
                      >
                        <option value="prep">前置進場 (prep)</option>
                        <option value="game">正式比賽 (game)</option>
                        <option value="break">中場休息 (break)</option>
                        <option value="cleanup">收尾場復 (cleanup)</option>
                      </select>
                      <div className="flex-row" style={{ gap: 4 }}>
                        <button
                          type="button"
                          className="btn-apple btn-secondary btn-sm"
                          disabled={blkIdx === 0}
                          onClick={() => reorderEventScheduleBlock(blk.id, 'up')}
                          title="上移"
                        >
                          <ArrowUp size={11} />
                        </button>
                        <button
                          type="button"
                          className="btn-apple btn-secondary btn-sm"
                          disabled={blkIdx === plan.schedule.length - 1}
                          onClick={() =>
                            reorderEventScheduleBlock(blk.id, 'down')
                          }
                          title="下移"
                        >
                          <ArrowDown size={11} />
                        </button>
                        <button
                          type="button"
                          className="btn-apple btn-danger-tinted btn-sm"
                          onClick={() => deleteEventScheduleBlock(blk.id)}
                          title="刪除此時段"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <input
                        aria-label="時段標題"
                        className="apple-input"
                        style={{ fontWeight: 700, padding: '5px 8px' }}
                        value={blk.title}
                        onChange={(e) =>
                          updateEventScheduleBlock(blk.id, {
                            title: e.target.value,
                          })
                        }
                        placeholder="流程標題"
                      />
                      <textarea
                        aria-label="活動項目"
                        className="apple-input"
                        rows={3}
                        style={{ fontSize: 12, lineHeight: 1.45 }}
                        value={blk.activityItems.join('\n')}
                        onChange={(e) =>
                          updateEventScheduleBlock(blk.id, {
                            activityItems: e.target.value.split('\n'),
                          })
                        }
                        placeholder="活動細項（每行一項）"
                      />
                    </div>

                    <div>
                      <textarea
                        aria-label="工作組執勤項目"
                        className="apple-input"
                        rows={4}
                        style={{ fontSize: 12, lineHeight: 1.45 }}
                        value={blk.crewItems.join('\n')}
                        onChange={(e) =>
                          updateEventScheduleBlock(blk.id, {
                            crewItems: e.target.value.split('\n'),
                          })
                        }
                        placeholder="工作組執勤重點（每行一項）"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div
                      className="tabular"
                      style={{ fontWeight: 700, fontSize: 13.5 }}
                    >
                      <Clock
                        size={12}
                        style={{ verticalAlign: '-1px', marginRight: 4 }}
                      />
                      {shiftClock(blk.time)}
                      {blk.end ? ` – ${shiftClock(blk.end)}` : ''}
                    </div>
                    <div>
                      <div
                        style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 4 }}
                      >
                        {blk.title}
                      </div>
                      <ul
                        className="muted"
                        style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}
                      >
                        {blk.activityItems
                          .filter((it) => it.trim())
                          .map((it, idx) => (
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
                        {blk.crewItems
                          .filter((it) => it.trim())
                          .map((it, idx) => (
                            <li key={idx} style={{ marginBottom: 3 }}>
                              {it}
                            </li>
                          ))}
                      </ul>
                    </div>
                  </>
                )}
              </div>
            ))}
          </section>
        </div>
      )}

      {/* 5. EvRules — Phase Alcohol Rules & Venue Rules */}
      {subTab === 'rules' && (
        <div className="page-stack" style={{ gap: 16 }}>
          {isEditing && (
            <div className="flex-between">
              <strong style={{ fontSize: 14 }}>階段酒規卡片</strong>
              <button
                type="button"
                className="btn-apple btn-primary btn-sm"
                onClick={addEventPhase}
              >
                <Plus size={13} /> 新增階段酒規
              </button>
            </div>
          )}
          <div className="grid-2">
            {plan.phases.map((ph) => (
              <div key={ph.id} className="apple-card apple-card-compact">
                {isEditing ? (
                  <div className="page-stack" style={{ gap: 8 }}>
                    <div className="flex-between" style={{ gap: 6 }}>
                      <div className="flex-row" style={{ gap: 6, flex: 1 }}>
                        <input
                          aria-label="階段圖示"
                          className="apple-input"
                          style={{ width: 46, textAlign: 'center', padding: '4px' }}
                          value={ph.icon}
                          onChange={(e) =>
                            updateEventPhase(ph.id, { icon: e.target.value })
                          }
                        />
                        <input
                          aria-label="階段名稱"
                          className="apple-input"
                          style={{ fontWeight: 700, padding: '4px 8px' }}
                          value={ph.name}
                          onChange={(e) =>
                            updateEventPhase(ph.id, { name: e.target.value })
                          }
                        />
                      </div>
                      <button
                        type="button"
                        className="btn-apple btn-danger-tinted btn-sm"
                        onClick={() => deleteEventPhase(ph.id)}
                        title="刪除此階段"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <input
                      aria-label="計分方式"
                      className="apple-input"
                      style={{ fontSize: 12.5 }}
                      value={ph.scoring}
                      onChange={(e) =>
                        updateEventPhase(ph.id, { scoring: e.target.value })
                      }
                      placeholder="計分規則"
                    />
                    <textarea
                      aria-label="失誤微醺規則"
                      className="apple-input"
                      rows={2}
                      style={{ fontSize: 12.5 }}
                      value={ph.faultRule}
                      onChange={(e) =>
                        updateEventPhase(ph.id, { faultRule: e.target.value })
                      }
                      placeholder="失誤微醺規則"
                    />
                    <textarea
                      aria-label="單場落敗懲罰"
                      className="apple-input"
                      rows={2}
                      style={{ fontSize: 12.5 }}
                      value={ph.loserPenalty}
                      onChange={(e) =>
                        updateEventPhase(ph.id, {
                          loserPenalty: e.target.value,
                        })
                      }
                      placeholder="單場落敗懲罰"
                    />
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>
                      {ph.icon} {ph.name}
                    </div>
                    <div
                      className="apple-badge badge-blue"
                      style={{ marginBottom: 8 }}
                    >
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
                  </>
                )}
              </div>
            ))}
          </div>

          {isEditing && (
            <div className="flex-between">
              <strong style={{ fontSize: 14 }}>場館與安全規則卡片</strong>
              <button
                type="button"
                className="btn-apple btn-primary btn-sm"
                onClick={addEventRuleCard}
              >
                <Plus size={13} /> 新增規則卡片
              </button>
            </div>
          )}
          <div className="grid-3">
            {plan.rules.map((rc) => (
              <div key={rc.id} className="apple-card apple-card-compact">
                {isEditing ? (
                  <div className="page-stack" style={{ gap: 8 }}>
                    <div className="flex-between" style={{ gap: 6 }}>
                      <div className="flex-row" style={{ gap: 6, flex: 1 }}>
                        <input
                          aria-label="規則圖示"
                          className="apple-input"
                          style={{ width: 46, textAlign: 'center', padding: '4px' }}
                          value={rc.icon}
                          onChange={(e) =>
                            updateEventRuleCard(rc.id, { icon: e.target.value })
                          }
                        />
                        <input
                          aria-label="規則標題"
                          className="apple-input"
                          style={{ fontWeight: 700, padding: '4px 8px' }}
                          value={rc.title}
                          onChange={(e) =>
                            updateEventRuleCard(rc.id, { title: e.target.value })
                          }
                        />
                      </div>
                      <button
                        type="button"
                        className="btn-apple btn-danger-tinted btn-sm"
                        onClick={() => deleteEventRuleCard(rc.id)}
                        title="刪除此規則卡"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <textarea
                      aria-label="規則內文"
                      className="apple-input"
                      rows={3}
                      style={{ fontSize: 12.5 }}
                      value={rc.text}
                      onChange={(e) =>
                        updateEventRuleCard(rc.id, { text: e.target.value })
                      }
                    />
                  </div>
                ) : (
                  <>
                    <div
                      style={{ fontSize: 15.5, fontWeight: 700, marginBottom: 6 }}
                    >
                      {rc.icon} {rc.title}
                    </div>
                    <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
                      {rc.text}
                    </p>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. EvChecklist — Claiming, New Gear Proposals & Admin Approval */}
      {subTab === 'checklist' && (
        <div className="page-stack" style={{ gap: 14 }}>
          {/* Cardboard + Trash Bag Essential Reminder */}
          <div className="apple-callout callout-orange">
            <ShieldAlert
              size={20}
              style={{ color: 'var(--apple-orange-text)', flexShrink: 0 }}
            />
            <div>
              <strong>📦 場地防護雙必備提醒：</strong>
              除了「特大號黑色厚垃圾袋」之外，底層也必須鋪設「大型厚紙箱（拆開攤平）」，請大家踴躍認領攜帶紙箱與防護物資！
            </div>
          </div>

          {isAdmin && pendingChecklistCount > 0 && (
            <div className="apple-callout callout-blue" style={{ fontSize: 13 }}>
              🔔 目前有 <strong>{pendingChecklistCount}</strong>{' '}
              筆裝備認領或新增裝備提議待管理員審核，請於下方項目點選「核准」或「婉拒」。
            </div>
          )}

          {/* Propose / Add New Equipment Form */}
          <section className="apple-card" aria-label="新增或提議準備裝備">
            <div className="apple-card-title">
              <span>
                {isAdmin
                  ? '新增準備清單裝備（管理員直接上架）'
                  : '提議新增裝備（送出後由管理員審核上架）'}
              </span>
              {!isAdmin && (
                <div className="flex-row" style={{ gap: 6 }}>
                  <span className="muted" style={{ fontSize: 12 }}>
                    我是：
                  </span>
                  <select
                    aria-label="選擇認領或提議裝備的成員"
                    className="apple-select"
                    style={{ width: 'auto', fontSize: 12, padding: '3px 8px' }}
                    value={effectiveChecklistActor}
                    onChange={(e) => setChecklistActorDraft(e.target.value)}
                  >
                    {state.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <form
              onSubmit={handleProposeGear}
              className="page-stack"
              style={{ gap: 10 }}
            >
              <div className="grid-3">
                <div className="apple-field">
                  <label className="apple-label" htmlFor="gear-group-select">
                    裝備分類
                  </label>
                  <select
                    id="gear-group-select"
                    className="apple-select"
                    value={newGearGroup}
                    onChange={(e) => setNewGearGroup(e.target.value)}
                  >
                    <option value="場地防護必備（VolleyZone 規範）">
                      場地防護必備（紙箱／垃圾袋）
                    </option>
                    <option value="酒水補給與派對器材">
                      酒水補給與派對器材
                    </option>
                    <option value="排球與戰情設備">排球與戰情設備</option>
                    <option value="運動防護">運動防護</option>
                    <option value="團員補充裝備">團員補充裝備</option>
                  </select>
                </div>

                <div className="apple-field" style={{ gridColumn: 'span 2' }}>
                  <label className="apple-label" htmlFor="gear-text-input">
                    裝備名稱與數量說明
                  </label>
                  <input
                    id="gear-text-input"
                    required
                    className="apple-input"
                    placeholder="例：備用大型厚紙箱 5 個、封箱膠帶 2 卷、大保冷袋"
                    value={newGearText}
                    onChange={(e) => setNewGearText(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex-between">
                <label className="flex-row" style={{ fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={newGearAlsoClaim}
                    onChange={(e) => setNewGearAlsoClaim(e.target.checked)}
                  />
                  我同時認領攜帶此項裝備
                </label>

                <button type="submit" className="btn-apple btn-primary btn-sm">
                  <Plus size={14} />{' '}
                  {isAdmin ? '直接新增裝備' : '送出裝備提議（待審核）'}
                </button>
              </div>
            </form>
          </section>

          {/* Checklist Items */}
          <section className="apple-card" aria-label="行前與進場準備檢核清單">
            <div className="apple-card-title">
              <span>
                VolleyZone 9 小時酒精排球必備檢核表（已備妥 {checklistDoneCount}{' '}
                / {approvedChecklist.length}）
              </span>
              {!isAdmin && (
                <span className="muted" style={{ fontSize: 12 }}>
                  可點「我來帶」認領裝備（管理員審核後生效）
                </span>
              )}
            </div>

            <div className="page-stack" style={{ gap: 10 }}>
              {plan.checklist.map((item) => {
                const isPendingItem = item.approvalStatus === 'pending';
                const claimers = item.claimedByMemberIds ?? [];
                const pendingClaims = item.pendingClaims ?? [];
                const alreadyClaimed = claimers.includes(
                  effectiveChecklistActor,
                );
                const alreadyPendingClaim = pendingClaims.some(
                  (p) => p.memberId === effectiveChecklistActor,
                );
                const proposerName = item.proposedByMemberId
                  ? memberMap.get(item.proposedByMemberId)?.name
                  : undefined;

                return (
                  <div
                    key={item.id}
                    style={{
                      padding: '13px 15px',
                      borderRadius: 14,
                      border: isPendingItem
                        ? '1px solid var(--apple-orange)'
                        : item.done
                          ? '1px solid rgba(52, 199, 89, 0.35)'
                          : '0.5px solid var(--separator)',
                      background: isPendingItem
                        ? 'var(--apple-orange-tint)'
                        : item.done
                          ? 'var(--apple-green-tint)'
                          : 'var(--bg-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div className="flex-between" style={{ gap: 10 }}>
                      <div className="flex-row" style={{ gap: 10, flex: 1 }}>
                        {isAdmin && !isPendingItem ? (
                          <button
                            type="button"
                            onClick={() => toggleEventChecklist(item.id)}
                            aria-label={`切換「${item.text}」備妥狀態`}
                            style={{
                              border: 'none',
                              background: 'none',
                              cursor: 'pointer',
                              padding: 0,
                              display: 'flex',
                            }}
                          >
                            {item.done ? (
                              <CheckSquare
                                size={19}
                                style={{ color: 'var(--apple-green-text)' }}
                              />
                            ) : (
                              <Square size={19} className="muted" />
                            )}
                          </button>
                        ) : item.done ? (
                          <CheckSquare
                            size={19}
                            style={{ color: 'var(--apple-green-text)' }}
                          />
                        ) : (
                          <Square size={19} className="muted" />
                        )}

                        {isEditing && !isPendingItem ? (
                          <div className="grid-2" style={{ flex: 1, gap: 6 }}>
                            <input
                              aria-label="裝備名稱"
                              className="apple-input"
                              style={{ fontSize: 13, padding: '4px 8px' }}
                              value={item.text}
                              onChange={(e) =>
                                updateChecklistItem(item.id, {
                                  text: e.target.value,
                                })
                              }
                            />
                            <input
                              aria-label="裝備分類"
                              className="apple-input"
                              style={{ fontSize: 12, padding: '4px 8px' }}
                              value={item.group}
                              onChange={(e) =>
                                updateChecklistItem(item.id, {
                                  group: e.target.value,
                                })
                              }
                            />
                          </div>
                        ) : (
                          <div>
                            <div
                              style={{
                                fontWeight: 600,
                                fontSize: 14,
                                textDecoration: item.done
                                  ? 'line-through'
                                  : 'none',
                              }}
                            >
                              {item.text}
                            </div>
                            <div className="muted" style={{ fontSize: 12 }}>
                              分類：{item.group}
                              {proposerName ? ` · 提議人：${proposerName}` : ''}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex-row" style={{ gap: 6, flexShrink: 0 }}>
                        {isPendingItem ? (
                          <>
                            <span className="apple-badge badge-orange">
                              ⏳ 新裝備待審核
                            </span>
                            {isAdmin && (
                              <button
                                type="button"
                                className="btn-apple btn-sm"
                                style={{
                                  background: 'var(--apple-green)',
                                  color: '#fff',
                                }}
                                onClick={() => approveChecklistItem(item.id)}
                              >
                                <Check size={12} /> 核准上架
                              </button>
                            )}
                            {(isAdmin ||
                              item.proposedByMemberId === whoAmIId ||
                              item.proposedByMemberId ===
                                effectiveChecklistActor) && (
                              <button
                                type="button"
                                className="btn-apple btn-danger-tinted btn-sm"
                                onClick={() => deleteChecklistItem(item.id)}
                              >
                                {isAdmin ? '退回刪除' : '撤回'}
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <span
                              className={`apple-badge ${
                                item.done ? 'badge-green' : 'badge-orange'
                              }`}
                            >
                              {item.done ? '已備妥' : '待準備'}
                            </span>
                            {isAdmin && (
                              <button
                                type="button"
                                className="apple-icon-btn"
                                style={{ width: 26, height: 26 }}
                                title="刪除此項目"
                                onClick={() => deleteChecklistItem(item.id)}
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Approved Claimers & Claim Controls */}
                    {!isPendingItem && (
                      <div
                        className="flex-between"
                        style={{
                          paddingTop: 6,
                          borderTop: '0.5px solid var(--separator)',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div className="flex-row" style={{ gap: 6 }}>
                          <span className="muted" style={{ fontSize: 12 }}>
                            攜帶負責人：
                          </span>
                          {claimers.length === 0 ? (
                            <span className="muted" style={{ fontSize: 12 }}>
                              尚無人認領
                            </span>
                          ) : (
                            claimers.map((mid) => (
                              <span
                                key={mid}
                                className={`apple-badge ${
                                  mid === whoAmIId ? 'badge-blue' : 'badge-green'
                                }`}
                              >
                                🙋 {memberMap.get(mid)?.name ?? mid}
                                {isAdmin && (
                                  <button
                                    type="button"
                                    style={{
                                      border: 'none',
                                      background: 'none',
                                      cursor: 'pointer',
                                      marginLeft: 4,
                                      color: 'inherit',
                                    }}
                                    onClick={() =>
                                      removeChecklistClaimer(item.id, mid)
                                    }
                                  >
                                    ×
                                  </button>
                                )}
                              </span>
                            ))
                          )}
                        </div>

                        {isAdmin ? (
                          <select
                            aria-label="直接指派攜帶人"
                            className="apple-select"
                            style={{
                              width: 'auto',
                              fontSize: 12,
                              padding: '2px 7px',
                            }}
                            value=""
                            onChange={(e) => {
                              if (e.target.value) {
                                requestClaimChecklistItem(
                                  item.id,
                                  e.target.value,
                                );
                              }
                            }}
                          >
                            <option value="">+ 直接指派攜帶人…</option>
                            {state.members
                              .filter((m) => !claimers.includes(m.id))
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                          </select>
                        ) : (
                          !alreadyClaimed &&
                          !alreadyPendingClaim && (
                            <div className="flex-row" style={{ gap: 6 }}>
                              <input
                                aria-label="認領備註（選填）"
                                className="apple-input"
                                style={{
                                  width: 150,
                                  fontSize: 12,
                                  padding: '3px 8px',
                                }}
                                placeholder="備註（例：可帶 4 個）"
                                value={claimNoteByItem[item.id] ?? ''}
                                onChange={(e) =>
                                  setClaimNoteByItem({
                                    ...claimNoteByItem,
                                    [item.id]: e.target.value,
                                  })
                                }
                              />
                              <button
                                type="button"
                                className="btn-apple btn-tinted btn-sm"
                                onClick={() => {
                                  requestClaimChecklistItem(
                                    item.id,
                                    effectiveChecklistActor,
                                    claimNoteByItem[item.id] ?? '',
                                  );
                                  setClaimNoteByItem({
                                    ...claimNoteByItem,
                                    [item.id]: '',
                                  });
                                }}
                              >
                                <Hand size={12} /> 我來帶
                              </button>
                            </div>
                          )
                        )}
                      </div>
                    )}

                    {/* Pending Claims on Approved Items */}
                    {!isPendingItem && pendingClaims.length > 0 && (
                      <div
                        className="flex-row"
                        style={{
                          gap: 6,
                          paddingTop: 6,
                          borderTop: '0.5px dashed var(--separator)',
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: 'var(--apple-orange-text)',
                          }}
                        >
                          ⏳ 待審核認領：
                        </span>
                        {pendingClaims.map((req) => {
                          const reqName =
                            memberMap.get(req.memberId)?.name ?? req.memberId;
                          return (
                            <span
                              key={req.id}
                              className="apple-badge badge-orange"
                              style={{ gap: 6, padding: '4px 9px' }}
                            >
                              <span>
                                {reqName}
                                {req.note ? `（${req.note}）` : ''}
                              </span>
                              {isAdmin ? (
                                <>
                                  <button
                                    type="button"
                                    className="btn-apple btn-sm"
                                    style={{
                                      padding: '1px 7px',
                                      fontSize: 11,
                                      background: 'var(--apple-green)',
                                      color: '#fff',
                                    }}
                                    onClick={() =>
                                      approveChecklistClaim(item.id, req.id)
                                    }
                                  >
                                    <Check size={11} /> 核准
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-apple btn-sm"
                                    style={{
                                      padding: '1px 7px',
                                      fontSize: 11,
                                      background: 'rgba(255,59,48,0.18)',
                                      color: 'var(--apple-red-text)',
                                    }}
                                    onClick={() =>
                                      rejectChecklistClaim(item.id, req.id)
                                    }
                                  >
                                    婉拒
                                  </button>
                                </>
                              ) : (
                                (req.memberId === whoAmIId ||
                                  req.memberId === effectiveChecklistActor) && (
                                  <button
                                    type="button"
                                    style={{
                                      border: 'none',
                                      background: 'none',
                                      cursor: 'pointer',
                                      fontSize: 11,
                                      textDecoration: 'underline',
                                      color: 'inherit',
                                      padding: 0,
                                    }}
                                    onClick={() =>
                                      cancelChecklistClaimRequest(
                                        item.id,
                                        req.id,
                                      )
                                    }
                                  >
                                    取消
                                  </button>
                                )
                              )}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
