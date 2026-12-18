import { PARKS, type ParkId } from '../data/parks';

export interface DayParkSchedule {
  dateIso: string;
  parkId: ParkId;
  openMin: number;
  closeMin: number;
  earlyEntryMin: number | null;
  specialEvent: {
    label: string;
    startMin: number;
    endMin: number;
  } | null;
  extendedEvening: {
    startMin: number;
    endMin: number;
  } | null;
  isEarlyClose: boolean;
  llMultiPassPrice?: number | null;
}

const PARK_ENTITY_IDS: Record<ParkId, string> = {
  mk: '75ea578a-adc8-4116-a54d-dccb60765ef9',
  epcot: '47f90d2c-e191-4239-a466-5892ef59a88b',
  hs: '288747d1-8b4f-4a64-867e-ea7c9b27bad8',
  ak: '1c84a229-8862-4648-9c71-378ddd2c7693',
  dl: '7340550b-c14d-4def-80bb-acdb51d49a66',
  dca: '832fcd51-ea19-4e77-85c7-75d5843b127c',
};

interface RawScheduleEntry {
  date: string;
  type: string;
  description?: string;
  openingTime: string;
  closingTime: string;
  purchases?: Array<{
    name?: string;
    price?: { amount?: number; currency?: string; formatted?: string };
  }>;
}

const monthCache = new Map<string, Record<string, DayParkSchedule>>();
const inFlightMonthCache = new Map<string, Promise<Record<string, DayParkSchedule> | null>>();

function parseIsoTimeToMin(isoTime: string, baseDateIso: string): number {
  const datePart = isoTime.slice(0, 10);
  const [hh, mm] = isoTime.slice(11, 16).split(':').map(Number);
  const baseMin = (hh || 0) * 60 + (mm || 0);
  // Handle after-midnight closing times (e.g. 00:00 or 00:30 next day)
  if (datePart > baseDateIso) {
    return baseMin + 1440;
  }
  return baseMin;
}

function getSpecialEventName(
  parkId: ParkId,
  dateIso: string,
  startMin: number,
  rawDesc?: string
): string {
  const desc = (rawDesc ?? '').trim();
  if (desc && desc.toLowerCase() !== 'special ticketed event') {
    return desc;
  }
  const month = Number(dateIso.split('-')[1] || 1);
  if (parkId === 'mk') {
    if (month === 11 || month === 12) return "Mickey's Very Merry Christmas Party";
    if (month >= 8 && month <= 10) return "Mickey's Not-So-Scary Halloween Party";
    return 'Disney After Hours at Magic Kingdom';
  }
  if (parkId === 'hs') {
    if ((month === 11 || month === 12) && startMin <= 20 * 60) {
      return 'Disney Jollywood Nights';
    }
    return 'Disney After Hours at Hollywood Studios';
  }
  if (parkId === 'epcot') {
    return 'Disney After Hours at EPCOT';
  }
  if (parkId === 'dca') {
    if (month >= 9 && month <= 10) return 'Oogie Boogie Bash';
    return 'Disneyland After Dark';
  }
  if (parkId === 'dl') {
    return 'Disneyland After Dark';
  }
  return 'Special Ticketed Event';
}

export interface SpecialEventHighlight {
  title: string;
  startMin: number;
  durationMin: number;
  land: string;
  note: string;
}

export function getSpecialEventHighlights(
  parkId: ParkId,
  eventLabel: string
): SpecialEventHighlight[] {
  const lower = eventLabel.toLowerCase();
  if (lower.includes('very merry christmas')) {
    return [
      {
        title: "Minnie's Wonderful Christmastime Fireworks",
        startMin: 22 * 60, // 10:00 PM
        durationMin: 20,
        land: 'Magic Kingdom • Central Hub',
        note: "Special event holiday fireworks hosted by Minnie Mouse (10:00 PM) — claim a Main Street / Hub spot ~20 min early.",
      },
      {
        title: "Mickey's Once Upon a Christmastime Parade",
        startMin: 20 * 60 + 30, // 8:30 PM
        durationMin: 25,
        land: 'Magic Kingdom • Main Street / Frontierland',
        note: 'First parade stepping off at 8:30 PM (second showing at 11:00 PM).',
      },
    ];
  }
  if (lower.includes('not-so-scary halloween')) {
    return [
      {
        title: "Disney's Not-So-Spooky Spectacular Fireworks",
        startMin: 22 * 60 + 15, // 10:15 PM
        durationMin: 20,
        land: 'Magic Kingdom • Central Hub',
        note: 'Halloween fireworks & castle projections hosted by Jack Skellington (10:15 PM).',
      },
      {
        title: "Mickey's Boo-To-You Halloween Parade",
        startMin: 20 * 60 + 15, // 8:15 PM
        durationMin: 25,
        land: 'Magic Kingdom • Main Street / Frontierland',
        note: 'Includes the Headless Horseman ride-through before the parade (8:15 PM; second showing 11:15 PM).',
      },
    ];
  }
  if (lower.includes('jollywood')) {
    return [
      {
        title: 'Jingle Bell, Jingle BAM! Holiday Spectacular',
        startMin: 22 * 60, // 10:00 PM
        durationMin: 20,
        land: 'Hollywood Studios • Chinese Theatre',
        note: 'Special event projections, lasers & fireworks on the Chinese Theatre (10:00 PM).',
      },
      {
        title: 'Disney Holidays in Hollywood Stage Show',
        startMin: 20 * 60 + 15, // 8:15 PM
        durationMin: 30,
        land: 'Hollywood Studios • Theater of the Stars',
        note: 'Live variety show with Kermit, Miss Piggy, Tiana & Belle.',
      },
    ];
  }
  if (lower.includes('oogie boogie')) {
    return [
      {
        title: 'Frightfully Fun Parade',
        startMin: 19 * 60 + 45, // 7:45 PM
        durationMin: 25,
        land: 'California Adventure • Performance Corridor',
        note: 'Includes Headless Horseman & Disney Villains (7:45 PM; second showing 10:00 PM).',
      },
    ];
  }
  if (parkId === 'mk' || parkId === 'hs' || parkId === 'epcot' || parkId === 'dl' || parkId === 'dca') {
    return [];
  }
  return [];
}

