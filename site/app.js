"use strict";
const LAYERS = {
  council:   {name: "City Council",    one: "City Council District",    dash: [1]},
  community: {name: "Community districts",       one: "Community District",       dash: [4, 2]},
  assembly:  {name: "State Assembly",  one: "Assembly District",        dash: [1, 2]},
  senate:    {name: "State Senate",    one: "Senate District",          dash: [6, 2, 1, 2]},
  congress:  {name: "Congress",   one: "Congressional District",   dash: [8, 3]},
  borough:   {name: "Boroughs",                  one: "",                         dash: [1]},
};
// Reason a chief of staff is absent, by source.
const NO_CHIEF = {council: "Not listed on the Council website", senate: "Not listed on the Senate website",
  assembly: "Not published by the State Assembly", congress: "Not published in the congressional directory"};
const COLORS = {ink: "#1b2632", blue: "#2c3b4d", flame: "#ffb162", rust: "#a35139"};
const NYC = [[-74.27, 40.49], [-73.68, 40.92]];
const $ = id => document.getElementById(id);
const geo = {};
let data, map, marker, popup, hover, active = "council", hovered = null, picked = {};

/* ---------- elements. Retrieved values are always set as text, never as markup. ---------- */
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v != null) k in n && k !== "list" ? n[k] = v : n.setAttribute(k, v);
  n.append(...kids.filter(k => k != null && k !== ""));
  return n;
}
const web = u => /^https?:\/\//i.test(u || "") ? u : null;
const out = (u, label) => web(u) ? el("a", {href: u, target: "_blank", rel: "noopener"}, label) : null;
const tel = p => p ? el("a", {href: "tel:+1" + p.replace(/\D/g, "")}, p) : null;
const mail = m => m ? el("a", {href: "mailto:" + m}, m) : null;
const line = (...kids) => { kids = kids.filter(Boolean); return kids.length ? el("p", {}, ...kids) : null; };

function photo(rec) {
  if (rec.photo) return el("img", {className: "photo", src: rec.photo + "?v=" + (rec.photo_hash || ""), alt: "Official portrait of " + rec.name, width: 84, height: 105});
  const initials = rec.vacant ? "–" : rec.name.replace(/[^\p{L}\s-]/gu, "").split(/\s+/).filter(w => w.length > 1).map(w => w[0]).filter((c, i, a) => !i || i === a.length - 1).join("");
  return el("div", {className: "photo initials", role: "img", "aria-label": "No official portrait available"}, initials);
}

const districtName = (layer, id) => layer === "borough" ? data.boroughs[id].name
  : layer === "community" ? data.districts.community[id].board : `${LAYERS[layer].one} ${id}`;

/** One official. full adds office addresses. */
function card(rec, where, layer, full) {
  const board = layer === "community";
  const info = el("div", {},
    el("p", {className: "where"}, where),
    el("p", {className: "name"}, rec.name),
    el("p", {}, rec.title),
    line(tel(rec.phone)), line(mail(rec.email)),
    !rec.email && rec.contact_form ? line(out(rec.contact_form, "Contact form")) : null,
    board && rec.chair ? el("p", {className: "staff"}, "Chair: " + rec.chair) : null);
  if (!board && !rec.vacant) {
    const c = rec.chief;
    const reach = c && (c.phone && c.phone !== rec.phone ? tel(c.phone) : mail(c.email));
    info.append(el("p", {className: "staff"}, "Chief of Staff: " + (c ? c.name : NO_CHIEF[layer] || "Not listed in the Green Book")));
    if (reach) info.append(line(reach));
  }
  const node = el("article", {className: "person" + (board ? " plain" : "")}, board ? null : photo(rec), info);
  if (full) {
    const more = el("details", {}, el("summary", {}, "Offices and website"));
    for (const o of rec.offices || []) if (o.address) more.append(el("p", {}, el("strong", {}, o.label), el("br"), o.address, ...(o.phone ? [el("br"), tel(o.phone)] : [])));
    if (!rec.offices && rec.address) more.append(el("p", {}, rec.address));
    if (rec.meeting) more.append(el("p", {}, "Board meeting: " + rec.meeting));
    if (rec.neighborhoods) more.append(el("p", {}, rec.neighborhoods));
    const site = out(rec.url, "Official website"); if (site) more.append(line(site));
    if (more.childElementCount > 1) node.append(more);
  }
  return node;
}

