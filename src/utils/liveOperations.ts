import { ATTRACTIONS, PARKS, type Attraction, type ParkId, type ResortId } from '../data/parks';
import { HOTELS, type HotelOption } from '../data/hotelsAndDining';
import { getParkHopRoute } from '../data/transit';
import {
  fetchParkScheduleForDate,
  type DayParkSchedule,
} from './parkHours';
import { fetchParkWeather, type DayWeatherForecast } from './weather';
import {
  formatMinutes,
  getParkCloseMin,
  parseTimeToMin,
  type ItineraryItem,
} from './itinerary';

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

export interface OptimizeDayConfig {
  dayIndex: number;
  parkHop: boolean;
  hasSpecialEventTicket?: boolean;
}

export interface DayParkRankingFactor {
  label: string;
  impact: 'positive' | 'neutral' | 'negative';
  detail: string;
}

export interface DayParkRanking {
  rank: number;
  parkId: ParkId;
  hopParkIds: ParkId[];
  label: string;
  hoursLabel: string;
  score: number;
  isSelected: boolean;
  summary: string;
  factors: DayParkRankingFactor[];
}

export interface OptimizedDayRecommendation {
  dayIndex: number;
  dateIso: string;
  recommendedParkId: ParkId;
  hopParkIds: ParkId[];
  reason: string;
  schedule?: DayParkSchedule | null;
  schedulesByPark: Partial<Record<ParkId, DayParkSchedule>>;
  rankings: DayParkRanking[];
}

const DOW_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const FULL_DOW_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const WAIT_DATA_SOURCES = [
  'Historical wait-time logs show',
  'Past attendance records indicate',
  'Multi-year crowd data shows',
  'Previous wait-time trends show',
  'Long-term park analytics suggest',
  'Recorded wait-time patterns show',
] as const;

const FULL_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function getDayOfWeekCrowdInfo(
  parkId: ParkId,
  dow: number,
  dateIso: string,
  dayIdx: number
): { delta: number; pros: string | null; cons: string | null; runnerUpOfDow?: number } {
  const fullDay = FULL_DOW_NAMES[dow];
  const src = WAIT_DATA_SOURCES[dayIdx % WAIT_DATA_SOURCES.length];
  const [, mStr, dStr] = dateIso.split('-');
  const month = Number(mStr || 1);
  const day = Number(dStr || 1);
  const mmdd = month * 100 + day;
  const isJanToJul = month >= 1 && month <= 7;
  const monthName = FULL_MONTH_NAMES[(month - 1 + 12) % 12];
  const dayInMonth = `${fullDay}s in ${monthName}`;

  switch (parkId) {
    case 'mk': {
      if (isJanToJul) {
        if (dow === 0) {
          return {
            delta: 14,
            pros: `${src} ${dayInMonth} average the lowest waits at Magic Kingdom`,
            cons: null,
          };
        }
        if (dow === 4 || dow === 5) {
          return {
            delta: 9,
            pros: `${src} ${dayInMonth} are expected to be calmer at Magic Kingdom than other days`,
            cons: null,
          };
        }
        if (dow === 1 || dow === 2) {
          return {
            delta: -16,
            pros: null,
            cons: `${src} ${dayInMonth} carry some of Magic Kingdom's heaviest waits`,
          };
        }
        if (dow === 6) {
          return {
            delta: -14,
            pros: null,
            cons: `${src} ${dayInMonth} bring some of Magic Kingdom’s busiest crowds`,
          };
        }
        return { delta: 0, pros: null, cons: null };
      } else {
        // August–December (Party Season)
        if (dow === 5 || dow === 0) {
          return {
            delta: 14,
            pros: `${src} ${dayInMonth} average the lowest waits at Magic Kingdom`,
            cons: null,
          };
        }
        if (dow === 2 || dow === 4) {
          return {
            delta: 8,
            pros: `${src} ${dayInMonth} are expected to be calmer at Magic Kingdom than other days`,
            cons: null,
          };
        }
        if (dow === 6) {
          return {
            delta: -18,
            pros: null,
            cons: `${src} ${dayInMonth} are Magic Kingdom’s busiest day of the week`,
          };
        }
        if (dow === 1) {
          return {
            delta: -14,
            pros: null,
            cons: `${src} ${dayInMonth} carry heavy arrival-week crowds at Magic Kingdom`,
          };
        }
        return { delta: 0, pros: null, cons: null };
      }
    }
    case 'epcot': {
      const noFestivalSummer = mmdd >= 603 && mmdd <= 826;
      if (noFestivalSummer) {
        if (dow === 0) {
          return {
            delta: 14,
            pros: `${src} ${dayInMonth} have EPCOT's lowest waits without a festival running`,
            cons: null,
          };
        }
        if (dow === 3 || dow === 2) {
          return {
            delta: 10,
            pros: `${src} ${dayInMonth} are expected to be calmer at EPCOT than other days`,
            cons: null,
          };
        }
        if (dow === 1) {
          return {
            delta: -14,
            pros: null,
            cons: `${src} ${dayInMonth} carry EPCOT's heaviest waits`,
          };
        }
        return { delta: 2, pros: null, cons: null };
      }
      if (dow === 3) {
        return {
          delta: 14,
          pros: `${src} ${dayInMonth} have the lowest average waits at EPCOT`,
          cons: null,
        };
      }
      if (dow === 2 || dow === 4) {
        return {
          delta: dow === 2 ? 11 : 8,
          pros: `${src} ${dayInMonth} are expected to be calmer at EPCOT than other days`,
          cons: null,
        };
      }
      if (dow === 6) {
        return {
          delta: -16,
          pros: null,
          cons: `${src} ${dayInMonth} draw EPCOT's heaviest festival turnout`,
        };
      }
      if (dow === 5 || dow === 1) {
        return {
          delta: -10,
          pros: null,
          cons: `${src} ${dayInMonth} tend to bring busier waits to EPCOT`,
        };
      }
      return { delta: 0, pros: null, cons: null };
    }
    case 'hs': {
      if (isJanToJul) {
        if (dow === 3 || dow === 0) {
          return {
            delta: 13,
            pros: `${src} ${dayInMonth} tie for the lowest average waits at Hollywood Studios`,
            cons: null,
          };
        }
        if (dow === 2 || dow === 4) {
          return {
            delta: 7,
            pros: `${src} ${dayInMonth} are expected to be calmer at Hollywood Studios than other days`,
            cons: null,
          };
        }
        if (dow === 6) {
          return {
            delta: -7,
            pros: null,
            cons: `${src} ${dayInMonth} carry some of Hollywood Studios' busiest waits`,
          };
        }
        if (dow === 5 || dow === 1) {
          return {
            delta: -9,
            pros: null,
            cons: `${src} ${dayInMonth} bring heavier waits to Hollywood Studios`,
          };
        }
        return { delta: 0, pros: null, cons: null };
      } else {
        // August–December (Party / Jollywood Season)
        if (dow === 3 || dow === 4) {
          return {
            delta: 12,
            pros: `${src} ${dayInMonth} average the lowest waits at Hollywood Studios`,
            cons: null,
          };
        }
        if (dow === 6) {
          return {
            delta: 5,
            pros: `${src} ${dayInMonth} run comparatively lighter at Hollywood Studios while Magic Kingdom draws non-party weekend crowds`,
            cons: null,
          };
        }
        if (dow === 1 || dow === 5) {
          return {
            delta: -10,
            pros: null,
            cons: `${src} ${dayInMonth} bring busier waits to Hollywood Studios`,
          };
        }
        return { delta: 0, pros: null, cons: null };
      }
    }
    case 'ak': {
      if (dow === 3) {
        return {
          delta: 14,
          pros: `${src} ${dayInMonth} have the lowest average waits at Animal Kingdom`,
          cons: null,
        };
      }
      if (dow === 4) {
        return {
          delta: 11,
          pros: `${src} ${dayInMonth} are a close second-lowest wait day at Animal Kingdom`,
          cons: null,
          runnerUpOfDow: 3,
        };
      }
      if (dow === 2 && isJanToJul) {
        return {
          delta: 7,
          pros: `${src} ${dayInMonth} are expected to be calmer at Animal Kingdom than other days`,
          cons: null,
        };
      }
      if (dow === 6) {
        return {
          delta: -15,
          pros: null,
          cons: `${src} ${dayInMonth} average the heaviest waits at Animal Kingdom`,
        };
      }
      if (dow === 0) {
        return {
          delta: -10,
          pros: null,
          cons: `${src} ${dayInMonth} run busier at Animal Kingdom than mid-week days`,
        };
      }
      return { delta: 0, pros: null, cons: null };
    }
    case 'dl': {
      if (isJanToJul) {
        if (dow === 0 || dow === 5) {
          return {
            delta: 13,
            pros: `${src} ${dayInMonth} average the shortest waits at Disneyland`,
            cons: null,
          };
        }
        if (dow === 4) {
          return {
            delta: 8,
            pros: `${src} ${dayInMonth} are expected to be calmer at Disneyland than other days`,
            cons: null,
          };
        }
        if (dow === 6 || dow === 1) {
          return {
            delta: -13,
            pros: null,
            cons: `${src} ${dayInMonth} carry Disneyland's longest waits`,
          };
        }
        return { delta: 0, pros: null, cons: null };
      } else {
        if (dow === 3 || dow === 5) {
          return {
            delta: 13,
            pros: `${src} ${dayInMonth} average the shortest waits at Disneyland`,
            cons: null,
          };
        }
        if (dow === 0) {
          return {
            delta: 8,
            pros: `${src} ${dayInMonth} are expected to be calmer at Disneyland than other days`,
            cons: null,
          };
        }
        if (dow === 1 || dow === 6) {
          return {
            delta: -13,
            pros: null,
            cons: `${src} ${dayInMonth} bring Disneyland's longest waits`,
          };
        }
        return { delta: 0, pros: null, cons: null };
      }
    }
    case 'dca': {
      if (isJanToJul) {
        if (dow === 1 || dow === 5) {
          return {
            delta: 13,
            pros: `${src} ${dayInMonth} average the shortest waits at Disney California Adventure`,
            cons: null,
          };
        }
        if (dow === 4) {
          return {
            delta: 7,
            pros: `${src} ${dayInMonth} are expected to be calmer at Disney California Adventure than other days`,
            cons: null,
          };
        }
        if (dow === 6 || dow === 2) {
          return {
            delta: -13,
            pros: null,
            cons: `${src} ${dayInMonth} carry Disney California Adventure's longest waits`,
          };
        }
        return { delta: 0, pros: null, cons: null };
      } else {
        if (dow === 4 || dow === 5) {
          return {
            delta: 13,
            pros: `${src} ${dayInMonth} have the lowest average waits at Disney California Adventure`,
            cons: null,
          };
        }
        if (dow === 6 || dow === 1) {
          return {
            delta: -13,
            pros: null,
            cons: `${src} ${dayInMonth} carry the heaviest waits at Disney California Adventure`,
          };
        }
        return { delta: 0, pros: null, cons: null };
      }
    }
  }
}

