(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const key = 'stoepsit-theme';
  let preference = null;
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'light' || saved === 'dark') preference = saved;
  } catch (error) {
    console.warn('Theme preferences cannot be read from this browser:', error);
  }

  function applyTheme() {
    const theme = preference ?? (system.matches ? 'dark' : 'light');
    const dark = theme === 'dark';
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = dark ? '#141c17' : '#f5f2e9';
    const button = document.getElementById('theme-toggle');
    if (button) {
      button.setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} mode`);
      button.setAttribute('aria-pressed', String(dark));
      document.getElementById('theme-icon').setAttribute('href', dark ? '#i-sun' : '#i-moon');
    }
  }

  applyTheme();
  system.addEventListener('change', () => { if (!preference) applyTheme(); });
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    preference = event.newValue === 'light' || event.newValue === 'dark' ? event.newValue : null;
    applyTheme();
  });
  document.addEventListener('DOMContentLoaded', () => {
    applyTheme();
    document.getElementById('theme-toggle').addEventListener('click', () => {
      preference = root.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      try {
        localStorage.setItem(key, preference);
      } catch (error) {
        console.warn('Theme preference could not be saved:', error);
        const toast = document.getElementById('toast');
        toast.textContent = 'Theme changed for this visit. Your browser could not save the preference.';
        toast.hidden = false;
        setTimeout(() => { toast.hidden = true; }, 6500);
      }
    });
  });
})();
