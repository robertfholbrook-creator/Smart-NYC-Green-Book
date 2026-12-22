"use strict";
// Opens the phone app for one official: call.html?office=council&district=36
// Claude widgets can open web addresses only, so the widget's call buttons lead here.
// The number comes from this website's own data. A link can name an office, but it cannot supply a number.
(async () => {
  const $ = id => document.getElementById(id), q = new URLSearchParams(location.search), office = q.get("office"), district = q.get("district");
  const names = {council: "City Council District", community: "", assembly: "Assembly District", senate: "Senate District", congress: "Congressional District", borough: ""};
  try {
    if (!Object.hasOwn(names, office)) throw new Error("office");
    const reply = await fetch("data/widget.json"); if (!reply.ok) throw new Error(reply.status);
    const book = await reply.json(), who = Object.hasOwn(book[office], district) ? book[office][district] : null;
    if (!who?.phone) throw new Error("number");
    $("name").textContent = who.name;
    $("office").textContent = who.board || (names[office] ? `${names[office]} ${district}` : who.title);
    $("dial").textContent = "Call " + who.phone;
    $("dial").href = "tel:+1" + who.phone.replace(/\D/g, "");
    $("dial").hidden = false;
    // Try the phone app at once. A browser that requires a tap ignores this, and the button remains.
    // The address is changed first, so that reloading the page does not open the phone app again.
    if (q.has("dial") && /Android/i.test(navigator.userAgent)) {
      history.replaceState(null, "", `?office=${office}&district=${encodeURIComponent(district)}`);
      if (document.readyState !== "complete") await new Promise(done => addEventListener("load", done, {once: true}));
      location.href = $("dial").href;
    }
  } catch { $("name").textContent = "No telephone number was found. Open the map to find the official."; }
})();
