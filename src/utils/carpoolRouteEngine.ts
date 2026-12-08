import type { CarAssignment, CarPickupStop } from '../types/trip';
import { formatMinutesToClock, parseClockToMinutes } from './volleyballEngine';

export interface StopSchedulePoint {
  stopId: string;
  orderIndex: number; // 1-based
  label: string;
  lat: number;
  lng: number;
  passengerIds: string[];
  dwellMinutes: number;
  arrivalClock: string;
  departureClock: string;
  driveMinutesFromPrev: number;
  distanceKmFromPrev: number;
}

export interface CarRouteSchedule {
  carId: string;
  driverDepartureClock: string;
  destinationArrivalClock: string;
  totalDriveMinutes: number;
  totalDwellMinutes: number;
  totalJourneyMinutes: number;
  totalDistanceKm: number;
  finalLegDriveMinutes: number;
  finalLegDistanceKm: number;
  stopsSchedule: StopSchedulePoint[];
  polylinePoints: Array<[number, number]>;
}

/**
 * 計算兩點球面直線距離 (km)
 */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * 依台灣實際市區接駁與國道一號／三號路況估算兩點行車距離與分鐘數
 */
export function estimateTaiwanDriveSegment(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): { distanceKm: number; driveMinutes: number } {
  const straightKm = haversineKm(lat1, lng1, lat2, lng2);
  if (straightKm < 0.3) {
    return { distanceKm: 0.4, driveMinutes: 3 };
  }
  if (straightKm <= 12) {
    // 雙北／台中市區平面與高架接駁（彎繞係數 ~1.34，均速 ~30 km/h + 號誌緩衝 4 分鐘）
    const roadKm = Number((straightKm * 1.34).toFixed(1));
    const mins = Math.max(5, Math.round((roadKm / 30) * 60 + 4));
    return { distanceKm: roadKm, driveMinutes: mins };
  }
  if (straightKm <= 40) {
    // 跨區快速道路／短程國道（如基隆-內湖、台北-桃園、桃園-新竹）
    const roadKm = Number((straightKm * 1.26).toFixed(1));
    const mins = Math.max(14, Math.round((roadKm / 58) * 60 + 6));
    return { distanceKm: roadKm, driveMinutes: mins };
  }
  // 跨縣市長途國道（如雙北／桃園／新竹 ➔ 台中西屯，均速 ~88 km/h + 上下交流道 12 分鐘）
  const roadKm = Number((straightKm * 1.21).toFixed(1));
  const mins = Math.max(35, Math.round((roadKm / 88) * 60 + 12));
  return { distanceKm: roadKm, driveMinutes: mins };
}

/**
 * 針對台灣西部走廊長途南下／北上加入國道走廊中繼點（林口、楊梅、新竹系統、苗栗、三義、豐原），
 * 讓離線或 OSRM 載入前的地圖路線自然貼合國道走廊而非穿過中央山脈或台灣海峽
 */
const FREEWAY_CORRIDOR_ANCHORS: Array<[number, number]> = [
  [25.076, 121.376], // 林口台地
  [24.908, 121.148], // 楊梅／湖口
  [24.792, 121.008], // 新竹系統
  [24.578, 120.818], // 苗栗公館
  [24.385, 120.758], // 三義后里
  [24.252, 120.702], // 豐原大雅
];

export function buildCorridorPolyline(
  waypoints: Array<[number, number]>,
): Array<[number, number]> {
  if (waypoints.length <= 1) return waypoints;
  const result: Array<[number, number]> = [waypoints[0]];

  for (let i = 0; i < waypoints.length - 1; i++) {
    const [lat1] = waypoints[i];
    const [lat2, lng2] = waypoints[i + 1];
    const latSpan = Math.abs(lat1 - lat2);

    if (latSpan > 0.35) {
      const goingSouth = lat1 > lat2;
      const minLat = Math.min(lat1, lat2) + 0.04;
      const maxLat = Math.max(lat1, lat2) - 0.04;
      const mids = FREEWAY_CORRIDOR_ANCHORS.filter(
        ([la]) => la >= minLat && la <= maxLat,
      ).sort((a, b) => (goingSouth ? b[0] - a[0] : a[0] - b[0]));
      result.push(...mids);
    }
    result.push([lat2, lng2]);
  }
  return result;
}

/**
 * 計算單台車「起點 ➔ 各分站載人（含停靠緩衝）➔ 終點」之完整時間預估表（支援抵達回推與發車順推）
 */
