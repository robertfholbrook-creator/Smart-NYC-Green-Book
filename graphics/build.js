// Renders the LinkedIn banner, the landing-page square and the app icons from the published boundaries.
// Run from the repository root:  node graphics/build.js   (requires Playwright with Chromium)
const {chromium} = require("playwright"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), site = path.join(root, "site");
const geo = JSON.parse(fs.readFileSync(path.join(site, "data/council.geojson")));
const mark = fs.readFileSync(path.join(site, "assets/mark-palladian.svg"), "utf8");
const ink = fs.readFileSync(path.join(site, "assets/mark-ink.svg"), "utf8");
const font = fs.readFileSync(path.join(site, "fonts/InstrumentSans-Variable.woff2")).toString("base64");
// The Android widget, cropped from a phone screenshot.
const widget = fs.readFileSync(path.join(__dirname, "widget.png")).toString("base64");
const k = Math.cos(40.7 * Math.PI / 180), X = lon => (lon + 74.26) * k * 1700, Y = lat => (40.92 - lat) * 1700;
// Boroughs are filled and City Council districts are drawn over them. One district is picked out, as the map does with a selected address.
const boroughs = JSON.parse(fs.readFileSync(path.join(site, "data/borough.geojson"))), picked = 1; // the district of 253 Broadway, shown in the widget
const tone = {1: "#2c3b4d", 2: "#8a929a", 3: "#2c3b4d", 4: "#5b6877", 5: "#b3b4af"};
const d = g => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map(p => p.map(r => "M" + r.map(([x, y]) => X(x).toFixed(1) + " " + Y(y).toFixed(1)).join("L") + "Z").join("")).join("");
const map = `<svg class="map" viewBox="0 0 735 730">${boroughs.features.map(f => `<path d="${d(f.geometry)}" fill="${tone[f.id]}"/>`).join("")}<g stroke="#eee9df" stroke-width="1.3" stroke-linejoin="round">${geo.features.map(f => `<path d="${d(f.geometry)}" fill="${+f.id === picked ? "#ffb162" : "none"}"/>`).join("")}</g></svg>`;
// The layout follows the other tool squares on the Build Upstream Solutions website.
const page = (w, h, css, logo = "") => `<!DOCTYPE html><meta charset="utf-8"><style>@font-face{font-family:IS;src:url(data:font/woff2;base64,${font});font-weight:400 700}
*{box-sizing:border-box;margin:0}body{width:${w}px;height:${h}px;background:#eee9df;color:#1b2632;font-family:IS;position:relative;overflow:hidden}
h1{font-weight:500;letter-spacing:-.03em;line-height:1;position:absolute;white-space:nowrap}
mark{color:inherit;padding:0 .07em;margin-left:-.07em;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 24' preserveAspectRatio='none'%3E%3Cpath d='M1 4 C40 1 90 3 140 2 S190 1 199 3 L200 20 C160 21 110 20 70 23 S15 23 0 21 Z' fill='%23F7B26A'/%3E%3C/svg%3E") 0 77%/100% 43% no-repeat}
p{position:absolute;line-height:1.24;color:#4a5664}.map{position:absolute}.go{position:absolute;display:flex;align-items:center;gap:.8em;background:#1b2632;color:#eee9df;font-weight:600;letter-spacing:.13em;white-space:nowrap}
.logo{position:absolute;display:flex;align-items:center;gap:.9em;font-weight:500;letter-spacing:.18em;white-space:nowrap}.logo svg{flex:none}${css}</style>
${map}<h1>Smart NYC<br><mark>Green Book</mark></h1><p>Find who represents any<br>New York City address</p><div class="go">EXPLORE THE MAP <svg width="1em" height=".6em" viewBox="0 0 26 14" fill="none" stroke="currentColor" stroke-width="2"><path d="M0 7h24M18 1l6 6-6 6"/></svg></div>${logo}`;
const icon = n => `<style>body{margin:0;background:#1b2632;width:${n}px;height:${n}px;display:grid;place-items:center}svg{width:70%;height:70%}</style>${mark}`;
const jobs = [
  ["linkedin-banner.png", 1200, 627, 2, page(1200, 627, "h1{left:56px;top:66px;font-size:86px}p{left:56px;top:262px;font-size:30px}.widget{position:absolute;left:532px;top:76px;width:282px}.go{left:56px;top:372px;height:68px;padding:0 30px;font-size:24px}.go svg{width:28px;height:15px}.logo{left:56px;bottom:50px;font-size:15px}.logo svg{width:58px;height:58px}.map{right:16px;top:24px;height:580px;width:584px}", `<img class="widget" src="data:image/png;base64,${widget}" alt=""><div class="logo">${ink}BUILD UPSTREAM SOLUTIONS</div>`)],
  ["landing-square.png", 1200, 1200, 2, page(1200, 1200, "h1{left:75px;top:82px;font-size:98px}p{left:75px;top:304px;font-size:35px}.go{left:74px;top:1050px;height:75px;padding:0 32px;font-size:27px}.go svg{width:28px;height:15px}.map{right:38px;top:250px;height:775px;width:780px}")],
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
