(function () {
  const App = window.WeatherApp;

  const controls = document.querySelectorAll(".segmented-control");
  const darkModeBtn = document.querySelector("#dark-mood");
  const savedSummaryEl = document.querySelector("#saved-cities-summary");
  const resetAllBtn = document.querySelector("#reset-all-btn");
  const toastEl = document.querySelector("#settings-toast");
  const owmKeyInput = document.querySelector("#owm-key-input");
  const saveKeyBtn = document.querySelector("#save-owm-key-btn");
  const clearKeyBtn = document.querySelector("#clear-owm-key-btn");

  let toastTimer = null;

  function showToast(msg = "Settings saved") {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("show");
    }, 1800);
  }

  function updateThemeButtonIcon() {
    darkModeBtn.textContent = App.getSettings().theme === "light" ? "🌙" : "☀️";
  }

  function syncUI() {
    const settings = App.getSettings();
    controls.forEach((group) => {
      const key = group.dataset.setting;
      const val = settings[key];
      group.querySelectorAll("button").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.value === val);
      });
    });

    const saved = App.getSavedCities();
    const current = App.getSelectedCity();
    savedSummaryEl.textContent = `${saved.length} saved ${
      saved.length === 1 ? "city" : "cities"
    } • Current: ${current.name}`;
    if (owmKeyInput) {
      owmKeyInput.value = App.getApiKey();
    }
    updateThemeButtonIcon();
  }

  controls.forEach((group) => {
    const key = group.dataset.setting;
    group.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        App.saveSettings({ [key]: btn.dataset.value });
        syncUI();
        showToast("Settings saved");
      });
    });
  });

  darkModeBtn.addEventListener("click", () => {
    App.toggleTheme();
    syncUI();
    showToast("Theme updated");
  });

  if (saveKeyBtn && owmKeyInput) {
    saveKeyBtn.addEventListener("click", () => {
      const saved = App.setApiKey(owmKeyInput.value);
      syncUI();
      showToast(saved ? "Map overlay key saved locally" : "Map overlay key cleared");
    });
  }

  if (clearKeyBtn) {
    clearKeyBtn.addEventListener("click", () => {
      App.setApiKey("");
      syncUI();
      showToast("Map overlay key cleared");
    });
  }

  resetAllBtn.addEventListener("click", () => {
    App.saveSettings({
      tempUnit: "C",
      windUnit: "kmh",
      pressureUnit: "hpa",
      timeFormat: "12h",
      theme: "dark",
      startupMode: "last",
    });
    App.resetSavedCities();
    App.setSelectedCity({ name: App.DEFAULT_CITY_NAME });
    syncUI();
    showToast("All settings reset to defaults");
  });

  syncUI();
})();

