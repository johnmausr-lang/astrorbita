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

match(true)
  .then(() => match(false))
  .then(era)
  .finally(() => {
    sockets.forEach((s) => s.close());
    server.kill();
  });
