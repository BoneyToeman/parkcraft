import type { ResortId } from '../data/parks';

export interface HourlyWeather {
  hour: number; // 0-23
  tempF: number;
  precipProb: number; // 0-100
  weatherCode: number;
}

export type WeatherKind = 'clear' | 'partly-cloudy' | 'cloudy' | 'fog' | 'rain' | 'storm';

export interface DayWeatherForecast {
  resort: ResortId;
  locationName: string;
  dateIso: string;
  summary: string;
  highTempF: number;
  lowTempF: number;
  currentTempF: number;
  currentWeatherCode: number;
  currentCondition: string;
  sunsetTime: string | null;
  maxPrecipProb: number;
  hourly: Record<number, HourlyWeather>;
}

const COORDS: Record<ResortId, { lat: number; lon: number; label: string; city: string }> = {
  wdw: { lat: 28.3852, lon: -81.5639, label: 'Orlando (WDW)', city: 'Orlando, FL' },
  dlr: { lat: 33.8121, lon: -117.919, label: 'Anaheim (Disneyland)', city: 'Anaheim, CA' },
};

export function describeWeatherCode(code: number): { label: string; kind: WeatherKind } {
  if (code === 0) return { label: 'Sunny', kind: 'clear' };
  if (code === 1) return { label: 'Mostly Clear', kind: 'clear' };
  if (code === 2) return { label: 'Partly Cloudy', kind: 'partly-cloudy' };
  if (code === 3) return { label: 'Cloudy', kind: 'cloudy' };
  if (code === 45 || code === 48) return { label: 'Foggy', kind: 'fog' };
  if ((code >= 51 && code <= 57) || (code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    if (code >= 63 || code === 81 || code === 82) return { label: 'Rain', kind: 'rain' };
    return { label: 'Light Rain', kind: 'rain' };
  }
  if (code >= 95) return { label: 'Thunderstorms', kind: 'storm' };
  return { label: 'Partly Cloudy', kind: 'partly-cloudy' };
}

function formatIsoTime12h(isoDateTime: string | undefined): string | null {
  if (!isoDateTime || isoDateTime.length < 16) return null;
  const hh = Number(isoDateTime.slice(11, 13));
  const mm = Number(isoDateTime.slice(14, 16));
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  const period = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, '0')} ${period}`;
}

function buildSummary(label: string, highTempF: number, maxPrecipProb: number): string {
  const rainNote =
    maxPrecipProb >= 45
      ? `Rain expected (${maxPrecipProb}% chance) — schedule adapted to guide you indoors during showers`
      : maxPrecipProb >= 25
        ? `Spotty showers possible (${maxPrecipProb}%)`
        : 'Dry conditions expected';
  const heatNote =
    highTempF >= 90
      ? ` • Extreme heat (${highTempF}°F high — indoor A/C prioritized at peak)`
      : ` • High ${highTempF}°F`;
  return `${label}: ${rainNote}${heatNote}`;
}

interface OpenMeteoPayload {
  hourly?: {
    time?: string[];
    temperature_2m?: number[];
    precipitation_probability?: number[];
    weathercode?: number[];
  };
  daily?: {
    time?: string[];
    sunset?: string[];
  };
}

const WEATHER_TTL_MS = 15 * 60 * 1000;
const weatherPayloadCache = new Map<ResortId, { fetchedAt: number; data: OpenMeteoPayload }>();
const weatherInFlight = new Map<ResortId, Promise<OpenMeteoPayload | null>>();

async function getResortWeatherPayload(resort: ResortId): Promise<OpenMeteoPayload | null> {
  const cached = weatherPayloadCache.get(resort);
  if (cached && Date.now() - cached.fetchedAt < WEATHER_TTL_MS) {
    return cached.data;
  }
  const existing = weatherInFlight.get(resort);
  if (existing) return existing;

  const { lat, lon } = COORDS[resort];
  const req = (async () => {
    try {
      const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,precipitation_probability,weathercode&daily=sunset&temperature_unit=fahrenheit&timezone=auto&forecast_days=16`;
      const res = await fetch(forecastUrl);
      if (!res.ok) return cached?.data ?? null;
      const data = (await res.json()) as OpenMeteoPayload;
      weatherPayloadCache.set(resort, { fetchedAt: Date.now(), data });
      return data;
    } catch {
      return cached?.data ?? null;
    } finally {
      weatherInFlight.delete(resort);
    }
  })();

  weatherInFlight.set(resort, req);
  return req;
}

/**
 * Fetches live 16-day hourly forecast from Open-Meteo (cached per resort for 15 min).
 * Returns null if targetDateIso is outside the 16-day forecast window.
 */
