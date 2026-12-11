/* js/views/supplier-offer-new.js - Supplier > Bulk Offers > Create Bulk Offer page (#/sup-offers/new).
   Load it AFTER js/views/supplier-listing-new.js. It reuses helpers from supplier.js (spEnsure, spRows, spLoadState,
   spSkeleton, spReload, spProdArt, spPlace) and the nl-* form styles, so the sidebar, navbar and router are untouched.
   The right-hand preview and the deal economics update live while the supplier types (no re-render, so nothing is lost). */
"use strict";

const boNaira = (n) => "₦" + Math.round(Number(n) || 0).toLocaleString("en-NG");
const boNum = (id) => Number((document.getElementById(id) || {}).value);

function boListings() {
  const rows = DEV && params.has("demo") && !spRows("listings").length
    ? [{ id: 1, product_name: "Layer Mash 25kg", category: "FEED", location: "Lagos", price_per_unit: 9000, base_unit_name: "Bag" },
       { id: 2, product_name: "Newcastle Vaccine (1000 doses)", category: "VET", location: "Ibadan", price_per_unit: 18500, base_unit_name: "Crate" }]
    : spRows("listings");
  return rows;
}

function boSelected() {
  const sel = document.getElementById("bo-listing");
  return sel ? boListings().find((l) => String(l.id) === sel.value) : null;
}

/* The listing's full place, as spPlace in supplier.js gives it: "City, State", plus the country when it is not
   Nigeria ("Accra, Greater Accra, Ghana"). It used to keep only the text after the last comma, so a listing
   outside Nigeria showed "Delivers to Ghana". Returns "" when nothing is known, so the caller can fall back. */
const boPlace = (l) => {
  const p = spPlace(l || {});
  return p === "—" ? "" : String(p);
};
const boUnit = (l) => String((l && l.base_unit_name) || "unit").toLowerCase();

function boTimeLeft(dateStr) {
  if (!dateStr) return "—";
  const end = new Date(dateStr + "T23:59:59");
  const ms = end - Date.now();
  if (isNaN(ms) || ms <= 0) return "Ended";
  const h = Math.floor(ms / 36e5), d = Math.floor(h / 24);
  return d ? `${d}d ${h % 24}h left` : `${h}h left`;
}