function cards(layer, id, full) {
  if (layer !== "borough") {
    const rec = data.districts[layer][id];
    return [card(rec, districtName(layer, id), layer, full)];
  }
  const b = data.boroughs[id];
  return [card(b.president, b.name, layer, full), card(b.attorney, b.name, layer, full)];
}

/* ---------- geometry ---------- */
function inRing([x, y], ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
const polys = g => g.type === "Polygon" ? [g.coordinates] : g.coordinates;
const inside = (pt, g) => polys(g).some(p => inRing(pt, p[0]) && !p.slice(1).some(h => inRing(pt, h)));
const at = (layer, pt) => geo[layer].features.find(f => inside(pt, f.geometry))?.id ?? null;
const area = r => r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + (x - r[0][0]) * (b - r[0][1]) - (a - r[0][0]) * (y - r[0][1]); }, 0) / 2;
function labelPoint(g) {
  const r = polys(g).map(p => p[0]).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0], [ox, oy] = r[0];
  let cx = 0, cy = 0, A = 0;
  r.forEach(([x, y], i) => { // measured from the first corner, to keep precision
    const [a, b] = r[(i + 1) % r.length], k = (x - ox) * (b - oy) - (a - ox) * (y - oy);
    A += 3 * k; cx += (x + a - 2 * ox) * k; cy += (y + b - 2 * oy) * k;
  });
  const pt = [ox + cx / A, oy + cy / A];
  return inside(pt, g) ? pt : innerPoint(g);
}
function bounds(g) {
  const b = new maplibregl.LngLatBounds();
  polys(g).forEach(p => p[0].forEach(c => b.extend(c)));
  return b;
}

/* ---------- map ---------- */
async function baseStyle() {
  try {
    const r = await fetch("https://tiles.openfreemap.org/styles/positron", {signal: AbortSignal.timeout(6000)});
    if (!r.ok) throw new Error(r.status);
    const s = await r.json();
    const paint = {background: ["background-color", "#f5f2eb"], water: ["fill-color", "#c3cdd4"], park: ["fill-color", "#dfe0cd"], landcover_wood: ["fill-color", "#dfe0cd"], landuse_residential: ["fill-color", "#f0ece2"], building: ["fill-color", "#e6e0d4"]};
    for (const l of s.layers) if (paint[l.id]) (l.paint ||= {})[paint[l.id][0]] = paint[l.id][1];
    s.layers = s.layers.filter(l => !/^boundary_|^label_state|shield/.test(l.id));
    return s;
  } catch { // Without the street map, the boundaries still draw over plain land.
    return {version: 8, sources: {land: {type: "geojson", data: "data/borough.geojson"}},
      layers: [{id: "background", type: "background", paint: {"background-color": "#c3cdd4"}}, {id: "land", type: "fill", source: "land", paint: {"fill-color": "#f5f2eb"}}]};
  }
}