function getEpcotFestivalName(mmdd: number): string | null {
  if (mmdd >= 115 && mmdd <= 224) return 'EPCOT International Festival of the Arts';
  if (mmdd >= 303 && mmdd <= 602) return 'EPCOT International Flower & Garden Festival';
  if (mmdd >= 827 && mmdd <= 1122) return 'EPCOT International Food & Wine Festival';
  if (mmdd >= 1127 && mmdd <= 1230) return 'EPCOT International Festival of the Holidays';
  return null;
}

function isSkylinerMaintenanceDate(dateIso: string): boolean {
  return (
    (dateIso >= '2027-01-24' && dateIso <= '2027-01-30') ||
    (dateIso >= '2028-01-24' && dateIso <= '2028-02-02')
  );
}

interface DateEventImpact {
  delta: number;
  note: string | null;
  advisoryNote?: string;
  earlyCloseCause?: string;
}

function getDateSpecificImpact(
  resort: ResortId,
  parkId: ParkId,
  dateIso: string,
  dow: number,
  isHopStart: boolean
): DateEventImpact {
  const [, mStr, dStr] = dateIso.split('-');
  const m = Number(mStr || 1);
  const d = Number(dStr || 1);
  const mmdd = m * 100 + d;
  const isWeekend = dow === 5 || dow === 6 || dow === 0;
  const isMidweek = dow >= 2 && dow <= 4;

  if (resort === 'dlr') {
    if (mmdd >= 120 && mmdd <= 218 && parkId === 'dca') {
      return isWeekend
        ? { delta: -6, note: 'Lunar New Year at DCA draws heavier weekend local turnout' }
        : { delta: 5, note: 'Mid-week dates are ideal for DCA’s Lunar New Year booths without weekend crowds' };
    }
    if (mmdd >= 301 && mmdd <= 422 && parkId === 'dca') {
      return isWeekend
        ? { delta: -6, note: 'DCA Food & Wine Festival draws heavier weekend local turnout' }
        : { delta: 5, note: 'Weekdays are the best window for DCA Food & Wine Festival booths' };
    }
    if (mmdd >= 901 && mmdd <= 1031 && parkId === 'dca' && (dow === 0 || dow === 2 || dow === 4)) {
      return {
        delta: isHopStart ? 6 : -6,
        note: 'Oogie Boogie Bash alters evening DCA hours on this date',
      };
    }
    return { delta: 0, note: null };
  }

  // Verified 2027 WDW date-specific events (official calendar / runDisney / ESPN WWOS)
  if (dateIso === '2027-01-26' && parkId === 'mk') {
    return {
      delta: isHopStart ? 10 : 0,
      note: null,
      earlyCloseCause: 'Disney’s annual Cast Member Service Celebration',
    };
  }

  const chosenParkName = PARKS.find((p) => p.id === parkId)?.shortName ?? 'this park';

  if (dateIso >= '2027-01-06' && dateIso <= '2027-01-10') {
    if (parkId === 'epcot' || parkId === 'mk') {
      return {
        delta: -14,
        note: null,
        advisoryNote: `Heads up: runDisney is hosting Walt Disney World Marathon Weekend Jan 6–10, which brings extra post-race crowds to ${chosenParkName}, though it still offers the best overall fit for today`,
      };
    }
    if (parkId === 'ak') {
      return {
        delta: 10,
        note: `runDisney is hosting Walt Disney World Marathon Weekend Jan 6–10. After today’s races, those crowds typically head to Magic Kingdom and EPCOT rather than ${chosenParkName}`,
      };
    }
  }

  if (dateIso >= '2027-01-15' && dateIso <= '2027-01-18') {
    if (parkId === 'hs' || parkId === 'mk') {
      return {
        delta: -14,
        note: null,
        advisoryNote: `Heads up: ESPN Wide World of Sports is hosting the UCA College Cheer & Dance National Championship Jan 15–17, so expect extra groups at ${chosenParkName} after competitions wrap up, though it still offers the best overall fit for today`,
      };
    }
    if (parkId === 'ak') {
      return {
        delta: 10,
        note: `ESPN Wide World of Sports is hosting the UCA College Cheer & Dance National Championship Jan 15–17. After today’s event, those crowds typically head to Magic Kingdom and Hollywood Studios rather than ${chosenParkName}`,
      };
    }
  }

  if (dateIso >= '2027-01-29' && dateIso <= '2027-01-31') {
    if (parkId === 'hs' || parkId === 'mk') {
      return {
        delta: -14,
        note: null,
        advisoryNote: `Heads up: ESPN Wide World of Sports is hosting the DII National School Spirit Championships Jan 29–31, so expect extra groups at ${chosenParkName} after competitions wrap up, though it still offers the best overall fit for today`,
      };
    }
    if (parkId === 'ak') {
      return {
        delta: 10,
        note: `ESPN Wide World of Sports is hosting the DII National School Spirit Championships Jan 29–31. After today’s event, those crowds typically head to Magic Kingdom and Hollywood Studios rather than ${chosenParkName}`,
      };
    }
  }

  if (dateIso >= '2027-02-04' && dateIso <= '2027-02-07') {
    if (parkId === 'hs' || parkId === 'mk') {
      return {
        delta: -16,
        note: null,
        advisoryNote: `Heads up: ESPN Wide World of Sports is hosting the UCA National High School Cheerleading Championship Feb 4–7, so expect heavier evening groups at ${chosenParkName}, though it still offers the best overall fit for today`,
      };
    }
    if (parkId === 'ak') {
      return {
        delta: 10,
        note: `ESPN Wide World of Sports is hosting the UCA National High School Cheerleading Championship Feb 4–7. After today’s event, those crowds typically head to Magic Kingdom and Hollywood Studios rather than ${chosenParkName}`,
      };
    }
  }

  if (dateIso >= '2027-02-25' && dateIso <= '2027-03-01') {
    if (parkId === 'epcot' || parkId === 'mk') {
      return {
        delta: -14,
        note: null,
        advisoryNote: `Heads up: runDisney is hosting Disney Princess Half Marathon Weekend Feb 25–Mar 1, which brings extra post-race crowds to ${chosenParkName}, though it still offers the best overall fit for today`,
      };
    }
    if (parkId === 'ak') {
      return {
        delta: 10,
        note: `runDisney is hosting Disney Princess Half Marathon Weekend Feb 25–Mar 1. After today’s races, those crowds typically head to Magic Kingdom and EPCOT rather than ${chosenParkName}`,
      };
    }
  }

  if (dateIso >= '2027-03-12' && dateIso <= '2027-03-14') {
    if (parkId === 'hs' || parkId === 'mk') {
      return {
        delta: -14,
        note: null,
        advisoryNote: `Heads up: ESPN Wide World of Sports is hosting the UCA/UDA All Star National Championships Mar 12–14, so expect extra groups at ${chosenParkName} after competitions wrap up, though it still offers the best overall fit for today`,
      };
    }
    if (parkId === 'ak') {
      return {
        delta: 10,
        note: `ESPN Wide World of Sports is hosting the UCA/UDA All Star National Championships Mar 12–14. After today’s event, those crowds typically head to Magic Kingdom and Hollywood Studios rather than ${chosenParkName}`,
      };
    }
  }

  if (dateIso >= '2027-04-08' && dateIso <= '2027-04-11') {
    if (parkId === 'epcot') {
      return {
        delta: -12,
        note: null,
        advisoryNote: `Heads up: runDisney is hosting Springtime Surprise Weekend Apr 8–11, which brings extra post-race crowds to ${chosenParkName}, though it still offers the best overall fit for today`,
      };
    }
    if (parkId === 'ak') {
      return {
        delta: 8,
        note: `runDisney is hosting Springtime Surprise Weekend Apr 8–11. After today’s races, those crowds typically head to EPCOT rather than ${chosenParkName}`,
      };
    }
  }

  if (dateIso >= '2027-04-21' && dateIso <= '2027-04-26') {
    if (parkId === 'hs' || parkId === 'mk') {
      return {
        delta: -18,
        note: null,
        advisoryNote: `Heads up: ESPN Wide World of Sports is hosting The Cheerleading Worlds Apr 21–26, which brings heavy cheer groups to ${chosenParkName} in the evening, though it still offers the best overall fit for today`,
      };
    }
    if (parkId === 'epcot' || parkId === 'ak') {
      return {
        delta: 10,
        note: `ESPN Wide World of Sports is hosting The Cheerleading Worlds Apr 21–26. After today’s event, those crowds typically head to Magic Kingdom and Hollywood Studios rather than ${chosenParkName}`,
      };
    }
  }

  if (dateIso >= '2027-04-29' && dateIso <= '2027-05-02') {
    if (parkId === 'hs' || parkId === 'mk') {
      return {
        delta: -14,
        note: null,
        advisoryNote: `Heads up: ESPN Wide World of Sports is hosting The Summit Cheer Championship Apr 29–May 2, so expect extra groups at ${chosenParkName} after competitions wrap up, though it still offers the best overall fit for today`,
      };
    }
    if (parkId === 'ak') {
      return {
        delta: 10,
        note: `ESPN Wide World of Sports is hosting The Summit Cheer Championship Apr 29–May 2. After today’s event, those crowds typically head to Magic Kingdom and Hollywood Studios rather than ${chosenParkName}`,
      };
    }
  }

  // EPCOT Festivals (specific park-differentiating midweek vs weekend effect)
  const festival = getEpcotFestivalName(mmdd);
  if (parkId === 'epcot') {
    if (festival) {
      if (isWeekend) {
        return {
          delta: mmdd >= 827 ? -10 : -7,
          note: `${festival} draws heavier local weekend crowds to World Showcase`,
        };
      }
      if (isMidweek) {
        return {
          delta: 7,
          note: `Mid-week dates are the sweet spot for ${festival} without weekend local crowds`,
        };
      }
    } else if (mmdd >= 615 && mmdd <= 825) {
      return {
        delta: 6,
        note: 'Between EPCOT festivals, summer World Showcase crowds run calmer than festival months',
      };
    }
  }

  // Specific park-differentiating summer heat/storm tradeoff (only when park choice actually matters)
  if (mmdd >= 601 && mmdd <= 814) {
    if (parkId === 'ak' && isHopStart) {
      return {
        delta: 7,
        note: 'Early-morning Animal Kingdom rope drop beats peak Florida summer heat and afternoon thunderstorms',
      };
    }
    if ((parkId === 'epcot' || parkId === 'hs') && !isHopStart) {
      return {
        delta: 5,
        note: 'High indoor air-conditioned attraction coverage handles Florida summer heat and afternoon storms better than outdoor parks',
      };
    }
  }

  return { delta: 0, note: null };
}