export async function fetchParkWeather(
  resort: ResortId,
  targetDateIso: string
): Promise<DayWeatherForecast | null> {
  const { label, city } = COORDS[resort];

  try {
    const data = await getResortWeatherPayload(resort);
    if (!data) return null;

    const times: string[] = data?.hourly?.time ?? [];
    const temps: number[] = data?.hourly?.temperature_2m ?? [];
    const precips: number[] = data?.hourly?.precipitation_probability ?? [];
    const codes: number[] = data?.hourly?.weathercode ?? [];
    const dailyTimes: string[] = data?.daily?.time ?? [];
    const dailySunsets: string[] = data?.daily?.sunset ?? [];

    const hasTargetDate = times.some((t) => t.startsWith(targetDateIso));
    if (!hasTargetDate) {
      return null;
    }

    const hourly: Record<number, HourlyWeather> = {};
    let highTempF = -999;
    let lowTempF = 999;
    let maxPrecipProb = 0;

    times.forEach((t, idx) => {
      if (!t.startsWith(targetDateIso)) return;
      const hour = Number(t.slice(11, 13));
      const tempF = Math.round(temps[idx] ?? 75);
      const precipProb = Math.round(precips[idx] ?? 0);
      const weatherCode = codes[idx] ?? 0;
      hourly[hour] = { hour, tempF, precipProb, weatherCode };
      if (tempF > highTempF) highTempF = tempF;
      if (tempF < lowTempF) lowTempF = tempF;
      if (hour >= 8 && hour <= 22) {
        if (precipProb > maxPrecipProb) maxPrecipProb = precipProb;
      }
    });

    if (highTempF === -999) highTempF = 75;
    if (lowTempF === 999) lowTempF = 60;

    const middaySlot = hourly[13] ?? hourly[12] ?? hourly[14] ?? Object.values(hourly)[0];
    const currentTempF = middaySlot?.tempF ?? highTempF;
    const currentWeatherCode = middaySlot?.weatherCode ?? 0;
    const currentCondition = describeWeatherCode(currentWeatherCode).label;

    const sunsetIdx = dailyTimes.findIndex((d) => d === targetDateIso);
    const sunsetTime = sunsetIdx >= 0 ? formatIsoTime12h(dailySunsets[sunsetIdx]) : null;

    return {
      resort,
      locationName: city,
      dateIso: targetDateIso,
      summary: buildSummary(label, highTempF, maxPrecipProb),
      highTempF,
      lowTempF,
      currentTempF,
      currentWeatherCode,
      currentCondition,
      sunsetTime,
      maxPrecipProb,
      hourly,
    };
  } catch {
    return null;
  }
}

export function isWeatherHarshAtTime(
  forecast: DayWeatherForecast | null | undefined,
  clockMin: number
): { harsh: boolean; reason: 'rain' | 'heat' | null; tempF?: number; precipProb?: number } {
  if (!forecast) return { harsh: false, reason: null };
  const hour = Math.min(23, Math.max(0, Math.floor(clockMin / 60)));
  const slot = forecast.hourly[hour];
  if (!slot) return { harsh: false, reason: null };

  if (slot.precipProb >= 45) {
    return { harsh: true, reason: 'rain', tempF: slot.tempF, precipProb: slot.precipProb };
  }
  if (slot.tempF >= 90) {
    return { harsh: true, reason: 'heat', tempF: slot.tempF, precipProb: slot.precipProb };
  }
  return { harsh: false, reason: null, tempF: slot.tempF, precipProb: slot.precipProb };
}

export function getWeatherAdviceForStop(
  forecast: DayWeatherForecast | null,
  startMin: number,
  indoor: boolean
): { label: string; isAlert: boolean } | null {
  if (!forecast) return null;
  const hour = Math.min(23, Math.max(0, Math.floor(startMin / 60)));
  const slot = forecast.hourly[hour];
  if (!slot) return null;

  if (!indoor && slot.precipProb >= 45) {
    return {
      label: `🌧️ ${slot.precipProb}% rain — outdoor queue`,
      isAlert: true,
    };
  }

  if (!indoor && slot.tempF >= 90) {
    return {
      label: `☀️ ${slot.tempF}°F heat — outdoor queue`,
      isAlert: true,
    };
  }

  if (slot.precipProb >= 45 && indoor) {
    return {
      label: `🌧️ ${slot.precipProb}% rain outside — indoor pick`,
      isAlert: false,
    };
  }

  if (slot.tempF >= 90 && indoor) {
    return {
      label: `❄️ ${slot.tempF}°F outside — indoor A/C pick`,
      isAlert: false,
    };
  }

  return {
    label: `${slot.precipProb >= 30 ? '🌦️' : '☀️'} ${slot.tempF}°F (${slot.precipProb}% rain)`,
    isAlert: false,
  };
}
