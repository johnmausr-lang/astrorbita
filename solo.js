const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    p.on("pageerror", console.error);
    p.setDefaultTimeout(18000);
    await p.goto(process.env.URL || "http://localhost:3000", {
      waitUntil: "networkidle",
    });
    await p.screenshot({ path: "/tmp/mobile.png" });
    await p.click("text=Тренировка");
    await p.fill("#nick", "Анна");
    await p.click("dialog .primary");
    await p.selectOption("#topic", "Хиты 2000-х");
    await p.click("dialog .primary");
    await p.click("text=Помощь зала");
    await p.waitForSelector(".poll");
    assert.equal(await p.evaluate(() => r.counts.reduce((x, y) => x + y)), 30);
    await p.screenshot({ path: "/tmp/training.png", fullPage: true });
    await p.click("text=50 на 50");
    await p.waitForSelector(".hide", { state: "attached" });
    await p.click(".answer:not(.hide)");
    await p.click("text=Подтвердить ответ");
    await p.waitForSelector(".good");
    console.log(
      await p.evaluate(() => [
        music.currentTime,
        document.body.scrollWidth,
        r.phase,
        Object.values(clips).map((a) => a.readyState),
      ]),
    );
    await p.click("text=Далее");
    await p.waitForFunction(() => r.phase === "end" || r.i === 1);
  } finally {
    await b.close();
  }
})();
