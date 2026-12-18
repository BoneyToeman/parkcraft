import { ATTRACTIONS, PARKS, type Attraction, type ParkId } from '../data/parks';
import { RESTAURANTS, type RestaurantOption } from '../data/hotelsAndDining';
import { getParkHopRoute } from '../data/transit';
import type { PaceStyle } from './calculator';
import { isWeatherHarshAtTime, type DayWeatherForecast } from './weather';
import {
  getSpecialEventHighlights,
  type DayParkSchedule,
} from './parkHours';
import type { LiveAttractionStatus } from './liveOperations';

export type PlanningPriority = 'balanced' | 'savings' | 'rides' | 'walking';

export interface ItineraryItem {
  uid: string;
  kind: 'attraction' | 'meal' | 'break' | 'transit' | 'finale';
  title: string;
  parkId?: ParkId;
  fromParkId?: ParkId;
  land: string;
  attractionId?: string;
  lat?: number;
  lon?: number;
  durationMin: number;
  waitMin: number;
  indoor: boolean;
  strategyTag?: 'Rope Drop' | 'Lightning Lane' | 'Single Pass' | 'Standby' | 'Break' | 'Park Hop' | 'Nighttime';
  note: string;
  done: boolean;
  swappedFrom?: string;
  computedStartMin: number; // minutes from midnight
  fixedStartMin?: number; // pinned showtime (e.g. Nighttime Spectacular)
  isLiveWait?: boolean;
  liveDown?: boolean;
  singleRiderAvailable?: boolean;
  singleRiderClosed?: boolean;
  riderSwitchPair?: string;
}

export interface ItineraryConfig {
  primaryParkId: ParkId;
  parkHop: boolean;
  hopParkIds: ParkId[];
  arrivalTimeMin: number;
  departureTimeMin?: number;
  pace: PaceStyle;
  useLightningLane: boolean;
  selectedSinglePassIds?: string[];
  minChildHeight: number;
  riderSwitchMode?: boolean;
  planningPriority?: PlanningPriority;
  middayBreakMin?: 0 | 90 | 120;
  hotelTransitMin?: number;
  hotelTransitMode?: string;
  hotelName?: string;
  liveStatuses?: Record<string, LiveAttractionStatus>;
  selectedRideIds: string[];
  selectedRestaurantIds?: string[];
  weatherForecast?: DayWeatherForecast | null;
  parkSchedules?: Partial<Record<ParkId, DayParkSchedule>>;
  hasSpecialEventTicket?: boolean;
  hasExtendedEvening?: boolean;
}

export interface GeneratedItinerary {
  items: ItineraryItem[];
  removedAttractions: string[];
}

export interface CapacityAnalysis {
  availableMinutes: number;
  standbyMinutesNeeded: number;
  llMinutesNeeded: number;
  hoursSavedWithLL: number;
  llRecommended: boolean;
  llBannerText: string;
  parkCloseMin: number;
}

