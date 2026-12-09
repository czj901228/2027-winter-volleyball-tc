import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Car,
  Check,
  Clock,
  Copy,
  Crosshair,
  Edit3,
  Home,
  Lock,
  MapPin,
  Navigation,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useTrip } from '../../context/useTrip';
import type {
  CarAssignment,
  CarLeg,
  Member,
  TaichungLandmark,
} from '../../types/trip';
import {
  buildCarGoogleMapsUrl,
  calculateCarRouteSchedule,
  type CarRouteSchedule,
  fetchOsrmRoadRoute,
  getAllCarPassengerIds,
} from '../../utils/carpoolRouteEngine';

type MapLayerMode = 'carpool' | 'landmarks' | 'rooms';
type TileStyle = 'apple' | 'nlsc';
type ZoomPreset = 'auto' | 'north' | 'taichung';
type MapPickTarget =
  | null
  | { kind: 'landmark'; id: string; label: string }
  | { kind: 'origin'; carId: string; label: string }
  | { kind: 'destination'; carId: string; label: string }
  | { kind: 'stop'; carId: string; stopId: string; label: string };

const CAR_COLOR_PALETTE = [
  '#007AFF',
  '#34C759',
  '#FF9500',
  '#AF52DE',
  '#FF2D55',
  '#5856D6',
  '#00C7BE',
  '#FF3B30',
];

const STATION_PRESETS: Array<{ label: string; lat: number; lng: number }> = [
  { label: '捷運內湖站', lat: 25.0835, lng: 121.5868 },
  { label: '南港分局／南港車站', lat: 25.055, lng: 121.611 },
  { label: '捷運後山埤站', lat: 25.0442, lng: 121.5818 },
  { label: '捷運永春站', lat: 25.0409, lng: 121.5762 },
  { label: '市府轉運站', lat: 25.0408, lng: 121.5658 },
  { label: '台北車站東三門', lat: 25.0478, lng: 121.517 },
  { label: '萬華／華江高中站', lat: 25.0345, lng: 121.4985 },
  { label: '木柵文山運動中心', lat: 24.9892, lng: 121.5701 },
  { label: '捷運關渡站', lat: 25.1255, lng: 121.467 },
  { label: '新莊飛翼球館站', lat: 25.0615, lng: 121.4305 },
  { label: '桃園大有／南崁交流道', lat: 25.028, lng: 121.305 },
  { label: '新竹光復交流道站', lat: 24.8015, lng: 120.9716 },
];

