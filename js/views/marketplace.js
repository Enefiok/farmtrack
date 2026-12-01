/* js/views/marketplace.js - Marketplace page: group buying offers for feed, chicks, vaccines and equipment */
"use strict";

  /* =====================================================================
     MARKETPLACE
     Offers are sample data for now. Replace MARKET_OFFERS with a call to the backend when the
     endpoint exists (for example GET /api/marketplace/offers/). Each offer is one group purchase:
       reserved = units farmers have reserved, paid = units already paid for, total = units in the offer.
     ===================================================================== */
  const MARKET_CATS = [["all", "All offers"], ["feed", "Feed"], ["chicks", "Chicks"], ["vaccines", "Vaccines"], ["equipment", "Equipment"]];
  const MARKET_CAT_ICON = { feed: "feedBag", chicks: "chick", vaccines: "syringe", equipment: "drinker" };
  const MARKET_OFFERS = [
    { id: "o1", cat: "feed", title: "Topfeed Layer Mash", supplier: "Premier Feed Mills", verified: true, price: 18500, unit: "25 kg bag", reserved: 620, paid: 410, total: 1000, location: "Abeokuta, Ogun", closesIn: 3 },
    { id: "o2", cat: "chicks", title: "Day-old ISA Brown Chicks", supplier: "Zartech Hatchery", verified: true, price: 1600, unit: "chick", reserved: 350, paid: 200, total: 500, location: "Ibadan, Oyo", closesIn: 2 },
    { id: "o3", cat: "vaccines", title: "Newcastle Disease Vaccine", supplier: "Kaduna Vet Supplies", verified: true, price: 4500, unit: "100-dose vial", reserved: 60, paid: 35, total: 100, location: "Chikun, Kaduna", closesIn: 5 },
    { id: "o4", cat: "equipment", title: "10-litre Poultry Drinker", supplier: "Ogun Farm Supplies", verified: true, price: 3800, unit: "drinker", reserved: 42, paid: 20, total: 100, location: "Sagamu, Ogun", closesIn: 4 },
  ];

  const mkState = { cat: "all", query: "" };
  const mkDays = (n) => (n === 1 ? "Closes in 1 day" : `Closes in ${n} days`);
  // The naira sign is written out so it shows the same on every device. Amounts here are always Nigerian Naira.
  const mkMoney = (n) => "\u20A6" + new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(n);
  const mkPct = (a, b) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);

  function mkFiltered() {
    const q = mkState.query.trim().toLowerCase();
    return MARKET_OFFERS.filter((o) =>
      (mkState.cat === "all" || o.cat === mkState.cat) &&
      (!q || `${o.title} ${o.supplier} ${o.location} ${o.cat}`.toLowerCase().includes(q)));
  }

  function mkCard(o) {
    const rp = mkPct(o.reserved, o.total), pp = mkPct(o.paid, o.total);
    return `<article class="mk-card">
      <div class="mk-top">
        <span class="mk-ico" aria-hidden="true">${icon(MARKET_CAT_ICON[o.cat], 32)}</span>
        <span class="mk-closes">${icon("clock", 14)}${esc(mkDays(o.closesIn))}</span>
      </div>
      <h3>${esc(o.title)}</h3>
      <div class="mk-supplier"><span>${esc(o.supplier)}</span>${o.verified ? `<span class="mk-verified">${icon("verified", 13)}Verified</span>` : ""}</div>
      <div class="mk-price"><b>${mkMoney(o.price)}</b><span>/ ${esc(o.unit)}</span></div>
      <div class="mk-bar" role="img" aria-label="${o.reserved} of ${o.total} reserved, ${o.paid} paid"><i class="r" style="width:${rp}%"></i><i class="p" style="width:${pp}%"></i></div>
      <div class="mk-counts"><span>${fmtInt(o.reserved)} of ${fmtInt(o.total)} reserved</span><span>${fmtInt(o.paid)} paid</span></div>
      <div class="mk-foot">
        <span class="mk-loc">${icon("pin", 15)}${esc(o.location)}</span>
        <button class="btn" type="button" data-action="view-offer" data-id="${esc(o.id)}">View offer${icon("arrowRight", 15)}</button>
      </div>
    </article>`;
  }

  function mkGridHTML() {
    const list = mkFiltered();
    if (!list.length) return `<div class="mk-empty">${icon("market", 28)}<h2>No offers found</h2><p>Try another word, or choose a different category.</p><button class="btn ghost" type="button" data-action="market-clear">Clear search</button></div>`;
    return list.map(mkCard).join("");
  }

  function marketplaceView() {
    const chips = MARKET_CATS.map(([k, l]) =>
      `<button type="button" class="mk-chip" data-action="market-cat" data-cat="${k}" aria-pressed="${mkState.cat === k}">${esc(l)}</button>`).join("");
    return `<section class="mk">
      <div class="mk-head">
        <p class="mk-eyebrow">Grow your farm</p>
        <h1>Marketplace</h1>
        <p class="mk-sub">Good inputs. Better prices. Buy together with farmers near you.</p>
      </div>
      <label class="mk-search">${icon("search", 18)}<input id="mk-search" type="search" placeholder="Search feed, chicks, vaccines or a location..." aria-label="Search the marketplace" autocomplete="off" value="${esc(mkState.query)}"></label>
      <div class="mk-chips" role="group" aria-label="Category">${chips}</div>
      <div class="mk-meta"><span id="mk-count">${mkCountText()}</span><span>Prices in Nigerian Naira</span></div>
      <div class="mk-grid" id="mk-grid">${mkGridHTML()}</div>
      <p class="mk-note">A reservation is not a payment. A verified payment does not confirm goods were received.</p>
    </section>`;
  }

  function mkCountText() { const n = mkFiltered().length; return `${n} group offer${n === 1 ? "" : "s"}`; }

  // Redraw only the list, so the search box keeps focus while the farmer types.
  function paintMarket() {
    const g = $("#mk-grid"); if (!g) return;
    g.innerHTML = mkGridHTML();
    $("#mk-count").textContent = mkCountText();
    $$(".mk-chip").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cat === mkState.cat)));
  }

  function openOfferModal(id, trigger) {
    const o = MARKET_OFFERS.find((x) => x.id === id); if (!o) return;
    modalTrigger = trigger || document.activeElement;
    const left = Math.max(0, o.total - o.reserved);
    $("#modal-root").innerHTML = `
      <div class="backdrop" id="backdrop">
        <div class="modal mk-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button class="close" type="button" data-close aria-label="Close">${icon("x", 18)}</button>
          <div class="mk-top"><span class="mk-ico" aria-hidden="true">${icon(MARKET_CAT_ICON[o.cat], 32)}</span><span class="mk-closes">${icon("clock", 14)}${esc(mkDays(o.closesIn))}</span></div>
          <h2 id="modal-title">${esc(o.title)}</h2>
          <p class="sub">${esc(o.supplier)}${o.verified ? ` <span class="mk-verified">${icon("verified", 13)}Verified</span>` : ""}</p>
          <dl class="mk-detail">
            <div><dt>Price</dt><dd>${mkMoney(o.price)} / ${esc(o.unit)}</dd></div>
            <div><dt>Pickup location</dt><dd>${esc(o.location)}</dd></div>
            <div><dt>Reserved</dt><dd>${fmtInt(o.reserved)} of ${fmtInt(o.total)}</dd></div>
            <div><dt>Paid</dt><dd>${fmtInt(o.paid)}</dd></div>
            <div><dt>Still available</dt><dd>${fmtInt(left)}</dd></div>
          </dl>
          <p class="mk-note">A reservation is not a payment. A verified payment does not confirm goods were received.</p>
          <div class="actions"><button class="btn ghost" type="button" data-close>Close</button></div>
        </div>
      </div>`;
    document.body.style.overflow = "hidden";
    const c = $(".modal .close"); if (c) c.focus();
  }