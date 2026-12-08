import { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  Download,
  Home,
  Plus,
  Receipt,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useTrip } from '../../context/TripContext';
import type { Gender, ReimbursementCategory } from '../../types/trip';
import {
  downloadReimbursementsCsv,
  formatCurrency,
  REIMBURSEMENT_CATEGORY_LABELS,
  summarizeReimbursements,
} from '../../utils/reimbursementEngine';

type LogisticsSubTab = 'reimburse' | 'rooms_duties' | 'roster';

/**
 * 將收據圖片於前端壓縮至寬度 <= 900px JPEG，避免佔滿儲存空間
 */
function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('解析圖片失敗'));
      img.onload = () => {
        const maxW = 900;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function LogisticsTab() {
  const {
    state,
    whoAmIId,
    isAdmin,
    addReimbursement,
    toggleReimbursementSettled,
    deleteReimbursement,
    addRoom,
    updateRoom,
    deleteRoom,
    assignMemberToRoom,
    addDutyGroup,
    updateDutyGroup,
    deleteDutyGroup,
    toggleMemberInDuty,
    addMember,
    updateMember,
    deleteMember,
    showToast,
  } = useTrip();

  const [subTab, setSubTab] = useState<LogisticsSubTab>('reimburse');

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

  // 尚未分房且需住宿之團員
  const assignedRoomIds = new Set(state.rooms.flatMap((r) => r.memberIds));
  const unroomedStayingMembers = state.members.filter(
    (m) => m.staysAtHomestay && !assignedRoomIds.has(m.id),
  );

  return (
    <div className="page-stack">
      <div className="section-header">
        <div>
          <h2 className="section-title">團隊報帳・烈美館分房分工・人員名單</h2>
          <p className="section-subtitle">
            財務報帳僅需紀錄「誰先付款」與預支金額，後續交由財務匯出統一結算；無須操作繁瑣拆帳矩陣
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

            {unroomedStayingMembers.length > 0 && (
              <div
                className="apple-callout callout-orange"
                style={{ marginBottom: 14, fontSize: 13 }}
              >
                尚未排入房間：
                {unroomedStayingMembers.map((m) => m.name).join('、')}
              </div>
            )}

            <div className="grid-3">
              {state.rooms.map((room) => (
                <div
                  key={room.id}
                  style={{
                    background: 'var(--bg-subtle)',
                    borderRadius: 14,
                    padding: 14,
                    border: '0.5px solid var(--separator)',
                  }}
                >
                  <div className="flex-between" style={{ marginBottom: 10 }}>
                    {isAdmin ? (
                      <input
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
                    <div className="flex-row" style={{ gap: 4 }}>
                      <span className="apple-badge badge-neutral tabular">
                        {room.memberIds.length}/{room.capacity} 床
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          className="apple-icon-btn"
                          style={{ width: 26, height: 26 }}
                          onClick={() => deleteRoom(room.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>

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
                              }}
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
                        aria-label="加入室友"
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
                        <option value="">+ 排入成員…</option>
                        {state.members
                          .filter(
                            (m) =>
                              m.staysAtHomestay &&
                              !room.memberIds.includes(m.id),
                          )
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                      </select>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="apple-card" aria-label="時段工作組分工">
            <div className="apple-card-title">
              <span className="flex-row">
                <ClipboardList
                  size={16}
                  style={{ color: 'var(--apple-blue)' }}
                />
                <span>三日時段分工表</span>
              </span>
              {isAdmin && (
                <button
                  type="button"
                  className="btn-apple btn-tinted btn-sm"
                  onClick={addDutyGroup}
                >
                  <Plus size={13} /> 新增工作組
                </button>
              )}
            </div>

            <div className="grid-2">
              {state.duties.map((duty) => (
                <div
                  key={duty.id}
                  style={{
                    background: 'var(--bg-subtle)',
                    borderRadius: 14,
                    padding: 14,
                    border: '0.5px solid var(--separator)',
                  }}
                >
                  <div className="flex-between" style={{ marginBottom: 6 }}>
                    <div className="flex-row" style={{ gap: 6 }}>
                      <span className="apple-badge badge-indigo">
                        {duty.code} 組
                      </span>
                      {isAdmin ? (
                        <input
                          className="apple-input"
                          style={{
                            fontWeight: 700,
                            fontSize: 14,
                            padding: '2px 7px',
                          }}
                          value={duty.title}
                          onChange={(e) =>
                            updateDutyGroup(duty.id, { title: e.target.value })
                          }
                        />
                      ) : (
                        <strong style={{ fontSize: 14.5 }}>{duty.title}</strong>
                      )}
                    </div>
                    <div className="flex-row" style={{ gap: 5 }}>
                      <span className="muted tabular" style={{ fontSize: 12 }}>
                        {duty.timeLabel}
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          className="apple-icon-btn"
                          style={{ width: 26, height: 26 }}
                          onClick={() => deleteDutyGroup(duty.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>

                  <p
                    className="muted"
                    style={{ margin: '0 0 8px', fontSize: 12.5 }}
                  >
                    {duty.description}
                  </p>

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
                        aria-label="指派組員"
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
                        <option value="">+ 指派…</option>
                        {state.members
                          .filter((m) => !duty.memberIds.includes(m.id))
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                      </select>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* =========================================
         3. 人員名單管理 (21 人)
         ========================================= */}
      {subTab === 'roster' && (
        <section className="apple-card" aria-label="21人團員名單管理">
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
                  入住烈美館包棟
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
                          style={{ padding: '3px 8px', width: 140 }}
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
                      <span
                        className={`apple-badge ${
                          m.gender === 'F' ? 'badge-pink' : 'badge-blue'
                        }`}
                      >
                        {m.gender === 'F' ? '女' : '男'}
                      </span>
                    </td>
                    <td>
                      {isAdmin ? (
                        <input
                          className="apple-input"
                          style={{ padding: '3px 8px', width: 130 }}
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
