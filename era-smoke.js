const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  let browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-webgl"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(25000);
    p.on("pageerror", console.error);
    await p.goto(process.env.URL || "http://localhost:3000", {
      waitUntil: "networkidle",
    });
    await p.click("text=Тренировка");
    await p.fill("#nick", "Пилот");
    await p.click("dialog .primary");
    assert(
      await p
        .locator("#topic option")
        .allTextContents()
        .then((x) => x.includes("Русский рэп")),
    );
    await p.click('dialog button:text("Машина времени")');
    await p.waitForSelector(".years");
    await p.screenshot({ path: "/tmp/vote.png", fullPage: true });
    for (let i = 0; i < 30; i++) {
      if ([0, 8, 16].includes(i))
        await p.locator(".years button").first().click();
      if (i === 0) await p.click(".multiplier");
      await p.locator(".answer").first().click();
      await p.click("text=Подтвердить ответ");
      await p.click("text=Далее");
    }
    await p.click("text=Разбор ответов");
    await p.waitForSelector(".tiles");
    await p.screenshot({ path: "/tmp/cab.png" });
    assert.equal(await p.locator(".review").count(), 30);
    assert.equal(await p.evaluate(() => document.body.scrollWidth), 390);
    await p.click(".close");
    await p.click('header button:text("Рейтинг")');
    await p.click('dialog button:text("Персонажи")');
    assert.equal(await p.locator(".castlist button").count(), 11);
    await p.locator(".castlist button").first().click();
    await p.waitForSelector('dialog h3:text("За персонажа")');
    console.log("OK мобильный кабинет и тренировка");
  } finally {
    await browser.close();
  }
})();
