// Browser checks of the finished page. Run: node tests/site.test.js [folder]   (needs Playwright with Chromium)
// The address service and the street map are replaced by fixed replies, so the result does not depend on them.
const {chromium, devices} = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.resolve(process.argv[2] || path.join(__dirname, "../site"));
const types = {html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", geojson: "application/json", svg: "image/svg+xml", jpg: "image/jpeg", png: "image/png", woff2: "font/woff2", webmanifest: "application/manifest+json"};
const server = http.createServer((q, r) => {
  const f = path.join(root, path.normalize(decodeURIComponent(q.url.split("?")[0])).replace(/\/$/, "/index.html"));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, {"content-type": types[f.split(".").pop()] || "application/octet-stream"}); fs.createReadStream(f).pipe(r);
});
const book = JSON.parse(fs.readFileSync(path.join(root, "data/officials.json")));
const place = {features: [{geometry: {coordinates: [-74.010542, 40.708233]}, properties: {label: "120 B'WAY, New York, NY, USA", borough: "Manhattan"}}]};

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch();
  let failed = 0;
  const running = [];
  async function test(...args) { // four at a time
    while (running.length >= 4) await Promise.race(running);
    const t = run(...args).finally(() => running.splice(running.indexOf(t), 1)); running.push(t);
  }
  async function run(name, opts, url, fn) {
    const {search = place, ready = "html[data-ready]", ...ctxOpts} = opts;
    const ctx = await browser.newContext({viewport: {width: 1280, height: 800}, ...ctxOpts}), page = await ctx.newPage(), errors = [];
    page.on("pageerror", e => errors.push(String(e)));
    page.on("response", r => { if (r.url().startsWith(base) && r.status() >= 400) errors.push(r.status() + " " + r.url()); });
    await page.route("https://geosearch.planninglabs.nyc/**", r => search ? r.fulfill({json: search, headers: {"access-control-allow-origin": "*"}}) : r.abort());
    await page.route("https://tiles.openfreemap.org/**", r => r.abort());
    try {
      await page.goto(base + url); await page.waitForSelector(ready, {timeout: 20000});
      await fn(page); assert.deepStrictEqual(errors, []); console.log("pass  " + name);
    } catch (e) { failed++; console.log("FAIL  " + name + "\n      " + String(e.message).split("\n").slice(0, 6).join("\n      ")); }
    await ctx.close();
  }
  const has = async (page, sel, text) => page.locator(sel, {hasText: text}).first().waitFor({timeout: 8000});
  const D = book.districts;

  await test("the year is shown at the top", {}, "", async p => assert.strictEqual((await p.textContent("#year")).trim(), String(book.year)));
  await test("an address lists every representative", {}, "", async p => {
    await p.fill("#address", "120 Broadway"); await p.press("#address", "Enter");
    await has(p, "#here h2", "120 Broadway, Manhattan");
    for (const n of [D.council[1], D.community[101], D.assembly[65], D.senate[27], D.congress[10], book.boroughs[1].president, book.boroughs[1].attorney]) await has(p, "#here .name", n.name);
  });
  await test("a suggestion can be chosen with the keyboard", {}, "", async p => {
    await p.type("#address", "120 Broad"); await p.waitForSelector("#suggestions li"); await p.press("#address", "ArrowDown"); await p.press("#address", "Enter");
    await has(p, "#here .name", D.council[1].name); assert(await p.isHidden("#suggestions"));
  });
  await test("an unknown address gives a message", {search: {features: []}}, "", async p => { await p.fill("#address", "zzzz"); await p.press("#address", "Enter"); await has(p, "#status", "No New York City address"); });
  await test("a failed address service gives a message", {search: null}, "", async p => { await p.fill("#address", "120 Broadway"); await p.press("#address", "Enter"); await has(p, "#status", "did not respond"); });
  await test("a link with an address opens that place", {}, "?address=120%20Broadway", async p => has(p, "#here .name", D.council[1].name));
  await test("a link with a point and a layer opens both", {}, "?layer=community&lat=40.708233&lng=-74.010542", async p => { await has(p, "#here .name", D.community[101].name); assert.strictEqual(await p.inputValue("#layer"), "community"); await has(p, ".maplibregl-popup .name", D.community[101].name); });
  await test("the pointer shows a pop-up and a click keeps it", {}, "", async p => {
    const b = await p.locator("#map canvas").boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    let seen = false;
    for (let i = 0; i < 12 && !seen; i++) { await p.mouse.move(x + i * 6, y - i * 4); await p.waitForTimeout(150); seen = await p.locator(".maplibregl-popup.hover .name").count() > 0; if (seen) await p.mouse.click(x + i * 6, y - i * 4); }
    assert(seen, "no pop-up"); await p.waitForSelector(".maplibregl-popup:not(.hover) .name"); await p.waitForSelector("#here .name");
  });
  await test("every layer and district can be selected", {}, "", async p => {
    for (const k of ["council", "community", "assembly", "senate", "congress", "borough"]) {
      await p.selectOption("#layer", k);
      const ids = (await p.$$eval("#district option", o => o.map(x => x.value))).filter(Boolean);
      assert.strictEqual(ids.length, {council: 51, community: 59, assembly: 65, senate: 28, congress: 13, borough: 5}[k]);
      for (const id of ids) {
        await p.selectOption("#district", id);
        const want = k === "borough" ? book.boroughs[id].president.name : D[k][id].name;
        assert((await p.$$eval("#here .name", a => a.map(x => x.textContent))).includes(want), `${k} ${id}: ${want}`);
      }
    }
  });
  await test("outlines of other layers can be added", {}, "", async p => { for (const c of await p.locator("#outlines input").all()) { await c.scrollIntoViewIfNeeded().catch(() => {}); if (await c.isVisible()) await c.check(); else await c.evaluate(n => n.click()); assert(await c.isChecked()); } });
  await test("the officials list can be searched", {}, "", async p => {
    await p.click("#tab-city"); const all = await p.locator("#directory article:visible").count(); assert(all > 60, String(all));
    await p.fill("#filter", "comptroller"); await has(p, "#directory article:visible .name", book.citywide.find(r => /comptroller/i.test(r.title)).name);
    assert(await p.locator("#directory article:visible").count() < 6); await p.fill("#filter", "zzzz"); assert(await p.isVisible("#none"));
  });
  const pixel = {...devices["Pixel 7"], geolocation: {latitude: 40.6782, longitude: -73.9442}, permissions: ["geolocation"]};
  await test("on an Android phone, the location link lists its representatives", pixel, "?locate=1", async p => {
    await has(p, "#here h2", "Your location"); assert((await p.locator("#here .name").count()) >= 7);
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page is wider than the phone");
  });
  await test("on an Android phone, the location can be copied for the widget", {...pixel, permissions: ["geolocation", "clipboard-read", "clipboard-write"]}, "", async p => {
    await p.click("#locate"); await p.click(".send");
    await has(p, "#status", "Copied");
    assert.strictEqual(await p.evaluate(() => navigator.clipboard.readText()), "My location (40.67820, -73.94420)");
  });
  await test("every telephone number is a call link", pixel, "?locate=1", async p => {
    await p.waitForSelector("#here .name"); await p.click("#tab-city");
    const bad = await p.evaluate(() => { const out = [], w = document.createTreeWalker(document.getElementById("panel"), NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode());) if (/\d{3}-\d{3}-\d{4}/.test(n.data) && !/^tel:\+1\d{10}$/.test(n.parentElement.closest("a")?.getAttribute("href") || "")) out.push(n.data); return out; });
    assert.deepStrictEqual(bad, []); assert((await p.locator('#panel a[href^="tel:"]').count()) > 60);
  });
  for (const [device, opts] of [["a computer", {}], ["a phone", pixel]]) await test("the contact section and the AI disclosure end the page on " + device, opts, "", async p => {
    const text = await p.innerText("#disclosure"); for (const w of ["AI disclosure", "January 1", "may not be up to date", "no person has reviewed it"]) assert(text.includes(w), w);
    const links = await p.$$eval("#contact a", a => a.map(x => x.getAttribute("href"))); assert(links.length === 2 && links.every(h => h.startsWith("mailto:rob@buildupstreamsolutions.com?")), String(links));
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page is too wide");
    const [end, page, main] = await p.evaluate(() => [document.getElementById("disclosure").getBoundingClientRect().bottom + scrollY, document.documentElement.scrollHeight, document.getElementById("map").getBoundingClientRect().height]);
    assert(Math.abs(end - page) <= 1, `${end} of ${page}`); assert(main > 350, "the map is too small: " + main);
  });
  await test("links to other websites leave an embedding page intact", {}, "", async p => {
    const bad = await p.$$eval('a[href^="http"]', a => a.filter(x => !/^_(top|blank)$/.test(x.target)).map(x => x.href)); assert.deepStrictEqual(bad, []);
  });
  const called = /^tel:\+1(\d{10})$/, digits = n => n.replace(/\D/g, "");
  await test("the call page offers the official's number", {...pixel, ready: "#dial:not([hidden])"}, "call.html?office=council&district=36&dial=1", async p => {
    assert.strictEqual((await p.getAttribute("#dial", "href")).match(called)[1], digits(D.council[36].phone)); await has(p, "#name", D.council[36].name); assert(!p.url().includes("dial="), p.url());
  });
  await test("the call page ignores a number in the link", {...pixel, ready: "main.call"}, "call.html?office=constructor&district=1&phone=9005551212", async p => { await has(p, "#name", "No telephone number"); assert(await p.isHidden("#dial")); });
  await test("on a phone outside the city, a message says so", {...pixel, geolocation: {latitude: 42.65, longitude: -73.75}}, "?locate=1", async p => has(p, "#status", "outside New York City"));
  await test("a computer does not show the widget button", {}, "?lat=40.708233&lng=-74.010542", async p => { await p.waitForSelector("#here .name"); assert.strictEqual(await p.locator(".send").count(), 0); });
  await test("a refused location gives a message", {...pixel, permissions: []}, "?locate=1", async p => has(p, "#status", "Location permission was not granted"));
  await Promise.all(running); await browser.close(); server.close();
  console.log(failed ? `${failed} failed` : "all passed"); process.exit(failed ? 1 : 0);
})();
