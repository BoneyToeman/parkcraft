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
  isLiveForecast: boolean; // true if within Open-Meteo 16-day window, false if fallback to today's live conditions
  summary: string;
  highTempF: number;
  maxPrecipProb: number;
  hourly: Record<number, HourlyWeather>;
}

const COORDS: Record<ResortId, { lat: number; lon: number; label: string }> = {
  wdw: { lat: 28.3852, lon: -81.5639, label: 'Orlando (WDW)' },
  dlr: { lat: 33.8121, lon: -117.919, label: 'Anaheim (Disneyland)' },
};

export async function fetchParkWeather(
  resort: ResortId,
  targetDateIso: string
): Promise<DayWeatherForecast | null> {
  const { lat, lon, label } = COORDS[resort];
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,precipitation_probability,weathercode&temperature_unit=fahrenheit&timezone=auto&forecast_days=16`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();

    const times: string[] = data?.hourly?.time ?? [];
    const temps: number[] = data?.hourly?.temperature_2m ?? [];
    const precips: number[] = data?.hourly?.precipitation_probability ?? [];
    const codes: number[] = data?.hourly?.weathercode ?? [];

    if (times.length === 0) return null;

    // Check if targetDateIso is in the 16-day forecast window; otherwise use today's live forecast
    const hasTargetDate = times.some((t) => t.startsWith(targetDateIso));
    const effectiveDate = hasTargetDate ? targetDateIso : times[0].slice(0, 10);

    const hourly: Record<number, HourlyWeather> = {};
    let highTempF = -999;
    let maxPrecipProb = 0;

    times.forEach((t, idx) => {
      if (!t.startsWith(effectiveDate)) return;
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

    const rainNote =
      maxPrecipProb >= 50
        ? `High rain chance (${maxPrecipProb}%) — prioritize indoor rides during peak showers`
        : maxPrecipProb >= 25
          ? `Spotty showers possible (${maxPrecipProb}%)`
          : 'Dry conditions expected';

    const heatNote = highTempF >= 88 ? ` • Warm (${highTempF}°F high)` : ` • High ${highTempF}°F`;

    return {
      resort,
      dateIso: effectiveDate,
      isLiveForecast: hasTargetDate,
      summary: `${label}: ${rainNote}${heatNote}`,
      highTempF,
      maxPrecipProb,
      hourly,
    };
  } catch {
    return null;
  }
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
