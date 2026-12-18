import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  CalendarPlus,
  Check,
  Clock,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  ExternalLink,
  MapPin,
  Moon,
  Navigation,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  Sun,
  Sunset,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { ATTRACTIONS, PARKS, type ParkId, type ResortId } from '../data/parks';
import { HOTELS } from '../data/hotelsAndDining';
import { getParkHopRoute } from '../data/transit';
import { getInParkDirections } from '../data/inParkDirections';
import { getDayLlMultiPassRate, getDaySinglePassCost, type PaceStyle } from '../utils/calculator';
import {
  analyzeDayCapacity,
  formatMinutes,
  formatWaitDuration,
  generateItinerary,
  getParkCloseMin,
  parseTimeToMin,
  recalculateTimeline,
  type ItineraryItem,
  type PlanningPriority,
} from '../utils/itinerary';
import {
  describeWeatherCode,
  fetchParkWeather,
  getWeatherAdviceForStop,
  type DayWeatherForecast,
  type WeatherKind,
} from '../utils/weather';
import {
  fetchParkScheduleForDate,
  type DayParkSchedule,
} from '../utils/parkHours';
import {
  buildShareTripUrl,
  downloadItineraryIcs,
  fetchLiveParkData,
  getBookingMilestones,
  getHotelTransitEstimate,
  getMultiPassBookingCheatSheet,
  getUpcomingRefurbishments,
  optimizeBestParksForTrip,
  type DayFullBreakdown,
  type LiveAttractionStatus,
  type OptimizedDayRecommendation,
  type TripOptimizerPreferences,
} from '../utils/liveOperations';
import { PlanMyTripModal } from './PlanMyTripModal';
import {
  formatDistanceToPark,
  getAppleMapsWalkingUrl,
  getDistanceAndWalk,
  getGoogleMapsWalkingUrl,
  getNearestPark,
  getOsmEmbedUrl,
  getRankedTransitOptions,
  getTargetNavigationInfo,
  PARK_COORDS,
  type GpsPosition,
} from '../utils/gps';

export interface SavedDayPlan {
  dayIndex: number;
  dateLabel: string;
  resort: ResortId;
  primaryParkId: ParkId;
  parkHop: boolean;
  hopParkIds: ParkId[];
  arrivalTimeMin: number;
  departureTimeMin?: number;
  hasSpecialEventTicket?: boolean;
  useLL: boolean;
  selectedSinglePassIds?: string[];
  minChildHeight: number;
  riderSwitchMode?: boolean;
  planningPriority?: PlanningPriority;
  middayBreakMin?: 0 | 90 | 120;
  selectedRides: string[];
  items: ItineraryItem[];
  removedAttractions: string[];
}

interface DynamicItineraryProps {
  initialResort: ResortId;
  initialPace: PaceStyle;
  checkInDate: string;
  parkDays: number;
  partySize?: number;
  hotelId: string;
  hotelByNight?: Record<number, string>;
  selectedRestaurantIds: string[];
  onParkDaysChange: (days: number) => void;
  isPro: boolean;
  onRequestUnlock: () => void;
}

const DEFAULT_SELECTED: Record<ParkId, string[]> = {
  mk: ['mk-sdmt', 'mk-tiana', 'mk-peter', 'mk-haunted', 'mk-pirates', 'mk-space'],
  epcot: ['ep-guardians', 'ep-remy', 'ep-frozen', 'ep-soarin', 'ep-test', 'ep-spaceship'],
  hs: ['hs-rise', 'hs-slinky', 'hs-mmrr', 'hs-tower', 'hs-falcon', 'hs-mania'],
  ak: ['ak-fop', 'ak-safari', 'ak-everest', 'ak-navi', 'ak-lion'],
  dl: ['dl-rise', 'dl-indy', 'dl-space', 'dl-mmrr', 'dl-pirates', 'dl-haunted'],
  dca: ['dca-racers', 'dca-guardians', 'dca-incredicoaster', 'dca-web', 'dca-soarin', 'dca-midway'],
};

function getArrivalOptions(
  parkId: ParkId,
  schedule?: DayParkSchedule,
  hasSpecialEventTicket?: boolean,
  hasEarlyEntry: boolean = true
): Array<{ min: number; label: string }> {
  const parkInfo = PARKS.find((p) => p.id === parkId)!;
  const openMin = schedule?.openMin ?? parseTimeToMin(parkInfo.typicalOpen);
  const earlyMin = schedule?.earlyEntryMin ?? openMin - 30;
  const effectiveClose =
    hasSpecialEventTicket && schedule?.specialEvent
      ? schedule.specialEvent.endMin
      : schedule?.closeMin ?? getParkCloseMin(parkId);
  const latestArrivalMin = effectiveClose - 120;

  const isWdwPark =
    parkId === 'mk' || parkId === 'epcot' || parkId === 'hs' || parkId === 'ak';
  const showEarlyEntry = isWdwPark && hasEarlyEntry;

  const opts: Array<{ min: number; label: string }> = showEarlyEntry
    ? [
        { min: earlyMin, label: `${formatMinutes(earlyMin)} (Early Entry — 30m prior)` },
        { min: openMin, label: `${formatMinutes(openMin)} (Standard Open)` },
      ]
    : [{ min: openMin, label: `${formatMinutes(openMin)} (Standard Open)` }];

  for (let m = openMin + 30; m <= latestArrivalMin; m += m < 11 * 60 ? 30 : 60) {
    opts.push({ min: m, label: formatMinutes(m) });
  }
  if (opts[opts.length - 1]?.min < latestArrivalMin) {
    opts.push({ min: latestArrivalMin, label: formatMinutes(latestArrivalMin) });
  }
  return opts;
}

function getDepartureOptions(
  parkCloseMin: number,
  arrivalTimeMin: number,
  endLabel: string = 'Park Close'
): Array<{ min: number; label: string }> {
  const opts: Array<{ min: number; label: string }> = [];
  const startMin = Math.max(arrivalTimeMin + 120, 12 * 60);
  for (let m = startMin; m <= parkCloseMin - 30; m += 60) {
    opts.push({ min: m, label: formatMinutes(m) });
  }
  opts.push({
    min: parkCloseMin,
    label: `${formatMinutes(parkCloseMin)} (${endLabel})`,
  });
  return opts;
}

function snapToNearestOption(
  opts: Array<{ min: number; label: string }>,
  targetMin: number
): number {
  if (opts.length === 0) return targetMin;
  let best = opts[0].min;
  let bestDiff = Math.abs(best - targetMin);
  for (const o of opts) {
    const diff = Math.abs(o.min - targetMin);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = o.min;
    }
  }
  return best;
}

