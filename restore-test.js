const { fork } = require("node:child_process"),
  { io } = require("socket.io-client"),
  assert = require("node:assert/strict");
const port = 22000 + Math.floor(Math.random() * 5000),
  url = "http://localhost:" + port;
const db = require("node:fs").mkdtempSync("/tmp/restore-") + "/quiz.db";
let server;
const start = () =>
  (server = fork("./server.js", [], {
    env: { ...process.env, PORT: port, SMTP_URL: "", DB: db },
  }));
const stop = () =>
  new Promise((res) => {
    server.once("exit", res);
    server.kill();
  });
function connected(key) {
  const s = io(url, { auth: { key } });
  s.on("state", (r) => (s.r = r));
  s.on("user", (u) => (s.u = u));
  if (!key) s.emit("auth", { guest: true, name: "Тест" });
  s.act = (a, v) => s.emit("act", a, v);
  return s;
}
async function wait(f) {
  for (let i = 0; i < 800; i++) {
    if (f()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw Error(String(f));
}
(async () => {
  let h, a;
  try {
    start();
    h = connected();
    a = connected();
    await wait(() => h.u && a.u);
    h.act("create", { topic: "Общие знания" });
    await wait(() => h.r);
    const code = h.r.code;
    h.act("screen");
    a.act("join", code);
    await wait(() => h.r.players.length && h.r.screen);
    h.act("start");
    await wait(() => a.r.phase === "play");
    assert.equal(h.r.right, undefined);
    a.act("answer", 0);
    await wait(() => a.r.answer === 0);
    h.act("timer");
    await wait(() => a.r.until);
    const q = a.r.q;
    h.close();
    a.close();
    await stop();
    start();
    h = connected(h.u.key);
    a = connected(a.u.key);
    await wait(() => h.u && a.u);
    for (let s of [h, a]) s.act("join", code);
    await wait(() => a.r?.director === h.u.id);
    assert(a.r.left > 0 && a.r.answer === 0 && a.r.q === q);
    h.act("timer");
    h.act("show");
    await wait(() => a.r.phase === "show");
    assert(Number.isInteger(a.r.right));
    console.log("OK restart/resume, answers, pause, screen");
  } finally {
    h?.close();
    a?.close();
    await stop();
  }
})();
