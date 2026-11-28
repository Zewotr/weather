(function () {
  const App = window.WeatherApp;

  const controls = document.querySelectorAll(".segmented-control");
  const darkModeBtn = document.querySelector("#dark-mood");
  const savedSummaryEl = document.querySelector("#saved-cities-summary");
  const resetAllBtn = document.querySelector("#reset-all-btn");
  const toastEl = document.querySelector("#settings-toast");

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

