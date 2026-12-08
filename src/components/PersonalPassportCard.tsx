import { Car, ClipboardList, Home, Receipt, Trophy } from 'lucide-react';
import { useTrip } from '../context/TripContext';
import { calculateCarRouteSchedule } from '../utils/carpoolRouteEngine';
import { formatCurrency } from '../utils/reimbursementEngine';

export function PersonalPassportCard() {
  const {
    state,
    whoAmIId,
    setWhoAmIId,
    setActiveTab,
    setFocusedMapLeg,
    setFocusedSessionId,
  } = useTrip();

  if (!whoAmIId) return null;
  const member = state.members.find((m) => m.id === whoAmIId);
  if (!member) return null;

  const memberNameMap = new Map(state.members.map((m) => [m.id, m.name]));

  // 查詢去程車次與停靠站預估上車時間
  const findOutboundBoarding = () => {
    for (const car of state.carsByLeg.outbound) {
      const schedule = calculateCarRouteSchedule(car);
      if (car.driverId === member.id) {
        return {
          car,
          roleLabel: '車長',
          stationLabel: car.originLabel,
          clockLabel: `${schedule.driverDepartureClock} 發車`,
          arrivalLabel: `${schedule.destinationArrivalClock} 抵球館`,
        };
      }
      for (const st of schedule.stopsSchedule) {
        if (st.passengerIds.includes(member.id)) {
          const driverName = car.driverId
            ? (memberNameMap.get(car.driverId) ?? '')
            : '';
          return {
            car,
            roleLabel: driverName ? `車長 ${driverName}` : '乘客',
            stationLabel: `第 ${st.orderIndex} 站：${st.label}`,
            clockLabel: `預估 ${st.arrivalClock} 上車`,
            arrivalLabel: `${schedule.destinationArrivalClock} 抵球館`,
          };
        }
      }
    }
    return null;
  };

  const outbound = findOutboundBoarding();
  const room = state.rooms.find((r) => r.memberIds.includes(member.id));
  const myDuties = state.duties.filter((d) => d.memberIds.includes(member.id));

  // 查詢各排球場次第一輪分隊
  const mySessions = state.volleyballSessions
    .filter((s) => s.attendeeIds.includes(member.id))
    .map((s) => {
      const r1 = s.drafts.R1 ?? {};
      const teamKey =
        Object.keys(r1).find((tk) => (r1[tk] ?? []).includes(member.id)) ?? '-';
      return { id: s.id, title: s.title, teamKey };
    });

  // 查詢個人已登記代墊總額
  const myAdvancedTotal = state.reimbursements
    .filter((r) => r.paidByMemberId === member.id)
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  return (
    <section className="passport-card" aria-label="個人專屬旅程卡">
      <div className="passport-header">
        <div className="flex-row">
          <span style={{ fontWeight: 700, fontSize: 16 }}>
            {member.name} 的個人行程摘要
          </span>
          <span
            className="apple-badge"
            style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}
          >
            上車區域：{member.pickupLabel}
          </span>
        </div>

        <button
          type="button"
          className="btn-apple btn-sm"
          style={{
            background: 'rgba(255,255,255,0.2)',
            color: '#fff',
            border: 'none',
          }}
          onClick={() => setWhoAmIId('')}
        >
          收合個人視角
        </button>
      </div>

      <div className="passport-grid">
        <div
          className="passport-cell"
          style={{ cursor: 'pointer' }}
          onClick={() => {
            setFocusedMapLeg('outbound');
            setActiveTab('map');
          }}
        >
          <div className="flex-row muted" style={{ fontSize: 12, marginBottom: 4 }}>
            <Car size={14} /> 1/22 去程乘車與預估時間
          </div>
          {outbound ? (
            <>
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                {outbound.car.name}（{outbound.roleLabel}）
              </div>
              <div
                className="tabular"
                style={{
                  fontSize: 12.5,
                  marginTop: 2,
                  color: 'var(--apple-blue)',
                  fontWeight: 600,
                }}
              >
                {outbound.clockLabel} · {outbound.stationLabel}
              </div>
            </>
          ) : (
            <div className="muted" style={{ fontSize: 13 }}>
              自行前往或待排入車次（點擊查看分車地圖）
            </div>
          )}
        </div>

        <div
          className="passport-cell"
          style={{ cursor: 'pointer' }}
          onClick={() => {
            if (mySessions[0]) setFocusedSessionId(mySessions[0].id);
            setActiveTab('volleyball');
          }}
        >
          <div className="flex-row muted" style={{ fontSize: 12, marginBottom: 4 }}>
            <Trophy size={14} /> 我的排球場次與首輪隊別
          </div>
          {mySessions.length === 0 ? (
            <div className="muted" style={{ fontSize: 13 }}>
              尚未勾選參與排球場次
            </div>
          ) : (
            <div className="flex-row" style={{ gap: 5 }}>
              {mySessions.map((ms) => (
                <span
                  key={ms.id}
                  className="apple-badge badge-blue"
                  style={{ fontSize: 11 }}
                >
                  {ms.title.replace('排球｜', '').slice(0, 6)} · {ms.teamKey}隊
                </span>
              ))}
            </div>
          )}
        </div>

        <div
          className="passport-cell"
          style={{ cursor: 'pointer' }}
          onClick={() => setActiveTab('logistics')}
        >
          <div className="flex-row muted" style={{ fontSize: 12, marginBottom: 4 }}>
            <Home size={14} /> 烈美館分房
          </div>
          {!member.staysAtHomestay ? (
            <div className="muted" style={{ fontSize: 13 }}>
              無排房需求
            </div>
          ) : room ? (
            <>
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>{room.name}</div>
              <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                室友：
                {room.memberIds
                  .filter((id) => id !== member.id)
                  .map((id) => memberNameMap.get(id) ?? '')
                  .join('、') || '暫無'}
              </div>
            </>
          ) : (
            <div className="muted" style={{ fontSize: 13 }}>
              待安排房型
            </div>
          )}
        </div>

        <div
          className="passport-cell"
          style={{ cursor: 'pointer' }}
          onClick={() => setActiveTab('logistics')}
        >
          <div className="flex-row muted" style={{ fontSize: 12, marginBottom: 4 }}>
            <ClipboardList size={14} /> 分工任務 & 代墊報帳
          </div>
          <div style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 3 }}>
            {myDuties.length > 0 ? (
              myDuties.map((d) => (
                <div key={d.id} style={{ fontWeight: 600 }}>
                  [{d.code}] {d.title}
                </div>
              ))
            ) : (
              <div className="muted">無指定時段工作組</div>
            )}
            <div className="muted tabular" style={{ fontSize: 12 }}>
              <Receipt size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
              已登記代墊：{formatCurrency(myAdvancedTotal)}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