function spNewOfferPage() {
  spEnsure("listings");
  const load = spLoadState("listings");
  const lists = boListings();
  if (load.status === "error") {
    return `<div class="state-card err" role="alert">${icon("alert", 28)}<h2>We could not load your listings</h2><p>${esc(load.error)}</p><button class="btn pill" type="button" data-action="sp-reload" data-key="listings">Try again</button></div>`;
  }
  if (!lists.length && load.status !== "ready") return spSkeleton();
  if (!lists.length) {
    return `<div class="state-card">${icon("records", 28)}<h2>Add a listing first</h2><p>A bulk offer discounts one of your listings, so you need at least one listing.</p><button class="btn" type="button" data-nl="go" data-to="#/sup-listings/new">${icon("plus", 14)}New Listing</button></div>`;
  }
  const expiry = new Date(); expiry.setDate(expiry.getDate() + 5);
  const field = (key, label, hint, input) => `<div class="nl-f" data-nl-f="${key}"><label for="${input.id}">${label}</label>${hint ? `<small class="bo-hint">${hint}</small>` : ""}${input.html}<small class="nl-err" role="alert"></small></div>`;
  return `<section class="nl bo">
    <div class="nl-head">
      <div><h1>Create Bulk Offer</h1><p>Add the details below to get started.</p></div>
      <button class="nl-back" type="button" data-nl="go" data-to="#/sup-offers">Back</button>
    </div>
    <div class="bo-grid">
      <div class="nl-card">
        ${field("listing", "Listing", "", { id: "bo-listing", html: `<select id="bo-listing">${lists.map((l) => `<option value="${esc(String(l.id))}">${esc(`${l.product_name || "Product"} · ${boPlace(l)} · ${boNaira(l.price_per_unit)}`)}</option>`).join("")}</select>` })}
        ${field("target", "Target quantity", "How many units must be reserved to complete the deal?", { id: "bo-target", html: `<input id="bo-target" type="number" min="1" step="1" inputmode="numeric" placeholder="e.g. 500">` })}
        ${field("min", "Minimum threshold", "The deal is cancelled if fewer than this are reserved by the deadline.", { id: "bo-min", html: `<input id="bo-min" type="number" min="1" step="1" inputmode="numeric" placeholder="e.g. 100">` })}
        ${field("price", "Discounted price per unit (₦)", "", { id: "bo-price", html: `<input id="bo-price" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00">` })}
        <div class="bo-save" id="bo-save" aria-live="polite" hidden></div>
        ${field("expiry", "Offer closes on", "Farmers can reserve until the end of this day.", { id: "bo-expiry", html: `<input id="bo-expiry" type="date" value="${nlIso(expiry)}">` })}
        ${field("terms", "Terms &amp; conditions (optional)", "", { id: "bo-terms", html: `<textarea id="bo-terms" rows="4" maxlength="1000" placeholder="For example: pay within 48 hours of the offer closing; collect from our depot."></textarea>` })}
        <p class="nl-form-err" id="bo-form-err" role="alert"></p>
        <button class="nl-submit" type="button" data-nl="bo-create">Create Bulk Offer</button>
      </div>
      <aside class="bo-side" aria-label="Live preview">
        <div class="bo-kicker">Live preview &middot; Farmer view</div>
        <div class="bo-prev">
          <div class="bo-art" id="bo-art"></div>
          <div class="bo-prev-body">
            <div class="bo-chips"><span class="bo-chip" id="bo-deliver"></span><span class="bo-chip save" id="bo-chip-save" hidden></span></div>
            <h3 id="bo-name"></h3>
            <div class="bo-price"><b id="bo-p-new">—</b><s id="bo-p-old"></s></div>
            <div class="bo-bar" aria-hidden="true"><i class="bo-fill" style="width:0"></i><i class="bo-mark" id="bo-mark" hidden></i></div>
            <div class="bo-bar-meta"><span id="bo-reserved"></span><span id="bo-left"></span></div>
          </div>
        </div>
        <div class="bo-econ">
          <h3>Deal economics</h3>
          <div id="bo-econ-body"><p class="bo-muted">Enter the target, minimum and price to see what the deal is worth.</p></div>
        </div>
      </aside>
    </div>
  </section>`;
}

/* Repaints the preview and the economics from the current field values. */
function boSync() {
  const sel = document.getElementById("bo-listing");
  if (!sel) return;
  const lists = boListings();
  const idx = lists.findIndex((l) => String(l.id) === sel.value);
  const l = lists[idx] || {};
  const orig = Number(l.price_per_unit) || 0, price = boNum("bo-price"), target = boNum("bo-target"), min = boNum("bo-min");
  const unit = boUnit(l), set = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };

  const art = spProdArt(l, Math.max(idx, 0));
  document.getElementById("bo-art").innerHTML = `<span class="spd-thumb spp-${art.tone}">${art.svg}</span>`;
  set("bo-deliver", `Delivers to ${boPlace(l) || "your area"}`);
  set("bo-name", l.product_name || "Product");

  const haveDiscount = price > 0 && orig > 0 && price < orig;
  const pct = haveDiscount ? Math.round((1 - price / orig) * 100) : 0;
  const chip = document.getElementById("bo-chip-save"), note = document.getElementById("bo-save");
  chip.hidden = !haveDiscount; chip.textContent = `Save ${pct}%`;
  note.hidden = !price;
  note.className = "bo-save" + (price && !haveDiscount ? " warn" : "");
  note.textContent = !price ? "" : haveDiscount ? `${pct}% off · ${boNaira(orig - price)} saved per unit` : `Price must be lower than the listing price (${boNaira(orig)}).`;
  set("bo-p-new", price > 0 ? boNaira(price) : "—");
  set("bo-p-old", orig && price > 0 ? boNaira(orig) : "");

  const mark = document.getElementById("bo-mark");
  mark.hidden = !(target > 0 && min > 0 && min <= target);
  mark.style.left = mark.hidden ? "0" : `${Math.min(100, (min / target) * 100)}%`;
  set("bo-reserved", `0/${target > 0 ? target.toLocaleString("en-NG") : "—"} ${unit}s`);
  set("bo-left", boTimeLeft(document.getElementById("bo-expiry").value));

  const econ = document.getElementById("bo-econ-body");
  if (!(target > 0 && price > 0)) {
    econ.innerHTML = `<p class="bo-muted">Enter the target, minimum and price to see what the deal is worth.</p>`;
    return;
  }
  const row = (a, b) => `<div class="bo-row"><span>${a}</span><b>${b}</b></div>`;
  const farmers = (n) => (orig > price ? row("Farmers save in total", boNaira(n * (orig - price))) : "");
  econ.innerHTML = `<p class="bo-sub">If the target is reached</p>${row(`Units sold`, `${target.toLocaleString("en-NG")} ${unit}s`)}${row("Your revenue", boNaira(target * price))}${farmers(target)}
    ${min > 0 && min <= target ? `<p class="bo-sub">If only the minimum is reached</p>${row("Units sold", `${min.toLocaleString("en-NG")} ${unit}s`)}${row("Your revenue", boNaira(min * price))}<p class="bo-muted">Below ${min.toLocaleString("en-NG")} ${unit}s by the deadline, the offer is cancelled and no one pays.</p>` : ""}`;
}

function boSetError(key, msg) {
  const f = document.querySelector(`[data-nl-f="${key}"]`);
  if (!f) return false;
  f.classList.toggle("bad", !!msg);
  f.querySelector(".nl-err").textContent = msg || "";
  return !!msg;
}

async function boCreate(btn) {
  const l = boSelected() || {};
  const orig = Number(l.price_per_unit) || 0;
  const target = boNum("bo-target"), min = boNum("bo-min"), price = boNum("bo-price");
  const expiry = document.getElementById("bo-expiry").value, today = nlIso(new Date());
  const bad = [
    boSetError("listing", l.id != null ? "" : "Choose a listing."),
    boSetError("target", target > 0 ? "" : "Enter a quantity above 0."),
    boSetError("min", !(min > 0) ? "Enter a quantity above 0." : min > target ? "Minimum cannot be more than the target quantity." : ""),
    boSetError("price", !(price > 0) ? "Enter a price above 0." : orig > 0 && price >= orig ? `Must be lower than the listing price (${boNaira(orig)}).` : ""),
    boSetError("expiry", expiry && expiry > today ? "" : "Choose a date after today."),
  ];
  const formErr = document.getElementById("bo-form-err");
  formErr.textContent = "";
  if (bad.some(Boolean)) return;
  const terms = document.getElementById("bo-terms").value.trim();
  const body = { listing: l.id, target_quantity: String(target), min_threshold: String(min), discounted_price_per_unit: String(price), expiry_date: expiry };
  if (terms) body.terms_and_conditions = terms;
  btn.disabled = true; btn.textContent = "Creating…";
  try {
    if (!DEV) await AgroAPI.createSupplierOffer(body);
    toast(`Bulk offer created: ${l.product_name || "Product"}`);
    spReload("offers");
    location.hash = "#/sup-offers";
  } catch (err) {
    const map = { listing: "listing", target_quantity: "target", min_threshold: "min", discounted_price_per_unit: "price", expiry_date: "expiry", terms_and_conditions: "terms" };
    let shown = false;
    Object.entries((err && err.fields) || {}).forEach(([k, m]) => { if (map[k]) { boSetError(map[k], [].concat(m)[0]); shown = true; } });
    if (!shown) formErr.textContent = (err && err.message) || "We could not create this bulk offer. Please try again.";
    btn.disabled = false; btn.textContent = "Create Bulk Offer";
  }
}

document.addEventListener("click", (e) => {
  const b = e.target.closest('[data-nl="bo-create"]');
  if (b) boCreate(b);
});
document.addEventListener("input", (e) => { if (e.target.closest && e.target.closest(".bo")) boSync(); });
document.addEventListener("change", (e) => { if (e.target.closest && e.target.closest(".bo")) boSync(); });
/* The router paints the page; fill the preview once it is in the DOM. */
window.addEventListener("hashchange", () => setTimeout(boSync, 0));
new MutationObserver(() => { if (document.getElementById("bo-listing") && !document.querySelector("#bo-art span")) boSync(); })
  .observe(document.body, { childList: true, subtree: true });