export async function fetchParkScheduleForDate(
  parkId: ParkId,
  dateIso: string
): Promise<DayParkSchedule | null> {
  const entityId = PARK_ENTITY_IDS[parkId];
  if (!entityId || !dateIso) return null;

  const [year, month] = dateIso.split('-');
  const cacheKey = `${parkId}-${year}-${month}`;

  if (monthCache.has(cacheKey)) {
    return monthCache.get(cacheKey)![dateIso] ?? null;
  }

  let req = inFlightMonthCache.get(cacheKey);
  if (!req) {
    req = (async () => {
      try {
        const url = `https://api.themeparks.wiki/v1/entity/${entityId}/schedule/${year}/${month}`;
        const res = await fetch(url);
        if (!res.ok) return null;
        const data = (await res.json()) as { schedule?: RawScheduleEntry[] };
        const entries = data.schedule ?? [];

        const byDate: Record<string, RawScheduleEntry[]> = {};
        for (const entry of entries) {
          if (!entry.date) continue;
          if (!byDate[entry.date]) byDate[entry.date] = [];
          byDate[entry.date].push(entry);
        }

        const parsedMonth: Record<string, DayParkSchedule> = {};
        const parkInfo = PARKS.find((p) => p.id === parkId);

        for (const [dIso, dayEntries] of Object.entries(byDate)) {
          const operating = dayEntries.find((e) => e.type === 'OPERATING');
          if (!operating) continue;

          const openMin = parseIsoTimeToMin(operating.openingTime, dIso);
          const closeMin = parseIsoTimeToMin(operating.closingTime, dIso);

          const earlyEntry = dayEntries.find(
            (e) =>
              e.type === 'TICKETED_EVENT' &&
              (e.description ?? '').toLowerCase().includes('early entry')
          );
          const earlyEntryMin = earlyEntry
            ? parseIsoTimeToMin(earlyEntry.openingTime, dIso)
            : null;

          const special = dayEntries.find(
            (e) =>
              e.type === 'TICKETED_EVENT' &&
              (e.description ?? '').toLowerCase().includes('special')
          );
          const specialStartMin = special ? parseIsoTimeToMin(special.openingTime, dIso) : 0;
          const specialEvent = special
            ? {
                label: getSpecialEventName(parkId, dIso, specialStartMin, special.description),
                startMin: specialStartMin,
                endMin: parseIsoTimeToMin(special.closingTime, dIso),
              }
            : null;

          const extended = dayEntries.find(
            (e) =>
              e.type === 'TICKETED_EVENT' &&
              (e.description ?? '').toLowerCase().includes('extended')
          );
          const extendedEvening = extended
            ? {
                startMin: parseIsoTimeToMin(extended.openingTime, dIso),
                endMin: parseIsoTimeToMin(extended.closingTime, dIso),
              }
            : null;

          const isEarlyClose = parkInfo?.id !== 'ak' && closeMin <= 19 * 60 + 30;
          const llMultiPurchase = (operating.purchases ?? []).find((p) =>
            (p.name ?? '').toLowerCase().includes('multi pass')
          );
          const llMultiPassPrice =
            typeof llMultiPurchase?.price?.amount === 'number'
              ? Math.round(llMultiPurchase.price.amount / 100)
              : null;

          parsedMonth[dIso] = {
            dateIso: dIso,
            parkId,
            openMin,
            closeMin,
            earlyEntryMin,
            specialEvent,
            extendedEvening,
            isEarlyClose,
            llMultiPassPrice,
          };
        }

        monthCache.set(cacheKey, parsedMonth);
        return parsedMonth;
      } catch {
        return null;
      } finally {
        inFlightMonthCache.delete(cacheKey);
      }
    })();
    inFlightMonthCache.set(cacheKey, req);
  }

  const parsed = await req;
  return parsed?.[dateIso] ?? null;
}
