const SHORT = { month: "short", day: "numeric", timeZone: "UTC" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const gallery = document.getElementById("gallery");
const yearNav = document.getElementById("year-nav");
const lightbox = document.getElementById("lightbox");
const lbTrack = lightbox.querySelector(".lb-track");

let flat = []; // every photo in display order, for lightbox prev/next
let list = flat; // the photos the viewer is stepping through (all photos, or one trip)
let current = 0;
let pushed = false; // opening the viewer added a history entry, so Back (or ×) can step out of it again

// Each photo's link name is its filename without the date, e.g. "dscf1478",
// so a shared link keeps working if the photo's date changes.
const photoId = (p) => p.src.split("/").pop().replace(/\.\w+$/, "").replace(/^\d{4}-\d{2}-\d{2}_/, "");

// White or black background, remembered on this device.
// The header and each trip page have a toggle.
const toggles = document.querySelectorAll(".theme-toggle");
const themeColor = document.querySelector('meta[name="theme-color"]');
function applyTheme(dark) {
  if (dark) document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  for (const t of toggles) t.ariaLabel = dark ? "Switch to white background" : "Switch to black background";
  themeColor.content = dark ? "#000000" : "#ffffff";
  dispatchEvent(new Event("themechange"));
}
applyTheme(document.documentElement.dataset.theme === "dark");
for (const t of toggles) t.addEventListener("click", () => {
  const dark = document.documentElement.dataset.theme !== "dark";
  applyTheme(dark);
  try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch (e) {}
});

document.getElementById("year").textContent = new Date().getFullYear();

fetch("photos/manifest.json", { cache: "no-cache" }) // always pick up newly added photos
  .then((r) => r.json())
  .then(render)
  .catch(() => { gallery.textContent = "Photos could not be loaded."; });

// Photos that can be bought as prints, each pointing at its Etsy listing (photos/prints.json).
// "shop" is the Etsy shop's address; "listings" maps a photo's link name (e.g. "dscf1478") to its listing.
let listings = {};
let printTitles = {}; // short names of the prints, from the listing titles (photos/prints.json "titles")
let shopUrl = "";
const buyLink = document.getElementById("lb-buy");
const printsLoaded = fetch("photos/prints.json", { cache: "no-cache" })
  .then((r) => (r.ok ? r.json() : {}))
  .then(({ shop, listings: l = {}, titles = {} }) => {
    listings = l;
    printTitles = titles;
    const shopLink = document.getElementById("shop-link");
    if (shop) {
      shopLink.href = shop; shopLink.hidden = false;
      shopUrl = shop;
      // The blue button in the top menu opens the page of photos on sale, or the shop itself while nothing is listed.
      for (const order of [document.getElementById("order-prints")]) {
        if (Object.keys(l).length) order.href = "#prints";
        else Object.assign(order, { href: shop, target: "_blank", rel: "noopener" });
        order.hidden = false;
      }
    }
    if (!lightbox.hidden) updateBuyLink(list[current]);
  })
  .catch(() => {});

function updateBuyLink(p) {
  const url = p && listings[p.id];
  buyLink.hidden = !url;
  if (url) buyLink.href = url;
}

function el(tag, attrs = {}, children = []) {
  const node = Object.assign(document.createElement(tag), attrs);
  node.append(...children);
  return node;
}

function render({ years, more = [], trips = [] }) {
  if (!years.length && !more.length) {
    gallery.append(el("p", { className: "empty", textContent: "New photographs are on their way." }));
    return;
  }
  for (const { year, months } of years) {
    yearNav.append(el("a", { href: `#y${year}`, textContent: year }));
    const count = months.reduce((n, m) => n + m.photos.length, 0);
    const meta = `${count} photo${count === 1 ? "" : "s"} · ${months.length} month${months.length === 1 ? "" : "s"}`;
    const section = el("section", { className: "year", id: `y${year}` }, [
      el("div", { className: "year-head" }, [el("h2", {}, [`${year}.`, el("span", { textContent: ` ${meta}.` })])]),
    ]);

    for (const { month, title, weeks: weekTitles = {}, photos } of months) {
      const label = `${MONTHS[month - 1]} ${year}`;
      // One grid per month; week headings were dropped (Edward, Nov 2026). Named weeks, like a wedding, show under the month name.
      const grid = el("div", { className: "grid" });
      for (const photo of photos) grid.append(tile(photo, label));
      const weeks = el("div", { className: "weeks" }, [grid]);
      const head = el("div", { className: "month-head" }, [el("h3", { textContent: MONTHS[month - 1] })]);
      for (const t of [title, ...Object.values(weekTitles)].filter(Boolean)) head.append(el("p", { className: "month-title", textContent: t }));
      head.append(el("p", { className: "month-count", textContent: `${photos.length} photo${photos.length === 1 ? "" : "s"}` }));
      section.append(el("div", { className: "month", id: `y${year}-${String(month).padStart(2, "0")}` }, [head, weeks]));
    }
    gallery.append(section);
  }
  if (more.length) {
    yearNav.append(el("a", { href: "#more", textContent: "More" }));
    const grid = el("div", { className: "grid" });
    for (const photo of more) grid.append(tile(photo, "More photographs"));
    gallery.append(el("section", { className: "year", id: "more" }, [el("h2", { textContent: "More" }), grid]));
  }
  renderTrips(trips, years);
  highlightYearOnScroll();
  revealOnScroll();
  startHero(years);
  printsLoaded.then(route); // open the trip, prints page or photo named in the link, if any
}

// Wide photos cross-fade behind the name at the top of the page.
function startHero(years) {
  const all = years.flatMap((y) => y.months.flatMap((m) => m.photos));
  document.getElementById("hero-sub").textContent =
    `${all.length} favourite frames, ${years.at(-1).year} to ${years[0].year}.`;
  // Upright phones get portrait photos, which fill a tall screen; everything else gets wide ones.
  const tall = matchMedia("(orientation: portrait) and (max-width: 760px)").matches;
  const fits = (p) => (tall ? p.h > p.w * 1.2 : p.w > p.h * 1.3);
  const wide = all.filter(fits).sort(() => Math.random() - 0.5).slice(0, 8);
  if (!wide.length) return;
  const holder = document.getElementById("hero-slides");
  // first slide is the page's main image, so fetch it before the grid thumbnails
  const slides = wide.map((_, i) => el("img", { alt: "", decoding: "async", fetchPriority: i ? "low" : "high" }));
  holder.append(...slides);
  let i = 0, z = 0;
  const load = (n) => { const img = slides[n % slides.length]; if (!img.getAttribute("src")) img.src = best(wide[n % slides.length], true); return img; };
  // The new photo fades in on top while the old one stays fully visible underneath, so the
  // dark backdrop never shows through mid-fade. The one after is fetched ahead of time.
  const on = (n) => {
    const img = load(n);
    const go = () => {
      img.style.zIndex = ++z;
      img.classList.add("on");
      setTimeout(() => slides.forEach((s) => s !== img && s.classList.remove("on")), 1700);
      load(n + 1);
    };
    img.complete && img.naturalWidth ? requestAnimationFrame(go) : img.addEventListener("load", go, { once: true });
  };
  on(0);
  if (slides.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    setInterval(() => { i = (i + 1) % slides.length; on(i); }, 6500);
  }
}

function revealOnScroll() {
  const observer = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); observer.unobserve(e.target); }
  }, { rootMargin: "0px 0px -6% 0px" });
  document.querySelectorAll(".grid button:not(.in)").forEach((b) => observer.observe(b));
}

