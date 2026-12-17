// Washer: Scriptable widget for a V-ZUG AdoraWash. Read-only.
const HOST = "192.168.1.5";
const CACHE = "washer-widget-last";
const ALERT = "washer-done";

// Minutes left from "1h36", "0h47", "36'", "45 min", or a finish time like "14:30".
function minutesLeft(text, now = new Date()) {
  const t = text.trim().toLowerCase();
  let m;
  if ((m = t.match(/^(\d{1,2})\s*h\s*(\d{1,2})?\s*(?:min|m|')?$/))) return +m[1] * 60 + +(m[2] || 0);
  if ((m = t.match(/^(\d{1,3})\s*(?:min|m|')$/))) return +m[1];
  if ((m = t.match(/^(\d{1,2}):(\d{2})$/)) && +m[1] < 24 && +m[2] < 60)
    return (+m[1] * 60 + +m[2] - now.getHours() * 60 - now.getMinutes() + 1440) % 1440;
  return null;
}

async function readWasher() {
  for (let i = 0; i < 3; i++) { // it sometimes sends an incomplete reply
    try {
      const r = new Request(`http://${HOST}/ai?command=getDeviceStatus`);
      r.allowInsecureRequest = true;
      r.timeoutInterval = 4;
      const s = await r.loadJSON();
      if (!s || typeof s.Inactive !== "string") continue;
      if (s.Inactive.toLowerCase() === "true" || !s.Program) return { running: false }; // it wakes briefly with no program
      const min = minutesLeft(s.ProgramEnd?.End ?? "");
      return {
        running: true,
        program: s.Program || "Washing",
        detail: (s.Status || "").replace(/\n/g, " · "),
        end: min === null ? null : Date.now() + min * 60000,
      };
    } catch (e) { console.log(String(e)); }
  }
  return null;
}

// iOS delivers this at the finish time, even if the widget never runs again.
// Reusing the identifier moves the alert instead of adding a second one.
async function updateAlert(s) {
  try {
    if (s.running && s.end === null) return;
    await Notification.removePending([ALERT]);
    if (!s.running || s.end <= Date.now()) return;
    const n = new Notification();
    n.identifier = ALERT;
    n.title = "Washing is done";
    n.body = `${s.program} should be finished.`;
    n.sound = "default";
    n.setTriggerDate(new Date(s.end));
    await n.schedule();
  } catch (e) { console.log(String(e)); }
}

async function getState() {
  const live = await readWasher();
  if (live) {
    Keychain.set(CACHE, JSON.stringify(live));
    await updateAlert(live);
    return live;
  }
  // Away from home: the last known finish time still holds.
  const last = Keychain.contains(CACHE) ? JSON.parse(Keychain.get(CACHE)) : null;
  return last?.running && last.end ? { ...last, offline: true } : { offline: true };
}

// Apple's washer symbol on a rounded tile: blue while washing, gray otherwise.
function addHeader(w, s, gray) {
  const row = w.addStack();
  row.centerAlignContent();
  const tile = row.addStack();
  tile.size = new Size(38, 38);
  tile.cornerRadius = 9;
  tile.centerAlignContent();
  const g = new LinearGradient();
  g.colors = s.running
    ? [new Color("#3fa9ff"), new Color("#0a6cff")]
    : [new Color("#a9a9b0"), new Color("#7c7c84")];
  g.locations = [0, 1];
  tile.backgroundGradient = g;
  const symbol = SFSymbol.named("washer.fill") || SFSymbol.named("drop.fill");
  symbol.applyFont(Font.systemFont(22));
  const icon = tile.addImage(symbol.image);
  icon.imageSize = new Size(24, 24);
  icon.tintColor = Color.white();
  row.addSpacer(8);
  const names = row.addStack();
  names.layoutVertically();
  const brand = names.addText("V-ZUG");
  brand.font = Font.semiboldSystemFont(13);
  const model = names.addText("AdoraWash");
  model.font = Font.systemFont(11);
  model.textColor = gray;
  for (const t of [brand, model]) { t.lineLimit = 1; t.minimumScaleFactor = 0.7; }
}

function build(s) {
  const lock = (config.widgetFamily || "").startsWith("accessory");
  const w = new ListWidget();
  // On the Lock Screen, show nothing unless a wash is on.
  if (lock && !s.running) {
    w.refreshAfterDate = new Date(Date.now() + 5 * 60000);
    return w;
  }
  const gray = Color.dynamic(new Color("#6b6b70"), new Color("#a1a1a6"));
  if (!lock) {
    w.backgroundColor = Color.dynamic(Color.white(), new Color("#1c1c1e"));
    w.setPadding(16, 16, 16, 16);
  }
  const add = (text, font, color) => {
    const t = w.addText(text);
    t.font = font;
    t.lineLimit = 2;
    t.minimumScaleFactor = 0.7;
    if (color && !lock) t.textColor = color;
    return t;
  };
  if (!lock) {
    addHeader(w, s, gray);
    w.addSpacer();
  }
  const big = lock ? Font.semiboldSystemFont(18) : Font.semiboldSystemFont(20);
  const small = Font.systemFont(12);
  if (s.running && s.end && s.end > Date.now()) {
    // A finish time, not a live countdown: iOS runs a countdown on past zero, as a
    // stopwatch, until the widget next updates, which can be long after the wash.
    add(s.program, Font.semiboldSystemFont(14));
    add("Ready at", small, gray);
    const at = new Date(s.end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    add(at, lock ? big : Font.semiboldRoundedSystemFont(30));
  } else if (s.running && s.end) {
    add("Should be done", big);
    add(s.program, small, gray);
  } else if (s.running) {
    add(s.program, big);
    add(s.detail || "Time left not available", small, gray);
  } else if (s.offline) {
    add("Can't reach it", big);
    add("Works on home Wi-Fi", small, gray);
  } else {
    add("Not running", big);
  }
  // iOS treats this as the earliest time for the next check, not a promise.
  const next = Date.now() + 5 * 60000;
  w.refreshAfterDate = new Date(s.running && s.end > Date.now() ? Math.min(next, s.end + 30000) : next);
  return w;
}

const widget = build(await getState());
if (config.runsInWidget || config.runsInAccessoryWidget) Script.setWidget(widget);
else await widget.presentSmall();
Script.complete();
