// Shared state, settings, OpenWeatherMap API integration, and formatters
(function (global) {
  const OWM_API_KEY = "49fb92373d4f63afe0d912ee8144675f";

  const STORAGE_KEYS = {
    SETTINGS: "weatherApp_settings_v2",
    SELECTED_CITY: "weatherApp_selectedCity_v2",
    SAVED_CITIES: "weatherApp_savedCities_v2",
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

  // In-memory cache to avoid redundant OpenWeatherMap calls in one session
  const weatherCache = new Map();

  function safeParse(json, fallback) {
    try {
      const parsed = JSON.parse(json);
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }

  function getApiKey() {
    return OWM_API_KEY;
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

  function describeOwmCondition(weatherObj) {
    const w = weatherObj || {};
    return {
      icon: mapOwmIconToEmoji(w.icon, w.id),
      label: capitalizeWords(w.description || w.main || "Clear"),
      owmIcon: w.icon || "01d",
    };
  }

  function getWindDirectionLabel(deg) {
    if (deg === null || deg === undefined || Number.isNaN(deg)) return "--";
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    return dirs[Math.round(deg / 45) % 8];
  }

  // OpenWeatherMap AQI scale is 1..5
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

  // OpenWeatherMap Geocoding API: search cities by name
  async function searchCities(query) {
    const trimmed = (query || "").trim();
    if (trimmed.length < 2) return [];
    const url = `https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(
      trimmed
    )}&limit=6&appid=${OWM_API_KEY}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`OpenWeather geocoding failed (${res.status})`);
    const results = await res.json();
    return (results || []).map((item) => ({
      name: item.name,
      country: item.country || "",
      admin1: item.state || "",
      latitude: item.lat,
      longitude: item.lon,
    }));
  }

  // OpenWeatherMap Reverse Geocoding API
  async function reverseGeocode(lat, lon) {
    try {
      const url = `https://api.openweathermap.org/geo/1.0/reverse?lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lon)}&limit=1&appid=${OWM_API_KEY}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Reverse geocode error");
      const data = await res.json();
      const first = data?.[0];
      if (!first) throw new Error("No place found");
      return {
        name: first.name || `Location (${Number(lat).toFixed(2)}, ${Number(lon).toFixed(2)})`,
        country: first.country || "",
        admin1: first.state || "",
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

  // Build daily summaries from OpenWeatherMap 5-day / 3-hour forecast
  function buildDailyForecast(currentData, forecastData) {
    const tzOffset = forecastData?.city?.timezone ?? currentData?.timezone ?? 0;
    const list = forecastData?.list || [];
    const groups = new Map();

    list.forEach((item) => {
      const dateKey = getLocalDateKey(item.dt, tzOffset);
      if (!groups.has(dateKey)) {
        groups.set(dateKey, []);
      }
      groups.get(dateKey).push(item);
    });

    const todayKey = getLocalDateKey(currentData.dt, tzOffset);
    const days = [];

    for (const [dateKey, items] of groups.entries()) {
      let minTemp = Math.min(...items.map((x) => x.main.temp_min));
      let maxTemp = Math.max(...items.map((x) => x.main.temp_max));
      if (dateKey === todayKey) {
        minTemp = Math.min(minTemp, currentData.main.temp_min, currentData.main.temp);
        maxTemp = Math.max(maxTemp, currentData.main.temp_max, currentData.main.temp);
      }

      // Pick midday item (around 12:00-15:00 local time) for representative icon/condition
      let rep = items[0];
      let bestDist = Infinity;
      items.forEach((item) => {
        const h = new Date((item.dt + tzOffset) * 1000).getUTCHours();
        const dist = Math.abs(h - 13);
        if (dist < bestDist) {
          bestDist = dist;
          rep = item;
        }
      });

      const weatherObj =
        dateKey === todayKey && currentData.weather?.[0]
          ? currentData.weather[0]
          : rep.weather?.[0];

      days.push({
        date: dateKey,
        minTemp,
        maxTemp,
        weather: weatherObj,
        popMax: Math.round(Math.max(...items.map((x) => x.pop || 0)) * 100),
      });
    }

    return days.slice(0, 6);
  }

  // Resolve a city object (either by lat/lon or by city name) and fetch Current + 5-day Forecast
  async function fetchWeatherForCity(cityOrName, force = false) {
    const isString = typeof cityOrName === "string";
    const cityObj = isString ? { name: cityOrName } : { ...cityOrName };
    const hasCoords =
      typeof cityObj.latitude === "number" &&
      typeof cityObj.longitude === "number";

    const cacheId = hasCoords
      ? `coords:${cityObj.latitude.toFixed(3)},${cityObj.longitude.toFixed(3)}`
      : `name:${(cityObj.name || "").toLowerCase()}`;

    const cached = weatherCache.get(cacheId);
    if (!force && cached && Date.now() - cached.ts < 5 * 60 * 1000) {
      return cached.payload;
    }

    const currentQuery = hasCoords
      ? `lat=${encodeURIComponent(cityObj.latitude)}&lon=${encodeURIComponent(
          cityObj.longitude
        )}`
      : `q=${encodeURIComponent(cityObj.name)}`;

    const currentUrl = `https://api.openweathermap.org/data/2.5/weather?${currentQuery}&units=metric&appid=${OWM_API_KEY}`;
    const currentRes = await fetch(currentUrl);
    if (!currentRes.ok) {
      throw new Error(`OpenWeather current API failed (${currentRes.status})`);
    }
    const currentData = await currentRes.json();

    const lat = currentData.coord.lat;
    const lon = currentData.coord.lon;

    const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lon)}&units=metric&appid=${OWM_API_KEY}`;
    const forecastRes = await fetch(forecastUrl);
    if (!forecastRes.ok) {
      throw new Error(`OpenWeather forecast API failed (${forecastRes.status})`);
    }
    const forecastData = await forecastRes.json();

    const resolvedCity = {
      name: cityObj.name && hasCoords ? cityObj.name : currentData.name || cityObj.name,
      country: cityObj.country || currentData.sys?.country || "",
      admin1: cityObj.admin1 || "",
      latitude: lat,
      longitude: lon,
    };

    const payload = {
      city: resolvedCity,
      current: currentData,
      forecast: forecastData,
      daily: buildDailyForecast(currentData, forecastData),
      timezoneOffset: currentData.timezone ?? forecastData.city?.timezone ?? 0,
    };

    weatherCache.set(cacheId, { ts: Date.now(), payload });
    weatherCache.set(`coords:${lat.toFixed(3)},${lon.toFixed(3)}`, {
      ts: Date.now(),
      payload,
    });
    return payload;
  }

  async function fetchAirQuality(lat, lon) {
    try {
      const url = `https://api.openweathermap.org/data/2.5/air_pollution?lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lon)}&appid=${OWM_API_KEY}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  function getWeatherTileUrl(layer, z, x, y) {
    return `https://tile.openweathermap.org/map/${layer}/${z}/${x}/${y}.png?appid=${OWM_API_KEY}`;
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
    getWeatherTileUrl,
    getBrowserLocation,
  };
})(window);
