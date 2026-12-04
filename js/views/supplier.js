/* js/views/supplier.js - the "My Supplier Business" workspace.
   Data comes from GET /api/suppliers/profile/ (AgroAPI.getSupplierProfile). The profile has onboarding_status
   (PENDING, APPROVED, REJECTED) and is_verified (boolean). With ?demo=1 a sample approved, verified supplier is shown instead.
   Products, Listings and Bulk Offers use the /api/marketplace/supplier/ endpoints through AgroAPI. */
"use strict";

  const spTypeLabel = (t) => String(t || "").toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  const spProfile = () => state.supplier.profile;
  const spVerified = () => !!(spProfile() && spProfile().is_verified);
  const spName = () => (spProfile() && spProfile().business_name) || "Supplier business";

  // One short status line, used under the business name in the sidebar.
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
  // The line under "My Supplier Business" in the workspace menu.
  function spMenuSub() {
    const p = spProfile();
    if (state.supplier.status === "ready" && !p) return "Set up your business";
    return p ? `${p.business_name} · ${spSubline()}` : spSubline();
  }

  // Redraw the supplier screen, but only if the user is still on it.
  function spRefresh() {
    if (state.workspace === "supplier" && state.status === "ready") renderView();
  }

  // Units are only needed by the Add Product form. They load lazily and NEVER block the page.
  // If the call is slow or fails, the dropdown just shows "Loading units…" and the modal still opens.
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
      // FIX: Update properties instead of replacing the object, so spLoad's identity check still works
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

  function spDashboard(p) {
    const tile = (page, ico, title, text) => `<a class="sp-tile" href="#/${page}">${icon(ico, 22)}<b>${esc(title)}</b><span>${esc(text)}</span></a>`;
    return `<section class="sp">
      <div class="mk-head"><p class="mk-eyebrow">My Supplier Business</p><h1>${esc(p.business_name)}</h1>
        <p class="mk-sub">${spBadge()}${p.business_type ? ` <span class="sp-type">${esc(spTypeLabel(p.business_type))}</span>` : ""}</p></div>
      ${spBanner(p)}
      <div class="sp-tiles">
        ${tile("sup-products", "inventory", "Products", "What you sell")}
        ${tile("sup-listings", "records", "Listings", "Price and stock")}
        ${tile("sup-offers", "market", "Bulk Offers", "Group-buying deals")}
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
    if (page === "sup-products") return spProductsPage();
    if (page === "sup-listings") return spListingsPage();
    if (page === "sup-offers") return spOffersPage();
    return comingSoon(title);
  }

  /* =====================================================================
     SUPPLIER DATA: Products, Listings, Bulk Offers
     Rows are kept on state.supplier (products / listings / offers) so the form dropdowns in schemas.js can read them.
     ===================================================================== */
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

  // Load status for one list: "idle", "loading", "ready" or "error".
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
      if (request !== load.request) return; // a newer request replaced this one
      s[key] = rows || [];
      load.status = "ready";
    } catch (err) {
      if (request !== load.request) return;
      load.status = "error";
      load.error = (err && err.message) || "Please try again.";
    }
    // FIX: Always refresh, don't check object identity (loadSupplier was replacing state.supplier)
    spRefresh();
  }

  // Called while drawing a page. Only an "idle" list is fetched, so a redraw never starts another request.
  function spEnsure(...keys) {
    keys.forEach((key) => {
      const load = spLoadState(key);
      if (load.status !== "idle") return;
      load.status = "loading";
      setTimeout(() => spLoad(key), 0);
    });
  }

  // Await a dependency list (used by the modal dropdowns) without firing a duplicate request.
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

  /* ----- Add, edit, save, delete ----- */
  let spEditingId = null;

  // Open the right modal, preloading only the data its dropdowns need (so the page never queues 4 calls).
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

  // Called by the form's save handler. Creates a new record, or updates the one being edited.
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
    if (!confirm(`Delete this ${api.noun}?`)) return;
    try {
      await api.remove(id);
      toast(`${spTypeLabel(api.noun)} deleted.`);
      spReload(key);
    } catch (err) {
      toast((err && err.message) || `Could not delete this ${api.noun}.`);
    }
  }

  /* ----- Shared page layout ----- */
  // Empty state is a real message box with the Add button INSIDE it (matches the farm Records page).
  function spEmptyCard(type, addLabel, emptyText) {
    return `<div class="state-card">
      ${icon("inventory", 28)}
      <h2>No ${esc(addLabel.replace("Add ", "").replace("Create ", "").toLowerCase())} yet</h2>
      <p>${esc(emptyText)}</p>
      <button class="btn" type="button" data-action="sp-add" data-type="${type}">${icon("plus", 14)}${esc(addLabel)}</button>
    </div>`;
  }

  function spListPage({ key, title, sub, addLabel, empty, columns }) {
    const type = SP_RESOURCES[key].type, load = spLoadState(key), rows = spRows(key);
    const button = (action, id, label) => `<button class="btn ghost" type="button" data-action="${action}" data-type="${type}" data-id="${esc(String(id))}">${label}</button>`;

    let body;
    if (load.status === "error") {
      body = `<div class="state-card err" role="alert">${icon("alert", 28)}<h2>We could not load your ${esc(title.toLowerCase())}</h2><p>${esc(load.error)}</p><button class="btn pill" type="button" data-action="sp-reload" data-key="${key}">Try again</button></div>`;
    } else if (!rows.length && load.status !== "ready") {
      body = spSkeleton();
    } else if (!rows.length) {
      body = spEmptyCard(type, addLabel, empty);
    } else {
      body = `<div class="table-wrap"><table>
        <thead><tr>${columns.map((c) => `<th${c.num ? ' class="num"' : ""}>${esc(c.label)}</th>`).join("")}<th class="num">Actions</th></tr></thead>
        <tbody>${rows.map((r) => `<tr>
          ${columns.map((c) => `<td${c.num ? ' class="num"' : ""}>${esc(String(c.value(r)))}</td>`).join("")}
          <td class="num">${button("sp-edit", r.id, icon("edit", 15))}${button("sp-delete", r.id, icon("trash", 15))}</td>
        </tr>`).join("")}</tbody>
      </table></div>`;
    }

    // The top toolbar Add button is hidden when the empty card already shows one inside the box.
    const toolbar = rows.length || load.status === "error"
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

  function spProductsPage() {
    spEnsure("products");
    return spListPage({
      key: "products", title: "Products", sub: "Define the products you want to sell",
      addLabel: "Add Product", empty: "Add your first product to start selling.",
      columns: [
        { label: "Product Name", value: (p) => spText(p.name) },
        { label: "Category", value: (p) => spText(spTypeLabel(p.category)) },
        { label: "Base Unit", value: (p) => spText(p.base_unit_name) },
        { label: "Created", value: (p) => spDate(p.created_at) },
      ],
    });
  }

  // Only fetch the page's own list now. The "Product" dropdown data loads lazily when the modal opens.
  function spListingsPage() {
    spEnsure("listings");
    return spListPage({
      key: "listings", title: "Listings", sub: "Set price, stock, and availability for your products",
      addLabel: "Add Listing", empty: "Create your first listing.",
      columns: [
        { label: "Product", value: (l) => spText(l.product_name) },
        { label: "Price", num: true, value: (l) => spMoney(l.price_per_unit) },
        { label: "Stock", num: true, value: (l) => spText(l.stock_quantity) },
        { label: "Location", value: (l) => spText(l.location) },
        { label: "Available", value: (l) => `${spDate(l.available_from)} to ${spDate(l.available_until)}` },
      ],
    });
  }

  function spOffersPage() {
    spEnsure("offers");
    return spListPage({
      key: "offers", title: "Bulk Offers", sub: "Offer discounts for bulk purchases",
      addLabel: "Create Bulk Offer", empty: "Create your first bulk offer.",
      columns: [
        { label: "Product", value: (o) => spText(o.product_name) },
        { label: "Target Qty", num: true, value: (o) => spText(o.target_quantity) },
        { label: "Min Threshold", num: true, value: (o) => spText(o.min_threshold) },
        { label: "Discounted Price", num: true, value: (o) => spMoney(o.discounted_price_per_unit) },
        { label: "Original Price", num: true, value: (o) => spMoney(o.original_price) },
        { label: "Expiry", value: (o) => spDate(o.expiry_date) },
        { label: "Status", value: (o) => spTypeLabel(o.status || "OPEN") },
      ],
    });
  }

  /* =====================================================================
     SUPPLIER ONBOARDING: POST /api/suppliers/onboard/
     The business types below are what the form offers. If the backend uses different codes, change them here only.
     ===================================================================== */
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
        // FIX: Update properties instead of replacing the object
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