/* js/views/credit.js - Credit Profile page. Shows how complete the farm's evidence is. It is not a credit score. */
"use strict";

  /* Sample data for now. Replace with a call to the backend when the endpoint exists.
     status is one of: verified, self, missing. completePct is the share of evidence recorded (0 to 100). */
  const CREDIT_EVIDENCE = [
    { label: "Operating history", icon: "clock", status: "verified" },
    { label: "Production", icon: "egg", status: "self" },
    { label: "Sales", icon: "cart", status: "self" },
    { label: "Expenses", icon: "wallet", status: "self" },
    { label: "Bank evidence", icon: "bank", status: "missing" },
    { label: "Repayment history", icon: "verified", status: "missing" },
  ];
  const CREDIT_COMPLETE_PCT = 40;
  const CREDIT_STATUS = { verified: ["Verified", "verified"], self: ["Self-reported", "self"], missing: ["Missing", "missing"] };

  function creditRing(pct) {
    const r = 70, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
    return `<div class="cr-ring" role="img" aria-label="${pct} percent complete">
      <svg viewBox="0 0 180 180" aria-hidden="true"><circle class="t" cx="90" cy="90" r="${r}"/><circle class="v" cx="90" cy="90" r="${r}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/></svg>
      <div><b>${pct}%</b><span>complete</span></div>
    </div>`;
  }

  function creditRow(e) {
    const [label, cls] = CREDIT_STATUS[e.status];
    return `<li><span class="cr-ico" aria-hidden="true">${icon(e.icon, 20)}</span><span class="cr-name">${esc(e.label)}</span><span class="cr-badge ${cls}">${e.status === "verified" ? icon("verified", 14) : ""}${esc(label)}</span></li>`;
  }

  function creditView() {
    return `<section class="cr">
      <div class="cr-head">
        <p class="cr-eyebrow">Grow your farm</p>
        <h1>Credit Profile</h1>
        <p class="cr-sub">Your farm records, brought together. Always yours to share.</p>
      </div>
      <div class="cr-notice" role="note">${icon("help", 20)}<p><b>Credit score not yet available</b> \u2014 this profile is evidence you can choose to share with a lender. It is not a loan approval or a guarantee of credit.</p></div>
      <div class="cr-grid">
        <div class="cr-card cr-side">
          ${creditRing(CREDIT_COMPLETE_PCT)}
          <h2>Every record adds up.</h2>
          <p>Keep recording your farm activity to build more complete evidence. Completeness is not a credit score.</p>
          <button class="btn ghost" type="button" data-action="credit-records">Add farm records${icon("arrowRight", 16)}</button>
        </div>
        <div class="cr-card cr-list">
          <h2>Your farm evidence</h2>
          <ul>${CREDIT_EVIDENCE.map(creditRow).join("")}</ul>
        </div>
      </div>
    </section>`;
  }