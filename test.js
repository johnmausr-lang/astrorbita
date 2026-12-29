const { io } = require("socket.io-client"),
  assert = require("node:assert/strict");
const sockets = [];
const port = 32000 + Math.floor(Math.random() * 20000);
const server = require("node:child_process").fork("./server.js", [], {
  env: { ...process.env, PORT: port, SMTP_URL: "", DB: ":memory:" },
});
async function wait(f) {
  for (let i = 0; i < 500; i++) {
    if (f()) return;
    await new Promise((ok) => setTimeout(ok, 10));
  }
  throw Error(f.toString());
}
async function match(classic) {
  const all = Array.from({ length: 12 }, (_, i) => {
    const s = io("http://localhost:" + port);
    sockets.push(s);
    s.on("user", (u) => (s.id2 = u.id));
    s.on("state", (v) => (s.r = v));
    s.on("warn", (m) => (s.error = m));
    s.emit("auth", { guest: true, name: "Тест " + i });
    s.act = (a, v) => s.emit("act", a, v);
    return s;
  });
  const [h, a, b] = all;
  await wait(() => all.every((s) => s.id2));
  h.act("create", { classic, topic: classic ? "Мемы" : "Хиты 2000-х" });
  await wait(() => h.r);
  for (const s of all.slice(1, 11)) s.act("join", h.r.code);
  await wait(() => h.r.players.length === 10);
  all[11].act("join", h.r.code);
  await wait(() => all[11].error);
  assert.equal(new Set(h.r.players.map((p) => p.avatar)).size, 10);
  a.act("avatar", 11);
  await wait(() => h.r.players.some((p) => p.id === a.id2 && p.avatar === 11));
  h.act("start", a.id2);
  await wait(() => a.r.phase === "play" && h.r.phase === "play");
  assert.equal(a.r.right, undefined);
  if (classic) {
    b.act("answer", 1);
    await wait(() => a.r.players.find((p) => p.id === b.id2).answered);
    assert.deepEqual(a.r.counts, [0, 0, 0, 0]);
    assert.equal(a.r.players.find((p) => p.id === b.id2).choice, undefined);
    a.act("help", "hall");
    await wait(() => b.r.help === "hall");
    b.act("answer", 2);
    await wait(() => a.r.counts[2] === 1);
    a.act("help", "half");
    await wait(() => a.r.hidden.length === 2);
    a.act(
      "answer",
      a.r.options.findIndex(
        (_, i) => i !== h.r.right && !a.r.hidden.includes(i),
      ),
    );
    await wait(() => a.r.answer != null);
    h.act("show");
    h.act("next");
    await wait(() => h.r.phase === "pick");
    h.act("start", b.id2);
    await wait(() => b.r.active === b.id2);
    // Finish a full attempt, then miss exactly after each checkpoint.
    for (const [index, correct, score] of [
      [2, 30, 1000000],
      [3, 10, 1000],
      [4, 20, 32000],
    ]) {
      const player = all[index];
      if (index !== 2) h.act("start", player.id2);
      const questions = new Set();
      for (let i = 0; i < Math.min(30, correct + 1); i++) {
        await wait(
          () =>
            h.r.active === player.id2 && h.r.phase === "play" && h.r.i === i,
        );
        if (index === 2 && i === 29) {
          questions.add(h.r.q);
          player.act("help", "swap");
          await wait(() => h.r.used.includes("swap"));
        }
        assert(!questions.has(h.r.q));
        questions.add(h.r.q);
        player.act("answer", i === correct ? (h.r.right + 1) % 4 : h.r.right);
        await wait(() => h.r.players.find((p) => p.id === player.id2).answered);
        h.act("show");
        h.act("next");
      }
      await wait(() => h.r.phase === "pick");
      assert.equal(h.r.players.find((p) => p.id === player.id2).score, score);
    }
  } else {
    for (let i = 0; i < 30; i++) {
      await wait(() => h.r.phase === "play" && h.r.i === i);
      for (let s of all.slice(1, 11)) s.act("answer", h.r.right);
      await wait(() => h.r.players.every((p) => p.answered));
      h.act("show");
      h.act("next");
    }
    await wait(() => h.r.phase === "end");
    assert(h.r.players.every((p) => p.streak === 30));
    assert(h.r.players.every((p) => p.score === 1000000));
  }
  console.log("OK", h.r.topic);
}
async function era() {
  const [h, a, b] = sockets;
  h.act("create", { topic: "Общие знания", era: true });
  await wait(() => h.r.era);
  for (let s of [a, b]) s.act("join", h.r.code);
  await wait(() => h.r.players.length === 2);
  h.act("start");
  const questions = new Set();
  for (let i = 0; i < 30; i++) {
    if ([0, 8, 16].includes(i)) {
      await wait(() => h.r.phase === "ballot");
      assert.equal(h.r.choices.length, 5 - i / 8);
      a.act("decade", h.r.choices[0]);
      b.act("decade", h.r.choices[0]);
      await wait(() => h.r.totals[0] === 2);
      h.act("launch");
    }
    await wait(() => h.r.phase === "play" && h.r.i === i);
    questions.add(h.r.q);
    if (i < 3) a.act("boost");
    a.act("answer", h.r.right);
    b.act("answer", (h.r.right + 1) % 4);
    await wait(() => h.r.players.every((p) => p.answered));
    h.act("show");
    h.act("next");
  }
  await wait(() => a.r.phase === "end");
  assert.equal(questions.size, 30);
  assert.equal(a.r.route.length, 3);
  const mine = a.r.players.find((p) => p.id === a.id2);
  assert.equal(mine.score, 1000000);
  assert.equal(mine.boostCount, 2);
  assert(!mine.log);
  a.once("profile", (data) => (a.history = data));
  a.emit("profile");
  await wait(() => a.history);
  assert.equal(a.history[0].log.length, 30);
  assert.equal(a.history[0].won, 1);
  a.once("rank", (data) => (a.board = data));
  a.emit("rank", mine.avatar);
  await wait(() => a.board);
  assert(a.board.rows.some((row) => row.mine && row.best === 1000000));
  console.log("OK Машина времени, профиль, рейтинг");
}

