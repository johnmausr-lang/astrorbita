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
    const ranked = +(!r.solo && finished && players.length > 1);
    const mode = r.era
      ? "Машина времени"
      : r.classic
        ? "По очереди"
        : "Все вместе";
    db.exec("BEGIN");
    try {
      for (const p of players) {
        const won = +(ranked && p.score === best && best > 0);
        db.prepare("INSERT INTO results VALUES(?,?,?,?,?,?,?,?,?,?,?)").run(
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
        if (ranked)
          db.prepare(
            "UPDATE users SET games=games+1,best=max(best,?) WHERE id=?",
          ).run(p.score, p.id);
      }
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
        mine: player === id,
      })),
    };
  }
  function profile(id) {
    const history = db
      .prepare(
        "SELECT stamp,mode,topic,avatar,score,won,run,ranked,log FROM results WHERE player=? ORDER BY stamp DESC,rowid DESC",
      )
      .all(id);
    return history.map((h) => ({ ...h, log: JSON.parse(h.log) }));
  }
  return { remember, resume, save, ranking, profile };
};
