// Renders the LinkedIn banner, the landing-page square and the app icons from the published boundaries.
// Run from the repository root:  node graphics/build.js   (requires Playwright with Chromium)
const {chromium} = require("playwright"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), site = path.join(root, "site");
const geo = JSON.parse(fs.readFileSync(path.join(site, "data/council.geojson")));
const mark = fs.readFileSync(path.join(site, "assets/mark-palladian.svg"), "utf8");
const font = fs.readFileSync(path.join(site, "fonts/InstrumentSans-Variable.woff2")).toString("base64");
const k = Math.cos(40.7 * Math.PI / 180), X = lon => (lon + 74.26) * k * 1700, Y = lat => (40.92 - lat) * 1700;
const lit = {1: "#ffb162", 33: "#eee9df", 26: "#a35139", 8: "#c9c1b1", 39: "#c9c1b1"};
const d = g => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map(p => p.map(r => "M" + r.map(([x, y]) => X(x).toFixed(1) + " " + Y(y).toFixed(1)).join("L") + "Z").join("")).join("");
const map = `<svg class="map" viewBox="0 0 735 730"><g stroke="#8a96a3" stroke-width="1.1" stroke-linejoin="round">${geo.features.map(f => `<path d="${d(f.geometry)}" fill="${lit[f.id] || "#2c3b4d"}"/>`).join("")}</g></svg>`;
const page = (w, h, css) => `<!DOCTYPE html><meta charset="utf-8"><style>@font-face{font-family:IS;src:url(data:font/woff2;base64,${font});font-weight:400 700}
*{box-sizing:border-box;margin:0}body{width:${w}px;height:${h}px;background:#1b2632;color:#eee9df;font-family:IS;position:relative;overflow:hidden}
h1{font-weight:500;letter-spacing:-.035em;line-height:1.02;position:absolute}
mark{color:#1b2632;padding:0 .1em;margin-left:-.1em;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 40' preserveAspectRatio='none'%3E%3Cpath d='M3 9 C40 4 90 7 140 5 S190 6 197 8 L198 31 C160 35 110 33 70 36 S15 34 2 33 Z' fill='%23FFB162'/%3E%3C/svg%3E") 0 60%/100% 96% no-repeat}
p{position:absolute;line-height:1.35}.map{position:absolute}.logo{position:absolute;display:flex;align-items:center;gap:.9em;font-weight:500;letter-spacing:.18em;white-space:nowrap}.logo svg{flex:none}${css}</style>
${map}<h1>Smart NYC<br><mark>Green Book</mark></h1><p>Find who represents any<br>New York City address</p><div class="logo">${mark}BUILD UPSTREAM SOLUTIONS</div>`;
const icon = n => `<style>body{margin:0;background:#1b2632;width:${n}px;height:${n}px;display:grid;place-items:center}svg{width:70%;height:70%}</style>${mark}`;
const jobs = [
  ["linkedin-banner.png", 1200, 627, 2, page(1200, 627, "h1{left:64px;top:96px;font-size:92px}p{left:66px;top:318px;font-size:32px}.logo{left:64px;bottom:56px;font-size:17px}.logo svg{width:68px;height:68px}.map{right:24px;top:22px;height:584px;width:588px}")],
  ["landing-square.png", 1200, 1200, 2, page(1200, 1200, "h1{left:80px;top:76px;font-size:132px}p{left:84px;top:384px;font-size:40px}.logo{left:80px;bottom:72px;font-size:22px}.logo svg{width:88px;height:88px}.map{right:44px;top:300px;height:730px;width:735px}")],
  ["icon-512.png", 512, 512, 1, icon(512)], ["icon-192.png", 192, 192, 1, icon(192)]];
(async () => {
  const b = await chromium.launch();
  await Promise.all(jobs.map(async ([name, width, height, deviceScaleFactor, html]) => {
    const p = await b.newPage({viewport: {width, height}, deviceScaleFactor});
    await p.setContent(html); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({path: path.join(site, "assets", name)});
  }));
  await b.close();
})();