export function MapCarpoolTab() {
  const {
    state,
    theme,
    role,
    isAdmin,
    canEditCarpool,
    focusedMapLeg,
    setFocusedMapLeg,
    whoAmIId,
    showToast,
    updateCar,
    addCar,
    deleteCar,
    setCarDriver,
    addCarStop,
    updateCarStop,
    reorderCarStop,
    deleteCarStop,
    assignPassengerToStop,
    copyOutboundToReturn,
    resetCarsToSuggested,
    addLandmark,
    updateLandmark,
    deleteLandmark,
    addRoom,
    updateRoom,
    deleteRoom,
    assignMemberToRoom,
  } = useTrip();

  const [layerMode, setLayerMode] = useState<MapLayerMode>('carpool');
  const [tileStyle, setTileStyle] = useState<TileStyle>('apple');
  const [focusedCarId, setFocusedCarId] = useState<string>('all');
  const [zoomPreset, setZoomPreset] = useState<ZoomPreset>('auto');
  const [editingLandmarkId, setEditingLandmarkId] = useState<string | null>(
    null,
  );
  const [mapPickTarget, setMapPickTarget] = useState<MapPickTarget>(null);

  // OSRM 真實道路幾何與分段車程快取
  const [osrmCache, setOsrmCache] = useState<
    Record<
      string,
      { geometry: Array<[number, number]>; legMinutes: number[] }
    >
  >({});

  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);

  const activeLeg: CarLeg = focusedMapLeg;
  const cars = state.carsByLeg[activeLeg];

  // Ref holding latest map-click handler context so Leaflet listener never goes stale
  const pickContextRef = useRef({
    mapPickTarget,
    activeLeg,
    updateLandmark,
    updateCar,
    updateCarStop,
    showToast,
  });
  useEffect(() => {
    pickContextRef.current = {
      mapPickTarget,
      activeLeg,
      updateLandmark,
      updateCar,
      updateCarStop,
      showToast,
    };
  }, [
    activeLeg,
    mapPickTarget,
    showToast,
    updateCar,
    updateCarStop,
    updateLandmark,
  ]);

  // Escape cancels coordinate pick mode
  useEffect(() => {
    if (!mapPickTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMapPickTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mapPickTarget]);

  const memberMap = useMemo(
    () => new Map(state.members.map((m) => [m.id, m])),
    [state.members],
  );

  // 為每台車建立穩定座標簽章，供 OSRM 查詢與快取
  const carCoordSignature = (car: CarAssignment) =>
    [
      `${car.originLat.toFixed(4)},${car.originLng.toFixed(4)}`,
      ...car.stops.map((s) => `${s.lat.toFixed(4)},${s.lng.toFixed(4)}`),
      `${car.destinationLat.toFixed(4)},${car.destinationLng.toFixed(4)}`,
    ].join('|');

  // 非同步向 OSRM 請求真實國道／市區道路幾何折線（若離線則自動使用內建台灣國道走廊曲線）
  useEffect(() => {
    const controller = new AbortController();
    cars.forEach((car) => {
      const sig = carCoordSignature(car);
      if (osrmCache[sig]) return;
      const waypoints: Array<[number, number]> = [
        [car.originLat, car.originLng],
        ...car.stops.map((s): [number, number] => [s.lat, s.lng]),
        [car.destinationLat, car.destinationLng],
      ];
      void fetchOsrmRoadRoute(waypoints, controller.signal).then((res) => {
        if (!res) return;
        setOsrmCache((prev) => ({ ...prev, [sig]: res }));
      });
    });
    return () => controller.abort();
  }, [cars, osrmCache]);

  // 計算每台車之完整時間預估表
  const schedulesByCarId = useMemo(() => {
    const map = new Map<string, CarRouteSchedule>();
    for (const car of cars) {
      const sig = carCoordSignature(car);
      const cached = osrmCache[sig];
      map.set(car.id, calculateCarRouteSchedule(car, cached?.legMinutes));
    }
    return map;
  }, [cars, osrmCache]);

  // 追蹤已排入車輛之所有成員
  const assignedMemberIds = useMemo(() => {
    const set = new Set<string>();
    for (const car of cars) {
      if (car.driverId) set.add(car.driverId);
      getAllCarPassengerIds(car).forEach((pid) => set.add(pid));
    }
    return set;
  }, [cars]);

  const unassignedMembers = useMemo(
    () => state.members.filter((m) => !assignedMemberIds.has(m.id)),
    [assignedMemberIds, state.members],
  );

  // 初始化 Leaflet 地圖與點擊選點監聽
  useEffect(() => {
    if (!mapHostRef.current || mapInstanceRef.current) return;
    const map = L.map(mapHostRef.current, {
      center: [24.78, 121.22],
      zoom: 9,
      zoomControl: true,
    });
    const overlay = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    overlayLayerRef.current = overlay;

    map.on('click', (e: L.LeafletMouseEvent) => {
      const ctx = pickContextRef.current;
      const target = ctx.mapPickTarget;
      if (!target) return;
      const lat = Number(e.latlng.lat.toFixed(5));
      const lng = Number(e.latlng.lng.toFixed(5));
      if (target.kind === 'landmark') {
        ctx.updateLandmark(target.id, { lat, lng });
      } else if (target.kind === 'origin') {
        ctx.updateCar(ctx.activeLeg, target.carId, {
          originLat: lat,
          originLng: lng,
        });
      } else if (target.kind === 'destination') {
        ctx.updateCar(ctx.activeLeg, target.carId, {
          destinationLat: lat,
          destinationLng: lng,
        });
      } else if (target.kind === 'stop') {
        ctx.updateCarStop(ctx.activeLeg, target.carId, target.stopId, {
          lat,
          lng,
        });
      }
      ctx.showToast(`已更新「${target.label}」座標 (${lat}, ${lng})`);
      setMapPickTarget(null);
    });

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      overlayLayerRef.current = null;
    };
  }, []);

  // 切換無浮水印底圖（Apple 柔和濾鏡街道圖 vs 台灣國土測繪中心官方地圖）
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const url =
      tileStyle === 'nlsc'
        ? 'https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}'
        : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
    const attribution =
      tileStyle === 'nlsc'
        ? '&copy; 內政部國土測繪中心 NLSC'
        : '&copy; OpenStreetMap contributors';

    tileLayerRef.current = L.tileLayer(url, {
      attribution,
      maxZoom: 18,
    }).addTo(map);
  }, [theme, tileStyle]);

  // 繪製編號分站大頭針、真實道路折線與地標
  useEffect(() => {
    const map = mapInstanceRef.current;
    const overlay = overlayLayerRef.current;
    if (!map || !overlay) return;

    overlay.clearLayers();

    if (layerMode === 'landmarks') {
      const bounds = L.latLngBounds([]);
      state.landmarks.forEach((lm) => {
        const badgeColor =
          lm.category === 'homestay'
            ? '#5856D6'
            : lm.category === 'volleyball'
              ? '#007AFF'
              : '#FF9500';
        const icon = L.divIcon({
          className: '',
          html: `<div class="apple-map-venue-pin" style="border-color:${badgeColor}">
            <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${badgeColor};"></span>
            <span>${lm.name.split('（')[0]}</span>
          </div>`,
          iconSize: [0, 0],
        });
        const popupEl = document.createElement('div');
        popupEl.style.maxWidth = '240px';
        popupEl.innerHTML = `
          <div style="font-weight:700;font-size:14px;margin-bottom:3px;">${lm.name}</div>
          <div style="font-size:11.5px;color:#007AFF;font-weight:600;margin-bottom:5px;">${lm.dayTag}</div>
          <div style="font-size:12.5px;margin-bottom:6px;">${lm.description}</div>
          ${
            lm.highlightNote
              ? `<div style="font-size:11.5px;padding:6px 8px;border-radius:8px;background:rgba(255,149,0,0.14);margin-bottom:8px;">⚠️ ${lm.highlightNote}</div>`
              : ''
          }
          <a href="${lm.mapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:5px 10px;border-radius:999px;background:#007AFF;color:#fff;font-size:12px;font-weight:600;text-decoration:none;">開啟 Google Maps</a>
        `;
        L.marker([lm.lat, lm.lng], { icon }).bindPopup(popupEl).addTo(overlay);
        bounds.extend([lm.lat, lm.lng]);
      });
      if (bounds.isValid() && !mapPickTarget) {
        map.fitBounds(bounds.pad(0.28), { maxZoom: 14 });
      }
      return;
    }

    // Carpool Route & Numbered Station Rendering
    const bounds = L.latLngBounds([]);

    cars.forEach((car, carIdx) => {
      if (focusedCarId !== 'all' && car.id !== focusedCarId) return;
      const sched = schedulesByCarId.get(car.id);
      if (!sched) return;

      const sig = carCoordSignature(car);
      const roadGeometry = osrmCache[sig]?.geometry ?? sched.polylinePoints;

      // 外層白色描邊 + 內層車色路線，呈現 Apple Maps 立體導航路線質感
      if (roadGeometry.length >= 2) {
        L.polyline(roadGeometry, {
          color: '#FFFFFF',
          weight: focusedCarId === car.id ? 8 : 6.5,
          opacity: 0.9,
        }).addTo(overlay);

        L.polyline(roadGeometry, {
          color: car.color,
          weight: focusedCarId === car.id ? 5 : 4,
          opacity: 0.92,
          dashArray: activeLeg === 'return' ? '8 6' : undefined,
        }).addTo(overlay);
      }

      // 起點車長發車標記
      const driver = car.driverId ? memberMap.get(car.driverId) : null;
      const originIcon = L.divIcon({
        className: '',
        html: `<div class="apple-map-stop-pin" style="background:${car.color};">
          <span class="apple-map-stop-num">🛞</span>
          <span>C${carIdx + 1} ${driver ? driver.name.split(' ')[0] : '起點'} · ${sched.driverDepartureClock}</span>
        </div>`,
        iconSize: [0, 0],
      });
      L.marker([car.originLat, car.originLng], { icon: originIcon })
        .bindPopup(
          `<strong>${car.name}（起點發車）</strong><br/>車長：${
            driver?.name ?? '待指派'
          }<br/>地點：${car.originLabel}<br/>預估發車：<strong>${
            sched.driverDepartureClock
          }</strong>`,
        )
        .addTo(overlay);
      bounds.extend([car.originLat, car.originLng]);

      // 各分站編號大頭針 ① ② ③
      sched.stopsSchedule.forEach((st) => {
        const paxNames = st.passengerIds
          .map((id) => memberMap.get(id)?.name ?? '')
          .filter(Boolean)
          .join('、');

        const stopIcon = L.divIcon({
          className: '',
          html: `<div class="apple-map-stop-pin" style="background:${car.color};">
            <span class="apple-map-stop-num">${st.orderIndex}</span>
            <span>${st.label} · ${st.arrivalClock}</span>
          </div>`,
          iconSize: [0, 0],
        });

        L.marker([st.lat, st.lng], { icon: stopIcon })
          .bindPopup(
            `<strong>${car.name} · 第 ${st.orderIndex} 站</strong><br/>站點：${
              st.label
            }<br/>預估抵達：<strong>${st.arrivalClock}</strong>（停靠緩衝 ${
              st.dwellMinutes
            } 分 ➔ ${st.departureClock} 續行）<br/>${
              activeLeg === 'return' ? '下車乘客' : '上車乘客'
            }：${paxNames || '尚未指派'}`,
          )
          .addTo(overlay);
        bounds.extend([st.lat, st.lng]);
      });

      // 終點標記
      const destIcon = L.divIcon({
        className: '',
        html: `<div class="apple-map-venue-pin" style="border-color:${car.color};">
          <span>🏁 ${car.destinationLabel.split('（')[0]} · ${sched.destinationArrivalClock}</span>
        </div>`,
        iconSize: [0, 0],
      });
      L.marker([car.destinationLat, car.destinationLng], { icon: destIcon })
        .bindPopup(
          `<strong>終點：${car.destinationLabel}</strong><br/>${car.name} 預估抵達：<strong>${sched.destinationArrivalClock}</strong>（總車程約 ${sched.totalJourneyMinutes} 分鐘 / ${sched.totalDistanceKm} km）`,
        )
        .addTo(overlay);
      bounds.extend([car.destinationLat, car.destinationLng]);
    });

    // 繪製尚未分車成員灰色座標點（方便車長在地圖上查看並拉人上車）
    if (focusedCarId === 'all') {
      unassignedMembers.forEach((m) => {
        const icon = L.divIcon({
          className: '',
          html: `<div class="apple-map-pin" style="background:#6E6E73;">
            <span>${m.name.split(' ')[0]} (${m.pickupLabel})</span>
          </div>`,
          iconSize: [0, 0],
        });

        const popupEl = document.createElement('div');
        popupEl.innerHTML = `<div style="font-weight:700;">${m.name}</div><div style="font-size:12px;opacity:0.8;">所在區域：${m.pickupLabel}（尚未排入本趟車次）</div>`;

        if (canEditCarpool && cars.length > 0) {
          const btnWrap = document.createElement('div');
          btnWrap.style.cssText =
            'display:flex;flex-wrap:wrap;gap:4px;margin-top:8px;';
          cars.forEach((c, cIdx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = `+ 排入 C${cIdx + 1}`;
            btn.style.cssText = `border:none;border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;background:${c.color};color:#fff;`;
            btn.addEventListener('click', () => {
              assignPassengerToStop(activeLeg, m.id, c.id);
              map.closePopup();
            });
            btnWrap.appendChild(btn);
          });
          popupEl.appendChild(btnWrap);
        }

        L.marker([m.lat, m.lng], { icon }).bindPopup(popupEl).addTo(overlay);
      });
    }

    // 視角縮放控制（選點模式中不自動重置縮放）
    if (!mapPickTarget) {
      if (zoomPreset === 'north') {
        map.setView([25.048, 121.535], 11);
      } else if (zoomPreset === 'taichung') {
        map.setView([24.173, 120.635], 13);
      } else if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.14), { maxZoom: 12 });
      }
    }
  }, [
    activeLeg,
    assignPassengerToStop,
    canEditCarpool,
    cars,
    focusedCarId,
    layerMode,
    mapPickTarget,
    memberMap,
    osrmCache,
    schedulesByCarId,
    state.landmarks,
    unassignedMembers,
    zoomPreset,
  ]);

  const copySingleCarNotice = async (car: CarAssignment) => {
    const sched = schedulesByCarId.get(car.id);
    if (!sched) return;
    const driver = car.driverId
      ? (memberMap.get(car.driverId)?.name ?? '待定')
      : '待定';
    const lines = [
      `🚗 【${car.name}｜分站乘車時間通知】`,
      `🛞 車長：${driver}（${sched.driverDepartureClock} 自 ${car.originLabel} 發車）`,
      ...sched.stopsSchedule.map((st) => {
        const names = st.passengerIds
          .map((id) => memberMap.get(id)?.name ?? '')
          .filter(Boolean)
          .join('、');
        return `  ${st.orderIndex}. ${st.arrivalClock} 抵達「${st.label}」｜乘客：${
          names || '待排'
        }（停靠 ${st.dwellMinutes} 分 ➔ ${st.departureClock} 發車）`;
      }),
      `🏁 預計 ${sched.destinationArrivalClock} 抵達：${car.destinationLabel}（總里程約 ${sched.totalDistanceKm} km）`,
      `🧭 Google Maps 多站導航：${buildCarGoogleMapsUrl(car)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast(`已複製 ${car.name} 分站乘車通知`);
    } catch {
      showToast('請手動複製文字');
    }
  };

  // 切換回地圖分頁時重新計算 Leaflet 畫布尺寸
  useEffect(() => {
    if (layerMode === 'rooms') return;
    const map = mapInstanceRef.current;
    if (!map) return;
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [layerMode]);

  const memberRoomMap = useMemo(() => {
    const map = new Map<string, string>();
    state.rooms.forEach((r) => {
      r.memberIds.forEach((mid) => map.set(mid, r.name));
    });
    return map;
  }, [state.rooms]);

  const unroomedStayingMembers = useMemo(
    () =>
      state.members.filter(
        (m) => m.staysAtHomestay && !memberRoomMap.has(m.id),
      ),
    [memberRoomMap, state.members],
  );

  return (
    <div className="page-stack">
      <div className="section-header">
        <div>
          <h2 className="section-title">分車 & 分房</h2>
        </div>

        <div className="apple-segmented">
          <button
            type="button"
            className={`apple-segment-btn ${
              layerMode === 'carpool' ? 'active' : ''
            }`}
            onClick={() => {
              setLayerMode('carpool');
              setMapPickTarget(null);
            }}
          >
            <Car size={14} /> 分車地圖
          </button>
          <button
            type="button"
            className={`apple-segment-btn ${
              layerMode === 'landmarks' ? 'active' : ''
            }`}
            onClick={() => {
              setLayerMode('landmarks');
              setMapPickTarget(null);
            }}
          >
            <MapPin size={14} /> 地標 ({state.landmarks.length})
          </button>
          <button
            type="button"
            className={`apple-segment-btn ${
              layerMode === 'rooms' ? 'active' : ''
            }`}
            onClick={() => {
              setLayerMode('rooms');
              setMapPickTarget(null);
            }}
          >
            <Home size={14} /> 烈美館分房 ({state.rooms.length})
          </button>
        </div>
      </div>

      {/* Rooms View (Moved from LogisticsTab) */}
      {layerMode === 'rooms' && (
        <section className="apple-card" aria-label="烈美館民宿分房">
          <div className="apple-card-title">
            <span className="flex-row">
              <Home size={16} style={{ color: 'var(--apple-blue)' }} />
              <span>烈美館包棟分房</span>
            </span>
            <div className="flex-row">
              {!isAdmin && (
                <span className="apple-badge badge-neutral">
                  <Lock size={11} /> 僅管理員可更動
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
              未分房（{unroomedStayingMembers.length} 人）：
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
                        {room.memberIds.length}/{room.capacity} 人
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
                          aria-label={`${room.name} 人數上限`}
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
                        placeholder="備註"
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
                                  ? ` · ${curRoom.split('·')[0].trim()}`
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
      )}

      {/* Top Filter & Map Controls Strip */}
      <div
        className="apple-card apple-card-compact flex-between"
        style={{ display: layerMode === 'rooms' ? 'none' : undefined }}
      >
        {layerMode === 'carpool' ? (
          <div className="flex-row" style={{ gap: 10 }}>
            <div className="apple-segmented">
              <button
                type="button"
                className={`apple-segment-btn ${
                  activeLeg === 'outbound' ? 'active' : ''
                }`}
                onClick={() => {
                  setFocusedMapLeg('outbound');
                  setFocusedCarId('all');
                  setZoomPreset('auto');
                }}
              >
                去程南下
              </button>
              <button
                type="button"
                className={`apple-segment-btn ${
                  activeLeg === 'local' ? 'active' : ''
                }`}
                onClick={() => {
                  setFocusedMapLeg('local');
                  setFocusedCarId('all');
                  setZoomPreset('taichung');
                }}
              >
                當地接駁
              </button>
              <button
                type="button"
                className={`apple-segment-btn ${
                  activeLeg === 'return' ? 'active' : ''
                }`}
                onClick={() => {
                  setFocusedMapLeg('return');
                  setFocusedCarId('all');
                  setZoomPreset('auto');
                }}
              >
                回程北上
              </button>
            </div>

            <div className="flex-row" style={{ gap: 4 }}>
              <button
                type="button"
                className={`btn-apple btn-sm ${
                  focusedCarId === 'all' ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => {
                  setFocusedCarId('all');
                  setZoomPreset('auto');
                }}
              >
                全部車隊
              </button>
              {cars.map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  className={`btn-apple btn-sm ${
                    focusedCarId === c.id ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() => {
                    setFocusedCarId(c.id);
                    setZoomPreset('auto');
                  }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: focusedCarId === c.id ? '#fff' : c.color,
                      display: 'inline-block',
                    }}
                  />
                  C{idx + 1}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex-row" style={{ gap: 8 }}>
            <span className="apple-badge badge-blue">
              共 {state.landmarks.length} 處活動場館與地標
            </span>
            {isAdmin && (
              <button
                type="button"
                className="btn-apple btn-primary btn-sm"
                onClick={() => addLandmark()}
              >
                <Plus size={14} /> 新增自訂地標
              </button>
            )}
          </div>
        )}

        <div className="flex-row" style={{ gap: 6 }}>
          {layerMode === 'carpool' && (
            <div className="apple-segmented">
              <button
                type="button"
                className={`apple-segment-btn ${
                  zoomPreset === 'auto' ? 'active' : ''
                }`}
                onClick={() => setZoomPreset('auto')}
              >
                全線視角
              </button>
              <button
                type="button"
                className={`apple-segment-btn ${
                  zoomPreset === 'north' ? 'active' : ''
                }`}
                onClick={() => setZoomPreset('north')}
              >
                雙北放大
              </button>
              <button
                type="button"
                className={`apple-segment-btn ${
                  zoomPreset === 'taichung' ? 'active' : ''
                }`}
                onClick={() => setZoomPreset('taichung')}
              >
                台中放大
              </button>
            </div>
          )}

          <button
            type="button"
            className="btn-apple btn-secondary btn-sm"
            onClick={() =>
              setTileStyle((s) => (s === 'apple' ? 'nlsc' : 'apple'))
            }
          >
            底圖：{tileStyle === 'apple' ? 'Apple 街道圖' : '台灣國土測繪圖'}
          </button>

          {layerMode === 'carpool' && canEditCarpool && (
            <>
              <button
                type="button"
                className="btn-apple btn-tinted btn-sm"
                onClick={() => addCar(activeLeg)}
              >
                <Plus size={14} /> 新增車輛
              </button>
              {activeLeg === 'return' && (
                <button
                  type="button"
                  className="btn-apple btn-secondary btn-sm"
                  onClick={copyOutboundToReturn}
                >
                  <Copy size={14} /> 由去程反轉同步
                </button>
              )}
              <button
                type="button"
                className="btn-apple btn-secondary btn-sm"
                onClick={resetCarsToSuggested}
              >
                <RotateCcw size={14} /> 還原預設分站
              </button>
            </>
          )}

          {!canEditCarpool && layerMode === 'carpool' && (
            <span className="apple-badge badge-neutral">
              <Lock size={11} /> 切換「車長模式」即可編輯起終點、分站與乘客
            </span>
          )}
        </div>
      </div>

      {/* Active Click-on-Map Coordinate Picker Banner */}
      {mapPickTarget && (
        <div
          className="apple-callout callout-blue"
          style={{
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '10px 14px',
          }}
        >
          <div className="flex-row" style={{ gap: 8 }}>
            <Crosshair size={16} style={{ color: 'var(--apple-blue)' }} />
            <strong>
              地圖選點模式：請直接點擊下方地圖任意位置，即可設定「
              {mapPickTarget.label}」的經緯度座標
            </strong>
          </div>
          <button
            type="button"
            className="btn-apple btn-secondary btn-sm"
            onClick={() => setMapPickTarget(null)}
          >
            <X size={13} /> 取消選點
          </button>
        </div>
      )}

      {/* Main Split View: Map Left + Multi-Stop Station Cards Right */}
      <div
        className="map-carpool-layout"
        style={{ display: layerMode === 'rooms' ? 'none' : undefined }}
      >
        <div className="apple-card map-container-card">
          <div
            ref={mapHostRef}
            className={`leaflet-host ${
              tileStyle === 'apple' ? 'apple-map-styled' : ''
            }`}
            style={{ cursor: mapPickTarget ? 'crosshair' : undefined }}
          />
          <div
            className="muted"
            style={{
              padding: '10px 16px',
              borderTop: '0.5px solid var(--separator)',
              fontSize: 12,
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <span>
              🛞 起點發車 ｜ ① ② ③ 分站載人編號與預估到站時間 ｜ 🏁 終點抵達時間
            </span>
            <span>
              目前身分：
              {role === 'admin'
                ? '管理員（可編輯全部地標與車隊）'
                : role === 'driver'
                  ? '車長模式（可編輯起終點、分站與乘客）'
                  : '檢視模式'}
            </span>
          </div>
        </div>

        {/* Right Column */}
        {layerMode === 'landmarks' ? (
          <div className="page-stack" style={{ gap: 12 }}>
            {state.landmarks.map((lm) => {
              const isEditingLm = isAdmin && editingLandmarkId === lm.id;
              return (
                <div key={lm.id} className="apple-card apple-card-compact">
                  {isEditingLm ? (
                    <div className="page-stack" style={{ gap: 8 }}>
                      <div className="flex-between">
                        <strong style={{ fontSize: 13.5, color: 'var(--apple-blue)' }}>
                          編輯地標資訊
                        </strong>
                        <div className="flex-row" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="btn-apple btn-tinted btn-sm"
                            onClick={() =>
                              setMapPickTarget({
                                kind: 'landmark',
                                id: lm.id,
                                label: lm.name,
                              })
                            }
                          >
                            <Crosshair size={12} /> 地圖選點
                          </button>
                          <button
                            type="button"
                            className="btn-apple btn-primary btn-sm"
                            onClick={() => setEditingLandmarkId(null)}
                          >
                            <Check size={12} /> 完成
                          </button>
                        </div>
                      </div>

                      <div className="grid-2">
                        <div className="apple-field">
                          <label className="apple-label">地標名稱</label>
                          <input
                            className="apple-input"
                            value={lm.name}
                            onChange={(e) =>
                              updateLandmark(lm.id, { name: e.target.value })
                            }
                          />
                        </div>
                        <div className="apple-field">
                          <label className="apple-label">天數／時段標籤</label>
                          <input
                            className="apple-input"
                            value={lm.dayTag}
                            onChange={(e) =>
                              updateLandmark(lm.id, { dayTag: e.target.value })
                            }
                          />
                        </div>
                      </div>

                      <div className="grid-3">
                        <div className="apple-field">
                          <label className="apple-label">分類</label>
                          <select
                            className="apple-select"
                            value={lm.category}
                            onChange={(e) =>
                              updateLandmark(lm.id, {
                                category: e.target
                                  .value as TaichungLandmark['category'],
                              })
                            }
                          >
                            <option value="volleyball">排球館</option>
                            <option value="homestay">住宿／包棟</option>
                            <option value="food_fun">餐廳／夜市／娛樂</option>
                          </select>
                        </div>
                        <div className="apple-field">
                          <label className="apple-label">緯度 (Lat)</label>
                          <input
                            type="number"
                            step="0.0001"
                            className="apple-input tabular"
                            value={lm.lat}
                            onChange={(e) =>
                              updateLandmark(lm.id, {
                                lat: Number(e.target.value) || lm.lat,
                              })
                            }
                          />
                        </div>
                        <div className="apple-field">
                          <label className="apple-label">經度 (Lng)</label>
                          <input
                            type="number"
                            step="0.0001"
                            className="apple-input tabular"
                            value={lm.lng}
                            onChange={(e) =>
                              updateLandmark(lm.id, {
                                lng: Number(e.target.value) || lm.lng,
                              })
                            }
                          />
                        </div>
                      </div>

                      <div className="apple-field">
                        <label className="apple-label">地址／區域提示</label>
                        <input
                          className="apple-input"
                          value={lm.addressHint}
                          onChange={(e) =>
                            updateLandmark(lm.id, {
                              addressHint: e.target.value,
                            })
                          }
                        />
                      </div>

                      <div className="apple-field">
                        <label className="apple-label">地標說明</label>
                        <input
                          className="apple-input"
                          value={lm.description}
                          onChange={(e) =>
                            updateLandmark(lm.id, {
                              description: e.target.value,
                            })
                          }
                        />
                      </div>

                      <div className="grid-2">
                        <div className="apple-field">
                          <label className="apple-label">重點提醒（選填）</label>
                          <input
                            className="apple-input"
                            value={lm.highlightNote ?? ''}
                            onChange={(e) =>
                              updateLandmark(lm.id, {
                                highlightNote: e.target.value || undefined,
                              })
                            }
                          />
                        </div>
                        <div className="apple-field">
                          <label className="apple-label">Google Maps 連結</label>
                          <input
                            className="apple-input"
                            value={lm.mapsUrl}
                            onChange={(e) =>
                              updateLandmark(lm.id, { mapsUrl: e.target.value })
                            }
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex-between" style={{ marginBottom: 6 }}>
                        <strong style={{ fontSize: 15 }}>{lm.name}</strong>
                        <div className="flex-row" style={{ gap: 5 }}>
                          <span className="apple-badge badge-blue">
                            {lm.dayTag}
                          </span>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                className="apple-icon-btn"
                                style={{ width: 26, height: 26 }}
                                onClick={() => setEditingLandmarkId(lm.id)}
                                title="編輯此地標"
                              >
                                <Edit3 size={12} />
                              </button>
                              <button
                                type="button"
                                className="apple-icon-btn"
                                style={{ width: 26, height: 26 }}
                                onClick={() => {
                                  if (
                                    window.confirm(`確定要刪除地標「${lm.name}」嗎？`)
                                  ) {
                                    deleteLandmark(lm.id);
                                  }
                                }}
                                title="刪除此地標"
                              >
                                <Trash2
                                  size={12}
                                  style={{ color: 'var(--apple-red-text)' }}
                                />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <div
                        className="muted"
                        style={{ fontSize: 12.5, marginBottom: 6 }}
                      >
                        {lm.addressHint}（{lm.lat.toFixed(4)}, {lm.lng.toFixed(4)}）
                      </div>
                      <p style={{ margin: '0 0 8px', fontSize: 13 }}>
                        {lm.description}
                      </p>
                      {lm.highlightNote && (
                        <div
                          className="apple-callout callout-orange"
                          style={{
                            padding: '8px 11px',
                            fontSize: 12,
                            marginBottom: 8,
                          }}
                        >
                          ⚠️ {lm.highlightNote}
                        </div>
                      )}
                      <a
                        href={lm.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-apple btn-tinted btn-sm"
                      >
                        <Navigation size={13} /> Google Maps 導航
                      </a>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="page-stack" style={{ gap: 14 }}>
            {/* Unassigned Pool */}
            <div className="apple-card apple-card-compact">
              <div className="flex-between" style={{ marginBottom: 8 }}>
                <strong style={{ fontSize: 14 }}>
                  尚未排入本趟車次名單（{unassignedMembers.length} 人）
                </strong>
                <span className="muted" style={{ fontSize: 11.5 }}>
                  {canEditCarpool
                    ? '可直接選取排入任一車次與停靠站'
                    : '自行前往或待車長排入'}
                </span>
              </div>

              {unassignedMembers.length === 0 ? (
                <div className="muted" style={{ fontSize: 12.5 }}>
                  全體 21 位成員皆已排入本趟車次！
                </div>
              ) : (
                <div className="page-stack" style={{ gap: 6 }}>
                  {unassignedMembers.map((m) => (
                    <div
                      key={m.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '7px 10px',
                        borderRadius: 10,
                        background:
                          m.id === whoAmIId
                            ? 'var(--apple-blue-tint)'
                            : 'var(--bg-subtle)',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                          {m.name}
                        </div>
                        <div className="muted" style={{ fontSize: 11.5 }}>
                          所在區域：{m.pickupLabel} · {m.carNote}
                        </div>
                      </div>

                      {canEditCarpool && (
                        <select
                          aria-label={`將 ${m.name} 加入車次分站`}
                          className="apple-select"
                          style={{
                            width: 'auto',
                            fontSize: 12,
                            padding: '4px 8px',
                          }}
                          value=""
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!val) return;
                            const [cId, sId] = val.split('::');
                            assignPassengerToStop(activeLeg, m.id, cId, sId);
                          }}
                        >
                          <option value="">排入車次／站點…</option>
                          {cars.map((c) =>
                            c.stops.length > 0 ? (
                              c.stops.map((st, sIdx) => (
                                <option
                                  key={`${c.id}::${st.id}`}
                                  value={`${c.id}::${st.id}`}
                                >
                                  {c.name.split(' · ')[0]} ➔ 第{sIdx + 1}站:{' '}
                                  {st.label}
                                </option>
                              ))
                            ) : (
                              <option key={c.id} value={`${c.id}::`}>
                                {c.name}（自動建立第1站）
                              </option>
                            ),
                          )}
                        </select>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Multi-Stop Car Cards */}
            {cars
              .filter((c) => focusedCarId === 'all' || c.id === focusedCarId)
              .map((car) => {
                const sched = schedulesByCarId.get(car.id);
                if (!sched) return null;
                const driver = car.driverId
                  ? memberMap.get(car.driverId)
                  : null;
                const allPaxIds = getAllCarPassengerIds(car);
                const occupied = (driver ? 1 : 0) + allPaxIds.length;
                const isOver = occupied > car.seatCapacity;
                const gmapsUrl = buildCarGoogleMapsUrl(car);

                return (
                  <section
                    key={car.id}
                    className="apple-card apple-card-compact"
                    aria-label={car.name}
                  >
                    {/* Card Header */}
                    <div className="flex-between" style={{ marginBottom: 8 }}>
                      <div className="flex-row" style={{ gap: 8 }}>
                        {canEditCarpool ? (
                          <select
                            aria-label="路線顏色"
                            className="apple-select"
                            style={{
                              width: 34,
                              padding: '2px 4px',
                              background: car.color,
                              color: '#fff',
                              borderColor: car.color,
                              fontWeight: 700,
                              fontSize: 11,
                            }}
                            value={car.color}
                            onChange={(e) =>
                              updateCar(activeLeg, car.id, {
                                color: e.target.value,
                              })
                            }
                            title="切換此車路線顏色"
                          >
                            {CAR_COLOR_PALETTE.map((col, idx) => (
                              <option
                                key={col}
                                value={col}
                                style={{ background: col, color: '#fff' }}
                              >
                                色{idx + 1}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            style={{
                              width: 11,
                              height: 11,
                              borderRadius: '50%',
                              background: car.color,
                              display: 'inline-block',
                            }}
                          />
                        )}
                        {canEditCarpool ? (
                          <input
                            aria-label="編輯車次名稱"
                            className="apple-input"
                            style={{
                              fontWeight: 700,
                              fontSize: 14,
                              padding: '3px 8px',
                              width: 185,
                            }}
                            value={car.name}
                            onChange={(e) =>
                              updateCar(activeLeg, car.id, {
                                name: e.target.value,
                              })
                            }
                          />
                        ) : (
                          <strong style={{ fontSize: 15 }}>{car.name}</strong>
                        )}
                      </div>

                      <div className="flex-row" style={{ gap: 6 }}>
                        <span
                          className={`apple-badge tabular ${
                            isOver ? 'badge-red' : 'badge-neutral'
                          }`}
                        >
                          {isOver && <AlertCircle size={11} />}
                          {occupied}/{car.seatCapacity} 座
                        </span>
                        <button
                          type="button"
                          className="btn-apple btn-secondary btn-sm"
                          onClick={() => void copySingleCarNotice(car)}
                          title="複製此車分站時間 LINE 通知"
                        >
                          <Copy size={12} /> 通知
                        </button>
                        <a
                          href={gmapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-apple btn-tinted btn-sm"
                        >
                          <Navigation size={12} /> 多站導航
                        </a>
                        {canEditCarpool && (
                          <button
                            type="button"
                            className="apple-icon-btn"
                            style={{ width: 28, height: 28 }}
                            onClick={() => deleteCar(activeLeg, car.id)}
                            aria-label="刪除此車"
                          >
                            <Trash2
                              size={13}
                              style={{ color: 'var(--apple-red-text)' }}
                            />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Time Estimator Bar */}
                    <div
                      style={{
                        background: 'var(--bg-subtle)',
                        borderRadius: 10,
                        padding: '8px 11px',
                        marginBottom: 10,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8,
                        fontSize: 12.5,
                      }}
                    >
                      <div className="flex-row tabular" style={{ gap: 6 }}>
                        <Clock
                          size={13}
                          style={{ color: 'var(--apple-blue)' }}
                        />
                        <span>
                          <strong>{sched.driverDepartureClock}</strong> 發車 ➔{' '}
                          <strong>{sched.destinationArrivalClock}</strong> 抵達（約{' '}
                          {sched.totalJourneyMinutes} 分 / {sched.totalDistanceKm}{' '}
                          km）
                        </span>
                      </div>

                      {canEditCarpool && (
                        <div className="flex-row" style={{ gap: 5 }}>
                          <select
                            aria-label="時間推算模式"
                            className="apple-select"
                            style={{
                              width: 'auto',
                              fontSize: 11.5,
                              padding: '2px 6px',
                            }}
                            value={car.timingMode}
                            onChange={(e) =>
                              updateCar(activeLeg, car.id, {
                                timingMode: e.target.value as
                                  | 'arrive_by'
                                  | 'depart_at',
                              })
                            }
                          >
                            <option value="arrive_by">依抵達時間回推</option>
                            <option value="depart_at">依發車時間順推</option>
                          </select>
                          <input
                            type="time"
                            aria-label="目標時間"
                            className="apple-input tabular"
                            style={{
                              width: 96,
                              fontSize: 12,
                              padding: '2px 6px',
                            }}
                            value={car.targetTime}
                            onChange={(e) =>
                              updateCar(activeLeg, car.id, {
                                targetTime: e.target.value,
                              })
                            }
                          />
                          <select
                            aria-label="座位上限"
                            className="apple-select tabular"
                            style={{
                              width: 'auto',
                              fontSize: 11.5,
                              padding: '2px 6px',
                            }}
                            value={car.seatCapacity}
                            onChange={(e) =>
                              updateCar(activeLeg, car.id, {
                                seatCapacity: Number(e.target.value),
                              })
                            }
                          >
                            {[2, 3, 4, 5, 6, 7, 8, 9].map((cap) => (
                              <option key={cap} value={cap}>
                                {cap}座
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {canEditCarpool && (
                      <div style={{ marginBottom: 10 }}>
                        <input
                          aria-label="路線備註"
                          className="apple-input"
                          style={{ fontSize: 12, padding: '4px 9px' }}
                          placeholder="路線備註（例：走國道一號、車上有大行李箱）"
                          value={car.routeNote}
                          onChange={(e) =>
                            updateCar(activeLeg, car.id, {
                              routeNote: e.target.value,
                            })
                          }
                        />
                      </div>
                    )}

                    {/* Vertical Multi-Stop Route Timeline */}
                    <div className="route-timeline">
                      {/* Step 0: Driver Origin */}
                      <div className="route-step">
                        <div className="route-step-time">
                          {sched.driverDepartureClock}
                        </div>
                        <div className="route-step-rail">
                          <div
                            className="route-step-dot"
                            style={{ background: car.color }}
                          >
                            🛞
                          </div>
                          <div className="route-step-line" />
                        </div>
                        <div className="route-step-body">
                          <div
                            className="flex-between"
                            style={{ gap: 6, flexWrap: 'wrap' }}
                          >
                            {canEditCarpool ? (
                              <div
                                className="flex-row"
                                style={{ gap: 5, flex: 1, flexWrap: 'wrap' }}
                              >
                                <input
                                  aria-label="起點名稱"
                                  className="apple-input"
                                  style={{
                                    fontSize: 12.5,
                                    fontWeight: 700,
                                    padding: '3px 7px',
                                    minWidth: 120,
                                    flex: 1,
                                  }}
                                  value={car.originLabel}
                                  onChange={(e) =>
                                    updateCar(activeLeg, car.id, {
                                      originLabel: e.target.value,
                                    })
                                  }
                                />
                                <select
                                  aria-label="套用起點預設地標"
                                  className="apple-select"
                                  style={{
                                    width: 'auto',
                                    fontSize: 11,
                                    padding: '3px 6px',
                                  }}
                                  value=""
                                  onChange={(e) => {
                                    const preset =
                                      STATION_PRESETS.find(
                                        (p) => p.label === e.target.value,
                                      ) ??
                                      state.landmarks
                                        .map((lm) => ({
                                          label: lm.name,
                                          lat: lm.lat,
                                          lng: lm.lng,
                                        }))
                                        .find(
                                          (p) => p.label === e.target.value,
                                        );
                                    if (preset) {
                                      updateCar(activeLeg, car.id, {
                                        originLabel: preset.label,
                                        originLat: preset.lat,
                                        originLng: preset.lng,
                                      });
                                    }
                                  }}
                                >
                                  <option value="">套用起點…</option>
                                  {STATION_PRESETS.map((p) => (
                                    <option key={p.label} value={p.label}>
                                      {p.label}
                                    </option>
                                  ))}
                                  {state.landmarks.map((lm) => (
                                    <option key={lm.id} value={lm.name}>
                                      📍 {lm.name}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  className="btn-apple btn-tinted btn-sm"
                                  style={{ padding: '3px 7px', fontSize: 11 }}
                                  onClick={() =>
                                    setMapPickTarget({
                                      kind: 'origin',
                                      carId: car.id,
                                      label: `${car.name} 起點`,
                                    })
                                  }
                                  title="直接在地圖上點擊設定起點座標"
                                >
                                  <Crosshair size={11} /> 地圖選點
                                </button>
                              </div>
                            ) : (
                              <div style={{ fontSize: 13, fontWeight: 700 }}>
                                起點：{car.originLabel}
                              </div>
                            )}

                            {canEditCarpool ? (
                              <select
                                aria-label="選擇車長"
                                className="apple-select"
                                style={{
                                  width: 'auto',
                                  fontSize: 12,
                                  padding: '2px 7px',
                                }}
                                value={car.driverId ?? ''}
                                onChange={(e) =>
                                  setCarDriver(
                                    activeLeg,
                                    car.id,
                                    e.target.value || null,
                                  )
                                }
                              >
                                <option value="">指派車長…</option>
                                {state.members
                                  .filter(
                                    (m) => m.canDrive || m.id === car.driverId,
                                  )
                                  .map((m) => (
                                    <option key={m.id} value={m.id}>
                                      車長：{m.name} ({m.pickupLabel})
                                    </option>
                                  ))}
                              </select>
                            ) : (
                              <span className="apple-badge badge-blue">
                                車長：{driver?.name ?? '待定'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Ordered Stops ① ② ③ */}
                      {sched.stopsSchedule.map((st, sIdx) => {
                        const rawStop = car.stops[sIdx];
                        if (!rawStop) return null;
                        const stopPassengers = st.passengerIds
                          .map((id) => memberMap.get(id))
                          .filter((m): m is Member => Boolean(m));

                        return (
                          <div key={st.stopId} className="route-step">
                            <div className="route-step-time">
                              {st.arrivalClock}
                            </div>
                            <div className="route-step-rail">
                              <div
                                className="route-step-dot"
                                style={{ background: car.color }}
                              >
                                {st.orderIndex}
                              </div>
                              <div className="route-step-line" />
                            </div>
                            <div className="route-step-body">
                              <div
                                style={{
                                  background: 'var(--bg-subtle)',
                                  borderRadius: 10,
                                  padding: '8px 10px',
                                  border: '0.5px solid var(--separator)',
                                }}
                              >
                                <div
                                  className="flex-between"
                                  style={{ gap: 6, marginBottom: 6 }}
                                >
                                  {canEditCarpool ? (
                                    <div
                                      className="flex-row"
                                      style={{
                                        gap: 5,
                                        flex: 1,
                                        flexWrap: 'wrap',
                                      }}
                                    >
                                      <input
                                        aria-label={`第 ${st.orderIndex} 站名稱`}
                                        className="apple-input"
                                        style={{
                                          fontSize: 12.5,
                                          fontWeight: 700,
                                          padding: '3px 7px',
                                          minWidth: 115,
                                          flex: 1,
                                        }}
                                        value={rawStop.label}
                                        onChange={(e) =>
                                          updateCarStop(
                                            activeLeg,
                                            car.id,
                                            rawStop.id,
                                            { label: e.target.value },
                                          )
                                        }
                                      />
                                      <select
                                        aria-label="套用常用捷運站／交流道座標"
                                        className="apple-select"
                                        style={{
                                          width: 'auto',
                                          fontSize: 11,
                                          padding: '3px 6px',
                                        }}
                                        value=""
                                        onChange={(e) => {
                                          const preset = STATION_PRESETS.find(
                                            (p) => p.label === e.target.value,
                                          );
                                          if (preset) {
                                            updateCarStop(
                                              activeLeg,
                                              car.id,
                                              rawStop.id,
                                              {
                                                label: preset.label,
                                                lat: preset.lat,
                                                lng: preset.lng,
                                              },
                                            );
                                          }
                                        }}
                                      >
                                        <option value="">快速選站…</option>
                                        {STATION_PRESETS.map((p) => (
                                          <option key={p.label} value={p.label}>
                                            {p.label}
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        className="btn-apple btn-tinted btn-sm"
                                        style={{
                                          padding: '3px 7px',
                                          fontSize: 11,
                                        }}
                                        onClick={() =>
                                          setMapPickTarget({
                                            kind: 'stop',
                                            carId: car.id,
                                            stopId: rawStop.id,
                                            label: `${car.name} 第${st.orderIndex}站`,
                                          })
                                        }
                                        title="點擊地圖選取此站座標"
                                      >
                                        <Crosshair size={11} /> 選點
                                      </button>
                                    </div>
                                  ) : (
                                    <strong style={{ fontSize: 13.5 }}>
                                      第 {st.orderIndex} 站：{st.label}
                                    </strong>
                                  )}

                                  {canEditCarpool && (
                                    <div className="flex-row" style={{ gap: 3 }}>
                                      <button
                                        type="button"
                                        className="apple-icon-btn"
                                        style={{ width: 24, height: 24 }}
                                        disabled={sIdx === 0}
                                        onClick={() =>
                                          reorderCarStop(
                                            activeLeg,
                                            car.id,
                                            rawStop.id,
                                            'up',
                                          )
                                        }
                                        title="站序上移"
                                      >
                                        <ArrowUp size={11} />
                                      </button>
                                      <button
                                        type="button"
                                        className="apple-icon-btn"
                                        style={{ width: 24, height: 24 }}
                                        disabled={sIdx === car.stops.length - 1}
                                        onClick={() =>
                                          reorderCarStop(
                                            activeLeg,
                                            car.id,
                                            rawStop.id,
                                            'down',
                                          )
                                        }
                                        title="站序下移"
                                      >
                                        <ArrowDown size={11} />
                                      </button>
                                      <button
                                        type="button"
                                        className="apple-icon-btn"
                                        style={{ width: 24, height: 24 }}
                                        onClick={() =>
                                          deleteCarStop(
                                            activeLeg,
                                            car.id,
                                            rawStop.id,
                                          )
                                        }
                                        title="刪除此站"
                                      >
                                        <Trash2 size={11} />
                                      </button>
                                    </div>
                                  )}
                                </div>

                                <div
                                  className="muted tabular"
                                  style={{ fontSize: 11.5, marginBottom: 6 }}
                                >
                                  前段車程 {st.driveMinutesFromPrev} 分（
                                  {st.distanceKmFromPrev} km）· 停靠緩衝{' '}
                                  {canEditCarpool ? (
                                    <select
                                      aria-label="停靠分鐘"
                                      style={{
                                        border: '1px solid var(--separator)',
                                        borderRadius: 6,
                                        background: 'var(--bg-card)',
                                        fontSize: 11,
                                        padding: '0 4px',
                                      }}
                                      value={rawStop.dwellMinutes}
                                      onChange={(e) =>
                                        updateCarStop(
                                          activeLeg,
                                          car.id,
                                          rawStop.id,
                                          {
                                            dwellMinutes: Number(
                                              e.target.value,
                                            ),
                                          },
                                        )
                                      }
                                    >
                                      {[2, 3, 4, 5, 8, 10].map((dm) => (
                                        <option key={dm} value={dm}>
                                          {dm} 分
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    `${st.dwellMinutes} 分`
                                  )}{' '}
                                  ➔ {st.departureClock} 續行
                                </div>

                                {/* Passengers Boarding at This Stop */}
                                <div className="flex-row" style={{ gap: 5 }}>
                                  {stopPassengers.map((p) => (
                                    <span
                                      key={p.id}
                                      className={`apple-badge ${
                                        p.id === whoAmIId
                                          ? 'badge-blue'
                                          : 'badge-green'
                                      }`}
                                      style={{ gap: 5 }}
                                    >
                                      <span>{p.name}</span>
                                      {canEditCarpool && (
                                        <button
                                          type="button"
                                          style={{
                                            border: 'none',
                                            background: 'none',
                                            cursor: 'pointer',
                                            padding: 0,
                                            color: 'inherit',
                                            fontWeight: 800,
                                          }}
                                          title="移回未分車名單"
                                          onClick={() =>
                                            assignPassengerToStop(
                                              activeLeg,
                                              p.id,
                                              null,
                                            )
                                          }
                                        >
                                          ×
                                        </button>
                                      )}
                                    </span>
                                  ))}

                                  {canEditCarpool && (
                                    <select
                                      aria-label="加入乘客至此站"
                                      className="apple-select"
                                      style={{
                                        width: 'auto',
                                        fontSize: 11.5,
                                        padding: '2px 7px',
                                      }}
                                      value=""
                                      onChange={(e) => {
                                        if (e.target.value) {
                                          assignPassengerToStop(
                                            activeLeg,
                                            e.target.value,
                                            car.id,
                                            rawStop.id,
                                          );
                                        }
                                      }}
                                    >
                                      <option value="">+ 載客…</option>
                                      {state.members
                                        .filter(
                                          (m) =>
                                            m.id !== car.driverId &&
                                            !rawStop.passengerIds.includes(
                                              m.id,
                                            ),
                                        )
                                        .map((m) => (
                                          <option key={m.id} value={m.id}>
                                            {m.name} ({m.pickupLabel})
                                          </option>
                                        ))}
                                    </select>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {/* Add Stop Button */}
                      {canEditCarpool && (
                        <div className="route-step">
                          <div className="route-step-time" />
                          <div className="route-step-rail">
                            <div
                              className="route-step-dot"
                              style={{
                                background: 'var(--bg-segmented)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              +
                            </div>
                            <div className="route-step-line" />
                          </div>
                          <div className="route-step-body">
                            <button
                              type="button"
                              className="btn-apple btn-tinted btn-sm"
                              onClick={() => addCarStop(activeLeg, car.id)}
                            >
                              <Plus size={13} /> 新增分站載人點
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Final Step: Destination Arrival */}
                      <div className="route-step">
                        <div
                          className="route-step-time"
                          style={{ color: 'var(--apple-blue)' }}
                        >
                          {sched.destinationArrivalClock}
                        </div>
                        <div className="route-step-rail">
                          <div
                            className="route-step-dot"
                            style={{ background: 'var(--apple-blue)' }}
                          >
                            🏁
                          </div>
                        </div>
                        <div
                          className="route-step-body"
                          style={{ paddingBottom: 2 }}
                        >
                          {canEditCarpool ? (
                            <div
                              className="flex-row"
                              style={{ gap: 5, flexWrap: 'wrap', marginBottom: 4 }}
                            >
                              <input
                                aria-label="終點名稱"
                                className="apple-input"
                                style={{
                                  fontSize: 12.5,
                                  fontWeight: 700,
                                  padding: '3px 7px',
                                  minWidth: 130,
                                  flex: 1,
                                }}
                                value={car.destinationLabel}
                                onChange={(e) =>
                                  updateCar(activeLeg, car.id, {
                                    destinationLabel: e.target.value,
                                  })
                                }
                              />
                              <select
                                aria-label="從地標快速套用終點"
                                className="apple-select"
                                style={{
                                  width: 'auto',
                                  fontSize: 11,
                                  padding: '3px 6px',
                                }}
                                value=""
                                onChange={(e) => {
                                  const lm = state.landmarks.find(
                                    (x) => x.id === e.target.value,
                                  );
                                  const st = STATION_PRESETS.find(
                                    (p) => p.label === e.target.value,
                                  );
                                  if (lm) {
                                    updateCar(activeLeg, car.id, {
                                      destinationLabel: lm.name,
                                      destinationLat: lm.lat,
                                      destinationLng: lm.lng,
                                    });
                                  } else if (st) {
                                    updateCar(activeLeg, car.id, {
                                      destinationLabel: st.label,
                                      destinationLat: st.lat,
                                      destinationLng: st.lng,
                                    });
                                  }
                                }}
                              >
                                <option value="">套用終點…</option>
                                {state.landmarks.map((lm) => (
                                  <option key={lm.id} value={lm.id}>
                                    📍 {lm.name}
                                  </option>
                                ))}
                                {STATION_PRESETS.map((p) => (
                                  <option key={p.label} value={p.label}>
                                    {p.label}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className="btn-apple btn-tinted btn-sm"
                                style={{ padding: '3px 7px', fontSize: 11 }}
                                onClick={() =>
                                  setMapPickTarget({
                                    kind: 'destination',
                                    carId: car.id,
                                    label: `${car.name} 終點`,
                                  })
                                }
                                title="點擊地圖選取終點座標"
                              >
                                <Crosshair size={11} /> 地圖選點
                              </button>
                            </div>
                          ) : (
                            <div style={{ fontSize: 13, fontWeight: 700 }}>
                              抵達：{car.destinationLabel}
                            </div>
                          )}
                          <div
                            className="muted tabular"
                            style={{ fontSize: 11.5 }}
                          >
                            末段國道車程約 {sched.finalLegDriveMinutes} 分（
                            {sched.finalLegDistanceKm} km）
                            {!canEditCarpool && car.routeNote
                              ? ` · ${car.routeNote}`
                              : ''}
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
}
