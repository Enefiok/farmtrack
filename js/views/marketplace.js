/* js/views/marketplace.js - Marketplace page: direct listings + group buying offers.
   Data comes from GET /api/marketplace/browse/ (AgroAPI.listMarketBrowse). With ?demo=1 it shows sample items instead.
   Each item has a "kind" field: "listing" (Buy Now) or "offer" (Join Deal).
   Listings show price, stock, availability. Offers show progress bar, countdown, threshold.
   Both create reservations that appear in My Group Orders.
   FIX: Uses "uid" (e.g. "listing-5" or "offer-3") as the unique key to prevent ID collisions
   between ProductListing and BulkOffer tables.
   FIX: "View My Order" now works. The old handler was registered in the bubble phase, but the
   capture-phase [data-mk] handler below calls stopPropagation(), so it never fired. The
   view-reservation action now lives inside the capture handler, and closing the modal no longer
   depends on closeModal() being in scope.
   FIX: Direct "Buy Now" orders are now recognised as direct. mkNormOrder accepts group_order as either an id or
   an object, reads the flat fields the backend now sends (is_direct, offer_id, listing_id, group_status,
   product_name, unit, price_per_unit), and orders are matched to their item by kind so a listing id can never
   match an offer with the same id. Direct orders can be paid straight away. */