async function series() {
  const [h, a, b] = sockets;
  const request = (s, key, data, event = key) =>
    new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error(key)), 4000);
      s.once(event, (...args) => {
        clearTimeout(timeout);
        resolve(args);
      });
      s.emit(key, data);
    });
  h.act("create", { topic: "Мемы", classic: false });
  await wait(() => h.r.phase === "lobby" && h.r.number === 1);
  const code = h.r.code;
  for (const player of [a, b]) player.act("join", code);
  await wait(() => h.r.players.length === 2);
  const [initial] = await request(a, "card", a.id2);
  for (let game = 1; game <= 10; game++) {
    if (game > 1) {
      h.act("again");
      await wait(() => h.r.phase === "lobby" && h.r.number === game);
      assert.equal(h.r.code, code);
      assert(h.r.players.every((p) => !p.score && !p.answered));
    }
    h.act("start");
    await wait(
      () => h.r.phase === "play" && a.r.phase === "play" && a.r.number === game,
    );
    if (game === 1) {
      b.act("whisper", {
        qid: h.r.questionId,
        to: a.id2,
        text: "Смотри на детали!",
      });
      await wait(() => a.r.incoming.length === 1);
      assert(!a.r.incoming[0].text);
      a.act("readTip");
      await wait(() => a.r.incoming[0].text === "Смотри на детали!");
      assert(!JSON.stringify(h.r).includes("Смотри на детали!"));
      a.act("answer", (h.r.right + 1) % 4);
      a.act("change", h.r.right);
      a.act("change", (h.r.right + 1) % 4);
      await wait(() => a.r.changed);
      h.act("show");
      await wait(() => h.r.phase === "show");
      assert.equal(h.r.players.find((p) => p.id === a.id2).score, 16000);
      for (let i = 1; i < 30; i++) {
        h.act("next");
        await wait(() => h.r.phase === "play" && h.r.i === i);
        a.act("answer", h.r.right);
        await wait(() => h.r.players.find((p) => p.id === a.id2).answered);
        h.act("show");
        await wait(() => h.r.phase === "show");
      }
      h.act("next");
    } else {
      a.act("answer", h.r.right);
      await wait(() => h.r.players.find((p) => p.id === a.id2).answered);
      h.act("show");
      h.act("end");
    }
    await wait(() => h.r.phase === "end");
  }
  h.act("again");
  const [history, account] = await request(a, "profile");
  assert.equal(h.r.number, 10);
  assert.equal(h.r.phase, "end");
  assert.equal(history.filter((x) => x.room === code).length, 10);
  const first = history.find((x) => x.room === code && x.game === 1);
  assert.equal(first.score, 996000);
  assert(first.log[0].changed && first.log[0].tip);
  assert.equal(account.coins, initial.coins + 85);
  assert(account.badges.some((x) => x.earned));
  const [other] = await request(b, "card", a.id2);
  assert(!("coins" in other) && !("owned" in other) && !("log" in other));
  const [buy] = await request(a, "shop", "solar", "card");
  assert.equal(buy.coins, account.coins - 30);
  const [again] = await request(a, "shop", "solar", "card");
  assert.equal(again.coins, buy.coins);
  console.log(
    "OK 10 games, private hints, change once, achievements, rewards, profile privacy and shop",
  );
}

