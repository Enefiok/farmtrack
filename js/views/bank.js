/* js/views/bank.js - Bank Connections page.
   Data: GET /api/banking/connections/?farm_id=, POST /api/banking/connect/ (returns auth_url to send the farmer to),
   GET /api/banking/transactions/?connection_id=, POST /api/banking/connections/<id>/revoke/.
   With ?demo=1 it uses in-memory sample data. Set BANK_PREVIEW to true to bring back the "Not yet available" look. */
"use strict";

  const BANK_PREVIEW = false;
  let BANK_DEMO = new URLSearchParams(location.search).has("demo");
  const BANK_TRUST = ["Read-only access", "Your consent comes first", "Disconnect any time"];
  const BANK_STATUS = {
    ACTIVE: ["Connected", "verified"], PENDING: ["Waiting for approval", "self"], EXPIRED: ["Expired", "self"],
    REVOKED: ["Disconnected", "missing"], FAILED: ["Failed", "missing"],
  };
  const bkDemoRows = [
    { id: 100, bank_name: "GTBank", date: "2026-11-30", amount: "50000.00", currency: "NGN", description: "Feed Purchase Payment", reference: "REF123", direction: "DEBIT" },
    { id: 101, bank_name: "GTBank", date: "2026-11-28", amount: "180000.00", currency: "NGN", description: "Egg sales - Mama Tunde", reference: "REF118", direction: "CREDIT" },
    { id: 102, bank_name: "GTBank", date: "2026-11-25", amount: "12500.00", currency: "NGN", description: "Vaccine purchase", reference: "REF110", direction: "DEBIT" },
  ];

  // status: "idle" | "loading" | "ready" | "error"
  const bkState = { status: "idle", connections: [], error: "", errStatus: 0, farmId: null, busy: false };

  const bkDate = (s) => { const d = s ? new Date(s) : null; return d && !isNaN(d) ? d.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" }) : ""; };
  const bkMoney = (n, cur) => {
    const v = parseFloat(n); if (!Number.isFinite(v)) return "";
    const sign = !cur || cur === "NGN" ? "\u20A6" : cur + " ";
    return sign + new Intl.NumberFormat("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
  };
  const bkHuman = (s) => String(s || "").toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

  async function loadBank() {
    if (bkState.status === "loading") return;
    const farmId = state.farmId;
    if (bkState.farmId !== farmId) { bkState.connections = []; bkState.farmId = farmId; }
    if (!bkState.connections.length) { bkState.status = "loading"; paintBank(); }
    try {
      if (BANK_DEMO) await new Promise((r) => setTimeout(r, 500));
      else bkState.connections = farmId ? await AgroAPI.listBankConnections(farmId) : [];
      bkState.status = "ready"; bkState.error = ""; bkState.errStatus = 0;
    } catch (err) {
      bkState.status = "error"; bkState.errStatus = (err && err.status) || 0;
      bkState.error = bkState.errStatus === 403
        ? "You do not have access to bank connections on this farm. Ask the farm owner."
        : (err && err.message) || "We could not load your bank connections.";
    }
    paintBank();
  }

  function bkHead() {
    return `<div class="bk-head"><p class="bk-eyebrow">Grow your farm</p><h1>Bank Connections</h1><p class="bk-sub">Simple tools for a stronger farm.</p></div>`;
  }

  function bkEmptyHTML() {
    return `<div class="bk-card">
      <div class="bk-art" aria-hidden="true"><span class="bk-circle">${icon("bank", 64)}</span><span class="bk-lock">${icon("lock", 20)}</span></div>
      ${BANK_PREVIEW ? `<span class="bk-pill">Not yet available</span>` : ""}
      <h2>Your payments can tell your farm\u2019s story.</h2>
      <p class="bk-text">Connect your bank to verify your farm payments. We only read transactions \u2014 we can never move your money or see your password.</p>
      <button class="btn" type="button" data-action="bank-connect">${icon("plus", 18)}Connect a bank</button>
      <p class="bk-preview">${BANK_PREVIEW ? "Preview only \u00B7 " : ""}You stay in control of what you share</p>
      <ul class="bk-trust">${BANK_TRUST.map((t) => `<li>${icon("verified", 17)}${esc(t)}</li>`).join("")}</ul>
    </div>`;
  }

  function bkSkeleton() {
    return `<div class="bk-list">${[1, 2].map(() => `<div class="bk-conn" aria-hidden="true"><div class="bk-conn-top"><i class="sk sk-ico"></i><i class="sk sk-line" style="width:110px"></i></div><i class="sk sk-line" style="width:55%;height:20px;margin-top:18px"></i><i class="sk sk-line" style="width:40%;margin-top:12px"></i><i class="sk sk-line" style="width:70%;margin-top:12px"></i></div>`).join("")}</div>`;
  }

  function bkConnCard(c) {
    const [label, cls] = BANK_STATUS[c.consent_status] || [bkHuman(c.consent_status), "self"];
    const live = c.consent_status === "ACTIVE" || c.consent_status === "PENDING";
    return `<article class="bk-conn">
      <div class="bk-conn-top"><span class="cr-ico bk-ico" aria-hidden="true">${icon("bank", 22)}</span><span class="cr-badge ${cls}">${esc(label)}</span></div>
      <h3>${esc(c.bank_name || "Bank account")}</h3>
      <p class="bk-acct">${esc(c.masked_account_number || "")}${c.account_name ? ` \u00B7 ${esc(c.account_name)}` : ""}</p>
      ${c.created_at ? `<p class="bk-since">Connected ${esc(bkDate(c.created_at))}</p>` : ""}
      <div class="bk-conn-foot">
        <button class="btn ghost" type="button" data-action="bank-txns" data-id="${esc(c.id)}">View transactions</button>
        ${live ? `<button class="btn ghost bk-danger" type="button" data-action="bank-disconnect" data-id="${esc(c.id)}">Disconnect</button>` : ""}
      </div>
    </article>`;
  }

  function bkBodyHTML() {
    if (bkState.status === "loading" || bkState.status === "idle") return bkSkeleton();
    if (bkState.status === "error") {
      return `<div class="mk-empty">${icon("help", 28)}<h2>We could not load your bank connections</h2><p>${esc(bkState.error)}</p>${bkState.errStatus === 403 ? "" : `<button class="btn ghost" type="button" data-action="bank-retry">Retry</button>`}</div>`;
    }
    if (!bkState.connections.length) return bkEmptyHTML();
    return `<div class="bk-bar"><h2>Your banks</h2><button class="btn" type="button" data-action="bank-connect">${icon("plus", 18)}Connect another bank</button></div>
      <div class="bk-list">${bkState.connections.map(bkConnCard).join("")}</div>
      <p class="bk-note">We only read transactions. We can never move your money or see your password.</p>`;
  }

  function bankView() {
    setTimeout(loadBank, 0); // fetch after the page is on screen
    return `<section class="bk">${bkHead()}<div id="bk-body" aria-busy="${bkState.status === "loading"}">${bkBodyHTML()}</div></section>`;
  }

  function paintBank() {
    const b = $("#bk-body"); if (!b) return;
    b.innerHTML = bkBodyHTML();
    b.setAttribute("aria-busy", String(bkState.status === "loading"));
  }

  // Starts the connection, then sends the farmer to the bank's own sign-in page (auth_url).
  async function bankConnect(btn) {
    if (bkState.busy) return;
    if (!state.farmId) { toast("Choose a farm first, then try again."); return; }
    const label = btn.innerHTML;
    bkState.busy = true; btn.disabled = true; btn.textContent = "Connecting\u2026";
    const done = () => { bkState.busy = false; btn.disabled = false; btn.innerHTML = label; };
    try {
      if (BANK_DEMO) {
        await new Promise((r) => setTimeout(r, 700));
        bkState.connections.push({ id: Date.now(), bank_name: "GTBank", masked_account_number: "****1234", account_name: "Jane Doe", consent_status: "ACTIVE", created_at: new Date().toISOString() });
        done(); paintBank(); toast("Bank connected (demo)."); return;
      }
      const res = await AgroAPI.connectBank({ farm_id: state.farmId, provider: "okra" });
      const url = res && res.auth_url;
      if (typeof url !== "string" || !/^https:\/\//i.test(url)) throw new Error("We could not start the bank connection. Please try again.");
      window.location.href = url;
    } catch (err) {
      done();
      toast((err && err.message) || "We could not start the bank connection.");
    }
  }

  function bkModal(inner) {
    $("#modal-root").innerHTML = `<div class="backdrop" id="backdrop"><div class="modal mk-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button class="close" type="button" data-close aria-label="Close">${icon("x", 18)}</button>${inner}</div></div>`;
    document.body.style.overflow = "hidden";
    const c = $(".modal .close"); if (c) c.focus();
  }

  async function openTxnModal(id, trigger) {
    const conn = bkState.connections.find((c) => String(c.id) === String(id)); if (!conn) return;
    modalTrigger = trigger || document.activeElement;
    bkModal(`<h2 id="modal-title">${esc(conn.bank_name || "Transactions")}</h2><p class="sub">${esc(conn.masked_account_number || "")}</p><div id="bk-txn-body">${bkTxnSkeleton()}</div>`);
    const body = () => $("#bk-txn-body");
    try {
      let rows;
      if (BANK_DEMO) { await new Promise((r) => setTimeout(r, 400)); rows = bkDemoRows; }
      else rows = await AgroAPI.listBankTransactions(conn.id);
      if (!body()) return; // the window was closed while loading
      rows = rows.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
      body().innerHTML = rows.length
        ? `<ul class="bk-txns">${rows.slice(0, 50).map((t) => `<li><div><b>${esc(t.description || "Transaction")}</b><small>${esc(bkDate(t.date))}${t.reference ? ` \u00B7 ${esc(t.reference)}` : ""}</small></div><span class="${t.direction === "CREDIT" ? "in" : "out"}">${t.direction === "CREDIT" ? "+" : "\u2212"}${esc(bkMoney(t.amount, t.currency))}</span></li>`).join("")}</ul>${rows.length > 50 ? `<p class="bk-note">Showing the latest 50 of ${rows.length}.</p>` : ""}`
        : `<p class="mk-closed">No transactions yet. They appear here once your bank shares them.</p>`;
    } catch (err) {
      if (!body()) return;
      body().innerHTML = `<p class="form-error">${esc((err && err.message) || "We could not load the transactions.")}</p><div class="actions"><button class="btn ghost" type="button" data-action="bank-txns" data-id="${esc(id)}">Retry</button></div>`;
    }
  }
  const bkTxnSkeleton = () => [1, 2, 3].map(() => `<i class="sk sk-line" style="width:100%;height:18px;margin-top:14px"></i>`).join("");

  function openDisconnectModal(id, trigger) {
    const conn = bkState.connections.find((c) => String(c.id) === String(id)); if (!conn) return;
    modalTrigger = trigger || document.activeElement;
    bkModal(`<h2 id="modal-title">Disconnect ${esc(conn.bank_name || "this bank")}?</h2>
      <p class="sub">We will stop reading transactions from ${esc(conn.masked_account_number || "this account")}. You can connect it again any time.</p>
      <p class="form-error" id="bk-dis-err" role="alert" hidden></p>
      <div class="actions"><button class="btn ghost" type="button" data-close>Cancel</button><button class="btn bk-danger-solid" type="button" id="bk-dis-btn" data-action="bank-disconnect-confirm" data-id="${esc(conn.id)}">Disconnect</button></div>`);
  }

  async function bankDisconnect(id) {
    const btn = $("#bk-dis-btn"), err = $("#bk-dis-err");
    if (btn) { btn.disabled = true; btn.textContent = "Disconnecting\u2026"; }
    try {
      if (BANK_DEMO) { await new Promise((r) => setTimeout(r, 500)); bkState.connections = bkState.connections.filter((c) => String(c.id) !== String(id)); }
      else { await AgroAPI.revokeBankConnection(id); const c = bkState.connections.find((x) => String(x.id) === String(id)); if (c) c.consent_status = "REVOKED"; }
      closeModal(); paintBank(); toast("Bank disconnected.");
    } catch (e) {
      if (!$("#bk-dis-btn")) return;
      btn.disabled = false; btn.textContent = "Disconnect";
      err.textContent = (e && e.message) || "We could not disconnect the bank. Please try again."; err.hidden = false;
    }
  }