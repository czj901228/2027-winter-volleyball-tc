import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  Car,
  ChevronDown,
  ClipboardEdit,
  Copy,
  Download,
  KeyRound,
  MapPin,
  Moon,
  RefreshCw,
  Settings,
  Share2,
  ShieldCheck,
  Sun,
  Trophy,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useTrip } from '../context/useTrip';
import {
  exportStateAsJson,
  GAS_BACKEND_TEMPLATE_CODE,
} from '../services/storageService';
import type { AppTab, UserRole } from '../types/trip';
import { calculateCarRouteSchedule } from '../utils/carpoolRouteEngine';
import {
  formatCurrency,
  summarizeReimbursements,
} from '../utils/reimbursementEngine';

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'itinerary',
    label: '行程',
    shortLabel: '行程',
    icon: <Calendar size={17} />,
  },
  {
    id: 'volleyball',
    label: '排球',
    shortLabel: '排球',
    icon: <Trophy size={17} />,
  },
  {
    id: 'map',
    label: '分車 & 分房',
    shortLabel: '分車分房',
    icon: <MapPin size={17} />,
  },
  {
    id: 'logistics',
    label: '分工 & 財務',
    shortLabel: '分工財務',
    icon: <Briefcase size={17} />,
  },
];

const ROLE_META: Record<
  UserRole,
  {
    label: string;
    pillClass: string;
    desc: string;
    icon: React.ReactNode;
  }
