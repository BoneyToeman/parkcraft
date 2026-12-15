import { ATTRACTIONS, PARKS, type Attraction, type ParkId } from '../data/parks';
import type { PaceStyle } from './calculator';

export interface ItineraryItem {
  uid: string;
  kind: 'attraction' | 'meal' | 'break' | 'finale';
  title: string;
  land: string;
  attractionId?: string;
  durationMin: number;
  waitMin: number;
  indoor: boolean;
  strategyTag?: 'Rope Drop' | 'Lightning Lane' | 'Single Pass' | 'Standby' | 'Break' | 'Nighttime';
  note: string;
  done: boolean;
  swappedFrom?: string;
  computedStartMin: number; // minutes from midnight
}

export interface ItineraryConfig {
  parkId: ParkId;
  pace: PaceStyle;
  useLightningLane: boolean;
  minChildHeight: number; // 0 = no limit, or max height of youngest rider (e.g. 38 means rides > 38" excluded)
  selectedRideIds: string[];
}

function parseTimeToMin(hhmm: string): number {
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

export function generateItinerary(config: ItineraryConfig): ItineraryItem[] {
  const park = PARKS.find((p) => p.id === config.parkId)!;
  const baseOpen = parseTimeToMin(park.typicalOpen);
  const startOffset =
    config.pace === 'rope_drop' ? -15 : config.pace === 'standard' ? 45 : 120;

  // Filter park rides by height limit (if minChildHeight > 0, exclude rides requiring taller)
  const parkRides = ATTRACTIONS.filter((a) => a.parkId === config.parkId).filter((a) =>
    config.minChildHeight === 0 ? true : a.minHeightInches <= config.minChildHeight
  );

  // Selected rides sorted by ropeDropPriority
  let chosen = parkRides
    .filter((r) => config.selectedRideIds.includes(r.id))
    .sort((a, b) => a.ropeDropPriority - b.ropeDropPriority);

  if (chosen.length === 0) {
    chosen = parkRides.slice(0, 6).sort((a, b) => a.ropeDropPriority - b.ropeDropPriority);
  }

  // Build ordered sequence with lunch + afternoon break + finale
  const items: Omit<ItineraryItem, 'computedStartMin'>[] = [];

  chosen.forEach((ride, idx) => {
    const isRopeDrop = idx === 0 && config.pace === 'rope_drop';
    const useLL =
      config.useLightningLane &&
      !isRopeDrop &&
      (ride.llTier === 'multi' || ride.llTier === 'single');

    const waitMin = isRopeDrop
      ? Math.max(12, Math.round(ride.standbyWaitMin * 0.35))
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

    items.push({
      uid: `ride-${ride.id}-${idx}`,
      kind: 'attraction',
      title: ride.name,
      land: ride.land,
      attractionId: ride.id,
      durationMin: ride.durationMin,
      waitMin,
      indoor: ride.indoor,
      strategyTag,
      note: ride.tip,
      done: false,
    });

    // Insert Lunch after 3rd ride
    if (idx === 2) {
      items.push({
        uid: 'meal-lunch',
        kind: 'meal',
        title: 'Mobile Order Lunch + A/C Reset',
        land: ride.land,
        durationMin: 45,
        waitMin: 10,
        indoor: true,
        strategyTag: 'Break',
        note: 'Order 20 minutes ahead in the Disney app to skip the counter line.',
        done: false,
      });
    }

    // Insert Afternoon Break if balanced/relaxed and enough rides
    if (idx === 4 && config.pace !== 'rope_drop') {
      items.push({
        uid: 'break-afternoon',
        kind: 'break',
        title: 'Midday Snack / Indoor Cool-Down',
        land: 'Park Hub',
        durationMin: 35,
        waitMin: 5,
        indoor: true,
        strategyTag: 'Break',
        note: 'Great time to hydrate, charge phones, and stack your evening Lightning Lane.',
        done: false,
      });
    }
  });

  // Add Dinner + Nighttime Finale
  items.push({
    uid: 'meal-dinner',
    kind: 'meal',
    title: 'Quick Dinner & Evening Positioning',
    land: 'Main Hub',
    durationMin: 45,
    waitMin: 10,
    indoor: true,
    strategyTag: 'Break',
    note: 'Eat before the nighttime show rush.',
    done: false,
  });

  items.push({
    uid: 'finale-night',
    kind: 'finale',
    title: `${park.shortName} Nighttime Spectacular`,
    land: 'Central Hub / Lagoon',
    durationMin: 30,
    waitMin: 25,
    indoor: false,
    strategyTag: 'Nighttime',
    note: park.fireworksNote,
    done: false,
  });

  return recalculateTimeline(items, baseOpen + startOffset, 0);
}

export function recalculateTimeline(
  items: Omit<ItineraryItem, 'computedStartMin'>[] | ItineraryItem[],
  startMinute: number,
  delayMinutes: number
): ItineraryItem[] {
  const walkBuffer = 10;
  let cursor = startMinute + delayMinutes;

  return items.map((item) => {
    const computedStartMin = cursor;
    // If done, it doesn't push future times further than its original slot,
    // but keeping sequential flow makes "running behind" intuitive
    cursor += item.waitMin + item.durationMin + walkBuffer;
    return {
      ...item,
      computedStartMin,
    };
  });
}

export function findSwapAttraction(
  parkId: ParkId,
  currentAttractionId: string | undefined,
  existingIds: Set<string>,
  minChildHeight: number,
  requireIndoor: boolean
): Attraction | null {
  const current = ATTRACTIONS.find((a) => a.id === currentAttractionId);
  const candidates = ATTRACTIONS.filter(
    (a) =>
      a.parkId === parkId &&
      a.id !== currentAttractionId &&
      !existingIds.has(a.id) &&
      (minChildHeight === 0 || a.minHeightInches <= minChildHeight) &&
      (!requireIndoor || a.indoor)
  );

  if (current?.backupId) {
    const explicit = candidates.find((c) => c.id === current.backupId);
    if (explicit) return explicit;
  }

  // Prefer indoor or same land, then shortest wait
  candidates.sort((a, b) => {
    const aSameLand = current && a.land === current.land ? -1 : 0;
    const bSameLand = current && b.land === current.land ? -1 : 0;
    if (aSameLand !== bSameLand) return aSameLand - bSameLand;
    return a.standbyWaitMin - b.standbyWaitMin;
  });

  return candidates[0] ?? null;
}
