const app = require("express")(),
  http = require("http").createServer(app),
  io = new (require("socket.io").Server)(http, { maxHttpBufferSize: 4096 });
const { randomInt, randomUUID } = require("crypto"),
  env = process.env,
  db = new (require("node:sqlite").DatabaseSync)(env.DB || "scores.db");
db.exec(
  "CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE,name TEXT,best INTEGER DEFAULT 0,games INTEGER DEFAULT 0)",
);
const records = require("./records")(db);
const mail =
  env.SMTP_URL && require("nodemailer").createTransport(env.SMTP_URL);
const guests = !mail || env.GUESTS === "1",
  sessions = new Map(),
  rooms = new Map(),
  codes = new Map(),
  limits = new Map();
const bank = {};
const levels = [
  100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1500, 2000, 3000, 4000,
  6000, 8000, 12000, 16000, 24000, 32000, 48000, 64000, 96000, 125000, 180000,
  250000, 375000, 500000, 750000, 1000000,
];
const eraRules = { block: 8, finalStart: 24, base: 20000, final: 80000 };
let cat;
for (const line of ["questions.txt", "eras.txt"]
  .map((f) => require("fs").readFileSync(f, "utf8").trim())
  .join("\n")
  .trim()
  .split(/\r?\n/)) {
  if (line.startsWith("#")) bank[(cat = line.slice(1))] = [];
  else {
    let [q, ...a] = line.split("|");
    if (!q || a.length !== 4 || new Set(a).size !== 4) throw Error(q);
    bank[cat].push({ q, a, cat });
  }
}
const decades = Object.keys(bank).filter((t) => /^\d{4}-е$/.test(t));
const topics = [
  "Общие знания",
  ...Object.keys(bank).filter((t) => !decades.includes(t)),
];
for (const [topic, items] of Object.entries(bank)) {
  const minimum = decades.includes(topic)
    ? eraRules.block + 2
    : levels.length + 1;
  if (
    items.length < minimum ||
    new Set(items.map((x) => x.q)).size !== items.length
  )
    throw Error("Проверьте число и уникальность вопросов в теме " + topic);
}
app.disable("x-powered-by");
app.get("/healthz", (_req, res) => {
  db.prepare("SELECT 1").get();
  res.json({ ok: true, questions: levels.length });
});
function ballot(r) {
  r.phase = "ballot";
  r.ballots = {};
  r.answers = {};
  r.votes = {};
  r.choices = decades.filter((t) => !r.route.includes(t));
  r.boosts = {};
}
function launch(r) {
  r.deck = [];
  r.seen = new Set();
  r.i = 0;
  r.route = [];
  r.used = [];
  ballot(r);
}
function choose(r) {
  let counts = r.choices.map(
    (t) => Object.values(r.ballots).filter((x) => x === t).length,
  );
  const winner = shuffle(
    r.choices.filter((_, i) => counts[i] === Math.max(...counts)),
  )[0];
  r.route.push(winner);
  r.deck.push(...shuffle(bank[winner]).slice(0, eraRules.block));
  if (r.route.length === 3)
    for (const t of r.route)
      r.deck.push(
        ...shuffle(bank[t].filter((x) => !r.deck.includes(x))).slice(0, 2),
      );
  ask(r);
}
for (let [path, dir] of [
  ["/three", "node_modules/three/build"],
  ["/icons", "node_modules/lucide-static/icons"],
  ["/fonts", "node_modules/@fontsource/montserrat/files"],
  ["/", "web"],
])
  app.use(path, require("express").static(dir));