> = {
  user: {
    label: '切換身分',
    pillClass: '',
    desc: '唯讀檢視；可登記報帳、填寫排球專位志願、申請分工與認領裝備（經管理員審核）',
    icon: <UserCheck size={14} />,
  },
  driver: {
    label: '車長模式',
    pillClass: 'driver-unlocked',
    desc: '可編輯各車起終點、分站座標（地圖選點）與乘客名單',
    icon: <Car size={14} />,
  },
  recorder: {
    label: '紀錄員模式',
    pillClass: 'recorder-unlocked',
    desc: '可操作現場翻分板、登錄比分與切換進行中場次',
    icon: <ClipboardEdit size={14} />,
  },
  admin: {
    label: '管理員模式',
    pillClass: 'admin-unlocked',
    desc: '完整管理權限：排球分隊、分房、行程、地標、審核與系統設定',
    icon: <ShieldCheck size={14} />,
  },
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    state,
    activeTab,
    setActiveTab,
    theme,
    toggleTheme,
    whoAmIId,
    setWhoAmIId,
    role,
    isAdmin,
    pendingApprovalCount,
    syncStatus,
    lastSyncedAt,
    lastSyncError,
    hasPendingChanges,
    isCloudSyncEnabled,
    refreshFromCloud,
    switchRole,
    toastMessage,
    showToast,
    updateTripMeta,
    updateRolePins,
    setGasWebAppUrl,
    pullFromGas,
    pushToGasNow,
    importStateJson,
    resetAllToDefaults,
  } = useTrip();

  const [dismissedWhoAmIHint, setDismissedWhoAmIHint] = useState(false);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [selectedRoleTarget, setSelectedRoleTarget] =
    useState<UserRole>('admin');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showLineModal, setShowLineModal] = useState(false);
  const [tripTitleDraft, setTripTitleDraft] = useState(state.tripMeta.title);
  const [tripSubtitleDraft, setTripSubtitleDraft] = useState(
    state.tripMeta.subtitle,
  );
  const [tripDateRangeDraft, setTripDateRangeDraft] = useState(
    state.tripMeta.dateRange,
  );
  const [gasUrlDraft, setGasUrlDraft] = useState(state.gasWebAppUrl);
  const [adminPinDraft, setAdminPinDraft] = useState(state.rolePins.adminPin);
  const [driverPinDraft, setDriverPinDraft] = useState(
    state.rolePins.driverPin,
  );
  const [recorderPinDraft, setRecorderPinDraft] = useState(
    state.rolePins.recorderPin,
  );
  const [showGasCode, setShowGasCode] = useState(false);

  // Escape 鍵關閉目前開啟的彈窗
  useEffect(() => {
    if (!showRoleModal && !showLineModal && !showSettingsModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowRoleModal(false);
        setShowLineModal(false);
        setShowSettingsModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showLineModal, showRoleModal, showSettingsModal]);

  const lineSummaryText = useMemo(() => {
    const memberMap = new Map(state.members.map((m) => [m.id, m.name]));
    const reimb = summarizeReimbursements(state.members, state.reimbursements);

    const sessionLines = state.volleyballSessions.map(
      (s) =>
        `  • ${s.dayLabel} ${s.startTime}–${s.endTime} ${s.venue}（${s.title} · ${s.roundsCount}輪）`,
    );

    const carLines = state.carsByLeg.outbound.map((car) => {
      const driver = car.driverId
        ? (memberMap.get(car.driverId) ?? '待定')
        : '待定';
      const sched = calculateCarRouteSchedule(car);
      const stopParts = sched.stopsSchedule.map((st) => {
        const names = st.passengerIds
          .map((id) => memberMap.get(id) ?? '')
          .filter(Boolean)
          .join('、');
        return `${st.arrivalClock} ${st.label}(${names || '待排'})`;
      });
      return `• ${car.name}｜車長 ${driver} (${sched.driverDepartureClock} 發車) ➔ ${stopParts.join(' ➔ ')} ➔ ${sched.destinationArrivalClock} 抵${car.destinationLabel}`;
    });

    return [
      `🏐 【${state.tripMeta.title} 行程與分站乘車公告】`,
      `📅 日期：${state.tripMeta.dateRange}`,
      `📍 摘要：${state.tripMeta.subtitle}`,
      '🏟️ 排球場次：',
      ...sessionLines,
      '',
      '🚗 【去程分車與各站預估上車時間】',
      ...carLines,
      '',
      `🧾 目前已登記團隊預支報帳總額：${formatCurrency(reimb.totalAmount)}（有代墊公費者請直接至網頁「後勤 > 團隊報帳」登記）`,
      '⚠️ VolleyZone 重要提醒：休息區飲酒底層務必先鋪「攤平厚紙箱」，上方再鋪「黑色厚大垃圾袋」！',
    ].join('\n');
  }, [state]);

  const handleRoleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedRoleTarget === 'user') {
      switchRole('user');
      setShowRoleModal(false);
      setPinInput('');
      setPinError('');
      return;
    }
    if (switchRole(selectedRoleTarget, pinInput)) {
      setShowRoleModal(false);
      setPinInput('');
      setPinError('');
    } else {
      setPinError('密碼不正確，請重新輸入或向總召確認');
    }
  };

  const copyText = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(msg);
    } catch {
      showToast('請手動全選複製');
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      importStateJson(txt);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '匯入失敗');
    } finally {
      e.target.value = '';
    }
  };

  const currentRoleMeta = ROLE_META[role];

  return (
    <div className="app-shell">
      <header className="apple-navbar">
        <div className="apple-navbar-inner">
          <div className="brand-group">
            <div className="brand-icon" aria-hidden="true">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
              >
                <circle cx="12" cy="12" r="9.5" />
                <path
                  d="M12 2.5C13.8 7 13.8 10.6 12 12C7.8 10.4 4.5 8.5 2.7 10.2"
                  strokeLinecap="round"
                />
                <path
                  d="M12 12C15.5 9.3 19.3 9.3 21.1 13"
                  strokeLinecap="round"
                />
                <path
                  d="M12 12C10.4 15.8 10 19 11.4 21.4"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div className="brand-titles">
              <h1>{state.tripMeta.title}</h1>
              <div className="brand-subtitle tabular">
                {state.tripMeta.subtitle}
              </div>
            </div>
          </div>

          <nav className="desktop-nav-tabs" aria-label="主導覽選單">
            {NAV_ITEMS.map((item) => {
              const badgeCount =
                isAdmin && item.id === 'logistics' ? pendingApprovalCount : 0;
              return (
                <button
                  key={item.id}
                  id={`nav-tab-${item.id}`}
                  type="button"
                  className={`desktop-nav-btn ${activeTab === item.id ? 'active' : ''}`}
                  onClick={() => setActiveTab(item.id)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {badgeCount > 0 && (
                    <span
                      className="apple-badge badge-orange tabular"
                      style={{
                        padding: '0px 5px',
                        fontSize: 10,
                        lineHeight: '16px',
                      }}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="navbar-actions">
            <div className="whoami-select-wrap" title="切換個人視角（我是誰）">
              <select
                id="whoami-select"
                aria-label="我是誰（個人視角）"
                className="whoami-select"
                value={whoAmIId}
                onChange={(e) => setWhoAmIId(e.target.value)}
              >
                <option value="">我是誰…</option>
                {state.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="whoami-chevron" />
            </div>

            <button
              id="theme-toggle-btn"
              type="button"
              className="apple-icon-btn"
              onClick={toggleTheme}
              title={theme === 'light' ? '切換深色模式' : '切換淺色模式'}
              aria-label="切換淺色或深色模式"
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>

            {isCloudSyncEnabled && (
              <button
                id="cloud-refresh-btn"
                type="button"
                className="apple-icon-btn"
                disabled={syncStatus === 'syncing'}
                onClick={() => void refreshFromCloud()}
                title={
                  syncStatus === 'syncing'
                    ? '雲端同步中…'
                    : syncStatus === 'error'
                      ? `同步失敗（${lastSyncError || '請點擊重試上傳'}）`
                      : hasPendingChanges
                        ? '尚有未上傳的編輯，點擊立即同步'
                        : lastSyncedAt
                          ? `已同步（${new Date(lastSyncedAt).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })}）`
                          : '同步雲端資料'
                }
                aria-label={
                  hasPendingChanges ? '重新上傳變更至雲端' : '重新同步雲端資料'
                }
                style={{
                  color:
                    syncStatus === 'error'
                      ? 'var(--apple-red-text)'
                      : hasPendingChanges
                        ? 'var(--apple-orange-text)'
                        : syncStatus === 'synced'
                          ? 'var(--apple-green-text)'
                          : undefined,
                }}
              >
                <RefreshCw
                  size={15}
                  style={{
                    animation:
                      syncStatus === 'syncing'
                        ? 'spin 1s linear infinite'
                        : undefined,
                  }}
                />
              </button>
            )}

            <button
              id="line-share-btn"
              type="button"
              className="apple-icon-btn"
              onClick={() => setShowLineModal(true)}
              title="LINE 公告摘要"
              aria-label="匯出 LINE 公告摘要"
            >
              <Share2 size={16} />
            </button>

            {isAdmin && (
              <button
                id="admin-settings-btn"
                type="button"
                className="apple-icon-btn"
                onClick={() => {
                  setTripTitleDraft(state.tripMeta.title);
                  setTripSubtitleDraft(state.tripMeta.subtitle);
                  setTripDateRangeDraft(state.tripMeta.dateRange);
                  setGasUrlDraft(state.gasWebAppUrl);
                  setAdminPinDraft(state.rolePins.adminPin);
                  setDriverPinDraft(state.rolePins.driverPin);
                  setRecorderPinDraft(state.rolePins.recorderPin);
                  setShowSettingsModal(true);
                }}
                title="活動資訊、密碼與 GAS 設定"
                aria-label="開啟系統設定"
              >
                <Settings size={16} />
              </button>
            )}

            <button
              id="role-switcher-btn"
              type="button"
              className={`role-pill-btn ${currentRoleMeta.pillClass}`}
              onClick={() => {
                setSelectedRoleTarget(role === 'user' ? 'admin' : role);
                setPinInput('');
                setPinError('');
                setShowRoleModal(true);
              }}
              aria-label="切換操作身分"
            >
              {currentRoleMeta.icon}
              <span>{currentRoleMeta.label}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="app-main">
        {!whoAmIId && !dismissedWhoAmIHint && (
          <div
            className="apple-callout callout-blue"
            style={{
              marginBottom: 14,
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              padding: '9px 14px',
            }}
          >
            <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13 }}>
                👋 選擇「我是誰」快速查看個人乘車、分房與分隊：
              </span>
              <select
                aria-label="快速選擇個人身分"
                className="apple-select"
                style={{ width: 'auto', fontSize: 12.5, padding: '3px 9px' }}
                value=""
                onChange={(e) => {
                  if (e.target.value) setWhoAmIId(e.target.value);
                }}
              >
                <option value="">選擇名字…</option>
                {state.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="apple-icon-btn"
              style={{ width: 26, height: 26 }}
              onClick={() => setDismissedWhoAmIHint(true)}
              aria-label="關閉個人身分引導"
            >
              <X size={13} />
            </button>
          </div>
        )}
        {children}
      </main>

      {/* Mobile iOS Bottom Tab Bar */}
      <nav className="apple-bottom-tabbar" aria-label="手機底部導覽列">
        {NAV_ITEMS.map((item) => {
          const badgeCount =
            isAdmin && item.id === 'logistics' ? pendingApprovalCount : 0;
          return (
            <button
              key={item.id}
              id={`mobile-tab-${item.id}`}
              type="button"
              className={`mobile-tab-btn ${activeTab === item.id ? 'active' : ''}`}
              style={{ position: 'relative' }}
              onClick={() => setActiveTab(item.id)}
            >
              {item.icon}
              <span>{item.shortLabel}</span>
              {badgeCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: 4,
                    right: '22%',
                    minWidth: 16,
                    height: 16,
                    borderRadius: 999,
                    background: 'var(--apple-orange)',
                    color: '#fff',
                    fontSize: 10,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '0 4px',
                  }}
                >
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Toast Feedback */}
      {toastMessage && (
        <div className="apple-toast" role="status">
          {toastMessage}
        </div>
      )}

      {/* 4-Role Switcher Sheet */}
      {showRoleModal && (
        <div
          className="apple-sheet-backdrop"
          onClick={() => setShowRoleModal(false)}
        >
          <div
            className="apple-sheet"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 430 }}
          >
            <div className="flex-between" style={{ marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                切換操作身分
              </h2>
              <button
                type="button"
                className="apple-icon-btn"
                onClick={() => setShowRoleModal(false)}
                aria-label="關閉"
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={handleRoleSubmit}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 8,
                }}
              >
                {(
                  [
                    { key: 'user', title: '一般團員', sub: '唯讀瀏覽・報帳・登記申請' },
                    { key: 'driver', title: '車長', sub: '編輯分站與乘客' },
                    { key: 'recorder', title: '紀錄員', sub: '現場報到・翻分計分' },
                    { key: 'admin', title: '管理員', sub: '全域管理・分隊・審核' },
                  ] as Array<{ key: UserRole; title: string; sub: string }>
                ).map((opt) => {
                  const active = selectedRoleTarget === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setSelectedRoleTarget(opt.key);
                        setPinError('');
                      }}
                      style={{
                        textAlign: 'left',
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: active
                          ? '1.5px solid var(--apple-blue)'
                          : '1px solid var(--separator)',
                        background: active
                          ? 'var(--apple-blue-tint)'
                          : 'var(--bg-subtle)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                        {opt.title}
                        {role === opt.key && (
                          <span
                            className="apple-badge badge-blue"
                            style={{ marginLeft: 6, padding: '1px 6px', fontSize: 10.5 }}
                          >
                            目前
                          </span>
                        )}
                      </div>
                      <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                className="apple-callout callout-blue"
                style={{ fontSize: 12.5, padding: '10px 12px' }}
              >
                <div>{ROLE_META[selectedRoleTarget].desc}</div>
              </div>

              {selectedRoleTarget !== 'user' && (
                <div className="apple-field">
                  <label className="apple-label" htmlFor="role-pin-input">
                    <KeyRound
                      size={12}
                      style={{ verticalAlign: '-1px', marginRight: 4 }}
                    />
                    {selectedRoleTarget === 'driver'
                      ? '請輸入車長密碼'
                      : selectedRoleTarget === 'recorder'
                        ? '請輸入紀錄員密碼'
                        : '請輸入管理員密碼'}
                  </label>
                  <input
                    id="role-pin-input"
                    type="password"
                    autoFocus
                    className="apple-input tabular"
                    placeholder="請輸入身分密碼"
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value);
                      setPinError('');
                    }}
                  />
                </div>
              )}

              {pinError && (
                <div
                  style={{
                    color: 'var(--apple-red-text)',
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  {pinError}
                </div>
              )}

              <button type="submit" className="btn-apple btn-primary">
                {selectedRoleTarget === 'user'
                  ? '切回一般團員視角'
                  : `確認切換為${ROLE_META[selectedRoleTarget].label}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* LINE Summary Modal */}
      {showLineModal && (
        <div
          className="apple-sheet-backdrop"
          onClick={() => setShowLineModal(false)}
        >
          <div className="apple-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="flex-between" style={{ marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                LINE 群組行程與乘車時間公告
              </h2>
              <button
                type="button"
                className="apple-icon-btn"
                onClick={() => setShowLineModal(false)}
                aria-label="關閉"
              >
                <X size={16} />
              </button>
            </div>
            <textarea
              readOnly
              className="apple-input"
              rows={14}
              value={lineSummaryText}
              style={{ fontSize: 13, lineHeight: 1.55 }}
            />
            <div className="flex-between" style={{ marginTop: 14 }}>
              <span className="muted" style={{ fontSize: 12 }}>
                自動依各車分站載人時間與最新報帳總額即時產生
              </span>
              <button
                type="button"
                className="btn-apple btn-primary"
                onClick={() =>
                  copyText(lineSummaryText, '已複製 LINE 群組公告文字')
                }
              >
                <Copy size={15} /> 一鍵複製公告
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Settings & Future GAS Modal */}
      {showSettingsModal && isAdmin && (
        <div
          className="apple-sheet-backdrop"
          onClick={() => setShowSettingsModal(false)}
        >
          <div className="apple-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="flex-between" style={{ marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                活動資訊、密碼與 GAS 雲端設定
              </h2>
              <button
                type="button"
                className="apple-icon-btn"
                onClick={() => setShowSettingsModal(false)}
                aria-label="關閉"
              >
                <X size={16} />
              </button>
            </div>

            <div className="page-stack" style={{ gap: 14 }}>
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  padding: 12,
                  borderRadius: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                  活動標題與副標（可直接套用到未來新活動）
                </div>
                <div className="grid-2">
                  <div className="apple-field">
                    <label className="apple-label" htmlFor="trip-title-edit">
                      活動主標題
                    </label>
                    <input
                      id="trip-title-edit"
                      className="apple-input"
                      value={tripTitleDraft}
                      onChange={(e) => setTripTitleDraft(e.target.value)}
                      placeholder="例：2027 冬季台中排球包棟"
                    />
                  </div>
                  <div className="apple-field">
                    <label className="apple-label" htmlFor="trip-date-edit">
                      活動日期範圍
                    </label>
                    <input
                      id="trip-date-edit"
                      className="apple-input tabular"
                      value={tripDateRangeDraft}
                      onChange={(e) => setTripDateRangeDraft(e.target.value)}
                      placeholder="例：2027/01/22 (五) – 01/24 (日)"
                    />
                  </div>
                </div>
                <div className="apple-field">
                  <label className="apple-label" htmlFor="trip-subtitle-edit">
                    導覽列副標摘要
                  </label>
                  <input
                    id="trip-subtitle-edit"
                    className="apple-input"
                    value={tripSubtitleDraft}
                    onChange={(e) => setTripSubtitleDraft(e.target.value)}
                    placeholder="例：01.22 – 01.24 · 烈美館 × 諾亞西屯 × VolleyZone"
                  />
                </div>
                <div>
                  <button
                    type="button"
                    className="btn-apple btn-primary btn-sm"
                    onClick={() =>
                      updateTripMeta({
                        title: tripTitleDraft.trim() || state.tripMeta.title,
                        subtitle:
                          tripSubtitleDraft.trim() || state.tripMeta.subtitle,
                        dateRange:
                          tripDateRangeDraft.trim() || state.tripMeta.dateRange,
                      })
                    }
                  >
                    儲存活動標題資訊
                  </button>
                </div>
              </div>

              <div className="divider" />

              <div className="grid-3">
                <div className="apple-field">
                  <label className="apple-label" htmlFor="pin-admin-edit">
                    管理員密碼
                  </label>
                  <input
                    id="pin-admin-edit"
                    type="password"
                    className="apple-input tabular"
                    value={adminPinDraft}
                    onChange={(e) => setAdminPinDraft(e.target.value)}
                  />
                </div>
                <div className="apple-field">
                  <label className="apple-label" htmlFor="pin-driver-edit">
                    車長密碼
                  </label>
                  <input
                    id="pin-driver-edit"
                    type="password"
                    className="apple-input tabular"
                    value={driverPinDraft}
                    onChange={(e) => setDriverPinDraft(e.target.value)}
                  />
                </div>
                <div className="apple-field">
                  <label className="apple-label" htmlFor="pin-recorder-edit">
                    紀錄員密碼
                  </label>
                  <input
                    id="pin-recorder-edit"
                    type="password"
                    className="apple-input tabular"
                    value={recorderPinDraft}
                    onChange={(e) => setRecorderPinDraft(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <button
                  type="button"
                  className="btn-apple btn-secondary btn-sm"
                  onClick={() =>
                    updateRolePins({
                      adminPin: adminPinDraft.trim() || '2027',
                      driverPin: driverPinDraft.trim() || '0122',
                      recorderPin: recorderPinDraft.trim() || '1111',
                    })
                  }
                >
                  儲存三組身分密碼
                </button>
              </div>

              <div className="divider" />

              <div className="apple-field">
                <label className="apple-label" htmlFor="gas-url-input">
                  Google Apps Script Web App URL（留空則使用本機儲存）
                </label>
                <div className="flex-row">
                  <input
                    id="gas-url-input"
                    className="apple-input"
                    placeholder="https://script.google.com/macros/s/.../exec"
                    value={gasUrlDraft}
                    onChange={(e) => setGasUrlDraft(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-apple btn-primary btn-sm"
                    onClick={() => setGasWebAppUrl(gasUrlDraft)}
                  >
                    儲存網址
                  </button>
                </div>
              </div>

              {lastSyncError && (
                <div
                  className="badge badge-red"
                  style={{
                    whiteSpace: 'normal',
                    padding: '8px 10px',
                    fontSize: 12,
                  }}
                >
                  最近同步錯誤：{lastSyncError}
                </div>
              )}

              {isCloudSyncEnabled && (
                <div className="flex-row">
                  {state.gasWebAppUrl && (
                    <button
                      type="button"
                      className="btn-apple btn-secondary btn-sm"
                      onClick={() =>
                        void pullFromGas().catch((err) =>
                          showToast(
                            err instanceof Error ? err.message : '同步失敗',
                          ),
                        )
                      }
                    >
                      從雲端拉取最新資料
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-apple btn-tinted btn-sm"
                    onClick={() =>
                      void pushToGasNow().catch((err) =>
                        showToast(
                          err instanceof Error ? err.message : '推播失敗',
                        ),
                      )
                    }
                  >
                    強制上傳目前資料至雲端
                  </button>
                </div>
              )}

              <div>
                <button
                  type="button"
                  className="btn-apple btn-secondary btn-sm"
                  onClick={() => setShowGasCode((v) => !v)}
                >
                  {showGasCode ? '收合' : '檢視'} Google Sheets 後端 Code.gs 範本
                </button>
                {showGasCode && (
                  <div style={{ marginTop: 8 }}>
                    <textarea
                      readOnly
                      className="apple-input"
                      rows={9}
                      value={GAS_BACKEND_TEMPLATE_CODE}
                      style={{
                        fontSize: 11.5,
                        fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                      }}
                    />
                    <button
                      type="button"
                      className="btn-apple btn-tinted btn-sm"
                      style={{ marginTop: 6 }}
                      onClick={() =>
                        copyText(
                          GAS_BACKEND_TEMPLATE_CODE,
                          '已複製 Code.gs 後端範本',
                        )
                      }
                    >
                      <Copy size={13} /> 複製 Code.gs 程式碼
                    </button>
                  </div>
                )}
              </div>

              <div className="divider" />

              <div className="flex-between">
                <div className="flex-row">
                  <button
                    type="button"
                    className="btn-apple btn-secondary btn-sm"
                    onClick={() => exportStateAsJson(state)}
                  >
                    <Download size={14} /> 匯出 JSON 備份
                  </button>
                  <label
                    className="btn-apple btn-secondary btn-sm"
                    style={{ cursor: 'pointer' }}
                  >
                    <Upload size={14} /> 匯入備份
                    <input
                      type="file"
                      accept="application/json"
                      hidden
                      onChange={handleImportJson}
                    />
                  </label>
                </div>

                <button
                  type="button"
                  className="btn-apple btn-danger-tinted btn-sm"
                  onClick={() => {
                    if (
                      window.confirm(
                        '確定要重設為 21 人初始預設資料嗎？所有自訂分隊、比分與報帳紀錄將重置。',
                      )
                    ) {
                      resetAllToDefaults();
                      setShowSettingsModal(false);
                    }
                  }}
                >
                  重設預設資料
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
