import { PARKS, type ParkId } from '../data/parks';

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
