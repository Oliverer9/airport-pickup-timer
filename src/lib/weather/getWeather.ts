import "server-only";
import { createCache } from "@/lib/cache";
import { shouldUseMock } from "@/lib/mockMode";
import { type LatLon, roundedKey } from "@/lib/places";
import { fetchWeatherFromOpenWeather } from "./openweather";
import type { Weather } from "./types";

/**
 * Weather along the drive. Mock or live (OpenWeatherMap), with the cache in
 * front of live calls. Weather is shared by everyone nearby, so the cache
 * key is rounded to about 10 km and kept for 15 minutes.
 */

const weatherCache = createCache<Weather>({ ttlMs: 15 * 60 * 1000 });

export function usingMockWeather() {
  return shouldUseMock(process.env.OPENWEATHER_API_KEY, process.env.WEATHER_MOCK);
}

/**
 * Mock weather scenarios for development and the demo.
 * Pick one with WEATHER_MOCK_SCENARIO (default "snow", because it shows
 * the weather buffer working).
 */
export const MOCK_WEATHER: Record<string, Weather> = {
  clear: {
    condition: "clear",
    description: "clear sky",
    code: 800,
    temperatureC: 3,
    windMs: 4,
    gustMs: 6,
    visibilityM: 10000,
  },
  snow: {
    condition: "snow",
    description: "light snow",
    code: 600,
    temperatureC: -2,
    windMs: 12,
    gustMs: 17,
    visibilityM: 4000,
  },
  storm: {
    condition: "snow",
    description: "heavy snow",
    code: 602,
    temperatureC: -4,
    windMs: 18,
    gustMs: 27,
    visibilityM: 600,
  },
};

function mockWeather(): Weather {
  const scenario = process.env.WEATHER_MOCK_SCENARIO ?? "snow";
  return MOCK_WEATHER[scenario] ?? MOCK_WEATHER.snow;
}

export async function getWeather(
  at: LatLon,
): Promise<{ weather: Weather; source: "live" | "mock" }> {
  if (usingMockWeather()) {
    return { weather: mockWeather(), source: "mock" };
  }

  const result = await weatherCache.getOrLoad(roundedKey(at, 1), () =>
    fetchWeatherFromOpenWeather(at),
  );
  return { weather: result.value, source: "live" };
}

/** For tests only. */
export function clearWeatherCache() {
  weatherCache.clear();
}