export function parseTimeToMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function formatMinutes(totalMin: number): string {
  const clamped = ((totalMin % 1440) + 1440) % 1440;
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${m.toString().padStart(2, '0')} ${period}`;
}

export function formatWaitDuration(totalMin: number): string {
  const mins = Math.max(0, Math.round(totalMin));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) {
    return `${m} ${m === 1 ? 'minute' : 'minutes'}`;
  }
  if (m === 0) {
    return `${h} ${h === 1 ? 'hour' : 'hours'}`;
  }
  return `${h} ${h === 1 ? 'hour' : 'hours'} ${m} ${m === 1 ? 'minute' : 'minutes'}`;
}

export function getParkCloseMin(parkId: ParkId): number {
  if (parkId === 'ak') return 19 * 60;
  if (parkId === 'dl') return 22 * 60 + 30;
  return 21 * 60 + 30;
}

export function getNighttimeShowMin(parkId: ParkId): number {
  switch (parkId) {
    case 'ak':
      return 18 * 60 + 30;
    case 'hs':
      return 20 * 60 + 30;
    case 'dl':
      return 21 * 60 + 30;
    case 'mk':
    case 'epcot':
    case 'dca':
    default:
      return 21 * 60;
  }
}

/**
 * Dynamic time-of-day wait curve:
 * - Rope drop / < 9:30 AM: 0.35x - 0.55x
 * - 9:30 AM - 11:00 AM: 0.80x
 * - 11:00 AM - 12:30 PM: 1.00x
 * - 12:30 PM - 4:00 PM (peak): 1.15x
 * - 4:00 PM - 6:30 PM: 0.95x
 * - 6:30 PM - 8:00 PM: 0.75x
 * - >= 8:00 PM: 0.55x
 */
export function getTimeOfDayWait(
  ride: Attraction,
  clockMin: number,
  useLL: boolean,
  isRopeDrop: boolean
): number {
  if (isRopeDrop) {
    return Math.max(10, Math.round(ride.standbyWaitMin * 0.35));
  }
  if (useLL && ride.llTier !== 'standby') {
    // LL waits stay short, nudging slightly during peak midday
    const peakBump = clockMin >= 12 * 60 && clockMin <= 16 * 60 ? 3 : 0;
    return ride.llWaitMin + peakBump;
  }

  let mult = 1.0;
  if (clockMin < 9 * 60 + 30) mult = 0.55;
  else if (clockMin < 11 * 60) mult = 0.8;
  else if (clockMin < 12 * 60 + 30) mult = 1.0;
  else if (clockMin < 16 * 60) mult = 1.15;
  else if (clockMin < 18 * 60 + 30) mult = 0.95;
  else if (clockMin < 20 * 60) mult = 0.75;
  else mult = 0.55;

  return Math.max(8, Math.round((ride.standbyWaitMin * mult) / 5) * 5);
}

const ADJACENT_LANDS: Record<string, string[]> = {
  // Magic Kingdom & Disneyland shared land names merged cleanly
  Fantasyland: ['Tomorrowland', 'Liberty Square', 'Toontown', 'New Orleans Square'],
  Tomorrowland: ['Fantasyland', 'Main Hub'],
  'Liberty Square': ['Fantasyland', 'Frontierland'],
  Frontierland: ['Liberty Square', 'Adventureland', "Galaxy's Edge"],
  Adventureland: ['Frontierland', 'Liberty Square', 'New Orleans Square'],
  // EPCOT
  'World Discovery': ['World Celebration', 'World Showcase (Mexico)'],
  'World Celebration': ['World Discovery', 'The Land'],
  'The Land': ['World Celebration', 'World Showcase (France)'],
  'World Showcase (France)': ['The Land', 'World Showcase (Norway)'],
  'World Showcase (Norway)': ['World Showcase (Mexico)', 'World Showcase (France)'],
  'World Showcase (Mexico)': ['World Discovery', 'World Showcase (Norway)'],
  // Hollywood Studios & Disneyland Galaxy's Edge
  "Galaxy's Edge": ['Toy Story Land', 'Frontierland', 'New Orleans Square'],
  'Toy Story Land': ["Galaxy's Edge", 'Hollywood Blvd'],
  'Hollywood Blvd': ['Toy Story Land', 'Echo Lake', 'Sunset Blvd'],
  'Sunset Blvd': ['Hollywood Blvd', 'Echo Lake'],
  'Echo Lake': ['Hollywood Blvd', 'Sunset Blvd'],
  // Animal Kingdom
  Pandora: ['Africa'],
  Africa: ['Pandora', 'Asia'],
  Asia: ['Africa', 'Theater in the Wild'],
  'Theater in the Wild': ['Asia'],
  // Disneyland
  'New Orleans Square': ['Adventureland', 'Fantasyland', "Galaxy's Edge"],
  Toontown: ['Fantasyland'],
  // DCA
  'Cars Land': ['Avengers Campus', 'Pixar Pier'],
  'Avengers Campus': ['Cars Land', 'Hollywood Land'],
  'Pixar Pier': ['Cars Land', 'Grizzly Peak'],
  'Grizzly Peak': ['Pixar Pier', 'Hollywood Land'],
  'Hollywood Land': ['Avengers Campus', 'Grizzly Peak'],
};

function getLandWalkPenalty(fromLand: string | null, toLand: string): number {
  if (!fromLand) return 0;
  if (fromLand === toLand) return 0;
  const neighbors = ADJACENT_LANDS[fromLand] ?? [];
  if (neighbors.includes(toLand)) return 6;
  return 16; // Crossing the entire park
}

function findKidFriendlyPair(ride: Attraction, minChildHeight: number): string | undefined {
  if (minChildHeight <= 0 || ride.minHeightInches <= minChildHeight) return undefined;
  const samePark = ATTRACTIONS.filter(
    (a) =>
      a.parkId === ride.parkId &&
      a.id !== ride.id &&
      (a.minHeightInches === 0 || a.minHeightInches <= minChildHeight)
  );
  const sameLand = samePark.find((a) => a.land === ride.land);
  if (sameLand) return sameLand.name;
  const neighbors = ADJACENT_LANDS[ride.land] ?? [];
  const nearLand = samePark.find((a) => neighbors.includes(a.land));
  return nearLand?.name ?? samePark[0]?.name;
}

function getEffectiveWaitMin(
  ride: Attraction,
  clockMin: number,
  useLL: boolean,
  isRopeDrop: boolean,
  liveStatus?: LiveAttractionStatus,
  planningPriority: PlanningPriority = 'balanced'
): { waitMin: number; isLive: boolean; isDown: boolean } {
  const isDown = liveStatus?.status === 'DOWN' || liveStatus?.status === 'REFURBISHMENT';
  if (
    !isRopeDrop &&
    !useLL &&
    planningPriority === 'savings' &&
    ride.singleRider &&
    liveStatus?.singleRiderOpen !== false
  ) {
    return {
      waitMin: Math.min(20, Math.max(8, Math.round(ride.standbyWaitMin * 0.25))),
      isLive: false,
      isDown,
    };
  }
  if (
    !isRopeDrop &&
    !useLL &&
    liveStatus?.status === 'OPERATING' &&
    typeof liveStatus.standbyWaitMin === 'number'
  ) {
    return {
      waitMin: liveStatus.standbyWaitMin,
      isLive: true,
      isDown: false,
    };
  }
  return {
    waitMin: getTimeOfDayWait(ride, clockMin, useLL, isRopeDrop),
    isLive: false,
    isDown,
  };
}

/**
 * Smart ride selection combining time-of-day waits, weather, park location, planning priority, and live park status:
 * - Minimizes zig-zagging across the park (+16m penalty for far lands, +6m adjacent, 0m same land; 2x in 'walking' mode)
 * - Automatically defers attractions currently marked DOWN/REFURBISHMENT so open rides are tackled first
 */
function pickBestNextRide(
  remaining: Attraction[],
  clockMin: number,
  isFirstOfDay: boolean,
  useLL: boolean,
  weatherForecast?: DayWeatherForecast | null,
  prevLand: string | null = null,
  planningPriority: PlanningPriority = 'balanced',
  liveStatuses?: Record<string, LiveAttractionStatus>
): Attraction {
  const weatherState = isWeatherHarshAtTime(weatherForecast, clockMin);
  const walkMultiplier = planningPriority === 'walking' ? 2.1 : 1.0;

  const scoreRide = (ride: Attraction): number => {
    const walkPenalty = isFirstOfDay ? 0 : getLandWalkPenalty(prevLand, ride.land) * walkMultiplier;
    const live = liveStatuses?.[ride.id];
    const { waitMin: estWait, isDown } = getEffectiveWaitMin(
      ride,
      clockMin,
      useLL,
      isFirstOfDay,
      live,
      planningPriority
    );

    let score = walkPenalty;

    // Defer down or refurbished attractions so open rides are tackled first
    if (isDown) {
      score += 500;
    }

    // Weather adaptation: strong preference for indoor queues/rides during rain or extreme heat
    if (weatherState.harsh) {
      score += ride.indoor ? -25 : 25;
    }

    if (
      planningPriority === 'savings' &&
      !useLL &&
      ride.singleRider &&
      live?.singleRiderOpen !== false
    ) {
      score -= 14;
    }

    if (isFirstOfDay || clockMin < 11 * 60) {
      // Morning: knock out top rope-drop priorities, balanced against crossing the park
      score += ride.ropeDropPriority * (planningPriority === 'rides' ? 5 : 4);
    } else if (!useLL && clockMin >= 11 * 60 && clockMin < 16 * 60 + 30) {
      // Midday standby: prefer indoor & shorter waits + nearby lands
      score += (ride.indoor ? -18 : 14) + estWait * (planningPriority === 'rides' ? 1.05 : 0.85);
    } else {
      // Late afternoon / evening / LL: combine priority & wait time with location proximity
      score += ride.ropeDropPriority * 2.5 + estWait * (planningPriority === 'rides' ? 0.65 : 0.5);
    }

    return score;
  };

  const sorted = [...remaining].sort((a, b) => scoreRide(a) - scoreRide(b));
  return sorted[0];
}

export function analyzeDayCapacity(config: ItineraryConfig): CapacityAnalysis {
  const activeParks = config.parkHop
    ? [config.primaryParkId, ...config.hopParkIds.filter((id) => id !== config.primaryParkId)]
    : [config.primaryParkId];

  const finalParkId = activeParks[activeParks.length - 1];
  const finalSched = config.parkSchedules?.[finalParkId];
  const parkCloseMin =
    config.hasSpecialEventTicket && finalSched?.specialEvent
      ? finalSched.specialEvent.endMin
      : config.hasExtendedEvening && finalSched?.extendedEvening
        ? finalSched.extendedEvening.endMin
        : finalSched?.closeMin ?? getParkCloseMin(finalParkId);
  const effectiveEndMin = Math.min(parkCloseMin, config.departureTimeMin ?? parkCloseMin);
  const availableMinutes = Math.max(60, effectiveEndMin - config.arrivalTimeMin);

  const rides = ATTRACTIONS.filter(
    (a) =>
      activeParks.includes(a.parkId) &&
      config.selectedRideIds.includes(a.id) &&
      (config.minChildHeight === 0 ||
        config.riderSwitchMode ||
        a.minHeightInches <= config.minChildHeight)
  );

  const walkBuffer = 12;
  const breakCost =
    config.middayBreakMin && config.middayBreakMin > 0
      ? config.middayBreakMin + (config.hotelTransitMin ?? 20) * 2
      : 0;
  const mealAndBreakMin =
    (availableMinutes >= 360 ? 105 : availableMinutes >= 210 ? 50 : 0) + breakCost;
  let hopTransitMin = 0;
  for (let i = 1; i < activeParks.length; i++) {
    hopTransitMin += getParkHopRoute(activeParks[i - 1], activeParks[i]).recommended.estMinutes;
  }

  let standbyClock = config.arrivalTimeMin;
  let llClock = config.arrivalTimeMin;
  let standbyRideMin = 0;
  let llRideMin = 0;

  const openMin =
    config.parkSchedules?.[config.primaryParkId]?.openMin ??
    parseTimeToMin(PARKS.find((p) => p.id === config.primaryParkId)!.typicalOpen);

  rides.forEach((ride, idx) => {
    const isRopeDrop = idx === 0 && config.arrivalTimeMin <= openMin;
    const hasSinglePass =
      ride.llTier === 'single' && (config.selectedSinglePassIds?.includes(ride.id) ?? false);
    const live = config.liveStatuses?.[ride.id];
    const sWait = getEffectiveWaitMin(
      ride,
      standbyClock,
      hasSinglePass,
      isRopeDrop,
      live,
      config.planningPriority ?? 'balanced'
    ).waitMin;
    const lWait = getEffectiveWaitMin(
      ride,
      llClock,
      ride.llTier === 'multi' || hasSinglePass,
      isRopeDrop,
      live,
      config.planningPriority ?? 'balanced'
    ).waitMin;

    standbyRideMin += sWait + ride.durationMin + walkBuffer;
    standbyClock += sWait + ride.durationMin + walkBuffer;

    llRideMin += lWait + ride.durationMin + walkBuffer;
    llClock += lWait + ride.durationMin + walkBuffer;
  });

  const standbyMinutesNeeded = standbyRideMin + mealAndBreakMin + hopTransitMin;
  const llMinutesNeeded = llRideMin + mealAndBreakMin + hopTransitMin;
  const hoursSavedWithLL = Number(((standbyMinutesNeeded - llMinutesNeeded) / 60).toFixed(1));
  const llRecommended = standbyMinutesNeeded > availableMinutes && rides.length > 0;

  const availHrs = (availableMinutes / 60).toFixed(1);
  const standbyHrs = (standbyMinutesNeeded / 60).toFixed(1);
  const llHrs = (llMinutesNeeded / 60).toFixed(1);

  let llBannerText = '';
  if (rides.length === 0) {
    llBannerText = 'Select must-do attractions below to check if Lightning Lane is needed.';
  } else if (llRecommended) {
    llBannerText = `Standby needs ~${standbyHrs} hrs (including walking & meals), which exceeds your ${availHrs} hr window. Lightning Lane cuts this to ~${llHrs} hrs (saves ${hoursSavedWithLL} hrs) — Worth It!`;
  } else {
    llBannerText = `Your ${rides.length} selected attractions + meals & walking fit in ~${standbyHrs} hrs within your ${availHrs} hr window. Standby Only works great!`;
  }

  return {
    availableMinutes,
    standbyMinutesNeeded,
    llMinutesNeeded,
    hoursSavedWithLL,
    llRecommended,
    llBannerText,
    parkCloseMin,
  };
}

export function generateItinerary(config: ItineraryConfig): GeneratedItinerary {
  const primaryPark = PARKS.find((p) => p.id === config.primaryParkId)!;
  const activeParks = config.parkHop
    ? [config.primaryParkId, ...config.hopParkIds.filter((id) => id !== config.primaryParkId)]
    : [config.primaryParkId];

  const finalPark = PARKS.find((p) => p.id === activeParks[activeParks.length - 1])!;
  const finalSched = config.parkSchedules?.[finalPark.id];
  const hasActiveSpecialEvent = Boolean(config.hasSpecialEventTicket && finalSched?.specialEvent);
  const hasActiveExtendedEvening = Boolean(
    !hasActiveSpecialEvent && config.hasExtendedEvening && finalSched?.extendedEvening
  );
  const parkCloseMin = hasActiveSpecialEvent
    ? finalSched!.specialEvent!.endMin
    : hasActiveExtendedEvening
      ? finalSched!.extendedEvening!.endMin
      : finalSched?.closeMin ?? getParkCloseMin(finalPark.id);
  const effectiveEndMin = Math.min(parkCloseMin, config.departureTimeMin ?? parkCloseMin);
  const showStartMin = getNighttimeShowMin(finalPark.id);
  const includesExtendedNightShow =
    hasActiveExtendedEvening &&
    config.arrivalTimeMin <= showStartMin &&
    effectiveEndMin > showStartMin + 25;
  const includesNightShow =
    !hasActiveSpecialEvent &&
    !includesExtendedNightShow &&
    config.arrivalTimeMin <= showStartMin &&
    effectiveEndMin >= showStartMin + 25;
  const showPrepMin = includesNightShow ? showStartMin - 25 : effectiveEndMin;

  const pendingSpecialHighlights =
    hasActiveSpecialEvent && finalSched?.specialEvent
      ? getSpecialEventHighlights(finalPark.id, finalSched.specialEvent.label)
          .filter(
            (h) =>
              h.startMin >= config.arrivalTimeMin &&
              h.startMin + h.durationMin <= effectiveEndMin
          )
          .sort((a, b) => a.startMin - b.startMin)
      : includesExtendedNightShow
        ? [
            {
              title: `${finalPark.shortName} Nighttime Spectacular`,
              startMin: showStartMin,
              durationMin: 25,
              land: `${finalPark.shortName} • Central Hub`,
              note: `${finalPark.fireworksNote} (Showtime: ${formatMinutes(showStartMin)} — Extended Evening Hours continue afterward until ${formatMinutes(effectiveEndMin)}).`,
            },
          ]
        : [];

  const openMin =
    config.parkSchedules?.[config.primaryParkId]?.openMin ??
    parseTimeToMin(primaryPark.typicalOpen);
  const isEarlyArrival = config.arrivalTimeMin <= openMin;
  const walkBuffer = 12;

  const rawItems: Omit<ItineraryItem, 'computedStartMin'>[] = [];
  const removedAttractions: string[] = [];

  const selectedRestIds = config.selectedRestaurantIds ?? [];
  const selectedParkRestaurants = RESTAURANTS.filter(
    (r) => selectedRestIds.includes(r.id) && r.parkId && activeParks.includes(r.parkId)
  );
  const usedRestaurantIds = new Set<string>();

  const pickMealRestaurant = (
    mealType: 'lunch' | 'dinner',
    currentParkId: ParkId
  ): RestaurantOption | undefined => {
    const unused = selectedParkRestaurants.filter((r) => !usedRestaurantIds.has(r.id));
    if (mealType === 'lunch') {
      const qs =
        unused.find((r) => r.category === 'quick' && r.parkId === currentParkId) ??
        unused.find((r) => r.category === 'quick');
      if (qs) return qs;
      // If they picked multiple table-service spots for the day and no QS, use one for lunch
      const tsCount = unused.filter((r) => r.category === 'table').length;
      if (tsCount >= 2) {
        return (
          unused.find((r) => r.category === 'table' && r.parkId === currentParkId) ??
          unused.find((r) => r.category === 'table')
        );
      }
      return undefined;
    } else {
      // Dinner prefers Table Service / Character Dining first, then unused Quick Service
      const ts =
        unused.find((r) => r.category === 'table' && r.parkId === currentParkId) ??
        unused.find((r) => r.category === 'table');
      if (ts) return ts;
      return (
        unused.find((r) => r.category === 'quick' && r.parkId === currentParkId) ??
        unused.find((r) => r.category === 'quick')
      );
    }
  };

  let cursor = config.arrivalTimeMin;
  let lunchInserted = false;
  let dinnerInserted = false;
  let middayBreakInserted = false;

  // Pre-calculate ride counts per park so Park Hop splits time proportionally instead of Park 1 consuming the entire day
  const eligibleRidesByPark = activeParks.map((pId) =>
    ATTRACTIONS.filter((a) => a.parkId === pId)
      .filter((a) => config.selectedRideIds.includes(a.id))
      .filter((a) =>
        config.minChildHeight === 0 || config.riderSwitchMode
          ? true
          : a.minHeightInches <= config.minChildHeight
      )
  );
  const totalTransitMin = activeParks.reduce((sum, pId, idx) => {
    if (idx === 0) return sum;
    return sum + getParkHopRoute(activeParks[idx - 1], pId).recommended.estMinutes + walkBuffer;
  }, 0);

  activeParks.forEach((pId, parkIdx) => {
    const parkInfo = PARKS.find((p) => p.id === pId)!;
    const isLastPark = parkIdx === activeParks.length - 1;

    // Compute cutoff for this park so later parks in a Park Hop still get their fair share of the day
    let parkCutoffMin = showPrepMin;
    if (!isLastPark) {
      const remainingRidesHere = eligibleRidesByPark[parkIdx].length;
      const remainingRidesLater = eligibleRidesByPark
        .slice(parkIdx + 1)
        .reduce((sum, list) => sum + list.length, 0);
      const remainingWindow = Math.max(0, showPrepMin - cursor - totalTransitMin);
      if (remainingRidesLater > 0 && remainingRidesHere + remainingRidesLater > 0) {
        const share = remainingRidesHere / (remainingRidesHere + remainingRidesLater);
        parkCutoffMin = Math.min(showPrepMin, cursor + Math.round(remainingWindow * share));
      }
    }

    let hopUidAdded: string | null = null;
    if (parkIdx > 0) {
      const fromParkId = activeParks[parkIdx - 1];
      const route = getParkHopRoute(fromParkId, pId);
      const transitMin = route.recommended.estMinutes;
      const altText =
        route.alternatives.length > 0
          ? ` | Other options: ${route.alternatives
              .map((a) => `${a.mode} (${a.rangeLabel}) at ${a.pickupLocation}`)
              .join('; ')}.`
          : '';

      if (cursor + transitMin < parkCutoffMin) {
        hopUidAdded = `hop-${pId}-${parkIdx}`;
        rawItems.push({
          uid: hopUidAdded,
          kind: 'transit',
          title: `Park Hop to ${parkInfo.shortName} (${route.recommended.mode})`,
          parkId: pId,
          fromParkId,
          land: `${route.recommended.mode} • ${route.recommended.rangeLabel}`,
          lat: route.recommended.pickupLat,
          lon: route.recommended.pickupLon,
          durationMin: transitMin,
          waitMin: 0,
          indoor: false,
          strategyTag: 'Park Hop',
          note: `Recommended: ${route.recommended.mode} (${route.recommended.rangeLabel}). Pickup: ${route.recommended.pickupLocation}.${altText}`,
          done: false,
        });
        cursor += transitMin + walkBuffer;
      }
    }

    const remaining = [...eligibleRidesByPark[parkIdx]];

    let rideIdx = 0;
    let itemsAddedInPark = 0;
    let prevLand: string | null = null;
    while (remaining.length > 0) {
      // Insert Lunch or Dinner if we're in meal windows
      if (!lunchInserted && cursor >= 11 * 60 + 30 && cursor <= 14 * 60 + 30 && cursor + 55 < parkCutoffMin) {
        lunchInserted = true;
        const lunchPick = pickMealRestaurant('lunch', pId);
        if (lunchPick) usedRestaurantIds.add(lunchPick.id);
        const dur = lunchPick?.category === 'table' ? 60 : 45;
        rawItems.push({
          uid: 'meal-lunch',
          kind: 'meal',
          title: lunchPick ? `Lunch: ${lunchPick.name}` : 'Lunch Break + Mobile Order',
          parkId: pId,
          land: lunchPick ? lunchPick.location : parkInfo.shortName,
          durationMin: dur,
          waitMin: 10,
          indoor: true,
          strategyTag: 'Break',
          note: lunchPick
            ? `Your ${lunchPick.type} must-have — ${lunchPick.note}${lunchPick.category === 'quick' ? ' Place Mobile Order 30–45 min early before return windows fill up.' : ''}`
            : 'Place Mobile Order 30–45 min before noon in the Disney app—peak pickup windows sell out.',
          done: false,
        });
        itemsAddedInPark++;
        cursor += dur + 10 + walkBuffer;
        continue;
      }

      // Optional Hotel-Aware Midday Resort Break (1:00 PM - 3:30 PM peak heat & wait window)
      if (
        config.middayBreakMin &&
        config.middayBreakMin > 0 &&
        !middayBreakInserted &&
        cursor >= 13 * 60 &&
        cursor <= 15 * 60 + 30 &&
        cursor + config.middayBreakMin + (config.hotelTransitMin ?? 20) * 2 + 60 <= showPrepMin
      ) {
        middayBreakInserted = true;
        const oneWay = config.hotelTransitMin ?? 20;
        const totalBreakDur = config.middayBreakMin + oneWay * 2;
        const hotelLabel = config.hotelName ?? 'your Disney Resort hotel';
        const transitLabel = config.hotelTransitMode ?? 'Resort Transit';
        rawItems.push({
          uid: 'break-midday-resort',
          kind: 'break',
          title: `Midday Resort Rest (${hotelLabel})`,
          parkId: pId,
          land: `${transitLabel} (~${oneWay}m each way)`,
          durationMin: totalBreakDur,
          waitMin: 0,
          indoor: true,
          strategyTag: 'Break',
          note: `Includes ~${oneWay * 2} min round-trip (${transitLabel}) + ${config.middayBreakMin} min pool/nap recharge during peak midday crowds & heat.`,
          done: false,
        });
        itemsAddedInPark++;
        prevLand = null;
        cursor += totalBreakDur + walkBuffer;
        continue;
      }

      if (!dinnerInserted && cursor >= 17 * 60 && cursor + 55 < parkCutoffMin) {
        dinnerInserted = true;
        const dinnerPick = pickMealRestaurant('dinner', pId);
        if (dinnerPick) usedRestaurantIds.add(dinnerPick.id);
        const dur = dinnerPick?.category === 'table' ? 60 : 45;
        rawItems.push({
          uid: 'meal-dinner',
          kind: 'meal',
          title: dinnerPick ? `Dinner: ${dinnerPick.name}` : 'Dinner & Evening Reset',
          parkId: pId,
          land: dinnerPick ? dinnerPick.location : parkInfo.shortName,
          durationMin: dur,
          waitMin: 10,
          indoor: true,
          strategyTag: 'Break',
          note: dinnerPick
            ? `Your ${dinnerPick.type} must-have — ${dinnerPick.note}${dinnerPick.category === 'quick' ? ' Place Mobile Order 30 min ahead to skip evening counter queues.' : ''}`
            : 'Eat before the nighttime show rush (Mobile Order 30 min ahead).',
          done: false,
        });
        itemsAddedInPark++;
        cursor += dur + 10 + walkBuffer;
        continue;
      }

      // Insert upcoming Special Event show/fireworks if we've reached its prep window
      if (isLastPark && pendingSpecialHighlights.length > 0 && cursor >= pendingSpecialHighlights[0].startMin - 25) {
        const hl = pendingSpecialHighlights.shift()!;
        rawItems.push({
          uid: `event-hl-${hl.startMin}`,
          kind: 'finale',
          title: hl.title,
          parkId: pId,
          land: hl.land,
          durationMin: hl.durationMin,
          waitMin: 15,
          indoor: false,
          strategyTag: 'Nighttime',
          note: hl.note,
          done: false,
          fixedStartMin: hl.startMin,
        });
        itemsAddedInPark++;
        cursor = Math.max(cursor, hl.startMin + hl.durationMin + walkBuffer);
        continue;
      }

      const isRopeDrop = parkIdx === 0 && rideIdx === 0 && isEarlyArrival;
      const ride = pickBestNextRide(
        remaining,
        cursor,
        isRopeDrop,
        config.useLightningLane,
        config.weatherForecast,
        prevLand,
        config.planningPriority ?? 'balanced',
        config.liveStatuses
      );
      const removeIdx = remaining.findIndex((r) => r.id === ride.id);
      remaining.splice(removeIdx, 1);

      const singlePassSet = new Set(config.selectedSinglePassIds ?? []);
      const rideUsesSinglePass = ride.llTier === 'single' && singlePassSet.has(ride.id);
      const rideUsesMultiPass = ride.llTier === 'multi' && config.useLightningLane;
      const rideUsesLL = !isRopeDrop && (rideUsesSinglePass || rideUsesMultiPass);

      const live = config.liveStatuses?.[ride.id];
      const waitEval = getEffectiveWaitMin(
        ride,
        cursor,
        rideUsesLL,
        isRopeDrop,
        live,
        config.planningPriority ?? 'balanced'
      );
      const waitMin = waitEval.waitMin;
      const blockMin = waitMin + ride.durationMin + walkBuffer;

      // If this ride would overlap the next Special Event show, insert the show first so the ride can run after!
      if (
        isLastPark &&
        pendingSpecialHighlights.length > 0 &&
        cursor + blockMin > pendingSpecialHighlights[0].startMin - 10
      ) {
        remaining.push(ride);
        const hl = pendingSpecialHighlights.shift()!;
        rawItems.push({
          uid: `event-hl-${hl.startMin}`,
          kind: 'finale',
          title: hl.title,
          parkId: pId,
          land: hl.land,
          durationMin: hl.durationMin,
          waitMin: 15,
          indoor: false,
          strategyTag: 'Nighttime',
          note: hl.note,
          done: false,
          fixedStartMin: hl.startMin,
        });
        itemsAddedInPark++;
        cursor = Math.max(cursor, hl.startMin + hl.durationMin + walkBuffer);
        continue;
      }

      if (cursor + blockMin > parkCutoffMin) {
        removedAttractions.push(ride.name);
        continue;
      }

      const strategyTag: ItineraryItem['strategyTag'] = isRopeDrop
        ? 'Rope Drop'
        : rideUsesSinglePass
          ? 'Single Pass'
          : rideUsesMultiPass
            ? 'Lightning Lane'
            : 'Standby';

      const riderSwitchPair = config.riderSwitchMode
        ? findKidFriendlyPair(ride, config.minChildHeight)
        : undefined;

      const singleRiderClosed = Boolean(ride.singleRider && live?.singleRiderOpen === false);

      rawItems.push({
        uid: `ride-${ride.id}-${parkIdx}-${rideIdx}`,
        kind: 'attraction',
        title: ride.name,
        parkId: pId,
        land: `${parkInfo.shortName} • ${ride.land}`,
        attractionId: ride.id,
        lat: ride.lat,
        lon: ride.lon,
        durationMin: ride.durationMin,
        waitMin,
        indoor: ride.indoor,
        strategyTag,
        note: ride.tip,
        done: false,
        isLiveWait: waitEval.isLive,
        liveDown: waitEval.isDown,
        singleRiderAvailable: Boolean(ride.singleRider && !singleRiderClosed),
        singleRiderClosed,
        riderSwitchPair,
      });

      prevLand = ride.land;
      cursor += blockMin;
      rideIdx++;
      itemsAddedInPark++;
    }

    // Never leave a dangling "Park Hop to XX" with 0 activities in that park
    if (hopUidAdded && itemsAddedInPark === 0) {
      const hopIdx = rawItems.findIndex((it) => it.uid === hopUidAdded);
      if (hopIdx !== -1) {
        rawItems.splice(hopIdx, 1);
      }
    }
  });

  // If user selected a restaurant for this park but rides finished early (e.g. before 5 PM), still include Dinner!
  if (!dinnerInserted) {
    const fallbackDinner = pickMealRestaurant('dinner', finalPark.id);
    if (fallbackDinner) {
      const dur = fallbackDinner.category === 'table' ? 60 : 45;
      const dinnerStart = Math.max(cursor, 17 * 60);
      if (dinnerStart + dur + 10 <= showPrepMin) {
        usedRestaurantIds.add(fallbackDinner.id);
        rawItems.push({
          uid: 'meal-dinner',
          kind: 'meal',
          title: `Dinner: ${fallbackDinner.name}`,
          parkId: fallbackDinner.parkId ?? finalPark.id,
          land: fallbackDinner.location,
          durationMin: dur,
          waitMin: 10,
          indoor: true,
          strategyTag: 'Break',
          note: `Your ${fallbackDinner.type} must-have — ${fallbackDinner.note}`,
          done: false,
          fixedStartMin: dinnerStart <= showPrepMin - dur - 15 ? dinnerStart : undefined,
        });
        cursor = dinnerStart + dur + 10 + walkBuffer;
      }
    }
  }

  // Append any remaining Special Event shows/fireworks if rides finished earlier
  for (const hl of pendingSpecialHighlights) {
    rawItems.push({
      uid: `event-hl-${hl.startMin}`,
      kind: 'finale',
      title: hl.title,
      parkId: finalPark.id,
      land: hl.land,
      durationMin: hl.durationMin,
      waitMin: 15,
      indoor: false,
      strategyTag: 'Nighttime',
      note: hl.note,
      done: false,
      fixedStartMin: hl.startMin,
    });
    cursor = Math.max(cursor, hl.startMin + hl.durationMin + walkBuffer);
  }

  if (includesNightShow && showPrepMin - cursor >= 30) {
    rawItems.push({
      uid: 'break-evening-buffer',
      kind: 'break',
      title: 'Evening Stroll, Snacks & Spot Prep',
      parkId: finalPark.id,
      land: `${finalPark.shortName} • Main Hub`,
      durationMin: showPrepMin - cursor,
      waitMin: 0,
      indoor: false,
      strategyTag: 'Break',
      note: 'Grab a snack, browse shops, and head toward your viewing spot before the crowd builds.',
      done: false,
    });
  }

  if (includesNightShow) {
    rawItems.push({
      uid: 'finale-night',
      kind: 'finale',
      title: `${finalPark.shortName} Nighttime Spectacular`,
      parkId: finalPark.id,
      land: `${finalPark.shortName} • Central Hub`,
      durationMin: 25,
      waitMin: 25,
      indoor: false,
      strategyTag: 'Nighttime',
      note: `${finalPark.fireworksNote} (Showtime: ${formatMinutes(showStartMin)} — arrive ~25 min early).`,
      done: false,
      fixedStartMin: showStartMin,
    });
  }

  return {
    items: recalculateTimeline(
      rawItems,
      config.arrivalTimeMin,
      0,
      parkCloseMin,
      config.useLightningLane,
      config.selectedSinglePassIds ?? [],
      config.liveStatuses,
      config.planningPriority ?? 'balanced'
    ),
    removedAttractions,
  };
}

function stripSingleRiderVerbiage(tip: string): string {
  const cleaned = tip
    .replace(/\s*with(?:\s+fast)?\s+Single\s+Rider\b/gi, '')
    .split(/[.;]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !/single\s+rider/i.test(part))
    .join('; ');
  if (!cleaned) {
    return 'Use the standard standby queue for this attraction.';
  }
  const formatted = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  return /[.!?]$/.test(formatted) ? formatted : `${formatted}.`;
}

function getContextualRideNote(
  ride: Attraction,
  scheduledMin: number,
  useLL: boolean,
  isRopeDrop: boolean,
  isDown?: boolean,
  riderSwitchPair?: string,
  planningPriority: PlanningPriority = 'balanced',
  singleRiderClosed: boolean = false
): string {
  const parts: string[] = [];
  if (isDown) {
    parts.push('⚠️ Temporarily DOWN live — pushed later while you hit open rides nearby.');
  }
  parts.push(singleRiderClosed ? stripSingleRiderVerbiage(ride.tip) : ride.tip);
  if (riderSwitchPair) {
    parts.push(`Rider Switch Pairing: younger guests can ride ${riderSwitchPair} nearby while older riders go.`);
  }
  if (useLL && !isRopeDrop && ride.llTip) {
    parts.push(ride.llTip);
  } else if (isRopeDrop) {
    parts.push('Scheduled at rope drop to beat peak waits.');
  } else if (!useLL && ride.singleRider && !singleRiderClosed && planningPriority === 'savings') {
    parts.push('Estimated using Single Rider line to maximize savings without Lightning Lane.');
  } else if (!useLL && scheduledMin >= 19 * 60) {
    parts.push('Evening slot takes advantage of lighter late-day standby crowds.');
  }
  return parts.join(' ');
}

export function recalculateTimeline(
  items: Omit<ItineraryItem, 'computedStartMin'>[] | ItineraryItem[],
  startMinute: number,
  delayMinutes: number,
  _parkCloseMin: number = 21 * 60 + 30,
  useLL: boolean = false,
  selectedSinglePassIds: string[] = [],
  liveStatuses?: Record<string, LiveAttractionStatus>,
  planningPriority: PlanningPriority = 'balanced'
): ItineraryItem[] {
  const walkBuffer = 12;
  let cursor = startMinute + delayMinutes;
  const singlePassSet = new Set(selectedSinglePassIds);

  return items.map((item) => {
    if (item.fixedStartMin !== undefined) {
      const computedStartMin = item.fixedStartMin;
      cursor = item.fixedStartMin + item.durationMin + walkBuffer;
      return { ...item, computedStartMin };
    }

    const computedStartMin = cursor;
    let updatedWait = item.waitMin;
    let updatedNote = item.note;
    let updatedLiveWait = item.isLiveWait;
    let updatedLiveDown = item.liveDown;
    let updatedSrAvailable = item.singleRiderAvailable;
    let updatedSrClosed = item.singleRiderClosed;

    // Dynamically recompute wait time & contextual note for the item's clock time!
    if (item.kind === 'attraction' && item.attractionId) {
      const ride = ATTRACTIONS.find((a) => a.id === item.attractionId);
      if (ride) {
        const isRopeDrop =
          item.strategyTag === 'Rope Drop' &&
          delayMinutes === 0 &&
          computedStartMin <= startMinute + 15;
        const rideUsesLL =
          !isRopeDrop &&
          ((ride.llTier === 'multi' && useLL) ||
            (ride.llTier === 'single' && (singlePassSet.has(ride.id) || item.strategyTag === 'Single Pass')));
        const live = liveStatuses?.[ride.id];
        const srClosed = Boolean(ride.singleRider && live?.singleRiderOpen === false);
        updatedSrAvailable = Boolean(ride.singleRider && !srClosed);
        updatedSrClosed = srClosed;
        const waitEval = getEffectiveWaitMin(
          ride,
          computedStartMin,
          rideUsesLL,
          isRopeDrop,
          live,
          planningPriority
        );
        updatedWait = waitEval.waitMin;
        updatedLiveWait = waitEval.isLive;
        updatedLiveDown = waitEval.isDown;
        updatedNote = getContextualRideNote(
          ride,
          computedStartMin,
          rideUsesLL,
          isRopeDrop,
          waitEval.isDown,
          item.riderSwitchPair,
          planningPriority,
          srClosed
        );
      }
    }

    cursor += updatedWait + item.durationMin + walkBuffer;
    return {
      ...item,
      waitMin: updatedWait,
      note: updatedNote,
      isLiveWait: updatedLiveWait,
      liveDown: updatedLiveDown,
      singleRiderAvailable: updatedSrAvailable,
      singleRiderClosed: updatedSrClosed,
      computedStartMin,
    };
  });
}

export function findSwapAttraction(
  parkIds: ParkId[],
  currentAttractionId: string | undefined,
  existingIds: Set<string>,
  minChildHeight: number,
  requireIndoor: boolean
): Attraction | null {
  const current = ATTRACTIONS.find((a) => a.id === currentAttractionId);
  const candidates = ATTRACTIONS.filter(
    (a) =>
      parkIds.includes(a.parkId) &&
      a.id !== currentAttractionId &&
      !existingIds.has(a.id) &&
      (minChildHeight === 0 || a.minHeightInches <= minChildHeight) &&
      (!requireIndoor || a.indoor)
  );

  if (current?.backupId) {
    const explicit = candidates.find((c) => c.id === current.backupId);
    if (explicit) return explicit;
  }

  candidates.sort((a, b) => {
    const aSamePark = current && a.parkId === current.parkId ? -1 : 0;
    const bSamePark = current && b.parkId === current.parkId ? -1 : 0;
    if (aSamePark !== bSamePark) return aSamePark - bSamePark;
    return a.standbyWaitMin - b.standbyWaitMin;
  });

  return candidates[0] ?? null;
}
