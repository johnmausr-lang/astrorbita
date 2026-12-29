const { chromium } = require("playwright-core");
(async () => {
  const b = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1080, height: 800 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("response", (x) => {
      if (x.status() >= 400) console.log(x.status(), x.url());
    });
    p.setDefaultTimeout(45000);
    await p.goto(process.env.URL || "http://localhost:3195", {
      waitUntil: "domcontentloaded",
    });
    await p.waitForFunction(() => window.moveStudio && cfg);
    await p.evaluate(() => {
      window.moveStudio("break", 5);
    });
    await p.waitForSelector("#studio canvas");
    await p.waitForTimeout(3600);
    await p.screenshot({ path: "/tmp/cam.jpg" });
    if (errors.length) throw Error(errors);
    console.log("OK GLB canvas");
  } finally {
    await b.close();
  }
})();
