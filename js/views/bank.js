/* js/views/bank.js - Bank Connections page (preview). Real bank linking is not available yet. */
"use strict";

  const BANK_TRUST = ["Read-only access", "Your consent comes first", "Disconnect any time"];

  function bankView() {
    return `<section class="bk">
      <div class="bk-head">
        <p class="bk-eyebrow">Grow your farm</p>
        <h1>Bank Connections</h1>
        <p class="bk-sub">Simple tools for a stronger farm.</p>
      </div>
      <div class="bk-card">
        <div class="bk-art" aria-hidden="true">
          <span class="bk-circle">${icon("bank", 64)}</span>
          <span class="bk-lock">${icon("lock", 20)}</span>
        </div>
        <span class="bk-pill">Not yet available</span>
        <h2>Your payments can tell your farm\u2019s story.</h2>
        <p class="bk-text">Connect your bank to verify your farm payments. We only read transactions \u2014 we can never move your money or see your password.</p>
        <button class="btn" type="button" data-action="bank-connect">${icon("plus", 18)}Connect a bank</button>
        <p class="bk-preview">Preview only \u00B7 You stay in control of what you share</p>
        <ul class="bk-trust">${BANK_TRUST.map((t) => `<li>${icon("verified", 17)}${esc(t)}</li>`).join("")}</ul>
      </div>
    </section>`;
  }