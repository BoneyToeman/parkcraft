import { ATTRACTIONS, PARKS, type Attraction, type ParkId, type ResortId } from '../data/parks';
import { HOTELS, type HotelOption } from '../data/hotelsAndDining';
import {
  fetchParkScheduleForDate,
  type DayParkSchedule,
} from './parkHours';
import { formatMinutes, type ItineraryItem } from './itinerary';

export type LiveOperatingStatus = 'OPERATING' | 'DOWN' | 'CLOSED' | 'REFURBISHMENT';

export interface LiveAttractionStatus {
  attractionId: string;
  status: LiveOperatingStatus;
  standbyWaitMin: number | null;
  singleRiderOpen: boolean | null;
  lastUpdatedIso: string;
  matchedName: string;
}

const PARK_ENTITY_IDS: Record<ParkId, string> = {
  mk: '75ea578a-adc8-4116-a54d-dccb60765ef9',
  epcot: '47f90d2c-e191-4239-a466-5892ef59a88b',
  hs: '288747d1-8b4f-4a64-867e-ea7c9b27bad8',
  ak: '1c84a229-8862-4648-9c71-378ddd2c7693',
  dl: '7340550b-c14d-4def-80bb-acdb51d49a66',
  dca: '832fcd51-ea19-4e77-85c7-75d5843b127c',
};

function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[™®"]/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/[—–-]/g, ' ')
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface RawLiveEntry {
  name?: string;
  entityType?: string;
  status?: LiveOperatingStatus;
  queue?: {
    STANDBY?: { waitTime?: number | null };
    SINGLE_RIDER?: { waitTime?: number | null; state?: string } | null;
  };
  lastUpdated?: string;
}

const liveCache = new Map<ParkId, { fetchedAt: number; map: Record<string, LiveAttractionStatus> }>();

export async function fetchLiveParkData(
  parkId: ParkId,
  forceRefresh = false
): Promise<Record<string, LiveAttractionStatus>> {
  const cached = liveCache.get(parkId);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < 55_000) {
    return cached.map;
  }

  const entityId = PARK_ENTITY_IDS[parkId];
  if (!entityId) return {};

  try {
    const res = await fetch(`https://api.themeparks.wiki/v1/entity/${entityId}/live`);
    if (!res.ok) return cached?.map ?? {};
    const data = (await res.json()) as { liveData?: RawLiveEntry[] };
    const entries = (data.liveData ?? []).filter(
      (e) => e.entityType === 'ATTRACTION' || e.entityType === 'SHOW'
    );

    const parkAttractions = ATTRACTIONS.filter((a) => a.parkId === parkId);
    const result: Record<string, LiveAttractionStatus> = {};
    const nowIso = new Date().toISOString();

    for (const attr of parkAttractions) {
      const candidates = [attr.name, ...(attr.liveNameAliases ?? [])].map(normalizeName);
      let match = entries.find((e) => {
        if (!e.name) return false;
        const norm = normalizeName(e.name);
        return candidates.includes(norm);
      });

      if (!match) {
        match = entries.find((e) => {
          if (!e.name) return false;
          const norm = normalizeName(e.name);
          return candidates.some((c) => norm.includes(c) || c.includes(norm));
        });
      }

      if (match && match.status) {
        const srQueue = match.queue?.SINGLE_RIDER;
        let singleRiderOpen: boolean | null = null;
        if (attr.singleRider) {
          if (match.status === 'DOWN' || match.status === 'REFURBISHMENT') {
            singleRiderOpen = false;
          } else if (match.status === 'OPERATING') {
            const srClosedState =
              srQueue?.state === 'CLOSED' || srQueue?.state === 'FINISHED';
            singleRiderOpen = Boolean(srQueue && !srClosedState);
          }
        }

        result[attr.id] = {
          attractionId: attr.id,
          status: match.status,
          standbyWaitMin:
            typeof match.queue?.STANDBY?.waitTime === 'number'
              ? match.queue.STANDBY.waitTime
              : null,
          singleRiderOpen,
          lastUpdatedIso: match.lastUpdated ?? nowIso,
          matchedName: match.name ?? attr.name,
        };
      }
    }

    liveCache.set(parkId, { fetchedAt: Date.now(), map: result });
    return result;
  } catch {
    return cached?.map ?? {};
  }
}

