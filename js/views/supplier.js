/* js/views/supplier.js - the "My Supplier Business" workspace.
   Data comes from GET /api/suppliers/profile/ (AgroAPI.getSupplierProfile). The profile has onboarding_status
   (PENDING, APPROVED, REJECTED) and is_verified (boolean). With ?demo=1 a sample approved, verified supplier is shown instead.
   Products, Listings and Bulk Offers use the /api/marketplace/supplier/ endpoints through AgroAPI. */
"use strict";

  const spTypeLabel = (t) => String(t || "").toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  const spProfile = () => state.supplier.profile;
  const spVerified = () => !!(spProfile() && spProfile().is_verified);
  const spName = () => (spProfile() && spProfile().business_name) || "Supplier business";

  function spSubline() {
    const s = state.supplier, p = s.profile;
    if (s.status === "idle" || s.status === "loading") return "Checking…";
    if (s.status === "error") return "Could not load";
    if (!p) return "Not set up yet";
    if (p.is_verified) return "Verified supplier";
    if (p.onboarding_status === "APPROVED") return "Approved";
    if (p.onboarding_status === "REJECTED") return "Not approved";
    return "Under review";
  }

  function spMenuSub() {
    const p = spProfile();
    if (state.supplier.status === "ready" && !p) return "Set up your business";
    return p ? `${p.business_name} · ${spSubline()}` : spSubline();
  }

  function spRefresh() {
    if (state.workspace === "supplier") renderView();
  }

  let spUnitsPromise = null;
  function spLoadUnits() {
    if (DEV) return Promise.resolve([]);
    if (state.lookups && Array.isArray(state.lookups.units) && state.lookups.units.length) {
      return Promise.resolve(state.lookups.units);
    }
    if (spUnitsPromise) return spUnitsPromise;
    spUnitsPromise = new Promise((resolve) => {
      const settle = (rows) => { state.lookups = state.lookups || {}; state.lookups.units = rows || []; resolve(state.lookups.units); };
      const timer = setTimeout(() => settle(state.lookups && state.lookups.units ? state.lookups.units : []), 8000);
      AgroAPI.listUnits().then((rows) => { clearTimeout(timer); settle(rows); }).catch(() => { clearTimeout(timer); settle([]); });
    });
    return spUnitsPromise;
  }

  async function loadSupplier() {
    const s = state.supplier;
    if (s.status === "loading") return;
    s.status = "loading"; s.error = "";
    renderShell();
    spRefresh();
    try {
      if (DEV) {
        await delay(400);
        s.profile = params.has("demo") ? { id: 1, business_name: "Premier Feed Mills", business_type: "FEED", onboarding_status: "APPROVED", rejection_reason: "", is_verified: true } : null;
      } else {
        s.profile = await AgroAPI.getSupplierProfile();
      }
      s.status = "ready";
    } catch (err) {
      s.status = "error";
      s.error = (err && err.message) || "We could not load your supplier profile.";
    }
    renderShell();
    spRefresh();
  }

  function spSkeleton() {
    return `<div class="sp" aria-busy="true"><div class="sp-card" aria-hidden="true">
      <i class="sk sk-line" style="width:40%;height:26px"></i>
      <i class="sk sk-line" style="width:25%;margin-top:14px"></i>
      <i class="sk sk-line" style="width:100%;height:64px;margin-top:24px"></i>
    </div></div>`;
  }

  function spBadge() {
    const p = spProfile();
    if (p.is_verified) return `<span class="mk-verified">${icon("verified", 13)}Verified</span>`;
    const map = { APPROVED: ["Approved", ""], REJECTED: ["Not approved", " bad"] };
    const [label, cls] = map[p.onboarding_status] || ["Under review", " warn"];
    return `<span class="sp-pill${cls}">${esc(label)}</span>`;
  }

  function spBanner(p) {
    if (p.onboarding_status === "REJECTED") {
      return `<div class="sp-banner bad" role="status">${icon("alert", 18)}<div><b>Your application was not approved.</b>${p.rejection_reason ? `<p>${esc(p.rejection_reason)}</p>` : ""}</div></div>`;
    }
    if (p.onboarding_status !== "APPROVED") {
      return `<div class="sp-banner warn" role="status">${icon("clock", 18)}<div><b>Your application is under review.</b><p>You can add products and offers as soon as your business is approved.</p></div></div>`;
    }
    return "";
  }

  /* ---------- Dashboard: performance overview + live bulk offers ---------- */
  // Sample rows for ?demo=1 only.
  function spDemoRows(key) {
    if (!params.has("demo")) return [];
    if (key === "products") return [1, 2, 3, 4].map((id) => ({ id, is_active: true }));
    if (key !== "offers") return [];
    const offer = (id, product_name, category, price, location, reserved, target, min, unit, farmers, hours, status, original) => ({
      id, product_name, category, discounted_price_per_unit: price, original_price: original, location, reserved_quantity: reserved, target_quantity: target,
      min_threshold: min, base_unit_name: unit, farmers_count: farmers, expiry_date: new Date(Date.now() + (hours + 0.5) * 36e5).toISOString(), status });
    return [
      offer(1, "Layer Mash 25kg", "FEED", 7500, "Lagos", 320, 500, 350, "bag", 24, 76, "OPEN", 9000),
      offer(2, "Broiler Starter Feed", "FEED", 8900, "Abuja", 280, 400, 204, "bag", 18, 121, "THRESHOLD_MET", 10500),
      offer(4, "Automatic Drinker Set", "EQUIPMENT", 28000, "Abuja", 12, 60, 30, "set", 3, 0, "CANCELLED", 32000),
      offer(3, "Newcastle Vaccine (1000 doses)", "VET", 15500, "Ibadan", 64, 250, 152, "crate", 8, 18, "OPEN", 18500),
    ];
  }

  function spTimeLeft(iso) {
    const ms = new Date(iso) - Date.now();
    if (!iso || isNaN(ms)) return "—";
    if (ms <= 0) return "Ended";
    const h = Math.floor(ms / 36e5), d = Math.floor(h / 24);
    return d ? `${d}d ${h % 24}h left` : h ? `${h}h left` : "Under 1h left";
  }

  function spOfferRow(o, i) {
    const res = Number(o.reserved_quantity) || 0, target = Number(o.target_quantity) || 0, min = Number(o.min_threshold) || 0;
    const pct = (n) => (target ? Math.min(100, (n / target) * 100) : 0).toFixed(1);
    const unit = String(o.base_unit_name || "unit").toLowerCase();
    const met = String(o.status).toUpperCase() === "THRESHOLD_MET";
    const art = spProdArt(o, i);
    const farmers = o.farmers_count != null ? o.farmers_count : o.participants_count != null ? o.participants_count : "—";
    return `<tr>
      <td><div class="spd-prod"><span class="spd-thumb spp-${art.tone}">${art.svg}</span><div><b>${esc(o.product_name || "Product")}</b><span>${esc(spMoney(o.discounted_price_per_unit).replace(/\.00$/, ""))} / ${esc(unit)}</span></div></div></td>
      <td>${esc(String(spText(o.location)))}</td>
      <td><b>${fmtInt(res)}</b> <span class="spd-muted">/ ${fmtInt(target)} ${esc(unit)}s</span><div class="spd-bar"><i style="width:${pct(res)}%"></i><u style="left:${pct(min)}%"></u></div></td>
      <td>${esc(String(farmers))}</td>
      <td>${esc(spTimeLeft(o.expiry_date))}</td>
      <td><span class="spd-status${met ? " met" : ""}">${met ? "Threshold met" : "Open"}</span></td>
      <td><a class="spd-go" href="#/sup-offers" aria-label="View ${esc(o.product_name || "offer")}">&rarr;</a></td>
    </tr>`;
  }

  function spDashboard(p) {
    if (p.onboarding_status !== "APPROVED") return `<section class="sp">${spBanner(p)}</section>`;
    spEnsure("products", "offers");
    const loads = [spLoadState("products"), spLoadState("offers")];
    const failed = ["products", "offers"].find((k) => spLoadState(k).status === "error");
    if (failed) return `<div class="state-card err" role="alert">${icon("alert", 28)}<h2>We could not load your dashboard</h2><p>${esc(spLoadState(failed).error)}</p><button class="btn pill" type="button" data-action="sp-reload" data-key="${failed}">Try again</button></div>`;
    if (loads.some((l) => l.status !== "ready")) return spSkeleton();

    const products = DEV ? spDemoRows("products") : spRows("products");
    const offers = DEV ? spDemoRows("offers") : spRows("offers");
    const live = offers.filter((o) => ["OPEN", "THRESHOLD_MET"].includes(String(o.status).toUpperCase()));
    const units = live.reduce((a, o) => a + (Number(o.reserved_quantity) || 0), 0);
    const revenue = live.reduce((a, o) => a + (Number(o.reserved_quantity) || 0) * (Number(o.discounted_price_per_unit) || 0), 0);
    const stats = [
      ["inventory", "Active Products", fmtInt(products.filter((x) => x.is_active !== false).length), "In your catalogue"],
      ["market", "Live Bulk Offers", fmtInt(live.length), "Open or threshold met"],
      ["profile", "Total Units Reserved", fmtInt(units), "Across live bulk offers"],
      ["wallet", "Pending Revenue", spMoney(revenue).replace(/\.00$/, ""), "Value of live reservations"],
    ];
    return `<section class="spd">
      <div class="spd-over"><h1>Performance overview</h1><span class="spd-muted">${icon("clock", 16)} As of ${esc(new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }))}</span></div>
      <div class="spd-stats">${stats.map(([ico, label, value, note]) => `<div class="spd-card spd-stat"><span class="spd-ic">${icon(ico, 20)}</span><p>${label}</p><strong>${esc(String(value))}</strong><small>${note}</small></div>`).join("")}</div>
      <div class="spd-card">
        <div class="spd-head"><div><h2>Live Bulk Offers</h2><p class="spd-muted">Track reservations and see how close each deal is to its goal.</p></div><a class="spd-all" href="#/sup-offers">View all offers &rarr;</a></div>
        <div class="spd-scroll"><table><thead><tr><th>Product</th><th>Location</th><th>Reservations</th><th>Farmers</th><th>Time left</th><th>Status</th><th></th></tr></thead>
        <tbody>${live.length ? live.map(spOfferRow).join("") : `<tr><td colspan="7" class="spd-muted">No live bulk offers yet.</td></tr>`}</tbody></table></div>
      </div>
    </section>`;
  }

  function spProfilePage(p) {
    const rows = [["Business name", p.business_name], ["Business type", spTypeLabel(p.business_type)], ["Status", spSubline()]].filter((r) => r[1]);
    return `<section class="sp"><div class="mk-head"><p class="mk-eyebrow">My Supplier Business</p><h1>Business Profile</h1></div>
      ${spBanner(p)}
      <dl class="mk-detail">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></section>`;
  }

  function supplierView(page) {
    const s = state.supplier;
    if (s.status === "idle" || s.status === "loading") return spSkeleton();
    if (s.status === "error") return `<div class="state-card err" role="alert">${icon("alert", 28)}<h2>We could not load your supplier profile</h2><p>${esc(s.error)}</p><button class="btn pill" data-action="sp-retry">Try again</button></div>`;
    const p = s.profile;
    if (!p) return `<div class="state-card">${icon("market", 28)}<h2>Become a supplier</h2><p>Sell feed, chicks, vaccines and equipment to farmers on AgroFlow. Apply once and we will review your business.</p><button class="btn" data-action="sp-onboard">${icon("plus", 14)}Apply to sell</button></div>`;
    if (page === "sup-dashboard") return spDashboard(p);
    if (page === "sup-profile") return spProfilePage(p);
    const title = Object.fromEntries(SUPPLIER_NAV)[page] || "Supplier";
    if (p.onboarding_status !== "APPROVED") return `<section class="sp">${spBanner(p)}</section>`;
    if (page === "sup-products") return location.hash.split("/")[2] === "new" ? spNewProductPage() : spProductsPage();
    if (page === "sup-listings") return location.hash.split("/")[2] === "new" ? spNewListingPage() : spListingsPage();
    if (page === "sup-offers") return location.hash.split("/")[2] === "new" ? spNewOfferPage() : spOffersPage();
    return comingSoon(title);
  }

  const SP_RESOURCES = {
    products: {
      type: "sup_product", noun: "product",
      list: () => AgroAPI.listSupplierProducts(),
      create: (body) => AgroAPI.createSupplierProduct(body),
      update: (id, body) => AgroAPI.updateSupplierProduct(id, body),
      remove: (id) => AgroAPI.deleteSupplierProduct(id),
    },
    listings: {
      type: "sup_listing", noun: "listing",
      list: () => AgroAPI.listSupplierListings(),
      create: (body) => AgroAPI.createSupplierListing(body),
      update: (id, body) => AgroAPI.updateSupplierListing(id, body),
      remove: (id) => AgroAPI.deleteSupplierListing(id),
    },
    offers: {
      type: "sup_offer", noun: "bulk offer",
      list: () => AgroAPI.listSupplierOffers(),
      create: (body) => AgroAPI.createSupplierOffer(body),
      update: (id, body) => AgroAPI.updateSupplierOffer(id, body),
      remove: (id) => AgroAPI.deleteSupplierOffer(id),
    },
  };
  const spKeyForType = (type) => Object.keys(SP_RESOURCES).find((k) => SP_RESOURCES[k].type === type);
  const spRows = (key) => state.supplier[key] || [];
  const spFind = (key, id) => spRows(key).find((r) => String(r.id) === String(id));

  function spLoadState(key) {
    const s = state.supplier;
    s.loads = s.loads || {};
    s.loads[key] = s.loads[key] || { status: "idle", error: "", request: 0 };
    return s.loads[key];
  }

  async function spLoad(key) {
    const s = state.supplier, load = spLoadState(key);
    const request = ++load.request;
    load.status = "loading"; load.error = "";
    try {
      const rows = DEV ? [] : await SP_RESOURCES[key].list();
      if (request !== load.request) return;
      s[key] = rows || [];
      load.status = "ready";
    } catch (err) {
      if (request !== load.request) return;
      load.status = "error";
      load.error = (err && err.message) || "Please try again.";
    }
    spRefresh();
  }

  function spEnsure(...keys) {
    keys.forEach((key) => {
      const load = spLoadState(key);
      if (load.status !== "idle") return;
      load.status = "loading";
      setTimeout(() => spLoad(key), 0);
    });
  }

  function spEnsureReady(key) {
    const load = spLoadState(key);
    if (load.status === "ready") return Promise.resolve();
    if (load.status === "loading") return new Promise((res) => { const t = setInterval(() => { if (spLoadState(key).status !== "loading") { clearInterval(t); res(); } }, 150); });
    return spLoad(key);
  }

  function spReload(key) {
    spLoad(key);
    spRefresh();
  }

  let spEditingId = null;

  async function spOpenForm(type, record) {
    if (type === "sup_product") await spLoadUnits();
    else if (type === "sup_listing") await spEnsureReady("products");
    else if (type === "sup_offer") await spEnsureReady("listings");
    if (record) { spEditingId = record.id; openModal(type, modalTrigger || document.activeElement, { defaults: { ...record } }); }
    else { spEditingId = null; openModal(type); }
  }

  function spAdd(type, trigger) { modalTrigger = trigger || document.activeElement; spOpenForm(type, null); }

  function spEdit(type, id, trigger) {
    const record = spFind(spKeyForType(type), id);
    if (!record) return;
    modalTrigger = trigger || document.activeElement;
    spOpenForm(type, record);
  }

  async function spSave(type, body) {
    const key = spKeyForType(type), api = SP_RESOURCES[key];
    try {
      if (spEditingId == null) await api.create(body);
      else await api.update(spEditingId, body);
      spEditingId = null;
      spReload(key);
      return { success: true };
    } catch (err) {
      return { success: false, error: err };
    }
  }

  async function spDelete(type, id) {
    const key = spKeyForType(type), api = SP_RESOURCES[key];
    const verb = type === "sup_product" ? "Archive" : "Delete";
    if (!confirm(`${verb} this ${api.noun}?`)) return;
    try {
      await api.remove(id);
      toast(`${spTypeLabel(api.noun)} ${type === "sup_product" ? "archived" : "deleted"}.`);
      spReload(key);
    } catch (err) {
      toast((err && err.message) || `Could not delete this ${api.noun}.`);
    }
  }

  function spEmptyCard(type, addLabel, emptyText, iconKey) {
    const noun = addLabel.replace(/^Add /, "").replace(/^Create /, "").toLowerCase();
    return `<div class="state-card">
      ${icon(iconKey || "inventory", 28)}
      <h2>No ${esc(noun)} yet</h2>
      <p>${esc(emptyText)}</p>
      <button class="btn" type="button" ${type === "sup_product" ? 'data-nl="go" data-to="#/sup-products/new"' : type === "sup_offer" ? 'data-nl="go" data-to="#/sup-offers/new"' : `data-action="sp-add" data-type="${type}"`}>${icon("plus", 14)}${esc(addLabel)}</button>
    </div>`;
  }

  function spListPage({ key, title, sub, addLabel, empty, columns, iconKey }) {
    const type = SP_RESOURCES[key].type, load = spLoadState(key), rows = spRows(key);
    const button = (action, id, label) => `<button class="btn ghost" type="button" data-action="${action}" data-type="${type}" data-id="${esc(String(id))}">${label}</button>`;

    let body;
    if (load.status === "error") {
      body = `<div class="state-card err" role="alert">${icon("alert", 28)}<h2>We could not load your ${esc(title.toLowerCase())}</h2><p>${esc(load.error)}</p><button class="btn pill" type="button" data-action="sp-reload" data-key="${key}">Try again</button></div>`;
    } else if (!rows.length && load.status !== "ready") {
      body = spSkeleton();
    } else if (!rows.length) {
      body = spEmptyCard(type, addLabel, empty, iconKey);
    } else {
      body = `<div class="table-wrap"><table>
        <thead><tr>${columns.map((c) => `<th${c.num ? ' class="num"' : ""}>${esc(c.label)}</th>`).join("")}<th class="num">Actions</th></tr></thead>
        <tbody>${rows.map((r) => `<tr>
          ${columns.map((c) => `<td${c.num ? ' class="num"' : ""}>${esc(String(c.value(r)))}</td>`).join("")}
          <td class="num">${button("sp-edit", r.id, icon("edit", 15))}${button("sp-delete", r.id, icon("trash", 15))}</td>
        </tr>`).join("")}</tbody>
      </table></div>`;
    }

    const toolbar = rows.length
      ? `<div class="toolbar-actions" style="margin-bottom:16px"><button class="btn" type="button" data-action="sp-add" data-type="${type}">${icon("plus", 14)}${esc(addLabel)}</button></div>`
      : "";

    return `<section class="sp">
      <div class="mk-head"><p class="mk-eyebrow">My Supplier Business</p><h1>${esc(title)}</h1><p class="mk-sub">${esc(sub)}</p></div>
      ${toolbar}
      ${body}
    </section>`;
  }

  const spText = (v) => (v === null || v === undefined || v === "" ? "—" : v);
  const spMoney = (v) => (v === null || v === undefined || v === "" ? "—" : fmtMoney(v));
  const spDate = (v) => (v ? fmtDate(v) : "—");

  /* ---------- Products page: card grid (search + category filter) ---------- */
  const spProdFilter = { q: "", cat: "" };
  const SP_PROD_CATS = [["FEED", "Feed"], ["VET", "Vet"], ["EQUIPMENT", "Equipment"], ["OTHER", "Other"]];
  const spCatLabel = (c) => (SP_PROD_CATS.find((x) => x[0] === String(c || "").toUpperCase()) || [0, spTypeLabel(c) || "Other"])[1];

  // Number of listings that belong to a product. Matches on id first, then on name.
  function spListingCount(p) {
    return spRows("listings").filter((l) => {
      const ref = l.product != null && typeof l.product === "object" ? l.product.id : (l.product != null ? l.product : l.product_id);
      return ref != null ? String(ref) === String(p.id) : (l.product_name && l.product_name === p.name);
    }).length;
  }

  // Thumbnail art: a sack for feed, a vial for vet products, a box for equipment. Feed alternates green and tan.
  function spProdArt(p, i) {
    const cat = String(p.category || "").toUpperCase();
    const leaf = (c) => `<path d="M32 40V26M32 30c-6 0-9-3-9-8 6 0 9 3 9 8zM32 30c6 0 9-3 9-8-6 0-9 3-9 8z" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (cat === "VET") return { tone: "vet", svg: `<svg viewBox="0 0 64 80" width="64" height="80" aria-hidden="true"><rect x="20" y="4" width="24" height="12" fill="currentColor" opacity=".55"/><rect x="18" y="16" width="28" height="56" fill="currentColor" opacity=".35"/>${leaf("currentColor")}</svg>` };
    if (cat === "EQUIPMENT" || cat === "OTHER") return { tone: "eq", svg: `<svg viewBox="0 0 64 80" width="64" height="80" aria-hidden="true"><path d="M32 12l22 11v26L32 60 10 49V23z" fill="currentColor" opacity=".35"/><path d="M10 23l22 11 22-11M32 34v26" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/></svg>` };
    return { tone: i % 2 ? "feed2" : "feed", svg: `<svg viewBox="0 0 64 80" width="64" height="80" aria-hidden="true"><path d="M20 10h24l-3 14 9 6-3 40H17l-3-40 9-6z" fill="currentColor" opacity=".35"/>${leaf("currentColor")}</svg>` };
  }

  function spProductCards() {
    const q = spProdFilter.q.trim().toLowerCase(), cat = spProdFilter.cat;
    const all = spRows("products");
    const rows = all.filter((p) => (!cat || String(p.category || "").toUpperCase() === cat) && (!q || String(p.name || "").toLowerCase().includes(q)));
    if (!rows.length) return `<div class="state-card">${icon("inventory", 28)}<h2>No products found</h2><p>Try a different search or category.</p></div>`;
    const listingsReady = spLoadState("listings").status === "ready";
    return `<div class="spp-grid">${rows.map((p) => {
      const art = spProdArt(p, all.indexOf(p));
      const n = spListingCount(p);
      const meta = [p.base_unit_name, listingsReady ? `${n} listing${n === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
      const btn = (action, label) => `<button class="spp-btn" type="button" data-action="${action}" data-type="sup_product" data-id="${esc(String(p.id))}">${label}</button>`;
      return `<article class="spp-card">
        <div class="spp-art spp-${art.tone}">${art.svg}</div>
        <div class="spp-body">
          <span class="spp-chip">${esc(spCatLabel(p.category))}</span>
          <h3>${esc(p.name || "Untitled product")}</h3>
          <p>${esc(meta)}</p>
          <div class="spp-actions">${btn("sp-edit", "Edit")}${btn("sp-delete", "Archive")}</div>
        </div></article>`;
    }).join("")}</div>`;
  }

  // Repaints only the grid, so typing in the search box never loses focus.
  function spPaintProducts() {
    const g = $("#spp-results");
    if (g) g.innerHTML = spProductCards();
  }

  function spProductsPage() {
    spEnsure("products", "listings");
    const load = spLoadState("products"), rows = spRows("products");
    let body;
    if (load.status === "error") {
      body = `<div class="state-card err" role="alert">${icon("alert", 28)}<h2>We could not load your products</h2><p>${esc(load.error)}</p><button class="btn pill" type="button" data-action="sp-reload" data-key="products">Try again</button></div>`;
    } else if (!rows.length && load.status !== "ready") {
      body = spSkeleton();
    } else if (!rows.length) {
      body = spEmptyCard("sup_product", "Add Product", "Add your first product to start selling.", "inventory");
    } else {
      body = `<div class="spp-filters">
          <label class="spp-search">${icon("search", 16)}<input id="spp-search" type="search" placeholder="Search products..." aria-label="Search products" autocomplete="off" value="${esc(spProdFilter.q)}"></label>
          <select id="spp-cat" class="spp-select" aria-label="Filter by category"><option value="">All categories</option>${SP_PROD_CATS.map(([v, l]) => `<option value="${v}"${spProdFilter.cat === v ? " selected" : ""}>${l}</option>`).join("")}</select>
        </div>
        <div id="spp-results">${spProductCards()}</div>`;
    }
    return `<section class="sp spp">
      <div class="spp-head">
        <div><h1>Products</h1><p>Manage the items in your product catalogue.</p></div>
        <button class="btn spp-new" type="button" data-nl="go" data-to="#/sup-products/new">${icon("plus", 14)}New Product</button>
      </div>
      ${body}
    </section>`;
  }

  // Sample rows for ?demo=1 only.
  function spDemoListings() {
    if (!params.has("demo")) return [];
    return [["Layer Mash 25kg", "FEED", "Lagos", 9000, "bag"], ["Broiler Starter Feed", "FEED", "Abuja", 10500, "bag"],
      ["Newcastle Vaccine (1000 doses)", "VET", "Ibadan", 18500, "crate"], ["Automatic Drinker Set", "EQUIPMENT", "Abuja", 32000, "set", 120]]
      .map(([product_name, category, location, price_per_unit, base_unit_name, stock], i) => ({ id: i + 1, product: i + 1, product_name, category, location, price_per_unit, base_unit_name,
        stock_quantity: stock || 800, available_from: "2026-11-28", available_until: "2027-01-04" }));
  }

  // One card per product, one table row per market.
  function spListingsPage() {
    spEnsure("listings", "products");
    const load = spLoadState("listings");
    const rows = DEV ? spDemoListings() : spRows("listings");
    const add = `<button class="btn" type="button" data-nl="go" data-to="#/sup-listings/new">${icon("plus", 14)}New Listing</button>`;
    const groups = new Map();
    rows.forEach((l) => {
      const ref = l.product && typeof l.product === "object" ? l.product.id : l.product != null ? l.product : l.product_id;
      const key = String(ref != null ? ref : l.product_name);
      if (!groups.has(key)) groups.set(key, { product: spRows("products").find((p) => String(p.id) === key) || {}, rows: [] });
      groups.get(key).rows.push(l);
    });
    const button = (action, l, ico, label) => `<button class="btn ghost" type="button" data-action="${action}" data-type="sup_listing" data-id="${esc(String(l.id))}" aria-label="${label} listing">${ico === "trash" ? "Delete" : icon(ico, 15)}</button>`;
    const card = (g, i) => {
      const first = g.rows[0], name = first.product_name || g.product.name || "Product";
      const art = spProdArt({ category: g.product.category || first.category }, i);
      return `<div class="spd-card spl-card">
        <div class="spd-head spl-title"><span class="spd-thumb spp-${art.tone}">${art.svg}</span><h2>${esc(name)}</h2></div>
        <div class="spd-scroll"><table><thead><tr><th>Location</th><th>Price / unit</th><th>Stock</th><th>Availability</th><th>Status</th><th></th></tr></thead>
        <tbody>${g.rows.map((l) => {
          const unit = String(l.base_unit_name || g.product.base_unit_name || "unit").toLowerCase();
          const status = l.status ? spTypeLabel(l.status) : l.available_until && new Date(`${l.available_until}T23:59:59`) < new Date() ? "Expired" : "Active";
          return `<tr><td>${esc(String(spText(l.location)))}</td>
            <td>${esc(spMoney(l.price_per_unit).replace(/\.00$/, ""))}</td>
            <td>${l.stock_quantity != null && l.stock_quantity !== "" ? `${fmtInt(Number(l.stock_quantity))} ${esc(unit)}s` : "—"}</td>
            <td>${esc(String(spText(l.available_from)))} &rarr; ${esc(String(spText(l.available_until)))}</td>
            <td><span class="spl-status${status === "Active" ? "" : " off"}">${esc(status)}</span></td>
            <td class="spl-actions">${button("sp-edit", l, "edit", "Edit")}${button("sp-delete", l, "trash", "Delete")}</td></tr>`;
        }).join("")}</tbody></table></div></div>`;
    };
    let body;
    if (load.status === "error") body = `<div class="state-card err" role="alert">${icon("alert", 28)}<h2>We could not load your listings</h2><p>${esc(load.error)}</p><button class="btn pill" type="button" data-action="sp-reload" data-key="listings">Try again</button></div>`;
    else if (!rows.length && load.status !== "ready") body = spSkeleton();
    else if (!rows.length) body = spEmptyCard("sup_listing", "Add Listing", "Create your first listing.", "records");
    else body = [...groups.values()].map(card).join("");
    return `<section class="spd"><div class="spd-over"><div><h1>Listings</h1><p class="spd-muted">Set pricing, stock and availability for each market.</p></div>${add}</div>${body}</section>`;
  }

  /* ---------- Bulk Offers page: status tabs + offers table ---------- */
  const SP_OFFER_TABS = [["OPEN", "Open"], ["THRESHOLD_MET", "Threshold Met"], ["CLOSED", "Closed"], ["CANCELLED", "Cancelled"]];
  let spOfferTab = "OPEN";
  const spOfferStatus = (o) => { const st = String(o.status || "OPEN").toUpperCase(); return st === "EXPIRED" ? "CLOSED" : st; };

  function spBoRow(o, i) {
    const res = Number(o.reserved_quantity) || 0, target = Number(o.target_quantity) || 0, min = Number(o.min_threshold) || 0;
    const pct = (n) => (target ? Math.min(100, (n / target) * 100) : 0).toFixed(1);
    const unit = String(o.base_unit_name || "unit").toLowerCase();
    const st = spOfferStatus(o), label = (SP_OFFER_TABS.find((t) => t[0] === st) || [0, spTypeLabel(st)])[1];
    const art = spProdArt(o, i);
    const farmers = o.farmers_count != null ? o.farmers_count : o.participants_count != null ? o.participants_count : "—";
    const orig = o.original_price != null && o.original_price !== "" ? ` &middot; <s>${esc(spMoney(o.original_price).replace(/\.00$/, ""))}</s>` : "";
    const live = st === "OPEN" || st === "THRESHOLD_MET";
    return `<tr>
      <td><div class="spd-prod"><span class="spd-thumb spp-${art.tone}">${art.svg}</span><div><b>${esc(o.product_name || "Product")}</b><span>${esc(spMoney(o.discounted_price_per_unit).replace(/\.00$/, ""))} / ${esc(unit)}${orig}</span></div></div></td>
      <td><span class="spo-loc">${icon("pin", 15)}${esc(String(spText(o.location)))}</span></td>
      <td><b>${fmtInt(res)}</b> <span class="spd-muted">/ ${fmtInt(target)} ${esc(unit)}s</span><div class="spd-bar"><i style="width:${pct(res)}%"></i><u style="left:${pct(min)}%"></u></div></td>
      <td>${esc(String(farmers))}</td>
      <td>${live ? esc(spTimeLeft(o.expiry_date)) : "&mdash;"}</td>
      <td><span class="spd-status${st === "THRESHOLD_MET" ? " met" : live ? "" : " off"}">${esc(label)}</span></td>
      <td><button class="spo-view" type="button" data-action="sp-edit" data-type="sup_offer" data-id="${esc(String(o.id))}" aria-label="View ${esc(o.product_name || "offer")}">View</button></td>
    </tr>`;
  }

  function spOffersPage() {
    spEnsure("offers");
    const load = spLoadState("offers");
    const rows = DEV ? spDemoRows("offers") : spRows("offers");
    const add = `<button class="btn spp-new" type="button" data-nl="go" data-to="#/sup-offers/new">${icon("plus", 14)}New Bulk Offer</button>`;
    const count = (k) => rows.filter((o) => spOfferStatus(o) === k).length;
    const tabs = `<div class="spo-tabs" role="tablist" aria-label="Offer status">${SP_OFFER_TABS.map(([k, l]) =>
      `<button class="spo-tab${k === spOfferTab ? " on" : ""}" type="button" role="tab" aria-selected="${k === spOfferTab}" data-action="sp-offer-tab" data-tab="${k}">${l} <small>${count(k)}</small></button>`).join("")}</div>`;
    const shown = rows.filter((o) => spOfferStatus(o) === spOfferTab);
    const tabLabel = SP_OFFER_TABS.find((t) => t[0] === spOfferTab)[1].toLowerCase();
    let body;
    if (load.status === "error") body = `<div class="state-card err" role="alert">${icon("alert", 28)}<h2>We could not load your bulk offers</h2><p>${esc(load.error)}</p><button class="btn pill" type="button" data-action="sp-reload" data-key="offers">Try again</button></div>`;
    else if (!rows.length && load.status !== "ready") body = spSkeleton();
    else if (!rows.length) body = spEmptyCard("sup_offer", "Create Bulk Offer", "Create your first bulk offer.", "market");
    else body = `<div class="spd-card"><div class="spd-scroll"><table><thead><tr><th>Product</th><th>Location</th><th>Reservations</th><th>Farmers</th><th>Time left</th><th>Status</th><th></th></tr></thead>
      <tbody>${shown.length ? shown.map(spBoRow).join("") : `<tr><td colspan="7" class="spd-muted spo-empty">No ${esc(tabLabel)} bulk offers yet. Offers move here when their status changes.</td></tr>`}</tbody></table></div></div>`;
    return `<section class="spd spo">
      <div class="spd-over"><div><h1>Bulk Offers</h1><p class="spd-muted">Launch deals and track group-buying reservations.</p></div>${add}</div>
      ${rows.length ? tabs : ""}
      ${body}
    </section>`;
  }

  const SP_BUSINESS_TYPES = [["FEED", "Feed"], ["CHICKS", "Chicks and hatchery"], ["VACCINES", "Vaccines and medicine"], ["EQUIPMENT", "Equipment"], ["OTHER", "Other"]];

  const SP_SCHEMA = { fields: [
    { name: "business_name", label: "Business name", type: "text", placeholder: "e.g. Agro Feeds Ltd", required: true, max: 150 },
    { name: "business_type", label: "Business type", type: "select", placeholder: "Select business type", required: true, options: SP_BUSINESS_TYPES },
    { name: "business_type_other", label: "Specify business type", type: "text", placeholder: "What type of business is this?", required: true, max: 50, when: (v) => v.business_type === "OTHER" },
    { name: "registration_number", label: "Registration number", type: "text", placeholder: "e.g. RC123456", required: true, max: 50 },
    { name: "tax_id", label: "Tax ID (optional)", type: "text", placeholder: "e.g. TAX789", max: 50 },
    { name: "phone", label: "Business phone (optional)", type: "tel", placeholder: "e.g. +234 801 234 5678", phone: true },
    { name: "website", label: "Website (optional)", type: "text", placeholder: "e.g. agrofeeds.com", max: 200 },
    { name: "address", label: "Business address", type: "text", placeholder: "Street, city and state", required: true, max: 255 },
  ] };
  let spSaving = false;

  function openSupplierOnboardModal(trigger) {
    modalTrigger = trigger || document.activeElement;
    const fieldBox = (f) => (f.name === "address" ? `<div style="grid-column:1/-1">${fieldHTML(f)}</div>` : fieldHTML(f));
    $("#modal-root").innerHTML = `
      <div class="backdrop" id="backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button class="close" type="button" data-close aria-label="Close">${icon("x", 18)}</button>
          <h2 id="modal-title">Apply to be a supplier</h2>
          <p class="sub">Tell us about your business. We review every application before you can start selling.</p>
          <form id="sp-form" novalidate>
            <div class="form-grid" id="form-grid">${SP_SCHEMA.fields.map(fieldBox).join("")}</div>
            <p class="form-error" id="form-error" role="alert"></p>
            <div class="actions"><button class="btn" id="save-btn" type="submit">Submit application</button></div>
          </form>
        </div>
      </div>`;
    document.body.style.overflow = "hidden";
    const form = $("#sp-form"), names = SP_SCHEMA.fields.map((f) => f.name);
    const first = $("#f-business_name"); if (first) first.focus();

    form.addEventListener("change", (e) => {
      if (e.target.name === "business_type") {
        applyWhenVisibility(form, SP_SCHEMA, readValues(form, SP_SCHEMA));
      }
    });
    applyWhenVisibility(form, SP_SCHEMA, {});

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (spSaving) return;
      const v = readValues(form, SP_SCHEMA);
      names.forEach((n) => setError(n, ""));
      $("#form-error").textContent = "";
      const errs = validate(v, SP_SCHEMA);
      if (v.website && !errs.website && /\s/.test(v.website)) errs.website = "Enter a valid website.";
      const bad = names.filter((n) => errs[n]);
      if (bad.length) { bad.forEach((n) => setError(n, errs[n])); $("#f-" + bad[0]).focus(); return; }

      const body = {};
      names.forEach((n) => {
        if (n !== "business_type_other" && v[n] !== "") body[n] = v[n];
      });

      if (body.business_type === "OTHER" && v.business_type_other) {
          body.business_type = v.business_type_other;
      }

      if (body.website && !/^https?:\/\//i.test(body.website)) body.website = "https://" + body.website;

      const btn = $("#save-btn"), errEl = $("#form-error");
      spSaving = true; btn.disabled = true; btn.textContent = "Submitting…";
      try {
        let profile;
        if (DEV) { await delay(500); profile = Object.assign({ id: 1, onboarding_status: "PENDING", rejection_reason: "", is_verified: false }, body); }
        else profile = await AgroAPI.onboardSupplier(body);
        state.supplier.status = "ready";
        state.supplier.profile = profile;
        state.supplier.error = "";
        closeModal();
        toast("Application sent. We will review your business.");
        renderShell();
        renderView();
      } catch (err) {
        const fe = (err && err.fields) || {};
        const named = Object.keys(fe).filter((k) => names.includes(k));
        named.forEach((k) => setError(k, fe[k]));
        if (named.length) $("#f-" + named[0]).focus();
        else errEl.textContent = (err && err.message) || "We could not send your application. Please try again.";
        btn.disabled = false; btn.textContent = "Submit application";
      } finally {
        spSaving = false;
      }
    });
  }