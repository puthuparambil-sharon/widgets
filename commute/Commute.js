// Commute: Scriptable widget, Tierspital -> Sood-Oberleimbach, with live delays.
const FROM = { id: "8591393", name: "Tierspital" };
const TO = { id: "8503095", name: "Sood-Oberleimbach", short: "Sood" };
const WALK_MIN = 8;                          // about 7 min to the stop, plus 1 spare
const DAYS = [1, 2, 3, 4, 5];                // Monday to Friday
const START_HOUR = 6, END_HOUR = 10;
const CACHE = "commute-widget-last";

const MIN = 60000;
const RED = new Color("#EB0000");
const LEAVE = Color.dynamic(RED, new Color("#FF4B4B"));
const INK = Color.dynamic(new Color("#212121"), Color.white());
const GRAY = Color.dynamic(new Color("#686868"), new Color("#A8A8A8"));
const ALERT = Color.dynamic(new Color("#D20000"), new Color("#FF6B6B"));
const bold = n => new Font("HelveticaNeue-Bold", n);
const regular = n => new Font("HelveticaNeue", n);
const clock = ms => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

const planned = (stop, kind) => stop[kind + "Timestamp"] * 1000;
const actual = (stop, kind) => planned(stop, kind) + (stop.delay || 0) * MIN;

function parse(c) {
  const rides = c.sections.filter(s => s.journey);
  // Skip routes that start by walking to another stop.
  if (!rides.length || c.sections[0] !== rides[0]) return null;
  if (rides[0].departure.station.id !== FROM.id) return null;
  let risky = false;
  c.sections.forEach((s, i) => {
    if (!s.journey) return;
    const nextRide = c.sections.slice(i + 1).find(x => x.journey);
    if (!nextRide) return;
    const between = c.sections[i + 1];
    const walk = between.walk ? (between.walk.duration || 0) * 1000 : 0;
    if (actual(s.arrival, "arrival") + walk > actual(nextRide.departure, "departure")) risky = true;
  });
  const first = rides[0], second = rides[1], last = rides[rides.length - 1];
  const name = r => (r.journey.category === "S" ? "S" : "") + r.journey.number;
  const platform = second && ((second.departure.prognosis || {}).platform || second.departure.platform);
  const tram = actual(first.departure, "departure");
  return {
    line: name(first),
    route: `Tram ${name(first)}` + (second ? `, then ${name(second)}` : "") + (platform ? ` · platform ${platform}` : ""),
    leave: tram - WALK_MIN * MIN,
    planned: planned(first.departure, "departure"),
    tram,
    delay: first.departure.delay || 0,
    arrive: actual(last.arrival, "arrival"),
    arriveDelay: last.arrival.delay || 0,
    risky,
  };
}

async function load(now) {
  // Look back a little, so that a late tram that hasn't left yet is included.
  const d = new Date(now + (WALK_MIN - 10) * MIN);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const r = new Request(`https://transport.opendata.ch/v1/connections?from=${FROM.id}&to=${TO.id}&date=${date}&time=${clock(d.getTime())}&limit=10`);
  r.timeoutInterval = 10;
  const j = await r.loadJSON();
  if (!j || !Array.isArray(j.connections)) throw new Error("No timetable data");
  return { at: now, list: j.connections.map(parse).filter(Boolean) };
}

async function getData(now) {
  let data;
  try {
    data = await load(now);
    Keychain.set(CACHE, JSON.stringify(data));
  } catch (e) {
    console.log(String(e));
    data = Keychain.contains(CACHE) ? JSON.parse(Keychain.get(CACHE)) : { at: now, list: [] };
    data.old = true;
  }
  data.list = data.list.filter(c => c.leave >= now).sort((a, b) => a.leave - b.leave);
  return data;
}

// The start of the next commute window, or null while one is open.
function nextWindow(now) {
  const d = new Date(now);
  if (DAYS.includes(d.getDay()) && d.getHours() >= START_HOUR && d.getHours() < END_HOUR) return null;
  const s = new Date(now);
  s.setHours(START_HOUR, 0, 0, 0);
  while (s.getTime() <= now || !DAYS.includes(s.getDay())) s.setDate(s.getDate() + 1);
  return s;
}

function text(parent, str, font, color) {
  const t = parent.addText(str);
  t.font = font;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  if (color) t.textColor = color;
  return t;
}

function header(w, sub, at, name = TO.name) {
  const row = w.addStack();
  row.centerAlignContent();
  const tile = row.addStack();
  tile.size = new Size(30, 30);
  tile.cornerRadius = 7;
  tile.backgroundColor = RED;
  tile.centerAlignContent();
  const sym = SFSymbol.named("tram.fill");
  sym.applyFont(Font.systemFont(17));
  const img = tile.addImage(sym.image);
  img.imageSize = new Size(18, 18);
  img.tintColor = Color.white();
  row.addSpacer(8);
  const names = row.addStack();
  names.layoutVertically();
  text(names, name, bold(14), INK);
  text(names, sub, regular(11), GRAY);
  if (at) {
    row.addSpacer();
    text(row, at, regular(11), GRAY);
  }
}

