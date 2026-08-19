/* =========================================================
   storage.js
   Thin wrapper around localStorage for RiceScan.
   Keeps all key names and JSON handling in one place so
   app.js never touches localStorage directly.
   ========================================================= */

const RiceStorage = (function () {
  const HISTORY_KEY = "ricescan_history";
  const THEME_KEY = "ricescan_theme";
  const MAX_RECORDS = 100;

  function safeParse(raw, fallback) {
    try {
      const parsed = JSON.parse(raw);
      return parsed === null ? fallback : parsed;
    } catch (err) {
      return fallback;
    }
  }

  function getHistory() {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    return safeParse(raw, []);
  }

  function saveHistory(list) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
      return true;
    } catch (err) {
      return false;
    }
  }

  function addRecord(record) {
    const list = getHistory();
    list.unshift(record);
    if (list.length > MAX_RECORDS) list.length = MAX_RECORDS;
    saveHistory(list);
    return list;
  }

  function deleteRecord(id) {
    const list = getHistory().filter((r) => r.id !== id);
    saveHistory(list);
    return list;
  }

  function clearHistory() {
    localStorage.removeItem(HISTORY_KEY);
    return [];
  }

  function getTheme() {
    return localStorage.getItem(THEME_KEY);
  }

  function setTheme(theme) {
    localStorage.setItem(THEME_KEY, theme);
  }

  return {
    getHistory,
    addRecord,
    deleteRecord,
    clearHistory,
    getTheme,
    setTheme,
  };
})();