"use strict";

  const MARKET_CATS = [["all", "All offers"], ["feed", "Feed"], ["chicks", "Chicks"], ["vaccines", "Vaccine"], ["equipment", "Equipment"], ["other", "Other"]];
  const MARKET_CAT_ICON = { feed: "feedBag", chicks: "chick", vaccines: "syringe", equipment: "drinker", other: "market" };
  let MK_DEMO = new URLSearchParams(location.search).has("demo");
  const MK_DEMO_ITEMS = [
    { id: 1, uid: "offer-1", kind: "offer", join_type: "group", join_ref: 1, product_name: "Topfeed Layer Mash", supplier_name: "Premier Feed Mills", supplier_is_verified: true, image_url: "", category: "feed", unit: "25 kg bag", location: "Abeokuta, Ogun", price: "18500", original_price: "20000", target_quantity: "1000", min_threshold: "300", reserved_quantity: "620", farmers_joined: 24, progress_percentage: 62, expiry_date: new Date(Date.now() + 2.5 * 864e5).toISOString(), terms_and_conditions: "Pay within 48 hours.", status: "OPEN", stock_quantity: null, available_from: null, available_until: null },
    { id: 2, uid: "listing-2", kind: "listing", join_type: "direct", join_ref: 2, product_name: "Day-old ISA Brown Chicks", supplier_name: "Zartech Hatchery", supplier_is_verified: true, image_url: "", category: "chicks", unit: "chick", location: "Ibadan, Oyo", price: "1800", original_price: null, target_quantity: null, min_threshold: null, reserved_quantity: null, farmers_joined: null, progress_percentage: null, expiry_date: null, terms_and_conditions: null, status: "ACTIVE", stock_quantity: "500", available_from: "2026-12-01", available_until: "2027-01-04" },
    { id: 3, uid: "offer-3", kind: "offer", join_type: "group", join_ref: 3, product_name: "Newcastle Disease Vaccine", supplier_name: "Kaduna Vet Supplies", supplier_is_verified: true, image_url: "", category: "vaccines", unit: "100-dose vial", location: "Chikun, Kaduna", price: "4500", original_price: "5000", target_quantity: "100", min_threshold: "30", reserved_quantity: "60", farmers_joined: 9, progress_percentage: 60, expiry_date: new Date(Date.now() + 4.5 * 864e5).toISOString(), terms_and_conditions: "", status: "OPEN", stock_quantity: null, available_from: null, available_until: null },
  ];

  // status: "idle" | "loading" | "ready" | "error"
  const mkState = { cat: "all", query: "", status: "idle", items: [], error: "", tab: "browse", loc: "all", open: "", detail: "", otab: "active" };

  const mkNum = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
  const mkMoney = (n) => "\u20A6" + new Intl.NumberFormat("en-NG", { maximumFractionDigits: 2 }).format(n);
  const mkPct = (a, b) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);
  const mkQty = (n) => new Intl.NumberFormat("en-NG", { maximumFractionDigits: 2 }).format(n);

  function mkGuessCat(name) {
    const t = String(name || "").toLowerCase();
    if (/feed|mash|pellet|grower|starter|finisher|maize|concentrate/.test(t)) return "feed";
    if (/chick|pullet|day-old|dop\b/.test(t)) return "chicks";
    if (/vaccin|vial|antibiotic|drug|medicine|vitamin/.test(t)) return "vaccines";
    if (/drinker|feeder|cage|tray|crate|heater|equipment|incubator/.test(t)) return "equipment";
    return "other";
  }

  function mkNorm(o) {
    const price = mkNum(o.price), orig = mkNum(o.original_price);
    const exp = o.expiry_date ? new Date(o.expiry_date) : null;
    const title = o.product_name || "Item";
    const cat = MARKET_CAT_ICON[o.category] ? o.category : mkGuessCat(title);
    const kind = o.kind || "listing";
    // uid: unique key that prevents listing-5 vs offer-5 collision
    const uid = o.uid || `${kind}-${o.id}`;
    return {
      id: o.id, uid, kind, joinType: o.join_type || (kind === "offer" ? "group" : "direct"), joinRef: o.join_ref != null ? o.join_ref : o.id,
      title, supplier: o.supplier_name || "", verified: !!(o.supplier_is_verified || o.supplier_verified || o.verified),
      price, original: orig != null && price != null && orig > price ? orig : null,
      unit: o.unit || "", location: o.location || "", cat,
      target: mkNum(o.target_quantity), min: mkNum(o.min_threshold), reserved: mkNum(o.reserved_quantity),
      paid: mkNum(o.paid_quantity), progress: mkNum(o.progress_percentage), joined: mkNum(o.farmers_joined != null ? o.farmers_joined : o.joined_count),
      expiry: exp && !isNaN(exp) ? exp : null, terms: o.terms_and_conditions || "", status: o.status || "",
      stock: mkNum(o.stock_quantity), from: o.available_from || null, until: o.available_until || null,
      image: (function (u) { return /^(https?:|\/)/.test(u || "") ? u : ""; })(o.image_url || o.product_image_url || o.image || o.product_image || ""),
    };
  }

  function mkProgress(o) { if (o.progress != null) return Math.max(0, Math.min(100, Math.round(o.progress))); return mkPct(o.reserved, o.target); }
  function mkUnitWord(u) { const w = String(u || "").trim().split(/\s+/).pop().toLowerCase(); return !w ? "" : /s$/.test(w) ? w : w + "s"; }
  function mkLeft(o) { return (o.reserved != null && o.target != null) ? Math.max(0, o.target - o.reserved) : null; }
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
    return mkState.items.filter((o) =>
      (mkState.cat === "all" || o.cat === mkState.cat) && (mkState.loc === "all" || o.location === mkState.loc) &&
      (!q || `${o.title} ${o.supplier} ${o.location} ${o.cat}`.toLowerCase().includes(q)));
  }

  async function loadMarket() {
    if (mkState.status === "loading") return;
    if (!mkState.items.length) { mkState.status = "loading"; paintMarket(); }
    try {
      let rows;
      if (MK_DEMO) { await new Promise((r) => setTimeout(r, 500)); rows = MK_DEMO_ITEMS; }
      else rows = await AgroAPI.listMarketBrowse();
      mkState.items = rows.map(mkNorm);
      mkState.status = "ready"; mkState.error = "";
    } catch (err) {
      mkState.status = "error";
      mkState.error = (err && err.message) || "We could not load the marketplace.";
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
    const isOffer = o.kind === "offer";
    const ms = o.expiry ? o.expiry - Date.now() : null;
    const closed = ms != null && ms < 0;
    const off = o.original ? Math.round((1 - o.price / o.original) * 100) : 0;
    const pct = mkProgress(o), left = mkLeft(o), word = mkUnitWord(o.unit);
    const badge = isOffer ? (closed ? "Closed" : (["MET","THRESHOLD_MET"].includes(String(o.status).toUpperCase()) ? "Threshold met" : "Open deal")) : "Available now";
    const stockLine = !isOffer && o.stock != null ? `<div class="mk-counts"><span>${mkQty(o.stock)}${word ? " " + esc(word) : ""} in stock</span></div>` : "";
    const offerBlock = isOffer ? `
        <div class="mk-counts"><span>${mkQty(o.reserved || 0)} of ${mkQty(o.target)}${word ? " " + esc(word) : ""} reserved</span><span class="mk-pct">${pct}%</span></div>
        <div class="mk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i class="p" style="width:${pct}%"></i></div>
        <div class="mk-counts mk-left"><span class="mk-leftn">${left === 0 ? "Fully reserved" : `${mkQty(left)}${word ? " " + esc(word) : ""} left!`}</span>${o.joined != null ? `<span>${icon("users", 13)} ${mkQty(o.joined)} joined</span>` : ""}</div>` : stockLine;
    const catIcon = MARKET_CAT_ICON[o.cat] || "market";
    return `<article class="mk-card">
      <div class="mk-media">${o.image ? `<img src="${esc(o.image)}" alt="" loading="lazy">` : `<span class="mk-media-ico" aria-hidden="true">${icon(catIcon, 40)}</span>`}
        <span class="mk-badge">${esc(badge)}</span>${off > 0 ? `<span class="mk-save">Save ${off}%</span>` : ""}
      </div>
      <div class="mk-body">
        <h3>${esc(o.title)}</h3>
        ${o.supplier ? `<div class="mk-supplier"><span>${esc(o.supplier)}</span>${o.verified ? `<span class="mk-verified">${icon("verified", 13)}Verified</span>` : ""}</div>` : ""}
        <div class="mk-price"><b>${o.price != null ? mkMoney(o.price) : "Price on request"}</b>${o.unit ? `<span>/ ${esc(o.unit)}</span>` : ""}${o.original ? `<s>${mkMoney(o.original)}</s>` : ""}</div>
        ${offerBlock}
        <div class="mk-foot">
          <span class="mk-loc">${o.location ? `${icon("pin", 14)}${esc(o.location)}` : ""}</span>
          ${isOffer && o.expiry ? `<span class="mk-when${ms < 864e5 ? " low" : ""}">${icon("clock", 14)}${esc(mkClosesText(o))}</span>` : ""}
        </div>
        <button class="btn mk-join" type="button" data-mk="open" data-uid="${esc(o.uid)}">${isOffer ? (closed ? "View deal" : "Join Deal") : "Buy Now"}${icon("arrowRight", 16)}</button>
      </div>
    </article>`;
  }

  function mkMessage(iconName, title, text, btnLabel, action) {
    return `<div class="mk-empty">${icon(iconName, 28)}<h2>${esc(title)}</h2><p>${esc(text)}</p><button class="btn ghost" type="button" data-action="${action}">${esc(btnLabel)}</button></div>`;
  }

  function mkGridHTML() {
    if (mkState.status === "loading" || mkState.status === "idle") return mkSkeleton();
    if (mkState.status === "error") return mkMessage("help", "We could not load the marketplace", mkState.error, "Retry", "market-retry");
    if (!mkState.items.length) return mkMessage("market", "Nothing on sale right now", "New listings from verified suppliers will show up here. Check back soon.", "Refresh", "market-retry");
    const list = mkFiltered();
    if (!list.length) return `<div class="mk-empty">${icon("market", 28)}<h2>No items found</h2><p>Try a different category or location.</p><button class="btn ghost" type="button" data-mk="clear-filters">Clear filters</button></div>`;
    return list.map(mkCard).join("");
  }

  function mkCountText() {
    if (mkState.status === "loading" || mkState.status === "idle") return "Loading offers\u2026";
    if (mkState.status === "error" || !mkState.items.length) return "";
    const n = mkFiltered().length;
    return `${n} item${n === 1 ? "" : "s"}`;
  }

  function mkDD(key, iconHTML, label, opts, cur) {
    const open = mkState.open === key;
    return `<div class="mk-dd"><button type="button" class="mk-dd-btn" data-mk="dd" data-dd="${key}" aria-haspopup="listbox" aria-expanded="${open}">${iconHTML}<span>${esc(label)}</span>${icon("chevronDown", 16)}</button>${open ? `<div class="mk-dd-menu" role="listbox">${opts.map(([v, l]) => `<button type="button" role="option" class="mk-dd-opt" data-mk="dd-pick" data-dd="${key}" data-v="${esc(v)}" aria-selected="${v === cur}">${esc(l)}</button>`).join("")}</div>` : ""}</div>`;
  }
  function mkFiltersHTML() {
    const locs = [...new Set(mkState.items.map((o) => o.location).filter(Boolean))].sort();
    const catLabel = (MARKET_CATS.find((c) => c[0] === mkState.cat) || MARKET_CATS[0])[1];
    return mkDD("cat", "", catLabel, MARKET_CATS, mkState.cat) +
      mkDD("loc", icon("pin", 15), mkState.loc === "all" ? "All locations" : mkState.loc, [["all", "All locations"]].concat(locs.map((l) => [l, l])), mkState.loc);
  }

  function marketplaceView() {
    setTimeout(loadMarket, 0);
    if (mkState.tab === "orders") setTimeout(() => mkLoadOrders(true), 0);
    return `<section class="mk">
      <div class="mk-head"><h1>Marketplace</h1><p class="mk-sub">Good inputs. Better prices. Buy together with farmers near you.</p></div>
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

  function paintMarket() {
    const g = $("#mk-grid"); if (!g) return;
    g.innerHTML = mkGridHTML();
    if (mkState.tab === "orders") mkPaintOrders();
    g.setAttribute("aria-busy", String(mkState.status === "loading"));
    const f = $("#mk-filters"); if (f) f.innerHTML = mkFiltersHTML();
    mkPaintDetail();
  }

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
  function mkDetailItem() { return mkState.detail ? mkState.items.find((x) => x.uid === mkState.detail) : null; }

  function mkDetailHTML() {
    const o = mkDetailItem(); if (!o) return "";
    const isOffer = o.kind === "offer";
    const word = mkUnitWord(o.unit), left = mkLeft(o), pct = mkProgress(o);
    const closed = o.expiry && o.expiry - Date.now() <= 0;
    const full = isOffer && left === 0;
    const noStock = !isOffer && o.stock != null && o.stock <= 0;
    const perSave = o.original && o.price != null ? o.original - o.price : 0;
    const qty = (isOffer ? left : o.stock) != null ? Math.min(1, (isOffer ? left : o.stock)) : 1;
    const catIcon = MARKET_CAT_ICON[o.cat] || "market";
    const media = o.image ? `<img src="${esc(o.image)}" alt="${esc(o.title)}">` : `<span class="mk-dmedia-ico" aria-hidden="true">${icon(catIcon, 72)}</span>`;
    const progress = isOffer ? `
        <div class="mk-dprog">
          <p class="mk-dprog-n"><b>${esc(mkQty(o.reserved || 0))}</b>/${esc(mkQty(o.target))}${word ? " " + esc(word) : ""} reserved</p>
          <div class="mk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i class="p" style="width:${pct}%"></i></div>
          ${o.min != null ? `<p class="mk-dunlock">${o.reserved >= o.min ? "Deal unlocked" : `Deal unlocks at ${esc(mkQty(o.min))}${word ? " " + esc(word) : ""}`}</p>` : ""}
          ${o.joined != null ? `<p class="mk-djoined"><span class="mk-dots" aria-hidden="true"><i></i><i></i><i></i></span>${esc(mkQty(o.joined))} farmers have joined</p>` : ""}
          ${o.expiry ? `<div class="mk-dclose">${icon("clock", 18)}<span id="mk-countdown">${esc(mkCountdown(o))}</span></div>` : ""}
        </div>` : `
        <div class="mk-dprog">
          <p class="mk-dprog-n"><b>${o.stock != null ? esc(mkQty(o.stock)) : "\u2014"}</b>${word ? " " + esc(word) : ""} in stock</p>
          ${o.from ? `<p class="mk-dnote">Available ${esc(o.from)} to ${esc(o.until || "")}</p>` : ""}
        </div>`;
    const form = closed ? `<p class="mk-closed">This offer has closed.</p>`
      : full ? `<p class="mk-closed">This offer is fully reserved.</p>`
      : noStock ? `<p class="mk-closed">Out of stock right now.</p>`
      : o.price == null ? `<p class="mk-closed">Price on request. Contact the supplier.</p>`
      : `<form id="offer-form" class="mk-dform" data-uid="${esc(o.uid)}" data-id="${esc(o.id)}" data-kind="${esc(o.kind)}" data-join="${esc(o.joinType)}" data-ref="${esc(o.joinRef)}" novalidate>
          <div class="field" data-name="quantity">
            <label for="mk-qty">How many ${esc(word || "units")} would you like?</label>
            <div class="mk-qtybox"><button type="button" data-mk="qty-minus" aria-label="Reduce">\u2212</button><input id="mk-qty" name="quantity" type="number" inputmode="decimal" min="0" step="any" value="${qty}" autocomplete="off" aria-label="Quantity"><button type="button" data-mk="qty-plus" aria-label="Increase">+</button>${word ? `<span class="mk-qtyunit">${esc(word)}</span>` : ""}</div>
            <p class="error" id="mk-qty-err" role="alert"></p>
          </div>
          <div class="mk-dsum"><div class="mk-dsum-row"><span id="mk-sum-line"></span><b id="mk-total"></b></div>${perSave > 0 ? `<p id="mk-sum-save" class="mk-dsum-save"></p>` : ""}</div>
          <p class="form-error" id="mk-join-err" role="alert" hidden></p>
          <button class="btn mk-dreserve" type="submit" id="mk-join-btn">${isOffer ? "Reserve My Quantity" : "Buy Now"}</button>
        </form>`;
    return `<button type="button" class="mk-back" data-mk="back">\u2190 Back to marketplace</button>
      <div class="mk-dgrid">
        <div class="mk-dleft">
          <div class="mk-dmedia">${media}</div>
          <div class="mk-trust">${icon("verified", 18)}<div><b>${isOffer ? "Buy together with confidence" : "Buy with confidence"}</b><p>${isOffer ? "Verified suppliers. Transparent progress. No payment until your group reaches its minimum." : "Verified suppliers. Pay only when you order."}</p></div></div>
        </div>
        <div class="mk-dpanel">
          <h2>${esc(o.title)}</h2>
          ${o.supplier ? `<div class="mk-supplier"><span>${esc(o.supplier)}</span>${o.verified ? `<span class="mk-verified">${icon("verified", 13)}Verified</span>` : ""}</div>` : ""}
          ${o.location ? `<p class="mk-dloc">${icon("pin", 15)}Pickup location: ${esc(o.location)}</p>` : ""}
          ${progress}
          <div class="mk-dprice"><b>${o.price != null ? mkMoney(o.price) : "Price on request"}</b>${o.unit ? `<span>/ ${esc(o.unit)}</span>` : ""}${o.original ? `<s>${mkMoney(o.original)}</s>` : ""}</div>
          ${perSave > 0 ? `<p class="mk-dsave">You save ${mkMoney(perSave)} per ${esc(String(o.unit || "unit").trim().split(/\s+/).pop().toLowerCase())}</p>` : ""}
          ${o.terms ? `<details class="mk-dterms"><summary>Terms and conditions</summary><p>${esc(o.terms)}</p></details>` : ""}
          ${form}
          <p class="mk-note">${isOffer ? "A reservation is not a payment. You only pay once the group reaches its minimum." : "You pay when you order. The supplier delivers to the pickup location."}</p>
        </div>
      </div>`;
  }

  function mkPaintDetail() {
    const box = $("#mk-detail"), list = $("#mk-list"); if (!box || !list) return;
    const o = mkDetailItem();
    if (mkState.detail && !o && mkState.status === "ready") mkState.detail = "";
    const typed = $("#mk-qty") ? $("#mk-qty").value : null;
    const focused = document.activeElement && document.activeElement.id === "mk-qty";
    box.hidden = !mkState.detail; list.hidden = !!mkState.detail;
    box.innerHTML = mkState.detail ? mkDetailHTML() : "";
    const q = $("#mk-qty"); if (q && typed != null) { q.value = typed; if (focused) q.focus(); }
    mkUpdateTotal();
  }

  let mkTimer = 0;
  function mkTick() { const el = $("#mk-countdown"), o = mkDetailItem(); if (!el || !o) { clearInterval(mkTimer); mkTimer = 0; return; } el.textContent = mkCountdown(o); }
  function mkOpenDetail(uid) {
    if (!mkState.items.some((x) => x.uid === uid)) return;
    mkState.detail = uid; mkState.open = "";
    if (mkState.tab !== "browse") mkSetTab("browse");
    mkPaintDetail();
    clearInterval(mkTimer); mkTimer = setInterval(mkTick, 30000);
    const v = $("#view"); if (v) v.scrollTop = 0; window.scrollTo(0, 0);
  }
  function mkCloseDetail() { mkState.detail = ""; clearInterval(mkTimer); mkTimer = 0; mkPaintDetail(); }

  function mkUpdateTotal() {
    const f = $("#offer-form"), t = $("#mk-total"); if (!f || !t) return;
    const o = mkState.items.find((x) => x.uid === f.dataset.uid); if (!o || o.price == null) return;
    const q = mkNum(f.elements.quantity.value) || 0;
    t.textContent = mkMoney(q * o.price);
    const line = $("#mk-sum-line"); if (line) line.textContent = `${mkQty(q)}${mkUnitWord(o.unit) ? " " + mkUnitWord(o.unit) : ""} \u00d7 ${mkMoney(o.price)}`;
    const sv = $("#mk-sum-save"); if (sv && o.original) sv.textContent = `You save ${mkMoney(q * (o.original - o.price))} total`;
  }
  document.addEventListener("input", (e) => { if (e.target && e.target.id === "mk-qty") mkUpdateTotal(); });

  // Closes the modal safely. Uses the app's closeModal() when it exists, otherwise clears the modal root by hand,
  // so a missing or throwing closeModal() can never block the "View My Order" action.
  function mkCloseModal() {
    try { if (typeof closeModal === "function") { closeModal(); return; } } catch (e) { /* fall through to manual close */ }
    const root = $("#modal-root"); if (root) root.innerHTML = "";
    document.body.style.overflow = "";
  }

  // Closes the modal and shows the My Group Orders tab. If the marketplace view is not on screen
  // (so the tab elements do not exist), it remembers the tab and navigates to the marketplace route,
  // which then renders with the orders tab selected.
  function mkViewOrders() {
    mkCloseModal();
    mkState.tab = "orders";
    if (!$("#mk-browse") || !$("#mk-orders")) {
      if (!/marketplace/.test(location.hash)) location.hash = "#/marketplace";
      return;
    }
    mkSetTab("orders");
    const v = $("#view"); if (v) v.scrollTop = 0; window.scrollTo(0, 0);
  }

  function mkShowDone(o, qty, isOffer, reserved) {
    const unit = mkUnitWord(o.unit) ? ` ${esc(mkUnitWord(o.unit))}` : "";
    const pct = isOffer && o.target ? Math.min(100, Math.round((reserved / o.target) * 100)) : 0;
    $("#modal-root").innerHTML = `
      <div class="backdrop" id="backdrop">
        <div class="modal mk-modal mk-done" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button class="close" type="button" data-close aria-label="Close">${icon("x", 18)}</button>
          <span class="mk-done-ico" aria-hidden="true">${icon("check", 18)}</span>
          <h2 id="modal-title">${isOffer ? `You\u2019re in! ${esc(mkQty(qty))}${unit} reserved` : `Order placed! ${esc(mkQty(qty))}${unit} reserved`}</h2>
          <p class="mk-done-sub">${isOffer ? "Your place in this group is saved. You\u2019ll only pay once the group reaches its minimum." : "Head to My Group Orders to pay for this order."}</p>
          ${isOffer && o.target ? `<div class="mk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${o.target}" aria-valuenow="${reserved}"><i class="p" style="width:${pct}%"></i></div><p class="mk-done-count">${esc(mkQty(reserved))}/${esc(mkQty(o.target))}${unit} reserved</p>` : ""}
          <button class="btn mk-done-btn" type="button" data-mk="view-reservation">View My Order</button>
        </div>
      </div>`;
    document.body.style.overflow = "hidden";
    const b = $(".mk-done-btn"); if (b) b.focus();
  }

  // ---- My Group Orders (direct + group reservations) ----
  const mkOrders = { status: "idle", rows: [], error: "", busy: "", confirm: "" };
  const MK_STORE = "agroflow_reservations";
  const MK_DEMO_ORDERS = [{ id: 9001, offerId: 1, title: "Layer Mash 25kg", unit: "25 kg bag", qty: 50, price: 7500, status: "RESERVED", at: new Date().toISOString() }];
  function mkLoadReservations() { if (MK_DEMO && !localStorage.getItem(MK_STORE)) return MK_DEMO_ORDERS; try { const a = JSON.parse(localStorage.getItem(MK_STORE) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function mkSaveReservation(o, qty) { const list = mkLoadReservations(); list.unshift({ id: Date.now(), offerId: o.kind === "offer" ? o.id : null, listingId: o.kind === "listing" ? o.id : null, direct: o.kind === "listing", title: o.title, supplier: o.supplier, unit: o.unit, qty, price: o.price, at: new Date().toISOString() }); try { localStorage.setItem(MK_STORE, JSON.stringify(list.slice(0, 100))); } catch (e) {} mkPaintOrders(); }

  function mkNormOrder(r) {
    // group_order can be a plain id (older API) or a nested object (newer API).
    const g = r.group_order && typeof r.group_order === "object" ? r.group_order : {};
    const pick = (...vals) => { for (const v of vals) if (v != null && v !== "") return v; return null; };
    const idOf = (v) => (v && typeof v === "object" ? v.id : v);
    const offerRaw = pick(r.offer_id, g.offer_id, g.offer, r.offer, r.offerId);
    const listingRaw = pick(r.listing_id, g.listing_id, g.listing, r.listing, r.listingId);
    const offerId = idOf(offerRaw), listingId = idOf(listingRaw);
    const flag = pick(r.is_direct, r.direct, g.is_direct);
    const direct = flag != null ? !!flag : (offerId == null && listingId != null);
    const priceRaw = pick(r.price_per_unit, r.discounted_price_per_unit, r.price);
    return {
      id: r.id, offerId, listingId, direct,
      title: pick(r.product_name, r.offer_title, r.title, g.product_name, offerRaw && typeof offerRaw === "object" ? offerRaw.product_name : null, listingRaw && typeof listingRaw === "object" ? listingRaw.product_name : null) || "",
      qty: mkNum(r.quantity != null ? r.quantity : r.qty), price: mkNum(priceRaw),
      amount: mkNum(r.payment_amount != null ? r.payment_amount : r.total_amount),
      status: String(r.status || "RESERVED").toUpperCase(), ref: r.payment_reference || "",
      groupStatus: String(pick(r.group_status, g.status) || "").toUpperCase(), unit: pick(r.unit, r.base_unit_name, g.unit) || "",
    };
  }

  // Finds the marketplace item an order belongs to. Matches by kind so listing-5 never matches offer-5.
  function mkOrderItem(r) {
    if (r.direct) return r.listingId != null ? (mkState.items.find((x) => x.kind === "listing" && String(x.id) === String(r.listingId)) || null) : null;
    return r.offerId != null ? (mkState.items.find((x) => x.kind === "offer" && String(x.id) === String(r.offerId)) || null) : null;
  }

  // Label shown on the order card. Direct buys are not "reserved" for a group, they are waiting for payment.
  function mkOrderLabel(r) {
    const st = String(r.status || "RESERVED").toUpperCase();
    const nice = st.charAt(0) + st.slice(1).toLowerCase();
    if (r.direct) return st === "RESERVED" ? "Direct: awaiting payment" : `Direct: ${nice.toLowerCase()}`;
    return st === "RESERVED" ? "Reserved" : nice;
  }

  async function mkLoadOrders(quiet) {
    if (mkOrders.status === "loading") return;
    if (!quiet || !mkOrders.rows.length) { mkOrders.status = "loading"; mkPaintOrders(); }
    try {
      const rows = MK_DEMO ? mkLoadReservations() : await AgroAPI.listMyReservations();
      mkOrders.rows = rows.map(mkNormOrder);
      mkOrders.status = "ready"; mkOrders.error = "";
    } catch (err) { mkOrders.status = "error"; mkOrders.error = (err && err.message) || "We could not load your orders."; }
    mkPaintOrders();
  }

  async function mkPay(id) {
    const r = mkOrders.rows.find((x) => String(x.id) === String(id)); if (!r || mkOrders.busy) return;
    mkOrders.busy = String(id); mkOrders.confirm = ""; mkPaintOrders();
    try {
      let res = null;
      if (MK_DEMO) { await new Promise((ok) => setTimeout(ok, 600)); r.status = "PAID"; }
      else res = await AgroAPI.payReservation(id);
      mkOrders.busy = ""; mkShowPaid(r, res);
      if (!MK_DEMO) { mkLoadOrders(true); loadMarket(); }
    } catch (err) { toast((err && err.message) || "The payment did not go through. Please try again."); }
    mkOrders.busy = ""; mkPaintOrders();
  }

  async function mkCancel(id) {
    if (mkOrders.busy) return;
    mkOrders.busy = String(id); mkOrders.confirm = ""; mkPaintOrders();
    try {
      if (MK_DEMO) { await new Promise((ok) => setTimeout(ok, 400)); const r = mkOrders.rows.find((x) => String(x.id) === String(id)); if (r) r.status = "CANCELLED"; }
      else { await AgroAPI.cancelReservation(id); mkLoadOrders(true); loadMarket(); }
      toast("Order cancelled.");
    } catch (err) { toast((err && err.message) || "We could not cancel that order. Please try again."); }
    mkOrders.busy = ""; mkPaintOrders();
  }

  function mkShowPaid(r, res) {
    const o = mkOrderItem(r);
    const title = r.title || (o && o.title) || "your order";
    const amount = res && res.amount != null ? mkNum(res.amount) : r.amount != null ? r.amount : (r.price != null && r.qty != null ? r.price * r.qty : null);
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

  const MK_ORDER_TABS = [["active", "Active"], ["completed", "Completed"], ["cancelled", "Cancelled"]];
  function mkOrderGroup(r) { const st = String(r.status || "RESERVED").toUpperCase(); if (/CANCEL|REFUND|EXPIRED/.test(st)) return "cancelled"; if (/PAID|COMPLETE|DELIVER|RECEIVED/.test(st)) return "completed"; return "active"; }

  function mkOrderCard(r) {
    const o = mkOrderItem(r);
    const group = mkOrderGroup(r), word = mkUnitWord(r.unit || (o && o.unit));
    const title = r.title || (o && o.title) || `Order #${r.id}`;
    const price = r.price != null ? r.price : o && o.price != null ? o.price : null;
    const totalN = r.amount != null ? r.amount : price != null && r.qty != null ? price * r.qty : null;
    const total = totalN != null ? mkMoney(totalN) : "";
    const catIcon = MARKET_CAT_ICON[(o && o.cat) || mkGuessCat(title)] || "market";
    const img = o && o.image ? `<img src="${esc(o.image)}" alt="" loading="lazy">` : `<span class="mk-order-ico" aria-hidden="true">${icon(catIcon, 32)}</span>`;
    let progress = "";
    if (o && o.kind === "offer" && o.reserved != null && o.target > 0) {
      const pct = mkProgress(o), metNow = o.min != null ? o.reserved >= o.min : true;
      progress = `<div class="mk-order-prog"><div class="mk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i class="p" style="width:${pct}%"></i></div><p>${esc(mkQty(o.reserved))}/${esc(mkQty(o.target))}${word ? " " + esc(word) : ""} reserved${group === "active" ? ` \u00b7 ${metNow ? "Threshold met" : `Unlocks at ${esc(mkQty(o.min))}`}` : ""}</p></div>`;
    }
    const met = r.direct || ["THRESHOLD_MET", "MET"].includes(r.groupStatus) || !!(o && o.reserved != null && (o.min != null ? o.reserved >= o.min : true));
    const busy = String(mkOrders.busy) === String(r.id), confirming = String(mkOrders.confirm) === String(r.id);
    let action = "";
    if (r.status === "RESERVED") {
      if (confirming) action = `<div class="mk-order-confirm" role="alert"><p>Cancel this order?</p><button class="btn ghost" type="button" data-mk="cancel-keep">Keep it</button><button class="btn" type="button" data-mk="cancel-yes" data-id="${esc(r.id)}">Yes, cancel</button></div>`;
      else {
        const dis = busy || mkOrders.busy;
        action = (met ? `<button class="btn mk-order-pay" type="button" data-mk="pay-now" data-id="${esc(r.id)}"${dis ? " disabled" : ""}>${busy ? "Working\u2026" : "Pay now"}</button>` : `<button class="btn mk-order-pay" type="button" disabled title="You can pay once the group reaches its minimum">Pay now</button>`) + `<button class="btn ghost mk-order-cancel" type="button" data-mk="cancel-order" data-id="${esc(r.id)}"${dis ? " disabled" : ""}>Cancel</button>`;
      }
    }
    return `<article class="mk-order">
      <div class="mk-order-media">${img}</div>
      <div class="mk-order-main"><h3>${esc(title)}</h3><p class="mk-order-line">${r.qty != null ? esc(mkQty(r.qty)) : ""}${word ? " " + esc(word) : ""}${total ? " \u00b7 " + esc(total) : ""}</p><span class="mk-order-tag mk-tag-${group}">${esc(mkOrderLabel(r))}</span>${progress}</div>
      ${action}
    </article>`;
  }

  function mkOrdersHTML() {
    const all = mkOrders.rows;
    const tabs = `<div class="mk-otabs" role="tablist" aria-label="Order status">${MK_ORDER_TABS.map(([k, l]) => `<button type="button" class="mk-otab" role="tab" data-mk="otab" data-otab="${k}" aria-selected="${mkState.otab === k}">${l}</button>`).join("")}</div>`;
    if (mkOrders.status === "idle" || mkOrders.status === "loading") return tabs + loadingView();
    if (mkOrders.status === "error") return tabs + `<div class="mk-empty">${icon("help", 28)}<h2>We could not load your orders</h2><p>${esc(mkOrders.error)}</p><button class="btn ghost" type="button" data-mk="orders-retry">Retry</button></div>`;
    const list = all.filter((r) => mkOrderGroup(r) === mkState.otab);
    if (!list.length) {
      const none = !all.length;
      return tabs + `<div class="mk-empty"><h2>${none ? "No orders yet" : "Nothing here"}</h2><p>${none ? "When you buy or join a deal, it shows up here." : `You have no ${mkState.otab} orders.`}</p>${none ? `<button class="btn ghost" type="button" data-mk="tab" data-tab="browse">Browse marketplace</button>` : ""}</div>`;
    }
    return tabs + `<div class="mk-orders">${list.map(mkOrderCard).join("")}</div><p class="mk-note">You only pay once the group reaches its minimum (group deals) or right away (direct buys).</p>`;
  }
  function mkPaintOrders() { const el = $("#mk-orders"); if (el) el.innerHTML = mkOrdersHTML(); }
  function mkSetTab(tab) {
    if (tab !== "orders" && mkState.tab === "browse" && mkState.detail) mkCloseDetail();
    mkState.tab = tab === "orders" ? "orders" : "browse";
    const b = $("#mk-browse"), o = $("#mk-orders"); if (!b || !o) return;
    b.hidden = mkState.tab !== "browse"; o.hidden = mkState.tab !== "orders";
    if (mkState.tab === "orders") { mkPaintOrders(); mkLoadOrders(true); }
    $$(".mk-tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === mkState.tab)));
  }

  // CAPTURE-PHASE FIX: runs BEFORE any bubble-phase global handler (handlers.js),
  // so the navigation handler never sees these clicks. The trailing `true` is the key.
  // Because this handler calls stopPropagation(), EVERY [data-mk] action must be handled here.
  // (A separate bubble-phase listener for [data-mk] would never fire.)
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mk]");
    if (!b) return;
    e.stopPropagation();

    const k = b.dataset.mk;

    // "View My Order" button inside the success modal
    if (k === "view-reservation") { mkViewOrders(); return; }

    if (mkState.open && !e.target.closest(".mk-dd")) { mkState.open = ""; paintMarket(); }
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
    if (k === "open") { mkOpenDetail(b.dataset.uid); return; }
    if (k === "qty-minus" || k === "qty-plus") {
      const inp = $("#mk-qty"); if (!inp) return;
      const f = $("#offer-form"), o = mkState.items.find((x) => x.uid === f.dataset.uid);
      const cap = o.kind === "offer" ? mkLeft(o) : o.stock;
      let n = (mkNum(inp.value) || 0) + (k === "qty-plus" ? 1 : -1);
      if (n < 0) n = 0; if (cap != null && n > cap) n = cap;
      inp.value = n || ""; mkUpdateTotal(); inp.focus();
    }
  }, true);

  async function submitJoin(form) {
    const o = mkState.items.find((x) => x.uid === form.dataset.uid); if (!o) return;
    const isOffer = o.kind === "offer";
    const input = form.elements.quantity, fieldErr = $("#mk-qty-err"), topErr = $("#mk-join-err"), btn = $("#mk-join-btn");
    const setFieldErr = (msg) => { fieldErr.textContent = msg || ""; input.closest(".field").classList.toggle("invalid", !!msg); };
    topErr.hidden = true; setFieldErr("");
    const qty = mkNum(input.value);
    const cap = isOffer ? mkLeft(o) : o.stock;
    if (qty == null || qty <= 0) { setFieldErr("Enter how many you want."); input.focus(); return; }
    if (cap != null && qty > cap) { setFieldErr(`Only ${mkQty(cap)} available.`); input.focus(); return; }
    if (!state.farmId) { topErr.textContent = "Choose a farm first, then try again."; topErr.hidden = false; return; }
    btn.disabled = true; btn.textContent = isOffer ? "Reserving\u2026" : "Placing order\u2026";
    try {
      if (MK_DEMO) { await new Promise((r) => setTimeout(r, 600)); if (isOffer && o.reserved != null) o.reserved += qty; }
      else if (isOffer) await AgroAPI.joinGroupOrder({ offer_id: o.joinRef, farm_id: state.farmId, quantity: qty });
      else await AgroAPI.buyListing({ listing_id: o.joinRef, farm_id: state.farmId, quantity: qty });
      const reservedNow = isOffer ? (o.reserved || 0) + qty : 0;
      if (MK_DEMO) { mkSaveReservation(o, qty); mkOrders.status = "idle"; } else mkLoadOrders(true);
      mkShowDone(o, qty, isOffer, reservedNow);
      if (MK_DEMO) paintMarket(); else loadMarket();
    } catch (err) {
      if (!$("#offer-form")) return;
      btn.disabled = false; btn.textContent = isOffer ? "Reserve My Quantity" : "Buy Now";
      const f = (err && err.fields) || {};
      if (f.quantity) { setFieldErr(f.quantity); input.focus(); }
      else { topErr.textContent = (err && err.message) || "We could not place that order. Please try again."; topErr.hidden = false; }
    }
  }
  document.addEventListener("submit", (e) => { if (e.target && e.target.id === "offer-form") { e.preventDefault(); submitJoin(e.target); } });