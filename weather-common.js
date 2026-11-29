// Shared state, settings, keyless Open-Meteo / RainViewer integration, and formatters
(function (global) {
  const STORAGE_KEYS = {
    SETTINGS: "weatherApp_settings_v2",
    SELECTED_CITY: "weatherApp_selectedCity_v2",
    SAVED_CITIES: "weatherApp_savedCities_v2",
    OWM_KEY: "weatherApp_owmKey_v1",
  };

  const DEFAULT_SETTINGS = {
    tempUnit: "C", // "C" | "F"
    windUnit: "kmh", // "kmh" | "mph" | "ms"
    pressureUnit: "hpa", // "hpa" | "inhg"
    timeFormat: "12h", // "12h" | "24h"
    theme: "dark", // "dark" | "light"
    startupMode: "last", // "last" | "geo"
  };

  const DEFAULT_CITY_NAME = "Madrid";
  const DEFAULT_SAVED_CITY_NAMES = ["Madrid", "London", "Tokyo", "New York"];

  // In-memory caches to avoid redundant network calls in one session
  const weatherCache = new Map();
  let rainViewerCache = null;

  function safeParse(json, fallback) {
    try {
      const parsed = JSON.parse(json);
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }

  function getApiKey() {
    return (localStorage.getItem(STORAGE_KEYS.OWM_KEY) || "").trim();
  }

  function setApiKey(key) {
    const trimmed = (key || "").trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_KEYS.OWM_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_KEYS.OWM_KEY);
    }
    return trimmed;
  }

  function getSettings() {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    return { ...DEFAULT_SETTINGS, ...(raw ? safeParse(raw, {}) : {}) };
  }

  function saveSettings(partial) {
    const next = { ...getSettings(), ...partial };
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
    applyTheme(next.theme);
    return next;
  }

  function applyTheme(theme) {
    const isLight = theme === "light";
    document.documentElement.classList.toggle("light-mode", isLight);
    if (document.body) {
      document.body.classList.toggle("light-mode", isLight);
    }
  }

  function toggleTheme() {
    const current = getSettings().theme;
    const nextTheme = current === "light" ? "dark" : "light";
    saveSettings({ theme: nextTheme });
    return nextTheme;
  }

  function cityKey(city) {
    if (
      city &&
      typeof city.latitude === "number" &&
      typeof city.longitude === "number"
    ) {
      return `${Number(city.latitude).toFixed(2)},${Number(city.longitude).toFixed(2)}`;
    }
    return `name:${(city?.name || "").toLowerCase()}`;
  }

  function getSelectedCity() {
    const raw = localStorage.getItem(STORAGE_KEYS.SELECTED_CITY);
    const parsed = raw ? safeParse(raw, null) : null;
    if (parsed && parsed.name) {
      return parsed;
    }
    return { name: DEFAULT_CITY_NAME };
  }

  function setSelectedCity(city) {
    if (!city || !city.name) return;
    localStorage.setItem(STORAGE_KEYS.SELECTED_CITY, JSON.stringify(city));
  }

  function getSavedCities() {
    const raw = localStorage.getItem(STORAGE_KEYS.SAVED_CITIES);
    if (!raw) {
      const initial = DEFAULT_SAVED_CITY_NAMES.map((name) => ({ name }));
      localStorage.setItem(STORAGE_KEYS.SAVED_CITIES, JSON.stringify(initial));
      return initial;
    }
    const parsed = safeParse(raw, null);
    if (Array.isArray(parsed)) return parsed;
    return DEFAULT_SAVED_CITY_NAMES.map((name) => ({ name }));
  }

  function saveCity(city) {
    if (!city || !city.name) return false;
    const list = getSavedCities();
    const key = cityKey(city);
    const exists = list.some(
      (c) =>
        cityKey(c) === key ||
        c.name.toLowerCase() === city.name.toLowerCase()
    );
    if (!exists) {
      list.unshift(city);
      localStorage.setItem(STORAGE_KEYS.SAVED_CITIES, JSON.stringify(list));
      return true;
    }
    return false;
  }

  function updateSavedCity(city) {
    if (!city || !city.name) return;
    const list = getSavedCities();
    const idx = list.findIndex(
      (c) =>
        cityKey(c) === cityKey(city) ||
        c.name.toLowerCase() === city.name.toLowerCase()
    );
    if (idx >= 0) {
      list[idx] = city;
      localStorage.setItem(STORAGE_KEYS.SAVED_CITIES, JSON.stringify(list));
    }
  }

  function removeSavedCity(city) {
    const key = cityKey(city);
    const nameLower = (city?.name || "").toLowerCase();
    const list = getSavedCities().filter(
      (c) => cityKey(c) !== key && c.name.toLowerCase() !== nameLower
    );
    localStorage.setItem(STORAGE_KEYS.SAVED_CITIES, JSON.stringify(list));
    return list;
  }

  function isCitySaved(city) {
    if (!city) return false;
    const key = cityKey(city);
    const nameLower = (city.name || "").toLowerCase();
    return getSavedCities().some(
      (c) => cityKey(c) === key || c.name.toLowerCase() === nameLower
    );
  }

  function resetSavedCities() {
    const initial = DEFAULT_SAVED_CITY_NAMES.map((name) => ({ name }));
    localStorage.setItem(STORAGE_KEYS.SAVED_CITIES, JSON.stringify(initial));
    return initial;
  }

  // Unit conversion & formatting
  function convertTemp(tempC, settings = getSettings()) {
    if (tempC === null || tempC === undefined || Number.isNaN(tempC)) return "--";
    const val = settings.tempUnit === "F" ? (tempC * 9) / 5 + 32 : tempC;
    return Math.round(val);
  }

  function getTempSymbol(settings = getSettings()) {
    return settings.tempUnit === "F" ? "°F" : "°C";
  }

  // OpenWeatherMap units=metric returns wind speed in m/s
  function formatWind(speedMs, settings = getSettings()) {
    if (speedMs === null || speedMs === undefined || Number.isNaN(speedMs)) {
      return { value: "--", unit: "km/h" };
    }
    if (settings.windUnit === "mph") {
      return { value: (speedMs * 2.23694).toFixed(1), unit: "mph" };
    }
    if (settings.windUnit === "ms") {
      return { value: speedMs.toFixed(1), unit: "m/s" };
    }
    return { value: (speedMs * 3.6).toFixed(1), unit: "km/h" };
  }

  function formatPressure(hpa, settings = getSettings()) {
    if (hpa === null || hpa === undefined || Number.isNaN(hpa)) {
      return { value: "--", unit: "hPa" };
    }
    if (settings.pressureUnit === "inhg") {
      return { value: (hpa * 0.02953).toFixed(2), unit: "inHg" };
    }
    return { value: Math.round(hpa), unit: "hPa" };
  }

  function formatUnixHour(unixSec, tzOffsetSec = 0, timeFormat = getSettings().timeFormat) {
    if (!unixSec) return "--";
    const d = new Date((unixSec + tzOffsetSec) * 1000);
    const hh = d.getUTCHours();
    const mm = String(d.getUTCMinutes()).padStart(2, "0");
    if (timeFormat === "24h") {
      return `${String(hh).padStart(2, "0")}:${mm}`;
    }
    const suffix = hh >= 12 ? "pm" : "am";
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${String(h12).padStart(2, "0")}:${mm}${suffix}`;
  }

  function getLocalDateKey(unixSec, tzOffsetSec = 0) {
    const d = new Date((unixSec + tzOffsetSec) * 1000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function getDayLabel(isoDate, index) {
    if (index === 0) return "Today";
    const [y, m, d] = isoDate.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    const names = [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ];
    return names[date.getUTCDay()] || isoDate;
  }

  function mapOwmIconToEmoji(iconCode, weatherId) {
    const isNight = typeof iconCode === "string" && iconCode.endsWith("n");
    if (weatherId >= 200 && weatherId < 300) return "⛈️";
    if (weatherId >= 300 && weatherId < 400) return "🌦️";
    if (weatherId >= 500 && weatherId < 505) return "🌦️";
    if (weatherId === 511) return "🌨️";
    if (weatherId >= 520 && weatherId < 600) return "🌧️";
    if (weatherId >= 600 && weatherId < 700) return "❄️";
    if (weatherId >= 700 && weatherId < 800) return "🌫️";
    if (weatherId === 800) return isNight ? "🌙" : "☀️";
    if (weatherId === 801) return isNight ? "🌙" : "🌤️";
    if (weatherId === 802) return isNight ? "☁️" : "⛅";
    if (weatherId >= 803) return "☁️";
    return isNight ? "🌙" : "☀️";
  }

  function capitalizeWords(text) {
    if (!text) return "";
    return text.replace(/\b\w/g, (c) => c.toUpperCase());
  }

  // Map WMO weather codes (Open-Meteo) to emoji, description, and OWM-compatible metadata
  function mapWmoToWeatherObj(code, isDay = 1) {
    const day = isDay !== 0;
    const suffix = day ? "d" : "n";
    const table = {
      0: { id: 800, main: "Clear", description: "Clear Sky", emoji: day ? "☀️" : "🌙", icon: `01${suffix}` },
      1: { id: 801, main: "Clear", description: "Mainly Clear", emoji: day ? "🌤️" : "🌙", icon: `02${suffix}` },
      2: { id: 802, main: "Clouds", description: "Partly Cloudy", emoji: day ? "⛅" : "☁️", icon: `03${suffix}` },
      3: { id: 804, main: "Clouds", description: "Overcast", emoji: "☁️", icon: `04${suffix}` },
      45: { id: 741, main: "Fog", description: "Foggy", emoji: "🌫️", icon: `50${suffix}` },
      48: { id: 741, main: "Fog", description: "Rime Fog", emoji: "🌫️", icon: `50${suffix}` },
      51: { id: 300, main: "Drizzle", description: "Light Drizzle", emoji: "🌦️", icon: `09${suffix}` },
      53: { id: 301, main: "Drizzle", description: "Moderate Drizzle", emoji: "🌦️", icon: `09${suffix}` },
      55: { id: 302, main: "Drizzle", description: "Dense Drizzle", emoji: "🌧️", icon: `09${suffix}` },
      56: { id: 511, main: "Drizzle", description: "Freezing Drizzle", emoji: "🌨️", icon: `13${suffix}` },
      57: { id: 511, main: "Drizzle", description: "Dense Freezing Drizzle", emoji: "🌨️", icon: `13${suffix}` },
      61: { id: 500, main: "Rain", description: "Light Rain", emoji: "🌦️", icon: `10${suffix}` },
      63: { id: 501, main: "Rain", description: "Moderate Rain", emoji: "🌧️", icon: `10${suffix}` },
      65: { id: 502, main: "Rain", description: "Heavy Rain", emoji: "🌧️", icon: `10${suffix}` },
      66: { id: 511, main: "Rain", description: "Freezing Rain", emoji: "🌨️", icon: `13${suffix}` },
      67: { id: 511, main: "Rain", description: "Heavy Freezing Rain", emoji: "🌨️", icon: `13${suffix}` },
      71: { id: 600, main: "Snow", description: "Light Snow", emoji: "❄️", icon: `13${suffix}` },
      73: { id: 601, main: "Snow", description: "Moderate Snow", emoji: "❄️", icon: `13${suffix}` },
      75: { id: 602, main: "Snow", description: "Heavy Snow", emoji: "❄️", icon: `13${suffix}` },
      77: { id: 611, main: "Snow", description: "Snow Grains", emoji: "❄️", icon: `13${suffix}` },
      80: { id: 520, main: "Rain", description: "Light Showers", emoji: "🌦️", icon: `09${suffix}` },
      81: { id: 521, main: "Rain", description: "Rain Showers", emoji: "🌧️", icon: `09${suffix}` },
      82: { id: 522, main: "Rain", description: "Heavy Showers", emoji: "🌧️", icon: `09${suffix}` },
      85: { id: 620, main: "Snow", description: "Light Snow Showers", emoji: "🌨️", icon: `13${suffix}` },
      86: { id: 621, main: "Snow", description: "Heavy Snow Showers", emoji: "❄️", icon: `13${suffix}` },
      95: { id: 200, main: "Thunderstorm", description: "Thunderstorm", emoji: "⛈️", icon: `11${suffix}` },
      96: { id: 201, main: "Thunderstorm", description: "Thunderstorm & Hail", emoji: "⛈️", icon: `11${suffix}` },
      99: { id: 202, main: "Thunderstorm", description: "Severe Thunderstorm", emoji: "⛈️", icon: `11${suffix}` },
    };
    return table[code] || table[0];
  }

  function describeOwmCondition(weatherObj) {
    const w = weatherObj || {};
    return {
      icon: w.emoji || mapOwmIconToEmoji(w.icon, w.id),
      label: capitalizeWords(w.description || w.main || "Clear"),
      owmIcon: w.icon || "01d",
    };
  }

  function getWindDirectionLabel(deg) {
    if (deg === null || deg === undefined || Number.isNaN(deg)) return "--";
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    return dirs[Math.round(deg / 45) % 8];
  }

  // AQI scale 1..5
  function getAqiLabel(aqi, pm25 = null) {
    const labels = {
      1: "1 (Good)",
      2: "2 (Fair)",
      3: "3 (Moderate)",
      4: "4 (Poor)",
      5: "5 (Very Poor)",
    };
    if (!aqi || !labels[aqi]) return "N/A";
    if (pm25 !== null && pm25 !== undefined) {
      return `${labels[aqi]} • PM2.5 ${pm25.toFixed(1)}`;
    }
    return labels[aqi];
  }

  // Open-Meteo Geocoding API (keyless): search cities by name
  async function searchCities(query) {
    const trimmed = (query || "").trim();
    if (trimmed.length < 2) return [];
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      trimmed
    )}&count=6&language=en&format=json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Geocoding failed (${res.status})`);
    const data = await res.json();
    return (data.results || []).map((item) => ({
      name: item.name,
      country: item.country_code || item.country || "",
      admin1: item.admin1 || "",
      latitude: item.latitude,
      longitude: item.longitude,
    }));
  }

  // BigDataCloud Reverse Geocoding API (keyless)
  async function reverseGeocode(lat, lon) {
    try {
      const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
        lat
      )}&longitude=${encodeURIComponent(lon)}&localityLanguage=en`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Reverse geocode error");
      const data = await res.json();
      const name =
        data.city ||
        data.locality ||
        data.principalSubdivision ||
        `Pin (${Number(lat).toFixed(2)}, ${Number(lon).toFixed(2)})`;
      return {
        name,
        country: data.countryCode || data.countryName || "",
        admin1: data.principalSubdivision || "",
        latitude: Number(lat),
        longitude: Number(lon),
      };
    } catch {
      return {
        name: `Pin (${Number(lat).toFixed(2)}, ${Number(lon).toFixed(2)})`,
        country: "Coordinates",
        admin1: "",
        latitude: Number(lat),
        longitude: Number(lon),
      };
    }
  }

  // Resolve a city object (either by lat/lon or by city name) and fetch Current + 7-day Forecast via Open-Meteo (keyless)
  async function fetchWeatherForCity(cityOrName, force = false) {
    const isString = typeof cityOrName === "string";
    let cityObj = isString ? { name: cityOrName } : { ...cityOrName };
    let hasCoords =
      typeof cityObj.latitude === "number" &&
      typeof cityObj.longitude === "number";

    const initialCacheId = hasCoords
      ? `coords:${cityObj.latitude.toFixed(3)},${cityObj.longitude.toFixed(3)}`
      : `name:${(cityObj.name || "").toLowerCase()}`;

    const cached = weatherCache.get(initialCacheId);
    if (!force && cached && Date.now() - cached.ts < 5 * 60 * 1000) {
      return cached.payload;
    }

    if (!hasCoords) {
      const matches = await searchCities(cityObj.name);
      if (!matches.length) {
        throw new Error(`City not found: ${cityObj.name}`);
      }
      cityObj = { ...matches[0], ...cityObj, latitude: matches[0].latitude, longitude: matches[0].longitude };
      cityObj.country = cityObj.country || matches[0].country;
      cityObj.admin1 = cityObj.admin1 || matches[0].admin1;
      hasCoords = true;
    }

    const lat = cityObj.latitude;
    const lon = cityObj.longitude;

    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${encodeURIComponent(lat)}` +
      `&longitude=${encodeURIComponent(lon)}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m` +
      `&hourly=temperature_2m,precipitation_probability,weather_code,visibility,is_day` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max` +
      `&wind_speed_unit=ms` +
      `&timeformat=unixtime` +
      `&timezone=auto` +
      `&forecast_days=7`;

    const res = await fetch(forecastUrl);
    if (!res.ok) {
      throw new Error(`Open-Meteo forecast failed (${res.status})`);
    }
    const data = await res.json();

    const tzOffset = data.utc_offset_seconds ?? 0;
    const cur = data.current || {};
    const hourly = data.hourly || {};
    const dailyRaw = data.daily || {};
    const curTime = cur.time || Math.floor(Date.now() / 1000);

    const hourlyTimes = hourly.time || [];
    let startIdx = hourlyTimes.findIndex((t) => t >= curTime - 1800);
    if (startIdx < 0) startIdx = 0;

    const forecastList = [];
    for (let i = startIdx; i < Math.min(startIdx + 24, hourlyTimes.length); i++) {
      const w = mapWmoToWeatherObj(
        hourly.weather_code?.[i] ?? 0,
        hourly.is_day?.[i] ?? 1
      );
      const temp = hourly.temperature_2m?.[i];
      forecastList.push({
        dt: hourlyTimes[i],
        main: {
          temp,
          temp_min: temp,
          temp_max: temp,
        },
        pop: (hourly.precipitation_probability?.[i] ?? 0) / 100,
        weather: [w],
      });
    }

    const daily = [];
    const dailyTimes = dailyRaw.time || [];
    for (let i = 0; i < dailyTimes.length; i++) {
      daily.push({
        date: getLocalDateKey(dailyTimes[i], tzOffset),
        minTemp: dailyRaw.temperature_2m_min?.[i],
        maxTemp: dailyRaw.temperature_2m_max?.[i],
        weather: mapWmoToWeatherObj(dailyRaw.weather_code?.[i] ?? 0, 1),
        popMax: Math.round(dailyRaw.precipitation_probability_max?.[i] ?? 0),
      });
    }

    const resolvedCity = {
      name: cityObj.name,
      country: cityObj.country || "",
      admin1: cityObj.admin1 || "",
      latitude: lat,
      longitude: lon,
    };

    const currentData = {
      dt: curTime,
      coord: { lat, lon },
      main: {
        temp: cur.temperature_2m,
        feels_like: cur.apparent_temperature,
        temp_min: daily[0]?.minTemp ?? cur.temperature_2m,
        temp_max: daily[0]?.maxTemp ?? cur.temperature_2m,
        humidity: cur.relative_humidity_2m,
        pressure: cur.surface_pressure,
      },
      wind: {
        speed: cur.wind_speed_10m,
        gust: cur.wind_gusts_10m,
        deg: cur.wind_direction_10m,
      },
      clouds: { all: cur.cloud_cover },
      visibility: hourly.visibility?.[startIdx] ?? null,
      weather: [mapWmoToWeatherObj(cur.weather_code ?? 0, cur.is_day ?? 1)],
      sys: {
        sunrise: dailyRaw.sunrise?.[0] ?? null,
        sunset: dailyRaw.sunset?.[0] ?? null,
        country: resolvedCity.country,
      },
      name: resolvedCity.name,
      timezone: tzOffset,
    };

    const payload = {
      city: resolvedCity,
      current: currentData,
      forecast: {
        city: { timezone: tzOffset },
        list: forecastList,
      },
      daily,
      timezoneOffset: tzOffset,
    };

    weatherCache.set(initialCacheId, { ts: Date.now(), payload });
    weatherCache.set(`coords:${lat.toFixed(3)},${lon.toFixed(3)}`, {
      ts: Date.now(),
      payload,
    });
    return payload;
  }

  // Open-Meteo Air Quality API (keyless)
  async function fetchAirQuality(lat, lon) {
    try {
      const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(
        lat
      )}&longitude=${encodeURIComponent(lon)}&current=european_aqi,pm2_5`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      const euAqi = data.current?.european_aqi;
      const pm25 = data.current?.pm2_5;
      if (euAqi === null || euAqi === undefined) return null;
      let aqiScale = 1;
      if (euAqi > 80) aqiScale = 5;
      else if (euAqi > 60) aqiScale = 4;
      else if (euAqi > 40) aqiScale = 3;
      else if (euAqi > 20) aqiScale = 2;
      return {
        list: [
          {
            main: { aqi: aqiScale },
            components: { pm2_5: pm25 ?? null },
          },
        ],
      };
    } catch {
      return null;
    }
  }

  // RainViewer live precipitation radar metadata (keyless)
  async function fetchRainViewerConfig() {
    if (rainViewerCache && Date.now() - rainViewerCache.ts < 5 * 60 * 1000) {
      return rainViewerCache.data;
    }
    try {
      const res = await fetch("https://api.rainviewer.com/public/weather-maps.json");
      if (!res.ok) return null;
      const json = await res.json();
      const past = json?.radar?.past;
      const latest = Array.isArray(past) && past.length ? past[past.length - 1] : null;
      if (!json?.host || !latest?.path) return null;
      const data = { host: json.host, path: latest.path };
      rainViewerCache = { ts: Date.now(), data };
      return data;
    } catch {
      return null;
    }
  }

  function getWeatherTileUrl(layer, z, x, y) {
    if (layer === "precipitation_new" && rainViewerCache?.data) {
      const { host, path } = rainViewerCache.data;
      return `${host}${path}/256/${z}/${x}/${y}/2/1_1.png`;
    }
    const owmKey = getApiKey();
    if (!owmKey) return "";
    return `https://tile.openweathermap.org/map/${layer}/${z}/${x}/${y}.png?appid=${encodeURIComponent(
      owmKey
    )}`;
  }

  function getBrowserLocation() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("Geolocation not supported"));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
        (err) => reject(err),
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
      );
    });
  }

  // Apply theme immediately on script load
  applyTheme(getSettings().theme);

  global.WeatherApp = {
    DEFAULT_CITY_NAME,
    DEFAULT_SAVED_CITY_NAMES,
    getApiKey,
    setApiKey,
    getSettings,
    saveSettings,
    applyTheme,
    toggleTheme,
    getSelectedCity,
    setSelectedCity,
    getSavedCities,
    saveCity,
    updateSavedCity,
    removeSavedCity,
    isCitySaved,
    resetSavedCities,
    cityKey,
    convertTemp,
    getTempSymbol,
    formatWind,
    formatPressure,
    formatUnixHour,
    getDayLabel,
    describeOwmCondition,
    getWindDirectionLabel,
    getAqiLabel,
    searchCities,
    reverseGeocode,
    fetchWeatherForCity,
    fetchAirQuality,
    fetchRainViewerConfig,
    getWeatherTileUrl,
    getBrowserLocation,
  };
})(window);
