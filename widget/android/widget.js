// Smart NYC Green Book: who represents a New York City address. Android widget for the Claude app.
// To reproduce with your own copy of the project, change REPO and SITE.
const REPO = "https://raw.githubusercontent.com/robertfholbrook-creator/Smart-NYC-Green-Book/HEAD/site/data/widget.json";
const SITE = "https://robertfholbrook-creator.github.io/Smart-NYC-Green-Book/";
const GIS = "https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/arcgis/rest/services/";
const START = { place: "City Hall", pt: [-74.0062, 40.7127] };
const KINDS = [["council", "NYC_City_Council_Districts", "CounDist", "Council"], ["community", "NYC_Community_Districts", "BoroCD", "Board"], ["assembly", "NYC_State_Assembly_Districts", "AssemDist", "Assembly"],
  ["senate", "NYC_State_Senate_Districts", "StSenDist", "Senate"], ["congress", "NYC_Congressional_Districts", "CongDist", "Congress"], ["borough", "NYC_Borough_Boundary", "BoroCode", "Borough"]];
const BORO = ["", "MN", "BX", "BK", "QN", "SI"];
const M = Modifier, P = ColorProvider, { Normal, SemiBold, Bold } = FontWeight, mid = Alignment.CenterVertically, gap = Arrangement.spacedBy;
const K = { ground: P("#1B2632", "#10171F"), ink: P("#EEE9DF", "#EEE9DF"), soft: P("#C9C1B1", "#C9C1B1"), track: P("#3D5068", "#2C3B4D"), accent: P("#FFB162", "#FFB162"), onAccent: P("#1B2632", "#1B2632") };
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const disc = (icon, says, onClick, fill, ink, m = M, size = 40, enabled = true) => FilledIconButton(m.size(size), { onClick, enabled, colors: IconButtonDefaults.filledIconButtonColors({ containerColor: fill, contentColor: ink }) }, Icon(icon, M.size(20), { bold: true, contentDescription: says }));
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));

