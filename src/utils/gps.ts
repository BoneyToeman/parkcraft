import { PARKS, type ParkId } from '../data/parks';
import type { TransitOption } from '../data/transit';

export interface GpsPosition {
  lat: number;
  lon: number;
  accuracyMeters: number;
  updatedAt: number;
}

export const PARK_COORDS: Record<ParkId, { lat: number; lon: number }> = {
  mk: { lat: 28.4177, lon: -81.5812 },
  epcot: { lat: 28.3747, lon: -81.5494 },
  hs: { lat: 28.3575, lon: -81.5583 },
  ak: { lat: 28.3597, lon: -81.5913 },
  dl: { lat: 33.8121, lon: -117.919 },
  dca: { lat: 33.8062, lon: -117.9189 },
};

export function haversineMiles(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 3958.8;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistanceFeetOrMiles(miles: number): string {
  const feet = Math.round(miles * 5280);
  if (feet <= 5280) {
    return `${feet.toLocaleString()} ft`;
  }
  return `${miles.toFixed(2)} mi`;
}

export function getDistanceAndWalk(
  fromLat: number,
  fromLon: number,
  toLat: number,
  toLon: number
): {
  feet: number;
  miles: number;
  distanceLabel: string;
  walkMin: number;
  walkLabel: string;
  summaryLabel: string;
} {
  const miles = haversineMiles(fromLat, fromLon, toLat, toLon);
  const feet = Math.round(miles * 5280);
  const distanceLabel = formatDistanceFeetOrMiles(miles);
  const walkMin = Math.max(1, Math.round((miles / 3) * 60));
  const walkLabel = `${walkMin} ${walkMin === 1 ? 'minute' : 'minutes'} walk`;
  return {
    feet,
    miles,
    distanceLabel,
    walkMin,
    walkLabel,
    summaryLabel: `${distanceLabel} (${walkLabel})`,
  };
}

export interface RankedTransitOption extends TransitOption {
  feet: number;
  distanceLabel: string;
  walkMin: number;
  walkLabel: string;
  summaryLabel: string;
}

export function getRankedTransitOptions(
  fromLat: number,
  fromLon: number,
  options: TransitOption[]
): RankedTransitOption[] {
  return options
    .map((opt) => {
      const dist = getDistanceAndWalk(fromLat, fromLon, opt.pickupLat, opt.pickupLon);
      return {
        ...opt,
        feet: dist.feet,
        distanceLabel: dist.distanceLabel,
        walkMin: dist.walkMin,
        walkLabel: dist.walkLabel,
        summaryLabel: dist.summaryLabel,
      };
    })
    .sort((a, b) => a.feet - b.feet);
}

export function getCompassDirection(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): { degrees: number; cardinal: string } {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  const degrees = (toDeg(Math.atan2(y, x)) + 360) % 360;
  const dirs = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
  const cardinal = dirs[Math.round(degrees / 45) % 8];
  return { degrees: Math.round(degrees), cardinal };
}

export function getTargetNavigationInfo(
  pos: GpsPosition | null,
  targetLat: number,
  targetLon: number
): {
  distanceLabel: string;
  walkMin: number;
  walkLabel: string;
  cardinal: string | null;
  degrees: number | null;
  arrived: boolean;
} | null {
  if (!pos) return null;
  const dist = getDistanceAndWalk(pos.lat, pos.lon, targetLat, targetLon);
  const { degrees, cardinal } = getCompassDirection(pos.lat, pos.lon, targetLat, targetLon);

  return {
    distanceLabel: dist.distanceLabel,
    walkMin: dist.walkMin,
    walkLabel: dist.walkLabel,
    cardinal,
    degrees,
    arrived: dist.feet <= 150,
  };
}

export function getOsmEmbedUrl(lat: number, lon: number): string {
  const delta = 0.0028;
  const bbox = `${(lon - delta).toFixed(5)},${(lat - delta).toFixed(5)},${(lon + delta).toFixed(5)},${(lat + delta).toFixed(5)}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${lat},${lon}`;
}

export function getAppleMapsWalkingUrl(lat: number, lon: number): string {
  return `https://maps.apple.com/?daddr=${lat},${lon}&dirflg=w`;
}

export function getGoogleMapsWalkingUrl(lat: number, lon: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`;
}

export function getNearestPark(pos: GpsPosition): {
  parkId: ParkId;
  parkName: string;
  distanceMiles: number;
  inPark: boolean;
} {
  let bestId: ParkId = 'mk';
  let bestDist = Infinity;

  (Object.keys(PARK_COORDS) as ParkId[]).forEach((pId) => {
    const c = PARK_COORDS[pId];
    const d = haversineMiles(pos.lat, pos.lon, c.lat, c.lon);
    if (d < bestDist) {
      bestDist = d;
      bestId = pId;
    }
  });

  const info = PARKS.find((p) => p.id === bestId)!;
  return {
    parkId: bestId,
    parkName: info.name,
    distanceMiles: Number(bestDist.toFixed(2)),
    inPark: bestDist <= 0.65,
  };
}

export function formatDistanceToPark(pos: GpsPosition, targetParkId: ParkId): string {
  const c = PARK_COORDS[targetParkId];
  const miles = haversineMiles(pos.lat, pos.lon, c.lat, c.lon);
  if (miles <= 0.25) {
    const mins = Math.max(1, Math.round((miles / 3) * 60));
    return `You're on-site (~${mins} min walk)`;
  }
  if (miles <= 1.5) {
    const mins = Math.max(3, Math.round((miles / 3) * 60));
    return `${miles.toFixed(2)} mi away (~${mins} min walk)`;
  }
  return `${miles.toFixed(1)} mi from your location`;
}
