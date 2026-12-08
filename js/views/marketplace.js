/* js/views/marketplace.js - Marketplace page: group buying offers for feed, chicks, vaccines and equipment.
   Data comes from GET /api/marketplace/offers/ (AgroAPI.listMarketOffers). With ?demo=1 it shows sample offers instead.
   The API gives: id, listing, product_name, original_price, discounted_price_per_unit, target_quantity, min_threshold,
   expiry_date, terms_and_conditions, status, created_at.
   The page also calls GET /api/marketplace/products/ and joins it to each offer by listing id, to add supplier_name,
   unit (base_unit_name), location and category. These are used when present and hidden when not:
   The offers call now also sends reserved_quantity, paid_quantity and progress_percentage (0 to 100) on every offer.
   The products call sends supplier_is_verified (boolean), which drives the Verified badge. */
"use strict";

  const MARKET_CATS = [["all", "All offers"], ["feed", "Feed"], ["chicks", "Chicks"], ["vaccines", "Vaccine"], ["equipment", "Equipment"]];
  const MARKET_CAT_ICON = { feed: "feedBag", chicks: "chick", vaccines: "syringe", equipment: "drinker", other: "market" };
  let MK_DEMO = new URLSearchParams(location.search).has("demo");
  const MK_DEMO_OFFERS = [
    { id: 1, product_name: "Topfeed Layer Mash", supplier_name: "Premier Feed Mills", supplier_verified: true, original_price: "20000", discounted_price_per_unit: "18500", unit: "25 kg bag", target_quantity: "1000", min_threshold: "300", reserved_quantity: 620, joined_count: 24, paid_quantity: 410, location: "Abeokuta, Ogun", category: "feed", expiry_date: new Date(Date.now() + 2.5 * 864e5).toISOString(), terms_and_conditions: "Pay within 48 hours of the offer closing. Collect from the supplier\u2019s depot.", status: "OPEN" },
    { id: 2, product_name: "Day-old ISA Brown Chicks", supplier_name: "Zartech Hatchery", supplier_verified: true, original_price: "1800", discounted_price_per_unit: "1600", unit: "chick", target_quantity: "500", min_threshold: "100", reserved_quantity: 350, joined_count: 18, paid_quantity: 200, location: "Ibadan, Oyo", category: "chicks", expiry_date: new Date(Date.now() + 1.5 * 864e5).toISOString(), terms_and_conditions: "", status: "OPEN" },
    { id: 3, product_name: "Newcastle Disease Vaccine", supplier_name: "Kaduna Vet Supplies", supplier_verified: true, original_price: "5000", discounted_price_per_unit: "4500", unit: "100-dose vial", target_quantity: "100", min_threshold: "30", reserved_quantity: 60, joined_count: 9, paid_quantity: 35, location: "Chikun, Kaduna", category: "vaccines", expiry_date: new Date(Date.now() + 4.5 * 864e5).toISOString(), terms_and_conditions: "", status: "OPEN" },
    { id: 4, product_name: "10-litre Poultry Drinker", supplier_name: "Ogun Farm Supplies", supplier_verified: true, original_price: "4200", discounted_price_per_unit: "3800", unit: "drinker", target_quantity: "100", min_threshold: "20", reserved_quantity: 42, joined_count: 7, paid_quantity: 20, location: "Sagamu, Ogun", category: "equipment", expiry_date: new Date(Date.now() + 3.5 * 864e5).toISOString(), terms_and_conditions: "", status: "OPEN" },
  ];

  // status: "idle" | "loading" | "ready" | "error"
  const mkState = { cat: "all", query: "", status: "idle", offers: [], error: "", tab: "browse", loc: "all", open: "", detail: "", otab: "active" };

  const mkNum = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
  // The naira sign is written out so it shows the same on every device. Amounts here are always Nigerian Naira.
  const mkMoney = (n) => "\u20A6" + new Intl.NumberFormat("en-NG", { maximumFractionDigits: 2 }).format(n);
  const mkPct = (a, b) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);
  const mkQty = (n) => new Intl.NumberFormat("en-NG", { maximumFractionDigits: 2 }).format(n);

  // The API has no category field yet, so a guess from the product name picks the icon and the chip filter.
  function mkGuessCat(name) {
    const t = String(name || "").toLowerCase();
    if (/feed|mash|pellet|grower|starter|finisher|maize|concentrate/.test(t)) return "feed";
    if (/chick|pullet|day-old|dop\b/.test(t)) return "chicks";
    if (/vaccin|vial|antibiotic|drug|medicine|vitamin/.test(t)) return "vaccines";
    if (/drinker|feeder|cage|tray|crate|heater|equipment|incubator/.test(t)) return "equipment";
    return "other";
  }

  // The backend's product category (for example "FEED") to one of the page's categories. Unknown values return "".
  function mkCatOf(c) {
    const t = String(c || "").toLowerCase();
    if (/feed/.test(t)) return "feed";
    if (/chick|livestock|bird/.test(t)) return "chicks";
    if (/vaccin|medic|drug|health/.test(t)) return "vaccines";
    if (/equip|tool|machin/.test(t)) return "equipment";
    return "";
  }

  function mkNorm(o) {
    const orig = mkNum(o.original_price), disc = mkNum(o.discounted_price_per_unit);
    const exp = o.expiry_date ? new Date(o.expiry_date) : null;
    const title = o.product_name || "Offer";
    const cat = MARKET_CAT_ICON[o.category] ? o.category : mkGuessCat(title);
    return {
      id: o.id, title: title, supplier: o.supplier_name || "", verified: !!(o.supplier_is_verified || o.supplier_verified || o.verified),
      price: disc != null ? disc : orig, original: disc != null && orig != null && orig > disc ? orig : null,
      unit: o.unit || o.base_unit_name || "", target: mkNum(o.target_quantity), min: mkNum(o.min_threshold),
      reserved: mkNum(o.reserved_quantity), paid: mkNum(o.paid_quantity), progress: mkNum(o.progress_percentage), location: o.location || "", cat: cat,
      expiry: exp && !isNaN(exp) ? exp : null, terms: o.terms_and_conditions || "",
      joined: mkNum(o.joined_count != null ? o.joined_count : o.participants_count != null ? o.participants_count : o.farmers_count != null ? o.farmers_count : o.members_count),
      image: (function (u) { return /^(https?:|\/)/.test(u) ? u : ""; })(o.product_image_url || o.image_url || o.image || ""),
    };
  }

  // The server sends progress_percentage (0 to 100). If it is missing, work it out from reserved and target.
  function mkProgress(o) {
    if (o.progress != null) return Math.max(0, Math.min(100, Math.round(o.progress)));
    return mkPct(o.reserved, o.target);
  }

  // The product's first picture, if the products call sends one (a list of strings or of {image|url} objects).
  function mkPickImage(p) {
    if (!p) return "";
    const a = p.images || p.product_images || [];
    const f = Array.isArray(a) ? a[0] : null;
    return p.image_url || (f && typeof f === "object" ? (f.image_url || f.image || f.url || f.file) : f) || p.image || "";
  }
  // "25 kg bag" -> "bags", "chick" -> "chicks": the last word of the unit, in the plural.
  function mkUnitWord(u) {
    const w = String(u || "").trim().split(/\s+/).pop().toLowerCase();
    return !w ? "" : /s$/.test(w) ? w : w + "s";
  }

  function mkDaysLeft(o) { return o.expiry ? Math.ceil((o.expiry - Date.now()) / 864e5) : null; }
  function mkClosesText(o) {
    if (!o.expiry) return "";
    const ms = o.expiry - Date.now();
    if (ms < 0) return "Closed";
    if (ms < 864e5) { const h = Math.max(1, Math.ceil(ms / 36e5)); return `Closes in ${h} hr${h === 1 ? "" : "s"}`; }
    const d = Math.ceil(ms / 864e5);
    return d === 1 ? "Closes in 1 day" : `Closes in ${d} days`;
  }

  function mkFiltered() {
    const q = mkState.query.trim().toLowerCase();
    return mkState.offers.filter((o) =>
      (mkState.cat === "all" || o.cat === mkState.cat) && (mkState.loc === "all" || o.location === mkState.loc) &&
      (!q || `${o.title} ${o.supplier} ${o.location} ${o.cat}`.toLowerCase().includes(q)));
  }

  async function loadMarket() {
    if (mkState.status === "loading") return;
    // Offers already on screen stay visible while they refresh quietly; only a first load shows placeholders.
    if (!mkState.offers.length) { mkState.status = "loading"; paintMarket(); }
    try {
      let rows;
      if (MK_DEMO) { await new Promise((r) => setTimeout(r, 500)); rows = MK_DEMO_OFFERS; }
      else {
        // An offer only knows its listing id. The products call says who sells it, in what unit and where.
        // If it fails, the offers still show, just without those details.
        const [offers, products] = await Promise.all([AgroAPI.listMarketOffers(), AgroAPI.listMarketProducts().catch(() => [])]);
        const byListing = {};
        products.forEach((p) => (p.listings || []).forEach((l) => { byListing[l.id] = { p: p, l: l }; }));
        rows = offers.map((o) => {
          const hit = byListing[o.listing];
          return hit ? Object.assign({}, o, { supplier_name: hit.p.supplier_name, supplier_is_verified: hit.p.supplier_is_verified, unit: hit.p.base_unit_name, location: hit.l.location, category: mkCatOf(hit.p.category), image: mkPickImage(hit.p) }) : o;
        });
      }
      mkState.offers = rows.map(mkNorm);
      mkState.status = "ready"; mkState.error = "";
    } catch (err) {
      mkState.status = "error";
      mkState.error = (err && err.message) || "We could not load the offers.";
    }
    paintMarket();
  }

  function mkSkeleton() {
    return Array.from({ length: 4 }, () => `<div class="mk-card mk-skel" aria-hidden="true">
      <div class="mk-top"><i class="sk sk-ico"></i><i class="sk sk-line" style="width:90px"></i></div>
      <i class="sk sk-line" style="width:70%;height:22px;margin-top:22px"></i>
      <i class="sk sk-line" style="width:45%;margin-top:12px"></i>
      <i class="sk sk-line" style="width:38%;height:28px;margin-top:20px"></i>
      <i class="sk sk-line" style="width:100%;height:8px;margin-top:16px"></i>
      <div class="mk-foot"><i class="sk sk-line" style="width:90px"></i><i class="sk sk-btn"></i></div>
    </div>`).join("");
  }

  function mkCard(o) {
    const ms = o.expiry ? o.expiry - Date.now() : null;
    const closed = ms != null && ms < 0, urgent = ms != null && ms >= 0 && ms < 864e5;
    const closes = mkClosesText(o);
    const off = o.original ? Math.round((1 - o.price / o.original) * 100) : 0;
    const hasBar = o.reserved != null && o.target > 0;
    const left = mkLeft(o), word = mkUnitWord(o.unit), pct = mkProgress(o);
    return `<article class="mk-card">
      <div class="mk-media">${o.image ? `<img src="${esc(o.image)}" alt="" loading="lazy">` : `<span class="mk-media-ico" aria-hidden="true">${icon(MARKET_CAT_ICON[o.cat], 40)}</span>`}
        <span class="mk-badge">${closed ? "Closed" : "Open deal"}</span>${off > 0 ? `<span class="mk-save">Save ${off}%</span>` : ""}
      </div>
      <div class="mk-body">
        <h3>${esc(o.title)}</h3>
        ${o.supplier ? `<div class="mk-supplier"><span>${esc(o.supplier)}</span>${o.verified ? `<span class="mk-verified">${icon("verified", 13)}Verified</span>` : ""}</div>` : ""}
        <div class="mk-price"><b>${o.price != null ? mkMoney(o.price) : "Price on request"}</b>${o.unit ? `<span>/ ${esc(o.unit)}</span>` : ""}${o.original ? `<s>${mkMoney(o.original)}</s>` : ""}</div>
        ${hasBar ? `<div class="mk-counts"><span>${mkQty(o.reserved)} of ${mkQty(o.target)}${word ? " " + esc(word) : ""} reserved</span><span class="mk-pct">${pct}%</span></div>
        <div class="mk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${pct}% reserved"><i class="p" style="width:${pct}%"></i></div>
        <div class="mk-counts mk-left"><span class="mk-leftn">${left === 0 ? "Fully reserved" : `${mkQty(left)}${word ? " " + esc(word) : ""} left!`}</span>${o.joined != null ? `<span>${icon("users", 13)} ${mkQty(o.joined)} joined</span>` : ""}</div>`
        : `<div class="mk-counts mk-targets"><span>${o.target != null ? `Target ${mkQty(o.target)}` : ""}</span><span>${o.min != null ? `Minimum ${mkQty(o.min)}` : ""}</span></div>`}
        <div class="mk-foot">
          <span class="mk-loc">${o.location ? `${icon("pin", 14)}${esc(o.location)}` : ""}</span>
          ${closes ? `<span class="mk-when${urgent ? " low" : ""}">${icon("clock", 14)}${esc(closes)}</span>` : ""}
        </div>
        <button class="btn mk-join" type="button" data-action="view-offer" data-id="${esc(o.id)}">${closed ? "View deal" : "Join Deal"}${icon("arrowRight", 16)}</button>
      </div>
    </article>`;
  }

  function mkMessage(iconName, title, text, btnLabel, action) {
    return `<div class="mk-empty">${icon(iconName, 28)}<h2>${esc(title)}</h2><p>${esc(text)}</p><button class="btn ghost" type="button" data-action="${action}">${esc(btnLabel)}</button></div>`;
  }

  function mkGridHTML() {
    if (mkState.status === "loading" || mkState.status === "idle") return mkSkeleton();
    if (mkState.status === "error") return mkMessage("help", "We could not load the offers", mkState.error, "Retry", "market-retry");
    if (!mkState.offers.length) return mkMessage("market", "No group offers right now", "New offers from verified suppliers will show up here. Check back soon.", "Refresh", "market-retry");
    const list = mkFiltered();
    if (!list.length) return `<div class="mk-empty">${icon("market", 28)}<h2>No offers found</h2><p>Try a different category or location.</p><button class="btn ghost" type="button" data-mk="clear-filters">Clear filters</button></div>`;
    return list.map(mkCard).join("");
  }

  function mkCountText() {
    if (mkState.status === "loading" || mkState.status === "idle") return "Loading offers\u2026";
    if (mkState.status === "error" || !mkState.offers.length) return "";
    const n = mkFiltered().length;
    return `${n} group offer${n === 1 ? "" : "s"}`;
  }

  // The two dropdowns above the cards: category and location.
  function mkDD(key, iconHTML, label, opts, cur) {
    const open = mkState.open === key;
    return `<div class="mk-dd"><button type="button" class="mk-dd-btn" data-mk="dd" data-dd="${key}" aria-haspopup="listbox" aria-expanded="${open}">${iconHTML}<span>${esc(label)}</span>${icon("chevronDown", 16)}</button>${open ? `<div class="mk-dd-menu" role="listbox">${opts.map(([v, l]) => `<button type="button" role="option" class="mk-dd-opt" data-mk="dd-pick" data-dd="${key}" data-v="${esc(v)}" aria-selected="${v === cur}">${esc(l)}</button>`).join("")}</div>` : ""}</div>`;
  }
  function mkFiltersHTML() {
    const locs = [...new Set(mkState.offers.map((o) => o.location).filter(Boolean))].sort();
    const catLabel = (MARKET_CATS.find((c) => c[0] === mkState.cat) || MARKET_CATS[0])[1];
    return mkDD("cat", "", catLabel, MARKET_CATS, mkState.cat) +
      mkDD("loc", icon("pin", 15), mkState.loc === "all" ? "All locations" : mkState.loc, [["all", "All locations"]].concat(locs.map((l) => [l, l])), mkState.loc);
  }

  function marketplaceView() {
    setTimeout(loadMarket, 0); // fetch after the page is on screen
    if (mkState.tab === "orders") setTimeout(() => mkLoadOrders(true), 0);
    return `<section class="mk">
      <div class="mk-head">
        <h1>Marketplace</h1>
        <p class="mk-sub">Good inputs. Better prices. Buy together with farmers near you.</p>
      </div>
      <div class="mk-tabs" role="tablist" aria-label="Marketplace sections">
        <button type="button" class="mk-tab" role="tab" data-mk="tab" data-tab="browse" aria-selected="${mkState.tab === "browse"}">Marketplace</button>
        <button type="button" class="mk-tab" role="tab" data-mk="tab" data-tab="orders" aria-selected="${mkState.tab === "orders"}">My Group Orders</button>
      </div>
      <div id="mk-browse"${mkState.tab === "browse" ? "" : " hidden"}>
        <div id="mk-list"${mkState.detail ? " hidden" : ""}>
          <div class="mk-filters" id="mk-filters">${mkFiltersHTML()}</div>
          <div class="mk-grid" id="mk-grid" aria-busy="${mkState.status === "loading"}">${mkGridHTML()}</div>
        </div>
        <div id="mk-detail"${mkState.detail ? "" : " hidden"}>${mkDetailHTML()}</div>
      </div>
      <div id="mk-orders"${mkState.tab === "orders" ? "" : " hidden"}>${mkOrdersHTML()}</div>
    </section>`;
  }

  // Redraw only the list, so the search box keeps focus while the farmer types.
  function paintMarket() {
    const g = $("#mk-grid"); if (!g) return;
    g.innerHTML = mkGridHTML();
    if (mkState.tab === "orders") mkPaintOrders();
    g.setAttribute("aria-busy", String(mkState.status === "loading"));
    const f = $("#mk-filters"); if (f) f.innerHTML = mkFiltersHTML();
    mkPaintDetail();
  }

  // ---- Offer page: opens in place of the list when a farmer taps "Join Deal" ----
  function mkCountdown(o) {
    if (!o.expiry) return "";
    const ms = o.expiry - Date.now();
    if (ms <= 0) return "Closed";
    const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4);
    const parts = [];
    if (d) parts.push(`${d} ${d === 1 ? "day" : "days"}`);
    if (d || h) parts.push(`${h} ${h === 1 ? "hr" : "hrs"}`);
    parts.push(`${m} ${m === 1 ? "min" : "mins"}`);
    return "Closes in " + parts.join(" ");
  }
  function mkDetailOffer() { return mkState.detail ? mkState.offers.find((x) => String(x.id) === String(mkState.detail)) : null; }

  function mkDetailHTML() {
    const o = mkDetailOffer(); if (!o) return "";
    const word = mkUnitWord(o.unit), left = mkLeft(o), pct = mkProgress(o);
    const closed = o.expiry && o.expiry - Date.now() <= 0, full = left === 0;
    const perSave = o.original && o.price != null ? o.original - o.price : 0;
    const qty = left != null ? Math.min(1, left) : 1;
    const media = o.image ? `<img src="${esc(o.image)}" alt="${esc(o.title)}">` : `<span class="mk-dmedia-ico" aria-hidden="true">${icon(MARKET_CAT_ICON[o.cat], 72)}</span>`;
    const progress = o.reserved != null && o.target > 0 ? `
        <div class="mk-dprog">
          <p class="mk-dprog-n"><b>${esc(mkQty(o.reserved))}</b>/${esc(mkQty(o.target))}${word ? " " + esc(word) : ""} reserved</p>
          <div class="mk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${pct}% reserved"><i class="p" style="width:${pct}%"></i></div>
          ${o.min != null ? `<p class="mk-dunlock">${o.reserved >= o.min ? "Deal unlocked" : `Deal unlocks at ${esc(mkQty(o.min))}${word ? " " + esc(word) : ""}`}</p>` : ""}
          ${o.joined != null ? `<p class="mk-djoined"><span class="mk-dots" aria-hidden="true"><i></i><i></i><i></i></span>${esc(mkQty(o.joined))} farmers have joined</p>` : ""}
          ${o.expiry ? `<div class="mk-dclose">${icon("clock", 18)}<span id="mk-countdown">${esc(mkCountdown(o))}</span></div>` : ""}
        </div>` : (o.expiry ? `<div class="mk-dprog"><div class="mk-dclose mk-dclose-solo">${icon("clock", 18)}<span id="mk-countdown">${esc(mkCountdown(o))}</span></div></div>` : "");
    const form = closed ? `<p class="mk-closed">This offer has closed.</p>`
      : full ? `<p class="mk-closed">This offer is fully reserved.</p>`
      : o.price == null ? `<p class="mk-closed">Price on request. Contact the supplier to join this deal.</p>`
      : `<form id="offer-form" class="mk-dform" data-id="${esc(o.id)}" novalidate>
          <div class="field" data-name="quantity">
            <label for="mk-qty">How many ${esc(word || "units")} would you like?</label>
            <div class="mk-qtybox"><button type="button" data-mk="qty-minus" aria-label="Reduce quantity">\u2212</button><input id="mk-qty" name="quantity" type="number" inputmode="decimal" min="0" step="any" value="${qty}" autocomplete="off" aria-label="Quantity"><button type="button" data-mk="qty-plus" aria-label="Increase quantity">+</button>${word ? `<span class="mk-qtyunit">${esc(word)}</span>` : ""}</div>
            <p class="error" id="mk-qty-err" role="alert"></p>
          </div>
          <div class="mk-dsum"><div class="mk-dsum-row"><span id="mk-sum-line"></span><b id="mk-total"></b></div>${perSave > 0 ? `<p id="mk-sum-save" class="mk-dsum-save"></p>` : ""}</div>
          <p class="form-error" id="mk-join-err" role="alert" hidden></p>
          <button class="btn mk-dreserve" type="submit" id="mk-join-btn">Reserve My Quantity</button>
        </form>`;
    return `<button type="button" class="mk-back" data-mk="back">\u2190 Back to offers</button>
      <div class="mk-dgrid">
        <div class="mk-dleft">
          <div class="mk-dmedia">${media}</div>
          <div class="mk-trust">${icon("verified", 18)}<div><b>Buy together with confidence</b><p>Verified suppliers. Transparent progress. No payment until your group reaches its minimum.</p></div></div>
        </div>
        <div class="mk-dpanel">
          <h2>${esc(o.title)}</h2>
          ${o.supplier ? `<div class="mk-supplier"><span>${esc(o.supplier)}</span>${o.verified ? `<span class="mk-verified">${icon("verified", 13)}Verified</span>` : ""}</div>` : ""}
          ${o.location ? `<p class="mk-dloc">${icon("pin", 15)}Pickup location: ${esc(o.location)}</p>` : ""}
          <p class="mk-dnote">Reservations open now, until the deal countdown ends.</p>
          ${progress}
          <div class="mk-dprice"><b>${o.price != null ? mkMoney(o.price) : "Price on request"}</b>${o.unit ? `<span>/ ${esc(o.unit)}</span>` : ""}${o.original ? `<s>${mkMoney(o.original)}</s>` : ""}</div>
          ${perSave > 0 ? `<p class="mk-dsave">You save ${mkMoney(perSave)} per ${esc(String(o.unit || "unit").trim().split(/\s+/).pop().toLowerCase())}</p>` : ""}
          ${o.terms ? `<details class="mk-dterms"><summary>Terms and conditions</summary><p>${esc(o.terms)}</p></details>` : ""}
          ${form}
          <p class="mk-note">A reservation is not a payment. A verified payment does not confirm goods were received.</p>
        </div>
      </div>`;
  }

  function mkPaintDetail() {
    const box = $("#mk-detail"), list = $("#mk-list"); if (!box || !list) return;
    const o = mkDetailOffer();
    if (mkState.detail && !o && mkState.status === "ready") mkState.detail = ""; // the offer is gone after a refresh
    const typed = $("#mk-qty") ? $("#mk-qty").value : null;
    const focused = document.activeElement && document.activeElement.id === "mk-qty";
    box.hidden = !mkState.detail; list.hidden = !!mkState.detail;
    box.innerHTML = mkState.detail ? mkDetailHTML() : "";
    const q = $("#mk-qty"); if (q && typed != null) { q.value = typed; if (focused) q.focus(); }
    mkUpdateTotal();
  }

  let mkTimer = 0;
  function mkTick() {
    const el = $("#mk-countdown"), o = mkDetailOffer();
    if (!el || !o) { clearInterval(mkTimer); mkTimer = 0; return; }
    el.textContent = mkCountdown(o);
  }
  function mkOpenDetail(id) {
    if (!mkState.offers.some((x) => String(x.id) === String(id))) return;
    mkState.detail = String(id); mkState.open = "";
    if (mkState.tab !== "browse") mkSetTab("browse");
    mkPaintDetail();
    clearInterval(mkTimer); mkTimer = setInterval(mkTick, 30000);
    const v = $("#view"); if (v) v.scrollTop = 0; window.scrollTo(0, 0);
  }
  function mkCloseDetail() {
    mkState.detail = ""; clearInterval(mkTimer); mkTimer = 0;
    mkPaintDetail();
  }

  function openOfferModal(id, trigger) {
    const o = mkState.offers.find((x) => String(x.id) === String(id)); if (!o) return;
    modalTrigger = trigger || document.activeElement;
    const closes = mkClosesText(o);
    const rows = [
      ["Price", o.price != null ? `${mkMoney(o.price)}${o.unit ? " / " + o.unit : ""}` : "Price on request"],
      o.original ? ["Usual price", mkMoney(o.original)] : null,
      o.location ? ["Pickup location", o.location] : null,
      o.target != null ? ["Target quantity", mkQty(o.target)] : null,
      o.min != null ? ["Minimum to go ahead", mkQty(o.min)] : null,
      o.reserved != null ? ["Reserved", o.target ? `${mkQty(o.reserved)} of ${mkQty(o.target)}` : mkQty(o.reserved)] : null,
      o.paid != null ? ["Paid", mkQty(o.paid)] : null,
      o.expiry ? ["Closes on", o.expiry.toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })] : null,
    ].filter(Boolean);
    $("#modal-root").innerHTML = `
      <div class="backdrop" id="backdrop">
        <div class="modal mk-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button class="close" type="button" data-close aria-label="Close">${icon("x", 18)}</button>
          <div class="mk-top"><span class="mk-ico" aria-hidden="true">${icon(MARKET_CAT_ICON[o.cat], 32)}</span>${closes ? `<span class="mk-closes">${icon("clock", 14)}${esc(closes)}</span>` : ""}</div>
          <h2 id="modal-title">${esc(o.title)}</h2>
          ${o.supplier ? `<p class="sub">${esc(o.supplier)}${o.verified ? ` <span class="mk-verified">${icon("verified", 13)}Verified</span>` : ""}</p>` : ""}
          <dl class="mk-detail">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
          ${o.terms ? `<h3 class="mk-terms-h">Terms and conditions</h3><p class="mk-terms">${esc(o.terms)}</p>` : ""}
          <p class="mk-note">A reservation is not a payment. A verified payment does not confirm goods were received.</p>
          ${mkJoinHTML(o)}
        </div>
      </div>`;
    document.body.style.overflow = "hidden";
    const c = $("#mk-qty") || $(".modal .close"); if (c) c.focus();
  }

  // The "reserve" part of the offer window. Reserving is free: it creates a RESERVED order, not a payment.
  function mkJoinHTML(o) {
    const d = mkDaysLeft(o);
    if (d != null && d < 0) return `<p class="mk-closed">This offer has closed.</p><div class="actions"><button class="btn ghost" type="button" data-close>Close</button></div>`;
    const left = mkLeft(o);
    return `<form id="offer-form" data-id="${esc(o.id)}" novalidate>
      <div class="field" data-name="quantity">
        <label for="mk-qty">Quantity to reserve${o.unit ? ` (${esc(o.unit)})` : ""}</label>
        <div class="mk-stepper"><button type="button" data-mk="qty-minus" aria-label="Reduce quantity">\u2212</button><div class="control"><input id="mk-qty" name="quantity" type="number" inputmode="decimal" min="0" step="any" placeholder="e.g. 50" autocomplete="off"></div><button type="button" data-mk="qty-plus" aria-label="Increase quantity">+</button></div>
        <p class="error" id="mk-qty-err" role="alert"></p>
      </div>
      ${o.price != null ? `<div class="mk-total"><span>Total</span><b id="mk-total">${mkMoney(0)}</b></div>` : ""}
      <p class="mk-hint">Reserving is free and is not a payment.${left != null ? ` ${mkQty(left)} still available.` : ""}</p>
      <p class="form-error" id="mk-join-err" role="alert" hidden></p>
      <div class="actions"><button class="btn ghost" type="button" data-close>Cancel</button><button class="btn" type="submit" id="mk-join-btn">Reserve</button></div>
    </form>`;
  }

  const mkLeft = (o) => (o.reserved != null && o.target != null ? Math.max(0, o.target - o.reserved) : null);

  // Success window shown after a reservation: how many were reserved and how full the group is now.
  function mkShowReserved(o, qty, reserved) {
    const unit = mkUnitWord(o.unit) ? ` ${esc(mkUnitWord(o.unit))}` : "";
    const pct = o.target ? Math.min(100, Math.round((reserved / o.target) * 100)) : 0;
    $("#modal-root").innerHTML = `
      <div class="backdrop" id="backdrop">
        <div class="modal mk-modal mk-done" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button class="close" type="button" data-close aria-label="Close">${icon("x", 18)}</button>
          <span class="mk-done-ico" aria-hidden="true">${icon("check", 18)}</span>
          <h2 id="modal-title">You\u2019re in! ${esc(mkQty(qty))}${unit} reserved</h2>
          <p class="mk-done-sub">Your place in this group is saved. You\u2019ll only pay once the group reaches its minimum.</p>
          ${o.target ? `<div class="mk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${o.target}" aria-valuenow="${reserved}"><i class="p" style="width:${pct}%"></i></div>
          <p class="mk-done-count">${esc(mkQty(reserved))}/${esc(mkQty(o.target))}${unit} reserved</p>` : ""}
          <button class="btn mk-done-btn" type="button" data-mk="view-reservation">View My Reservation</button>
        </div>
      </div>`;
    document.body.style.overflow = "hidden";
    const b = $(".mk-done-btn"); if (b) b.focus();
  }

  // "View My Reservation": closes the window. Point this at your My Group Orders page when it exists.
  const MK_HOOKS = { viewReservation: () => mkSetTab("orders") };
  document.addEventListener("click", (e) => {
    if (!e.target.closest('[data-mk="view-reservation"]')) return;
    closeModal();
    if (MK_HOOKS.viewReservation) MK_HOOKS.viewReservation();
  });

  // ---- My Group Orders: loaded from GET /api/group-orders/my-reservations/ ----
  // Each reservation is { id, quantity, status (RESERVED | PAID | RECEIVED | CANCELLED), payment_status, group_order: { id, offer, reserved_quantity, status }, ... }.
  // The localStorage list below is now used by ?demo=1 only.
  const mkOrders = { status: "idle", rows: [], error: "", busy: "", confirm: "" }; // busy / confirm hold a reservation id
  const MK_STORE = "agroflow_reservations";
  const MK_DEMO_ORDERS = [
    { id: 9001, offerId: 1, title: "Layer Mash 25kg", unit: "25 kg bag", qty: 50, price: 7500, status: "RESERVED", at: new Date().toISOString() },
    { id: 9002, offerId: 1, title: "Layer Mash 25kg", unit: "25 kg bag", qty: 50, price: 7500, status: "RESERVED", at: new Date().toISOString() },
  ];
  function mkLoadReservations() {
    if (MK_DEMO && !localStorage.getItem(MK_STORE)) return MK_DEMO_ORDERS;
    try { const a = JSON.parse(localStorage.getItem(MK_STORE) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function mkSaveReservation(o, qty) {
    const list = mkLoadReservations();
    list.unshift({ id: Date.now(), offerId: o.id, title: o.title, supplier: o.supplier, unit: o.unit, qty: qty, price: o.price, at: new Date().toISOString() });
    try { localStorage.setItem(MK_STORE, JSON.stringify(list.slice(0, 100))); } catch (e) { /* storage full or blocked: the reservation is still on the server */ }
    mkPaintOrders();
  }
  // Turns a server reservation (or a demo one) into the shape the cards use.
  function mkNormOrder(r) {
    const g = r.group_order || {};
    const off = g.offer != null ? g.offer : r.offer != null ? r.offer : r.offerId;
    const priceRaw = r.price_per_unit != null ? r.price_per_unit : r.discounted_price_per_unit != null ? r.discounted_price_per_unit : r.price;
    return {
      id: r.id,
      offerId: off && typeof off === "object" ? off.id : off,
      title: r.product_name || r.offer_title || r.title || g.product_name || (off && typeof off === "object" && off.product_name) || "",
      qty: mkNum(r.quantity != null ? r.quantity : r.qty),
      price: mkNum(priceRaw),
      amount: mkNum(r.payment_amount != null ? r.payment_amount : r.total_amount),
      status: String(r.status || "RESERVED").toUpperCase(),
      ref: r.payment_reference || "",
      groupStatus: String(g.status || "").toUpperCase(),
      unit: r.unit || r.base_unit_name || "",
    };
  }

  async function mkLoadOrders(quiet) {
    if (mkOrders.status === "loading") return;
    if (!quiet || !mkOrders.rows.length) { mkOrders.status = "loading"; mkPaintOrders(); }
    try {
      const rows = MK_DEMO ? mkLoadReservations() : await AgroAPI.listMyReservations();
      mkOrders.rows = rows.map(mkNormOrder);
      mkOrders.status = "ready"; mkOrders.error = "";
    } catch (err) {
      mkOrders.status = "error";
      mkOrders.error = (err && err.message) || "We could not load your group orders.";
    }
    mkPaintOrders();
  }

  async function mkPay(id) {
    const r = mkOrders.rows.find((x) => String(x.id) === String(id));
    if (!r || mkOrders.busy) return;
    mkOrders.busy = String(id); mkOrders.confirm = ""; mkPaintOrders();
    try {
      let res = null;
      if (MK_DEMO) { await new Promise((ok) => setTimeout(ok, 600)); r.status = "PAID"; }
      else res = await AgroAPI.payReservation(id);
      mkOrders.busy = "";
      mkShowPaid(r, res);
      if (!MK_DEMO) { mkLoadOrders(true); loadMarket(); }
    } catch (err) {
      toast((err && err.message) || "The payment did not go through. Please try again.");
    }
    mkOrders.busy = ""; mkPaintOrders();
  }

  async function mkCancel(id) {
    if (mkOrders.busy) return;
    mkOrders.busy = String(id); mkOrders.confirm = ""; mkPaintOrders();
    try {
      if (MK_DEMO) { await new Promise((ok) => setTimeout(ok, 400)); const r = mkOrders.rows.find((x) => String(x.id) === String(id)); if (r) r.status = "CANCELLED"; }
      else { await AgroAPI.cancelReservation(id); mkLoadOrders(true); loadMarket(); }
      toast("Reservation cancelled.");
    } catch (err) {
      toast((err && err.message) || "We could not cancel that reservation. Please try again.");
    }
    mkOrders.busy = ""; mkPaintOrders();
  }

  // Success window after paying.
  function mkShowPaid(r, res) {
    const o = mkState.offers.find((x) => String(x.id) === String(r.offerId)) || null;
    const title = r.title || (o && o.title) || "your order";
    const amount = res && res.amount != null ? mkNum(res.amount) : r.amount != null ? r.amount : (r.price != null ? r.price * r.qty : (o && o.price != null && r.qty != null ? o.price * r.qty : null));
    const ref = (res && res.payment_reference) || r.ref || "";
    $("#modal-root").innerHTML = `
      <div class="backdrop" id="backdrop">
        <div class="modal mk-modal mk-done" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button class="close" type="button" data-close aria-label="Close">${icon("x", 18)}</button>
          <span class="mk-done-ico" aria-hidden="true">${icon("check", 18)}</span>
          <h2 id="modal-title">Payment successful</h2>
          <p class="mk-done-sub">${amount != null ? esc(mkMoney(amount)) + " paid for " : "Payment received for "}${esc(title)}.${ref ? ` Reference: ${esc(ref)}.` : ""}</p>
          <button class="btn mk-done-btn" type="button" data-close>Done</button>
        </div>
      </div>`;
    document.body.style.overflow = "hidden";
    const b = $(".mk-done-btn"); if (b) b.focus();
  }

  // Which sub-tab an order belongs to. Orders saved before statuses existed count as RESERVED (active).
  const MK_ORDER_TABS = [["active", "Active"], ["completed", "Completed"], ["cancelled", "Cancelled"]];
  function mkOrderGroup(r) {
    const st = String(r.status || "RESERVED").toUpperCase();
    if (/CANCEL|REFUND|EXPIRED/.test(st)) return "cancelled";
    if (/PAID|COMPLETE|DELIVER|RECEIVED/.test(st)) return "completed";
    return "active";
  }
  function mkOrderCard(r) {
    const o = mkState.offers.find((x) => String(x.id) === String(r.offerId)) || null;
    const group = mkOrderGroup(r), word = mkUnitWord(r.unit || (o && o.unit));
    const title = r.title || (o && o.title) || `Group order #${r.id}`;
    const price = r.price != null ? r.price : o && o.price != null ? o.price : null;
    const totalN = r.amount != null ? r.amount : price != null && r.qty != null ? price * r.qty : null;
    const total = totalN != null ? mkMoney(totalN) : "";
    const tag = r.status;
    const img = o && o.image ? `<img src="${esc(o.image)}" alt="" loading="lazy">` : `<span class="mk-order-ico" aria-hidden="true">${icon(MARKET_CAT_ICON[(o && o.cat) || mkGuessCat(title)] || "market", 32)}</span>`;
    let progress = "";
    if (o && o.reserved != null && o.target > 0) {
      const pct = mkProgress(o), metNow = o.min != null ? o.reserved >= o.min : o.reserved >= o.target;
      progress = `<div class="mk-order-prog"><div class="mk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${pct}% reserved"><i class="p" style="width:${pct}%"></i></div>
        <p>${esc(mkQty(o.reserved))}/${esc(mkQty(o.target))}${word ? " " + esc(word) : ""} reserved${group === "active" ? ` \u00b7 ${metNow ? "Threshold met" : `Unlocks at ${esc(mkQty(o.min))}`}` : ""}</p></div>`;
    }
    // Paying is open once the group has reached its minimum (the server says so on the group order, or the offer's own numbers show it).
    const met = ["THRESHOLD_MET", "MET"].includes(r.groupStatus) || !!(o && o.reserved != null && (o.min != null ? o.reserved >= o.min : true));
    const busy = String(mkOrders.busy) === String(r.id), confirming = String(mkOrders.confirm) === String(r.id);
    let action = "";
    if (r.status === "RESERVED") {
      if (confirming) {
        action = `<div class="mk-order-confirm" role="alert"><p>Cancel this reservation?</p><button class="btn ghost" type="button" data-mk="cancel-keep">Keep it</button><button class="btn" type="button" data-mk="cancel-yes" data-id="${esc(r.id)}">Yes, cancel</button></div>`;
      } else {
        const dis = busy || (mkOrders.busy ? true : false);
        action = (met
          ? `<button class="btn mk-order-pay" type="button" data-mk="pay-now" data-id="${esc(r.id)}"${dis ? " disabled" : ""}>${busy ? "Working\u2026" : "Pay now"}</button>`
          : `<button class="btn mk-order-pay" type="button" disabled title="You can pay once the group reaches its minimum">Pay now</button>`)
          + `<button class="btn ghost mk-order-cancel" type="button" data-mk="cancel-order" data-id="${esc(r.id)}"${dis ? " disabled" : ""}>Cancel</button>`;
      }
    }
    return `<article class="mk-order">
      <div class="mk-order-media">${img}</div>
      <div class="mk-order-main">
        <h3>${esc(title)}</h3>
        <p class="mk-order-line">${r.qty != null ? esc(mkQty(r.qty)) : ""}${word ? " " + esc(word) : ""}${total ? " \u00b7 " + esc(total) : ""}</p>
        <span class="mk-order-tag mk-tag-${group}">${esc(tag)}</span>
        ${progress}
      </div>
      ${action}
    </article>`;
  }
  function mkOrdersHTML() {
    const all = mkOrders.rows;
    const tabs = `<div class="mk-otabs" role="tablist" aria-label="Order status">${MK_ORDER_TABS.map(([k, l]) => `<button type="button" class="mk-otab" role="tab" data-mk="otab" data-otab="${k}" aria-selected="${mkState.otab === k}">${l}</button>`).join("")}</div>`;
    if (mkOrders.status === "idle" || mkOrders.status === "loading") return tabs + loadingView();
    if (mkOrders.status === "error") return tabs + `<div class="mk-empty">${icon("help", 28)}<h2>We could not load your group orders</h2><p>${esc(mkOrders.error)}</p><button class="btn ghost" type="button" data-mk="orders-retry">Retry</button></div>`;
    const list = all.filter((r) => mkOrderGroup(r) === mkState.otab);
    if (!list.length) {
      const none = !all.length;
      return tabs + `<div class="mk-empty"><h2>${none ? "No group orders yet" : "Nothing here"}</h2><p>${none ? "When you reserve in a group offer, it shows up here." : `You have no ${mkState.otab} orders.`}</p>${none ? `<button class="btn ghost" type="button" data-mk="tab" data-tab="browse">Browse offers</button>` : ""}</div>`;
    }
    return tabs + `<div class="mk-orders">${list.map(mkOrderCard).join("")}</div><p class="mk-note">You only pay once the group reaches its minimum.</p>`;
  }
  function mkPaintOrders() { const el = $("#mk-orders"); if (el) el.innerHTML = mkOrdersHTML(); }
  function mkSetTab(tab) {
    if (tab !== "orders" && mkState.tab === "browse" && mkState.detail) mkCloseDetail(); // tapping Marketplace again goes back to the list
    mkState.tab = tab === "orders" ? "orders" : "browse";
    const b = $("#mk-browse"), o = $("#mk-orders"); if (!b || !o) return;
    b.hidden = mkState.tab !== "browse"; o.hidden = mkState.tab !== "orders";
    if (mkState.tab === "orders") { mkPaintOrders(); mkLoadOrders(true); }
    $$(".mk-tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === mkState.tab)));
  }

  // Quantity stepper and live total inside the reserve window
  function mkUpdateTotal() {
    const f = $("#offer-form"), t = $("#mk-total"); if (!f || !t) return;
    const o = mkState.offers.find((x) => String(x.id) === f.dataset.id); if (!o || o.price == null) return;
    const q = mkNum(f.elements.quantity.value) || 0;
    t.textContent = mkMoney(q * o.price);
    const line = $("#mk-sum-line"); if (line) line.textContent = `${mkQty(q)}${mkUnitWord(o.unit) ? " " + mkUnitWord(o.unit) : ""} \u00d7 ${mkMoney(o.price)}`;
    const sv = $("#mk-sum-save"); if (sv && o.original) sv.textContent = `You save ${mkMoney(q * (o.original - o.price))} total`;
  }
  document.addEventListener("input", (e) => { if (e.target && e.target.id === "mk-qty") mkUpdateTotal(); });
  document.addEventListener("click", (e) => {
    if (mkState.open && !e.target.closest(".mk-dd")) { mkState.open = ""; paintMarket(); }
    const b = e.target.closest("[data-mk]"); if (!b) return;
    const k = b.dataset.mk;
    if (k === "dd") { mkState.open = mkState.open === b.dataset.dd ? "" : b.dataset.dd; paintMarket(); return; }
    if (k === "dd-pick") { mkState[b.dataset.dd] = b.dataset.v; mkState.open = ""; paintMarket(); return; }
    if (k === "clear-filters") { mkState.cat = "all"; mkState.loc = "all"; mkState.open = ""; paintMarket(); return; }
    if (k === "tab") { mkSetTab(b.dataset.tab); return; }
    if (k === "otab") { mkState.otab = b.dataset.otab; mkPaintOrders(); return; }
    if (k === "pay-now") { mkPay(b.dataset.id); return; }
    if (k === "cancel-order") { mkOrders.confirm = b.dataset.id; mkPaintOrders(); return; }
    if (k === "cancel-keep") { mkOrders.confirm = ""; mkPaintOrders(); return; }
    if (k === "cancel-yes") { mkCancel(b.dataset.id); return; }
    if (k === "orders-retry") { mkOrders.status = "idle"; mkLoadOrders(); return; }
    if (k === "back") { mkCloseDetail(); return; }
    if (k === "qty-minus" || k === "qty-plus") {
      const inp = $("#mk-qty"); if (!inp) return;
      const f = $("#offer-form"), o = mkState.offers.find((x) => String(x.id) === f.dataset.id), left = o ? mkLeft(o) : null;
      let n = (mkNum(inp.value) || 0) + (k === "qty-plus" ? 1 : -1);
      if (n < 0) n = 0;
      if (left != null && n > left) n = left;
      inp.value = n || ""; mkUpdateTotal(); inp.focus();
    }
  });

  async function submitJoin(form) {
    const o = mkState.offers.find((x) => String(x.id) === form.dataset.id); if (!o) return;
    const input = form.elements.quantity, fieldErr = $("#mk-qty-err"), topErr = $("#mk-join-err"), btn = $("#mk-join-btn");
    const setFieldErr = (msg) => { fieldErr.textContent = msg || ""; input.closest(".field").classList.toggle("invalid", !!msg); };
    topErr.hidden = true; setFieldErr("");
    const qty = mkNum(input.value), left = mkLeft(o);
    if (qty == null || qty <= 0) { setFieldErr("Enter how many you want to reserve."); input.focus(); return; }
    if (left != null && qty > left) { setFieldErr(`Only ${mkQty(left)} left in this offer.`); input.focus(); return; }
    if (!state.farmId) { topErr.textContent = "Choose a farm first, then try again."; topErr.hidden = false; return; }
    btn.disabled = true; btn.textContent = "Reserving\u2026";
    try {
      if (MK_DEMO) { await new Promise((r) => setTimeout(r, 600)); if (o.reserved != null) o.reserved += qty; }
      else await AgroAPI.joinGroupOrder({ offer_id: o.id, farm_id: state.farmId, quantity: qty });
      // Demo mode already added the quantity above; the live offer is refreshed below, so work out the new total here.
      const reservedNow = MK_DEMO ? o.reserved : (o.reserved || 0) + qty;
      if (MK_DEMO) { mkSaveReservation(o, qty); mkOrders.status = "idle"; } else mkLoadOrders(true);
      mkShowReserved(o, qty, reservedNow);
      if (MK_DEMO) paintMarket(); else loadMarket(); // refresh so the progress bar moves
    } catch (err) {
      if (!$("#offer-form")) return; // the window was closed while waiting
      btn.disabled = false; btn.textContent = "Reserve";
      const f = (err && err.fields) || {};
      if (f.quantity) { setFieldErr(f.quantity); input.focus(); }
      else { topErr.textContent = (err && err.message) || "We could not reserve that. Please try again."; topErr.hidden = false; }
    }
  }

  document.addEventListener("submit", (e) => {
    if (e.target && e.target.id === "offer-form") { e.preventDefault(); submitJoin(e.target); }
  });