const header = document.getElementById("site-header");
const hero = document.querySelector(".hero");
new IntersectionObserver(([e]) => header.classList.toggle("solid", !e.isIntersecting), { rootMargin: "-64px 0px 0px 0px" }).observe(hero);

// The full-size file is 3000px on the long side; most screens only need the 1800px copy.
// `cover` is for the hero, where the photo fills the screen instead of fitting inside it.
function best(p, cover = false) {
  if (!p.large) return p.src;
  const fit = cover ? Math.max : Math.min;
  const ratio = p.w / p.h;
  const neededWidth = fit(innerWidth, innerHeight * ratio) * devicePixelRatio;
  const largeWidth = ratio >= 1 ? 1800 : 1800 * ratio;
  return neededWidth > largeWidth * (cover ? 2.2 : 1.15) ? p.src : p.large; // the hero is shaded, so it can be softer
}

// One clickable thumbnail that opens the full photo in the viewer.
// `items` is the list the viewer steps through from this photo.
function tile(photo, where, items = flat) {
  const index = items.push({ ...photo, label: where, id: photoId(photo) }) - 1;
  const ratio = photo.w / photo.h;
  const img = el("img", {
    src: photo.thumb || photo.src, alt: photo.caption || where, loading: "lazy", decoding: "async",
    width: photo.w, height: photo.h,
  });
  if (photo.small) {
    // grid rows are about 150px tall on phones and up to 360px on wide screens
    img.srcset = `${photo.small} 600w, ${photo.thumb} 1000w`;
    img.sizes = `(max-width: 760px) ${Math.ceil(ratio * 160)}px, ${Math.ceil(ratio * 360)}px`;
  }
  img.addEventListener("load", () => img.classList.add("loaded"));
  if (img.complete) img.classList.add("loaded");
  const kids = [img];
  if (photo.date) kids.push(el("span", { className: "tile-date", textContent: new Date(`${photo.date}T00:00:00Z`).toLocaleDateString("en", { ...SHORT, year: "numeric" }) }));
  const btn = el("button", { type: "button", ariaLabel: `Open ${photo.caption || where}` }, kids);
  btn.style.setProperty("--r", ratio.toFixed(4));
  if (photo.bg) btn.style.setProperty("--bgi", `linear-gradient(${photo.bg[0]}, ${photo.bg[1]})`);
  btn.addEventListener("click", () => open(index, items));
  items[index].btn = btn; // focused again when the viewer closes
  return btn;
}