export function calculateCarRouteSchedule(
  car: CarAssignment,
  customLegMinutes?: number[], // optional live OSRM leg durations [leg0, leg1, ...]
): CarRouteSchedule {
  const orderedCoords: Array<[number, number]> = [
    [car.originLat, car.originLng],
    ...car.stops.map((s): [number, number] => [s.lat, s.lng]),
    [car.destinationLat, car.destinationLng],
  ];

  const legStats: Array<{ distanceKm: number; driveMinutes: number }> = [];
  for (let i = 0; i < orderedCoords.length - 1; i++) {
    const [la1, ln1] = orderedCoords[i];
    const [la2, ln2] = orderedCoords[i + 1];
    const est = estimateTaiwanDriveSegment(la1, ln1, la2, ln2);
    const overrideMin = customLegMinutes?.[i];
    legStats.push({
      distanceKm: est.distanceKm,
      driveMinutes:
        overrideMin && overrideMin > 0 ? Math.round(overrideMin) : est.driveMinutes,
    });
  }

  const totalDriveMinutes = legStats.reduce((sum, l) => sum + l.driveMinutes, 0);
  const totalDistanceKm = Number(
    legStats.reduce((sum, l) => sum + l.distanceKm, 0).toFixed(1),
  );
  const totalDwellMinutes = car.stops.reduce(
    (sum, s) => sum + Math.max(0, s.dwellMinutes || 0),
    0,
  );
  const totalJourneyMinutes = totalDriveMinutes + totalDwellMinutes;

  const targetMin = parseClockToMinutes(car.targetTime || '11:30');
  const departMin =
    car.timingMode === 'arrive_by'
      ? targetMin - totalJourneyMinutes
      : targetMin;

  let cursor = departMin;
  const stopsSchedule: StopSchedulePoint[] = car.stops.map(
    (stop: CarPickupStop, idx: number) => {
      const leg = legStats[idx];
      cursor += leg.driveMinutes;
      const arrivalMin = cursor;
      const dwell = Math.max(0, stop.dwellMinutes || 0);
      cursor += dwell;
      const departureMin = cursor;
      return {
        stopId: stop.id,
        orderIndex: idx + 1,
        label: stop.label,
        lat: stop.lat,
        lng: stop.lng,
        passengerIds: stop.passengerIds,
        dwellMinutes: dwell,
        arrivalClock: formatMinutesToClock(arrivalMin),
        departureClock: formatMinutesToClock(departureMin),
        driveMinutesFromPrev: leg.driveMinutes,
        distanceKmFromPrev: leg.distanceKm,
      };
    },
  );

  const finalLeg = legStats[legStats.length - 1] ?? {
    driveMinutes: 0,
    distanceKm: 0,
  };
  const arrivalAtDestMin = cursor + finalLeg.driveMinutes;

  return {
    carId: car.id,
    driverDepartureClock: formatMinutesToClock(departMin),
    destinationArrivalClock: formatMinutesToClock(arrivalAtDestMin),
    totalDriveMinutes,
    totalDwellMinutes,
    totalJourneyMinutes,
    totalDistanceKm,
    finalLegDriveMinutes: finalLeg.driveMinutes,
    finalLegDistanceKm: finalLeg.distanceKm,
    stopsSchedule,
    polylinePoints: buildCorridorPolyline(orderedCoords),
  };
}

/**
 * 嘗試呼叫公開 OSRM 道路路由服務取得真實高速公路幾何折線與各段車程（失敗時自動退回台灣國道走廊曲線）
 */
export async function fetchOsrmRoadRoute(
  waypoints: Array<[number, number]>,
  signal?: AbortSignal,
): Promise<{
  geometry: Array<[number, number]>;
  legMinutes: number[];
} | null> {
  if (waypoints.length < 2) return null;
  try {
    const coordParam = waypoints
      .map(([lat, lng]) => `${lng.toFixed(5)},${lat.toFixed(5)}`)
      .join(';');
    const url = `https://router.project-osrm.org/route/v1/driving/${coordParam}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      code?: string;
      routes?: Array<{
        geometry?: { coordinates?: Array<[number, number]> };
        legs?: Array<{ duration?: number }>;
      }>;
    };
    const route = data.routes?.[0];
    const coords = route?.geometry?.coordinates;
    if (data.code !== 'Ok' || !coords?.length) return null;
    const geometry: Array<[number, number]> = coords.map(([lng, lat]) => [
      lat,
      lng,
    ]);
    const legMinutes = (route?.legs ?? []).map((l) =>
      Math.max(3, Math.round(((l.duration ?? 0) / 60) * 1.12)),
    );
    return { geometry, legMinutes };
  } catch {
    return null;
  }
}

export function getAllCarPassengerIds(car: CarAssignment): string[] {
  return car.stops.flatMap((s) => s.passengerIds);
}

export function buildCarGoogleMapsUrl(car: CarAssignment): string {
  const origin = `${car.originLat},${car.originLng}`;
  const destination = `${car.destinationLat},${car.destinationLng}`;
  const waypoints = car.stops.map((s) => `${s.lat},${s.lng}`).join('|');
  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: 'driving',
  });
  if (waypoints) params.set('waypoints', waypoints);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
