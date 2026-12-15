import { ATTRACTIONS, PARKS, type Attraction, type ParkId } from '../data/parks';
import type { PaceStyle } from './calculator';

export interface ItineraryItem {
  uid: string;
  kind: 'attraction' | 'meal' | 'break' | 'transit' | 'finale';
  title: string;
  parkId?: ParkId;
  land: string;
  attractionId?: string;
  durationMin: number;
  waitMin: number;
  indoor: boolean;
  strategyTag?: 'Rope Drop' | 'Lightning Lane' | 'Single Pass' | 'Standby' | 'Break' | 'Park Hop' | 'Nighttime';
  note: string;
  done: boolean;
  swappedFrom?: string;
  computedStartMin: number; // minutes from midnight
  fixedStartMin?: number; // pinned showtime (e.g. Nighttime Spectacular)
}

export interface ItineraryConfig {
  primaryParkId: ParkId;
  parkHop: boolean;
  hopParkIds: ParkId[];
  arrivalTimeMin: number;
  pace: PaceStyle;
  useLightningLane: boolean;
  minChildHeight: number;
  selectedRideIds: string[];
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

export function getParkCloseMin(parkId: ParkId): number {
  if (parkId === 'ak') return 19 * 60; // 7:00 PM
  if (parkId === 'dl') return 22 * 60 + 30; // 10:30 PM
  return 21 * 60 + 30; // 9:30 PM
}

export function getNighttimeShowMin(parkId: ParkId): number {
  switch (parkId) {
    case 'ak':
      return 18 * 60 + 30; // 6:30 PM Tree of Life Awakenings
    case 'hs':
      return 20 * 60 + 30; // 8:30 PM Fantasmic!
    case 'dl':
      return 21 * 60 + 30; // 9:30 PM Fireworks
    case 'mk':
    case 'epcot':
    case 'dca':
    default:
      return 21 * 60; // 9:00 PM Happily Ever After / Luminous / World of Color
  }
}

export function analyzeDayCapacity(config: ItineraryConfig): CapacityAnalysis {
  const activeParks = config.parkHop
    ? [config.primaryParkId, ...config.hopParkIds.filter((id) => id !== config.primaryParkId)]
    : [config.primaryParkId];

  const lastPark = activeParks[activeParks.length - 1];
  const parkCloseMin = Math.max(...activeParks.map(getParkCloseMin));
  const availableMinutes = Math.max(60, parkCloseMin - config.arrivalTimeMin);

  const rides = ATTRACTIONS.filter(
    (a) =>
      activeParks.includes(a.parkId) &&
      config.selectedRideIds.includes(a.id) &&
      (config.minChildHeight === 0 || a.minHeightInches <= config.minChildHeight)
  );

  const walkBuffer = 12;
  const mealAndBreakMin = availableMinutes >= 360 ? 105 : availableMinutes >= 210 ? 50 : 0;
  const hopTransitMin =
    activeParks.length > 1
      ? (activeParks.length - 1) * (PARKS.find((p) => p.id === lastPark)?.resort === 'dlr' ? 15 : 40)
      : 0;

  let standbyRideMin = 0;
  let llRideMin = 0;

  rides.forEach((ride, idx) => {
    const isRopeDrop =
      idx === 0 &&
      config.arrivalTimeMin <= parseTimeToMin(PARKS.find((p) => p.id === config.primaryParkId)!.typicalOpen);
    const standbyWait = isRopeDrop ? Math.max(12, Math.round(ride.standbyWaitMin * 0.4)) : ride.standbyWaitMin;
    const llWait =
      !isRopeDrop && (ride.llTier === 'multi' || ride.llTier === 'single')
        ? ride.llWaitMin
        : standbyWait;

    standbyRideMin += standbyWait + ride.durationMin + walkBuffer;
    llRideMin += llWait + ride.durationMin + walkBuffer;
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
  const parkCloseMin = Math.max(...activeParks.map(getParkCloseMin));
  const showStartMin = getNighttimeShowMin(finalPark.id);
  const showPrepMin = showStartMin - 25; // arrive 25 min before showtime

  const openMin = parseTimeToMin(primaryPark.typicalOpen);
  const isEarlyArrival = config.arrivalTimeMin <= openMin;
  const walkBuffer = 12;

  const rawItems: Omit<ItineraryItem, 'computedStartMin'>[] = [];
  const removedAttractions: string[] = [];

  let cursor = config.arrivalTimeMin;
  let lunchInserted = false;
  let dinnerInserted = false;

  activeParks.forEach((pId, parkIdx) => {
    const parkInfo = PARKS.find((p) => p.id === pId)!;

    if (parkIdx > 0) {
      const transitMin = parkInfo.resort === 'dlr' ? 15 : 40;
      if (cursor + transitMin < showPrepMin) {
        rawItems.push({
          uid: `hop-${pId}-${parkIdx}`,
          kind: 'transit',
          title: `Park Hop to ${parkInfo.shortName}`,
          parkId: pId,
          land: parkInfo.resort === 'dlr' ? 'Esplanade Walk' : 'Disney Transit',
          durationMin: transitMin,
          waitMin: 0,
          indoor: false,
          strategyTag: 'Park Hop',
          note:
            parkInfo.resort === 'dlr'
              ? 'Short 5–10 min walk across the Esplanade between Disneyland & DCA.'
              : 'Allow 35–45 min for Skyliner, Monorail, or Disney Bus transfer.',
          done: false,
        });
        cursor += transitMin + walkBuffer;
      }
    }

    const parkRides = ATTRACTIONS.filter((a) => a.parkId === pId)
      .filter((a) => config.selectedRideIds.includes(a.id))
      .filter((a) => (config.minChildHeight === 0 ? true : a.minHeightInches <= config.minChildHeight))
      .sort((a, b) => a.ropeDropPriority - b.ropeDropPriority);

    parkRides.forEach((ride, idx) => {
      const isRopeDrop = parkIdx === 0 && idx === 0 && isEarlyArrival;
      const useLL =
        config.useLightningLane &&
        !isRopeDrop &&
        (ride.llTier === 'multi' || ride.llTier === 'single');

      const waitMin = isRopeDrop
        ? Math.max(12, Math.round(ride.standbyWaitMin * 0.4))
        : useLL
          ? ride.llWaitMin
          : ride.standbyWaitMin;

      const blockMin = waitMin + ride.durationMin + walkBuffer;

      // Check if we need to insert Lunch or Dinner first
      if (!lunchInserted && cursor >= 11 * 60 + 30 && cursor <= 14 * 60 + 30 && cursor + 55 < showPrepMin) {
        lunchInserted = true;
        rawItems.push({
          uid: 'meal-lunch',
          kind: 'meal',
          title: 'Lunch Break + Mobile Order',
          parkId: pId,
          land: parkInfo.shortName,
          durationMin: 45,
          waitMin: 10,
          indoor: true,
          strategyTag: 'Break',
          note: 'Order 20 minutes ahead in the Disney app to skip the counter line.',
          done: false,
        });
        cursor += 55 + walkBuffer;
      }

      if (!dinnerInserted && cursor >= 17 * 60 && cursor + 55 < showPrepMin) {
        dinnerInserted = true;
        rawItems.push({
          uid: 'meal-dinner',
          kind: 'meal',
          title: 'Dinner & Evening Reset',
          parkId: pId,
          land: parkInfo.shortName,
          durationMin: 45,
          waitMin: 10,
          indoor: true,
          strategyTag: 'Break',
          note: 'Eat before the nighttime show rush.',
          done: false,
        });
        cursor += 55 + walkBuffer;
      }

      // Check if this attraction fits before the nighttime show / park close
      if (cursor + blockMin > showPrepMin) {
        removedAttractions.push(ride.name);
        return;
      }

      const strategyTag: ItineraryItem['strategyTag'] = isRopeDrop
        ? 'Rope Drop'
        : useLL
          ? ride.llTier === 'single'
            ? 'Single Pass'
            : 'Lightning Lane'
          : 'Standby';

      rawItems.push({
        uid: `ride-${ride.id}-${parkIdx}-${idx}`,
        kind: 'attraction',
        title: ride.name,
        parkId: pId,
        land: `${parkInfo.shortName} • ${ride.land}`,
        attractionId: ride.id,
        durationMin: ride.durationMin,
        waitMin,
        indoor: ride.indoor,
        strategyTag,
        note: ride.tip,
        done: false,
      });

      cursor += blockMin;
    });
  });

  // If there is a gap > 30 min before the nighttime show prep, add an evening stroll/snack buffer
  if (showPrepMin - cursor >= 30) {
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

  // Pin Nighttime Spectacular to its actual showtime!
  if (config.arrivalTimeMin <= showStartMin) {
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
    items: recalculateTimeline(rawItems, config.arrivalTimeMin, 0, parkCloseMin),
    removedAttractions,
  };
}

export function recalculateTimeline(
  items: Omit<ItineraryItem, 'computedStartMin'>[] | ItineraryItem[],
  startMinute: number,
  delayMinutes: number,
  _parkCloseMin: number = 21 * 60 + 30
): ItineraryItem[] {
  const walkBuffer = 12;
  let cursor = startMinute + delayMinutes;

  return items.map((item) => {
    if (item.fixedStartMin !== undefined) {
      const computedStartMin = item.fixedStartMin;
      cursor = item.fixedStartMin + item.durationMin + walkBuffer;
      return { ...item, computedStartMin };
    }
    const computedStartMin = cursor;
    cursor += item.waitMin + item.durationMin + walkBuffer;
    return {
      ...item,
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
