import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  Hand,
  Home,
  Lock,
  Plus,
  Receipt,
  Target,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useTrip } from '../../context/useTrip';
import type {
  Gender,
  PositionPreferences,
  PositionRank,
  ReimbursementCategory,
  VolleyballPosition,
} from '../../types/trip';
import { compressReceiptImage } from '../../utils/imageCompressor';
import {
  downloadReimbursementsCsv,
  formatCurrency,
  REIMBURSEMENT_CATEGORY_LABELS,
  summarizeReimbursements,
} from '../../utils/reimbursementEngine';
import {
  formatPositionPrefsSummary,
  validatePositionPreferences,
  VOLLEYBALL_POSITIONS,
} from '../../utils/volleyballEngine';

type LogisticsSubTab = 'reimburse' | 'rooms_duties' | 'roster';

export function LogisticsTab() {
  const {
    state,
    whoAmIId,
    isAdmin,
    pendingDutyCount,
    addReimbursement,
    toggleReimbursementSettled,
    deleteReimbursement,
    addRoom,
    updateRoom,
    deleteRoom,
    assignMemberToRoom,
    proposeDutyGroup,
    approveDutyGroup,
    updateDutyGroup,
    deleteDutyGroup,
    toggleMemberInDuty,
    requestJoinDuty,
    cancelDutySignup,
    approveDutySignup,
    rejectDutySignup,
    addMember,
    updateMember,
    updateMemberPositionPrefs,
    deleteMember,
    showToast,
  } = useTrip();

  const [subTab, setSubTab] = useState<LogisticsSubTab>('reimburse');
  const [dutyApplicantDraft, setDutyApplicantDraft] = useState<string>('');

  // 提議／新增分工團隊表單
  const [showProposeDutyForm, setShowProposeDutyForm] = useState(false);
  const [newDutyForm, setNewDutyForm] = useState({
    code: '',
    title: '',
    timeLabel: '',
    targetCount: 3,
    description: '',
    alsoJoin: true,
  });

  // 專位志願快速編輯狀態
  const [editingPosMemberId, setEditingPosMemberId] = useState<string | null>(
    null,
  );
  const [posDraft, setPosDraft] = useState<PositionPreferences>({});

  // 簡化版報帳表單狀態（不在 useEffect 呼叫 setState，直接於 render 推導預設付款人）
  const [paidByDraft, setPaidByDraft] = useState<string>('');
  const [dayLabel, setDayLabel] = useState<'行前' | 'D1' | 'D2' | 'D3'>('D1');
  const [category, setCategory] =
    useState<ReimbursementCategory>('food_drink');
  const [title, setTitle] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string>('');
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // Escape 關閉收據預覽燈箱
  useEffect(() => {
    if (!previewImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewImage]);

  // 新增團員表單狀態
  const [showAddMember, setShowAddMember] = useState(false);
  const [newMember, setNewMember] = useState({
    name: '',
    gender: 'M' as Gender,
    pickupLabel: '台北',
    canDrive: false,
    staysAtHomestay: true,
    carNote: '無法出車',
    lat: 25.0478,
    lng: 121.517,
    skillRating: 3,
  });

  const effectivePaidBy =
    paidByDraft || whoAmIId || state.members[0]?.id || 'm01';

  const memberMap = useMemo(
    () => new Map(state.members.map((m) => [m.id, m])),
    [state.members],
  );

  const reimbSummary = useMemo(
    () => summarizeReimbursements(state.members, state.reimbursements),
    [state.members, state.reimbursements],
  );

  const handleReceiptUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptDataUrl(compressed);
      showToast('已附上壓縮收據照片');
    } catch {
      showToast('照片處理失敗，請換一張重試');
    } finally {
      e.target.value = '';
    }
  };

  const handleReimbursementSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!title.trim() || !num || num <= 0) {
      showToast('請填寫支出項目與大於 0 的金額');
      return;
    }
    addReimbursement({
      dayLabel,
      category,
      title: title.trim(),
      amount: Math.round(num),
      paidByMemberId: effectivePaidBy,
      note: note.trim(),
      receiptImageDataUrl: receiptDataUrl || undefined,
    });
    setTitle('');
    setAmount('');
    setNote('');
    setReceiptDataUrl('');
  };

  const handleCreateMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMember.name.trim()) return;
    addMember({
      ...newMember,
      name: newMember.name.trim(),
      carNote: newMember.canDrive ? '可出車' : '無法出車',
    });
    setNewMember({
      name: '',
      gender: 'M',
      pickupLabel: '台北',
      canDrive: false,
      staysAtHomestay: true,
      carNote: '無法出車',
      lat: 25.0478,
      lng: 121.517,
      skillRating: 3,
    });
    setShowAddMember(false);
  };

  const effectiveDutyApplicant =
    dutyApplicantDraft || whoAmIId || state.members[0]?.id || 'm01';

  const handleProposeDutySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDutyForm.title.trim()) return;
    proposeDutyGroup({
      code: newDutyForm.code.trim() || undefined,
      title: newDutyForm.title.trim(),
      timeLabel: newDutyForm.timeLabel.trim() || '彈性時段',
      description: newDutyForm.description.trim() || '自由分工任務',
      targetCount: Math.max(1, Math.min(20, newDutyForm.targetCount || 3)),
      proposedByMemberId: effectiveDutyApplicant,
      alsoJoin: newDutyForm.alsoJoin,
    });
    setNewDutyForm({
      code: '',
      title: '',
      timeLabel: '',
      targetCount: 3,
      description: '',
      alsoJoin: true,
    });
    setShowProposeDutyForm(false);
  };

  const openRosterPositionEditor = (memberId: string) => {
    const m = memberMap.get(memberId);
    if (!m) return;
    setEditingPosMemberId(memberId);
    setPosDraft({ ...(m.positionPrefs ?? {}) });
  };

  const setRosterPosRank = (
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

  // 尚未分房且需住宿之團員 & 每位團員目前所在房間對照表
  const memberRoomMap = new Map<string, string>();
  state.rooms.forEach((r) => {
    r.memberIds.forEach((mid) => memberRoomMap.set(mid, r.name));
  });
  const unroomedStayingMembers = state.members.filter(
    (m) => m.staysAtHomestay && !memberRoomMap.has(m.id),
  );

  return (
    <div className="page-stack">
      <div className="section-header">
        <div>
          <h2 className="section-title">團隊報帳・烈美館分房分工・人員名單</h2>
          <p className="section-subtitle">
            財務報帳全體免密碼直接登記；分工表開放自由登記並由管理員審核；分房與名單由管理員統一維護
          </p>
        </div>

        <div className="apple-segmented">
          <button
            type="button"
            className={`apple-segment-btn ${
              subTab === 'reimburse' ? 'active' : ''
            }`}
            onClick={() => setSubTab('reimburse')}
          >
            <Receipt size={14} /> 團隊報帳 ({state.reimbursements.length})
          </button>
          <button
            type="button"
            className={`apple-segment-btn ${
              subTab === 'rooms_duties' ? 'active' : ''
            }`}
            onClick={() => setSubTab('rooms_duties')}
          >
            <Home size={14} /> 分房 & 時段分工
            {pendingDutyCount > 0 && (
              <span
                className="apple-badge badge-orange tabular"
                style={{ marginLeft: 4, padding: '1px 6px', fontSize: 10.5 }}
              >
                待審 {pendingDutyCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`apple-segment-btn ${
              subTab === 'roster' ? 'active' : ''
            }`}
            onClick={() => setSubTab('roster')}
          >
            <Users size={14} /> 人員管理 ({state.members.length})
          </button>
        </div>
      </div>

      {/* =========================================
         1. 簡化版團隊報帳（誰先付款＋各自代墊彙總）
         ========================================= */}
      {subTab === 'reimburse' && (
        <div className="page-stack" style={{ gap: 16 }}>
          {/* Payer Advance Summary Strip */}
          <section className="apple-card" aria-label="各成員代墊預支總額">
            <div className="apple-card-title">
              <span>各成員為團隊預支／先付款彙總</span>
              <div className="flex-row">
                <span className="apple-badge badge-blue tabular">
                  累計登記總支出：{formatCurrency(reimbSummary.totalAmount)}
                </span>
                <button
                  type="button"
                  className="btn-apple btn-secondary btn-sm"
                  onClick={() =>
                    downloadReimbursementsCsv(
                      state.members,
                      state.reimbursements,
                    )
                  }
                >
                  <Download size={14} /> 匯出財務 CSV 清單
                </button>
              </div>
            </div>

            {reimbSummary.byPayer.length === 0 ? (
              <div className="muted" style={{ fontSize: 13.5 }}>
                目前尚無預支報帳紀錄，任何團員代墊大筆款項或公費皆可於下方直接登記。
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                  gap: 10,
                }}
              >
                {reimbSummary.byPayer.map((p) => (
                  <div
                    key={p.memberId}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 12,
                      background:
                        p.memberId === whoAmIId
                          ? 'var(--apple-blue-tint)'
                          : 'var(--bg-subtle)',
                      border: '0.5px solid var(--separator)',
                    }}
                  >
                    <div className="flex-between">
                      <strong style={{ fontSize: 14 }}>{p.memberName}</strong>
                      <span className="apple-badge badge-neutral tabular">
                        {p.count} 筆
                      </span>
                    </div>
                    <div
                      className="tabular"
                      style={{
                        fontSize: 21,
                        fontWeight: 700,
                        marginTop: 4,
                        color: 'var(--apple-blue)',
                      }}
                    >
                      {formatCurrency(p.totalAdvanced)}
                    </div>
                    <div className="muted tabular" style={{ fontSize: 11.5, marginTop: 2 }}>
                      待結清 {formatCurrency(p.unsettledAdvanced)}
                      {p.settledAdvanced > 0
                        ? ` · 已核對 ${formatCurrency(p.settledAdvanced)}`
                        : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Add Reimbursement Entry Form (Open to All Members without PIN) */}
          <section className="apple-card" aria-label="新增團隊預支報帳">
            <div className="apple-card-title">
              <span>新增預支／公費付款紀錄（全體團員免密碼皆可登記）</span>
            </div>

            <form
              onSubmit={handleReimbursementSubmit}
              className="page-stack"
              style={{ gap: 12 }}
            >
              <div className="grid-3">
                <div className="apple-field">
                  <label className="apple-label" htmlFor="reimb-payer">
                    誰先付款（代墊人）
                  </label>
                  <select
                    id="reimb-payer"
                    className="apple-select"
                    value={effectivePaidBy}
                    onChange={(e) => setPaidByDraft(e.target.value)}
                  >
                    {state.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="apple-field">
                  <label className="apple-label" htmlFor="reimb-title">
                    支出項目名稱
                  </label>
                  <input
                    id="reimb-title"
                    required
                    className="apple-input"
                    placeholder="例：Costco 酒水冰塊採買、停車場費"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>

                <div className="apple-field">
                  <label className="apple-label" htmlFor="reimb-amount">
                    付款金額 (NT$)
                  </label>
                  <input
                    id="reimb-amount"
                    required
                    type="number"
                    min={1}
                    className="apple-input tabular"
                    placeholder="輸入整數金額"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid-3">
                <div className="apple-field">
                  <label className="apple-label" htmlFor="reimb-day">
                    發生時段
                  </label>
                  <select
                    id="reimb-day"
                    className="apple-select"
                    value={dayLabel}
                    onChange={(e) =>
                      setDayLabel(
                        e.target.value as '行前' | 'D1' | 'D2' | 'D3',
                      )
                    }
                  >
                    <option value="行前">行前預付（訂金／場租）</option>
                    <option value="D1">D1 (1/22)</option>
                    <option value="D2">D2 (1/23)</option>
                    <option value="D3">D3 (1/24)</option>
                  </select>
                </div>

                <div className="apple-field">
                  <label className="apple-label" htmlFor="reimb-cat">
                    費用類別
                  </label>
                  <select
                    id="reimb-cat"
                    className="apple-select"
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as ReimbursementCategory)
                    }
                  >
                    {(
                      Object.entries(REIMBURSEMENT_CATEGORY_LABELS) as Array<
                        [ReimbursementCategory, string]
                      >
                    ).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="apple-field">
                  <label className="apple-label" htmlFor="reimb-note">
                    備註（選填）
                  </label>
                  <input
                    id="reimb-note"
                    className="apple-input"
                    placeholder="例：含大冰桶與免洗杯"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex-between">
                <div className="flex-row">
                  <label
                    className="btn-apple btn-secondary btn-sm"
                    style={{ cursor: 'pointer' }}
                  >
                    <Camera size={14} />{' '}
                    {receiptDataUrl ? '已附收據照片（點擊更換）' : '附上收據／發票照片（選填）'}
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={handleReceiptUpload}
                    />
                  </label>
                  {receiptDataUrl && (
                    <button
                      type="button"
                      className="btn-apple btn-danger-tinted btn-sm"
                      onClick={() => setReceiptDataUrl('')}
                    >
                      移除照片
                    </button>
                  )}
                </div>

                <button type="submit" className="btn-apple btn-primary">
                  <Plus size={15} /> 登記這筆報帳
                </button>
              </div>
            </form>
          </section>

          {/* Recorded Reimbursements Table */}
          <section className="apple-card" aria-label="報帳明細列表">
            <div className="apple-card-title">
              <span>已登記報帳明細（共 {state.reimbursements.length} 筆）</span>
              {isAdmin && (
                <span className="muted" style={{ fontSize: 12 }}>
                  管理員可點擊狀態標記「財務已核對結清」
                </span>
              )}
            </div>

            <div className="apple-table-wrap">
              <table className="apple-table">
                <thead>
                  <tr>
                    <th>時段 / 類別</th>
                    <th>支出項目與備註</th>
                    <th>先付款人</th>
                    <th className="num">金額</th>
                    <th>收據</th>
                    <th>財務狀態</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {state.reimbursements.map((item) => {
                    const payerName =
                      memberMap.get(item.paidByMemberId)?.name ??
                      item.paidByMemberId;
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="flex-row" style={{ gap: 5 }}>
                            <span className="apple-badge badge-neutral">
                              {item.dayLabel}
                            </span>
                            <span style={{ fontSize: 12.5 }}>
                              {REIMBURSEMENT_CATEGORY_LABELS[item.category]}
                            </span>
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>{item.title}</div>
                          {item.note && (
                            <div className="muted" style={{ fontSize: 12 }}>
                              {item.note}
                            </div>
                          )}
                        </td>
                        <td>
                          <span className="apple-badge badge-blue">
                            {payerName}
                          </span>
                        </td>
                        <td
                          className="num"
                          style={{ fontWeight: 700, fontSize: 15 }}
                        >
                          {formatCurrency(item.amount)}
                        </td>
                        <td>
                          {item.receiptImageDataUrl ? (
                            <button
                              type="button"
                              className="btn-apple btn-tinted btn-sm"
                              onClick={() =>
                                setPreviewImage(item.receiptImageDataUrl!)
                              }
                            >
                              檢視收據
                            </button>
                          ) : (
                            <span className="muted" style={{ fontSize: 12 }}>
                              無
                            </span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            disabled={!isAdmin}
                            onClick={() => toggleReimbursementSettled(item.id)}
                            className={`apple-badge ${
                              item.settledByTreasurer
                                ? 'badge-green'
                                : 'badge-orange'
                            }`}
                            style={{
                              border: 'none',
                              cursor: isAdmin ? 'pointer' : 'default',
                            }}
                          >
                            {item.settledByTreasurer && (
                              <CheckCircle2 size={11} />
                            )}
                            {item.settledByTreasurer
                              ? '財務已核對'
                              : '待財務結算'}
                          </button>
                        </td>
                        <td className="num">
                          {(isAdmin || item.paidByMemberId === whoAmIId) && (
                            <button
                              type="button"
                              className="apple-icon-btn"
                              style={{ width: 28, height: 28 }}
                              onClick={() => deleteReimbursement(item.id)}
                              title="刪除此筆報帳"
                            >
                              <Trash2
                                size={13}
                                style={{ color: 'var(--apple-red-text)' }}
                              />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* =========================================
         2. 烈美館分房 & 時段工作組分工
         ========================================= */}
      {subTab === 'rooms_duties' && (
        <div className="page-stack" style={{ gap: 16 }}>
          <section className="apple-card" aria-label="烈美館民宿分房">
            <div className="apple-card-title">
              <span className="flex-row">
                <Home size={16} style={{ color: 'var(--apple-blue)' }} />
                <span>烈美館包棟分房表</span>
              </span>
              <div className="flex-row">
                {!isAdmin && (
                  <span className="apple-badge badge-neutral">
                    <Lock size={11} /> 僅管理員可更動分房
                  </span>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    className="btn-apple btn-tinted btn-sm"
                    onClick={addRoom}
                  >
                    <Plus size={13} /> 新增房間
                  </button>
                )}
              </div>
            </div>

            {unroomedStayingMembers.length > 0 && (
              <div
                className="apple-callout callout-orange"
                style={{ marginBottom: 14, fontSize: 13 }}
              >
                尚未排入房間（{unroomedStayingMembers.length} 人）：
                {unroomedStayingMembers.map((m) => m.name).join('、')}
              </div>
            )}

            <div className="grid-3">
              {state.rooms.map((room) => {
                const overCap = room.memberIds.length > room.capacity;
                const fullCap = room.memberIds.length === room.capacity;
                const genderLabel =
                  room.genderHint === 'M'
                    ? '男生房'
                    : room.genderHint === 'F'
                      ? '女生房'
                      : '混宿房';

                return (
                  <div
                    key={room.id}
                    style={{
                      background: 'var(--bg-subtle)',
                      borderRadius: 14,
                      padding: 14,
                      border: overCap
                        ? '1px solid var(--apple-red)'
                        : '0.5px solid var(--separator)',
                    }}
                  >
                    <div
                      className="flex-between"
                      style={{ marginBottom: 8, gap: 6 }}
                    >
                      {isAdmin ? (
                        <input
                          aria-label="房間名稱"
                          className="apple-input"
                          style={{
                            fontWeight: 700,
                            fontSize: 14,
                            padding: '3px 8px',
                          }}
                          value={room.name}
                          onChange={(e) =>
                            updateRoom(room.id, { name: e.target.value })
                          }
                        />
                      ) : (
                        <strong style={{ fontSize: 14.5 }}>{room.name}</strong>
                      )}
                      <div className="flex-row" style={{ gap: 4, flexShrink: 0 }}>
                        <span
                          className={`apple-badge tabular ${
                            overCap
                              ? 'badge-red'
                              : fullCap
                                ? 'badge-green'
                                : 'badge-neutral'
                          }`}
                        >
                          {room.memberIds.length}/{room.capacity} 床
                        </span>
                        {isAdmin && (
                          <button
                            type="button"
                            className="apple-icon-btn"
                            style={{ width: 26, height: 26 }}
                            title="刪除此房間"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `確定要刪除「${room.name}」嗎？房內成員將回到未分房名單。`,
                                )
                              ) {
                                deleteRoom(room.id);
                              }
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Admin Room Meta Controls: capacity, genderHint, note */}
                    {isAdmin ? (
                      <div
                        className="flex-row"
                        style={{ gap: 6, marginBottom: 10 }}
                      >
                        <select
                          aria-label={`${room.name} 房型性別`}
                          className="apple-select"
                          style={{
                            width: 'auto',
                            fontSize: 11.5,
                            padding: '2px 7px',
                          }}
                          value={room.genderHint}
                          onChange={(e) =>
                            updateRoom(room.id, {
                              genderHint: e.target.value as 'M' | 'F' | 'mixed',
                            })
                          }
                        >
                          <option value="M">男生房</option>
                          <option value="F">女生房</option>
                          <option value="mixed">混宿房</option>
                        </select>
                        <div className="flex-row" style={{ gap: 3 }}>
                          <button
                            type="button"
                            className="btn-apple btn-secondary btn-sm tabular"
                            style={{ padding: '2px 7px' }}
                            disabled={room.capacity <= 1}
                            onClick={() =>
                              updateRoom(room.id, {
                                capacity: Math.max(1, room.capacity - 1),
                              })
                            }
                            aria-label={`減少 ${room.name} 人數上限`}
                          >
                            −
                          </button>
                          <select
                            aria-label={`${room.name} 床位上限`}
                            className="apple-select tabular"
                            style={{
                              width: 'auto',
                              fontSize: 11.5,
                              padding: '2px 7px',
                            }}
                            value={room.capacity}
                            onChange={(e) =>
                              updateRoom(room.id, {
                                capacity: Math.max(
                                  1,
                                  Math.min(16, Number(e.target.value) || 4),
                                ),
                              })
                            }
                          >
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(
                              (cap) => (
                                <option key={cap} value={cap}>
                                  上限 {cap} 人
                                </option>
                              ),
                            )}
                          </select>
                          <button
                            type="button"
                            className="btn-apple btn-secondary btn-sm tabular"
                            style={{ padding: '2px 7px' }}
                            disabled={room.capacity >= 12}
                            onClick={() =>
                              updateRoom(room.id, {
                                capacity: Math.min(12, room.capacity + 1),
                              })
                            }
                            aria-label={`增加 ${room.name} 人數上限`}
                          >
                            +
                          </button>
                        </div>
                        <input
                          aria-label={`${room.name} 備註`}
                          className="apple-input"
                          style={{
                            flex: 1,
                            minWidth: 90,
                            fontSize: 11.5,
                            padding: '2px 7px',
                          }}
                          placeholder="房間備註（例：2F 衛浴）"
                          value={room.note ?? ''}
                          onChange={(e) =>
                            updateRoom(room.id, { note: e.target.value })
                          }
                        />
                      </div>
                    ) : (
                      <div
                        className="flex-row muted"
                        style={{ gap: 6, fontSize: 12, marginBottom: 8 }}
                      >
                        <span
                          className={`apple-badge ${
                            room.genderHint === 'F'
                              ? 'badge-pink'
                              : room.genderHint === 'M'
                                ? 'badge-blue'
                                : 'badge-neutral'
                          }`}
                          style={{ padding: '1px 7px', fontSize: 10.5 }}
                        >
                          {genderLabel}
                        </span>
                        {room.note && <span>{room.note}</span>}
                      </div>
                    )}

                    <div className="flex-row" style={{ gap: 6 }}>
                      {room.memberIds.map((mid) => {
                        const m = memberMap.get(mid);
                        if (!m) return null;
                        return (
                          <span
                            key={mid}
                            className={`apple-badge ${
                              mid === whoAmIId ? 'badge-blue' : 'badge-green'
                            }`}
                            style={{ padding: '4px 10px', fontSize: 12.5 }}
                          >
                            {m.name}
                            {isAdmin && (
                              <button
                                type="button"
                                style={{
                                  border: 'none',
                                  background: 'none',
                                  cursor: 'pointer',
                                  marginLeft: 4,
                                  fontWeight: 800,
                                  color: 'inherit',
                                }}
                                title={`將 ${m.name} 移出此房`}
                                onClick={() => assignMemberToRoom(mid, null)}
                              >
                                ×
                              </button>
                            )}
                          </span>
                        );
                      })}

                      {isAdmin && (
                        <select
                          aria-label={`排入或調動成員至 ${room.name}`}
                          className="apple-select"
                          style={{
                            width: 'auto',
                            fontSize: 12,
                            padding: '3px 8px',
                          }}
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              assignMemberToRoom(e.target.value, room.id);
                            }
                          }}
                        >
                          <option value="">+ 排入／換房…</option>
                          {state.members
                            .filter(
                              (m) =>
                                m.staysAtHomestay &&
                                !room.memberIds.includes(m.id),
                            )
                            .map((m) => {
                              const curRoom = memberRoomMap.get(m.id);
                              return (
                                <option key={m.id} value={m.id}>
                                  {m.name} ({m.gender === 'F' ? '女' : '男'})
                                  {curRoom
                                    ? ` · 目前在 ${curRoom.split('·')[0].trim()}`
                                    : ' · 未分房'}
                                </option>
                              );
                            })}
                        </select>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="apple-card" aria-label="時段工作組分工">
            <div className="apple-card-title">
              <span className="flex-row">
                <ClipboardList
                  size={16}
                  style={{ color: 'var(--apple-blue)' }}
                />
                <span>三日時段分工表（自由加入／提議新團隊・管理員審核）</span>
              </span>
              <div className="flex-row" style={{ gap: 6 }}>
                {!isAdmin && (
                  <div className="flex-row" style={{ gap: 6 }}>
                    <span className="muted" style={{ fontSize: 12 }}>
                      以身分登記：
                    </span>
                    <select
                      aria-label="選擇登記分工的成員"
                      className="apple-select"
                      style={{
                        width: 'auto',
                        fontSize: 12,
                        padding: '3px 8px',
                      }}
                      value={effectiveDutyApplicant}
                      onChange={(e) => setDutyApplicantDraft(e.target.value)}
                    >
                      {state.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <button
                  type="button"
                  className="btn-apple btn-tinted btn-sm"
                  onClick={() => setShowProposeDutyForm((v) => !v)}
                >
                  <Plus size={13} />{' '}
                  {isAdmin ? '新增分工團隊' : '提議新增分工團隊'}
                </button>
              </div>
            </div>

            {showProposeDutyForm && (
              <form
                onSubmit={handleProposeDutySubmit}
                style={{
                  marginBottom: 14,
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
                    {isAdmin
                      ? '新增分工團隊（管理員直接上架）'
                      : '自由提議新增分工團隊（送出後由管理員審核上架）'}
                  </strong>
                  <button
                    type="button"
                    className="btn-apple btn-secondary btn-sm"
                    onClick={() => setShowProposeDutyForm(false)}
                  >
                    <X size={13} /> 收合
                  </button>
                </div>
                <div className="grid-3">
                  <div className="apple-field">
                    <label className="apple-label">組別代號（選填）</label>
                    <input
                      className="apple-input"
                      placeholder="例：H（留空自動編號）"
                      value={newDutyForm.code}
                      onChange={(e) =>
                        setNewDutyForm({ ...newDutyForm, code: e.target.value })
                      }
                    />
                  </div>
                  <div className="apple-field">
                    <label className="apple-label">分工團隊名稱</label>
                    <input
                      required
                      className="apple-input"
                      placeholder="例：D2 深夜宵夜採買組"
                      value={newDutyForm.title}
                      onChange={(e) =>
                        setNewDutyForm({
                          ...newDutyForm,
                          title: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="apple-field">
                    <label className="apple-label">負責時段</label>
                    <input
                      className="apple-input tabular"
                      placeholder="例：1/23 23:30"
                      value={newDutyForm.timeLabel}
                      onChange={(e) =>
                        setNewDutyForm({
                          ...newDutyForm,
                          timeLabel: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>
                <div className="grid-3">
                  <div className="apple-field" style={{ gridColumn: 'span 2' }}>
                    <label className="apple-label">分工內容說明</label>
                    <input
                      className="apple-input"
                      placeholder="請簡述本組要協助的事項"
                      value={newDutyForm.description}
                      onChange={(e) =>
                        setNewDutyForm({
                          ...newDutyForm,
                          description: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="apple-field">
                    <label className="apple-label">預計人數</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      className="apple-input tabular"
                      value={newDutyForm.targetCount}
                      onChange={(e) =>
                        setNewDutyForm({
                          ...newDutyForm,
                          targetCount: Number(e.target.value) || 3,
                        })
                      }
                    />
                  </div>
                </div>
                <div className="flex-between">
                  <label className="flex-row" style={{ fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={newDutyForm.alsoJoin}
                      onChange={(e) =>
                        setNewDutyForm({
                          ...newDutyForm,
                          alsoJoin: e.target.checked,
                        })
                      }
                    />
                    我同時報名加入此分工團隊
                  </label>
                  <button type="submit" className="btn-apple btn-primary btn-sm">
                    {isAdmin ? '確認新增團隊' : '送出團隊提議（待審核）'}
                  </button>
                </div>
              </form>
            )}

            {isAdmin && pendingDutyCount > 0 && (
              <div
                className="apple-callout callout-orange"
                style={{ marginBottom: 14, fontSize: 13 }}
              >
                🔔 目前有 <strong>{pendingDutyCount}</strong>{' '}
                筆團員分工登記或新分工團隊提議待審核，請於下方各組點選「核准」或「婉拒」。
              </div>
            )}

            {!isAdmin && (
              <div
                className="apple-callout callout-blue"
                style={{ marginBottom: 14, fontSize: 12.5, padding: '9px 13px' }}
              >
                💡 團員可自由點選現有組別的「登記加入」，或點上方「提議新增分工團隊」自行建立分工項目，皆由管理員審核通過後正式生效。
              </div>
            )}

            <div className="grid-2">
              {state.duties.map((duty) => {
                const isPendingGroup = duty.approvalStatus === 'pending';
                const pendingIds = duty.pendingMemberIds ?? [];
                const alreadyInDuty = duty.memberIds.includes(
                  effectiveDutyApplicant,
                );
                const alreadyPending = pendingIds.includes(
                  effectiveDutyApplicant,
                );
                const proposerName = duty.proposedByMemberId
                  ? memberMap.get(duty.proposedByMemberId)?.name
                  : undefined;

                return (
                  <div
                    key={duty.id}
                    style={{
                      background: isPendingGroup
                        ? 'var(--apple-orange-tint)'
                        : 'var(--bg-subtle)',
                      borderRadius: 14,
                      padding: 14,
                      border:
                        isPendingGroup || (isAdmin && pendingIds.length > 0)
                          ? '1px solid var(--apple-orange)'
                          : '0.5px solid var(--separator)',
                    }}
                  >
                    <div className="flex-between" style={{ marginBottom: 6, gap: 6 }}>
                      <div className="flex-row" style={{ gap: 6, flex: 1 }}>
                        {isAdmin ? (
                          <input
                            aria-label="組別代號"
                            className="apple-input"
                            style={{
                              width: 44,
                              textAlign: 'center',
                              fontWeight: 700,
                              fontSize: 12,
                              padding: '2px 4px',
                            }}
                            value={duty.code}
                            onChange={(e) =>
                              updateDutyGroup(duty.id, { code: e.target.value })
                            }
                          />
                        ) : (
                          <span className="apple-badge badge-indigo">
                            {duty.code} 組
                          </span>
                        )}
                        {isAdmin ? (
                          <input
                            aria-label="工作組名稱"
                            className="apple-input"
                            style={{
                              fontWeight: 700,
                              fontSize: 14,
                              padding: '2px 7px',
                              flex: 1,
                            }}
                            value={duty.title}
                            onChange={(e) =>
                              updateDutyGroup(duty.id, {
                                title: e.target.value,
                              })
                            }
                          />
                        ) : (
                          <strong style={{ fontSize: 14.5 }}>
                            {duty.title}
                          </strong>
                        )}
                      </div>
                      <div className="flex-row" style={{ gap: 5 }}>
                        {isPendingGroup && (
                          <span className="apple-badge badge-orange">
                            ⏳ 新團隊待審
                          </span>
                        )}
                        {isAdmin ? (
                          <>
                            <input
                              aria-label="目標人數"
                              type="number"
                              min={1}
                              max={20}
                              className="apple-input tabular"
                              style={{
                                width: 52,
                                fontSize: 11.5,
                                padding: '2px 5px',
                                textAlign: 'center',
                              }}
                              value={duty.targetCount}
                              onChange={(e) =>
                                updateDutyGroup(duty.id, {
                                  targetCount: Math.max(
                                    1,
                                    Number(e.target.value) || 1,
                                  ),
                                })
                              }
                            />
                            <input
                              aria-label="負責時段"
                              className="apple-input tabular"
                              style={{
                                width: 92,
                                fontSize: 11.5,
                                padding: '2px 6px',
                              }}
                              value={duty.timeLabel}
                              onChange={(e) =>
                                updateDutyGroup(duty.id, {
                                  timeLabel: e.target.value,
                                })
                              }
                            />
                          </>
                        ) : (
                          <>
                            <span className="apple-badge badge-neutral tabular">
                              {duty.memberIds.length}/{duty.targetCount} 人
                            </span>
                            <span className="muted tabular" style={{ fontSize: 12 }}>
                              {duty.timeLabel}
                            </span>
                          </>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            className="apple-icon-btn"
                            style={{ width: 26, height: 26 }}
                            onClick={() => deleteDutyGroup(duty.id)}
                            title="刪除此工作組"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>

                    {isAdmin ? (
                      <input
                        aria-label="任務說明"
                        className="apple-input"
                        style={{
                          fontSize: 12.5,
                          padding: '3px 8px',
                          marginBottom: 8,
                        }}
                        value={duty.description}
                        onChange={(e) =>
                          updateDutyGroup(duty.id, {
                            description: e.target.value,
                          })
                        }
                      />
                    ) : (
                      <p
                        className="muted"
                        style={{ margin: '0 0 8px', fontSize: 12.5 }}
                      >
                        {duty.description}
                        {proposerName ? ` · 提議人：${proposerName}` : ''}
                      </p>
                    )}

                    {/* Pending whole-group proposal actions */}
                    {isPendingGroup && (
                      <div
                        className="flex-between"
                        style={{
                          marginBottom: 8,
                          paddingBottom: 8,
                          borderBottom: '0.5px dashed var(--separator)',
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12,
                            color: 'var(--apple-orange-text)',
                            fontWeight: 600,
                          }}
                        >
                          提議人：{proposerName ?? '團員'}（核准後自動啟用）
                        </span>
                        <div className="flex-row" style={{ gap: 6 }}>
                          {isAdmin && (
                            <button
                              type="button"
                              className="btn-apple btn-sm"
                              style={{
                                background: 'var(--apple-green)',
                                color: '#fff',
                              }}
                              onClick={() => approveDutyGroup(duty.id)}
                            >
                              <Check size={12} /> 核准上架
                            </button>
                          )}
                          {(isAdmin ||
                            duty.proposedByMemberId === whoAmIId ||
                            duty.proposedByMemberId ===
                              effectiveDutyApplicant) && (
                            <button
                              type="button"
                              className="btn-apple btn-danger-tinted btn-sm"
                              onClick={() => deleteDutyGroup(duty.id)}
                            >
                              {isAdmin ? '退回刪除' : '撤回提議'}
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Approved members */}
                    {!isPendingGroup && (
                      <div className="flex-row" style={{ gap: 6 }}>
                        {duty.memberIds.map((mid) => {
                          const m = memberMap.get(mid);
                          if (!m) return null;
                          return (
                            <span
                              key={mid}
                              className={`apple-badge ${
                                mid === whoAmIId ? 'badge-blue' : 'badge-neutral'
                              }`}
                            >
                              {m.name}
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
                                  onClick={() => toggleMemberInDuty(duty.id, mid)}
                                >
                                  ×
                                </button>
                              )}
                            </span>
                          );
                        })}

                        {isAdmin && (
                          <select
                            aria-label="直接指派組員"
                            className="apple-select"
                            style={{
                              width: 'auto',
                              fontSize: 12,
                              padding: '2px 7px',
                            }}
                            value=""
                            onChange={(e) => {
                              if (e.target.value) {
                                toggleMemberInDuty(duty.id, e.target.value);
                              }
                            }}
                          >
                            <option value="">+ 直接指派…</option>
                            {state.members
                              .filter((m) => !duty.memberIds.includes(m.id))
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                          </select>
                        )}

                        {!isAdmin && !alreadyInDuty && !alreadyPending && (
                          <button
                            type="button"
                            className="btn-apple btn-tinted btn-sm"
                            onClick={() =>
                              requestJoinDuty(duty.id, effectiveDutyApplicant)
                            }
                          >
                            <Hand size={12} /> 登記加入
                          </button>
                        )}
                      </div>
                    )}

                    {/* Pending duty signups */}
                    {!isPendingGroup && pendingIds.length > 0 && (
                      <div
                        style={{
                          marginTop: 10,
                          paddingTop: 8,
                          borderTop: '0.5px dashed var(--separator)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: 'var(--apple-orange-text)',
                          }}
                        >
                          ⏳ 待管理員審核（{pendingIds.length} 人）：
                        </div>
                        <div className="flex-row" style={{ gap: 6 }}>
                          {pendingIds.map((pid) => {
                            const m = memberMap.get(pid);
                            const name = m?.name ?? pid;
                            return (
                              <span
                                key={pid}
                                className="apple-badge badge-orange"
                                style={{ gap: 6, padding: '4px 9px' }}
                              >
                                <span>{name}</span>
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
                                        approveDutySignup(duty.id, pid)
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
                                        rejectDutySignup(duty.id, pid)
                                      }
                                    >
                                      婉拒
                                    </button>
                                  </>
                                ) : (
                                  (pid === whoAmIId ||
                                    pid === effectiveDutyApplicant) && (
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
                                        cancelDutySignup(duty.id, pid)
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
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* =========================================
         3. 人員名單管理 (21 人)
         ========================================= */}
      {subTab === 'roster' && (
        <section className="apple-card" aria-label="團員名單管理">
          <div className="apple-card-title">
            <span>
              全體團員名單（共 {state.members.length} 人：男{' '}
              {state.members.filter((m) => m.gender === 'M').length} 人 ／ 女{' '}
              {state.members.filter((m) => m.gender === 'F').length} 人）
            </span>
            {isAdmin && (
              <button
                type="button"
                className="btn-apple btn-primary btn-sm"
                onClick={() => setShowAddMember((v) => !v)}
              >
                <UserPlus size={14} /> 新增成員
              </button>
            )}
          </div>

          {/* Inline Position Preference Editor Card */}
          {editingPosMemberId && memberMap.get(editingPosMemberId) && (
            <div
              style={{
                marginBottom: 14,
                padding: 14,
                borderRadius: 12,
                background: 'var(--bg-subtle)',
                border: '1px solid rgba(0, 122, 255, 0.25)',
              }}
            >
              <div className="flex-between" style={{ marginBottom: 8 }}>
                <div>
                  <strong style={{ fontSize: 14 }}>
                    🏐 編輯「{memberMap.get(editingPosMemberId)?.name}」排球專位志願序
                  </strong>
                  <span
                    className={`apple-badge ${
                      posValidation.valid ? 'badge-green' : 'badge-orange'
                    }`}
                    style={{ marginLeft: 8 }}
                  >
                    {posValidation.valid
                      ? `✓ 已選 ${posValidation.count} 個專位`
                      : `⚠️ ${posValidation.error}`}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-apple btn-secondary btn-sm"
                  onClick={() => setEditingPosMemberId(null)}
                >
                  <X size={13} /> 收合
                </button>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: 8,
                  marginBottom: 10,
                }}
              >
                {VOLLEYBALL_POSITIONS.map((posInfo) => {
                  const pos = posInfo.key;
                  const curRank = posDraft[pos] ?? null;
                  return (
                    <div
                      key={pos}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: 'var(--bg-elevated)',
                        border: '0.5px solid var(--separator)',
                      }}
                    >
                      <div
                        className="flex-between"
                        style={{ marginBottom: 6 }}
                      >
                        <strong style={{ fontSize: 13 }}>
                          {posInfo.label} ({pos})
                        </strong>
                        <span className="muted" style={{ fontSize: 11.5 }}>
                          {curRank ? `志願 ${curRank}` : '不打'}
                        </span>
                      </div>
                      <div className="flex-row" style={{ gap: 4 }}>
                        {([null, 1, 2, 3, 4] as Array<PositionRank | null>).map(
                          (rk) => (
                            <button
                              key={rk === null ? 'none' : rk}
                              type="button"
                              className={`btn-apple btn-sm ${
                                curRank === rk ? 'btn-primary' : 'btn-secondary'
                              }`}
                              style={{ padding: '3px 7px', fontSize: 11 }}
                              onClick={() => setRosterPosRank(pos, rk)}
                            >
                              {rk === null ? '不打' : `志願${rk}`}
                            </button>
                          ),
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex-row" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn-apple btn-primary btn-sm"
                  disabled={!posValidation.valid}
                  onClick={() => {
                    if (
                      updateMemberPositionPrefs(editingPosMemberId, posDraft)
                    ) {
                      setEditingPosMemberId(null);
                    }
                  }}
                >
                  <Check size={13} /> 儲存志願序
                </button>
                <span className="muted" style={{ fontSize: 12 }}>
                  同一志願可複選多個位置，至少需選 2 個位置
                </span>
              </div>
            </div>
          )}

          {isAdmin && showAddMember && (
            <form
              onSubmit={handleCreateMember}
              style={{
                marginBottom: 14,
                padding: 14,
                borderRadius: 12,
                background: 'var(--bg-subtle)',
              }}
              className="page-stack"
            >
              <div className="flex-between">
                <strong style={{ fontSize: 13.5 }}>新增團員</strong>
                <button
                  type="button"
                  className="btn-apple btn-secondary btn-sm"
                  onClick={() => setShowAddMember(false)}
                >
                  <X size={13} /> 收合
                </button>
              </div>
              <div className="grid-3">
                <div className="apple-field">
                  <label className="apple-label">姓名／暱稱</label>
                  <input
                    required
                    className="apple-input"
                    value={newMember.name}
                    onChange={(e) =>
                      setNewMember({ ...newMember, name: e.target.value })
                    }
                    placeholder="例：小傑"
                  />
                </div>
                <div className="apple-field">
                  <label className="apple-label">性別</label>
                  <select
                    className="apple-select"
                    value={newMember.gender}
                    onChange={(e) =>
                      setNewMember({
                        ...newMember,
                        gender: e.target.value as Gender,
                      })
                    }
                  >
                    <option value="M">男 (M)</option>
                    <option value="F">女 (F)</option>
                  </select>
                </div>
                <div className="apple-field">
                  <label className="apple-label">居住／上車區域</label>
                  <input
                    className="apple-input"
                    value={newMember.pickupLabel}
                    onChange={(e) =>
                      setNewMember({
                        ...newMember,
                        pickupLabel: e.target.value,
                      })
                    }
                    placeholder="例：內湖"
                  />
                </div>
              </div>
              <div className="flex-row">
                <label className="flex-row" style={{ fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={newMember.canDrive}
                    onChange={(e) =>
                      setNewMember({ ...newMember, canDrive: e.target.checked })
                    }
                  />
                  可出車擔任車長
                </label>
                <label className="flex-row" style={{ fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={newMember.staysAtHomestay}
                    onChange={(e) =>
                      setNewMember({
                        ...newMember,
                        staysAtHomestay: e.target.checked,
                      })
                    }
                  />
                  入住包棟
                </label>
                <button type="submit" className="btn-apple btn-primary btn-sm">
                  確認新增成員
                </button>
              </div>
            </form>
          )}

          <div className="apple-table-wrap">
            <table className="apple-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>姓名</th>
                  <th>性別</th>
                  <th>居住／上車區域</th>
                  <th>排球專位志願</th>
                  <th>出車狀態</th>
                  <th>包棟住宿</th>
                  <th>分隊戰力權重</th>
                  {isAdmin && <th />}
                </tr>
              </thead>
              <tbody>
                {state.members.map((m, idx) => (
                  <tr key={m.id}>
                    <td className="tabular">{idx + 1}</td>
                    <td style={{ fontWeight: 700 }}>
                      {isAdmin ? (
                        <input
                          className="apple-input"
                          style={{ padding: '3px 8px', width: 130 }}
                          value={m.name}
                          onChange={(e) =>
                            updateMember(m.id, { name: e.target.value })
                          }
                        />
                      ) : (
                        m.name
                      )}
                    </td>
                    <td>
                      {isAdmin ? (
                        <select
                          aria-label={`${m.name} 性別`}
                          className="apple-select"
                          style={{
                            width: 'auto',
                            padding: '2px 6px',
                            fontSize: 12,
                          }}
                          value={m.gender}
                          onChange={(e) =>
                            updateMember(m.id, {
                              gender: e.target.value as Gender,
                            })
                          }
                        >
                          <option value="M">男</option>
                          <option value="F">女</option>
                        </select>
                      ) : (
                        <span
                          className={`apple-badge ${
                            m.gender === 'F' ? 'badge-pink' : 'badge-blue'
                          }`}
                        >
                          {m.gender === 'F' ? '女' : '男'}
                        </span>
                      )}
                    </td>
                    <td>
                      {isAdmin ? (
                        <input
                          className="apple-input"
                          style={{ padding: '3px 8px', width: 115 }}
                          value={m.pickupLabel}
                          onChange={(e) =>
                            updateMember(m.id, { pickupLabel: e.target.value })
                          }
                        />
                      ) : (
                        m.pickupLabel
                      )}
                    </td>
                    <td>
                      <div className="flex-row" style={{ gap: 5 }}>
                        <span style={{ fontSize: 12 }}>
                          {formatPositionPrefsSummary(m.positionPrefs)}
                        </span>
                        <button
                          type="button"
                          className="btn-apple btn-secondary btn-sm"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                          onClick={() => openRosterPositionEditor(m.id)}
                          title={`設定 ${m.name} 的排球專位志願序`}
                        >
                          <Target size={11} /> 設定
                        </button>
                      </div>
                    </td>
                    <td>
                      {isAdmin ? (
                        <button
                          type="button"
                          className={`apple-badge ${
                            m.canDrive ? 'badge-green' : 'badge-neutral'
                          }`}
                          style={{ border: 'none', cursor: 'pointer' }}
                          onClick={() =>
                            updateMember(m.id, {
                              canDrive: !m.canDrive,
                              carNote: !m.canDrive ? '可出車' : '無法出車',
                            })
                          }
                        >
                          {m.canDrive ? '🚗 可出車' : '無法出車'}
                        </button>
                      ) : (
                        <span
                          className={`apple-badge ${
                            m.canDrive ? 'badge-green' : 'badge-neutral'
                          }`}
                        >
                          {m.canDrive ? '🚗 可出車' : '無法出車'}
                        </span>
                      )}
                    </td>
                    <td>
                      {isAdmin ? (
                        <button
                          type="button"
                          className={`apple-badge ${
                            m.staysAtHomestay ? 'badge-blue' : 'badge-neutral'
                          }`}
                          style={{ border: 'none', cursor: 'pointer' }}
                          onClick={() =>
                            updateMember(m.id, {
                              staysAtHomestay: !m.staysAtHomestay,
                            })
                          }
                        >
                          {m.staysAtHomestay ? '入住' : '不住宿'}
                        </button>
                      ) : (
                        <span>{m.staysAtHomestay ? '入住' : '不住宿'}</span>
                      )}
                    </td>
                    <td>
                      {isAdmin ? (
                        <select
                          aria-label={`${m.name} 戰力評分`}
                          className="apple-select tabular"
                          style={{
                            width: 'auto',
                            padding: '2px 8px',
                            fontSize: 12.5,
                          }}
                          value={m.skillRating ?? 3}
                          onChange={(e) =>
                            updateMember(m.id, {
                              skillRating: Number(e.target.value),
                            })
                          }
                        >
                          {[1, 2, 3, 4, 5].map((lv) => (
                            <option key={lv} value={lv}>
                              {'★'.repeat(lv)} ({lv})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="muted tabular">
                          {'★'.repeat(m.skillRating ?? 3)}
                        </span>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="num">
                        <button
                          type="button"
                          className="apple-icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() => {
                            if (window.confirm(`確定要移除「${m.name}」嗎？`)) {
                              deleteMember(m.id);
                            }
                          }}
                        >
                          <Trash2
                            size={13}
                            style={{ color: 'var(--apple-red-text)' }}
                          />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Receipt Image Lightbox */}
      {previewImage && (
        <div
          className="apple-sheet-backdrop"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="apple-sheet"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 520, textAlign: 'center' }}
          >
            <div className="flex-between" style={{ marginBottom: 10 }}>
              <strong>報帳收據／發票預覽</strong>
              <button
                type="button"
                className="apple-icon-btn"
                onClick={() => setPreviewImage(null)}
              >
                <X size={16} />
              </button>
            </div>
            <img
              src={previewImage}
              alt="報帳收據照片"
              style={{
                maxWidth: '100%',
                maxHeight: '70vh',
                borderRadius: 12,
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
