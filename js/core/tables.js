/* js/core/tables.js - table columns, row actions, tabs, nav */
"use strict";

  /* =====================================================================
     TABLE COLUMNS (records list)
     Each column is [header, getter, isNumber?, shortenOnScreen?, rawHTML?].
     The 4th flag only shortens the text on screen (with the full text in a tooltip);
     the CSV export and the search box still use the full text.
     The 5th flag (rawHTML) means the getter returns trusted HTML (a badge), so the table
     renderer must NOT escape it. Only use it for HTML built in this file, never for user text.
     ===================================================================== */
  // A production quantity with its own unit (Egg, Tray, Crate), e.g. "5 Crate". No unit on file = bare number.
  const prodQty = (v, unit) => fmtInt(v) + (unit ? " " + unit : "");
  /* ---------- Farm Activities: reading the form's fields back out of a saved record ----------
     The activity forms save a quantity plus ONE note line: "<summary> | <free notes>", where the summary is built
     from the form fields (see summary() in schemas.js): "Layer mash: 12 Bag", "5 birds: Disease",
     "Vitamin (5ml), next due 12 Nov 2026" ... The table reads that line back into the form's own columns.
     A record whose note doesn't follow these shapes (made elsewhere) simply shows the whole note in Notes. */
  const ACT_PARSE = {
    FEED_CONSUMPTION: /^(.*?):\s*([\d.,]+)\s*(.*)$/,              // item, quantity, unit
    MORTALITY: /^[\d.,]+\s+birds?:\s*(.*)$/,                      // reason
    MEDICATION: /^(.*?)\s+\((.*?)\)(?:,\s*next due\s+(.*))?$/,   // product, dose, next due
    FLOCK_CHANGE: /^(.*?):\s*([\d.,]+)(?:\s+\((.*)\))?$/,       // change type, quantity, reason
    LOSS: /^(.*?):\s*(.*)$/,                                        // affected item/quantity, reason
    OTHER: /^(.*?)(?::\s*(.*))?$/                                   // type/description, reason
  };
  function actParts(r) {
    const raw = String(r.notes || ""), i = raw.indexOf(" | ");
    const head = i < 0 ? raw : raw.slice(0, i), tail = i < 0 ? "" : raw.slice(i + 3);
    const re = ACT_PARSE[r.code], m = re ? re.exec(head) : null;
    return m ? { f: m.slice(1).map((x) => (x || "").trim()), notes: tail.trim() } : { f: null, notes: raw.trim() };
  }
  const actDash = (v) => (v == null || v === "" ? "—" : v);
  const actPart = (k) => (r) => actDash((actParts(r).f || [])[k]);   // the k-th field of the summary
  const actNotes = (r) => actDash(actParts(r).notes);
  // The unit of the stored quantity. The backend sends unit_name (the item's base unit), and the stored quantity is
  // always in that unit (25 kg stays "25 Kilogram" even if the farmer typed 1 Bag). The unit is NOT parsed out of the
  // notes any more, because the notes hold the unit the farmer picked, which is not the unit of the stored number.
  const actUnit = (r) => r.unit_name || r.unit || "";
  // The quantity with its unit when there is one, for example "25 Kilogram". Decimals are kept (2.5 Kilogram stays 2.5 Kilogram).
  const actQtyText = (r) => (r.quantity == null ? "—" : fmtQty(r.quantity) + (actUnit(r) ? " " + actUnit(r) : ""));

  // Unified expense column helpers
  const expenseItemOrDesc = (r) => {
    if (r.item) return r.item; // stockable purchase
    if (r.description) return r.description; // pure expense
    return r.category || "—";
  };
  const expenseQty = (r) => r.quantity ? unitQty(r) : "—";
  // Returns HTML (a small pill). The Type column is flagged as raw HTML so the table does not escape it.
  const expenseTypeBadge = (r) => r.item ? `<span style="background:#e0f2fe;color:#0369a1;padding:2px 6px;border-radius:4px;font-size:11px;white-space:nowrap">📦 Stock</span>` : `<span style="background:#f3f4f6;color:#4b5563;padding:2px 6px;border-radius:4px;font-size:11px;white-space:nowrap">💸 Expense</span>`;

  const COLS = {
    flock: [["Identifier", (r) => r.identifier], ["Breed/Type", (r) => r.breed], ["Arrival date", (r) => fmtDate(r.arrival_date)], ["Starting count", (r) => fmtInt(r.starting_count), 1], ["Current count", (r) => fmtInt(r.current_count), 1], ["Stage", (r) => r.stage], ["Status", (r) => r.status]],
    production: [["Date", (r) => fmtDate(r.date)], ["Flock", (r) => flockName(r.flock)], ["Collected", (r) => prodQty(r.collected, r.unit_collected), 1], ["Damaged", (r) => prodQty(r.damaged || 0, r.unit_damaged), 1], ["Saleable", (r) => prodQty(r.saleable, r.unit_saleable || r.unit_collected), 1], ["Recorded by", (r) => r.recorded_by]],
    sales: [["Date", (r) => fmtDate(r.date)], ["Customer", (r) => r.customer], ["Product", (r) => r.product], ["Quantity", (r) => unitQty(r), 1], ["Total", (r) => fmtMoney(r.total), 1], ["Outstanding", (r) => fmtMoney(r.outstanding_balance || 0), 1]],
    // Purchase columns kept for internal/backend use but not shown in tabs
    purchase: [["Date", (r) => fmtDate(r.date)], ["Supplier", (r) => r.supplier], ["Item", (r) => r.item], ["Quantity", (r) => unitQty(r), 1], ["Total cost", (r) => fmtMoney(r.total_cost), 1], ["Outstanding", (r) => fmtMoney(r.outstanding_balance || 0), 1]],
    // Unified expense table: shows both stockable purchases and pure expenses
    expense: [
      ["Date", (r) => fmtDate(r.date)],
      ["Type", (r) => expenseTypeBadge(r), false, false, true],   // 5th flag = raw HTML (badge), not escaped
      ["Item / Description", (r) => expenseItemOrDesc(r), 0, 1],
      ["Category", (r) => r.category || (r.item ? "Stockable Item" : "—")],
      ["Supplier", (r) => r.supplier || "—"],
      ["Qty", (r) => expenseQty(r), 1],
      ["Amount", (r) => fmtMoney(r.amount || r.total_cost || 0), 1],
      ["Outstanding", (r) => fmtMoney(r.outstanding_balance || 0), 1]
    ],
    adjustment: [["Date", (r) => (r.date ? fmtWhen(r.date) : "—")], ["Record", (r) => adjRecordLabel(r), 0, 1], ["Reason", (r) => adjReasonLabel(r.reason)], ["Changed field", (r) => adjFieldsText(r), 0, 1], ["Old → New", (r) => adjChangeText(r), 0, 1], ["User", (r) => r.created_by || "—"], ["Notes", (r) => r.notes || "—", 0, 1]],
    activity: [["Date", (r) => fmtDate(r.date)], ["Type", (r) => r.type], ["Flock", (r) => (r.flock ? flockName(r.flock) : "—")], ["Quantity", actQtyText, 1], ["Details", (r) => actDash(r.notes), 0, 1]],
  };

  // Extra per-row buttons. Kept out of COLS on purpose: COLS values are escaped as text and also
  // feed the CSV export and the search box, so button HTML there would show up as literal text.
  const viewBtn = (action) => (r) => `<button class="btn ghost" type="button" style="padding:4px 10px;font-size:12px" data-action="${action}" data-id="${esc(r.id)}">View</button>`;
  const pencilBtn = (type) => (r) => `<button class="btn ghost" type="button" title="Adjust this record" aria-label="Adjust this record" style="padding:4px 8px;font-size:12px" data-action="adjust-record" data-rtype="${type}" data-id="${esc(r.id)}">${icon("edit", 15)}</button>`;
  // NOTE: archiveBtn is defined ONLY in adjustments.js, with the signature archiveBtn(type, id).
  // Do not define it here again: two top-level "const archiveBtn" in the same scope is a SyntaxError
  // that stops the whole script from loading (and then the Edit / Archive buttons silently do nothing).

  // For expense tab: determine the actual record type (purchase or expense) for actions
  const getExpenseActionType = (r) => r._originalType || (r.item ? 'purchase' : 'expense');

  const rowBtns = (view, type, canArchive) => (r) => {
    // For expense tab, use the actual record type for adjust/archive actions
    const actionType = type === 'expense' ? getExpenseActionType(r) : type;
    const buttons = [view(r)];
    if (canEdit(actionType)) {
      buttons.push(pencilBtn(actionType)(r));
      if (canArchive) buttons.push(archiveBtn(actionType, r.id));   // adjustments.js signature: (type, id)
    }
    return `<span style="display:inline-flex;gap:6px;align-items:center">${buttons.join("")}</span>`;
  };

  const ROW_ACTIONS = {
    flock: rowBtns(viewBtn("view-flock"), "flock"),
    production: rowBtns(viewBtn("view-production"), "production"),
    activity: rowBtns(viewBtn("view-activity"), "activity"),
    sales: rowBtns(viewBtn("view-sale"), "sales", true),
    // Unified expense tab: view button opens the correct modal based on record type
    expense: rowBtns((r) => {
      const actionType = getExpenseActionType(r);
      const viewAction = actionType === 'purchase' ? 'view-purchase' : 'view-expense';
      return viewBtn(viewAction)(r);
    }, "expense", true),
    adjustment: viewBtn("view-adjustment"),
  };

  // REMOVED: "purchase" tab - merged into Expense
  const TABS = [["flock", "Flock"], ["production", "Production"], ["sales", "Sales"], ["expense", "Expenses"], ["activity", "Farm activities"]];

  const farmType = () => String(params.get("type") || (farm() && farm().farm_type) || "layers").toLowerCase();
  const hasEggs = () => farmType() !== "broilers";
  const visibleTabs = () => TABS.filter(([k]) => k !== "production" || hasEggs());
  const NAV = [["dashboard", "Dashboard"], ["records", "Records"], ["inventory", "Inventory"], ["marketplace", "Marketplace"], ["bank", "Bank Connections"], ["credit", "Credit Profile"], ["reports", "Reports"], ["ai", "AI Adviser"], ["users", "Users & Permissions"]];
  const NAV_ICON = { dashboard: "dashboard", records: "records", inventory: "inventory", marketplace: "market", bank: "bank", credit: "profile", reports: "reports", users: "users", ai: "sparkle",
    "sup-dashboard": "dashboard", "sup-products": "inventory", "sup-listings": "records", "sup-offers": "market", "sup-profile": "profile" };
  const SUPPLIER_NAV = [["sup-dashboard", "Dashboard"], ["sup-products", "Products"], ["sup-listings", "Listings"], ["sup-offers", "Bulk Offers"], ["sup-profile", "Business Profile"]];