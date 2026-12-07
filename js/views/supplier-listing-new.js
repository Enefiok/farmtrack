/* js/views/supplier-listing-new.js - Supplier > Listings > New Listing page (#/sup-listings/new).
   Load it AFTER js/views/supplier.js. It reuses helpers from that file (spEnsure, spRows, spLoadState,
   spProdArt, spSkeleton, spReload), so the sidebar, navbar and router are untouched. */
"use strict";

const nlPad = (n) => String(n).padStart(2, "0");
const nlIso = (d) => `${d.getFullYear()}-${nlPad(d.getMonth() + 1)}-${nlPad(d.getDate())}`;
const NL_STATES = ["Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT Abuja", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara"];

function nlProducts() {
  const rows = DEV && params.has("demo") && !spRows("products").length
    ? [{ id: 1, name: "Layer Mash 25kg", category: "FEED", base_unit_name: "Bag" }, { id: 2, name: "Newcastle Vaccine (1000 doses)", category: "VET", base_unit_name: "Crate" }]
    : spRows("products");
  return rows.filter((p) => p.is_active !== false);
}

function spNewListingPage() {
  spEnsure("products");
  const load = spLoadState("products");
  const prods = nlProducts();
  if (load.status === "error") {
    return `<div class="state-card err" role="alert">${icon("alert", 28)}<h2>We could not load your products</h2><p>${esc(load.error)}</p><button class="btn pill" type="button" data-action="sp-reload" data-key="products">Try again</button></div>`;
  }
  if (!prods.length && load.status !== "ready") return spSkeleton();
  if (!prods.length) {
    return `<div class="state-card">${icon("records", 28)}<h2>Add a product first</h2><p>A listing sets the price and stock for one of your products.</p><button class="btn" type="button" data-action="sp-add" data-type="sup_product">${icon("plus", 14)}New Product</button></div>`;
  }
  const from = new Date(), until = new Date();
  until.setDate(until.getDate() + 14);
  const field = (key, label, input, labelId) => `<div class="nl-f" data-nl-f="${key}"><label for="${input.id}"${labelId ? ` id="${labelId}"` : ""}>${label}</label>${input.html}<small class="nl-err" role="alert"></small></div>`;
  return `<section class="nl">
    <div class="nl-head">
      <div><h1>New Listing</h1><p>Add the details below to get started.</p></div>
      <button class="nl-back" type="button" data-nl="go" data-to="#/sup-listings">Back</button>
    </div>
    <div class="nl-card">
      <div class="nl-note">One product can have several listings, for example Layer Mash in Lagos at ₦9,000 and in Abuja at ₦9,500.</div>
      ${field("product", "Product", { id: "nl-prod", html: `<select id="nl-prod">${prods.map((p) => `<option value="${esc(String(p.id))}">${esc(p.name)}</option>`).join("")}</select>` })}
      <div class="nl-thumb" id="nl-thumb"></div>
      <div class="nl-grid">
        ${field("price", "Price per unit (₦)", { id: "nl-price", html: `<input id="nl-price" type="number" min="0" step="0.01" inputmode="decimal">` })}
        ${field("stock", "Stock quantity (Bags)", { id: "nl-stock", html: `<input id="nl-stock" type="number" min="0" step="1" inputmode="numeric">` }, "nl-stock-label")}
        ${field("state", "Delivery state", { id: "nl-state", html: `<select id="nl-state">${NL_STATES.map((s) => `<option${s === "Lagos" ? " selected" : ""}>${s}</option>`).join("")}</select>` })}
        ${field("city", "City", { id: "nl-city", html: `<input id="nl-city" type="text" autocomplete="address-level2" maxlength="100">` })}
        ${field("from", "Available from", { id: "nl-from", html: `<input id="nl-from" type="date" value="${nlIso(from)}">` })}
        ${field("until", "Available until", { id: "nl-until", html: `<input id="nl-until" type="date" value="${nlIso(until)}">` })}
      </div>
      <p class="nl-form-err" id="nl-form-err" role="alert"></p>
      <button class="nl-submit" type="button" data-nl="create">Create Listing</button>
    </div>
  </section>`;
}

/* Updates the unit label and the little product picture when the product changes (and on first paint). */
function nlSyncProduct() {
  const sel = document.getElementById("nl-prod");
  if (!sel) return;
  const prods = nlProducts();
  const i = prods.findIndex((p) => String(p.id) === sel.value);
  const p = prods[i] || {};
  const unit = p.base_unit_name ? `${p.base_unit_name}s` : "units";
  document.getElementById("nl-stock-label").textContent = `Stock quantity (${unit})`;
  const art = spProdArt(p, Math.max(i, 0));
  document.getElementById("nl-thumb").innerHTML = `<span class="spd-thumb spp-${art.tone}">${art.svg}</span>`;
}

function nlSetError(key, msg) {
  const f = document.querySelector(`[data-nl-f="${key}"]`);
  if (!f) return false;
  f.classList.toggle("bad", !!msg);
  f.querySelector(".nl-err").textContent = msg || "";
  return !!msg;
}

async function nlCreate(btn) {
  const v = (id) => document.getElementById(id).value;
  const price = Number(v("nl-price")), stock = Number(v("nl-stock"));
  const bad = [
    nlSetError("price", price > 0 ? "" : "Enter a price above 0."),
    nlSetError("stock", stock > 0 && Number.isInteger(stock) ? "" : "Enter a whole number above 0."),
    nlSetError("city", v("nl-city").trim() ? "" : "Enter the delivery city."),
    nlSetError("from", v("nl-from") ? "" : "Choose a start date."),
    nlSetError("until", v("nl-until") && v("nl-until") > v("nl-from") ? "" : "Choose a date after the start date."),
  ];
  const formErr = document.getElementById("nl-form-err");
  formErr.textContent = "";
  if (bad.some(Boolean)) return;
  const prod = nlProducts().find((p) => String(p.id) === v("nl-prod"));
  const city = v("nl-city").trim(), state_ = v("nl-state");
  const body = { product: prod ? prod.id : Number(v("nl-prod")), price_per_unit: String(price), stock_quantity: String(stock), location: `${city}, ${state_}`, available_from: v("nl-from"), available_until: v("nl-until") };
  btn.disabled = true; btn.textContent = "Creating…";
  try {
    if (!DEV) await AgroAPI.createSupplierListing(body);
    toast(`Listing created: ${prod ? prod.name : "Product"} in ${city}, ${state_}`);
    spReload("listings");
    location.hash = "#/sup-listings";
  } catch (err) {
    const map = { product: "product", price_per_unit: "price", stock_quantity: "stock", location: "city", available_from: "from", available_until: "until" };
    let shown = false;
    Object.entries((err && err.fields) || {}).forEach(([k, m]) => { if (map[k]) { nlSetError(map[k], [].concat(m)[0]); shown = true; } });
    if (!shown) formErr.textContent = (err && err.message) || "We could not create this listing. Please try again.";
    btn.disabled = false; btn.textContent = "Create Listing";
  }
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-nl]");
  if (!b) return;
  if (b.dataset.nl === "go") location.hash = b.dataset.to;
  else if (b.dataset.nl === "create") nlCreate(b);
});
document.addEventListener("change", (e) => { if (e.target.id === "nl-prod") nlSyncProduct(); });
/* The router re-renders the page; fill the unit label and picture once it is in the DOM. */
window.addEventListener("hashchange", () => setTimeout(nlSyncProduct, 0));
new MutationObserver(() => { if (document.getElementById("nl-prod") && !document.querySelector("#nl-thumb span")) nlSyncProduct(); })
  .observe(document.body, { childList: true, subtree: true });