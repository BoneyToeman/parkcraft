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
  sourceType: 'live' | 'historical' | 'climate';
  summary: string;
  highTempF: number;
  maxPrecipProb: number;
  hourly: Record<number, HourlyWeather>;
}

const COORDS: Record<ResortId, { lat: number; lon: number; label: string }> = {
  wdw: { lat: 28.3852, lon: -81.5639, label: 'Orlando (WDW)' },
  dlr: { lat: 33.8121, lon: -117.919, label: 'Anaheim (Disneyland)' },
};

// Monthly climate fallback (avg high °F, avg afternoon rain %) if archive API is unavailable
const MONTHLY_CLIMATE: Record<ResortId, Record<number, { high: number; low: number; rainProb: number }>> = {
  wdw: {
    1: { high: 71, low: 50, rainProb: 20 },
    2: { high: 74, low: 53, rainProb: 20 },
    3: { high: 78, low: 57, rainProb: 22 },
    4: { high: 83, low: 62, rainProb: 20 },
    5: { high: 88, low: 67, rainProb: 30 },
    6: { high: 91, low: 72, rainProb: 55 },
    7: { high: 92, low: 74, rainProb: 60 },
    8: { high: 92, low: 74, rainProb: 60 },
    9: { high: 90, low: 73, rainProb: 50 },
    10: { high: 85, low: 66, rainProb: 25 },
    11: { high: 78, low: 58, rainProb: 20 },
    12: { high: 73, low: 53, rainProb: 20 },
  },
  dlr: {
    1: { high: 68, low: 47, rainProb: 20 },
    2: { high: 69, low: 48, rainProb: 25 },
    3: { high: 71, low: 50, rainProb: 18 },
    4: { high: 74, low: 53, rainProb: 10 },
    5: { high: 76, low: 57, rainProb: 5 },
    6: { high: 80, low: 60, rainProb: 2 },
    7: { high: 85, low: 64, rainProb: 2 },
    8: { high: 87, low: 65, rainProb: 3 },
    9: { high: 85, low: 63, rainProb: 5 },
    10: { high: 79, low: 58, rainProb: 8 },
    11: { high: 73, low: 51, rainProb: 12 },
    12: { high: 68, low: 47, rainProb: 20 },
  },
};

function buildSummary(
  label: string,
  highTempF: number,
  maxPrecipProb: number
): string {
  const rainNote =
    maxPrecipProb >= 50
      ? `High rain chance (${maxPrecipProb}%) — prioritize indoor rides during showers`
      : maxPrecipProb >= 25
        ? `Spotty showers possible (${maxPrecipProb}%)`
        : 'Dry conditions expected';
  const heatNote = highTempF >= 88 ? ` • Warm (${highTempF}°F high)` : ` • High ${highTempF}°F`;
  return `${label}: ${rainNote}${heatNote}`;
}