function highlightYearOnScroll() {
  const links = new Map([...yearNav.children].map((a) => [a.hash.slice(1), a]));
  const observer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) {
        links.forEach((a) => a.classList.remove("active"));
        links.get(e.target.id)?.classList.add("active");
      }
    }
  }, { rootMargin: "-40% 0px -55% 0px" });
  document.querySelectorAll(".year").forEach((s) => observer.observe(s));
}

// The viewer holds three photos side by side: the previous one, the one on screen and the next one.
// Swiping drags all three together, so the next photo is already there, loaded, as the finger moves.
const slots = [-1, 0, 1].map(() => {
  const img = el("img", { alt: "", decoding: "async" });
  const fig = el("figure", {}, [img]);
  lbTrack.append(fig);
  return { fig, img, p: null };
});
const at = (n) => list[(n + list.length) % list.length];

// Put photo `p` in a slot: the grid copy straight away (already loaded), then the sharp one once it is decoded.
function fill(slot, p) {
  if (slot.p === p) return;
  slot.p = p;
  const want = best(p);
  slot.img.src = p.thumb || want;
  slot.img.alt = p.caption || p.label;
  if (want === slot.img.getAttribute("src")) return;
  const sharp = new Image();
  sharp.src = want;
  sharp.decode().catch(() => {}).then(() => { if (slot.p === p) slot.img.src = want; });
}

// Slot positions: -1 left of the screen, 0 on it, 1 to the right.
function place() {
  slots.forEach((s, k) => {
    s.fig.style.setProperty("--at", k - 1);
    s.fig.ariaHidden = k === 1 ? "false" : "true";
  });
}

function show(i) {
  current = (i + list.length) % list.length;
  [-1, 0, 1].forEach((d, k) => fill(slots[k], at(current + d)));
  place();
  showInfo();
}

// The blurred colour wash behind the photo cross-fades to each new photo.
const ambientBox = lightbox.querySelector(".lb-ambient");
function ambient(p) {
  const src = p.small || p.thumb || p.src;
  const last = ambientBox.lastElementChild;
  if (last?.dataset.src === src) return;
  const img = el("img", { alt: "", decoding: "async" });
  img.dataset.src = src;
  img.onload = () => {
    requestAnimationFrame(() => img.classList.add("on"));
    setTimeout(() => { while (ambientBox.firstElementChild !== img) ambientBox.firstElementChild.remove(); }, 700);
  };
  img.src = src;
  ambientBox.append(img);
}

// The count, caption, Buy print link and address for the photo on screen.
function showInfo() {
  const p = list[current];
  document.getElementById("lb-count").textContent = `${current + 1} of ${list.length}`;
  document.getElementById("lb-caption").textContent = p.caption || p.label;
  document.getElementById("lb-date").textContent = [p.caption ? p.label : "",
    p.date ? new Date(`${p.date}T00:00:00Z`).toLocaleDateString("en", { weekday: "short", ...SHORT }) : ""].filter(Boolean).join(" · ");
  ambient(p);
  updateBuyLink(p);
  // keep the address bar on the photo being shown, so it can be copied and shared
  if (!lightbox.hidden) history.replaceState(null, "", photoHash(p));
}

// The address of the page behind the viewer: "#trip/korea", "#prints", or nothing on the main page.
function pageHash() {
  return openTripId === PRINTS ? "#prints" : openTripId ? `#trip/${openTripId}` : "";
}