function drawLayers(style) {
  const firstLabel = style.layers.find(l => l.type === "symbol")?.id;
  for (const [k, L] of Object.entries(LAYERS)) {
    map.addSource(k, {type: "geojson", data: geo[k]});
    map.addSource(k + "-pt", {type: "geojson", data: {type: "FeatureCollection", features: geo[k].features.map(f => ({type: "Feature",
      properties: {t: k === "borough" ? data.boroughs[f.id].name : k === "community" ? String(f.id % 100) : String(f.id)}, geometry: {type: "Point", coordinates: labelPoint(f.geometry)}}))}});
    const on = k === active ? "visible" : "none";
    map.addLayer({id: k + "-fill", type: "fill", source: k, layout: {visibility: on}, paint: {"fill-color": COLORS.flame,
      "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], .55, ["boolean", ["feature-state", "picked"], false], .38, 0]}}, firstLabel);
    map.addLayer({id: k + "-outline", type: "line", source: k, layout: {visibility: "none"}, paint: {"line-color": COLORS.rust, "line-width": 1.6, "line-dasharray": L.dash}}, firstLabel);
    map.addLayer({id: k + "-line", type: "line", source: k, layout: {visibility: on, "line-join": "round"}, paint: {"line-color": COLORS.blue, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1, 14, 2.6]}}, firstLabel);
    if (style.glyphs) map.addLayer({id: k + "-label", type: "symbol", source: k + "-pt", layout: {visibility: on, "text-field": ["get", "t"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 9, 11, 13, 19], "text-allow-overlap": false},
      paint: {"text-color": COLORS.ink, "text-halo-color": "#f5f2eb", "text-halo-width": 1.8}});
    map.on("mousemove", k + "-fill", e => { if (k === active) over(e); });
    map.on("mouseleave", k + "-fill", leave);
  }
}

const state = (layer, id, s) => id != null && map.getSource(layer) && map.setFeatureState({source: layer, id}, s);
function over(e) {
  if (!matchMedia("(hover: hover)").matches) return;
  const id = e.features[0].id;
  map.getCanvas().style.cursor = "pointer";
  if (popup?.isOpen() && picked[active] === id) { leave(); map.getCanvas().style.cursor = "pointer"; return; }
  if (id !== hovered) {
    state(active, hovered, {hover: false}); hovered = id; state(active, id, {hover: true});
    hover.setDOMContent(el("div", {}, ...cards(active, id)));
  }
  hover.setLngLat(e.lngLat);
  if (!hover.isOpen()) hover.addTo(map);
}
function leave() {
  state(active, hovered, {hover: false}); hovered = null; hover?.remove();
  if (map) map.getCanvas().style.cursor = "";
}

function show(layer) {
  leave(); popup?.remove(); active = layer; $("layer").value = layer;
  for (const k in LAYERS) for (const part of ["fill", "line", "label"])
    if (map?.getLayer(`${k}-${part}`)) map.setLayoutProperty(`${k}-${part}`, "visibility", k === layer ? "visible" : "none");
  $("district").replaceChildren(el("option", {value: ""}, "Choose a district"), ...geo[layer].features.map(f => el("option", {value: f.id}, layer === "borough" ? districtName(layer, f.id) : layer === "community" ? districtName(layer, f.id).replace(" Community Board", "") : "District " + f.id)));
  $("district").value = picked[layer] ?? "";
}

/* ---------- selecting a place ---------- */
/** On Android, copies the place in the form that the home screen widget reads: a name, then the point in brackets. */
function sendButton(pt, label) {
  if (!/Android/i.test(navigator.userAgent)) return "";
  const name = label === "Your location" ? "My location" : label ? label.split(",")[0] : "Selected point", text = `${name} (${pt[1].toFixed(5)}, ${pt[0].toFixed(5)})`;
  return el("button", {type: "button", className: "send", onclick: async () => {
    try { await navigator.clipboard.writeText(text); $("status").textContent = "Copied. On the home screen, tap the widget's orange search button, paste, and send."; }
    catch { $("status").textContent = `Copy this line into the widget's orange search button: ${text}`; }
  }}, "Copy location for widget");
}
function choose(pt, label, opts = {}) {
  const found = Object.fromEntries(Object.keys(LAYERS).map(k => [k, at(k, pt)]));
  if (found.borough == null) { $("status").textContent = `${label || "That point"} is outside New York City.`; return false; }
  for (const k in picked) state(k, picked[k], {picked: false});
  picked = found;
  for (const k in picked) state(k, picked[k], {picked: true});
  $("status").textContent = "";
  $("district").value = picked[active] ?? "";
  const order = ["council", "community", "assembly", "senate", "congress", "borough"];
  $("here").replaceChildren(el("h2", {}, label || "Selected point in " + data.boroughs[found.borough].name),
    ...order.flatMap(k => found[k] == null ? [el("p", {className: "intro"}, `No ${LAYERS[k].one} covers this point. It may be a park, airport or open water.`)] : cards(k, found[k], true)));
  $("send").replaceChildren(sendButton(pt, label));
  tab("here");
  if (map) {
    marker.setLngLat(pt).addTo(map);
    leave(); popup.remove();
    if (opts.zoom) map.flyTo({center: pt, zoom: 13.5, animate: !matchMedia("(prefers-reduced-motion: reduce)").matches});
    if (opts.popup && found[active] != null) popup.setLngLat(pt).setDOMContent(el("div", {}, ...cards(active, found[active]))).addTo(map);
  }
  return true;
}

function locate() {
  if (!navigator.geolocation) { $("status").textContent = "This browser does not provide a location. Enter an address instead."; return; }
  $("status").textContent = "Finding your location";
  navigator.geolocation.getCurrentPosition(
    p => choose([p.coords.longitude, p.coords.latitude], "Your location", {zoom: true}),
    e => { $("status").textContent = e.code === 1 ? "Location permission was not granted. Enter an address, or allow location for this site in the browser settings." : "Your location could not be determined. Enter an address instead."; },
    {enableHighAccuracy: true, timeout: 15000, maximumAge: 60000});
}

/* ---------- address search (NYC GeoSearch) ---------- */
/** The City's address file writes "120 B'WAY, New York". This gives "120 Broadway, Manhattan". */
function tidy(label, borough) {
  const [first, ...rest] = label.split(", ");
  const street = first.replace(/B'WAY/i, "BROADWAY"), name = street === street.toUpperCase() ? street.toLowerCase().replace(/(^|[\s-])\p{L}/gu, c => c.toUpperCase()) : street;
  return [name, borough || rest.join(", ")].filter(Boolean).join(", ");
}
let hits = [], focus = -1, timer, asked = 0;
async function lookup(q, kind = "autocomplete") {
  const r = await fetch(`https://geosearch.planninglabs.nyc/v2/${kind}?size=6&text=${encodeURIComponent(q)}`, {signal: AbortSignal.timeout(10000)});
  if (!r.ok) throw new Error(r.status);
  return (await r.json()).features.map(f => ({pt: f.geometry.coordinates, label: tidy(f.properties.label.replace(/, NY, USA$/, ""), f.properties.borough)}));
}
function suggest(list) {
  hits = list; focus = -1;
  $("suggestions").replaceChildren(...list.map((h, i) => el("li", {id: "s" + i, role: "option", "aria-selected": "false", onmousedown: e => { e.preventDefault(); pick(i); }}, h.label)));
  $("suggestions").hidden = !list.length; $("address").setAttribute("aria-expanded", String(!!list.length)); $("address").removeAttribute("aria-activedescendant");
}
function pick(i) { const h = hits[i]; $("address").value = h.label; suggest([]); clearTimeout(timer); asked++; choose(h.pt, h.label, {zoom: true}); }
async function submit(q) {
  clearTimeout(timer); const n = ++asked; $("status").textContent = "Searching";
  try {
    const [h] = await lookup(q, "search");
    if (n !== asked) return;
    suggest([]);
    if (h) choose(h.pt, h.label, {zoom: true}); else $("status").textContent = "No New York City address matches that search. Check the street name and add the borough.";
  } catch { if (n === asked) $("status").textContent = "The City's address service did not respond. Try again, or select the location on the map."; }
}

/* ---------- directory ---------- */
function directory() {
  const boros = Object.values(data.boroughs);
  const groups = [["Citywide elected officials", data.citywide.map(r => [r, "New York City"])],
    ["Borough Presidents", boros.map(b => [b.president, b.name])], ["District Attorneys", boros.map(b => [b.attorney, b.name])],
    ["Deputy mayors", data.deputies.map(r => [r])], ["Agency heads", data.agencies.map(r => [r, r.agency])]];
  $("directory").replaceChildren(...groups.map(([name, rows]) => el("section", {}, el("h2", {}, name), ...rows.map(([r, where]) => {
    const node = "key" in r ? card(r, where, "", true) : el("article", {className: "person plain"},
      where ? el("p", {className: "where"}, where) : null, el("p", {className: "name"}, r.name), el("p", {}, r.title), line(tel(r.phone)), line(out(r.url, "Official website")));
    node.dataset.find = fold([r.name, r.title, r.agency, where, r.chief?.name].join(" ")); return node;
  }))), el("p", {className: "intro", id: "none", hidden: true}, "No official matches that search."));
}
const fold = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
function filter() {
  const words = fold($("filter").value).split(/\s+/).filter(Boolean); let any = false;
  for (const s of $("directory").querySelectorAll("section")) {
    let n = 0;
    for (const a of s.querySelectorAll("article")) { a.hidden = !words.every(w => a.dataset.find.includes(w)); n += !a.hidden; }
    s.hidden = !n; any ||= !!n;
  }
  $("none").hidden = any;
}
function tab(name) {
  for (const t of ["here", "city"]) { $(t).hidden = t !== name; $("tab-" + t).setAttribute("aria-selected", String(t === name)); $("tab-" + t).tabIndex = t === name ? 0 : -1; }
}

/* ---------- start ---------- */
function controls() {
  $("layer").append(...Object.entries(LAYERS).map(([k, L]) => el("option", {value: k}, L.name)));
  $("layer").onchange = e => show(e.target.value);
  $("district").onchange = e => {
    const f = geo[active].features.find(f => String(f.id) === e.target.value); if (!f) return;
    const pt = labelPoint(f.geometry);
    if (map) map.fitBounds(bounds(f.geometry), {padding: 60, animate: false});
    choose(pt, "Center of " + districtName(active, f.id), {popup: true});
  };
  $("outlines").append(...Object.entries(LAYERS).map(([k, L]) => {
    const sample = document.createElementNS("http://www.w3.org/2000/svg", "svg"); sample.setAttribute("width", 44); sample.setAttribute("height", 4); sample.setAttribute("aria-hidden", "true");
    const l = document.createElementNS(sample.namespaceURI, "line"); for (const [a, v] of Object.entries({x1: 0, x2: 44, y1: 2, y2: 2, stroke: COLORS.rust, "stroke-width": 2, "stroke-dasharray": L.dash.length > 1 ? L.dash.map(d => d * 2).join(" ") : "none"})) l.setAttribute(a, v);
    sample.append(l);
    return el("label", {}, el("input", {type: "checkbox", id: "o-" + k, onchange: e => map?.getLayer(k + "-outline") && map.setLayoutProperty(k + "-outline", "visibility", e.target.checked ? "visible" : "none")}), L.name, sample);
  }));
  $("tab-here").onclick = () => tab("here"); $("tab-city").onclick = () => tab("city");
  document.querySelector(".tabs").onkeydown = e => { if (/Arrow(Left|Right)/.test(e.key)) { const n = $("here").hidden ? "here" : "city"; tab(n); $("tab-" + n).focus(); } };
  $("filter").oninput = filter; $("locate").onclick = locate;
  $("search").onsubmit = e => { e.preventDefault(); if (focus >= 0) return pick(focus); const q = $("address").value.trim(); if (q) submit(q); };
  $("address").oninput = e => {
    clearTimeout(timer); const q = e.target.value.trim(), n = ++asked;
    if (q.length < 3) return suggest([]);
    timer = setTimeout(async () => { try { const l = await lookup(q); if (n === asked) suggest(l); } catch { suggest([]); } }, 250);
  };
  $("address").onkeydown = e => {
    if (e.key === "Escape") return suggest([]);
    if (!hits.length || !/Arrow(Up|Down)/.test(e.key)) return;
    e.preventDefault(); focus = (focus + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
    [...$("suggestions").children].forEach((li, i) => li.setAttribute("aria-selected", String(i === focus)));
    $("address").setAttribute("aria-activedescendant", "s" + focus);
  };
  $("address").onblur = () => suggest([]);
}
/** A point inside a crescent-shaped district: the middle of the widest span on one of nine lines across its largest part. */
function innerPoint(g) {
  const p = polys(g).slice().sort((a, b) => Math.abs(area(b[0])) - Math.abs(area(a[0])))[0], ys = p[0].map(c => c[1]), lo = Math.min(...ys), hi = Math.max(...ys);
  let best = [0, 0], line = lo;
  for (let n = 1; n < 10; n++) {
    const y = lo + (hi - lo) * n / 10 + 1e-7, xs = [];
    p.forEach(r => r.forEach(([x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; if (y1 > y !== y2 > y) xs.push(x1 + (x2 - x1) * (y - y1) / (y2 - y1)); }));
    xs.sort((a, c) => a - c);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > best[1] - best[0]) { best = [xs[i], xs[i + 1]]; line = y; }
  }
  return [(best[0] + best[1]) / 2, line];
}

async function start() {
  const load = p => fetch(p).then(r => { if (!r.ok) throw new Error(p); return r.json(); });
  try {
    const [d, ...g] = await Promise.all([load("data/officials.json"), ...Object.keys(LAYERS).map(k => load(`data/${k}.geojson`))]);
    data = d; Object.keys(LAYERS).forEach((k, i) => geo[k] = g[i]);
  } catch { $("status").textContent = "The map data did not load. Reload the page to try again."; return; }
  const day = s => new Date(s + "T12:00:00").toLocaleDateString("en-US", {year: "numeric", month: "long", day: "numeric"});
  $("year").textContent = data.year;
  $("dates").textContent = `Checked against official sources on ${day(data.checked)}. Green Book data dated ${day(data.source_dates.greenbook)}. Community board data dated ${day(data.source_dates.community_boards)}.`
    + (data.pending?.length ? ` Newly elected members may not appear yet for: ${data.pending.join(", ")}.` : "");
  $("here").replaceChildren(el("p", {className: "intro"}, "Enter an address, use your location, or select a point on the map to list its City, State and federal representatives and its community board."));
  directory(); controls(); show(active);

  const style = await baseStyle();
  try {
    map = new maplibregl.Map({container: "map", style, bounds: NYC, fitBoundsOptions: {padding: 20}, maxBounds: [[-75, 40], [-73, 41.4]], minZoom: 8, attributionControl: {compact: true}, dragRotate: false, pitchWithRotate: false});
  } catch { $("map").append(el("p", {className: "intro", style: "padding:140px 20px"}, "This browser cannot draw the map. The address search and the officials list still work.")); map = null; }
  if (map) {
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({showCompass: false}), "top-right");
    marker = new maplibregl.Marker({color: COLORS.rust});
    hover = new maplibregl.Popup({closeButton: false, closeOnClick: false, className: "hover", offset: 18, maxWidth: "340px", focusAfterOpen: false});
    popup = new maplibregl.Popup({closeOnClick: false, offset: 18, maxWidth: "340px", focusAfterOpen: false});
    await new Promise(r => map.once("style.load", r));
    drawLayers(style);
    if (picked[active] != null) for (const k in picked) state(k, picked[k], {picked: true});
    show(active);
    map.on("click", e => choose([e.lngLat.lng, e.lngLat.lat], "", {popup: true}));
    document.documentElement.dataset.ready = "true";
  }
  const q = new URLSearchParams(location.search);
  if (Object.hasOwn(LAYERS, q.get("layer"))) show(q.get("layer"));
  if (q.get("address")) { $("address").value = q.get("address").slice(0, 200); submit($("address").value); }
  else if (q.get("lat") && q.get("lng")) choose([+q.get("lng"), +q.get("lat")], "", {zoom: true, popup: true});
  else if (q.get("locate")) locate();
}
document.readyState === "loading" ? addEventListener("DOMContentLoaded", start) : start();