async function showMatch() {
  const [h, a, b, ...rest] = sockets.slice(0, 11),
    players = [a, b, ...rest];
  h.act("create", { big: true, topic: "Общие знания" });
  await wait(() => h.r.phase === "lobby");
  assert.equal(h.r.big, true);
  for (const s of players) s.act("join", h.r.code);
  await wait(() => h.r.players.length === 10);
  h.act("start");
  const used = new Set();
  for (let i = 0; i < 30; i++) {
    if (i && i % 5 === 0) {
      await wait(() => a.r.phase === "break" && a.r.i === i);
      a.act("theme", a.r.choices[0]);
      b.act("theme", a.r.choices[1]);
      rest[0].act("theme", a.r.choices[1]);
      await wait(() => h.r.totals[0] === 1 && h.r.totals[1] === 2);
      h.act("launch");
    }
    if (i >= 15 && i < 20) {
      await wait(() => a.r.phase === "write" && a.r.i === i);
      assert(!a.r.options?.length);
      for (let j = 0; j < 10; j++)
        players[j].act("invent", { qid: a.r.questionId, text: "Версия " + j });
      await wait(() => h.r.written === 10);
      assert(!JSON.stringify(h.r).includes("Версия "));
      h.act("publish");
    }
    await wait(
      () =>
        a.r.phase === "play" &&
        a.r.i === i &&
        h.r.phase === "play" &&
        h.r.i === i,
    );
    assert(!used.has(a.r.q));
    used.add(a.r.q);
    assert.equal(a.r.right, undefined);
    if (i >= 5 && i < 10) assert.equal(a.r.cat, "Мемы");
    if (i >= 10 && i < 15) assert.equal(a.r.cat, "1990-е");
    if (i >= 20 && i < 25)
      assert(a.r.until > Date.now() && a.r.until <= Date.now() + 7000);
    if (i >= 15 && i < 20) {
      assert.equal(a.r.options.length, 11);
      assert.equal(a.r.authors, undefined);
      a.act("answer", a.r.own);
      b.act("answer", a.r.own);
    }
    a.act("answer", h.r.right);
    await wait(() => a.r.answer === h.r.right);
    if (i >= 15 && i < 20) await wait(() => b.r.answer === a.r.own);
    h.act("show");
    await wait(() => a.r.phase === "show");
    if (i >= 15 && i < 20) assert.equal(a.r.authors[a.r.own], a.id2);
    h.act("next");
  }
  await wait(() => a.r.phase === "end");
  assert.equal(a.r.players.find((p) => p.id === a.id2).score, 1000000);
  h.act("again");
  await wait(() => a.r.phase === "lobby");
  assert(a.r.big && a.r.number === 2);
  h.act("start");
  await wait(() => a.r.phase === "play" && a.r.number === 2);
  assert(!used.has(a.r.q) && a.r.players.every((p) => p.score === 0));
  console.log("OK big show with 10 players");
}
async function extras() {
  const [h, a, b, c, d] = sockets;
  const get = (s, k, ...args) =>
    new Promise((resolve, reject) => {
      let t = setTimeout(() => reject(Error(k)), 3000);
      s.once(k, (x) => {
        clearTimeout(t);
        resolve(x);
      });
      s.emit(k, ...args);
    });
  h.act("create", { big: true, teams: true, topic: "Общие знания" });
  await wait(() => h.r.phase === "lobby" && h.r.number === 1);
  assert(h.r.teams);
  for (const p of [a, b, c, d]) p.act("join", h.r.code);
  await wait(() => h.r.players.length === 4);
  h.act("start");
  await wait(() => a.r.phase === "play" && a.r.code === h.r.code);
  assert.equal(a.r.players.filter((p) => p.team === 0).length, 2);
  a.act("detect", a.r.questionId);
  await wait(() => a.r.hidden.length === 1);
  assert(!a.r.hidden.includes(h.r.right) && !b.r.hidden.length);
  a.act("answer", h.r.right);
  await wait(() => a.r.answer != null);
  h.act("show");
  await wait(() => a.r.phase === "show");
  h.disconnect();
  await wait(() => a.r.director === a.id2);
  a.act("next");
  await wait(() => a.r.i === 1);
  assert.equal(a.r.right, undefined);
  const card = await get(a, "card", b.id2);
  assert.equal(card.badges.length, 100);
  await get(a, "circle", b.id2, "add");
  const list = await get(b, "circle", a.id2, "add");
  assert(list.some((x) => x.id === a.id2 && x.mutual));
  a.act("create", {
    topic: "Общие знания",
    pack: Array.from({ length: 30 }, (_, i) => [
      "вопрос " + i,
      "да",
      "нет",
      "возможно",
      "точно",
    ]),
  });
  await wait(() => a.r.phase === "lobby");
  assert.equal(a.r.topic, "Свои вопросы");
  assert(!a.r.pack);
  b.act("join", a.r.code);
  await wait(() => a.r.players.length === 1);
  a.act("start");
  await wait(() => a.r.phase === "play");
  assert(a.r.q.startsWith("вопрос ") && !b.r.pack);
  console.log("OK teams, substitute director, ability, friends, editor");
}
match(true)
  .then(() => match(false))
  .then(era)
  .then(series)
  .then(showMatch)
  .then(extras)
  .finally(() => {
    sockets.forEach((s) => s.close());
    server.kill();
  });
