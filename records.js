const { createHash } = require("node:crypto");
const digest = (k) => createHash("sha256").update(k).digest("hex");
module.exports = function records(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS guests(token TEXT PRIMARY KEY,id TEXT UNIQUE,name TEXT);
CREATE TABLE IF NOT EXISTS results(
 player TEXT,name TEXT,stamp INTEGER,mode TEXT,topic TEXT,avatar INTEGER,score INTEGER,won INTEGER,run INTEGER,ranked INTEGER,log TEXT
);
CREATE INDEX IF NOT EXISTS byPlayer ON results(player,stamp);
CREATE INDEX IF NOT EXISTS byCharacter ON results(ranked,avatar,player);`);
  db.exec(`
CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT, coins INTEGER DEFAULT 0, owned TEXT DEFAULT '[]', frame TEXT DEFAULT 'plain', theme TEXT DEFAULT 'sky', image BLOB, rev INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS game_details (result INTEGER PRIMARY KEY, room TEXT, game INTEGER, roster INTEGER, coins INTEGER, finished INTEGER, opponents TEXT);
CREATE TABLE IF NOT EXISTS honors (id TEXT, badge TEXT, earned INTEGER, PRIMARY KEY (id,badge));
INSERT OR IGNORE INTO accounts(id,name) SELECT player,name FROM results;
`);
  const items = [
    ["plain", "frame", "Классика", 0],
    ["solar", "frame", "Корона", 30],
    ["ice", "frame", "Ледяное сияние", 60],
    ["pulse", "frame", "Пульсар", 120],
    ["sky", "theme", "Полночь", 0],
    ["forest", "theme", "Изумруд", 50],
    ["dawn", "theme", "Закат", 90],
    ["cosmos", "theme", "Космос", 150],
  ].map(([key, type, title, price]) => ({ key, type, title, price }));
  const badges = [
    ["start", "Дебют", "Завершить игру", (s) => s.complete > 0],
    ["run", "В ударе", "5 верных ответов подряд", (s) => s.run >= 5],
    ["pure", "Без помощи", "10 чистых ответов за матч", (s) => s.clean >= 10],
    ["win", "Чемпион", "Победить в зачётной игре", (s) => s.wins > 0],
    ["memes", "Мемолог", "10 верных ответов по мемам", (s) => s.memes >= 10],
    ["hundred", "Знаток", "100 верных ответов", (s) => s.correct >= 100],
    ["rich", "Миллион", "Набрать миллион за игру", (s) => s.best === 1000000],
    ["ten", "Марафон", "Завершить 10 игр", (s) => s.complete >= 10],
  ];
  const categories = [
    "Мемы",
    "Хиты 2000-х",
    "Русский рэп",
    "История",
    "География",
    "Наука",
    "Культура",
    "Кино",
    "Спорт",
    "Живопись",
    "Мир животных",
    "Химия",
    "Счёт в уме",
    "Флаги",
    "Книжная полка",
    "Английский",
    "Музыка и сцена",
    "1980-е",
    "1990-е",
    "2000-е",
    "2010-е",
    "2020-е",
    "Города мира",
  ];
  for (const [i, t] of categories.entries())
    for (const [n, title] of [
      [5, "Знакомство"],
      [25, "Знаток"],
      [50, "Эксперт"],
      [100, "Мастер"],
    ])
      badges.push([
        "topic" + i + "-" + n,
        t + " · " + title,
        n + " верных ответов в теме",
        (s) => s.byTopic[t] >= n,
      ]);
  db.exec(
    "CREATE TABLE IF NOT EXISTS links(owner TEXT,peer TEXT,status TEXT, PRIMARY KEY(owner,peer))",
  );
  function blocked(a, b) {
    return (
      typeof b !== "string" ||
      !!db
        .prepare(
          "SELECT 1 FROM links WHERE status='block' AND ((owner=? AND peer=?) OR (owner=? AND peer=?))",
        )
        .get(a, b, b, a)
    );
  }
  function circle(a, b, action) {
    if (typeof b === "string" && b !== a && get(b)) {
      if (action === "block" || (action === "add" && !blocked(a, b)))
        db.prepare("INSERT OR REPLACE INTO links VALUES(?,?,?)").run(
          a,
          b,
          action,
        );
      if (action === "remove" || action === "block")
        db.prepare(
          "DELETE FROM links WHERE owner=? AND peer=? AND status='add'",
        ).run(b, a);
      if (action === "remove")
        db.prepare("DELETE FROM links WHERE owner=? AND peer=?").run(a, b);
    }
    return db
      .prepare(
        "SELECT id,name,(SELECT status FROM links WHERE owner=? AND peer=id) mine,(SELECT status FROM links WHERE peer=? AND owner=id) theirs FROM accounts WHERE id IN (SELECT peer FROM links WHERE owner=? UNION SELECT owner FROM links WHERE peer=? AND status='add')",
      )
      .all(a, a, a, a)
      .filter((x) => x.mine === "block" || x.theirs !== "block")
      .map((x) => ({
        ...x,
        theirs: x.theirs === "block" ? null : x.theirs,
        mutual: x.mine === "add" && x.theirs === "add",
      }));
  }
  function register(u) {
    db.prepare("INSERT OR IGNORE INTO accounts(id,name) VALUES (?,?)").run(
      u.id,
      u.name,
    );
  }
  function get(id) {
    return db
      .prepare(
        "SELECT id,name,coins,owned,frame,theme,rev,image IS NOT NULL as photo FROM accounts WHERE id=?",
      )
      .get(id);
  }
  function avatar(id, buf) {
    if (
      buf !== null &&
      (!Buffer.isBuffer(buf) ||
        buf.length < 64 ||
        buf.length > 65536 ||
        buf.readUInt16BE() !== 65496 ||
        buf.readUInt16BE(buf.length - 2) !== 65497)
    )
      return false;
    db.prepare("UPDATE accounts SET image=?,rev=rev+1 WHERE id=?").run(buf, id);
    return true;
  }
  function shop(id, key) {
    const item = items.find((v) => v.key === key);
    if (!item) return false;
    const a = get(id),
      owned = JSON.parse(a.owned),
      cost = owned.includes(key) ? 0 : item.price;
    if (a.coins < cost) return false;
    if (cost) owned.push(key);
    return !!db
      .prepare(
        "UPDATE accounts SET coins=coins-?,owned=?," +
          item.type +
          "=? WHERE id=? AND coins>=?",
      )
      .run(cost, JSON.stringify(owned), key, id, cost).changes;
  }
  function summary(games) {
    let s = {
      byTopic: {},
      games: games.length,
      complete: 0,
      wins: 0,
      best: 0,
      run: 0,
      correct: 0,
      total: 0,
      clean: 0,
      pure: 0,
      memes: 0,
    };
    for (const h of games) {
      s.complete += h.finished ?? 1;
      s.wins += h.won;
      s.best = Math.max(s.best, h.score);
      s.run = Math.max(s.run, h.run);
      let clean = 0;
      for (const a of h.log) {
        s.total++;
        if (a.correct) {
          s.correct++;
          s.byTopic[a.cat] = (s.byTopic[a.cat] || 0) + 1;
          if (!a.helps && !a.changed && !a.tip) clean++;
          if (a.cat === "Мемы") s.memes++;
        }
      }
      s.pure += clean;
      s.clean = Math.max(s.clean, clean);
    }
    return s;
  }
  function card(id, viewer) {
    const a = get(id);
    if (!a) return;
    const mine = id === viewer;
    const earned = db
      .prepare("SELECT badge,earned FROM honors WHERE id=?")
      .all(id);
    const games = profile(id),
      stats = summary(games),
      eligible = summary(games.filter((g) => g.finished !== 0));
    return {
      id,
      name: a.name,
      avatar: games[0]?.avatar || 2,
      frame: a.frame,
      theme: a.theme,
      photo: a.photo,
      rev: a.rev,
      level: 1 + Math.floor((eligible.correct + eligible.wins * 10) / 25),
      stats,
      badges: badges.map(([key, title, desc, test]) => ({
        title,
        desc,
        earned: earned.find((b) => b.badge === key)?.earned || test(eligible),
      })),
      ...(mine ? { coins: a.coins, items, owned: JSON.parse(a.owned) } : {}),
    };
  }
  function payout(r, p, won, finished, result) {
    const correct = p.log.filter((x) => x.correct).length;
    const award =
      finished && !r.pack ? correct * (r.solo ? 1 : 2) + won * 25 : 0;
    p.earned = award;
    p.unlocked = [];
    db.prepare("INSERT INTO game_details VALUES(?,?,?,?,?,?,?)").run(
      result,
      r.code,
      r.number,
      r.players.length,
      award,
      +finished,
      JSON.stringify(r.players.map((q) => q.name)),
    );
    if (!finished) return;
    const stats = summary(profile(p.id).filter((g) => g.finished !== 0));
    for (const [key, title, desc, test] of badges) {
      if (
        test(stats) &&
        db
          .prepare("INSERT OR IGNORE INTO honors VALUES(?,?,?)")
          .run(p.id, key, Date.now()).changes
      )
        p.unlocked.push(title);
    }
    db.prepare("UPDATE accounts SET coins=coins+? WHERE id=?").run(award, p.id);
  }

  function remember(k, u) {
    db.prepare("INSERT OR IGNORE INTO guests VALUES(?,?,?)").run(
      digest(k),
      u.id,
      u.name,
    );
  }
  function resume(k) {
    if (typeof k !== "string" || k.length !== 36) return;
    const g = db
      .prepare("SELECT id,name FROM guests WHERE token=?")
      .get(digest(k));
    if (g) return { ...g, guest: true };
  }
  function save(r, finished) {
    const players = r.players.filter((p) => p.log?.length);
    const best = Math.max(...players.map((p) => p.score));
    const ranked = +(!r.pack && !r.solo && finished && players.length > 1);
    const sums = [0, 1].map((t) =>
      players.filter((p) => p.team === t).reduce((s, p) => s + p.score, 0),
    );
    const mode = r.teams
      ? "Командное шоу"
      : r.big
        ? "Большое шоу"
        : r.era
          ? "Машина времени"
          : r.classic
            ? "По очереди"
            : "Все вместе";
    db.exec("BEGIN");
    try {
      for (const p of players) {
        const won = +(
          ranked &&
          (r.teams ? sums[p.team] > sums[1 - p.team] : p.score === best) &&
          best > 0
        );
        const inserted = db
          .prepare("INSERT INTO results VALUES(?,?,?,?,?,?,?,?,?,?,?)")
          .run(
            p.id,
            p.name,
            Date.now(),
            (r.solo ? "Тренировка · " : "") + mode,
            r.topic,
            p.avatar,
            p.score,
            won,
            p.bestRun || 0,
            ranked,
            JSON.stringify(p.log),
          );
        payout(r, p, won, finished, inserted.lastInsertRowid);
        if (ranked)
          db.prepare(
            "UPDATE users SET games=games+1,best=max(best,?) WHERE id=?",
          ).run(p.score, p.id);
      }
      db.prepare("INSERT OR REPLACE INTO rooms VALUES(?,?,?)").run(
        r.code,
        Date.now(),
        JSON.stringify({ ...r, seen: [...(r.seen || [])] }),
      );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function ranking(id, avatar) {
    if (!Number.isInteger(avatar) || avatar < 0 || avatar > 11) return;
    const rows = db
      .prepare(
        `SELECT player,name, MAX(score) best,SUM(won) wins,COUNT(*) games FROM results WHERE ranked=1 AND (?=0 OR avatar=?) GROUP BY player ORDER BY best DESC,wins DESC,games ASC,name`,
      )
      .all(avatar, avatar);
    const cast = db
      .prepare(
        "SELECT avatar,MAX(score) best,SUM(won) wins,COUNT(*) games FROM results WHERE ranked=1 GROUP BY avatar ORDER BY wins DESC,best DESC",
      )
      .all();
    return {
      avatar,
      cast,
      rows: rows.map(({ player, ...rest }) => ({
        ...rest,
        id: player,
        mine: player === id,
      })),
    };
  }
  function profile(id) {
    const history = db
      .prepare(
        "SELECT stamp,mode,topic,avatar,score,won,run,ranked,log,d.room,d.game,d.roster,d.coins,d.finished,d.opponents FROM results r LEFT JOIN game_details d ON d.result=r.rowid WHERE player=? ORDER BY stamp DESC,r.rowid DESC",
      )
      .all(id);
    return history.map((h) => ({ ...h, log: JSON.parse(h.log) }));
  }
  return {
    circle,
    blocked,
    register,
    avatar,
    card,
    shop,
    get,
    remember,
    resume,
    save,
    ranking,
    profile,
  };
};
