const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-webgl"],
  });
  try {
    const errors = [];
    const [h, a, c] = await Promise.all(
      ["Лера", "Никита", "Алиса"].map(async (name, i) => {
        const p = await b.newPage({
          viewport: i
            ? { width: 390, height: 844 }
            : { width: 1280, height: 890 },
        });
        p.on("pageerror", (e) => {
          errors.push(e);
          console.log(String(e));
        });
        p.on("response", (x) => {
          if (x.status() >= 400) console.log(x.status(), x.url());
        });
        p.setDefaultTimeout(30000);
        await p.goto(process.env.URL || "http://localhost:3194", {
          waitUntil: "networkidle",
        });
        await p.click(i ? "text=Войти по коду" : "text=Большое шоу");
        await p.fill("#nick", name);
        await p.click("dialog .primary");
        return p;
      }),
    );
    await h.click("text=Создать шоу");
    const code = await h.locator(".code").innerText();
    for (const p of [a, c]) {
      await p.fill("#code", code);
      await p.press("#code", "Enter");
    }
    await h.click("text=Начать игру");
    for (let i = 0; i < 30; i++) {
      if (i && i % 5 === 0) {
        await a.locator(".topics button").first().click();
        if (i === 5)
          await h.screenshot({ path: "/tmp/voting.jpg", fullPage: true });
        await h.click("text=Открыть этап");
      }
      if (i >= 15 && i < 20) {
        await a.fill("#fiction", "<Живая версия>");
        await c.fill("#fiction", "Моя версия");
        await c.click("text=Отправить версию");
        await a.waitForSelector("text=Получено версий 1");
        assert.equal(await a.inputValue("#fiction"), "<Живая версия>");
        if (i === 15)
          await a.screenshot({ path: "/tmp/write.jpg", fullPage: true });
        await a.click("text=Отправить версию");
        await h.waitForSelector("text=Получено версий 2");
        await h.click("text=Открыть голосование");
      }
      await a.waitForFunction((i) => r.i === i && r.phase === "play", i);
      if (i === 5) {
        await a.screenshot({ path: "/tmp/question.jpg", fullPage: true });
        assert(
          await a
            .locator(".illustration")
            .evaluate((e) => e.style.backgroundImage.includes("memes")),
        );
      }
      await a
        .locator(".answer:enabled")
        .first()
        .evaluate((e) => e.click());
      await a.waitForFunction(() => r.answer != null);
      await h.locator("text=Раскрыть ответ").evaluate((e) => e.click());
      await h.locator("text=Далее").evaluate((e) => e.click());
    }
    await h.click("text=Начать заново");
    assert.equal(await h.locator(".code").innerText(), code);
    assert.deepEqual(errors, []);
    console.log("OK browser 30 questions, QR lobby, 5 votes, drafts, rematch");
  } finally {
    await b.close();
  }
})();
