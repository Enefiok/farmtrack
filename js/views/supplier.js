/* js/views/supplier.js - the "My Supplier Business" workspace.
   Data comes from GET /api/suppliers/profile/ (AgroAPI.getSupplierProfile). The profile has onboarding_status
   (PENDING, APPROVED, REJECTED) and is_verified (boolean). With ?demo=1 a sample approved, verified supplier is shown instead.
   Products, Listings and Bulk Offers are placeholders until their screens are built. */
"use strict";

  const spTypeLabel = (t) => String(t || "").toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  const spProfile = () => state.supplier.profile;
  const spVerified = () => !!(spProfile() && spProfile().is_verified);
  const spName = () => (spProfile() && spProfile().business_name) || "Supplier business";

  // One short status line, used under the business name in the sidebar.
  function spSubline() {
    const s = state.supplier, p = s.profile;
    if (s.status === "idle" || s.status === "loading") return "Checking\u2026";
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
    return p ? `${p.business_name} \u00b7 ${spSubline()}` : spSubline();
  }

  async function loadSupplier() {
    const s = state.supplier;
    if (s.status === "loading") return;
    s.status = "loading"; s.error = "";
    renderShell();
    if (state.workspace === "supplier" && state.status === "ready") renderView();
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
    if (state.workspace === "supplier" && state.status === "ready") renderView();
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
    return comingSoon(title);
  }

  /* =====================================================================
     SUPPLIER ONBOARDING: POST /api/suppliers/onboard/
     The business types below are what the form offers. If the backend uses different codes, change them here only.
     ===================================================================== */
  const SP_BUSINESS_TYPES = [["FEED", "Feed"], ["CHICKS", "Chicks and hatchery"], ["VACCINES", "Vaccines and medicine"], ["EQUIPMENT", "Equipment"], ["OTHER", "Other"]];
  const SP_SCHEMA = { fields: [
    { name: "business_name", label: "Business name", type: "text", placeholder: "e.g. Agro Feeds Ltd", required: true, max: 150 },
    { name: "business_type", label: "Business type", type: "select", placeholder: "Select business type", required: true, options: SP_BUSINESS_TYPES },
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

      // Empty optional fields are left out. A website typed without http(s):// gets https:// added.
      const body = {};
      names.forEach((n) => { if (v[n] !== "") body[n] = v[n]; });
      if (body.website && !/^https?:\/\//i.test(body.website)) body.website = "https://" + body.website;

      const btn = $("#save-btn"), errEl = $("#form-error");
      spSaving = true; btn.disabled = true; btn.textContent = "Submitting\u2026";
      try {
        let profile;
        if (DEV) { await delay(500); profile = Object.assign({ id: 1, onboarding_status: "PENDING", rejection_reason: "", is_verified: false }, body); }
        else profile = await AgroAPI.onboardSupplier(body);
        state.supplier = { status: "ready", profile: profile, error: "" };
        closeModal();
        toast("Application sent. We will review your business.");
        renderShell();
        renderView();
      } catch (err) {
        // A server message about one field goes under that field; anything else goes above the button.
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