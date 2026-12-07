/* js/views/supplier-pages.js - CONTENT of the supplier Dashboard, Products, Listings, New Listing and Bulk Offers pages.
   No sidebar or top bar here: each *View() returns the HTML for the main content area only.
   How to use:
     1. Load css/pages/supplier-pages.css and this file (after your helpers, if you have esc()).
     2. In your router/renderView, for the supplier workspace, put the string in the content area, then call sxBind(contentEl):
          sxMount(contentEl, page);   // page: dashboard | products | listings | new-listing | bulk-offers (loads from the API, then renders)
     3. Replace the SX_DATA arrays with your AgroAPI calls, and fill in SX_HOOKS / SX_ROUTES (below). */
"use strict";

  const sxEsc = (typeof esc === "function") ? esc : (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sxNaira = (n) => "\u20A6" + Number(n || 0).toLocaleString("en-NG");

  /* Where the buttons go. Edit to match your router. */
  const SX_ROUTES = { dashboard: "#/supplier/dashboard", products: "#/supplier/products", listings: "#/supplier/listings", "new-listing": "#/supplier/listings/new", "bulk-offers": "#/supplier/bulk-offers", "new-product": "#/supplier/products/new", "new-bulk-offer": "#/supplier/bulk-offers/new" };
  /* Optional callbacks to your API. Leave empty to just show a message. */
  const SX_HOOKS = { /* editProduct(id), viewOffer(id) - add yours. archiveProduct and createListing are set in the API section below. */ };

  /* Sample data. Replace with the /api/marketplace/supplier/ responses. tone: feed | feed2 | vet | eq */
  const SX_DATA = {
    products: [
      { id: 1, name: "Layer Mash 25kg", cat: "Feed", unit: "Bag", listings: 1, tone: "feed" },
      { id: 2, name: "Broiler Starter Feed", cat: "Feed", unit: "Bag", listings: 1, tone: "feed2" },
      { id: 3, name: "Newcastle Vaccine (1000 doses)", cat: "Vet", unit: "Crate", listings: 1, tone: "vet", shape: "vial" },
      { id: 4, name: "Automatic Drinker Set", cat: "Equipment", unit: "Set", listings: 1, tone: "eq" },
    ],
    listings: [
      { product: "Layer Mash 25kg", tone: "feed", loc: "Lagos", price: 9000, stock: "800 bags", from: "2026-11-28", to: "2027-01-04", status: "Active" },
      { product: "Broiler Starter Feed", tone: "feed2", loc: "Abuja", price: 10500, stock: "800 bags", from: "2026-11-28", to: "2027-01-04", status: "Active" },
      { product: "Newcastle Vaccine (1000 doses)", tone: "vet", loc: "Ibadan", price: 18500, stock: "800 crates", from: "2026-11-28", to: "2027-01-04", status: "Active" },
      { product: "Automatic Drinker Set", tone: "eq", loc: "Abuja", price: 32000, stock: "120 sets", from: "2026-11-28", to: "2027-01-04", status: "Active" },
    ],
    /* s: open | met | closed | cancelled. min = minimum threshold units. */
    offers: [
      { id: 1, s: "open", name: "Layer Mash 25kg", tone: "feed", price: 7500, was: 9000, loc: "Lagos", res: 320, target: 500, min: 400, unit: "bag", farmers: 24, left: "3d 4h left" },
      { id: 2, s: "met", name: "Broiler Starter Feed", tone: "feed2", price: 8900, was: 10500, loc: "Abuja", res: 280, target: 400, min: 260, unit: "bag", farmers: 18, left: "5d 1h left" },
      { id: 3, s: "open", name: "Newcastle Vaccine (1000 doses)", tone: "vet", price: 15500, was: 18500, loc: "Ibadan", res: 64, target: 250, min: 190, unit: "crate", farmers: 8, left: "18h left" },
      { id: 4, s: "cancelled", name: "Automatic Drinker Set", tone: "eq", price: 28000, was: 32000, loc: "Abuja", res: 12, target: 60, min: 20, unit: "set", farmers: 4, left: "Ended" },
    ],
    units: { "Layer Mash 25kg": "Bags", "Broiler Starter Feed": "Bags", "Newcastle Vaccine (1000 doses)": "Crates", "Automatic Drinker Set": "Sets" },
  };
  const SX_STATES = ["Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT Abuja", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara"];

  const sxPath = {
    box: "M12 3l8 4v10l-8 4-8-4V7zM4 7l8 4 8-4M12 11v10", tag: "M3 12l9-9h8v8l-9 9zM16 8h.01",
    users: "M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2 20a7 7 0 0114 0M17 5a3 3 0 010 6M19 14a6 6 0 012 6",
    cash: "M3 6h18v12H3zM12 15a3 3 0 100-6 3 3 0 000 6z", trend: "M4 16l6-6 4 4 6-7", clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2",
    pin: "M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11zM12 12a2 2 0 100-4 2 2 0 000 4z", plus: "M12 5v14M5 12h14", item: "M12 3l7 3-2 14H7L5 6zM12 18V9",
  };
  const sxI = (n, s) => `<svg width="${s || 20}" height="${s || 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true" style="vertical-align:-3px"><path d="${sxPath[n]}"/></svg>`;
  const sxThumb = (tone, big) => `<span class="sx-th ${big ? "lg " : ""}sx-${tone}">${sxI("item", big ? 26 : 20)}</span>`;
  const sxBar = (o) => `<div class="sx-bar"><i style="width:${Math.min(100, o.res / o.target * 100).toFixed(1)}%"></i><u style="left:${(o.min / o.target * 100).toFixed(1)}%"></u></div>`;
  const SX_LABEL = { open: "Open", met: "Threshold met", closed: "Closed", cancelled: "Cancelled" };
  const sxStatus = (s) => `<span class="sx-st${s === "met" ? " met" : s === "cancelled" || s === "closed" ? " off" : ""}">${SX_LABEL[s]}</span>`;
  const sxPlus = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="${sxPath.plus}"/></svg>`;

  /* ---------- Dashboard ---------- */
  function sxDashboardView() {
    const live = SX_DATA.offers.filter((o) => o.s === "open" || o.s === "met");
    const units = live.reduce((a, o) => a + o.res, 0), rev = live.reduce((a, o) => a + o.res * o.price, 0);
    const active = SX_DATA.products.filter((p) => !p.arch).length;
    const stats = [["box", "Active Products", active, "In your catalogue"], ["tag", "Live Bulk Offers", live.length, "Open or threshold met"], ["users", "Total Units Reserved", units.toLocaleString("en-NG"), "Across live bulk offers"], ["cash", "Pending Revenue", sxNaira(rev), "Value of live reservations"]];
    const rows = live.map((o) => `<tr><td><div class="sx-prod">${sxThumb(o.tone)}<div><b>${sxEsc(o.name)}</b><span>${sxNaira(o.price)} / ${sxEsc(o.unit)}</span></div></div></td>
      <td>${sxI("pin", 15)} ${sxEsc(o.loc)}</td><td><b>${o.res}</b> <span style="color:var(--muted)">/ ${o.target} ${sxEsc(o.unit)}s</span>${sxBar(o)}</td>
      <td>${o.farmers}</td><td>${sxEsc(o.left)}</td><td>${sxStatus(o.s)}</td>
      <td><button class="sx-link" data-sx="go" data-to="bulk-offers" aria-label="View ${sxEsc(o.name)}">&rarr;</button></td></tr>`).join("");
    const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    return `<div class="sx">
      <div class="sx-over"><h2>Performance overview</h2><div class="sx-asof">${sxI("clock", 16)} As of ${today}</div></div>
      <div class="sx-stats">${stats.map((s) => `<div class="sx-stat"><div class="r"><span class="sx-ic">${sxI(s[0])}</span><span class="sx-ic s">${sxI("trend", 16)}</span></div><p>${s[1]}</p><strong>${s[2]}</strong><small>${s[3]}</small></div>`).join("")}</div>
      <section class="sx-panel"><div class="sx-ph"><div><h2>Live Bulk Offers</h2><p>Track reservations and see how close each deal is to its goal.</p></div><button class="sx-btn sm" data-sx="go" data-to="bulk-offers">View all offers &rarr;</button></div>
      <div class="sx-tw"><table><thead><tr><th>Product</th><th>Location</th><th>Reservations</th><th>Farmers</th><th>Time left</th><th>Status</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="7" class="sx-empty">No live bulk offers yet. Create one to start group buying.</td></tr>`}</tbody></table></div></section></div>`;
  }

  /* ---------- Products ---------- */
  let sxQuery = "", sxCat = "";
  function sxProductArt(p) {
    const fill = { feed: "#b7c9a8", feed2: "#d8c3a0", vet: "#b5c7da", eq: "#c5c9d3" }[p.tone], ink = { feed: "#5f8a3c", feed2: "#8a5a14", vet: "#3d6a96", eq: "#5b6577" }[p.tone];
    const shape = p.shape === "vial" ? `<rect x="-14" y="-52" width="28" height="14" fill="${fill}"/><rect x="-14" y="-38" width="28" height="76" fill="${fill}"/>` : `<path d="M-18-50h36l-6 14 12 14-6 54h-42l-6-54 12-14z" fill="${fill}"/>`;
    return `<svg width="88" height="108" viewBox="-45 -58 90 116" aria-hidden="true">${shape}<path d="M0 6V-8M0-2C-10-2-14-8-14-14c8 0 14 4 14 12zM0-2C10-2 14-8 14-14c-8 0-14 4-14 12z" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round" transform="translate(0 4)"/></svg>`;
  }
  function sxProductGrid() {
    const q = sxQuery.trim().toLowerCase();
    const list = SX_DATA.products.filter((p) => (!sxCat || p.cat === sxCat) && (!q || p.name.toLowerCase().includes(q)));
    if (!list.length) return `<div class="sx-empty">No products match your search. Clear the filters or add a new product.</div>`;
    return list.map((p) => `<article class="sx-card${p.arch ? " arch" : ""}"><div class="sx-art sx-${p.tone}">${sxProductArt(p)}</div><div class="sx-cb"><span class="sx-pill">${sxEsc(p.cat)}</span><h3>${sxEsc(p.name)}</h3><p>${sxEsc(p.unit)} \u00B7 ${p.listings} listing${p.listings === 1 ? "" : "s"}${p.arch ? " \u00B7 Archived" : ""}</p>
      <div class="sx-acts"><button class="sx-btn sm" data-sx="edit" data-id="${p.id}">Edit</button><button class="sx-btn sm" data-sx="archive" data-id="${p.id}">${p.arch ? "Restore" : "Archive"}</button></div></div></article>`).join("");
  }
  function sxProductsView() {
    const cats = [...new Set(SX_DATA.products.map((p) => p.cat))];
    return `<div class="sx"><div class="sx-head"><div><h1>Products</h1><p class="sx-sub">Manage the items in your product catalogue.</p></div><button class="sx-btn pri" data-sx="go" data-to="new-product">${sxPlus}New Product</button></div>
      <div class="sx-filters"><input id="sx-q" type="search" placeholder="Search products\u2026" aria-label="Search products" value="${sxEsc(sxQuery)}"><select id="sx-cat" aria-label="Category"><option value="">All categories</option>${cats.map((c) => `<option${c === sxCat ? " selected" : ""}>${sxEsc(c)}</option>`).join("")}</select></div>
      <div class="sx-grid" id="sx-grid">${sxProductGrid()}</div></div>`;
  }

  /* ---------- Listings ---------- */
  function sxListingsView() {
    const groups = [];
    SX_DATA.listings.forEach((l) => { let g = groups.find((x) => x.product === l.product); if (!g) groups.push(g = { product: l.product, tone: l.tone, rows: [] }); g.rows.push(l); });
    return `<div class="sx"><div class="sx-head"><div><h1>Listings</h1><p class="sx-sub">Set pricing, stock and availability for each market.</p></div><button class="sx-btn pri" data-sx="go" data-to="new-listing">${sxPlus}New Listing</button></div>
      <div class="sx-lst">${groups.map((g) => `<section class="sx-panel"><div class="sx-lh">${sxThumb(g.tone, true)}<h2>${sxEsc(g.product)}</h2></div><div class="sx-tw"><table><thead><tr><th>Location</th><th>Price / unit</th><th>Stock</th><th>Availability</th><th>Status</th></tr></thead><tbody>
      ${g.rows.map((r) => `<tr><td>${sxEsc(r.loc)}</td><td>${sxNaira(r.price)}</td><td>${sxEsc(r.stock)}</td><td>${sxEsc(r.from)} \u2192 ${sxEsc(r.to)}</td><td><span class="sx-st act">${sxEsc(r.status)}</span></td></tr>`).join("")}</tbody></table></div></section>`).join("")}</div></div>`;
  }

  /* ---------- New Listing ---------- */
  const sxIso = (d) => d.toISOString().slice(0, 10);
  function sxNewListingView() {
    const from = new Date(), until = new Date(); until.setDate(until.getDate() + 14);
    const prods = SX_DATA.products.filter((p) => !p.arch);
    return `<div class="sx"><div class="sx-head"><div><h1>New Listing</h1><p class="sx-sub">Add the details below to get started.</p></div><button class="sx-btn" data-sx="go" data-to="listings">Back</button></div>
      <div class="sx-form"><div class="sx-note">One product can have several listings, for example Layer Mash in Lagos at \u20A69,000 and in Abuja at \u20A69,500.</div>
        <div class="sx-f"><label for="sx-prod">Product</label><select id="sx-prod">${prods.map((p) => `<option value="${p.id}">${sxEsc(p.name)}</option>`).join("") || "<option value=\"\">No products yet</option>"}</select></div>
        <div class="sx-pth" id="sx-pth"></div>
        <div class="sx-g2">
          <div class="sx-f" data-f="price"><label for="sx-price">Price per unit (\u20A6)</label><input id="sx-price" type="number" min="0" inputmode="numeric"><small></small></div>
          <div class="sx-f" data-f="stock"><label for="sx-stock" id="sx-sl">Stock quantity (Bags)</label><input id="sx-stock" type="number" min="0" inputmode="numeric"><small></small></div>
          <div class="sx-f"><label for="sx-state">Delivery state</label><select id="sx-state">${SX_STATES.map((s) => `<option${s === "Lagos" ? " selected" : ""}>${s}</option>`).join("")}</select></div>
          <div class="sx-f" data-f="city"><label for="sx-city">City</label><input id="sx-city" type="text" autocomplete="address-level2"><small></small></div>
          <div class="sx-f"><label for="sx-from">Available from</label><input id="sx-from" type="date" value="${sxIso(from)}"></div>
          <div class="sx-f" data-f="until"><label for="sx-until">Available until</label><input id="sx-until" type="date" value="${sxIso(until)}"><small></small></div>
        </div><button class="sx-btn pri" data-sx="create-listing">Create Listing</button></div></div>`;
  }

  /* ---------- Bulk Offers ---------- */
  let sxTab = "open";
  function sxOfferRows() {
    const list = SX_DATA.offers.filter((o) => o.s === sxTab);
    if (!list.length) return `<tr><td colspan="7" class="sx-empty">No ${SX_LABEL[sxTab].toLowerCase()} bulk offers yet. Offers move here when their status changes.</td></tr>`;
    return list.map((o) => `<tr><td><div class="sx-prod">${sxThumb(o.tone)}<div><b>${sxEsc(o.name)}</b><span>${sxNaira(o.price)} / ${sxEsc(o.unit)} \u00B7 <span class="sx-old">${sxNaira(o.was)}</span></span></div></div></td>
      <td>${sxI("pin", 15)} ${sxEsc(o.loc)}</td><td><b>${o.res}</b> <span style="color:var(--muted)">/ ${o.target} ${sxEsc(o.unit)}s</span>${sxBar(o)}</td>
      <td>${o.farmers}</td><td>${sxEsc(o.left)}</td><td>${sxStatus(o.s)}</td><td><button class="sx-link" data-sx="view-offer" data-id="${o.id}">View</button></td></tr>`).join("");
  }
  function sxOfferTabs() {
    return [["open", "Open"], ["met", "Threshold Met"], ["closed", "Closed"], ["cancelled", "Cancelled"]].map((t) => `<button class="sx-tab" role="tab" data-sx="tab" data-t="${t[0]}" aria-selected="${t[0] === sxTab}">${t[1]}<small>${SX_DATA.offers.filter((o) => o.s === t[0]).length}</small></button>`).join("");
  }
  function sxBulkOffersView() {
    return `<div class="sx"><div class="sx-head"><div><h1>Bulk Offers</h1><p class="sx-sub">Launch deals and track group-buying reservations.</p></div><button class="sx-btn pri" data-sx="go" data-to="new-bulk-offer">${sxPlus}New Bulk Offer</button></div>
      <div class="sx-tabs" id="sx-tabs" role="tablist">${sxOfferTabs()}</div>
      <section class="sx-panel flat"><div class="sx-tw"><table><thead><tr><th>Product</th><th>Location</th><th>Reservations</th><th>Farmers</th><th>Time left</th><th>Status</th><th></th></tr></thead><tbody id="sx-rows">${sxOfferRows()}</tbody></table></div></section></div>`;
  }

  /* ---------- wiring ---------- */
  const sxViews = { dashboard: sxDashboardView, products: sxProductsView, listings: sxListingsView, "new-listing": sxNewListingView, "bulk-offers": sxBulkOffersView };


  /* ---------- API layer (see the AgroFlow Phase 2 docs) ----------
     Session cookie + CSRF. Uses CONFIG.API_BASE if it is in scope, otherwise the same address as the page (the devserver.py proxy). Demo mode (?demo=1) keeps the sample data above. */
  const sxDemo = () => /[?&]demo=1/.test(location.search + location.hash);
  const sxBase = () => (typeof CONFIG !== "undefined" && typeof CONFIG.API_BASE === "string") ? CONFIG.API_BASE : ""; /* "" = same address as the page, which is what devserver.py expects */
  const sxCookie = (n) => { const m = document.cookie.match(new RegExp("(?:^|; )" + n + "=([^;]*)")); return m ? decodeURIComponent(m[1]) : ""; };

  async function sxApi(method, path, body) {
    const headers = { Accept: "application/json" };
    if (body) headers["Content-Type"] = "application/json";
    if (method !== "GET") {
      let t = sxCookie("csrftoken");
      if (!t) { try { const r = await fetch(sxBase() + "/api/auth/csrf/", { credentials: "include" }); const d = await r.json().catch(() => ({})); t = d.csrfToken || d.csrf_token || sxCookie("csrftoken"); } catch (e) { /* handled below */ } }
      headers["X-CSRFToken"] = t || "";
    }
    let res;
    try { res = await fetch(sxBase() + path, { method, credentials: "include", headers, body: body ? JSON.stringify(body) : undefined }); }
    catch (e) { throw Object.assign(new Error("Could not reach the server. Check your connection and try again."), { status: 0 }); }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const msg = res.status === 401 ? "Please sign in again." : res.status === 403 ? "Your supplier profile must be approved before you can use this page." : (data && data.detail) || "Something went wrong. Try again.";
      throw Object.assign(new Error(msg), { status: res.status, fields: data && data.fields });
    }
    return data;
  }
  /* DRF pagination: follow "next" for up to 5 pages. */
  async function sxList(path) {
    let out = [], url = path, n = 0;
    while (url && n++ < 5) {
      const d = await sxApi("GET", url);
      if (Array.isArray(d)) return d;
      out = out.concat((d && d.results) || []);
      url = d && d.next ? d.next.replace(/^https?:\/\/[^/]+/, "") : null;
    }
    return out;
  }

  const sxTitle = (v) => String(v || "").toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  const sxToneFor = (cat, i) => ({ FEED: "feed", VET: "vet", VACCINE: "vet", EQUIPMENT: "eq" }[String(cat).toUpperCase()] || ["feed2", "feed", "eq"][i % 3]);
  const sxLeft = (iso) => {
    const ms = new Date(iso) - Date.now(); if (!iso || isNaN(ms)) return "\u2014"; if (ms <= 0) return "Ended";
    const h = Math.floor(ms / 36e5), d = Math.floor(h / 24); return d ? `${d}d ${h % 24}h left` : `${h}h left`;
  };
  const sxOfferStatus = (s) => ({ OPEN: "open", THRESHOLD_MET: "met", CLOSED: "closed", CANCELLED: "cancelled", CANCELED: "cancelled" }[String(s).toUpperCase()] || "open");

  async function sxLoad(page) {
    if (sxDemo()) return;
    const needP = page !== "bulk-offers", needL = page === "listings", needO = page === "dashboard" || page === "bulk-offers";
    const [prods, lists, offs] = await Promise.all([needP ? sxList("/api/marketplace/supplier/products/") : [], needL ? sxList("/api/marketplace/supplier/listings/") : [], needO ? sxList("/api/marketplace/supplier/offers/") : []]);
    if (needP) SX_DATA.products = prods.map((p, i) => ({ id: p.id, name: p.name, cat: sxTitle(p.category), unit: p.base_unit_name || "Unit", listings: (p.listings || []).length || p.listings_count || 0, tone: sxToneFor(p.category, i), shape: /vaccine|vet/i.test(p.category) ? "vial" : "", arch: p.is_active === false }));
    if (needL) {
      const byId = {}; SX_DATA.products.forEach((p) => { byId[p.id] = p; });
      SX_DATA.listings = lists.map((l) => { const pr = byId[l.product] || {}; return { product: l.product_name || pr.name || "Product", tone: pr.tone || "feed", loc: l.location, price: l.price_per_unit, stock: `${Number(l.stock_quantity).toLocaleString("en-NG")} ${(pr.unit || l.base_unit_name || "unit").toLowerCase()}s`, from: l.available_from, to: l.available_until, status: l.status ? sxTitle(l.status) : "Active" }; });
    }
    if (needO) SX_DATA.offers = offs.map((o, i) => ({ id: o.id, s: sxOfferStatus(o.status), name: o.product_name, tone: sxToneFor(o.category, i), price: +o.discounted_price_per_unit, was: +o.original_price, loc: o.location || "\u2014", res: +o.reserved_quantity, target: +o.target_quantity, min: +o.min_threshold, unit: (o.base_unit_name || "unit").toLowerCase(), farmers: o.farmers_count != null ? o.farmers_count : o.participants_count != null ? o.participants_count : "\u2014", left: sxLeft(o.expiry_date) }));
  }

  Object.assign(SX_HOOKS, {
    /* ASSUMPTION: the docs have no archive endpoint, so this sends is_active to the product PATCH. Change it if your backend differs. */
    archiveProduct: (id, archived) => sxApi("PATCH", `/api/marketplace/supplier/products/${id}/`, { is_active: !archived }),
    createListing: (p) => sxApi("POST", "/api/marketplace/supplier/listings/create/", { product: p.product, price_per_unit: String(p.price), stock_quantity: String(p.stock), location: `${p.city}, ${p.state}`, available_from: p.available_from, available_until: p.available_until }),
  });
  if (sxDemo()) { SX_HOOKS.archiveProduct = null; SX_HOOKS.createListing = null; }

  /* Use this instead of calling the views directly: loads the data, renders, then binds. */
  async function sxMount(contentEl, page) {
    contentEl.innerHTML = `<div class="sx"><div class="sx-empty" aria-busy="true">Loading\u2026</div></div>`;
    try { await sxLoad(page); }
    catch (err) {
      contentEl.innerHTML = `<div class="sx"><div class="sx-panel"><div class="sx-empty">${sxEsc(err.message)}<br><br><button class="sx-btn sm" data-sx="retry">Try again</button></div></div></div>`;
      contentEl.onclick = (e) => { if (e.target.closest('[data-sx="retry"]')) sxMount(contentEl, page); };
      return;
    }
    contentEl.innerHTML = sxViews[page]();
    sxBind(contentEl);
  }

  function sxToast(msg) {
    let t = document.getElementById("sx-toast");
    if (!t) { t = document.createElement("div"); t.id = "sx-toast"; t.className = "sx-toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("on"); clearTimeout(sxToast.t); sxToast.t = setTimeout(() => t.classList.remove("on"), 2200);
  }
  function sxFieldError(root, key, msg) { const f = root.querySelector(`[data-f="${key}"]`); f.classList.toggle("err", !!msg); f.querySelector("small").textContent = msg || ""; return !!msg; }

  function sxBind(root) {
    const $ = (s) => root.querySelector(s);
    const pick = () => { const p = $("#sx-prod"); if (!p) return; const pr = SX_DATA.products.find((x) => String(x.id) === p.value) || {}; $("#sx-sl").textContent = `Stock quantity (${pr.unit ? pr.unit + "s" : "units"})`; $("#sx-pth").innerHTML = pr.tone ? sxThumb(pr.tone) : ""; };
    pick();
    root.onchange = (e) => {
      if (e.target.id === "sx-prod") pick();
      if (e.target.id === "sx-cat") { sxCat = e.target.value; $("#sx-grid").innerHTML = sxProductGrid(); }
    };
    root.oninput = (e) => { if (e.target.id === "sx-q") { sxQuery = e.target.value; $("#sx-grid").innerHTML = sxProductGrid(); } };
    root.onclick = (e) => {
      const b = e.target.closest("[data-sx]"); if (!b) return;
      const act = b.dataset.sx, id = Number(b.dataset.id);
      if (act === "go") { const to = SX_ROUTES[b.dataset.to]; if (to) location.hash = to; }
      else if (act === "tab") { sxTab = b.dataset.t; $("#sx-tabs").innerHTML = sxOfferTabs(); $("#sx-rows").innerHTML = sxOfferRows(); }
      else if (act === "archive") { const p = SX_DATA.products.find((x) => x.id === id), next = !p.arch;
        Promise.resolve(SX_HOOKS.archiveProduct ? SX_HOOKS.archiveProduct(id, next) : null).then(() => { p.arch = next; $("#sx-grid").innerHTML = sxProductGrid(); sxToast(next ? "Product archived" : "Product restored"); }).catch((err) => sxToast(err.message)); }
      else if (act === "edit") { if (SX_HOOKS.editProduct) SX_HOOKS.editProduct(id); else sxToast("Connect Edit Product to your form"); }
      else if (act === "view-offer") { if (SX_HOOKS.viewOffer) SX_HOOKS.viewOffer(id); else sxToast("Connect View to your offer details page"); }
      else if (act === "create-listing") {
        const v = (s) => $(s).value;
        const errs = [
          sxFieldError(root, "price", +v("#sx-price") > 0 ? "" : "Enter a price above 0."),
          sxFieldError(root, "stock", +v("#sx-stock") > 0 && Number.isInteger(+v("#sx-stock")) ? "" : "Enter a whole number above 0."),
          sxFieldError(root, "city", v("#sx-city").trim() ? "" : "Enter the delivery city."),
          sxFieldError(root, "until", v("#sx-until") > v("#sx-from") ? "" : "Choose a date after the start date."),
        ];
        if (errs.some(Boolean)) return;
        const pr = SX_DATA.products.find((x) => String(x.id) === v("#sx-prod"));
        if (!pr) { sxToast("Add a product first."); return; }
        const payload = { product: pr.id, product_name: pr.name, price: +v("#sx-price"), stock: +v("#sx-stock"), state: v("#sx-state"), city: v("#sx-city").trim(), available_from: v("#sx-from"), available_until: v("#sx-until") };
        const done = () => { sxToast(`Listing created: ${payload.product_name} in ${payload.city}, ${payload.state}`); ["#sx-price", "#sx-stock", "#sx-city"].forEach((s) => { $(s).value = ""; }); };
        b.disabled = true;
        Promise.resolve(SX_HOOKS.createListing ? SX_HOOKS.createListing(payload) : null).then(done).catch((err) => {
          const map = { price_per_unit: "price", stock_quantity: "stock", location: "city", available_until: "until" }; let shown = false;
          Object.keys(err.fields || {}).forEach((k) => { if (map[k]) { sxFieldError(root, map[k], [].concat(err.fields[k])[0]); shown = true; } });
          if (!shown) sxToast(err.message);
        }).then(() => { b.disabled = false; });
      }
    };
  }