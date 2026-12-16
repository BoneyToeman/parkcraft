import type { ResortId } from '../data/parks';

export interface HourlyWeather {
  hour: number; // 0-23
  tempF: number;
  precipProb: number; // 0-100
  weatherCode: number;
}

export interface DayWeatherForecast {
  resort: ResortId;
  dateIso: string;
  summary: string;
  highTempF: number;
  maxPrecipProb: number;
  hourly: Record<number, HourlyWeather>;
}

const COORDS: Record<ResortId, { lat: number; lon: number; label: string }> = {
  wdw: { lat: 28.3852, lon: -81.5639, label: 'Orlando (WDW)' },
  dlr: { lat: 33.8121, lon: -117.919, label: 'Anaheim (Disneyland)' },
};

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

/**
 * Fetches live 16-day hourly forecast from Open-Meteo.
 * Returns null if targetDateIso is outside the 16-day forecast window.
 */
export async function fetchParkWeather(
  resort: ResortId,
  targetDateIso: string
): Promise<DayWeatherForecast | null> {
  const { lat, lon, label } = COORDS[resort];

  try {
    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,precipitation_probability,weathercode&temperature_unit=fahrenheit&timezone=auto&forecast_days=16`;
    const res = await fetch(forecastUrl);
    if (!res.ok) return null;

    const data = await res.json();
    const times: string[] = data?.hourly?.time ?? [];
    const temps: number[] = data?.hourly?.temperature_2m ?? [];
    const precips: number[] = data?.hourly?.precipitation_probability ?? [];
    const codes: number[] = data?.hourly?.weathercode ?? [];

    const hasTargetDate = times.some((t) => t.startsWith(targetDateIso));
    if (!hasTargetDate) {
      return null;
    }

    const hourly: Record<number, HourlyWeather> = {};
    let highTempF = -999;
    let maxPrecipProb = 0;

    times.forEach((t, idx) => {
      if (!t.startsWith(targetDateIso)) return;
      const hour = Number(t.slice(11, 13));
      const tempF = Math.round(temps[idx] ?? 75);
      const precipProb = Math.round(precips[idx] ?? 0);
      const weatherCode = codes[idx] ?? 0;
      hourly[hour] = { hour, tempF, precipProb, weatherCode };
      if (hour >= 8 && hour <= 22) {
        if (tempF > highTempF) highTempF = tempF;
        if (precipProb > maxPrecipProb) maxPrecipProb = precipProb;
      }
    });

    if (highTempF === -999) highTempF = 75;
    return {
      resort,
      dateIso: targetDateIso,
      summary: buildSummary(label, highTempF, maxPrecipProb),
      highTempF,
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
