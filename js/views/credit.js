/* js/views/credit.js - Credit Profile page. Shows how complete the farm's evidence is. It is not a credit score.
   Data comes from GET /api/farms/{farm}/credit/ -> { score, completeness_percentage, evidence: [{ category, status }] }.
   status from the server is "Verified", "Self-reported" or "Missing". In ?demo=1 / ?dev=1 mode sample data is shown instead. */
"use strict";

  const CREDIT_STATUS = { verified: ["Verified", "verified"], self: ["Self-reported", "self"], missing: ["Missing", "missing"] };
  // Sample data for demo mode, in the same shape the server sends.
  const CREDIT_DEMO = {
    score: null, completeness_percentage: 40,
    evidence: [
      { category: "Operating history", status: "Verified" },
      { category: "Production", status: "Self-reported" },
      { category: "Sales", status: "Self-reported" },
      { category: "Expenses", status: "Self-reported" },
      { category: "Bank evidence", status: "Missing" },
      { category: "Repayment history", status: "Missing" },
    ],
  };
  const crState = { status: "idle", farmId: null, data: null, error: "", errStatus: 0 };

  // "Self-reported" -> "self", "Verified" -> "verified", anything unknown -> "missing"
  function creditStatusKey(s) {
    const v = String(s || "").toLowerCase();
    return v.indexOf("verif") === 0 ? "verified" : v.indexOf("self") === 0 ? "self" : "missing";
  }
  // The server sends only a category name, so pick the icon from its words.
  function creditIcon(cat) {
    const c = String(cat || "").toLowerCase();
    return /operat|histor/.test(c) && !/repay/.test(c) ? "clock"
      : /repay/.test(c) ? "verified"
      : /product/.test(c) ? "egg"
      : /sale/.test(c) ? "cart"
      : /bank/.test(c) ? "bank"
      : /expens/.test(c) ? "wallet" : "records";
  }

  async function loadCredit() {
    if (crState.status === "loading") return;
    const farmId = state.farmId;
    if (crState.farmId !== farmId) { crState.data = null; crState.farmId = farmId; }
    if (!crState.data) { crState.status = "loading"; paintCredit(); }
    try {
      crState.data = DEV ? (await delay(300), CREDIT_DEMO) : await AgroAPI.getCreditProfile(farmId);
      crState.status = "ready"; crState.error = ""; crState.errStatus = 0;
    } catch (err) {
      crState.status = "error"; crState.errStatus = (err && err.status) || 0;
      crState.error = crState.errStatus === 403
        ? "You do not have access to the credit profile on this farm. Ask the farm owner."
        : (err && err.message) || "We could not load your credit profile.";
    }
    if (farmId !== state.farmId) return;
    paintCredit();
  }

  function paintCredit() {
    const b = $("#cr-body"); if (!b) return;
    b.innerHTML = creditBodyHTML();
    b.setAttribute("aria-busy", String(crState.status === "loading"));
  }

  function creditRing(pct) {
    const r = 70, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
    return `<div class="cr-ring" role="img" aria-label="${pct} percent complete">
      <svg viewBox="0 0 180 180" aria-hidden="true"><circle class="t" cx="90" cy="90" r="${r}"/><circle class="v" cx="90" cy="90" r="${r}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/></svg>
      <div><b>${pct}%</b><span>complete</span></div>
    </div>`;
  }

  function creditRow(e) {
    const key = creditStatusKey(e.status);
    const [label, cls] = CREDIT_STATUS[key];
    return `<li><span class="cr-ico" aria-hidden="true">${icon(creditIcon(e.category), 20)}</span><span class="cr-name">${esc(e.category)}</span><span class="cr-badge ${cls}">${key === "verified" ? icon("verified", 14) : ""}${esc(label)}</span></li>`;
  }

  function creditBodyHTML() {
    if (crState.status === "loading" || crState.status === "idle") return loadingView();
    if (crState.status === "error") {
      return `<div class="state-card err" role="alert">${icon("alert", 28)}<h2>We could not load your credit profile</h2><p>${esc(crState.error)}</p>${crState.errStatus === 403 ? "" : `<button class="btn pill" type="button" data-action="credit-retry">Try again</button>`}</div>`;
    }
    const d = crState.data || {};
    const pct = Math.max(0, Math.min(100, Math.round(num(d.completeness_percentage))));
    const rows = Array.isArray(d.evidence) ? d.evidence : [];
    const notice = d.score == null
      ? `<b>Credit score not yet available</b> \u2014 this profile is evidence you can choose to share with a lender. It is not a loan approval or a guarantee of credit.`
      : `<b>Credit score: ${esc(d.score)}</b> \u2014 this profile is evidence you can choose to share with a lender. It is not a loan approval or a guarantee of credit.`;
    return `<div class="cr-notice" role="note">${icon("help", 20)}<p>${notice}</p></div>
      <div class="cr-grid">
        <div class="cr-card cr-side">
          ${creditRing(pct)}
          <h2>Every record adds up.</h2>
          <p>Keep recording your farm activity to build more complete evidence. Completeness is not a credit score.</p>
          <button class="btn ghost" type="button" data-action="credit-records">Add farm records${icon("arrowRight", 16)}</button>
        </div>
        <div class="cr-card cr-list">
          <h2>Your farm evidence</h2>
          ${rows.length ? `<ul>${rows.map(creditRow).join("")}</ul>` : `<p>No evidence has been recorded yet.</p>`}
        </div>
      </div>`;
  }

  function creditView() {
    // Load on first visit, and again whenever the farm has changed since the last load.
    if (crState.farmId !== state.farmId || crState.status === "idle") setTimeout(loadCredit, 0);
    return `<section class="cr">
      <div class="cr-head">
        <p class="cr-eyebrow">Grow your farm</p>
        <h1>Credit Profile</h1>
        <p class="cr-sub">Your farm records, brought together. Always yours to share.</p>
      </div>
      <div id="cr-body" aria-live="polite" aria-busy="${crState.status !== "ready"}">${crState.farmId === state.farmId ? creditBodyHTML() : loadingView()}</div>
    </section>`;
  }