function badge(parent, line, size) {
  const b = parent.addStack();
  b.backgroundColor = INK;
  b.cornerRadius = 3;
  b.setPadding(1, 5, 1, 5);
  text(b, line, bold(size), Color.dynamic(Color.white(), new Color("#212121")));
}

// Planned time, then the delay in red: "07:09 +3".
function tramTime(parent, c, size) {
  text(parent, clock(c.planned), bold(size), INK);
  if (c.delay > 0) {
    parent.addSpacer(3);
    text(parent, `+${c.delay}`, bold(Math.max(12, size * 0.65)), ALERT);
  }
}

function tableRow(w, height, cells) {
  const row = w.addStack();
  row.centerAlignContent();
  [96, 112, 74].forEach((width, i) => {
    const cell = row.addStack();
    cell.size = new Size(width, height);
    cell.centerAlignContent();
    cells[i](cell);
    cell.addSpacer();
  });
}

function medium(w, data) {
  const [first, ...rest] = data.list;
  header(w, first.risky ? "You may miss the change" : first.route, `as of ${clock(data.at)}`);
  w.addSpacer();
  tableRow(w, 14, ["Leave home", "Tram", "Arrive"].map(s => cell => text(cell, s, regular(11), GRAY)));
  [first, ...rest.slice(0, 2)].forEach((c, i) => {
    const size = i ? 14 : 24;
    tableRow(w, i ? 20 : 30, [
      cell => text(cell, clock(c.leave), bold(size), i ? INK : LEAVE),
      cell => { badge(cell, c.line, i ? 11 : 14); cell.addSpacer(6); tramTime(cell, c, i ? 14 : 18); },
      cell => text(cell, (c.risky ? "?" : "") + clock(c.arrive), bold(i ? 14 : 18), c.risky || c.arriveDelay > 0 ? ALERT : INK),
    ]);
  });
}

function small(w, data) {
  const c = data.list[0];
  header(w, `as of ${clock(data.at)}`, null, TO.short);
  w.addSpacer();
  text(w, "Leave home", regular(12), GRAY);
  text(w, clock(c.leave), bold(32), LEAVE);
  w.addSpacer(4);
  const row = w.addStack();
  row.centerAlignContent();
  badge(row, c.line, 12);
  row.addSpacer(6);
  tramTime(row, c, 16);
  w.addSpacer(2);
  text(w, c.risky ? "You may miss the change" : `Arrive ${clock(c.arrive)}`, regular(12), c.risky ? ALERT : GRAY);
}

function lock(w, data) {
  const c = data.list[0];
  text(w, `Leave ${clock(c.leave)}`, bold(20));
  text(w, `Tram ${c.line} ${clock(c.planned)}${c.delay > 0 ? ` +${c.delay}` : ""}`, bold(13));
  text(w, c.risky ? "Change at risk" : `Arrive ${clock(c.arrive)}`, regular(12));
}

async function build(family, now) {
  const w = new ListWidget();
  const onLock = family.startsWith("accessory");
  if (!onLock) {
    w.backgroundColor = Color.dynamic(Color.white(), new Color("#1C1C1E"));
    w.setPadding(14, 16, 14, 16);
  }
  const message = (title, sub) => {
    if (!onLock) { header(w, `from ${FROM.name}`, null, family === "small" ? TO.short : TO.name); w.addSpacer(); }
    text(w, title, bold(onLock ? 16 : 20), onLock ? null : INK);
    text(w, sub, regular(12), onLock ? null : GRAY);
  };

  // Opened in the app, it always shows live times.
  const pause = config.runsInApp ? null : nextWindow(now);
  if (pause) {
    const day = new Date(now).toDateString() === pause.toDateString() ? "today"
      : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][pause.getDay()];
    message(`Back ${day}`, `From ${clock(pause.getTime())}`);
    w.refreshAfterDate = pause;
    return w;
  }

  const data = await getData(now);
  if (!data.list.length) message(data.old ? "Can't load times" : "No connection", "Check the SBB app");
  else if (onLock) lock(w, data);
  else if (family === "small") small(w, data);
  else medium(w, data);
  // The earliest time for the next update. iOS may take longer.
  const next = data.list.length ? Math.min(data.list[0].leave + 5000, now + 3 * MIN) : now + 3 * MIN;
  w.refreshAfterDate = new Date(next);
  return w;
}

const widget = await build(config.widgetFamily || "medium", Date.now());
if (config.runsInApp) await widget.presentMedium();
else Script.setWidget(widget);
Script.complete();