export function getHotelTransitEstimate(
  hotel: HotelOption | undefined,
  parkId: ParkId
): { mode: string; oneWayMin: number } {
  if (!hotel) return { mode: 'Disney Bus / Car', oneWayMin: 25 };

  if (hotel.resort === 'dlr') {
    if (hotel.id === 'dlr-grand-cal') {
      return {
        mode: parkId === 'dca' ? 'Direct DCA Hotel Gate Walk' : 'Downtown Disney Walk',
        oneWayMin: parkId === 'dca' ? 6 : 12,
      };
    }
    if (hotel.id === 'dlr-disneyland-hotel' || hotel.id === 'dlr-pixar-place') {
      return { mode: 'Monorail / Esplanade Walk', oneWayMin: 14 };
    }
    return { mode: 'Harbor Blvd Walk / Shuttle', oneWayMin: 20 };
  }

  // WDW hotel-to-park transit accuracy
  if (
    (hotel.id === 'wdw-grand-floridian' ||
      hotel.id === 'wdw-polynesian' ||
      hotel.id === 'wdw-contemporary') &&
    parkId === 'mk'
  ) {
    return { mode: 'Resort Monorail / Walkway', oneWayMin: 12 };
  }
  if (
    (hotel.id === 'wdw-grand-floridian' ||
      hotel.id === 'wdw-polynesian' ||
      hotel.id === 'wdw-contemporary') &&
    parkId === 'epcot'
  ) {
    return { mode: 'TTC → EPCOT Monorail', oneWayMin: 22 };
  }
  if (hotel.id === 'wdw-wilderness' && parkId === 'mk') {
    return { mode: 'Magic Kingdom Boat / Bus', oneWayMin: 15 };
  }
  if (hotel.id === 'wdw-beach-club' && (parkId === 'epcot' || parkId === 'hs')) {
    return {
      mode: parkId === 'epcot' ? 'International Gateway Walk' : 'FriendShip Boat / Walk',
      oneWayMin: parkId === 'epcot' ? 8 : 18,
    };
  }
  if (
    (hotel.id === 'wdw-caribbean' || hotel.id === 'wdw-pop' || hotel.id === 'wdw-aoa-suite') &&
    (parkId === 'epcot' || parkId === 'hs')
  ) {
    return { mode: 'Disney Skyliner', oneWayMin: 16 };
  }
  if (hotel.id === 'wdw-akl' && parkId === 'ak') {
    return { mode: 'Direct Short Bus Ride', oneWayMin: 12 };
  }
  if (hotel.tier === 'Off-Site') {
    return { mode: 'Drive / Rideshare + Parking Tram', oneWayMin: 35 };
  }
  return { mode: 'Disney Resort Bus', oneWayMin: 25 };
}

export interface RefurbishmentNotice {
  id: string;
  title: string;
  reason: string;
  severity: 'warning' | 'info';
  attractionId?: string;
  parkId?: ParkId;
}

export function getUpcomingRefurbishments(
  dateIso: string,
  selectedRideIds: string[],
  activeParks: ParkId[],
  usesSkylinerHotel: boolean
): RefurbishmentNotice[] {
  const notices: RefurbishmentNotice[] = [];
  if (!dateIso) return notices;

  // Pirates of the Caribbean (Magic Kingdom): Jan 11, 2027 – late 2027
  if (
    selectedRideIds.includes('mk-pirates') &&
    dateIso >= '2027-01-11' &&
    dateIso <= '2027-11-15'
  ) {
    notices.push({
      id: 'refurb-mk-pirates',
      title: 'Refurbishment Notice: Pirates of the Caribbean (MK)',
      reason:
        'Scheduled for refurbishment starting January 11, 2027 through late 2027—consider swapping this for Haunted Mansion or Jungle Cruise.',
      severity: 'warning',
      attractionId: 'mk-pirates',
      parkId: 'mk',
    });
  }

  // Disney Skyliner annual maintenance: Jan 24–30, 2027 and Jan 24–Feb 2, 2028
  const skylinerClosed2027 = dateIso >= '2027-01-24' && dateIso <= '2027-01-30';
  const skylinerClosed2028 = dateIso >= '2028-01-24' && dateIso <= '2028-02-02';
  const hoppingEpcotHs = activeParks.includes('epcot') && activeParks.includes('hs');
  if ((skylinerClosed2027 || skylinerClosed2028) && (hoppingEpcotHs || usesSkylinerHotel)) {
    notices.push({
      id: 'refurb-skyliner',
      title: 'Disney Skyliner Maintenance Closure',
      reason:
        'The Disney Skyliner is scheduled for routine maintenance on this date—use FriendShip Boats, the BoardWalk walkway, or complimentary Disney buses instead.',
      severity: 'info',
    });
  }

  return notices;
}

export interface BookingMilestone {
  label: string;
  targetDateIso: string;
  daysUntil: number;
  detail: string;
}

