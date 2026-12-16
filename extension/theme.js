// The look of the card: colours, fonts and hover strength, in Dark and Light mode.
// The values live in theme.json. Like the cards, it is downloaded from GitHub (see background.js),
// so a new palette goes live without installing the extension again. This file only turns
// those values into CSS variables; it never runs anything from the download.
(function (root) {
  const LTA = root.LTA || (root.LTA = {});

  // Used when theme.json cannot be read at all. Same values as theme.json.
  const BUILT_IN = {
    font_text: "Source Sans 3",
    font_code: "JetBrains Mono",
    hover_dark: 1.1,
    hover_light: 0.95,
    tint_percent: 16,
    dark: {
      bg: "#241c17", surface: "#30261f", text: "#f4ece4", muted: "#b3a598", line: "#3e322a", button: "#3e322a",
      accent: "#6d61da", on_accent: "#ffffff", accent_text: "#a59cf0", correct: "#5fd68a", wrong: "#ff7b7b",
    },
    light: {
      bg: "#f6efe3", surface: "#ece2d0", text: "#2a2218", muted: "#6f6455", line: "#e2d6c1", button: "#e2d6c1",
      accent: "#4d259e", on_accent: "#ffffff", accent_text: "#4d259e", correct: "#1e6b34", wrong: "#b3122b",
    },
  };
  const COLORS = Object.keys(BUILT_IN.dark);

  // Only plain values get through: a colour like #a1b2c3, a number in range, a font name of letters.
  // Anything else falls back to the built-in value, so a typo in theme.json cannot break the card.
  const isColor = (v) => typeof v === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
  const isFont = (v) => typeof v === "string" && /^[A-Za-z0-9 \-]{1,40}$/.test(v);
  const num = (v, min, max, fallback) => (typeof v === "number" && v >= min && v <= max ? v : fallback);

  LTA.cleanTheme = function (raw) {
    const t = raw && typeof raw === "object" ? raw : {};
    const clean = {
      font_text: isFont(t.font_text) ? t.font_text : BUILT_IN.font_text,
      font_code: isFont(t.font_code) ? t.font_code : BUILT_IN.font_code,
      hover_dark: num(t.hover_dark, 0.5, 2, BUILT_IN.hover_dark),
      hover_light: num(t.hover_light, 0.5, 2, BUILT_IN.hover_light),
      tint_percent: num(t.tint_percent, 0, 100, BUILT_IN.tint_percent),
      default_mode: t.default_mode === "light" ? "light" : "dark",
    };
    for (const mode of ["dark", "light"]) {
      const given = (t[mode] && typeof t[mode] === "object") ? t[mode] : {};
      clean[mode] = {};
      for (const key of COLORS) clean[mode][key] = isColor(given[key]) ? given[key] : BUILT_IN[mode][key];
    }
    return clean;
  };

  // Which mode to show: the user's choice in the settings window, else the theme's default.
  LTA.themeMode = function (theme, settings) {
    const pick = settings && settings.theme;
    return pick === "light" || pick === "dark" ? pick : theme.default_mode;
  };

  // Sets the CSS variables on an element. Everything inside uses var(--bg), var(--accent), ...
  LTA.applyTheme = function (elem, rawTheme, mode) {
    const theme = LTA.cleanTheme(rawTheme);
    const colors = theme[mode === "light" ? "light" : "dark"];
    for (const key of COLORS) elem.style.setProperty("--" + key.replace(/_/g, "-"), colors[key]);
    elem.style.setProperty("--hover", String(mode === "light" ? theme.hover_light : theme.hover_dark));
    elem.style.setProperty("--tint", theme.tint_percent + "%");
    elem.style.setProperty("--font-text", `"${theme.font_text}", Arial, sans-serif`);
    elem.style.setProperty("--font-code", `"${theme.font_code}", Consolas, monospace`);
    elem.style.setProperty("color-scheme", mode === "light" ? "light" : "dark");
    elem.dataset.mode = mode === "light" ? "light" : "dark";
  };

  // The fonts are packed into the extension (folder "fonts"), so they work offline and on YouTube.
  // theme.json can choose between fonts that are packed or installed on the computer.
  let fontsLoaded = false;
  LTA.loadFonts = function () {
    if (fontsLoaded || typeof FontFace !== "function" || !root.chrome || !chrome.runtime || !chrome.runtime.getURL) return;
    fontsLoaded = true;
    const faces = [
      ["Source Sans 3", "SourceSans3-Regular.woff2", "400"],
      ["Source Sans 3", "SourceSans3-Semibold.woff2", "600"],
      ["Source Sans 3", "SourceSans3-Bold.woff2", "700"],
      ["JetBrains Mono", "JetBrainsMono-Regular.woff2", "400"],
    ];
    for (const [family, file, weight] of faces) {
      const face = new FontFace(family, `url("${chrome.runtime.getURL("fonts/" + file)}")`, { weight, display: "swap" });
      document.fonts.add(face);
      face.load().catch(() => {}); // without the font, Arial / Consolas are used
    }
  };

  // Asks the background for the current theme and the user's mode, and keeps an element up to date.
  LTA.followTheme = function (elem, onChange) {
    const update = async () => {
      const [theme, settings] = await Promise.all([
        chrome.runtime.sendMessage({ type: "getTheme" }).catch(() => null),
        LTA.store.getSettings(),
      ]);
      const clean = LTA.cleanTheme(theme);
      LTA.applyTheme(elem, clean, LTA.themeMode(clean, settings));
      if (onChange) onChange();
    };
    LTA.loadFonts();
    LTA.applyTheme(elem, BUILT_IN, "dark"); // right away, so nothing flashes in other colours
    update();
    const listener = (changes, area) => {
      if (area === "local" && (changes.settings || changes.themeCache)) update();
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  };

  LTA.BUILT_IN_THEME = BUILT_IN;
})(typeof self !== "undefined" ? self : globalThis);
