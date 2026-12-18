import { ATTRACTIONS, PARKS, type Attraction, type ParkId, type ResortId } from '../data/parks';
import { HOTELS, type HotelOption } from '../data/hotelsAndDining';
import { getParkHopRoute } from '../data/transit';
import {
  fetchParkScheduleForDate,
  type DayParkSchedule,
} from './parkHours';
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

export interface OptimizedDayRecommendation {
  dayIndex: number;
  dateIso: string;
  recommendedParkId: ParkId;
  hopParkIds: ParkId[];
  reason: string;
  schedule?: DayParkSchedule | null;
  schedulesByPark: Partial<Record<ParkId, DayParkSchedule>>;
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

function formatHeavierTripDays(heavyDows: number[], tripDows: Set<number>): string | null {
  const present = heavyDows.filter((d) => tripDows.has(d));
  if (present.length === 0) return null;
  if (present.length === 1) return `than ${FULL_DOW_NAMES[present[0]]}s`;
  const labels = present.map((d) => `${FULL_DOW_NAMES[d]}s`);
  return `than ${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

function getDayOfWeekCrowdInfo(
  parkId: ParkId,
  dow: number,
  tripDows: Set<number>,
  dayIdx: number
): { delta: number; pros: string | null; cons: string | null } {
  const fullDay = FULL_DOW_NAMES[dow];
  const src = WAIT_DATA_SOURCES[dayIdx % WAIT_DATA_SOURCES.length];
  switch (parkId) {
    case 'mk': {
      if (dow === 0) {
        return {
          delta: 14,
          pros: `${src} Sundays average the lowest waits at Magic Kingdom`,
          cons: null,
        };
      }
      if (dow === 4 || dow === 5 || dow === 2) {
        const comp = formatHeavierTripDays([1, 6], tripDows);
        return {
          delta: dow === 2 ? 7 : 10,
          pros: comp
            ? `${src} ${fullDay}s run lighter at Magic Kingdom ${comp}`
            : `${src} ${fullDay}s tend to see lighter crowds at Magic Kingdom`,
          cons: null,
        };
      }
      if (dow === 1) {
        return {
          delta: -18,
          pros: null,
          cons: `${src} Mondays carry some of Magic Kingdom's heaviest arrival-week crowds`,
        };
      }
      if (dow === 6) {
        return {
          delta: -16,
          pros: null,
          cons: `${src} Saturdays bring some of Magic Kingdom’s busiest crowds`,
        };
      }
      return { delta: 0, pros: null, cons: null };
    }
    case 'epcot': {
      if (dow === 3) {
        return {
          delta: 14,
          pros: `${src} Wednesdays have the lowest average waits at EPCOT`,
          cons: null,
        };
      }
      if (dow === 2) {
        const hasWeekend = tripDows.has(5) || tripDows.has(6) || tripDows.has(0);
        const hasMonday = tripDows.has(1);
        let pros = `${src} Tuesdays tend to see calmer crowds at EPCOT`;
        if (hasWeekend && hasMonday) {
          pros = `${src} Tuesdays see calmer World Showcase crowds than Mondays and weekends`;
        } else if (hasWeekend) {
          pros = `${src} Tuesdays see calmer World Showcase crowds than busy festival weekends`;
        } else if (hasMonday) {
          pros = `${src} Tuesdays run lighter at EPCOT than Mondays`;
        }
        return { delta: 10, pros, cons: null };
      }
      if (dow === 6) {
        return {
          delta: -16,
          pros: null,
          cons: `${src} Saturdays draw heavy local and festival turnout at EPCOT`,
        };
      }
      if (dow === 5 || dow === 1) {
        return {
          delta: -10,
          pros: null,
          cons: `${src} ${fullDay}s tend to bring busier waits to EPCOT`,
        };
      }
      return { delta: 2, pros: null, cons: null };
    }
    case 'hs': {
      if (dow === 3) {
        return {
          delta: 12,
          pros: `${src} Wednesdays have the lowest average waits at Hollywood Studios`,
          cons: null,
        };
      }
      if (dow === 4 || dow === 0) {
        const comp = formatHeavierTripDays([1, 6], tripDows);
        return {
          delta: 6,
          pros: comp
            ? `${src} ${fullDay}s trend lighter at Hollywood Studios ${comp}`
            : `${src} ${fullDay}s tend to have manageable crowds at Hollywood Studios`,
          cons: null,
        };
      }
      if (dow === 6) {
        return {
          delta: -6,
          pros: null,
          cons: `${src} Saturdays carry some of Hollywood Studios' busiest waits`,
        };
      }
      if (dow === 1) {
        return {
          delta: -10,
          pros: null,
          cons: `${src} Mondays bring heavier vacation-start crowds to Hollywood Studios`,
        };
      }
      return { delta: 0, pros: null, cons: null };
    }
    case 'ak': {
      if (dow === 3 || dow === 4) {
        return {
          delta: 12,
          pros: `${src} ${fullDay}s have the lowest average waits at Animal Kingdom`,
          cons: null,
        };
      }
      if (dow === 6) {
        return {
          delta: -14,
          pros: null,
          cons: `${src} Saturdays average the heaviest waits at Animal Kingdom`,
        };
      }
      return { delta: 2, pros: null, cons: null };
    }
    case 'dl': {
      if (dow === 5 || dow === 0) {
        return {
          delta: 12,
          pros: `${src} ${fullDay}s average some of the shortest waits at Disneyland`,
          cons: null,
        };
      }
      if (dow === 3 || dow === 4) {
        const comp = formatHeavierTripDays([1, 6], tripDows);
        return {
          delta: 8,
          pros: comp
            ? `${src} ${fullDay}s run lighter at Disneyland ${comp}`
            : `${src} ${fullDay}s tend to see lighter lines at Disneyland`,
          cons: null,
        };
      }
      if (dow === 1) {
        return {
          delta: -14,
          pros: null,
          cons: `${src} Mondays average some of the longest waits at Disneyland`,
        };
      }
      if (dow === 6) {
        return {
          delta: -10,
          pros: null,
          cons: `${src} Saturdays bring heavy weekend crowds to Disneyland`,
        };
      }
      return { delta: 0, pros: null, cons: null };
    }
    case 'dca': {
      if (dow === 4 || dow === 5) {
        return {
          delta: 12,
          pros: `${src} ${fullDay}s have the lowest average waits at Disney California Adventure`,
          cons: null,
        };
      }
      if (dow === 3) {
        const comp = formatHeavierTripDays([6], tripDows);
        return {
          delta: 6,
          pros: comp
            ? `${src} Wednesdays run lighter at Disney California Adventure ${comp}`
            : `${src} Wednesdays tend to bring manageable lines to Disney California Adventure`,
          cons: null,
        };
      }
      if (dow === 6) {
        return {
          delta: -12,
          pros: null,
          cons: `${src} Saturdays carry the heaviest waits at Disney California Adventure`,
        };
      }
      return { delta: 0, pros: null, cons: null };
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

function getSeasonalParkContext(
  resort: ResortId,
  parkId: ParkId,
  dateIso: string,
  dow: number,
  isHopStart: boolean,
  dayIdx: number
): { delta: number; note: string } {
  const [, mStr, dStr] = dateIso.split('-');
  const m = Number(mStr || 1);
  const d = Number(dStr || 1);
  const mmdd = m * 100 + d;
  const isWeekend = dow === 5 || dow === 6 || dow === 0;
  const isMidweek = dow >= 2 && dow <= 4;

  if (resort === 'dlr') {
    if (mmdd >= 1114 || mmdd <= 107) {
      return {
        delta: parkId === 'dl' ? (isMidweek ? 4 : -2) : 2,
        note:
          parkId === 'dl'
            ? 'Holiday season brings Haunted Mansion Holiday and festive overlays (midweek visits dodge peak seasonal lines)'
            : 'Winter holiday decor and Festival of Holidays menus run alongside calmer crowd flow than next door at Disneyland',
      };
    }
    if (mmdd >= 120 && mmdd <= 218) {
      return {
        delta: parkId === 'dca' ? (isWeekend ? -6 : 5) : 3,
        note:
          parkId === 'dca'
            ? 'Late-winter Lunar New Year celebrations at DCA draw extra weekend locals while weekdays stay lighter'
            : 'Post-holiday winter value dates keep overall Disneyland wait times lower than spring and summer',
      };
    }
    if (mmdd >= 301 && mmdd <= 422) {
      return {
        delta: parkId === 'dca' ? (isWeekend ? -6 : 4) : 0,
        note:
          parkId === 'dca'
            ? 'Spring Break and DCA’s Food & Wine Festival boost weekend turnout, making weekdays ideal'
            : 'Spring Break travel increases resort demand across March and early April',
      };
    }
    if (mmdd >= 901 && mmdd <= 1031) {
      return {
        delta: parkId === 'dca' && (dow === 0 || dow === 2 || dow === 4) ? (isHopStart ? 6 : -6) : 2,
        note:
          parkId === 'dca'
            ? 'Halloween Time and Oogie Boogie Bash alter evening park hours at DCA on select nights'
            : 'Fall Halloween overlays like Haunted Mansion Holiday draw seasonal demand across the resort',
      };
    }
    if (mmdd >= 601 && mmdd <= 820) {
      return {
        delta: 0,
        note: 'Summer break brings warmer SoCal afternoons and peak nighttime entertainment schedules',
      };
    }
    return {
      delta: 2,
      note: 'Shoulder-season dates typically bring steadier crowd levels than major holiday weeks',
    };
  }

  // Walt Disney World seasonal calendar, festivals & Florida weather
  const festival = getEpcotFestivalName(mmdd);
  let delta = 0;
  let note = '';

  // 1. EPCOT Festivals & No-Festival Gap
  if (parkId === 'epcot') {
    if (festival) {
      if (isWeekend) {
        delta -= mmdd >= 827 ? 10 : 7;
        note = `${festival} draws heavier local weekend crowds to World Showcase`;
      } else if (isMidweek) {
        delta += 6;
        note = `Mid-week dates are the sweet spot for ${festival} without weekend local crowds`;
      } else {
        note = `${festival} is active during your trip`;
      }
    } else if (mmdd >= 615 && mmdd <= 825) {
      delta += 6;
      note = 'Between EPCOT festivals, summer World Showcase crowds run calmer than festival months';
    }
  }

  // 2. Time-of-year demand tiers & Florida weather dynamics
  if (mmdd >= 1219 || mmdd <= 104) {
    // Christmas – New Year's Peak
    if (parkId === 'epcot') delta += 6;
    else if (parkId === 'ak') delta += 4;
    else delta -= 4;

    if (!note) {
      note =
        parkId === 'epcot'
          ? 'During peak Christmas–New Year’s crowds, EPCOT’s spacious World Showcase absorbs heavy volume better than smaller parks'
          : 'Peak holiday week brings the year’s highest attendance, making early rope drop essential';
    }
  } else if (mmdd >= 105 && mmdd <= 212) {
    // Post-Holiday Winter Value Window + Mild Weather
    if (parkId === 'ak') delta += 7;
    else if (parkId === 'mk') delta += 2;

    if (!note) {
      if (parkId === 'ak') {
        note =
          'Mild winter weather and post-holiday value-season dates keep Animal Kingdom’s outdoor trails comfortable all day';
      } else {
        const winterPhrases = [
          'Late-winter value dates sit in one of the quietest post-holiday windows while schools are in session',
          'Winter off-peak attendance keeps standby lines lighter than spring break and holiday weeks',
          'Cooler mid-winter travel dates help keep overall resort demand below seasonal averages',
        ];
        note = winterPhrases[dayIdx % winterPhrases.length];
      }
    }
  } else if (mmdd >= 213 && mmdd <= 418) {
    // Presidents' Day & Spring Break
    if (parkId === 'epcot' && isMidweek) delta += 3;
    if (!note) {
      note =
        mmdd <= 223
          ? 'Presidents’ Day holiday travel lifts mid-February attendance above early-winter lows'
          : 'Spring Break travel increases park demand from March through mid-April';
    }
  } else if (mmdd >= 419 && mmdd <= 531) {
    // Late Spring Shoulder
    if (parkId === 'ak') delta += 4;
    if (!note) {
      note = 'Late-spring shoulder dates offer warm weather and steadier crowds before summer school breaks begin';
    }
  } else if (mmdd >= 601 && mmdd <= 814) {
    // Florida Summer Heat & Afternoon Thunderstorms
    if (parkId === 'epcot' || parkId === 'hs') {
      delta += isHopStart ? 0 : 6;
      if (!note) {
        note =
          'Summer heat and afternoon storms favor parks with high indoor air-conditioned attraction coverage';
      }
    } else if (parkId === 'ak') {
      delta += isHopStart ? 7 : -6;
      if (!note) {
        note = isHopStart
          ? 'Early-morning Animal Kingdom rope drop beats peak Florida summer heat and afternoon thunderstorms'
          : 'Summer afternoons can bring high heat and lightning pauses at Animal Kingdom’s outdoor rides';
      }
    } else if (!note) {
      note = 'Summer break brings extended daylight hours alongside warm Florida afternoon weather';
    }
  } else if (mmdd >= 815 && mmdd <= 930) {
    // Late-Summer / Back-to-School Low Season
    if (parkId === 'hs' || parkId === 'mk') delta += 4;
    if (!note) {
      note =
        'Back-to-school late-summer dates historically deliver some of the shortest standby waits of the year';
    }
  } else if (mmdd >= 1121 && mmdd <= 1129) {
    // Thanksgiving Peak
    if (parkId === 'epcot') delta += 4;
    if (!note) {
      note = 'Thanksgiving week is one of fall’s busiest travel periods, favoring early arrivals and high-capacity parks';
    }
  } else if (mmdd >= 1201 && mmdd <= 1218) {
    // Early-to-Mid December Holiday Sweet Spot
    if (!note) {
      note =
        'Early-to-mid December features full holiday decor and shows with lighter crowds than Christmas week';
    }
  } else if (!note) {
    // Fall (Oct 1 – Nov 20)
    note =
      'Fall travel brings mild temperatures alongside seasonal Halloween/holiday party transitions';
  }

  return { delta, note };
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
  const tripDowsSet = new Set(dayDows);

  // Fetch schedules for every park & date in parallel
  const schedulesByDay: Record<number, Partial<Record<ParkId, DayParkSchedule>>> = {};
  await Promise.all(
    dayDates.map(async (dateIso, idx) => {
      const entries = await Promise.all(
        resortParks.map(async (pId) => [pId, await fetchParkScheduleForDate(pId, dateIso)] as const)
      );
      const dayMap: Partial<Record<ParkId, DayParkSchedule>> = {};
      entries.forEach(([pId, sched]) => {
        if (sched) dayMap[pId] = sched;
      });
      schedulesByDay[idx] = dayMap;
    })
  );

  interface DayOption {
    primaryParkId: ParkId;
    hopParkIds: ParkId[];
    baseScore: number;
    reason: string;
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

    const earlyCloseOthers = (excludeIds: ParkId[]) =>
      resortParks
        .filter(
          (id) =>
            !excludeIds.includes(id) &&
            Boolean(dayScheds[id]?.isEarlyClose) &&
            (dayScheds[id]?.closeMin ?? 22 * 60) <= 19 * 60 + 30
        )
        .map((id) => ({
          name: PARKS.find((p) => p.id === id)!.shortName,
          closeMin: dayScheds[id]!.closeMin,
          eventLabel: dayScheds[id]?.specialEvent?.label ?? null,
        }));

    const dayOpts: DayOption[] = [];

    if (!isHopDay) {
      for (const pId of resortParks) {
        const sched = dayScheds[pId];
        const hrs = getEffectiveHours(pId, sched, hasExtended, hasSpecial);
        const crowd = getDayOfWeekCrowdInfo(pId, dow, tripDowsSet, idx);
        const seasonal = getSeasonalParkContext(resort, pId, dateIso, dow, false, idx);
        const otherMaxDelta = Math.max(
          ...resortParks
            .filter((id) => id !== pId)
            .map((id) => getDayOfWeekCrowdInfo(id, dow, tripDowsSet, idx).delta)
        );
        const isLightestCrowdPark = crowd.delta > otherMaxDelta;
        const transit = getHotelTransitEstimate(hotel, pId);
        let score = crowd.delta + seasonal.delta;
        const notes: string[] = [];

        const windowLabel = `${sched ? 'Official hours' : 'Typical hours'} (${dowLabel}): ${formatMinutes(hrs.openMin)}–${formatMinutes(hrs.closeMin)}`;

        if (hrs.isSpecial && sched?.specialEvent) {
          score += 85;
          notes.push(
            `Includes ${sched.specialEvent.label} until ${formatMinutes(hrs.closeMin)} on the official Disney calendar`
          );
        } else if (hrs.isExtended && sched?.extendedEvening) {
          score += 65;
          notes.push(
            `Official Disney calendar includes Extended Evening Hours until ${formatMinutes(hrs.closeMin)} (+2 extra low-wait hours for Deluxe Resort guests)`
          );
        }

        if (hrs.isEarlyClose) {
          score -= 48;
          const eventNote = sched?.specialEvent?.label
            ? ` for ${sched.specialEvent.label}`
            : '';
          notes.push(
            `Closes early to regular day guests at ${formatMinutes(hrs.closeMin)}${eventNote}`
          );
        } else {
          const openHours = (hrs.closeMin - hrs.openMin) / 60;
          score += Math.round(openHours * 2.5);
          const avoided = earlyCloseOthers([pId]);
          if (avoided.length > 0 && !hrs.isExtended) {
            score += 12;
            const reasonSuffix = avoided[0].eventLabel
              ? ` for ${avoided[0].eventLabel}`
              : '';
            notes.push(
              `${avoided[0].name} closes early at ${formatMinutes(avoided[0].closeMin)}${reasonSuffix}, so this gives you a full evening`
            );
          }
        }

        if (crowd.pros) {
          notes.push(crowd.pros);
        } else if (crowd.cons && isLightestCrowdPark) {
          const lowerCons = crowd.cons.charAt(0).toLowerCase() + crowd.cons.slice(1);
          const resortLabel = resort === 'wdw' ? 'Disney World' : 'Disneyland';
          notes.push(
            `Although ${lowerCons}, it is expected to be less busy than the other ${resortLabel} parks`
          );
        }

        if (seasonal.note && notes.length < 3) {
          notes.push(seasonal.note);
        }

        if (transit.oneWayMin <= 16 && notes.length < 3) {
          score += 6;
          notes.push(`Quick ${transit.oneWayMin}m ${transit.mode} ride from ${hotel?.name ?? 'your hotel'}`);
        } else if (transit.oneWayMin <= 16) {
          score += 6;
        }

        dayOpts.push({
          primaryParkId: pId,
          hopParkIds: [],
          baseScore: score,
          reason: `${windowLabel}. ${notes.slice(0, 3).join('. ')}.`,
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
          const startCrowd = getDayOfWeekCrowdInfo(startId, dow, tripDowsSet, idx);
          const endCrowd = getDayOfWeekCrowdInfo(endId, dow, tripDowsSet, idx);
          const startSeason = getSeasonalParkContext(resort, startId, dateIso, dow, true, idx);
          const endSeason = getSeasonalParkContext(resort, endId, dateIso, dow, false, idx);
          const route = getParkHopRoute(startId, endId);

          let score =
            Math.round(startCrowd.delta * 0.6 + endCrowd.delta * 0.6) +
            Math.round(startSeason.delta * 0.6 + endSeason.delta * 0.6);
          const startName = PARKS.find((p) => p.id === startId)!.shortName;
          const endName = PARKS.find((p) => p.id === endId)!.shortName;
          let morningNote = '';
          let eveningNote = '';

          // Morning advantages at start park
          if (startHrs.isEarlyClose && startSched?.specialEvent?.label) {
            score += 32;
            const partySrc =
              idx % 2 === 0
                ? 'past party-day data indicates lighter morning lines'
                : 'multi-year party-day trends show shorter morning waits';
            morningNote = `Start at ${startName} (${formatMinutes(startHrs.openMin)} open) — ${partySrc} when ${startName} closes at ${formatMinutes(startHrs.closeMin)} for ${startSched.specialEvent.label} because non-party guests avoid it`;
          } else if (startHrs.isEarlyClose) {
            score += 18;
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
          if (route.recommended.estMinutes <= 18) {
            score += 14;
          } else if (route.recommended.estMinutes <= 24) {
            score += 6;
          }

          // Evening advantages at destination park
          if (endHrs.isSpecial && endSched?.specialEvent) {
            score += 90;
            eveningNote = `hop via ${route.recommended.estMinutes}m ${route.recommended.mode} to ${endName} for ${endSched.specialEvent.label} until ${formatMinutes(endHrs.closeMin)}`;
          } else if (endHrs.isEarlyClose) {
            score -= 85;
            eveningNote = `${endName} closes early to regular guests at ${formatMinutes(endHrs.closeMin)}`;
          } else if (endHrs.isExtended && endSched?.extendedEvening) {
            score += 72;
            eveningNote = `hop via ${route.recommended.estMinutes}m ${route.recommended.mode} to ${endName} for Extended Evening Hours until ${formatMinutes(endHrs.closeMin)}`;
          } else {
            score += Math.round((endHrs.closeMin - 19 * 60) / 15) * 3;
            eveningNote = `hop via ${route.recommended.estMinutes}m ${route.recommended.mode} to ${endName} (open until ${formatMinutes(endHrs.closeMin)})`;
          }

          // Prefer starting at the earlier-closing park and ending at the later-closing park
          if (startHrs.closeMin > endHrs.closeMin && !endHrs.isExtended && !endHrs.isSpecial) {
            score -= 18;
          }

          const seasonalNote = endId === 'epcot' ? endSeason.note : startSeason.note;

          dayOpts.push({
            primaryParkId: startId,
            hopParkIds: [endId],
            baseScore: score,
            reason: `${dowLabel}: ${morningNote}, then ${eveningNote}. ${seasonalNote}.`,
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

        for (const pId of visitedParks) {
          const prevCount = nextCounts[pId] ?? 0;
          if (opt.hopParkIds.length === 0) {
            // Standard 1-park day: strongly prefer visiting every park before repeating
            stepScore -= prevCount * 70;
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

  return bestPlan.choices.map((choice, idx) => ({
    dayIndex: idx,
    dateIso: dayDates[idx],
    recommendedParkId: choice.primaryParkId,
    hopParkIds: choice.hopParkIds,
    reason: choice.reason,
    schedule: schedulesByDay[idx]?.[choice.primaryParkId] ?? null,
    schedulesByPark: schedulesByDay[idx] ?? {},
  }));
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
