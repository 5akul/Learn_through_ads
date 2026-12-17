// Runs in the background and hands the cards to the YouTube tab, the settings window and practice mode.
//
// Code and content are separate: the cards are loaded from GitHub, so new cards arrive without
// downloading the extension again. The last cards loaded are kept in this browser, so everything
// works offline too. The cards packed into the extension (folder "cards") are only the starting
// set until the first online load works.
// Only the card files are downloaded. Nothing about the user is sent anywhere.

importScripts("selection.js", "theme.js"); // LTA.isUsableCard, LTA.cleanTheme

const SUBJECT_FILES = ["computer_science", "mathematics", "economics", "psychology"];
const ONLINE_BASE = "https://raw.githubusercontent.com/5akul/Learn_through_ads/main/extension/cards/";
const THEME_URL = "https://raw.githubusercontent.com/5akul/Learn_through_ads/main/extension/theme.json";
const CHECK_EVERY_MS = 30 * 60 * 1000; // look for new cards at most every 30 minutes

// Reads every subject file from GitHub. A missing file (404) means "no cards for this subject".
// Any other problem (offline, server error, broken file) gives null: then nothing is replaced.
async function loadOnline() {
  const all = [];
  for (const subject of SUBJECT_FILES) {
    const res = await fetch(`${ONLINE_BASE}${subject}.json`, { cache: "no-store" });
    if (res.status === 404) continue;
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data.cards)) return null;
    all.push(...data.cards.filter(LTA.isUsableCard));
  }
  return all;
}

// The cards packed into the extension. A subject without a file is simply skipped
// (inside an extension a missing file is an error, not a 404).
async function packedCards() {
  const all = [];
  for (const subject of SUBJECT_FILES) {
    try {
      const res = await fetch(chrome.runtime.getURL(`cards/${subject}.json`));
      const data = await res.json();
      if (Array.isArray(data.cards)) all.push(...data.cards.filter(LTA.isUsableCard));
    } catch (err) {
      // no file for this subject
    }
  }
  return all;
}

// Downloads the newest cards. Keeps the old ones if anything goes wrong or the result is empty.
async function refreshCards() {
  const checked = Date.now();
  let cards = null;
  try {
    cards = await loadOnline();
  } catch (err) {
    cards = null;
  }
  if (cards && cards.length) {
    await chrome.storage.local.set({ cardCache: { cards, loaded: checked, checked } });
    return { ok: true, count: cards.length };
  }
  // Only note the time of the failed check. The cached cards are never rewritten here, so a slow
  // failed check can never undo a newer successful download that finished in the meantime.
  await chrome.storage.local.set({ cardCheck: checked });
  return { ok: false };
}
self.refreshCards = refreshCards; // used by the browser tests

// The look (theme.json) is loaded the same way: from GitHub, kept for offline use,
// and the copy packed into the extension until the first download works.
// It is only data (colours, numbers, font names), never code.
async function refreshTheme() {
  try {
    const res = await fetch(THEME_URL, { cache: "no-store" });
    if (!res.ok) return { ok: false };
    const theme = LTA.cleanTheme(await res.json());
    await chrome.storage.local.set({ themeCache: { theme, loaded: Date.now() } });
    return { ok: true };
  } catch (err) {
    return { ok: false };
  }
}
self.refreshTheme = refreshTheme; // used by the browser tests

async function getTheme() {
  const { themeCache } = await chrome.storage.local.get("themeCache");
  if (themeCache) return themeCache.theme;
  try {
    const res = await fetch(chrome.runtime.getURL("theme.json"));
    return LTA.cleanTheme(await res.json());
  } catch (err) {
    return LTA.cleanTheme(null);
  }
}

let refreshing = null;
function refreshInBackground() {
  if (!refreshing) {
    refreshing = Promise.all([refreshCards(), refreshTheme()])
      .then(([cards]) => cards)
      .finally(() => (refreshing = null));
  }
  return refreshing;
}

// Answers at once with the cards there are; looks for newer ones in the background.
async function getCards() {
  const { cardCache, cardCheck = 0 } = await chrome.storage.local.get(["cardCache", "cardCheck"]);
  const lastCheck = Math.max(cardCache ? cardCache.checked : 0, cardCheck);
  if (Date.now() - lastCheck > CHECK_EVERY_MS) refreshInBackground();
  if (cardCache && cardCache.cards.length) return cardCache.cards;
  return packedCards();
}

async function cardInfo() {
  const { cardCache } = await chrome.storage.local.get("cardCache");
  return cardCache ? { online: true, loaded: cardCache.loaded } : { online: false };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handlers = { getCards, getTheme, cardInfo, refreshCards: refreshInBackground };
  const handler = msg && handlers[msg.type];
  if (!handler) return false;
  handler().then(sendResponse, () => sendResponse(msg.type === "getCards" ? [] : null));
  return true; // answer comes later (async)
});
