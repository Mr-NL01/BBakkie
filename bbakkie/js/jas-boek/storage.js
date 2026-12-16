// Jas-boek's saved games and settings, in localStorage on this phone only.
// main.js saves after every change, so a locked phone or a closed app never
// loses a game. Reading never throws: broken or missing data means "none".

const GAMES_KEY = "bbakkie.jasboek.games.v1";
const SETTINGS_KEY = "bbakkie.jasboek.settings.v1";

const DEFAULT_SETTINGS = {
  rounded: true, // sheet in tens
  openId: null, // game on screen when the app was closed
  light: false, // light mode
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

// Returns the JSON written, so the caller can skip identical saves.
function write(key, value) {
  const json = JSON.stringify(value);
  try {
    localStorage.setItem(key, json);
  } catch {
    // Storage full or blocked (private mode): the game still works in memory.
  }
  return json;
}

// Only games with the fields the engine relies on; anything else is skipped
// instead of breaking the app.
export function loadGames() {
  const games = read(GAMES_KEY, []);
  if (!Array.isArray(games)) return [];
  return games.filter(
    (g) => g && typeof g.id === "string" && typeof g.name === "string" && Array.isArray(g.rounds) && g.teams,
  );
}

export function saveGames(games) {
  return write(GAMES_KEY, games);
}

export function loadSettings() {
  const s = read(SETTINGS_KEY, {});
  return { ...DEFAULT_SETTINGS, ...(s && typeof s === "object" ? s : {}) };
}

export function saveSettings(settings) {
  return write(SETTINGS_KEY, settings);
}
