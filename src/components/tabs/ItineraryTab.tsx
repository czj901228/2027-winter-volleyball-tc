import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Car,
  Check,
  Download,
  Edit3,
  Flame,
  MapPin,
  MonitorPlay,
  Navigation,
  Plus,
  SlidersHorizontal,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useTrip } from '../../context/useTrip';
import type { CarLeg } from '../../types/trip';
import {
  buildGoogleCalendarUrl,
  buildItineraryEvents,
  type CalendarEventSpec,
  downloadAllEventsICS,
} from '../../utils/calendarExport';
import { calculateCarRouteSchedule } from '../../utils/carpoolRouteEngine';
import {
  estimateSessionSchedule,
  getRoundKeys,
} from '../../utils/volleyballEngine';

type DayFilter = 'ALL' | 'D1' | 'D2' | 'D3';

export function ItineraryTab() {
  const {
    state,
    isAdmin,
    whoAmIId,
    updateItineraryChoices,
    updateItineraryOverride,
    addExtraItineraryItem,
    updateExtraItineraryItem,
    deleteExtraItineraryItem,
    setActiveTab,
    setFocusedSessionId,
    setFocusedMapLeg,
    openCourtMode,
    showToast,
  } = useTrip();

  const [dayFilter, setDayFilter] = useState<DayFilter>('ALL');
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({
    day: 'D1' as 'D1' | 'D2' | 'D3',
    timeDisplay: '',
    title: '',
    location: '',
    description: '',
    mapsUrl: '',
  });

  const [showAddForm, setShowAddForm] = useState(false);
  const [newItem, setNewItem] = useState({
    day: 'D1' as 'D1' | 'D2' | 'D3',
    timeDisplay: '14:00 – 15:00',
    title: '',
    location: '',
    description: '',
    mapsUrl: '',
  });

  const memberNameMap = useMemo(
    () => new Map(state.members.map((m) => [m.id, m.name])),
    [state.members],
  );

  const events = useMemo(
    () =>
      buildItineraryEvents(
        state.itineraryChoices,
        state.itineraryOverrides,
        state.extraItineraryItems,
      ),
    [
      state.extraItineraryItems,
      state.itineraryChoices,
      state.itineraryOverrides,
    ],
  );

  const days: Array<{ key: 'D1' | 'D2' | 'D3'; label: string; sub: string }> = [
    {
      key: 'D1',
      label: 'Day 1 · 1/22 (五)',
      sub: '北中車隊南下 ➔ 諾亞西屯館（男網＆混排）➔ 烈美館入住開玩',
    },
    {
      key: 'D2',
      label: 'Day 2 · 1/23 (六)',
      sub: '早午餐補給 ➔ VolleyZone 瘋狂 9 小時酒精排球 ➔ 深夜宵夜',
    },
    {
      key: 'D3',
      label: 'Day 3 · 1/24 (日)',
      sub: '退房 ➔ 諾亞混排收尾戰 ➔ 慶功聚餐 ➔ 平安返程',
    },
  ];

  const visibleDays =
    dayFilter === 'ALL' ? days : days.filter((d) => d.key === dayFilter);

  const getPersonalCarSummary = (leg: CarLeg) => {
    if (!whoAmIId) return null;
    for (const car of state.carsByLeg[leg]) {
      const sched = calculateCarRouteSchedule(car);
      if (car.driverId === whoAmIId) {
        return `${car.name}（您是車長 · ${sched.driverDepartureClock} 發車 ➔ ${sched.destinationArrivalClock} 抵達）`;
      }
      for (const st of sched.stopsSchedule) {
        if (st.passengerIds.includes(whoAmIId)) {
          const actionWord = leg === 'return' ? '預估下車' : '預估上車';
          return `${car.name} · 第 ${st.orderIndex} 站「${st.label}」${st.arrivalClock} ${actionWord}`;
        }
      }
    }
    return null;
  };

  const startEditing = (ev: CalendarEventSpec) => {
    setEditingEventId(ev.id);
    setEditDraft({
      day: ev.day,
      timeDisplay: ev.timeDisplay,
      title: ev.title,
      location: ev.location,
      description: ev.description,
      mapsUrl: ev.mapsUrl,
    });
  };

  const saveEdit = (ev: CalendarEventSpec) => {
    if (ev.isExtra) {
      updateExtraItineraryItem(ev.id, {
        day: editDraft.day,
        timeDisplay: editDraft.timeDisplay.trim() || ev.timeDisplay,
        title: editDraft.title.trim() || ev.title,
        location: editDraft.location.trim() || ev.location,
        description: editDraft.description,
        mapsUrl: editDraft.mapsUrl.trim() || undefined,
      });
    } else {
      updateItineraryOverride(ev.id, {
        timeDisplay: editDraft.timeDisplay,
        title: editDraft.title,
        location: editDraft.location,
        description: editDraft.description,
      });
    }
    setEditingEventId(null);
  };

  const handleAddExtra = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItem.title.trim()) return;
    addExtraItineraryItem({
      ...newItem,
      title: newItem.title.trim(),
      location: newItem.location.trim() || '台中',
    });
    setNewItem({
      day: 'D1',
      timeDisplay: '14:00 – 15:00',
      title: '',
      location: '',
      description: '',
      mapsUrl: '',
    });
    setShowAddForm(false);
  };

  return (
    <div className="page-stack">
      {/* Core Header & Day Filter Bar (No clutter KPI cards) */}
      <div className="section-header">
        <div>
          <h2 className="section-title">三日核心行程時間軸</h2>
          <p className="section-subtitle">
            點擊各時段可直接開啟導航、查看分站上車時間、檢視各輪排球分隊或啟動現場計分板
          </p>
        </div>

        <div className="flex-row">
          <div className="apple-segmented" role="tablist" aria-label="天數篩選">
            {(
              [
                { id: 'ALL', label: '全部三日' },
                { id: 'D1', label: 'D1 (1/22)' },
                { id: 'D2', label: 'D2 (1/23)' },
                { id: 'D3', label: 'D3 (1/24)' },
              ] as Array<{ id: DayFilter; label: string }>
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                className={`apple-segment-btn ${dayFilter === d.id ? 'active' : ''}`}
                onClick={() => setDayFilter(d.id)}
              >
                {d.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn-apple btn-primary"
            onClick={() => {
              downloadAllEventsICS(events);
              showToast('已下載三日行事曆 (.ics)');
            }}
          >
            <Download size={15} /> 匯入行事曆 (.ics)
          </button>
        </div>
      </div>

      {/* Strictly Admin-Only Branch & Venue Controls */}
      {isAdmin && (
        <section
          className="apple-card"
          aria-label="管理員專屬行程分支與場館設定"
          style={{ border: '1px solid rgba(0, 122, 255, 0.28)' }}
        >
          <div className="apple-card-title">
            <span className="flex-row">
              <SlidersHorizontal
                size={16}
                style={{ color: 'var(--apple-blue)' }}
              />
              <span>管理員專屬設定（一般團員不會看到此區塊）</span>
            </span>
            <button
              type="button"
              className="btn-apple btn-tinted btn-sm"
              onClick={() => setShowAddForm((v) => !v)}
            >
              <Plus size={14} /> 新增自訂行程時段
            </button>
          </div>

          <div className="grid-3">
            <div className="apple-field">
              <span className="apple-label">D1 晚間拍板行程 (1/22 20:00)</span>
              <div className="apple-segmented">
                <button
                  type="button"
                  className={`apple-segment-btn ${
                    state.itineraryChoices.day1Night === 'homestay_party'
                      ? 'active'
                      : ''
                  }`}
                  onClick={() =>
                    updateItineraryChoices({ day1Night: 'homestay_party' })
                  }
                >
                  烈美館開玩
                </button>
                <button
                  type="button"
                  className={`apple-segment-btn ${
                    state.itineraryChoices.day1Night === 'fengchia_market'
                      ? 'active'
                      : ''
                  }`}
                  onClick={() =>
                    updateItineraryChoices({ day1Night: 'fengchia_market' })
                  }
                >
                  逢甲夜市覓食
                </button>
              </div>
            </div>

            <div className="apple-field">
              <span className="apple-label">D3 慶功拍板行程 (1/24 16:00)</span>
              <div className="apple-segmented">
                <button
                  type="button"
                  className={`apple-segment-btn ${
                    state.itineraryChoices.day3Afternoon === 'melody_ktv'
                      ? 'active'
                      : ''
                  }`}
                  onClick={() =>
                    updateItineraryChoices({ day3Afternoon: 'melody_ktv' })
                  }
                >
                  美樂地 KTV
                </button>
                <button
                  type="button"
                  className={`apple-segment-btn ${
                    state.itineraryChoices.day3Afternoon === 'free_time_stirfry'
                      ? 'active'
                      : ''
                  }`}
                  onClick={() =>
                    updateItineraryChoices({
                      day3Afternoon: 'free_time_stirfry',
                    })
                  }
                >
                  自由時間＋熱炒
                </button>
              </div>
            </div>

            <div className="apple-field">
              <span className="apple-label">球館冷氣計畫備忘（管理員記錄）</span>
              <div className="apple-segmented">
                <button
                  type="button"
                  className={`apple-segment-btn ${
                    !state.itineraryChoices.includeCourtAC ? 'active' : ''
                  }`}
                  onClick={() =>
                    updateItineraryChoices({ includeCourtAC: false })
                  }
                >
                  冬季不開冷氣
                </button>
                <button
                  type="button"
                  className={`apple-segment-btn ${
                    state.itineraryChoices.includeCourtAC ? 'active' : ''
                  }`}
                  onClick={() =>
                    updateItineraryChoices({ includeCourtAC: true })
                  }
                >
                  現場加開冷氣
                </button>
              </div>
            </div>
          </div>

          {showAddForm && (
            <form
              onSubmit={handleAddExtra}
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
                <div>
                  <strong style={{ fontSize: 14 }}>新增自訂行程時段</strong>
                  <span
                    className="muted"
                    style={{ fontSize: 12, marginLeft: 8 }}
                  >
                    儲存後將自動依該日時間先後排序
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-apple btn-secondary btn-sm"
                  onClick={() => setShowAddForm(false)}
                >
                  <X size={13} /> 收合
                </button>
              </div>
              <div className="grid-3">
                <div className="apple-field">
                  <label className="apple-label">所屬天數</label>
                  <select
                    className="apple-select"
                    value={newItem.day}
                    onChange={(e) =>
                      setNewItem({
                        ...newItem,
                        day: e.target.value as 'D1' | 'D2' | 'D3',
                      })
                    }
                  >
                    <option value="D1">Day 1 (1/22)</option>
                    <option value="D2">Day 2 (1/23)</option>
                    <option value="D3">Day 3 (1/24)</option>
                  </select>
                </div>
                <div className="apple-field">
                  <label className="apple-label">時間顯示（決定排序）</label>
                  <input
                    className="apple-input tabular"
                    value={newItem.timeDisplay}
                    onChange={(e) =>
                      setNewItem({ ...newItem, timeDisplay: e.target.value })
                    }
                    placeholder="例：13:30 – 14:30"
                  />
                </div>
                <div className="apple-field">
                  <label className="apple-label">地點名稱</label>
                  <input
                    className="apple-input"
                    value={newItem.location}
                    onChange={(e) =>
                      setNewItem({ ...newItem, location: e.target.value })
                    }
                    placeholder="例：逢甲手搖飲集合"
                  />
                </div>
              </div>
              <div className="grid-3">
                <div className="apple-field">
                  <label className="apple-label">行程標題</label>
                  <input
                    required
                    className="apple-input"
                    value={newItem.title}
                    onChange={(e) =>
                      setNewItem({ ...newItem, title: e.target.value })
                    }
                    placeholder="請輸入行程標題"
                  />
                </div>
                <div className="apple-field">
                  <label className="apple-label">補充說明</label>
                  <input
                    className="apple-input"
                    value={newItem.description}
                    onChange={(e) =>
                      setNewItem({ ...newItem, description: e.target.value })
                    }
                    placeholder="選填行程備註"
                  />
                </div>
                <div className="apple-field">
                  <label className="apple-label">Google Maps 連結（選填）</label>
                  <input
                    className="apple-input"
                    value={newItem.mapsUrl}
                    onChange={(e) =>
                      setNewItem({ ...newItem, mapsUrl: e.target.value })
                    }
                    placeholder="留空會自動以地點搜尋"
                  />
                </div>
              </div>
              <div className="flex-row">
                <button type="submit" className="btn-apple btn-primary btn-sm">
                  確認新增並自動排序
                </button>
                <button
                  type="button"
                  className="btn-apple btn-secondary btn-sm"
                  onClick={() => setShowAddForm(false)}
                >
                  取消
                </button>
              </div>
            </form>
          )}

          <div
            className="muted"
            style={{ marginTop: 10, fontSize: 12, lineHeight: 1.5 }}
          >
            場館備忘：諾亞西屯館｜烈美館兩晚包棟｜VolleyZone 九小時包場（目前冷氣設定：
            {state.itineraryChoices.includeCourtAC ? '加開冷氣' : '不開冷氣'}）
          </div>
        </section>
      )}

      {/* 3-Day Core Timeline Cards */}
      {visibleDays.map((day) => {
        const dayEvents = events.filter((ev) => ev.day === day.key);
        return (
          <section key={day.key} className="apple-card" aria-label={day.label}>
            <div className="flex-between" style={{ marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
                  {day.label}
                </h3>
                <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                  {day.sub}
                </div>
              </div>
              <span className="apple-badge badge-blue tabular">
                {dayEvents.length} 個行程點
              </span>
            </div>

            <div className="page-stack" style={{ gap: 12 }}>
              {dayEvents.map((ev) => {
                const linkedSession = ev.linkedSessionId
                  ? state.volleyballSessions.find(
                      (s) => s.id === ev.linkedSessionId,
                    )
                  : undefined;
                const sessionEst = linkedSession
                  ? estimateSessionSchedule(linkedSession)
                  : null;
                const linkedDuty = ev.linkedDutyId
                  ? state.duties.find((d) => d.id === ev.linkedDutyId)
                  : undefined;
                const personalCarNote = ev.linkedCarLeg
                  ? getPersonalCarSummary(ev.linkedCarLeg)
                  : null;

                // 若選了「我是誰」，列出此場次自己在各輪的隊別
                const myRoundBadges =
                  linkedSession && whoAmIId
                    ? getRoundKeys(linkedSession.roundsCount)
                        .map((rk) => {
                          const teams = linkedSession.drafts[rk] ?? {};
                          const tk = Object.keys(teams).find((k) =>
                            (teams[k] ?? []).includes(whoAmIId),
                          );
                          return tk ? `${rk}:${tk}隊` : null;
                        })
                        .filter(Boolean)
                    : [];

                const isEditing = editingEventId === ev.id;

                return (
                  <div
                    key={ev.id}
                    style={{
                      background: 'var(--bg-subtle)',
                      borderRadius: 'var(--radius-md)',
                      padding: '15px 17px',
                      border: '0.5px solid var(--separator)',
                    }}
                  >
                    {isEditing ? (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div className="grid-3">
                          {ev.isExtra && (
                            <select
                              className="apple-select"
                              value={editDraft.day}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  day: e.target.value as 'D1' | 'D2' | 'D3',
                                })
                              }
                            >
                              <option value="D1">Day 1 (1/22)</option>
                              <option value="D2">Day 2 (1/23)</option>
                              <option value="D3">Day 3 (1/24)</option>
                            </select>
                          )}
                          <input
                            className="apple-input tabular"
                            value={editDraft.timeDisplay}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                timeDisplay: e.target.value,
                              })
                            }
                            placeholder="時間（例：14:00 – 15:00）"
                          />
                          <input
                            className="apple-input"
                            value={editDraft.title}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                title: e.target.value,
                              })
                            }
                            placeholder="標題"
                          />
                          <input
                            className="apple-input"
                            value={editDraft.location}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                location: e.target.value,
                              })
                            }
                            placeholder="地點"
                          />
                        </div>
                        <input
                          className="apple-input"
                          value={editDraft.description}
                          onChange={(e) =>
                            setEditDraft({
                              ...editDraft,
                              description: e.target.value,
                            })
                          }
                          placeholder="行程說明"
                        />
                        {ev.isExtra && (
                          <input
                            className="apple-input"
                            value={editDraft.mapsUrl}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                mapsUrl: e.target.value,
                              })
                            }
                            placeholder="Google Maps 連結（選填）"
                          />
                        )}
                        <div className="flex-row">
                          <button
                            type="button"
                            className="btn-apple btn-primary btn-sm"
                            onClick={() => saveEdit(ev)}
                          >
                            <Check size={13} /> 儲存並排序
                          </button>
                          <button
                            type="button"
                            className="btn-apple btn-secondary btn-sm"
                            onClick={() => setEditingEventId(null)}
                          >
                            <X size={13} /> 取消
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div
                          className="flex-between"
                          style={{ alignItems: 'flex-start' }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              className="flex-row"
                              style={{ gap: 8, marginBottom: 5 }}
                            >
                              <span className="apple-badge badge-indigo tabular">
                                {ev.timeDisplay}
                              </span>
                              <span
                                className="muted"
                                style={{ fontSize: 12.5 }}
                              >
                                <MapPin
                                  size={12}
                                  style={{
                                    verticalAlign: '-1px',
                                    marginRight: 3,
                                  }}
                                />
                                {ev.location}
                              </span>
                            </div>

                            <div style={{ fontSize: 16, fontWeight: 700 }}>
                              {ev.title}
                            </div>

                            <p
                              className="muted"
                              style={{
                                margin: '5px 0 0',
                                fontSize: 13.5,
                                lineHeight: 1.5,
                              }}
                            >
                              {ev.description}
                            </p>

                            {/* 智慧聯動資訊列：分車時間 / 排球賽制與我的分隊 / 時段工作組 */}
                            {(ev.linkedCarLeg ||
                              linkedSession ||
                              linkedDuty) && (
                              <div
                                className="flex-row"
                                style={{ marginTop: 10, gap: 6 }}
                              >
                                {ev.linkedCarLeg && (
                                  <span className="apple-badge badge-green tabular">
                                    <Car size={11} />
                                    {personalCarNote ??
                                      `共 ${state.carsByLeg[ev.linkedCarLeg].length} 台車分站接駁`}
                                  </span>
                                )}

                                {linkedSession && sessionEst && (
                                  <span className="apple-badge badge-blue tabular">
                                    <Trophy size={11} />
                                    {linkedSession.attendeeIds.length} 人 · 分{' '}
                                    {linkedSession.roundsCount} 輪 ·{' '}
                                    {linkedSession.teamCount} 隊
                                    {linkedSession.rotationMode ===
                                    'round_robin'
                                      ? '輪打'
                                      : '不輪打'}{' '}
                                    · {linkedSession.targetScore}分制（預估{' '}
                                    {sessionEst.estimatedPlayMinutes} 分鐘）
                                  </span>
                                )}

                                {myRoundBadges.length > 0 && (
                                  <span className="apple-badge badge-orange tabular">
                                    我的分隊：{myRoundBadges.join(' · ')}
                                  </span>
                                )}

                                {linkedDuty &&
                                  linkedDuty.memberIds.length > 0 && (
                                    <span className="apple-badge badge-neutral">
                                      <Users size={11} />
                                      {linkedDuty.code}組：
                                      {linkedDuty.memberIds
                                        .map((id) => memberNameMap.get(id) ?? '')
                                        .filter(Boolean)
                                        .join('、')}
                                    </span>
                                  )}
                              </div>
                            )}
                          </div>

                          {/* 操作按鈕群 */}
                          <div className="flex-row" style={{ flexShrink: 0 }}>
                            {ev.linkedCarLeg && (
                              <button
                                type="button"
                                className="btn-apple btn-tinted btn-sm"
                                onClick={() => {
                                  setFocusedMapLeg(ev.linkedCarLeg!);
                                  setActiveTab('map');
                                }}
                              >
                                <Car size={13} /> 分車與到站時間
                              </button>
                            )}

                            {linkedSession && (
                              <>
                                <button
                                  type="button"
                                  className="btn-apple btn-tinted btn-sm"
                                  onClick={() => {
                                    setFocusedSessionId(linkedSession.id);
                                    setActiveTab('volleyball');
                                  }}
                                >
                                  <Trophy size={13} /> 分隊與賽程
                                </button>
                                <button
                                  type="button"
                                  className="btn-apple btn-secondary btn-sm"
                                  onClick={() => openCourtMode(linkedSession.id)}
                                >
                                  <MonitorPlay size={13} /> 現場模式
                                </button>
                              </>
                            )}

                            {ev.linkedEventHub && (
                              <button
                                type="button"
                                className="btn-apple btn-primary btn-sm"
                                onClick={() => setActiveTab('event')}
                              >
                                <Flame size={13} /> 活動企劃戰情
                              </button>
                            )}

                            <a
                              href={ev.mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-apple btn-secondary btn-sm"
                            >
                              <Navigation size={13} /> 導航
                            </a>

                            <a
                              href={buildGoogleCalendarUrl(ev)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-apple btn-secondary btn-sm"
                              title="加入單筆 Google 行事曆"
                            >
                              <CalendarPlus size={13} />
                            </a>

                            {isAdmin && (
                              <button
                                type="button"
                                className="apple-icon-btn"
                                style={{ width: 30, height: 30 }}
                                onClick={() => startEditing(ev)}
                                title="編輯此行程"
                                aria-label="編輯行程"
                              >
                                <Edit3 size={13} />
                              </button>
                            )}

                            {isAdmin && ev.isExtra && (
                              <button
                                type="button"
                                className="apple-icon-btn"
                                style={{ width: 30, height: 30 }}
                                onClick={() => deleteExtraItineraryItem(ev.id)}
                                title="刪除此自訂行程"
                                aria-label="刪除自訂行程"
                              >
                                <Trash2
                                  size={13}
                                  style={{ color: 'var(--apple-red-text)' }}
                                />
                              </button>
                            )}
                          </div>
                        </div>

                        {ev.highlightRule && (
                          <div
                            className="apple-callout callout-orange"
                            style={{ marginTop: 11 }}
                          >
                            <AlertTriangle
                              size={17}
                              style={{
                                color: 'var(--apple-orange-text)',
                                flexShrink: 0,
                                marginTop: 2,
                              }}
                            />
                            <div>{ev.highlightRule}</div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
