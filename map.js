(function () {
  const App = window.WeatherApp;

  const viewport = document.querySelector("#map-viewport");
  const tilesLayer = document.querySelector("#map-tiles-layer");
  const weatherLayer = document.querySelector("#map-weather-layer");
  const markersLayer = document.querySelector("#map-markers-layer");
  const layerBar = document.querySelector("#map-layer-bar");
  const selectedCardEl = document.querySelector("#map-selected-card");
  const cityListEl = document.querySelector("#map-city-list");
  const statusBanner = document.querySelector("#map-status");
  const coordsReadout = document.querySelector("#map-coords-readout");

  const searchInput = document.querySelector("#map-search-input");
  const searchBtn = document.querySelector("#map-search-btn");
  const suggestionsBox = document.querySelector("#map-search-suggestions");

  const zoomInBtn = document.querySelector("#zoom-in-btn");
  const zoomOutBtn = document.querySelector("#zoom-out-btn");
  const geoBtn = document.querySelector("#map-geo-btn");
  const darkModeBtn = document.querySelector("#dark-mood");

  const TILE_SIZE = 256;
  const MIN_ZOOM = 2;
  const MAX_ZOOM = 14;

  let activeCity = App.getSelectedCity();
  let savedCities = App.getSavedCities();
  const payloadByKey = new Map();

  let centerLat =
    typeof activeCity.latitude === "number" ? activeCity.latitude : 20;
  let centerLon =
    typeof activeCity.longitude === "number" ? activeCity.longitude : 0;
  let zoom = typeof activeCity.latitude === "number" ? 5 : 3;
  let activeWeatherOverlay = "";

  let isDragging = false;
  let pointerStart = null;
  let dragMoved = false;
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

  function clampLat(lat) {
    return Math.max(-85.0511, Math.min(85.0511, lat));
  }

  function wrapLon(lon) {
    return ((((lon + 180) % 360) + 360) % 360) - 180;
  }

  function latLonToWorldPx(lat, lon, z) {
    const scale = TILE_SIZE * Math.pow(2, z);
    const x = ((lon + 180) / 360) * scale;
    const rad = (clampLat(lat) * Math.PI) / 180;
    const sinLat = Math.sin(rad);
    const y =
      (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
    return { x, y };
  }

  function worldPxToLatLon(wx, wy, z) {
    const scale = TILE_SIZE * Math.pow(2, z);
    const lon = wrapLon((wx / scale) * 360 - 180);
    const n = Math.PI - (2 * Math.PI * wy) / scale;
    const lat = clampLat(
      (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))
    );
    return { lat, lon };
  }

  function getBaseTileUrl(z, x, y) {
    const sub = ["a", "b", "c", "d"][Math.abs(x + y) % 4];
    const theme = App.getSettings().theme;
    if (theme === "light") {
      return `https://${sub}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png`;
    }
    return `https://${sub}.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png`;
  }

  function renderMap() {
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!width || !height) return;

    const centerPx = latLonToWorldPx(centerLat, centerLon, zoom);
    const topLeftX = centerPx.x - width / 2;
    const topLeftY = centerPx.y - height / 2;
    const numTiles = Math.pow(2, zoom);

    const minTileX = Math.floor(topLeftX / TILE_SIZE);
    const maxTileX = Math.floor((topLeftX + width) / TILE_SIZE);
    const minTileY = Math.max(0, Math.floor(topLeftY / TILE_SIZE));
    const maxTileY = Math.min(
      numTiles - 1,
      Math.floor((topLeftY + height) / TILE_SIZE)
    );

    tilesLayer.innerHTML = "";
    weatherLayer.innerHTML = "";

    for (let ty = minTileY; ty <= maxTileY; ty++) {
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        const wrappedX = ((tx % numTiles) + numTiles) % numTiles;
        const leftPx = `${Math.round(tx * TILE_SIZE - topLeftX)}px`;
        const topPx = `${Math.round(ty * TILE_SIZE - topLeftY)}px`;

        const img = document.createElement("img");
        img.className = "map-tile";
        img.alt = "";
        img.draggable = false;
        img.style.left = leftPx;
        img.style.top = topPx;
        img.src = getBaseTileUrl(zoom, wrappedX, ty);
        img.onerror = function () {
          if (!this.dataset.fallback) {
            this.dataset.fallback = "1";
            this.src = `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`;
          } else {
            this.style.display = "none";
          }
        };
        tilesLayer.appendChild(img);

        if (activeWeatherOverlay) {
          const tileUrl = App.getWeatherTileUrl(
            activeWeatherOverlay,
            zoom,
            wrappedX,
            ty
          );
          if (tileUrl) {
            const wImg = document.createElement("img");
            wImg.className = "map-tile";
            wImg.alt = "";
            wImg.draggable = false;
            wImg.style.left = leftPx;
            wImg.style.top = topPx;
            wImg.style.opacity = "0.75";
            wImg.src = tileUrl;
            wImg.onerror = function () {
              this.style.display = "none";
            };
            weatherLayer.appendChild(wImg);
          }
        }
      }
    }

    renderMarkers(topLeftX, topLeftY, width, height);
  }

  function renderMarkers(topLeftX, topLeftY, width, height) {
    const settings = App.getSettings();
    const unitSym = App.getTempSymbol(settings);
    const scale = TILE_SIZE * Math.pow(2, zoom);

    const markerCities = [...savedCities];
    const activeKey = App.cityKey(activeCity);
    if (
      typeof activeCity.latitude === "number" &&
      !markerCities.some((c) => App.cityKey(c) === activeKey)
    ) {
      markerCities.push(activeCity);
    }

    markersLayer.innerHTML = "";
    markerCities.forEach((city) => {
      if (
        typeof city.latitude !== "number" ||
        typeof city.longitude !== "number"
      ) {
        return;
      }
      const key = App.cityKey(city);
      const isActive = key === activeKey;
      const world = latLonToWorldPx(city.latitude, city.longitude, zoom);

      let screenX = world.x - topLeftX;
      if (screenX < -100) screenX += scale;
      if (screenX > width + 100) screenX -= scale;
      const screenY = world.y - topLeftY;

      if (
        screenX < -120 ||
        screenX > width + 120 ||
        screenY < -80 ||
        screenY > height + 80
      ) {
        return;
      }

      const payload = payloadByKey.get(key);
      let badgeText = city.name;
      if (payload?.current) {
        const cur = payload.current;
        const cond = App.describeOwmCondition(cur.weather?.[0]);
        const temp = App.convertTemp(cur.main.temp, settings);
        badgeText = `${cond.icon} ${city.name} ${temp}${unitSym}`;
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `map-marker${isActive ? " active" : ""}`;
      btn.style.left = `${Math.round(screenX)}px`;
      btn.style.top = `${Math.round(screenY)}px`;
      btn.textContent = badgeText;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        selectLocation(city, false);
      });
      markersLayer.appendChild(btn);
    });
  }

  function renderSelectedCard(city, payload) {
    if (!payload) {
      selectedCardEl.innerHTML = `<p class="bold">${city.name}</p><p class="page-subtitle">Fetching live weather data...</p>`;
      return;
    }
    const settings = App.getSettings();
    const unitSym = App.getTempSymbol(settings);
    const resolved = payload.city;
    const cur = payload.current;
    const cond = App.describeOwmCondition(cur.weather?.[0]);
    const wind = App.formatWind(cur.wind?.speed, settings);
    const rainProb = Math.round((payload.forecast.list?.[0]?.pop || 0) * 100);
    const saved = App.isCitySaved(resolved);

    selectedCardEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; padding:0;">
        <div style="padding:0;">
          <p class="bold" style="font-size:1.15rem;">${resolved.name}</p>
          <p class="page-subtitle">${
            [resolved.admin1, resolved.country].filter(Boolean).join(", ") ||
            `${resolved.latitude.toFixed(2)}, ${resolved.longitude.toFixed(2)}`
          }</p>
        </div>
        <p class="bold" style="font-size:1.5rem;">${cond.icon} ${App.convertTemp(
      cur.main.temp,
      settings
    )}${unitSym}</p>
      </div>
      <p style="font-size:0.85rem; margin:0.4rem 0;">
        ${cond.label} • Feels ${App.convertTemp(
      cur.main.feels_like,
      settings
    )}${unitSym} • Wind ${wind.value} ${wind.unit} • Rain ${rainProb}%
      </p>
      <div style="display:flex; gap:0.45rem; margin-top:0.6rem; padding:0;">
        <button class="btn-small primary" id="map-open-weather" type="button" style="flex:1;">Open in Weather</button>
        <button class="btn-small" id="map-save-city" type="button">${
          saved ? "★ Saved" : "☆ Save"
        }</button>
      </div>
    `;

    selectedCardEl
      .querySelector("#map-open-weather")
      .addEventListener("click", () => {
        App.setSelectedCity(resolved);
        window.location.href = "index.html";
      });

    selectedCardEl
      .querySelector("#map-save-city")
      .addEventListener("click", () => {
        if (App.isCitySaved(resolved)) {
          App.removeSavedCity(resolved);
        } else {
          App.saveCity(resolved);
        }
        savedCities = App.getSavedCities();
        renderSelectedCard(resolved, payload);
        renderCityList();
        renderMap();
      });
  }

  function renderCityList() {
    const settings = App.getSettings();
    const unitSym = App.getTempSymbol(settings);
    const activeKey = App.cityKey(activeCity);

    cityListEl.innerHTML = "";
    savedCities.forEach((city) => {
      const key = App.cityKey(city);
      const payload = payloadByKey.get(key);
      const btn = document.createElement("button");
      btn.type = "button";
      const isActive =
        key === activeKey ||
        city.name.toLowerCase() === (activeCity.name || "").toLowerCase();
      btn.className = `map-city-item${isActive ? " active" : ""}`;

      let rightText = "--";
      if (payload?.current) {
        const cur = payload.current;
        const cond = App.describeOwmCondition(cur.weather?.[0]);
        rightText = `${cond.icon} ${App.convertTemp(
          cur.main.temp,
          settings
        )}${unitSym}`;
      }

      btn.innerHTML = `
        <span><strong>${city.name}</strong> <span class="page-subtitle">${
        city.country || ""
      }</span></span>
        <span class="bold">${rightText}</span>
      `;
      btn.addEventListener("click", () => {
        selectLocation(city, true);
      });
      cityListEl.appendChild(btn);
    });
  }

  async function selectLocation(city, recenter = true) {
    activeCity = city;
    const existingKey = App.cityKey(city);
    const cached = payloadByKey.get(existingKey);

    if (cached) {
      activeCity = cached.city;
      App.setSelectedCity(activeCity);
      if (recenter) {
        centerLat = activeCity.latitude;
        centerLon = activeCity.longitude;
        if (zoom < 5) zoom = 6;
      }
      coordsReadout.textContent = `${activeCity.name} (${activeCity.latitude.toFixed(
        2
      )}, ${activeCity.longitude.toFixed(
        2
      )}) • Click anywhere to inspect weather`;
      renderSelectedCard(activeCity, cached);
      renderCityList();
      renderMap();
      return;
    }

    renderSelectedCard(city, null);
    renderCityList();
    renderMap();

    try {
      const payload = await App.fetchWeatherForCity(city);
      const resolved = payload.city;
      const newKey = App.cityKey(resolved);
      payloadByKey.set(newKey, payload);
      activeCity = resolved;
      App.setSelectedCity(resolved);

      if (recenter) {
        centerLat = resolved.latitude;
        centerLon = resolved.longitude;
        if (zoom < 5) zoom = 6;
      }
      coordsReadout.textContent = `${resolved.name} (${resolved.latitude.toFixed(
        2
      )}, ${resolved.longitude.toFixed(
        2
      )}) • Click anywhere to inspect weather`;

      renderSelectedCard(resolved, payload);
      renderCityList();
      renderMap();
      showStatus("");
    } catch {
      showStatus(`Failed to fetch weather for ${city.name}.`, true);
    }
  }

  async function preloadSavedCities() {
    renderCityList();
    await Promise.all(
      savedCities.map(async (city) => {
        const oldKey = App.cityKey(city);
        if (payloadByKey.has(oldKey)) return;
        try {
          const payload = await App.fetchWeatherForCity(city);
          App.updateSavedCity(payload.city);
          payloadByKey.set(App.cityKey(payload.city), payload);
        } catch {
          // Ignore individual failures
        }
      })
    );
    savedCities = App.getSavedCities();
    renderCityList();
    renderMap();
  }

  // Weather overlay layer selector
  layerBar.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      activeWeatherOverlay = btn.dataset.layer || "";
      layerBar.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
      if (activeWeatherOverlay === "precipitation_new") {
        showStatus("Loading live RainViewer radar...");
        const cfg = await App.fetchRainViewerConfig();
        showStatus(
          cfg ? "" : "Rain radar tiles are temporarily unavailable.",
          !cfg
        );
      } else if (activeWeatherOverlay && !App.getApiKey()) {
        showStatus(
          "Temp, Clouds & Wind overlays require an optional OpenWeatherMap key in Settings. Rain radar works without a key."
        );
      } else {
        showStatus("");
      }
      renderMap();
    });
  });

  // Pan & Click interactions on map viewport
  viewport.addEventListener("pointerdown", (e) => {
    if (
      e.target.closest(".map-controls") ||
      e.target.closest(".map-marker") ||
      e.target.closest(".map-layer-bar")
    ) {
      return;
    }
    isDragging = true;
    dragMoved = false;
    pointerStart = {
      x: e.clientX,
      y: e.clientY,
      centerPx: latLonToWorldPx(centerLat, centerLon, zoom),
    };
    viewport.setPointerCapture(e.pointerId);
  });

  viewport.addEventListener("pointermove", (e) => {
    if (!isDragging || !pointerStart) return;
    const dx = e.clientX - pointerStart.x;
    const dy = e.clientY - pointerStart.y;
    if (Math.hypot(dx, dy) > 5) {
      dragMoved = true;
    }
    const maxY = TILE_SIZE * Math.pow(2, zoom);
    const nextX = pointerStart.centerPx.x - dx;
    const nextY = Math.max(0, Math.min(maxY, pointerStart.centerPx.y - dy));
    const nextLatLon = worldPxToLatLon(nextX, nextY, zoom);
    centerLat = nextLatLon.lat;
    centerLon = nextLatLon.lon;
    renderMap();
  });

  viewport.addEventListener("pointerup", async (e) => {
    if (!isDragging) return;
    isDragging = false;
    if (viewport.hasPointerCapture(e.pointerId)) {
      viewport.releasePointerCapture(e.pointerId);
    }
    if (!dragMoved) {
      const rect = viewport.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;
      const centerPx = latLonToWorldPx(centerLat, centerLon, zoom);
      const worldX = centerPx.x - rect.width / 2 + clickX;
      const worldY = centerPx.y - rect.height / 2 + clickY;
      const { lat, lon } = worldPxToLatLon(worldX, worldY, zoom);
      showStatus(`Inspecting (${lat.toFixed(2)}, ${lon.toFixed(2)})...`);
      const place = await App.reverseGeocode(lat, lon);
      await selectLocation(place, false);
    }
    pointerStart = null;
  });

  viewport.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 1 : -1;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom + delta));
      if (nextZoom === zoom) return;
      zoom = nextZoom;
      renderMap();
    },
    { passive: false }
  );

  zoomInBtn.addEventListener("click", () => {
    if (zoom < MAX_ZOOM) {
      zoom++;
      renderMap();
    }
  });

  zoomOutBtn.addEventListener("click", () => {
    if (zoom > MIN_ZOOM) {
      zoom--;
      renderMap();
    }
  });

  geoBtn.addEventListener("click", async () => {
    showStatus("Finding your location...");
    try {
      const { lat, lon } = await App.getBrowserLocation();
      const place = await App.reverseGeocode(lat, lon);
      zoom = 8;
      await selectLocation(place, true);
    } catch {
      showStatus("Location unavailable or permission denied.", true);
    }
  });

  darkModeBtn.addEventListener("click", () => {
    App.toggleTheme();
    updateThemeButtonIcon();
    renderMap();
  });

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
        zoom = 7;
        selectLocation(city, true);
      });
      suggestionsBox.appendChild(btn);
    });
    suggestionsBox.classList.add("open");
  }

  async function handleSearch() {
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
        zoom = 7;
        await selectLocation(results[0], true);
      } else {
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
      handleSearch();
    } else if (e.key === "Escape") {
      closeSuggestions();
    }
  });

  searchBtn.addEventListener("click", handleSearch);

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-input-wrap")) {
      closeSuggestions();
    }
  });

  window.addEventListener("resize", renderMap);

  updateThemeButtonIcon();
  selectLocation(activeCity, true);
  preloadSavedCities();
})();
