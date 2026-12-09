import type {
  CarLeg,
  CustomItineraryOverride,
  ExtraItineraryItem,
  ItineraryChoices,
} from '../types/trip';

export interface CalendarEventSpec {
  id: string;
  day: 'D1' | 'D2' | 'D3';
  timeDisplay: string;
  title: string;
  location: string;
  mapsUrl: string;
  description: string;
  startLocal: string; // YYYYMMDDTHHMMSS
  endLocal: string; // YYYYMMDDTHHMMSS
  highlightRule?: string;
  linkedSessionId?: string;
  linkedCarLeg?: CarLeg;
  linkedDutyId?: string;
  linkedEventHub?: boolean;
  isExtra?: boolean;
}

const DAY_ORDER: Record<'D1' | 'D2' | 'D3', number> = {
  D1: 1,
  D2: 2,
  D3: 3,
};

const BASE_DATES: Record<'D1' | 'D2' | 'D3', [number, number, number]> = {
  D1: [2027, 1, 22],
  D2: [2027, 1, 23],
  D3: [2027, 1, 24],
};

function formatLocalStamp(
  day: 'D1' | 'D2' | 'D3',
  hour: number,
  minute: number,
  nextDay = false,
): string {
  const [y, m, d] = BASE_DATES[day];
  const dt = new Date(Date.UTC(y, m - 1, d + (nextDay ? 1 : 0), hour, minute));
  const yy = String(dt.getUTCFullYear());
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const hh = String(dt.getUTCHours()).padStart(2, '0');
  const mi = String(dt.getUTCMinutes()).padStart(2, '0');
  return `${yy}${mm}${dd}T${hh}${mi}00`;
}

export function parseItineraryTimeSortKey(timeDisplay: string): {
  startSortMin: number;
  endSortMin: number;
  startHour: number;
  startMin: number;
  endHour: number;
  endMin: number;
  startIsLateNight: boolean;
  endIsNextDay: boolean;
} {
  const matches = [...(timeDisplay || '').matchAll(/(\d{1,2})\s*:\s*(\d{2})/g)];
  if (matches.length === 0) {
    return {
      startSortMin: 9999,
      endSortMin: 9999,
      startHour: 10,
      startMin: 0,
      endHour: 11,
      endMin: 0,
      startIsLateNight: false,
      endIsNextDay: false,
    };
  }
  const sh = Math.max(0, Math.min(23, Number(matches[0][1]) || 0));
  const sm = Math.max(0, Math.min(59, Number(matches[0][2]) || 0));
  const startRaw = sh * 60 + sm;
  // 00:00–04:59 視為當天深夜延續（排在 23:59 之後）
  const startIsLateNight = sh < 5;
  const startSortMin = startIsLateNight ? startRaw + 1440 : startRaw;

  let eh = Math.min(23, sh + 1);
  let em = sm;
  let endRaw = eh * 60 + em;
  let endIsNextDay = startIsLateNight;

  if (matches.length >= 2) {
    eh = Math.max(0, Math.min(23, Number(matches[1][1]) || 0));
    em = Math.max(0, Math.min(59, Number(matches[1][2]) || 0));
    endRaw = eh * 60 + em;
    endIsNextDay = startIsLateNight || eh < 5 || endRaw < startRaw;
  }
  const endSortMin = endIsNextDay ? endRaw + 1440 : endRaw;

  return {
    startSortMin,
    endSortMin,
    startHour: sh,
    startMin: sm,
    endHour: eh,
    endMin: em,
    startIsLateNight,
    endIsNextDay,
  };
}