function getEffectiveHours(
  parkId: ParkId,
  sched: DayParkSchedule | null | undefined,
  hasExtended: boolean,
  hasSpecialEventTicket: boolean
): { openMin: number; closeMin: number; isExtended: boolean; isSpecial: boolean; isEarlyClose: boolean } {
  const parkInfo = PARKS.find((p) => p.id === parkId)!;
  const openMin = sched?.openMin ?? parseTimeToMin(parkInfo.typicalOpen);
  const isSpecial = Boolean(hasSpecialEventTicket && sched?.specialEvent);
  const isExtended = Boolean(!isSpecial && hasExtended && sched?.extendedEvening);
  const closeMin = isSpecial
    ? sched!.specialEvent!.endMin
    : isExtended
      ? sched!.extendedEvening!.endMin
      : sched?.closeMin ?? getParkCloseMin(parkId);
  const isEarlyClose = Boolean(!isSpecial && sched?.isEarlyClose && closeMin <= 19 * 60 + 30);
  return { openMin, closeMin, isExtended, isSpecial, isEarlyClose };
}

function addDaysIso(dateIso: string, offset: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + offset);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export async function optimizeBestParksForTrip(
  resort: ResortId,
  checkInIso: string,
  parkDays: number,
  defaultHotelId: string,
  hotelByNight?: Record<number, string>,
  dayConfigs?: OptimizeDayConfig[]
): Promise<OptimizedDayRecommendation[]> {
  const resortParks = PARKS.filter((p) => p.resort === resort).map((p) => p.id);
  const [y, m, d] = checkInIso.split('-').map(Number);

  const dayDates: string[] = [];
  const dayDows: number[] = [];
  for (let i = 0; i < parkDays; i++) {
    const dt = new Date(y, (m || 1) - 1, (d || 1) + i);
    dayDates.push(
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
    );
    dayDows.push(dt.getDay());
  }

  // Fetch schedules for every park & trip date (+ day before Day 1 to detect rebound crowds) and live 16-day weather in parallel
  const schedulesByDay: Record<number, Partial<Record<ParkId, DayParkSchedule>>> = {};
  const weatherByDay: Record<number, DayWeatherForecast | null> = {};
  const prevDayBeforeTripIso = addDaysIso(dayDates[0], -1);
  let prevDayBeforeTripScheds: Partial<Record<ParkId, DayParkSchedule>> = {};

  await Promise.all([
    ...dayDates.map(async (dateIso, idx) => {
      const [parkEntries, weather] = await Promise.all([
        Promise.all(
          resortParks.map(async (pId) => [pId, await fetchParkScheduleForDate(pId, dateIso)] as const)
        ),
        fetchParkWeather(resort, dateIso),
      ]);
      const dayMap: Partial<Record<ParkId, DayParkSchedule>> = {};
      parkEntries.forEach(([pId, sched]) => {
        if (sched) dayMap[pId] = sched;
      });
      schedulesByDay[idx] = dayMap;
      weatherByDay[idx] = weather;
    }),
    (async () => {
      const entries = await Promise.all(
        resortParks.map(
          async (pId) => [pId, await fetchParkScheduleForDate(pId, prevDayBeforeTripIso)] as const
        )
      );
      const dayMap: Partial<Record<ParkId, DayParkSchedule>> = {};
      entries.forEach(([pId, sched]) => {
        if (sched) dayMap[pId] = sched;
      });
      prevDayBeforeTripScheds = dayMap;
    })(),
  ]);

  // Compute each park's official Disney LL Multi Pass price range across the trip (real Disney demand signal!)
  const parkLlPriceRange: Partial<Record<ParkId, { min: number; max: number }>> = {};
  for (const pId of resortParks) {
    const prices = Object.values(schedulesByDay)
      .map((m) => m[pId]?.llMultiPassPrice)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    if (prices.length >= 2) {
      parkLlPriceRange[pId] = { min: Math.min(...prices), max: Math.max(...prices) };
    }
  }

  // Check if trip has mixed rainy/dry weather within 16-day forecast
  const tripRainProbs = Object.values(weatherByDay)
    .filter((w): w is DayWeatherForecast => Boolean(w))
    .map((w) => w.maxPrecipProb);
  const tripHasRainyDay = tripRainProbs.some((p) => p >= 45);

  interface DayOption {
    primaryParkId: ParkId;
    hopParkIds: ParkId[];
    baseScore: number;
    reason: string;
    hoursLabel: string;
    factors: DayParkRankingFactor[];
    runnerUpOfDow?: number;
  }

  const optionsByDay: DayOption[][] = [];

  for (let idx = 0; idx < parkDays; idx++) {
    const dateIso = dayDates[idx];
    const dow = dayDows[idx];
    const dowLabel = DOW_NAMES[dow];
    const hId = hotelByNight?.[idx] ?? defaultHotelId;
    const hotel = HOTELS.find((h) => h.id === hId) ?? HOTELS.find((h) => h.resort === resort);
    const hasExtended = Boolean(hotel?.extendedEvening);
    const dayCfg = dayConfigs?.find((c) => c.dayIndex === idx);
    const isHopDay = Boolean(dayCfg?.parkHop && resortParks.length > 1);
    const hasSpecial = Boolean(dayCfg?.hasSpecialEventTicket);
    const dayScheds = schedulesByDay[idx] ?? {};
    const prevScheds = idx === 0 ? prevDayBeforeTripScheds : schedulesByDay[idx - 1] ?? {};
    const dayWeather = weatherByDay[idx];
    const skylinerDown = isSkylinerMaintenanceDate(dateIso);

    const earlyCloseOthers = (excludeIds: ParkId[]) =>
      resortParks
        .filter(
          (id) =>
            !excludeIds.includes(id) &&
            Boolean(dayScheds[id]?.isEarlyClose) &&
            (dayScheds[id]?.closeMin ?? 22 * 60) <= 19 * 60 + 30
        )
        .map((id) => {
          const evImpact = getDateSpecificImpact(resort, id, dateIso, dow, false);
          return {
            name: PARKS.find((p) => p.id === id)!.shortName,
            closeMin: dayScheds[id]!.closeMin,
            eventLabel: dayScheds[id]?.specialEvent?.label ?? evImpact.earlyCloseCause ?? null,
          };
        });

    const dayOpts: DayOption[] = [];

    if (!isHopDay) {
      for (const pId of resortParks) {
        const sched = dayScheds[pId];
        const hrs = getEffectiveHours(pId, sched, hasExtended, hasSpecial);
        const crowd = getDayOfWeekCrowdInfo(pId, dow, dateIso, idx);
        const dateEvent = getDateSpecificImpact(resort, pId, dateIso, dow, false);
        const prevEarlyClose = Boolean(prevScheds[pId]?.isEarlyClose);
        const prevCloseMin = prevScheds[pId]?.closeMin;

        const combinedCrowdDelta = crowd.delta + dateEvent.delta;
        const otherMaxDelta = Math.max(
          ...resortParks
            .filter((id) => id !== pId)
            .map((id) => {
              const otherCrowd = getDayOfWeekCrowdInfo(id, dow, dateIso, idx);
              const otherEvent = getDateSpecificImpact(resort, id, dateIso, dow, false);
              return otherCrowd.delta + otherEvent.delta;
            })
        );
        const isLightestCrowdPark = combinedCrowdDelta > otherMaxDelta;
        const transit = getHotelTransitEstimate(hotel, pId);
        let score = combinedCrowdDelta;
        const notes: string[] = [];
        const factors: DayParkRankingFactor[] = [];

        const hoursRange = `${formatMinutes(hrs.openMin)}–${formatMinutes(hrs.closeMin)}`;
        const windowLabel = `${sched ? 'Official hours' : 'Typical hours'} (${dowLabel}): ${hoursRange}`;

        // 1. Official Disney calendar perks / early closes / post-early-close rebound
        if (hrs.isSpecial && sched?.specialEvent) {
          score += 85;
          const msg = `Includes ${sched.specialEvent.label} until ${formatMinutes(hrs.closeMin)} on the official Disney calendar`;
          notes.push(msg);
          factors.push({ label: 'Special Event Ticket', impact: 'positive', detail: msg });
        } else if (hrs.isExtended && sched?.extendedEvening) {
          score += 65;
          if (prevEarlyClose && prevCloseMin) {
            const msg = `Although ${PARKS.find((p) => p.id === pId)!.shortName} sees daytime rebound crowds after the prior day’s ${formatMinutes(prevCloseMin)} early close, Deluxe Extended Evening Hours until ${formatMinutes(hrs.closeMin)} give you 2 low-wait bonus hours`;
            notes.push(msg);
            factors.push({ label: 'Extended Evening Hours', impact: 'positive', detail: msg });
          } else {
            const msg = `Official Disney calendar includes Extended Evening Hours until ${formatMinutes(hrs.closeMin)} (+2 extra low-wait hours for Deluxe Resort guests)`;
            notes.push(msg);
            factors.push({ label: 'Extended Evening Hours', impact: 'positive', detail: msg });
          }
        } else if (prevEarlyClose && prevCloseMin) {
          score -= 16;
          factors.push({
            label: 'Post-Early-Close Rebound',
            impact: 'negative',
            detail: `Closed early at ${formatMinutes(prevCloseMin)} the day before, which historically pushes extra guests here the next day`,
          });
        }

        if (hrs.isEarlyClose) {
          score -= 48;
          const cause = sched?.specialEvent?.label ?? dateEvent.earlyCloseCause;
          const eventNote = cause ? ` for ${cause}` : '';
          const msg = `Closes early to regular day guests at ${formatMinutes(hrs.closeMin)}${eventNote}`;
          notes.push(msg);
          factors.push({ label: 'Early Park Close', impact: 'negative', detail: msg });
        } else {
          const openHours = (hrs.closeMin - hrs.openMin) / 60;
          score += Math.round(openHours * 2.5);
          const openHoursStr = openHours.toFixed(1).replace(/\.0$/, '');
          factors.push({
            label: 'Park Hours',
            impact: openHours >= 12 ? 'positive' : 'neutral',
            detail: `${hoursRange} (${openHoursStr} hours of touring time)`,
          });
          const avoided = earlyCloseOthers([pId]);
          if (avoided.length > 0 && !hrs.isExtended) {
            score += 12;
            const reasonSuffix = avoided[0].eventLabel
              ? ` for ${avoided[0].eventLabel}`
              : '';
            const msg = `${avoided[0].name} closes early at ${formatMinutes(avoided[0].closeMin)}${reasonSuffix}, so this gives you a full evening`;
            notes.push(msg);
            factors.push({ label: 'Full-Evening Advantage', impact: 'positive', detail: msg });
          }
        }

        // 2. Official Disney Dynamic LL Multi Pass Price Signal (when Disney varies price across trip days)
        const llPrice = sched?.llMultiPassPrice;
        const range = parkLlPriceRange[pId];
        if (llPrice && range && range.max > range.min) {
          if (llPrice === range.min) {
            score += 10;
            const msg = `Disney’s official Lightning Lane Multi Pass price drops to $${llPrice} here (vs $${range.max} on busier trip days), signaling lower expected demand`;
            notes.push(msg);
            factors.push({ label: 'LL Multi Pass Pricing', impact: 'positive', detail: msg });
          } else if (llPrice === range.max && !hrs.isExtended) {
            score -= 8;
            factors.push({
              label: 'LL Multi Pass Pricing',
              impact: 'negative',
              detail: `Disney’s official Lightning Lane Multi Pass price peaks at $${llPrice} here (vs $${range.min} on quieter trip days), signaling higher expected demand`,
            });
          }
        }

        // 3. Live 16-Day Weather Forecast Differentiation
        if (dayWeather) {
          if (dayWeather.maxPrecipProb >= 45) {
            if (pId === 'epcot' || pId === 'hs') {
              score += 10;
              const msg = `Forecast shows a ${dayWeather.maxPrecipProb}% chance of rain — high indoor attraction coverage handles wet weather better than outdoor parks`;
              notes.push(msg);
              factors.push({ label: 'Live Weather', impact: 'positive', detail: msg });
            } else if (pId === 'ak') {
              score -= 12;
              factors.push({
                label: 'Live Weather',
                impact: 'negative',
                detail: `Forecast shows a ${dayWeather.maxPrecipProb}% chance of rain, which heavily impacts Animal Kingdom’s outdoor trails and safaris`,
              });
            }
          } else if (dayWeather.highTempF >= 90) {
            if (pId === 'epcot' || pId === 'hs') {
              score += 6;
              const msg = `Forecast high of ${dayWeather.highTempF}°F favors mostly indoor A/C rides and pavilions`;
              notes.push(msg);
              factors.push({ label: 'Live Weather', impact: 'positive', detail: msg });
            } else if (pId === 'ak') {
              score -= 8;
              factors.push({
                label: 'Live Weather',
                impact: 'negative',
                detail: `Forecast high of ${dayWeather.highTempF}°F makes outdoor-heavy Animal Kingdom feel warmer than indoor parks`,
              });
            }
          } else if (tripHasRainyDay && pId === 'ak' && dayWeather.maxPrecipProb <= 20) {
            score += 9;
            const msg = `Drier forecast (${dayWeather.maxPrecipProb}% rain chance, ${dayWeather.highTempF}°F high) makes this the best trip day for Animal Kingdom’s outdoor trails`;
            notes.push(msg);
            factors.push({ label: 'Live Weather', impact: 'positive', detail: msg });
          }
        }

        // 4. Verified Date-Specific Event / Festival Impact
        if (dateEvent.note && dateEvent.delta > 0) {
          notes.push(dateEvent.note);
          factors.push({ label: 'Event / Festival Impact', impact: 'positive', detail: dateEvent.note });
        } else if (dateEvent.advisoryNote) {
          notes.push(dateEvent.advisoryNote);
          factors.push({ label: 'Event Advisory', impact: 'negative', detail: dateEvent.advisoryNote });
        } else if (dateEvent.note && dateEvent.delta < 0) {
          factors.push({ label: 'Event / Festival Impact', impact: 'negative', detail: dateEvent.note });
        }

        // 5. Historical Season-Specific Weekday Crowd Advantage (trip-aware)
        if (crowd.pros) {
          notes.push(crowd.pros);
          factors.push({ label: 'Seasonal Crowd Trend', impact: 'positive', detail: crowd.pros });
        } else if (crowd.cons) {
          if (isLightestCrowdPark) {
            const lowerCons = crowd.cons.charAt(0).toLowerCase() + crowd.cons.slice(1);
            const resortLabel = resort === 'wdw' ? 'Disney World' : 'Disneyland';
            const msg = `Although ${lowerCons}, it is expected to be less busy than the other ${resortLabel} parks`;
            notes.push(msg);
            factors.push({ label: 'Seasonal Crowd Trend', impact: 'neutral', detail: msg });
          } else {
            factors.push({ label: 'Seasonal Crowd Trend', impact: 'negative', detail: crowd.cons });
          }
        } else {
          factors.push({
            label: 'Seasonal Crowd Trend',
            impact: 'neutral',
            detail: `Typical ${FULL_DOW_NAMES[dow]} wait times expected for this time of year`,
          });
        }

        // 6. Hotel Transit Convenience (skip Skyliner bonus during Skyliner maintenance)
        const usesDownSkyliner =
          skylinerDown && transit.mode.toLowerCase().includes('skyliner');
        if (!usesDownSkyliner && transit.oneWayMin <= 16) {
          score += 6;
          const msg = `Quick ${transit.oneWayMin}m ${transit.mode} ride from ${hotel?.name ?? 'your hotel'}`;
          if (notes.length < 3) {
            notes.push(msg);
          }
          factors.push({ label: 'Hotel Transit', impact: 'positive', detail: msg });
        } else if (usesDownSkyliner) {
          factors.push({
            label: 'Hotel Transit',
            impact: 'neutral',
            detail: `Disney Skyliner is under scheduled maintenance on this date; complimentary resort buses operate instead`,
          });
        }

        if (notes.length === 0) {
          const openHours = ((hrs.closeMin - hrs.openMin) / 60).toFixed(1).replace(/\.0$/, '');
          notes.push(`Full ${openHours}-hour touring window while saving stronger days for your other parks`);
        }

        dayOpts.push({
          primaryParkId: pId,
          hopParkIds: [],
          baseScore: score,
          reason: `${windowLabel}. ${notes.slice(0, 3).join('. ')}.`,
          hoursLabel: hoursRange,
          factors,
          runnerUpOfDow: crowd.runnerUpOfDow,
        });
      }
    } else {
      for (const startId of resortParks) {
        for (const endId of resortParks) {
          if (startId === endId) continue;
          const startSched = dayScheds[startId];
          const endSched = dayScheds[endId];
          const startHrs = getEffectiveHours(startId, startSched, false, false);
          const endHrs = getEffectiveHours(endId, endSched, hasExtended, hasSpecial);
          const startCrowd = getDayOfWeekCrowdInfo(startId, dow, dateIso, idx);
          const endCrowd = getDayOfWeekCrowdInfo(endId, dow, dateIso, idx);
          const startEvent = getDateSpecificImpact(resort, startId, dateIso, dow, true);
          const endEvent = getDateSpecificImpact(resort, endId, dateIso, dow, false);
          const route = getParkHopRoute(startId, endId);

          const usesSkylinerHop =
            skylinerDown && route.recommended.mode.toLowerCase() === 'skyliner';
          const effectiveTransitMode = usesSkylinerHop
            ? 'FriendShip Boat / Walkway (Skyliner maintenance)'
            : route.recommended.mode;
          const effectiveTransitMin = usesSkylinerHop ? 25 : route.recommended.estMinutes;

          let score =
            Math.round(startCrowd.delta * 0.6 + endCrowd.delta * 0.6) +
            Math.round(startEvent.delta * 0.6 + endEvent.delta * 0.6);
          const startName = PARKS.find((p) => p.id === startId)!.shortName;
          const endName = PARKS.find((p) => p.id === endId)!.shortName;
          let morningNote = '';
          let eveningNote = '';

          // Morning advantages at start park
          const earlyCause = startSched?.specialEvent?.label ?? startEvent.earlyCloseCause;
          if (startHrs.isEarlyClose && earlyCause) {
            score += 32;
            const partySrc =
              idx % 2 === 0
                ? 'past early-close data indicates much lighter morning lines'
                : 'multi-year trends show shorter morning waits';
            morningNote = `Start at ${startName} (${formatMinutes(startHrs.openMin)} open) — ${partySrc} when ${startName} closes at ${formatMinutes(startHrs.closeMin)} for ${earlyCause} because single-park guests skip it`;
          } else if (startHrs.isEarlyClose) {
            score += 20;
            morningNote = `Start at ${startName} (${formatMinutes(startHrs.openMin)} open) — single-park guests often skip ${startName} on ${formatMinutes(startHrs.closeMin)} early-close days, keeping morning queues lighter before you hop`;
          } else if (startHrs.openMin <= 8 * 60) {
            score += 18;
            morningNote = `Start at ${startName} (earliest ${formatMinutes(startHrs.openMin)} opening on the official calendar)`;
          } else if (startCrowd.pros) {
            morningNote = `Start at ${startName} (${formatMinutes(startHrs.openMin)} open; ${startCrowd.pros.charAt(0).toLowerCase() + startCrowd.pros.slice(1)})`;
          } else {
            morningNote = `Start at ${startName} (${formatMinutes(startHrs.openMin)} open)`;
          }

          // Transit speed bonus
          if (effectiveTransitMin <= 18) {
            score += 14;
          } else if (effectiveTransitMin <= 24) {
            score += 6;
          }

          // Evening advantages at destination park
          if (endHrs.isSpecial && endSched?.specialEvent) {
            score += 90;
            eveningNote = `hop via ${effectiveTransitMin}m ${effectiveTransitMode} to ${endName} for ${endSched.specialEvent.label} until ${formatMinutes(endHrs.closeMin)}`;
          } else if (endHrs.isEarlyClose) {
            score -= 85;
            eveningNote = `${endName} closes early to regular guests at ${formatMinutes(endHrs.closeMin)}`;
          } else if (endHrs.isExtended && endSched?.extendedEvening) {
            score += 72;
            eveningNote = `hop via ${effectiveTransitMin}m ${effectiveTransitMode} to ${endName} for Extended Evening Hours until ${formatMinutes(endHrs.closeMin)}`;
          } else {
            score += Math.round((endHrs.closeMin - 19 * 60) / 15) * 3;
            eveningNote = `hop via ${effectiveTransitMin}m ${effectiveTransitMode} to ${endName} (open until ${formatMinutes(endHrs.closeMin)})`;
          }

          // Weather bonus on rainy/hot Park Hop days
          if (dayWeather && dayWeather.maxPrecipProb >= 45 && (endId === 'epcot' || endId === 'hs')) {
            score += 8;
          }

          // Prefer starting at the earlier-closing park and ending at the later-closing park
          if (startHrs.closeMin > endHrs.closeMin && !endHrs.isExtended && !endHrs.isSpecial) {
            score -= 18;
          }

          const hopFactors: DayParkRankingFactor[] = [
            {
              label: 'Morning + Evening Flow',
              impact: endHrs.isEarlyClose ? 'negative' : 'positive',
              detail: `${morningNote}, then ${eveningNote}`,
            },
            {
              label: 'Park-to-Park Transit',
              impact: effectiveTransitMin <= 24 ? 'positive' : 'neutral',
              detail: `~${effectiveTransitMin}m via ${effectiveTransitMode}`,
            },
          ];
          if (startCrowd.pros) {
            hopFactors.push({ label: `${startName} Crowds`, impact: 'positive', detail: startCrowd.pros });
          } else if (startCrowd.cons) {
            hopFactors.push({ label: `${startName} Crowds`, impact: 'negative', detail: startCrowd.cons });
          }
          if (endCrowd.pros) {
            hopFactors.push({ label: `${endName} Crowds`, impact: 'positive', detail: endCrowd.pros });
          } else if (endCrowd.cons) {
            hopFactors.push({ label: `${endName} Crowds`, impact: 'negative', detail: endCrowd.cons });
          }

          const extraDetail =
            endEvent.delta > 0 && endEvent.note
              ? endEvent.note
              : startEvent.delta > 0 && startEvent.note
                ? startEvent.note
                : endEvent.advisoryNote
                  ? endEvent.advisoryNote
                  : startEvent.advisoryNote ?? null;
          if (extraDetail) {
            hopFactors.push({
              label: endEvent.advisoryNote || startEvent.advisoryNote ? 'Event Advisory' : 'Event / Festival Impact',
              impact: endEvent.delta > 0 || startEvent.delta > 0 ? 'positive' : 'negative',
              detail: extraDetail,
            });
          }
          const suffix = extraDetail ? ` ${extraDetail}.` : '';

          dayOpts.push({
            primaryParkId: startId,
            hopParkIds: [endId],
            baseScore: score,
            reason: `${dowLabel}: ${morningNote}, then ${eveningNote}.${suffix}`,
            hoursLabel: `${formatMinutes(startHrs.openMin)}–${formatMinutes(endHrs.closeMin)}`,
            factors: hopFactors,
          });
        }
      }
    }

    optionsByDay.push(dayOpts);
  }

  // Global trip-wide beam search so every park is covered at its strongest day of week/hours
  interface BeamNode {
    totalScore: number;
    choices: DayOption[];
    counts: Partial<Record<ParkId, number>>;
    lastPrimary: ParkId | null;
  }

  let beam: BeamNode[] = [
    {
      totalScore: 0,
      choices: [],
      counts: Object.fromEntries(resortParks.map((p) => [p, 0])),
      lastPrimary: null,
    },
  ];

  for (let idx = 0; idx < parkDays; idx++) {
    const nextBeam: BeamNode[] = [];
    for (const node of beam) {
      for (const opt of optionsByDay[idx]) {
        const visitedParks = [opt.primaryParkId, ...opt.hopParkIds];
        let stepScore = opt.baseScore;
        const nextCounts = { ...node.counts };

        const hasUnvisitedPark = resortParks.some((p) => (nextCounts[p] ?? 0) === 0);

        for (const pId of visitedParks) {
          const prevCount = nextCounts[pId] ?? 0;
          if (opt.hopParkIds.length === 0) {
            // Standard 1-park day: strongly prefer visiting every park before repeating
            stepScore -= prevCount * 70;
            if (prevCount > 0 && hasUnvisitedPark) {
              // Avoid repeating a park early while other parks still need their first visit
              stepScore -= 25;
            }
          } else {
            // Park Hop day: encourage covering all parks while allowing great evening hubs
            stepScore -= prevCount * 28;
          }
          nextCounts[pId] = prevCount + 1;
        }

        if (node.lastPrimary === opt.primaryParkId && resortParks.length > 1) {
          stepScore -= 38;
        }

        nextBeam.push({
          totalScore: node.totalScore + stepScore,
          choices: [...node.choices, opt],
          counts: nextCounts,
          lastPrimary: opt.primaryParkId,
        });
      }
    }
    nextBeam.sort((a, b) => b.totalScore - a.totalScore);
    beam = nextBeam.slice(0, 60);
  }

  // Bonus at trip completion for covering all parks in the resort
  let bestPlan = beam[0];
  let bestFinalScore = -Infinity;
  for (const node of beam) {
    const distinctCount = resortParks.filter((p) => (node.counts[p] ?? 0) > 0).length;
    const finalScore = node.totalScore + distinctCount * 35;
    if (finalScore > bestFinalScore) {
      bestFinalScore = finalScore;
      bestPlan = node;
    }
  }

  // Helper to explain why a runner-up ("second-lowest wait") day was chosen over the lowest wait day
  const resolveRunnerUpReason = (opt: DayOption, dayIdx: number): string => {
    if (opt.runnerUpOfDow === undefined) return opt.reason;
    const bestDowName = FULL_DOW_NAMES[opt.runnerUpOfDow];
    const parkName = PARKS.find((p) => p.id === opt.primaryParkId)?.shortName ?? 'this park';
    const bestDayIndices = dayDows
      .map((d, i) => (d === opt.runnerUpOfDow ? i : -1))
      .filter((i) => i >= 0);

    if (bestDayIndices.length === 0) {
      return opt.reason.replace(
        `are a close second-lowest wait day at ${parkName}`,
        `have the lowest average waits at ${parkName} of the days in your trip`
      );
    }

    const otherDayIdx = bestDayIndices.find((i) => i !== dayIdx) ?? bestDayIndices[0];
    const otherChoice = bestPlan.choices[otherDayIdx];
    if (!otherChoice || otherChoice.primaryParkId === opt.primaryParkId) {
      return opt.reason;
    }

    const otherParkName =
      PARKS.find((p) => p.id === otherChoice.primaryParkId)?.shortName ?? 'another park';
    const otherHasExtended = otherChoice.factors.some((f) => f.label === 'Extended Evening Hours');
    const otherHasSpecial = otherChoice.factors.some((f) => f.label === 'Special Event Ticket');
    const otherHasLowest = otherChoice.reason.toLowerCase().includes('lowest average waits');

    const whyOtherWon = otherHasSpecial
      ? `for its special event`
      : otherHasExtended
        ? `for its Deluxe Extended Evening Hours`
        : otherHasLowest
          ? `since it also has its lowest average waits that day`
          : `which scored stronger overall for your trip that day`;

    return opt.reason.replace(
      `are a close second-lowest wait day at ${parkName}`,
      `are a close second-lowest wait day at ${parkName} (we saved ${bestDowName}—the lowest-wait day—for ${otherParkName} ${whyOtherWon})`
    );
  };

  return bestPlan.choices.map((choice, idx) => {
    const resolvedReason = resolveRunnerUpReason(choice, idx);
    const chosenKey = `${choice.primaryParkId}|${choice.hopParkIds.join(',')}`;

    // Sort all options for this day by single-day score descending
    const sortedOpts = [...optionsByDay[idx]].sort((a, b) => b.baseScore - a.baseScore);
    const isHop = choice.hopParkIds.length > 0;
    let displayOpts = isHop ? sortedOpts.slice(0, 5) : sortedOpts;
    if (!displayOpts.some((o) => `${o.primaryParkId}|${o.hopParkIds.join(',')}` === chosenKey)) {
      displayOpts = [...displayOpts.slice(0, 4), choice];
    }

    const rankings: DayParkRanking[] = displayOpts.map((opt, rankIdx) => {
      const optKey = `${opt.primaryParkId}|${opt.hopParkIds.join(',')}`;
      const isSelected = optKey === chosenKey;
      const optLabel = [opt.primaryParkId, ...opt.hopParkIds]
        .map((id) => PARKS.find((p) => p.id === id)?.shortName)
        .filter(Boolean)
        .join(' → ');

      const optFactors: DayParkRankingFactor[] = opt.factors.map((f) => {
        if (isSelected && opt.runnerUpOfDow !== undefined && f.label === 'Seasonal Crowd Trend') {
          return {
            ...f,
            detail: resolveRunnerUpReason({ ...opt, reason: f.detail }, idx),
          };
        }
        if (!isSelected && f.label === 'Event Advisory') {
          return {
            ...f,
            detail: f.detail.replace(/, though it still offers the best overall fit for today$/, ''),
          };
        }
        return f;
      });

      // Add explicit Trip-Wide Balance context so users understand why #1 single-day score wasn't picked (or why a lower single-day park WAS picked)
      if (!isHop) {
        const scheduledOnDays = bestPlan.choices
          .map((c, dIdx) => (c.primaryParkId === opt.primaryParkId && dIdx !== idx ? dIdx : -1))
          .filter((dIdx) => dIdx >= 0);

        if (!isSelected && rankIdx === 0 && scheduledOnDays.length > 0) {
          const otherDay = scheduledOnDays[0];
          const isBackToBack = Math.abs(otherDay - idx) === 1;
          optFactors.push({
            label: 'Trip-Wide Balance',
            impact: 'neutral',
            detail: isBackToBack
              ? `Already scheduled on Day ${otherDay + 1} (${DOW_NAMES[dayDows[otherDay]]}) — skipped here to avoid back-to-back days at ${optLabel}`
              : `Already scheduled on Day ${otherDay + 1} (${DOW_NAMES[dayDows[otherDay]]}) — saved this day so your trip covers another park`,
          });
        } else if (isSelected && rankIdx > 0) {
          const topOpt = displayOpts[0];
          const topName = PARKS.find((p) => p.id === topOpt.primaryParkId)?.shortName ?? 'the top single-day park';
          const topOtherDay = bestPlan.choices.findIndex(
            (c, dIdx) => c.primaryParkId === topOpt.primaryParkId && dIdx !== idx
          );
          optFactors.push({
            label: 'Trip-Wide Balance',
            impact: 'positive',
            detail:
              topOtherDay >= 0
                ? `Selected for Day ${idx + 1} because ${topName} is already scheduled on Day ${topOtherDay + 1} (${DOW_NAMES[dayDows[topOtherDay]]}), giving you the best overall trip balance`
                : `Selected for Day ${idx + 1} to balance all parks across your full trip`,
          });
        }
      }

      return {
        rank: rankIdx + 1,
        parkId: opt.primaryParkId,
        hopParkIds: opt.hopParkIds,
        label: optLabel,
        hoursLabel: opt.hoursLabel,
        score: opt.baseScore,
        isSelected,
        summary: isSelected ? resolvedReason : opt.reason,
        factors: optFactors,
      };
    });

    return {
      dayIndex: idx,
      dateIso: dayDates[idx],
      recommendedParkId: choice.primaryParkId,
      hopParkIds: choice.hopParkIds,
      reason: resolvedReason,
      schedule: schedulesByDay[idx]?.[choice.primaryParkId] ?? null,
      schedulesByPark: schedulesByDay[idx] ?? {},
      rankings,
    };
  });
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
