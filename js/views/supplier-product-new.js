/* js/views/supplier-product-new.js - Supplier > Products > New Product page (#/sup-products/new).
   Load it AFTER js/views/supplier-listing-new.js. It reuses spLoadUnits, spReload, spSkeleton and the nl-* page styles,
   so the sidebar, navbar and router are untouched. */
"use strict";

const NP_MAX_FILES = 1, NP_MAX_MB = 5; // the backend takes one image per product
let npFiles = [];
let npSaving = false;

function npUnits() {
  const rows = (state.lookups && state.lookups.units) || [];
  if (rows.length) return rows.map((u) => [u.id, u.name]);
  return DEV ? ["Bag", "Crate", "Kg", "Litre", "Set", "Dose"].map((n) => [n, n]) : [];
}

function spNewProductPage() {
  npFiles = [];
  setTimeout(npLoadUnits, 0);
  const field = (key, label, html, id) => `<div class="nl-f" data-np-f="${key}"><label for="${id}">${label}</label>${html}<small class="nl-err" role="alert"></small></div>`;
  return `<section class="nl np">
    <div class="nl-head">
      <div><h1>New Product</h1><p>Add the details below to get started.</p></div>
      <button class="nl-back" type="button" data-nl="go" data-to="#/sup-products">Back</button>
    </div>
    <div class="nl-card">
      <div class="nl-note">A product is the item itself. You’ll set the price, stock and delivery location when you create a Listing.</div>
      ${field("name", "Product name", `<input id="np-name" type="text" maxlength="255" autocomplete="off">`, "np-name")}
      ${field("category", "Category", `<select id="np-cat">${SP_PROD_CATS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>`, "np-cat")}
      <div class="nl-f" data-np-f="custom_category" id="np-custom-cat-field" style="display:none">
        <label for="np-custom-cat">Specify category</label>
        <input id="np-custom-cat" type="text" maxlength="50" placeholder="What type of product is this?" autocomplete="off">
        <small class="nl-err" role="alert"></small>
      </div>
      ${field("description", "Description", `<textarea id="np-desc" rows="4"></textarea>`, "np-desc")}
      ${field("base_unit", "Base unit", `<select id="np-unit"><option value="">Loading units…</option></select>`, "np-unit")}
      <div class="np-drop" id="np-drop">
        <label for="np-files">Choose or drop an image</label>
        <input id="np-files" type="file" accept="image/*">
        <small class="np-hint">One image, up to ${NP_MAX_MB}MB. Optional.</small>
        <small class="nl-err" id="np-file-err" role="alert"></small>
        <div class="np-previews" id="np-previews"></div>
      </div>
      <p class="nl-form-err" id="np-form-err" role="alert"></p>
      <button class="nl-submit" type="button" id="np-submit" data-np="create">Create Product</button>
    </div>
  </section>`;
}

/* Fills the unit list once units are loaded, without re-rendering (so nothing typed is lost). */
async function npLoadUnits() {
  const sel = document.getElementById("np-unit");
  if (!sel) return;
  if (!DEV) await spLoadUnits();
  const again = document.getElementById("np-unit");
  if (!again) return;
  const units = npUnits();
  again.innerHTML = units.length
    ? units.map(([v, n]) => `<option value="${esc(String(v))}">${esc(String(n))}</option>`).join("")
    : `<option value="">No units available</option>`;
}

function npSetError(key, msg) {
  const f = document.querySelector(`[data-np-f="${key}"]`);
  if (!f) return false;
  f.classList.toggle("bad", !!msg);
  f.querySelector(".nl-err").textContent = msg || "";
  return !!msg;
}

function npPaintPreviews() {
  const box = document.getElementById("np-previews");
  if (!box) return;
  box.innerHTML = npFiles.map((f, i) => `<figure class="np-prev"><img alt="" src="${URL.createObjectURL(f)}"><button type="button" data-np="rm" data-i="${i}" aria-label="Remove ${esc(f.name)}">&times;</button></figure>`).join("");
}

function npAddFiles(list) {
  const err = document.getElementById("np-file-err");
  let msg = "";
  Array.from(list).forEach((f) => {
    if (!/^image\//.test(f.type)) { msg = "Only image files are allowed."; return; }
    if (f.size > NP_MAX_MB * 1048576) { msg = `Each image must be under ${NP_MAX_MB}MB.`; return; }
    if (NP_MAX_FILES === 1) npFiles = []; // choosing another image replaces the first
    else if (npFiles.length >= NP_MAX_FILES) { msg = `You can add up to ${NP_MAX_FILES} images.`; return; }
    npFiles.push(f);
  });
  if (err) err.textContent = msg;
  npPaintPreviews();
}

async function npCreate(btn) {
  if (npSaving) return;
  const v = (id) => document.getElementById(id).value;
  const name = v("np-name").trim();
  const isOther = v("np-cat") === "OTHER";
  const customCat = v("np-custom-cat").trim();
  const bad = [
    npSetError("name", name ? "" : "Enter the product name."),
    npSetError("base_unit", v("np-unit") ? "" : "Choose a base unit."),
    npSetError("custom_category", !isOther || customCat ? "" : "Specify the category."),
  ];
  const formErr = document.getElementById("np-form-err");
  formErr.textContent = "";
  if (bad.some(Boolean)) return;
  const unitId = v("np-unit");
  // The backend category list is fixed (FEED, VET, EQUIPMENT, OTHER), so "Others" is still sent as OTHER.
  // The name the supplier typed is kept at the start of the description so it is not lost.
  // If your backend has a custom-category field, send customCat there instead.
  let description = v("np-desc").trim();
  if (isOther && customCat) description = description ? `Type: ${customCat}\n${description}` : `Type: ${customCat}`;
  const body = { name, category: v("np-cat"), description, base_unit: /^\d+$/.test(unitId) ? Number(unitId) : unitId };
  npSaving = true; btn.disabled = true; btn.textContent = "Creating…";
  try {
    if (!DEV) await AgroAPI.createSupplierProduct(body, npFiles);
    toast(`Product created: ${name}`);
    spReload("products");
    location.hash = "#/sup-products";
  } catch (err) {
    const shown = [];
    Object.entries((err && err.fields) || {}).forEach(([k, m]) => { if (["name", "category", "description", "base_unit"].includes(k) && npSetError(k, [].concat(m)[0])) shown.push(k); });
    if (!shown.length) formErr.textContent = (err && err.message) || "We could not create this product. Please try again.";
    btn.disabled = false; btn.textContent = "Create Product";
  } finally {
    npSaving = false;
  }
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-np]");
  if (!b) return;
  if (b.dataset.np === "create") npCreate(b);
  else if (b.dataset.np === "rm") { npFiles.splice(Number(b.dataset.i), 1); npPaintPreviews(); }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "np-files") { npAddFiles(e.target.files); e.target.value = ""; }
  // Show the "Specify category" box only when Others is chosen.
  if (e.target.id === "np-cat") {
    const box = document.getElementById("np-custom-cat-field");
    if (box) box.style.display = e.target.value === "OTHER" ? "" : "none";
    if (e.target.value !== "OTHER") npSetError("custom_category", "");
  }
});
["dragover", "dragenter"].forEach((t) => document.addEventListener(t, (e) => { const d = e.target.closest && e.target.closest("#np-drop"); if (d) { e.preventDefault(); d.classList.add("over"); } }));
["dragleave", "drop"].forEach((t) => document.addEventListener(t, (e) => {
  const d = e.target.closest && e.target.closest("#np-drop");
  if (!d) return;
  e.preventDefault(); d.classList.remove("over");
  if (t === "drop" && e.dataTransfer) npAddFiles(e.dataTransfer.files);
}));