export function getBookingMilestones(
  checkInIso: string,
  resort: ResortId,
  hasOnSiteHotel: boolean
): BookingMilestone[] {
  if (!checkInIso) return [];
  const [y, m, d] = checkInIso.split('-').map(Number);
  const checkIn = new Date(y, (m || 1) - 1, d || 1);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const addDays = (base: Date, delta: number) => {
    const dt = new Date(base);
    dt.setDate(dt.getDate() + delta);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const daysUntil = Math.round((dt.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return { iso, daysUntil };
  };

  const adr = addDays(checkIn, -60);
  const milestones: BookingMilestone[] = [
    {
      label: 'Dining Reservations Open (60d prior)',
      targetDateIso: adr.iso,
      daysUntil: adr.daysUntil,
      detail:
        resort === 'wdw'
          ? '6:00 AM ET online for Table-Service & Character Dining'
          : '6:00 AM PT online for Disneyland Table-Service',
    },
  ];

  if (resort === 'wdw') {
    const llDaysOut = hasOnSiteHotel ? -7 : -3;
    const ll = addDays(checkIn, llDaysOut);
    milestones.push({
      label: `Lightning Lane Pre-Booking (${hasOnSiteHotel ? '7d On-Site' : '3d Off-Site'})`,
      targetDateIso: ll.iso,
      daysUntil: ll.daysUntil,
      detail: '7:00 AM ET in My Disney Experience (book Tier 1 + 2 Tier 2 picks)',
    });
  } else {
    const parkRes = addDays(checkIn, -180);
    milestones.push({
      label: 'Disneyland Park Reservations & LL',
      targetDateIso: parkRes.iso,
      daysUntil: parkRes.daysUntil,
      detail: 'Reserve starting park online; book Multi Pass upon park entry',
    });
  }

  return milestones;
}

export interface OptimizedDayRecommendation {
  dayIndex: number;
  dateIso: string;
  recommendedParkId: ParkId;
  reason: string;
  schedule?: DayParkSchedule | null;
}

export async function optimizeBestParksForTrip(
  resort: ResortId,
  checkInIso: string,
  parkDays: number,
  defaultHotelId: string,
  hotelByNight?: Record<number, string>
): Promise<OptimizedDayRecommendation[]> {
  const resortParks = PARKS.filter((p) => p.resort === resort).map((p) => p.id);
  const [y, m, d] = checkInIso.split('-').map(Number);

  const dayDates: string[] = [];
  for (let i = 0; i < parkDays; i++) {
    const dt = new Date(y, (m || 1) - 1, (d || 1) + i);
    dayDates.push(
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
    );
  }

  // Fetch schedules for every park & date in parallel
  const schedulesByDay: Record<number, Partial<Record<ParkId, DayParkSchedule | null>>> = {};
  await Promise.all(
    dayDates.map(async (dateIso, idx) => {
      const entries = await Promise.all(
        resortParks.map(async (pId) => [pId, await fetchParkScheduleForDate(pId, dateIso)] as const)
      );
      schedulesByDay[idx] = Object.fromEntries(entries);
    })
  );

  const usedCounts: Partial<Record<ParkId, number>> = {};
  resortParks.forEach((p) => {
    usedCounts[p] = 0;
  });

  const results: OptimizedDayRecommendation[] = [];
  let prevPark: ParkId | null = null;

  for (let idx = 0; idx < parkDays; idx++) {
    const dateIso = dayDates[idx];
    const hId = hotelByNight?.[idx] ?? defaultHotelId;
    const hotel = HOTELS.find((h) => h.id === hId) ?? HOTELS.find((h) => h.resort === resort);
    const hasExtended = Boolean(hotel?.extendedEvening);
    const dayScheds = schedulesByDay[idx] ?? {};

    let bestPark = resortParks[idx % resortParks.length];
    let bestScore = -9999;
    let bestReason = 'Balanced park rotation';

    for (const pId of resortParks) {
      const sched = dayScheds[pId];
      let score = 0;
      const reasons: string[] = [];

      // 1. Variety across multi-day trip (strongly prefer covering every park before repeating)
      const count = usedCounts[pId] ?? 0;
      score -= count * 45;
      if (prevPark === pId && resortParks.length > 1) {
        score -= 35; // avoid consecutive same-park days
      }

      // 2. Deluxe Extended Evening Hours bonus
      if (hasExtended && sched?.extendedEvening) {
        score += 55;
        reasons.push(
          `Extended Evening Hours until ${formatMinutes(sched.extendedEvening.endMin)}`
        );
      }

      // 3. Avoid early party closes unless user plans a party / hop
      if (sched?.specialEvent && sched.closeMin <= 19 * 60) {
        score -= 22;
      } else if (sched) {
        const hoursLen = (sched.closeMin - sched.openMin) / 60;
        score += Math.round(hoursLen * 2);
        if (hoursLen >= 13) {
          reasons.push(`Full ${Math.round(hoursLen)}h operating window`);
        }
      }

      // 4. Prefer MK/DL on Day 1 if scores tie
      if (idx === 0 && (pId === 'mk' || pId === 'dl')) {
        score += 8;
        if (reasons.length === 0) reasons.push('Classic Day 1 flagship opener');
      }

      if (score > bestScore) {
        bestScore = score;
        bestPark = pId;
        bestReason = reasons.join(' • ') || 'Balanced rotation & longest hours';
      }
    }

    usedCounts[bestPark] = (usedCounts[bestPark] ?? 0) + 1;
    prevPark = bestPark;

    results.push({
      dayIndex: idx,
      dateIso,
      recommendedParkId: bestPark,
      reason: bestReason,
      schedule: dayScheds[bestPark] ?? null,
    });
  }

  return results;
}

export function getMultiPassBookingCheatSheet(
  scheduledLlRides: Attraction[],
  parkId: ParkId
): { tier1: Attraction[]; tier2: Attraction[]; isTieredWdwPark: boolean } {
  const mpRides = scheduledLlRides
    .filter((a) => a.parkId === parkId && a.llTier === 'multi')
    .sort((a, b) => (a.llPriorityRank ?? 99) - (b.llPriorityRank ?? 99));

  const isTieredWdwPark = parkId === 'mk' || parkId === 'epcot' || parkId === 'hs';
  if (isTieredWdwPark) {
    const tier1 = mpRides.filter((r) => r.llTierGroup === 1).slice(0, 1);
    const maxTier2 = tier1.length > 0 ? 2 : 3;
    const tier2 = mpRides.filter((r) => r.llTierGroup !== 1).slice(0, maxTier2);
    return {
      tier1,
      tier2,
      isTieredWdwPark: true,
    };
  }
  const limit = parkId === 'ak' ? 3 : 1;
  return {
    tier1: mpRides.slice(0, limit),
    tier2: [],
    isTieredWdwPark: false,
  };
}

function toIcsUtcStamp(dateIso: string, minutesFromMidnight: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setMinutes(minutesFromMidnight);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
}

function escapeIcsText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

export function downloadItineraryIcs(
  parkName: string,
  dateIso: string,
  items: ItineraryItem[],
  milestones: BookingMilestone[]
): void {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ParkCraft//Disney Trip Planner//EN',
    'CALSCALE:GREGORIAN',
  ];

  items.forEach((item, idx) => {
    const startStamp = toIcsUtcStamp(dateIso, item.computedStartMin);
    const endStamp = toIcsUtcStamp(dateIso, item.computedStartMin + Math.max(15, item.waitMin + item.durationMin));
    lines.push(
      'BEGIN:VEVENT',
      `UID:parkcraft-${dateIso}-${idx}@parkcraft.app`,
      `DTSTART:${startStamp}`,
      `DTEND:${endStamp}`,
      `SUMMARY:${escapeIcsText(item.title)}`,
      `LOCATION:${escapeIcsText(item.land)}`,
      `DESCRIPTION:${escapeIcsText(item.note)}`,
      'END:VEVENT'
    );
  });

  milestones.forEach((ms, idx) => {
    const dayStr = ms.targetDateIso.replace(/-/g, '');
    lines.push(
      'BEGIN:VEVENT',
      `UID:parkcraft-milestone-${idx}-${ms.targetDateIso}@parkcraft.app`,
      `DTSTART;VALUE=DATE:${dayStr}`,
      `SUMMARY:${escapeIcsText(`ParkCraft Reminder: ${ms.label}`)}`,
      `DESCRIPTION:${escapeIcsText(ms.detail)}`,
      'END:VEVENT'
    );
  });

  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ParkCraft-${parkName.replace(/\s+/g, '-')}-${dateIso}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildShareTripUrl(): string {
  try {
    const inputsRaw = localStorage.getItem('parkcraft_trip_inputs') ?? '{}';
    const calRaw = localStorage.getItem('parkcraft_saved_calendar') ?? '{}';
    const payload = JSON.stringify({
      inputs: JSON.parse(inputsRaw),
      calendar: JSON.parse(calRaw),
    });
    const bytes = new TextEncoder().encode(payload);
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    const encoded = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}?trip=${encoded}`;
  } catch {
    return window.location.href;
  }
}

export function applySharedTripFromUrl(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    const rawTrip = params.get('trip');
    if (!rawTrip) return false;
    const base64 = rawTrip.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(base64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as { inputs?: unknown; calendar?: unknown };
    if (parsed.inputs) {
      localStorage.setItem('parkcraft_trip_inputs', JSON.stringify(parsed.inputs));
    }
    if (parsed.calendar) {
      localStorage.setItem('parkcraft_saved_calendar', JSON.stringify(parsed.calendar));
    }
    params.delete('trip');
    const nextQ = params.toString();
    window.history.replaceState(
      {},
      '',
      `${window.location.pathname}${nextQ ? `?${nextQ}` : ''}${window.location.hash}`
    );
    return true;
  } catch {
    return false;
  }
}