function getPriorYearDateIso(targetDateIso: string): string {
  const [y, m, d] = targetDateIso.split('-').map(Number);
  const now = new Date();
  let histYear = Math.min(y - 1, now.getFullYear() - 1);
  if (histYear < 2022) histYear = 2024;
  // Handle Feb 29 safely
  const safeDay = m === 2 && d === 29 ? 28 : d;
  return `${histYear}-${String(m).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export async function fetchParkWeather(
  resort: ResortId,
  targetDateIso: string
): Promise<DayWeatherForecast | null> {
  const { lat, lon, label } = COORDS[resort];

  // 1. Try 16-day live forecast first
  try {
    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,precipitation_probability,weathercode&temperature_unit=fahrenheit&timezone=auto&forecast_days=16`;
    const res = await fetch(forecastUrl);
    if (res.ok) {
      const data = await res.json();
      const times: string[] = data?.hourly?.time ?? [];
      const temps: number[] = data?.hourly?.temperature_2m ?? [];
      const precips: number[] = data?.hourly?.precipitation_probability ?? [];
      const codes: number[] = data?.hourly?.weathercode ?? [];

      const hasTargetDate = times.some((t) => t.startsWith(targetDateIso));
      if (hasTargetDate) {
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
          sourceType: 'live',
          summary: buildSummary(label, highTempF, maxPrecipProb),
          highTempF,
          maxPrecipProb,
          hourly,
        };
      }
    }
  } catch {
    // Fall through to historical archive
  }

  // 2. Outside 16-day window: fetch historical weather for the same calendar date last year
  const histDateIso = getPriorYearDateIso(targetDateIso);
  try {
    const archiveUrl = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${histDateIso}&end_date=${histDateIso}&hourly=temperature_2m,precipitation,weathercode&temperature_unit=fahrenheit&timezone=auto`;
    const res = await fetch(archiveUrl);
    if (res.ok) {
      const data = await res.json();
      const times: string[] = data?.hourly?.time ?? [];
      const temps: number[] = data?.hourly?.temperature_2m ?? [];
      const precipsMm: number[] = data?.hourly?.precipitation ?? [];
      const codes: number[] = data?.hourly?.weathercode ?? [];

      if (times.length > 0) {
        const hourly: Record<number, HourlyWeather> = {};
        let highTempF = -999;
        let maxPrecipProb = 0;

        times.forEach((t, idx) => {
          const hour = Number(t.slice(11, 13));
          const tempF = Math.round(temps[idx] ?? 75);
          const mm = precipsMm[idx] ?? 0;
          const code = codes[idx] ?? 0;
          // Estimate rain likelihood from observed historical precipitation & weather code
          const precipProb =
            mm >= 1.5 || code >= 61 ? 70 : mm > 0.1 || code >= 51 ? 45 : 10;

          hourly[hour] = { hour, tempF, precipProb, weatherCode: code };
          if (hour >= 8 && hour <= 22) {
            if (tempF > highTempF) highTempF = tempF;
            if (precipProb > maxPrecipProb) maxPrecipProb = precipProb;
          }
        });

        if (highTempF === -999) highTempF = 75;
        return {
          resort,
          dateIso: histDateIso,
          sourceType: 'historical',
          summary: buildSummary(label, highTempF, maxPrecipProb),
          highTempF,
          maxPrecipProb,
          hourly,
        };
      }
    }
  } catch {
    // Fall through to monthly climate averages
  }

  // 3. Monthly climate average fallback
  const month = Number(targetDateIso.split('-')[1]) || 1;
  const climate = MONTHLY_CLIMATE[resort][month] ?? { high: 78, low: 58, rainProb: 20 };
  const hourly: Record<number, HourlyWeather> = {};
  for (let h = 0; h < 24; h++) {
    const curve = Math.max(0, Math.sin(((h - 6) / 14) * Math.PI));
    const tempF = Math.round(climate.low + (climate.high - climate.low) * curve);
    const afternoonBoost = h >= 13 && h <= 17 ? climate.rainProb : Math.round(climate.rainProb * 0.45);
    hourly[h] = { hour: h, tempF, precipProb: afternoonBoost, weatherCode: 0 };
  }

  return {
    resort,
    dateIso: targetDateIso,
    sourceType: 'climate',
    summary: buildSummary(label, climate.high, climate.rainProb),
    highTempF: climate.high,
    maxPrecipProb: climate.rainProb,
    hourly,
  };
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
      label: `🌧️ ${slot.precipProb}% rain at ${hour > 12 ? hour - 12 : hour}${hour >= 12 ? 'PM' : 'AM'} — outdoor queue/ride (consider indoor swap)`,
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
      label: `🌧️ ${slot.precipProb}% rain outside — great indoor timing`,
      isAlert: false,
    };
  }

  return {
    label: `${slot.precipProb >= 30 ? '🌦️' : '☀️'} ${slot.tempF}°F (${slot.precipProb}% rain)`,
    isAlert: false,
  };
}
