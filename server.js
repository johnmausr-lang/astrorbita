const app = require("express")(),
  http = require("http").createServer(app),
  io = new (require("socket.io").Server)(http, { maxHttpBufferSize: 98304 });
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
db.exec(
  "CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, touch INTEGER, data TEXT)",
);
const snapshot = db.prepare("INSERT OR REPLACE INTO rooms VALUES(?,?,?)");
db.prepare("DELETE FROM rooms WHERE touch < ?").run(Date.now() - 86400000);
for (const row of db.prepare("SELECT data FROM rooms").all()) {
  const r = JSON.parse(row.data);
  r.seen = new Set(r.seen);
  if (r.until) {
    r.left = Math.max(1000, r.until - r.touch);
    r.until = null;
  }
  rooms.set(r.code, r);
}
function controller(r) {
  if (r.solo) return null;
  const ids = new Set(
    [...io.sockets.sockets.values()]
      .filter((s) => s.room === r)
      .map((s) => s.user.id),
  );
  return ids.has(r.host) ? r.host : r.players.find((p) => ids.has(p.id))?.id;
}
const bank = {};
const levels = [
  100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1500, 2000, 3000, 4000,
  6000, 8000, 12000, 16000, 24000, 32000, 48000, 64000, 96000, 125000, 180000,
  250000, 375000, 500000, 750000, 1000000,
];
const eraRules = { block: 8, finalStart: 24, base: 20000, final: 80000 };
let cat;
for (const line of ["questions.txt", "eras.txt", "extra.txt", "packs.txt"]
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
app.get("/portrait/:id", (req, res) => {
  const a = db
    .prepare("SELECT image FROM accounts WHERE id=?")
    .get(req.params.id);
  if (!a?.image) return res.sendStatus(404);
  res
    .set({
      "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
      "Cache-Control": "private, no-cache",
    })
    .send(Buffer.from(a.image));
});
app.disable("x-powered-by");
app.get("/healthz", (_req, res) => {
  db.prepare("SELECT 1").get();
  res.json({ ok: true, questions: levels.length });
});
const showGame = require("./show")(bank, shuffle, ask);
app.get("/gsap.js", (_, res) =>
  res.sendFile(require.resolve("gsap/dist/gsap.min.js")),
);
app.get("/join-qr", async (req, res) => {
  const link = String(req.query.link);
  if (link.length > 350 || !/^https?:\/\/[^\s]+#\d{6}$/.test(link))
    return res.sendStatus(400);
  res
    .type("png")
    .send(await require("qrcode").toBuffer(link, { width: 320, margin: 2 }));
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
  r.seen ??= new Set();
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
  r.deck.push(
    ...shuffle(bank[winner])
      .sort((a, b) => +r.seen.has(a.q) - r.seen.has(b.q))
      .slice(0, eraRules.block),
  );
  if (r.route.length === 3)
    for (const t of r.route)
      r.deck.push(
        ...shuffle(bank[t].filter((x) => !r.deck.some((y) => y.q === x.q)))
          .sort((a, b) => +r.seen.has(a.q) - r.seen.has(b.q))
          .slice(0, 2),
      );
  ask(r);
}
for (let [path, dir] of [
  ["/three", "node_modules/three/build"],
  ["/addons", "node_modules/three/examples/jsm"],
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
  const pool = r.pack
    ? [r.pack]
    : bank[r.topic]
      ? [bank[r.topic]]
      : topics.slice(1, 21).map((t) => bank[t]);
  r.seen ??= new Set();
  const fresh = (a) =>
    shuffle(a).sort(
      (x, y) => Number(r.seen.has(x.q)) - Number(r.seen.has(y.q)),
    );
  r.deck = [0, 1, 2].flatMap((n) =>
    fresh(
      pool.flatMap((a) =>
        a.slice(
          Math.floor((a.length * n) / 3),
          Math.floor((a.length * (n + 1)) / 3),
        ),
      ),
    ).slice(0, 10),
  );
  r.spare = fresh(
    pool.flat().filter((x) => !r.deck.some((y) => y.q === x.q)),
  )[0];
  r.i = 0;
  r.used = [];
  ask(r);
}
function ask(r) {
  r.seen.add(r.deck[r.i].q);
  let { q, a, cat } = r.deck[r.i],
    options = shuffle(a);
  Object.assign(r, {
    changed: {},
    tips: {},
    viewed: {},
    guides: {},
    questionId: randomUUID(),
    boosts: {},
    q,
    cat,
    options,
    right: options.indexOf(a[0]),
    answers: {},
    votes: {},
    hidden: [],
    detected: {},
    help: null,
    phase: "play",
    until: null,
    left: null,
  });
  if (r.big) showGame.prepare(r);
  else if (!r.active && !r.era)
    r.value = [20000, 30000, 50000][Math.floor(r.i / 10)];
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
        changed: !!r.changed[p.id],
        tip: !!r.viewed[p.id],
        chosen: r.options[r.answers[p.id]] ?? null,
        answer: r.options[r.right],
        boost: !!r.boosts[p.id],
        helps:
          r.detected?.[p.id] != null
            ? 1
            : r.active
              ? r.used.length - (p.helps || 0)
              : 0,
      });
      p.helps = r.used.length;
      p.streak = r.answers[p.id] === r.right ? (p.streak || 0) + 1 : 0;
      p.bestRun = Math.max(p.bestRun || 0, p.streak);
      const amount =
        r.value ??
        (r.era
          ? r.i >= eraRules.finalStart
            ? eraRules.final
            : eraRules.base * (r.boosts[p.id] ? 2 : 1)
          : levels[r.i] - (levels[r.i - 1] || 0));
      const gained = correct ? amount * (r.changed[p.id] ? 0.8 : 1) : 0;
      const bonus =
        r.big && Object.values(r.answers).some((i) => r.authors[i] === p.id)
          ? 10000
          : 0;
      p.score += bonus;
      p.log.at(-1).bonus = bonus;
      p.log.at(-1).points = gained + bonus;
      if (correct) {
        p.score += gained;
        if (r.active && [9, 19].includes(r.i)) p.safe = p.score;
      } else if (r.active) p.score = p.safe || 0;
    }
}
function end(r, finished = true) {
  if (finished && !r.solo) {
    r.standings ??= {};
    for (const p of r.players) {
      const entry = (r.standings[p.id] ??= {
        name: p.name,
        points: 0,
        games: 0,
      });
      entry.points += p.score;
      entry.games++;
    }
  }
  r.phase = "end";
  r.until = null;
  r.left = null;
  records.save(r, finished);
}
function broadcast(r) {
  if (rooms.get(r.code) !== r) return;
  r.touch = Date.now();
  snapshot.run(
    r.code,
    r.touch,
    JSON.stringify({ ...r, seen: [...(r.seen || [])] }),
  );
  const director = controller(r);
  const {
    pack,
    detected = {},
    drafts = {},
    authors = [],
    changed = {},
    tips = {},
    viewed = {},
    guides = {},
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
        director,
        custom: !!pack,
        hidden: detected[id] != null ? [detected[id]] : r.hidden,
        written: Object.keys(drafts).length,
        drafted: !!drafts[id],
        own: authors.indexOf(id),
        authors: open ? authors : undefined,
        changed: !!changed[id],
        incoming: (tips[id] || []).map((t) => ({
          from: t.from,
          name: t.name,
          ...(viewed[id] ? { text: t.text } : {}),
        })),
        sentTip: guides[id],
        ballot: ballots[id],
        totals: r.choices?.map(
          (t) => Object.values(ballots).filter((x) => x === t).length,
        ),
        boosted: !!boosts[id],
        players: r.players.map(({ log, earned, unlocked, ...p }) => ({
          ...(id === p.id ? { earned, unlocked } : {}),
          ...p,
          online: [...io.sockets.sockets.values()].some(
            (t) => t.room === r && t.user.id === p.id,
          ),
          answered:
            r.phase === "write"
              ? !!drafts[p.id]
              : ["break", "ballot"].includes(r.phase)
                ? p.id in ballots
                : p.id in answers || p.id in votes,
          choice: open
            ? (answers[p.id] ?? votes[p.id])
            : host && !r.screen
              ? answers[p.id]
              : undefined,
        })),
        right: (host && !r.screen) || open ? right : undefined,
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
    if (Date.now() - r.touch > 86400000) {
      rooms.delete(r.code);
      db.prepare("DELETE FROM rooms WHERE code=?").run(r.code);
    }
  }
  for (let [k, v] of codes) if (v.until < Date.now()) codes.delete(k);
}, 300);
io.on("connection", (s) => {
  const fail = (m) => s.emit("warn", m);
  function login(user, key = randomUUID()) {
    records.register(user);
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
  s.on("circle", (id, action) => {
    if (!s.user) return;
    s.emit("circle", records.circle(s.user.id, id, action));
  });
  s.on("card", (id) => {
    if (!s.user || typeof id !== "string") return;
    const card = records.card(id, s.user.id);
    if (card) s.emit("card", card);
    else fail("Профиль не найден");
  });
  s.on("shop", (key) => {
    if (!s.user) return;
    if (!records.shop(s.user.id, key)) return fail("Не хватает монет");
    s.emit("card", records.card(s.user.id, s.user.id));
  });
  s.on("photo", (data) => {
    if (!s.user) return;
    if (!records.avatar(s.user.id, data))
      return fail("Не удалось принять фото");
    s.emit("card", records.card(s.user.id, s.user.id));
  });
  s.on("profile", () => {
    if (s.user)
      s.emit(
        "profile",
        records.profile(s.user.id),
        records.card(s.user.id, s.user.id),
      );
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
        number: 1,
        host: id,
        leader: name,
        classic: !!v.classic,
        topic: v.topic,
        phase: "lobby",
        players: [],
      };
      if (v.pack) {
        if (
          !Array.isArray(v.pack) ||
          v.pack.length !== 30 ||
          v.pack.some(
            (row) =>
              !Array.isArray(row) ||
              row.length !== 5 ||
              row.some(
                (x) => typeof x !== "string" || !x.trim() || x.length > 120,
              ) ||
              new Set(row.slice(1).map((x) => x.trim().toLowerCase())).size !==
                4,
          ) ||
          new Set(v.pack.map((row) => row[0].trim())).size !== 30 ||
          v.solo
        )
          return fail("Нужно 30 разных вопросов с четырьмя разными ответами");
        r.topic = "Свои вопросы";
        r.classic = false;
        r.pack = v.pack.map(([q, ...a]) => ({ q, a, cat: r.topic }));
      } else if (v.big === true && !v.solo) {
        r.big = true;
        r.teams = v.teams === true;
        r.classic = false;
        r.topic = "Шесть этапов";
      } else if (v.era === true) {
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
      if (rooms.get(r.code) !== r) return fail("Комната закрыта");
      expire(r);
      let lead = id === controller(r),
        host = id === r.host,
        playing = r.phase === "play",
        active = !host && (!r.active || r.active === id);
      if (!host && !r.players.some((p) => p.id === id)) return;
      if (act === "screen" && host && r.phase === "lobby") r.screen = !r.screen;
      else if (
        act === "again" &&
        r.phase === "end" &&
        (lead || r.solo) &&
        r.number < 10
      ) {
        const {
          code,
          host,
          leader,
          topic,
          classic,
          era,
          big,
          teams,
          pack,
          standings,
          screen,
          solo,
          seen,
          number,
        } = r;
        const players = r.players.map(({ id, name, avatar }) => ({
          id,
          name,
          avatar,
          score: 0,
        }));
        for (const key of Object.keys(r)) delete r[key];
        Object.assign(r, {
          code,
          host,
          leader,
          topic,
          classic,
          era,
          big,
          teams,
          pack,
          standings,
          screen,
          solo,
          seen,
          number: number + 1,
          players,
          phase: "lobby",
        });
        if (solo) {
          if (era) launch(r);
          else {
            r.active = id;
            deal(r);
          }
        }
      } else if (
        act === "topic" &&
        lead &&
        r.phase === "lobby" &&
        !r.era &&
        !r.big &&
        !r.pack &&
        topics.includes(v)
      ) {
        r.topic = v;
      } else if (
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
        lead &&
        act === "end" &&
        ["play", "show", "pick", "ballot", "write", "break"].includes(r.phase)
      )
        end(
          r,
          r.phase === "show" &&
            (r.i === levels.length - 1 ||
              (r.active && r.answers[r.active] !== r.right)) &&
            (!r.active || r.players.every((p) => p.done || p.id === r.active))
            ? true
            : false,
        );
      else if (
        r.big &&
        r.phase === "break" &&
        !host &&
        act === "theme" &&
        r.choices.includes(v)
      )
        r.ballots[id] = v;
      else if (
        r.big &&
        r.phase === "break" &&
        lead &&
        act === "launch" &&
        Object.keys(r.ballots).length
      )
        showGame.begin(r);
      else if (r.big && r.phase === "write" && !host && act === "invent") {
        if (!showGame.invent(r, id, v))
          return fail("Эта версия не подходит. Придумайте другую.");
      } else if (r.big && r.phase === "write" && lead && act === "publish")
        showGame.publish(r);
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
        lead &&
        act === "launch" &&
        Object.keys(r.ballots).length
      )
        choose(r);
      else if (
        lead &&
        act === "start" &&
        ["lobby", "pick"].includes(r.phase) &&
        r.players.length
      ) {
        if (r.classic) {
          if (!r.players.some((p) => p.id === v && !p.done)) return;
          r.active = v;
        }
        if (r.big) {
          if (r.players.length < 2) return fail("Нужно минимум два игрока");
          if (r.teams) {
            if (r.players.length < 4 || r.players.length % 2)
              return fail(
                "Для двух равных команд нужно 4, 6, 8 или 10 игроков",
              );
            r.players.forEach((p, i) => (p.team = i % 2));
          }
          Object.assign(r, { deck: [], i: 0, route: [], used: [] });
          r.seen ??= new Set();
          showGame.begin(r);
        } else if (r.era) launch(r);
        else deal(r);
      } else if ((lead || r.solo) && act === "next" && r.phase === "show") {
        if (
          r.active &&
          (r.answers[r.active] !== r.right || r.i === levels.length - 1)
        ) {
          r.players.find((p) => p.id === r.active).done = true;
          if (r.players.every((p) => p.done)) end(r);
          else r.phase = "pick";
        } else if (++r.i === levels.length) end(r);
        else if (r.big) showGame.next(r);
        else if (
          r.era &&
          r.i < eraRules.finalStart &&
          r.i % eraRules.block === 0
        )
          ballot(r);
        else ask(r);
      } else if (!playing) return;
      else if (
        act === "detect" &&
        r.big &&
        r.phase === "play" &&
        !r.left &&
        !host &&
        !(id in r.answers) &&
        r.i < 15 &&
        v === r.questionId
      ) {
        const p = r.players.find((p) => p.id === id);
        if (p.detected) return;
        p.detected = true;
        r.detected[id] = shuffle([0, 1, 2, 3].filter((i) => i !== r.right))[0];
      } else if (lead && act === "timer") {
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
      } else if (
        act === "whisper" &&
        !host &&
        !r.solo &&
        v?.qid === r.questionId &&
        typeof v.text === "string"
      ) {
        if (
          r.guides[id] ||
          records.blocked(id, v.to) ||
          v.to === id ||
          !r.players.some((p) => p.id === v.to) ||
          v.to in r.answers ||
          !v.text.trim() ||
          (r.active && r.active !== v.to)
        )
          return fail("Нельзя отправить подсказку");
        r.guides[id] = v.to;
        (r.tips[v.to] ??= []).push({
          from: id,
          name,
          text: v.text.trim().slice(0, 120),
        });
      } else if (
        act === "readTip" &&
        r.tips[id]?.length &&
        !(id in r.answers)
      ) {
        r.viewed[id] = true;
      } else if (r.solo && act === "confirm" && id in r.answers) reveal(r);
      else if (
        act === "change" &&
        active &&
        id in r.answers &&
        !r.changed[id] &&
        Number.isInteger(v) &&
        v >= 0 &&
        v < r.options.length &&
        r.authors?.[v] !== id &&
        v !== r.answers[id] &&
        !r.hidden.includes(v) &&
        r.detected?.[id] !== v
      ) {
        r.answers[id] = v;
        r.changed[id] = true;
      } else if (lead && act === "show") reveal(r);
      else if (
        act === "answer" &&
        !host &&
        Number.isInteger(v) &&
        v >= 0 &&
        v < r.options.length &&
        r.authors?.[v] !== id &&
        !r.hidden.includes(v) &&
        r.detected?.[id] !== v
      ) {
        if (active && !(id in r.answers)) {
          r.answers[id] = v;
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
    const previous = s.room;
    s.room = r;
    if (previous && previous !== r) broadcast(previous);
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