// "#photo/dscf1478" on the main page, "#trip/korea/dscf1478" inside a trip, "#prints/dscf1478" on the prints page.
function photoHash(p) {
  return `${pageHash() || "#photo"}/${p.id}`;
}

// `fromLink` is true when the address already names the photo (a shared link, or Back/Forward).
function open(i, items = flat, fromLink = false) {
  list = items;
  show(i);
  if (!lightbox.hidden) return;
  lightbox.hidden = false;
  // everything behind the viewer is skipped by Tab and screen readers until it closes
  for (const n of document.body.children) if (n !== lightbox && n.tagName !== "SCRIPT") n.inert = true;
  document.body.style.overflow = "hidden";
  lightbox.querySelector(".lb-close").focus({ focusVisible: false });
  if (!fromLink) { history.pushState(null, "", photoHash(list[current])); pushed = true; }
  else history.replaceState(null, "", photoHash(list[current]));
}

// Closing steps back out of the photo's history entry; route() then hides the viewer.
// A viewer opened from a shared link has no entry to step back to, so it just drops the photo from the address.
function close() {
  if (pushed) return history.back();
  hideViewer();
  history.replaceState(null, "", pageHash() || location.pathname + location.search);
}

function hideViewer() {
  if (lightbox.hidden) return;
  lightbox.hidden = true;
  pushed = false;
  for (const n of document.body.children) n.inert = false;
  if (tripPage.hidden) document.body.style.overflow = "";
  list[current]?.btn?.focus(); // back to the last photo looked at, scrolled into view
}

// Share the photo being viewed: the phone's share sheet where there is one, otherwise copy the link.
const shareBtn = lightbox.querySelector(".lb-share");
shareBtn.addEventListener("click", async () => {
  // the photo's share page, so the link preview shows this photo rather than the site's usual one
  const p = list[current];
  const url = new URL(`p/${p.id}.html${openTripId && openTripId !== PRINTS ? `?trip=${openTripId}` : ""}`, location.href).href;
  if (navigator.share) {
    try { await navigator.share({ title: document.title, url }); } catch {}
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    shareBtn.dataset.done = "Link copied";
  } catch {
    shareBtn.dataset.done = "Copy the address bar";
  }
  clearTimeout(shareBtn.timer);
  shareBtn.timer = setTimeout(() => delete shareBtn.dataset.done, 1800);
});

lightbox.querySelector(".lb-close").addEventListener("click", close);
lightbox.querySelector(".lb-prev").addEventListener("click", () => slide(-1));
lightbox.querySelector(".lb-next").addEventListener("click", () => slide(1));
lightbox.addEventListener("click", (e) => { if (e.target === lightbox || e.target.tagName === "FIGURE" || e.target.classList.contains("lb-track") || e.target.classList.contains("lb-stage")) close(); });

document.addEventListener("keydown", (e) => {
  if (lightbox.hidden) {
    if (e.key === "Escape" && !tripPage.hidden) location.hash = openTripId === PRINTS ? "top" : "trips";
    return;
  }
  if (e.key === "Escape") close();
  if (e.key === "Tab") { // Tab goes round the viewer's buttons instead of leaving it
    const buttons = [...lightbox.querySelectorAll("button, a[href]")].filter((b) => b.offsetParent);
    const at = buttons.indexOf(document.activeElement);
    const next = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
    e.preventDefault();
  }
  if (e.key === "ArrowLeft") slide(-1);
  if (e.key === "ArrowRight") slide(1);
});

// Moving to the next or previous photo slides the whole row along by one photo.
// `from` is how far a swipe has already dragged it, so the slide carries on from the finger.
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const GAP = 24; // space between photos while they slide
const ease = "cubic-bezier(.22,.8,.26,1)";
let moving = null; // the slide animation under way, if any
let done = null; // finishes it: moves the photos round and shows the new one's details

