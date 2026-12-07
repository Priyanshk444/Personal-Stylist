const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

const WMO_LABELS = {
  0: "Clear",
  1: "Mostly Clear",
  2: "Partly Cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Foggy",
  51: "Light Drizzle",
  53: "Drizzle",
  55: "Heavy Drizzle",
  61: "Light Rain",
  63: "Rain",
  65: "Heavy Rain",
  71: "Light Snow",
  73: "Snow",
  75: "Heavy Snow",
  80: "Rain Showers",
  81: "Showers",
  82: "Heavy Showers",
  95: "Thunderstorm",
  96: "Thunderstorm",
  99: "Thunderstorm"
};

const WET_WEATHER_CODES = new Set([51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99]);

/**
 * Maps an Open-Meteo WMO weather code to a short human-readable label.
 * @param {number} code
 * @returns {string}
 */
export function describeWeatherCode(code) {
  return WMO_LABELS[Number(code)] || "Clear";
}

/**
 * Resolves a city name to coordinates using Open-Meteo Geocoding API.
 * @param {string} city
 * @returns {Promise<{ name: string, country: string, latitude: number, longitude: number }>}
 */
export async function geocodeCity(city) {
  const cleanCity = String(city || "").trim();
  if (!cleanCity) {
    throw new Error("Please enter a city name.");
  }

  const url = `${GEOCODING_URL}?name=${encodeURIComponent(cleanCity)}&count=1`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Geocoding failed (HTTP ${response.status})`);
  }

  const data = await response.json();
  const match = data?.results?.[0];
  if (!match) {
    throw new Error(`Could not find city "${cleanCity}".`);
  }

  return {
    name: match.name,
    country: match.country || "",
    latitude: match.latitude,
    longitude: match.longitude
  };
}

/**
 * Picks the best hourly index for a timing option ("Right Now", "Tonight", "Tomorrow", or capsule).
 * @param {string[]} times
 * @param {string} timing
 * @returns {number}
 */
function pickHourlyIndex(times, timing) {
  if (!Array.isArray(times) || times.length === 0) return -1;

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);

  if (timing === "Tonight") {
    const idx = times.findIndex((t) => t.startsWith(todayStr) && t.endsWith("20:00"));
    if (idx !== -1) return idx;
  }

  if (timing === "Tomorrow") {
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const tomorrowStr = tomorrow.toISOString().slice(0, 10);
    const idx = times.findIndex((t) => t.startsWith(tomorrowStr) && t.endsWith("12:00"));
    if (idx !== -1) return idx;
  }

  // Default: closest hour to current local/UTC timestamp
  const nowMs = now.getTime();
  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < Math.min(times.length, 48); i++) {
    const diff = Math.abs(new Date(times[i]).getTime() - nowMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Fetches live forecast from Open-Meteo for coordinates and timing.
 * @param {number} latitude
 * @param {number} longitude
 * @param {string} cityLabel
 * @param {string} [timing="Right Now"]
 * @returns {Promise<Record<string, unknown>>}
 */
export async function fetchForecast(latitude, longitude, cityLabel, timing = "Right Now") {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: "temperature_2m,apparent_temperature,weather_code,wind_speed_10m",
    hourly: "temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m",
    forecast_days: "3",
    timezone: "auto"
  });

  const response = await fetch(`${FORECAST_URL}?${params.toString()}`);
  if (!response.ok) {
    throw new Error(`Weather request failed (HTTP ${response.status})`);
  }

  const data = await response.json();
  const hourly = data?.hourly || {};
  const current = data?.current || {};
  const idx = pickHourlyIndex(hourly.time, timing);

  const useCurrent = timing === "Right Now" && typeof current.temperature_2m === "number";
  const temperatureC = useCurrent
    ? current.temperature_2m
    : (hourly.temperature_2m?.[idx] ?? current.temperature_2m ?? 20);
  const apparentTemperatureC = useCurrent
    ? current.apparent_temperature
    : (hourly.apparent_temperature?.[idx] ?? current.apparent_temperature ?? temperatureC);
  const precipitationProbability = Number(hourly.precipitation_probability?.[idx] ?? 0);
  const windSpeedKmh = useCurrent
    ? current.wind_speed_10m
    : (hourly.wind_speed_10m?.[idx] ?? current.wind_speed_10m ?? 0);
  const weatherCode = Number(
    useCurrent ? current.weather_code : (hourly.weather_code?.[idx] ?? current.weather_code ?? 0)
  );
  const condition = describeWeatherCode(weatherCode);

  return {
    city: cityLabel,
    timing,
    temperatureC: Math.round(Number(temperatureC) * 10) / 10,
    apparentTemperatureC: Math.round(Number(apparentTemperatureC) * 10) / 10,
    precipitationProbability: Math.round(precipitationProbability),
    windSpeedKmh: Math.round(Number(windSpeedKmh) * 10) / 10,
    weatherCode,
    isWet: WET_WEATHER_CODES.has(weatherCode) || precipitationProbability > 40,
    condition,
    summaryText: `${cityLabel} • ${Math.round(Number(temperatureC))}°C, ${condition}, ${Math.round(precipitationProbability)}% rain`
  };
}

/**
 * Resolves a city and fetches its Open-Meteo weather summary.
 * @param {string} city
 * @param {string} [timing="Right Now"]
 * @returns {Promise<Record<string, unknown>>}
 */
export async function getWeatherForCity(city, timing = "Right Now") {
  const geo = await geocodeCity(city);
  return fetchForecast(geo.latitude, geo.longitude, geo.name, timing);
}

/**
 * Pure deterministic pre-filter narrowing wardrobe items to valid candidates
 * for the user's occasion, location/weather, commute, and optional anchor piece.
 *
 * @param {Array<Record<string, unknown>>} items
 * @param {{
 *   formalityMin?: number,
 *   formalityMax?: number,
 *   indoorAC?: boolean,
 *   commute?: string,
 *   anchorItemId?: string | null
 * }} brief
 * @param {{
 *   temperatureC?: number,
 *   precipitationProbability?: number,
 *   isWet?: boolean
 * } | null} weather
 * @returns {Array<Record<string, unknown>>}
 */
export function filterWardrobeForContext(items, brief = {}, weather = null) {
  if (!Array.isArray(items)) return [];

  const anchorId = brief.anchorItemId || null;
  const fMin = Math.max(1, (Number(brief.formalityMin) || 2) - 1);
  const fMax = Math.min(5, (Number(brief.formalityMax) || 2) + 1);
  const indoorAC = Boolean(brief.indoorAC);
  const temp = typeof weather?.temperatureC === "number" ? weather.temperatureC : 22;
  const rainProb = Number(weather?.precipitationProbability ?? 0);
  const isBikeCommute = brief.commute === "Two-Wheeler / Bike";
  const isWetForCommute = Boolean(weather?.isWet) || rainProb > 20;
  const requireRainSafe = rainProb > 40 || (isBikeCommute && isWetForCommute);

  // Pass 1: apply formality, hot-weather warmth, and rain-safety rules.
  const pass1 = items.filter((item) => {
    if (anchorId && item.id === anchorId) return true;

    const formality = Number(item.formality) || 3;
    if (formality < fMin || formality > fMax) {
      return false;
    }

    const warmth = Number(item.warmth) || 3;
    if (temp > 27) {
      // Allow +1 warmth layer when indoorAC is true (warmth 4 allowed, warmth 5 excluded)
      const maxWarmth = indoorAC ? 4 : 3;
      if (warmth > maxWarmth) {
        return false;
      }
    }

    if (requireRainSafe && (item.cat === "footwear" || item.cat === "outerwear")) {
      if (!item.rainSafe) {
        return false;
      }
    }

    return true;
  });

  // Pass 2: In cold weather (< 13°C), exclude warmth <= 1 unless paired with available outerwear.
  if (temp < 13) {
    const hasOuterwear = pass1.some((item) => item.cat === "outerwear");
    return pass1.filter((item) => {
      if (anchorId && item.id === anchorId) return true;
      const warmth = Number(item.warmth) || 3;
      if (warmth <= 1 && !hasOuterwear) {
        return false;
      }
      return true;
    });
  }

  return pass1;
}

