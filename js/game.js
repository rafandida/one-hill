/**
 * One Hill — a browser tribute to Kenny Morse's 1990 MS-DOS artillery game Tank Wars.
 * Original graphics only (no proprietary assets). Vanilla canvas, no deps.
 *
 * Extend: add entries to WEAPONS, or hook new states in Game.tick / Game.draw.
 */
(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // Palettes & constants. 1990 is the VGA 16. 2026 (js/era.js) maps the same
  // sixteen names onto an industrial palette: warm paper, black ink, signal
  // orange. Everything reads its colors from C, so swapping C's values
  // re-skins the game. Both palettes keep all sixteen values distinct, so a
  // stored color can always be traced back to its name.
  // ---------------------------------------------------------------------------
  const VGA = {
    black: "#000000",
    blue: "#0000AA",
    green: "#00AA00",
    cyan: "#00AAAA",
    red: "#AA0000",
    magenta: "#AA00AA",
    brown: "#AA5500",
    gray: "#AAAAAA",
    dgray: "#555555",
    lblue: "#5555FF",
    lgreen: "#55FF55",
    lcyan: "#55FFFF",
    lred: "#FF5555",
    lmag: "#FF55FF",
    yellow: "#FFFF55",
    white: "#FFFFFF",
  };
  // On paper, "white" (the 1990 text color) has to be ink and "yellow" (the
  // 1990 highlight) becomes the signal orange.
  const PALETTE_2026 = {
    black: "#111111",
    blue: "#2a3f9e",
    green: "#00875a",
    cyan: "#c9d4ff",
    red: "#b8260f",
    magenta: "#8f2d7a",
    brown: "#8a6a3b",
    gray: "#5f5c56",
    dgray: "#a8a49c",
    lblue: "#3a64ff",
    lgreen: "#00a36c",
    lcyan: "#1f4fff",
    lred: "#e8380d",
    lmag: "#d6246e",
    yellow: "#ff4f00",
    white: "#141414",
  };
  const PAPER = "#f4f3ef";
  const HOUSING = "#d6d3cb";
  const CHARCOAL = "#1c1c1a";
  const C = Object.assign({}, VGA);
  // Palette name for any color either era uses, so stored colors can follow a switch.
  const PALETTE_KEY = Object.create(null);
  for (const k in VGA) {
    PALETTE_KEY[VGA[k].toLowerCase()] = k;
    PALETTE_KEY[PALETTE_2026[k].toLowerCase()] = k;
  }
  let MODERN = false;

  /** A color from either palette, in the current one. Other colors pass through. */
  function tint(color) {
    const k = PALETTE_KEY[String(color).toLowerCase()];
    return k ? C[k] : color;
  }

  const RETRO_FONT = '"Courier New", Courier, monospace';
  const MONO_FONT = '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
  const DOT_FONT = 'Doto, "IBM Plex Mono", ui-monospace, monospace';

  /**
   * Canvas font for the current era. 2026 sets headlines in dot-matrix Doto and
   * everything else in IBM Plex Mono, which is as wide as Courier, so every
   * layout measured for 1990 still fits.
   */
  function font(px, bold) {
    if (MODERN && bold && px >= 20) return "800 " + Math.round(px * 1.1) + "px " + DOT_FONT;
    if (MODERN) return (bold ? "600 " : "400 ") + px + "px " + MONO_FONT;
    return (bold ? "bold " : "") + px + "px " + RETRO_FONT;
  }

  const W = 640;
  const H = 400;
  const HUD = 28;
  const FOOT = 46;
  const PLAY_TOP = HUD;
  const PLAY_H = H - HUD;
  const GRAVITY = 240;
  const POWER_K = 4.35;
  const WIND_K = 16;
  const TANK_W = 16;
  const TANK_H = 10;
  const MAX_HP = 80;
  const CREW_MAX = 8;

  // Tank colors, by number. Each has a 1990 and a 2026 look, plus a darker
  // shade for the hull. The first four are what the seats get unasked: 1990
  // cyan, magenta, yellow, green; 2026 orange, blue, pink, green. The last two
  // (1990 red and white; 2026 ochre and purple) are there to be picked. 1990
  // has no blue tank: it vanishes into the night sky. A tank keeps its number
  // across eras and across screens, so online players in different eras still
  // agree on who is who.
  const TANK_HUES = [
    { k: "lcyan", dk: "cyan", k26: "yellow", d26: "#b33800" },
    { k: "lmag", dk: "magenta", k26: "lcyan", d26: "#1538b3" },
    { k: "yellow", dk: "brown", k26: "lmag", d26: "#9e1762" },
    { k: "lgreen", dk: "green", k26: "lgreen", d26: "#00734c" },
    { k: "lred", dk: "red", c26: "#b88200", d26: "#7a5600" },
    { k: "white", dk: "gray", c26: "#9a2fe0", d26: "#6a1aa3" },
  ];

  function hueColor(hue) {
    const t = TANK_HUES[hue] || TANK_HUES[0];
    return MODERN ? t.c26 || C[t.k26] : C[t.k];
  }

  function hueDim(hue) {
    const t = TANK_HUES[hue] || TANK_HUES[0];
    return MODERN ? t.d26 : C[t.dk];
  }

  const DIFF_NAMES = ["ROOKIE", "LOBBER", "WINDMASTER"];
  const DIFF_LABELS = ["EASY", "NORMAL", "HARD"];
  const CPU_CALLSIGNS = ["VIPER", "HAMMER", "BRUTUS"];

  const WEAPONS = [
    {
      id: "shell",
      name: "SHELL",
      blurb: "SHELL — standard shot. Dead center kills.",
      key: "1",
      ammo: Infinity,
      radius: 14,
      damage: 62,
      kind: "blast",
    },
    {
      id: "bomb",
      name: "HE BOMB",
      blurb: "HE BOMB — wide crater. A solid hit kills.",
      key: "2",
      ammo: 2,
      radius: 28,
      damage: 96,
      kind: "blast",
    },
    {
      id: "mirv",
      name: "MIRV",
      blurb: "MIRV — splits into three shells on the way down.",
      key: "3",
      ammo: 1,
      radius: 12,
      damage: 36,
      kind: "mirv",
    },
    {
      id: "digger",
      name: "DIGGER",
      blurb: "DIGGER — burrows through the hill, then blows.",
      key: "4",
      ammo: 2,
      radius: 18,
      damage: 72,
      kind: "digger",
    },
    {
      id: "nuke",
      name: "NUKE",
      short: "NUKE",
      blurb: "NUKE — huge blast. Buy one, or shoot a crate.",
      key: "5",
      ammo: 0,
      radius: 46,
      damage: 120,
      kind: "blast",
    },
    {
      id: "dirt",
      name: "DIRT",
      short: "DIRT",
      blurb: "DIRT — piles a mound where it lands.",
      key: "6",
      ammo: 1,
      radius: 26,
      damage: 0,
      kind: "mound",
    },
  ];

  WEAPONS[0].short = "SH";
  WEAPONS[1].short = "HE";
  WEAPONS[2].short = "MIRV";
  WEAPONS[3].short = "DIG";
  const MIRV_WARHEAD = {
    id: "mirv",
    name: "MIRV",
    short: "MIRV",
    radius: WEAPONS[2].radius,
    damage: WEAPONS[2].damage,
    kind: "blast",
  };

  const SHOP = [
    { id: "bomb", name: "HE BOMB x2", cost: 400, blurb: "wide craters" },
    { id: "mirv", name: "MIRV", cost: 500, blurb: "splits three ways" },
    { id: "dirt", name: "DIRT BOMB", cost: 300, blurb: "piles a mound" },
    { id: "guide", name: "GUIDANCE", cost: 200, blurb: "full arc to the hit" },
    { id: "shield", name: "SHIELD", cost: 650, blurb: "blocks the next hit" },
    { id: "nuke", name: "NUKE", cost: 1200, blurb: "do not miss" },
  ];

  const MAPS = ["canyon", "mesa", "water", "spire"];
  const DAILY_MAPS = ["canyon", "mesa", "water"];
  const MAP_LABEL = { canyon: "CANYON", mesa: "MESA", water: "WATER GAP", spire: "SPIRE" };
  const HEAVY_CRATES = ["nuke", "bomb", "mirv"];
  const WINS_TO_TAKE = 3;
  // Fire presses this soon after a turn opens are dropped, so mashing Space to
  // skip a CPU shot doesn't also fire yours.
  const FIRE_LOCK = 0.35;

  const CRATE_KINDS = ["bomb", "bomb", "mirv", "digger", "dirt", "nuke"];

  // Online play (transport lives in js/net.js).
  const NET_VERSION = 1;
  const MAX_TANKS = 4;
  const SHOT_CLOCK = 45;
  const CLOCK_GRACE = 12;
  const SYNC_PATIENCE = 4;
  const JOIN_ROWS = 4; // public rooms shown on the join screen
  // Bot rooms: always on the join screen, so the list is never a dead end.
  // Picking one opens a real public room of your own with the CPU seats
  // already taken. You can start against the bots at once, and until you do
  // the room is on the public list for a human to walk into.
  const BOT_ROOMS = [
    { bot: true, code: "WARM-UP", cpu: 1, diff: 0 },
    { bot: true, code: "SKIRMISH", cpu: 2, diff: 1 },
    { bot: true, code: "BRAWL", cpu: 3, diff: 2 },
  ];
  const MENU_MODES = { title: true, lobby: true, join: true, netdown: true, setup: true };

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  function irand(a, b, rng) {
    return a + Math.floor((rng || Math.random)() * (b - a + 1));
  }

  // ---------------------------------------------------------------------------
  // Names and colors. A player can name their tank and pick its color; both
  // are kept in this browser for up to four players. The first is you (vs CPU,
  // the Daily Hill, online, and P1 in hotseat), the rest are the other hotseat
  // seats. The four always hold four different colors.
  // ---------------------------------------------------------------------------
  const NAME_MAX = 8;
  const PROFILE_KEY = "onehill-players-v1";
  // Names a player can't take: the CPU tanks' own, and words the game says about tanks.
  const RESERVED_NAMES = DIFF_NAMES.concat(CPU_CALLSIGNS, ["YOU", "CPU", "BOT"]);

  /** A name while it is being typed: capitals, digits, spaces, - and _. */
  function typeName(raw) {
    return String(raw === undefined || raw === null ? "" : raw)
      .toUpperCase()
      .replace(/[^A-Z0-9 _-]/g, "")
      .replace(/ +/g, " ")
      .replace(/^ /, "")
      .slice(0, NAME_MAX);
  }

  /** A finished name, or "" where the seat keeps its P-number: nothing typed, or a name the game uses itself. */
  function cleanName(raw) {
    const s = typeName(raw).trim();
    if (!s || /^P[1-4]$/.test(s) || /-BOT$/.test(s) || RESERVED_NAMES.indexOf(s) >= 0) return "";
    return s;
  }

  /** A name another screen sent: this game's letters only, and short enough for the top bar. */
  function safeName(raw, seat) {
    const s = String(raw === undefined || raw === null ? "" : raw)
      .toUpperCase()
      .replace(/[^A-Z0-9 _-]/g, "")
      .replace(/ +/g, " ")
      .trim()
      .slice(0, 10)
      .trim();
    return s || "P" + ((seat | 0) + 1);
  }

  /** What a tank is called once a bot drives it. Never longer than the longest CPU name. */
  function botName(name) {
    return name.slice(0, 6).trim() + "-BOT";
  }

  /** A color number, or -1 for "whatever the seat gets". */
  function cleanHue(v) {
    if (typeof v !== "number") return -1;
    v = Math.floor(v);
    return v >= 0 && v < TANK_HUES.length ? v : -1;
  }

  function freeHue(used) {
    for (let h = 0; h < TANK_HUES.length; h++) {
      if (!used[h]) return h;
    }
    return 0;
  }

  /**
   * Names and colors for a series. `wants` is what each human seat asked for
   * ({ name, hue }, or nothing), in seat order; CPU tanks fill the other seats.
   * Where two seats ask for the same name or color the earlier one keeps it:
   * the later one gets its P-number, or the first color still free. A color
   * somebody picked beats a seat's unasked one.
   */
  function seatLooks(wants, total, difficulty) {
    const humans = Math.min(wants.length, total);
    const out = [];
    const names = {};
    const used = {};
    for (let i = 0; i < total; i++) {
      let name;
      let hue = -1;
      if (i < humans) {
        name = cleanName(wants[i] && wants[i].name);
        if (!name || names[name]) name = "P" + (i + 1);
        hue = cleanHue(wants[i] && wants[i].hue);
        if (hue >= 0 && used[hue]) hue = -1;
      } else {
        name = total - humans === 1 ? DIFF_NAMES[difficulty] : CPU_CALLSIGNS[i - humans];
      }
      names[name] = true;
      if (hue >= 0) used[hue] = true;
      out.push({ name: name, hue: hue });
    }
    for (let i = 0; i < total; i++) {
      if (out[i].hue >= 0) continue;
      out[i].hue = used[i] ? freeHue(used) : i;
      used[out[i].hue] = true;
    }
    return out;
  }

  /** Looks as a host sent them: checked, never trusted. */
  function cleanLooks(list) {
    const out = [];
    if (!Array.isArray(list)) return out;
    for (let i = 0; i < list.length && i < MAX_TANKS; i++) {
      const l = list[i] || {};
      const hue = cleanHue(l.hue);
      out.push({ name: safeName(l.name, i), hue: hue < 0 ? i : hue });
    }
    return out;
  }

  /** Give a player a color. Whoever had it takes the old one, so the four stay different. */
  function setHue(players, row, hue) {
    const old = players[row].hue;
    if (old === hue) return;
    for (let i = 0; i < players.length; i++) {
      if (i !== row && players[i].hue === hue) players[i].hue = old;
    }
    players[row].hue = hue;
    players[row].picked = true;
  }

  /** Lives in this browser only. Storage can be missing or blocked. */
  const Profile = {
    load: function () {
      let s = null;
      try {
        s = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
      } catch (e) {
        s = null;
      }
      const list = s && Array.isArray(s.players) ? s.players : [];
      const players = [];
      const used = {};
      for (let i = 0; i < MAX_TANKS; i++) {
        const p = list[i] && typeof list[i] === "object" ? list[i] : {};
        let hue = cleanHue(p.hue);
        if (hue >= 0 && used[hue]) hue = -1;
        if (hue >= 0) used[hue] = true;
        // `picked`: the player chose this color, so online it is asked for by number.
        players.push({ name: cleanName(p.name), hue: hue, picked: !!p.picked && hue >= 0 });
      }
      for (let i = 0; i < MAX_TANKS; i++) {
        if (players[i].hue >= 0) continue;
        players[i].hue = used[i] ? freeHue(used) : i;
        used[players[i].hue] = true;
      }
      return { players: players };
    },
    save: function (profile) {
      try {
        localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
      } catch (e) {
        /* private window or storage off: the names last until the page closes */
      }
    },
  };

  // ---------------------------------------------------------------------------
  // Daily Hill — one hill a day, the same for everyone: map, wind, crates, the
  // CPU's aim and the bonus kit all come from seeded streams keyed on the date.
  // Score is how many shots it takes you to win. Your first try counts.
  // ---------------------------------------------------------------------------
  const DAILY_EPOCH = Date.UTC(2026, 10, 1); // Daily Hill #1
  const DAILY_LEVEL = 1; // LOBBER
  const DAILY_KEY = "onehill-daily-v1";
  const DAILY_KITS = [
    { id: "nuke", label: "+1 NUKE" },
    { id: "mirv", label: "+1 MIRV" },
    { id: "bomb", label: "+2 HE BOMBS" },
    { id: "guide", label: "+2 GUIDANCE" },
    { id: "shield", label: "+1 SHIELD" },
    { id: "dirt", label: "+2 DIRT" },
  ];
  // Shot marks: miss, close, hit, kill. The canvas draws them as squares.
  const MARK_EMOJI = { m: "⬛", c: "⬜", h: "🟨", k: "💥" };

  /** mulberry32: a small, fast seeded generator. */
  function seededRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /** Today's hill number, by the player's own calendar (like a daily puzzle). */
  function dailyNumber(now) {
    const d = now || new Date();
    return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - DAILY_EPOCH) / 86400000) + 1;
  }

  /** Time left until the next hill, as H:MM:SS. */
  function dailyCountdown() {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const s = Math.max(0, Math.floor((next - now) / 1000));
    const mm = String(Math.floor(s / 60) % 60).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return Math.floor(s / 3600) + ":" + mm + ":" + ss;
  }

  function dailyRngs(day) {
    const out = {};
    ["map", "wind", "crate", "cpu"].forEach(function (k) {
      out[k] = seededRng(hashString("one-hill/daily/" + day + "/" + k));
    });
    return out;
  }

  /** Today's bonus round for your tank. CPU tanks don't get one. */
  function dailyKit(day) {
    const rng = seededRng(hashString("one-hill/daily/" + day + "/kit"));
    return DAILY_KITS[irand(0, DAILY_KITS.length - 1, rng)];
  }

  function applyKit(roster, id) {
    if (id === "guide") roster.guidance += 2;
    else if (id === "shield") roster.shields += 1;
    else if (id === "bomb") roster.ammo[weaponIndex("bomb")] += 2;
    else if (id === "dirt") roster.ammo[weaponIndex("dirt")] += 2;
    else roster.ammo[weaponIndex(id)] += 1;
  }

  /** Stats live in this browser only. Storage can be missing or blocked. */
  const DailyStore = {
    load: function () {
      let s = null;
      try {
        s = JSON.parse(localStorage.getItem(DAILY_KEY) || "null");
      } catch (e) {
        s = null;
      }
      if (!s || typeof s !== "object") s = {};
      return {
        last: s.last || null,
        played: s.played || 0,
        wins: s.wins || 0,
        streak: s.streak || 0,
        best: s.best || 0,
        lastWonDay: s.lastWonDay || 0,
      };
    },
    save: function (s) {
      try {
        localStorage.setItem(DAILY_KEY, JSON.stringify(s));
      } catch (e) {
        /* private window or storage off: the result just isn't kept */
      }
    },
    /** The run in progress, written on your first shot so a reload can't reroll it. */
    begin: function (day, marks) {
      const s = this.load();
      s.last = { day: day, done: false, won: false, left: false, marks: marks };
      this.save(s);
    },
    progress: function (day, marks) {
      const s = this.load();
      if (!s.last || s.last.day !== day || s.last.done) return;
      s.last.marks = marks;
      this.save(s);
    },
    finish: function (day, won, left, marks) {
      const s = this.load();
      if (s.last && s.last.day === day && s.last.done) return s;
      s.last = { day: day, done: true, won: won, left: left, marks: marks };
      s.played++;
      if (won) {
        s.wins++;
        s.streak = s.lastWonDay === day - 1 ? s.streak + 1 : 1;
        s.lastWonDay = day;
        s.best = Math.max(s.best, s.streak);
      } else {
        s.streak = 0;
      }
      this.save(s);
      return s;
    },
    /** A run left unfinished (closed tab, reload, ESC) counts as a loss. */
    settleAbandoned: function () {
      const s = this.load();
      if (s.last && !s.last.done) return this.finish(s.last.day, false, true, s.last.marks || "");
      return s;
    },
    /** A win streak only survives if yesterday (or today) was won. */
    liveStreak: function (s, today) {
      return s.lastWonDay >= today - 1 ? s.streak : 0;
    },
    today: function (s, today) {
      return s.last && s.last.day === today && s.last.done ? s.last : null;
    },
  };

  /**
   * A Google Analytics event. play.html defines gtag (and only loads the tag
   * outside attract mode); without it this does nothing.
   */
  function track(name, params) {
    if (typeof window.gtag !== "function") return;
    try {
      window.gtag("event", name, params || {});
    } catch (e) {
      /* analytics never gets to break the game */
    }
  }

  function trackDailyEnd(day, result, marks, practice, streak) {
    track("daily_finish", {
      daily_number: day,
      result: result,
      shots: marks.length,
      practice: practice,
      streak: streak,
    });
  }

  function dailyVerdict(rec) {
    const n = rec.marks.length;
    const shots = n + (n === 1 ? " SHOT" : " SHOTS");
    if (rec.won) return "TAKEN IN " + shots;
    if (rec.left) return "LEFT AFTER " + shots;
    return "LOST AFTER " + shots;
  }

  /** Layered sines + a few control peaks — works at any width, always hilly. */
  function generateHeightmap(width, rng) {
    const p0 = rng() * Math.PI * 2;
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const p3 = rng() * Math.PI * 2;
    const a0 = 0.16 + rng() * 0.1;
    const a1 = 0.07 + rng() * 0.07;
    const a2 = 0.03 + rng() * 0.03;
    const peaks = [];
    const peakN = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < peakN; i++) {
      peaks.push({
        x: 0.12 + rng() * 0.76,
        w: 0.06 + rng() * 0.1,
        h: (rng() < 0.45 ? -1 : 1) * (0.08 + rng() * 0.16),
      });
    }
    const out = new Float32Array(width);
    const base = PLAY_TOP + PLAY_H * 0.56;
    for (let x = 0; x < width; x++) {
      const t = x / (width - 1);
      let n =
        Math.sin(t * Math.PI * 2.15 + p0) * a0 +
        Math.sin(t * Math.PI * 4.7 + p1) * a1 +
        Math.sin(t * Math.PI * 9.3 + p2) * a2 +
        Math.sin(t * Math.PI * 17.0 + p3) * 0.012;
      for (let i = 0; i < peaks.length; i++) {
        const pk = peaks[i];
        const d = (t - pk.x) / pk.w;
        n += pk.h * Math.exp(-d * d);
      }
      out[x] = clamp(base + n * PLAY_H, PLAY_TOP + 74, H - 24);
    }
    const sm = new Float32Array(width);
    for (let x = 0; x < width; x++) {
      let acc = 0;
      let c = 0;
      for (let k = -2; k <= 2; k++) {
        acc += out[clamp(x + k, 0, width - 1)];
        c++;
      }
      sm[x] = acc / c;
    }
    return sm;
  }

  function mesaHeights(rng) {
    const p0 = rng() * Math.PI * 2;
    const p1 = rng() * Math.PI * 2;
    const out = new Float32Array(W);
    const base = PLAY_TOP + PLAY_H * 0.66;
    for (let x = 0; x < W; x++) {
      const t = x / (W - 1);
      const n = Math.sin(t * Math.PI * 2.2 + p0) * 0.03 + Math.sin(t * Math.PI * 7 + p1) * 0.012;
      out[x] = clamp(base + n * PLAY_H, PLAY_TOP + 100, H - FOOT - 16);
    }
    return out;
  }

  function generateMap(kind, rng) {
    if (kind === "mesa") return { height: mesaHeights(rng), water: null };
    if (kind === "spire") {
      const height = new Float32Array(W);
      const base = generateHeightmap(W, rng);
      const peakShift = rand(-22, 22, rng);
      for (let x = 0; x < W; x++) {
        const u = x / (W - 1);
        const dx = (x - (W / 2 + peakShift)) / 58;
        const spire = Math.exp(-(dx * dx)) * 165;
        const flanks = Math.exp(-Math.pow((u - 0.14) / 0.14, 2)) * 45 + Math.exp(-Math.pow((u - 0.86) / 0.14, 2)) * 45;
        const y = PLAY_TOP + PLAY_H * 0.72 + (base[x] - (PLAY_TOP + PLAY_H * 0.56)) * 0.35 - spire - flanks;
        height[x] = clamp(y, PLAY_TOP + 52, H - FOOT - 12);
      }
      return { height: height, water: null };
    }
    if (kind === "water") {
      const banks = mesaHeights(rng);
      const height = new Float32Array(W);
      const x0 = 236;
      const x1 = 404;
      const lip = 26;
      const bed = H - FOOT - 8;
      const surface = Math.round(PLAY_TOP + PLAY_H * 0.6);
      for (let x = 0; x < W; x++) {
        const bank = Math.min(banks[x], surface - 40);
        if (x < x0 - lip || x > x1 + lip) height[x] = bank;
        else if (x >= x0 && x <= x1) height[x] = bed;
        else if (x < x0) {
          const u = (x - (x0 - lip)) / lip;
          height[x] = bank + (bed - bank) * u;
        } else {
          const u = ((x1 + lip) - x) / lip;
          const far = Math.min(banks[Math.min(W - 1, x1 + lip)], surface - 40);
          height[x] = far + (bed - far) * u;
        }
      }
      return { height: height, water: { x0: x0, x1: x1, y: surface } };
    }
    const height = generateHeightmap(W, rng);
    for (let x = 0; x < W; x++) {
      const t = (x / (W - 1) - 0.5) * 2;
      const valley = Math.exp(-(t * t) / 0.11);
      height[x] = clamp(height[x] + valley * 155 - 16, PLAY_TOP + 58, H - FOOT - 8);
    }
    return { height: height, water: null };
  }

  function inWater(water, x, y) {
    return !!(water && x >= water.x0 && x <= water.x1 && y >= water.y);
  }

  function mound(height, cx, radius, lift) {
    const x0 = Math.max(0, Math.floor(cx - radius));
    const x1 = Math.min(height.length - 1, Math.ceil(cx + radius));
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / radius;
      const t = Math.cos(Math.min(1, Math.abs(dx)) * Math.PI * 0.5);
      if (t <= 0) continue;
      height[x] = Math.max(PLAY_TOP + 46, height[x] - lift * t);
    }
  }

  function surfaceY(height, x) {
    const i = clamp(Math.round(x), 0, height.length - 1);
    return height[i];
  }

  /**
   * Carve a circular crater from a column heightmap.
   * Dirt is everything y >= height[x]. Jitter the rim so bites look chunky.
   */
  function excavate(height, cx, cy, radius) {
    const x0 = Math.max(0, Math.floor(cx - radius - 2));
    const x1 = Math.min(height.length - 1, Math.ceil(cx + radius + 2));
    for (let x = x0; x <= x1; x++) {
      const wobble = 1 + Math.sin(x * 1.7 + cy * 0.05) * 0.1;
      const r = radius * wobble;
      const dx = x - cx;
      const inside = r * r - dx * dx;
      if (inside < 0) continue;
      const dy = Math.sqrt(inside);
      const top = cy - dy;
      const bot = cy + dy;
      const s = height[x];
      if (bot <= s) continue;
      if (top <= s + 1.5) {
        height[x] = Math.min(H - FOOT - 4, Math.max(s, bot));
      } else {
        height[x] = Math.min(H - FOOT - 4, Math.max(s, bot));
      }
    }
  }

  function trench(height, x, y, r) {
    excavate(height, x, y, r);
  }

  // ---------------------------------------------------------------------------
  // SFX — oscillators + noise, no audio files. 1990 beeps in square and
  // sawtooth; 2026 uses rounder sine and triangle tones with a short echo.
  // ---------------------------------------------------------------------------
  function byEra(retro, neo) {
    return function () {
      return (MODERN ? neo : retro).apply(this, arguments);
    };
  }

  const Sfx = {
    ctx: null,
    muted: false,
    master: null,
    noiseBuf: null,
    windNode: null,
    windGain: null,
    lastTick: 0,

    ensure: function () {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.9;
        this.master.connect(this.ctx.destination);
        // Pre-allocate one reusable 1s white-noise buffer so explosions never allocate per-blast.
        const len = Math.floor(this.ctx.sampleRate);
        const nb = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = nb.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuf = nb;
        // 2026's echo: a short feedback delay, darkened a little each repeat.
        const delay = this.ctx.createDelay(0.5);
        delay.delayTime.value = 0.16;
        const tone = this.ctx.createBiquadFilter();
        tone.type = "lowpass";
        tone.frequency.value = 2200;
        const feedback = this.ctx.createGain();
        feedback.gain.value = 0.28;
        this.echo = this.ctx.createGain();
        this.echo.gain.value = 0.22;
        this.echo.connect(delay);
        delay.connect(tone);
        tone.connect(feedback);
        feedback.connect(delay);
        tone.connect(this.master);
      }
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    },

    out: function () {
      return this.master || this.ctx.destination;
    },

    send: function (node) {
      node.connect(this.out());
      if (MODERN && this.echo) node.connect(this.echo);
    },

    beepAt: function (freq, dur, type, vol, at) {
      if (this.muted || !this.ctx) return;
      const t = at !== undefined ? at : this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type || "square";
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(vol || 0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(g);
      this.send(g);
      o.start(t);
      o.stop(t + dur);
    },

    beep: function (freq, dur, type, vol) {
      this.beepAt(freq, dur, type, vol);
    },

    slide: function (from, to, dur, type, vol) {
      if (this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type || "square";
      o.frequency.setValueAtTime(from, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
      g.gain.setValueAtTime(vol || 0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(g);
      this.send(g);
      o.start(t);
      o.stop(t + dur);
    },

    noise: function (dur, vol, hp) {
      if (this.muted || !this.ctx || !this.noiseBuf) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = dur > 0.9;
      const offset = Math.random() * Math.max(0, 0.95 - Math.min(dur, 0.9));
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(hp || 900, t);
      filter.frequency.exponentialRampToValueAtTime(180, t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol || 0.12, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      src.connect(filter);
      filter.connect(g);
      this.send(g);
      src.start(t, offset, dur);
    },

    /** A rising run for a shot worth cheering; a falling one for blowing yourself up. */
    cheer: function (tier, own) {
      const wave = MODERN ? "triangle" : "square";
      if (own) this.notes([392, 330, 262, 196], 95, 0.16, 0.05, MODERN ? "triangle" : "sawtooth");
      else if (tier >= 3) this.notes([523, 659, 784, 1047, 1319, 1568], 70, 0.18, 0.05, wave);
      else if (tier === 2) this.notes([523, 659, 784, 1047], 75, 0.16, 0.05, wave);
      else this.notes([784, 1047], 80, 0.12, 0.04, wave);
    },

    notes: function (freqs, step, dur, vol, type) {
      if (this.muted || !this.ctx) return;
      const base = this.ctx.currentTime;
      const dt = step / 1000;
      for (let i = 0; i < freqs.length; i++) {
        this.beepAt(freqs[i], dur, type || "square", vol || 0.045, base + i * dt);
      }
    },

    whistle: byEra(
      function (heavy) {
        this.slide(heavy ? 1280 : 1040, heavy ? 340 : 460, heavy ? 0.55 : 0.36, "triangle", heavy ? 0.038 : 0.025);
      },
      function (heavy) {
        this.slide(heavy ? 1480 : 1180, heavy ? 360 : 500, heavy ? 0.62 : 0.4, "sine", heavy ? 0.032 : 0.022);
      }
    ),
    bonus: byEra(
      function () {
        this.notes([880, 1175, 1568], 48, 0.08, 0.035, "square");
      },
      function () {
        this.notes([988, 1319, 1760], 52, 0.11, 0.03, "sine");
      }
    ),

    fire: byEra(
      function () {
        this.slide(220, 70, 0.16, "square", 0.07);
        this.noise(0.1, 0.08, 1400);
      },
      function () {
        this.slide(190, 58, 0.2, "triangle", 0.1);
        this.noise(0.14, 0.06, 900);
      }
    ),
    explode: byEra(
      function (big) {
        this.noise(big ? 0.42 : 0.22, big ? 0.2 : 0.12, big ? 700 : 1100);
        this.slide(big ? 140 : 180, 40, big ? 0.35 : 0.18, "sawtooth", big ? 0.06 : 0.04);
      },
      function (big) {
        this.slide(big ? 95 : 120, 28, big ? 0.6 : 0.34, "sine", big ? 0.22 : 0.14);
        this.noise(big ? 0.6 : 0.32, big ? 0.16 : 0.1, big ? 520 : 760);
        this.slide(1400, 380, 0.22, "sine", 0.015);
      }
    ),
    hit: byEra(
      function () {
        this.beep(310, 0.07, "square", 0.05);
        this.noise(0.08, 0.07, 1600);
      },
      function () {
        this.beep(520, 0.09, "sine", 0.05);
        this.noise(0.08, 0.05, 1800);
      }
    ),
    death: byEra(
      function () {
        this.slide(260, 55, 0.5, "sawtooth", 0.07);
        this.noise(0.45, 0.16, 800);
        this.beep(80, 0.25, "square", 0.04);
      },
      function () {
        this.slide(300, 45, 0.7, "triangle", 0.09);
        this.noise(0.6, 0.14, 600);
        this.slide(90, 30, 0.5, "sine", 0.12);
      }
    ),
    ui: byEra(
      function () {
        this.beep(740, 0.045, "square", 0.03);
      },
      function () {
        this.beep(1046, 0.06, "sine", 0.035);
      }
    ),
    tick: function () {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (now - this.lastTick < 0.034) return;
      this.lastTick = now;
      if (MODERN) this.beep(1568, 0.02, "sine", 0.012);
      else this.beep(980, 0.025, "square", 0.018);
    },
    pickup: byEra(
      function () {
        this.notes([523, 784, 1046], 55, 0.07, 0.04);
      },
      function () {
        this.notes([784, 988, 1318, 1568], 50, 0.12, 0.035, "sine");
      }
    ),
    whoosh: function (strength) {
      const s = Math.min(1, Math.abs(strength) / 12);
      this.noise(0.28, 0.03 + s * 0.05, 400 + s * 500);
    },
    win: byEra(
      function () {
        this.notes([523, 659, 784, 1046], 110, 0.14, 0.05);
      },
      function () {
        this.notes([523, 659, 784, 1046, 1318], 95, 0.28, 0.045, "triangle");
      }
    ),
    lose: byEra(
      function () {
        this.notes([392, 330, 262, 196], 160, 0.18, 0.05);
      },
      function () {
        this.notes([440, 349, 294, 220], 150, 0.32, 0.045, "triangle");
      }
    ),
    fall: byEra(
      function () {
        this.slide(240, 110, 0.1, "square", 0.03);
      },
      function () {
        this.slide(300, 120, 0.12, "sine", 0.03);
      }
    ),
    splash: byEra(
      function () {
        this.noise(0.16, 0.08, 900);
        this.slide(500, 180, 0.12, "sine", 0.03);
      },
      function () {
        this.noise(0.22, 0.08, 1200);
        this.slide(700, 200, 0.16, "sine", 0.035);
      }
    ),
    deny: byEra(
      function () {
        this.beep(180, 0.06, "square", 0.03);
      },
      function () {
        this.beep(220, 0.09, "triangle", 0.035);
      }
    ),
  };

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------
  const keys = Object.create(null);
  const taps = [];

  function onKeyDown(e) {
    Sfx.ensure();
    if (Share.isOpen()) return;
    // Typing in the chat box is not playing: Esc hands the keys back to the game.
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") {
      if (e.key === "Escape" || e.key === "Esc") canvas.focus();
      return;
    }
    // "/" jumps to the chat box while in an online room.
    if (e.key === "/" && chatForm && !chatForm.hidden) {
      e.preventDefault();
      chatInput.focus();
      return;
    }
    // Leave browser shortcuts (copy, paste, reload) alone. AltGr reads as Ctrl+Alt.
    if (e.metaKey || (e.ctrlKey && !e.altKey)) return;
    const k = e.key;
    if (
      k === "ArrowUp" ||
      k === "ArrowDown" ||
      k === "ArrowLeft" ||
      k === "ArrowRight" ||
      k === " " ||
      k === "Spacebar"
    ) {
      e.preventDefault();
    }
    // Holding Space or Enter is one press, not a stream of shots.
    if (e.repeat && (k === " " || k === "Spacebar" || k === "Enter")) return;
    // Esc in full screen is the browser's; the game shouldn't also quit the series.
    if ((k === "Escape" || k === "Esc") && document.fullscreenElement) return;
    keys[k] = true;
    if (k.length === 1) keys[k.toLowerCase()] = true;
    taps.push(k);
  }

  function onKeyUp(e) {
    keys[e.key] = false;
    if (e.key.length === 1) keys[e.key.toLowerCase()] = false;
  }

  function consume(name) {
    const i = taps.indexOf(name);
    if (i >= 0) {
      taps.splice(i, 1);
      return true;
    }
    if (name.length === 1) {
      const lo = name.toLowerCase();
      const j = taps.findIndex((t) => t.toLowerCase() === lo);
      if (j >= 0) {
        taps.splice(j, 1);
        return true;
      }
    }
    return false;
  }

  function flushTaps() {
    taps.length = 0;
  }

  function held(name) {
    if (keys[name]) return true;
    if (name.length === 1 && keys[name.toLowerCase()]) return true;
    return false;
  }

  // ---------------------------------------------------------------------------
  // Particles / juice
  // ---------------------------------------------------------------------------
  function burst(game, x, y, n, opts) {
    const colors = opts.colors || [C.yellow, C.white];
    const spd = opts.spd || 90;
    const up = opts.up || 50;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = spd * (0.25 + Math.random());
      game.particles.push({
        x: x,
        y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - up * Math.random(),
        life: opts.life || 0.28 + Math.random() * 0.4,
        t: 0,
        c: colors[irand(0, colors.length - 1)],
        g: opts.g !== false,
        sz: opts.sz || irand(1, 2),
      });
    }
  }

  function stepParticles(game, dt) {
    for (let i = game.particles.length - 1; i >= 0; i--) {
      const p = game.particles[i];
      p.t += dt;
      if (p.g) p.vy += 380 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.t >= p.life || p.y > H + 8) game.particles.splice(i, 1);
    }
  }

  function addShake(game, mag) {
    game.shake = Math.max(game.shake, mag);
  }

  function callout(game, x, y, text, color) {
    game.callouts.push({ x: x, y: y, text: text, color: color || C.yellow, t: 0, life: 1.15 });
  }

  function stepCallouts(game, dt) {
    for (let i = game.callouts.length - 1; i >= 0; i--) {
      const c = game.callouts[i];
      c.t += dt;
      c.y -= 16 * dt;
      if (c.t >= c.life) game.callouts.splice(i, 1);
    }
  }

  function splash(game, x, y) {
    burst(game, x, y, 14, {
      colors: [C.lblue, C.lcyan, C.white, C.blue],
      spd: 55,
      up: 50,
      life: 0.45,
    });
    Sfx.splash();
    addShake(game, 1.6);
  }

  // ---------------------------------------------------------------------------
  // Weapons / projectiles
  // ---------------------------------------------------------------------------
  function maxPowerFor(tank) {
    return Math.round(42 + 58 * (tank.hp / MAX_HP));
  }

  function crewCount(tank) {
    return Math.max(0, Math.ceil((tank.hp / MAX_HP) * CREW_MAX));
  }

  function weaponIndex(id) {
    for (let i = 0; i < WEAPONS.length; i++) {
      if (WEAPONS[i].id === id) return i;
    }
    return 0;
  }

  function spawnShot(game, tank, weapon, ox, oy, angle, power, extra) {
    const rad = (angle * Math.PI) / 180;
    const v = power * POWER_K;
    const p = {
      x: ox,
      y: oy,
      vx: Math.cos(rad) * v,
      vy: -Math.sin(rad) * v,
      weapon: weapon,
      owner: tank,
      trail: [],
      // Where it was fired from and how high it has been, for calling great shots.
      sx: tank.x,
      top: oy,
      armed: false,
      dist: 0,
      split: false,
      digging: false,
      digLeft: weapon.kind === "digger" ? 0.42 : 0,
      dead: false,
    };
    if (extra) Object.assign(p, extra);
    game.shots.push(p);
    return p;
  }

  function muzzleFor(tank, angle) {
    const rad = (angle * Math.PI) / 180;
    return {
      x: tank.x + Math.cos(rad) * 14,
      y: tank.y - 5 - Math.sin(rad) * 14,
    };
  }

  function muzzle(tank) {
    return muzzleFor(tank, tank.angle);
  }

  const QUIPS = {
    kill: ["SCRAPPED!", "GOOD NIGHT!", "NEXT!", "BOOM!", "ONE DOWN!"],
    close: ["TOO CLOSE!", "MY PAINT!", "WATCH IT!", "WHEW!", "NICE TRY!"],
    own: ["WHOOPS!", "MY BAD!", "WRONG WAY!"],
    sudden: ["HOLD ON!", "GALE FORCE!", "ENDGAME!"],
  };

  function sayQuip(game, tank, kind) {
    if (!tank || game.demo) return;
    const pool = QUIPS[kind];
    if (!pool || !pool.length) return;
    const text = pool[Math.floor(Math.random() * pool.length)];
    game.quip = {
      tank: tank,
      text: text,
      color: kind === "own" ? C.lred : tank.color,
      t: 0,
      life: 1.5,
    };
  }

  function tankHit(tank, x, y, pad) {
    if (!tank.alive) return false;
    const pr = pad || 0;
    return (
      x >= tank.x - TANK_W / 2 - pr &&
      x <= tank.x + TANK_W / 2 + pr &&
      y >= tank.y - TANK_H - pr &&
      y <= tank.y + 2 + pr
    );
  }

  function applyMound(game, cx, cy, weapon) {
    mound(game.height, cx, weapon.radius, 30);
    game.terrainDirty = true;
    burst(game, cx, cy, 16, {
      colors: [C.brown, "#774400", C.yellow, C.green],
      spd: 40,
      up: 20,
      life: 0.4,
    });
    addShake(game, 3);
    Sfx.explode(false);
    callout(game, cx, cy - 16, "MOUND", C.green);
  }

  // ---------------------------------------------------------------------------
  // Great shots. A hit that deserves more than a damage number gets a headline,
  // a flourish at the point of impact, a fanfare, a style bonus, and a beat of
  // slow motion. Every screen in an online game works these out from the same
  // shot, so nothing is sent; slow motion is skipped there to keep clocks synced.
  // ---------------------------------------------------------------------------
  /** What a hit earned, if anything: { text, tier, bonus } with tier 1 (nice) to 4 (legendary). */
  function featOf(game, victim, owner, shot, hit) {
    if (!owner) return null;
    const dead = !victim.alive;
    if (victim === owner) return dead ? { text: "OWN GOAL", tier: 2, own: true, bonus: 0 } : null;
    const windy = hit.direct && Math.abs(game.wind) >= 7;
    const orbit = !!shot && shot.top < PLAY_TOP - 100;
    const far = !!shot && Math.abs(victim.x - shot.sx) >= 420;
    if (dead) game.volleyKills++;
    if (dead && game.volleyKills >= 3) return { text: "TRIPLE KILL", tier: 4, bonus: 500 };
    if (dead && game.volleyKills === 2) return { text: "DOUBLE KILL", tier: 4, bonus: 300 };
    // The same feats count for less when the tank survives them.
    const tier = dead ? 3 : 2;
    if (orbit) return { text: "FROM ORBIT", tier: tier, bonus: dead ? 250 : 150 };
    if (far) return { text: "LONG SHOT", tier: tier, bonus: dead ? 200 : 120 };
    if (windy) return { text: "WIND RIDER", tier: tier, bonus: dead ? 200 : 120 };
    if (!dead) return hit.direct ? { text: "BULLSEYE", tier: 1, bonus: 100 } : null;
    if (!hit.direct && hit.falloff < 0.3) return { text: "LUCKY HIT", tier: 2, bonus: 150 };
    if (hit.direct && hit.full) return { text: "DEAD CENTER", tier: 2, bonus: 150 };
    return null;
  }

  function cheer(game, feat, x, y, owner) {
    const big = feat.tier >= 2;
    let bonus = 0;
    if (!feat.own && feat.bonus && owner && !game.daily) {
      bonus = feat.bonus;
      owner.roundBonus = (owner.roundBonus || 0) + bonus;
    }
    game.cheer = {
      text: feat.text + "!",
      who: owner ? owner.name + (bonus ? "  +$" + bonus : "") : "",
      color: feat.own ? C.lred : owner ? owner.color : C.yellow,
      hue: !feat.own && owner ? owner.hue : -1,
      tier: feat.tier,
      own: !!feat.own,
      x: x,
      y: y,
      t: 0,
      life: big ? 1.9 : 1.1,
    };
    if (!feat.own && owner) {
      burst(game, x, y - 6, 8 + feat.tier * 8, {
        colors: [owner.color, C.white, C.yellow],
        spd: 110 + feat.tier * 30,
        up: 130,
        life: 0.95,
        sz: 2,
      });
    }
    if (big && !REDUCE_MOTION) {
      if (!game.net) game.slowmo = 0.3 + feat.tier * 0.08;
      game.punch = 1;
      if (game.v3) game.v3.punch(x);
    }
    Sfx.cheer(feat.tier, feat.own);
    if (bonus) Sfx.bonus();
  }

  function applyBlast(game, cx, cy, weapon, owner, shot) {
    const r = weapon.radius;
    excavate(game.height, cx, cy, r);
    game.terrainDirty = true;
    burst(game, cx, cy, Math.round(10 + r * 0.7), {
      colors: [C.yellow, C.lred, C.white, C.brown],
      spd: 70 + r * 2,
      up: 70,
      sz: 2,
    });
    burst(game, cx, cy, Math.round(8 + r * 0.45), {
      colors: [C.brown, "#774400", C.dgray],
      spd: 50 + r,
      up: 30,
      life: 0.55,
      sz: 2,
    });
    addShake(game, r > 36 ? 10 : r > 20 ? 6 : 3.2);
    if (r > 36 && !game.net && !REDUCE_MOTION) game.hitStop = Math.max(game.hitStop || 0, 0.055);

    let punched = false;
    let feat = null;
    for (let i = 0; i < game.tanks.length; i++) {
      const t = game.tanks[i];
      if (!t.alive) continue;
      const tx = t.x;
      const ty = t.y - 4;
      const d = Math.hypot(tx - cx, ty - cy);
      const reach = r + 10;
      if (d < reach) {
        const falloff = 1 - d / reach;
        const direct = falloff > 0.82;
        let dmg = Math.round(weapon.damage * (0.35 + 0.65 * falloff));
        if (direct) dmg = Math.round(dmg * 1.35);
        const full = t.hp >= MAX_HP;
        const res = hurt(game, t, dmg, owner, direct);
        if (res === "hit") {
          punched = true;
          const f = featOf(game, t, owner, shot, { direct: direct, falloff: falloff, full: full });
          if (f && (!feat || f.tier > feat.tier)) feat = f;
        }
      } else if (d < reach + 40) {
        if (game.dailyShot && !t.human) game.dailyShot.close = true;
        callout(game, t.x, t.y - 24, "CLOSE!", C.yellow);
        if (t !== owner && Math.random() < 0.65) sayQuip(game, t, "close");
        addShake(game, 2.4);
      }
    }
    if (punched) addShake(game, r > 20 ? 8 : 5);
    if (feat) cheer(game, feat, cx, cy, owner);
    // Tanks never drive, so a crate is claimed by shooting it: one caught in
    // the blast goes to whoever fired.
    for (let i = game.crates.length - 1; i >= 0; i--) {
      const c = game.crates[i];
      if (Math.hypot(c.x - cx, c.y - 2 - cy) < r + 6) claimCrate(game, i, owner);
    }
    game.explosions.push({
      x: cx,
      y: cy,
      r: r,
      t: 0,
      life: r > 36 ? 0.36 : 0.22,
      big: r > 20,
    });
    Sfx.explode(r > 20);
  }

  function hurt(game, tank, dmg, owner, direct) {
    if (!tank.alive || dmg <= 0) return null;
    if (owner && owner !== tank) {
      tank.lastHitter = owner;
      tank.lastHitTurn = game.turnNumber;
    }
    if (tank.shields > 0) {
      tank.shields--;
      tank.flash = 0.28;
      callout(game, tank.x, tank.y - 24, "BLOCKED", C.lcyan);
      burst(game, tank.x, tank.y - 8, 8, {
        colors: [C.lcyan, C.white],
        spd: 50,
        up: 20,
        g: false,
        life: 0.25,
      });
      addShake(game, 4);
      Sfx.hit();
      return "block";
    }
    const dealt = Math.min(dmg, tank.hp);
    tank.hp -= dealt;
    if (owner && owner !== tank) owner.roundDmg = (owner.roundDmg || 0) + dealt;
    tank.flash = 0.2;
    callout(game, tank.x, tank.y - 28, direct ? "DIRECT HIT" : "-" + dmg, direct ? C.yellow : C.lred);
    burst(game, tank.x, tank.y - 6, 8, {
      colors: [tank.color, C.white, C.yellow],
      spd: 80,
      up: 40,
      g: false,
      life: 0.25,
    });
    addShake(game, dmg >= 60 ? 11 : 7);
    if (dmg >= 60 && !game.net && !REDUCE_MOTION) game.hitStop = Math.max(game.hitStop || 0, 0.04);
    Sfx.hit();
    if (tank.hp <= 0) kill(game, tank, owner);
    return "hit";
  }

  function kill(game, tank, owner) {
    if (!tank.alive && tank.hp <= 0 && tank.death > 0) return;
    tank.alive = false;
    tank.hp = 0;
    tank.death = 1.15;
    if (owner && owner !== tank) {
      owner.roundKills = (owner.roundKills || 0) + 1;
      if (owner.alive && Math.random() < 0.75) sayQuip(game, owner, "kill");
    } else if (owner === tank) {
      sayQuip(game, tank, "own");
    }
    if (!game.net && !REDUCE_MOTION) game.hitStop = Math.max(game.hitStop || 0, 0.05);
    tank.bits = [];
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 90;
      tank.bits.push({
        x: tank.x,
        y: tank.y - 6,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 80,
        c: i % 3 === 0 ? C.dgray : tank.color,
        own: i % 3 !== 0,
      });
    }
    burst(game, tank.x, tank.y - 4, 22, {
      colors: [C.white, C.yellow, C.lred, C.red, tank.color],
      spd: 130,
      up: 90,
      life: 0.6,
    });
    addShake(game, 9);
    game.explosions.push({
      x: tank.x,
      y: tank.y - 4,
      r: 22,
      t: 0,
      life: 0.55,
      big: true,
    });
    if (!inWater(game.water, tank.x, tank.y)) {
      excavate(game.height, tank.x, tank.y, 16);
      game.terrainDirty = true;
    }
    Sfx.death();
    game.pendingCrate = true;
    if (game.living().length <= 1) game.captureIn = 0.14;
  }

  function grantLoot(tank, kind) {
    if (kind === "nuke") tank.ammo[weaponIndex("nuke")] += 1;
    else if (kind === "bomb") tank.ammo[weaponIndex("bomb")] += 2;
    else if (kind === "mirv") tank.ammo[weaponIndex("mirv")] += 1;
    else if (kind === "dirt") tank.ammo[weaponIndex("dirt")] += 1;
    else tank.ammo[weaponIndex("digger")] += 1;
  }

  function spawnCrate(game) {
    if (game.crates.length >= 2) return;
    const rng = game.rng("crate");
    let x = irand(36, W - 36, rng);
    for (let tries = 0; tries < 8; tries++) {
      let clear = true;
      for (let i = 0; i < game.tanks.length; i++) {
        if (Math.abs(game.tanks[i].x - x) < 28) clear = false;
      }
      if (clear) break;
      x = irand(36, W - 36, rng);
    }
    if (game.water && x > game.water.x0 - 8 && x < game.water.x1 + 8) return;
    const pool = game.suddenDeath ? HEAVY_CRATES : CRATE_KINDS;
    game.crates.push({
      x: x,
      y: PLAY_TOP + 6,
      vy: 16,
      kind: pool[irand(0, pool.length - 1, rng)],
      grounded: false,
      blink: 0,
    });
  }

  function stepCrates(game, dt) {
    for (let i = game.crates.length - 1; i >= 0; i--) {
      const c = game.crates[i];
      c.blink += dt;
      const ground = surfaceY(game.height, c.x) - 3;
      if (!c.grounded) {
        c.vy += GRAVITY * 0.7 * dt;
        c.y += c.vy * dt;
        if (c.y >= ground) {
          c.y = ground;
          c.grounded = true;
          c.vy = 0;
        }
      } else {
        c.y = ground;
      }
      for (let t = 0; t < game.tanks.length; t++) {
        const tank = game.tanks[t];
        if (!tank.alive) continue;
        if (Math.abs(tank.x - c.x) < 14 && Math.abs(tank.y - c.y) < 16) {
          claimCrate(game, i, tank);
          break;
        }
      }
    }
  }

  /** Crate i's rounds go to tank. With nobody left to take them, it just bursts. */
  function claimCrate(game, i, tank) {
    const c = game.crates[i];
    game.crates.splice(i, 1);
    burst(game, c.x, c.y, 10, {
      colors: [C.yellow, C.white, C.lgreen],
      spd: 60,
      up: 40,
      g: false,
      life: 0.3,
    });
    if (!tank || !tank.alive) return;
    grantLoot(tank, c.kind);
    // The banner gives way to the next turn's almost at once; the callout stays.
    callout(game, c.x, c.y - 14, "+" + c.kind.toUpperCase(), C.lgreen);
    Sfx.pickup();
    game.banner = tank.name + "  +" + c.kind.toUpperCase();
    game.bannerT = 0.9;
  }

  function crateHit(c, x, y) {
    return Math.abs(x - c.x) <= 6 && y >= c.y - 7 && y <= c.y + 2;
  }

  function stepShots(game, dt) {
    dt *= 1.6;
    const sub = 6;
    const sdt = dt / sub;
    for (let i = game.shots.length - 1; i >= 0; i--) {
      const p = game.shots[i];
      if (p.dead) {
        game.shots.splice(i, 1);
        continue;
      }
      for (let s = 0; s < sub; s++) {
        if (p.dead) break;
        p.vx += game.wind * WIND_K * sdt;
        p.vy += GRAVITY * sdt;
        p.x += p.vx * sdt;
        p.y += p.vy * sdt;
        p.dist += Math.hypot(p.vx, p.vy) * sdt;
        if (p.y < p.top) p.top = p.y;
        if (!p.armed && p.dist > 16) p.armed = true;

        p.trail.push(p.x, p.y);
        if (p.trail.length > 48) p.trail.splice(0, 2);

        if (p.x < 0 || p.x >= W || p.y >= H) {
          p.dead = true;
          break;
        }
        if (p.y < PLAY_TOP - 80) continue;

        if (!p.whistled && p.vy > 30 && (p.weapon.id === "nuke" || (p.weapon.id === "bomb" && p.top < PLAY_TOP + 20))) {
          p.whistled = true;
          Sfx.whistle(p.weapon.id === "nuke");
        }

        if (p.weapon.kind === "mirv" && !p.split && p.vy > 10 && p.y > PLAY_TOP + 10) {
          p.split = true;
          p.weapon = MIRV_WARHEAD;
          spawnShot(game, p.owner, MIRV_WARHEAD, p.x, p.y, 0, 0, {
            vx: p.vx - 55,
            vy: p.vy + 8,
            sx: p.sx,
            top: p.top,
            armed: true,
            weapon: MIRV_WARHEAD,
          });
          spawnShot(game, p.owner, MIRV_WARHEAD, p.x, p.y, 0, 0, {
            vx: p.vx + 55,
            vy: p.vy + 8,
            sx: p.sx,
            top: p.top,
            armed: true,
            weapon: MIRV_WARHEAD,
          });
          burst(game, p.x, p.y, 8, {
            colors: [C.white, C.lcyan],
            spd: 40,
            up: 10,
            g: false,
            life: 0.2,
          });
        }

        if (inWater(game.water, p.x, p.y)) {
          splash(game, p.x, game.water.y);
          p.dead = true;
          break;
        }

        if (p.armed) {
          for (let t = 0; t < game.tanks.length; t++) {
            if (tankHit(game.tanks[t], p.x, p.y, 1)) {
              if (p.weapon.kind === "mound") applyMound(game, p.x, p.y, p.weapon);
              else applyBlast(game, p.x, p.y, p.weapon, p.owner, p);
              p.dead = true;
              break;
            }
          }
          for (let k = game.crates.length - 1; k >= 0 && !p.dead; k--) {
            if (!crateHit(game.crates[k], p.x, p.y)) continue;
            claimCrate(game, k, p.owner);
            if (p.weapon.kind === "mound") applyMound(game, p.x, p.y, p.weapon);
            else applyBlast(game, p.x, p.y, p.weapon, p.owner, p);
            p.dead = true;
          }
          if (p.dead) break;
        }

        const ground = surfaceY(game.height, p.x);
        const inDirt = p.y >= ground;
        if (p.weapon.kind === "digger" && p.digLeft > 0 && (inDirt || p.digging)) {
          p.digging = true;
          p.vy = Math.max(p.vy, 90);
          p.vx *= 0.94;
          trench(game.height, p.x, p.y, 5);
          game.terrainDirty = true;
          if (Math.random() < 0.35) {
            burst(game, p.x, p.y, 2, {
              colors: [C.brown, C.yellow],
              spd: 40,
              up: 20,
              life: 0.2,
            });
          }
          p.digLeft -= sdt;
          if (p.digLeft <= 0) {
            applyBlast(game, p.x, p.y, p.weapon, p.owner, p);
            p.dead = true;
          }
        } else if (inDirt) {
          if (p.weapon.kind === "mound") applyMound(game, p.x, p.y, p.weapon);
          else applyBlast(game, p.x, p.y, p.weapon, p.owner, p);
          p.dead = true;
        }
      }
    }
  }

  function previewArc(tank, wind, height, water, tanks, full) {
    const m = muzzle(tank);
    const rad = (tank.angle * Math.PI) / 180;
    const v = tank.power * POWER_K;
    let x = m.x;
    let y = m.y;
    let vx = Math.cos(rad) * v;
    let vy = -Math.sin(rad) * v;
    const pts = [];
    let hitX = null;
    let hitY = null;
    let hitTank = false;
    const dt = full ? 1 / 120 : 0.032;
    const steps = full ? 720 : 12;
    const stride = full ? 10 : 2;
    let dist = 0;
    for (let i = 0; i < steps; i++) {
      vx += wind * WIND_K * dt;
      vy += GRAVITY * dt;
      x += vx * dt;
      y += vy * dt;
      dist += Math.hypot(vx, vy) * dt;
      if (x < 0 || x >= W || y >= H) break;
      if (inWater(water, x, y)) {
        hitX = x;
        hitY = water.y;
        break;
      }
      if (full && dist > 16 && tanks) {
        let hit = false;
        for (let t = 0; t < tanks.length; t++) {
          if (tankHit(tanks[t], x, y, 1)) {
            hit = true;
            hitTank = true;
            hitX = x;
            hitY = y;
            break;
          }
        }
        if (hit) break;
      }
      if (y >= PLAY_TOP && y >= surfaceY(height, x)) {
        hitX = x;
        hitY = surfaceY(height, x);
        break;
      }
      if (i % stride === stride - 1) pts.push(x, y);
    }
    return { pts: pts, hitX: hitX, hitY: hitY, hitTank: hitTank };
  }

  // ---------------------------------------------------------------------------
  // AI — sample trajectories; slop depends on difficulty, targeting by callsign
  // ---------------------------------------------------------------------------
  function simulateImpact(sx, sy, angle, power, wind, height, water, maxT) {
    const rad = (angle * Math.PI) / 180;
    const v = power * POWER_K;
    let x = sx;
    let y = sy;
    let vx = Math.cos(rad) * v;
    let vy = -Math.sin(rad) * v;
    const dt = 1 / 40;
    const tMax = maxT || 6;
    for (let t = 0; t < tMax; t += dt) {
      vx += wind * WIND_K * dt;
      vy += GRAVITY * dt;
      x += vx * dt;
      y += vy * dt;
      if (x < 0 || x >= W || y >= H) return { x: x, y: y };
      if (inWater(water, x, y)) return { x: x, y: y };
      if (y >= PLAY_TOP && y >= surfaceY(height, x)) return { x: x, y: y };
    }
    return { x: x, y: y };
  }

  function aiPickTarget(game, tank, foes) {
    if (foes.length === 1) return foes[0];
    // Callsign personalities:
    // VIPER  — finishes wounded tanks first.
    // HAMMER — aims at clustered foes to maximize splash.
    // BRUTUS — hunts the series leader (or human).
    let best = foes[0];
    let bestScore = -1e9;
    for (let i = 0; i < foes.length; i++) {
      const f = foes[i];
      const dist = Math.abs(f.x - tank.x);
      let score = -dist * 0.25;
      if (tank.name === "VIPER") {
        score += (MAX_HP - f.hp) * 1.4;
      } else if (tank.name === "HAMMER") {
        let cluster = 0;
        for (let j = 0; j < foes.length; j++) {
          if (i !== j && Math.abs(foes[j].x - f.x) < 110) cluster += 60;
        }
        score += cluster - Math.abs(f.x - W / 2) * 0.15;
      } else if (tank.name === "BRUTUS") {
        const r = game.roster && game.roster[f.id];
        score += (r ? r.wins * 45 : 0) + (f.human ? 30 : 0);
      }
      if (score > bestScore) {
        bestScore = score;
        best = f;
      }
    }
    return best;
  }

  function aiChoose(game, tank) {
    const foes = game.tanks.filter(function (t) {
      return t.alive && t !== tank;
    });
    if (!foes.length) return { angle: tank.angle, power: tank.power, weapon: 0 };

    const target = aiPickTarget(game, tank, foes);
    const bestD = Math.abs(target.x - tank.x);

    const diff = game.difficulty;
    const rng = game.rng("cpu");
    const misread = [0, 1.6, 0.7][diff] * (rng() * 2 - 1);
    const windUse = game.wind * [0.2, 1, 1][diff] + misread;
    const coarse = [6, 4, 3][diff];
    const slopA = [16, 4, 2][diff];
    const slopP = [18, 6, 3][diff];

    const facingRight = target.x >= tank.x;
    const a0 = facingRight ? 6 : 94;
    const a1 = facingRight ? 86 : 174;
    const pMax = maxPowerFor(tank);

    function solveFor(tx, ty) {
      const right = tx >= tank.x;
      const lo = right ? 6 : 94;
      const hi = right ? 86 : 174;
      let p = { err: 1e9, angle: right ? 45 : 135, power: 60, hit: { x: tx, y: ty } };
      for (let angle = lo; angle <= hi; angle += coarse) {
        const m = muzzleFor(tank, angle);
        for (let power = 22; power <= pMax; power += coarse + 1) {
          const hit = simulateImpact(m.x, m.y, angle, power, windUse, game.height, game.water);
          const err = Math.hypot(hit.x - tx, hit.y - ty);
          if (err < p.err) p = { err: err, angle: angle, power: power, hit: hit };
        }
      }
      if (diff > 0) {
        for (let angle = p.angle - 5; angle <= p.angle + 5; angle++) {
          if (angle < 1 || angle > 179) continue;
          const m = muzzleFor(tank, angle);
          for (let power = p.power - 5; power <= p.power + 5; power++) {
            if (power < 10 || power > pMax) continue;
            const hit = simulateImpact(m.x, m.y, angle, power, windUse, game.height, game.water);
            const err = Math.hypot(hit.x - tx, hit.y - ty);
            if (err < p.err) p = { err: err, angle: angle, power: power, hit: hit };
          }
        }
      }
      return p;
    }

    let pick = solveFor(target.x, target.y - 4);
    let snipingCrate = false;

    // On Normal/Hard, snipe a reachable supply crate when the shot on the foe is tricky.
    if (diff > 0 && game.crates.length && (pick.err > 28 || rng() < 0.25)) {
      for (let i = 0; i < game.crates.length; i++) {
        const c = game.crates[i];
        const cp = solveFor(c.x, c.y - 2);
        if (cp.err < 16 && Math.hypot(cp.hit.x - tank.x, cp.hit.y - tank.y) > 36) {
          pick = cp;
          snipingCrate = true;
          break;
        }
      }
    }

    pick.angle = clamp(pick.angle + irand(-slopA, slopA, rng), 1, 179);
    pick.power = clamp(pick.power + irand(-slopP, slopP, rng), 10, pMax);

    const selfDist = Math.hypot(pick.hit.x - tank.x, pick.hit.y - (tank.y - 4));
    let w = 0;
    if (snipingCrate) {
      w = 0;
    } else if (diff === 0) {
      if (rng() < 0.2 && tank.ammo[1] > 0 && selfDist > WEAPONS[1].radius + 16) w = 1;
    } else if (tank.ammo[4] > 0 && pick.err < 55 && selfDist > WEAPONS[4].radius + 18) {
      w = 4; // Nuke first when in range and safe from own blast
    } else if (tank.name === "HAMMER" && bestD > 160 && tank.ammo[2] > 0 && selfDist > 40) {
      w = 2;
    } else if (pick.err < 40 && tank.ammo[1] > 0 && selfDist > WEAPONS[1].radius + 16) {
      w = 1;
    } else if (bestD > 180 && tank.ammo[2] > 0 && selfDist > 40) {
      w = 2;
    } else if (tank.ammo[5] > 0 && rng() < 0.2 && selfDist > 30) {
      w = 5;
    } else if (pick.err > 70 && tank.ammo[3] > 0 && rng() < 0.35 && selfDist > 36) {
      w = 3;
    }
    pick.weapon = w;
    return pick;
  }

  // ---------------------------------------------------------------------------
  // Game object
  // ---------------------------------------------------------------------------
  function Game(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.ctx.imageSmoothingEnabled = false;
    // Backing pixels per game pixel: 1 in 1990 (the browser scales it up
    // blocky), more in 2026 so the smooth shapes stay sharp.
    this.scale = 1;
    this.paperSky = null;
    this.retroSky = null;
    this.terrainCache = null;
    this.terrainDirty = true;
    this.baseHeight = null;
    this.quip = null;
    this.hitStop = 0;
    this.suddenDeath = false;
    this.titleBoxes = [];
    this.startBox = null;
    this.soundBox = null;
    this.arcBox = null;

    this.mode = "title";
    this.playMode = "cpu";
    this.difficulty = 1;
    this.hotseatPlayers = 2;
    this.cpuCount = 1;
    this.titleRow = 0;

    this.height = null;
    this.tanks = [];
    this.shots = [];
    this.explosions = [];
    this.particles = [];
    this.crates = [];
    this.stars = [];
    this.wind = 0;
    this.turn = 0;
    this.dropIndex = 0;
    this.dropWait = 0;
    this.ai = null;
    this.banner = "";
    this.bannerT = 0;
    this.winner = null;
    this.time = 0;
    this.shake = 0;
    this.previewOn = true;
    this.pendingCrate = false;
    this.turnNumber = 0;
    this.humanLost = false;
    this.roster = null;
    this.round = 1;
    this.mapIndex = 0;
    this.mapKind = "canyon";
    this.water = null;
    this.callouts = [];
    this.seriesOver = false;
    this.roundScored = false;
    this.roundLines = [];
    this.shopPlayer = 0;
    this.shopCursor = 0;
    this.shopNote = "";
    this.shopCpu = 0;
    this.pointer = { down: false, dragged: false, x: 0, y: 0, sx: 0, sy: 0, power: 60, aim: false };
    this.weaponBoxes = [];
    this.handoffLock = 0;
    this.handoffKind = "";
    this.net = null;
    this.onlineRole = "host";
    this.netCpu = 0;
    this.lobbyRow = 0;
    this.lobbyBoxes = [];
    this.joinCode = "";
    this.joinError = "";
    this.turnSeq = 0;
    this.clock = 0;
    this.fireLock = 0;
    this.waitT = 0;
    this.shopReady = false;
    this.demo = false;
    this.demoT = 0;
    this.captureIn = 0;
    this.captureNext = false;
    this.finalFrame = null;
    this.finalFrameRound = 0;
    this.shareT = 0;
    this.shareBox = null;
    this.daily = null;
    this.dailyShot = null;
    this.dailyInfo = null;
    this.savedDifficulty = 1;
    // Public rooms (js/net.js lobby): whether a hosted room is listed, and the
    // list the join screen is browsing.
    this.netPublic = false;
    this.browse = null;
    this.browseState = "";
    this.publicRooms = [];
    this.realRooms = 0;
    this.joinPick = -1;
    this.joinBoxes = [];
    // Room chat: recent lines, and whether the chat box has the keyboard.
    this.chat = [];
    this.chatOpen = false;
    // Names and colors: what is saved, and the screen that edits it while it is open.
    this.profile = Profile.load();
    this.setup = null;
    this.askName = null;
    this.nameFocus = false;
    // 3D view (js/view3d.js): wanted, the renderer, and whether this frame used it.
    this.view3d = false;
    this.v3 = null;
    this.in3d = false;
    // Great-shot celebration: the headline, slow motion left, zoom punch, kills this shot.
    this.cheer = null;
    this.slowmo = 0;
    this.punch = 0;
    this.volleyKills = 0;

    this.rebuildStars();
  }

  /** The title screen's rows, top to bottom. `pick` is whatever the mode asks next. */
  Game.prototype.titleRowIds = function () {
    const ids = ["mode", "pick"];
    if (this.playMode === "cpu") ids.push("cpu");
    ids.push("tank", "sound");
    return ids;
  };

  Game.prototype.titleRows = function () {
    return this.titleRowIds().length;
  };

  /** Random numbers for one part of the game: seeded on the Daily Hill, free everywhere else. */
  Game.prototype.rng = function (stream) {
    return this.daily ? this.daily.rngs[stream] : Math.random;
  };

  /** What the title screen shows for today. Also settles a run that was left unfinished. */
  Game.prototype.refreshDailyInfo = function () {
    const day = dailyNumber();
    const before = DailyStore.load().last;
    const stats = DailyStore.settleAbandoned();
    if (before && !before.done && stats.last && stats.last.done) {
      trackDailyEnd(before.day, "left", before.marks || "", false, 0);
    }
    this.dailyInfo = { day: day, kit: dailyKit(day), stats: stats, rec: DailyStore.today(stats, day) };
    return this.dailyInfo;
  };

  Game.prototype.beginDaily = function () {
    const info = this.refreshDailyInfo();
    if (!this.daily) this.savedDifficulty = this.difficulty;
    this.difficulty = DAILY_LEVEL;
    this.daily = {
      day: info.day,
      rngs: dailyRngs(info.day),
      kit: info.kit,
      // Already played today: this run is practice and changes nothing.
      practice: !!info.rec,
      started: false,
      marks: "",
      result: info.rec,
      stats: info.stats,
    };
    track("daily_start", { daily_number: info.day, practice: !!info.rec });
  };

  Game.prototype.dailyFired = function () {
    const d = this.daily;
    const foe = this.tanks.filter(function (t) {
      return !t.human;
    })[0];
    this.dailyShot = { hp: foe ? foe.hp : 0, close: false };
    if (d.practice) return;
    // Until it lands, a shell in the air counts as a miss.
    if (!d.started) {
      d.started = true;
      DailyStore.begin(d.day, d.marks + "m");
    } else {
      DailyStore.progress(d.day, d.marks + "m");
    }
  };

  /** Once your shell (and anything it knocked loose) has settled, mark the shot. */
  Game.prototype.dailyMark = function () {
    const d = this.daily;
    const shot = this.dailyShot;
    this.dailyShot = null;
    const foe = this.tanks.filter(function (t) {
      return !t.human;
    })[0];
    let m = "m";
    if (foe && !foe.alive) m = "k";
    else if (foe && foe.hp < shot.hp) m = "h";
    else if (shot.close) m = "c";
    d.marks += m;
    if (!d.practice) DailyStore.progress(d.day, d.marks);
  };

  Game.prototype.rebuildStars = function () {
    this.stars = [];
    for (let i = 0; i < 48; i++) {
      this.stars.push({
        x: irand(0, W - 1),
        y: irand(PLAY_TOP + 2, PLAY_TOP + 120),
        c: Math.random() < 0.2 ? C.white : C.gray,
      });
    }
    this.retroSky = null;
  };

  Game.prototype.living = function () {
    return this.tanks.filter(function (t) {
      return t.alive;
    });
  };

  Game.prototype.current = function () {
    if (!this.tanks.length) return null;
    return this.tanks[this.turn % this.tanks.length];
  };

  Game.prototype.applyModeCounts = function () {
    if (this.demo) {
      this.tankCount = CPU_CALLSIGNS.length;
      this.humanCount = 0;
    } else if (this.net) {
      this.humanCount = this.net.seats.length;
      this.tankCount = Math.min(MAX_TANKS, this.humanCount + this.netCpu);
    } else if (this.playMode === "daily") {
      this.tankCount = 2;
      this.humanCount = 1;
    } else if (this.playMode === "cpu") {
      this.tankCount = 1 + this.cpuCount;
      this.humanCount = 1;
    } else {
      this.tankCount = this.hotseatPlayers;
      this.humanCount = this.hotseatPlayers;
    }
  };

  /** What this screen's player asks a room for: their name, and a color if they picked one. */
  Game.prototype.myWant = function () {
    const p = this.profile.players[0];
    return { name: cleanName(p.name), hue: p.picked ? p.hue : -1 };
  };

  /** Names and colors for a new series: the room's when online, otherwise the ones saved here. */
  Game.prototype.seriesLooks = function (n, humans) {
    if (this.net) return this.roomLooks();
    const wants = [];
    for (let i = 0; i < humans && !this.demo; i++) {
      wants.push({ name: this.profile.players[i].name, hue: this.profile.players[i].hue });
    }
    return seatLooks(wants, n, this.difficulty);
  };

  Game.prototype.startSeries = function () {
    if (this.net) this.hostSeatSeries();
    if (this.playMode === "daily" && !this.net && !this.demo) this.beginDaily();
    this.applyModeCounts();
    const n = this.tankCount;
    const humans = this.humanCount;
    const looks = this.seriesLooks(n, humans);
    this.roster = [];
    for (let i = 0; i < n; i++) {
      const human = i < humans;
      this.roster.push({
        id: i,
        name: looks[i].name,
        hue: looks[i].hue,
        color: hueColor(looks[i].hue),
        dim: hueDim(looks[i].hue),
        human: human,
        cash: 250,
        wins: 0,
        ammo: WEAPONS.map(function (w) {
          return w.ammo === Infinity ? Infinity : w.ammo;
        }),
        shields: 0,
        guidance: 1,
        shots: 0,
        kills: 0,
        dmg: 0,
      });
    }
    if (this.daily) applyKit(this.roster[0], this.daily.kit.id);
    this.round = 1;
    this.mapIndex = 0;
    this.seriesOver = false;
    this.shareT = 0;
    this.newBattle();
  };

  function slotX(i, n, kind, rng) {
    if (kind === "water") {
      const leftN = Math.ceil(n / 2);
      if (i < leftN) return Math.round(28 + ((i + 0.5) * 170) / leftN);
      const j = i - leftN;
      const rightN = n - leftN;
      return Math.round(436 + ((j + 0.5) * 160) / rightN);
    }
    const margin = kind === "canyon" ? 34 : 48;
    return clamp(Math.round(margin + ((W - margin * 2) * (i + 0.5)) / n + irand(-6, 6, rng)), 24, W - 24);
  }

  Game.prototype.newBattle = function () {
    if (!this.roster) {
      this.startSeries();
      return;
    }
    const rng = this.rng("map");
    const kind = this.daily ? DAILY_MAPS[irand(0, DAILY_MAPS.length - 1, rng)] : MAPS[this.mapIndex % MAPS.length];
    this.mapIndex++;
    const map = generateMap(kind, rng);
    let wind = irand(-9, 9, rng);
    if (Math.abs(wind) < 2) wind = irand(0, 1, rng) ? 2 : -2;
    const xs = [];
    for (let i = 0; i < this.roster.length; i++) xs.push(slotX(i, this.roster.length, kind, rng));
    this.layBattle(kind, map, wind, xs);
    if (this.daily) {
      this.banner = "DAILY HILL #" + this.daily.day;
      this.bannerT = 1.3;
    }
    if (this.net) this.netSend({ t: "battle", s: this.battleSnapshot() });
  };

  /** Fresh hill from rolled (or received) map, wind, and tank slots. */
  Game.prototype.layBattle = function (kind, map, wind, xs) {
    this.mapKind = kind;
    this.height = map.height;
    this.baseHeight = new Float32Array(map.height);
    this.terrainDirty = true;
    this.water = map.water;
    this.rebuildStars();
    this.shots = [];
    this.explosions = [];
    this.particles = [];
    this.crates = [];
    this.callouts = [];
    this.winner = null;
    this.shake = 0;
    this.pendingCrate = false;
    this.turnNumber = 0;
    this.suddenDeath = false;
    this.quip = null;
    this.hitStop = 0;
    this.roundScored = false;
    this.roundLines = [];
    this.wind = wind;
    this.windShift = false;
    this.cheer = null;
    this.slowmo = 0;
    this.punch = 0;

    this.tanks = [];
    for (let i = 0; i < this.roster.length; i++) {
      const src = this.roster[i];
      const x = xs[i];
      this.tanks.push({
        id: src.id,
        name: src.name,
        hue: src.hue,
        color: src.color,
        dim: src.dim,
        human: src.human,
        x: x,
        y: PLAY_TOP - 10,
        vy: 0,
        falling: true,
        fallAcc: 0,
        angle: x < W / 2 ? 50 : 130,
        power: 58,
        hp: MAX_HP,
        alive: true,
        weapon: 0,
        ammo: src.ammo.map(function (n) {
          return n;
        }),
        shields: src.shields,
        guidance: src.guidance,
        roundKills: 0,
        roundDmg: 0,
        roundBonus: 0,
        lastAngle: null,
        lastPower: null,
        lastHitter: null,
        lastHitTurn: -99,
        flash: 0,
        death: 0,
        bits: null,
        dropped: false,
      });
    }
    this.dropIndex = 0;
    this.dropWait = 0.04;
    this.turn = 0;
    this.ai = null;
    this.banner = MAP_LABEL[kind];
    this.bannerT = 0.8;
    if (this.humanCount > 1 && !this.net) {
      this.mode = "handoff";
      this.handoffKind = "open";
      this.handoffLock = 0.45;
      flushTaps();
    } else {
      this.handoffKind = "";
      this.mode = "drop";
    }
  };

  function seriesChamp(roster) {
    let best = roster[0];
    let tied = false;
    for (let i = 1; i < roster.length; i++) {
      if (roster[i].wins > best.wins) {
        best = roster[i];
        tied = false;
      } else if (roster[i].wins === best.wins) tied = true;
    }
    return tied ? null : best;
  }

  function leaderState(roster) {
    let best = 0;
    let count = 0;
    for (let i = 0; i < roster.length; i++) {
      if (roster[i].wins > best) {
        best = roster[i].wins;
        count = 1;
      } else if (roster[i].wins === best) count++;
    }
    return { best: best, count: count };
  }

  function applyBuy(roster, item) {
    if (roster.cash < item.cost) return false;
    roster.cash -= item.cost;
    if (item.id === "shield") roster.shields++;
    else if (item.id === "guide") roster.guidance++;
    else if (item.id === "bomb") roster.ammo[weaponIndex("bomb")] += 2;
    else if (item.id === "mirv") roster.ammo[weaponIndex("mirv")] += 1;
    else if (item.id === "dirt") roster.ammo[weaponIndex("dirt")] += 1;
    else if (item.id === "nuke") roster.ammo[weaponIndex("nuke")] += 1;
    return true;
  }

  function cpuPurchase(roster, difficulty) {
    const byName = {
      VIPER: ["shield", "mirv", "bomb", "guide"],
      HAMMER: ["bomb", "mirv", "nuke", "dirt"],
      BRUTUS: ["nuke", "shield", "bomb", "mirv"],
    };
    const plans = [
      ["dirt", "bomb", "guide"],
      byName[roster.name] || ["bomb", "mirv", "shield", "dirt"],
      byName[roster.name] ? ["nuke"].concat(byName[roster.name]) : ["nuke", "shield", "mirv", "bomb"],
    ];
    const plan = plans[difficulty] || plans[1];
    const bought = [];
    for (let n = 0; n < 3; n++) {
      let did = false;
      for (let i = 0; i < plan.length; i++) {
        const item = SHOP.filter(function (s) {
          return s.id === plan[i];
        })[0];
        if (item && applyBuy(roster, item)) {
          bought.push(item.name);
          did = true;
          break;
        }
      }
      if (!did) break;
    }
    return bought.length ? "BUYS " + bought.join(" + ") : "SAVES THE CASH";
  }

  Game.prototype.playVictoryJingle = function () {
    if (this.net) {
      const seat = this.net.seat;
      const mine = this.tanks.filter(function (t) {
        return t.id === seat;
      })[0];
      if (mine && mine.alive) Sfx.win();
      else Sfx.lose();
      return;
    }
    const humansAlive = this.tanks.some(function (t) {
      return t.alive && t.human;
    });
    const anyHuman = this.tanks.some(function (t) {
      return t.human;
    });
    if (anyHuman && !humansAlive) Sfx.lose();
    else Sfx.win();
  };

  Game.prototype.enterVictory = function () {
    if (this.roundScored) {
      this.mode = "victory";
      return;
    }
    this.roundScored = true;
    const living = this.living();
    this.winner = living.length === 1 ? living[0] : null;
    this.roundLines = [];
    for (let i = 0; i < this.tanks.length; i++) {
      const t = this.tanks[i];
      const r = this.roster[t.id];
      r.ammo = t.ammo.map(function (n) {
        return n;
      });
      r.shields = t.shields;
      r.guidance = t.guidance;
      r.kills = (r.kills || 0) + (t.roundKills || 0);
      r.dmg = (r.dmg || 0) + (t.roundDmg || 0);
      let pay = (t.roundKills || 0) * 400 + (t.roundBonus || 0);
      const bits = [];
      if (t.roundKills) bits.push("+" + t.roundKills * 400 + " kills");
      if (t.roundBonus) bits.push("+" + t.roundBonus + " style");
      if (this.winner && t.id === this.winner.id) {
        pay += 700;
        r.wins++;
        bits.push("+700 win");
      } else if (t.alive) {
        pay += 150;
        bits.push("+150 alive");
      }
      r.cash += pay;
      if (bits.length) this.roundLines.push({ id: r.id, name: r.name, color: r.color, text: bits.join("  ") });
    }
    const lead = leaderState(this.roster);
    this.seriesOver = lead.best >= WINS_TO_TAKE || (this.round >= 5 && lead.count === 1) || this.round >= 7;
    if (this.daily) this.finishDaily();
    this.mode = "victory";
    this.playVictoryJingle();
    if (this.net) this.hostVictory();
    if (this.seriesOver && !(this.daily && this.daily.practice)) this.queueShare();
  };

  /** The Daily Hill is a single hill: whoever holds it, that's the result. */
  Game.prototype.finishDaily = function () {
    const d = this.daily;
    this.seriesOver = true;
    const won = !!(this.winner && this.winner.human);
    if (d.practice) {
      d.run = { won: won, left: false, marks: d.marks };
      trackDailyEnd(d.day, won ? "won" : "lost", d.marks, true, 0);
      return;
    }
    d.stats = DailyStore.finish(d.day, won, false, d.marks);
    trackDailyEnd(d.day, won ? "won" : "lost", d.marks, false, DailyStore.liveStreak(d.stats, d.day));
    d.result = { day: d.day, done: true, won: won, left: false, marks: d.marks };
  };

  Game.prototype.leaveVictory = function () {
    if (this.daily) this.toTitle();
    else if (!this.seriesOver) this.beginShop();
    else if (!this.isGuest()) this.startSeries();
  };

  Game.prototype.beginShop = function () {
    this.shopPlayer = 0;
    this.shopCursor = 0;
    this.shopNote = "";
    this.shopCpu = 0;
    this.mode = "shop";
    if (this.net) {
      // Everyone shops at once, each on their own screen.
      this.shopPlayer = this.net.seat;
      this.shopReady = false;
      return;
    }
    this.openShopPlayer();
  };

  Game.prototype.openShopPlayer = function () {
    if (this.shopPlayer >= this.roster.length) {
      this.round++;
      this.newBattle();
      return;
    }
    const r = this.roster[this.shopPlayer];
    this.shopCursor = 0;
    this.shopNote = "";
    if (!r.human) {
      this.shopNote = cpuPurchase(r, this.difficulty);
      this.shopCpu = this.demo ? 0.5 : 1.05;
      Sfx.ui();
    } else {
      this.shopCpu = 0;
    }
  };

  Game.prototype.advanceShop = function () {
    if (this.net) {
      if (this.shopReady) return;
      this.shopReady = true;
      this.shopNote = "";
      Sfx.ui();
      if (this.net.host) this.hostShopCheck();
      else this.netSend({ t: "shopdone" });
      return;
    }
    this.shopPlayer++;
    this.openShopPlayer();
  };

  Game.prototype.tryShopBuy = function () {
    const r = this.roster[this.shopPlayer];
    if (!r || !r.human || (this.net && this.shopReady)) return;
    if (this.shopCursor >= SHOP.length) {
      this.advanceShop();
      return;
    }
    const item = SHOP[this.shopCursor];
    if (applyBuy(r, item)) {
      this.shopNote = "BOUGHT " + item.name;
      Sfx.pickup();
      if (this.isGuest()) this.netSend({ t: "buy", id: item.id });
    } else {
      this.shopNote = "NEED $" + item.cost;
      Sfx.deny();
    }
  };

  Game.prototype.nextTurn = function (opts) {
    const living = this.living();
    if (living.length <= 1) {
      this.enterVictory();
      return;
    }
    // Turn 14+ Sudden Death (non-Daily): gale winds & heavy supply crates break stalemates!
    if (!this.daily && !this.suddenDeath && this.turnNumber >= 13) {
      this.suddenDeath = true;
      this.pendingCrate = true;
      Sfx.whoosh(16);
      const alive = this.living();
      if (alive.length) sayQuip(this, alive[0], "sudden");
    }
    const maxWind = this.suddenDeath ? 18 : 12;
    // Shift hard enough that last turn's winning aim usually misses now.
    const before = this.wind;
    const windRng = this.rng("wind");
    if (windRng() < 0.25 || this.suddenDeath) this.wind = irand(-maxWind, maxWind, windRng);
    else this.wind = clamp(this.wind + irand(-5, 5, windRng), -maxWind, maxWind);
    if (Math.abs(this.wind) < (this.suddenDeath ? 8 : 2)) this.wind = this.wind < 0 ? -(this.suddenDeath ? 8 : 2) : (this.suddenDeath ? 8 : 2);
    const windShift = Math.abs(this.wind - before) >= 5;
    this.windShift = windShift;
    if (Math.abs(this.wind) >= 4) Sfx.whoosh(this.wind);

    if (this.pendingCrate || (this.turnNumber > 0 && this.turnNumber % (this.suddenDeath ? 2 : 3) === 0 && this.rng("crate")() < 0.65)) {
      spawnCrate(this);
      this.pendingCrate = false;
    }

    let guard = 0;
    do {
      this.turn = (this.turn + 1) % this.tanks.length;
      guard++;
    } while (!this.tanks[this.turn].alive && guard < 8);

    const cur = this.current();
    cur.power = clamp(cur.power, 10, maxPowerFor(cur));
    this.ai = null;
    this.turnNumber++;
    this.turnSeq++;
    this.announceTurn();
    // Keys pressed while the last shell flew don't carry into this turn.
    flushTaps();
    this.fireLock = FIRE_LOCK;
    if (!cur.human) {
      const plan = aiChoose(this, cur);
      this.ai = {
        angle: plan.angle,
        power: plan.power,
        weapon: plan.weapon,
        think: 0.05,
      };
      cur.weapon = plan.weapon;
      this.mode = "aim";
    } else if (this.humanCount > 1 && !this.net && !(opts && opts.skipHandoff)) {
      this.mode = "handoff";
      this.handoffKind = "turn";
      this.handoffLock = 0.4;
      flushTaps();
    } else {
      this.mode = "aim";
      Sfx.ui();
    }
    if (this.net) this.hostTurn();
  };

  Game.prototype.announceTurn = function () {
    const cur = this.current();
    const mine = this.net && this.isLocal(cur);
    const who = mine ? "YOUR TURN" : cur.name;
    if (this.suddenDeath && this.turnNumber === 14) {
      this.banner = "SUDDEN DEATH  —  GALE WINDS!";
      this.bannerT = 1.5;
      return;
    }
    this.banner = who + (this.windShift ? "  WIND SHIFT" : mine ? "" : "  READY?");
    this.bannerT = this.windShift || mine ? 0.9 : 0.55;
  };

  /** Tanks this screen's player steers. Offline that's every human tank. */
  Game.prototype.isLocal = function (tank) {
    if (!tank || !tank.human) return false;
    return !this.net || tank.id === this.net.seat;
  };

  Game.prototype.isGuest = function () {
    return !!(this.net && !this.net.host);
  };

  Game.prototype.releaseHandoff = function () {
    if (this.mode !== "handoff") return;
    if (this.handoffLock > 0) return;
    flushTaps();
    if (this.handoffKind === "open") {
      this.handoffKind = "";
      this.mode = "drop";
      return;
    }
    this.handoffKind = "";
    this.mode = "aim";
    this.banner = this.current().name + (this.windShift ? "  WIND SHIFT" : "  READY?");
    this.bannerT = 1.05;
    Sfx.ui();
  };

  /** Fire the current tank. `remote` replays a shot another screen already took. */
  Game.prototype.tryFire = function (remote) {
    const tank = this.current();
    if (!tank || !tank.alive || this.mode !== "aim") return;
    if (!remote && this.isGuest() && !this.isLocal(tank)) return;
    let guide;
    if (remote) {
      tank.angle = remote.a;
      tank.power = remote.p;
      tank.weapon = remote.w;
      guide = remote.g && tank.guidance > 0;
      if (WEAPONS[tank.weapon].ammo !== Infinity) tank.ammo[tank.weapon] = Math.max(0, tank.ammo[tank.weapon] - 1);
    } else {
      guide = this.isLocal(tank) && tank.guidance > 0 && this.previewOn;
      const w = WEAPONS[tank.weapon];
      if (w.ammo !== Infinity) {
        if (tank.ammo[tank.weapon] <= 0) {
          tank.weapon = 0;
        } else {
          tank.ammo[tank.weapon]--;
        }
      }
    }
    if (guide) tank.guidance--;
    const shooter = this.roster && this.roster[tank.id];
    if (shooter) shooter.shots = (shooter.shots || 0) + 1;
    if (this.daily && tank.human) this.dailyFired();
    if (this.net && !remote) {
      this.netSend({ t: "fire", seq: this.turnSeq, id: tank.id, a: tank.angle, p: tank.power, w: tank.weapon, g: guide });
    }
    const m = muzzle(tank);
    tank.lastAngle = Math.round(tank.angle);
    tank.lastPower = Math.round(tank.power);
    this.volleyKills = 0;
    spawnShot(this, tank, WEAPONS[tank.weapon], m.x, m.y, tank.angle, tank.power);
    burst(this, m.x, m.y, 7, {
      colors: [C.yellow, C.white, C.lred],
      spd: 50,
      up: 10,
      g: false,
      life: 0.18,
    });
    addShake(this, 1.6);
    Sfx.fire();
    this.mode = "fire";
    this.ai = null;
  };

  Game.prototype.settleTanks = function (dt) {
    let busy = false;
    for (let i = 0; i < this.tanks.length; i++) {
      const t = this.tanks[i];
      if (t.death > 0) {
        t.death -= dt;
        if (t.bits) {
          for (let b = 0; b < t.bits.length; b++) {
            const bit = t.bits[b];
            bit.vy += GRAVITY * dt;
            bit.x += bit.vx * dt;
            bit.y += bit.vy * dt;
          }
        }
      }
      if (!t.alive && t.death <= 0) continue;
      const ground = surfaceY(this.height, t.x) - 1;
      if (t.y < ground - 0.4) {
        if (!t.falling) {
          t.falling = true;
          t.fallAcc = 0;
          t.vy = 0;
        }
        t.vy += GRAVITY * dt;
        t.y += t.vy * dt;
        t.fallAcc += t.vy * dt;
        busy = true;
        if (t.y >= ground) {
          t.y = ground;
          if (t.alive && t.fallAcc > 22) {
            const killer = t.lastHitter && t.lastHitter !== t && t.lastHitTurn >= this.turnNumber - 1 ? t.lastHitter : null;
            const wasAlive = t.alive;
            hurt(this, t, Math.round((t.fallAcc - 22) * 0.55), killer, false);
            Sfx.fall();
            if (wasAlive && !t.alive && killer) {
              cheer(this, { text: "GRAVITY KILL", tier: 3, bonus: 250 }, t.x, t.y - 6, killer);
            }
          }
          t.vy = 0;
          t.falling = false;
          t.fallAcc = 0;
        }
      } else {
        t.y = ground;
        t.vy = 0;
        t.falling = false;
      }
      if (t.alive && inWater(this.water, t.x, t.y - 2)) {
        const killer = t.lastHitter && t.lastHitter !== t && t.lastHitTurn >= this.turnNumber - 1 ? t.lastHitter : null;
        splash(this, t.x, this.water.y);
        callout(this, t.x, this.water.y - 18, "SUNK", C.lblue);
        kill(this, t, killer);
        if (killer) cheer(this, { text: "SPLASH KILL", tier: 3, bonus: 250 }, t.x, this.water.y - 6, killer);
      }
    }
    return busy;
  };

  Game.prototype.cycleWeapon = function (tank, dir) {
    let w = tank.weapon;
    for (let i = 0; i < WEAPONS.length; i++) {
      w = (w + dir + WEAPONS.length) % WEAPONS.length;
      if (WEAPONS[w].ammo === Infinity || tank.ammo[w] > 0) {
        tank.weapon = w;
        Sfx.ui();
        return;
      }
    }
  };

  Game.prototype.handleAimInput = function (dt) {
    const tank = this.current();
    if (!this.isLocal(tank)) return;

    const prevA = Math.round(tank.angle);
    const prevP = Math.round(tank.power);
    const angSpeed = (held("Shift") ? 40 : 70) * dt;
    const powSpeed = (held("Shift") ? 35 : 55) * dt;

    // A tap always steps, even if keyup lands before the next frame.
    // Left swings the muzzle left (angle rises: 0° flat right, 180° flat left).
    if (consume("ArrowLeft") || consume("a") || consume("A")) tank.angle += 4;
    if (consume("ArrowRight") || consume("d") || consume("D")) tank.angle -= 4;
    if (consume("ArrowUp") || consume("w") || consume("W")) tank.power += 4;
    if (consume("ArrowDown") || consume("s") || consume("S")) tank.power -= 4;

    if (held("ArrowLeft") || held("a") || held("A")) tank.angle += angSpeed;
    if (held("ArrowRight") || held("d") || held("D")) tank.angle -= angSpeed;
    tank.angle = clamp(tank.angle, 0, 180);

    if (held("ArrowUp") || held("w") || held("W")) tank.power += powSpeed;
    if (held("ArrowDown") || held("s") || held("S")) tank.power -= powSpeed;
    tank.power = clamp(tank.power, 10, maxPowerFor(tank));

    if (Math.round(tank.angle) !== prevA || Math.round(tank.power) !== prevP) Sfx.tick();

    if (consume("1")) tank.weapon = 0;
    if (consume("2")) tank.weapon = tank.ammo[1] > 0 ? 1 : tank.weapon;
    if (consume("3")) tank.weapon = tank.ammo[2] > 0 ? 2 : tank.weapon;
    if (consume("4")) tank.weapon = tank.ammo[3] > 0 ? 3 : tank.weapon;
    if (consume("5")) tank.weapon = tank.ammo[4] > 0 ? 4 : tank.weapon;
    if (consume("6")) tank.weapon = tank.ammo[5] > 0 ? 5 : tank.weapon;
    if (consume("[") || consume("{")) this.cycleWeapon(tank, -1);
    if (consume("]") || consume("}")) this.cycleWeapon(tank, 1);
    if (consume("t") || consume("T")) {
      if (tank.guidance <= 0) {
        this.banner = "NO GUIDANCE";
        this.bannerT = 0.9;
        Sfx.deny();
      } else {
        this.previewOn = !this.previewOn;
        this.banner = this.previewOn ? "ARC ON" : "ARC OFF";
        this.bannerT = 0.7;
        Sfx.ui();
      }
    }
    if ((consume(" ") || consume("Spacebar") || consume("Enter")) && this.fireLock <= 0) this.tryFire();
  };

  Game.prototype.nudgeTitle = function (dir) {
    const id = this.titleRowIds()[this.titleRow] || "sound";
    if (id === "mode") {
      const modes = window.TankNet ? ["cpu", "daily", "hotseat", "online"] : ["cpu", "daily", "hotseat"];
      const i = modes.indexOf(this.playMode);
      this.playMode = modes[(i + dir + modes.length) % modes.length];
    } else if (id === "pick" && this.playMode === "daily") {
      return;
    } else if (id === "pick") {
      if (this.playMode === "cpu") {
        this.difficulty = (this.difficulty + dir + 3) % 3;
      } else if (this.playMode === "online") {
        this.onlineRole = this.onlineRole === "host" ? "join" : "host";
      } else {
        this.hotseatPlayers += dir;
        if (this.hotseatPlayers < 2) this.hotseatPlayers = 4;
        if (this.hotseatPlayers > 4) this.hotseatPlayers = 2;
      }
    } else if (id === "cpu") {
      this.cpuCount += dir;
      if (this.cpuCount < 1) this.cpuCount = 3;
      if (this.cpuCount > 3) this.cpuCount = 1;
    } else if (id === "tank") {
      this.openSetup();
      return;
    } else {
      Sfx.muted = !Sfx.muted;
    }
    Sfx.ui();
  };

  Game.prototype.handleTitleInput = function () {
    if (consume("Escape") || consume("Esc")) {
      location.href = "./";
      return;
    }
    if (consume("ArrowLeft") || consume("a") || consume("A")) this.nudgeTitle(-1);
    if (consume("ArrowRight") || consume("d") || consume("D")) this.nudgeTitle(1);
    if (consume("ArrowUp") || consume("w") || consume("W")) {
      this.titleRow = (this.titleRow + this.titleRows() - 1) % this.titleRows();
      Sfx.ui();
    }
    if (consume("ArrowDown") || consume("s") || consume("S")) {
      this.titleRow = (this.titleRow + 1) % this.titleRows();
      Sfx.ui();
    }
    if (consume("Enter") || consume(" ") || consume("Spacebar")) {
      // On the TANK row, Enter opens the name and color screen instead of starting.
      if (this.titleRowIds()[this.titleRow] === "tank") {
        this.openSetup();
        return;
      }
      Sfx.ui();
      this.startFromTitle();
    }
    if (consume("m") || consume("M")) {
      Sfx.muted = !Sfx.muted;
      Sfx.ui();
    }
    if (consume("v") || consume("V")) this.setView(!this.view3d);
  };

  // ---------------------------------------------------------------------------
  // Name and color screen. Opened from the title screen's TANK row, or from an
  // online room. It edits one player (you), or every seat in hotseat. Letters
  // go to the name, so only the arrow keys, Enter and Esc steer it.
  // ---------------------------------------------------------------------------
  /** How many players the screen edits: every seat in hotseat, otherwise just you. */
  Game.prototype.setupRows = function () {
    return this.playMode === "hotseat" && !this.net ? this.hotseatPlayers : 1;
  };

  Game.prototype.openSetup = function () {
    this.setup = { back: this.mode, row: 0, note: "", boxes: [] };
    this.mode = "setup";
    flushTaps();
    Sfx.ui();
    // In a room, say so up front if someone ahead of you already has your color.
    const mine = this.profile.players[0];
    if (this.net && mine.picked && this.setupTaken(0)[mine.hue]) this.setup.note = "SOMEONE HERE HAS THAT COLOR. PICK ANOTHER.";
  };

  /** Colors the other players hold: the other hotseat seats, or the other people in the room. */
  Game.prototype.setupTaken = function (row) {
    const taken = {};
    const net = this.net;
    if (net) {
      const looks = this.lobbyLooks();
      const humans = net.host ? net.seats.length : net.humans;
      for (let i = 0; i < humans && i < looks.length; i++) {
        if (i !== net.seat) taken[looks[i].hue] = true;
      }
      return taken;
    }
    const n = this.setupRows();
    for (let i = 0; i < n; i++) {
      if (i !== row) taken[this.profile.players[i].hue] = true;
    }
    return taken;
  };

  Game.prototype.setupName = function (row, raw) {
    const p = this.profile.players[row];
    const next = typeName(raw);
    if (!p || next === p.name) return;
    p.name = next;
    this.setup.note = "";
    Sfx.tick();
  };

  /** Step to the next color nobody else on the screen holds. */
  Game.prototype.setupStepHue = function (row, dir) {
    const p = this.profile.players[row];
    const taken = this.setupTaken(row);
    const n = TANK_HUES.length;
    let hue = p.hue;
    for (let k = 0; k < n; k++) {
      hue = (hue + dir + n) % n;
      if (!taken[hue]) break;
    }
    if (taken[hue] || hue === p.hue) {
      Sfx.deny();
      return;
    }
    setHue(this.profile.players, row, hue);
    this.setup.note = "";
    Sfx.ui();
  };

  /** Take a color outright (a click). In hotseat, whoever had it gets yours. */
  Game.prototype.setupPickHue = function (row, hue) {
    if (this.net && this.setupTaken(row)[hue]) {
      this.setup.note = "SOMEONE HERE HAS THAT COLOR. PICK ANOTHER.";
      Sfx.deny();
      return;
    }
    setHue(this.profile.players, row, hue);
    this.setup.note = "";
    Sfx.ui();
  };

  /** Tidy the names and keep them. The screen itself stays as it is. */
  Game.prototype.saveSetup = function () {
    const list = this.profile.players;
    for (let i = 0; i < list.length; i++) list[i].name = cleanName(list[i].name);
    Profile.save(this.profile);
    this.setup = null;
  };

  /** Leave the screen. Enter (`check`) first refuses names the game can't use; Esc just leaves. */
  Game.prototype.closeSetup = function (check) {
    const st = this.setup;
    const list = this.profile.players;
    const n = this.setupRows();
    for (let i = 0; i < n && check; i++) {
      const typed = typeName(list[i].name).trim();
      let why = "";
      // A seat's own number is fine to type: it is what an empty box shows anyway.
      const own = "P" + ((n > 1 ? i : this.net && this.net.seat >= 0 ? this.net.seat : 0) + 1);
      if (typed && typed !== own && !cleanName(typed)) why = typed + " IS TAKEN. TRY ANOTHER NAME.";
      for (let j = 0; j < i && !why; j++) {
        if (typed && typed === typeName(list[j].name).trim()) why = "TWO TANKS CAN'T SHARE A NAME.";
      }
      if (why) {
        st.row = i;
        st.note = why;
        Sfx.deny();
        return;
      }
    }
    const back = st.back === "lobby" && this.net ? "lobby" : "title";
    this.saveSetup();
    this.mode = back;
    flushTaps();
    Sfx.ui();
    if (back === "lobby") this.sendLook();
  };

  Game.prototype.handleSetupInput = function () {
    const st = this.setup;
    const n = this.setupRows();
    if (st.row >= n) st.row = n - 1;
    while (taps.length && this.mode === "setup") {
      const k = taps.shift();
      const p = this.profile.players[st.row];
      if (k === "Escape" || k === "Esc") this.closeSetup(false);
      else if (k === "Enter") this.closeSetup(true);
      else if (k === "ArrowUp" || k === "ArrowDown") {
        if (n > 1) {
          st.row = (st.row + (k === "ArrowDown" ? 1 : n - 1)) % n;
          Sfx.ui();
        }
      } else if (k === "ArrowLeft" || k === "ArrowRight") this.setupStepHue(st.row, k === "ArrowRight" ? 1 : -1);
      else if (k === "Backspace" || k === "Delete") this.setupName(st.row, p.name.slice(0, -1));
      else if (k.length === 1) this.setupName(st.row, p.name + k);
    }
  };

  Game.prototype.setupClick = function (p) {
    const st = this.setup;
    for (let i = 0; i < st.boxes.length; i++) {
      const b = st.boxes[i];
      if (p.x < b.x || p.x > b.x + b.w || p.y < b.y || p.y > b.y + b.h) continue;
      if (b.kind === "done") {
        this.closeSetup(true);
        return;
      }
      st.row = b.row;
      if (b.kind === "hue") this.setupPickHue(b.row, b.hue);
      // A phone has no keys to type on the canvas with: borrow a real text box for its keyboard.
      else if (COARSE && this.askName) this.askName(this.profile.players[b.row].name);
      return;
    }
  };

  Game.prototype.startFromTitle = function () {
    if (this.playMode !== "online") {
      this.startSeries();
    } else if (this.onlineRole === "host") {
      this.hostOnline();
    } else {
      this.mode = "join";
      this.joinError = "";
      flushTaps();
    }
  };

  Game.prototype.toTitle = function () {
    if (this.net) this.leaveOnline();
    if (this.daily) {
      const d = this.daily;
      // Walking off after your first shot counts as a loss.
      if (this.dailyShot) d.marks += "m";
      const unfinished = d.practice ? !d.run && d.marks.length > 0 : d.started && !d.result;
      if (unfinished) trackDailyEnd(d.day, "left", d.marks, d.practice, 0);
      if (!d.practice && d.started && !d.result) DailyStore.finish(d.day, false, true, d.marks);
      this.daily = null;
      this.dailyShot = null;
      this.difficulty = this.savedDifficulty;
    }
    this.roster = null;
    this.mode = "title";
    flushTaps();
  };

  Game.prototype.handleShopInput = function () {
    const r = this.roster[this.shopPlayer];
    if (!r || !r.human || this.shopCpu > 0 || (this.net && this.shopReady)) return;
    const rows = SHOP.length + 1;
    if (consume("ArrowUp") || consume("w") || consume("W")) {
      this.shopCursor = (this.shopCursor + rows - 1) % rows;
      Sfx.ui();
    }
    if (consume("ArrowDown") || consume("s") || consume("S")) {
      this.shopCursor = (this.shopCursor + 1) % rows;
      Sfx.ui();
    }
    if (consume("Enter")) this.tryShopBuy();
    if (consume("n") || consume("N") || consume("f") || consume("F")) this.advanceShop();
    if ((consume(" ") || consume("Spacebar")) && this.shopCursor >= SHOP.length) this.advanceShop();
  };

  Game.prototype.tick = function (dt) {
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 10);
      return;
    }
    if (this.cheer) {
      this.cheer.t += dt;
      if (this.cheer.t >= this.cheer.life) this.cheer = null;
    }
    if (this.quip) {
      this.quip.t += dt;
      if (this.quip.t >= this.quip.life) this.quip = null;
    }
    if (this.punch > 0) this.punch = Math.max(0, this.punch - dt * 2.2);
    if (this.browse && this.mode !== "join") {
      this.browse.close();
      this.browse = null;
      this.publicRooms = [];
      this.joinPick = -1;
    }
    if (this.slowmo > 0) {
      this.slowmo -= dt;
      dt *= 0.28;
    }
    this.time += dt;
    if (this.bannerT > 0) this.bannerT -= dt;
    if (this.captureIn > 0) {
      this.captureIn -= dt;
      if (this.captureIn <= 0) this.captureNext = true;
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 22);

    for (let i = 0; i < this.tanks.length; i++) {
      if (this.tanks[i].flash > 0) this.tanks[i].flash -= dt;
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      this.explosions[i].t += dt;
      if (this.explosions[i].t >= this.explosions[i].life) this.explosions.splice(i, 1);
    }
    stepParticles(this, dt);
    stepCallouts(this, dt);

    if (this.net) this.netTick(dt);

    // The host started, or the room closed, while the name screen was open.
    if (this.setup && this.mode !== "setup") this.saveSetup();

    if (this.mode === "title") {
      this.handleTitleInput();
      return;
    }

    if (this.mode === "setup") {
      this.handleSetupInput();
      return;
    }

    if (this.mode === "join") {
      this.handleJoinInput();
      return;
    }

    if (this.mode === "netdown") {
      if (consume("Enter") || consume(" ") || consume("Spacebar") || consume("Escape") || consume("Esc")) {
        this.toTitle();
      }
      return;
    }

    if (consume("m") || consume("M")) {
      Sfx.muted = !Sfx.muted;
      Sfx.ui();
    }
    if (consume("v") || consume("V")) this.setView(!this.view3d);

    if (consume("Escape") || consume("Esc")) {
      this.toTitle();
      return;
    }

    if (this.mode === "lobby") {
      this.handleLobbyInput();
      return;
    }

    if (this.mode === "handoff") {
      if (this.handoffLock > 0) {
        this.handoffLock -= dt;
        flushTaps();
        return;
      }
      if (consume("Enter") || consume(" ") || consume("Spacebar")) this.releaseHandoff();
      return;
    }

    if (this.mode === "shop") {
      if (this.shopCpu > 0) {
        this.shopCpu -= dt;
        if (this.shopCpu <= 0) this.advanceShop();
      } else {
        this.handleShopInput();
      }
      return;
    }

    if (this.mode === "victory") {
      if (this.demo) {
        this.demoT += dt;
        if (this.demoT > 2.6) {
          this.demoT = 0;
          this.leaveVictory();
        }
      } else {
        if (this.shareT > 0) {
          this.shareT -= dt;
          if (this.shareT <= 0) Share.open(this);
        }
        const canShare = this.seriesOver && !(this.daily && this.daily.practice);
        if (canShare && (consume("s") || consume("S"))) Share.open(this);
        else if (consume("Enter") || consume(" ") || consume("Spacebar")) this.leaveVictory();
      }
      return;
    }

    if (this.mode === "drop") {
      if (this.dropIndex < this.tanks.length) {
        this.dropWait -= dt;
        if (this.dropWait <= 0) {
          const t = this.tanks[this.dropIndex];
          if (!t.dropped) {
            t.dropped = true;
            t.falling = true;
            t.vy = 140;
            Sfx.fall();
          }
          const ground = surfaceY(this.height, t.x) - 1;
          t.vy += GRAVITY * dt;
          t.y += t.vy * dt;
          if (t.y >= ground) {
            t.y = ground;
            t.vy = 0;
            t.falling = false;
            burst(this, t.x, t.y, 5, {
              colors: [C.brown, C.yellow],
              spd: 30,
              up: 20,
              life: 0.25,
            });
            this.dropIndex++;
            this.dropWait = 0.05;
          }
        }
      } else if (this.isGuest()) {
        this.mode = "netwait";
        this.waitT = 0;
      } else {
        this.turn = -1;
        this.nextTurn({ skipHandoff: this.humanCount > 1 });
      }
      return;
    }

    stepCrates(this, dt);

    if (this.mode === "netwait") {
      this.waitT += dt;
      this.settleTanks(dt);
      return;
    }

    if (this.mode === "aim") {
      this.settleTanks(dt);
      if (this.fireLock > 0) this.fireLock -= dt;
      if (this.net && this.netClock(dt)) return;
      const guest = this.isGuest();
      if (this.ai) {
        const tank = this.current();
        if (guest) flushTaps();
        else if ((consume(" ") || consume("Spacebar") || consume("Enter")) && this.fireLock <= 0) {
          // The same short lock as your own shot: a second press of a double tap
          // that lands just as the CPU's turn opens must not fire its shell too.
          if (tank) {
            tank.angle = this.ai.angle;
            tank.power = this.ai.power;
            tank.weapon = this.ai.weapon;
            this.tryFire();
          }
          return;
        }
        this.ai.think -= dt;
        if (this.ai.think <= 0 && tank) {
          tank.angle += (this.ai.angle - tank.angle) * Math.min(1, dt * 14);
          tank.power += (this.ai.power - tank.power) * Math.min(1, dt * 14);
          tank.weapon = this.ai.weapon;
          if (Math.abs(tank.angle - this.ai.angle) < 0.8 && Math.abs(tank.power - this.ai.power) < 0.8) {
            tank.angle = this.ai.angle;
            tank.power = this.ai.power;
            // A guest's CPU only mimes; the host's shot arrives over the wire.
            if (!guest) this.tryFire();
          }
        }
      } else if (this.isLocal(this.current())) {
        this.handleAimInput(dt);
        if (this.net && this.mode === "aim") this.netAimOut();
      } else if (this.net) {
        this.followNetAim(dt);
      }
      return;
    }

    if (this.mode === "fire") {
      stepShots(this, dt);
      this.settleTanks(dt);
      if (this.shots.length === 0 && this.explosions.length === 0) {
        this.mode = "settle";
      }
      return;
    }

    if (this.mode === "settle") {
      const busy = this.settleTanks(dt);
      stepShots(this, dt);
      if (!busy && this.shots.length === 0 && this.explosions.length === 0) {
        if (this.dailyShot) this.dailyMark();
        const living = this.living();
        if (this.isGuest()) {
          this.mode = "netwait";
          this.waitT = 0;
        } else if (living.length <= 1) this.enterVictory();
        else this.nextTurn();
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Online play — host-authoritative. The host rolls everything random (maps,
  // wind, crates, CPU aim) and opens each turn with a snapshot. Shots travel as
  // angle/power/weapon; every screen flies them itself on the same fixed step,
  // and the next snapshot wipes out any drift.
  // ---------------------------------------------------------------------------
  const TANK_SYNC = [
    "name",
    "human",
    "x",
    "y",
    "vy",
    "falling",
    "fallAcc",
    "angle",
    "power",
    "hp",
    "alive",
    "weapon",
    "shields",
    "guidance",
    "roundKills",
    "roundDmg",
    "roundBonus",
  ];

  function packAmmo(ammo) {
    return ammo.map(function (n) {
      return n === Infinity ? -1 : n;
    });
  }

  function unpackAmmo(ammo) {
    return ammo.map(function (n) {
      return n < 0 ? Infinity : n;
    });
  }

  /** Terrain travels in 1/16 px steps. The host snaps its own copy too, so every screen holds the same hill. */
  function packHeight(height) {
    const out = new Array(height.length);
    for (let x = 0; x < height.length; x++) {
      out[x] = Math.round(height[x] * 16);
      height[x] = out[x] / 16;
    }
    return out;
  }

  function unpackHeight(height, packed) {
    for (let x = 0; x < height.length; x++) height[x] = packed[x] / 16;
  }

  function packRoster(r) {
    return {
      id: r.id,
      name: r.name,
      hue: r.hue,
      human: r.human,
      cash: r.cash,
      wins: r.wins,
      ammo: packAmmo(r.ammo),
      shields: r.shields,
      guidance: r.guidance,
      shots: r.shots || 0,
      kills: r.kills || 0,
      dmg: r.dmg || 0,
    };
  }

  function unpackRoster(s) {
    // A host that sends no color number gets the seat's own.
    const hue = cleanHue(s.hue) < 0 ? s.id : s.hue;
    return {
      id: s.id,
      name: safeName(s.name, s.id),
      hue: hue,
      color: hueColor(hue),
      dim: hueDim(hue),
      human: s.human,
      cash: s.cash,
      wins: s.wins,
      ammo: unpackAmmo(s.ammo),
      shields: s.shields,
      guidance: s.guidance,
      shots: s.shots || 0,
      kills: s.kills || 0,
      dmg: s.dmg || 0,
    };
  }

  function packTank(t) {
    const s = { id: t.id, ammo: packAmmo(t.ammo) };
    for (let i = 0; i < TANK_SYNC.length; i++) s[TANK_SYNC[i]] = t[TANK_SYNC[i]];
    return s;
  }

  // Names and colors are extras on top of the protocol: a hello, lobby or
  // roster without them still works, and the seats fall back to P-numbers and
  // their own colors.

  /** Host: names and colors for every filled seat, as the room would start now. */
  Game.prototype.roomLooks = function () {
    const net = this.net;
    const wants = [];
    for (let i = 0; i < net.seats.length; i++) {
      if (!net.seats[i].gone) wants.push({ name: net.seats[i].name, hue: net.seats[i].hue });
    }
    return seatLooks(wants, Math.min(MAX_TANKS, wants.length + this.netCpu), this.difficulty);
  };

  /** Names and colors of the seats in the room, before the series starts. */
  Game.prototype.lobbyLooks = function () {
    const net = this.net;
    if (net.host) return this.roomLooks();
    const total = Math.min(MAX_TANKS, net.humans + net.cpu);
    if (net.looks && net.looks.length === total) return net.looks;
    const wants = [];
    for (let i = 0; i < net.humans; i++) wants.push(null);
    return seatLooks(wants, total, this.difficulty);
  };

  /** What a seat is called right now and its color number: from the series if one is on, else from the room. */
  Game.prototype.seatLook = function (seat) {
    const r = this.roster && this.roster[seat];
    if (r) return { name: r.name, hue: r.hue };
    const look = this.net ? this.lobbyLooks()[seat] : null;
    return look || { name: "P" + (seat + 1), hue: clamp(seat, 0, MAX_TANKS - 1) };
  };

  /** Tell the room what this screen's player is called and which color they want. */
  Game.prototype.sendLook = function () {
    const net = this.net;
    if (!net || net.playing) return;
    const want = this.myWant();
    if (net.host) {
      net.seats[0].name = want.name;
      net.seats[0].hue = want.hue;
      this.sendLobby();
    } else if (net.link) {
      net.link.send({ t: "look", name: want.name, hue: want.hue });
    }
  };

  Game.prototype.hostOnline = function () {
    const self = this;
    const net = {
      host: true,
      seat: 0,
      code: "",
      room: null,
      seats: [{ link: null, gone: false, name: this.myWant().name, hue: this.myWant().hue }],
      inbox: [],
      error: "",
      note: "",
      noteT: 0,
      shopDone: {},
      waiting: [],
      aimKey: "",
      aimAt: 0,
      playing: false,
      lobby: null,
      listState: "",
    };
    this.net = net;
    this.chat = [];
    this.mode = "lobby";
    this.lobbyRow = 0;
    this.netCpu = Math.min(this.netCpu, MAX_TANKS - 1);
    TankNet.host({
      join: function () {},
      message: function (link, m) {
        self.netPost(net, link, m);
      },
      leave: function (link) {
        self.netPost(net, link, { t: "_leave" });
      },
    }).then(
      function (room) {
        if (self.net !== net) {
          room.close();
          return;
        }
        net.room = room;
        net.code = room.code;
        Sfx.pickup();
        self.syncListing();
      },
      function (err) {
        if (self.net === net) net.error = err.message;
      }
    );
  };

  Game.prototype.joinOnline = function (code) {
    const self = this;
    const net = {
      host: false,
      seat: -1,
      code: code,
      link: null,
      humans: 0,
      cpu: 0,
      looks: null,
      inbox: [],
      note: "",
      noteT: 0,
      waiting: [],
      aimKey: "",
      aimAt: 0,
      playing: false,
    };
    this.net = net;
    this.chat = [];
    this.joinError = "";
    this.mode = "join";
    TankNet.join(code, {
      message: function (link, m) {
        self.netPost(net, link, m);
      },
      leave: function (link) {
        self.netPost(net, link, { t: "_leave" });
      },
    }).then(
      function (link) {
        if (self.net !== net) {
          link.close();
          return;
        }
        net.link = link;
        const want = self.myWant();
        link.send({ t: "hello", v: NET_VERSION, name: want.name, hue: want.hue });
      },
      function (err) {
        if (self.net !== net) return;
        self.net = null;
        self.joinError = err.message;
        Sfx.deny();
      }
    );
  };

  Game.prototype.leaveOnline = function () {
    const net = this.net;
    this.net = null;
    if (/[?&]room=/.test(location.search)) {
      const q = new URLSearchParams(location.search);
      q.delete("room");
      const rest = q.toString();
      history.replaceState(null, "", location.pathname + (rest ? "?" + rest : ""));
    }
    this.chat = [];
    if (!net) return;
    if (net.lobby) net.lobby.close();
    if (net.room) net.room.close();
    if (net.link) net.link.close();
  };

  /**
   * Host: keep the public room list in step with this room. It is listed only
   * while the host has it set to PUBLIC, the game has not started, and a human
   * seat is still free. Once the host has gone to the list it stays connected
   * until the room closes: this browser may be the one holding the list for
   * everybody, and dropping off just to unlist would blank it for them.
   */
  Game.prototype.syncListing = function () {
    const net = this.net;
    if (!net || !net.host || !net.room) return;
    const listed = this.netPublic && !net.playing && net.seats.length < MAX_TANKS;
    if (!net.lobby) {
      if (!listed) return;
      net.lobby = TankNet.lobby({
        state: function (s) {
          net.listState = s;
        },
      });
    }
    net.lobby.publish(
      listed ? { code: net.code, humans: net.seats.length, cpu: this.netCpu, diff: this.difficulty, name: net.seats[0].name || "" } : null
    );
  };

  Game.prototype.netDown = function (why) {
    this.leaveOnline();
    this.roster = null;
    this.netDownWhy = why;
    this.mode = "netdown";
    Sfx.lose();
  };

  Game.prototype.lobbyNote = function (text) {
    this.net.note = text;
    this.net.noteT = 2.6;
  };

  /** Queue a message; the game loop applies it in order. */
  Game.prototype.netPost = function (net, link, m) {
    if (this.net !== net || !m || typeof m.t !== "string") return;
    // Chat is not part of the game's ordered message stream: show it at once.
    if (m.t === "chat") {
      this.chatIn(link, m);
      return;
    }
    net.inbox.push({ link: link, m: m, wait: 0 });
    if (this.onNetActivity) this.onNetActivity();
  };

  // ---------------------------------------------------------------------------
  // Room chat. Guests send lines to the host; the host stamps each with the
  // sender's seat and sends it to everyone, so nobody can speak as someone
  // else. Lines are plain text, cut to CHAT_MAX, and never touch the game state.
  // ---------------------------------------------------------------------------
  const CHAT_MAX = 80;
  const CHAT_KEEP = 30;
  const CHAT_GAP = 500; // ms a seat must leave between lines
  const CHAT_SHOW = 10; // seconds a line stays up

  function cleanChat(raw) {
    return String(raw === undefined || raw === null ? "" : raw)
      .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, CHAT_MAX);
  }

  Game.prototype.chatAdd = function (seat, text) {
    const look = this.seatLook(seat);
    this.chat.push({ seat: seat, name: look.name, hue: look.hue, text: text, at: performance.now() });
    if (this.chat.length > CHAT_KEEP) this.chat.shift();
    Sfx.tick();
  };

  /** Say something to the room. */
  Game.prototype.chatSay = function (raw) {
    const net = this.net;
    const text = cleanChat(raw);
    if (!net || !text) return;
    if (net.host) {
      if (!net.room) return;
      this.chatAdd(0, text);
      net.room.broadcast({ t: "chat", seat: 0, text: text });
    } else if (net.link) {
      net.link.send({ t: "chat", text: text });
    }
  };

  Game.prototype.chatIn = function (link, m) {
    const net = this.net;
    const text = cleanChat(m.text);
    if (!text) return;
    if (!net.host) {
      this.chatAdd(clamp(m.seat | 0, 0, MAX_TANKS - 1), text);
      return;
    }
    for (let i = 1; i < net.seats.length; i++) {
      const s = net.seats[i];
      if (s.link !== link || s.gone) continue;
      const now = performance.now();
      if (now - (s.chatAt || 0) < CHAT_GAP) return;
      s.chatAt = now;
      this.chatAdd(i, text);
      net.room.broadcast({ t: "chat", seat: i, text: text });
      return;
    }
  };

  /** Recent chat, bottom-left of the screen. Everything kept shows while the chat box is in use. */
  Game.prototype.drawChat = function (ctx, bottom, rows) {
    if (!this.net || !this.chat.length) return;
    const now = performance.now();
    const lines = [];
    for (let i = this.chat.length - 1; i >= 0 && lines.length < rows; i--) {
      const c = this.chat[i];
      const age = (now - c.at) / 1000;
      if (!this.chatOpen && age > CHAT_SHOW) break;
      lines.push({ c: c, fade: this.chatOpen ? 1 : Math.min(1, (CHAT_SHOW - age) / 1.5) });
    }
    ctx.save();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (let i = 0; i < lines.length; i++) {
      const c = lines[i].c;
      const y = bottom - 7 - i * 14;
      const name = c.name + " ";
      ctx.font = font(11, true);
      const nameW = ctx.measureText(name).width;
      ctx.font = font(11);
      let text = c.text;
      const room = W - 24 - nameW;
      while (text.length > 1 && ctx.measureText(text).width > room) text = text.slice(0, -2) + "…";
      const w = nameW + ctx.measureText(text).width + 10;
      ctx.globalAlpha = lines[i].fade * 0.78;
      ctx.fillStyle = MODERN ? PAPER : C.black;
      ctx.fillRect(6, y - 7, w, 14);
      ctx.globalAlpha = lines[i].fade;
      ctx.font = font(11, true);
      ctx.fillStyle = hueColor(c.hue);
      ctx.fillText(name, 11, y + 1);
      ctx.font = font(11);
      ctx.fillStyle = C.white;
      ctx.fillText(text, 11 + nameW, y + 1);
    }
    ctx.restore();
  };

  /** Host: tell every guest (but `except`). Guest: tell the host. */
  Game.prototype.netSend = function (m, except) {
    const net = this.net;
    if (!net) return;
    if (net.host) {
      if (net.room) net.room.broadcast(m, except);
    } else if (net.link) net.link.send(m);
  };

  Game.prototype.netTick = function (dt) {
    const net = this.net;
    if (net.noteT > 0) net.noteT -= dt;
    while (this.net === net && net.inbox.length) {
      const item = net.inbox[0];
      const done = net.host ? this.hostHandle(item.link, item.m) : this.guestHandle(item.m, item.wait);
      if (!done) {
        // Head-of-line: later messages belong to the turn this one opens.
        item.wait += dt;
        break;
      }
      net.inbox.shift();
    }
  };

  Game.prototype.hostHandle = function (link, m) {
    const net = this.net;
    let seat = -1;
    for (let i = 1; i < net.seats.length; i++) {
      if (net.seats[i].link === link && !net.seats[i].gone) seat = i;
    }
    if (m.t === "hello") {
      if (seat < 0) this.hostAdmit(link, m);
      return true;
    }
    if (seat < 0) return true;
    if (m.t === "_leave") this.hostLost(seat);
    else if (m.t === "aim") this.netAimIn(m, seat, link);
    else if (m.t === "fire") this.hostFireIn(m, seat, link);
    else if (m.t === "buy") {
      const item = SHOP.filter(function (s) {
        return s.id === m.id;
      })[0];
      const r = this.roster && this.roster[seat];
      if (item && r && r.human && (this.mode === "victory" || this.mode === "shop")) applyBuy(r, item);
    } else if (m.t === "shopdone") {
      net.shopDone[seat] = true;
      this.hostShopCheck();
    } else if (m.t === "look" && !net.playing) {
      // A guest renamed or recolored their tank while the room waits.
      net.seats[seat].name = cleanName(m.name);
      net.seats[seat].hue = cleanHue(m.hue);
      this.sendLobby();
    }
    return true;
  };

  Game.prototype.hostAdmit = function (link, m) {
    const net = this.net;
    let why = "";
    if (m.v !== NET_VERSION) why = "DIFFERENT GAME VERSION · RELOAD";
    else if (net.playing) why = "THAT GAME ALREADY STARTED";
    else if (net.seats.length >= MAX_TANKS) why = "THAT ROOM IS FULL";
    if (why) {
      link.send({ t: "reject", why: why });
      setTimeout(link.close, 400);
      return;
    }
    net.seats.push({ link: link, gone: false, name: cleanName(m.name), hue: cleanHue(m.hue) });
    this.netCpu = Math.min(this.netCpu, MAX_TANKS - net.seats.length);
    this.lobbyNote(this.roomLooks()[net.seats.length - 1].name + " JOINED");
    Sfx.pickup();
    this.sendLobby();
  };

  Game.prototype.sendLobby = function () {
    const net = this.net;
    const looks = this.roomLooks();
    for (let i = 1; i < net.seats.length; i++) {
      const s = net.seats[i];
      if (s.gone) continue;
      s.link.send({
        t: "lobby",
        you: i,
        humans: net.seats.length,
        cpu: this.netCpu,
        diff: this.difficulty,
        code: net.code,
        looks: looks,
      });
    }
    this.syncListing();
  };

  /** Seat whoever is still here; seat index doubles as roster id. */
  Game.prototype.hostSeatSeries = function () {
    const net = this.net;
    net.seats = net.seats.filter(function (s) {
      return !s.gone;
    });
    if (net.seats.length + this.netCpu < 2) this.netCpu = 1;
    this.netCpu = Math.min(this.netCpu, MAX_TANKS - net.seats.length);
    net.playing = true;
    net.shopDone = {};
    net.waiting = [];
    this.sendLobby();
  };

  Game.prototype.hostLost = function (seat) {
    const net = this.net;
    const label = this.seatLook(seat).name;
    Sfx.deny();
    if (!net.playing) {
      net.seats.splice(seat, 1);
      this.lobbyNote(label + " LEFT");
      this.sendLobby();
      return;
    }
    net.seats[seat].gone = true;
    const r = this.roster && this.roster[seat];
    if (!r || !r.human) return;
    r.human = false;
    r.name = botName(label);
    const t = this.tanks.filter(function (tk) {
      return tk.id === seat;
    })[0];
    if (t) {
      t.human = false;
      t.name = r.name;
      t.netAim = null;
    }
    this.banner = label + " LEFT · BOT DRIVES";
    this.bannerT = 1.6;
    this.netSend({ t: "left", id: seat, name: r.name });
    if (t && t.alive && this.mode === "aim" && this.current() === t && !this.ai) {
      const plan = aiChoose(this, t);
      this.ai = { angle: plan.angle, power: plan.power, weapon: plan.weapon, think: 0.4 };
      t.weapon = plan.weapon;
    }
    if (this.mode === "victory" || this.mode === "shop") {
      cpuPurchase(r, this.difficulty);
      net.shopDone[seat] = true;
      this.hostShopCheck();
    }
  };

  /** Next hill starts once every player still here has pressed DONE. */
  Game.prototype.hostShopCheck = function () {
    const net = this.net;
    const waiting = [];
    for (let i = 0; i < net.seats.length; i++) {
      const done = i === 0 ? this.mode === "shop" && this.shopReady : net.seats[i].gone || net.shopDone[i];
      if (!done) waiting.push(this.roster[i] ? this.roster[i].name : "P" + (i + 1));
    }
    net.waiting = waiting;
    if (waiting.length) {
      this.netSend({ t: "wait", names: waiting });
      return;
    }
    this.round++;
    this.newBattle();
  };

  Game.prototype.hostVictory = function () {
    this.net.shopDone = {};
    this.shopReady = false;
    for (let i = 0; i < this.roster.length; i++) {
      if (!this.roster[i].human) cpuPurchase(this.roster[i], this.difficulty);
    }
    const s = this.fieldSnapshot();
    s.roster = this.roster.map(packRoster);
    s.winner = this.winner ? this.winner.id : -1;
    s.lines = this.roundLines;
    s.seriesOver = this.seriesOver;
    s.round = this.round;
    this.netSend({ t: "victory", s: s });
  };

  Game.prototype.hostTurn = function () {
    this.clock = SHOT_CLOCK;
    for (let i = 0; i < this.tanks.length; i++) this.tanks[i].netAim = null;
    flushTaps();
    const ai = this.ai ? { angle: this.ai.angle, power: this.ai.power, weapon: this.ai.weapon } : null;
    this.netSend({ t: "turn", seq: this.turnSeq, s: this.fieldSnapshot(), ai: ai });
  };

  Game.prototype.hostFireIn = function (m, seat, link) {
    const t = this.current();
    if (this.mode !== "aim" || m.seq !== this.turnSeq || !t || t.id !== seat || !t.human) return;
    const shot = {
      t: "fire",
      seq: m.seq,
      id: seat,
      a: clamp(+m.a || 0, 0, 180),
      p: clamp(+m.p || 0, 10, maxPowerFor(t)),
      w: clamp(m.w | 0, 0, WEAPONS.length - 1),
      g: !!m.g,
    };
    this.tryFire(shot);
    this.netSend(shot, link);
  };

  Game.prototype.battleSnapshot = function () {
    return {
      roster: this.roster.map(packRoster),
      round: this.round,
      mapIndex: this.mapIndex,
      mapKind: this.mapKind,
      difficulty: this.difficulty,
      height: packHeight(this.height),
      water: this.water,
      wind: this.wind,
      xs: this.tanks.map(function (t) {
        return t.x;
      }),
    };
  };

  Game.prototype.fieldSnapshot = function () {
    return {
      height: packHeight(this.height),
      tanks: this.tanks.map(packTank),
      crates: this.crates.map(function (c) {
        return { x: c.x, y: c.y, vy: c.vy, kind: c.kind, grounded: c.grounded };
      }),
      wind: this.wind,
      windShift: !!this.windShift,
      turn: this.turn,
    };
  };

  Game.prototype.guestHandle = function (m, wait) {
    const net = this.net;
    if (m.t === "_leave") {
      if (this.mode === "join") {
        this.leaveOnline();
        this.joinError = "COULD NOT JOIN";
      } else this.netDown(net.playing ? "HOST LEFT THE GAME" : "HOST CLOSED THE ROOM");
    } else if (m.t === "reject") {
      this.leaveOnline();
      this.mode = "join";
      this.joinError = String(m.why || "COULD NOT JOIN");
      Sfx.deny();
    } else if (m.t === "lobby") {
      net.seat = m.you;
      net.humans = m.humans;
      net.cpu = m.cpu;
      net.code = m.code;
      net.looks = cleanLooks(m.looks);
      this.difficulty = m.diff;
      if (this.mode === "join") {
        this.mode = "lobby";
        Sfx.pickup();
      }
    } else if (m.t === "battle") {
      this.applyBattle(m.s);
    } else if (m.t === "turn" || m.t === "victory") {
      // Let this screen finish flying the last shot before jumping ahead.
      if (this.mode !== "netwait" && wait < SYNC_PATIENCE) return false;
      if (m.t === "turn") this.applyTurn(m);
      else this.applyVictory(m.s);
    } else if (m.t === "fire") {
      const t = this.current();
      if (this.mode === "aim" && m.seq === this.turnSeq && t && t.id === m.id) this.tryFire(m);
    } else if (m.t === "aim") {
      this.netAimIn(m, -1, null);
    } else if (m.t === "left") {
      this.guestLost(m);
    } else if (m.t === "wait") {
      net.waiting = (Array.isArray(m.names) ? m.names : []).slice(0, MAX_TANKS).map(function (n) {
        return safeName(n, 0);
      });
    }
    return true;
  };

  Game.prototype.guestLost = function (m) {
    const r = this.roster && this.roster[m.id];
    const was = r ? r.name : "P" + ((m.id | 0) + 1);
    const name = safeName(m.name, m.id);
    if (r) {
      r.human = false;
      r.name = name;
    }
    const t = this.tanks.filter(function (tk) {
      return tk.id === m.id;
    })[0];
    if (t) {
      t.human = false;
      t.name = name;
      t.netAim = null;
    }
    this.banner = was + " LEFT · BOT DRIVES";
    this.bannerT = 1.6;
    Sfx.deny();
  };

  Game.prototype.applyBattle = function (s) {
    this.roster = s.roster.map(unpackRoster);
    this.round = s.round;
    this.mapIndex = s.mapIndex;
    this.difficulty = s.difficulty;
    this.seriesOver = false;
    this.tankCount = this.roster.length;
    this.humanCount = this.roster.filter(function (r) {
      return r.human;
    }).length;
    this.net.playing = true;
    this.net.waiting = [];
    this.shopReady = false;
    const height = new Float32Array(W);
    unpackHeight(height, s.height);
    this.layBattle(s.mapKind, { height: height, water: s.water }, s.wind, s.xs);
  };

  Game.prototype.syncField = function (s) {
    this.shots = [];
    unpackHeight(this.height, s.height);
    this.terrainDirty = true;
    for (let i = 0; i < s.tanks.length; i++) {
      const src = s.tanks[i];
      const t = this.tanks[i];
      if (!t || t.id !== src.id) continue;
      if (t.alive && !src.alive) t.death = 0;
      for (let k = 0; k < TANK_SYNC.length; k++) t[TANK_SYNC[k]] = src[TANK_SYNC[k]];
      t.name = safeName(t.name, t.id);
      t.ammo = unpackAmmo(src.ammo);
      t.dropped = true;
      t.netAim = null;
    }
    this.crates = s.crates.map(function (c) {
      return { x: c.x, y: c.y, vy: c.vy, kind: c.kind, grounded: c.grounded, blink: 0 };
    });
    this.wind = s.wind;
    this.windShift = s.windShift;
    this.turn = s.turn;
  };

  Game.prototype.applyTurn = function (m) {
    this.syncField(m.s);
    this.turnSeq = m.seq;
    this.clock = SHOT_CLOCK;
    const cur = this.current();
    this.ai = m.ai ? { angle: m.ai.angle, power: m.ai.power, weapon: m.ai.weapon, think: 0.05 } : null;
    if (this.ai) cur.weapon = this.ai.weapon;
    if (Math.abs(this.wind) >= 4) Sfx.whoosh(this.wind);
    this.announceTurn();
    this.mode = "aim";
    if (cur.human) Sfx.ui();
    flushTaps();
    this.fireLock = FIRE_LOCK;
  };

  Game.prototype.applyVictory = function (s) {
    this.syncField(s);
    this.roster = s.roster.map(unpackRoster);
    this.winner = null;
    for (let i = 0; i < this.tanks.length; i++) {
      if (this.tanks[i].id === s.winner) this.winner = this.tanks[i];
    }
    // The host may be in the other era: color each line by its tank, not the host's palette.
    const roster = this.roster;
    this.roundLines = (s.lines || []).map(function (l) {
      const r = roster.find(function (x) {
        return x.id === l.id;
      });
      return { id: l.id, name: r ? r.name : safeName(l.name, 0), text: String(l.text), color: r ? r.color : tint(l.color) };
    });
    this.seriesOver = s.seriesOver;
    this.round = s.round;
    this.roundScored = true;
    this.shopReady = false;
    this.net.waiting = [];
    this.mode = "victory";
    this.playVictoryJingle();
    if (this.seriesOver) this.queueShare();
  };

  /** Mirror the shooter's barrel while they aim on their own screen. */
  Game.prototype.netAimIn = function (m, seat, link) {
    const t = this.current();
    if (this.mode !== "aim" || m.seq !== this.turnSeq || !t || !t.human || t.id !== m.id || this.isLocal(t)) return;
    if (this.net.host && t.id !== seat) return;
    t.netAim = { a: +m.a, p: +m.p };
    if (WEAPONS[m.w | 0]) t.weapon = m.w | 0;
    if (this.net.host) this.netSend(m, link);
  };

  Game.prototype.netAimOut = function () {
    const net = this.net;
    const t = this.current();
    const key = Math.round(t.angle * 2) + ":" + Math.round(t.power * 2) + ":" + t.weapon;
    if (key === net.aimKey || this.time - net.aimAt < 0.07) return;
    net.aimKey = key;
    net.aimAt = this.time;
    this.netSend({ t: "aim", seq: this.turnSeq, id: t.id, a: t.angle, p: t.power, w: t.weapon });
  };

  Game.prototype.followNetAim = function (dt) {
    flushTaps();
    const t = this.current();
    if (!t || !t.netAim) return;
    const k = Math.min(1, dt * 12);
    t.angle += (t.netAim.a - t.angle) * k;
    t.power += (t.netAim.p - t.power) * k;
  };

  /** Online turns run on a shot clock so nobody can stall the hill. */
  Game.prototype.netClock = function (dt) {
    const t = this.current();
    if (!t || !t.human || this.ai) return false;
    const before = this.clock;
    this.clock -= dt;
    if (this.isLocal(t)) {
      if (this.clock < 10 && Math.ceil(this.clock) !== Math.ceil(before)) Sfx.beep(520, 0.05, "square", 0.03);
      if (this.clock > 0) return false;
      this.banner = "TIME!";
      this.bannerT = 0.8;
      this.tryFire();
      return true;
    }
    // Host backstop for a player who went quiet: fire their last aim.
    if (this.net.host && this.clock <= -CLOCK_GRACE) {
      if (t.netAim) {
        t.angle = t.netAim.a;
        t.power = t.netAim.p;
      }
      this.banner = t.name + " TIMED OUT";
      this.bannerT = 0.9;
      this.tryFire();
      return true;
    }
    return false;
  };

  Game.prototype.handleLobbyInput = function () {
    if (this.net.code && (consume("n") || consume("N"))) {
      this.openSetup();
      return;
    }
    if (!this.net.host) {
      flushTaps();
      return;
    }
    if (consume("c") || consume("C")) this.shareInvite();
    if (consume("ArrowUp") || consume("w") || consume("W")) {
      this.lobbyRow = (this.lobbyRow + 2) % 3;
      Sfx.ui();
    }
    if (consume("ArrowDown") || consume("s") || consume("S")) {
      this.lobbyRow = (this.lobbyRow + 1) % 3;
      Sfx.ui();
    }
    if (consume("ArrowLeft") || consume("a") || consume("A")) this.nudgeLobby(-1);
    if (consume("ArrowRight") || consume("d") || consume("D")) this.nudgeLobby(1);
    if (consume("Enter") || consume(" ") || consume("Spacebar")) this.hostStart();
  };

  Game.prototype.nudgeLobby = function (dir) {
    if (this.lobbyRow === 0) {
      const open = MAX_TANKS - this.net.seats.length;
      this.netCpu = (this.netCpu + dir + open + 1) % (open + 1);
    } else if (this.lobbyRow === 1) {
      this.difficulty = (this.difficulty + dir + 3) % 3;
    } else {
      this.netPublic = !this.netPublic;
      this.lobbyNote(this.netPublic ? "LISTED: ANYONE CAN JOIN" : "UNLISTED: INVITE ONLY");
    }
    Sfx.ui();
    this.sendLobby();
  };

  Game.prototype.hostStart = function () {
    const net = this.net;
    if (!net.room) return;
    if (net.seats.length + this.netCpu < 2) {
      this.lobbyNote("INVITE A FRIEND OR ADD A CPU");
      Sfx.deny();
      return;
    }
    Sfx.ui();
    this.startSeries();
  };

  /** Phones get the share sheet; everyone else gets the link on the clipboard. */
  Game.prototype.shareInvite = function () {
    const net = this.net;
    if (!net || !net.code) return;
    const self = this;
    const url = TankNet.inviteLink(net.code);
    function note(text) {
      if (self.net === net) self.lobbyNote(text);
    }
    Sfx.ui();
    if (url && navigator.share && window.matchMedia && window.matchMedia("(pointer: coarse)").matches) {
      navigator.share({ title: "One Hill", text: "Join my One Hill game: " + net.code, url: url }).catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url || net.code).then(
        function () {
          note(url ? "INVITE LINK COPIED" : "CODE COPIED");
        },
        function () {
          note("COPY BLOCKED · READ OUT THE CODE");
        }
      );
    } else {
      note("COPY BLOCKED · READ OUT THE CODE");
    }
  };

  Game.prototype.lobbyClick = function (p) {
    for (let i = 0; i < this.lobbyBoxes.length; i++) {
      const b = this.lobbyBoxes[i];
      if (p.x < b.x || p.x > b.x + b.w || p.y < b.y || p.y > b.y + b.h) continue;
      if (b.id === "share") this.shareInvite();
      else if (b.id === "start") this.hostStart();
      else if (b.id === "leave") this.toTitle();
      else if (b.id === "tank") this.openSetup();
      else {
        this.lobbyRow = b.id === "cpu" ? 0 : b.id === "diff" ? 1 : 2;
        this.nudgeLobby(1);
      }
      return;
    }
  };

  Game.prototype.handleJoinInput = function () {
    if (consume("Escape") || consume("Esc")) {
      this.toTitle();
      return;
    }
    this.browseRooms();
    if (this.net) {
      flushTaps();
      return;
    }
    const shown = Math.min(this.publicRooms.length, JOIN_ROWS);
    while (taps.length) {
      const k = taps.shift();
      if (k === "Backspace" || k === "Delete") {
        this.joinCode = this.joinCode.slice(0, -1);
        this.joinPick = -1;
      } else if (k === "ArrowDown" || k === "ArrowUp") {
        // -1 is the code boxes; 0 and up are rows of the public list.
        const n = shown + 1;
        this.joinPick = ((this.joinPick + 1 + (k === "ArrowDown" ? 1 : n - 1)) % n) - 1;
        if (shown) Sfx.ui();
      } else if (k === "Enter") {
        if (this.joinPick >= 0 && this.joinPick < shown) this.joinPublic(this.publicRooms[this.joinPick]);
        else this.tryJoin();
        break;
      } else if (k.length === 1) {
        const c = TankNet.cleanCode(k);
        if (c && this.joinCode.length < TankNet.CODE_LEN) {
          this.joinCode += c;
          this.joinError = "";
          this.joinPick = -1;
          Sfx.tick();
        }
      }
    }
  };

  /** Watch the public room list while the join screen is up (the game loop stops it afterwards). */
  Game.prototype.browseRooms = function () {
    if (this.browse || !window.TankNet) return;
    const self = this;
    this.browseState = "connecting";
    this.publicRooms = BOT_ROOMS.slice();
    this.realRooms = 0;
    this.browse = TankNet.lobby({
      rooms: function (list) {
        const real = list.filter(function (r) {
          return r.humans < MAX_TANKS;
        });
        // People first; bot rooms fill whatever rows are left, and one always shows.
        self.publicRooms = real.slice(0, JOIN_ROWS - 1).concat(BOT_ROOMS).slice(0, JOIN_ROWS);
        self.realRooms = real.length;
      },
      state: function (s) {
        self.browseState = s;
      },
    });
  };

  Game.prototype.joinPublic = function (room) {
    if (!room || this.net) return;
    Sfx.ui();
    if (room.bot) {
      this.hostBotRoom(room.cpu, room.diff);
      return;
    }
    this.joinCode = room.code;
    this.joinOnline(room.code);
  };

  /** Open a public room with CPU tanks already seated. */
  Game.prototype.hostBotRoom = function (cpu, diff) {
    this.playMode = "online";
    this.onlineRole = "host";
    this.netPublic = true;
    this.netCpu = clamp(cpu | 0, 1, MAX_TANKS - 1);
    this.difficulty = clamp(diff | 0, 0, 2);
    this.joinCode = "";
    this.hostOnline();
    this.net.note = "BOTS ARE IN. START NOW, OR WAIT FOR A HUMAN";
    this.net.noteT = 6;
  };

  Game.prototype.joinClick = function (p) {
    if (this.net) return;
    for (let i = 0; i < this.joinBoxes.length; i++) {
      const b = this.joinBoxes[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        this.joinPublic(this.publicRooms[b.i]);
        return;
      }
    }
  };

  Game.prototype.tryJoin = function () {
    if (this.joinCode.length === TankNet.CODE_LEN) {
      Sfx.ui();
      this.joinOnline(this.joinCode);
    } else {
      this.joinError = "THE CODE IS " + TankNet.CODE_LEN + " CHARACTERS";
      Sfx.deny();
    }
  };

  // ---------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // 2026 rendering: the same field and rules drawn as a piece of hardware.
  // Dot-grid paper, charcoal hills, flat tanks with black outlines, rings for
  // blasts, keys that press down. Each draw* method below hands over to its
  // *Modern twin when MODERN is on.
  // ---------------------------------------------------------------------------
  function roundPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
  }

  /** Flat paper panel with a black edge and a ledge under it: 2026's text-mode box. */
  function panel(ctx, x, y, w, h, r) {
    roundPath(ctx, x, y + 3, w, h, r);
    ctx.fillStyle = C.black;
    ctx.fill();
    roundPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.strokeStyle = C.black;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  /** A key. Up keys sit on a 2px ledge; pressed keys drop onto it. Returns the drop. */
  function key(ctx, x, y, w, h, fill, pressed) {
    if (!pressed) {
      roundPath(ctx, x, y + 2, w, h, 4);
      ctx.fillStyle = C.black;
      ctx.fill();
    }
    const dy = pressed ? 2 : 0;
    roundPath(ctx, x + 0.5, y + 0.5 + dy, w - 1, h - 1, 4);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = C.black;
    ctx.lineWidth = 1;
    ctx.stroke();
    return dy;
  }

  /** Expanding ink rings with an orange flash at the start: a 2026 blast. */
  function rings(ctx, x, y, r, k, heavy) {
    const rr = r * (0.5 + 0.8 * k);
    if (k < 0.45) {
      ctx.globalAlpha = 1 - k / 0.45;
      ctx.fillStyle = C.yellow;
      ctx.beginPath();
      ctx.arc(x, y, rr * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = Math.max(0, 1 - k);
    ctx.strokeStyle = C.black;
    ctx.lineWidth = heavy ? 1.3 : 0.9;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(x, y, rr * (1 - i * 0.28), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /** Paper with a dot grid for the sky, and the fine grain printed inside the hills. */
  Game.prototype.paperBackdrop = function () {
    const s = this.scale;
    if (this.paperSky && this.paperSky.s === s) return this.paperSky;
    function sheet(bg) {
      const c = document.createElement("canvas");
      c.width = W * s;
      c.height = H * s;
      const ctx = c.getContext("2d");
      ctx.scale(s, s);
      if (bg) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
      }
      return { c: c, ctx: ctx };
    }
    const sky = sheet(PAPER);
    sky.ctx.fillStyle = "#dcd9d2";
    for (let y = 4; y < H; y += 8) {
      for (let x = 4; x < W; x += 8) {
        sky.ctx.beginPath();
        sky.ctx.arc(x, y, 0.55, 0, Math.PI * 2);
        sky.ctx.fill();
      }
    }
    const grain = sheet(null);
    grain.ctx.fillStyle = "#2f2e2b";
    for (let y = 1; y < H; y += 3) {
      for (let x = (y % 2) * 1.5; x < W; x += 3) grain.ctx.fillRect(x, y, 0.8, 0.8);
    }
    this.paperSky = { s: s, sky: sky.c, grain: grain.c };
    return this.paperSky;
  };

  Game.prototype.drawSkyModern = function (ctx) {
    ctx.drawImage(this.paperBackdrop().sky, 0, 0, W, H);
    if (this.wind) {
      // Three short dashes per streak, drifting the way the wind blows.
      const dir = this.wind < 0 ? -1 : 1;
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.3;
      for (let i = 0; i < 4; i++) {
        const wrap = W + 80;
        const travel = (((this.time * 70 + i * 160) % wrap) + wrap) % wrap;
        const x = dir < 0 ? W + 40 - travel : travel - 40;
        const y = PLAY_TOP + 30 + i * 36;
        const n = 2 + Math.min(3, Math.round(Math.abs(this.wind) / 4));
        for (let d = 0; d < n; d++) {
          const x0 = x - dir * d * 7;
          ctx.beginPath();
          ctx.moveTo(x0, y);
          ctx.lineTo(x0 - dir * 4, y);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
  };

  Game.prototype.ensureTerrainCache = function () {
    const s = MODERN ? this.scale : 1;
    const cw = Math.round(W * s);
    const ch = Math.round(H * s);
    if (!this.terrainCache || this.terrainCache.width !== cw || this.terrainCache.height !== ch) {
      const c = document.createElement("canvas");
      c.width = cw;
      c.height = ch;
      this.terrainCache = c;
      this.terrainDirty = true;
    }
    if (!this.terrainDirty) return this.terrainCache;
    this.terrainDirty = false;
    const tc = this.terrainCache.getContext("2d");
    tc.setTransform(s, 0, 0, s, 0, 0);
    tc.clearRect(0, 0, W, H);
    const h = this.height;
    if (!h) return this.terrainCache;
    if (MODERN) {
      const ground = new Path2D();
      const taps = [1, 2, 3, 4, 3, 2, 1];
      ground.moveTo(0, H);
      for (let x = 0; x < W; x++) {
        let y = 0;
        for (let t = 0; t < taps.length; t++) y += h[clamp(x + t - 3, 0, W - 1)] * taps[t];
        ground.lineTo(x + 0.5, y / 16);
      }
      ground.lineTo(W, H);
      ground.closePath();
      tc.fillStyle = CHARCOAL;
      tc.fill(ground);
      tc.save();
      tc.clip(ground);
      tc.drawImage(this.paperBackdrop().grain, 0, 0, W, H);
      tc.restore();
    } else {
      for (let x = 0; x < W; x++) {
        const surface = h[x] | 0;
        if (surface >= H) continue;
        const speck = (x * 17 + surface * 3) & 7;
        tc.fillStyle = speck === 0 ? C.dgray : speck === 3 ? "#995000" : C.brown;
        tc.fillRect(x, surface, 1, H - surface);
        if (surface + 18 < H) {
          tc.fillStyle = speck === 2 ? "#553300" : "#774400";
          tc.fillRect(x, surface + 18, 1, H - surface - 18);
        }
        tc.fillStyle = speck === 1 ? C.yellow : C.green;
        tc.fillRect(x, surface, 1, 2);
      }
    }
    return this.terrainCache;
  };

  Game.prototype.drawTerrainModern = function (ctx) {
    ctx.drawImage(this.ensureTerrainCache(), 0, 0, W, H);
    if (this.water) {
      const wtr = this.water;
      ctx.fillStyle = C.lcyan;
      ctx.fillRect(wtr.x0, wtr.y, wtr.x1 - wtr.x0, H - wtr.y);
      ctx.fillStyle = PAPER;
      ctx.globalAlpha = 0.22;
      for (let y = wtr.y + 5; y < H; y += 5) ctx.fillRect(wtr.x0, y, wtr.x1 - wtr.x0, 1);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = wtr.x0; x <= wtr.x1; x += 2) {
        const y = wtr.y + 1 + Math.sin(x * 0.15 + this.time * 3) * 0.8;
        if (x === wtr.x0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  };

  function drawTankModern(ctx, tank) {
    const x = tank.x;
    const y = tank.y;
    if (!tank.alive && tank.death > 0 && tank.bits) {
      for (let i = 0; i < tank.bits.length; i++) {
        const b = tank.bits[i];
        ctx.fillStyle = b.c;
        ctx.fillRect(b.x - 1, b.y - 1, 2, 2);
      }
      rings(ctx, x, y - 8, 22, 1.15 - Math.min(1.15, tank.death), true);
      return;
    }

    ctx.fillStyle = C.black;
    roundPath(ctx, x - 8, y - 4.4, 16, 4.4, 2.2);
    ctx.fill();
    ctx.fillStyle = tank.alive ? (tank.flash > 0 ? PAPER : tank.color) : C.dgray;
    ctx.strokeStyle = C.black;
    ctx.lineWidth = 0.7;
    roundPath(ctx, x - 6.5, y - 8.2, 13, 4.2, 1.2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y - 8, 3.4, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PAPER;
    for (let i = -5; i <= 5; i += 3.3) {
      ctx.beginPath();
      ctx.arc(x + i, y - 2.2, 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    if (tank.alive && tank.shields > 0) {
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.arc(x, y - 6, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (tank.alive) {
      const rad = (tank.angle * Math.PI) / 180;
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 1.8;
      ctx.lineCap = "butt";
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(rad) * 3, y - 8 - Math.sin(rad) * 3);
      ctx.lineTo(x + Math.cos(rad) * 13, y - 8 - Math.sin(rad) * 13);
      ctx.stroke();
    } else {
      ctx.strokeStyle = C.yellow;
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x - 3, y - 16);
      ctx.lineTo(x + 3, y - 10);
      ctx.moveTo(x + 3, y - 16);
      ctx.lineTo(x - 3, y - 10);
      ctx.stroke();
    }
  }

  Game.prototype.drawCratesModern = function (ctx) {
    for (let i = 0; i < this.crates.length; i++) {
      const c = this.crates[i];
      roundPath(ctx, c.x - 5.5, c.y - 6.5, 11, 9, 1.5);
      ctx.fillStyle = PAPER;
      ctx.fill();
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeStyle = C.yellow;
      ctx.lineWidth = 1.5;
      ctx.lineCap = "butt";
      ctx.beginPath();
      ctx.moveTo(c.x - 2.4, c.y - 2);
      ctx.lineTo(c.x + 2.4, c.y - 2);
      ctx.moveTo(c.x, c.y - 4.4);
      ctx.lineTo(c.x, c.y + 0.4);
      ctx.stroke();
      // Status LED on the lid, blinking like the 1990 crate does.
      if (Math.floor(c.blink * 6) % 2 === 0) {
        ctx.fillStyle = C.yellow;
        ctx.beginPath();
        ctx.arc(c.x + 4, c.y - 9.5, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  Game.prototype.drawShotsModern = function (ctx) {
    for (let i = 0; i < this.shots.length; i++) {
      const p = this.shots[i];
      ctx.fillStyle = C.black;
      for (let k = 0; k < p.trail.length; k += 6) {
        ctx.globalAlpha = (k / p.trail.length) * 0.8;
        ctx.beginPath();
        ctx.arc(p.trail[k], p.trail[k + 1], 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = p.weapon.kind === "digger" && p.digging ? C.brown : C.yellow;
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  };

  Game.prototype.drawExplosionsModern = function (ctx) {
    for (let i = 0; i < this.explosions.length; i++) {
      const e = this.explosions[i];
      rings(ctx, e.x, e.y, e.r, e.t / e.life, e.big);
    }
  };

  // Dirt in 2026 is charcoal, like the hills it came out of.
  const DUST_2026 = { "#774400": "#2a2927", "#995000": "#3a3835", "#553300": "#1f1e1c" };

  Game.prototype.drawParticlesModern = function (ctx) {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      ctx.globalAlpha = 1 - p.t / p.life;
      ctx.fillStyle = DUST_2026[p.c] || tint(p.c);
      const d = p.sz * 0.8;
      ctx.fillRect(p.x - d / 2, p.y - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
  };

  Game.prototype.drawSky = function (ctx) {
    if (MODERN) {
      this.drawSkyModern(ctx);
      return;
    }
    if (!this.retroSky) {
      const c = document.createElement("canvas");
      c.width = W;
      c.height = PLAY_H;
      const sc = c.getContext("2d");
      const g = sc.createLinearGradient(0, 0, 0, PLAY_H);
      g.addColorStop(0, "#000055");
      g.addColorStop(0.45, C.blue);
      g.addColorStop(1, "#000033");
      sc.fillStyle = g;
      sc.fillRect(0, 0, W, PLAY_H);
      for (let i = 0; i < this.stars.length; i++) {
        const s = this.stars[i];
        sc.fillStyle = s.c;
        sc.fillRect(s.x, s.y - PLAY_TOP, 1, 1);
      }
      this.retroSky = c;
    }
    ctx.drawImage(this.retroSky, 0, PLAY_TOP);
    if (this.wind) {
      const dir = this.wind < 0 ? -1 : 1;
      const span = 10 + Math.abs(this.wind) * 2;
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = this.wind < 0 ? C.lcyan : C.lmag;
      for (let i = 0; i < 4; i++) {
        // Positive modulo: a negative dividend would push west-wind streaks off-screen for good.
        const wrap = W + 80;
        const travel = (((this.time * 70 + i * 160) % wrap) + wrap) % wrap;
        const x = dir < 0 ? W + 40 - travel : travel - 40;
        ctx.fillRect(x, PLAY_TOP + 30 + i * 36, span, 1);
      }
      ctx.globalAlpha = 1;
    }
  };

  Game.prototype.drawTerrain = function (ctx) {
    if (MODERN) {
      this.drawTerrainModern(ctx);
      return;
    }
    ctx.drawImage(this.ensureTerrainCache(), 0, 0, W, H);
    if (this.water) {
      const wtr = this.water;
      ctx.fillStyle = C.blue;
      ctx.globalAlpha = 0.92;
      ctx.fillRect(wtr.x0, wtr.y, wtr.x1 - wtr.x0, H - wtr.y);
      ctx.fillStyle = C.lcyan;
      ctx.globalAlpha = 1;
      for (let x = wtr.x0; x < wtr.x1; x += 4) {
        const bob = ((x + Math.floor(this.time * 18)) & 7) < 3 ? 1 : 0;
        ctx.fillRect(x, wtr.y + bob, 3, 2);
      }
    }
  };

  function drawTankSprite(ctx, tank) {
    if (MODERN) {
      drawTankModern(ctx, tank);
      return;
    }
    const x = Math.round(tank.x);
    const y = Math.round(tank.y);

    if (!tank.alive && tank.death > 0 && tank.bits) {
      for (let i = 0; i < tank.bits.length; i++) {
        const b = tank.bits[i];
        ctx.fillStyle = b.c;
        ctx.fillRect(b.x | 0, b.y | 0, 2, 2);
      }
      ctx.fillStyle = C.yellow;
      ctx.globalAlpha = Math.min(1, tank.death);
      ctx.beginPath();
      ctx.arc(tank.x, tank.y - 8, 10 + (1.15 - tank.death) * 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }

    // A hit flashes the tank white. A white tank flashes yellow instead.
    const flash = tank.color === C.white ? C.yellow : C.white;
    const col = tank.alive ? (tank.flash > 0 ? flash : tank.color) : C.dgray;
    const dim = tank.alive ? tank.dim : C.black;

    ctx.save();
    ctx.fillStyle = dim;
    ctx.fillRect(x - 8, y - 4, 16, 4);
    ctx.fillStyle = col;
    ctx.fillRect(x - 7, y - 3, 14, 2);
    ctx.fillStyle = col;
    ctx.fillRect(x - 6, y - 8, 12, 5);
    ctx.fillStyle = dim;
    ctx.fillRect(x - 4, y - 11, 8, 4);
    ctx.fillStyle = C.dgray;
    ctx.fillRect(x - 1, y - 10, 3, 2);

    if (tank.alive && tank.shields > 0) {
      ctx.save();
      ctx.strokeStyle = C.lcyan;
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 11, y - 16, 22, 18);
      ctx.restore();
    }

    if (tank.alive) {
      const rad = (tank.angle * Math.PI) / 180;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y - 8);
      ctx.lineTo(x + Math.cos(rad) * 13, y - 8 - Math.sin(rad) * 13);
      ctx.stroke();
      ctx.fillStyle = C.white;
      ctx.fillRect(Math.round(x + Math.cos(rad) * 13), Math.round(y - 8 - Math.sin(rad) * 13), 2, 2);
    } else {
      ctx.fillStyle = C.red;
      ctx.fillRect(x - 2, y - 14, 2, 6);
      ctx.fillRect(x - 4, y - 16, 6, 2);
    }
    ctx.restore();
  }

  Game.prototype.drawTanks = function (ctx) {
    for (let i = 0; i < this.tanks.length; i++) {
      const t = this.tanks[i];
      if (this.mode === "drop" && !t.dropped && t.y < PLAY_TOP) continue;
      if (!this.in3d) drawTankSprite(ctx, t);
      if (this.net && t.alive && t.id === this.net.seat) {
        const myTurn = this.mode === "aim" && this.current() === t;
        if (myTurn && Math.floor(this.time * 4) % 2) continue;
        ctx.font = font(9, true);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = t.color;
        const tag = this.fieldToScreen(t.x, t.y - 24);
        ctx.fillText("YOU", Math.round(tag.x), Math.round(tag.y));
      }
    }
  };

  Game.prototype.drawCrates = function (ctx) {
    if (MODERN) {
      this.drawCratesModern(ctx);
      return;
    }
    for (let i = 0; i < this.crates.length; i++) {
      const c = this.crates[i];
      const flash = Math.floor(c.blink * 6) % 2 === 0;
      ctx.fillStyle = flash ? C.yellow : C.brown;
      ctx.fillRect((c.x | 0) - 5, (c.y | 0) - 6, 10, 8);
      ctx.fillStyle = C.black;
      ctx.fillRect((c.x | 0) - 3, (c.y | 0) - 4, 6, 4);
      ctx.fillStyle = flash ? C.lgreen : C.white;
      ctx.fillRect((c.x | 0) - 1, (c.y | 0) - 3, 2, 2);
    }
  };

  Game.prototype.drawShots = function (ctx) {
    if (MODERN) {
      this.drawShotsModern(ctx);
      return;
    }
    for (let i = 0; i < this.shots.length; i++) {
      const p = this.shots[i];
      ctx.fillStyle = C.dgray;
      for (let k = 0; k < p.trail.length; k += 2) {
        if (k % 4 === 0) ctx.fillRect(p.trail[k] | 0, p.trail[k + 1] | 0, 1, 1);
      }
      ctx.fillStyle = p.weapon.kind === "digger" && p.digging ? C.brown : C.yellow;
      ctx.fillRect((p.x | 0) - 1, (p.y | 0) - 1, 3, 3);
      ctx.fillStyle = C.white;
      ctx.fillRect(p.x | 0, p.y | 0, 1, 1);
    }
  };

  Game.prototype.drawExplosions = function (ctx) {
    if (MODERN) {
      this.drawExplosionsModern(ctx);
      return;
    }
    for (let i = 0; i < this.explosions.length; i++) {
      const e = this.explosions[i];
      const k = e.t / e.life;
      const rad = e.r * (0.35 + 0.75 * k);
      const cols = [C.white, C.yellow, C.lred, C.red];
      ctx.fillStyle = cols[Math.min(cols.length - 1, Math.floor(k * cols.length))];
      ctx.beginPath();
      ctx.arc(e.x, e.y, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C.white;
      ctx.beginPath();
      ctx.arc(e.x, e.y, rad * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  Game.prototype.drawParticles = function (ctx) {
    if (MODERN) {
      this.drawParticlesModern(ctx);
      return;
    }
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const fade = 1 - p.t / p.life;
      ctx.globalAlpha = fade;
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x | 0, p.y | 0, p.sz, p.sz);
    }
    ctx.globalAlpha = 1;
  };

  function windGlyph(wind) {
    const n = Math.min(6, Math.max(1, Math.round(Math.abs(wind) / 2)));
    if (wind < 0) return Array(n + 1).join("<") + " " + Math.abs(wind);
    return Math.abs(wind) + " " + Array(n + 1).join(">");
  }

  Game.prototype.drawHud = function (ctx) {
    if (MODERN) {
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, W, HUD);
      ctx.fillStyle = C.black;
      ctx.fillRect(0, HUD - 1, W, 1);
    } else {
      ctx.fillStyle = C.dgray;
      ctx.fillRect(0, 0, W, HUD);
      ctx.fillStyle = C.gray;
      ctx.fillRect(0, HUD - 1, W, 1);
    }

    ctx.font = font(12);
    ctx.textBaseline = "middle";

    const tank = this.current();
    const y = HUD / 2;

    if (!tank || MENU_MODES[this.mode]) {
      ctx.fillStyle = C.yellow;
      ctx.textAlign = "left";
      ctx.fillText("ONE HILL", 8, y);
      ctx.fillStyle = C.gray;
      ctx.fillText(MODERN ? "TANK WARS TRIBUTE · OH-26" : "TANK WARS TRIBUTE", 120, y);
      ctx.fillStyle = Sfx.muted ? C.lred : C.lgreen;
      ctx.textAlign = "right";
      ctx.fillText(Sfx.muted ? "MUTE" : "SND", W - 10, y);
      this.soundBox = { x: W - 52, y: 0, w: 52, h: HUD };
      return;
    }

    ctx.textAlign = "left";
    ctx.fillStyle = tank.color;
    ctx.fillText(tank.name, 8, y);

    ctx.fillStyle = C.white;
    ctx.fillText("ANG " + Math.round(tank.angle), 80, y);
    ctx.fillText("POW " + Math.round(tank.power), 154, y);

    const wpn = WEAPONS[tank.weapon];
    const ammo = wpn.ammo === Infinity ? "∞" : String(tank.ammo[tank.weapon]);
    ctx.fillStyle = C.yellow;
    ctx.fillText(wpn.name + " " + ammo, 228, y);

    ctx.fillStyle = this.suddenDeath ? C.lred : this.wind < 0 ? C.lcyan : C.lmag;
    ctx.fillText((this.suddenDeath ? "GALE " : "WIND ") + windGlyph(this.wind), 348, y);

    ctx.fillStyle = C.lgreen;
    ctx.fillText("CREW " + crewCount(tank) + "/" + CREW_MAX, 474, y);

    if (MODERN) {
      const hp = Math.max(0, 34 * (tank.hp / MAX_HP));
      ctx.fillStyle = tank.color;
      ctx.fillRect(553, 9, hp, 10);
      roundPath(ctx, 552.5, 8.5, 36, 12, 2);
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      ctx.fillStyle = tank.color;
      ctx.fillRect(552, 8, Math.round(36 * (tank.hp / MAX_HP)), 12);
      ctx.strokeStyle = C.white;
      ctx.strokeRect(552, 8, 36, 12);
    }

    ctx.fillStyle = Sfx.muted ? C.lred : C.lgreen;
    ctx.textAlign = "right";
    ctx.font = font(10);
    ctx.fillText(Sfx.muted ? "MUTE" : "SND", W - 6, y);
    this.soundBox = { x: W - 46, y: 0, w: 46, h: HUD };
  };

  Game.prototype.drawWeaponBar = function (ctx) {
    if (this.mode === "title" || this.mode === "handoff" || this.mode === "shop") return;
    if (MODERN) {
      ctx.fillStyle = HOUSING;
      ctx.fillRect(0, H - FOOT, W, FOOT);
      ctx.fillStyle = C.black;
    } else {
      ctx.fillStyle = "#111111";
      ctx.fillRect(0, H - FOOT, W, FOOT);
      ctx.fillStyle = C.dgray;
    }
    ctx.fillRect(0, H - FOOT, W, 1);

    const tank = this.current();
    this.weaponBoxes = [];
    if (!tank) return;

    const n = WEAPONS.length;
    const gap = 3;
    const bw = Math.floor((W - 8 - gap * (n - 1)) / n);
    const by = H - FOOT + 3;
    const bh = 18;
    ctx.font = font(11);
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    for (let i = 0; i < n; i++) {
      const w = WEAPONS[i];
      const x = 4 + i * (bw + gap);
      const ammo = w.ammo === Infinity ? "∞" : String(tank.ammo[i]);
      const empty = w.ammo !== Infinity && tank.ammo[i] <= 0;
      const sel = tank.weapon === i;
      let drop = 0;
      if (MODERN) {
        drop = key(ctx, x, by, bw, bh, sel ? tank.color : empty ? "#e4e1db" : PAPER, sel);
        ctx.fillStyle = empty ? C.dgray : C.black;
      } else if (sel) {
        ctx.fillStyle = tank.color;
        ctx.fillRect(x, by, bw, bh);
        ctx.fillStyle = C.black;
      } else {
        ctx.fillStyle = empty ? "#2a2a2a" : "#3a3a3a";
        ctx.fillRect(x, by, bw, bh);
        ctx.fillStyle = empty ? C.dgray : C.white;
      }
      ctx.fillText(i + 1 + " " + w.name + " " + ammo, x + bw / 2, by + bh / 2 + drop);
      this.weaponBoxes.push({ i: i, x: x, w: bw, y: by, h: bh });
    }

    const chosen = WEAPONS[tank.weapon];
    ctx.font = font(11);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = tank.color;
    ctx.fillText(chosen.blurb || chosen.name, 6, H - 10);

    ctx.textAlign = "right";
    let status = MAP_LABEL[this.mapKind] + " R" + this.round + "  ";
    for (let i = 0; i < this.roster.length; i++) status += this.roster[i].wins + (i < this.roster.length - 1 ? "-" : "");
    const purse = this.roster[tank.id];
    status += "  $" + (purse ? purse.cash : 0);
    if (this.daily) {
      status = (this.daily.practice ? "PRACTICE #" : "DAILY #") + this.daily.day + "  " + MAP_LABEL[this.mapKind];
      status += "  SHOTS " + (this.roster[0].shots || 0);
    }
    status += "  SH" + tank.shields + " GD" + tank.guidance;
    const rightEdge = tank.guidance > 0 ? W - 62 : W - 6;
    ctx.fillStyle = C.gray;
    ctx.fillText(status, rightEdge, H - 10);

    this.arcBox = null;
    if (tank.guidance > 0) {
      const ax = W - 56;
      const ay = H - 17;
      const aw = 52;
      const ah = 14;
      this.arcBox = { x: ax, y: ay, w: aw, h: ah };
      ctx.fillStyle = this.previewOn ? (MODERN ? C.yellow : C.lcyan) : MODERN ? "#e4e1db" : "#2a2a2a";
      ctx.fillRect(ax, ay, aw, ah);
      ctx.fillStyle = this.previewOn ? C.black : C.gray;
      ctx.textAlign = "center";
      ctx.font = font(10, true);
      ctx.fillText(this.previewOn ? "ARC ON" : "ARC OFF", ax + aw / 2, ay + ah / 2 + 0.5);
    }
  };

  Game.prototype.drawAimGuide = function (ctx) {
    if (this.mode !== "aim") return;
    const tank = this.current();
    if (!this.isLocal(tank)) return;

    // Ghost Aim: subtle memory of this tank's previous shot (projected into 2D or 3D).
    if (tank.lastAngle !== null && tank.lastPower !== null) {
      const grad = (tank.lastAngle * Math.PI) / 180;
      const gm = muzzleFor(tank, tank.lastAngle);
      const gFrom = this.fieldToScreen(gm.x, gm.y);
      const gTo = this.fieldToScreen(gm.x + Math.cos(grad) * 26, gm.y - Math.sin(grad) * 26);
      ctx.save();
      ctx.strokeStyle = MODERN ? C.gray : C.dgray;
      ctx.globalAlpha = 0.55;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(gFrom.x, gFrom.y);
      ctx.lineTo(gTo.x, gTo.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const lbl = this.fieldToScreen(tank.x, tank.y - 22);
      ctx.font = font(9);
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillStyle = MODERN ? C.dgray : C.gray;
      ctx.globalAlpha = 0.72;
      ctx.fillText("PREV " + tank.lastAngle + "° / " + tank.lastPower, Math.round(lbl.x), Math.round(lbl.y));
      ctx.restore();
    }

    const rad = (tank.angle * Math.PI) / 180;
    const m = muzzle(tank);
    const from = this.fieldToScreen(m.x, m.y);
    const to = this.fieldToScreen(m.x + Math.cos(rad) * 22, m.y - Math.sin(rad) * 22);
    ctx.strokeStyle = tank.color;
    ctx.globalAlpha = 0.55;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    const full = this.previewOn && tank.guidance > 0;
    const arc = previewArc(tank, this.wind, this.height, this.water, this.tanks, full);
    const pts = arc.pts;
    if (this.in3d) {
      for (let i = 0; i < pts.length; i += 2) {
        const q = this.fieldToScreen(pts[i], pts[i + 1]);
        pts[i] = q.x;
        pts[i + 1] = q.y;
      }
    }
    const limit = full ? pts.length : Math.min(pts.length, 8);
    if (MODERN) {
      ctx.fillStyle = full ? C.black : tank.color;
      for (let i = 0; i < limit; i += 2) {
        ctx.globalAlpha = full ? 0.35 + (i / Math.max(2, pts.length)) * 0.55 : 0.6 - (i / Math.max(2, limit)) * 0.4;
        ctx.beginPath();
        ctx.arc(pts[i], pts[i + 1], full ? 1.3 : 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      for (let i = 0; i < limit; i += 2) {
        ctx.globalAlpha = full ? 0.45 + (i / Math.max(2, pts.length)) * 0.5 : 0.35;
        ctx.fillStyle = full ? C.white : tank.color;
        ctx.fillRect((pts[i] | 0) - 1, (pts[i + 1] | 0) - 1, full ? 3 : 2, full ? 3 : 2);
      }
    }

    // Pulsing landing crosshair when full Guidance is active.
    if (full && arc.hitX !== null && arc.hitY !== null) {
      const hit = this.fieldToScreen(arc.hitX, arc.hitY);
      const pulse = 5 + Math.sin(this.time * 10) * 1.4;
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = arc.hitTank ? C.lred : MODERN ? C.yellow : C.lcyan;
      ctx.lineWidth = MODERN ? 1.3 : 1.5;
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, pulse, 0, Math.PI * 2);
      ctx.moveTo(hit.x - pulse - 3, hit.y);
      ctx.lineTo(hit.x + pulse + 3, hit.y);
      ctx.moveTo(hit.x, hit.y - pulse - 3);
      ctx.lineTo(hit.x, hit.y + pulse + 3);
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  };

  Game.prototype.drawBanner = function (ctx) {
    if (this.bannerT <= 0 || !this.banner || this.mode === "title") return;
    const flash = Math.floor(this.time * 8) % 2 === 0;
    const w = 240;
    const h = 28;
    if (MODERN) {
      roundPath(ctx, W / 2 - w / 2, PLAY_TOP + 16, w, h, 5);
      ctx.fillStyle = C.black;
      ctx.fill();
      if (flash) {
        ctx.fillStyle = C.yellow;
        ctx.beginPath();
        ctx.arc(W / 2 - w / 2 + 12, PLAY_TOP + 30, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.font = font(13, true);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = PAPER;
      ctx.fillText(this.banner, W / 2, PLAY_TOP + 30);
      return;
    }
    ctx.fillStyle = "rgba(0,0,0,0.62)";
    ctx.fillRect(W / 2 - w / 2, PLAY_TOP + 16, w, h);
    ctx.strokeStyle = flash ? C.yellow : C.white;
    ctx.strokeRect(W / 2 - w / 2 + 2, PLAY_TOP + 18, w - 4, h - 4);
    ctx.font = font(16, true);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = flash ? C.yellow : C.white;
    ctx.fillText(this.banner, W / 2, PLAY_TOP + 30);
  };

  Game.prototype.drawMenuPanel = function (ctx) {
    if (!this.height) {
      this.height = generateHeightmap(W, Math.random);
      this.baseHeight = new Float32Array(this.height);
      this.terrainDirty = true;
    }
    this.drawSky(ctx);
    if (!this.drawField3D(ctx, PLAY_H, true)) this.drawTerrain(ctx);
    if (MODERN) {
      panel(ctx, 70, 44, 500, 312, 8);
      return;
    }
    ctx.fillStyle = "rgba(0,0,0,0.66)";
    ctx.fillRect(70, 44, 500, 312);
    ctx.strokeStyle = C.yellow;
    ctx.strokeRect(74, 48, 492, 304);
  };

  Game.prototype.drawTitle = function (ctx) {
    this.drawMenuPanel(ctx);

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = MODERN ? C.black : C.yellow;
    ctx.font = font(36, true);
    ctx.fillText("ONE HILL", W / 2, 56);
    ctx.fillStyle = C.lcyan;
    ctx.font = font(14);
    ctx.fillText(MODERN ? "a Tank Wars tribute  ·  2026" : "a Tank Wars tribute", W / 2, 96);
    ctx.fillStyle = C.gray;
    ctx.font = font(11);
    ctx.fillText("Inspired by Kenny Morse, 1990  ·  original graphics", W / 2, 116);

    const modeVal = { cpu: "1P vs CPU", daily: "DAILY HILL", hotseat: "HOTSEAT", online: "ONLINE" }[this.playMode];
    const daily = this.playMode === "daily" ? this.titleDaily() : null;
    let row1;
    if (daily) {
      row1 = { label: "TODAY", value: "#" + daily.day, hint: daily.rec ? dailyVerdict(daily.rec) : "not played yet" };
    } else if (this.playMode === "cpu") {
      row1 = { label: "DIFFICULTY", value: DIFF_LABELS[this.difficulty], hint: DIFF_NAMES[this.difficulty] };
    } else if (this.playMode === "online") {
      const hosting = this.onlineRole === "host";
      row1 = { label: "ROOM", value: hosting ? "HOST" : "JOIN", hint: hosting ? "get a code" : "code or public room" };
    } else {
      row1 = { label: "PLAYERS", value: String(this.hotseatPlayers), hint: "same keyboard" };
    }
    let modeHint = "2–4 humans";
    if (this.playMode === "online") modeHint = "invite friends";
    else if (daily) modeHint = "same for everyone";
    else if (this.playMode === "cpu") modeHint = this.cpuCount === 1 ? "you vs AI" : "free-for-all";
    const rows = [{ label: "MODE", value: modeVal, hint: modeHint }, row1];
    if (this.playMode === "cpu") {
      rows.push({
        label: "CPU TANKS",
        value: String(this.cpuCount),
        hint: this.cpuCount + 1 + " tanks on the hill",
      });
    }
    // Your tank: its color, then its name. Hotseat shows one color per seat.
    const seats = this.profile.players.slice(0, this.setupRows());
    rows.push({
      label: seats.length > 1 ? "TANKS" : "TANK",
      value: seats.length > 1 ? "" : seats[0].name || "P1",
      hint: "ENTER to edit",
      hues: seats.map(function (p) {
        return p.hue;
      }),
    });
    rows.push({ label: "SOUND", value: Sfx.muted ? "OFF" : "ON", hint: "M mutes anytime" });
    if (this.titleRow >= rows.length) this.titleRow = rows.length - 1;

    this.titleBoxes = [];
    ctx.font = font(14);
    ctx.textAlign = "left";
    const rowGap = rows.length > 4 ? 18 : 22;
    for (let i = 0; i < rows.length; i++) {
      const y = 140 + i * rowGap;
      const sel = this.titleRow === i;
      this.titleBoxes.push({ i: i, x: 118, y: y - 3, w: 404, h: rowGap });
      ctx.fillStyle = sel ? C.yellow : C.gray;
      ctx.fillText((sel ? "> " : "  ") + rows[i].label, 126, y);
      let vx = 276;
      const hues = rows[i].hues || [];
      for (let k = 0; k < hues.length; k++) {
        swatch(ctx, vx, y + 1, 11, hues[k]);
        vx += 15;
      }
      ctx.fillStyle = sel ? C.white : C.lcyan;
      ctx.fillText(rows[i].value, vx + (hues.length ? 3 : 0), y);
      ctx.fillStyle = C.dgray;
      ctx.fillText(rows[i].hint, 396, y);
    }

    const sb = { x: W / 2 - 74, y: 234, w: 148, h: 24 };
    this.startBox = sb;
    if (MODERN) {
      const drop = key(ctx, sb.x, sb.y, sb.w, sb.h, C.yellow, false);
      ctx.fillStyle = C.black;
      ctx.font = font(13, true);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("START MATCH", sb.x + sb.w / 2, sb.y + sb.h / 2 + drop);
    } else {
      ctx.fillStyle = C.yellow;
      ctx.fillRect(sb.x, sb.y, sb.w, sb.h);
      ctx.strokeStyle = C.white;
      ctx.strokeRect(sb.x, sb.y, sb.w, sb.h);
      ctx.fillStyle = C.black;
      ctx.font = font(13, true);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("ENTER · START", sb.x + sb.w / 2, sb.y + sb.h / 2);
    }

    ctx.textBaseline = "top";
    ctx.fillStyle = C.white;
    ctx.font = font(11);
    ctx.textAlign = "center";
    ctx.fillText("← → or click row to change    ↑ ↓ select    ENTER start    ESC home", W / 2, 265);
    if (daily) {
      this.drawDailyTitleNotes(ctx, daily);
      return;
    }
    ctx.fillStyle = C.gray;
    ctx.font = font(11);
    ctx.fillText("Drag to aim. A short arc is free.  A clean hit ends a tank.", W / 2, 284);
    ctx.fillText("A/D angle  W/S power  SPACE fire  1-6 weapons  T arc  M mute" + (window.TankView3D && window.TankView3D.supported ? "  V 3D" : ""), W / 2, 302);
    ctx.fillStyle = C.dgray;
    ctx.fillText("Kills & great shots pay. Shoot crates for loot. Water swallows shells.", W / 2, 322);
  };

  /** A square of a tank color. 2026 rounds it and inks the edge, since paper is pale. */
  function swatch(ctx, x, y, size, hue) {
    ctx.fillStyle = hueColor(hue);
    if (MODERN) {
      roundPath(ctx, x + 0.5, y + 0.5, size - 1, size - 1, Math.min(4, size / 4));
      ctx.fill();
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      ctx.fillRect(x, y, size, size);
    }
  }

  Game.prototype.drawSetup = function (ctx) {
    const st = this.setup;
    const n = this.setupRows();
    const list = this.profile.players;
    this.drawMenuPanel(ctx);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = C.yellow;
    ctx.font = font(22, true);
    ctx.fillText(n > 1 ? "NAME YOUR TANKS" : "NAME YOUR TANK", W / 2, 58);

    st.boxes = [];
    const top = 190 - n * 23;
    // What an unnamed tank is called: its seat number, which online is the room's to give.
    const mySeat = this.net && this.net.seat >= 0 ? this.net.seat : 0;
    const cell = 17;
    const boxX = 184;
    const boxW = cell * NAME_MAX;
    for (let i = 0; i < n; i++) {
      const p = list[i];
      const y = top + i * 46;
      const mid = y + 20;
      const sel = st.row === i;
      const taken = this.setupTaken(i);

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = font(13, sel);
      ctx.fillStyle = sel ? C.yellow : C.gray;
      const number = "P" + ((n > 1 ? i : mySeat) + 1);
      ctx.fillText((sel ? "> " : "  ") + (n > 1 ? number : "YOU"), 90, mid);

      // The tank itself, twice the size it is on the hill.
      ctx.save();
      ctx.translate(150, y + 34);
      ctx.scale(2, 2);
      drawTankSprite(ctx, { x: 0, y: 0, alive: true, color: hueColor(p.hue), dim: hueDim(p.hue), angle: 55, flash: 0, shields: 0, death: 0, bits: null });
      ctx.restore();

      // Name box: one cell per letter, like the invite code.
      const typing = sel && (!COARSE || this.nameFocus);
      ctx.strokeStyle = typing ? C.yellow : sel ? C.lcyan : C.dgray;
      ctx.lineWidth = 1;
      if (MODERN) {
        roundPath(ctx, boxX + 0.5, y + 7.5, boxW - 1, 25, 4);
        ctx.fillStyle = C.black;
        ctx.fill();
        ctx.lineWidth = typing ? 2 : 1;
        ctx.stroke();
      } else {
        ctx.fillStyle = "#1a1a1a";
        ctx.fillRect(boxX, y + 7, boxW, 26);
        ctx.strokeRect(boxX + 0.5, y + 7.5, boxW - 1, 25);
      }
      if (p.name) {
        ctx.font = font(16, true);
        ctx.textAlign = "center";
        ctx.fillStyle = MODERN ? PAPER : C.white;
        for (let k = 0; k < p.name.length; k++) ctx.fillText(p.name[k], boxX + cell * (k + 0.5), mid + 1);
      } else if (!typing) {
        ctx.font = font(11);
        ctx.textAlign = "left";
        ctx.fillStyle = MODERN ? C.dgray : C.gray;
        ctx.fillText(COARSE ? "TAP TO NAME" : number, boxX + 7, mid + 1);
      }
      if (typing && p.name.length < NAME_MAX && Math.floor(this.time * 3) % 2 === 0) {
        ctx.fillStyle = C.yellow;
        ctx.fillRect(boxX + cell * p.name.length + 3, y + 26, cell - 6, 2);
      }
      st.boxes.push({ kind: "name", row: i, x: boxX, y: y + 4, w: boxW, h: 32 });

      // Colors. One somebody else has is faded: the arrow keys step past it.
      for (let h = 0; h < TANK_HUES.length; h++) {
        const sx = 340 + h * 30;
        const sy = y + 9;
        ctx.globalAlpha = taken[h] && p.hue !== h ? 0.28 : 1;
        swatch(ctx, sx, sy, 22, h);
        ctx.globalAlpha = 1;
        if (p.hue === h) {
          ctx.strokeStyle = MODERN ? C.black : sel ? C.yellow : C.white;
          ctx.lineWidth = MODERN ? 2 : 1;
          if (MODERN) {
            roundPath(ctx, sx - 3, sy - 3, 28, 28, 7);
            ctx.stroke();
          } else {
            ctx.strokeRect(sx - 3.5, sy - 3.5, 29, 29);
          }
          ctx.lineWidth = 1;
        }
        st.boxes.push({ kind: "hue", row: i, hue: h, x: sx - 4, y: sy - 4, w: 30, h: 30 });
      }
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = font(11);
    if (st.note) {
      ctx.fillStyle = C.lred;
      ctx.fillText(st.note, W / 2, 279);
    } else {
      ctx.fillStyle = C.gray;
      const keep = n > 1 ? "Leave a box empty to keep its number." : "Leave it empty to stay P" + (mySeat + 1) + ".";
      ctx.fillText("Up to " + NAME_MAX + " letters or digits. " + keep, W / 2, 279);
    }

    const done = { kind: "done", x: W / 2 - 57, y: 295, w: 114, h: 22 };
    menuButton(ctx, done.x, done.y, done.w, done.h, "DONE", C.lgreen);
    st.boxes.push(done);

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = C.white;
    ctx.font = font(11);
    let keysLine = "TYPE  name     ← →  color     " + (n > 1 ? "↑ ↓  player     " : "") + "ENTER  done";
    if (COARSE) keysLine = "Tap a box to type a name. Tap a color to take it.";
    ctx.fillText(keysLine, W / 2, 327);
  };

  /** Today's info for the title screen, refreshed when the date rolls over. */
  Game.prototype.titleDaily = function () {
    if (!this.dailyInfo || this.dailyInfo.day !== dailyNumber()) this.refreshDailyInfo();
    return this.dailyInfo;
  };

  Game.prototype.drawDailyTitleNotes = function (ctx, daily) {
    const stats = daily.stats;
    ctx.fillStyle = C.gray;
    ctx.font = font(11);
    ctx.fillText("One hill a day. Same map, wind and kit for everyone. Fewest shots wins.", W / 2, 278);
    if (daily.rec) {
      ctx.fillText("Played. ENTER replays it as practice.  Next hill in " + dailyCountdown(), W / 2, 298);
    } else {
      ctx.fillText("You vs " + DIFF_NAMES[DAILY_LEVEL] + ".  Today's kit: " + daily.kit.label + ".", W / 2, 298);
    }
    ctx.fillStyle = C.dgray;
    if (stats.played) {
      ctx.fillText(
        "PLAYED " + stats.played + "   WON " + stats.wins + "   STREAK " + DailyStore.liveStreak(stats, daily.day) + "   BEST " + stats.best,
        W / 2,
        322
      );
    } else {
      ctx.fillText("Your first try counts. Leaving after a shot is a loss.", W / 2, 322);
    }
  };

  /** A row of shot marks as squares: miss, close, hit, kill. */
  function drawMarks(ctx, marks, cx, cy, size) {
    const gap = Math.round(size / 3);
    const n = marks.length;
    const total = n * size + (n - 1) * gap;
    let x = cx - total / 2;
    for (let i = 0; i < n; i++) {
      const m = marks[i];
      ctx.fillStyle = m === "k" ? C.lred : m === "h" ? C.yellow : m === "c" ? C.gray : C.dgray;
      if (MODERN) {
        roundPath(ctx, x, cy - size / 2, size, size, size / 5);
        ctx.fill();
      } else {
        ctx.fillRect(x, cy - size / 2, size, size);
      }
      if (m === "k") {
        ctx.fillStyle = MODERN ? PAPER : C.white;
        ctx.fillRect(x + size * 0.3, cy - size * 0.2, size * 0.4, size * 0.4);
      }
      x += size + gap;
    }
  }

  Game.prototype.drawDailyVictory = function (ctx) {
    const d = this.daily;
    const run = d.practice ? d.run : d.result;
    if (!run) return;
    const tall = d.practice ? 206 : 236;
    const top = Math.round(200 - tall / 2);
    if (MODERN) {
      panel(ctx, 90, top, 460, tall, 8);
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.62)";
      ctx.fillRect(90, top, 460, tall);
      ctx.strokeStyle = C.yellow;
      ctx.strokeRect(94, top + 4, 452, tall - 8);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(13, true);
    ctx.fillStyle = C.gray;
    ctx.fillText((d.practice ? "PRACTICE · DAILY HILL #" : "DAILY HILL #") + d.day, W / 2, top + 24);
    ctx.font = font(26, true);
    ctx.fillStyle = run.won ? this.tanks[0].color : C.gray;
    ctx.fillText(run.won ? dailyVerdict(run) : DIFF_NAMES[DAILY_LEVEL] + " HOLDS THE HILL", W / 2, top + 54);
    const size = run.marks.length > 16 ? 10 : 14;
    drawMarks(ctx, run.marks, W / 2, top + 88, size);
    ctx.font = font(12);
    let y = top + 116;
    if (d.practice) {
      ctx.fillStyle = C.white;
      ctx.fillText("Today's score stays: " + dailyVerdict(d.result).toLowerCase(), W / 2, y);
    } else {
      const s = d.stats;
      ctx.fillStyle = C.white;
      ctx.fillText(
        "PLAYED " + s.played + "   WON " + s.wins + "   STREAK " + DailyStore.liveStreak(s, d.day) + "   BEST " + s.best,
        W / 2,
        y
      );
    }
    y += 20;
    ctx.fillStyle = C.gray;
    ctx.fillText("NEXT HILL IN " + dailyCountdown(), W / 2, y);
    this.shareBox = null;
    if (!d.practice) {
      const box = { x: W / 2 - 74, y: top + tall - 74, w: 148, h: 24 };
      if (MODERN) {
        key(ctx, box.x, box.y, box.w, box.h, C.yellow, false);
      } else {
        ctx.fillStyle = C.lgreen;
        ctx.fillRect(box.x, box.y, box.w, box.h);
      }
      ctx.fillStyle = C.black;
      ctx.font = font(13, true);
      ctx.fillText("SHARE RESULT", W / 2, box.y + box.h / 2 + 1);
      this.shareBox = box;
    }
    ctx.fillStyle = C.white;
    ctx.font = font(13);
    ctx.fillText(d.practice ? "ENTER  title" : "ENTER  title   S  share", W / 2, top + tall - 26);
  };

  Game.prototype.drawVictory = function (ctx) {
    if (this.daily) {
      this.drawDailyVictory(ctx);
      return;
    }
    const extra = this.seriesOver && !this.demo ? 34 : 0;
    const tall = 168 + this.roundLines.length * 16 + extra;
    const top = Math.max(70, 200 - tall / 2);
    if (MODERN) {
      panel(ctx, 90, top, 460, tall, 8);
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.62)";
      ctx.fillRect(90, top, 460, tall);
      ctx.strokeStyle = C.yellow;
      ctx.strokeRect(94, top + 4, 452, tall - 8);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(26, true);
    const champ = this.seriesOver ? seriesChamp(this.roster) : null;
    if (this.seriesOver && champ) {
      ctx.fillStyle = champ.color;
      ctx.fillText(champ.name + " TAKES THE SERIES", W / 2, top + 32);
    } else if (this.seriesOver) {
      ctx.fillStyle = C.gray;
      ctx.fillText("SERIES DRAWN", W / 2, top + 32);
    } else if (this.winner) {
      ctx.fillStyle = this.winner.color;
      ctx.fillText(this.winner.name + " TAKES THE HILL", W / 2, top + 32);
    } else {
      ctx.fillStyle = C.gray;
      ctx.fillText("DRAWN HILL", W / 2, top + 32);
    }
    ctx.font = font(12);
    let y = top + 58;
    for (let i = 0; i < this.roundLines.length; i++) {
      ctx.fillStyle = this.roundLines[i].color;
      ctx.fillText(this.roundLines[i].name + "  " + this.roundLines[i].text, W / 2, y);
      y += 16;
    }
    ctx.font = font(13);
    let score = "SERIES  ";
    for (let i = 0; i < this.roster.length; i++) {
      score += this.roster[i].name + " " + this.roster[i].wins + (i < this.roster.length - 1 ? "   " : "");
    }
    // Four long names don't fit the panel at full size.
    if (ctx.measureText(score).width > 436) ctx.font = font(11);
    ctx.fillStyle = C.white;
    ctx.fillText(score, W / 2, top + tall - 48 - extra);
    this.shareBox = null;
    if (extra) {
      const box = { x: W / 2 - 74, y: top + tall - 74, w: 148, h: 24 };
      if (MODERN) {
        key(ctx, box.x, box.y, box.w, box.h, C.yellow, false);
      } else {
        ctx.fillStyle = C.lgreen;
        ctx.fillRect(box.x, box.y, box.w, box.h);
      }
      ctx.fillStyle = C.black;
      ctx.font = font(13, true);
      ctx.fillText("SHARE RESULT", W / 2, box.y + box.h / 2 + 1);
      this.shareBox = box;
    }
    ctx.fillStyle = C.white;
    ctx.font = font(13);
    let keysLine = this.seriesOver ? "ENTER  rematch   S  share   ESC  title" : "ENTER  shop     ESC  title";
    if (this.net && !this.seriesOver) keysLine = "ENTER  shop     ESC  leave";
    else if (this.net && this.net.host) keysLine = "ENTER  rematch   S  share   ESC  close";
    else if (this.net) keysLine = "S  share   ESC  leave   HOST CALLS THE REMATCH";
    if (this.demo) keysLine = "";
    ctx.fillText(keysLine, W / 2, top + tall - 26);
  };

  Game.prototype.drawHandoff = function (ctx) {
    const tank = this.current();
    if (MODERN) {
      ctx.drawImage(this.paperBackdrop().sky, 0, 0, W, H);
      panel(ctx, 80, 90, 480, 200, 8);
    } else {
      ctx.fillStyle = "#000033";
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = tank ? tank.color : C.yellow;
      ctx.strokeRect(80, 90, 480, 200);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(28, true);
    ctx.fillStyle = tank ? tank.color : C.white;
    ctx.fillText((tank ? tank.name : "NEXT") + "  —  LOOK AWAY", W / 2, 150);
    ctx.font = font(14);
    ctx.fillStyle = C.yellow;
    ctx.fillText("pass the keyboard", W / 2, 190);
    ctx.fillStyle = C.white;
    ctx.fillText("ENTER when only you can see the screen", W / 2, 230);
    ctx.fillStyle = C.dgray;
    ctx.font = font(12);
    ctx.fillText(MAP_LABEL[this.mapKind] + "   round " + this.round, W / 2, 262);
  };

  Game.prototype.drawShop = function (ctx) {
    this.drawSky(ctx);
    if (this.height) this.drawTerrain(ctx);
    if (MODERN) {
      panel(ctx, 36, 36, 568, 328, 8);
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.72)";
      ctx.fillRect(36, 36, 568, 328);
      ctx.strokeStyle = C.yellow;
      ctx.strokeRect(40, 40, 560, 320);
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = C.yellow;
    ctx.font = font(20, true);
    ctx.fillText("SUPPLY  ·  ROUND " + this.round + " CLEARED", 56, 52);
    ctx.font = font(12);
    const labels = this.roster.map(function (r) {
      return r.name + " $" + r.cash + "  W" + r.wins;
    });
    const widthAll = labels.reduce(function (s, l) {
      return s + ctx.measureText(l).width + 16;
    }, 0);
    if (widthAll > 536) ctx.font = font(10);
    let lx = 56;
    for (let i = 0; i < this.roster.length; i++) {
      ctx.fillStyle = this.roster[i].color;
      ctx.fillText(labels[i], lx, 80);
      lx += ctx.measureText(labels[i]).width + 12;
    }
    const buyer = this.roster[this.shopPlayer];
    const ready = !!(this.net && this.shopReady);
    ctx.fillStyle = buyer ? buyer.color : C.white;
    ctx.font = font(16, true);
    ctx.fillText(buyer ? buyer.name + (ready ? " READY" : " BUYING") : "", 56, 108);
    let note = this.shopNote;
    if (ready) {
      const waiting = this.net.waiting;
      note = waiting.length ? "WAITING FOR " + waiting.join(", ") : "WAITING FOR THE OTHERS";
    }
    if (note) {
      ctx.fillStyle = ready ? C.yellow : C.lgreen;
      ctx.font = font(12);
      ctx.fillText(note, 250, 112);
    }
    ctx.font = font(14);
    this.shopBoxes = [];
    for (let i = 0; i < SHOP.length; i++) {
      const item = SHOP[i];
      const y = 140 + i * 26;
      const sel = this.shopCursor === i && buyer && buyer.human && this.shopCpu <= 0 && !ready;
      ctx.fillStyle = sel ? C.yellow : C.gray;
      const have = stockLabel(buyer, item.id);
      ctx.fillText((sel ? "> " : "  ") + item.name, 64, y);
      ctx.fillStyle = sel ? C.white : C.lcyan;
      ctx.fillText("$" + item.cost, 280, y);
      ctx.fillStyle = C.dgray;
      ctx.fillText(item.blurb + "   have " + have, 350, y);
      this.shopBoxes.push({ i: i, y: y, h: 24 });
    }
    const doneY = 140 + SHOP.length * 26 + 6;
    const doneSel = this.shopCursor >= SHOP.length && buyer && buyer.human && this.shopCpu <= 0 && !ready;
    ctx.fillStyle = doneSel ? C.yellow : C.white;
    ctx.fillText((doneSel ? "> " : "  ") + (this.net ? "DONE  —  ready" : "DONE  —  next tank"), 64, doneY);
    this.shopBoxes.push({ i: SHOP.length, y: doneY, h: 24 });
    ctx.fillStyle = C.dgray;
    ctx.font = font(11);
    const quit = this.net ? "ESC leaves the game" : "ESC quits the series";
    ctx.fillText("↑↓ pick    ENTER buy    N done    " + quit, 56, 336);
  };

  Game.prototype.drawLobby = function (ctx) {
    const net = this.net;
    this.drawMenuPanel(ctx);
    this.lobbyBoxes = [];
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = C.yellow;
    ctx.font = font(22, true);
    ctx.fillText(net.host ? "ONLINE ROOM" : "JOINED ROOM", W / 2, 58);

    if (net.error) {
      ctx.fillStyle = C.lred;
      ctx.font = font(16, true);
      ctx.fillText(net.error, W / 2, 150);
      ctx.fillStyle = C.gray;
      ctx.font = font(12);
      ctx.fillText("Online play needs the internet. Local modes still work.", W / 2, 184);
      ctx.fillStyle = C.white;
      ctx.fillText("ESC  back", W / 2, 300);
      return;
    }
    if (!net.code) {
      ctx.fillStyle = Math.floor(this.time * 3) % 2 ? C.yellow : C.white;
      ctx.font = font(16, true);
      ctx.fillText("OPENING ROOM…", W / 2, 150);
      ctx.fillStyle = C.white;
      ctx.font = font(12);
      ctx.fillText("ESC  back", W / 2, 300);
      return;
    }

    ctx.fillStyle = C.gray;
    ctx.font = font(11);
    ctx.fillText("INVITE CODE", W / 2, 86);
    ctx.fillStyle = C.lcyan;
    ctx.font = font(40, true);
    for (let i = 0; i < net.code.length; i++) {
      ctx.fillText(net.code[i], W / 2 + (i - (net.code.length - 1) / 2) * 34, 100);
    }
    const url = TankNet.inviteLink(net.code);
    ctx.font = font(11);
    if (net.noteT > 0) {
      ctx.fillStyle = C.lgreen;
      ctx.fillText(net.note, W / 2, 148);
    } else if (net.host) {
      ctx.fillStyle = C.dgray;
      ctx.fillText(url ? (url.length > 64 ? "…" + url.slice(-63) : url) : "read this code to a friend", W / 2, 148);
    }

    const humans = net.host ? net.seats.length : net.humans;
    const cpu = net.host ? this.netCpu : net.cpu;
    const looks = this.lobbyLooks();
    ctx.textAlign = "left";
    ctx.font = font(13);
    for (let i = 0; i < MAX_TANKS; i++) {
      const y = 166 + i * 16;
      const filled = i < humans + cpu && !!looks[i];
      ctx.fillStyle = filled ? hueColor(looks[i].hue) : C.dgray;
      ctx.fillText(filled ? looks[i].name : "--", 170, y);
      let status = "open seat";
      if (i === 0) status = "host";
      else if (i < humans) status = "ready";
      else if (filled) status = "cpu · " + DIFF_LABELS[this.difficulty].toLowerCase();
      if (i === net.seat) status += "  (you)";
      ctx.fillStyle = filled ? C.white : C.dgray;
      ctx.fillText(status, 290, y);
    }

    if (net.host) {
      const rows = [
        { id: "cpu", label: "CPU TANKS", value: String(this.netCpu) },
        { id: "diff", label: "DIFFICULTY", value: DIFF_LABELS[this.difficulty] },
        { id: "list", label: "ROOM LIST", value: this.netPublic ? "PUBLIC" : "PRIVATE" },
      ];
      ctx.font = font(13);
      for (let i = 0; i < rows.length; i++) {
        const y = 236 + i * 16;
        const sel = this.lobbyRow === i;
        ctx.fillStyle = sel ? C.yellow : C.gray;
        ctx.fillText((sel ? "> " : "  ") + rows[i].label, 170, y);
        ctx.fillStyle = sel ? C.white : C.lcyan;
        ctx.fillText("< " + rows[i].value + " >", 330, y);
        this.lobbyBoxes.push({ id: rows[i].id, x: 160, y: y - 2, w: 320, h: 15 });
      }
      // Whether the room has actually reached the public list.
      if (this.netPublic) {
        const full = humans >= MAX_TANKS;
        const how = full ? "full" : net.listState === "live" ? "listed" : net.listState === "down" ? "list unreachable" : "listing…";
        ctx.fillStyle = how === "listed" ? C.lgreen : how === "list unreachable" ? C.lred : C.dgray;
        ctx.font = font(11);
        ctx.fillText(how, 440, 236 + 2 * 16 + 1);
        ctx.font = font(13);
      }
      this.drawLobbyButton(ctx, "tank", "MY TANK", 132, C.white);
      this.drawLobbyButton(ctx, "share", url ? "COPY LINK" : "COPY CODE", 263, C.lcyan);
      const canStart = humans + cpu >= 2;
      this.drawLobbyButton(ctx, "start", "START", 394, canStart ? C.lgreen : C.dgray);
      ctx.textAlign = "center";
      ctx.fillStyle = C.gray;
      ctx.font = font(11);
      ctx.fillText("↑ ↓ ← → settings   C copy link   N name & color   ENTER start   ESC close", W / 2, 330);
    } else {
      ctx.textAlign = "center";
      ctx.fillStyle = Math.floor(this.time * 2) % 2 ? C.yellow : C.white;
      ctx.font = font(13, true);
      ctx.fillText("WAITING FOR THE HOST TO START", W / 2, 254);
      this.drawLobbyButton(ctx, "tank", "MY TANK", 196, C.white);
      this.drawLobbyButton(ctx, "leave", "LEAVE", 330, C.lred);
      ctx.textAlign = "center";
      ctx.fillStyle = C.gray;
      ctx.font = font(11);
      ctx.fillText("N  name & color     ESC  leave", W / 2, 330);
    }
  };

  function menuButton(ctx, x, y, w, h, label, color) {
    if (MODERN) {
      key(ctx, x, y, w, h, PAPER, false);
    } else {
      ctx.fillStyle = "#3a3a3a";
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = color;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
    ctx.fillStyle = color;
    ctx.font = font(12, true);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
  }

  Game.prototype.drawLobbyButton = function (ctx, id, label, x, color) {
    const y = 290;
    const w = 114;
    const h = 22;
    menuButton(ctx, x, y, w, h, label, color);
    this.lobbyBoxes.push({ id: id, x: x, y: y, w: w, h: h });
  };

  Game.prototype.drawJoin = function (ctx) {
    this.drawMenuPanel(ctx);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = C.yellow;
    ctx.font = font(22, true);
    ctx.fillText("JOIN A GAME", W / 2, 58);
    ctx.fillStyle = C.white;
    ctx.font = font(13);
    ctx.fillText("TYPE THE INVITE CODE", W / 2, 96);

    const n = TankNet.CODE_LEN;
    const bw = 44;
    const gap = 10;
    const x0 = W / 2 - (n * bw + (n - 1) * gap) / 2;
    ctx.font = font(32, true);
    ctx.textBaseline = "middle";
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (bw + gap);
      const ch = this.joinCode[i] || "";
      const cursor = !this.net && i === this.joinCode.length && Math.floor(this.time * 3) % 2 === 0;
      ctx.strokeStyle = cursor ? C.yellow : ch ? C.lcyan : C.dgray;
      if (MODERN) {
        roundPath(ctx, x + 0.5, 124.5, bw - 1, 47, 5);
        ctx.fillStyle = C.black;
        ctx.fill();
        ctx.lineWidth = cursor ? 2 : 1;
        ctx.stroke();
      } else {
        ctx.fillStyle = "#1a1a1a";
        ctx.fillRect(x, 124, bw, 48);
        ctx.strokeRect(x + 0.5, 124.5, bw - 1, 47);
      }
      ctx.fillStyle = MODERN ? C.yellow : C.lcyan;
      ctx.fillText(ch, x + bw / 2, 150);
    }

    ctx.textBaseline = "top";
    ctx.font = font(13, true);
    if (this.net) {
      ctx.fillStyle = Math.floor(this.time * 3) % 2 ? C.yellow : C.white;
      ctx.fillText(this.net.link ? "JOINING ROOM…" : "CONNECTING…", W / 2, 192);
    } else if (this.joinError) {
      ctx.fillStyle = C.lred;
      ctx.fillText(this.joinError, W / 2, 192);
    }
    ctx.fillStyle = C.gray;
    ctx.font = font(11);
    ctx.fillText("Paste works too: the code or a whole invite link.", W / 2, 211);

    // Public rooms: anyone's listed room, one click or ↓ and Enter away.
    this.joinBoxes = [];
    ctx.fillStyle = C.yellow;
    ctx.font = font(11, true);
    ctx.fillText("— OR PICK A PUBLIC ROOM —", W / 2, 232);
    const rooms = this.publicRooms;
    const shown = Math.min(rooms.length, JOIN_ROWS);

    for (let i = 0; i < shown; i++) {
      const r = rooms[i];
      const y = 249 + i * 15;
      const sel = this.joinPick === i && !this.net;
      if (sel) {
        ctx.fillStyle = MODERN ? "#e2dfd9" : "#1a1a1a";
        ctx.fillRect(140, y - 2, 360, 15);
      }
      ctx.textAlign = "left";
      ctx.font = font(12, true);
      ctx.fillStyle = sel ? C.yellow : C.lcyan;
      ctx.fillText((sel ? "> " : "  ") + r.code, 146, y);
      ctx.font = font(11);
      ctx.fillStyle = C.white;
      let who = (r.name ? r.name + " · " : "") + r.humans + "/" + MAX_TANKS;
      who += r.cpu ? " · " + r.cpu + " cpu " + DIFF_LABELS[r.diff].toLowerCase() : " players";
      if (r.bot) {
        who = "bot room · you + " + r.cpu + " cpu " + DIFF_LABELS[r.diff].toLowerCase();
        ctx.fillStyle = C.gray;
      }
      ctx.fillText(who, 226, y + 1);
      ctx.textAlign = "right";
      ctx.font = font(11, true);
      ctx.fillStyle = C.lgreen;
      ctx.fillText(r.bot ? "OPEN" : "JOIN", 494, y + 1);
      ctx.textAlign = "center";
      this.joinBoxes.push({ i: i, x: 140, y: y - 2, w: 360, h: 15 });
    }
    // How many of those rows are people, and whether the list is reachable at all.
    let status = this.realRooms ? "" : "No player rooms open right now. Open a bot room and you're listed.";
    if (this.browseState === "connecting") status = "Looking for player rooms…";
    else if (this.browseState === "down") status = "Room list unreachable. Bot rooms and codes still work.";
    else if (this.realRooms > JOIN_ROWS - 1) status = "+" + (this.realRooms - (JOIN_ROWS - 1)) + " more player rooms on the front page";
    if (status) {
      ctx.fillStyle = this.browseState === "down" ? C.lred : C.dgray;
      ctx.font = font(10);
      ctx.fillText(status, W / 2, 249 + shown * 15 + 2);
    }
    ctx.fillStyle = C.white;
    ctx.font = font(12);
    ctx.fillText("ENTER  join     ↑ ↓  public rooms     ESC  back", W / 2, 330);
  };

  Game.prototype.drawNetDown = function (ctx) {
    this.drawMenuPanel(ctx);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = C.lred;
    ctx.font = font(22, true);
    ctx.fillText(this.netDownWhy || "CONNECTION LOST", W / 2, 160);
    ctx.fillStyle = C.gray;
    ctx.font = font(12);
    ctx.fillText("The series ends here.", W / 2, 196);
    ctx.fillStyle = C.white;
    ctx.font = font(13);
    ctx.fillText("ENTER  back to title", W / 2, 260);
  };

  /** Shot clock and sync state, top-right of the field. */
  Game.prototype.drawNetStatus = function (ctx) {
    let text = "";
    let color = C.gray;
    const cur = this.current();
    if (this.mode === "aim" && cur && cur.human && !this.ai) {
      const secs = Math.max(0, Math.ceil(this.clock));
      const mine = this.isLocal(cur);
      text = (mine ? "YOUR SHOT " : cur.name + " AIMING ") + "0:" + (secs < 10 ? "0" : "") + secs;
      color = secs <= 10 && Math.floor(this.time * 4) % 2 ? C.lred : cur.color;
    } else if (this.mode === "netwait" && this.waitT > 1.5) {
      text = "WAITING FOR HOST…";
    }
    if (!text) return;
    ctx.font = font(11);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(text, W - 6, PLAY_TOP + 9);
  };

  function stockLabel(roster, id) {
    if (!roster) return "0";
    if (id === "shield") return String(roster.shields);
    if (id === "guide") return String(roster.guidance);
    return String(roster.ammo[weaponIndex(id)] || 0);
  }

  Game.prototype.drawCallouts = function (ctx) {
    ctx.font = font(12, true);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < this.callouts.length; i++) {
      const c = this.callouts[i];
      const at = this.fieldToScreen(c.x, c.y);
      ctx.globalAlpha = 1 - c.t / c.life;
      if (MODERN) {
        ctx.strokeStyle = PAPER;
        ctx.lineWidth = 3;
        ctx.lineJoin = "round";
        ctx.strokeText(c.text, at.x, at.y);
      }
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, at.x, at.y);
    }
    ctx.globalAlpha = 1;
  };

  Game.prototype.draw = function () {
    const ctx = this.ctx;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.clearRect(0, 0, W, H);

    if (MENU_MODES[this.mode]) {
      if (this.mode === "title") this.drawTitle(ctx);
      else if (this.mode === "setup") this.drawSetup(ctx);
      else if (this.mode === "lobby") this.drawLobby(ctx);
      else if (this.mode === "join") this.drawJoin(ctx);
      else this.drawNetDown(ctx);
      this.drawHud(ctx);
      this.drawChat(ctx, H - 2, 3);
      return;
    }

    if (this.mode === "handoff") {
      this.drawHandoff(ctx);
      return;
    }

    if (this.mode === "shop") {
      this.drawShop(ctx);
      this.drawChat(ctx, H - 2, 2);
      return;
    }

    const sx = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const sy = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, PLAY_TOP, W, H - PLAY_TOP - FOOT);
    ctx.clip();
    ctx.translate(sx, sy);
    this.drawSky(ctx);
    // A great shot pushes the flat picture in toward the hit (3D moves its camera instead).
    if (this.punch > 0 && this.cheer && !this.view3d) {
      const z = 1 + 0.07 * this.punch * this.punch;
      ctx.translate(this.cheer.x, this.cheer.y);
      ctx.scale(z, z);
      ctx.translate(-this.cheer.x, -this.cheer.y);
    }
    // In 3D the hill and everything on it is one picture; labels and the aim
    // guide are still drawn flat, on top.
    const flat = !this.drawField3D(ctx, H - PLAY_TOP - FOOT, false);
    if (flat) {
      this.drawTerrain(ctx);
      this.drawCrates(ctx);
    }
    this.drawTanks(ctx);
    this.drawAimGuide(ctx);
    if (flat) {
      this.drawShots(ctx);
      this.drawExplosions(ctx);
      this.drawParticles(ctx);
    }
    this.drawCallouts(ctx);
    this.drawQuip(ctx);
    this.drawCheerMark(ctx);
    ctx.restore();
    // The share card's photo: playfield only, before the HUD and banners.
    if (this.captureNext) {
      this.captureNext = false;
      this.grabFrame();
    }

    this.drawHud(ctx);
    this.drawWeaponBar(ctx);
    if (this.net) this.drawNetStatus(ctx);
    this.drawBanner(ctx);
    this.drawCheer(ctx);
    if (this.mode === "victory") this.drawVictory(ctx);
    this.drawChat(ctx, H - FOOT - 2, 5);
  };

  /** A short quip floating above the tank that spoke (2D or 3D). */
  Game.prototype.drawQuip = function (ctx) {
    const q = this.quip;
    if (!q || !q.tank) return;
    const at = this.fieldToScreen(q.tank.x, q.tank.y - 28);
    const alpha = Math.min(1, q.t / 0.1) * Math.min(1, (q.life - q.t) / 0.35);
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = font(10, true);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const tw = Math.ceil(ctx.measureText(q.text).width) + 10;
    const bx = clamp(Math.round(at.x - tw / 2), 6, W - tw - 6);
    const by = clamp(Math.round(at.y - 9), PLAY_TOP + 4, H - FOOT - 20);
    if (MODERN) {
      roundPath(ctx, bx, by, tw, 16, 3);
      ctx.fillStyle = PAPER;
      ctx.fill();
      ctx.strokeStyle = C.black;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = q.color;
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.78)";
      ctx.fillRect(bx, by, tw, 16);
      ctx.strokeStyle = q.color;
      ctx.strokeRect(bx + 0.5, by + 0.5, tw - 1, 15);
      ctx.fillStyle = C.white;
    }
    ctx.fillText(q.text, bx + tw / 2, by + 8.5);
    ctx.restore();
  };

  /** Rings and rays thrown out from the point of a great shot. */
  Game.prototype.drawCheerMark = function (ctx) {
    const c = this.cheer;
    if (!c || c.own || c.t > 0.7) return;
    const at = this.fieldToScreen(c.x, c.y);
    const k = c.t / 0.7;
    const out = 1 - (1 - k) * (1 - k);
    const reach = 26 + c.tier * 16;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = MODERN ? C.black : C.white;
    ctx.lineWidth = MODERN ? 1.2 : 2;
    for (let i = 0; i < 2; i++) {
      const r = reach * out * (1 - i * 0.35);
      ctx.beginPath();
      ctx.arc(at.x, at.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    const rays = 6 + c.tier * 2;
    ctx.strokeStyle = MODERN ? C.yellow : c.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + 0.3;
      const r0 = reach * (0.35 + out * 0.75);
      const r1 = r0 + reach * 0.45 * (1 - k);
      ctx.moveTo(at.x + Math.cos(a) * r0, at.y + Math.sin(a) * r0);
      ctx.lineTo(at.x + Math.cos(a) * r1, at.y + Math.sin(a) * r1);
    }
    ctx.stroke();
    ctx.restore();
  };

  /** The headline for a great shot: slams in, holds, fades. Small ones pop up over the hit. */
  Game.prototype.drawCheer = function (ctx) {
    const c = this.cheer;
    if (!c) return;
    const big = c.tier >= 2;
    const slam = REDUCE_MOTION ? 1 : Math.min(1, c.t / 0.16);
    const left = c.life - c.t;
    const alpha = Math.min(1, left / 0.3) * Math.min(1, c.t / 0.05);
    let scale = 1 + (1 - slam) * (1 - slam) * (big ? 1.8 : 0.8);
    // A little bounce after it lands.
    if (slam >= 1 && !REDUCE_MOTION) scale += Math.sin((c.t - 0.16) * 30) * 0.05 * Math.exp(-(c.t - 0.16) * 9);
    let x = W / 2;
    let y = PLAY_TOP + 84;
    if (!big) {
      const at = this.fieldToScreen(c.x, c.y);
      x = clamp(at.x, 70, W - 70);
      y = clamp(at.y - 46, PLAY_TOP + 40, H - FOOT - 20);
    }
    const size = big ? 26 + Math.min(4, c.tier) * 2 : 15;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, PLAY_TOP, W, H - PLAY_TOP - FOOT);
    ctx.clip();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;

    if (big && !c.own) {
      // A slow fan of rays behind the words.
      const spin = REDUCE_MOTION ? 0 : c.t * 0.5;
      ctx.fillStyle = MODERN ? C.yellow : c.color;
      ctx.globalAlpha = alpha * (MODERN ? 0.16 : 0.22) * Math.min(1, c.t / 0.25);
      const fan = 12;
      const len = 150 + c.tier * 14;
      for (let i = 0; i < fan; i++) {
        const a = (i / fan) * Math.PI * 2 + spin;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a - 0.09) * len, Math.sin(a - 0.09) * len * 0.55);
        ctx.lineTo(Math.cos(a + 0.09) * len, Math.sin(a + 0.09) * len * 0.55);
        ctx.fill();
      }
      ctx.globalAlpha = alpha;
    }

    ctx.scale(scale, scale);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(size, true);
    if (MODERN) {
      const w = ctx.measureText(c.text).width + 28;
      const h = size + 14;
      roundPath(ctx, -w / 2, -h / 2 + 3, w, h, 7);
      ctx.fillStyle = c.own ? C.lred : C.yellow;
      ctx.fill();
      roundPath(ctx, -w / 2, -h / 2, w, h, 7);
      ctx.fillStyle = C.black;
      ctx.fill();
      ctx.fillStyle = PAPER;
      ctx.fillText(c.text, 0, 1);
    } else {
      const blink = Math.floor(c.t * 12) % 3;
      ctx.fillStyle = C.black;
      ctx.fillText(c.text, 3, 3);
      ctx.fillStyle = c.own ? C.lred : blink === 0 ? C.white : blink === 1 ? C.yellow : c.color;
      ctx.fillText(c.text, 0, 0);
    }
    if (big) {
      const line = c.own ? c.who + " TAKES THEMSELVES OUT" : "— " + c.who + " —";
      ctx.font = font(12, true);
      const sy = size / 2 + 16;
      if (MODERN) {
        ctx.strokeStyle = PAPER;
        ctx.lineWidth = 3;
        ctx.lineJoin = "round";
        ctx.strokeText(line, 0, sy);
      } else {
        ctx.fillStyle = C.black;
        ctx.fillText(line, 1, sy + 1);
      }
      ctx.fillStyle = c.color;
      ctx.fillText(line, 0, sy);
    }
    ctx.restore();
  };

  // ---------------------------------------------------------------------------
  // 2D / 3D. The 3D view (js/view3d.js) is another way of drawing the same
  // field: the game still plays out on a flat plane, and anything that reads a
  // screen position (labels, the aim guide, the pointer) converts through the
  // two helpers below.
  // ---------------------------------------------------------------------------
  const VIEW_KEY = "tankwars-view";
  const REDUCE_MOTION = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  // A finger, not a mouse: no keyboard to type on the canvas with.
  const COARSE = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);

  Game.prototype.setView = function (on) {
    on = !!(on && window.TankView3D && window.TankView3D.supported);
    if (on === this.view3d) return;
    this.view3d = on;
    if (on) {
      if (!this.v3) this.v3 = window.TankView3D.create({ W: W, H: H });
      this.v3.enter(!REDUCE_MOTION && !this.demo);
    }
    if (this.onViewChange) this.onViewChange(on);
  };

  /** Draws the hill in 3D over the sky. False when the flat drawing should be used instead. */
  Game.prototype.drawField3D = function (ctx, fieldH, backdrop) {
    this.in3d = false;
    if (!this.view3d || !this.v3) return false;
    let focusX = W / 2;
    let focusY = PLAY_TOP + fieldH * 0.5;
    if (this.shots.length) {
      focusX = this.shots[0].x;
      focusY = this.shots[0].y;
    } else if (this.mode === "aim" && this.current()) {
      focusX = this.current().x;
      focusY = this.current().y;
    }
    const typing = this.mode === "join" || this.mode === "setup";
    const pic = this.v3.render(this, {
      modern: MODERN,
      scale: this.scale,
      top: PLAY_TOP,
      h: fieldH,
      backdrop: backdrop,
      pal: C,
      paper: PAPER,
      charcoal: CHARCOAL,
      dust: DUST_2026,
      time: this.time,
      focusX: clamp(focusX, 0, W),
      focusY: focusY,
      turn: typing ? 0 : (held("e") ? 1 : 0) - (held("q") ? 1 : 0),
      reduceMotion: REDUCE_MOTION,
    });
    if (!pic) return false;
    ctx.drawImage(pic, 0, PLAY_TOP, W, fieldH);
    this.in3d = !backdrop;
    return true;
  };

  /** Where a point on the field is drawn. */
  Game.prototype.fieldToScreen = function (x, y) {
    return this.in3d ? this.v3.project(x, y, 0) : { x: x, y: y };
  };

  /** The point on the field under a screen position. */
  Game.prototype.screenToField = function (p) {
    return this.in3d ? this.v3.unproject(p.x, p.y) : p;
  };

  // ---------------------------------------------------------------------------
  // 1990 / 2026
  // ---------------------------------------------------------------------------
  /** Palettes, fonts, sounds and canvas resolution for an era; what's on screen is recolored. */
  Game.prototype.setEra = function (era) {
    MODERN = era === "2026";
    Object.assign(C, MODERN ? PALETTE_2026 : VGA);
    // Tanks keep their color number (number 0 is cyan in 1990 and orange in
    // 2026), and so does anything drawn in a tank's color. Everything else
    // follows its palette name.
    function recolor(list, fields) {
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        for (let f = 0; f < fields.length; f++) {
          const v = list[i][fields[f]];
          if (v) list[i][fields[f]] = tint(v);
        }
      }
    }
    function byHue(list) {
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        list[i].color = hueColor(list[i].hue);
        list[i].dim = hueDim(list[i].hue);
      }
    }
    byHue(this.tanks);
    byHue(this.roster);
    for (let i = 0; i < this.tanks.length; i++) {
      const bits = this.tanks[i].bits || [];
      for (let b = 0; b < bits.length; b++) bits[b].c = bits[b].own ? this.tanks[i].color : tint(bits[b].c);
    }
    for (let i = 0; i < this.roundLines.length; i++) {
      const line = this.roundLines[i];
      const r = this.roster && this.roster[line.id];
      line.color = r ? r.color : tint(line.color);
    }
    recolor(this.callouts, ["color"]);
    if (this.cheer) this.cheer.color = this.cheer.hue >= 0 ? hueColor(this.cheer.hue) : tint(this.cheer.color);
    recolor(this.particles, ["c"]);
    recolor(this.stars, ["c"]);
    this.paperSky = null;
    this.retroSky = null;
    this.terrainDirty = true;
    if (this.v3) this.v3.invalidate();
    // The canvas draws every frame, so 2026 text switches over once the fonts arrive.
    if (MODERN && document.fonts && document.fonts.load) {
      document.fonts.load(font(12));
      document.fonts.load(font(12, true));
      document.fonts.load(font(24, true));
    }
    this.resize();
  };

  /** 2026 renders at about the screen's own resolution, in half steps up to 3x. */
  Game.prototype.resize = function () {
    let s = 1;
    if (MODERN) {
      const shown = this.canvas.getBoundingClientRect().width || W;
      s = clamp(Math.round(((shown * (window.devicePixelRatio || 1)) / W) * 2) / 2, 1, 3);
    }
    if (s !== this.scale || this.canvas.width !== W * s) {
      this.scale = s;
      this.canvas.width = W * s;
      this.canvas.height = H * s;
      this.paperSky = null;
      this.terrainDirty = true;
    }
    this.ctx.imageSmoothingEnabled = MODERN;
  };

  // ---------------------------------------------------------------------------
  // Sharing — when a series ends: a 1200x675 card built from a photo of the
  // last hill's final blow, and a dialog to send it somewhere.
  // ---------------------------------------------------------------------------
  const CARD_W = 1200;
  const CARD_H = 675;

  /** The front page, which is what a stranger should land on. */
  function siteUrl() {
    if (location.protocol !== "http:" && location.protocol !== "https:") return "";
    return location.origin + location.pathname.replace(/[^/]*$/, "");
  }

  function listNames(names) {
    if (names.length < 2) return names.join("");
    return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
  }

  Game.prototype.grabFrame = function () {
    if (this.demo) return;
    if (!this.finalFrame) this.finalFrame = document.createElement("canvas");
    if (this.finalFrame.width !== this.canvas.width) {
      this.finalFrame.width = this.canvas.width;
      this.finalFrame.height = this.canvas.height;
    }
    this.finalFrame.getContext("2d").drawImage(this.canvas, 0, 0);
    this.finalFrameRound = this.round;
  };

  Game.prototype.queueShare = function () {
    if (this.demo) return;
    // No final blow caught on this hill: use the aftermath instead.
    if (this.finalFrameRound !== this.round) this.grabFrame();
    this.shareT = 1.3;
  };

  /** Result, score, and the words to post, told from this screen's player. */
  Game.prototype.shareInfo = function () {
    if (this.daily && this.daily.result) return this.dailyShareInfo();
    const roster = this.roster;
    const rows = roster.slice().sort(function (a, b) {
      return b.wins - a.wins || (b.kills || 0) - (a.kills || 0) || a.id - b.id;
    });
    const champ = seriesChamp(roster);
    let me = null;
    if (this.net) me = roster[this.net.seat] || null;
    else if (this.playMode === "cpu") me = roster[0];
    const score = rows
      .map(function (r) {
        return r.wins;
      })
      .join("-");
    let mode = "HOTSEAT · " + roster.length + " PLAYERS";
    if (this.net) mode = "ONLINE · " + roster.length + " TANKS";
    else if (this.playMode === "cpu") mode = "1P VS CPU · " + DIFF_LABELS[this.difficulty];
    let headline = champ ? champ.name + " TAKES THE SERIES" : "SERIES DRAWN";
    let text;
    if (!champ) {
      text = "A drawn series of One Hill, " + score + ". Nobody could read the wind.";
    } else if (me && champ.id === me.id) {
      headline = "YOU TAKE THE SERIES";
      const foes = roster
        .filter(function (r) {
          return r.id !== me.id;
        })
        .map(function (r) {
          return r.name;
        });
      const kills = me.kills || 0;
      let tally = kills + (kills === 1 ? " kill" : " kills");
      if (me.dmg) tally += ", " + me.dmg + " damage";
      text =
        "I won a One Hill series " + score + " against " + listNames(foes) + ": " + tally + ". Think you can read the wind?";
    } else if (me) {
      text = champ.name + " beat me " + score + " in One Hill. I want a rematch.";
    } else {
      text = champ.name + " won a " + roster.length + "-player hotseat series of One Hill, " + score + ".";
    }
    return {
      rows: rows,
      me: me,
      score: score,
      mode: mode,
      headline: headline,
      text: text,
      alt: "One Hill result card: " + headline + ", " + score + ", " + mode + ", over the final shot of the series.",
    };
  };

  /** The Daily Hill result: a row of marks people can paste anywhere. */
  Game.prototype.dailyShareInfo = function () {
    const d = this.daily;
    const rec = d.result;
    const roster = this.roster;
    const verdict = dailyVerdict(rec);
    const grid = rec.marks
      .split("")
      .map(function (m) {
        return MARK_EMOJI[m];
      })
      .join("");
    const streak = DailyStore.liveStreak(d.stats, d.day);
    let line = verdict.charAt(0) + verdict.slice(1).toLowerCase();
    if (rec.won && streak > 1) line += " · streak " + streak;
    const base = siteUrl();
    return {
      rows: roster.slice(),
      me: roster[0],
      score: "",
      marks: rec.marks,
      mode: "DAILY HILL #" + d.day,
      tab: "DAILY HILL",
      headline: verdict,
      text: "One Hill · Daily Hill #" + d.day + "\n" + grid + "\n" + line,
      url: base ? base + "play.html?mode=daily" : "",
      file: "one-hill-daily-" + d.day + ".png",
      alt: "One Hill Daily Hill #" + d.day + " result card: " + verdict + ".",
    };
  };

  function wrapLines(ctx, text, maxW) {
    const words = text.split(" ");
    const lines = [];
    let line = "";
    for (let i = 0; i < words.length; i++) {
      const next = line ? line + " " + words[i] : words[i];
      if (line && ctx.measureText(next).width > maxW) {
        lines.push(line);
        line = words[i];
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  function renderShareCard(frame, info, url) {
    const c = document.createElement("canvas");
    c.width = CARD_W;
    c.height = CARD_H;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = MODERN;
    ctx.fillStyle = C.black;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // The battlefield (playfield only, no HUD) blown up with hard pixels.
    const bar = 64;
    if (frame) {
      const k = frame.width / W;
      ctx.drawImage(frame, 0, PLAY_TOP * k, W * k, (H - PLAY_TOP - FOOT) * k, 0, bar, CARD_W, CARD_H - bar);
    }
    // Scanlines belong to the CRT; 2026 skips them.
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    if (!MODERN) for (let y = bar; y < CARD_H; y += 3) ctx.fillRect(0, y, CARD_W, 1);

    if (MODERN) {
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, CARD_W, bar);
      ctx.fillStyle = C.black;
      ctx.fillRect(0, bar - 2, CARD_W, 2);
    } else {
      ctx.fillStyle = C.blue;
      ctx.fillRect(0, 0, CARD_W, bar);
      ctx.fillStyle = C.white;
      ctx.fillRect(0, bar - 8, CARD_W, 2);
      ctx.fillRect(0, bar - 4, CARD_W, 2);
    }
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.font = font(36, true);
    ctx.fillStyle = C.yellow;
    ctx.fillText("ONE HILL", 30, 28);
    ctx.textAlign = "right";
    ctx.font = font(22, true);
    ctx.fillStyle = C.lcyan;
    ctx.fillText(info.mode, CARD_W - 30, 29);

    // Result window, text-mode style.
    const x = 40;
    const y = 104;
    const w = 580;
    ctx.font = font(42, true);
    const head = wrapLines(ctx, info.headline, w - 72);
    const h = 70 + head.length * 46 + 70 + 34 + info.rows.length * 34 + 22;
    ctx.font = font(20, true);
    ctx.textAlign = "center";
    const title = " " + (info.tab || "SERIES OVER") + " ";
    if (MODERN) {
      panel(ctx, x, y, w, h, 14);
      // A black label tab with a status LED, like the front page's windows.
      ctx.font = font(16, true);
      const tab = ctx.measureText(title.trim()).width + 44;
      roundPath(ctx, x + w / 2 - tab / 2, y + 12, tab, 26, 4);
      ctx.fillStyle = C.black;
      ctx.fill();
      ctx.fillStyle = C.yellow;
      ctx.beginPath();
      ctx.arc(x + w / 2 - tab / 2 + 14, y + 25, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PAPER;
      ctx.fillText(title.trim(), x + w / 2 + 8, y + 26);
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(x + 14, y + 14, w, h);
      ctx.fillStyle = C.blue;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = C.white;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 11, y + 11, w - 22, h - 22);
      ctx.strokeRect(x + 17, y + 17, w - 34, h - 34);
      const tw = ctx.measureText(title).width;
      ctx.fillStyle = C.blue;
      ctx.fillRect(x + w / 2 - tw / 2, y + 4, tw, 22);
      ctx.fillStyle = C.white;
      ctx.fillText(title, x + w / 2, y + 15);
    }

    let cy = y + 62;
    ctx.textAlign = "left";
    ctx.font = font(42, true);
    ctx.fillStyle = C.yellow;
    for (let i = 0; i < head.length; i++) {
      ctx.fillText(head[i], x + 36, cy);
      cy += 46;
    }
    if (info.marks) {
      const size = info.marks.length > 12 ? 24 : 36;
      const n = info.marks.length;
      const span = n * size + (n - 1) * Math.round(size / 3);
      drawMarks(ctx, info.marks, x + 36 + span / 2, cy + 12, size);
    } else {
      ctx.font = font(56, true);
      ctx.fillStyle = C.white;
      ctx.fillText(info.score, x + 36, cy + 12);
    }
    cy += 70;

    const cols = [
      { label: "HILLS", key: "wins", right: x + 300 },
      { label: "KILLS", key: "kills", right: x + 380 },
      { label: "DMG", key: "dmg", right: x + 456 },
      { label: "SHOTS", key: "shots", right: x + 544 },
    ];
    ctx.font = font(18, true);
    ctx.fillStyle = C.gray;
    ctx.fillText("TANK", x + 36, cy);
    ctx.textAlign = "right";
    for (let i = 0; i < cols.length; i++) ctx.fillText(cols[i].label, cols[i].right, cy);
    cy += 34;
    ctx.font = font(24, true);
    for (let i = 0; i < info.rows.length; i++) {
      const r = info.rows[i];
      const mine = info.me && r.id === info.me.id;
      if (mine) {
        ctx.fillStyle = C.cyan;
        ctx.fillRect(x + 26, cy - 15, w - 52, 30);
      }
      ctx.textAlign = "left";
      ctx.fillStyle = mine ? C.black : r.color;
      ctx.fillText(r.name + (mine ? " (YOU)" : ""), x + 36, cy);
      ctx.textAlign = "right";
      ctx.fillStyle = mine ? C.black : C.white;
      for (let k = 0; k < cols.length; k++) ctx.fillText(String(r[cols[k].key] || 0), cols[k].right, cy);
      cy += 34;
    }

    const tagline = "ONE HILL · A TANK WARS TRIBUTE";
    const where = url ? "PLAY FREE AT " + url.replace(/^https?:\/\//, "").replace(/\/$/, "") : tagline;
    ctx.font = font(22, true);
    ctx.textAlign = "right";
    const ww = ctx.measureText(where).width;
    ctx.fillStyle = "rgba(0,0,0,0.78)";
    ctx.fillRect(CARD_W - ww - 56, CARD_H - 58, ww + 32, 38);
    ctx.fillStyle = C.yellow;
    ctx.fillText(where, CARD_W - 40, CARD_H - 38);
    return c;
  }

  const Share = {
    dialog: null,
    game: null,
    blob: null,
    file: null,
    imgUrl: "",
    text: "",
    url: "",

    isOpen: function () {
      return !!(this.dialog && this.dialog.open);
    },

    build: function () {
      const self = this;
      const d = document.createElement("dialog");
      d.className = "share";
      d.setAttribute("aria-labelledby", "share-title");
      d.innerHTML =
        '<p class="share-title" id="share-title" tabindex="-1">SERIES OVER</p>' +
        '<img class="share-card" width="1200" height="675" alt="" />' +
        '<p class="share-text"></p>' +
        '<div class="share-row">' +
        '<button type="button" data-act="native" hidden>SHARE…</button>' +
        '<button type="button" data-act="save">SAVE IMAGE</button>' +
        '<button type="button" data-act="copy">COPY IMAGE</button>' +
        '<button type="button" data-act="copytext" hidden>COPY TEXT</button>' +
        "</div>" +
        '<p class="share-links">POST TO' +
        ' <a data-net="x" target="_blank" rel="noopener">X</a>' +
        ' <a data-net="facebook" target="_blank" rel="noopener">FACEBOOK</a>' +
        ' <a data-net="whatsapp" target="_blank" rel="noopener">WHATSAPP</a>' +
        ' <a data-net="reddit" target="_blank" rel="noopener">REDDIT</a></p>' +
        '<p class="share-tip">Links can\'t carry the picture. Save or copy it first, then attach it to your post.</p>' +
        '<p class="share-note" role="status"></p>' +
        '<div class="share-row share-foot">' +
        '<button type="button" data-act="rematch">REMATCH</button>' +
        '<button type="button" data-act="close">CLOSE</button>' +
        "</div>";
      document.body.appendChild(d);
      d.addEventListener("click", function (e) {
        const b = e.target.closest("[data-act]");
        if (b) self.act(b.dataset.act);
        const net = e.target.closest("[data-net]");
        if (net) self.track(net.dataset.net);
      });
      d.addEventListener("close", function () {
        flushTaps();
        if (self.game) self.game.canvas.focus();
      });
      this.dialog = d;
    },

    note: function (text) {
      this.dialog.querySelector(".share-note").textContent = text;
    },

    /** One share action (a button that worked, or a link to a network) for analytics. */
    track: function (method) {
      track("share", { method: method, content_type: this.kind, item_id: this.itemId });
    },

    open: function (game) {
      if (!window.HTMLDialogElement) return;
      if (!this.dialog) this.build();
      const self = this;
      const d = this.dialog;
      const info = game.shareInfo();
      const url = info.url !== undefined ? info.url : siteUrl();
      const full = url ? info.text + (info.marks ? "\n" : " ") + url : info.text;
      game.shareT = 0;
      flushTaps();
      this.game = game;
      this.text = info.text;
      this.full = full;
      this.url = url;
      this.fileName = info.file || "one-hill-series.png";
      this.kind = info.marks ? "daily" : "series";
      this.itemId = info.marks ? "daily-" + game.daily.day : this.kind;
      d.querySelector(".share-title").textContent = info.tab || "SERIES OVER";
      this.blob = null;
      this.file = null;
      this.note("");
      d.querySelector(".share-text").textContent = full;
      const img = d.querySelector(".share-card");
      img.alt = info.alt;
      d.querySelector('[data-act="native"]').hidden = true;
      d.querySelector('[data-act="copy"]').hidden = !(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem);
      d.querySelector('[data-act="rematch"]').hidden = game.isGuest() || !!game.daily;
      d.querySelector('[data-act="copytext"]').hidden = !(info.marks && navigator.clipboard && navigator.clipboard.writeText);
      const enc = encodeURIComponent;
      const links = {
        x: "https://twitter.com/intent/tweet?text=" + enc(info.text) + (url ? "&url=" + enc(url) : ""),
        facebook: url ? "https://www.facebook.com/sharer/sharer.php?u=" + enc(url) : "",
        whatsapp: "https://wa.me/?text=" + enc(full),
        reddit: url ? "https://www.reddit.com/submit?url=" + enc(url) + "&title=" + enc(info.text) : "",
      };
      const anchors = d.querySelectorAll("[data-net]");
      for (let i = 0; i < anchors.length; i++) {
        const href = links[anchors[i].dataset.net];
        anchors[i].hidden = !href;
        if (href) anchors[i].href = href;
      }
      renderShareCard(game.finalFrame, info, siteUrl()).toBlob(function (blob) {
        if (!blob) return;
        self.blob = blob;
        if (self.imgUrl) URL.revokeObjectURL(self.imgUrl);
        self.imgUrl = URL.createObjectURL(blob);
        img.src = self.imgUrl;
        try {
          self.file = new File([blob], self.fileName, { type: "image/png" });
        } catch (e) {
          self.file = null;
        }
        // Phones (and some desktops) can hand the picture itself to any app.
        const native = !!(self.file && navigator.canShare && navigator.canShare({ files: [self.file] }));
        d.querySelector('[data-act="native"]').hidden = !native;
        d.querySelector(".share-tip").hidden = native;
      }, "image/png");
      if (!d.open) d.showModal();
      d.querySelector(".share-title").focus();
    },

    act: function (what) {
      const self = this;
      if (what === "close") {
        this.dialog.close();
        return;
      }
      if (what === "rematch") {
        this.dialog.close();
        this.game.leaveVictory();
        return;
      }
      if (what === "copytext") {
        navigator.clipboard.writeText(this.full).then(
          function () {
            self.note("COPIED. PASTE IT ANYWHERE.");
            self.track("copy_text");
          },
          function () {
            self.note("COPY BLOCKED. SELECT THE TEXT ABOVE INSTEAD.");
          }
        );
        return;
      }
      if (!this.blob) {
        this.note("STILL DEVELOPING THE PHOTO…");
        return;
      }
      if (what === "native") {
        navigator.share({ files: [this.file], title: "One Hill", text: this.full }).then(
          function () {
            self.note("SHARED. GOOD SHOOTING.");
            self.track("native");
          },
          function (err) {
            if (!err || err.name !== "AbortError") self.note("SHARING FAILED. SAVE THE IMAGE INSTEAD.");
          }
        );
      } else if (what === "save") {
        const a = document.createElement("a");
        a.href = this.imgUrl;
        a.download = this.fileName;
        this.dialog.appendChild(a);
        a.click();
        a.remove();
        this.note("SAVED AS " + this.fileName);
        this.track("save_image");
      } else if (what === "copy") {
        navigator.clipboard.write([new ClipboardItem({ "image/png": this.blob })]).then(
          function () {
            self.note("IMAGE COPIED. PASTE IT INTO YOUR POST.");
            self.track("copy_image");
          },
          function () {
            self.note("COPY BLOCKED. SAVE THE IMAGE INSTEAD.");
          }
        );
      }
    },
  };

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("game");
  const game = new Game(canvas);

  // Room chat box, under the screen. Shown only while in an online room.
  const chatForm = document.getElementById("chat");
  const chatInput = chatForm && chatForm.querySelector("input");
  if (chatForm) {
    chatForm.addEventListener("submit", function (e) {
      e.preventDefault();
      game.chatSay(chatInput.value);
      chatInput.value = "";
      // On a keyboard, hand the keys straight back to the game. On a phone,
      // keep the box so a conversation doesn't mean re-opening the keyboard.
      if (!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches)) canvas.focus();
    });
    chatInput.addEventListener("focus", function () {
      game.chatOpen = true;
    });
    chatInput.addEventListener("blur", function () {
      game.chatOpen = false;
    });
  }
  // Name entry on a phone. The canvas can't raise a keyboard, so tapping a name
  // box focuses this unseen text box and the name screen shows what it holds.
  const nameEntry = document.getElementById("tank-name");
  if (nameEntry) {
    game.askName = function (value) {
      nameEntry.value = value;
      nameEntry.focus();
    };
    nameEntry.addEventListener("input", function () {
      if (game.mode === "setup") game.setupName(game.setup.row, nameEntry.value);
    });
    nameEntry.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        canvas.focus();
      }
    });
    nameEntry.addEventListener("focus", function () {
      game.nameFocus = true;
    });
    nameEntry.addEventListener("blur", function () {
      game.nameFocus = false;
    });
  }

  function syncChatBox() {
    if (nameEntry && document.activeElement === nameEntry && game.mode !== "setup") canvas.focus();
    if (!chatForm) return;
    const net = game.net;
    const on = !!(net && (net.host ? net.code : net.seat >= 0));
    if (on === !chatForm.hidden) return;
    chatForm.hidden = !on;
    document.documentElement.classList.toggle("chat-on", on);
    if (!on && document.activeElement === chatInput) canvas.focus();
    game.resize();
  }

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", function () {
    for (const k in keys) keys[k] = false;
  });

  function canvasPoint(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * W,
      y: ((e.clientY - r.top) / r.height) * H,
    };
  }

  Game.prototype.onPointerDown = function (p, e) {
    this.pointer.down = true;
    this.pointer.dragged = false;
    this.pointer.sx = p.x;
    this.pointer.sy = p.y;
    this.pointer.x = p.x;
    this.pointer.y = p.y;
    this.pointer.aim = false;
    if (e && canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {
        /* ignore */
      }
    }
    if (this.mode === "aim") {
      const tank = this.current();
      if (this.isLocal(tank) && p.y < H - FOOT && p.y > HUD) {
        this.pointer.aim = true;
        this.pointer.power = tank.power;
      }
    }
  };

  Game.prototype.onPointerMove = function (p) {
    if (!this.pointer.down) return;
    const dx = p.x - this.pointer.sx;
    const dy = p.y - this.pointer.sy;
    if (dx * dx + dy * dy > 64) this.pointer.dragged = true;
    this.pointer.x = p.x;
    this.pointer.y = p.y;
    if (!this.pointer.aim || this.mode !== "aim") return;
    const tank = this.current();
    if (!this.isLocal(tank)) return;
    const prevA = Math.round(tank.angle);
    const prevP = Math.round(tank.power);
    const pivotY = tank.y - 8;
    const at = this.screenToField(p);
    let ang = (Math.atan2(pivotY - at.y, at.x - tank.x) * 180) / Math.PI;
    if (ang < 0) ang = at.x < tank.x ? 180 : 0;
    tank.angle = clamp(ang, 0, 180);
    tank.power = clamp(this.pointer.power + (this.pointer.sy - p.y) * 0.55, 10, maxPowerFor(tank));
    if (Math.round(tank.angle) !== prevA || Math.round(tank.power) !== prevP) Sfx.tick();
  };

  Game.prototype.onPointerUp = function (p) {
    const dragged = this.pointer.dragged;
    const aim = this.pointer.aim;
    this.pointer.down = false;
    this.pointer.aim = false;
    if (!dragged && this.soundBox) {
      const sb = this.soundBox;
      if (p.x >= sb.x && p.x <= sb.x + sb.w && p.y >= sb.y && p.y <= sb.y + sb.h) {
        Sfx.muted = !Sfx.muted;
        Sfx.ui();
        return;
      }
    }
    if (this.mode === "title") {
      const boxes = this.titleBoxes || [];
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
          this.titleRow = b.i;
          this.nudgeTitle(1);
          return;
        }
      }
      this.startFromTitle();
      return;
    }
    if (this.mode === "setup") {
      this.setupClick(p);
      return;
    }
    if (this.mode === "lobby") {
      this.lobbyClick(p);
      return;
    }
    if (this.mode === "netdown") {
      this.toTitle();
      return;
    }
    if (this.mode === "join") {
      this.joinClick(p);
      return;
    }
    if (this.mode === "handoff") {
      this.releaseHandoff();
      return;
    }
    if (this.mode === "victory") {
      const b = this.shareBox;
      if (b && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) Share.open(this);
      else this.leaveVictory();
      return;
    }
    if (this.mode === "shop") {
      const buyer = this.roster[this.shopPlayer];
      if (!buyer || !buyer.human || this.shopCpu > 0 || (this.net && this.shopReady)) return;
      const boxes = this.shopBoxes || [];
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (p.y >= b.y - 4 && p.y <= b.y + b.h && p.x > 50 && p.x < 600) {
          this.shopCursor = b.i;
          this.tryShopBuy();
          return;
        }
      }
      return;
    }
    if (this.mode === "aim" && this.ai && !dragged && !this.isGuest()) {
      const cpu = this.current();
      if (cpu && this.fireLock <= 0) {
        cpu.angle = this.ai.angle;
        cpu.power = this.ai.power;
        cpu.weapon = this.ai.weapon;
        this.tryFire();
      }
      return;
    }
    if (this.mode === "aim" && !dragged) {
      if (p.y >= H - FOOT) {
        if (this.arcBox) {
          const ab = this.arcBox;
          if (p.x >= ab.x && p.x <= ab.x + ab.w && p.y >= ab.y && p.y <= ab.y + ab.h) {
            this.previewOn = !this.previewOn;
            this.banner = this.previewOn ? "GUIDANCE ON" : "GUIDANCE OFF";
            this.bannerT = 0.5;
            Sfx.ui();
            return;
          }
        }
        const boxes = this.weaponBoxes || [];
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i];
          if (p.x >= b.x && p.x <= b.x + b.w && p.y <= b.y + b.h + 2) {
            const tank = this.current();
            if (!this.isLocal(tank)) return;
            const w = WEAPONS[b.i];
            if (w.ammo === Infinity || tank.ammo[b.i] > 0) {
              tank.weapon = b.i;
              this.banner = w.name;
              this.bannerT = 0.45;
              Sfx.ui();
            } else {
              this.banner = "NO " + w.name;
              this.bannerT = 0.6;
              Sfx.deny();
            }
            return;
          }
        }
        return;
      }
      if (aim && this.fireLock <= 0) this.tryFire();
    }
  };

  canvas.addEventListener("pointerdown", function (e) {
    Sfx.ensure();
    canvas.focus();
    game.onPointerDown(canvasPoint(e), e);
  });
  canvas.addEventListener("pointermove", function (e) {
    game.onPointerMove(canvasPoint(e));
  });
  canvas.addEventListener("pointerup", function (e) {
    game.onPointerUp(canvasPoint(e));
  });
  canvas.addEventListener("pointercancel", function () {
    game.pointer.down = false;
    game.pointer.aim = false;
  });
  canvas.tabIndex = 0;

  // Landing-page shortcuts: ?demo (attract mode for the embedded monitor),
  // ?host (open a room straight away), ?mode=cpu|daily|hotseat|online (preselect).
  const params = new URLSearchParams(location.search);
  if (params.has("demo")) {
    game.demo = true;
    game.demoT = 0;
    game.difficulty = 2;
    Sfx.muted = true;
    document.body.classList.add("demo");
    game.startSeries();
  } else {
    canvas.focus();
    const preset = params.get("mode");
    if (preset === "cpu" || preset === "daily" || preset === "hotseat" || (preset === "online" && window.TankNet)) {
      game.playMode = preset;
    }
    if (params.has("host") && window.TankNet) {
      // ?host&public opens a room that is already on the public list.
      // ?host&public&cpu=2&diff=1 is a bot room: public, with CPU tanks already seated.
      const bots = parseInt(params.get("cpu"), 10);
      const level = parseInt(params.get("diff"), 10);
      const open = params.has("public");
      params.delete("public");
      params.delete("cpu");
      params.delete("diff");
      params.delete("host");
      const rest = params.toString();
      history.replaceState(null, "", location.pathname + (rest ? "?" + rest : ""));
      game.playMode = "online";
      game.onlineRole = "host";
      if (open && bots >= 1) {
        game.hostBotRoom(bots, level >= 0 ? level : 1);
      } else {
        if (open) game.netPublic = true;
        game.hostOnline();
      }
    }
  }

  // 1990 / 2026 (js/era.js). The page around the canvas restyles itself in CSS.
  if (window.TankEra) {
    game.setEra(window.TankEra.get());
    window.TankEra.onChange(function (era) {
      game.setEra(era);
    });
  }

  // 2D / 3D (js/view3d.js). The switch only shows where WebGL2 is available.
  // The choice is remembered and ?view=3d picks it. Attract mode on the front
  // page follows the choice (the front page has the same switch) but never sets it.
  const viewSwitch = document.querySelector(".view-switch");
  const viewPicks = document.querySelectorAll("[data-view-pick]");
  if (window.TankView3D && window.TankView3D.supported) {
    if (viewSwitch) viewSwitch.hidden = false;
    game.onViewChange = function (on) {
      for (let i = 0; i < viewPicks.length; i++) {
        viewPicks[i].setAttribute("aria-pressed", String((viewPicks[i].dataset.viewPick === "3d") === on));
      }
      try {
        if (!game.demo) localStorage.setItem(VIEW_KEY, on ? "3d" : "2d");
      } catch (e) {
        /* the switch still works for this page */
      }
    };
    for (let i = 0; i < viewPicks.length; i++) {
      viewPicks[i].addEventListener("click", function () {
        game.setView(viewPicks[i].dataset.viewPick === "3d");
        canvas.focus();
      });
    }
    let view = params.get("view");
    const pinned = view === "2d" || view === "3d";
    if (!pinned) {
      try {
        view = localStorage.getItem(VIEW_KEY);
      } catch (e) {
        view = null;
      }
    }
    game.setView(view === "3d");
    if (game.v3) game.v3.enter(false);
    // Another tab, or the front page around the attract-mode monitor, flipped the switch.
    window.addEventListener("storage", function (e) {
      if (e.key === VIEW_KEY && e.newValue && !pinned) game.setView(e.newValue === "3d");
    });
  }

  let resizing = 0;
  window.addEventListener("resize", function () {
    clearTimeout(resizing);
    resizing = setTimeout(function () {
      game.resize();
    }, 120);
  });

  // The era buttons in the menu bar hand focus back too, or Space would flip the era.
  const picks = document.querySelectorAll("[data-era-pick]");
  for (let i = 0; i < picks.length; i++) {
    picks[i].addEventListener("click", function () {
      canvas.focus();
    });
  }

  // Menu bar FULL SCREEN button. Hidden where the page can't go full screen
  // (iPhone). Focus goes back to the canvas so Space fires instead of
  // pressing the button again.
  const fullBtn = document.getElementById("full");
  if (fullBtn && document.fullscreenEnabled) {
    fullBtn.hidden = false;
    fullBtn.addEventListener("click", function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(function () {});
      canvas.focus();
    });
    document.addEventListener("fullscreenchange", function () {
      const on = !!document.fullscreenElement;
      fullBtn.textContent = on ? "WINDOW" : "FULL SCREEN";
      fullBtn.setAttribute("aria-pressed", String(on));
    });
  }

  window.addEventListener("paste", function (e) {
    if (game.mode !== "join" || game.net) return;
    const text = (e.clipboardData && e.clipboardData.getData("text")) || "";
    const room = /room=([A-Za-z0-9]+)/.exec(text);
    game.joinCode = TankNet.cleanCode(room ? room[1] : text);
    game.joinError = "";
    e.preventDefault();
  });

  // Fixed step: every screen in an online game flies a shell through the same
  // sequence of positions, whatever its refresh rate.
  const STEP = 1 / 120;
  let last = performance.now();
  let acc = 0;
  let ticking = false;
  function advance(now, cap) {
    if (ticking) return;
    ticking = true;
    acc += clamp((now - last) / 1000, 0, cap);
    last = now;
    while (acc >= STEP) {
      game.tick(STEP);
      acc -= STEP;
    }
    ticking = false;
  }
  function frame(now) {
    advance(now, 0.05);
    syncChatBox();
    game.draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Hidden tabs get no animation frames. Keep an online match moving anyway,
  // e.g. while the host is off pasting the invite link into a chat.
  let pumpId = 0;
  function backgroundPump() {
    if (document.hidden && game.net) advance(performance.now(), 1);
    else if (pumpId) {
      clearInterval(pumpId);
      pumpId = 0;
    }
  }
  function syncBackgroundPump() {
    if (document.hidden && game.net) {
      if (!pumpId) pumpId = setInterval(backgroundPump, 250);
    } else if (pumpId) {
      clearInterval(pumpId);
      pumpId = 0;
    }
  }
  document.addEventListener("visibilitychange", syncBackgroundPump);
  game.onNetActivity = function () {
    syncBackgroundPump();
    backgroundPump();
  };

  const invite = window.TankNet && new URLSearchParams(location.search).get("room");
  if (invite) {
    game.playMode = "online";
    game.onlineRole = "join";
    game.joinCode = TankNet.cleanCode(invite);
    game.mode = "join";
    if (game.joinCode.length === TankNet.CODE_LEN) game.joinOnline(game.joinCode);
  }
})();