// The city's address file writes BROADWAY as B'WAY, all in capitals.
const tidy = s => s.replace(/B'WAY/i, "BROADWAY").toLowerCase().replace(/(^|[\s-])[a-z]/g, c => c.toUpperCase());
const json = async url => { const r = await fetch(url); if (!r.ok) throw new Error("status " + r.status); return r.json(); };

// The district numbers at a point, from the Department of City Planning.
async function districts([lng, lat]) {
  const found = await Promise.all(KINDS.map(async ([kind, service, field]) => {
    const url = GIS + service + "/FeatureServer/0/query?geometry=" + lng + "," + lat + "&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=" + field + "&returnGeometry=false&f=json";
    let r = await json(url).catch(() => ({}));
    if (!Array.isArray(r.features)) r = await json(url); // the service sometimes fails once and then answers
    if (!Array.isArray(r.features)) throw new Error("no features");
    return [kind, r.features[0]?.attributes?.[field] ?? null];
  }));
  return Object.fromEntries(found);
}

widget = {
  initialState: { ...START, ids: null, rows: [], year: "", prev: null }, refreshMinutes: 720,
  async load(ctx) {
    const s = ctx.state, ids = s.ids || await districts(s.pt), book = await json(REPO);
    s.rows = KINDS.map(([kind, , , office]) => {
      const id = ids[kind], who = id == null ? null : book[kind]?.[id];
      return who && { kind, office: office === "Borough" ? "Borough President" : office === "Board" ? "Community Board" : office, short: office,
        tag: kind === "borough" ? BORO[id] : String(kind === "community" ? id % 100 : id), name: String(who.name), phone: who.phone || "" };
    }).filter(Boolean);
    s.ids = ids; s.year = String(book.year || "");
  },
  actions: {
    async find(ctx, a) {
      // The map's "Copy location for widget" button copies a name and a point: "My location (40.67820, -73.94420)".
      const text = String(a.text), sent = text.match(/^(.*?)\s*\(?(4\d\.\d+),\s*(-7\d\.\d+)\)?/s);
      const r = sent ? { features: [{ geometry: { coordinates: [+sent[3], +sent[2]] }, properties: { name: sent[1].slice(0, 60) || "Sent location" } }] } : await json("https://geosearch.planninglabs.nyc/v2/search?size=1&text=" + encodeURIComponent(text.slice(0, 120)));
      const hit = r.features?.[0], pt = hit?.geometry?.coordinates;
      if (!pt) throw new Error("no address found");
      const ids = await districts(pt);
      if (ids.borough == null) throw new Error("outside New York City");
      const was = ctx.state, place = sent ? hit.properties.name : tidy(String(hit.properties?.name || text));
      if (place !== was.place || +pt[0] !== was.pt[0] || +pt[1] !== was.pt[1]) was.prev = { place: was.place, pt: was.pt, ids: was.ids };
      Object.assign(ctx.state, { place, pt: [+pt[0], +pt[1]], ids });
      await widget.load(ctx);
    },
    async back(ctx) {
      const s = ctx.state, to = s.prev || { ...START, ids: null };
      s.prev = { place: s.place, pt: s.pt, ids: s.ids };
      Object.assign(s, to);
      await widget.load(ctx);
    },
  },
  render(ctx) {
    const W = ctx.width, H = ctx.height, E = edge(ctx), s = ctx.state, small = ctx.size === "small", flat = H < 160, narrow = W < 250, tight = H < 190, rows = s.rows;
    const here = openUrl(SITE + "?locate=1"), of = r => openUrl(SITE + "?layer=" + r.kind + "&lat=" + s.pt[1] + "&lng=" + s.pt[0]);
    const search = size => disc("search", "Find an address", action("find"), K.accent, K.onAccent, M, size), locate = size => disc("location", "Use my location on the map", here, K.track, K.ink, M, size);
    // Widgets open web addresses only. This page of the website hands the number to the phone app.
    const dial = r => openUrl(SITE + "call.html?office=" + r.kind + "&district=" + s.ids?.[r.kind] + "&dial=1"), says = r => "Call " + r.name + (r.phone ? ", " + r.phone : "");
    const call = (r, size) => (r.phone && s.ids ? disc("phone", says(r), dial(r), K.track, K.accent, M, size) : null);
    const number = r => (r.phone && s.ids ? Column(M.heightIn({ min: 40 }).clickable(dial(r)).padding({ start: 8 }).semantics({ contentDescription: says(r) }), { horizontalAlignment: Alignment.End, verticalArrangement: gap(4, Alignment.CenterVertically) },
      Icon("phone", M.size(20), { tint: K.accent, bold: true }), say(r.phone, 13, SemiBold, K.accent, M, { fontFeatureSettings: "tnum" })) : null);
    const back = size => (s.prev ? disc("arrowBendUpLeft", "Back to " + s.prev.place, action("back"), K.track, K.ink, M, size) : null);
    const tile = (r, first, d) => Box(M.size(d * (d < 30 ? 1.25 : 1), d).background(first ? K.accent : K.track, RoundedCornerShape(d < 30 ? 8 : 12)), { contentAlignment: Alignment.Center }, say(r.tag, d < 30 ? 13 : 15, Bold, first ? K.onAccent : K.ink));

    const wide = (r, i) => Row(M.fillMaxWidth(), { horizontalArrangement: gap(12), verticalAlignment: mid }, tile(r, !i, 40),
      Column(M.weight(1), { verticalArrangement: gap(4) }, say(r.name, W < 400 ? 13 : 15, SemiBold, K.ink, M, { maxLines: W < 340 ? 2 : 1 }), say(W >= 330 ? r.office : r.short, 15, Normal, K.soft)), W >= 330 ? number(r) : call(r, 32));
    const plain = r => Column(M.fillMaxWidth(), { verticalArrangement: gap(4) }, say(r.name, 13, SemiBold, K.ink, M, { maxLines: 2 }), say(r.short + " " + r.tag, 13, Normal, K.soft));
    const stacked = (r, i) => Column(M.fillMaxWidth(), { verticalArrangement: gap(tight ? 2 : 4) },
      Row({ horizontalArrangement: gap(8), verticalAlignment: mid }, tile(r, !i, 24), say(r.short, 13, Normal, K.soft, M.weight(1)), W >= 160 && !tight ? call(r, 32) : null), say(r.name, W < 150 || tight ? 13 : 15, SemiBold, K.ink, M, { maxLines: 2 }));

    const btn = (tight && narrow) || W < 176 || (flat && W < 340) ? 32 : 40, headH = flat ? 0 : tight && narrow ? 22 : narrow ? 28 : 52, footH = narrow ? btn + 8 : 0;
    const room = H - (flat ? 16 : 2 * E - 4) - headH - footH, k = Math.min(rows.length || 1, fits(room, narrow ? 76 : 50, ctx));
    const list = m => LazyColumn(m, itemsIndexed(rows, { key: (i, r) => r.kind }, (i, r) =>
      Box(M.fillMaxWidth().fillParentMaxHeight(1 / k).clickable(of(r)), { contentAlignment: Alignment.CenterStart }, narrow ? stacked(r, i) : flat && W < 340 ? plain(r) : wide(r, i))));
    const wait = m => Box(m, { contentAlignment: Alignment.CenterStart }, say(ctx.loadError ? "No officials now" : "Finding officials", 15, SemiBold, K.soft, M, { maxLines: 2 }));
    const body = m => (rows.length ? list(m) : wait(m));
    const root = x => Surface({ color: K.ground, contentColor: K.ink }, x);

    if (flat) return root(Row(M.fillMaxSize().padding({ horizontal: E, vertical: 8 }), { horizontalArrangement: gap(8), verticalAlignment: mid }, body(M.weight(1).fillMaxHeight()), back(btn), search(btn), locate(btn)));
    if (narrow) return root(Column(M.fillMaxSize().padding({ vertical: E - 2 }),
      Box(M.height(headH).padding({ horizontal: E }), say(s.place, 15, Bold, K.ink)), body(M.weight(1).fillMaxWidth().padding({ horizontal: E })),
      Row(M.fillMaxWidth().padding({ top: 8, horizontal: W < 176 ? 12 : E }), { horizontalArrangement: gap(W < 176 ? 5 : 8), verticalAlignment: mid }, search(btn), locate(btn), back(btn), small || W < 210 ? null : say(s.year, 15, Normal, K.soft))));
    return root(Column(M.fillMaxSize().padding({ horizontal: E, top: E - 2, bottom: E - 2 }),
      Row(M.fillMaxWidth().height(headH), { horizontalArrangement: gap(8), verticalAlignment: Alignment.Top },
        Column(M.weight(1), W < 330 ? say(s.place, 15, Bold, K.ink, M, { maxLines: 2 }) : [say(s.place, 17, Bold, K.ink), say(s.year ? s.year + " officials" : "", 15, Normal, K.soft)]), back(btn), search(btn), locate(btn)),
      body(M.weight(1).fillMaxWidth())));
  },
};
