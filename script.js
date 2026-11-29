(function () {
  const App = window.WeatherApp;

  const searchInput = document.querySelector("#searched-city");
  const searchBtn = document.querySelector("#search-btn");
  const geoBtn = document.querySelector("#geo-btn");
  const suggestionsBox = document.querySelector("#search-suggestions");
  const statusBanner = document.querySelector("#weather-status");

  const cityNameEl = document.querySelector("#city-name");
  const cityDescEl = document.querySelector("#city-description");
  const saveCityBtn = document.querySelector("#save-city-btn");
  const heroTempEl = document.querySelector("#hero-temp");
  const conditionImgEl = document.querySelector("#condition-img");
  const conditionLabelEl = document.querySelector("#condition-label");

  const forecastContainer = document.querySelector("#forecast-container");
  const weekContainer = document.querySelector("#days-in-week-container");
  const forecastHeadingEl = document.querySelector("#forecast-heading");

  const realFeelEl = document.querySelector("#real-feel");
  const windSpeedEl = document.querySelector("#wind-speed");
  const windUnitEl = document.querySelector("#wind-unit");
  const rainChanceEl = document.querySelector("#rain-chance");
  const humidityEl = document.querySelector("#humidity");

  const seeMoreBtn = document.querySelector("#see-more-btn");
  const extraDetailEl = document.querySelector("#air-extra-detail");
  const visibilityEl = document.querySelector("#visibility");
  const pressureEl = document.querySelector("#pressure");
  const pressureUnitEl = document.querySelector("#pressure-unit");
  const cloudCoverEl = document.querySelector("#cloud-cover");
  const windGustsEl = document.querySelector("#wind-gusts");
  const sunTimesEl = document.querySelector("#sun-times");
  const airQualityEl = document.querySelector("#air-quality");

  const darkModeBtn = document.querySelector("#dark-mood");
  const refreshBtn = document.querySelector("#refresh-btn");
  const resetCityBtn = document.querySelector("#reset-city-btn");

  let activeCity = App.getSelectedCity();
  let searchDebounce = null;

  function showStatus(msg, isError = false) {
    if (!msg) {
      statusBanner.className = "status-banner";
      statusBanner.textContent = "";
      return;
    }
    statusBanner.className = `status-banner visible${isError ? " error" : ""}`;
    statusBanner.textContent = msg;
  }

  function updateThemeButtonIcon() {
    darkModeBtn.textContent = App.getSettings().theme === "light" ? "🌙" : "☀️";
  }

  function updateSaveButton() {
    const saved = App.isCitySaved(activeCity);
    saveCityBtn.textContent = saved ? "★ Saved" : "☆ Save";
    saveCityBtn.classList.toggle("saved", saved);
  }

  function renderWeather(payload, aqiData) {
    const settings = App.getSettings();
    const unitSym = App.getTempSymbol(settings);
    const city = payload.city;
    const cur = payload.current;
    const forecastList = payload.forecast.list || [];
    const daily = payload.daily || [];
    const tz = payload.timezoneOffset || 0;

    document.querySelectorAll(".temp-unit-label").forEach((el) => {
      el.textContent = unitSym;
    });

    const curRainProb = Math.round((forecastList[0]?.pop || 0) * 100);
    const cond = App.describeOwmCondition(cur.weather?.[0]);
    const locationMeta = [city.admin1, city.country]
      .filter((v, i, arr) => v && v !== city.name && arr.indexOf(v) === i)
      .join(", ");

    cityNameEl.textContent = city.name;
    cityDescEl.textContent = `${
      locationMeta ? locationMeta + " • " : ""
    }Chance of rain ${curRainProb}%`;
    heroTempEl.textContent = App.convertTemp(cur.main.temp, settings);
    conditionImgEl.textContent = cond.icon;
    conditionLabelEl.textContent = cond.label;

    // Primary Air Conditions
    realFeelEl.textContent = App.convertTemp(cur.main.feels_like, settings);
    const wind = App.formatWind(cur.wind?.speed, settings);
    windSpeedEl.textContent = wind.value;
    windUnitEl.textContent = wind.unit;
    rainChanceEl.textContent = curRainProb;
    humidityEl.textContent = cur.main.humidity ?? "--";

    // Extra Air Conditions ("See More")
    visibilityEl.textContent =
      typeof cur.visibility === "number"
        ? (cur.visibility / 1000).toFixed(1)
        : "--";
    const pressure = App.formatPressure(cur.main.pressure, settings);
    pressureEl.textContent = pressure.value;
    pressureUnitEl.textContent = pressure.unit;
    cloudCoverEl.textContent = cur.clouds?.all ?? "--";

    const gustSpeed = cur.wind?.gust ?? cur.wind?.speed;
    const gusts = App.formatWind(gustSpeed, settings);
    const windDir = App.getWindDirectionLabel(cur.wind?.deg);
    windGustsEl.textContent = `${gusts.value} ${gusts.unit} ${windDir}`;

    const sunrise = cur.sys?.sunrise
      ? App.formatUnixHour(cur.sys.sunrise, tz, settings.timeFormat)
      : "--";
    const sunset = cur.sys?.sunset
      ? App.formatUnixHour(cur.sys.sunset, tz, settings.timeFormat)
      : "--";
    sunTimesEl.textContent = `${sunrise} / ${sunset}`;
    sunTimesEl.style.fontSize = "1rem";

    const aqiEntry = aqiData?.list?.[0];
    airQualityEl.textContent = App.getAqiLabel(
      aqiEntry?.main?.aqi,
      aqiEntry?.components?.pm2_5
    );
    airQualityEl.style.fontSize = "1rem";

    // Today's / Upcoming 3-hour forecast strip (Now + next 11 OpenWeather slots)
    forecastContainer.innerHTML = "";
    const nowCard = document.createElement("div");
    nowCard.className = "forecast-in-time current-slot bold";
    nowCard.innerHTML = `
      <p class="forecast-time">Now</p>
      <p class="forecast-img">${cond.icon}</p>
      <p class="bold"><span class="temperature">${App.convertTemp(
        cur.main.temp,
        settings
      )}</span>${unitSym}</p>
      <p class="forecast-pop">💧 ${curRainProb}%</p>
    `;
    forecastContainer.appendChild(nowCard);

    forecastList.slice(0, 11).forEach((item) => {
      const slotCond = App.describeOwmCondition(item.weather?.[0]);
      const pop = Math.round((item.pop || 0) * 100);
      const card = document.createElement("div");
      card.className = "forecast-in-time";
      card.innerHTML = `
        <p class="forecast-time">${App.formatUnixHour(
          item.dt,
          tz,
          settings.timeFormat
        )}</p>
        <p class="forecast-img">${slotCond.icon}</p>
        <p class="bold"><span class="temperature">${App.convertTemp(
          item.main.temp,
          settings
        )}</span>${unitSym}</p>
        <p class="forecast-pop">💧 ${pop}%</p>
      `;
      forecastContainer.appendChild(card);
    });

    // Multi-day forecast from OpenWeatherMap 5-day / 3-hour list
    if (forecastHeadingEl) {
      forecastHeadingEl.textContent = `${daily.length}-Day Forecast`;
    }
    weekContainer.innerHTML = "";
    daily.forEach((day, i) => {
      const dayCond = App.describeOwmCondition(day.weather);
      const row = document.createElement("div");
      row.className = `day-in-week${i === 0 ? " bold" : ""}`;
      row.innerHTML = `
        <p class="day-name">${App.getDayLabel(day.date, i)}</p>
        <p class="condition"><span>${dayCond.icon}</span> <span>${dayCond.label}</span></p>
        <p class="temp-in-nums">
          <span class="high-temp">${App.convertTemp(day.maxTemp, settings)}</span>${unitSym} /
          <span class="low-temp">${App.convertTemp(day.minTemp, settings)}</span>${unitSym}
        </p>
      `;
      weekContainer.appendChild(row);
    });

    updateSaveButton();
  }

  async function loadCityWeather(cityOrName, force = false) {
    const label =
      typeof cityOrName === "string" ? cityOrName : cityOrName.name || "city";
    showStatus(`Loading live weather for ${label}...`);
    try {
      const payload = await App.fetchWeatherForCity(cityOrName, force);
      activeCity = payload.city;
      App.setSelectedCity(activeCity);
      const aqiData = await App.fetchAirQuality(
        activeCity.latitude,
        activeCity.longitude
      );
      renderWeather(payload, aqiData);
      showStatus("");
    } catch (err) {
      console.error(err);
      showStatus(
        `Could not load weather for ${label}. Check your internet connection and try again.`,
        true
      );
    }
  }

  function closeSuggestions() {
    suggestionsBox.classList.remove("open");
    suggestionsBox.innerHTML = "";
  }

  function renderSuggestions(results) {
    suggestionsBox.innerHTML = "";
    if (!results.length) {
      const empty = document.createElement("div");
      empty.className = "suggestion-sub";
      empty.style.padding = "0.6rem 0.75rem";
      empty.textContent = "No matching cities found.";
      suggestionsBox.appendChild(empty);
      suggestionsBox.classList.add("open");
      return;
    }

    results.forEach((city) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "suggestion-item";
      const sub = [city.admin1, city.country].filter(Boolean).join(", ");
      btn.innerHTML = `
        <span class="bold">${city.name}</span>
        <span class="suggestion-sub">${sub}</span>
      `;
      btn.addEventListener("click", () => {
        searchInput.value = "";
        closeSuggestions();
        loadCityWeather(city);
      });
      suggestionsBox.appendChild(btn);
    });
    suggestionsBox.classList.add("open");
  }

  async function handleSearchSubmit() {
    const query = searchInput.value.trim();
    if (!query) return;
    showStatus(`Searching for "${query}"...`);
    try {
      const results = await App.searchCities(query);
      if (!results.length) {
        showStatus(`No city found matching "${query}".`, true);
        closeSuggestions();
        return;
      }
      if (results.length === 1) {
        searchInput.value = "";
        closeSuggestions();
        await loadCityWeather(results[0]);
      } else {
        showStatus("");
        renderSuggestions(results);
      }
    } catch {
      showStatus("Search failed. Please try again.", true);
    }
  }

  searchInput.addEventListener("input", () => {
    clearTimeout(searchDebounce);
    const query = searchInput.value.trim();
    if (query.length < 2) {
      closeSuggestions();
      return;
    }
    searchDebounce = setTimeout(async () => {
      try {
        const results = await App.searchCities(query);
        if (searchInput.value.trim() === query) {
          renderSuggestions(results);
        }
      } catch {
        closeSuggestions();
      }
    }, 300);
  });

  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSearchSubmit();
    } else if (e.key === "Escape") {
      closeSuggestions();
    }
  });

  searchBtn.addEventListener("click", handleSearchSubmit);

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-input-wrap")) {
      closeSuggestions();
    }
  });

  geoBtn.addEventListener("click", async () => {
    showStatus("Detecting your location...");
    try {
      const { lat, lon } = await App.getBrowserLocation();
      const place = await App.reverseGeocode(lat, lon);
      await loadCityWeather(place);
    } catch {
      showStatus(
        "Location permission denied or unavailable. Search for a city instead.",
        true
      );
    }
  });

  saveCityBtn.addEventListener("click", () => {
    if (App.isCitySaved(activeCity)) {
      App.removeSavedCity(activeCity);
    } else {
      App.saveCity(activeCity);
    }
    updateSaveButton();
  });

  seeMoreBtn.addEventListener("click", () => {
    const isOpen = extraDetailEl.classList.toggle("open");
    seeMoreBtn.textContent = isOpen ? "See Less" : "See More";
  });

  darkModeBtn.addEventListener("click", () => {
    App.toggleTheme();
    updateThemeButtonIcon();
  });

  refreshBtn.addEventListener("click", () => {
    loadCityWeather(activeCity, true);
  });

  resetCityBtn.addEventListener("click", () => {
    searchInput.value = "";
    closeSuggestions();
    loadCityWeather({ name: App.DEFAULT_CITY_NAME });
  });

  updateThemeButtonIcon();
  (async function init() {
    const settings = App.getSettings();
    const hasSavedSelection = localStorage.getItem("weatherApp_selectedCity_v2");
    if (settings.startupMode === "geo" && !hasSavedSelection) {
      try {
        const { lat, lon } = await App.getBrowserLocation();
        const place = await App.reverseGeocode(lat, lon);
        await loadCityWeather(place);
        return;
      } catch {
        // Fall through to saved/default city
      }
    }
    await loadCityWeather(activeCity);
  })();
})();
