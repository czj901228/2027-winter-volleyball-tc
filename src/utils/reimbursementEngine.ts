import type {
  Member,
  ReimbursementCategory,
  ReimbursementEntry,
} from '../types/trip';

export const REIMBURSEMENT_CATEGORY_LABELS: Record<
  ReimbursementCategory,
  string
> = {
  homestay: '🏠 住宿包棟',
  court: '🏐 球館場租',
  food_drink: '🍻 酒水餐飲',
  transport: '🚗 交通停車',
  other: '🧾 其他公費',
};

export interface PayerAdvanceSummary {
  memberId: string;
  memberName: string;
  totalAdvanced: number;
  unsettledAdvanced: number;
  settledAdvanced: number;
  count: number;
}

export interface ReimbursementOverview {
  totalAmount: number;
  unsettledAmount: number;
  settledAmount: number;
  byPayer: PayerAdvanceSummary[];
}

export function formatCurrency(amount: number): string {
  const rounded = Math.round(amount);
  return rounded < 0
    ? `-$${Math.abs(rounded).toLocaleString('en-US')}`
    : `$${rounded.toLocaleString('en-US')}`;
}

export function summarizeReimbursements(
  members: Member[],
  entries: ReimbursementEntry[],
): ReimbursementOverview {
  const nameMap = new Map(members.map((m) => [m.id, m.name]));
  const map = new Map<string, PayerAdvanceSummary>();

  let totalAmount = 0;
  let unsettledAmount = 0;
  let settledAmount = 0;

  for (const e of entries) {
    const amt = Math.max(0, Number(e.amount) || 0);
    if (amt === 0) continue;
    totalAmount += amt;
    if (e.settledByTreasurer) settledAmount += amt;
    else unsettledAmount += amt;

    const cur = map.get(e.paidByMemberId) ?? {
      memberId: e.paidByMemberId,
      memberName: nameMap.get(e.paidByMemberId) ?? '未知成員',
      totalAdvanced: 0,
      unsettledAdvanced: 0,
      settledAdvanced: 0,
      count: 0,
    };
    cur.totalAdvanced += amt;
    if (e.settledByTreasurer) cur.settledAdvanced += amt;
    else cur.unsettledAdvanced += amt;
    cur.count += 1;
    map.set(e.paidByMemberId, cur);
  }

  const byPayer = [...map.values()].sort(
    (a, b) => b.totalAdvanced - a.totalAdvanced,
  );

  return {
    totalAmount,
    unsettledAmount,
    settledAmount,
    byPayer,
  };
}

export function buildReimbursementsCsv(
  members: Member[],
  entries: ReimbursementEntry[],
): string {
  const nameMap = new Map(members.map((m) => [m.id, m.name]));
  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };

  const header = [
    '時段',
    '類別',
    '支出項目',
    '金額(TWD)',
    '先付款／代墊人',
    '財務核對狀態',
    '備註',
    '附收據照片',
    '登記時間',
  ].join(',');

  const rows = entries.map((e) =>
    [
      e.dayLabel,
      REIMBURSEMENT_CATEGORY_LABELS[e.category] ?? e.category,
      e.title,
      Math.round(e.amount),
      nameMap.get(e.paidByMemberId) ?? e.paidByMemberId,
      e.settledByTreasurer ? '已核對結清' : '待財務結算',
      e.note || '',
      e.receiptImageDataUrl ? '有' : '無',
      e.createdAt.slice(0, 16).replace('T', ' '),
    ]
      .map(escapeCsv)
      .join(','),
  );

  return '\uFEFF' + [header, ...rows].join('\r\n');
}

export function downloadReimbursementsCsv(
  members: Member[],
  entries: ReimbursementEntry[],
): void {
  const csv = buildReimbursementsCsv(members, entries);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `2027_台中排球包棟_團隊報帳清單_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
