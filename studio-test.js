const { chromium } = require("playwright-core"),
  { io } = require("socket.io-client"),
  assert = require("node:assert/strict");
(async () => {
  const url = process.env.URL || "http://localhost:3000";
  const b = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-webgl"],
  });
  const sockets = [];
  try {
    const p = await b.newPage({
      viewport: { width: 1366, height: 850 },
      reducedMotion: "reduce",
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.setDefaultTimeout(9000);
    await p.goto(url, { waitUntil: "networkidle" });
    await p.click(".primary");
    await p.fill("#nick", "Алексей");
    await p.click("dialog .primary");
    await p.click("text=Все вместе");
    await p.selectOption("#topic", "Русский рэп");
    await p.click("dialog .primary");
    const code = await p.innerText(".code");
    for (let name of [
      "Лиза",
      "Макс",
      "Мария",
      "Никита",
      "Аня",
      "Ваня",
      "Люся",
      "Михаил",
      "Алина",
      "Оля",
    ]) {
      const s = io(url);
      sockets.push(s);
      s.on("user", () => s.emit("act", "join", code));
      s.emit("auth", { guest: true, name });
    }
    await p.waitForFunction(() => r.players.length === 10);
    await p.click("text=Начать игру");
    await p.waitForFunction(
      () => voice.currentTime > 0 && !voice.paused && r.phase === "play",
    );
    assert.equal(await p.locator(".seat").count(), 11);
    await p.click(".repeat");
    await p.waitForFunction(() => voice.currentTime > 0 && !voice.paused);
    await p.screenshot({ path: "/tmp/multi.png" });
    await p.setViewportSize({ width: 375, height: 812 });
    await p.evaluate(() => scrollTo(0, 0));
    await p.screenshot({ path: "/tmp/small.png" });
    assert.equal(await p.evaluate(() => document.body.scrollWidth), 375);
    await p.click("#sound");
    await p.locator("dialog input").last().fill("0");
    assert.equal(await p.evaluate(() => voice.volume), 0);
    assert.deepEqual(errors, []);
    console.log(
      "OK, 10 players, host, narration, replay, mute and mobile layout",
    );
  } finally {
    sockets.forEach((s) => s.close());
    await b.close();
  }
})();
