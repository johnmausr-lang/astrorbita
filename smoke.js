const { chromium } = require("playwright-core");
(async () => {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage();
    page.on("pageerror", console.error);
    page.setDefaultTimeout(20000);
    await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
    await page.screenshot({ path: "/tmp/front.png" });
    await page.click(".primary");
    await page.fill("#nick", "Ведущий");
    await page.click("dialog .primary");
    await page.selectOption("#topic", "Мемы");
    await page.click("dialog .primary");
    await page.waitForSelector(".code");
    const p = await browser.newPage({ viewport: { width: 375, height: 780 } });
    p.on("pageerror", console.error);
    p.setDefaultTimeout(20000);
    await p.goto(page.url());
    await p.fill("#nick", "Участник");
    await p.click("dialog .primary");
    await p.click("dialog button[type=submit],dialog form .primary");
    await page.click("text=Выбрать");
    await p.click(".answer");
    await page.click("text=Раскрыть ответ");
    await p.waitForSelector(".good");
    console.log(
      "mobile width",
      await p.evaluate(() => document.body.scrollWidth),
    );
  } finally {
    await browser.close();
  }
})();
