(() => {
  const root = document.documentElement;
  const themeKey = 'stoepsit-theme';
  const hourKey = 'stoepsit-hour';
  const themes = ['light', 'dark', 'stoepsit'];
  const hourModes = ['auto', 'day', 'evening', 'night'];
  const themeColours = { light: '#f5f2e9', dark: '#141c17', day: '#b7c4d0', evening: '#c9472a', night: '#120f30' };
  const thumbIcons = { light: '#i-sun', dark: '#i-moon', stoepsit: '#i-acacia' };

  function read(key, allowed) {
    try {
      const saved = localStorage.getItem(key);
      return allowed.includes(saved) ? saved : null;
    } catch (error) {
      console.warn('Theme preferences cannot be read from this browser:', error);
      return null;
    }
  }

  let preference = read(themeKey, themes);
  const savedHour = read(hourKey, hourModes);
  // New visitors land on Evening; once their clock reaches night, it follows the clock.
  let landingEvening = savedHour === null;
  let hourMode = savedHour ?? 'evening';

  const currentTheme = () => preference ?? 'stoepsit';
  const nextTheme = theme => themes[(themes.indexOf(theme) + 1) % themes.length];
  const themeNames = { light: 'light mode', dark: 'dark mode', stoepsit: 'Stoepsit Hour' };

  // Day 06:00–18:00, evening 18:00–00:00, night 00:00–06:00 (visitor's local time).
  function hourAt(date = new Date()) {
    const hour = date.getHours();
    if (hour >= 6 && hour < 18) return 'day';
    return hour >= 18 ? 'evening' : 'night';
  }
  function resolvedHour() {
    if (landingEvening && hourAt() === 'night') {
      landingEvening = false;
      hourMode = 'auto';
      try { localStorage.setItem(hourKey, 'auto'); } catch { /* the switch still applies for this visit */ }
    }
    return hourMode === 'auto' ? hourAt() : hourMode;
  }

  function applyTheme() {
    const theme = currentTheme();
    const hour = resolvedHour();
    root.dataset.theme = theme;
    if (theme === 'stoepsit') root.dataset.hour = hour;
    else delete root.dataset.hour;
    document.querySelector('meta[name="theme-color"]').content = themeColours[theme === 'stoepsit' ? hour : theme];
    const button = document.getElementById('theme-toggle');
    if (!button) return;
    button.setAttribute('aria-label', `Switch to ${themeNames[nextTheme(theme)]}`);
    button.setAttribute('aria-pressed', String(theme === 'dark'));
    document.getElementById('theme-icon').setAttribute('href', thumbIcons[theme]);
    const bar = document.getElementById('hour-bar');
    bar.hidden = theme !== 'stoepsit';
    for (const option of bar.querySelectorAll('[data-hour]')) {
      option.setAttribute('aria-pressed', String(option.dataset.hour === hourMode));
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      console.warn('Theme preference could not be saved:', error);
      const toast = document.getElementById('toast');
      toast.textContent = 'Theme changed for this visit. Your browser could not save the preference.';
      toast.hidden = false;
      setTimeout(() => { toast.hidden = true; }, 6500);
    }
  }

  function setTheme(theme) {
    const previous = currentTheme();
    preference = theme;
    applyTheme();
    if (theme !== previous) save(themeKey, theme);
  }

  function initSlider(button) {
    const thumb = button.querySelector('.theme-thumb');
    let drag = null;
    let suppressClick = false;
    const travel = () => button.clientWidth - thumb.offsetWidth - thumb.offsetLeft * 2;

    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      suppressClick = false;
      drag = { id: event.pointerId, x: event.clientX, start: themes.indexOf(currentTheme()) * travel() / 2, moved: false };
    });
    button.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      const distance = event.clientX - drag.x;
      if (!drag.moved && Math.abs(distance) < 6) return;
      if (!drag.moved) {
        drag.moved = true;
        button.setPointerCapture(event.pointerId);
        button.classList.add('is-dragging');
      }
      drag.offset = Math.min(travel(), Math.max(0, drag.start + distance));
      button.style.setProperty('--drag', `${drag.offset}px`);
    });
    const finish = event => {
      if (!drag || event.pointerId !== drag.id) return;
      const { moved, offset } = drag;
      drag = null;
      button.classList.remove('is-dragging');
      button.style.removeProperty('--drag');
      if (!moved) return;
      suppressClick = true;
      if (event.type === 'pointerup') setTheme(themes[Math.round(offset / (travel() / 2))]);
    };
    button.addEventListener('pointerup', finish);
    button.addEventListener('pointercancel', finish);
    button.addEventListener('click', () => {
      if (suppressClick) { suppressClick = false; return; }
      setTheme(nextTheme(currentTheme()));
    });
    button.addEventListener('keydown', event => {
      const index = themes.indexOf(currentTheme());
      const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: themes.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      setTheme(themes[Math.max(0, Math.min(themes.length - 1, next))]);
    });
  }

  applyTheme();
  window.addEventListener('storage', event => {
    if (event.key === themeKey || event.key === null) preference = themes.includes(event.newValue) ? event.newValue : null;
    if (event.key === hourKey || event.key === null) {
      landingEvening = !hourModes.includes(event.newValue);
      hourMode = landingEvening ? 'evening' : event.newValue;
    }
    applyTheme();
  });
  setInterval(() => {
    if (currentTheme() !== 'stoepsit') return;
    if (landingEvening ? hourAt() === 'night' : hourMode === 'auto' && root.dataset.hour !== hourAt()) applyTheme();
  }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) applyTheme(); });
  document.addEventListener('DOMContentLoaded', () => {
    applyTheme();
    initSlider(document.getElementById('theme-toggle'));
    for (const option of document.querySelectorAll('#hour-bar [data-hour]')) {
      option.addEventListener('click', () => {
        landingEvening = false;
        hourMode = option.dataset.hour;
        applyTheme();
        save(hourKey, hourMode);
      });
    }
  });
})();
