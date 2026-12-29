const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-webgl"],
  });
  try {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.setDefaultTimeout(25000);
    await p.goto(process.env.URL || "http://localhost:3000", {
      waitUntil: "networkidle",
    });
    await p.click("text=Тренировка");
    await p.fill("#nick", "Марина");
    await p.click("dialog .primary");
    await p.selectOption("#topic", "Мемы");
    await p.click("dialog .primary");
    await p.waitForSelector(".qpanel");
    await p.waitForTimeout(300);
    await p.screenshot({ path: "/tmp/meme.png", fullPage: true });
    await p.click(".illustration");
    await p.waitForSelector(".largeArt");
    await p.click(".close");
    await p.locator(".answer").first().click();
    await p.click("text=Перевыбор ·");
    await p.locator("dialog .stack button:not(:disabled)").first().click();
    await p.click("text=Подтвердить ответ");
    await p.waitForSelector(".good");
    await p.click("text=Далее");
    await p.click("#account");
    await p.click("text=Аватар");
    await p.setInputFiles("#photoFile", "web/cards.png");
    await p.click("text=Сохранить");
    await p.waitForSelector('.identity img[src^="/portrait"]');
    await p.waitForFunction(
      () => document.querySelector(".identity img").naturalWidth === 192,
    );
    await p.screenshot({ path: "/tmp/personal.png" });
    await p.click('button:text("Магазин")');
    await p.waitForSelector(".goods");
    await p.screenshot({ path: "/tmp/store.png" });
    assert.equal(await p.evaluate(() => document.body.scrollWidth), 390);
    assert.deepEqual(errors, []);
    console.log("OK illustrations, change, avatar and store");
  } finally {
    await b.close();
  }
})();
