(function () {
  const App = window.WeatherApp;

  const searchInput = document.querySelector("#city-search-input");
  const searchBtn = document.querySelector("#city-search-btn");
  const suggestionsBox = document.querySelector("#city-search-suggestions");
  const statusBanner = document.querySelector("#cities-status");
  const citiesGrid = document.querySelector("#cities-grid");
  const previewBody = document.querySelector("#city-preview-body");
  const darkModeBtn = document.querySelector("#dark-mood");
  const resetCitiesBtn = document.querySelector("#reset-cities-btn");

  let savedCities = App.getSavedCities();
  let selectedCity = App.getSelectedCity();
  const cityPayloadMap = new Map();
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

  function renderPreview(city, payload) {
    if (!city) {
      previewBody.innerHTML =
        '<p class="page-subtitle">Add or select a city to inspect its live weather.</p>';
      return;
    }

    if (!payload) {
      previewBody.innerHTML = `<p class="bold">${city.name}</p><p class="page-subtitle">Loading preview...</p>`;
      return;
    }

    const settings = App.getSettings();
    const unitSym = App.getTempSymbol(settings);
    const resolved = payload.city;
    const cur = payload.current;
    const cond = App.describeOwmCondition(cur.weather?.[0]);
    const wind = App.formatWind(cur.wind?.speed, settings);
    const rainProb = Math.round((payload.forecast.list?.[0]?.pop || 0) * 100);

    let nextDaysHtml = "";
    payload.daily.slice(0, 4).forEach((day, i) => {
      const dc = App.describeOwmCondition(day.weather);
      nextDaysHtml += `
        <div class="day-in-week">
          <p class="day-name">${App.getDayLabel(day.date, i)}</p>
          <p class="condition"><span>${dc.icon}</span> <span>${dc.label}</span></p>
          <p class="temp-in-nums">
            <span class="high-temp">${App.convertTemp(
              day.maxTemp,
              settings
            )}</span>${unitSym} /
            <span class="low-temp">${App.convertTemp(
              day.minTemp,
              settings
            )}</span>${unitSym}
          </p>
        </div>
      `;
    });

    previewBody.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; padding:0;">
        <div style="padding:0;">
          <h2 class="bold" style="font-size:1.5rem;">${resolved.name}</h2>
          <p class="page-subtitle">${[resolved.admin1, resolved.country]
            .filter(Boolean)
            .join(", ")}</p>
        </div>
        <div style="text-align:right; padding:0;">
          <span style="font-size:2.5rem;">${cond.icon}</span>
          <p class="bold" style="font-size:1.85rem;">${App.convertTemp(
            cur.main.temp,
            settings
          )}${unitSym}</p>
        </div>
      </div>

      <p style="margin:0.55rem 0; font-size:0.9rem;">${cond.label} • Feels like ${App.convertTemp(
      cur.main.feels_like,
      settings
    )}${unitSym}</p>

      <div class="grid grid--2-cols" style="gap:0.5rem; padding:0; margin:0.75rem 0;">
        <div class="air-stat">
          <p class="air-stat-label">🌪️ Wind</p>
          <p class="air-stat-val" style="font-size:1.05rem;">${wind.value} ${wind.unit}</p>
        </div>
        <div class="air-stat">
          <p class="air-stat-label">💧 Rain / Humidity</p>
          <p class="air-stat-val" style="font-size:1.05rem;">${rainProb}% / ${
      cur.main.humidity
    }%</p>
        </div>
      </div>

      <p class="section-heading" style="margin-top:0.75rem;">Upcoming Days</p>
      <div class="days-in-week-container" style="padding-top:0.25rem;">
        ${nextDaysHtml}
      </div>

      <div style="display:flex; gap:0.5rem; margin-top:0.9rem; padding:0;">
        <button class="btn-small primary" id="open-weather-btn" type="button" style="flex:1; padding:0.55rem;">
          Open in Weather
        </button>
        <button class="btn-small" id="open-map-btn" type="button" style="flex:1; padding:0.55rem;">
          Show on Map
        </button>
      </div>
    `;

    previewBody
      .querySelector("#open-weather-btn")
      .addEventListener("click", () => {
        App.setSelectedCity(resolved);
        window.location.href = "index.html";
      });

    previewBody.querySelector("#open-map-btn").addEventListener("click", () => {
      App.setSelectedCity(resolved);
      window.location.href = "map.html";
    });
  }

  function renderCitiesGrid() {
    const settings = App.getSettings();
    const unitSym = App.getTempSymbol(settings);
    const activeKey = App.cityKey(selectedCity);

    if (!savedCities.length) {
      citiesGrid.innerHTML = `
        <div class="container" style="padding:1.25rem; grid-column:1/-1;">
          <p class="bold">No saved cities yet</p>
          <p class="page-subtitle" style="margin-top:0.35rem;">Search above to add cities or click Reset Defaults.</p>
        </div>
      `;
      renderPreview(null, null);
      return;
    }

    citiesGrid.innerHTML = "";
    savedCities.forEach((city) => {
      const key = App.cityKey(city);
      const entry = cityPayloadMap.get(key);
      const card = document.createElement("div");
      const isSelected =
        key === activeKey ||
        city.name.toLowerCase() === (selectedCity.name || "").toLowerCase();
      card.className = `city-card container${isSelected ? " selected" : ""}`;

      if (!entry || entry.loading) {
        card.innerHTML = `
          <div class="city-card-top">
            <div style="padding:0;">
              <p class="city-card-name">${city.name}</p>
              <p class="city-card-country">${city.country || "Resolving..."}</p>
            </div>
            <p class="city-card-temp">--</p>
          </div>
          <div class="city-card-bottom">
            <span>Loading weather...</span>
            <button class="btn-small danger remove-btn" type="button">✕</button>
          </div>
        `;
      } else if (entry.error) {
        card.innerHTML = `
          <div class="city-card-top">
            <div style="padding:0;">
              <p class="city-card-name">${city.name}</p>
              <p class="city-card-country">${city.country || ""}</p>
            </div>
            <p class="city-card-temp">⚠️</p>
          </div>
          <div class="city-card-bottom">
            <span>Could not fetch data</span>
            <button class="btn-small danger remove-btn" type="button">✕</button>
          </div>
        `;
      } else {
        const payload = entry.payload;
        const cur = payload.current;
        const cond = App.describeOwmCondition(cur.weather?.[0]);
        const localTime = App.formatUnixHour(
          cur.dt,
          payload.timezoneOffset,
          settings.timeFormat
        );
        const today = payload.daily[0];
        const hi = App.convertTemp(today?.maxTemp ?? cur.main.temp_max, settings);
        const lo = App.convertTemp(today?.minTemp ?? cur.main.temp_min, settings);

        card.innerHTML = `
          <div class="city-card-top">
            <div style="padding:0;">
              <p class="city-card-name">${payload.city.name}</p>
              <p class="city-card-country">${payload.city.country || ""} • ${localTime}</p>
            </div>
            <p class="city-card-temp">${cond.icon} ${App.convertTemp(
          cur.main.temp,
          settings
        )}${unitSym}</p>
          </div>
          <div class="city-card-bottom">
            <span>${cond.label} • H:${hi}° L:${lo}°</span>
            <div class="city-card-actions">
              <button class="btn-small danger remove-btn" type="button" title="Remove city">✕</button>
            </div>
          </div>
        `;
      }

      card.addEventListener("click", (e) => {
        if (e.target.closest(".remove-btn")) return;
        const resolved = entry?.payload?.city || city;
        selectedCity = resolved;
        App.setSelectedCity(resolved);
        renderCitiesGrid();
        renderPreview(resolved, entry?.payload);
      });

      card.querySelector(".remove-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        savedCities = App.removeSavedCity(city);
        if (
          App.cityKey(selectedCity) === key ||
          selectedCity.name.toLowerCase() === city.name.toLowerCase()
        ) {
          selectedCity = savedCities[0] || { name: App.DEFAULT_CITY_NAME };
          if (savedCities[0]) App.setSelectedCity(selectedCity);
        }
        renderCitiesGrid();
        const selEntry = cityPayloadMap.get(App.cityKey(selectedCity));
        renderPreview(savedCities.length ? selectedCity : null, selEntry?.payload);
      });

      citiesGrid.appendChild(card);
    });
  }

  async function loadAllCitiesWeather() {
    savedCities.forEach((c) => {
      const k = App.cityKey(c);
      if (!cityPayloadMap.has(k)) {
        cityPayloadMap.set(k, { loading: true });
      }
    });
    renderCitiesGrid();

    await Promise.all(
      savedCities.map(async (city) => {
        const oldKey = App.cityKey(city);
        try {
          const payload = await App.fetchWeatherForCity(city);
          App.updateSavedCity(payload.city);
          const newKey = App.cityKey(payload.city);
          cityPayloadMap.delete(oldKey);
          cityPayloadMap.set(newKey, { loading: false, payload });
        } catch {
          cityPayloadMap.set(oldKey, { loading: false, error: true });
        }
      })
    );

    savedCities = App.getSavedCities();
    const matched = savedCities.find(
      (c) =>
        App.cityKey(c) === App.cityKey(selectedCity) ||
        c.name.toLowerCase() === (selectedCity.name || "").toLowerCase()
    );
    if (matched) {
      selectedCity = matched;
    } else if (savedCities[0]) {
      selectedCity = savedCities[0];
    }

    renderCitiesGrid();
    const activeEntry = cityPayloadMap.get(App.cityKey(selectedCity));
    renderPreview(savedCities.length ? selectedCity : null, activeEntry?.payload);
  }

  async function addCity(city) {
    const added = App.saveCity(city);
    savedCities = App.getSavedCities();
    selectedCity = city;
    App.setSelectedCity(city);
    showStatus(
      added
        ? `Added ${city.name} to your saved cities.`
        : `${city.name} is already saved.`
    );
    await loadAllCitiesWeather();
    setTimeout(() => showStatus(""), 2500);
  }

  function closeSuggestions() {
    suggestionsBox.classList.remove("open");
    suggestionsBox.innerHTML = "";
  }

  function renderSuggestions(results) {
    suggestionsBox.innerHTML = "";
    if (!results.length) {
      suggestionsBox.innerHTML =
        '<div class="suggestion-sub" style="padding:0.6rem 0.75rem;">No matching cities found.</div>';
      suggestionsBox.classList.add("open");
      return;
    }
    results.forEach((city) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "suggestion-item";
      const sub = [city.admin1, city.country].filter(Boolean).join(", ");
      btn.innerHTML = `<span class="bold">${city.name}</span><span class="suggestion-sub">${sub}</span>`;
      btn.addEventListener("click", () => {
        searchInput.value = "";
        closeSuggestions();
        addCity(city);
      });
      suggestionsBox.appendChild(btn);
    });
    suggestionsBox.classList.add("open");
  }

  async function handleSearchAdd() {
    const query = searchInput.value.trim();
    if (!query) return;
    try {
      const results = await App.searchCities(query);
      if (!results.length) {
        showStatus(`No city found for "${query}".`, true);
        return;
      }
      if (results.length === 1) {
        searchInput.value = "";
        closeSuggestions();
        await addCity(results[0]);
      } else {
        renderSuggestions(results);
      }
    } catch {
      showStatus("City search failed. Please check your connection.", true);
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
      handleSearchAdd();
    } else if (e.key === "Escape") {
      closeSuggestions();
    }
  });

  searchBtn.addEventListener("click", handleSearchAdd);

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-input-wrap")) {
      closeSuggestions();
    }
  });

  darkModeBtn.addEventListener("click", () => {
    App.toggleTheme();
    updateThemeButtonIcon();
  });

  resetCitiesBtn.addEventListener("click", () => {
    savedCities = App.resetSavedCities();
    selectedCity = savedCities[0];
    App.setSelectedCity(selectedCity);
    showStatus("Restored default cities.");
    loadAllCitiesWeather();
    setTimeout(() => showStatus(""), 2000);
  });

  updateThemeButtonIcon();
  loadAllCitiesWeather();
})();