export function buildItineraryEvents(
  choices: ItineraryChoices,
  overrides: Record<string, CustomItineraryOverride> = {},
  extraItems: ExtraItineraryItem[] = [],
): CalendarEventSpec[] {
  const day1NightEvent: CalendarEventSpec =
    choices.day1Night === 'homestay_party'
      ? {
          id: 'ev-d1-night',
          day: 'D1',
          timeDisplay: '20:00 – 23:30',
          title: '烈美館包棟開玩 ＆ 破冰桌遊派對',
          location: '烈美館民宿（台中逢甲）',
          mapsUrl:
            'https://www.google.com/maps/search/?api=1&query=台中逢甲微笑烈美館民宿',
          description:
            '包棟民宿大廳歡聚、桌遊派對與暖身交流（隔天有 9 小時酒精排球請適度保留體力！）',
          startLocal: '20270122T200000',
          endLocal: '20270122T233000',
        }
      : {
          id: 'ev-d1-night',
          day: 'D1',
          timeDisplay: '20:00 – 23:30',
          title: '逢甲夜市散步覓食 ＆ 自由開玩',
          location: '逢甲夜市商圈（步行 1–3 分鐘）',
          mapsUrl: 'https://www.google.com/maps/search/?api=1&query=逢甲夜市',
          description: '步行前往逢甲夜市掃街吃宵夜，亦可自由留宿大廳桌遊小酌。',
          startLocal: '20270122T200000',
          endLocal: '20270122T233000',
        };

  const day3AfternoonEvent: CalendarEventSpec =
    choices.day3Afternoon === 'melody_ktv'
      ? {
          id: 'ev-d3-after',
          day: 'D3',
          timeDisplay: '16:00 – 19:00',
          title: '美樂地 KTV 歡唱＋聚餐慶功',
          location: '美樂地 KTV（台中）',
          mapsUrl: 'https://www.google.com/maps/search/?api=1&query=美樂地KTV+台中',
          description: '排球收尾戰結束後慶功歡唱聚餐，19:00 準時發車返程北上。',
          startLocal: '20270124T160000',
          endLocal: '20270124T190000',
          linkedDutyId: 'duty-e',
        }
      : {
          id: 'ev-d3-after',
          day: 'D3',
          timeDisplay: '16:00 – 19:00',
          title: '自由活動（按摩／保齡球／撞球）＋ 熱炒慶功',
          location: '台中市區熱炒／娛樂商圈',
          mapsUrl: 'https://www.google.com/maps/search/?api=1&query=台中西屯區熱炒',
          description:
            '16:00–17:30 自由放鬆，17:30–19:00 全體合體吃熱炒慶功後啟程返北。',
          startLocal: '20270124T160000',
          endLocal: '20270124T190000',
          linkedDutyId: 'duty-e',
        };

  const baseEvents: CalendarEventSpec[] = [
    {
      id: 'ev-d1-drive',
      day: 'D1',
      timeDisplay: '08:30 – 11:30',
      title: '雙北／桃竹車隊分站接客南下台中',
      location: '各車分站載人點 ➔ 諾亞方舟西屯館',
      mapsUrl:
        'https://www.google.com/maps/search/?api=1&query=諾亞方舟室內排球館+西屯館',
      description:
        '依各車分站時間預估準時於指定捷運站／上車點集合，目標 11:30 抵達諾亞方舟西屯館。',
      startLocal: '20270122T083000',
      endLocal: '20270122T113000',
      linkedCarLeg: 'outbound',
    },
    {
      id: 'ev-d1-mens',
      day: 'D1',
      timeDisplay: '11:30 – 15:00',
      title: '排球｜D1 男網專場',
      location: '諾亞方舟室內排球館 西屯館',
      mapsUrl:
        'https://www.google.com/maps/search/?api=1&query=諾亞方舟室內排球館+西屯館',
      description: '抵達台中開打首場男網對決，可一鍵查看各輪專位分隊名單或開啟現場翻分計分板。',
      startLocal: '20270122T113000',
      endLocal: '20270122T150000',
      linkedSessionId: 's-d1-mens',
    },
    {
      id: 'ev-d1-mixed',
      day: 'D1',
      timeDisplay: '15:00 – 18:00',
      title: '排球｜D1 混排交流場',
      location: '諾亞方舟室內排球館 西屯館',
      mapsUrl:
        'https://www.google.com/maps/search/?api=1&query=諾亞方舟室內排球館+西屯館',
      description: '全體混排三隊輪打熱身賽，每輪三隊循環交手後換下一輪新隊友。',
      startLocal: '20270122T150000',
      endLocal: '20270122T180000',
      linkedSessionId: 's-d1-mixed',
    },
    {
      id: 'ev-d1-checkin',
      day: 'D1',
      timeDisplay: '18:30 – 20:00',
      title: '酒水補給採買 ＆ 烈美館民宿 Check-In 盥洗',
      location: '烈美館民宿（台中逢甲）',
      mapsUrl:
        'https://www.google.com/maps/search/?api=1&query=台中逢甲微笑烈美館民宿',
      description: '採買組添購酒水飲料與冰塊，其餘團員前往烈美館辦理入住分房與盥洗休息。',
      startLocal: '20270122T183000',
      endLocal: '20270122T200000',
      linkedDutyId: 'duty-a',
    },
    day1NightEvent,
    {
      id: 'ev-d2-lunch',
      day: 'D2',
      timeDisplay: '12:00 – 13:30',
      title: '早午餐外送／逢甲周邊覓食補給',
      location: '烈美館民宿／逢甲商圈',
      mapsUrl: 'https://www.google.com/maps/search/?api=1&query=逢甲商圈',
      description: '睡飽起床補充碳水與水分，為下午 9 小時 VolleyZone 酒精排球儲備體力。',
      startLocal: '20270123T120000',
      endLocal: '20270123T133000',
      linkedDutyId: 'duty-b',
    },
    {
      id: 'ev-d2-local-drive',
      day: 'D2',
      timeDisplay: '15:00 – 15:25',
      title: '烈美館集合出發前往 VolleyZone',
      location: '烈美館民宿 ➔ VolleyZone 排球地帶',
      mapsUrl:
        'https://www.google.com/maps/search/?api=1&query=VolleyZone+排球地帶+台中',
      description: '攜帶排球鞋、護具、免洗杯、厚紙箱與黑色厚大垃圾袋前往球館。',
      startLocal: '20270123T150000',
      endLocal: '20270123T152500',
      linkedCarLeg: 'local',
    },
    {
      id: 'ev-d2-alcohol-vb',
      day: 'D2',
      timeDisplay: '15:30 – 00:30',
      title: '排球｜VolleyZone 瘋狂 9 小時酒精排球派對',
      location: 'VolleyZone 排球地帶（台中）',
      mapsUrl:
        'https://www.google.com/maps/search/?api=1&query=VolleyZone+排球地帶+台中',
      description:
        '21 人制（7v7 × 三隊輪打）九小時包場主題企劃！分隊名單、酒規階段與即時勝場榜已整合於活動企劃與現場模式。',
      highlightRule:
        '館方規範：休息區飲酒須先於底部鋪一層「攤平厚紙箱」，上方再鋪一層「黑色厚大垃圾袋」，嚴禁將酒水食物帶入球場線內。',
      startLocal: '20270123T153000',
      endLocal: '20270124T003000',
      linkedSessionId: 's-d2-alcohol',
      linkedDutyId: 'duty-c',
      linkedEventHub: true,
    },
    {
      id: 'ev-d2-supper',
      day: 'D2',
      timeDisplay: '00:30 – 01:30',
      title: '返回烈美館享用深夜宵夜 ＆ 盥洗休息',
      location: '烈美館民宿',
      mapsUrl:
        'https://www.google.com/maps/search/?api=1&query=台中逢甲微笑烈美館民宿',
      description: '完賽返回民宿享用宵夜補給，輪流盥洗好好睡一覺。',
      startLocal: '20270124T003000',
      endLocal: '20270124T013000',
      linkedDutyId: 'duty-d',
    },
    {
      id: 'ev-d3-mixed',
      day: 'D3',
      timeDisplay: '12:00 – 15:00',
      title: '排球｜D3 退房後混排收尾戰',
      location: '諾亞方舟室內排球館 西屯館',
      mapsUrl:
        'https://www.google.com/maps/search/?api=1&query=諾亞方舟室內排球館+西屯館',
      description: '退房檢查隨身物品全數上車後前往諾亞西屯館進行最後三小時混排收官戰！',
      startLocal: '20270124T120000',
      endLocal: '20270124T150000',
      linkedSessionId: 's-d3-mixed',
    },
    day3AfternoonEvent,
    {
      id: 'ev-d3-return',
      day: 'D3',
      timeDisplay: '19:00 – 21:45',
      title: '平安返程北上（依序停靠各下車點）',
      location: '台中 ➔ 新竹／桃園／雙北／基隆各站',
      mapsUrl: 'https://www.google.com/maps',
      description: '有代墊公費或場租住宿款項者，記得至「後勤 > 團隊報帳」登記付款紀錄。',
      startLocal: '20270124T190000',
      endLocal: '20270124T214500',
      linkedCarLeg: 'return',
    },
  ];

  const mergedBase = baseEvents.map((ev) => {
    const ov = overrides[ev.id];
    if (!ov) return ev;
    const nextTime = ov.timeDisplay ?? ev.timeDisplay;
    const parsed = parseItineraryTimeSortKey(nextTime);
    return {
      ...ev,
      timeDisplay: nextTime,
      title: ov.title ?? ev.title,
      location: ov.location ?? ev.location,
      description: ov.description ?? ev.description,
      mapsUrl: ov.mapsUrl ?? ev.mapsUrl,
      startLocal:
        ov.timeDisplay !== undefined
          ? formatLocalStamp(
              ev.day,
              parsed.startHour,
              parsed.startMin,
              parsed.startIsLateNight,
            )
          : ev.startLocal,
      endLocal:
        ov.timeDisplay !== undefined
          ? formatLocalStamp(
              ev.day,
              parsed.endHour,
              parsed.endMin,
              parsed.endIsNextDay,
            )
          : ev.endLocal,
    };
  });

  const extras: CalendarEventSpec[] = extraItems.map((item) => {
    const parsed = parseItineraryTimeSortKey(item.timeDisplay);
    return {
      id: item.id,
      day: item.day,
      timeDisplay: item.timeDisplay,
      title: item.title,
      location: item.location,
      description: item.description,
      mapsUrl:
        item.mapsUrl ||
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.location || '台中')}`,
      startLocal: formatLocalStamp(
        item.day,
        parsed.startHour,
        parsed.startMin,
        parsed.startIsLateNight,
      ),
      endLocal: formatLocalStamp(
        item.day,
        parsed.endHour,
        parsed.endMin,
        parsed.endIsNextDay,
      ),
      isExtra: true,
    };
  });

  return [...mergedBase, ...extras].sort((a, b) => {
    const dayDiff = DAY_ORDER[a.day] - DAY_ORDER[b.day];
    if (dayDiff !== 0) return dayDiff;
    const pa = parseItineraryTimeSortKey(a.timeDisplay);
    const pb = parseItineraryTimeSortKey(b.timeDisplay);
    return (
      pa.startSortMin - pb.startSortMin ||
      pa.endSortMin - pb.endSortMin ||
      a.title.localeCompare(b.title, 'zh-Hant')
    );
  });
}

export function buildGoogleCalendarUrl(ev: CalendarEventSpec): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `[排球包棟] ${ev.title}`,
    dates: `${ev.startLocal}/${ev.endLocal}`,
    details: ev.highlightRule
      ? `${ev.description}\n\n${ev.highlightRule}`
      : ev.description,
    location: ev.location,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadAllEventsICS(events: CalendarEventSpec[]): void {
  const escapeICS = (s: string) =>
    s
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\n/g, '\\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//2027 Winter Taichung Volleyball//ZH-TW',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:2027 冬季台中排球包棟之旅 (1/22-1/24)',
    'X-WR-TIMEZONE:Asia/Taipei',
  ];

  for (const ev of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${ev.id}@2027wintervolleyballtc`,
      `DTSTART;TZID=Asia/Taipei:${ev.startLocal}`,
      `DTEND;TZID=Asia/Taipei:${ev.endLocal}`,
      `SUMMARY:${escapeICS(`[台中排球包棟] ${ev.title}`)}`,
      `LOCATION:${escapeICS(ev.location)}`,
      `DESCRIPTION:${escapeICS(
        ev.highlightRule ? `${ev.description}\n\n${ev.highlightRule}` : ev.description,
      )}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');

  const blob = new Blob([lines.join('\r\n')], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '2027_Taichung_Volleyball_0122_0124.ics';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