function slide(dir, from = 0, speed = 0) {
  finishSlide(); // a second swipe or key press during a slide jumps the first one to its end
  if (list.length < 2) return snapBack(from);
  if (calm.matches) { lbTrack.style.transform = ""; return step(dir); }
  const far = lbTrack.clientWidth + GAP;
  const left = far - Math.abs(from);
  // a fast flick keeps its speed; otherwise the slide takes about a third of a second
  const duration = Math.max(160, Math.min(380, speed > 0.4 ? left / speed * 1.6 : 340 * left / far + 60));
  lbTrack.style.transform = "";
  moving = lbTrack.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${-dir * far}px)` }], { duration, easing: ease, fill: "forwards" });
  done = () => { moving.cancel(); moving = done = null; step(dir); };
  moving.finished.then(() => done?.(), () => {});
}

function finishSlide() { if (done) done(); }

// Rotate the slots so the photo that slid in is in the middle, then load the new neighbour.
// Nothing that is on screen changes picture, so there is no flash.
function step(dir) {
  current = (current + dir + list.length) % list.length;
  if (dir > 0) slots.push(slots.shift()); else slots.unshift(slots.pop());
  const edge = dir > 0 ? 2 : 0;
  fill(slots[edge], at(current + dir));
  fill(slots[1], list[current]); // only differs in a two-photo list
  place();
  showInfo();
}

function snapBack(from) {
  lbTrack.style.transform = "";
  if (from) lbTrack.animate([{ transform: `translateX(${from}px)` }, { transform: "none" }], { duration: 260, easing: ease });
}

// On touch screens the row of photos follows the finger, then slides on or springs back.
let touchX = null, touchY = 0, dragX = 0, lastX = 0, lastT = 0, speed = 0, sideways = null;
lightbox.addEventListener("touchstart", (e) => {
  if (e.touches.length > 1 || e.target.closest(".lb-top")) { touchX = null; return; } // pinch zoom, or a button
  finishSlide();
  touchX = lastX = e.touches[0].clientX; touchY = e.touches[0].clientY;
  lastT = e.timeStamp; dragX = 0; speed = 0; sideways = null;
}, { passive: true });
lightbox.addEventListener("touchmove", (e) => {
  if (touchX === null || e.touches.length > 1) return;
  const x = e.touches[0].clientX;
  dragX = x - touchX;
  if (sideways === null && (Math.abs(dragX) > 6 || Math.abs(e.touches[0].clientY - touchY) > 6))
    sideways = Math.abs(dragX) > Math.abs(e.touches[0].clientY - touchY);
  if (!sideways) return;
  if (e.timeStamp > lastT) { speed = (x - lastX) / (e.timeStamp - lastT); lastX = x; lastT = e.timeStamp; }
  lbTrack.style.transform = `translateX(${list.length < 2 ? dragX / 3 : dragX}px)`;
}, { passive: true });
const endTouch = () => {
  if (touchX === null) return;
  touchX = null;
  if (!sideways) return snapBack(0);
  const flick = Math.abs(speed) > 0.35 && Math.sign(speed) === Math.sign(dragX);
  if (Math.abs(dragX) > lbTrack.clientWidth * 0.25 || (flick && Math.abs(dragX) > 20)) {
    return slide(dragX < 0 ? 1 : -1, dragX, Math.abs(speed));
  }
  snapBack(dragX);
};
lightbox.addEventListener("touchend", endTouch);
lightbox.addEventListener("touchcancel", endTouch);

// ---- Trips: a card for each trip, and a page with a map of where its photos were taken ----

const tripPage = document.getElementById("trip-page");
const tripBody = document.getElementById("trip-body");
let tripsById = new Map();
let openTripId = null; // the trip page that is showing, if any (PRINTS for the prints page, which shares its layout)
const PRINTS = "#prints";
let tripItems = []; // that trip's photos, in viewer order

function renderTrips(trips, years) {
  if (!trips.length) return;
  const byId = new Map();
  for (const y of years) for (const m of y.months) for (const p of m.photos) byId.set(p.src.match(/_([^/]+)\.\w+$/)[1], p);
  const section = document.getElementById("trips");
  const cards = document.getElementById("trip-cards");
  const built = [];
  for (const trip of trips) {
    const places = trip.places.map((pl) => ({ ...pl, photos: pl.photos.map((id) => byId.get(id)).filter(Boolean) })).filter((pl) => pl.photos.length);
    places.sort((a, b) => Math.min(...a.photos.map((p) => Date.parse(p.date))) - Math.min(...b.photos.map((p) => Date.parse(p.date))));
    const others = (trip.photos || []).map((id) => byId.get(id)).filter(Boolean);
    const all = [...places.flatMap((pl) => pl.photos), ...others];
    if (!all.length) continue;
    const t = { ...trip, places, others, all, when: dateSpan(all) };
    tripsById.set(trip.id, t);
    const cover = (trip.cover && byId.get(trip.cover)) || all.find((p) => p.h > p.w) || all[0];
    const start = all.map((p) => p.date).filter(Boolean).sort()[0] || "";
    built.push({ start, node: el("div", { className: "trip-item" }, [
      el("a", { className: "trip-card", href: `#trip/${trip.id}` }, [
        el("img", { src: cover.small || cover.thumb, alt: "", loading: "lazy", decoding: "async" }),
        el("div", { className: "trip-card-text" }, [
          el("h3", {}, [flag(trip), trip.name]),
          el("p", { textContent: `${t.when} · ${all.length} photos` }),
        ]),
      ]),
    ]) });
  }
  built.sort((a, b) => b.start.localeCompare(a.start)); // newest trip first
  cards.append(...built.map((b) => b.node));
  if (!tripsById.size) return;
  section.hidden = false;
  yearNav.prepend(el("a", { href: "#trips", textContent: "Trips" }));
}