function getDayDateIso(checkInIso: string, dayOffset: number): string {
  const [y, m, d] = checkInIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + dayOffset);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function getDayDateLabel(checkInIso: string, dayOffset: number): string {
  const [y, m, d] = checkInIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + dayOffset);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function loadSavedCalendar(): Record<number, SavedDayPlan> {
  try {
    const raw = localStorage.getItem('parkcraft_saved_calendar');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export const DynamicItinerary: React.FC<DynamicItineraryProps> = ({
  initialResort,
  initialPace,
  checkInDate,
  parkDays,
  partySize = 4,
  hotelId,
  hotelByNight,
  selectedRestaurantIds,
  onParkDaysChange,
  isPro,
  onRequestUnlock,
}) => {
  const cappedDays = Math.min(10, Math.max(1, parkDays));

  const [savedCalendar, setSavedCalendar] = useState<Record<number, SavedDayPlan>>(() =>
    loadSavedCalendar()
  );
  const [activeDayIndex, setActiveDayIndex] = useState<number>(0);

  const initialDay0 = savedCalendar[0];
  const [resort, setResort] = useState<ResortId>(initialDay0?.resort ?? initialResort);
  const [parkId, setParkId] = useState<ParkId>(
    initialDay0?.primaryParkId ?? (initialResort === 'wdw' ? 'mk' : 'dl')
  );
  const [parkHop, setParkHop] = useState<boolean>(initialDay0?.parkHop ?? false);
  const [hopParkIds, setHopParkIds] = useState<ParkId[]>(initialDay0?.hopParkIds ?? []);
  const [arrivalTimeMin, setArrivalTimeMin] = useState<number>(
    initialDay0?.arrivalTimeMin ?? 9 * 60
  );
  const [departureTimeMin, setDepartureTimeMin] = useState<number>(
    initialDay0?.departureTimeMin ??
      getParkCloseMin(initialDay0?.primaryParkId ?? (initialResort === 'wdw' ? 'mk' : 'dl'))
  );
  const [hasSpecialEventTicket, setHasSpecialEventTicket] = useState<boolean>(
    initialDay0?.hasSpecialEventTicket ?? false
  );
  const [useLL, setUseLL] = useState<boolean>(initialDay0?.useLL ?? false);
  const [selectedSinglePassIds, setSelectedSinglePassIds] = useState<string[]>(
    initialDay0?.selectedSinglePassIds ?? []
  );
  const [minChildHeight, setMinChildHeight] = useState<number>(initialDay0?.minChildHeight ?? 0);
  const [riderSwitchMode, setRiderSwitchMode] = useState<boolean>(
    initialDay0?.riderSwitchMode ?? false
  );
  const [planningPriority, setPlanningPriority] = useState<PlanningPriority>(
    initialDay0?.planningPriority ?? 'balanced'
  );
  const [middayBreakMin, setMiddayBreakMin] = useState<0 | 90 | 120>(
    initialDay0?.middayBreakMin ?? 0
  );
  const [selectedRides, setSelectedRides] = useState<string[]>(
    initialDay0?.selectedRides ?? DEFAULT_SELECTED[initialResort === 'wdw' ? 'mk' : 'dl']
  );

  // Track changes per day so "Dismiss" hides unnecessary-LL alert until 3+ changes
  const [planChangeCounts, setPlanChangeCounts] = useState<Record<number, number>>({});
  const [dismissedLlAtCount, setDismissedLlAtCount] = useState<Record<number, number>>({});
  const recordPlanChange = () => {
    setPlanChangeCounts((prev) => ({
      ...prev,
      [activeDayIndex]: (prev[activeDayIndex] ?? 0) + 1,
    }));
  };

  // Live day-of controls
  const [delayMin, setDelayMin] = useState<number>(0);
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [customTitle, setCustomTitle] = useState<string>('');
  const [customDur, setCustomDur] = useState<number>(45);
  const [liveStatuses, setLiveStatuses] = useState<Record<string, LiveAttractionStatus>>({});
  const [liveSyncTime, setLiveSyncTime] = useState<string | null>(null);
  const [optimizingTrip, setOptimizingTrip] = useState<boolean>(false);
  const [tripOptimizationNote, setTripOptimizationNote] = useState<Array<{
    dayLabel: string;
    parksLabel: string;
    reason: string;
    breakdown: DayFullBreakdown;
  }> | null>(null);
  const [showFullBreakdown, setShowFullBreakdown] = useState<boolean>(false);
  const [showPlanTripModal, setShowPlanTripModal] = useState<boolean>(false);
  const [shareCopied, setShareCopied] = useState<boolean>(false);

  const initialGenerated = useMemo(() => {
    if (initialDay0) {
      return generateItinerary({
        primaryParkId: initialDay0.primaryParkId,
        parkHop: initialDay0.parkHop,
        hopParkIds: initialDay0.hopParkIds,
        arrivalTimeMin: initialDay0.arrivalTimeMin,
        departureTimeMin: initialDay0.departureTimeMin,
        hasSpecialEventTicket: initialDay0.hasSpecialEventTicket ?? false,
        pace: initialPace,
        useLightningLane: initialDay0.useLL,
        selectedSinglePassIds: initialDay0.selectedSinglePassIds ?? [],
        minChildHeight: initialDay0.minChildHeight,
        riderSwitchMode: initialDay0.riderSwitchMode ?? false,
        planningPriority: initialDay0.planningPriority ?? 'balanced',
        middayBreakMin: initialDay0.middayBreakMin ?? 0,
        selectedRideIds: initialDay0.selectedRides,
        selectedRestaurantIds,
      });
    }
    return generateItinerary({
      primaryParkId: initialResort === 'wdw' ? 'mk' : 'dl',
      parkHop: false,
      hopParkIds: [],
      arrivalTimeMin: 9 * 60,
      hasSpecialEventTicket: false,
      pace: initialPace,
      useLightningLane: false,
      selectedSinglePassIds: [],
      minChildHeight: 0,
      selectedRideIds: DEFAULT_SELECTED[initialResort === 'wdw' ? 'mk' : 'dl'],
      selectedRestaurantIds,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [items, setItems] = useState<ItineraryItem[]>(initialGenerated.items);
  const [removedAttractions, setRemovedAttractions] = useState<string[]>(
    initialGenerated.removedAttractions
  );
  const [showSwitchRemoved, setShowSwitchRemoved] = useState<boolean>(false);
  const [openRefurbSwapId, setOpenRefurbSwapId] = useState<string | null>(null);

  // Real-time weather forecast & live Disney park calendar
  const [weatherForecast, setWeatherForecast] = useState<DayWeatherForecast | null>(null);
  const [parkSchedules, setParkSchedules] = useState<Partial<Record<ParkId, DayParkSchedule>>>({});
  const activeDayIso = useMemo(
    () => getDayDateIso(checkInDate, activeDayIndex),
    [checkInDate, activeDayIndex]
  );
  const todayIso = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }, []);
  const isViewingToday = activeDayIso === todayIso;

  useEffect(() => {
    let cancelled = false;
    fetchParkWeather(resort, activeDayIso).then((data) => {
      if (!cancelled) setWeatherForecast(data);
    });
    return () => {
      cancelled = true;
    };
  }, [resort, activeDayIso]);

  // Automatic Live Wait & Ride-Down Sync (polls every 90s without user clicking any button)
  useEffect(() => {
    let cancelled = false;
    const parksToSync = parkHop
      ? [parkId, ...hopParkIds.filter((id) => id !== parkId)]
      : [parkId];

    const runSync = async (force = false) => {
      const results = await Promise.all(
        parksToSync.map((p) => fetchLiveParkData(p, force))
      );
      if (cancelled) return;
      const merged: Record<string, LiveAttractionStatus> = {};
      results.forEach((m) => Object.assign(merged, m));
      setLiveStatuses(merged);
      setLiveSyncTime(
        new Date().toLocaleTimeString('en-US', {
          hour: 'numeric',
          minute: '2-digit',
        })
      );
    };

    runSync(false);
    const interval = setInterval(() => {
      runSync(true);
    }, 90_000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [parkId, parkHop, hopParkIds]);

  useEffect(() => {
    let cancelled = false;
    const parksForResort = PARKS.filter((p) => p.resort === resort).map((p) => p.id);
    const activeSet = parkHop
      ? [parkId, ...hopParkIds.filter((id) => id !== parkId)]
      : [parkId];

    Promise.all(
      parksForResort.map(async (pId) => [pId, await fetchParkScheduleForDate(pId, activeDayIso)] as const)
    ).then((entries) => {
      if (cancelled) return;
      const nextSchedules: Partial<Record<ParkId, DayParkSchedule>> = {};
      for (const [pId, sched] of entries) {
        if (sched) nextSchedules[pId] = sched;
      }
      setParkSchedules(nextSchedules);

      const anySpecial = activeSet.some((id) => Boolean(nextSchedules[id]?.specialEvent));
      const nextSpecialActive = anySpecial ? hasSpecialEventTicket : false;
      if (!anySpecial && hasSpecialEventTicket) {
        setHasSpecialEventTicket(false);
      }

      const activeHotelId = hotelByNight?.[activeDayIndex] ?? hotelId;
      const activeHotel =
        HOTELS.find((h) => h.id === activeHotelId && h.resort === resort) ??
        HOTELS.find((h) => h.resort === resort);
      const hotelExt = Boolean(activeHotel?.extendedEvening);

      const finalParkId = activeSet[activeSet.length - 1];
      const finalSched = nextSchedules[finalParkId];
      const liveClose =
        nextSpecialActive && finalSched?.specialEvent
          ? finalSched.specialEvent.endMin
          : hotelExt && finalSched?.extendedEvening
            ? finalSched.extendedEvening.endMin
            : finalSched?.closeMin ?? getParkCloseMin(finalParkId);
      const staticClose = getParkCloseMin(finalParkId);
      const wasAtRegularClose =
        finalSched !== undefined && departureTimeMin === finalSched.closeMin;
      if (
        departureTimeMin >= staticClose ||
        departureTimeMin > liveClose ||
        (hotelExt && finalSched?.extendedEvening && wasAtRegularClose)
      ) {
        setDepartureTimeMin(liveClose);
      }
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resort, parkId, parkHop, hopParkIds, activeDayIso]);

  // Regenerate itinerary whenever live weather, live Disney park schedules, or today's live wait sync updates
  useEffect(() => {
    const activeHId = hotelByNight?.[activeDayIndex] ?? hotelId;
    const activeH =
      HOTELS.find((h) => h.id === activeHId && h.resort === resort) ??
      HOTELS.find((h) => h.resort === resort);
    const transit = getHotelTransitEstimate(activeH, parkId);
    const adapted = generateItinerary({
      primaryParkId: parkId,
      parkHop,
      hopParkIds,
      arrivalTimeMin,
      departureTimeMin,
      hasSpecialEventTicket,
      hasExtendedEvening: Boolean(activeH?.extendedEvening),
      pace: initialPace,
      useLightningLane: useLL,
      selectedSinglePassIds,
      minChildHeight,
      riderSwitchMode,
      planningPriority,
      middayBreakMin,
      hotelTransitMin: transit.oneWayMin,
      hotelTransitMode: transit.mode,
      hotelName: activeH?.name,
      liveStatuses: isViewingToday ? liveStatuses : undefined,
      selectedRideIds: selectedRides,
      selectedRestaurantIds,
      weatherForecast,
      parkSchedules,
    });
    setItems(adapted.items);
    setRemovedAttractions(adapted.removedAttractions);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weatherForecast, parkSchedules, isViewingToday ? liveStatuses : null]);

  // Live browser GPS tracking
  const [gpsEnabled, setGpsEnabled] = useState<boolean>(false);
  const [gpsPos, setGpsPos] = useState<GpsPosition | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<{
    uid: string;
    kind: ItineraryItem['kind'];
    title: string;
    land: string;
    lat: number;
    lon: number;
    note: string;
    fromParkId?: ParkId;
    toParkId?: ParkId;
  } | null>(null);
  const [showMapModal, setShowMapModal] = useState<boolean>(false);
  const [arrivedBanner, setArrivedBanner] = useState<string | null>(null);

  const getItemCoords = (item: ItineraryItem): { lat: number; lon: number } => {
    const ride = item.attractionId
      ? ATTRACTIONS.find((a) => a.id === item.attractionId)
      : undefined;
    const fallbackCoord = PARK_COORDS[item.parkId ?? parkId];
    return {
      lat: item.lat ?? ride?.lat ?? fallbackCoord.lat,
      lon: item.lon ?? ride?.lon ?? fallbackCoord.lon,
    };
  };

  const openNavigation = (item: ItineraryItem, itemIdx: number) => {
    let { lat, lon } = getItemCoords(item);
    let land = item.land;

    // Infer fromParkId if missing (e.g. from older saved localStorage plans)
    let inferredFromParkId = item.fromParkId;
    if (item.kind === 'transit' && !inferredFromParkId) {
      for (let i = itemIdx - 1; i >= 0; i--) {
        if (items[i].parkId) {
          inferredFromParkId = items[i].parkId;
          break;
        }
      }
      if (!inferredFromParkId) inferredFromParkId = parkId;
    }

    if (item.kind === 'transit' && inferredFromParkId && item.parkId) {
      const route = getParkHopRoute(inferredFromParkId, item.parkId);
      const origin = gpsPos
        ? { lat: gpsPos.lat, lon: gpsPos.lon }
        : PARK_COORDS[inferredFromParkId];
      const ranked = getRankedTransitOptions(origin.lat, origin.lon, [
        route.recommended,
        ...route.alternatives,
      ]);
      if (ranked.length > 0) {
        lat = ranked[0].pickupLat;
        lon = ranked[0].pickupLon;
        land = `${ranked[0].mode} • ${ranked[0].rangeLabel}`;
      }
    }

    setArrivedBanner(null);
    setShowMapModal(false);
    setGpsEnabled(true);
    setActiveNav({
      uid: item.uid,
      kind: item.kind,
      title: item.title,
      land,
      lat,
      lon,
      note: item.note,
      fromParkId: inferredFromParkId,
      toParkId: item.parkId,
    });
  };

  // Auto-exit "Get There" mode once the user arrives at their destination
  useEffect(() => {
    if (!activeNav || !gpsPos) return;
    const info = getTargetNavigationInfo(gpsPos, activeNav.lat, activeNav.lon);
    if (info?.arrived) {
      const arrivedTitle = activeNav.title;
      setActiveNav(null);
      setShowMapModal(false);
      setArrivedBanner(`✓ You have arrived at ${arrivedTitle}!`);
      const timer = setTimeout(() => setArrivedBanner(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [activeNav, gpsPos]);

  useEffect(() => {
    if (!gpsEnabled) {
      setGpsError(null);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('GPS location is not supported in this browser.');
      return;
    }
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsError(null);
        setGpsPos({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy),
          updatedAt: Date.now(),
        });
      },
      (err) => {
        setGpsError(
          err.code === 1
            ? 'Location permission denied. Enable location access in Safari/browser settings.'
            : 'Unable to determine GPS position.'
        );
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 10000 }
    );
    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [gpsEnabled]);

  // Auto-save active day's plan whenever any field or item changes
  useEffect(() => {
    const plan: SavedDayPlan = {
      dayIndex: activeDayIndex,
      dateLabel: getDayDateLabel(checkInDate, activeDayIndex),
      resort,
      primaryParkId: parkId,
      parkHop,
      hopParkIds,
      arrivalTimeMin,
      departureTimeMin,
      hasSpecialEventTicket,
      useLL,
      selectedSinglePassIds,
      minChildHeight,
      riderSwitchMode,
      planningPriority,
      middayBreakMin,
      selectedRides,
      items,
      removedAttractions,
    };

    setSavedCalendar((prev) => {
      const next = { ...prev, [activeDayIndex]: plan };
      try {
        localStorage.setItem('parkcraft_saved_calendar', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [
    activeDayIndex,
    checkInDate,
    resort,
    parkId,
    parkHop,
    hopParkIds,
    arrivalTimeMin,
    departureTimeMin,
    hasSpecialEventTicket,
    useLL,
    selectedSinglePassIds,
    minChildHeight,
    riderSwitchMode,
    planningPriority,
    middayBreakMin,
    selectedRides,
    items,
    removedAttractions,
  ]);

  const activeParks = useMemo(
    () => (parkHop ? [parkId, ...hopParkIds.filter((id) => id !== parkId)] : [parkId]),
    [parkHop, parkId, hopParkIds]
  );

  const activeHotelId = hotelByNight?.[activeDayIndex] ?? hotelId;
  const activeHotel =
    HOTELS.find((h) => h.id === activeHotelId && h.resort === resort) ??
    HOTELS.find((h) => h.resort === resort);
  const hasExtendedEvening = Boolean(activeHotel?.extendedEvening);
  const hotelTransit = useMemo(
    () => getHotelTransitEstimate(activeHotel, parkId),
    [activeHotel, parkId]
  );

  const resortParks = useMemo(() => PARKS.filter((p) => p.resort === resort), [resort]);
  const parkCloseMin = useMemo(() => {
    const finalParkId = activeParks[activeParks.length - 1];
    const sched = parkSchedules[finalParkId];
    if (hasSpecialEventTicket && sched?.specialEvent) {
      return sched.specialEvent.endMin;
    }
    if (hasExtendedEvening && sched?.extendedEvening) {
      return sched.extendedEvening.endMin;
    }
    return sched?.closeMin ?? getParkCloseMin(finalParkId);
  }, [activeParks, parkSchedules, hasSpecialEventTicket, hasExtendedEvening]);

  const prevParkCloseRef = useRef(parkCloseMin);
  useEffect(() => {
    const prevClose = prevParkCloseRef.current;
    if (prevClose !== parkCloseMin) {
      prevParkCloseRef.current = parkCloseMin;
      const finalSched = parkSchedules[activeParks[activeParks.length - 1]];
      const wasAtRegularClose =
        finalSched !== undefined && departureTimeMin === finalSched.closeMin;
      if (
        departureTimeMin >= prevClose ||
        departureTimeMin > parkCloseMin ||
        (hasExtendedEvening && finalSched?.extendedEvening && wasAtRegularClose)
      ) {
        setDepartureTimeMin(parkCloseMin);
        rebuildPlan({ departureTimeMin: parkCloseMin, skipChangeCount: true });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parkCloseMin]);

  const hasEarlyEntry = Boolean(activeHotel?.earlyEntry);
  useEffect(() => {
    const opts = getArrivalOptions(parkId, parkSchedules[parkId], hasSpecialEventTicket, hasEarlyEntry);
    if (opts.length > 0 && arrivalTimeMin < opts[0].min) {
      const snapped = opts[0].min;
      setArrivalTimeMin(snapped);
      rebuildPlan({ arrivalTimeMin: snapped, skipChangeCount: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasEarlyEntry, parkId]);

  const capacity = useMemo(
    () =>
      analyzeDayCapacity({
        primaryParkId: parkId,
        parkHop,
        hopParkIds,
        arrivalTimeMin,
        departureTimeMin,
        hasSpecialEventTicket,
        hasExtendedEvening,
        pace: initialPace,
        useLightningLane: useLL,
        selectedSinglePassIds,
        minChildHeight,
        riderSwitchMode,
        planningPriority,
        middayBreakMin,
        hotelTransitMin: hotelTransit.oneWayMin,
        liveStatuses: isViewingToday ? liveStatuses : undefined,
        selectedRideIds: selectedRides,
        parkSchedules,
      }),
    [
      parkId,
      parkHop,
      hopParkIds,
      arrivalTimeMin,
      departureTimeMin,
      hasSpecialEventTicket,
      hasExtendedEvening,
      initialPace,
      useLL,
      selectedSinglePassIds,
      minChildHeight,
      riderSwitchMode,
      planningPriority,
      middayBreakMin,
      hotelTransit.oneWayMin,
      isViewingToday,
      liveStatuses,
      selectedRides,
      parkSchedules,
    ]
  );

  const rebuildPlan = (overrides?: {
    parkId?: ParkId;
    parkHop?: boolean;
    hopParkIds?: ParkId[];
    arrivalTimeMin?: number;
    departureTimeMin?: number;
    hasSpecialEventTicket?: boolean;
    useLL?: boolean;
    selectedSinglePassIds?: string[];
    minChildHeight?: number;
    riderSwitchMode?: boolean;
    planningPriority?: PlanningPriority;
    middayBreakMin?: 0 | 90 | 120;
    selectedRides?: string[];
    skipChangeCount?: boolean;
  }) => {
    const nextParkId = overrides?.parkId ?? parkId;
    const nextParkHop = overrides?.parkHop ?? parkHop;
    const nextHopIds = overrides?.hopParkIds ?? hopParkIds;
    const nextArrival = overrides?.arrivalTimeMin ?? arrivalTimeMin;
    const nextDeparture = overrides?.departureTimeMin ?? departureTimeMin;
    const nextSpecial = overrides?.hasSpecialEventTicket ?? hasSpecialEventTicket;
    const nextLL = overrides?.useLL ?? useLL;
    const nextSinglePass = overrides?.selectedSinglePassIds ?? selectedSinglePassIds;
    const nextHeight = overrides?.minChildHeight ?? minChildHeight;
    const nextRiderSwitch = overrides?.riderSwitchMode ?? riderSwitchMode;
    const nextPriority = overrides?.planningPriority ?? planningPriority;
    const nextBreak = overrides?.middayBreakMin ?? middayBreakMin;
    const nextRides = overrides?.selectedRides ?? selectedRides;

    if (!overrides?.skipChangeCount) {
      recordPlanChange();
    }

    const transit = getHotelTransitEstimate(activeHotel, nextParkId);
    setDelayMin(0);
    const generated = generateItinerary({
      primaryParkId: nextParkId,
      parkHop: nextParkHop,
      hopParkIds: nextHopIds,
      arrivalTimeMin: nextArrival,
      departureTimeMin: nextDeparture,
      hasSpecialEventTicket: nextSpecial,
      hasExtendedEvening,
      pace: initialPace,
      useLightningLane: nextLL,
      selectedSinglePassIds: nextSinglePass,
      minChildHeight: nextHeight,
      riderSwitchMode: nextRiderSwitch,
      planningPriority: nextPriority,
      middayBreakMin: nextBreak,
      hotelTransitMin: transit.oneWayMin,
      hotelTransitMode: transit.mode,
      hotelName: activeHotel?.name,
      liveStatuses: isViewingToday ? liveStatuses : undefined,
      selectedRideIds: nextRides,
      selectedRestaurantIds,
      weatherForecast,
      parkSchedules,
    });
    setItems(generated.items);
    setRemovedAttractions(generated.removedAttractions);
  };

  const toggleSinglePass = (rideId: string) => {
    const next = selectedSinglePassIds.includes(rideId)
      ? selectedSinglePassIds.filter((id) => id !== rideId)
      : [...selectedSinglePassIds, rideId];
    setSelectedSinglePassIds(next);
    rebuildPlan({ selectedSinglePassIds: next });
  };

  const clampArrivalForPark = (
    p: ParkId,
    currentArr: number,
    scheduleOverride?: DayParkSchedule,
    earlyEntryOverride?: boolean
  ): number => {
    const opts = getArrivalOptions(
      p,
      scheduleOverride ?? parkSchedules[p],
      hasSpecialEventTicket,
      earlyEntryOverride ?? Boolean(activeHotel?.earlyEntry)
    );
    if (opts.some((o) => o.min === currentArr)) return currentArr;
    return snapToNearestOption(opts, currentArr);
  };

  const handleResortChange = (r: ResortId) => {
    setResort(r);
    const firstPark: ParkId = r === 'wdw' ? 'mk' : 'dl';
    const nextArr = clampArrivalForPark(firstPark, arrivalTimeMin);
    const nextClose = getParkCloseMin(firstPark);
    setParkId(firstPark);
    setArrivalTimeMin(nextArr);
    setDepartureTimeMin(nextClose);
    setHasSpecialEventTicket(false);
    setParkHop(false);
    setHopParkIds([]);
    setSelectedSinglePassIds([]);
    const defs = DEFAULT_SELECTED[firstPark];
    setSelectedRides(defs);
    rebuildPlan({ parkId: firstPark, parkHop: false, hopParkIds: [], arrivalTimeMin: nextArr, departureTimeMin: nextClose, hasSpecialEventTicket: false, selectedSinglePassIds: [], selectedRides: defs });
  };

  const handleParkChange = (p: ParkId) => {
    const nextArr = clampArrivalForPark(p, arrivalTimeMin);
    setParkId(p);
    setArrivalTimeMin(nextArr);
    const nextHop = hopParkIds.filter((id) => id !== p);
    setHopParkIds(nextHop);
    const nextActive = parkHop ? [p, ...nextHop] : [p];
    const nextClose = Math.max(...nextActive.map(getParkCloseMin));
    const nextDep = departureTimeMin >= parkCloseMin ? nextClose : Math.min(nextClose, departureTimeMin);
    setDepartureTimeMin(nextDep);
    setHasSpecialEventTicket(false);
    const defs = [
      ...DEFAULT_SELECTED[p],
      ...nextHop.flatMap((hp) => DEFAULT_SELECTED[hp].slice(0, 3)),
    ];
    const nextSingle = selectedSinglePassIds.filter((id) => defs.includes(id));
    setSelectedSinglePassIds(nextSingle);
    setSelectedRides(defs);
    rebuildPlan({ parkId: p, hopParkIds: nextHop, arrivalTimeMin: nextArr, departureTimeMin: nextDep, hasSpecialEventTicket: false, selectedSinglePassIds: nextSingle, selectedRides: defs });
  };

  const toggleHopPark = (hp: ParkId) => {
    const exists = hopParkIds.includes(hp);
    const nextHop = exists ? hopParkIds.filter((id) => id !== hp) : [...hopParkIds, hp];
    setHopParkIds(nextHop);
    let nextRides = [...selectedRides];
    if (!exists) {
      const extras = DEFAULT_SELECTED[hp].slice(0, 3).filter((id) => !nextRides.includes(id));
      nextRides = [...nextRides, ...extras];
    } else {
      const removedParkRideIds = new Set(
        ATTRACTIONS.filter((a) => a.parkId === hp).map((a) => a.id)
      );
      nextRides = nextRides.filter((id) => !removedParkRideIds.has(id));
    }
    const nextSingle = selectedSinglePassIds.filter((id) => nextRides.includes(id));
    setSelectedSinglePassIds(nextSingle);
    setSelectedRides(nextRides);
    rebuildPlan({ hopParkIds: nextHop, selectedSinglePassIds: nextSingle, selectedRides: nextRides });
  };

  const toggleRideChip = (id: string) => {
    const next = selectedRides.includes(id)
      ? selectedRides.filter((r) => r !== id)
      : [...selectedRides, id];
    const nextSingle = selectedSinglePassIds.filter((spId) => next.includes(spId));
    setSelectedSinglePassIds(nextSingle);
    setSelectedRides(next);
    rebuildPlan({ selectedSinglePassIds: nextSingle, selectedRides: next });
  };

  const applyDelay = (nextDelay: number) => {
    setDelayMin(nextDelay);
    setItems((prev) =>
      recalculateTimeline(
        prev,
        arrivalTimeMin,
        nextDelay,
        parkCloseMin,
        useLL,
        selectedSinglePassIds,
        isViewingToday ? liveStatuses : undefined,
        planningPriority
      )
    );
  };

  const handleMove = (index: number, dir: -1 | 1) => {
    recordPlanChange();
    setItems((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return recalculateTimeline(
        copy,
        arrivalTimeMin,
        delayMin,
        parkCloseMin,
        useLL,
        selectedSinglePassIds,
        isViewingToday ? liveStatuses : undefined,
        planningPriority
      );
    });
  };

  const handleRemove = (uid: string) => {
    recordPlanChange();
    setItems((prev) =>
      recalculateTimeline(
        prev.filter((i) => i.uid !== uid),
        arrivalTimeMin,
        delayMin,
        parkCloseMin,
        useLL,
        selectedSinglePassIds,
        isViewingToday ? liveStatuses : undefined,
        planningPriority
      )
    );
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) return;
    recordPlanChange();
    const newStop: Omit<ItineraryItem, 'computedStartMin'> = {
      uid: `custom-${Date.now()}`,
      kind: 'break',
      title: customTitle.trim(),
      land: 'Custom Stop',
      durationMin: customDur,
      waitMin: 0,
      indoor: true,
      strategyTag: 'Break',
      note: 'Custom dining reservation or family break.',
      done: false,
    };
    setItems((prev) => {
      const insertAt = Math.min(prev.length, 3);
      const copy = [...prev];
      copy.splice(insertAt, 0, { ...newStop, computedStartMin: 0 });
      return recalculateTimeline(
        copy,
        arrivalTimeMin,
        delayMin,
        parkCloseMin,
        useLL,
        selectedSinglePassIds,
        isViewingToday ? liveStatuses : undefined,
        planningPriority
      );
    });
    setCustomTitle('');
    setShowAddForm(false);
  };

  const switchToDay = (dayIdx: number) => {
    setActiveDayIndex(dayIdx);
    const saved = savedCalendar[dayIdx];
    setDelayMin(0);

    if (saved) {
      const nextSingle = saved.selectedSinglePassIds ?? [];
      const savedParks = saved.parkHop ? [saved.primaryParkId, ...saved.hopParkIds] : [saved.primaryParkId];
      const nextDep = saved.departureTimeMin ?? Math.max(...savedParks.map(getParkCloseMin));
      const nextSpecial = saved.hasSpecialEventTicket ?? false;
      const nextRiderSwitch = saved.riderSwitchMode ?? false;
      const nextPriority = saved.planningPriority ?? 'balanced';
      const nextBreak = saved.middayBreakMin ?? 0;
      const dayHotelId = hotelByNight?.[dayIdx] ?? hotelId;
      const dayHotel = HOTELS.find((h) => h.id === dayHotelId && h.resort === saved.resort);
      const dayTransit = getHotelTransitEstimate(dayHotel, saved.primaryParkId);

      setResort(saved.resort);
      setParkId(saved.primaryParkId);
      setParkHop(saved.parkHop);
      setHopParkIds(saved.hopParkIds);
      setArrivalTimeMin(saved.arrivalTimeMin);
      setDepartureTimeMin(nextDep);
      setHasSpecialEventTicket(nextSpecial);
      setUseLL(saved.useLL);
      setSelectedSinglePassIds(nextSingle);
      setMinChildHeight(saved.minChildHeight);
      setRiderSwitchMode(nextRiderSwitch);
      setPlanningPriority(nextPriority);
      setMiddayBreakMin(nextBreak);
      setSelectedRides(saved.selectedRides);
      const generated = generateItinerary({
        primaryParkId: saved.primaryParkId,
        parkHop: saved.parkHop,
        hopParkIds: saved.hopParkIds,
        arrivalTimeMin: saved.arrivalTimeMin,
        departureTimeMin: nextDep,
        hasSpecialEventTicket: nextSpecial,
        hasExtendedEvening: Boolean(dayHotel?.extendedEvening),
        pace: initialPace,
        useLightningLane: saved.useLL,
        selectedSinglePassIds: nextSingle,
        minChildHeight: saved.minChildHeight,
        riderSwitchMode: nextRiderSwitch,
        planningPriority: nextPriority,
        middayBreakMin: nextBreak,
        hotelTransitMin: dayTransit.oneWayMin,
        hotelTransitMode: dayTransit.mode,
        hotelName: dayHotel?.name,
        selectedRideIds: saved.selectedRides,
        selectedRestaurantIds,
      });
      setItems(generated.items);
      setRemovedAttractions(generated.removedAttractions);
    } else {
      // Create a fresh default for this day (rotating suggested parks for convenience)
      const defaultOrder: ParkId[] =
        resort === 'wdw' ? ['mk', 'epcot', 'hs', 'ak'] : ['dl', 'dca'];
      const suggestedPark = defaultOrder[dayIdx % defaultOrder.length];
      const defs = DEFAULT_SELECTED[suggestedPark];
      const nextClose = getParkCloseMin(suggestedPark);
      const dayHotelId = hotelByNight?.[dayIdx] ?? hotelId;
      const dayHotel = HOTELS.find((h) => h.id === dayHotelId && h.resort === resort);
      const dayTransit = getHotelTransitEstimate(dayHotel, suggestedPark);
      setParkId(suggestedPark);
      setParkHop(false);
      setHopParkIds([]);
      setArrivalTimeMin(9 * 60);
      setDepartureTimeMin(nextClose);
      setHasSpecialEventTicket(false);
      setUseLL(false);
      setSelectedSinglePassIds([]);
      setSelectedRides(defs);
      const generated = generateItinerary({
        primaryParkId: suggestedPark,
        parkHop: false,
        hopParkIds: [],
        arrivalTimeMin: 9 * 60,
        departureTimeMin: nextClose,
        hasSpecialEventTicket: false,
        hasExtendedEvening: Boolean(dayHotel?.extendedEvening),
        pace: initialPace,
        useLightningLane: false,
        selectedSinglePassIds: [],
        minChildHeight,
        riderSwitchMode,
        planningPriority,
        middayBreakMin,
        hotelTransitMin: dayTransit.oneWayMin,
        hotelTransitMode: dayTransit.mode,
        hotelName: dayHotel?.name,
        selectedRideIds: defs,
        selectedRestaurantIds,
      });
      setItems(generated.items);
      setRemovedAttractions(generated.removedAttractions);
    }
  };

  const handleOptimizeBestParks = async (prefs: TripOptimizerPreferences) => {
    setOptimizingTrip(true);
    try {
      const targetDays = Math.max(1, Math.min(10, prefs.parkDays));
      if (targetDays !== cappedDays) {
        onParkDaysChange(targetDays);
      }

      const dayConfigs = Array.from({ length: targetDays }, (_, idx) => {
        const saved = savedCalendar[idx];
        const isSpecial =
          idx === activeDayIndex
            ? hasSpecialEventTicket
            : Boolean(saved?.hasSpecialEventTicket);
        return {
          dayIndex: idx,
          parkHop: prefs.parkHop,
          hasSpecialEventTicket: isSpecial,
        };
      });

      const recs: OptimizedDayRecommendation[] = await optimizeBestParksForTrip(
        resort,
        checkInDate,
        targetDays,
        hotelId,
        hotelByNight,
        dayConfigs,
        prefs
      );
      const nextCal: Record<number, SavedDayPlan> = {};
      Object.entries(savedCalendar).forEach(([k, v]) => {
        const idxNum = Number(k);
        if (!Number.isNaN(idxNum) && idxNum >= 0 && idxNum < targetDays) {
          nextCal[idxNum] = v;
        }
      });
      const mappedPriority: PlanningPriority =
        prefs.tripPriority === 'thrills'
          ? 'rides'
          : prefs.tripPriority === 'family'
            ? 'walking'
            : 'balanced';
      const targetUseLL = Boolean(prefs.useLightningLane);

      recs.forEach((rec) => {
        const pId = rec.recommendedParkId;
        const recHopIds = rec.hopParkIds;
        const isHop = recHopIds.length > 0;
        const allDayParks = [pId, ...recHopIds];
        const finalParkId = allDayParks[allDayParks.length - 1];

        const dayHotelId = hotelByNight?.[rec.dayIndex] ?? hotelId;
        const dayHotel =
          HOTELS.find((h) => h.id === dayHotelId && h.resort === resort) ??
          HOTELS.find((h) => h.resort === resort);
        const dayHasEarlyEntry = Boolean(dayHotel?.earlyEntry);
        const dayHasExtended = Boolean(dayHotel?.extendedEvening);
        const dayTransit = getHotelTransitEstimate(dayHotel, pId);
        const existing = nextCal[rec.dayIndex];
        const dayHasSpecial =
          rec.dayIndex === activeDayIndex
            ? hasSpecialEventTicket
            : Boolean(existing?.hasSpecialEventTicket);

        const finalSched = rec.schedulesByPark[finalParkId];
        const closeMin =
          dayHasSpecial && finalSched?.specialEvent
            ? finalSched.specialEvent.endMin
            : dayHasExtended && finalSched?.extendedEvening
              ? finalSched.extendedEvening.endMin
              : finalSched?.closeMin ?? getParkCloseMin(finalParkId);
        const startSched = rec.schedulesByPark[pId];
        const openMin =
          startSched?.openMin ?? parseTimeToMin(PARKS.find((p) => p.id === pId)!.typicalOpen);

        const durPref = prefs.dayDurationPrefs[rec.dayIndex] ?? 'rope_drop_to_close';
        let nextArr = openMin;
        let nextDep = closeMin;
        if (durPref === 'rope_drop_to_close') {
          nextArr = dayHasEarlyEntry ? Math.max(7 * 60, openMin - 30) : openMin;
          nextDep = closeMin;
        } else if (durPref === 'most_of_day') {
          nextArr = openMin + 30;
          nextDep = Math.max(nextArr + 360, closeMin - 90);
        } else {
          // 'few_hours' (~4 hours)
          nextArr = openMin + 60;
          nextDep = Math.min(closeMin, nextArr + 240);
        }
        nextArr = clampArrivalForPark(pId, nextArr, startSched, dayHasEarlyEntry);
        const depOpts = getDepartureOptions(closeMin, nextArr);
        nextDep = snapToNearestOption(depOpts, Math.max(nextArr + 120, Math.min(closeMin, nextDep)));

        const curatedRides = isHop
          ? allDayParks.flatMap((id, idx) => DEFAULT_SELECTED[id].slice(0, idx === 0 ? 4 : 3))
          : DEFAULT_SELECTED[pId];

        const gen = generateItinerary({
          primaryParkId: pId,
          parkHop: isHop,
          hopParkIds: recHopIds,
          arrivalTimeMin: nextArr,
          departureTimeMin: nextDep,
          hasSpecialEventTicket: dayHasSpecial,
          hasExtendedEvening: dayHasExtended,
          pace: initialPace,
          useLightningLane: targetUseLL,
          selectedSinglePassIds: [],
          minChildHeight,
          riderSwitchMode,
          planningPriority: mappedPriority,
          middayBreakMin,
          hotelTransitMin: dayTransit.oneWayMin,
          hotelTransitMode: dayTransit.mode,
          hotelName: dayHotel?.name,
          selectedRideIds: curatedRides,
          selectedRestaurantIds,
          parkSchedules: rec.schedulesByPark,
        });
        nextCal[rec.dayIndex] = {
          dayIndex: rec.dayIndex,
          dateLabel: getDayDateLabel(checkInDate, rec.dayIndex),
          resort,
          primaryParkId: pId,
          parkHop: isHop,
          hopParkIds: recHopIds,
          arrivalTimeMin: nextArr,
          departureTimeMin: nextDep,
          hasSpecialEventTicket: dayHasSpecial,
          useLL: targetUseLL,
          selectedSinglePassIds: [],
          minChildHeight,
          riderSwitchMode,
          planningPriority: mappedPriority,
          middayBreakMin,
          selectedRides: curatedRides,
          items: gen.items,
          removedAttractions: gen.removedAttractions,
        };
      });

      setSavedCalendar(nextCal);
      try {
        localStorage.setItem('parkcraft_saved_calendar', JSON.stringify(nextCal));
      } catch {
        // ignore storage errors
      }

      const nextActiveIdx = activeDayIndex >= targetDays ? 0 : activeDayIndex;
      if (nextActiveIdx !== activeDayIndex) {
        setActiveDayIndex(nextActiveIdx);
      }
      const activeRec = recs[nextActiveIdx] ?? recs[0];
      if (activeRec) {
        const pId = activeRec.recommendedParkId;
        const plan = nextCal[activeRec.dayIndex];
        setParkSchedules((prev) => ({ ...prev, ...activeRec.schedulesByPark }));
        setParkId(pId);
        setParkHop(plan.parkHop);
        setHopParkIds(plan.hopParkIds);
        setArrivalTimeMin(plan.arrivalTimeMin);
        setDepartureTimeMin(plan.departureTimeMin ?? getParkCloseMin(pId));
        setHasSpecialEventTicket(Boolean(plan.hasSpecialEventTicket));
        setUseLL(plan.useLL);
        setPlanningPriority(plan.planningPriority ?? 'balanced');
        setSelectedSinglePassIds([]);
        setSelectedRides(plan.selectedRides);
        setItems(plan.items);
        setRemovedAttractions(plan.removedAttractions);
      }

      setShowPlanTripModal(false);
      setShowFullBreakdown(false);
      setTripOptimizationNote(
        recs.map((r) => ({
          dayLabel: `Day ${r.dayIndex + 1} (${getDayDateLabel(checkInDate, r.dayIndex)})`,
          parksLabel: [r.recommendedParkId, ...r.hopParkIds]
            .map((id) => PARKS.find((p) => p.id === id)?.shortName)
            .filter(Boolean)
            .join(' → '),
          reason: r.reason,
          breakdown: r.breakdown,
        }))
      );
    } finally {
      setOptimizingTrip(false);
    }
  };

  const nextUpIndex = items.findIndex((i) => !i.done);

  return (
    <div>
      <div className="section-intro">
        <div>
          <h1>Dynamic Park-Day Planner</h1>
          <p>
            Every change auto-saves to your active trip day. Plan up to 10 days with Park Hop,
            arrival-time capacity checks, and live weather guidance.
          </p>
        </div>

        <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="cta-secondary"
            onClick={() => {
              const pName = PARKS.find((p) => p.id === parkId)?.shortName ?? 'Disney';
              const milestones = getBookingMilestones(
                checkInDate,
                resort,
                Boolean(activeHotel && activeHotel.tier !== 'Off-Site')
              );
              downloadItineraryIcs(pName, activeDayIso, items, milestones);
            }}
          >
            <CalendarPlus size={15} />
            Add to Calendar
          </button>

          <button
            type="button"
            className="cta-secondary"
            onClick={async () => {
              const url = buildShareTripUrl();
              try {
                await navigator.clipboard.writeText(url);
                setShareCopied(true);
                setTimeout(() => setShareCopied(false), 3000);
              } catch {
                window.prompt('Copy your shareable family trip link:', url);
              }
            }}
          >
            {shareCopied ? <Check size={15} color="var(--success)" /> : <Share2 size={15} />}
            {shareCopied ? 'Link Copied!' : 'Share Family Link'}
          </button>

          <button
            type="button"
            className="cta-secondary"
            onClick={() => (isPro ? window.print() : onRequestUnlock())}
          >
            <Printer size={15} />
            {isPro ? 'Print / Save PDF' : 'Print / PDF (Pro)'}
          </button>
        </div>
      </div>

      {/* Dynamic Trip Calendar (auto-saved per day, capped at 10 days) */}
      <div className="card no-print" style={{ marginBottom: 18, padding: '14px 18px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Calendar size={16} color="var(--brand-navy)" />
            <strong style={{ fontSize: '0.94rem' }}>Trip Calendar</strong>
            <span
              style={{
                fontSize: '0.74rem',
                fontWeight: 700,
                color: 'var(--success)',
                background: 'var(--success-soft)',
                padding: '2px 8px',
                borderRadius: 999,
              }}
            >
              Offline Cached ✓
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="cta-secondary"
              disabled={optimizingTrip}
              onClick={() => setShowPlanTripModal(true)}
              style={{ padding: '5px 11px', fontSize: '0.78rem' }}
            >
              <Sparkles size={13} color="var(--brand-blue)" />
              {optimizingTrip ? 'Planning Your Trip…' : 'Plan my Trip'}
            </button>
            {showPlanTripModal && (
              <PlanMyTripModal
                resort={resort}
                checkInDate={checkInDate}
                initialParkDays={cappedDays}
                initialParkHop={parkHop}
                initialUseLL={useLL}
                hotelName={activeHotel?.name}
                hasEarlyEntry={Boolean(activeHotel?.earlyEntry)}
                hasExtendedEvening={Boolean(activeHotel?.extendedEvening)}
                optimizing={optimizingTrip}
                onClose={() => setShowPlanTripModal(false)}
                onSubmit={handleOptimizeBestParks}
              />
            )}

            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--ink-muted)' }}>
              Trip Days (max 10):
            </span>
            <div className="stepper-controls">
              <button
                type="button"
                className="stepper-btn"
                disabled={cappedDays <= 1}
                onClick={() => {
                  const next = cappedDays - 1;
                  onParkDaysChange(next);
                  if (activeDayIndex >= next) switchToDay(next - 1);
                }}
              >
                -
              </button>
              <span className="mono" style={{ fontSize: '0.88rem', fontWeight: 700 }}>
                {cappedDays}
              </span>
              <button
                type="button"
                className="stepper-btn"
                disabled={cappedDays >= 10}
                onClick={() => onParkDaysChange(cappedDays + 1)}
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div className="calendar-grid-4">
          {Array.from({ length: cappedDays }, (_, idx) => {
            const saved = savedCalendar[idx];
            const isActive = activeDayIndex === idx;
            const parkLabel = saved
              ? [saved.primaryParkId, ...(saved.parkHop ? saved.hopParkIds : [])]
                  .map((id) => PARKS.find((p) => p.id === id)?.shortName)
                  .filter(Boolean)
                  .join(' → ')
              : 'Tap to plan';

            return (
              <button
                key={idx}
                type="button"
                onClick={() => switchToDay(idx)}
                style={{
                  textAlign: 'left',
                  padding: '9px 11px',
                  borderRadius: 10,
                  border: isActive
                    ? '1.5px solid var(--brand-blue)'
                    : '1px solid var(--border-light)',
                  background: isActive ? 'var(--brand-blue-soft)' : 'var(--bg-page)',
                  color: 'var(--ink-primary)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                  }}
                >
                  <span>
                    Day {idx + 1} • {getDayDateLabel(checkInDate, idx)}
                  </span>
                  {isActive && <span style={{ color: 'var(--brand-blue)' }}>Editing</span>}
                </div>
                <div
                  style={{
                    fontSize: '0.78rem',
                    color: saved ? 'var(--ink-primary)' : 'var(--ink-muted)',
                    fontWeight: saved ? 600 : 400,
                    marginTop: 2,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {parkLabel}
                </div>
              </button>
            );
          })}
        </div>

        {tripOptimizationNote && tripOptimizationNote.length > 0 && (
          <div
            style={{
              marginTop: 10,
              padding: '10px 12px',
              borderRadius: 9,
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              fontSize: '0.78rem',
              color: 'var(--brand-navy)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: 1 }}>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <strong style={{ fontSize: '0.8rem' }}>
                  Optimized Park Schedule (Live Hours &amp; Historical Crowd Data):
                </strong>
                <button
                  type="button"
                  onClick={() => setShowFullBreakdown((prev) => !prev)}
                  style={{
                    padding: '3px 10px',
                    borderRadius: 999,
                    border: '1px solid #93c5fd',
                    background: showFullBreakdown ? 'var(--brand-blue)' : '#ffffff',
                    color: showFullBreakdown ? '#ffffff' : 'var(--brand-blue)',
                    fontSize: '0.73rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {showFullBreakdown ? 'Hide Full Breakdown' : 'See Full Breakdown'}
                </button>
              </div>
              {tripOptimizationNote.map((row) => (
                <div key={row.dayLabel} style={{ lineHeight: 1.4 }}>
                  <strong>{row.dayLabel}:</strong>{' '}
                  <span style={{ color: 'var(--brand-blue)', fontWeight: 700 }}>
                    {row.parksLabel}
                  </span>{' '}
                  — <span style={{ color: '#334155' }}>{row.reason}</span>
                </div>
              ))}

              {showFullBreakdown && (
                <div
                  style={{
                    marginTop: 8,
                    paddingTop: 10,
                    borderTop: '1px solid #bfdbfe',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ fontSize: '0.75rem', color: '#475569' }}>
                    <strong style={{ color: 'var(--brand-navy)' }}>
                      Full Day-by-Day Breakdown:
                    </strong>{' '}
                    Why each day’s park was selected—and why the other parks weren’t chosen for that
                    day.
                  </div>
                  {tripOptimizationNote.map((row) => (
                    <div
                      key={`breakdown-${row.dayLabel}`}
                      style={{
                        background: '#ffffff',
                        border: '1px solid #dbeafe',
                        borderRadius: 9,
                        padding: '9px 11px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 6,
                          paddingBottom: 5,
                          borderBottom: '1px solid #e2e8f0',
                        }}
                      >
                        <strong style={{ fontSize: '0.8rem', color: 'var(--brand-navy)' }}>
                          {row.dayLabel}
                        </strong>
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            color: '#15803d',
                          }}
                        >
                          Recommended: {row.breakdown.chosen.label} ({row.breakdown.chosen.hoursLabel})
                        </span>
                      </div>

                      {/* Chosen Park */}
                      <div
                        style={{
                          padding: '7px 9px',
                          borderRadius: 7,
                          background: '#f0fdf4',
                          border: '1px solid #86efac',
                        }}
                      >
                        <div
                          style={{
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            color: '#15803d',
                            marginBottom: 4,
                          }}
                        >
                          Why {row.breakdown.chosen.label} was chosen:
                        </div>
                        <ul
                          style={{
                            margin: 0,
                            paddingLeft: 16,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2,
                            fontSize: '0.74rem',
                            color: '#1e293b',
                            lineHeight: 1.38,
                          }}
                        >
                          {row.breakdown.chosen.reasons.map((rText, rIdx) => (
                            <li key={`chosen-${row.dayLabel}-${rIdx}`}>{rText}</li>
                          ))}
                        </ul>
                      </div>

                      {/* Other Parks Not Chosen */}
                      {row.breakdown.notChosen.length > 0 && (
                        <div
                          style={{
                            padding: '7px 9px',
                            borderRadius: 7,
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                          }}
                        >
                          <div
                            style={{
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              color: '#475569',
                            }}
                          >
                            Why the other parks were not chosen:
                          </div>
                          {row.breakdown.notChosen.map((alt) => (
                            <div key={`alt-${row.dayLabel}-${alt.label}`} style={{ fontSize: '0.74rem' }}>
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: 6,
                                }}
                              >
                                <strong style={{ color: 'var(--brand-navy)' }}>{alt.label}</strong>
                                <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                                  {alt.hoursLabel}
                                </span>
                              </div>
                              <ul
                                style={{
                                  margin: '2px 0 0 0',
                                  paddingLeft: 16,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 1,
                                  color: '#475569',
                                  lineHeight: 1.36,
                                }}
                              >
                                {alt.reasons.map((altReason, aIdx) => (
                                  <li key={`alt-${row.dayLabel}-${alt.label}-${aIdx}`}>
                                    {altReason}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <div
                style={{
                  marginTop: 4,
                  paddingTop: 6,
                  borderTop: '1px solid #bfdbfe',
                  fontSize: '0.73rem',
                  color: '#475569',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '4px 12px',
                  alignItems: 'center',
                }}
              >
                <strong style={{ color: 'var(--brand-navy)' }}>Data Sources &amp; Further Reading:</strong>
                <a
                  href={
                    resort === 'wdw'
                      ? 'https://disneyworld.disney.go.com/calendars/five-day/'
                      : 'https://disneyland.disney.go.com/calendars/day/'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                >
                  Official Disney Park Hours Calendar
                </a>
                <a
                  href="https://themeparks.wiki/"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                >
                  ThemeParks.wiki Live Schedule Feed
                </a>
                {resort === 'wdw' ? (
                  <>
                    <a
                      href="https://touringplans.com/blog/disney-data-dump-whats-the-best-day-of-the-week-to-visit-the-magic-kingdom/"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                    >
                      TouringPlans: MK Seasonal Wait Study
                    </a>
                    <a
                      href="https://touringplans.com/blog/the-best-day-of-the-week-to-visit-epcot-for-low-waits/"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                    >
                      TouringPlans: EPCOT Wait Study
                    </a>
                    <a
                      href="https://touringplans.com/blog/the-best-day-to-visit-disneys-hollywood-studios/"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                    >
                      TouringPlans: HS Wait Study
                    </a>
                    <a
                      href="https://touringplans.com/blog/the-best-day-of-the-week-to-visit-disneys-animal-kingdom/"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                    >
                      TouringPlans: AK Wait Study
                    </a>
                    <a
                      href="https://talk.thrill-data.com/blogs/entry/68-best-worst-days-to-visit-disney-world-in-2025/"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                    >
                      Thrill Data: Best &amp; Worst Days at Disney World
                    </a>
                    <a
                      href="https://touringplans.com/blog/time-year-affects-disney-world-trip/"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                    >
                      TouringPlans: How Time of Year Affects Crowds
                    </a>
                    <a
                      href="https://www.espnwwos.com/events"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                    >
                      ESPN Wide World of Sports Events
                    </a>
                    <a
                      href="https://www.rundisney.com/events"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                    >
                      runDisney Race Calendar
                    </a>
                  </>
                ) : (
                  <>
                    <a
                      href="https://touringplans.com/blog/the-best-day-of-the-week-to-visit-disneyland-disney-california-adventure/"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                    >
                      TouringPlans: Best Days for Disneyland &amp; DCA Study
                    </a>
                    <a
                      href="https://touringplans.com/disneyland-resort/crowd-calendar"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                    >
                      TouringPlans: Disneyland Seasonal Crowd Calendar
                    </a>
                    <a
                      href="https://talk.thrill-data.com/blogs/entry/18-disneyland-resort-july-23-wait-time-recap/"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--brand-blue)', textDecoration: 'underline' }}
                    >
                      Thrill Data: Disneyland Wait-Time Analysis
                    </a>
                  </>
                )}
              </div>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setTripOptimizationNote(null)}
              aria-label="Dismiss optimization summary"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* 60-Day / 7-Day Booking Window Countdown Strip */}
        {(() => {
          const milestones = getBookingMilestones(
            checkInDate,
            resort,
            Boolean(activeHotel && activeHotel.tier !== 'Off-Site')
          );
          if (milestones.length === 0) return null;
          return (
            <div
              style={{
                marginTop: 10,
                paddingTop: 10,
                borderTop: '1px solid var(--border-light)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: '6px 16px',
                fontSize: '0.75rem',
                color: 'var(--ink-secondary)',
              }}
            >
              {milestones.map((ms) => (
                <span key={ms.label} title={ms.detail}>
                  <strong style={{ color: 'var(--brand-navy)' }}>{ms.label}:</strong>{' '}
                  <span className="mono">{ms.targetDateIso}</span>{' '}
                  <span
                    style={{
                      fontWeight: 700,
                      color: ms.daysUntil <= 0 ? 'var(--success)' : 'var(--brand-blue)',
                    }}
                  >
                    ({ms.daysUntil <= 0 ? 'Open Now!' : `in ${ms.daysUntil}d`})
                  </span>
                </span>
              ))}
            </div>
          );
        })()}
      </div>

      <div className="itinerary-grid">
        {/* Left Sidebar: Setup */}
        <aside className="card itinerary-sidebar">
          <div className="card-header">
            <h2 className="card-title">Day {activeDayIndex + 1} Setup</h2>
            <button
              type="button"
              className="icon-btn"
              onClick={() => rebuildPlan()}
              title="Reset schedule"
            >
              <RotateCcw size={13} />
              Reset
            </button>
          </div>

          <div className="form-section">
            <label className="field-label">Resort</label>
            <div className="segmented-group">
              <button
                type="button"
                className={`seg-btn ${resort === 'wdw' ? 'active' : ''}`}
                onClick={() => handleResortChange('wdw')}
              >
                Disney World
              </button>
              <button
                type="button"
                className={`seg-btn ${resort === 'dlr' ? 'active' : ''}`}
                onClick={() => handleResortChange('dlr')}
              >
                Disneyland
              </button>
            </div>
          </div>

          <div className="form-section">
            <label className="field-label" htmlFor="arrival-time-select">
              When do you plan to get to the park?
            </label>
            <select
              id="arrival-time-select"
              className="select-input"
              value={arrivalTimeMin}
              onChange={(e) => {
                const nextArr = Number(e.target.value);
                const nextDep = Math.max(departureTimeMin, nextArr + 120);
                const clampedDep = Math.min(parkCloseMin, nextDep);
                setArrivalTimeMin(nextArr);
                setDepartureTimeMin(clampedDep);
                rebuildPlan({ arrivalTimeMin: nextArr, departureTimeMin: clampedDep });
              }}
            >
              {getArrivalOptions(
                parkId,
                parkSchedules[parkId],
                hasSpecialEventTicket,
                Boolean(activeHotel?.earlyEntry)
              ).map((opt) => (
                <option key={opt.min} value={opt.min}>
                  {opt.label}
                </option>
              ))}
            </select>

            <label
              className="field-label"
              htmlFor="departure-time-select"
              style={{ marginTop: 10 }}
            >
              When do you plan to leave?
            </label>
            <select
              id="departure-time-select"
              className="select-input"
              value={departureTimeMin}
              onChange={(e) => {
                const nextDep = Number(e.target.value);
                setDepartureTimeMin(nextDep);
                rebuildPlan({ departureTimeMin: nextDep });
              }}
            >
              {getDepartureOptions(
                parkCloseMin,
                arrivalTimeMin,
                hasSpecialEventTicket &&
                  activeParks.some((id) => Boolean(parkSchedules[id]?.specialEvent))
                  ? 'Event End'
                  : hasExtendedEvening &&
                      parkSchedules[activeParks[activeParks.length - 1]]?.extendedEvening
                    ? 'Extended Evening End'
                    : 'Park Close'
              ).map((opt) => (
                <option key={opt.min} value={opt.min}>
                  {opt.label}
                </option>
              ))}
            </select>
            {(() => {
              const activeHotelId = hotelByNight?.[activeDayIndex] ?? hotelId;
              const activeHotel =
                HOTELS.find((h) => h.id === activeHotelId && h.resort === resort) ??
                HOTELS.find((h) => h.resort === resort);
              if (!activeHotel) return null;
              return (
                <div
                  style={{
                    fontSize: '0.76rem',
                    marginTop: 6,
                    fontWeight: 600,
                    color:
                      activeHotel.earlyEntry || activeHotel.dlrLightningLanePerk
                        ? 'var(--success)'
                        : 'var(--ink-muted)',
                  }}
                >
                  {activeHotel.earlyEntry
                    ? `✓ Early Entry included with ${activeHotel.name} (30 min before open)`
                    : activeHotel.dlrLightningLanePerk
                      ? `✓ 1 Lightning Lane Multi Pass entry/stay included with ${activeHotel.name} (Disneyland Early Entry ended Jan 2026)`
                      : `Early Entry not included with ${activeHotel.name}`}
                </div>
              );
            })()}
          </div>

          <div className="form-section">
            <label className="field-label" htmlFor="park-select">
              Starting Park
            </label>
            <select
              id="park-select"
              className="select-input"
              value={parkId}
              onChange={(e) => handleParkChange(e.target.value as ParkId)}
            >
              {resortParks.map((p) => {
                const sched = parkSchedules[p.id];
                const openMin = sched?.openMin ?? parseTimeToMin(p.typicalOpen);
                const closeMin =
                  hasSpecialEventTicket && sched?.specialEvent
                    ? sched.specialEvent.endMin
                    : hasExtendedEvening && sched?.extendedEvening
                      ? sched.extendedEvening.endMin
                      : sched?.closeMin ?? getParkCloseMin(p.id);
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatMinutes(openMin)} – {formatMinutes(closeMin)})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="form-section">
            <label className="field-label">Ticket Type</label>
            <div className="segmented-group" style={{ marginBottom: 8 }}>
              <button
                type="button"
                className={`seg-btn ${!parkHop ? 'active' : ''}`}
                onClick={() => {
                  setParkHop(false);
                  rebuildPlan({ parkHop: false });
                }}
              >
                Standard (1 Park)
              </button>
              <button
                type="button"
                className={`seg-btn ${parkHop ? 'active' : ''}`}
                onClick={() => {
                  setParkHop(true);
                  rebuildPlan({ parkHop: true });
                }}
              >
                Park Hop (Multi Park)
              </button>
            </div>

            {(() => {
              const availableEvents = activeParks
                .map((pId) => ({
                  pId,
                  event: parkSchedules[pId]?.specialEvent ?? null,
                }))
                .filter((e): e is { pId: ParkId; event: NonNullable<DayParkSchedule['specialEvent']> } =>
                  Boolean(e.event)
                );
              if (availableEvents.length === 0) return null;
              const eventLabel = availableEvents.map((e) => e.event.label).join(' / ');
              return (
                <button
                  type="button"
                  className={`toggle-pill ${hasSpecialEventTicket ? 'active-rain' : ''}`}
                  style={{
                    width: '100%',
                    justifyContent: 'center',
                    marginBottom: parkHop ? 8 : 0,
                    fontWeight: 700,
                  }}
                  onClick={() => {
                    const nextSpecial = !hasSpecialEventTicket;
                    setHasSpecialEventTicket(nextSpecial);
                    const finalId = activeParks[activeParks.length - 1];
                    const finalS = parkSchedules[finalId];
                    const nextClose =
                      nextSpecial && finalS?.specialEvent
                        ? finalS.specialEvent.endMin
                        : finalS?.closeMin ?? getParkCloseMin(finalId);
                    const nextDep = nextSpecial ? nextClose : Math.min(departureTimeMin, nextClose);
                    setDepartureTimeMin(nextDep);
                    rebuildPlan({
                      hasSpecialEventTicket: nextSpecial,
                      departureTimeMin: nextDep,
                    });
                  }}
                >
                  {hasSpecialEventTicket ? '✓ ' : '+ '}
                  Special Event Ticket ({eventLabel})
                </button>
              );
            })()}

            {parkHop && (
              <div
                style={{
                  border: '1px solid var(--border-light)',
                  borderRadius: 8,
                  padding: '8px 10px',
                  background: 'var(--bg-page)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--ink-muted)' }}>
                  Hop to additional park(s):
                </span>
                {resortParks
                  .filter((p) => p.id !== parkId)
                  .map((p) => {
                    const checked = hopParkIds.includes(p.id);
                    const sched = parkSchedules[p.id];
                    const openMin = sched?.openMin ?? parseTimeToMin(p.typicalOpen);
                    const closeMin =
                      hasSpecialEventTicket && sched?.specialEvent
                        ? sched.specialEvent.endMin
                        : hasExtendedEvening && sched?.extendedEvening
                          ? sched.extendedEvening.endMin
                          : sched?.closeMin ?? getParkCloseMin(p.id);
                    return (
                      <label
                        key={p.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: '0.84rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleHopPark(p.id)}
                        />
                        <span>
                          {p.name}{' '}
                          <span style={{ fontWeight: 500, fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                            ({formatMinutes(openMin)} – {formatMinutes(closeMin)})
                          </span>
                        </span>
                      </label>
                    );
                  })}
              </div>
            )}
          </div>

          <div className="form-section">
            <label className="field-label" htmlFor="height-select">
              Youngest Kid Height Filter
            </label>
            <select
              id="height-select"
              className="select-input"
              value={minChildHeight}
              onChange={(e) => {
                const h = Number(e.target.value);
                setMinChildHeight(h);
                rebuildPlan({ minChildHeight: h });
              }}
            >
              <option value={0}>No height limit (All rides)</option>
              <option value={38}>At least 38&quot; (excludes 40&quot;+)</option>
              <option value={40}>At least 40&quot; (excludes 42&quot;+)</option>
              <option value={44}>At least 44&quot; (excludes 48&quot;)</option>
            </select>

            {minChildHeight > 0 && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: riderSwitchMode ? '#f0fdf4' : '#f8fafc',
                  border: `1px solid ${riderSwitchMode ? '#86efac' : '#e2e8f0'}`,
                  fontSize: '0.76rem',
                  color: '#334155',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={riderSwitchMode}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setRiderSwitchMode(next);
                    rebuildPlan({ riderSwitchMode: next });
                  }}
                  style={{ marginTop: 2 }}
                />
                <span>
                  <strong>Split-Party / Rider Switch Mode</strong>
                  <span style={{ display: 'block', color: '#64748b', fontSize: '0.71rem' }}>
                    Keep tall rides unlocked &amp; pair each with a nearby kid-friendly attraction
                  </span>
                </span>
              </label>
            )}
          </div>

          <div className="form-section">
            <label className="field-label" htmlFor="priority-select">
              Planning Priority
            </label>
            <select
              id="priority-select"
              className="select-input"
              value={planningPriority}
              onChange={(e) => {
                const p = e.target.value as PlanningPriority;
                setPlanningPriority(p);
                rebuildPlan({ planningPriority: p });
              }}
            >
              <option value="balanced">Balanced (Smart Mix)</option>
              <option value="savings">Max Savings (Avoid Paid Passes)</option>
              <option value="rides">Max Rides (Shortest Waits First)</option>
              <option value="walking">Less Walking (Cluster by Land)</option>
            </select>
          </div>

          <div className="form-section">
            <label className="field-label" htmlFor="midday-break-select">
              Midday Resort Break
            </label>
            <select
              id="midday-break-select"
              className="select-input"
              value={middayBreakMin}
              onChange={(e) => {
                const mins = Number(e.target.value) as 0 | 90 | 120;
                setMiddayBreakMin(mins);
                rebuildPlan({ middayBreakMin: mins });
              }}
            >
              <option value={0}>Stay in Park (No hotel break)</option>
              <option value={90}>90m Resort Rest (+{hotelTransit.oneWayMin * 2}m {hotelTransit.mode})</option>
              <option value={120}>2h Pool / Nap (+{hotelTransit.oneWayMin * 2}m {hotelTransit.mode})</option>
            </select>
            {activeHotel && (
              <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 4 }}>
                From {activeHotel.name}: ~{hotelTransit.oneWayMin}m each way via {hotelTransit.mode}
              </div>
            )}
          </div>

          <div className="form-section">
            <label className="field-label">Line Strategy</label>
            <div className="segmented-group">
              <button
                type="button"
                className={`seg-btn ${!useLL ? 'active' : ''}`}
                onClick={() => {
                  setUseLL(false);
                  rebuildPlan({ useLL: false });
                }}
              >
                Standby Only
              </button>
              <button
                type="button"
                className={`seg-btn ${useLL ? 'active' : ''}`}
                onClick={() => {
                  setUseLL(true);
                  rebuildPlan({ useLL: true });
                }}
              >
                Lightning Lane
              </button>
            </div>
          </div>

          <div className="form-section">
            <label className="field-label">Must-Do Attractions ({selectedRides.length})</label>
            {activeParks.map((pId) => {
              const pInfo = PARKS.find((p) => p.id === pId)!;
              const rides = ATTRACTIONS.filter((a) => a.parkId === pId);
              return (
                <div key={pId} style={{ marginBottom: 10 }}>
                  {activeParks.length > 1 && (
                    <div
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        color: 'var(--brand-navy)',
                        marginBottom: 5,
                      }}
                    >
                      {pInfo.shortName}
                    </div>
                  )}
                  <div className="chip-pool">
                    {rides.map((ride) => {
                      const isSelected = selectedRides.includes(ride.id);
                      const tooTall =
                        minChildHeight > 0 && !riderSwitchMode && ride.minHeightInches > minChildHeight;
                      const live = liveStatuses[ride.id];
                      const isDown = live?.status === 'DOWN' || live?.status === 'REFURBISHMENT';
                      const srClosed = Boolean(
                        isViewingToday && ride.singleRider && live?.singleRiderOpen === false
                      );
                      return (
                        <button
                          key={ride.id}
                          type="button"
                          disabled={tooTall}
                          className={`ride-chip ${isSelected ? 'selected' : ''} ${
                            tooTall ? 'too-tall' : ''
                          }`}
                          onClick={() => toggleRideChip(ride.id)}
                          title={
                            ride.singleRider
                              ? srClosed
                                ? 'Single Rider Currently Unavailable'
                                : 'Single Rider line available (cuts standby wait)'
                              : undefined
                          }
                        >
                          {ride.name}
                          {ride.minHeightInches > 0 ? ` (${ride.minHeightInches}")` : ''}
                          {ride.singleRider && (
                            <span
                              style={{
                                marginLeft: 5,
                                padding: '1px 4px',
                                borderRadius: 4,
                                fontSize: '0.62rem',
                                fontWeight: 700,
                                background: srClosed
                                  ? '#fee2e2'
                                  : isSelected
                                    ? 'rgba(255,255,255,0.22)'
                                    : '#e0f2fe',
                                color: srClosed ? '#b91c1c' : isSelected ? '#fff' : '#0369a1',
                              }}
                            >
                              {srClosed ? 'SR Off' : 'SR'}
                            </span>
                          )}
                          {isDown ? (
                            <span
                              style={{
                                marginLeft: 5,
                                padding: '1px 4px',
                                borderRadius: 4,
                                fontSize: '0.62rem',
                                fontWeight: 700,
                                background: '#fee2e2',
                                color: '#b91c1c',
                              }}
                            >
                              DOWN
                            </span>
                          ) : live?.standbyWaitMin != null ? (
                            <span
                              style={{
                                marginLeft: 5,
                                fontSize: '0.65rem',
                                fontWeight: 700,
                                opacity: 0.9,
                              }}
                            >
                              · {live.standbyWaitMin}m
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Right Main Area */}
        <div>
          {/* Live 16-Day Weather App Card */}
          {weatherForecast ? (() => {
            const heroDesc = describeWeatherCode(weatherForecast.currentWeatherCode);
            const selectedParkName =
              PARKS.find((p) => p.id === parkId)?.name ?? weatherForecast.locationName;
            const gradientByKind: Record<WeatherKind, string> = {
              clear: 'linear-gradient(135deg, #1d6fe8 0%, #3b8ef3 55%, #63b0ff 100%)',
              'partly-cloudy': 'linear-gradient(135deg, #2768c8 0%, #4889dc 55%, #73aee8 100%)',
              cloudy: 'linear-gradient(135deg, #4b5d78 0%, #647896 55%, #8296b2 100%)',
              fog: 'linear-gradient(135deg, #56657a 0%, #718196 55%, #8fa0b5 100%)',
              rain: 'linear-gradient(135deg, #243752 0%, #364e6e 55%, #4d698c 100%)',
              storm: 'linear-gradient(135deg, #1c273b 0%, #2d3d59 55%, #435778 100%)',
            };
            const renderWeatherIcon = (kind: WeatherKind, hour: number, size: number) => {
              const isNight = hour >= 19 || hour < 6;
              if (kind === 'clear') {
                return isNight ? <Moon size={size} color="#fef08a" /> : <Sun size={size} color="#fde047" />;
              }
              if (kind === 'partly-cloudy') {
                return isNight ? <Cloud size={size} color="#e2e8f0" /> : <CloudSun size={size} color="#fde68a" />;
              }
              if (kind === 'cloudy') return <Cloud size={size} color="#e2e8f0" />;
              if (kind === 'fog') return <CloudFog size={size} color="#cbd5e1" />;
              if (kind === 'rain') return <CloudRain size={size} color="#bae6fd" />;
              return <CloudLightning size={size} color="#fde047" />;
            };
            const slotHours = [9, 12, 15, 18, 21];
            const formatSlotHour = (h: number) => {
              const period = h >= 12 ? 'PM' : 'AM';
              const h12 = h % 12 === 0 ? 12 : h % 12;
              return `${h12}${period}`;
            };

            return (
              <div
                className="no-print"
                style={{
                  marginBottom: 10,
                  padding: '9px 14px',
                  borderRadius: 14,
                  background: gradientByKind[heroDesc.kind],
                  color: '#fff',
                  boxShadow: '0 6px 18px rgba(24, 62, 124, 0.16)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: '0 0 auto' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    {renderWeatherIcon(heroDesc.kind, 13, 22)}
                    <div style={{ fontSize: '1.65rem', fontWeight: 300, lineHeight: 1, letterSpacing: '-0.03em' }}>
                      {weatherForecast.currentTempF}°
                    </div>
                    <div style={{ lineHeight: 1.2 }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                        {selectedParkName}
                      </div>
                      <div style={{ fontSize: '0.72rem', opacity: 0.92, display: 'flex', alignItems: 'center', gap: 5 }}>
                        <span>{weatherForecast.currentCondition}</span>
                        <span>•</span>
                        <span>
                          H:{weatherForecast.highTempF}° L:{weatherForecast.lowTempF}°
                        </span>
                      </div>
                    </div>
                  </div>
                  {weatherForecast.sunsetTime && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        opacity: 0.92,
                        paddingLeft: 2,
                      }}
                    >
                      <Sunset size={12} color="#fde047" />
                      <span>Sunset {weatherForecast.sunsetTime}</span>
                    </div>
                  )}
                </div>

                <div
                  style={{
                    flex: '1 1 320px',
                    display: 'flex',
                    alignItems: 'stretch',
                    gap: 6,
                    minWidth: 0,
                  }}
                >
                  {slotHours.map((h) => {
                    const slot = weatherForecast.hourly[h];
                    if (!slot) return null;
                    const desc = describeWeatherCode(slot.weatherCode);
                    const isNightClear = (h >= 19 || h < 6) && slot.weatherCode <= 1;
                    const condLabel = isNightClear ? 'Clear' : desc.label;
                    return (
                      <div
                        key={h}
                        style={{
                          flex: '1 1 0',
                          minWidth: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 2,
                          padding: '5px 6px',
                          borderRadius: 10,
                          background: 'rgba(255, 255, 255, 0.13)',
                          textAlign: 'center',
                        }}
                      >
                        <span style={{ fontSize: '0.67rem', fontWeight: 600, opacity: 0.9 }}>
                          {formatSlotHour(h)}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                          {renderWeatherIcon(desc.kind, h, 13)}
                          <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{slot.tempF}°</span>
                        </div>
                        <span
                          style={{
                            fontSize: '0.62rem',
                            opacity: 0.88,
                            lineHeight: 1.1,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            maxWidth: '100%',
                          }}
                        >
                          {condLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })() : null}

          {(() => {
            if (!parkHop || activeParks.length < 2 || !hasSpecialEventTicket) return null;
            const finalParkId = activeParks[activeParks.length - 1];
            const specialParkId = activeParks.find((id) => Boolean(parkSchedules[id]?.specialEvent));
            if (!specialParkId || specialParkId === finalParkId) return null;
            const specialEvent = parkSchedules[specialParkId]!.specialEvent!;
            const specialParkName = PARKS.find((p) => p.id === specialParkId)!.shortName;
            const newStart = activeParks.find((id) => id !== specialParkId)!;
            const newStartName = PARKS.find((p) => p.id === newStart)!.shortName;
            const newHopIds = [
              ...activeParks.filter((id) => id !== newStart && id !== specialParkId),
              specialParkId,
            ];
            const newDep = specialEvent.endMin;
            const newArr = clampArrivalForPark(newStart, arrivalTimeMin);

            return (
              <div
                className="verdict-box selective"
                style={{
                  marginBottom: 12,
                  borderColor: '#7c3aed',
                  background: '#f5f3ff',
                }}
              >
                <div className="verdict-header">
                  <strong
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: '0.92rem',
                      color: '#6d28d9',
                    }}
                  >
                    <Zap size={16} />
                    Recommendation — End Your Day at {specialParkName}
                  </strong>
                  <span
                    className="verdict-badge"
                    style={{ background: '#ede9fe', color: '#6d28d9' }}
                  >
                    {specialEvent.label}
                  </span>
                </div>
                <p style={{ margin: '6px 0 8px', fontSize: '0.84rem', color: '#4c1d95', lineHeight: 1.45 }}>
                  You selected a <strong>{specialEvent.label}</strong> ticket, which runs until{' '}
                  <strong>{formatMinutes(specialEvent.endMin)}</strong> at{' '}
                  <strong>{specialParkName}</strong>, but your current hop ends at{' '}
                  <strong>{PARKS.find((p) => p.id === finalParkId)!.shortName}</strong>. Start at{' '}
                  <strong>{newStartName}</strong> and end at <strong>{specialParkName}</strong> so
                  you don&apos;t miss your special event!
                </p>
                <button
                  type="button"
                  className="cta-secondary"
                  style={{
                    background: '#fff',
                    borderColor: '#7c3aed',
                    color: '#6d28d9',
                    fontSize: '0.8rem',
                    padding: '6px 12px',
                    fontWeight: 600,
                  }}
                  onClick={() => {
                    recordPlanChange();
                    setParkId(newStart);
                    setHopParkIds(newHopIds);
                    setArrivalTimeMin(newArr);
                    setDepartureTimeMin(newDep);
                    setShowSwitchRemoved(false);
                    rebuildPlan({
                      parkId: newStart,
                      hopParkIds: newHopIds,
                      arrivalTimeMin: newArr,
                      departureTimeMin: newDep,
                    });
                  }}
                >
                  Start at {newStartName} (End at {specialParkName})
                </button>
              </div>
            );
          })()}
          {/* Our Recommendations (replaces Day Capacity & LL Check when selections exceed available time) */}
          {removedAttractions.length > 0 ? (() => {
            const parkOpenMin =
              parkSchedules[parkId]?.openMin ??
              parseTimeToMin(PARKS.find((p) => p.id === parkId)!.typicalOpen);
            const canArriveEarlier = arrivalTimeMin > parkOpenMin;
            const singlePassCandidates = ATTRACTIONS.filter(
              (a) =>
                activeParks.includes(a.parkId) &&
                selectedRides.includes(a.id) &&
                a.llTier === 'single'
            );
            const soloFittingSinglePasses = singlePassCandidates.filter((spRide) => {
              if (selectedSinglePassIds.includes(spRide.id)) return true;
              const spSim = generateItinerary({
                primaryParkId: parkId,
                parkHop,
                hopParkIds,
                arrivalTimeMin,
                departureTimeMin,
                hasSpecialEventTicket,
                pace: initialPace,
                useLightningLane: useLL,
                selectedSinglePassIds: [...selectedSinglePassIds, spRide.id],
                minChildHeight,
                selectedRideIds: selectedRides,
                selectedRestaurantIds,
                weatherForecast,
                parkSchedules,
              });
              return spSim.removedAttractions.length === 0;
            });
            const reducingSinglePasses =
              soloFittingSinglePasses.length > 0
                ? soloFittingSinglePasses
                : singlePassCandidates.filter((spRide) => {
                    if (selectedSinglePassIds.includes(spRide.id)) return true;
                    const spSim = generateItinerary({
                      primaryParkId: parkId,
                      parkHop,
                      hopParkIds,
                      arrivalTimeMin,
                      departureTimeMin,
                      hasSpecialEventTicket,
                      pace: initialPace,
                      useLightningLane: useLL,
                      selectedSinglePassIds: [...selectedSinglePassIds, spRide.id],
                      minChildHeight,
                      selectedRideIds: selectedRides,
                      selectedRestaurantIds,
                      weatherForecast,
                      parkSchedules,
                    });
                    return spSim.removedAttractions.length < removedAttractions.length;
                  });
            const singlePassOptions =
              soloFittingSinglePasses.length > 0
                ? soloFittingSinglePasses
                : reducingSinglePasses;
            const singlePassFitsSolo = soloFittingSinglePasses.length > 0;
            const llSim = !useLL
              ? generateItinerary({
                  primaryParkId: parkId,
                  parkHop,
                  hopParkIds,
                  arrivalTimeMin,
                  departureTimeMin,
                  hasSpecialEventTicket,
                  pace: initialPace,
                  useLightningLane: true,
                  selectedSinglePassIds,
                  minChildHeight,
                  selectedRideIds: selectedRides,
                  selectedRestaurantIds,
                  weatherForecast,
                  parkSchedules,
                })
              : null;
            const llFitsAll = llSim ? llSim.removedAttractions.length === 0 : false;
            const llFitsMore = llSim
              ? llSim.removedAttractions.length < removedAttractions.length
              : false;

            // Check if starting at a different park in this Park Hop makes the plan fit (or fit more)
            let bestAltStart: {
              altParkId: ParkId;
              altParkName: string;
              altHopIds: ParkId[];
              altFinalParkName: string;
              altDep: number;
              altArr: number;
              removedCount: number;
              fitsAll: boolean;
            } | null = null;

            if (parkHop && activeParks.length >= 2) {
              for (const altStart of activeParks.filter((p) => p !== parkId)) {
                const altHopIds = activeParks.filter((p) => p !== altStart);
                const altFinalId = altHopIds[altHopIds.length - 1];
                const altFinalSched = parkSchedules[altFinalId];
                // If user has a Special Event Ticket, do not recommend an order that leaves the Special Event park before the evening event
                if (hasSpecialEventTicket && !altFinalSched?.specialEvent) {
                  continue;
                }
                const altCloseMin =
                  hasSpecialEventTicket && altFinalSched?.specialEvent
                    ? altFinalSched.specialEvent.endMin
                    : hasExtendedEvening && altFinalSched?.extendedEvening
                      ? altFinalSched.extendedEvening.endMin
                      : altFinalSched?.closeMin ?? getParkCloseMin(altFinalId);
                const altDep =
                  departureTimeMin >= parkCloseMin || departureTimeMin > altCloseMin
                    ? altCloseMin
                    : departureTimeMin;
                const altArr = clampArrivalForPark(altStart, arrivalTimeMin);
                const altSim = generateItinerary({
                  primaryParkId: altStart,
                  parkHop: true,
                  hopParkIds: altHopIds,
                  arrivalTimeMin: altArr,
                  departureTimeMin: altDep,
                  hasSpecialEventTicket,
                  hasExtendedEvening,
                  pace: initialPace,
                  useLightningLane: useLL,
                  selectedSinglePassIds,
                  minChildHeight,
                  selectedRideIds: selectedRides,
                  selectedRestaurantIds,
                  weatherForecast,
                  parkSchedules,
                });
                const altRemoved = altSim.removedAttractions.length;
                if (altRemoved < removedAttractions.length) {
                  if (!bestAltStart || altRemoved < bestAltStart.removedCount) {
                    bestAltStart = {
                      altParkId: altStart,
                      altParkName: PARKS.find((p) => p.id === altStart)!.shortName,
                      altHopIds,
                      altFinalParkName: PARKS.find((p) => p.id === altFinalId)!.shortName,
                      altDep,
                      altArr,
                      removedCount: altRemoved,
                      fitsAll: altRemoved === 0,
                    };
                  }
                }
              }
            }

            const altActions: string[] = [];
            if (canArriveEarlier) altActions.push('arriving earlier');
            if (!useLL) altActions.push('switching to Lightning Lane');
            altActions.push('removing an attraction');
            const altSentence =
              altActions.length === 1
                ? `You can also try ${altActions[0]}.`
                : `You can also try ${altActions.slice(0, -1).join(', ')}, or ${altActions[altActions.length - 1]}.`;

            return (
              <div
                className="verdict-box selective"
                style={{ marginBottom: 12, borderColor: '#f59e0b' }}
              >
                <div className="verdict-header">
                  <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.92rem', color: 'var(--warning)' }}>
                    <Zap size={16} />
                    Our Recommendations — Not Enough Time for All Selections
                  </strong>
                  <span className="verdict-badge">{removedAttractions.length} Removed</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: '1 1 320px', fontSize: '0.85rem', color: 'var(--ink-primary)' }}>
                    <p style={{ margin: '0 0 6px' }}>
                      {!useLL
                        ? 'We recommend switching to Lightning Lane for this day to get the most out of your magical experience.'
                        : 'Even with Lightning Lane, your current selections exceed the available park hours before the nighttime show / park close.'}
                    </p>
                    <p style={{ margin: '0 0 6px' }}>
                      Removed due to time limits: <strong>{removedAttractions.join(', ')}</strong>.
                      {llFitsAll && ' Switching to Lightning Lane fits all of your selections into the day.'}
                      {!llFitsAll && llFitsMore && ' Switching to Lightning Lane fits more of your must-do attractions.'}
                    </p>
                    {bestAltStart && (
                      <div
                        style={{
                          margin: '0 0 8px',
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: '#eff6ff',
                          border: '1px solid #bfdbfe',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span style={{ fontSize: '0.82rem', color: 'var(--brand-navy)', fontWeight: 600, flex: '1 1 220px' }}>
                          Starting Park Tip:{' '}
                          {bestAltStart.fitsAll
                            ? `Starting at ${bestAltStart.altParkName} instead of ${PARKS.find((p) => p.id === parkId)!.shortName} gives you until ${formatMinutes(bestAltStart.altDep)} at ${bestAltStart.altFinalParkName} and makes your full plan fit in 1 day!`
                            : `Starting at ${bestAltStart.altParkName} instead of ${PARKS.find((p) => p.id === parkId)!.shortName} fits ${removedAttractions.length - bestAltStart.removedCount} more attraction(s) into your day.`}
                        </span>
                        <button
                          type="button"
                          className="cta-secondary"
                          style={{
                            background: '#fff',
                            borderColor: 'var(--brand-blue)',
                            color: 'var(--brand-blue)',
                            fontSize: '0.78rem',
                            padding: '5px 10px',
                          }}
                          onClick={() => {
                            const chosen = bestAltStart!;
                            setParkId(chosen.altParkId);
                            setHopParkIds(chosen.altHopIds);
                            setArrivalTimeMin(chosen.altArr);
                            setDepartureTimeMin(chosen.altDep);
                            setShowSwitchRemoved(false);
                            rebuildPlan({
                              parkId: chosen.altParkId,
                              hopParkIds: chosen.altHopIds,
                              arrivalTimeMin: chosen.altArr,
                              departureTimeMin: chosen.altDep,
                            });
                          }}
                        >
                          Start at {bestAltStart.altParkName}
                        </button>
                      </div>
                    )}
                    {singlePassOptions.length > 0 && (
                      <div style={{ margin: '0 0 8px' }}>
                        <p style={{ margin: '0 0 6px', color: 'var(--brand-navy)', fontWeight: 600 }}>
                          Single Pass Tip:{' '}
                          {singlePassFitsSolo
                            ? 'Your plans can work with a Single Pass for '
                            : 'Adding Single Pass(es) for '}
                          <strong>{singlePassOptions.map((r) => r.name).join(singlePassFitsSolo ? ' or ' : ' and ')}</strong>
                          {singlePassFitsSolo
                            ? ' to cut out long standby waits.'
                            : ' will help fit more attractions into your schedule.'}
                        </p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                          {singlePassOptions.map((spRide) => {
                            const spActive = selectedSinglePassIds.includes(spRide.id);
                            const spPricePerPerson = getDaySinglePassCost([spRide.id], activeDayIso, 1);
                            const spSavedMin = Math.max(1, spRide.standbyWaitMin - spRide.llWaitMin);
                            return (
                              <div
                                key={spRide.id}
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  gap: 3,
                                }}
                              >
                                <button
                                  type="button"
                                  className="cta-secondary"
                                  style={{
                                    padding: '5px 10px',
                                    fontSize: '0.78rem',
                                    background: spActive ? 'var(--brand-gold-soft)' : '#fff',
                                    borderColor: spActive ? 'var(--brand-gold)' : 'var(--border-light)',
                                    color: spActive ? 'var(--brand-gold)' : 'var(--ink-primary)',
                                  }}
                                  onClick={() => toggleSinglePass(spRide.id)}
                                >
                                  <Zap size={12} />
                                  {spActive ? `Single Pass ON: ${spRide.name}` : `Single Pass: ${spRide.name}`}
                                </button>
                                <span
                                  style={{
                                    fontSize: '0.7rem',
                                    color: 'var(--ink-secondary)',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  ${spPricePerPerson.toFixed(2)}/person, saves {formatWaitDuration(spSavedMin)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    <p style={{ margin: 0, fontSize: '0.81rem', color: 'var(--ink-secondary)' }}>
                      {altSentence}
                    </p>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {!useLL && (() => {
                      const llRatePerPerson = getDayLlMultiPassRate(
                        resort,
                        activeDayIso,
                        parkId
                      );
                      const llSavedMin = Math.max(
                        0,
                        capacity.standbyMinutesNeeded - capacity.llMinutesNeeded
                      );
                      return (
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 3,
                          }}
                        >
                          <button
                            type="button"
                            className="cta-secondary"
                            style={{ background: '#fff', borderColor: 'var(--warning)', width: '100%' }}
                            onClick={() => {
                              setUseLL(true);
                              setShowSwitchRemoved(false);
                              rebuildPlan({ useLL: true });
                            }}
                          >
                            <Zap size={14} />
                            Switch to Lightning Lane
                          </button>
                          <span
                            style={{
                              fontSize: '0.71rem',
                              color: 'var(--ink-secondary)',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            ${llRatePerPerson.toFixed(2)}/person, saves {formatWaitDuration(llSavedMin)}
                          </span>
                        </div>
                      );
                    })()}
                    <button
                      type="button"
                      className="cta-secondary"
                      style={{
                        background: '#fff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                      onClick={() => setShowSwitchRemoved((v) => !v)}
                    >
                      <RefreshCw size={14} />
                      {showSwitchRemoved ? 'Hide Swap Options' : 'Swap Removed Attraction'}
                    </button>
                  </div>
                </div>

                {showSwitchRemoved && (() => {
                  const includedRides = ATTRACTIONS.filter(
                    (a) =>
                      activeParks.includes(a.parkId) &&
                      selectedRides.includes(a.id) &&
                      !removedAttractions.includes(a.name) &&
                      (minChildHeight === 0 || riderSwitchMode || a.minHeightInches <= minChildHeight)
                  );

                  const buildSwapOptionsFor = (targetRemName: string) => {
                    const testWithout = (dropIds: string[]) => {
                      const nextRides = selectedRides.filter((id) => !dropIds.includes(id));
                      const nextSingle = selectedSinglePassIds.filter((id) => nextRides.includes(id));
                      const sim = generateItinerary({
                        primaryParkId: parkId,
                        parkHop,
                        hopParkIds,
                        arrivalTimeMin,
                        departureTimeMin,
                        hasSpecialEventTicket,
                        hasExtendedEvening,
                        pace: initialPace,
                        useLightningLane: useLL,
                        selectedSinglePassIds: nextSingle,
                        minChildHeight,
                        riderSwitchMode,
                        planningPriority,
                        middayBreakMin,
                        hotelTransitMin: hotelTransit.oneWayMin,
                        hotelTransitMode: hotelTransit.mode,
                        hotelName: activeHotel?.name,
                        liveStatuses: isViewingToday ? liveStatuses : undefined,
                        selectedRideIds: nextRides,
                        selectedRestaurantIds,
                        weatherForecast,
                        parkSchedules,
                      });
                      return (
                        !sim.removedAttractions.includes(targetRemName) &&
                        sim.removedAttractions.length < removedAttractions.length
                      );
                    };

                    type SwapChoice = { label: string; dropIds: string[]; totalWait: number };
                    const oneForOne: SwapChoice[] = [];
                    const oneForOneIds = new Set<string>();

                    for (const inc of includedRides) {
                      if (testWithout([inc.id])) {
                        oneForOne.push({
                          label: `Keep ${targetRemName} — Remove ${inc.name}`,
                          dropIds: [inc.id],
                          totalWait: useLL ? inc.llWaitMin : inc.standbyWaitMin,
                        });
                        oneForOneIds.add(inc.id);
                      }
                    }

                    const twoForOne: SwapChoice[] = [];
                    const remainingForPairs = includedRides.filter((r) => !oneForOneIds.has(r.id));
                    for (let i = 0; i < remainingForPairs.length; i++) {
                      for (let j = i + 1; j < remainingForPairs.length; j++) {
                        const rA = remainingForPairs[i];
                        const rB = remainingForPairs[j];
                        if (testWithout([rA.id, rB.id])) {
                          twoForOne.push({
                            label: `Keep ${targetRemName} — Remove ${rA.name} & ${rB.name}`,
                            dropIds: [rA.id, rB.id],
                            totalWait:
                              (useLL ? rA.llWaitMin : rA.standbyWaitMin) +
                              (useLL ? rB.llWaitMin : rB.standbyWaitMin),
                          });
                        }
                      }
                    }

                    oneForOne.sort((a, b) => a.totalWait - b.totalWait);
                    twoForOne.sort((a, b) => a.totalWait - b.totalWait);
                    return [...oneForOne, ...twoForOne].slice(0, 8);
                  };

                  return (
                    <div
                      style={{
                        marginTop: 10,
                        paddingTop: 10,
                        borderTop: '1px solid #fcd34d',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12,
                      }}
                    >
                      {removedAttractions.map((targetRemName) => {
                        const swapOptions = buildSwapOptionsFor(targetRemName);
                        return (
                          <div
                            key={targetRemName}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6,
                              paddingBottom: removedAttractions.length > 1 ? 8 : 0,
                              borderBottom:
                                removedAttractions.length > 1 ? '1px dashed #fde68a' : 'none',
                            }}
                          >
                            <div
                              style={{
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                color: 'var(--brand-navy)',
                              }}
                            >
                              Choose which attraction(s) to remove so <strong>{targetRemName}</strong> fits in your plan:
                            </div>
                            {swapOptions.length > 0 ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                {swapOptions.map((opt) => (
                                  <button
                                    key={`${targetRemName}-${opt.dropIds.join('+')}`}
                                    type="button"
                                    className="cta-secondary"
                                    style={{
                                      background: '#fff',
                                      fontSize: '0.77rem',
                                      padding: '6px 10px',
                                      textAlign: 'left',
                                    }}
                                    onClick={() => {
                                      const nextRides = selectedRides.filter(
                                        (id) => !opt.dropIds.includes(id)
                                      );
                                      const nextSingle = selectedSinglePassIds.filter((id) =>
                                        nextRides.includes(id)
                                      );
                                      setSelectedRides(nextRides);
                                      setSelectedSinglePassIds(nextSingle);
                                      if (removedAttractions.length <= 1) {
                                        setShowSwitchRemoved(false);
                                      }
                                      rebuildPlan({
                                        selectedRides: nextRides,
                                        selectedSinglePassIds: nextSingle,
                                      });
                                    }}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                                No 1- or 2-attraction swap alone frees enough time for {targetRemName}; try switching to Lightning Lane or removing multiple attractions.
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            );
          })() : (() => {
            const currentChanges = planChangeCounts[activeDayIndex] ?? 0;
            const dismissedAt = dismissedLlAtCount[activeDayIndex];
            const notDismissed =
              dismissedAt === undefined || currentChanges - dismissedAt >= 3;

            const dayLlCost =
              getDayLlMultiPassRate(resort, activeDayIso, parkId) *
              partySize;

            // Check if Standby needs Single Pass(es) or already has Single Pass(es) enabled
            const standbyNoSp = useLL && !capacity.llRecommended
              ? generateItinerary({
                  primaryParkId: parkId,
                  parkHop,
                  hopParkIds,
                  arrivalTimeMin,
                  departureTimeMin,
                  hasSpecialEventTicket,
                  pace: initialPace,
                  useLightningLane: false,
                  selectedSinglePassIds: [],
                  minChildHeight,
                  selectedRideIds: selectedRides,
                  selectedRestaurantIds,
                  weatherForecast,
                  parkSchedules,
                })
              : null;

            const daySinglePassRideIds = ATTRACTIONS.filter(
              (a) =>
                activeParks.includes(a.parkId) &&
                selectedRides.includes(a.id) &&
                a.llTier === 'single'
            ).map((a) => a.id);

            const effectiveSinglePassIds =
              selectedSinglePassIds.length > 0
                ? selectedSinglePassIds
                : standbyNoSp && standbyNoSp.removedAttractions.length > 0
                  ? daySinglePassRideIds
                  : [];

            const usesSinglePass = effectiveSinglePassIds.length > 0;
            const singlePassCost = getDaySinglePassCost(
              effectiveSinglePassIds,
              activeDayIso,
              partySize
            );
            const netSavings = dayLlCost - singlePassCost;
            const llSavedMin = Math.max(
              0,
              capacity.standbyMinutesNeeded - capacity.llMinutesNeeded
            );
            const llSavedNote =
              llSavedMin > 0
                ? ` (Lightning Lane saves ${formatWaitDuration(llSavedMin)})`
                : '';

            // If Single Passes would cost more than or equal to Lightning Lane, do not recommend switching
            const worthSwitching = !usesSinglePass || netSavings > 0;
            const showUnnecessaryLl =
              useLL && !capacity.llRecommended && notDismissed && worthSwitching;

            const activeSinglePassNames = selectedSinglePassIds
              .map((id) => ATTRACTIONS.find((a) => a.id === id)?.name)
              .filter(Boolean) as string[];

            const capacityBadgeLabel = useLL
              ? activeSinglePassNames.length > 0
                ? `Works with Lightning Lane + Single Pass for ${activeSinglePassNames.join(' & ')}`
                : 'Works with Lightning Lane'
              : activeSinglePassNames.length > 0
                ? `Fits on Standby with Single Pass for ${activeSinglePassNames.join(' & ')}`
                : capacity.llRecommended
                  ? 'Lightning Lane Worth It'
                  : 'Fits on Standby';

            const defaultBannerText =
              !useLL && activeSinglePassNames.length > 0 && !capacity.llRecommended
                ? `Your selected attractions fit on Standby Only with Single Pass for ${activeSinglePassNames.join(' & ')}.`
                : useLL && !capacity.llRecommended
                  ? `Your current plans work with Lightning Lane${activeSinglePassNames.length > 0 ? ` + Single Pass for ${activeSinglePassNames.join(' & ')}` : ''}.`
                  : capacity.llBannerText;

            return (
              /* Dynamic Lightning Lane ROI Banner */
              <div
                className={`verdict-box ${
                  showUnnecessaryLl || (!useLL && capacity.llRecommended) ? 'selective' : 'worth-it'
                }`}
                style={{ marginBottom: 12 }}
              >
                <div className="verdict-header">
                  <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.92rem' }}>
                    <Zap size={16} />
                    Day Capacity &amp; Lightning Lane Check
                  </strong>
                  <span className="verdict-badge">{capacityBadgeLabel}</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.85rem',
                      color: 'var(--ink-primary)',
                      flex: '1 1 300px',
                    }}
                  >
                    {showUnnecessaryLl
                      ? usesSinglePass
                        ? `Your current plans are expected to work with Standby Only + Single Pass${llSavedNote}. Use Standby and Single Pass to save ($${netSavings.toFixed(2)}).`
                        : `Your current plans are expected to work without Lightning Lane${llSavedNote}. Switch to Standby Only to save ($${dayLlCost.toFixed(2)}).`
                      : defaultBannerText}
                  </p>
                  {capacity.llRecommended && !useLL && (() => {
                    const llRatePerPerson = getDayLlMultiPassRate(
                      resort,
                      activeDayIso,
                      parkId
                    );
                    const llSavedMin = Math.max(
                      0,
                      capacity.standbyMinutesNeeded - capacity.llMinutesNeeded
                    );
                    return (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 3,
                        }}
                      >
                        <button
                          type="button"
                          className="cta-secondary"
                          style={{ background: '#fff', borderColor: 'var(--warning)' }}
                          onClick={() => {
                            setUseLL(true);
                            rebuildPlan({ useLL: true });
                          }}
                        >
                          <Zap size={14} />
                          Switch to Lightning Lane
                        </button>
                        <span
                          style={{
                            fontSize: '0.71rem',
                            color: 'var(--ink-secondary)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          ${llRatePerPerson.toFixed(2)}/person, saves {formatWaitDuration(llSavedMin)}
                        </span>
                      </div>
                    );
                  })()}
                  {showUnnecessaryLl && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="cta-secondary"
                        style={{ background: '#fff', borderColor: 'var(--success)', color: 'var(--success)' }}
                        onClick={() => {
                          setUseLL(false);
                          if (usesSinglePass) {
                            setSelectedSinglePassIds(effectiveSinglePassIds);
                            rebuildPlan({
                              useLL: false,
                              selectedSinglePassIds: effectiveSinglePassIds,
                            });
                          } else {
                            rebuildPlan({ useLL: false });
                          }
                        }}
                      >
                        {usesSinglePass ? 'Use Standby and Single Pass' : 'Switch to Standby'}
                      </button>
                      <button
                        type="button"
                        className="cta-secondary"
                        style={{ background: '#fff' }}
                        onClick={() =>
                          setDismissedLlAtCount((prev) => ({
                            ...prev,
                            [activeDayIndex]: currentChanges,
                          }))
                        }
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Live Disney Calendar Alerts (Special Ticketed Events / Early Close / Extended Evening Hours) */}
          {activeParks.map((pId, pIdx) => {
            const sched = parkSchedules[pId];
            if (!sched) return null;
            const pName = PARKS.find((p) => p.id === pId)?.name ?? pId;
            const isLastPark = pIdx === activeParks.length - 1;

            let leavesParkAtMin = departureTimeMin;
            if (!isLastPark) {
              const hopOut = items.find((it) => it.kind === 'transit' && it.fromParkId === pId);
              if (hopOut) {
                leavesParkAtMin = hopOut.computedStartMin;
              } else {
                const lastInPark = [...items].reverse().find((it) => it.parkId === pId);
                if (lastInPark) {
                  leavesParkAtMin =
                    lastInPark.computedStartMin + lastInPark.waitMin + lastInPark.durationMin;
                }
              }
            }
            const showSpecialEventAlert =
              Boolean(sched.specialEvent) &&
              (hasSpecialEventTicket || leavesParkAtMin > sched.closeMin - 30);

            return (
              <React.Fragment key={`cal-alert-${pId}`}>
                {showSpecialEventAlert && sched.specialEvent && (
                  <div
                    className={`verdict-box ${hasSpecialEventTicket ? 'worth-it' : 'selective'} no-print`}
                    style={{
                      marginBottom: 12,
                      borderColor: hasSpecialEventTicket ? undefined : '#f59e0b',
                    }}
                  >
                    <div className="verdict-header">
                      <strong
                        style={{
                          fontSize: '0.88rem',
                          color: hasSpecialEventTicket ? 'var(--success)' : 'var(--warning)',
                        }}
                      >
                        {hasSpecialEventTicket
                          ? `✓ Special Event Ticket — ${sched.specialEvent.label} (${pName})`
                          : `⚠ Early Park Close — ${sched.specialEvent.label} (${pName})`}
                      </strong>
                      <span className="verdict-badge">
                        {hasSpecialEventTicket
                          ? `Extended to ${formatMinutes(sched.specialEvent.endMin)}`
                          : `Closes ${formatMinutes(sched.closeMin)}`}
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        flexWrap: 'wrap',
                      }}
                    >
                      <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--ink-primary)', flex: '1 1 280px' }}>
                        {hasSpecialEventTicket ? (
                          <>
                            Your <strong>{sched.specialEvent.label}</strong> ticket is active! Your
                            plan extends through{' '}
                            <strong>{formatMinutes(sched.specialEvent.endMin)}</strong>.
                          </>
                        ) : (
                          <>
                            Disney&apos;s calendar shows <strong>{pName}</strong> closes early at{' '}
                            <strong>{formatMinutes(sched.closeMin)}</strong> on {sched.dateIso} due
                            to <strong>{sched.specialEvent.label}</strong> (
                            {formatMinutes(sched.specialEvent.startMin)} –{' '}
                            {formatMinutes(sched.specialEvent.endMin)}). Regular guests must exit by{' '}
                            {formatMinutes(sched.closeMin)}.
                          </>
                        )}
                      </p>
                      {!hasSpecialEventTicket && (
                        <button
                          type="button"
                          className="cta-secondary"
                          style={{ background: '#fff', borderColor: 'var(--warning)' }}
                          onClick={() => {
                            const eventEnd = sched.specialEvent!.endMin;
                            setHasSpecialEventTicket(true);
                            setDepartureTimeMin(eventEnd);
                            rebuildPlan({
                              hasSpecialEventTicket: true,
                              departureTimeMin: eventEnd,
                            });
                          }}
                        >
                          + Add Special Event Ticket
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {hasExtendedEvening && sched.extendedEvening && (
                  <div
                    className="verdict-box worth-it no-print"
                    style={{ marginBottom: 12 }}
                  >
                    <div className="verdict-header">
                      <strong style={{ fontSize: '0.88rem', color: 'var(--success)' }}>
                        ✨ Extended Evening Hours ({pName})
                      </strong>
                      <span className="verdict-badge">
                        {formatMinutes(sched.extendedEvening.startMin)} –{' '}
                        {formatMinutes(sched.extendedEvening.endMin)}
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--ink-primary)' }}>
                      {pName} has <strong>Extended Evening Hours</strong> on {sched.dateIso} from{' '}
                      <strong>
                        {formatMinutes(sched.extendedEvening.startMin)} –{' '}
                        {formatMinutes(sched.extendedEvening.endMin)}
                      </strong>{' '}
                      after regular park close ({formatMinutes(sched.closeMin)}).{' '}
                      {activeHotel?.extendedEvening
                        ? `✓ Included with your stay at ${activeHotel.name}!`
                        : 'Available for eligible Deluxe Resort & Villa guests.'}
                    </p>
                  </div>
                )}
              </React.Fragment>
            );
          })}

          {/* Automatic Live Wait & Ride-Down Sync Strip */}
          {(() => {
            const selectedObjs = ATTRACTIONS.filter((a) => selectedRides.includes(a.id));
            const liveMatched = selectedObjs.filter((a) => liveStatuses[a.id]?.standbyWaitMin != null);
            const downSelected = selectedObjs.filter(
              (a) =>
                liveStatuses[a.id]?.status === 'DOWN' ||
                liveStatuses[a.id]?.status === 'REFURBISHMENT'
            );
            const usesSkyliner = hotelTransit.mode.toLowerCase().includes('skyliner');
            const refurbs = getUpcomingRefurbishments(
              activeDayIso,
              selectedRides,
              activeParks,
              usesSkyliner
            );
            const showLlSheet = useLL;
            const scheduledLlIds = new Set(
              items
                .filter(
                  (it) =>
                    it.kind === 'attraction' &&
                    it.strategyTag === 'Lightning Lane' &&
                    it.attractionId
                )
                .map((it) => it.attractionId!)
            );
            const scheduledLlObjs = ATTRACTIONS.filter((a) => scheduledLlIds.has(a.id));
            const rawLlSheets = showLlSheet
              ? activeParks
                  .map((pId) => {
                    const pRides = scheduledLlObjs.filter((a) => a.parkId === pId);
                    const pInfo = PARKS.find((p) => p.id === pId);
                    return {
                      parkId: pId,
                      parkName: pInfo?.shortName ?? pId.toUpperCase(),
                      sheet: getMultiPassBookingCheatSheet(pRides, pId),
                    };
                  })
                  .filter((x) => x.sheet.tier1.length > 0 || x.sheet.tier2.length > 0)
              : [];
            const llSheets = resort === 'wdw' ? rawLlSheets.slice(0, 1) : rawLlSheets;

            return (
              <>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '9px 14px',
                    marginBottom: 12,
                    borderRadius: 12,
                    background: downSelected.length > 0 ? '#fef2f2' : '#f0fdf4',
                    border: `1px solid ${downSelected.length > 0 ? '#fecaca' : '#bbf7d0'}`,
                    fontSize: '0.8rem',
                    color: downSelected.length > 0 ? '#991b1b' : '#166534',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '999px',
                        background: downSelected.length > 0 ? '#dc2626' : '#16a34a',
                        display: 'inline-block',
                      }}
                    />
                    <strong>Live Wait Times</strong>
                    <span style={{ opacity: 0.85 }}>
                      {liveSyncTime
                        ? `Updated ${liveSyncTime} · ${liveMatched.length}/${selectedObjs.length} rides live`
                        : 'Connecting to live park feed…'}
                    </span>
                  </div>
                  {downSelected.length > 0 ? (
                    <span style={{ fontWeight: 700 }}>
                      Currently Down: {downSelected.map((r) => r.name).join(', ')} (auto-deferred)
                    </span>
                  ) : (
                    <span style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                      All selected rides operating normally
                    </span>
                  )}
                </div>

                {refurbs.length > 0 && (
                  <div
                    style={{
                      padding: '10px 14px',
                      marginBottom: 12,
                      borderRadius: 12,
                      background: '#fffbeb',
                      border: '1px solid #fde68a',
                      fontSize: '0.8rem',
                      color: '#92400e',
                    }}
                  >
                    <strong style={{ display: 'block', marginBottom: 4 }}>
                      Upcoming Closure &amp; Refurbishment Alert
                    </strong>
                    <ul style={{ margin: 0, paddingLeft: 18 }}>
                      {refurbs.map((refurb) => {
                        const canSwap =
                          Boolean(refurb.attractionId && refurb.parkId) &&
                          refurb.reason.toLowerCase().includes('scheduled for refurbishment');
                        const refurbAttr = refurb.attractionId
                          ? ATTRACTIONS.find((a) => a.id === refurb.attractionId)
                          : undefined;
                        const swapCandidates = canSwap
                          ? ATTRACTIONS.filter(
                              (a) =>
                                a.parkId === refurb.parkId &&
                                a.id !== refurb.attractionId &&
                                !selectedRides.includes(a.id) &&
                                (minChildHeight === 0 ||
                                  riderSwitchMode ||
                                  a.minHeightInches <= minChildHeight)
                            ).sort((a, b) => {
                              const aBackup = refurbAttr?.backupId === a.id ? -1 : 0;
                              const bBackup = refurbAttr?.backupId === b.id ? -1 : 0;
                              if (aBackup !== bBackup) return aBackup - bBackup;
                              return a.ropeDropPriority - b.ropeDropPriority;
                            })
                          : [];
                        const isSwapOpen = openRefurbSwapId === refurb.id;

                        return (
                          <li key={refurb.id} style={{ marginBottom: 6 }}>
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                              }}
                            >
                              <span>
                                <strong>{refurb.title}:</strong> {refurb.reason}
                              </span>
                              {canSwap && (
                                <button
                                  type="button"
                                  className="cta-secondary"
                                  style={{
                                    background: '#fff',
                                    color: '#92400e',
                                    borderColor: '#fcd34d',
                                    padding: '4px 10px',
                                    fontSize: '0.75rem',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    flexShrink: 0,
                                  }}
                                  onClick={() =>
                                    setOpenRefurbSwapId((prev) =>
                                      prev === refurb.id ? null : refurb.id
                                    )
                                  }
                                >
                                  <RefreshCw size={12} />
                                  Swap
                                </button>
                              )}
                            </div>

                            {canSwap && isSwapOpen && (
                              <div
                                style={{
                                  marginTop: 8,
                                  paddingTop: 8,
                                  borderTop: '1px dashed #fcd34d',
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  alignItems: 'center',
                                  gap: 8,
                                }}
                              >
                                <label
                                  htmlFor={`refurb-swap-${refurb.id}`}
                                  style={{ fontWeight: 600, fontSize: '0.76rem' }}
                                >
                                  Swap {refurbAttr?.name ?? 'ride'} with:
                                </label>
                                <select
                                  id={`refurb-swap-${refurb.id}`}
                                  className="select-input"
                                  defaultValue=""
                                  style={{
                                    maxWidth: 320,
                                    background: '#fff',
                                    fontSize: '0.78rem',
                                    padding: '5px 8px',
                                  }}
                                  onChange={(e) => {
                                    const replacementId = e.target.value;
                                    if (!replacementId || !refurb.attractionId) return;
                                    const withoutRefurb = selectedRides.filter(
                                      (id) => id !== refurb.attractionId
                                    );
                                    const nextRides =
                                      replacementId === '__remove__' ||
                                      withoutRefurb.includes(replacementId)
                                        ? withoutRefurb
                                        : [...withoutRefurb, replacementId];
                                    const nextSingle = selectedSinglePassIds.filter((id) =>
                                      nextRides.includes(id)
                                    );
                                    setSelectedRides(nextRides);
                                    setSelectedSinglePassIds(nextSingle);
                                    setOpenRefurbSwapId(null);
                                    rebuildPlan({
                                      selectedRides: nextRides,
                                      selectedSinglePassIds: nextSingle,
                                    });
                                  }}
                                >
                                  <option value="" disabled>
                                    Select a ride to swap with…
                                  </option>
                                  {swapCandidates.map((cand) => (
                                    <option key={cand.id} value={cand.id}>
                                      {cand.name} ({cand.land} • ~{cand.standbyWaitMin}m standby)
                                    </option>
                                  ))}
                                  <option value="__remove__">
                                    Just remove {refurbAttr?.name ?? 'attraction'} from plan
                                  </option>
                                </select>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {llSheets.length > 0 && (
                  <div
                    style={{
                      padding: '11px 14px',
                      marginBottom: 12,
                      borderRadius: 12,
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      fontSize: '0.8rem',
                      color: '#1e3a8a',
                    }}
                  >
                    <strong style={{ display: 'block', marginBottom: 6 }}>
                      Lightning Lane Booking Priority
                    </strong>
                    {llSheets.map(({ parkId, parkName, sheet }) => (
                      <div key={parkId} style={{ marginBottom: 4 }}>
                        {llSheets.length > 1 && (
                          <span style={{ fontWeight: 700, marginRight: 6 }}>{parkName}:</span>
                        )}
                        {sheet.isTieredWdwPark ? (
                          <span>
                            {sheet.tier1.length > 0 && (
                              <>
                                <strong>Tier 1:</strong>{' '}
                                {sheet.tier1.map((r) => r.name).join(', ')}
                                {sheet.tier2.length > 0 ? ' · ' : ''}
                              </>
                            )}
                            {sheet.tier2.length > 0 && (
                              <>
                                <strong>Tier 2:</strong>{' '}
                                {sheet.tier2.map((r) => r.name).join(', ')}
                              </>
                            )}
                          </span>
                        ) : (
                          <span>
                            <strong>Select:</strong>{' '}
                            {[...sheet.tier1, ...sheet.tier2].map((r) => r.name).join(', ')}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            );
          })()}

          {/* Time Shift & Add Break Toolbar (Rain/Heat button removed) */}
          <div className="live-toolbar">
            <div className="toolbar-group">
              <span
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: 'var(--ink-muted)',
                  textTransform: 'uppercase',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Clock size={14} />
                Time Shift:
              </span>
              {[0, 15, 30, 60].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`toggle-pill ${delayMin === m && m > 0 ? 'active-delay' : ''}`}
                  style={
                    delayMin === m && m === 0
                      ? {
                          background: 'var(--brand-navy)',
                          color: '#fff',
                          borderColor: 'var(--brand-navy)',
                        }
                      : undefined
                  }
                  onClick={() => applyDelay(m)}
                >
                  {m === 0 ? 'On Time' : `+${m}m Behind`}
                </button>
              ))}
            </div>

            <div className="toolbar-group">
              <button
                type="button"
                className={`toggle-pill ${gpsEnabled ? 'active-rain' : ''}`}
                onClick={() => setGpsEnabled((v) => !v)}
              >
                <Navigation size={14} />
                {gpsEnabled ? 'Live GPS: ON' : 'Live GPS'}
              </button>

              <button
                type="button"
                className="toggle-pill"
                onClick={() => setShowAddForm((v) => !v)}
              >
                <Plus size={14} />
                Add Meal / Break
              </button>
            </div>
          </div>

          {gpsEnabled && (
            <div
              className="card no-print"
              style={{
                marginBottom: 12,
                padding: '10px 14px',
                background: gpsError ? 'var(--danger-soft)' : '#eff6ff',
                borderColor: gpsError ? '#fecaca' : '#bfdbfe',
                fontSize: '0.83rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              {gpsError ? (
                <span style={{ color: 'var(--danger)', fontWeight: 600 }}>{gpsError}</span>
              ) : gpsPos ? (
                (() => {
                  const nearest = getNearestPark(gpsPos);
                  return (
                    <>
                      <span>
                        <Navigation size={14} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
                        <strong>GPS Active:</strong>{' '}
                        {nearest.inPark
                          ? `Inside ${nearest.parkName}`
                          : `Nearest park: ${nearest.parkName} (${nearest.distanceMiles} mi away)`}
                      </span>
                      <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                        {formatDistanceToPark(gpsPos, parkId)} • ±{gpsPos.accuracyMeters}m
                      </span>
                    </>
                  );
                })()
              ) : (
                <span>Locating your GPS position…</span>
              )}
            </div>
          )}

          {showAddForm && (
            <form
              onSubmit={handleAddCustom}
              className="card"
              style={{
                marginBottom: 14,
                padding: 14,
                display: 'flex',
                gap: 10,
                flexWrap: 'wrap',
                alignItems: 'center',
              }}
            >
              <input
                type="text"
                className="text-input"
                style={{ flex: '1 1 220px' }}
                placeholder="e.g. Be Our Guest ADR or Pool Break"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
              />
              <select
                className="select-input"
                style={{ width: 130 }}
                value={customDur}
                onChange={(e) => setCustomDur(Number(e.target.value))}
              >
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={60}>60 min</option>
                <option value={90}>90 min</option>
              </select>
              <button
                type="submit"
                className="cta-primary"
                style={{ width: 'auto', padding: '10px 16px' }}
              >
                Insert
              </button>
            </form>
          )}

          {arrivedBanner && (
            <div
              className="verdict-box worth-it no-print"
              style={{ marginBottom: 12, padding: '10px 14px', fontWeight: 700, fontSize: '0.88rem' }}
            >
              {arrivedBanner}
            </div>
          )}

          {/* Full-day timeline with hourly weather guidance */}
          <div className="timeline-list">
            {items.map((item, idx) => {
              const isNext = idx === nextUpIndex;
              const isNavigating = activeNav?.uid === item.uid;
              const weatherAdvice = getWeatherAdviceForStop(
                weatherForecast,
                item.computedStartMin,
                item.indoor
              );

              // Reference origin: live GPS if available, otherwise previous stop or park gate
              let originCoords: { lat: number; lon: number } = gpsPos
                ? { lat: gpsPos.lat, lon: gpsPos.lon }
                : PARK_COORDS[item.fromParkId ?? item.parkId ?? parkId];
              if (!gpsPos) {
                for (let prevIdx = idx - 1; prevIdx >= 0; prevIdx--) {
                  const prevItem = items[prevIdx];
                  if (prevItem.lat !== undefined && prevItem.lon !== undefined) {
                    originCoords = { lat: prevItem.lat, lon: prevItem.lon };
                    break;
                  }
                  if (prevItem.attractionId) {
                    const prevRide = ATTRACTIONS.find((a) => a.id === prevItem.attractionId);
                    if (prevRide) {
                      originCoords = { lat: prevRide.lat, lon: prevRide.lon };
                      break;
                    }
                  }
                }
              }

              // Infer fromParkId for transit items (including older saved plans)
              let transitFromParkId = item.fromParkId;
              if (item.kind === 'transit' && !transitFromParkId) {
                for (let prevIdx = idx - 1; prevIdx >= 0; prevIdx--) {
                  if (items[prevIdx].parkId) {
                    transitFromParkId = items[prevIdx].parkId;
                    break;
                  }
                }
                if (!transitFromParkId) transitFromParkId = parkId;
              }

              const rankedTransit =
                item.kind === 'transit' && transitFromParkId && item.parkId
                  ? (() => {
                      const route = getParkHopRoute(transitFromParkId, item.parkId);
                      return getRankedTransitOptions(originCoords.lat, originCoords.lon, [
                        route.recommended,
                        ...route.alternatives,
                      ]);
                    })()
                  : [];

              const targetCoords =
                item.kind === 'transit' && rankedTransit.length > 0
                  ? { lat: rankedTransit[0].pickupLat, lon: rankedTransit[0].pickupLon }
                  : getItemCoords(item);

              const buttonDistInfo = getDistanceAndWalk(
                originCoords.lat,
                originCoords.lon,
                targetCoords.lat,
                targetCoords.lon
              );

              const navInfo =
                isNavigating && gpsPos && activeNav
                  ? getTargetNavigationInfo(gpsPos, activeNav.lat, activeNav.lon)
                  : null;

              return (
                <div
                  key={item.uid}
                  className={`timeline-item ${item.done ? 'is-done' : ''} ${
                    isNavigating ? 'is-navigating' : isNext ? 'is-next' : ''
                  }`}
                >
                  <div className="time-col">
                    <span className="time-main">{formatMinutes(item.computedStartMin)}</span>
                    <span className="time-dur">
                      ~{formatWaitDuration(item.waitMin + item.durationMin)} total
                    </span>
                  </div>

                  <div>
                    <div className="stop-title-row">
                      <span className="stop-title">{item.title}</span>
                      {item.strategyTag && (
                        <span
                          className={`tag ${
                            item.strategyTag === 'Rope Drop'
                              ? 'tag-rope'
                              : item.strategyTag === 'Lightning Lane' ||
                                  item.strategyTag === 'Single Pass'
                                ? 'tag-ll'
                                : item.strategyTag === 'Park Hop'
                                  ? 'tag-swapped'
                                  : 'tag-break'
                          }`}
                        >
                          {item.strategyTag}
                        </span>
                      )}
                      {item.liveDown && (
                        <span
                          className="tag"
                          style={{
                            background: '#fee2e2',
                            color: '#b91c1c',
                            border: '1px solid #fecaca',
                          }}
                        >
                          Down Live (Auto-Deferred)
                        </span>
                      )}
                      {item.isLiveWait && !item.liveDown && (
                        <span
                          className="tag"
                          style={{
                            background: '#dcfce7',
                            color: '#166534',
                            border: '1px solid #bbf7d0',
                          }}
                        >
                          Live Wait
                        </span>
                      )}
                      {!useLL && item.singleRiderClosed ? (
                        <span
                          className="tag"
                          style={{
                            background: '#fff7ed',
                            color: '#c2410c',
                            border: '1px solid #fed7aa',
                          }}
                        >
                          Single Rider Currently Unavailable
                        </span>
                      ) : (
                        item.singleRiderAvailable &&
                        !useLL && (
                          <span
                            className="tag"
                            style={{
                              background: '#e0f2fe',
                              color: '#0369a1',
                              border: '1px solid #bae6fd',
                            }}
                          >
                            Single Rider Available
                          </span>
                        )
                      )}
                      {item.riderSwitchPair && (
                        <span
                          className="tag"
                          style={{
                            background: '#f3e8ff',
                            color: '#6b21a8',
                            border: '1px solid #e9d5ff',
                          }}
                        >
                          Rider Switch: {item.riderSwitchPair}
                        </span>
                      )}
                      {item.indoor && item.kind === 'attraction' && (
                        <span className="tag tag-indoor">Indoor</span>
                      )}
                      {weatherAdvice && (
                        <span
                          className="tag"
                          style={{
                            background: weatherAdvice.isAlert
                              ? 'var(--warning-soft)'
                              : 'var(--bg-subtle)',
                            color: weatherAdvice.isAlert
                              ? 'var(--warning)'
                              : 'var(--ink-secondary)',
                            textTransform: 'none',
                            letterSpacing: 0,
                          }}
                        >
                          {weatherAdvice.label}
                        </span>
                      )}
                      {item.swappedFrom && (
                        <span className="tag tag-swapped">{item.swappedFrom}</span>
                      )}
                    </div>
                    <div className="stop-meta">
                      <strong>{item.land}</strong>
                      {item.kind === 'attraction' && (
                        <>
                          {' '}
                          • Est. wait{' '}
                          <span className="mono">{formatWaitDuration(item.waitMin)}</span> +{' '}
                          <span className="mono">{formatWaitDuration(item.durationMin)}</span>{' '}
                          ride/experience
                        </>
                      )}{' '}
                      — {item.note}
                    </div>

                    {/* Inline Live Directions inside the bubbled-out attraction */}
                    {isNavigating && (() => {
                      const inParkGuide = getInParkDirections(
                        item,
                        navInfo?.cardinal ?? null,
                        item.parkId ?? parkId
                      );
                      return (
                        <div
                          style={{
                            marginTop: 10,
                            padding: '10px 12px',
                            borderRadius: 9,
                            background: gpsError ? 'var(--danger-soft)' : '#eff6ff',
                            border: `1px solid ${gpsError ? '#fecaca' : '#bfdbfe'}`,
                            fontSize: '0.84rem',
                          }}
                        >
                          {gpsError ? (
                            <div style={{ color: 'var(--danger)', fontWeight: 600, marginBottom: 6 }}>
                              {gpsError}
                            </div>
                          ) : navInfo ? (
                            <div style={{ marginBottom: 6 }}>
                              <div style={{ fontWeight: 700, color: 'var(--brand-navy)' }}>
                                <Navigation
                                  size={14}
                                  style={{ verticalAlign: 'text-bottom', marginRight: 5 }}
                                />
                                Head {navInfo.cardinal} • {navInfo.distanceLabel} ({navInfo.walkLabel})
                              </div>
                              <div
                                style={{
                                  fontSize: '0.75rem',
                                  color: 'var(--ink-secondary)',
                                  marginTop: 2,
                                }}
                              >
                                Live GPS active (±{gpsPos?.accuracyMeters}m) — auto-exits when you
                                arrive
                              </div>
                            </div>
                          ) : (
                            <div style={{ marginBottom: 6, color: 'var(--ink-secondary)' }}>
                              Locating your GPS position…
                            </div>
                          )}

                          <div
                            style={{
                              fontSize: '0.8rem',
                              color: 'var(--brand-navy)',
                              fontWeight: 600,
                              marginBottom: 6,
                            }}
                          >
                            {inParkGuide.landmarkDetail}
                          </div>

                          <ol
                            style={{
                              margin: '0 0 0 18px',
                              padding: 0,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4,
                              fontSize: '0.8rem',
                              color: 'var(--ink-primary)',
                            }}
                          >
                            {inParkGuide.steps.map((stepText, stepIdx) => (
                              <li key={stepIdx}>{stepText}</li>
                            ))}
                          </ol>

                          {/* Park Hop: Ranked Transportation Options (Closest to User) */}
                          {item.kind === 'transit' && rankedTransit.length > 0 && (
                          <div
                            style={{
                              marginTop: 10,
                              paddingTop: 8,
                              borderTop: '1px solid #bfdbfe',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6,
                            }}
                          >
                            <div
                              style={{
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                textTransform: 'uppercase',
                                letterSpacing: '0.04em',
                                color: 'var(--brand-blue)',
                              }}
                            >
                              Transportation Options (Closest to You)
                            </div>
                            {rankedTransit.map((opt, optIdx) => {
                              const isSelectedOpt =
                                activeNav &&
                                Math.abs(activeNav.lat - opt.pickupLat) < 0.0001 &&
                                Math.abs(activeNav.lon - opt.pickupLon) < 0.0001;
                              return (
                                <button
                                  key={`${opt.mode}-${optIdx}`}
                                  type="button"
                                  onClick={() =>
                                    setActiveNav((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            lat: opt.pickupLat,
                                            lon: opt.pickupLon,
                                            land: `${opt.mode} • ${opt.rangeLabel}`,
                                          }
                                        : prev
                                    )
                                  }
                                  style={{
                                    textAlign: 'left',
                                    padding: '8px 10px',
                                    borderRadius: 8,
                                    border: `1px solid ${
                                      isSelectedOpt ? 'var(--brand-blue)' : '#dbeafe'
                                    }`,
                                    background: isSelectedOpt ? '#dbeafe' : '#ffffff',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <div
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      gap: 8,
                                      fontWeight: 700,
                                      fontSize: '0.82rem',
                                      color: 'var(--brand-navy)',
                                    }}
                                  >
                                    <span>
                                      {optIdx === 0 ? 'Closest: ' : ''}
                                      {opt.mode} • Est. {opt.rangeLabel}
                                    </span>
                                    <span
                                      className="mono"
                                      style={{ fontSize: '0.76rem', color: 'var(--brand-blue)' }}
                                    >
                                      {opt.summaryLabel}
                                    </span>
                                  </div>
                                  <div
                                    style={{
                                      fontSize: '0.75rem',
                                      color: 'var(--ink-secondary)',
                                      marginTop: 2,
                                    }}
                                  >
                                    Pickup: {opt.pickupLocation}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      );
                    })()}
                  </div>

                  <div className="stop-actions">
                    {item.kind === 'attraction' &&
                      item.attractionId &&
                      ATTRACTIONS.find((a) => a.id === item.attractionId)?.llTier === 'single' && (() => {
                        const spId = item.attractionId!;
                        const spActive = selectedSinglePassIds.includes(spId);
                        return (
                          <button
                            type="button"
                            className="icon-btn"
                            style={{
                              background: spActive ? 'var(--brand-gold-soft)' : 'var(--bg-page)',
                              borderColor: spActive ? 'var(--brand-gold)' : 'var(--border-light)',
                              color: spActive ? 'var(--brand-gold)' : 'var(--ink-secondary)',
                            }}
                            onClick={() => toggleSinglePass(spId)}
                            title={spActive ? 'Turn off Single Pass' : 'Turn on Single Pass'}
                          >
                            <Zap size={12} />
                            {spActive ? 'Single Pass: ON' : 'Single Pass'}
                          </button>
                        );
                      })()}
                    {(item.kind === 'attraction' ||
                      item.kind === 'transit' ||
                      item.kind === 'finale') &&
                      (isNavigating ? (
                        <>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{
                              background: 'var(--brand-blue)',
                              borderColor: 'var(--brand-blue)',
                              color: '#fff',
                            }}
                            onClick={() => setShowMapModal(true)}
                            title="Open live map view"
                          >
                            <MapPin size={12} />
                            Map
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{
                              background: 'var(--danger-soft)',
                              borderColor: '#fecaca',
                              color: 'var(--danger)',
                            }}
                            onClick={() => {
                              setActiveNav(null);
                              setShowMapModal(false);
                            }}
                            title="Exit navigation mode"
                          >
                            <X size={12} />
                            Exit
                          </button>
                        </>
                      ) : (
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 2,
                          }}
                        >
                          <button
                            type="button"
                            className="icon-btn"
                            style={{
                              background: 'var(--brand-blue-soft)',
                              borderColor: '#93c5fd',
                              color: 'var(--brand-blue)',
                            }}
                            onClick={() => openNavigation(item, idx)}
                            title="Get live directions"
                          >
                            <Navigation size={12} />
                            Get There
                          </button>
                          <span
                            style={{
                              fontSize: '0.68rem',
                              color: 'var(--ink-secondary)',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {buttonDistInfo.summaryLabel}
                          </span>
                        </div>
                      ))}
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      title="Move earlier"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={idx === items.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      title="Move later"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => handleRemove(item.uid)}
                      title="Remove this stop"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Map Modal (opened via Map button) */}
      {showMapModal && activeNav && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="nav-modal-title"
          onClick={() => setShowMapModal(false)}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 520 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 12,
                marginBottom: 12,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    color: 'var(--brand-blue)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    marginBottom: 3,
                  }}
                >
                  <MapPin size={12} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
                  {activeNav.land}
                </div>
                <h2 id="nav-modal-title" style={{ fontSize: '1.3rem' }}>
                  {activeNav.title}
                </h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowMapModal(false)}
                aria-label="Close map"
              >
                <X size={16} />
              </button>
            </div>

            {/* Embedded Interactive Map */}
            <div
              style={{
                borderRadius: 10,
                overflow: 'hidden',
                border: '1px solid var(--border-light)',
                marginBottom: 14,
                height: 260,
                background: 'var(--bg-subtle)',
              }}
            >
              <iframe
                title={`Map for ${activeNav.title}`}
                src={getOsmEmbedUrl(activeNav.lat, activeNav.lon)}
                style={{ width: '100%', height: '100%', border: 0 }}
                loading="lazy"
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <a
                href={getAppleMapsWalkingUrl(activeNav.lat, activeNav.lon)}
                target="_blank"
                rel="noopener noreferrer"
                className="cta-primary"
                style={{ textDecoration: 'none', fontSize: '0.84rem', padding: '10px 12px' }}
              >
                <ExternalLink size={14} />
                Apple Maps (Walk)
              </a>
              <a
                href={getGoogleMapsWalkingUrl(activeNav.lat, activeNav.lon)}
                target="_blank"
                rel="noopener noreferrer"
                className="cta-secondary"
                style={{
                  textDecoration: 'none',
                  justifyContent: 'center',
                  fontSize: '0.84rem',
                  padding: '10px 12px',
                }}
              >
                <ExternalLink size={14} />
                Google Maps (Walk)
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
