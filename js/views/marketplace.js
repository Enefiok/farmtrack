/* js/views/marketplace.js - Marketplace page: group buying offers for feed, chicks, vaccines and equipment.
   Data comes from GET /api/marketplace/offers/ (AgroAPI.listMarketOffers). With ?demo=1 it shows sample offers instead.
   The API gives: id, listing, product_name, original_price, discounted_price_per_unit, target_quantity, min_threshold,
   expiry_date, terms_and_conditions, status, created_at.
   The page also calls GET /api/marketplace/products/ and joins it to each offer by listing id, to add supplier_name,
   unit (base_unit_name), location and category. These are used when present and hidden when not:
   The offers call now also sends reserved_quantity, paid_quantity and progress_percentage (0 to 100) on every offer.
   The products call sends supplier_is_verified (boolean), which drives the Verified badge. */
"use strict";

  const MARKET_CATS = [["all", "All offers"], ["feed", "Feed"], ["chicks", "Chicks"], ["vaccines", "Vaccines"], ["equipment", "Equipment"]];
  const MARKET_CAT_ICON = { feed: "feedBag", chicks: "chick", vaccines: "syringe", equipment: "drinker", other: "market" };
  let MK_DEMO = new URLSearchParams(location.search).has("demo");
  const MK_DEMO_OFFERS = [
    { id: 1, product_name: "Topfeed Layer Mash", supplier_name: "Premier Feed Mills", supplier_verified: true, original_price: "20000", discounted_price_per_unit: "18500", unit: "25 kg bag", target_quantity: "1000", min_threshold: "300", reserved_quantity: 620, paid_quantity: 410, location: "Abeokuta, Ogun", category: "feed", expiry_date: new Date(Date.now() + 2.5 * 864e5).toISOString(), terms_and_conditions: "Pay within 48 hours of the offer closing. Collect from the supplier\u2019s depot.", status: "OPEN" },
    { id: 2, product_name: "Day-old ISA Brown Chicks", supplier_name: "Zartech Hatchery", supplier_verified: true, original_price: "1800", discounted_price_per_unit: "1600", unit: "chick", target_quantity: "500", min_threshold: "100", reserved_quantity: 350, paid_quantity: 200, location: "Ibadan, Oyo", category: "chicks", expiry_date: new Date(Date.now() + 1.5 * 864e5).toISOString(), terms_and_conditions: "", status: "OPEN" },
    { id: 3, product_name: "Newcastle Disease Vaccine", supplier_name: "Kaduna Vet Supplies", supplier_verified: true, original_price: "5000", discounted_price_per_unit: "4500", unit: "100-dose vial", target_quantity: "100", min_threshold: "30", reserved_quantity: 60, paid_quantity: 35, location: "Chikun, Kaduna", category: "vaccines", expiry_date: new Date(Date.now() + 4.5 * 864e5).toISOString(), terms_and_conditions: "", status: "OPEN" },
    { id: 4, product_name: "10-litre Poultry Drinker", supplier_name: "Ogun Farm Supplies", supplier_verified: true, original_price: "4200", discounted_price_per_unit: "3800", unit: "drinker", target_quantity: "100", min_threshold: "20", reserved_quantity: 42, paid_quantity: 20, location: "Sagamu, Ogun", category: "equipment", expiry_date: new Date(Date.now() + 3.5 * 864e5).toISOString(), terms_and_conditions: "", status: "OPEN" },
  ];

  // status: "idle" | "loading" | "ready" | "error"
  const mkState = { cat: "all", query: "", status: "idle", offers: [], error: "" };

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
    };
  }

  // The server sends progress_percentage (0 to 100). If it is missing, work it out from reserved and target.
  function mkProgress(o) {
    if (o.progress != null) return Math.max(0, Math.min(100, Math.round(o.progress)));
    return mkPct(o.reserved, o.target);
  }

  function mkDaysLeft(o) { return o.expiry ? Math.ceil((o.expiry - Date.now()) / 864e5) : null; }
  function mkClosesText(o) {
    const d = mkDaysLeft(o);
    if (d == null) return "";
    if (d < 0) return "Closed";
    if (d === 0) return "Closes today";
    return d === 1 ? "Closes in 1 day" : `Closes in ${d} days`;
  }

  function mkFiltered() {
    const q = mkState.query.trim().toLowerCase();
    return mkState.offers.filter((o) =>
      (mkState.cat === "all" || o.cat === mkState.cat) &&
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
          return hit ? Object.assign({}, o, { supplier_name: hit.p.supplier_name, supplier_is_verified: hit.p.supplier_is_verified, unit: hit.p.base_unit_name, location: hit.l.location, category: mkCatOf(hit.p.category) }) : o;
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
    const hasBar = o.reserved != null && o.target > 0;
    const closes = mkClosesText(o);
    const off = o.original ? Math.round((1 - o.price / o.original) * 100) : 0;
    return `<article class="mk-card">
      <div class="mk-top">
        <span class="mk-ico" aria-hidden="true">${icon(MARKET_CAT_ICON[o.cat], 32)}</span>
        ${closes ? `<span class="mk-closes">${icon("clock", 14)}${esc(closes)}</span>` : ""}
      </div>
      <h3>${esc(o.title)}</h3>
      ${o.supplier ? `<div class="mk-supplier"><span>${esc(o.supplier)}</span>${o.verified ? `<span class="mk-verified">${icon("verified", 13)}Verified</span>` : ""}</div>` : ""}
      <div class="mk-price"><b>${o.price != null ? mkMoney(o.price) : "Price on request"}</b>${o.unit ? `<span>/ ${esc(o.unit)}</span>` : ""}${o.original ? `<s>${mkMoney(o.original)}</s><em>${off}% off</em>` : ""}</div>
      ${hasBar ? `<div class="mk-bar" role="img" aria-label="${mkProgress(o)}% reserved, ${mkQty(o.reserved)} of ${mkQty(o.target)}${o.paid != null ? `, ${mkQty(o.paid)} paid` : ""}"><i class="r" style="width:${mkProgress(o)}%"></i>${o.paid != null ? `<i class="p" style="width:${mkPct(o.paid, o.target)}%"></i>` : ""}</div>
      <div class="mk-counts"><span>${mkProgress(o)}% reserved \u00b7 ${mkQty(o.reserved)} of ${mkQty(o.target)}</span>${o.paid != null ? `<span>${mkQty(o.paid)} paid</span>` : ""}</div>`
      : `<div class="mk-counts mk-targets"><span>${o.target != null ? `Target ${mkQty(o.target)}` : ""}</span><span>${o.min != null ? `Minimum ${mkQty(o.min)}` : ""}</span></div>`}
      <div class="mk-foot">
        <span class="mk-loc">${o.location ? `${icon("pin", 15)}${esc(o.location)}` : ""}</span>
        <button class="btn" type="button" data-action="view-offer" data-id="${esc(o.id)}">View offer${icon("arrowRight", 15)}</button>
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
    if (!list.length) return mkMessage("market", "No offers found", "Try another word, or choose a different category.", "Clear search", "market-clear");
    return list.map(mkCard).join("");
  }

  function mkCountText() {
    if (mkState.status === "loading" || mkState.status === "idle") return "Loading offers\u2026";
    if (mkState.status === "error" || !mkState.offers.length) return "";
    const n = mkFiltered().length;
    return `${n} group offer${n === 1 ? "" : "s"}`;
  }

  function marketplaceView() {
    const chips = MARKET_CATS.map(([k, l]) =>
      `<button type="button" class="mk-chip" data-action="market-cat" data-cat="${k}" aria-pressed="${mkState.cat === k}">${esc(l)}</button>`).join("");
    setTimeout(loadMarket, 0); // fetch after the page is on screen
    return `<section class="mk">
      <div class="mk-head">
        <p class="mk-eyebrow">Grow your farm</p>
        <h1>Marketplace</h1>
        <p class="mk-sub">Good inputs. Better prices. Buy together with farmers near you.</p>
      </div>
      <label class="mk-search">${icon("search", 18)}<input id="mk-search" type="search" placeholder="Search feed, chicks, vaccines or a location..." aria-label="Search the marketplace" autocomplete="off" value="${esc(mkState.query)}"></label>
      <div class="mk-chips" role="group" aria-label="Category">${chips}</div>
      <div class="mk-meta"><span id="mk-count">${mkCountText()}</span><span>Prices in Nigerian Naira</span></div>
      <div class="mk-grid" id="mk-grid" aria-busy="${mkState.status === "loading"}">${mkGridHTML()}</div>
      <p class="mk-note">A reservation is not a payment. A verified payment does not confirm goods were received.</p>
    </section>`;
  }

  // Redraw only the list, so the search box keeps focus while the farmer types.
  function paintMarket() {
    const g = $("#mk-grid"); if (!g) return;
    g.innerHTML = mkGridHTML();
    g.setAttribute("aria-busy", String(mkState.status === "loading"));
    $("#mk-count").textContent = mkCountText();
    $$(".mk-chip").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cat === mkState.cat)));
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
        <div class="control"><input id="mk-qty" name="quantity" type="number" inputmode="decimal" min="0" step="any" placeholder="e.g. 50" autocomplete="off"></div>
        <p class="error" id="mk-qty-err" role="alert"></p>
      </div>
      <p class="mk-hint">Reserving is free and is not a payment.${left != null ? ` ${mkQty(left)} still available.` : ""}</p>
      <p class="form-error" id="mk-join-err" role="alert" hidden></p>
      <div class="actions"><button class="btn ghost" type="button" data-close>Cancel</button><button class="btn" type="submit" id="mk-join-btn">Reserve</button></div>
    </form>`;
  }

  const mkLeft = (o) => (o.reserved != null && o.target != null ? Math.max(0, o.target - o.reserved) : null);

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
      closeModal();
      toast(`Reserved ${mkQty(qty)} of ${o.title}.`);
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