function shuffle(list) {
  let a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    let j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function deal(r) {
  const pool = bank[r.topic]
    ? [bank[r.topic]]
    : topics.slice(1).map((t) => bank[t]);
  r.seen ??= new Set();
  const fresh = (a) =>
    shuffle(a).sort((x, y) => Number(r.seen.has(x)) - Number(r.seen.has(y)));
  r.deck = [0, 10, 20].flatMap((n) =>
    fresh(pool.flatMap((a) => a.slice(n, n === 20 ? undefined : n + 10))).slice(
      0,
      10,
    ),
  );
  r.spare = fresh(pool.flat().filter((x) => !r.deck.includes(x)))[0];
  r.i = 0;
  r.used = [];
  ask(r);
}
function ask(r) {
  r.seen.add(r.deck[r.i]);
  let { q, a, cat } = r.deck[r.i],
    options = shuffle(a);
  Object.assign(r, {
    boosts: {},
    q,
    cat,
    options,
    right: options.indexOf(a[0]),
    answers: {},
    votes: {},
    hidden: [],
    help: null,
    phase: "play",
    until: null,
    left: null,
  });
}
function reveal(r) {
  r.phase = "show";
  r.until = null;
  r.left = null;
  for (let p of r.players)
    if (!r.active || p.id === r.active) {
      const correct = r.answers[p.id] === r.right;
      (p.log ??= []).push({
        cat: r.cat,
        q: r.q,
        correct,
        chosen: r.options[r.answers[p.id]] ?? null,
        answer: r.options[r.right],
        boost: !!r.boosts[p.id],
        helps: r.active ? r.used.length - (p.helps || 0) : 0,
      });
      p.helps = r.used.length;
      p.streak = r.answers[p.id] === r.right ? (p.streak || 0) + 1 : 0;
      p.bestRun = Math.max(p.bestRun || 0, p.streak);
      if (r.answers[p.id] === r.right)
        p.score += r.era
          ? r.i >= eraRules.finalStart
            ? eraRules.final
            : eraRules.base * (r.boosts[p.id] ? 2 : 1)
          : r.active
            ? levels[r.i] - p.score
            : levels[r.i] - (levels[r.i - 1] || 0);
      else if (r.active)
        p.score = r.i >= 20 ? levels[19] : r.i >= 10 ? levels[9] : 0;
    }
}
function end(r, finished = true) {
  r.phase = "end";
  r.until = null;
  r.left = null;
  records.save(r, finished);
}
function broadcast(r) {
  r.touch = Date.now();
  const {
    ballots = {},
    boosts = {},
    seen,
    deck,
    spare,
    right,
    answers = {},
    votes = {},
    touch,
    ...pub
  } = r;
  for (let s of io.sockets.sockets.values())
    if (s.room === r) {
      const id = s.user.id,
        host = id === r.host,
        open = r.phase === "show";
      s.emit("state", {
        ...pub,
        ballot: ballots[id],
        totals: r.choices?.map(
          (t) => Object.values(ballots).filter((x) => x === t).length,
        ),
        boosted: !!boosts[id],
        players: r.players.map(({ log, ...p }) => ({
          ...p,
          online: [...io.sockets.sockets.values()].some(
            (t) => t.room === r && t.user.id === p.id,
          ),
          answered:
            r.phase === "ballot"
              ? p.id in ballots
              : p.id in answers || p.id in votes,
          choice: open
            ? (answers[p.id] ?? votes[p.id])
            : host
              ? answers[p.id]
              : undefined,
        })),
        right: host || open ? right : undefined,
        answer: answers[id],
        vote: votes[id],
        counts: [0, 1, 2, 3].map(
          (i) =>
            (open || r.help === "hall"
              ? Object.values(votes)
              : r.help
                ? [votes[r.help]]
                : []
            ).filter((v) => v === i).length,
        ),
      });
    }
}
function expire(r) {
  if (r.until && Date.now() >= r.until) {
    reveal(r);
    broadcast(r);
  }
}
setInterval(() => {
  for (let r of rooms.values()) {
    expire(r);
    if (Date.now() - r.touch > 86400000) rooms.delete(r.code);
  }
  for (let [k, v] of codes) if (v.until < Date.now()) codes.delete(k);
}, 300);
io.on("connection", (s) => {
  const fail = (m) => s.emit("warn", m);
  function login(user, key = randomUUID()) {
    s.user = user;
    sessions.set(key, user);
    if (user.guest) records.remember(key, user);
    s.emit("user", { ...user, key });
  }
  let saved =
    sessions.get(s.handshake.auth.key) ||
    (guests && records.resume(s.handshake.auth.key));
  s.emit("config", {
    topics,
    levels,
    eraRules,
    mail: !!mail,
    guests,
    resume: !!saved,
  });

  if (saved) login(saved, s.handshake.auth.key);
  s.on("resumeGuest", (key) => {
    if (s.user || !guests) return;
    const u = records.resume(key);
    if (u) login(u, key);
    else fail("Профиль не найден");
  });
  s.on("auth", async (data) => {
    if (s.user || !data) return;
    const name = String(data.name || "")
        .trim()
        .slice(0, 18),
      email = String(data.email || "")
        .trim()
        .toLowerCase();
    if (!name) return fail("Введите имя");
    if (guests && data.guest)
      return login({ name, id: randomUUID(), guest: true });
    if (!mail || !/^\S+@[^@\s]+\.\w+$/.test(email) || email.length > 200)
      return fail("Проверьте почту");
    const c = codes.get(email),
      now = Date.now();
    if (data.pin) {
      if (!c || c.until < now || ++c.tries > 5 || c.pin !== data.pin)
        return fail("Код неверный или устарел");
      codes.delete(email);
      db.prepare(
        "INSERT OR IGNORE INTO users(id,email,name) VALUES(?,?,?)",
      ).run(randomUUID(), email, name);
      return login(
        db.prepare("SELECT id,name FROM users WHERE email=?").get(email),
      );
    }
    const ip = s.handshake.address,
      lim = limits.get(ip) || [];
    const recent = lim.filter((t) => now - t < 600000);
    if (recent.length >= 20 || (c && now < c.until - 540000))
      return fail("Попробуйте позже");
    limits.set(ip, [...recent, now]);
    const pin = String(randomInt(100000, 1000000));
    codes.set(email, { pin, until: now + 600000, tries: 0 });
    try {
      await mail.sendMail({
        from: env.MAIL_FROM,
        to: { address: email },
        subject: "Путь к миллиону",
        text: "Код входа на 10 минут — " + pin,
      });
      s.emit("sent");
    } catch {
      codes.delete(email);
      fail("Не удалось отправить письмо");
    }
  });
  s.on("rank", (avatar = 0) => {
    if (s.user) {
      const list = records.ranking(s.user.id, avatar);
      if (list) s.emit("rank", list);
    }
  });
  s.on("profile", () => {
    if (s.user) s.emit("profile", records.profile(s.user.id));
  });
  s.on("act", (act, v) => {
    if (!s.user) return;
    let { id, name } = s.user,
      r = s.room;
    if (act === "create" && topics.includes(v?.topic)) {
      let code;
      do {
        code = String(randomInt(100000, 1000000));
      } while (rooms.has(code));
      r = {
        code,
        host: id,
        leader: name,
        classic: !!v.classic,
        topic: v.topic,
        phase: "lobby",
        players: [],
      };
      if (v.era === true) {
        r.classic = false;
        r.era = true;
        r.topic = "Десятилетия";
      }
      if (v.solo === true) {
        r.solo = true;
        r.host = null;
        r.leader = "Автоведущий";
        if (!r.era) {
          r.classic = true;
          r.active = id;
        }
        r.players = [
          {
            id,
            name,
            score: 0,
            avatar:
              Number.isInteger(v.avatar) && v.avatar > 0 && v.avatar <= 11
                ? v.avatar
                : 2,
          },
        ];
        if (r.era) launch(r);
        else deal(r);
      }
      rooms.set(code, r);
    } else if (act === "join") {
      r = rooms.get(String(v));
      if (!r) return fail("Комната не найдена");
      if (r.host !== id && !r.players.some((p) => p.id === id)) {
        if (r.phase !== "lobby" || r.players.length >= 10)
          return fail("Игра началась или нет мест");
        r.players.push({
          id,
          name,
          score: 0,
          avatar: Array.from({ length: 11 }, (_, i) => i + 1).find(
            (n) => !r.players.some((p) => p.avatar === n),
          ),
        });
      }
    } else if (!r) return;
    else if (act === "leave") {
      if (r.phase === "lobby" && r.host !== id)
        r.players = r.players.filter((p) => p.id !== id);
      s.room = null;
      broadcast(r);
      return;
    } else {
      expire(r);
      let host = id === r.host,
        playing = r.phase === "play",
        active = !host && (!r.active || r.active === id);
      if (
        act === "avatar" &&
        Number.isInteger(v) &&
        v >= 1 &&
        v <= 11 &&
        r.phase === "lobby" &&
        !host
      ) {
        if (r.players.some((p) => p.avatar === v))
          return fail("Персонаж занят");
        r.players.find((p) => p.id === id).avatar = v;
      } else if (
        host &&
        act === "end" &&
        ["play", "show", "pick", "ballot"].includes(r.phase)
      )
        end(r, false);
      else if (
        r.phase === "ballot" &&
        act === "decade" &&
        !host &&
        r.choices.includes(v)
      ) {
        r.ballots[id] = v;
        if (r.solo) choose(r);
      } else if (
        r.phase === "ballot" &&
        host &&
        act === "launch" &&
        Object.keys(r.ballots).length
      )
        choose(r);
      else if (
        host &&
        act === "start" &&
        ["lobby", "pick"].includes(r.phase) &&
        r.players.length
      ) {
        if (r.classic) {
          if (!r.players.some((p) => p.id === v && !p.done)) return;
          r.active = v;
        }
        if (r.era) launch(r);
        else deal(r);
      } else if ((host || r.solo) && act === "next" && r.phase === "show") {
        if (
          r.active &&
          (r.answers[r.active] !== r.right || r.i === levels.length - 1)
        ) {
          r.players.find((p) => p.id === r.active).done = true;
          if (r.players.every((p) => p.done)) end(r);
          else r.phase = "pick";
        } else if (++r.i === levels.length) end(r);
        else if (
          r.era &&
          r.i < eraRules.finalStart &&
          r.i % eraRules.block === 0
        )
          ballot(r);
        else ask(r);
      } else if (!playing) return;
      else if (host && act === "timer") {
        if (r.until) {
          r.left = Math.max(1, r.until - Date.now());
          r.until = null;
        } else {
          r.until = Date.now() + (r.left || 30000);
          r.left = null;
        }
      } else if (r.left) return;
      else if (
        r.era &&
        !host &&
        act === "boost" &&
        r.i < eraRules.finalStart &&
        !(id in r.answers) &&
        !r.boosts[id]
      ) {
        const player = r.players.find((p) => p.id === id);
        if (player.boostCount >= 2) return;
        player.boostCount = (player.boostCount || 0) + 1;
        r.boosts[id] = true;
      } else if (host && act === "show") reveal(r);
      else if (
        act === "answer" &&
        !host &&
        Number.isInteger(v) &&
        v >= 0 &&
        v < 4 &&
        !r.hidden.includes(v)
      ) {
        if (active && !(id in r.answers)) {
          r.answers[id] = v;
          if (r.solo) reveal(r);
        } else if (!active) r.votes[id] = v;
        else return;
      } else if (
        act === "help" &&
        id === r.active &&
        !(id in r.answers) &&
        !r.used.includes(v)
      ) {
        if (r.solo && v === "hall") {
          r.help = v;
          for (let i = 0; i < 30; i++)
            r.votes[i] =
              randomInt(100) < 65 - Math.round((r.i * 42) / (levels.length - 1))
                ? r.right
                : shuffle([0, 1, 2, 3].filter((x) => !r.hidden.includes(x)))[0];
        } else if (v === "half")
          r.hidden = shuffle([0, 1, 2, 3].filter((i) => i !== r.right)).slice(
            0,
            2,
          );
        else if (v === "swap") {
          r.deck[r.i] = r.spare;
          let { until } = r;
          ask(r);
          r.until = until;
        } else if (v === "hall" && r.players.length > 1) {
          r.help = v;
        } else if (
          !r.used.includes("friend") &&
          r.players.some((p) => p.id === v && v !== id)
        ) {
          r.help = v;
          v = "friend";
        } else return;
        r.used.push(v);
      } else return;
    }
    s.room = r;
    broadcast(r);
  });
  s.on("disconnect", () => {
    if (s.room) broadcast(s.room);
  });
});
http.listen(Number(env.PORT || 3000), env.HOST || "0.0.0.0");
function shutdown() {
  io.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 9000).unref();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