// The trip's country flag (vendor/flags), shown before its name.
function flag(trip) {
  return trip.country ? el("img", { className: "flag", src: `vendor/flags/${trip.country}.svg`, alt: "" }) : "";
}

// "Aug – Sep 2026", "Jul 2024" or "Dec 2025 – Jan 2026"
function dateSpan(photos) {
  const dates = photos.map((p) => p.date).filter(Boolean).sort();
  if (!dates.length) return "";
  const fmt = (d, opts) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en", { timeZone: "UTC", ...opts });
  const [a, b] = [dates[0], dates.at(-1)];
  if (a.slice(0, 7) === b.slice(0, 7)) return fmt(a, { month: "short", year: "numeric" });
  if (a.slice(0, 4) === b.slice(0, 4)) return `${fmt(a, { month: "short" })} – ${fmt(b, { month: "short", year: "numeric" })}`;
  return `${fmt(a, { month: "short", year: "numeric" })} – ${fmt(b, { month: "short", year: "numeric" })}`;
}

// The address decides what's showing: "#trip/<trip>" opens a trip page, "#prints" the photos on sale,
// and "#photo/<photo>", "#trip/<trip>/<photo>" or "#prints/<photo>" opens that photo in the viewer.
function route() {
  const m = location.hash.match(/^#trip\/([\w-]+)(?:\/([\w-]+))?/);
  const trip = m && tripsById.get(m[1]);
  const pm = location.hash.match(/^#prints(?:\/([\w-]+))?$/);
  if (trip) { if (openTripId !== trip.id) openTrip(trip); }
  else if (pm) { if (openTripId !== PRINTS) openPrints(); }
  else if (!tripPage.hidden) closeTrip();
  const id = trip ? m[2] : pm ? pm[1] : location.hash.match(/^#photo\/([\w-]+)/)?.[1];
  const items = trip || pm ? tripItems : flat;
  const i = id ? items.findIndex((p) => p.id === id) : -1;
  if (i < 0) return hideViewer();
  if (lightbox.hidden) open(i, items, true);
  else if (list[current] !== items[i]) { list = items; show(i); }
}
addEventListener("hashchange", route);

function openTrip(trip) {
  const items = [];
  const byDate = (a, b) => (a.date || "").localeCompare(b.date || "");
  const sections = trip.places.map((pl, i) => {
    const grid = el("div", { className: "grid" });
    for (const p of [...pl.photos].sort(byDate)) grid.append(tile(p, `${pl.name} · ${trip.name}`, items));
    const count = `${pl.photos.length} photo${pl.photos.length === 1 ? "" : "s"}`;
    // Cities with only a few photos sit side by side, sized so their photos share a row height.
    const width = pl.photos.reduce((sum, p) => sum + p.w / p.h, 0);
    const name = el("h3", {}, [pl.name, ...(pl.local ? [el("span", { className: "place-local", lang: pl.lang || "", textContent: pl.local })] : []), el("span", { textContent: count })]);
    const section = el("section", { className: width <= 4 ? "place compact" : "place", id: `place-${i}` }, [el("div", { className: "place-head" }, [name]), grid]);
    section.style.setProperty("--w", width.toFixed(3));
    return section;
  });
  if (trip.others.length) {
    const grid = el("div", { className: "grid" });
    for (const p of [...trip.others].sort(byDate)) grid.append(tile(p, trip.name, items));
    sections.push(el("section", { className: "place" }, [el("h3", { textContent: "More from the trip" }), grid]));
  }
  const map = el("div", { className: "trip-map", id: "trip-map" });
  // The route, in the order the places were visited; each stop jumps back up to its photos.
  const stops = el("ol", { className: "trip-stops" }, trip.places.map((pl, i) =>
    el("li", {}, [el("button", { type: "button", onclick: () => goToPlace(i) }, [
      el("span", { className: "stop-num", textContent: i + 1 }),
      el("span", { className: "stop-name", textContent: pl.name }),
      el("span", { className: "stop-meta", textContent: `${dateSpan(pl.photos)} · ${pl.photos.length} photo${pl.photos.length === 1 ? "" : "s"}` }),
    ])])));
  tripBody.replaceChildren(
    el("div", { className: "trip-title" }, [
      el("h1", {}, [flag(trip), trip.name]),
      el("p", { textContent: `${trip.when} · ${trip.all.length} photos · ${trip.places.length} ${trip.places.length === 1 ? "place" : "places"}` }),
    ]),
    el("div", { className: "places" }, sections),
    el("section", { className: "trip-map-section" }, [
      el("div", { className: "trip-map-head" }, [el("p", { className: "eyebrow", textContent: "The route" }), el("h2", { textContent: "Where these were taken" })]),
      el("div", { className: "trip-map-wrap" }, [map, stops]),
    ]),
  );
  openTripId = trip.id;
  tripItems = items;
  tripPage.dataset.country = trip.country || "";
  tripPage.querySelector(".trip-back").href = "#trips";
  document.getElementById("trip-bar-name").textContent = trip.name;
  tripPage.hidden = false;
  tripPage.scrollTop = 0;
  document.body.style.overflow = "hidden";
  tripPage.querySelectorAll(".grid button").forEach((b) => b.classList.add("in"));
  document.title = `${trip.name} · Edward Khouy-Ly`;
  drawMap(map, trip);
}

// The photos that have an Etsy listing, newest listing first, laid out like a store shelf:
// each card shows the photo (tap to view it large), its name, where and when it was taken, and a Buy button.
function openPrints() {
  const items = [];
  const grid = el("div", { className: "products" });
  const onSale = Object.keys(listings).reverse().map((id) => flat.find((p) => p.id === id)).filter(Boolean);
  for (const p of onSale) {
    const where = placeOf(p.id);
    const when = p.date ? new Date(`${p.date}T00:00:00Z`).toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" }) : "";
    const btn = tile(p, "Available as a print", items);
    btn.classList.add("in");
    grid.append(el("article", { className: "product" }, [
      el("div", { className: "product-photo" }, [btn]),
      el("div", { className: "product-info" }, [
        el("p", { className: "product-kicker", textContent: "Printed to order" }),
        el("h3", { textContent: printTitles[p.id] || where || when }),
        el("p", { className: "product-meta", textContent: [where, when].filter((x, i, a) => x && a.indexOf(x) === i).join(" · ") }),
        el("a", { className: "btn-blue", href: listings[p.id], target: "_blank", rel: "noopener", textContent: "Buy" }),
      ]),
    ]));
  }
  const count = `${onSale.length} photograph${onSale.length === 1 ? "" : "s"}`;
  tripBody.replaceChildren(
    el("div", { className: "trip-title" }, [
      el("h1", {}, ["Prints. ", el("span", { textContent: "Take home a favourite." })]),
      el("p", { textContent: `${count} · printed to order` }),
    ]),
    el("p", { className: "prints-how", textContent: "Tap a photograph to see it large, or choose Buy for sizes and prices." }),
    grid,
    el("p", { className: "prints-shop" }, [
      el("a", { className: "order-prints", href: shopUrl, target: "_blank", rel: "noopener", textContent: "Visit Shop" }),
    ]),
  );
  openTripId = PRINTS;
  tripItems = items;
  tripPage.dataset.country = "";
  tripPage.querySelector(".trip-back").href = "#top";
  document.getElementById("trip-bar-name").textContent = "Order Prints";
  tripPage.hidden = false;
  tripPage.scrollTop = 0;
  document.body.style.overflow = "hidden";
  tripPage.querySelectorAll(".grid button").forEach((b) => b.classList.add("in"));
  document.title = "Order Prints · Edward Khouy-Ly";
}

// "Busan, Korea" for a photo on a trip, otherwise "".
function placeOf(id) {
  for (const t of tripsById.values()) {
    for (const pl of t.places) if (pl.photos.some((p) => photoId(p) === id)) return t.name.startsWith(pl.name) ? t.name : `${pl.name}, ${t.name}`;
    if (t.others.some((p) => photoId(p) === id)) return t.name;
  }
  return "";
}

function closeTrip() {
  openTripId = null;
  tripItems = [];
  tripPage.hidden = true;
  tripBody.replaceChildren();
  document.body.style.overflow = "";
  document.title = "Edward Khouy-Ly · Photographs";
}

tripPage.addEventListener("scroll", () => tripPage.classList.toggle("scrolled", tripPage.scrollTop > 160), { passive: true });

// Leaflet is only fetched the first time someone opens a trip.
let leaflet;
function loadLeaflet() {
  leaflet ??= new Promise((resolve, reject) => {
    const base = "vendor/leaflet/"; // Leaflet 1.9.4, kept in the repo
    document.head.append(el("link", { rel: "stylesheet", href: `${base}leaflet.css` }));
    const script = el("script", { src: `${base}leaflet.js` });
    script.onload = () => resolve(window.L);
    script.onerror = reject;
    document.head.append(script);
  });
  return leaflet;
}

// The trip's outline map (built by scripts/build-maps.mjs), fetched once per trip.
const outlines = new Map();
function tripOutline(trip) {
  if (!outlines.has(trip.id)) outlines.set(trip.id, fetch(`photos/maps/${trip.id}.json`).then((r) => r.json()).catch(() => null));
  return outlines.get(trip.id);
}

function goToPlace(i) {
  const target = document.getElementById(`place-${i}`);
  target.scrollIntoView({ behavior: "smooth", block: "start" });
  target.classList.add("flash");
  setTimeout(() => target.classList.remove("flash"), 1400);
}

async function drawMap(node, trip) {
  let L;
  try { L = await loadLeaflet(); } catch { node.closest(".trip-map-section").remove(); return; }
  if (!node.isConnected) return;
  // A drawn map rather than street tiles: plain land and sea, with the trip's country tinted.
  let outline;
  outline = await tripOutline(trip);
  if (!node.isConnected) return;
  const map = L.map(node, { scrollWheelZoom: false, zoomControl: false, attributionControl: true, zoomSnap: 0.25, minZoom: 4, maxZoom: 11 });
  L.control.zoom({ position: "bottomright" }).addTo(map);
  map.attributionControl.setPrefix(false).addAttribution("Natural Earth");
  const points = trip.places.map((pl) => [pl.lat, pl.lng]);
  if (points.length === 1) map.setView(points[0], 8);
  else map.fitBounds(points, { padding: [80, 80], maxZoom: 9 });
  if (outline) {
    L.geoJSON(outline, {
      interactive: false,
      style: (f) => ({ className: f.properties.home ? "land home" : "land", weight: 1, fillOpacity: 1 }),
    }).addTo(map);
  }
  if (points.length > 1) {
    // Each leg takes the colour of the stop it leaves from, so two-colour flags alternate along the route.
    const colors = () => { const s = getComputedStyle(node); return [s.getPropertyValue("--accent").trim(), s.getPropertyValue("--route").trim()]; };
    const legs = [];
    for (let i = 1; i < points.length; i++) {
      legs.push(L.polyline([points[i - 1], points[i]], { color: colors()[(i - 1) % 2], weight: 2.5, opacity: 0.9, dashArray: "2 8", lineCap: "round", interactive: false }).addTo(map));
    }
    // The flag colours are a little brighter on black, so recolour the route when the theme changes.
    const recolor = () => {
      if (!node.isConnected) return removeEventListener("themechange", recolor);
      const c = colors();
      legs.forEach((leg, i) => leg.setStyle({ color: c[i % 2] }));
    };
    addEventListener("themechange", recolor);
  }
  trip.places.forEach((pl, i) => {
    const cover = pl.photos[0];
    const icon = L.divIcon({
      className: "",
      html: `<div class="pin${i % 2 ? " alt" : ""}" style="background-image:url('${cover.small || cover.thumb}')"><span>${i + 1}</span></div>`,
      iconSize: [56, 56], iconAnchor: [28, 28],
    });
    L.marker(points[i], { icon, title: pl.name, keyboard: true })
      .bindTooltip(`<strong>${pl.name}</strong> · ${pl.photos.length} photo${pl.photos.length === 1 ? "" : "s"}`, { className: "pin-label", direction: "top", offset: [0, -32] })
      .on("click", () => goToPlace(i))
      .addTo(map);
  });
  if (outline) map.setMaxBounds(L.latLngBounds(outline.bounds)); // nothing is drawn past the outline's edge
}
