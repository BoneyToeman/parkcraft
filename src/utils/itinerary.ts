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
  overClosing?: boolean;
}

export interface ItineraryConfig {
  primaryParkId: ParkId;
  parkHop: boolean;
  hopParkIds: ParkId[];
  arrivalTimeMin: number; // minutes from midnight, e.g. 540 = 9:00 AM
  pace: PaceStyle;
  useLightningLane: boolean;
  minChildHeight: number;
  selectedRideIds: string[];
}

export interface CapacityAnalysis {
  availableMinutes: number;
  standbyMinutesNeeded: number;
  llMinutesNeeded: number;
  hoursSavedWithLL: number;
  llRecommended: boolean;
  llBannerText: string;
  parkCloseMin: number;
  overflowCount: number;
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
  // Typical closing times: AK 7:00 PM (1140), others 9:30 PM - 10:00 PM (1290 - 1320)
  if (parkId === 'ak') return 19 * 60;
  if (parkId === 'dl') return 23 * 60;
  return 21 * 60 + 30;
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

  const walkBuffer = 12; // walking between attractions
  const mealAndBreakMin = availableMinutes >= 360 ? 105 : availableMinutes >= 210 ? 50 : 0; // lunch + dinner/snack
  const hopTransitMin =
    activeParks.length > 1
      ? (activeParks.length - 1) * (PARKS.find((p) => p.id === lastPark)?.resort === 'dlr' ? 15 : 40)
      : 0;

  let standbyRideMin = 0;
  let llRideMin = 0;

  rides.forEach((ride, idx) => {
    const isRopeDrop = idx === 0 && config.arrivalTimeMin <= parseTimeToMin(PARKS.find((p) => p.id === config.primaryParkId)!.typicalOpen);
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
    overflowCount: 0,
  };
}

export function generateItinerary(config: ItineraryConfig): ItineraryItem[] {
  const primaryPark = PARKS.find((p) => p.id === config.primaryParkId)!;
  const activeParks = config.parkHop
    ? [config.primaryParkId, ...config.hopParkIds.filter((id) => id !== config.primaryParkId)]
    : [config.primaryParkId];

  const parkCloseMin = Math.max(...activeParks.map(getParkCloseMin));
  const openMin = parseTimeToMin(primaryPark.typicalOpen);
  const isEarlyArrival = config.arrivalTimeMin <= openMin;

  const rawItems: Omit<ItineraryItem, 'computedStartMin' | 'overClosing'>[] = [];
  let lunchInserted = false;
  let dinnerInserted = false;
  let elapsedEstimate = 0;

  activeParks.forEach((pId, parkIdx) => {
    const parkInfo = PARKS.find((p) => p.id === pId)!;

    if (parkIdx > 0) {
      const transitMin = parkInfo.resort === 'dlr' ? 15 : 40;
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
      elapsedEstimate += transitMin;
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

      elapsedEstimate += waitMin + ride.durationMin + 12;

      const projectedClock = config.arrivalTimeMin + elapsedEstimate;
      if (!lunchInserted && projectedClock >= 11 * 60 + 30 && projectedClock <= 15 * 60) {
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
        elapsedEstimate += 55;
      }

      if (!dinnerInserted && projectedClock >= 17 * 60) {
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
        elapsedEstimate += 55;
      }
    });
  });

  // Add Nighttime Finale at the final park if time permits
  const finalPark = PARKS.find((p) => p.id === activeParks[activeParks.length - 1])!;
  rawItems.push({
    uid: 'finale-night',
    kind: 'finale',
    title: `${finalPark.shortName} Nighttime Spectacular`,
    parkId: finalPark.id,
    land: `${finalPark.shortName} • Central Hub`,
    durationMin: 30,
    waitMin: 20,
    indoor: false,
    strategyTag: 'Nighttime',
    note: finalPark.fireworksNote,
    done: false,
  });

  return recalculateTimeline(rawItems, config.arrivalTimeMin, 0, parkCloseMin);
}

export function recalculateTimeline(
  items: Omit<ItineraryItem, 'computedStartMin' | 'overClosing'>[] | ItineraryItem[],
  startMinute: number,
  delayMinutes: number,
  parkCloseMin: number = 21 * 60 + 30
): ItineraryItem[] {
  const walkBuffer = 12;
  let cursor = startMinute + delayMinutes;

  return items.map((item) => {
    const computedStartMin = cursor;
    const overClosing = item.kind === 'attraction' && computedStartMin > parkCloseMin;
    cursor += item.waitMin + item.durationMin + walkBuffer;
    return {
      ...item,
      computedStartMin,
      overClosing,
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
